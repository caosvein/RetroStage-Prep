/**
 * RSP-5 prompt §6 step 5 ("glTF-Transform read-only inspection
 * integration"): shared, side-effect-free wire contract between
 * `gltf-transform-worker.ts` (the actual worker-thread entry point, which
 * calls `runProcessingWorker()` at module load and therefore can NEVER be
 * imported as an ordinary value module by host code -- see that module's
 * own doc comment) and `gltf-transform-job.ts` (host-side code that
 * starts the job and must validate its result). Mirrors
 * `validator-worker-protocol.ts`'s own split, and
 * `@retrostage-prep/processing-jobs`'s protocol.ts precedent: the wire
 * shape and its runtime guards live in a plain data module, separate from
 * anything that has a load-time side effect.
 *
 * The worker never receives raw filesystem access or a network capability
 * -- only already-admitted bytes (`glbBytes`) or an already-parsed root
 * JSON object (`gltfJson`, produced by `preflight.ts`) plus an
 * already-resolved, already-governed external-resource map
 * (`resourceMap`, produced by `resource-graph.ts`), exactly mirroring
 * `validator-worker-protocol.ts`'s own trust boundary.
 */

/**
 * CORR1-C: the execution-safety budget for RSP-6A's optional deep
 * geometry topology/orientation scan, expressed on the wire so the
 * TRUSTED CALLER (`gltf-transform-job.ts`'s `startGltfTransformJob`, or a
 * test constructing a payload directly) decides it -- this worker module
 * never owns or invents a default of its own. Structurally identical to
 * `@retrostage-prep/geometry`'s own `GeometryAnalysisResourceBudget`, but
 * declared independently here (rather than imported) so this wire-
 * protocol module's own runtime guard (`isGeometryAnalysisBudgetWire`)
 * stays a plain, dependency-light structural check, exactly like every
 * other guard in this file.
 */
export interface GeometryAnalysisBudgetWire {
  readonly maxTriangleCountForDeepTopologyAnalysis: number;
  /**
   * CORR2 (blocker E): a SOURCE-LEVEL cumulative bound on top of the
   * per-primitive bound above -- independent review correctly found that
   * a source containing many individually-under-limit primitives could
   * multiply deep-analysis work without any overall bound. This is the
   * trusted orchestration layer's own cumulative-work ceiling
   * (`gltf-transform-worker.ts`'s `buildPrimitiveGeometrySemantics`
   * enforces it across one source's whole primitive list, never inside
   * `@retrostage-prep/geometry` itself, which stays a single-primitive,
   * unaware-of-siblings pure function -- it does not become a second
   * generic job scheduler). Once this many triangles have already been
   * deep-scanned for one source, every remaining primitive's deep
   * topology/orientation evidence deterministically reports
   * `SKIPPED_RESOURCE_LIMIT` -- its cheap structural evidence
   * (classification, transforms, attributes) is unaffected, and the
   * overall glTF-Transform job still reaches `INSPECTED`, never failing
   * outright merely because optional deep RSP-6A diagnostics became too
   * expensive for one large source.
   */
  readonly maxCumulativeTriangleCountForDeepTopologyAnalysisPerSource: number;
}

export interface GltfTransformWorkerPayloadGlb {
  readonly format: "glb";
  readonly sourceGraphHash: string;
  /** The complete GLB container bytes, already admitted by `preflight.ts`'s bounded read. */
  readonly glbBytes: Uint8Array;
  /** The already-parsed GLB JSON chunk (same object `preflight.ts` produced), used for raw-declared-JSON cross-checks (e.g. per-material extension flags, `extensionsUsed`) that glTF-Transform's own merged object model cannot answer precisely -- never re-parsed from `glbBytes` by this worker. */
  readonly gltfJson: Record<string, unknown>;
  /** Same governed external resources as a .gltf root; omitted only for self-contained GLB callers. */
  readonly resourceMap?: Readonly<Record<string, Uint8Array>>;
  /** CORR1-A/B/C: always supplied by `startGltfTransformJob` before this payload ever reaches the worker -- see {@link GeometryAnalysisBudgetWire}'s own doc comment. */
  readonly geometryAnalysisBudget: GeometryAnalysisBudgetWire;
}

export interface GltfTransformWorkerPayloadGltf {
  readonly format: "gltf";
  readonly sourceGraphHash: string;
  /** The already-parsed root `.gltf` JSON object (same object `preflight.ts` produced). */
  readonly gltfJson: Record<string, unknown>;
  /** Governed external-resource map: declared URI -> already-resolved, already-bounded bytes, built entirely by trusted host code from `resource-graph.ts`'s containment-checked resolution -- the worker never resolves a URI against anything else. */
  readonly resourceMap: Readonly<Record<string, Uint8Array>>;
  /** CORR1-A/B/C: see {@link GltfTransformWorkerPayloadGlb.geometryAnalysisBudget}'s own doc comment. */
  readonly geometryAnalysisBudget: GeometryAnalysisBudgetWire;
}

