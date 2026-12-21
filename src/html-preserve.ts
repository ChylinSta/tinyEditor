const EVENT_ATTR = /^on/i;

export function neutralizeHtmlForEditing(source: string): string {
  return source
    .replace(/<script\b([^>]*)>/gi, (_match, attrs: string) => {
      const cleaned = attrs.replace(/\stype\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/i, "");
      return `<script type="application/x-tinyeditor-inert"${cleaned} data-tinyeditor-script="1">`;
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
      const cleaned = attrs
        .replace(/\stype\s*=\s*("|')application\/x-tinyeditor-inert\1/i, "")
        .replace(/\sdata-tinyeditor-script\s*=\s*("|')1\1/i, "");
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
