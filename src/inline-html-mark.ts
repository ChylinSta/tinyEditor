import { Mark, mergeAttributes } from "@tiptap/core";

export const InlineHtmlMark = Mark.create({
  name: "inlineHtml",
  inclusive: false,
  excludes: "",
  addAttributes() {
    return {
      open: { default: "" },
      close: { default: "" },
    };
  },
  parseHTML() {
    return [{ tag: "span[data-inline-html]" }];
  },
  renderHTML({ HTMLAttributes }) {
    return ["span", mergeAttributes(HTMLAttributes, { "data-inline-html": "true" }), 0];
  },
  markdownTokenName: "inlineHtml",
  markdownTokenizer: {
    name: "inlineHtml",
    level: "inline",
    start(src: string) {
      return src.search(/<\/?[A-Za-z][\w:-]*\b/);
    },
    tokenize(src: string) {
      const open = src.match(/^<([A-Za-z][\w:-]*)(\s[^>]*)?>/);
      if (!open || open[0].startsWith("</") || /\/>$/.test(open[0])) return undefined;
      const name = open[1] ?? "";
      const close = `</${name}>`;
      const end = src.toLowerCase().indexOf(close.toLowerCase(), open[0].length);
      if (end === -1) {
        return { type: "inlineHtml", raw: open[0], text: open[0], open: "", close: "" };
      }
      const inner = src.slice(open[0].length, end);
      if (/<\/?[A-Za-z]/.test(inner)) return undefined;
      return {
        type: "inlineHtml",
        raw: src.slice(0, end + close.length),
        text: inner,
        open: open[0],
        close: src.slice(end, end + close.length),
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
