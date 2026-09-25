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
// CORR4 lint pass: `GeometryPreservationAttributeChannel` removed -- it was
// imported but never referenced as a type in this file (the similarly-named
// `resolveGeometryPreservationAttributeChannels` function, imported
// separately below, is a distinct identifier) -- @typescript-eslint/no-unused-vars.
import type { GeometryCandidatePreservationEvaluationOutcome, NumericBuffer, VertexRemapPlan } from "@retrostage-prep/geometry";
import { createMeshStructuralLocator, createPrimitiveStructuralLocator } from "@retrostage-prep/inspection";

import { prepareGeometryForPrimitive } from "./geometry-preparation-adapter.ts";
import { createStaticGeometryCandidateForPrimitive, type GeometryCandidateAdapterResult } from "./geometry-candidate-adapter.ts";
import {
  evaluateGeneratedCandidatePreservation,
  resolveGeometryPreservationAttributeChannels,
  resolveGeometryPreservationUvSeamInputs,
  UV_SEAM_DETECTION_SEMANTIC,
  type GeometryCandidatePreservationAttributeExtractionResolution,
  type GeometryCandidateUvSeamProtectionResolution,
} from "./geometry-candidate-preservation-adapter.ts";
import { glbJsonDocument } from "./glb-json-document.ts";
import type { GeometryPreparationResultWire, GeometryPreparationVertexRemapPlanWire } from "./geometry-preparation-worker-protocol.ts";
import {
  isGeometryCandidateWorkerPayload,
  type GeometryCandidateWorkerResult,
} from "./geometry-candidate-worker-protocol.ts";

const REQUIRED_EXTENSION_MISSING_PATTERN = /^Missing required extension, "(.+)"\.$/;

/**
 * CORR1 item 4 / RSP-6E §40 (Blocker B): the honest, coarse worker-
 * progress phases this worker reports, in order. `VALIDATING_PRESERVATION`
 * is a 5th phase, reported ONLY when `payload.preservationValidation` was
 * supplied (see `totalPhasesForPayload` below) AND the real preservation
 * evaluation actually ran to completion -- never claimed for a legacy,
 * no-preservation-validation payload (that payload's own `totalPhases` is
 * still 4, byte-for-byte as before RSP-6E), and never claimed merely
 * because it was requested if the candidate was never GENERATED.
 */
const CANDIDATE_WORKER_PROGRESS_PHASES = {
  PARSING: "PARSING",
  PREPARING: "PREPARING",
  SIMPLIFYING: "SIMPLIFYING",
  CANDIDATE_READY: "CANDIDATE_READY",
  VALIDATING_PRESERVATION: "VALIDATING_PRESERVATION",
} as const;

