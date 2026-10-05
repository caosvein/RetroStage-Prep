/**
 * RSP-6G-E (Layer 2): the pure EXPLICIT-INTENT candidate suggestion.
 *
 * `suggestGeometryCandidate` consumes only the FINAL Layer-1 dispositions (plus the tier, the final triangle count and `LogicalOutputIdentity` of each
 * slot, the slot's homogeneity context, and optional caller-supplied tier distinguishability evidence) and the caller's EXPLICIT intent, and returns at most
 * ONE suggested slot, by reference. See `geometry-candidate-suggestion-types.ts` for the three intents and the rules they follow. In short:
 *
 *  - only a `RECOMMENDABLE` slot (a generated candidate) or a `NO_REDUCTION_NEEDED` slot (the explicit "keep the prepared geometry" option) is eligible; every
 *    other slot is never suggested, whatever its size;
 *  - `EXACT_TIER` never falls back to another tier;
 *  - `PREFER_PRESERVATION` takes the least transformed eligible option in the ladder's own declared order (no-reduction first, then Conservative, ...);
 *  - `PREFER_ECONOMY` compares only `RECOMMENDABLE` slots by final triangle count, and a tie is `NO_UNIQUE_SUGGESTION`;
 *  - the two competing top choices of a PREFER_* intent being adjacent, `INDISTINGUISHABLE` tiers is `NO_UNIQUE_SUGGESTION` + `TIER_INDISTINGUISHABLE`;
 *  - slots of different contexts (source, content selection, prepared basis, role, relevance, precision level, catalog / resolver generation) are never
 *    compared (`INVALID_SUGGESTION_SET`);
 *  - there is no default intent, no score and no global ranking, and nothing is adopted, written or exported.
 *
 * PURE and total: no I/O, no clock, no randomness; structurally invalid input is an explicit `INVALID_INPUT` outcome, never a throw.
 */
import { CANDIDATE_LADDER_TIERS, type CandidateLadderTier } from "./candidate-ladder-version.ts";
import { GEOMETRY_CANDIDATE_DISPOSITIONS } from "./geometry-candidate-disposition-vocabulary.ts";
import {
  GEOMETRY_CANDIDATE_SUGGESTION_VERSION,
  GEOMETRY_SELECTION_INTENT_KINDS,
  GEOMETRY_SELECTION_INTENT_VERSION,
  GEOMETRY_SUGGESTION_CONTEXT_KEYS,
  GEOMETRY_SUGGESTION_REASON_CODES,
  GEOMETRY_TIER_DISTINGUISHABILITY_VERDICTS,
  type GeometryCandidateSuggestionConsideredSlot,
  type GeometryCandidateSuggestionInput,
  type GeometryCandidateSuggestionOutcome,
  type GeometryCandidateSuggestionSlot,
  type GeometrySelectionIntent,
  type GeometrySuggestionContextKey,
  type GeometrySuggestionInvalidInputCode,
  type GeometrySuggestionReasonCode,
  type GeometrySuggestionSlotContext,
  type GeometryTierDistinguishabilityPair,
} from "./geometry-candidate-suggestion-types.ts";

type Ok<T> = { readonly ok: true; readonly value: T };
type Fail = { readonly ok: false; readonly code: GeometrySuggestionInvalidInputCode; readonly path: string };
type Parsed<T> = Ok<T> | Fail;

function ok<T>(value: T): Ok<T> {
  return { ok: true, value };
}
function fail(code: GeometrySuggestionInvalidInputCode, path: string): Fail {
  return { ok: false, code, path };
}
function isRecord(value: unknown): value is Readonly<Record<string, unknown>> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
function isOneOf<T extends string>(list: readonly T[], value: unknown): value is T {
  return typeof value === "string" && (list as readonly string[]).includes(value);
}
function isNonNegativeSafeInteger(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
}
function isNonEmptyString(value: unknown): value is string {
  return typeof value === "string" && value.length > 0;
}
function tierIndex(tier: CandidateLadderTier): number {
  return CANDIDATE_LADDER_TIERS.indexOf(tier);
}

