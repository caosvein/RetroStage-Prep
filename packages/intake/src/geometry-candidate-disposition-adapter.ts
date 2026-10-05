/**
 * RSP-6G-E (Layer 1 adapter): the thin intake adapter that projects the REAL runtime outcome unions of one candidate slot onto the plain FACTS the pure
 * candidate-disposition evaluator (`evaluateGeometryCandidateDisposition`, in `@retrostage-prep/geometry`) consumes, and then evaluates them.
 *
 * WHAT IT IS. A closed, exhaustive CLASSIFICATION of upstream machine codes (a job state, a stage outcome kind, a gate status, an admission outcome) onto
 * the evaluator's fact variants. Every runtime union is classified by a total `Record` table (a new upstream variant fails to compile here AND fails the
 * mechanical source scan in the adapter test), and every lookup is defensive at runtime (an unknown value is an explicit `INVALID_SLOT_INPUT`, never a guess).
 *
 * WHAT IT IS NOT. It computes no preservation, no integrity, no safety and no ranking; it recovers nothing from free text (`reason`/`message` strings are
 * never read); it never chooses another slot, never retries, never relaxes and never mutates its input. It reads candidate BYTES only to count triangles
 * (`indices.length / 3`) and never keeps them. A generated candidate stays a DERIVED CANDIDATE: nothing here adopts, persists or exports anything.
 *
 * CLASSIFICATION (see the RSP-6G-E architecture document for the full truth tables):
 *  - DF-1 resolved `NO_REDUCTION_NEEDED` and no transform requested  -> `NO_TRANSFORM_RESOLVED` (the ONLY source of `NO_REDUCTION_NEEDED`);
 *  - a ladder tier that never ran, a cancelled / timed-out / failed / unreadable / malformed run, an unresolvable primitive, a job refused before dispatch,
 *    and any run bound to a DIFFERENT prepared basis                 -> `NOT_EVALUATED` (a basis mismatch is its own cause: terminal, never retried or clamped);
 *  - no candidate exists although one was requested (simplifier outcome other than `GENERATED`, an empty simplifier result, a failed requested Stage-40
 *    stage, a refused cleanup, a missing required extension, an identity mismatch)            -> `CANDIDATE_ABSENT`;
 *  - a candidate exists                                               -> `CANDIDATE_GENERATED` with the existing stage outcomes classified as integrity
 *    conditions (tangent repair, host-verified cleanup idempotence, triangle-index structure), the preservation evaluation (or its explicit absence), the
 *    quantization request, the scale-risk evidence, the active catalog numbers and the information-budget context.
 * A simplifier `NO_REDUCTION` with no Stage-40 candidate on top is `CANDIDATE_ABSENT` (reduction WAS needed and was not achieved), never `NO_REDUCTION_NEEDED`.
 */
import {
  evaluateGeometryCandidateDisposition,
  resolveGeometryTierExecutionShape,
  selectActiveGeometryPolicyNumbers,
  type AssetSafeCleanupEvidence,
  type GeometryCandidateDispositionEvaluation,
  type GeometryCandidateDispositionInput,
  type GeometryCandidateExecutionFact,
  type GeometryCandidatePreservationEvaluationOutcome,
  type GeometryDispositionAdmissionFacts,
  type GeometryDispositionCatalogFacts,
  type GeometryDispositionExecutionStage,
  type GeometryDispositionInformationBudgetFacts,
  type GeometryDispositionIntegrityCondition,
  type GeometryDispositionInvalidInputCode,
  type GeometryDispositionPreservationFacts,
  type GeometryDispositionScaleRiskFacts,
  type GeometryInformationBudgetMissingEvidenceKind,
  type GeometryMeshLocalPrecisionScaleEvidence,
  type GeometryPolicyCatalog,
  type GeometryPolicyResolution,
  type GeometryTargetResolutionRecord,
  type StaticGeometryCandidateOutcome,
  type TangentRepairOutcome,
} from "@retrostage-prep/geometry";

import type { GeometryAdmissionDecision } from "./geometry-admission-policy.ts";
import {
  findGeometryCatalogBindingCatalogMismatch,
  findGeometryCatalogBindingRecordMismatch,
  isTrustedGeometryCatalogCandidateBinding,
  type GeometryCatalogCandidateBinding,
} from "./geometry-candidate-catalog-binding.ts";
import type { GeometryAttributeWorkerOutcome, GeometryPrecisionWorkerOutcome } from "./geometry-candidate-worker-protocol.ts";
import type { GeometryCandidateJobOutcome } from "./geometry-candidate-job.ts";
import type { GeometryPrecisionOnlyJobOutcome } from "./geometry-precision-only-job.ts";
import type { GeometryPrecisionOnlyTopologyStage } from "./geometry-precision-only-topology-stage.ts";
import type { GeometryPrecisionTierIntent } from "./geometry-precision-recipe.ts";
import { checkGeometryCandidateOutcomeAgainstResolutionBasis } from "./geometry-prepared-target-resolution.ts";

// ---------------------------------------------------------------------------
// total classification tables over the audited runtime unions
// ---------------------------------------------------------------------------

/** What a non-`CANDIDATE_OUTCOME` job state means for the slot's standing. */
export type GeometryJobStateClass = "INSPECT_OUTCOME" | "NOT_EVALUATED" | "CANDIDATE_ABSENT" | "PREPARED_BASIS_MISMATCH";

/**
 * The 11 states of `GeometryCandidateJobOutcome`. `INSPECT_OUTCOME` means the nested outcomes decide. A run that never concluded about candidate generation
 * (cancelled, timed out, crashed, unreadable, malformed, primitive not found) is `NOT_EVALUATED`; a run that concluded that no usable candidate exists
 * (refused cleanup, missing required extension, identity mismatch) is `CANDIDATE_ABSENT`.
 */
