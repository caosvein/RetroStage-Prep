/**
 * RSP-6G-B1: the worker-thread module that runs the REAL Asset-Safe Cleanup
 * pass (`runAssetSafeCleanupOnDocument`, `asset-safe-cleanup-adapter.ts`)
 * against a real, transient `@gltf-transform/core` `Document` built from
 * already-admitted bytes.
 *
 * PARSING IS DELIBERATELY DUPLICATED, NOT SHARED, WITH
 * `geometry-preparation-worker.ts`/`geometry-candidate-worker.ts`: this
 * worker re-parses its own fresh `Document` from the caller-supplied
 * admitted bytes, exactly mirroring their "no shared live Document across
 * job boundaries" discipline. The registered extension set and `NodeIO`
 * usage (`readJSON` only, `registerDependencies({})`, never
 * `.read()`/`.write()`/`.setAllowNetwork()`) are kept identical to theirs --
 * `ASSET_SAFE_CLEANUP_REGISTERED_EXTENSION_NAMES` (the adapter's opaque-
 * extension boundary) is drift-guarded against every worker's list by
 * `asset-safe-cleanup-adapter.test.ts`.
 *
 * NEVER IMPORTED AS AN ORDINARY VALUE MODULE: like every worker module in
 * this package, this file calls `runProcessingWorker()` at module load.
 * `asset-safe-cleanup-job.ts` selects it only by trusted-entrypoint name.
 *
 * NO DERIVED GLB OUTPUT: the cleaned `Document` is never serialized or
 * written back out and never adopted as canonical; the result is cleanup
 * EVIDENCE only. Source bytes and source JSON are never mutated.
 */
import { NodeIO } from "@gltf-transform/core";
import type { Document, GLTF } from "@gltf-transform/core";
import { KHRLightsPunctual, KHRMaterialsPBRSpecularGlossiness, KHRMaterialsSpecular, KHRMaterialsUnlit, KHRTextureTransform } from "@gltf-transform/extensions";

import { runProcessingWorker } from "@retrostage-prep/processing-jobs";

import { runAssetSafeCleanupOnDocument } from "./asset-safe-cleanup-adapter.ts";
import { isAssetSafeCleanupWorkerPayload, type AssetSafeCleanupWorkerResult } from "./asset-safe-cleanup-protocol.ts";
import { glbJsonDocument } from "./glb-json-document.ts";

const REQUIRED_EXTENSION_MISSING_PATTERN = /^Missing required extension, "(.+)"\.$/;

runProcessingWorker(async (context) => {
  if (!isAssetSafeCleanupWorkerPayload(context.payload)) {
    throw new Error("asset-safe-cleanup-worker received a payload that does not match the expected AssetSafeCleanupWorkerPayload contract.");
  }
  const payload = context.payload;
  const io = new NodeIO();
  io.registerDependencies({});
  // Kept identical to the geometry workers' own registered lists -- see this module's doc comment.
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
    const extensionName = match?.[1];
    if (extensionName !== undefined) {
      const blocked: AssetSafeCleanupWorkerResult = { outcome: "BLOCKED_MISSING_REQUIRED_EXTENSION", extensionName };
      return blocked;
    }
    const failed: AssetSafeCleanupWorkerResult = { outcome: "READ_FAILED", reason: message };
    return failed;
  }

  context.reportProgress({ completed: 1, total: 2, phase: "PARSING" });
  const run = runAssetSafeCleanupOnDocument(document, {
    json: payload.gltfJson,
    identity: payload.identity,
    resourceBudget: payload.resourceBudget,
  });
  if (run.status === "FAILED") {
    const failed: AssetSafeCleanupWorkerResult = { outcome: "CLEANUP_FAILED", failureCode: run.failureCode, reason: run.reason };
    return failed;
  }
  context.reportProgress({ completed: 2, total: 2, phase: "CLEANED" });
  const cleaned: AssetSafeCleanupWorkerResult = { outcome: "CLEANED", evidence: run.evidence };
  return cleaned;
});
