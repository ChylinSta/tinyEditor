import { Editor, type Extensions } from "@tiptap/core";
import CodeBlockLowlight from "@tiptap/extension-code-block-lowlight";
import Image from "@tiptap/extension-image";
import Placeholder from "@tiptap/extension-placeholder";
import { TableKit } from "@tiptap/extension-table";
import TaskItem from "@tiptap/extension-task-item";
import TaskList from "@tiptap/extension-task-list";
import { Markdown } from "@tiptap/markdown";
import StarterKit from "@tiptap/starter-kit";
import { common, createLowlight } from "lowlight";
import { MarkdownBlockMeta, stampMarkdownBlocks } from "./markdown-block-meta";
import { extractMarkdownSidecar } from "./markdown-sidecar";
import { InlineHtmlMark } from "./inline-html-mark";
import { RawHtmlBlock } from "./raw-html-block";

const lowlight = createLowlight(common);

export function createMarkdownEditor(
  element: HTMLElement,
  content: string,
  onUpdate: () => void,
  extraExtensions: Extensions = [],
): Editor {
  const editor = new Editor({
    element,
    extensions: [
      StarterKit.configure({
        codeBlock: false,
        heading: { levels: [1, 2, 3, 4, 5, 6] },
        link: {
          openOnClick: false,
          autolink: true,
          defaultProtocol: "https",
        },
      }),
      CodeBlockLowlight.configure({ lowlight }),
      TableKit.configure({
        table: { resizable: true },
      }),
      TaskList,
      TaskItem.configure({ nested: true }),
      Image.configure({
        allowBase64: true,
        HTMLAttributes: { class: "te-image" },
      }),
      Placeholder.configure({
        placeholder: "开始写作，或输入 Markdown 语法，例如 # 标题、**粗体**、- 列表",
      }),
      Markdown.configure({
        markedOptions: { gfm: true, breaks: false },
      }),
      MarkdownBlockMeta,
      RawHtmlBlock,
      InlineHtmlMark,
      ...extraExtensions,
    ],
    content: extractMarkdownSidecar(content).body,
    contentType: "markdown",
    autofocus: "end",
    editorProps: {
      attributes: {
        class: "te-prose",
        spellcheck: "true",
      },
    },
    onUpdate,
  });
  const sidecar = extractMarkdownSidecar(content);
  (editor.storage as unknown as { markdownBlockMeta: { sidecar: typeof sidecar } }).markdownBlockMeta.sidecar = sidecar;
  const stamp = () => stampMarkdownBlocks(editor, content);
  editor.on("create", stamp);
  stamp();
  return editor;
}

export function findInMarkdownEditor(editor: Editor, query: string, fromPos: number): { from: number; to: number } | null {
  const needle = query.trim();
  if (!needle) return null;
  const lower = needle.toLowerCase();
  let found: { from: number; to: number } | null = null;
  let wrapped: { from: number; to: number } | null = null;

  editor.state.doc.descendants((node, pos) => {
    if (!node.isText || !node.text) return;
    const hay = node.text.toLowerCase();
    let index = hay.indexOf(lower);
    while (index !== -1) {
      const from = pos + index;
      const to = from + needle.length;
      if (!wrapped) wrapped = { from, to };
      if (from >= fromPos && !found) {
        found = { from, to };
        return false;
      }
      index = hay.indexOf(lower, index + 1);
    }
    return undefined;
  });

  return found ?? wrapped;
}
