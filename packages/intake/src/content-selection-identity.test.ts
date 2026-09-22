/**
 * CORR1-B: proves `content-selection-identity.ts` actually reuses RSP-4's
 * real `translation-core` selection-identity authority -- never a second,
 * independently-computed hash framework -- for every logical item
 * `packages/inspection` discovers. Mirrors the exact required-tests list
 * from the CORR1 correction prompt's own CORR1-B section:
 *
 *  - same graph + same selector -> same selection identity;
 *  - changed SourceGraphHash + same structural locator -> different
 *    selection identity;
 *  - different logical item/group -> different selection identity;
 *  - duplicate and missing display names are valid and collision-safe;
 *  - semantically equivalent discovery ordering produces equivalent
 *    identities;
 *  - absolute path, timestamp, randomness, runtime identity, and
 *    display-only name do not enter identity material;
 *  - reuse, not reimplementation: every value this module produces is
 *    exactly what calling `translation-core`'s own
 *    `computeContentSelectionIdentity` directly would produce for the
 *    same (`SourceGraphHash`, `LogicalContentSelector`) pair.
 *
 * "No first-party dependency cycle was introduced" is not a runtime
 * property of any one call -- it is proven structurally: `packages/intake`
 * already depends on both `@retrostage-prep/inspection` and
 * `@retrostage-prep/translation-core` (see `resource-graph.ts`'s own,
 * pre-existing `computeSourceGraphHash` import), and neither of those two
 * packages' own `package.json` lists `@retrostage-prep/intake` as a
 * dependency -- this module adds no new edge, only a new consumer of two
 * edges that already existed. See the CORR1 report for the exact
 * `package.json` evidence.
 */

import assert from "node:assert/strict";
import { test } from "node:test";

import { PRESERVATION_FEATURES } from "@retrostage-prep/asset-semantics";
import { createSourceGraphHash } from "@retrostage-prep/contracts";
import {
  createInspectionAttributeEvidence,
  createInspectionContainerEvidence,
  createInspectionExtensionUsage,
  createInspectionMaterialEntry,
  createInspectionMeshEntry,
  createInspectionNodeEntry,
  createInspectionPreservationCoverage,
  createInspectionPrimitiveEntry,
  createInspectionResourceBudgetEstimate,
  createInspectionResourceSummary,
  createInspectionResult,
  createInspectionSceneEntry,
  createInspectionSceneGraph,
  type InspectionResult,
} from "@retrostage-prep/inspection";
import { computeContentSelectionIdentity, createLogicalContentSelector } from "@retrostage-prep/translation-core";

import { computeInspectionContentSelectionIdentities, contentSelectionIdentityForLocator } from "./content-selection-identity.ts";

const HASH_A = "a".repeat(64);
const HASH_B = "b".repeat(64);

function measuredCount(value: number) {
  return { value, confidence: "VALIDATED" as const };
}
function declaredCount(value: number) {
  return { value, confidence: "DECLARED_ONLY" as const };
}
function fullPreservationCoverage() {
  const coverage: Record<string, boolean> = {};
  for (const feature of PRESERVATION_FEATURES) {
    coverage[feature] = false;
  }
  return coverage as Record<(typeof PRESERVATION_FEATURES)[number], boolean>;
}
function sampleBudget() {
  return createInspectionResourceBudgetEstimate({
    bytes: {
      rootContainerBytes: measuredCount(1024),
      rootJsonBytes: measuredCount(512),
      totalResolvedSourceBytes: measuredCount(2048),
      dataUriBytes: measuredCount(0),
    },
    counts: {
      resolvedResourceCount: measuredCount(1),
      nodeCount: measuredCount(1),
      meshCount: measuredCount(1),
      primitiveCount: measuredCount(1),
      accessorCount: measuredCount(1),
      materialCount: measuredCount(1),
      textureCount: measuredCount(0),
      imageCount: measuredCount(0),
      animationCount: measuredCount(0),
      animationChannelCount: measuredCount(0),
      animationSamplerCount: measuredCount(0),
      skinCount: measuredCount(0),
      jointCount: measuredCount(0),
      morphTargetCount: measuredCount(0),
    },
    geometry: {
      vertexCount: declaredCount(3),
      triangleCount: declaredCount(1),
    },
    textureCost: {
      aggregateTexturePixelCount: declaredCount(0),
    },
    workingSet: {
      estimatedInspectionWorkingSetBytes: declaredCount(65536),
      estimatedPreviewWorkingSetBytes: declaredCount(131072),
    },
  });
}

function buildPrimitive(sourceGraphHash: string, meshIndex: number) {
  return createInspectionPrimitiveEntry({
    sourceGraphHash,
    meshIndex,
    primitiveIndex: 0,
    mode: "TRIANGLES",
    indexed: true,
    vertexCount: declaredCount(3),
    triangleCount: declaredCount(1),
    attributes: [
      createInspectionAttributeEvidence({
        semantic: "POSITION",
        componentType: "FLOAT",
        accessorType: "VEC3",
        count: 3,
        normalized: false,
        sparse: false,
      }),
    ],
  });
}

