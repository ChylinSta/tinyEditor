import { describe, expect, it } from "vitest";
import { defaultConfig, dumpConfig, matchShortcut, mergeConfig, parseConfig } from "../src/config";

describe("config", () => {
  it("overlays user settings and records disabled plugins", () => {
    const merged = mergeConfig(defaultConfig(), {
      theme: "dark",
      disabledPlugins: ["diagrams"],
      pluginConfig: { diagrams: { plantuml: false } },
    });
    expect(merged.theme).toBe("dark");
    expect(merged.disabledPlugins).toContain("diagrams");
    expect(merged.pluginConfig.diagrams).toMatchObject({ plantuml: false });
    expect(merged.plugins.every((item) => ["host", "commands", "shell", "workspace", "settings", "plugins"].includes(item.id))).toBe(true);
  });

  it("roundtrips yaml", () => {
    const text = dumpConfig(defaultConfig());
    const parsed = parseConfig(text);
    expect(parsed.theme).toBe("light");
    expect(parsed.plugins?.length).toBeGreaterThan(3);
  });

  it("matches shortcuts", () => {
    const event = new KeyboardEvent("keydown", { key: "s", ctrlKey: true });
    expect(matchShortcut(event, "Mod-s")).toBe(true);
    expect(matchShortcut(event, "Mod-o")).toBe(false);
  });
});
