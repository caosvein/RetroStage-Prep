/**
 * Test category: unit tests for the PURE core of the RSP-6G-D budget-independence proof (D11): per-tier comparison, case / run verdicts, catalog-number
 * digest, evidence guard, and the budget profiles. No worker runs here (the real-worker proof is `d-budget-independence.test.ts`).
 */
import assert from "node:assert/strict";
import { test } from "node:test";
import { geometry } from "./built-packages.ts";
import {
  buildCaseEvidence,
  buildTierComparison,
  catalogNumbersDigest,
  compareBudgetObservations,
  countTierComparisons,
  D_BUDGET_INDEPENDENCE_VERSION,
  readBudgetIndependenceEvidence,
  rederiveBudgetCaseEvidence,
  resolvedNumbersDigest,
  resolveBudgetCaseVerdict,
  resolveBudgetSummaryVerdict,
  summarizeBudgetIndependence,
  type DBudgetObservation,
} from "./d-budget-compare.ts";
import { budgetProfileA, budgetProfileB, budgetVariantA, budgetVariantB } from "./d-budget-independence.ts";
import { NOT_MEASURED } from "./harness-version.ts";
import { INSUFFICIENT_EVIDENCE, NEW_IDENTITY_ISSUE } from "./measure-budget-independence.ts";

function observation(overrides: Partial<DBudgetObservation> = {}): DBudgetObservation {
  return {
    jobState: "CANDIDATE_OUTCOME",
    candidateKind: "GENERATED",
    recipeHash: "rh-1",
    logicalOutputIdentity: "loi-1",
    topologyLogicalOutputIdentity: "tloi-1",
    precisionLogicalOutputIdentity: "ploi-1",
    topologyIndicesSha256: "ti-1",
    finalIndicesSha256: "fi-1",
    finalPositionsSha256: "fp-1",
    tangentsSha256: null,
    dataSha256: "data-1",
    outputSha256: "out-1",
    preservationSha256: "pres-1",
    ...overrides,
  };
}

const failed = (overrides: Partial<DBudgetObservation> = {}): DBudgetObservation =>
  observation({ jobState: "TIMED_OUT", candidateKind: "NOT_APPLICABLE", topologyLogicalOutputIdentity: null, precisionLogicalOutputIdentity: null, topologyIndicesSha256: null, finalIndicesSha256: null, finalPositionsSha256: null, dataSha256: null, outputSha256: null, preservationSha256: null, ...overrides });

const tier = (name: string, a: DBudgetObservation | null, b: DBudgetObservation | null) => buildTierComparison({ tier: name, targetTriangleCount: 100, targetError: 0.01, budgetA: a, budgetB: b });

const caseOf = (tiers: ReturnType<typeof tier>[], skipReason: string | null = null) =>
  buildCaseEvidence({ caseId: "BI-T", fixtureId: "F", role: "STATIC_PROP", relevance: "MID_VIEW", precisionLevel: "PRECISION_HIGH", skipReason, resolved: null, resolvedNumbersDigest: null, tiers });

void test("BC1: identical observations under both budgets MATCH and the case is INDEPENDENT", () => {
  const entry = caseOf([tier("Conservative", observation(), observation()), tier("Balanced", observation(), observation()), tier("Aggressive", observation(), observation())]);
  assert.deepEqual(entry.tiers.map((row) => row.status), ["MATCH", "MATCH", "MATCH"]);
  assert.equal(entry.comparedTierCount, 3);
  assert.equal(entry.mismatchCount, 0);
  assert.equal(entry.verdict, "INDEPENDENT");
  assert.equal(entry.tiers[0]?.preservationEvidenceEqual, true);
});

void test("BC2: any differing candidate digest is a MISMATCH and a NEW IDENTITY ISSUE, naming the field", () => {
  for (const field of ["topologyIndicesSha256", "finalIndicesSha256", "finalPositionsSha256", "tangentsSha256", "dataSha256", "outputSha256", "topologyLogicalOutputIdentity", "precisionLogicalOutputIdentity"] as const) {
    const changed = observation({ [field]: "changed" });
    const row = tier("Conservative", observation(), changed);
    assert.equal(row.status, "MISMATCH", field);
    assert.deepEqual(row.differingFields, [field]);
    assert.equal(caseOf([row]).verdict, NEW_IDENTITY_ISSUE, field);
  }
});

