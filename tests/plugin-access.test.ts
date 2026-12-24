import { describe, expect, it } from "vitest";
import { Context } from "../src/kernel";
import { restrictUserPlugin } from "../src/plugin-access";
import type { DesktopHost } from "../src/host";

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
      },
    });

    await ctx.plugin("probe", plugin);
    expect(calls).toEqual(["setTitle"]);
  });
});
