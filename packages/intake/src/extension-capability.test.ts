/**
 * CORR1-C: feature-granular extension capability policy. Proves the
 * corrected capability table (`extension-gate.ts`'s
 * `INSPECTION_SUPPORTED_EXTENSION_NAMES`) and `gltf-transform-worker.ts`'s
 * corresponding `registerExtensions([...])` call actually agree and
 * actually work end to end, using real `node:worker_threads` Worker runs
 * (never a mock) -- mirroring `gltf-transform-job.test.ts`'s own style.
 *
 * Covers the exact fixture/test list the CORR1 correction prompt's own
 * CORR1-C section requires:
 *  - at least one supported standard extension (KHR_lights_punctual,
 *    KHR_materials_unlit, KHR_materials_pbrSpecularGlossiness);
 *  - punctual lights, since the installed extension API supports them;
 *  - at least one inspection-safe material extension (KHR_materials_unlit);
 *  - unknown optional extension classification;
 *  - unknown required extension blocking;
 *  - Draco/Meshopt/Basis-KTX2 without decoder blocking (real extension
 *    names, not a placeholder name);
 *  - no partial-success claim for decoder-dependent required content.
 *
 * CORR1 correction (2026-09-18, extends the above): `KHR_texture_transform`
 * is now SUPPORTED and registered (see `extension-gate.ts` and
 * `gltf-transform-worker.ts`'s own doc comments for the promotion
 * rationale). The tests below replace the earlier
 * "investigated, stays UNSUPPORTED_BLOCKING" coverage with real,
 * deterministic, end-to-end proof (real `node:worker_threads` runs, never
 * a mock) that offset/rotation/scale/texCoord actually get read off a
 * `KHR_texture_transform`-decorated `TextureInfo` and projected into
 * `InspectionMaterialEntry.textureTransforms`, keyed by texture slot --
 * including a required-extension source now reaching `INSPECTED`, a
 * multi-slot source proving correct per-slot binding, and a
 * no-extension-present source proving an empty array is never fabricated.
 */

import assert from "node:assert/strict";
import { test } from "node:test";

import { ProcessingJobRunner } from "@retrostage-prep/processing-jobs";

import { KHRTextureTransform } from "@gltf-transform/extensions";

import { classifySourceExtensions, createGltfTransformOnlyTrustedWorkerEntrypoints, startGltfTransformJob } from "./index.ts";
import type { GeometryAnalysisBudgetWire, GltfTransformWorkerPayload } from "./gltf-transform-worker-protocol.ts";
import { INSPECTION_SUPPORTED_EXTENSION_NAMES } from "./extension-gate.ts";

const GENEROUS_TIMEOUT_MS = 20_000;
// RSP-6A CORR1-C: `geometryAnalysisBudget` is now a required wire field.
const GENEROUS_GEOMETRY_ANALYSIS_BUDGET: GeometryAnalysisBudgetWire = {
  maxTriangleCountForDeepTopologyAnalysis: 1_000_000,
  // CORR2 (blocker E): generous on both axes -- this constant exists so
  // tests unrelated to budget behavior never hit either limit.
  maxCumulativeTriangleCountForDeepTopologyAnalysisPerSource: 10_000_000,
};

function trianglePositionBuffer(): { readonly bytes: Uint8Array; readonly uri: string } {
  const floats = new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]);
  const bytes = new Uint8Array(floats.buffer, floats.byteOffset, floats.byteLength);
  return { bytes, uri: `data:application/octet-stream;base64,${Buffer.from(bytes).toString("base64")}` };
}

function buildOneMeshGltfJson(materialExtensions?: Record<string, unknown>): Record<string, unknown> {
  const { bytes, uri } = trianglePositionBuffer();
  const material: Record<string, unknown> = { name: "Mat" };
  if (materialExtensions) {
    material.extensions = materialExtensions;
  }
  return {
    asset: { version: "2.0" },
    ...(materialExtensions ? { extensionsUsed: Object.keys(materialExtensions) } : {}),
    scene: 0,
    scenes: [{ nodes: [0] }],
    nodes: [{ mesh: 0 }],
    meshes: [{ primitives: [{ attributes: { POSITION: 0 }, mode: 4, material: 0 }] }],
    materials: [material],
    accessors: [{ bufferView: 0, componentType: 5126, count: 3, type: "VEC3", min: [0, 0, 0], max: [1, 1, 0] }],
    bufferViews: [{ buffer: 0, byteOffset: 0, byteLength: bytes.byteLength }],
    buffers: [{ uri, byteLength: bytes.byteLength }],
  };
}

