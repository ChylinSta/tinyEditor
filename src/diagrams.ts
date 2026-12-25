import { findRemoteIncludes, resolveLocalInclude } from "./plantuml-includes";
import { sanitizeSvg } from "./sanitize";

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
  const safe = sanitizeSvg(svg);
  cache.set(key, safe);
  return safe;
}

export interface PlantumlRenderOptions {
  docPath?: string | null;
  readFile?: (path: string) => Promise<string>;
}

export async function renderPlantuml(code: string, options: PlantumlRenderOptions = {}): Promise<string> {
  const source = normalizePlantuml(code);
  const remote = findRemoteIncludes(source);
  if (remote.length) {
    throw new Error(`无法离线加载远程 include：${remote[0]}`);
  }
  const key = `puml:${options.docPath ?? ""}:${source}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const engine = await loadPlantuml(options);
  const svg = await new Promise<string>((resolve, reject) => {
    engine.renderToString(
      source.split("\n"),
      (value: string) => resolve(value),
      (message: string) => reject(new Error(message || "PlantUML 渲染失败")),
    );
  });
  const safe = sanitizeSvg(svg);
  cache.set(key, safe);
  return safe;
}

export function normalizePlantuml(code: string): string {
  const trimmed = code.trim();
  if (/^@start/i.test(trimmed)) return trimmed;
  return `@startuml\n${trimmed}\n@enduml`;
}

export function isDiagramLanguage(language: string | null | undefined): language is "mermaid" | "plantuml" | "puml" {
  return language === "mermaid" || language === "plantuml" || language === "puml";
}

async function loadPlantuml(options: PlantumlRenderOptions) {
  plantumlReady ??= (async () => {
    await loadClassicScript(localAsset("plantuml/viz-global.js"));
    await loadClassicScript(localAsset("plantuml/themes.js"));
    await loadClassicScript(localAsset("plantuml/emoji.js"));
    await loadClassicScript(localAsset("plantuml/openiconic.js"));
    const globals = globalThis as typeof globalThis & {
      Viz?: unknown;
      PLANTUML_VIZ?: unknown;
    };
    if (globals.Viz) globals.PLANTUML_VIZ = globals.Viz;
    return import("@plantuml/core/plantuml.js");
  })();
  installPlantumlLoaders(options);
  return plantumlReady;
}

function installPlantumlLoaders(options: PlantumlRenderOptions): void {
  const globals = globalThis as typeof globalThis & {
    PLANTUML_STDLIB?: Record<string, unknown>;
    PLANTUML_STDLIB_JSON?: Record<string, unknown>;
    PLANTUML_STDLIB_INFO?: Record<string, unknown>;
    PLANTUML_STDLIB_LOADER?: (url: string, ok: () => void, err: (message: string) => void) => boolean | void;
    PLANTUML_FILE_LOADER?: (
      path: string,
      from: string | null,
      ok: (id: string, text: string) => void,
      err: (message: string) => void,
    ) => void;
  };

  globals.PLANTUML_STDLIB_LOADER = (url, ok, err) => {
    if (!/\.min\.js$/i.test(url) || /^https?:\/\//i.test(url)) return false;
    const lib = url.replace(/^.*\//, "").replace(/\.min\.js$/i, "");
    void loadClassicScript(localAsset(`plantuml/stdlib/${lib}.min.js`))
      .then(() => ok())
      .catch((error: unknown) => err(error instanceof Error ? error.message : `本地标准库缺少 ${lib}`));
    return true;
  };

  globals.PLANTUML_FILE_LOADER = (requestPath, from, ok, err) => {
    void (async () => {
      try {
        const resolved = resolveLocalInclude(options.docPath ?? null, from, requestPath);
        if (!options.readFile) throw new Error(`无法读取本地 include：${requestPath}`);
        const text = await options.readFile(resolved);
        ok(resolved, text);
      } catch (error) {
        err(error instanceof Error ? error.message : String(error));
      }
    })();
  };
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
