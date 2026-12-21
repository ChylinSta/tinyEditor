import type { Plugin } from "../kernel";

export const sourcePlugin: Plugin = {
  name: "source",
  inject: ["workspace"],
  apply() {
    // Source view is owned by workspace; this plugin exists as a documented extension point.
  },
};
