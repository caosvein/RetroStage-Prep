/**
 * RSP-6F-D test group UV1-UV5: real `@gltf-transform/core` fixture tests
 * for `tangent-necessity-adapter.ts`'s effective-UV representability rule
 * (`resolveEffectiveNormalTextureTexCoord`) and its necessity-evidence
 * assembly (`resolveTangentNecessityEvidence`). Every fixture below is a
 * real, minimal `Document`/`Material`/`TextureInfo`/`Transform` -- never a
 * hand-typed evidence object standing in for one -- because this
 * module's own job is reading REAL glTF-Transform object-model state; a
 * fake input would prove nothing about whether the real getters
 * (`getNormalTextureInfo`, `getTexCoord`, `getExtension`) are actually
 * being read correctly.
 */
import { test } from "node:test";
import assert from "node:assert/strict";

import { Document, type Material, type Primitive } from "@gltf-transform/core";
import { KHRTextureTransform, type Transform } from "@gltf-transform/extensions";

import { createLogicalOutputIdentity } from "@retrostage-prep/contracts";
import { createGeometryAttributeCandidate, GEOMETRY_ATTRIBUTE_PARAMETERS_VERSION, type GeometryAttributeCandidate } from "@retrostage-prep/geometry";

import { resolveAttributeCandidateTangentChangeFacts, resolveEffectiveNormalTextureTexCoord, resolveTangentNecessityEvidence } from "./tangent-necessity-adapter.ts";

function buildMaterialWithNormalTexture(doc: Document): Material {
  const texture = doc.createTexture("normalTex").setMimeType("image/png").setImage(new Uint8Array([0]));
  return doc.createMaterial("mat").setNormalTexture(texture);
}

function attachIdentityTransform(doc: Document, material: Material, overrides?: { readonly offset?: [number, number]; readonly scale?: [number, number]; readonly rotation?: number; readonly texCoord?: number | null }): Transform {
  const textureInfo = material.getNormalTextureInfo();
  if (textureInfo === null) {
    throw new Error("test fixture bug: material has no normal texture info");
  }
  const transformExtension = doc.createExtension(KHRTextureTransform);
  const transform = transformExtension.createTransform();
  transform.setOffset(overrides?.offset ?? [0, 0]);
  transform.setScale(overrides?.scale ?? [1, 1]);
  transform.setRotation(overrides?.rotation ?? 0);
  transform.setTexCoord(overrides?.texCoord === undefined ? null : overrides.texCoord);
  textureInfo.setExtension("KHR_texture_transform", transform);
  return transform;
}

void test("UV1: no material at all -> NO_NORMAL_TEXTURE (a primitive with no material is valid glTF, never treated as an error)", () => {
  const resolution = resolveEffectiveNormalTextureTexCoord(null);
  assert.equal(resolution.kind, "NO_NORMAL_TEXTURE");
});

void test("UV2: material with no normal texture -> NO_NORMAL_TEXTURE", () => {
  const doc = new Document();
  const material = doc.createMaterial("mat");
  const resolution = resolveEffectiveNormalTextureTexCoord(material);
  assert.equal(resolution.kind, "NO_NORMAL_TEXTURE");
});

void test("UV3: normal texture with no KHR_texture_transform at all -> RESOLVED at the base texCoord (default 0)", () => {
  const doc = new Document();
  const material = buildMaterialWithNormalTexture(doc);
  const resolution = resolveEffectiveNormalTextureTexCoord(material);
  assert.equal(resolution.kind, "RESOLVED");
  if (resolution.kind !== "RESOLVED") {
    return;
  }
  assert.equal(resolution.texCoordSet, 0);
});

void test("UV3b: normal texture with an explicit base texCoord (no transform) -> RESOLVED at that explicit set", () => {
  const doc = new Document();
  const material = buildMaterialWithNormalTexture(doc);
  material.getNormalTextureInfo()?.setTexCoord(1);
  const resolution = resolveEffectiveNormalTextureTexCoord(material);
  assert.equal(resolution.kind, "RESOLVED");
  if (resolution.kind !== "RESOLVED") {
    return;
  }
  assert.equal(resolution.texCoordSet, 1);
});

