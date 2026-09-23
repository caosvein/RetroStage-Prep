/**
 * RSP-6A: small, pure column-major 4x4 matrix helpers -- exactly glTF's
 * own matrix convention (`@retrostage-prep/inspection`'s
 * `InspectionMatrixTransform.matrix`), so no adapter-side reordering is
 * ever required. Deliberately minimal: this module exists only to support
 * transform/bounds evidence (`transform-analysis.ts`, `bounds-analysis.ts`),
 * never to perform a real coordinate conversion (Source 16 scope, not
 * RSP-6A's -- see RSP-6A prompt §13).
 */
import { NEAR_ZERO_DETERMINANT_EPSILON } from "./constants.ts";

export type Mat4 = readonly number[];
export type Vec3 = readonly [number, number, number];
export type Quat = readonly [number, number, number, number];

export const IDENTITY_MATRIX: Mat4 = Object.freeze([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);

export function isValidMat4(value: unknown): value is Mat4 {
  return Array.isArray(value) && value.length === 16 && value.every((v) => typeof v === "number" && Number.isFinite(v));
}

/** Column vectors of the 3x3 upper-left (linear) part of a column-major 4x4 matrix. */
export function basisColumns(m: Mat4): readonly [Vec3, Vec3, Vec3] {
  return [
    [m[0] as number, m[1] as number, m[2] as number],
    [m[4] as number, m[5] as number, m[6] as number],
    [m[8] as number, m[9] as number, m[10] as number],
  ];
}

export function vecLength(v: Vec3): number {
  return Math.sqrt(v[0] * v[0] + v[1] * v[1] + v[2] * v[2]);
}

/** Determinant of the 3x3 linear part (RSP-6A prompt §15: "Prefer determinant-based evidence for mirrored world transforms"). */
export function linearDeterminant(m: Mat4): number {
  const [c0, c1, c2] = basisColumns(m);
  return (
    c0[0] * (c1[1] * c2[2] - c2[1] * c1[2]) -
    c1[0] * (c0[1] * c2[2] - c2[1] * c0[2]) +
    c2[0] * (c0[1] * c1[2] - c1[1] * c0[2])
  );
}

export function isSingular(determinant: number): boolean {
  return Math.abs(determinant) < NEAR_ZERO_DETERMINANT_EPSILON;
}

export function isMirrored(determinant: number): boolean {
  return determinant < -NEAR_ZERO_DETERMINANT_EPSILON;
}

export function translationOf(m: Mat4): Vec3 {
  return [m[12] as number, m[13] as number, m[14] as number];
}

export function matrixApproxEquals(a: Mat4, b: Mat4, epsilon = 1e-9): boolean {
  for (let i = 0; i < 16; i++) {
    if (Math.abs((a[i] as number) - (b[i] as number)) > epsilon) {
      return false;
    }
  }
  return true;
}

/** Builds a column-major 4x4 matrix from glTF TRS components (translation, quaternion rotation, scale). */
export function trsToMat4(translation: Vec3, rotation: Quat, scale: Vec3): Mat4 {
  const [x, y, z, w] = rotation;
  const x2 = x + x, y2 = y + y, z2 = z + z;
  const xx = x * x2, xy = x * y2, xz = x * z2;
  const yy = y * y2, yz = y * z2, zz = z * z2;
  const wx = w * x2, wy = w * y2, wz = w * z2;
  const [sx, sy, sz] = scale;

  const m0 = (1 - (yy + zz)) * sx;
  const m1 = (xy + wz) * sx;
  const m2 = (xz - wy) * sx;
  const m4 = (xy - wz) * sy;
  const m5 = (1 - (xx + zz)) * sy;
  const m6 = (yz + wx) * sy;
  const m8 = (xz + wy) * sz;
  const m9 = (yz - wx) * sz;
  const m10 = (1 - (xx + yy)) * sz;

  return [m0, m1, m2, 0, m4, m5, m6, 0, m8, m9, m10, 0, translation[0], translation[1], translation[2], 1];
}

/** Applies a column-major 4x4 matrix to a point (used only for the local-AABB-corners world-bounds approximation in `bounds-analysis.ts`). */
export function transformPoint(m: Mat4, p: Vec3): Vec3 {
  const x = p[0], y = p[1], z = p[2];
  return [
    (m[0] as number) * x + (m[4] as number) * y + (m[8] as number) * z + (m[12] as number),
    (m[1] as number) * x + (m[5] as number) * y + (m[9] as number) * z + (m[13] as number),
    (m[2] as number) * x + (m[6] as number) * y + (m[10] as number) * z + (m[14] as number),
  ];
}

export function multiplyMat4(a: Mat4, b: Mat4): Mat4 {
  const out = new Array<number>(16).fill(0);
  for (let col = 0; col < 4; col++) {
    for (let row = 0; row < 4; row++) {
      let sum = 0;
      for (let k = 0; k < 4; k++) {
        sum += (a[k * 4 + row] as number) * (b[col * 4 + k] as number);
      }
      out[col * 4 + row] = sum;
    }
  }
  return out;
}
