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
  isGeometryPreservationGateCoverageKind,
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
  type StaticGeometryCandidateEmptyResultMetrics,
  type StaticGeometryCandidateOutcome,
  type VertexStreamKnowledge,
  GEOMETRY_PRECISION_CANDIDATE_VERSION,
  GEOMETRY_POSITION_QUANTIZATION_CAPABILITY,
  isGeometryPrecisionIntent,
  isGeometryPrecisionTopologyBasisKind,
  RSP6F_POSITION_QUANTIZATION_IMPLEMENTATION_VERSION,
  type GeometryPrecisionCandidateOutcome,
  type GeometryPrecisionIntent,
  TANGENT_REGENERATION_CONTRACT_VERSION,
  TANGENT_REGENERATION_IMPLEMENTATION_VERSION,
  type TangentRepairOutcome,
  type AssetSafeCleanupEvidence,
  findGeometryAttributeResourceBudgetInvalidity,
  findNormalQuantizationPolicyInvalidity,
  findTexcoordQuantizationPolicyInvalidity,
  GEOMETRY_ATTRIBUTE_CANDIDATE_VERSION,
  GEOMETRY_ATTRIBUTE_PARAMETERS_VERSION,
  GEOMETRY_ATTRIBUTE_QUANTIZATION_CAPABILITY,
  RSP6GB_ATTRIBUTE_QUANTIZER_IMPLEMENTATION_VERSION,
  type GeometryAttributeCandidateOutcome,
  type GeometryAttributeNotAdmittedCategory,
  type GeometryAttributeResourceBudget,
  type NormalQuantizationPolicy,
  type TexcoordQuantizationPolicy,
} from "@retrostage-prep/geometry";

import {
  isAssetSafeCleanupEvidence,
  isAssetSafeCleanupFailureCode,
  isAssetSafeCleanupResourceBudget,
  type AssetSafeCleanupFailureCode,
  type AssetSafeCleanupResourceBudget,
} from "./asset-safe-cleanup-protocol.ts";
import type { GeometryPrecisionOnlyTopologyStage } from "./geometry-precision-only-topology-stage.ts";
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

/** RSP-6F-B §15-18: the explicit, resolved Geometry Precision request for one primitive -- assembled host-side by `geometry-precision-recipe.ts`'s own parser output (`geometryPrecisionIntent`/`positionPolicy.step`) plus caller-supplied execution resource budgets (never resolved-recipe/RecipeHash-owned policy, mirroring `domainResourceBudget`'s own execution-vs-policy separation). `undefined` on the payload means "Geometry Precision not requested for this job" -- the worker then never attempts Stage 40 at all, byte-for-byte as any pre-RSP-6F-B payload. */
export interface GeometryPrecisionBasisResourceBudgetWire {
  readonly maxMeshPrimitiveCount: number;
  readonly maxAggregatePositionVertexCount: number;
  readonly maxAggregatePositionScalarCount: number;
}

/** RSP-6F-A §23: the same explicit resource budget `@retrostage-prep/geometry`'s own `GeometryQuantizationResourceBudget` carries. */
export interface GeometryQuantizationResourceBudgetWire {
  readonly maxVertexCount: number;
  readonly maxScalarCount: number;
  readonly maxOutputBufferBytes: number;
}

/** RSP-6F-B §16: the resolved position policy -- `"NONE"` is an explicit, legitimate no-op; `"QUANTIZE"` carries only the recipe-authored `step` (the ORIGIN is resolved separately, host-side inside the worker itself, from the mesh-shared source before RSP-6B mutation -- see `geometry-precision-adapter.ts`'s own doc comment). */
export type GeometryPrecisionPositionPolicyWire = { readonly kind: "NONE" } | { readonly kind: "QUANTIZE"; readonly step: number };

/**
 * RSP-6G-B2: the explicit, resolved static ATTRIBUTE quantization
 * request that rides on the SAME Stage-40 request as the position policy
 * (Stage 40 is ONE candidate with ONE `geometryPrecisionLogicalOutputIdentity`;
 * attribute work is never a second candidate/identity). Assembled
 * host-side from the trusted `geometry-attribute-recipe.ts` parse output
 * (`normal`/`texcoord` are the fully-resolved absolute policies -- no
 * preset, no hidden default) plus a caller-supplied execution resource
 * budget (never resolved-recipe/RecipeHash-owned policy, mirroring
 * `quantizationResourceBudget`). ABSENT means "no attribute quantization
 * requested": the worker never attempts it, byte-for-byte as any
 * pre-RSP-6G-B payload.
 */
export interface GeometryAttributeRequestWire {
  readonly normal: NormalQuantizationPolicy;
  readonly texcoord: TexcoordQuantizationPolicy;
  readonly resourceBudget: GeometryAttributeResourceBudget;
}

export interface GeometryPrecisionRequestWire {
  readonly geometryPrecisionIntent: GeometryPrecisionIntent;
  readonly positionPolicy: GeometryPrecisionPositionPolicyWire;
  readonly basisResourceBudget: GeometryPrecisionBasisResourceBudgetWire;
  readonly quantizationResourceBudget: GeometryQuantizationResourceBudgetWire;
  /** RSP-6G-B2: optional static NORMAL/TEXCOORD_n quantization request for this SAME Stage-40 candidate -- see {@link GeometryAttributeRequestWire}. */
  readonly attributes?: GeometryAttributeRequestWire;
  /** Mirrors `GeometryCandidateAdapterOptions.applyCandidateToDocument`'s own candidate-validity-evidence-only semantics (RSP-6F-B §27) -- this worker's own transient Document is discarded unserialized regardless (see `geometry-candidate-worker.ts`'s own "NO DERIVED GLB OUTPUT" doc comment), so this flag only proves the real POSITION accessor clone/rebind can be safely applied, never a production export. */
  readonly applyToDocument: boolean;
}

/**
 * RSP-6F-B §20/§42: the worker's own real Stage-40 outcome -- the pure
 * `GeometryPrecisionCandidateOutcome` (`GENERATED`/`INVALID_REQUEST`/
 * `RESOURCE_LIMIT`, reused unchanged from `@retrostage-prep/geometry`),
 * extended with the two real, distinct basis-resolution failure kinds
 * (`geometry-precision-adapter.ts`'s own `GeometryPrecisionBasisResolution`,
 * renamed `RESOURCE_LIMIT` -> `BASIS_RESOURCE_LIMIT` to keep it
 * unambiguous alongside the pure candidate's OWN, semantically different
 * `RESOURCE_LIMIT` kind). CRITICAL BASIS RULE (§20): `BASIS_UNAVAILABLE`/
 * `BASIS_RESOURCE_LIMIT` are terminal for Stage 40 on this primitive --
 * the worker never silently falls back to a primitive-local basis.
 */
export type GeometryPrecisionWorkerOutcome =
  | GeometryPrecisionCandidateOutcome
  | { readonly kind: "BASIS_UNAVAILABLE"; readonly reason: string }
  | { readonly kind: "BASIS_RESOURCE_LIMIT"; readonly reason: string };

