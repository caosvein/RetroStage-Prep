/**
 * RSP-6C §27: host-side adapter that runs the real RSP-6B -> RSP-6C
 * static-geometry-candidate pipeline through
 * `@retrostage-prep/processing-jobs`'s bounded worker isolation
 * (`geometry-candidate-worker.ts` is the actual worker-thread module,
 * selected only by trusted-entrypoint name -- never a raw URL) and
 * reconstructs a fully-typed `GeometryPreparationResult` (real `Map`
 * included) from the worker's wire-safe result before ever handing
 * anything back to this module's caller. Mirrors
 * `geometry-preparation-job.ts`'s own shape and discipline exactly.
 *
 * This is a dedicated, small, 6th job/worker/protocol trio -- following
 * the exact shape already established five times in this package -- not
 * an extension of the existing RSP-6B trio, and not a third execution
 * runner (reuses `ProcessingJobRunner`/`runProcessingWorker`/
 * `createTrustedWorkerEntrypoints` completely unmodified).
 *
 * A worker thread is treated as an untrusted peer, exactly as this
 * package's other job adapters document: this module re-validates every
 * plain-data value the worker returns with the real
 * `isGeometryCandidateWorkerResult` guard before trusting any of it.
 *
 * CORR1 (2026-09-24) items 2/7 -- HOST-SIDE FAIL-CLOSED IDENTITY CHECK
 * (RSP-6C §26 "keep CORR3 hardening", extended): even after
 * `isGeometryCandidateWorkerResult` confirms the WIRE SHAPE is well-
 * formed, this module additionally verifies, for a `GENERATED` outcome,
 * that the returned candidate's own `identity` AND `logicalOutputIdentity`
 * genuinely match `input.payload`'s -- never merely trusting that a
 * structurally valid worker result is also the CORRECT one for the
 * request that was actually sent. A mismatch fails closed as
 * `IDENTITY_MISMATCH`, the same outcome kind the worker's own §26 check
 * already uses, never silently adopted.
 *
 * RSP-6C §32 (never auto-adopt): a `GENERATED` outcome from this job is
 * DERIVED CANDIDATE EVIDENCE only. This module performs no
 * `PreparedOutputManifest` adoption, no canonical-project-state
 * modification, and no file write of any kind merely because a job
 * succeeded -- it returns evidence, and stops.
 */
import {
  createTrustedWorkerEntrypoints,
  type ProcessingJobFailureInfo,
  type ProcessingJobId,
  type ProcessingJobProgressEvent,
  type ProcessingJobRunner,
  type TrustedWorkerEntrypoints,
} from "@retrostage-prep/processing-jobs";
import { computeLogicalOutputIdentity, computeToolchainIdentity, resolveCapability, type CapabilityManifest, type ToolchainManifest } from "@retrostage-prep/processing-ir";
import { createContentSelectionIdentity, createSourceGraphHash, type RecipeHash, type ToolchainIdentity } from "@retrostage-prep/contracts";
import type {
  GeometryCandidatePreservationEvaluationOutcome,
  GeometryPreparationResult,
  GeometryRepairKind,
  StaticGeometryCandidateOutcome,
  TangentRepairOutcome,
  VertexStreamKnowledge,
} from "@retrostage-prep/geometry";

import {
  geometryAnalysisIdentitiesMatch,
  isGeometryCandidateWorkerResult,
  type GeometryCandidateWorkerPayload,
  type GeometryPrecisionWorkerOutcome,
} from "./geometry-candidate-worker-protocol.ts";
import type { GeometryPreparationResultWire } from "./geometry-preparation-worker-protocol.ts";

/** Registered entrypoint name for the geometry-candidate worker module. Never a raw URL -- see `@retrostage-prep/processing-jobs`'s trusted-worker-entrypoints.ts. */
export const GEOMETRY_CANDIDATE_WORKER_ENTRYPOINT = "geometry-candidate" as const;

/** Implementation-owned default, mirroring `DEFAULT_GEOMETRY_PREPARATION_JOB_TIMEOUT_MS`'s own precedent: this job prepares AND simplifies exactly one primitive (never a whole document). Kept generous relative to the pure preparation job's own 30s default because this job also runs a real WASM simplifier call (RSP-6C's own smoke-test observations put a single baseline `simplify()` call at low-hundreds-of-milliseconds even for a few-hundred-triangle mesh, but this default leaves ample headroom rather than tuning tightly against that one observation). */
export const DEFAULT_GEOMETRY_CANDIDATE_JOB_TIMEOUT_MS = 60_000;