export const GEOMETRY_JOB_STATE_CLASS = {
  CANDIDATE_OUTCOME: "INSPECT_OUTCOME",
  ASSET_SAFE_CLEANUP_FAILED: "CANDIDATE_ABSENT",
  PREPARED_BASIS_MISMATCH: "PREPARED_BASIS_MISMATCH",
  PRIMITIVE_NOT_FOUND: "NOT_EVALUATED",
  BLOCKED_MISSING_REQUIRED_EXTENSION: "CANDIDATE_ABSENT",
  READ_FAILED: "NOT_EVALUATED",
  IDENTITY_MISMATCH: "CANDIDATE_ABSENT",
  MALFORMED_WORKER_RESULT: "NOT_EVALUATED",
  FAILED: "NOT_EVALUATED",
  CANCELLED: "NOT_EVALUATED",
  TIMED_OUT: "NOT_EVALUATED",
} as const satisfies Readonly<Record<GeometryCandidateJobOutcome["state"], GeometryJobStateClass>>;

/** The states of `GeometryPrecisionOnlyJobOutcome`: the 10 non-`CANDIDATE_OUTCOME` job states plus its own two. */
export const GEOMETRY_PRECISION_ONLY_JOB_STATE_CLASS = {
  PRECISION_ONLY_OUTCOME: "INSPECT_OUTCOME",
  REJECTED_BEFORE_DISPATCH: "NOT_EVALUATED",
  ASSET_SAFE_CLEANUP_FAILED: "CANDIDATE_ABSENT",
  PREPARED_BASIS_MISMATCH: "PREPARED_BASIS_MISMATCH",
  PRIMITIVE_NOT_FOUND: "NOT_EVALUATED",
  BLOCKED_MISSING_REQUIRED_EXTENSION: "CANDIDATE_ABSENT",
  READ_FAILED: "NOT_EVALUATED",
  IDENTITY_MISMATCH: "CANDIDATE_ABSENT",
  MALFORMED_WORKER_RESULT: "NOT_EVALUATED",
  FAILED: "NOT_EVALUATED",
  CANCELLED: "NOT_EVALUATED",
  TIMED_OUT: "NOT_EVALUATED",
} as const satisfies Readonly<Record<GeometryPrecisionOnlyJobOutcome["state"], GeometryJobStateClass>>;

export type GeometryTopologyOutcomeClass = "GENERATED" | "NO_REDUCTION" | "ABSENT";

/** The 10 kinds of `StaticGeometryCandidateOutcome`. `NO_REDUCTION` may still carry a Stage-40 candidate (precision over the unreduced topology). */
export const GEOMETRY_STATIC_OUTCOME_CLASS = {
  GENERATED: "GENERATED",
  NO_REDUCTION: "NO_REDUCTION",
  NOT_READY_FOR_SIMPLIFICATION: "ABSENT",
  UNSUPPORTED_PRIMITIVE: "ABSENT",
  RESOURCE_LIMIT: "ABSENT",
  SIMPLIFIER_UNSUPPORTED: "ABSENT",
  INVALID_REQUEST: "ABSENT",
  IDENTITY_MISMATCH: "ABSENT",
  PRESERVATION_INPUT_UNAVAILABLE: "ABSENT",
  SIMPLIFIER_EMPTY_RESULT: "ABSENT",
} as const satisfies Readonly<Record<StaticGeometryCandidateOutcome["kind"], GeometryTopologyOutcomeClass>>;

/** The 5 kinds of the precision-only topology stage: only `NO_TOPOLOGY_REDUCTION` proceeds (the candidate is the unreduced topology plus Stage 40). */
export const GEOMETRY_PRECISION_ONLY_TOPOLOGY_CLASS = {
  NO_TOPOLOGY_REDUCTION: "PROCEED",
  NOT_READY_FOR_PRECISION_ONLY: "ABSENT",
  UNSUPPORTED_PRIMITIVE: "ABSENT",
  RESOURCE_LIMIT: "ABSENT",
  PRESERVATION_INPUT_UNAVAILABLE: "ABSENT",
} as const satisfies Readonly<Record<GeometryPrecisionOnlyTopologyStage["kind"], "PROCEED" | "ABSENT">>;

export type GeometryStageOutcomeClass = "GENERATED" | "ABSENT";

/** The 5 kinds of `GeometryPrecisionWorkerOutcome` (a requested Stage-40 candidate that is not `GENERATED` does not exist). */
export const GEOMETRY_PRECISION_OUTCOME_CLASS = {
  GENERATED: "GENERATED",
  INVALID_REQUEST: "ABSENT",
  RESOURCE_LIMIT: "ABSENT",
  BASIS_UNAVAILABLE: "ABSENT",
  BASIS_RESOURCE_LIMIT: "ABSENT",
} as const satisfies Readonly<Record<GeometryPrecisionWorkerOutcome["kind"], GeometryStageOutcomeClass>>;

/** The 7 kinds of `GeometryAttributeWorkerOutcome` (every non-`GENERATED` kind is terminal for the Stage-40 candidate and never reads as a success). */
export const GEOMETRY_ATTRIBUTE_OUTCOME_CLASS = {
  GENERATED: "GENERATED",
  INVALID_REQUEST: "ABSENT",
  RESOURCE_LIMIT: "ABSENT",
  INVALID_VALUES: "ABSENT",
  ATTRIBUTE_UNAVAILABLE: "ABSENT",
  ATTRIBUTE_DOMAIN_NOT_ADMITTED: "ABSENT",
  ATTRIBUTE_STORAGE_NOT_FLOAT32: "ABSENT",
} as const satisfies Readonly<Record<GeometryAttributeWorkerOutcome["kind"], GeometryStageOutcomeClass>>;

