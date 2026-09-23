/**
 * RSP-6A prompt §14: physical dimension reporting -- local bounds,
 * world-space bounds (an AABB-of-transformed-corners approximation, which
 * is standard and always conservative/inflated for a rotated box, never
 * an exact rotated bound -- documented here rather than silently assumed),
 * and world dimensions in Prep's neutral processing unit (meters). This
 * module NEVER guesses a unit ("this must be centimeters") and NEVER
 * rescales -- RSP-6A prompt §14 is explicit that physical plausibility is
 * a separate, deliberately unassessed question from unit semantics.
 */
import { transformPoint, type Mat4, type Vec3 } from "./matrix-utils.ts";
import type { GeometryDeclaredBounds, GeometryOccurrenceTransform, NumericBuffer } from "./primitive-input.ts";
import { measured, unavailable, type AnalyzedEvidence } from "./analysis-completeness.ts";

export interface AxisAlignedBounds {
  readonly min: readonly [number, number, number];
  readonly max: readonly [number, number, number];
}

export function dimensionsOf(bounds: AxisAlignedBounds): readonly [number, number, number] {
  return [bounds.max[0] - bounds.min[0], bounds.max[1] - bounds.min[1], bounds.max[2] - bounds.min[2]];
}

/** Computes an AABB directly from raw positions -- `VALIDATED`-strength evidence (computed from actual vertex data, not merely an accessor's declared min/max). */
export function computeLocalBoundsFromPositions(positions: NumericBuffer): AxisAlignedBounds | undefined {
  const vertexCount = Math.floor(positions.length / 3);
  if (vertexCount === 0) {
    return undefined;
  }
  let minX = Number.POSITIVE_INFINITY, minY = Number.POSITIVE_INFINITY, minZ = Number.POSITIVE_INFINITY;
  let maxX = Number.NEGATIVE_INFINITY, maxY = Number.NEGATIVE_INFINITY, maxZ = Number.NEGATIVE_INFINITY;
  let sawFinite = false;
  for (let i = 0; i < vertexCount; i++) {
    const x = positions[i * 3] as number;
    const y = positions[i * 3 + 1] as number;
    const z = positions[i * 3 + 2] as number;
    if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) {
      continue;
    }
    sawFinite = true;
    if (x < minX) minX = x;
    if (y < minY) minY = y;
    if (z < minZ) minZ = z;
    if (x > maxX) maxX = x;
    if (y > maxY) maxY = y;
    if (z > maxZ) maxZ = z;
  }
  if (!sawFinite) {
    return undefined;
  }
  return { min: [minX, minY, minZ], max: [maxX, maxY, maxZ] };
}

export function localBoundsFromDeclared(declared: GeometryDeclaredBounds): AxisAlignedBounds | undefined {
  if (declared.min.length !== 3 || declared.max.length !== 3) {
    return undefined;
  }
  return {
    min: [declared.min[0] as number, declared.min[1] as number, declared.min[2] as number],
    max: [declared.max[0] as number, declared.max[1] as number, declared.max[2] as number],
  };
}

/**
 * World-space bounds for one occurrence: the AABB of the local bounds' 8
 * corners transformed by the occurrence's matrix. This is a standard,
 * always-safe (never too small) approximation, not an exact rotated
 * bound -- documented on {@link WorldBoundsEvidence} so a consumer never
 * mistakes it for a tight bound.
 */
export interface WorldBoundsEvidence {
  readonly bounds: AxisAlignedBounds;
  readonly approximation: "AABB_OF_TRANSFORMED_LOCAL_CORNERS";
}

export function computeWorldBoundsForOccurrence(
  local: AxisAlignedBounds,
  matrix: Mat4,
): WorldBoundsEvidence {
  const corners: Vec3[] = [];
  for (const x of [local.min[0], local.max[0]]) {
    for (const y of [local.min[1], local.max[1]]) {
      for (const z of [local.min[2], local.max[2]]) {
        corners.push([x, y, z]);
      }
    }
  }
  let minX = Number.POSITIVE_INFINITY, minY = Number.POSITIVE_INFINITY, minZ = Number.POSITIVE_INFINITY;
  let maxX = Number.NEGATIVE_INFINITY, maxY = Number.NEGATIVE_INFINITY, maxZ = Number.NEGATIVE_INFINITY;
  for (const corner of corners) {
    const p = transformPoint(matrix, corner);
    if (p[0] < minX) minX = p[0];
    if (p[1] < minY) minY = p[1];
    if (p[2] < minZ) minZ = p[2];
    if (p[0] > maxX) maxX = p[0];
    if (p[1] > maxY) maxY = p[1];
    if (p[2] > maxZ) maxZ = p[2];
  }
  return {
    bounds: { min: [minX, minY, minZ], max: [maxX, maxY, maxZ] },
    approximation: "AABB_OF_TRANSFORMED_LOCAL_CORNERS",
  };
}

export function worldBoundsForOccurrence(
  local: AxisAlignedBounds | undefined,
  occurrence: GeometryOccurrenceTransform,
): AnalyzedEvidence<WorldBoundsEvidence> {
  if (local === undefined) {
    return unavailable("no local bounds available (no raw positions and no declared bounds)");
  }
  const matrix = occurrence.worldMatrix ?? occurrence.localMatrix;
  if (occurrence.worldMatrix === undefined) {
    return unavailable("occurrence did not supply a resolved world matrix");
  }
  return measured(computeWorldBoundsForOccurrence(local, matrix));
}

export function countNonFinitePositions(positions: NumericBuffer): number {
  const vertexCount = Math.floor(positions.length / 3);
  let count = 0;
  for (let i = 0; i < vertexCount; i++) {
    const x = positions[i * 3] as number;
    const y = positions[i * 3 + 1] as number;
    const z = positions[i * 3 + 2] as number;
    if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) {
      count++;
    }
  }
  return count;
}
