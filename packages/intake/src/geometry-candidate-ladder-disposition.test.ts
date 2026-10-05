/**
 * Test category: RSP-6G-E (Layer 1 -> Layer 2 assembly) -- the ladder of tier slots, each with its OWN disposition, and the explicit-intent suggestion over
 * them.
 *
 * LD1 per-slot standing is kept; LD2 intents (EXACT_TIER never substitutes, PREFER_PRESERVATION, PREFER_ECONOMY never picks an unsafe lowest count);
 * LD3 slots that need no reduction are never suggested; LD4 invalid ladders fail closed; LD5 input order never matters; LD6 ladder tier results become slot
 * runs; LD7 purity and plain data; LD8 no default intent exists.
 *
 * The outcome fixtures are synthetic and TEST_ONLY (they carry only the fields the adapter reads); the real worker path is exercised in
 * `geometry-candidate-disposition-integration.test.ts`.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { fileURLToPath } from "node:url";

import {
  CANDIDATE_LADDER_TIERS,
  GEOMETRY_POLICY_CATALOG_V1,
  GEOMETRY_PRESERVATION_GATE_COVERAGE_KINDS,
  GEOMETRY_SUGGESTION_CONTEXT_KEYS,
  findRequiredGateCoverageKinds,
  resolveGeometryPolicy,
  resolveGeometryTopologyTarget,
  type CandidateLadderTier,
  type GeometryCandidatePreservationEvaluation,
  type GeometryDispositionGateFacts,
  type GeometryPolicyResolution,
  type GeometryCandidateSuggestionOutcome,
  type GeometryPreparationResult,
  type GeometrySelectionIntent,
  type GeometryTargetResolutionRecord,
  type StaticGeometryCandidate,
} from "@retrostage-prep/geometry";

import { GEOMETRY_ADMISSION_VERSION, type GeometryAdmissionDecision } from "./geometry-admission-policy.ts";
import type { GeometryCandidateSlotInput, GeometrySlotRun } from "./geometry-candidate-disposition-adapter.ts";
import type { GeometryCandidateJobOutcome } from "./geometry-candidate-job.ts";
import {
  GEOMETRY_LADDER_DISPOSITION_INVALID_CODES,
  assessGeometryLadderDispositions,
  slotRunFromLadderTierResult,
  suggestFromAssessedGeometryLadder,
  type GeometryLadderDispositionInput,
  type GeometryLadderDispositionOutcome,
} from "./geometry-candidate-ladder-disposition.ts";
import type { CandidateLadderTierExecutionResult } from "./geometry-candidate-ladder-job.ts";
import { buildCatalogChain } from "./geometry-policy-catalog-chain-fixture.ts";
import { computeGeometryPreparationEvidenceIdentity } from "./geometry-prepared-target-resolution.ts";

function partial<T>(value: unknown): T {
  return value as T;
}

const PREPARED_TRIANGLES = 2000;
const BOUNDS = { min: [0, 0, 0], max: [2, 3, 6] } as const;
const FREE_TEXT = "TEST_ONLY free text that must never be read";
const PRECISION_LEVEL = "PRECISION_MEDIUM";

const PREPARATION = partial<GeometryPreparationResult>({
  preparationVersion: "rsp6b.preparation.v1",
  identity: { sourceGraphHash: "sha256:rsp6ge-ladder", primitiveLocatorValue: "prim:0", meshLocatorValue: "mesh:0" },
  normalization: { kind: "NO_CONVERSION_NEEDED" },
  repairAssessments: [],
  appliedRepairs: [],
  metrics: { vertexCountBefore: 6000, vertexCountAfter: 6000, triangleCountBefore: PREPARED_TRIANGLES, triangleCountAfter: PREPARED_TRIANGLES, countsChangedOnlyDueToTechnicalCleanup: true },
  readyForDownstreamSimplification: true,
});

function resolution(preparedTriangleCount: number): GeometryPolicyResolution {
  const outcome = resolveGeometryPolicy(
    { role: "STATIC_PROP", relevance: "DISTANT", precisionLevel: PRECISION_LEVEL, preparedBounds: BOUNDS, preparedTriangleCount, attributePresence: { normal: true, texcoordSet0: true } },
    GEOMETRY_POLICY_CATALOG_V1,
  );
  assert.equal(outcome.kind, "RESOLVED");
  if (outcome.kind !== "RESOLVED") throw new Error("unreachable");
  return outcome.resolution;
}

const RESOLUTION = resolution(PREPARED_TRIANGLES);

function recordFor(tier: CandidateLadderTier, prep: GeometryPreparationResult = PREPARATION, policy: GeometryPolicyResolution = RESOLUTION): GeometryTargetResolutionRecord {
  const outcome = resolveGeometryTopologyTarget({
    basis: {
      identity: {
        sourceGraphHash: prep.identity.sourceGraphHash,
        primitiveLocatorValue: prep.identity.primitiveLocatorValue,
        meshLocatorValue: prep.identity.meshLocatorValue,
        ...(prep.identity.contentSelectionIdentityValue === undefined ? {} : { contentSelectionIdentityValue: prep.identity.contentSelectionIdentityValue }),
      },
      preparedTriangleCount: prep.metrics.triangleCountAfter ?? 0,
      preparationEvidenceIdentity: computeGeometryPreparationEvidenceIdentity(prep),
    },
    tier,
    role: policy.role,
    relevance: policy.relevance,
    policy: policy.targetResolutionPolicy,
  });
  assert.equal(outcome.kind, "RESOLVED");
  if (outcome.kind !== "RESOLVED") throw new Error("unreachable");
  return outcome.record;
}

const PROCESS_DECISION: GeometryAdmissionDecision = {
  version: GEOMETRY_ADMISSION_VERSION,
  outcome: "PROCESS",
  reasons: [{ code: "WITHIN_FULL_EVIDENCE_BOUNDS" }],
  facts: { sourceBytes: 1000, primitiveCount: 1, sourceTriangleCount: PREPARED_TRIANGLES, largestPrimitiveTriangleCount: PREPARED_TRIANGLES, smallestPrimitiveTriangleCount: PREPARED_TRIANGLES, primitivesWithinFullEvidenceBoundCount: 1 },
};

const BASE_REQUIRED = findRequiredGateCoverageKinds({ attributeQuantizationRequested: { normal: false, texcoord: false } });

function gate(diagnostics: readonly { code: string; disposition: "BLOCKED" | "UNSAFE_TO_AUTO_TRANSLATE" | "REVIEW_REQUIRED" | "WARN" }[] = []): GeometryDispositionGateFacts {
  const configuredKinds = GEOMETRY_PRESERVATION_GATE_COVERAGE_KINDS.filter((kind) => BASE_REQUIRED.includes(kind));
  const strongest = ["BLOCKED", "UNSAFE_TO_AUTO_TRANSLATE", "REVIEW_REQUIRED", "WARN"].find((disposition) => diagnostics.some((diagnostic) => diagnostic.disposition === disposition));
  return {
    overallStatus: strongest === undefined ? "READY" : strongest === "WARN" ? "READY_WITH_WARNINGS" : (strongest as "BLOCKED" | "UNSAFE_TO_AUTO_TRANSLATE" | "REVIEW_REQUIRED"),
    diagnostics: diagnostics.map((diagnostic) => ({ code: diagnostic.code, message: FREE_TEXT, disposition: diagnostic.disposition })),
    gateCoverage: { configuredKinds, evaluatedKinds: configuredKinds, unmeasuredKinds: [], isEmpty: false },
  };
}

/** A candidate outcome whose generated candidate carries `loi:<triangleCount>` as its `LogicalOutputIdentity` unless another identity is given. */
function job(triangleCount: number, facts: GeometryDispositionGateFacts = gate(), identity: string = `loi:${String(triangleCount)}`): GeometryCandidateJobOutcome {
  return partial<GeometryCandidateJobOutcome>({
    state: "CANDIDATE_OUTCOME",
    preparationResult: PREPARATION,
    mutationApplied: false,
    appliedRepairKinds: [],
    vertexStreamKnowledge: {},
    candidateOutcome: { kind: "GENERATED", candidate: partial<StaticGeometryCandidate>({ indices: new Uint32Array(triangleCount * 3), logicalOutputIdentity: identity }) },
    preservationEvaluation: { kind: "EVALUATED", evaluation: partial<GeometryCandidatePreservationEvaluation>(facts) },
  });
}

