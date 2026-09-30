/**
 * Test category: the RSP-6G-B completeness evidence (`measure-completeness.ts`,
 * CLI `--completeness`). It runs the REAL built production job/worker path once
 * (about a minute on a developer machine), asserts the evidence's INVARIANTS
 * (never exact float values, so the test stays valid across hosts), and proves
 * run-twice logical equality. It also proves the additive recipe extensions
 * leave every legacy (RSP-6G-A) tier request unchanged.
 */
import assert from "node:assert/strict";
import { test } from "node:test";

import { attributeOperation, cleanupOperation } from "./built-packages.ts";
import { sha256OfCanonicalJson } from "./canonical-json.ts";
import { COMPLETENESS_EVIDENCE_VERSION, COMPLETENESS_TEST_ONLY_STATEMENT } from "./harness-version.ts";
import { createHarnessRunner } from "./jobs.ts";
import {
  COMPLETENESS_GRID,
  COMPLETENESS_RUN_ID,
  measureCompleteness,
  renderCompletenessMarkdown,
  type CompletenessCaseLogical,
  type CompletenessLogical,
} from "./measure-completeness.ts";
import { assembleHarnessLadder, buildCompletenessToolchain, buildHarnessToolchain, type TierRequest } from "./recipes.ts";

async function measureOnce(): Promise<CompletenessLogical> {
  return measureCompleteness({ runner: createHarnessRunner(), toolchain: buildCompletenessToolchain(), runId: COMPLETENESS_RUN_ID, profile: "smoke" });
}

let evidence: Promise<CompletenessLogical> | undefined;
const sharedEvidence = (): Promise<CompletenessLogical> => {
  evidence ??= measureOnce();
  return evidence;
};

const casesOfKind = (logical: CompletenessLogical, kind: CompletenessCaseLogical["kind"]): readonly CompletenessCaseLogical[] => logical.cases.filter((entry) => entry.kind === kind);
const caseById = (logical: CompletenessLogical, caseId: string): CompletenessCaseLogical => {
  const found = logical.cases.find((entry) => entry.caseId === caseId);
  assert.ok(found !== undefined, `case ${caseId} is present`);
  return found;
};

void test("the completeness evidence carries its version and TEST-ONLY statement, and every summary invariant holds", async () => {
  const logical = await sharedEvidence();
  assert.equal(logical.evidenceVersion, COMPLETENESS_EVIDENCE_VERSION);
  assert.equal(logical.statement, COMPLETENESS_TEST_ONLY_STATEMENT);
  assert.match(logical.statement, /NO DEFAULT; NO RECOMMENDATION; PRESERVATION EVALUATION DOES NOT MEASURE QUANTIZED ATTRIBUTES/);
  const summary = logical.summary;
  assert.equal(summary.allSourcesUnchanged, true, "no B1/B2 step ever mutates source bytes or JSON");
  assert.equal(summary.valueCasesAttributeGeneratedWheneverStageReached, true);
  assert.equal(summary.valueCasesReadyUnlessTangentSplitRequired, true);
  assert.ok(summary.valueTiersThatReachedAttributeStage >= 9, "the value invariants are not vacuous");
  assert.equal(summary.normalizedIntegerStorageNeverGenerated, true);
  assert.equal(summary.float32ControlGenerated, true);
  assert.equal(summary.blockedHonestPathNeverReachedAttributeStage, true);
  assert.equal(summary.blockedClassesNeverGeneratedAttributes, true);
  assert.equal(summary.cleanupEvidenceIdenticalAcrossTiers, true);
  assert.equal(summary.cleanupSecondPassAlwaysEmpty, true);
  assert.equal(summary.cleanupNeverMergedGeometryAccessors, true, "B1 never creates new sharing for downstream-mutable geometry accessors");
  assert.equal(summary.cleanupHazardRetentionObserved, true, "the aliasing-hazard invariant is not vacuous");
  assert.equal(summary.cleanupImageDedupObserved, true, "the positive (read-only) dedup is retained");
  assert.equal(summary.caseCount, logical.cases.length);
  for (const kind of ["B1_CLEANUP", "B2_BLOCKED_CLASS", "B2_STORAGE_BOUNDARY", "B2_VALUES"] as const) assert.ok((summary.countsByKind[kind] ?? 0) > 0, `${kind} cases exist`);
  for (const entry of logical.cases) assert.equal(entry.tiers.length, 3, `${entry.caseId} has the three ladder slots`);
});

