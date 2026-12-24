import { markdownHtmlDocument } from "../export";
import { marked } from "marked";
import type { DesktopHost } from "../host";
import type { Plugin } from "../kernel";
import type { CommandService, MarkdownService, UiService, WorkspaceService } from "../services";

export const exportPlugin: Plugin = {
  name: "export",
  inject: ["commands", "workspace", "host", "ui"],
  apply(ctx) {
    const commands = ctx.get<CommandService>("commands");
    const workspace = ctx.get<WorkspaceService>("workspace");
    const markdown = () => ctx.tryGet<MarkdownService>("markdown");
    const host = ctx.get<DesktopHost>("host");
    const ui = ctx.get<UiService>("ui");

    commands.register("exportHtml", async () => {
      if (workspace.format === "html") {
        await workspace.saveAs();
        return;
      }
      const editor = markdown();
      if (!editor) {
        ui.toast("未安装 Markdown 插件，无法导出");
        return;
      }
      const html = markdownHtmlDocument(
        workspace.fileName.replace(/\.md$/i, ""),
        String(marked.parse(workspace.getContent(), { async: false })),
      );
      const target = await host.saveDialog(workspace.fileName.replace(/\.md$/i, ".html"));
      if (!target) return;
      await host.writeFile(target, html);
      ui.toast("已导出 HTML");
    }, "导出 HTML");
  },
};