function buildPayload(gltfJson: Record<string, unknown>, sourceGraphHash = "sha256:extension-capability-test"): GltfTransformWorkerPayload {
  const { bytes, uri } = trianglePositionBuffer();
  return { format: "gltf", sourceGraphHash, gltfJson, resourceMap: { [uri]: bytes }, geometryAnalysisBudget: GENEROUS_GEOMETRY_ANALYSIS_BUDGET };
}

async function runJob(gltfJson: Record<string, unknown>) {
  const runner = new ProcessingJobRunner(createGltfTransformOnlyTrustedWorkerEntrypoints());
  const handle = startGltfTransformJob({ runner, payload: buildPayload(gltfJson), timeoutMs: GENEROUS_TIMEOUT_MS });
  return handle.outcome;
}

// ---------------------------------------------------------------------------
// classification (extension-gate.ts)
// ---------------------------------------------------------------------------

void test("classifySourceExtensions: KHR_lights_punctual, KHR_materials_unlit, and KHR_materials_pbrSpecularGlossiness are each SUPPORTED", () => {
  const usage = classifySourceExtensions({
    extensionsUsed: ["KHR_lights_punctual", "KHR_materials_unlit", "KHR_materials_pbrSpecularGlossiness"],
  });
  assert.equal(usage.length, 3);
  for (const entry of usage) {
    assert.equal(entry.supportClass, "SUPPORTED");
    assert.equal(entry.required, false);
  }
});

void test("classifySourceExtensions: an unknown optional (extensionsUsed-only) extension is classified UNSUPPORTED_BLOCKING, never defaulted to supported", () => {
  const usage = classifySourceExtensions({ extensionsUsed: ["RSP_TEST_UNKNOWN_OPTIONAL_EXTENSION"] });
  assert.equal(usage.length, 1);
  assert.equal(usage[0]?.supportClass, "UNSUPPORTED_BLOCKING");
  assert.equal(usage[0]?.required, false);
});

void test("classifySourceExtensions: KHR_texture_basisu (Basis/KTX2) is classified UNSUPPORTED_BLOCKING -- no decoder admitted", () => {
  const usage = classifySourceExtensions({ extensionsUsed: ["KHR_texture_basisu"], extensionsRequired: ["KHR_texture_basisu"] });
  assert.equal(usage[0]?.supportClass, "UNSUPPORTED_BLOCKING");
  assert.equal(usage[0]?.required, true);
});

void test("classifySourceExtensions: KHR_texture_transform is classified SUPPORTED (CORR1 promotion, 2026-09-18 -- see extension-gate.ts's own doc comment)", () => {
  const usage = classifySourceExtensions({ extensionsUsed: ["KHR_texture_transform"] });
  assert.equal(usage[0]?.supportClass, "SUPPORTED");
  assert.equal(usage[0]?.required, false);
});

void test("classifySourceExtensions: KHR_materials_specular is classified SUPPORTED, even when REQUIRED (RSP-5 task 15 correction, 2026-09-21 -- see extension-gate.ts's own doc comment). RSP-5 closure §5 narrow regression for the owner-reported 'no decoder' misattribution.", () => {
  const usage = classifySourceExtensions({
    extensionsUsed: ["KHR_materials_specular"],
    extensionsRequired: ["KHR_materials_specular"],
  });
  assert.equal(usage.length, 1);
  assert.equal(usage[0]?.supportClass, "SUPPORTED");
  assert.equal(usage[0]?.required, true);
});

// ---------------------------------------------------------------------------
// CORR1 blocker #1 (2026-09-18): KHR_texture_transform registration +
// bounded projection. Real functional evidence -- offset/rotation/scale/
// texCoord actually read off a KHR_texture_transform-decorated
// TextureInfo and projected into InspectionMaterialEntry.textureTransforms
// -- not merely proof that the extension class exists.
// ---------------------------------------------------------------------------

