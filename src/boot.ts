import { defaultConfig, mergeConfig, parseConfig, type AppConfig } from "./config";
import { captureHost, type InstalledPlugin } from "./host";
import { Context, loadPluginTree, type Plugin, type PluginEntry } from "./kernel";
import { restrictUserPlugin } from "./plugin-access";
import { builtinPlugins } from "./plugins";

export async function bootApp(): Promise<Context> {
  const ctx = new Context();
  const host = captureHost();
  const overlayText = await host.readUserConfig();
  const config = mergeConfig(defaultConfig(), overlayText ? parseConfig(overlayText) : {});
  ctx.provide("config", config);

  const installed = await host.listInstalledPlugins();
  const userMap = await loadUserPlugins(installed);
  const featureEntries: PluginEntry[] = installed.map((plugin) => ({
    id: plugin.id,
    plugin: plugin.builtin || `user:${plugin.id}`,
    disabled: config.disabledPlugins.includes(plugin.id),
    config: config.pluginConfig[plugin.id] ?? {},
  }));

  await loadPluginTree(ctx, [...config.plugins, ...featureEntries], (name) => {
    if (name.startsWith("user:")) {
      const plugin = userMap.get(name.slice(5));
      if (!plugin) throw new Error(`找不到用户插件: ${name}`);
      return plugin;
    }
    const plugin = builtinPlugins[name];
    if (!plugin) throw new Error(`找不到内置插件: ${name}`);
    return plugin;
  });

  ctx.emit("app/ready");
  return ctx;
}

async function loadUserPlugins(plugins: InstalledPlugin[]): Promise<Map<string, Plugin>> {
  const map = new Map<string, Plugin>();
  for (const info of plugins) {
    if (info.builtin || !info.source) continue;
    try {
      const url = URL.createObjectURL(new Blob([info.source], { type: "text/javascript" }));
      const mod = (await import(/* @vite-ignore */ url)) as { default?: Plugin; apply?: Plugin["apply"]; name?: string; inject?: string[] };
      URL.revokeObjectURL(url);
      const plugin = mod.default ?? (mod.apply ? { name: mod.name || info.id, inject: mod.inject, apply: mod.apply } : null);
      if (plugin) map.set(info.id, restrictUserPlugin(plugin));
    } catch (error) {
      console.error("加载用户插件失败", info.id, error);
    }
  }
  return map;
}

export type { AppConfig };
