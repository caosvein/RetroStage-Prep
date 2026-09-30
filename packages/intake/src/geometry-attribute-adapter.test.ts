/**
 * RSP-6G-B2 test group GAD: real `@gltf-transform/core` fixture tests for
 * `geometry-attribute-adapter.ts` -- input resolution (every fail-closed
 * domain / storage / availability / shape rule with its stable code) and
 * the safe NORMAL / TEXCOORD_n accessor clone/rebind (shared-accessor
 * isolation, sole-consumer disposal, defensive-copy ownership, and every
 * non-selected attribute staying the SAME accessor object with the SAME
 * values).
 *
 * The end-to-end proof through the real bounded worker lives in
 * `geometry-attribute-candidate.test.ts`; this suite proves the piece that
 * belongs at the adapter layer. Fixtures are synthetic and generic.
 */
import assert from "node:assert/strict";
import { test } from "node:test";

import { Document, type Primitive } from "@gltf-transform/core";

import { createLogicalOutputIdentity } from "@retrostage-prep/contracts";
import {
  createGeometryAttributeCandidate,
  GEOMETRY_ATTRIBUTE_PARAMETERS_VERSION,
  type GeometryAttributeCandidate,
  type GeometryAttributeResourceBudget,
  type NormalQuantizationPolicy,
  type TexcoordQuantizationPolicy,
} from "@retrostage-prep/geometry";

import { applyGeometryAttributeCandidateToPrimitive, resolveGeometryAttributeInputs } from "./geometry-attribute-adapter.ts";

const BUDGET: GeometryAttributeResourceBudget = { maxVertexCount: 10_000, maxIndexCount: 30_000, maxTexcoordSetCount: 8, maxScalarCount: 1_000_000, maxOutputBufferBytes: 8_000_000 };
const NONE_NORMAL: NormalQuantizationPolicy = { kind: "NONE" };
const NONE_TEXCOORD: TexcoordQuantizationPolicy = { kind: "NONE" };
const QUANTIZE_NORMAL: NormalQuantizationPolicy = { kind: "QUANTIZE", levels: 8 };
const quantizeTexcoord = (...sets: number[]): TexcoordQuantizationPolicy => ({ kind: "QUANTIZE", step: 0.25, sets });

// Three vertices, one triangle. Normals are deliberately off-grid so a levels=8 snap changes them; UVs are off a 0.25 grid.
const POSITIONS = new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]);
const NORMALS = new Float32Array([0.3, 0.4, 0.866, 0.1, 0.2, 0.97, 0.6, 0.3, 0.74]);
const UV0 = new Float32Array([0.123, 0.456, 0.789, 0.321, 0.654, 0.987]);
const UV1 = new Float32Array([0.111, 0.222, 0.333, 0.444, 0.555, 0.666]);
const TANGENTS = new Float32Array([1, 0, 0, 1, 1, 0, 0, 1, 1, 0, 0, 1]);
const COLORS = new Float32Array([1, 0, 0, 1, 0, 1, 0, 1, 0, 0, 1, 1]);
const CUSTOM = new Float32Array([5, 6, 7]);

interface PrimitiveFixture {
  readonly doc: Document;
  readonly primitive: Primitive;
}

interface FixtureOptions {
  readonly normals?: Float32Array<ArrayBuffer> | Int16Array<ArrayBuffer> | undefined;
  readonly normalNormalized?: boolean;
  readonly normalType?: "VEC3" | "VEC4";
  readonly uv0?: Float32Array<ArrayBuffer> | Uint16Array<ArrayBuffer> | undefined;
  readonly uv0Normalized?: boolean;
  readonly uv1?: Float32Array<ArrayBuffer> | undefined;
  readonly tangents?: boolean;
  readonly colors?: boolean;
  readonly custom?: boolean;
  readonly skin?: boolean;
  readonly morph?: boolean;
  readonly noPosition?: boolean;
}

