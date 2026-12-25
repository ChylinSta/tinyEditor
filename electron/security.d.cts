export function assertPluginId(id: string): string;
export function assertInstallablePluginId(id: string): string;
export function assertUserPluginManifest(plugin: { id?: string; builtin?: string }): string;
export function pluginTarget(pluginsRoot: string, id: string): string;
export function assertSafeZipEntry(entry: string): void;
export function assertNoSymlinks(dir: string): Promise<void>;
