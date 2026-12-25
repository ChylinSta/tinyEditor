export interface RecentFile {
  path: string;
  name: string;
  openedAt: number;
}

export interface UserPluginInfo {
  id: string;
  name: string;
  source: string;
}

export interface InstalledPlugin {
  id: string;
  name: string;
  version: string;
  description: string;
  builtin?: string;
  source?: string;
}

export interface DesktopHost {
  isDesktop: boolean;
  openDialog(): Promise<{ path: string; name: string; content: string } | null>;
  saveDialog(defaultName: string): Promise<string | null>;
  readFile(path: string): Promise<string>;
  writeFile(path: string, content: string): Promise<void>;
  readBinary(path: string): Promise<string>;
  writeAsset(docPath: string | null, fileName: string, dataUrl: string, mode: "assets" | "beside"): Promise<string>;
  recent(): Promise<RecentFile[]>;
  addRecent(path: string): Promise<RecentFile[]>;
  readUserConfig(): Promise<string>;
  writeUserConfig(text: string): Promise<void>;
  listUserPlugins(): Promise<UserPluginInfo[]>;
  listInstalledPlugins(): Promise<InstalledPlugin[]>;
  listCatalogPlugins(): Promise<InstalledPlugin[]>;
  installPluginFromFolder(): Promise<InstalledPlugin | null>;
  installPluginFromPackage(): Promise<InstalledPlugin | null>;
  installCatalogPlugin(id: string): Promise<InstalledPlugin | null>;
  uninstallPlugin(id: string): Promise<void>;
  openPath(path: string): Promise<{ path: string; name: string; content: string }>;
  onOpenPath(listener: (path: string) => void): void;
  onMenuCommand?(listener: (command: string) => void): void;
  setTitle(title: string): Promise<void>;
  setDirty?(dirty: boolean): Promise<void>;
  finishCloseSave?(ok: boolean): Promise<void>;
  pendingFile?(): Promise<string | null>;
  readRecovery?(): Promise<RecoveryDraft | null>;
  writeRecovery?(draft: RecoveryDraft): Promise<void>;
  clearRecovery?(): Promise<void>;
}

export interface RecoveryDraft {
  filePath: string | null;
  fileName: string;
  format: "markdown" | "html";
  content: string;
  savedAt: number;
}

declare global {
  interface Window {
    tinyeditorBootstrap?: () => DesktopHost | null;
  }
}

export function createBrowserHost(): DesktopHost {
  return {
    isDesktop: false,
    async openDialog() {
      return null;
    },
    async saveDialog() {
      return null;
    },
    async readFile() {
      throw new Error("浏览器模式无法读取本地路径");
    },
    async writeFile() {
      throw new Error("浏览器模式无法写入本地路径");
    },
    async readBinary() {
      throw new Error("浏览器模式无法读取本地图片");
    },
    async writeAsset(_docPath, fileName, dataUrl) {
      return dataUrl || fileName;
    },
    async recent() {
      return [];
    },
    async addRecent() {
      return [];
    },
    async readUserConfig() {
      return localStorage.getItem("tinyeditor:config") ?? "";
    },
    async writeUserConfig(text: string) {
      localStorage.setItem("tinyeditor:config", text);
    },
    async listUserPlugins() {
      return [];
    },
    async listInstalledPlugins() {
      return [];
    },
    async listCatalogPlugins() {
      return [];
    },
    async installPluginFromFolder() {
      return null;
    },
    async installPluginFromPackage() {
      return null;
    },
    async installCatalogPlugin() {
      return null;
    },
    async uninstallPlugin() {},
    async openPath() {
      throw new Error("浏览器模式无法按路径打开");
    },
    onOpenPath() {},
    onMenuCommand() {},
    async setTitle(title: string) {
      document.title = title;
    },
    async pendingFile() {
      return null;
    },
    async readRecovery() {
      const raw = localStorage.getItem("tinyeditor:recovery");
      return raw ? (JSON.parse(raw) as RecoveryDraft) : null;
    },
    async writeRecovery(draft: RecoveryDraft) {
      localStorage.setItem("tinyeditor:recovery", JSON.stringify(draft));
    },
    async clearRecovery() {
      localStorage.removeItem("tinyeditor:recovery");
    },
  };
}

let capturedHost: DesktopHost | null = null;

export function claimDesktopHost(bootstrap: (() => DesktopHost | null) | undefined): DesktopHost {
  const claimed = bootstrap?.() ?? null;
  return claimed ?? createBrowserHost();
}

export function captureHost(): DesktopHost {
  capturedHost = claimDesktopHost(window.tinyeditorBootstrap);
  return capturedHost;
}

export function getHost(): DesktopHost {
  return capturedHost ?? createBrowserHost();
}