export interface StartGeometryCandidateJobInput {
  /** An already-constructed `ProcessingJobRunner` carrying (at least) the `"geometry-candidate"` trusted entrypoint -- see {@link createGeometryCandidateOnlyTrustedWorkerEntrypoints}, or add this entrypoint to a shared runner via `createIntakeTrustedWorkerEntrypoints()` (validator-job.ts). */
  readonly runner: ProcessingJobRunner;
  readonly payload: GeometryCandidateWorkerPayload;
  readonly timeoutMs?: number;
  readonly onProgress?: (progress: ProcessingJobProgressEvent) => void;
  /**
   * RSP-6F-D three-blocker correction (Blocker 3), extended by the
   * ID-BIND identity-binding continuation: the SAME `ToolchainManifest`
   * the caller admitted when it computed the
   * `ToolchainIdentity`/`logicalOutputIdentity` values it put on
   * `payload` (`computeToolchainIdentity(manifest)` -- see
   * `@retrostage-prep/processing-ir`'s `toolchain-identity.ts`). A
   * worker thread never receives this -- `CapabilityManifest` is a
   * `ReadonlyMap`, not structured-clone-safe wire data, and the worker
   * only ever sees the already-folded opaque `logicalOutputIdentity`
   * hash -- so this host-side job layer, which runs in the SAME process
   * as the caller that built the manifest, is where
   * `findUnverifiedTangentRegenerationCapability` (below) verifies a
   * `REGENERATED` tangent result was genuinely produced under an
   * ADMITTED `TANGENT_REGENERATION` capability at the exact
   * `implementationVersion`/`determinismClass` the result itself
   * claims, using `toolchainManifest.capabilities` (never a second,
   * independently-supplied `CapabilityManifest` -- mirrors
   * `geometry-candidate-ladder-recipe.ts`'s CORR3 "no second capabilities
   * source of truth" discipline). Optional: omitting it fails closed
   * exactly like an admitted manifest that does not contain the
   * capability (see that function's own doc comment) -- never silently
   * skips the check.
   *
   * `toolchainIdentity` below is REQUIRED alongside it (once a
   * `REGENERATED` result exists to verify) for the SEPARATE, ID-BIND
   * reason `findToolchainManifestIdentityMismatch` documents: a
   * structurally-correct `toolchainManifest` proves nothing about
   * whether it is the SAME material whose `ToolchainIdentity` is
   * actually embedded in this candidate's own `logicalOutputIdentity`
   * unless the caller also supplies the exact `toolchainIdentity` value
   * it used to compute that `logicalOutputIdentity`, for a direct
   * `computeToolchainIdentity(toolchainManifest) === toolchainIdentity`
   * equality check -- the same binding-proof pattern
   * `CandidateLadderTierIntent.toolchainIdentity` and
   * `geometry-candidate-ladder-recipe.ts`'s `TOOLCHAIN_IDENTITY_MISMATCH`
   * check already establish elsewhere in this codebase.
   */
  readonly toolchainManifest?: ToolchainManifest;
  /**
   * See `toolchainManifest` above -- the SAME value the caller passed
   * into `computeLogicalOutputIdentity` to build `payload.logicalOutputIdentity`
   * (mirrors `CandidateLadderTierIntent.toolchainIdentity`'s own
   * reuse/passthrough discipline: never recomputed here, only
   * cross-checked against `toolchainManifest`).
   */
  readonly toolchainIdentity?: ToolchainIdentity;
  /**
   * RSP-6F-D identity-binding continuation, second pass (ID-BIND4-7): the
   * SAME `RecipeHash` the caller passed into `computeLogicalOutputIdentity`
   * to build `payload.logicalOutputIdentity` (or
   * `payload.geometryPrecisionLogicalOutputIdentity`, when Geometry
   * Precision was requested -- mirrors `findGeneratedTangentRepairIdentityMismatch`'s
   * own `expectedLogicalOutputIdentity` selection exactly). Closes the
   * remaining identity gap the first identity-binding pass (ID-BIND1-3)
   * left open: proving `computeToolchainIdentity(toolchainManifest) ===
   * toolchainIdentity` proves the MANIFEST is bound to an internally
   * self-consistent `toolchainIdentity` -- it does NOT prove that
   * SPECIFIC `toolchainIdentity` is the one actually folded into this
   * candidate's own `logicalOutputIdentity`. Supplying `recipeHash`
   * alongside `toolchainIdentity` lets `findLogicalOutputIdentityBindingMismatch`
   * (below) re-derive the FULL `computeLogicalOutputIdentity` (using
   * `payload.identity.sourceGraphHash`/`contentSelectionIdentityValue` --
   * already-trusted evidence the payload carries, reused rather than
   * duplicated as new caller-controlled fields) and prove it equals the
   * candidate's actual `logicalOutputIdentity`, closing the "correct
   * manifest, correctly-bound toolchainIdentity, but the OUTPUT was
   * actually computed against a DIFFERENT toolchainIdentity" gap.
   * Optional: omitting it (or `payload.identity.contentSelectionIdentityValue`
   * being absent) skips this stronger check, falling back to the
   * ToolchainIdentity-only binding proof above -- the narrowest trusted
   * identity evidence available for a standalone dispatch, consistent
   * with existing architecture (never a fabricated/invented value).
   */
  readonly recipeHash?: RecipeHash;
}

export type GeometryCandidateJobOutcome =
  | {
      readonly state: "CANDIDATE_OUTCOME";
      readonly preparationResult: GeometryPreparationResult;
      readonly mutationApplied: boolean;
      readonly appliedRepairKinds: readonly GeometryRepairKind[];
      readonly vertexStreamKnowledge: VertexStreamKnowledge;
      /** Reused directly from `@retrostage-prep/geometry` -- see `geometry-candidate-worker-protocol.ts`'s own doc comment on why this crosses the wire unchanged. */
      readonly candidateOutcome: StaticGeometryCandidateOutcome;
      /** RSP-6E §40/CORR1 Blocker B: present iff preservation evaluation was requested AND `candidateOutcome.kind === "GENERATED"` -- see `geometry-candidate-worker-protocol.ts`'s own doc comment on `GeometryCandidateWorkerResult`'s equivalent field. */
      readonly preservationEvaluation?: GeometryCandidatePreservationEvaluationOutcome;
      /** RSP-6F-B §42/§44-50: present iff Geometry Precision was requested AND the RSP-6C stage reached a real, concluded topology outcome (`GENERATED` or `NO_REDUCTION`) -- see `geometry-candidate-worker-protocol.ts`'s own doc comment on `GeometryCandidateWorkerResult.geometryPrecisionOutcome`. */
      readonly geometryPrecisionOutcome?: GeometryPrecisionWorkerOutcome;
      /** RSP-6F-D: present iff tangent repair was requested (`payload.tangentRegeneration`) AND the simplifier stage actually ran -- see `geometry-candidate-worker-protocol.ts`'s own doc comment on `GeometryCandidateWorkerResult.tangentRepairOutcome`. */
      readonly tangentRepairOutcome?: TangentRepairOutcome;
    }
  | { readonly state: "PRIMITIVE_NOT_FOUND"; readonly reason: string }
  | { readonly state: "BLOCKED_MISSING_REQUIRED_EXTENSION"; readonly extensionName: string }
  | { readonly state: "READ_FAILED"; readonly reason: string }
  | { readonly state: "IDENTITY_MISMATCH"; readonly reason: string }
  | { readonly state: "MALFORMED_WORKER_RESULT" }
  | { readonly state: "FAILED"; readonly failure: ProcessingJobFailureInfo }
  | { readonly state: "CANCELLED" }
  | { readonly state: "TIMED_OUT"; readonly timeoutMs: number };

export interface GeometryCandidateJobHandle {
  readonly jobId: ProcessingJobId;
  readonly outcome: Promise<GeometryCandidateJobOutcome>;
  cancel(): void;
}

/** Host-side inverse of `geometry-candidate-worker.ts`'s (duplicated) `toVertexRemapPlanWire` -- identical to `geometry-preparation-job.ts`'s own `fromVertexRemapPlanWire`, deliberately duplicated rather than imported (that module's own exports are its own; this file keeps its trio self-contained, mirroring the worker-side duplication discipline). */
function fromVertexRemapPlanWire(wire: GeometryPreparationResultWire["vertexRemapPlan"]): GeometryPreparationResult["vertexRemapPlan"] {
  if (wire === undefined) {
    return undefined;
  }
  return {
    originalVertexCount: wire.originalVertexCount,
    survivingOriginalVertexIndices: wire.survivingOriginalVertexIndices,
    newIndexOfOriginal: new Map(wire.newIndexOfOriginalEntries),
    remappedTriangleIndices: wire.remappedTriangleIndices,
  };
}

function fromPreparationResultWire(wire: GeometryPreparationResultWire): GeometryPreparationResult {
  return {
    ...wire,
    vertexRemapPlan: fromVertexRemapPlanWire(wire.vertexRemapPlan),
  };
}

