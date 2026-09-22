/**
 * Proves `preview-selection.ts`'s identity mapping against a REAL,
 * installed `@babylonjs/loaders` glTF 2.0 load (a genuine multi-object
 * GLB built by hand below -- two glTF nodes sharing one glTF mesh, plus
 * a third node with its own separate mesh, all three primitives sharing
 * one glTF material, a second, genuinely unused material, and one
 * texture never attached to any image), run through `loadSourceForPreview`
 * exactly like `preview-admission.test.ts` does -- never a hand-typed fake
 * standing in for the loader's own `_internalMetadata.gltf.pointers`
 * tagging. This is what RSP-5 consolidated prompt §3/§4 explicitly asks
 * for: "test real orchestration"/"never depend on display-name equality,
 * array order, or a freshly invented ID scheme" proven against the real
 * mechanism, not a mock of it.
 */
import assert from "node:assert/strict";
import { test } from "node:test";
import { InstancedMesh, Mesh, NullEngine } from "@babylonjs/core";
import { PRESERVATION_FEATURES } from "@retrostage-prep/asset-semantics";
import {
  createInspectionContainerEvidence,
  createInspectionExtensionUsage,
  createInspectionMaterialEntry,
  createInspectionMaterialSpecularEvidence,
  createInspectionMaterialTextureSlotEntry,
  createInspectionPreservationCoverage,
  createInspectionResourceBudgetEstimate,
  createInspectionResult,
  createInspectionSceneGraph,
  createInspectionTextureEntry,
  createMaterialStructuralLocator,
  createMeshStructuralLocator,
  createPrimitiveStructuralLocator,
  createTextureStructuralLocator,
  type InspectionResult,
} from "@retrostage-prep/inspection";
import { createPreviewSceneFromEngine } from "./preview-scene.ts";
import { createPreviewViewportFromSceneHandle } from "./preview-viewport.ts";
import { loadSourceForPreview } from "./preview-admission.ts";
import {
  applySelectionHighlight,
  buildPreviewContentIndex,
  instanceCountForMesh,
  resolveMaterialUsers,
  resolveTextureUsers,
} from "./preview-selection.ts";
import type { PreviewSourceSnapshot } from "./preview-source-snapshot.ts";

const SOURCE_GRAPH_HASH = "b".repeat(64);

function measured(value: number) {
  return { value, confidence: "VALIDATED" as const };
}
function fullPreservationCoverage() {
  const coverage: Record<string, boolean> = {};
  for (const feature of PRESERVATION_FEATURES) {
    coverage[feature] = false;
  }
  return coverage as Record<(typeof PRESERVATION_FEATURES)[number], boolean>;
}

/**
 * Builds a genuine 2-chunk GLB (JSON chunk + embedded BIN chunk, both
 * 4-byte aligned per the container spec) -- mirrors
 * `preview-admission.test.ts`'s own `buildMinimalGlb` (JSON-chunk-only)
 * but adds a real embedded binary buffer, since this fixture needs actual
 * POSITION accessor data for its meshes to carry real geometry.
 */
function buildGlbWithBin(json: object, bin: Uint8Array): Uint8Array {
  const jsonBytes = new TextEncoder().encode(JSON.stringify(json));
  const jsonPadded = Math.ceil(jsonBytes.length / 4) * 4;
  const jsonChunk = new Uint8Array(jsonPadded);
  jsonChunk.set(jsonBytes);
  jsonChunk.fill(0x20, jsonBytes.length);

  const binPadded = Math.ceil(bin.length / 4) * 4;
  const binChunk = new Uint8Array(binPadded);
  binChunk.set(bin);
  binChunk.fill(0x00, bin.length);

  const totalLength = 12 + 8 + jsonChunk.length + 8 + binChunk.length;
  const glb = new Uint8Array(totalLength);
  const view = new DataView(glb.buffer);
  view.setUint32(0, 0x46546c67, true); // magic "glTF"
  view.setUint32(4, 2, true); // version
  view.setUint32(8, totalLength, true); // total length
  view.setUint32(12, jsonChunk.length, true);
  view.setUint32(16, 0x4e4f534a, true); // chunk type "JSON"
  glb.set(jsonChunk, 20);
  const binChunkHeaderOffset = 20 + jsonChunk.length;
  view.setUint32(binChunkHeaderOffset, binChunk.length, true);
  view.setUint32(binChunkHeaderOffset + 4, 0x004e4942, true); // chunk type "BIN\0"
  glb.set(binChunk, binChunkHeaderOffset + 8);
  return glb;
}

