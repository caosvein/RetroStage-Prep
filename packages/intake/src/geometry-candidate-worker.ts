/**
 * RSP-6C §27: the worker-thread module that runs the REAL RSP-6B -> RSP-6C
 * pipeline (RSP-6C §25) against a real, transient `@gltf-transform/core`
 * `Document` built from already-admitted bytes: real RSP-6B preparation
 * (`prepareGeometryForPrimitive`, `geometry-preparation-adapter.ts`,
 * reused verbatim) THEN, only when it reports
 * `readyForDownstreamSimplification === true`, real RSP-6C candidate
 * generation (`createStaticGeometryCandidateForPrimitive`,
 * `geometry-candidate-adapter.ts`). Never jumps straight from arbitrary
 * raw geometry to the meshoptimizer simplifier (RSP-6C §25).
 *
 * PARSING IS DELIBERATELY DUPLICATED, NOT SHARED, WITH
 * `geometry-preparation-worker.ts`/`gltf-transform-worker.ts`/
 * `preview-subset-prune-worker.ts`: this worker re-parses its own fresh
 * `Document` from the caller-supplied admitted bytes, exactly mirroring
 * those workers' own "no shared live Document across job boundaries"
 * discipline. The registered extension set and `NodeIO` usage
 * (`PlatformIO.readJSON` only, `registerDependencies({})`, never
 * `.read()`/`.write()`/`.setAllowNetwork()`) are kept byte-for-byte
 * identical to `geometry-preparation-worker.ts`'s own, for the same
 * reason: a source that already prepared successfully there is
 * guaranteed to re-parse successfully here too.
 *
 * NEVER IMPORTED AS AN ORDINARY VALUE MODULE: like every worker module in
 * this package, this file calls `runProcessingWorker()` at module load.
 * `geometry-candidate-job.ts` selects it only by trusted-entrypoint name
 * (a `URL`), never by importing this module's own exports.
 *
 * IDENTITY BINDING (RSP-6C §26, "keep CORR3 hardening"): exactly one
 * check, before EITHER RSP-6B or RSP-6C runs (the two stages share the
 * same in-memory primitive/identity for the whole call, so one check up
 * front is sufficient) -- `primitiveLocator` (what this worker actually
 * selects, by array index, in the real parsed `Document`) must derive the
 * same real `InspectionStructuralLocator.value`s that `identity` claims,
 * using this repo's own existing `@retrostage-prep/inspection` locator
 * creators (never a second identity scheme). A mismatch fails closed with
 * `IDENTITY_MISMATCH`: no RSP-6B call, no RSP-6C call, no mutation, no
 * candidate data produced (RSP-6C §26).
 *
 * NO DERIVED GLB OUTPUT: this worker's live `Document` -- including
 * whatever transient RSP-6B accessor mutation and RSP-6C index-buffer
 * replacement occurred -- is never serialized or written back out. Once
 * the handler returns, nothing keeps the `Document` reachable (mirrors
 * `geometry-preparation-worker.ts`'s own "NO DERIVED GLB OUTPUT"
 * discipline; RSP-6C §32 -- a successful result is DERIVED CANDIDATE
 * EVIDENCE, never adopted/exported by this worker).
 *
 * CORR1 (2026-09-24) item 2: `payload.logicalOutputIdentity` (already
 * computed by the trusted orchestration layer, never by this worker) is
 * threaded straight through into `createStaticGeometryCandidateForPrimitive`'s
 * options, unchanged -- this worker never computes or alters it.
 *
 * CORR1 item 4 / CORR2 item 6: real, coarse worker progress via
 * `context.reportProgress()` -- four honest phases (`PARSING` once the
 * `Document` is successfully parsed; `PREPARING` once the real RSP-6B
 * stage has actually completed; `SIMPLIFYING` ONLY when the real RSP-6C
 * stage's own outcome is `GENERATED` or `NO_REDUCTION` -- the two kinds
 * that prove the real, synchronous `MeshoptSimplifier.simplify()` call
 * actually executed; `CANDIDATE_READY` ONLY when that RSP-6C stage's own
 * outcome is `GENERATED`). No phase is ever reported before the work it
 * describes has actually finished, and neither `SIMPLIFYING` nor
 * `CANDIDATE_READY` is ever reported for any outcome kind decided BEFORE
 * the simplifier runs (`NOT_READY_FOR_SIMPLIFICATION`,
 * `UNSUPPORTED_PRIMITIVE`, `RESOURCE_LIMIT`, `SIMPLIFIER_UNSUPPORTED`,
 * `INVALID_REQUEST`, `IDENTITY_MISMATCH`) or for any worker-level early
 * exit (`READ_FAILED`, `BLOCKED_MISSING_REQUIRED_EXTENSION`,
 * `PRIMITIVE_NOT_FOUND`, `IDENTITY_MISMATCH`) -- an early exit simply
 * stops reporting further phases, it never claims a phase it didn't
 * reach. CORR1 originally reported `SIMPLIFYING` for every
 * `candidateOutcome` kind on the (false) premise that the RSP-6C stage
 * "genuinely ran to completion in every case" -- it does not: several
 * outcome kinds are decided by cheap gates before the simplifier is ever
 * invoked (see `static-candidate.ts`'s own gate ordering). CORR2 fixes
 * that overclaim. The one synchronous `MeshoptSimplifier.simplify()`
 * call, when it does run, cannot itself yield intermediate progress (it
 * is a single synchronous WASM call) -- this worker never fabricates
 * fake intermediate percentages to paper over that; `SIMPLIFYING` is
 * reported once, after the whole RSP-6C stage (including that call)
 * returns.
 */