/**
 * CORR1 items 2/7: for a `GENERATED` candidate outcome, verifies the
 * returned candidate's own `identity` and `logicalOutputIdentity`
 * genuinely match what `payload` claimed -- see this module's own doc
 * comment. Returns `undefined` when they match (or when the outcome is
 * not `GENERATED`, which carries no candidate to check), else a
 * human-readable mismatch reason. Exported for direct unit-level proof
 * (mirroring this file's own test suite's "exercised directly" precedent
 * for `isGeometryCandidateWorkerResult`) -- the real worker only ever
 * echoes `payload.identity`/`payload.logicalOutputIdentity` through
 * unchanged (pure passthrough, RSP-6C CORR1), so a genuine mismatch can
 * never occur via the real end-to-end path; this guard is defense-in-
 * depth (mirrors RSP-6C §26's own worker-level identity-binding check,
 * which is tested the same direct way).
 */
export function findGeneratedCandidateIdentityMismatch(
  candidateOutcome: StaticGeometryCandidateOutcome,
  payload: GeometryCandidateWorkerPayload,
): string | undefined {
  if (candidateOutcome.kind !== "GENERATED") {
    return undefined;
  }
  const { candidate } = candidateOutcome;
  if (!geometryAnalysisIdentitiesMatch(candidate.identity, payload.identity)) {
    return (
      "host-side CORR1 fail-closed check: the returned GENERATED candidate's own identity does not match " +
      `the input payload's identity (candidate: ${JSON.stringify(candidate.identity)}, payload: ${JSON.stringify(payload.identity)}).`
    );
  }
  if (candidate.logicalOutputIdentity !== payload.logicalOutputIdentity) {
    return (
      "host-side CORR1 fail-closed check: the returned GENERATED candidate's own logicalOutputIdentity does not match " +
      `the input payload's logicalOutputIdentity (candidate: ${JSON.stringify(candidate.logicalOutputIdentity)}, payload: ${JSON.stringify(payload.logicalOutputIdentity)}).`
    );
  }
  return undefined;
}

/**
 * RSP-6E §40/CORR1 Blocker B: the same host-side fail-closed identity
 * cross-check as {@link findGeneratedCandidateIdentityMismatch}, extended
 * to the preservation-evaluation result -- verifies an `EVALUATED`
 * outcome's own `identity`/`logicalOutputIdentity` genuinely match
 * `payload`'s, never merely trusting a structurally well-formed worker
 * result. Returns `undefined` when they match (or when `preservationEvaluation`
 * is `undefined`/not `EVALUATED`, which carries no identity to check).
 * Exactly like the candidate-level check, a genuine mismatch can never
 * occur via the real end-to-end path (the worker only ever echoes
 * `payload.identity`/`payload.logicalOutputIdentity` through unchanged --
 * `geometry-candidate-preservation-adapter.ts`'s own
 * `evaluateGeneratedCandidatePreservation` never derives its own); this
 * guard is defense-in-depth, mirroring the candidate-level check's own
 * rationale.
 */
export function findGeneratedCandidatePreservationEvaluationIdentityMismatch(
  preservationEvaluation: GeometryCandidatePreservationEvaluationOutcome | undefined,
  payload: GeometryCandidateWorkerPayload,
): string | undefined {
  if (preservationEvaluation === undefined || preservationEvaluation.kind !== "EVALUATED") {
    return undefined;
  }
  const { evaluation } = preservationEvaluation;
  if (!geometryAnalysisIdentitiesMatch(evaluation.identity, payload.identity)) {
    return (
      "host-side CORR1 fail-closed check: the returned EVALUATED preservation evaluation's own identity does not match " +
      `the input payload's identity (evaluation: ${JSON.stringify(evaluation.identity)}, payload: ${JSON.stringify(payload.identity)}).`
    );
  }
  // CORR3 Blocker 1: preservation evaluation always evaluates the FINAL
  // requested candidate -- payload.geometryPrecisionLogicalOutputIdentity
  // (the Stage-40 candidate's own distinct final identity) when Geometry
  // Precision was requested for this payload, payload.logicalOutputIdentity
  // (RSP-6C's own topology candidate identity) otherwise, exactly as
  // before CORR3. The worker itself now threads the matching identity
  // through (see geometry-candidate-worker.ts's own
  // finalLogicalOutputIdentity) -- this host-side check must expect the
  // SAME value, never unconditionally payload.logicalOutputIdentity.
  const expectedLogicalOutputIdentity = payload.geometryPrecision !== undefined ? payload.geometryPrecisionLogicalOutputIdentity : payload.logicalOutputIdentity;
  if (evaluation.logicalOutputIdentity !== expectedLogicalOutputIdentity) {
    return (
      "host-side CORR1/CORR3 fail-closed check: the returned EVALUATED preservation evaluation's own logicalOutputIdentity does not match " +
      `the expected final logicalOutputIdentity (evaluation: ${JSON.stringify(evaluation.logicalOutputIdentity)}, expected: ${JSON.stringify(expectedLogicalOutputIdentity)}).`
    );
  }
  return undefined;
}

/**
 * RSP-6F-B §42/§44-50: the same host-side fail-closed identity
 * cross-check as {@link findGeneratedCandidateIdentityMismatch}, extended
 * to a `GENERATED` Stage-40 Geometry Precision outcome -- verifies its
 * own `identity`/`logicalOutputIdentity` genuinely match `payload`'s,
 * never merely trusting a structurally well-formed worker result.
 * Returns `undefined` when they match (or when `geometryPrecisionOutcome`
 * is `undefined`/not `GENERATED`, which carries no identity to check).
 * Exactly like the candidate-level check, a genuine mismatch can never
 * occur via the real end-to-end path (the worker only ever echoes
 * `payload.identity`/`payload.logicalOutputIdentity` through unchanged --
 * `createGeometryPrecisionCandidate` never derives its own); this guard
 * is defense-in-depth, mirroring the candidate-level check's own
 * rationale.
 */
export function findGeneratedGeometryPrecisionOutcomeIdentityMismatch(
  geometryPrecisionOutcome: GeometryPrecisionWorkerOutcome | undefined,
  payload: GeometryCandidateWorkerPayload,
): string | undefined {
  if (geometryPrecisionOutcome === undefined || geometryPrecisionOutcome.kind !== "GENERATED") {
    return undefined;
  }
  const { candidate } = geometryPrecisionOutcome;
  if (!geometryAnalysisIdentitiesMatch(candidate.identity, payload.identity)) {
    return (
      "host-side CORR1 fail-closed check: the returned GENERATED Geometry Precision candidate's own identity does not match " +
      `the input payload's identity (candidate: ${JSON.stringify(candidate.identity)}, payload: ${JSON.stringify(payload.identity)}).`
    );
  }
  // CORR3 Blocker 1: a GENERATED Geometry Precision candidate now carries
  // its own distinct final identity (payload.geometryPrecisionLogicalOutputIdentity),
  // never payload.logicalOutputIdentity (which names the Stage-30
  // topology intermediate once Stage 40 materially exists) -- the worker
  // itself now threads that distinct identity through (see
  // geometry-candidate-worker.ts's own geometryPrecisionLogicalOutputIdentity).
  if (candidate.logicalOutputIdentity !== payload.geometryPrecisionLogicalOutputIdentity) {
    return (
      "host-side CORR1/CORR3 fail-closed check: the returned GENERATED Geometry Precision candidate's own logicalOutputIdentity does not match " +
      `the input payload's geometryPrecisionLogicalOutputIdentity (candidate: ${JSON.stringify(candidate.logicalOutputIdentity)}, payload: ${JSON.stringify(payload.geometryPrecisionLogicalOutputIdentity)}).`
    );
  }
  return undefined;
}

