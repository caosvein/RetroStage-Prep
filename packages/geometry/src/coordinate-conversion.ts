/**
 * RSP-6B prompt §7/§7A/§7B: explicit, provable source-to-neutral geometry
 * coordinate/unit conversion math.
 *
 * `NeutralGeometryConvention` (`@retrostage-prep/asset-semantics`) names
 * the TARGET convention (meter / +Y / right-handed) but is intentionally
 * insufficient to describe an arbitrary SOURCE convention or to define a
 * unique conversion (RSP-6B §7A: up-axis + handedness + dimensions alone
 * do not define a unique basis). This module adds the smallest correct
 * Prep-owned representation the RSP-6B prompt asks for: a mathematically
 * COMPLETE conversion descriptor supplied explicitly by the caller (never
 * inferred from geometry, never inferred from object size) --
 *
 *  - a finite, strictly positive scalar (meters per source unit), and
 *  - an explicit orthonormal source-to-neutral basis (a 3x3 rotation or
 *    rotation+reflection matrix, determinant +-1) --
 *
 * which together are enough to transform positions, normals, and tangent
 * handedness, and to invert/compose (RSP-6B §7A's own completeness bar).
 *
 * Why the basis is required to be ORTHONORMAL (RSP-6B §7A/§7B): keeping
 * unit scale factored out of the basis means the basis's inverse is
 * always exactly its transpose, so this module never needs a general
 * inverse-transpose normal-matrix computation (a correctness risk for a
 * conversion this consequential) -- applying the SAME orthonormal basis
 * to a direction vector (normal, tangent xyz) is already the
 * mathematically correct transform, and any length drift from floating-
 * point noise is corrected by renormalization (RSP-6B §7B).
 *
 * Scope (RSP-6B §7B/§7C, stated explicitly, not silently): this module's
 * `applyPositionConversion`/`applyDirectionConversion`/
 * `applyTangentConversion` transform ONE primitive's own local-space
 * vertex-domain data (positions, normals, tangent xyz+handedness) and,
 * via {@link conversionReversesParity}, tell the caller whether triangle
 * winding must also flip. They do NOT re-express node/hierarchy
 * transforms, skin inverse-bind matrices, animation transforms, morph
 * deltas, or camera/light transforms -- RSP-6B §7C requires a conversion
 * that cannot coherently update every preservation-sensitive semantic it
 * touches to be classified REVIEW_REQUIRED/UNSAFE_TO_REPAIR rather than
 * partially applied; `repair-assessment.ts` is where that classification
 * is made, using this module's pure math as one input, never silently
 * relying on this module alone to prove full-source coherence.
 *
 * Do not derive from just up-axis + handedness + dimensions (RSP-6B §7A
 * explicit prohibition) and do not infer units from object size (RSP-6B
 * §7 explicit prohibition, e.g. "0.002m tall therefore millimeters").
 * This module supplies pure math over an EXPLICIT descriptor only.
 */
import { NEUTRAL_GEOMETRY_CONVENTION, type NeutralGeometryConvention } from "@retrostage-prep/asset-semantics";
import { NEAR_ZERO_DETERMINANT_EPSILON, NEAR_ZERO_VECTOR_LENGTH_EPSILON } from "./constants.ts";
import { linearDeterminant, vecLength, type Mat4, type Vec3 } from "./matrix-utils.ts";

/**
 * A 3x3 orthonormal basis, column-major (matching `Mat4`'s own glTF-style
 * column-major convention): `columns[0..2]` is the source X axis
 * re-expressed in neutral space, `columns[3..5]` the source Y axis,
 * `columns[6..8]` the source Z axis. Orthonormality (each column unit
 * length, mutually orthogonal, determinant +-1) is a precondition this
 * module VALIDATES (`isValidSourceConversionBasis`) rather than assumes --
 * an invalid basis is never silently accepted or "corrected."
 */
export interface SourceConversionBasis {
  readonly columns: readonly [number, number, number, number, number, number, number, number, number];
}

