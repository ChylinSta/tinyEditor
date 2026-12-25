import { closeHistory } from "@tiptap/pm/history";
import { describe, expect, it } from "vitest";
import { serializePreservedMarkdown, stampMarkdownBlocks } from "../src/markdown-block-meta";
import { createMarkdownEditor } from "../src/markdown-editor";
import { preserveMarkdown } from "../src/markdown-preserve";
import { applyRenderedHtml, applyRenderedText, canRenderHtml, readRawHtmlBlock, sanitizeHtml } from "../src/raw-html-block";

describe("markdown preserve", () => {
  it("keeps original tables and inline HTML when only another block changed", () => {
    const original = `# 往返

| a | b |
| --- | --- |
| 1 | 2 |

Hello <span class="x">world</span>
`;
    const loaded = `# 往返

| a   | b   |
| --- | --- |
| 1   | 2   |

Hello world
`;
    const edited = `# 往返改

| a   | b   |
| --- | --- |
| 1   | 2   |

Hello world
`;
    expect(preserveMarkdown(original, edited, loaded)).toBe(
      '# 往返改\n\n| a | b |\n| --- | --- |\n| 1 | 2 |\n\nHello <span class="x">world</span>\n',
    );
  });

  it("keeps format-only edits instead of restoring the original markup", () => {
    expect(preserveMarkdown("# 往返改\n\n一段 **粗体** 文字\n", "# 往返改\n\n一段 粗体 文字\n", "# 往返改\n\n一段 **粗体** 文字\n")).toBe(
      "# 往返改\n\n一段 粗体 文字\n",
    );
    expect(preserveMarkdown("# 往返改\n\n一段 **粗体** 文字\n", "## 往返改\n\n一段 **粗体** 文字\n", "# 往返改\n\n一段 **粗体** 文字\n")).toBe(
      "## 往返改\n\n一段 **粗体** 文字\n",
    );
    expect(preserveMarkdown("一段 *斜体* 文字\n", "一段 斜体 文字\n", "一段 *斜体* 文字\n")).toBe("一段 斜体 文字\n");
    expect(preserveMarkdown("一段 `代码` 文字\n", "一段 代码 文字\n", "一段 `代码` 文字\n")).toBe("一段 代码 文字\n");
  });

  it("keeps source edits to inline HTML and list markers", () => {
    expect(preserveMarkdown("Hello world\n", "Hello world\n", "Hello world\n")).toBe("Hello world\n");
    expect(preserveMarkdown('Hello <span class="y">world</span>\n', "Hello world\n", "Hello world\n")).toBe(
      'Hello <span class="y">world</span>\n',
    );
    expect(preserveMarkdown("* 一项\n", "- 一项\n", "- 一项\n")).toBe("* 一项\n");
  });

  it("keeps inline HTML when surrounding or inner text changes", () => {
    expect(preserveMarkdown('Hello <span class="x">world</span>\n', "Hello WORLD\n", "Hello world\n")).toBe(
      'Hello <span class="x">WORLD</span>\n',
    );
    expect(preserveMarkdown('Hello <span class="x">world</span> extra\n', "Hello world EXTRA\n", "Hello world extra\n")).toBe(
      'Hello <span class="x">world</span> EXTRA\n',
    );
    expect(preserveMarkdown('Hello <span class="x">world</span>\n', "Hi world\n", "Hello world\n")).toBe(
      'Hi <span class="x">world</span>\n',
    );
    expect(preserveMarkdown('foo <span class="x">foo</span> foo\n', "FOO foo foo\n", "foo foo foo\n")).toBe(
      'FOO <span class="x">foo</span> foo\n',
    );
  });

  it("keeps nested HTML, comments, breaks, and list markers on untouched blocks", () => {
    const nested = preserveMarkdown(
      '# 标题\n\nHello <span class="x"><em>world</em></span>\n',
      "# 标题改\n\nHello *world*\n",
      "# 标题\n\nHello *world*\n",
    );
    expect(nested).toBe('# 标题改\n\nHello <span class="x"><em>world</em></span>\n');

    const comment = preserveMarkdown(
      "# 标题\n\nHello <!-- keep --> world\n",
      "# 标题改\n\nHello &lt;!-- keep --&gt; world\n",
      "# 标题\n\nHello &lt;!-- keep --&gt; world\n",
    );
    expect(comment).toBe("# 标题改\n\nHello <!-- keep --> world\n");

    const breaks = preserveMarkdown("# 标题\n\nHello<br>world\n", "# 标题改\n\nHello  \nworld\n", "# 标题\n\nHello  \nworld\n");
    expect(breaks).toBe("# 标题改\n\nHello<br>world\n");

    const list = preserveMarkdown("* 一项\n* 二项\n", "- 一项改\n- 二项\n", "- 一项\n- 二项\n");
    expect(list).toBe("* 一项改\n* 二项\n");
  });

  it("keeps block comments and nearby paragraphs", () => {
    const original = "# 标题\n\n<!-- keep -->\n\nHello world\n";
    const loaded = "# 标题\n\n&lt;!-- keep --&gt;\n\nHello world\n";
    const edited = "# 标题改\n\n&lt;!-- keep --&gt;\n\nHello world\n";
    const preserved = preserveMarkdown(original, edited, loaded);
    expect(preserved).toBe("# 标题改\n\n<!-- keep -->\n\nHello world\n");

    const editedWorld = preserveMarkdown("Hello world\n\n<!-- keep -->\n", "Hello WORLD\n\n&lt;!-- keep --&gt;\n", "Hello world\n\n&lt;!-- keep --&gt;\n");
    expect(editedWorld).toBe("Hello WORLD\n\n<!-- keep -->\n");
  });

  it("edits text beside inline comments without corrupting the comment", () => {
    const preserved = preserveMarkdown(
      "Hello <!-- keep --> world\n",
      "Hello &lt;!-- keep --&gt; WORLD\n",
      "Hello &lt;!-- keep --&gt; world\n",
    );
    expect(preserved).toBe("Hello <!-- keep --> WORLD\n");
  });

  it("does not leave broken tags after deleting or rewriting across a tag", () => {
    const deleted = preserveMarkdown('Hello <span class="x">world</span>\n', "Hello\n", "Hello world\n");
    expect(deleted).toBe("Hello\n");

    const crossed = preserveMarkdown(
      'Hello <span class="x">world</span> extra\n',
      "Hello WORLD EXTRA\n",
      "Hello world extra\n",
    );
    expect(crossed).toBe('Hello <span class="x">WORLD</span> EXTRA\n');
  });

  it("does not restore Markdown formatting the user removed beside inline HTML", () => {
    const preserved = preserveMarkdown(
      'Hello **bold** and <span class="x">world</span>\n',
      "Hello bold and world\n",
      "Hello **bold** and world\n",
    );
    expect(preserved).toBe('Hello bold and <span class="x">world</span>\n');
  });

  it("keeps list type changes", () => {
    expect(preserveMarkdown("1. 一项\n2. 二项\n", "- 一项\n- 二项\n", "1. 一项\n2. 二项\n")).toBe("- 一项\n- 二项\n");
    expect(preserveMarkdown("* 一项\n* 二项\n", "1. 一项\n2. 二项\n", "- 一项\n- 二项\n")).toBe("1. 一项\n2. 二项\n");
  });

  it("keeps comments inside edited code fences", () => {
    const preserved = preserveMarkdown(
      "```\nkeep\n<!-- in code -->\n```\n",
      "```\nkept\n<!-- in code -->\n```\n",
      "```\nkeep\n<!-- in code -->\n```\n",
    );
    expect(preserved).toBe("```\nkept\n<!-- in code -->\n```\n");
  });

  it("uses the latest saved baseline when the user reverts an edit", () => {
    const first = preserveMarkdown('Hello <span class="x">world</span>\n', "Hello WORLD\n", "Hello world\n");
    expect(first).toBe('Hello <span class="x">WORLD</span>\n');
    const second = preserveMarkdown(first, "Hello world\n", "Hello WORLD\n");
    expect(second).toBe('Hello <span class="x">world</span>\n');
  });
});

