/**
 * RSP-6G-C (C4): the intake-side half of DF-1 (Option A). It runs the EXISTING
 * bounded RSP-6B preparation job for one primitive, reads the EXACT prepared
 * triangle count from that evidence, and hands it to the pure resolver in
 * `@retrostage-prep/geometry` (`resolveGeometryTopologyTarget`) once per
 * ladder tier. The result is either an absolute `targetTriangleCount` or an
 * explicit `NO_REDUCTION_NEEDED` for each tier, together with the basis the
 * answer is bound to.
 *
 * FLOW (DF-1): source/primitive -> bounded RSP-6B preparation job -> exact
 * prepared triangle count -> deterministic policy resolution -> absolute
 * target OR `NO_REDUCTION_NEEDED` -> canonical resolved recipe / tier intent
 * -> candidate worker (which re-runs preparation itself) -> basis check.
 *
 * WHAT THIS MODULE DOES NOT DO.
 *  - It never consults an inspection triangle count. Inspection may serve as a
 *    non-authoritative pre-filter elsewhere; it is not an input here.
 *  - It invents no number. The retention table is the caller's explicit
 *    {@link GeometryTargetResolutionPolicy}; RSP-6G-D owns calibration.
 *  - It never mutates the source, never retries, never recomputes a target
 *    after a mismatch and never clamps a target to `prepared - 1`.
 *  - It never builds a recipe, never starts a candidate and never ranks,
 *    recommends or adopts anything.
 *
 * HOST-SIDE BASIS EVIDENCE. The candidate worker's own guard compares the
 * prepared TRIANGLE COUNT it observes with the payload's
 * `expectedPreparedBasis` (see `geometry-candidate-worker.ts`). This module
 * additionally computes a deterministic identity of the preparation EVIDENCE
 * ({@link computeGeometryPreparationEvidenceIdentity}) and offers a host check
 * ({@link checkGeometryCandidateOutcomeAgainstResolutionBasis}) that compares
 * both the count and that evidence identity against the resolution record.
 *
 * LIMITATION (stated, not hidden). The preparation run here prepares the
 * source Document as it is. A candidate tier that also requests the B1
 * asset-safe cleanup prepares the cleaned Document. Cleanup does not change
 * primitive topology, so the counts agree; if they ever did not, the
 * candidate worker's guard reports `PREPARED_BASIS_MISMATCH` (terminal) rather
 * than proceeding on a stale basis.
 */
import type { ProcessingJobRunner } from "@retrostage-prep/processing-jobs";
import type { JsonValue } from "@retrostage-prep/project-domain";
import { computeIdentityHash } from "@retrostage-prep/translation-core";
import {
  CANDIDATE_LADDER_TIERS,
  checkGeometryPreparedBasis,
  resolveGeometryTopologyTarget,
  type CandidateLadderTier,
  type GeometryAssetRole,
  type GeometryPreparationResult,
  type GeometryPreparedBasisCheckOutcome,
  type GeometryPreparedTriangleBasis,
  type GeometryRelevanceHint,
  type GeometryTargetResolutionInvalidCode,
  type GeometryTargetResolutionPolicy,
  type GeometryTargetResolutionRecord,
} from "@retrostage-prep/geometry";

import type { GeometryCandidateExpectedPreparedBasisWire } from "./geometry-candidate-worker-protocol.ts";
import type { GeometryCandidateJobOutcome } from "./geometry-candidate-job.ts";
import type { GeometryPrecisionOnlyJobOutcome } from "./geometry-precision-only-job.ts";
import { startGeometryPreparationJob, type GeometryPreparationJobOutcome } from "./geometry-preparation-job.ts";
import type { GeometryPreparationWorkerPayload } from "./geometry-preparation-worker-protocol.ts";

/** Format tag of the preparation-evidence identity. Evidence provenance only -- not `RecipeHash`, `ToolchainIdentity` or `LogicalOutputIdentity` material. */
export const GEOMETRY_PREPARATION_EVIDENCE_IDENTITY_FORMAT_TAG = "rsp6g.preparedBasisEvidence.v1" as const;

/**
 * Deterministic identity of one exact RSP-6B preparation result: the
 * preparation implementation version, the governed primitive identity, the
 * vertex/triangle counts before and after, the kinds of repair actually
 * applied, the cleanup-only flag and the downstream-readiness flag. Plain data
 * only; key order never matters (`computeIdentityHash` canonicalizes). No
 * timestamp, randomness, object identity or Map iteration order is involved.
 */
