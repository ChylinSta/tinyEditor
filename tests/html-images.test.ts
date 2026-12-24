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
});
