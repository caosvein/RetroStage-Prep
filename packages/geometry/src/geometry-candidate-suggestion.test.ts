/**
 * RSP-6G-E (Layer 2) test families SG (explicit-intent suggestion) and SV (vocabulary separation).
 *
 * The suggestion consumes only FINAL dispositions plus the minimal objective facts its intents need. These tests supply plain
 * slot facts; no candidate bytes, gate evidence or runtime object ever reaches it.
 */
import assert from "node:assert/strict";
import test from "node:test";

import { CANDIDATE_LADDER_TIERS, type CandidateLadderTier } from "./candidate-ladder-version.ts";
import {
  GEOMETRY_CANDIDATE_DISPOSITIONS,
  GEOMETRY_CANDIDATE_DISPOSITION_REASON_CODES,
  type GeometryCandidateDisposition,
} from "./geometry-candidate-disposition-vocabulary.ts";
import { GEOMETRY_DISPOSITION_INVALID_INPUT_CODES } from "./geometry-candidate-disposition-types.ts";
import {
  GEOMETRY_CANDIDATE_SUGGESTION_VERSION,
  GEOMETRY_SELECTION_INTENT_KINDS,
  GEOMETRY_SELECTION_INTENT_VERSION,
  GEOMETRY_SUGGESTION_CONTEXT_KEYS,
  GEOMETRY_SUGGESTION_INVALID_INPUT_CODES,
  GEOMETRY_SUGGESTION_REASON_CODES,
  GEOMETRY_TIER_DISTINGUISHABILITY_VERDICTS,
  type GeometryCandidateSuggestionInput,
  type GeometryCandidateSuggestionOutcome,
  type GeometryCandidateSuggestionSlot,
  type GeometrySelectionIntent,
  type GeometrySuggestionContextKey,
  type GeometrySuggestionInvalidInputCode,
  type GeometrySuggestionSlotContext,
  type GeometryTierDistinguishabilityEvidence,
  type GeometryTierDistinguishabilityPair,
  type GeometryTierDistinguishabilityVerdict,
} from "./geometry-candidate-suggestion-types.ts";
import { suggestGeometryCandidate } from "./geometry-candidate-suggestion.ts";
import { GEOMETRY_PRESERVATION_GATE_DISPOSITION_PRECEDENCE, GEOMETRY_PRESERVATION_GATE_STATUSES } from "./geometry-preservation-types.ts";

const CONTEXT: GeometrySuggestionSlotContext = {
  sourceGraphHash: "sg:demo",
  contentSelectionIdentity: "cs:demo",
  preparedBasisIdentity: "basis:demo",
  preparedTriangleCount: 1000,
  role: "STATIC_PROP",
  relevance: "MID_VIEW",
  precisionLevel: "PRECISION_MEDIUM",
  catalogVersion: "rsp6g.geometryPolicyCatalog.v1",
  resolverVersion: "rsp6g.geometryPolicyResolver.v1",
  catalogEvidenceDigest: "digest:demo",
  policyInputIdentity: "policy:demo",
};

function slot(tier: CandidateLadderTier, disposition: GeometryCandidateDisposition, candidateTriangleCount: number | null, context: GeometrySuggestionSlotContext = CONTEXT): GeometryCandidateSuggestionSlot {
  // Every slot carries an identity reference (even a non-eligible one) so that a defect which let an ineligible slot through would still produce a well-formed (wrong) suggestion.
  return { tier, disposition, candidateTriangleCount, candidateLogicalOutputIdentity: `loi:${tier}`, context };
}

const EXACT = (requestedTier: CandidateLadderTier): GeometrySelectionIntent => ({ kind: "EXACT_TIER", requestedTier });
const PRESERVATION: GeometrySelectionIntent = { kind: "PREFER_PRESERVATION" };
const ECONOMY: GeometrySelectionIntent = { kind: "PREFER_ECONOMY" };

function pair(lower: CandidateLadderTier, higher: CandidateLadderTier, verdict: GeometryTierDistinguishabilityVerdict): GeometryTierDistinguishabilityPair {
  return { lower, higher, verdict };
}
function evidenceOf(...pairs: readonly GeometryTierDistinguishabilityPair[]): GeometryTierDistinguishabilityEvidence {
  return { pairs };
}

function suggest(intent: GeometrySelectionIntent, slots: readonly GeometryCandidateSuggestionSlot[], tierDistinguishability?: GeometryTierDistinguishabilityEvidence): GeometryCandidateSuggestionOutcome {
  return suggestGeometryCandidate(tierDistinguishability === undefined ? { intent, slots } : { intent, slots, tierDistinguishability });
}

function suggestedTier(intent: GeometrySelectionIntent, slots: readonly GeometryCandidateSuggestionSlot[], tierDistinguishability?: GeometryTierDistinguishabilityEvidence): CandidateLadderTier | undefined {
  const outcome = suggest(intent, slots, tierDistinguishability);
  return outcome.kind === "SUGGESTED_CANDIDATE" || outcome.kind === "SUGGESTED_NO_REDUCTION" ? outcome.tier : undefined;
}

const ALL_RECOMMENDABLE = [slot("Conservative", "RECOMMENDABLE", 900), slot("Balanced", "RECOMMENDABLE", 500), slot("Aggressive", "RECOMMENDABLE", 200)] as const;

// ---------------------------------------------------------------------------
// SG: the three explicit intents
// ---------------------------------------------------------------------------