function tierSlot(tier: CandidateLadderTier, run: GeometrySlotRun, overrides: Partial<GeometryCandidateSlotInput> = {}): { readonly tier: CandidateLadderTier; readonly slot: GeometryCandidateSlotInput } {
  return { tier, slot: { record: recordFor(tier), quantization: { position: false, normal: false, texcoord: false }, run, admission: PROCESS_DECISION, ...overrides } };
}

const run = (outcome: GeometryCandidateJobOutcome): GeometrySlotRun => ({ kind: "SIMPLIFICATION_JOB", outcome });

/** Conservative 1500 (clean), Balanced 800 (clean), Aggressive 300 (BLOCKED by the gate: the lowest count is the unsafe one). */
function mixedLadder(): GeometryLadderDispositionInput {
  return {
    precisionLevel: PRECISION_LEVEL,
    slots: [
      tierSlot("Conservative", run(job(1500))),
      tierSlot("Balanced", run(job(800))),
      tierSlot("Aggressive", run(job(300, gate([{ code: "SILHOUETTE_XOR_OVER_UNION_EXCEEDED", disposition: "BLOCKED" }])))),
    ],
  };
}

type Assessed = Extract<GeometryLadderDispositionOutcome, { readonly kind: "ASSESSED" }>;

function assessLadder(input: GeometryLadderDispositionInput): Assessed {
  const outcome = assessGeometryLadderDispositions(input);
  assert.equal(outcome.kind, "ASSESSED", outcome.kind === "ASSESSED" ? "" : `${outcome.code} at ${outcome.path}`);
  if (outcome.kind !== "ASSESSED") throw new Error("unreachable");
  return outcome;
}

