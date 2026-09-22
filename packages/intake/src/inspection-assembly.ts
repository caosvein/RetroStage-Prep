/**
 * RSP-5 prompt §6 step 6 ("immutable `InspectionResult` assembly"): the
 * pure, host-side function that combines every upstream intake stage's
 * already-produced, already-normalized evidence -- preflight, resource-graph
 * resolution, extension classification, Khronos-validator diagnostics, and
 * glTF-Transform's structural projection -- into exactly one immutable
 * `@retrostage-prep/inspection` `InspectionResult`.
 *
 * This module does NOT itself run preflight, resolve resources, start a
 * validator/gltf-transform job, decide timeouts, or handle cancellation --
 * that orchestration (RSP-5 prompt §6 step 7) is `IntakeInspectionCandidate`,
 * a separate, later increment (see this package's `index.ts` module doc
 * comment). `assembleInspectionResult` is deliberately callable with only
 * plain, already-available data so it can be unit-tested without a worker
 * thread, a `ProcessingJobRunner`, or any I/O of its own.
 *
 * DEGRADED-INPUT POLICY (documented, not a silent gap): the glTF-Transform
 * structural pass is the only stage that can fail to complete for reasons
 * unrelated to whether the source is admissible at all (a hostile timeout,
 * a worker crash, a required-but-unadmitted extension) -- `preflight` and
 * `resourceGraph` are REQUIRED inputs precisely because an
 * `IntakeInspectionCandidate` orchestrator only ever reaches this function
 * after both already succeeded. When `gltfTransformInspection` is absent,
 * this function produces a valid but incomplete `InspectionResult`: the
 * scene graph and every per-entity inventory are empty arrays, preservation
 * coverage reports every governed feature as `false`, and geometry/most
 * structural counts are tagged `UNKNOWN_OR_UNSAFE` rather than fabricated --
 * plus one explicit `InspectionDiagnostic` recording that no full-parse
 * structural data was available, so a caller can never mistake "we could
 * not inspect this" for "this source genuinely has none of these features"
 * (mirrors `gltf-transform-worker.ts`'s own textures/images/lights
 * diagnostic precedent). CORR1 blocker #5 (2026-09-18) additionally
 * stamps every result's own `structuralInspectionComplete` boolean
 * (`true` requires a supplied projection, complete image/texture counts,
 * and all declared resources resolved) --
 * a second, machine-checkable signal alongside the diagnostic, so a
 * degraded result can never be mistaken for a complete one by a caller
 * that does not scan `diagnostics` for a specific code. A handful of coarse counts (node/mesh/material/
 * texture/image/animation/skin/accessor array lengths) are still populated
 * at `DECLARED_ONLY` confidence in the degraded path, read directly from
 * the root glTF JSON's own top-level arrays -- counts that require nested
 * traversal (primitives per mesh, channels/samplers per animation, joints
 * per skin, morph targets) are NOT approximated here and are tagged
 * `UNKNOWN_OR_UNSAFE` instead, to avoid silently re-implementing a second,
 * unvalidated partial parser alongside glTF-Transform's own full parse.
 *
 * `containerEvidence.extensionMismatch` is computed here (not in
 * `preflight.ts`, which never receives or needs the caller's original file
 * extension for its own byte-level decisions -- see that module's doc
 * comment) by comparing `rootFilePath`'s extension against
 * `preflight.detectedFormat`, per RSP-5 prompt §12.
 */

import { extname } from "node:path";

import {
  ASSET_SEMANTICS_NORMALIZATION_VERSION,
  PRESERVATION_FEATURES,
  type PreservationFeature,
} from "@retrostage-prep/asset-semantics";
import {
  createConfidenceTagged,
  createConfidenceTaggedCount,
  createConfidenceTaggedNonNegativeNumber,
  createInspectionContainerEvidence,
  createInspectionDiagnostic,
  createInspectionPreservationCoverage,
  createInspectionResourceBudgetEstimate,
  createInspectionResult,
  createInspectionSceneGraph,
  type ConfidenceTagged,
  type InspectionDetectedFormat,
  type InspectionDiagnostic,
  type InspectionResult,
} from "@retrostage-prep/inspection";

import { classifySourceExtensions } from "./extension-gate.ts";
import type { GltfTransformInspection } from "./gltf-transform-job.ts";
import type { IntakePreflightResult } from "./preflight.ts";
import type { GltfResourceGraphResolution } from "./resource-graph.ts";

