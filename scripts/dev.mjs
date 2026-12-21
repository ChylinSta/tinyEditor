import { spawn } from "node:child_process";

const vite = spawn("npx", ["vite", "--host", "127.0.0.1", "--port", "5173"], {
  stdio: "inherit",
  shell: true,
});

const wait = async () => {
  for (let i = 0; i < 50; i += 1) {
    try {
      const response = await fetch("http://127.0.0.1:5173");
      if (response.ok) return;
    } catch {
      // retry
    }
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
  throw new Error("Vite 启动超时");
};

await wait();
const electron = spawn("npx", ["electron", "."], {
  stdio: "inherit",
  shell: true,
  env: { ...process.env, TINYEDITOR_DEV: "1" },
});

const shutdown = () => {
  vite.kill();
  electron.kill();
  process.exit(0);
};
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
electron.on("exit", shutdown);
