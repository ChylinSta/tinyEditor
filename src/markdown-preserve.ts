import { marked } from "marked";
import { readRawHtmlBlock } from "./raw-html-block";

export function preserveMarkdown(original: string, edited: string, loaded = edited): string {
  const originalBlocks = splitMarkdownBlocks(original);
  const editedBlocks = splitMarkdownBlocks(edited);
  const loadedBlocks = splitMarkdownBlocks(loaded);
  if (!originalBlocks.length || !editedBlocks.length) return edited;

  const restored = editedBlocks.map((block, index) => {
    const loadedSlot = loadedBlocks[index];
    const originalSlot = originalBlocks[index];
    if (loadedSlot && originalSlot && editedBlocks.length === originalBlocks.length && sameSerializedBlock(block, loadedSlot)) {
      return originalSlot;
    }
    return originalSlot && editedBlocks.length === originalBlocks.length ? preserveEditedBlock(originalSlot, block) : decodeCommentEntities(block);
  });

  const trailing = original.endsWith("\n") || edited.endsWith("\n") ? "\n" : "";
  return `${restored.join("\n\n")}${trailing}`;
}

export function sameSerializedBlock(left: string, right: string): boolean {
  return normalizeSerializerNoise(left) === normalizeSerializerNoise(right);
}

export function preserveEditedBlock(original: string, edited: string, restoreHtml = true): string {
  let next = decodeCommentEntities(edited);
  if (blockKind(original) === "list" && blockKind(next) === "list" && listKind(original) === listKind(next)) {
    next = restoreListMarkers(original, next);
  }
  if (blockKind(original) === "table" && blockKind(next) === "table") {
    next = restoreTableLayout(original, next);
  }
  if (/<br\s*\/?>/i.test(original) && !/<br\s*\/?>/i.test(next)) {
    next = next.replace(/ {2}\n/g, "<br>");
  }
  if (commentSignature(original) !== commentSignature(next)) {
    return next;
  }
  if (restoreHtml && /<[a-zA-Z!/?]/.test(original) && !/<[a-zA-Z!/?]/.test(next)) {
    const restored = reapplyInlineHtml(original, next);
    if (
      isWellFormedInline(restored) &&
      visibleText(restored) === visibleText(next) &&
      !/\*\*|__|~~|\[[^\]]+\]\(/.test(restored)
    ) {
      next = restored;
    }
  }
  return next;
}

function commentSignature(block: string): string {
  return [...block.matchAll(/<!--([\s\S]*?)-->/g)].map((match) => match[1] ?? "").join("|");
}

function listKind(block: string): "ordered" | "bullet" | "mixed" {
  const markers = [...block.matchAll(/^\s*([-*+]|\d+\.)\s+/gm)].map((match) => match[1] ?? "");
  const ordered = markers.some((marker) => /^\d+\.$/.test(marker));
  const bullet = markers.some((marker) => /^[-*+]$/.test(marker));
  if (ordered && bullet) return "mixed";
  return ordered ? "ordered" : "bullet";
}

function restoreListMarkers(original: string, edited: string): string {
  const originalMarkers = [...original.matchAll(/^(\s*)([-*+]|\d+\.)(\s+)/gm)].map((match) => match[2] ?? "-");
  let index = 0;
  return edited.replace(/^(\s*)([-*+]|\d+\.)(\s+)/gm, (_all, indent: string, marker: string, space: string) => {
    const originalMarker = originalMarkers[index] ?? originalMarkers[originalMarkers.length - 1] ?? marker;
    index += 1;
    const nextMarker = /^\d+\.$/.test(marker) || /^\d+\.$/.test(originalMarker) ? marker : originalMarker;
    return `${indent}${nextMarker}${space}`;
  });
}

function reapplyInlineHtml(original: string, edited: string): string {
  const originalVisible = visibleText(original);
  const editedVisible = visibleText(edited);
  if (originalVisible === editedVisible) return original;
  return applyVisibleEdit(original, originalVisible, editedVisible);
}

function applyVisibleEdit(original: string, originalVisible: string, editedVisible: string): string {
  let prefix = 0;
  while (
    prefix < originalVisible.length &&
    prefix < editedVisible.length &&
    originalVisible[prefix] === editedVisible[prefix]
  ) {
    prefix += 1;
  }
  let suffix = 0;
  while (
    suffix < originalVisible.length - prefix &&
    suffix < editedVisible.length - prefix &&
    originalVisible[originalVisible.length - 1 - suffix] === editedVisible[editedVisible.length - 1 - suffix]
  ) {
    suffix += 1;
  }

  let start = markdownIndexForVisible(original, prefix, true);
  const end = markdownIndexForVisible(original, originalVisible.length - suffix, false);
  if (start > end) start = markdownIndexForVisible(original, prefix, false);
  if (start < 0 || end < start) return editedVisible;
  if (crossesTagBoundary(original, start, end)) {
    const preserved = preserveCrossTagEdit(original, originalVisible, editedVisible, prefix, suffix);
    return preserved ?? editedVisible;
  }
  const next = `${original.slice(0, start)}${editedVisible.slice(prefix, editedVisible.length - suffix)}${original.slice(end)}`;
  if (!isWellFormedInline(next) || visibleText(next) !== editedVisible) return editedVisible;
  return next;
}

