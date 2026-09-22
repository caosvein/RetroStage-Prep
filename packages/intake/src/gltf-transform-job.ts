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
} from "./gltf-transform-worker-protocol.ts";

/** Registered entrypoint name for the glTF-Transform inspection worker module. Never a raw URL -- see `@retrostage-prep/processing-jobs`'s trusted-worker-entrypoints.ts. */
export const GLTF_TRANSFORM_WORKER_ENTRYPOINT = "gltf-transform" as const;

/** Implementation-owned default, mirroring `DEFAULT_VALIDATOR_JOB_TIMEOUT_MS`'s own precedent: a full in-memory glTF-Transform parse is more expensive than the Khronos validator's own pass, so this default is generous, but still bounded so a hostile/pathological source cannot occupy the single processing-jobs slot indefinitely. */
export const DEFAULT_GLTF_TRANSFORM_JOB_TIMEOUT_MS = 60_000;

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