void test("SG1: EXACT_TIER suggests the requested tier by reference when (and only when) that tier is RECOMMENDABLE -- regardless of which tier is smaller or more conservative", () => {
  for (const tier of CANDIDATE_LADDER_TIERS) {
    const outcome = suggest(EXACT(tier), ALL_RECOMMENDABLE);
    assert.equal(outcome.kind, "SUGGESTED_CANDIDATE");
    if (outcome.kind !== "SUGGESTED_CANDIDATE") continue;
    assert.equal(outcome.tier, tier);
    assert.equal(outcome.disposition, "RECOMMENDABLE");
    assert.equal(outcome.candidateLogicalOutputIdentity, `loi:${tier}`);
    assert.deepEqual([...outcome.reasonCodes], ["EXACT_TIER_SELECTED"]);
    assert.deepEqual(outcome.intent, EXACT(tier));
  }
});

void test("SG2: EXACT_TIER never falls back -- a requested tier that is not eligible is NO_SUGGESTION with its own disposition, even when a neighbour is RECOMMENDABLE", () => {
  for (const disposition of GEOMETRY_CANDIDATE_DISPOSITIONS) {
    if (disposition === "RECOMMENDABLE" || disposition === "NO_REDUCTION_NEEDED") continue;
    const slots = [slot("Conservative", "RECOMMENDABLE", 900), slot("Balanced", disposition, null), slot("Aggressive", "RECOMMENDABLE", 200)];
    const outcome = suggest(EXACT("Balanced"), slots);
    assert.equal(outcome.kind, "NO_SUGGESTION", disposition);
    if (outcome.kind !== "NO_SUGGESTION") continue;
    assert.deepEqual([...outcome.reasonCodes], ["REQUESTED_TIER_NOT_RECOMMENDABLE"]);
    assert.equal(outcome.requestedTier, "Balanced");
    assert.equal(outcome.requestedTierDisposition, disposition);
    assert.deepEqual([...outcome.tiers], ["Balanced"], "no other tier is named as a substitute");
  }
});

void test("SG2b: EXACT_TIER for a NO_REDUCTION_NEEDED slot is an explicit no-reduction suggestion (no candidate identity or count is invented)", () => {
  const slots = [slot("Conservative", "NO_REDUCTION_NEEDED", null), slot("Balanced", "NO_REDUCTION_NEEDED", null), slot("Aggressive", "RECOMMENDABLE", 200)];
  const outcome = suggest(EXACT("Balanced"), slots);
  assert.equal(outcome.kind, "SUGGESTED_NO_REDUCTION");
  if (outcome.kind !== "SUGGESTED_NO_REDUCTION") return;
  assert.equal(outcome.tier, "Balanced");
  assert.equal(outcome.disposition, "NO_REDUCTION_NEEDED");
  assert.deepEqual([...outcome.noReductionTiers], ["Conservative", "Balanced"]);
  assert.deepEqual([...outcome.reasonCodes], ["EXACT_TIER_SELECTED", "NO_REDUCTION_OPTION_SELECTED"]);
  assert.equal("candidateLogicalOutputIdentity" in outcome, false);
  assert.equal("candidateTriangleCount" in outcome, false);
});

void test("SG3: EXACT_TIER for a tier that is not in the slot set is INVALID_INPUT (a missing slot is never read as 'not recommendable' or as 'use another tier')", () => {
  const outcome = suggest(EXACT("Aggressive"), [slot("Conservative", "RECOMMENDABLE", 900), slot("Balanced", "RECOMMENDABLE", 500)]);
  assert.deepEqual(outcome, { kind: "INVALID_INPUT", code: "REQUESTED_TIER_NOT_IN_SET", path: "intent.requestedTier" });
});

void test("SG4: PREFER_PRESERVATION takes the most conservative RECOMMENDABLE tier in the ladder's declared order, whatever order the slots were listed in", () => {
  assert.equal(suggestedTier(PRESERVATION, ALL_RECOMMENDABLE), "Conservative");
  assert.equal(suggestedTier(PRESERVATION, [...ALL_RECOMMENDABLE].reverse()), "Conservative");
  assert.equal(suggestedTier(PRESERVATION, [slot("Conservative", "EVIDENCE_INSUFFICIENT", null), slot("Balanced", "RECOMMENDABLE", 500), slot("Aggressive", "RECOMMENDABLE", 200)]), "Balanced");
  assert.equal(suggestedTier(PRESERVATION, [slot("Conservative", "NEEDS_HUMAN_REVIEW", null), slot("Balanced", "PRESERVATION_REJECTED", null), slot("Aggressive", "RECOMMENDABLE", 200)]), "Aggressive");
  const outcome = suggest(PRESERVATION, ALL_RECOMMENDABLE);
  assert.equal(outcome.kind === "SUGGESTED_CANDIDATE" ? outcome.reasonCodes.join(",") : "", "PRESERVATION_INTENT_SELECTED");
});

void test("SG4b: PREFER_PRESERVATION prefers the explicit no-reduction option (the least transformed) over any generated candidate, and lists every no-reduction tier", () => {
  const slots = [slot("Conservative", "NO_REDUCTION_NEEDED", null), slot("Balanced", "RECOMMENDABLE", 500), slot("Aggressive", "RECOMMENDABLE", 200)];
  const outcome = suggest(PRESERVATION, slots);
  assert.equal(outcome.kind, "SUGGESTED_NO_REDUCTION");
  if (outcome.kind === "SUGGESTED_NO_REDUCTION") {
    assert.equal(outcome.tier, "Conservative");
    assert.deepEqual([...outcome.noReductionTiers], ["Conservative"]);
    assert.deepEqual([...outcome.reasonCodes], ["PRESERVATION_INTENT_SELECTED", "NO_REDUCTION_OPTION_SELECTED"]);
  }
  const all = suggest(PRESERVATION, [slot("Conservative", "NO_REDUCTION_NEEDED", null), slot("Balanced", "NO_REDUCTION_NEEDED", null), slot("Aggressive", "NO_REDUCTION_NEEDED", null)]);
  assert.equal(all.kind, "SUGGESTED_NO_REDUCTION");
  if (all.kind === "SUGGESTED_NO_REDUCTION") assert.deepEqual([...all.noReductionTiers], ["Conservative", "Balanced", "Aggressive"]);
});