/**
 * RSP-6F-D: the same host-side fail-closed identity cross-check as
 * {@link findGeneratedCandidateIdentityMismatch}, extended to a
 * `REGENERATED` tangent repair outcome -- verifies its own
 * `identity`/`logicalOutputIdentity` genuinely match `payload`'s,
 * never merely trusting a structurally well-formed worker result.
 * Returns `undefined` when they match (or when `tangentRepairOutcome`
 * is `undefined`/not `REGENERATED`, which carries no identity to
 * check). A genuine mismatch can never occur via the real end-to-end
 * path (the worker only ever threads `payload.identity` and the
 * already-computed `finalLogicalOutputIdentity` through unchanged --
 * `repairTangentsForCandidate` never derives its own, it only echoes
 * `request.logicalOutputIdentity`); this guard is defense-in-depth,
 * mirroring every other identity check in this module.
 *
 * The expected identity mirrors `finalLogicalOutputIdentity`'s own
 * worker-side derivation exactly (see
 * `findGeneratedCandidatePreservationEvaluationIdentityMismatch`'s own
 * `expectedLogicalOutputIdentity` for the identical rule, restated
 * here): `payload.geometryPrecisionLogicalOutputIdentity` when
 * Geometry Precision was requested for this payload,
 * `payload.logicalOutputIdentity` otherwise -- tangent repair always
 * uses the SAME final identity preservation evaluation uses, never a
 * third, parallel one (governing task Section 15/16, "No parallel
 * identity system").
 */
export function findGeneratedTangentRepairIdentityMismatch(
  tangentRepairOutcome: TangentRepairOutcome | undefined,
  payload: GeometryCandidateWorkerPayload,
): string | undefined {
  if (tangentRepairOutcome === undefined || tangentRepairOutcome.kind !== "REGENERATED") {
    return undefined;
  }
  const { candidate } = tangentRepairOutcome;
  if (!geometryAnalysisIdentitiesMatch(candidate.identity, payload.identity)) {
    return (
      "host-side RSP-6F-D fail-closed check: the returned REGENERATED tangent candidate's own identity does not match " +
      `the input payload's identity (candidate: ${JSON.stringify(candidate.identity)}, payload: ${JSON.stringify(payload.identity)}).`
    );
  }
  const expectedLogicalOutputIdentity = payload.geometryPrecision !== undefined ? payload.geometryPrecisionLogicalOutputIdentity : payload.logicalOutputIdentity;
  if (candidate.logicalOutputIdentity !== expectedLogicalOutputIdentity) {
    return (
      "host-side RSP-6F-D fail-closed check: the returned REGENERATED tangent candidate's own logicalOutputIdentity does not match " +
      `the expected final logicalOutputIdentity (candidate: ${JSON.stringify(candidate.logicalOutputIdentity)}, expected: ${JSON.stringify(expectedLogicalOutputIdentity)}).`
    );
  }
  return undefined;
}

/**
 * RSP-6F-D three-blocker correction (Blocker 3): a `REGENERATED` tangent
 * repair outcome MUST be backed by real, ADMITTED capability evidence --
 * never merely "meshoptimizer/tangents executed and returned a
 * structurally well-formed candidate". Traced from the real identity
 * authority chain (governing task, restated): a caller resolves its own
 * recipe, builds a `ToolchainManifest`/`CapabilityManifest`, computes
 * `ToolchainIdentity` from it (`computeToolchainIdentity`), and folds
 * that into every `LogicalOutputIdentity` it hands the worker
 * (`computeLogicalOutputIdentity`) -- the worker itself only ever
 * receives that already-folded opaque hash (never the manifest, which
 * is a `ReadonlyMap`, not wire-safe) and echoes it back unchanged on a
 * `REGENERATED` candidate (`repairTangentsForCandidate` never derives
 * its own `logicalOutputIdentity`, only `request.logicalOutputIdentity`
 * -- see `tangent-regeneration.ts`). So the ONLY place capability
 * ADMISSION can honestly be re-verified against the result is here, in
 * this host-side job layer, which runs in the same process as the
 * caller and can be handed the same `CapabilityManifest` the caller
 * already built (`input.capabilities` -- see `StartGeometryCandidateJobInput`'s
 * own doc comment). No parallel identity system is introduced (no
 * `TangentHash`/`MikkHash`/`TangentImplementationHash`): this reuses the
 * existing, generic `resolveCapability`/`CapabilityManifest` machinery
 * `@retrostage-prep/processing-ir` already exports for every other
 * capability, exactly the same way `resolveOperationCapability` already
 * uses it in `asset-translation-plan.ts`.
 *
 * Returns `undefined` when there is nothing to verify (`tangentRepairOutcome`
 * is `undefined` or not `REGENERATED` -- no candidate identity is being
 * claimed). For a genuine `REGENERATED` outcome, returns a violation
 * reason -- fail closed -- for each of the three distinct ways the
 * caller's own admitted evidence can fail to justify it: (1) no
 * `capabilities` manifest was supplied to verify against at all (never
 * silently trusted merely because a manifest wasn't provided -- this is
 * the omitted-optional-parameter case, and omission means "config
 * unavailable", never "skip the check"); (2) the manifest was supplied
 * but does not admit `TANGENT_REGENERATION_CAPABILITY` at all; (3) the
 * manifest admits it, but at a DIFFERENT `implementationVersion` or
 * `determinismClass` than the one the returned candidate's own
 * `generator` evidence actually reports -- proving the caller's
 * identity-relevant admission genuinely matches what was executed, not
 * merely that SOME version of the capability happens to be admitted.
 */