export type GltfTransformWorkerPayload = GltfTransformWorkerPayloadGlb | GltfTransformWorkerPayloadGltf;

export function isGeometryAnalysisBudgetWire(value: unknown): value is GeometryAnalysisBudgetWire {
  if (typeof value !== "object" || value === null) {
    return false;
  }
  const candidate = value as Record<string, unknown>;
  return (
    typeof candidate.maxTriangleCountForDeepTopologyAnalysis === "number" &&
    Number.isFinite(candidate.maxTriangleCountForDeepTopologyAnalysis) &&
    candidate.maxTriangleCountForDeepTopologyAnalysis > 0 &&
    typeof candidate.maxCumulativeTriangleCountForDeepTopologyAnalysisPerSource === "number" &&
    Number.isFinite(candidate.maxCumulativeTriangleCountForDeepTopologyAnalysisPerSource) &&
    candidate.maxCumulativeTriangleCountForDeepTopologyAnalysisPerSource > 0
  );
}

/**
 * The worker's structural-projection result: every plain-data
 * `@retrostage-prep/inspection` entry this read-only pass could safely
 * derive. Deliberately does NOT include `containerEvidence`, `resources`,
 * or `extensionUsage` -- those are produced by `preflight.ts`,
 * `resource-graph.ts`, and `extension-gate.ts` respectively, upstream of
 * (and independent from) this worker; assembling the complete
 * `InspectionResult` by combining all of them is the future
 * `IntakeInspectionCandidate` orchestration's job (RSP-5 prompt §6 step
 * 7), not this worker's.
 *
 * `textures`/`images` were left empty through CORR1's earlier milestones
 * (documented limitation, not a silent omission): glTF-Transform's
 * `Texture` class merges glTF's separate `textures[]`/`images[]`/
 * `samplers[]` arrays into one object per unique image, so
 * `Root.listTextures()` does not reliably correspond, index-for-index, to
 * either declared array (empirically confirmed against the installed
 * `@gltf-transform/core` version: a fixture with 3 declared `textures[]`,
 * two sharing one declared `source` image, produced
 * `Root.listTextures().length === 2`; `Root.listImages()` does not exist
 * as a method at all) -- and `InspectionStructuralLocator`'s locator
 * scheme requires an exact declared-array structural position, never a
 * guessed or re-derived one.
 *
 * CORR1's textures/images population correction (2026-09-19) resolves
 * this: `gltf-transform-worker.ts`'s `buildTextures`/`buildImages`
 * functions populate both arrays by reading `gltfJson.textures[]`/
 * `gltfJson.images[]` directly, by true declared array index, never
 * through `Root.listTextures()`/a nonexistent `listImages()`. Texture/
 * image sharing (RSP-5 prompt Part I §18-19) falls out for free this way
 * -- two declared textures referencing the same declared image index
 * naturally resolve to the same `imageId`, with no dedup logic of the
 * worker's own required. `InspectionImageEntry`'s two mandatory fields,
 * `mimeType`/`byteLength`, are populated at `VALIDATED` confidence for a
 * bufferView-embedded or `data:`-URI-embedded image (trusting the
 * Khronos-Validator-confirmed declared `bufferViews[].byteLength`, or a
 * `data:` URI's own real decoded byte length, both safe specifically
 * because this worker only ever runs after CORR1's validator-admission-
 * gate correction has confirmed zero blocking validator errors for this
 * exact source). External GLB and glTF images use the same admitted map.
 * An uncharacterized image produces a diagnostic; the host rejects a
 * projection with omitted image entries, so it cannot become INSPECTED.
 * `dimensions`/`hasAlpha` remain genuinely
 * unset for every image: deriving them needs real image decoding, which
 * this worker still never performs (RSP-5 prompt §21's "no unreviewed
 * decoder" prohibition).
 */
import type { GeometrySemanticReport } from "@retrostage-prep/geometry";

export interface GltfTransformProjectionCounts {
  readonly resolvedResourceCount: number;
  readonly nodeCount: number;
  readonly meshCount: number;
  readonly primitiveCount: number;
  readonly accessorCount: number;
  readonly materialCount: number;
  readonly textureCount: number;
  readonly imageCount: number;
  readonly animationCount: number;
  readonly animationChannelCount: number;
  readonly animationSamplerCount: number;
  readonly skinCount: number;
  readonly jointCount: number;
  readonly morphTargetCount: number;
}

export interface GltfTransformProjectionGeometry {
  readonly vertexCount: number;
  readonly triangleCount: number;
}

