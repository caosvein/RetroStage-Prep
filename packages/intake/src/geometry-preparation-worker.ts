/**
 * RSP-6B CORR1 blocker 1 (2026-09-24): the worker-thread module that runs
 * `@retrostage-prep/geometry`'s RSP-6B normalization/safe-technical-repair
 * assessment -- via this package's own, already-reviewed
 * `prepareGeometryForPrimitive` adapter (`geometry-preparation-adapter.ts`)
 * -- against a real, transient `@gltf-transform/core` `Document` built
 * from already-admitted bytes. This is the missing REAL PRODUCTION JOB
 * PATH independent review's blocker 1 required: `prepareGeometryForPrimitive`
 * is no longer proven only by a direct NodeIO + adapter test on the
 * caller's own thread -- it now also runs inside this same bounded
 * `@retrostage-prep/processing-jobs` worker isolation every other intake
 * execution path already uses.
 *
 * PARSING IS DELIBERATELY DUPLICATED, NOT SHARED, WITH
 * `gltf-transform-worker.ts`/`preview-subset-prune-worker.ts`: this
 * worker re-parses its own fresh `Document` from the caller-supplied
 * admitted bytes, exactly mirroring those two workers' own "no shared
 * live Document across job boundaries" discipline (see
 * `preview-subset-prune-worker.ts`'s own doc comment, "PARSING IS
 * DELIBERATELY DUPLICATED"). The registered extension set is kept
 * byte-for-byte identical to those two workers' own lists, for the same
 * reason theirs matches `gltf-transform-worker.ts`'s: a source that
 * already inspected successfully is guaranteed to re-parse successfully
 * here too.
 *
 * SECURITY / SAFETY DISCIPLINE (mirrors `gltf-transform-worker.ts`'s and
 * `preview-subset-prune-worker.ts`'s own): `NodeIO` is used only through
 * `PlatformIO.readJSON` -- a pure in-memory conversion, never `.read()`/
 * `.write()`/`.setAllowNetwork()`. `registerDependencies({})` admits zero
 * codec dependencies. Every byte this worker reads is already in its job
 * payload, supplied by trusted host code (`geometry-preparation-job.ts`),
 * which itself only ever hands over bytes already admitted upstream --
 * this worker never touches the filesystem or the network itself, and
 * never mutates anything outside the one located primitive (no scene/
 * node/skin/animation mutation, matching `geometry-preparation-adapter.ts`'s
 * own scope).
 *
 * NO DERIVED GLB OUTPUT: this worker's live `Document` (and whatever
 * transient, in-memory accessor mutation `prepareGeometryForPrimitive`
 * applies to the located primitive when `applyAutoSafeRepairs` is `true`)
 * is never serialized or written back out -- see
 * `geometry-preparation-worker-protocol.ts`'s own doc comment, "NO
 * DERIVED GLB OUTPUT". Once the handler returns, nothing keeps the
 * `Document` reachable.
 *
 * IDENTITY BINDING (RSP-6B CORR3, 2026-09-24): `primitiveLocator` (the
 * array-index selection this worker actually resolves against the real
 * `Document`) and `identity` (what evidence downstream claims about that
 * primitive) are independent fields on the same payload. Before calling
 * `prepareGeometryForPrimitive`, this worker re-derives the expected
 * `InspectionStructuralLocator.value` for the primitive it actually
 * selected and requires it match `identity.meshLocatorValue`/
 * `identity.primitiveLocatorValue` exactly, failing closed with
 * `IDENTITY_MISMATCH` (no adapter call, no mutation) otherwise -- see the
 * check itself, below, for the full rationale.
 */
import { NodeIO } from "@gltf-transform/core";
import type { Document, GLTF } from "@gltf-transform/core";
import { KHRLightsPunctual, KHRMaterialsPBRSpecularGlossiness, KHRMaterialsSpecular, KHRMaterialsUnlit, KHRTextureTransform } from "@gltf-transform/extensions";

