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
    expect(preserveMarkdown('Hello <span class="x">world</span>\n', "Hello world\n")).toContain(
      'Hello <span class="x">world</span>',
    );
    expect(preserveMarkdown('Hello <span class="x">world</span>\n', 'Hello <span class="y">world</span>\n')).toContain(
      'class="y"',
    );
  });
});
