/**
 * RSP-6G-C (C6, harness only): EVIDENCE-ONLY triangle orientation-flip and
 * sliver diagnostics.
 *
 * WHY THIS EXISTS. The RSP-6G-C gate checks silhouette, thin parts, UV-seam and
 * material-border retention, introduced zero-area triangles, retained-but-
 * collapsed protected edges, NORMAL deviation and UV introduced degeneracy. It
 * does NOT check (a) that a triangle still faces the way the source surface
 * faced, or (b) that no NEAR-degenerate sliver triangle appeared. The harness
 * therefore records both as plain diagnostics next to the gate evidence, so a
 * reviewer can see whether a candidate that passes every required gate still
 * carries invisible orientation or sliver damage (the `POTENTIAL_GATE_GAP`
 * observation the harness reports, never decides).
 *
 * WHAT THIS MODULE IS NOT. Nothing here is a gate key, a product threshold, a
 * tolerance, a recommendation or production behavior. The near-sliver quality
 * threshold is a TEST-ONLY value recorded in every summary. No function here
 * is imported by any production package.
 *
 * DEFINITIONS (all in IEEE-754 double arithmetic over the float32 inputs, no
 * randomness, no clock, no iteration over unordered collections):
 *
 *  - triangle quality `q = 4 * sqrt(3) * area / (|e0|^2 + |e1|^2 + |e2|^2)`:
 *    1 for an equilateral triangle, tending to 0 for a needle or a cap.
 *  - EXACT_DEGENERATE: a repeated vertex index, a non-finite corner position,
 *    or a cross product that is exactly zero (collinear/coincident corners).
 *    No tolerance is involved, so this class never overlaps the next two.
 *  - BELOW_PRODUCTION_ZERO_AREA_EPSILON: a non-zero area below the production
 *    zero-area epsilon (`ZERO_AREA_TRIANGLE_EPSILON`, 1e-12). The production
 *    scan COUNTS these as zero-area; here they are kept apart from the exact
 *    class so the two are distinguishable.
 *  - NEAR_SLIVER: area at or above the production epsilon but quality below the
 *    caller's threshold.
 *  - HEALTHY: everything else.
 *
 *  - orientation flip: the candidate triangle's geometric normal points against
 *    its reference normal (`dot < 0`; `dot === 0` is NOT a flip). Two reference
 *    definitions exist because two candidate shapes exist:
 *      SAME_TRIANGLE_INDEX                     candidate triangle `i` versus source
 *                                              triangle `i` (an unchanged index
 *                                              stream: position quantization).
 *      SOURCE_AREA_WEIGHTED_VERTEX_NORMALS     candidate triangle versus the sum of
 *                                              the area-weighted normals of every
 *                                              SOURCE triangle incident to its three
 *                                              corners (the candidate shares the
 *                                              source vertex domain: simplification,
 *                                              which never compacts or moves the
 *                                              prepared vertex domain).
 *    A triangle with a zero-length normal on either side is INDETERMINATE (never
 *    counted as a flip).
 */

/** Evidence layout version of this module's output; part of the logical evidence of the C harness section. */
export const ORIENTATION_SLIVER_EVIDENCE_VERSION = "rsp6gc.orientationSliver.v1" as const;

export const ORIENTATION_SLIVER_EVIDENCE_STATEMENT =
  "EVIDENCE ONLY: orientation-flip and sliver counts are harness diagnostics -- NOT gate keys, NOT product thresholds, NOT a recommendation; the near-sliver quality threshold is TEST-ONLY" as const;

/** Mirrors the production `ZERO_AREA_TRIANGLE_EPSILON`; a harness test proves the two are equal. */
export const HARNESS_ZERO_AREA_EPSILON = 1e-12 as const;

/** TEST-ONLY near-sliver quality threshold (a diagnostic default, never a product number). */
export const TEST_ONLY_NEAR_SLIVER_QUALITY_THRESHOLD = 0.05 as const;

