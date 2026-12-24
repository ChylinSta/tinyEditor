import { Extension, type Editor } from "@tiptap/core";
import type { Node as ProseMirrorNode } from "@tiptap/pm/model";
import { decodeCommentEntities, preserveEditedBlock, sameSerializedBlock, splitMarkdownBlocks } from "./markdown-preserve";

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
];

export const MarkdownBlockMeta = Extension.create({
  name: "markdownBlockMeta",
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
  const blocks = splitMarkdownBlocks(original);
  const nodes = topLevelNodes(editor);
  if (nodes.length !== blocks.length) return;
  const { tr } = editor.state;
  nodes.forEach((item, index) => {
    const loaded = serializeNode(editor, item.node);
    tr.setNodeMarkup(item.pos, undefined, {
      ...item.node.attrs,
      teOriginal: blocks[index] ?? null,
      teLoaded: loaded,
    });
  });
  tr.setMeta("addToHistory", false);
  editor.view.dispatch(tr);
}

export function serializePreservedMarkdown(editor: Editor): string {
  const parts: string[] = [];
  topLevelNodes(editor).forEach(({ node }) => {
    const serialized = serializeNode(editor, node);
    const original = typeof node.attrs.teOriginal === "string" ? node.attrs.teOriginal : "";
    const loaded = typeof node.attrs.teLoaded === "string" ? node.attrs.teLoaded : "";
    if (original && loaded && sameSerializedBlock(serialized, loaded)) {
      parts.push(original);
      return;
    }
    parts.push(original ? preserveEditedBlock(original, serialized) : decodeCommentEntities(serialized));
  });
  const body = parts.filter((part) => part.length > 0).join("\n\n");
  return body ? `${body}\n` : "";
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

function serializeNode(editor: Editor, node: ProseMirrorNode): string {
  const manager = editor.storage.markdown?.manager as
    | { renderNodeToMarkdown(node: unknown, parent?: unknown): string }
    | undefined;
  if (!manager) return node.textContent;
  return manager.renderNodeToMarkdown(node.toJSON(), { type: "doc" }).trim();
}
