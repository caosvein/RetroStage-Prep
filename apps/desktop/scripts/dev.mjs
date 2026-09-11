// RetroStage Prep desktop shell — local development orchestration.
//
// Starts the Vite renderer dev server, waits for it to become reachable,
// then launches the already-compiled Electron main process pointed at that
// dev server. Hand-written instead of adding `concurrently` / `wait-on` as
// dependencies just to orchestrate two processes.

import { spawn } from "node:child_process";
import { setTimeout as delay } from "node:timers/promises";

const DEV_SERVER_URL = "http://localhost:5173";
const READY_TIMEOUT_MS = 30_000;
const POLL_INTERVAL_MS = 300;

async function waitForDevServer(url, timeoutMs) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      await fetch(url);
      return;
    } catch {
      // Dev server not accepting connections yet — keep polling.
    }
    await delay(POLL_INTERVAL_MS);
  }
  throw new Error(
    `Vite dev server did not become reachable at ${url} within ${timeoutMs}ms.`,
  );
}

// On Windows, pnpm-installed CLIs resolve to .cmd shims that require the
// shell option. Node 24+ deprecates (DEP0190) passing shell:true together
// with a separate args array, so the full command line is built as one
// string instead. Every argument here is a fixed literal (never user
// input), so no additional escaping is required.
function spawnCli(command, args) {
  if (process.platform === "win32") {
    return spawn([command, ...args].join(" "), { stdio: "inherit", shell: true });
  }
  return spawn(command, args, { stdio: "inherit" });
}

async function main() {
  const vite = spawnCli("vite", ["--port", "5173", "--strictPort"]);
  let viteExitCode = null;
  vite.on("exit", (code) => {
    viteExitCode = code;
  });

  try {
    await waitForDevServer(DEV_SERVER_URL, READY_TIMEOUT_MS);
  } catch (error) {
    console.error(String(error));
    vite.kill();
    process.exitCode = 1;
    return;
  }

  if (viteExitCode !== null) {
    process.exitCode = viteExitCode || 1;
    return;
  }

  const electron = process.platform === "win32"
    ? spawn("electron .", {
        stdio: "inherit",
        shell: true,
        env: { ...process.env, VITE_DEV_SERVER_URL: DEV_SERVER_URL },
      })
    : spawn("electron", ["."], {
        stdio: "inherit",
        env: { ...process.env, VITE_DEV_SERVER_URL: DEV_SERVER_URL },
      });

  const shutdown = () => {
    vite.kill();
    electron.kill();
  };
  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);

  electron.on("exit", (code) => {
    vite.kill();
    process.exitCode = code ?? 0;
  });
}

await main();
