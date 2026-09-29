/**
 * Test category: the deterministic glTF source builder, the source digest
 * (M6 before/after comparison basis), accessor sharing and the normalized
 * integer storage helpers (M8 basis).
 */
import assert from "node:assert/strict";
import { test } from "node:test";

import { sharedAccessorsSourceSpec, storageSourceSpec } from "./corpus.ts";
import { buildSource, cloneSource, dequantizeThroughStorage, gltfRootBytes, primitiveFromMesh, sourceDigest, GEOMETRY_BIN_URI } from "./gltf-source.ts";
import { computeMeshStats, uvSphereWelded } from "./mesh-generators.ts";
import { SourceFactsError, primitiveAttributeSemantics, primitiveBounds, primitiveHasAttributes, primitiveMode } from "./source-facts.ts";

const sphere = uvSphereWelded({ rings: 8, segments: 12 });

function sphereSource() {
  return buildSource({ meshes: [{ name: "sphere", primitives: [primitiveFromMesh(sphere)] }] });
}

void test("building the same spec twice gives byte-equal resources and an equal digest", () => {
  const a = sphereSource();
  const b = sphereSource();
  assert.equal(sourceDigest(a), sourceDigest(b));
  assert.deepEqual(a.gltfJson, b.gltfJson);
  assert.deepEqual(Object.keys(a.resourceMap), Object.keys(b.resourceMap));
  assert.ok(a.resourceMap[GEOMETRY_BIN_URI] instanceof Uint8Array);
});

void test("counts follow the mesh and the JSON is a canonical-byte root", () => {
  const source = sphereSource();
  const stats = computeMeshStats(sphere);
  assert.equal(source.counts.triangleCount, stats.triangleCount);
  assert.equal(source.counts.vertexCount, stats.vertexCount);
  assert.equal(source.counts.primitiveCount, 1);
  assert.equal(source.counts.binaryByteLength, source.resourceMap[GEOMETRY_BIN_URI]?.byteLength);
  assert.equal(new TextDecoder().decode(gltfRootBytes(source.gltfJson)).startsWith("{"), true);
});

void test("the digest changes when any resource byte or any JSON member changes IN PLACE (so M6 can detect mutation)", () => {
  const source = sphereSource();
  const before = sourceDigest(source);
  const bytes = source.resourceMap[GEOMETRY_BIN_URI];
  assert.ok(bytes !== undefined);
  bytes[0] = (bytes[0] ?? 0) ^ 0xff;
  assert.notEqual(sourceDigest(source), before);
  bytes[0] = (bytes[0] ?? 0) ^ 0xff;
  assert.equal(sourceDigest(source), before);
  (source.gltfJson.asset as { generator?: string }).generator = "mutated";
  assert.notEqual(sourceDigest(source), before);
});

void test("cloneSource is an independent deep copy with an equal digest", () => {
  const source = sphereSource();
  const copy = cloneSource(source);
  assert.equal(sourceDigest(copy), sourceDigest(source));
  const bytes = copy.resourceMap[GEOMETRY_BIN_URI];
  assert.ok(bytes !== undefined);
  bytes[1] = (bytes[1] ?? 0) ^ 0xff;
  assert.notEqual(sourceDigest(copy), sourceDigest(source));
  assert.notEqual(copy.gltfJson, source.gltfJson);
});

void test("the shared-accessor fixture reuses accessors; the duplicated twin holds identical data behind twice the accessors", () => {
  const shared = buildSource(sharedAccessorsSourceSpec(true));
  const duplicated = buildSource(sharedAccessorsSourceSpec(false));
  const accessorCount = (source: { readonly gltfJson: Record<string, unknown> }): number => (source.gltfJson.accessors as readonly unknown[]).length;
  assert.equal(accessorCount(duplicated), accessorCount(shared) * 2);
  assert.equal(shared.counts.triangleCount, duplicated.counts.triangleCount);
  const meshes = shared.gltfJson.meshes as readonly { primitives: readonly { attributes: Record<string, number>; indices: number }[] }[];
  assert.deepEqual(meshes[0]?.primitives[0]?.attributes, meshes[1]?.primitives[0]?.attributes);
  assert.equal(meshes[0]?.primitives[0]?.indices, meshes[1]?.primitives[0]?.indices);
});