export function computeGeometryPreparationEvidenceIdentity(result: GeometryPreparationResult): string {
  const { metrics } = result;
  const material: JsonValue = {
    preparationVersion: result.preparationVersion,
    identity: {
      sourceGraphHash: result.identity.sourceGraphHash,
      primitiveLocatorValue: result.identity.primitiveLocatorValue,
      meshLocatorValue: result.identity.meshLocatorValue,
      ...(result.identity.contentSelectionIdentityValue === undefined ? {} : { contentSelectionIdentityValue: result.identity.contentSelectionIdentityValue }),
    },
    vertexCountBefore: metrics.vertexCountBefore,
    vertexCountAfter: metrics.vertexCountAfter,
    ...(metrics.triangleCountBefore === undefined ? {} : { triangleCountBefore: metrics.triangleCountBefore }),
    ...(metrics.triangleCountAfter === undefined ? {} : { triangleCountAfter: metrics.triangleCountAfter }),
    countsChangedOnlyDueToTechnicalCleanup: metrics.countsChangedOnlyDueToTechnicalCleanup,
    appliedRepairKinds: result.appliedRepairs.map((repair) => repair.kind),
    readyForDownstreamSimplification: result.readyForDownstreamSimplification,
  };
  return computeIdentityHash(GEOMETRY_PREPARATION_EVIDENCE_IDENTITY_FORMAT_TAG, material);
}

export interface GeometryExactPreparationResolutionInput {
  /** A runner carrying (at least) the `"geometry-preparation"` trusted entrypoint. */
  readonly runner: ProcessingJobRunner;
  /** The exact bounded preparation payload for the governed primitive. Its `identity` becomes the basis identity. */
  readonly preparationPayload: GeometryPreparationWorkerPayload;
  /** Caller-supplied; `UNSPECIFIED` never loosens (see the pure resolver). Never auto-detected here. */
  readonly role: GeometryAssetRole;
  /** Caller-supplied; `UNSPECIFIED` resolves to the least reduction the supplied table would have made. */
  readonly relevance: GeometryRelevanceHint;
  /** Explicit retention policy; there is no default. */
  readonly policy: GeometryTargetResolutionPolicy;
  readonly timeoutMs?: number;
}

export type GeometryExactPreparationResolutionOutcome =
  | {
      readonly kind: "RESOLVED";
      /** The exact basis every record below is bound to. */
      readonly basis: GeometryPreparedTriangleBasis;
      /** What a candidate payload carries so its worker can prove it prepared the same topology (`expectedPreparedBasis`). */
      readonly expectedPreparedBasis: GeometryCandidateExpectedPreparedBasisWire;
      /** One resolution record per ladder tier, in canonical tier order. */
      readonly recordsByTier: Readonly<Record<CandidateLadderTier, GeometryTargetResolutionRecord>>;
    }
  /** The preparation job did not produce a prepared result (not found, read failed, identity mismatch, failed, cancelled, timed out ...). Nothing is resolved. */
  | { readonly kind: "PREPARATION_UNAVAILABLE"; readonly preparationState: Exclude<GeometryPreparationJobOutcome["state"], "PREPARED"> }
  /** Preparation ran but did not establish downstream readiness; no target is resolved from a basis that could not be simplified anyway. */
  | { readonly kind: "PREPARATION_NOT_READY_FOR_SIMPLIFICATION"; readonly preparationEvidenceIdentity: string }
  /** Preparation reported no positive integer triangle count (for example a non-TRIANGLES mode or a primitive with no surviving triangle). */
  | { readonly kind: "PREPARED_TRIANGLE_COUNT_UNAVAILABLE"; readonly preparationEvidenceIdentity: string }
  /** The pure resolver refused the request (invalid basis, policy, role or relevance). */
  | { readonly kind: "INVALID_RESOLUTION_INPUT"; readonly code: GeometryTargetResolutionInvalidCode; readonly reason: string };

/**
 * Runs the bounded RSP-6B preparation job and resolves every ladder tier's
 * topology target from its EXACT prepared triangle count (DF-1 Option A).
 * Equal inputs on the same validated platform give equal outcomes: the pure
 * resolver is deterministic and the preparation job is deterministic for one
 * source.
 */
export async function resolveGeometryTargetsFromExactPreparation(input: GeometryExactPreparationResolutionInput): Promise<GeometryExactPreparationResolutionOutcome> {
  const handle = startGeometryPreparationJob({
    runner: input.runner,
    payload: input.preparationPayload,
    ...(input.timeoutMs !== undefined ? { timeoutMs: input.timeoutMs } : {}),
  });
  const preparation = await handle.outcome;
  if (preparation.state !== "PREPARED") {
    return { kind: "PREPARATION_UNAVAILABLE", preparationState: preparation.state };
  }

  const preparationResult = preparation.preparationResult;
  const preparationEvidenceIdentity = computeGeometryPreparationEvidenceIdentity(preparationResult);
  if (!preparationResult.readyForDownstreamSimplification) {
    return { kind: "PREPARATION_NOT_READY_FOR_SIMPLIFICATION", preparationEvidenceIdentity };
  }
  const preparedTriangleCount = preparationResult.metrics.triangleCountAfter;
  if (preparedTriangleCount === undefined || !Number.isInteger(preparedTriangleCount) || preparedTriangleCount < 1) {
    return { kind: "PREPARED_TRIANGLE_COUNT_UNAVAILABLE", preparationEvidenceIdentity };
  }

  const basis: GeometryPreparedTriangleBasis = {
    identity: input.preparationPayload.identity,
    preparedTriangleCount,
    preparationEvidenceIdentity,
  };

  const records: Partial<Record<CandidateLadderTier, GeometryTargetResolutionRecord>> = {};
  for (const tier of CANDIDATE_LADDER_TIERS) {
    const resolution = resolveGeometryTopologyTarget({ basis, tier, role: input.role, relevance: input.relevance, policy: input.policy });
    if (resolution.kind === "INVALID_REQUEST") {
      return { kind: "INVALID_RESOLUTION_INPUT", code: resolution.code, reason: resolution.reason };
    }
    records[tier] = resolution.record;
  }

  const recordsByTier = records as Readonly<Record<CandidateLadderTier, GeometryTargetResolutionRecord>>;
  return {
    kind: "RESOLVED",
    basis: recordsByTier[CANDIDATE_LADDER_TIERS[0]].basis,
    expectedPreparedBasis: { preparedTriangleCount },
    recordsByTier,
  };
}