/**
 * The complete, explicit, adapter-supplied source-to-neutral conversion
 * fact (RSP-6B §7A). Never constructed by guessing from geometry.
 */
export interface SourceCoordinateConversionDescriptor {
  /** Finite, strictly positive: how many meters one source-space unit represents. */
  readonly metersPerSourceUnit: number;
  readonly basis: SourceConversionBasis;
}

function basisColumn(basis: SourceConversionBasis, column: 0 | 1 | 2): readonly [number, number, number] {
  const c = basis.columns;
  const o = column * 3;
  return [c[o] as number, c[o + 1] as number, c[o + 2] as number];
}

function dot3(a: readonly [number, number, number], b: readonly [number, number, number]): number {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}

/** A basis-as-`Mat4` (identity translation/last row) purely so {@link linearDeterminant} (already reviewed, RSP-6A-owned) can be reused for determinant/parity evidence rather than re-implementing a 3x3 determinant here. */
function basisAsMat4(basis: SourceConversionBasis): Mat4 {
  const c = basis.columns;
  return [
    c[0], c[1], c[2], 0,
    c[3], c[4], c[5], 0,
    c[6], c[7], c[8], 0,
    0, 0, 0, 1,
  ];
}

/**
 * RSP-6B §7A: validates that `basis` is a genuine orthonormal basis --
 * every column finite, unit length, and mutually orthogonal, within the
 * same numerical-robustness epsilons the rest of this package already
 * uses (`constants.ts`). An invalid basis (non-orthonormal, non-finite,
 * near-singular) is never accepted -- callers must treat a `false` result
 * as "cannot prove this conversion is safe," never as "close enough."
 */
export function isValidSourceConversionBasis(basis: SourceConversionBasis): boolean {
  if (basis.columns.length !== 9 || !basis.columns.every((v) => Number.isFinite(v))) {
    return false;
  }
  const c0 = basisColumn(basis, 0);
  const c1 = basisColumn(basis, 1);
  const c2 = basisColumn(basis, 2);
  for (const c of [c0, c1, c2]) {
    const len = vecLength(c);
    if (!Number.isFinite(len) || Math.abs(len - 1) > NEAR_ZERO_VECTOR_LENGTH_EPSILON * 1e4) {
      // A relative unit-length tolerance tighter than "near zero" but
      // deliberately not RSP-6A's UNIT_VECTOR_LENGTH_RELATIVE_TOLERANCE
      // (that tolerance is for AUTHORED vertex-attribute evidence, which
      // may carry ordinary export-tool floating-point noise; a caller-
      // supplied conversion BASIS is expected to be exact).
      return false;
    }
  }
  if (Math.abs(dot3(c0, c1)) > 1e-6 || Math.abs(dot3(c0, c2)) > 1e-6 || Math.abs(dot3(c1, c2)) > 1e-6) {
    return false;
  }
  const det = linearDeterminant(basisAsMat4(basis));
  if (Math.abs(Math.abs(det) - 1) > 1e-6) {
    return false;
  }
  return true;
}

/** Finite and strictly positive -- RSP-6B §7 explicit requirement for `metersPerSourceUnit`. */
export function isValidMetersPerSourceUnit(value: number): boolean {
  return Number.isFinite(value) && value > 0;
}

export function isValidSourceCoordinateConversionDescriptor(
  descriptor: SourceCoordinateConversionDescriptor,
): boolean {
  return isValidMetersPerSourceUnit(descriptor.metersPerSourceUnit) && isValidSourceConversionBasis(descriptor.basis);
}

/**
 * RSP-6B §7B/§8: the basis's own determinant sign is the parity/
 * determinant evidence (RSP-6B §7A) that tells a caller whether this
 * conversion is a pure rotation (det +1, winding unaffected) or includes
 * a reflection (det -1, triangle winding must flip to keep the surface's
 * outward sense consistent -- RSP-6B §8's one explicitly-allowed
 * AUTO_SAFE winding mutation case). Never derived from signed-volume,
 * open-surface, or non-manifold evidence -- those remain source-authored-
 * winding questions this module has no opinion about (RSP-6B §8/§G).
 */
