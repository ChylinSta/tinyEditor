# tinyEditor

tinyEditor 是一款类似 Typora 的桌面编辑器，用来所见即所得地编写 Markdown 和 HTML。文档直接在渲染结果上修改，源码模式可随时打开。应用完全离线运行，功能以插件形式安装。

## 安装

需要 Node.js 22 或更高版本。

```sh
git clone https://github.com/ChylinSta/tinyEditor.git
cd tinyEditor
npm install
```

## 运行

开发模式：

```sh
npm run electron:dev
```

构建后运行：

```sh
npm run build
npm start
```

也可以把要打开的文件路径传给 Electron：

```sh
npm start -- ./notes.md
```

## 使用

- 直接在页面中输入。`# `、`**粗体**`、`- `、`> `、代码围栏、表格等会变成对应格式。
- 打开或保存本地 `.md` / `.html` 文件，使用系统原生对话框。
- `Ctrl+/` 切换源码。
- `Ctrl+F` 查找，`Ctrl+S` 保存，`Ctrl+O` 打开。
- 粘贴、拖入或点击「图片」插入图片。已保存的文档会把图片放到旁边的 `assets/` 目录。
- 插入 `mermaid` 或 `plantuml` 代码块后，正文中会显示本地渲染结果。PlantUML 标准库已随应用提供，本地 `!include` 相对当前文档解析。
- 「插件」里可以安装、卸载、启用或禁用功能插件。
- 「设置」里可以切换主题、自定义 CSS，并查看最近文件。
- 「导出 HTML」可将当前 Markdown 存成独立 HTML。

## 离线

正常使用时，应用不会访问网络：

- Mermaid 和 PlantUML 都在本机渲染
- 图片从本地文件读取
- 不加载 CDN、远程字体或在线更新
- Electron 会拦截非本地请求

远程图片链接不会被下载。PlantUML 的远程 `!include` 不会访问网络，图表区域会显示无法离线加载的说明。

`npm install` 会下载并缓存 PlantUML 标准库，之后渲染不再联网。

打开 HTML 时，`<script>` 和内联事件会保留在文档中，但不会在编辑器里执行。`type="module"` 等脚本属性在打开、编辑和保存后仍会保留。未修改就保存时，文件内容保持原样。图表预览只显示在编辑器里，不会写进保存后的 HTML。

主进程只允许读写用户选中的文档、文档目录下的图片和 PlantUML include，以及应用自己的配置和插件目录。桌面桥接只在启动时领取一次，用户插件拿不到完整桌面能力；新安装的第三方插件默认禁用。未保存内容会留下恢复草稿，关闭或切换文件时会提示。

借鉴了 Electron 安全清单、VS Code 的本地资源范围、Obsidian 的插件启用方式，以及 TinyMCE / CKEditor 对脚本和未改动 HTML 的保留方式。详见 [借鉴来源](docs/references.zh.md)。

## 测试

```sh
npm test
```

## 插件

内核只负责组装插件。Markdown、HTML、图片、图表、主题、导出等都是可安装插件。第一次启动时，应用会把随附插件安装到用户目录。之后可以在「插件」中卸载，或从本地文件夹 / `.zip` / `.tinyplugin` 安装。

详见 [架构说明](docs/architecture.zh.md)、[插件开发指南](docs/plugin-guide.zh.md) 和 [借鉴来源](docs/references.zh.md)。

## 已知限制

- 真正的远程 PlantUML `!include` 无法离线获取，图表区域会给出明确提示。
- HTML 所见即所得编辑后，未改动的顶层块会尽量保留原标记；被编辑的块仍可能被浏览器改写空白。未编辑直接保存则保持原文件。
- 超大文档可以编辑，但首次渲染复杂图表时会稍慢。
- 当前以源码方式运行 Electron，尚未提供各平台安装包。