function parseIntent(raw: unknown): Parsed<GeometrySelectionIntent> {
  if (raw === undefined || raw === null) return fail("INTENT_NOT_SUPPLIED", "intent");
  if (!isRecord(raw) || !isOneOf(GEOMETRY_SELECTION_INTENT_KINDS, raw["kind"])) return fail("UNKNOWN_INTENT_KIND", "intent.kind");
  const kind = raw["kind"];
  if (kind === "EXACT_TIER") {
    const requestedTier = raw["requestedTier"];
    return isOneOf(CANDIDATE_LADDER_TIERS, requestedTier) ? ok({ kind: "EXACT_TIER", requestedTier }) : fail("UNKNOWN_REQUESTED_TIER", "intent.requestedTier");
  }
  return ok({ kind });
}

const REQUIRED_STRING_CONTEXT_KEYS = ["sourceGraphHash", "preparedBasisIdentity", "role", "relevance", "precisionLevel", "policyInputIdentity"] as const;
const NULLABLE_STRING_CONTEXT_KEYS = ["contentSelectionIdentity", "catalogVersion", "resolverVersion", "catalogEvidenceDigest"] as const;

function parseContext(raw: unknown, path: string): Parsed<GeometrySuggestionSlotContext> {
  if (!isRecord(raw)) return fail("INVALID_SLOT_CONTEXT", path);
  for (const key of REQUIRED_STRING_CONTEXT_KEYS) if (!isNonEmptyString(raw[key])) return fail("INVALID_SLOT_CONTEXT", `${path}.${key}`);
  for (const key of NULLABLE_STRING_CONTEXT_KEYS) if (raw[key] !== null && !isNonEmptyString(raw[key])) return fail("INVALID_SLOT_CONTEXT", `${path}.${key}`);
  const preparedTriangleCount = raw["preparedTriangleCount"];
  if (typeof preparedTriangleCount !== "number" || !Number.isSafeInteger(preparedTriangleCount) || preparedTriangleCount <= 0) return fail("INVALID_SLOT_CONTEXT", `${path}.preparedTriangleCount`);
  return ok({
    sourceGraphHash: raw["sourceGraphHash"] as string,
    contentSelectionIdentity: raw["contentSelectionIdentity"] as string | null,
    preparedBasisIdentity: raw["preparedBasisIdentity"] as string,
    preparedTriangleCount,
    role: raw["role"] as string,
    relevance: raw["relevance"] as string,
    precisionLevel: raw["precisionLevel"] as string,
    catalogVersion: raw["catalogVersion"] as string | null,
    resolverVersion: raw["resolverVersion"] as string | null,
    catalogEvidenceDigest: raw["catalogEvidenceDigest"] as string | null,
    policyInputIdentity: raw["policyInputIdentity"] as string,
  });
}

