export function preserveMarkdown(original: string, edited: string): string {
  const originalBlocks = splitMarkdownBlocks(original);
  const editedBlocks = splitMarkdownBlocks(edited);
  if (!originalBlocks.length || !editedBlocks.length) return edited;

  const used = new Set<number>();
  const restored = editedBlocks.map((block, index) => {
    const sameSlot = originalBlocks[index];
    if (sameSlot && !used.has(index) && canRestoreOriginal(sameSlot, block) && originalBlocks.length === editedBlocks.length) {
      used.add(index);
      return sameSlot;
    }
    const match = originalBlocks.findIndex((item, itemIndex) => !used.has(itemIndex) && canRestoreOriginal(item, block));
    if (match !== -1) {
      used.add(match);
      return originalBlocks[match] ?? block;
    }
    return block;
  });

  const trailing = original.endsWith("\n") || edited.endsWith("\n") ? "\n" : "";
  return `${restored.join("\n\n")}${trailing}`;
}

function canRestoreOriginal(original: string, edited: string): boolean {
  const normalizedOriginal = normalizeSerializerNoise(original);
  const normalizedEdited = normalizeSerializerNoise(edited);
  if (normalizedOriginal === normalizedEdited) return true;
  if (!/<[a-zA-Z][^>]*>/.test(original)) return false;
  return normalizeSerializerNoise(stripTags(original)) === normalizedEdited;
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

function stripTags(block: string): string {
  return block.replace(/<[^>]+>/g, "");
}

function splitMarkdownBlocks(source: string): string[] {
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
