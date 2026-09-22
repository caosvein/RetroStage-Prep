/**
 * RSP-5 FINAL CORRECTION §17.1-17.3 ("required tests"): proves
 * `preview-subset-selection.ts`'s Babylon-free inventory/budget-estimate
 * logic against real `@retrostage-prep/inspection` constructor functions
 * (never hand-typed fixture objects), matching this package's own
 * established `preview-admission.test.ts` fixture pattern.
 *
 * Fixture shape mirrors the real ~87 MB acceptance-target source's own
 * proven quirks (see preview-subset-selection.ts's own top doc comment):
 * two distinct nodes/meshes sharing one literal declared node name, one
 * mesh referenced by two different node instances (a genuine instancing
 * case), a pure group/transform node with no mesh, a node whose `meshId`
 * does not resolve to any entry in `meshes` (a dangling reference), a
 * non-triangle-family primitive (LINES), and a primitive whose
 * `triangleCount` is tagged `UNKNOWN_OR_UNSAFE`.
 */
import assert from "node:assert/strict";
import { test } from "node:test";
import { PRESERVATION_FEATURES } from "@retrostage-prep/asset-semantics";
import {
  createInspectionAttributeEvidence,
  createInspectionContainerEvidence,
  createInspectionExtensionUsage,
  createInspectionMaterialEntry,
  createInspectionMaterialTextureSlotEntry,
  createInspectionMeshEntry,
  createInspectionNodeEntry,
  createInspectionPreservationCoverage,
  createInspectionPrimitiveEntry,
  createInspectionResourceBudgetEstimate,
  createInspectionResult,
  createInspectionSceneGraph,
  createInspectionTextureEntry,
  createMeshStructuralLocator,
  createNodeStructuralLocator,
  type InspectionResult,
} from "@retrostage-prep/inspection";
import {
  buildSubsetInventory,
  checkSubsetPreviewResourceBudget,
  computeSubsetResourceBudgetEstimate,
} from "./preview-subset-selection.ts";
import { DEFAULT_PREVIEW_RESOURCE_BUDGET } from "./preview-resource-budget.ts";

const SOURCE_GRAPH_HASH = "a".repeat(64);

function tagged(value: number, confidence: "VALIDATED" | "UNKNOWN_OR_UNSAFE" = "VALIDATED") {
  return { value, confidence };
}

function fullPreservationCoverage() {
  const coverage: Record<string, boolean> = {};
  for (const feature of PRESERVATION_FEATURES) {
    coverage[feature] = false;
  }
  return coverage as Record<(typeof PRESERVATION_FEATURES)[number], boolean>;
}

function nodeLocatorValue(nodeIndex: number): string {
  return createNodeStructuralLocator(SOURCE_GRAPH_HASH, nodeIndex).value;
}

const IDENTITY = { kind: "IDENTITY" as const };

// --- Materials/textures: one material with one baseColor texture slot, so
// selections touching it exercise the "any texture touched -> texture-cost
// dimensions fail closed" rule (preview-subset-selection.ts's own top doc
// comment, last paragraph). ---
const texture0 = createInspectionTextureEntry({ sourceGraphHash: SOURCE_GRAPH_HASH, textureIndex: 0 });
const materialWithTexture = createInspectionMaterialEntry({
  sourceGraphHash: SOURCE_GRAPH_HASH,
  materialIndex: 0,
  model: "PBR_METALLIC_ROUGHNESS",
  alphaMode: "OPAQUE",
  doubleSided: false,
  textureSlots: [
    createInspectionMaterialTextureSlotEntry({ slot: "baseColor", textureId: texture0.textureId, texCoordSet: 0 }),
  ],
});

function positionAttribute(count: number) {
  return createInspectionAttributeEvidence({
    semantic: "POSITION",
    componentType: "FLOAT",
    accessorType: "VEC3",
    count,
    normalized: false,
    sparse: false,
  });
}