void test("UV4: KHR_texture_transform attached but IDENTITY (offset (0,0), scale (1,1), rotation 0, no texCoord override) -> RESOLVED at the base texCoord (a pure identity transform is representable)", () => {
  const doc = new Document();
  const material = buildMaterialWithNormalTexture(doc);
  material.getNormalTextureInfo()?.setTexCoord(0);
  attachIdentityTransform(doc, material);
  const resolution = resolveEffectiveNormalTextureTexCoord(material);
  assert.equal(resolution.kind, "RESOLVED");
  if (resolution.kind !== "RESOLVED") {
    return;
  }
  assert.equal(resolution.texCoordSet, 0);
});

void test("UV4b: KHR_texture_transform attached, identity offset/scale/rotation, WITH a pure texCoord-set override -> RESOLVED at the OVERRIDE set (the one representable non-identity case: a pure set override)", () => {
  const doc = new Document();
  const material = buildMaterialWithNormalTexture(doc);
  material.getNormalTextureInfo()?.setTexCoord(0);
  attachIdentityTransform(doc, material, { texCoord: 1 });
  const resolution = resolveEffectiveNormalTextureTexCoord(material);
  assert.equal(resolution.kind, "RESOLVED");
  if (resolution.kind !== "RESOLVED") {
    return;
  }
  assert.equal(resolution.texCoordSet, 1);
});

void test("UV5: KHR_texture_transform with a non-identity offset -> NOT_REPRESENTABLE (fails visibly, never UV-baked)", () => {
  const doc = new Document();
  const material = buildMaterialWithNormalTexture(doc);
  attachIdentityTransform(doc, material, { offset: [0.1, 0] });
  const resolution = resolveEffectiveNormalTextureTexCoord(material);
  assert.equal(resolution.kind, "NOT_REPRESENTABLE");
});

void test("UV5b: KHR_texture_transform with a non-identity (non-unit) scale -> NOT_REPRESENTABLE", () => {
  const doc = new Document();
  const material = buildMaterialWithNormalTexture(doc);
  attachIdentityTransform(doc, material, { scale: [2, 1] });
  const resolution = resolveEffectiveNormalTextureTexCoord(material);
  assert.equal(resolution.kind, "NOT_REPRESENTABLE");
});

void test("UV5c: KHR_texture_transform with a non-identity rotation -> NOT_REPRESENTABLE (a rotation changes the tangent basis direction/handedness itself, not merely which texel is sampled)", () => {
  const doc = new Document();
  const material = buildMaterialWithNormalTexture(doc);
  attachIdentityTransform(doc, material, { rotation: Math.PI / 4 });
  const resolution = resolveEffectiveNormalTextureTexCoord(material);
  assert.equal(resolution.kind, "NOT_REPRESENTABLE");
});

// --- resolveTangentNecessityEvidence: composes the above with real
// primitive attribute-presence reads. ---

function buildPrimitive(doc: Document, options: { readonly hasNormal?: boolean; readonly hasTangent?: boolean; readonly texCoordSets?: readonly number[]; readonly material?: Material | null }): Primitive {
  const buffer = doc.createBuffer();
  const positions = new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]);
  const indices = new Uint32Array([0, 1, 2]);
  const positionAccessor = doc.createAccessor("POSITION").setType("VEC3").setArray(positions).setBuffer(buffer);
  const indexAccessor = doc.createAccessor("indices").setType("SCALAR").setArray(indices).setBuffer(buffer);
  const primitive = doc.createPrimitive().setAttribute("POSITION", positionAccessor).setIndices(indexAccessor).setMode(4);
  if (options.hasNormal === true) {
    const normals = new Float32Array([0, 0, 1, 0, 0, 1, 0, 0, 1]);
    primitive.setAttribute("NORMAL", doc.createAccessor("NORMAL").setType("VEC3").setArray(normals).setBuffer(buffer));
  }
  if (options.hasTangent === true) {
    const tangents = new Float32Array([1, 0, 0, 1, 1, 0, 0, 1, 1, 0, 0, 1]);
    primitive.setAttribute("TANGENT", doc.createAccessor("TANGENT").setType("VEC4").setArray(tangents).setBuffer(buffer));
  }
  for (const set of options.texCoordSets ?? []) {
    const uvs = new Float32Array([0, 0, 1, 0, 1, 1]);
    primitive.setAttribute(`TEXCOORD_${String(set)}`, doc.createAccessor(`TEXCOORD_${String(set)}`).setType("VEC2").setArray(uvs).setBuffer(buffer));
  }
  if (options.material !== undefined && options.material !== null) {
    primitive.setMaterial(options.material);
  }
  return primitive;
}