/** The 8 kinds of `TangentRepairOutcome`: a requested repair that did not deliver a valid final tangent stream leaves the existing candidate's integrity UNSATISFIED. */
export const GEOMETRY_TANGENT_OUTCOME_STANDING = {
  NOT_REQUIRED: "SATISFIED",
  PRESERVED: "SATISFIED",
  REGENERATED: "SATISFIED",
  INPUT_UNAVAILABLE: "UNSATISFIED",
  CAPABILITY_UNAVAILABLE: "UNSATISFIED",
  RESOURCE_LIMIT: "UNSATISFIED",
  VERTEX_DOMAIN_SPLIT_REQUIRED: "UNSATISFIED",
  INVALID_IMPLEMENTATION_OUTPUT: "UNSATISFIED",
} as const satisfies Readonly<Record<TangentRepairOutcome["kind"], "SATISFIED" | "UNSATISFIED">>;

/** The 3 kinds of `GeometryCandidatePreservationEvaluationOutcome`: `INVALID_REQUEST` / `RESOURCE_LIMIT` are an explicit ABSENCE of evaluation, never a pass. */
export const GEOMETRY_PRESERVATION_OUTCOME_CLASS = {
  EVALUATED: "EVALUATED",
  INVALID_REQUEST: "NO_EVALUATION",
  RESOURCE_LIMIT: "NO_EVALUATION",
} as const satisfies Readonly<Record<GeometryCandidatePreservationEvaluationOutcome["kind"], "EVALUATED" | "NO_EVALUATION">>;

// ---------------------------------------------------------------------------
// input / output contracts
// ---------------------------------------------------------------------------

/** Which Stage-40 quantizations the slot's recipe requests. EXPLICIT: derived by the caller from the D resolution or the parsed tier intent, never defaulted. */
export interface GeometryDispositionQuantizationRequest {
  readonly position: boolean;
  readonly normal: boolean;
  readonly texcoord: boolean;
}

/** The request implied by a D policy resolution (`resolution.precision`). */
export function deriveQuantizationRequestFromResolution(resolution: Pick<GeometryPolicyResolution, "precision">): GeometryDispositionQuantizationRequest {
  const { precision } = resolution;
  return { position: precision.position.policy === "QUANTIZE", normal: precision.normal.policy === "QUANTIZE", texcoord: precision.texcoord.policy === "QUANTIZE" };
}

/** The request implied by a parsed Stage-40 tier intent (`undefined` = the tier carries no Stage-40 intent). */
export function deriveQuantizationRequestFromPrecisionTierIntent(intent: Pick<GeometryPrecisionTierIntent, "positionPolicy" | "attributePolicy"> | undefined): GeometryDispositionQuantizationRequest {
  if (intent === undefined) return { position: false, normal: false, texcoord: false };
  return {
    position: intent.positionPolicy.kind === "QUANTIZE",
    normal: intent.attributePolicy?.normal.kind === "QUANTIZE",
    texcoord: intent.attributePolicy?.texcoord.kind === "QUANTIZE",
  };
}

/** How the slot was run. Exactly the runtime shapes: no job at all, a ladder tier that did not run, a simplification-tier job, or a precision-only (DI-1) job. */
export type GeometrySlotRun =
  /** No job was dispatched for this slot. */
  | { readonly kind: "NOT_DISPATCHED" }
  /** The ladder reported this tier as `NOT_RUN` (its free-text reason is never read). */
  | { readonly kind: "LADDER_TIER_NOT_RUN" }
  | { readonly kind: "SIMPLIFICATION_JOB"; readonly outcome: GeometryCandidateJobOutcome }
  | { readonly kind: "PRECISION_ONLY_JOB"; readonly outcome: GeometryPrecisionOnlyJobOutcome };

/**
 * RSP-6G-E CORR1: the catalog evidence of one slot. The calibrated policy is NOT a detached resolution sitting beside a candidate (that shape let a candidate
 * made by recipe A borrow the D statuses of an unrelated resolution B); it is a `binding` MINTED by `bindGeometryCandidateToCatalogResolution`, which proved that
 * the ACTUAL resolved recipe was authored from the resolution it carries. The catalog statuses reach a candidate only through that binding AND only after the
 * candidate's own `LogicalOutputIdentity` equals the identity the proven recipe implies. When `catalogEvidence` is present the binding is mandatory; there is
 * no optional proof.
 *
 * RSP-6G-E CORR2: the binding is minted only after the D authority itself was authenticated (the supplied catalog is the governed V1 catalog, the original
 * resolution request resolves, through the pure governed resolver, to exactly the supplied resolution). The `catalog` beside the binding must equal, over its
 * complete content, the catalog the binding authenticated (version / digest equality is not enough), and the statuses are read from the binding's own
 * authenticated snapshot -- never from the caller's copy.
 */
export interface GeometryCatalogEvidenceInput {
  readonly catalog: GeometryPolicyCatalog;
  readonly binding: GeometryCatalogCandidateBinding;
}

export interface GeometryCandidateSlotInput {
  /** The DF-1 record this slot's target was resolved with (against the exact prepared basis). Required: a run is only ever bound to the basis it was resolved from. */
  readonly record: GeometryTargetResolutionRecord;
  readonly quantization: GeometryDispositionQuantizationRequest;
  readonly run: GeometrySlotRun;
  /** The heavy-source admission decision, or `undefined` for "no admission policy consulted" (no restriction asserted, none implied). */
  readonly admission?: GeometryAdmissionDecision | undefined;
  /** Mesh-local precision scale evidence for this slot's position step. Required to be consistent with the position request; `undefined` while position quantization is requested is read as "not supplied" (review-required). */
  readonly scaleRiskEvidence?: GeometryMeshLocalPrecisionScaleEvidence | undefined;
  /** The D catalog and the PROVEN recipe <-> resolution binding of the slot, or `undefined` for a recipe not resolved from the governed catalog (legacy behaviour: no catalog facts). */
  readonly catalogEvidence?: GeometryCatalogEvidenceInput | undefined;
  /** Information-budget missing-evidence kinds (context only), or `undefined` when no budget record was supplied. */
  readonly informationBudgetMissingEvidence?: readonly GeometryInformationBudgetMissingEvidenceKind[] | undefined;
}