/** Narrowed preflight shape this function requires: only the `ADMITTED_FOR_FULL_INSPECTION` branch of `IntakePreflightResult` carries the parsed JSON and byte evidence assembly needs. An orchestrator must have already narrowed to this branch (any `BLOCKED_*`/`RESOURCE_MISSING` preflight outcome never reaches assembly -- there is no source to inspect). */
export type AdmittedIntakePreflightResult = Extract<IntakePreflightResult, { readonly kind: "ADMITTED_FOR_FULL_INSPECTION" }>;

export interface AssembleInspectionResultInput {
  /** The exact path the root container was read from -- used only for the `containerEvidence.extensionMismatch` check (§12); never re-read from disk here. */
  readonly rootFilePath: string;
  readonly preflight: AdmittedIntakePreflightResult;
  readonly resourceGraph: GltfResourceGraphResolution;
  /** Already-normalized `InspectionDiagnostic`s from a completed Khronos-validator job (e.g. `translateValidatorReport`'s output for a `SUCCEEDED` outcome). An orchestrator is responsible for turning a non-`SUCCEEDED` `ValidatorJobOutcome` into whatever diagnostics (if any) it wants recorded here -- this function does not interpret job-runner outcomes itself. */
  readonly validatorDiagnostics: readonly InspectionDiagnostic[];
  /** Present only when the glTF-Transform job reached `INSPECTED`. Absent for every other `GltfTransformJobOutcome` state -- see this module's doc comment for the resulting degraded-but-honest `InspectionResult` shape. */
  readonly gltfTransformInspection?: GltfTransformInspection;
  /** Already-normalized `InspectionDiagnostic`s from the glTF-Transform job outcome (e.g. its `diagnostics` field for `INSPECTED`/`READ_FAILED`/`BLOCKED_MISSING_REQUIRED_EXTENSION`/`MALFORMED_WORKER_RESULT`, or an orchestrator-synthesized entry for `FAILED`/`CANCELLED`/`TIMED_OUT`, which carry no `diagnostics` field of their own). */
  readonly gltfTransformDiagnostics: readonly InspectionDiagnostic[];
}

function isNonEmptyTrimmedString(value: unknown): value is string {
  return typeof value === "string" && value.length > 0 && value === value.trim();
}

const EXPECTED_ROOT_EXTENSION: Readonly<Record<InspectionDetectedFormat, string>> = {
  GLB: ".glb",
  GLTF: ".gltf",
};

/** RSP-5 prompt §12: "Extension alone is not proof" -- but a *mismatch* between the declared extension and the content-detected format is itself recorded evidence. Purely syntactic; never re-reads the file. */
function computeExtensionMismatch(rootFilePath: string, detectedFormat: InspectionDetectedFormat): boolean {
  return extname(rootFilePath).toLowerCase() !== EXPECTED_ROOT_EXTENSION[detectedFormat];
}

function declaredArrayCount(gltfJson: Record<string, unknown>, field: string): ConfidenceTagged<number> {
  const value = gltfJson[field];
  return createConfidenceTaggedCount({
    value: Array.isArray(value) ? value.length : 0,
    confidence: "DECLARED_ONLY",
  });
}

function unknownCount(): ConfidenceTagged<number> {
  return createConfidenceTaggedCount({ value: 0, confidence: "UNKNOWN_OR_UNSAFE" });
}

/**
 * RSP-5 correction (04_CLAUDE_RSP5_IMPORT_AND_UI_CORRECTION.md §3):
 * conservative, versioned aggregate texture pixel cost, computed only
 * from evidence this pass actually has -- never a blanket
 * `UNKNOWN_OR_UNSAFE` regardless of content (the confirmed CORR2
 * regression this correction fixes; see
 * `@retrostage-prep/inspection`'s `resource-budget.ts` "MODEL VERSION
 * HISTORY" doc comment for the full before/after story).
 *
 * - No glTF-Transform projection at all (degraded path): still unknown --
 *   there is no image evidence of any kind to reason from.
 * - A real projection with zero images: a `VALIDATED`-confidence zero. A
 *   verified absence of images is a known fact, not a guess.
 * - A real projection with one or more images, and EVERY one of them has
 *   a real, header-parsed `dimensions` value (see
 *   `gltf-transform-worker.ts`'s `buildImages` and
 *   `image-header-dimensions.ts`): the sum of width*height across all of
 *   them, `HEADER_DERIVED` -- overflow-checked at every accumulation step
 *   via `Number.isSafeInteger`; an overflow is itself treated as "cannot
 *   safely bound this", never a silently wrapped or truncated total.
 * - A real projection with at least one CHARACTERIZED image (mimeType/
 *   byteLength known -- otherwise it would already be omitted from
 *   `images[]` entirely, per `buildImages`'s own documented omission
 *   policy) whose pixel DIMENSIONS specifically could not be
 *   bounded-header-parsed (an unsupported image format, or a truncated/
 *   malformed header): still `UNKNOWN_OR_UNSAFE`. A missing or unreadable
 *   declared image's dimensions are never silently treated as
 *   contributing zero pixels.
 */
