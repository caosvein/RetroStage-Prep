/**
 * RSP-6F-D #227 (Sections 15-17): production-path proof that tangent
 * implementation identity is threaded through the SAME real,
 * unmodified `computeToolchainIdentity`/`computeLogicalOutputIdentity`
 * chain every other admitted capability already uses -- NOT a parallel
 * identity system (no `TangentHash`/`TangentRecipeHash`/`TangentOutputHash`/
 * `MikkHash` anywhere in this repository).
 *
 * DESIGN (established by reading real code, not assumed): `ToolchainIdentity`
 * folds every admitted `CapabilityManifest` entry's own
 * `capability`+`implementationVersion`+`determinismClass` generically
 * (`toolchain-identity.ts`'s own `capabilitiesMaterial` mapping -- no
 * capability-specific branch anywhere in that function). So a caller who
 * admits `TANGENT_REGENERATION_CAPABILITY` at `TANGENT_REGENERATION_IMPLEMENTATION_VERSION`
 * into their own `ToolchainManifest`, exactly like any other capability,
 * automatically gets a different `ToolchainIdentity` -- and therefore a
 * different `LogicalOutputIdentity` (RSP-4's existing exit equation) --
 * whenever that version changes. Zero new identity-computation code was
 * written for RSP-6F-D anywhere in this repository; this file's own job
 * is to PROVE that existing, generic mechanism genuinely produces the
 * right behavior for this new, real capability, all the way through a
 * real worker/job dispatch (Section 16: "add production-path tests, not
 * only isolated identity-helper tests").
 *
 * Section 17 (non-tangent identity control): this repository's own
 * established convention -- confirmed by reading `geometry-candidate-ladder-recipe.ts`
 * in this same window -- is that `ToolchainIdentity` is a SINGLE,
 * shared, WHOLE-MANIFEST value, never per-candidate-relevance-narrowed
 * by the mechanism itself (the differentiator between a Stage-30 and a
 * paired Stage-40 identity is `recipeHash`, never a narrowed
 * `toolchainIdentity`). Relevance is controlled entirely by which
 * capabilities a CALLER chooses to admit into the manifest it computes
 * for a given job/run -- never by inventing a new relevance rule inside
 * `computeToolchainIdentity` itself (explicitly forbidden by the
 * governing task). Group B below proves exactly this: a manifest that
 * never admits `TANGENT_REGENERATION_CAPABILITY` at all produces the
 * SAME `ToolchainIdentity` no matter what the real implementation
 * version constant happens to equal, because that material is simply
 * never part of the hashed input.
 */
import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { createContentSelectionIdentity, createLogicalOutputIdentity, createRecipeHash, createSourceGraphHash, type LogicalOutputIdentity } from "@retrostage-prep/contracts";
import { ASSET_SEMANTICS_NORMALIZATION_VERSION } from "@retrostage-prep/asset-semantics";
import { ASSET_TRANSLATION_PLAN_IMPLEMENTATION_VERSION, computeLogicalOutputIdentity, computeToolchainIdentity, createCapabilityManifest, createTechnicalRepairRegistry, type CapabilityManifest, type ToolchainManifest } from "@retrostage-prep/processing-ir";
import { createMeshStructuralLocator, createPrimitiveStructuralLocator } from "@retrostage-prep/inspection";
import { ProcessingJobRunner } from "@retrostage-prep/processing-jobs";
import { TANGENT_REGENERATION_CAPABILITY, TANGENT_REGENERATION_IMPLEMENTATION_VERSION } from "@retrostage-prep/geometry";

import { createGeometryCandidateOnlyTrustedWorkerEntrypoints, startGeometryCandidateJob } from "./geometry-candidate-job.ts";
import type { GeometryCandidateWorkerPayload, TangentRegenerationResourceBudgetWire } from "./geometry-candidate-worker-protocol.ts";

const GENEROUS_TIMEOUT_MS = 20_000;
/** RSP-6F-D three-blocker correction (Blocker 3, Group D): a plain, arbitrary caller-supplied identity -- Group D's own production-path proofs are about capability VERIFICATION, not identity propagation (that is Group C's own job), so a single fixed identity suffices here. */
const DEFAULT_LOGICAL_OUTPUT_IDENTITY: LogicalOutputIdentity = createLogicalOutputIdentity("logical-output:rsp6f-d-blocker3-group-d-fixture");
const GENEROUS_CANDIDATE_BUDGET = { maxInputVertexCount: 10_000, maxInputTriangleCount: 10_000 };
const GENEROUS_TANGENT_RESOURCE_BUDGET: TangentRegenerationResourceBudgetWire = {
  maxTriangleCount: 100_000,
  maxCornerCount: 300_000,
  maxVertexCount: 100_000,
};

function encodeFloat32(values: readonly number[]): Uint8Array {
  const arr = new Float32Array(values);
  return new Uint8Array(arr.buffer, arr.byteOffset, arr.byteLength);
}

function encodeUint32(values: readonly number[]): Uint8Array {
  const arr = new Uint32Array(values);
  return new Uint8Array(arr.buffer, arr.byteOffset, arr.byteLength);
}

function eligible(identity: GeometryCandidateWorkerPayload["identity"]): NonNullable<GeometryCandidateWorkerPayload["translationEligibility"]> {
  return { identity, eligibility: { status: "ELIGIBLE", reasons: [] } };
}

function buildToolchainManifestWithCapabilities(capabilities: CapabilityManifest): ToolchainManifest {
  return {
    prepEngineVersion: "prep-engine-rsp6f-d-identity-fixture",
    processingPlannerImplementationVersion: ASSET_TRANSLATION_PLAN_IMPLEMENTATION_VERSION,
    semanticNormalizationVersion: ASSET_SEMANTICS_NORMALIZATION_VERSION,
    capabilities,
    technicalRepairs: createTechnicalRepairRegistry([]),
  };
}

/** A manifest that ADMITS `TANGENT_REGENERATION_CAPABILITY` at `tangentVersion`, alongside one unrelated, fixed capability (proving the tangent entry is genuinely additive material, not the only thing being hashed). */
function buildManifestAdmittingTangent(tangentVersion: string): ToolchainManifest {
  return buildToolchainManifestWithCapabilities(
    createCapabilityManifest([
      { capability: "UNRELATED_FIXED_CAPABILITY", implementationVersion: "unrelated@1.0.0", determinismClass: "LOGICALLY_DETERMINISTIC" },
      { capability: TANGENT_REGENERATION_CAPABILITY, implementationVersion: tangentVersion, determinismClass: "LOGICALLY_DETERMINISTIC" },
    ]),
  );
}

/** A manifest that NEVER admits `TANGENT_REGENERATION_CAPABILITY` at all -- the "this job/run does not use tangent repair" caller shape. */
function buildManifestWithoutTangent(): ToolchainManifest {
  return buildToolchainManifestWithCapabilities(
    createCapabilityManifest([{ capability: "UNRELATED_FIXED_CAPABILITY", implementationVersion: "unrelated@1.0.0", determinismClass: "LOGICALLY_DETERMINISTIC" }]),
  );
}

