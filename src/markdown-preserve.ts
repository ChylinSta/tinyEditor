import { marked } from "marked";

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

export function preserveEditedBlock(original: string, edited: string): string {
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
  if (/<[a-zA-Z!/?]/.test(original)) {
    const restored = reapplyInlineHtml(original, next);
    if (isWellFormedInline(restored)) next = restored;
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

  const start = markdownIndexForVisible(original, prefix, true);
  const end = markdownIndexForVisible(original, originalVisible.length - suffix, false);
  if (start < 0 || end < start) return original;
  const next = `${original.slice(0, start)}${editedVisible.slice(prefix, editedVisible.length - suffix)}${original.slice(end)}`;
  if (isWellFormedInline(next)) return next;
  const remapped = remapInlineTags(original, originalVisible, editedVisible, prefix, suffix);
  return isWellFormedInline(remapped) ? remapped : editedVisible;
}

function remapInlineTags(
  original: string,
  originalVisible: string,
  editedVisible: string,
  prefix: number,
  suffix: number,
): string {
  const tags = inlineTagPositions(original);
  const delta = editedVisible.length - originalVisible.length;
  const mapped = tags.map((tag) => {
    let index = tag.index;
    if (tag.index <= prefix) index = tag.index;
    else if (tag.index >= originalVisible.length - suffix) index = tag.index + delta;
    else index = tag.closing ? editedVisible.length - suffix : prefix;
    return { ...tag, index };
  });
  const kept = dropEmptyTagPairs(mapped);
  let output = "";
  let cursor = 0;
  for (const tag of kept) {
    const index = Math.max(0, Math.min(editedVisible.length, tag.index));
    output += editedVisible.slice(cursor, index) + tag.raw;
    cursor = index;
  }
  return output + editedVisible.slice(cursor);
}

function inlineTagPositions(markdown: string): Array<{ raw: string; index: number; closing: boolean; name: string }> {
  const tags: Array<{ raw: string; index: number; closing: boolean; name: string }> = [];
  let visible = 0;
  let index = 0;
  while (index < markdown.length) {
    if (markdown.startsWith("<!--", index)) {
      const close = markdown.indexOf("-->", index + 4);
      index = close === -1 ? markdown.length : close + 3;
      continue;
    }
    if (markdown[index] === "<") {
      const close = markdown.indexOf(">", index);
      if (close === -1) break;
      const raw = markdown.slice(index, close + 1);
      const name = raw.match(/^<\/?([a-zA-Z][\w:-]*)/)?.[1]?.toLowerCase() ?? "";
      tags.push({ raw, index: visible, closing: raw.startsWith("</"), name });
      index = close + 1;
      continue;
    }
    visible += 1;
    index += 1;
  }
  return tags;
}

function dropEmptyTagPairs(
  tags: Array<{ raw: string; index: number; closing: boolean; name: string }>,
): Array<{ raw: string; index: number; closing: boolean; name: string }> {
  const drop = new Set<number>();
  for (let i = 0; i < tags.length; i += 1) {
    const open = tags[i];
    if (!open || open.closing) continue;
    const closeIndex = tags.findIndex((tag, offset) => offset > i && tag.closing && tag.name === open.name && tag.index === open.index);
    if (closeIndex !== -1) {
      drop.add(i);
      drop.add(closeIndex);
    }
  }
  return tags.filter((_, index) => !drop.has(index));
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
      const close = markdown.indexOf(">", index);
      if (close === -1) break;
      index = close + 1;
      continue;
    }
    visible += 1;
    index += 1;
  }
  if (skipLeadingTags) {
    while (index < markdown.length && markdown[index] === "<") {
      if (markdown.startsWith("<!--", index)) {
        const close = markdown.indexOf("-->", index + 4);
        index = close === -1 ? markdown.length : close + 3;
        continue;
      }
      const close = markdown.indexOf(">", index);
      if (close === -1) break;
      index = close + 1;
    }
  }
  return index;
}

function visibleText(block: string): string {
  return decodeCommentEntities(block)
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/<[^>]+>/g, "")
    .trim();
}

export function decodeCommentEntities(block: string): string {
  return block.replace(/&lt;!--([\s\S]*?)--&gt;/g, "<!--$1-->");
}

function isWellFormedInline(block: string): boolean {
  const tags = [...block.matchAll(/<\/?([a-zA-Z][\w:-]*)\b[^>]*>/g)];
  const stack: string[] = [];
  for (const match of tags) {
    const raw = match[0];
    const name = match[1]?.toLowerCase() ?? "";
    if (raw.startsWith("</")) {
      if (stack.pop() !== name) return false;
    } else if (!/\/>$/.test(raw) && name !== "br" && name !== "img") {
      stack.push(name);
    }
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
  const tokens = marked.lexer(source.replace(/\r\n/g, "\n"), { gfm: true });
  const blocks: string[] = [];
  let pending = "";

  const flushPending = () => {
    const block = pending.replace(/^\n+|\n+$/g, "");
    if (block) blocks.push(block);
    pending = "";
  };

  for (const token of tokens) {
    const raw = "raw" in token && typeof token.raw === "string" ? token.raw : "";
    if (token.type === "space") {
      if (pending && htmlBlockOpen(pending)) pending += raw;
      else flushPending();
      continue;
    }
    if (pending && htmlBlockOpen(pending)) {
      pending += raw;
      if (!htmlBlockOpen(pending)) flushPending();
      continue;
    }
    flushPending();
    if (token.type === "html" && htmlBlockOpen(raw)) {
      pending = raw;
      continue;
    }
    const block = raw.replace(/^\n+|\n+$/g, "");
    if (block) blocks.push(block);
  }
  flushPending();
  return blocks;
}

export function blockFingerprint(block: string): string {
  return decodeCommentEntities(block)
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/<[^>]+>/g, "")
    .replace(/^#{1,6}\s+/gm, "")
    .replace(/^\s*>\s?/gm, "")
    .replace(/^\s*([-*+]|\d+\.)\s+/gm, "")
    .replace(/[`*_~|]/g, "")
    .replace(/\s+/g, "");
}

function htmlBlockOpen(source: string): boolean {
  const openings = [...source.matchAll(/<([a-zA-Z][\w:-]*)\b[^>]*>/g)].filter((match) => !/\/>$/.test(match[0]));
  const closings = [...source.matchAll(/<\/([a-zA-Z][\w:-]*)\s*>/g)];
  return openings.length > closings.length;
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