function buildPrimitive(options: FixtureOptions = {}): PrimitiveFixture {
  const doc = new Document();
  const buffer = doc.createBuffer();
  const primitive = doc.createPrimitive().setMode(4);
  if (options.noPosition !== true) {
    primitive.setAttribute("POSITION", doc.createAccessor("POSITION").setType("VEC3").setArray(POSITIONS.slice()).setBuffer(buffer));
  }
  primitive.setIndices(doc.createAccessor("indices").setType("SCALAR").setArray(new Uint32Array([0, 1, 2])).setBuffer(buffer));
  const normals = "normals" in options ? options.normals : NORMALS.slice();
  if (normals !== undefined) {
    primitive.setAttribute(
      "NORMAL",
      doc.createAccessor("NORMAL").setType(options.normalType ?? "VEC3").setArray(normals).setNormalized(options.normalNormalized === true).setBuffer(buffer),
    );
  }
  const uv0 = "uv0" in options ? options.uv0 : UV0.slice();
  if (uv0 !== undefined) {
    primitive.setAttribute("TEXCOORD_0", doc.createAccessor("TEXCOORD_0").setType("VEC2").setArray(uv0).setNormalized(options.uv0Normalized === true).setBuffer(buffer));
  }
  if (options.uv1 !== undefined) {
    primitive.setAttribute("TEXCOORD_1", doc.createAccessor("TEXCOORD_1").setType("VEC2").setArray(options.uv1).setBuffer(buffer));
  }
  if (options.tangents === true) {
    primitive.setAttribute("TANGENT", doc.createAccessor("TANGENT").setType("VEC4").setArray(TANGENTS.slice()).setBuffer(buffer));
  }
  if (options.colors === true) {
    primitive.setAttribute("COLOR_0", doc.createAccessor("COLOR_0").setType("VEC4").setArray(COLORS.slice()).setBuffer(buffer));
  }
  if (options.custom === true) {
    primitive.setAttribute("_CUSTOM", doc.createAccessor("_CUSTOM").setType("SCALAR").setArray(CUSTOM.slice()).setBuffer(buffer));
  }
  if (options.skin === true) {
    primitive.setAttribute("JOINTS_0", doc.createAccessor("JOINTS_0").setType("VEC4").setArray(new Uint16Array(12)).setBuffer(buffer));
    primitive.setAttribute("WEIGHTS_0", doc.createAccessor("WEIGHTS_0").setType("VEC4").setArray(new Float32Array([1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0])).setBuffer(buffer));
  }
  if (options.morph === true) {
    const target = doc.createPrimitiveTarget().setAttribute("POSITION", doc.createAccessor("MORPH_POSITION").setType("VEC3").setArray(new Float32Array(9)).setBuffer(buffer));
    primitive.addTarget(target);
  }
  const mesh = doc.createMesh("mesh").addPrimitive(primitive);
  doc.createScene("scene").addChild(doc.createNode("node").setMesh(mesh));
  return { doc, primitive };
}

function makeCandidate(normal: NormalQuantizationPolicy, texcoord: TexcoordQuantizationPolicy, normals: Float32Array | undefined, texcoordSets: readonly { set: number; values: Float32Array }[]): GeometryAttributeCandidate {
  const outcome = createGeometryAttributeCandidate({
    identity: { sourceGraphHash: "sgh-gad", primitiveLocatorValue: "prim-0", meshLocatorValue: "mesh-0" },
    logicalOutputIdentity: createLogicalOutputIdentity("loi-gad"),
    vertexCount: 3,
    indices: new Uint32Array([0, 1, 2]),
    normals,
    texcoordSets,
    parameters: { parametersVersion: GEOMETRY_ATTRIBUTE_PARAMETERS_VERSION, intent: "PRECISION_MEDIUM", normal, texcoord },
    resourceBudget: BUDGET,
  });
  assert.equal(outcome.kind, "GENERATED", `fixture precondition: ${JSON.stringify(outcome)}`);
  if (outcome.kind !== "GENERATED") {
    throw new Error("unreachable");
  }
  return outcome.candidate;
}

function arrayOf(primitive: Primitive, semantic: string): number[] {
  const accessor = primitive.getAttribute(semantic);
  assert.ok(accessor !== null, `${semantic} must exist`);
  return Array.from(accessor.getArray() ?? []);
}

// ---------------------------------------------------------------------------
// Input resolution
// ---------------------------------------------------------------------------

