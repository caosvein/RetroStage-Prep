/**
 * Proves the preview admission gate against the REAL, installed
 * `@babylonjs/core`/`@babylonjs/loaders` (a real `NullEngine` and the real
 * glTF 2.0 `ImportMeshAsync` pipeline, headless-safe per this codebase's
 * established testing convention -- see `decoder-policy.test.ts`), and
 * against real `@retrostage-prep/inspection` constructor functions (never
 * hand-typed fixture objects), matching `packages/intake/src/content-
 * selection-identity.test.ts`'s own established fixture pattern.
 */
import assert from "node:assert/strict";
import { test } from "node:test";
import { NullEngine } from "@babylonjs/core";
import { FilesInputStore } from "@babylonjs/core/Misc/filesInputStore.js";
import { PRESERVATION_FEATURES } from "@retrostage-prep/asset-semantics";
import {
  createInspectionContainerEvidence,
  createInspectionExtensionEntry,
  createInspectionExtensionUsage,
  createInspectionPreservationCoverage,
  createInspectionResourceBudgetEstimate,
  createInspectionResult,
  createInspectionSceneGraph,
  type CreateInspectionExtensionEntryInput,
  type InspectionResult,
} from "@retrostage-prep/inspection";
import { createPreviewSceneFromEngine } from "./preview-scene.ts";
import { loadSourceForPreview, loadSubsetPreview } from "./preview-admission.ts";
import { DEFAULT_PREVIEW_RESOURCE_BUDGET } from "./preview-resource-budget.ts";
import type { PreviewSourceSnapshot } from "./preview-source-snapshot.ts";

function measured(value: number) {
  return { value, confidence: "VALIDATED" as const };
}
function unsafe(value: number) {
  return { value, confidence: "UNKNOWN_OR_UNSAFE" as const };
}
function fullPreservationCoverage() {
  const coverage: Record<string, boolean> = {};
  for (const feature of PRESERVATION_FEATURES) {
    coverage[feature] = false;
  }
  return coverage as Record<(typeof PRESERVATION_FEATURES)[number], boolean>;
}

interface BuildInspectionResultOptions {
  /**
   * RSP-5 correction §4: generalized from the old single-purpose
   * `blockingExtension?: string` (which always forced `required: true,
   * supportClass: "UNSUPPORTED_BLOCKING"`) so tests can exercise
   * `loadSourceForPreview`'s new preview-specific policy across all four
   * combinations of (decoder-dependent name vs. not) x (required vs.
   * optional) -- see preview-admission.ts's own top doc comment, point 1.
   */
  readonly extensionEntries?: readonly CreateInspectionExtensionEntryInput[];
  readonly triangleCount?: number;
  readonly aggregateTexturePixelCountUnsafe?: boolean;
}

