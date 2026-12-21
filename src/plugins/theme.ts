import type { AppConfig } from "../config";
import type { Plugin } from "../kernel";

const THEMES: Record<string, Record<string, string>> = {
  light: {
    "--bg": "#f6f5f2",
    "--page": "#ffffff",
    "--text": "#2c2c2c",
    "--muted": "#6b6b6b",
    "--line": "#e6e2da",
    "--accent": "#2f6fed",
    "--code": "#f4f1ea",
  },
  dark: {
    "--bg": "#1e1f22",
    "--page": "#26282c",
    "--text": "#ececec",
    "--muted": "#a0a0a0",
    "--line": "#3a3d42",
    "--accent": "#7aa2ff",
    "--code": "#2f3238",
  },
  sepia: {
    "--bg": "#efe6d6",
    "--page": "#f7f0e4",
    "--text": "#3d3428",
    "--muted": "#7a6a55",
    "--line": "#e0d3bf",
    "--accent": "#9a5b2e",
    "--code": "#efe4d2",
  },
};

export const themePlugin: Plugin = {
  name: "theme",
  inject: ["host"],
  apply(ctx) {
    const config = ctx.get<AppConfig>("config");
    let customStyle: HTMLStyleElement | null = null;

    const apply = () => {
      const theme = THEMES[config.theme] ?? THEMES.light;
      for (const [key, value] of Object.entries(theme)) {
        document.documentElement.style.setProperty(key, value);
      }
      document.documentElement.dataset.theme = config.theme;
      if (!customStyle) {
        customStyle = document.createElement("style");
        customStyle.id = "tinyeditor-custom-css";
        document.head.appendChild(customStyle);
      }
      customStyle.textContent = config.customCss || "";
    };

    ctx.provide("theme", { apply });
    apply();
    ctx.on("config/changed", apply);
    ctx.effect(() => customStyle?.remove());
  },
};
