/**
 * RSP-6G-E: the thin LADDER assembly that connects Layer 1 (one disposition per slot) to Layer 2 (an explicit-intent suggestion).
 *
 * It assesses each of a ladder's tier slots with the Layer-1 adapter, keeps every slot's OWN disposition and reasons (a slot is never rewritten, relabelled
 * or dropped because another slot is better), and projects the slots onto the plain rows the pure Layer-2 suggestion consumes (`tier`, final disposition,
 * final triangle count, the candidate's `LogicalOutputIdentity` reference and the homogeneity context read from the slot's own DF-1 record and catalog
 * evidence). It never chooses, ranks or adopts: the intent is passed through from the caller, and no default intent exists.
 *
 * A generated candidate stays a DERIVED CANDIDATE. Nothing here mutates a project, creates a manifest, writes a file or calls workspace storage.
 */
import {
  CANDIDATE_LADDER_TIERS,
  suggestGeometryCandidate,
  type CandidateLadderTier,
  type GeometryCandidateSuggestionOutcome,
  type GeometryCandidateSuggestionSlot,
  type GeometrySelectionIntent,
  type GeometrySuggestionSlotContext,
  type GeometryTierDistinguishabilityEvidence,
} from "@retrostage-prep/geometry";

import {
  assessGeometryCandidateSlotDisposition,
  type GeometryCandidateSlotAssessment,
  type GeometryCandidateSlotInput,
  type GeometrySlotRun,
} from "./geometry-candidate-disposition-adapter.ts";
import { isTrustedGeometryCatalogCandidateBinding } from "./geometry-candidate-catalog-binding.ts";
import type { CandidateLadderTierExecutionResult } from "./geometry-candidate-ladder-job.ts";

/** The slot run implied by one ladder tier result: a `RAN` tier carries its job outcome, a `NOT_RUN` tier is `LADDER_TIER_NOT_RUN` (its free-text reason is never read). */
export function slotRunFromLadderTierResult(result: CandidateLadderTierExecutionResult): GeometrySlotRun {
  return result.state === "RAN" ? { kind: "SIMPLIFICATION_JOB", outcome: result.outcome } : { kind: "LADDER_TIER_NOT_RUN" };
}

export interface GeometryLadderTierSlotInput {
  readonly tier: CandidateLadderTier;
  readonly slot: GeometryCandidateSlotInput;
}

export interface GeometryLadderDispositionInput {
  /** The semantic precision-level label every slot of this ladder shares (for example the D `precisionLevel`). Explicit; never defaulted. */
  readonly precisionLevel: string;
  readonly slots: readonly GeometryLadderTierSlotInput[];
}

export const GEOMETRY_LADDER_DISPOSITION_INVALID_CODES = [
  "INPUT_NOT_AN_OBJECT",
  "INVALID_PRECISION_LEVEL",
  "INVALID_SLOTS",
  "EMPTY_SLOT_SET",
  "UNKNOWN_TIER",
  "DUPLICATE_TIER",
  "TIER_RECORD_MISMATCH",
  "PRECISION_LEVEL_MISMATCH",
  "SLOT_PRIMITIVE_MISMATCH",
  "SLOT_NOT_ASSESSED",
  "RECOMMENDABLE_SLOT_WITHOUT_CANDIDATE_REFERENCE",
] as const;
export type GeometryLadderDispositionInvalidCode = (typeof GEOMETRY_LADDER_DISPOSITION_INVALID_CODES)[number];

export type GeometryLadderAssessedSlot = {
  readonly tier: CandidateLadderTier;
  readonly assessment: Extract<GeometryCandidateSlotAssessment, { readonly kind: "ASSESSED" }>;
};

