/**
 * RSP-5 correction §2/§4: proves `describePreviewLoadRefusal` extracts
 * real evidence from a `PreviewLoadResult` instead of the pre-correction
 * bug's bare enum string. Pure logic, zero React/DOM -- runs directly
 * under `node --test` like `../main/preview-outcome.test.ts` does for its
 * own pure-logic sibling.
 */
import assert from "node:assert/strict";
import { test } from "node:test";
import type { PreviewLoadResult } from "@retrostage-prep/preview-babylon";
import { describePreviewLoadRefusal } from "./preview-load-result-description.ts";

void test("describePreviewLoadRefusal: REFUSED_BLOCKING_EXTENSION names the actual extension(s), never the bare status string", () => {
  const loadResult: PreviewLoadResult = {
    status: "REFUSED_BLOCKING_EXTENSION",
    blockingExtensions: [{ extensionName: "KHR_draco_mesh_compression", reason: "NO_DECODER" }],
  };
  const description = describePreviewLoadRefusal(loadResult);
  assert.ok(description.includes("KHR_draco_mesh_compression"));
  assert.equal(description.includes("REFUSED_BLOCKING_EXTENSION"), false);
});

void test("describePreviewLoadRefusal: REFUSED_UNSAFE_RESOURCE_METADATA names which dimension's metadata is unknown, never the bare status string", () => {
  const loadResult: PreviewLoadResult = {
    status: "REFUSED_UNSAFE_RESOURCE_METADATA",
    budgetCheck: {
      outcome: "UNSAFE_METADATA",
      unsafeDimensions: [{ dimension: "aggregateTexturePixelCount", confidence: "UNKNOWN_OR_UNSAFE" }],
    },
  };
  const description = describePreviewLoadRefusal(loadResult);
  assert.ok(description.includes("aggregate texture pixel count"));
  assert.equal(description.includes("REFUSED_UNSAFE_RESOURCE_METADATA"), false);
});

void test("describePreviewLoadRefusal: REFUSED_BUDGET_EXCEEDED states the exact observed value and limit, never just 'exceeded'", () => {
  const loadResult: PreviewLoadResult = {
    status: "REFUSED_BUDGET_EXCEEDED",
    budgetCheck: {
      outcome: "BUDGET_EXCEEDED",
      exceededDimensions: [{ dimension: "triangleCount", limit: 2_000_000, observed: 5_000_000 }],
    },
  };
  const description = describePreviewLoadRefusal(loadResult);
  assert.ok(description.includes("5000000"));
  assert.ok(description.includes("2000000"));
  assert.ok(description.includes("triangle count"));
});

void test("describePreviewLoadRefusal: REFUSED_MALFORMED_SNAPSHOT is a fixed, non-empty message", () => {
  const description = describePreviewLoadRefusal({ status: "REFUSED_MALFORMED_SNAPSHOT" });
  assert.ok(description.length > 0);
});

void test("describePreviewLoadRefusal: multiple exceeded dimensions are all reported, not just the first", () => {
  const loadResult: PreviewLoadResult = {
    status: "REFUSED_BUDGET_EXCEEDED",
    budgetCheck: {
      outcome: "BUDGET_EXCEEDED",
      exceededDimensions: [
        { dimension: "triangleCount", limit: 2_000_000, observed: 5_000_000 },
        { dimension: "textureCount", limit: 512, observed: 900 },
      ],
    },
  };
  const description = describePreviewLoadRefusal(loadResult);
  assert.ok(description.includes("triangle count"));
  assert.ok(description.includes("texture count"));
});
