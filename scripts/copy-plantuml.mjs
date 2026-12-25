import { copyFileSync, existsSync, mkdirSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const source = join(root, "node_modules", "@plantuml", "core");
const stdlib = join(root, "vendor", "plantuml-stdlib");
const target = join(root, "public", "plantuml");
const stdlibTarget = join(target, "stdlib");

mkdirSync(stdlibTarget, { recursive: true });
for (const file of ["viz-global.js", "themes.js", "emoji.js", "openiconic.js"]) {
  copyFileSync(join(source, file), join(target, file));
}
if (existsSync(stdlib)) {
  for (const file of readdirSync(stdlib)) {
    if (file.endsWith(".min.js")) copyFileSync(join(stdlib, file), join(stdlibTarget, file));
  }
}
