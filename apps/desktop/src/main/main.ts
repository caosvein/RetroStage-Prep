import { app, BrowserWindow, session } from "electron";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

import { startIntakeInspectionCandidate } from "@retrostage-prep/intake";

import { HeavyJobCoordinator } from "./heavy-job-coordinator.ts";
import { registerPreviewIpc } from "./preview-ipc.ts";
import { PreviewSubsetPruneCoordinator } from "./preview-subset-prune-coordinator.ts";
import { registerPreviewSubsetPruneIpc } from "./preview-subset-prune-ipc.ts";
import {
  decideNavigation,
  decidePermissionCheck,
  decidePermissionRequest,
  decideWindowOpen,
} from "./security-policy.ts";
import type { AppLocation } from "./security-policy.ts";

// RetroStage Prep — Electron main process (RSP-2A hardened shell).
//
// Security baseline (RSP-1B) plus the RSP-2A default-deny Electron boundary
// (Source 14): contextIsolation on, nodeIntegration off, sandboxed
// renderer, webview tag disabled, web security on, insecure content
// disallowed, no privileged browser permission granted, no renderer-
// created popup window, and top-level navigation restricted to the
// application's own loaded location. The decision logic behind the
// navigation/permission/window-open behavior wired up below lives in
// ./security-policy.ts as small, pure, independently testable functions.
//
// RSP-5 step 6 (minimal desktop UI flow) adds exactly one narrow, typed
// IPC channel pair (see ./preview-ipc.ts's own doc comment for the full
// message/event shapes): the renderer may request a heavy GLB/glTF
// import (which shows a native file-open dialog in THIS process --
// Source 14 §3, a renderer never supplies its own filesystem path) and
// cancel one, and this process pushes back either a stageable preview
// snapshot or a human-readable refusal reason. This supersedes the
// "no IPC channels registered" claim this comment made through RSP-5
// step 5.
//
// CSP: Source 14 identifies Content Security Policy as part of the
// Electron security direction, but this slice does not add one. The
// current renderer is served two different ways (the Vite dev server in
// development, a file:// document in production), and neither a
// development-workflow-safe CSP nor a correct production CSP can be
// designed for both without a separate, focused build change (Vite's dev
// server relies on allowances — e.g. eval-based HMR transforms — that a
// meaningfully strict CSP must not blanket-permit). Adding a CSP now would
// mean either a fake/broad policy (explicitly disallowed for this task) or
// a policy that only really covers one of the two modes. CSP is therefore
// left as explicit, reported NON-BLOCKING remaining RSP-2 security work.

const __dirname = dirname(fileURLToPath(import.meta.url));
const devServerUrl = process.env.VITE_DEV_SERVER_URL;
const productionDocumentPath = join(__dirname, "..", "renderer", "index.html");

// The application's own loaded location, used by the navigation policy
// below. Exactly one of these applies per launch (development XOR
// production).
const appLocation: AppLocation = devServerUrl
  ? { devServerOrigin: devServerUrl }
  : { productionDocumentUrl: pathToFileURL(productionDocumentPath).href };

// RSP-5 step 6: exactly one `HeavyJobCoordinator` for the whole
// application's lifetime (see that class's own doc comment for why more
// than one would silently reintroduce the app-wide concurrency gap it
// exists to close), wired to `@retrostage-prep/intake`'s real
// `startIntakeInspectionCandidate` -- never a fake, in production.
const heavyJobCoordinator = new HeavyJobCoordinator(startIntakeInspectionCandidate);

// RSP-5 FINAL CORRECTION §4/§7/§9/§10 ("Tier 2" wiring): exactly one
// `PreviewSubsetPruneCoordinator` for the whole application's lifetime,
// mirroring `heavyJobCoordinator`'s own "one instance" discipline above --
// see that class's own doc comment for why this is a second, deliberately
// separate coordinator rather than a second job kind bolted onto
// `HeavyJobCoordinator`.
const previewSubsetPruneCoordinator = new PreviewSubsetPruneCoordinator();

// The current main window, tracked (not captured once) so `preview-ipc.ts`'s
// dialog/webContents.send calls always target whichever window is
// currently open -- correct across `app.on("activate")`'s window
// recreation below.
let currentWindow: BrowserWindow | undefined;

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
      webviewTag: false,
      webSecurity: true,
      allowRunningInsecureContent: false,
    },
  });

  currentWindow = window;
  window.on("closed", () => {
    if (currentWindow === window) {
      currentWindow = undefined;
    }
  });

  // RSP-2A item 2 — WebView capability disabled. `webviewTag: false` above
  // is the primary control (it prevents the <webview> tag from working at
  // all); this listener is defense-in-depth in case a guest view attempt
  // ever reaches attachment despite it.
  window.webContents.on("will-attach-webview", (event) => {
    event.preventDefault();
  });

  // RSP-2A item 3 — deny renderer-created popup/new-window requests by
  // default. No window.open()/target="_blank" request may create another
  // BrowserWindow. This uses Electron's supported window-open policy
  // boundary (setWindowOpenHandler) rather than relying on renderer
  // behavior, and never opens an external URL automatically.
  window.webContents.setWindowOpenHandler(({ url }) => {
    return { action: decideWindowOpen(url) };
  });

  // RSP-2A item 4 — restrict unexpected top-level navigation to the
  // application's own loaded location (the current Vite dev server origin
  // in development; the exact production application document in
  // production). Fails closed on any parse failure or mismatch.
  window.webContents.on("will-navigate", (details) => {
    const decision = decideNavigation(details.url, appLocation);
    if (!decision.allow) {
      details.preventDefault();
      console.warn(`[security] blocked navigation to "${details.url}": ${decision.reason}`);
    }
  });

  if (devServerUrl) {
    void window.loadURL(devServerUrl);
  } else {
    void window.loadFile(productionDocumentPath);
  }
}

void app.whenReady().then(() => {
  // RSP-2A item 5 — deny Electron permissions by default. Both the request
  // handler and the check handler fail closed: this shell's current
  // product requirements need no privileged browser permission (camera,
  // microphone, geolocation, notifications, MIDI, clipboard-read, display
  // capture, or similar).
  session.defaultSession.setPermissionRequestHandler((_webContents, permission, callback) => {
    callback(decidePermissionRequest(permission) === "granted");
  });
  session.defaultSession.setPermissionCheckHandler((_webContents, permission) => {
    return decidePermissionCheck(permission) === "granted";
  });

  // RSP-5 step 6: registered exactly once per process lifetime (Electron
  // throws on a duplicate `ipcMain.handle` registration for the same
  // channel) -- `registerPreviewIpc` itself looks up `currentWindow` live
  // on every call, so this single registration stays correct across
  // `activate`-driven window recreation below. `previewSubsetPruneCoordinator`
  // is threaded through so `registerPreviewIpc` can call its
  // `registerOpenSource` the moment a `"PREVIEW_READY"` outcome is
  // produced -- see `registerPreviewIpc`'s own doc comment.
  registerPreviewIpc(() => currentWindow, heavyJobCoordinator, previewSubsetPruneCoordinator);

  // RSP-5 FINAL CORRECTION §4/§7/§9/§10 ("Tier 2" wiring): registered
  // exactly once per process lifetime, mirroring `registerPreviewIpc`'s
  // own discipline immediately above.
  registerPreviewSubsetPruneIpc(() => currentWindow, previewSubsetPruneCoordinator);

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
