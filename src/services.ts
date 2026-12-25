import type { Editor } from "@tiptap/core";
import type { AppConfig } from "./config";
import type { DesktopHost } from "./host";
import type { DocFormat, ViewMode } from "./types";
import type { HtmlEditor } from "./html-editor";

export interface CommandService {
  register(id: string, handler: (...args: unknown[]) => unknown, title?: string): void;
  run(id: string, ...args: unknown[]): unknown;
  list(): { id: string; title: string }[];
}

export interface UiService {
  root: HTMLElement;
  title: HTMLElement;
  toolbar: HTMLElement;
  editorHost: HTMLElement;
  source: HTMLTextAreaElement;
  statusLeft: HTMLElement;
  statusRight: HTMLElement;
  overlay: HTMLElement;
  toast(message: string): void;
}

export interface WorkspaceService {
  format: DocFormat;
  view: ViewMode;
  filePath: string | null;
  fileName: string;
  dirty: boolean;
  getContent(): string;
  setDirty(dirty: boolean): void;
  load(options: { content: string; format: DocFormat; fileName: string; filePath: string | null }): Promise<void>;
  newDocument(format: DocFormat): Promise<void>;
  open(): Promise<void>;
  openPath(path: string): Promise<void>;
  save(): Promise<void>;
  saveAs(): Promise<void>;
  setView(view: ViewMode): Promise<void>;
  setFormat(format: DocFormat): Promise<void>;
}

export interface MarkdownService {
  editor: Editor | null;
  mount(content: string): void;
  unmount(): void;
  getMarkdown(): string;
  getHtml(): string;
  extraExtensions: unknown[];
  registerExtension(extension: unknown): void;
}

export interface HtmlService {
  editor: HtmlEditor | null;
  mount(content: string): void;
  unmount(): void;
  getHtml(): string;
}

export interface ThemeService {
  apply(): void;
}

export interface DiagramRenderer {
  language: string;
  render(code: string): Promise<string>;
}

export interface DiagramService {
  register(renderer: DiagramRenderer): void;
  renderAll(): Promise<void>;
}

export interface AppServices {
  host: DesktopHost;
  config: AppConfig;
  commands: CommandService;
  ui: UiService;
  workspace: WorkspaceService;
  markdown: MarkdownService;
  html: HtmlService;
}
