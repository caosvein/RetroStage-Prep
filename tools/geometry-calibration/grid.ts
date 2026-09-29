/**
 * The RSP-6G-A TEST-ONLY parameter grid.
 *
 * ================================================================
 * TEST-ONLY PARAMETER GRID: NOT PRODUCT High/Medium/Coarse OR
 * Conservative/Balanced/Aggressive NUMBERS; NO DEFAULT; NO RECOMMENDATION
 * ================================================================
 *
 * The production candidate ladder has three slots named Conservative,
 * Balanced and Aggressive, and every run must fill all three. The harness
 * therefore places grid points into those slots BY POSITION ONLY: slot
 * names carry no meaning here, no value below is a product tier, and no
 * value below is a default or a recommendation. Product numbers are
 * derived from measurement in RSP-6G-D, never from this file.
 *
 * Conversions (the DF-1 / DF-2 seams, made explicit and test-only):
 *   - retention fraction -> absolute `targetTriangleCount`
 *       = clamp(round(fraction * BASE_TRIANGLE_COUNT), 1, BASE_TRIANGLE_COUNT)
 *     where BASE_TRIANGLE_COUNT is the caller-supplied base (the harness
 *     passes the inspection-reported triangle count; DF-1 is *measured*,
 *     not decided, by M4);
 *   - step fraction -> absolute position-quantization `step`
 *       = fraction * (mesh-shared bounds diagonal), rounded to 6
 *     significant digits (documented rounding rule);
 *   - the Geometry Precision intent LABEL is one fixed neutral string for
 *     every grid point (see `HARNESS_PRECISION_INTENT_LABEL`); only the
 *     absolute step matters to the quantizer.
 */
import { TEST_GRID_NOT_PRODUCT_STATEMENT, TEST_GRID_VERSION } from "./harness-version.ts";
import type { LadderTier } from "./recipes.ts";

export type SlotTriple<T> = readonly [T, T, T];

export type PreservationGridMode =
  /** No preservation request at all: pure topology candidate (legacy-shaped tier). */
  | "NONE"
  /** `BASELINE` simplification (no protection) plus 6E evaluation against harness-built views. */
  | "EVALUATE_BASELINE"
  /** `ATTRIBUTE_AWARE` simplification with border and UV-seam protection plus 6E evaluation. Skipped where the primitive lacks NORMAL or TEXCOORD_0. */
  | "EVALUATE_PROTECTED";

export interface GridFamily {
  readonly id: string;
  readonly description: string;
  /** Retention fractions of the base triangle count, per slot. Ignored when `absoluteTargets` is set. */
  readonly retention?: SlotTriple<number>;
  /** Absolute triangle targets per slot (very-low-target boundary probing). */
  readonly absoluteTargets?: SlotTriple<number>;
  /** `targetError` per slot, each in [0, 1] (the production parser's range). */
  readonly targetError: SlotTriple<number>;
  /** Position-quantization step as a fraction of the mesh-shared bounds diagonal, per slot. Omit for no Geometry Precision request. */
  readonly precisionStepFractions?: SlotTriple<number>;
  readonly preservation: PreservationGridMode;
}

export interface TestGrid {
  readonly version: typeof TEST_GRID_VERSION;
  readonly statement: typeof TEST_GRID_NOT_PRODUCT_STATEMENT;
  readonly families: readonly GridFamily[];
  /** Raster size of the harness-only reference views (test-only). */
  readonly referenceViewRasterSize: number;
  /** Thin-part detector policy passed to the evaluator (test-only; the evaluator has no default). */
  readonly thinPartPolicy: { readonly thinRegionMaxDistancePixels: number; readonly minimumLostThinPixelsToFlag: number };
  /** Settings of the `EVALUATE_PROTECTED` mode (test-only; the simplifier has no default weights). */
  readonly protectedSimplification: {
    readonly protectPrimitiveBorders: boolean;
    readonly protectUvSeams: boolean;
    readonly attributeWeights: readonly { readonly semantic: string; readonly weight: number }[];
    /** Attribute semantics the primitive must carry for the mode to apply; otherwise the family is recorded as skipped. */
    readonly requiredAttributes: readonly string[];
  };
}

