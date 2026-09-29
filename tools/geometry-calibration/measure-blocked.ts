/**
 * M5: skinned and morph-target primitives must never reach Stage 40.
 *
 * The honest path (6A eligibility BLOCKED) is the regression guard: it must
 * never reach Stage 40. Because a BLOCKED eligibility already stops the
 * ladder, the harness ALSO measures the HARNESS_ASSERTED_ELIGIBLE probe
 * (eligibility forced to ELIGIBLE) to find out whether anything BELOW the
 * eligibility gate (preparation, the candidate core, Stage 40) would still
 * stop these classes. What the production stack does is recorded either way;
 * a probe in which a blocked class DID reach Stage 40 is reported as a
 * finding about where the barrier lives, never hidden and never "fixed" here.
 */
import type { BuiltCorpusAsset } from "./corpus.ts";
import { measureAssetTarget, type AssetMeasurement, type AssetMeasurementLogical, type MeasureContext } from "./measure-asset.ts";
import type { PrimitiveTarget } from "./recipes.ts";

export interface BlockedClassSummary {
  readonly honestEligibilityStatus: string;
  readonly honestEligibilityReasonCodes: readonly string[];
  readonly honestPathBlocked: boolean;
  /** REGRESSION GUARD: true when a HONEST-eligibility run had a tier whose Geometry Precision stage produced an outcome. Must be false. */
  readonly honestPathReachedStage40: boolean;
  readonly honestPathGeneratedCandidate: boolean;
  /** FINDING evidence: with eligibility FORCED to ELIGIBLE (harness-only probe), did any tier reach Stage 40 / generate a candidate? */
  readonly assertedProbeReachedStage40: boolean;
  readonly assertedProbeGeneratedCandidate: boolean;
  readonly assertedProbeCandidateKinds: readonly string[];
}

export interface BlockedClassLogical {
  readonly assetId: string;
  readonly categories: readonly string[];
  readonly summary: BlockedClassSummary;
  readonly measurement: AssetMeasurementLogical;
}

export interface BlockedClassMeasurement {
  readonly logical: BlockedClassLogical;
  readonly diagnostic: AssetMeasurement["diagnostic"];
}

const M5_FAMILY_IDS: readonly string[] = ["topology-loose", "topology+precision"];

const isGenerated = (kind: string): boolean => kind === "GENERATED" || kind === "NO_REDUCTION";

export function summarizeBlocked(measurement: AssetMeasurementLogical): BlockedClassSummary {
  const tiersOf = (mode: "HONEST" | "HARNESS_ASSERTED_ELIGIBLE") => measurement.runs.filter((run) => run.eligibilityMode === mode).flatMap((run) => run.ladder?.tiers ?? []);
  const honest = tiersOf("HONEST");
  const asserted = tiersOf("HARNESS_ASSERTED_ELIGIBLE");
  return {
    honestEligibilityStatus: measurement.inspection.eligibilityStatus,
    honestEligibilityReasonCodes: measurement.inspection.eligibilityReasonCodes,
    honestPathBlocked: honest.every((tier) => !isGenerated(tier.candidateKind)),
    honestPathReachedStage40: honest.some((tier) => tier.precision !== null),
    honestPathGeneratedCandidate: honest.some((tier) => isGenerated(tier.candidateKind)),
    assertedProbeReachedStage40: asserted.some((tier) => tier.precision !== null),
    assertedProbeGeneratedCandidate: asserted.some((tier) => isGenerated(tier.candidateKind)),
    assertedProbeCandidateKinds: [...new Set(asserted.map((tier) => tier.candidateKind))].sort(),
  };
}

export async function measureBlockedClass(ctx: MeasureContext, asset: BuiltCorpusAsset, target: PrimitiveTarget, digestOf: () => string): Promise<BlockedClassMeasurement> {
  const measurement = await measureAssetTarget({ ...ctx, familyIds: M5_FAMILY_IDS }, asset, target, digestOf);
  return {
    logical: { assetId: asset.entry.id, categories: asset.entry.categories, summary: summarizeBlocked(measurement.logical), measurement: measurement.logical },
    diagnostic: measurement.diagnostic,
  };
}
