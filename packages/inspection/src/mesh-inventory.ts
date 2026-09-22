/**
 * RSP-5 prompt §18 ("Geometry"): meshes/primitives, modes, indexed state,
 * declared/validated vertex and triangle counts, attribute/component/type/
 * sparse evidence, morph targets, explicitly-qualified bounds, and
 * mesh-node/primitive-material relationships.
 *
 * §21 ("Metric safety"): "Respect primitive modes: points, lines,
 * triangles, strip, and fan. Use index accessor count when indexed and
 * position count when non-indexed... Treat accessor min/max as declared
 * bounds; computed bounds are stronger evidence... Qualify static/bind-pose
 * bounds and morph/skinning/animation limitations." -- `triangleCount` is
 * therefore only ever present for a triangle-family {@link InspectionPrimitiveMode}
 * (never fabricated for POINTS/LINES-family primitives), and every bounds
 * value is qualified by {@link InspectionBoundsQualifier}.
 */

import {
  isConfidenceTaggedCount,
  type ConfidenceTagged,
} from "./confidence.ts";
import { createMeshStructuralLocator, createPrimitiveStructuralLocator, type InspectionStructuralLocator } from "./content-identity.ts";

const INSPECTION_PRIMITIVE_MODE_VALUES = [
  "POINTS",
  "LINES",
  "LINE_LOOP",
  "LINE_STRIP",
  "TRIANGLES",
  "TRIANGLE_STRIP",
  "TRIANGLE_FAN",
] as const;
export type InspectionPrimitiveMode = (typeof INSPECTION_PRIMITIVE_MODE_VALUES)[number];
export const INSPECTION_PRIMITIVE_MODES: readonly InspectionPrimitiveMode[] = INSPECTION_PRIMITIVE_MODE_VALUES;
export function isInspectionPrimitiveMode(value: unknown): value is InspectionPrimitiveMode {
  return typeof value === "string" && (INSPECTION_PRIMITIVE_MODE_VALUES as readonly string[]).includes(value);
}
const TRIANGLE_FAMILY_MODES: ReadonlySet<InspectionPrimitiveMode> = new Set(["TRIANGLES", "TRIANGLE_STRIP", "TRIANGLE_FAN"]);
export function isTriangleFamilyPrimitiveMode(mode: InspectionPrimitiveMode): boolean {
  return TRIANGLE_FAMILY_MODES.has(mode);
}

const INSPECTION_ACCESSOR_COMPONENT_TYPE_VALUES = [
  "BYTE",
  "UNSIGNED_BYTE",
  "SHORT",
  "UNSIGNED_SHORT",
  "UNSIGNED_INT",
  "FLOAT",
] as const;
export type InspectionAccessorComponentType = (typeof INSPECTION_ACCESSOR_COMPONENT_TYPE_VALUES)[number];
export const INSPECTION_ACCESSOR_COMPONENT_TYPES: readonly InspectionAccessorComponentType[] =
  INSPECTION_ACCESSOR_COMPONENT_TYPE_VALUES;
export function isInspectionAccessorComponentType(value: unknown): value is InspectionAccessorComponentType {
  return typeof value === "string" && (INSPECTION_ACCESSOR_COMPONENT_TYPE_VALUES as readonly string[]).includes(value);
}

const INSPECTION_ACCESSOR_TYPE_VALUES = ["SCALAR", "VEC2", "VEC3", "VEC4", "MAT2", "MAT3", "MAT4"] as const;
export type InspectionAccessorType = (typeof INSPECTION_ACCESSOR_TYPE_VALUES)[number];
export const INSPECTION_ACCESSOR_TYPES: readonly InspectionAccessorType[] = INSPECTION_ACCESSOR_TYPE_VALUES;
export function isInspectionAccessorType(value: unknown): value is InspectionAccessorType {
  return typeof value === "string" && (INSPECTION_ACCESSOR_TYPE_VALUES as readonly string[]).includes(value);
}

function isNonEmptyTrimmedString(value: unknown): value is string {
  return typeof value === "string" && value.length > 0 && value === value.trim();
}
function isBoolean(value: unknown): value is boolean {
  return typeof value === "boolean";
}
function isInspectionStructuralLocatorOfKind(value: unknown, kind: string): value is InspectionStructuralLocator {
  return typeof value === "object" && value !== null && (value as Record<string, unknown>).kind === kind;
}

