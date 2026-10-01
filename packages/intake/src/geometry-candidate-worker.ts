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
import {
  checkGeometryPreparedBasis,
  createGeometryAttributeCandidate,
  createGeometryPrecisionCandidate,
  evaluateTangentNecessity,
  GEOMETRY_ATTRIBUTE_PARAMETERS_VERSION,
  GEOMETRY_PRECISION_PARAMETERS_VERSION,
  type GeometryCandidatePreservationEvaluationOutcome,
  type GeometryPrecisionTopologyBasisKind,
  type NumericBuffer,
  type ResolvedGeometryPrecisionParameters,
  type ResolvedPositionQuantizationPolicy,
  type VertexRemapPlan,
  repairTangentsForCandidate,
  type TangentRepairOutcome,
  type AssetSafeCleanupEvidence,
} from "@retrostage-prep/geometry";
import { createMeshStructuralLocator, createPrimitiveStructuralLocator } from "@retrostage-prep/inspection";
import type { LogicalOutputIdentity } from "@retrostage-prep/contracts";

import { runAssetSafeCleanupOnDocument } from "./asset-safe-cleanup-adapter.ts";
import { applyGeometryAttributeCandidateToPrimitive, resolveGeometryAttributeInputs } from "./geometry-attribute-adapter.ts";
import { prepareGeometryForPrimitive } from "./geometry-preparation-adapter.ts";
import {
  applyGeometryPrecisionCandidateToPrimitive,
  resolveMeshSharedPositionQuantizationOrigin,
  type GeometryPrecisionBasisResolution,
} from "./geometry-precision-adapter.ts";
import { resolveAttributeCandidateTangentChangeFacts, resolveEffectiveNormalTextureTexCoord, resolveTangentNecessityEvidence } from "./tangent-necessity-adapter.ts";
import { applyTangentRegenerationCandidateToPrimitive } from "./tangent-regeneration-adapter.ts";
import { createStaticGeometryCandidateForPrimitive, type GeometryCandidateAdapterResult } from "./geometry-candidate-adapter.ts";
import {
  buildAttributeQuantizationEvidenceInput,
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
  isGeometryPrecisionOnlyWorkerPayload,
  type GeometryAttributeWorkerOutcome,
  type GeometryCandidateWorkerResult,
  type GeometryPrecisionWorkerOutcome,
} from "./geometry-candidate-worker-protocol.ts";
import { resolveGeometryPrecisionOnlyTopologyStage, type GeometryPrecisionOnlyTopologyStage } from "./geometry-precision-only-topology-stage.ts";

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
  CLEANING_ASSETS: "CLEANING_ASSETS",
  PREPARING: "PREPARING",
  SIMPLIFYING: "SIMPLIFYING",
  QUANTIZING_GEOMETRY: "QUANTIZING_GEOMETRY",
  REPAIRING_TANGENTS: "REPAIRING_TANGENTS",
  CANDIDATE_READY: "CANDIDATE_READY",
  VALIDATING_PRESERVATION: "VALIDATING_PRESERVATION",
} as const;

