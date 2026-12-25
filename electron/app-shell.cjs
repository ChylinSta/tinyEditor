function isAppEntryUrl(url, isDev = false) {
  try {
    const parsed = new URL(url);
    if (isDev) {
      return parsed.origin === "http://127.0.0.1:5173" && (parsed.pathname === "/" || parsed.pathname === "/index.html");
    }
    return (
      parsed.protocol === "tinyeditor:" &&
      parsed.host === "app" &&
      (parsed.pathname === "/index.html" || parsed.pathname === "/" || parsed.pathname === "")
    );
  } catch {
    return false;
  }
}

function saveDialogFilters(defaultName) {
  const html = /\.html?$/i.test(String(defaultName ?? ""));
  const markdown = { name: "Markdown", extensions: ["md", "markdown"] };
  const htmlFilter = { name: "HTML", extensions: ["html", "htm"] };
  return html ? [htmlFilter, markdown] : [markdown, htmlFilter];
}

module.exports = {
  isAppEntryUrl,
  saveDialogFilters,
};