export type GeometryLadderDispositionOutcome =
  | {
      readonly kind: "ASSESSED";
      readonly precisionLevel: string;
      /** Every slot's own assessment, in the ladder's canonical tier order. */
      readonly slots: readonly GeometryLadderAssessedSlot[];
      /** The Layer-2 input rows, in the same order. Plain data: no candidate bytes. Their context is read from each slot's own DF-1 record and catalog evidence. */
      readonly suggestionSlots: readonly GeometryCandidateSuggestionSlot[];
    }
  /** One slot could not be assessed (invalid slot or evaluator input). The whole ladder fails closed: a missing slot is never treated as "not recommendable and therefore ignorable". */
  | { readonly kind: "INVALID_LADDER_INPUT"; readonly code: GeometryLadderDispositionInvalidCode; readonly path: string; readonly cause?: Exclude<GeometryCandidateSlotAssessment, { readonly kind: "ASSESSED" }> };

function fail(code: GeometryLadderDispositionInvalidCode, path: string, cause?: Exclude<GeometryCandidateSlotAssessment, { readonly kind: "ASSESSED" }>): GeometryLadderDispositionOutcome {
  return cause === undefined ? { kind: "INVALID_LADDER_INPUT", code, path } : { kind: "INVALID_LADDER_INPUT", code, path, cause };
}

function isTier(value: unknown): value is CandidateLadderTier {
  return typeof value === "string" && (CANDIDATE_LADDER_TIERS as readonly string[]).includes(value);
}

/**
 * The homogeneity context of one slot, read ONLY from the slot's own facts: the DF-1 basis (source graph, content selection -- `null` for a whole-source run --
 * and the preparation evidence the triangle count came from), its role / relevance, the ladder's precision label and the catalog / resolver generation of its
 * catalog evidence (`null` for a recipe not resolved from the governed catalog). Nothing is defaulted or invented.
 */
export function geometrySuggestionContextOfSlot(precisionLevel: string, slot: GeometryCandidateSlotInput): GeometrySuggestionSlotContext {
  const { record, catalogEvidence } = slot;
  return {
    sourceGraphHash: record.basis.identity.sourceGraphHash,
    contentSelectionIdentity: record.basis.identity.contentSelectionIdentityValue ?? null,
    preparedBasisIdentity: record.basis.preparationEvidenceIdentity,
    preparedTriangleCount: record.basis.preparedTriangleCount,
    role: record.role,
    relevance: record.relevance,
    precisionLevel,
    catalogVersion: catalogEvidence === undefined ? null : catalogEvidence.binding.resolution.catalogVersion,
    resolverVersion: catalogEvidence === undefined ? null : catalogEvidence.binding.resolution.resolverVersion,
    catalogEvidenceDigest: catalogEvidence === undefined ? null : catalogEvidence.binding.resolution.catalogEvidenceDigest,
    // RSP-6G-E CORR1: the DF-1 policy the slot's target was resolved with. Slots of different policies are never one comparable ladder.
    policyInputIdentity: record.policyInputIdentity,
  };
}

/**
 * Assesses every supplied tier slot. Pure; the input is never mutated. Slots may be given in any order and the result is always in the ladder's canonical
 * order (so the output never depends on input order). Every slot is checked against its own DF-1 record's tier and against the ladder's precision label, and
 * all slots must belong to ONE primitive (a ladder is the tiers of one primitive; mixed primitives are never one ladder). A `RECOMMENDABLE` slot must carry
 * its final triangle count and the candidate's `LogicalOutputIdentity` (the suggestion references a candidate by identity; a recommendable slot without one is
 * refused rather than suggested without a reference).
 */
