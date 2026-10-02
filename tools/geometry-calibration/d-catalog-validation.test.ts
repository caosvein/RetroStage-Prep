/**
 * RSP-6G-D (D10): the committed Geometry Policy Catalog V1 validated against the committed calibration evidence (the corpus measurements), read back through
 * the REAL resolver, plus proof that the validation itself is not vacuous: each class of defect it guards against is injected into a copy of the catalog (or
 * the evidence) and must turn the verdict INVALID with a problem of the matching section.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

import { geometry } from "./built-packages.ts";
import { D_EVIDENCE_FILE_NAME } from "./d-cli.ts";
import { D_CATALOG_VALIDATION_VERSION, expectedCatalogParameterIds, expectedCatalogParameterIdsFromToolsBuilder, validateCatalogAgainstCorpus, type DCatalogValidationReport } from "./d-catalog-validation.ts";
import type { DCalibrationEvidence } from "./d-evidence.ts";

const here = dirname(fileURLToPath(import.meta.url));
const evidence = JSON.parse(readFileSync(join(here, D_EVIDENCE_FILE_NAME), "utf8")) as DCalibrationEvidence;
const catalog = geometry.GEOMETRY_POLICY_CATALOG_V1;

type MutableEntry = { -readonly [K in keyof geometry.GeometryPolicyCatalogEntry]: geometry.GeometryPolicyCatalogEntry[K] };
type MutableFamily = Omit<{ -readonly [K in keyof geometry.GeometryPolicyCatalogFamily]: geometry.GeometryPolicyCatalogFamily[K] }, "entries"> & { entries: MutableEntry[] };
type MutableCatalog = Omit<{ -readonly [K in keyof geometry.GeometryPolicyCatalog]: geometry.GeometryPolicyCatalog[K] }, "families"> & { families: MutableFamily[] };

/** A deep, mutable copy of the catalog (the exported one is never touched). */
function cloneCatalog(): MutableCatalog {
  return JSON.parse(JSON.stringify(catalog)) as MutableCatalog;
}
function entryOf(copy: MutableCatalog, parameterId: string): MutableEntry {
  for (const family of copy.families) {
    const found = family.entries.find((entry) => entry.parameterId === parameterId);
    if (found !== undefined) return found;
  }
  throw new Error(`no catalog entry ${parameterId}`);
}
const id = geometry.geometryPolicyParameterId;
const validate = (copy: geometry.GeometryPolicyCatalog = catalog, document: DCalibrationEvidence = evidence): DCatalogValidationReport => validateCatalogAgainstCorpus({ evidence: document, catalog: copy });
const hasProblem = (report: DCatalogValidationReport, section: string): boolean => report.problems.some((problem) => problem.startsWith(`${section}:`));

const valid = validate();

void test("CV1: the committed catalog validates against the committed corpus evidence", () => {
  assert.equal(valid.validationVersion, D_CATALOG_VALIDATION_VERSION);
  assert.deepEqual(valid.problems, []);
  assert.equal(valid.verdict, "VALID");
  assert.equal(valid.evidenceDigest, evidence.logicalDigest);
  assert.equal(valid.catalogEvidenceDigest, evidence.logicalDigest);
});

void test("CV2: the catalog holds exactly the expected parameter grid, once each, and the evidence maps one-to-one onto it", () => {
  const expected = expectedCatalogParameterIds();
  assert.equal(new Set(expected).size, expected.length, "the expected grid has no duplicate identifier");
  assert.deepEqual(expectedCatalogParameterIdsFromToolsBuilder(), expected, "the tools' identifier builder and the geometry package's builder agree id for id");
  assert.equal(valid.completeness.expectedCount, expected.length);
  assert.equal(valid.completeness.catalogCount, expected.length);
  assert.equal(valid.completeness.evidenceCount, expected.length);
  assert.deepEqual(valid.completeness.missingFromCatalog, []);
  assert.deepEqual(valid.completeness.unexpectedInCatalog, []);
  assert.deepEqual(valid.completeness.duplicatesInCatalog, []);
  assert.deepEqual(valid.completeness.evidenceMismatches, []);
});