void test("GAD1: READY resolves NORMAL and ONLY the selected TEXCOORD sets, in ascending set order -- an unselected set is never even read into the result", () => {
  const { primitive } = buildPrimitive({ uv1: UV1.slice() });
  const both = resolveGeometryAttributeInputs(primitive, QUANTIZE_NORMAL, quantizeTexcoord(0));
  assert.equal(both.kind, "READY");
  if (both.kind === "READY") {
    assert.equal(both.vertexCount, 3);
    assert.deepEqual(Array.from(both.normals ?? []), Array.from(NORMALS));
    assert.deepEqual(both.texcoordSets.map((entry) => entry.set), [0], "TEXCOORD_1 exists on the primitive but was not selected");
  }
  const bothSets = resolveGeometryAttributeInputs(primitive, NONE_NORMAL, quantizeTexcoord(0, 1));
  assert.equal(bothSets.kind, "READY");
  if (bothSets.kind === "READY") {
    assert.equal(bothSets.normals, undefined, "a NONE normal policy never resolves NORMAL");
    assert.deepEqual(bothSets.texcoordSets.map((entry) => entry.set), [0, 1]);
  }
});

void test("GAD2: NONE/NONE resolves READY with no normals and no texcoord sets (an explicit no-op request is not a failure)", () => {
  const { primitive } = buildPrimitive({ normals: undefined, uv0: undefined });
  const result = resolveGeometryAttributeInputs(primitive, NONE_NORMAL, NONE_TEXCOORD);
  assert.equal(result.kind, "READY");
  if (result.kind === "READY") {
    assert.equal(result.normals, undefined);
    assert.deepEqual(result.texcoordSets, []);
  }
});

void test("GAD3: a requested-but-absent NORMAL or TEXCOORD_n is ATTRIBUTE_UNAVAILABLE -- never silently skipped, never fabricated", () => {
  const noNormal = buildPrimitive({ normals: undefined }).primitive;
  const missingNormal = resolveGeometryAttributeInputs(noNormal, QUANTIZE_NORMAL, NONE_TEXCOORD);
  assert.equal(missingNormal.kind, "ATTRIBUTE_UNAVAILABLE");
  if (missingNormal.kind === "ATTRIBUTE_UNAVAILABLE") {
    assert.equal(missingNormal.semantic, "NORMAL");
  }
  const noUv = buildPrimitive({ uv0: undefined }).primitive;
  const missingUv = resolveGeometryAttributeInputs(noUv, NONE_NORMAL, quantizeTexcoord(0));
  assert.equal(missingUv.kind, "ATTRIBUTE_UNAVAILABLE");
  const missingSecondSet = resolveGeometryAttributeInputs(buildPrimitive().primitive, NONE_NORMAL, quantizeTexcoord(0, 1));
  assert.equal(missingSecondSet.kind, "ATTRIBUTE_UNAVAILABLE");
  if (missingSecondSet.kind === "ATTRIBUTE_UNAVAILABLE") {
    assert.equal(missingSecondSet.semantic, "TEXCOORD_1");
  }
});

void test("GAD4: normalized-integer (and any non-Float32) NORMAL/TEXCOORD storage is ATTRIBUTE_STORAGE_NOT_FLOAT32 -- it is never rewritten (this slice is value quantization, not a storage encoding)", () => {
  const int16Normal = buildPrimitive({ normals: new Int16Array([100, 200, 300, 100, 200, 300, 100, 200, 300]), normalNormalized: true }).primitive;
  const normalResult = resolveGeometryAttributeInputs(int16Normal, QUANTIZE_NORMAL, NONE_TEXCOORD);
  assert.equal(normalResult.kind, "ATTRIBUTE_STORAGE_NOT_FLOAT32");
  const uint16Uv = buildPrimitive({ uv0: new Uint16Array([1, 2, 3, 4, 5, 6]), uv0Normalized: true }).primitive;
  const uvResult = resolveGeometryAttributeInputs(uint16Uv, NONE_NORMAL, quantizeTexcoord(0));
  assert.equal(uvResult.kind, "ATTRIBUTE_STORAGE_NOT_FLOAT32");
  if (uvResult.kind === "ATTRIBUTE_STORAGE_NOT_FLOAT32") {
    assert.equal(uvResult.semantic, "TEXCOORD_0");
  }
  // Non-normalized integer storage is equally not Float32.
  const rawUv = buildPrimitive({ uv0: new Uint16Array([1, 2, 3, 4, 5, 6]), uv0Normalized: false }).primitive;
  assert.equal(resolveGeometryAttributeInputs(rawUv, NONE_NORMAL, quantizeTexcoord(0)).kind, "ATTRIBUTE_STORAGE_NOT_FLOAT32");
  // A storage problem in an UNREQUESTED attribute is irrelevant: it is never resolved.
  assert.equal(resolveGeometryAttributeInputs(int16Normal, NONE_NORMAL, quantizeTexcoord(0)).kind, "READY");
});

