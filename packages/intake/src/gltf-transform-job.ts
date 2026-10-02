/**
 * RSP-5 prompt §6 step 5 ("glTF-Transform read-only inspection
 * integration"): host-side adapter that runs the glTF-Transform structural
 * inspection through `@retrostage-prep/processing-jobs`'s bounded worker
 * isolation (`gltf-transform-worker.ts` is the actual worker-thread
 * module, selected only by trusted-entrypoint name -- never a raw URL) and
 * validates its result against `@retrostage-prep/inspection`'s own runtime
 * guards before trusting any of it.
 *
 * A worker thread is treated as an untrusted peer, exactly as
 * `@retrostage-prep/processing-jobs`'s own protocol.ts documents: this
 * module re-validates every plain-data value the worker returns with the
 * real `isInspectionXEntry` guards from `@retrostage-prep/inspection`
 * (never simply trusting the worker's own internal use of those same
 * factories) before it is ever handed back to this package's caller as a
 * `GltfTransformInspection`.
 */

import {
  hasConsistentTextureInventory,
  createInspectionDiagnostic,
  isInspectionAnimationClipEntry,
  isInspectionCameraEntry,
  isInspectionImageEntry,
  isInspectionLightEntry,
  isInspectionMaterialEntry,
  isInspectionMeshEntry,
  isInspectionPreservationCoverage,
  isInspectionSceneGraph,
  isInspectionSkinEntry,
  isInspectionTextureEntry,
  type InspectionAnimationClipEntry,
  type InspectionCameraEntry,
  type InspectionDiagnostic,
  type InspectionImageEntry,
  type InspectionLightEntry,
  type InspectionMaterialEntry,
  type InspectionMeshEntry,
  type InspectionPreservationCoverage,
  type InspectionSceneGraph,
  type InspectionSkinEntry,
  type InspectionTextureEntry,
} from "@retrostage-prep/inspection";
import {
  createTrustedWorkerEntrypoints,
  type ProcessingJobFailureInfo,
  type ProcessingJobId,
  type ProcessingJobProgressEvent,
  type ProcessingJobRunner,
  type TrustedWorkerEntrypoints,
} from "@retrostage-prep/processing-jobs";

import {
  isGltfTransformWorkerResult,
  type GltfTransformProjectionCounts,
  type GltfTransformProjectionData,
  type GltfTransformProjectionGeometry,
  type GltfTransformWorkerPayload,
  type PrimitiveGeometrySemanticsEntry,
} from "./gltf-transform-worker-protocol.ts";

/** Registered entrypoint name for the glTF-Transform inspection worker module. Never a raw URL -- see `@retrostage-prep/processing-jobs`'s trusted-worker-entrypoints.ts. */
export const GLTF_TRANSFORM_WORKER_ENTRYPOINT = "gltf-transform" as const;

/** Implementation-owned default, mirroring `DEFAULT_VALIDATOR_JOB_TIMEOUT_MS`'s own precedent: a full in-memory glTF-Transform parse is more expensive than the Khronos validator's own pass, so this default is generous, but still bounded so a hostile/pathological source cannot occupy the single processing-jobs slot indefinitely. */
export const DEFAULT_GLTF_TRANSFORM_JOB_TIMEOUT_MS = 60_000;

