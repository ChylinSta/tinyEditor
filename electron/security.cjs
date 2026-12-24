const fs = require("node:fs/promises");
const path = require("node:path");

const PLUGIN_ID = /^[a-z0-9][a-z0-9._-]*$/i;

const RESERVED_PLUGIN_IDS = new Set([
  "host",
  "commands",
  "shell",
  "workspace",
  "settings",
  "plugins",
  "markdown",
  "html",
  "source",
  "toolbar",
  "images",
  "diagrams",
  "find",
  "export",
  "theme",
  "keys",
]);

function assertPluginId(id) {
  const value = String(id ?? "");
  if (!PLUGIN_ID.test(value)) {
    throw new Error(`无效的插件 id: ${value}`);
  }
  return value;
}

function assertInstallablePluginId(id) {
  const value = assertPluginId(id);
  if (RESERVED_PLUGIN_IDS.has(value.toLowerCase())) {
    throw new Error(`插件 id 不能使用保留名称: ${value}`);
  }
  return value;
}

function assertUserPluginManifest(plugin) {
  if (plugin && plugin.builtin) {
    throw new Error("第三方插件不能声明 builtin");
  }
  return assertInstallablePluginId(plugin?.id);
}

function isInside(root, candidate) {
  const resolvedRoot = path.resolve(root);
  const resolvedCandidate = path.resolve(candidate);
  const relative = path.relative(resolvedRoot, resolvedCandidate);
  return relative === "" || (!relative.startsWith("..") && !path.isAbsolute(relative));
}

function assertInside(root, candidate, message = "路径超出允许的目录") {
  if (!isInside(root, candidate)) throw new Error(message);
  return path.resolve(candidate);
}

function pluginTarget(pluginsRoot, id) {
  const safeId = assertPluginId(id);
  return assertInside(pluginsRoot, path.join(pluginsRoot, safeId), "插件路径超出插件目录");
}

function assertSafeZipEntry(entry) {
  const raw = String(entry ?? "").replaceAll("\\", "/");
  if (!raw || raw.endsWith("/")) return;
  if (raw.startsWith("/") || /^[a-zA-Z]:/.test(raw)) {
    throw new Error(`插件包包含不安全路径: ${entry}`);
  }
  const parts = raw.split("/");
  if (parts.some((part) => part === ".." || part === "")) {
    throw new Error(`插件包包含不安全路径: ${entry}`);
  }
}

async function assertNoSymlinks(dir) {
  const entries = await fs.readdir(dir, { withFileTypes: true });
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    const stat = await fs.lstat(full);
    if (stat.isSymbolicLink()) {
      throw new Error(`插件包含符号链接: ${entry.name}`);
    }
    if (stat.isDirectory()) await assertNoSymlinks(full);
  }
}

module.exports = {
  PLUGIN_ID,
  assertPluginId,
  assertInstallablePluginId,
  assertUserPluginManifest,
  isInside,
  assertInside,
  pluginTarget,
  assertSafeZipEntry,
  assertNoSymlinks,
};