import { NodeIO } from "@gltf-transform/core";
import type { Document, GLTF } from "@gltf-transform/core";
import { KHRLightsPunctual, KHRMaterialsPBRSpecularGlossiness, KHRMaterialsSpecular, KHRMaterialsUnlit, KHRTextureTransform } from "@gltf-transform/extensions";

import { runProcessingWorker } from "@retrostage-prep/processing-jobs";
import type { VertexRemapPlan } from "@retrostage-prep/geometry";
import { createMeshStructuralLocator, createPrimitiveStructuralLocator } from "@retrostage-prep/inspection";

import { prepareGeometryForPrimitive } from "./geometry-preparation-adapter.ts";
import { createStaticGeometryCandidateForPrimitive } from "./geometry-candidate-adapter.ts";
import { glbJsonDocument } from "./glb-json-document.ts";
import type { GeometryPreparationResultWire, GeometryPreparationVertexRemapPlanWire } from "./geometry-preparation-worker-protocol.ts";
import {
  isGeometryCandidateWorkerPayload,
  type GeometryCandidateWorkerResult,
} from "./geometry-candidate-worker-protocol.ts";

const REQUIRED_EXTENSION_MISSING_PATTERN = /^Missing required extension, "(.+)"\.$/;

/** CORR1 item 4: the four honest, coarse worker-progress phases this worker reports, in order. */
const CANDIDATE_WORKER_PROGRESS_PHASES = {
  PARSING: "PARSING",
  PREPARING: "PREPARING",
  SIMPLIFYING: "SIMPLIFYING",
  CANDIDATE_READY: "CANDIDATE_READY",
} as const;
const CANDIDATE_WORKER_PROGRESS_TOTAL_PHASES = 4;

function mustGet<T>(arr: readonly T[], index: number): T {
  const value = arr[index];
  if (value === undefined) {
    throw new Error(`geometry-candidate-worker: internal index ${String(index)} out of bounds (length ${String(arr.length)}).`);
  }
  return value;
}

