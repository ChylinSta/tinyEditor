import { dumpConfig, type AppConfig } from "../config";
import type { DesktopHost } from "../host";
import type { Plugin } from "../kernel";
import type { CommandService, UiService } from "../services";

export const settingsPlugin: Plugin = {
  name: "settings",
  inject: ["ui", "commands", "host", "workspace"],
  apply(ctx) {
    const ui = ctx.get<UiService>("ui");
    const commands = ctx.get<CommandService>("commands");
    const host = ctx.get<DesktopHost>("host");
    const config = ctx.get<AppConfig>("config");

    const open = async () => {
      const recent = await host.recent();
      ui.overlay.classList.remove("hidden");
      ui.overlay.innerHTML = `
        <div class="te-dialog">
          <h2>设置</h2>
          <label>主题
            <select id="te-theme">
              <option value="light">浅色</option>
              <option value="dark">深色</option>
              <option value="sepia">纸张</option>
            </select>
          </label>
          <label>图片保存位置
            <select id="te-image-folder">
              <option value="assets">文档旁 assets 文件夹</option>
              <option value="beside">与文档同一目录</option>
            </select>
          </label>
          <label>自定义 CSS
            <textarea id="te-css" rows="6"></textarea>
          </label>
          <fieldset>
            <legend>插件</legend>
            ${config.plugins
              .map(
                (plugin) => `
              <label class="te-check">
                <input type="checkbox" data-plugin="${plugin.id}" ${plugin.disabled ? "" : "checked"} />
                ${plugin.id}
              </label>`,
              )
              .join("")}
          </fieldset>
          <div class="te-recent">
            <strong>最近文件</strong>
            ${recent.map((item) => `<button data-recent="${item.path}">${item.name}</button>`).join("") || "<p>暂无</p>"}
          </div>
          <div class="te-dialog-actions">
            <button id="te-settings-save">保存并重载</button>
            <button id="te-settings-close">关闭</button>
          </div>
        </div>
      `;
      (ui.overlay.querySelector("#te-theme") as HTMLSelectElement).value = config.theme;
      (ui.overlay.querySelector("#te-image-folder") as HTMLSelectElement).value = config.imageFolder;
      (ui.overlay.querySelector("#te-css") as HTMLTextAreaElement).value = config.customCss;
      ui.overlay.querySelector("#te-settings-close")?.addEventListener("click", () => ui.overlay.classList.add("hidden"));
      ui.overlay.querySelector("#te-settings-save")?.addEventListener("click", async () => {
        config.theme = (ui.overlay.querySelector("#te-theme") as HTMLSelectElement).value;
        config.imageFolder = (ui.overlay.querySelector("#te-image-folder") as HTMLSelectElement).value as AppConfig["imageFolder"];
        config.customCss = (ui.overlay.querySelector("#te-css") as HTMLTextAreaElement).value;
        const disabled: string[] = [];
        ui.overlay.querySelectorAll<HTMLInputElement>("[data-plugin]").forEach((input) => {
          if (!input.checked && input.dataset.plugin && !["host", "shell", "workspace", "commands"].includes(input.dataset.plugin)) {
            disabled.push(input.dataset.plugin);
          }
        });
        config.disabledPlugins = disabled;
        config.plugins = config.plugins.map((plugin) => ({ ...plugin, disabled: disabled.includes(plugin.id) }));
        await host.writeUserConfig(dumpConfig(config));
        location.reload();
      });
      ui.overlay.querySelectorAll<HTMLButtonElement>("[data-recent]").forEach((button) => {
        button.addEventListener("click", () => {
          ui.overlay.classList.add("hidden");
          void commands.run("openPath", button.dataset.recent);
        });
      });
    };

    commands.register("settings", () => void open(), "设置");
    commands.register("openPath", (path) => ctx.get<{ openPath(path: string): Promise<void> }>("workspace").openPath(String(path)), "打开路径");
  },
};