/** Plain-data diagnostic evidence this worker itself could not express as an `InspectionDiagnostic` without importing `@retrostage-prep/inspection`'s factory into the worker thread's own module graph unnecessarily; kept as plain strings and converted to real `InspectionDiagnostic` values host-side, in `gltf-transform-job.ts`, exactly mirroring how `validator-worker.ts` returns a raw `report: unknown` for host-side `translateValidatorReport` to normalize. */
export interface GltfTransformProjectionDiagnostic {
  readonly code: string;
  readonly message: string;
}

/**
 * CORR1-B: one primitive's real, buffer-backed (or, when no raw buffers
 * were available for that primitive, honestly `UNAVAILABLE`-marked)
 * `@retrostage-prep/geometry` `GeometrySemanticReport`, tied back to the
 * exact primitive/mesh it was computed for via the SAME
 * `InspectionStructuralLocator.value` strings `meshes[].primitives[].primitiveId`/
 * `meshId` already carry -- never a second, independently-derived
 * identity scheme. `report` is real, plain, structured-clone-serializable
 * Prep data (see `@retrostage-prep/geometry`'s own package doc comment
 * and `geometry-semantics.test.ts`'s CORR1 serializability proof) -- this
 * worker computes it directly, inside this same bounded worker_threads
 * execution, using the real glTF-Transform accessor data it already has
 * in memory (see `gltf-transform-worker.ts`'s
 * `buildPrimitiveGeometrySemantics`) -- it is never recomputed, and the
 * raw buffers behind it never leave this worker thread.
 */
export interface PrimitiveGeometrySemanticsEntry {
  readonly primitiveLocatorValue: string;
  readonly meshLocatorValue: string;
  readonly report: GeometrySemanticReport;
}

export interface GltfTransformProjectionData {
  /** Plain-data payload for `createInspectionSceneGraph` (scenes + nodes), already built by the worker using `@retrostage-prep/inspection`'s own factories -- see this module's doc comment for why the worker is trusted to import that package (pure data, no parser/filesystem/Babylon). */
  readonly sceneGraph: unknown;
  readonly meshes: readonly unknown[];
  readonly materials: readonly unknown[];
  /** Populated by `buildTextures` (CORR1's textures/images population correction, 2026-09-19) -- see this interface's doc comment. */
  readonly textures: readonly unknown[];
  /** Populated by `buildImages`, possibly omitting a declared image this worker cannot safely characterize (CORR1's textures/images population correction, 2026-09-19) -- see this interface's doc comment. */
  readonly images: readonly unknown[];
  readonly skins: readonly unknown[];
  readonly animations: readonly unknown[];
  readonly cameras: readonly unknown[];
  /** Always empty this pass: `KHR_lights_punctual` is not among the zero extension classes this worker registers (see `gltf-transform-worker.ts`'s doc comment) -- a `diagnostics` entry records when the source's raw `extensionsUsed` declares it anyway, so an empty array is never mistaken for "no lights in source." */
  readonly lights: readonly unknown[];
  readonly preservationCoverage: unknown;
  readonly counts: GltfTransformProjectionCounts;
  readonly geometry: GltfTransformProjectionGeometry;
  /** CORR1-A/B: one entry per triangle-family primitive this worker could build a `GeometryAnalysisInput` for -- see {@link PrimitiveGeometrySemanticsEntry}'s own doc comment. */
  readonly geometrySemantics: readonly PrimitiveGeometrySemanticsEntry[];
  readonly diagnostics: readonly GltfTransformProjectionDiagnostic[];
}

export type GltfTransformWorkerResult =
  | { readonly outcome: "INSPECTED"; readonly projection: GltfTransformProjectionData }
  | { readonly outcome: "BLOCKED_MISSING_REQUIRED_EXTENSION"; readonly extensionName: string }
  | { readonly outcome: "READ_FAILED"; readonly reason: string };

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

export function isGltfTransformWorkerPayload(value: unknown): value is GltfTransformWorkerPayload {
  if (!isPlainRecord(value)) {
    return false;
  }
  if (!isNonEmptyString(value.sourceGraphHash) || !isPlainRecord(value.gltfJson)) {
    return false;
  }
  // CORR1-C: every payload this worker accepts must already carry its own
  // execution-safety geometry-analysis budget -- see
  // GeometryAnalysisBudgetWire's own doc comment for why this worker never
  // falls back to a default of its own.
  if (!isGeometryAnalysisBudgetWire(value.geometryAnalysisBudget)) {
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

export function isGltfTransformWorkerResult(value: unknown): value is GltfTransformWorkerResult {
  if (!isPlainRecord(value)) {
    return false;
  }
  if (value.outcome === "INSPECTED") {
    return isPlainRecord(value.projection);
  }
  if (value.outcome === "BLOCKED_MISSING_REQUIRED_EXTENSION") {
    return isNonEmptyString(value.extensionName);
  }
  if (value.outcome === "READ_FAILED") {
    return typeof value.reason === "string";
  }
  return false;
}
