import { dumpConfig, type AppConfig } from "../config";
import type { DesktopHost, InstalledPlugin } from "../host";
import type { Plugin } from "../kernel";
import type { CommandService, UiService } from "../services";

export const pluginsPlugin: Plugin = {
  name: "plugins",
  inject: ["ui", "commands", "host"],
  apply(ctx) {
    const ui = ctx.get<UiService>("ui");
    const commands = ctx.get<CommandService>("commands");
    const host = ctx.get<DesktopHost>("host");
    const config = ctx.get<AppConfig>("config");

    const open = async () => {
      const installed = await host.listInstalledPlugins();
      const catalog = await host.listCatalogPlugins();
      const installedIds = new Set(installed.map((item) => item.id));
      ui.overlay.classList.remove("hidden");
      ui.overlay.innerHTML = `
        <div class="te-dialog te-plugin-manager">
          <h2>插件管理</h2>
          <p class="te-muted">功能以插件形式提供。安装、卸载和启用都在本地完成，不访问网络。新安装的第三方插件默认禁用，确认来源后再启用。</p>
          <div class="te-plugin-actions">
            <button id="te-install-folder">从文件夹安装</button>
            <button id="te-install-package">从插件包安装</button>
          </div>
          <h3>已安装</h3>
          <div class="te-plugin-list">
            ${installed.map((plugin) => pluginRow(plugin, config.disabledPlugins.includes(plugin.id))).join("") || "<p>还没有安装功能插件。</p>"}
          </div>
          <h3>可安装的内置插件</h3>
          <div class="te-plugin-list">
            ${catalog
              .filter((plugin) => !installedIds.has(plugin.id))
              .map(
                (plugin) => `
                <div class="te-plugin-row">
                  <div>
                    <strong>${escapeHtml(plugin.name)}</strong>
                    <div class="te-muted">${escapeHtml(plugin.description || plugin.id)}</div>
                  </div>
                  <button data-reinstall="${plugin.id}">安装</button>
                </div>`,
              )
              .join("") || "<p>内置插件都已安装。</p>"}
          </div>
          <div class="te-dialog-actions">
            <button id="te-plugins-close">关闭</button>
          </div>
        </div>
      `;

      ui.overlay.querySelector("#te-plugins-close")?.addEventListener("click", () => ui.overlay.classList.add("hidden"));
      ui.overlay.querySelector("#te-install-folder")?.addEventListener("click", async () => {
        const result = await host.installPluginFromFolder();
        if (result) await finishInstall(result);
      });
      ui.overlay.querySelector("#te-install-package")?.addEventListener("click", async () => {
        const result = await host.installPluginFromPackage();
        if (result) await finishInstall(result);
      });
      ui.overlay.querySelectorAll<HTMLInputElement>("[data-enable]").forEach((input) => {
        input.addEventListener("change", async () => {
          const id = input.dataset.enable || "";
          const plugin = installed.find((item) => item.id === id);
          if (input.checked && plugin && !plugin.builtin) {
            const ok = window.confirm(`启用插件“${plugin.name}”？它会在编辑器中运行，请只启用你信任的插件。`);
            if (!ok) {
              input.checked = false;
              return;
            }
          }
          const disabled = new Set(config.disabledPlugins);
          if (input.checked) disabled.delete(id);
          else disabled.add(id);
          config.disabledPlugins = [...disabled];
          await host.writeUserConfig(dumpConfig(config));
          location.reload();
        });
      });
      ui.overlay.querySelectorAll<HTMLButtonElement>("[data-uninstall]").forEach((button) => {
        button.addEventListener("click", async () => {
          const id = button.dataset.uninstall || "";
          await host.uninstallPlugin(id);
          config.disabledPlugins = config.disabledPlugins.filter((item) => item !== id);
          await host.writeUserConfig(dumpConfig(config));
          location.reload();
        });
      });
      ui.overlay.querySelectorAll<HTMLButtonElement>("[data-reinstall]").forEach((button) => {
        button.addEventListener("click", async () => {
          await host.installCatalogPlugin(button.dataset.reinstall || "");
          location.reload();
        });
      });
    };

    commands.register("plugins", () => void open(), "插件管理");

    async function finishInstall(plugin: InstalledPlugin) {
      if (!plugin.builtin && !config.disabledPlugins.includes(plugin.id)) {
        config.disabledPlugins = [...config.disabledPlugins, plugin.id];
        await host.writeUserConfig(dumpConfig(config));
        sessionStorage.setItem("tinyeditor:notice", `插件“${plugin.name}”已安装，默认未启用。确认来源后请在插件管理中勾选启用。`);
      }
      location.reload();
    }
  },
};

function pluginRow(plugin: InstalledPlugin, disabled: boolean): string {
  return `
    <div class="te-plugin-row">
      <div>
        <strong>${escapeHtml(plugin.name)}</strong>
        <div class="te-muted">${escapeHtml(plugin.description || plugin.id)} · ${escapeHtml(plugin.version)}</div>
      </div>
      <label class="te-check"><input type="checkbox" data-enable="${plugin.id}" ${disabled ? "" : "checked"} /> 启用</label>
      <button data-uninstall="${plugin.id}">卸载</button>
    </div>
  `;
}

function escapeHtml(value: string): string {
  return value.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;");
}
