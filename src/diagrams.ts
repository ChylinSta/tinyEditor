const cache = new Map<string, string>();
let mermaidReady: Promise<typeof import("mermaid")> | null = null;
let plantumlReady: Promise<typeof import("@plantuml/core/plantuml.js")> | null = null;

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

export async function renderPlantuml(code: string): Promise<string> {
  const source = normalizePlantuml(code);
  const key = `puml:${source}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const engine = await loadPlantuml();
  const svg = await new Promise<string>((resolve, reject) => {
    engine.renderToString(
      source.split("\n"),
      (value: string) => resolve(value),
      (message: string) => reject(new Error(message || "PlantUML 渲染失败")),
    );
  });
  cache.set(key, svg);
  return svg;
}

export function normalizePlantuml(code: string): string {
  const trimmed = code.trim();
  if (/^@start/i.test(trimmed)) return trimmed;
  return `@startuml\n${trimmed}\n@enduml`;
}

export function isDiagramLanguage(language: string | null | undefined): language is "mermaid" | "plantuml" | "puml" {
  return language === "mermaid" || language === "plantuml" || language === "puml";
}

async function loadPlantuml() {
  plantumlReady ??= (async () => {
    await loadClassicScript(localAsset("plantuml/viz-global.js"));
    await loadClassicScript(localAsset("plantuml/themes.js"));
    const globals = globalThis as typeof globalThis & {
      Viz?: unknown;
      PLANTUML_VIZ?: unknown;
      PLANTUML_STDLIB_LOADER?: () => Promise<never>;
    };
    if (globals.Viz) globals.PLANTUML_VIZ = globals.Viz;
    globals.PLANTUML_STDLIB_LOADER = async () => {
      throw new Error("离线模式不加载远程 PlantUML 标准库");
    };
    return import("@plantuml/core/plantuml.js");
  })();
  return plantumlReady;
}

function localAsset(path: string): string {
  return new URL(path, window.location.href).href;
}

function loadClassicScript(src: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const existing = document.querySelector(`script[data-local-src="${src}"]`);
    if (existing) {
      resolve();
      return;
    }
    const script = document.createElement("script");
    script.src = src;
    script.async = false;
    script.dataset.localSrc = src;
    script.onload = () => resolve();
    script.onerror = () => reject(new Error(`无法加载本地脚本: ${src}`));
    document.head.appendChild(script);
  });
}