/** The homogeneity context every fixture slot must project: read only from the slot's own DF-1 basis (a whole-source run has no content selection) and the ladder's precision label; no catalog evidence was supplied, so the catalog keys are null (a TEST_ONLY recipe has no proven binding); the DF-1 policy identity is the record's. */
const EXPECTED_CONTEXT = {
  sourceGraphHash: "sha256:rsp6ge-ladder",
  contentSelectionIdentity: null,
  preparedBasisIdentity: computeGeometryPreparationEvidenceIdentity(PREPARATION),
  preparedTriangleCount: PREPARED_TRIANGLES,
  role: "STATIC_PROP",
  relevance: "DISTANT",
  precisionLevel: PRECISION_LEVEL,
  catalogVersion: null,
  resolverVersion: null,
  catalogEvidenceDigest: null,
  policyInputIdentity: RESOLUTION.targetResolutionPolicy.policyInputIdentity,
} as const;

void test("LD0: the fixture ladder reduces every tier (each tier's DF-1 record carries a target)", () => {
  for (const tier of CANDIDATE_LADDER_TIERS) assert.equal(recordFor(tier).resolved.kind, "TARGET_TRIANGLE_COUNT", tier);
});

void test("LD1: every slot keeps its OWN disposition and reasons, in the ladder's canonical order -- a worse slot is neither hidden nor relabelled because a better one exists", () => {
  const assessed = assessLadder(mixedLadder());
  assert.deepEqual(assessed.slots.map((entry) => entry.tier), ["Conservative", "Balanced", "Aggressive"]);
  assert.deepEqual(assessed.slots.map((entry) => entry.assessment.evaluation.disposition), ["RECOMMENDABLE", "RECOMMENDABLE", "PRESERVATION_REJECTED"]);
  assert.deepEqual(assessed.slots.map((entry) => entry.assessment.evaluation.reasonCodes), [[], [], ["PRESERVATION_CONSTRAINT_VIOLATED"]]);
  assert.deepEqual(assessed.suggestionSlots, [
    { tier: "Conservative", disposition: "RECOMMENDABLE", candidateTriangleCount: 1500, candidateLogicalOutputIdentity: "loi:1500", context: EXPECTED_CONTEXT },
    { tier: "Balanced", disposition: "RECOMMENDABLE", candidateTriangleCount: 800, candidateLogicalOutputIdentity: "loi:800", context: EXPECTED_CONTEXT },
    { tier: "Aggressive", disposition: "PRESERVATION_REJECTED", candidateTriangleCount: 300, candidateLogicalOutputIdentity: "loi:300", context: EXPECTED_CONTEXT },
  ]);
});

void test("LD2 (M-E5 / M-E6): EXACT_TIER never falls back; PREFER_PRESERVATION is the first RECOMMENDABLE tier; PREFER_ECONOMY never picks the unsafe lowest count", () => {
  const assessed = assessLadder(mixedLadder());
  const suggest = (intent: GeometrySelectionIntent) => suggestFromAssessedGeometryLadder(assessed, intent);

  const exactBalanced = suggest({ kind: "EXACT_TIER", requestedTier: "Balanced" });
  assert.equal(exactBalanced.kind, "SUGGESTED_CANDIDATE");
  if (exactBalanced.kind === "SUGGESTED_CANDIDATE") {
    assert.deepEqual([exactBalanced.tier, exactBalanced.disposition, exactBalanced.candidateTriangleCount, exactBalanced.candidateLogicalOutputIdentity], ["Balanced", "RECOMMENDABLE", 800, "loi:800"]);
    assert.deepEqual([...exactBalanced.reasonCodes], ["EXACT_TIER_SELECTED"]);
  }

  const exactAggressive = suggest({ kind: "EXACT_TIER", requestedTier: "Aggressive" });
  assert.equal(exactAggressive.kind, "NO_SUGGESTION", "an explicit tier that is not RECOMMENDABLE is reported, never replaced by another tier");
  if (exactAggressive.kind === "NO_SUGGESTION") {
    assert.deepEqual([...exactAggressive.reasonCodes], ["REQUESTED_TIER_NOT_RECOMMENDABLE"]);
    assert.equal(exactAggressive.requestedTierDisposition, "PRESERVATION_REJECTED");
    assert.deepEqual([...exactAggressive.tiers], ["Aggressive"]);
  }

  const preservation = suggest({ kind: "PREFER_PRESERVATION" });
  assert.equal(preservation.kind, "SUGGESTED_CANDIDATE");
  if (preservation.kind === "SUGGESTED_CANDIDATE") assert.deepEqual([preservation.tier, preservation.candidateLogicalOutputIdentity], ["Conservative", "loi:1500"]);

  const economy = suggest({ kind: "PREFER_ECONOMY" });
  assert.equal(economy.kind, "SUGGESTED_CANDIDATE");
  if (economy.kind === "SUGGESTED_CANDIDATE") {
    assert.equal(economy.tier, "Balanced", "the Aggressive candidate has the lowest count but is PRESERVATION_REJECTED");
    assert.equal(economy.candidateTriangleCount, 800);
    assert.equal(economy.candidateLogicalOutputIdentity, "loi:800");
  }
  const consideredTiers = (outcome: GeometryCandidateSuggestionOutcome) => (outcome.kind === "INVALID_INPUT" ? [] : outcome.considered.map((entry) => entry.tier));
  for (const outcome of [exactBalanced, exactAggressive, preservation, economy]) {
    assert.deepEqual(consideredTiers(outcome), ["Conservative", "Balanced", "Aggressive"], "every slot is reported, in canonical order");
  }
});

