import type { DesktopHost } from "./host";
import type { Context, Plugin } from "./kernel";

const BLOCKED_HOST_METHODS = new Set([
  "readFile",
  "writeFile",
  "readBinary",
  "writeAsset",
  "openPath",
  "openDialog",
  "saveDialog",
  "addRecent",
  "writeUserConfig",
  "installPluginFromFolder",
  "installPluginFromPackage",
  "installCatalogPlugin",
  "uninstallPlugin",
  "pendingFile",
]);

export function createLimitedHost(host: DesktopHost): DesktopHost {
  return new Proxy(host, {
    get(target, property, receiver) {
      if (typeof property === "string" && BLOCKED_HOST_METHODS.has(property)) {
        return async () => {
          throw new Error(`用户插件不能调用 ${property}`);
        };
      }
      const value = Reflect.get(target, property, receiver);
      return typeof value === "function" ? value.bind(target) : value;
    },
  });
}

export function restrictUserContext(ctx: Context): Context {
  return new Proxy(ctx, {
    get(target, property, receiver) {
      if (property === "get" || property === "tryGet") {
        return (name: string) => {
          const value = property === "get" ? target.get(name) : target.tryGet(name);
          if (name === "host" && value) return createLimitedHost(value as DesktopHost);
          return value;
        };
      }
      const value = Reflect.get(target, property, receiver);
      return typeof value === "function" ? value.bind(target) : value;
    },
  });
}

export function restrictUserPlugin(plugin: Plugin): Plugin {
  return {
    ...plugin,
    apply(ctx, config) {
      return plugin.apply(restrictUserContext(ctx), config);
    },
  };
}