void test("B2 values: metrics are internally consistent, monotone in the test-only grid on the sphere fixture, and UV displacement respects the grid step", async () => {
  const logical = await sharedEvidence();
  const sphere = caseById(logical, "B2-values/L0-lowpoly-sphere-64#m0p0");
  assert.equal(sphere.honestEligibility, "ELIGIBLE");
  assert.equal(sphere.eligibilityMode, "HONEST");
  assert.ok(sphere.attributeSemantics.includes("NORMAL") && sphere.attributeSemantics.includes("TEXCOORD_0"));
  const normals = sphere.tiers.map((tier) => tier.attribute?.normal ?? null);
  const uvs = sphere.tiers.map((tier) => tier.attribute?.texcoordSets[0] ?? null);
  let previousMax = 0;
  for (const [index, tier] of sphere.tiers.entries()) {
    assert.equal(tier.attribute?.kind, "GENERATED");
    assert.equal(tier.reachedCandidateReady, true);
    const normal = normals[index];
    const uv = uvs[index];
    assert.ok(normal !== null && normal !== undefined && uv !== null && uv !== undefined);
    assert.equal(normal.levels, COMPLETENESS_GRID.normalLevels[index]);
    assert.equal(normal.zeroNormalCount, 0);
    assert.equal(normal.changedVertexCount + normal.unchangedVertexCount, normal.inputVertexCount);
    assert.ok(normal.meanAngularDeviationRadians <= normal.maxAngularDeviationRadians);
    assert.ok(normal.maxAngularDeviationRadians >= previousMax, "coarser levels never reduce the maximum angular deviation on this fixture");
    previousMax = normal.maxAngularDeviationRadians;
    const step = COMPLETENESS_GRID.texcoordSteps[index];
    assert.ok(step !== undefined);
    assert.equal(uv.set, 0);
    assert.ok(Math.abs(uv.step - step) < 1e-12);
    assert.ok(uv.maxUvDisplacement <= step * Math.SQRT1_2 + 1e-6, `per-axis grid snap displaces at most step/2 per axis (got ${String(uv.maxUvDisplacement)} for step ${String(step)})`);
    assert.ok(uv.meanUvDisplacement <= uv.maxUvDisplacement);
    assert.ok(uv.changedVertexCount <= uv.inputVertexCount);
    assert.equal(uv.sourceUvDegenerateTriangleCount >= 0 && uv.introducedUvDegenerateTriangleCount >= 0, true);
  }
});

void test("B2 values: the normal-mapped asset with stored tangents reaches the attribute stage; its readiness is bounded only by the pre-existing tangent vertex-split boundary", async () => {
  const logical = await sharedEvidence();
  const mapped = caseById(logical, "B2-values/L0-normalmap-tangents-sphere#m0p0");
  for (const tier of mapped.tiers) {
    assert.equal(tier.attribute?.kind, "GENERATED");
    assert.ok(tier.tangentRepairKind !== null, "tangent necessity was evaluated after the attribute stage");
    assert.ok(tier.reachedCandidateReady || tier.tangentRepairKind === "VERTEX_DOMAIN_SPLIT_REQUIRED");
  }
  // A shared-accessor primitive gets its own quantized values while the SOURCE stays byte-identical.
  const shared = caseById(logical, "B2-values/L0-shared-accessors-two-meshes#m0p0");
  assert.equal(shared.sourceSha256, shared.sourceSha256AfterMeasurement);
  assert.ok(shared.tiers.every((tier) => tier.attribute?.kind === "GENERATED" && tier.reachedCandidateReady));
});