void test("LD2b: PREFER_ECONOMY with a shared minimum is NO_UNIQUE_SUGGESTION (tied), and a ladder with no RECOMMENDABLE slot suggests nothing", () => {
  const tied = assessLadder({ precisionLevel: PRECISION_LEVEL, slots: [tierSlot("Conservative", run(job(800))), tierSlot("Balanced", run(job(800))), tierSlot("Aggressive", run(job(900)))] });
  const economy = suggestFromAssessedGeometryLadder(tied, { kind: "PREFER_ECONOMY" });
  assert.equal(economy.kind, "NO_SUGGESTION");
  if (economy.kind === "NO_SUGGESTION") {
    assert.deepEqual([...economy.reasonCodes], ["NO_UNIQUE_SUGGESTION"]);
    assert.deepEqual([...economy.tiers], ["Conservative", "Balanced"]);
  }
  const blocked = gate([{ code: "SILHOUETTE_XOR_OVER_UNION_EXCEEDED", disposition: "BLOCKED" }]);
  const none = assessLadder({ precisionLevel: PRECISION_LEVEL, slots: CANDIDATE_LADDER_TIERS.map((tier) => tierSlot(tier, run(job(700, blocked)))) });
  for (const intent of [{ kind: "PREFER_PRESERVATION" }, { kind: "PREFER_ECONOMY" }] as const) {
    const outcome = suggestFromAssessedGeometryLadder(none, intent);
    assert.equal(outcome.kind, "NO_SUGGESTION");
    if (outcome.kind === "NO_SUGGESTION") assert.deepEqual([...outcome.reasonCodes], ["NO_RECOMMENDABLE_CANDIDATES"]);
  }
});

void test("LD2c: caller-supplied tier distinguishability reaches Layer 2 -- adjacent INDISTINGUISHABLE competing tops are NO_SUGGESTION, absent evidence claims nothing, and EXACT_TIER is never overridden", () => {
  const assessed = assessLadder({ precisionLevel: PRECISION_LEVEL, slots: [tierSlot("Conservative", run(job(1500))), tierSlot("Balanced", run(job(800))), tierSlot("Aggressive", run(job(300)))] });
  const evidence = { pairs: [{ lower: "Balanced", higher: "Aggressive", verdict: "INDISTINGUISHABLE" }] } as const;
  const withoutEvidence = suggestFromAssessedGeometryLadder(assessed, { kind: "PREFER_ECONOMY" });
  assert.equal(withoutEvidence.kind === "SUGGESTED_CANDIDATE" ? withoutEvidence.tier : withoutEvidence.kind, "Aggressive");
  const ambiguous = suggestFromAssessedGeometryLadder(assessed, { kind: "PREFER_ECONOMY" }, evidence);
  assert.equal(ambiguous.kind, "NO_SUGGESTION");
  if (ambiguous.kind === "NO_SUGGESTION") {
    assert.deepEqual([...ambiguous.reasonCodes], ["NO_UNIQUE_SUGGESTION", "TIER_INDISTINGUISHABLE"]);
    assert.deepEqual([...ambiguous.tiers], ["Balanced", "Aggressive"]);
  }
  const exact = suggestFromAssessedGeometryLadder(assessed, { kind: "EXACT_TIER", requestedTier: "Aggressive" }, evidence);
  assert.equal(exact.kind === "SUGGESTED_CANDIDATE" ? exact.tier : exact.kind, "Aggressive");
});

