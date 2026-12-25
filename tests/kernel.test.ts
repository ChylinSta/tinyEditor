import { describe, expect, it } from "vitest";
import { Context, loadPluginTree, type Plugin } from "../src/kernel";

describe("plugin kernel", () => {
  it("loads plugins after dependencies and unloads effects", async () => {
    const ctx = new Context();
    const events: string[] = [];
    const host: Plugin = {
      name: "host",
      apply(pluginCtx) {
        pluginCtx.provide("host", { ok: true });
        pluginCtx.effect(() => {
          events.push("host-off");
        });
      },
    };
    const child: Plugin = {
      name: "child",
      inject: ["host"],
      apply(pluginCtx) {
        pluginCtx.on("ping", () => events.push("pong"));
        events.push(pluginCtx.get<{ ok: boolean }>("host").ok ? "child-on" : "bad");
      },
    };

    await loadPluginTree(
      ctx,
      [
        { id: "child", plugin: "child" },
        { id: "host", plugin: "host" },
      ],
      (name) => (name === "host" ? host : child),
    );

    ctx.emit("ping");
    expect(events).toEqual(["child-on", "pong"]);
    await ctx.unload("child");
    ctx.emit("ping");
    expect(events).toEqual(["child-on", "pong"]);
    await ctx.dispose();
    expect(events).toContain("host-off");
  });

  it("supports waterfall rewriting", () => {
    const ctx = new Context();
    ctx.on("save", (...args: unknown[]) => {
      const value = String(args[0]);
      const next = args.at(-1) as (value?: string) => string;
      return next(`${value}!`);
    });
    ctx.on("save", (...args: unknown[]) => {
      const value = String(args[0]);
      const next = args.at(-1) as (value?: string) => string;
      return next(value.toUpperCase());
    });
    expect(ctx.waterfall("save", "ok", (value: string) => value)).toBe("OK!");
  });
});