void test("SG5: PREFER_ECONOMY compares only RECOMMENDABLE slots by final triangle count -- an unsafe or unreviewed slot with fewer triangles is never suggested", () => {
  assert.equal(suggestedTier(ECONOMY, ALL_RECOMMENDABLE), "Aggressive");
  for (const disposition of GEOMETRY_CANDIDATE_DISPOSITIONS) {
    if (disposition === "RECOMMENDABLE") continue;
    const slots = [slot("Conservative", "RECOMMENDABLE", 900), slot("Balanced", "RECOMMENDABLE", 500), slot("Aggressive", disposition, 1)];
    assert.equal(suggestedTier(ECONOMY, slots), "Balanced", `an Aggressive slot with ${disposition} and 1 triangle must not win`);
  }
  const outcome = suggest(ECONOMY, ALL_RECOMMENDABLE);
  assert.equal(outcome.kind === "SUGGESTED_CANDIDATE" ? outcome.reasonCodes.join(",") : "", "ECONOMY_INTENT_SELECTED");
});

void test("SG5b: PREFER_ECONOMY never compares a no-reduction slot (it has no candidate): economy over {no-reduction, generated} suggests the generated candidate, and over only no-reduction slots there is nothing to suggest", () => {
  assert.equal(suggestedTier(ECONOMY, [slot("Conservative", "NO_REDUCTION_NEEDED", null), slot("Balanced", "RECOMMENDABLE", 500), slot("Aggressive", "RECOMMENDABLE", 700)]), "Balanced");
  const outcome = suggest(ECONOMY, [slot("Conservative", "NO_REDUCTION_NEEDED", null), slot("Balanced", "NO_REDUCTION_NEEDED", null), slot("Aggressive", "NO_REDUCTION_NEEDED", null)]);
  assert.equal(outcome.kind, "NO_SUGGESTION");
  if (outcome.kind === "NO_SUGGESTION") assert.deepEqual([...outcome.reasonCodes], ["NO_RECOMMENDABLE_CANDIDATES"]);
});

void test("SG6: PREFER_ECONOMY with a shared minimum is NO_SUGGESTION (NO_UNIQUE_SUGGESTION) naming the tied tiers (no second key is invented to break the tie); PREFER_PRESERVATION on the same slots is still unique", () => {
  const tied = [slot("Conservative", "RECOMMENDABLE", 900), slot("Balanced", "RECOMMENDABLE", 200), slot("Aggressive", "RECOMMENDABLE", 200)];
  const economy = suggest(ECONOMY, tied);
  assert.equal(economy.kind, "NO_SUGGESTION");
  if (economy.kind === "NO_SUGGESTION") {
    assert.deepEqual([...economy.reasonCodes], ["NO_UNIQUE_SUGGESTION"]);
    assert.deepEqual([...economy.tiers], ["Balanced", "Aggressive"]);
  }
  assert.equal(suggestedTier(PRESERVATION, tied), "Conservative");
  assert.equal(suggestedTier(EXACT("Balanced"), tied), "Balanced", "an explicit tier is still honoured when tiers are tied");
});

void test("SG7: with no eligible slot, PREFER_* is NO_SUGGESTION (NO_RECOMMENDABLE_CANDIDATES) -- a valid, honest result", () => {
  const none = [slot("Conservative", "EVIDENCE_INSUFFICIENT", null), slot("Balanced", "NEEDS_HUMAN_REVIEW", null), slot("Aggressive", "PRESERVATION_REJECTED", null)];
  for (const intent of [PRESERVATION, ECONOMY]) {
    const outcome = suggest(intent, none);
    assert.equal(outcome.kind, "NO_SUGGESTION");
    if (outcome.kind === "NO_SUGGESTION") {
      assert.deepEqual([...outcome.reasonCodes], ["NO_RECOMMENDABLE_CANDIDATES"]);
      assert.deepEqual([...outcome.tiers], []);
    }
  }
});

void test("SG8: only a RECOMMENDABLE or NO_REDUCTION_NEEDED slot is ever suggested, under any intent, over every disposition combination of a three-tier ladder", () => {
  const intents: readonly GeometrySelectionIntent[] = [EXACT("Conservative"), EXACT("Balanced"), EXACT("Aggressive"), PRESERVATION, ECONOMY];
  const dispositions = GEOMETRY_CANDIDATE_DISPOSITIONS;
  let suggested = 0;
  for (const first of dispositions) {
    for (const second of dispositions) {
      for (const third of dispositions) {
        const byTier = { Conservative: first, Balanced: second, Aggressive: third } as const;
        const slots = CANDIDATE_LADDER_TIERS.map((tier, index) => slot(tier, byTier[tier], 100 - index * 10));
        for (const intent of intents) {
          const outcome = suggest(intent, slots);
          if (outcome.kind === "SUGGESTED_CANDIDATE") {
            suggested += 1;
            assert.equal(byTier[outcome.tier], "RECOMMENDABLE", `${JSON.stringify(intent)} suggested ${outcome.tier} with ${byTier[outcome.tier]}`);
          }
          if (outcome.kind === "SUGGESTED_NO_REDUCTION") {
            suggested += 1;
            assert.equal(byTier[outcome.tier], "NO_REDUCTION_NEEDED", `${JSON.stringify(intent)} suggested ${outcome.tier} with ${byTier[outcome.tier]}`);
          }
          if (intent.kind === "EXACT_TIER" && (outcome.kind === "SUGGESTED_CANDIDATE" || outcome.kind === "SUGGESTED_NO_REDUCTION")) assert.equal(outcome.tier, intent.requestedTier, "EXACT_TIER never substitutes a tier");
        }
      }
    }
  }
  assert.ok(suggested > 0);
});

