# 借鉴来源

tinyEditor 没有复制这些产品的代码，只吸收了成熟编辑器里已经被验证过的交互和扩展方式。

| 来源 | 借鉴点 |
| --- | --- |
| Typora | 单一文档视图、输入 Markdown 即时成格式、源码模式作为切换而非常驻分栏 |
| MarkText / Vditor / Milkdown | 基于实时渲染的 Markdown 编辑，而不是左右预览 |
| Obsidian | 本地文件、相对路径图片、`assets` 目录、插件开关、自定义 CSS |
| VS Code Markdown | 源码可随时打开、常见快捷键、最近文件 |
| TinyMCE / CKEditor | HTML 所见即所得、工具栏命令、源码切换；脚本先改成不执行的形式，保存时再还原；未改动的块尽量保留原标记 |
| Toast UI Editor | Markdown 与所见即所得之间可切换 |
| DeepSeek Harness / Cordis | 插件、服务、事件、可逆副作用、配置组装 |
| Mermaid / PlantUML | 用代码块描述图表，正文中直接显示渲染结果 |
| Electron 安全清单 | `contextIsolation`、进程沙箱、CSP、限制导航、校验 IPC 发送方和参数 |
| VS Code | 不把原始文件 API 交给不可信页面；本地资源按文档实际需要的类型和目录授权 |
| Obsidian | 第三方插件默认需要用户确认后再启用；插件能做的事要在文档里说清楚 |

没有采用 VS Code 的独立扩展进程，也没有采用完整的权限系统。Obsidian 也说明，在同一页面里很难真正限制插件。tinyEditor 只做一层轻量限制：用户插件拿不到原始文件读写和插件安装接口，新安装的第三方插件默认禁用。
