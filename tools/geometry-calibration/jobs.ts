/**
 * Job wrappers for the RSP-6G-A harness.
 *
 * Every wrapper drives the REAL production job/worker path (real
 * `node:worker_threads` workers behind `ProcessingJobRunner`): the same
 * `startGltfTransformJob`, `startGeometryPreparationJob`,
 * `startCandidateLadderJob` and `startGltfValidatorJob` production code
 * calls. Nothing is mocked and no production behavior is changed.
 *
 * Timing: `performance.now()` on the host. All timings are DIAGNOSTIC and
 * never part of logical evidence (see `report.ts`).
 *
 * Phase evidence: the candidate worker reports coarse progress events
 * (`PARSING`, `PREPARING`, `SIMPLIFYING`, `QUANTIZING_GEOMETRY`,
 * `REPAIRING_TANGENTS`, `VALIDATING_PRESERVATION`, `CANDIDATE_READY`), each
 * emitted AFTER the phase it names has completed. The harness records the
 * host-observed completion time of each. Anything the worker does not
 * report (preflight, serialization, finer sub-phases) is `NOT_MEASURED`.
 */
import { performance } from "node:perf_hooks";
import { intake, processingJobs } from "./built-packages.ts";
import type { HarnessExecutionBudgets } from "./budgets.ts";
import type { BuiltSource } from "./gltf-source.ts";
import { gltfRootBytes } from "./gltf-source.ts";
import { HarnessSetupError, type AssembledLadder, type PrimitiveTarget } from "./recipes.ts";
import type { geometry } from "./built-packages.ts";

export function createHarnessRunner(): processingJobs.ProcessingJobRunner {
  return new processingJobs.ProcessingJobRunner(intake.createIntakeTrustedWorkerEntrypoints());
}

export interface Timed<T> {
  readonly value: T;
  readonly wallMs: number;
}

export async function timed<T>(work: () => Promise<T>): Promise<Timed<T>> {
  const start = performance.now();
  const value = await work();
  return { value, wallMs: performance.now() - start };
}

type InspectionPayload = Parameters<typeof intake.startGltfTransformJob>[0]["payload"];

export async function inspectSource(input: {
  readonly runner: processingJobs.ProcessingJobRunner;
  readonly source: Pick<BuiltSource, "gltfJson" | "resourceMap">;
  readonly sourceGraphHash: string;
  readonly budgets: HarnessExecutionBudgets;
}): Promise<Timed<intake.GltfTransformJobOutcome>> {
  const payload: InspectionPayload = {
    format: "gltf",
    sourceGraphHash: input.sourceGraphHash,
    gltfJson: input.source.gltfJson,
    resourceMap: input.source.resourceMap,
    geometryAnalysisBudget: {
      maxTriangleCountForDeepTopologyAnalysis: input.budgets.deepAnalysis.maxTriangleCountForDeepTopologyAnalysis,
      maxCumulativeTriangleCountForDeepTopologyAnalysisPerSource: input.budgets.deepAnalysis.maxCumulativeTriangleCountForDeepTopologyAnalysisPerSource,
    },
  };
  return timed(() => intake.startGltfTransformJob({ runner: input.runner, payload, timeoutMs: input.budgets.timeoutMsPerJob }).outcome);
}

export type PrimitiveSemanticsEntry = intake.GltfTransformInspection["geometrySemantics"][number];

/** The inspection's semantic entry for one primitive (matched by structural locator value), or undefined. */
export function findPrimitiveSemantics(outcome: intake.GltfTransformJobOutcome, identity: geometry.GeometryAnalysisIdentity): PrimitiveSemanticsEntry | undefined {
  if (outcome.state !== "INSPECTED") return undefined;
  return outcome.inspection.geometrySemantics.find((entry) => entry.primitiveLocatorValue === identity.primitiveLocatorValue);
}

/**
 * Eligibility evidence bound to the ladder's analysis identity. The
 * inspection report's own identity does not carry the content-selection
 * value the ladder identity carries, and the production readiness check
 * (`identitiesMatch`) compares all four fields exactly, so the harness
 * binds the report's eligibility to the ladder identity explicitly. A test
 * proves the source-graph hash and both locators agree first.
 */