/** RSP-6E §40/RSP-6F-B §22/RSP-6F-D: the progress denominator is decided once, from the payload itself (whether preservation evaluation, Geometry Precision, and/or tangent repair were requested at all) -- never changed mid-run. */
function totalPhasesForPayload(
  preservationValidationRequested: boolean,
  geometryPrecisionRequested: boolean,
  tangentRegenerationRequested: boolean,
  assetSafeCleanupRequested: boolean,
  // RSP-6G-C (DI-1): a precision-only payload has no SIMPLIFYING phase (the
  // simplifier never runs), so its denominator is one lower. Legacy payloads
  // pass `false` and keep the exact legacy numbering.
  precisionOnly = false,
): number {
  let total = precisionOnly ? 3 : 4;
  // RSP-6G-B1: CLEANING_ASSETS is a real extra phase, present ONLY when
  // cleanup was requested -- a legacy payload's denominator/numbering is
  // byte-for-byte unchanged.
  if (assetSafeCleanupRequested) {
    total += 1;
  }
  if (geometryPrecisionRequested) {
    total += 1;
  }
  if (tangentRegenerationRequested) {
    total += 1;
  }
  if (preservationValidationRequested) {
    total += 1;
  }
  return total;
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
  // RSP-6G-C (DI-1): two payload kinds share this worker -- the legacy
  // simplification payload and the precision-only payload (validated by
  // separate, non-overlapping guards: a payload with the `precisionOnly`
  // marker is never a legacy payload).
  if (!isGeometryCandidateWorkerPayload(context.payload) && !isGeometryPrecisionOnlyWorkerPayload(context.payload)) {
    throw new Error(
      "geometry-candidate-worker received a payload that does not match the expected GeometryCandidateWorkerPayload contract.",
    );
  }
  const payload = context.payload;
  // The topology request this job carries: a legacy simplification request, or
  // the precision-only marker (never both -- the guards forbid it).
  const topologyRequest =
    "precisionOnly" in payload
      ? ({ kind: "PRECISION_ONLY", precisionOnly: payload.precisionOnly } as const)
      : ({ kind: "SIMPLIFICATION", simplification: payload.simplification } as const);
  const precisionOnlyRequested = topologyRequest.kind === "PRECISION_ONLY";
  const geometryPrecisionRequested = payload.geometryPrecision !== undefined;
  const tangentRegenerationRequested = payload.tangentRegeneration !== undefined;
  const assetSafeCleanupRequested = payload.assetSafeCleanup !== undefined;
  const totalPhases = totalPhasesForPayload(payload.preservationValidation !== undefined, geometryPrecisionRequested, tangentRegenerationRequested, assetSafeCleanupRequested, precisionOnlyRequested);
  // RSP-6F-B §22/CORR1-style honest progress discipline, extended by
  // RSP-6F-D: when Geometry Precision was requested, QUANTIZING_GEOMETRY
  // becomes phase 4 (after SIMPLIFYING); when tangent repair was also
  // (or instead) requested, REPAIRING_TANGENTS occupies the next phase
  // after whichever of PARSING/PREPARING/SIMPLIFYING/QUANTIZING_GEOMETRY
  // actually ran; VALIDATING_PRESERVATION -- if also requested -- always
  // occupies the phase after that. When neither Geometry Precision nor
  // tangent repair was requested, this is byte-for-byte the pre-RSP-6F-B
  // numbering (VALIDATING_PRESERVATION at phase 4). CANDIDATE_READY is
  // always reported at `completed: totalPhases` (unchanged), so it never
  // needs its own step constant.
  // RSP-6G-B1: when cleanup was requested, CLEANING_ASSETS is phase 2 and
  // every later phase shifts by one (offset 0 -- byte-for-byte legacy
  // numbering -- when it was not).
  const cleanupPhaseOffset = assetSafeCleanupRequested ? 1 : 0;
  const cleaningAssetsStep = 2;
  const preparingStep = 2 + cleanupPhaseOffset;
  const simplifyingStep = 3 + cleanupPhaseOffset;
  // RSP-6G-C (DI-1): a precision-only job has no SIMPLIFYING phase, so
  // QUANTIZING_GEOMETRY follows PREPARING directly (legacy: unchanged).
  const quantizingGeometryStep = (precisionOnlyRequested ? 3 : 4) + cleanupPhaseOffset;
  const repairingTangentsStep = quantizingGeometryStep + (geometryPrecisionRequested ? 1 : 0);
  const validatingPreservationStep = repairingTangentsStep + (tangentRegenerationRequested ? 1 : 0);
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

  // --- RSP-6G-B1: asset-safe cleanup of the DERIVED Document. This is
  // the FIRST mutation this job performs (strictly after the identity-
  // binding check above, so an IDENTITY_MISMATCH/PRIMITIVE_NOT_FOUND
  // exit still performs no mutation at all, RSP-6C §26) and strictly
  // BEFORE the Stage-40 basis resolution, RSP-6B preparation, RSP-6C
  // simplification and every later stage below -- every downstream stage
  // therefore consumes the cleaned derived state. `mesh`/`primitive`
  // above stay valid: cleanup never disposes a Mesh or Primitive
  // (meshes/primitives are report-only classes), and never alters any
  // primitive's vertex values or index connectivity. The source bytes
  // and `payload.gltfJson` are never written (read-only observation).
  // A cleanup failure is TERMINAL for this job: it is reported
  // explicitly, never silently continued past with an uncleaned
  // Document while the result still claims cleanup.
  let assetSafeCleanupEvidence: AssetSafeCleanupEvidence | undefined;
  if (payload.assetSafeCleanup !== undefined) {
    const cleanupRun = runAssetSafeCleanupOnDocument(document, {
      json: payload.gltfJson,
      identity: {
        sourceGraphHash: payload.identity.sourceGraphHash,
        ...(payload.identity.contentSelectionIdentityValue !== undefined ? { contentSelectionIdentityValue: payload.identity.contentSelectionIdentityValue } : {}),
      },
      resourceBudget: payload.assetSafeCleanup.resourceBudget,
    });
    if (cleanupRun.status === "FAILED") {
      const result: GeometryCandidateWorkerResult = {
        outcome: "ASSET_SAFE_CLEANUP_FAILED",
        failureCode: cleanupRun.failureCode,
        reason: cleanupRun.reason,
      };
      return result;
    }
    assetSafeCleanupEvidence = cleanupRun.evidence;
    // The real cleanup pass has actually completed -- report it (never
    // before this point, never for a failed pass).
    context.reportProgress({ completed: cleaningAssetsStep, total: totalPhases, phase: CANDIDATE_WORKER_PROGRESS_PHASES.CLEANING_ASSETS });
  }

  // --- RSP-6F Stage 40 basis resolution: mesh-shared POSITION
  // quantization origin, resolved from the immutable SOURCE mesh BEFORE
  // any per-primitive RSP-6B mutation below (RSP-6F-B §19/§59: basis
  // resolution ownership belongs to this glTF/intake integration layer,
  // and MUST happen before per-primitive mutation so every primitive
  // sharing this glTF Mesh resolves the identical origin, independent of
  // per-primitive worker invocation order -- this worker re-parses its
  // OWN fresh Document every invocation, so this is what makes
  // mesh-shared basis resolution deterministic across independent
  // per-primitive jobs). Only attempted when this tier's resolved
  // recipe actually requested a QUANTIZE position policy -- a NONE
  // policy never resolves a basis at all (RSP-6F-B §19 "never a
  // primitive-local fail-open fallback" -- there is nothing to fall
  // open FROM when quantization was never requested).
  let basisResolution: GeometryPrecisionBasisResolution | undefined;
  if (payload.geometryPrecision !== undefined && payload.geometryPrecision.positionPolicy.kind === "QUANTIZE") {
    basisResolution = resolveMeshSharedPositionQuantizationOrigin(mesh.listPrimitives(), payload.geometryPrecision.basisResourceBudget);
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
  context.reportProgress({ completed: preparingStep, total: totalPhases, phase: CANDIDATE_WORKER_PROGRESS_PHASES.PREPARING });

  // --- RSP-6G-C DF-1 prepared-basis guard. When the caller resolved this
  // tier's target against an exact RSP-6B prepared triangle count, this
  // worker's OWN fresh preparation run must reproduce that exact count.
  // A difference is terminal and fail-closed: no retry, no recompute, no
  // clamp, no mutation, and -- because this sits BEFORE preservation
  // extraction, the simplifier and every Stage-40 step -- no candidate is
  // produced and the simplifier never runs. A missing observed count
  // (undefined `triangleCountAfter`) can never match an expected basis.
  // Legacy payloads carry no `expectedPreparedBasis` and skip this block
  // entirely (their behaviour is unchanged).
  if (payload.expectedPreparedBasis !== undefined) {
    const observedPreparedTriangleCount = adapterResult.preparationResult.metrics.triangleCountAfter;
    const expectedPreparedTriangleCount = payload.expectedPreparedBasis.preparedTriangleCount;
    if (
      observedPreparedTriangleCount === undefined ||
      checkGeometryPreparedBasis({ preparedTriangleCount: expectedPreparedTriangleCount }, { preparedTriangleCount: observedPreparedTriangleCount }).kind !== "MATCH"
    ) {
      const result: GeometryCandidateWorkerResult = {
        outcome: "PREPARED_BASIS_MISMATCH",
        reasonCode: "PREPARED_BASIS_MISMATCH",
        field: "PREPARED_TRIANGLE_COUNT",
        expectedPreparedTriangleCount,
        ...(observedPreparedTriangleCount !== undefined ? { actualPreparedTriangleCount: observedPreparedTriangleCount } : {}),
      };
      return result;
    }
  }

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
  // RSP-6G-C (DI-1): a precision-only job's evidence intent is the closed,
  // derived BASELINE intent carried on its marker (there is no simplification
  // request to read one from).
  const preservationIntent = topologyRequest.kind === "PRECISION_ONLY" ? topologyRequest.precisionOnly.preservationIntent : topologyRequest.simplification.preservation;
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
  //
  // RSP-6G-C (DI-1): a PRECISION-ONLY job never reaches the simplifier at all.
  // Its topology stage is `resolveGeometryPrecisionOnlyTopologyStage`'s own
  // structured outcome (`NO_TOPOLOGY_REDUCTION` when every gate passes) --
  // recorded in `precisionOnlyTopologyStage`, with `candidateOutcome`
  // deliberately left `undefined` (there is no simplification outcome, and none
  // is ever fabricated).
  let candidateOutcome: GeometryCandidateAdapterResult | undefined;
  let precisionOnlyTopologyStage: GeometryPrecisionOnlyTopologyStage | undefined;
  if (topologyRequest.kind === "PRECISION_ONLY") {
    precisionOnlyTopologyStage = resolveGeometryPrecisionOnlyTopologyStage(primitive, {
      geometryPreparationResult: adapterResult.preparationResult,
      domainResourceBudget: payload.domainResourceBudget,
      ...(preservationInputFailure !== undefined ? { preservationInputFailure } : {}),
    });
  } else if (preservationInputFailure !== undefined) {
    candidateOutcome = { outcome: preservationInputFailure, appliedToDocument: false };
  } else {
    candidateOutcome = await createStaticGeometryCandidateForPrimitive(primitive, {
      identity: payload.identity,
      logicalOutputIdentity: payload.logicalOutputIdentity,
      geometryPreparationResult: adapterResult.preparationResult,
      simplification: topologyRequest.simplification,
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
  //
  // RSP-6G-C (DI-1): in a precision-only job `candidateOutcome` is `undefined`,
  // so `simplifierActuallyRan` is (truthfully) `false`: SIMPLIFYING is never
  // reported and the simplifier was never invoked. The facts every later stage
  // needs are derived once, here, from whichever topology stage ran:
  // `generatedTopologyIndices` (a GENERATED simplification's indices, else
  // `undefined`) and `topologyStageConcluded` (the gate Stage 40, tangent
  // repair and evaluation use -- a real, concluded topology basis exists).
  const legacyTopologyOutcome = candidateOutcome?.outcome;
  const simplifierActuallyRan = legacyTopologyOutcome?.kind === "GENERATED" || legacyTopologyOutcome?.kind === "NO_REDUCTION";
  const generatedTopologyIndices = legacyTopologyOutcome?.kind === "GENERATED" ? legacyTopologyOutcome.candidate.indices : undefined;
  const topologyStageConcluded = simplifierActuallyRan || precisionOnlyTopologyStage?.kind === "NO_TOPOLOGY_REDUCTION";
  if (simplifierActuallyRan) {
    context.reportProgress({ completed: simplifyingStep, total: totalPhases, phase: CANDIDATE_WORKER_PROGRESS_PHASES.SIMPLIFYING });
  }

  // --- RSP-6F Stage 40: real POSITION quantization, layered on top of
  // whatever real RSP-6C topology outcome (GENERATED or NO_REDUCTION)
  // the stage above actually produced -- RSP-6F-B §11 "NO_REDUCTION
  // must never mean skip Stage 40 entirely". Only attempted once the
  // simplifier stage has genuinely run (`simplifierActuallyRan`) --
  // mirrors the RSP-6C/RSP-6E gating discipline above exactly: a
  // NOT_READY_FOR_SIMPLIFICATION/UNSUPPORTED_PRIMITIVE/RESOURCE_LIMIT/
  // SIMPLIFIER_UNSUPPORTED/INVALID_REQUEST/IDENTITY_MISMATCH/
  // PRESERVATION_INPUT_UNAVAILABLE outcome never reaches Stage 40
  // either. ---
  let geometryPrecisionOutcome: GeometryPrecisionWorkerOutcome | undefined;
  // CORR3 Blocker 1: this Stage-40 request's own distinct FINAL
  // LogicalOutputIdentity -- captured the instant payload.geometryPrecision
  // is known defined (paired 1:1 with payload.geometryPrecisionLogicalOutputIdentity
  // by isGeometryCandidateWorkerPayload's own wire-protocol validation),
  // reused below by the finalLogicalOutputIdentity computation so
  // preservation evaluation never falls back to guessing which identity
  // the final requested candidate actually carries.
  let geometryPrecisionFinalLogicalOutputIdentity: LogicalOutputIdentity | undefined;
  // RSP-6G-B2: the SAME Stage-40 candidate's static NORMAL/TEXCOORD_n
  // attribute half -- `undefined` (never attempted) unless the payload's
  // own Stage-40 request carried an `attributes` request AND the position
  // half above reached GENERATED (one candidate, one identity: with no
  // GENERATED position half there is no candidate to add attribute work
  // to, and no attribute outcome is fabricated).
  let geometryAttributeOutcome: GeometryAttributeWorkerOutcome | undefined;
  if (payload.geometryPrecision !== undefined && topologyStageConcluded) {
    const geometryPrecisionRequest = payload.geometryPrecision;
    // CORR3 Blocker 1: payload.geometryPrecision is defined here, so the
    // wire-protocol pairing enforced by isGeometryCandidateWorkerPayload
    // guarantees payload.geometryPrecisionLogicalOutputIdentity is too --
    // re-checked explicitly rather than merely asserted, mirroring this
    // repository's own "never silently trust, defensive re-check"
    // discipline (see geometry-candidate-ladder-job.ts's own equivalent
    // comment on geometryPrecisionExecution).
    const geometryPrecisionLogicalOutputIdentity = payload.geometryPrecisionLogicalOutputIdentity;
    if (geometryPrecisionLogicalOutputIdentity === undefined) {
      throw new Error(
        "geometry-candidate-worker: internal invariant violation -- payload.geometryPrecision is defined but payload.geometryPrecisionLogicalOutputIdentity is not (isGeometryCandidateWorkerPayload should have rejected this payload).",
      );
    }
    geometryPrecisionFinalLogicalOutputIdentity = geometryPrecisionLogicalOutputIdentity;
    // RSP-6F-B §38/§39/§73: the effective vertex/index domain Stage 40
    // quantizes over is the SAME prepared (post-RSP-6B) POSITION domain
    // RSP-6C itself consumed, together with whichever effective indices
    // that real topology outcome actually produced -- the RSP-6C
    // candidate's own `indices` for GENERATED_TOPOLOGY_CANDIDATE, or the
    // prepared effective index domain itself (this live, RSP-6B-prepared
    // primitive's own current index accessor) for NO_TOPOLOGY_REDUCTION.
    const positionsForStage40 = primitive.getAttribute("POSITION")?.getArray();
    // RSP-6G-C (DI-1): `generatedTopologyIndices` is defined exactly when a real
    // GENERATED simplification exists (identical to the previous direct check);
    // a precision-only job never has one, so its basis is always the prepared
    // primitive as it is (`NO_TOPOLOGY_REDUCTION`).
    const indicesForStage40 = generatedTopologyIndices ?? primitive.getIndices()?.getArray();
    const topologyBasisKind: GeometryPrecisionTopologyBasisKind = generatedTopologyIndices !== undefined ? "GENERATED_TOPOLOGY_CANDIDATE" : "NO_TOPOLOGY_REDUCTION";

    if (positionsForStage40 === undefined || positionsForStage40 === null || indicesForStage40 === undefined || indicesForStage40 === null) {
      // Internal invariant violation, not a legitimate/expected terminal
      // state: `simplifierActuallyRan` already proves RSP-6C itself read
      // a real POSITION/index accessor pair moments ago -- a `null`/
      // `undefined` accessor here would mean this primitive's own
      // POSITION/INDEX vanished between the RSP-6C call and here, which
      // this worker never does (RSP-6F-B §34 POSITION-only physical
      // scope; nothing above this point removes an accessor).
      geometryPrecisionOutcome = {
        kind: "INVALID_REQUEST",
        reason: "geometry-candidate-worker: primitive lost its POSITION/INDEX accessor before Stage 40 could run -- internal invariant violation.",
      };
    } else if (geometryPrecisionRequest.positionPolicy.kind === "QUANTIZE" && basisResolution?.kind !== "READY") {
      // RSP-6F-B §19: a QUANTIZE policy with no READY basis is an honest,
      // expected terminal state (an unsupported/degenerate mesh-shared
      // domain, or a resource-budget rejection during basis resolution)
      // -- never a primitive-local fail-open fallback to an
      // unquantized/zero-origin basis.
      geometryPrecisionOutcome =
        basisResolution === undefined
          ? { kind: "BASIS_UNAVAILABLE", reason: "internal invariant violation: QUANTIZE policy requested but basis resolution was never attempted." }
          : basisResolution.kind === "RESOURCE_LIMIT"
            ? { kind: "BASIS_RESOURCE_LIMIT", reason: basisResolution.reason }
            : { kind: "BASIS_UNAVAILABLE", reason: basisResolution.reason };
    } else {
      const positionPolicy = geometryPrecisionRequest.positionPolicy;
      let position: ResolvedPositionQuantizationPolicy;
      if (positionPolicy.kind === "NONE") {
        position = { kind: "NONE" };
      } else {
        // RSP-6F-B §19/§53: STEP is recipe-authored (already parsed onto
        // `geometryPrecisionRequest.positionPolicy.step` by the trusted
        // `geometry-precision-recipe.ts` parser, upstream of this
        // worker); ORIGIN is this glTF-layer adapter's own mesh-shared
        // resolution above. The two are combined only here, at the exact
        // point Stage 40 actually runs.
        const readyBasis = basisResolution as Extract<GeometryPrecisionBasisResolution, { readonly kind: "READY" }>;
        position = {
          kind: "QUANTIZE",
          basis: {
            x: { origin: readyBasis.origin[0], step: positionPolicy.step },
            y: { origin: readyBasis.origin[1], step: positionPolicy.step },
            z: { origin: readyBasis.origin[2], step: positionPolicy.step },
          },
        };
      }
      const parameters: ResolvedGeometryPrecisionParameters = {
        parametersVersion: GEOMETRY_PRECISION_PARAMETERS_VERSION,
        intent: geometryPrecisionRequest.geometryPrecisionIntent,
        position,
      };
      geometryPrecisionOutcome = createGeometryPrecisionCandidate({
        identity: payload.identity,
        // CORR3 Blocker 1: the Stage-40 candidate's own distinct FINAL
        // identity -- never payload.logicalOutputIdentity (which now
        // names the Stage-30 topology INTERMEDIATE once Stage 40
        // materially exists).
        logicalOutputIdentity: geometryPrecisionLogicalOutputIdentity,
        topologyBasisKind,
        preparedPositions: positionsForStage40,
        indices: indicesForStage40,
        parameters,
        resourceBudget: geometryPrecisionRequest.quantizationResourceBudget,
      });
      // RSP-6F-B §65 "No auto-adoption": mutating the live Document's
      // POSITION accessor is never automatic -- only when the caller's
      // own resolved recipe explicitly asked for it via
      // `applyToDocument`, and only for a real GENERATED candidate.
      // Mirrors RSP-6C's own `applyCandidateToDocument` discipline
      // exactly (this worker itself never derives/serializes a GLB
      // either way -- see this module's own doc comment, "NO DERIVED
      // GLB OUTPUT" -- so this mutation only ever affects RSP-6E
      // preservation evaluation's own in-memory candidate raster below,
      // never anything persisted).
      if (geometryPrecisionOutcome.kind === "GENERATED" && geometryPrecisionRequest.applyToDocument) {
        applyGeometryPrecisionCandidateToPrimitive(primitive, geometryPrecisionOutcome.candidate);
      }
    }

    // --- RSP-6G-B2: static ATTRIBUTE quantization -- the second half of
    // the SAME Stage-40 candidate, always AFTER position quantization
    // (fixed internal call order, never left to the planner's same-stage
    // author-order limitation) and always BEFORE tangent necessity
    // (attribute quantization invalidates tangent correctness). It runs
    // over the SAME prepared vertex domain the position half consumed
    // (simplification changes indices only, never vertices) with the
    // FINAL Stage-40 candidate indices. Every failure is explicit and
    // terminal for the candidate -- a non-GENERATED attribute outcome is
    // never reinterpreted as success (see `finalRequestedCandidateGenerated`
    // below). The pure quantizers never mutate the source accessor
    // arrays; the live Document is touched only when the caller's own
    // `applyToDocument` asks for it, through a clone/rebind that never
    // mutates a possibly-shared accessor in place.
    if (geometryPrecisionRequest.attributes !== undefined && geometryPrecisionOutcome?.kind === "GENERATED") {
      const attributeRequest = geometryPrecisionRequest.attributes;
      const attributeInputs = resolveGeometryAttributeInputs(primitive, attributeRequest.normal, attributeRequest.texcoord);
      if (attributeInputs.kind === "READY") {
        geometryAttributeOutcome = createGeometryAttributeCandidate({
          identity: payload.identity,
          // One Stage-40 candidate, one identity: the SAME final identity
          // the position half carries -- never a second, attribute-only one.
          logicalOutputIdentity: geometryPrecisionLogicalOutputIdentity,
          vertexCount: attributeInputs.vertexCount,
          indices: geometryPrecisionOutcome.candidate.indices,
          normals: attributeInputs.normals,
          texcoordSets: attributeInputs.texcoordSets,
          parameters: {
            parametersVersion: GEOMETRY_ATTRIBUTE_PARAMETERS_VERSION,
            intent: geometryPrecisionRequest.geometryPrecisionIntent,
            normal: attributeRequest.normal,
            texcoord: attributeRequest.texcoord,
          },
          resourceBudget: attributeRequest.resourceBudget,
        });
        if (geometryAttributeOutcome.kind === "GENERATED" && geometryPrecisionRequest.applyToDocument) {
          applyGeometryAttributeCandidateToPrimitive(primitive, geometryAttributeOutcome.candidate);
        }
      } else {
        geometryAttributeOutcome = attributeInputs;
      }
    }
    context.reportProgress({ completed: quantizingGeometryStep, total: totalPhases, phase: CANDIDATE_WORKER_PROGRESS_PHASES.QUANTIZING_GEOMETRY });
  }

  // --- CORR2 (RSP-6F-A+B, this milestone) Blocker 2: the FINAL
  // REQUESTED candidate -- the thing preservation evaluation and
  // CANDIDATE_READY must both key off -- is no longer simply
  // "candidateOutcome.outcome.kind === GENERATED" (the RSP-6C
  // topology-level outcome alone). When Geometry Precision was
  // requested, the requested output IS the Stage-40 candidate, so the
  // final requested candidate exists only when Stage 40 itself reached
  // GENERATED -- reachable from EITHER a GENERATED or a legitimate
  // NO_REDUCTION topology base (RSP-6F-B §11 "NO_REDUCTION must never
  // mean skip Stage 40 entirely"); a topology-GENERATED candidate whose
  // Geometry Precision request ended INVALID_REQUEST/RESOURCE_LIMIT/
  // BASIS_UNAVAILABLE/BASIS_RESOURCE_LIMIT is an honest, COMPLETED Stage
  // 40 attempt but is NEVER reinterpreted as a successful execution of
  // the requested recipe. When Geometry Precision was not requested at
  // all, this is byte-for-byte the pre-CORR2 legacy rule
  // (`candidateOutcome.outcome.kind === "GENERATED"` alone). `finalCandidateIndices`
  // mirrors Stage 40's own indices derivation above (line ~493) exactly:
  // the Stage-40 GENERATED candidate's own owned indices copy when
  // Geometry Precision is the final requested candidate (topology-
  // agnostic -- correct for BOTH GENERATED_TOPOLOGY_CANDIDATE and
  // NO_TOPOLOGY_REDUCTION), otherwise RSP-6C's own topology candidate
  // indices, exactly as before CORR2.
  let finalRequestedCandidateGenerated = false;
  let finalCandidateIndices: NumericBuffer | undefined;
  // CORR3 Blocker 1: the FINAL REQUESTED candidate's own identity -- the
  // Stage-40 candidate's own distinct final identity when Geometry
  // Precision is the final requested candidate (works for BOTH topology
  // bases), payload.logicalOutputIdentity (RSP-6C's own topology
  // candidate identity) otherwise, exactly as before CORR3. Preservation
  // evaluation below keys off this value so its own evaluation evidence
  // is always attributed to whichever candidate is genuinely the final
  // requested output, never unconditionally the topology-only identity.
  let finalLogicalOutputIdentity: LogicalOutputIdentity = payload.logicalOutputIdentity;
  if (geometryPrecisionRequested) {
    // RSP-6G-B2: when the Stage-40 request ALSO carried an attribute
    // half, the requested output is the WHOLE candidate -- it exists only
    // when BOTH halves reached GENERATED (a GENERATED position half with a
    // failed attribute half is an honest, completed Stage-40 attempt, never
    // silently reinterpreted as a successful execution of the requested
    // recipe). Legacy (no `attributes`) is byte-for-byte unchanged.
    const attributeHalfSatisfied = payload.geometryPrecision?.attributes === undefined || geometryAttributeOutcome?.kind === "GENERATED";
    if (geometryPrecisionOutcome?.kind === "GENERATED" && attributeHalfSatisfied) {
      finalRequestedCandidateGenerated = true;
      finalCandidateIndices = geometryPrecisionOutcome.candidate.indices;
      if (geometryPrecisionFinalLogicalOutputIdentity === undefined) {
        throw new Error(
          "geometry-candidate-worker: internal invariant violation -- geometryPrecisionOutcome is GENERATED but geometryPrecisionFinalLogicalOutputIdentity was never captured.",
        );
      }
      finalLogicalOutputIdentity = geometryPrecisionFinalLogicalOutputIdentity;
    }
  } else if (generatedTopologyIndices !== undefined) {
    finalRequestedCandidateGenerated = true;
    finalCandidateIndices = generatedTopologyIndices;
  }

  // --- RSP-6F-D: real tangent-correctness necessity evaluation and
  // (when required) real generation -- governing task/continuation
  // Section 6/7's own required sequencing: Stage 30 (topology) -> Stage
  // 40 (Geometry Precision, if requested) -> tangent necessity decision
  // -> RegenerateTangents (real generation, exactly once, only when
  // required) -> Stage 100 (preservation, below).
  //
  // RSP-6F-D three-blocker correction (Blocker 2): necessity EVALUATION
  // must never be skippable merely because the caller omitted the
  // optional `payload.tangentRegeneration` field. That field is
  // reinterpreted here to carry ONLY execution config
  // (resourceBudget/applyToDocument) -- never an aesthetic enable/
  // disable switch for whether evaluation happens at all. The sole entry
  // gate below is `simplifierActuallyRan` (a usable final candidate --
  // GENERATED or NO_REDUCTION -- exists and this primitive's material/
  // accessor state is inspectable) -- the SAME entry condition Stage 40
  // itself uses (mirrors `tangent-necessity-types.ts`'s own doc comment)
  // -- never attempted for SIMPLIFIER_EMPTY_RESULT (no candidate at all)
  // or any earlier terminal outcome decided before the simplifier ever
  // ran (NOT_READY_FOR_SIMPLIFICATION/UNSUPPORTED_PRIMITIVE/
  // RESOURCE_LIMIT/SIMPLIFIER_UNSUPPORTED/INVALID_REQUEST/
  // IDENTITY_MISMATCH/PRESERVATION_INPUT_UNAVAILABLE). Deliberately NOT
  // gated on `finalRequestedCandidateGenerated` either -- unchanged from
  // before this correction: when Geometry Precision was requested but
  // did not itself reach GENERATED, this primitive's own current,
  // unmutated accessors remain the real "final" geometry (identical to
  // the NO_REDUCTION/no-Geometry-Precision-requested case), and
  // `finalLogicalOutputIdentity` correctly stays the Stage-30 topology
  // identity for it.
  //
  // The necessity DECISION itself (`evaluateTangentNecessity`, the same
  // pure function `repairTangentsForCandidate` uses internally, exported
  // directly from `@retrostage-prep/geometry` so this worker can branch
  // on it BEFORE committing to any execution config) is always computed
  // first from real change facts (topologyChanged/positionsChanged/
  // existingTangentPresent/materialUsesTangentSpaceDetail -- never mere
  // operation-presence-in-recipe inference), and three of its four
  // outcomes are genuinely free of any resource budget or third-party
  // call: `NOT_REQUIRED` (material has no tangent-space detail),
  // `PRESERVED` (existing tangent still valid for the current topology/
  // positions), and `REGENERATION_REQUIRED_BUT_INPUT_UNAVAILABLE` (a
  // hard precondition -- NORMAL semantic, or a safely-resolvable
  // effective UV set -- is missing). All three are reported honestly
  // whether or not the caller supplied `payload.tangentRegeneration` --
  // this is what fixes the governing example: NO_REDUCTION + no
  // Geometry Precision + a normal-texture-using material + a missing
  // TANGENT accessor still resolves to `REGENERATION_REQUIRED` here,
  // never silently skipped.
  //
  // Only the fourth outcome, `REGENERATION_REQUIRED`, needs a real
  // execution config (a resource budget, checked before any buffer
  // allocation -- see `repairTangentsForCandidate`'s own step
  // ordering): when `payload.tangentRegeneration` supplies one, real
  // generation is attempted via the same `repairTangentsForCandidate`
  // call as before. When it does not, this worker never fabricates a
  // default budget of its own (mirrors `TangentRegenerationResourceBudget`'s
  // own "this package never invents its own default" discipline in
  // `packages/geometry`) -- absence of a config here means "config
  // unavailable", one of the two sanctioned readings the governing task
  // names for an omitted field, and the outcome fails closed to
  // `CAPABILITY_UNAVAILABLE` rather than silently skipping evaluation
  // (the forbidden third reading) or ever reaching a false
  // `NOT_REQUIRED`/`PRESERVED`/`CANDIDATE_READY`.
  let tangentRepairOutcome: TangentRepairOutcome | undefined;
  if (topologyStageConcluded) {
    const topologyChanged = generatedTopologyIndices !== undefined;
    const positionsChanged =
      geometryPrecisionOutcome?.kind === "GENERATED" ? geometryPrecisionOutcome.candidate.quantizationMetrics.changedVertexCount > 0 : false;

    // RSP-6G-B2: the two additive staleness facts come from the GENERATED
    // attribute candidate's own REAL change metrics, and are supplied ONLY
    // when attribute quantization was requested (so a legacy request
    // resolves byte-for-byte the same evidence it always did).
    const attributeCandidate = geometryAttributeOutcome?.kind === "GENERATED" ? geometryAttributeOutcome.candidate : undefined;
    const attributeChangeFacts =
      payload.geometryPrecision?.attributes === undefined ? undefined : resolveAttributeCandidateTangentChangeFacts(primitive.getMaterial(), attributeCandidate);

    const necessityEvidence = resolveTangentNecessityEvidence(primitive, {
      topologyChanged,
      positionsChanged,
      ...(attributeChangeFacts === undefined ? {} : attributeChangeFacts),
    });
    const necessityDecision = evaluateTangentNecessity(necessityEvidence);

    if (necessityDecision.kind === "NOT_REQUIRED") {
      tangentRepairOutcome = { kind: "NOT_REQUIRED", reason: necessityDecision.reason };
    } else if (necessityDecision.kind === "PRESERVED") {
      tangentRepairOutcome = { kind: "PRESERVED", reason: necessityDecision.reason };
    } else if (necessityDecision.kind === "REGENERATION_REQUIRED_BUT_INPUT_UNAVAILABLE") {
      tangentRepairOutcome = { kind: "INPUT_UNAVAILABLE", reason: necessityDecision.reason };
    } else if (payload.tangentRegeneration === undefined) {
      // necessityDecision.kind === "REGENERATION_REQUIRED" here: real
      // generation is genuinely required (tangent-dependent material
      // detail remains and the existing tangent, if any, can no longer
      // be trusted), but the caller supplied no execution config to
      // bound it -- RSP-6F-D Blocker 2: fail closed rather than invent
      // one or silently skip evaluation.
      tangentRepairOutcome = {
        kind: "CAPABILITY_UNAVAILABLE",
        reason:
          "tangent regeneration is required (material uses tangent-space detail and the existing tangent, if any, can no longer be trusted) but no tangentRegeneration execution config (resourceBudget/applyToDocument) was supplied -- this worker never fabricates a default resource budget.",
      };
    } else {
      const tangentRequest = payload.tangentRegeneration;

      // Governing task Section 8: FINAL geometry only -- the Stage-40
      // GENERATED candidate's own owned indices/positions when Stage 40
      // was requested and GENERATED (works for both topology bases,
      // mirrors `positionsForStage40`/`indicesForStage40`'s own
      // derivation above and `finalCandidateIndices`'s own derivation
      // above exactly), otherwise RSP-6C's own topology candidate
      // indices (a real GENERATED topology outcome) or this primitive's
      // own current, real POSITION/index accessors (NO_REDUCTION, or
      // Geometry Precision requested but not GENERATED -- see this
      // block's own doc comment above for why that is still honestly
      // "final" in that case). Never prepared/pre-simplification
      // positions when a real Stage-40 GENERATED candidate exists, never
      // a hardcoded TEXCOORD_0.
      const tangentFinalIndices =
        geometryPrecisionOutcome?.kind === "GENERATED"
          ? geometryPrecisionOutcome.candidate.indices
          : (generatedTopologyIndices ?? primitive.getIndices()?.getArray());
      const tangentFinalPositions =
        geometryPrecisionOutcome?.kind === "GENERATED" ? geometryPrecisionOutcome.candidate.positions : primitive.getAttribute("POSITION")?.getArray();

      if (tangentFinalIndices === undefined || tangentFinalIndices === null || tangentFinalPositions === undefined || tangentFinalPositions === null) {
        // Internal invariant violation, not a legitimate/expected
        // terminal state -- mirrors Stage 40's own identical reasoning
        // above: `simplifierActuallyRan` already proves a real POSITION/
        // index accessor pair was read moments ago.
        tangentRepairOutcome = {
          kind: "INPUT_UNAVAILABLE",
          reason: "geometry-candidate-worker: primitive lost its POSITION/INDEX accessor before tangent repair could run -- internal invariant violation.",
        };
      } else {
        // RSP-6G-B2: FINAL inputs come from the final Stage-40 candidate
        // (never the live accessor when `applyToDocument` is false and the
        // live accessor is therefore still the UN-quantized source): the
        // attribute candidate's own quantized NORMAL/effective-UV values
        // when it produced them, the primitive's current accessors
        // otherwise.
        const normalArray = attributeCandidate?.normal?.values ?? primitive.getAttribute("NORMAL")?.getArray();
        const texCoordResolution = resolveEffectiveNormalTextureTexCoord(primitive.getMaterial());
        const attributeEffectiveUv =
          texCoordResolution.kind === "RESOLVED"
            ? attributeCandidate?.texcoordSets.find((candidateSet) => candidateSet.set === texCoordResolution.texCoordSet)?.values
            : undefined;
        const effectiveUvArray =
          attributeEffectiveUv ??
          (texCoordResolution.kind === "RESOLVED" ? primitive.getAttribute(`TEXCOORD_${String(texCoordResolution.texCoordSet)}`)?.getArray() : undefined);

        // `normalArray`/`effectiveUvArray` being absent here is never a
        // silent problem: `necessityEvidence` already records that
        // absence as `normalSemanticAvailable`/
        // `effectiveTexcoordSemanticAvailable: false`, which is exactly
        // why `necessityDecision.kind` could only ever be
        // `REGENERATION_REQUIRED` here if both were genuinely available
        // -- these placeholder empty buffers are never actually read for
        // real generation work (the same invariant `repairTangentsForCandidate`
        // itself re-derives from the same evidence).
        const vertexCount = tangentFinalPositions.length / 3;
        tangentRepairOutcome = await repairTangentsForCandidate({
          necessityEvidence,
          identity: payload.identity,
          // Governing task Section 15/16 (#227): reuses the SAME final
          // identity already established for this candidate above
          // (`finalLogicalOutputIdentity`) -- never a third, parallel
          // identity computation. Once a caller's own admitted
          // `toolchainManifest` includes `TANGENT_REGENERATION` at its
          // own `implementationVersion`, the SAME, already-existing,
          // unmodified `computeToolchainIdentity`/`computeLogicalOutputIdentity`
          // chain (`@retrostage-prep/processing-ir`) is what produces a
          // different `finalLogicalOutputIdentity` when that version
          // changes -- "No parallel identity system" (see this
          // milestone's own production identity-wiring tests).
          logicalOutputIdentity: finalLogicalOutputIdentity,
          vertexCount,
          indices: tangentFinalIndices,
          positions: tangentFinalPositions,
          normals: normalArray ?? new Float32Array(0),
          effectiveUv: effectiveUvArray ?? new Float32Array(0),
          resourceBudget: tangentRequest.resourceBudget,
        });

        // Mirrors Stage 40's own "No auto-adoption" discipline exactly
        // (RSP-6F-B §65): binding the owned TANGENT accessor onto the
        // live Document is never automatic -- only for a real
        // REGENERATED candidate, and only when the caller's own request
        // explicitly asked for it. This worker itself never derives/
        // serializes a GLB either way (see this module's own doc
        // comment, "NO DERIVED GLB OUTPUT").
        if (tangentRepairOutcome.kind === "REGENERATED" && tangentRequest.applyToDocument) {
          applyTangentRegenerationCandidateToPrimitive(primitive, tangentRepairOutcome.candidate);
        }
      }
    }

    // RSP-6F-D three-blocker correction (Blocker 2): the DATA computed
    // above (`tangentRepairOutcome`) is now unconditional -- evaluation
    // always happens whenever `simplifierActuallyRan`, regardless of
    // whether the caller supplied `payload.tangentRegeneration`. The
    // REPAIRING_TANGENTS progress-phase EVENT (and the `totalPhases`/
    // `repairingTangentsStep`/`validatingPreservationStep` denominators
    // computed from `tangentRegenerationRequested` above, near the top
    // of this function) stay keyed on the caller's own declared execution
    // intent, unchanged -- a caller that never supplied `tangentRegeneration`
    // never budgeted a phase-slot for it, so no such phase event is
    // reported for it, exactly as before this correction. This is purely
    // an observability/progress-accounting distinction: CANDIDATE_READY
    // gating below reads `tangentRepairOutcome` directly (the real data),
    // never the progress-phase log, so this never weakens the Blocker 2
    // correctness guarantee -- a candidate whose required tangent repair
    // failed closed still never reaches CANDIDATE_READY, whether or not a
    // REPAIRING_TANGENTS event was ever emitted for it.
    if (tangentRegenerationRequested) {
      context.reportProgress({ completed: repairingTangentsStep, total: totalPhases, phase: CANDIDATE_WORKER_PROGRESS_PHASES.REPAIRING_TANGENTS });
    }
  }

  // --- RSP-6E stage (Blocker B, CORR2 Blocker 2/§3; this milestone's own
  // CORR2 Blocker 2 extends the gate below to the final requested
  // candidate): real preservation EVALUATION, ONLY when (a) this tier's
  // resolved recipe requested it (payload.preservationValidation), (b)
  // the FINAL REQUESTED candidate (see above -- topology alone before
  // CORR2, topology+Geometry-Precision now) actually reached GENERATED
  // (RSP-6E §39: evaluation evidence is never fabricated for
  // NO_REDUCTION/NOT_READY_FOR_SIMPLIFICATION/
  // PRESERVATION_INPUT_UNAVAILABLE/a non-GENERATED Geometry Precision
  // outcome/etc.), and (c) this primitive's own prepared positions/
  // indices/UV-seam resolution were successfully computed above
  // (preservationIntent !== undefined implies payload.preservationResourceBudget
  // was supplied too -- isGeometryCandidateWorkerPayload enforces this
  // pairing). VALIDATING_PRESERVATION is reported ONLY once the real,
  // synchronous evaluateGeometryCandidatePreservation call has actually
  // returned -- never claimed merely because it was requested. CORR2 §3:
  // the SAME `uvSeamResolution` already computed above (before
  // simplification) is reused here directly -- this adapter/worker
  // pairing never resolves UV-seam inputs a second, redundant time.
  let preservationEvaluation: GeometryCandidatePreservationEvaluationOutcome | undefined;
  if (
    payload.preservationValidation !== undefined &&
    payload.preservationResourceBudget !== undefined &&
    preservationIntent !== undefined &&
    finalRequestedCandidateGenerated &&
    finalCandidateIndices !== undefined &&
    preparedPositionsForPreservation !== undefined &&
    preparedIndicesForPreservation !== undefined &&
    uvSeamResolution !== undefined
  ) {
    preservationEvaluation = evaluateGeneratedCandidatePreservation(
      primitive,
      mesh.listPrimitives(),
      {
        identity: payload.identity,
        // CORR3 Blocker 1: the FINAL requested candidate's own identity
        // -- see finalLogicalOutputIdentity's own doc comment above.
        // Byte-identical to payload.logicalOutputIdentity whenever
        // Geometry Precision was not requested (legacy, unchanged).
        logicalOutputIdentity: finalLogicalOutputIdentity,
        preservationIntent,
        validationPolicy: payload.preservationValidation,
        resourceBudget: payload.preservationResourceBudget,
      },
      preparedPositionsForPreservation,
      preparedIndicesForPreservation,
      // CORR2 (this milestone) Blocker 2: the FINAL REQUESTED candidate's
      // own effective indices -- the Stage-40 GENERATED candidate's own
      // owned indices when Geometry Precision is the final requested
      // candidate (works for BOTH topology bases), RSP-6C's own topology
      // candidate indices otherwise (legacy, unchanged).
      finalCandidateIndices,
      uvSeamResolution,
      // RSP-6F-B §43: the FINAL candidate positions -- Stage-40-quantized
      // when that stage actually ran to a GENERATED outcome, `undefined`
      // otherwise (evaluateGeneratedCandidatePreservation/the pure
      // evaluator both fall back to `preparedPositionsForPreservation`
      // for the candidate raster in that case -- see
      // geometry-candidate-preservation-adapter.ts's own doc comment).
      // Unchanged by this CORR2 -- already correctly gated on the
      // Stage-40 outcome alone, independent of topology basis.
      geometryPrecisionOutcome?.kind === "GENERATED" ? geometryPrecisionOutcome.candidate.positions : undefined,
      // RSP-6G-C (C2): the B2 attribute-stage evidence for the evaluator's
      // NORMAL-deviation / UV-introduced-degeneracy constraints -- the
      // real B2 metrics of the GENERATED attribute candidate, `undefined`
      // when this Stage-40 request carried no attribute half (legacy,
      // unchanged).
      buildAttributeQuantizationEvidenceInput(
        payload.geometryPrecision?.attributes,
        geometryAttributeOutcome?.kind === "GENERATED" ? geometryAttributeOutcome.candidate : undefined,
      ),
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
    context.reportProgress({ completed: validatingPreservationStep, total: totalPhases, phase: CANDIDATE_WORKER_PROGRESS_PHASES.VALIDATING_PRESERVATION });
  }

  // CORR1 item 4, reordered by CORR2 Blocker 2, and (this milestone's own
  // CORR2 Blocker 2) now keyed off the FINAL REQUESTED candidate:
  // CANDIDATE_READY is claimed ONLY when that final requested candidate
  // was actually generated AND -- for a preservation-aware request that
  // also requested full evaluation -- that evaluation has actually
  // completed (`preservationEvaluation !== undefined`). A legacy request
  // (no `preservationValidation`, no `geometryPrecision`) is unaffected:
  // its own `totalPhases` is still 4 and this is the same "GENERATED
  // only" condition as before RSP-6E/RSP-6F-B. Never for NO_REDUCTION (no
  // Geometry Precision requested), NOT_READY_FOR_SIMPLIFICATION,
  // UNSUPPORTED_PRIMITIVE, RESOURCE_LIMIT, SIMPLIFIER_UNSUPPORTED,
  // INVALID_REQUEST, IDENTITY_MISMATCH, PRESERVATION_INPUT_UNAVAILABLE, or
  // (this milestone's own CORR2 Blocker 2, the false-positive half of the
  // fix) a topology-GENERATED candidate whose requested Geometry
  // Precision recipe did not itself reach GENERATED -- that combination
  // is an honest, completed Stage-40 attempt, never silently
  // reinterpreted as a successful execution of the requested recipe. The
  // now-redundant standalone "did Stage 40 run to completion" check
  // (independent of whether it produced GENERATED) is folded directly
  // into `finalRequestedCandidateGenerated` above -- CORR2 Blocker 2
  // requires GENERATED specifically, not merely "concluded".
  const requiredPreservationEvaluationCompleted = payload.preservationValidation === undefined || preservationEvaluation !== undefined;
  // Governing task Section 12 (#226 candidate-ready gate), tightened by
  // the RSP-6F-D three-blocker correction's Blocker 2 fix: a
  // tangent-dependent candidate must not reach CANDIDATE_READY unless
  // tangent correctness was actually satisfied. Allowed:
  // NOT_REQUIRED/PRESERVED/REGENERATED. `tangentRepairOutcome === undefined`
  // still passes, but ONLY vacuously for the narrower case that remains
  // possible post-Blocker-2 -- `simplifierActuallyRan` was itself false
  // (no usable final candidate at all: SIMPLIFIER_EMPTY_RESULT or any
  // earlier terminal outcome), in which case `finalRequestedCandidateGenerated`
  // is already false too, so this clause never by itself admits a
  // candidate that skipped evaluation. Since Blocker 2, evaluation is NO
  // LONGER skippable merely because `payload.tangentRegeneration` was
  // omitted while a usable candidate existed -- that combination now
  // resolves to a real outcome (NOT_REQUIRED/PRESERVED/INPUT_UNAVAILABLE,
  // or CAPABILITY_UNAVAILABLE when generation was genuinely required but
  // no execution config was supplied), never `undefined`. Blocked:
  // INPUT_UNAVAILABLE/CAPABILITY_UNAVAILABLE/RESOURCE_LIMIT/
  // VERTEX_DOMAIN_SPLIT_REQUIRED/INVALID_IMPLEMENTATION_OUTPUT.
  const requiredTangentRepairSatisfied =
    tangentRepairOutcome === undefined ||
    tangentRepairOutcome.kind === "NOT_REQUIRED" ||
    tangentRepairOutcome.kind === "PRESERVED" ||
    tangentRepairOutcome.kind === "REGENERATED";
  if (finalRequestedCandidateGenerated && requiredPreservationEvaluationCompleted && requiredTangentRepairSatisfied) {
    context.reportProgress({ completed: totalPhases, total: totalPhases, phase: CANDIDATE_WORKER_PROGRESS_PHASES.CANDIDATE_READY });
  }

  // RSP-6G-C (DI-1): a precision-only job reports its own distinct result
  // variant -- never a `CANDIDATE_OUTCOME` (there is no simplification outcome)
  // and never anything that could be read as a simplification-generated
  // candidate.
  if (precisionOnlyTopologyStage !== undefined) {
    const precisionOnlyResult: GeometryCandidateWorkerResult = {
      outcome: "PRECISION_ONLY_OUTCOME",
      preparation,
      mutationApplied: adapterResult.mutationApplied,
      appliedRepairKinds: adapterResult.appliedRepairKinds,
      vertexStreamKnowledge: adapterResult.vertexStreamKnowledge,
      topologyStage: precisionOnlyTopologyStage,
      ...(preservationEvaluation !== undefined ? { preservationEvaluation } : {}),
      ...(geometryPrecisionOutcome !== undefined ? { geometryPrecisionOutcome } : {}),
      ...(geometryAttributeOutcome !== undefined ? { geometryAttributeOutcome } : {}),
      ...(tangentRepairOutcome !== undefined ? { tangentRepairOutcome } : {}),
      ...(assetSafeCleanupEvidence !== undefined ? { assetSafeCleanupEvidence } : {}),
    };
    return precisionOnlyResult;
  }
  if (candidateOutcome === undefined) {
    throw new Error("geometry-candidate-worker: internal invariant violation -- a simplification job produced no candidate outcome.");
  }

  const result: GeometryCandidateWorkerResult = {
    outcome: "CANDIDATE_OUTCOME",
    preparation,
    mutationApplied: adapterResult.mutationApplied,
    appliedRepairKinds: adapterResult.appliedRepairKinds,
    vertexStreamKnowledge: adapterResult.vertexStreamKnowledge,
    candidateOutcome: candidateOutcome.outcome,
    ...(preservationEvaluation !== undefined ? { preservationEvaluation } : {}),
    ...(geometryPrecisionOutcome !== undefined ? { geometryPrecisionOutcome } : {}),
    ...(geometryAttributeOutcome !== undefined ? { geometryAttributeOutcome } : {}),
    ...(tangentRepairOutcome !== undefined ? { tangentRepairOutcome } : {}),
    ...(assetSafeCleanupEvidence !== undefined ? { assetSafeCleanupEvidence } : {}),
  };
  return result;
});