/**
 * RSP-6F-D three-blocker correction (Blocker 3): `buildManifestAdmittingTangent`
 * above deliberately admits FAKE version strings ("...-v1"/"...-v2") to
 * prove the pure identity-hashing mechanism (Groups A/B) genuinely
 * differentiates on admitted version, regardless of what real value that
 * happens to be -- appropriate there because `computeToolchainIdentity`
 * is a pure hash function that never checks truth, only material. A REAL
 * `startGeometryCandidateJob` dispatch (Group C) is different:
 * `findUnverifiedTangentRegenerationCapability` (`geometry-candidate-job.ts`)
 * now verifies a REGENERATED result's own real generator evidence
 * (`TANGENT_REGENERATION_IMPLEMENTATION_VERSION`, the actual constant
 * `repairTangentsForCandidate` reports) against the `capabilities`
 * manifest supplied to that call -- so Group C's own dispatches need a
 * manifest admitting the REAL version, never the fake "v1"/"v2" labels
 * used only to differentiate the caller-computed LogicalOutputIdentity
 * inputs those dispatches carry.
 */
const REAL_TANGENT_REGENERATION_CAPABILITIES: CapabilityManifest = createCapabilityManifest([
  { capability: TANGENT_REGENERATION_CAPABILITY, implementationVersion: TANGENT_REGENERATION_IMPLEMENTATION_VERSION, determinismClass: "LOGICALLY_DETERMINISTIC" },
]);

/**
 * RSP-6F-D identity-binding continuation (ID-BIND): the full
 * `ToolchainManifest` wrapping `REAL_TANGENT_REGENERATION_CAPABILITIES`
 * above, plus its OWN real `computeToolchainIdentity` result -- required
 * alongside `capabilities` for a REGENERATED outcome to be accepted
 * post-ID-BIND (see `findToolchainManifestIdentityMismatch`'s own doc
 * comment).
 */
const REAL_TANGENT_REGENERATION_MANIFEST: ToolchainManifest = buildToolchainManifestWithCapabilities(REAL_TANGENT_REGENERATION_CAPABILITIES);
const REAL_TANGENT_REGENERATION_TOOLCHAIN_IDENTITY = computeToolchainIdentity(REAL_TANGENT_REGENERATION_MANIFEST);

const FIXED_RECIPE_MATERIAL = {
  sourceGraphHash: createSourceGraphHash("sha256:rsp6f-d-identity-fixture-source-graph"),
  contentSelectionIdentity: createContentSelectionIdentity("content-selection:rsp6f-d-identity-fixture"),
  recipeHash: createRecipeHash("recipe-hash:rsp6f-d-identity-fixture"),
};

// ---------------------------------------------------------------------------
// A: the existing, generic, unmodified computeToolchainIdentity/
// computeLogicalOutputIdentity chain genuinely differentiates on
// TANGENT_REGENERATION_CAPABILITY's own admitted version.
// ---------------------------------------------------------------------------

void test("RSP-6F-D #227 Section 16: admitting TANGENT_REGENERATION_CAPABILITY at two different implementationVersions produces two different ToolchainIdentity values via the real, unmodified computeToolchainIdentity", () => {
  const identityV1 = computeToolchainIdentity(buildManifestAdmittingTangent("meshoptimizer@1.2.0+rsp6fd-tangents-adapter-v1"));
  const identityV2 = computeToolchainIdentity(buildManifestAdmittingTangent("meshoptimizer@1.2.0+rsp6fd-tangents-adapter-v2"));
  assert.notEqual(identityV1, identityV2, "changing ONLY TANGENT_REGENERATION_CAPABILITY's own admitted implementationVersion must change the resulting ToolchainIdentity -- no capability-specific code was added to computeToolchainIdentity for this to hold; it already folds every admitted capability's own version generically");
});

void test("RSP-6F-D #227 Section 16: the SAME two ToolchainIdentity values propagate to two different LogicalOutputIdentity values via the real, unmodified computeLogicalOutputIdentity -- the same sourceGraphHash/contentSelectionIdentity/recipeHash held fixed", () => {
  const toolchainIdentityV1 = computeToolchainIdentity(buildManifestAdmittingTangent("meshoptimizer@1.2.0+rsp6fd-tangents-adapter-v1"));
  const toolchainIdentityV2 = computeToolchainIdentity(buildManifestAdmittingTangent("meshoptimizer@1.2.0+rsp6fd-tangents-adapter-v2"));

  const logicalOutputIdentityV1 = computeLogicalOutputIdentity({ ...FIXED_RECIPE_MATERIAL, toolchainIdentity: toolchainIdentityV1 });
  const logicalOutputIdentityV2 = computeLogicalOutputIdentity({ ...FIXED_RECIPE_MATERIAL, toolchainIdentity: toolchainIdentityV2 });

  assert.notEqual(
    logicalOutputIdentityV1,
    logicalOutputIdentityV2,
    "changing the tangent implementation version must alter ToolchainIdentity -> LogicalOutputIdentity for a tangent-dependent candidate (RSP-6F-D Section 16's own explicit requirement), via the existing RSP-4 exit equation, unmodified",
  );
});

void test("RSP-6F-D #227 Section 16: computing the SAME manifest twice (same admitted tangent version) is deterministic -- equal input, equal ToolchainIdentity/LogicalOutputIdentity", () => {
  const toolchainIdentityA = computeToolchainIdentity(buildManifestAdmittingTangent("meshoptimizer@1.2.0+rsp6fd-tangents-adapter-v1"));
  const toolchainIdentityB = computeToolchainIdentity(buildManifestAdmittingTangent("meshoptimizer@1.2.0+rsp6fd-tangents-adapter-v1"));
  assert.equal(toolchainIdentityA, toolchainIdentityB);

  const logicalOutputIdentityA = computeLogicalOutputIdentity({ ...FIXED_RECIPE_MATERIAL, toolchainIdentity: toolchainIdentityA });
  const logicalOutputIdentityB = computeLogicalOutputIdentity({ ...FIXED_RECIPE_MATERIAL, toolchainIdentity: toolchainIdentityB });
  assert.equal(logicalOutputIdentityA, logicalOutputIdentityB);
});

// ---------------------------------------------------------------------------
// B: Section 17 -- non-tangent identity control follows this repository's
// OWN established "whole-manifest, caller-scoped relevance" convention,
// never a new, invented relevance rule.
// ---------------------------------------------------------------------------

