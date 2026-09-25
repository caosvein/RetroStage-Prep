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
  findDuplicateReferenceViewId,
  findGatePolicyInvalidity,
  findReferenceViewStructuralInvalidity,
  findResourceBudgetInvalidity,
  findThinPartPolicyInvalidity,
  GEOMETRY_PRESERVATION_EVALUATION_VERSION,
  GEOMETRY_PRESERVATION_THIN_REGION_CLASSIFICATIONS,
  isAnalysisCompleteness,
  isGeometryPreservationConstraintViolationDisposition,
  isGeometryPreservationFallbackPolicy,
  isGeometryPreservationGateStatus,
  isGeometryPreservationSimplificationMode,
  RSP6E_PRESERVATION_EVALUATOR_IMPLEMENTATION_VERSION,
  STATIC_GEOMETRY_CANDIDATE_PRESERVATION_SIMPLIFIER_IMPLEMENTATION_VERSION,
  STATIC_GEOMETRY_CANDIDATE_SIMPLIFIER_IMPLEMENTATION_VERSION,
  STATIC_GEOMETRY_CANDIDATE_VERSION,
  type GeometryAnalysisIdentity,
  type GeometryCandidateLadderPreservationValidationPolicy,
  type GeometryCandidatePreservationEvaluationOutcome,
  type GeometryPreparationTranslationEligibilityEvidence,
  type GeometryPreservationAttributeWeight,
  // CORR5 lint pass: `GeometryPreservationGatePolicy` removed -- CORR4's
  // earlier removal of the `as GeometryPreservationGatePolicy` cast at the
  // `findGatePolicyInvalidity(value.gatePolicy)` call site (see the comment
  // there) left this as the only remaining reference, so the import is now
  // genuinely unused -- @typescript-eslint/no-unused-vars.
  type GeometryPreservationReferenceView,
  type GeometryPreservationResourceBudget,
  type GeometryPreservationThinPartPolicy,
  type GeometryRepairKind,
  type GeometrySimplificationPreservationIntent,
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
  /** RSP-6E §8/CORR1 Blocker B: reused directly, unchanged -- already plain data (see this module's own doc comment on why `StaticGeometryCandidateOutcome` etc. cross the wire unchanged). Absent means "no preservation evaluation requested for this tier", identical to every pre-RSP-6E payload. */
  readonly preservation?: GeometrySimplificationPreservationIntent;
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
  /**
   * RSP-6E §40/CORR1 Blocker B/Blocker C: this tier's resolved-recipe-owned
   * preservation VALIDATION policy (reference views / thin-part
   * thresholds / gate thresholds) -- reused directly, unchanged (already
   * plain data; see `GeometryCandidateLadderPreservationValidationPolicy`'s
   * own doc comment for why resource budgets are deliberately excluded
   * from it). `undefined` means "no preservation evaluation requested for
   * this tier" -- the worker then never calls
   * `evaluateGeometryCandidatePreservation` at all, byte-for-byte as
   * before RSP-6E. When present, `simplification.preservation` MUST also
   * be present (`isGeometryCandidateWorkerPayload` enforces this) --
   * evaluation always needs a real `GeometrySimplificationPreservationIntent`,
   * never a fabricated default one.
   */
  readonly preservationValidation?: GeometryCandidateLadderPreservationValidationPolicy;
  /**
   * RSP-6E §24/CORR1 Blocker B: the explicit, caller-supplied RSP-6E
   * resource budget -- deliberately a SEPARATE field from
   * `domainResourceBudget` (RSP-6C's own, narrower budget), mirroring
   * `GeometryCandidateLadderPreservationValidationPolicy`'s own doc
   * comment: resource/execution budgets are an orchestration-level
   * concern, never resolved-recipe/RecipeHash-owned policy. Required
   * whenever `preservationValidation` is supplied; absent otherwise.
   */
  readonly preservationResourceBudget?: GeometryPreservationResourceBudget;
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
      /**
       * RSP-6E §40/CORR1 Blocker B: present iff `payload.preservationValidation`
       * was supplied AND `candidateOutcome.kind === "GENERATED"` -- absent
       * for every other `candidateOutcome.kind` (RSP-6E §39: evaluation
       * evidence is never fabricated for a candidate that was not actually
       * generated) and for every legacy (no `preservationValidation`)
       * request, byte-for-byte as before RSP-6E. Reused directly from
       * `@retrostage-prep/geometry`, unchanged.
       */
      readonly preservationEvaluation?: GeometryCandidatePreservationEvaluationOutcome;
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

