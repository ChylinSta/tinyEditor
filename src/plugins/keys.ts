import { matchShortcut, type AppConfig } from "../config";
import type { Plugin } from "../kernel";
import type { CommandService } from "../services";

export const keysPlugin: Plugin = {
  name: "keys",
  inject: ["commands"],
  apply(ctx) {
    const config = ctx.get<AppConfig>("config");
    const commands = ctx.get<CommandService>("commands");
    const onKey = (event: KeyboardEvent) => {
      for (const [command, shortcut] of Object.entries(config.keys)) {
        if (matchShortcut(event, shortcut)) {
          event.preventDefault();
          void commands.run(command);
          return;
        }
      }
    };
    window.addEventListener("keydown", onKey);
    ctx.effect(() => window.removeEventListener("keydown", onKey));
  },
};