/**
 * RSP-6G-B2: the worker's own real Stage-40 ATTRIBUTE outcome -- the pure
 * `GeometryAttributeCandidateOutcome` (`GENERATED`/`INVALID_REQUEST`/
 * `RESOURCE_LIMIT`/`INVALID_VALUES`/`ATTRIBUTE_UNAVAILABLE`, reused
 * unchanged from `@retrostage-prep/geometry`) extended with the two
 * glTF-adapter-level fail-closed kinds the pure layer cannot see:
 * `ATTRIBUTE_DOMAIN_NOT_ADMITTED` (a skinned/morphed primitive -- every
 * attribute is preserved untouched) and `ATTRIBUTE_STORAGE_NOT_FLOAT32`
 * (a requested attribute is stored as normalized integers or another
 * non-Float32 type -- never rewritten; this slice quantizes VALUES in
 * existing Float32 storage, it is not a storage encoding). Every
 * non-`GENERATED` kind is terminal for the Stage-40 candidate: it is
 * NEVER reinterpreted as a successful execution of the requested recipe.
 */
export type GeometryAttributeWorkerOutcome =
  | GeometryAttributeCandidateOutcome
  | { readonly kind: "ATTRIBUTE_DOMAIN_NOT_ADMITTED"; readonly category: GeometryAttributeNotAdmittedCategory; readonly semantic: string; readonly reason: string }
  | { readonly kind: "ATTRIBUTE_STORAGE_NOT_FLOAT32"; readonly semantic: string; readonly reason: string };

/**
 * RSP-6F-D: the explicit, caller-supplied resource budget for a
 * possible tangent-generation call -- the same three fields
 * `@retrostage-prep/geometry`'s own `TangentRegenerationResourceBudget`
 * carries (already plain numeric data), reused directly on the wire.
 * Checked BEFORE any corner-domain buffer allocation by
 * `repairTangentsForCandidate` itself (governing task, CRITICAL:
 * "bounded before allocation"). CORR1 Blocker D precedent applied
 * proactively here (see `isGeometryPrecisionBasisResourceBudgetWire`'s
 * own doc comment on that already-fixed defect): every field is a
 * MAXIMUM budget the pure core compares with strict `>`, so an honest
 * `0` (a deliberate fail-closed budget) is real, legitimate input --
 * validated with `isNonNegativeInteger`, never `isPositiveInteger`.
 */
export interface TangentRegenerationResourceBudgetWire {
  readonly maxTriangleCount: number;
  readonly maxCornerCount: number;
  readonly maxVertexCount: number;
}

/**
 * RSP-6F-D: real, resolved tangent-correctness wiring for this
 * primitive. `undefined` on the payload means "tangent repair not
 * attempted for this job" -- the worker never evaluates necessity or
 * attempts generation at all, byte-for-byte identical to any
 * pre-RSP-6F-D payload. When present, tangent NECESSITY is always
 * evaluated from real execution facts (never gated behind a further
 * "was it requested" sub-flag inside this object -- RSP-6F-D governing
 * task, Section 9: necessity is evidence-driven, never
 * presence-in-recipe-driven; unlike `GeometryPrecisionRequestWire`,
 * there is no recipe-authored operation for tangent regeneration to be
 * "requested" from -- `RegenerateTangents` is a TECHNICAL REPAIR, never
 * an authored recipe operation (`tangent-regeneration-operation-definition.ts`'s
 * own doc comment) -- so this object is purely an execution-level
 * capability/resource toggle, mirroring `preservationResourceBudget`'s
 * own "orchestration-level concern, never resolved-recipe/RecipeHash-
 * owned policy" role). `resourceBudget` bounds a possible generation
 * call; `applyToDocument` mirrors
 * `GeometryPrecisionRequestWire.applyToDocument`'s own
 * candidate-validity-evidence-only semantics.
 */
export interface GeometryCandidateTangentRegenerationRequestWire {
  readonly resourceBudget: TangentRegenerationResourceBudgetWire;
  readonly applyToDocument: boolean;
}

/**
 * RSP-6G-B1: the explicit, resolved asset-safe cleanup request for one
 * candidate job -- `undefined` on the payload means "cleanup not
 * requested", and the worker never attempts it at all (byte-for-byte
 * identical to any pre-RSP-6G-B payload). Carries only the caller-supplied
 * execution-safety budget: the cleanup POLICY is a fixed, conservative
 * proof table (never recipe-tunable), and its recipe-level request is
 * represented in identity by the resolved recipe's own operation
 * (`asset-safe-cleanup-recipe.ts`), never by this wire value.
 */
export interface GeometryCandidateAssetSafeCleanupRequestWire {
  readonly resourceBudget: AssetSafeCleanupResourceBudget;
}

/**
 * RSP-6G-C (C4, DF-1 Option A): the EXACT RSP-6B prepared basis the tier's
 * absolute target was resolved against. `undefined` on the payload means "no
 * basis binding requested" and the worker behaves byte-for-byte as before. When
 * present, the worker compares it with the prepared triangle count its OWN
 * RSP-6B preparation just produced, BEFORE any preservation extraction,
 * simplification or Stage-40 work, and returns the structured
 * `PREPARED_BASIS_MISMATCH` outcome on any difference -- terminal for the job:
 * never a retry, never a recompute, never a clamp of the target, never a
 * mutation. Only plain data crosses the wire (the count); the richer
 * resolution record stays on the host.
 */
