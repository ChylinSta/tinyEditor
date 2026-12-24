export function preserveMarkdown(original: string, edited: string): string {
  const originalBlocks = splitMarkdownBlocks(original);
  const editedBlocks = splitMarkdownBlocks(edited);
  if (!originalBlocks.length || !editedBlocks.length) return edited;

  const used = new Set<number>();
  const restored = editedBlocks.map((block, index) => {
    const signature = markdownSignature(block);
    const exact = originalBlocks.findIndex((item, itemIndex) => !used.has(itemIndex) && markdownSignature(item) === signature);
    if (exact !== -1) {
      used.add(exact);
      return originalBlocks[exact] ?? block;
    }
    const sameSlot = originalBlocks.length === editedBlocks.length ? originalBlocks[index] : undefined;
    if (sameSlot && markdownSignature(sameSlot) === signature) {
      used.add(index);
      return sameSlot;
    }
    return block;
  });

  const trailing = original.endsWith("\n") || edited.endsWith("\n") ? "\n" : "";
  return `${restored.join("\n\n")}${trailing}`;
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

function markdownSignature(block: string): string {
  const text = block
    .replace(/<[^>]+>/g, "")
    .replace(/\|/g, " ")
    .replace(/:?-{3,}:?/g, " ")
    .replace(/[#>*_`~\-]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
  return `${blockKind(block)}|${text}`;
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
