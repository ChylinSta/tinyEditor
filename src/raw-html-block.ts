import { Node } from "@tiptap/core";

const TYPE6 =
  /^(?:address|article|aside|base|basefont|blockquote|body|caption|center|col|colgroup|dd|details|dialog|dir|div|dl|dt|fieldset|figcaption|figure|footer|form|frame|frameset|h[1-6]|head|header|hr|html|iframe|legend|li|link|main|menu|menuitem|nav|noframes|ol|optgroup|option|p|param|section|source|summary|table|tbody|td|tfoot|th|thead|title|tr|track|ul)$/i;

export const RawHtmlBlock = Node.create({
  name: "rawHtmlBlock",
  group: "block",
  atom: true,
  selectable: true,
  addAttributes() {
    return {
      raw: { default: "" },
      source: { default: false },
    };
  },
  parseHTML() {
    return [{ tag: "div[data-raw-html]" }, { tag: "pre[data-raw-html]" }];
  },
  renderHTML({ node }) {
    return ["div", { class: "te-html-block", "data-raw-html": node.attrs.raw }];
  },
  addNodeView() {
    return ({ node, editor, getPos }) => {
      const dom = document.createElement("div");
      dom.className = "te-html-block";
      const paint = (raw: string, source: boolean) => {
        dom.replaceChildren();
        if (source || !canRenderHtml(raw) || !hasVisibleHtml(raw)) {
          if (/^<!--/.test(raw.trim()) && !raw.includes("-->")) {
            const label = document.createElement("div");
            label.className = "te-html-source-label";
            label.textContent = "注释源码";
            dom.appendChild(label);
          }
          const pre = document.createElement("pre");
          pre.className = "te-raw-html";
          pre.contentEditable = "true";
          pre.textContent = raw;
          dom.appendChild(pre);
          return;
        }
        const view = document.createElement("div");
        view.className = "te-html-render";
        view.innerHTML = sanitizeHtml(raw);
        ensureEditableCaret(view);
        view.contentEditable = "true";
        dom.appendChild(view);
      };
      paint(String(node.attrs.raw ?? ""), Boolean(node.attrs.source));
      const undoCarets: number[] = [];
      const redoCarets: number[] = [];
      let pendingCaret: number | null = null;
      let historyMove: "undo" | "redo" | null = null;
      let lastCommitAt = 0;
      let lastCommitCaret: number | null = null;
      const rememberCaret = () => {
        const caret = htmlCaretOffset(dom);
        if (caret !== null) pendingCaret = caret;
      };
      const recordUndoCaret = (caret: number | null) => {
        const now = Date.now();
        const continuing =
          lastCommitAt !== 0 &&
          now - lastCommitAt <= 500 &&
          pendingCaret !== null &&
          lastCommitCaret !== null &&
          pendingCaret === lastCommitCaret;
        if (!continuing && pendingCaret !== null) undoCarets.push(pendingCaret);
        lastCommitAt = now;
        lastCommitCaret = caret;
        redoCarets.length = 0;
        pendingCaret = null;
      };
      const commit = () => {
        const pos = getPos();
        if (typeof pos !== "number") return;
        const current = editor.state.doc.nodeAt(pos);
        if (!current || current.type.name !== "rawHtmlBlock") return;
        const currentRaw = String(current.attrs.raw ?? "");
        const source = Boolean(current.attrs.source) || !canRenderHtml(currentRaw) || !hasVisibleHtml(currentRaw);
        const rendered = dom.querySelector(".te-html-render");
        const raw = String(current.attrs.raw ?? "");
        const caret = htmlCaretOffset(dom);
        const next = source ? (dom.textContent ?? "") : rendered ? applyRenderedHtml(raw, rendered) : raw;
        if (next === null) {
          const fallback = rendered ? fallbackRenderedHtml(raw, rendered) : null;
          if (fallback !== null) {
            recordUndoCaret(caret);
            editor.view.dispatch(editor.state.tr.setNodeMarkup(pos, undefined, { ...current.attrs, raw: fallback }));
            restoreHtmlFocus(dom, caret);
            return;
          }
          recordUndoCaret(caret);
          editor.view.dispatch(editor.state.tr.setNodeMarkup(pos, undefined, { ...current.attrs, source: true }));
          restoreHtmlFocus(dom, caret);
          return;
        }
        if (next === current.attrs.raw) return;
        recordUndoCaret(caret);
        editor.view.dispatch(editor.state.tr.setNodeMarkup(pos, undefined, { ...current.attrs, raw: next }));
        restoreHtmlFocus(dom, caret);
      };
      dom.addEventListener("beforeinput", rememberCaret);
      dom.addEventListener("mousedown", (event) => {
        const view = dom.querySelector<HTMLElement>(".te-html-render, .te-raw-html");
        if (!view || !(event.target instanceof Element) || view.contains(event.target)) return;
        event.preventDefault();
        restoreHtmlFocus(dom, htmlCaretOffset(dom));
      });
      dom.addEventListener("input", commit);
      dom.addEventListener("keyup", commit);
      dom.addEventListener("keydown", (event) => {
        if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "z") {
          event.preventDefault();
          historyMove = event.shiftKey ? "redo" : "undo";
          if (event.shiftKey) editor.commands.redo();
          else editor.commands.undo();
          historyMove = null;
          lastCommitAt = 0;
          lastCommitCaret = null;
          return;
        }
        if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "y") {
          event.preventDefault();
          historyMove = "redo";
          editor.commands.redo();
          historyMove = null;
          lastCommitAt = 0;
          lastCommitCaret = null;
          return;
        }
        if (event.key === "Backspace" || event.key === "Delete" || event.key.length === 1) rememberCaret();
      });
      dom.addEventListener("dblclick", () => {
        const pos = getPos();
        if (typeof pos !== "number") return;
        const current = editor.state.doc.nodeAt(pos);
        if (!current) return;
        editor.view.dispatch(
          editor.state.tr.setNodeMarkup(pos, undefined, { ...current.attrs, source: !current.attrs.source }),
        );
      });
      return {
        dom,
        stopEvent: () => true,
        ignoreMutation: () => true,
        update(updated) {
          if (updated.type.name !== "rawHtmlBlock") return false;
          const beforeText = dom.textContent ?? "";
          const caret = htmlCaretOffset(dom);
          const hadFocus = caret !== null || dom.contains(document.activeElement);
          let restored = caret;
          if (historyMove === "undo") {
            if (caret !== null) redoCarets.push(caret);
            restored = undoCarets.pop() ?? caret;
          } else if (historyMove === "redo") {
            if (caret !== null) undoCarets.push(caret);
            restored = redoCarets.pop() ?? caret;
          }
          paint(String(updated.attrs.raw ?? ""), Boolean(updated.attrs.source));
          if (hadFocus) {
            restoreHtmlFocus(
              dom,
              historyMove ? restored : adjustHtmlCaret(beforeText, dom.textContent ?? "", caret),
            );
          }
          return true;
        },
      };
    };
  },
  markdownTokenName: "rawHtmlBlock",
  markdownTokenizer: {
    name: "rawHtmlBlock",
    level: "block",
    start(src: string) {
      const match = src.match(/(?:^|\n)( {0,3}<(?:!--|\?|!\[CDATA\[|![A-Za-z]|\/?[A-Za-z][\w:-]*\b))/);
      if (!match || match.index === undefined) return -1;
      const index = match.index + (match[0].startsWith("\n") ? 1 : 0);
      const previous = src.slice(0, index).split("\n").at(-2) ?? "";
      return readRawHtmlBlock(src.slice(index), previous.trim() === "" || index === 0) ? index : -1;
    },
    tokenize(src: string) {
      const raw = readRawHtmlBlock(src, true);
      if (!raw) return undefined;
      return { type: "rawHtmlBlock", raw, text: raw };
    },
  },
  parseMarkdown(token) {
    const raw = String(token.raw ?? "").replace(/\n+$/, "");
    return {
      type: "rawHtmlBlock",
      attrs: { raw, source: !canRenderHtml(raw) || !hasVisibleHtml(raw) },
    };
  },
  renderMarkdown(node) {
    return String(node.attrs?.raw ?? "");
  },
});

