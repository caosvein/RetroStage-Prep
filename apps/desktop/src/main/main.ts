import { app, BrowserWindow } from "electron";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

// RetroStage Prep — Electron main process (RSP-1B shell only).
//
// Security baseline: contextIsolation on, nodeIntegration off, sandboxed
// renderer, no IPC channels registered. In development the window loads the
// Vite dev server (VITE_DEV_SERVER_URL); in production it loads the built
// renderer's index.html from disk.

const __dirname = dirname(fileURLToPath(import.meta.url));
const devServerUrl = process.env.VITE_DEV_SERVER_URL;

function createMainWindow(): void {
  const window = new BrowserWindow({
    width: 1024,
    height: 720,
    title: "RetroStage Prep",
    webPreferences: {
      preload: join(__dirname, "preload.cjs"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  if (devServerUrl) {
    void window.loadURL(devServerUrl);
  } else {
    void window.loadFile(join(__dirname, "..", "renderer", "index.html"));
  }
}

void app.whenReady().then(() => {
  createMainWindow();

  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createMainWindow();
    }
  });
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") {
    app.quit();
  }
});
