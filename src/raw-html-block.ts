import { Node } from "@tiptap/core";

const TYPE6 =
  /^(?:address|article|aside|base|basefont|blockquote|body|caption|center|col|colgroup|dd|details|dialog|dir|div|dl|dt|fieldset|figcaption|figure|footer|form|frame|frameset|h[1-6]|head|header|hr|html|iframe|legend|li|link|main|menu|menuitem|nav|noframes|ol|optgroup|option|p|param|section|source|summary|table|tbody|td|tfoot|th|thead|title|tr|track|ul)$/i;

export const RawHtmlBlock = Node.create({
  name: "rawHtmlBlock",
  group: "block",
  atom: true,
  selectable: true,
  addAttributes() {
    return {
      raw: { default: "" },
      source: { default: false },
    };
  },
  parseHTML() {
    return [{ tag: "div[data-raw-html]" }, { tag: "pre[data-raw-html]" }];
  },
  renderHTML({ node }) {
    return ["div", { class: "te-html-block", "data-raw-html": node.attrs.raw }];
  },
  addNodeView() {
    return ({ node, editor, getPos }) => {
      const dom = document.createElement("div");
      dom.className = "te-html-block";
      const paint = (raw: string, source: boolean) => {
        dom.replaceChildren();
        if (source || !canRenderHtml(raw)) {
          const pre = document.createElement("pre");
          pre.className = "te-raw-html";
          pre.contentEditable = "true";
          pre.textContent = raw;
          dom.appendChild(pre);
          return;
        }
        const view = document.createElement("div");
        view.className = "te-html-render";
        view.contentEditable = "true";
        view.innerHTML = sanitizeHtml(raw);
        dom.appendChild(view);
      };
      paint(String(node.attrs.raw ?? ""), Boolean(node.attrs.source));
      const commit = () => {
        const pos = getPos();
        if (typeof pos !== "number") return;
        const current = editor.state.doc.nodeAt(pos);
        if (!current || current.type.name !== "rawHtmlBlock") return;
        const source = Boolean(current.attrs.source) || !canRenderHtml(String(current.attrs.raw ?? ""));
        const rendered = dom.querySelector(".te-html-render");
        const next = source
          ? (dom.textContent ?? "")
          : applyRenderedText(String(current.attrs.raw ?? ""), rendered?.textContent ?? "");
        if (next === current.attrs.raw) return;
        editor.view.dispatch(editor.state.tr.setNodeMarkup(pos, undefined, { ...current.attrs, raw: next }));
      };
      dom.addEventListener("input", commit);
      dom.addEventListener("dblclick", () => {
        const pos = getPos();
        if (typeof pos !== "number") return;
        const current = editor.state.doc.nodeAt(pos);
        if (!current) return;
        editor.view.dispatch(
          editor.state.tr.setNodeMarkup(pos, undefined, { ...current.attrs, source: !current.attrs.source }),
        );
      });
      return {
        dom,
        stopEvent: () => true,
        ignoreMutation: () => true,
        update(updated) {
          if (updated.type.name !== "rawHtmlBlock") return false;
          paint(String(updated.attrs.raw ?? ""), Boolean(updated.attrs.source));
          return true;
        },
      };
    };
  },
  markdownTokenName: "rawHtmlBlock",
  markdownTokenizer: {
    name: "rawHtmlBlock",
    level: "block",
    start(src: string) {
      const match = src.match(/(?:^|\n)( {0,3}<(?:!--|\?|!\[CDATA\[|![A-Za-z]|\/?[A-Za-z][\w:-]*\b))/);
      if (!match || match.index === undefined) return -1;
      const index = match.index + (match[0].startsWith("\n") ? 1 : 0);
      const previous = src.slice(0, index).split("\n").at(-2) ?? "";
      return readRawHtmlBlock(src.slice(index), previous.trim() === "" || index === 0) ? index : -1;
    },
    tokenize(src: string) {
      const raw = readRawHtmlBlock(src, true);
      if (!raw) return undefined;
      return { type: "rawHtmlBlock", raw, text: raw };
    },
  },
  parseMarkdown(token) {
    const raw = String(token.raw ?? "").replace(/\n+$/, "");
    return { type: "rawHtmlBlock", attrs: { raw, source: !canRenderHtml(raw) } };
  },
  renderMarkdown(node) {
    return String(node.attrs?.raw ?? "");
  },
});

export function readRawHtmlBlock(source: string, allowType7 = true): string | null {
  const first = source.split("\n", 1)[0] ?? "";
  const kind = htmlBlockKind(first, allowType7);
  if (!kind) return null;
  const lines = source.split("\n");
  let raw = "";
  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index] ?? "";
    raw += (index === 0 ? "" : "\n") + line;
    if (kind.end === "close" && htmlBlockClosed(raw, kind.close)) return raw;
    if (kind.end === "blank" && (index === lines.length - 1 || !(lines[index + 1] ?? "").trim())) {
      return continueClosedHtml(lines, index) ?? raw;
    }
  }
  return raw || null;
}