export function readRawHtmlBlock(source: string, allowType7 = true): string | null {
  const first = source.split("\n", 1)[0] ?? "";
  const kind = htmlBlockKind(first, allowType7);
  if (!kind) return null;
  const lines = source.split("\n");
  let raw = "";
  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index] ?? "";
    raw += (index === 0 ? "" : "\n") + line;
    if (kind.end === "close" && htmlBlockClosed(raw, kind.close)) return raw;
    if (kind.end === "blank" && (index === lines.length - 1 || !(lines[index + 1] ?? "").trim())) {
      return continueClosedHtml(lines, index) ?? raw;
    }
  }
  return raw || null;
}

export function canRenderHtml(raw: string): boolean {
  const trimmed = raw.trim();
  if (!trimmed || /^<!--/.test(trimmed) || /^<\?/.test(trimmed) || /^<!/.test(trimmed)) return false;
  if (/^<(script|style|textarea|pre)\b/i.test(trimmed)) return false;
  if (/<(script|iframe|object|embed)\b/i.test(trimmed)) return false;
  return /^<\/?[A-Za-z]/.test(trimmed);
}

export function applyRenderedText(raw: string, renderedText: string): string {
  const host = document.createElement("div");
  host.innerHTML = sanitizeHtml(raw);
  const texts = htmlTextNodes(host);
  if (texts.length === 1) {
    const node = firstTextNode(host);
    if (node) node.textContent = renderedText;
  }
  return applyRenderedHtml(raw, host) ?? raw;
}

