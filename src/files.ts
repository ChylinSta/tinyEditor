import type { DocFormat, OpenedFile } from "./types";

const MARKDOWN_EXT = [".md", ".markdown", ".mdown", ".mkd"];
const HTML_EXT = [".html", ".htm"];

export function detectFormat(fileName: string): DocFormat | null {
  const lower = fileName.toLowerCase();
  if (MARKDOWN_EXT.some((ext) => lower.endsWith(ext))) return "markdown";
  if (HTML_EXT.some((ext) => lower.endsWith(ext))) return "html";
  return null;
}

export function defaultFileName(format: DocFormat): string {
  return format === "html" ? "未命名.html" : "未命名.md";
}

export function ensureExtension(fileName: string, format: DocFormat): string {
  const detected = detectFormat(fileName);
  if (detected === format) return fileName;
  const base = fileName.replace(/\.[^.]+$/, "") || "未命名";
  return format === "html" ? `${base}.html` : `${base}.md`;
}

export function supportsFileSystemAccess(): boolean {
  return typeof window !== "undefined" && "showOpenFilePicker" in window;
}

export async function openLocalFile(): Promise<OpenedFile | null> {
  const picker = window as Window & {
    showOpenFilePicker?: (options: unknown) => Promise<FileSystemFileHandle[]>;
    showSaveFilePicker?: (options: unknown) => Promise<FileSystemFileHandle>;
  };
  if (supportsFileSystemAccess() && picker.showOpenFilePicker) {
    try {
      const [handle] = await picker.showOpenFilePicker({
        multiple: false,
        types: [
          {
            description: "Markdown / HTML",
            accept: {
              "text/markdown": [".md", ".markdown"],
              "text/html": [".html", ".htm"],
              "text/plain": [".md", ".txt"],
            },
          },
        ],
      });
      const file = await handle.getFile();
      const format = detectFormat(file.name) ?? "markdown";
      return {
        name: file.name,
        content: await file.text(),
        format,
        handle,
      };
    } catch (error) {
      if (isAbortError(error)) return null;
      throw error;
    }
  }

  return openViaInput();
}

export async function saveLocalFile(options: {
  content: string;
  fileName: string;
  format: DocFormat;
  handle: FileSystemFileHandle | null;
  saveAs?: boolean;
}): Promise<{ name: string; handle: FileSystemFileHandle | null } | null> {
  const suggested = ensureExtension(options.fileName, options.format);

  if (!options.saveAs && options.handle) {
    await writeHandle(options.handle, options.content);
    return { name: options.handle.name, handle: options.handle };
  }

  const picker = window as Window & {
    showSaveFilePicker?: (options: unknown) => Promise<FileSystemFileHandle>;
  };
  if (supportsFileSystemAccess() && picker.showSaveFilePicker) {
    try {
      const handle = await picker.showSaveFilePicker({
        suggestedName: suggested,
        types: [
          options.format === "html"
            ? {
                description: "HTML",
                accept: { "text/html": [".html", ".htm"] },
              }
            : {
                description: "Markdown",
                accept: { "text/markdown": [".md"] },
              },
        ],
      });
      await writeHandle(handle, options.content);
      return { name: handle.name, handle };
    } catch (error) {
      if (isAbortError(error)) return null;
      throw error;
    }
  }

  downloadText(suggested, options.content, mimeFor(options.format));
  return { name: suggested, handle: null };
}

export function downloadText(fileName: string, content: string, mime: string): void {
  const blob = new Blob([content], { type: `${mime};charset=utf-8` });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = fileName;
  anchor.click();
  URL.revokeObjectURL(url);
}

export function mimeFor(format: DocFormat): string {
  return format === "html" ? "text/html" : "text/markdown";
}

async function writeHandle(handle: FileSystemFileHandle, content: string): Promise<void> {
  const writable = await handle.createWritable();
  await writable.write(content);
  await writable.close();
}

function openViaInput(): Promise<OpenedFile | null> {
  return new Promise((resolve) => {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = ".md,.markdown,.html,.htm,text/markdown,text/html,text/plain";
    input.addEventListener("change", async () => {
      const file = input.files?.[0];
      if (!file) {
        resolve(null);
        return;
      }
      resolve({
        name: file.name,
        content: await file.text(),
        format: detectFormat(file.name) ?? "markdown",
        handle: null,
      });
    });
    input.addEventListener("cancel", () => resolve(null));
    input.click();
  });
}

function isAbortError(error: unknown): boolean {
  return error instanceof DOMException && error.name === "AbortError";
}
