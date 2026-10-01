/**
 * RSP-6G-C (DI-1): host-side job for ONE precision-only tier.
 *
 * A precision-only tier has no `SimplifyMesh` operation and never invokes the
 * simplifier (see `geometry-precision-only-recipe.ts`). This module builds its
 * worker payload ONLY from a trusted {@link PrecisionOnlyTierIntent} (minted by
 * `parsePrecisionOnlyTierIntent`; a hand-built or copied intent is refused
 * before dispatch), dispatches it through the SAME `geometry-candidate` trusted
 * worker entrypoint (the worker branches on the payload's `precisionOnly`
 * marker), and re-validates the worker's result as an untrusted peer with the
 * same fail-closed identity/capability/required-stage discipline
 * `startGeometryCandidateJob` applies, plus checks specific to this shape:
 *
 * - the worker must report the precision-only result variant (a
 *   `CANDIDATE_OUTCOME`, which can only mean a simplification ran, is refused
 *   as malformed -- the result can never be mistaken for a
 *   simplification-generated candidate);
 * - the Stage-40 candidate must be built on the `NO_TOPOLOGY_REDUCTION` basis
 *   and have exactly the prepared triangle count (no topology change);
 * - a required downstream stage outcome (Stage 40, tangent repair, evaluation)
 *   may never be silently absent once the topology stage concluded, and no
 *   downstream outcome may exist when it did not.
 *
 * It returns evidence and stops: no adoption, no persistence, no file write.
 */
import type { ProcessingJobId, ProcessingJobProgressEvent, ProcessingJobRunner } from "@retrostage-prep/processing-jobs";
import { computeToolchainIdentity, type ToolchainManifest } from "@retrostage-prep/processing-ir";
import type {
  AssetSafeCleanupEvidence,
  GeometryCandidatePreservationEvaluationOutcome,
  GeometryPreparationResult,
  GeometryRepairKind,
  TangentRepairOutcome,
  VertexStreamKnowledge,
} from "@retrostage-prep/geometry";

import type { AssetSafeCleanupResourceBudget } from "./asset-safe-cleanup-protocol.ts";
import {
  DEFAULT_GEOMETRY_CANDIDATE_JOB_TIMEOUT_MS,
  findAssetSafeCleanupEvidenceMismatch,
  findGeneratedCandidatePreservationEvaluationIdentityMismatch,
  findGeneratedGeometryPrecisionOutcomeIdentityMismatch,
  findGeneratedTangentRepairIdentityMismatch,
  findGeometryAttributeOutcomeMismatch,
  findGeometryAttributeToolchainBindingMismatch,
  findLogicalOutputIdentityBindingMismatch,
  findMissingRequiredAssetSafeCleanupEvidence,
  findToolchainManifestIdentityMismatch,
  findUnverifiedGeometryAttributeCapability,
  findUnverifiedTangentRegenerationCapability,
  fromPreparationResultWire,
  GEOMETRY_CANDIDATE_WORKER_ENTRYPOINT,
  type GeometryCandidateJobOutcome,
} from "./geometry-candidate-job.ts";
import {
  isGeometryCandidateWorkerResult,
  type GeometryAttributeRequestWire,
  type GeometryAttributeWorkerOutcome,
  type GeometryCandidateWorkerResult,
  type GeometryPrecisionBasisResourceBudgetWire,
  type GeometryPrecisionOnlyWorkerPayload,
  type GeometryPrecisionRequestWire,
  type GeometryPrecisionWorkerOutcome,
} from "./geometry-candidate-worker-protocol.ts";
import type { GeometryPrecisionOnlyTopologyStage } from "./geometry-precision-only-topology-stage.ts";
import { isTrustedPrecisionOnlyTierIntent, type PrecisionOnlyTierIntent } from "./geometry-precision-only-recipe.ts";

type DistributiveOmit<T, K extends PropertyKey> = T extends unknown ? Omit<T, K> : never;

/**
 * The shared, orchestration-level part of a precision-only payload: source
 * bytes, primitive locator, preparation/domain/preservation budgets and the
 * optional tangent and prepared-basis wiring. Everything tier-derived
 * (identities, evidence intent, validation policy, Stage-40 request, cleanup
 * request) is OMITTED here on purpose: it is built only from the trusted tier
 * intent, so it can never float independently of the recipe it came from.
 */
