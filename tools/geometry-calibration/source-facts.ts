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

export interface PrimitiveGeometryBuffers {
  readonly positions: Float32Array;
  readonly indices: Uint32Array;
}

function numberField(record: JsonRecord, key: string, fallback: number): number {
  const value = record[key];
  return typeof value === "number" ? value : fallback;
}

/**
 * RSP-6G-C (C6, evidence-only diagnostics): the target primitive's FLOAT32 POSITION data and its index stream (UINT8/UINT16/UINT32), decoded
 * straight from the built glTF JSON and its buffer resources. Harness-side and independent of the production inspection path, like the rest of this
 * module; it throws on anything it cannot decode (a harness bug, never a silent default). A caller may treat these as the PREPARED buffers only after
 * proving the RSP-6B preparation left the primitive unchanged.
 */
export function primitiveGeometryBuffers(source: Pick<BuiltSource, "gltfJson" | "resourceMap">, target: PrimitiveTarget): PrimitiveGeometryBuffers {
  const primitive = primitiveRecord(source, target);
  const attributes = asRecord(primitive.attributes, "primitive.attributes");
  const accessors = asArray(source.gltfJson.accessors, "accessors");
  const bufferViews = asArray(source.gltfJson.bufferViews, "bufferViews");
  const buffers = asArray(source.gltfJson.buffers, "buffers");

  const locate = (accessorIndex: unknown, what: string): { readonly accessor: JsonRecord; readonly bytes: Uint8Array; readonly offset: number; readonly stride: number | undefined } => {
    if (typeof accessorIndex !== "number") throw new SourceFactsError(`${what} has no accessor index`);
    const accessor = asRecord(accessors[accessorIndex], `accessors[${String(accessorIndex)}]`);
    const viewIndex = accessor.bufferView;
    if (typeof viewIndex !== "number") throw new SourceFactsError(`${what} accessor has no bufferView`);
    const view = asRecord(bufferViews[viewIndex], `bufferViews[${String(viewIndex)}]`);
    const bufferIndex = view.buffer;
    if (typeof bufferIndex !== "number") throw new SourceFactsError(`${what} bufferView has no buffer`);
    const buffer = asRecord(buffers[bufferIndex], `buffers[${String(bufferIndex)}]`);
    const uri = buffer.uri;
    if (typeof uri !== "string") throw new SourceFactsError(`${what} buffer has no uri`);
    const bytes = source.resourceMap[uri];
    if (bytes === undefined) throw new SourceFactsError(`${what} buffer "${uri}" is not in the resource map`);
    const stride = typeof view.byteStride === "number" ? view.byteStride : undefined;
    return { accessor, bytes, offset: numberField(view, "byteOffset", 0) + numberField(accessor, "byteOffset", 0), stride };
  };

  const position = locate(attributes.POSITION, "POSITION");
  if (position.accessor.componentType !== 5126 || position.accessor.type !== "VEC3") throw new SourceFactsError("POSITION is not a FLOAT32 VEC3 accessor");
  const vertexCount = numberField(position.accessor, "count", -1);
  if (vertexCount < 0) throw new SourceFactsError("POSITION accessor has no count");
  const positionView = new DataView(position.bytes.buffer, position.bytes.byteOffset, position.bytes.byteLength);
  const positionStride = position.stride ?? 12;
  const positions = new Float32Array(vertexCount * 3);
  for (let v = 0; v < vertexCount; v += 1) {
    for (let c = 0; c < 3; c += 1) positions[v * 3 + c] = positionView.getFloat32(position.offset + v * positionStride + c * 4, true);
  }

  const index = locate(primitive.indices, "indices");
  const indexCount = numberField(index.accessor, "count", -1);
  if (indexCount < 0) throw new SourceFactsError("index accessor has no count");
  const componentType = index.accessor.componentType;
  const width = componentType === 5121 ? 1 : componentType === 5123 ? 2 : componentType === 5125 ? 4 : 0;
  if (width === 0) throw new SourceFactsError(`unsupported index componentType ${String(componentType)}`);
  const indexView = new DataView(index.bytes.buffer, index.bytes.byteOffset, index.bytes.byteLength);
  const indexStride = index.stride ?? width;
  const indices = new Uint32Array(indexCount);
  for (let i = 0; i < indexCount; i += 1) {
    const at = index.offset + i * indexStride;
    indices[i] = width === 1 ? indexView.getUint8(at) : width === 2 ? indexView.getUint16(at, true) : indexView.getUint32(at, true);
  }
  return { positions, indices };
}

/** True when the primitive carries every named attribute semantic. */
export function primitiveHasAttributes(source: Pick<BuiltSource, "gltfJson">, target: PrimitiveTarget, semantics: readonly string[]): boolean {
  const present = new Set(primitiveAttributeSemantics(source, target));
  return semantics.every((semantic) => present.has(semantic));
}