function preserveCrossTagEdit(
  original: string,
  originalVisible: string,
  editedVisible: string,
  prefix: number,
  suffix: number,
): string | null {
  const pair = singleTagPair(original);
  if (!pair) return null;
  const editTo = originalVisible.length - suffix;
  if (editTo <= pair.open || prefix >= pair.close) return null;
  if (prefix < pair.open) return null;
  const replacement = editedVisible.slice(prefix, editedVisible.length - suffix);
  const outsideAfter = Math.max(0, editTo - pair.close);
  if (replacement.length < outsideAfter) return null;
  const inside = replacement.slice(0, replacement.length - outsideAfter);
  if (!inside) return null;
  const after = `${replacement.slice(inside.length)}${originalVisible.slice(editTo)}`;
  const before = editedVisible.slice(0, pair.open);
  const next = `${before}${pair.openRaw}${inside}${pair.closeRaw}${after}`;
  if (!isWellFormedInline(next) || visibleText(next) !== editedVisible) return null;
  return next;
}

function singleTagPair(markdown: string): { open: number; close: number; openRaw: string; closeRaw: string } | null {
  const tags: Array<{ raw: string; index: number; closing: boolean; name: string }> = [];
  let visible = 0;
  let index = 0;
  while (index < markdown.length) {
    if (markdown[index] === "<") {
      const close = skipMarkup(markdown, index);
      if (close <= index) break;
      const raw = markdown.slice(index, close);
      const name = raw.match(/^<\/?([a-zA-Z][\w:-]*)/)?.[1]?.toLowerCase() ?? "";
      tags.push({ raw, index: visible, closing: raw.startsWith("</"), name });
      index = close;
      continue;
    }
    visible += 1;
    index += 1;
  }
  if (tags.length !== 2 || tags[0]?.closing || !tags[1]?.closing || tags[0].name !== tags[1].name) return null;
  return { open: tags[0].index, close: tags[1].index, openRaw: tags[0].raw, closeRaw: tags[1].raw };
}

function crossesTagBoundary(markdown: string, start: number, end: number): boolean {
  const slice = markdown.slice(start, end);
  return /<\/?[a-zA-Z][\w:-]*\b/.test(slice);
}

function markdownIndexForVisible(markdown: string, visibleIndex: number, skipLeadingTags: boolean): number {
  let visible = 0;
  let index = 0;
  while (index < markdown.length && visible < visibleIndex) {
    if (markdown.startsWith("<!--", index)) {
      const close = markdown.indexOf("-->", index + 4);
      index = close === -1 ? markdown.length : close + 3;
      continue;
    }
    if (markdown[index] === "<") {
      index = skipMarkup(markdown, index);
      continue;
    }
    visible += 1;
    index += 1;
  }
  if (skipLeadingTags) {
    while (index < markdown.length && markdown[index] === "<" && markdown[index + 1] !== "/") {
      index = skipMarkup(markdown, index);
    }
  }
  return index;
}

function skipMarkup(markdown: string, index: number): number {
  if (markdown.startsWith("<!--", index)) {
    const close = markdown.indexOf("-->", index + 4);
    return close === -1 ? markdown.length : close + 3;
  }
  if (markdown[index] !== "<") return index;
  let quote = "";
  let cursor = index + 1;
  while (cursor < markdown.length) {
    const char = markdown[cursor] ?? "";
    if (quote) {
      if (char === quote) quote = "";
    } else if (char === '"' || char === "'") quote = char;
    else if (char === ">") return cursor + 1;
    cursor += 1;
  }
  return markdown.length;
}

function visibleText(block: string): string {
  return stripMarkup(decodeCommentEntities(block)).trim();
}

function stripMarkup(block: string): string {
  let text = "";
  let index = 0;
  while (index < block.length) {
    if (block[index] === "<") {
      index = skipMarkup(block, index);
      continue;
    }
    text += block[index];
    index += 1;
  }
  return text;
}

export function decodeCommentEntities(block: string): string {
  return block.replace(/&lt;!--([\s\S]*?)--&gt;/g, "<!--$1-->");
}

function isWellFormedInline(block: string): boolean {
  const stack: string[] = [];
  let index = 0;
  while (index < block.length) {
    if (block[index] !== "<") {
      index += 1;
      continue;
    }
    const end = skipMarkup(block, index);
    const raw = block.slice(index, end);
    const name = raw.match(/^<\/?([a-zA-Z][\w:-]*)/)?.[1]?.toLowerCase() ?? "";
    if (raw.startsWith("</")) {
      if (stack.pop() !== name) return false;
    } else if (name && !/\/>$/.test(raw) && name !== "br" && name !== "img") {
      stack.push(name);
    }
    index = end > index ? end : index + 1;
  }
  return stack.length === 0;
}

