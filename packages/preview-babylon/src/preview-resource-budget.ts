/**
 * RSP-5 step 5 (preview admission gate): a bounded, explicit resource
 * budget `loadSourceForPreview` enforces BEFORE ever invoking
 * `@babylonjs/loaders`. Mirrors the shape/spirit of
 * `@retrostage-prep/processing-jobs`'s `ProcessingJobResourceBudget` -- an
 * explicit budget object plus a check function that runs before the risky
 * operation, never inside it -- but this is a DOMAIN-input budget
 * (triangle/texture/node counts a Babylon scene would actually have to
 * allocate and render), not that package's EXECUTION budget (worker
 * timeout/heap). The two are deliberately not unified: preview runs on the
 * Electron renderer's main thread against a real GPU context, not inside a
 * `processing-jobs` worker.
 *
 * Source of the numbers this checks against: `InspectionResult.resourceBudget`
 * (`@retrostage-prep/inspection`), which is itself a *confidence-tagged
 * estimate*, never measured truth (see that package's `confidence.ts`).
 * This module's own contribution is refusing to treat an
 * `UNKNOWN_OR_UNSAFE`-tagged value as safe to compare numerically at all --
 * "fail closed on unknown cost" (RSP-5 prompt §21) means an unknown value
 * is a refusal, not a value that happens not to exceed a numeric threshold.
 *
 * These default limits are a first, deliberately conservative placeholder,
 * NOT a tuned product decision -- real desktop hardware testing (task
 * #57/#58) is expected to inform revised numbers. Kept as one explicit,
 * documented object specifically so they can be revised in one place
 * without hunting through loader-invocation code.
 */

import type { InspectionResourceBudgetEstimate } from "@retrostage-prep/inspection";

export interface PreviewResourceBudget {
  readonly maxTriangleCount: number;
  readonly maxVertexCount: number;
  readonly maxNodeCount: number;
  readonly maxMeshCount: number;
  readonly maxMaterialCount: number;
  readonly maxTextureCount: number;
  readonly maxAggregateTexturePixelCount: number;
  readonly maxEstimatedPreviewWorkingSetBytes: number;
}

/**
 * Roughly: up to 3M triangles / up to 2M vertices, up to 512 textures
 * totalling no more than ~512 megapixels (e.g. 128 textures at
 * 2048x2048), and an estimated working set under 1 GiB. Still
 * deliberately conservative relative to what a modern discrete GPU can
 * usually handle, because this is PREVIEW of an arbitrary, not-yet-
 * trusted source on unknown end-user hardware, not a tuned production
 * ceiling -- but `maxTriangleCount` specifically is no longer a first
 * untested placeholder (contrast `maxVertexCount` and the other
 * dimensions below, which still are).
 *
 * RSP-5 FINAL CORRECTION (2026-09-22) triangle-cap revision: the original
 * placeholder here was `maxTriangleCount: 2_000_000`, chosen (per the
 * "first conservative default" note this comment used to carry) before
 * any real hardware evidence existed. The owner's real target source --
 * `8705771e8fd642238e2ff254eaeba33a.gltf`, 87,135,103 bytes, a genuinely
 * multi-buffer standalone .gltf with no textures/images -- already opens
 * in Blender and Windows 3D Viewer, and its real, `startIntakeInspection
 * Candidate`-measured `resourceBudget` is:
 *   triangleCount 2,761,097 / vertexCount 1,130,644 / nodeCount 31 /
 *   meshCount 20 / materialCount 1 / textureCount 0 / imageCount 0 /
 *   aggregateTexturePixelCount 0 /
 *   estimatedPreviewWorkingSetBytes 36,180,608 (~36 MB, all
 *   `VALIDATED`/`HEADER_DERIVED`, no `UNKNOWN_OR_UNSAFE` dimension).
 * i.e. triangleCount was the ONLY dimension the old 2M default refused --
 * every other dimension, including vertexCount, already passed with
 * large margin. That is real evidence this file's own historical
 * "revised numbers expected from real desktop hardware testing (task
 * #57/#58)" note anticipated, gathered by:
 *   1. temporarily raising `maxTriangleCount` alone (never any other
 *      dimension -- there was no evidence for touching those) to 3M in
 *      this file, rebuilding, and restarting the real Electron dev app
 *      (`pnpm run dev` in `apps/desktop`) fresh;
 *   2. importing the real, unmodified 87 MB source as a FULL preview
 *      (not the bounded-subset path) through the real file-open dialog;
 *   3. observing, in the real running Electron window against a real
 *      GPU context (not `NullEngine`): the import reached `✓ Ready`
 *      (no crash, no freeze, no stuck "Inspecting..."); all 20 real
 *      meshes rendered correctly in the viewport; clicking a mesh
 *      produced correct picking (selection highlight + bounding box on
 *      the right object); camera-drag orbit navigation stayed smooth
 *      and responsive; the Electron renderer process's own working set
 *      (Windows Task Manager / `tasklist`-equivalent RSS) settled at
 *      ~744 MB, comfortably under this budget's own
 *      `maxEstimatedPreviewWorkingSetBytes` intent and ordinary desktop
 *      RAM.
 * `maxVertexCount` stays at its original 2_000_000: the real source's
 * own 1,130,644 vertices already pass that value, so there was no
 * evidence requiring (or motivating) raising it too -- triangle count is
 * deliberately not the sole admission criterion here (RSP-5 FINAL
 * CORRECTION owner direction: "triangle count must never be the sole
 * admission criterion"), and every other dimension below is unchanged
 * and still fully enforced.
 */