void test("CV3: every benign gate measurement of every fixture is within the limit the real resolver emits, and the resolver's count limits are re-derivable", () => {
  assert.ok(valid.gateCoverage.cellChecks > 0, "the corpus yielded gate-coverage checks");
  assert.equal(valid.gateCoverage.cellChecks, valid.unspecified.benignFlagged.measureChecks);
  assert.deepEqual(valid.gateCoverage.violations, []);
  assert.deepEqual(valid.gateCoverage.limitMismatches, []);
  // 2 roles x 3 levels x 3 relevances x 2 attribute-limit families
  assert.equal(valid.attributeCoverage.cellChecks, 36);
  assert.deepEqual(valid.attributeCoverage.violations, []);
  assert.deepEqual(valid.attributeCoverage.resolverMismatches, []);
});

void test("CV4: monotonicity is re-proved from the catalog values alone and UNSPECIFIED is exactly the most conservative of what it stands for", () => {
  assert.ok(valid.monotonicity.checks > 500, `monotonicity checks: ${String(valid.monotonicity.checks)}`);
  assert.deepEqual(valid.monotonicity.violations, []);
  assert.ok(valid.unspecified.equalityChecks > 200);
  assert.deepEqual(valid.unspecified.equalityViolations, []);
  assert.ok(valid.unspecified.resolverChecks > 1000);
  assert.deepEqual(valid.unspecified.resolverLoosenings, [], "the resolver never loosens a limit for an unknown role or relevance");
});

void test("CV5: the UNSPECIFIED price is reported, not hidden: a stricter limit flags some benign measurements, never fewer than the explicit limits do", () => {
  const flagged = valid.unspecified.benignFlagged;
  assert.ok(flagged.flaggedByBothUnspecified >= flagged.flaggedByUnspecifiedRole);
  assert.ok(flagged.flaggedByBothUnspecified >= flagged.flaggedByUnspecifiedRelevance);
  assert.ok(flagged.flaggedByBothUnspecified <= flagged.measureChecks);
});

void test("CV6: every number the resolver emits has a catalog entry with a full provenance record, and equal requests resolve equally", () => {
  assert.ok(valid.provenance.numbersChecked > 100);
  assert.deepEqual(valid.provenance.problems, []);
  assert.equal(valid.determinism.mismatches, 0);
  assert.ok(valid.determinism.requests > 0);
});

void test("CV7: every damaging control is re-evaluated through the real resolver; the recorded verdicts agree and no damaging control is a potential gate gap", () => {
  assert.ok(valid.controls.total > 0);
  assert.deepEqual(valid.controls.verdictMismatches, []);
  assert.deepEqual(valid.controls.potentialGateGaps, []);
  const reevaluated = Object.values(valid.controls.reevaluatedByVerdict).reduce((sum, count) => sum + count, 0);
  assert.equal(reevaluated, valid.controls.total, "every control was re-evaluated");
});

void test("CV8: the validation is deterministic", () => {
  assert.equal(JSON.stringify(validate()), JSON.stringify(valid));
});

// ---------------------------------------------------------------------------
// The validation is not vacuous: injected defects are caught
// ---------------------------------------------------------------------------

void test("CV9: a gate limit below its benign maximum is caught (gate coverage)", () => {
  const copy = cloneCatalog();
  const target = entryOf(copy, id("gateLimit.LOST_SILHOUETTE_RATIO", "STATIC_PROP", "Balanced", "MID_VIEW"));
  target.value = 0;
  const report = validate(copy);
  assert.equal(report.verdict, "INVALID");
  assert.ok(report.gateCoverage.violations.length > 0 || report.gateCoverage.limitMismatches.length > 0);
  assert.ok(hasProblem(report, "gateCoverage"));
});

void test("CV10: a tier that becomes MORE conservative toward the aggressive end is caught (monotonicity)", () => {
  const copy = cloneCatalog();
  entryOf(copy, id("retention", "STATIC_PROP", "Conservative", "CLOSE_VIEW")).value = 0.05;
  entryOf(copy, id("retention", "STATIC_PROP", "Aggressive", "CLOSE_VIEW")).value = 0.95;
  const report = validate(copy);
  assert.equal(report.verdict, "INVALID");
  assert.ok(hasProblem(report, "monotonicity"));
});

void test("CV11: a precision level that becomes finer toward COARSE is caught (precision monotonicity: position step)", () => {
  const copy = cloneCatalog();
  entryOf(copy, id("precision.POSITION", "ENVIRONMENT_MODULE", "PRECISION_HIGH", "CLOSE_VIEW")).value = 0.5;
  entryOf(copy, id("precision.POSITION", "ENVIRONMENT_MODULE", "PRECISION_COARSE", "CLOSE_VIEW")).value = 0.0001;
  const report = validate(copy);
  assert.equal(report.verdict, "INVALID");
  assert.ok(hasProblem(report, "monotonicity"));
});

