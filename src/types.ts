export type DocFormat = "markdown" | "html";
export type ViewMode = "wysiwyg" | "source";

export interface OpenedFile {
  name: string;
  content: string;
  format: DocFormat;
  handle: FileSystemFileHandle | null;
}

export interface DraftState {
  format: DocFormat;
  fileName: string;
  content: string;
  savedAt: number;
}
