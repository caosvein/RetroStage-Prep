/**
 * RSP-6G-D: the DECLARED (not calibrated) catalog entries. Two values of the catalog are choices of vocabulary, not measured numbers: what a violated gate
 * constraint is called, and what an incomplete-evidence gate does. Both are fail-closed review-class declarations that already hold throughout the
 * RSP-6G-A/B/C mechanics (every harness recipe and every test-only limit profile carries them); D records them with provenance so that EVERY catalog entry is
 * explained, and never presents them as calibrated.
 *
 * Pure: no clock, no I/O.
 */
import { sha256OfCanonicalJson } from "./canonical-json.ts";
import type { DParameterRecord } from "./d-evidence.ts";
import { parameterId } from "./d-protocol.ts";

export const D_DECLARED_VERSION = "rsp6gd.declaredPolicy.v1" as const;
/** The review-class disposition of a violated gate constraint (the value every RSP-6G-C recipe already carries). */
export const D_DECLARED_ON_VIOLATION = "REVIEW_REQUIRED" as const;
/** The fail-closed action of an incomplete-evidence gate (never IGNORE, never WARN). */
export const D_DECLARED_INCOMPLETE_EVIDENCE_ACTION = "REVIEW_REQUIRED" as const;

const RULE = "rsp6g.geometryCalibrationSelection.v1#declaredNotCalibrated";

export function deriveDeclaredPolicyRecords(): readonly DParameterRecord[] {
  const declaration = {
    version: D_DECLARED_VERSION,
    onViolation: D_DECLARED_ON_VIOLATION,
    incompleteEvidenceAction: D_DECLARED_INCOMPLETE_EVIDENCE_ACTION,
    basis: "the values every RSP-6G-A/B/C harness recipe and every test-only limit profile already carries; fail-closed and review-class; the meaning of a violating candidate's disposition belongs to RSP-6G-E",
  };
  const digest = sha256OfCanonicalJson(declaration);
  const record = (family: string, value: string, limitation: string): DParameterRecord => ({
    parameterId: parameterId(family),
    family,
    role: null,
    relevance: null,
    context: null,
    value,
    units: "ENUM",
    status: "UNCHANGED_FROM_EXISTING_WITH_EVIDENCE",
    derivation: "DECLARED_NOT_CALIBRATED",
    fixtureIds: [],
    bindingFixtureIds: [],
    testedCandidateValues: [],
    selectedCandidate: value,
    selectionRule: RULE,
    measurementDigest: digest,
    limitation,
  });
  return [
    record("gatePolicy.onViolation", D_DECLARED_ON_VIOLATION, "declared, not calibrated: a violated gate constraint is review-class; what that means for a candidate is RSP-6G-E's, not D's"),
    record("gatePolicy.incompleteEvidenceAction", D_DECLARED_INCOMPLETE_EVIDENCE_ACTION, "declared, not calibrated: incomplete gate evidence fails closed (REVIEW_REQUIRED); IGNORE and WARN are never used"),
  ];
}