/**
 * Identical conversion to `geometry-preparation-worker.ts`'s own
 * `toVertexRemapPlanWire` -- deliberately duplicated, not imported (that
 * module cannot be imported as an ordinary value module; see this file's
 * own doc comment). See `geometry-preparation-worker-protocol.ts`'s doc
 * comment, "MAP-SERIALIZATION CORRECTION", for why this conversion
 * exists at all.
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
  if (!isGeometryCandidateWorkerPayload(context.payload)) {
    throw new Error(
      "geometry-candidate-worker received a payload that does not match the expected GeometryCandidateWorkerPayload contract.",
    );
  }
  const payload = context.payload;
  const io = new NodeIO();
  io.registerDependencies({});
  // Kept byte-for-byte identical to geometry-preparation-worker.ts's own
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
      const result: GeometryCandidateWorkerResult = { outcome: "BLOCKED_MISSING_REQUIRED_EXTENSION", extensionName: mustGet(match, 1) };
      return result;
    }
    const result: GeometryCandidateWorkerResult = { outcome: "READ_FAILED", reason: message };
    return result;
  }

  // CORR1 item 4: the Document genuinely parsed -- report PARSING done
  // before doing anything else. Never reported before this point (a
  // READ_FAILED/BLOCKED_MISSING_REQUIRED_EXTENSION exit above never
  // reaches here, so it never claims a phase it didn't reach).
  context.reportProgress({ completed: 1, total: CANDIDATE_WORKER_PROGRESS_TOTAL_PHASES, phase: CANDIDATE_WORKER_PROGRESS_PHASES.PARSING });

  const meshes = document.getRoot().listMeshes();
  const mesh = meshes[payload.primitiveLocator.meshIndex];
  if (mesh === undefined) {
    const result: GeometryCandidateWorkerResult = {
      outcome: "PRIMITIVE_NOT_FOUND",
      reason: `mesh index ${String(payload.primitiveLocator.meshIndex)} is out of bounds (document has ${String(meshes.length)} mesh(es)).`,
    };
    return result;
  }
  const primitives = mesh.listPrimitives();
  const primitive = primitives[payload.primitiveLocator.primitiveIndex];
  if (primitive === undefined) {
    const result: GeometryCandidateWorkerResult = {
      outcome: "PRIMITIVE_NOT_FOUND",
      reason: `primitive index ${String(payload.primitiveLocator.primitiveIndex)} is out of bounds (mesh ${String(payload.primitiveLocator.meshIndex)} has ${String(primitives.length)} primitive(s)).`,
    };
    return result;
  }

  // RSP-6C §26 ("keep CORR3 hardening") -- see this module's own doc
  // comment, "IDENTITY BINDING".
  const derivedMeshLocatorValue = createMeshStructuralLocator(payload.identity.sourceGraphHash, payload.primitiveLocator.meshIndex).value;
  const derivedPrimitiveLocatorValue = createPrimitiveStructuralLocator(
    payload.identity.sourceGraphHash,
    payload.primitiveLocator.meshIndex,
    payload.primitiveLocator.primitiveIndex,
  ).value;
  if (payload.identity.meshLocatorValue !== derivedMeshLocatorValue || payload.identity.primitiveLocatorValue !== derivedPrimitiveLocatorValue) {
    const result: GeometryCandidateWorkerResult = {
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

  // --- RSP-6B stage: real preparation/safe technical cleanup. ---
  const adapterResult = prepareGeometryForPrimitive(primitive, {
    identity: payload.identity,
    maxTriangleCountForDeepAnalysis: payload.maxTriangleCountForDeepAnalysis,
    applyAutoSafeRepairs: payload.applyAutoSafeRepairs,
    ...(payload.translationEligibility !== undefined ? { translationEligibility: payload.translationEligibility } : {}),
  });

  const preparation: GeometryPreparationResultWire = {
    ...adapterResult.preparationResult,
    vertexRemapPlan:
      adapterResult.preparationResult.vertexRemapPlan !== undefined
        ? toVertexRemapPlanWire(adapterResult.preparationResult.vertexRemapPlan)
        : undefined,
  };

  // CORR1 item 4: the real RSP-6B stage above has actually completed --
  // report PREPARING done.
  context.reportProgress({ completed: 2, total: CANDIDATE_WORKER_PROGRESS_TOTAL_PHASES, phase: CANDIDATE_WORKER_PROGRESS_PHASES.PREPARING });

  // --- RSP-6C stage: real candidate generation, layered on top. This
  // adapter itself re-derives NOT_READY_FOR_SIMPLIFICATION from the real
  // `adapterResult.preparationResult.readyForDownstreamSimplification`
  // (RSP-6C §11 point 3) -- this worker never separately short-circuits
  // on that flag itself, so `createStaticGeometryCandidateForPrimitive`
  // remains the single, sole authority for that check (never duplicated
  // logic -- RSP-6C §25/§46). ---
  const candidateOutcome = await createStaticGeometryCandidateForPrimitive(primitive, {
    identity: payload.identity,
    logicalOutputIdentity: payload.logicalOutputIdentity,
    geometryPreparationResult: adapterResult.preparationResult,
    simplification: payload.simplification,
    domainResourceBudget: payload.domainResourceBudget,
    // RSP-6C §32: a worker result is DERIVED CANDIDATE EVIDENCE only --
    // never automatically applied to (and thereby "adopted" as a real
    // mutation of) this worker's own transient Document, which is
    // discarded, unserialized, the instant this handler returns anyway
    // (see this module's own doc comment, "NO DERIVED GLB OUTPUT").
    applyCandidateToDocument: false,
  });

  // CORR2 item 6: SIMPLIFYING is claimed ONLY for the two outcome kinds
  // that prove the real, synchronous `MeshoptSimplifier.simplify()` call
  // actually executed -- GENERATED (it ran and reduced the mesh) and
  // NO_REDUCTION (it ran but produced no size reduction, still a real
  // call). Every other outcome kind (NOT_READY_FOR_SIMPLIFICATION,
  // UNSUPPORTED_PRIMITIVE, RESOURCE_LIMIT, SIMPLIFIER_UNSUPPORTED,
  // INVALID_REQUEST, IDENTITY_MISMATCH) is decided by
  // `createStaticGeometryCandidateForPrimitive` BEFORE the simplifier is
  // ever invoked (see `static-candidate.ts`'s own gate ordering) -- CORR1
  // over-claimed SIMPLIFYING for those too; CORR2 fixes that overclaim.
  // No intra-call progress is ever synthesized either way -- this is
  // still reported once, after the whole RSP-6C stage returns.
  const simplifierActuallyRan = candidateOutcome.outcome.kind === "GENERATED" || candidateOutcome.outcome.kind === "NO_REDUCTION";
  if (simplifierActuallyRan) {
    context.reportProgress({ completed: 3, total: CANDIDATE_WORKER_PROGRESS_TOTAL_PHASES, phase: CANDIDATE_WORKER_PROGRESS_PHASES.SIMPLIFYING });
  }

  // CORR1 item 4 (kept under CORR2): CANDIDATE_READY is claimed ONLY when
  // a candidate was actually generated -- never for NO_REDUCTION,
  // NOT_READY_FOR_SIMPLIFICATION, UNSUPPORTED_PRIMITIVE, RESOURCE_LIMIT,
  // SIMPLIFIER_UNSUPPORTED, INVALID_REQUEST, or IDENTITY_MISMATCH.
  if (candidateOutcome.outcome.kind === "GENERATED") {
    context.reportProgress({ completed: 4, total: CANDIDATE_WORKER_PROGRESS_TOTAL_PHASES, phase: CANDIDATE_WORKER_PROGRESS_PHASES.CANDIDATE_READY });
  }

  const result: GeometryCandidateWorkerResult = {
    outcome: "CANDIDATE_OUTCOME",
    preparation,
    mutationApplied: adapterResult.mutationApplied,
    appliedRepairKinds: adapterResult.appliedRepairKinds,
    vertexStreamKnowledge: adapterResult.vertexStreamKnowledge,
    candidateOutcome: candidateOutcome.outcome,
  };
  return result;
});