void test("KHRTextureTransform (installed @gltf-transform/extensions API): EXTENSION_NAME matches the exact string this package's capability table classifies -- guards against a silent name drift/typo between the two", () => {
  assert.equal(KHRTextureTransform.EXTENSION_NAME, "KHR_texture_transform");
});

/**
 * A single combined `buffers[0]` data: URI holding BOTH the triangle
 * position floats AND an arbitrary small "image" byte blob.
 * gltf-transform's structural read never decodes image pixels -- only
 * stores the byte range/mimeType (see `gltf-transform-worker-protocol.ts`'s
 * own doc comment) -- so the image content itself can be arbitrary bytes;
 * this avoids needing a separate external URI / `resourceMap` entry for
 * the image.
 */
function combinedPositionAndImageBuffer(): {
  readonly bytes: Uint8Array;
  readonly uri: string;
  readonly positionByteLength: number;
  readonly imageByteOffset: number;
  readonly imageByteLength: number;
} {
  const floats = new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]);
  const positionBytes = new Uint8Array(floats.buffer, floats.byteOffset, floats.byteLength);
  const imageBytes = new Uint8Array([0x01, 0x02, 0x03, 0x04, 0x05, 0x06, 0x07, 0x08]);
  const combined = new Uint8Array(positionBytes.byteLength + imageBytes.byteLength);
  combined.set(positionBytes, 0);
  combined.set(imageBytes, positionBytes.byteLength);
  return {
    bytes: combined,
    uri: `data:application/octet-stream;base64,${Buffer.from(combined).toString("base64")}`,
    positionByteLength: positionBytes.byteLength,
    imageByteOffset: positionBytes.byteLength,
    imageByteLength: imageBytes.byteLength,
  };
}

/**
 * Builds a one-material, one-textured-mesh glTF source whose material's
 * `baseColorTexture` slot always carries a real `TextureInfo` (so
 * `Material.getBaseColorTextureInfo()` is never null), and, when
 * `baseColorTransform`/`normalTransform` are supplied, decorates that
 * slot's (or the `normalTexture` slot's) `TextureInfo` with a real
 * `KHR_texture_transform` extension block carrying exactly the given
 * offset/rotation/scale/texCoord. This is the first fixture in this
 * codebase's test suite to construct a valid `textures`/`images`/
 * `bufferViews`-backed material through the worker.
 */
function buildTexturedMaterialGltfJson(
  options: {
    readonly baseColorTransform?: Record<string, unknown>;
    readonly normalTransform?: Record<string, unknown>;
    readonly requireExtension?: boolean;
  } = {},
): { readonly gltfJson: Record<string, unknown>; readonly payload: GltfTransformWorkerPayload } {
  const buf = combinedPositionAndImageBuffer();
  const baseColorTexture: Record<string, unknown> = { index: 0 };
  if (options.baseColorTransform) {
    baseColorTexture.extensions = { KHR_texture_transform: options.baseColorTransform };
  }
  const material: Record<string, unknown> = {
    name: "TexturedMat",
    pbrMetallicRoughness: { baseColorTexture },
  };
  if (options.normalTransform) {
    material.normalTexture = { index: 0, extensions: { KHR_texture_transform: options.normalTransform } };
  }
  const gltfJson: Record<string, unknown> = {
    asset: { version: "2.0" },
    extensionsUsed: ["KHR_texture_transform"],
    ...(options.requireExtension ? { extensionsRequired: ["KHR_texture_transform"] } : {}),
    scene: 0,
    scenes: [{ nodes: [0] }],
    nodes: [{ mesh: 0 }],
    meshes: [{ primitives: [{ attributes: { POSITION: 0 }, mode: 4, material: 0 }] }],
    materials: [material],
    textures: [{ source: 0 }],
    images: [{ bufferView: 1, mimeType: "image/png" }],
    accessors: [{ bufferView: 0, componentType: 5126, count: 3, type: "VEC3", min: [0, 0, 0], max: [1, 1, 0] }],
    bufferViews: [
      { buffer: 0, byteOffset: 0, byteLength: buf.positionByteLength },
      { buffer: 0, byteOffset: buf.imageByteOffset, byteLength: buf.imageByteLength },
    ],
    buffers: [{ uri: buf.uri, byteLength: buf.bytes.byteLength }],
  };
  const payload: GltfTransformWorkerPayload = {
    format: "gltf",
    sourceGraphHash: "sha256:extension-capability-texture-transform-test",
    gltfJson,
    resourceMap: { [buf.uri]: buf.bytes },
    geometryAnalysisBudget: GENEROUS_GEOMETRY_ANALYSIS_BUDGET,
  };
  return { gltfJson, payload };
}

