const { contextBridge, ipcRenderer } = require("electron");

const api = {
  isDesktop: true,
  openDialog: () => ipcRenderer.invoke("dialog:open"),
  saveDialog: (defaultName) => ipcRenderer.invoke("dialog:save", defaultName),
  readFile: (path) => ipcRenderer.invoke("fs:read", path),
  writeFile: (path, content) => ipcRenderer.invoke("fs:write", path, content),
  readBinary: (path) => ipcRenderer.invoke("fs:readBinary", path),
  writeAsset: (docPath, fileName, dataUrl, mode) =>
    ipcRenderer.invoke("fs:writeAsset", docPath, fileName, dataUrl, mode),
  recent: () => ipcRenderer.invoke("recent:list"),
  addRecent: (path) => ipcRenderer.invoke("recent:add", path),
  readUserConfig: () => ipcRenderer.invoke("config:read"),
  writeUserConfig: (text) => ipcRenderer.invoke("config:write", text),
  listUserPlugins: () => ipcRenderer.invoke("plugins:list"),
  listInstalledPlugins: () => ipcRenderer.invoke("plugins:list"),
  listCatalogPlugins: () => ipcRenderer.invoke("plugins:catalog"),
  installPluginFromFolder: () => ipcRenderer.invoke("plugins:installFolder"),
  installPluginFromPackage: () => ipcRenderer.invoke("plugins:installPackage"),
  installCatalogPlugin: (id) => ipcRenderer.invoke("plugins:installCatalog", id),
  uninstallPlugin: (id) => ipcRenderer.invoke("plugins:uninstall", id),
  openPath: (path) => ipcRenderer.invoke("fs:openPath", path),
  onOpenPath: (listener) => {
    ipcRenderer.on("file:open", (_event, path) => listener(path));
  },
  onMenuCommand: (listener) => {
    ipcRenderer.on("menu:command", (_event, command) => listener(command));
  },
  setTitle: (title) => ipcRenderer.invoke("window:title", title),
  setDirty: (dirty) => ipcRenderer.invoke("window:dirty", Boolean(dirty)),
  finishCloseSave: (ok) => ipcRenderer.invoke("window:closeSave", Boolean(ok)),
  pendingFile: () => ipcRenderer.invoke("app:pendingFile"),
  readRecovery: () => ipcRenderer.invoke("recovery:read"),
  writeRecovery: (payload) => ipcRenderer.invoke("recovery:write", payload),
  clearRecovery: () => ipcRenderer.invoke("recovery:clear"),
};

let claimed = false;

function isAppPage() {
  try {
    const parsed = new URL(String(location.href || ""));
    if (parsed.origin === "http://127.0.0.1:5173") {
      return parsed.pathname === "/" || parsed.pathname === "/index.html";
    }
    return (
      parsed.protocol === "tinyeditor:" &&
      parsed.host === "app" &&
      (parsed.pathname === "/index.html" || parsed.pathname === "/" || parsed.pathname === "")
    );
  } catch {
    return false;
  }
}

if (isAppPage()) {
  contextBridge.exposeInMainWorld("tinyeditorBootstrap", () => {
    if (claimed) return null;
    claimed = true;
    return api;
  });
}
