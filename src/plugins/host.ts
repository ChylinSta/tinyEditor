import type { Plugin } from "../kernel";
import { getHost } from "../host";

export const hostPlugin: Plugin = {
  name: "host",
  apply(ctx) {
    ctx.provide("host", getHost());
  },
};
