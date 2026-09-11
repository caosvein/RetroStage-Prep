// RetroStage Prep — Electron preload script.
//
// CommonJS (.cts -> dist/main/preload.cjs) rather than ESM: Electron's
// sandboxed preload loader (sandbox: true) does not support ESM preload
// scripts, even though the rest of this package is "type": "module". The
// .cts extension forces TypeScript's NodeNext module resolution to treat
// this one file as CommonJS regardless of the package's module type, and
// emit it as dist/main/preload.cjs — see main.ts's preload path.
//
// Runs in an isolated context between the main process and the renderer
// (contextIsolation: true). This shell does not yet need any main-process
// capability exposed to the renderer, so nothing is bridged via
// contextBridge.exposeInMainWorld. Add an explicit, narrow API here only
// when a later task defines a genuine need for it.
export {};