export function findUnverifiedTangentRegenerationCapability(
  tangentRepairOutcome: TangentRepairOutcome | undefined,
  capabilities: CapabilityManifest | undefined,
): string | undefined {
  if (tangentRepairOutcome === undefined || tangentRepairOutcome.kind !== "REGENERATED") {
    return undefined;
  }
  const { generator } = tangentRepairOutcome.candidate;
  if (capabilities === undefined) {
    return (
      "host-side RSP-6F-D Blocker 3 fail-closed check: the returned tangent repair outcome is REGENERATED " +
      `(generator: ${JSON.stringify(generator)}), but no CapabilityManifest was supplied to verify it against -- ` +
      "a REGENERATED result can never be accepted without proving the caller's own admitted evidence actually covers it."
    );
  }
  const resolution = resolveCapability(capabilities, generator.implementationCapability);
  if (resolution.status === "UNAVAILABLE") {
    return (
      "host-side RSP-6F-D Blocker 3 fail-closed check: the returned tangent repair outcome is REGENERATED " +
      `(generator: ${JSON.stringify(generator)}), but the supplied CapabilityManifest does not admit ` +
      `"${generator.implementationCapability}" at all -- meshoptimizer/tangents executed while the caller's own ` +
      "ToolchainIdentity was unaware of it."
    );
  }
  const { descriptor } = resolution;
  if (descriptor.implementationVersion !== generator.implementationVersion || descriptor.determinismClass !== generator.determinismClass) {
    return (
      "host-side RSP-6F-D Blocker 3 fail-closed check: the returned tangent repair outcome is REGENERATED " +
      `(generator: ${JSON.stringify(generator)}), but the supplied CapabilityManifest admits ` +
      `"${generator.implementationCapability}" at a DIFFERENT version/determinism (${JSON.stringify(descriptor)}) -- ` +
      "the exact admitted implementationVersion/determinismClass must match what was actually executed."
    );
  }
  return undefined;
}

/**
 * RSP-6F-D identity-binding continuation (ID-BIND, Sec 4-8): closes a
 * real gap independent review found in the original Blocker 3 fix.
 * `findUnverifiedTangentRegenerationCapability` above proves a supplied
 * `CapabilityManifest` STRUCTURALLY admits the right capability/version
 * -- but never proved that manifest is the SAME material whose
 * `ToolchainIdentity` is actually embedded in the candidate's own
 * `logicalOutputIdentity`. The invalid combination this closes: Manifest
 * A structurally admits `TANGENT_REGENERATION_CAPABILITY` at the right
 * version, but the real `logicalOutputIdentity` embedded on this
 * candidate was computed from Manifest B (a DIFFERENT toolchain that
 * omitted the capability, or admitted a different version) -- physical
 * output would then depend on a tangent implementation not represented
 * by the output identity.
 *
 * Traced from the real identity chain (governing task, restated):
 * `payload.logicalOutputIdentity` is a one-way hash
 * (`computeLogicalOutputIdentity`) folding `toolchainIdentity` in among
 * other material -- it cannot be inverted to recover `toolchainIdentity`
 * for comparison. The only sound binding proof available at THIS layer
 * (which never sees the raw `sourceGraphHash`/`contentSelectionIdentity`/
 * `recipeHash` inputs needed to recompute `logicalOutputIdentity` itself)
 * is to require the caller to ALSO supply the exact `toolchainIdentity`
 * it used when it built `logicalOutputIdentity`
 * (`StartGeometryCandidateJobInput.toolchainIdentity`), and re-derive
 * `computeToolchainIdentity(toolchainManifest)` to prove it equals that
 * supplied value -- the SAME `TOOLCHAIN_IDENTITY_MISMATCH` re-derivation
 * `geometry-candidate-ladder-recipe.ts` already performs for RSP-6E
 * capabilities, applied here to tangent capability evidence. No new
 * identity mechanism, no `TangentHash`.
 *
 * Returns `undefined` when there is nothing to verify (mirrors
 * `findUnverifiedTangentRegenerationCapability`'s own gate: no
 * `REGENERATED` outcome, nothing is being claimed) and when
 * `toolchainManifest` itself is absent (that case is already reported by
 * `findUnverifiedTangentRegenerationCapability`'s own "no CapabilityManifest
 * was supplied" branch -- this function does not duplicate that
 * violation reason for the identical root cause). Once a `REGENERATED`
 * outcome exists AND a `toolchainManifest` was supplied,
 * `toolchainIdentity` becomes effectively required -- an admitted
 * manifest with no identity to bind it to can never be trusted merely
 * because it structurally admits the right capability (that would be
 * exactly the gap this function exists to close).
 */
export function findToolchainManifestIdentityMismatch(
  tangentRepairOutcome: TangentRepairOutcome | undefined,
  toolchainManifest: ToolchainManifest | undefined,
  toolchainIdentity: ToolchainIdentity | undefined,
): string | undefined {
  if (tangentRepairOutcome === undefined || tangentRepairOutcome.kind !== "REGENERATED") {
    return undefined;
  }
  if (toolchainManifest === undefined) {
    return undefined;
  }
  if (toolchainIdentity === undefined) {
    return (
      "host-side RSP-6F-D ID-BIND fail-closed check: the returned tangent repair outcome is REGENERATED and a " +
      "toolchainManifest was supplied, but no toolchainIdentity was supplied to bind it against -- a capability " +
      "manifest that structurally admits the right capability proves nothing about whether it is the SAME material " +
      "whose ToolchainIdentity is actually embedded in this candidate's own logicalOutputIdentity unless the caller " +
      "also proves that binding explicitly."
    );
  }
  const recomputedToolchainIdentity = computeToolchainIdentity(toolchainManifest);
  if (recomputedToolchainIdentity !== toolchainIdentity) {
    return (
      "host-side RSP-6F-D ID-BIND fail-closed check: the returned tangent repair outcome is REGENERATED, but " +
      `computeToolchainIdentity(toolchainManifest) (${JSON.stringify(recomputedToolchainIdentity)}) does not match ` +
      `the supplied toolchainIdentity (${JSON.stringify(toolchainIdentity)}) -- the supplied capability manifest is ` +
      "not proven to be the same toolchain material whose identity is actually embedded in this candidate's own " +
      "logicalOutputIdentity; a structurally-correct-but-unbound manifest can never be accepted as justification for " +
      "a REGENERATED result."
    );
  }
  return undefined;
}