// meshIndex 0: small, textured -- referenced by TWO different nodes below
// (a genuine instancing case: one mesh asset, two node instances).
const meshSmallA = createInspectionMeshEntry({
  sourceGraphHash: SOURCE_GRAPH_HASH,
  meshIndex: 0,
  name: "SmallA",
  primitives: [
    createInspectionPrimitiveEntry({
      sourceGraphHash: SOURCE_GRAPH_HASH,
      meshIndex: 0,
      primitiveIndex: 0,
      mode: "TRIANGLES",
      indexed: true,
      vertexCount: tagged(300),
      triangleCount: tagged(100),
      attributes: [positionAttribute(300)],
      materialId: materialWithTexture.materialId,
    }),
  ],
});

// meshIndex 1: small, untextured -- distinct mesh asset, deliberately given
// to a node that shares meshSmallA's node's declared NAME (see node2 below)
// to prove selection/inventory never collapses by name.
const meshSmallB = createInspectionMeshEntry({
  sourceGraphHash: SOURCE_GRAPH_HASH,
  meshIndex: 1,
  name: "SmallB",
  primitives: [
    createInspectionPrimitiveEntry({
      sourceGraphHash: SOURCE_GRAPH_HASH,
      meshIndex: 1,
      primitiveIndex: 0,
      mode: "TRIANGLES",
      indexed: true,
      vertexCount: tagged(150),
      triangleCount: tagged(50),
      attributes: [positionAttribute(150)],
    }),
  ],
});

// meshIndex 2: alone over DEFAULT_PREVIEW_RESOURCE_BUDGET.maxTriangleCount --
// mirrors the real ~87 MB source's own single-node-over-budget case.
const meshBig = createInspectionMeshEntry({
  sourceGraphHash: SOURCE_GRAPH_HASH,
  meshIndex: 2,
  name: "Big",
  primitives: [
    createInspectionPrimitiveEntry({
      sourceGraphHash: SOURCE_GRAPH_HASH,
      meshIndex: 2,
      primitiveIndex: 0,
      mode: "TRIANGLES",
      indexed: true,
      vertexCount: tagged(DEFAULT_PREVIEW_RESOURCE_BUDGET.maxVertexCount + 200_000),
      triangleCount: tagged(DEFAULT_PREVIEW_RESOURCE_BUDGET.maxTriangleCount + 200_000),
      attributes: [positionAttribute(DEFAULT_PREVIEW_RESOURCE_BUDGET.maxVertexCount + 200_000)],
    }),
  ],
});

// meshIndex 3: LINES (non-triangle-family) -- must contribute 0 triangles
// without tainting triangle confidence (a mode FACT, not a confidence gap).
const meshNonTriangle = createInspectionMeshEntry({
  sourceGraphHash: SOURCE_GRAPH_HASH,
  meshIndex: 3,
  name: "Lines",
  primitives: [
    createInspectionPrimitiveEntry({
      sourceGraphHash: SOURCE_GRAPH_HASH,
      meshIndex: 3,
      primitiveIndex: 0,
      mode: "LINES",
      indexed: false,
      vertexCount: tagged(10),
      attributes: [positionAttribute(10)],
    }),
  ],
});

// meshIndex 4: triangleCount explicitly UNKNOWN_OR_UNSAFE -- vertexCount
// stays VALIDATED, proving the two dimensions taint independently.
const meshUnsafe = createInspectionMeshEntry({
  sourceGraphHash: SOURCE_GRAPH_HASH,
  meshIndex: 4,
  name: "Unsafe",
  primitives: [
    createInspectionPrimitiveEntry({
      sourceGraphHash: SOURCE_GRAPH_HASH,
      meshIndex: 4,
      primitiveIndex: 0,
      mode: "TRIANGLES",
      indexed: true,
      vertexCount: tagged(50),
      triangleCount: tagged(20, "UNKNOWN_OR_UNSAFE"),
      attributes: [positionAttribute(50)],
    }),
  ],
});

// A mesh locator with no corresponding entry in `meshes` at all -- the
// "dangling meshId" case buildSubsetInventory/computeSubsetResourceBudget
// Estimate must fail closed on rather than skip or treat as zero-cost.
const DANGLING_MESH_ID = createMeshStructuralLocator(SOURCE_GRAPH_HASH, 99);

