const fs = require("node:fs/promises");
const path = require("node:path");
const { isInside } = require("./security.cjs");

const IMAGE_EXT = new Set([".png", ".jpg", ".jpeg", ".gif", ".webp", ".svg", ".bmp", ".ico"]);
const INCLUDE_EXT = new Set([".puml", ".plantuml", ".iuml", ".pu", ".wsd"]);

function createFileAccess({ userRoot }) {
  const documents = new Set();
  const documentDirs = new Set();
  const recent = new Set();
  const pending = new Set();

  function normalize(filePath) {
    if (typeof filePath !== "string" || !filePath.trim()) {
      throw new Error("无效的文件路径");
    }
    return path.resolve(filePath);
  }

  function grantDocument(filePath) {
    const resolved = normalize(filePath);
    documents.clear();
    documentDirs.clear();
    documents.add(resolved);
    documentDirs.add(path.dirname(resolved));
    recent.add(resolved);
    pending.delete(resolved);
    return resolved;
  }

  function grantPending(filePath) {
    if (!filePath) return null;
    const resolved = normalize(filePath);
    pending.add(resolved);
    return resolved;
  }

  function grantRecent(filePath) {
    const resolved = normalize(filePath);
    recent.add(resolved);
    return resolved;
  }

  function canOpen(filePath) {
    const resolved = normalize(filePath);
    return documents.has(resolved) || recent.has(resolved) || pending.has(resolved);
  }

  async function realExisting(filePath) {
    try {
      return await fs.realpath(filePath);
    } catch {
      const parent = path.dirname(filePath);
      const realParent = await fs.realpath(parent);
      return path.join(realParent, path.basename(filePath));
    }
  }

  async function documentRoots() {
    const roots = [];
    for (const dir of documentDirs) {
      try {
        roots.push(await fs.realpath(dir));
      } catch {
        roots.push(path.resolve(dir));
      }
    }
    return roots;
  }

  async function assertReadable(filePath, kind = "document") {
    const resolved = normalize(filePath);
    const real = await realExisting(resolved);
    if (documents.has(resolved) || documents.has(real)) return real;
    if (isInside(path.resolve(userRoot), real) && kind === "app") return real;

    const ext = path.extname(real).toLowerCase();
    const allowedExt = kind === "image" ? IMAGE_EXT.has(ext) : kind === "include" ? INCLUDE_EXT.has(ext) : false;
    if (allowedExt) {
      const roots = await documentRoots();
      if (roots.some((root) => isInside(root, real))) return real;
    }
    throw new Error("拒绝读取未授权的路径");
  }

  async function assertWritable(filePath) {
    const resolved = normalize(filePath);
    if (!documents.has(resolved)) {
      throw new Error("拒绝写入未授权的路径");
    }
    return resolved;
  }

  async function assertAssetTarget(docPath, mode) {
    if (!docPath) {
      const folder = path.join(path.resolve(userRoot), "untitled-assets");
      return { baseDir: folder, folder, untitled: true };
    }
    const resolved = normalize(docPath);
    if (!documents.has(resolved)) {
      throw new Error("拒绝写入未授权的路径");
    }
    const baseDir = path.dirname(resolved);
    const realBase = await realExisting(baseDir);
    const folder = mode === "beside" ? realBase : path.join(realBase, "assets");
    return { baseDir: realBase, folder, untitled: false };
  }

  function assertImagePath(filePath) {
    const ext = path.extname(filePath).toLowerCase();
    if (!IMAGE_EXT.has(ext)) throw new Error("只能读取图片文件");
  }

  return {
    grantDocument,
    grantPending,
    grantRecent,
    canOpen,
    assertReadable,
    assertWritable,
    assertAssetTarget,
    assertImagePath,
    documents,
  };
}

module.exports = { createFileAccess, IMAGE_EXT, INCLUDE_EXT };
