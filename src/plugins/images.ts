import type { AppConfig } from "../config";
import type { DesktopHost } from "../host";
import type { Plugin } from "../kernel";
import type { HtmlService, MarkdownService, UiService, WorkspaceService } from "../services";

export const imagesPlugin: Plugin = {
  name: "images",
  inject: ["ui", "workspace", "host"],
  apply(ctx) {
    const ui = ctx.get<UiService>("ui");
    const workspace = ctx.get<WorkspaceService>("workspace");
    const markdown = () => ctx.tryGet<MarkdownService>("markdown");
    const html = () => ctx.tryGet<HtmlService>("html");
    const host = ctx.get<DesktopHost>("host");
    const config = ctx.get<AppConfig>("config");

    const insertFile = async (file: File) => {
      if (!file.type.startsWith("image/")) return;
      const dataUrl = await readAsDataUrl(file);
      const src = await host.writeAsset(workspace.filePath, file.name || `image-${Date.now()}.png`, dataUrl, config.imageFolder);
      if (workspace.format === "html") {
        html()?.editor?.insertHtml(`<img src="${src}" alt="${file.name}" />`);
      } else {
        markdown()?.editor?.chain().focus().setImage({ src, alt: file.name }).run();
      }
      await resolveWhenReady();
      ui.toast("已插入图片");
    };

    const onPaste = (event: ClipboardEvent) => {
      const file = [...(event.clipboardData?.files ?? [])].find((item) => item.type.startsWith("image/"));
      if (!file) return;
      event.preventDefault();
      void insertFile(file);
    };

    const onDrop = (event: DragEvent) => {
      const file = [...(event.dataTransfer?.files ?? [])].find((item) => item.type.startsWith("image/"));
      if (!file) return;
      event.preventDefault();
      void insertFile(file);
    };

    const onDragOver = (event: DragEvent) => {
      if ([...(event.dataTransfer?.items ?? [])].some((item) => item.type.startsWith("image/"))) {
        event.preventDefault();
      }
    };

    ui.editorHost.addEventListener("paste", onPaste);
    ui.editorHost.addEventListener("drop", onDrop);
    ui.editorHost.addEventListener("dragover", onDragOver);
    ctx.effect(() => {
      ui.editorHost.removeEventListener("paste", onPaste);
      ui.editorHost.removeEventListener("drop", onDrop);
      ui.editorHost.removeEventListener("dragover", onDragOver);
    });

    ctx.on("image/pick", () => {
      const input = document.createElement("input");
      input.type = "file";
      input.accept = "image/*";
      input.onchange = () => {
        const file = input.files?.[0];
        if (file) void insertFile(file);
      };
      input.click();
    });

    ctx.on("document/open", () => {
      void resolveWhenReady();
    });
    ctx.on("view/change", () => {
      void resolveWhenReady();
    });
    ctx.on("document/before-serialize", () => {
      restoreLocalImages();
    });
    ctx.on("document/after-serialize", () => {
      void resolveWhenReady();
    });

    async function resolveWhenReady() {
      await resolveLocalImages();
      const editor = html()?.editor;
      if (!editor) return;
      await editor.whenReady();
      bindFrameImages(editor.iframe.contentDocument);
      await resolveLocalImages();
    }

    function bindFrameImages(doc: Document | null) {
      if (!doc || doc.documentElement.dataset.tinyeditorImages === "1") return;
      doc.documentElement.dataset.tinyeditorImages = "1";
      doc.addEventListener("paste", onPaste);
      doc.addEventListener("drop", onDrop);
      doc.addEventListener("dragover", onDragOver);
    }

    async function resolveLocalImages() {
      if (!workspace.filePath) return;
      const root = ui.editorHost;
      const images = [...root.querySelectorAll("img")];
      const frameDoc = html()?.editor?.iframe.contentDocument;
      const frameImages = frameDoc ? [...frameDoc.querySelectorAll("img")] : [];
      for (const image of [...images, ...frameImages]) {
        const src = image.getAttribute("src") || "";
        if (!src || /^(https?:|data:|file:|blob:)/i.test(src)) continue;
        const abs = joinPath(workspace.filePath, src);
        try {
          image.setAttribute("src", await host.readBinary(abs));
          image.setAttribute("data-tinyeditor-src", src);
        } catch {
          // keep original src
        }
      }
    }

    function restoreLocalImages() {
      const images = [...ui.editorHost.querySelectorAll("img")];
      const frameDoc = html()?.editor?.iframe.contentDocument;
      const frameImages = frameDoc ? [...frameDoc.querySelectorAll("img")] : [];
      for (const image of [...images, ...frameImages]) {
        const original = image.getAttribute("data-tinyeditor-src");
        if (!original) continue;
        image.setAttribute("src", original);
        image.removeAttribute("data-tinyeditor-src");
      }
    }
  },
};

function readAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
}

function joinPath(docPath: string, relative: string): string {
  const dir = docPath.replace(/[\\/][^\\/]+$/, "");
  return `${dir}/${relative}`.replace(/\\/g, "/");
}
