import type { Plugin } from "../kernel";
import { commandsPlugin } from "./commands";
import { diagramsPlugin } from "./diagrams";
import { exportPlugin } from "./export";
import { findPlugin } from "./find";
import { hostPlugin } from "./host";
import { htmlPlugin } from "./html";
import { imagesPlugin } from "./images";
import { keysPlugin } from "./keys";
import { markdownPlugin } from "./markdown";
import { pluginsPlugin } from "./plugins";
import { settingsPlugin } from "./settings";
import { shellPlugin } from "./shell";
import { sourcePlugin } from "./source";
import { themePlugin } from "./theme";
import { toolbarPlugin } from "./toolbar";
import { workspacePlugin } from "./workspace";

export const builtinPlugins: Record<string, Plugin> = {
  host: hostPlugin,
  theme: themePlugin,
  keys: keysPlugin,
  commands: commandsPlugin,
  shell: shellPlugin,
  workspace: workspacePlugin,
  markdown: markdownPlugin,
  html: htmlPlugin,
  source: sourcePlugin,
  toolbar: toolbarPlugin,
  images: imagesPlugin,
  diagrams: diagramsPlugin,
  find: findPlugin,
  export: exportPlugin,
  settings: settingsPlugin,
  plugins: pluginsPlugin,
};
