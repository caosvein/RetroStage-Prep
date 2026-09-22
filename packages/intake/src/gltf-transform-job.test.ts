/**
 * RSP-5 prompt §6 step 5: real worker-thread tests for the glTF-Transform
 * structural-inspection job adapter. Like `validator-job.test.ts`, these
 * spawn genuine `node:worker_threads` Worker instances (via
 * gltf-transform-worker.ts) rather than faking background execution.
 */

import assert from "node:assert/strict";
import { test } from "node:test";

import { Document } from "@gltf-transform/core";
import { ProcessingJobRunner } from "@retrostage-prep/processing-jobs";

import { createGltfTransformOnlyTrustedWorkerEntrypoints, startGltfTransformJob } from "./index.ts";
import type { GltfTransformWorkerPayload } from "./gltf-transform-worker-protocol.ts";

/**
 * Recursively confirms `value` contains nothing but plain JSON-safe data --
 * no class instance (in particular no `@gltf-transform/core` `Document`,
 * `Node`, `Mesh`, `Material`, `Texture`, ... Property instance, and no
 * other third-party runtime object), no function, no `Map`/`Set`, and no
 * `undefined` property value hiding inside an object. Deliberately
 * independent of `JSON.stringify` round-tripping (which would silently
 * accept a class instance with only plain-data-shaped own properties) --
 * this walks every value and checks its actual prototype chain.
 */
function assertNoThirdPartyRuntimeObjects(value: unknown, path: string): void {
  if (value === null || typeof value !== "object") {
    return;
  }
  assert.ok(
    !(value instanceof Document),
    `${path} is a @gltf-transform/core Document instance -- must never cross the worker/public boundary`,
  );
  assert.ok(!(value instanceof Map), `${path} is a Map, not plain-data-serializable JSON`);
  assert.ok(!(value instanceof Set), `${path} is a Set, not plain-data-serializable JSON`);
  const proto: unknown = Object.getPrototypeOf(value);
  assert.ok(
    proto === Object.prototype || proto === Array.prototype || proto === null,
    `${path} has an unexpected prototype (${String((proto as { constructor?: { name?: string } } | null)?.constructor?.name)}) -- expected a plain object or array, never a third-party class instance`,
  );
  if (Array.isArray(value)) {
    value.forEach((entry, index) => {
      assertNoThirdPartyRuntimeObjects(entry, `${path}[${String(index)}]`);
    });
    return;
  }
  for (const [key, entry] of Object.entries(value as Record<string, unknown>)) {
    assert.notEqual(entry, undefined, `${path}.${key} is undefined -- not valid JSON-safe data`);
    assertNoThirdPartyRuntimeObjects(entry, `${path}.${key}`);
  }
}

const GENEROUS_TIMEOUT_MS = 20_000;

function buildMinimalTrianglePayload(sourceGraphHash = "sha256:test-source"): GltfTransformWorkerPayload {
  const bufferBytes = new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]);
  const bufferUint8 = new Uint8Array(bufferBytes.buffer, bufferBytes.byteOffset, bufferBytes.byteLength);
  const bufferUri = `data:application/octet-stream;base64,${Buffer.from(bufferUint8).toString("base64")}`;
  const gltfJson = {
    asset: { version: "2.0" },
    scene: 0,
    scenes: [{ nodes: [0] }],
    nodes: [{ mesh: 0, name: "TriNode" }],
    meshes: [{ name: "Tri", primitives: [{ attributes: { POSITION: 0 }, mode: 4 }] }],
    accessors: [{ bufferView: 0, componentType: 5126, count: 3, type: "VEC3", min: [0, 0, 0], max: [1, 1, 0] }],
    bufferViews: [{ buffer: 0, byteOffset: 0, byteLength: bufferUint8.byteLength }],
    buffers: [{ uri: bufferUri, byteLength: bufferUint8.byteLength }],
  };
  return {
    format: "gltf",
    sourceGraphHash,
    gltfJson,
    resourceMap: { [bufferUri]: bufferUint8 },
  };
}

