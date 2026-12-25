const { app, BrowserWindow, dialog, ipcMain, Menu, net, protocol, session } = require("electron");
const { execFile } = require("node:child_process");
const fs = require("node:fs/promises");
const fsSync = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { pathToFileURL } = require("node:url");
const { promisify } = require("node:util");
const { createFileAccess } = require("./file-access.cjs");
const { isAppEntryUrl, saveDialogFilters } = require("./app-shell.cjs");
const {
  assertPluginId,
  assertInstallablePluginId,
  assertUserPluginManifest,
  assertInside,
  pluginTarget,
  assertSafeZipEntry,
  assertNoSymlinks,
} = require("./security.cjs");

const execFileAsync = promisify(execFile);

const isDev = Boolean(process.env.TINYEDITOR_DEV);
let mainWindow = null;
let pendingOpenPath = process.argv.find((arg) => /\.(md|markdown|html|htm)$/i.test(arg)) || null;
let fileAccess = null;
let documentDirty = false;
let allowClose = false;
let closeAfterSave = false;

function userRoot() {
  return path.join(app.getPath("userData"));
}

function configPath() {
  return path.join(userRoot(), "config.yml");
}

function recentPath() {
  return path.join(userRoot(), "recent.json");
}

function pluginsDir() {
  return path.join(userRoot(), "plugins");
}

function catalogDir() {
  return path.join(app.getAppPath(), "plugins");
}

function pluginsReadyPath() {
  return path.join(userRoot(), "plugins-ready");
}

function recoveryPath() {
  return path.join(userRoot(), "recovery.json");
}

function blockedLogPath() {
  return path.join(userRoot(), "blocked-network.log");
}

async function ensureUserDirs() {
  await fs.mkdir(userRoot(), { recursive: true });
  await fs.mkdir(pluginsDir(), { recursive: true });
  if (!fsSync.existsSync(pluginsReadyPath())) {
    for (const plugin of await readPluginDir(catalogDir())) {
      const target = pluginTarget(pluginsDir(), plugin.id);
      const source = assertInside(catalogDir(), path.join(catalogDir(), plugin.id), "内置插件路径无效");
      if (!fsSync.existsSync(target)) {
        await assertNoSymlinks(source);
        await fs.cp(source, target, { recursive: true });
      }
    }
    if (!fsSync.existsSync(configPath())) {
      await fs.writeFile(configPath(), "disabledPlugins:\n  - hello-tiny\n");
    }
    await fs.writeFile(pluginsReadyPath(), "1");
  }
}

function isAppUrl(url) {
  return isAppEntryUrl(url, isDev);
}

function assertTrustedSender(event) {
  if (!mainWindow || event.sender !== mainWindow.webContents) {
    throw new Error("拒绝来自未知页面的请求");
  }
  const frameUrl = event.senderFrame?.url || event.sender.getURL();
  if (!isAppUrl(frameUrl)) throw new Error("拒绝来自非应用页面的请求");
}

function distDir() {
  return path.join(__dirname, "..", "dist");
}

function registerAppProtocol() {
  protocol.handle("tinyeditor", (request) => {
    const url = new URL(request.url);
    if (url.host !== "app") return new Response("forbidden", { status: 403 });
    const relative = decodeURIComponent(url.pathname === "/" ? "/index.html" : url.pathname);
    const target = path.join(distDir(), relative);
    if (!isInsideDist(target)) return new Response("forbidden", { status: 403 });
    return net.fetch(pathToFileURL(target).href);
  });
}

function isInsideDist(target) {
  const root = path.resolve(distDir());
  const resolved = path.resolve(target);
  const relative = path.relative(root, resolved);
  return relative === "" || (!relative.startsWith("..") && !path.isAbsolute(relative));
}

function isLocalUrl(url) {
  return (
    url.startsWith("file:") ||
    url.startsWith("tinyeditor:") ||
    url.startsWith("data:") ||
    url.startsWith("blob:") ||
    url.startsWith("devtools:") ||
    url.startsWith("chrome:") ||
    url.startsWith("about:") ||
    url.startsWith("http://127.0.0.1") ||
    url.startsWith("ws://127.0.0.1")
  );
}

