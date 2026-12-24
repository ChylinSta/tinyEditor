import { mkdtemp, mkdir, writeFile, symlink, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { afterEach, describe, expect, it } from "vitest";
import { HtmlEditor } from "../src/html-editor";
import { htmlEditingView, neutralizeHtmlForEditing, restoreHtmlAfterEditing } from "../src/html-preserve";
import { sanitizeSvg, stripEditorChrome } from "../src/sanitize";
import { createFileAccess } from "../electron/file-access.cjs";
import {
  assertNoSymlinks,
  assertInstallablePluginId,
  assertUserPluginManifest,
  assertPluginId,
  assertSafeZipEntry,
  pluginTarget,
} from "../electron/security.cjs";

const temps: string[] = [];

afterEach(async () => {
  await Promise.all(temps.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
});

async function tempDir(prefix: string) {
  const dir = await mkdtemp(path.join(tmpdir(), prefix));
  temps.push(dir);
  return dir;
}

describe("html diagram chrome", () => {
  it("strips diagram previews and helper classes before save", () => {
    const root = document.createElement("div");
    root.innerHTML = `<pre class="te-diagram-hidden"><code class="language-mermaid">graph TD;A-->B;</code></pre><div class="te-diagram" data-tinyeditor-chrome="1"><svg></svg></div><p>正文</p>`;
    stripEditorChrome(root);
    expect(root.innerHTML).toContain("language-mermaid");
    expect(root.innerHTML).toContain("正文");
    expect(root.innerHTML).not.toContain("te-diagram");
    expect(root.querySelector(".te-diagram")).toBeNull();
    expect(root.querySelector(".te-diagram-hidden")).toBeNull();
  });

  it("does not write diagram previews after editing an HTML document", async () => {
    const iframe = document.createElement("iframe");
    document.body.appendChild(iframe);
    const editor = new HtmlEditor(iframe, () => {});
    const source = `<!DOCTYPE html><html><body><p>原文</p><pre><code class="language-mermaid">graph TD; A-->B;</code></pre></body></html>`;
    editor.load(source);
    const doc = iframe.contentDocument;
    expect(doc).toBeTruthy();
    doc!.open();
    doc!.write(htmlEditingView(source));
    doc!.close();
    iframe.dispatchEvent(new Event("load"));
    const pre = doc!.querySelector("pre")!;
    const preview = doc!.createElement("div");
    preview.className = "te-diagram";
    preview.setAttribute("data-tinyeditor-chrome", "1");
    preview.textContent = "preview-svg";
    pre.insertAdjacentElement("afterend", preview);
    pre.classList.add("te-diagram-hidden");
    doc!.querySelector("p")!.textContent = "已编辑";
    const saved = editor.getDocumentHtml();
    expect(saved).toContain("已编辑");
    expect(saved).toContain("language-mermaid");
    expect(saved).not.toContain("te-diagram");
    expect(saved).not.toContain("preview-svg");
    expect(saved).not.toContain("te-diagram-hidden");
    expect(doc!.querySelector(".te-diagram")?.textContent).toBe("preview-svg");
    iframe.remove();
  });
});

describe("script attributes", () => {
  it("preserves module type after a simulated edit round-trip", () => {
    const source = `<p>x</p><script type="module" src="./mod.js">export const n = 1;</script>`;
    const restored = restoreHtmlAfterEditing(neutralizeHtmlForEditing(source).replace("<p>x</p>", "<p>y</p>"));
    expect(restored).toContain("<p>y</p>");
    expect(restored).toContain('type="module"');
    expect(restored).toContain('src="./mod.js"');
    expect(restored).toContain("export const n = 1;");
  });
});

describe("plugin install safety", () => {
  it("rejects plugin ids that can escape the plugin directory", () => {
    expect(() => assertPluginId("../evil")).toThrow(/无效的插件 id/);
    expect(() => assertPluginId("foo/../../etc")).toThrow(/无效的插件 id/);
    expect(() => pluginTarget("/tmp/plugins", "..")).toThrow(/无效的插件 id/);
    expect(pluginTarget("/tmp/plugins", "hello-tiny")).toBe(path.resolve("/tmp/plugins/hello-tiny"));
    expect(() => assertInstallablePluginId("markdown")).toThrow(/保留名称/);
    expect(() => assertInstallablePluginId("workspace")).toThrow(/保留名称/);
    expect(() => assertUserPluginManifest({ id: "markdown", builtin: "markdown" })).toThrow(/不能声明 builtin/);
  });

  it("rejects zip-slip entries and symlink plugin trees", async () => {
    expect(() => assertSafeZipEntry("../outside.txt")).toThrow(/不安全路径/);
    expect(() => assertSafeZipEntry("/tmp/abs.txt")).toThrow(/不安全路径/);
    expect(() => assertSafeZipEntry("plugin/../../escape.js")).toThrow(/不安全路径/);
    expect(() => assertSafeZipEntry("hello-tiny/index.js")).not.toThrow();

    const dir = await tempDir("tinyeditor-plugin-");
    await writeFile(path.join(dir, "plugin.json"), '{"id":"ok-plugin"}');
    await symlink("/etc/passwd", path.join(dir, "leak"));
    await expect(assertNoSymlinks(dir)).rejects.toThrow(/符号链接/);

    const zipDir = await tempDir("tinyeditor-zip-");
    const zipPath = path.join(zipDir, "bad.zip");
    execFileSync("python3", [
      "-c",
      "import zipfile,sys; z=zipfile.ZipFile(sys.argv[1],'w'); z.writestr('../escape.txt','nope'); z.close()",
      zipPath,
    ]);
    const listing = execFileSync("unzip", ["-Z1", zipPath], { encoding: "utf8" });
    expect(() => {
      for (const entry of listing.split(/\r?\n/)) {
        if (entry) assertSafeZipEntry(entry);
      }
    }).toThrow(/不安全路径/);
  });
});

describe("ipc file access", () => {
  it("refuses paths the user did not choose", async () => {
    const root = await tempDir("tinyeditor-access-");
    const userRoot = path.join(root, "user");
    const docs = path.join(root, "docs");
    await mkdir(userRoot, { recursive: true });
    await mkdir(path.join(docs, "assets"), { recursive: true });
    const note = path.join(docs, "note.md");
    const asset = path.join(docs, "assets", "pic.png");
    const secret = path.join(root, "secret.txt");
    await writeFile(note, "# hi");
    await writeFile(asset, "png");
    await writeFile(secret, "secret");

    const access = createFileAccess({ userRoot });
    await expect(access.assertReadable(secret)).rejects.toThrow(/未授权/);
    await expect(access.assertWritable(secret)).rejects.toThrow(/未授权/);
    expect(access.canOpen(secret)).toBe(false);

    access.grantDocument(note);
    await expect(access.assertReadable(note, "include")).resolves.toBe(await real(note));
    await expect(access.assertReadable(asset, "image")).resolves.toBe(await real(asset));
    await expect(access.assertWritable(note)).resolves.toBe(path.resolve(note));
    await expect(access.assertReadable(secret, "include")).rejects.toThrow(/未授权/);
    const sibling = path.join(docs, "secret.txt");
    await writeFile(sibling, "beside");
    await expect(access.assertReadable(sibling, "include")).rejects.toThrow(/未授权/);
    const include = path.join(docs, "common.puml");
    await writeFile(include, "@startuml\n@enduml");
    await expect(access.assertReadable(include, "include")).resolves.toBe(await real(include));
    await expect(access.assertWritable(path.join(docs, "other.md"))).rejects.toThrow(/未授权/);
    expect(access.canOpen(note)).toBe(true);

    const otherDir = path.join(root, "other");
    await mkdir(otherDir, { recursive: true });
    const other = path.join(otherDir, "next.md");
    await writeFile(other, "# next");
    access.grantDocument(other);
    await expect(access.assertWritable(note)).rejects.toThrow(/未授权/);
    await expect(access.assertReadable(asset, "image")).rejects.toThrow(/未授权/);
    await expect(access.assertWritable(other)).resolves.toBe(path.resolve(other));
  });

  it("rejects document-directory symlinks that escape to other files", async () => {
    const root = await tempDir("tinyeditor-link-");
    const userRoot = path.join(root, "user");
    const docs = path.join(root, "docs");
    await mkdir(userRoot, { recursive: true });
    await mkdir(docs, { recursive: true });
    const note = path.join(docs, "note.md");
    const secret = path.join(root, "secret.txt");
    const link = path.join(docs, "leak.txt");
    await writeFile(note, "# hi");
    await writeFile(secret, "secret");
    await symlink(secret, link);

    const access = createFileAccess({ userRoot });
    access.grantDocument(note);
    await expect(access.assertReadable(link, "include")).rejects.toThrow(/未授权/);
    expect(await readFile(secret, "utf8")).toBe("secret");
  });
});

describe("svg sanitizer", () => {
  it("removes script tags and event handlers from diagram svg", () => {
    const dirty = `<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"><script>alert(1)</script><rect width="10" height="10" onclick="alert(1)" /></svg>`;
    const clean = sanitizeSvg(dirty);
    expect(clean).toContain("<rect");
    expect(clean).not.toContain("script");
    expect(clean).not.toContain("onload");
    expect(clean).not.toContain("onclick");
  });
});

async function real(filePath: string) {
  const { realpath } = await import("node:fs/promises");
  return realpath(filePath);
}