export function canMapRenderedHtml(raw: string, rendered: ParentNode): boolean {
  return applyRenderedHtml(raw, rendered) !== null;
}

export function applyRenderedHtml(raw: string, rendered: ParentNode): string | null {
  const expectedRoot = parseHtml(sanitizeHtml(raw));
  const expected = htmlTextNodes(expectedRoot);
  const aligned = alignRenderedTexts(expectedRoot.content, rendered);
  const actual = aligned && aligned.length === expected.length ? aligned : alignTextsInOrder(expected, visibleRenderedTexts(rendered));
  if (!expected.length) {
    const typed = visibleRenderedTexts(rendered).join("");
    return typed ? insertTextIntoEmptyHtml(raw, typed) : raw;
  }
  if (!actual || expected.length !== actual.length) return null;
  if (expected.every((text, index) => text === actual[index])) return raw;
  return replaceRawTextNodes(raw, expected, actual);
}

export function hasVisibleHtml(raw: string): boolean {
  const sanitized = sanitizeHtml(raw);
  if (sanitized.replace(/<[^>]+>/g, "").trim()) return true;
  return /<(hr|img|br|svg|video|audio|canvas|table|div|p|span|section)\b/i.test(sanitized);
}

export function sanitizeHtml(raw: string): string {
  const template = document.createElement("template");
  template.innerHTML = protectProcessingInstructions(raw);
  template.content.querySelectorAll("script,style,iframe,object,embed,form,meta,base,link").forEach((node) => node.remove());
  template.content.querySelectorAll("*").forEach((element) => {
    element.removeAttribute("contenteditable");
    element.removeAttribute("srcdoc");
    if (element.classList.contains("te-html-render")) element.removeAttribute("class");
    for (const attr of [...element.attributes]) {
      if (/^on/i.test(attr.name) || /^\s*javascript:/i.test(attr.value)) element.removeAttribute(attr.name);
    }
  });
  return template.innerHTML;
}

function protectProcessingInstructions(raw: string): string {
  return raw.replace(/<\?[\s\S]*?\?>/g, (pi) => `<!--TEPI:${encodeURIComponent(pi)}-->`);
}

function fallbackRenderedHtml(raw: string, rendered: ParentNode): string | null {
  const clone = rendered.cloneNode(true) as ParentNode;
  clone.querySelectorAll("br").forEach((node) => {
    if (!node.previousSibling && !node.nextSibling) node.remove();
  });
  const mapped = applyRenderedHtml(raw, clone);
  if (mapped !== null) return mapped;
  if (!(rendered.textContent ?? "").replace(/\u00a0/g, " ").trim()) return clearRawTextNodes(raw);
  return null;
}

function clearRawTextNodes(raw: string): string {
  let next = "";
  let cursor = 0;
  while (cursor < raw.length) {
    if (raw[cursor] === "<") {
      const end = skipRawTag(raw, cursor);
      next += raw.slice(cursor, end);
      cursor = end;
      continue;
    }
    while (cursor < raw.length && raw[cursor] !== "<") cursor += 1;
  }
  return next;
}

