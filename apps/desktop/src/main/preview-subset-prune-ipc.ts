/**
 * RSP-5 FINAL CORRECTION §4/§7/§9/§10 ("Tier 2" wiring): the Electron-
 * dependent glue that registers the narrow, typed IPC boundary between
 * the renderer and `PreviewSubsetPruneCoordinator`
 * (`./preview-subset-prune-coordinator.ts`). Deliberately mirrors
 * `./preview-ipc.ts`'s own structure and discipline exactly -- pure
 * message/event shapes and translation logic live in
 * `./preview-outcome.ts` (kept free of any `electron` import), this
 * module is only the `ipcMain.handle` registration and `webContents.send`
 * push.
 *
 * Message shapes are the two `RendererPreviewSubsetPruneMessage` variants
 * (`./preview-subset-prune-coordinator.ts`), validated by
 * `isRendererPreviewSubsetPruneMessage` before anything in this module
 * trusts them -- mirroring `isRendererHeavyJobMessage`'s own boundary
 * discipline (Source 14 §3): a `"preview-subset-prune/request"` message
 * carries a `sourceGraphHash` the renderer already legitimately knows
 * (from an earlier `"PREVIEW_READY"` event) and a plain array of node
 * indices, NEVER a filesystem path.
 *
 * Two directions, exactly mirroring `./preview-ipc.ts`:
 *  - renderer -> main, request/response (`ipcMain.handle`, one shared
 *    channel): "prune to this node selection" (returns immediately with
 *    a request id or `BUSY` -- it does NOT wait for the prune to finish)
 *    and "cancel a request".
 *  - main -> renderer, one-shot push per request (`webContents.send`,
 *    once the coordinator's own `outcome` promise resolves): the
 *    request's final, translated outcome
 *    (`PreviewSubsetPruneOutcomeEvent`, from `./preview-outcome.ts`).
 */

import { ipcMain, type BrowserWindow } from "electron";

import type { PreviewSubsetPruneCoordinator } from "./preview-subset-prune-coordinator.ts";
import { isRendererPreviewSubsetPruneMessage } from "./preview-subset-prune-coordinator.ts";
import {
  PREVIEW_SUBSET_PRUNE_MESSAGE_CHANNEL,
  PREVIEW_SUBSET_PRUNE_OUTCOME_CHANNEL,
  toPreviewSubsetPruneOutcomeEvent,
} from "./preview-outcome.ts";
import type { CancelPreviewSubsetPruneResponse, RequestPreviewSubsetPruneResponse } from "./preview-outcome.ts";

/**
 * Registers the one `ipcMain.handle` channel this app exposes for the
 * subset-preview flow, and wires it to `coordinator`. Idempotent
 * registration is the CALLER's responsibility (Electron throws if the
 * same channel is registered twice) -- call this exactly once per process
 * lifetime, matching `PreviewSubsetPruneCoordinator`'s own "exactly one
 * instance for the whole application" discipline (see that class's own
 * doc comment).
 *
 * `getWindow` is a live lookup, not a captured reference -- see
 * `registerPreviewIpc`'s own doc comment for why.
 */
export function registerPreviewSubsetPruneIpc(
  getWindow: () => BrowserWindow | undefined,
  coordinator: PreviewSubsetPruneCoordinator,
): void {
  ipcMain.handle(PREVIEW_SUBSET_PRUNE_MESSAGE_CHANNEL, (_event, rawMessage: unknown) => {
    if (!isRendererPreviewSubsetPruneMessage(rawMessage)) {
      throw new Error("Rejected a malformed preview-subset-prune IPC message.");
    }

    if (rawMessage.type === "preview-subset-prune/cancel") {
      return { cancelled: coordinator.cancel(rawMessage.requestId) } satisfies CancelPreviewSubsetPruneResponse;
    }

    const admission = coordinator.submit(rawMessage.sourceGraphHash, rawMessage.selectedNodeIndices);
    if (!admission.accepted) {
      return { kind: "BUSY" } satisfies RequestPreviewSubsetPruneResponse;
    }

    void admission.outcome.then((finalOutcome) => {
      const event = toPreviewSubsetPruneOutcomeEvent(admission.requestId, finalOutcome);
      const sendWindow = getWindow();
      if (sendWindow && !sendWindow.isDestroyed()) {
        sendWindow.webContents.send(PREVIEW_SUBSET_PRUNE_OUTCOME_CHANNEL, event);
      }
    });

    return { kind: "ACCEPTED", requestId: admission.requestId } satisfies RequestPreviewSubsetPruneResponse;
  });
}