/** RSP-6E §40: the progress denominator is decided once, from the payload itself (whether preservation evaluation was requested at all) -- never changed mid-run. */
function totalPhasesForPayload(preservationValidationRequested: boolean): 4 | 5 {
  return preservationValidationRequested ? 5 : 4;
}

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
  const totalPhases = totalPhasesForPayload(payload.preservationValidation !== undefined);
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
  context.reportProgress({ completed: 1, total: totalPhases, phase: CANDIDATE_WORKER_PROGRESS_PHASES.PARSING });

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
  context.reportProgress({ completed: 2, total: totalPhases, phase: CANDIDATE_WORKER_PROGRESS_PHASES.PREPARING });

  // --- RSP-6C stage: real candidate generation, layered on top. This
  // adapter itself re-derives NOT_READY_FOR_SIMPLIFICATION from the real
  // `adapterResult.preparationResult.readyForDownstreamSimplification`
  // (RSP-6C §11 point 3) -- this worker never separately short-circuits
  // on that flag itself, so `createStaticGeometryCandidateForPrimitive`
  // remains the single, sole authority for that check (never duplicated
  // logic -- RSP-6C §25/§46). ---
  // --- RSP-6E stage (Blocker B): real preservation-aware extraction,
  // ONLY when this tier's resolved recipe requested a preservation
  // intent at all (payload.simplification.preservation) -- independent
  // of whether full evaluation (payload.preservationValidation) was ALSO
  // requested (RSP-6E §8/§40: preservation-aware SIMPLIFICATION and
  // preservation EVALUATION are separate, orthogonal opt-ins). Real
  // glTF attribute-channel extraction (NORMAL/TEXCOORD_n/COLOR_n) and
  // the single-source-of-truth UV-seam detection both run here, BEFORE
  // the RSP-6C simplifier call, over this primitive's own real,
  // RSP-6B-prepared POSITION/INDEX accessors -- see
  // `geometry-candidate-preservation-adapter.ts`'s own doc comment.
  const preservationIntent = payload.simplification.preservation;
  let preparedPositionsForPreservation: NumericBuffer | undefined;
  let preparedIndicesForPreservation: NumericBuffer | undefined;
  let attributeExtractionResolution: GeometryCandidatePreservationAttributeExtractionResolution | undefined;
  let uvSeamResolution: GeometryCandidateUvSeamProtectionResolution | undefined;
  // CORR2 Blocker 1 (confirmed defect, now fixed): when required
  // preservation input (a requested ATTRIBUTE_AWARE channel, or
  // requested UV-seam protection) cannot be honestly resolved to READY,
  // this worker records an explicit non-success outcome here and NEVER
  // calls the real simplifier for this candidate -- see the
  // `candidateOutcome` assembly below. Before CORR2, a resolution
  // failure silently became an EMPTY attribute-channel/lock-vertex set
  // and simplification proceeded anyway, downgrading "required
  // protection could not be produced" into "protect nothing" without
  // ever surfacing that distinction to the caller.
  let preservationInputFailure: { readonly kind: "PRESERVATION_INPUT_UNAVAILABLE" | "RESOURCE_LIMIT"; readonly reason: string } | undefined;
  if (preservationIntent !== undefined && payload.preservationResourceBudget !== undefined) {
    const positionAccessorForPreservation = primitive.getAttribute("POSITION");
    const indexAccessorForPreservation = primitive.getIndices();
    if (positionAccessorForPreservation !== null && indexAccessorForPreservation !== null) {
      const positionsArrayForPreservation = positionAccessorForPreservation.getArray();
      const indicesArrayForPreservation = indexAccessorForPreservation.getArray();
      if (positionsArrayForPreservation !== null && indicesArrayForPreservation !== null) {
        preparedPositionsForPreservation = positionsArrayForPreservation;
        preparedIndicesForPreservation = indicesArrayForPreservation;

        attributeExtractionResolution = resolveGeometryPreservationAttributeChannels(primitive, preservationIntent, payload.preservationResourceBudget);
        // CORR3 Blocker 2 ("avoid double-counting attribute budget"): when
        // TEXCOORD_0 was ALSO requested as an ATTRIBUTE_AWARE weighted
        // channel, reuse the SAME already-extracted, already-budget-
        // checked channel for UV-seam detection instead of letting
        // resolveGeometryPreservationUvSeamInputs allocate a second,
        // duplicate Float32Array for the identical accessor.
        const reusableTexcoord0Channel =
          attributeExtractionResolution.kind === "READY"
            ? attributeExtractionResolution.channels.find((channel) => channel.semantic === UV_SEAM_DETECTION_SEMANTIC)
            : undefined;
        // CORR4 Blocker 2 (§4.2/§4.3): the REAL total attribute scalar
        // count the weighted-attribute extraction above already
        // allocated for this candidate -- 0 when that resolution was
        // NOT_REQUESTED or non-READY (a non-READY outcome fails this
        // candidate closed below regardless; the exact value passed here
        // is inert in that case). When `reusableTexcoord0Channel` is
        // defined, resolveGeometryPreservationUvSeamInputs performs no
        // new allocation at all and never consults this value -- so
        // TEXCOORD_0 already owned by the weighted extraction is never
        // double-charged (§4.3). When it is undefined (a fresh TEXCOORD_0
        // extraction is required), this is what lets the UV-seam
        // resolver bound its own allocation against what REMAINS of the
        // budget, not the full budget a second time (§4.1/§4.2).
        const alreadyAllocatedAttributeScalarCount = attributeExtractionResolution.kind === "READY" ? attributeExtractionResolution.allocatedScalarCount : 0;
        uvSeamResolution = resolveGeometryPreservationUvSeamInputs(
          primitive,
          preservationIntent,
          positionsArrayForPreservation,
          indicesArrayForPreservation,
          payload.preservationResourceBudget,
          reusableTexcoord0Channel,
          alreadyAllocatedAttributeScalarCount,
        );

        // CORR2 Blocker 1/§13: `NOT_REQUESTED`/`READY` are the only two
        // outcomes that let simplification proceed; every other kind
        // from EITHER resolution means required preservation input could
        // not be honestly produced, and must fail closed BEFORE the
        // simplifier is ever invoked. Attribute-channel failure is
        // checked first only for a deterministic single reported reason
        // when both happen to fail simultaneously -- both are equally
        // fail-closed.
        if (attributeExtractionResolution.kind === "INPUT_UNAVAILABLE" || attributeExtractionResolution.kind === "INVALID_CHANNEL") {
          preservationInputFailure = { kind: "PRESERVATION_INPUT_UNAVAILABLE", reason: attributeExtractionResolution.reason };
        } else if (attributeExtractionResolution.kind === "RESOURCE_LIMIT") {
          preservationInputFailure = { kind: "RESOURCE_LIMIT", reason: attributeExtractionResolution.reason };
        } else if (uvSeamResolution.kind === "INPUT_UNAVAILABLE") {
          preservationInputFailure = { kind: "PRESERVATION_INPUT_UNAVAILABLE", reason: uvSeamResolution.reason };
        } else if (uvSeamResolution.kind === "RESOURCE_LIMIT") {
          preservationInputFailure = { kind: "RESOURCE_LIMIT", reason: uvSeamResolution.reason };
        }
      }
    }
    // A `null`/unusable POSITION or index accessor here is not a failure
    // of THIS stage -- it is left for the RSP-6C stage below to report
    // honestly (UNSUPPORTED_PRIMITIVE / a thrown structural-invariant
    // error, exactly as it already does for a request with no
    // preservation intent at all); this stage simply supplies no
    // attribute channels/lock in that case (neither resolution function
    // is even called, so `preservationInputFailure` stays `undefined`
    // and the RSP-6C stage below reports its own honest outcome).
  }

  // CORR2 Blocker 1: a real, required preservation-input failure bypasses
  // `createStaticGeometryCandidateForPrimitive` entirely -- the
  // meshoptimizer simplifier is NEVER invoked once required protection
  // could not be honestly resolved.
  let candidateOutcome: GeometryCandidateAdapterResult;
  if (preservationInputFailure !== undefined) {
    candidateOutcome = { outcome: preservationInputFailure, appliedToDocument: false };
  } else {
    candidateOutcome = await createStaticGeometryCandidateForPrimitive(primitive, {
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
      ...(attributeExtractionResolution?.kind === "READY" ? { attributeChannels: attributeExtractionResolution.channels } : {}),
      ...(uvSeamResolution?.kind === "READY" ? { uvSeamLockedVertexIndices: uvSeamResolution.lockedVertexIndices } : {}),
    });
  }

  // CORR2 item 6: SIMPLIFYING is claimed ONLY for the two outcome kinds
  // that prove the real, synchronous `MeshoptSimplifier.simplify()` call
  // actually executed -- GENERATED (it ran and reduced the mesh) and
  // NO_REDUCTION (it ran but produced no size reduction, still a real
  // call). Every other outcome kind (NOT_READY_FOR_SIMPLIFICATION,
  // UNSUPPORTED_PRIMITIVE, RESOURCE_LIMIT, SIMPLIFIER_UNSUPPORTED,
  // INVALID_REQUEST, IDENTITY_MISMATCH, and RSP-6E CORR2's own
  // PRESERVATION_INPUT_UNAVAILABLE) is decided BEFORE the simplifier is
  // ever invoked (see `static-candidate.ts`'s own gate ordering, and this
  // worker's own preservation-input gate above) -- CORR1 over-claimed
  // SIMPLIFYING for those too; CORR2 fixes that overclaim. No intra-call
  // progress is ever synthesized either way -- this is still reported
  // once, after the whole RSP-6C stage returns.
  const simplifierActuallyRan = candidateOutcome.outcome.kind === "GENERATED" || candidateOutcome.outcome.kind === "NO_REDUCTION";
  if (simplifierActuallyRan) {
    context.reportProgress({ completed: 3, total: totalPhases, phase: CANDIDATE_WORKER_PROGRESS_PHASES.SIMPLIFYING });
  }

  // --- RSP-6E stage (Blocker B, CORR2 Blocker 2/§3): real preservation
  // EVALUATION, ONLY when (a) this tier's resolved recipe requested it
  // (payload.preservationValidation), (b) the RSP-6C stage above
  // actually produced a GENERATED candidate (RSP-6E §39: evaluation
  // evidence is never fabricated for NO_REDUCTION/
  // NOT_READY_FOR_SIMPLIFICATION/PRESERVATION_INPUT_UNAVAILABLE/etc.),
  // and (c) this primitive's own prepared positions/indices/UV-seam
  // resolution were successfully computed above (preservationIntent !==
  // undefined implies payload.preservationResourceBudget was supplied
  // too -- isGeometryCandidateWorkerPayload enforces this pairing).
  // VALIDATING_PRESERVATION is reported ONLY once the real, synchronous
  // evaluateGeometryCandidatePreservation call has actually returned --
  // never claimed merely because it was requested. CORR2 §3: the SAME
  // `uvSeamResolution` already computed above (before simplification) is
  // reused here directly -- this adapter/worker pairing never resolves
  // UV-seam inputs a second, redundant time.
  let preservationEvaluation: GeometryCandidatePreservationEvaluationOutcome | undefined;
  if (
    payload.preservationValidation !== undefined &&
    payload.preservationResourceBudget !== undefined &&
    preservationIntent !== undefined &&
    candidateOutcome.outcome.kind === "GENERATED" &&
    preparedPositionsForPreservation !== undefined &&
    preparedIndicesForPreservation !== undefined &&
    uvSeamResolution !== undefined
  ) {
    preservationEvaluation = evaluateGeneratedCandidatePreservation(
      primitive,
      mesh.listPrimitives(),
      {
        identity: payload.identity,
        logicalOutputIdentity: payload.logicalOutputIdentity,
        preservationIntent,
        validationPolicy: payload.preservationValidation,
        resourceBudget: payload.preservationResourceBudget,
      },
      preparedPositionsForPreservation,
      preparedIndicesForPreservation,
      candidateOutcome.outcome.candidate.indices,
      uvSeamResolution,
    );
    // CORR2 Blocker 2 (confirmed defect, now fixed): reported BEFORE
    // CANDIDATE_READY below -- for a preservation-aware request, a
    // candidate is not honestly "ready" until its required preservation
    // evaluation has actually finished. Before CORR2, CANDIDATE_READY was
    // reported unconditionally above this block, the instant
    // `candidateOutcome.outcome.kind === "GENERATED"` was known --
    // semantically false ordering (PARSING -> PREPARING -> SIMPLIFYING ->
    // CANDIDATE_READY -> VALIDATING_PRESERVATION) for a preservation-
    // aware request. The corrected order is PARSING -> PREPARING ->
    // SIMPLIFYING -> VALIDATING_PRESERVATION -> CANDIDATE_READY.
    context.reportProgress({ completed: 4, total: totalPhases, phase: CANDIDATE_WORKER_PROGRESS_PHASES.VALIDATING_PRESERVATION });
  }

  // CORR1 item 4, reordered by CORR2 Blocker 2: CANDIDATE_READY is
  // claimed ONLY when a candidate was actually generated AND -- for a
  // preservation-aware request that also requested full evaluation --
  // that evaluation has actually completed (`preservationEvaluation !==
  // undefined`). A legacy request (no `preservationValidation`) is
  // unaffected: its own `totalPhases` is still 4 and this is the same
  // "GENERATED only" condition as before RSP-6E. Never for NO_REDUCTION,
  // NOT_READY_FOR_SIMPLIFICATION, UNSUPPORTED_PRIMITIVE, RESOURCE_LIMIT,
  // SIMPLIFIER_UNSUPPORTED, INVALID_REQUEST, IDENTITY_MISMATCH, or
  // PRESERVATION_INPUT_UNAVAILABLE.
  const requiredPreservationEvaluationCompleted = payload.preservationValidation === undefined || preservationEvaluation !== undefined;
  if (candidateOutcome.outcome.kind === "GENERATED" && requiredPreservationEvaluationCompleted) {
    context.reportProgress({ completed: totalPhases, total: totalPhases, phase: CANDIDATE_WORKER_PROGRESS_PHASES.CANDIDATE_READY });
  }

  const result: GeometryCandidateWorkerResult = {
    outcome: "CANDIDATE_OUTCOME",
    preparation,
    mutationApplied: adapterResult.mutationApplied,
    appliedRepairKinds: adapterResult.appliedRepairKinds,
    vertexStreamKnowledge: adapterResult.vertexStreamKnowledge,
    candidateOutcome: candidateOutcome.outcome,
    ...(preservationEvaluation !== undefined ? { preservationEvaluation } : {}),
  };
  return result;
});
