# tinyEditor 架构

tinyEditor 采用「小内核 + 扁平插件」结构。内核只负责加载插件、提供服务、分发事件和回收副作用；编辑能力全部由插件实现。

## 为什么这样拆

DeepSeek Harness / Cordis 的核心经验是：

- 一切皆插件，没有需要打补丁的特权核心
- 插件通过 `inject` 声明依赖，而不是互相 import 实现
- 注册是可逆副作用，卸载插件时自动撤销
- 运行中的应用是一棵由配置组装的插件树

tinyEditor 保留这些规则，但把实现收成一个很小的内核（`src/kernel.ts`），避免再叠一层沉重框架。模块也保持扁平：`src/plugins/*.ts` 一个功能一个文件。

## 启动过程

1. Electron 主进程创建窗口，开启上下文隔离和进程沙箱，拦截非本地网络请求，并校验 IPC 发送方
2. 首次启动时，把随附插件安装到用户目录
3. 渲染进程读取用户配置，先加载核心插件，再加载已安装的功能插件
4. 渲染进程启动时只领取一次桌面桥接；随后加载的用户插件拿不到完整桌面能力，运行失败也不会中断编辑器
5. `workspace` 打开欢迎文档或命令行传入的文件

## 服务

| 服务 | 提供者 | 作用 |
| --- | --- | --- |
| `host` | host | 打开/保存、最近文件、用户配置、用户插件 |
| `config` | 启动器 | 主题、快捷键、插件开关 |
| `commands` | commands | 命令注册与执行 |
| `ui` | shell | 标题栏、工具栏、编辑区、状态栏 |
| `workspace` | workspace | 当前文档、格式、源码/所见即所得切换 |
| `markdown` | markdown | TipTap Markdown 编辑器 |
| `html` | html | HTML 页面直接编辑 |
| `diagrams` | diagrams | 图表渲染器注册表 |
| `theme` | theme | 主题与自定义 CSS |

## 事件

- `document/open` `document/change` `document/save`
- `document/before-serialize`
- `view/change`
- `image/pick` `diagram/insert`
- `plugin/loaded` `plugin/unloaded`
- `config/changed` `app/ready`

`waterfall` 用于改写保存内容一类的流水线；普通观察用 `emit`。

## 配置

核心插件列表在 `src/config.ts` 的 `defaultPluginEntries()`。功能插件以目录形式安装在用户插件目录。用户配置写在 Electron `userData/config.yml`，可覆盖主题、快捷键、自定义 CSS，以及 `disabledPlugins`。

## 性能

- 启动时不加载 Mermaid 和 PlantUML，只有文档里出现图表才加载本地渲染器
- PlantUML 标准库放在本地 `plantuml/stdlib`，本地 `!include` 相对当前文档读取
- HTML 编辑时把脚本和内联事件改成惰性形式，保存时再还原脚本属性和事件；图表预览会在序列化前去掉；未改动的顶层块尽量保留原标记；未修改则写回原文件
- 文档目录里只允许读取图片和 PlantUML include，不再开放任意同目录文件
- 正常使用不发起外网请求
- 图表渲染防抖，并按源码缓存 SVG
- 代码高亮使用 lowlight 的 common 语言集
- 图片以相对路径落盘，编辑期再解析为可显示地址