/**
 * RSP-6A CORR1 (2026-09-23): the execution-safety default for the
 * bounded, per-primitive deep geometry topology/orientation scan
 * `@retrostage-prep/geometry`'s `analyzeGeometrySemantics` performs
 * inside `gltf-transform-worker.ts`, right alongside this module's own
 * `DEFAULT_GLTF_TRANSFORM_JOB_TIMEOUT_MS` -- the two exist for the same
 * reason (bound how long a single worker-thread job may occupy the
 * shared `processing-jobs` slot) and are deliberately owned in the same
 * place. Applied by `intake-inspection-candidate.ts` when it constructs
 * this job's payload (`geometryAnalysisBudget: input.geometryAnalysisBudget
 * ?? { maxTriangleCountForDeepTopologyAnalysis:
 * DEFAULT_GEOMETRY_DEEP_ANALYSIS_TRIANGLE_BUDGET,
 * maxCumulativeTriangleCountForDeepTopologyAnalysisPerSource:
 * DEFAULT_GEOMETRY_DEEP_ANALYSIS_CUMULATIVE_TRIANGLE_BUDGET_PER_SOURCE }`;
 * see that CORR2 sibling default just below this one), never inside this
 * worker/job pair itself, and never inside `@retrostage-prep/geometry`
 * (that package's own former `DEFAULT_DEEP_TOPOLOGY_TRIANGLE_BUDGET`/
 * `DEFAULT_GEOMETRY_ANALYSIS_RESOURCE_BUDGET` exports were removed --
 * see that package's `constants.ts`/`primitive-input.ts` for why).
 *
 * HONESTY ABOUT WHAT THIS IS AND IS NOT (CORR1-C's explicit requirement):
 *  - This is an EXECUTION-SAFETY bound on one bounded per-primitive
 *    O(triangles) scan (edge-adjacency map, connected components, signed
 *    volume) inside an already-timeout-bounded worker job -- NOT a
 *    supported-asset polygon maximum, NOT a simplification/decimation
 *    target, and NOT a product-facing "this is the biggest mesh Prep
 *    supports" ceiling.
 *  - A primitive above this triangle count still receives every OTHER
 *    RSP-6A evidence category (classification, transform diagnostics,
 *    normal/tangent presence, attribute/material structural evidence,
 *    eligibility reasoning) -- only the specific deep-topology checks that
 *    need full adjacency construction are explicitly reported
 *    `SKIPPED_RESOURCE_LIMIT`, never silently run unbounded or silently
 *    presented as complete.
 *  - History: this default first reused the magnitude the package's own
 *    former default used (500,000), because that magnitude itself was
 *    never the defect CORR1 identified (what was wrong was WHERE the
 *    default lived and HOW it was framed). RSP-6A CORR2 then withdrew the
 *    claim that 500,000 was "comfortably inside" this job's 60s timeout:
 *    no benchmark had measured it, so the number stayed PROVISIONAL.
 *  - RSP-6G-D CALIBRATION (resolves that PROVISIONAL label): the
 *    progressive heavy-source ladder (`pnpm run geometry:calibration:heavy`,
 *    an explicit developer command that is never part of `test` or
 *    `validate`) measured synthetic welded-sphere sources in isolated,
 *    sequential runs on one recorded host class. A single 501,000-triangle
 *    primitive prepared and processed only when the budget was lifted, and
 *    its slowest candidate job then took roughly half of this job's 60s
 *    timeout (the declared x4 timeout headroom was not met); a 200,344-
 *    triangle primitive completed with FULL evidence inside the timeouts
 *    with that headroom. The calibrated ceiling is therefore 200,000: the
 *    largest declared candidate a measured rung supports. It is a
 *    ceiling calibrated on the RSP-6 geometry golden subset's host class,
 *    never raised by calibration, and NOT a supported-asset polygon
 *    maximum. Catalog entry: `rsp6g.geometry.execution.
 *    deepAnalysisTrianglesPerPrimitive` (the catalog carries its tested
 *    candidates, binding rung and the measurement digest; a test keeps the
 *    two numbers equal).
 *  - This is explicitly NOT `@retrostage-prep/preview-babylon`'s
 *    3,000,000-triangle preview-admission budget, and NOT any future
 *    RSP-6B+ simplification-candidate threshold -- three separate
 *    concepts (see RSP-6A CORR1 §6/docs/architecture/
 *    RSP-6A_GEOMETRY_SEMANTICS_ELIGIBILITY.md).
 */
export const DEFAULT_GEOMETRY_DEEP_ANALYSIS_TRIANGLE_BUDGET = 200_000;

/**
 * RSP-6A CORR2 (blocker E): the SOURCE-LEVEL cumulative counterpart to
 * {@link DEFAULT_GEOMETRY_DEEP_ANALYSIS_TRIANGLE_BUDGET}. Independent
 * review found the per-primitive budget above has no overall bound: a
 * source containing many individually-under-limit primitives could
 * still multiply total deep-topology work without limit. This default
 * caps the SUM of triangles actually deep-scanned across every
 * primitive of one source; once exhausted, every remaining primitive's
 * deep topology/orientation evidence deterministically reports
 * `SKIPPED_RESOURCE_LIMIT` rather than continuing to scan (see
 * `gltf-transform-worker.ts`'s `buildPrimitiveGeometrySemantics`, the
 * only place this bound is enforced -- never inside
 * `@retrostage-prep/geometry`, which stays unaware of sibling
 * primitives).
 *
 * RSP-6G-D CALIBRATION (resolves the former PROVISIONAL label): the
 * same progressive heavy-source ladder measured multi-primitive sources.
 * A source of 2,016,000 triangles (20 primitives) -- at or above this
 * ceiling -- completed with FULL evidence inside this job's timeouts with
 * the declared x4 headroom, so the existing 2,000,000 is RETAINED
 * (`UNCHANGED_FROM_EXISTING_WITH_EVIDENCE`): calibration never raises a
 * safety ceiling, and no larger value was tested for retention. It is a
 * ceiling calibrated on the RSP-6 geometry golden subset's host class
 * (catalog entry `rsp6g.geometry.execution.
 * deepAnalysisCumulativeTrianglesPerSource`), NOT a supported-asset
 * polygon maximum, and a test keeps the two numbers equal.
 */
