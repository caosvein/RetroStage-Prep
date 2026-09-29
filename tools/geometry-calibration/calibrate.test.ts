/**
 * Test category: the measurement pipeline end to end (M1-M9) on a small,
 * representative corpus subset with REAL worker jobs, plus run-twice
 * equality of the logical evidence.
 */
import assert from "node:assert/strict";
import { test } from "node:test";

import { HARNESS_RUN_ID, calibrate, type CalibrateOptions } from "./calibrate.ts";
import { buildCorpusAsset, findCorpusEntry } from "./corpus.ts";
import { createHarnessRunner } from "./jobs.ts";
import { measureAssetTarget, type MeasureContext } from "./measure-asset.ts";
import { buildHarnessToolchain } from "./recipes.ts";
import { CORPUS_NOT_GOLDEN_STATEMENT, NOT_MEASURED, TEST_GRID_NOT_PRODUCT_STATEMENT, TIMING_DIAGNOSTIC_STATEMENT } from "./harness-version.ts";
import { retentionToTarget, stepFractionToAbsolute } from "./grid.ts";
import { compareLogicalEvidence, logicalDigest, projectLogicalEvidence, renderMarkdown, type CalibrationReport } from "./report.ts";

const SUBSET: CalibrateOptions = {
  profile: "smoke",
  heavy: false,
  entryIds: [
    "L0-lowpoly-sphere-64",
    "L0-quad-2",
    "L0-skinned-sphere",
    "L0-morph-sphere",
    "L0-shared-accessors-two-meshes",
    "L0-storage-normal-float32",
    "L0-storage-uv0-unorm8",
    "L0-storage-normal-snorm8",
  ],
};

let first: Promise<CalibrationReport> | undefined;
function firstRun(): Promise<CalibrationReport> {
  first ??= calibrate(SUBSET);
  return first;
}

void test("normal mode runs M1-M8 and reports M9 as NOT_RUN (heavy mode is opt-in)", async () => {
  const report = await firstRun();
  assert.equal(report.logical.mode, "NORMAL");
  assert.equal(report.logical.m9.state, "NOT_RUN");
  assert.ok(report.logical.assets.length > 0);
  assert.ok(report.logical.m5BlockedClasses.length === 2);
  assert.ok(report.logical.m6Integrity.length === 1);
  assert.ok(report.logical.m7BudgetIndependence.length === 1, "only the sphere-64 entry of this subset has the M7 role");
  assert.ok(report.logical.m8AttributeStorage.rows.length > 0);
});

void test("M1: the ladder fills all three slots with GENERATED candidates whose sizes never grow and whose targets follow the DF-1 seam", async () => {
  const { logical } = await firstRun();
  const sphere = logical.assets.find((asset) => asset.assetId === "L0-lowpoly-sphere-64");
  assert.ok(sphere !== undefined);
  assert.equal(sphere.inspection.eligibilityStatus, "ELIGIBLE");
  const run = sphere.runs.find((entry) => entry.familyId === "topology-loose" && entry.eligibilityMode === "HONEST");
  assert.equal(run?.status, "RAN");
  const tiers = run?.ladder?.tiers ?? [];
  assert.equal(tiers.length, 3);
  assert.deepEqual(
    tiers.map((tier) => tier.request.requestedTargetTriangleCount),
    [0.75, 0.5, 0.25].map((fraction) => retentionToTarget(fraction, 64)),
  );
  const counts = tiers.map((tier) => tier.topology?.candidateTriangleCount ?? -1);
  assert.ok(counts.every((count) => count > 0));
  assert.ok((counts[0] ?? 0) >= (counts[1] ?? 0) && (counts[1] ?? 0) >= (counts[2] ?? 0), `sizes ${counts.join(",")}`);
  for (const tier of tiers) assert.equal(tier.candidateKind, "GENERATED");
});

void test("M2: position precision records the requested absolute step, the basis and the measured displacement", async () => {
  const { logical } = await firstRun();
  const sphere = logical.assets.find((asset) => asset.assetId === "L0-lowpoly-sphere-64");
  const run = sphere?.runs.find((entry) => entry.familyId === "precision-only" && entry.eligibilityMode === "HONEST");
  const tiers = run?.ladder?.tiers ?? [];
  assert.equal(tiers.length, 3);
  const diagonal = sphere?.boundsDiagonal ?? 0;
  tiers.forEach((tier, index) => {
    assert.equal(tier.request.requestedPositionStep, stepFractionToAbsolute([0.0005, 0.002, 0.008][index] ?? 1, diagonal));
    assert.ok(tier.precision !== null, `tier ${String(index)} has precision evidence`);
    assert.ok((tier.precision?.maxPositionDisplacement ?? -1) >= 0);
  });
  const displacement = tiers.map((tier) => tier.precision?.maxPositionDisplacement ?? 0);
  assert.ok(displacement[2] !== undefined && displacement[0] !== undefined && displacement[2] >= displacement[0], "a 16x coarser step never displaces less at the maximum");
});

