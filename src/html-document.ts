export interface HtmlDocumentParts {
  doctype: string;
  htmlAttrs: string;
  headInner: string;
  bodyAttrs: string;
  bodyInner: string;
}

const DEFAULT_HEAD = `  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>未命名</title>`;

export function createEmptyHtmlDocument(title = "未命名"): string {
  return serializeHtmlDocument({
    doctype: "<!DOCTYPE html>",
    htmlAttrs: ' lang="zh-CN"',
    headInner: DEFAULT_HEAD.replace("未命名", escapeHtml(title)),
    bodyAttrs: "",
    bodyInner: "<h1>未命名文档</h1>\n<p>在此直接编辑页面内容。</p>",
  });
}

export function parseHtmlDocument(source: string): HtmlDocumentParts {
  const trimmed = source.trim();
  const looksLikeDocument = /<html[\s>]/i.test(trimmed) || /<!DOCTYPE/i.test(trimmed) || /<head[\s>]/i.test(trimmed) || /<body[\s>]/i.test(trimmed);

  if (!looksLikeDocument) {
    return {
      doctype: "<!DOCTYPE html>",
      htmlAttrs: ' lang="zh-CN"',
      headInner: DEFAULT_HEAD,
      bodyInner: trimmed || "<p></p>",
      bodyAttrs: "",
    };
  }

  const parser = new DOMParser();
  const doc = parser.parseFromString(source, "text/html");
  const doctype = doc.doctype
    ? `<!DOCTYPE ${doc.doctype.name}${doc.doctype.publicId ? ` PUBLIC "${doc.doctype.publicId}"` : ""}${
        doc.doctype.systemId ? ` "${doc.doctype.systemId}"` : ""
      }>`
    : "<!DOCTYPE html>";

  return {
    doctype,
    htmlAttrs: serializeAttributes(doc.documentElement),
    headInner: doc.head.innerHTML.trim(),
    bodyAttrs: serializeAttributes(doc.body),
    bodyInner: doc.body.innerHTML,
  };
}

export function serializeHtmlDocument(parts: HtmlDocumentParts): string {
  const htmlAttrs = parts.htmlAttrs || "";
  const bodyAttrs = parts.bodyAttrs || "";
  const head = parts.headInner.trim() || DEFAULT_HEAD;
  return `${parts.doctype || "<!DOCTYPE html>"}
<html${htmlAttrs}>
<head>
${indentBlock(head, 2)}
</head>
<body${bodyAttrs}>
${parts.bodyInner}
</body>
</html>
`;
}

export function replaceBodyInner(source: string, bodyInner: string): string {
  const parts = parseHtmlDocument(source);
  return serializeHtmlDocument({ ...parts, bodyInner });
}

export function extractTitle(source: string): string {
  const parts = parseHtmlDocument(source);
  const match = parts.headInner.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  return match?.[1]?.trim() || "未命名";
}

function serializeAttributes(element: Element): string {
  if (!element.attributes.length) return "";
  return [...element.attributes]
    .map((attr) => ` ${attr.name}="${escapeHtml(attr.value)}"`)
    .join("");
}

function indentBlock(text: string, spaces: number): string {
  const pad = " ".repeat(spaces);
  return text
    .split("\n")
    .map((line) => (line.trim() ? `${pad}${line}` : line))
    .join("\n");
}

export function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}