void test("resolveTangentNecessityEvidence: no material -> materialUsesTangentSpaceDetail false, regardless of attribute presence", () => {
  const doc = new Document();
  const primitive = buildPrimitive(doc, { hasNormal: true, hasTangent: false, texCoordSets: [0] });
  const evidence = resolveTangentNecessityEvidence(primitive, { topologyChanged: false, positionsChanged: false });
  assert.equal(evidence.materialUsesTangentSpaceDetail, false);
  assert.equal(evidence.normalSemanticAvailable, true);
  assert.equal(evidence.existingTangentPresent, false);
});

void test("resolveTangentNecessityEvidence: material with normal texture at TEXCOORD_0, primitive has TEXCOORD_0 -> effectiveTexcoordSemanticAvailable true", () => {
  const doc = new Document();
  const material = buildMaterialWithNormalTexture(doc);
  const primitive = buildPrimitive(doc, { hasNormal: true, hasTangent: false, texCoordSets: [0], material });
  const evidence = resolveTangentNecessityEvidence(primitive, { topologyChanged: false, positionsChanged: false });
  assert.equal(evidence.materialUsesTangentSpaceDetail, true);
  assert.equal(evidence.effectiveTexcoordSemanticAvailable, true);
});

void test("resolveTangentNecessityEvidence: material's normal texture references TEXCOORD_1, but the primitive only carries TEXCOORD_0 -> effectiveTexcoordSemanticAvailable false (never falls back to TEXCOORD_0 silently)", () => {
  const doc = new Document();
  const material = buildMaterialWithNormalTexture(doc);
  material.getNormalTextureInfo()?.setTexCoord(1);
  const primitive = buildPrimitive(doc, { hasNormal: true, hasTangent: false, texCoordSets: [0], material });
  const evidence = resolveTangentNecessityEvidence(primitive, { topologyChanged: false, positionsChanged: false });
  assert.equal(evidence.materialUsesTangentSpaceDetail, true);
  assert.equal(evidence.effectiveTexcoordSemanticAvailable, false);
});

void test("resolveTangentNecessityEvidence: non-identity KHR_texture_transform on the normal texture -> effectiveTexcoordSemanticAvailable false even though a TEXCOORD_0 attribute IS present (the representability rule, not attribute presence, is what fails here)", () => {
  const doc = new Document();
  const material = buildMaterialWithNormalTexture(doc);
  attachIdentityTransform(doc, material, { rotation: 1.0 });
  const primitive = buildPrimitive(doc, { hasNormal: true, hasTangent: false, texCoordSets: [0], material });
  const evidence = resolveTangentNecessityEvidence(primitive, { topologyChanged: false, positionsChanged: false });
  assert.equal(evidence.materialUsesTangentSpaceDetail, true);
  assert.equal(evidence.effectiveTexcoordSemanticAvailable, false);
});

void test("resolveTangentNecessityEvidence: existingTangentPresent reflects a real TANGENT accessor; topologyChanged/positionsChanged pass through the caller-supplied change facts unmodified", () => {
  const doc = new Document();
  const material = buildMaterialWithNormalTexture(doc);
  const primitive = buildPrimitive(doc, { hasNormal: true, hasTangent: true, texCoordSets: [0], material });
  const evidence = resolveTangentNecessityEvidence(primitive, { topologyChanged: true, positionsChanged: false });
  assert.equal(evidence.existingTangentPresent, true);
  assert.equal(evidence.topologyChanged, true);
  assert.equal(evidence.positionsChanged, false);
});