void test("SG9: the intent is always explicit -- an absent or unknown intent is INVALID_INPUT, there is no default intent and no default tier", () => {
  for (const intent of [undefined, null]) {
    assert.deepEqual(suggestGeometryCandidate({ intent, slots: ALL_RECOMMENDABLE } as unknown as GeometryCandidateSuggestionInput), { kind: "INVALID_INPUT", code: "INTENT_NOT_SUPPLIED", path: "intent" });
  }
  for (const intent of [{}, { kind: "PREFER_SMALLEST" }, { kind: "DEFAULT" }, "EXACT_TIER", 7]) {
    assert.deepEqual(suggestGeometryCandidate({ intent, slots: ALL_RECOMMENDABLE } as unknown as GeometryCandidateSuggestionInput), { kind: "INVALID_INPUT", code: "UNKNOWN_INTENT_KIND", path: "intent.kind" });
  }
  for (const requestedTier of [undefined, "Balance", "balanced", 2, null]) {
    assert.deepEqual(suggestGeometryCandidate({ intent: { kind: "EXACT_TIER", requestedTier }, slots: ALL_RECOMMENDABLE } as unknown as GeometryCandidateSuggestionInput), {
      kind: "INVALID_INPUT",
      code: "UNKNOWN_REQUESTED_TIER",
      path: "intent.requestedTier",
    });
  }
  assert.deepEqual(suggestGeometryCandidate({ slots: ALL_RECOMMENDABLE } as unknown as GeometryCandidateSuggestionInput), { kind: "INVALID_INPUT", code: "INTENT_NOT_SUPPLIED", path: "intent" });
});

void test("SG10: slots of different contexts are never compared (no cross-precision / cross-role / cross-source ranking): NO_SUGGESTION INVALID_SUGGESTION_SET naming exactly the keys that differ, under every intent", () => {
  const variants: readonly { readonly key: GeometrySuggestionContextKey; readonly value: string | number | null }[] = [
    { key: "sourceGraphHash", value: "sg:other" },
    { key: "contentSelectionIdentity", value: "cs:other" },
    { key: "preparedBasisIdentity", value: "basis:other" },
    { key: "preparedTriangleCount", value: 2000 },
    { key: "role", value: "ENVIRONMENT_MODULE" },
    { key: "relevance", value: "DISTANT" },
    { key: "precisionLevel", value: "PRECISION_COARSE" },
    { key: "catalogVersion", value: null },
    { key: "resolverVersion", value: "rsp6g.geometryPolicyResolver.v0" },
    { key: "catalogEvidenceDigest", value: "digest:other" },
    { key: "policyInputIdentity", value: "policy:other" },
  ];
  assert.deepEqual(
    variants.map((entry) => entry.key),
    [...GEOMETRY_SUGGESTION_CONTEXT_KEYS],
    "every homogeneity key has a mixed-set case",
  );
  for (const variant of variants) {
    const otherContext: GeometrySuggestionSlotContext = { ...CONTEXT, [variant.key]: variant.value };
    const mixed: readonly GeometryCandidateSuggestionSlot[] = [slot("Conservative", "RECOMMENDABLE", 900), slot("Balanced", "RECOMMENDABLE", 500, otherContext)];
    const intents: readonly GeometrySelectionIntent[] = [PRESERVATION, ECONOMY, EXACT("Balanced")];
    for (const intent of intents) {
      const outcome: GeometryCandidateSuggestionOutcome = suggest(intent, mixed);
      assert.equal(outcome.kind, "NO_SUGGESTION", `${variant.key} ${intent.kind}`);
      if (outcome.kind !== "NO_SUGGESTION") continue;
      assert.deepEqual([...outcome.reasonCodes], ["INVALID_SUGGESTION_SET"]);
      assert.deepEqual([...(outcome.inconsistentContextKeys ?? [])], [variant.key]);
      assert.deepEqual([...outcome.tiers], []);
      assert.deepEqual(outcome.considered.map((entry) => entry.tier), ["Conservative", "Balanced"], "every slot is still reported, none is dropped");
    }
  }
  // A whole-source run (`null` content selection) is a different context from a selected-content run, and two whole-source runs are the same context.
  const wholeSource: GeometrySuggestionSlotContext = { ...CONTEXT, contentSelectionIdentity: null };
  const selectedVersusWhole = suggest(ECONOMY, [slot("Conservative", "RECOMMENDABLE", 900), slot("Balanced", "RECOMMENDABLE", 500, wholeSource)]);
  assert.equal(selectedVersusWhole.kind === "NO_SUGGESTION" ? (selectedVersusWhole.inconsistentContextKeys ?? []).join(",") : "", "contentSelectionIdentity");
  assert.equal(suggestedTier(ECONOMY, [slot("Conservative", "RECOMMENDABLE", 900, wholeSource), slot("Balanced", "RECOMMENDABLE", 500, wholeSource)]), "Balanced");
  const several = [slot("Conservative", "RECOMMENDABLE", 900), slot("Aggressive", "RECOMMENDABLE", 200, { ...CONTEXT, precisionLevel: "PRECISION_HIGH", role: "ENVIRONMENT_MODULE" })];
  const outcome = suggest(ECONOMY, several);
  assert.equal(outcome.kind === "NO_SUGGESTION" ? (outcome.inconsistentContextKeys ?? []).join(",") : "", "role,precisionLevel", "the differing keys come back in canonical key order");
});

