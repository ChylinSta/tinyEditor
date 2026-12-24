import { Mark } from "@tiptap/core";
import { Plugin } from "@tiptap/pm/state";

export const InlineHtmlMark = Mark.create({
  name: "inlineHtml",
  inclusive: true,
  excludes: "",
  addProseMirrorPlugins() {
    return [
      new Plugin({
        appendTransaction(transactions, oldState, newState) {
          if (!transactions.some((transaction) => transaction.docChanged)) return null;
          const markType = newState.schema.marks.inlineHtml;
          if (!markType) return null;
          const { from, to } = oldState.selection;
          if (from === to) return null;
          const inserted = Math.max(0, to - from + newState.doc.content.size - oldState.doc.content.size);
          if (inserted <= 0) return null;
          const markRanges = new Map<string, { from: number; to: number; mark: ReturnType<typeof markType.create> }>();
          oldState.doc.descendants((node, pos) => {
            if (!node.isText) return;
            node.marks.forEach((mark) => {
              if (mark.type !== markType) return;
              const key = `${mark.attrs.open}|${mark.attrs.close}`;
              const current = markRanges.get(key);
              markRanges.set(key, {
                from: current ? Math.min(current.from, pos) : pos,
                to: current ? Math.max(current.to, pos + node.nodeSize) : pos + node.nodeSize,
                mark,
              });
            });
          });
          let tr = newState.tr;
          let changed = false;
          markRanges.forEach((range) => {
            if (range.to <= from || range.from >= to) return;
            if (range.from <= from && range.to >= to) return;
            const before = Math.max(0, range.from - from);
            const after = Math.max(0, to - range.to);
            const oldText = oldState.doc.textBetween(from, to, "", "");
            const newText = newState.doc.textBetween(from, from + inserted, "", "");
            const prefix = oldText.slice(0, before);
            const suffix = after ? oldText.slice(oldText.length - after) : "";
            const reliable = newText.startsWith(prefix) && newText.endsWith(suffix) && newText.length >= prefix.length + suffix.length;
            tr = tr.removeMark(from, from + inserted, range.mark);
            if (reliable) {
              const start = from + prefix.length;
              const end = from + newText.length - suffix.length;
              if (start < end) tr = tr.addMark(start, end, range.mark);
            }
            changed = true;
          });
          return changed ? tr : null;
        },
      }),
      new Plugin({
        appendTransaction(transactions, _oldState, newState) {
          if (!transactions.some((transaction) => transaction.docChanged)) return null;
          return reorderInlineHtmlMarks(newState);
        },
      }),
    ];
  },
  addAttributes() {
    return {
      open: { default: "" },
      close: { default: "" },
    };
  },
  parseHTML() {
    return [{ tag: "[data-inline-html]" }];
  },
  renderHTML({ mark }) {
    const tags = parseOpenTags(String(mark.attrs.open ?? ""));
    if (!tags.length) return ["span", { "data-inline-html": "true" }, 0];
    let node: [string, Record<string, string>, number] | [string, Record<string, string>, unknown] = [
      tags[tags.length - 1]?.name ?? "span",
      { ...displayAttrs(tags[tags.length - 1]?.attrs ?? {}), "data-inline-html": "true" },
      0,
    ];
    for (let index = tags.length - 2; index >= 0; index -= 1) {
      const tag = tags[index];
      if (!tag) continue;
      node = [tag.name, { ...displayAttrs(tag.attrs), "data-inline-html": "true" }, node];
    }
    return node;
  },
  markdownTokenName: "inlineHtml",
  markdownTokenizer: {
    name: "inlineHtml",
    level: "inline",
    start(src: string) {
      const pattern = /<\/?[A-Za-z][\w:-]*\b/g;
      let match = pattern.exec(src);
      while (match) {
        if (readOpenTag(src.slice(match.index))) return match.index;
        match = pattern.exec(src);
      }
      return -1;
    },
    tokenize(src: string) {
      const open = readOpenTag(src);
      if (!open || open.closing || open.selfClosing) return undefined;
      const close = findCloseTag(src, open.name, open.raw.length);
      if (!close) {
        return { type: "inlineHtml", raw: open.raw, text: open.raw, open: "", close: "" };
      }
      return {
        type: "inlineHtml",
        raw: src.slice(0, close.end),
        text: src.slice(open.raw.length, close.start),
        open: open.raw,
        close: src.slice(close.start, close.end),
      };
    },
  },
  parseMarkdown(token, helpers) {
    if (!token.close) return { type: "text", text: String(token.raw ?? token.text ?? "") };
    const content = helpers.parseInline?.(helpers.tokenizeInline?.(String(token.text ?? "")) ?? []) ?? [
      { type: "text", text: String(token.text ?? "") },
    ];
    return {
      mark: "inlineHtml",
      attrs: { open: String(token.open ?? ""), close: String(token.close ?? "") },
      content,
    };
  },
  renderMarkdown(node, helpers) {
    const open = String(node.attrs?.open ?? "");
    const close = String(node.attrs?.close ?? "");
    const inner = helpers.renderChildren(node.content ?? []);
    return `${open}${inner}${close}`;
  },
});