/** The structured, terminal standing of a slot whose candidate run could not be bound to the resolved basis. Plain data; callers branch on the fields, never on free text. */
export interface GeometryPreparedBasisMismatchStanding {
  readonly disposition: "NOT_EVALUATED";
  readonly reasonCode: "PREPARED_BASIS_MISMATCH";
  readonly field: "PREPARED_TRIANGLE_COUNT" | "PREPARATION_EVIDENCE_IDENTITY";
  readonly expected: string;
  readonly actual: string;
}

export type GeometryCandidateOutcomeBasisCheck =
  | { readonly kind: "MATCH" }
  | { readonly kind: "MISMATCH"; readonly standing: GeometryPreparedBasisMismatchStanding }
  /** The candidate run ended in a state that carries no prepared basis to compare (for example cancelled or timed out). Not a match and not a mismatch. */
  | { readonly kind: "NOT_CHECKED"; readonly state: (GeometryCandidateJobOutcome | GeometryPrecisionOnlyJobOutcome)["state"] };

function standingFromBasisCheck(outcome: Extract<GeometryPreparedBasisCheckOutcome, { readonly kind: "PREPARED_BASIS_MISMATCH" }>): GeometryPreparedBasisMismatchStanding {
  return { disposition: "NOT_EVALUATED", reasonCode: outcome.reasonCode, field: outcome.field, expected: outcome.expected, actual: outcome.actual };
}

/**
 * Host-side verification that a finished candidate run is bound to the basis
 * its target was resolved from.
 *
 *  - A worker-reported `PREPARED_BASIS_MISMATCH` is surfaced as the terminal
 *    structured standing (an absent observed count is reported as `"ABSENT"`).
 *  - A normal `CANDIDATE_OUTCOME` -- or, for a precision-only tier (RSP-6G-C
 *    DI-1), a `PRECISION_ONLY_OUTCOME` -- is compared on the prepared triangle
 *    count and then the preparation-evidence identity (both carry the exact
 *    RSP-6B preparation result the worker produced).
 *  - Any other state carries no basis and is `NOT_CHECKED`.
 *
 * Pure: it never retries, recomputes, clamps or mutates anything.
 */
export function checkGeometryCandidateOutcomeAgainstResolutionBasis(
  record: GeometryTargetResolutionRecord,
  outcome: GeometryCandidateJobOutcome | GeometryPrecisionOnlyJobOutcome,
): GeometryCandidateOutcomeBasisCheck {
  if (outcome.state === "PREPARED_BASIS_MISMATCH") {
    return {
      kind: "MISMATCH",
      standing: {
        disposition: "NOT_EVALUATED",
        reasonCode: outcome.reasonCode,
        field: outcome.field,
        expected: String(outcome.expectedPreparedTriangleCount),
        actual: outcome.actualPreparedTriangleCount === undefined ? "ABSENT" : String(outcome.actualPreparedTriangleCount),
      },
    };
  }
  if (outcome.state !== "CANDIDATE_OUTCOME" && outcome.state !== "PRECISION_ONLY_OUTCOME") {
    return { kind: "NOT_CHECKED", state: outcome.state };
  }
  const observedCount = outcome.preparationResult.metrics.triangleCountAfter;
  if (observedCount === undefined) {
    return {
      kind: "MISMATCH",
      standing: {
        disposition: "NOT_EVALUATED",
        reasonCode: "PREPARED_BASIS_MISMATCH",
        field: "PREPARED_TRIANGLE_COUNT",
        expected: String(record.basis.preparedTriangleCount),
        actual: "ABSENT",
      },
    };
  }
  const check = checkGeometryPreparedBasis(
    { preparedTriangleCount: record.basis.preparedTriangleCount, preparationEvidenceIdentity: record.basis.preparationEvidenceIdentity },
    { preparedTriangleCount: observedCount, preparationEvidenceIdentity: computeGeometryPreparationEvidenceIdentity(outcome.preparationResult) },
  );
  return check.kind === "MATCH" ? { kind: "MATCH" } : { kind: "MISMATCH", standing: standingFromBasisCheck(check) };
}