void test("BC3: a differing pre-run identity is a MISMATCH even when neither budget produced a candidate (a budget can never reach RecipeHash or LogicalOutputIdentity)", () => {
  for (const field of ["recipeHash", "logicalOutputIdentity"] as const) {
    const row = tier("Aggressive", failed(), failed({ [field]: "changed" }));
    assert.equal(row.status, "MISMATCH", field);
    assert.deepEqual(row.differingFields, [field]);
    assert.equal(caseOf([row]).verdict, NEW_IDENTITY_ISSUE, field);
  }
  // Both succeeded and the pre-run identity differs: reported together with the output fields that differ.
  const both = tier("Balanced", observation(), observation({ recipeHash: "other", outputSha256: "other" }));
  assert.deepEqual(both.differingFields, ["recipeHash", "outputSha256"]);
});

void test("BC4: success under one budget only is ONE_SIDED and INSUFFICIENT_EVIDENCE, never a match", () => {
  const aOnly = tier("Conservative", observation(), failed());
  const bOnly = tier("Conservative", failed(), observation());
  assert.equal(aOnly.status, "ONE_SIDED");
  assert.equal(bOnly.status, "ONE_SIDED");
  assert.equal(caseOf([aOnly, tier("Balanced", observation(), observation())]).verdict, INSUFFICIENT_EVIDENCE);
  assert.equal(countTierComparisons([aOnly]).comparedTierCount, 0);
});

void test("BC5: no compared pair is INSUFFICIENT_EVIDENCE (no evidence is not evidence of independence)", () => {
  const neither = tier("Conservative", failed(), failed());
  assert.equal(neither.status, "NOT_COMPARED");
  assert.equal(caseOf([neither]).verdict, INSUFFICIENT_EVIDENCE);
  assert.equal(caseOf([]).verdict, INSUFFICIENT_EVIDENCE);
  assert.equal(caseOf([], "DF1_Conservative_NO_REDUCTION_NEEDED").status, "SKIPPED");
  assert.equal(caseOf([tier("Conservative", null, null)]).verdict, INSUFFICIENT_EVIDENCE);
});

void test("BC6: preservation evidence is compared and reported but never decides the verdict", () => {
  const row = tier("Conservative", observation(), observation({ preservationSha256: "different-evidence" }));
  assert.equal(row.status, "MATCH");
  assert.equal(row.preservationEvidenceEqual, false);
  assert.equal(caseOf([row]).verdict, "INDEPENDENT");
});

void test("BC7: a mismatch outranks a one-sided tier in the same case; one match plus one one-sided tier is not independence", () => {
  const mismatch = tier("Conservative", observation(), observation({ dataSha256: "x" }));
  const oneSided = tier("Balanced", observation(), failed());
  assert.equal(caseOf([mismatch, oneSided]).verdict, NEW_IDENTITY_ISSUE);
  assert.equal(caseOf([tier("Aggressive", observation(), observation()), oneSided]).verdict, INSUFFICIENT_EVIDENCE);
});

void test("BC8: the case verdict rule rejects inconsistent counts", () => {
  assert.throws(() => resolveBudgetCaseVerdict({ comparedTierCount: -1, mismatchCount: 0, oneSidedCount: 0 }), RangeError);
  assert.throws(() => resolveBudgetCaseVerdict({ comparedTierCount: 1.5, mismatchCount: 0, oneSidedCount: 0 }), RangeError);
  assert.equal(resolveBudgetCaseVerdict({ comparedTierCount: 3, mismatchCount: 0, oneSidedCount: 0 }), "INDEPENDENT");
  assert.equal(resolveBudgetCaseVerdict({ comparedTierCount: 0, mismatchCount: 0, oneSidedCount: 0 }), INSUFFICIENT_EVIDENCE);
});

void test("BC9: the run verdict: empty is NOT_MEASURED, any NEW IDENTITY ISSUE wins, all INDEPENDENT with comparisons is INDEPENDENT, anything else is INSUFFICIENT_EVIDENCE", () => {
  assert.equal(resolveBudgetSummaryVerdict([]), NOT_MEASURED);
  assert.equal(resolveBudgetSummaryVerdict([{ verdict: "INDEPENDENT", comparedTierCount: 3 }, { verdict: NEW_IDENTITY_ISSUE, comparedTierCount: 3 }]), NEW_IDENTITY_ISSUE);
  assert.equal(resolveBudgetSummaryVerdict([{ verdict: "INDEPENDENT", comparedTierCount: 3 }, { verdict: "INDEPENDENT", comparedTierCount: 1 }]), "INDEPENDENT");
  assert.equal(resolveBudgetSummaryVerdict([{ verdict: "INDEPENDENT", comparedTierCount: 3 }, { verdict: INSUFFICIENT_EVIDENCE, comparedTierCount: 0 }]), INSUFFICIENT_EVIDENCE);
  assert.equal(resolveBudgetSummaryVerdict([{ verdict: "INDEPENDENT", comparedTierCount: 0 }]), INSUFFICIENT_EVIDENCE);
});