function htmlBlockKind(line: string, allowType7: boolean): { end: "close" | "blank"; close: string } | null {
  if (!/^ {0,3}</.test(line)) return null;
  const trimmed = line.trim();
  if (isAutolink(trimmed)) return null;
  if (trimmed.startsWith("<!--")) return { end: "close", close: "-->" };
  if (trimmed.startsWith("<?")) return { end: "close", close: "?>" };
  if (trimmed.startsWith("<![CDATA[")) return { end: "close", close: "]]>" };
  if (/^<![A-Za-z]/.test(trimmed)) return { end: "close", close: ">" };
  const tag = trimmed.match(/^<\/?([A-Za-z][\w:-]*)\b/)?.[1] ?? "";
  if (/^(script|pre|style|textarea)$/i.test(tag)) return { end: "close", close: `</${tag}>` };
  if (TYPE6.test(tag)) return { end: "blank", close: "" };
  if (/^svg$/i.test(tag)) return { end: "close", close: "</svg>" };
  if (allowType7 && /^<\/?[A-Za-z][\w:-]*(?:\s[^>]*)?>\s*$/.test(trimmed)) return { end: "blank", close: "" };
  return null;
}

function isAutolink(line: string): boolean {
  return /^<[A-Za-z][A-Za-z0-9+.-]*:[^>\s]*>$/.test(line) || /^<[^>\s]+@[^>\s]+>$/.test(line);
}

function continueClosedHtml(lines: string[], blankIndex: number): string | null {
  const first = lines[0] ?? "";
  const tag = first.trim().match(/^<([A-Za-z][\w:-]*)\b/)?.[1];
  if (!tag || !TYPE6.test(tag)) return null;
  const before = lines.slice(0, blankIndex + 1).join("\n");
  const close = new RegExp(`</${tag}\\s*>`, "i");
  if (close.test(before) || !before.replace(/<!--[\s\S]*?-->/g, "").replace(/<[^>]+>/g, "").trim()) return null;
  const rest = lines.slice(blankIndex + 1);
  if (!close.test(rest.join("\n"))) return null;
  let raw = before;
  let seenContent = false;
  for (const line of rest) {
    if (!line.trim()) {
      if (seenContent) return null;
      raw += `\n${line}`;
      continue;
    }
    seenContent = true;
    raw += `\n${line}`;
    if (close.test(raw)) return raw.replace(/\n+$/, "");
  }
  return null;
}

function parseHtml(raw: string): HTMLTemplateElement {
  const template = document.createElement("template");
  template.innerHTML = protectProcessingInstructions(raw);
  return template;
}

function htmlTextNodes(root: ParentNode): string[] {
  const texts: string[] = [];
  const visit = (node: { nodeType: number; textContent: string | null; childNodes: NodeListOf<ChildNode> }) => {
    if (node.nodeType === 3) {
      texts.push(node.textContent ?? "");
      return;
    }
    node.childNodes.forEach(visit);
  };
  if ("content" in root) visit((root as HTMLTemplateElement).content);
  else root.childNodes.forEach(visit);
  return texts;
}

function firstTextNode(root: ParentNode): Text | null {
  const visit = (node: ChildNode): Text | null => {
    if (node.nodeType === 3) return node as Text;
    for (const child of node.childNodes) {
      const found = visit(child);
      if (found) return found;
    }
    return null;
  };
  for (const child of root.childNodes) {
    const found = visit(child);
    if (found) return found;
  }
  return null;
}

function replaceRawTextNodes(raw: string, expected: string[], actual: string[]): string | null {
  let cursor = 0;
  let textIndex = 0;
  let next = "";
  while (cursor < raw.length) {
    if (raw[cursor] === "<") {
      const end = skipRawTag(raw, cursor);
      next += raw.slice(cursor, end);
      cursor = end;
      continue;
    }
    let end = cursor;
    while (end < raw.length && raw[end] !== "<") end += 1;
    const chunk = raw.slice(cursor, end);
    const decoded = decodeHtml(chunk);
    if (textIndex < expected.length && decoded === expected[textIndex]) {
      next += rewriteTextChunk(chunk, expected[textIndex] ?? "", actual[textIndex] ?? "");
      textIndex += 1;
    } else if (!decoded) {
      next += chunk;
    } else {
      return null;
    }
    cursor = end;
  }
  return textIndex === expected.length ? next : null;
}

function skipRawTag(raw: string, index: number): number {
  if (raw.startsWith("<!--", index)) {
    const close = raw.indexOf("-->", index + 4);
    return close === -1 ? raw.length : close + 3;
  }
  if (raw.startsWith("<![CDATA[", index)) {
    const close = raw.indexOf("]]>", index + 9);
    return close === -1 ? raw.length : close + 3;
  }
  if (raw.startsWith("<?", index)) {
    const close = raw.indexOf("?>", index + 2);
    return close === -1 ? raw.length : close + 2;
  }
  let quote = "";
  let cursor = index + 1;
  while (cursor < raw.length) {
    const char = raw[cursor] ?? "";
    if (quote) {
      if (char === quote) quote = "";
    } else if (char === '"' || char === "'") quote = char;
    else if (char === ">") return cursor + 1;
    cursor += 1;
  }
  return raw.length;
}