import { runProcessingWorker } from "@retrostage-prep/processing-jobs";
import type { VertexRemapPlan } from "@retrostage-prep/geometry";
import { createMeshStructuralLocator, createPrimitiveStructuralLocator } from "@retrostage-prep/inspection";

import { prepareGeometryForPrimitive } from "./geometry-preparation-adapter.ts";
import { glbJsonDocument } from "./glb-json-document.ts";
import {
  isGeometryPreparationWorkerPayload,
  type GeometryPreparationResultWire,
  type GeometryPreparationVertexRemapPlanWire,
  type GeometryPreparationWorkerResult,
} from "./geometry-preparation-worker-protocol.ts";

const REQUIRED_EXTENSION_MISSING_PATTERN = /^Missing required extension, "(.+)"\.$/;

function mustGet<T>(arr: readonly T[], index: number): T {
  const value = arr[index];
  if (value === undefined) {
    throw new Error(`geometry-preparation-worker: internal index ${String(index)} out of bounds (length ${String(arr.length)}).`);
  }
  return value;
}

/**
 * Converts the pure package's `VertexRemapPlan.newIndexOfOriginal` (a
 * real `ReadonlyMap<number, number>`) into a plain array-of-entries --
 * see `geometry-preparation-worker-protocol.ts`'s doc comment, "MAP-
 * SERIALIZATION CORRECTION", for why this conversion exists. Purely a
 * wire-shape transform: `@retrostage-prep/geometry`'s own public
 * `VertexRemapPlan` contract is unchanged for every in-process caller --
 * `geometry-preparation-job.ts` reconstructs a real Map from this wire
 * shape after the boundary, on the host side.
 */
function toVertexRemapPlanWire(plan: VertexRemapPlan): GeometryPreparationVertexRemapPlanWire {
  return {
    originalVertexCount: plan.originalVertexCount,
    survivingOriginalVertexIndices: plan.survivingOriginalVertexIndices,
    newIndexOfOriginalEntries: Array.from(plan.newIndexOfOriginal.entries()),
    remappedTriangleIndices: plan.remappedTriangleIndices,
  };
}