/**
 * The `InspectionResult` describing {@link buildFixtureGlb}'s own
 * materials/textures -- built with the SAME real `create*` factory
 * functions the actual `inspection` package uses (never a hand-typed
 * object literal standing in for one), carrying `SOURCE_GRAPH_HASH` so
 * its locators line up with the ones `buildPreviewContentIndex` derives
 * from the real Babylon load below. `withSpecularGap`: when true, marks
 * material 1 (the unused one) as also declaring a `KHR_materials_specular`
 * texture this contract cannot resolve to a `textureId` -- proving
 * `resolveTextureUsers`'s own `coverageComplete` disclosure fires for
 * ANY such material in the result, not only one relevant to the query.
 */
function buildFixtureInspectionResult(withSpecularGap: boolean): InspectionResult {
  return createInspectionResult({
    semanticNormalizationVersion: "asset-semantics-v1",
    sourceGraphHash: SOURCE_GRAPH_HASH,
    containerEvidence: createInspectionContainerEvidence({
      detectedFormat: "GLB",
      formatVersion: { value: "2.0", confidence: "HEADER_DERIVED" },
      extensionMismatch: false,
    }),
    resources: [],
    sceneGraph: createInspectionSceneGraph({ scenes: [], nodes: [] }),
    materials: [
      createInspectionMaterialEntry({
        sourceGraphHash: SOURCE_GRAPH_HASH,
        materialIndex: 0,
        name: "Shared",
        model: "PBR_METALLIC_ROUGHNESS",
        alphaMode: "OPAQUE",
        doubleSided: false,
        textureSlots: [
          createInspectionMaterialTextureSlotEntry({
            slot: "baseColor",
            textureId: createTextureStructuralLocator(SOURCE_GRAPH_HASH, 0),
            texCoordSet: 0,
          }),
        ],
      }),
      createInspectionMaterialEntry({
        sourceGraphHash: SOURCE_GRAPH_HASH,
        materialIndex: 1,
        name: "Unused",
        model: "PBR_METALLIC_ROUGHNESS",
        alphaMode: "OPAQUE",
        doubleSided: false,
        ...(withSpecularGap
          ? {
              specular: createInspectionMaterialSpecularEvidence({
                specularFactor: 1,
                specularColorFactor: [1, 1, 1],
                hasSpecularTexture: true,
                hasSpecularColorTexture: false,
              }),
            }
          : {}),
      }),
    ],
    textures: [createInspectionTextureEntry({ sourceGraphHash: SOURCE_GRAPH_HASH, textureIndex: 0 })],
    extensionUsage: createInspectionExtensionUsage([]),
    preservationCoverage: createInspectionPreservationCoverage(fullPreservationCoverage()),
    resourceBudget: createInspectionResourceBudgetEstimate({
      bytes: {
        rootContainerBytes: measured(1024),
        rootJsonBytes: measured(512),
        totalResolvedSourceBytes: measured(1024),
        dataUriBytes: measured(0),
      },
      counts: {
        resolvedResourceCount: measured(0),
        nodeCount: measured(3),
        meshCount: measured(2),
        primitiveCount: measured(2),
        accessorCount: measured(2),
        materialCount: measured(2),
        textureCount: measured(1),
        imageCount: measured(0),
        animationCount: measured(0),
        animationChannelCount: measured(0),
        animationSamplerCount: measured(0),
        skinCount: measured(0),
        jointCount: measured(0),
        morphTargetCount: measured(0),
      },
      geometry: {
        vertexCount: measured(6),
        triangleCount: measured(2),
      },
      textureCost: {
        aggregateTexturePixelCount: measured(0),
      },
      workingSet: {
        estimatedInspectionWorkingSetBytes: measured(65536),
        estimatedPreviewWorkingSetBytes: measured(65536),
      },
    }),
    structuralInspectionComplete: true,
  });
}

/**
 * Loads {@link buildFixtureGlb} into a real, headless `NullEngine` scene
 * via the real `loadSourceForPreview` admission gate (never a raw,
 * unchecked `ImportMeshAsync` call) -- returns both the resulting real
 * `ISceneLoaderAsyncResult.meshes` and the `sceneHandle`/`inspectionResult`
 * pairing a caller needs to build a `PreviewContentIndex` from them,
 * exactly like `App.tsx`'s own real `PREVIEW_READY` handling does.
 */