export const DEFAULT_GEOMETRY_DEEP_ANALYSIS_CUMULATIVE_TRIANGLE_BUDGET_PER_SOURCE = 2_000_000;

export interface StartGltfTransformJobInput {
  /** An already-constructed `ProcessingJobRunner` carrying (at least) the `"gltf-transform"` trusted entrypoint -- see {@link createIntakeTrustedWorkerEntrypoints} (validator-job.ts). */
  readonly runner: ProcessingJobRunner;
  readonly payload: GltfTransformWorkerPayload;
  readonly timeoutMs?: number;
  readonly onProgress?: (progress: ProcessingJobProgressEvent) => void;
}

export interface GltfTransformInspection {
  readonly sceneGraph: InspectionSceneGraph;
  readonly meshes: readonly InspectionMeshEntry[];
  readonly materials: readonly InspectionMaterialEntry[];
  readonly textures: readonly InspectionTextureEntry[];
  readonly images: readonly InspectionImageEntry[];
  readonly skins: readonly InspectionSkinEntry[];
  readonly animations: readonly InspectionAnimationClipEntry[];
  readonly cameras: readonly InspectionCameraEntry[];
  readonly lights: readonly InspectionLightEntry[];
  readonly preservationCoverage: InspectionPreservationCoverage;
  readonly counts: GltfTransformProjectionCounts;
  readonly geometry: GltfTransformProjectionGeometry;
  /** CORR1-A/B: this worker's own real, buffer-backed RSP-6A geometry-semantics reports, one per triangle-family primitive -- see `PrimitiveGeometrySemanticsEntry`'s own doc comment (`gltf-transform-worker-protocol.ts`). Re-validated below (`isPrimitiveGeometrySemanticsEntryArray`) exactly like every other worker-produced value in this file. */
  readonly geometrySemantics: readonly PrimitiveGeometrySemanticsEntry[];
}

export type GltfTransformJobOutcome =
  | { readonly state: "INSPECTED"; readonly inspection: GltfTransformInspection; readonly diagnostics: readonly InspectionDiagnostic[] }
  | { readonly state: "BLOCKED_MISSING_REQUIRED_EXTENSION"; readonly extensionName: string; readonly diagnostics: readonly InspectionDiagnostic[] }
  | { readonly state: "READ_FAILED"; readonly diagnostics: readonly InspectionDiagnostic[] }
  | { readonly state: "MALFORMED_WORKER_RESULT"; readonly diagnostics: readonly InspectionDiagnostic[] }
  | { readonly state: "FAILED"; readonly failure: ProcessingJobFailureInfo }
  | { readonly state: "CANCELLED" }
  | { readonly state: "TIMED_OUT"; readonly timeoutMs: number };

export interface GltfTransformJobHandle {
  readonly jobId: ProcessingJobId;
  readonly outcome: Promise<GltfTransformJobOutcome>;
  cancel(): void;
}

function malformedResultDiagnostic(detail: string): InspectionDiagnostic {
  return createInspectionDiagnostic({
    severity: "error",
    code: "GLTF_TRANSFORM:MALFORMED_WORKER_RESULT",
    message: `The gltf-transform worker returned a result that did not match the expected contract: ${detail}`,
    source: "GLTF_TRANSFORM",
  });
}

function isCountsShape(value: unknown): value is GltfTransformProjectionCounts {
  if (typeof value !== "object" || value === null) {
    return false;
  }
  const fields = [
    "resolvedResourceCount",
    "nodeCount",
    "meshCount",
    "primitiveCount",
    "accessorCount",
    "materialCount",
    "textureCount",
    "imageCount",
    "animationCount",
    "animationChannelCount",
    "animationSamplerCount",
    "skinCount",
    "jointCount",
    "morphTargetCount",
  ] as const;
  const candidate = value as Record<string, unknown>;
  return fields.every((field) => typeof candidate[field] === "number" && Number.isInteger(candidate[field]) && candidate[field] >= 0);
}