/**
 * RSP-6F-D identity-binding continuation, second pass (ID-BIND4-7):
 * closes the gap the first identity-binding pass
 * (`findToolchainManifestIdentityMismatch` above) deliberately left open.
 * That check proves `computeToolchainIdentity(toolchainManifest) ===
 * toolchainIdentity` -- i.e. the supplied manifest and the supplied
 * `toolchainIdentity` are mutually self-consistent. It does NOT prove
 * that this SPECIFIC `toolchainIdentity` is the one actually folded into
 * the candidate's own `logicalOutputIdentity`. Invalid combination this
 * closes: Manifest A correctly admits the right tangent capability;
 * ToolchainIdentity A is correctly `computeToolchainIdentity(Manifest A)`;
 * but the candidate's `logicalOutputIdentity` was actually computed
 * using a DIFFERENT ToolchainIdentity B (e.g. from a manifest missing
 * the tangent capability) -- internally-consistent manifest/identity
 * evidence paired with a stale/unrelated output identity.
 *
 * `LogicalOutputIdentity` is a one-way hash
 * (`computeLogicalOutputIdentity`, `@retrostage-prep/processing-ir`) of
 * `{sourceGraphHash, contentSelectionIdentity, recipeHash,
 * toolchainIdentity}` -- it cannot be inverted to recover
 * `toolchainIdentity` for comparison, so the only sound proof is to
 * re-derive the WHOLE hash from all four trusted inputs and compare.
 * Reuses the payload's own ALREADY-TRUSTED `identity.sourceGraphHash`/
 * `identity.contentSelectionIdentityValue` (RSP-4 `GeometryAnalysisIdentity`,
 * `@retrostage-prep/geometry`'s `primitive-input.ts`) rather than adding
 * two MORE caller-controlled fields -- only `recipeHash` is new evidence
 * (`StartGeometryCandidateJobInput.recipeHash`), mirroring the narrowest-
 * trusted-evidence discipline the ladder job layer already gets for free
 * via `CandidateLadderTierIntent`. `expectedLogicalOutputIdentity`
 * selection mirrors `findGeneratedTangentRepairIdentityMismatch`'s own
 * exactly (Stage-40 final identity when Geometry Precision was
 * requested, the Stage-30 identity otherwise).
 *
 * Returns `undefined` (skips this stronger check, falling back to the
 * ToolchainIdentity-only proof above) whenever the narrower evidence
 * needed is unavailable: no REGENERATED outcome to verify, no
 * `toolchainIdentity` supplied (already reported by
 * `findToolchainManifestIdentityMismatch`), no `recipeHash` supplied, or
 * `payload.identity.contentSelectionIdentityValue` absent (this
 * payload's own trusted evidence simply doesn't carry it -- never
 * fabricated). This is "use the narrowest trusted identity evidence
 * consistent with existing architecture" for a standalone dispatch,
 * never an invented value.
 */
export function findLogicalOutputIdentityBindingMismatch(
  tangentRepairOutcome: TangentRepairOutcome | undefined,
  payload: GeometryCandidateWorkerPayload,
  toolchainIdentity: ToolchainIdentity | undefined,
  recipeHash: RecipeHash | undefined,
): string | undefined {
  if (tangentRepairOutcome === undefined || tangentRepairOutcome.kind !== "REGENERATED") {
    return undefined;
  }
  if (toolchainIdentity === undefined || recipeHash === undefined) {
    return undefined;
  }
  if (payload.identity.contentSelectionIdentityValue === undefined) {
    return undefined;
  }
  const expectedLogicalOutputIdentity = payload.geometryPrecision !== undefined ? payload.geometryPrecisionLogicalOutputIdentity : payload.logicalOutputIdentity;
  const recomputedLogicalOutputIdentity = computeLogicalOutputIdentity({
    sourceGraphHash: createSourceGraphHash(payload.identity.sourceGraphHash),
    contentSelectionIdentity: createContentSelectionIdentity(payload.identity.contentSelectionIdentityValue),
    recipeHash,
    toolchainIdentity,
  });
  if (recomputedLogicalOutputIdentity !== expectedLogicalOutputIdentity) {
    return (
      "host-side RSP-6F-D ID-BIND4-7 fail-closed check: the returned tangent repair outcome is REGENERATED, but " +
      "re-deriving computeLogicalOutputIdentity from the supplied recipeHash/toolchainIdentity together with this " +
      `payload's own trusted sourceGraphHash/contentSelectionIdentity (${JSON.stringify(recomputedLogicalOutputIdentity)}) ` +
      `does not match the candidate's actual logicalOutputIdentity (${JSON.stringify(expectedLogicalOutputIdentity)}) -- ` +
      "an internally-consistent toolchainManifest/toolchainIdentity pair proves nothing if it is not the SAME " +
      "toolchainIdentity this specific output was actually computed under."
    );
  }
  return undefined;
}

/**
 * RSP-6F-D three-blocker correction (Blocker 2): the same "required
 * stage never silently skipped" discipline as
 * {@link findMissingRequiredGeometryPrecisionOutcome}, for tangent
 * repair -- corrected to mirror the worker's OWN corrected entry gate
 * (`simplifierActuallyRan` alone; see `geometry-candidate-worker.ts`'s
 * own Blocker 2 doc comment). Before this correction this check was
 * gated on `payload.tangentRegeneration !== undefined` too, encoding the
 * same now-forbidden optional-bypass semantics the worker itself used to
 * have -- fixed here in lockstep so this defense-in-depth check never
 * silently disagrees with the real worker contract it exists to verify.
 * Returns `true` only for the genuine violation: the simplifier stage
 * actually ran (a usable final candidate exists) and no tangent repair
 * outcome came back at all (any real outcome kind -- `NOT_REQUIRED`/
 * `PRESERVED`/`REGENERATED`/`INPUT_UNAVAILABLE`/`CAPABILITY_UNAVAILABLE`/
 * `RESOURCE_LIMIT`/`VERTEX_DOMAIN_SPLIT_REQUIRED`/
 * `INVALID_IMPLEMENTATION_OUTPUT` -- counts as "the worker attempted
 * tangent repair and reported an honest result").
 */
export function findMissingRequiredTangentRepairOutcome(
  candidateOutcome: StaticGeometryCandidateOutcome,
  tangentRepairOutcome: TangentRepairOutcome | undefined,
): boolean {
  const simplifierActuallyRan = candidateOutcome.kind === "GENERATED" || candidateOutcome.kind === "NO_REDUCTION";
  return simplifierActuallyRan && tangentRepairOutcome === undefined;
}

/**
 * CORR2 Blocker 3 (confirmed defect, now fixed): a preservation-aware
 * payload that produced a `GENERATED` candidate MUST also produce a real
 * preservation evaluation -- this host-side check enforces that fail-
 * closed, independent of whatever internal guarantee the worker itself
 * happens to provide (defense-in-depth, mirroring every other check in
 * this module). Before CORR2, `startGeometryCandidateJob` accepted a
 * `GENERATED` outcome with `preservationEvaluation === undefined` as a
 * normal, unqualified success even when `input.payload.preservationValidation`
 * was supplied -- silently returning an unvalidated generated candidate
 * as if preservation evaluation had simply not been requested.
 *
 * CORR2 Blocker 2 (this milestone's own CORR2, RSP-6F-A+B): "GENERATED"
 * here means the real FINAL requested candidate -- not unconditionally
 * `candidateOutcome.kind === "GENERATED"` (the RSP-6C topology-level
 * outcome alone). When `payload.geometryPrecision` was requested, the
 * final requested candidate is the Stage-40 outcome
 * (`geometryPrecisionOutcome?.kind === "GENERATED"`), which is reachable
 * from EITHER a `GENERATED` or a legitimate `NO_REDUCTION` topology
 * outcome (RSP-6F-B §11 "NO_REDUCTION must never mean skip Stage 40
 * entirely") -- so a NO_REDUCTION topology base with a GENERATED
 * quantized candidate now correctly counts as "GENERATED" for this
 * check, and a GENERATED topology outcome whose Geometry Precision
 * request ended non-GENERATED (INVALID_REQUEST/RESOURCE_LIMIT/
 * BASIS_UNAVAILABLE/BASIS_RESOURCE_LIMIT) correctly does NOT (that
 * topology-only result is never silently reinterpreted as a successful
 * execution of the requested Geometry Precision recipe). When Geometry
 * Precision was not requested at all, this is byte-for-byte the
 * pre-CORR2 legacy check (`candidateOutcome.kind === "GENERATED"` alone).
 *
 * Returns `true` only for the genuine violation: `preservationValidation`
 * was supplied, the final requested candidate outcome (as defined above)
 * is `GENERATED`, and no evaluation outcome came back at all.
 * `preservationValidation` absent means evaluation was never required
 * (`false`, whatever `preservationEvaluation` is); `preservationValidation`
 * present alongside a non-GENERATED final requested candidate carries
 * nothing to validate (`false`, no fabricated evaluation required);
 * `preservationValidation` present, the final requested candidate
 * GENERATED, and `preservationEvaluation` genuinely present (of ANY
 * outcome kind -- `EVALUATED`/`INVALID_REQUEST`/`RESOURCE_LIMIT` all
 * count as "the worker attempted evaluation and reported an honest
 * result") is also `false`.
 */