export function bindEligibility(entry: PrimitiveSemanticsEntry, identity: geometry.GeometryAnalysisIdentity): geometry.GeometryPreparationTranslationEligibilityEvidence {
  if (entry.report.identity.sourceGraphHash !== identity.sourceGraphHash || entry.report.identity.primitiveLocatorValue !== identity.primitiveLocatorValue || entry.report.identity.meshLocatorValue !== identity.meshLocatorValue) {
    throw new HarnessSetupError("inspection report identity does not match the ladder identity (source graph hash or locators differ)");
  }
  return { identity, eligibility: entry.report.eligibility };
}

type PreparationPayload = Parameters<typeof intake.startGeometryPreparationJob>[0]["payload"];

export async function prepareTarget(input: {
  readonly runner: processingJobs.ProcessingJobRunner;
  readonly source: Pick<BuiltSource, "gltfJson" | "resourceMap">;
  readonly target: PrimitiveTarget;
  readonly identity: geometry.GeometryAnalysisIdentity;
  readonly eligibility: geometry.GeometryPreparationTranslationEligibilityEvidence | undefined;
  readonly budgets: HarnessExecutionBudgets;
}): Promise<Timed<intake.GeometryPreparationJobOutcome>> {
  const payload: PreparationPayload = {
    format: "gltf",
    gltfJson: input.source.gltfJson,
    resourceMap: input.source.resourceMap,
    primitiveLocator: { meshIndex: input.target.meshIndex, primitiveIndex: input.target.primitiveIndex },
    identity: input.identity,
    maxTriangleCountForDeepAnalysis: input.budgets.deepAnalysis.maxTriangleCountForDeepTopologyAnalysis,
    applyAutoSafeRepairs: true,
    ...(input.eligibility !== undefined ? { translationEligibility: input.eligibility } : {}),
  };
  return timed(() => intake.startGeometryPreparationJob({ runner: input.runner, payload, timeoutMs: input.budgets.timeoutMsPerJob }).outcome);
}

/** One host-observed worker progress event (diagnostic timing only). */
export interface PhaseEvent {
  readonly tier: string;
  readonly phase: string;
  readonly completed: number;
  readonly total: number;
  /** Milliseconds since the ladder run started (host clock). */
  readonly atMs: number;
}

export interface LadderExecution {
  readonly result: intake.CandidateLadderRunResult;
  readonly wallMs: number;
  readonly phaseEvents: readonly PhaseEvent[];
}

export interface LadderExecutionOptions {
  /** When true the worker applies each candidate to its OWN transient Document (validity evidence only; nothing is serialized). Default false. */
  readonly applyToDocument?: boolean;
  /** Override the per-job timeout (M9 uses a tiny value to provoke a real TIMED_OUT). */
  readonly timeoutMsPerTier?: number;
}

/** Builds the shared base payload exactly as a production caller would, from harness-derived budgets. */
export function buildLadderBasePayload(input: {
  readonly source: Pick<BuiltSource, "gltfJson" | "resourceMap">;
  readonly target: PrimitiveTarget;
  readonly assembled: AssembledLadder;
  readonly eligibility: geometry.GeometryPreparationTranslationEligibilityEvidence | undefined;
  readonly budgets: HarnessExecutionBudgets;
  readonly applyToDocument: boolean;
  /** RSP-6G-C DF-1 (policy-mechanics mode only): the exact prepared basis every tier's target was resolved against. Absent for every RSP-6G-A/B run, whose payload is unchanged. */
  readonly expectedPreparedBasis?: { readonly preparedTriangleCount: number };
}): intake.CandidateLadderBasePayload {
  const { assembled, budgets } = input;
  if (assembled.anyPreservationSimplification || assembled.anyPreservationValidation) {
    const missing = assembled.requests.filter((request) => request.preservationSimplification === undefined);
    if (missing.length > 0) {
      throw new HarnessSetupError(`preservation evaluation requires preservation.simplification on EVERY tier (worker payload rule); missing on: ${missing.map((m) => m.tier).join(",")}`);
    }
  }
  return {
    format: "gltf",
    gltfJson: input.source.gltfJson,
    resourceMap: input.source.resourceMap,
    primitiveLocator: { meshIndex: input.target.meshIndex, primitiveIndex: input.target.primitiveIndex },
    maxTriangleCountForDeepAnalysis: budgets.deepAnalysis.maxTriangleCountForDeepTopologyAnalysis,
    applyAutoSafeRepairs: true,
    ...(input.eligibility !== undefined ? { translationEligibility: input.eligibility } : {}),
    domainResourceBudget: budgets.domain,
    ...(assembled.anyPreservationSimplification || assembled.anyPreservationValidation ? { preservationResourceBudget: budgets.preservation } : {}),
    tangentRegeneration: { resourceBudget: budgets.tangent, applyToDocument: input.applyToDocument },
    ...(input.expectedPreparedBasis === undefined ? {} : { expectedPreparedBasis: { preparedTriangleCount: input.expectedPreparedBasis.preparedTriangleCount } }),
  };
}