const nodes = [
  // node 0: meshSmallA, first instance, duplicate name with node 2 below.
  createInspectionNodeEntry({
    sourceGraphHash: SOURCE_GRAPH_HASH,
    nodeIndex: 0,
    name: "Pipe01_pipe01_0",
    transform: IDENTITY,
    meshId: meshSmallA.meshId,
  }),
  // node 1: meshSmallA, SECOND instance -- real instancing (same mesh asset).
  createInspectionNodeEntry({
    sourceGraphHash: SOURCE_GRAPH_HASH,
    nodeIndex: 1,
    name: "SmallA_Instance2",
    transform: IDENTITY,
    meshId: meshSmallA.meshId,
  }),
  // node 2: meshSmallB -- a DIFFERENT mesh, but the SAME declared name as
  // node 0 (the real 87 MB source's own duplicate-name quirk).
  createInspectionNodeEntry({
    sourceGraphHash: SOURCE_GRAPH_HASH,
    nodeIndex: 2,
    name: "Pipe01_pipe01_0",
    transform: IDENTITY,
    meshId: meshSmallB.meshId,
  }),
  // node 3: the lone over-budget mesh.
  createInspectionNodeEntry({
    sourceGraphHash: SOURCE_GRAPH_HASH,
    nodeIndex: 3,
    name: "BigNode",
    transform: IDENTITY,
    meshId: meshBig.meshId,
  }),
  // node 4: pure group/transform node -- no meshId, never selectable content.
  createInspectionNodeEntry({
    sourceGraphHash: SOURCE_GRAPH_HASH,
    nodeIndex: 4,
    name: "GroupNode",
    transform: IDENTITY,
  }),
  // node 5: dangling meshId (no corresponding `meshes` entry).
  createInspectionNodeEntry({
    sourceGraphHash: SOURCE_GRAPH_HASH,
    nodeIndex: 5,
    name: "DanglingNode",
    transform: IDENTITY,
    meshId: DANGLING_MESH_ID,
  }),
  // node 6: non-triangle-family (LINES) mesh.
  createInspectionNodeEntry({
    sourceGraphHash: SOURCE_GRAPH_HASH,
    nodeIndex: 6,
    name: "LinesNode",
    transform: IDENTITY,
    meshId: meshNonTriangle.meshId,
  }),
  // node 7: UNKNOWN_OR_UNSAFE triangleCount mesh.
  createInspectionNodeEntry({
    sourceGraphHash: SOURCE_GRAPH_HASH,
    nodeIndex: 7,
    name: "UnsafeNode",
    transform: IDENTITY,
    meshId: meshUnsafe.meshId,
  }),
];

function buildFixtureInspectionResult(): InspectionResult {
  return createInspectionResult({
    semanticNormalizationVersion: "asset-semantics-v1",
    sourceGraphHash: SOURCE_GRAPH_HASH,
    containerEvidence: createInspectionContainerEvidence({
      detectedFormat: "GLTF",
      formatVersion: { value: "2.0", confidence: "HEADER_DERIVED" },
      extensionMismatch: false,
    }),
    resources: [],
    sceneGraph: createInspectionSceneGraph({ scenes: [], nodes }),
    meshes: [meshSmallA, meshSmallB, meshBig, meshNonTriangle, meshUnsafe],
    materials: [materialWithTexture],
    textures: [texture0],
    extensionUsage: createInspectionExtensionUsage([]),
    preservationCoverage: createInspectionPreservationCoverage(fullPreservationCoverage()),
    resourceBudget: createInspectionResourceBudgetEstimate({
      bytes: {
        rootContainerBytes: tagged(87_135_103),
        rootJsonBytes: tagged(87_135_103),
        totalResolvedSourceBytes: tagged(87_135_103),
        dataUriBytes: tagged(87_135_103),
      },
      counts: {
        resolvedResourceCount: tagged(0),
        nodeCount: tagged(nodes.length),
        meshCount: tagged(5),
        primitiveCount: tagged(5),
        accessorCount: tagged(5),
        materialCount: tagged(1),
        textureCount: tagged(1),
        imageCount: tagged(0),
        animationCount: tagged(0),
        animationChannelCount: tagged(0),
        animationSamplerCount: tagged(0),
        skinCount: tagged(0),
        jointCount: tagged(0),
        morphTargetCount: tagged(0),
      },
      geometry: {
        vertexCount: tagged(DEFAULT_PREVIEW_RESOURCE_BUDGET.maxVertexCount + 200_910),
        triangleCount: tagged(DEFAULT_PREVIEW_RESOURCE_BUDGET.maxTriangleCount + 200_170),
      },
      textureCost: { aggregateTexturePixelCount: tagged(0, "UNKNOWN_OR_UNSAFE") },
      workingSet: {
        estimatedInspectionWorkingSetBytes: tagged(0, "UNKNOWN_OR_UNSAFE"),
        estimatedPreviewWorkingSetBytes: tagged(0, "UNKNOWN_OR_UNSAFE"),
      },
    }),
    structuralInspectionComplete: true,
  });
}