export const GEOMETRY_SLOT_INVALID_INPUT_CODES = [
  "RUN_CONTRADICTS_RESOLUTION",
  "UNKNOWN_RUNTIME_VARIANT",
  "ADMISSION_NOT_PROCESSABLE_BUT_RUN_PRESENT",
  "QUANTIZATION_CONTRADICTS_OUTCOME",
  "SCALE_EVIDENCE_CONTRADICTS_REQUEST",
  "CATALOG_RESOLUTION_MISMATCH",
  "INVALID_QUANTIZATION_REQUEST",
  /**
   * RSP-6G-E CORR1: the slot's catalog evidence is not a proven binding of THIS slot's recipe and candidate (no / untrusted binding, a binding proven for another
   * record, a quantization or tier shape the bound recipe does not have, or a final candidate whose `LogicalOutputIdentity` is not the one the bound recipe
   * implies). Never read as "no catalog evidence" and never as `EVIDENCE_INSUFFICIENT`.
   */
  "CATALOG_RECIPE_BINDING_MISMATCH",
] as const;
export type GeometrySlotInvalidInputCode = (typeof GEOMETRY_SLOT_INVALID_INPUT_CODES)[number];

export type GeometryCandidateSlotProjection =
  | {
      readonly kind: "PROJECTED";
      readonly input: GeometryCandidateDispositionInput;
      /** The candidate's FINAL triangle count (`indices.length / 3` of the final candidate), `null` unless a candidate exists. */
      readonly candidateTriangleCount: number | null;
      /** The final candidate's own `LogicalOutputIdentity` (an opaque reference read from the candidate, never computed), `null` unless a candidate exists. */
      readonly candidateLogicalOutputIdentity: string | null;
    }
  | { readonly kind: "INVALID_SLOT_INPUT"; readonly code: GeometrySlotInvalidInputCode; readonly path: string };

export type GeometryCandidateSlotAssessment =
  | {
      readonly kind: "ASSESSED";
      readonly evaluation: GeometryCandidateDispositionEvaluation;
      readonly candidateTriangleCount: number | null;
      readonly candidateLogicalOutputIdentity: string | null;
    }
  | { readonly kind: "INVALID_SLOT_INPUT"; readonly code: GeometrySlotInvalidInputCode; readonly path: string }
  /** The facts were projected but the pure evaluator refused them (contradictory or malformed facts). Never a fabricated disposition. */
  | { readonly kind: "INVALID_DISPOSITION_INPUT"; readonly code: GeometryDispositionInvalidInputCode; readonly path: string };

// ---------------------------------------------------------------------------
// projection
// ---------------------------------------------------------------------------

type Invalid = Extract<GeometryCandidateSlotProjection, { readonly kind: "INVALID_SLOT_INPUT" }>;
type FactResult =
  | {
      readonly kind: "FACT";
      readonly execution: GeometryCandidateExecutionFact;
      readonly candidateTriangleCount: number | null;
      readonly candidateLogicalOutputIdentity: string | null;
    }
  | Invalid;

/** A projected execution fact with the (optional) candidate reference facts: both `null` unless a candidate exists. */
function fact(execution: GeometryCandidateExecutionFact, candidateTriangleCount: number | null = null, candidateLogicalOutputIdentity: string | null = null): FactResult {
  return { kind: "FACT", execution, candidateTriangleCount, candidateLogicalOutputIdentity };
}

function invalid(code: GeometrySlotInvalidInputCode, path: string): Invalid {
  return { kind: "INVALID_SLOT_INPUT", code, path };
}

function notEvaluated(cause: "PREPARED_BASIS_MISMATCH" | "EXECUTION_STATE", stage: GeometryDispositionExecutionStage, sourceCode: string): FactResult {
  return fact({ kind: "NOT_EVALUATED", cause, stage, sourceCode });
}

function absent(stage: GeometryDispositionExecutionStage, sourceCode: string): FactResult {
  return fact({ kind: "CANDIDATE_ABSENT", stage, sourceCode });
}

/** Looks a runtime value up in a total classification table without trusting the static type: an unknown value yields `undefined`. */
function lookup<TClass extends string>(table: Readonly<Record<string, TClass>>, key: unknown): TClass | undefined {
  if (typeof key !== "string") return undefined;
  return Object.prototype.hasOwnProperty.call(table, key) ? table[key] : undefined;
}

function admissionFacts(decision: GeometryAdmissionDecision | undefined): GeometryDispositionAdmissionFacts {
  if (decision === undefined) return { outcome: "NOT_CONSULTED", reasonCodes: [] };
  return { outcome: decision.outcome, reasonCodes: [...new Set(decision.reasons.map((reason) => reason.code))].sort() };
}

function triangleCountOf(indices: ArrayLike<number>): number | null {
  return indices.length % 3 === 0 ? indices.length / 3 : null;
}

/** The `LogicalOutputIdentity` a generated candidate carries (an opaque, already-computed passthrough value); `null` when absent or not a non-empty string. */
function logicalOutputIdentityOf(candidate: object): string | null {
  const value = (candidate as { readonly logicalOutputIdentity?: unknown }).logicalOutputIdentity;
  return typeof value === "string" && value.length > 0 ? value : null;
}