export interface GeometryCandidateExpectedPreparedBasisWire {
  readonly preparedTriangleCount: number;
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
  /** RSP-6F-B §15-18/§53: real, resolved Stage-40 Geometry Precision request for this primitive -- `undefined` means "not requested", and the worker never attempts Stage 40 at all (byte-for-byte identical to any pre-RSP-6F-B payload). See `GeometryPrecisionRequestWire`'s own doc comment. */
  readonly geometryPrecision?: GeometryPrecisionRequestWire;
  /**
   * CORR3 Blocker 1: the already-computed, real Stage-40 FINAL
   * `LogicalOutputIdentity` for this exact operation -- distinct from
   * `logicalOutputIdentity` above (which, once Stage 40 materially
   * exists for this same resolved recipe, now names the Stage-30
   * TOPOLOGY INTERMEDIATE's own identity instead -- see
   * `geometry-candidate-ladder-recipe.ts`'s own
   * `computeTopologyIntermediateRecipeHash` doc comment). REQUIRED
   * whenever `geometryPrecision` above is supplied, and MUST be absent
   * otherwise (`isGeometryCandidateWorkerPayload` enforces this pairing)
   * -- a payload can never claim "Geometry Precision is requested" while
   * leaving no distinct identity for that requested output to carry.
   * Reused/passthrough only, exactly like `logicalOutputIdentity` --
   * this worker/job trio never computes either value itself.
   */
  readonly geometryPrecisionLogicalOutputIdentity?: LogicalOutputIdentity;
  /**
   * RSP-6F-D: real, resolved tangent-correctness wiring for this
   * primitive -- see {@link GeometryCandidateTangentRegenerationRequestWire}'s
   * own doc comment. `undefined` means "not attempted", byte-for-byte
   * identical to any pre-RSP-6F-D payload.
   */
  readonly tangentRegeneration?: GeometryCandidateTangentRegenerationRequestWire;
  /**
   * RSP-6G-B1: real, resolved asset-safe cleanup request -- `undefined`
   * means "not requested" (byte-for-byte any pre-RSP-6G-B payload). When
   * present, the worker runs cleanup on its own freshly-parsed derived
   * Document as its FIRST mutation (after the identity-binding check,
   * before any RSP-6B/6C/6F work) so every downstream stage consumes the
   * cleaned derived state, and fails closed with
   * `ASSET_SAFE_CLEANUP_FAILED` -- never silently continuing with an
   * uncleaned Document while claiming cleanup -- on any cleanup failure.
   */
  readonly assetSafeCleanup?: GeometryCandidateAssetSafeCleanupRequestWire;
  /**
   * RSP-6G-C (C4, DF-1 Option A): the exact prepared basis this job's target
   * was resolved against -- see {@link GeometryCandidateExpectedPreparedBasisWire}.
   * `undefined` means "not bound" (byte-for-byte any pre-RSP-6G-C payload).
   */
  readonly expectedPreparedBasis?: GeometryCandidateExpectedPreparedBasisWire;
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

/**
 * RSP-6G-C (DI-1): the marker + derived evidence intent of a PRECISION-ONLY
 * worker payload. Its presence means "no topology reduction was requested:
 * never invoke the simplifier; the topology basis is the RSP-6B-prepared
 * primitive as it is". `preservationIntent` is the closed, derived
 * `BASELINE` intent the evaluator needs (see
 * `geometry-precision-only-recipe.ts`); it is validated here to be exactly
 * that shape (BASELINE, no attribute weights, fallback `NONE`, no primitive
 * border protection) so a payload cannot smuggle simplification semantics in.
 */
export interface GeometryPrecisionOnlyRequestWire {
  readonly topologyBasis: "NO_TOPOLOGY_REDUCTION";
  readonly preservationIntent: GeometrySimplificationPreservationIntent;
}

/**
 * RSP-6G-C (DI-1): the precision-only payload. Everything of the legacy payload
 * except the fields that only exist for simplification (`simplification`) and
 * the four whose presence is REQUIRED here (a precision-only tier is always
 * gated, always a Stage-40 request with its own final identity). Reuses the
 * legacy common interface through `Omit` -- the legacy payload type itself is
 * unchanged.
 */
interface GeometryPrecisionOnlyWorkerPayloadCommon
  extends Omit<
    GeometryCandidateWorkerPayloadCommon,
    "simplification" | "preservationValidation" | "preservationResourceBudget" | "geometryPrecision" | "geometryPrecisionLogicalOutputIdentity"
  > {
  readonly precisionOnly: GeometryPrecisionOnlyRequestWire;
  readonly preservationValidation: GeometryCandidateLadderPreservationValidationPolicy;
  readonly preservationResourceBudget: GeometryPreservationResourceBudget;
  readonly geometryPrecision: GeometryPrecisionRequestWire;
  /** One Stage-40 candidate, one identity: equals `logicalOutputIdentity` (there is no Stage-30 intermediate to distinguish it from). */
  readonly geometryPrecisionLogicalOutputIdentity: LogicalOutputIdentity;
}

export interface GeometryPrecisionOnlyWorkerPayloadGlb extends GeometryPrecisionOnlyWorkerPayloadCommon {
  readonly format: "glb";
  readonly glbBytes: Uint8Array;
  readonly gltfJson: Record<string, unknown>;
  readonly resourceMap?: Readonly<Record<string, Uint8Array>>;
}

export interface GeometryPrecisionOnlyWorkerPayloadGltf extends GeometryPrecisionOnlyWorkerPayloadCommon {
  readonly format: "gltf";
  readonly gltfJson: Record<string, unknown>;
  readonly resourceMap: Readonly<Record<string, Uint8Array>>;
}

export type GeometryPrecisionOnlyWorkerPayload = GeometryPrecisionOnlyWorkerPayloadGlb | GeometryPrecisionOnlyWorkerPayloadGltf;

/**
 * The fields the host-side verification helpers read from a payload -- common
 * to a legacy and a precision-only payload, so the same helpers verify both.
 */
export type GeometryCandidateHostCheckPayload = Pick<
  GeometryCandidateWorkerPayload,
  "identity" | "logicalOutputIdentity" | "geometryPrecision" | "geometryPrecisionLogicalOutputIdentity" | "preservationValidation" | "tangentRegeneration" | "assetSafeCleanup"
>;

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
      /**
       * RSP-6F-B §42/§44-50: present iff `payload.geometryPrecision` was
       * supplied AND the RSP-6C stage above actually reached a real,
       * concluded topology outcome (`candidateOutcome.kind` is
       * `"GENERATED"` or `"NO_REDUCTION"` -- the same gate `SIMPLIFYING`
       * itself uses, RSP-6F-B §11: never attempted after
       * NOT_READY_FOR_SIMPLIFICATION/UNSUPPORTED_PRIMITIVE/RESOURCE_LIMIT/
       * SIMPLIFIER_UNSUPPORTED/INVALID_REQUEST/IDENTITY_MISMATCH/
       * PRESERVATION_INPUT_UNAVAILABLE). Absent for every legacy (no
       * `geometryPrecision`) request, byte-for-byte as before RSP-6F-B.
       */
      readonly geometryPrecisionOutcome?: GeometryPrecisionWorkerOutcome;
      /**
       * RSP-6G-B2: present iff `payload.geometryPrecision.attributes`
       * was supplied AND the same-candidate position stage above
       * actually reached `GENERATED` (attribute quantization is the
       * second half of ONE Stage-40 candidate -- when the position half
       * failed there is no candidate to add attribute work to, so no
       * attribute outcome is fabricated). Absent for every legacy
       * request, byte-for-byte as before RSP-6G-B.
       */
      readonly geometryAttributeOutcome?: GeometryAttributeWorkerOutcome;
      /**
       * RSP-6F-D: present iff `payload.tangentRegeneration` was
       * supplied AND the simplifier stage actually ran
       * (`candidateOutcome.kind` is `"GENERATED"` or `"NO_REDUCTION"` --
       * the SAME gate Stage 40 itself uses; mirrors
       * `tangent-necessity-types.ts`'s own doc comment: "the worker
       * gates tangent evaluation on the same simplifierActuallyRan
       * condition Stage 40 itself uses"). Reused directly from
       * `@retrostage-prep/geometry`, unchanged -- see this module's own
       * doc comment on why outcome/candidate shapes cross the wire
       * unchanged. Absent for every legacy (no `tangentRegeneration`)
       * request.
       */
      readonly tangentRepairOutcome?: TangentRepairOutcome;
      /**
       * RSP-6G-B1: present iff `payload.assetSafeCleanup` was supplied
       * (and cleanup therefore genuinely completed -- a failed cleanup
       * never reaches a `CANDIDATE_OUTCOME` at all, see
       * `ASSET_SAFE_CLEANUP_FAILED` below). Absent for every legacy
       * request, byte-for-byte as before RSP-6G-B. Reused directly from
       * `@retrostage-prep/geometry` (already plain data).
       */
      readonly assetSafeCleanupEvidence?: AssetSafeCleanupEvidence;
    }
  /**
   * RSP-6G-C (DI-1): the result of a PRECISION-ONLY payload (one carrying
   * `precisionOnly`). It is a distinct variant, NOT a `CANDIDATE_OUTCOME`:
   * there is no simplification outcome to report (the simplifier never ran),
   * so the topology stage is its own honest record (`topologyStage`), and
   * nothing here can be mistaken for a simplification-generated candidate.
   * Every other field mirrors `CANDIDATE_OUTCOME`'s and means the same thing.
   */
  | {
      readonly outcome: "PRECISION_ONLY_OUTCOME";
      readonly preparation: GeometryPreparationResultWire;
      readonly mutationApplied: boolean;
      readonly appliedRepairKinds: readonly GeometryRepairKind[];
      readonly vertexStreamKnowledge: VertexStreamKnowledge;
      readonly topologyStage: GeometryPrecisionOnlyTopologyStage;
      readonly preservationEvaluation?: GeometryCandidatePreservationEvaluationOutcome;
      readonly geometryPrecisionOutcome?: GeometryPrecisionWorkerOutcome;
      readonly geometryAttributeOutcome?: GeometryAttributeWorkerOutcome;
      readonly tangentRepairOutcome?: TangentRepairOutcome;
      readonly assetSafeCleanupEvidence?: AssetSafeCleanupEvidence;
    }
  | { readonly outcome: "PRIMITIVE_NOT_FOUND"; readonly reason: string }
  | { readonly outcome: "BLOCKED_MISSING_REQUIRED_EXTENSION"; readonly extensionName: string }
  | { readonly outcome: "READ_FAILED"; readonly reason: string }
  /** RSP-6C §26 ("keep CORR3 hardening"): the worker-level identity-binding check, before EITHER RSP-6B or RSP-6C ever runs -- see `geometry-candidate-worker.ts`'s own doc comment. */
  | { readonly outcome: "IDENTITY_MISMATCH"; readonly reason: string }
  /** RSP-6G-B1: cleanup was requested but could not be proven/applied/verified on the derived Document -- terminal for this job (no RSP-6B/6C/6F work is ever attempted on a Document whose cleanup claim failed). */
  | { readonly outcome: "ASSET_SAFE_CLEANUP_FAILED"; readonly failureCode: AssetSafeCleanupFailureCode; readonly reason: string }
  /**
   * RSP-6G-C (C4, DF-1 Option A): the worker's own RSP-6B preparation produced a
   * prepared triangle count different from the basis the target was resolved
   * against (`payload.expectedPreparedBasis`). A narrow, structured, TERMINAL
   * outcome decided BEFORE the simplifier, preservation extraction or Stage 40
   * ever run -- no candidate exists, nothing is retried, recomputed, clamped or
   * mutated. `actualPreparedTriangleCount` is absent when preparation reported no
   * triangle count at all. Callers branch on these fields, never on free text.
   */
  | {
      readonly outcome: "PREPARED_BASIS_MISMATCH";
      readonly reasonCode: "PREPARED_BASIS_MISMATCH";
      readonly field: "PREPARED_TRIANGLE_COUNT";
      readonly expectedPreparedTriangleCount: number;
      readonly actualPreparedTriangleCount?: number;
    };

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