void test("startGltfTransformJob: a minimal one-triangle glTF produces INSPECTED with a correctly-shaped scene graph and geometry counts", async () => {
  const runner = new ProcessingJobRunner(createGltfTransformOnlyTrustedWorkerEntrypoints());
  const handle = startGltfTransformJob({ runner, payload: buildMinimalTrianglePayload(), timeoutMs: GENEROUS_TIMEOUT_MS });
  const outcome = await handle.outcome;
  assert.equal(outcome.state, "INSPECTED");
  if (outcome.state === "INSPECTED") {
    assert.equal(outcome.inspection.sceneGraph.nodes.length, 1);
    assert.equal(outcome.inspection.sceneGraph.scenes.length, 1);
    assert.equal(outcome.inspection.meshes.length, 1);
    assert.equal(outcome.inspection.meshes[0]?.primitives.length, 1);
    assert.equal(outcome.inspection.geometry.vertexCount, 3);
    assert.equal(outcome.inspection.geometry.triangleCount, 1);
    assert.equal(outcome.inspection.preservationCoverage.lights, false);
    assert.equal(outcome.inspection.preservationCoverage.animations, false);
    // CORR1's textures/images population correction (2026-09-19): this
    // fixture declares no `textures`/`images`/`materials` arrays at all,
    // so both projected arrays and both counts are correctly empty/zero
    // -- and, since there is nothing declared to characterize, no
    // `GLTF_TRANSFORM:IMAGE_NOT_CHARACTERIZED` diagnostic fires either.
    // The old `GLTF_TRANSFORM:TEXTURES_IMAGES_NOT_INSPECTED` diagnostic
    // this test used to assert no longer exists at all -- see
    // gltf-transform-worker.ts's own doc comment.
    assert.deepEqual(outcome.inspection.textures, []);
    assert.deepEqual(outcome.inspection.images, []);
    assert.equal(outcome.inspection.counts.textureCount, 0);
    assert.equal(outcome.inspection.counts.imageCount, 0);
    assert.ok(!outcome.diagnostics.some((d) => d.diagnostic.code === "GLTF_TRANSFORM:IMAGE_NOT_CHARACTERIZED"));
  }
});

void test("startGltfTransformJob: CORR1-D -- the INSPECTED outcome carries no third-party runtime object (no Document/Property instance, plain JSON-safe data only)", async () => {
  const runner = new ProcessingJobRunner(createGltfTransformOnlyTrustedWorkerEntrypoints());
  const handle = startGltfTransformJob({ runner, payload: buildMinimalTrianglePayload(), timeoutMs: GENEROUS_TIMEOUT_MS });
  const outcome = await handle.outcome;
  assert.equal(outcome.state, "INSPECTED");
  if (outcome.state === "INSPECTED") {
    assertNoThirdPartyRuntimeObjects(outcome.inspection, "outcome.inspection");
    assertNoThirdPartyRuntimeObjects(outcome.diagnostics, "outcome.diagnostics");
    // A structured-clone round-trip (what actually crosses the real worker
    // thread boundary) must reproduce the exact same JSON-serializable
    // shape -- proof this is genuinely serializable, not merely
    // prototype-clean by coincidence.
    const cloned: unknown = JSON.parse(JSON.stringify(outcome.inspection));
    assert.deepEqual(cloned, outcome.inspection);
  }
});

void test("startGltfTransformJob: deterministic repeated inspection of the same source produces identical content IDs", async () => {
  const runner = new ProcessingJobRunner(createGltfTransformOnlyTrustedWorkerEntrypoints());
  const payload = buildMinimalTrianglePayload("sha256:deterministic-check");
  const first = await startGltfTransformJob({ runner, payload, timeoutMs: GENEROUS_TIMEOUT_MS }).outcome;
  const second = await startGltfTransformJob({ runner, payload, timeoutMs: GENEROUS_TIMEOUT_MS }).outcome;
  assert.equal(first.state, "INSPECTED");
  assert.equal(second.state, "INSPECTED");
  if (first.state === "INSPECTED" && second.state === "INSPECTED") {
    assert.equal(first.inspection.meshes[0]?.meshId.value, second.inspection.meshes[0]?.meshId.value);
    assert.equal(first.inspection.sceneGraph.nodes[0]?.nodeId.value, second.inspection.sceneGraph.nodes[0]?.nodeId.value);
  }
});

