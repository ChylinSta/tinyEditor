import type { Extensions } from "@tiptap/core";
import type { Plugin } from "../kernel";
import { createMarkdownEditor } from "../markdown-editor";
import { serializePreservedMarkdown, stampMarkdownBlocks } from "../markdown-block-meta";
import type { MarkdownService, UiService } from "../services";

export const markdownPlugin: Plugin = {
  name: "markdown",
  inject: ["ui"],
  apply(ctx) {
    const ui = ctx.get<UiService>("ui");
    const extraExtensions: Extensions = [];
    const service: MarkdownService = {
      editor: null,
      extraExtensions,
      registerExtension(extension) {
        extraExtensions.push(extension as Extensions[number]);
        ctx.effect(() => {
          const index = extraExtensions.indexOf(extension as Extensions[number]);
          if (index >= 0) extraExtensions.splice(index, 1);
        });
      },
      mount(content: string) {
        service.unmount();
        ui.editorHost.innerHTML = "";
        ui.editorHost.classList.remove("hidden");
        service.editor = createMarkdownEditor(ui.editorHost, content, () => {
          ctx.emit("document/change");
        }, extraExtensions);
        stampMarkdownBlocks(service.editor, content);
      },
      unmount() {
        service.editor?.destroy();
        service.editor = null;
      },
      getMarkdown() {
        return service.editor ? serializePreservedMarkdown(service.editor) : "";
      },
      getHtml() {
        return service.editor?.getHTML() ?? "";
      },
    };
    ctx.provide("markdown", service);
    ctx.effect(() => service.unmount());
  },
};
