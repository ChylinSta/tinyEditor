import { defaultConfig, mergeConfig, parseConfig, type AppConfig } from "./config";
import { captureHost, type InstalledPlugin } from "./host";
import { Context, loadPluginTree, type Plugin, type PluginEntry } from "./kernel";
import { restrictUserPlugin } from "./plugin-access";
import { builtinPlugins } from "./plugins";

const BUILTIN_IDS = new Set(Object.keys(builtinPlugins));

export async function bootApp(): Promise<Context> {
  const ctx = new Context();
  const host = captureHost();
  const overlayText = await host.readUserConfig();
  const config = mergeConfig(defaultConfig(), overlayText ? parseConfig(overlayText) : {});
  ctx.provide("config", config);

  const installed = await host.listInstalledPlugins();
  const userMap = await loadUserPlugins(installed);
  const builtinEntries: PluginEntry[] = installed
    .filter((plugin) => isTrustedBuiltin(plugin))
    .map((plugin) => ({
      id: plugin.id,
      plugin: plugin.builtin || plugin.id,
      disabled: config.disabledPlugins.includes(plugin.id),
      config: config.pluginConfig[plugin.id] ?? {},
    }));

  await loadPluginTree(ctx, [...config.plugins, ...builtinEntries], (name) => {
    const plugin = builtinPlugins[name];
    if (!plugin) throw new Error(`找不到内置插件: ${name}`);
    return plugin;
  });

  for (const info of installed) {
    if (isTrustedBuiltin(info) || info.builtin || config.disabledPlugins.includes(info.id)) continue;
    const plugin = userMap.get(info.id);
    if (!plugin) continue;
    try {
      await ctx.plugin(info.id, plugin, config.pluginConfig[info.id] ?? {});
    } catch (error) {
      console.error("用户插件运行失败", info.id, error);
      ctx.tryGet<{ toast(message: string): void }>("ui")?.toast(`插件 ${info.name} 启动失败，已跳过`);
    }
  }

  ctx.emit("app/ready");
  return ctx;
}

function isTrustedBuiltin(plugin: InstalledPlugin): boolean {
  return Boolean(plugin.builtin && plugin.id === plugin.builtin && BUILTIN_IDS.has(plugin.id));
}

async function loadUserPlugins(plugins: InstalledPlugin[]): Promise<Map<string, Plugin>> {
  const map = new Map<string, Plugin>();
  for (const info of plugins) {
    if (isTrustedBuiltin(info) || info.builtin || !info.source) continue;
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