export const TRIANGLE_CLASSES = ["EXACT_DEGENERATE", "BELOW_PRODUCTION_ZERO_AREA_EPSILON", "NEAR_SLIVER", "HEALTHY"] as const;
export type TriangleClass = (typeof TRIANGLE_CLASSES)[number];

export const TRIANGLE_CLASS_REASONS = ["REPEATED_VERTEX_INDEX", "NON_FINITE_POSITION", "EXACT_ZERO_AREA", "AREA_BELOW_PRODUCTION_EPSILON", "QUALITY_BELOW_THRESHOLD", "HEALTHY"] as const;
export type TriangleClassReason = (typeof TRIANGLE_CLASS_REASONS)[number];

export interface TriangleClassification {
  readonly triangleClass: TriangleClass;
  readonly reason: TriangleClassReason;
  readonly area: number;
  /** 0 for a class decided before quality is defined (exact degenerate); otherwise `4 * sqrt(3) * area / sum(edge^2)`. */
  readonly quality: number;
}

type NumberBuffer = ArrayLike<number>;

function checkThreshold(threshold: number): void {
  if (!(Number.isFinite(threshold) && threshold > 0 && threshold < 1)) {
    throw new RangeError(`nearSliverQualityThreshold must be in (0, 1); got ${String(threshold)}`);
  }
}

function checkTripleIndex(positions: NumberBuffer, index: number): number {
  if (!Number.isInteger(index) || index < 0 || (index + 1) * 3 > positions.length) {
    throw new RangeError(`vertex index ${String(index)} is outside the position buffer (${String(positions.length / 3)} vertices)`);
  }
  return index * 3;
}

function at(buffer: NumberBuffer, offset: number): number {
  const value = buffer[offset];
  if (value === undefined) throw new RangeError(`buffer read out of range at ${String(offset)}`);
  return value;
}

/** Classifies one triangle (indices into `positions`). */
export function classifyTriangle(positions: NumberBuffer, a: number, b: number, c: number, nearSliverQualityThreshold: number = TEST_ONLY_NEAR_SLIVER_QUALITY_THRESHOLD): TriangleClassification {
  checkThreshold(nearSliverQualityThreshold);
  const oa = checkTripleIndex(positions, a);
  const ob = checkTripleIndex(positions, b);
  const oc = checkTripleIndex(positions, c);
  if (a === b || b === c || a === c) {
    return { triangleClass: "EXACT_DEGENERATE", reason: "REPEATED_VERTEX_INDEX", area: 0, quality: 0 };
  }
  const ax = at(positions, oa);
  const ay = at(positions, oa + 1);
  const az = at(positions, oa + 2);
  const bx = at(positions, ob);
  const by = at(positions, ob + 1);
  const bz = at(positions, ob + 2);
  const cx = at(positions, oc);
  const cy = at(positions, oc + 1);
  const cz = at(positions, oc + 2);
  if (![ax, ay, az, bx, by, bz, cx, cy, cz].every(Number.isFinite)) {
    return { triangleClass: "EXACT_DEGENERATE", reason: "NON_FINITE_POSITION", area: 0, quality: 0 };
  }
  const e1x = bx - ax;
  const e1y = by - ay;
  const e1z = bz - az;
  const e2x = cx - ax;
  const e2y = cy - ay;
  const e2z = cz - az;
  const nx = e1y * e2z - e1z * e2y;
  const ny = e1z * e2x - e1x * e2z;
  const nz = e1x * e2y - e1y * e2x;
  const crossSquared = nx * nx + ny * ny + nz * nz;
  if (nx === 0 && ny === 0 && nz === 0) {
    return { triangleClass: "EXACT_DEGENERATE", reason: "EXACT_ZERO_AREA", area: 0, quality: 0 };
  }
  const area = 0.5 * Math.sqrt(crossSquared);
  const e3x = cx - bx;
  const e3y = cy - by;
  const e3z = cz - bz;
  const edgeSquaredSum = e1x * e1x + e1y * e1y + e1z * e1z + (e2x * e2x + e2y * e2y + e2z * e2z) + (e3x * e3x + e3y * e3y + e3z * e3z);
  const quality = (4 * Math.sqrt(3) * area) / edgeSquaredSum;
  if (area < HARNESS_ZERO_AREA_EPSILON) {
    return { triangleClass: "BELOW_PRODUCTION_ZERO_AREA_EPSILON", reason: "AREA_BELOW_PRODUCTION_EPSILON", area, quality };
  }
  if (quality < nearSliverQualityThreshold) {
    return { triangleClass: "NEAR_SLIVER", reason: "QUALITY_BELOW_THRESHOLD", area, quality };
  }
  return { triangleClass: "HEALTHY", reason: "HEALTHY", area, quality };
}