void test("SG10b (CORR1): slots resolved with different DF-1 policies are one NO_SUGGESTION naming policyInputIdentity, while same-policy siblings (whose candidates have different identities / RecipeHashes) stay comparable", () => {
  const otherPolicy: GeometrySuggestionSlotContext = { ...CONTEXT, policyInputIdentity: "policy:other" };
  const mixed: readonly GeometryCandidateSuggestionSlot[] = [slot("Conservative", "RECOMMENDABLE", 900), slot("Balanced", "RECOMMENDABLE", 500), slot("Aggressive", "RECOMMENDABLE", 200, otherPolicy)];
  for (const intent of [PRESERVATION, ECONOMY, EXACT("Balanced")] as const) {
    const outcome = suggest(intent, mixed);
    assert.equal(outcome.kind, "NO_SUGGESTION", intent.kind);
    if (outcome.kind !== "NO_SUGGESTION") continue;
    assert.deepEqual([...outcome.reasonCodes], ["INVALID_SUGGESTION_SET"]);
    assert.deepEqual([...(outcome.inconsistentContextKeys ?? [])], ["policyInputIdentity"]);
    assert.deepEqual([...outcome.tiers], []);
  }
  // Same policy, different candidate identities per tier (as every real ladder has): comparable, so a suggestion is made. Sameness of RecipeHash is never required.
  const siblings: readonly GeometryCandidateSuggestionSlot[] = [slot("Conservative", "RECOMMENDABLE", 900), slot("Balanced", "RECOMMENDABLE", 500), slot("Aggressive", "RECOMMENDABLE", 200)];
  assert.equal(new Set(siblings.map((entry) => entry.candidateLogicalOutputIdentity)).size, 3, "the siblings carry three different candidate identities");
  assert.equal(suggestedTier(ECONOMY, siblings), "Aggressive");
  assert.equal(suggestedTier(PRESERVATION, siblings), "Conservative");
});