export function findMissingRequiredPreservationEvaluation(
  candidateOutcome: StaticGeometryCandidateOutcome,
  geometryPrecisionOutcome: GeometryPrecisionWorkerOutcome | undefined,
  preservationEvaluation: GeometryCandidatePreservationEvaluationOutcome | undefined,
  payload: GeometryCandidateWorkerPayload,
): boolean {
  const finalRequestedCandidateGenerated =
    payload.geometryPrecision !== undefined ? geometryPrecisionOutcome?.kind === "GENERATED" : candidateOutcome.kind === "GENERATED";
  return payload.preservationValidation !== undefined && finalRequestedCandidateGenerated && preservationEvaluation === undefined;
}

/**
 * RSP-6F-B §11/§22: the same "required stage never silently skipped"
 * discipline as {@link findMissingRequiredPreservationEvaluation}, for
 * Stage 40. Mirrors the worker's own `simplifierActuallyRan` gate exactly
 * (`GENERATED` OR `NO_REDUCTION` -- RSP-6F-B §11 "NO_REDUCTION must never
 * mean skip Stage 40 entirely", so this check, unlike the preservation-
 * evaluation one above, also covers NO_REDUCTION topology outcomes).
 * Returns `true` only for the genuine violation: `geometryPrecision` was
 * requested, the simplifier stage actually ran, and no Stage-40 outcome
 * came back at all (any real outcome kind -- `GENERATED`/
 * `INVALID_REQUEST`/`RESOURCE_LIMIT`/`BASIS_UNAVAILABLE`/
 * `BASIS_RESOURCE_LIMIT` -- counts as "the worker attempted Stage 40 and
 * reported an honest result").
 */
export function findMissingRequiredGeometryPrecisionOutcome(
  candidateOutcome: StaticGeometryCandidateOutcome,
  geometryPrecisionOutcome: GeometryPrecisionWorkerOutcome | undefined,
  payload: GeometryCandidateWorkerPayload,
): boolean {
  const simplifierActuallyRan = candidateOutcome.kind === "GENERATED" || candidateOutcome.kind === "NO_REDUCTION";
  return payload.geometryPrecision !== undefined && simplifierActuallyRan && geometryPrecisionOutcome === undefined;
}

/**
 * Starts one geometry-candidate job (real RSP-6B preparation, then real
 * RSP-6C candidate generation) through the given (already constructed,
 * trusted-entrypoint-bound) `ProcessingJobRunner` and validates its
 * outcome. Never touches the filesystem itself -- every byte is already
 * in `input.payload`.
 */
