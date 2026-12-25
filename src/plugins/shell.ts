import type { Plugin } from "../kernel";
import type { CommandService, UiService } from "../services";
import type { DesktopHost } from "../host";

export const shellPlugin: Plugin = {
  name: "shell",
  inject: ["commands", "host"],
  apply(ctx) {
    const commands = ctx.get<CommandService>("commands");
    const host = ctx.get<DesktopHost>("host");
    const root = document.querySelector<HTMLElement>("#app");
    if (!root) throw new Error("缺少 #app");

    root.innerHTML = `
      <div class="te-shell">
        <header class="te-titlebar">
          <div class="te-brand">tinyEditor</div>
          <div class="te-title" id="te-title">未命名.md</div>
          <div class="te-title-actions">
            <button data-cmd="open">打开</button>
            <button data-cmd="save">保存</button>
            <button data-cmd="toHtml">HTML</button>
            <button data-cmd="toMarkdown">Markdown</button>
            <button data-cmd="source">源码</button>
            <button data-cmd="plugins">插件</button>
            <button data-cmd="settings">设置</button>
          </div>
        </header>
        <div class="te-toolbar" id="te-toolbar"></div>
        <main class="te-main">
          <div class="te-page">
            <div id="te-editor" class="te-editor"></div>
            <textarea id="te-source" class="te-source hidden" spellcheck="false"></textarea>
          </div>
        </main>
        <footer class="te-status">
          <span id="te-status-left">就绪</span>
          <span id="te-status-right">Markdown</span>
        </footer>
        <div id="te-overlay" class="te-overlay hidden"></div>
      </div>
    `;

    const ui: UiService = {
      root,
      title: root.querySelector("#te-title")!,
      toolbar: root.querySelector("#te-toolbar")!,
      editorHost: root.querySelector("#te-editor")!,
      source: root.querySelector("#te-source")!,
      statusLeft: root.querySelector("#te-status-left")!,
      statusRight: root.querySelector("#te-status-right")!,
      overlay: root.querySelector("#te-overlay")!,
      toast(message: string) {
        ui.statusLeft.textContent = message;
      },
    };
    ctx.provide("ui", ui);
    const notice = sessionStorage.getItem("tinyeditor:notice");
    if (notice) {
      sessionStorage.removeItem("tinyeditor:notice");
      ui.toast(notice);
    }

    root.querySelectorAll<HTMLButtonElement>("[data-cmd]").forEach((button) => {
      button.addEventListener("click", () => void commands.run(button.dataset.cmd || ""));
    });

    host.onMenuCommand?.((command) => {
      void commands.run(command);
    });
  },
};