void test("SG11: every invalid input shape is an explicit INVALID_INPUT with a structured code and path, and the cases cover every invalid-input code", () => {
  const withContext = (patch: Readonly<Record<string, unknown>>): unknown => ({ ...slot("Balanced", "RECOMMENDABLE", 1), context: { ...CONTEXT, ...patch } });
  const cases: readonly { readonly code: GeometrySuggestionInvalidInputCode; readonly path: string; readonly value: unknown }[] = [
    { code: "INPUT_NOT_AN_OBJECT", path: "", value: null },
    { code: "INPUT_NOT_AN_OBJECT", path: "", value: [] },
    { code: "INTENT_NOT_SUPPLIED", path: "intent", value: { slots: [] } },
    { code: "UNKNOWN_INTENT_KIND", path: "intent.kind", value: { intent: { kind: "BEST" }, slots: ALL_RECOMMENDABLE } },
    { code: "UNKNOWN_REQUESTED_TIER", path: "intent.requestedTier", value: { intent: { kind: "EXACT_TIER" }, slots: ALL_RECOMMENDABLE } },
    { code: "INVALID_SLOTS", path: "slots", value: { intent: ECONOMY, slots: "all" } },
    { code: "INVALID_SLOTS", path: "slots[0]", value: { intent: ECONOMY, slots: [null] } },
    { code: "EMPTY_SLOT_SET", path: "slots", value: { intent: ECONOMY, slots: [] } },
    { code: "UNKNOWN_TIER", path: "slots[0].tier", value: { intent: ECONOMY, slots: [{ ...slot("Balanced", "RECOMMENDABLE", 1), tier: "Medium" }] } },
    { code: "DUPLICATE_TIER", path: "slots[1].tier", value: { intent: ECONOMY, slots: [slot("Balanced", "RECOMMENDABLE", 1), slot("Balanced", "RECOMMENDABLE", 2)] } },
    { code: "UNKNOWN_DISPOSITION", path: "slots[0].disposition", value: { intent: ECONOMY, slots: [{ ...slot("Balanced", "RECOMMENDABLE", 1), disposition: "READY" }] } },
    { code: "INVALID_SLOT_CONTEXT", path: "slots[0].context", value: { intent: ECONOMY, slots: [{ ...slot("Balanced", "RECOMMENDABLE", 1), context: undefined }] } },
    { code: "INVALID_SLOT_CONTEXT", path: "slots[0].context.precisionLevel", value: { intent: ECONOMY, slots: [withContext({ precisionLevel: "" })] } },
    { code: "INVALID_SLOT_CONTEXT", path: "slots[0].context.contentSelectionIdentity", value: { intent: ECONOMY, slots: [withContext({ contentSelectionIdentity: "" })] } },
    { code: "INVALID_SLOT_CONTEXT", path: "slots[0].context.catalogVersion", value: { intent: ECONOMY, slots: [withContext({ catalogVersion: 3 })] } },
    { code: "INVALID_SLOT_CONTEXT", path: "slots[0].context.policyInputIdentity", value: { intent: ECONOMY, slots: [withContext({ policyInputIdentity: "" })] } },
    { code: "INVALID_SLOT_CONTEXT", path: "slots[0].context.policyInputIdentity", value: { intent: ECONOMY, slots: [withContext({ policyInputIdentity: null })] } },
    { code: "INVALID_SLOT_CONTEXT", path: "slots[0].context.preparedTriangleCount", value: { intent: ECONOMY, slots: [withContext({ preparedTriangleCount: 0 })] } },
    { code: "INVALID_TRIANGLE_COUNT", path: "slots[0].candidateTriangleCount", value: { intent: ECONOMY, slots: [slot("Balanced", "RECOMMENDABLE", -1)] } },
    { code: "INVALID_TRIANGLE_COUNT", path: "slots[0].candidateTriangleCount", value: { intent: ECONOMY, slots: [slot("Balanced", "RECOMMENDABLE", 1.5)] } },
    { code: "INVALID_TRIANGLE_COUNT", path: "slots[0].candidateTriangleCount", value: { intent: ECONOMY, slots: [slot("Balanced", "RECOMMENDABLE", null)] } },
    { code: "INVALID_TRIANGLE_COUNT", path: "slots[0].candidateTriangleCount", value: { intent: ECONOMY, slots: [{ ...slot("Balanced", "EVIDENCE_INSUFFICIENT", null), candidateTriangleCount: "12" }] } },
    { code: "INVALID_LOGICAL_OUTPUT_IDENTITY", path: "slots[0].candidateLogicalOutputIdentity", value: { intent: ECONOMY, slots: [{ ...slot("Balanced", "RECOMMENDABLE", 1), candidateLogicalOutputIdentity: null }] } },
    { code: "INVALID_LOGICAL_OUTPUT_IDENTITY", path: "slots[0].candidateLogicalOutputIdentity", value: { intent: ECONOMY, slots: [{ ...slot("Balanced", "EVIDENCE_INSUFFICIENT", null), candidateLogicalOutputIdentity: 7 }] } },
    { code: "INVALID_DISTINGUISHABILITY_EVIDENCE", path: "tierDistinguishability", value: { intent: ECONOMY, slots: ALL_RECOMMENDABLE, tierDistinguishability: null } },
    { code: "INVALID_DISTINGUISHABILITY_EVIDENCE", path: "tierDistinguishability.pairs[0].higher", value: { intent: ECONOMY, slots: ALL_RECOMMENDABLE, tierDistinguishability: { pairs: [pair("Conservative", "Aggressive", "INDISTINGUISHABLE")] } } },
    { code: "INVALID_DISTINGUISHABILITY_EVIDENCE", path: "tierDistinguishability.pairs[0].verdict", value: { intent: ECONOMY, slots: ALL_RECOMMENDABLE, tierDistinguishability: { pairs: [{ lower: "Conservative", higher: "Balanced", verdict: "SAME" }] } } },
    { code: "REQUESTED_TIER_NOT_IN_SET", path: "intent.requestedTier", value: { intent: EXACT("Aggressive"), slots: [slot("Balanced", "RECOMMENDABLE", 1)] } },
  ];
  for (const [index, entry] of cases.entries()) {
    const outcome = suggestGeometryCandidate(entry.value as GeometryCandidateSuggestionInput);
    assert.deepEqual(outcome, { kind: "INVALID_INPUT", code: entry.code, path: entry.path }, `case ${String(index)}`);
  }
  assert.deepEqual([...new Set(cases.map((entry) => entry.code))].sort(), [...GEOMETRY_SUGGESTION_INVALID_INPUT_CODES].sort());
});

void test("SG12: the result carries the versions, the explicit intent, every considered slot (canonical order), the chosen tier / count / identity REFERENCE and the reasons -- no candidate bytes, no score, no adoption", () => {
  const outcome = suggest(ECONOMY, [...ALL_RECOMMENDABLE].reverse());
  assert.deepEqual(outcome, {
    selectionIntentVersion: GEOMETRY_SELECTION_INTENT_VERSION,
    candidateSuggestionVersion: GEOMETRY_CANDIDATE_SUGGESTION_VERSION,
    intent: ECONOMY,
    considered: [
      { tier: "Conservative", disposition: "RECOMMENDABLE", candidateTriangleCount: 900, candidateLogicalOutputIdentity: "loi:Conservative" },
      { tier: "Balanced", disposition: "RECOMMENDABLE", candidateTriangleCount: 500, candidateLogicalOutputIdentity: "loi:Balanced" },
      { tier: "Aggressive", disposition: "RECOMMENDABLE", candidateTriangleCount: 200, candidateLogicalOutputIdentity: "loi:Aggressive" },
    ],
    kind: "SUGGESTED_CANDIDATE",
    tier: "Aggressive",
    disposition: "RECOMMENDABLE",
    candidateTriangleCount: 200,
    candidateLogicalOutputIdentity: "loi:Aggressive",
    reasonCodes: ["ECONOMY_INTENT_SELECTED"],
  });
  assert.equal(GEOMETRY_SELECTION_INTENT_VERSION, "rsp6g.geometrySelectionIntent.v1");
  assert.equal(GEOMETRY_CANDIDATE_SUGGESTION_VERSION, "rsp6g.candidateSuggestion.v1");
  assert.deepEqual(JSON.parse(JSON.stringify(outcome)), outcome);
  assert.deepEqual(Object.keys(outcome).sort(), ["candidateLogicalOutputIdentity", "candidateSuggestionVersion", "candidateTriangleCount", "considered", "disposition", "intent", "kind", "reasonCodes", "selectionIntentVersion", "tier"]);
});