void test("GAD5: a wrong element type or a count that disagrees with the POSITION vertex domain is INVALID_REQUEST", () => {
  const vec4Normal = buildPrimitive({ normals: new Float32Array(12), normalType: "VEC4" }).primitive;
  assert.equal(resolveGeometryAttributeInputs(vec4Normal, QUANTIZE_NORMAL, NONE_TEXCOORD).kind, "INVALID_REQUEST");
  const shortNormal = buildPrimitive({ normals: new Float32Array([0, 0, 1, 0, 0, 1]) }).primitive;
  const shortResult = resolveGeometryAttributeInputs(shortNormal, QUANTIZE_NORMAL, NONE_TEXCOORD);
  assert.equal(shortResult.kind, "INVALID_REQUEST");
  if (shortResult.kind === "INVALID_REQUEST") {
    assert.match(shortResult.reason, /does not equal the POSITION vertex count/);
  }
  const shortUv = buildPrimitive({ uv0: new Float32Array([0.1, 0.2]) }).primitive;
  assert.equal(resolveGeometryAttributeInputs(shortUv, NONE_NORMAL, quantizeTexcoord(0)).kind, "INVALID_REQUEST");
});

void test("GAD6: a primitive with no POSITION has no vertex domain -> INVALID_REQUEST", () => {
  const { primitive } = buildPrimitive({ noPosition: true });
  assert.equal(resolveGeometryAttributeInputs(primitive, QUANTIZE_NORMAL, NONE_TEXCOORD).kind, "INVALID_REQUEST");
});

void test("GAD7: skinned (JOINTS/WEIGHTS) and morphed primitives fail closed with ATTRIBUTE_DOMAIN_NOT_ADMITTED, whatever the request -- defense in depth at the point of mutation", () => {
  const skinned = buildPrimitive({ skin: true }).primitive;
  const skinResult = resolveGeometryAttributeInputs(skinned, QUANTIZE_NORMAL, quantizeTexcoord(0));
  assert.equal(skinResult.kind, "ATTRIBUTE_DOMAIN_NOT_ADMITTED");
  if (skinResult.kind === "ATTRIBUTE_DOMAIN_NOT_ADMITTED") {
    assert.equal(skinResult.category, "SKIN_JOINTS_WEIGHTS");
  }
  const morphed = buildPrimitive({ morph: true }).primitive;
  const morphResult = resolveGeometryAttributeInputs(morphed, QUANTIZE_NORMAL, NONE_TEXCOORD);
  assert.equal(morphResult.kind, "ATTRIBUTE_DOMAIN_NOT_ADMITTED");
  if (morphResult.kind === "ATTRIBUTE_DOMAIN_NOT_ADMITTED") {
    assert.equal(morphResult.category, "MORPH_TARGET");
  }
  // NONE/NONE on a skinned primitive still fails closed: the boundary is about the primitive, not the request.
  assert.equal(resolveGeometryAttributeInputs(skinned, NONE_NORMAL, NONE_TEXCOORD).kind, "ATTRIBUTE_DOMAIN_NOT_ADMITTED");
});

void test("GAD8: resolution never mutates the source accessors -- every source array keeps its exact bytes and object identity", () => {
  const { primitive } = buildPrimitive({ uv1: UV1.slice() });
  const normalArray = primitive.getAttribute("NORMAL")?.getArray();
  const uvArray = primitive.getAttribute("TEXCOORD_0")?.getArray();
  const normalBefore = Array.from(normalArray ?? []);
  const uvBefore = Array.from(uvArray ?? []);
  const result = resolveGeometryAttributeInputs(primitive, QUANTIZE_NORMAL, quantizeTexcoord(0, 1));
  assert.equal(result.kind, "READY");
  assert.equal(primitive.getAttribute("NORMAL")?.getArray(), normalArray);
  assert.equal(primitive.getAttribute("TEXCOORD_0")?.getArray(), uvArray);
  assert.deepEqual(Array.from(normalArray ?? []), normalBefore);
  assert.deepEqual(Array.from(uvArray ?? []), uvBefore);
});

// ---------------------------------------------------------------------------
// Clone / rebind
// ---------------------------------------------------------------------------

