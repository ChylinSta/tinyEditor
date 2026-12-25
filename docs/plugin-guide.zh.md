# tinyEditor 插件开发指南

功能以插件形式安装。应用本身只保留很小的核心：文件读写、窗口、命令和工作区。Markdown、HTML、图片、图表、主题、导出等都可以安装、卸载、启用或禁用。

所有安装都在本地完成，不访问网络。

## 在应用里管理插件

打开「插件」：

- 取消勾选：禁用，但不删除文件
- 卸载：从用户插件目录删除
- 安装：把已卸载的内置插件重新装回来
- 从文件夹安装：选择包含 `plugin.json` 的本地目录
- 从插件包安装：选择 `.zip` 或 `.tinyplugin`

安装或卸载后应用会重载。从文件夹或插件包新装的第三方插件默认禁用，确认来源后再勾选启用。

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

`plugin.json`：

```json
{
  "id": "my-plugin",
  "name": "我的插件",
  "version": "0.1.0",
  "description": "示例"
}
```

第三方插件需要 `index.js`。随应用提供的功能插件使用 `"builtin": "markdown"` 这样的字段，由应用加载对应实现。

插件 `id` 只能使用字母、数字、点、下划线和短横线，并且必须以字母或数字开头。安装时会拒绝跳出插件目录的路径、压缩包里的 `../` 条目，以及符号链接。第三方插件不能声明 `builtin`，也不能使用 `markdown`、`workspace`、`host` 这类保留名称。

## 插件对象

| 字段 | 说明 |
| --- | --- |
| `name` | 插件名 |
| `inject` | 依赖的服务名。全部就绪后才会启动 |
| `apply(ctx, config)` | 启动函数。可返回卸载函数 |

如果依赖的功能插件可能被卸载，请用 `ctx.tryGet()`，不要强制 `inject`。

## 上下文 API

- `ctx.get(name)` / `ctx.tryGet(name)`：读取服务
- `ctx.provide(name, value)`：注册服务，插件卸载时自动移除
- `ctx.on(event, listener)`：监听事件，卸载时自动移除
- `ctx.emit` / `ctx.waterfall`：分发事件
- `ctx.effect(disposer)`：登记可逆副作用

## 常用扩展点

- 注册命令：`ctx.get("commands").register(id, handler, title)`
- 读取当前文档：`ctx.get("workspace")`
- 操作 Markdown 编辑器：`ctx.tryGet("markdown")?.editor`
- 操作 HTML 编辑器：`ctx.tryGet("html")?.editor`
- 注册图表语言：`ctx.get("diagrams").register({ language, render })`
- 监听 `document/change`、`document/open`、`document/before-serialize`

## 离线要求

插件不要请求远程脚本、字体、图片或接口。应用会拦截非本地网络请求。图表渲染请使用已安装的本地 diagrams 插件。PlantUML 标准库和相对文档的本地 include 都在本机解析；远程 include 会在图表区域显示错误，而不会联网。

## 安全说明

用户插件在渲染进程中执行。启动时，应用只领取一次桌面桥接，之后页面上不再提供完整的 `window.tinyeditor`。用户插件拿到的上下文看不到原始服务表，也不能覆盖服务、加载或卸载插件。受限 host 只保留 `isDesktop` 和 `setTitle`。用户插件可以读取和保存当前文档，但不能打开其他路径、另存为、新建文档，也不能通过命令系统执行这些操作。第三方插件不能声明 `builtin`，也不能使用内置插件的保留 id。这不是独立进程。用户插件仍能改当前正在编辑的内容，所以只安装你信任的插件。

主进程只允许读取用户选中的文档，以及该文档目录下的图片和 PlantUML include。同目录里的其他文件不能读。写入仍限于用户选中的文档和图片资源。