void test("M3: preservation evidence exists per view for the harness-built views", async () => {
  const { logical } = await firstRun();
  const sphere = logical.assets.find((asset) => asset.assetId === "L0-lowpoly-sphere-64");
  const run = sphere?.runs.find((entry) => entry.familyId === "topology-loose" && entry.eligibilityMode === "HONEST");
  for (const tier of run?.ladder?.tiers ?? []) {
    assert.ok(tier.preservation !== null);
    assert.equal(tier.preservation?.views.length, 4);
    assert.ok(tier.preservation?.overallStatus !== null);
    assert.ok((tier.preservation?.worstXorOverUnion ?? -1) >= 0);
  }
});

void test("M4: inspection and prepared triangle counts agree where nothing was cleaned up", async () => {
  const { logical } = await firstRun();
  const sphere = logical.assets.find((asset) => asset.assetId === "L0-lowpoly-sphere-64");
  assert.equal(sphere?.df1.inspectionTriangleCount, 64);
  assert.equal(sphere?.df1.preparedTriangleCount, 64);
  assert.equal(sphere?.df1.differ, false);
  assert.equal(logical.summary.df1TargetsWithDifferingCounts, logical.assets.filter((asset) => asset.df1.differ === true).length);
});

void test("M4: the counts diverge exactly where technical cleanup removed triangles (degenerate triangles: 14 inspected, 12 prepared)", async () => {
  const ctx: MeasureContext = { runner: createHarnessRunner(), toolchain: buildHarnessToolchain(), runId: HARNESS_RUN_ID, profile: "standard", familyIds: ["topology-loose"] };
  const asset = buildCorpusAsset(findCorpusEntry("L0-degenerate-triangles-cube"));
  const target = asset.entry.targets[0];
  assert.ok(target !== undefined);
  const measurement = await measureAssetTarget(ctx, asset, target, () => asset.digest);
  assert.deepEqual(measurement.logical.df1, { inspectionTriangleCount: 14, preparedTriangleCount: 12, differ: true });
  const prepared = measurement.logical.preparation[measurement.logical.preparation.length - 1];
  assert.equal(prepared?.triangleCountBefore, 14);
  assert.equal(prepared?.triangleCountAfter, 12);
  assert.equal(prepared?.countsChangedOnlyDueToTechnicalCleanup, true);
  assert.equal(measurement.logical.sourceSha256, measurement.logical.sourceSha256AfterMeasurement);
});

void test("M4 cost: the diagnostic half carries preparation and ladder timings, labelled diagnostic, never in the logical half", async () => {
  const report = await firstRun();
  const sphere = report.diagnostic.assets.find((asset) => asset.assetId === "L0-lowpoly-sphere-64");
  assert.equal(sphere?.preparationMsSamples.length, 3);
  assert.ok((sphere?.preparationMsMedian ?? 0) > 0);
  assert.ok(sphere?.runs.some((run) => (run.ladderToPreparationRatio ?? 0) > 0));
  assert.equal(report.diagnostic.timingStatement, TIMING_DIAGNOSTIC_STATEMENT);
  assert.doesNotMatch(JSON.stringify(report.logical), /preparationMs|inspectionMs|wallMs|ladderToPreparationRatio/);
});

void test("M5: skinned and morph primitives never reach Stage 40 on the honest path (the regression guard), and the forced-eligibility probe is labelled as a finding", async () => {
  const { logical } = await firstRun();
  assert.equal(logical.summary.blockedClassesReachedStage40, false);
  for (const entry of logical.m5BlockedClasses) {
    assert.equal(entry.summary.honestEligibilityStatus, "BLOCKED");
    assert.equal(entry.summary.honestPathBlocked, true);
    assert.equal(entry.summary.honestPathReachedStage40, false);
    assert.equal(entry.summary.honestPathGeneratedCandidate, false);
  }
  assert.equal(logical.summary.blockedClassesReachedStage40UnderAssertedProbe, logical.m5BlockedClasses.some((entry) => entry.summary.assertedProbeReachedStage40));
});

void test("M6: sources are unchanged, shared accessors are untouched and results do not depend on target order or sharing", async () => {
  const { logical } = await firstRun();
  const integrity = logical.m6Integrity[0];
  assert.equal(logical.summary.allSourcesUnchanged, true);
  assert.equal(integrity?.sourcesUnchanged, true);
  assert.equal(integrity?.resourceBytesIntact, true);
  assert.equal(integrity?.orderIndependent, true);
  assert.equal(integrity?.sharedEqualsDuplicatedData, true);
  assert.equal(integrity?.everyTargetProducedOutput, true);
  assert.ok((integrity?.duplicatedAccessorCount ?? 0) > (integrity?.sharedAccessorCount ?? 0));
  assert.equal(integrity?.inWorkerAccessorStateAfterApply, NOT_MEASURED);
  assert.equal(integrity?.sharedSourceSha256, integrity?.sharedSourceSha256After);
});

