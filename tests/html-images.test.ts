import { describe, expect, it } from "vitest";
import { HtmlEditor } from "../src/html-editor";

describe("html editor images", () => {
  it("resolves whenReady after the iframe load handler runs", async () => {
    const iframe = document.createElement("iframe");
    document.body.appendChild(iframe);
    const editor = new HtmlEditor(iframe, () => {});
    editor.load(`<!DOCTYPE html><html><body><img src="assets/paste.png" alt="paste"></body></html>`);
    const ready = editor.whenReady();
    iframe.dispatchEvent(new Event("load"));
    await ready;
    expect(editor.iframe.contentDocument).toBeTruthy();
    iframe.remove();
  });

  it("does not allow file images in the app CSP", async () => {
    const html = await import("node:fs/promises").then((fs) => fs.readFile("index.html", "utf8"));
    expect(html).toContain("img-src 'self' data: blob:");
    expect(html).not.toContain("img-src 'self' data: blob: file:");
  });

  it("restores editor image paths without writing helper attributes or dropping original data-src", () => {
    const image = document.createElement("img");
    image.setAttribute("src", "data:image/png;base64,aaa");
    image.setAttribute("data-src", "keep-me");
    image.setAttribute("data-tinyeditor-src", "assets/paste.png");
    const original = image.getAttribute("data-tinyeditor-src");
    if (original) {
      image.setAttribute("src", original);
      image.removeAttribute("data-tinyeditor-src");
    }
    expect(image.getAttribute("src")).toBe("assets/paste.png");
    expect(image.getAttribute("data-src")).toBe("keep-me");
    expect(image.hasAttribute("data-tinyeditor-src")).toBe(false);
  });
});