void test("buildSubsetInventory: one row per mesh-bearing node, keyed by node locator -- the pure group/transform node is omitted", () => {
  const rows = buildSubsetInventory(buildFixtureInspectionResult());
  assert.equal(rows.length, 7);
  const locatorValues = rows.map((r) => r.nodeLocatorValue).sort();
  const expectedLocatorValues = [0, 1, 2, 3, 5, 6, 7].map((i) => nodeLocatorValue(i)).sort();
  assert.deepEqual(locatorValues, expectedLocatorValues);
  assert.ok(!locatorValues.includes(nodeLocatorValue(4)), "the pure group/transform node must never appear in subset inventory");
});

void test("buildSubsetInventory: every row's nodeIndex is the exact raw glTF node index its own nodeLocatorValue encodes -- the one bridge Tier 2 pruning trusts, never re-derived from array position", () => {
  const rows = buildSubsetInventory(buildFixtureInspectionResult());
  for (const row of rows) {
    assert.equal(
      row.nodeLocatorValue,
      nodeLocatorValue(row.nodeIndex),
      `row nodeIndex ${String(row.nodeIndex)} must round-trip back to its own nodeLocatorValue`,
    );
  }
});

void test("buildSubsetInventory: an ordinary mesh-bearing node reports its own mesh's real name/counts, never a stale/invented value", () => {
  const rows = buildSubsetInventory(buildFixtureInspectionResult());
  const row = rows.find((r) => r.nodeLocatorValue === nodeLocatorValue(0));
  assert.ok(row);
  assert.equal(row.nodeIndex, 0, "nodeIndex must recover the exact raw glTF node index this row's locator encodes");
  assert.equal(row.name, "Pipe01_pipe01_0");
  assert.equal(row.meshLocatorValue, meshSmallA.meshId.value);
  assert.equal(row.meshName, "SmallA");
  assert.equal(row.triangleCount, 100);
  assert.equal(row.triangleCountConfidence, "VALIDATED");
  assert.equal(row.vertexCount, 300);
  assert.equal(row.vertexCountConfidence, "VALIDATED");
});

void test("buildSubsetInventory: two distinct nodes sharing one declared name but referencing two DIFFERENT meshes remain two distinct, independently-selectable rows", () => {
  const rows = buildSubsetInventory(buildFixtureInspectionResult());
  const sameNameRows = rows.filter((r) => r.name === "Pipe01_pipe01_0");
  assert.equal(sameNameRows.length, 2);
  const locatorValues = sameNameRows.map((r) => r.nodeLocatorValue).sort();
  assert.deepEqual(locatorValues, [nodeLocatorValue(0), nodeLocatorValue(2)].sort());
  const meshLocatorValues = sameNameRows.map((r) => r.meshLocatorValue).sort();
  assert.deepEqual(meshLocatorValues, [meshSmallA.meshId.value, meshSmallB.meshId.value].sort());
});

void test("buildSubsetInventory: a dangling meshId (no corresponding `meshes` entry) fails closed as UNKNOWN_OR_UNSAFE, never skipped or zero-cost", () => {
  const rows = buildSubsetInventory(buildFixtureInspectionResult());
  const row = rows.find((r) => r.nodeLocatorValue === nodeLocatorValue(5));
  assert.ok(row);
  assert.equal(row.meshLocatorValue, DANGLING_MESH_ID.value);
  assert.equal(row.meshName, undefined);
  assert.equal(row.triangleCount, 0);
  assert.equal(row.triangleCountConfidence, "UNKNOWN_OR_UNSAFE");
  assert.equal(row.vertexCount, 0);
  assert.equal(row.vertexCountConfidence, "UNKNOWN_OR_UNSAFE");
});

