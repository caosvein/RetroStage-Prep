/**
 * RSP-6F-D test group OWN1-OWN5: real `@gltf-transform/core` fixture
 * tests for `tangent-regeneration-adapter.ts`'s accessor-ownership
 * discipline -- mirrors CORR3 item 1/2's own already-reviewed
 * shared-accessor safety proof pattern
 * (`geometry-candidate-adapter.test.ts`), applied here to the TANGENT
 * attribute instead of the index accessor: a shared original accessor is
 * never mutated in place, an unrelated primitive that still references
 * the original is provably unaffected, the original is disposed only
 * when the rebind was its last real consumer, and (new to TANGENT,
 * unlike index/POSITION which always pre-exist) a brand-new accessor is
 * correctly created when no TANGENT attribute existed at all.
 */
import { test } from "node:test";
import assert from "node:assert/strict";

import { Document, type Primitive } from "@gltf-transform/core";
import { createLogicalOutputIdentity } from "@retrostage-prep/contracts";
import { TANGENT_REGENERATION_CONTRACT_VERSION, type GeometryAnalysisIdentity, type TangentRegenerationCandidate } from "@retrostage-prep/geometry";

import { applyTangentRegenerationCandidateToPrimitive } from "./tangent-regeneration-adapter.ts";

const GENERATOR_EVIDENCE = {
  implementationCapability: "TANGENT_REGENERATION" as const,
  implementationVersion: "meshoptimizer@1.2.0+rsp6fd-tangents-adapter-v1",
  determinismClass: "LOGICALLY_DETERMINISTIC" as const,
};

const FIXTURE_IDENTITY: GeometryAnalysisIdentity = {
  sourceGraphHash: "sha256:rsp6fd-adapter-test-source",
  primitiveLocatorValue: "prim:0",
  meshLocatorValue: "mesh:0",
};

function buildCandidate(tangents: Float32Array): TangentRegenerationCandidate {
  return {
    contractVersion: TANGENT_REGENERATION_CONTRACT_VERSION,
    identity: FIXTURE_IDENTITY,
    logicalOutputIdentity: createLogicalOutputIdentity("logical-output:rsp6fd-adapter-test-fixture"),
    vertexCount: tangents.length / 4,
    tangents,
    generator: GENERATOR_EVIDENCE,
  };
}

function buildSinglePrimitiveDoc(options: { readonly withExistingTangent?: boolean }): { readonly doc: Document; readonly primitive: Primitive; readonly buffer: ReturnType<Document["createBuffer"]> } {
  const doc = new Document();
  const buffer = doc.createBuffer();
  const positions = new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]);
  const indices = new Uint32Array([0, 1, 2]);
  const positionAccessor = doc.createAccessor("POSITION").setType("VEC3").setArray(positions).setBuffer(buffer);
  const indexAccessor = doc.createAccessor("indices").setType("SCALAR").setArray(indices).setBuffer(buffer);
  const primitive = doc.createPrimitive().setAttribute("POSITION", positionAccessor).setIndices(indexAccessor).setMode(4);
  if (options.withExistingTangent === true) {
    const existingTangents = new Float32Array([0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1]);
    primitive.setAttribute("TANGENT", doc.createAccessor("TANGENT").setType("VEC4").setArray(existingTangents).setBuffer(buffer));
  }
  const mesh = doc.createMesh("m");
  mesh.addPrimitive(primitive);
  const node = doc.createNode("n").setMesh(mesh);
  doc.createScene("s").addChild(node);
  return { doc, primitive, buffer };
}

void test("OWN1: no existing TANGENT accessor -> a brand-new VEC4 accessor is created and bound, carrying exactly the candidate's tangent values", () => {
  const { doc, primitive } = buildSinglePrimitiveDoc({ withExistingTangent: false });
  const newTangents = new Float32Array([1, 0, 0, 1, 1, 0, 0, 1, 1, 0, 0, 1]);
  applyTangentRegenerationCandidateToPrimitive(primitive, buildCandidate(newTangents));

  const boundAccessor = primitive.getAttribute("TANGENT");
  assert.ok(boundAccessor !== null);
  assert.deepEqual(Array.from(boundAccessor.getArray() ?? []), Array.from(newTangents));
  assert.ok(doc.getRoot().listAccessors().includes(boundAccessor), "the newly created accessor must be a real, live member of the Document");
});

void test("OWN2: new accessor reuses the SAME Buffer as the primitive's own POSITION accessor (keeps binary data consolidated rather than spawning an unnecessary new buffer)", () => {
  const { primitive, buffer } = buildSinglePrimitiveDoc({ withExistingTangent: false });
  applyTangentRegenerationCandidateToPrimitive(primitive, buildCandidate(new Float32Array([1, 0, 0, 1, 1, 0, 0, 1, 1, 0, 0, 1])));
  const boundAccessor = primitive.getAttribute("TANGENT");
  assert.equal(boundAccessor?.getBuffer(), buffer);
});