function reorderInlineHtmlMarks(state: { doc: import("@tiptap/pm/model").Node; tr: import("@tiptap/pm/state").Transaction; schema: import("@tiptap/pm/model").Schema }) {
  const markType = state.schema.marks.inlineHtml;
  if (!markType) return null;
  let tr = state.tr;
  let changed = false;
  state.doc.descendants((node, pos) => {
    if (!node.isText) return;
    const html = node.marks.filter((mark) => mark.type === markType);
    if (html.length < 2) return;
    const parent = state.doc.resolve(pos).parent;
    const sorted = [...html]
      .map((mark, index) => ({ mark, index }))
      .sort((left, right) => markSpan(parent, right.mark) - markSpan(parent, left.mark) || right.index - left.index)
      .map((item) => item.mark);
    const merged = mergeEqualHtmlMarks(parent, sorted, markType);
    if (merged.length === html.length && merged.every((mark, index) => mark.eq(html[index]))) return;
    html.forEach((mark) => {
      tr = tr.removeMark(pos, pos + node.nodeSize, mark);
    });
    merged.forEach((mark) => {
      tr = tr.addMark(pos, pos + node.nodeSize, mark);
    });
    changed = true;
  });
  return changed ? tr : null;
}

function mergeEqualHtmlMarks(
  parent: import("@tiptap/pm/model").Node,
  marks: import("@tiptap/pm/model").Mark[],
  markType: import("@tiptap/pm/model").MarkType,
): import("@tiptap/pm/model").Mark[] {
  if (marks.length < 2) return marks;
  const spans = marks.map((mark) => markSpan(parent, mark));
  if (spans.some((span) => span !== spans[0])) return marks;
  return [
    markType.create({
      open: marks.map((mark) => String(mark.attrs.open ?? "")).join(""),
      close: [...marks].reverse().map((mark) => String(mark.attrs.close ?? "")).join(""),
    }),
  ];
}

function markSpan(parent: import("@tiptap/pm/model").Node, mark: import("@tiptap/pm/model").Mark): number {
  let span = 0;
  parent.forEach((child) => {
    if (child.marks.some((item) => item.eq(mark))) span += child.nodeSize;
  });
  return span;
}

export function readOpenTag(src: string): { raw: string; name: string; closing: boolean; selfClosing: boolean } | null {
  if (!src.startsWith("<") || isAutolinkToken(src)) return null;
  let index = 1;
  const closing = src[index] === "/";
  if (closing) index += 1;
  const nameMatch = src.slice(index).match(/^[A-Za-z][\w:-]*/);
  if (!nameMatch) return null;
  index += nameMatch[0].length;
  const next = src[index] ?? "";
  if (!closing && (next === ":" || next === "@")) return null;
  let quote = "";
  while (index < src.length) {
    const char = src[index] ?? "";
    if (quote) {
      if (char === quote) quote = "";
    } else if (char === '"' || char === "'") {
      quote = char;
    } else if (char === ">") {
      const raw = src.slice(0, index + 1);
      return { raw, name: nameMatch[0].toLowerCase(), closing, selfClosing: /\/\s*>$/.test(raw) };
    }
    index += 1;
  }
  return null;
}

function isAutolinkToken(src: string): boolean {
  return /^<[A-Za-z][A-Za-z0-9+.-]*:[^>\s]*>/.test(src) || /^<[^>\s]+@[^>\s]+>/.test(src);
}

function findCloseTag(src: string, name: string, from: number): { start: number; end: number } | null {
  let depth = 1;
  let index = from;
  while (index < src.length) {
    const next = src.indexOf("<", index);
    if (next === -1) return null;
    const tag = readOpenTag(src.slice(next));
    if (!tag) {
      index = next + 1;
      continue;
    }
    if (tag.name === name && !tag.selfClosing) depth += tag.closing ? -1 : 1;
    if (depth === 0) return { start: next, end: next + tag.raw.length };
    index = next + tag.raw.length;
  }
  return null;
}

function parseOpenTags(open: string): Array<{ name: string; attrs: Record<string, string> }> {
  const tags: Array<{ name: string; attrs: Record<string, string> }> = [];
  let rest = open;
  while (rest.startsWith("<")) {
    const parsed = parseOpenTag(rest);
    const tag = readOpenTag(rest);
    if (!parsed || !tag) break;
    tags.push(parsed);
    rest = rest.slice(tag.raw.length);
  }
  return tags;
}

function parseOpenTag(open: string): { name: string; attrs: Record<string, string> } | null {
  const tag = readOpenTag(open);
  if (!tag || tag.closing) return null;
  const attrs: Record<string, string> = {};
  const body = tag.raw.slice(tag.name.length + 1, -1);
  for (const match of body.matchAll(/([^\s=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+)))?/g)) {
    const key = match[1] ?? "";
    if (!key || key === "/") continue;
    attrs[key] = match[2] ?? match[3] ?? match[4] ?? "";
  }
  return { name: tag.name, attrs };
}

function displayAttrs(attrs: Record<string, string>): Record<string, string> {
  const next: Record<string, string> = {};
  for (const [key, value] of Object.entries(attrs)) {
    if (/^on/i.test(key)) continue;
    if ((key === "href" || key === "src") && /^\s*javascript:/i.test(value)) {
      next[key] = "#";
      continue;
    }
    next[key] = value;
  }
  return next;
}