function isAttributeWeight(value: unknown): value is GeometryPreservationAttributeWeight {
  return isPlainRecord(value) && typeof value.semantic === "string" && isFiniteNumber(value.weight) && value.weight >= 0;
}

/** RSP-6E §8/CORR1 Blocker B: shape validation for the optional nested preservation intent -- reuses `@retrostage-prep/geometry`'s own real `isGeometryPreservationSimplificationMode`/`isGeometryPreservationFallbackPolicy` guards rather than duplicating that enum vocabulary at this boundary. */
function isPreservationIntent(value: unknown): value is GeometrySimplificationPreservationIntent {
  if (!isPlainRecord(value)) {
    return false;
  }
  if (!isGeometryPreservationSimplificationMode(value.mode)) {
    return false;
  }
  if (typeof value.protectPrimitiveBorders !== "boolean" || typeof value.protectUvSeams !== "boolean") {
    return false;
  }
  if (!Array.isArray(value.attributeWeights) || !value.attributeWeights.every((w: unknown) => isAttributeWeight(w))) {
    return false;
  }
  if (!isGeometryPreservationFallbackPolicy(value.fallback)) {
    return false;
  }
  return true;
}

/**
 * RSP-6E §40/CORR1 Blocker B/Blocker D: shape + value validation for the
 * wire-carried preservation VALIDATION policy -- reuses
 * `@retrostage-prep/geometry`'s own real `findReferenceViewStructuralInvalidity`/
 * `findDuplicateReferenceViewId`/`findThinPartPolicyInvalidity`/
 * `findGatePolicyInvalidity` (the SAME functions `evaluateGeometryCandidatePreservation`
 * itself uses -- CORR1 Blocker D "one validation authority", never a
 * second, independently-maintained copy of these rules at the wire
 * boundary).
 */
function isPreservationValidationPolicy(value: unknown): value is GeometryCandidateLadderPreservationValidationPolicy {
  if (!isPlainRecord(value)) {
    return false;
  }
  if (!Array.isArray(value.referenceViews)) {
    return false;
  }
  for (const view of value.referenceViews) {
    if (!isPlainRecord(view) || findReferenceViewStructuralInvalidity(view as unknown as GeometryPreservationReferenceView) !== undefined) {
      return false;
    }
  }
  if (findDuplicateReferenceViewId(value.referenceViews as readonly GeometryPreservationReferenceView[]) !== undefined) {
    return false;
  }
  if (value.thinPartPolicy !== undefined) {
    if (!isPlainRecord(value.thinPartPolicy) || findThinPartPolicyInvalidity(value.thinPartPolicy as unknown as GeometryPreservationThinPartPolicy) !== undefined) {
      return false;
    }
  }
  // CORR4 lint pass: `isPlainRecord(value.gatePolicy)` above already
  // narrows `value.gatePolicy` to `Record<string, unknown>` for the rest
  // of this `||` short-circuit (TypeScript narrows the right operand of
  // `!guard(x) || ...` when `guard` is false). `GeometryPreservationGatePolicy`
  // has every property optional, so `Record<string, unknown>` is already
  // structurally assignable to it without a cast --
  // @typescript-eslint/no-unnecessary-type-assertion.
  if (!isPlainRecord(value.gatePolicy) || findGatePolicyInvalidity(value.gatePolicy) !== undefined) {
    return false;
  }
  return true;
}

