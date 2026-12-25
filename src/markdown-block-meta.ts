import { Extension, type Editor } from "@tiptap/core";
import type { Node as ProseMirrorNode } from "@tiptap/pm/model";
import {
  blockFingerprint,
  blockKind,
  decodeCommentEntities,
  preserveEditedBlock,
  sameSerializedBlock,
  splitMarkdownBlocks,
} from "./markdown-preserve";
import { attachMarkdownSidecar, extractMarkdownSidecar, type MarkdownSidecar } from "./markdown-sidecar";

const BLOCK_TYPES = [
  "paragraph",
  "heading",
  "blockquote",
  "bulletList",
  "orderedList",
  "codeBlock",
  "table",
  "horizontalRule",
  "taskList",
  "image",
  "rawHtmlBlock",
];

export const MarkdownBlockMeta = Extension.create({
  name: "markdownBlockMeta",
  addStorage() {
    return { sidecar: null as MarkdownSidecar | null };
  },
  addGlobalAttributes() {
    return [
      {
        types: BLOCK_TYPES,
        attributes: {
          teOriginal: { default: null, rendered: false },
          teLoaded: { default: null, rendered: false },
        },
      },
    ];
  },
});

export function stampMarkdownBlocks(editor: Editor, original: string): void {
  const sidecar = extractMarkdownSidecar(original);
  sidecarStorage(editor).sidecar = sidecar;
  const blocks = splitMarkdownBlocks(sidecar.body);
  const nodes = topLevelNodes(editor);
  const aligned = alignBlocks(editor, nodes, blocks);
  const { tr } = editor.state;
  aligned.forEach((originalBlock, index) => {
    const item = nodes[index];
    if (!item || !originalBlock) return;
    tr.setNodeMarkup(item.pos, undefined, {
      ...item.node.attrs,
      teOriginal: originalBlock,
      teLoaded: serializeNode(editor, item.node),
    });
  });
  tr.setMeta("addToHistory", false);
  editor.view.dispatch(tr);
}

function alignBlocks(
  editor: Editor,
  nodes: Array<{ node: ProseMirrorNode; pos: number }>,
  blocks: string[],
): Array<string | null> {
  if (nodes.length === blocks.length) return blocks;
  const aligned: Array<string | null> = nodes.map(() => null);
  let blockIndex = 0;
  nodes.forEach((item, nodeIndex) => {
    const loaded = serializeNode(editor, item.node);
    for (let index = blockIndex; index < blocks.length; index += 1) {
      const block = blocks[index] ?? "";
      if (!blocksCompatible(loaded, block)) continue;
      aligned[nodeIndex] = block;
      blockIndex = index + 1;
      break;
    }
  });
  return aligned;
}

function blocksCompatible(loaded: string, original: string): boolean {
  if (sameSerializedBlock(loaded, original)) return true;
  if (blockKind(loaded) !== blockKind(original) && blockKind(original) !== "para") return false;
  const left = blockFingerprint(loaded);
  const right = blockFingerprint(original);
  return Boolean(left) && left === right;
}

export function serializePreservedMarkdown(editor: Editor): string {
  const parts: string[] = [];
  topLevelNodes(editor).forEach(({ node }) => {
    const serialized = serializeNode(editor, node);
    if (node.type.name === "rawHtmlBlock") {
      parts.push(serialized);
      return;
    }
    const original = typeof node.attrs.teOriginal === "string" ? node.attrs.teOriginal : "";
    const loaded = typeof node.attrs.teLoaded === "string" ? node.attrs.teLoaded : "";
    if (original && loaded && sameSerializedBlock(serialized, loaded)) {
      parts.push(original);
      return;
    }
    const restoreHtml = nodeHasInlineHtml(node) || /<[a-zA-Z!/?]/.test(serialized);
    const preserved = original ? preserveEditedBlock(original, serialized, restoreHtml) : decodeCommentEntities(serialized);
    parts.push(restoreOriginalEntities(original, restoreLiteralTags(node.textContent, preserved)));
  });
  const body = parts.filter((part) => part.length > 0).join("\n\n");
  const serialized = body ? `${body}\n` : "";
  return attachMarkdownSidecar(serialized, sidecarStorage(editor).sidecar ?? undefined);
}

function sidecarStorage(editor: Editor): { sidecar: MarkdownSidecar | null } {
  return (editor.storage as unknown as { markdownBlockMeta: { sidecar: MarkdownSidecar | null } }).markdownBlockMeta;
}

function topLevelNodes(editor: Editor): Array<{ node: ProseMirrorNode; pos: number }> {
  const nodes: Array<{ node: ProseMirrorNode; pos: number }> = [];
  editor.state.doc.forEach((node, pos) => {
    nodes.push({ node, pos });
  });
  const last = nodes.at(-1);
  if (last && last.node.type.name === "paragraph" && last.node.content.size === 0 && nodes.length > 1) {
    nodes.pop();
  }
  return nodes;
}