function parseSlots(raw: unknown): Parsed<readonly GeometryCandidateSuggestionSlot[]> {
  if (!Array.isArray(raw)) return fail("INVALID_SLOTS", "slots");
  const items = raw as readonly unknown[];
  if (items.length === 0) return fail("EMPTY_SLOT_SET", "slots");
  const slots: GeometryCandidateSuggestionSlot[] = [];
  for (const [index, item] of items.entries()) {
    const path = `slots[${String(index)}]`;
    if (!isRecord(item)) return fail("INVALID_SLOTS", path);
    const tier = item["tier"];
    if (!isOneOf(CANDIDATE_LADDER_TIERS, tier)) return fail("UNKNOWN_TIER", `${path}.tier`);
    if (slots.some((slot) => slot.tier === tier)) return fail("DUPLICATE_TIER", `${path}.tier`);
    const disposition = item["disposition"];
    if (!isOneOf(GEOMETRY_CANDIDATE_DISPOSITIONS, disposition)) return fail("UNKNOWN_DISPOSITION", `${path}.disposition`);
    const context = parseContext(item["context"], `${path}.context`);
    if (!context.ok) return context;
    const count = item["candidateTriangleCount"];
    if (count !== null && !isNonNegativeSafeInteger(count)) return fail("INVALID_TRIANGLE_COUNT", `${path}.candidateTriangleCount`);
    // A RECOMMENDABLE slot is a real candidate that an intent can pick, so it is the only one that must carry a real count and a real identity reference.
    if (disposition === "RECOMMENDABLE" && count === null) return fail("INVALID_TRIANGLE_COUNT", `${path}.candidateTriangleCount`);
    const identity = item["candidateLogicalOutputIdentity"];
    if (identity !== null && !isNonEmptyString(identity)) return fail("INVALID_LOGICAL_OUTPUT_IDENTITY", `${path}.candidateLogicalOutputIdentity`);
    if (disposition === "RECOMMENDABLE" && identity === null) return fail("INVALID_LOGICAL_OUTPUT_IDENTITY", `${path}.candidateLogicalOutputIdentity`);
    slots.push({ tier, disposition, candidateTriangleCount: count, candidateLogicalOutputIdentity: identity, context: context.value });
  }
  // The ladder's own declared order, never the order the caller listed the slots in.
  return ok([...slots].sort((left, right) => tierIndex(left.tier) - tierIndex(right.tier)));
}

function parseDistinguishability(raw: unknown): Parsed<readonly GeometryTierDistinguishabilityPair[]> {
  if (raw === undefined) return ok([]);
  if (!isRecord(raw) || !Array.isArray(raw["pairs"])) return fail("INVALID_DISTINGUISHABILITY_EVIDENCE", "tierDistinguishability");
  const pairs: GeometryTierDistinguishabilityPair[] = [];
  for (const [index, item] of (raw["pairs"] as readonly unknown[]).entries()) {
    const path = `tierDistinguishability.pairs[${String(index)}]`;
    if (!isRecord(item)) return fail("INVALID_DISTINGUISHABILITY_EVIDENCE", path);
    const lower = item["lower"];
    const higher = item["higher"];
    const verdict = item["verdict"];
    if (!isOneOf(CANDIDATE_LADDER_TIERS, lower)) return fail("INVALID_DISTINGUISHABILITY_EVIDENCE", `${path}.lower`);
    if (!isOneOf(CANDIDATE_LADDER_TIERS, higher) || tierIndex(higher) !== tierIndex(lower) + 1) return fail("INVALID_DISTINGUISHABILITY_EVIDENCE", `${path}.higher`);
    if (!isOneOf(GEOMETRY_TIER_DISTINGUISHABILITY_VERDICTS, verdict)) return fail("INVALID_DISTINGUISHABILITY_EVIDENCE", `${path}.verdict`);
    if (pairs.some((pair) => pair.lower === lower)) return fail("INVALID_DISTINGUISHABILITY_EVIDENCE", `${path}.lower`);
    pairs.push({ lower, higher, verdict });
  }
  return ok([...pairs].sort((left, right) => tierIndex(left.lower) - tierIndex(right.lower)));
}

function reasonCodesOf(...codes: readonly GeometrySuggestionReasonCode[]): readonly GeometrySuggestionReasonCode[] {
  return GEOMETRY_SUGGESTION_REASON_CODES.filter((code) => codes.includes(code));
}

/**
 * Suggests at most one slot, by reference, for the caller's explicit intent. Pure and total; the input is never mutated and nothing is adopted.
 */
