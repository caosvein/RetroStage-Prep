/**
 * RSP-5 FINAL CORRECTION §4/§7/§9/§10 ("Tier 2" wiring): builds the
 * `PreviewSubsetPruneWorkerPayload` (`@retrostage-prep/intake`) a subset-
 * preview request is allowed to run the pruning worker over, from the
 * SAME re-read/re-verified admission path `preview-snapshot-staging.ts`'s
 * `buildPreviewSourceSnapshot` already uses -- `resolveAdmittedPreviewSource`
 * (see that module's own doc comment), never a second, independently
 * written re-implementation of preflight/large-source-escalation/
 * resource-graph-resolution/hash-verification.
 *
 * `rootFilePath` MUST be a trusted, main-process-owned path -- see
 * `heavy-job-coordinator.ts`'s `HeavyJobRequest.rootFilePath`'s own doc
 * comment and Source 14 §3. This module never receives one directly from
 * a renderer message; `preview-subset-prune-ipc.ts` looks it up from
 * `PreviewSubsetPruneCoordinator`'s own record of the currently-open
 * source (keyed by `SourceGraphHash`, established when the whole-source
 * `PREVIEW_READY` outcome was produced) -- the renderer only ever cites
 * that source by its already-known `sourceGraphHash`, never a path.
 */

import type { PreviewSubsetPruneWorkerPayload } from "@retrostage-prep/intake";
import type { InspectionResult } from "@retrostage-prep/inspection";

import type { BuildPreviewSnapshotOptions } from "./preview-snapshot-staging.ts";
import { resolveAdmittedPreviewSource } from "./preview-snapshot-staging.ts";

export type BuildPreviewSubsetPrunePayloadOutcome =
  | { readonly ok: true; readonly payload: PreviewSubsetPruneWorkerPayload }
  | { readonly ok: false; readonly reason: string };

export async function buildPreviewSubsetPrunePayload(
  rootFilePath: string,
  expectedSourceGraphHash: InspectionResult["sourceGraphHash"],
  selectedNodeIndices: readonly number[],
  options: BuildPreviewSnapshotOptions = {},
): Promise<BuildPreviewSubsetPrunePayloadOutcome> {
  const resolved = await resolveAdmittedPreviewSource(rootFilePath, expectedSourceGraphHash, options);
  if (!resolved.ok) {
    return resolved;
  }

  const sourceGraphHash = String(expectedSourceGraphHash);
  const resourceMap: Record<string, Uint8Array> = {};
  for (const [uri, bytes] of resolved.graph.resourceBytesByDeclaredUri) {
    resourceMap[uri] = bytes;
  }

  const payload: PreviewSubsetPruneWorkerPayload =
    resolved.preflight.detectedFormat === "GLB"
      ? {
          format: "glb",
          sourceGraphHash,
          glbBytes: new Uint8Array(resolved.rootBytes),
          gltfJson: resolved.preflight.gltfJson,
          resourceMap,
          selectedNodeIndices,
        }
      : {
          format: "gltf",
          sourceGraphHash,
          gltfJson: resolved.preflight.gltfJson,
          resourceMap,
          selectedNodeIndices,
        };

  return { ok: true, payload };
}