export function conversionReversesParity(descriptor: SourceCoordinateConversionDescriptor): boolean {
  return linearDeterminant(basisAsMat4(descriptor.basis)) < 0;
}

function applyBasis(basis: SourceConversionBasis, v: readonly [number, number, number]): [number, number, number] {
  const c0 = basisColumn(basis, 0);
  const c1 = basisColumn(basis, 1);
  const c2 = basisColumn(basis, 2);
  return [
    c0[0] * v[0] + c1[0] * v[1] + c2[0] * v[2],
    c0[1] * v[0] + c1[1] * v[1] + c2[1] * v[2],
    c0[2] * v[0] + c1[2] * v[1] + c2[2] * v[2],
  ];
}

/**
 * Converts one POSITION from source space to neutral space: uniform
 * scale by `metersPerSourceUnit`, then the orthonormal source->neutral
 * basis. Caller must have already validated the descriptor
 * (`isValidSourceCoordinateConversionDescriptor`) -- this function does
 * not re-validate on every call for per-vertex performance.
 */
export function applyPositionConversion(
  descriptor: SourceCoordinateConversionDescriptor,
  position: Vec3,
): Vec3 {
  const scaled: [number, number, number] = [
    position[0] * descriptor.metersPerSourceUnit,
    position[1] * descriptor.metersPerSourceUnit,
    position[2] * descriptor.metersPerSourceUnit,
  ];
  return applyBasis(descriptor.basis, scaled);
}

/**
 * Converts one DIRECTION vector (normal, or a tangent's xyz) from source
 * space to neutral space: the orthonormal basis only (no unit scale --
 * direction is unaffected by a positive uniform scale factor once
 * renormalized), then renormalized to unit length. Returns `undefined`
 * only if `direction` itself is non-finite or near-zero-length (RSP-6B
 * §8/§H: never fabricate a direction for invalid input).
 */
export function applyDirectionConversion(
  descriptor: SourceCoordinateConversionDescriptor,
  direction: Vec3,
): Vec3 | undefined {
  if (!direction.every((c) => Number.isFinite(c))) {
    return undefined;
  }
  const len = vecLength(direction);
  if (!(len > NEAR_ZERO_DETERMINANT_EPSILON)) {
    return undefined;
  }
  const rotated = applyBasis(descriptor.basis, direction);
  const rotatedLen = vecLength(rotated);
  if (!(rotatedLen > NEAR_ZERO_DETERMINANT_EPSILON)) {
    return undefined;
  }
  return [rotated[0] / rotatedLen, rotated[1] / rotatedLen, rotated[2] / rotatedLen];
}

/**
 * Converts one glTF-style TANGENT (xyz + handedness `w` in {-1, +1}) from
 * source space to neutral space (RSP-6B §7B/§8/D): the xyz direction is
 * transformed exactly like a normal, and `w` flips exactly when the
 * conversion reverses parity (RSP-6B §8: a reflection flips the
 * cross-product handedness bitangent = cross(normal, tangent.xyz) * w
 * depends on). Returns `undefined` under the same invalid-input
 * conditions as {@link applyDirectionConversion}, or if `w` is not
 * exactly +-1 (an already-invalid tangent this module never repairs).
 */
export function applyTangentConversion(
  descriptor: SourceCoordinateConversionDescriptor,
  tangent: readonly [number, number, number, number],
): readonly [number, number, number, number] | undefined {
  const [x, y, z, w] = tangent;
  if (w !== 1 && w !== -1) {
    return undefined;
  }
  const convertedXyz = applyDirectionConversion(descriptor, [x, y, z]);
  if (convertedXyz === undefined) {
    return undefined;
  }
  const flip = conversionReversesParity(descriptor);
  return [convertedXyz[0], convertedXyz[1], convertedXyz[2], flip ? -w : w];
}