function at<T>(arr: readonly T[], index: number): T {
  const value = arr[index];
  if (value === undefined) {
    throw new Error(`content-selection-identity.test.ts: expected an element at index ${String(index)}.`);
  }
  return value;
}

function mustFind<T>(arr: readonly T[], predicate: (item: T) => boolean): T {
  const value = arr.find(predicate);
  if (value === undefined) {
    throw new Error("content-selection-identity.test.ts: expected a matching element.");
  }
  return value;
}

interface BuildResultOptions {
  readonly sourceGraphHash: string;
  readonly meshName?: string;
  readonly secondMesh?: boolean;
  /** When true, the second mesh (declared index 1) is placed BEFORE the first (declared index 0) in `meshes[]` -- proves identity tracks each entry's own declared `meshIndex`, never array/discovery order. */
  readonly reorderMeshes?: boolean;
}

function buildResult(options: BuildResultOptions): InspectionResult {
  const { sourceGraphHash } = options;

  const mesh0 = createInspectionMeshEntry({
    sourceGraphHash,
    meshIndex: 0,
    ...(options.meshName !== undefined ? { name: options.meshName } : {}),
    primitives: [buildPrimitive(sourceGraphHash, 0)],
  });

  const meshes = [mesh0];
  if (options.secondMesh) {
    const mesh1 = createInspectionMeshEntry({
      sourceGraphHash,
      meshIndex: 1,
      primitives: [buildPrimitive(sourceGraphHash, 1)],
    });
    meshes.length = 0;
    meshes.push(...(options.reorderMeshes ? [mesh1, mesh0] : [mesh0, mesh1]));
  }

  const material = createInspectionMaterialEntry({
    sourceGraphHash,
    materialIndex: 0,
    model: "PBR_METALLIC_ROUGHNESS",
    alphaMode: "OPAQUE",
    doubleSided: false,
  });

  const node = createInspectionNodeEntry({
    sourceGraphHash,
    nodeIndex: 0,
    transform: { kind: "IDENTITY" },
    meshId: mesh0.meshId,
  });
  const scene = createInspectionSceneEntry({ sceneIndex: 0, rootNodeIds: [node.nodeId] });
  const sceneGraph = createInspectionSceneGraph({ defaultSceneIndex: 0, scenes: [scene], nodes: [node] });

  return createInspectionResult({
    semanticNormalizationVersion: "asset-semantics-v1",
    sourceGraphHash,
    containerEvidence: createInspectionContainerEvidence({
      detectedFormat: "GLB",
      formatVersion: { value: "2.0", confidence: "HEADER_DERIVED" },
      extensionMismatch: false,
    }),
    resources: [createInspectionResourceSummary({ role: "BUFFER", resourceIndex: 0, status: "RESOLVED", byteLength: 1024 })],
    sceneGraph,
    meshes,
    materials: [material],
    extensionUsage: createInspectionExtensionUsage([]),
    preservationCoverage: createInspectionPreservationCoverage(fullPreservationCoverage()),
    resourceBudget: sampleBudget(),
    structuralInspectionComplete: true,
  });
}

void test("computeInspectionContentSelectionIdentities: same graph + same structural locator produces the same selection identity", () => {
  const resultA = buildResult({ sourceGraphHash: HASH_A });
  const resultB = buildResult({ sourceGraphHash: HASH_A });
  const identitiesA = computeInspectionContentSelectionIdentities(resultA);
  const identitiesB = computeInspectionContentSelectionIdentities(resultB);
  const idA = contentSelectionIdentityForLocator(identitiesA, at(resultA.meshes, 0).meshId);
  const idB = contentSelectionIdentityForLocator(identitiesB, at(resultB.meshes, 0).meshId);
  assert.notEqual(idA, undefined);
  assert.equal(idA, idB);
});

void test("computeInspectionContentSelectionIdentities: changed SourceGraphHash + same structural locator produces a different selection identity", () => {
  const resultA = buildResult({ sourceGraphHash: HASH_A });
  const resultB = buildResult({ sourceGraphHash: HASH_B });
  assert.equal(at(resultA.meshes, 0).meshId.locator, at(resultB.meshes, 0).meshId.locator);
  const identitiesA = computeInspectionContentSelectionIdentities(resultA);
  const identitiesB = computeInspectionContentSelectionIdentities(resultB);
  const idA = contentSelectionIdentityForLocator(identitiesA, at(resultA.meshes, 0).meshId);
  const idB = contentSelectionIdentityForLocator(identitiesB, at(resultB.meshes, 0).meshId);
  assert.notEqual(idA, idB);
});