function triangleCountOf(indices: NumberBuffer): number {
  if (indices.length % 3 !== 0) throw new RangeError(`index count ${String(indices.length)} is not a multiple of 3`);
  return indices.length / 3;
}

export interface SliverSummary {
  readonly evidenceVersion: typeof ORIENTATION_SLIVER_EVIDENCE_VERSION;
  readonly nearSliverQualityThreshold: number;
  readonly productionZeroAreaEpsilon: number;
  readonly triangleCount: number;
  readonly exactDegenerateCount: number;
  readonly belowProductionEpsilonCount: number;
  readonly nearSliverCount: number;
  readonly healthyCount: number;
  /** Triangles the production zero-area scan would count: exact degenerate ones whose area is zero plus the sub-epsilon ones (a repeated index or non-finite corner is counted by production as a DEGENERATE triangle, not a zero-area one, so this is reported separately). */
  readonly productionComparableZeroAreaCount: number;
  /** Minimum quality over the triangles that have a defined quality (every non-exact-degenerate triangle); `null` when none. */
  readonly minimumQuality: number | null;
  /** Reason -> count, only non-zero reasons, in the closed reason order. */
  readonly reasonCounts: Readonly<Record<string, number>>;
}

/** Counts every triangle of an index stream by class. Deterministic; the stream order never matters to the counts. */
export function summarizeTriangleQuality(positions: NumberBuffer, indices: NumberBuffer, nearSliverQualityThreshold: number = TEST_ONLY_NEAR_SLIVER_QUALITY_THRESHOLD): SliverSummary {
  checkThreshold(nearSliverQualityThreshold);
  const count = triangleCountOf(indices);
  const classCounts: Record<TriangleClass, number> = { EXACT_DEGENERATE: 0, BELOW_PRODUCTION_ZERO_AREA_EPSILON: 0, NEAR_SLIVER: 0, HEALTHY: 0 };
  const reasonCounts: Record<TriangleClassReason, number> = {
    REPEATED_VERTEX_INDEX: 0,
    NON_FINITE_POSITION: 0,
    EXACT_ZERO_AREA: 0,
    AREA_BELOW_PRODUCTION_EPSILON: 0,
    QUALITY_BELOW_THRESHOLD: 0,
    HEALTHY: 0,
  };
  let minimumQuality: number | null = null;
  let exactZeroArea = 0;
  for (let t = 0; t < count; t += 1) {
    const result = classifyTriangle(positions, at(indices, t * 3), at(indices, t * 3 + 1), at(indices, t * 3 + 2), nearSliverQualityThreshold);
    classCounts[result.triangleClass] += 1;
    reasonCounts[result.reason] += 1;
    if (result.reason === "EXACT_ZERO_AREA") exactZeroArea += 1;
    if (result.reason !== "REPEATED_VERTEX_INDEX" && result.reason !== "NON_FINITE_POSITION" && result.reason !== "EXACT_ZERO_AREA") {
      minimumQuality = minimumQuality === null ? result.quality : Math.min(minimumQuality, result.quality);
    }
  }
  return {
    evidenceVersion: ORIENTATION_SLIVER_EVIDENCE_VERSION,
    nearSliverQualityThreshold,
    productionZeroAreaEpsilon: HARNESS_ZERO_AREA_EPSILON,
    triangleCount: count,
    exactDegenerateCount: classCounts.EXACT_DEGENERATE,
    belowProductionEpsilonCount: classCounts.BELOW_PRODUCTION_ZERO_AREA_EPSILON,
    nearSliverCount: classCounts.NEAR_SLIVER,
    healthyCount: classCounts.HEALTHY,
    productionComparableZeroAreaCount: exactZeroArea + classCounts.BELOW_PRODUCTION_ZERO_AREA_EPSILON,
    minimumQuality,
    reasonCounts: Object.fromEntries(TRIANGLE_CLASS_REASONS.filter((reason) => reasonCounts[reason] > 0).map((reason) => [reason, reasonCounts[reason]])),
  };
}

