export function preserveMarkdown(original: string, edited: string): string {
  const originalBlocks = splitMarkdownBlocks(original);
  const editedBlocks = splitMarkdownBlocks(edited);
  if (!originalBlocks.length || !editedBlocks.length) return edited;

  const used = new Set<number>();
  const restored = editedBlocks.map((block, index) => {
    const sameSlot = originalBlocks[index];
    if (sameSlot && !used.has(index) && originalBlocks.length === editedBlocks.length && canRestoreOriginal(sameSlot, block)) {
      used.add(index);
      return sameSlot;
    }
    const match = originalBlocks.findIndex((item, itemIndex) => !used.has(itemIndex) && canRestoreOriginal(item, block));
    if (match !== -1) {
      used.add(match);
      return originalBlocks[match] ?? block;
    }
    const baseline = sameSlot && originalBlocks.length === editedBlocks.length ? sameSlot : undefined;
    return baseline ? reapplyInlineHtml(baseline, block) : block;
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

function reapplyInlineHtml(baseline: string, edited: string): string {
  if (!/<[a-zA-Z][^>]*>/.test(baseline) || /<[a-zA-Z][^>]*>/.test(edited)) return edited;
  const tokens = tokenizeInlineHtml(baseline);
  if (!tokens.some((token) => token.type === "html")) return edited;

  let cursor = 0;
  let output = "";
  for (let index = 0; index < tokens.length; index += 1) {
    const token = tokens[index];
    if (!token) return edited;
    if (token.type === "text") {
      if (!edited.startsWith(token.value, cursor)) return edited;
      output += token.value;
      cursor += token.value.length;
      continue;
    }
    const nextText = tokens.slice(index + 1).find((item) => item.type === "text")?.value;
    const end = nextText ? edited.indexOf(nextText, cursor) : edited.length;
    if (end < cursor) return edited;
    output += `${token.open}${edited.slice(cursor, end)}${token.close}`;
    cursor = end;
  }
  return cursor === edited.length ? output : edited;
}

function tokenizeInlineHtml(block: string): Array<{ type: "text"; value: string } | { type: "html"; open: string; close: string }> {
  const tokens: Array<{ type: "text"; value: string } | { type: "html"; open: string; close: string }> = [];
  const pattern = /<([a-zA-Z][\w:-]*)(\s[^>]*)?>[\s\S]*?<\/\1>/g;
  let last = 0;
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(block))) {
    if (match.index > last) tokens.push({ type: "text", value: block.slice(last, match.index) });
    const open = match[0].slice(0, match[0].indexOf(">") + 1);
    const close = `</${match[1]}>`;
    tokens.push({ type: "html", open, close });
    last = match.index + match[0].length;
  }
  if (last < block.length) tokens.push({ type: "text", value: block.slice(last) });
  return tokens;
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
  if (kind === "list") {
    return block.replace(/^(\s*)[-*+](\s+)/gm, "$1-$2").replace(/[ \t]+$/gm, "").trim();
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
