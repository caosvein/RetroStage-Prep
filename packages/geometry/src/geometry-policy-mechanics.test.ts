/**
 * RSP-6G-C (C3) test groups FC (full-coverage gate-policy builder) and DV
 * (candidate-disposition vocabulary).
 *
 * Every numeric limit below is a `TEST_ONLY_*` value: RSP-6G-C defines no
 * product threshold, and none of these constants is exported or reused
 * outside this file.
 */
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { basename, join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

import {
  FULL_COVERAGE_BASE_GATE_KINDS,
  FULL_COVERAGE_GATE_POLICY_INVALID_CODES,
  FULL_COVERAGE_INCOMPLETE_EVIDENCE_ACTIONS,
  buildFullCoverageGatePolicy,
  findMissingRequiredGateCoverageKinds,
  findRequiredGateCoverageKinds,
  isFullCoverageIncompleteEvidenceAction,
  type FullCoverageConstraintValues,
  type FullCoverageGatePolicyRequest,
  type FullCoverageGatePolicyOutcome,
  type FullCoverageTierShape,
} from "./geometry-full-coverage-gate-policy.ts";
import {
  GEOMETRY_CANDIDATE_DISPOSITIONS,
  GEOMETRY_CANDIDATE_DISPOSITION_REASON_CODES,
  GEOMETRY_CANDIDATE_DISPOSITION_VERSION,
  GEOMETRY_DISPOSITION_RULES_VERSION,
  isGeometryCandidateDisposition,
  isGeometryCandidateDispositionReasonCode,
} from "./geometry-candidate-disposition-vocabulary.ts";
import {
  GEOMETRY_PRESERVATION_GATE_COVERAGE_KINDS,
  GEOMETRY_PRESERVATION_GATE_COVERAGE_POLICY_KEYS,
  type GeometryPreservationGateCoverageKind,
} from "./geometry-preservation-gate-coverage.ts";
import { GEOMETRY_PRESERVATION_GATE_DISPOSITION_PRECEDENCE, GEOMETRY_PRESERVATION_GATE_STATUSES } from "./geometry-preservation-types.ts";
import type { GeometryPreservationGatePolicy } from "./geometry-preservation-types.ts";
import { findGatePolicyInvalidity, findGatePolicySemanticInvalidity } from "./geometry-preservation-validation.ts";
import { GEOMETRY_ASSET_ROLES, GEOMETRY_RELEVANCE_HINTS } from "./geometry-policy-vocabulary.ts";

// ---------------------------------------------------------------------------
// TEST_ONLY limits and builders.
// ---------------------------------------------------------------------------

const TEST_ONLY_RATIO_LIMIT = 0.25;
const TEST_ONLY_COUNT_LIMIT = 3;
const TEST_ONLY_RADIAN_LIMIT = 0.05;

const TIER_BASE: FullCoverageTierShape = {
  protectUvSeams: true,
  referenceViewCount: 4,
  thinPartPolicyPresent: true,
  attributeQuantizationRequested: { normal: false, texcoord: false },
};
const TIER_NORMAL: FullCoverageTierShape = { ...TIER_BASE, attributeQuantizationRequested: { normal: true, texcoord: false } };
const TIER_UV: FullCoverageTierShape = { ...TIER_BASE, attributeQuantizationRequested: { normal: false, texcoord: true } };
const TIER_BOTH: FullCoverageTierShape = { ...TIER_BASE, attributeQuantizationRequested: { normal: true, texcoord: true } };

function constraintFor(kind: GeometryPreservationGateCoverageKind): { limit: number; onViolation: "BLOCKED" | "REVIEW_REQUIRED" } {
  switch (kind) {
    case "SILHOUETTE_XOR_OVER_UNION":
    case "LOST_SILHOUETTE_RATIO":
      return { limit: TEST_ONLY_RATIO_LIMIT, onViolation: "REVIEW_REQUIRED" };
    case "NORMAL_QUANTIZATION_DEVIATION":
      return { limit: TEST_ONLY_RADIAN_LIMIT, onViolation: "BLOCKED" };
    default:
      return { limit: TEST_ONLY_COUNT_LIMIT, onViolation: "BLOCKED" };
  }
}

function constraintsFor(kinds: readonly GeometryPreservationGateCoverageKind[]): FullCoverageConstraintValues {
  const values: FullCoverageConstraintValues = {};
  for (const kind of kinds) {
    values[kind] = constraintFor(kind);
  }
  return values;
}

function requestFor(tier: FullCoverageTierShape, overrides: Partial<FullCoverageGatePolicyRequest> = {}): FullCoverageGatePolicyRequest {
  return { tier, constraints: constraintsFor(findRequiredGateCoverageKinds(tier)), incompleteEvidenceAction: "REVIEW_REQUIRED", ...overrides };
}

function built(outcome: FullCoverageGatePolicyOutcome): Extract<FullCoverageGatePolicyOutcome, { kind: "BUILT" }> {
  assert.equal(outcome.kind, "BUILT", outcome.kind === "INVALID" ? `${outcome.code}: ${outcome.reason}` : "");
  if (outcome.kind !== "BUILT") throw new Error("unreachable");
  return outcome;
}

function refused(outcome: FullCoverageGatePolicyOutcome): Extract<FullCoverageGatePolicyOutcome, { kind: "INVALID" }> {
  assert.equal(outcome.kind, "INVALID");
  if (outcome.kind !== "INVALID") throw new Error("unreachable");
  return outcome;
}

// ---------------------------------------------------------------------------
// FC: full-coverage gate-policy builder.
// ---------------------------------------------------------------------------

void test("FC1: required kinds are the seven base kinds, plus NORMAL iff NORMAL is quantized, plus UV degeneracy iff TEXCOORD is quantized -- always in canonical order", () => {
  assert.deepEqual(findRequiredGateCoverageKinds(TIER_BASE), FULL_COVERAGE_BASE_GATE_KINDS);
  assert.equal(FULL_COVERAGE_BASE_GATE_KINDS.length, 7);
  assert.deepEqual(findRequiredGateCoverageKinds(TIER_NORMAL), [...FULL_COVERAGE_BASE_GATE_KINDS, "NORMAL_QUANTIZATION_DEVIATION"]);
  assert.deepEqual(findRequiredGateCoverageKinds(TIER_UV), [...FULL_COVERAGE_BASE_GATE_KINDS, "INTRODUCED_UV_DEGENERACY"]);
  assert.deepEqual(findRequiredGateCoverageKinds(TIER_BOTH), GEOMETRY_PRESERVATION_GATE_COVERAGE_KINDS);
  for (const kind of FULL_COVERAGE_BASE_GATE_KINDS) {
    assert.ok(GEOMETRY_PRESERVATION_GATE_COVERAGE_KINDS.includes(kind), `${kind} must be a real coverage kind`);
  }
});

void test("FC2: a fully-specified request BUILDS a policy that configures exactly the required kinds, in canonical key order, then incompleteEvidenceAction -- and passes the existing value and semantic validity", () => {
  for (const tier of [TIER_BASE, TIER_NORMAL, TIER_UV, TIER_BOTH]) {
    const outcome = built(buildFullCoverageGatePolicy(requestFor(tier)));
    const required = findRequiredGateCoverageKinds(tier);
    assert.deepEqual(outcome.requiredKinds, required);
    assert.deepEqual(Object.keys(outcome.gatePolicy), [...required.map((kind) => GEOMETRY_PRESERVATION_GATE_COVERAGE_POLICY_KEYS[kind]), "incompleteEvidenceAction"]);
    assert.equal(findGatePolicyInvalidity(outcome.gatePolicy), undefined);
    assert.equal(
      findGatePolicySemanticInvalidity(outcome.gatePolicy, tier.referenceViewCount, tier.thinPartPolicyPresent, tier.protectUvSeams, tier.attributeQuantizationRequested),
      undefined,
    );
    assert.deepEqual(findMissingRequiredGateCoverageKinds(outcome.gatePolicy, tier), [], "the builder's own output always has full coverage");
    assert.equal(outcome.gatePolicy.incompleteEvidenceAction, "REVIEW_REQUIRED");
  }
});

void test("FC3: the builder is pure and deterministic -- equal requests give byte-identical policies regardless of the insertion order of the constraints", () => {
  const forward = constraintsFor(findRequiredGateCoverageKinds(TIER_BOTH));
  const reversed = constraintsFor([...findRequiredGateCoverageKinds(TIER_BOTH)].reverse());
  const a = built(buildFullCoverageGatePolicy({ tier: TIER_BOTH, constraints: forward, incompleteEvidenceAction: "BLOCKED" }));
  const b = built(buildFullCoverageGatePolicy({ tier: TIER_BOTH, constraints: reversed, incompleteEvidenceAction: "BLOCKED" }));
  const c = built(buildFullCoverageGatePolicy({ tier: TIER_BOTH, constraints: forward, incompleteEvidenceAction: "BLOCKED" }));
  assert.equal(JSON.stringify(a.gatePolicy), JSON.stringify(b.gatePolicy));
  assert.equal(JSON.stringify(a.gatePolicy), JSON.stringify(c.gatePolicy));
});

void test("FC4: dropping ANY single required kind is refused by name -- the builder can never emit a partial policy (all nine kinds)", () => {
  for (const droppedKind of GEOMETRY_PRESERVATION_GATE_COVERAGE_KINDS) {
    const constraints = constraintsFor(GEOMETRY_PRESERVATION_GATE_COVERAGE_KINDS.filter((kind) => kind !== droppedKind));
    const outcome = refused(buildFullCoverageGatePolicy({ tier: TIER_BOTH, constraints, incompleteEvidenceAction: "REVIEW_REQUIRED" }));
    assert.equal(outcome.code, "MISSING_REQUIRED_CONSTRAINT", droppedKind);
    assert.deepEqual(outcome.kinds, [droppedKind]);
    assert.match(outcome.reason, new RegExp(droppedKind));
  }
  const empty = refused(buildFullCoverageGatePolicy({ tier: TIER_BASE, constraints: {}, incompleteEvidenceAction: "REVIEW_REQUIRED" }));
  assert.equal(empty.code, "MISSING_REQUIRED_CONSTRAINT");
  assert.deepEqual(empty.kinds, FULL_COVERAGE_BASE_GATE_KINDS, "with no constraints supplied, every required kind is named -- no product default fills the gap");
});

void test("FC5: a constraint for a kind the tier does not require (NORMAL/UV limit without that quantization) is REFUSED, never silently dropped", () => {
  const normalWithoutQuantization = refused(
    buildFullCoverageGatePolicy({ tier: TIER_BASE, constraints: constraintsFor([...FULL_COVERAGE_BASE_GATE_KINDS, "NORMAL_QUANTIZATION_DEVIATION"]), incompleteEvidenceAction: "REVIEW_REQUIRED" }),
  );
  assert.equal(normalWithoutQuantization.code, "CONSTRAINT_NOT_REQUIRED_FOR_TIER");
  assert.deepEqual(normalWithoutQuantization.kinds, ["NORMAL_QUANTIZATION_DEVIATION"]);
  const uvWithoutQuantization = refused(
    buildFullCoverageGatePolicy({ tier: TIER_NORMAL, constraints: constraintsFor(GEOMETRY_PRESERVATION_GATE_COVERAGE_KINDS), incompleteEvidenceAction: "REVIEW_REQUIRED" }),
  );
  assert.equal(uvWithoutQuantization.code, "CONSTRAINT_NOT_REQUIRED_FOR_TIER");
  assert.deepEqual(uvWithoutQuantization.kinds, ["INTRODUCED_UV_DEGENERACY"]);
});

void test("FC6: incompleteEvidenceAction must be review-class / fail-closed -- IGNORE, WARN, unknown strings and non-strings are all refused; the three allowed actions build", () => {
  assert.deepEqual([...FULL_COVERAGE_INCOMPLETE_EVIDENCE_ACTIONS], ["REVIEW_REQUIRED", "UNSAFE_TO_AUTO_TRANSLATE", "BLOCKED"]);
  for (const bad of ["IGNORE", "WARN", "", "READY", "ignore", undefined, null, 7] as const) {
    const outcome = refused(buildFullCoverageGatePolicy({ ...requestFor(TIER_BASE), incompleteEvidenceAction: bad as unknown as "BLOCKED" }));
    assert.equal(outcome.code, "INCOMPLETE_EVIDENCE_ACTION_NOT_FAIL_CLOSED", String(bad));
    assert.equal(isFullCoverageIncompleteEvidenceAction(bad), false);
  }
  for (const good of FULL_COVERAGE_INCOMPLETE_EVIDENCE_ACTIONS) {
    assert.equal(built(buildFullCoverageGatePolicy({ ...requestFor(TIER_BASE), incompleteEvidenceAction: good })).gatePolicy.incompleteEvidenceAction, good);
  }
});

void test("FC7: tier prerequisites are named refusals -- protectUvSeams must be true, at least one reference view, and a thinPartPolicy (the existing semantic validity is not relaxed)", () => {
  const noSeams = refused(buildFullCoverageGatePolicy(requestFor({ ...TIER_BASE, protectUvSeams: false })));
  assert.equal(noSeams.code, "UV_SEAM_PROTECTION_REQUIRED");
  assert.deepEqual(noSeams.kinds, ["MISSING_UV_SEAM_EDGES"]);
  for (const count of [0, -1, 1.5, Number.NaN]) {
    assert.equal(refused(buildFullCoverageGatePolicy(requestFor({ ...TIER_BASE, referenceViewCount: count }))).code, "REFERENCE_VIEW_REQUIRED", String(count));
  }
  const noThin = refused(buildFullCoverageGatePolicy(requestFor({ ...TIER_BASE, thinPartPolicyPresent: false })));
  assert.equal(noThin.code, "THIN_PART_POLICY_REQUIRED");
  assert.deepEqual(noThin.kinds, ["THIN_REGION_COMPONENTS"]);
});

void test("FC8: out-of-range constraint values are refused by the EXISTING validators (ratio > 1, non-integer/negative count, radians above PI, unknown onViolation)", () => {
  const cases: readonly { readonly kind: GeometryPreservationGateCoverageKind; readonly value: { limit: number; onViolation: string } }[] = [
    { kind: "SILHOUETTE_XOR_OVER_UNION", value: { limit: 1.5, onViolation: "BLOCKED" } },
    { kind: "LOST_SILHOUETTE_RATIO", value: { limit: -0.1, onViolation: "BLOCKED" } },
    { kind: "THIN_REGION_COMPONENTS", value: { limit: 1.5, onViolation: "BLOCKED" } },
    { kind: "MISSING_UV_SEAM_EDGES", value: { limit: -1, onViolation: "BLOCKED" } },
    { kind: "INTRODUCED_DEGENERACY", value: { limit: Number.NaN, onViolation: "BLOCKED" } },
    { kind: "COLLAPSED_PROTECTED_EDGES", value: { limit: 0, onViolation: "IGNORE" } },
    { kind: "NORMAL_QUANTIZATION_DEVIATION", value: { limit: Math.PI + 0.01, onViolation: "BLOCKED" } },
    { kind: "INTRODUCED_UV_DEGENERACY", value: { limit: 0.5, onViolation: "BLOCKED" } },
  ];
  for (const { kind, value } of cases) {
    const constraints: FullCoverageConstraintValues = { ...constraintsFor(GEOMETRY_PRESERVATION_GATE_COVERAGE_KINDS), [kind]: value as unknown as { limit: number; onViolation: "BLOCKED" } };
    const outcome = refused(buildFullCoverageGatePolicy({ tier: TIER_BOTH, constraints, incompleteEvidenceAction: "REVIEW_REQUIRED" }));
    assert.equal(outcome.code, "INVALID_CONSTRAINT_VALUE", kind);
  }
});

void test("FC9: an unknown constraint kind is refused, never ignored", () => {
  const constraints = { ...constraintsFor(FULL_COVERAGE_BASE_GATE_KINDS), MAXIMUM_FOO: { limit: 1, onViolation: "BLOCKED" } } as unknown as FullCoverageConstraintValues;
  const outcome = refused(buildFullCoverageGatePolicy({ tier: TIER_BASE, constraints, incompleteEvidenceAction: "REVIEW_REQUIRED" }));
  assert.equal(outcome.code, "UNKNOWN_CONSTRAINT_KIND");
  assert.match(outcome.reason, /MAXIMUM_FOO/);
});

void test("FC10: the refusal codes are a closed, unique set and every refusal the builder produces is one of them", () => {
  assert.equal(new Set(FULL_COVERAGE_GATE_POLICY_INVALID_CODES).size, FULL_COVERAGE_GATE_POLICY_INVALID_CODES.length);
  const produced = new Set<string>();
  produced.add(refused(buildFullCoverageGatePolicy({ ...requestFor(TIER_BASE), incompleteEvidenceAction: "IGNORE" as unknown as "BLOCKED" })).code);
  produced.add(refused(buildFullCoverageGatePolicy({ tier: TIER_BASE, constraints: { BOGUS: constraintFor("INTRODUCED_DEGENERACY") } as unknown as FullCoverageConstraintValues, incompleteEvidenceAction: "BLOCKED" })).code);
  produced.add(refused(buildFullCoverageGatePolicy(requestFor({ ...TIER_BASE, protectUvSeams: false }))).code);
  produced.add(refused(buildFullCoverageGatePolicy(requestFor({ ...TIER_BASE, referenceViewCount: 0 }))).code);
  produced.add(refused(buildFullCoverageGatePolicy(requestFor({ ...TIER_BASE, thinPartPolicyPresent: false }))).code);
  produced.add(refused(buildFullCoverageGatePolicy({ tier: TIER_BASE, constraints: {}, incompleteEvidenceAction: "BLOCKED" })).code);
  for (const code of produced) {
    assert.ok((FULL_COVERAGE_GATE_POLICY_INVALID_CODES as readonly string[]).includes(code), code);
  }
});

void test("FC11: the builder output is frozen (policy and every constraint) and the request is never mutated", () => {
  const request = requestFor(TIER_BOTH);
  const before = JSON.stringify(request);
  const outcome = built(buildFullCoverageGatePolicy(request));
  assert.equal(JSON.stringify(request), before);
  assert.ok(Object.isFrozen(outcome.gatePolicy));
  for (const kind of outcome.requiredKinds) {
    const constraint = outcome.gatePolicy[GEOMETRY_PRESERVATION_GATE_COVERAGE_POLICY_KEYS[kind]];
    assert.ok(constraint !== undefined && Object.isFrozen(constraint), kind);
  }
});

void test("FC12: a legacy PARTIAL gate policy stays valid under the legacy validators (nothing here tightens them) yet is visibly incomplete to findMissingRequiredGateCoverageKinds", () => {
  const legacy: GeometryPreservationGatePolicy = { maximumMissingUvSeamEdges: { limit: 0, onViolation: "BLOCKED" }, incompleteEvidenceAction: "IGNORE" };
  assert.equal(findGatePolicyInvalidity(legacy), undefined);
  assert.equal(findGatePolicySemanticInvalidity(legacy, 1, false, true), undefined);
  assert.equal(findGatePolicySemanticInvalidity({}, 0, false, false), undefined);
  assert.deepEqual(findMissingRequiredGateCoverageKinds(legacy, TIER_BASE), FULL_COVERAGE_BASE_GATE_KINDS.filter((kind) => kind !== "MISSING_UV_SEAM_EDGES"));
  assert.deepEqual(findMissingRequiredGateCoverageKinds({}, TIER_BASE), FULL_COVERAGE_BASE_GATE_KINDS);
});

void test("FC13: the builder source defines NO numeric threshold or preset -- every limit must come from the caller", () => {
  const source = readFileSync(fileURLToPath(new URL("./geometry-full-coverage-gate-policy.ts", import.meta.url)), "utf8");
  const code = source
    .split("\n")
    .filter((line) => !/^\s*(\/\/|\*|\/\*)/.test(line))
    .join("\n");
  assert.equal(/limit:\s*-?\d/.test(code), false, "no literal `limit: <number>` in the builder");
  assert.equal(/\b(PRESET|DEFAULT_LIMIT|DEFAULT_THRESHOLD|Conservative|Balanced|Aggressive)\b/.test(code), false);
});

// ---------------------------------------------------------------------------
// DV: candidate-disposition vocabulary.
// ---------------------------------------------------------------------------

void test("DV1: the vocabulary and rule-set version constants are exactly the reserved identities", () => {
  assert.equal(GEOMETRY_CANDIDATE_DISPOSITION_VERSION, "rsp6g.candidateDisposition.v1");
  // RSP-6G-E bumps the RULES version exactly once (v1 versioned only this vocabulary; v2 versions the E evaluator behavior). The vocabulary version is unchanged.
  assert.equal(GEOMETRY_DISPOSITION_RULES_VERSION, "rsp6g.dispositionRules.v2");
});

void test("DV2: the disposition set is the exact closed, unique, ordered list; the guard accepts exactly its members", () => {
  assert.deepEqual(
    [...GEOMETRY_CANDIDATE_DISPOSITIONS],
    ["NOT_EVALUATED", "NO_REDUCTION_NEEDED", "CANDIDATE_ABSENT", "INTEGRITY_REJECTED", "PRESERVATION_REJECTED", "EVIDENCE_INSUFFICIENT", "NEEDS_HUMAN_REVIEW", "RECOMMENDABLE"],
  );
  assert.equal(new Set(GEOMETRY_CANDIDATE_DISPOSITIONS).size, GEOMETRY_CANDIDATE_DISPOSITIONS.length);
  for (const disposition of GEOMETRY_CANDIDATE_DISPOSITIONS) assert.equal(isGeometryCandidateDisposition(disposition), true);
  for (const notADisposition of ["READY", "BLOCKED", "recommendable", "", undefined, null, 1]) assert.equal(isGeometryCandidateDisposition(notADisposition), false);
});

void test("DV3: the reason-code set contains at least the four reserved codes, is unique, and its guard is exact", () => {
  for (const code of ["NO_GATE_CONSTRAINTS_CONFIGURED", "INCOMPLETE_GATE_COVERAGE", "NO_PRESERVATION_EVALUATION", "PREPARED_BASIS_MISMATCH"]) {
    assert.ok((GEOMETRY_CANDIDATE_DISPOSITION_REASON_CODES as readonly string[]).includes(code), code);
    assert.equal(isGeometryCandidateDispositionReasonCode(code), true);
  }
  assert.equal(new Set(GEOMETRY_CANDIDATE_DISPOSITION_REASON_CODES).size, GEOMETRY_CANDIDATE_DISPOSITION_REASON_CODES.length);
  assert.equal(isGeometryCandidateDispositionReasonCode("NOT_A_REASON"), false);
});

void test("DV4: MECHANICAL -- the candidate-disposition vocabulary shares no value with gate statuses, gate violation dispositions, asset roles or relevance hints", () => {
  const dispositions = new Set<string>(GEOMETRY_CANDIDATE_DISPOSITIONS);
  const others: readonly (readonly string[])[] = [
    GEOMETRY_PRESERVATION_GATE_STATUSES,
    GEOMETRY_PRESERVATION_GATE_DISPOSITION_PRECEDENCE,
    GEOMETRY_ASSET_ROLES,
    GEOMETRY_RELEVANCE_HINTS,
  ];
  for (const vocabulary of others) {
    for (const value of vocabulary) {
      assert.equal(dispositions.has(value), false, `${value} must not be both a candidate disposition and another vocabulary's value`);
    }
  }
  const reasonCodes = new Set<string>(GEOMETRY_CANDIDATE_DISPOSITION_REASON_CODES);
  for (const value of GEOMETRY_CANDIDATE_DISPOSITIONS) assert.equal(reasonCodes.has(value), false, `${value} must not double as a reason code`);
  for (const value of GEOMETRY_PRESERVATION_GATE_STATUSES) assert.equal(reasonCodes.has(value), false);
});

/** Every `.ts`/`.mts`/`.mjs` source file under `directory` (non-recursive into node_modules/dist). */
function listSources(directory: string): string[] {
  const found: string[] = [];
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    if (entry.name === "node_modules" || entry.name === "dist") continue;
    const full = join(directory, entry.name);
    if (entry.isDirectory()) found.push(...listSources(full));
    else if (/\.(ts|mts|mjs)$/.test(entry.name)) found.push(full);
  }
  return found;
}

void test("DV5: MECHANICAL -- no evaluator, selector, recommender or adopter function exists in geometry, intake or the calibration harness (RSP-6G-E owns that behavior)", () => {
  const forbidden = /\b(evaluateCandidateDisposition|selectBestCandidate|recommendCandidate|autoChooseTier|adoptCandidate)\b/;
  const roots = [
    fileURLToPath(new URL(".", import.meta.url)),
    fileURLToPath(new URL("../../intake/src", import.meta.url)),
    fileURLToPath(new URL("../../../tools/geometry-calibration", import.meta.url)),
  ];
  const self = basename(fileURLToPath(import.meta.url));
  let scanned = 0;
  for (const root of roots) {
    for (const file of listSources(root)) {
      if (basename(file) === self) continue;
      scanned += 1;
      assert.equal(forbidden.test(readFileSync(file, "utf8")), false, `${file} must not define or reference a forbidden recommendation/adoption function name`);
    }
  }
  assert.ok(scanned > 50, "the scan must actually cover the source trees");
});