// ---------------------------------------------------------------------------
// RSP-6G-B2 (TNA-B2): the two ADDITIVE staleness facts. A caller that never
// requested attribute quantization sees byte-identical evidence; a caller
// that did gets the facts derived from the candidate's REAL change metrics,
// never from the mere fact that quantization was requested.
// ---------------------------------------------------------------------------

const CHANGING_NORMALS = new Float32Array([0.3, 0.4, 0.866, 0.1, 0.2, 0.97, 0.6, 0.3, 0.74]);
const GRID_NORMALS = new Float32Array([0, 0, 1, 0, 0, 1, 0, 0, 1]);
const CHANGING_UV = new Float32Array([0.123, 0.456, 0.789, 0.321, 0.654, 0.987]);
const GRID_UV = new Float32Array([0, 0, 0.5, 0, 1, 1]);

function attributeCandidate(options: { readonly normal?: "CHANGED" | "UNCHANGED"; readonly sets?: readonly { readonly set: number; readonly changed: boolean }[] }): GeometryAttributeCandidate {
  const sets = options.sets ?? [];
  const outcome = createGeometryAttributeCandidate({
    identity: { sourceGraphHash: "sgh-tna", primitiveLocatorValue: "prim-0", meshLocatorValue: "mesh-0" },
    logicalOutputIdentity: createLogicalOutputIdentity("loi-tna"),
    vertexCount: 3,
    indices: new Uint32Array([0, 1, 2]),
    normals: options.normal === undefined ? undefined : options.normal === "CHANGED" ? CHANGING_NORMALS.slice() : GRID_NORMALS.slice(),
    texcoordSets: sets.map((entry) => ({ set: entry.set, values: entry.changed ? CHANGING_UV.slice() : GRID_UV.slice() })),
    parameters: {
      parametersVersion: GEOMETRY_ATTRIBUTE_PARAMETERS_VERSION,
      intent: "PRECISION_MEDIUM",
      normal: options.normal === undefined ? { kind: "NONE" } : { kind: "QUANTIZE", levels: 8 },
      texcoord: sets.length === 0 ? { kind: "NONE" } : { kind: "QUANTIZE", step: 0.25, sets: sets.map((entry) => entry.set) },
    },
    resourceBudget: { maxVertexCount: 100, maxIndexCount: 300, maxTexcoordSetCount: 8, maxScalarCount: 10_000, maxOutputBufferBytes: 100_000 },
  });
  assert.equal(outcome.kind, "GENERATED", JSON.stringify(outcome));
  if (outcome.kind !== "GENERATED") {
    throw new Error("unreachable");
  }
  return outcome.candidate;
}

void test("TNA-B2-1: WITHOUT the additive facts the resolved evidence carries NO normalsChanged/effectiveUvChanged key at all -- structurally byte-identical to the pre-RSP-6G-B evidence", () => {
  const doc = new Document();
  const primitive = buildPrimitive(doc, { hasNormal: true, hasTangent: true, texCoordSets: [0], material: buildMaterialWithNormalTexture(doc) });
  const evidence = resolveTangentNecessityEvidence(primitive, { topologyChanged: false, positionsChanged: false });
  assert.deepEqual(Object.keys(evidence).sort(), ["effectiveTexcoordSemanticAvailable", "existingTangentPresent", "materialUsesTangentSpaceDetail", "normalSemanticAvailable", "positionsChanged", "topologyChanged"]);
  assert.equal("normalsChanged" in evidence, false);
  assert.equal("effectiveUvChanged" in evidence, false);
});

void test("TNA-B2-2: supplied additive facts pass through unmodified (including an explicit false)", () => {
  const doc = new Document();
  const primitive = buildPrimitive(doc, { hasNormal: true, hasTangent: true, texCoordSets: [0], material: buildMaterialWithNormalTexture(doc) });
  const changed = resolveTangentNecessityEvidence(primitive, { topologyChanged: false, positionsChanged: false, normalsChanged: true, effectiveUvChanged: false });
  assert.equal(changed.normalsChanged, true);
  assert.equal(changed.effectiveUvChanged, false);
  const unchanged = resolveTangentNecessityEvidence(primitive, { topologyChanged: false, positionsChanged: false, normalsChanged: false, effectiveUvChanged: true });
  assert.equal(unchanged.normalsChanged, false);
  assert.equal(unchanged.effectiveUvChanged, true);
});

