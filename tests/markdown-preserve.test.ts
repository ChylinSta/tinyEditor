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
    const edited = `# 往返改

| a   | b   |
| --- | --- |
| 1   | 2   |

Hello world
`;
    const preserved = preserveMarkdown(original, edited);
    expect(preserved).toContain("# 往返改");
    expect(preserved).toContain("| a | b |");
    expect(preserved).toContain('Hello <span class="x">world</span>');
    expect(preserved).not.toContain("| a   | b   |");
  });

  it("keeps format-only edits instead of restoring the original markup", () => {
    expect(preserveMarkdown("# 往返改\n\n一段 **粗体** 文字\n", "# 往返改\n\n一段 粗体 文字\n")).toContain("一段 粗体 文字");
    expect(preserveMarkdown("# 往返改\n\n一段 **粗体** 文字\n", "## 往返改\n\n一段 **粗体** 文字\n")).toContain("## 往返改");
    expect(preserveMarkdown("一段 *斜体* 文字\n", "一段 斜体 文字\n")).toContain("一段 斜体 文字");
    expect(preserveMarkdown("一段 `代码` 文字\n", "一段 代码 文字\n")).toContain("一段 代码 文字");
  });

  it("keeps source edits to inline HTML and list markers", () => {
    expect(preserveMarkdown("Hello world\n", "Hello world\n")).toBe("Hello world\n");
    expect(preserveMarkdown('Hello <span class="y">world</span>\n', "Hello world\n")).toContain('class="y"');
    expect(preserveMarkdown("* 一项\n", "- 一项\n")).toContain("* 一项");
  });

  it("keeps inline HTML when only the visible text inside the paragraph changed", () => {
    expect(preserveMarkdown('Hello <span class="x">world</span>\n', "Hello WORLD\n")).toContain(
      'Hello <span class="x">WORLD</span>',
    );
  });
});