void test("startGltfTransformJob: a source requiring an unadmitted extension fails visibly as BLOCKED_MISSING_REQUIRED_EXTENSION, never a worker crash", async () => {
  const runner = new ProcessingJobRunner(createGltfTransformOnlyTrustedWorkerEntrypoints());
  const gltfJson = { asset: { version: "2.0" }, extensionsUsed: ["RSP_TEST_NONEXISTENT_EXTENSION"], extensionsRequired: ["RSP_TEST_NONEXISTENT_EXTENSION"] };
  const handle = startGltfTransformJob({
    runner,
    payload: { format: "gltf", sourceGraphHash: "sha256:ext-required", gltfJson, resourceMap: {} },
    timeoutMs: GENEROUS_TIMEOUT_MS,
  });
  const outcome = await handle.outcome;
  assert.equal(outcome.state, "BLOCKED_MISSING_REQUIRED_EXTENSION");
  if (outcome.state === "BLOCKED_MISSING_REQUIRED_EXTENSION") {
    assert.equal(outcome.extensionName, "RSP_TEST_NONEXISTENT_EXTENSION");
    assert.ok(outcome.diagnostics.some((d) => d.diagnostic.severity === "error"));
  }
});

void test("startGltfTransformJob: malformed GLB bytes resolve READ_FAILED with a diagnostic, never a thrown exception", async () => {
  const runner = new ProcessingJobRunner(createGltfTransformOnlyTrustedWorkerEntrypoints());
  const handle = startGltfTransformJob({
    runner,
    payload: {
      format: "glb",
      sourceGraphHash: "sha256:malformed",
      glbBytes: new TextEncoder().encode("not a real glb, definitely not"),
      gltfJson: { asset: { version: "2.0" } },
    },
    timeoutMs: GENEROUS_TIMEOUT_MS,
  });
  const outcome = await handle.outcome;
  assert.equal(outcome.state, "READ_FAILED");
  if (outcome.state === "READ_FAILED") {
    assert.ok(outcome.diagnostics.some((d) => d.diagnostic.severity === "error"));
  }
});

void test("startGltfTransformJob: an extremely short timeout produces TIMED_OUT, never a hang", async () => {
  const runner = new ProcessingJobRunner(createGltfTransformOnlyTrustedWorkerEntrypoints());
  const handle = startGltfTransformJob({ runner, payload: buildMinimalTrianglePayload(), timeoutMs: 1 });
  const outcome = await handle.outcome;
  assert.equal(outcome.state, "TIMED_OUT");
});

void test("startGltfTransformJob: cancelling immediately after start resolves CANCELLED", async () => {
  const runner = new ProcessingJobRunner(createGltfTransformOnlyTrustedWorkerEntrypoints());
  const handle = startGltfTransformJob({ runner, payload: buildMinimalTrianglePayload(), timeoutMs: GENEROUS_TIMEOUT_MS });
  handle.cancel();
  const outcome = await handle.outcome;
  assert.equal(outcome.state, "CANCELLED");
});

void test("startGltfTransformJob: CORR1-E -- extras on a MATERIAL (not only the document root or a node) are still reflected in preservationCoverage.extrasMetadata", async () => {
  const bufferBytes = new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]);
  const bufferUint8 = new Uint8Array(bufferBytes.buffer, bufferBytes.byteOffset, bufferBytes.byteLength);
  const bufferUri = `data:application/octet-stream;base64,${Buffer.from(bufferUint8).toString("base64")}`;
  const gltfJson = {
    asset: { version: "2.0" },
    scene: 0,
    scenes: [{ nodes: [0] }],
    nodes: [{ mesh: 0 }],
    // No extras on the root, and no extras on this node -- only the
    // MATERIAL below carries extras, exactly the gap this test guards.
    meshes: [{ primitives: [{ attributes: { POSITION: 0 }, mode: 4, material: 0 }] }],
    materials: [{ extras: { customField: "regression-evidence" } }],
    accessors: [{ bufferView: 0, componentType: 5126, count: 3, type: "VEC3", min: [0, 0, 0], max: [1, 1, 0] }],
    bufferViews: [{ buffer: 0, byteOffset: 0, byteLength: bufferUint8.byteLength }],
    buffers: [{ uri: bufferUri, byteLength: bufferUint8.byteLength }],
  };
  const runner = new ProcessingJobRunner(createGltfTransformOnlyTrustedWorkerEntrypoints());
  const handle = startGltfTransformJob({
    runner,
    payload: { format: "gltf", sourceGraphHash: "sha256:test-source", gltfJson, resourceMap: { [bufferUri]: bufferUint8 } },
    timeoutMs: GENEROUS_TIMEOUT_MS,
  });
  const outcome = await handle.outcome;
  assert.equal(outcome.state, "INSPECTED");
  if (outcome.state === "INSPECTED") {
    assert.equal(outcome.inspection.preservationCoverage.extrasMetadata, true);
  }
});

