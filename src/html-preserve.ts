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
