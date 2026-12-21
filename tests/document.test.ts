import { describe, expect, it } from "vitest";
import { countWords, markdownHtmlDocument } from "../src/export";
import { detectFormat, ensureExtension } from "../src/files";
import { createEmptyHtmlDocument, parseHtmlDocument, replaceBodyInner } from "../src/html-document";
import { sanitizeHtmlForEditing } from "../src/sanitize";
import { encodePlantuml, isDiagramLanguage } from "../src/diagrams";

describe("documents", () => {
  it("detects markdown and html files", () => {
    expect(detectFormat("note.md")).toBe("markdown");
    expect(detectFormat("page.HTML")).toBe("html");
    expect(ensureExtension("draft", "html")).toBe("draft.html");
  });

  it("parses and rewrites html documents", () => {
    const source = createEmptyHtmlDocument("示例");
    const parts = parseHtmlDocument(source);
    expect(parts.bodyInner).toContain("未命名文档");
    const next = replaceBodyInner(source, "<p>你好</p>");
    expect(next).toContain("<p>你好</p>");
    expect(next).toContain("<title>示例</title>");
  });

  it("strips scripts from html editing view", () => {
    const clean = sanitizeHtmlForEditing(`<!DOCTYPE html><html><body><script>alert(1)</script><p onclick="x()">ok</p></body></html>`);
    expect(clean).not.toContain("<script>");
    expect(clean).not.toContain("onclick");
    expect(clean).toContain("ok");
  });

  it("exports markdown html and counts words", () => {
    const html = markdownHtmlDocument("标题", "<h1>标题</h1>");
    expect(html).toContain("<h1>标题</h1>");
    expect(countWords("你好 world")).toBe(3);
  });

  it("encodes plantuml and recognizes diagram languages", () => {
    expect(isDiagramLanguage("mermaid")).toBe(true);
    expect(encodePlantuml("A->B").length).toBeGreaterThan(2);
  });
});
