/**
 * Test category: REAL-WORKER proof of RSP-6G-D budget independence (D11). A catalog-resolved ladder (the shipped Catalog V1 -> the real resolver -> the real
 * DF-1 resolver -> the real rig and full-coverage gate builders) runs through the real `ProcessingJobRunner` worker under budget A and a much larger,
 * still sufficient budget B. RecipeHash, LogicalOutputIdentity, every candidate data digest and the output SHA must be equal; an INSUFFICIENT budget must
 * yield missing evidence, never an identity claim. One small fixture keeps this inside the canonical test budget; the full six-case proof is the D
 * calibration run's evidence block (`geometry:calibration:d`).
 */
import assert from "node:assert/strict";
import { test } from "node:test";
import { geometry } from "./built-packages.ts";
import { catalogNumbersDigest, summarizeBudgetIndependence } from "./d-budget-compare.ts";
import { budgetProfileA, budgetProfileB, budgetVariantA, budgetVariantB, D_BUDGET_INDEPENDENCE_CASES, measureBudgetIndependence, type DBudgetCaseSpec } from "./d-budget-independence.ts";
import { D_MEASURE_RUN_ID } from "./d-measure-core.ts";
import { createHarnessRunner } from "./jobs.ts";
import type { MeasureContext } from "./measure-asset.ts";
import { INSUFFICIENT_EVIDENCE } from "./measure-budget-independence.ts";
import { buildPolicyMechanicsToolchain } from "./recipes.ts";

const ctx: MeasureContext = { runner: createHarnessRunner(), toolchain: buildPolicyMechanicsToolchain(), runId: D_MEASURE_RUN_ID, profile: "smoke" };
const catalog = geometry.GEOMETRY_POLICY_CATALOG_V1;

/** The tangent-regeneration proof case (352 triangles): small enough for the canonical suite, and it carries attribute quantization. */
const smallCase: DBudgetCaseSpec = (() => {
  const found = D_BUDGET_INDEPENDENCE_CASES.find((entry) => entry.fixtureId === "L0-normalmap-no-tangents-sphere");
  if (found === undefined) throw new Error("the declared proof cases must include the tangent-regeneration fixture");
  return found;
})();

void test("BW1: the declared proof cases cover both roles, UNSPECIFIED, every relevance, every precision level and PRECISION_NONE", () => {
  const roles = new Set(D_BUDGET_INDEPENDENCE_CASES.map((entry) => entry.role));
  const relevances = new Set(D_BUDGET_INDEPENDENCE_CASES.map((entry) => entry.relevance));
  const levels = new Set(D_BUDGET_INDEPENDENCE_CASES.map((entry) => entry.precisionLevel));
  for (const role of ["STATIC_PROP", "ENVIRONMENT_MODULE", "UNSPECIFIED"] as const) assert.ok(roles.has(role), role);
  for (const relevance of ["CLOSE_VIEW", "MID_VIEW", "DISTANT", "UNSPECIFIED"] as const) assert.ok(relevances.has(relevance), relevance);
  for (const level of ["PRECISION_NONE", "PRECISION_HIGH", "PRECISION_MEDIUM", "PRECISION_COARSE"] as const) assert.ok(levels.has(level), level);
  assert.equal(new Set(D_BUDGET_INDEPENDENCE_CASES.map((entry) => entry.caseId)).size, D_BUDGET_INDEPENDENCE_CASES.length, "unique case ids");
});

