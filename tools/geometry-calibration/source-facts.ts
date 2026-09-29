/**
 * Facts the harness reads directly from a built source's glTF JSON.
 *
 * These are harness-side, deliberately independent of the production
 * inspection path: they let the harness derive test-only absolute steps and
 * reference-view framing from the source's own declared POSITION bounds
 * (the builder writes exact min/max), and decide which grid families apply
 * to a primitive (for example whether an attribute-aware family can run).
 */
import type { BuiltSource } from "./gltf-source.ts";
import type { PrimitiveTarget } from "./recipes.ts";
import type { Vec3 } from "./mesh-generators.ts";

export interface PrimitiveBounds {
  readonly min: Vec3;
  readonly max: Vec3;
  readonly diagonal: number;
}

export class SourceFactsError extends Error {
  public constructor(message: string) {
    super(message);
    this.name = "SourceFactsError";
  }
}

type JsonRecord = Record<string, unknown>;

function asRecord(value: unknown, what: string): JsonRecord {
  if (typeof value !== "object" || value === null || Array.isArray(value)) throw new SourceFactsError(`${what} is not an object`);
  return value as JsonRecord;
}

function asArray(value: unknown, what: string): readonly unknown[] {
  if (!Array.isArray(value)) throw new SourceFactsError(`${what} is not an array`);
  return value as readonly unknown[];
}

function primitiveRecord(source: Pick<BuiltSource, "gltfJson">, target: PrimitiveTarget): JsonRecord {
  const meshes = asArray(source.gltfJson.meshes, "meshes");
  const mesh = asRecord(meshes[target.meshIndex], `meshes[${String(target.meshIndex)}]`);
  const primitives = asArray(mesh.primitives, `meshes[${String(target.meshIndex)}].primitives`);
  return asRecord(primitives[target.primitiveIndex], `meshes[${String(target.meshIndex)}].primitives[${String(target.primitiveIndex)}]`);
}

/** Attribute semantics present on the target primitive (sorted). */
export function primitiveAttributeSemantics(source: Pick<BuiltSource, "gltfJson">, target: PrimitiveTarget): readonly string[] {
  const attributes = asRecord(primitiveRecord(source, target).attributes, "primitive.attributes");
  return Object.keys(attributes).sort();
}

export function primitiveMode(source: Pick<BuiltSource, "gltfJson">, target: PrimitiveTarget): number {
  const mode = primitiveRecord(source, target).mode;
  return typeof mode === "number" ? mode : 4;
}

/** The target primitive's POSITION accessor min/max (declared by the builder from the actual data). */
export function primitiveBounds(source: Pick<BuiltSource, "gltfJson">, target: PrimitiveTarget): PrimitiveBounds {
  const attributes = asRecord(primitiveRecord(source, target).attributes, "primitive.attributes");
  const positionIndex = attributes.POSITION;
  if (typeof positionIndex !== "number") throw new SourceFactsError("primitive has no POSITION accessor");
  const accessors = asArray(source.gltfJson.accessors, "accessors");
  const accessor = asRecord(accessors[positionIndex], `accessors[${String(positionIndex)}]`);
  const min = accessor.min;
  const max = accessor.max;
  if (!Array.isArray(min) || !Array.isArray(max) || min.length !== 3 || max.length !== 3) throw new SourceFactsError("POSITION accessor has no 3-component min/max");
  const lo: Vec3 = [Number(min[0]), Number(min[1]), Number(min[2])];
  const hi: Vec3 = [Number(max[0]), Number(max[1]), Number(max[2])];
  return { min: lo, max: hi, diagonal: Math.hypot(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]) };
}

/** True when the primitive carries every named attribute semantic. */
export function primitiveHasAttributes(source: Pick<BuiltSource, "gltfJson">, target: PrimitiveTarget, semantics: readonly string[]): boolean {
  const present = new Set(primitiveAttributeSemantics(source, target));
  return semantics.every((semantic) => present.has(semantic));
}
