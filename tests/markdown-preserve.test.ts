import { describe, expect, it } from "vitest";
import { preserveMarkdown } from "../src/markdown-preserve";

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
});