void test("TNA-B2-3: no candidate (attributes not requested, or not GENERATED) -> nothing changed", () => {
  const doc = new Document();
  const material = buildMaterialWithNormalTexture(doc);
  assert.deepEqual(resolveAttributeCandidateTangentChangeFacts(material, undefined), { normalsChanged: false, effectiveUvChanged: false });
  assert.deepEqual(resolveAttributeCandidateTangentChangeFacts(null, undefined), { normalsChanged: false, effectiveUvChanged: false });
});

void test("TNA-B2-4: normalsChanged follows the candidate's REAL changed-vertex count -- a normal already on the grid is UNCHANGED even though it was quantized", () => {
  const material = buildMaterialWithNormalTexture(new Document());
  assert.equal(resolveAttributeCandidateTangentChangeFacts(material, attributeCandidate({ normal: "CHANGED" })).normalsChanged, true);
  assert.equal(resolveAttributeCandidateTangentChangeFacts(material, attributeCandidate({ normal: "UNCHANGED" })).normalsChanged, false);
  assert.equal(resolveAttributeCandidateTangentChangeFacts(material, attributeCandidate({})).normalsChanged, false, "no NORMAL entry at all");
});

void test("TNA-B2-5: effectiveUvChanged is true ONLY for the effective normal-texture set -- an unrelated selected set changing never counts", () => {
  const doc = new Document();
  const material = buildMaterialWithNormalTexture(doc); // effective set 0
  assert.equal(resolveAttributeCandidateTangentChangeFacts(material, attributeCandidate({ sets: [{ set: 0, changed: true }] })).effectiveUvChanged, true);
  assert.equal(resolveAttributeCandidateTangentChangeFacts(material, attributeCandidate({ sets: [{ set: 0, changed: false }] })).effectiveUvChanged, false);
  assert.equal(resolveAttributeCandidateTangentChangeFacts(material, attributeCandidate({ sets: [{ set: 1, changed: true }] })).effectiveUvChanged, false, "unrelated TEXCOORD_1");
  assert.equal(resolveAttributeCandidateTangentChangeFacts(material, attributeCandidate({ sets: [{ set: 0, changed: false }, { set: 1, changed: true }] })).effectiveUvChanged, false);
  const onUv1 = buildMaterialWithNormalTexture(doc);
  onUv1.getNormalTextureInfo()?.setTexCoord(1);
  assert.equal(resolveAttributeCandidateTangentChangeFacts(onUv1, attributeCandidate({ sets: [{ set: 0, changed: true }, { set: 1, changed: true }] })).effectiveUvChanged, true);
  assert.equal(resolveAttributeCandidateTangentChangeFacts(onUv1, attributeCandidate({ sets: [{ set: 0, changed: true }] })).effectiveUvChanged, false);
});

void test("TNA-B2-6: a NON-representable UV transform cannot prove an unrelated set changed, so ANY changed selected set counts (fail closed); unchanged sets still do not", () => {
  const doc = new Document();
  const material = buildMaterialWithNormalTexture(doc);
  attachIdentityTransform(doc, material, { offset: [0.1, 0] });
  assert.equal(resolveAttributeCandidateTangentChangeFacts(material, attributeCandidate({ sets: [{ set: 1, changed: true }] })).effectiveUvChanged, true);
  assert.equal(resolveAttributeCandidateTangentChangeFacts(material, attributeCandidate({ sets: [{ set: 1, changed: false }] })).effectiveUvChanged, false);
});

void test("TNA-B2-7: with no normal texture the UV fact is irrelevant (false) while the NORMAL fact still reflects the candidate", () => {
  const facts = resolveAttributeCandidateTangentChangeFacts(null, attributeCandidate({ normal: "CHANGED", sets: [{ set: 0, changed: true }] }));
  assert.deepEqual(facts, { normalsChanged: true, effectiveUvChanged: false });
});