void test("CV12: an UNSPECIFIED role or relevance that is LESS conservative than the explicit ones is caught", () => {
  const looseRole = cloneCatalog();
  entryOf(looseRole, id("retention", "UNSPECIFIED", "Balanced", "MID_VIEW")).value = 0.05;
  const roleReport = validate(looseRole);
  assert.equal(roleReport.verdict, "INVALID");
  assert.ok(hasProblem(roleReport, "unspecified"));

  const looseRelevance = cloneCatalog();
  entryOf(looseRelevance, id("gateLimit.SILHOUETTE_XOR_OVER_UNION", "STATIC_PROP", "Balanced", "UNSPECIFIED")).value = 1;
  const relevanceReport = validate(looseRelevance);
  assert.equal(relevanceReport.verdict, "INVALID");
  assert.ok(hasProblem(relevanceReport, "unspecified"));
});

void test("CV13: a missing, duplicated, unexpected or valueless-but-CALIBRATED entry is caught (completeness / vocabulary)", () => {
  const missing = cloneCatalog();
  const family = missing.families.find((candidate) => candidate.family === "retention");
  assert.ok(family !== undefined);
  family.entries.pop();
  assert.ok(hasProblem(validate(missing), "completeness"));

  const duplicated = cloneCatalog();
  const first = duplicated.families[0];
  assert.ok(first !== undefined && first.entries[0] !== undefined);
  first.entries.push({ ...first.entries[0] });
  assert.ok(hasProblem(validate(duplicated), "completeness"));

  const valueless = cloneCatalog();
  const target = entryOf(valueless, id("targetError", "STATIC_PROP", "Balanced", "MID_VIEW"));
  target.value = null;
  target.status = "CALIBRATED";
  const valuelessReport = validate(valueless);
  assert.equal(valuelessReport.verdict, "INVALID");
  assert.ok(hasProblem(valuelessReport, "vocabulary"));
});

void test("CV14: loosening the Aggressive gate limits until a damaging control stops firing is caught (controls re-evaluated through the resolver)", () => {
  const copy = cloneCatalog();
  for (const family of copy.families) {
    if (!family.family.startsWith("gateLimit.")) continue;
    for (const entry of family.entries) {
      if (entry.context === "Aggressive" && typeof entry.value === "number" && !family.family.includes("QUANTIZATION") && !family.family.includes("UV_DEGENERACY")) entry.value = family.units === "RATIO" ? 1 : family.units === "COUNT_ABSOLUTE" ? 4096 : 1;
    }
  }
  const report = validate(copy);
  assert.equal(report.verdict, "INVALID");
  assert.ok(report.controls.verdictMismatches.length > 0, "a control the evidence says fires no longer does");
});

void test("CV15: a catalog that carries the wrong evidence digest, or evidence that no longer matches the catalog, is caught", () => {
  const wrongDigest = cloneCatalog();
  wrongDigest.evidenceDigest = "0".repeat(64);
  assert.ok(hasProblem(validate(wrongDigest), "completeness"));

  const changedValue = JSON.parse(JSON.stringify(evidence)) as { parameters: { parameterId: string; value: unknown }[] };
  const parameter = changedValue.parameters.find((candidate) => candidate.parameterId === id("retention", "STATIC_PROP", "Balanced", "MID_VIEW"));
  assert.ok(parameter !== undefined);
  parameter.value = 0.123456;
  const report = validate(catalog, changedValue as unknown as DCalibrationEvidence);
  assert.ok(report.completeness.evidenceMismatches.length > 0);
  assert.equal(report.verdict, "INVALID");
});

void test("CV16: an attribute limit below its benign maximum is caught (attribute coverage)", () => {
  const copy = cloneCatalog();
  entryOf(copy, id("gateLimit.NORMAL_QUANTIZATION_DEVIATION", "STATIC_PROP", "PRECISION_HIGH", "CLOSE_VIEW")).value = 0;
  const report = validate(copy);
  assert.equal(report.verdict, "INVALID");
  assert.ok(hasProblem(report, "attributeCoverage"));
});