/**
 * One glTF accessor's declared evidence, attached to one primitive attribute
 * semantic (`POSITION`, `NORMAL`, `TANGENT`, `TEXCOORD_0`, `COLOR_0`,
 * `JOINTS_0`, `WEIGHTS_0`, or an application-specific `_`-prefixed custom
 * attribute -- §18 "custom attributes").
 */
export interface InspectionAttributeEvidence {
  readonly semantic: string;
  readonly componentType: InspectionAccessorComponentType;
  readonly accessorType: InspectionAccessorType;
  readonly count: number;
  readonly normalized: boolean;
  readonly sparse: boolean;
}

export interface CreateInspectionAttributeEvidenceInput {
  readonly semantic: string;
  readonly componentType: InspectionAccessorComponentType;
  readonly accessorType: InspectionAccessorType;
  readonly count: number;
  readonly normalized: boolean;
  readonly sparse: boolean;
}

export function createInspectionAttributeEvidence(
  input: CreateInspectionAttributeEvidenceInput,
): InspectionAttributeEvidence {
  if (!isNonEmptyTrimmedString(input.semantic)) {
    throw new TypeError("InspectionAttributeEvidence.semantic must be a non-empty string.");
  }
  if (!isInspectionAccessorComponentType(input.componentType)) {
    throw new TypeError("InspectionAttributeEvidence.componentType must be a valid InspectionAccessorComponentType.");
  }
  if (!isInspectionAccessorType(input.accessorType)) {
    throw new TypeError("InspectionAttributeEvidence.accessorType must be a valid InspectionAccessorType.");
  }
  if (!Number.isInteger(input.count) || input.count < 0) {
    throw new TypeError("InspectionAttributeEvidence.count must be a non-negative integer.");
  }
  if (!isBoolean(input.normalized) || !isBoolean(input.sparse)) {
    throw new TypeError("InspectionAttributeEvidence.normalized/sparse must be booleans.");
  }
  return Object.freeze({ ...input });
}

export function isInspectionAttributeEvidence(value: unknown): value is InspectionAttributeEvidence {
  if (typeof value !== "object" || value === null) {
    return false;
  }
  const c = value as Record<string, unknown>;
  return (
    isNonEmptyTrimmedString(c.semantic) &&
    isInspectionAccessorComponentType(c.componentType) &&
    isInspectionAccessorType(c.accessorType) &&
    Number.isInteger(c.count) &&
    (c.count as number) >= 0 &&
    isBoolean(c.normalized) &&
    isBoolean(c.sparse)
  );
}

const INSPECTION_BOUNDS_QUALIFIER_VALUES = ["STATIC", "BIND_POSE", "UNKNOWN"] as const;
/** RSP-5 prompt §21: "Qualify static/bind-pose bounds and morph/skinning/animation limitations." A bounds value must never be presented without saying which of these it is. */
export type InspectionBoundsQualifier = (typeof INSPECTION_BOUNDS_QUALIFIER_VALUES)[number];
export const INSPECTION_BOUNDS_QUALIFIERS: readonly InspectionBoundsQualifier[] = INSPECTION_BOUNDS_QUALIFIER_VALUES;
export function isInspectionBoundsQualifier(value: unknown): value is InspectionBoundsQualifier {
  return typeof value === "string" && (INSPECTION_BOUNDS_QUALIFIER_VALUES as readonly string[]).includes(value);
}

export interface InspectionBoundsEvidence {
  readonly min: readonly number[];
  readonly max: readonly number[];
  readonly qualifier: InspectionBoundsQualifier;
  /** `"DECLARED_ONLY"` for an accessor's own declared min/max; `"VALIDATED"` once independently computed from the actual data (§21: "computed bounds are stronger evidence"). */
  readonly source: "DECLARED_ONLY" | "VALIDATED";
}

export interface CreateInspectionBoundsEvidenceInput {
  readonly min: readonly number[];
  readonly max: readonly number[];
  readonly qualifier: InspectionBoundsQualifier;
  readonly source: "DECLARED_ONLY" | "VALIDATED";
}