void test("BC10: the summary sums the case counts, carries the rule and both profiles, and round-trips through JSON into the evidence guard", () => {
  const good = caseOf([tier("Conservative", observation(), observation()), tier("Balanced", observation(), observation())]);
  const bad = caseOf([tier("Conservative", observation(), observation({ finalPositionsSha256: "x" }))]);
  const summary = summarizeBudgetIndependence({ profiles: { A: budgetProfileA(budgetVariantA({ triangleCount: 12, vertexCount: 12 })), B: budgetProfileB() }, catalogNumbersDigest: "digest", cases: [good, bad] });
  assert.equal(summary.version, D_BUDGET_INDEPENDENCE_VERSION);
  assert.equal(summary.comparedTierCount, 3);
  assert.equal(summary.mismatchCount, 1);
  assert.equal(summary.oneSidedCount, 0);
  assert.equal(summary.verdict, NEW_IDENTITY_ISSUE);
  assert.match(summary.rule, /NEW IDENTITY ISSUE/);
  const roundTripped = readBudgetIndependenceEvidence(JSON.parse(JSON.stringify(summary)));
  assert.notEqual(roundTripped, null);
  assert.equal(roundTripped?.catalogNumbersDigest, "digest");
});

void test("BC11: the evidence guard rejects absent, wrong-version and malformed blocks", () => {
  assert.equal(readBudgetIndependenceEvidence(null), null);
  assert.equal(readBudgetIndependenceEvidence(undefined), null);
  assert.equal(readBudgetIndependenceEvidence("x"), null);
  assert.equal(readBudgetIndependenceEvidence({ version: "other", catalogNumbersDigest: "d", cases: [], verdict: "INDEPENDENT", comparedTierCount: 0, mismatchCount: 0, oneSidedCount: 0 }), null);
  assert.equal(readBudgetIndependenceEvidence({ version: D_BUDGET_INDEPENDENCE_VERSION, cases: [], verdict: "INDEPENDENT" }), null);
});

void test("BC12: the catalog-number digest covers the numbers only: a label / evidence-digest change keeps it, a changed value changes it", () => {
  const catalog = geometry.GEOMETRY_POLICY_CATALOG_V1;
  const base = catalogNumbersDigest(catalog);
  assert.match(base, /^[0-9a-f]{64}$/);
  assert.equal(catalogNumbersDigest(catalog), base, "deterministic");
  assert.equal(catalogNumbersDigest({ ...catalog, evidenceDigest: "a-different-evidence-digest", statusLabel: catalog.statusLabel }), base, "an evidence digest is a label, not a number");
  const family = catalog.families.find((candidate) => candidate.family === "retention");
  assert.ok(family !== undefined);
  const first = family.entries[0];
  assert.ok(first !== undefined && typeof first.value === "number");
  const edited = { ...catalog, families: catalog.families.map((candidate) => (candidate.family === "retention" ? { ...candidate, entries: candidate.entries.map((entry, index) => (index === 0 ? { ...entry, value: (first.value as number) + 0.01 } : entry)) } : candidate)) };
  assert.notEqual(catalogNumbersDigest(edited), base);
});

void test("BC13: a resolution's number digest is independent of every catalog label", () => {
  const catalog = geometry.GEOMETRY_POLICY_CATALOG_V1;
  const request = { role: "STATIC_PROP" as const, relevance: "MID_VIEW" as const, precisionLevel: "PRECISION_HIGH" as const, preparedBounds: { min: [-1, -1, -1] as const, max: [1, 1, 1] as const }, preparedTriangleCount: 5000, attributePresence: { normal: true, texcoordSet0: true } };
  const a = geometry.resolveGeometryPolicy(request, catalog);
  const b = geometry.resolveGeometryPolicy(request, { ...catalog, evidenceDigest: "another-label" });
  assert.equal(a.kind, "RESOLVED");
  assert.equal(b.kind, "RESOLVED");
  if (a.kind !== "RESOLVED" || b.kind !== "RESOLVED") return;
  assert.equal(resolvedNumbersDigest(a.resolution), resolvedNumbersDigest(b.resolution));
  assert.notEqual(a.resolution.catalogEvidenceDigest, b.resolution.catalogEvidenceDigest, "the label differs");
});