export const TEST_GRID: TestGrid = {
  version: TEST_GRID_VERSION,
  statement: TEST_GRID_NOT_PRODUCT_STATEMENT,
  referenceViewRasterSize: 64,
  thinPartPolicy: { thinRegionMaxDistancePixels: 1, minimumLostThinPixelsToFlag: 2 },
  protectedSimplification: {
    protectPrimitiveBorders: true,
    protectUvSeams: true,
    attributeWeights: [
      { semantic: "NORMAL", weight: 1 },
      { semantic: "TEXCOORD_0", weight: 1 },
    ],
    requiredAttributes: ["NORMAL", "TEXCOORD_0"],
  },
  families: [
    {
      id: "topology-loose",
      description: "Target-driven reduction (targetError 1 never binds): what triangle counts the simplifier reaches, with 6E baseline evaluation.",
      retention: [0.75, 0.5, 0.25],
      targetError: [1, 1, 1],
      preservation: "EVALUATE_BASELINE",
    },
    {
      id: "topology-bounded",
      description: "Error-bounded reduction (small targetError binds first): where the simplifier stops before the target, with 6E baseline evaluation.",
      retention: [0.5, 0.25, 0.1],
      targetError: [0.01, 0.02, 0.05],
      preservation: "EVALUATE_BASELINE",
    },
    {
      id: "precision-only",
      description: "Minimal topology reduction (retention 1.0 = the largest target the production request accepts, base - 1): position quantization at three absolute steps.",
      retention: [1, 1, 1],
      targetError: [1, 1, 1],
      precisionStepFractions: [0.0005, 0.002, 0.008],
      preservation: "NONE",
    },
    {
      id: "topology+precision",
      description: "Independent axes combined: identical reduction in every slot, three absolute steps, 6E baseline evaluation.",
      retention: [0.5, 0.5, 0.5],
      targetError: [1, 1, 1],
      precisionStepFractions: [0.0005, 0.002, 0.008],
      preservation: "EVALUATE_BASELINE",
    },
    {
      id: "very-low-targets",
      description: "Empty-result boundary: absolute targets of 12, 4 and 1 triangles regardless of mesh size.",
      absoluteTargets: [12, 4, 1],
      targetError: [1, 1, 1],
      preservation: "NONE",
    },
    {
      id: "preservation-protected",
      description: "ATTRIBUTE_AWARE simplification with border and UV-seam protection versus the baseline family, with 6E evaluation.",
      retention: [0.5, 0.25, 0.1],
      targetError: [1, 1, 1],
      preservation: "EVALUATE_PROTECTED",
    },
  ],
};

/** Families run by each corpus profile. */
export const PROFILE_FAMILY_IDS: Readonly<Record<"smoke" | "standard" | "extended", readonly string[]>> = {
  smoke: ["topology-loose", "precision-only"],
  standard: ["topology-loose", "topology-bounded", "precision-only", "topology+precision", "very-low-targets", "preservation-protected"],
  extended: ["topology-loose", "topology-bounded", "precision-only", "topology+precision", "very-low-targets", "preservation-protected"],
};

/**
 * DF-1 conversion (test-only): retention fraction -> absolute target.
 *
 * The production simplification request requires
 * `targetTriangleCount < preparedTriangleCount` (a strictly smaller target;
 * measured by 6G-A: an equal target is rejected as INVALID_REQUEST). A
 * retention of 1.0 therefore means "the largest target the production
 * request accepts", i.e. `base - 1`, not `base`. The result is also at least
 * 1. `base` is the caller-supplied count (the harness passes the
 * inspection-reported count); when preparation removed triangles the
 * prepared count can be lower than `base`, and the production outcome for
 * that case is recorded as evidence rather than corrected here.
 */
export function retentionToTarget(fraction: number, baseTriangleCount: number): number {
  if (!Number.isFinite(fraction) || fraction <= 0) throw new RangeError(`retention fraction must be finite and > 0; got ${String(fraction)}`);
  if (!Number.isInteger(baseTriangleCount) || baseTriangleCount < 2) throw new RangeError(`base triangle count must be an integer >= 2; got ${String(baseTriangleCount)}`);
  return Math.min(baseTriangleCount - 1, Math.max(1, Math.round(fraction * baseTriangleCount)));
}

/** Rounds to 6 significant digits: the documented rule for converting a fractional step to an absolute one. */
export function roundStep(step: number): number {
  if (!Number.isFinite(step) || step <= 0) throw new RangeError(`step must be finite and > 0; got ${String(step)}`);
  return Number(step.toPrecision(6));
}

export function stepFractionToAbsolute(fraction: number, boundsDiagonal: number): number {
  if (!Number.isFinite(fraction) || fraction <= 0) throw new RangeError(`step fraction must be finite and > 0; got ${String(fraction)}`);
  if (!Number.isFinite(boundsDiagonal) || boundsDiagonal <= 0) throw new RangeError(`bounds diagonal must be finite and > 0; got ${String(boundsDiagonal)}`);
  return roundStep(fraction * boundsDiagonal);
}

export function findFamily(id: string): GridFamily {
  const family = TEST_GRID.families.find((candidate) => candidate.id === id);
  if (family === undefined) throw new RangeError(`unknown grid family "${id}"`);
  return family;
}

export type { LadderTier };
