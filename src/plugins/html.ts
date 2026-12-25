import { HtmlEditor } from "../html-editor";
import type { Plugin } from "../kernel";
import type { HtmlService, UiService } from "../services";

export const htmlPlugin: Plugin = {
  name: "html",
  inject: ["ui"],
  apply(ctx) {
    const ui = ctx.get<UiService>("ui");
    let iframe: HTMLIFrameElement | null = null;
    const service: HtmlService = {
      editor: null,
      mount(content: string) {
        service.unmount();
        ui.editorHost.innerHTML = "";
        iframe = document.createElement("iframe");
        iframe.className = "te-html-frame";
        iframe.title = "HTML 编辑器";
        ui.editorHost.appendChild(iframe);
        service.editor = new HtmlEditor(iframe, () => {
          ctx.emit("document/change");
        });
        service.editor.load(content);
      },
      unmount() {
        service.editor = null;
        iframe = null;
        ui.editorHost.innerHTML = "";
      },
      getHtml() {
        return service.editor?.getDocumentHtml() ?? "";
      },
    };
    ctx.provide("html", service);
    ctx.effect(() => service.unmount());
  },
};
