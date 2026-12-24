const EVENT_ATTR = /^on/i;

const SCRIPT_TYPE_ATTR = /\stype\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/i;
const SCRIPT_ORIG_TYPE_ATTR = /\sdata-tinyeditor-orig-type\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/i;

export function neutralizeHtmlForEditing(source: string): string {
  return source
    .replace(/<script\b([^>]*)>/gi, (_match, attrs: string) => {
      const typeMatch = attrs.match(SCRIPT_TYPE_ATTR);
      const originalType = typeMatch?.[1] ?? "";
      const cleaned = attrs.replace(SCRIPT_TYPE_ATTR, "");
      const stored = originalType ? ` data-tinyeditor-orig-type=${quoteAttr(unquoteAttr(originalType))}` : "";
      return `<script type="application/x-tinyeditor-inert"${cleaned}${stored} data-tinyeditor-script="1">`;
    })
    .replace(/<([a-zA-Z][\w:-]*)([^>]*?)>/g, (match, tag: string, attrs: string) => {
      if (!attrs || tag.toLowerCase() === "script") return match;
      const next = attrs.replace(/\s(on[a-zA-Z]+)\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, (_all, name: string, value: string) => {
        return ` data-tinyeditor-${name.toLowerCase()}=${value}`;
      }).replace(/\s(href|src)\s*=\s*(["'])\s*javascript:[\s\S]*?\2/gi, (_all, name: string, quote: string) => {
        return ` data-tinyeditor-${name.toLowerCase()}=${quote}javascript:${quote}`;
      });
      return `<${tag}${next}>`;
    });
}

export function restoreHtmlAfterEditing(source: string): string {
  return source
    .replace(/<script\b([^>]*)>/gi, (_match, attrs: string) => {
      const orig = attrs.match(SCRIPT_ORIG_TYPE_ATTR);
      let cleaned = attrs
        .replace(/\stype\s*=\s*("|')application\/x-tinyeditor-inert\1/i, "")
        .replace(/\sdata-tinyeditor-script(?:\s*=\s*("|')1\1)?/i, "")
        .replace(SCRIPT_ORIG_TYPE_ATTR, "");
      if (orig) cleaned = ` type=${quoteAttr(unquoteAttr(orig[1]))}${cleaned}`;
      return `<script${cleaned}>`;
    })
    .replace(/\sdata-tinyeditor-(on[a-zA-Z]+)\s*=/gi, " $1=")
    .replace(/\sdata-tinyeditor-(href|src)\s*=/gi, " $1=");
}

export function extractBodyInner(source: string): string | null {
  const open = source.match(/<body\b[^>]*>/i);
  if (!open || open.index === undefined) return null;
  const start = open.index + open[0].length;
  const end = source.toLowerCase().lastIndexOf("</body>");
  if (end < start) return null;
  return source.slice(start, end);
}

export function replaceBodyInnerPreserving(source: string, bodyInner: string): string {
  const open = source.match(/<body\b[^>]*>/i);
  if (!open || open.index === undefined) return source;
  const start = open.index + open[0].length;
  const end = source.toLowerCase().lastIndexOf("</body>");
  if (end < start) return source;
  return `${source.slice(0, start)}${bodyInner}${source.slice(end)}`;
}

export function htmlEditingView(source: string): string {
  return neutralizeHtmlForEditing(source);
}

export function preserveUnchangedBlocks(originalBody: string, editedBody: string): string {
  const original = splitTopLevel(originalBody);
  const edited = splitTopLevel(editedBody);
  if (!original.length || !edited.length) return editedBody;

  const used = new Set<number>();
  return edited
    .map((chunk, index) => {
      const normalized = normalizeMarkup(chunk);
      const exact = original.findIndex((item, itemIndex) => !used.has(itemIndex) && normalizeMarkup(item) === normalized);
      if (exact !== -1) {
        used.add(exact);
        return original[exact] ?? chunk;
      }
      const signature = blockSignature(chunk);
      const similar = original.findIndex((item, itemIndex) => !used.has(itemIndex) && blockSignature(item) === signature);
      if (similar !== -1) {
        used.add(similar);
        return original[similar] ?? chunk;
      }
      const sameSlot = original.length === edited.length ? original[index] : undefined;
      return sameSlot ? keepOuterWhitespace(sameSlot, chunk) : chunk;
    })
    .join("");
}

function splitTopLevel(html: string): string[] {
  const chunks: string[] = [];
  const pattern = /<!--[\s\S]*?-->|<\/?([a-zA-Z][\w:-]*)\b[^>]*>|[^<]+/g;
  let depth = 0;
  let start = 0;
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(html))) {
    const token = match[0];
    if (token.startsWith("<!--") || (!token.startsWith("</") && !token.startsWith("<"))) {
      if (depth === 0 && pattern.lastIndex === html.length) {
        chunks.push(html.slice(start));
        start = html.length;
      }
      continue;
    }
    const closing = token.startsWith("</");
    const selfClosing = /\/>$/.test(token) || /^<(area|base|br|col|embed|hr|img|input|link|meta|source|track|wbr)\b/i.test(token);
    if (closing) depth = Math.max(0, depth - 1);
    else if (!selfClosing) depth += 1;
    if (depth === 0) {
      chunks.push(html.slice(start, pattern.lastIndex));
      start = pattern.lastIndex;
    }
  }
  if (start < html.length) chunks.push(html.slice(start));
  return chunks.filter((chunk) => chunk.length > 0);
}

function normalizeMarkup(value: string): string {
  return decodeMarkup(value).replace(/\s+/g, " ").trim();
}

function blockSignature(value: string): string {
  const tags = [...value.matchAll(/<\/?([a-zA-Z][\w:-]*)\b/g)].map((match) => match[1]?.toLowerCase() ?? "");
  const text = decodeMarkup(value.replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ").trim();
  const attrs = [...value.matchAll(/\s([^\s=/>]+)(?:\s*=\s*("[^"]*"|'[^']*'|[^\s>]+))?/g)]
    .map((match) => `${match[1]?.toLowerCase()}=${decodeMarkup(unquoteAttr(match[2] ?? ""))}`)
    .sort()
    .join("&");
  return `${tags.join("/")}|${attrs}|${text}`;
}

function keepOuterWhitespace(original: string, edited: string): string {
  const lead = original.match(/^\s*/)?.[0] ?? "";
  const tail = original.match(/\s*$/)?.[0] ?? "";
  return `${lead}${edited.trim()}${tail}`;
}

function decodeMarkup(value: string): string {
  return value
    .replaceAll("&nbsp;", " ")
    .replaceAll("&lt;", "<")
    .replaceAll("&gt;", ">")
    .replaceAll("&quot;", '"')
    .replaceAll("&#39;", "'")
    .replaceAll("&amp;", "&");
}

export function eventAttributeName(name: string): boolean {
  return EVENT_ATTR.test(name);
}

function unquoteAttr(value: string): string {
  if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
    return value.slice(1, -1);
  }
  return value;
}

function quoteAttr(value: string): string {
  return `"${value.replaceAll("&", "&amp;").replaceAll('"', "&quot;")}"`;
}
