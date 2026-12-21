# tinyEditor 插件开发指南

第三方插件是一个目录，至少包含 `index.js`。把它放到应用用户目录的 `plugins/` 下即可。开发时，仓库里的 `plugins/hello-tiny` 会在首次启动时复制到该目录。

## 最小插件

```js
export default {
  name: "my-plugin",
  inject: ["commands", "ui"],
  apply(ctx) {
    const commands = ctx.get("commands");
    const ui = ctx.get("ui");
    commands.register("my.hello", () => ui.toast("你好"), "打招呼");
    ctx.on("document/save", () => ui.toast("已保存"));
  },
};
```

可选的 `plugin.json`：

```json
{
  "name": "my-plugin",
  "version": "0.1.0",
  "description": "示例"
}
```

## 插件对象

| 字段 | 说明 |
| --- | --- |
| `name` | 插件名 |
| `inject` | 依赖的服务名。全部就绪后才会启动 |
| `apply(ctx, config)` | 启动函数。可返回卸载函数 |

`config` 来自用户配置里该插件的 `pluginConfig`。

## 上下文 API

- `ctx.get(name)` / `ctx.tryGet(name)`：读取服务
- `ctx.provide(name, value)`：注册服务，插件卸载时自动移除
- `ctx.on(event, listener)`：监听事件，卸载时自动移除
- `ctx.emit` / `ctx.waterfall`：分发事件
- `ctx.effect(disposer)`：登记可逆副作用

不要在插件卸载后继续持有 DOM 监听或定时器；把清理函数交给 `ctx.effect` 或 `apply` 的返回值。

## 常用扩展点

- 注册命令：`ctx.get("commands").register(id, handler, title)`
- 读取当前文档：`ctx.get("workspace")`
- 操作 Markdown 编辑器：`ctx.get("markdown").editor`
- 操作 HTML 编辑器：`ctx.get("html").editor`
- 注册图表语言：`ctx.get("diagrams").register({ language, render })`
- 监听 `document/change`、`document/open`、`document/before-serialize`

## 启用、禁用与配置

打开「设置」，取消勾选即可禁用插件。核心插件 `host`、`shell`、`workspace`、`commands` 不能关闭。

用户配置示例：

```yaml
theme: dark
customCss: |
  .te-prose { font-size: 17px; }
disabledPlugins:
  - diagrams
pluginConfig:
  diagrams:
    plantuml: false
keys:
  save: Mod-s
```

保存后应用会重载插件树。

## 安全说明

用户插件在渲染进程中执行，拥有编辑器上下文能力。只安装你信任的插件。
