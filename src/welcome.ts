export const WELCOME_MARKDOWN = `# 欢迎使用 tinyEditor

这是一款类似 **Typora** 的所见即所得编辑器。直接在渲染后的文档里书写即可，Markdown 语法会即时变成格式。

## 快速上手

1. 输入 \`# \` 加空格，即可变成标题
2. 输入 \`**粗体**\`、\`*斜体*\`、\`~~删除线~~\`
3. 输入 \`- \` 创建无序列表，\`1. \` 创建有序列表，\`[ ] \` 创建任务
4. 输入 \`> \` 创建引用，输入三个反引号创建代码块
5. 使用顶部菜单打开或保存本地 \`.md\` / \`.html\` 文件
6. 粘贴或拖入图片；插入 \`\`\`mermaid 或 \`\`\`plantuml 代码块可离线预览
7. 打开「插件」可以安装、卸载或禁用功能

## 示例

> 写作应当直接面对成稿，而不是面对标记符号。

- [x] 支持 Markdown 所见即所得
- [x] 支持 HTML 页面直接编辑
- [ ] 打开一份自己的文档开始写

| 功能 | 快捷键 |
| --- | --- |
| 保存 | Ctrl / ⌘ + S |
| 打开 | Ctrl / ⌘ + O |
| 查找 | Ctrl / ⌘ + F |
| 源码 | Ctrl / ⌘ + / |

\`\`\`js
function hello(name) {
  console.log("你好，" + name);
}
hello("tinyEditor");
\`\`\`

\`\`\`mermaid
graph TD
  A[打开] --> B[编辑]
  B --> C[保存]
\`\`\`

---

开始写作吧。
`;

export const WELCOME_HTML_BODY = `<h1>HTML 所见即所得</h1>
<p>当前是 HTML 模式。你正在直接编辑渲染后的页面，而不是源码。</p>
<p>可以通过工具栏修改标题、加粗、列表和表格；也可以按 <code>Ctrl+/</code> 查看或修改底层 HTML。</p>
<ul>
  <li>打开本地 <code>.html</code> 文件后，页面样式会尽量保留</li>
  <li>保存时会写回完整 HTML 文档</li>
</ul>
<table>
  <thead>
    <tr><th>模式</th><th>说明</th></tr>
  </thead>
  <tbody>
    <tr><td>所见即所得</td><td>直接编辑页面</td></tr>
    <tr><td>源码</td><td>编辑 HTML 文本</td></tr>
  </tbody>
</table>`;