function restoreOriginalEntities(original: string, saved: string): string {
  if (!original) return saved;
  let next = saved;
  for (const entity of original.match(/&(?:#\d+|#x[0-9a-fA-F]+|[a-zA-Z][a-zA-Z0-9]+);/g) ?? []) {
    const escaped = entity.replace(/&/g, "&amp;");
    if (next.includes(escaped)) next = next.split(escaped).join(entity);
    const decoded = decodeEntity(entity);
    if (decoded !== entity && next.includes(decoded) && !original.includes(decoded)) next = next.split(decoded).join(entity);
  }
  return next;
}

function decodeEntity(entity: string): string {
  const textarea = document.createElement("textarea");
  textarea.innerHTML = entity;
  return textarea.value;
}

function restoreLiteralTags(text: string, markdown: string): string {
  return markdown.replace(/&lt;([A-Za-z][\w:-]*)\b[^&]*&gt;/g, (escaped) => {
    const raw = escaped.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"');
    return text.includes(raw) ? raw : escaped;
  });
}

function serializeNode(editor: Editor, node: ProseMirrorNode): string {
  if (node.type.name === "rawHtmlBlock") return String(node.attrs.raw ?? "");
  if (nodeHasInlineHtml(node)) return serializeInlineHtmlBlock(node).trim();
  const manager = editor.storage.markdown?.manager as
    | { renderNodeToMarkdown(node: unknown, parent?: unknown): string }
    | undefined;
  if (!manager) return node.textContent;
  return manager.renderNodeToMarkdown(node.toJSON(), { type: "doc" }).trim();
}

function nodeHasInlineHtml(node: ProseMirrorNode): boolean {
  let found = false;
  node.descendants((child) => {
    if (child.marks.some((mark) => mark.type.name === "inlineHtml")) found = true;
    return !found;
  });
  return found;
}

function serializeInlineHtmlBlock(node: ProseMirrorNode): string {
  if (node.type.name === "paragraph") return serializeInlineHtmlContent(node);
  if (node.type.name === "heading") return `${"#".repeat(Number(node.attrs.level) || 1)} ${serializeInlineHtmlContent(node)}`;
  if (node.type.name === "blockquote") {
    return serializeInlineHtmlChildren(node)
      .split("\n")
      .map((line) => `> ${line}`)
      .join("\n");
  }
  if (node.type.name === "bulletList" || node.type.name === "orderedList" || node.type.name === "taskList") {
    const lines: string[] = [];
    node.forEach((child, _offset, index) => {
      const marker = node.type.name === "orderedList" ? `${index + 1}. ` : "- ";
      const body = serializeInlineHtmlBlock(child.type.name === "listItem" || child.type.name === "taskItem" ? child.child(0) ?? child : child);
      lines.push(`${marker}${body}`);
    });
    return lines.join("\n");
  }
  if (node.isTextblock) return serializeInlineHtmlContent(node);
  return serializeInlineHtmlChildren(node);
}

function serializeInlineHtmlChildren(node: ProseMirrorNode): string {
  const parts: string[] = [];
  node.forEach((child) => parts.push(serializeInlineHtmlBlock(child)));
  return parts.join("\n\n");
}

function serializeInlineHtmlContent(node: ProseMirrorNode): string {
  let result = "";
  let active: Array<{ open: string; close: string }> = [];
  node.forEach((child) => {
    if (!child.isText || !child.text) {
      active.forEach((mark) => {
        result += mark.close;
      });
      active = [];
      result += child.isText ? "" : child.textContent;
      return;
    }
    const marks = orderedHtmlMarks(node, child);
    let shared = 0;
    while (shared < active.length && shared < marks.length && active[shared]?.open === marks[shared]?.open) shared += 1;
    for (let index = active.length - 1; index >= shared; index -= 1) result += active[index]?.close ?? "";
    for (let index = shared; index < marks.length; index += 1) result += marks[index]?.open ?? "";
    active = marks;
    result += wrapMarkdownMarks(child);
  });
  for (let index = active.length - 1; index >= 0; index -= 1) result += active[index]?.close ?? "";
  return result;
}

function orderedHtmlMarks(parent: ProseMirrorNode, child: ProseMirrorNode): Array<{ open: string; close: string }> {
  const marks = child.marks
    .filter((mark) => mark.type.name === "inlineHtml")
    .map((mark) => ({ open: String(mark.attrs.open ?? ""), close: String(mark.attrs.close ?? "") }));
  return marks
    .map((mark, index) => ({ mark, index }))
    .sort((left, right) => htmlMarkSpan(parent, right.mark) - htmlMarkSpan(parent, left.mark) || right.index - left.index)
    .map((item) => item.mark);
}

function htmlMarkSpan(parent: ProseMirrorNode, mark: { open: string; close: string }): number {
  let span = 0;
  parent.forEach((child) => {
    if (child.marks.some((item) => item.type.name === "inlineHtml" && item.attrs.open === mark.open && item.attrs.close === mark.close)) {
      span += child.nodeSize;
    }
  });
  return span;
}

function wrapMarkdownMarks(node: ProseMirrorNode): string {
  let text = node.text ?? "";
  const names = new Set(node.marks.map((mark) => mark.type.name));
  if (names.has("code")) text = `\`${text}\``;
  if (names.has("strike")) text = `~~${text}~~`;
  if (names.has("italic")) text = `*${text}*`;
  if (names.has("bold")) text = `**${text}**`;
  const link = node.marks.find((mark) => mark.type.name === "link");
  if (link) text = `[${text}](${String(link.attrs.href ?? "")})`;
  return text;
}