void test("buildSubsetInventory: a non-triangle-family (LINES) primitive contributes 0 triangles as a mode FACT, never tainting confidence", () => {
  const rows = buildSubsetInventory(buildFixtureInspectionResult());
  const row = rows.find((r) => r.nodeLocatorValue === nodeLocatorValue(6));
  assert.ok(row);
  assert.equal(row.triangleCount, 0);
  assert.equal(row.triangleCountConfidence, "VALIDATED");
  assert.equal(row.vertexCount, 10);
  assert.equal(row.vertexCountConfidence, "VALIDATED");
});

void test("buildSubsetInventory: an UNKNOWN_OR_UNSAFE triangleCount taints only the triangle dimension, never the independently-VALIDATED vertexCount", () => {
  const rows = buildSubsetInventory(buildFixtureInspectionResult());
  const row = rows.find((r) => r.nodeLocatorValue === nodeLocatorValue(7));
  assert.ok(row);
  assert.equal(row.triangleCountConfidence, "UNKNOWN_OR_UNSAFE");
  assert.equal(row.vertexCount, 50);
  assert.equal(row.vertexCountConfidence, "VALIDATED");
});

void test("computeSubsetResourceBudgetEstimate: per-node-instance accounting sums a shared mesh's cost once per selected node, never once per distinct mesh asset", () => {
  const selected = new Set([nodeLocatorValue(0), nodeLocatorValue(1)]); // both instances of meshSmallA
  const estimate = computeSubsetResourceBudgetEstimate(buildFixtureInspectionResult(), selected);
  assert.equal(estimate.geometry.triangleCount.value, 200); // 100 + 100
  assert.equal(estimate.geometry.triangleCount.confidence, "VALIDATED");
  assert.equal(estimate.geometry.vertexCount.value, 600); // 300 + 300
  assert.equal(estimate.counts.nodeCount.value, 2);
  assert.equal(estimate.counts.meshCount.value, 2);
});

void test("computeSubsetResourceBudgetEstimate: two same-named nodes referencing two different meshes sum BOTH meshes' own costs -- never collapsed by name", () => {
  const selected = new Set([nodeLocatorValue(0), nodeLocatorValue(2)]); // meshSmallA + meshSmallB, same declared name
  const estimate = computeSubsetResourceBudgetEstimate(buildFixtureInspectionResult(), selected);
  assert.equal(estimate.geometry.triangleCount.value, 150); // 100 + 50
  assert.equal(estimate.geometry.vertexCount.value, 450); // 300 + 150
});

void test("computeSubsetResourceBudgetEstimate: material/texture cost is deduplicated across multiple selected instances of the same mesh, never double-counted", () => {
  const selected = new Set([nodeLocatorValue(0), nodeLocatorValue(1)]); // two instances, one shared material/texture
  const estimate = computeSubsetResourceBudgetEstimate(buildFixtureInspectionResult(), selected);
  assert.equal(estimate.counts.materialCount.value, 1);
  assert.equal(estimate.counts.textureCount.value, 1);
});

void test("computeSubsetResourceBudgetEstimate: a subset touching any texture reports aggregateTexturePixelCount/estimatedPreviewWorkingSetBytes as UNKNOWN_OR_UNSAFE -- no per-texture pixel evidence exists, so it fails closed rather than guessing", () => {
  const selected = new Set([nodeLocatorValue(0)]);
  const estimate = computeSubsetResourceBudgetEstimate(buildFixtureInspectionResult(), selected);
  assert.equal(estimate.textureCost.aggregateTexturePixelCount.confidence, "UNKNOWN_OR_UNSAFE");
  assert.equal(estimate.workingSet.estimatedPreviewWorkingSetBytes.confidence, "UNKNOWN_OR_UNSAFE");
});

