# tinyEditor

tinyEditor 是一款类似 Typora 的桌面编辑器，用来所见即所得地编写 Markdown 和 HTML。文档直接在渲染结果上修改，源码模式可随时打开。应用采用简单的插件架构：内核只负责组装插件，Markdown、HTML、图片、图表、主题、导出等都是插件。

## 安装

需要 Node.js 22 或更高版本。

```sh
git clone https://github.com/ChylinSta/tinyEditor.git
cd tinyEditor
npm install
```

## 运行

开发模式（先启动页面，再打开 Electron 窗口）：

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
- 插入 `mermaid` 或 `plantuml` 代码块后，正文中会显示渲染结果；点击图表可回到源码。
- 「设置」里可以切换主题、自定义 CSS、开关插件，并查看最近文件。
- 「导出 HTML」可将当前 Markdown 存成独立 HTML。

## 测试

```sh
npm test
```

## 插件

内置功能都以插件形式加载，见 [架构说明](docs/architecture.zh.md)。编写和安装第三方插件见 [插件开发指南](docs/plugin-guide.zh.md)。借鉴来源见 [references.zh.md](docs/references.zh.md)。

用户插件目录：

- Linux: `~/.config/tinyEditor/plugins`（实际路径以 Electron `userData` 为准）
- 也可在设置中禁用插件

## 已知限制

- HTML 编辑会去掉 `<script>` 和内联事件，避免打开来路不明的页面时执行脚本。
- PlantUML 默认通过公共渲染服务生成图片，需要网络。
- 超大文档可以编辑，但首次渲染复杂 Mermaid 图表时会稍慢。
- 当前以源码方式运行 Electron，尚未提供各平台安装包。