/**
 * CORR1 Blocker D root cause: these three fields are MAXIMUM budgets that
 * `resolveMeshSharedPositionQuantizationOrigin` (`geometry-precision-adapter.ts`)
 * compares with strict `>` (`meshPrimitives.length > resourceBudget.maxMeshPrimitiveCount`,
 * etc.) -- so a budget of exactly `0` is real, legitimate production
 * input (it means "reject any mesh/aggregate with more than zero of
 * this", a deliberate fail-closed budget), never a malformed value.
 * `isPositiveInteger` (`> 0`) was too strict here -- it silently rejected
 * an honest `maxMeshPrimitiveCount: 0` as wire-invalid before this
 * request could ever reach the adapter's own, already-correct
 * RESOURCE_LIMIT handling, corrupting the whole worker payload and
 * surfacing as an outer job failure instead of the intended per-tier
 * BASIS_RESOURCE_LIMIT outcome. `isNonNegativeInteger` (already used
 * throughout this module for count/metric fields where zero is
 * meaningful, e.g. `isPrimitiveLocatorWire`'s `meshIndex`/`primitiveIndex`)
 * is the correct, existing validator for a maximum-count budget field.
 */
function isGeometryPrecisionBasisResourceBudgetWire(value: unknown): value is GeometryPrecisionBasisResourceBudgetWire {
  if (!isPlainRecord(value)) {
    return false;
  }
  return (
    isNonNegativeInteger(value.maxMeshPrimitiveCount) &&
    isNonNegativeInteger(value.maxAggregatePositionVertexCount) &&
    isNonNegativeInteger(value.maxAggregatePositionScalarCount)
  );
}

function isGeometryQuantizationResourceBudgetWire(value: unknown): value is GeometryQuantizationResourceBudgetWire {
  if (!isPlainRecord(value)) {
    return false;
  }
  return isPositiveInteger(value.maxVertexCount) && isPositiveInteger(value.maxScalarCount) && isPositiveInteger(value.maxOutputBufferBytes);
}

function isGeometryPrecisionPositionPolicyWire(value: unknown): value is GeometryPrecisionPositionPolicyWire {
  if (!isPlainRecord(value)) {
    return false;
  }
  if (value.kind === "NONE") {
    return Object.keys(value).length === 1;
  }
  if (value.kind === "QUANTIZE") {
    return Object.keys(value).length === 2 && isFiniteNumber(value.step) && value.step > 0;
  }
  return false;
}

/** RSP-6G-B2: shape + numeric validation for the wire-carried NORMAL policy -- closed key set, then the pure layer's own strict validator (never a second, weaker copy of those rules). */
function isNormalQuantizationPolicyWire(value: unknown): value is NormalQuantizationPolicy {
  if (!isPlainRecord(value)) {
    return false;
  }
  if (value.kind === "NONE") {
    return Object.keys(value).length === 1;
  }
  if (value.kind === "QUANTIZE") {
    if (Object.keys(value).length !== 2 || typeof value.levels !== "number") {
      return false;
    }
    return findNormalQuantizationPolicyInvalidity({ kind: "QUANTIZE", levels: value.levels }) === undefined;
  }
  return false;
}

function isTexcoordQuantizationPolicyWire(value: unknown): value is TexcoordQuantizationPolicy {
  if (!isPlainRecord(value)) {
    return false;
  }
  if (value.kind === "NONE") {
    return Object.keys(value).length === 1;
  }
  if (value.kind === "QUANTIZE") {
    if (Object.keys(value).length !== 3 || typeof value.step !== "number" || !Array.isArray(value.sets)) {
      return false;
    }
    return findTexcoordQuantizationPolicyInvalidity({ kind: "QUANTIZE", step: value.step, sets: value.sets as number[] }) === undefined;
  }
  return false;
}

