import assert from "node:assert/strict";
import { test } from "node:test";
import type { InspectionResourceBudgetEstimate } from "@retrostage-prep/inspection";
import { createInspectionResourceBudgetEstimate } from "@retrostage-prep/inspection";
import {
  checkPreviewResourceBudget,
  DEFAULT_PREVIEW_RESOURCE_BUDGET,
} from "./preview-resource-budget.ts";

function tagged(value: number, confidence: "VALIDATED" | "UNKNOWN_OR_UNSAFE" = "VALIDATED") {
  return { value, confidence };
}

function withinBudgetEstimate(): InspectionResourceBudgetEstimate {
  return createInspectionResourceBudgetEstimate({
    bytes: {
      rootContainerBytes: tagged(1024),
      rootJsonBytes: tagged(512),
      totalResolvedSourceBytes: tagged(1024),
      dataUriBytes: tagged(0),
    },
    counts: {
      resolvedResourceCount: tagged(1),
      nodeCount: tagged(3),
      meshCount: tagged(1),
      primitiveCount: tagged(1),
      accessorCount: tagged(2),
      materialCount: tagged(1),
      textureCount: tagged(1),
      imageCount: tagged(1),
      animationCount: tagged(0),
      animationChannelCount: tagged(0),
      animationSamplerCount: tagged(0),
      skinCount: tagged(0),
      jointCount: tagged(0),
      morphTargetCount: tagged(0),
    },
    geometry: { vertexCount: tagged(300), triangleCount: tagged(100) },
    textureCost: { aggregateTexturePixelCount: tagged(4096) },
    workingSet: {
      estimatedInspectionWorkingSetBytes: tagged(65536),
      estimatedPreviewWorkingSetBytes: tagged(65536),
    },
  });
}

void test("checkPreviewResourceBudget: a modest, fully-VALIDATED estimate is WITHIN_BUDGET", () => {
  const result = checkPreviewResourceBudget(withinBudgetEstimate());
  assert.deepEqual(result, { outcome: "WITHIN_BUDGET" });
});

void test("checkPreviewResourceBudget: an UNKNOWN_OR_UNSAFE texture-cost dimension fails closed as UNSAFE_METADATA, never compared numerically", () => {
  const estimate = createInspectionResourceBudgetEstimate({
    ...withinBudgetEstimate(),
    textureCost: { aggregateTexturePixelCount: tagged(0, "UNKNOWN_OR_UNSAFE") },
  });
  const result = checkPreviewResourceBudget(estimate);
  assert.equal(result.outcome, "UNSAFE_METADATA");
  if (result.outcome !== "UNSAFE_METADATA") throw new Error("unreachable");
  assert.deepEqual(result.unsafeDimensions, [
    { dimension: "aggregateTexturePixelCount", confidence: "UNKNOWN_OR_UNSAFE" },
  ]);
});

void test("checkPreviewResourceBudget: a triangle count over the default budget is BUDGET_EXCEEDED with the exact limit/observed pair", () => {
  const estimate = createInspectionResourceBudgetEstimate({
    ...withinBudgetEstimate(),
    geometry: { vertexCount: tagged(300), triangleCount: tagged(DEFAULT_PREVIEW_RESOURCE_BUDGET.maxTriangleCount + 1) },
  });
  const result = checkPreviewResourceBudget(estimate);
  assert.equal(result.outcome, "BUDGET_EXCEEDED");
  if (result.outcome !== "BUDGET_EXCEEDED") throw new Error("unreachable");
  assert.deepEqual(result.exceededDimensions, [
    {
      dimension: "triangleCount",
      limit: DEFAULT_PREVIEW_RESOURCE_BUDGET.maxTriangleCount,
      observed: DEFAULT_PREVIEW_RESOURCE_BUDGET.maxTriangleCount + 1,
    },
  ]);
});

void test("checkPreviewResourceBudget: a value exactly at the limit is within budget (limit is inclusive)", () => {
  const estimate = createInspectionResourceBudgetEstimate({
    ...withinBudgetEstimate(),
    counts: {
      ...withinBudgetEstimate().counts,
      textureCount: tagged(DEFAULT_PREVIEW_RESOURCE_BUDGET.maxTextureCount),
    },
  });
  const result = checkPreviewResourceBudget(estimate);
  assert.deepEqual(result, { outcome: "WITHIN_BUDGET" });
});

void test("checkPreviewResourceBudget: multiple exceeded dimensions are all reported, not just the first", () => {
  const estimate = createInspectionResourceBudgetEstimate({
    ...withinBudgetEstimate(),
    geometry: {
      vertexCount: tagged(DEFAULT_PREVIEW_RESOURCE_BUDGET.maxVertexCount + 1),
      triangleCount: tagged(DEFAULT_PREVIEW_RESOURCE_BUDGET.maxTriangleCount + 1),
    },
  });
  const result = checkPreviewResourceBudget(estimate);
  assert.equal(result.outcome, "BUDGET_EXCEEDED");
  if (result.outcome !== "BUDGET_EXCEEDED") throw new Error("unreachable");
  assert.equal(result.exceededDimensions.length, 2);
  const dims = result.exceededDimensions.map((d) => d.dimension).sort();
  assert.deepEqual(dims, ["triangleCount", "vertexCount"]);
});

void test("checkPreviewResourceBudget: a caller-supplied stricter budget is honored over the default", () => {
  const strict = { ...DEFAULT_PREVIEW_RESOURCE_BUDGET, maxMeshCount: 0 };
  const result = checkPreviewResourceBudget(withinBudgetEstimate(), strict);
  assert.equal(result.outcome, "BUDGET_EXCEEDED");
  if (result.outcome !== "BUDGET_EXCEEDED") throw new Error("unreachable");
  assert.deepEqual(result.exceededDimensions, [{ dimension: "meshCount", limit: 0, observed: 1 }]);
});