/** The structured, per-stage downstream outcomes both a simplification job and a precision-only job carry. */
interface DownstreamOutcomes {
  readonly geometryPrecisionOutcome?: GeometryPrecisionWorkerOutcome | undefined;
  readonly geometryAttributeOutcome?: GeometryAttributeWorkerOutcome | undefined;
  readonly tangentRepairOutcome?: TangentRepairOutcome | undefined;
  readonly preservationEvaluation?: GeometryCandidatePreservationEvaluationOutcome | undefined;
  readonly assetSafeCleanupEvidence?: AssetSafeCleanupEvidence | undefined;
}

/**
 * The catalog standing of a slot BEFORE the candidate's identity is proven. `BOUND` carries the catalog and the proven binding, NOT the active numbers: a D status
 * may reach the evaluator only after the final candidate's `LogicalOutputIdentity` equals the one the bound recipe implies (see {@link catalogFactsOf}).
 */
type PendingCatalog =
  | { readonly kind: "NOT_SUPPLIED" }
  | { readonly kind: "BOUND"; readonly catalog: GeometryPolicyCatalog; readonly binding: GeometryCatalogCandidateBinding };

interface SlotContext {
  readonly scaleRisk: GeometryDispositionScaleRiskFacts;
  readonly catalog: PendingCatalog;
  readonly informationBudget: GeometryDispositionInformationBudgetFacts;
}

/**
 * Turns the pending catalog standing into evaluator facts for a candidate whose FINAL `LogicalOutputIdentity` is `finalIdentity`. The order is the contract: the
 * candidate's identity is proven against the identity the bound recipe implies FIRST; only then are the active catalog numbers selected (and their statuses
 * allowed to reach the evaluator). A mismatch is a structured invalid input -- never `NOT_SUPPLIED`, never `EVIDENCE_INSUFFICIENT`.
 */
function catalogFactsOf(pending: PendingCatalog, finalIdentity: string | null): GeometryDispositionCatalogFacts | Invalid {
  if (pending.kind === "NOT_SUPPLIED") return { kind: "NOT_SUPPLIED" };
  const { binding } = pending;
  if (finalIdentity === null || binding.expectedFinalLogicalOutputIdentity === null || finalIdentity !== binding.expectedFinalLogicalOutputIdentity) {
    return invalid("CATALOG_RECIPE_BINDING_MISMATCH", "catalogEvidence.binding.expectedFinalLogicalOutputIdentity");
  }
  const selected = selectActiveGeometryPolicyNumbers(pending.catalog, binding.resolution, { ladderTier: binding.record.tier });
  if (selected.kind !== "SELECTED") return invalid("CATALOG_RESOLUTION_MISMATCH", "catalogEvidence");
  return { kind: "SUPPLIED", numbers: selected.numbers };
}

function preservationFacts(outcome: GeometryCandidatePreservationEvaluationOutcome | undefined): GeometryDispositionPreservationFacts | Invalid {
  if (outcome === undefined) return { kind: "NO_EVALUATION", sourceCode: "NOT_REPORTED" };
  const cls = lookup<"EVALUATED" | "NO_EVALUATION">(GEOMETRY_PRESERVATION_OUTCOME_CLASS, outcome.kind);
  if (cls === undefined) return invalid("UNKNOWN_RUNTIME_VARIANT", "run.outcome.preservationEvaluation.kind");
  if (cls === "NO_EVALUATION" || outcome.kind !== "EVALUATED") return { kind: "NO_EVALUATION", sourceCode: outcome.kind };
  const { overallStatus, diagnostics, gateCoverage } = outcome.evaluation;
  return { kind: "EVALUATED", gate: { overallStatus, diagnostics, gateCoverage } };
}

function integrityConditions(downstream: DownstreamOutcomes, indices: ArrayLike<number>): { readonly kind: "CONDITIONS"; readonly conditions: readonly GeometryDispositionIntegrityCondition[] } | Invalid {
  const conditions: GeometryDispositionIntegrityCondition[] = [];
  const tangent = downstream.tangentRepairOutcome;
  if (tangent === undefined) {
    conditions.push({ stage: "TANGENT_REPAIR", standing: "SATISFIED", sourceCode: "NOT_REQUESTED" });
  } else {
    const standing = lookup<"SATISFIED" | "UNSATISFIED">(GEOMETRY_TANGENT_OUTCOME_STANDING, tangent.kind);
    if (standing === undefined) return invalid("UNKNOWN_RUNTIME_VARIANT", "run.outcome.tangentRepairOutcome.kind");
    conditions.push({ stage: "TANGENT_REPAIR", standing, sourceCode: tangent.kind });
  }
  const cleanup = downstream.assetSafeCleanupEvidence;
  if (triangleCountOf(indices) === null) {
    conditions.push({ stage: "CANDIDATE_VALIDATION", standing: "UNSATISFIED", sourceCode: "INDEX_COUNT_NOT_TRIANGLES" });
  } else if (cleanup !== undefined && cleanup.secondPassPlannedRemovalCount !== 0) {
    conditions.push({ stage: "CANDIDATE_VALIDATION", standing: "UNSATISFIED", sourceCode: "CLEANUP_NOT_IDEMPOTENT" });
  } else {
    conditions.push({ stage: "CANDIDATE_VALIDATION", standing: "SATISFIED", sourceCode: cleanup === undefined ? "HOST_VERIFIED_OUTCOME" : `CLEANUP_${cleanup.outcome}` });
  }
  return { kind: "CONDITIONS", conditions };
}

/** The number of vertices a Stage-40 candidate reports as changed by position quantization (`quantizationMetrics.changedVertexCount`); 0 when not reported. */
function changedPositionVertexCountOf(candidate: object): number {
  const count = (candidate as { readonly quantizationMetrics?: { readonly changedVertexCount?: unknown } }).quantizationMetrics?.changedVertexCount;
  return typeof count === "number" && Number.isFinite(count) ? count : 0;
}

