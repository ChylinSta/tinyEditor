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
    const preserved = preserveMarkdown(original, edited, loaded);
    expect(preserved).toContain("# 往返改");
    expect(preserved).toContain("| a | b |");
    expect(preserved).toContain('Hello <span class="x">world</span>');
    expect(preserved).not.toContain("| a   | b   |");
  });

  it("keeps format-only edits instead of restoring the original markup", () => {
    expect(preserveMarkdown("# 往返改\n\n一段 **粗体** 文字\n", "# 往返改\n\n一段 粗体 文字\n", "# 往返改\n\n一段 **粗体** 文字\n")).toContain(
      "一段 粗体 文字",
    );
    expect(preserveMarkdown("# 往返改\n\n一段 **粗体** 文字\n", "## 往返改\n\n一段 **粗体** 文字\n", "# 往返改\n\n一段 **粗体** 文字\n")).toContain(
      "## 往返改",
    );
    expect(preserveMarkdown("一段 *斜体* 文字\n", "一段 斜体 文字\n", "一段 *斜体* 文字\n")).toContain("一段 斜体 文字");
    expect(preserveMarkdown("一段 `代码` 文字\n", "一段 代码 文字\n", "一段 `代码` 文字\n")).toContain("一段 代码 文字");
  });

  it("keeps source edits to inline HTML and list markers", () => {
    expect(preserveMarkdown("Hello world\n", "Hello world\n", "Hello world\n")).toBe("Hello world\n");
    expect(preserveMarkdown('Hello <span class="y">world</span>\n', "Hello world\n", "Hello world\n")).toContain('class="y"');
    expect(preserveMarkdown("* 一项\n", "- 一项\n", "- 一项\n")).toContain("* 一项");
  });

  it("keeps inline HTML when surrounding or inner text changes", () => {
    expect(preserveMarkdown('Hello <span class="x">world</span>\n', "Hello WORLD\n", "Hello world\n")).toContain(
      'Hello <span class="x">WORLD</span>',
    );
    expect(
      preserveMarkdown('Hello <span class="x">world</span> extra\n', "Hello world EXTRA\n", "Hello world extra\n"),
    ).toContain('Hello <span class="x">world</span> EXTRA');
    expect(preserveMarkdown('Hello <span class="x">world</span>\n', "Hi world\n", "Hello world\n")).toContain(
      'Hi <span class="x">world</span>',
    );
    expect(preserveMarkdown('foo <span class="x">foo</span> foo\n', "FOO foo foo\n", "foo foo foo\n")).toContain(
      'FOO <span class="x">foo</span> foo',
    );
  });

  it("keeps nested HTML, comments, breaks, and list markers on untouched blocks", () => {
    const nested = preserveMarkdown(
      '# 标题\n\nHello <span class="x"><em>world</em></span>\n',
      "# 标题改\n\nHello *world*\n",
      "# 标题\n\nHello *world*\n",
    );
    expect(nested).toContain("# 标题改");
    expect(nested).toContain('Hello <span class="x"><em>world</em></span>');

    const comment = preserveMarkdown(
      "# 标题\n\nHello <!-- keep --> world\n",
      "# 标题改\n\nHello &lt;!-- keep --&gt; world\n",
      "# 标题\n\nHello &lt;!-- keep --&gt; world\n",
    );
    expect(comment).toContain("Hello <!-- keep --> world");

    const breaks = preserveMarkdown("# 标题\n\nHello<br>world\n", "# 标题改\n\nHello  \nworld\n", "# 标题\n\nHello  \nworld\n");
    expect(breaks).toContain("Hello<br>world");

    const list = preserveMarkdown("* 一项\n* 二项\n", "- 一项改\n- 二项\n", "- 一项\n- 二项\n");
    expect(list).toContain("* 一项改");
    expect(list).toContain("* 二项");
  });

  it("keeps block comments and nearby paragraphs", () => {
    const original = "# 标题\n\n<!-- keep -->\n\nHello world\n";
    const loaded = "# 标题\n\n&lt;!-- keep --&gt;\n\nHello world\n";
    const edited = "# 标题改\n\n&lt;!-- keep --&gt;\n\nHello world\n";
    const preserved = preserveMarkdown(original, edited, loaded);
    expect(preserved).toContain("# 标题改");
    expect(preserved).toContain("<!-- keep -->");
    expect(preserved).toContain("Hello world");

    const editedWorld = preserveMarkdown("Hello world\n\n<!-- keep -->\n", "Hello WORLD\n\n&lt;!-- keep --&gt;\n", "Hello world\n\n&lt;!-- keep --&gt;\n");
    expect(editedWorld).toContain("Hello WORLD");
    expect(editedWorld).toContain("<!-- keep -->");
  });

  it("edits text beside inline comments without corrupting the comment", () => {
    const preserved = preserveMarkdown(
      "Hello <!-- keep --> world\n",
      "Hello &lt;!-- keep --&gt; WORLD\n",
      "Hello &lt;!-- keep --&gt; world\n",
    );
    expect(preserved).toContain("Hello <!-- keep --> WORLD");
    expect(preserved).not.toContain("WORLDd");
  });

  it("does not leave broken tags after deleting or rewriting across a tag", () => {
    const deleted = preserveMarkdown('Hello <span class="x">world</span>\n', "Hello\n", "Hello world\n");
    expect(deleted).not.toContain("</span>");
    expect(deleted).toContain("Hello");

    const crossed = preserveMarkdown(
      'Hello <span class="x">world</span> extra\n',
      "Hello WORLD EXTRA\n",
      "Hello world extra\n",
    );
    expect(crossed).toContain("WORLD");
    expect(crossed).toContain("EXTRA");
    expect(crossed).not.toContain("WORLD EXTRA</span>");
    expect(isBalanced(crossed)).toBe(true);
  });

  it("does not restore Markdown formatting the user removed beside inline HTML", () => {
    const preserved = preserveMarkdown(
      'Hello **bold** and <span class="x">world</span>\n',
      "Hello bold and world\n",
      "Hello **bold** and world\n",
    );
    expect(preserved).toContain("Hello bold and");
    expect(preserved).not.toContain("**bold**");
    expect(preserved).toContain('<span class="x">world</span>');
  });

  it("keeps list type changes", () => {
    expect(preserveMarkdown("1. 一项\n2. 二项\n", "- 一项\n- 二项\n", "1. 一项\n2. 二项\n")).toContain("- 一项");
    expect(preserveMarkdown("* 一项\n* 二项\n", "1. 一项\n2. 二项\n", "- 一项\n- 二项\n")).toContain("1. 一项");
  });

  it("keeps comments inside edited code fences", () => {
    const preserved = preserveMarkdown(
      "```\nkeep\n<!-- in code -->\n```\n",
      "```\nkept\n<!-- in code -->\n```\n",
      "```\nkeep\n<!-- in code -->\n```\n",
    );
    expect(preserved).toContain("kept");
    expect(preserved).toContain("<!-- in code -->");
    expect(preserved).toContain("```");
  });

  it("uses the latest saved baseline when the user reverts an edit", () => {
    const first = preserveMarkdown('Hello <span class="x">world</span>\n', "Hello WORLD\n", "Hello world\n");
    expect(first).toContain("WORLD");
    const second = preserveMarkdown(first, "Hello world\n", "Hello WORLD\n");
    expect(second).toContain("Hello <span class=\"x\">world</span>");
    expect(second).not.toContain("WORLD");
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
    expect(editMarkdown(doc, () => {})).toContain("# 标题");
    expect(editMarkdown(doc, () => {})).toContain("<!-- keep -->");
    expect(editMarkdown(doc, () => {})).toContain("Hello world");
    expect(editMarkdown('Hello <span class="x">world</span>\n', () => {})).toContain('<span class="x">world</span>');
  });

  it("deletes paragraphs and block comments instead of restoring them", () => {
    const withoutParagraph = editMarkdown(doc, (editor) => {
      const last = editor.state.doc.lastChild;
      if (!last) return;
      const pos = editor.state.doc.content.size - last.nodeSize;
      editor.view.dispatch(editor.state.tr.delete(pos, pos + last.nodeSize));
    });
    expect(withoutParagraph).toContain("<!-- keep -->");
    expect(withoutParagraph).not.toContain("Hello world");

    const withoutComment = editMarkdown(doc, (editor) => {
      const comment = editor.state.doc.child(1);
      let pos = 0;
      editor.state.doc.forEach((node, offset, index) => {
        if (index === 1) pos = offset;
        void node;
      });
      editor.view.dispatch(editor.state.tr.delete(pos, pos + comment.nodeSize));
    });
    expect(withoutComment).toContain("# 标题");
    expect(withoutComment).toContain("Hello world");
    expect(withoutComment).not.toContain("<!-- keep -->");
  });

  it("adds a paragraph without duplicating the previous block", () => {
    const saved = editMarkdown(doc, (editor) => {
      editor.commands.insertContentAt(editor.state.doc.content.size, {
        type: "paragraph",
        content: [{ type: "text", text: "新增" }],
      });
    });
    expect(saved.match(/Hello world/g)?.length).toBe(1);
    expect(saved).toContain("新增");
    expect(saved).toContain("<!-- keep -->");
  });

  it("keeps edits and deletions of inline comments", () => {
    const edited = editMarkdown("Hello <!-- keep --> world\n", (editor) => {
      replaceText(editor, "keep", "kept");
    });
    expect(edited).toContain("kept");
    expect(edited).not.toContain("<!-- keep -->");

    const removed = editMarkdown("Hello <!-- keep --> world\n", (editor) => {
      replaceText(editor, "<!-- keep -->", "");
    });
    expect(removed).not.toContain("<!-- keep -->");
    expect(removed).toContain("Hello");
    expect(removed).toContain("world");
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
    expect(saved).toContain("# 标题改");
    expect(saved).toContain("* 一项");
    expect(saved).toContain("* 二项");
    expect(saved).toContain('Hello <span class="x">world</span>');
    expect(saved).toContain("一段 _斜体_ 文字");
    expect(saved).not.toContain("- 一项");
  });

  it("keeps quotes, fenced blanks, indented code, and HTML blocks as whole units", () => {
    const quote = editMarkdown("> 引用一\n>\n> 引用二\n\n后一段\n", (editor) => {
      replaceText(editor, "后一段", "后一段改");
    });
    expect(quote).toContain("> 引用一");
    expect(quote).toContain("> 引用二");
    expect(quote).toContain("后一段改");

    const fence = editMarkdown("```\nkeep\n\n<!-- in code -->\n```\n\n后一段\n", (editor) => {
      replaceText(editor, "后一段", "后一段改");
    });
    expect(fence).toContain("```\nkeep\n\n<!-- in code -->\n```");
    expect(fence).toContain("后一段改");

    const indent = editMarkdown("    code\n\n    more\n\npara\n", (editor) => {
      replaceText(editor, "para", "para改");
    });
    expect(indent).toContain("    code");
    expect(indent).toContain("    more");
    expect(indent).toContain("para改");

    const html = editMarkdown("<div>hello</div>\n\n后一段\n", (editor) => {
      replaceText(editor, "后一段", "后一段改");
    });
    expect(html).toContain("<div>hello</div>");
    expect(html).toContain("后一段改");
  });

  it("keeps a span when a rewrite crosses the tag boundary", () => {
    const saved = editMarkdown('Hello <span class="x">world</span> extra\n', (editor) => {
      replaceText(editor, "world extra", "WORLD EXTRA");
    });
    expect(saved).toContain('Hello <span class="x">WORLD</span> EXTRA');
    expect(saved).not.toContain("WORLD EXTRA</span>");
    expect(visibleOf(saved)).toContain("Hello WORLD EXTRA");
  });

  it("does not split a single-character paragraph that contains inline HTML", () => {
    for (const lead of ["A", "I", "1", "中"]) {
      const saved = editMarkdown(`${lead} <span class="x">world</span>\n`, (editor) => {
        replaceText(editor, lead, "B");
      });
      expect(saved).toContain(`B <span class="x">world</span>`);
      expect(saved).not.toMatch(/B\n+\s*<span/);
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
    expect(saved).toContain("<div>");
    expect(saved).toContain("hello");
    expect(saved).toContain("后一段改");
    editor.destroy();
    host.remove();
  });

  it("lets the user edit text inside a raw HTML block", () => {
    const saved = editMarkdown("<div>\nhello\n\nworld\n</div>\n\n后一段\n", (editor) => {
      replaceText(editor, "hello", "hallo");
    });
    expect(saved).toContain("hallo");
    expect(saved).toContain("<div>");
    expect(saved).toContain("</div>");
    expect(saved).toContain("后一段");
    expect(saved).not.toContain("hello");
  });

  it("keeps HTML blocks, references, footnotes, and front matter on dirty save", () => {
    const html = editMarkdown("<div>\nhello\n\nworld\n</div>\n\n后一段\n", (editor) => {
      replaceText(editor, "后一段", "后一段改");
    });
    expect(html).toContain("<div>");
    expect(html).toContain("</div>");
    expect(html).toContain("hello");
    expect(html).toContain("world");
    expect(html).toContain("后一段改");

    const link = editMarkdown("See [docs]\n\n[docs]: https://example.com\n", (editor) => {
      replaceText(editor, "See", "SeeX");
    });
    expect(link).toContain("SeeX [docs]");
    expect(link).toContain("[docs]: https://example.com");
    expect(link).not.toContain("[docs](https://example.com)");

    const footnote = editMarkdown("Hello[^1]\n\n[^1]: note\n", (editor) => {
      replaceText(editor, "Hello", "HelloX");
    });
    expect(footnote).toContain("HelloX[^1]");
    expect(footnote).toContain("[^1]: note");
    expect(footnote).not.toContain("[^1](note)");

    const front = editMarkdown("---\ntitle: x\n---\n\nHello\n", (editor) => {
      replaceText(editor, "Hello", "HelloX");
    });
    expect(front.startsWith("---\ntitle: x\n---")).toBe(true);
    expect(front).toContain("HelloX");
    expect(front).not.toContain("# title: x");
  });

  it("does not move a span onto the wrong text or drop an insertion", () => {
    const remapped = editMarkdown('Hello <span class="x">world</span> extra\n', (editor) => {
      replaceText(editor, "Hello world", "Hi WORLD");
    });
    expect(visibleOf(remapped)).toContain("Hi WORLD extra");
    expect(remapped).not.toContain("H<span");

    const inserted = editMarkdown('Hello <span class="x">world</span> extra\n', (editor) => {
      replaceText(editor, "world", "world!");
    });
    expect(inserted).toContain("world!");
    expect(visibleOf(inserted)).toContain("Hello world! extra");
  });

  it("keeps sidecar metadata when the editor stamps itself on create", () => {
    const host = document.createElement("div");
    document.body.appendChild(host);
    const editor = createMarkdownEditor(host, "See [docs]\n\n[docs]: https://example.com\n", () => {});
    replaceText(editor, "See", "SeeX");
    const saved = serializePreservedMarkdown(editor);
    expect(saved).toContain("SeeX [docs]");
    expect(saved).toContain("[docs]: https://example.com");
    editor.destroy();
    host.remove();
  });

  it("preserves unclosed comments, directives, and CommonMark HTML blocks", () => {
    const comment = editMarkdown("<!-- keep\n\n后一段\n", () => {});
    expect(comment).toContain("<!-- keep");
    expect(comment).toContain("后一段");

    const pi = editMarkdown("<?php echo 1; ?>\n\n后一段\n", (editor) => {
      replaceText(editor, "后一段", "后一段改");
    });
    expect(pi).toContain("<?php echo 1; ?>");
    expect(pi).toContain("后一段改");

    const auto = editMarkdown("<https://example.com>\n", () => {});
    expect(auto).toContain("<https://example.com>");

    const body = editMarkdown('<div class="note">\n\n这是正文段落。\n\n</div>\n', (editor) => {
      replaceText(editor, "这是正文段落。", "正文已改");
    });
    expect(body).toContain('<div class="note">');
    expect(body).toContain("正文已改");
    expect(body).toContain("</div>");

    const custom = editMarkdown("Hello\n<custom-tag>\n后一段\n", () => {});
    expect(custom).toContain("<custom-tag>");
    expect(custom).toContain("Hello");
    expect(custom).toContain("后一段");

    const front = editMarkdown("---\ntitle: x\n---\n\nHello\n", (editor) => {
      replaceText(editor, "Hello", "HelloX");
    });
    expect(front).toContain("---\ntitle: x\n---\n\nHelloX");
  });

  it("does not restore a cleared raw HTML block or corrupt HTML emphasis and links", () => {
    const cleared = editMarkdown("<div>\nhello\n\nworld\n</div>\n\n后一段\n", (editor) => {
      editor.state.doc.descendants((node, pos) => {
        if (node.type.name !== "rawHtmlBlock") return;
        editor.view.dispatch(editor.state.tr.setNodeMarkup(pos, undefined, { ...node.attrs, raw: "" }));
      });
    });
    expect(cleared).not.toContain("<div>");
    expect(cleared).toContain("后一段");

    const bold = editMarkdown("Hello <b>world</b> extra\n", (editor) => {
      replaceText(editor, "world", "WORLD");
    });
    expect(bold).toContain("<b>WORLD</b>");
    expect(bold).not.toContain("**WORLD**");

    const link = editMarkdown('Hello <a href="https://x.test">world</a> extra\n', (editor) => {
      replaceText(editor, "world extra", "WORLD EXTRA");
    });
    expect(link).toContain("WORLD");
    expect(link).toContain("EXTRA");
    expect(link).not.toContain("[WORLD");
    expect(visibleOf(link)).toContain("Hello WORLD EXTRA");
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
    expect(auto.getHTML()).toContain('href="https://example.com"');
    expect(serializePreservedMarkdown(auto)).toBe("See <https://example.com> now\n");
    auto.destroy();

    const danger = createMarkdownEditor(host, 'Hello <a href="javascript:alert(1)" onclick="alert(1)">world</a>\n', () => {});
    expect(danger.getHTML()).not.toContain("onclick");
    expect(danger.getHTML()).not.toContain("javascript:");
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
        const mark = editor.schema.marks.inlineHtml?.create({ open: "<b>", close: "</b>" });
        if (mark) editor.view.dispatch(editor.state.tr.removeMark(from, from + 5, mark));
      }),
    ).toBe('Hello <span class="x">world</span> extra\n');

    expect(readRawHtmlBlock("<div>\nhello\n\n后一段\n\n</div>\n", true)).toBe("<div>\nhello");
    const split = editMarkdown("<div>\nhello\n\n后一段\n\n</div>\n", (editor) => {
      replaceText(editor, "后一段", "后一段改");
    });
    expect(split).toBe("<div>\nhello\n\n后一段改\n\n</div>\n");
  });

  it("never drops the visible text the user typed", () => {
    const cases = [
      editMarkdown("# 标题\n\nHello world\n", (editor) => replaceText(editor, "Hello", "HelloX")),
      editMarkdown('Hello <span class="x">world</span> extra\n', (editor) => replaceText(editor, "world extra", "WORLD EXTRA")),
      editMarkdown("<div>\nhello\n\nworld\n</div>\n\n后一段\n", (editor) => replaceText(editor, "后一段", "后一段改")),
    ];
    expect(visibleOf(cases[0] ?? "")).toContain("HelloX");
    expect(visibleOf(cases[1] ?? "")).toContain("WORLD EXTRA");
    expect(visibleOf(cases[2] ?? "")).toContain("后一段改");
  });

  it("keeps compact table spacing after a cell edit", () => {
    const source = "| a | b |\n| --- | --- |\n| 1 | 2 |\n";
    const saved = editMarkdown(source, (editor) => {
      replaceText(editor, "1", "9");
    });
    expect(saved).toContain("| a | b |");
    expect(saved).toContain("| 9 | 2 |");
    expect(saved).not.toContain("| a   | b   |");
  });

  it("uses the saved node snapshot after a later revert", () => {
    const host = document.createElement("div");
    document.body.appendChild(host);
    const editor = createMarkdownEditor(host, 'Hello <span class="x">world</span>\n', () => {});
    stampMarkdownBlocks(editor, 'Hello <span class="x">world</span>\n');
    replaceText(editor, "world", "WORLD");
    const first = serializePreservedMarkdown(editor);
    expect(first).toContain("WORLD");
    stampMarkdownBlocks(editor, first);
    expect(editor.state.doc.firstChild?.attrs.teOriginal).toContain("WORLD");
    replaceText(editor, "WORLD", "world");
    const second = serializePreservedMarkdown(editor);
    expect(second).toContain('Hello <span class="x">world</span>');
    editor.destroy();
    host.remove();
  });
});

function visibleOf(markdown: string): string {
  return markdown
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/<[^>]+>/g, "")
    .replace(/[#>*_`~\-]/g, "");
}

function isBalanced(block: string): boolean {
  const stack: string[] = [];
  for (const match of block.matchAll(/<\/?([a-zA-Z][\w:-]*)\b[^>]*>/g)) {
    const name = match[1]?.toLowerCase() ?? "";
    if (match[0].startsWith("</")) {
      if (stack.pop() !== name) return false;
    } else if (name !== "br") stack.push(name);
  }
  return stack.length === 0;
}