function isGeometryShape(value: unknown): value is GltfTransformProjectionGeometry {
  if (typeof value !== "object" || value === null) {
    return false;
  }
  const candidate = value as Record<string, unknown>;
  return (
    typeof candidate.vertexCount === "number" &&
    Number.isInteger(candidate.vertexCount) &&
    candidate.vertexCount >= 0 &&
    typeof candidate.triangleCount === "number" &&
    Number.isInteger(candidate.triangleCount) &&
    candidate.triangleCount >= 0
  );
}

/**
 * CORR1-A/B: a shallow-but-real structural check on the worker's own
 * `geometrySemantics` array -- mirrors this file's existing
 * `isCountsShape`/`isGeometryShape` discipline (every worker-produced
 * value is re-validated, never simply trusted). Deliberately shallow on
 * `report`'s own deeply-nested `AnalyzedEvidence`/orientation/eligibility
 * union fields: those are produced by calling
 * `@retrostage-prep/geometry`'s own `analyzeGeometrySemantics` directly
 * (this worker's own trusted, reviewed code, not glTF-Transform's
 * untrusted parse output), so the risk this guard defends against is
 * "the worker_threads message channel corrupted/truncated the value" or
 * "a future edit accidentally returned the wrong shape," not "an
 * adversarial source produced a malformed report" -- a full recursive
 * re-validation of every nested evidence variant would duplicate
 * `@retrostage-prep/geometry`'s own already-typed contract for no
 * additional real safety margin.
 */
function isPrimitiveGeometrySemanticsEntryArray(value: unknown): value is readonly PrimitiveGeometrySemanticsEntry[] {
  if (!Array.isArray(value)) {
    return false;
  }
  return value.every((entry) => {
    if (typeof entry !== "object" || entry === null) {
      return false;
    }
    const candidate = entry as Record<string, unknown>;
    if (typeof candidate.primitiveLocatorValue !== "string" || candidate.primitiveLocatorValue.length === 0) {
      return false;
    }
    if (typeof candidate.meshLocatorValue !== "string" || candidate.meshLocatorValue.length === 0) {
      return false;
    }
    if (typeof candidate.report !== "object" || candidate.report === null) {
      return false;
    }
    const report = candidate.report as Record<string, unknown>;
    return (
      typeof report.analysisVersion === "string" &&
      typeof report.identity === "object" &&
      report.identity !== null &&
      typeof report.classification === "object" &&
      report.classification !== null &&
      typeof report.metrics === "object" &&
      report.metrics !== null &&
      typeof report.orientation === "object" &&
      report.orientation !== null &&
      typeof report.eligibility === "object" &&
      report.eligibility !== null &&
      Array.isArray(report.diagnostics)
    );
  });
}

/** Re-validates a worker-produced projection against `@retrostage-prep/inspection`'s own runtime guards -- see this module's doc comment for why the worker is never simply trusted. */
function validateProjection(projection: GltfTransformProjectionData, sourceGraphHash: string): GltfTransformInspection | undefined {
  if (!isInspectionSceneGraph(projection.sceneGraph)) {
    return undefined;
  }
  if (!Array.isArray(projection.meshes) || !projection.meshes.every((m) => isInspectionMeshEntry(m))) {
    return undefined;
  }
  if (!Array.isArray(projection.materials) || !projection.materials.every((m) => isInspectionMaterialEntry(m))) {
    return undefined;
  }
  if (!Array.isArray(projection.textures) || !projection.textures.every((t) => isInspectionTextureEntry(t))) {
    return undefined;
  }
  if (!Array.isArray(projection.images) || !projection.images.every((i) => isInspectionImageEntry(i))) {
    return undefined;
  }
  if (!Array.isArray(projection.skins) || !projection.skins.every((s) => isInspectionSkinEntry(s))) {
    return undefined;
  }
  if (!Array.isArray(projection.animations) || !projection.animations.every((a) => isInspectionAnimationClipEntry(a))) {
    return undefined;
  }
  if (!Array.isArray(projection.cameras) || !projection.cameras.every((c) => isInspectionCameraEntry(c))) {
    return undefined;
  }
  if (!Array.isArray(projection.lights) || !projection.lights.every((l) => isInspectionLightEntry(l))) {
    return undefined;
  }
  if (!isInspectionPreservationCoverage(projection.preservationCoverage)) {
    return undefined;
  }
  if (!isCountsShape(projection.counts) || !isGeometryShape(projection.geometry)) {
    return undefined;
  }
  if (!isPrimitiveGeometrySemanticsEntryArray(projection.geometrySemantics)) {
    return undefined;
  }
  if (projection.images.length !== projection.counts.imageCount || projection.textures.length !== projection.counts.textureCount ||
      !hasConsistentTextureInventory(sourceGraphHash, projection.images, projection.textures, projection.materials)) return undefined;
  return {
    sceneGraph: projection.sceneGraph,
    meshes: projection.meshes,
    materials: projection.materials,
    textures: projection.textures,
    images: projection.images,
    skins: projection.skins,
    animations: projection.animations,
    cameras: projection.cameras,
    lights: projection.lights,
    preservationCoverage: projection.preservationCoverage,
    counts: projection.counts,
    geometry: projection.geometry,
    geometrySemantics: projection.geometrySemantics,
  };
}

