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
    const preserved = original ? preserveEditedBlock(original, serialized) : decodeCommentEntities(serialized);
    parts.push(restoreLiteralTags(node.textContent, preserved));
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

function restoreLiteralTags(text: string, markdown: string): string {
  return markdown.replace(/&lt;([A-Za-z][\w:-]*)\b[^&]*&gt;/g, (escaped) => {
    const raw = escaped.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"');
    return text.includes(raw) ? raw : escaped;
  });
}

function serializeNode(editor: Editor, node: ProseMirrorNode): string {
  if (node.type.name === "rawHtmlBlock") return String(node.attrs.raw ?? "");
  const manager = editor.storage.markdown?.manager as
    | { renderNodeToMarkdown(node: unknown, parent?: unknown): string }
    | undefined;
  if (!manager) return node.textContent;
  return manager.renderNodeToMarkdown(node.toJSON(), { type: "doc" }).trim();
}
