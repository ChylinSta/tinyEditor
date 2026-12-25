import { extractBodyInner, htmlEditingView, preserveUnchangedBlocks, replaceBodyInnerPreserving, restoreHtmlAfterEditing } from "./html-preserve";
import { stripEditorChrome } from "./sanitize";

const CHROME_STYLE = `
  html, body { min-height: 100%; }
  body { outline: none; }
  [contenteditable="true"]:focus { outline: none; }
`;

export class HtmlEditor {
  readonly iframe: HTMLIFrameElement;
  private original = "";
  private baselineBody = "";
  private pending: string | null = null;
  private loaded = false;
  private loadWaiters: Array<() => void> = [];
  private onUpdate: () => void;

  constructor(iframe: HTMLIFrameElement, onUpdate: () => void) {
    this.iframe = iframe;
    this.onUpdate = onUpdate;
    this.iframe.setAttribute("sandbox", "allow-same-origin");
    this.iframe.setAttribute("referrerpolicy", "no-referrer");
    this.iframe.addEventListener("load", () => this.handleLoad());
  }

  load(source: string): void {
    this.original = source;
    this.pending = source;
    this.loaded = false;
    this.iframe.srcdoc = htmlEditingView(source);
  }

  whenReady(): Promise<void> {
    if (this.loaded) return Promise.resolve();
    return new Promise((resolve) => {
      this.loadWaiters.push(resolve);
    });
  }

  getDocumentHtml(): string {
    const doc = this.doc();
    if (!doc) return this.original;
    const snapshot = doc.body.cloneNode(true) as HTMLElement;
    stripEditorChrome(snapshot);
    const restoredBody = restoreHtmlAfterEditing(snapshot.innerHTML);
    if (normalizeHtml(restoredBody) === normalizeHtml(this.baselineBody)) {
      return this.original;
    }
    const originalBody = extractBodyInner(this.original);
    if (originalBody !== null && normalizeHtml(restoredBody) === normalizeHtml(originalBody)) {
      return this.original;
    }
    const preservedBody = originalBody === null ? restoredBody : preserveUnchangedBlocks(originalBody, restoredBody);
    const next = replaceBodyInnerPreserving(this.original, preservedBody);
    this.original = next;
    this.baselineBody = preservedBody;
    return next;
  }

  getBodyText(): string {
    return this.doc()?.body.innerText ?? "";
  }

  focus(): void {
    this.doc()?.body.focus();
  }

  exec(command: string, value?: string): void {
    const doc = this.doc();
    if (!doc) return;
    doc.body.focus();
    doc.execCommand(command, false, value);
    this.onUpdate();
  }

  insertHtml(html: string): void {
    this.exec("insertHTML", html);
  }

  insertTable(rows = 3, cols = 3): void {
    const header = `<tr>${Array.from({ length: cols }, (_, i) => `<th>标题 ${i + 1}</th>`).join("")}</tr>`;
    const body = Array.from({ length: Math.max(rows - 1, 1) }, () => `<tr>${"<td><br></td>".repeat(cols)}</tr>`).join("");
    this.insertHtml(`<table><thead>${header}</thead><tbody>${body}</tbody></table><p><br></p>`);
  }

  undo(): void {
    this.exec("undo");
  }

  redo(): void {
    this.exec("redo");
  }

  find(query: string): boolean {
    const doc = this.doc();
    const needle = query.trim();
    if (!doc || !needle) return false;
    const selection = doc.getSelection();
    if (selection && selection.rangeCount > 0 && !selection.isCollapsed) {
      selection.collapseToEnd();
    }
    const finder = doc.defaultView as Window & { find?: (q: string, caseSensitive?: boolean, backwards?: boolean, wrap?: boolean) => boolean };
    return Boolean(finder.find?.(needle, false, false, true));
  }

  private handleLoad(): void {
    const doc = this.doc();
    if (!doc) return;
    const style = doc.createElement("style");
    style.setAttribute("data-tinyeditor-chrome", "true");
    style.textContent = CHROME_STYLE;
    doc.head.appendChild(style);
    doc.body.contentEditable = "true";
    doc.body.spellcheck = true;
    doc.addEventListener("input", () => this.onUpdate());
    doc.addEventListener("compositionend", () => this.onUpdate());
    doc.addEventListener("click", (event) => {
      const target = event.target as Element | null;
      const link = target?.closest?.("a");
      if (link) event.preventDefault();
    });
    this.baselineBody = restoreHtmlAfterEditing(doc.body.innerHTML);
    if (this.pending !== null) this.pending = null;
    this.loaded = true;
    const waiters = this.loadWaiters.splice(0);
    for (const waiter of waiters) waiter();
  }

  private doc(): Document | null {
    return this.iframe.contentDocument;
  }
}

function normalizeHtml(value: string): string {
  return value.replace(/\s+/g, " ").trim();
}