export interface SliverTransitionEvidence {
  readonly comparedTriangleCount: number;
  /** `FROM->TO` class pairs with a non-zero count, in the closed class order (source class major). */
  readonly transitionCounts: Readonly<Record<string, number>>;
  readonly healthyBecameNearSliver: number;
  readonly healthyBecameExactOrSubEpsilonDegenerate: number;
  readonly nearSliverBecameExactOrSubEpsilonDegenerate: number;
}

/** Per-triangle class transitions for candidates that keep the source index stream (Stage-40 position quantization). */
export function compareSliverTransitionsByIndex(
  sourcePositions: NumberBuffer,
  candidatePositions: NumberBuffer,
  indices: NumberBuffer,
  nearSliverQualityThreshold: number = TEST_ONLY_NEAR_SLIVER_QUALITY_THRESHOLD,
): SliverTransitionEvidence {
  checkThreshold(nearSliverQualityThreshold);
  const count = triangleCountOf(indices);
  const pair: Record<string, number> = {};
  let healthyBecameNearSliver = 0;
  let healthyBecameDegenerate = 0;
  let nearBecameDegenerate = 0;
  for (let t = 0; t < count; t += 1) {
    const a = at(indices, t * 3);
    const b = at(indices, t * 3 + 1);
    const c = at(indices, t * 3 + 2);
    const before = classifyTriangle(sourcePositions, a, b, c, nearSliverQualityThreshold).triangleClass;
    const after = classifyTriangle(candidatePositions, a, b, c, nearSliverQualityThreshold).triangleClass;
    const key = `${before}->${after}`;
    pair[key] = (pair[key] ?? 0) + 1;
    const afterDegenerate = after === "EXACT_DEGENERATE" || after === "BELOW_PRODUCTION_ZERO_AREA_EPSILON";
    if (before === "HEALTHY" && after === "NEAR_SLIVER") healthyBecameNearSliver += 1;
    if (before === "HEALTHY" && afterDegenerate) healthyBecameDegenerate += 1;
    if (before === "NEAR_SLIVER" && afterDegenerate) nearBecameDegenerate += 1;
  }
  const ordered: Record<string, number> = {};
  for (const from of TRIANGLE_CLASSES) {
    for (const to of TRIANGLE_CLASSES) {
      const key = `${from}->${to}`;
      const value = pair[key];
      if (value !== undefined) ordered[key] = value;
    }
  }
  return {
    comparedTriangleCount: count,
    transitionCounts: ordered,
    healthyBecameNearSliver,
    healthyBecameExactOrSubEpsilonDegenerate: healthyBecameDegenerate,
    nearSliverBecameExactOrSubEpsilonDegenerate: nearBecameDegenerate,
  };
}

export const ORIENTATION_CORRESPONDENCES = ["SAME_TRIANGLE_INDEX", "SOURCE_AREA_WEIGHTED_VERTEX_NORMALS"] as const;
export type OrientationCorrespondence = (typeof ORIENTATION_CORRESPONDENCES)[number];