async function runJobWithPayload(payload: GltfTransformWorkerPayload) {
  const runner = new ProcessingJobRunner(createGltfTransformOnlyTrustedWorkerEntrypoints());
  const handle = startGltfTransformJob({ runner, payload, timeoutMs: GENEROUS_TIMEOUT_MS });
  return handle.outcome;
}

void test("startGltfTransformJob: a source that REQUIRES KHR_texture_transform reaches INSPECTED, never BLOCKED_MISSING_REQUIRED_EXTENSION -- proves the CORR1 promotion actually took effect end to end (real worker run, never a mock), directly superseding the prior BLOCKED_MISSING_REQUIRED_EXTENSION expectation", async () => {
  const { payload } = buildTexturedMaterialGltfJson({
    baseColorTransform: { offset: [0, 0], rotation: 0, scale: [1, 1] },
    requireExtension: true,
  });
  const outcome = await runJobWithPayload(payload);
  assert.equal(outcome.state, "INSPECTED");
});

void test("startGltfTransformJob: a KHR_texture_transform block on baseColorTexture projects into materials[].textureTransforms with the exact declared offset/rotation/scale/texCoord -- real functional registration + projection, not only class-existence proof", async () => {
  const { payload } = buildTexturedMaterialGltfJson({
    baseColorTransform: { offset: [0.25, 0.5], rotation: 1.5707963267948966, scale: [2, 3], texCoord: 1 },
  });
  const outcome = await runJobWithPayload(payload);
  assert.equal(outcome.state, "INSPECTED");
  if (outcome.state !== "INSPECTED") {
    return;
  }
  const material = outcome.inspection.materials[0];
  assert.ok(material !== undefined);
  assert.equal(material.textureTransforms.length, 1);
  const entry = material.textureTransforms[0];
  assert.equal(entry?.slot, "baseColor");
  assert.deepEqual(entry?.transform.offset, [0.25, 0.5]);
  assert.equal(entry?.transform.rotation, 1.5707963267948966);
  assert.deepEqual(entry?.transform.scale, [2, 3]);
  assert.equal(entry?.transform.texCoord, 1);
});

void test("startGltfTransformJob: KHR_texture_transform on two different texture slots (baseColor, normal) each project their own distinct transform data, never cross-bound between slots", async () => {
  const { payload } = buildTexturedMaterialGltfJson({
    baseColorTransform: { offset: [0.1, 0.2], rotation: 0, scale: [1, 1] },
    normalTransform: { offset: [0.9, 0.8], rotation: 3.14, scale: [0.5, 0.25] },
  });
  const outcome = await runJobWithPayload(payload);
  assert.equal(outcome.state, "INSPECTED");
  if (outcome.state !== "INSPECTED") {
    return;
  }
  const material = outcome.inspection.materials[0];
  assert.ok(material !== undefined);
  assert.equal(material.textureTransforms.length, 2);
  const bySlot = new Map(material.textureTransforms.map((entry) => [entry.slot, entry]));
  const baseColor = bySlot.get("baseColor");
  const normal = bySlot.get("normal");
  assert.deepEqual(baseColor?.transform.offset, [0.1, 0.2]);
  assert.equal(baseColor?.transform.rotation, 0);
  assert.equal(baseColor?.transform.texCoord, undefined);
  assert.deepEqual(normal?.transform.offset, [0.9, 0.8]);
  assert.equal(normal?.transform.rotation, 3.14);
  assert.deepEqual(normal?.transform.scale, [0.5, 0.25]);
});

void test("startGltfTransformJob: a material with a real baseColor TextureInfo but no KHR_texture_transform extension on it projects an empty materials[].textureTransforms array -- never fabricated", async () => {
  const { payload } = buildTexturedMaterialGltfJson();
  const outcome = await runJobWithPayload(payload);
  assert.equal(outcome.state, "INSPECTED");
  if (outcome.state !== "INSPECTED") {
    return;
  }
  const material = outcome.inspection.materials[0];
  assert.ok(material !== undefined);
  assert.deepEqual(material.textureTransforms, []);
});

