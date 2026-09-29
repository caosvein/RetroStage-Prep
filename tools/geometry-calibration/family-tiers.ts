/**
 * Turns one TEST-ONLY grid family plus one primitive's facts into the three
 * tier requests the production ladder needs. This is the single place the
 * DF-1 (target-count basis) and DF-2 (absolute step) conversions happen, and
 * both are explicit, documented and test-only (see grid.ts).
 */
import { TEST_GRID, retentionToTarget, stepFractionToAbsolute, type GridFamily } from "./grid.ts";
import { buildHarnessReferenceViews } from "./reference-views.ts";
import { LADDER_TIER_SLOTS, type PreservationSimplificationRequest, type PreservationValidationRequest, type TierRequest } from "./recipes.ts";
import type { PrimitiveBounds } from "./source-facts.ts";

export interface FamilyPlanInput {
  readonly family: GridFamily;
  /** The triangle count retention fractions are applied to (the harness passes the inspection-reported count; DF-1 is measured, not decided). */
  readonly baseTriangleCount: number;
  readonly bounds: PrimitiveBounds;
  /** Attribute semantics present on the primitive. */
  readonly attributes: readonly string[];
}

export type FamilyPlan =
  | {
      readonly kind: "PLANNED";
      readonly tiers: readonly [TierRequest, TierRequest, TierRequest];
      readonly retentionBaseTriangleCount: number | null;
      readonly boundsDiagonal: number | null;
    }
  | { readonly kind: "SKIPPED"; readonly reason: string };

function baselineSimplification(): PreservationSimplificationRequest {
  return { mode: "BASELINE", protectPrimitiveBorders: false, protectUvSeams: false, attributeWeights: [], fallback: "NONE" };
}

function protectedSimplification(): PreservationSimplificationRequest {
  const settings = TEST_GRID.protectedSimplification;
  return {
    mode: "ATTRIBUTE_AWARE",
    protectPrimitiveBorders: settings.protectPrimitiveBorders,
    protectUvSeams: settings.protectUvSeams,
    attributeWeights: settings.attributeWeights.map((entry) => ({ semantic: entry.semantic, weight: entry.weight })),
    fallback: "NONE",
  };
}

function validationRequest(bounds: PrimitiveBounds): PreservationValidationRequest {
  return {
    referenceViews: buildHarnessReferenceViews({ min: bounds.min, max: bounds.max }, TEST_GRID.referenceViewRasterSize),
    thinPartPolicy: { thinRegionMaxDistancePixels: TEST_GRID.thinPartPolicy.thinRegionMaxDistancePixels, minimumLostThinPixelsToFlag: TEST_GRID.thinPartPolicy.minimumLostThinPixelsToFlag },
    gatePolicy: {},
  };
}

export function planFamily(input: FamilyPlanInput): FamilyPlan {
  const { family, baseTriangleCount, bounds } = input;
  if (!Number.isInteger(baseTriangleCount) || baseTriangleCount < 2) {
    return { kind: "SKIPPED", reason: `base triangle count ${String(baseTriangleCount)} is below 2 (no strictly smaller target exists)` };
  }
  if (family.preservation === "EVALUATE_PROTECTED") {
    const missing = TEST_GRID.protectedSimplification.requiredAttributes.filter((semantic) => !input.attributes.includes(semantic));
    if (missing.length > 0) return { kind: "SKIPPED", reason: `primitive lacks ${missing.join(",")} (attribute-aware family not applicable)` };
  }
  if ((family.precisionStepFractions !== undefined || family.preservation !== "NONE") && !(bounds.diagonal > 0)) {
    return { kind: "SKIPPED", reason: "primitive bounds have zero diagonal" };
  }

  const targets: readonly number[] =
    family.absoluteTargets !== undefined ? [...family.absoluteTargets] : (family.retention ?? [1, 1, 1]).map((fraction) => retentionToTarget(fraction, baseTriangleCount));
  const validation = family.preservation === "NONE" ? undefined : validationRequest(bounds);
  const simplification = family.preservation === "NONE" ? undefined : family.preservation === "EVALUATE_PROTECTED" ? protectedSimplification() : baselineSimplification();

  const tiers = LADDER_TIER_SLOTS.map((tier, index): TierRequest => {
    const targetTriangleCount = targets[index];
    const targetError = family.targetError[index];
    if (targetTriangleCount === undefined || targetError === undefined) throw new RangeError(`family ${family.id} has no value for slot ${String(index)}`);
    const stepFraction = family.precisionStepFractions?.[index];
    return {
      tier,
      targetTriangleCount,
      targetError,
      ...(simplification === undefined ? {} : { preservationSimplification: simplification }),
      ...(validation === undefined ? {} : { preservationValidation: validation }),
      ...(stepFraction === undefined ? {} : { precisionStep: stepFractionToAbsolute(stepFraction, bounds.diagonal) }),
    };
  });
  const [first, second, third] = tiers;
  if (first === undefined || second === undefined || third === undefined) throw new RangeError("ladder needs exactly three tiers");
  return {
    kind: "PLANNED",
    tiers: [first, second, third],
    retentionBaseTriangleCount: family.retention === undefined ? null : baseTriangleCount,
    boundsDiagonal: family.precisionStepFractions === undefined ? null : bounds.diagonal,
  };
}