void test("SG13: the suggestion is pure -- a deeply frozen input works, is not mutated, and the result is independent of slot order and repeated calls", () => {
  const frozen = Object.freeze({
    intent: Object.freeze({ ...ECONOMY }),
    slots: Object.freeze(ALL_RECOMMENDABLE.map((entry) => Object.freeze({ ...entry, context: Object.freeze({ ...entry.context }) }))),
    tierDistinguishability: Object.freeze({ pairs: Object.freeze([Object.freeze(pair("Balanced", "Aggressive", "DISTINGUISHABLE"))]) }),
  });
  const before = structuredClone(frozen);
  const first = suggestGeometryCandidate(frozen);
  assert.deepEqual(frozen, before);
  assert.deepEqual(suggestGeometryCandidate({ intent: ECONOMY, slots: [...ALL_RECOMMENDABLE].reverse(), tierDistinguishability: evidenceOf(pair("Balanced", "Aggressive", "DISTINGUISHABLE")) }), first);
  assert.deepEqual(suggestGeometryCandidate(frozen), first);
});

void test("SG14: PREFER_ECONOMY is not 'smallest overall' -- a RECOMMENDABLE slot with MORE triangles is chosen over a smaller NOT-recommendable slot, and a zero-triangle RECOMMENDABLE slot is a legal minimum", () => {
  const slots = [slot("Conservative", "RECOMMENDABLE", 900), slot("Balanced", "PRESERVATION_REJECTED", 5), slot("Aggressive", "INTEGRITY_REJECTED", 0)];
  assert.equal(suggestedTier(ECONOMY, slots), "Conservative");
  assert.equal(suggestedTier(ECONOMY, [slot("Conservative", "RECOMMENDABLE", 900), slot("Balanced", "RECOMMENDABLE", 0)]), "Balanced");
});

void test("SG15: INDISTINGUISHABLE adjacent top choices yield NO_UNIQUE_SUGGESTION + TIER_INDISTINGUISHABLE for both PREFER_* intents; absent, DISTINGUISHABLE, NOT_APPLICABLE or non-adjacent evidence claims nothing; EXACT_TIER is never overridden", () => {
  const indistinguishable = evidenceOf(pair("Conservative", "Balanced", "INDISTINGUISHABLE"), pair("Balanced", "Aggressive", "INDISTINGUISHABLE"));
  // PREFER_PRESERVATION: the top two are Conservative and Balanced.
  const preservation = suggest(PRESERVATION, ALL_RECOMMENDABLE, indistinguishable);
  assert.equal(preservation.kind, "NO_SUGGESTION");
  if (preservation.kind === "NO_SUGGESTION") {
    assert.deepEqual([...preservation.reasonCodes], ["NO_UNIQUE_SUGGESTION", "TIER_INDISTINGUISHABLE"]);
    assert.deepEqual([...preservation.tiers], ["Conservative", "Balanced"]);
    assert.deepEqual(preservation.indistinguishablePairs, [pair("Conservative", "Balanced", "INDISTINGUISHABLE")]);
  }
  // PREFER_ECONOMY: Aggressive is the unique minimum, Balanced the runner-up; the Balanced|Aggressive pair decides.
  const economy = suggest(ECONOMY, ALL_RECOMMENDABLE, indistinguishable);
  assert.equal(economy.kind, "NO_SUGGESTION");
  if (economy.kind === "NO_SUGGESTION") {
    assert.deepEqual([...economy.reasonCodes], ["NO_UNIQUE_SUGGESTION", "TIER_INDISTINGUISHABLE"]);
    assert.deepEqual([...economy.tiers], ["Balanced", "Aggressive"]);
    assert.deepEqual(economy.indistinguishablePairs, [pair("Balanced", "Aggressive", "INDISTINGUISHABLE")]);
  }
  // Only the pair that actually competes matters.
  assert.equal(suggestedTier(PRESERVATION, ALL_RECOMMENDABLE, evidenceOf(pair("Balanced", "Aggressive", "INDISTINGUISHABLE"))), "Conservative");
  assert.equal(suggestedTier(ECONOMY, ALL_RECOMMENDABLE, evidenceOf(pair("Conservative", "Balanced", "INDISTINGUISHABLE"))), "Aggressive");
  // Absent evidence, DISTINGUISHABLE and NOT_APPLICABLE claim no ambiguity.
  for (const evidence of [undefined, evidenceOf(), evidenceOf(pair("Conservative", "Balanced", "DISTINGUISHABLE"), pair("Balanced", "Aggressive", "NOT_APPLICABLE"))]) {
    assert.equal(suggestedTier(PRESERVATION, ALL_RECOMMENDABLE, evidence), "Conservative");
    assert.equal(suggestedTier(ECONOMY, ALL_RECOMMENDABLE, evidence), "Aggressive");
  }
  // The top two being NON-adjacent (Balanced is not eligible) is not a claim the adjacent evidence can make.
  const gap = [slot("Conservative", "RECOMMENDABLE", 900), slot("Balanced", "PRESERVATION_REJECTED", null), slot("Aggressive", "RECOMMENDABLE", 200)];
  assert.equal(suggestedTier(PRESERVATION, gap, indistinguishable), "Conservative");
  assert.equal(suggestedTier(ECONOMY, gap, indistinguishable), "Aggressive");
  // EXACT_TIER always honours the explicit request.
  for (const tier of CANDIDATE_LADDER_TIERS) assert.equal(suggestedTier(EXACT(tier), ALL_RECOMMENDABLE, indistinguishable), tier);
  // Indistinguishability never makes an ineligible slot eligible: with Balanced unsafe the only eligible choice is unique.
  assert.equal(suggestedTier(PRESERVATION, [slot("Conservative", "RECOMMENDABLE", 900), slot("Balanced", "NEEDS_HUMAN_REVIEW", null), slot("Aggressive", "NOT_EVALUATED", null)], indistinguishable), "Conservative");
});