void test("LD3: a slot that needs no reduction is NO_REDUCTION_NEEDED and is suggestible as the explicit keep-the-prepared-geometry option (never as a manufactured candidate)", () => {
  const tinyPreparation = partial<GeometryPreparationResult>({ ...PREPARATION, metrics: { ...PREPARATION.metrics, triangleCountAfter: 1, triangleCountBefore: 1 } });
  const tinyResolution = resolution(1);
  const noReduction = (tier: CandidateLadderTier) => tierSlot(tier, { kind: "NOT_DISPATCHED" }, { record: recordFor(tier, tinyPreparation, tinyResolution) });
  const all = assessLadder({ precisionLevel: PRECISION_LEVEL, slots: CANDIDATE_LADDER_TIERS.map(noReduction) });
  assert.deepEqual(all.slots.map((entry) => entry.assessment.evaluation.disposition), ["NO_REDUCTION_NEEDED", "NO_REDUCTION_NEEDED", "NO_REDUCTION_NEEDED"]);
  assert.deepEqual(all.suggestionSlots.map((entry) => [entry.candidateTriangleCount, entry.candidateLogicalOutputIdentity]), [[null, null], [null, null], [null, null]]);

  const exact = suggestFromAssessedGeometryLadder(all, { kind: "EXACT_TIER", requestedTier: "Balanced" });
  assert.equal(exact.kind, "SUGGESTED_NO_REDUCTION");
  if (exact.kind === "SUGGESTED_NO_REDUCTION") assert.deepEqual([exact.tier, exact.disposition, [...exact.reasonCodes]], ["Balanced", "NO_REDUCTION_NEEDED", ["EXACT_TIER_SELECTED", "NO_REDUCTION_OPTION_SELECTED"]]);
  const preservation = suggestFromAssessedGeometryLadder(all, { kind: "PREFER_PRESERVATION" });
  assert.equal(preservation.kind, "SUGGESTED_NO_REDUCTION");
  if (preservation.kind === "SUGGESTED_NO_REDUCTION") assert.deepEqual([preservation.tier, [...preservation.noReductionTiers]], ["Conservative", ["Conservative", "Balanced", "Aggressive"]]);
  const economy = suggestFromAssessedGeometryLadder(all, { kind: "PREFER_ECONOMY" });
  assert.equal(economy.kind, "NO_SUGGESTION", "economy compares generated candidates only; a no-reduction slot has no candidate to compare");
  if (economy.kind === "NO_SUGGESTION") assert.deepEqual([...economy.reasonCodes], ["NO_RECOMMENDABLE_CANDIDATES"]);
});

void test("LD4: invalid ladders fail closed with a structured code (no slot is dropped, nothing is guessed)", async () => {
  const fail = (input: unknown, code: string, path?: string) => {
    const outcome = assessGeometryLadderDispositions(partial<GeometryLadderDispositionInput>(input));
    assert.equal(outcome.kind, "INVALID_LADDER_INPUT");
    if (outcome.kind !== "INVALID_LADDER_INPUT") return;
    assert.equal(outcome.code, code);
    if (path !== undefined) assert.equal(outcome.path, path);
  };
  const base = mixedLadder();
  fail(null, "INPUT_NOT_AN_OBJECT");
  fail({ ...base, precisionLevel: "" }, "INVALID_PRECISION_LEVEL", "precisionLevel");
  fail({ ...base, precisionLevel: undefined }, "INVALID_PRECISION_LEVEL", "precisionLevel");
  fail({ ...base, slots: "nope" }, "INVALID_SLOTS", "slots");
  fail({ ...base, slots: [] }, "EMPTY_SLOT_SET", "slots");
  fail({ ...base, slots: [{ ...tierSlot("Balanced", run(job(800))), tier: "Medium" }] }, "UNKNOWN_TIER", "slots[0].tier");
  fail({ ...base, slots: [tierSlot("Balanced", run(job(800))), tierSlot("Balanced", run(job(700)))] }, "DUPLICATE_TIER", "slots[1].tier");
  fail({ ...base, slots: [{ tier: "Aggressive", slot: tierSlot("Balanced", run(job(800))).slot }] }, "TIER_RECORD_MISMATCH", "slots[0].slot.record.tier");
  // RSP-6G-E CORR1: a PROVEN binding (minted over a REAL D chain) whose resolution has another precision level than the ladder's is refused at the ladder level;
  // an UNPROVEN binding is not read there at all -- the slot assessment refuses it, and that refusal fails the whole ladder.
  const high = await buildCatalogChain({ role: "STATIC_PROP", relevance: "DISTANT", precisionLevel: "PRECISION_HIGH" }, "SPHERE");
  const highSlot = (binding: GeometryCandidateSlotInput["catalogEvidence"] extends infer E ? (E extends { readonly binding: infer B } ? B : never) : never) =>
    tierSlot("Balanced", run(job(800)), { record: high.tiers.Balanced.record, catalogEvidence: { catalog: GEOMETRY_POLICY_CATALOG_V1, binding } });
  fail({ ...base, slots: [highSlot(high.tiers.Balanced.binding)] }, "PRECISION_LEVEL_MISMATCH", "slots[0].slot.catalogEvidence.binding.resolution.precisionLevel");
  const unproven = assessGeometryLadderDispositions({ ...base, slots: [highSlot({ ...high.tiers.Balanced.binding })] });
  assert.equal(unproven.kind, "INVALID_LADDER_INPUT");
  if (unproven.kind === "INVALID_LADDER_INPUT") {
    assert.equal(unproven.code, "SLOT_NOT_ASSESSED");
    assert.equal(unproven.cause?.kind === "INVALID_SLOT_INPUT" ? unproven.cause.code : undefined, "CATALOG_RECIPE_BINDING_MISMATCH");
  }
  fail({ ...base, slots: [null] }, "INVALID_SLOTS", "slots[0]");
  // One ladder is the tiers of ONE primitive.
  const otherPrimitive = partial<GeometryPreparationResult>({ ...PREPARATION, identity: { ...PREPARATION.identity, primitiveLocatorValue: "prim:1" } });
  fail({ ...base, slots: [tierSlot("Balanced", run(job(800))), tierSlot("Aggressive", run(job(300)), { record: recordFor("Aggressive", otherPrimitive) })] }, "SLOT_PRIMITIVE_MISMATCH", "slots[1].slot.record.basis.identity");
  // A RECOMMENDABLE slot must carry the candidate's LogicalOutputIdentity: it is refused rather than suggested without a reference.
  fail({ ...base, slots: [tierSlot("Balanced", run(job(800, gate(), "")))] }, "RECOMMENDABLE_SLOT_WITHOUT_CANDIDATE_REFERENCE", "slots.Balanced");

  // A slot the adapter cannot assess fails the WHOLE ladder, keeping the structured cause.
  const broken = assessGeometryLadderDispositions({ ...base, slots: [tierSlot("Balanced", run(job(800)), { record: recordFor("Balanced") }), tierSlot("Aggressive", run(job(300)), { scaleRiskEvidence: partial({ positionPrecisionRequested: true }) })] });
  assert.equal(broken.kind, "INVALID_LADDER_INPUT");
  if (broken.kind === "INVALID_LADDER_INPUT") {
    assert.equal(broken.code, "SLOT_NOT_ASSESSED");
    assert.equal(broken.path, "slots.Aggressive");
    assert.equal(broken.cause?.kind, "INVALID_SLOT_INPUT");
  }
  assert.equal(new Set(GEOMETRY_LADDER_DISPOSITION_INVALID_CODES).size, GEOMETRY_LADDER_DISPOSITION_INVALID_CODES.length);
});

