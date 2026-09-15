/**
 * Neutral coordinate/unit conventions and coordinate-conversion semantic
 * impact (RSP-2E, Source 16 §B/§C).
 *
 * This module encodes Prep's neutral PROCESSING convention as data — it
 * does not implement any coordinate conversion math, and it does not claim
 * that every input source already uses this convention. Actual conversion
 * (matrix/quaternion math, mesh rewriting, skin/animation conversion) is
 * explicitly out of scope for RSP-2E; see the RSP-2E architecture record
 * for the full boundary list.
 */

/** Prep's neutral processing length unit (Source 16). */
export const NEUTRAL_LENGTH_UNIT = "meter" as const;

/** Prep's neutral processing up axis (Source 16). */
export const NEUTRAL_UP_AXIS = "+Y" as const;

/** Prep's neutral processing coordinate handedness (Source 16). */
export const NEUTRAL_HANDEDNESS = "right-handed" as const;

/**
 * Prep's neutral geometry processing convention: meter length unit, +Y up,
 * right-handed. This is a PROCESSING convention only — it does not assert
 * that input sources already conform to it, and RSP-2E does not implement
 * the conversion that would make that true.
 */
export const NEUTRAL_GEOMETRY_CONVENTION = {
  lengthUnit: NEUTRAL_LENGTH_UNIT,
  upAxis: NEUTRAL_UP_AXIS,
  handedness: NEUTRAL_HANDEDNESS,
} as const;

export type NeutralGeometryConvention = typeof NEUTRAL_GEOMETRY_CONVENTION;

/**
 * Source 16: arbitrary mesh/environment assets have NO universal canonical
 * forward direction. Prep must not invent or assume a global mesh-forward
 * axis (not +Z, not -Z, not +X, not any other axis) — forward is, at most,
 * a per-source or per-convention fact established elsewhere, never a
 * baseline assumption. This sentinel exists so calling code has an
 * explicit, testable value to check against instead of silently assuming
 * one.
 */
export const MESH_FORWARD_AXIS_CONVENTION = "no-universal-mesh-forward-axis" as const;

export type MeshForwardAxisConvention = typeof MESH_FORWARD_AXIS_CONVENTION;

const COORDINATE_CONVERSION_IMPACTED_SEMANTIC_VALUES = [
  "positions",
  "normals",
  "tangents",
  "winding",
  "nodeTransforms",
  "skinInverseBindMatrices",
  "animationTranslationsRotations",
  "morphTargetDeltas",
  "cameraTransforms",
  "lightTransforms",
] as const;

export type CoordinateConversionImpactedSemantic =
  (typeof COORDINATE_CONVERSION_IMPACTED_SEMANTIC_VALUES)[number];

/**
 * Preservation-sensitive semantic categories affected by coordinate/unit
 * conversion (Source 16 §C). Coordinate conversion is not allowed to
 * mutate geometry positions in isolation while forgetting the dependent
 * semantic data below — this is a typed contract, not conversion logic:
 * RSP-2E does not implement matrix/quaternion conversion, skin conversion,
 * animation conversion, or mesh rewriting. Its purpose is to make it
 * semantically impossible to claim a coordinate conversion is complete
 * merely because vertex positions changed.
 */
export const COORDINATE_CONVERSION_IMPACTED_SEMANTICS: readonly CoordinateConversionImpactedSemantic[] =
  COORDINATE_CONVERSION_IMPACTED_SEMANTIC_VALUES;

export function isCoordinateConversionImpactedSemantic(
  value: unknown,
): value is CoordinateConversionImpactedSemantic {
  return (
    typeof value === "string" &&
    (COORDINATE_CONVERSION_IMPACTED_SEMANTIC_VALUES as readonly string[]).includes(value)
  );
}
