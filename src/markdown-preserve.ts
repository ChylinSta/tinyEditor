export function hideMarkdownComments(source: string): string {
  return source.replace(/<!--[\s\S]*?-->/g, "");
}

export function preserveMarkdown(original: string, edited: string, loaded = edited): string {
  const originalBlocks = splitMarkdownBlocks(original);
  const editedBlocks = splitMarkdownBlocks(edited);
  const loadedBlocks = splitMarkdownBlocks(loaded);
  if (!originalBlocks.length || !editedBlocks.length) return edited;

  const used = new Set<number>();
  const restored = editedBlocks.map((block, index) => {
    const loadedSlot = loadedBlocks[index];
    const originalSlot = originalBlocks[index];
    if (
      loadedSlot &&
      originalSlot &&
      loadedBlocks.length === originalBlocks.length &&
      editedBlocks.length === originalBlocks.length &&
      sameSerializedBlock(block, loadedSlot)
    ) {
      used.add(index);
      return originalSlot;
    }

    const loadedMatch = loadedBlocks.findIndex(
      (item, itemIndex) => !used.has(itemIndex) && sameSerializedBlock(block, item) && originalBlocks[itemIndex],
    );
    if (loadedMatch !== -1) {
      used.add(loadedMatch);
      return originalBlocks[loadedMatch] ?? block;
    }

    const baseline = originalSlot && originalBlocks.length === editedBlocks.length ? originalSlot : originalBlocks[index];
    return baseline ? preserveEditedBlock(baseline, block) : block;
  });

  const trailing = original.endsWith("\n") || edited.endsWith("\n") ? "\n" : "";
  return `${restored.join("\n\n")}${trailing}`;
}

function sameSerializedBlock(left: string, right: string): boolean {
  return normalizeSerializerNoise(left) === normalizeSerializerNoise(right);
}

function preserveEditedBlock(original: string, edited: string): string {
  let next = edited;
  if (blockKind(original) === "list" && blockKind(edited) === "list") {
    next = restoreListMarkers(original, next);
  }
  if (/<br\s*\/?>/i.test(original)) {
    next = restoreBreakTags(original, next);
  }
  if (/<[a-zA-Z!/?]/.test(original)) {
    next = reapplyInlineHtml(original, next);
  }
  return next;
}

function restoreListMarkers(original: string, edited: string): string {
  const originalMarkers = [...original.matchAll(/^(\s*)([-*+]|\d+\.)(\s+)/gm)].map((match) => match[2] ?? "-");
  let index = 0;
  return edited.replace(/^(\s*)([-*+]|\d+\.)(\s+)/gm, (_all, indent: string, _marker: string, space: string) => {
    const marker = originalMarkers[index] ?? originalMarkers[originalMarkers.length - 1] ?? "-";
    index += 1;
    return `${indent}${marker}${space}`;
  });
}

function restoreBreakTags(original: string, edited: string): string {
  if (!/<br\s*\/?>/i.test(original)) return edited;
  return edited.replace(/ {2}\n/g, "<br>");
}

function reapplyInlineHtml(original: string, edited: string): string {
  if (/<[a-zA-Z!/?]/.test(edited) && !/&lt;/.test(edited)) return edited;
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
  return `${original.slice(0, start)}${editedVisible.slice(prefix, editedVisible.length - suffix)}${original.slice(end)}`;
}

function markdownIndexForVisible(markdown: string, visibleIndex: number, skipLeadingTags: boolean): number {
  let visible = 0;
  let index = 0;
  while (index < markdown.length && visible < visibleIndex) {
    if (markdown[index] === "<") {
      const close = markdown.indexOf(">", index);
      if (close === -1) break;
      index = close + 1;
      continue;
    }
    if (markdown[index] === "&") {
      const semi = markdown.indexOf(";", index);
      if (semi !== -1 && semi - index < 10) {
        visible += 1;
        index = semi + 1;
        continue;
      }
    }
    visible += 1;
    index += 1;
  }
  if (skipLeadingTags) {
    while (markdown[index] === "<") {
      const close = markdown.indexOf(">", index);
      if (close === -1) break;
      index = close + 1;
    }
  }
  return index;
}

function visibleText(block: string): string {
  return block
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/<[^>]+>/g, "")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&")
    .replace(/[*_`~]/g, "")
    .replace(/\s+/g, " ")
    .trim();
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
  return block.replace(/[ \t]+$/gm, "").trim();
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