/**
 * The candidate-exists path shared by a simplification job and a precision-only job: Stage 40 (when requested), the integrity conditions, preservation, and the
 * slot context. `topology` is the generated topology candidate (`null` for the unreduced precision-only / no-reduction topology, whose final indices and
 * identity come from the Stage-40 candidate). The FINAL candidate's identity is the Stage-40 candidate's when Stage 40 ran, else the topology candidate's.
 */
function projectCandidateExists(
  origin: "SIMPLIFICATION" | "PRECISION_ONLY",
  topology: { readonly indices: ArrayLike<number>; readonly logicalOutputIdentity: unknown } | null,
  downstream: DownstreamOutcomes,
  quantization: GeometryDispositionQuantizationRequest,
  context: SlotContext,
): FactResult {
  const attributesRequested = quantization.normal || quantization.texcoord;
  const stage40Requested = quantization.position || attributesRequested;
  const precisionReported = downstream.geometryPrecisionOutcome;
  let finalIndices: ArrayLike<number> | null = topology === null ? null : topology.indices;
  let finalIdentity: string | null = topology === null ? null : logicalOutputIdentityOf(topology);

  // Stage 40 ran when a quantization is requested OR the worker reported a Stage-40 outcome (a recipe's explicit `position.policy NONE` operation runs Stage 40 as a
  // deterministic no-op and still yields THE candidate). A reported outcome is classified by its kind either way.
  if (stage40Requested || precisionReported !== undefined) {
    const precision = precisionReported;
    if (precision === undefined) return absent("PRECISION", "STAGE_OUTCOME_NOT_REPORTED");
    const precisionClass = lookup<GeometryStageOutcomeClass>(GEOMETRY_PRECISION_OUTCOME_CLASS, precision.kind);
    if (precisionClass === undefined) return invalid("UNKNOWN_RUNTIME_VARIANT", "run.outcome.geometryPrecisionOutcome.kind");
    if (precisionClass === "ABSENT" || precision.kind !== "GENERATED") return absent("PRECISION", precision.kind);
    // A candidate that CHANGED positions while the caller says position quantization was not requested is a contradiction (scale risk would have been skipped).
    if (!quantization.position && changedPositionVertexCountOf(precision.candidate) > 0) return invalid("QUANTIZATION_CONTRADICTS_OUTCOME", "run.outcome.geometryPrecisionOutcome");
    finalIndices = precision.candidate.indices;
    finalIdentity = logicalOutputIdentityOf(precision.candidate);
    if (attributesRequested) {
      const attribute = downstream.geometryAttributeOutcome;
      if (attribute === undefined) return absent("ATTRIBUTE", "STAGE_OUTCOME_NOT_REPORTED");
      const attributeClass = lookup<GeometryStageOutcomeClass>(GEOMETRY_ATTRIBUTE_OUTCOME_CLASS, attribute.kind);
      if (attributeClass === undefined) return invalid("UNKNOWN_RUNTIME_VARIANT", "run.outcome.geometryAttributeOutcome.kind");
      if (attributeClass === "ABSENT") return absent("ATTRIBUTE", attribute.kind);
    } else if (downstream.geometryAttributeOutcome !== undefined) {
      return invalid("QUANTIZATION_CONTRADICTS_OUTCOME", "run.outcome.geometryAttributeOutcome");
    }
  } else if (downstream.geometryPrecisionOutcome !== undefined || downstream.geometryAttributeOutcome !== undefined) {
    return invalid("QUANTIZATION_CONTRADICTS_OUTCOME", "quantization");
  }

  if (finalIndices === null) return absent("TOPOLOGY", "NO_FINAL_CANDIDATE");
  // RSP-6G-E CORR1: the final candidate's own identity is proven against the bound recipe's expected identity BEFORE any D status can reach the evaluator.
  const catalog = catalogFactsOf(context.catalog, finalIdentity);
  if (catalog.kind === "INVALID_SLOT_INPUT") return catalog;
  const integrity = integrityConditions(downstream, finalIndices);
  if (integrity.kind === "INVALID_SLOT_INPUT") return integrity;
  const preservation = preservationFacts(downstream.preservationEvaluation);
  if (preservation.kind === "INVALID_SLOT_INPUT") return preservation;

  return fact(
    {
      kind: "CANDIDATE_GENERATED",
      origin,
      integrity: integrity.conditions,
      preservation,
      positionQuantizationRequested: quantization.position,
      attributeQuantizationRequested: { normal: quantization.normal, texcoord: quantization.texcoord },
      scaleRisk: context.scaleRisk,
      catalog,
      informationBudget: context.informationBudget,
    },
    triangleCountOf(finalIndices),
    finalIdentity,
  );
}