void test("startGltfTransformJob: CORR1-E -- a tiny root declaring a near-overflow accessor count (900,000,000) never allocates or trusts the declared count; the real, buffer-derived count is used instead, resolved quickly and without a crash/hang", async () => {
  // RSP-5 prompt §29 "Heavy/hostile-ish" test matrix: "tiny root declaring
  // about 30M+ triangles" / "integer overflow/near-overflow counts". The
  // underlying bufferView/buffer here is genuinely only 12 bytes (room for
  // exactly one VEC3 FLOAT vertex); the accessor's declared `count` is
  // 900,000,000 -- a hostile, wildly inconsistent declaration. This proves
  // @gltf-transform/core's own reader derives geometry from the REAL
  // buffer bytes, never from trusting the declared count, so this never
  // becomes an unbounded allocation or a hang.
  const bufferUint8 = new Uint8Array(12);
  const bufferUri = `data:application/octet-stream;base64,${Buffer.from(bufferUint8).toString("base64")}`;
  const gltfJson = {
    asset: { version: "2.0" },
    scene: 0,
    scenes: [{ nodes: [0] }],
    nodes: [{ mesh: 0 }],
    meshes: [{ primitives: [{ attributes: { POSITION: 0 }, mode: 4 }] }],
    accessors: [
      { bufferView: 0, componentType: 5126, count: 900_000_000, type: "VEC3", min: [0, 0, 0], max: [1, 1, 1] },
    ],
    bufferViews: [{ buffer: 0, byteOffset: 0, byteLength: 12 }],
    buffers: [{ uri: bufferUri, byteLength: 12 }],
  };
  const runner = new ProcessingJobRunner(createGltfTransformOnlyTrustedWorkerEntrypoints());
  const start = Date.now();
  const handle = startGltfTransformJob({
    runner,
    payload: { format: "gltf", sourceGraphHash: "sha256:overflow-probe", gltfJson, resourceMap: { [bufferUri]: bufferUint8 } },
    timeoutMs: GENEROUS_TIMEOUT_MS,
  });
  const outcome = await handle.outcome;
  const elapsedMs = Date.now() - start;
  assert.ok(elapsedMs < GENEROUS_TIMEOUT_MS, "must resolve well before the generous timeout, never hang");
  assert.equal(outcome.state, "INSPECTED");
  if (outcome.state === "INSPECTED") {
    const reportedCount = outcome.inspection.meshes[0]?.primitives[0]?.vertexCount.value;
    assert.ok(
      reportedCount !== undefined && reportedCount < 1000,
      `expected the real, buffer-derived vertex count (a handful, not near 900,000,000); got ${String(reportedCount)}`,
    );
  }
});

// --- CORR1's textures/images population correction (2026-09-19) ---
// RSP-5 prompt Part I §18-19: normalized material texture slots,
// texture/image identities, sharing, and texture-transform relationships.

