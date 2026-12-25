import { createWriteStream, existsSync, mkdirSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { pipeline } from "node:stream/promises";
import { fileURLToPath } from "node:url";
import { execFileSync } from "node:child_process";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const target = join(root, "vendor", "plantuml-stdlib");
const marker = join(target, "c4.min.js");
const version = "1.2026.10";
const url = `https://github.com/plantuml/plantuml/releases/download/v${version}/js-plantuml-${version}.zip`;

if (existsSync(marker)) {
  process.exit(0);
}

mkdirSync(target, { recursive: true });
const zipPath = join(target, "js-plantuml.zip");
const response = await fetch(url);
if (!response.ok || !response.body) {
  throw new Error(`无法下载 PlantUML 标准库: ${response.status}`);
}
await pipeline(response.body, createWriteStream(zipPath));
execFileSync("unzip", ["-o", zipPath, "*.min.js", "-d", target], { stdio: "inherit" });

const files = readdirSync(target).filter((name) => name.endsWith(".min.js"));
if (!files.includes("c4.min.js")) {
  throw new Error("PlantUML 标准库缺少 c4.min.js");
}