function projectSimplificationJob(
  outcome: GeometryCandidateJobOutcome,
  record: GeometryTargetResolutionRecord,
  quantization: GeometryDispositionQuantizationRequest,
  context: SlotContext,
): FactResult {
  const jobClass = lookup<GeometryJobStateClass>(GEOMETRY_JOB_STATE_CLASS, outcome.state);
  if (jobClass === undefined) return invalid("UNKNOWN_RUNTIME_VARIANT", "run.outcome.state");
  const basis = checkGeometryCandidateOutcomeAgainstResolutionBasis(record, outcome);
  if (basis.kind === "MISMATCH") return notEvaluated("PREPARED_BASIS_MISMATCH", outcome.state === "PREPARED_BASIS_MISMATCH" ? "JOB" : "RESOLUTION", basis.standing.field);
  if (jobClass === "PREPARED_BASIS_MISMATCH") return notEvaluated("PREPARED_BASIS_MISMATCH", "JOB", "PREPARED_TRIANGLE_COUNT");
  if (jobClass === "NOT_EVALUATED") return notEvaluated("EXECUTION_STATE", "JOB", outcome.state);
  if (jobClass === "CANDIDATE_ABSENT") return absent("JOB", outcome.state);
  if (outcome.state !== "CANDIDATE_OUTCOME") return invalid("UNKNOWN_RUNTIME_VARIANT", "run.outcome.state");

  const topology = outcome.candidateOutcome;
  const topologyClass = lookup<GeometryTopologyOutcomeClass>(GEOMETRY_STATIC_OUTCOME_CLASS, topology.kind);
  if (topologyClass === undefined) return invalid("UNKNOWN_RUNTIME_VARIANT", "run.outcome.candidateOutcome.kind");
  if (topologyClass === "ABSENT") return absent("TOPOLOGY", topology.kind);
  if (topologyClass === "NO_REDUCTION" || topology.kind !== "GENERATED") {
    // The simplifier reached no reduction. A candidate still exists ONLY when a Stage-40 candidate was generated on top of the unreduced topology.
    if (!(quantization.position || quantization.normal || quantization.texcoord)) return absent("TOPOLOGY", topology.kind);
    return projectCandidateExists("SIMPLIFICATION", null, outcome, quantization, context);
  }
  return projectCandidateExists("SIMPLIFICATION", topology.candidate, outcome, quantization, context);
}

function projectPrecisionOnlyJob(
  outcome: GeometryPrecisionOnlyJobOutcome,
  record: GeometryTargetResolutionRecord,
  quantization: GeometryDispositionQuantizationRequest,
  context: SlotContext,
): FactResult {
  const jobClass = lookup<GeometryJobStateClass>(GEOMETRY_PRECISION_ONLY_JOB_STATE_CLASS, outcome.state);
  if (jobClass === undefined) return invalid("UNKNOWN_RUNTIME_VARIANT", "run.outcome.state");
  const basis = checkGeometryCandidateOutcomeAgainstResolutionBasis(record, outcome);
  if (basis.kind === "MISMATCH") return notEvaluated("PREPARED_BASIS_MISMATCH", outcome.state === "PREPARED_BASIS_MISMATCH" ? "JOB" : "RESOLUTION", basis.standing.field);
  if (jobClass === "PREPARED_BASIS_MISMATCH") return notEvaluated("PREPARED_BASIS_MISMATCH", "JOB", "PREPARED_TRIANGLE_COUNT");
  if (jobClass === "NOT_EVALUATED") return notEvaluated("EXECUTION_STATE", "JOB", outcome.state);
  if (jobClass === "CANDIDATE_ABSENT") return absent("JOB", outcome.state);
  if (outcome.state !== "PRECISION_ONLY_OUTCOME") return invalid("UNKNOWN_RUNTIME_VARIANT", "run.outcome.state");

  const stageClass = lookup<"PROCEED" | "ABSENT">(GEOMETRY_PRECISION_ONLY_TOPOLOGY_CLASS, outcome.topologyStage.kind);
  if (stageClass === undefined) return invalid("UNKNOWN_RUNTIME_VARIANT", "run.outcome.topologyStage.kind");
  if (stageClass === "ABSENT") return absent("PRECISION_ONLY_TOPOLOGY", outcome.topologyStage.kind);
  return projectCandidateExists("PRECISION_ONLY", null, outcome, quantization, context);
}

function slotContext(input: GeometryCandidateSlotInput): SlotContext | Invalid {
  const { record, quantization } = input;
  if (typeof quantization.position !== "boolean" || typeof quantization.normal !== "boolean" || typeof quantization.texcoord !== "boolean") {
    return invalid("INVALID_QUANTIZATION_REQUEST", "quantization");
  }

  let scaleRisk: GeometryDispositionScaleRiskFacts;
  if (!quantization.position) {
    scaleRisk = { kind: "NOT_APPLICABLE" };
  } else if (input.scaleRiskEvidence === undefined) {
    scaleRisk = { kind: "NOT_SUPPLIED" };
  } else if (input.scaleRiskEvidence.positionPrecisionRequested !== true) {
    return invalid("SCALE_EVIDENCE_CONTRADICTS_REQUEST", "scaleRiskEvidence.positionPrecisionRequested");
  } else {
    const { evidenceVersion, status, positionPrecisionRequested, diagnostics } = input.scaleRiskEvidence;
    scaleRisk = {
      kind: "EVIDENCE",
      evidence: { evidenceVersion, status, positionPrecisionRequested, diagnostics: diagnostics.map((diagnostic) => ({ code: diagnostic.code, reasons: [...diagnostic.reasons] })) },
    };
  }
  if (!quantization.position && input.scaleRiskEvidence !== undefined && input.scaleRiskEvidence.positionPrecisionRequested) {
    return invalid("SCALE_EVIDENCE_CONTRADICTS_REQUEST", "scaleRiskEvidence.positionPrecisionRequested");
  }

  // RSP-6G-E CORR1: catalog evidence is a PROVEN binding (recipe <-> resolution), never a detached resolution. The checks below are all independent of the
  // candidate; the D statuses themselves are selected later, only after the candidate's identity is proven (see `catalogFactsOf`).
  let catalog: PendingCatalog;
  if (input.catalogEvidence === undefined) {
    catalog = { kind: "NOT_SUPPLIED" };
  } else {
    const evidence = input.catalogEvidence;
    const binding = evidence.binding;
    if (!isTrustedGeometryCatalogCandidateBinding(binding)) return invalid("CATALOG_RECIPE_BINDING_MISMATCH", "catalogEvidence.binding");
    // The binding was proven for exactly THIS slot's DF-1 record (a binding proven for another record / tier / basis proves nothing here).
    const recordMismatch = findGeometryCatalogBindingRecordMismatch(binding, record);
    if (recordMismatch !== undefined) return invalid("CATALOG_RECIPE_BINDING_MISMATCH", `catalogEvidence.binding.${recordMismatch}`);
    // The quantizations the slot is projected with must be the ones the PARSED recipe requests (the catalog numbers that are ACTIVE for a slot depend on them;
    // a different request would select the wrong numbers and could hide an INSUFFICIENT_EVIDENCE position / attribute number).
    const bound = binding.quantization;
    if (bound.position !== quantization.position || bound.normal !== quantization.normal || bound.texcoord !== quantization.texcoord) {
      return invalid("CATALOG_RECIPE_BINDING_MISMATCH", "quantization");
    }
    // The tier shape the binding was proven for must be the one the slot's run is classified with.
    if (resolveGeometryTierExecutionShape(record, quantization.position || quantization.normal || quantization.texcoord).kind !== binding.shape) {
      return invalid("CATALOG_RECIPE_BINDING_MISMATCH", "catalogEvidence.binding.shape");
    }
    // RSP-6G-E CORR2: the catalog supplied beside the binding must be, over its COMPLETE content, the catalog the binding AUTHENTICATED (the governed V1
    // catalog). A catalog that merely copies the version / evidence digest is a different catalog. The statuses are read from the binding's own snapshot.
    if (findGeometryCatalogBindingCatalogMismatch(binding, evidence.catalog) !== undefined) {
      return invalid("CATALOG_RESOLUTION_MISMATCH", "catalogEvidence.catalog");
    }
    catalog = { kind: "BOUND", catalog: binding.catalog, binding };
  }

  const informationBudget: GeometryDispositionInformationBudgetFacts =
    input.informationBudgetMissingEvidence === undefined ? { kind: "NOT_SUPPLIED" } : { kind: "SUPPLIED", missingEvidence: [...input.informationBudgetMissingEvidence] };
  return { scaleRisk, catalog, informationBudget };
}

