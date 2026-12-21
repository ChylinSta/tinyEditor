import { escapeHtml } from "./html-document";

export const EXPORT_CSS = `
:root { color-scheme: light; }
body {
  margin: 0 auto;
  max-width: 820px;
  padding: 48px 28px 80px;
  color: #2c2c2c;
  font-family: "PingFang SC", "Noto Sans SC", "Microsoft YaHei", "Segoe UI", sans-serif;
  font-size: 16px;
  line-height: 1.75;
}
h1, h2, h3, h4, h5, h6 { line-height: 1.3; margin: 1.4em 0 0.6em; }
h1 { font-size: 2em; border-bottom: 1px solid #eee; padding-bottom: 0.3em; }
h2 { font-size: 1.5em; border-bottom: 1px solid #f0f0f0; padding-bottom: 0.25em; }
p { margin: 0.8em 0; }
a { color: #2f6fed; }
blockquote {
  margin: 1em 0;
  padding: 0.2em 1em;
  color: #666;
  border-left: 4px solid #ddd;
}
code {
  font-family: "SFMono-Regular", Consolas, "Liberation Mono", Menlo, monospace;
  font-size: 0.9em;
  background: #f4f4f4;
  padding: 0.15em 0.4em;
  border-radius: 4px;
}
pre {
  background: #f6f8fa;
  padding: 14px 16px;
  overflow: auto;
  border-radius: 8px;
}
pre code { background: none; padding: 0; }
table { border-collapse: collapse; width: 100%; margin: 1em 0; }
th, td { border: 1px solid #ddd; padding: 8px 10px; }
th { background: #f7f7f7; }
img { max-width: 100%; }
hr { border: none; border-top: 1px solid #e5e5e5; margin: 2em 0; }
ul, ol { padding-left: 1.6em; }
input[type="checkbox"] { margin-right: 0.4em; }
`.trim();

export function markdownHtmlDocument(title: string, bodyHtml: string): string {
  return `<!DOCTYPE html>
<html lang="zh-CN">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeHtml(title)}</title>
  <style>
${EXPORT_CSS}
  </style>
</head>
<body>
${bodyHtml}
</body>
</html>
`;
}

export function countWords(text: string): number {
  const normalized = text.replace(/\s+/g, " ").trim();
  if (!normalized) return 0;
  const cjk = normalized.match(/[\u4e00-\u9fff]/g)?.length ?? 0;
  const rest = normalized.replace(/[\u4e00-\u9fff]/g, " ").trim();
  const words = rest ? rest.split(/\s+/).filter(Boolean).length : 0;
  return cjk + words;
}