void test("computeSubsetResourceBudgetEstimate: a subset touching zero textures reports a real, VALIDATED zero -- never falsely inflated", () => {
  const selected = new Set([nodeLocatorValue(2)]); // meshSmallB: no material
  const estimate = computeSubsetResourceBudgetEstimate(buildFixtureInspectionResult(), selected);
  assert.deepEqual(estimate.textureCost.aggregateTexturePixelCount, { value: 0, confidence: "VALIDATED" });
  assert.deepEqual(estimate.workingSet.estimatedPreviewWorkingSetBytes, { value: 0, confidence: "VALIDATED" });
});

void test("computeSubsetResourceBudgetEstimate: an empty selection is a real, zero-cost, fully VALIDATED estimate -- the 'select fewer objects' recovery baseline", () => {
  const estimate = computeSubsetResourceBudgetEstimate(buildFixtureInspectionResult(), new Set());
  assert.equal(estimate.counts.nodeCount.value, 0);
  assert.equal(estimate.counts.meshCount.value, 0);
  assert.equal(estimate.geometry.triangleCount.value, 0);
  assert.equal(estimate.geometry.triangleCount.confidence, "VALIDATED");
  assert.deepEqual(estimate.textureCost.aggregateTexturePixelCount, { value: 0, confidence: "VALIDATED" });
});

void test("checkSubsetPreviewResourceBudget: an untextured, under-budget subset is WITHIN_BUDGET", () => {
  const selected = new Set([nodeLocatorValue(2)]); // meshSmallB alone
  const result = checkSubsetPreviewResourceBudget(buildFixtureInspectionResult(), selected);
  assert.deepEqual(result, { outcome: "WITHIN_BUDGET" });
});

void test("checkSubsetPreviewResourceBudget: a single selected node whose OWN mesh alone exceeds the default triangle budget is BUDGET_EXCEEDED, with the exact limit/observed pair -- never silently raised", () => {
  const selected = new Set([nodeLocatorValue(3)]); // meshBig
  const result = checkSubsetPreviewResourceBudget(buildFixtureInspectionResult(), selected);
  assert.equal(result.outcome, "BUDGET_EXCEEDED");
  if (result.outcome !== "BUDGET_EXCEEDED") throw new Error("unreachable");
  const triangleDimension = result.exceededDimensions.find((d) => d.dimension === "triangleCount");
  assert.ok(triangleDimension);
  assert.equal(triangleDimension.limit, DEFAULT_PREVIEW_RESOURCE_BUDGET.maxTriangleCount);
  assert.equal(triangleDimension.observed, DEFAULT_PREVIEW_RESOURCE_BUDGET.maxTriangleCount + 200_000);
});

void test("checkSubsetPreviewResourceBudget: selecting a node with a dangling meshId fails closed as UNSAFE_METADATA -- an unresolvable reference is a refusal, never a value that happens to pass numerically", () => {
  const selected = new Set([nodeLocatorValue(5)]); // DanglingNode
  const result = checkSubsetPreviewResourceBudget(buildFixtureInspectionResult(), selected);
  assert.equal(result.outcome, "UNSAFE_METADATA");
  if (result.outcome !== "UNSAFE_METADATA") throw new Error("unreachable");
  const dimensions = result.unsafeDimensions.map((d) => d.dimension).sort();
  assert.ok(dimensions.includes("triangleCount"));
  assert.ok(dimensions.includes("vertexCount"));
});

void test("checkSubsetPreviewResourceBudget: selecting a node whose mesh has an UNKNOWN_OR_UNSAFE triangleCount fails closed as UNSAFE_METADATA", () => {
  const selected = new Set([nodeLocatorValue(7)]); // UnsafeNode
  const result = checkSubsetPreviewResourceBudget(buildFixtureInspectionResult(), selected);
  assert.equal(result.outcome, "UNSAFE_METADATA");
  if (result.outcome !== "UNSAFE_METADATA") throw new Error("unreachable");
  assert.deepEqual(result.unsafeDimensions, [{ dimension: "triangleCount", confidence: "UNKNOWN_OR_UNSAFE" }]);
});

void test("checkSubsetPreviewResourceBudget: immediate recovery -- an empty selection (post-refusal reset) is always WITHIN_BUDGET", () => {
  const result = checkSubsetPreviewResourceBudget(buildFixtureInspectionResult(), new Set());
  assert.deepEqual(result, { outcome: "WITHIN_BUDGET" });
});
