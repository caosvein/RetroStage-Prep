/**
 * RSP-6G-D: the declared (not calibrated) policy records.
 */
import assert from "node:assert/strict";
import test from "node:test";

import { geometry } from "./built-packages.ts";
import { D_DECLARED_INCOMPLETE_EVIDENCE_ACTION, D_DECLARED_ON_VIOLATION, D_DECLARED_VERSION, deriveDeclaredPolicyRecords } from "./d-declared.ts";

void test("DD1: the declared records are exactly the two vocabulary choices, review-class and fail-closed", () => {
  const records = deriveDeclaredPolicyRecords();
  assert.equal(D_DECLARED_VERSION, "rsp6gd.declaredPolicy.v1");
  assert.deepEqual(
    records.map((record) => [record.family, record.value]),
    [
      ["gatePolicy.onViolation", "REVIEW_REQUIRED"],
      ["gatePolicy.incompleteEvidenceAction", "REVIEW_REQUIRED"],
    ],
  );
  assert.equal(D_DECLARED_ON_VIOLATION, "REVIEW_REQUIRED");
  assert.equal(D_DECLARED_INCOMPLETE_EVIDENCE_ACTION, "REVIEW_REQUIRED");
  // fail-closed: never IGNORE, never WARN
  for (const record of records) {
    assert.notEqual(record.value, "IGNORE");
    assert.notEqual(record.value, "WARN");
  }
});

void test("DD2: the declared records never claim to be calibrated and carry full provenance", () => {
  for (const record of deriveDeclaredPolicyRecords()) {
    assert.notEqual(record.status, "CALIBRATED");
    assert.equal(record.status, "UNCHANGED_FROM_EXISTING_WITH_EVIDENCE");
    assert.equal(record.derivation, "DECLARED_NOT_CALIBRATED");
    assert.equal(record.units, "ENUM");
    assert.equal(record.role, null);
    assert.equal(record.relevance, null);
    assert.equal(record.parameterId, geometry.geometryPolicyParameterId(record.family));
    assert.match(record.measurementDigest, /^[0-9a-f]{64}$/);
    assert.equal(record.selectionRule, "rsp6g.geometryCalibrationSelection.v1#declaredNotCalibrated");
    assert.ok(record.limitation !== null && record.limitation.startsWith("declared, not calibrated"));
    assert.equal(record.selectedCandidate, record.value);
    assert.deepEqual(record.testedCandidateValues, []);
  }
});

void test("DD3: the declared records are deterministic", () => {
  assert.deepEqual(deriveDeclaredPolicyRecords(), deriveDeclaredPolicyRecords());
});