function replaceText(editor: ReturnType<typeof createMarkdownEditor>, search: string, replacement: string): void {
  let found = false;
  editor.state.doc.descendants((node, pos) => {
    if (found || node.type.name !== "rawHtmlBlock") return;
    const raw = String(node.attrs.raw ?? "");
    const index = raw.indexOf(search);
    if (index === -1) return;
    found = true;
    editor.view.dispatch(
      editor.state.tr.setNodeMarkup(pos, undefined, {
        ...node.attrs,
        raw: `${raw.slice(0, index)}${replacement}${raw.slice(index + search.length)}`,
      }),
    );
  });
  if (found) return;
  let from = -1;
  editor.state.doc.descendants((node, pos) => {
    if (!node.isText || !node.text || from !== -1) return;
    const index = node.text.indexOf(search);
    if (index !== -1) from = pos + index;
  });
  if (from !== -1) {
    editor.commands.setTextSelection({ from, to: from + search.length });
    if (!replacement) editor.view.dispatch(editor.state.tr.delete(from, from + search.length));
    else editor.view.dispatch(editor.state.tr.insertText(replacement, from, from + search.length));
    return;
  }
  const text = editor.state.doc.textBetween(0, editor.state.doc.content.size, "", "");
  const index = text.indexOf(search);
  if (index === -1) return;
  let seen = 0;
  let startPos = -1;
  let endPos = -1;
  editor.state.doc.descendants((node, pos) => {
    if (!node.isText || !node.text || endPos !== -1) return;
    const nodeStart = seen;
    seen += node.text.length;
    if (startPos === -1 && index < seen) startPos = pos + (index - nodeStart);
    if (startPos !== -1 && index + search.length <= seen) endPos = pos + (index + search.length - nodeStart);
  });
  if (startPos === -1 || endPos === -1) return;
  editor.commands.setTextSelection({ from: startPos, to: endPos });
  editor.view.dispatch(editor.state.tr.insertText(replacement, startPos, endPos));
}

function replaceAcross(editor: ReturnType<typeof createMarkdownEditor>, search: string, replacement: string): void {
  const text = editor.state.doc.textBetween(0, editor.state.doc.content.size, "", "");
  const index = text.indexOf(search);
  let seen = 0;
  let from = -1;
  let to = -1;
  editor.state.doc.descendants((node, pos) => {
    if (!node.isText || !node.text || to !== -1) return;
    const start = seen;
    seen += node.text.length;
    if (from === -1 && index < seen) from = pos + (index - start);
    if (from !== -1 && index + search.length <= seen) to = pos + (index + search.length - start);
  });
  editor.commands.setTextSelection({ from, to });
  editor.view.dispatch(editor.state.tr.insertText(replacement, from, to));
}

function typeAcross(editor: ReturnType<typeof createMarkdownEditor>, search: string, replacement: string): void {
  const text = editor.state.doc.textBetween(0, editor.state.doc.content.size, "", "");
  const index = text.indexOf(search);
  let seen = 0;
  let from = -1;
  let to = -1;
  editor.state.doc.descendants((node, pos) => {
    if (!node.isText || !node.text || to !== -1) return;
    const start = seen;
    seen += node.text.length;
    if (from === -1 && index < seen) from = pos + (index - start);
    if (from !== -1 && index + search.length <= seen) to = pos + (index + search.length - start);
  });
  editor.commands.setTextSelection({ from, to });
  const chars = [...replacement];
  editor.view.dispatch(editor.state.tr.insertText(chars[0] ?? "", from, to));
  for (const char of chars.slice(1)) {
    const cursor = editor.state.selection.from;
    editor.view.dispatch(editor.state.tr.insertText(char, cursor, cursor));
  }
}

function typeIntoEmptyHtml(source: string, text: string): string {
  return editMarkdown(source, (editor) => {
    const view = editor.view.dom.querySelector(".te-html-render");
    if (!(view instanceof HTMLElement)) return;
    const empty = [...view.querySelectorAll("div, p")].filter((node) => !(node.textContent ?? "").trim());
    const host = empty.at(-1) ?? view.querySelector("div, p") ?? view;
    host.querySelector("br[data-te-caret]")?.remove();
    host.appendChild(document.createTextNode(text));
    view.dispatchEvent(new KeyboardEvent("keyup", { key: "t", bubbles: true }));
    view.dispatchEvent(new InputEvent("input", { bubbles: true }));
  });
}

function undoHtmlDeletes(source: string, offset: number, count: number, typed: string): string {
  return editMarkdown(source, (editor) => {
    const view = editor.view.dom.querySelector(".te-html-render");
    if (!(view instanceof HTMLElement) || !placeHtmlCaret(view, offset)) return;
    view.focus();
    let caret = offset;
    for (let index = 0; index < count; index += 1) {
      const live = editor.view.dom.querySelector(".te-html-render");
      if (!(live instanceof HTMLElement)) return;
      live.dispatchEvent(new KeyboardEvent("keydown", { key: "Backspace", bubbles: true }));
      const previous = htmlTextPoint(live, caret - 1);
      previous?.node.deleteData(previous.offset, 1);
      caret -= 1;
      placeHtmlCaret(live, caret);
      live.dispatchEvent(new KeyboardEvent("keyup", { key: "Backspace", bubbles: true }));
      live.dispatchEvent(new InputEvent("input", { bubbles: true }));
    }
    const block = editor.view.dom.querySelector(".te-html-block");
    block?.dispatchEvent(new KeyboardEvent("keydown", { key: "z", ctrlKey: true, bubbles: true }));
    const live = editor.view.dom.querySelector(".te-html-render");
    if (!(live instanceof HTMLElement)) return;
    const restored = htmlTextPoint(live, offset);
    if (!restored) return;
    restored.node.insertData(restored.offset, typed);
    placeHtmlCaret(live, offset + typed.length);
    live.dispatchEvent(new KeyboardEvent("keyup", { key: typed, bubbles: true }));
    live.dispatchEvent(new InputEvent("input", { bubbles: true }));
  });
}