void test("computeInspectionContentSelectionIdentities: different logical item produces a different selection identity", () => {
  const result = buildResult({ sourceGraphHash: HASH_A, secondMesh: true });
  const identities = computeInspectionContentSelectionIdentities(result);
  const id0 = contentSelectionIdentityForLocator(identities, mustFind(result.meshes, (m) => m.meshId.locator === "0").meshId);
  const id1 = contentSelectionIdentityForLocator(identities, mustFind(result.meshes, (m) => m.meshId.locator === "1").meshId);
  const materialId = contentSelectionIdentityForLocator(identities, at(result.materials, 0).materialId);
  assert.notEqual(id0, id1);
  assert.notEqual(id0, materialId);
  assert.notEqual(id1, materialId);
});

void test("computeInspectionContentSelectionIdentities: duplicate and missing display names are valid and do not affect selection identity", () => {
  const resultNoName = buildResult({ sourceGraphHash: HASH_A });
  const resultNamedOnce = buildResult({ sourceGraphHash: HASH_A, meshName: "Duplicate Name" });
  const resultNamedAgain = buildResult({ sourceGraphHash: HASH_A, meshName: "Duplicate Name" });

  const idNoName = contentSelectionIdentityForLocator(computeInspectionContentSelectionIdentities(resultNoName), at(resultNoName.meshes, 0).meshId);
  const idNamedOnce = contentSelectionIdentityForLocator(computeInspectionContentSelectionIdentities(resultNamedOnce), at(resultNamedOnce.meshes, 0).meshId);
  const idNamedAgain = contentSelectionIdentityForLocator(computeInspectionContentSelectionIdentities(resultNamedAgain), at(resultNamedAgain.meshes, 0).meshId);

  assert.equal(idNoName, idNamedOnce);
  assert.equal(idNamedOnce, idNamedAgain);
});

void test("computeInspectionContentSelectionIdentities: semantically equivalent discovery ordering produces equivalent identities", () => {
  const forward = buildResult({ sourceGraphHash: HASH_A, secondMesh: true });
  const reversed = buildResult({ sourceGraphHash: HASH_A, secondMesh: true, reorderMeshes: true });
  assert.notEqual(at(forward.meshes, 0).meshId.locator, at(reversed.meshes, 0).meshId.locator, "sanity: the two results really do discover meshes in a different array order");

  const identitiesForward = computeInspectionContentSelectionIdentities(forward);
  const identitiesReversed = computeInspectionContentSelectionIdentities(reversed);

  for (const locatorString of ["0", "1"]) {
    const meshForward = mustFind(forward.meshes, (m) => m.meshId.locator === locatorString);
    const meshReversed = mustFind(reversed.meshes, (m) => m.meshId.locator === locatorString);
    assert.equal(
      contentSelectionIdentityForLocator(identitiesForward, meshForward.meshId),
      contentSelectionIdentityForLocator(identitiesReversed, meshReversed.meshId),
    );
  }
});

void test("computeInspectionContentSelectionIdentities: repeated computation over the same InspectionResult is fully deterministic (no timestamp/randomness/runtime identity enters identity material)", () => {
  const result = buildResult({ sourceGraphHash: HASH_A, secondMesh: true });
  const first = computeInspectionContentSelectionIdentities(result);
  const second = computeInspectionContentSelectionIdentities(result);
  assert.equal(first.size, second.size);
  for (const [key, value] of first) {
    assert.equal(second.get(key), value);
  }
});

void test("computeInspectionContentSelectionIdentities: reuse, not reimplementation -- every value is exactly translation-core's own computeContentSelectionIdentity result", () => {
  const result = buildResult({ sourceGraphHash: HASH_A });
  const identities = computeInspectionContentSelectionIdentities(result);
  const meshId = at(result.meshes, 0).meshId;
  const expected = computeContentSelectionIdentity(
    createSourceGraphHash(result.sourceGraphHash),
    createLogicalContentSelector({ kind: "ITEM", contentClass: meshId.kind, contentId: meshId.locator }),
  );
  assert.equal(contentSelectionIdentityForLocator(identities, meshId), expected);

  const materialId = at(result.materials, 0).materialId;
  const expectedMaterial = computeContentSelectionIdentity(
    createSourceGraphHash(result.sourceGraphHash),
    createLogicalContentSelector({ kind: "ITEM", contentClass: materialId.kind, contentId: materialId.locator }),
  );
  assert.equal(contentSelectionIdentityForLocator(identities, materialId), expectedMaterial);
});

void test("contentSelectionIdentityForLocator: returns undefined for a locator that did not originate from the same InspectionResult", () => {
  const resultA = buildResult({ sourceGraphHash: HASH_A });
  const resultB = buildResult({ sourceGraphHash: HASH_B });
  const identitiesA = computeInspectionContentSelectionIdentities(resultA);
  assert.equal(contentSelectionIdentityForLocator(identitiesA, at(resultB.meshes, 0).meshId), undefined);
});
