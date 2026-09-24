/**
 * RSP-6C §27/§28/§29: shared, side-effect-free wire contract between
 * `geometry-candidate-worker.ts` (the actual worker-thread entry point --
 * calls `runProcessingWorker()` at module load, so it can never be
 * imported as an ordinary value module by host code) and
 * `geometry-candidate-job.ts` (host-side code that starts the job and
 * must validate its result). Mirrors
 * `geometry-preparation-worker-protocol.ts`'s own shape and discipline
 * exactly -- this is the dedicated 6th job/worker/protocol trio (RSP-6C
 * §27), following the exact same established pattern, never a third
 * runner, never Piscina, never an extension of the existing RSP-6B trio.
 *
 * REAL RSP-6B -> RSP-6C PIPELINE, ONE WORKER (RSP-6C §25/§27): this
 * worker runs BOTH stages, in order, inside one bounded execution: real
 * RSP-6B preparation (`prepareGeometryForPrimitive`, reused verbatim, not
 * reimplemented) THEN real RSP-6C candidate generation
 * (`createStaticGeometryCandidateForPrimitive`), never jumping straight
 * from arbitrary raw geometry to the simplifier. `payload` therefore
 * carries every field the existing RSP-6B worker payload does (RSP-6C
 * §28 "Reuse existing RSP-6B/6A evidence, not invent a new source
 * model"), plus the RSP-6C-specific `simplification` request and
 * `domainResourceBudget`.
 *
 * CORR1 (2026-09-24) item 2 -- `LogicalOutputIdentity` IS on this wire
 * contract now, as an opaque, caller-supplied PASSTHROUGH field
 * (`GeometryCandidateWorkerPayloadCommon.logicalOutputIdentity`): the
 * trusted orchestration layer above this trio (which has a real
 * `RecipeHash`/`ToolchainIdentity` and already calls the existing RSP-4
 * `computeLogicalOutputIdentity()`, `@retrostage-prep/processing-ir`)
 * computes it BEFORE ever building this payload; this worker/job trio
 * still never computes one itself -- it only threads the value through,
 * end to end, unchanged, and the host (`geometry-candidate-job.ts`) fails
 * closed if a returned `GENERATED` candidate's own `logicalOutputIdentity`
 * (or `identity`) does not match what the input payload claimed (RSP-6C
 * §26 "keep CORR3 hardening", extended to this field).
 *
 * MAP-SERIALIZATION (same fix as RSP-6B, RSP-6C §29): `VertexRemapPlan.newIndexOfOriginal`
 * is a real `ReadonlyMap` -- {@link GeometryPreparationResultWire} (reused
 * directly from `geometry-preparation-worker-protocol.ts`) already
 * carries the wire-safe fix, and this module reuses that type rather than
 * duplicating it.
 *
 * `StaticGeometryCandidateOutcome`/`StaticGeometryCandidate` (from
 * `@retrostage-prep/geometry`) are reused directly on the wire, unchanged
 * -- verified plain JSON-safe data except `candidate.indices`, a
 * `Uint32Array`, which RSP-6C §29 explicitly allows to cross the
 * worker_threads boundary as-is (structured-clone handles TypedArrays
 * natively). `candidate.logicalOutputIdentity` is a plain branded string
 * at runtime -- also structured-clone-safe.
 */
import { isLogicalOutputIdentity, type LogicalOutputIdentity } from "@retrostage-prep/contracts";
import {
  STATIC_GEOMETRY_CANDIDATE_VERSION,
  type GeometryAnalysisIdentity,
  type GeometryPreparationTranslationEligibilityEvidence,
  type GeometryRepairKind,
  type StaticGeometryCandidateMetrics,
  type StaticGeometryCandidateOutcome,
  type VertexStreamKnowledge,
} from "@retrostage-prep/geometry";

import { isPreparationResultWire, type GeometryPreparationResultWire } from "./geometry-preparation-worker-protocol.ts";

/** Identical shape/meaning to `GeometryPreparationPrimitiveLocator` (RSP-6C reuses the same array-index structural-locator discipline, never a name/string search). */
export interface GeometryCandidatePrimitiveLocator {
  readonly meshIndex: number;
  readonly primitiveIndex: number;
}

/** RSP-6C §13: the same explicit, no-hidden-default simplification request `@retrostage-prep/geometry`'s own `StaticGeometryCandidateSimplificationRequest` carries, reused directly on the wire (already plain numeric data). CORR1 item 5: `targetError` must satisfy `0 <= targetError <= 1`. */
export interface GeometryCandidateSimplificationRequestWire {
  readonly targetTriangleCount: number;
  readonly targetError: number;
}