export const ORIENTATION_REASONS = ["NORMAL_REVERSED", "CONSISTENT", "INDETERMINATE_DEGENERATE_CANDIDATE", "INDETERMINATE_DEGENERATE_REFERENCE"] as const;
export type OrientationReason = (typeof ORIENTATION_REASONS)[number];

export interface OrientationFlipEvidence {
  readonly evidenceVersion: typeof ORIENTATION_SLIVER_EVIDENCE_VERSION;
  readonly correspondence: OrientationCorrespondence;
  readonly comparedTriangleCount: number;
  readonly flippedTriangleCount: number;
  readonly indeterminateTriangleCount: number;
  /** Area of the flipped candidate triangles over the area of every determinate candidate triangle; 0 when there is none. */
  readonly flippedAreaFraction: number;
  /** Reason -> count, only non-zero reasons, in the closed reason order. */
  readonly reasonCounts: Readonly<Record<string, number>>;
}

interface Vec3Like {
  x: number;
  y: number;
  z: number;
}

function triangleNormal(positions: NumberBuffer, a: number, b: number, c: number): Vec3Like {
  const oa = checkTripleIndex(positions, a);
  const ob = checkTripleIndex(positions, b);
  const oc = checkTripleIndex(positions, c);
  const e1x = at(positions, ob) - at(positions, oa);
  const e1y = at(positions, ob + 1) - at(positions, oa + 1);
  const e1z = at(positions, ob + 2) - at(positions, oa + 2);
  const e2x = at(positions, oc) - at(positions, oa);
  const e2y = at(positions, oc + 1) - at(positions, oa + 1);
  const e2z = at(positions, oc + 2) - at(positions, oa + 2);
  return { x: e1y * e2z - e1z * e2y, y: e1z * e2x - e1x * e2z, z: e1x * e2y - e1y * e2x };
}

const lengthOf = (v: Vec3Like): number => Math.sqrt(v.x * v.x + v.y * v.y + v.z * v.z);
const isUsable = (v: Vec3Like): boolean => Number.isFinite(v.x) && Number.isFinite(v.y) && Number.isFinite(v.z) && lengthOf(v) > 0;

class OrientationTally {
  private flipped = 0;
  private consistent = 0;
  private candidateDegenerate = 0;
  private referenceDegenerate = 0;
  private flippedArea = 0;
  private determinateArea = 0;

  public add(candidate: Vec3Like, reference: Vec3Like): void {
    if (!isUsable(candidate)) {
      this.candidateDegenerate += 1;
      return;
    }
    if (!isUsable(reference)) {
      this.referenceDegenerate += 1;
      return;
    }
    const area = 0.5 * lengthOf(candidate);
    const dot = candidate.x * reference.x + candidate.y * reference.y + candidate.z * reference.z;
    this.determinateArea += area;
    if (dot < 0) {
      this.flipped += 1;
      this.flippedArea += area;
    } else {
      this.consistent += 1;
    }
  }

  public finish(correspondence: OrientationCorrespondence, comparedTriangleCount: number): OrientationFlipEvidence {
    const counts: Record<OrientationReason, number> = {
      NORMAL_REVERSED: this.flipped,
      CONSISTENT: this.consistent,
      INDETERMINATE_DEGENERATE_CANDIDATE: this.candidateDegenerate,
      INDETERMINATE_DEGENERATE_REFERENCE: this.referenceDegenerate,
    };
    return {
      evidenceVersion: ORIENTATION_SLIVER_EVIDENCE_VERSION,
      correspondence,
      comparedTriangleCount,
      flippedTriangleCount: this.flipped,
      indeterminateTriangleCount: this.candidateDegenerate + this.referenceDegenerate,
      flippedAreaFraction: this.determinateArea > 0 ? this.flippedArea / this.determinateArea : 0,
      reasonCounts: Object.fromEntries(ORIENTATION_REASONS.filter((reason) => counts[reason] > 0).map((reason) => [reason, counts[reason]])),
    };
  }
}

