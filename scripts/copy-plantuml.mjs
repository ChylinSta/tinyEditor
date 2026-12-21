import { copyFileSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const source = join(root, "node_modules", "@plantuml", "core");
const target = join(root, "public", "plantuml");

mkdirSync(target, { recursive: true });
for (const file of ["viz-global.js", "themes.js"]) {
  copyFileSync(join(source, file), join(target, file));
}
