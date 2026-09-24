/**
 * RSP-6B CORR1 blocker 1 (2026-09-24): shared, side-effect-free wire
 * contract between `geometry-preparation-worker.ts` (the actual
 * worker-thread entry point -- calls `runProcessingWorker()` at module
 * load, so it can never be imported as an ordinary value module by host
 * code) and `geometry-preparation-job.ts` (host-side code that starts the
 * job and must validate its result). Mirrors
 * `preview-subset-prune-worker-protocol.ts`'s and
 * `gltf-transform-worker-protocol.ts`'s own split and payload shape
 * exactly: a `.glb`/`.gltf` discriminated payload carrying already-
 * admitted bytes/JSON plus an already-resolved, already-governed
 * external-resource map -- the worker never receives raw filesystem
 * access or a network capability.
 *
 * WHY THIS FILE EXISTS (independent review's blocker 1): the prior
 * RSP-6B milestone proved `prepareGeometryForPrimitive`
 * (`geometry-preparation-adapter.ts`) only via a direct NodeIO + adapter
 * test running on the CALLER's own thread -- never through this
 * package's actual bounded worker/job dispatch every other intake
 * execution path (`gltf-transform-job.ts`, `validator-job.ts`,
 * `large-source-job.ts`, `preview-subset-prune-job.ts`) already uses.
 * This module, `geometry-preparation-worker.ts`, and
 * `geometry-preparation-job.ts` are the real production seam: a 5th
 * job/worker/protocol trio following the exact same established shape,
 * reusing `@retrostage-prep/processing-jobs`'s existing bounded
 * `ProcessingJobRunner`/`runProcessingWorker`/`createTrustedWorkerEntrypoints`
 * infrastructure unmodified -- never a third runner, never Piscina.
 *
 * MAP-SERIALIZATION CORRECTION (the specific design conflict this file
 * resolves): `@retrostage-prep/geometry`'s `VertexRemapPlan.newIndexOfOriginal`
 * is a real `ReadonlyMap<number, number>` -- this repo's own established
 * convention (`gltf-transform-job.test.ts`'s `assertNoThirdPartyRuntimeObjects`
 * helper, which asserts no `Map`/`Set` instance ever crosses a
 * worker_threads job-result boundary, even though Node's structured-clone
 * algorithm technically supports one) forbids returning
 * `GeometryPreparationResult` verbatim as this job's wire result.
 * {@link GeometryPreparationVertexRemapPlanWire} is the WIRE-shape fix:
 * `newIndexOfOriginal` becomes a plain array of `[original, newIndex]`
 * entries on the wire only -- `@retrostage-prep/geometry`'s own public
 * `VertexRemapPlan` contract (a real Map) is completely unchanged for
 * every in-process caller (e.g. `geometry-preparation-adapter.ts` itself).
 * `geometry-preparation-job.ts` reconstructs a real
 * `ReadonlyMap<number, number>` from this wire shape entirely on the HOST
 * side, after the boundary has already been crossed as plain data, so a
 * caller of `startGeometryPreparationJob` sees the exact same
 * `GeometryPreparationResult` type as every other in-process caller of
 * `@retrostage-prep/geometry`.
 *
 * NO DERIVED GLB OUTPUT (deliberately out of scope for this job):
 * `geometry-preparation-adapter.ts`'s own doc comment is explicit that it
 * "mutates only the IN-MEMORY, TRANSIENT `Document` a job already holds
 * ... A caller that wants a materialized derived GLB writes the mutated
 * `Document` out through the caller's own trusted boundary (`NodeIO#write`),
 * never through this module." This job is exactly such a caller that does
 * NOT write one out: its wire result is the validated preparation
 * evidence (`GeometryPreparationResultWire` plus `mutationApplied`/
 * `appliedRepairKinds`/`vertexStreamKnowledge`), never new GLB bytes --
 * "partial output remains unadopted" by construction, since no partial
 * output is ever produced or returned in the first place.
 */
import type {
  GeometryAnalysisIdentity,
  GeometryAppliedRepair,
  GeometryNormalizationOutcome,
  GeometryPreparationMetrics,
  GeometryPreparationTranslationEligibilityEvidence,
  GeometryPreparationVersion,
  GeometryRepairAssessment,
  GeometryRepairEvidenceReason,
  GeometryRepairKind,
  VertexStreamKnowledge,
} from "@retrostage-prep/geometry";

