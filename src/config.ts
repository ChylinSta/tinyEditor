import { parse, stringify } from "yaml";
import type { PluginEntry } from "./kernel";

export interface KeybindingMap {
  [command: string]: string;
}

export interface AppConfig {
  theme: string;
  customCss: string;
  keys: KeybindingMap;
  imageFolder: "assets" | "beside";
  plantumlServer: string;
  plugins: PluginEntry[];
  pluginConfig: Record<string, Record<string, unknown>>;
  disabledPlugins: string[];
}

export const DEFAULT_KEYS: KeybindingMap = {
  newMarkdown: "Mod-n",
  newHtml: "Mod-Shift-n",
  open: "Mod-o",
  save: "Mod-s",
  saveAs: "Mod-Shift-s",
  find: "Mod-f",
  source: "Mod-/",
  exportHtml: "Mod-e",
  settings: "Mod-,",
  bold: "Mod-b",
  italic: "Mod-i",
};

export function defaultPluginEntries(): PluginEntry[] {
  return [
    { id: "host", plugin: "host" },
    { id: "theme", plugin: "theme" },
    { id: "keys", plugin: "keys" },
    { id: "commands", plugin: "commands" },
    { id: "shell", plugin: "shell" },
    { id: "workspace", plugin: "workspace" },
    { id: "markdown", plugin: "markdown" },
    { id: "html", plugin: "html" },
    { id: "source", plugin: "source" },
    { id: "toolbar", plugin: "toolbar" },
    { id: "images", plugin: "images" },
    { id: "diagrams", plugin: "diagrams", config: { mermaid: true, plantuml: true } },
    { id: "find", plugin: "find" },
    { id: "export", plugin: "export" },
    { id: "settings", plugin: "settings" },
  ];
}

export function defaultConfig(): AppConfig {
  return {
    theme: "light",
    customCss: "",
    keys: { ...DEFAULT_KEYS },
    imageFolder: "assets",
    plantumlServer: "https://www.plantuml.com/plantuml",
    plugins: defaultPluginEntries(),
    pluginConfig: {},
    disabledPlugins: [],
  };
}

export function parseConfig(text: string): Partial<AppConfig> {
  const raw = parse(text) as Partial<AppConfig> | null;
  return raw ?? {};
}

export function mergeConfig(base: AppConfig, overlay: Partial<AppConfig>): AppConfig {
  const plugins = overlay.plugins?.length ? overlay.plugins : base.plugins;
  const disabled = new Set([...(base.disabledPlugins ?? []), ...(overlay.disabledPlugins ?? [])]);
  const pluginConfig = { ...base.pluginConfig, ...overlay.pluginConfig };
  return {
    theme: overlay.theme ?? base.theme,
    customCss: overlay.customCss ?? base.customCss,
    keys: { ...base.keys, ...overlay.keys },
    imageFolder: overlay.imageFolder ?? base.imageFolder,
    plantumlServer: overlay.plantumlServer ?? base.plantumlServer,
    plugins: plugins.map((entry) => ({
      ...entry,
      disabled: entry.disabled || disabled.has(entry.id),
      config: { ...(entry.config ?? {}), ...(pluginConfig[entry.id] ?? {}) },
    })),
    pluginConfig,
    disabledPlugins: [...disabled],
  };
}

export function dumpConfig(config: AppConfig): string {
  return stringify({
    theme: config.theme,
    customCss: config.customCss,
    keys: config.keys,
    imageFolder: config.imageFolder,
    plantumlServer: config.plantumlServer,
    disabledPlugins: config.disabledPlugins,
    pluginConfig: config.pluginConfig,
    plugins: config.plugins.map(({ id, plugin, disabled, config: pluginCfg }) => ({
      id,
      plugin,
      ...(disabled ? { disabled: true } : {}),
      ...(pluginCfg && Object.keys(pluginCfg).length ? { config: pluginCfg } : {}),
    })),
  });
}

export function matchShortcut(event: KeyboardEvent, shortcut: string): boolean {
  const parts = shortcut.toLowerCase().split("-");
  const key = parts.at(-1) ?? "";
  const needMod = parts.includes("mod");
  const needShift = parts.includes("shift");
  const needAlt = parts.includes("alt");
  const mod = event.metaKey || event.ctrlKey;
  if (needMod !== mod) return false;
  if (needShift !== event.shiftKey) return false;
  if (needAlt !== event.altKey) return false;
  const eventKey = event.key.length === 1 ? event.key.toLowerCase() : event.key.toLowerCase();
  if (key === "/") return event.key === "/" || event.code === "Slash";
  if (key === ",") return event.key === ",";
  return eventKey === key;
}