function isGeometryAttributeResourceBudgetWire(value: unknown): value is GeometryAttributeResourceBudget {
  if (!isPlainRecord(value)) {
    return false;
  }
  const keys = ["maxVertexCount", "maxIndexCount", "maxTexcoordSetCount", "maxScalarCount", "maxOutputBufferBytes"] as const;
  if (Object.keys(value).length !== keys.length || keys.some((key) => typeof value[key] !== "number")) {
    return false;
  }
  return (
    findGeometryAttributeResourceBudgetInvalidity({
      maxVertexCount: value.maxVertexCount as number,
      maxIndexCount: value.maxIndexCount as number,
      maxTexcoordSetCount: value.maxTexcoordSetCount as number,
      maxScalarCount: value.maxScalarCount as number,
      maxOutputBufferBytes: value.maxOutputBufferBytes as number,
    }) === undefined
  );
}

/** RSP-6G-B2: closed-key shape validation for the wire-carried attribute request (explicit resolved policies + explicit resource budget; no hidden default). */
function isGeometryAttributeRequestWire(value: unknown): value is GeometryAttributeRequestWire {
  if (!isPlainRecord(value)) {
    return false;
  }
  if (Object.keys(value).some((key) => key !== "normal" && key !== "texcoord" && key !== "resourceBudget")) {
    return false;
  }
  return isNormalQuantizationPolicyWire(value.normal) && isTexcoordQuantizationPolicyWire(value.texcoord) && isGeometryAttributeResourceBudgetWire(value.resourceBudget);
}

function isGeometryPrecisionRequestWire(value: unknown): value is GeometryPrecisionRequestWire {
  if (!isPlainRecord(value)) {
    return false;
  }
  if (value.attributes !== undefined && !isGeometryAttributeRequestWire(value.attributes)) {
    return false;
  }
  if (!isGeometryPrecisionIntent(value.geometryPrecisionIntent)) {
    return false;
  }
  if (!isGeometryPrecisionPositionPolicyWire(value.positionPolicy)) {
    return false;
  }
  if (!isGeometryPrecisionBasisResourceBudgetWire(value.basisResourceBudget)) {
    return false;
  }
  if (!isGeometryQuantizationResourceBudgetWire(value.quantizationResourceBudget)) {
    return false;
  }
  return typeof value.applyToDocument === "boolean";
}

/** RSP-6F-D: see {@link TangentRegenerationResourceBudgetWire}'s own doc comment on why every field is validated with `isNonNegativeInteger`, never `isPositiveInteger`. */
function isTangentRegenerationResourceBudgetWire(value: unknown): value is TangentRegenerationResourceBudgetWire {
  if (!isPlainRecord(value)) {
    return false;
  }
  return isNonNegativeInteger(value.maxTriangleCount) && isNonNegativeInteger(value.maxCornerCount) && isNonNegativeInteger(value.maxVertexCount);
}

function isGeometryCandidateTangentRegenerationRequestWire(value: unknown): value is GeometryCandidateTangentRegenerationRequestWire {
  if (!isPlainRecord(value)) {
    return false;
  }
  if (!isTangentRegenerationResourceBudgetWire(value.resourceBudget)) {
    return false;
  }
  return typeof value.applyToDocument === "boolean";
}

/** RSP-6G-B1: shape validation for the wire-carried cleanup request (closed key set; explicit resource budget, no hidden default). */
function isGeometryCandidateAssetSafeCleanupRequestWire(value: unknown): value is GeometryCandidateAssetSafeCleanupRequestWire {
  if (!isPlainRecord(value)) {
    return false;
  }
  if (Object.keys(value).some((key) => key !== "resourceBudget")) {
    return false;
  }
  return isAssetSafeCleanupResourceBudget(value.resourceBudget);
}

function isGeometryCandidateExpectedPreparedBasisWire(value: unknown): value is GeometryCandidateExpectedPreparedBasisWire {
  if (!isPlainRecord(value)) {
    return false;
  }
  if (Object.keys(value).some((key) => key !== "preparedTriangleCount")) {
    return false;
  }
  return isPositiveInteger(value.preparedTriangleCount);
}