async function loadFixtureScene(withSpecularGap = false) {
  const engine = new NullEngine();
  const sceneHandle = createPreviewSceneFromEngine(engine);
  const inspectionResult = buildFixtureInspectionResult(withSpecularGap);
  const snapshot: PreviewSourceSnapshot = {
    primaryBytes: buildFixtureGlb(),
    primaryFileName: "fixture.glb",
    resolvedResources: new Map(),
  };
  const loadResult = await loadSourceForPreview(sceneHandle, snapshot, inspectionResult);
  if (loadResult.status !== "LOADED") {
    throw new Error(`fixture failed to load: ${loadResult.status}`);
  }
  return { engine, sceneHandle, inspectionResult, loadResult };
}

/**
 * The fixture this whole file tests against: three glTF NODES (0, 1, 2),
 * only TWO distinct glTF MESHES (mesh 0 is referenced by both node 0 and
 * node 1 -- a real shared-instance case, per `createInstances` defaulting
 * to `true`; mesh 1 is referenced only by node 2), both meshes deliberately
 * sharing the identical declared `name` ("SharedName") to prove locator
 * resolution never depends on it, and both primitives sharing material 0
 * (a real shared-material case) while material 1 is genuinely unused by
 * any primitive (the "no users" case). Texture 0 is declared but attached
 * to no image and to no material's textureSlots below -- material 0's own
 * `KHR_materials_specular` block below is what actually exercises the
 * "coverage incomplete" disclosure.
 */
function buildFixtureGlb(): Uint8Array {
  const meshAPositions = new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]);
  const meshBPositions = new Float32Array([0, 0, 0, 2, 0, 0, 0, 2, 0]);
  const bin = new Uint8Array(72);
  bin.set(new Uint8Array(meshAPositions.buffer), 0);
  bin.set(new Uint8Array(meshBPositions.buffer), 36);

  return buildGlbWithBin(
    {
      asset: { version: "2.0" },
      scene: 0,
      scenes: [{ nodes: [0, 1, 2] }],
      nodes: [
        { name: "Instance A", mesh: 0 },
        { name: "Instance B", mesh: 0, translation: [10, 0, 0] },
        { name: "Solo", mesh: 1, translation: [-5, 0, 0] },
      ],
      meshes: [
        { name: "SharedName", primitives: [{ attributes: { POSITION: 0 }, material: 0, mode: 4 }] },
        { name: "SharedName", primitives: [{ attributes: { POSITION: 1 }, material: 0, mode: 4 }] },
      ],
      materials: [{ name: "Shared" }, { name: "Unused" }],
      accessors: [
        { bufferView: 0, byteOffset: 0, componentType: 5126, count: 3, type: "VEC3", min: [0, 0, 0], max: [1, 1, 0] },
        { bufferView: 0, byteOffset: 36, componentType: 5126, count: 3, type: "VEC3", min: [0, 0, 0], max: [2, 2, 0] },
      ],
      bufferViews: [{ buffer: 0, byteOffset: 0, byteLength: 72 }],
      buffers: [{ byteLength: 72 }],
    },
    bin,
  );
}

void test("buildPreviewContentIndex: a glTF mesh shared by two nodes resolves to its full set of Babylon instances, not just the first one found", async () => {
  const { sceneHandle, loadResult } = await loadFixtureScene();
  try {
    const index = buildPreviewContentIndex(loadResult.result, SOURCE_GRAPH_HASH);
    const meshLocator0 = createMeshStructuralLocator(SOURCE_GRAPH_HASH, 0).value;
    const instances = index.meshesByMeshLocator.get(meshLocator0);
    assert.ok(instances, "expected mesh 0 to have registered instances");
    assert.equal(instances.length, 2, "glTF mesh 0 is referenced by two nodes (Instance A, Instance B)");
    assert.equal(instanceCountForMesh(meshLocator0, index), 2);

    // `createInstances` defaults to true: the FIRST node to reference a
    // shared mesh gets a real Mesh; every subsequent referencing node
    // gets a Babylon InstancedMesh pointing at it. Both still carry the
    // identical /meshes/0/primitives/0 pointer this index groups on.
    const realMeshes = instances.filter((mesh) => !(mesh instanceof InstancedMesh));
    const instancedMeshes = instances.filter((mesh) => mesh instanceof InstancedMesh);
    assert.equal(realMeshes.length, 1, "expected exactly one real Mesh among the shared mesh's instances");
    assert.equal(instancedMeshes.length, 1, "expected exactly one InstancedMesh among the shared mesh's instances");
    assert.ok(realMeshes[0] instanceof Mesh);

    // The two instances are still distinguishable at the NODE level, via
    // each one's own separately-tagged /nodes/{index} ancestor -- proving
    // instance-level identity survives even though the mesh-level
    // locator is deliberately shared.
    const nodeLocators = new Set(instances.map((mesh) => index.nodeLocatorForBabylonMesh.get(mesh)));
    assert.equal(nodeLocators.size, 2, "expected two distinct node locators for the two node instances");
    assert.ok(![...nodeLocators].includes(undefined), "every instance's owning node must be resolvable for a well-formed fixture");
  } finally {
    sceneHandle.dispose();
  }
});