/** Identifies which real primitive in the parsed `Document` this job should prepare -- a structural (array-index) locator, resolved by the worker against `document.getRoot().listMeshes()[meshIndex].listPrimitives()[primitiveIndex]`. Never a name/string search: the trusted caller (which already walked the real document during inspection) supplies the exact structural position. */
export interface GeometryPreparationPrimitiveLocator {
  readonly meshIndex: number;
  readonly primitiveIndex: number;
}

export interface GeometryPreparationWorkerPayloadGlb {
  readonly format: "glb";
  /** The complete GLB container bytes, already admitted by `preflight.ts`'s bounded read. */
  readonly glbBytes: Uint8Array;
  /** The already-parsed GLB JSON chunk (same object `preflight.ts` produced). */
  readonly gltfJson: Record<string, unknown>;
  /** Same governed external resources as a .gltf root; omitted only for self-contained GLB callers. */
  readonly resourceMap?: Readonly<Record<string, Uint8Array>>;
  readonly primitiveLocator: GeometryPreparationPrimitiveLocator;
  /** Evidence-only identity the caller already knows for this exact primitive (RSP-6A/RSP-6B identity reuse discipline -- see `GeometryAnalysisIdentity`'s own doc comment). Never derived or guessed by this worker. */
  readonly identity: GeometryAnalysisIdentity;
  /** Explicit, caller-supplied execution-safety budget for the bounded deep geometry scan `prepareGeometryForPrimitive` performs -- this worker never invents a default of its own, exactly mirroring `GeometryAnalysisBudgetWire`'s own discipline (`gltf-transform-worker-protocol.ts`). */
  readonly maxTriangleCountForDeepAnalysis: number;
  readonly applyAutoSafeRepairs: boolean;
  /**
   * RSP-6B CORR2 (2026-09-24): the accepted RSP-6A `GeometryTranslationEligibility`
   * for this exact primitive, bound to `identity` above -- supplied ONLY by
   * trusted orchestration that already ran RSP-6A analysis for this same
   * primitive (e.g. the caller's own `GeometrySemanticReport.eligibility`,
   * `gltf-transform-worker.ts`'s existing `buildPrimitiveGeometrySemantics`).
   * This worker NEVER invents or recomputes eligibility itself -- it only
   * carries this field through to `prepareGeometryForPrimitive` unmodified.
   * Omitted (or identity-mismatched) means `readyForDownstreamSimplification`
   * cannot be established (fails closed) -- see
   * `GeometryPreparationInput.translationEligibility`'s own doc comment.
   */
  readonly translationEligibility?: GeometryPreparationTranslationEligibilityEvidence;
}

export interface GeometryPreparationWorkerPayloadGltf {
  readonly format: "gltf";
  /** The already-parsed root `.gltf` JSON object (same object `preflight.ts` produced). */
  readonly gltfJson: Record<string, unknown>;
  /** Governed external-resource map: declared URI -> already-resolved, already-bounded bytes. */
  readonly resourceMap: Readonly<Record<string, Uint8Array>>;
  readonly primitiveLocator: GeometryPreparationPrimitiveLocator;
  readonly identity: GeometryAnalysisIdentity;
  readonly maxTriangleCountForDeepAnalysis: number;
  readonly applyAutoSafeRepairs: boolean;
  readonly translationEligibility?: GeometryPreparationTranslationEligibilityEvidence;
}

export type GeometryPreparationWorkerPayload = GeometryPreparationWorkerPayloadGlb | GeometryPreparationWorkerPayloadGltf;

/** The wire-safe replacement for `VertexRemapPlan` -- see this module's doc comment, "MAP-SERIALIZATION CORRECTION". */
export interface GeometryPreparationVertexRemapPlanWire {
  readonly originalVertexCount: number;
  readonly survivingOriginalVertexIndices: readonly number[];
  /** `VertexRemapPlan.newIndexOfOriginal` (a `ReadonlyMap<number, number>`), re-expressed as a plain array of `[original, newIndex]` entries -- never a `Map` on the wire. */
  readonly newIndexOfOriginalEntries: readonly (readonly [number, number])[];
  readonly remappedTriangleIndices: readonly number[];
}

