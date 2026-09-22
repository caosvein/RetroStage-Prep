import assert from "node:assert/strict";
import { test } from "node:test";

import type { SubsetInventoryNodeEntry } from "@retrostage-prep/preview-babylon";

import { nodeIndicesForSelection } from "./subset-selection.ts";

function row(nodeIndex: number, nodeLocatorValue: string): SubsetInventoryNodeEntry {
  return {
    nodeLocatorValue,
    nodeIndex,
    meshLocatorValue: `mesh:hash:${String(nodeIndex)}`,
    triangleCount: 2,
    triangleCountConfidence: "VALIDATED",
    vertexCount: 3,
    vertexCountConfidence: "VALIDATED",
  };
}

const ROWS: readonly SubsetInventoryNodeEntry[] = [row(5, "node:hash:5"), row(0, "node:hash:0"), row(2, "node:hash:2")];

void test("nodeIndicesForSelection: empty selection yields an empty array", () => {
  assert.deepEqual(nodeIndicesForSelection(ROWS, new Set()), []);
});

void test("nodeIndicesForSelection: returns each selected row's own nodeIndex, sorted ascending -- never the rows' own array order or the Set's own insertion order", () => {
  const selected = new Set(["node:hash:5", "node:hash:0"]);
  assert.deepEqual(nodeIndicesForSelection(ROWS, selected), [0, 5]);
});

void test("nodeIndicesForSelection: a locator value with no matching row is silently ignored, never invented as an index", () => {
  const selected = new Set(["node:hash:2", "node:hash:999"]);
  assert.deepEqual(nodeIndicesForSelection(ROWS, selected), [2]);
});

void test("nodeIndicesForSelection: selecting every row returns every nodeIndex, sorted", () => {
  const selected = new Set(ROWS.map((r) => r.nodeLocatorValue));
  assert.deepEqual(nodeIndicesForSelection(ROWS, selected), [0, 2, 5]);
});