// ---------------------------------------------------------------------------------------------------------------------------------------------------
// D11: the budget-independence block of the evidence is validated, re-derived and tied to the shipped catalog numbers
// ---------------------------------------------------------------------------------------------------------------------------------------------------

interface MutableTier {
  status: string;
  budgetA: { outputSha256: string | null; dataSha256: string | null } | null;
  budgetB: { outputSha256: string | null; dataSha256: string | null } | null;
}
interface MutableBudgetEvidence {
  verdict: string;
  comparedTierCount: number;
  mismatchCount: number;
  oneSidedCount: number;
  catalogNumbersDigest: string;
  cases: { verdict: string; status: string; tiers: MutableTier[] }[];
}
const cloneEvidence = (): DCalibrationEvidence & { budgetIndependence: MutableBudgetEvidence } => JSON.parse(JSON.stringify(evidence)) as DCalibrationEvidence & { budgetIndependence: MutableBudgetEvidence };

void test("CV17: the evidence carries an INDEPENDENT real-worker budget-independence block, tied to the numbers of the shipped catalog", () => {
  const block = valid.budgetIndependence;
  assert.equal(block.present, true);
  assert.equal(block.verdict, "INDEPENDENT");
  assert.ok(block.caseCount >= 5, "the proof covers both roles, UNSPECIFIED and every precision level");
  assert.ok(block.comparedTierCount >= 3 * block.caseCount, "every case compared its full three-tier ladder");
  assert.equal(block.mismatchCount, 0);
  assert.equal(block.oneSidedCount, 0);
  assert.deepEqual(block.skippedCases, []);
  assert.equal(block.catalogNumbersMatch, true);
  assert.equal(block.provenCatalogNumbersDigest, block.shippedCatalogNumbersDigest);
});

void test("CV18: evidence without a budget-independence block is INVALID (no evidence is not evidence of independence)", () => {
  const stripped = cloneEvidence() as unknown as { budgetIndependence: unknown };
  stripped.budgetIndependence = null;
  const report = validate(catalog, stripped as unknown as DCalibrationEvidence);
  assert.equal(report.budgetIndependence.present, false);
  assert.equal(report.verdict, "INVALID");
  assert.ok(hasProblem(report, "budgetIndependence"));
});

void test("CV19: a tampered tier observation cannot hide behind a recorded MATCH or INDEPENDENT verdict (everything is re-derived from the observations)", () => {
  const tampered = cloneEvidence();
  const tier = tampered.budgetIndependence.cases[0]?.tiers[0];
  assert.ok(tier !== undefined && tier.budgetB !== null);
  tier.budgetB.dataSha256 = "f".repeat(64);
  const report = validate(catalog, tampered);
  assert.equal(report.verdict, "INVALID");
  assert.equal(report.budgetIndependence.verdict, "NEW IDENTITY ISSUE");
  assert.ok(report.budgetIndependence.mismatchCount > 0);
  assert.ok(report.problems.some((problem) => /budgetIndependence:.*NEW IDENTITY ISSUE/.test(problem)));

  const oneSided = cloneEvidence();
  const victim = oneSided.budgetIndependence.cases[0]?.tiers[0];
  assert.ok(victim !== undefined && victim.budgetB !== null);
  victim.budgetB.outputSha256 = null;
  const oneSidedReport = validate(catalog, oneSided);
  assert.equal(oneSidedReport.verdict, "INVALID");
  assert.equal(oneSidedReport.budgetIndependence.verdict, "INSUFFICIENT_EVIDENCE");
  assert.ok(oneSidedReport.budgetIndependence.oneSidedCount > 0);
});

void test("CV20: a catalog whose numbers differ from the numbers the proof ran through is caught (the proof must run on the numbers that ship)", () => {
  const copy = cloneCatalog();
  const entry = entryOf(copy, id("gateLimit.LOST_SILHOUETTE_RATIO", "STATIC_PROP", "Conservative", "MID_VIEW"));
  assert.equal(typeof entry.value, "number");
  entry.value = (entry.value as number) + 0.000001;
  const report = validate(copy);
  assert.equal(report.budgetIndependence.catalogNumbersMatch, false);
  assert.notEqual(report.budgetIndependence.provenCatalogNumbersDigest, report.budgetIndependence.shippedCatalogNumbersDigest);
  assert.equal(report.verdict, "INVALID");
  assert.ok(hasProblem(report, "budgetIndependence"));
});