void test("buildPreviewContentIndex: a glTF mesh referenced by exactly one node resolves to exactly one Babylon instance", async () => {
  const { sceneHandle, loadResult } = await loadFixtureScene();
  try {
    const index = buildPreviewContentIndex(loadResult.result, SOURCE_GRAPH_HASH);
    const meshLocator1 = createMeshStructuralLocator(SOURCE_GRAPH_HASH, 1).value;
    const instances = index.meshesByMeshLocator.get(meshLocator1);
    assert.ok(instances, "expected mesh 1 to have registered instances");
    assert.equal(instances.length, 1);
    assert.equal(instanceCountForMesh(meshLocator1, index), 1);
    assert.ok(instances[0] instanceof Mesh && !(instances[0] instanceof InstancedMesh));
  } finally {
    sceneHandle.dispose();
  }
});

void test('buildPreviewContentIndex: two glTF meshes sharing the identical declared name ("SharedName") are never merged -- identity comes only from loader pointers, never from name', async () => {
  const { sceneHandle, loadResult } = await loadFixtureScene();
  try {
    const index = buildPreviewContentIndex(loadResult.result, SOURCE_GRAPH_HASH);
    assert.equal(index.meshesByMeshLocator.size, 2, 'expected two distinct mesh-locator groups despite both glTF meshes being named "SharedName"');
    const meshLocator0 = createMeshStructuralLocator(SOURCE_GRAPH_HASH, 0).value;
    const meshLocator1 = createMeshStructuralLocator(SOURCE_GRAPH_HASH, 1).value;
    assert.notEqual(meshLocator0, meshLocator1);
    assert.ok(index.meshesByMeshLocator.has(meshLocator0));
    assert.ok(index.meshesByMeshLocator.has(meshLocator1));
  } finally {
    sceneHandle.dispose();
  }
});

void test("buildPreviewContentIndex: meshesByPrimitiveLocator groups by the finer (mesh,primitive) pointer, distinct across meshes that happen to share the same in-mesh primitive index", async () => {
  const { sceneHandle, loadResult } = await loadFixtureScene();
  try {
    const index = buildPreviewContentIndex(loadResult.result, SOURCE_GRAPH_HASH);
    const primitiveLocator0 = createPrimitiveStructuralLocator(SOURCE_GRAPH_HASH, 0, 0).value;
    const primitiveLocator1 = createPrimitiveStructuralLocator(SOURCE_GRAPH_HASH, 1, 0).value;
    assert.notEqual(primitiveLocator0, primitiveLocator1);
    assert.equal(index.meshesByPrimitiveLocator.get(primitiveLocator0)?.length, 2);
    assert.equal(index.meshesByPrimitiveLocator.get(primitiveLocator1)?.length, 1);
  } finally {
    sceneHandle.dispose();
  }
});

void test("resolveMaterialUsers: returns every live Babylon primitive-mesh object actually assigned that material, read off each mesh's own .material -- and an empty array for a genuinely unused material", async () => {
  const { sceneHandle, loadResult } = await loadFixtureScene();
  try {
    const index = buildPreviewContentIndex(loadResult.result, SOURCE_GRAPH_HASH);
    const materialLocator0 = createMaterialStructuralLocator(SOURCE_GRAPH_HASH, 0).value;
    const materialLocator1 = createMaterialStructuralLocator(SOURCE_GRAPH_HASH, 1).value;
    const users0 = resolveMaterialUsers(materialLocator0, index);
    const users1 = resolveMaterialUsers(materialLocator1, index);
    assert.equal(users0.length, 3, "all three primitive-mesh objects (2 shared-mesh instances + 1 solo) declare material 0");
    assert.equal(users1.length, 0, 'material 1 ("Unused") is declared but referenced by no primitive in the fixture');
  } finally {
    sceneHandle.dispose();
  }
});

void test("resolveTextureUsers: resolves users through the material -> textureSlots -> real material-users relationship chain, with coverage reported complete when no specular-only texture reference exists anywhere in the source", async () => {
  const { sceneHandle, inspectionResult, loadResult } = await loadFixtureScene(false);
  try {
    const index = buildPreviewContentIndex(loadResult.result, SOURCE_GRAPH_HASH);
    const textureLocator0 = createTextureStructuralLocator(SOURCE_GRAPH_HASH, 0).value;
    const result = resolveTextureUsers(inspectionResult, textureLocator0, index);
    assert.equal(result.coverageComplete, true);
    assert.equal(result.meshes.length, 3, "texture 0 is material 0's baseColor slot, and material 0's real users are all three primitive-mesh objects");
  } finally {
    sceneHandle.dispose();
  }
});

