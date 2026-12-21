const { app, BrowserWindow, dialog, ipcMain, Menu } = require("electron");
const fs = require("node:fs/promises");
const fsSync = require("node:fs");
const path = require("node:path");
const { pathToFileURL } = require("node:url");

const isDev = Boolean(process.env.TINYEDITOR_DEV);
let mainWindow = null;
let pendingOpenPath = process.argv.find((arg) => /\.(md|markdown|html|htm)$/i.test(arg)) || null;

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

async function ensureUserDirs() {
  await fs.mkdir(userRoot(), { recursive: true });
  await fs.mkdir(pluginsDir(), { recursive: true });
  const exampleTarget = path.join(pluginsDir(), "hello-tiny");
  const exampleSource = path.join(app.getAppPath(), "plugins", "hello-tiny");
  if (!fsSync.existsSync(exampleTarget) && fsSync.existsSync(exampleSource)) {
    await fs.cp(exampleSource, exampleTarget, { recursive: true });
  }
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
      sandbox: false,
    },
  });

  if (isDev) {
    mainWindow.loadURL("http://127.0.0.1:5173");
  } else {
    mainWindow.loadFile(path.join(__dirname, "..", "dist", "index.html"));
  }

  mainWindow.webContents.on("did-finish-load", () => {
    if (pendingOpenPath) {
      mainWindow.webContents.send("file:open", pendingOpenPath);
    }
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
        { label: "设置", accelerator: "CmdOrCtrl+,", click: () => send("settings") },
        { role: "toggleDevTools", label: "开发者工具" },
      ],
    },
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

function registerIpc() {
  ipcMain.handle("dialog:open", async () => {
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

  ipcMain.handle("dialog:save", async (_event, defaultName) => {
    const result = await dialog.showSaveDialog(mainWindow, {
      title: "保存文件",
      defaultPath: defaultName,
      filters: [
        { name: "Markdown", extensions: ["md"] },
        { name: "HTML", extensions: ["html", "htm"] },
      ],
    });
    return result.canceled ? null : result.filePath;
  });

  ipcMain.handle("fs:read", async (_event, filePath) => fs.readFile(filePath, "utf8"));
  ipcMain.handle("fs:write", async (_event, filePath, content) => {
    await fs.writeFile(filePath, content, "utf8");
  });
  ipcMain.handle("fs:readBinary", async (_event, filePath) => {
    const buffer = await fs.readFile(filePath);
    const ext = path.extname(filePath).toLowerCase();
    const mime = ext === ".jpg" || ext === ".jpeg" ? "image/jpeg" : ext === ".gif" ? "image/gif" : ext === ".webp" ? "image/webp" : ext === ".svg" ? "image/svg+xml" : "image/png";
    return `data:${mime};base64,${buffer.toString("base64")}`;
  });
  ipcMain.handle("fs:openPath", async (_event, filePath) => readDocument(filePath));
  ipcMain.handle("fs:writeAsset", async (_event, docPath, fileName, dataUrl, mode) => {
    const safeName = fileName.replace(/[^\w.\-\u4e00-\u9fff]+/g, "_") || `image-${Date.now()}.png`;
    const baseDir = docPath ? path.dirname(docPath) : path.join(userRoot(), "untitled-assets");
    const folder = mode === "beside" ? baseDir : path.join(baseDir, "assets");
    await fs.mkdir(folder, { recursive: true });
    const target = uniquePath(folder, safeName);
    const base64 = dataUrl.split(",")[1] ?? "";
    await fs.writeFile(target, Buffer.from(base64, "base64"));
    if (!docPath) return pathToFileURL(target).href;
    return path.relative(baseDir, target).split(path.sep).join("/");
  });
  ipcMain.handle("recent:list", async () => readRecent());
  ipcMain.handle("recent:add", async (_event, filePath) => {
    const list = (await readRecent()).filter((item) => item.path !== filePath);
    list.unshift({ path: filePath, name: path.basename(filePath), openedAt: Date.now() });
    await writeRecent(list);
    return list.slice(0, 12);
  });
  ipcMain.handle("config:read", async () => {
    try {
      return await fs.readFile(configPath(), "utf8");
    } catch {
      return "";
    }
  });
  ipcMain.handle("config:write", async (_event, text) => {
    await fs.writeFile(configPath(), text, "utf8");
  });
  ipcMain.handle("plugins:list", async () => {
    const entries = await fs.readdir(pluginsDir(), { withFileTypes: true });
    const plugins = [];
    for (const entry of entries) {
      if (!entry.isDirectory()) continue;
      const dir = path.join(pluginsDir(), entry.name);
      const manifestPath = path.join(dir, "plugin.json");
      const sourcePath = path.join(dir, "index.js");
      if (!fsSync.existsSync(sourcePath)) continue;
      let name = entry.name;
      try {
        const manifest = JSON.parse(await fs.readFile(manifestPath, "utf8"));
        name = manifest.name || name;
      } catch {
        // optional manifest
      }
      plugins.push({
        id: entry.name,
        name,
        source: await fs.readFile(sourcePath, "utf8"),
      });
    }
    return plugins;
  });
  ipcMain.handle("window:title", async (_event, title) => {
    mainWindow?.setTitle(title);
  });
  ipcMain.handle("app:pendingFile", async () => {
    const path = pendingOpenPath;
    pendingOpenPath = null;
    return path;
  });
}

async function readDocument(filePath) {
  return {
    path: filePath,
    name: path.basename(filePath),
    content: await fs.readFile(filePath, "utf8"),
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

app.whenReady().then(async () => {
  await ensureUserDirs();
  registerIpc();
  buildMenu();
  createWindow();
});

app.on("open-file", (event, filePath) => {
  event.preventDefault();
  if (mainWindow) mainWindow.webContents.send("file:open", filePath);
  else pendingOpenPath = filePath;
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});