// ---------------------------------------------------------------------------
// registration/classification lockstep (real worker run)
// ---------------------------------------------------------------------------

void test("startGltfTransformJob: a source that REQUIRES KHR_lights_punctual reaches INSPECTED, never BLOCKED_MISSING_REQUIRED_EXTENSION -- proves the registered-extensions list and the SUPPORTED classification list actually agree", async () => {
  const gltfJson: Record<string, unknown> = {
    asset: { version: "2.0" },
    extensionsUsed: ["KHR_lights_punctual"],
    extensionsRequired: ["KHR_lights_punctual"],
    extensions: { KHR_lights_punctual: { lights: [{ type: "point" }] } },
    scene: 0,
    scenes: [{ nodes: [0] }],
    nodes: [{ extensions: { KHR_lights_punctual: { light: 0 } } }],
  };
  const outcome = await runJob(gltfJson);
  assert.equal(outcome.state, "INSPECTED");
});

// ---------------------------------------------------------------------------
// punctual lights (structural population)
// ---------------------------------------------------------------------------

void test("startGltfTransformJob: a source with one punctual point light referenced by one node produces a structurally correct lights[] entry", async () => {
  const gltfJson: Record<string, unknown> = {
    asset: { version: "2.0" },
    extensionsUsed: ["KHR_lights_punctual"],
    extensions: { KHR_lights_punctual: { lights: [{ type: "point", name: "MyLight", intensity: 2.5 }] } },
    scene: 0,
    scenes: [{ nodes: [0] }],
    nodes: [{ name: "LightNode", extensions: { KHR_lights_punctual: { light: 0 } } }],
  };
  const outcome = await runJob(gltfJson);
  assert.equal(outcome.state, "INSPECTED");
  if (outcome.state !== "INSPECTED") {
    return;
  }
  assert.equal(outcome.inspection.lights.length, 1);
  const light = outcome.inspection.lights[0];
  assert.equal(light?.type, "POINT");
  assert.equal(light?.name, "MyLight");
  assert.equal(light?.nodeIds.length, 1);
  assert.equal(light.lightId.locator, "0");
  assert.equal(outcome.inspection.preservationCoverage.lights, true);
  assert.equal(outcome.inspection.preservationCoverage.knownExtensions, true);
  assert.equal(outcome.inspection.preservationCoverage.unknownExtensions, false);
});

void test("startGltfTransformJob: two punctual lights (spot, directional) each bind to their own true declared lights[] index, never discovery order", async () => {
  const gltfJson: Record<string, unknown> = {
    asset: { version: "2.0" },
    extensionsUsed: ["KHR_lights_punctual"],
    extensions: {
      KHR_lights_punctual: {
        lights: [
          { type: "spot" },
          { type: "directional" },
        ],
      },
    },
    scene: 0,
    // Node declaration order deliberately references light 1 BEFORE light 0.
    scenes: [{ nodes: [0, 1] }],
    nodes: [
      { name: "SecondLightNode", extensions: { KHR_lights_punctual: { light: 1 } } },
      { name: "FirstLightNode", extensions: { KHR_lights_punctual: { light: 0 } } },
    ],
  };
  const outcome = await runJob(gltfJson);
  assert.equal(outcome.state, "INSPECTED");
  if (outcome.state !== "INSPECTED") {
    return;
  }
  assert.equal(outcome.inspection.lights.length, 2);
  assert.equal(outcome.inspection.lights[0]?.lightId.locator, "0");
  assert.equal(outcome.inspection.lights[0]?.type, "SPOT");
  assert.equal(outcome.inspection.lights[1]?.lightId.locator, "1");
  assert.equal(outcome.inspection.lights[1]?.type, "DIRECTIONAL");
});

// ---------------------------------------------------------------------------
// unlit materials (at least one inspection-safe material extension)
// ---------------------------------------------------------------------------

void test("startGltfTransformJob: a material declaring KHR_materials_unlit classifies as model UNLIT", async () => {
  const gltfJson = buildOneMeshGltfJson({ KHR_materials_unlit: {} });
  const outcome = await runJob(gltfJson);
  assert.equal(outcome.state, "INSPECTED");
  if (outcome.state !== "INSPECTED") {
    return;
  }
  assert.equal(outcome.inspection.materials[0]?.model, "UNLIT");
});