function ensureEditableCaret(view: HTMLElement): void {
  if ((view.textContent ?? "").trim() || view.querySelector("br, img, hr")) return;
  const host = deepestEmptyHost(view);
  const br = document.createElement("br");
  br.setAttribute("data-te-caret", "true");
  host.appendChild(br);
}

function adjustHtmlCaret(before: string, after: string, caret: number | null): number | null {
  if (caret === null || before === after) return caret;
  let prefix = 0;
  while (prefix < before.length && prefix < after.length && before[prefix] === after[prefix]) prefix += 1;
  let beforeEnd = before.length;
  let afterEnd = after.length;
  while (beforeEnd > prefix && afterEnd > prefix && before[beforeEnd - 1] === after[afterEnd - 1]) {
    beforeEnd -= 1;
    afterEnd -= 1;
  }
  if (caret < prefix) return caret;
  if (caret > beforeEnd) return caret + (after.length - before.length);
  return afterEnd;
}

function htmlCaretOffset(dom: HTMLElement): number | null {
  const view = dom.querySelector<HTMLElement>(".te-html-render, .te-raw-html");
  const selection = window.getSelection();
  if (!view || !selection || !selection.rangeCount || !view.contains(selection.anchorNode)) return null;
  const range = selection.getRangeAt(0);
  const prefix = range.cloneRange();
  prefix.selectNodeContents(view);
  prefix.setEnd(range.startContainer, range.startOffset);
  return prefix.toString().length;
}

function restoreHtmlFocus(dom: HTMLElement, offset: number | null = null): void {
  const view = dom.querySelector<HTMLElement>(".te-html-render, .te-raw-html");
  if (!view) return;
  view.focus();
  const selection = window.getSelection();
  if (!selection) return;
  const range = document.createRange();
  if (offset === null) {
    range.selectNodeContents(view);
    range.collapse(false);
  } else {
    placeCaretAtOffset(view, range, offset);
  }
  selection.removeAllRanges();
  selection.addRange(range);
}

function placeCaretAtOffset(view: HTMLElement, range: Range, offset: number): void {
  const walker = document.createTreeWalker(view, NodeFilter.SHOW_TEXT);
  let remaining = offset;
  let node = walker.nextNode();
  while (node) {
    const length = node.textContent?.length ?? 0;
    if (remaining <= length) {
      range.setStart(node, remaining);
      range.collapse(true);
      return;
    }
    remaining -= length;
    node = walker.nextNode();
  }
  range.selectNodeContents(view);
  range.collapse(false);
}

function deepestEmptyHost(view: HTMLElement): HTMLElement {
  const empty = [...view.querySelectorAll("div, p")].filter((node) => {
    const element = node as HTMLElement;
    return !(element.textContent ?? "").trim() && !element.querySelector("img, hr");
  }) as HTMLElement[];
  return empty.at(-1) ?? view;
}

function insertTextIntoEmptyHtml(raw: string, text: string): string {
  const empty = [...raw.matchAll(/<([A-Za-z][\w:-]*)\b[^>]*>\s*<\/\1\s*>/g)];
  const innermost = empty.at(-1);
  if (innermost?.index !== undefined) {
    const openEnd = raw.indexOf(">", innermost.index) + 1;
    return `${raw.slice(0, openEnd)}${escapeHtml(text)}${raw.slice(openEnd)}`;
  }
  const close = raw.match(/<\/[A-Za-z][\w:-]*>\s*$/);
  if (!close || close.index === undefined) return `${raw}${escapeHtml(text)}`;
  return `${raw.slice(0, close.index)}${escapeHtml(text)}${raw.slice(close.index)}`;
}

function visibleRenderedTexts(root: ParentNode): string[] {
  return htmlTextNodes(root).filter((text) => text.replace(/\u00a0/g, " ").trim());
}

function alignTextsInOrder(expected: string[], actual: string[]): string[] | null {
  const next = expected.map(() => "");
  let actualIndex = 0;
  for (let index = 0; index < expected.length; index += 1) {
    const current = actual[actualIndex];
    if (current === undefined) break;
    if (current === expected[index]) {
      next[index] = current;
      actualIndex += 1;
      continue;
    }
    const later = expected.slice(index + 1).includes(current);
    if (later) continue;
    next[index] = current;
    actualIndex += 1;
  }
  return actualIndex === actual.length ? next : null;
}