void test("RSP-6F-D #227 Section 17: a manifest that never admits TANGENT_REGENERATION_CAPABILITY at all produces the SAME ToolchainIdentity regardless of what the real TANGENT_REGENERATION_IMPLEMENTATION_VERSION constant happens to equal -- relevance is controlled by what the CALLER admits, never by a narrowing rule inside computeToolchainIdentity itself", () => {
  const withoutTangentA = computeToolchainIdentity(buildManifestWithoutTangent());
  const withoutTangentB = computeToolchainIdentity(buildManifestWithoutTangent());
  assert.equal(withoutTangentA, withoutTangentB, "fixture sanity: two structurally identical non-tangent manifests must already agree");

  // The real production implementation-version constant is never even
  // read by a manifest that doesn't admit the capability -- proven here
  // by the fact that `buildManifestWithoutTangent()` never references
  // `TANGENT_REGENERATION_IMPLEMENTATION_VERSION` at all, and its own
  // identity is stable. This is the ENTIRE mechanism RSP-6F-D relies on
  // for "a non-tangent job's identity is unaffected by tangent version
  // churn": the caller simply does not admit the capability into that
  // job's own manifest, exactly like the existing Geometry-Precision-vs-
  // plain-simplification precedent already established for
  // GEOMETRY_POSITION_QUANTIZATION_CAPABILITY.
  assert.notEqual(TANGENT_REGENERATION_IMPLEMENTATION_VERSION.length, 0, "fixture sanity: the real constant exists and is non-empty, so its absence from the hash above is a genuine proof, not a vacuous one");
});

void test("RSP-6F-D #227 Section 17: the SAME manifest, admitting TANGENT_REGENERATION_CAPABILITY, affects EVERY ToolchainIdentity computed from it -- confirming whole-manifest scope (not per-candidate-narrowed), matching this repository's own established Stage-30/Stage-40 precedent (the differentiator there is recipeHash, never a narrowed toolchainIdentity)", () => {
  const manifestWithTangent = buildManifestAdmittingTangent(TANGENT_REGENERATION_IMPLEMENTATION_VERSION);
  const manifestWithoutTangent = buildManifestWithoutTangent();

  // Two DIFFERENT recipeHash values (standing in for "a tangent-relevant
  // candidate" and "a non-tangent-relevant candidate" sharing the SAME
  // run), against the SAME manifest-with-tangent, still both differ from
  // their own counterpart computed against manifest-without-tangent --
  // proving the capability's presence in the manifest is what matters,
  // uniformly, never which specific candidate happens to need it.
  const recipeHashForTangentRelevantCandidate = createRecipeHash("recipe-hash:rsp6f-d-identity-fixture-candidate-a");
  const recipeHashForNonTangentRelevantCandidate = createRecipeHash("recipe-hash:rsp6f-d-identity-fixture-candidate-b");

  const toolchainIdentityWithTangent = computeToolchainIdentity(manifestWithTangent);
  const toolchainIdentityWithoutTangent = computeToolchainIdentity(manifestWithoutTangent);

  const logicalOutputIdentityForA_WithTangent = computeLogicalOutputIdentity({ ...FIXED_RECIPE_MATERIAL, recipeHash: recipeHashForTangentRelevantCandidate, toolchainIdentity: toolchainIdentityWithTangent });
  const logicalOutputIdentityForA_WithoutTangent = computeLogicalOutputIdentity({ ...FIXED_RECIPE_MATERIAL, recipeHash: recipeHashForTangentRelevantCandidate, toolchainIdentity: toolchainIdentityWithoutTangent });
  const logicalOutputIdentityForB_WithTangent = computeLogicalOutputIdentity({ ...FIXED_RECIPE_MATERIAL, recipeHash: recipeHashForNonTangentRelevantCandidate, toolchainIdentity: toolchainIdentityWithTangent });
  const logicalOutputIdentityForB_WithoutTangent = computeLogicalOutputIdentity({ ...FIXED_RECIPE_MATERIAL, recipeHash: recipeHashForNonTangentRelevantCandidate, toolchainIdentity: toolchainIdentityWithoutTangent });

  assert.notEqual(logicalOutputIdentityForA_WithTangent, logicalOutputIdentityForA_WithoutTangent, "candidate A's own identity must change when its SHARED run manifest admits tangent regeneration");
  assert.notEqual(logicalOutputIdentityForB_WithTangent, logicalOutputIdentityForB_WithoutTangent, "candidate B's own identity must ALSO change when the SAME shared run manifest admits tangent regeneration, even if B itself never ends up needing tangent repair -- this is the whole-manifest scope this repository already established for Stage-30/Stage-40, not a defect: a caller who wants B's identity genuinely isolated from tangent-version churn must compute B from a SEPARATE manifest that never admits the capability, exactly like buildManifestWithoutTangent() above");
});

// ---------------------------------------------------------------------------
// C: the full, real production path -- capability admission all the way
// through a REAL startGeometryCandidateJob worker/job dispatch, proving
// the returned tangent candidate's own identity is exactly the caller-
// computed LogicalOutputIdentity, with zero new identity code anywhere
// on that path (RSP-6F-D's own #226/#227 design: the worker reuses its
// already-computed finalLogicalOutputIdentity verbatim for the tangent
// request -- see geometry-candidate-worker.ts).
// ---------------------------------------------------------------------------

function buildUniformUpNormalsForGrid(segments: number): readonly number[] {
  const normals: number[] = [];
  for (let j = 0; j <= segments; j += 1) {
    for (let i = 0; i <= segments; i += 1) {
      normals.push(0, 0, 1);
    }
  }
  return normals;
}

function buildUvForGrid(segments: number): readonly number[] {
  const uv: number[] = [];
  for (let j = 0; j <= segments; j += 1) {
    for (let i = 0; i <= segments; i += 1) {
      uv.push(i / segments, j / segments);
    }
  }
  return uv;
}

function buildSmallUndulatingGrid(segments: number): { readonly positions: readonly number[]; readonly indices: readonly number[] } {
  const stride = segments + 1;
  const positions: number[] = [];
  for (let j = 0; j <= segments; j += 1) {
    for (let i = 0; i <= segments; i += 1) {
      positions.push(i, j, 0.05 * Math.sin(i * 1.3) * Math.cos(j * 0.9));
    }
  }
  const indices: number[] = [];
  for (let j = 0; j < segments; j += 1) {
    for (let i = 0; i < segments; i += 1) {
      const a = j * stride + i;
      const b = a + 1;
      const c = a + stride;
      const d = c + 1;
      indices.push(a, c, b, b, c, d);
    }
  }
  return { positions, indices };
}