void test("B2 storage boundary (M8): normalized-integer storage is never rewritten -- ATTRIBUTE_STORAGE_NOT_FLOAT32 naming the exact semantic; the float32 control succeeds; KHR-declared variants stop at inspection", async () => {
  const logical = await sharedEvidence();
  const expectedSemantic: Readonly<Record<string, string>> = {
    "L0-storage-normal-snorm8": "NORMAL",
    "L0-storage-normal-snorm16": "NORMAL",
    "L0-storage-uv0-unorm8": "TEXCOORD_0",
    "L0-storage-uv0-unorm16": "TEXCOORD_0",
    "L0-storage-uv0-snorm16": "TEXCOORD_0",
    "L0-storage-uv1-unorm16": "TEXCOORD_1",
  };
  const control = caseById(logical, "B2-storage/L0-storage-normal-float32");
  assert.ok(control.tiers.every((tier) => tier.attribute?.kind === "GENERATED" && tier.reachedCandidateReady));
  for (const [assetId, semantic] of Object.entries(expectedSemantic)) {
    const entry = caseById(logical, `B2-storage/${assetId}`);
    assert.equal(entry.eligibilityMode, "HONEST");
    assert.equal(entry.honestEligibility, "ELIGIBLE");
    for (const tier of entry.tiers) {
      assert.equal(tier.precisionKind, "GENERATED", `${assetId}: the position half is an honest completed attempt`);
      assert.equal(tier.attribute?.kind, "ATTRIBUTE_STORAGE_NOT_FLOAT32");
      assert.equal(tier.attribute?.semantic, semantic);
      assert.equal(tier.attribute?.normal, null);
      assert.deepEqual(tier.attribute?.texcoordSets, []);
      assert.equal(tier.reachedCandidateReady, false, `${assetId}: a fail-closed attribute outcome never reaches CANDIDATE_READY`);
    }
    const declared = caseById(logical, `B2-storage/${assetId}+khr-declared`);
    assert.equal(declared.tiers[0]?.jobState, "BLOCKED_MISSING_REQUIRED_EXTENSION");
    assert.ok(declared.tiers.every((tier) => tier.attribute === null && tier.precisionKind === null));
  }
});

void test("B2 blocked classes: the honest path stops at eligibility; under the harness-only asserted probe the attribute stage still fails closed naming JOINTS_0 / MORPH_TARGETS", async () => {
  const logical = await sharedEvidence();
  for (const [assetId, semantic] of [["L0-skinned-sphere", "JOINTS_0"], ["L0-morph-sphere", "MORPH_TARGETS"]] as const) {
    const honest = caseById(logical, `B2-blocked/${assetId}`);
    assert.equal(honest.honestEligibility, "BLOCKED");
    for (const tier of honest.tiers) {
      assert.equal(tier.candidateKind, "NOT_READY_FOR_SIMPLIFICATION");
      assert.equal(tier.precisionKind, null);
      assert.equal(tier.attribute, null);
    }
    const asserted = caseById(logical, `B2-blocked/${assetId}@asserted-eligibility`);
    assert.equal(asserted.eligibilityMode, "HARNESS_ASSERTED_ELIGIBLE");
    for (const tier of asserted.tiers) {
      assert.equal(tier.attribute?.kind, "ATTRIBUTE_DOMAIN_NOT_ADMITTED");
      assert.equal(tier.attribute?.semantic, semantic);
      assert.equal(tier.reachedCandidateReady, false);
    }
  }
});