function computeAggregateTexturePixelCount(
  gltfTransformInspection: GltfTransformInspection | undefined,
): ConfidenceTagged<number> {
  if (gltfTransformInspection === undefined) {
    return unknownCount();
  }
  const images = gltfTransformInspection.images;
  if (images.length === 0) {
    return createConfidenceTaggedCount({ value: 0, confidence: "VALIDATED" });
  }
  let total = 0;
  for (const image of images) {
    const dimensions = image.dimensions;
    if (dimensions === undefined) {
      return unknownCount();
    }
    const pixels = dimensions.value.width * dimensions.value.height;
    if (!Number.isSafeInteger(pixels) || !Number.isSafeInteger(total + pixels)) {
      return unknownCount();
    }
    total += pixels;
  }
  return createConfidenceTaggedCount({ value: total, confidence: "HEADER_DERIVED" });
}

/**
 * Rough, implementation-owned, deliberately-labeled-as-a-guess bytes-per-
 * vertex figure for the `estimatedPreviewWorkingSetBytes` heuristic below
 * (position + normal + uv as float32: (3 + 3 + 2) * 4 bytes) -- no
 * canonical RSP source names a specific figure (matches
 * `preflight.ts`'s `DEFAULT_INTAKE_PREFLIGHT_BUDGET` precedent for
 * implementation-owned constants). Deliberately excludes vertex color/
 * tangent/joints-weights/morph-target contributions and all texture
 * memory (§14: never present an estimate as measured truth) -- this is a
 * floor, not a claimed upper bound, and is always tagged
 * `UNKNOWN_OR_UNSAFE`, never a higher confidence level.
 */
const ESTIMATED_PREVIEW_BYTES_PER_VERTEX = 32;

function degradedPreservationCoverageDiagnostic(): InspectionDiagnostic {
  return createInspectionDiagnostic({
    severity: "info",
    code: "GLTF_TRANSFORM:NO_STRUCTURAL_DATA",
    message:
      "No glTF-Transform structural projection was available when this InspectionResult was assembled, so sceneGraph/meshes/materials/textures/images/skins/animations/cameras/lights are empty and preservationCoverage reports every governed feature as false. This is an absence of inspection evidence, not confirmation that the source lacks these features.",
    source: "GLTF_TRANSFORM",
  });
}

/**
 * Combines every already-produced intake stage's evidence into one
 * immutable, `@retrostage-prep/inspection`-validated `InspectionResult`.
 * Pure and synchronous: performs no I/O and starts no job of its own.
 */