void test("resolveTextureUsers: honestly reports coverage incomplete whenever ANY material declares a specular-only texture reference this contract cannot resolve to a textureId -- never silently reported as complete just because the queried texture's own relationship happens to be resolvable", async () => {
  const { sceneHandle, inspectionResult, loadResult } = await loadFixtureScene(true);
  try {
    const index = buildPreviewContentIndex(loadResult.result, SOURCE_GRAPH_HASH);
    const textureLocator0 = createTextureStructuralLocator(SOURCE_GRAPH_HASH, 0).value;
    const result = resolveTextureUsers(inspectionResult, textureLocator0, index);
    assert.equal(
      result.coverageComplete,
      false,
      "material 1's KHR_materials_specular evidence makes coverage incomplete for ANY texture query, not only one that would otherwise resolve through material 1",
    );
    // The actually-resolvable relationship (material 0 -> texture 0 ->
    // its real users) must still be reported, never withheld just
    // because coverage is incomplete elsewhere in the source.
    assert.equal(result.meshes.length, 3);
  } finally {
    sceneHandle.dispose();
  }
});

void test("applySelectionHighlight: toggles showBoundingBox on the new selection and clears it from the previous one, safely skipping a mesh that has already been disposed", async () => {
  const { sceneHandle, loadResult } = await loadFixtureScene();
  try {
    const index = buildPreviewContentIndex(loadResult.result, SOURCE_GRAPH_HASH);
    const meshLocator0 = createMeshStructuralLocator(SOURCE_GRAPH_HASH, 0).value;
    const meshLocator1 = createMeshStructuralLocator(SOURCE_GRAPH_HASH, 1).value;
    const selectionA = index.meshesByMeshLocator.get(meshLocator0) ?? [];
    const selectionB = index.meshesByMeshLocator.get(meshLocator1) ?? [];
    assert.equal(selectionA.length, 2);
    assert.equal(selectionB.length, 1);

    applySelectionHighlight(undefined, selectionA);
    for (const mesh of selectionA) {
      assert.equal(mesh.showBoundingBox, true);
    }

    applySelectionHighlight(selectionA, selectionB);
    for (const mesh of selectionA) {
      assert.equal(mesh.showBoundingBox, false, "previous selection must be cleared when replaced by a new one");
    }
    for (const mesh of selectionB) {
      assert.equal(mesh.showBoundingBox, true);
    }

    // A mesh disposed out from under a still-pending highlight call (e.g.
    // a just-superseded load racing this one) must be skipped, never
    // thrown on.
    selectionB[0]?.dispose();
    assert.doesNotThrow(() => {
      applySelectionHighlight(selectionB, undefined);
    });
  } finally {
    sceneHandle.dispose();
  }
});

void test('frameToMeshes: framing the union of all instances of a shared mesh covers a strictly larger world-space extent than framing just one instance alone -- proving "Frame selected" never silently frames only the first instance found', async () => {
  const { sceneHandle, loadResult } = await loadFixtureScene();
  try {
    const index = buildPreviewContentIndex(loadResult.result, SOURCE_GRAPH_HASH);
    const meshLocator0 = createMeshStructuralLocator(SOURCE_GRAPH_HASH, 0).value;
    const allInstances = index.meshesByMeshLocator.get(meshLocator0) ?? [];
    assert.equal(allInstances.length, 2);
    const [firstInstance] = allInstances;
    assert.ok(firstInstance);

    const viewport = createPreviewViewportFromSceneHandle(sceneHandle);
    try {
      const singleOutcome = viewport.frameToMeshes([firstInstance]);
      assert.equal(singleOutcome, "FRAMED");
      const singleRadius = viewport.camera.radius;

      const unionOutcome = viewport.frameToMeshes(allInstances);
      assert.equal(unionOutcome, "FRAMED");
      const unionRadius = viewport.camera.radius;

      assert.ok(
        unionRadius > singleRadius,
        `expected framing both instances (union radius ${unionRadius}) to require a larger camera distance than framing just the first instance alone (${singleRadius}), since Instance B sits 10 units away from Instance A`,
      );
    } finally {
      viewport.dispose();
    }
  } finally {
    sceneHandle.dispose();
  }
});