function undoHtmlDelete(source: string, offset: number, key: "Backspace" | "Delete", typed: string): string {
  return editMarkdown(source, (editor) => {
    const view = editor.view.dom.querySelector(".te-html-render");
    if (!(view instanceof HTMLElement)) return;
    if (!placeHtmlCaret(view, offset)) return;
    view.focus();
    view.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true }));
    const point = htmlTextPoint(view, offset);
    if (!point) return;
    if (key === "Backspace" && offset > 0) {
      const previous = htmlTextPoint(view, offset - 1);
      previous?.node.deleteData(previous.offset, 1);
    }
    if (key === "Delete") point.node.deleteData(point.offset, 1);
    placeHtmlCaret(view, key === "Backspace" ? Math.max(0, offset - 1) : offset);
    view.dispatchEvent(new KeyboardEvent("keyup", { key, bubbles: true }));
    view.dispatchEvent(new InputEvent("input", { bubbles: true }));
    const block = editor.view.dom.querySelector(".te-html-block");
    block?.dispatchEvent(new KeyboardEvent("keydown", { key: "z", ctrlKey: true, bubbles: true }));
    const live = editor.view.dom.querySelector(".te-html-render");
    if (!(live instanceof HTMLElement)) return;
    const restored = htmlTextPoint(live, offset);
    if (!restored) return;
    restored.node.insertData(restored.offset, typed);
    placeHtmlCaret(live, offset + typed.length);
    live.dispatchEvent(new KeyboardEvent("keyup", { key: typed, bubbles: true }));
    live.dispatchEvent(new InputEvent("input", { bubbles: true }));
  });
}

function deleteHtmlByKey(source: string, key: "Backspace" | "Delete", selectAll: boolean, search = ""): string {
  return editMarkdown(source, (editor) => {
    const view = editor.view.dom.querySelector(".te-html-render");
    if (!(view instanceof HTMLElement)) return;
    const target = search
      ? [...view.querySelectorAll("*")].find((node) => node.textContent === search) ?? view
      : view;
    const selection = window.getSelection();
    const range = document.createRange();
    if (selectAll || search) range.selectNodeContents(target);
    else {
      const text = firstText(view);
      if (!text) return;
      range.setStart(text, Math.max(0, text.data.length - 1));
      range.setEnd(text, text.data.length);
    }
    selection?.removeAllRanges();
    selection?.addRange(range);
    view.focus();
    view.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true }));
    const selected = selection?.toString() ?? "";
    if (selected) {
      range.deleteContents();
      if (!view.textContent) {
        const block = view.querySelector("div, p") ?? view;
        if (!block.querySelector("br")) block.appendChild(document.createElement("br"));
      }
    } else if (!selectAll) {
      const text = firstText(view);
      if (text && text.data) text.data = text.data.slice(0, -1);
    }
    view.dispatchEvent(new KeyboardEvent("keyup", { key, bubbles: true }));
    view.dispatchEvent(new InputEvent("input", { bubbles: true }));
  });
}

function htmlTextPoint(root: Node, offset: number): { node: Text; offset: number } | null {
  let remaining = offset;
  const visit = (node: Node): { node: Text; offset: number } | null => {
    if (node.nodeType === 3) {
      const text = node as Text;
      if (remaining <= text.data.length) return { node: text, offset: remaining };
      remaining -= text.data.length;
      return null;
    }
    for (const child of node.childNodes) {
      const found = visit(child);
      if (found) return found;
    }
    return null;
  };
  return visit(root);
}

function placeHtmlCaret(root: HTMLElement, offset: number): boolean {
  const point = htmlTextPoint(root, offset);
  if (!point) return false;
  const selection = window.getSelection();
  const range = document.createRange();
  range.setStart(point.node, point.offset);
  range.collapse(true);
  selection?.removeAllRanges();
  selection?.addRange(range);
  return true;
}

function firstText(root: Node): Text | null {
  if (root.nodeType === 3) return root as Text;
  for (const child of root.childNodes) {
    const found = firstText(child);
    if (found) return found;
  }
  return null;
}

function editRenderedCleared(source: string): string {
  return editMarkdown(source, (editor) => {
    editor.state.doc.descendants((node, pos) => {
      if (node.type.name !== "rawHtmlBlock") return;
      const host = document.createElement("div");
      host.innerHTML = sanitizeHtml(String(node.attrs.raw ?? ""));
      host.querySelector("div")?.replaceChildren();
      const next = applyRenderedHtml(String(node.attrs.raw ?? ""), host);
      if (next !== null) editor.view.dispatch(editor.state.tr.setNodeMarkup(pos, undefined, { ...node.attrs, raw: next }));
    });
  });
}

function editRendered(source: string, search: string, replacement: string): string {
  return editMarkdown(source, (editor) => {
    editor.state.doc.descendants((node, pos) => {
      if (node.type.name !== "rawHtmlBlock") return;
      const host = document.createElement("div");
      host.innerHTML = sanitizeHtml(String(node.attrs.raw ?? ""));
      const walk = (current: Node): boolean => {
        if (current.nodeType === 3 && current.textContent?.includes(search)) {
          current.textContent = current.textContent.replace(search, replacement);
          return true;
        }
        return [...current.childNodes].some(walk);
      };
      walk(host);
      const next = applyRenderedHtml(String(node.attrs.raw ?? ""), host);
      if (next) editor.view.dispatch(editor.state.tr.setNodeMarkup(pos, undefined, { ...node.attrs, raw: next }));
    });
  });
}

function editRawHtmlSource(
  source: string,
  edit: (view: HTMLElement, editor: ReturnType<typeof createMarkdownEditor>) => void,
): string {
  return editMarkdown(source, (editor) => {
    const view = editor.view.dom.querySelector(".te-raw-html");
    if (!(view instanceof HTMLElement)) return;
    view.focus();
    edit(view, editor);
  });
}

function commitRawHtml(view: HTMLElement, key: string): void {
  view.dispatchEvent(new KeyboardEvent("keyup", { key, bubbles: true }));
  view.dispatchEvent(new InputEvent("input", { bubbles: true }));
}

function editMarkdown(source: string, edit: (editor: ReturnType<typeof createMarkdownEditor>) => void): string {
  const host = document.createElement("div");
  document.body.appendChild(host);
  const editor = createMarkdownEditor(host, source, () => {});
  stampMarkdownBlocks(editor, source);
  edit(editor);
  const saved = serializePreservedMarkdown(editor);
  editor.destroy();
  host.remove();
  return saved;
}