function alignRenderedTexts(expected: ParentNode, actual: ParentNode): string[] | null {
  const expectedKids = significantChildren(expected);
  const actualKids = significantChildren(actual);
  const texts: string[] = [];
  let expectedIndex = 0;
  let actualIndex = 0;
  while (expectedIndex < expectedKids.length || actualIndex < actualKids.length) {
    const left = expectedKids[expectedIndex];
    const right = actualKids[actualIndex];
    if (left?.nodeType === 3) {
      if (right?.nodeType === 3) {
        texts.push(right.textContent ?? "");
        expectedIndex += 1;
        actualIndex += 1;
        continue;
      }
      texts.push("");
      expectedIndex += 1;
      continue;
    }
    if (right?.nodeType === 1 && (right as Element).tagName === "BR" && left?.nodeType !== 1) {
      actualIndex += 1;
      continue;
    }
    if (left?.nodeType === 3 && (!right || isPlaceholderBreak(right) || isEmptyElement(right))) {
      texts.push(right?.nodeType === 3 ? (right.textContent ?? "") : "");
      expectedIndex += 1;
      if (right) actualIndex += 1;
      continue;
    }
    if (!left || !right || left.nodeType !== 1 || right.nodeType !== 1) return null;
    if ((left as Element).tagName === "BR" && (right as Element).tagName === "BR") {
      expectedIndex += 1;
      actualIndex += 1;
      continue;
    }
    if ((left as Element).tagName !== (right as Element).tagName) return null;
    const nested = alignRenderedTexts(left as unknown as ParentNode, right as unknown as ParentNode);
    if (!nested) return null;
    texts.push(...nested);
    expectedIndex += 1;
    actualIndex += 1;
  }
  return texts;
}

function isPlaceholderBreak(node: ChildNode): boolean {
  return node.nodeType === 1 && (node as Element).tagName === "BR";
}

function isEmptyElement(node: ChildNode): boolean {
  return node.nodeType === 1 && !(node.textContent ?? "").trim() && !(node as Element).querySelector("img, hr, br");
}

function significantChildren(root: ParentNode): ChildNode[] {
  return [...root.childNodes].filter((node) => {
    if (node.nodeType === 1 && (node as Element).getAttribute("data-te-caret") === "true") return false;
    return node.nodeType === 1 || node.nodeType === 3;
  });
}

function rewriteTextChunk(chunk: string, expected: string, actual: string): string {
  if (actual === expected) return chunk;
  const map = decodedIndexMap(chunk);
  let prefix = 0;
  while (prefix < expected.length && prefix < actual.length && expected[prefix] === actual[prefix]) prefix += 1;
  let suffix = 0;
  while (
    suffix < expected.length - prefix &&
    suffix < actual.length - prefix &&
    expected[expected.length - 1 - suffix] === actual[actual.length - 1 - suffix]
  ) {
    suffix += 1;
  }
  const start = map[prefix] ?? chunk.length;
  const end = map[expected.length - suffix] ?? chunk.length;
  return `${chunk.slice(0, start)}${escapeHtml(actual.slice(prefix, actual.length - suffix))}${chunk.slice(end)}`;
}

function decodedIndexMap(chunk: string): number[] {
  const map: number[] = [];
  let index = 0;
  while (index < chunk.length) {
    map.push(index);
    if (chunk[index] === "&") {
      const end = chunk.indexOf(";", index + 1);
      if (end !== -1 && /^&(#x?[0-9a-fA-F]+|[a-zA-Z][a-zA-Z0-9]+);$/.test(chunk.slice(index, end + 1))) {
        const decoded = decodeHtml(chunk.slice(index, end + 1));
        for (let offset = 1; offset < decoded.length; offset += 1) map.push(index);
        index = end + 1;
        continue;
      }
    }
    index += 1;
  }
  map.push(chunk.length);
  return map;
}

function decodeHtml(value: string): string {
  const textarea = document.createElement("textarea");
  textarea.innerHTML = value;
  return textarea.value;
}

function escapeHtml(value: string): string {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

function htmlBlockClosed(raw: string, close: string): boolean {
  if (close.startsWith("</")) return new RegExp(close.replace("/", "\\/"), "i").test(raw);
  return raw.includes(close);
}
