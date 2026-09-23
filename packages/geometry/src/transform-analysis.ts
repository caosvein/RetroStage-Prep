/**
 * RSP-6A prompt §15: transform diagnostics relevant before a topology-
 * changing operation -- identity/transformed, mirrored (negative
 * determinant), non-uniform scale, singular transform -- computed
 * separately for each occurrence (RSP-6A prompt §8/§26: a shared mesh
 * resource under two different node transforms must never collapse into
 * one answer).
 */
import {
  basisColumns,
  IDENTITY_MATRIX,
  isMirrored,
  isSingular,
  isValidMat4,
  linearDeterminant,
  matrixApproxEquals,
  vecLength,
  type Mat4,
} from "./matrix-utils.ts";
import { NON_UNIFORM_SCALE_RELATIVE_TOLERANCE } from "./constants.ts";
import type { GeometryOccurrenceTransform } from "./primitive-input.ts";
import { measured, unavailable, type AnalyzedEvidence } from "./analysis-completeness.ts";

export interface OccurrenceTransformAnalysis {
  readonly occurrenceId: string;
  readonly kind: "IDENTITY" | "TRANSFORMED" | "INVALID";
  readonly determinant: number;
  readonly mirrored: boolean;
  readonly nonUniformScale: boolean;
  readonly singular: boolean;
  /** Magnitude of each of the matrix's three basis columns -- evidence, not a TRS decomposition (which can be lossy/ambiguous for a skewed matrix). */
  readonly basisScaleMagnitudes: readonly [number, number, number];
  /**
   * CORR2 (blocker C): the EFFECTIVE transform this occurrence actually
   * renders under, from the resolved scene-graph hierarchy -- distinct
   * from every field above, which describes only this occurrence's own
   * LOCAL (parent-relative) matrix. A local-identity occurrence under a
   * mirrored/singular/non-uniform-scale PARENT must still be caught here;
   * this is what makes that possible. `nonUniformScale` is measured the
   * same way the local field above is (basis-column-length comparison),
   * just against the resolved world matrix's own basis instead.
   */
  readonly world: AnalyzedEvidence<{
    readonly determinant: number;
    readonly mirrored: boolean;
    readonly singular: boolean;
    readonly nonUniformScale: boolean;
  }>;
  /**
   * CORR2 (blocker C): depth of this occurrence's owning node in the
   * REAL resolved scene-graph hierarchy (0 for a root node with no
   * parent, 1 for a direct child of a root, and so on) -- required
   * context before a topology-changing operation, per RSP-6A CORR2 §4.
   * `undefined` only when the caller did not supply hierarchy
   * information (e.g. a direct synthetic test fixture with no scene
   * graph to walk) -- never fabricated or guessed as 0.
   */
  readonly hierarchyDepth: number | undefined;
}

function analyzeOneMatrix(m: Mat4) {
  const determinant = linearDeterminant(m);
  const mirrored = isMirrored(determinant);
  const singular = isSingular(determinant);
  return { determinant, mirrored, singular };
}

/** Same non-uniform-scale test `analyzeOccurrenceTransform` applies to a local matrix's basis columns (CORR2 blocker C), reused for the world matrix's own basis so both are measured identically. */
function nonUniformScaleOf(m: Mat4): boolean {
  const [c0, c1, c2] = basisColumns(m);
  const lengths: readonly [number, number, number] = [vecLength(c0), vecLength(c1), vecLength(c2)];
  const maxLength = Math.max(...lengths);
  return maxLength > 0 && lengths.some((len) => Math.abs(len - maxLength) / maxLength > NON_UNIFORM_SCALE_RELATIVE_TOLERANCE);
}

export function analyzeOccurrenceTransform(occurrence: GeometryOccurrenceTransform): OccurrenceTransformAnalysis {
  if (!isValidMat4(occurrence.localMatrix)) {
    return {
      occurrenceId: occurrence.occurrenceId,
      kind: "INVALID",
      determinant: Number.NaN,
      mirrored: false,
      nonUniformScale: false,
      singular: true,
      basisScaleMagnitudes: [0, 0, 0],
      world: unavailable("localMatrix was not a valid finite 4x4 matrix"),
      hierarchyDepth: occurrence.hierarchyDepth,
    };
  }

  const local = occurrence.localMatrix;
  const { determinant, mirrored, singular } = analyzeOneMatrix(local);
  const [c0, c1, c2] = basisColumns(local);
  const lengths: readonly [number, number, number] = [vecLength(c0), vecLength(c1), vecLength(c2)];
  const maxLength = Math.max(...lengths);
  const nonUniformScale =
    maxLength > 0 && lengths.some((len) => Math.abs(len - maxLength) / maxLength > NON_UNIFORM_SCALE_RELATIVE_TOLERANCE);
  const kind: OccurrenceTransformAnalysis["kind"] = matrixApproxEquals(local, IDENTITY_MATRIX) ? "IDENTITY" : "TRANSFORMED";

  const world: OccurrenceTransformAnalysis["world"] =
    occurrence.worldMatrix !== undefined && isValidMat4(occurrence.worldMatrix)
      ? measured({ ...analyzeOneMatrix(occurrence.worldMatrix), nonUniformScale: nonUniformScaleOf(occurrence.worldMatrix) })
      : unavailable("occurrence did not supply a resolved world matrix");

  return {
    occurrenceId: occurrence.occurrenceId,
    kind,
    determinant,
    mirrored,
    nonUniformScale,
    singular,
    basisScaleMagnitudes: lengths,
    world,
    hierarchyDepth: occurrence.hierarchyDepth,
  };
}

export function analyzeOccurrenceTransforms(
  occurrences: readonly GeometryOccurrenceTransform[],
): readonly OccurrenceTransformAnalysis[] {
  return occurrences.map(analyzeOccurrenceTransform);
}

/** RSP-6A prompt §26: whether more than one occurrence exists (instancing/reuse) and, if so, whether their transform-diagnostic evidence actually differs -- reused as an eligibility/diagnostic input, never collapsed into a single occurrence's answer. */
export function occurrencesDifferMaterially(analyses: readonly OccurrenceTransformAnalysis[]): boolean {
  if (analyses.length < 2) {
    return false;
  }
  const first = analyses[0];
  if (first === undefined) {
    return false;
  }
  return analyses.some((a) => {
    if (a.mirrored !== first.mirrored || a.nonUniformScale !== first.nonUniformScale || a.singular !== first.singular) {
      return true;
    }
    // CORR2-FIX1: independent review found this comparison only ever
    // looked at the legacy LOCAL fields above, even though
    // `OccurrenceTransformAnalysis` also carries EFFECTIVE (world)
    // transform evidence (CORR2 blocker C) -- two occurrences can share
    // identical local evidence (e.g. both local-identity) while their
    // world evidence genuinely differs (one sits under a mirrored/
    // singular/non-uniform-scale parent, the other does not), and that
    // was previously invisible to this function and to the
    // `GEOMETRY_MULTIPLE_OCCURRENCES_DIFFER` diagnostic it feeds. Only
    // compared when BOTH occurrences actually measured world evidence --
    // per this correction's own instruction, unavailable world evidence
    // on either side must never be read as either "same" or "different".
    if (a.world.completeness === "MEASURED" && first.world.completeness === "MEASURED") {
      const worldA = a.world.value;
      const worldFirst = first.world.value;
      if (
        worldA.mirrored !== worldFirst.mirrored ||
        worldA.singular !== worldFirst.singular ||
        worldA.nonUniformScale !== worldFirst.nonUniformScale
      ) {
        return true;
      }
    }
    return false;
  });
}
