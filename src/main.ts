import { bootApp } from "./boot";
import "./style.css";
import "highlight.js/styles/github.css";

const root = document.querySelector<HTMLDivElement>("#app");
if (!root) {
  throw new Error("找不到应用根节点");
}

bootApp().catch((error) => {
  root.innerHTML = `<pre class="te-boot-error">启动失败：${error instanceof Error ? error.message : String(error)}</pre>`;
});