export function assessGeometryLadderDispositions(input: GeometryLadderDispositionInput): GeometryLadderDispositionOutcome {
  if (input === null || typeof input !== "object") return fail("INPUT_NOT_AN_OBJECT", "input");
  if (typeof input.precisionLevel !== "string" || input.precisionLevel.length === 0) return fail("INVALID_PRECISION_LEVEL", "precisionLevel");
  if (!Array.isArray(input.slots)) return fail("INVALID_SLOTS", "slots");
  if (input.slots.length === 0) return fail("EMPTY_SLOT_SET", "slots");

  const slotItems: readonly GeometryLadderTierSlotInput[] = input.slots;
  const byTier = new Map<CandidateLadderTier, GeometryLadderTierSlotInput>();
  for (const [index, item] of slotItems.entries()) {
    if (item === null || typeof item !== "object") return fail("INVALID_SLOTS", `slots[${String(index)}]`);
    if (!isTier(item.tier)) return fail("UNKNOWN_TIER", `slots[${String(index)}].tier`);
    if (byTier.has(item.tier)) return fail("DUPLICATE_TIER", `slots[${String(index)}].tier`);
    if (item.slot.record.tier !== item.tier) return fail("TIER_RECORD_MISMATCH", `slots[${String(index)}].slot.record.tier`);
    // An untrusted / missing binding is NOT read here (its resolution is not proven); the slot assessment below refuses it as `CATALOG_RECIPE_BINDING_MISMATCH`.
    const evidenceBinding = item.slot.catalogEvidence?.binding;
    if (isTrustedGeometryCatalogCandidateBinding(evidenceBinding) && evidenceBinding?.resolution.precisionLevel !== input.precisionLevel) {
      return fail("PRECISION_LEVEL_MISMATCH", `slots[${String(index)}].slot.catalogEvidence.binding.resolution.precisionLevel`);
    }
    const first = byTier.values().next();
    if (!first.done) {
      const firstIdentity = first.value.slot.record.basis.identity;
      const identity = item.slot.record.basis.identity;
      if (identity.primitiveLocatorValue !== firstIdentity.primitiveLocatorValue || identity.meshLocatorValue !== firstIdentity.meshLocatorValue) {
        return fail("SLOT_PRIMITIVE_MISMATCH", `slots[${String(index)}].slot.record.basis.identity`);
      }
    }
    byTier.set(item.tier, item);
  }

  const slots: GeometryLadderAssessedSlot[] = [];
  const suggestionSlots: GeometryCandidateSuggestionSlot[] = [];
  for (const tier of CANDIDATE_LADDER_TIERS) {
    const item = byTier.get(tier);
    if (item === undefined) continue;
    const assessment = assessGeometryCandidateSlotDisposition(item.slot);
    if (assessment.kind !== "ASSESSED") return fail("SLOT_NOT_ASSESSED", `slots.${tier}`, assessment);
    if (assessment.evaluation.disposition === "RECOMMENDABLE" && (assessment.candidateTriangleCount === null || assessment.candidateLogicalOutputIdentity === null)) {
      return fail("RECOMMENDABLE_SLOT_WITHOUT_CANDIDATE_REFERENCE", `slots.${tier}`);
    }
    slots.push({ tier, assessment });
    suggestionSlots.push({
      tier,
      disposition: assessment.evaluation.disposition,
      candidateTriangleCount: assessment.candidateTriangleCount,
      candidateLogicalOutputIdentity: assessment.candidateLogicalOutputIdentity,
      context: geometrySuggestionContextOfSlot(input.precisionLevel, item.slot),
    });
  }
  return { kind: "ASSESSED", precisionLevel: input.precisionLevel, slots, suggestionSlots };
}

/**
 * Layer 2 over an assessed ladder: the caller's EXPLICIT intent against the slots' final dispositions. No default intent, no fallback tier, no global
 * ranking; nothing is adopted. A thin pass-through to the pure suggestion function. Tier distinguishability evidence (for example the RSP-6G-D tables) is
 * optional, caller-supplied context: absent evidence claims nothing.
 */
export function suggestFromAssessedGeometryLadder(
  assessed: Extract<GeometryLadderDispositionOutcome, { readonly kind: "ASSESSED" }>,
  intent: GeometrySelectionIntent,
  tierDistinguishability?: GeometryTierDistinguishabilityEvidence,
): GeometryCandidateSuggestionOutcome {
  return suggestGeometryCandidate(tierDistinguishability === undefined ? { intent, slots: assessed.suggestionSlots } : { intent, slots: assessed.suggestionSlots, tierDistinguishability });
}
