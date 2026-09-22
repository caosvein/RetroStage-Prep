/**
 * RSP-5 FINAL CORRECTION §4/§7/§9/§10 ("Tier 2" wiring): the worker-thread
 * module that turns a creator's node-index selection into a real, smaller
 * glTF document (as GLB bytes) the existing, unmodified
 * `preview-babylon` admission gate can load. This is the ONE place
 * `preview-subset-prune.ts`'s `pruneDocumentToSelectedNodes` is ever
 * invoked from -- host code never touches a live `@gltf-transform/core`
 * `Document` directly, exactly mirroring `gltf-transform-worker.ts`'s own
 * "the live Document never leaves this worker" discipline (see that
 * module's own doc comment).
 *
 * PARSING IS DELIBERATELY DUPLICATED, NOT SHARED, WITH
 * `gltf-transform-worker.ts`: this worker re-parses its own fresh
 * `Document` from the same admitted bytes the inspection job already
 * inspected, rather than somehow reusing that job's own (already-disposed,
 * worker-thread-local, and by design never returned) `Document` instance.
 * The registered extension set below is kept byte-for-byte identical to
 * `gltf-transform-worker.ts`'s own list specifically so a source that
 * inspected successfully is guaranteed to re-parse successfully here too
 * -- see that module's own "EXTENSION HANDLING" doc comment for why each
 * of these five classes is safe (read-only, zero-decoder, zero-codec).
 *
 * SECURITY / SAFETY DISCIPLINE (mirrors `gltf-transform-worker.ts`'s own):
 * `NodeIO` is used only through `PlatformIO.readJSON`/`.writeBinary()` --
 * both pure in-memory operations, never `.read()`/`.write()`/
 * `.setAllowNetwork()`. `registerDependencies({})` admits zero codec
 * dependencies. Every byte this worker reads is already in its job
 * payload, supplied by trusted host code
 * (`preview-subset-prune-job.ts`), which itself only ever hands over
 * bytes the original intake pipeline already admitted -- this worker
 * never touches the filesystem or the network itself.
 *
 * NO GEOMETRY ALTERATION (RSP-5 FINAL CORRECTION §5.2): this worker's
 * only content-graph mutation is `pruneDocumentToSelectedNodes` itself --
 * whole-node subtraction (plus, since the 2026-09-22 correction, provably
 * lossless GLB buffer consolidation for a standalone multi-buffer
 * `.gltf` source -- see that module's own top doc comment, "GLB BUFFER
 * CONSOLIDATION"), never simplification/decimation/LOD/vertex rewriting.
 * `io.writeBinary(document)` is a pure serialization of whatever
 * `pruneDocumentToSelectedNodes` left behind.
 */

import { NodeIO } from "@gltf-transform/core";
import type { Document, GLTF } from "@gltf-transform/core";
import { KHRLightsPunctual, KHRMaterialsPBRSpecularGlossiness, KHRMaterialsSpecular, KHRMaterialsUnlit, KHRTextureTransform } from "@gltf-transform/extensions";

import { runProcessingWorker } from "@retrostage-prep/processing-jobs";

import { glbJsonDocument } from "./glb-json-document.ts";
import {
  isPreviewSubsetPruneWorkerPayload,
  type PreviewSubsetPruneWorkerResult,
} from "./preview-subset-prune-worker-protocol.ts";
import { pruneDocumentToSelectedNodes } from "./preview-subset-prune.ts";

function mustGet<T>(arr: readonly T[], index: number): T {
  const value = arr[index];
  if (value === undefined) {
    throw new Error(`preview-subset-prune-worker: internal index ${String(index)} out of bounds (length ${String(arr.length)}).`);
  }
  return value;
}

const REQUIRED_EXTENSION_MISSING_PATTERN = /^Missing required extension, "(.+)"\.$/;

runProcessingWorker(async (context) => {
  if (!isPreviewSubsetPruneWorkerPayload(context.payload)) {
    throw new Error(
      "preview-subset-prune-worker received a payload that does not match the expected PreviewSubsetPruneWorkerPayload contract.",
    );
  }
  const payload = context.payload;
  const io = new NodeIO();
  io.registerDependencies({});
  // Kept byte-for-byte identical to gltf-transform-worker.ts's own
  // registered list -- see this module's own doc comment.
  io.registerExtensions([
    KHRLightsPunctual,
    KHRMaterialsUnlit,
    KHRMaterialsPBRSpecularGlossiness,
    KHRTextureTransform,
    KHRMaterialsSpecular,
  ]);

  let document: Document;
  try {
    if (payload.format === "glb") {
      const glbDoc = glbJsonDocument(payload.glbBytes, payload.gltfJson, payload.resourceMap ?? {});
      document = await io.readJSON(glbDoc);
    } else {
      document = await io.readJSON({
        json: payload.gltfJson as unknown as GLTF.IGLTF,
        resources: payload.resourceMap as unknown as Record<string, Uint8Array<ArrayBuffer>>,
      });
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    const match = REQUIRED_EXTENSION_MISSING_PATTERN.exec(message);
    if (match) {
      const result: PreviewSubsetPruneWorkerResult = {
        outcome: "BLOCKED_MISSING_REQUIRED_EXTENSION",
        extensionName: mustGet(match, 1),
      };
      return result;
    }
    const result: PreviewSubsetPruneWorkerResult = { outcome: "READ_FAILED", reason: message };
    return result;
  }

  const pruneOutcome = pruneDocumentToSelectedNodes(document, new Set(payload.selectedNodeIndices));
  const glbBytes = await io.writeBinary(document);

  const result: PreviewSubsetPruneWorkerResult = {
    outcome: "PRUNED",
    glbBytes,
    keptSelectedNodeCount: pruneOutcome.keptSelectedNodeCount,
    passthroughAncestorNodeCount: pruneOutcome.passthroughAncestorNodeCount,
    removedNodeCount: pruneOutcome.removedNodeCount,
    buffersConsolidated: pruneOutcome.buffersConsolidated,
  };
  return result;
});