function translateProjectionDiagnostics(projection: GltfTransformProjectionData): InspectionDiagnostic[] {
  return projection.diagnostics.map((d) =>
    createInspectionDiagnostic({ severity: "info", code: d.code, message: d.message, source: "GLTF_TRANSFORM" }),
  );
}

/**
 * Starts one glTF-Transform structural-inspection job through the given
 * (already constructed, trusted-entrypoint-bound) `ProcessingJobRunner`
 * and validates its outcome. Never touches the filesystem itself -- every
 * byte is already in `input.payload`.
 */
export function startGltfTransformJob(input: StartGltfTransformJobInput): GltfTransformJobHandle {
  const rawHandle = input.runner.startJob({
    workerEntrypoint: GLTF_TRANSFORM_WORKER_ENTRYPOINT,
    payload: input.payload,
    resourceBudget: { timeoutMs: input.timeoutMs ?? DEFAULT_GLTF_TRANSFORM_JOB_TIMEOUT_MS },
    ...(input.onProgress !== undefined ? { onProgress: input.onProgress } : {}),
  });

  const outcome = rawHandle.outcome.then((rawOutcome): GltfTransformJobOutcome => {
    switch (rawOutcome.state) {
      case "SUCCEEDED": {
        const rawValue: unknown = rawOutcome.result.value;
        if (!isGltfTransformWorkerResult(rawValue)) {
          return { state: "MALFORMED_WORKER_RESULT", diagnostics: [malformedResultDiagnostic("unrecognized outcome envelope.")] };
        }
        if (rawValue.outcome === "BLOCKED_MISSING_REQUIRED_EXTENSION") {
          return {
            state: "BLOCKED_MISSING_REQUIRED_EXTENSION",
            extensionName: rawValue.extensionName,
            diagnostics: [
              createInspectionDiagnostic({
                severity: "error",
                code: "GLTF_TRANSFORM:MISSING_REQUIRED_EXTENSION",
                message: `Source declares "${rawValue.extensionName}" in extensionsRequired, which glTF-Transform cannot read without an admitted extension/decoder capability.`,
                source: "GLTF_TRANSFORM",
              }),
            ],
          };
        }
        if (rawValue.outcome === "READ_FAILED") {
          return {
            state: "READ_FAILED",
            diagnostics: [
              createInspectionDiagnostic({
                severity: "error",
                code: "GLTF_TRANSFORM:READ_FAILED",
                message: `glTF-Transform could not read this source: ${rawValue.reason}`,
                source: "GLTF_TRANSFORM",
              }),
            ],
          };
        }
        const projection = rawValue.projection;
        const inspection = validateProjection(projection, input.payload.sourceGraphHash);
        if (!inspection) {
          return { state: "MALFORMED_WORKER_RESULT", diagnostics: [malformedResultDiagnostic("projection failed @retrostage-prep/inspection runtime validation.")] };
        }
        return { state: "INSPECTED", inspection, diagnostics: translateProjectionDiagnostics(projection) };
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

// Re-exported here only so `validator-job.ts`'s `createIntakeTrustedWorkerEntrypoints`
// can register this worker's URL without this module needing to import
// anything back from validator-job.ts (avoids a circular import).
export function gltfTransformWorkerEntrypointUrl(): URL {
  return new URL(import.meta.url.endsWith(".ts") ? "./gltf-transform-worker.ts" : "./gltf-transform-worker.js", import.meta.url);
}

// Exported only to keep `createTrustedWorkerEntrypoints` importable from a
// single place if a future caller wants a gltf-transform-only registry
// (e.g. a focused test) without pulling in the validator worker too.
export function createGltfTransformOnlyTrustedWorkerEntrypoints(): TrustedWorkerEntrypoints {
  return createTrustedWorkerEntrypoints({
    [GLTF_TRANSFORM_WORKER_ENTRYPOINT]: gltfTransformWorkerEntrypointUrl(),
  });
}