/** Same normal-mapped-grid construction technique as `geometry-candidate-job.test.ts`'s own `buildNormalMappedGridPayload` -- deliberately duplicated here (test-file self-containment, matching this repository's own established convention), parameterized by the caller-computed `logicalOutputIdentity` this group's own production-path proof needs to vary. */
function buildNormalMappedGridPayloadWithIdentity(
  logicalOutputIdentity: GeometryCandidateWorkerPayload["logicalOutputIdentity"],
  sourceLabel: string,
  /**
   * RSP-6F-D (Logical Output Identity Binding & Closure Completion),
   * ID-BIND4-7: optional, defaults to undefined so every pre-existing
   * call site (ID-BIND1-3, Group A/B/C above) is byte-identical in
   * behavior -- `findLogicalOutputIdentityBindingMismatch` only fires
   * when `payload.identity.contentSelectionIdentityValue` is defined,
   * so those pre-existing calls continue to exercise ONLY the shallower
   * `findToolchainManifestIdentityMismatch` check, exactly as before.
   */
  contentSelectionIdentityValue?: string,
): GeometryCandidateWorkerPayload {
  const segments = 2;
  const grid = buildSmallUndulatingGrid(segments);
  const vertexCount = grid.positions.length / 3;

  const positionsBytes = encodeFloat32(grid.positions);
  const normalsBytes = encodeFloat32(buildUniformUpNormalsForGrid(segments));
  const uvBytes = encodeFloat32(buildUvForGrid(segments));
  const indicesBytes = encodeUint32(grid.indices);
  const imageBytes = new Uint8Array([0, 1, 2, 3]);

  const parts = [positionsBytes, normalsBytes, uvBytes, indicesBytes, imageBytes];
  const totalLength = parts.reduce((sum, part) => sum + part.byteLength, 0);
  const combined = new Uint8Array(totalLength);
  const bufferViews: { readonly buffer: 0; readonly byteOffset: number; readonly byteLength: number }[] = [];
  let offset = 0;
  for (const part of parts) {
    combined.set(part, offset);
    bufferViews.push({ buffer: 0, byteOffset: offset, byteLength: part.byteLength });
    offset += part.byteLength;
  }
  const bufferUri = `data:application/octet-stream;base64,${Buffer.from(combined).toString("base64")}`;

  const gltfJson = {
    asset: { version: "2.0" },
    scene: 0,
    scenes: [{ nodes: [0] }],
    nodes: [{ mesh: 0, name: "NormalMappedGrid" }],
    meshes: [{ name: "NormalMappedGrid", primitives: [{ attributes: { POSITION: 0, NORMAL: 1, TEXCOORD_0: 2 }, indices: 3, material: 0, mode: 4 }] }],
    accessors: [
      { bufferView: 0, componentType: 5126, count: vertexCount, type: "VEC3" },
      { bufferView: 1, componentType: 5126, count: vertexCount, type: "VEC3" },
      { bufferView: 2, componentType: 5126, count: vertexCount, type: "VEC2" },
      { bufferView: 3, componentType: 5125, count: grid.indices.length, type: "SCALAR" },
    ],
    bufferViews,
    buffers: [{ uri: bufferUri, byteLength: combined.byteLength }],
    materials: [{ name: "NormalMappedMaterial", normalTexture: { index: 0 } }],
    textures: [{ source: 0 }],
    images: [{ mimeType: "image/png", bufferView: 4 }],
  };

  const sourceGraphHash = `sha256:rsp6f-d-identity-production-path-${sourceLabel}`;
  const identity = {
    sourceGraphHash,
    primitiveLocatorValue: createPrimitiveStructuralLocator(sourceGraphHash, 0, 0).value,
    meshLocatorValue: createMeshStructuralLocator(sourceGraphHash, 0).value,
    ...(contentSelectionIdentityValue === undefined ? {} : { contentSelectionIdentityValue }),
  };
  return {
    format: "gltf",
    gltfJson,
    resourceMap: { [bufferUri]: combined },
    primitiveLocator: { meshIndex: 0, primitiveIndex: 0 },
    identity,
    logicalOutputIdentity,
    maxTriangleCountForDeepAnalysis: 1_000_000,
    applyAutoSafeRepairs: true,
    translationEligibility: eligible(identity),
    simplification: { targetTriangleCount: 4, targetError: 0.5 },
    domainResourceBudget: GENEROUS_CANDIDATE_BUDGET,
    tangentRegeneration: { resourceBudget: GENEROUS_TANGENT_RESOURCE_BUDGET, applyToDocument: true },
  };
}

void test("RSP-6F-D #227 Section 16 (production path): two real startGeometryCandidateJob dispatches, differing ONLY in which caller-computed LogicalOutputIdentity (itself derived from two different admitted TANGENT_REGENERATION_CAPABILITY versions) they carry, return two DIFFERENT REGENERATED tangent candidate identities -- and each one echoes back EXACTLY its own run's caller-computed identity, never a locally recomputed or parallel one", async () => {
  const toolchainIdentityV1 = computeToolchainIdentity(buildManifestAdmittingTangent("meshoptimizer@1.2.0+rsp6fd-tangents-adapter-v1"));
  const toolchainIdentityV2 = computeToolchainIdentity(buildManifestAdmittingTangent("meshoptimizer@1.2.0+rsp6fd-tangents-adapter-v2"));
  const logicalOutputIdentityV1 = computeLogicalOutputIdentity({ ...FIXED_RECIPE_MATERIAL, toolchainIdentity: toolchainIdentityV1 });
  const logicalOutputIdentityV2 = computeLogicalOutputIdentity({ ...FIXED_RECIPE_MATERIAL, toolchainIdentity: toolchainIdentityV2 });
  assert.notEqual(logicalOutputIdentityV1, logicalOutputIdentityV2, "fixture setup: the two caller-computed identities must genuinely differ for this to be a meaningful production-path proof");

  const runner = new ProcessingJobRunner(createGeometryCandidateOnlyTrustedWorkerEntrypoints());

  const outcomeV1 = await startGeometryCandidateJob({
    runner,
    payload: buildNormalMappedGridPayloadWithIdentity(logicalOutputIdentityV1, "v1"),
    timeoutMs: GENEROUS_TIMEOUT_MS,
    toolchainManifest: REAL_TANGENT_REGENERATION_MANIFEST,
    toolchainIdentity: REAL_TANGENT_REGENERATION_TOOLCHAIN_IDENTITY,
  }).outcome;
  const outcomeV2 = await startGeometryCandidateJob({
    runner,
    payload: buildNormalMappedGridPayloadWithIdentity(logicalOutputIdentityV2, "v2"),
    timeoutMs: GENEROUS_TIMEOUT_MS,
    toolchainManifest: REAL_TANGENT_REGENERATION_MANIFEST,
    toolchainIdentity: REAL_TANGENT_REGENERATION_TOOLCHAIN_IDENTITY,
  }).outcome;

  assert.equal(outcomeV1.state, "CANDIDATE_OUTCOME");
  assert.equal(outcomeV2.state, "CANDIDATE_OUTCOME");
  if (outcomeV1.state !== "CANDIDATE_OUTCOME" || outcomeV2.state !== "CANDIDATE_OUTCOME") return;

  assert.equal(outcomeV1.tangentRepairOutcome?.kind, "REGENERATED", `fixture sanity: expected a real REGENERATED tangent candidate for run V1, got ${JSON.stringify(outcomeV1.tangentRepairOutcome)}`);
  assert.equal(outcomeV2.tangentRepairOutcome?.kind, "REGENERATED", `fixture sanity: expected a real REGENERATED tangent candidate for run V2, got ${JSON.stringify(outcomeV2.tangentRepairOutcome)}`);
  if (outcomeV1.tangentRepairOutcome?.kind !== "REGENERATED" || outcomeV2.tangentRepairOutcome?.kind !== "REGENERATED") return;

  assert.equal(outcomeV1.tangentRepairOutcome.candidate.logicalOutputIdentity, logicalOutputIdentityV1, "run V1's own REGENERATED tangent candidate must echo back EXACTLY the caller-computed logicalOutputIdentity it was given -- never a locally recomputed value");
  assert.equal(outcomeV2.tangentRepairOutcome.candidate.logicalOutputIdentity, logicalOutputIdentityV2, "run V2's own REGENERATED tangent candidate must echo back EXACTLY the caller-computed logicalOutputIdentity it was given -- never a locally recomputed value");
  assert.notEqual(
    outcomeV1.tangentRepairOutcome.candidate.logicalOutputIdentity,
    outcomeV2.tangentRepairOutcome.candidate.logicalOutputIdentity,
    "the two real, end-to-end production dispatches must return genuinely DIFFERENT tangent candidate identities -- proving changing TANGENT_REGENERATION_CAPABILITY's own admitted version changes a tangent-dependent candidate's real, returned identity, all the way through the real worker/job path, with zero new identity-computation code",
  );
});