void test("B1 cleanup: exact-duplicate GEOMETRY accessors are retained by the aliasing hazard (never merged), exact-duplicate images are deduplicated with proof, an unreferenced material is pruned, an opaque extension blocks the prune, a clean source is NO_CHANGE, and the chain into B2 stays ready", async () => {
  const logical = await sharedEvidence();
  const cleanupOf = (caseId: string) => {
    const entry = caseById(logical, caseId);
    const first = entry.tiers[0]?.cleanup;
    assert.ok(first !== null && first !== undefined, `${caseId}: cleanup evidence present`);
    assert.ok(entry.tiers.every((tier) => tier.cleanup?.evidenceSha256 === first.evidenceSha256), `${caseId}: identical evidence on every tier`);
    assert.equal(first.secondPassPlannedRemovalCount, 0, `${caseId}: idempotent`);
    return { entry, evidence: first };
  };

  // Blocker 1 (CORR1): byte-identical geometry accessors owned by different meshes are NOT merged.
  const duplicateGeometry = cleanupOf("B1-cleanup/exact-duplicate-geometry-accessors-retained");
  assert.equal(duplicateGeometry.evidence.outcome, "NO_CHANGE");
  assert.equal(duplicateGeometry.evidence.appliedRemovalCount, 0);
  assert.equal(duplicateGeometry.evidence.countsAfter.ACCESSOR, duplicateGeometry.evidence.countsBefore.ACCESSOR, "no accessor is removed or merged");
  assert.ok(duplicateGeometry.evidence.hazardRetainedAccessorCount > 0, "the duplicates are retained with the aliasing-hazard reason");
  const accessorClass = duplicateGeometry.evidence.classes.find((entry) => entry.resourceClass === "ACCESSOR");
  assert.equal(accessorClass?.plannedDedupDropCount, 0);
  assert.ok((accessorClass?.notProvenSafeCount ?? 0) > 0);
  assert.ok(duplicateGeometry.entry.tiers.every((tier) => tier.candidateKind === "GENERATED" && tier.reachedCandidateReady), "retaining the duplicates still yields a ready candidate");

  // The positive dedup: read-only images.
  const duplicateImages = cleanupOf("B1-cleanup/exact-duplicate-images");
  assert.equal(duplicateImages.evidence.outcome, "APPLIED");
  assert.equal(duplicateImages.evidence.appliedRemovalCount, 1);
  assert.ok(duplicateImages.evidence.appliedRemovedPayloadBytes > 0);
  assert.equal(duplicateImages.evidence.countsBefore.IMAGE, 2);
  assert.equal(duplicateImages.evidence.countsAfter.IMAGE, 1);
  assert.equal(duplicateImages.evidence.countsAfter.ACCESSOR, duplicateImages.evidence.countsBefore.ACCESSOR);
  // (On a unit sphere NORMAL equals POSITION byte for byte: those primitive-owned accessors are retained by the hazard too -- never merged.)
  assert.equal(duplicateImages.evidence.classes.find((entry) => entry.resourceClass === "ACCESSOR")?.plannedDedupDropCount, 0);
  assert.equal(duplicateImages.evidence.classes.find((entry) => entry.resourceClass === "IMAGE")?.plannedDedupDropCount, 1);
  assert.ok(duplicateImages.entry.tiers.every((tier) => tier.candidateKind === "GENERATED" && tier.reachedCandidateReady), "cleanup image dedup still yields a ready candidate");

  const unreferenced = cleanupOf("B1-cleanup/unreferenced-material");
  assert.equal(unreferenced.evidence.outcome, "APPLIED");
  assert.equal(unreferenced.evidence.countsBefore.MATERIAL, 1);
  assert.equal(unreferenced.evidence.countsAfter.MATERIAL, 0);
  assert.equal(unreferenced.evidence.appliedRemovalCount, 1);

  const opaque = cleanupOf("B1-cleanup/opaque-extension-blocks-material-prune");
  assert.equal(opaque.evidence.outcome, "NO_CHANGE");
  assert.equal(opaque.evidence.opaqueExtensionBlocked, true);
  assert.ok(opaque.evidence.unregisteredExtensionNames.includes("EXT_rsp6gb_opaque_probe"));
  assert.equal(opaque.evidence.countsAfter.MATERIAL, 1, "an unreferenced material that may carry an opaque extension is left untouched");
  assert.equal(opaque.evidence.appliedRemovalCount, 0);

  const control = cleanupOf("B1-cleanup/control-nothing-to-remove");
  assert.equal(control.evidence.outcome, "NO_CHANGE");
  assert.equal(control.evidence.appliedRemovalCount, 0);
  assert.equal(control.evidence.appliedRemovedPayloadBytes, 0);

  const chain = cleanupOf("B1+B2-chain/exact-duplicate-images");
  assert.equal(chain.evidence.outcome, "APPLIED");
  assert.ok(chain.entry.tiers.every((tier) => tier.attribute?.kind === "GENERATED" && tier.reachedCandidateReady), "B2 quantizes the CLEANED candidate inputs and reaches CANDIDATE_READY");
  for (const entry of casesOfKind(logical, "B1_CLEANUP")) assert.equal(entry.sourceSha256, entry.sourceSha256AfterMeasurement, `${entry.caseId}: source immutable`);
});

void test("run-twice: the completeness logical evidence is identical across two independent runs (same host, same Node, same build)", async () => {
  const first = await sharedEvidence();
  const second = await measureOnce();
  assert.equal(sha256OfCanonicalJson(second), sha256OfCanonicalJson(first));
  assert.equal(renderCompletenessMarkdown(second), renderCompletenessMarkdown(first));
});

