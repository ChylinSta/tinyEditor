import type { Plugin } from "../kernel";
import type { HtmlService, MarkdownService, UiService, WorkspaceService } from "../services";

export const toolbarPlugin: Plugin = {
  name: "toolbar",
  inject: ["ui", "workspace"],
  apply(ctx) {
    const ui = ctx.get<UiService>("ui");
    const workspace = ctx.get<WorkspaceService>("workspace");
    const markdown = () => ctx.tryGet<MarkdownService>("markdown");
    const html = () => ctx.tryGet<HtmlService>("html");

    const buttons: { id: string; label: string; run: () => void }[] = [
      { id: "h1", label: "标题", run: () => runFormat("h1") },
      { id: "bold", label: "粗体", run: () => runFormat("bold") },
      { id: "italic", label: "斜体", run: () => runFormat("italic") },
      { id: "strike", label: "删除线", run: () => runFormat("strike") },
      { id: "code", label: "代码", run: () => runFormat("code") },
      { id: "quote", label: "引用", run: () => runFormat("quote") },
      { id: "ul", label: "列表", run: () => runFormat("ul") },
      { id: "ol", label: "编号", run: () => runFormat("ol") },
      { id: "task", label: "任务", run: () => runFormat("task") },
      { id: "table", label: "表格", run: () => runFormat("table") },
      { id: "link", label: "链接", run: () => runFormat("link") },
      { id: "image", label: "图片", run: () => ctx.emit("image/pick") },
      { id: "hr", label: "分割线", run: () => runFormat("hr") },
      { id: "diagram", label: "图表", run: () => ctx.emit("diagram/insert") },
    ];

    ui.toolbar.innerHTML = buttons.map((button) => `<button data-tool="${button.id}">${button.label}</button>`).join("");
    ui.toolbar.querySelectorAll<HTMLButtonElement>("button").forEach((button) => {
      button.addEventListener("mousedown", (event) => event.preventDefault());
      button.addEventListener("click", () => {
        buttons.find((item) => item.id === button.dataset.tool)?.run();
      });
    });

    function htmlMarkActive(editor: NonNullable<ReturnType<typeof markdown>>["editor"], names: string[]): boolean {
      return htmlMarksInSelection(editor, names).length > 0;
    }

    function htmlMarksInSelection(
      editor: NonNullable<ReturnType<typeof markdown>>["editor"],
      names: string[],
    ): Array<{ open: string; close: string }> {
      if (!editor) return [];
      const found: Array<{ open: string; close: string }> = [];
      const { from, to } = editor.state.selection;
      editor.state.doc.nodesBetween(from, to, (node) => {
        node.marks.forEach((mark) => {
          if (mark.type.name !== "inlineHtml") return;
          const open = String(mark.attrs.open ?? "");
          if (names.some((name) => new RegExp(`<${name}\\b`, "i").test(open))) {
            found.push({ open, close: String(mark.attrs.close ?? "") });
          }
        });
      });
      return found;
    }

    function stripNamedTags(
      attrs: { open: string; close: string },
      names: string[],
    ): { open: string; close: string } | null {
      const drop = new RegExp(`</?(?:${names.join("|")})\\b[^>]*>`, "gi");
      const open = attrs.open.replace(drop, "");
      const close = attrs.close.replace(drop, "");
      return open && close ? { open, close } : null;
    }

    function unsetHtmlMarks(editor: NonNullable<ReturnType<typeof markdown>>["editor"], names: string[]): void {
      if (!editor) return;
      const marks = htmlMarksInSelection(editor, names);
      const { from, to } = editor.state.selection;
      let tr = editor.state.tr;
      marks.forEach((attrs) => {
        const type = editor.schema.marks.inlineHtml;
        if (!type) return;
        tr = tr.removeMark(from, to, type.create(attrs));
        const next = stripNamedTags(attrs, names);
        if (next) tr = tr.addMark(from, to, type.create(next));
      });
      editor.view.dispatch(tr);
      editor.commands.focus();
    }

    function runFormat(kind: string) {
      if (workspace.view === "source") return;
      if (workspace.format === "html") {
        runHtml(kind);
        return;
      }
      const editor = markdown()?.editor;
      if (!editor) return;
      const chain = editor.chain().focus();
      if (kind === "h1") chain.toggleHeading({ level: 1 }).run();
      if (kind === "bold") {
        if (htmlMarkActive(editor, ["b", "strong"])) unsetHtmlMarks(editor, ["b", "strong"]);
        else chain.toggleBold().run();
      }
      if (kind === "italic") {
        if (htmlMarkActive(editor, ["i", "em"])) unsetHtmlMarks(editor, ["i", "em"]);
        else chain.toggleItalic().run();
      }
      if (kind === "strike") chain.toggleStrike().run();
      if (kind === "code") chain.toggleCode().run();
      if (kind === "quote") chain.toggleBlockquote().run();
      if (kind === "ul") chain.toggleBulletList().run();
      if (kind === "ol") chain.toggleOrderedList().run();
      if (kind === "task") chain.toggleTaskList().run();
      if (kind === "table") chain.insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run();
      if (kind === "hr") chain.setHorizontalRule().run();
      if (kind === "link") {
        const href = window.prompt("链接地址", "https://");
        if (href) chain.setLink({ href }).run();
      }
    }

    function runHtml(kind: string) {
      const editor = html()?.editor;
      if (!editor) return;
      if (kind === "h1") editor.exec("formatBlock", "h1");
      if (kind === "bold") editor.exec("bold");
      if (kind === "italic") editor.exec("italic");
      if (kind === "strike") editor.exec("strikeThrough");
      if (kind === "ul") editor.exec("insertUnorderedList");
      if (kind === "ol") editor.exec("insertOrderedList");
      if (kind === "hr") editor.exec("insertHorizontalRule");
      if (kind === "table") editor.insertTable();
      if (kind === "quote") editor.insertHtml("<blockquote><p>引用</p></blockquote>");
      if (kind === "code") editor.insertHtml("<pre><code>code</code></pre>");
      if (kind === "task") editor.insertHtml('<p><input type="checkbox" /> 任务</p>');
      if (kind === "link") {
        const href = window.prompt("链接地址", "https://");
        if (href) editor.exec("createLink", href);
      }
    }
  },
};