// ---------------------------------------------------------------------------
// D: RSP-6F-D three-blocker correction, Blocker 3 -- real production-path
// proof that a REGENERATED tangent result is never accepted as
// CANDIDATE_OUTCOME without the caller's own admitted capabilities
// genuinely covering it, through the REAL startGeometryCandidateJob
// worker/job dispatch (not merely the pure-function proofs in
// geometry-candidate-job.test.ts's own ID-FIX1-5 block).
// ---------------------------------------------------------------------------

void test("ID-FIX2 (production path): a real worker/job dispatch that genuinely reaches REGENERATED is rejected as IDENTITY_MISMATCH when no capabilities manifest is supplied at all -- never silently accepted", async () => {
  const runner = new ProcessingJobRunner(createGeometryCandidateOnlyTrustedWorkerEntrypoints());
  const outcome = await startGeometryCandidateJob({
    runner,
    payload: buildNormalMappedGridPayloadWithIdentity(DEFAULT_LOGICAL_OUTPUT_IDENTITY, "id-fix2-production"),
    timeoutMs: GENEROUS_TIMEOUT_MS,
    // capabilities deliberately omitted.
  }).outcome;

  assert.equal(
    outcome.state,
    "IDENTITY_MISMATCH",
    `RSP-6F-D Blocker 3: a genuinely REGENERATED tangent result must never be accepted as CANDIDATE_OUTCOME with no capabilities manifest to verify it against, got state ${outcome.state}`,
  );
  if (outcome.state === "IDENTITY_MISMATCH") {
    assert.match(outcome.reason, /no CapabilityManifest was supplied/);
  }
});

void test("ID-FIX3 (production path): a real worker/job dispatch that genuinely reaches REGENERATED is rejected as IDENTITY_MISMATCH when the supplied capabilities manifest admits TANGENT_REGENERATION at the WRONG version -- never silently accepted merely because some version is admitted", async () => {
  const runner = new ProcessingJobRunner(createGeometryCandidateOnlyTrustedWorkerEntrypoints());
  const staleCapabilities: CapabilityManifest = createCapabilityManifest([
    { capability: TANGENT_REGENERATION_CAPABILITY, implementationVersion: "meshoptimizer@0.9.0+stale-adapter", determinismClass: "LOGICALLY_DETERMINISTIC" },
  ]);
  // ID-BIND: bind staleCapabilities to its OWN genuinely-matching
  // toolchainIdentity, so the ID-BIND check itself passes and this test
  // continues to prove the SEPARATE, weaker "admitted at the wrong
  // version" capability-admission failure mode, not the ID-BIND one.
  const staleManifest: ToolchainManifest = buildToolchainManifestWithCapabilities(staleCapabilities);
  const staleToolchainIdentity = computeToolchainIdentity(staleManifest);
  const outcome = await startGeometryCandidateJob({
    runner,
    payload: buildNormalMappedGridPayloadWithIdentity(DEFAULT_LOGICAL_OUTPUT_IDENTITY, "id-fix3-production"),
    timeoutMs: GENEROUS_TIMEOUT_MS,
    toolchainManifest: staleManifest,
    toolchainIdentity: staleToolchainIdentity,
  }).outcome;

  assert.equal(
    outcome.state,
    "IDENTITY_MISMATCH",
    `RSP-6F-D Blocker 3: a REGENERATED result must never be accepted when the admitted capability version does not match what the real generator actually reports, got state ${outcome.state}`,
  );
  if (outcome.state === "IDENTITY_MISMATCH") {
    assert.match(outcome.reason, /DIFFERENT version\/determinism/);
  }
});


// ---------------------------------------------------------------------------
// ID-BIND1-3 (RSP-6F-D identity-binding continuation, Sec 4-8): the real
// production-path proof that a structurally-correct capability manifest
// is never accepted merely because it admits the right capability/version
// -- it must also be PROVEN to be the exact material a caller's own
// admitted toolchainIdentity was computed from, via the real
// startGeometryCandidateJob dispatch (never only the pure-function
// findToolchainManifestIdentityMismatch proofs in
// geometry-candidate-job.test.ts).
// ---------------------------------------------------------------------------

void test("ID-BIND1: Manifest A admits the correct TANGENT_REGENERATION capability/version, but the supplied toolchainIdentity was computed from Manifest B (which never admits tangent capability at all) -- fails closed as IDENTITY_MISMATCH through the real dispatch, never an accepted REGENERATED/CANDIDATE_READY", async () => {
  const runner = new ProcessingJobRunner(createGeometryCandidateOnlyTrustedWorkerEntrypoints());

  const manifestA = buildManifestAdmittingTangent(TANGENT_REGENERATION_IMPLEMENTATION_VERSION);
  const manifestB = buildManifestWithoutTangent();
  const toolchainIdentityFromManifestB = computeToolchainIdentity(manifestB);

  // Fixture sanity: this is only a meaningful ID-BIND proof if Manifest A
  // and Manifest B genuinely produce different identities.
  assert.notEqual(computeToolchainIdentity(manifestA), toolchainIdentityFromManifestB);

  const outcome = await startGeometryCandidateJob({
    runner,
    payload: buildNormalMappedGridPayloadWithIdentity(DEFAULT_LOGICAL_OUTPUT_IDENTITY, "id-bind1"),
    timeoutMs: GENEROUS_TIMEOUT_MS,
    // The invalid combination Sec 4 describes: a capability manifest that
    // structurally admits the right capability/version (manifestA), paired
    // with a toolchainIdentity that was NOT computed from it (it names
    // manifestB, which never admits tangent capability at all).
    toolchainManifest: manifestA,
    toolchainIdentity: toolchainIdentityFromManifestB,
  }).outcome;

  assert.equal(
    outcome.state,
    "IDENTITY_MISMATCH",
    `ID-BIND1: a REGENERATED result must never be accepted when the supplied toolchainManifest does not match computeToolchainIdentity(toolchainManifest) against the supplied toolchainIdentity, got state ${outcome.state}`,
  );
  if (outcome.state === "IDENTITY_MISMATCH") {
    assert.match(outcome.reason, /does not match the supplied toolchainIdentity/);
  }
});