void test("BC14: budget B is strictly larger than budget A in every dimension that can be larger, and keeps the recorded-evidence caps equal", () => {
  const counts = { triangleCount: 5000, vertexCount: 2600 };
  const a = budgetVariantA(counts);
  const b = budgetVariantB(counts);
  assert.ok(b.timeoutMsPerJob > a.timeoutMsPerJob);
  assert.ok(b.domain.maxInputTriangleCount > a.domain.maxInputTriangleCount);
  assert.ok(b.domain.maxInputVertexCount > a.domain.maxInputVertexCount);
  assert.ok(b.preservation.maxInputTriangleCount > a.preservation.maxInputTriangleCount);
  assert.ok(b.preservation.maxProtectedEdgeCount > a.preservation.maxProtectedEdgeCount);
  assert.ok(b.preservation.maxReferenceViewCount > a.preservation.maxReferenceViewCount);
  assert.ok(b.preservation.maxRasterWidth > a.preservation.maxRasterWidth);
  assert.ok(b.preservation.maxRasterHeight > a.preservation.maxRasterHeight);
  assert.ok(b.preservation.maxTotalRasterPixels > a.preservation.maxTotalRasterPixels);
  assert.ok(b.preservation.maxAttributeScalarCount > a.preservation.maxAttributeScalarCount);
  assert.ok(b.preservation.maxEdgeRecordsForPreservationAnalysis > a.preservation.maxEdgeRecordsForPreservationAnalysis);
  assert.ok(b.basis.maxAggregatePositionVertexCount > a.basis.maxAggregatePositionVertexCount);
  assert.ok(b.quantization.maxScalarCount > a.quantization.maxScalarCount);
  assert.ok(b.quantization.maxOutputBufferBytes > a.quantization.maxOutputBufferBytes);
  assert.ok(b.tangent.maxTriangleCount > a.tangent.maxTriangleCount);
  assert.ok(b.deepAnalysis.maxTriangleCountForDeepTopologyAnalysis > a.deepAnalysis.maxTriangleCountForDeepTopologyAnalysis);
  assert.ok(b.deepAnalysis.maxCumulativeTriangleCountForDeepTopologyAnalysisPerSource > a.deepAnalysis.maxCumulativeTriangleCountForDeepTopologyAnalysisPerSource);
  assert.equal(b.preservation.maxReportedMissingEdgeLocations, a.preservation.maxReportedMissingEdgeLocations);
  assert.equal(b.preservation.maxReportedThinRegionLocations, a.preservation.maxReportedThinRegionLocations);
  // The recorded profiles describe the same two variants.
  const profileA = budgetProfileA(a);
  const profileB = budgetProfileB();
  assert.equal(profileA.maxRasterEdge, a.preservation.maxRasterWidth);
  assert.equal(profileB.maxRasterEdge, b.preservation.maxRasterWidth);
  assert.equal(profileB.maxTotalRasterPixels, b.preservation.maxTotalRasterPixels);
  assert.equal(profileB.timeoutMsPerJob, b.timeoutMsPerJob);
  assert.ok(profileB.countFactor > profileA.countFactor);
});

void test("BC15: observations compare field-by-field without reading anything but the observation (pure and symmetric)", () => {
  const a = observation();
  const b = observation({ dataSha256: "z" });
  assert.deepEqual(compareBudgetObservations(a, b).differingFields, compareBudgetObservations(b, a).differingFields);
  assert.equal(compareBudgetObservations(null, null).status, "NOT_COMPARED");
  assert.equal(compareBudgetObservations(a, null).status, "ONE_SIDED");
});

void test("BC16: re-deriving a recorded case recomputes every status, count and verdict from the observations alone (a hand-edited status or verdict cannot survive)", () => {
  const honest = caseOf([tier("Conservative", observation(), observation()), tier("Balanced", observation(), observation()), tier("Aggressive", observation(), observation())]);
  assert.deepEqual(rederiveBudgetCaseEvidence(honest), honest, "an honest case re-derives to itself");

  const forged = JSON.parse(JSON.stringify(honest)) as { verdict: string; mismatchCount: number; tiers: { status: string; budgetB: DBudgetObservation }[] };
  const second = forged.tiers[1];
  assert.ok(second !== undefined);
  second.budgetB = { ...second.budgetB, finalPositionsSha256: "tampered" };
  const rederived = rederiveBudgetCaseEvidence(forged as unknown as typeof honest);
  assert.equal(forged.verdict, "INDEPENDENT", "the forged document still claims independence");
  assert.equal(forged.tiers[1]?.status, "MATCH", "and still claims a MATCH");
  assert.equal(rederived.tiers[1]?.status, "MISMATCH");
  assert.deepEqual(rederived.tiers[1]?.differingFields, ["finalPositionsSha256"]);
  assert.equal(rederived.mismatchCount, 1);
  assert.equal(rederived.verdict, NEW_IDENTITY_ISSUE);

  const skipped = caseOf([], "POLICY_RESOLUTION_INVALID_PRECISION_LEVEL");
  assert.deepEqual(rederiveBudgetCaseEvidence(skipped), skipped);
  assert.equal(skipped.status, "SKIPPED");
  assert.equal(skipped.verdict, INSUFFICIENT_EVIDENCE);
});