// ---------------------------------------------------------------------------
// Normalization requirement resolution (RSP-6B §7/§18: was normalization
// required; was source already neutral; which descriptor was used; was it
// a no-op).
// ---------------------------------------------------------------------------

export const GEOMETRY_NORMALIZATION_OUTCOME_KINDS = [
  "ALREADY_NEUTRAL_NO_OP",
  "EXPLICIT_CONVERSION_RESOLVED",
  "SOURCE_CONVENTION_UNKNOWN",
  "INVALID_CONVERSION_DESCRIPTOR",
] as const;
export type GeometryNormalizationOutcomeKind = (typeof GEOMETRY_NORMALIZATION_OUTCOME_KINDS)[number];

export interface GeometryNormalizationOutcome {
  readonly kind: GeometryNormalizationOutcomeKind;
  readonly sourceConvention: NeutralGeometryConvention | undefined;
  /** Present only when `kind === "EXPLICIT_CONVERSION_RESOLVED"`. */
  readonly descriptor: SourceCoordinateConversionDescriptor | undefined;
  /** Present only when `kind === "EXPLICIT_CONVERSION_RESOLVED"`. */
  readonly reversesParity: boolean | undefined;
  readonly reason: string;
}

function conventionsMatch(a: NeutralGeometryConvention, b: NeutralGeometryConvention): boolean {
  return a.lengthUnit === b.lengthUnit && a.upAxis === b.upAxis && a.handedness === b.handedness;
}

/**
 * RSP-6B §7/§18: resolves whether normalization is required at all, given
 * whatever the caller can honestly supply -- a declared source format
 * convention (e.g. glTF's own known meter/+Y/right-handed convention),
 * and/or an explicit conversion descriptor for a genuinely non-neutral
 * source. Never guesses: an unknown source convention with no explicit
 * descriptor resolves to `SOURCE_CONVENTION_UNKNOWN`, not to a silent
 * no-op and not to a fabricated conversion (RSP-6B §7A/§18).
 */
export function resolveGeometryNormalization(input: {
  readonly sourceConvention?: NeutralGeometryConvention;
  readonly explicitConversionDescriptor?: SourceCoordinateConversionDescriptor;
}): GeometryNormalizationOutcome {
  if (input.sourceConvention !== undefined && conventionsMatch(input.sourceConvention, NEUTRAL_GEOMETRY_CONVENTION)) {
    return {
      kind: "ALREADY_NEUTRAL_NO_OP",
      sourceConvention: input.sourceConvention,
      descriptor: undefined,
      reversesParity: undefined,
      reason: "declared source coordinate convention already matches the neutral convention (meter/+Y/right-handed); no conversion performed.",
    };
  }
  if (input.explicitConversionDescriptor !== undefined) {
    if (!isValidSourceCoordinateConversionDescriptor(input.explicitConversionDescriptor)) {
      return {
        kind: "INVALID_CONVERSION_DESCRIPTOR",
        sourceConvention: input.sourceConvention,
        descriptor: undefined,
        reversesParity: undefined,
        reason: "the supplied conversion descriptor is not a valid finite-positive-scale, orthonormal-basis descriptor; a malformed descriptor is never silently accepted or corrected.",
      };
    }
    return {
      kind: "EXPLICIT_CONVERSION_RESOLVED",
      sourceConvention: input.sourceConvention,
      descriptor: input.explicitConversionDescriptor,
      reversesParity: conversionReversesParity(input.explicitConversionDescriptor),
      reason: "an explicit, validated source-to-neutral conversion descriptor was supplied.",
    };
  }
  return {
    kind: "SOURCE_CONVENTION_UNKNOWN",
    sourceConvention: input.sourceConvention,
    descriptor: undefined,
    reversesParity: undefined,
    reason: "no declared source coordinate convention matching neutral, and no explicit conversion descriptor, was supplied; units/basis are never inferred from geometry (RSP-6B §7).",
  };
}