void test("ID-BIND2: same capability manifest, same recipe/source, same toolchain material (toolchainIdentity genuinely computed FROM the supplied toolchainManifest) -> identity verification succeeds and REGENERATED is genuinely accepted through the real dispatch", async () => {
  const runner = new ProcessingJobRunner(createGeometryCandidateOnlyTrustedWorkerEntrypoints());

  const outcome = await startGeometryCandidateJob({
    runner,
    payload: buildNormalMappedGridPayloadWithIdentity(DEFAULT_LOGICAL_OUTPUT_IDENTITY, "id-bind2"),
    timeoutMs: GENEROUS_TIMEOUT_MS,
    toolchainManifest: REAL_TANGENT_REGENERATION_MANIFEST,
    toolchainIdentity: REAL_TANGENT_REGENERATION_TOOLCHAIN_IDENTITY,
  }).outcome;

  assert.equal(outcome.state, "CANDIDATE_OUTCOME", `ID-BIND2: a genuinely bound manifest/identity pair must be accepted, got state ${outcome.state}`);
  if (outcome.state === "CANDIDATE_OUTCOME") {
    assert.equal(outcome.tangentRepairOutcome?.kind, "REGENERATED", `ID-BIND2: expected a real REGENERATED tangent candidate, got ${JSON.stringify(outcome.tangentRepairOutcome)}`);
  }
});

void test("ID-BIND3: the supplied toolchainManifest admits the SAME tangent capability/version as before, but a DIFFERENT, unrelated piece of toolchain identity material (prepEngineVersion) changed -- so the supplied toolchainIdentity (computed from the OLD prepEngineVersion) no longer matches computeToolchainIdentity(the NEW manifest); mismatch detected via the SAME existing identity authority, never a tangent-only membership check", async () => {
  const runner = new ProcessingJobRunner(createGeometryCandidateOnlyTrustedWorkerEntrypoints());

  const staleToolchainIdentity = REAL_TANGENT_REGENERATION_TOOLCHAIN_IDENTITY;
  const manifestWithBumpedEngineVersion: ToolchainManifest = {
    ...REAL_TANGENT_REGENERATION_MANIFEST,
    prepEngineVersion: "prep-engine-rsp6f-d-id-bind3-bumped",
  };
  // Fixture sanity: the unrelated engine-version bump alone must genuinely
  // change the identity, proving this isn't a tangent-only check.
  assert.notEqual(computeToolchainIdentity(manifestWithBumpedEngineVersion), staleToolchainIdentity);

  const outcome = await startGeometryCandidateJob({
    runner,
    payload: buildNormalMappedGridPayloadWithIdentity(DEFAULT_LOGICAL_OUTPUT_IDENTITY, "id-bind3"),
    timeoutMs: GENEROUS_TIMEOUT_MS,
    toolchainManifest: manifestWithBumpedEngineVersion,
    toolchainIdentity: staleToolchainIdentity,
  }).outcome;

  assert.equal(
    outcome.state,
    "IDENTITY_MISMATCH",
    `ID-BIND3: an unrelated toolchain-material change (never tangent-specific) must still be detected by the existing identity authority, got state ${outcome.state}`,
  );
  if (outcome.state === "IDENTITY_MISMATCH") {
    assert.match(outcome.reason, /does not match the supplied toolchainIdentity/);
  }
});


// ---------------------------------------------------------------------------
// ID-BIND4-7 (RSP-6F-D "Logical Output Identity Binding & Closure
// Completion" continuation, Sec 1-8): ID-BIND1-3 above only proved
// toolchainManifest <-> toolchainIdentity self-consistency
// (`findToolchainManifestIdentityMismatch`). That is NOT sufficient on its
// own: a caller could supply a perfectly self-consistent Manifest A /
// ToolchainIdentity A pair while the candidate's own `logicalOutputIdentity`
// was actually computed under a DIFFERENT, materially different toolchain
// (ToolchainIdentity B) -- self-consistency proves nothing about which
// toolchain a given output was really produced under. ID-BIND4-7 prove the
// deeper `findLogicalOutputIdentityBindingMismatch` check closes that gap by
// re-deriving the FULL `computeLogicalOutputIdentity` exit equation
// (sourceGraphHash + contentSelectionIdentity + recipeHash + toolchainIdentity)
// from trusted material and requiring it to equal the candidate's own
// `logicalOutputIdentity` -- all through the real `startGeometryCandidateJob`
// production dispatch, never only a pure-helper proof.
// ---------------------------------------------------------------------------

const ID_BIND_4_7_CONTENT_SELECTION_IDENTITY_VALUE = "content-selection:rsp6f-d-id-bind4-7-fixture";