/** `GeometryPreparationResult`, wire-safe: identical field-for-field except `vertexRemapPlan`, which uses {@link GeometryPreparationVertexRemapPlanWire} instead of the real-Map-carrying `VertexRemapPlan`. Every other field of `GeometryPreparationResult` is already plain JSON-safe data (verified directly against `preparation-types.ts`/`coordinate-conversion.ts`: strings, numbers, booleans, plain tuples/arrays, and plain nested objects only -- no Map/Set/class instance anywhere else in the contract), so this module reuses those types directly rather than duplicating them, exactly mirroring how `gltf-transform-worker-protocol.ts` reuses `GeometrySemanticReport` directly on its own wire result. */
export interface GeometryPreparationResultWire {
  readonly preparationVersion: GeometryPreparationVersion;
  readonly identity: GeometryAnalysisIdentity;
  readonly normalization: GeometryNormalizationOutcome;
  readonly repairAssessments: readonly GeometryRepairAssessment[];
  readonly appliedRepairs: readonly GeometryAppliedRepair[];
  readonly vertexRemapPlan: GeometryPreparationVertexRemapPlanWire | undefined;
  readonly metrics: GeometryPreparationMetrics;
  readonly readyForDownstreamSimplification: boolean;
  readonly reviewRequiredReasons: readonly GeometryRepairEvidenceReason[];
  readonly blockedReasons: readonly GeometryRepairEvidenceReason[];
  /** RSP-6B CORR2 -- see `GeometryPreparationResult.downstreamReadinessBlockedReasons`'s own doc comment; already plain JSON-safe data, reused directly. */
  readonly downstreamReadinessBlockedReasons: readonly GeometryRepairEvidenceReason[];
}

export type GeometryPreparationWorkerResult =
  | {
      readonly outcome: "PREPARED";
      readonly preparation: GeometryPreparationResultWire;
      /** Mirrors `GeometryPreparationAdapterResult`'s own fields (`geometry-preparation-adapter.ts`) -- real evidence of what this worker's own transient, in-memory `Document` mutation actually did, never written back out anywhere (see this module's doc comment, "NO DERIVED GLB OUTPUT"). */
      readonly mutationApplied: boolean;
      readonly appliedRepairKinds: readonly GeometryRepairKind[];
      readonly vertexStreamKnowledge: VertexStreamKnowledge;
    }
  | { readonly outcome: "PRIMITIVE_NOT_FOUND"; readonly reason: string }
  | { readonly outcome: "BLOCKED_MISSING_REQUIRED_EXTENSION"; readonly extensionName: string }
  | { readonly outcome: "READ_FAILED"; readonly reason: string }
  /**
   * RSP-6B CORR3 (2026-09-24): the primitive `primitiveLocator` actually
   * selects in the parsed `Document` does not structurally match the
   * `identity` the same payload claims for it (derived via this same
   * repo's own `createMeshStructuralLocator`/`createPrimitiveStructuralLocator`,
   * never a second identity scheme) -- see `geometry-preparation-worker.ts`'s
   * own doc comment on this check. Deliberately distinct from
   * `PRIMITIVE_NOT_FOUND` (the primitive DOES exist; the claimed identity
   * for it is simply wrong) -- the worker never calls the adapter and
   * never mutates the primitive when this outcome is returned.
   */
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

function isPrimitiveLocator(value: unknown): value is GeometryPreparationPrimitiveLocator {
  return isPlainRecord(value) && isNonNegativeInteger(value.meshIndex) && isNonNegativeInteger(value.primitiveIndex);
}

/** Shallow-but-real reason-array guard, reused for `reviewRequiredReasons`/`blockedReasons`/`downstreamReadinessBlockedReasons`-shaped arrays and for RSP-6A `EligibilityReason[]` (structurally identical: `{code: string, message: string}`). */
function isReasonArray(value: unknown): value is readonly { readonly code: string; readonly message: string }[] {
  return Array.isArray(value) && value.every((r) => isPlainRecord(r) && typeof r.code === "string" && typeof r.message === "string");
}

const GEOMETRY_TRANSLATION_ELIGIBILITY_STATUSES = new Set<unknown>(["ELIGIBLE", "REVIEW_REQUIRED", "BLOCKED"]);

/**
 * RSP-6B CORR2 (2026-09-24): validates a `GeometryPreparationTranslationEligibilityEvidence`
 * wire value -- this worker treats it exactly like every other trusted-
 * payload field: the risk this guard defends against is transport
 * corruption/truncation or a future accidental-shape edit, not an
 * adversarial source (the eligibility value itself was computed by this
 * repo's own already-reviewed `aggregateEligibility()`, by trusted host
 * code, never by this worker). A malformed value here is treated as NOT
 * supplied by the whole-payload guard below -- fails closed, never
 * partially trusted.
 */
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