void test("M7: a successful candidate does not depend on execution budgets, and INDEPENDENT rests on REAL comparisons (a failure here is a NEW IDENTITY ISSUE stop)", async () => {
  const { logical } = await firstRun();
  const entry = logical.m7BudgetIndependence[0];
  assert.ok(entry !== undefined);
  assert.equal(entry.verdict, "INDEPENDENT");
  assert.ok(entry.comparedTierCount > 0, "INDEPENDENT is only valid when at least one successful cross-budget comparison occurred");
  assert.equal(entry.candidateOutputIndependent, true, "true (not null): outputs were actually compared and matched");
  assert.equal(entry.preservationEvidenceIndependent, true);
  assert.equal(logical.summary.budgetIndependenceVerdict, "INDEPENDENT");
  assert.ok(entry.variants.length >= 3);
  const reference = entry.variants[0];
  assert.ok(reference?.tiers.some((tier) => tier.outputSha256 !== null), "the reference variant produced real candidate outputs");
  assert.ok(
    entry.variants.slice(1).every((variant) => variant.tiers.some((tier) => tier.outputSha256 !== null)),
    "every compared variant produced real candidate outputs, so the count is not fabricated coverage",
  );
});

void test("a subset with NO M7 fixture (real run) reports the M7 verdict NOT_MEASURED, never INDEPENDENT", async () => {
  const report = await calibrate({ profile: "smoke", heavy: false, entryIds: ["L0-cube-shared-corners-12"] });
  assert.ok(report.logical.assets.length > 0, "the subset really measured something (M1-M4), it just contains no M7 fixture");
  assert.equal(report.logical.m7BudgetIndependence.length, 0);
  assert.equal(report.logical.summary.budgetIndependenceVerdict, NOT_MEASURED);
  assert.notEqual(report.logical.summary.budgetIndependenceVerdict, "INDEPENDENT");
  const markdown = renderMarkdown(report);
  assert.ok(markdown.includes("| budget independence (M7) | NOT_MEASURED |"), "the summary table says NOT_MEASURED");
  assert.ok(markdown.includes("no M7 fixture was part of this run"), "the M7 section says nothing was measured");
});

void test("M8: normalized-integer storage decodes like the float32 control, and the validator facts are recorded against the pinned validator", async () => {
  const { logical } = await firstRun();
  const audit = logical.m8AttributeStorage;
  assert.match(audit.validatorPackage, /gltf-validator@/);
  const row = (id: string) => audit.rows.find((entry) => entry.assetId === id);
  assert.equal(row("L0-storage-normal-float32")?.validator.errorCount, 0);
  assert.equal(row("L0-storage-uv0-unorm8")?.validator.errorCount, 0, "UNORM8 TEXCOORD is core glTF 2.0");
  assert.ok((row("L0-storage-normal-snorm8")?.validator.errorCount ?? 0) > 0, "SNORM8 NORMAL needs KHR_mesh_quantization");
  for (const id of ["L0-storage-uv0-unorm8", "L0-storage-normal-snorm8"]) {
    assert.equal(row(id)?.topologyMatchesDecodedFloat32Control, true, `${id}: production must decode normalized storage like the spec`);
  }
  const declared = audit.rows.filter((entry) => entry.variant === "KHR_MESH_QUANTIZATION_USED_AND_REQUIRED");
  assert.ok(declared.length > 0);
  for (const entry of declared) assert.equal(entry.inspection.state, "BLOCKED_MISSING_REQUIRED_EXTENSION");
});

void test("the report states what it is and what it is not", async () => {
  const report = await firstRun();
  assert.equal(report.logical.corpusStatement, CORPUS_NOT_GOLDEN_STATEMENT);
  assert.equal(report.logical.testGridStatement, TEST_GRID_NOT_PRODUCT_STATEMENT);
  const markdown = renderMarkdown(report);
  for (const expected of [CORPUS_NOT_GOLDEN_STATEMENT, TEST_GRID_NOT_PRODUCT_STATEMENT, TIMING_DIAGNOSTIC_STATEMENT, "NOT_MEASURED", "## Environment", process.version, "## M7 execution-budget independence"]) {
    assert.ok(markdown.includes(expected), `markdown lacks "${expected}"`);
  }
});

void test("run-twice equality: two independent runs are logically equal and differ only in diagnostics", async () => {
  const a = await firstRun();
  const b = await calibrate(SUBSET);
  const comparison = compareLogicalEvidence(a, b);
  assert.equal(comparison.logicalEqual, true, `first difference at ${String(comparison.firstDifference)}`);
  assert.equal(comparison.digestA, logicalDigest(projectLogicalEvidence(a)));
  assert.notEqual(JSON.stringify(a.diagnostic.assets), JSON.stringify(b.diagnostic.assets), "timings are measured, not copied");
});
