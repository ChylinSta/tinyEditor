const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("tinyeditor", {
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
  openPath: (path) => ipcRenderer.invoke("fs:openPath", path),
  onOpenPath: (listener) => {
    ipcRenderer.on("file:open", (_event, path) => listener(path));
  },
  onMenuCommand: (listener) => {
    ipcRenderer.on("menu:command", (_event, command) => listener(command));
  },
  setTitle: (title) => ipcRenderer.invoke("window:title", title),
  pendingFile: () => ipcRenderer.invoke("app:pendingFile"),
});