void test("GAD9: applying a NORMAL+TEXCOORD candidate rebinds the primitive to NEW accessors holding the quantized values; the previous sole-consumer accessors are disposed", () => {
  const { doc, primitive } = buildPrimitive();
  const originalNormal = primitive.getAttribute("NORMAL");
  const originalUv = primitive.getAttribute("TEXCOORD_0");
  const candidate = makeCandidate(QUANTIZE_NORMAL, quantizeTexcoord(0), NORMALS.slice(), [{ set: 0, values: UV0.slice() }]);
  applyGeometryAttributeCandidateToPrimitive(primitive, candidate);
  assert.notEqual(primitive.getAttribute("NORMAL"), originalNormal);
  assert.notEqual(primitive.getAttribute("TEXCOORD_0"), originalUv);
  assert.deepEqual(arrayOf(primitive, "NORMAL"), Array.from(candidate.normal?.values ?? []));
  assert.deepEqual(arrayOf(primitive, "TEXCOORD_0"), Array.from(candidate.texcoordSets[0]?.values ?? []));
  assert.notDeepEqual(arrayOf(primitive, "NORMAL"), Array.from(NORMALS), "fixture precondition: the quantization actually changed the normals");
  assert.equal(originalNormal?.isDisposed(), true, "sole-consumer NORMAL is disposed after rebind");
  assert.equal(originalUv?.isDisposed(), true, "sole-consumer TEXCOORD_0 is disposed after rebind");
  assert.equal(doc.getRoot().listAccessors().filter((accessor) => accessor.getName() === "NORMAL").length, 1, "exactly one live NORMAL accessor remains");
  // Accessor shape metadata is preserved by the clone.
  assert.equal(primitive.getAttribute("NORMAL")?.getType(), "VEC3");
  assert.equal(primitive.getAttribute("NORMAL")?.getComponentType(), 5126);
  assert.equal(primitive.getAttribute("TEXCOORD_0")?.getType(), "VEC2");
});

void test("GAD10: a NORMAL accessor SHARED by two primitives is never mutated in place -- only the selected primitive is rebound; the sibling keeps the untouched original, which is NOT disposed", () => {
  const { doc, primitive: primitiveA } = buildPrimitive();
  const sharedNormal = primitiveA.getAttribute("NORMAL");
  assert.ok(sharedNormal !== null);
  const before = Array.from(sharedNormal.getArray() ?? []);
  const primitiveB = doc.createPrimitive().setMode(4);
  primitiveB.setAttribute("POSITION", primitiveA.getAttribute("POSITION"));
  primitiveB.setAttribute("NORMAL", sharedNormal);
  primitiveB.setIndices(primitiveA.getIndices());
  doc.getRoot().listMeshes()[0]?.addPrimitive(primitiveB);
  const candidate = makeCandidate(QUANTIZE_NORMAL, NONE_TEXCOORD, NORMALS.slice(), []);
  applyGeometryAttributeCandidateToPrimitive(primitiveA, candidate);
  assert.notEqual(primitiveA.getAttribute("NORMAL"), sharedNormal);
  assert.equal(primitiveB.getAttribute("NORMAL"), sharedNormal, "the sibling still references the ORIGINAL accessor object");
  assert.equal(sharedNormal.isDisposed(), false, "a still-consumed shared accessor must not be disposed");
  assert.ok(doc.getRoot().listAccessors().includes(sharedNormal));
  assert.deepEqual(Array.from(sharedNormal.getArray() ?? []), before, "the shared original's own array is completely unchanged");
  assert.deepEqual(arrayOf(primitiveA, "NORMAL"), Array.from(candidate.normal?.values ?? []));
});

void test("GAD11: a TEXCOORD_n accessor SHARED by two primitives is never mutated in place -- same clone/rebind isolation as NORMAL", () => {
  const { doc, primitive: primitiveA } = buildPrimitive({ uv1: UV1.slice() });
  const sharedUv1 = primitiveA.getAttribute("TEXCOORD_1");
  assert.ok(sharedUv1 !== null);
  const before = Array.from(sharedUv1.getArray() ?? []);
  const primitiveB = doc.createPrimitive().setMode(4);
  primitiveB.setAttribute("POSITION", primitiveA.getAttribute("POSITION"));
  primitiveB.setAttribute("TEXCOORD_1", sharedUv1);
  primitiveB.setIndices(primitiveA.getIndices());
  doc.getRoot().listMeshes()[0]?.addPrimitive(primitiveB);
  const candidate = makeCandidate(NONE_NORMAL, quantizeTexcoord(1), undefined, [{ set: 1, values: UV1.slice() }]);
  applyGeometryAttributeCandidateToPrimitive(primitiveA, candidate);
  assert.notEqual(primitiveA.getAttribute("TEXCOORD_1"), sharedUv1);
  assert.equal(primitiveB.getAttribute("TEXCOORD_1"), sharedUv1);
  assert.equal(sharedUv1.isDisposed(), false);
  assert.deepEqual(Array.from(sharedUv1.getArray() ?? []), before);
  assert.deepEqual(arrayOf(primitiveA, "TEXCOORD_1"), Array.from(candidate.texcoordSets[0]?.values ?? []));
});