function resolutionFor(level: "PRECISION_HIGH" | "PRECISION_MEDIUM" | "PRECISION_NONE"): GeometryPolicyResolution {
  const outcome = resolveGeometryPolicy(
    { role: "STATIC_PROP", relevance: "DISTANT", precisionLevel: level, preparedBounds: BOUNDS, preparedTriangleCount: PREPARED_TRIANGLES, attributePresence: { normal: true, texcoordSet0: true } },
    GEOMETRY_POLICY_CATALOG_V1,
  );
  assert.equal(outcome.kind, "RESOLVED");
  if (outcome.kind !== "RESOLVED") throw new Error("unreachable");
  return outcome.resolution;
}

void test("LD5: the result never depends on the order the slots were supplied in", () => {
  const base = mixedLadder();
  const forward = assessGeometryLadderDispositions(base);
  const reversed = assessGeometryLadderDispositions({ ...base, slots: [...base.slots].reverse() });
  const rotated = assessGeometryLadderDispositions({ ...base, slots: [...base.slots.slice(1), ...base.slots.slice(0, 1)] });
  assert.deepEqual(reversed, forward);
  assert.deepEqual(rotated, forward);
});

void test("LD6: a ladder tier result becomes a slot run (RAN carries its job outcome; NOT_RUN is LADDER_TIER_NOT_RUN and its free-text reason is never read), and a ladder that stopped early still assembles", () => {
  const ran: CandidateLadderTierExecutionResult = { tier: "Conservative", state: "RAN", outcome: job(1500) };
  const notRun: CandidateLadderTierExecutionResult = { tier: "Balanced", state: "NOT_RUN", reason: FREE_TEXT };
  assert.deepEqual(slotRunFromLadderTierResult(ran), { kind: "SIMPLIFICATION_JOB", outcome: ran.outcome });
  assert.deepEqual(slotRunFromLadderTierResult(notRun), { kind: "LADDER_TIER_NOT_RUN" });
  assert.deepEqual(slotRunFromLadderTierResult({ ...notRun, reason: "another reason" }), { kind: "LADDER_TIER_NOT_RUN" });

  const stopped = assessLadder({
    precisionLevel: PRECISION_LEVEL,
    slots: [tierSlot("Conservative", slotRunFromLadderTierResult(ran)), tierSlot("Balanced", slotRunFromLadderTierResult(notRun)), tierSlot("Aggressive", slotRunFromLadderTierResult({ tier: "Aggressive", state: "NOT_RUN", reason: FREE_TEXT }))],
  });
  assert.deepEqual(stopped.slots.map((entry) => entry.assessment.evaluation.disposition), ["RECOMMENDABLE", "NOT_EVALUATED", "NOT_EVALUATED"]);
  assert.equal(suggestFromAssessedGeometryLadder(stopped, { kind: "PREFER_ECONOMY" }).kind, "SUGGESTED_CANDIDATE");
  const exactNotRun = suggestFromAssessedGeometryLadder(stopped, { kind: "EXACT_TIER", requestedTier: "Balanced" });
  assert.equal(exactNotRun.kind, "NO_SUGGESTION");
  if (exactNotRun.kind === "NO_SUGGESTION") {
    assert.deepEqual([...exactNotRun.reasonCodes], ["REQUESTED_TIER_NOT_RECOMMENDABLE"]);
    assert.equal(exactNotRun.requestedTierDisposition, "NOT_EVALUATED");
  }
});

