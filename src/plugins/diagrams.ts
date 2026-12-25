import type { Editor } from "@tiptap/core";
import { Plugin as ProsePlugin, PluginKey } from "@tiptap/pm/state";
import { Decoration, DecorationSet } from "@tiptap/pm/view";
import { isDiagramLanguage, renderMermaid, renderPlantuml } from "../diagrams";
import type { Plugin } from "../kernel";
import type { DiagramRenderer, DiagramService, HtmlService, MarkdownService, WorkspaceService } from "../services";

const diagramKey = new PluginKey("tinyeditor-diagrams");

export const diagramsPlugin: Plugin = {
  name: "diagrams",
  inject: ["workspace", "host"],
  apply(ctx, pluginConfig) {
    const workspace = ctx.get<WorkspaceService>("workspace");
    const markdown = () => ctx.tryGet<MarkdownService>("markdown");
    const html = () => ctx.tryGet<HtmlService>("html");
    const renderers = new Map<string, DiagramRenderer>();
    const svgCache = new Map<string, string>();
    let timer = 0;
    let registeredEditor: Editor | null = null;

    const service: DiagramService = {
      register(renderer) {
        renderers.set(renderer.language, renderer);
        ctx.effect(() => {
          renderers.delete(renderer.language);
        });
      },
      async renderAll() {
        if (workspace.view !== "wysiwyg") return;
        if (workspace.format === "markdown") await renderMarkdownDiagrams();
        else await renderHtmlDiagrams();
      },
    };

    if (pluginConfig.mermaid !== false) {
      service.register({ language: "mermaid", render: (code) => renderMermaid(code) });
    }
    if (pluginConfig.plantuml !== false) {
      const host = ctx.tryGet<{ readFile(path: string): Promise<string> }>("host");
      const render = (code: string) => renderPlantuml(code, { docPath: workspace.filePath, readFile: host?.readFile.bind(host) });
      service.register({ language: "plantuml", render });
      service.register({ language: "puml", render });
    }

    ctx.provide("diagrams", service);

    const schedule = () => {
      window.clearTimeout(timer);
      const size =
        workspace.format === "html"
          ? (html()?.editor?.getBodyText().length ?? 0)
          : (markdown()?.editor?.getText().length ?? 0);
      timer = window.setTimeout(() => {
        void service.renderAll();
      }, size > 80000 ? 420 : 180);
    };

    ctx.on("document/change", schedule);
    ctx.on("document/open", schedule);
    ctx.on("view/change", schedule);
    ctx.on("diagram/insert", () => {
      const sample = "graph TD\n  A[开始] --> B[编辑]\n  B --> C[保存]";
      if (workspace.format === "html") {
        html()?.editor?.insertHtml(`<pre><code class="language-mermaid">${sample}</code></pre>`);
      } else {
        markdown()?.editor?.chain().focus().insertContent(`\n\`\`\`mermaid\n${sample}\n\`\`\`\n`, { contentType: "markdown" }).run();
      }
    });
    ctx.effect(() => window.clearTimeout(timer));
    schedule();

    async function renderMarkdownDiagrams() {
      const editor = markdown()?.editor;
      if (!editor) return;
      ensureMarkdownPlugin(editor);
      const jobs: { key: string; language: string; code: string }[] = [];
      editor.state.doc.descendants((node) => {
        if (node.type.name !== "codeBlock") return;
        const language = String(node.attrs.language || "");
        if (!isDiagramLanguage(language)) return;
        jobs.push({
          key: `${language}:${node.textContent}`,
          language: language === "puml" ? "plantuml" : language,
          code: node.textContent,
        });
      });
      for (const job of jobs) {
        if (svgCache.has(job.key)) continue;
        const renderer = renderers.get(job.language);
        if (!renderer) continue;
        try {
          svgCache.set(job.key, await renderer.render(job.code));
        } catch (error) {
          svgCache.set(job.key, `<pre>${error instanceof Error ? error.message : "图表渲染失败"}</pre>`);
        }
      }
      editor.view.dispatch(editor.state.tr.setMeta(diagramKey, svgCache));
    }

    function ensureMarkdownPlugin(editor: Editor) {
      if (registeredEditor === editor) return;
      registeredEditor = editor;
      editor.registerPlugin(
        new ProsePlugin({
          key: diagramKey,
          state: {
            init: () => DecorationSet.empty,
            apply(tr, old) {
              const cache = (tr.getMeta(diagramKey) as Map<string, string> | undefined) ?? svgCache;
              if (!tr.docChanged && !tr.getMeta(diagramKey)) return old.map(tr.mapping, tr.doc);
              return buildDecorations(tr.doc, cache);
            },
          },
          props: {
            decorations(state) {
              return diagramKey.getState(state);
            },
          },
        }),
      );
    }

    async function renderHtmlDiagrams() {
      const doc = html()?.editor?.iframe.contentDocument;
      if (!doc) return;
      for (const pre of [...doc.querySelectorAll("pre")]) {
        const code = pre.querySelector("code");
        const language = languageOf(code);
        if (!isDiagramLanguage(language) || !code) continue;
        await paintHtmlPreview(pre, language === "puml" ? "plantuml" : language, code.textContent || "");
      }
    }

    async function paintHtmlPreview(pre: HTMLElement, language: string, code: string) {
      const renderer = renderers.get(language);
      if (!renderer) return;
      const host = pre.parentElement;
      if (!host) return;
      let preview = [...host.querySelectorAll<HTMLElement>(".te-diagram")].find((node) => node.previousElementSibling === pre) ?? null;
      if (!preview) {
        preview = pre.ownerDocument.createElement("div");
        preview.className = "te-diagram";
        preview.contentEditable = "false";
        preview.setAttribute("data-tinyeditor-chrome", "1");
        pre.insertAdjacentElement("afterend", preview);
      }
      const stamp = `${language}:${code}`;
      if (preview.dataset.stamp === stamp) return;
      preview.dataset.stamp = stamp;
      preview.textContent = "正在渲染图表…";
      try {
        preview.innerHTML = await renderer.render(code);
        pre.classList.add("te-diagram-hidden");
      } catch (error) {
        preview.textContent = error instanceof Error ? error.message : "图表渲染失败";
      }
    }
  },
};

function buildDecorations(doc: Editor["state"]["doc"], cache: Map<string, string>) {
  const decorations: Decoration[] = [];
  doc.descendants((node, pos) => {
    if (node.type.name !== "codeBlock") return;
    const language = String(node.attrs.language || "");
    if (!isDiagramLanguage(language)) return;
    const key = `${language}:${node.textContent}`;
    const svg = cache.get(key);
    decorations.push(Decoration.node(pos, pos + node.nodeSize, { class: "te-diagram-source" }));
    decorations.push(
      Decoration.widget(pos + node.nodeSize, () => {
        const preview = document.createElement("div");
        preview.className = "te-diagram";
        preview.contentEditable = "false";
        preview.innerHTML = svg ?? "正在渲染图表…";
        preview.title = "点击后可在源码模式中编辑图表代码";
        return preview;
      }),
    );
  });
  return DecorationSet.create(doc, decorations);
}

function languageOf(code: Element | null): string | null {
  if (!code) return null;
  const cls = [...code.classList].find((name) => name.startsWith("language-"));
  return cls?.slice("language-".length) ?? code.getAttribute("data-language");
}