describe("markdown block preservation", () => {
  const doc = "# 标题\n\n<!-- keep -->\n\nHello world\n";

  it("keeps an untouched document byte-equivalent in content", () => {
    expect(editMarkdown(doc, () => {})).toBe("# 标题\n\n<!-- keep -->\n\nHello world\n");
    expect(editMarkdown('Hello <span class="x">world</span>\n', () => {})).toBe('Hello <span class="x">world</span>\n');
  });

  it("deletes paragraphs and block comments instead of restoring them", () => {
    const withoutParagraph = editMarkdown(doc, (editor) => {
      const last = editor.state.doc.lastChild;
      if (!last) return;
      const pos = editor.state.doc.content.size - last.nodeSize;
      editor.view.dispatch(editor.state.tr.delete(pos, pos + last.nodeSize));
    });
    expect(withoutParagraph).toBe("# 标题\n\n<!-- keep -->\n");

    const withoutComment = editMarkdown(doc, (editor) => {
      const comment = editor.state.doc.child(1);
      let pos = 0;
      editor.state.doc.forEach((node, offset, index) => {
        if (index === 1) pos = offset;
        void node;
      });
      editor.view.dispatch(editor.state.tr.delete(pos, pos + comment.nodeSize));
    });
    expect(withoutComment).toBe("# 标题\n\nHello world\n");
  });

  it("adds a paragraph without duplicating the previous block", () => {
    const saved = editMarkdown(doc, (editor) => {
      editor.commands.insertContentAt(editor.state.doc.content.size, {
        type: "paragraph",
        content: [{ type: "text", text: "新增" }],
      });
    });
    expect(saved).toBe("# 标题\n\n<!-- keep -->\n\nHello world\n\n新增\n");
  });

  it("keeps edits and deletions of inline comments", () => {
    const edited = editMarkdown("Hello <!-- keep --> world\n", (editor) => {
      replaceText(editor, "keep", "kept");
    });
    expect(edited).toBe("Hello <!-- kept --> world\n");

    const removed = editMarkdown("Hello <!-- keep --> world\n", (editor) => {
      replaceText(editor, "<!-- keep -->", "");
    });
    expect(removed).toBe("Hello  world\n");
  });

  it("keeps loose lists, spans, and emphasis when only the title changes", () => {
    const source = `# 标题

* 一项

* 二项

Hello <span class="x">world</span>

一段 _斜体_ 文字
`;
    const saved = editMarkdown(source, (editor) => {
      replaceText(editor, "标题", "标题改");
    });
    expect(saved).toBe('# 标题改\n\n* 一项\n\n* 二项\n\nHello <span class="x">world</span>\n\n一段 _斜体_ 文字\n');
  });

  it("keeps quotes, fenced blanks, indented code, and HTML blocks as whole units", () => {
    const quote = editMarkdown("> 引用一\n>\n> 引用二\n\n后一段\n", (editor) => {
      replaceText(editor, "后一段", "后一段改");
    });
    expect(quote).toBe("> 引用一\n>\n> 引用二\n\n后一段改\n");

    const fence = editMarkdown("```\nkeep\n\n<!-- in code -->\n```\n\n后一段\n", (editor) => {
      replaceText(editor, "后一段", "后一段改");
    });
    expect(fence).toBe("```\nkeep\n\n<!-- in code -->\n```\n\n后一段改\n");

    const indent = editMarkdown("    code\n\n    more\n\npara\n", (editor) => {
      replaceText(editor, "para", "para改");
    });
    expect(indent).toBe("    code\n\n    more\n\npara改\n");

    const html = editMarkdown("<div>hello</div>\n\n后一段\n", (editor) => {
      replaceText(editor, "后一段", "后一段改");
    });
    expect(html).toBe("<div>hello</div>\n\n后一段改\n");
  });

  it("keeps a span when a rewrite crosses the tag boundary", () => {
    const saved = editMarkdown('Hello <span class="x">world</span> extra\n', (editor) => {
      replaceText(editor, "world extra", "WORLD EXTRA");
    });
    expect(saved).toBe('Hello <span class="x">WORLD</span> EXTRA\n');
  });

  it("does not split a single-character paragraph that contains inline HTML", () => {
    for (const lead of ["A", "I", "1", "中"]) {
      const saved = editMarkdown(`${lead} <span class="x">world</span>\n`, (editor) => {
        replaceText(editor, lead, "B");
      });
      expect(saved).toBe(`B <span class="x">world</span>\n`);
    }
  });

  it("does not let an unclosed HTML block swallow the next paragraph", () => {
    const host = document.createElement("div");
    document.body.appendChild(host);
    const editor = createMarkdownEditor(host, "<div>\nhello\n\n后一段\n", () => {});
    stampMarkdownBlocks(editor, "<div>\nhello\n\n后一段\n");
    const types: string[] = [];
    editor.state.doc.forEach((node) => types.push(`${node.type.name}:${node.textContent}`));
    expect(types.some((item) => item.startsWith("paragraph:后一段"))).toBe(true);
    expect(types.some((item) => item.includes("后一段") && item.startsWith("rawHtmlBlock"))).toBe(false);
    replaceText(editor, "后一段", "后一段改");
    const saved = serializePreservedMarkdown(editor);
    expect(saved).toBe("<div>\nhello\n\n后一段改\n");
    editor.destroy();
    host.remove();
  });

  it("lets the user edit text inside a raw HTML block", () => {
    const saved = editMarkdown("<div>\nhello\n\nworld\n</div>\n\n后一段\n", (editor) => {
      replaceText(editor, "hello", "hallo");
    });
    expect(saved).toBe("<div>\nhallo\n\nworld\n</div>\n\n后一段\n");
  });

  it("keeps HTML blocks, references, footnotes, and front matter on dirty save", () => {
    const html = editMarkdown("<div>\nhello\n\nworld\n</div>\n\n后一段\n", (editor) => {
      replaceText(editor, "后一段", "后一段改");
    });
    expect(html).toBe("<div>\nhello\n\nworld\n</div>\n\n后一段改\n");

    const link = editMarkdown("See [docs]\n\n[docs]: https://example.com\n", (editor) => {
      replaceText(editor, "See", "SeeX");
    });
    expect(link).toBe("SeeX [docs]\n\n[docs]: https://example.com\n");

    const footnote = editMarkdown("Hello[^1]\n\n[^1]: note\n", (editor) => {
      replaceText(editor, "Hello", "HelloX");
    });
    expect(footnote).toBe("HelloX[^1]\n\n[^1]: note\n");

    const front = editMarkdown("---\ntitle: x\n---\n\nHello\n", (editor) => {
      replaceText(editor, "Hello", "HelloX");
    });
    expect(front).toBe("---\ntitle: x\n---\n\nHelloX\n");
  });

  it("does not move a span onto the wrong text or drop an insertion", () => {
    const remapped = editMarkdown('Hello <span class="x">world</span> extra\n', (editor) => {
      replaceText(editor, "Hello world", "Hi WORLD");
    });
    expect(remapped).toBe("Hi WORLD extra\n");

    const inserted = editMarkdown('Hello <span class="x">world</span> extra\n', (editor) => {
      replaceText(editor, "world", "world!");
    });
    expect(inserted).toBe('Hello <span class="x">world!</span> extra\n');
  });

  it("keeps sidecar metadata when the editor stamps itself on create", () => {
    const host = document.createElement("div");
    document.body.appendChild(host);
    const editor = createMarkdownEditor(host, "See [docs]\n\n[docs]: https://example.com\n", () => {});
    replaceText(editor, "See", "SeeX");
    const saved = serializePreservedMarkdown(editor);
    expect(saved).toBe("SeeX [docs]\n\n[docs]: https://example.com\n");
    editor.destroy();
    host.remove();
  });

  it("preserves unclosed comments, directives, and CommonMark HTML blocks", () => {
    const comment = editMarkdown("<!-- keep\n\n后一段\n", () => {});
    expect(comment).toBe("<!-- keep\n\n后一段\n");

    const pi = editMarkdown("<?php echo 1; ?>\n\n后一段\n", (editor) => {
      replaceText(editor, "后一段", "后一段改");
    });
    expect(pi).toBe("<?php echo 1; ?>\n\n后一段改\n");

    const auto = editMarkdown("<https://example.com>\n", () => {});
    expect(auto).toBe("<https://example.com>\n");

    const body = editMarkdown('<div class="note">\n\n这是正文段落。\n\n</div>\n', (editor) => {
      replaceText(editor, "这是正文段落。", "正文已改");
    });
    expect(body).toBe('<div class="note">\n\n正文已改\n\n</div>\n');

    const custom = editMarkdown("Hello\n<custom-tag>\n后一段\n", () => {});
    expect(custom).toBe("Hello\n<custom-tag>\n后一段\n");

    const front = editMarkdown("---\ntitle: x\n---\n\nHello\n", (editor) => {
      replaceText(editor, "Hello", "HelloX");
    });
    expect(front).toBe("---\ntitle: x\n---\n\nHelloX\n");
  });

  it("does not restore a cleared raw HTML block or corrupt HTML emphasis and links", () => {
    const cleared = editMarkdown("<div>\nhello\n\nworld\n</div>\n\n后一段\n", (editor) => {
      editor.state.doc.descendants((node, pos) => {
        if (node.type.name !== "rawHtmlBlock") return;
        editor.view.dispatch(editor.state.tr.setNodeMarkup(pos, undefined, { ...node.attrs, raw: "" }));
      });
    });
    expect(cleared).toBe("后一段\n");

    const bold = editMarkdown("Hello <b>world</b> extra\n", (editor) => {
      replaceText(editor, "world", "WORLD");
    });
    expect(bold).toBe("Hello <b>WORLD</b> extra\n");

    const link = editMarkdown('Hello <a href="https://x.test">world</a> extra\n', (editor) => {
      replaceText(editor, "world extra", "WORLD EXTRA");
    });
    expect(link).toBe('Hello <a href="https://x.test">WORLD</a> EXTRA\n');
  });

  it("keeps attributed links, nested HTML, SVG, and blank-line HTML blocks intact", () => {
    expect(
      editMarkdown('Hello <a href="https://x.test?q=a&b=c" title="a>b">world</a>\n', (editor) => {
        replaceText(editor, "world", "WORLD");
      }),
    ).toBe('Hello <a href="https://x.test?q=a&b=c" title="a>b">WORLD</a>\n');

    expect(
      editMarkdown('Hello <span class="x"><b>world</b></span> extra\n', (editor) => {
        replaceText(editor, "world", "WORLD");
      }),
    ).toBe('Hello <span class="x"><b>WORLD</b></span> extra\n');

    expect(applyRenderedText('<div title="hello">hello</div>', "hallo")).toBe('<div title="hello">hallo</div>');
    expect(sanitizeHtml('<iframe srcdoc="x"></iframe><object data="x"></object><embed src="x"><form></form>')).toBe("");
    expect(canRenderHtml("<script>alert(1)</script>")).toBe(false);
    expect(canRenderHtml('<svg onload="alert(1)"><script>alert(1)</script></svg>')).toBe(false);

    expect(
      editMarkdown('<svg onload="alert(1)"><script>alert(1)</script></svg>\n\n后一段\n', (editor) => {
        replaceText(editor, "后一段", "后一段改");
      }),
    ).toBe('<svg onload="alert(1)"><script>alert(1)</script></svg>\n\n后一段改\n');

    expect(
      editMarkdown("<div>\nhello\n\nworld\n</div>\n\n后一段\n", (editor) => {
        replaceText(editor, "后一段", "后一段改");
      }),
    ).toBe("<div>\nhello\n\nworld\n</div>\n\n后一段改\n");
  });

  it("saves HTML bold removal, multi-node HTML edits, mixed inline HTML, and autolinks exactly", () => {
    expect(
      editMarkdown("Hello <b>world</b> extra\n", (editor) => {
        replaceText(editor, "world", "world");
        let from = -1;
        editor.state.doc.descendants((node, pos) => {
          if (node.isText && node.text === "world") from = pos;
        });
        editor.commands.setTextSelection({ from, to: from + 5 });
        const mark = editor.schema.marks.inlineHtml?.create({ open: "<b>", close: "</b>" });
        if (mark) editor.view.dispatch(editor.state.tr.removeMark(from, from + 5, mark));
      }),
    ).toBe("Hello world extra\n");

    expect(editRendered("<table><tr><td>cell</td><td>keep</td></tr></table>\n", "cell", "CELL")).toBe(
      "<table><tr><td>CELL</td><td>keep</td></tr></table>\n",
    );
    expect(editRendered("<div>hello <b>world</b></div>\n", "world", "WORLD")).toBe("<div>hello <b>WORLD</b></div>\n");
    expect(editRendered("<div>\nhello\n\nworld\n</div>\n", "hello", "hallo")).toBe("<div>\nhallo\n\nworld\n</div>\n");

    expect(
      editMarkdown('Hello <span class="x">hello <b>world</b></span>\n', (editor) => {
        replaceText(editor, "world", "WORLD");
      }),
    ).toBe('Hello <span class="x">hello <b>WORLD</b></span>\n');

    const host = document.createElement("div");
    document.body.appendChild(host);
    const auto = createMarkdownEditor(host, "See <https://example.com> now\n", () => {});
    expect(auto.getHTML()).toBe(
      '<p>See <a target="_blank" rel="noopener noreferrer nofollow" href="https://example.com">https://example.com</a> now</p>',
    );
    expect(serializePreservedMarkdown(auto)).toBe("See <https://example.com> now\n");
    auto.destroy();

    const danger = createMarkdownEditor(host, 'Hello <a href="javascript:alert(1)" onclick="alert(1)">world</a>\n', () => {});
    expect(danger.getHTML()).toBe('<p>Hello <a href="#" data-inline-html="true">world</a></p>');
    expect(serializePreservedMarkdown(danger)).toBe(
      'Hello <a href="javascript:alert(1)" onclick="alert(1)">world</a>\n',
    );
    danger.destroy();
    host.remove();

    expect(
      editMarkdown('Hello <span class="x"><b>world</b></span> extra\n', (editor) => {
        let from = -1;
        editor.state.doc.descendants((node, pos) => {
          if (node.isText && node.text === "world") from = pos;
        });
        editor.commands.setTextSelection({ from, to: from + 5 });
        const current = editor.state.doc.nodeAt(from)?.marks.find((item) => item.type.name === "inlineHtml");
        const type = editor.schema.marks.inlineHtml;
        if (current && type) {
          let tr = editor.state.tr.removeMark(from, from + 5, current);
          tr = tr.addMark(from, from + 5, type.create({ open: '<span class="x">', close: "</span>" }));
          editor.view.dispatch(tr);
        }
      }),
    ).toBe('Hello <span class="x">world</span> extra\n');

    expect(readRawHtmlBlock("<div>\nhello\n\n后一段\n\n</div>\n", true)).toBe("<div>\nhello");
    const split = editMarkdown("<div>\nhello\n\n后一段\n\n</div>\n", (editor) => {
      replaceText(editor, "后一段", "后一段改");
    });
    expect(split).toBe("<div>\nhello\n\n后一段改\n\n</div>\n");
  });

  it("keeps keyboard deletions, cross-tag rewrites, paragraph entities, and nested tag order", () => {
    expect(deleteHtmlByKey("<div>hello</div>\n", "Backspace", true)).toBe("<div></div>\n");
    expect(deleteHtmlByKey("<div>hello</div>\n", "Delete", true)).toBe("<div></div>\n");
    expect(deleteHtmlByKey("<div>hello</div>\n", "Backspace", false)).toBe("<div>hell</div>\n");
    expect(
      editMarkdown("<div>hello</div>\n", (editor) => {
        const view = editor.view.dom.querySelector(".te-html-render");
        if (!(view instanceof HTMLElement)) return;
        const text = view.querySelector("div")?.firstChild;
        if (!text) return;
        const selection = window.getSelection();
        const range = document.createRange();
        range.setStart(text, Math.max(0, (text.textContent ?? "").length - 1));
        range.setEnd(text, (text.textContent ?? "").length);
        selection?.removeAllRanges();
        selection?.addRange(range);
        view.focus();
        range.deleteContents();
        view.dispatchEvent(new KeyboardEvent("keyup", { key: "Backspace", bubbles: true }));
        view.dispatchEvent(new InputEvent("input", { bubbles: true }));
        editor.commands.undo();
        const live = editor.view.dom.querySelector(".te-html-render");
        const restoredSelection = window.getSelection();
        const restoredRange = restoredSelection?.rangeCount ? restoredSelection.getRangeAt(0) : null;
        const prefix = restoredRange?.cloneRange();
        if (live && prefix && restoredRange) {
          prefix.selectNodeContents(live);
          prefix.setEnd(restoredRange.startContainer, restoredRange.startOffset);
          expect(live.textContent).toBe("hello");
          expect(prefix.toString().length).toBe(5);
        }
      }),
    ).toBe("<div>hello</div>\n");
    expect(undoHtmlDelete("<div>hello</div>\n", 3, "Backspace", "X")).toBe("<div>helXlo</div>\n");
    expect(undoHtmlDelete("<div>aaa</div>\n", 2, "Backspace", "X")).toBe("<div>aaXa</div>\n");
    expect(undoHtmlDelete("<div>hello</div>\n", 0, "Delete", "X")).toBe("<div>Xhello</div>\n");
    expect(undoHtmlDelete("<div>hello</div>\n", 5, "Backspace", "X")).toBe("<div>helloX</div>\n");
    expect(undoHtmlDelete("<div>hello</div>\n", 4, "Backspace", "X")).toBe("<div>hellXo</div>\n");
    expect(undoHtmlDelete("<div>abca</div>\n", 2, "Backspace", "X")).toBe("<div>abXca</div>\n");
    expect(undoHtmlDelete("<div>hello <b>world</b></div>\n", 9, "Backspace", "X")).toBe("<div>hello <b>worXld</b></div>\n");
    expect(undoHtmlDelete("<div>hello</div>\n", 2, "Delete", "X")).toBe("<div>heXllo</div>\n");
    expect(undoHtmlDeletes("<div>hello</div>\n", 5, 3, "X")).toBe("<div>helloX</div>\n");
    expect(
      editMarkdown("<div>hello</div>\n", (editor) => {
        const view = editor.view.dom.querySelector(".te-html-render");
        if (!(view instanceof HTMLElement) || !placeHtmlCaret(view, 5)) return;
        view.focus();
        view.dispatchEvent(new KeyboardEvent("keydown", { key: "Backspace", bubbles: true }));
        htmlTextPoint(view, 4)?.node.deleteData(4, 1);
        placeHtmlCaret(view, 4);
        view.dispatchEvent(new KeyboardEvent("keyup", { key: "Backspace", bubbles: true }));
        view.dispatchEvent(new InputEvent("input", { bubbles: true }));
        const moved = editor.view.dom.querySelector(".te-html-render");
        if (!(moved instanceof HTMLElement) || !placeHtmlCaret(moved, 3)) return;
        moved.dispatchEvent(new KeyboardEvent("keydown", { key: "Backspace", bubbles: true }));
        htmlTextPoint(moved, 2)?.node.deleteData(2, 1);
        placeHtmlCaret(moved, 2);
        moved.dispatchEvent(new KeyboardEvent("keyup", { key: "Backspace", bubbles: true }));
        moved.dispatchEvent(new InputEvent("input", { bubbles: true }));
        editor.view.dom.querySelector(".te-html-block")?.dispatchEvent(new KeyboardEvent("keydown", { key: "z", ctrlKey: true, bubbles: true }));
        const live = editor.view.dom.querySelector(".te-html-render");
        if (!(live instanceof HTMLElement)) return;
        htmlTextPoint(live, 5)?.node.insertData(5, "X");
        placeHtmlCaret(live, 6);
        live.dispatchEvent(new KeyboardEvent("keyup", { key: "X", bubbles: true }));
        live.dispatchEvent(new InputEvent("input", { bubbles: true }));
      }),
    ).toBe("<div>helloX</div>\n");
    expect(
      editMarkdown("<div>hello</div>\n\n<div>world</div>\n", (editor) => {
        const views = [...editor.view.dom.querySelectorAll(".te-html-render")];
        const first = views[0];
        const second = views[1];
        if (!(first instanceof HTMLElement) || !(second instanceof HTMLElement)) return;
        placeHtmlCaret(first, 5);
        first.focus();
        first.dispatchEvent(new KeyboardEvent("keydown", { key: "Backspace", bubbles: true }));
        htmlTextPoint(first, 4)?.node.deleteData(4, 1);
        first.dispatchEvent(new KeyboardEvent("keyup", { key: "Backspace", bubbles: true }));
        first.dispatchEvent(new InputEvent("input", { bubbles: true }));
        const next = editor.view.dom.querySelectorAll(".te-html-render")[1];
        if (!(next instanceof HTMLElement)) return;
        placeHtmlCaret(next, 5);
        next.focus();
        next.dispatchEvent(new KeyboardEvent("keydown", { key: "Backspace", bubbles: true }));
        htmlTextPoint(next, 4)?.node.deleteData(4, 1);
        next.dispatchEvent(new KeyboardEvent("keyup", { key: "Backspace", bubbles: true }));
        next.dispatchEvent(new InputEvent("input", { bubbles: true }));
        editor.commands.undo();
      }),
    ).toBe("<div>hell</div>\n\n<div>world</div>\n");
    expect(undoHtmlDeletes("<div>hello</div>\n", 5, 1, "X")).toBe("<div>helloX</div>\n");
    expect(editMarkdown("<!-- keep me\n", () => {})).toBe("<!-- keep me\n");
    expect(
      editRawHtmlSource("<!-- keep me\n", (view) => {
        const text = view.firstChild;
        if (!(text instanceof Text)) return;
        text.insertData(text.data.length, "X");
        commitRawHtml(view, "X");
      }),
    ).toBe("<!-- keep meX\n");
    expect(
      editRawHtmlSource("<!-- keep me\n", (view, editor) => {
        const text = view.firstChild;
        if (!(text instanceof Text)) return;
        text.insertData(text.data.length, "X");
        commitRawHtml(view, "X");
        editor.view.dom.querySelector(".te-html-block")?.dispatchEvent(
          new KeyboardEvent("keydown", { key: "z", ctrlKey: true, bubbles: true }),
        );
        editor.view.dom.querySelector(".te-html-block")?.dispatchEvent(
          new KeyboardEvent("keyup", { key: "z", ctrlKey: true, bubbles: true }),
        );
      }),
    ).toBe("<!-- keep me\n");
    expect(
      editRawHtmlSource("<!-- keep me\n", (view) => {
        const text = view.firstChild;
        if (!(text instanceof Text)) return;
        text.insertData(8, "X");
        commitRawHtml(view, "X");
      }),
    ).toBe("<!-- keeXp me\n");
    expect(
      editRawHtmlSource("<!-- keep me\n", (view) => {
        const text = view.firstChild;
        if (!(text instanceof Text) || text.data.length === 0) return;
        text.deleteData(text.data.length - 1, 1);
        commitRawHtml(view, "Backspace");
      }),
    ).toBe("<!-- keep m\n");
    expect(
      editRawHtmlSource("<!-- keep me -->\n", (view) => {
        const text = view.firstChild;
        if (!(text instanceof Text) || text.data.length === 0) return;
        text.deleteData(text.data.length - 1, 1);
        commitRawHtml(view, "Backspace");
      }),
    ).toBe("<!-- keep me --\n");
    expect(
      editRawHtmlSource("<!-- keep me -->\n", (view, editor) => {
        const text = view.firstChild;
        if (!(text instanceof Text) || text.data.length === 0) return;
        text.deleteData(text.data.length - 1, 1);
        commitRawHtml(view, "Backspace");
        editor.view.dom.querySelector(".te-html-block")?.dispatchEvent(
          new KeyboardEvent("keydown", { key: "z", ctrlKey: true, bubbles: true }),
        );
        editor.view.dom.querySelector(".te-html-block")?.dispatchEvent(
          new KeyboardEvent("keyup", { key: "z", ctrlKey: true, bubbles: true }),
        );
      }),
    ).toBe("<!-- keep me -->\n");
    expect(
      editRawHtmlSource("<!-- keep me -->\n", (view) => {
        const text = view.firstChild;
        if (!(text instanceof Text)) return;
        text.insertData(8, "X");
        commitRawHtml(view, "X");
      }),
    ).toBe("<!-- keeXp me -->\n");
    expect(
      editRawHtmlSource("<!-- keep me\n\n后一段\n", (view) => {
        const text = view.firstChild;
        if (!(text instanceof Text)) return;
        text.insertData(text.data.length, "X");
        commitRawHtml(view, "X");
      }),
    ).toBe("<!-- keep me\n\n后一段X\n");
    expect(deleteHtmlByKey("<div>hello <b>world</b></div>\n", "Backspace", true)).toBe("<div><b></b></div>\n");
    expect(deleteHtmlByKey("<div><p>one</p><p>two</p></div>\n", "Backspace", false, "two")).toBe(
      "<div><p>one</p><p></p></div>\n",
    );

    expect(
      editMarkdown('Hello <span class="x">world</span> extra\n', (editor) => {
        replaceAcross(editor, "Hello world", "Hi WORLD");
      }),
    ).toBe("Hi WORLD extra\n");
    expect(
      editMarkdown("Hello <b>world</b> extra\n", (editor) => {
        replaceAcross(editor, "Hello world", "Hi WORLD");
      }),
    ).toBe("Hi WORLD extra\n");
    expect(
      editMarkdown('Hello <a href="https://x.test">world</a> extra\n', (editor) => {
        replaceAcross(editor, "Hello world", "Hi WORLD");
      }),
    ).toBe("Hi WORLD extra\n");
    expect(
      editMarkdown('Hello <span class="x">world</span> extra\n', (editor) => {
        replaceAcross(editor, "Hello world extra", "Hi WORLD more");
      }),
    ).toBe("Hi WORLD more\n");
    expect(
      editMarkdown('Hello <span class="x">world</span> extra\n', (editor) => {
        typeAcross(editor, "world extra", "WORLD EXTRA");
      }),
    ).toBe('Hello <span class="x">WORLD</span> EXTRA\n');
    expect(
      editMarkdown("Hello <b>world</b> extra\n", (editor) => {
        typeAcross(editor, "world extra", "WORLD EXTRA");
      }),
    ).toBe("Hello <b>WORLD</b> EXTRA\n");
    expect(
      editMarkdown('Hello <a href="https://x.test">world</a> extra\n', (editor) => {
        typeAcross(editor, "world extra", "WORLD EXTRA");
      }),
    ).toBe('Hello <a href="https://x.test">WORLD</a> EXTRA\n');
    expect(
      editMarkdown('Hello <span class="x">world</span> extra\n', (editor) => {
        typeAcross(editor, "orld extra", "ORLD EXTRA");
      }),
    ).toBe('Hello <span class="x">wORLD</span> EXTRA\n');
    expect(
      editMarkdown('Hello <span class="x">world</span> extra\n', (editor) => {
        typeAcross(editor, "world extra", "WORLD EXTRA");
        editor.view.dispatch(closeHistory(editor.state.tr));
        const cursor = editor.state.selection.from;
        editor.view.dispatch(editor.state.tr.insertText("Z", cursor, cursor));
        editor.commands.undo();
        editor.commands.undo();
        editor.commands.redo();
        const redoCursor = editor.state.selection.from;
        editor.view.dispatch(editor.state.tr.insertText("Q", redoCursor, redoCursor));
      }),
    ).toBe('Hello <span class="x">WORLD</span> EXTRAQ\n');
    expect(
      editMarkdown("Hello <b>world</b> extra\n", (editor) => {
        typeAcross(editor, "world extra", "WORLD EXTRA");
        editor.view.dispatch(closeHistory(editor.state.tr));
        const cursor = editor.state.selection.from;
        editor.view.dispatch(editor.state.tr.insertText("XYZ", cursor, cursor));
        editor.commands.undo();
        editor.commands.undo();
        editor.commands.redo();
        editor.commands.redo();
      }),
    ).toBe("Hello <b>WORLD</b> EXTRAXYZ\n");
    expect(
      editMarkdown('Hello <a href="https://x.test">world</a> extra\n', (editor) => {
        replaceAcross(editor, "world extra", "WORLD EXTRA");
        editor.view.dispatch(closeHistory(editor.state.tr));
        const cursor = editor.state.selection.from;
        editor.view.dispatch(editor.state.tr.insertText("Z", cursor, cursor));
        editor.commands.undo();
        editor.commands.undo();
        editor.commands.redo();
      }),
    ).toBe('Hello <a href="https://x.test">WORLD</a> EXTRA\n');
    expect(editMarkdown("<div></div>\n\n后一段\n", () => {})).toBe("<div></div>\n\n后一段\n");
    expect(typeIntoEmptyHtml("<div></div>\n\n后一段\n", "next")).toBe("<div>next</div>\n\n后一段\n");
    expect(typeIntoEmptyHtml("<p></p>\n\n后一段\n", "next")).toBe("<p>next</p>\n\n后一段\n");
    expect(typeIntoEmptyHtml("<div><p></p></div>\n\n后一段\n", "next")).toBe("<div><p>next</p></div>\n\n后一段\n");

    expect(
      editMarkdown("Hello a&nbsp;b\n", (editor) => {
        replaceText(editor, "Hello", "Hi");
      }),
    ).toBe("Hi a&nbsp;b\n");
    expect(
      editMarkdown("Hello a&copy;b\n", (editor) => {
        replaceText(editor, "Hello", "Hi");
      }),
    ).toBe("Hi a&copy;b\n");
    expect(
      editMarkdown("Hello a&#160;b\n", (editor) => {
        replaceText(editor, "Hello", "Hi");
      }),
    ).toBe("Hi a&#160;b\n");

    const host = document.createElement("div");
    document.body.appendChild(host);
    const nested = createMarkdownEditor(host, 'Hello <span class="x"><b>world</b></span> extra\n', () => {});
    expect(nested.getHTML()).toBe(
      '<p>Hello <span class="x" data-inline-html="true"><b data-inline-html="true">world</b></span> extra</p>',
    );
    nested.destroy();
    host.remove();

    expect(editRendered("<div>hello<?pi x > y?>world</div>\n", "world", "WORLD")).toBe(
      "<div>hello<?pi x > y?>WORLD</div>\n",
    );
    expect(editRenderedCleared("<div><br>\n")).toBe("<div><br>\n");
  });

  it("keeps HTML block comments, emptied blocks, entities, and mixed tag nesting", () => {
    expect(editRendered("<div>hello<!-- a > b -->world</div>\n", "world", "WORLD")).toBe(
      "<div>hello<!-- a > b -->WORLD</div>\n",
    );
    expect(
      editMarkdown("<div>hello<!-- a > b -->world</div>\n\n<div>hello</div>\n", (editor) => {
        const raws: string[] = [];
        editor.state.doc.descendants((node) => {
          if (node.type.name === "rawHtmlBlock") raws.push(String(node.attrs.raw ?? ""));
        });
        expect(raws).toEqual(["<div>hello<!-- a > b -->world</div>", "<div>hello</div>"]);
      }),
    ).toBe("<div>hello<!-- a > b -->world</div>\n\n<div>hello</div>\n");
    expect(editRendered("<div>hello<!-- ab -->world</div>\n", "world", "WORLD")).toBe("<div>hello<!-- ab -->WORLD</div>\n");

    const emptied = document.createElement("div");
    emptied.innerHTML = sanitizeHtml("<div>hello</div>");
    emptied.querySelector("div")?.replaceChildren();
    expect(applyRenderedHtml("<div>hello</div>", emptied)).toBe("<div></div>");
    expect(editRenderedCleared("<div>hello</div>\n\n后一段\n")).toBe("<div></div>\n\n后一段\n");

    expect(editRendered("<div>a&nbsp;b</div>\n", "a", "A")).toBe("<div>A&nbsp;b</div>\n");
    expect(editRendered("<div>a&amp;b</div>\n", "a", "A")).toBe("<div>A&amp;b</div>\n");

    const host = document.createElement("div");
    document.body.appendChild(host);
    const mixed = createMarkdownEditor(host, 'Hello <span class="x">hello <b>world</b></span>\n', () => {});
    expect(mixed.getHTML()).toBe(
      '<p>Hello <span class="x" data-inline-html="true">hello <b data-inline-html="true">world</b></span></p>',
    );
    mixed.destroy();
    host.remove();
  });

  it("never drops the visible text the user typed", () => {
    const cases = [
      editMarkdown("# 标题\n\nHello world\n", (editor) => replaceText(editor, "Hello", "HelloX")),
      editMarkdown('Hello <span class="x">world</span> extra\n', (editor) => typeAcross(editor, "world extra", "WORLD EXTRA")),
      editMarkdown("<div>\nhello\n\nworld\n</div>\n\n后一段\n", (editor) => replaceText(editor, "后一段", "后一段改")),
    ];
    expect(cases[0]).toBe("# 标题\n\nHelloX world\n");
    expect(cases[1]).toBe('Hello <span class="x">WORLD</span> EXTRA\n');
    expect(cases[2]).toBe("<div>\nhello\n\nworld\n</div>\n\n后一段改\n");
  });

  it("keeps compact table spacing after a cell edit", () => {
    const source = "| a | b |\n| --- | --- |\n| 1 | 2 |\n";
    const saved = editMarkdown(source, (editor) => {
      replaceText(editor, "1", "9");
    });
    expect(saved).toBe("| a | b |\n| --- | --- |\n| 9 | 2 |\n");
  });

  it("uses the saved node snapshot after a later revert", () => {
    const host = document.createElement("div");
    document.body.appendChild(host);
    const editor = createMarkdownEditor(host, 'Hello <span class="x">world</span>\n', () => {});
    stampMarkdownBlocks(editor, 'Hello <span class="x">world</span>\n');
    replaceText(editor, "world", "WORLD");
    const first = serializePreservedMarkdown(editor);
    expect(first).toBe('Hello <span class="x">WORLD</span>\n');
    stampMarkdownBlocks(editor, first);
    expect(editor.state.doc.firstChild?.attrs.teOriginal).toBe('Hello <span class="x">WORLD</span>');
    replaceText(editor, "WORLD", "world");
    const second = serializePreservedMarkdown(editor);
    expect(second).toBe('Hello <span class="x">world</span>\n');
    editor.destroy();
    host.remove();
  });
});
