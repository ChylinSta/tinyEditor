import type { DesktopHost } from "./host";
import type { Context, Plugin } from "./kernel";

const ALLOWED_HOST_METHODS = new Set(["isDesktop", "setTitle"]);

export function createLimitedHost(host: DesktopHost): DesktopHost {
  return new Proxy(host, {
    get(target, property, receiver) {
      if (property === "isDesktop") return target.isDesktop;
      if (typeof property === "string" && !ALLOWED_HOST_METHODS.has(property)) {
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
  const wrap = (value: unknown, name?: string) => {
    if (name === "host" && value) return createLimitedHost(value as DesktopHost);
    return value;
  };

  return new Proxy(ctx, {
    get(target, property) {
      if (property === "services") return undefined;
      if (property === "get") {
        return (name: string) => wrap(target.get(name), name);
      }
      if (property === "tryGet") {
        return (name: string) => wrap(target.tryGet(name), name);
      }
      if (property === "plugin" || property === "unload" || property === "dispose" || property === "listPlugins") {
        return async () => {
          throw new Error("用户插件不能管理其他插件");
        };
      }
      const value = Reflect.get(target, property, target);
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