void test("startGltfTransformJob: a material declaring KHR_materials_pbrSpecularGlossiness classifies as model PBR_SPECULAR_GLOSSINESS", async () => {
  const gltfJson = buildOneMeshGltfJson({ KHR_materials_pbrSpecularGlossiness: { diffuseFactor: [1, 1, 1, 1] } });
  const outcome = await runJob(gltfJson);
  assert.equal(outcome.state, "INSPECTED");
  if (outcome.state !== "INSPECTED") {
    return;
  }
  assert.equal(outcome.inspection.materials[0]?.model, "PBR_SPECULAR_GLOSSINESS");
});

// ---------------------------------------------------------------------------
// RSP-5 task 15 correction / RSP-5 closure §5 narrow regression: real
// functional evidence for KHR_materials_specular -- the owner-reported
// "no decoder" misattribution (traced to a generic diagnostic being
// shown for a material extension this build actually understands) must
// never regress silently. Unlike KHR_materials_unlit/
// KHR_materials_pbrSpecularGlossiness, KHR_materials_specular is a
// dielectric-specular-reflectivity MODIFIER on the base PBR
// metallic-roughness model, never a distinct InspectionMaterialModel of
// its own -- so the model stays PBR_METALLIC_ROUGHNESS, and the real
// evidence (specularFactor/specularColorFactor/texture-presence flags)
// is asserted separately, off InspectionMaterialEntry.specular.
// ---------------------------------------------------------------------------

void test("startGltfTransformJob: a material declaring KHR_materials_specular still classifies as model PBR_METALLIC_ROUGHNESS (a modifier, never a distinct model) and its real specular evidence is captured, never fabricated", async () => {
  const gltfJson = buildOneMeshGltfJson({
    KHR_materials_specular: { specularFactor: 0.5, specularColorFactor: [0.8, 0.2, 0.4] },
  });
  const outcome = await runJob(gltfJson);
  assert.equal(outcome.state, "INSPECTED");
  if (outcome.state !== "INSPECTED") {
    return;
  }
  assert.equal(outcome.inspection.materials[0]?.model, "PBR_METALLIC_ROUGHNESS");
  const specular = outcome.inspection.materials[0]?.specular;
  assert.notEqual(specular, undefined);
  // Real values read off the declared JSON, not glTF-Transform's own
  // defaults (0.5/[0.8,0.2,0.4] are deliberately non-default so a
  // hard-coded-default bug would be caught here).
  assert.equal(specular?.specularFactor, 0.5);
  assert.deepEqual(specular?.specularColorFactor, [0.8, 0.2, 0.4]);
  assert.equal(specular?.hasSpecularTexture, false);
  assert.equal(specular?.hasSpecularColorTexture, false);
});

void test("startGltfTransformJob: a material declaring NO KHR_materials_specular extension has an undefined specular field -- never a fabricated default", async () => {
  const gltfJson = buildOneMeshGltfJson();
  const outcome = await runJob(gltfJson);
  assert.equal(outcome.state, "INSPECTED");
  if (outcome.state !== "INSPECTED") {
    return;
  }
  assert.equal(outcome.inspection.materials[0]?.model, "PBR_METALLIC_ROUGHNESS");
  assert.equal(outcome.inspection.materials[0]?.specular, undefined);
});

// ---------------------------------------------------------------------------
// decoder-dependent required extensions: blocking, never a partial-success claim
// ---------------------------------------------------------------------------

for (const decoderExtensionName of ["KHR_draco_mesh_compression", "EXT_meshopt_compression", "KHR_texture_basisu"]) {
  void test(`startGltfTransformJob: ${decoderExtensionName} declared required (no decoder admitted) fails visibly as BLOCKED_MISSING_REQUIRED_EXTENSION, never a partial-success INSPECTED claim`, async () => {
    const gltfJson = {
      asset: { version: "2.0" },
      extensionsUsed: [decoderExtensionName],
      extensionsRequired: [decoderExtensionName],
    };
    const outcome = await runJob(gltfJson);
    assert.equal(outcome.state, "BLOCKED_MISSING_REQUIRED_EXTENSION");
    if (outcome.state !== "BLOCKED_MISSING_REQUIRED_EXTENSION") {
      return;
    }
    assert.equal(outcome.extensionName, decoderExtensionName);
    assert.ok(outcome.diagnostics.some((d) => d.diagnostic.severity === "error"));
    // The BLOCKED_MISSING_REQUIRED_EXTENSION outcome variant carries no
    // `inspection` field at all (see GltfTransformJobOutcome's own type) --
    // there is structurally no meshes/materials/geometry data this outcome
    // could even claim, let alone falsely claim success with.
    assert.ok(!("inspection" in outcome));
  });
}