export async function runLadder(input: {
  readonly runner: processingJobs.ProcessingJobRunner;
  readonly source: Pick<BuiltSource, "gltfJson" | "resourceMap">;
  readonly target: PrimitiveTarget;
  readonly assembled: AssembledLadder;
  readonly eligibility: geometry.GeometryPreparationTranslationEligibilityEvidence | undefined;
  readonly budgets: HarnessExecutionBudgets;
  readonly options?: LadderExecutionOptions;
  /** RSP-6G-C DF-1 (policy-mechanics mode only); see {@link buildLadderBasePayload}. */
  readonly expectedPreparedBasis?: { readonly preparedTriangleCount: number };
}): Promise<LadderExecution> {
  const applyToDocument = input.options?.applyToDocument ?? false;
  const basePayload = buildLadderBasePayload({ ...input, applyToDocument });
  const phaseEvents: PhaseEvent[] = [];
  const start = performance.now();
  const handle = intake.startCandidateLadderJob({
    runner: input.runner,
    ladder: input.assembled.ladder,
    basePayload,
    timeoutMsPerTier: input.options?.timeoutMsPerTier ?? input.budgets.timeoutMsPerJob,
    geometryPrecisionByTier: input.assembled.bindings,
    toolchainManifest: input.assembled.toolchain.manifest,
    ...(input.assembled.anyPrecisionRequested
      ? {
          geometryPrecisionExecution: {
            basisResourceBudget: input.budgets.basis,
            quantizationResourceBudget: input.budgets.quantization,
            applyToDocument,
            ...(input.assembled.anyAttributes ? { attributeResourceBudget: harnessAttributeResourceBudget(input.budgets) } : {}),
          },
        }
      : {}),
    ...(input.assembled.anyAssetSafeCleanup ? { assetSafeCleanupExecution: { resourceBudget: HARNESS_CLEANUP_RESOURCE_BUDGET } } : {}),
    onProgress: (event) => {
      phaseEvents.push({ tier: event.tier, phase: event.childPhase.phase ?? "UNNAMED", completed: event.childPhase.completed, total: event.childPhase.total, atMs: performance.now() - start });
    },
  });
  const result = await handle.outcome;
  return { result, wallMs: performance.now() - start, phaseEvents };
}

/**
 * RSP-6G-B2 (completeness mode only): the orchestration-only attribute
 * quantization execution budget, derived from the same domain limits the rest
 * of the harness budgets use (a harness input, NOT a product default).
 */
export function harnessAttributeResourceBudget(budgets: HarnessExecutionBudgets): { readonly maxVertexCount: number; readonly maxIndexCount: number; readonly maxTexcoordSetCount: number; readonly maxScalarCount: number; readonly maxOutputBufferBytes: number } {
  const v = budgets.domain.maxInputVertexCount;
  const t = budgets.domain.maxInputTriangleCount;
  const scalars = v * 3 + v * 2 * 8;
  return { maxVertexCount: v, maxIndexCount: t * 3, maxTexcoordSetCount: 8, maxScalarCount: scalars, maxOutputBufferBytes: scalars * 4 + 1024 };
}

/** RSP-6G-B1 (completeness mode only): the orchestration-only cleanup execution budget (a harness input, NOT a product default). */
export const HARNESS_CLEANUP_RESOURCE_BUDGET = { maxResourceCount: 100_000, maxHashedBytes: 512 * 1024 * 1024 } as const;

/** Validator input: the root JSON as canonical UTF-8 bytes plus the governed resource map. */
export async function validateSource(input: {
  readonly runner: processingJobs.ProcessingJobRunner;
  readonly source: Pick<BuiltSource, "gltfJson" | "resourceMap">;
  readonly uri: string;
  readonly timeoutMs: number;
}): Promise<Timed<intake.ValidatorJobOutcome>> {
  return timed(
    () =>
      intake.startGltfValidatorJob({
        runner: input.runner,
        rootBytes: gltfRootBytes(input.source.gltfJson),
        format: "gltf",
        uri: input.uri,
        resourceMap: input.source.resourceMap,
        timeoutMs: input.timeoutMs,
      }).outcome,
  );
}
