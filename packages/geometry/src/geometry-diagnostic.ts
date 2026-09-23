/**
 * RSP-6A prompt §32: geometry-specific diagnostic codes, built on
 * `@retrostage-prep/contracts`'s shared `Diagnostic` shape (severity/code/
 * message) rather than a second, unrelated severity vocabulary -- exactly
 * `packages/inspection`'s own `diagnostic.ts` reuses the same shared
 * contract for its own domain-specific codes.
 */
import { createDiagnostic, type Diagnostic, type DiagnosticSeverity } from "@retrostage-prep/contracts";

export const GEOMETRY_DIAGNOSTIC_CODES = [
  "GEOMETRY_NON_FINITE_POSITION",
  "GEOMETRY_INVALID_INDEX",
  "GEOMETRY_UNSUPPORTED_PRIMITIVE_MODE",
  "GEOMETRY_SKINNED_TOPOLOGY_TRANSLATION_UNSUPPORTED",
  "GEOMETRY_MORPH_TARGET_TOPOLOGY_TRANSLATION_REQUIRES_PROOF",
  "GEOMETRY_MIRRORED_TRANSFORM",
  "GEOMETRY_NON_UNIFORM_SCALE",
  "GEOMETRY_SINGULAR_TRANSFORM",
  "GEOMETRY_WINDING_INCONSISTENT",
  "GEOMETRY_ORIENTATION_AMBIGUOUS",
  "GEOMETRY_OPEN_SURFACE",
  "GEOMETRY_NON_MANIFOLD_TOPOLOGY",
  "GEOMETRY_CLOSED_SHELL_POSSIBLY_INVERTED",
  "GEOMETRY_NORMALS_MISSING",
  "GEOMETRY_NORMALS_INVALID",
  "GEOMETRY_TANGENTS_MISSING",
  "GEOMETRY_TANGENTS_INVALID",
  "GEOMETRY_DEGENERATE_TRIANGLES_PRESENT",
  "GEOMETRY_CUSTOM_ATTRIBUTE_PRESERVATION_UNRESOLVED",
  "GEOMETRY_DIAGNOSTIC_SKIPPED_RESOURCE_LIMIT",
  "GEOMETRY_MULTIPLE_OCCURRENCES_DIFFER",
] as const;

export type GeometryDiagnosticCode = (typeof GEOMETRY_DIAGNOSTIC_CODES)[number];

export function isGeometryDiagnosticCode(value: unknown): value is GeometryDiagnosticCode {
  return typeof value === "string" && (GEOMETRY_DIAGNOSTIC_CODES as readonly string[]).includes(value);
}

export function createGeometryDiagnostic(
  severity: DiagnosticSeverity,
  code: GeometryDiagnosticCode,
  message: string,
): Diagnostic {
  return createDiagnostic(severity, code, message);
}