/** RSP-6E §24/CORR1 Blocker B/Blocker D: reuses the real `findResourceBudgetInvalidity` -- see `isPreservationValidationPolicy`'s own doc comment on why this boundary never re-derives these rules independently. */
function isPreservationResourceBudget(value: unknown): value is GeometryPreservationResourceBudget {
  return isPlainRecord(value) && findResourceBudgetInvalidity(value as unknown as GeometryPreservationResourceBudget) === undefined;
}

/** CORR1 item 5: `targetError` must satisfy `0 <= targetError <= 1` -- mirrors `@retrostage-prep/geometry`'s own `static-candidate.ts` cheap-shape-validation range exactly, so a malformed request is rejected at this boundary too, not only inside the pure core. RSP-6E §8: the optional nested `preservation` field is validated the same way. */
function isSimplificationRequest(value: unknown): value is GeometryCandidateSimplificationRequestWire {
  if (!(isPlainRecord(value) && isPositiveInteger(value.targetTriangleCount) && isFiniteNumber(value.targetError) && value.targetError >= 0 && value.targetError <= 1)) {
    return false;
  }
  if (value.preservation !== undefined && !isPreservationIntent(value.preservation)) {
    return false;
  }
  return true;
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
  // RSP-6E §40/CORR1 Blocker B: preservationValidation/preservationResourceBudget
  // must be supplied together, and only alongside a real
  // simplification.preservation -- evaluation always needs a real
  // GeometrySimplificationPreservationIntent, never a fabricated default
  // one. Any partial combination is rejected as a malformed payload
  // rather than silently treated as "evaluation not requested."
  {
    // CORR4 lint pass: `isSimplificationRequest(value.simplification)`
    // was already checked above (with an early `return false` on
    // failure), so control-flow narrowing already types
    // `value.simplification` as `GeometryCandidateSimplificationRequestWire`
    // here -- the cast is redundant --
    // @typescript-eslint/no-unnecessary-type-assertion.
    const preservationIntentPresent = value.simplification.preservation !== undefined;
    if (preservationIntentPresent) {
      // RSP-6E §24: whenever a preservation intent exists, the resource
      // budget is REQUIRED -- it bounds BOTH the pre-simplification
      // UV-seam lock detection (always relevant when protectUvSeams is
      // requested, independent of full evaluation) AND, when
      // preservationValidation is also supplied, the full raster
      // evaluation.
      if (!isPreservationResourceBudget(value.preservationResourceBudget)) {
        return false;
      }
    } else if (value.preservationResourceBudget !== undefined || value.preservationValidation !== undefined) {
      // Neither field is meaningful without a real preservation intent to
      // bound/evaluate -- rejected as malformed rather than silently
      // ignored.
      return false;
    }
    if (value.preservationValidation !== undefined && !isPreservationValidationPolicy(value.preservationValidation)) {
      return false;
    }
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
      // RSP-6E CORR3 Blocker 10/§10: bind the worker's admitted evidence
      // to the SAME toolchain provenance the caller's toolchainManifest
      // is bound to -- a merely non-empty `implementationVersion` string
      // is not enough; the exact expected constant for the path actually
      // taken (preservation-aware vs. legacy RSP-6C) is required. The
      // presence of `simplifier.preservation` is the same structural
      // signal `@retrostage-prep/geometry`'s own `createStaticGeometryCandidate`
      // uses to choose which of these two exact version strings to emit
      // (see that module's own doc comment) -- never a second signal.
      if (simplifier.preservation !== undefined) {
        if (simplifier.implementationVersion !== STATIC_GEOMETRY_CANDIDATE_PRESERVATION_SIMPLIFIER_IMPLEMENTATION_VERSION) {
          return false;
        }
      } else if (simplifier.implementationVersion !== STATIC_GEOMETRY_CANDIDATE_SIMPLIFIER_IMPLEMENTATION_VERSION) {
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
    // CORR2 Blocker 1: the new outcome kind a worker constructs directly
    // (bypassing createStaticGeometryCandidate) when required
    // preservation input (UV-seam protection or a named ATTRIBUTE_AWARE
    // channel) could not be honestly resolved to READY -- shares the
    // plain `{ kind, reason }` shape every other non-GENERATED/
    // non-NO_REDUCTION outcome kind already uses.
    case "PRESERVATION_INPUT_UNAVAILABLE":
      return typeof value.reason === "string";
    default:
      return false;
  }
}

function isAnalyzedEvidenceShallow(value: unknown, isMeasuredValue: (measuredValue: unknown) => boolean): boolean {
  if (!isPlainRecord(value) || !isAnalysisCompleteness(value.completeness)) {
    return false;
  }
  if (value.completeness === "MEASURED") {
    return isMeasuredValue(value.value);
  }
  return value.reason === undefined || typeof value.reason === "string";
}

function isMissingEdgeLocationShallow(value: unknown): boolean {
  return isPlainRecord(value) && isNonNegativeInteger(value.vertexIndexA) && isNonNegativeInteger(value.vertexIndexB);
}

/**
 * CORR2 §6: validates the count relationship every real
 * `GeometryPreservationBoundaryRetentionEvidence` must satisfy --
 * `candidateRetainedEdgeCount + candidateMissingProtectedEdgeCount ===
 * sourceProtectedEdgeCount` -- so a malformed evidence object can never
 * silently reach host-side identity comparison/gate-status trust with an
 * internally inconsistent edge count.
 */
function isBoundaryRetentionEvidenceShallow(value: unknown): boolean {
  if (!isPlainRecord(value)) {
    return false;
  }
  if (value.category !== "UV_SEAM" && value.category !== "MATERIAL_BOUNDARY") {
    return false;
  }
  if (!isNonNegativeInteger(value.sourceProtectedEdgeCount) || !isNonNegativeInteger(value.candidateRetainedEdgeCount) || !isNonNegativeInteger(value.candidateMissingProtectedEdgeCount)) {
    return false;
  }
  if (value.candidateRetainedEdgeCount + value.candidateMissingProtectedEdgeCount !== value.sourceProtectedEdgeCount) {
    return false;
  }
  return Array.isArray(value.missingEdgeLocations) && value.missingEdgeLocations.every((location: unknown) => isMissingEdgeLocationShallow(location));
}

function isFiniteRatioIfDefined(value: unknown): boolean {
  return value === undefined || isFiniteNumber(value);
}

/**
 * CORR2 §6: validates per-view silhouette pixel-count relationships that
 * MUST hold for any real measurement -- `intersectionPixels` can never
 * exceed either mask's own covered-pixel count, `unionPixels`/`xorPixels`
 * decompose the two masks' set relationship exactly
 * (`sourceCoveredPixels = intersectionPixels + lostPixels`,
 * `candidateCoveredPixels = intersectionPixels + gainedPixels`,
 * `unionPixels = intersectionPixels + xorPixels`,
 * `xorPixels = lostPixels + gainedPixels`), and every defined ratio is
 * finite. `xorOverUnion`/`lostOverSource` are additionally bounded to
 * `[0, 1]` (xor/lost pixels are always subsets of union/source);
 * `gainedOverSource` has no fixed upper bound (a candidate mask may cover
 * far more area than the source) so only finiteness and non-negativity
 * are checked for it.
 */
function isSilhouetteViewMetricsShallow(value: unknown): boolean {
  if (!isPlainRecord(value) || !isNonEmptyString(value.viewId)) {
    return false;
  }
  if (
    !isNonNegativeInteger(value.sourceCoveredPixels) ||
    !isNonNegativeInteger(value.candidateCoveredPixels) ||
    !isNonNegativeInteger(value.intersectionPixels) ||
    !isNonNegativeInteger(value.unionPixels) ||
    !isNonNegativeInteger(value.xorPixels) ||
    !isNonNegativeInteger(value.lostPixels) ||
    !isNonNegativeInteger(value.gainedPixels)
  ) {
    return false;
  }
  if (value.intersectionPixels > value.sourceCoveredPixels || value.intersectionPixels > value.candidateCoveredPixels) {
    return false;
  }
  if (value.sourceCoveredPixels !== value.intersectionPixels + value.lostPixels) {
    return false;
  }
  if (value.candidateCoveredPixels !== value.intersectionPixels + value.gainedPixels) {
    return false;
  }
  if (value.unionPixels !== value.intersectionPixels + value.xorPixels) {
    return false;
  }
  if (value.xorPixels !== value.lostPixels + value.gainedPixels) {
    return false;
  }
  if (!isFiniteRatioIfDefined(value.xorOverUnion) || !isFiniteRatioIfDefined(value.lostOverSource) || !isFiniteRatioIfDefined(value.gainedOverSource)) {
    return false;
  }
  if (typeof value.xorOverUnion === "number" && (value.xorOverUnion < 0 || value.xorOverUnion > 1)) {
    return false;
  }
  if (typeof value.lostOverSource === "number" && (value.lostOverSource < 0 || value.lostOverSource > 1)) {
    return false;
  }
  if (typeof value.gainedOverSource === "number" && value.gainedOverSource < 0) {
    return false;
  }
  return true;
}

function isThinRegionLossLocationShallow(value: unknown): boolean {
  if (!isPlainRecord(value) || !isNonEmptyString(value.viewId) || !isNonNegativeInteger(value.pixelCount)) {
    return false;
  }
  const rectangle = value.boundingRectangle;
  if (!isPlainRecord(rectangle) || !isFiniteNumber(rectangle.minX) || !isFiniteNumber(rectangle.minY) || !isFiniteNumber(rectangle.maxX) || !isFiniteNumber(rectangle.maxY)) {
    return false;
  }
  return (GEOMETRY_PRESERVATION_THIN_REGION_CLASSIFICATIONS as readonly unknown[]).includes(value.classification);
}

function isThinPartViewMetricsShallow(value: unknown): boolean {
  if (!isPlainRecord(value) || !isNonEmptyString(value.viewId) || !isNonNegativeInteger(value.flaggedLostThinComponentCount)) {
    return false;
  }
  return Array.isArray(value.locations) && value.locations.every((location: unknown) => isThinRegionLossLocationShallow(location));
}

function isGateReasonShallow(value: unknown): boolean {
  return isPlainRecord(value) && typeof value.code === "string" && typeof value.message === "string" && isGeometryPreservationConstraintViolationDisposition(value.disposition);
}

/**
 * RSP-6E §40/CORR1 Blocker B, STRENGTHENED by CORR2 §6 (confirmed defect,
 * now fixed): a SHALLOW guard for
 * `GeometryCandidatePreservationEvaluationOutcome`, mirroring
 * `isCandidateOutcomeShallow`'s own "defends against transport
 * corruption/truncation and accidental future shape drift, not a hostile
 * worker" threat model (see that function's own doc comment) -- this
 * result is computed directly inside this same bounded worker_threads
 * execution by this repo's own already-reviewed
 * `evaluateGeometryCandidatePreservation`, never an adversarial source.
 *
 * CORR2 §6: the pre-CORR2 version of this guard checked only
 * `overallStatus` and the `evaluator` descriptor for an `EVALUATED`
 * result -- it never validated `version`, `identity`,
 * `logicalOutputIdentity`, `diagnostics`, or the shapes/count-
 * relationships of `silhouette`/`thinParts`/`uvSeams`/
 * `materialBoundaries`, so a truncated/malformed nested evidence object
 * could reach host-side identity comparison (`geometry-candidate-job.ts`'s
 * own `findGeneratedCandidatePreservationEvaluationIdentityMismatch`)
 * before ever being rejected. This is a STRUCTURAL/INVARIANT guard, not a
 * second geometry evaluator -- it checks shapes and count relationships
 * that MUST hold for any real measurement, never re-derives silhouette/
 * boundary values from raw geometry.
 */
function isPreservationEvaluationOutcomeShallow(value: unknown): value is GeometryCandidatePreservationEvaluationOutcome {
  if (!isPlainRecord(value) || typeof value.kind !== "string") {
    return false;
  }
  switch (value.kind) {
    case "EVALUATED": {
      const evaluation = value.evaluation;
      if (!isPlainRecord(evaluation)) {
        return false;
      }
      if (evaluation.version !== GEOMETRY_PRESERVATION_EVALUATION_VERSION) {
        return false;
      }
      if (!isGeometryAnalysisIdentity(evaluation.identity)) {
        return false;
      }
      if (!isLogicalOutputIdentity(evaluation.logicalOutputIdentity)) {
        return false;
      }
      if (!isGeometryPreservationGateStatus(evaluation.overallStatus)) {
        return false;
      }

      const silhouette = evaluation.silhouette;
      if (!isPlainRecord(silhouette) || !Array.isArray(silhouette.perView)) {
        return false;
      }
      if (!silhouette.perView.every((entry: unknown) => isAnalyzedEvidenceShallow(entry, isSilhouetteViewMetricsShallow))) {
        return false;
      }
      if (silhouette.worstMeasuredView !== undefined && !isSilhouetteViewMetricsShallow(silhouette.worstMeasuredView)) {
        return false;
      }
      if (silhouette.meanXorOverUnionOfMeasuredViews !== undefined && !isFiniteNumber(silhouette.meanXorOverUnionOfMeasuredViews)) {
        return false;
      }

      if (!Array.isArray(evaluation.thinParts) || !evaluation.thinParts.every((entry: unknown) => isAnalyzedEvidenceShallow(entry, isThinPartViewMetricsShallow))) {
        return false;
      }
      if (!isAnalyzedEvidenceShallow(evaluation.uvSeams, isBoundaryRetentionEvidenceShallow)) {
        return false;
      }
      if (!isAnalyzedEvidenceShallow(evaluation.materialBoundaries, isBoundaryRetentionEvidenceShallow)) {
        return false;
      }
      if (!Array.isArray(evaluation.diagnostics) || !evaluation.diagnostics.every((reason: unknown) => isGateReasonShallow(reason))) {
        return false;
      }

      const evaluator = evaluation.evaluator;
      if (!isPlainRecord(evaluator)) {
        return false;
      }
      // RSP-6E CORR3 Blocker 10/§10: require the EXACT expected
      // RSP6E_PRESERVATION_EVALUATOR_IMPLEMENTATION_VERSION -- a merely
      // non-empty string previously let stale/malformed evaluator
      // version evidence reach host-side identity comparison undetected.
      return (
        evaluator.implementationCapability === "GEOMETRY_PRESERVATION_EVALUATION" &&
        evaluator.implementationVersion === RSP6E_PRESERVATION_EVALUATOR_IMPLEMENTATION_VERSION &&
        evaluator.determinismClass === "LOGICALLY_DETERMINISTIC"
      );
    }
    case "INVALID_REQUEST":
    case "RESOURCE_LIMIT":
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
    if (
      !(
        isPreparationResultWire(value.preparation) &&
        typeof value.mutationApplied === "boolean" &&
        Array.isArray(value.appliedRepairKinds) &&
        isPlainRecord(value.vertexStreamKnowledge) &&
        isCandidateOutcomeShallow(value.candidateOutcome)
      )
    ) {
      return false;
    }
    return value.preservationEvaluation === undefined || isPreservationEvaluationOutcomeShallow(value.preservationEvaluation);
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