function installNetworkGuard() {
  session.defaultSession.webRequest.onBeforeRequest((details, callback) => {
    if (isLocalUrl(details.url)) {
      callback({});
      return;
    }
    fs.appendFile(blockedLogPath(), `${new Date().toISOString()} ${details.url}\n`).catch(() => {});
    callback({ cancel: true });
  });
}

async function readRecent() {
  try {
    return JSON.parse(await fs.readFile(recentPath(), "utf8"));
  } catch {
    return [];
  }
}

async function writeRecent(list) {
  await fs.writeFile(recentPath(), JSON.stringify(list.slice(0, 12), null, 2));
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1180,
    height: 820,
    minWidth: 800,
    minHeight: 560,
    title: "tinyEditor",
    backgroundColor: "#f6f5f2",
    webPreferences: {
      preload: path.join(__dirname, "preload.cjs"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
      allowRunningInsecureContent: false,
    },
  });

  mainWindow.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
  mainWindow.webContents.on("will-navigate", (event, url) => {
    if (!isAppUrl(url)) event.preventDefault();
  });
  mainWindow.webContents.on("will-redirect", (event, url) => {
    if (!isAppUrl(url)) event.preventDefault();
  });
  mainWindow.webContents.on("will-attach-webview", (event) => {
    event.preventDefault();
  });

  if (isDev) {
    mainWindow.loadURL("http://127.0.0.1:5173");
  } else {
    mainWindow.loadURL("tinyeditor://app/index.html");
  }

  mainWindow.webContents.on("did-finish-load", () => {
    if (pendingOpenPath) {
      mainWindow.webContents.send("file:open", pendingOpenPath);
    }
  });

  mainWindow.on("close", (event) => {
    if (allowClose || !documentDirty) return;
    event.preventDefault();
    const choice = dialog.showMessageBoxSync(mainWindow, {
      type: "warning",
      buttons: ["取消", "不保存", "保存"],
      defaultId: 2,
      cancelId: 0,
      title: "未保存的更改",
      message: "当前文档尚未保存。",
      detail: "关闭前可以先保存，或放弃这些更改。",
    });
    if (choice === 0) return;
    if (choice === 2) {
      closeAfterSave = true;
      mainWindow.webContents.send("menu:command", "save");
      return;
    }
    allowClose = true;
    documentDirty = false;
    mainWindow.close();
  });

  mainWindow.on("closed", () => {
    mainWindow = null;
  });
}