/**
 * Orientation flips for a candidate that keeps the SOURCE INDEX STREAM: triangle `i` of the candidate against triangle `i` of the source
 * (`sourceIndices` and `candidateIndices` must be equal in length; positions may differ, indices are read independently so an explicitly
 * re-wound candidate index stream is what a flip looks like).
 */
export function detectOrientationFlipsBySharedIndexStream(
  sourcePositions: NumberBuffer,
  sourceIndices: NumberBuffer,
  candidatePositions: NumberBuffer,
  candidateIndices: NumberBuffer,
): OrientationFlipEvidence {
  const count = triangleCountOf(sourceIndices);
  if (triangleCountOf(candidateIndices) !== count) {
    throw new RangeError(`SAME_TRIANGLE_INDEX needs equal triangle counts; source ${String(count)}, candidate ${String(triangleCountOf(candidateIndices))}`);
  }
  const tally = new OrientationTally();
  for (let t = 0; t < count; t += 1) {
    const reference = triangleNormal(sourcePositions, at(sourceIndices, t * 3), at(sourceIndices, t * 3 + 1), at(sourceIndices, t * 3 + 2));
    const candidate = triangleNormal(candidatePositions, at(candidateIndices, t * 3), at(candidateIndices, t * 3 + 1), at(candidateIndices, t * 3 + 2));
    tally.add(candidate, reference);
  }
  return tally.finish("SAME_TRIANGLE_INDEX", count);
}

/**
 * Orientation flips for a candidate that SHARES THE SOURCE VERTEX DOMAIN but may have any index stream (simplification): each candidate
 * triangle against the sum of the area-weighted normals of every source triangle incident to its three corners.
 */
export function detectOrientationFlipsAgainstSourceVertexNormals(
  sourcePositions: NumberBuffer,
  sourceIndices: NumberBuffer,
  candidatePositions: NumberBuffer,
  candidateIndices: NumberBuffer,
): OrientationFlipEvidence {
  const sourceTriangleCount = triangleCountOf(sourceIndices);
  const vertexCount = sourcePositions.length / 3;
  const accumulated = new Float64Array(vertexCount * 3);
  for (let t = 0; t < sourceTriangleCount; t += 1) {
    const a = at(sourceIndices, t * 3);
    const b = at(sourceIndices, t * 3 + 1);
    const c = at(sourceIndices, t * 3 + 2);
    const normal = triangleNormal(sourcePositions, a, b, c);
    if (!Number.isFinite(normal.x + normal.y + normal.z)) continue;
    for (const vertex of [a, b, c]) {
      accumulated[vertex * 3] = (accumulated[vertex * 3] ?? 0) + normal.x;
      accumulated[vertex * 3 + 1] = (accumulated[vertex * 3 + 1] ?? 0) + normal.y;
      accumulated[vertex * 3 + 2] = (accumulated[vertex * 3 + 2] ?? 0) + normal.z;
    }
  }
  const candidateCount = triangleCountOf(candidateIndices);
  const tally = new OrientationTally();
  for (let t = 0; t < candidateCount; t += 1) {
    const a = at(candidateIndices, t * 3);
    const b = at(candidateIndices, t * 3 + 1);
    const c = at(candidateIndices, t * 3 + 2);
    if (a >= vertexCount || b >= vertexCount || c >= vertexCount) {
      throw new RangeError(`candidate triangle ${String(t)} references a vertex outside the source vertex domain (${String(vertexCount)} vertices)`);
    }
    const reference: Vec3Like = { x: 0, y: 0, z: 0 };
    for (const vertex of [a, b, c]) {
      reference.x += accumulated[vertex * 3] ?? 0;
      reference.y += accumulated[vertex * 3 + 1] ?? 0;
      reference.z += accumulated[vertex * 3 + 2] ?? 0;
    }
    tally.add(triangleNormal(candidatePositions, a, b, c), reference);
  }
  return tally.finish("SOURCE_AREA_WEIGHTED_VERTEX_NORMALS", candidateCount);
}