void test("SG16: the verdict vocabulary is the D distinguishability vocabulary and a no-reduction top choice needs no distinguishability evidence", () => {
  assert.deepEqual([...GEOMETRY_TIER_DISTINGUISHABILITY_VERDICTS], ["DISTINGUISHABLE", "INDISTINGUISHABLE", "NOT_APPLICABLE"]);
  const slots = [slot("Conservative", "NO_REDUCTION_NEEDED", null), slot("Balanced", "RECOMMENDABLE", 500), slot("Aggressive", "RECOMMENDABLE", 200)];
  const outcome = suggest(PRESERVATION, slots, evidenceOf(pair("Conservative", "Balanced", "INDISTINGUISHABLE")));
  assert.equal(outcome.kind, "SUGGESTED_NO_REDUCTION");
});

void test("SG17: the suggestion's observable output never depends on a hidden default -- the same slots under the three intents are three explicit, independent results", () => {
  const results = [PRESERVATION, ECONOMY, EXACT("Balanced")].map((intent) => suggest(intent, ALL_RECOMMENDABLE));
  assert.deepEqual(results.map((outcome) => (outcome.kind === "SUGGESTED_CANDIDATE" ? outcome.tier : outcome.kind)), ["Conservative", "Aggressive", "Balanced"]);
});

// ---------------------------------------------------------------------------
// SV: the Layer-2 vocabulary is separate from Layer 1's and from the gate's
// ---------------------------------------------------------------------------

void test("SV1: MECHANICAL -- the suggestion vocabulary (intent kinds, reason codes, verdicts, outcome kinds, context keys) shares no value with dispositions, disposition reasons, disposition invalid codes or gate statuses", () => {
  const layer2 = new Set<string>([
    ...GEOMETRY_SELECTION_INTENT_KINDS,
    ...GEOMETRY_SUGGESTION_REASON_CODES,
    "SUGGESTED_CANDIDATE",
    "SUGGESTED_NO_REDUCTION",
    "NO_SUGGESTION",
  ]);
  const layer1: readonly (readonly string[])[] = [
    GEOMETRY_CANDIDATE_DISPOSITIONS,
    GEOMETRY_CANDIDATE_DISPOSITION_REASON_CODES,
    GEOMETRY_PRESERVATION_GATE_STATUSES,
    GEOMETRY_PRESERVATION_GATE_DISPOSITION_PRECEDENCE,
  ];
  for (const vocabulary of layer1) for (const value of vocabulary) assert.equal(layer2.has(value), false, `${value} is in both layers`);
  // The two invalid-input vocabularies may legitimately share a name only if it means the same thing; today they share only the generic one.
  const shared = GEOMETRY_SUGGESTION_INVALID_INPUT_CODES.filter((code) => (GEOMETRY_DISPOSITION_INVALID_INPUT_CODES as readonly string[]).includes(code));
  assert.deepEqual(shared, ["INPUT_NOT_AN_OBJECT"], "only the generic 'not an object' code is common to both layers");
  assert.deepEqual([...GEOMETRY_SELECTION_INTENT_KINDS], ["EXACT_TIER", "PREFER_PRESERVATION", "PREFER_ECONOMY"]);
  assert.deepEqual([...GEOMETRY_SUGGESTION_REASON_CODES], [
    "EXACT_TIER_SELECTED",
    "PRESERVATION_INTENT_SELECTED",
    "ECONOMY_INTENT_SELECTED",
    "NO_REDUCTION_OPTION_SELECTED",
    "REQUESTED_TIER_NOT_RECOMMENDABLE",
    "NO_RECOMMENDABLE_CANDIDATES",
    "NO_UNIQUE_SUGGESTION",
    "TIER_INDISTINGUISHABLE",
    "INVALID_SUGGESTION_SET",
  ]);
  assert.equal(new Set(GEOMETRY_SUGGESTION_REASON_CODES).size, GEOMETRY_SUGGESTION_REASON_CODES.length, "the reason codes are duplicate-free");
});

void test("SV2: a Layer-1 disposition is never an intent and an intent is never a disposition; RECOMMENDABLE is a standing, SUGGESTED_CANDIDATE a selection result (neither adopts)", () => {
  for (const kind of GEOMETRY_SELECTION_INTENT_KINDS) assert.equal((GEOMETRY_CANDIDATE_DISPOSITIONS as readonly string[]).includes(kind), false);
  for (const disposition of GEOMETRY_CANDIDATE_DISPOSITIONS) assert.equal((GEOMETRY_SELECTION_INTENT_KINDS as readonly string[]).includes(disposition), false);
  const outcome = suggest(EXACT("Balanced"), ALL_RECOMMENDABLE);
  assert.equal(outcome.kind, "SUGGESTED_CANDIDATE");
  assert.notEqual(outcome.kind, "RECOMMENDABLE");
  assert.equal((GEOMETRY_CANDIDATE_DISPOSITIONS as readonly string[]).includes(outcome.kind), false);
  const absent = suggest(ECONOMY, [slot("Conservative", "EVIDENCE_INSUFFICIENT", null)]);
  assert.equal((GEOMETRY_CANDIDATE_DISPOSITIONS as readonly string[]).includes(absent.kind), false);
});
