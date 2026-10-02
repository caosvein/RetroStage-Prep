/**
 * RSP-6G-D: the pure Markdown renderer of the calibration evidence.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

import { D_EVIDENCE_FILE_NAME } from "./d-cli.ts";
import type { DCalibrationEvidence, DParameterRecord } from "./d-evidence.ts";
import { formatValue, matrixCell, renderCalibrationMarkdown } from "./d-report.ts";

const record = (overrides: Partial<DParameterRecord>): DParameterRecord => ({
  parameterId: "rsp6g.geometry.retention.STATIC_PROP.Balanced.MID_VIEW",
  family: "retention",
  role: "STATIC_PROP",
  relevance: "MID_VIEW",
  context: "Balanced",
  value: 0.5,
  units: "RATIO",
  status: "CALIBRATED",
  derivation: "MEASURED",
  fixtureIds: [],
  bindingFixtureIds: [],
  testedCandidateValues: [],
  selectedCandidate: 0.5,
  selectionRule: "rsp6g.geometryCalibrationSelection.v1#retention",
  measurementDigest: "0".repeat(64),
  limitation: null,
  ...overrides,
});

void test("RP1: formatValue renders NONE for null and trims float noise", () => {
  assert.equal(formatValue(null), "NONE");
  assert.equal(formatValue(undefined), "NONE");
  assert.equal(formatValue(3), "3");
  assert.equal(formatValue(0.1 + 0.2), "0.3");
  assert.equal(formatValue(true), "true");
  assert.equal(formatValue("REVIEW_REQUIRED"), "REVIEW_REQUIRED");
});

void test("RP2: matrixCell marks status and derivation honestly", () => {
  assert.equal(matrixCell(record({})), "0.5");
  assert.equal(matrixCell(record({ status: "INSUFFICIENT_EVIDENCE" })), "0.5(IE)");
  assert.equal(matrixCell(record({ status: "UNCHANGED_FROM_EXISTING_WITH_EVIDENCE" })), "0.5(UE)");
  assert.equal(matrixCell(record({ status: "REVIEW_REQUIRED" })), "0.5(RR)");
  assert.equal(matrixCell(record({ status: "NOT_APPLICABLE" })), "n/a");
  assert.equal(matrixCell(record({ value: null, status: "NONE_WITH_EVIDENCE" })), "NONE");
  assert.equal(matrixCell(record({ derivation: "MONOTONICITY_CLOSURE" })), "0.5*");
  assert.equal(matrixCell(record({ derivation: "UNSPECIFIED_MOST_CONSERVATIVE" })), "0.5^");
  assert.equal(matrixCell(record({ derivation: "BORROWED_FROM_MEASURED_ROLE" })), "0.5^");
});

const evidencePath = join(dirname(fileURLToPath(import.meta.url)), D_EVIDENCE_FILE_NAME);
const evidence = JSON.parse(readFileSync(evidencePath, "utf8")) as DCalibrationEvidence;

void test("RP3: the committed evidence renders deterministically in both detail levels, without placeholders", () => {
  for (const detail of ["SUMMARY", "FULL"] as const) {
    const first = renderCalibrationMarkdown(evidence, detail);
    const second = renderCalibrationMarkdown(evidence, detail);
    assert.equal(first, second);
    assert.ok(first.includes(evidence.logicalDigest));
    assert.ok(first.includes(evidence.catalogStatus));
    assert.doesNotMatch(first, /\bundefined\b|\bNaN\b|\[object Object\]/);
  }
});

void test("RP4: the report names every parameter family and every finding; FULL carries per-cell tested values", () => {
  const summary = renderCalibrationMarkdown(evidence, "SUMMARY");
  const full = renderCalibrationMarkdown(evidence, "FULL");
  assert.ok(full.length > summary.length);
  for (const family of new Set(evidence.parameters.map((parameter) => parameter.family))) {
    assert.ok(full.includes(family), `family ${family} missing from the report`);
  }
  for (const finding of evidence.findings) {
    assert.ok(full.includes(finding), `finding ${finding} missing from the report`);
  }
});

void test("RP5: the report renders the budget-independence block (verdict, both profiles, every case), and says NOT MEASURED when the evidence has none", () => {
  const full = renderCalibrationMarkdown(evidence, "FULL");
  assert.match(full, /## 12b Budget independence \(D11\)/);
  assert.match(full, /Verdict: \*\*INDEPENDENT\*\*/);
  const block = evidence.budgetIndependence as { cases: { caseId: string; fixtureId: string }[]; catalogNumbersDigest: string };
  assert.ok(block.cases.length >= 5);
  for (const entry of block.cases) assert.ok(full.includes(entry.caseId) && full.includes(entry.fixtureId), `case ${entry.caseId} missing from the report`);
  assert.ok(full.includes(block.catalogNumbersDigest));
  const without = renderCalibrationMarkdown({ ...evidence, budgetIndependence: null }, "SUMMARY");
  assert.match(without, /NOT MEASURED: this evidence carries no budget-independence block/);
  assert.doesNotMatch(without, /Verdict: \*\*/);
});

void test("RP6: the report renders the three CORR1 blocks (scale risk, admission subset semantics, information-budget coverage) and says NOT MEASURED when the evidence has none", () => {
  const full = renderCalibrationMarkdown(evidence, "FULL");
  assert.match(full, /## 12c Mesh-local precision scale risk \(CORR1, TEST_ONLY probe\)/);
  assert.match(full, /## 12d Heavy admission subset semantics \(CORR1\)/);
  assert.match(full, /## 12e Information-budget evidence coverage \(CORR1, diagnostic only\)/);
  assert.match(full, /SAME_MESH_MULTI_CONTEXT/);
  assert.match(full, /MESH_LOCAL_PRECISION_SCALE_REVIEW_REQUIRED/);
  assert.match(full, /FULL_SOURCE_EVIDENCE_BOUND_NOT_UNIVERSAL_IMPORT_CEILING/);
  assert.match(full, /CONTINUATION_DECISION_NOT_A_SAFETY_CLAIM/);
  assert.match(full, /diagnostic only -- no score, no ranking, no recommendation, no disposition/);
  const summary = renderCalibrationMarkdown(evidence, "SUMMARY");
  assert.ok(summary.length < full.length);
  assert.doesNotMatch(summary, /world amplification vs identity/, "the per-row scale table is FULL detail only");
  const without = renderCalibrationMarkdown({ ...evidence, scaleRiskCalibration: null, heavyAdmissionSubsetSemantics: null, informationBudgetEvidenceCoverage: null }, "FULL");
  assert.match(without, /NOT MEASURED: this evidence carries no scale-probe block/);
  assert.match(without, /NOT MEASURED: this evidence carries no admission-semantics block/);
  assert.match(without, /NOT MEASURED: this evidence carries no information-budget coverage block/);
  assert.doesNotMatch(without, /undefined|NaN|\[object Object\]/);
});
