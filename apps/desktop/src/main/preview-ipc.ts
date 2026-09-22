/**
 * RSP-5 step 6 (minimal desktop UI flow): the Electron-dependent glue
 * that registers the narrow, typed IPC boundary between the renderer and
 * `HeavyJobCoordinator` (`./heavy-job-coordinator.ts`). The message/
 * event shapes, channel names, and outcome-translation logic themselves
 * live in `./preview-outcome.ts` -- kept free of any `electron` import
 * so they stay directly unit-testable under plain `node --test` (see
 * that module's own doc comment for why this split is load-bearing, not
 * stylistic).
 *
 * Message shapes are deliberately minimal, mirroring
 * `heavy-job-coordinator.ts`'s own `RendererHeavyJobMessage`/
 * `isRendererHeavyJobMessage` boundary discipline (Source 14 §3 --
 * "Renderer UI should not receive unrestricted filesystem authority"):
 * the renderer never sends a filesystem path. Requesting an import means
 * "show the native file-open dialog"; the resulting `rootFilePath` is
 * supplied by that trusted, main-process-owned dialog result, never by
 * renderer-originated IPC data.
 *
 * Two directions:
 *  - renderer -> main, request/response (`ipcMain.handle`, one shared
 *    channel validated by `isRendererHeavyJobMessage`): "start an
 *    import" (shows the dialog, admits the file to the coordinator, and
 *    returns immediately with a job id -- it does NOT wait for the
 *    import to finish) and "cancel a job".
 *  - main -> renderer, one-shot push per job (`webContents.send`, once
 *    `admission.outcome` resolves): the job's final, translated outcome
 *    (`HeavyJobOutcomeEvent`, from `./preview-outcome.ts`).
 */

import { basename } from "node:path";

import { dialog, ipcMain, type BrowserWindow } from "electron";

import type { HeavyJobCoordinator } from "./heavy-job-coordinator.ts";
import { isRendererHeavyJobMessage } from "./heavy-job-coordinator.ts";
import {
  HEAVY_JOB_MESSAGE_CHANNEL,
  HEAVY_JOB_OUTCOME_CHANNEL,
  toHeavyJobOutcomeEvent,
} from "./preview-outcome.ts";
import type { CancelImportResponse, RequestImportResponse } from "./preview-outcome.ts";
import type { PreviewSubsetPruneCoordinator } from "./preview-subset-prune-coordinator.ts";

const GLTF_FILE_DIALOG_FILTERS = [{ name: "glTF / GLB", extensions: ["glb", "gltf"] }];

/**
 * Registers the one `ipcMain.handle` channel this app exposes for the
 * heavy-import/preview flow, and wires it to `coordinator`. Idempotent
 * registration is the CALLER's responsibility (Electron throws if the
 * same channel is registered twice) -- call this exactly once per process
 * lifetime, matching `HeavyJobCoordinator`'s own "exactly one instance for
 * the whole application" discipline (see that class's own doc comment).
 *
 * `getWindow` is a live lookup, not a captured reference, so this
 * continues to work correctly across `apps/desktop/src/main/main.ts`'s
 * `activate`-driven window recreation (all Electron platforms recreate
 * the window at most once at a time here, so this remains "the current
 * window" rather than tracking multiple).
 *
 * `subsetPruneCoordinator` is not driven by this channel at all -- it is
 * threaded through only so that, the moment a job here produces a
 * `"PREVIEW_READY"` outcome, this function can call that coordinator's
 * own `registerOpenSource(sourceGraphHash, rootFilePath)` (see that
 * class's own "FILESYSTEM-AUTHORITY BOUNDARY" doc comment): this is the
 * ONE place a `rootFilePath` and its already-verified `sourceGraphHash`
 * are both in scope together as trusted, main-process-owned data, which
 * is exactly what a later subset-preview request (naming the source only
 * by that same hash) needs the coordinator to already know.
 */
export function registerPreviewIpc(
  getWindow: () => BrowserWindow | undefined,
  coordinator: HeavyJobCoordinator,
  subsetPruneCoordinator: PreviewSubsetPruneCoordinator,
): void {
  ipcMain.handle(HEAVY_JOB_MESSAGE_CHANNEL, async (_event, rawMessage: unknown) => {
    if (!isRendererHeavyJobMessage(rawMessage)) {
      throw new Error("Rejected a malformed heavy-job IPC message.");
    }

    if (rawMessage.type === "heavy-job/cancel") {
      return { cancelled: coordinator.cancel(rawMessage.jobId) } satisfies CancelImportResponse;
    }

    const window = getWindow();
    const dialogResult = window
      ? await dialog.showOpenDialog(window, {
          title: "Import a glTF / GLB source",
          properties: ["openFile"],
          filters: GLTF_FILE_DIALOG_FILTERS,
        })
      : await dialog.showOpenDialog({
          title: "Import a glTF / GLB source",
          properties: ["openFile"],
          filters: GLTF_FILE_DIALOG_FILTERS,
        });

    const [rootFilePath] = dialogResult.filePaths;
    if (dialogResult.canceled || rootFilePath === undefined) {
      return { kind: "NO_FILE_SELECTED" } satisfies RequestImportResponse;
    }

    const admission = coordinator.submit({ rootFilePath });
    if (!admission.accepted) {
      return {
        kind: "REJECTED",
        reason: admission.reason,
        queueDepth: admission.queueDepth,
        maxQueueDepth: admission.maxQueueDepth,
      } satisfies RequestImportResponse;
    }

    void admission.outcome.then(async (finalOutcome) => {
      const event = await toHeavyJobOutcomeEvent(admission.jobId, rootFilePath, finalOutcome);
      if (event.kind === "PREVIEW_READY") {
        subsetPruneCoordinator.registerOpenSource(event.result.sourceGraphHash, rootFilePath);
      }
      const sendWindow = getWindow();
      if (sendWindow && !sendWindow.isDestroyed()) {
        sendWindow.webContents.send(HEAVY_JOB_OUTCOME_CHANNEL, event);
      }
    });

    return {
      kind: "ACCEPTED",
      jobId: admission.jobId,
      queuePosition: admission.queuePosition,
      fileName: basename(rootFilePath),
    } satisfies RequestImportResponse;
  });
}
