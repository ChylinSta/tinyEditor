import type { Plugin } from "../kernel";
import type { CommandService } from "../services";

export const commandsPlugin: Plugin = {
  name: "commands",
  apply(ctx) {
    const handlers = new Map<string, { handler: (...args: unknown[]) => unknown; title: string }>();
    const service: CommandService = {
      register(id, handler, title = id) {
        handlers.set(id, { handler, title });
        ctx.effect(() => {
          handlers.delete(id);
        });
      },
      run(id, ...args) {
        const item = handlers.get(id);
        if (!item) {
          ctx.logger.warn("未知命令", id);
          return undefined;
        }
        return item.handler(...args);
      },
      list() {
        return [...handlers.entries()].map(([id, item]) => ({ id, title: item.title }));
      },
    };
    ctx.provide("commands", service);
  },
};