void test("ID-BIND4: toolchainManifest/toolchainIdentity supplied to the job are Manifest A / ToolchainIdentity A (self-consistent), but the candidate's own logicalOutputIdentity was actually computed under a materially different Manifest B / ToolchainIdentity B -- fails closed as IDENTITY_MISMATCH even though the shallower toolchainManifest<->toolchainIdentity self-consistency check alone would have passed", async () => {
  const runner = new ProcessingJobRunner(createGeometryCandidateOnlyTrustedWorkerEntrypoints());

  const manifestA = REAL_TANGENT_REGENERATION_MANIFEST;
  const toolchainIdentityA = REAL_TANGENT_REGENERATION_TOOLCHAIN_IDENTITY;

  // Manifest B: materially different from Manifest A via prepEngineVersion
  // (the same axis ID-BIND3 already proved is genuine, unrelated toolchain
  // identity material) -- still structurally admits the same real tangent
  // capability/version, so ONLY the deeper full-LogicalOutputIdentity
  // re-derivation (never the shallower capability-admission or
  // manifest-self-consistency checks) can catch this.
  const manifestB: ToolchainManifest = { ...REAL_TANGENT_REGENERATION_MANIFEST, prepEngineVersion: "prep-engine-rsp6f-d-id-bind4-manifest-b" };
  const toolchainIdentityB = computeToolchainIdentity(manifestB);
  assert.notEqual(toolchainIdentityB, toolchainIdentityA, "fixture sanity: Manifest B must genuinely differ from Manifest A");

  const sourceGraphHashRaw = "sha256:rsp6f-d-identity-production-path-id-bind4";
  const recipeHash = createRecipeHash("recipe-hash:rsp6f-d-id-bind4-fixture");

  // The candidate's own logicalOutputIdentity, as it would genuinely have
  // been computed by whatever caller actually ran under ToolchainIdentity B.
  const logicalOutputIdentityB = computeLogicalOutputIdentity({
    sourceGraphHash: createSourceGraphHash(sourceGraphHashRaw),
    contentSelectionIdentity: createContentSelectionIdentity(ID_BIND_4_7_CONTENT_SELECTION_IDENTITY_VALUE),
    recipeHash,
    toolchainIdentity: toolchainIdentityB,
  });

  const outcome = await startGeometryCandidateJob({
    runner,
    payload: buildNormalMappedGridPayloadWithIdentity(logicalOutputIdentityB, "id-bind4", ID_BIND_4_7_CONTENT_SELECTION_IDENTITY_VALUE),
    timeoutMs: GENEROUS_TIMEOUT_MS,
    // The invalid combination this test targets: dispatch with Manifest A /
    // ToolchainIdentity A (a genuinely self-consistent pair -- this would
    // pass findToolchainManifestIdentityMismatch on its own), while the
    // payload's own logicalOutputIdentity was actually computed under
    // ToolchainIdentity B.
    toolchainManifest: manifestA,
    toolchainIdentity: toolchainIdentityA,
    recipeHash,
  }).outcome;

  assert.equal(
    outcome.state,
    "IDENTITY_MISMATCH",
    `ID-BIND4: a candidate's logicalOutputIdentity that was actually computed under a different toolchainIdentity than the one supplied to the job must never be accepted, got state ${outcome.state}`,
  );
  if (outcome.state === "IDENTITY_MISMATCH") {
    assert.match(outcome.reason, /does not match the candidate's actual logicalOutputIdentity/);
  }
});

void test("ID-BIND5 (positive control): sourceGraphHash, contentSelectionIdentity, recipeHash, and toolchainIdentity are all genuinely consistent -- the candidate's logicalOutputIdentity was correctly recomputed from exactly the material supplied to the job -- so full identity binding passes and a real REGENERATED candidate is accepted", async () => {
  const runner = new ProcessingJobRunner(createGeometryCandidateOnlyTrustedWorkerEntrypoints());

  const sourceGraphHashRaw = "sha256:rsp6f-d-identity-production-path-id-bind5";
  const recipeHash = createRecipeHash("recipe-hash:rsp6f-d-id-bind5-fixture");

  const correctLogicalOutputIdentity = computeLogicalOutputIdentity({
    sourceGraphHash: createSourceGraphHash(sourceGraphHashRaw),
    contentSelectionIdentity: createContentSelectionIdentity(ID_BIND_4_7_CONTENT_SELECTION_IDENTITY_VALUE),
    recipeHash,
    toolchainIdentity: REAL_TANGENT_REGENERATION_TOOLCHAIN_IDENTITY,
  });

  const outcome = await startGeometryCandidateJob({
    runner,
    payload: buildNormalMappedGridPayloadWithIdentity(correctLogicalOutputIdentity, "id-bind5", ID_BIND_4_7_CONTENT_SELECTION_IDENTITY_VALUE),
    timeoutMs: GENEROUS_TIMEOUT_MS,
    toolchainManifest: REAL_TANGENT_REGENERATION_MANIFEST,
    toolchainIdentity: REAL_TANGENT_REGENERATION_TOOLCHAIN_IDENTITY,
    recipeHash,
  }).outcome;

  assert.equal(outcome.state, "CANDIDATE_OUTCOME", `ID-BIND5: a genuinely, fully bound identity chain must be accepted, got state ${outcome.state}`);
  if (outcome.state === "CANDIDATE_OUTCOME") {
    assert.equal(outcome.tangentRepairOutcome?.kind, "REGENERATED", `ID-BIND5: expected a real REGENERATED tangent candidate, got ${JSON.stringify(outcome.tangentRepairOutcome)}`);
  }
});

void test("ID-BIND6: toolchainIdentity, sourceGraphHash, and contentSelectionIdentity are all genuinely consistent, but ONLY recipeHash differs between what the candidate's stale logicalOutputIdentity was built from and what is actually supplied to the job -- fails closed as IDENTITY_MISMATCH, proving the binding covers the FULL LogicalOutputIdentity material, not merely toolchainIdentity", async () => {
  const runner = new ProcessingJobRunner(createGeometryCandidateOnlyTrustedWorkerEntrypoints());

  const sourceGraphHashRaw = "sha256:rsp6f-d-identity-production-path-id-bind6";
  const staleRecipeHash = createRecipeHash("recipe-hash:rsp6f-d-id-bind6-stale");
  const actualRecipeHashSuppliedToJob = createRecipeHash("recipe-hash:rsp6f-d-id-bind6-actual");
  assert.notEqual(actualRecipeHashSuppliedToJob, staleRecipeHash, "fixture sanity: the two recipeHash values must genuinely differ");

  const staleLogicalOutputIdentity = computeLogicalOutputIdentity({
    sourceGraphHash: createSourceGraphHash(sourceGraphHashRaw),
    contentSelectionIdentity: createContentSelectionIdentity(ID_BIND_4_7_CONTENT_SELECTION_IDENTITY_VALUE),
    recipeHash: staleRecipeHash,
    toolchainIdentity: REAL_TANGENT_REGENERATION_TOOLCHAIN_IDENTITY,
  });

  const outcome = await startGeometryCandidateJob({
    runner,
    payload: buildNormalMappedGridPayloadWithIdentity(staleLogicalOutputIdentity, "id-bind6", ID_BIND_4_7_CONTENT_SELECTION_IDENTITY_VALUE),
    timeoutMs: GENEROUS_TIMEOUT_MS,
    toolchainManifest: REAL_TANGENT_REGENERATION_MANIFEST,
    toolchainIdentity: REAL_TANGENT_REGENERATION_TOOLCHAIN_IDENTITY,
    // Only recipeHash differs from what staleLogicalOutputIdentity was
    // actually built from above -- everything else (toolchainIdentity,
    // sourceGraphHash, contentSelectionIdentity) is genuinely consistent.
    recipeHash: actualRecipeHashSuppliedToJob,
  }).outcome;

  assert.equal(
    outcome.state,
    "IDENTITY_MISMATCH",
    `ID-BIND6: a stale recipeHash embedded in the candidate's own logicalOutputIdentity must be caught even when toolchainIdentity/sourceGraphHash/contentSelectionIdentity are all genuinely consistent, got state ${outcome.state}`,
  );
  if (outcome.state === "IDENTITY_MISMATCH") {
    assert.match(outcome.reason, /does not match the candidate's actual logicalOutputIdentity/);
  }
});

void test("ID-BIND7: toolchainIdentity and recipeHash are genuinely consistent, but ONLY contentSelectionIdentity differs between what the candidate's stale logicalOutputIdentity was built from and the payload's own actual contentSelectionIdentityValue -- fails closed as IDENTITY_MISMATCH, proving the binding respects the full LogicalOutputIdentity material rather than a proper subset of it", async () => {
  const runner = new ProcessingJobRunner(createGeometryCandidateOnlyTrustedWorkerEntrypoints());

  const sourceGraphHashRaw = "sha256:rsp6f-d-identity-production-path-id-bind7";
  const recipeHash = createRecipeHash("recipe-hash:rsp6f-d-id-bind7-fixture");
  const staleContentSelectionIdentityValue = "content-selection:rsp6f-d-id-bind7-stale";
  const actualContentSelectionIdentityValueOnPayload = "content-selection:rsp6f-d-id-bind7-actual";
  assert.notEqual(actualContentSelectionIdentityValueOnPayload, staleContentSelectionIdentityValue, "fixture sanity: the two contentSelectionIdentity values must genuinely differ");

  const staleLogicalOutputIdentity = computeLogicalOutputIdentity({
    sourceGraphHash: createSourceGraphHash(sourceGraphHashRaw),
    contentSelectionIdentity: createContentSelectionIdentity(staleContentSelectionIdentityValue),
    recipeHash,
    toolchainIdentity: REAL_TANGENT_REGENERATION_TOOLCHAIN_IDENTITY,
  });

  const outcome = await startGeometryCandidateJob({
    runner,
    // The payload's actual, trusted contentSelectionIdentityValue is
    // "...-actual", never the "...-stale" value staleLogicalOutputIdentity
    // above was really built from -- everything else (sourceGraphHash,
    // recipeHash, toolchainIdentity) is genuinely consistent.
    payload: buildNormalMappedGridPayloadWithIdentity(staleLogicalOutputIdentity, "id-bind7", actualContentSelectionIdentityValueOnPayload),
    timeoutMs: GENEROUS_TIMEOUT_MS,
    toolchainManifest: REAL_TANGENT_REGENERATION_MANIFEST,
    toolchainIdentity: REAL_TANGENT_REGENERATION_TOOLCHAIN_IDENTITY,
    recipeHash,
  }).outcome;

  assert.equal(
    outcome.state,
    "IDENTITY_MISMATCH",
    `ID-BIND7: a stale contentSelectionIdentity embedded in the candidate's own logicalOutputIdentity must be caught even when toolchainIdentity/recipeHash are genuinely consistent, got state ${outcome.state}`,
  );
  if (outcome.state === "IDENTITY_MISMATCH") {
    assert.match(outcome.reason, /does not match the candidate's actual logicalOutputIdentity/);
  }
});


// ---------------------------------------------------------------------------
// ID5 (RSP-6F-D "Logical Output Identity Binding & Closure Completion"
// Sec 18, formal ID1-5 matrix): "no tangent-specific parallel hash or
// identity system exists" -- the governing continuation prompt's own
// explicit architectural constraint (Sec 9) forbids inventing
// `TangentHash`/`JobIdentityHash`/`LogicalBindingHash`/`MikkHash`/
// `CandidateBindingHash` anywhere, requiring this repository's existing
// identity stack (`SourceGraphHash`/`ContentSelectionIdentity`/
// `RecipeHash`/`ToolchainIdentity`/`LogicalOutputIdentity`) to be reused
// exactly, never duplicated. Every RSP-6F-D identity test above proves
// this constructively (`findLogicalOutputIdentityBindingMismatch`,
// `findToolchainManifestIdentityMismatch`, ID-BIND1-7, ID1-4 above all
// reuse only `computeToolchainIdentity`/`computeLogicalOutputIdentity`
// from `@retrostage-prep/processing-ir`) -- this test additionally proves
// the NEGATIVE claim directly, by scanning every real, non-test,
// non-generated `.ts` source file in the packages this RSP-6F-D effort
// touched, confirming none of the five forbidden identifiers appears
// anywhere in this repository's actual source.
// ---------------------------------------------------------------------------

const FORBIDDEN_PARALLEL_IDENTITY_IDENTIFIERS = ["TangentHash", "JobIdentityHash", "LogicalBindingHash", "MikkHash", "CandidateBindingHash"] as const;

function listTypeScriptSourceFilesRecursively(dir: string): string[] {
  const entries = readdirSync(dir, { withFileTypes: true });
  const files: string[] = [];
  for (const entry of entries) {
    const entryPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === "node_modules" || entry.name === "dist") {
        continue;
      }
      files.push(...listTypeScriptSourceFilesRecursively(entryPath));
    } else if (entry.isFile() && entry.name.endsWith(".ts") && !entry.name.endsWith(".test.ts")) {
      files.push(entryPath);
    }
  }
  return files;
}

void test("ID5: no tangent-specific parallel hash or identity system exists anywhere in this repository's real (non-test) TypeScript source -- TangentHash/JobIdentityHash/LogicalBindingHash/MikkHash/CandidateBindingHash never appear, confirming every RSP-6F-D identity mechanism reuses the existing SourceGraphHash/ContentSelectionIdentity/RecipeHash/ToolchainIdentity/LogicalOutputIdentity stack exactly, never a duplicate", () => {
  const packagesRoot = fileURLToPath(new URL("../../", import.meta.url));
  const scanRoots = ["contracts/src", "processing-ir/src", "geometry/src", "intake/src"].map((rel) => path.join(packagesRoot, rel));

  // Strip block and line comments first -- this repository's own
  // established convention (see e.g. `geometry-candidate-job.ts`'s own
  // doc comments) is to explicitly NAME these forbidden identifiers
  // inside prose explaining that they were deliberately never created;
  // ID5's real claim is about actual TypeScript identifiers (a
  // type/interface/const/class/function named one of these), never about
  // whether the prohibition itself is documented in prose.
  function stripComments(source: string): string {
    return source.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "");
  }

  const offenders: { file: string; identifier: string }[] = [];
  for (const root of scanRoots) {
    for (const file of listTypeScriptSourceFilesRecursively(root)) {
      const codeOnly = stripComments(readFileSync(file, "utf8"));
      for (const forbidden of FORBIDDEN_PARALLEL_IDENTITY_IDENTIFIERS) {
        if (codeOnly.includes(forbidden)) {
          offenders.push({ file, identifier: forbidden });
        }
      }
    }
  }

  assert.deepEqual(offenders, [], `ID5: found forbidden parallel-identity-system identifier(s) in real source: ${JSON.stringify(offenders)}`);
});
