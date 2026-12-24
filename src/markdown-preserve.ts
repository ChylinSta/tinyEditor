export function preserveMarkdown(original: string, edited: string, loaded = edited): string {
  const originalBlocks = splitMarkdownBlocks(original);
  const editedBlocks = splitMarkdownBlocks(edited);
  const loadedBlocks = splitMarkdownBlocks(loaded);
  if (!originalBlocks.length || !editedBlocks.length) return edited;

  const restored =
    editedBlocks.length === originalBlocks.length
      ? editedBlocks.map((block, index) => {
          const loadedSlot = loadedBlocks[index] ?? block;
          const originalSlot = originalBlocks[index] ?? block;
          if (sameSerializedBlock(block, loadedSlot)) return originalSlot;
          return preserveEditedBlock(originalSlot, block);
        })
      : restoreWithCommentBlocks(originalBlocks, editedBlocks, loadedBlocks);

  const trailing = original.endsWith("\n") || edited.endsWith("\n") ? "\n" : "";
  return `${restored.join("\n\n")}${trailing}`;
}

function restoreWithCommentBlocks(originalBlocks: string[], editedBlocks: string[], loadedBlocks: string[]): string[] {
  const restored: string[] = [];
  let editedIndex = 0;
  for (const original of originalBlocks) {
    if (isCommentOnly(original)) {
      restored.push(original);
      continue;
    }
    const edited = editedBlocks[editedIndex];
    const loaded = loadedBlocks[editedIndex] ?? edited;
    editedIndex += 1;
    if (!edited) {
      restored.push(original);
      continue;
    }
    restored.push(sameSerializedBlock(edited, loaded ?? edited) ? original : preserveEditedBlock(original, edited));
  }
  while (editedIndex < editedBlocks.length) {
    restored.push(editedBlocks[editedIndex] ?? "");
    editedIndex += 1;
  }
  return restored.filter(Boolean);
}

function isCommentOnly(block: string): boolean {
  return /^<!--[\s\S]*-->$/.test(block.trim());
}

function sameSerializedBlock(left: string, right: string): boolean {
  return normalizeSerializerNoise(left) === normalizeSerializerNoise(right);
}

function preserveEditedBlock(original: string, edited: string): string {
  let next = decodeCommentEntities(edited);
  if (blockKind(original) === "list" && blockKind(next) === "list" && listKind(original) === listKind(next)) {
    next = restoreListMarkers(original, next);
  }
  if (/<br\s*\/?>/i.test(original) && !/<br\s*\/?>/i.test(next)) {
    next = next.replace(/ {2}\n/g, "<br>");
  }
  if (/<[a-zA-Z!/?]/.test(original)) {
    const restored = reapplyInlineHtml(original, next);
    if (isWellFormedInline(restored)) next = restored;
  }
  return next;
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
  return isWellFormedInline(next) ? next : editedVisible;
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

function decodeCommentEntities(block: string): string {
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
  const lines = source.replace(/\r\n/g, "\n").split("\n");
  const blocks: string[] = [];
  let current: string[] = [];
  let fence = "";

  const flush = () => {
    const block = current.join("\n").replace(/^\n+|\n+$/g, "");
    if (block) blocks.push(block);
    current = [];
  };

  for (const line of lines) {
    const fenceMatch = line.match(/^(`{3,}|~{3,})/);
    if (fence) {
      current.push(line);
      if (fenceMatch && line.startsWith(fence)) fence = "";
      continue;
    }
    if (fenceMatch) {
      flush();
      fence = fenceMatch[1] ?? "```";
      current.push(line);
      continue;
    }
    if (!line.trim()) {
      flush();
      continue;
    }
    current.push(line);
  }
  flush();
  return blocks;
}

function blockKind(block: string): string {
  const first = block.trimStart();
  if (/^(`{3,}|~{3,})/.test(first)) return "fence";
  if (/^\|/.test(first) || /\n\|/.test(block)) return "table";
  if (/^#{1,6}\s/.test(first)) return "heading";
  if (/^>/.test(first)) return "quote";
  if (/^(\s*[-*+]|\s*\d+\.)\s/.test(first)) return "list";
  return "para";
}
