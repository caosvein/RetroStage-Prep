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
// (contextIsolation: true).
//
// RSP-5 step 6: exposes exactly one narrow, typed surface --
// `window.retrostagePrep` -- for the heavy-import/preview flow
// `./preview-ipc.ts` implements. This is the ONLY capability bridged via
// `contextBridge.exposeInMainWorld`: no raw `ipcRenderer` object is ever
// exposed (a renderer with the whole `ipcRenderer` could send/listen on
// ANY channel, not just this app's own two), and every renderer-
// originated message still passes through `preview-ipc.ts`'s own
// `isRendererHeavyJobMessage` validation on the main-process side --
// this preload layer narrows the JS surface, it is not itself the
// security boundary.
//
// This file's own module-format boundary (CommonJS, forced above) means
// it can never `import`/`require` a VALUE from `./preview-outcome.ts` --
// that module compiles as an ES module (this package is `"type":
// "module"`), and Node's CommonJS `require()` cannot synchronously load
// an ES module. `verbatimModuleSyntax` enforces the TypeScript half of
// this boundary directly (ES `import {x} from` value syntax is a
// compile error in a `.cts` file); the two channel-name string constants
// below are the one deliberate, documented duplication this forces (see
// `apps/desktop/src/main/untrusted-input-policy.ts`'s own doc comment
// for the established precedent of documenting a boundary-forced
// duplication rather than fighting it) -- kept in sync with
// `./preview-outcome.ts`'s own `HEAVY_JOB_MESSAGE_CHANNEL`/
// `HEAVY_JOB_OUTCOME_CHANNEL` by hand. TYPES, by contrast, are safe to
// import across this boundary (`import type` is erased entirely at
// compile time -- no `require()` ever happens for it).
//
// `import electron = require("electron")` (TypeScript's require-syntax,
// not a bare `require()` call) is likewise forced by this file's
// CommonJS module format combined with `verbatimModuleSyntax` -- see
// the scoped `@typescript-eslint/no-require-imports` override for
// `apps/desktop/src/main/**/*.cts` in `eslint.config.mjs`.
import electron = require("electron");
import type { IpcRendererEvent } from "electron";

import type { CancelImportResponse, HeavyJobOutcomeEvent, RequestImportResponse } from "./preview-outcome.ts";
import type {
  CancelPreviewSubsetPruneResponse,
  PreviewSubsetPruneOutcomeEvent,
  RequestPreviewSubsetPruneResponse,
} from "./preview-outcome.ts";

const { contextBridge, ipcRenderer } = electron;

const HEAVY_JOB_MESSAGE_CHANNEL = "heavy-job/message";
const HEAVY_JOB_OUTCOME_CHANNEL = "heavy-job/outcome";
// RSP-5 FINAL CORRECTION §4/§7/§9/§10 ("Tier 2" wiring): same hand-kept-
// in-sync duplication discipline as the two channel constants above --
// see this file's own top doc comment -- mirrored from
// `../main/preview-outcome.ts`'s own `PREVIEW_SUBSET_PRUNE_MESSAGE_CHANNEL`/
// `PREVIEW_SUBSET_PRUNE_OUTCOME_CHANNEL`.
const PREVIEW_SUBSET_PRUNE_MESSAGE_CHANNEL = "preview-subset-prune/message";
const PREVIEW_SUBSET_PRUNE_OUTCOME_CHANNEL = "preview-subset-prune/outcome";

contextBridge.exposeInMainWorld("retrostagePrep", {
  requestImport: (): Promise<RequestImportResponse> =>
    ipcRenderer.invoke(HEAVY_JOB_MESSAGE_CHANNEL, { type: "heavy-job/request-import" }) as Promise<RequestImportResponse>,

  cancelImport: (jobId: string): Promise<CancelImportResponse> =>
    ipcRenderer.invoke(HEAVY_JOB_MESSAGE_CHANNEL, { type: "heavy-job/cancel", jobId }) as Promise<CancelImportResponse>,

  onOutcome: (callback: (event: HeavyJobOutcomeEvent) => void): (() => void) => {
    const listener = (_event: IpcRendererEvent, payload: HeavyJobOutcomeEvent): void => {
      callback(payload);
    };
    ipcRenderer.on(HEAVY_JOB_OUTCOME_CHANNEL, listener);
    return () => {
      ipcRenderer.removeListener(HEAVY_JOB_OUTCOME_CHANNEL, listener);
    };
  },

  // RSP-5 FINAL CORRECTION §4/§7/§9/§10 ("Tier 2" wiring): the renderer
  // never sends a filesystem path here either -- only the already-known
  // `sourceGraphHash` (see `../main/preview-subset-prune-coordinator.ts`'s
  // own "FILESYSTEM-AUTHORITY BOUNDARY" doc comment) plus its own chosen
  // plain glTF node indices.
  requestSubsetPrune: (sourceGraphHash: string, selectedNodeIndices: readonly number[]): Promise<RequestPreviewSubsetPruneResponse> =>
    ipcRenderer.invoke(PREVIEW_SUBSET_PRUNE_MESSAGE_CHANNEL, {
      type: "preview-subset-prune/request",
      sourceGraphHash,
      selectedNodeIndices,
    }) as Promise<RequestPreviewSubsetPruneResponse>,

  cancelSubsetPrune: (requestId: string): Promise<CancelPreviewSubsetPruneResponse> =>
    ipcRenderer.invoke(PREVIEW_SUBSET_PRUNE_MESSAGE_CHANNEL, {
      type: "preview-subset-prune/cancel",
      requestId,
    }) as Promise<CancelPreviewSubsetPruneResponse>,

  onSubsetPruneOutcome: (callback: (event: PreviewSubsetPruneOutcomeEvent) => void): (() => void) => {
    const listener = (_event: IpcRendererEvent, payload: PreviewSubsetPruneOutcomeEvent): void => {
      callback(payload);
    };
    ipcRenderer.on(PREVIEW_SUBSET_PRUNE_OUTCOME_CHANNEL, listener);
    return () => {
      ipcRenderer.removeListener(PREVIEW_SUBSET_PRUNE_OUTCOME_CHANNEL, listener);
    };
  },
});