void test("startGltfTransformJob: CORR1's textures/images population correction -- texture/image identity, sharing across two textures, sampler defaults vs. an explicit sampler, confidence-tagged mimeType/byteLength, and InspectionMaterialEntry.textureSlots are all correctly populated (RSP-5 prompt Part I §18-19)", async () => {
  const triangleBufferBytes = new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]);
  const triangleBufferUint8 = new Uint8Array(triangleBufferBytes.buffer, triangleBufferBytes.byteOffset, triangleBufferBytes.byteLength);
  // Arbitrary placeholder bytes -- this worker never decodes image pixel
  // data (RSP-5 prompt §21's "no unreviewed decoder"), so real image
  // bytes are not required to exercise mimeType/byteLength population.
  const image1Bytes = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4]);
  const combinedBuffer = new Uint8Array(triangleBufferUint8.byteLength + image1Bytes.byteLength);
  combinedBuffer.set(triangleBufferUint8, 0);
  combinedBuffer.set(image1Bytes, triangleBufferUint8.byteLength);
  const combinedBufferUri = `data:application/octet-stream;base64,${Buffer.from(combinedBuffer).toString("base64")}`;
  const image0Bytes = new Uint8Array([9, 9, 9]);
  const image0Uri = `data:image/png;base64,${Buffer.from(image0Bytes).toString("base64")}`;

  const gltfJson = {
    asset: { version: "2.0" },
    scene: 0,
    scenes: [{ nodes: [0] }],
    nodes: [{ mesh: 0 }],
    meshes: [{ primitives: [{ attributes: { POSITION: 0 }, mode: 4, material: 0 }] }],
    accessors: [{ bufferView: 0, componentType: 5126, count: 3, type: "VEC3", min: [0, 0, 0], max: [1, 1, 0] }],
    bufferViews: [
      { buffer: 0, byteOffset: 0, byteLength: triangleBufferUint8.byteLength },
      { buffer: 0, byteOffset: triangleBufferUint8.byteLength, byteLength: image1Bytes.byteLength },
    ],
    buffers: [{ uri: combinedBufferUri, byteLength: combinedBuffer.byteLength }],
    // image 0: a data: URI with NO declared `mimeType` field -> mimeType
    // must come from the data: URI's own embedded media type, at
    // HEADER_DERIVED confidence (never VALIDATED -- nothing independently
    // confirmed it).
    // image 1: bufferView-embedded WITH a declared `mimeType` -> both
    // mimeType and byteLength trusted at VALIDATED confidence.
    images: [{ uri: image0Uri }, { bufferView: 1, mimeType: "image/jpeg" }],
    samplers: [{ magFilter: 9729, minFilter: 9987, wrapS: 33071, wrapT: 33648 }],
    textures: [
      { source: 0, sampler: 0 }, // texture 0: explicit sampler
      { source: 0 }, // texture 1: SHARES image 0, declares no sampler at all
      { source: 1 }, // texture 2: image 1
    ],
    materials: [
      {
        pbrMetallicRoughness: { baseColorTexture: { index: 0, texCoord: 1 } },
        normalTexture: { index: 2 },
      },
    ],
  };

  const runner = new ProcessingJobRunner(createGltfTransformOnlyTrustedWorkerEntrypoints());
  const handle = startGltfTransformJob({
    runner,
    payload: { format: "gltf", sourceGraphHash: "sha256:tex-identity", gltfJson, resourceMap: { [combinedBufferUri]: combinedBuffer } },
    timeoutMs: GENEROUS_TIMEOUT_MS,
  });
  const outcome = await handle.outcome;
  assert.equal(outcome.state, "INSPECTED");
  if (outcome.state !== "INSPECTED") {
    return;
  }
  const { textures, images, materials, counts } = outcome.inspection;

  assert.equal(counts.textureCount, 3);
  assert.equal(counts.imageCount, 2);
  assert.equal(textures.length, 3);
  assert.equal(images.length, 2);

  const [texture0, texture1, texture2] = textures;
  assert.ok(texture0 && texture1 && texture2);

  // Identity + sharing: texture 0 and texture 1 both declare `source: 0`
  // and must resolve to the exact same imageId -- with zero dedup logic
  // of this worker's own needed, it falls out directly from reading the
  // same declared index twice. Texture 2 (source: 1) must resolve to a
  // DIFFERENT imageId, matching images[1], never images[0].
  assert.deepEqual(texture0.imageId, texture1.imageId);
  assert.notDeepEqual(texture0.imageId, texture2.imageId);
  assert.deepEqual(texture0.imageId, images[0]?.imageId);
  assert.deepEqual(texture2.imageId, images[1]?.imageId);

  // Sampler: texture 0's explicit sampler is read faithfully; texture 1
  // shares the same image but declares no sampler at all, so
  // magFilter/minFilter (no spec default) are correctly left undefined
  // while wrapS/wrapT correctly fall back to the spec's own REPEAT
  // default -- never the OTHER texture's sampler values, even though they
  // share an image.
  assert.equal(texture0.magFilter, "LINEAR");
  assert.equal(texture0.minFilter, "LINEAR_MIPMAP_LINEAR");
  assert.equal(texture0.wrapS, "CLAMP_TO_EDGE");
  assert.equal(texture0.wrapT, "MIRRORED_REPEAT");
  assert.equal(texture1.magFilter, undefined);
  assert.equal(texture1.minFilter, undefined);
  assert.equal(texture1.wrapS, "REPEAT");
  assert.equal(texture1.wrapT, "REPEAT");

  assert.equal(images[0]?.mimeType.value, "image/png");
  assert.equal(images[0]?.mimeType.confidence, "HEADER_DERIVED");
  assert.equal(images[0]?.byteLength.value, image0Bytes.byteLength);
  assert.equal(images[0]?.byteLength.confidence, "VALIDATED");
  assert.equal(images[1]?.mimeType.value, "image/jpeg");
  assert.equal(images[1]?.mimeType.confidence, "VALIDATED");
  assert.equal(images[1]?.byteLength.value, image1Bytes.byteLength);
  assert.equal(images[1]?.byteLength.confidence, "VALIDATED");

  // textureSlots: the material's baseColorTexture resolves to the true
  // declared textures[] index (0, with its declared texCoord 1);
  // normalTexture resolves to index 2 (texCoord defaults to 0, not
  // declared). Neither of the three slots the material never declares
  // (metallicRoughness/occlusion/emissive) is fabricated.
  const material = materials[0];
  assert.ok(material);
  assert.equal(material.textureSlots.length, 2);
  const baseColorSlot = material.textureSlots.find((s) => s.slot === "baseColor");
  const normalSlot = material.textureSlots.find((s) => s.slot === "normal");
  assert.ok(baseColorSlot && normalSlot);
  assert.deepEqual(baseColorSlot.textureId, texture0.textureId);
  assert.equal(baseColorSlot.texCoordSet, 1);
  assert.deepEqual(normalSlot.textureId, texture2.textureId);
  assert.equal(normalSlot.texCoordSet, 0);
});