void test("startGltfTransformJob: an unknown required extension (not a recognized decoder name either) still fails visibly as BLOCKED_MISSING_REQUIRED_EXTENSION", async () => {
  const gltfJson = {
    asset: { version: "2.0" },
    extensionsUsed: ["RSP_TEST_UNKNOWN_REQUIRED_EXTENSION"],
    extensionsRequired: ["RSP_TEST_UNKNOWN_REQUIRED_EXTENSION"],
  };
  const outcome = await runJob(gltfJson);
  assert.equal(outcome.state, "BLOCKED_MISSING_REQUIRED_EXTENSION");
});

// ---------------------------------------------------------------------------
// RSP-6C dependency-scope regression (2026-09-24): admitting the plain
// `meshoptimizer` npm package (`meshoptimizer/simplifier` subpath only,
// as a direct dependency of `packages/geometry` -- see
// `meshoptimizer-simplifier.ts`'s own doc comment) must NOT be conflated
// with, and must NOT silently admit, the unrelated glTF extension
// `EXT_meshopt_compression` (compressed-mesh-data DECODING inside a
// source file). These are two entirely independent axes: one is a
// build-time library dependency this repository now links against for
// its OWN triangle-simplification algorithm; the other is a source-file
// content decoder this repository has never admitted, before or after
// RSP-6C, and still does not. This regression proves the two remain
// independent after RSP-6C's admission, not merely before it.
// ---------------------------------------------------------------------------

void test("RSP-6C dependency-scope regression: admitting meshoptimizer (packages/geometry's RSP-6C simplification dependency) does not add EXT_meshopt_compression, or any meshopt-named string, to the inspection-supported extension set", () => {
  assert.ok(
    !INSPECTION_SUPPORTED_EXTENSION_NAMES.has("EXT_meshopt_compression"),
    "EXT_meshopt_compression must remain unadmitted -- RSP-6C's meshoptimizer dependency is a simplification ALGORITHM, never a source-file decoder",
  );
  for (const name of INSPECTION_SUPPORTED_EXTENSION_NAMES) {
    assert.ok(
      !name.toLowerCase().includes("meshopt"),
      `no admitted extension name may reference meshopt in any form (found: ${name})`,
    );
  }
});

void test("RSP-6C dependency-scope regression: classifySourceExtensions still classifies EXT_meshopt_compression as UNSUPPORTED_BLOCKING (identical to its pre-RSP-6C classification -- see intake.test.ts's own unmodified assertion of the same fact)", () => {
  const usage = classifySourceExtensions({ extensionsUsed: ["EXT_meshopt_compression"], extensionsRequired: ["EXT_meshopt_compression"] });
  assert.equal(usage.length, 1);
  assert.equal(usage[0]?.extensionName, "EXT_meshopt_compression");
  assert.equal(usage[0]?.supportClass, "UNSUPPORTED_BLOCKING");
});

void test("RSP-6C dependency-scope regression: a source declaring EXT_meshopt_compression as REQUIRED still fails the real startGltfTransformJob worker path as BLOCKED_MISSING_REQUIRED_EXTENSION, exactly as it did before RSP-6C (see the parameterized decoder-blocking test above, run again here as an explicit RSP-6C-labeled anchor so this specific regression is never accidentally deleted alongside unrelated future test cleanup)", async () => {
  const gltfJson = {
    asset: { version: "2.0" },
    extensionsUsed: ["EXT_meshopt_compression"],
    extensionsRequired: ["EXT_meshopt_compression"],
  };
  const outcome = await runJob(gltfJson);
  assert.equal(outcome.state, "BLOCKED_MISSING_REQUIRED_EXTENSION");
  if (outcome.state !== "BLOCKED_MISSING_REQUIRED_EXTENSION") {
    return;
  }
  assert.equal(outcome.extensionName, "EXT_meshopt_compression");
});