/**
 * Projects one slot's runtime facts onto the evaluator's plain-data input. Pure and total: contradictory or unknown input is an explicit
 * `INVALID_SLOT_INPUT`, never a guessed fact. The input is never mutated.
 */
export function projectGeometryCandidateSlotToDispositionInput(input: GeometryCandidateSlotInput): GeometryCandidateSlotProjection {
  const context = slotContext(input);
  if ("code" in context) return context;
  const admission = admissionFacts(input.admission);
  const { record, quantization, run } = input;
  const processable = admission.outcome !== "DEFER_TO_SUBSET" && admission.outcome !== "REJECT_WITH_DIAGNOSTIC";

  let result: FactResult;
  if (!processable) {
    if (run.kind === "SIMPLIFICATION_JOB" || run.kind === "PRECISION_ONLY_JOB") return invalid("ADMISSION_NOT_PROCESSABLE_BUT_RUN_PRESENT", "run");
    result = notEvaluated("EXECUTION_STATE", "SLOT", "ADMISSION_NOT_PROCESSABLE");
  } else {
    const shape = resolveGeometryTierExecutionShape(record, quantization.position || quantization.normal || quantization.texcoord);
    switch (run.kind) {
      case "NOT_DISPATCHED":
        result =
          shape.kind === "NO_TRANSFORM_CANDIDATE" && record.resolved.kind === "NO_REDUCTION_NEEDED"
            ? fact({ kind: "NO_TRANSFORM_RESOLVED", sourceCode: record.resolved.reason })
            : notEvaluated("EXECUTION_STATE", "SLOT", "NOT_DISPATCHED");
        break;
      case "LADDER_TIER_NOT_RUN":
        result = notEvaluated("EXECUTION_STATE", "SLOT", "LADDER_TIER_NOT_RUN");
        break;
      case "SIMPLIFICATION_JOB":
        result = shape.kind === "SIMPLIFICATION_TIER" ? projectSimplificationJob(run.outcome, record, quantization, context) : invalid("RUN_CONTRADICTS_RESOLUTION", "run");
        break;
      case "PRECISION_ONLY_JOB":
        result = shape.kind === "PRECISION_ONLY_TIER" ? projectPrecisionOnlyJob(run.outcome, record, quantization, context) : invalid("RUN_CONTRADICTS_RESOLUTION", "run");
        break;
      default:
        return invalid("UNKNOWN_RUNTIME_VARIANT", "run.kind");
    }
  }
  if (result.kind === "INVALID_SLOT_INPUT") return result;
  return {
    kind: "PROJECTED",
    input: { admission, execution: result.execution },
    candidateTriangleCount: result.candidateTriangleCount,
    candidateLogicalOutputIdentity: result.candidateLogicalOutputIdentity,
  };
}

/** Projects one slot and evaluates it with the pure evaluator. The result is one disposition with every reason, or an explicit invalid-input outcome. */
export function assessGeometryCandidateSlotDisposition(input: GeometryCandidateSlotInput): GeometryCandidateSlotAssessment {
  const projection = projectGeometryCandidateSlotToDispositionInput(input);
  if (projection.kind === "INVALID_SLOT_INPUT") return projection;
  const outcome = evaluateGeometryCandidateDisposition(projection.input);
  if (outcome.kind === "INVALID_INPUT") return { kind: "INVALID_DISPOSITION_INPUT", code: outcome.code, path: outcome.path };
  return {
    kind: "ASSESSED",
    evaluation: outcome.evaluation,
    candidateTriangleCount: projection.candidateTriangleCount,
    candidateLogicalOutputIdentity: projection.candidateLogicalOutputIdentity,
  };
}