export function createInspectionBoundsEvidence(
  input: CreateInspectionBoundsEvidenceInput,
): InspectionBoundsEvidence {
  if (!Array.isArray(input.min) || !Array.isArray(input.max) || input.min.length !== input.max.length || input.min.length === 0) {
    throw new TypeError("InspectionBoundsEvidence.min/max must be non-empty, equal-length number arrays.");
  }
  if (!input.min.every((v) => typeof v === "number" && Number.isFinite(v)) || !input.max.every((v) => typeof v === "number" && Number.isFinite(v))) {
    throw new TypeError("InspectionBoundsEvidence.min/max must contain only finite numbers.");
  }
  if (!isInspectionBoundsQualifier(input.qualifier)) {
    throw new TypeError("InspectionBoundsEvidence.qualifier must be a valid InspectionBoundsQualifier.");
  }
  if (input.source !== "DECLARED_ONLY" && input.source !== "VALIDATED") {
    throw new TypeError('InspectionBoundsEvidence.source must be "DECLARED_ONLY" or "VALIDATED".');
  }
  return Object.freeze({
    min: Object.freeze(input.min.slice()),
    max: Object.freeze(input.max.slice()),
    qualifier: input.qualifier,
    source: input.source,
  });
}

export function isInspectionBoundsEvidence(value: unknown): value is InspectionBoundsEvidence {
  if (typeof value !== "object" || value === null) {
    return false;
  }
  const c = value as Record<string, unknown>;
  return (
    Array.isArray(c.min) &&
    Array.isArray(c.max) &&
    c.min.length === c.max.length &&
    c.min.length > 0 &&
    c.min.every((v) => typeof v === "number" && Number.isFinite(v)) &&
    c.max.every((v) => typeof v === "number" && Number.isFinite(v)) &&
    isInspectionBoundsQualifier(c.qualifier) &&
    (c.source === "DECLARED_ONLY" || c.source === "VALIDATED")
  );
}

export interface InspectionPrimitiveEntry {
  readonly primitiveId: InspectionStructuralLocator;
  readonly mode: InspectionPrimitiveMode;
  readonly indexed: boolean;
  readonly vertexCount: ConfidenceTagged<number>;
  readonly triangleCount?: ConfidenceTagged<number>;
  readonly attributes: readonly InspectionAttributeEvidence[];
  readonly materialId?: InspectionStructuralLocator;
  readonly morphTargetCount: number;
  readonly bounds?: InspectionBoundsEvidence;
}

export interface CreateInspectionPrimitiveEntryInput {
  readonly sourceGraphHash: string;
  readonly meshIndex: number;
  readonly primitiveIndex: number;
  readonly mode: InspectionPrimitiveMode;
  readonly indexed: boolean;
  readonly vertexCount: ConfidenceTagged<number>;
  readonly triangleCount?: ConfidenceTagged<number>;
  readonly attributes: readonly InspectionAttributeEvidence[];
  readonly materialId?: InspectionStructuralLocator;
  readonly morphTargetCount?: number;
  readonly bounds?: InspectionBoundsEvidence;
}

export function createInspectionPrimitiveEntry(input: CreateInspectionPrimitiveEntryInput): InspectionPrimitiveEntry {
  const primitiveId = createPrimitiveStructuralLocator(input.sourceGraphHash, input.meshIndex, input.primitiveIndex);
  if (!isInspectionPrimitiveMode(input.mode)) {
    throw new TypeError("InspectionPrimitiveEntry.mode must be a valid InspectionPrimitiveMode.");
  }
  if (!isBoolean(input.indexed)) {
    throw new TypeError("InspectionPrimitiveEntry.indexed must be a boolean.");
  }
  if (!isConfidenceTaggedCount(input.vertexCount)) {
    throw new TypeError("InspectionPrimitiveEntry.vertexCount must be a valid ConfidenceTagged<number>.");
  }
  if (input.triangleCount !== undefined) {
    if (!isTriangleFamilyPrimitiveMode(input.mode)) {
      throw new TypeError("InspectionPrimitiveEntry.triangleCount must be absent unless mode is a triangle-family mode.");
    }
    if (!isConfidenceTaggedCount(input.triangleCount)) {
      throw new TypeError("InspectionPrimitiveEntry.triangleCount, if present, must be a valid ConfidenceTagged<number>.");
    }
  }
  for (const attribute of input.attributes) {
    if (!isInspectionAttributeEvidence(attribute)) {
      throw new TypeError("InspectionPrimitiveEntry.attributes must contain only InspectionAttributeEvidence values.");
    }
  }
  if (input.materialId !== undefined && !isInspectionStructuralLocatorOfKind(input.materialId, "material")) {
    throw new TypeError("InspectionPrimitiveEntry.materialId, if present, must be a material InspectionStructuralLocator.");
  }
  const morphTargetCount = input.morphTargetCount ?? 0;
  if (!Number.isInteger(morphTargetCount) || morphTargetCount < 0) {
    throw new TypeError("InspectionPrimitiveEntry.morphTargetCount must be a non-negative integer.");
  }
  if (input.bounds !== undefined && !isInspectionBoundsEvidence(input.bounds)) {
    throw new TypeError("InspectionPrimitiveEntry.bounds, if present, must be a valid InspectionBoundsEvidence.");
  }
  return Object.freeze({
    primitiveId,
    mode: input.mode,
    indexed: input.indexed,
    vertexCount: input.vertexCount,
    ...(input.triangleCount !== undefined ? { triangleCount: input.triangleCount } : {}),
    attributes: Object.freeze([...input.attributes]),
    ...(input.materialId !== undefined ? { materialId: input.materialId } : {}),
    morphTargetCount,
    ...(input.bounds !== undefined ? { bounds: input.bounds } : {}),
  });
}

