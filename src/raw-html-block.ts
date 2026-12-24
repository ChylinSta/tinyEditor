import { Node } from "@tiptap/core";

export const RawHtmlBlock = Node.create({
  name: "rawHtmlBlock",
  group: "block",
  atom: true,
  selectable: true,
  addAttributes() {
    return {
      raw: { default: "" },
    };
  },
  parseHTML() {
    return [{ tag: "pre[data-raw-html]" }];
  },
  renderHTML({ node }) {
    return ["pre", { class: "te-raw-html", "data-raw-html": node.attrs.raw }, node.attrs.raw];
  },
  markdownTokenName: "rawHtmlBlock",
  markdownTokenizer: {
    name: "rawHtmlBlock",
    level: "block",
    start(src: string) {
      const match = src.match(/^ {0,3}<\/?[A-Za-z][\w:-]*\b/m);
      return match?.index ?? -1;
    },
    tokenize(src: string) {
      const raw = readRawHtmlBlock(src);
      if (!raw) return undefined;
      return { type: "rawHtmlBlock", raw, text: raw };
    },
  },
  parseMarkdown(token) {
    return { type: "rawHtmlBlock", attrs: { raw: String(token.raw ?? "").replace(/\n+$/, "") } };
  },
  renderMarkdown(node) {
    return String(node.attrs?.raw ?? "");
  },
});

export function readRawHtmlBlock(source: string): string | null {
  if (!/^ {0,3}<\/?[A-Za-z][\w:-]*\b/.test(source)) return null;
  const lines = source.split("\n");
  let raw = "";
  let opened = false;
  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index] ?? "";
    if (!opened && !line.trim()) return null;
    raw += (index === 0 ? "" : "\n") + line;
    opened = true;
    if (!htmlBlockOpen(raw) && (index === lines.length - 1 || !(lines[index + 1] ?? "").trim())) {
      return raw;
    }
    if (!line.trim() && htmlBlockOpen(raw)) continue;
  }
  return opened ? raw : null;
}

function htmlBlockOpen(source: string): boolean {
  const openings = [...source.matchAll(/<([a-zA-Z][\w:-]*)\b[^>]*>/g)].filter((match) => !/\/>$/.test(match[0]) && !match[0].startsWith("</"));
  const closings = [...source.matchAll(/<\/([a-zA-Z][\w:-]*)\s*>/g)];
  return openings.length > closings.length;
}