void test("normalized-integer storage writes a normalized accessor of the declared component type", () => {
  const cases = [
    ["normal", { normal: "SNORM8" as const }, 5120],
    ["normal", { normal: "SNORM16" as const }, 5122],
    ["uv0", { uv0: "UNORM8" as const }, 5121],
    ["uv0", { uv0: "UNORM16" as const }, 5123],
  ] as const;
  for (const [what, options, componentType] of cases) {
    const source = buildSource(storageSourceSpec(options));
    const primitive = (source.gltfJson.meshes as readonly { primitives: readonly { attributes: Record<string, number> }[] }[])[0]?.primitives[0];
    const semantic = what === "normal" ? "NORMAL" : "TEXCOORD_0";
    const accessor = (source.gltfJson.accessors as readonly { componentType: number; normalized?: boolean }[])[primitive?.attributes[semantic] ?? -1];
    assert.equal(accessor?.componentType, componentType, `${what} ${JSON.stringify(options)}`);
    assert.equal(accessor?.normalized, true);
  }
});

void test("dequantizeThroughStorage follows the glTF 2.0 normalized-integer decode rules", () => {
  const values = new Float32Array([-1, -0.5, 0, 0.5, 1]);
  assert.deepEqual([...dequantizeThroughStorage(values, "FLOAT32")], [...values]);
  const snorm8 = dequantizeThroughStorage(values, "SNORM8");
  assert.equal(snorm8[0], -1);
  assert.equal(snorm8[4], 1);
  assert.ok(Math.abs((snorm8[1] ?? 9) - Math.round(-0.5 * 127) / 127) < 1e-7);
  const unorm8 = dequantizeThroughStorage(new Float32Array([-0.2, 0, 0.5, 1, 1.5]), "UNORM8");
  assert.equal(unorm8[0], 0, "values below 0 clamp");
  assert.equal(unorm8[4], 1, "values above 1 clamp");
  assert.ok(Math.abs((unorm8[2] ?? 9) - Math.round(0.5 * 255) / 255) < 1e-7);
  const unorm16 = dequantizeThroughStorage(new Float32Array([0.25]), "UNORM16");
  assert.ok(Math.abs((unorm16[0] ?? 9) - Math.round(0.25 * 65535) / 65535) < 1e-7);
  assert.equal(dequantizeThroughStorage(new Float32Array([-1]), "SNORM16")[0], -1);
});

void test("source facts read attributes, mode and bounds from the built JSON", () => {
  const source = buildSource({ meshes: [{ name: "sphere", primitives: [primitiveFromMesh(sphere)] }] });
  const target = { meshIndex: 0, primitiveIndex: 0 };
  assert.deepEqual(primitiveAttributeSemantics(source, target), ["NORMAL", "POSITION", "TEXCOORD_0"]);
  assert.equal(primitiveMode(source, target), 4);
  assert.equal(primitiveHasAttributes(source, target, ["NORMAL", "TEXCOORD_0"]), true);
  assert.equal(primitiveHasAttributes(source, target, ["TANGENT"]), false);
  const stats = computeMeshStats(sphere);
  assert.ok(Math.abs(primitiveBounds(source, target).diagonal - stats.boundsDiagonal) < 1e-5);
});

void test("source facts fail closed on a missing mesh or primitive", () => {
  const source = sphereSource();
  assert.throws(() => primitiveAttributeSemantics(source, { meshIndex: 3, primitiveIndex: 0 }), SourceFactsError);
  assert.throws(() => primitiveBounds(source, { meshIndex: 0, primitiveIndex: 5 }), SourceFactsError);
});