void test("LD9: the suggestion context is read from each slot's OWN facts (DF-1 basis, content selection, DF-1 policy identity, and -- only through a PROVEN binding -- the catalog / resolver generation) -- nothing is defaulted, and a mixed set is never compared", async () => {
  const level = "PRECISION_NONE";
  const noneResolution = resolutionFor(level);
  const withSelection = partial<GeometryPreparationResult>({ ...PREPARATION, identity: { ...PREPARATION.identity, contentSelectionIdentityValue: "content-selection:ld9" } });
  const testOnlySlot = (tier: CandidateLadderTier, count: number) =>
    tierSlot(tier, run(partial<GeometryCandidateJobOutcome>({ ...job(count), preparationResult: withSelection })), { record: recordFor(tier, withSelection, noneResolution) });

  // (a) A TEST_ONLY recipe has no proven catalog binding: its catalog keys are `null`; the content selection and the DF-1 policy identity come from its own record.
  const homogeneous = assessLadder({ precisionLevel: level, slots: [testOnlySlot("Conservative", 1500), testOnlySlot("Balanced", 800)] });
  const expected = {
    sourceGraphHash: "sha256:rsp6ge-ladder",
    contentSelectionIdentity: "content-selection:ld9",
    preparedBasisIdentity: computeGeometryPreparationEvidenceIdentity(withSelection),
    preparedTriangleCount: PREPARED_TRIANGLES,
    role: "STATIC_PROP",
    relevance: "DISTANT",
    precisionLevel: level,
    catalogVersion: null,
    resolverVersion: null,
    catalogEvidenceDigest: null,
    policyInputIdentity: noneResolution.targetResolutionPolicy.policyInputIdentity,
  };
  assert.deepEqual(homogeneous.suggestionSlots.map((entry) => entry.context), [expected, expected]);
  assert.equal(suggestFromAssessedGeometryLadder(homogeneous, { kind: "PREFER_ECONOMY" }).kind, "SUGGESTED_CANDIDATE");

  // (b) A REAL D chain: the catalog keys are read from the PROVEN binding's resolution (never from a detached resolution), the DF-1 keys from the slot's own record.
  const chain = await buildCatalogChain({ role: "STATIC_PROP", relevance: "DISTANT", precisionLevel: level }, "SPHERE");
  const chainSlot = (tier: CandidateLadderTier) =>
    tierSlot(tier, { kind: "NOT_DISPATCHED" }, { record: chain.tiers[tier].record, catalogEvidence: { catalog: chain.catalog, binding: chain.tiers[tier].binding } });
  const chainExpected = (tier: CandidateLadderTier) => {
    const { record } = chain.tiers[tier];
    return {
      sourceGraphHash: record.basis.identity.sourceGraphHash,
      contentSelectionIdentity: record.basis.identity.contentSelectionIdentityValue ?? null,
      preparedBasisIdentity: record.basis.preparationEvidenceIdentity,
      preparedTriangleCount: record.basis.preparedTriangleCount,
      role: record.role,
      relevance: record.relevance,
      precisionLevel: level,
      catalogVersion: chain.resolution.catalogVersion,
      resolverVersion: chain.resolution.resolverVersion,
      catalogEvidenceDigest: chain.resolution.catalogEvidenceDigest,
      policyInputIdentity: record.policyInputIdentity,
    };
  };
  const bound = assessLadder({ precisionLevel: level, slots: [chainSlot("Conservative"), chainSlot("Balanced")] });
  assert.deepEqual(bound.suggestionSlots.map((entry) => entry.context), [chainExpected("Conservative"), chainExpected("Balanced")]);
  assert.deepEqual(bound.suggestionSlots[0]?.context, bound.suggestionSlots[1]?.context, "the tiers of one chain share one context although their recipes (and RecipeHashes) differ");
  assert.notEqual(chain.tiers.Conservative.binding.recipeHash, chain.tiers.Balanced.binding.recipeHash, "sameness of RecipeHash is never required");

  // (c) The SAME primitive and policy, but one recipe is proven-bound and the other is not (or one preparation carries a content selection): different contexts are
  //     reported, never ranked against each other. The expected keys come from comparing the two slots' OWN facts, in the canonical key order.
  const unboundBalanced = tierSlot("Balanced", { kind: "NOT_DISPATCHED" }, { record: chain.tiers.Balanced.record });
  const mixedSets = [
    { name: "bound vs unbound recipe", slots: [chainSlot("Conservative"), unboundBalanced], differing: ["catalogVersion", "resolverVersion", "catalogEvidenceDigest"] },
    {
      name: "a content selection vs a whole-source preparation",
      slots: [testOnlySlot("Conservative", 1500), tierSlot("Balanced", run(job(800)), { record: recordFor("Balanced", PREPARATION, noneResolution) })],
      differing: ["contentSelectionIdentity", "preparedBasisIdentity"],
    },
  ] as const;
  for (const { name, slots, differing } of mixedSets) {
    const mixed = assessLadder({ precisionLevel: level, slots: [...slots] });
    const [first, second] = mixed.suggestionSlots;
    assert.ok(first !== undefined && second !== undefined);
    if (first === undefined || second === undefined) throw new Error("unreachable");
    assert.deepEqual(
      GEOMETRY_SUGGESTION_CONTEXT_KEYS.filter((key) => JSON.stringify(first.context[key]) !== JSON.stringify(second.context[key])),
      differing,
      name,
    );
    for (const intent of [{ kind: "PREFER_PRESERVATION" }, { kind: "PREFER_ECONOMY" }, { kind: "EXACT_TIER", requestedTier: "Balanced" }] as const) {
      const outcome = suggestFromAssessedGeometryLadder(mixed, intent);
      assert.equal(outcome.kind, "NO_SUGGESTION", `${name}/${intent.kind}`);
      if (outcome.kind !== "NO_SUGGESTION") continue;
      assert.deepEqual([...outcome.reasonCodes], ["INVALID_SUGGESTION_SET"], name);
      assert.deepEqual([...(outcome.inconsistentContextKeys ?? [])], differing, name);
      assert.deepEqual(outcome.considered.map((entry) => entry.tier), ["Conservative", "Balanced"], name);
    }
  }

  // (d) CORR1: slots resolved with DIFFERENT DF-1 target-resolution policies are not one ladder, whether or not their recipes came from the governed catalog.
  const otherPolicy = partial<GeometryPolicyResolution>({
    ...noneResolution,
    targetResolutionPolicy: { ...noneResolution.targetResolutionPolicy, policyInputIdentity: "TEST_ONLY:ld9-other-target-policy" },
  });
  const twoPolicies = assessLadder({
    precisionLevel: level,
    slots: [testOnlySlot("Conservative", 1500), tierSlot("Balanced", run(partial<GeometryCandidateJobOutcome>({ ...job(800), preparationResult: withSelection })), { record: recordFor("Balanced", withSelection, otherPolicy) })],
  });
  for (const intent of [{ kind: "PREFER_PRESERVATION" }, { kind: "PREFER_ECONOMY" }, { kind: "EXACT_TIER", requestedTier: "Balanced" }] as const) {
    const outcome = suggestFromAssessedGeometryLadder(twoPolicies, intent);
    assert.equal(outcome.kind, "NO_SUGGESTION", intent.kind);
    if (outcome.kind !== "NO_SUGGESTION") continue;
    assert.deepEqual([...outcome.reasonCodes], ["INVALID_SUGGESTION_SET"]);
    assert.deepEqual([...(outcome.inconsistentContextKeys ?? [])], ["policyInputIdentity"], "the DF-1 policy identity alone makes the set inconsistent");
  }
});