runProcessingWorker(async (context) => {
  if (!isGeometryPreparationWorkerPayload(context.payload)) {
    throw new Error(
      "geometry-preparation-worker received a payload that does not match the expected GeometryPreparationWorkerPayload contract.",
    );
  }
  const payload = context.payload;
  const io = new NodeIO();
  io.registerDependencies({});
  // Kept byte-for-byte identical to gltf-transform-worker.ts's and
  // preview-subset-prune-worker.ts's own registered lists -- see this
  // module's own doc comment.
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
      const result: GeometryPreparationWorkerResult = { outcome: "BLOCKED_MISSING_REQUIRED_EXTENSION", extensionName: mustGet(match, 1) };
      return result;
    }
    const result: GeometryPreparationWorkerResult = { outcome: "READ_FAILED", reason: message };
    return result;
  }

  const meshes = document.getRoot().listMeshes();
  const mesh = meshes[payload.primitiveLocator.meshIndex];
  if (mesh === undefined) {
    const result: GeometryPreparationWorkerResult = {
      outcome: "PRIMITIVE_NOT_FOUND",
      reason: `mesh index ${String(payload.primitiveLocator.meshIndex)} is out of bounds (document has ${String(meshes.length)} mesh(es)).`,
    };
    return result;
  }
  const primitives = mesh.listPrimitives();
  const primitive = primitives[payload.primitiveLocator.primitiveIndex];
  if (primitive === undefined) {
    const result: GeometryPreparationWorkerResult = {
      outcome: "PRIMITIVE_NOT_FOUND",
      reason: `primitive index ${String(payload.primitiveLocator.primitiveIndex)} is out of bounds (mesh ${String(payload.primitiveLocator.meshIndex)} has ${String(primitives.length)} primitive(s)).`,
    };
    return result;
  }

  // RSP-6B CORR3 (2026-09-24): `primitiveLocator` (what this worker
  // ACTUALLY selected above, by array index, in the real parsed
  // `Document`) and `identity` (what preparation/result/eligibility
  // evidence CLAIMS this primitive is) are two independent targeting
  // descriptions on the same payload -- nothing previously proved they
  // agree. Left unchecked, a caller could mutate primitive A while every
  // piece of evidence this worker returns reports the identity of
  // primitive B. This derives the expected real structural locator
  // values for the primitive actually selected, using this repo's own
  // existing `@retrostage-prep/inspection` locator creators (never a
  // second identity scheme, mirroring `gltf-transform-worker.ts`'s own
  // `createPrimitiveStructuralLocator`-keyed matching), and fails closed
  // -- before the adapter is ever called, before any mutation -- if
  // `identity` does not match. `IDENTITY_MISMATCH` is deliberately
  // distinct from `PRIMITIVE_NOT_FOUND`: the primitive genuinely exists,
  // the claimed identity for it is simply wrong.
  const derivedMeshLocatorValue = createMeshStructuralLocator(payload.identity.sourceGraphHash, payload.primitiveLocator.meshIndex).value;
  const derivedPrimitiveLocatorValue = createPrimitiveStructuralLocator(
    payload.identity.sourceGraphHash,
    payload.primitiveLocator.meshIndex,
    payload.primitiveLocator.primitiveIndex,
  ).value;
  if (payload.identity.meshLocatorValue !== derivedMeshLocatorValue || payload.identity.primitiveLocatorValue !== derivedPrimitiveLocatorValue) {
    const result: GeometryPreparationWorkerResult = {
      outcome: "IDENTITY_MISMATCH",
      reason:
        `payload.identity (meshLocatorValue=${JSON.stringify(payload.identity.meshLocatorValue)}, ` +
        `primitiveLocatorValue=${JSON.stringify(payload.identity.primitiveLocatorValue)}) does not match the ` +
        `actual selected primitive at meshIndex=${String(payload.primitiveLocator.meshIndex)}/` +
        `primitiveIndex=${String(payload.primitiveLocator.primitiveIndex)} under sourceGraphHash ` +
        `${JSON.stringify(payload.identity.sourceGraphHash)} (expected meshLocatorValue=` +
        `${JSON.stringify(derivedMeshLocatorValue)}, primitiveLocatorValue=${JSON.stringify(derivedPrimitiveLocatorValue)}).`,
    };
    return result;
  }

  const adapterResult = prepareGeometryForPrimitive(primitive, {
    identity: payload.identity,
    maxTriangleCountForDeepAnalysis: payload.maxTriangleCountForDeepAnalysis,
    applyAutoSafeRepairs: payload.applyAutoSafeRepairs,
    // RSP-6B CORR2 (2026-09-24): forwarded verbatim from the trusted
    // payload -- this worker never invents or recomputes RSP-6A
    // eligibility itself, see geometry-preparation-worker-protocol.ts's
    // own doc comment on this payload field. Conditionally spread (never
    // an explicit undefined) to satisfy exactOptionalPropertyTypes,
    // mirroring geometry-preparation-adapter.ts's own identical pattern.
    ...(payload.translationEligibility !== undefined ? { translationEligibility: payload.translationEligibility } : {}),
  });

  const preparation: GeometryPreparationResultWire = {
    ...adapterResult.preparationResult,
    vertexRemapPlan:
      adapterResult.preparationResult.vertexRemapPlan !== undefined
        ? toVertexRemapPlanWire(adapterResult.preparationResult.vertexRemapPlan)
        : undefined,
  };

  const result: GeometryPreparationWorkerResult = {
    outcome: "PREPARED",
    preparation,
    mutationApplied: adapterResult.mutationApplied,
    appliedRepairKinds: adapterResult.appliedRepairKinds,
    vertexStreamKnowledge: adapterResult.vertexStreamKnowledge,
  };
  return result;
});