function buildMenu() {
  const send = (command) => mainWindow?.webContents.send("menu:command", command);
  const template = [
    {
      label: "文件",
      submenu: [
        { label: "新建 Markdown", accelerator: "CmdOrCtrl+N", click: () => send("newMarkdown") },
        { label: "新建 HTML", accelerator: "CmdOrCtrl+Shift+N", click: () => send("newHtml") },
        { label: "打开…", accelerator: "CmdOrCtrl+O", click: () => send("open") },
        { label: "保存", accelerator: "CmdOrCtrl+S", click: () => send("save") },
        { label: "另存为…", accelerator: "CmdOrCtrl+Shift+S", click: () => send("saveAs") },
        { type: "separator" },
        { label: "导出 HTML", accelerator: "CmdOrCtrl+E", click: () => send("exportHtml") },
        { type: "separator" },
        { role: "quit", label: "退出" },
      ],
    },
    {
      label: "编辑",
      submenu: [
        { role: "undo", label: "撤销" },
        { role: "redo", label: "重做" },
        { type: "separator" },
        { role: "cut", label: "剪切" },
        { role: "copy", label: "复制" },
        { role: "paste", label: "粘贴" },
        { label: "查找", accelerator: "CmdOrCtrl+F", click: () => send("find") },
      ],
    },
    {
      label: "视图",
      submenu: [
        { label: "源码模式", accelerator: "CmdOrCtrl+/", click: () => send("source") },
        { label: "插件管理", click: () => send("plugins") },
        { label: "设置", accelerator: "CmdOrCtrl+,", click: () => send("settings") },
        { role: "toggleDevTools", label: "开发者工具" },
      ],
    },
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

function registerIpc() {
  const handle = (channel, listener) => {
    ipcMain.handle(channel, async (event, ...args) => {
      assertTrustedSender(event);
      return listener(event, ...args);
    });
  };

  handle("dialog:open", async () => {
    const result = await dialog.showOpenDialog(mainWindow, {
      title: "打开文件",
      properties: ["openFile"],
      filters: [
        { name: "Markdown / HTML", extensions: ["md", "markdown", "html", "htm"] },
        { name: "所有文件", extensions: ["*"] },
      ],
    });
    if (result.canceled || !result.filePaths[0]) return null;
    return readDocument(result.filePaths[0]);
  });

  handle("dialog:save", async (_event, defaultName) => {
    const result = await dialog.showSaveDialog(mainWindow, {
      title: "保存文件",
      defaultPath: defaultName,
      filters: saveDialogFilters(defaultName),
    });
    if (result.canceled || !result.filePath) return null;
    fileAccess.grantDocument(result.filePath);
    return result.filePath;
  });

  handle("fs:read", async (_event, filePath) => {
    if (typeof filePath !== "string") throw new Error("无效的文件路径");
    const allowed = await fileAccess.assertReadable(filePath, "include");
    return fs.readFile(allowed, "utf8");
  });
  handle("fs:write", async (_event, filePath, content) => {
    if (typeof filePath !== "string" || typeof content !== "string") throw new Error("无效的写入请求");
    const allowed = await fileAccess.assertWritable(filePath);
    await fs.writeFile(allowed, content, "utf8");
  });
  handle("fs:readBinary", async (_event, filePath) => {
    if (typeof filePath !== "string") throw new Error("无效的文件路径");
    fileAccess.assertImagePath(filePath);
    const allowed = await fileAccess.assertReadable(filePath, "image");
    const buffer = await fs.readFile(allowed);
    const ext = path.extname(allowed).toLowerCase();
    const mime = ext === ".jpg" || ext === ".jpeg" ? "image/jpeg" : ext === ".gif" ? "image/gif" : ext === ".webp" ? "image/webp" : ext === ".svg" ? "image/svg+xml" : ext === ".bmp" ? "image/bmp" : ext === ".ico" ? "image/x-icon" : "image/png";
    return `data:${mime};base64,${buffer.toString("base64")}`;
  });
  handle("fs:openPath", async (_event, filePath) => {
    if (!fileAccess.canOpen(filePath)) throw new Error("拒绝打开未授权的路径");
    return readDocument(filePath);
  });
  handle("fs:writeAsset", async (_event, docPath, fileName, dataUrl, mode) => {
    if (typeof dataUrl !== "string" || !/^data:image\/[a-zA-Z0-9.+-]+;base64,/.test(dataUrl)) {
      throw new Error("只能写入图片数据");
    }
    const safeName = String(fileName || "").replace(/[^\w.\-\u4e00-\u9fff]+/g, "_") || `image-${Date.now()}.png`;
    fileAccess.assertImagePath(safeName);
    const { baseDir, folder, untitled } = await fileAccess.assertAssetTarget(docPath, mode);
    await fs.mkdir(folder, { recursive: true });
    const realFolder = await fs.realpath(folder);
    assertInside(baseDir, realFolder, "资源目录超出文档目录");
    const target = uniquePath(realFolder, safeName);
    assertInside(realFolder, target, "资源路径超出文档目录");
    const base64 = dataUrl.split(",")[1] ?? "";
    await fs.writeFile(target, Buffer.from(base64, "base64"));
    if (untitled) return pathToFileURL(target).href;
    return path.relative(baseDir, target).split(path.sep).join("/");
  });
  handle("recent:list", async () => readRecent());
  handle("recent:add", async (_event, filePath) => {
    if (!fileAccess.canOpen(filePath) && !fileAccess.documents.has(path.resolve(filePath))) {
      throw new Error("拒绝记录未授权的路径");
    }
    const resolved = fileAccess.grantDocument(filePath);
    const list = (await readRecent()).filter((item) => item.path !== resolved);
    list.unshift({ path: resolved, name: path.basename(resolved), openedAt: Date.now() });
    await writeRecent(list);
    return list.slice(0, 12);
  });
  handle("config:read", async () => {
    try {
      return await fs.readFile(configPath(), "utf8");
    } catch {
      return "";
    }
  });
  handle("config:write", async (_event, text) => {
    await fs.writeFile(configPath(), text, "utf8");
  });
  handle("plugins:list", async () => readPluginDir(pluginsDir(), true));
  handle("plugins:catalog", async () => readPluginDir(catalogDir(), false));
  handle("plugins:installFolder", async () => {
    const result = await dialog.showOpenDialog(mainWindow, {
      title: "选择插件文件夹",
      properties: ["openDirectory"],
    });
    if (result.canceled || !result.filePaths[0]) return null;
    return installPluginDirectory(result.filePaths[0]);
  });
  handle("plugins:installPackage", async () => {
    const result = await dialog.showOpenDialog(mainWindow, {
      title: "选择插件包",
      properties: ["openFile"],
      filters: [{ name: "插件包", extensions: ["zip", "tinyplugin"] }],
    });
    if (result.canceled || !result.filePaths[0]) return null;
    return installPluginPackage(result.filePaths[0]);
  });
  handle("plugins:installCatalog", async (_event, id) => {
    const safeId = assertPluginId(id);
    const source = assertInside(catalogDir(), path.join(catalogDir(), safeId), "内置插件路径无效");
    if (!fsSync.existsSync(source)) throw new Error(`找不到内置插件: ${safeId}`);
    return installPluginDirectory(source, true);
  });
  handle("plugins:uninstall", async (_event, id) => {
    await fs.rm(pluginTarget(pluginsDir(), id), { recursive: true, force: true });
  });
  handle("window:title", async (_event, title) => {
    if (typeof title === "string") mainWindow?.setTitle(title.slice(0, 200));
  });
  handle("window:dirty", async (_event, dirty) => {
    documentDirty = Boolean(dirty);
  });
  handle("window:closeSave", async (_event, ok) => {
    if (!closeAfterSave) return;
    closeAfterSave = false;
    if (!ok || !mainWindow) return;
    allowClose = true;
    documentDirty = false;
    mainWindow.close();
  });
  handle("recovery:read", async () => {
    try {
      return JSON.parse(await fs.readFile(recoveryPath(), "utf8"));
    } catch {
      return null;
    }
  });
  handle("recovery:write", async (_event, payload) => {
    if (!payload || typeof payload.content !== "string" || payload.content.length > 8_000_000) {
      throw new Error("恢复内容无效或过大");
    }
    await fs.writeFile(
      recoveryPath(),
      JSON.stringify({
        filePath: typeof payload.filePath === "string" ? payload.filePath : null,
        fileName: typeof payload.fileName === "string" ? payload.fileName.slice(0, 200) : "未命名.md",
        format: payload.format === "html" ? "html" : "markdown",
        content: payload.content,
        savedAt: Date.now(),
      }),
    );
  });
  handle("recovery:clear", async () => {
    await fs.rm(recoveryPath(), { force: true });
  });
  handle("app:pendingFile", async () => {
    const path = pendingOpenPath;
    pendingOpenPath = null;
    return path;
  });
}

async function readPluginDir(dir, includeSource) {
  if (!fsSync.existsSync(dir)) return [];
  const entries = await fs.readdir(dir, { withFileTypes: true });
  const plugins = [];
  for (const entry of entries) {
    if (!entry.isDirectory() || entry.isSymbolicLink()) continue;
    try {
      assertPluginId(entry.name);
    } catch {
      continue;
    }
    try {
      const plugin = await readPlugin(path.join(dir, entry.name), entry.name, includeSource);
      if (plugin) plugins.push(plugin);
    } catch {
      // skip plugins with invalid ids or unreadable manifests
    }
  }
  return plugins;
}

async function readPlugin(dir, fallbackId, includeSource) {
  const manifestPath = path.join(dir, "plugin.json");
  const sourcePath = path.join(dir, "index.js");
  let manifest = { id: fallbackId, name: fallbackId, version: "0.0.0", description: "" };
  if (fsSync.existsSync(manifestPath)) {
    manifest = { ...manifest, ...JSON.parse(await fs.readFile(manifestPath, "utf8")) };
  }
  const id = assertPluginId(String(manifest.id || fallbackId));
  if (!manifest.builtin && !fsSync.existsSync(sourcePath)) return null;
  return {
    id,
    name: manifest.name || id,
    version: manifest.version || "0.0.0",
    description: manifest.description || "",
    builtin: manifest.builtin,
    source: includeSource && !manifest.builtin && fsSync.existsSync(sourcePath) ? await fs.readFile(sourcePath, "utf8") : undefined,
  };
}

async function installPluginDirectory(sourceDir, fromCatalog = false) {
  const sourceStat = await fs.lstat(sourceDir);
  if (sourceStat.isSymbolicLink()) throw new Error("插件目录不能是符号链接");
  await assertNoSymlinks(sourceDir);
  const plugin = await readPlugin(sourceDir, path.basename(sourceDir), false);
  if (!plugin) throw new Error("插件目录需要 plugin.json，以及 builtin 或 index.js");
  if (fromCatalog) {
    assertPluginId(plugin.id);
    if (!plugin.builtin) throw new Error("内置插件清单缺少 builtin");
  } else {
    assertUserPluginManifest(plugin);
  }
  const target = pluginTarget(pluginsDir(), plugin.id);
  await fs.rm(target, { recursive: true, force: true });
  await fs.cp(sourceDir, target, { recursive: true });
  return plugin;
}

async function installPluginPackage(packagePath) {
  const { stdout } = await execFileAsync("unzip", ["-Z1", packagePath]);
  for (const entry of stdout.split(/\r?\n/)) {
    if (entry) assertSafeZipEntry(entry);
  }
  const temp = await fs.mkdtemp(path.join(os.tmpdir(), "tinyeditor-plugin-"));
  try {
    await execFileAsync("unzip", ["-o", packagePath, "-d", temp]);
    await assertNoSymlinks(temp);
    const rootManifest = path.join(temp, "plugin.json");
    if (fsSync.existsSync(rootManifest)) return installPluginDirectory(temp);
    const entries = await fs.readdir(temp, { withFileTypes: true });
    const folders = entries.filter((entry) => entry.isDirectory() && !entry.isSymbolicLink());
    if (folders.length === 1) return installPluginDirectory(path.join(temp, folders[0].name));
    throw new Error("插件包里需要包含 plugin.json");
  } finally {
    await fs.rm(temp, { recursive: true, force: true });
  }
}

async function readDocument(filePath) {
  const resolved = fileAccess.grantDocument(filePath);
  return {
    path: resolved,
    name: path.basename(resolved),
    content: await fs.readFile(resolved, "utf8"),
  };
}

function uniquePath(folder, fileName) {
  const ext = path.extname(fileName);
  const stem = path.basename(fileName, ext);
  let candidate = path.join(folder, fileName);
  let index = 1;
  while (fsSync.existsSync(candidate)) {
    candidate = path.join(folder, `${stem}-${index}${ext}`);
    index += 1;
  }
  return candidate;
}

protocol.registerSchemesAsPrivileged([
  {
    scheme: "tinyeditor",
    privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true, stream: true },
  },
]);

app.whenReady().then(async () => {
  registerAppProtocol();
  await ensureUserDirs();
  fileAccess = createFileAccess({ userRoot: userRoot() });
  if (pendingOpenPath) fileAccess.grantPending(pendingOpenPath);
  for (const item of await readRecent()) {
    if (item?.path) fileAccess.grantRecent(item.path);
  }
  installNetworkGuard();
  session.defaultSession.setPermissionRequestHandler((_webContents, _permission, callback) => {
    callback(false);
  });
  registerIpc();
  buildMenu();
  createWindow();
});

app.on("open-file", (event, filePath) => {
  event.preventDefault();
  fileAccess?.grantPending(filePath);
  if (mainWindow) mainWindow.webContents.send("file:open", filePath);
  else pendingOpenPath = filePath;
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});
