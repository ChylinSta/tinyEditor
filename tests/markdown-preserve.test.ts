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
});