export function canRenderHtml(raw: string): boolean {
  const trimmed = raw.trim();
  if (!trimmed || /^<!--/.test(trimmed) || /^<\?/.test(trimmed) || /^<!/.test(trimmed)) return false;
  if (/^<(script|style|textarea|pre)\b/i.test(trimmed)) return false;
  if (/<(script|iframe|object|embed)\b/i.test(trimmed)) return false;
  return /^<\/?[A-Za-z]/.test(trimmed);
}

export function applyRenderedText(raw: string, renderedText: string): string {
  const parts = splitHtmlParts(raw);
  const textIndexes = parts
    .map((part, index) => ({ part, index }))
    .filter((item) => !item.part.startsWith("<") && item.part.trim());
  const next = renderedText.replace(/\s+/g, " ").trim();
  if (!next) return "";
  if (textIndexes.length !== 1) return raw;
  const current = textIndexes[0];
  if (!current) return raw;
  const leading = current.part.match(/^\s*/)?.[0] ?? "";
  const trailing = current.part.match(/\s*$/)?.[0] ?? "";
  if (current.part.trim() === next) return raw;
  parts[current.index] = `${leading}${next}${trailing}`;
  return parts.join("");
}

export function sanitizeHtml(raw: string): string {
  const template = document.createElement("template");
  template.innerHTML = raw;
  template.content.querySelectorAll("script,style,iframe,object,embed,form,meta,base,link").forEach((node) => node.remove());
  template.content.querySelectorAll("*").forEach((element) => {
    element.removeAttribute("contenteditable");
    element.removeAttribute("srcdoc");
    if (element.classList.contains("te-html-render")) element.removeAttribute("class");
    for (const attr of [...element.attributes]) {
      if (/^on/i.test(attr.name) || /^\s*javascript:/i.test(attr.value)) element.removeAttribute(attr.name);
    }
  });
  return template.innerHTML;
}

function htmlBlockKind(line: string, allowType7: boolean): { end: "close" | "blank"; close: string } | null {
  if (!/^ {0,3}</.test(line)) return null;
  const trimmed = line.trim();
  if (isAutolink(trimmed)) return null;
  if (trimmed.startsWith("<!--")) return { end: "close", close: "-->" };
  if (trimmed.startsWith("<?")) return { end: "close", close: "?>" };
  if (trimmed.startsWith("<![CDATA[")) return { end: "close", close: "]]>" };
  if (/^<![A-Za-z]/.test(trimmed)) return { end: "close", close: ">" };
  const tag = trimmed.match(/^<\/?([A-Za-z][\w:-]*)\b/)?.[1] ?? "";
  if (/^(script|pre|style|textarea)$/i.test(tag)) return { end: "close", close: `</${tag}>` };
  if (TYPE6.test(tag)) return { end: "blank", close: "" };
  if (/^svg$/i.test(tag)) return { end: "close", close: "</svg>" };
  if (allowType7 && /^<\/?[A-Za-z][\w:-]*(?:\s[^>]*)?>\s*$/.test(trimmed)) return { end: "blank", close: "" };
  return null;
}

function isAutolink(line: string): boolean {
  return /^<[A-Za-z][A-Za-z0-9+.-]*:[^>\s]*>$/.test(line) || /^<[^>\s]+@[^>\s]+>$/.test(line);
}

function continueClosedHtml(lines: string[], blankIndex: number): string | null {
  const first = lines[0] ?? "";
  const tag = first.trim().match(/^<([A-Za-z][\w:-]*)\b/)?.[1];
  if (!tag || !TYPE6.test(tag)) return null;
  const before = lines.slice(0, blankIndex + 1).join("\n");
  if (!before.replace(/<[^>]+>/g, "").trim()) return null;
  const rest = lines.slice(blankIndex + 1).join("\n");
  if (!new RegExp(`</${tag}\\s*>`, "i").test(rest)) return null;
  let raw = before;
  for (let index = blankIndex + 1; index < lines.length; index += 1) {
    raw += `\n${lines[index] ?? ""}`;
    if (new RegExp(`</${tag}\\s*>`, "i").test(raw)) return raw.replace(/\n+$/, "");
  }
  return null;
}

function splitHtmlParts(raw: string): string[] {
  const parts: string[] = [];
  let text = "";
  let index = 0;
  while (index < raw.length) {
    if (raw[index] !== "<") {
      text += raw[index];
      index += 1;
      continue;
    }
    if (text) parts.push(text);
    text = "";
    let quote = "";
    let end = index + 1;
    while (end < raw.length) {
      const char = raw[end] ?? "";
      if (quote) {
        if (char === quote) quote = "";
      } else if (char === '"' || char === "'") quote = char;
      else if (char === ">") break;
      end += 1;
    }
    parts.push(raw.slice(index, Math.min(raw.length, end + 1)));
    parts.push("");
    index = end + 1;
  }
  if (text) parts.push(text);
  return parts;
}

function htmlBlockClosed(raw: string, close: string): boolean {
  if (close.startsWith("</")) return new RegExp(close.replace("/", "\\/"), "i").test(raw);
  return raw.includes(close);
}