export type GeometryPrecisionOnlyBasePayload = DistributiveOmit<
  GeometryPrecisionOnlyWorkerPayload,
  "identity" | "logicalOutputIdentity" | "precisionOnly" | "preservationValidation" | "geometryPrecision" | "geometryPrecisionLogicalOutputIdentity" | "assetSafeCleanup"
>;

/** Orchestration-only Stage-40 / cleanup execution inputs (never recipe-owned policy). */
export interface GeometryPrecisionOnlyExecution {
  readonly basisResourceBudget: GeometryPrecisionBasisResourceBudgetWire;
  readonly quantizationResourceBudget: GeometryPrecisionRequestWire["quantizationResourceBudget"];
  readonly applyToDocument: boolean;
  /** REQUIRED when the tier's recipe requests attribute quantization; never attached otherwise. */
  readonly attributeResourceBudget?: GeometryAttributeRequestWire["resourceBudget"];
  /** REQUIRED when the tier's recipe requests B1 cleanup; never attached otherwise. */
  readonly assetSafeCleanupResourceBudget?: AssetSafeCleanupResourceBudget;
}

export interface StartGeometryPrecisionOnlyCandidateJobInput {
  readonly runner: ProcessingJobRunner;
  /** MUST be the object returned by `parsePrecisionOnlyTierIntent` (object identity is verified). */
  readonly tierIntent: PrecisionOnlyTierIntent;
  readonly basePayload: GeometryPrecisionOnlyBasePayload;
  readonly execution: GeometryPrecisionOnlyExecution;
  /** The manifest the tier's `toolchainIdentity` was computed from (verified by recomputation). */
  readonly toolchainManifest: ToolchainManifest;
  readonly timeoutMs?: number;
  readonly onProgress?: (progress: ProcessingJobProgressEvent) => void;
}

