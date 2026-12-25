export interface PluginManifest {
  id: string;
  name: string;
  version: string;
  description: string;
  builtin?: string;
}

export function parsePluginManifest(text: string, fallbackId: string): PluginManifest {
  const raw = JSON.parse(text) as Partial<PluginManifest>;
  const id = (raw.id || fallbackId).trim();
  if (!/^[a-z0-9][a-z0-9._-]*$/i.test(id)) {
    throw new Error(`无效的插件 id: ${id}`);
  }
  return {
    id,
    name: raw.name?.trim() || id,
    version: raw.version?.trim() || "0.0.0",
    description: raw.description?.trim() || "",
    builtin: raw.builtin?.trim() || undefined,
  };
}
