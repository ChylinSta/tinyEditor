import type { Plugin } from "../kernel";
import { findInMarkdownEditor } from "../markdown-editor";
import type { CommandService, HtmlService, MarkdownService, UiService, WorkspaceService } from "../services";

export const findPlugin: Plugin = {
  name: "find",
  inject: ["ui", "commands", "workspace"],
  apply(ctx) {
    const ui = ctx.get<UiService>("ui");
    const commands = ctx.get<CommandService>("commands");
    const workspace = ctx.get<WorkspaceService>("workspace");
    const markdown = () => ctx.tryGet<MarkdownService>("markdown");
    const html = () => ctx.tryGet<HtmlService>("html");
    let lastPos = 0;

    const bar = document.createElement("div");
    bar.className = "te-find hidden";
    bar.innerHTML = `<input id="te-find-input" placeholder="查找" /><button id="te-find-next">下一个</button><button id="te-find-close">关闭</button>`;
    ui.root.querySelector(".te-shell")?.appendChild(bar);
    const input = bar.querySelector<HTMLInputElement>("#te-find-input")!;

    const open = () => {
      bar.classList.remove("hidden");
      input.focus();
      input.select();
    };
    const close = () => bar.classList.add("hidden");
    const next = () => {
      const query = input.value;
      if (!query) return;
      if (workspace.view === "source") {
        const from = ui.source.selectionEnd;
        const index = ui.source.value.toLowerCase().indexOf(query.toLowerCase(), from);
        const found = index >= 0 ? index : ui.source.value.toLowerCase().indexOf(query.toLowerCase());
        if (found >= 0) {
          ui.source.focus();
          ui.source.setSelectionRange(found, found + query.length);
        }
        return;
      }
      if (workspace.format === "html") {
        html()?.editor?.find(query);
        return;
      }
      if (!markdown()?.editor) return;
      const match = findInMarkdownEditor(markdown()!.editor!, query, lastPos);
      if (!match) return;
      markdown()!.editor!.chain().focus().setTextSelection(match).run();
      lastPos = match.to;
    };

    commands.register("find", open, "查找");
    bar.querySelector("#te-find-next")?.addEventListener("click", next);
    bar.querySelector("#te-find-close")?.addEventListener("click", close);
    input.addEventListener("keydown", (event) => {
      if (event.key === "Enter") next();
      if (event.key === "Escape") close();
    });
    ctx.effect(() => bar.remove());
  },
};