void test("CORR2: a worker projection omitting a declared image cannot be accepted as INSPECTED", async () => {
  const bufferBytes = new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]);
  const bufferUint8 = new Uint8Array(bufferBytes.buffer, bufferBytes.byteOffset, bufferBytes.byteLength);
  const bufferUri = `data:application/octet-stream;base64,${Buffer.from(bufferUint8).toString("base64")}`;
  const gltfJson = {
    asset: { version: "2.0" },
    scene: 0,
    scenes: [{ nodes: [0] }],
    nodes: [{ mesh: 0 }],
    meshes: [{ primitives: [{ attributes: { POSITION: 0 }, mode: 4 }] }],
    accessors: [{ bufferView: 0, componentType: 5126, count: 3, type: "VEC3", min: [0, 0, 0], max: [1, 1, 0] }],
    bufferViews: [{ buffer: 0, byteOffset: 0, byteLength: bufferUint8.byteLength }],
    buffers: [{ uri: bufferUri, byteLength: bufferUint8.byteLength }],
    images: [{ uri: "external-not-in-resource-map.jpg" }],
  };
  const runner = new ProcessingJobRunner(createGltfTransformOnlyTrustedWorkerEntrypoints());
  const handle = startGltfTransformJob({
    runner,
    payload: { format: "gltf", sourceGraphHash: "sha256:image-not-characterized", gltfJson, resourceMap: { [bufferUri]: bufferUint8 } },
    timeoutMs: GENEROUS_TIMEOUT_MS,
  });
  const outcome = await handle.outcome;
  assert.equal(outcome.state, "MALFORMED_WORKER_RESULT");
});

void test("createIntakeTrustedWorkerEntrypoints: also registers the gltf-transform entrypoint as a local file: URL", async () => {
  const { createIntakeTrustedWorkerEntrypoints } = await import("./index.ts");
  const entrypoints = createIntakeTrustedWorkerEntrypoints();
  assert.ok(Object.hasOwn(entrypoints, "gltf-transform"));
  const href = (entrypoints as unknown as Record<string, string>)["gltf-transform"];
  assert.ok(href?.startsWith("file://"));
});
