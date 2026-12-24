export interface MarkdownSidecar {
  frontMatter: string;
  definitions: string[];
  body: string;
}

export function extractMarkdownSidecar(source: string): MarkdownSidecar {
  const normalized = source.replace(/\r\n/g, "\n");
  const front = readFrontMatter(normalized);
  const rest = normalized.slice(front.length);
  const definitions: string[] = [];
  const bodyLines: string[] = [];
  let fence = "";

  for (const line of rest.split("\n")) {
    const fenceMatch = line.match(/^(`{3,}|~{3,})/);
    if (fence) {
      bodyLines.push(line);
      if (fenceMatch && line.startsWith(fence)) fence = "";
      continue;
    }
    if (fenceMatch) {
      fence = fenceMatch[1] ?? "```";
      bodyLines.push(line);
      continue;
    }
    if (/^\[[^\]]+\]:\s+\S/.test(line)) {
      definitions.push(line);
      continue;
    }
    bodyLines.push(line);
  }

  return {
    frontMatter: front,
    definitions,
    body: bodyLines.join("\n").replace(/^\n+/, ""),
  };
}

export function attachMarkdownSidecar(body: string, sidecar: MarkdownSidecar | undefined): string {
  if (!sidecar) return body;
  const restored = restoreReferenceSyntax(body, sidecar.definitions);
  const missing = sidecar.definitions.filter((definition) => !restored.includes(definition));
  const withDefinitions = missing.length ? `${restored.replace(/\n*$/, "\n")}\n${missing.join("\n")}\n` : restored;
  if (!sidecar.frontMatter) return withDefinitions;
  const bodyText = sidecar.frontMatter.endsWith("\n\n")
    ? withDefinitions.replace(/^\n+/, "")
    : withDefinitions.replace(/^\n+/, "");
  return `${sidecar.frontMatter}${bodyText}`;
}

function restoreReferenceSyntax(body: string, definitions: string[]): string {
  let next = body;
  for (const definition of definitions) {
    const label = definition.match(/^\[([^\]]+)\]:/)?.[1];
    if (!label) continue;
    const escaped = label.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    next = next.replace(new RegExp(`\\\\?\\[${escaped}\\\\?\\]`, "g"), `[${label}]`);
  }
  return next;
}

function readFrontMatter(source: string): string {
  if (!source.startsWith("---\n")) return "";
  const close = source.indexOf("\n---", 4);
  if (close === -1) return "";
  const block = source.slice(0, close + 4);
  if (!/^[A-Za-z0-9_-]+:\s/m.test(block)) return "";
  const after = source.slice(close + 4);
  if (after.startsWith("\n\n")) return `${block}\n\n`;
  return after.startsWith("\n") ? `${block}\n` : block;
}
