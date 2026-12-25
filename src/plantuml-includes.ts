export function findRemoteIncludes(source: string): string[] {
  const found: string[] = [];
  const pattern = /!include(?:url|sub)?\s+(?:<)?(https?:\/\/[^\s>]+)/gi;
  for (const match of source.matchAll(pattern)) {
    if (match[1]) found.push(match[1]);
  }
  return found;
}

export function stdlibLibraryName(includePath: string): string | null {
  const match = includePath.match(/^<?([A-Za-z0-9_.-]+)\//);
  if (includePath.startsWith("<") || /^[A-Za-z0-9_.-]+\//.test(includePath)) {
    return match?.[1]?.toLowerCase() ?? null;
  }
  return null;
}

export function resolveLocalInclude(docPath: string | null, fromId: string | null, requestPath: string): string {
  if (/^https?:\/\//i.test(requestPath)) {
    throw new Error(`无法离线加载远程 include：${requestPath}`);
  }
  if (!docPath && !fromId) {
    throw new Error(`无法解析本地 include：${requestPath}。请先保存文档。`);
  }
  const base = fromId ? fromId.replace(/[\\/][^\\/]*$/, "") : docPath!.replace(/[\\/][^\\/]*$/, "");
  const joined = `${base}/${requestPath}`.replace(/\\/g, "/");
  const parts: string[] = [];
  for (const part of joined.split("/")) {
    if (!part || part === ".") continue;
    if (part === "..") parts.pop();
    else parts.push(part);
  }
  return `/${parts.join("/")}`;
}