/** RSP-6C §14: the same explicit domain resource budget `@retrostage-prep/geometry`'s own `GeometryCandidateResourceBudget` carries. */
export interface GeometryCandidateResourceBudgetWire {
  readonly maxInputVertexCount: number;
  readonly maxInputTriangleCount: number;
}

interface GeometryCandidateWorkerPayloadCommon {
  readonly primitiveLocator: GeometryCandidatePrimitiveLocator;
  readonly identity: GeometryAnalysisIdentity;
  /** CORR1 item 2: the already-computed `LogicalOutputIdentity` for this exact operation -- reused, never recomputed by this worker/job trio. See this module's own doc comment. */
  readonly logicalOutputIdentity: LogicalOutputIdentity;
  /** RSP-6B stage budget -- see `GeometryPreparationWorkerPayloadGlb.maxTriangleCountForDeepAnalysis`'s own doc comment; this worker never invents a default. */
  readonly maxTriangleCountForDeepAnalysis: number;
  readonly applyAutoSafeRepairs: boolean;
  readonly translationEligibility?: GeometryPreparationTranslationEligibilityEvidence;
  /** RSP-6C stage: the explicit simplification request. */
  readonly simplification: GeometryCandidateSimplificationRequestWire;
  /** RSP-6C stage: the explicit domain resource budget. */
  readonly domainResourceBudget: GeometryCandidateResourceBudgetWire;
}

export interface GeometryCandidateWorkerPayloadGlb extends GeometryCandidateWorkerPayloadCommon {
  readonly format: "glb";
  readonly glbBytes: Uint8Array;
  readonly gltfJson: Record<string, unknown>;
  readonly resourceMap?: Readonly<Record<string, Uint8Array>>;
}

export interface GeometryCandidateWorkerPayloadGltf extends GeometryCandidateWorkerPayloadCommon {
  readonly format: "gltf";
  readonly gltfJson: Record<string, unknown>;
  readonly resourceMap: Readonly<Record<string, Uint8Array>>;
}

export type GeometryCandidateWorkerPayload = GeometryCandidateWorkerPayloadGlb | GeometryCandidateWorkerPayloadGltf;

export type GeometryCandidateWorkerResult =
  | {
      readonly outcome: "CANDIDATE_OUTCOME";
      /** RSP-6B stage evidence -- reuses `GeometryPreparationResultWire` directly, never a second copy of that wire shape (see this module's own doc comment). */
      readonly preparation: GeometryPreparationResultWire;
      readonly mutationApplied: boolean;
      readonly appliedRepairKinds: readonly GeometryRepairKind[];
      readonly vertexStreamKnowledge: VertexStreamKnowledge;
      /** RSP-6C stage evidence -- reused directly from `@retrostage-prep/geometry`, unchanged (see this module's own doc comment). */
      readonly candidateOutcome: StaticGeometryCandidateOutcome;
    }
  | { readonly outcome: "PRIMITIVE_NOT_FOUND"; readonly reason: string }
  | { readonly outcome: "BLOCKED_MISSING_REQUIRED_EXTENSION"; readonly extensionName: string }
  | { readonly outcome: "READ_FAILED"; readonly reason: string }
  /** RSP-6C §26 ("keep CORR3 hardening"): the worker-level identity-binding check, before EITHER RSP-6B or RSP-6C ever runs -- see `geometry-candidate-worker.ts`'s own doc comment. */
  | { readonly outcome: "IDENTITY_MISMATCH"; readonly reason: string };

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

function isNonNegativeInteger(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= 0;
}