function normalizeSerializerNoise(block: string): string {
  const kind = blockKind(block);
  if (kind === "table") {
    return block
      .split("\n")
      .map((line) =>
        line
          .split("|")
          .map((cell) => cell.trim())
          .join("|"),
      )
      .join("\n")
      .trim();
  }
  if (kind === "fence") return block.replace(/\s+$/, "");
  return decodeCommentEntities(block).replace(/[ \t]+$/gm, "").trim();
}

export function splitMarkdownBlocks(source: string): string[] {
  const normalized = source.replace(/\r\n/g, "\n");
  const blocks: string[] = [];
  let rest = normalized;
  let fence = "";
  while (rest.length) {
    const line = rest.split("\n", 1)[0] ?? "";
    const fenceMatch = line.match(/^(`{3,}|~{3,})/);
    if (!fence && fenceMatch) fence = fenceMatch[1] ?? "```";
    else if (fence && line.startsWith(fence)) fence = "";
    const allowType7 = blocks.length === 0 || normalized.slice(0, normalized.length - rest.length).endsWith("\n\n");
    const html = fence ? null : readRawHtmlBlock(rest, allowType7);
    if (html) {
      blocks.push(html.replace(/^\n+|\n+$/g, ""));
      rest = rest.slice(html.length).replace(/^\n+/, "");
      continue;
    }
    const nextBreak = fence ? -1 : rest.slice(1).search(/\n {0,3}<(?:!--|\?|!|\/?[A-Za-z])/);
    const chunk = nextBreak === -1 ? rest : rest.slice(0, nextBreak + 2);
    blocks.push(...splitMarkedBlocks(chunk));
    rest = nextBreak === -1 ? "" : rest.slice(nextBreak + 2);
  }
  return blocks.filter(Boolean);
}

function splitMarkedBlocks(source: string): string[] {
  const tokens = marked.lexer(source.replace(/\r\n/g, "\n"), { gfm: true });
  const blocks: string[] = [];
  for (const token of tokens) {
    if (token.type === "space" || token.type === "def") continue;
    const raw = "raw" in token && typeof token.raw === "string" ? token.raw : "";
    const block = raw.replace(/^\n+|\n+$/g, "");
    if (block) blocks.push(block);
  }
  return blocks;
}

export function blockFingerprint(block: string): string {
  return stripMarkup(decodeCommentEntities(block))
    .replace(/^#{1,6}\s+/gm, "")
    .replace(/^\s*>\s?/gm, "")
    .replace(/^\s*([-*+]|\d+\.)\s+/gm, "")
    .replace(/[`*_~|]/g, "")
    .replace(/\s+/g, "");
}

function restoreTableLayout(original: string, edited: string): string {
  const originalLines = original.replace(/\n+$/, "").split("\n");
  const editedLines = edited.replace(/\n+$/, "").split("\n");
  if (originalLines.length !== editedLines.length) return edited;
  const restored = originalLines.map((line, index) => restoreTableRow(line, editedLines[index] ?? line));
  return restored.join("\n");
}

function restoreTableRow(original: string, edited: string): string {
  if (!original.includes("|") || !edited.includes("|")) return edited;
  if (isTableSeparator(original) && isTableSeparator(edited)) return original;
  const originalCells = splitTableCells(original);
  const editedCells = splitTableCells(edited);
  if (originalCells.length !== editedCells.length) return edited;
  let cellIndex = 0;
  return original.replace(/\|([^|]*)/g, (all, cell: string) => {
    if (cellIndex >= originalCells.length) return all;
    const next = editedCells[cellIndex] ?? cell;
    cellIndex += 1;
    const leading = cell.match(/^\s*/)?.[0] ?? "";
    const trailing = cell.match(/\s*$/)?.[0] ?? "";
    return `|${leading}${next.trim()}${trailing}`;
  });
}

function splitTableCells(line: string): string[] {
  const trimmed = line.trim().replace(/^\|/, "").replace(/\|$/, "");
  return trimmed.split("|");
}

function isTableSeparator(line: string): boolean {
  return /^\s*\|?[\s:|-]+\|?\s*$/.test(line) && /---/.test(line);
}

export function blockKind(block: string): string {
  const first = block.trimStart();
  if (/^(`{3,}|~{3,})/.test(first)) return "fence";
  if (/^\|/.test(first) || /\n\|/.test(block)) return "table";
  if (/^#{1,6}\s/.test(first)) return "heading";
  if (/^>/.test(first)) return "quote";
  if (/^(\s*[-*+]|\s*\d+\.)\s/.test(first)) return "list";
  return "para";
}