export function isGeometryCandidateWorkerPayload(value: unknown): value is GeometryCandidateWorkerPayload {
  if (!isPlainRecord(value)) {
    return false;
  }
  // RSP-6G-C (DI-1): a payload carrying the precision-only marker is NOT a
  // legacy payload, whatever else it carries -- it is only ever valid through
  // `isGeometryPrecisionOnlyWorkerPayload` (a legacy payload never has the key,
  // so every legacy payload is judged exactly as before).
  if (value.precisionOnly !== undefined) {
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
  // CORR3 Blocker 1: geometryPrecision and geometryPrecisionLogicalOutputIdentity
  // must be supplied together -- a payload requesting Geometry Precision
  // execution with no distinct final identity for its own output (or
  // vice versa: a final identity with no actual Geometry Precision
  // request to attach it to) is rejected as malformed, never silently
  // treated as either "not requested" or "identity omitted is fine."
  if (value.geometryPrecision !== undefined) {
    if (!isGeometryPrecisionRequestWire(value.geometryPrecision)) {
      return false;
    }
    if (!isLogicalOutputIdentity(value.geometryPrecisionLogicalOutputIdentity)) {
      return false;
    }
  } else if (value.geometryPrecisionLogicalOutputIdentity !== undefined) {
    return false;
  }
  // RSP-6F-D: tangentRegeneration is a standalone, execution-level
  // toggle (unlike geometryPrecision, it has no paired distinct
  // LogicalOutputIdentity field of its own to require -- see this
  // module's own doc comment on GeometryCandidateTangentRegenerationRequestWire
  // for why: tangent regeneration reuses whichever of
  // logicalOutputIdentity/geometryPrecisionLogicalOutputIdentity is
  // already the FINAL identity for this candidate, never a third,
  // parallel identity value).
  if (value.tangentRegeneration !== undefined && !isGeometryCandidateTangentRegenerationRequestWire(value.tangentRegeneration)) {
    return false;
  }
  // RSP-6G-B1: assetSafeCleanup is a standalone, execution-level toggle
  // whose only field is the explicit resource budget.
  if (value.assetSafeCleanup !== undefined && !isGeometryCandidateAssetSafeCleanupRequestWire(value.assetSafeCleanup)) {
    return false;
  }
  // RSP-6G-C (C4): the exact prepared basis is a standalone, closed-key
  // toggle whose only field is a positive-integer triangle count.
  if (value.expectedPreparedBasis !== undefined && !isGeometryCandidateExpectedPreparedBasisWire(value.expectedPreparedBasis)) {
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

/**
 * RSP-6G-C (DI-1): validates the precision-only marker. The derived evidence
 * intent must be EXACTLY the closed `BASELINE` shape (see
 * {@link GeometryPrecisionOnlyRequestWire}); any simplification-flavoured
 * value (ATTRIBUTE_AWARE, weights, a permissive fallback, primitive border
 * protection) is malformed here, not silently ignored.
 */
function isGeometryPrecisionOnlyRequestWire(value: unknown): value is GeometryPrecisionOnlyRequestWire {
  if (!isPlainRecord(value)) {
    return false;
  }
  if (Object.keys(value).some((key) => key !== "topologyBasis" && key !== "preservationIntent")) {
    return false;
  }
  if (value.topologyBasis !== "NO_TOPOLOGY_REDUCTION") {
    return false;
  }
  const intent = value.preservationIntent;
  return (
    isPreservationIntent(intent) &&
    intent.mode === "BASELINE" &&
    !intent.protectPrimitiveBorders &&
    intent.attributeWeights.length === 0 &&
    intent.fallback === "NONE"
  );
}

/**
 * RSP-6G-C (DI-1): the precision-only payload guard. Independent of (and never
 * a relaxation of) {@link isGeometryCandidateWorkerPayload}: a precision-only
 * payload has the `precisionOnly` marker, NO `simplification`, and REQUIRED
 * `preservationValidation` + `preservationResourceBudget` + `geometryPrecision`
 * + `geometryPrecisionLogicalOutputIdentity` (which must equal
 * `logicalOutputIdentity` -- one candidate, one identity).
 */
export function isGeometryPrecisionOnlyWorkerPayload(value: unknown): value is GeometryPrecisionOnlyWorkerPayload {
  if (!isPlainRecord(value)) {
    return false;
  }
  if (!isGeometryPrecisionOnlyRequestWire(value.precisionOnly)) {
    return false;
  }
  // A precision-only payload never carries a simplification request: its
  // presence would make the request ambiguous.
  if (value.simplification !== undefined) {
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
  if (!isDomainResourceBudget(value.domainResourceBudget)) {
    return false;
  }
  // Always gated: the validation policy and its resource budget are required.
  if (!isPreservationValidationPolicy(value.preservationValidation) || !isPreservationResourceBudget(value.preservationResourceBudget)) {
    return false;
  }
  // Always a Stage-40 request with its own final identity, equal to the
  // payload's single logical output identity.
  if (!isGeometryPrecisionRequestWire(value.geometryPrecision)) {
    return false;
  }
  if (!isLogicalOutputIdentity(value.geometryPrecisionLogicalOutputIdentity) || value.geometryPrecisionLogicalOutputIdentity !== value.logicalOutputIdentity) {
    return false;
  }
  if (value.tangentRegeneration !== undefined && !isGeometryCandidateTangentRegenerationRequestWire(value.tangentRegeneration)) {
    return false;
  }
  if (value.assetSafeCleanup !== undefined && !isGeometryCandidateAssetSafeCleanupRequestWire(value.assetSafeCleanup)) {
    return false;
  }
  if (value.expectedPreparedBasis !== undefined && !isGeometryCandidateExpectedPreparedBasisWire(value.expectedPreparedBasis)) {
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
 * RSP-6F-C CORR1 §22: the shallow-shape validator for a
 * `SIMPLIFIER_EMPTY_RESULT` outcome's own `metrics` -- mirrors
 * `isCandidateMetricsShallow`'s own discipline exactly, narrowed to the
 * smaller, deliberately non-candidate-shaped
 * `StaticGeometryCandidateEmptyResultMetrics` fields (see that type's own
 * doc comment for why it is not the full `StaticGeometryCandidateMetrics`
 * reused).
 */
function isEmptyResultMetricsShallow(value: unknown): value is StaticGeometryCandidateEmptyResultMetrics {
  if (!isPlainRecord(value)) {
    return false;
  }
  return (
    isNonNegativeInteger(value.preparedVertexCountBeforeSimplification) &&
    isNonNegativeInteger(value.preparedTriangleCountBeforeSimplification) &&
    isNonNegativeInteger(value.requestedTargetTriangleCount) &&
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
    // RSP-6F-C CORR1 §6/§22: the new explicit outcome for a valid
    // request whose admitted simplifier baseline call genuinely executed
    // but returned an empty (0-triangle) index buffer -- carries its own
    // bounded, honest `metrics` (never the full candidate-shaped
    // `StaticGeometryCandidateMetrics`, never a fabricated candidate).
    case "SIMPLIFIER_EMPTY_RESULT":
      return typeof value.reason === "string" && isEmptyResultMetricsShallow(value.metrics);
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

/**
 * RSP-6G-C (C2): shallow structural guard for the B2 NORMAL-quantization
 * metrics carried inside `evaluation.attributeQuantization.normal`. Same
 * threat model as its siblings (transport truncation/shape drift, never a
 * re-derivation): finite non-negative deviations and the
 * `changed + unchanged === input` count relationship every real
 * `NormalQuantizationMetrics` satisfies.
 */
function isNormalQuantizationMetricsShallow(value: unknown): boolean {
  return (
    isPlainRecord(value) &&
    isNonNegativeInteger(value.inputVertexCount) &&
    isNonNegativeInteger(value.changedVertexCount) &&
    isNonNegativeInteger(value.unchangedVertexCount) &&
    value.changedVertexCount + value.unchangedVertexCount === value.inputVertexCount &&
    isFiniteNumber(value.maxAngularDeviationRadians) &&
    value.maxAngularDeviationRadians >= 0 &&
    isFiniteNumber(value.meanAngularDeviationRadians) &&
    value.meanAngularDeviationRadians >= 0 &&
    isNonNegativeInteger(value.zeroNormalCount) &&
    isNonNegativeInteger(value.levels)
  );
}

/** RSP-6G-C (C2): the per-set TEXCOORD counterpart of {@link isNormalQuantizationMetricsShallow}. */
function isTexcoordQuantizationMetricsShallow(value: unknown): boolean {
  return (
    isPlainRecord(value) &&
    isNonNegativeInteger(value.set) &&
    isNonNegativeInteger(value.inputVertexCount) &&
    isNonNegativeInteger(value.changedVertexCount) &&
    isNonNegativeInteger(value.changedCoordinateCount) &&
    isFiniteNumber(value.maxUvDisplacement) &&
    value.maxUvDisplacement >= 0 &&
    isFiniteNumber(value.meanUvDisplacement) &&
    value.meanUvDisplacement >= 0 &&
    isNonNegativeInteger(value.triangleCount) &&
    isNonNegativeInteger(value.sourceUvDegenerateTriangleCount) &&
    isNonNegativeInteger(value.introducedUvDegenerateTriangleCount) &&
    isFiniteNumber(value.step) &&
    value.step > 0
  );
}

/** RSP-6G-C (C2): shallow guard for `evaluation.attributeQuantization` (both categories are completeness-tagged evidence, always present on a v2 evaluation). */
function isAttributeQuantizationEvidenceShallow(value: unknown): boolean {
  return (
    isPlainRecord(value) &&
    isAnalyzedEvidenceShallow(value.normal, isNormalQuantizationMetricsShallow) &&
    isAnalyzedEvidenceShallow(
      value.texcoord,
      (sets: unknown) => Array.isArray(sets) && sets.every((entry: unknown) => isTexcoordQuantizationMetricsShallow(entry)),
    )
  );
}

/**
 * RSP-6G-C (C2): shallow guard for `evaluation.gateCoverage`. Structural
 * invariants every real coverage record satisfies: every kind is a known
 * coverage kind, `evaluatedKinds`/`unmeasuredKinds` are disjoint subsets
 * of `configuredKinds` whose union is exactly `configuredKinds`, and
 * `isEmpty` is exactly "nothing configured". Coverage is evidence only --
 * it is never read here as a gate status.
 */
function isGateCoverageShallow(value: unknown): boolean {
  if (!isPlainRecord(value)) {
    return false;
  }
  const { configuredKinds, evaluatedKinds, unmeasuredKinds, isEmpty } = value;
  if (!Array.isArray(configuredKinds) || !Array.isArray(evaluatedKinds) || !Array.isArray(unmeasuredKinds) || typeof isEmpty !== "boolean") {
    return false;
  }
  const allKnown = (kinds: readonly unknown[]): boolean => kinds.every((kind: unknown) => isGeometryPreservationGateCoverageKind(kind));
  if (!allKnown(configuredKinds) || !allKnown(evaluatedKinds) || !allKnown(unmeasuredKinds)) {
    return false;
  }
  const configured = new Set<unknown>(configuredKinds);
  if (configured.size !== configuredKinds.length || isEmpty !== (configuredKinds.length === 0)) {
    return false;
  }
  if (evaluatedKinds.length + unmeasuredKinds.length !== configuredKinds.length) {
    return false;
  }
  const evaluated = new Set<unknown>(evaluatedKinds);
  const unmeasured = new Set<unknown>(unmeasuredKinds);
  return (
    evaluated.size === evaluatedKinds.length &&
    unmeasured.size === unmeasuredKinds.length &&
    evaluatedKinds.every((kind: unknown) => configured.has(kind) && !unmeasured.has(kind)) &&
    unmeasuredKinds.every((kind: unknown) => configured.has(kind))
  );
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
      // RSP-6G-C (C2): the v2 evaluation shape always carries the B2
      // attribute-quantization evidence and the gate-coverage record.
      if (!isAttributeQuantizationEvidenceShallow(evaluation.attributeQuantization) || !isGateCoverageShallow(evaluation.gateCoverage)) {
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

/**
 * RSP-6F-B §26/CORR1-style transport-boundary discipline: the same
 * "shallow but precise" threat model as `isCandidateOutcomeShallow`
 * (defends the worker boundary against a malformed/malicious message,
 * never a duplicate of `createGeometryPrecisionCandidate`'s own pure
 * validation) -- see that function's own doc comment.
 */
function isGeometryPrecisionWorkerOutcomeShallow(value: unknown): value is GeometryPrecisionWorkerOutcome {
  if (!isPlainRecord(value) || typeof value.kind !== "string") {
    return false;
  }
  switch (value.kind) {
    case "GENERATED": {
      const candidate = value.candidate;
      if (!isPlainRecord(candidate)) {
        return false;
      }
      if (candidate.candidateVersion !== GEOMETRY_PRECISION_CANDIDATE_VERSION) {
        return false;
      }
      if (!isGeometryAnalysisIdentity(candidate.identity)) {
        return false;
      }
      if (!isLogicalOutputIdentity(candidate.logicalOutputIdentity)) {
        return false;
      }
      if (!isGeometryPrecisionTopologyBasisKind(candidate.topologyBasisKind)) {
        return false;
      }
      const indices = candidate.indices;
      if (!(indices instanceof Uint32Array) || indices.length % 3 !== 0) {
        return false;
      }
      const positions = candidate.positions;
      if (!(positions instanceof Float32Array) || positions.length % 3 !== 0) {
        return false;
      }
      const quantizer = candidate.quantizer;
      if (!isPlainRecord(quantizer)) {
        return false;
      }
      if (quantizer.implementationCapability !== GEOMETRY_POSITION_QUANTIZATION_CAPABILITY) {
        return false;
      }
      if (quantizer.implementationVersion !== RSP6F_POSITION_QUANTIZATION_IMPLEMENTATION_VERSION) {
        return false;
      }
      return quantizer.determinismClass === "LOGICALLY_DETERMINISTIC";
    }
    case "INVALID_REQUEST":
    case "RESOURCE_LIMIT":
    case "BASIS_UNAVAILABLE":
    case "BASIS_RESOURCE_LIMIT":
      return typeof value.reason === "string";
    default:
      return false;
  }
}

/**
 * RSP-6G-B2: the same "shallow but precise" transport-boundary
 * discipline as `isGeometryPrecisionWorkerOutcomeShallow` -- see that
 * function's own doc comment. The pure `createGeometryAttributeCandidate`
 * (run inside this same bounded worker execution) already owns the
 * deep validation; this only defends the worker boundary against a
 * malformed message.
 */
function isGeometryAttributeWorkerOutcomeShallow(value: unknown): value is GeometryAttributeWorkerOutcome {
  if (!isPlainRecord(value) || typeof value.kind !== "string") {
    return false;
  }
  switch (value.kind) {
    case "GENERATED": {
      const candidate = value.candidate;
      if (!isPlainRecord(candidate)) {
        return false;
      }
      if (candidate.candidateVersion !== GEOMETRY_ATTRIBUTE_CANDIDATE_VERSION) {
        return false;
      }
      if (!isGeometryAnalysisIdentity(candidate.identity)) {
        return false;
      }
      if (!isLogicalOutputIdentity(candidate.logicalOutputIdentity)) {
        return false;
      }
      const parameters = candidate.parameters;
      if (!isPlainRecord(parameters) || parameters.parametersVersion !== GEOMETRY_ATTRIBUTE_PARAMETERS_VERSION || !isGeometryPrecisionIntent(parameters.intent)) {
        return false;
      }
      if (!isNormalQuantizationPolicyWire(parameters.normal) || !isTexcoordQuantizationPolicyWire(parameters.texcoord)) {
        return false;
      }
      if (candidate.normal !== undefined) {
        const normal = candidate.normal;
        if (!isPlainRecord(normal) || !(normal.values instanceof Float32Array) || normal.values.length % 3 !== 0 || !isPlainRecord(normal.metrics)) {
          return false;
        }
      }
      if (!Array.isArray(candidate.texcoordSets)) {
        return false;
      }
      for (const entry of candidate.texcoordSets as unknown[]) {
        if (!isPlainRecord(entry) || !isNonNegativeInteger(entry.set) || !(entry.values instanceof Float32Array) || entry.values.length % 2 !== 0 || !isPlainRecord(entry.metrics)) {
          return false;
        }
      }
      const quantizer = candidate.quantizer;
      if (!isPlainRecord(quantizer)) {
        return false;
      }
      if (quantizer.implementationCapability !== GEOMETRY_ATTRIBUTE_QUANTIZATION_CAPABILITY) {
        return false;
      }
      if (quantizer.implementationVersion !== RSP6GB_ATTRIBUTE_QUANTIZER_IMPLEMENTATION_VERSION) {
        return false;
      }
      return quantizer.determinismClass === "LOGICALLY_DETERMINISTIC";
    }
    case "INVALID_REQUEST":
    case "RESOURCE_LIMIT":
      return typeof value.reason === "string";
    case "INVALID_VALUES":
      return typeof value.reason === "string" && typeof value.semantic === "string" && isNonNegativeInteger(value.zeroNormalCount) && isNonNegativeInteger(value.nonFiniteVertexCount);
    case "ATTRIBUTE_UNAVAILABLE":
    case "ATTRIBUTE_STORAGE_NOT_FLOAT32":
      return typeof value.reason === "string" && typeof value.semantic === "string";
    case "ATTRIBUTE_DOMAIN_NOT_ADMITTED":
      return typeof value.reason === "string" && typeof value.semantic === "string" && typeof value.category === "string";
    default:
      return false;
  }
}

/**
 * RSP-6F-D: the same "shallow but precise" transport-boundary
 * discipline as `isCandidateOutcomeShallow`/
 * `isGeometryPrecisionWorkerOutcomeShallow` -- see those functions' own
 * doc comments. This result is computed directly inside this same
 * bounded worker_threads execution by this repo's own already-reviewed
 * `repairTangentsForCandidate`, never an adversarial source.
 */
function isTangentRepairOutcomeShallow(value: unknown): value is TangentRepairOutcome {
  if (!isPlainRecord(value) || typeof value.kind !== "string") {
    return false;
  }
  switch (value.kind) {
    case "REGENERATED": {
      const candidate = value.candidate;
      if (!isPlainRecord(candidate)) {
        return false;
      }
      if (candidate.contractVersion !== TANGENT_REGENERATION_CONTRACT_VERSION) {
        return false;
      }
      if (!isGeometryAnalysisIdentity(candidate.identity)) {
        return false;
      }
      if (!isLogicalOutputIdentity(candidate.logicalOutputIdentity)) {
        return false;
      }
      const tangents = candidate.tangents;
      if (!(tangents instanceof Float32Array)) {
        return false;
      }
      if (!isPositiveInteger(candidate.vertexCount)) {
        return false;
      }
      if (tangents.length !== candidate.vertexCount * 4) {
        return false;
      }
      const generator = candidate.generator;
      if (!isPlainRecord(generator)) {
        return false;
      }
      if (generator.implementationCapability !== "TANGENT_REGENERATION") {
        return false;
      }
      if (generator.implementationVersion !== TANGENT_REGENERATION_IMPLEMENTATION_VERSION) {
        return false;
      }
      return generator.determinismClass === "LOGICALLY_DETERMINISTIC";
    }
    case "NOT_REQUIRED":
    case "PRESERVED":
    case "INPUT_UNAVAILABLE":
    case "CAPABILITY_UNAVAILABLE":
    case "RESOURCE_LIMIT":
    case "INVALID_IMPLEMENTATION_OUTPUT":
      return typeof value.reason === "string";
    case "VERTEX_DOMAIN_SPLIT_REQUIRED": {
      if (typeof value.reason !== "string") {
        return false;
      }
      const metrics = value.metrics;
      if (!isPlainRecord(metrics)) {
        return false;
      }
      if (!isNonNegativeInteger(metrics.vertexCount) || !isNonNegativeInteger(metrics.disagreeingVertexCount) || !isNonNegativeInteger(metrics.firstDisagreeingVertexIndex)) {
        return false;
      }
      if (metrics.disagreeingVertexCount > metrics.vertexCount) {
        return false;
      }
      if (metrics.firstDisagreeingVertexIndex >= metrics.vertexCount) {
        return false;
      }
      return true;
    }
    default:
      return false;
  }
}

/** RSP-6G-C (DI-1): shallow shape check of the precision-only topology-stage record (mirrors the stage module's own union; this module imports only its TYPE to keep the protocol light). */
function isPrecisionOnlyTopologyStageShallow(value: unknown): value is GeometryPrecisionOnlyTopologyStage {
  if (!isPlainRecord(value)) {
    return false;
  }
  switch (value.kind) {
    case "NO_TOPOLOGY_REDUCTION":
      return value.simplifierInvoked === false && isPositiveInteger(value.preparedTriangleCount) && isPositiveInteger(value.preparedVertexCount);
    case "NOT_READY_FOR_PRECISION_ONLY":
    case "UNSUPPORTED_PRIMITIVE":
    case "RESOURCE_LIMIT":
    case "PRESERVATION_INPUT_UNAVAILABLE":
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
    if (value.preservationEvaluation !== undefined && !isPreservationEvaluationOutcomeShallow(value.preservationEvaluation)) {
      return false;
    }
    if (value.geometryPrecisionOutcome !== undefined && !isGeometryPrecisionWorkerOutcomeShallow(value.geometryPrecisionOutcome)) {
      return false;
    }
    if (value.geometryAttributeOutcome !== undefined && !isGeometryAttributeWorkerOutcomeShallow(value.geometryAttributeOutcome)) {
      return false;
    }
    if (value.assetSafeCleanupEvidence !== undefined && !isAssetSafeCleanupEvidence(value.assetSafeCleanupEvidence)) {
      return false;
    }
    return value.tangentRepairOutcome === undefined || isTangentRepairOutcomeShallow(value.tangentRepairOutcome);
  }
  if (value.outcome === "PRECISION_ONLY_OUTCOME") {
    // RSP-6G-C (DI-1): the precision-only result -- its own topology-stage
    // record plus the same downstream stage outcomes a CANDIDATE_OUTCOME
    // carries. Deliberately has NO `candidateOutcome` (there is no
    // simplification outcome): a result carrying one is malformed.
    if (
      !(
        isPreparationResultWire(value.preparation) &&
        typeof value.mutationApplied === "boolean" &&
        Array.isArray(value.appliedRepairKinds) &&
        isPlainRecord(value.vertexStreamKnowledge) &&
        isPrecisionOnlyTopologyStageShallow(value.topologyStage) &&
        value.candidateOutcome === undefined
      )
    ) {
      return false;
    }
    if (value.preservationEvaluation !== undefined && !isPreservationEvaluationOutcomeShallow(value.preservationEvaluation)) {
      return false;
    }
    if (value.geometryPrecisionOutcome !== undefined && !isGeometryPrecisionWorkerOutcomeShallow(value.geometryPrecisionOutcome)) {
      return false;
    }
    if (value.geometryAttributeOutcome !== undefined && !isGeometryAttributeWorkerOutcomeShallow(value.geometryAttributeOutcome)) {
      return false;
    }
    if (value.assetSafeCleanupEvidence !== undefined && !isAssetSafeCleanupEvidence(value.assetSafeCleanupEvidence)) {
      return false;
    }
    return value.tangentRepairOutcome === undefined || isTangentRepairOutcomeShallow(value.tangentRepairOutcome);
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
  if (value.outcome === "ASSET_SAFE_CLEANUP_FAILED") {
    return isAssetSafeCleanupFailureCode(value.failureCode) && typeof value.reason === "string";
  }
  if (value.outcome === "PREPARED_BASIS_MISMATCH") {
    return (
      value.reasonCode === "PREPARED_BASIS_MISMATCH" &&
      value.field === "PREPARED_TRIANGLE_COUNT" &&
      isPositiveInteger(value.expectedPreparedTriangleCount) &&
      (value.actualPreparedTriangleCount === undefined || isNonNegativeInteger(value.actualPreparedTriangleCount)) &&
      // A mismatch that is not a mismatch is malformed, not a verdict.
      value.actualPreparedTriangleCount !== value.expectedPreparedTriangleCount
    );
  }
  return false;
}

/** CORR1 items 2/7: exported so `geometry-candidate-job.ts` can perform its own host-side fail-closed identity/logicalOutputIdentity cross-check between a returned GENERATED candidate and the original input payload, without duplicating this equality logic. */
export { identitiesMatch as geometryAnalysisIdentitiesMatch };
