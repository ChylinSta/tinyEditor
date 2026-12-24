import { defaultFileName, detectFormat } from "../files";
import { createEmptyHtmlDocument } from "../html-document";
import type { Plugin } from "../kernel";
import type { DesktopHost } from "../host";
import type { CommandService, HtmlService, MarkdownService, UiService, WorkspaceService } from "../services";
import type { DocFormat, ViewMode } from "../types";
import { WELCOME_MARKDOWN } from "../welcome";
import { countWords } from "../export";
import { preserveMarkdown } from "../markdown-preserve";
import { marked } from "marked";

export const workspacePlugin: Plugin = {
  name: "workspace",
  inject: ["host", "ui", "commands"],
  apply(ctx) {
    const host = ctx.get<DesktopHost>("host");
    const ui = ctx.get<UiService>("ui");
    const commands = ctx.get<CommandService>("commands");
    const markdown = () => ctx.tryGet<MarkdownService>("markdown");
    const html = () => ctx.tryGet<HtmlService>("html");

    let loading = false;
    let pristine = "";
    let baseline = "";
    let loadedSerialized = "";
    const workspace: WorkspaceService = {
      format: "markdown",
      view: "wysiwyg",
      filePath: null,
      fileName: defaultFileName("markdown"),
      dirty: false,
      getContent() {
        ctx.emit("document/before-serialize");
        if (workspace.view === "source") return ui.source.value;
        if (workspace.format === "html") {
          const content = html()?.getHtml() ?? ui.source.value;
          ctx.emit("document/after-serialize");
          return content;
        }
        const serialized = markdown()?.getMarkdown() ?? ui.source.value;
        const content = preserveMarkdown(baseline, serialized, loadedSerialized || serialized);
        ctx.emit("document/after-serialize");
        return content;
      },
      setDirty(dirty: boolean) {
        workspace.dirty = dirty;
        refreshChrome();
      },
      async load({ content, format, fileName, filePath }) {
        loading = true;
        workspace.format = format;
        workspace.fileName = fileName;
        workspace.filePath = filePath;
        workspace.view = "wysiwyg";
        workspace.dirty = false;
        pristine = content;
        baseline = content;
        loadedSerialized = "";
        ui.source.value = content;
        showWysiwyg(content);
        refreshChrome();
        ctx.emit("document/open", { format, filePath, fileName });
        if (filePath) await host.addRecent(filePath);
        loading = false;
        workspace.dirty = false;
        refreshChrome();
      },
      async newDocument(format: DocFormat) {
        if (!(await confirmDiscard())) return;
        const content = format === "html" ? createEmptyHtmlDocument() : WELCOME_MARKDOWN;
        await workspace.load({
          content,
          format,
          fileName: defaultFileName(format),
          filePath: null,
        });
      },
      async open() {
        if (!(await confirmDiscard())) return;
        const file = await host.openDialog();
        if (!file) return;
        await workspace.load({
          content: file.content,
          format: detectFormat(file.name) ?? "markdown",
          fileName: file.name,
          filePath: file.path,
        });
      },
      async openPath(path: string) {
        if (!(await confirmDiscard())) return;
        const file = await host.openPath(path);
        await workspace.load({
          content: file.content,
          format: detectFormat(file.name) ?? "markdown",
          fileName: file.name,
          filePath: file.path,
        });
      },
      async save() {
        const content = workspace.dirty ? await collectContent() : pristine;
        if (!workspace.filePath) {
          await workspace.saveAs();
          return;
        }
        try {
          await host.writeFile(workspace.filePath, content);
        } catch (error) {
          workspace.dirty = true;
          refreshChrome();
          ui.toast(`保存失败：${error instanceof Error ? error.message : "无法写入文件"}`);
          await persistRecovery(content);
          await host.finishCloseSave?.(false);
          return;
        }
        pristine = content;
        baseline = content;
        loadedSerialized = markdown()?.getMarkdown() ?? content;
        workspace.dirty = false;
        refreshChrome();
        ui.toast("已保存");
        await host.clearRecovery?.();
        await host.finishCloseSave?.(true);
        ctx.emit("document/save", workspace.filePath);
      },
      async saveAs() {
        const content = workspace.dirty ? await collectContent() : pristine;
        const path = await host.saveDialog(workspace.fileName);
        if (!path) {
          await host.finishCloseSave?.(false);
          return;
        }
        try {
          await host.writeFile(path, content);
        } catch (error) {
          workspace.dirty = true;
          refreshChrome();
          ui.toast(`保存失败：${error instanceof Error ? error.message : "无法写入文件"}`);
          await persistRecovery(content);
          await host.finishCloseSave?.(false);
          return;
        }
        workspace.filePath = path;
        workspace.fileName = path.split(/[\\/]/).at(-1) || workspace.fileName;
        workspace.format = detectFormat(workspace.fileName) ?? workspace.format;
        pristine = content;
        baseline = content;
        loadedSerialized = markdown()?.getMarkdown() ?? content;
        workspace.dirty = false;
        await host.addRecent(path);
        refreshChrome();
        ui.toast("已保存");
        await host.clearRecovery?.();
        await host.finishCloseSave?.(true);
      },
      async setView(view: ViewMode) {
        if (view === workspace.view) return;
        if (view === "source") {
          ui.source.value = workspace.getContent();
          markdown()?.unmount();
          html()?.unmount();
          ui.editorHost.classList.add("hidden");
          ui.source.classList.remove("hidden");
          ui.source.focus();
        } else {
          const content = ui.source.value;
          baseline = content;
          showWysiwyg(content);
        }
        workspace.view = view;
        refreshChrome();
        ctx.emit("view/change", view);
      },
      async setFormat(format: DocFormat) {
        if (format === workspace.format) return;
        const content = workspace.getContent();
        if (workspace.format === "markdown" && format === "html") {
          const body = markdown()?.editor ? String(marked.parse(content, { async: false })) : content;
          await workspace.load({
            content: createEmptyHtmlDocument().replace("<h1>未命名文档</h1>\n<p>在此直接编辑页面内容。</p>", body),
            format,
            fileName: workspace.fileName.replace(/\.md$/i, ".html"),
            filePath: null,
          });
          ui.toast("已转为 HTML，请另存为新文件");
        } else {
          await workspace.load({
            content,
            format: "markdown",
            fileName: workspace.fileName.replace(/\.html?$/i, ".md"),
            filePath: null,
          });
          ui.toast("已转为 Markdown，请另存为新文件");
        }
        workspace.dirty = true;
        refreshChrome();
      },
    };

    function showWysiwyg(content: string) {
      ui.source.classList.add("hidden");
      ui.editorHost.classList.remove("hidden");
      const canRender = workspace.format === "html" ? Boolean(html()) : Boolean(markdown());
      if (!canRender) {
        ui.editorHost.classList.add("hidden");
        ui.source.classList.remove("hidden");
        ui.source.value = content;
        workspace.view = "source";
        ui.toast(workspace.format === "html" ? "未安装 HTML 插件，已打开源码" : "未安装 Markdown 插件，已打开源码");
        return;
      }
      if (workspace.format === "html") {
        markdown()?.unmount();
        html()?.mount(content);
        void html()?.editor?.whenReady().then(() => refreshChrome());
      } else {
        html()?.unmount();
        markdown()?.mount(content);
        loadedSerialized = markdown()?.getMarkdown() ?? content;
      }
    }

    async function collectContent() {
      if (workspace.view === "source") {
        const content = workspace.getContent();
        baseline = content;
        showWysiwyg(content);
        workspace.view = "wysiwyg";
        return content;
      }
      return workspace.getContent();
    }

    function refreshChrome() {
      const mark = workspace.dirty ? " •" : "";
      ui.title.textContent = `${workspace.fileName}${mark}`;
      const words = countWords(
        workspace.view === "source"
          ? ui.source.value
          : workspace.format === "html"
            ? html()?.editor?.getBodyText() ?? ""
            : markdown()?.editor?.getText() ?? "",
      );
      ui.statusRight.textContent = `${workspace.format === "html" ? "HTML" : "Markdown"} · ${workspace.view === "source" ? "源码" : "所见即所得"} · ${words} 字`;
      void host.setTitle(`${workspace.fileName}${mark} - tinyEditor`);
      void host.setDirty?.(workspace.dirty);
      if (workspace.dirty) scheduleRecovery();
    }

    let recoveryTimer = 0;
    function scheduleRecovery() {
      window.clearTimeout(recoveryTimer);
      recoveryTimer = window.setTimeout(() => {
        void persistRecovery(workspace.getContent());
      }, 800);
    }

    async function persistRecovery(content: string) {
      await host.writeRecovery?.({
        filePath: workspace.filePath,
        fileName: workspace.fileName,
        format: workspace.format,
        content,
        savedAt: Date.now(),
      });
    }

    async function confirmDiscard() {
      if (!workspace.dirty) return true;
      return window.confirm("当前文档尚未保存，确定离开吗？");
    }

    ui.source.addEventListener("input", () => {
      workspace.setDirty(true);
    });

    ctx.provide("workspace", workspace);
    commands.register("newMarkdown", () => workspace.newDocument("markdown"), "新建 Markdown");
    commands.register("newHtml", () => workspace.newDocument("html"), "新建 HTML");
    commands.register("open", () => workspace.open(), "打开");
    commands.register("save", () => workspace.save(), "保存");
    commands.register("saveAs", () => workspace.saveAs(), "另存为");
    commands.register("source", () => workspace.setView(workspace.view === "source" ? "wysiwyg" : "source"), "切换源码");
    commands.register("toMarkdown", () => workspace.setFormat("markdown"), "转为 Markdown");
    commands.register("toHtml", () => workspace.setFormat("html"), "转为 HTML");

    host.onOpenPath((path) => {
      void workspace.openPath(path);
    });

    ctx.on("document/change", () => {
      if (!loading) workspace.dirty = true;
      refreshChrome();
    });
    ctx.effect(() => window.clearTimeout(recoveryTimer));
    ctx.on("app/ready", () => {
      void (async () => {
        const recovery = (await host.readRecovery?.()) ?? null;
        if (recovery?.content && window.confirm("发现上次未保存的内容，是否恢复？")) {
          await workspace.load({
            content: recovery.content,
            format: recovery.format,
            fileName: recovery.fileName,
            filePath: recovery.filePath,
          });
          workspace.dirty = true;
          refreshChrome();
          return;
        }
        if (recovery?.content) await host.clearRecovery?.();
        const pending = (await host.pendingFile?.()) ?? null;
        if (pending) await workspace.openPath(pending);
        else await workspace.newDocument("markdown");
      })();
    });
  },
};