void test("OWN3: existing TANGENT accessor, SOLE consumer -> clone-and-rebind to a NEW object carrying the candidate's values, and the original is disposed (no longer a live Document member)", () => {
  const { doc, primitive } = buildSinglePrimitiveDoc({ withExistingTangent: true });
  const originalAccessor = primitive.getAttribute("TANGENT");
  assert.ok(originalAccessor !== null);

  const newTangents = new Float32Array([1, 0, 0, 1, 1, 0, 0, 1, 1, 0, 0, 1]);
  applyTangentRegenerationCandidateToPrimitive(primitive, buildCandidate(newTangents));

  const boundAccessor = primitive.getAttribute("TANGENT");
  assert.notEqual(boundAccessor, originalAccessor, "primitive must be rebound to a NEW, independent Accessor object, never the original mutated in place");
  assert.deepEqual(Array.from(boundAccessor?.getArray() ?? []), Array.from(newTangents));
  assert.ok(!doc.getRoot().listAccessors().includes(originalAccessor), "the original Accessor, now unreferenced, must have been disposed (its last real consumer was this rebind)");
});

void test("OWN4: existing TANGENT accessor SHARED by a second, unrelated primitive -> only the target primitive is rebound; the unrelated primitive's own TANGENT accessor/values are byte-for-byte untouched, and the shared original is NOT disposed", () => {
  const doc = new Document();
  const buffer = doc.createBuffer();
  const positionsA = new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]);
  const positionsB = new Float32Array([2, 2, 2, 3, 2, 2, 2, 3, 2]);
  const indices = new Uint32Array([0, 1, 2]);
  const originalTangents = new Float32Array([0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1]);
  const sharedTangentAccessor = doc.createAccessor("shared-tangent").setType("VEC4").setArray(originalTangents).setBuffer(buffer);

  const primitiveA = doc
    .createPrimitive()
    .setAttribute("POSITION", doc.createAccessor("POS_A").setType("VEC3").setArray(positionsA).setBuffer(buffer))
    .setIndices(doc.createAccessor("IDX_A").setType("SCALAR").setArray(indices).setBuffer(buffer))
    .setAttribute("TANGENT", sharedTangentAccessor)
    .setMode(4);
  const primitiveB = doc
    .createPrimitive()
    .setAttribute("POSITION", doc.createAccessor("POS_B").setType("VEC3").setArray(positionsB).setBuffer(buffer))
    .setIndices(doc.createAccessor("IDX_B").setType("SCALAR").setArray(indices.slice()).setBuffer(buffer))
    .setAttribute("TANGENT", sharedTangentAccessor)
    .setMode(4);
  const mesh = doc.createMesh("shared-tangent-mesh");
  mesh.addPrimitive(primitiveA);
  mesh.addPrimitive(primitiveB);
  const node = doc.createNode("shared-tangent-node").setMesh(mesh);
  doc.createScene("shared-tangent-scene").addChild(node);

  const newTangents = new Float32Array([1, 0, 0, 1, 1, 0, 0, 1, 1, 0, 0, 1]);
  applyTangentRegenerationCandidateToPrimitive(primitiveA, buildCandidate(newTangents));

  const primitiveAAccessor = primitiveA.getAttribute("TANGENT");
  const primitiveBAccessor = primitiveB.getAttribute("TANGENT");
  assert.notEqual(primitiveAAccessor, sharedTangentAccessor, "primitive A must be rebound to a new, independent accessor");
  assert.equal(primitiveBAccessor, sharedTangentAccessor, "primitive B must remain bound to the original, untouched shared accessor");
  assert.deepEqual(Array.from(primitiveBAccessor?.getArray() ?? []), Array.from(originalTangents), "primitive B's tangent VALUES must be byte-for-byte unaffected by primitive A's regeneration");
  assert.ok(doc.getRoot().listAccessors().includes(sharedTangentAccessor), "the shared original accessor must NOT be disposed -- primitive B is still a real consumer");
});

void test("OWN5: the bound accessor holds an independent defensive copy of the candidate's tangent values -- externally mutating the candidate's own source array afterward does not affect the bound accessor", () => {
  const { primitive } = buildSinglePrimitiveDoc({ withExistingTangent: false });
  const sourceTangents = new Float32Array([1, 0, 0, 1, 1, 0, 0, 1, 1, 0, 0, 1]);
  const candidate = buildCandidate(sourceTangents);
  applyTangentRegenerationCandidateToPrimitive(primitive, candidate);

  // Mutate the candidate's own owned buffer AFTER binding.
  sourceTangents[0] = 999;

  const boundAccessor = primitive.getAttribute("TANGENT");
  const boundValues = boundAccessor?.getArray();
  assert.notEqual(boundValues?.[0], 999, "the bound accessor's array must be an independent copy, never a live reference to the candidate's own owned buffer");
});
