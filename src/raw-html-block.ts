import { Node } from "@tiptap/core";

const TYPE6 =
  /^(?:address|article|aside|base|basefont|blockquote|body|caption|center|col|colgroup|dd|details|dialog|dir|div|dl|dt|fieldset|figcaption|figure|footer|form|frame|frameset|h[1-6]|head|header|hr|html|iframe|legend|li|link|main|menu|menuitem|nav|noframes|ol|optgroup|option|p|param|section|source|summary|table|tbody|td|tfoot|th|thead|title|tr|track|ul)$/i;

export const RawHtmlBlock = Node.create({
  name: "rawHtmlBlock",
  group: "block",
  content: "text*",
  marks: "",
  code: true,
  defining: true,
  isolating: true,
  addAttributes() {
    return {
      raw: { default: "" },
    };
  },
  parseHTML() {
    return [{ tag: "pre[data-raw-html]" }];
  },
  renderHTML({ node }) {
    return ["pre", { class: "te-raw-html", "data-raw-html": node.attrs.raw }, 0];
  },
  markdownTokenName: "rawHtmlBlock",
  markdownTokenizer: {
    name: "rawHtmlBlock",
    level: "block",
    start(src: string) {
      const match = src.match(/(?:^|\n)( {0,3}<\/?[A-Za-z][\w:-]*\b)/);
      if (!match || match.index === undefined) return -1;
      const index = match.index + (match[0].startsWith("\n") ? 1 : 0);
      return readRawHtmlBlock(src.slice(index)) ? index : -1;
    },
    tokenize(src: string) {
      const raw = readRawHtmlBlock(src);
      if (!raw) return undefined;
      return { type: "rawHtmlBlock", raw, text: raw };
    },
  },
  parseMarkdown(token) {
    const raw = String(token.raw ?? "").replace(/\n+$/, "");
    return {
      type: "rawHtmlBlock",
      attrs: { raw },
      content: raw ? [{ type: "text", text: raw }] : [],
    };
  },
  renderMarkdown(node) {
    const text = (node.content ?? []).map((child) => child.text ?? "").join("");
    return text || String(node.attrs?.raw ?? "");
  },
});

export function readRawHtmlBlock(source: string): string | null {
  const first = source.split("\n", 1)[0] ?? "";
  if (!/^ {0,3}<\/?[A-Za-z][\w:-]*\b/.test(first)) return null;
  if (!isHtmlBlockStart(first)) return null;

  const lines = source.split("\n");
  const kind = htmlBlockKind(first);
  let raw = "";
  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index] ?? "";
    raw += (index === 0 ? "" : "\n") + line;
    if (kind === "until-close" && htmlBlockClosed(raw, first)) return raw;
    if (kind === "until-blank" && (index === lines.length - 1 || !(lines[index + 1] ?? "").trim())) {
      const continued = continueClosedHtml(lines, index);
      return continued ?? raw;
    }
  }
  return raw || null;
}

function isHtmlBlockStart(line: string): boolean {
  const trimmed = line.trim();
  if (/^<!--/.test(trimmed) || /^<\?/.test(trimmed) || /^<![A-Z]/.test(trimmed) || /^<!\[CDATA\[/.test(trimmed)) return true;
  const tag = trimmed.match(/^<\/?([A-Za-z][\w:-]*)\b/)?.[1] ?? "";
  if (/^(script|pre|style|textarea)$/i.test(tag)) return true;
  if (TYPE6.test(tag)) return true;
  return /^<\/?[A-Za-z][\w:-]*\b[^>]*>\s*$/.test(trimmed);
}

function htmlBlockKind(line: string): "until-close" | "until-blank" {
  const trimmed = line.trim();
  if (/^<!--/.test(trimmed) || /^<\?/.test(trimmed) || /^<![A-Z]/.test(trimmed) || /^<!\[CDATA\[/.test(trimmed)) return "until-close";
  const tag = trimmed.match(/^<\/?([A-Za-z][\w:-]*)\b/)?.[1] ?? "";
  return /^(script|pre|style|textarea)$/i.test(tag) ? "until-close" : "until-blank";
}

function htmlBlockClosed(raw: string, first: string): boolean {
  const trimmed = first.trim();
  if (/^<!--/.test(trimmed)) return raw.includes("-->");
  if (/^<\?/.test(trimmed)) return raw.includes("?>");
  if (/^<!\[CDATA\[/.test(trimmed)) return raw.includes("]]>");
  if (/^<![A-Z]/.test(trimmed)) return raw.includes(">");
  const tag = trimmed.match(/^<\/?([A-Za-z][\w:-]*)\b/)?.[1] ?? "";
  return new RegExp(`</${tag}\\s*>`, "i").test(raw);
}

function continueClosedHtml(lines: string[], blankIndex: number): string | null {
  const first = lines[0] ?? "";
  const tag = first.trim().match(/^<([A-Za-z][\w:-]*)\b/)?.[1];
  if (!tag || !TYPE6.test(tag)) return null;
  const rest = lines.slice(blankIndex + 1).join("\n");
  if (!new RegExp(`</${tag}\\s*>`, "i").test(rest)) return null;
  let raw = lines.slice(0, blankIndex + 1).join("\n");
  for (let index = blankIndex + 1; index < lines.length; index += 1) {
    raw += `\n${lines[index] ?? ""}`;
    if (!htmlBlockOpen(raw)) return raw.replace(/\n+$/, "");
  }
  return null;
}

function htmlBlockOpen(source: string): boolean {
  const openings = [...source.matchAll(/<([a-zA-Z][\w:-]*)\b[^>]*>/g)].filter(
    (match) => !/\/>$/.test(match[0]) && !match[0].startsWith("</"),
  );
  const closings = [...source.matchAll(/<\/([a-zA-Z][\w:-]*)\s*>/g)];
  return openings.length > closings.length;
}