export function assembleInspectionResult(input: AssembleInspectionResultInput): InspectionResult {
  const { preflight, resourceGraph, gltfTransformInspection } = input;
  const gltfJson = preflight.gltfJson;

  const containerEvidence = createInspectionContainerEvidence({
    detectedFormat: preflight.detectedFormat,
    formatVersion: createConfidenceTagged(
      { value: preflight.declaredAssetVersion, confidence: "DECLARED_ONLY" },
      isNonEmptyTrimmedString,
    ),
    extensionMismatch: computeExtensionMismatch(input.rootFilePath, preflight.detectedFormat),
  });

  const extensionUsage = classifySourceExtensions(gltfJson);

  const resolvedResourceCountValue =
    1 /* root */ + new Set(resourceGraph.resourceBytesByDeclaredUri.values()).size;
  const totalResolvedSourceBytesValue =
    preflight.rootContainerBytes +
    [...new Set(resourceGraph.resourceBytesByDeclaredUri.values())].reduce((sum, bytes) => sum + bytes.byteLength, 0);

  const counts = gltfTransformInspection
    ? {
        resolvedResourceCount: createConfidenceTaggedCount({
          value: resolvedResourceCountValue,
          confidence: "VALIDATED",
        }),
        nodeCount: createConfidenceTaggedCount({ value: gltfTransformInspection.counts.nodeCount, confidence: "VALIDATED" }),
        meshCount: createConfidenceTaggedCount({ value: gltfTransformInspection.counts.meshCount, confidence: "VALIDATED" }),
        primitiveCount: createConfidenceTaggedCount({ value: gltfTransformInspection.counts.primitiveCount, confidence: "VALIDATED" }),
        accessorCount: createConfidenceTaggedCount({ value: gltfTransformInspection.counts.accessorCount, confidence: "VALIDATED" }),
        materialCount: createConfidenceTaggedCount({ value: gltfTransformInspection.counts.materialCount, confidence: "VALIDATED" }),
        textureCount: createConfidenceTaggedCount({ value: gltfTransformInspection.counts.textureCount, confidence: "VALIDATED" }),
        imageCount: createConfidenceTaggedCount({ value: gltfTransformInspection.counts.imageCount, confidence: "VALIDATED" }),
        animationCount: createConfidenceTaggedCount({ value: gltfTransformInspection.counts.animationCount, confidence: "VALIDATED" }),
        animationChannelCount: createConfidenceTaggedCount({
          value: gltfTransformInspection.counts.animationChannelCount,
          confidence: "VALIDATED",
        }),
        animationSamplerCount: createConfidenceTaggedCount({
          value: gltfTransformInspection.counts.animationSamplerCount,
          confidence: "VALIDATED",
        }),
        skinCount: createConfidenceTaggedCount({ value: gltfTransformInspection.counts.skinCount, confidence: "VALIDATED" }),
        jointCount: createConfidenceTaggedCount({ value: gltfTransformInspection.counts.jointCount, confidence: "VALIDATED" }),
        morphTargetCount: createConfidenceTaggedCount({
          value: gltfTransformInspection.counts.morphTargetCount,
          confidence: "VALIDATED",
        }),
      }
    : {
        resolvedResourceCount: createConfidenceTaggedNonNegativeNumber({
          value: resolvedResourceCountValue,
          confidence: "HEADER_DERIVED",
        }),
        nodeCount: declaredArrayCount(gltfJson, "nodes"),
        meshCount: declaredArrayCount(gltfJson, "meshes"),
        primitiveCount: unknownCount(),
        accessorCount: declaredArrayCount(gltfJson, "accessors"),
        materialCount: declaredArrayCount(gltfJson, "materials"),
        textureCount: declaredArrayCount(gltfJson, "textures"),
        imageCount: declaredArrayCount(gltfJson, "images"),
        animationCount: declaredArrayCount(gltfJson, "animations"),
        animationChannelCount: unknownCount(),
        animationSamplerCount: unknownCount(),
        skinCount: declaredArrayCount(gltfJson, "skins"),
        jointCount: unknownCount(),
        morphTargetCount: unknownCount(),
      };

  const geometry = gltfTransformInspection
    ? {
        vertexCount: createConfidenceTaggedCount({ value: gltfTransformInspection.geometry.vertexCount, confidence: "VALIDATED" }),
        triangleCount: createConfidenceTaggedCount({ value: gltfTransformInspection.geometry.triangleCount, confidence: "VALIDATED" }),
      }
    : { vertexCount: unknownCount(), triangleCount: unknownCount() };

  const estimatedPreviewWorkingSetBytesValue = gltfTransformInspection
    ? gltfTransformInspection.geometry.vertexCount * ESTIMATED_PREVIEW_BYTES_PER_VERTEX
    : 0;

  const resourceBudget = createInspectionResourceBudgetEstimate({
    bytes: {
      rootContainerBytes: createConfidenceTaggedNonNegativeNumber({ value: preflight.rootContainerBytes, confidence: "HEADER_DERIVED" }),
      rootJsonBytes: createConfidenceTaggedNonNegativeNumber({ value: preflight.rootJsonBytes, confidence: "HEADER_DERIVED" }),
      totalResolvedSourceBytes: createConfidenceTaggedNonNegativeNumber({
        value: totalResolvedSourceBytesValue,
        confidence: "HEADER_DERIVED",
      }),
      dataUriBytes: createConfidenceTaggedNonNegativeNumber({ value: resourceGraph.dataUriBytes, confidence: "HEADER_DERIVED" }),
    },
    counts,
    geometry,
    textureCost: {
      // RSP-5 correction §3 (see computeAggregateTexturePixelCount's own
      // doc comment above for the full, per-case rationale): a verified-
      // zero image count is now a real VALIDATED zero, and a fully
      // header-parsed image set now yields a real HEADER_DERIVED
      // aggregate pixel count, instead of every source unconditionally
      // receiving UNKNOWN_OR_UNSAFE regardless of content.
      aggregateTexturePixelCount: computeAggregateTexturePixelCount(gltfTransformInspection),
    },
    workingSet: {
      // `totalResolvedSourceBytesValue` is a plain sum of already
      // HEADER_DERIVED per-resource byte lengths (preflight's own
      // container-size check plus resource-graph's per-resource reads) --
      // always knowable regardless of whether glTF-Transform itself ran,
      // so tagging it UNKNOWN_OR_UNSAFE unconditionally (the pre-
      // correction behavior) understated its own real confidence. This
      // remains a floor (raw source bytes only, no decode/Document-graph
      // overhead added), not a claimed upper bound -- nothing in this
      // codebase currently gates admission on this specific field (see
      // resource-budget.ts's own doc comment); only its confidence
      // honesty changed.
      estimatedInspectionWorkingSetBytes: createConfidenceTaggedNonNegativeNumber({
        value: totalResolvedSourceBytesValue,
        confidence: "HEADER_DERIVED",
      }),
      // RSP-5 correction §3: the vertex-count-derived estimate below is a
      // real, versioned formula computed from VALIDATED geometry counts
      // (see ESTIMATED_PREVIEW_BYTES_PER_VERTEX's own doc comment) --
      // HEADER_DERIVED whenever a real glTF-Transform projection produced
      // that geometry count, never a higher confidence (it is still an
      // estimate, not a measurement) and still UNKNOWN_OR_UNSAFE in the
      // degraded path, where the value is a meaningless 0, not a real
      // floor.
      estimatedPreviewWorkingSetBytes: createConfidenceTaggedNonNegativeNumber({
        value: estimatedPreviewWorkingSetBytesValue,
        confidence: gltfTransformInspection !== undefined ? "HEADER_DERIVED" : "UNKNOWN_OR_UNSAFE",
      }),
    },
  });

  const preservationCoverage = gltfTransformInspection
    ? gltfTransformInspection.preservationCoverage
    : createInspectionPreservationCoverage(
        Object.fromEntries(PRESERVATION_FEATURES.map((feature) => [feature, false])) as Record<PreservationFeature, boolean>,
      );

  const structuralInspectionComplete = gltfTransformInspection !== undefined &&
    gltfTransformInspection.images.length === declaredArrayCount(gltfJson, "images").value &&
    gltfTransformInspection.textures.length === declaredArrayCount(gltfJson, "textures").value &&
    resourceGraph.resourceSummaries.every((entry) => entry.status === "RESOLVED");
  const diagnostics: InspectionDiagnostic[] = [
    ...preflight.diagnostics,
    ...resourceGraph.diagnostics,
    ...input.validatorDiagnostics,
    ...input.gltfTransformDiagnostics,
    ...(gltfTransformInspection ? [] : [degradedPreservationCoverageDiagnostic()]),
    ...(gltfTransformInspection && !structuralInspectionComplete ? [createInspectionDiagnostic({
      severity: "error",
      code: "GLTF_TRANSFORM:INCOMPLETE_STRUCTURE",
      message: "Declared images/textures or required resource resolution are incomplete; candidate admission is blocked.",
      source: "GLTF_TRANSFORM",
    })] : []),
  ];

  return createInspectionResult({
    semanticNormalizationVersion: ASSET_SEMANTICS_NORMALIZATION_VERSION,
    sourceGraphHash: resourceGraph.sourceGraphHash,
    containerEvidence,
    resources: resourceGraph.resourceSummaries,
    sceneGraph: gltfTransformInspection ? gltfTransformInspection.sceneGraph : createInspectionSceneGraph({ scenes: [], nodes: [] }),
    meshes: gltfTransformInspection?.meshes ?? [],
    materials: gltfTransformInspection?.materials ?? [],
    textures: gltfTransformInspection?.textures ?? [],
    images: gltfTransformInspection?.images ?? [],
    skins: gltfTransformInspection?.skins ?? [],
    animations: gltfTransformInspection?.animations ?? [],
    cameras: gltfTransformInspection?.cameras ?? [],
    lights: gltfTransformInspection?.lights ?? [],
    extensionUsage,
    preservationCoverage,
    resourceBudget,
    diagnostics,
    structuralInspectionComplete,
  });
}