function deepFreeze<T>(value: T): T {
  if (value !== null && typeof value === "object" && !ArrayBuffer.isView(value) && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const member of Object.values(value)) deepFreeze(member);
  }
  return value;
}

void test("LD7: assembling never mutates a (deeply frozen) input, is deterministic, and the result is plain JSON data without candidate bytes or free text", () => {
  const first = assessGeometryLadderDispositions(deepFreeze(mixedLadder()));
  const second = assessGeometryLadderDispositions(mixedLadder());
  assert.deepEqual(first, second);
  assert.deepEqual(JSON.parse(JSON.stringify(first)), first);
  const text = JSON.stringify(first);
  assert.equal(text.includes("TEST_ONLY"), false);
  assert.equal(/"indices"|"positions"|"normals"|"tangents"/.test(text), false);
  if (first.kind === "ASSESSED") {
    const suggestion = suggestFromAssessedGeometryLadder(first, { kind: "PREFER_ECONOMY" });
    assert.deepEqual(JSON.parse(JSON.stringify(suggestion)), suggestion);
  }
});

void test("LD8: no default intent exists -- a missing or unknown intent is an explicit invalid suggestion input, and the assembly source carries no default tier or intent", () => {
  const assessed = assessLadder(mixedLadder());
  for (const intent of [undefined, null, {}, { kind: "BEST" }, { kind: "EXACT_TIER" }, { kind: "EXACT_TIER", requestedTier: "Medium" }]) {
    const outcome = suggestFromAssessedGeometryLadder(assessed, partial<GeometrySelectionIntent>(intent));
    assert.equal(outcome.kind, "INVALID_INPUT", JSON.stringify(intent));
  }
  const source = readFileSync(fileURLToPath(new URL("./geometry-candidate-ladder-disposition.ts", import.meta.url)), "utf8")
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/(^|[^:])\/\/.*$/gm, "$1");
  for (const pattern of [/"PREFER_PRESERVATION"/, /"PREFER_ECONOMY"/, /"EXACT_TIER"/, /requestedTier\s*:/, /\bdefault(Tier|Intent)\b/i]) assert.equal(pattern.test(source), false, String(pattern));
});
