import { parseHtmlDocument, serializeHtmlDocument } from "./html-document";
import { sanitizeHtmlForEditing, stripEditorChrome } from "./sanitize";

const CHROME_STYLE = `
  html, body { min-height: 100%; }
  body { outline: none; }
  [contenteditable="true"]:focus { outline: none; }
`;

export class HtmlEditor {
  readonly iframe: HTMLIFrameElement;
  private original = "";
  private pending: string | null = null;
  private onUpdate: () => void;

  constructor(iframe: HTMLIFrameElement, onUpdate: () => void) {
    this.iframe = iframe;
    this.onUpdate = onUpdate;
    this.iframe.setAttribute("sandbox", "allow-same-origin");
    this.iframe.addEventListener("load", () => this.handleLoad());
  }

  load(source: string): void {
    this.original = source;
    this.pending = source;
    this.iframe.srcdoc = sanitizeHtmlForEditing(source);
  }

  getDocumentHtml(): string {
    const doc = this.doc();
    if (!doc) return this.original;
    stripEditorChrome(doc);
    const parts = parseHtmlDocument(this.original);
    parts.bodyInner = doc.body.innerHTML;
    parts.bodyAttrs = serializeBodyAttrs(doc.body);
    const html = serializeHtmlDocument(parts);
    this.original = html;
    return html;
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
    doc.addEventListener("keyup", () => this.onUpdate());
    if (this.pending !== null) this.pending = null;
  }

  private doc(): Document | null {
    return this.iframe.contentDocument;
  }
}

function serializeBodyAttrs(body: HTMLElement): string {
  const attrs = [...body.attributes].filter((attr) => {
    const name = attr.name.toLowerCase();
    return name !== "contenteditable" && name !== "spellcheck" && !name.startsWith("data-tinyeditor");
  });
  if (!attrs.length) return "";
  return attrs.map((attr) => ` ${attr.name}="${attr.value.replaceAll('"', "&quot;")}"`).join("");
}