export function startGeometryCandidateJob(input: StartGeometryCandidateJobInput): GeometryCandidateJobHandle {
  const rawHandle = input.runner.startJob({
    workerEntrypoint: GEOMETRY_CANDIDATE_WORKER_ENTRYPOINT,
    payload: input.payload,
    resourceBudget: { timeoutMs: input.timeoutMs ?? DEFAULT_GEOMETRY_CANDIDATE_JOB_TIMEOUT_MS },
    ...(input.onProgress !== undefined ? { onProgress: input.onProgress } : {}),
  });

  const outcome = rawHandle.outcome.then((rawOutcome): GeometryCandidateJobOutcome => {
    switch (rawOutcome.state) {
      case "SUCCEEDED": {
        const rawValue: unknown = rawOutcome.result.value;
        if (!isGeometryCandidateWorkerResult(rawValue)) {
          return { state: "MALFORMED_WORKER_RESULT" };
        }
        if (rawValue.outcome === "PRIMITIVE_NOT_FOUND") {
          return { state: "PRIMITIVE_NOT_FOUND", reason: rawValue.reason };
        }
        if (rawValue.outcome === "BLOCKED_MISSING_REQUIRED_EXTENSION") {
          return { state: "BLOCKED_MISSING_REQUIRED_EXTENSION", extensionName: rawValue.extensionName };
        }
        if (rawValue.outcome === "READ_FAILED") {
          return { state: "READ_FAILED", reason: rawValue.reason };
        }
        if (rawValue.outcome === "IDENTITY_MISMATCH") {
          return { state: "IDENTITY_MISMATCH", reason: rawValue.reason };
        }
        // CORR1 items 2/7: host-side fail-closed check -- see this
        // module's own doc comment and `findGeneratedCandidateIdentityMismatch`.
        const identityMismatchReason = findGeneratedCandidateIdentityMismatch(rawValue.candidateOutcome, input.payload);
        if (identityMismatchReason !== undefined) {
          return { state: "IDENTITY_MISMATCH", reason: identityMismatchReason };
        }
        // RSP-6E §40/CORR1 Blocker B: the same fail-closed check, extended
        // to the preservation-evaluation result -- see
        // `findGeneratedCandidatePreservationEvaluationIdentityMismatch`'s
        // own doc comment.
        const preservationIdentityMismatchReason = findGeneratedCandidatePreservationEvaluationIdentityMismatch(rawValue.preservationEvaluation, input.payload);
        if (preservationIdentityMismatchReason !== undefined) {
          return { state: "IDENTITY_MISMATCH", reason: preservationIdentityMismatchReason };
        }
        // RSP-6F-B §42/§44-50: the same fail-closed check, extended to
        // the Stage-40 Geometry Precision outcome -- see
        // `findGeneratedGeometryPrecisionOutcomeIdentityMismatch`'s own
        // doc comment.
        const geometryPrecisionIdentityMismatchReason = findGeneratedGeometryPrecisionOutcomeIdentityMismatch(rawValue.geometryPrecisionOutcome, input.payload);
        if (geometryPrecisionIdentityMismatchReason !== undefined) {
          return { state: "IDENTITY_MISMATCH", reason: geometryPrecisionIdentityMismatchReason };
        }
        // CORR2 Blocker 3 (RSP-6F-B milestone CORR2) / this milestone's
        // own CORR2 Blocker 2 (RSP-6F-A+B): a preservation-aware FINAL
        // REQUESTED candidate (see `findMissingRequiredPreservationEvaluation`'s
        // own doc comment for what "final requested" means once Geometry
        // Precision is in play) with no evaluation outcome at all is
        // never returned as an ordinary success.
        if (findMissingRequiredPreservationEvaluation(rawValue.candidateOutcome, rawValue.geometryPrecisionOutcome, rawValue.preservationEvaluation, input.payload)) {
          return { state: "MALFORMED_WORKER_RESULT" };
        }
        // RSP-6F-B §11/§22: the same "required stage never silently
        // skipped" check, for Stage 40 -- see
        // `findMissingRequiredGeometryPrecisionOutcome`'s own doc comment.
        if (findMissingRequiredGeometryPrecisionOutcome(rawValue.candidateOutcome, rawValue.geometryPrecisionOutcome, input.payload)) {
          return { state: "MALFORMED_WORKER_RESULT" };
        }
        // RSP-6F-D: the same fail-closed check, extended to a
        // REGENERATED tangent repair outcome -- see
        // `findGeneratedTangentRepairIdentityMismatch`'s own doc comment.
        const tangentRepairIdentityMismatchReason = findGeneratedTangentRepairIdentityMismatch(rawValue.tangentRepairOutcome, input.payload);
        if (tangentRepairIdentityMismatchReason !== undefined) {
          return { state: "IDENTITY_MISMATCH", reason: tangentRepairIdentityMismatchReason };
        }
        // RSP-6F-D identity-binding continuation (ID-BIND): a
        // REGENERATED tangent repair outcome's capability evidence must
        // itself be PROVEN bound to the caller's own toolchainIdentity --
        // see `findToolchainManifestIdentityMismatch`'s own doc comment.
        // Runs BEFORE the (weaker, structural-only) capability-admission
        // check below, so an unbound-but-structurally-correct manifest
        // never reaches it.
        const toolchainManifestIdentityMismatchReason = findToolchainManifestIdentityMismatch(rawValue.tangentRepairOutcome, input.toolchainManifest, input.toolchainIdentity);
        if (toolchainManifestIdentityMismatchReason !== undefined) {
          return { state: "IDENTITY_MISMATCH", reason: toolchainManifestIdentityMismatchReason };
        }
        // RSP-6F-D identity-binding continuation, second pass (ID-BIND4-7):
        // the STRONGER full-LogicalOutputIdentity re-derivation -- see
        // `findLogicalOutputIdentityBindingMismatch`'s own doc comment
        // for why the check above is not sufficient on its own. Runs
        // immediately after it, before any capability-admission check.
        const logicalOutputIdentityBindingMismatchReason = findLogicalOutputIdentityBindingMismatch(rawValue.tangentRepairOutcome, input.payload, input.toolchainIdentity, input.recipeHash);
        if (logicalOutputIdentityBindingMismatchReason !== undefined) {
          return { state: "IDENTITY_MISMATCH", reason: logicalOutputIdentityBindingMismatchReason };
        }
        // RSP-6F-D three-blocker correction (Blocker 3): a REGENERATED
        // tangent repair outcome must be backed by the caller's own
        // ADMITTED capability evidence -- see
        // `findUnverifiedTangentRegenerationCapability`'s own doc
        // comment for the full identity-authority-chain reasoning. Runs
        // BEFORE this result is ever accepted as CANDIDATE_OUTCOME,
        // exactly like every other identity check above -- reuses the
        // SAME `IDENTITY_MISMATCH` state (this is the same family of
        // violation: the result does not match what the caller's own
        // trusted inputs would justify).
        const tangentRegenerationCapabilityReason = findUnverifiedTangentRegenerationCapability(rawValue.tangentRepairOutcome, input.toolchainManifest?.capabilities);
        if (tangentRegenerationCapabilityReason !== undefined) {
          return { state: "IDENTITY_MISMATCH", reason: tangentRegenerationCapabilityReason };
        }
        // RSP-6F-D: the same "required stage never silently skipped"
        // check, for tangent repair -- see
        // `findMissingRequiredTangentRepairOutcome`'s own doc comment.
        if (findMissingRequiredTangentRepairOutcome(rawValue.candidateOutcome, rawValue.tangentRepairOutcome)) {
          return { state: "MALFORMED_WORKER_RESULT" };
        }
        return {
          state: "CANDIDATE_OUTCOME",
          preparationResult: fromPreparationResultWire(rawValue.preparation),
          mutationApplied: rawValue.mutationApplied,
          appliedRepairKinds: rawValue.appliedRepairKinds,
          vertexStreamKnowledge: rawValue.vertexStreamKnowledge,
          candidateOutcome: rawValue.candidateOutcome,
          ...(rawValue.preservationEvaluation !== undefined ? { preservationEvaluation: rawValue.preservationEvaluation } : {}),
          ...(rawValue.geometryPrecisionOutcome !== undefined ? { geometryPrecisionOutcome: rawValue.geometryPrecisionOutcome } : {}),
          ...(rawValue.tangentRepairOutcome !== undefined ? { tangentRepairOutcome: rawValue.tangentRepairOutcome } : {}),
        };
      }
      case "FAILED":
        return { state: "FAILED", failure: rawOutcome.failure };
      case "CANCELLED":
        return { state: "CANCELLED" };
      case "TIMED_OUT":
        return { state: "TIMED_OUT", timeoutMs: rawOutcome.timeoutMs };
    }
  });

  return {
    jobId: rawHandle.jobId,
    outcome,
    cancel: (): void => {
      rawHandle.cancel();
    },
  };
}

/** Never a raw URL -- see `@retrostage-prep/processing-jobs`'s trusted-worker-entrypoints.ts. */
export function geometryCandidateWorkerEntrypointUrl(): URL {
  return new URL(
    import.meta.url.endsWith(".ts") ? "./geometry-candidate-worker.ts" : "./geometry-candidate-worker.js",
    import.meta.url,
  );
}

/**
 * Builds a dedicated, single-purpose `TrustedWorkerEntrypoints` registry
 * for this job alone -- for a focused test, mirroring
 * `createGeometryPreparationOnlyTrustedWorkerEntrypoints`'s own precedent.
 * Real orchestration code adds this entrypoint to the single shared
 * registry instead -- see `createIntakeTrustedWorkerEntrypoints()`
 * (validator-job.ts).
 */
export function createGeometryCandidateOnlyTrustedWorkerEntrypoints(): TrustedWorkerEntrypoints {
  return createTrustedWorkerEntrypoints({
    [GEOMETRY_CANDIDATE_WORKER_ENTRYPOINT]: geometryCandidateWorkerEntrypointUrl(),
  });
}