export function suggestGeometryCandidate(input: GeometryCandidateSuggestionInput): GeometryCandidateSuggestionOutcome {
  if (!isRecord(input)) return { kind: "INVALID_INPUT", code: "INPUT_NOT_AN_OBJECT", path: "" };
  const intent = parseIntent(input.intent);
  if (!intent.ok) return { kind: "INVALID_INPUT", code: intent.code, path: intent.path };
  const parsedSlots = parseSlots(input.slots);
  if (!parsedSlots.ok) return { kind: "INVALID_INPUT", code: parsedSlots.code, path: parsedSlots.path };
  const evidence = parseDistinguishability(input.tierDistinguishability);
  if (!evidence.ok) return { kind: "INVALID_INPUT", code: evidence.code, path: evidence.path };

  const slots = parsedSlots.value;
  const considered: readonly GeometryCandidateSuggestionConsideredSlot[] = slots.map((slot) => ({
    tier: slot.tier,
    disposition: slot.disposition,
    candidateTriangleCount: slot.candidateTriangleCount,
    candidateLogicalOutputIdentity: slot.candidateLogicalOutputIdentity,
  }));
  const base = { selectionIntentVersion: GEOMETRY_SELECTION_INTENT_VERSION, candidateSuggestionVersion: GEOMETRY_CANDIDATE_SUGGESTION_VERSION, intent: intent.value, considered } as const;

  const noSuggestion = (
    reasonCodes: readonly GeometrySuggestionReasonCode[],
    tiers: readonly CandidateLadderTier[],
  ): Extract<GeometryCandidateSuggestionOutcome, { readonly kind: "NO_SUGGESTION" }> => ({ ...base, kind: "NO_SUGGESTION", reasonCodes, tiers });

  // A set that is not one homogeneous context is never compared: no ranking across sources, content selections, bases, roles, relevances or precision levels.
  const first = slots[0];
  const inconsistent: readonly GeometrySuggestionContextKey[] =
    first === undefined ? [] : GEOMETRY_SUGGESTION_CONTEXT_KEYS.filter((key) => slots.some((slot) => slot.context[key] !== first.context[key]));
  if (inconsistent.length > 0) return { ...noSuggestion(reasonCodesOf("INVALID_SUGGESTION_SET"), []), inconsistentContextKeys: inconsistent };

  const suggestedFor = (slot: GeometryCandidateSuggestionSlot, intentReason: Extract<GeometrySuggestionReasonCode, "EXACT_TIER_SELECTED" | "PRESERVATION_INTENT_SELECTED" | "ECONOMY_INTENT_SELECTED">): GeometryCandidateSuggestionOutcome => {
    if (slot.disposition === "NO_REDUCTION_NEEDED") {
      const noReductionTiers = slots.filter((entry) => entry.disposition === "NO_REDUCTION_NEEDED").map((entry) => entry.tier);
      return { ...base, kind: "SUGGESTED_NO_REDUCTION", tier: slot.tier, disposition: "NO_REDUCTION_NEEDED", noReductionTiers, reasonCodes: reasonCodesOf(intentReason, "NO_REDUCTION_OPTION_SELECTED") };
    }
    if (slot.candidateTriangleCount === null) return { kind: "INVALID_INPUT", code: "INVALID_TRIANGLE_COUNT", path: `slots.${slot.tier}.candidateTriangleCount` };
    if (slot.candidateLogicalOutputIdentity === null) return { kind: "INVALID_INPUT", code: "INVALID_LOGICAL_OUTPUT_IDENTITY", path: `slots.${slot.tier}.candidateLogicalOutputIdentity` };
    return {
      ...base,
      kind: "SUGGESTED_CANDIDATE",
      tier: slot.tier,
      disposition: "RECOMMENDABLE",
      candidateTriangleCount: slot.candidateTriangleCount,
      candidateLogicalOutputIdentity: slot.candidateLogicalOutputIdentity,
      reasonCodes: reasonCodesOf(intentReason),
    };
  };

  // Two ADJACENT ladder tiers whose supplied pair finding is INDISTINGUISHABLE. Absent or non-adjacent evidence claims nothing.
  const indistinguishablePair = (left: CandidateLadderTier, right: CandidateLadderTier): GeometryTierDistinguishabilityPair | undefined => {
    const [lower, higher] = tierIndex(left) < tierIndex(right) ? [left, right] : [right, left];
    return evidence.value.find((pair) => pair.lower === lower && pair.higher === higher && pair.verdict === "INDISTINGUISHABLE");
  };
  const ambiguous = (involved: readonly GeometryCandidateSuggestionSlot[], pairs: readonly GeometryTierDistinguishabilityPair[]): GeometryCandidateSuggestionOutcome => ({
    ...noSuggestion(reasonCodesOf("NO_UNIQUE_SUGGESTION", "TIER_INDISTINGUISHABLE"), involved.map((slot) => slot.tier)),
    indistinguishablePairs: pairs,
  });

  if (intent.value.kind === "EXACT_TIER") {
    const requestedTier = intent.value.requestedTier;
    const requested = slots.find((slot) => slot.tier === requestedTier);
    if (requested === undefined) return { kind: "INVALID_INPUT", code: "REQUESTED_TIER_NOT_IN_SET", path: "intent.requestedTier" };
    // The requested tier is the ONLY slot that can satisfy this intent: no neighbouring tier is ever substituted, and indistinguishability never overrides an explicit request.
    if (requested.disposition === "RECOMMENDABLE" || requested.disposition === "NO_REDUCTION_NEEDED") return suggestedFor(requested, "EXACT_TIER_SELECTED");
    return { ...noSuggestion(reasonCodesOf("REQUESTED_TIER_NOT_RECOMMENDABLE"), [requestedTier]), requestedTier, requestedTierDisposition: requested.disposition };
  }

  const noReduction = slots.filter((slot) => slot.disposition === "NO_REDUCTION_NEEDED");
  const generated = slots.flatMap((slot) => (slot.disposition === "RECOMMENDABLE" && slot.candidateTriangleCount !== null ? [{ slot, count: slot.candidateTriangleCount }] : []));

  if (intent.value.kind === "PREFER_PRESERVATION") {
    // The least transformed eligible option: keeping the prepared geometry, then the ladder's own order (Conservative first).
    const keep = noReduction[0];
    if (keep !== undefined) return suggestedFor(keep, "PRESERVATION_INTENT_SELECTED");
    const top = generated[0];
    if (top === undefined) return noSuggestion(reasonCodesOf("NO_RECOMMENDABLE_CANDIDATES"), []);
    const next = generated[1];
    if (next !== undefined) {
      const pair = indistinguishablePair(top.slot.tier, next.slot.tier);
      if (pair !== undefined) return ambiguous([top.slot, next.slot], [pair]);
    }
    return suggestedFor(top.slot, "PRESERVATION_INTENT_SELECTED");
  }

  // PREFER_ECONOMY: only RECOMMENDABLE generated slots are compared, by final triangle count; a shared minimum is not broken by an invented second key.
  if (generated.length === 0) return noSuggestion(reasonCodesOf("NO_RECOMMENDABLE_CANDIDATES"), []);
  const minimum = Math.min(...generated.map((entry) => entry.count));
  const atMinimum = generated.filter((entry) => entry.count === minimum);
  const only = atMinimum[0];
  if (only === undefined || atMinimum.length !== 1) return noSuggestion(reasonCodesOf("NO_UNIQUE_SUGGESTION"), atMinimum.map((entry) => entry.slot.tier));
  const others = generated.filter((entry) => entry.slot !== only.slot);
  if (others.length > 0) {
    const runnerUpCount = Math.min(...others.map((entry) => entry.count));
    const runnersUp = others.filter((entry) => entry.count === runnerUpCount);
    const pairs = runnersUp.flatMap((entry) => {
      const pair = indistinguishablePair(only.slot.tier, entry.slot.tier);
      return pair === undefined ? [] : [pair];
    });
    if (pairs.length > 0) {
      const involved = runnersUp.filter((entry) => indistinguishablePair(only.slot.tier, entry.slot.tier) !== undefined);
      return ambiguous([only.slot, ...involved.map((entry) => entry.slot)].sort((left, right) => tierIndex(left.tier) - tierIndex(right.tier)), pairs);
    }
  }
  return suggestedFor(only.slot, "ECONOMY_INTENT_SELECTED");
}