void test("BW2: a real-worker catalog-resolved ladder is INDEPENDENT of the execution budget (RecipeHash, LogicalOutputIdentity, candidate bytes and output SHA equal under A and a much larger B)", async () => {
  const evidence = await measureBudgetIndependence(ctx, { catalog, cases: [smallCase] });
  const entry = evidence.cases[0];
  assert.ok(entry !== undefined);
  assert.equal(entry.status, "COMPARED", entry.skipReason ?? "");
  assert.equal(entry.verdict, "INDEPENDENT");
  assert.equal(entry.comparedTierCount, 3);
  assert.equal(entry.mismatchCount, 0);
  assert.equal(entry.oneSidedCount, 0);
  assert.equal(evidence.verdict, "INDEPENDENT");
  assert.notEqual(entry.resolved, null);
  assert.equal(entry.resolved?.requestsQuantization, true, "the case exercises a real quantization request");

  // The ladder is a real ladder: three tiers, targets from DF-1 that never grow with the tier.
  assert.deepEqual(entry.tiers.map((row) => row.tier), ["Conservative", "Balanced", "Aggressive"]);
  const targets = entry.tiers.map((row) => row.targetTriangleCount);
  assert.ok(targets[0] !== undefined && targets[1] !== undefined && targets[2] !== undefined && targets[0] >= targets[1] && targets[1] >= targets[2], `targets ${targets.join(",")}`);

  for (const row of entry.tiers) {
    assert.equal(row.status, "MATCH", row.tier);
    assert.deepEqual(row.differingFields, [], row.tier);
    const a = row.budgetA;
    const b = row.budgetB;
    assert.ok(a !== null && b !== null);
    assert.equal(a.candidateKind, "GENERATED", row.tier);
    // Pre-run identities are equal and are real values.
    assert.ok(a.recipeHash.length > 0 && a.logicalOutputIdentity.length > 0);
    assert.equal(a.recipeHash, b.recipeHash);
    assert.equal(a.logicalOutputIdentity, b.logicalOutputIdentity);
    // Candidate bytes: every data digest, and the output SHA, equal and present.
    for (const field of ["topologyIndicesSha256", "finalIndicesSha256", "finalPositionsSha256", "dataSha256", "outputSha256", "topologyLogicalOutputIdentity", "precisionLogicalOutputIdentity"] as const) {
      assert.equal(a[field], b[field], `${row.tier} ${field}`);
    }
    assert.notEqual(a.outputSha256, null);
    assert.notEqual(a.topologyIndicesSha256, null);
    assert.equal(row.preservationEvidenceEqual, true, "the recorded preservation evidence is also equal");
  }
  // The three tiers are genuinely different candidates (the comparison is not vacuous).
  assert.equal(new Set(entry.tiers.map((row) => row.budgetA?.outputSha256)).size, 3);
});

void test("BW3: the proof's catalog-number digest is the digest of the catalog it resolved through, and both profiles are recorded", async () => {
  const evidence = await measureBudgetIndependence(ctx, { catalog, cases: [] });
  assert.equal(evidence.cases.length, 0);
  assert.equal(evidence.verdict, "NOT_MEASURED", "no case is not evidence");
  assert.equal(evidence.catalogNumbersDigest, catalogNumbersDigest(catalog));
  const small = budgetVariantA({ triangleCount: 12, vertexCount: 12 });
  assert.deepEqual(evidence.profiles.A, budgetProfileA(small));
  assert.deepEqual(evidence.profiles.B, budgetProfileB());
  assert.ok(evidence.profiles.B.countFactor > evidence.profiles.A.countFactor);
});

void test("BW4: an INSUFFICIENT budget A yields missing evidence (one-sided tiers, INSUFFICIENT_EVIDENCE), never independence and never a NEW IDENTITY ISSUE", async () => {
  const evidence = await measureBudgetIndependence(ctx, {
    catalog,
    cases: [smallCase],
    variants: { A: (counts) => ({ ...budgetVariantA(counts), domain: { maxInputVertexCount: 1, maxInputTriangleCount: 1 } }), B: budgetVariantB },
  });
  const entry = evidence.cases[0];
  assert.ok(entry !== undefined);
  assert.equal(entry.mismatchCount, 0, "a budget that is too small is not an identity defect");
  assert.equal(entry.comparedTierCount, 0, "nothing succeeded under the insufficient budget, so nothing was compared");
  assert.ok(entry.oneSidedCount > 0, "the larger budget still produced candidates");
  assert.equal(entry.verdict, INSUFFICIENT_EVIDENCE);
  assert.equal(evidence.verdict, INSUFFICIENT_EVIDENCE);
  for (const row of entry.tiers) assert.notEqual(row.status, "MATCH", row.tier);
});

void test("BW5: a case the catalog resolution cannot turn into a ladder is reported SKIPPED, and the run is then never INDEPENDENT", async () => {
  // The resolver refuses an unknown precision intent as a structured INVALID_REQUEST; the proof must report the case as SKIPPED with that reason and fabricate nothing.
  const evidence = await measureBudgetIndependence(ctx, { catalog, cases: [{ caseId: "BI-SKIP", fixtureId: "L0-cube-shared-corners-12", role: "STATIC_PROP", relevance: "CLOSE_VIEW", precisionLevel: "PRECISION_UNKNOWN" as never }] });
  const entry = evidence.cases[0];
  assert.ok(entry !== undefined);
  assert.equal(entry.status, "SKIPPED");
  assert.match(entry.skipReason ?? "", /^POLICY_RESOLUTION_INVALID_PRECISION_LEVEL$/);
  assert.equal(entry.tiers.length, 0);
  assert.equal(entry.verdict, INSUFFICIENT_EVIDENCE);
  assert.notEqual(evidence.verdict, "INDEPENDENT");
  assert.equal(summarizeBudgetIndependence({ profiles: evidence.profiles, catalogNumbersDigest: evidence.catalogNumbersDigest, cases: [] }).verdict, "NOT_MEASURED");
});