function isPositiveInteger(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value > 0;
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

function isGeometryAnalysisIdentity(value: unknown): value is GeometryAnalysisIdentity {
  if (!isPlainRecord(value)) {
    return false;
  }
  if (!isNonEmptyString(value.sourceGraphHash) || !isNonEmptyString(value.primitiveLocatorValue) || !isNonEmptyString(value.meshLocatorValue)) {
    return false;
  }
  if (value.contentSelectionIdentityValue !== undefined && typeof value.contentSelectionIdentityValue !== "string") {
    return false;
  }
  return true;
}

function identitiesMatch(a: GeometryAnalysisIdentity, b: GeometryAnalysisIdentity): boolean {
  return (
    a.sourceGraphHash === b.sourceGraphHash &&
    a.primitiveLocatorValue === b.primitiveLocatorValue &&
    a.meshLocatorValue === b.meshLocatorValue &&
    a.contentSelectionIdentityValue === b.contentSelectionIdentityValue
  );
}

function isPrimitiveLocator(value: unknown): value is GeometryCandidatePrimitiveLocator {
  return isPlainRecord(value) && isNonNegativeInteger(value.meshIndex) && isNonNegativeInteger(value.primitiveIndex);
}

function isReasonArray(value: unknown): value is readonly { readonly code: string; readonly message: string }[] {
  return Array.isArray(value) && value.every((r) => isPlainRecord(r) && typeof r.code === "string" && typeof r.message === "string");
}

const GEOMETRY_TRANSLATION_ELIGIBILITY_STATUSES = new Set<unknown>(["ELIGIBLE", "REVIEW_REQUIRED", "BLOCKED"]);

function isGeometryPreparationTranslationEligibilityEvidence(value: unknown): value is GeometryPreparationTranslationEligibilityEvidence {
  if (!isPlainRecord(value)) {
    return false;
  }
  if (!isGeometryAnalysisIdentity(value.identity)) {
    return false;
  }
  const eligibility = value.eligibility;
  if (!isPlainRecord(eligibility)) {
    return false;
  }
  if (!GEOMETRY_TRANSLATION_ELIGIBILITY_STATUSES.has(eligibility.status)) {
    return false;
  }
  return isReasonArray(eligibility.reasons);
}

/** CORR1 item 5: `targetError` must satisfy `0 <= targetError <= 1` -- mirrors `@retrostage-prep/geometry`'s own `static-candidate.ts` cheap-shape-validation range exactly, so a malformed request is rejected at this boundary too, not only inside the pure core. */
function isSimplificationRequest(value: unknown): value is GeometryCandidateSimplificationRequestWire {
  return (
    isPlainRecord(value) &&
    isPositiveInteger(value.targetTriangleCount) &&
    isFiniteNumber(value.targetError) &&
    value.targetError >= 0 &&
    value.targetError <= 1
  );
}

function isDomainResourceBudget(value: unknown): value is GeometryCandidateResourceBudgetWire {
  return isPlainRecord(value) && isPositiveInteger(value.maxInputVertexCount) && isPositiveInteger(value.maxInputTriangleCount);
}

export function isGeometryCandidateWorkerPayload(value: unknown): value is GeometryCandidateWorkerPayload {
  if (!isPlainRecord(value)) {
    return false;
  }
  if (!isPlainRecord(value.gltfJson)) {
    return false;
  }
  if (!isPrimitiveLocator(value.primitiveLocator)) {
    return false;
  }
  if (!isGeometryAnalysisIdentity(value.identity)) {
    return false;
  }
  if (!isLogicalOutputIdentity(value.logicalOutputIdentity)) {
    return false;
  }
  if (typeof value.maxTriangleCountForDeepAnalysis !== "number" || !Number.isFinite(value.maxTriangleCountForDeepAnalysis) || value.maxTriangleCountForDeepAnalysis <= 0) {
    return false;
  }
  if (typeof value.applyAutoSafeRepairs !== "boolean") {
    return false;
  }
  if (value.translationEligibility !== undefined && !isGeometryPreparationTranslationEligibilityEvidence(value.translationEligibility)) {
    return false;
  }
  if (!isSimplificationRequest(value.simplification)) {
    return false;
  }
  if (!isDomainResourceBudget(value.domainResourceBudget)) {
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

function isCandidateMetricsShallow(value: unknown): value is StaticGeometryCandidateMetrics {
  if (!isPlainRecord(value)) {
    return false;
  }
  return (
    isNonNegativeInteger(value.preparedVertexCountBeforeSimplification) &&
    isNonNegativeInteger(value.preparedTriangleCountBeforeSimplification) &&
    isNonNegativeInteger(value.candidateStoredVertexCount) &&
    isNonNegativeInteger(value.candidateReferencedVertexCount) &&
    isNonNegativeInteger(value.candidateTriangleCount) &&
    isNonNegativeInteger(value.inputIndexCount) &&
    isNonNegativeInteger(value.candidateIndexCount) &&
    isNonNegativeInteger(value.simplificationRemovedTriangleCount) &&
    isFiniteNumber(value.simplificationReductionFraction) &&
    isNonNegativeInteger(value.requestedTargetTriangleCount) &&
    typeof value.targetReached === "boolean" &&
    isFiniteNumber(value.meshoptimizerResultError)
  );
}

/**
 * CORR1 item 7: strengthened to the explicit minimum field list -- exact
 * `candidateVersion` match, `LogicalOutputIdentity` shape, a positive
 * index-buffer length divisible by 3, `candidateIndexCount`/
 * `candidateTriangleCount` cross-checked against the ACTUAL returned
 * `indices` buffer (not merely shape-checked in isolation),
 * `candidateStoredVertexCount >= candidateReferencedVertexCount`, exact
 * `implementationCapability`/`determinismClass` values, and a non-empty
 * `implementationVersion`. `preparation`/`candidateOutcome` are still
 * computed directly inside this same bounded worker_threads execution by
 * this repo's own already-reviewed
 * `prepareGeometryForPrimitive`/`createStaticGeometryCandidateForPrimitive`
 * (never an adversarial source), so this guard defends against transport
 * corruption/truncation and accidental future shape drift, not a hostile
 * worker -- but CORR1's own review found the PRE-CORR1 shallow checks
 * insufficiently precise even for that threat model (e.g. accepting any
 * string `candidateVersion`, never cross-checking index-count fields
 * against the real `indices` buffer) -- this strengthens precision, it
 * does not change the threat model or add runtime call-spying.
 */
function isCandidateOutcomeShallow(value: unknown): value is StaticGeometryCandidateOutcome {
  if (!isPlainRecord(value) || typeof value.kind !== "string") {
    return false;
  }
  switch (value.kind) {
    case "GENERATED": {
      const candidate = value.candidate;
      if (!isPlainRecord(candidate)) {
        return false;
      }
      if (candidate.candidateVersion !== STATIC_GEOMETRY_CANDIDATE_VERSION) {
        return false;
      }
      if (!isGeometryAnalysisIdentity(candidate.identity)) {
        return false;
      }
      if (!isLogicalOutputIdentity(candidate.logicalOutputIdentity)) {
        return false;
      }
      const indices = candidate.indices;
      if (!(indices instanceof Uint32Array) || indices.length === 0 || indices.length % 3 !== 0) {
        return false;
      }
      const metrics = candidate.metrics;
      if (!isCandidateMetricsShallow(metrics)) {
        return false;
      }
      if (metrics.candidateIndexCount !== indices.length) {
        return false;
      }
      if (metrics.candidateTriangleCount !== indices.length / 3) {
        return false;
      }
      if (metrics.candidateStoredVertexCount < metrics.candidateReferencedVertexCount) {
        return false;
      }
      const simplifier = candidate.simplifier;
      if (!isPlainRecord(simplifier)) {
        return false;
      }
      if (simplifier.implementationCapability !== "MESH_SIMPLIFICATION") {
        return false;
      }
      if (simplifier.determinismClass !== "LOGICALLY_DETERMINISTIC") {
        return false;
      }
      if (!isNonEmptyString(simplifier.implementationVersion)) {
        return false;
      }
      return true;
    }
    case "NO_REDUCTION":
      return typeof value.reason === "string" && isCandidateMetricsShallow(value.metrics);
    case "NOT_READY_FOR_SIMPLIFICATION":
    case "UNSUPPORTED_PRIMITIVE":
    case "RESOURCE_LIMIT":
    case "SIMPLIFIER_UNSUPPORTED":
    case "INVALID_REQUEST":
    case "IDENTITY_MISMATCH":
      return typeof value.reason === "string";
    default:
      return false;
  }
}

export function isGeometryCandidateWorkerResult(value: unknown): value is GeometryCandidateWorkerResult {
  if (!isPlainRecord(value)) {
    return false;
  }
  if (value.outcome === "CANDIDATE_OUTCOME") {
    return (
      isPreparationResultWire(value.preparation) &&
      typeof value.mutationApplied === "boolean" &&
      Array.isArray(value.appliedRepairKinds) &&
      isPlainRecord(value.vertexStreamKnowledge) &&
      isCandidateOutcomeShallow(value.candidateOutcome)
    );
  }
  if (value.outcome === "PRIMITIVE_NOT_FOUND") {
    return isNonEmptyString(value.reason);
  }
  if (value.outcome === "BLOCKED_MISSING_REQUIRED_EXTENSION") {
    return isNonEmptyString(value.extensionName);
  }
  if (value.outcome === "READ_FAILED") {
    return typeof value.reason === "string";
  }
  if (value.outcome === "IDENTITY_MISMATCH") {
    return isNonEmptyString(value.reason);
  }
  return false;
}

/** CORR1 items 2/7: exported so `geometry-candidate-job.ts` can perform its own host-side fail-closed identity/logicalOutputIdentity cross-check between a returned GENERATED candidate and the original input payload, without duplicating this equality logic. */
export { identitiesMatch as geometryAnalysisIdentitiesMatch };
