const BLOCKED_TAGS = ["script", "iframe", "object", "embed", "link"];

export function sanitizeHtmlForEditing(source: string): string {
  const parser = new DOMParser();
  const doc = parser.parseFromString(source, "text/html");

  for (const tag of BLOCKED_TAGS) {
    doc.querySelectorAll(tag).forEach((node) => node.remove());
  }

  doc.querySelectorAll("*").forEach((element) => {
    for (const attr of [...element.attributes]) {
      const name = attr.name.toLowerCase();
      const value = attr.value.trim().toLowerCase();
      if (name.startsWith("on") || value.startsWith("javascript:")) {
        element.removeAttribute(attr.name);
      }
    }
  });

  const doctype = doc.doctype ? "<!DOCTYPE html>" : "<!DOCTYPE html>";
  return `${doctype}\n${doc.documentElement.outerHTML}`;
}

export function stripEditorChrome(root: ParentNode): void {
  root.querySelectorAll("[data-tinyeditor-chrome], .te-diagram").forEach((node) => node.remove());
  root.querySelectorAll(".te-diagram-hidden").forEach((node) => {
    node.classList.remove("te-diagram-hidden");
    if (!node.getAttribute("class")) node.removeAttribute("class");
  });
}

const SVG_BLOCKED_TAGS = ["script", "foreignObject", "iframe", "object", "embed", "link"];

export function sanitizeSvg(svg: string): string {
  const parser = new DOMParser();
  const doc = parser.parseFromString(svg, "image/svg+xml");
  const root = doc.documentElement;
  if (!root || root.querySelector("parsererror") || root.nodeName.toLowerCase() !== "svg") {
    return "";
  }

  for (const tag of SVG_BLOCKED_TAGS) {
    root.querySelectorAll(tag).forEach((node) => node.remove());
  }

  root.querySelectorAll("*").forEach((element) => {
    for (const attr of [...element.attributes]) {
      const name = attr.name.toLowerCase();
      const value = attr.value.trim().toLowerCase();
      if (name.startsWith("on") || value.startsWith("javascript:")) {
        element.removeAttribute(attr.name);
      }
    }
  });

  for (const attr of [...root.attributes]) {
    const name = attr.name.toLowerCase();
    const value = attr.value.trim().toLowerCase();
    if (name.startsWith("on") || value.startsWith("javascript:")) {
      root.removeAttribute(attr.name);
    }
  }

  return root.outerHTML;
}