export function isInspectionPrimitiveEntry(value: unknown): value is InspectionPrimitiveEntry {
  if (typeof value !== "object" || value === null) {
    return false;
  }
  const c = value as Record<string, unknown>;
  if (!isInspectionStructuralLocatorOfKind(c.primitiveId, "primitive") || !isInspectionPrimitiveMode(c.mode) || !isBoolean(c.indexed)) {
    return false;
  }
  if (!isConfidenceTaggedCount(c.vertexCount)) {
    return false;
  }
  if (c.triangleCount !== undefined) {
    if (!isInspectionPrimitiveMode(c.mode) || !isTriangleFamilyPrimitiveMode(c.mode) || !isConfidenceTaggedCount(c.triangleCount)) {
      return false;
    }
  }
  if (!Array.isArray(c.attributes) || !c.attributes.every((a) => isInspectionAttributeEvidence(a))) {
    return false;
  }
  if (c.materialId !== undefined && !isInspectionStructuralLocatorOfKind(c.materialId, "material")) {
    return false;
  }
  if (!Number.isInteger(c.morphTargetCount) || (c.morphTargetCount as number) < 0) {
    return false;
  }
  if (c.bounds !== undefined && !isInspectionBoundsEvidence(c.bounds)) {
    return false;
  }
  return true;
}

export interface InspectionMeshEntry {
  readonly meshId: InspectionStructuralLocator;
  readonly name?: string;
  readonly primitives: readonly InspectionPrimitiveEntry[];
}

export interface CreateInspectionMeshEntryInput {
  readonly sourceGraphHash: string;
  readonly meshIndex: number;
  readonly name?: string;
  readonly primitives: readonly InspectionPrimitiveEntry[];
}

export function createInspectionMeshEntry(input: CreateInspectionMeshEntryInput): InspectionMeshEntry {
  const meshId = createMeshStructuralLocator(input.sourceGraphHash, input.meshIndex);
  if (input.name !== undefined && !isNonEmptyTrimmedString(input.name)) {
    throw new TypeError("InspectionMeshEntry.name, if present, must be a non-empty string.");
  }
  if (input.primitives.length === 0) {
    throw new TypeError("InspectionMeshEntry.primitives must contain at least one primitive.");
  }
  for (const primitive of input.primitives) {
    if (!isInspectionPrimitiveEntry(primitive)) {
      throw new TypeError("InspectionMeshEntry.primitives must contain only InspectionPrimitiveEntry values.");
    }
  }
  return Object.freeze({
    meshId,
    ...(input.name !== undefined ? { name: input.name } : {}),
    primitives: Object.freeze([...input.primitives]),
  });
}

export function isInspectionMeshEntry(value: unknown): value is InspectionMeshEntry {
  if (typeof value !== "object" || value === null) {
    return false;
  }
  const c = value as Record<string, unknown>;
  if (!isInspectionStructuralLocatorOfKind(c.meshId, "mesh")) {
    return false;
  }
  if (c.name !== undefined && !isNonEmptyTrimmedString(c.name)) {
    return false;
  }
  return Array.isArray(c.primitives) && c.primitives.length > 0 && c.primitives.every((p) => isInspectionPrimitiveEntry(p));
}
