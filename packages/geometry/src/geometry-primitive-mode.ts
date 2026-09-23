/**
 * RSP-6A prompt §23: primitive-mode evidence, kept as this package's own
 * small, self-contained vocabulary (identical string values to
 * `@retrostage-prep/inspection`'s `InspectionPrimitiveMode`, which is
 * itself the glTF-standard primitive `mode` vocabulary) rather than a hard
 * type dependency -- `packages/geometry`'s pure analysis core must stay
 * usable from plain synthetic test fixtures without constructing an
 * `InspectionResult`. `inspection-adapter.ts` is the single place that
 * bridges the two (trivially -- the values are identical).
 */
export const GEOMETRY_PRIMITIVE_MODES = [
  "POINTS",
  "LINES",
  "LINE_LOOP",
  "LINE_STRIP",
  "TRIANGLES",
  "TRIANGLE_STRIP",
  "TRIANGLE_FAN",
] as const;

export type GeometryPrimitiveMode = (typeof GEOMETRY_PRIMITIVE_MODES)[number];

export function isGeometryPrimitiveMode(value: unknown): value is GeometryPrimitiveMode {
  return typeof value === "string" && (GEOMETRY_PRIMITIVE_MODES as readonly string[]).includes(value);
}

const TRIANGLE_FAMILY_MODES: ReadonlySet<GeometryPrimitiveMode> = new Set([
  "TRIANGLES",
  "TRIANGLE_STRIP",
  "TRIANGLE_FAN",
]);

/** Whether `mode` is one of the three triangle-family modes topology/orientation analysis applies to. */
export function isTriangleFamilyMode(mode: GeometryPrimitiveMode): boolean {
  return TRIANGLE_FAMILY_MODES.has(mode);
}

/**
 * RSP-6A prompt §23: "If current RSP-6 topology translation only supports
 * triangle primitives, classify unsupported primitive modes clearly for
 * eligibility." Points/lines/line-loop/line-strip are inspectable but not
 * eligible for RSP-6's first-loop topology-changing translation.
 */
export function isSupportedForTopologyChangingTranslation(mode: GeometryPrimitiveMode): boolean {
  return TRIANGLE_FAMILY_MODES.has(mode);
}
