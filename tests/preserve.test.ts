import { describe, expect, it } from "vitest";
import { extractBodyInner, neutralizeHtmlForEditing, preserveUnchangedBlocks, replaceBodyInnerPreserving, restoreHtmlAfterEditing } from "../src/html-preserve";
import { findRemoteIncludes, resolveLocalInclude } from "../src/plantuml-includes";

const SAMPLE = `<!DOCTYPE html>
<html lang="zh-CN">
<head>
  <meta charset="UTF-8" />
  <title>保留脚本</title>
  <script>window.__fromHead = true;</script>
</head>
<body>
  <h1 onclick="window.__clicked = true">标题</h1>
  <p>原文</p>
  <script>window.__fromBody = true;</script>
</body>
</html>
`;

describe("html preserve", () => {
  it("neutralizes scripts and handlers, then restores them", () => {
    const neutralized = neutralizeHtmlForEditing(SAMPLE);
    expect(neutralized).toContain('type="application/x-tinyeditor-inert"');
    expect(neutralized).toContain("data-tinyeditor-onclick");
    expect(neutralized).not.toContain("<script>window.__fromHead");
    const restored = restoreHtmlAfterEditing(neutralized);
    expect(restored).toContain("<script>window.__fromHead = true;</script>");
    expect(restored).toContain('onclick="window.__clicked = true"');
    expect(restored).toContain("<script>window.__fromBody = true;</script>");
  });

  it("does not rewrite script text inside textarea, attributes, or srcdoc", () => {
    const source = `<iframe srcdoc="<p>inner</p>"></iframe><textarea><script>keep()</script></textarea><div title="<script>alert(1)</script>">标题属性</div>`;
    const neutralized = neutralizeHtmlForEditing(source);
    expect(neutralized).toContain('srcdoc="<p>inner</p>"');
    expect(neutralized).toContain("<textarea><script>keep()</script></textarea>");
    expect(neutralized).toContain('title="<script>alert(1)</script>"');
    expect(restoreHtmlAfterEditing(neutralized)).toBe(source);
  });

  it("preserves full javascript URLs, including unquoted ones", () => {
    const source = `<a href="javascript:alert(1)">x</a><a href=javascript:alert(2)>y</a>`;
    const neutralized = neutralizeHtmlForEditing(source);
    expect(neutralized).toContain('data-tinyeditor-href="javascript:alert(1)"');
    expect(neutralized).toContain('data-tinyeditor-href="javascript:alert(2)"');
    const restored = restoreHtmlAfterEditing(neutralized);
    expect(restored).toContain('href="javascript:alert(1)"');
    expect(restored).toContain('href="javascript:alert(2)"');
  });

  it("restores an unchanged srcdoc block after the browser escapes it", () => {
    const original = `<iframe srcdoc="<p>inner</p>"></iframe><p>原文</p>`;
    const edited = `<iframe srcdoc="&lt;p&gt;inner&lt;/p&gt;"></iframe><p>已编辑</p>`;
    const preserved = preserveUnchangedBlocks(original, edited);
    expect(preserved).toContain('srcdoc="<p>inner</p>"');
    expect(preserved).toContain("<p>已编辑</p>");
  });

  it("keeps script type, src, and other attributes through neutralize and restore", () => {
    const source = `<script type="module" src="app.js" defer></script><script type='application/json' id="data">{"ok":true}</script>`;
    const neutralized = neutralizeHtmlForEditing(source);
    expect(neutralized).toContain('type="application/x-tinyeditor-inert"');
    expect(neutralized).toContain('data-tinyeditor-orig-type="module"');
    expect(neutralized).toContain('src="app.js"');
    expect(neutralized).toContain("defer");
    const restored = restoreHtmlAfterEditing(neutralized);
    expect(restored).toContain('type="module"');
    expect(restored).toContain('src="app.js"');
    expect(restored).toContain("defer");
    expect(restored).toContain('type="application/json"');
    expect(restored).not.toContain("tinyeditor-inert");
    expect(restored).not.toContain("data-tinyeditor-orig-type");
  });

  it("keeps untouched HTML blocks when another block is edited", () => {
    const original = "\n  <h1>标题</h1>\n  <p>原文</p>\n  <pre><code>keep  me</code></pre>\n";
    const edited = "<h1>标题</h1><p>已编辑</p><pre><code>keep  me</code></pre>";
    const preserved = preserveUnchangedBlocks(original, edited);
    expect(preserved).toContain("<p>已编辑</p>");
    expect(preserved).toContain("<h1>标题</h1>");
    expect(preserved).toContain("\n  <pre><code>keep  me</code></pre>");
    expect(preserved).not.toContain("<p>原文</p>");
  });

  it("keeps attribute-only edits and still restores untouched blocks", () => {
    const original = '\n  <p class="lead">说明</p>\n  <p><a href="old.html">链接</a></p>\n  <p><img src="a.png" alt="图"></p>\n';
    const edited = '<p class="note">说明</p><p><a href="new.html">链接</a></p><p><img src="b.png" alt="图"></p>';
    const preserved = preserveUnchangedBlocks(original, edited);
    expect(preserved).toContain('class="note"');
    expect(preserved).toContain('href="new.html"');
    expect(preserved).toContain('src="b.png"');
    expect(preserved).not.toContain('href="old.html"');
    expect(preserved).not.toContain('src="a.png"');
  });

  it("does not restore deleted blocks or drop inserted blocks", () => {
    const original = "<p>一</p><p>二</p><p>三</p>";
    const edited = "<p>三</p><p>一</p><p>新</p>";
    const preserved = preserveUnchangedBlocks(original, edited);
    expect(preserved).toContain("<p>三</p>");
    expect(preserved).toContain("<p>一</p>");
    expect(preserved).toContain("<p>新</p>");
    expect(preserved).not.toContain("<p>二</p>");
    expect(preserved.indexOf("<p>三</p>")).toBeLessThan(preserved.indexOf("<p>一</p>"));
  });

  it("keeps duplicate unchanged blocks instead of collapsing them", () => {
    const original = "\n  <p>重复</p>\n  <p>重复</p>\n";
    const edited = "<p>重复</p><p>重复</p>";
    const preserved = preserveUnchangedBlocks(original, edited);
    expect(preserved.match(/<p>重复<\/p>/g)?.length).toBe(2);
  });

  it("keeps an untouched code block when the browser escapes arrows", () => {
    const original = "<p>原文</p>\n<pre><code>graph TD; A-->B;</code></pre>";
    const edited = "<p>已编辑</p><pre><code>graph TD; A--&gt;B;</code></pre>";
    const preserved = preserveUnchangedBlocks(original, edited);
    expect(preserved).toContain("<p>已编辑</p>");
    expect(preserved).toContain("<pre><code>graph TD; A-->B;</code></pre>");
    expect(preserved).not.toContain("--&gt;");
  });

  it("replaces only the body and keeps the original head markup", () => {
    const next = replaceBodyInnerPreserving(SAMPLE, "\n  <p>已编辑</p>\n  ");
    expect(next).toContain("<script>window.__fromHead = true;</script>");
    expect(next).toContain("<p>已编辑</p>");
    expect(next).toContain('<html lang="zh-CN">');
    expect(extractBodyInner(SAMPLE)).toContain("window.__fromBody");
  });
});

describe("plantuml includes", () => {
  it("detects remote includes and resolves local paths from the document", () => {
    expect(findRemoteIncludes("!include https://example.com/a.puml")).toEqual(["https://example.com/a.puml"]);
    expect(resolveLocalInclude("/docs/note.md", null, "styles/common.puml")).toBe("/docs/styles/common.puml");
    expect(resolveLocalInclude("/docs/note.md", "/docs/styles/common.puml", "../theme.puml")).toBe("/docs/theme.puml");
  });
});
