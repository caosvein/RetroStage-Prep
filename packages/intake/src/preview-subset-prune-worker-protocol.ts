/**
 * RSP-5 FINAL CORRECTION §4/§7/§9/§10 ("Tier 2" wiring): shared,
 * side-effect-free wire contract between `preview-subset-prune-worker.ts`
 * (the actual worker-thread entry point -- calls `runProcessingWorker()`
 * at module load, so it can never be imported as an ordinary value module
 * by host code) and `preview-subset-prune-job.ts` (host-side code that
 * starts the job and must validate its result). Mirrors
 * `gltf-transform-worker-protocol.ts`'s own split and payload shape
 * exactly -- this job parses a `Document` from the same bytes the
 * existing glTF-Transform inspection job already parses one from -- with
 * one addition: `selectedNodeIndices`, the plain `number[]` this worker
 * hands straight to `preview-subset-prune.ts`'s `pruneDocumentToSelectedNodes`
 * (converted to a `Set` inside the worker; a `number[]` is used on the
 * wire rather than a `Set` to stay in the same "plain array/record data
 * only" discipline every other payload/result field here already follows,
 * even though `structuredClone`/worker `postMessage` can carry a `Set`
 * natively).
 *
 * The worker never receives raw filesystem access or a network
 * capability -- only already-admitted bytes (`glbBytes`) or an
 * already-parsed root JSON object (`gltfJson`) plus an already-resolved,
 * already-governed external-resource map (`resourceMap`), exactly
 * mirroring `gltf-transform-worker-protocol.ts`'s own trust boundary.
 *
 * OUTPUT SHAPE: a single self-contained GLB (`glbBytes`), never a
 * `.gltf` JSON + separate resource map. `NodeIO.writeBinary()` embeds
 * every remaining buffer/image byte into one binary container, so the
 * pruned result needs no accompanying external-resource map at all --
 * this is what lets the host feed it straight into the existing,
 * unmodified `PreviewSourceSnapshot` shape (`primaryBytes` + an empty
 * `resolvedResources`) that `loadSourceForPreview` already accepts,
 * per this correction's own "never invent a parallel asset model"
 * guidance (RSP-5 FINAL CORRECTION §6).
 */

export interface PreviewSubsetPruneWorkerPayloadGlb {
  readonly format: "glb";
  readonly sourceGraphHash: string;
  /** The complete GLB container bytes, already admitted by `preflight.ts`'s bounded read. */
  readonly glbBytes: Uint8Array;
  /** The already-parsed GLB JSON chunk (same object `preflight.ts` produced). */
  readonly gltfJson: Record<string, unknown>;
  /** Same governed external resources as a .gltf root; omitted only for self-contained GLB callers. */
  readonly resourceMap?: Readonly<Record<string, Uint8Array>>;
  /** Plain glTF node indices (never names -- see `preview-subset-prune.ts`'s own doc comment for why) to keep, plus whatever ancestor pass-through nodes their world transforms require. */
  readonly selectedNodeIndices: readonly number[];
}

export interface PreviewSubsetPruneWorkerPayloadGltf {
  readonly format: "gltf";
  readonly sourceGraphHash: string;
  /** The already-parsed root `.gltf` JSON object (same object `preflight.ts` produced). */
  readonly gltfJson: Record<string, unknown>;
  /** Governed external-resource map: declared URI -> already-resolved, already-bounded bytes. */
  readonly resourceMap: Readonly<Record<string, Uint8Array>>;
  readonly selectedNodeIndices: readonly number[];
}

export type PreviewSubsetPruneWorkerPayload = PreviewSubsetPruneWorkerPayloadGlb | PreviewSubsetPruneWorkerPayloadGltf;

export type PreviewSubsetPruneWorkerResult =
  | {
      readonly outcome: "PRUNED";
      /** A single self-contained GLB, containing only the selected subset (plus transform pass-through ancestors) -- see this module's doc comment, "OUTPUT SHAPE". */
      readonly glbBytes: Uint8Array;
      readonly keptSelectedNodeCount: number;
      readonly passthroughAncestorNodeCount: number;
      readonly removedNodeCount: number;
      /** See `preview-subset-prune.ts`'s `PruneDocumentToSelectedNodesResult.buffersConsolidated` doc comment -- threaded through unchanged as honest evidence of whether the GLB multi-buffer fix actually ran for this request. */
      readonly buffersConsolidated: boolean;
    }
  | { readonly outcome: "BLOCKED_MISSING_REQUIRED_EXTENSION"; readonly extensionName: string }
  | { readonly outcome: "READ_FAILED"; readonly reason: string };

function isUint8Array(value: unknown): value is Uint8Array {
  return value instanceof Uint8Array;
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isResourceMap(value: unknown): value is Readonly<Record<string, Uint8Array>> {
  if (!isPlainRecord(value)) {
    return false;
  }
  return Object.entries(value).every(([, entry]) => isUint8Array(entry));
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === "string" && value.length > 0;
}

function isNodeIndexArray(value: unknown): value is readonly number[] {
  return Array.isArray(value) && value.every((entry) => typeof entry === "number" && Number.isInteger(entry) && entry >= 0);
}

export function isPreviewSubsetPruneWorkerPayload(value: unknown): value is PreviewSubsetPruneWorkerPayload {
  if (!isPlainRecord(value)) {
    return false;
  }
  if (!isNonEmptyString(value.sourceGraphHash) || !isPlainRecord(value.gltfJson) || !isNodeIndexArray(value.selectedNodeIndices)) {
    return false;
  }
  if (value.format === "glb") {
    return isUint8Array(value.glbBytes) && (value.resourceMap === undefined || isResourceMap(value.resourceMap));
  }
  if (value.format === "gltf") {
    return isResourceMap(value.resourceMap);
  }
  return false;
}

function isNonNegativeInteger(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= 0;
}

export function isPreviewSubsetPruneWorkerResult(value: unknown): value is PreviewSubsetPruneWorkerResult {
  if (!isPlainRecord(value)) {
    return false;
  }
  if (value.outcome === "PRUNED") {
    return (
      isUint8Array(value.glbBytes) &&
      isNonNegativeInteger(value.keptSelectedNodeCount) &&
      isNonNegativeInteger(value.passthroughAncestorNodeCount) &&
      isNonNegativeInteger(value.removedNodeCount) &&
      typeof value.buffersConsolidated === "boolean"
    );
  }
  if (value.outcome === "BLOCKED_MISSING_REQUIRED_EXTENSION") {
    return isNonEmptyString(value.extensionName);
  }
  if (value.outcome === "READ_FAILED") {
    return typeof value.reason === "string";
  }
  return false;
}