export const DEFAULT_PREVIEW_RESOURCE_BUDGET: PreviewResourceBudget = Object.freeze({
  maxTriangleCount: 3_000_000,
  maxVertexCount: 2_000_000,
  maxNodeCount: 20_000,
  maxMeshCount: 5_000,
  maxMaterialCount: 2_000,
  maxTextureCount: 512,
  maxAggregateTexturePixelCount: 512_000_000,
  maxEstimatedPreviewWorkingSetBytes: 1_073_741_824,
});

export type PreviewBudgetDimension =
  | "triangleCount"
  | "vertexCount"
  | "nodeCount"
  | "meshCount"
  | "materialCount"
  | "textureCount"
  | "aggregateTexturePixelCount"
  | "estimatedPreviewWorkingSetBytes";

export interface PreviewBudgetUnsafeDimension {
  readonly dimension: PreviewBudgetDimension;
  /** Always `"UNKNOWN_OR_UNSAFE"` -- kept as a field (not hard-coded into the type name) so a caller reads the actual tag rather than assuming which confidence levels this module treats as unsafe. */
  readonly confidence: "UNKNOWN_OR_UNSAFE";
}

export interface PreviewBudgetExceededDimension {
  readonly dimension: PreviewBudgetDimension;
  readonly limit: number;
  readonly observed: number;
}

export type PreviewBudgetCheckResult =
  | { readonly outcome: "WITHIN_BUDGET" }
  | { readonly outcome: "UNSAFE_METADATA"; readonly unsafeDimensions: readonly PreviewBudgetUnsafeDimension[] }
  | { readonly outcome: "BUDGET_EXCEEDED"; readonly exceededDimensions: readonly PreviewBudgetExceededDimension[] };

interface DimensionSample {
  readonly dimension: PreviewBudgetDimension;
  readonly confidence: string;
  readonly value: number;
  readonly limit: number;
}

function sample(
  dimension: PreviewBudgetDimension,
  tagged: { readonly value: number; readonly confidence: string },
  limit: number,
): DimensionSample {
  return { dimension, confidence: tagged.confidence, value: tagged.value, limit };
}

/**
 * Checks `resourceBudget` against `budget` BEFORE any scene/loader call.
 * Fails closed: an `UNKNOWN_OR_UNSAFE`-tagged dimension is reported (never
 * silently treated as 0 or as passing), and every dimension is checked --
 * and, if unsafe/exceeded, reported -- independently, so a caller sees the
 * full picture rather than only the first problem found. Unsafe metadata
 * takes precedence over a numeric-exceeded verdict: an unknown value is
 * never "probably fine because the known values are within budget."
 */
export function checkPreviewResourceBudget(
  resourceBudget: InspectionResourceBudgetEstimate,
  budget: PreviewResourceBudget = DEFAULT_PREVIEW_RESOURCE_BUDGET,
): PreviewBudgetCheckResult {
  const samples: readonly DimensionSample[] = [
    sample("triangleCount", resourceBudget.geometry.triangleCount, budget.maxTriangleCount),
    sample("vertexCount", resourceBudget.geometry.vertexCount, budget.maxVertexCount),
    sample("nodeCount", resourceBudget.counts.nodeCount, budget.maxNodeCount),
    sample("meshCount", resourceBudget.counts.meshCount, budget.maxMeshCount),
    sample("materialCount", resourceBudget.counts.materialCount, budget.maxMaterialCount),
    sample("textureCount", resourceBudget.counts.textureCount, budget.maxTextureCount),
    sample(
      "aggregateTexturePixelCount",
      resourceBudget.textureCost.aggregateTexturePixelCount,
      budget.maxAggregateTexturePixelCount,
    ),
    sample(
      "estimatedPreviewWorkingSetBytes",
      resourceBudget.workingSet.estimatedPreviewWorkingSetBytes,
      budget.maxEstimatedPreviewWorkingSetBytes,
    ),
  ];

  const unsafeDimensions: PreviewBudgetUnsafeDimension[] = samples
    .filter((s) => s.confidence === "UNKNOWN_OR_UNSAFE")
    .map((s) => ({ dimension: s.dimension, confidence: "UNKNOWN_OR_UNSAFE" as const }));
  if (unsafeDimensions.length > 0) {
    return { outcome: "UNSAFE_METADATA", unsafeDimensions: Object.freeze(unsafeDimensions) };
  }

  const exceededDimensions: PreviewBudgetExceededDimension[] = samples
    .filter((s) => s.value > s.limit)
    .map((s) => ({ dimension: s.dimension, limit: s.limit, observed: s.value }));
  if (exceededDimensions.length > 0) {
    return { outcome: "BUDGET_EXCEEDED", exceededDimensions: Object.freeze(exceededDimensions) };
  }

  return { outcome: "WITHIN_BUDGET" };
}