// ---------------------------------------------------------------------------
// Additive recipe extension: legacy tier requests are unchanged.
// ---------------------------------------------------------------------------

const SOURCE = { assetId: "asset-completeness-recipe-test#m0p0", sourceDigest: "0".repeat(64) };
const TARGET = { meshIndex: 0, primitiveIndex: 0 } as const;
const tier = (slot: TierRequest["tier"], extra: Partial<TierRequest> = {}): TierRequest => ({ tier: slot, targetTriangleCount: 10, targetError: 1, ...extra });

void test("recipes: a legacy tier request builds a legacy ladder (no cleanup, no attributes, NOT_REQUESTED binding); the B extensions only take effect when asked for", () => {
  const toolchain = buildCompletenessToolchain();
  const legacy = assembleHarnessLadder({ source: SOURCE, runId: "rsp6gb-recipe-test", target: TARGET, tiers: [tier("Conservative"), tier("Balanced"), tier("Aggressive")], toolchain });
  assert.equal(legacy.anyAssetSafeCleanup, false);
  assert.equal(legacy.anyAttributes, false);
  assert.equal(legacy.anyPrecisionRequested, false);
  assert.ok(legacy.ladder.tiers.every((entry) => !("assetSafeCleanupRequested" in entry)));
  assert.ok(Object.values(legacy.bindings).every((binding) => binding.kind === "NOT_REQUESTED"));

  const extended = assembleHarnessLadder({
    source: SOURCE,
    runId: "rsp6gb-recipe-test",
    target: TARGET,
    tiers: [tier("Conservative", { assetSafeCleanup: true }), tier("Balanced", { attributes: { normalLevels: 64, texcoord: { step: 0.01, sets: [0] } } }), tier("Aggressive", { precisionStep: 0.5 })],
    toolchain,
  });
  assert.equal(extended.anyAssetSafeCleanup, true);
  assert.equal(extended.anyAttributes, true);
  assert.equal(extended.anyPrecisionRequested, true);
  assert.equal(extended.ladder.tiers[0]?.assetSafeCleanupRequested, true);
  assert.equal(extended.bindings.Conservative.kind, "NOT_REQUESTED", "cleanup alone never makes a Geometry Precision binding REQUESTED");
  const balanced = extended.bindings.Balanced;
  assert.equal(balanced.kind, "REQUESTED");
  if (balanced.kind === "REQUESTED") {
    assert.deepEqual(balanced.intent.attributePolicy?.normal, { kind: "QUANTIZE", levels: 64 });
    assert.deepEqual(balanced.intent.attributePolicy?.texcoord, { kind: "QUANTIZE", step: 0.01, sets: [0] });
    assert.deepEqual(balanced.intent.positionPolicy, { kind: "NONE" }, "an attribute-only tier gets an explicit position NONE operation");
  }
  const aggressive = extended.bindings.Aggressive;
  assert.equal(aggressive.kind, "REQUESTED");
  if (aggressive.kind === "REQUESTED") assert.equal(aggressive.intent.attributePolicy, undefined, "a position-only tier requests no attributes");
});

void test("toolchains: the RSP-6G-A harness toolchain is unchanged (no B capability); the completeness toolchain adds exactly the two RSP-6G-B capabilities under a distinct identity", () => {
  const legacy = buildHarnessToolchain();
  const completeness = buildCompletenessToolchain();
  const cleanupCapability = cleanupOperation.ASSET_SAFE_CLEANUP_OPERATION_CAPABILITY;
  const attributeCapability = attributeOperation.QUANTIZE_GEOMETRY_ATTRIBUTES_CAPABILITY;
  assert.equal(legacy.manifest.capabilities.has(cleanupCapability), false);
  assert.equal(legacy.manifest.capabilities.has(attributeCapability), false);
  assert.equal(completeness.manifest.capabilities.has(cleanupCapability), true);
  assert.equal(completeness.manifest.capabilities.has(attributeCapability), true);
  assert.deepEqual([...completeness.manifest.capabilities.keys()].filter((key) => !legacy.manifest.capabilities.has(key)).sort(), [attributeCapability, cleanupCapability].sort());
  assert.notEqual(String(completeness.identity), String(legacy.identity));
});
