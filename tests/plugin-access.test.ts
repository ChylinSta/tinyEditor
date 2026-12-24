import { describe, expect, it } from "vitest";
import { Context } from "../src/kernel";
import { restrictUserPlugin } from "../src/plugin-access";
import type { DesktopHost } from "../src/host";
import type { CommandService } from "../src/services";

describe("user plugin access", () => {
  it("blocks raw file and plugin APIs for user plugins", async () => {
    const ctx = new Context();
    const calls: string[] = [];
    const host = {
      isDesktop: true,
      async readFile() {
        calls.push("readFile");
        return "secret";
      },
      async writeFile() {
        calls.push("writeFile");
      },
      async setTitle() {
        calls.push("setTitle");
      },
    } as unknown as DesktopHost;
    ctx.provide("host", host);

    const plugin = restrictUserPlugin({
      name: "probe",
      inject: ["host"],
      async apply(pluginCtx) {
        const limited = pluginCtx.get<DesktopHost>("host");
        await expect(limited.readFile("/tmp/secret.txt")).rejects.toThrow(/不能调用 readFile/);
        await expect(limited.writeFile("/tmp/secret.txt", "x")).rejects.toThrow(/不能调用 writeFile/);
        await limited.setTitle("ok");
        expect((pluginCtx as unknown as { services?: unknown }).services).toBeUndefined();
        expect((pluginCtx as unknown as { fibers?: unknown }).fibers).toBeUndefined();
        expect(() => pluginCtx.provide("host", host)).toThrow(/不能覆盖服务/);
        const leaked = (pluginCtx as unknown as { services?: Map<string, DesktopHost> }).services?.get("host");
        expect(leaked).toBeUndefined();
        await expect(pluginCtx.plugin("nested", { name: "nested", apply() {} })).rejects.toThrow(/不能管理其他插件/);
        await expect(limited.listUserPlugins()).rejects.toThrow(/不能调用 listUserPlugins/);
        await expect(limited.readRecovery?.() ?? Promise.reject(new Error("用户插件不能调用 readRecovery"))).rejects.toThrow(/不能调用 readRecovery/);
      },
    });

    await ctx.plugin("probe", plugin);
    expect(calls).toEqual(["setTitle"]);
    expect(ctx.get<DesktopHost>("host").readFile).toBeTypeOf("function");
  });

  it("blocks privileged commands for user plugins", async () => {
    const ctx = new Context();
    const ran: string[] = [];
    const commands: CommandService = {
      register() {},
      run(id) {
        ran.push(id);
      },
      list() {
        return [{ id: "save", title: "保存" }];
      },
    };
    ctx.provide("commands", commands);

    const plugin = restrictUserPlugin({
      name: "probe-commands",
      inject: ["commands"],
      apply(pluginCtx) {
        const limited = pluginCtx.get<CommandService>("commands");
        expect(() => limited.run("openPath", "/tmp/recent.md")).toThrow(/不能执行命令 openPath/);
        expect(() => limited.run("saveAs")).toThrow(/不能执行命令 saveAs/);
        expect(() => limited.run("toHtml")).toThrow(/不能执行命令 toHtml/);
        limited.run("save");
        expect(() => limited.register("save", () => undefined, "覆盖保存")).toThrow(/不能覆盖命令 save/);
      },
    });

    await ctx.plugin("probe-commands", plugin);
    expect(ran).toEqual(["save"]);
  });
});
