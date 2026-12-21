const cache = new Map<string, string>();
let mermaidReady: Promise<typeof import("mermaid")> | null = null;

export async function renderMermaid(code: string): Promise<string> {
  const key = `mermaid:${code}`;
  const hit = cache.get(key);
  if (hit) return hit;
  mermaidReady ??= import("mermaid");
  const mermaid = (await mermaidReady).default;
  mermaid.initialize({ startOnLoad: false, securityLevel: "strict", theme: "neutral" });
  const id = `mmd-${Math.random().toString(36).slice(2)}`;
  const { svg } = await mermaid.render(id, code);
  cache.set(key, svg);
  return svg;
}

export async function renderPlantuml(code: string, server: string): Promise<string> {
  const key = `puml:${server}:${code}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const encoded = encodePlantuml(code);
  const response = await fetch(`${server.replace(/\/$/, "")}/svg/${encoded}`);
  if (!response.ok) throw new Error("PlantUML 渲染失败");
  const svg = await response.text();
  cache.set(key, svg);
  return svg;
}

export function encodePlantuml(text: string): string {
  const data = new TextEncoder().encode(text);
  let binary = "";
  data.forEach((byte) => {
    binary += String.fromCharCode(byte);
  });
  return encode64(binary);
}

function encode64(data: string): string {
  let result = "";
  for (let i = 0; i < data.length; i += 3) {
    if (i + 2 === data.length) result += append3bytes(data.charCodeAt(i), data.charCodeAt(i + 1), 0);
    else if (i + 1 === data.length) result += append3bytes(data.charCodeAt(i), 0, 0);
    else result += append3bytes(data.charCodeAt(i), data.charCodeAt(i + 1), data.charCodeAt(i + 2));
  }
  return result;
}

function append3bytes(b1: number, b2: number, b3: number): string {
  const c1 = b1 >> 2;
  const c2 = ((b1 & 0x3) << 4) | (b2 >> 4);
  const c3 = ((b2 & 0xf) << 2) | (b3 >> 6);
  const c4 = b3 & 0x3f;
  return encode6bit(c1) + encode6bit(c2) + encode6bit(c3) + encode6bit(c4);
}

function encode6bit(b: number): string {
  if (b < 10) return String.fromCharCode(48 + b);
  b -= 10;
  if (b < 26) return String.fromCharCode(65 + b);
  b -= 26;
  if (b < 26) return String.fromCharCode(97 + b);
  b -= 26;
  if (b === 0) return "-";
  if (b === 1) return "_";
  return "?";
}

export function isDiagramLanguage(language: string | null | undefined): language is "mermaid" | "plantuml" | "puml" {
  return language === "mermaid" || language === "plantuml" || language === "puml";
}
