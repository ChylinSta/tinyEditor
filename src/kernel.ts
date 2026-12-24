export type Disposer = () => void | Promise<void>;

export type PluginApply = (ctx: Context, config: Record<string, unknown>) => void | Disposer | Promise<void | Disposer>;

export interface Plugin {
  name: string;
  inject?: string[];
  apply: PluginApply;
}

export interface PluginEntry {
  id: string;
  plugin: string;
  disabled?: boolean;
  config?: Record<string, unknown>;
}

type Listener = (...args: unknown[]) => unknown;

interface Fiber {
  id: string;
  plugin: Plugin;
  disposers: Disposer[];
  active: boolean;
}

export class Context {
  readonly #services = new Map<string, unknown>();
  private readonly listeners = new Map<string, Listener[]>();
  private readonly fibers = new Map<string, Fiber>();
  private current: Fiber | null = null;
  readonly logger = {
    info: (...args: unknown[]) => console.info("[tinyEditor]", ...args),
    warn: (...args: unknown[]) => console.warn("[tinyEditor]", ...args),
    error: (...args: unknown[]) => console.error("[tinyEditor]", ...args),
  };

  hasService(name: string): boolean {
    return this.#services.has(name);
  }

  get<T>(name: string): T {
    if (!this.#services.has(name)) {
      throw new Error(`服务未就绪: ${name}`);
    }
    return this.#services.get(name) as T;
  }

  tryGet<T>(name: string): T | undefined {
    return this.#services.get(name) as T | undefined;
  }

  provide<T>(name: string, value: T): void {
    this.#services.set(name, value);
    this.effect(() => {
      if (this.#services.get(name) === value) this.#services.delete(name);
    });
  }

  effect(disposer: Disposer): void {
    if (this.current) this.current.disposers.push(disposer);
  }

  on(event: string, listener: Listener): Disposer {
    const list = this.listeners.get(event) ?? [];
    list.push(listener);
    this.listeners.set(event, list);
    const off = () => {
      const current = this.listeners.get(event);
      if (!current) return;
      this.listeners.set(
        event,
        current.filter((item) => item !== listener),
      );
    };
    this.effect(off);
    return off;
  }

  emit(event: string, ...args: unknown[]): void {
    for (const listener of [...(this.listeners.get(event) ?? [])]) {
      listener(...args);
    }
  }

  async serial(event: string, ...args: unknown[]): Promise<void> {
    for (const listener of [...(this.listeners.get(event) ?? [])]) {
      await listener(...args);
    }
  }

  waterfall<T>(event: string, value: T, ...args: unknown[]): T {
    const chain = [...(this.listeners.get(event) ?? [])];
    const run = (index: number, current: T): T => {
      const listener = chain[index];
      if (!listener) return current;
      return listener(current, ...args, (nextValue: T = current) => run(index + 1, nextValue)) as T;
    };
    return run(0, value);
  }

  async plugin(id: string, plugin: Plugin, config: Record<string, unknown> = {}): Promise<void> {
    if (this.fibers.has(id)) await this.unload(id);
    for (const dep of plugin.inject ?? []) {
      if (!this.#services.has(dep)) {
        throw new Error(`插件 ${plugin.name} 缺少依赖: ${dep}`);
      }
    }
    const fiber: Fiber = { id, plugin, disposers: [], active: true };
    this.fibers.set(id, fiber);
    const previous = this.current;
    this.current = fiber;
    try {
      const result = await plugin.apply(this, config);
      if (typeof result === "function") fiber.disposers.push(result);
    } catch (error) {
      this.current = previous;
      await this.unload(id);
      throw error;
    }
    this.current = previous;
    this.emit("plugin/loaded", id);
  }

  async unload(id: string): Promise<void> {
    const fiber = this.fibers.get(id);
    if (!fiber) return;
    fiber.active = false;
    this.fibers.delete(id);
    for (const dispose of fiber.disposers.reverse()) {
      await dispose();
    }
    this.emit("plugin/unloaded", id);
  }

  listPlugins(): string[] {
    return [...this.fibers.keys()];
  }

  async dispose(): Promise<void> {
    for (const id of [...this.fibers.keys()].reverse()) {
      await this.unload(id);
    }
  }
}

export async function loadPluginTree(
  ctx: Context,
  entries: PluginEntry[],
  resolve: (name: string) => Plugin | Promise<Plugin>,
): Promise<void> {
  const pending = [];
  for (const entry of entries.filter((item) => !item.disabled)) {
    pending.push({ entry, plugin: await resolve(entry.plugin) });
  }

  while (pending.length) {
    const index = pending.findIndex(({ plugin }) => (plugin.inject ?? []).every((dep) => ctx.hasService(dep)));
    if (index === -1) {
      const leftover = pending.map(({ entry }) => entry.id).join(", ");
      throw new Error(`无法解析插件依赖: ${leftover}`);
    }
    const next = pending.splice(index, 1)[0];
    if (!next) break;
    await ctx.plugin(next.entry.id, next.plugin, next.entry.config ?? {});
  }
}