void test("GAD12: every NON-selected attribute (POSITION, TANGENT, COLOR_0, a custom attribute, an UNSELECTED TEXCOORD_1) stays the SAME accessor object with byte-identical values; indices are untouched", () => {
  const { primitive } = buildPrimitive({ uv1: UV1.slice(), tangents: true, colors: true, custom: true });
  const untouched = ["POSITION", "TANGENT", "COLOR_0", "_CUSTOM", "TEXCOORD_1"];
  const accessorsBefore = new Map(untouched.map((semantic) => [semantic, primitive.getAttribute(semantic)] as const));
  const valuesBefore = new Map(untouched.map((semantic) => [semantic, arrayOf(primitive, semantic)] as const));
  const indicesBefore = primitive.getIndices();
  const indexValuesBefore = Array.from(indicesBefore?.getArray() ?? []);
  const candidate = makeCandidate(QUANTIZE_NORMAL, quantizeTexcoord(0), NORMALS.slice(), [{ set: 0, values: UV0.slice() }]);
  applyGeometryAttributeCandidateToPrimitive(primitive, candidate);
  for (const semantic of untouched) {
    assert.equal(primitive.getAttribute(semantic), accessorsBefore.get(semantic), `${semantic} must remain the very same accessor object`);
    assert.deepEqual(arrayOf(primitive, semantic), valuesBefore.get(semantic), `${semantic} values must be untouched`);
  }
  assert.equal(primitive.getIndices(), indicesBefore);
  assert.deepEqual(Array.from(primitive.getIndices()?.getArray() ?? []), indexValuesBefore);
});

void test("GAD13: the candidate's own owned buffers are defensively copied -- mutating the candidate after apply cannot change the document", () => {
  const { primitive } = buildPrimitive();
  const candidate = makeCandidate(QUANTIZE_NORMAL, quantizeTexcoord(0), NORMALS.slice(), [{ set: 0, values: UV0.slice() }]);
  applyGeometryAttributeCandidateToPrimitive(primitive, candidate);
  const normalAfterApply = arrayOf(primitive, "NORMAL");
  const uvAfterApply = arrayOf(primitive, "TEXCOORD_0");
  candidate.normal?.values.fill(9);
  candidate.texcoordSets[0]?.values.fill(9);
  assert.deepEqual(arrayOf(primitive, "NORMAL"), normalAfterApply);
  assert.deepEqual(arrayOf(primitive, "TEXCOORD_0"), uvAfterApply);
});

void test("GAD14: a NONE/NONE candidate applies as a strict no-op -- no accessor is cloned, rebound or disposed", () => {
  const { primitive } = buildPrimitive({ uv1: UV1.slice() });
  const semantics = primitive.listSemantics();
  const accessorsBefore = semantics.map((semantic) => primitive.getAttribute(semantic));
  const candidate = makeCandidate(NONE_NORMAL, NONE_TEXCOORD, undefined, []);
  applyGeometryAttributeCandidateToPrimitive(primitive, candidate);
  assert.deepEqual(primitive.listSemantics(), semantics);
  semantics.forEach((semantic, index) => {
    assert.equal(primitive.getAttribute(semantic), accessorsBefore[index]);
    assert.equal(accessorsBefore[index]?.isDisposed(), false);
  });
});

void test("GAD15: applying a candidate that quantized a semantic the primitive no longer carries is a loud programming error, never a silent skip", () => {
  const { primitive } = buildPrimitive({ normals: undefined });
  const candidate = makeCandidate(QUANTIZE_NORMAL, NONE_TEXCOORD, NORMALS.slice(), []);
  assert.throws(() => {
    applyGeometryAttributeCandidateToPrimitive(primitive, candidate);
  }, /has no NORMAL accessor/);
});