/** The precision-only result: its own topology-stage record plus the same downstream stage outcomes a simplification candidate outcome carries. */
export interface GeometryPrecisionOnlyOutcomeEvidence {
  readonly state: "PRECISION_ONLY_OUTCOME";
  readonly preparationResult: GeometryPreparationResult;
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

export type GeometryPrecisionOnlyJobOutcome =
  | GeometryPrecisionOnlyOutcomeEvidence
  /** The request was refused BEFORE any worker was dispatched (untrusted tier intent, unproven toolchain identity, a required execution budget missing). */
  | { readonly state: "REJECTED_BEFORE_DISPATCH"; readonly reason: string }
  | Exclude<GeometryCandidateJobOutcome, { readonly state: "CANDIDATE_OUTCOME" }>;

export interface GeometryPrecisionOnlyJobHandle {
  readonly jobId: ProcessingJobId | undefined;
  readonly outcome: Promise<GeometryPrecisionOnlyJobOutcome>;
  cancel(): void;
}

type PrecisionOnlyWorkerResult = Extract<GeometryCandidateWorkerResult, { readonly outcome: "PRECISION_ONLY_OUTCOME" }>;

/**
 * Consistency of a precision-only result with the payload that was sent and
 * with itself. Returns a reason for the first inconsistency, else `undefined`.
 * Exported for direct unit-level proof (the real worker never produces these
 * inconsistencies; the check is defense-in-depth against an untrusted peer).
 */
export function findPrecisionOnlyResultInconsistency(result: PrecisionOnlyWorkerResult, payload: GeometryPrecisionOnlyWorkerPayload): string | undefined {
  const stage = result.topologyStage;
  const downstreamPresent =
    result.geometryPrecisionOutcome !== undefined ||
    result.geometryAttributeOutcome !== undefined ||
    result.tangentRepairOutcome !== undefined ||
    result.preservationEvaluation !== undefined;

  if (stage.kind !== "NO_TOPOLOGY_REDUCTION") {
    // No concluded topology basis: Stage 40, tangent repair and evaluation
    // never ran, and no outcome for them may be reported.
    return downstreamPresent ? `topology stage ended ${stage.kind} but the result carries downstream stage outcomes (none may exist without a concluded topology basis).` : undefined;
  }

  const preparedTriangleCount = result.preparation.metrics.triangleCountAfter;
  if (preparedTriangleCount === undefined || stage.preparedTriangleCount !== preparedTriangleCount) {
    return `topologyStage.preparedTriangleCount (${String(stage.preparedTriangleCount)}) does not equal the preparation metrics' triangleCountAfter (${String(preparedTriangleCount)}).`;
  }
  if (payload.expectedPreparedBasis !== undefined && payload.expectedPreparedBasis.preparedTriangleCount !== stage.preparedTriangleCount) {
    return `topologyStage.preparedTriangleCount (${String(stage.preparedTriangleCount)}) does not equal the payload's expected prepared basis (${String(payload.expectedPreparedBasis.preparedTriangleCount)}).`;
  }

  const precision = result.geometryPrecisionOutcome;
  if (precision === undefined) {
    return "the topology stage concluded but no Stage-40 outcome was reported (a required stage may never be silently skipped).";
  }
  if (result.tangentRepairOutcome === undefined) {
    return "the topology stage concluded but no tangent-repair outcome was reported (a required stage may never be silently skipped).";
  }
  if (precision.kind !== "GENERATED") {
    return result.geometryAttributeOutcome !== undefined || result.preservationEvaluation !== undefined
      ? `Stage 40 ended ${precision.kind} but the result carries an attribute outcome or a preservation evaluation (neither may exist without a GENERATED Stage-40 position half).`
      : undefined;
  }

  // A GENERATED Stage-40 candidate must sit on the prepared primitive as it
  // is: basis NO_TOPOLOGY_REDUCTION, and exactly the prepared triangle count.
  if (precision.candidate.topologyBasisKind !== "NO_TOPOLOGY_REDUCTION") {
    return `the Stage-40 candidate's topologyBasisKind is ${precision.candidate.topologyBasisKind}; a precision-only tier can only be built on NO_TOPOLOGY_REDUCTION.`;
  }
  if (precision.candidate.indices.length !== stage.preparedTriangleCount * 3) {
    return `the Stage-40 candidate carries ${String(precision.candidate.indices.length / 3)} triangles; a precision-only tier must keep exactly the prepared ${String(stage.preparedTriangleCount)}.`;
  }
  const attributesRequested = payload.geometryPrecision.attributes !== undefined;
  if (attributesRequested && result.geometryAttributeOutcome === undefined) {
    return "the Stage-40 request carried an attribute half and its position half was GENERATED, but no attribute outcome was reported (a required stage may never be silently skipped).";
  }
  const finalCandidateGenerated = !attributesRequested || result.geometryAttributeOutcome?.kind === "GENERATED";
  if (finalCandidateGenerated && result.preservationEvaluation === undefined) {
    return "the final requested candidate was generated but no preservation evaluation was reported (the tier is always gated; a required stage may never be silently skipped).";
  }
  return undefined;
}

function buildPayload(
  tierIntent: PrecisionOnlyTierIntent,
  basePayload: GeometryPrecisionOnlyBasePayload,
  execution: GeometryPrecisionOnlyExecution,
  attributesWire: GeometryAttributeRequestWire | undefined,
): GeometryPrecisionOnlyWorkerPayload {
  const precision = tierIntent.precisionTierIntent;
  const geometryPrecision: GeometryPrecisionRequestWire = {
    geometryPrecisionIntent: precision.geometryPrecisionIntent,
    positionPolicy: precision.positionPolicy,
    basisResourceBudget: execution.basisResourceBudget,
    quantizationResourceBudget: execution.quantizationResourceBudget,
    applyToDocument: execution.applyToDocument,
    ...(attributesWire === undefined ? {} : { attributes: attributesWire }),
  };
  const assetSafeCleanup =
    tierIntent.assetSafeCleanupRequested === true && execution.assetSafeCleanupResourceBudget !== undefined ? { resourceBudget: execution.assetSafeCleanupResourceBudget } : undefined;
  const tierFields = {
    identity: precision.geometryAnalysisIdentity,
    logicalOutputIdentity: precision.logicalOutputIdentity,
    precisionOnly: { topologyBasis: "NO_TOPOLOGY_REDUCTION", preservationIntent: tierIntent.preservationIntent } as const,
    preservationValidation: tierIntent.preservationValidation,
    geometryPrecision,
    // One Stage-40 candidate, one identity: there is no Stage-30 intermediate.
    geometryPrecisionLogicalOutputIdentity: precision.logicalOutputIdentity,
    ...(assetSafeCleanup !== undefined ? { assetSafeCleanup } : {}),
  };
  return basePayload.format === "glb" ? { ...basePayload, ...tierFields } : { ...basePayload, ...tierFields };
}

/**
 * Dispatches one precision-only tier and validates its outcome. See this
 * module's own doc comment.
 */
export function startGeometryPrecisionOnlyCandidateJob(input: StartGeometryPrecisionOnlyCandidateJobInput): GeometryPrecisionOnlyJobHandle {
  const { tierIntent, execution, toolchainManifest } = input;
  const precision = tierIntent.precisionTierIntent;

  const rejected = (reason: string): GeometryPrecisionOnlyJobHandle => ({
    jobId: undefined,
    outcome: Promise.resolve({ state: "REJECTED_BEFORE_DISPATCH", reason }),
    cancel: (): void => undefined,
  });

  if (!isTrustedPrecisionOnlyTierIntent(tierIntent)) {
    return rejected("the tier intent was not produced by parsePrecisionOnlyTierIntent (object identity is not registered); a hand-built or copied tier intent is never trusted.");
  }
  if (computeToolchainIdentity(toolchainManifest) !== precision.toolchainIdentity) {
    return rejected("computeToolchainIdentity(toolchainManifest) does not equal the tier intent's toolchainIdentity; the supplied manifest is not the one the tier's identity was computed from.");
  }
  let attributesWire: GeometryAttributeRequestWire | undefined;
  if (precision.attributePolicy !== undefined) {
    if (execution.attributeResourceBudget === undefined) {
      return rejected("the tier's recipe requests attribute quantization but execution.attributeResourceBudget was not supplied.");
    }
    attributesWire = { normal: precision.attributePolicy.normal, texcoord: precision.attributePolicy.texcoord, resourceBudget: execution.attributeResourceBudget };
  }
  if (tierIntent.assetSafeCleanupRequested === true && execution.assetSafeCleanupResourceBudget === undefined) {
    return rejected("the tier's recipe requests asset-safe cleanup but execution.assetSafeCleanupResourceBudget was not supplied.");
  }

  const payload = buildPayload(tierIntent, input.basePayload, execution, attributesWire);
  const rawHandle = input.runner.startJob({
    workerEntrypoint: GEOMETRY_CANDIDATE_WORKER_ENTRYPOINT,
    payload,
    resourceBudget: { timeoutMs: input.timeoutMs ?? DEFAULT_GEOMETRY_CANDIDATE_JOB_TIMEOUT_MS },
    ...(input.onProgress !== undefined ? { onProgress: input.onProgress } : {}),
  });

  const outcome = rawHandle.outcome.then((rawOutcome): GeometryPrecisionOnlyJobOutcome => {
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
        if (rawValue.outcome === "ASSET_SAFE_CLEANUP_FAILED") {
          if (payload.assetSafeCleanup === undefined) {
            return { state: "MALFORMED_WORKER_RESULT" };
          }
          return { state: "ASSET_SAFE_CLEANUP_FAILED", failureCode: rawValue.failureCode, reason: rawValue.reason };
        }
        if (rawValue.outcome === "PREPARED_BASIS_MISMATCH") {
          if (payload.expectedPreparedBasis === undefined || payload.expectedPreparedBasis.preparedTriangleCount !== rawValue.expectedPreparedTriangleCount) {
            return { state: "MALFORMED_WORKER_RESULT" };
          }
          return {
            state: "PREPARED_BASIS_MISMATCH",
            reasonCode: rawValue.reasonCode,
            field: rawValue.field,
            expectedPreparedTriangleCount: rawValue.expectedPreparedTriangleCount,
            ...(rawValue.actualPreparedTriangleCount !== undefined ? { actualPreparedTriangleCount: rawValue.actualPreparedTriangleCount } : {}),
          };
        }
        if (rawValue.outcome === "CANDIDATE_OUTCOME") {
          // A `CANDIDATE_OUTCOME` means a simplification ran; this payload
          // never requested one, so such a result cannot be genuine -- and a
          // precision-only tier must never be relayed as one.
          return { state: "MALFORMED_WORKER_RESULT" };
        }

        const cleanupMismatch = findAssetSafeCleanupEvidenceMismatch(rawValue.assetSafeCleanupEvidence, payload);
        if (cleanupMismatch !== undefined) {
          return { state: "IDENTITY_MISMATCH", reason: cleanupMismatch };
        }
        if (findMissingRequiredAssetSafeCleanupEvidence(rawValue.assetSafeCleanupEvidence, payload)) {
          return { state: "MALFORMED_WORKER_RESULT" };
        }
        const evaluationMismatch = findGeneratedCandidatePreservationEvaluationIdentityMismatch(rawValue.preservationEvaluation, payload);
        if (evaluationMismatch !== undefined) {
          return { state: "IDENTITY_MISMATCH", reason: evaluationMismatch };
        }
        const precisionMismatch = findGeneratedGeometryPrecisionOutcomeIdentityMismatch(rawValue.geometryPrecisionOutcome, payload);
        if (precisionMismatch !== undefined) {
          return { state: "IDENTITY_MISMATCH", reason: precisionMismatch };
        }
        const attributeMismatch = findGeometryAttributeOutcomeMismatch(rawValue.geometryAttributeOutcome, rawValue.geometryPrecisionOutcome, payload);
        if (attributeMismatch !== undefined) {
          return { state: "IDENTITY_MISMATCH", reason: attributeMismatch };
        }
        const attributeBindingMismatch = findGeometryAttributeToolchainBindingMismatch(
          rawValue.geometryAttributeOutcome,
          payload,
          toolchainManifest,
          precision.toolchainIdentity,
          precision.recipeHash,
        );
        if (attributeBindingMismatch !== undefined) {
          return { state: "IDENTITY_MISMATCH", reason: attributeBindingMismatch };
        }
        const attributeCapabilityMismatch = findUnverifiedGeometryAttributeCapability(rawValue.geometryAttributeOutcome, toolchainManifest.capabilities);
        if (attributeCapabilityMismatch !== undefined) {
          return { state: "IDENTITY_MISMATCH", reason: attributeCapabilityMismatch };
        }
        const inconsistency = findPrecisionOnlyResultInconsistency(rawValue, payload);
        if (inconsistency !== undefined) {
          return { state: "MALFORMED_WORKER_RESULT" };
        }
        const tangentIdentityMismatch = findGeneratedTangentRepairIdentityMismatch(rawValue.tangentRepairOutcome, payload);
        if (tangentIdentityMismatch !== undefined) {
          return { state: "IDENTITY_MISMATCH", reason: tangentIdentityMismatch };
        }
        const tangentManifestMismatch = findToolchainManifestIdentityMismatch(rawValue.tangentRepairOutcome, toolchainManifest, precision.toolchainIdentity);
        if (tangentManifestMismatch !== undefined) {
          return { state: "IDENTITY_MISMATCH", reason: tangentManifestMismatch };
        }
        const tangentBindingMismatch = findLogicalOutputIdentityBindingMismatch(rawValue.tangentRepairOutcome, payload, precision.toolchainIdentity, precision.recipeHash);
        if (tangentBindingMismatch !== undefined) {
          return { state: "IDENTITY_MISMATCH", reason: tangentBindingMismatch };
        }
        const tangentCapabilityMismatch = findUnverifiedTangentRegenerationCapability(rawValue.tangentRepairOutcome, toolchainManifest.capabilities);
        if (tangentCapabilityMismatch !== undefined) {
          return { state: "IDENTITY_MISMATCH", reason: tangentCapabilityMismatch };
        }
        return {
          state: "PRECISION_ONLY_OUTCOME",
          preparationResult: fromPreparationResultWire(rawValue.preparation),
          mutationApplied: rawValue.mutationApplied,
          appliedRepairKinds: rawValue.appliedRepairKinds,
          vertexStreamKnowledge: rawValue.vertexStreamKnowledge,
          topologyStage: rawValue.topologyStage,
          ...(rawValue.preservationEvaluation !== undefined ? { preservationEvaluation: rawValue.preservationEvaluation } : {}),
          ...(rawValue.geometryPrecisionOutcome !== undefined ? { geometryPrecisionOutcome: rawValue.geometryPrecisionOutcome } : {}),
          ...(rawValue.geometryAttributeOutcome !== undefined ? { geometryAttributeOutcome: rawValue.geometryAttributeOutcome } : {}),
          ...(rawValue.tangentRepairOutcome !== undefined ? { tangentRepairOutcome: rawValue.tangentRepairOutcome } : {}),
          ...(rawValue.assetSafeCleanupEvidence !== undefined ? { assetSafeCleanupEvidence: rawValue.assetSafeCleanupEvidence } : {}),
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