export function isGeometryPreparationWorkerPayload(value: unknown): value is GeometryPreparationWorkerPayload {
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
  if (typeof value.maxTriangleCountForDeepAnalysis !== "number" || !Number.isFinite(value.maxTriangleCountForDeepAnalysis) || value.maxTriangleCountForDeepAnalysis <= 0) {
    return false;
  }
  if (typeof value.applyAutoSafeRepairs !== "boolean") {
    return false;
  }
  if (value.translationEligibility !== undefined && !isGeometryPreparationTranslationEligibilityEvidence(value.translationEligibility)) {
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

/** Shallow-but-real, mirroring `gltf-transform-job.ts`'s `isPrimitiveGeometrySemanticsEntryArray` discipline: this worker computes `preparation` directly, inside this same bounded worker_threads execution, using this package's own trusted, already-reviewed `prepareGeometryForPrimitive` -- so the risk this guard defends against is "the worker_threads message channel corrupted/truncated the value" or "a future edit accidentally returned the wrong shape," not "an adversarial source produced a malformed report." A full recursive re-validation of every nested `GeometryRepairAssessment`/`GeometryNormalizationOutcome` union field would duplicate `@retrostage-prep/geometry`'s own already-typed contract for no additional real safety margin. */
function isVertexRemapPlanWire(value: unknown): value is GeometryPreparationVertexRemapPlanWire {
  if (!isPlainRecord(value)) {
    return false;
  }
  if (!isNonNegativeInteger(value.originalVertexCount)) {
    return false;
  }
  if (!Array.isArray(value.survivingOriginalVertexIndices) || !value.survivingOriginalVertexIndices.every((v) => isNonNegativeInteger(v))) {
    return false;
  }
  if (
    !Array.isArray(value.newIndexOfOriginalEntries) ||
    !value.newIndexOfOriginalEntries.every(
      (entry) => Array.isArray(entry) && entry.length === 2 && isNonNegativeInteger(entry[0]) && isNonNegativeInteger(entry[1]),
    )
  ) {
    return false;
  }
  if (!Array.isArray(value.remappedTriangleIndices) || !value.remappedTriangleIndices.every((v) => isNonNegativeInteger(v))) {
    return false;
  }
  return true;
}

/**
 * CORR1 (RSP-6C, 2026-09-24): exported for surgical reuse by
 * `geometry-candidate-worker-protocol.ts`'s own
 * `isGeometryCandidateWorkerResult` -- that module previously carried a
 * weaker, shallow duplicate of this exact guard
 * (`isPreparationResultWireShallow`); this is the real, full RSP-6B wire-
 * result validator, reused as-is, never redesigned for RSP-6C.
 */
export function isPreparationResultWire(value: unknown): value is GeometryPreparationResultWire {
  if (!isPlainRecord(value)) {
    return false;
  }
  if (typeof value.preparationVersion !== "string") {
    return false;
  }
  if (!isGeometryAnalysisIdentity(value.identity)) {
    return false;
  }
  if (!isPlainRecord(value.normalization) || typeof value.normalization.kind !== "string") {
    return false;
  }
  if (!Array.isArray(value.repairAssessments) || !Array.isArray(value.appliedRepairs)) {
    return false;
  }
  if (value.vertexRemapPlan !== undefined && !isVertexRemapPlanWire(value.vertexRemapPlan)) {
    return false;
  }
  if (!isPlainRecord(value.metrics)) {
    return false;
  }
  if (typeof value.readyForDownstreamSimplification !== "boolean") {
    return false;
  }
  if (!isReasonArray(value.reviewRequiredReasons) || !isReasonArray(value.blockedReasons)) {
    return false;
  }
  if (!isReasonArray(value.downstreamReadinessBlockedReasons)) {
    return false;
  }
  return true;
}

export function isGeometryPreparationWorkerResult(value: unknown): value is GeometryPreparationWorkerResult {
  if (!isPlainRecord(value)) {
    return false;
  }
  if (value.outcome === "PREPARED") {
    return (
      isPreparationResultWire(value.preparation) &&
      typeof value.mutationApplied === "boolean" &&
      Array.isArray(value.appliedRepairKinds) &&
      isPlainRecord(value.vertexStreamKnowledge)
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