function buildInspectionResult(options: BuildInspectionResultOptions = {}): InspectionResult {
  const extensionUsage = createInspectionExtensionUsage(
    (options.extensionEntries ?? []).map((entry) => createInspectionExtensionEntry(entry)),
  );

  return createInspectionResult({
    semanticNormalizationVersion: "asset-semantics-v1",
    sourceGraphHash: "a".repeat(64),
    containerEvidence: createInspectionContainerEvidence({
      detectedFormat: "GLB",
      formatVersion: { value: "2.0", confidence: "HEADER_DERIVED" },
      extensionMismatch: false,
    }),
    resources: [],
    sceneGraph: createInspectionSceneGraph({ scenes: [], nodes: [] }),
    extensionUsage,
    preservationCoverage: createInspectionPreservationCoverage(fullPreservationCoverage()),
    resourceBudget: createInspectionResourceBudgetEstimate({
      bytes: {
        rootContainerBytes: measured(64),
        rootJsonBytes: measured(64),
        totalResolvedSourceBytes: measured(64),
        dataUriBytes: measured(0),
      },
      counts: {
        resolvedResourceCount: measured(0),
        nodeCount: measured(0),
        meshCount: measured(0),
        primitiveCount: measured(0),
        accessorCount: measured(0),
        materialCount: measured(0),
        textureCount: measured(0),
        imageCount: measured(0),
        animationCount: measured(0),
        animationChannelCount: measured(0),
        animationSamplerCount: measured(0),
        skinCount: measured(0),
        jointCount: measured(0),
        morphTargetCount: measured(0),
      },
      geometry: {
        vertexCount: measured(0),
        triangleCount: options.triangleCount !== undefined
          ? measured(options.triangleCount)
          : measured(0),
      },
      textureCost: {
        aggregateTexturePixelCount: options.aggregateTexturePixelCountUnsafe
          ? unsafe(0)
          : measured(0),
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
 * Builds a genuine, spec-valid minimal GLB container (12-byte header + one
 * JSON chunk, 4-byte aligned) around a minimal-but-valid glTF 2.0 document
 * with an empty default scene and no buffers/meshes/textures -- a real
 * binary the real `@babylonjs/loaders` glTF 2.0 plugin can actually
 * parse, not a mock. Deliberately has nothing to decode (no accessors, no
 * images), so it stays safe to load in any test environment.
 */
function buildMinimalGlb(json: object): Uint8Array {
  const jsonBytes = new TextEncoder().encode(JSON.stringify(json));
  const paddedLength = Math.ceil(jsonBytes.length / 4) * 4;
  const jsonChunkData = new Uint8Array(paddedLength);
  jsonChunkData.set(jsonBytes);
  jsonChunkData.fill(0x20, jsonBytes.length);

  const totalLength = 12 + 8 + jsonChunkData.length;
  const glb = new Uint8Array(totalLength);
  const view = new DataView(glb.buffer);

  view.setUint32(0, 0x46546c67, true); // magic "glTF"
  view.setUint32(4, 2, true); // version
  view.setUint32(8, totalLength, true); // total length
  view.setUint32(12, jsonChunkData.length, true); // chunk length
  view.setUint32(16, 0x4e4f534a, true); // chunk type "JSON"
  glb.set(jsonChunkData, 20);
  return glb;
}

const EMPTY_SCENE_GLB = buildMinimalGlb({
  asset: { version: "2.0" },
  scene: 0,
  scenes: [{ nodes: [] }],
});

function emptySnapshot(resolvedResources: ReadonlyMap<string, Uint8Array> = new Map()): PreviewSourceSnapshot {
  return {
    primaryBytes: EMPTY_SCENE_GLB,
    primaryFileName: "scene.glb",
    resolvedResources,
  };
}

void test("loadSourceForPreview: a decoder-dependent extension declared REQUIRED is refused before any loader call -- scene stays empty", async () => {
  const engine = new NullEngine();
  const handle = createPreviewSceneFromEngine(engine);
  try {
    const inspectionResult = buildInspectionResult({
      extensionEntries: [
        { extensionName: "KHR_draco_mesh_compression", required: true, supportClass: "UNSUPPORTED_BLOCKING" },
      ],
    });
    const result = await loadSourceForPreview(handle, emptySnapshot(), inspectionResult);
    assert.deepEqual(result, {
      status: "REFUSED_BLOCKING_EXTENSION",
      blockingExtensions: [{ extensionName: "KHR_draco_mesh_compression", reason: "NO_DECODER" }],
    });
    assert.equal(handle.scene.meshes.length, 0);
  } finally {
    handle.dispose();
  }
});

void test("loadSourceForPreview: a decoder-dependent extension declared merely OPTIONAL (extensionsUsed, not extensionsRequired) is still refused -- there is no decoder to safely fall back without, regardless of required/optional", async () => {
  const engine = new NullEngine();
  const handle = createPreviewSceneFromEngine(engine);
  try {
    const inspectionResult = buildInspectionResult({
      extensionEntries: [
        { extensionName: "EXT_meshopt_compression", required: false, supportClass: "UNSUPPORTED_BLOCKING" },
      ],
    });
    const result = await loadSourceForPreview(handle, emptySnapshot(), inspectionResult);
    assert.deepEqual(result, {
      status: "REFUSED_BLOCKING_EXTENSION",
      blockingExtensions: [{ extensionName: "EXT_meshopt_compression", reason: "NO_DECODER" }],
    });
    assert.equal(handle.scene.meshes.length, 0);
  } finally {
    handle.dispose();
  }
});

void test("loadSourceForPreview: RSP-5 correction §4 -- an OPTIONAL extension intake's fail-safe default classified UNSUPPORTED_BLOCKING (not one of the three decoder-dependent names, not required) no longer refuses preview -- only decoder-dependent extensions or a REQUIRED-and-unsupported one do (real extension parsing/rendering is EMPTY_SCENE_GLB's own concern, not this gate's; this proves the ADMISSION-GATE decision alone, isolated from the loader)", async () => {
  const engine = new NullEngine();
  const handle = createPreviewSceneFromEngine(engine);
  try {
    const inspectionResult = buildInspectionResult({
      extensionEntries: [
        // A real, Babylon-relevant optional glTF extension this repo's
        // extension-gate.ts does not (yet) classify SUPPORTED -- before
        // this correction, ANY UNSUPPORTED_BLOCKING entry refused preview
        // outright, even one merely used (not required) that a real
        // installed loader can safely ignore or natively render per
        // glTF's own optional-extension semantics.
        { extensionName: "EXT_mesh_gpu_instancing", required: false, supportClass: "UNSUPPORTED_BLOCKING" },
      ],
    });
    const result = await loadSourceForPreview(handle, emptySnapshot(), inspectionResult);
    assert.equal(result.status, "LOADED");
    if (result.status !== "LOADED") throw new Error("unreachable");
    assert.equal(result.result.meshes.length, 0);
  } finally {
    handle.dispose();
  }
});

void test("loadSourceForPreview: a REQUIRED extension not classified SUPPORTED is still refused here, independently of preflight's own required-extension gate -- defense-in-depth re-check, matching this module's \"does not trust its caller\" stance", async () => {
  const engine = new NullEngine();
  const handle = createPreviewSceneFromEngine(engine);
  try {
    const inspectionResult = buildInspectionResult({
      extensionEntries: [
        { extensionName: "KHR_materials_ior", required: true, supportClass: "UNSUPPORTED_BLOCKING" },
      ],
    });
    const result = await loadSourceForPreview(handle, emptySnapshot(), inspectionResult);
    assert.deepEqual(result, {
      status: "REFUSED_BLOCKING_EXTENSION",
      blockingExtensions: [{ extensionName: "KHR_materials_ior", reason: "UNSUPPORTED_REQUIRED" }],
    });
    assert.equal(handle.scene.meshes.length, 0);
  } finally {
    handle.dispose();
  }
});

void test("loadSourceForPreview: a REQUIRED extension classified SUPPORTED does not block preview", async () => {
  const engine = new NullEngine();
  const handle = createPreviewSceneFromEngine(engine);
  try {
    const inspectionResult = buildInspectionResult({
      extensionEntries: [
        { extensionName: "KHR_lights_punctual", required: true, supportClass: "SUPPORTED" },
      ],
    });
    const result = await loadSourceForPreview(handle, emptySnapshot(), inspectionResult);
    assert.equal(result.status, "LOADED");
    if (result.status !== "LOADED") throw new Error("unreachable");
    assert.equal(result.result.meshes.length, 0);
  } finally {
    handle.dispose();
  }
});

void test("loadSourceForPreview: a triangle count over budget is refused before any loader call", async () => {
  const engine = new NullEngine();
  const handle = createPreviewSceneFromEngine(engine);
  try {
    const inspectionResult = buildInspectionResult({
      triangleCount: DEFAULT_PREVIEW_RESOURCE_BUDGET.maxTriangleCount + 1,
    });
    const result = await loadSourceForPreview(handle, emptySnapshot(), inspectionResult);
    assert.equal(result.status, "REFUSED_BUDGET_EXCEEDED");
    assert.equal(handle.scene.meshes.length, 0);
  } finally {
    handle.dispose();
  }
});

void test("loadSourceForPreview: UNKNOWN_OR_UNSAFE texture cost is refused (fail closed), never loaded as if safe", async () => {
  const engine = new NullEngine();
  const handle = createPreviewSceneFromEngine(engine);
  try {
    const inspectionResult = buildInspectionResult({ aggregateTexturePixelCountUnsafe: true });
    const result = await loadSourceForPreview(handle, emptySnapshot(), inspectionResult);
    assert.equal(result.status, "REFUSED_UNSAFE_RESOURCE_METADATA");
    assert.equal(handle.scene.meshes.length, 0);
  } finally {
    handle.dispose();
  }
});

void test("loadSourceForPreview: a malformed snapshot (empty primaryBytes) is refused before any loader call", async () => {
  const engine = new NullEngine();
  const handle = createPreviewSceneFromEngine(engine);
  try {
    const snapshot: PreviewSourceSnapshot = { ...emptySnapshot(), primaryBytes: new Uint8Array(0) };
    const result = await loadSourceForPreview(handle, snapshot, buildInspectionResult());
    assert.deepEqual(result, { status: "REFUSED_MALFORMED_SNAPSHOT" });
    assert.equal(handle.scene.meshes.length, 0);
  } finally {
    handle.dispose();
  }
});

void test("loadSourceForPreview: a safe, within-budget, self-contained GLB actually loads via the real glTF 2.0 loader", async () => {
  const engine = new NullEngine();
  const handle = createPreviewSceneFromEngine(engine);
  try {
    const result = await loadSourceForPreview(handle, emptySnapshot(), buildInspectionResult());
    assert.equal(result.status, "LOADED");
    if (result.status !== "LOADED") throw new Error("unreachable");
    assert.equal(result.result.meshes.length, 0);
  } finally {
    handle.dispose();
  }
});

const EMPTY_SCENE_GLTF_JSON_BYTES = new TextEncoder().encode(
  JSON.stringify({ asset: { version: "2.0" }, scene: 0, scenes: [{ nodes: [] }] }),
);

void test("loadSourceForPreview: a safe, within-budget .gltf (JSON text, not GLB) root actually loads via the real glTF 2.0 loader -- regression: the primary source used to be passed to ImportMeshAsync as a raw ArrayBufferView, which Babylon's sceneLoader unconditionally rejects for any plugin registration whose isBinary flag is false (the .gltf extension's own registration, since JSON text is not a binary payload) with \"Loading from ArrayBufferView can not be used with plugins that don't support binary loading.\" -- encoding it as a base64 data: URI instead (see importSourceFor's own doc comment) fixed this without requiring a global FileReader (which a File-wrapper alternative would have needed, and which this package's headless node --test environment does not provide)", async () => {
  const engine = new NullEngine();
  const handle = createPreviewSceneFromEngine(engine);
  try {
    const snapshot: PreviewSourceSnapshot = {
      primaryBytes: EMPTY_SCENE_GLTF_JSON_BYTES,
      primaryFileName: "scene.gltf",
      resolvedResources: new Map(),
    };
    const result = await loadSourceForPreview(handle, snapshot, buildInspectionResult());
    assert.equal(result.status, "LOADED");
    if (result.status !== "LOADED") throw new Error("unreachable");
    assert.equal(result.result.meshes.length, 0);
  } finally {
    handle.dispose();
  }
});

void test("loadSourceForPreview: resolvedResources are registered into FilesInputStore only for the duration of the call, then removed", async () => {
  const engine = new NullEngine();
  const handle = createPreviewSceneFromEngine(engine);
  try {
    const key = "sibling.bin";
    assert.equal(Object.prototype.hasOwnProperty.call(FilesInputStore.FilesToLoad, key), false);

    const snapshot = emptySnapshot(new Map([[key, new Uint8Array([1, 2, 3])]]));
    const result = await loadSourceForPreview(handle, snapshot, buildInspectionResult());

    assert.equal(result.status, "LOADED");
    assert.equal(
      Object.prototype.hasOwnProperty.call(FilesInputStore.FilesToLoad, key),
      false,
      "loadSourceForPreview must remove exactly the FilesInputStore entries it added, even on success",
    );
  } finally {
    handle.dispose();
  }
});

void test("loadSourceForPreview: FilesInputStore entries are removed even when the load itself fails", async () => {
  const engine = new NullEngine();
  const handle = createPreviewSceneFromEngine(engine);
  try {
    const key = "sibling.bin";
    const snapshot: PreviewSourceSnapshot = {
      primaryBytes: new TextEncoder().encode("not a real glb or gltf document"),
      primaryFileName: "broken.glb",
      resolvedResources: new Map([[key, new Uint8Array([1, 2, 3])]]),
    };
    const result = await loadSourceForPreview(handle, snapshot, buildInspectionResult());
    assert.equal(result.status, "LOAD_FAILED");
    assert.equal(Object.prototype.hasOwnProperty.call(FilesInputStore.FilesToLoad, key), false);
  } finally {
    handle.dispose();
  }
});

// ---------------------------------------------------------------------------
// loadSubsetPreview -- RSP-5 FINAL CORRECTION ("Tier 2" preview): the
// admission gate checked against a SUBSET's own resource-budget estimate,
// never the whole source's -- see preview-admission.ts's own doc comment
// on loadSubsetPreview for why these must never be conflated.
// ---------------------------------------------------------------------------

/** A minimal, real `InspectionResourceBudgetEstimate` fixture reporting only `triangleCount`, mirroring `buildInspectionResult`'s own internal budget construction above -- built directly via the real `createInspectionResourceBudgetEstimate` constructor, never a hand-typed literal. */
function buildSubsetBudgetEstimate(triangleCount: number) {
  return createInspectionResourceBudgetEstimate({
    bytes: {
      rootContainerBytes: unsafe(0),
      rootJsonBytes: unsafe(0),
      totalResolvedSourceBytes: unsafe(0),
      dataUriBytes: unsafe(0),
    },
    counts: {
      resolvedResourceCount: unsafe(0),
      nodeCount: measured(1),
      meshCount: measured(1),
      primitiveCount: unsafe(0),
      accessorCount: unsafe(0),
      materialCount: measured(0),
      textureCount: measured(0),
      imageCount: unsafe(0),
      animationCount: unsafe(0),
      animationChannelCount: unsafe(0),
      animationSamplerCount: unsafe(0),
      skinCount: unsafe(0),
      jointCount: unsafe(0),
      morphTargetCount: unsafe(0),
    },
    geometry: {
      vertexCount: measured(0),
      triangleCount: measured(triangleCount),
    },
    textureCost: { aggregateTexturePixelCount: measured(0) },
    workingSet: {
      estimatedInspectionWorkingSetBytes: unsafe(0),
      estimatedPreviewWorkingSetBytes: measured(0),
    },
  });
}

void test("loadSubsetPreview: checks the SUBSET's own resource budget, never the whole source's -- a subset that fits loads even though the whole-source InspectionResult's own resourceBudget is already over budget", async () => {
  const engine = new NullEngine();
  const handle = createPreviewSceneFromEngine(engine);
  try {
    // The whole source is already WAY over budget -- this is exactly the
    // scenario that makes Tier 2 necessary in the first place.
    const wholeSourceResult = buildInspectionResult({
      triangleCount: DEFAULT_PREVIEW_RESOURCE_BUDGET.maxTriangleCount * 10,
    });
    const subsetBudget = buildSubsetBudgetEstimate(1);
    const result = await loadSubsetPreview(handle, emptySnapshot(), wholeSourceResult.extensionUsage, subsetBudget);
    assert.equal(result.status, "LOADED", result.status === "LOADED" ? "" : JSON.stringify(result));
  } finally {
    handle.dispose();
  }
});

void test("loadSubsetPreview: a subset whose OWN budget exceeds the triangle limit is refused BUDGET_EXCEEDED, never silently loaded", async () => {
  const engine = new NullEngine();
  const handle = createPreviewSceneFromEngine(engine);
  try {
    const wholeSourceResult = buildInspectionResult({});
    const subsetBudget = buildSubsetBudgetEstimate(DEFAULT_PREVIEW_RESOURCE_BUDGET.maxTriangleCount + 1);
    const result = await loadSubsetPreview(handle, emptySnapshot(), wholeSourceResult.extensionUsage, subsetBudget);
    assert.equal(result.status, "REFUSED_BUDGET_EXCEEDED");
    assert.equal(handle.scene.meshes.length, 0);
  } finally {
    handle.dispose();
  }
});

void test("loadSubsetPreview: still independently re-checks blocking extensions from the (whole-source, superset) extensionUsage passed in", async () => {
  const engine = new NullEngine();
  const handle = createPreviewSceneFromEngine(engine);
  try {
    const wholeSourceResult = buildInspectionResult({
      extensionEntries: [{ extensionName: "KHR_draco_mesh_compression", required: true, supportClass: "UNSUPPORTED_BLOCKING" }],
    });
    const subsetBudget = buildSubsetBudgetEstimate(1);
    const result = await loadSubsetPreview(handle, emptySnapshot(), wholeSourceResult.extensionUsage, subsetBudget);
    assert.deepEqual(result, {
      status: "REFUSED_BLOCKING_EXTENSION",
      blockingExtensions: [{ extensionName: "KHR_draco_mesh_compression", reason: "NO_DECODER" }],
    });
  } finally {
    handle.dispose();
  }
});
