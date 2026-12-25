export default {
  name: "hello-tiny",
  inject: ["commands", "ui"],
  apply(ctx) {
    const ui = ctx.get("ui");
    const commands = ctx.get("commands");
    commands.register("hello.insertDate", () => {
      const text = new Date().toLocaleString("zh-CN");
      const workspace = ctx.tryGet("workspace");
      if (workspace?.format === "html") {
        ctx.tryGet("html")?.editor?.insertHtml(`<span>${text}</span>`);
      } else {
        ctx.tryGet("markdown")?.editor?.chain().focus().insertContent(text).run();
      }
      ui.toast("已插入日期");
    }, "插入日期");
    ui.toast("hello-tiny 插件已加载");
  },
};
