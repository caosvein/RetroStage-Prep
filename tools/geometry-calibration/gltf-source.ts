/**
 * Deterministic in-memory glTF 2.0 source builder for the RSP-6G-A
 * calibration corpus.
 *
 * Builds a `.gltf`-style source: one JSON object plus a governed resource
 * map (`geometry.bin`, and `normal-map.png` when a material declares a
 * normal texture) - exactly the `gltfJson` + `resourceMap` pair the
 * production worker payloads accept. Nothing is written to disk and no
 * binary asset is committed: every byte is generated from arithmetic.
 *
 * Sharing: two primitives whose typed arrays are the SAME object share one
 * accessor (identity-based), which is how the corpus builds "shared
 * accessor" fixtures without any extra API.
 *
 * Non-float attribute storage (normalized integers) is supported only so
 * the M8 audit can build the storage variants the pinned validator must
 * judge; each such element is padded to a 4-byte boundary with an explicit
 * `byteStride`, as glTF 2.0 requires for vertex attributes.
 */
import { canonicalJsonStringify, sha256Hex, type CanonicalJsonValue } from "./canonical-json.ts";
import type { MeshData } from "./mesh-generators.ts";

export type AttributeStorage = "FLOAT32" | "UNORM8" | "UNORM16" | "SNORM8" | "SNORM16";

export interface FloatAttribute {
  readonly values: Float32Array;
  readonly storage?: AttributeStorage;
}

export interface PrimitiveSpec {
  readonly positions: Float32Array;
  /** Omitted means a non-indexed primitive. */
  readonly indices?: Uint32Array;
  readonly indexStorage?: "UINT16" | "UINT32";
  /** glTF primitive mode; default 4 (TRIANGLES). */
  readonly mode?: number;
  readonly normals?: FloatAttribute;
  readonly tangents?: Float32Array;
  /** TEXCOORD_0, TEXCOORD_1, ... in order. */
  readonly texcoords?: readonly FloatAttribute[];
  /** JOINTS_0 as UNSIGNED_BYTE VEC4 (4 entries per vertex). */
  readonly joints?: Uint8Array;
  /** WEIGHTS_0 as FLOAT VEC4. */
  readonly weights?: Float32Array;
  /** One entry per morph target: a POSITION delta array (3 per vertex). */
  readonly morphTargetPositions?: readonly Float32Array[];
  readonly material?: number;
  readonly extras?: { readonly [key: string]: CanonicalJsonValue };
}

export interface MeshSpec {
  readonly name: string;
  readonly primitives: readonly PrimitiveSpec[];
  readonly morphWeights?: readonly number[];
}

export interface NodeSpec {
  readonly name?: string;
  readonly mesh?: number;
  readonly skin?: number;
  readonly translation?: readonly [number, number, number];
  readonly scale?: readonly [number, number, number];
  readonly children?: readonly number[];
}

export interface SkinSpec {
  readonly joints: readonly number[];
}

export interface MaterialSpec {
  readonly name: string;
  /** When present the builder adds one texture/image and wires `normalTexture` (with this `texCoord`, default 0). */
  readonly normalTexture?: { readonly texCoord?: number };
  readonly baseColorFactor?: readonly [number, number, number, number];
}

export interface SourceSpec {
  readonly meshes: readonly MeshSpec[];
  /** Default: one root node per mesh, in mesh order. */
  readonly nodes?: readonly NodeSpec[];
  readonly skins?: readonly SkinSpec[];
  readonly materials?: readonly MaterialSpec[];
}

export interface BuiltSource {
  readonly gltfJson: Record<string, unknown>;
  readonly resourceMap: Record<string, Uint8Array>;
  readonly counts: {
    /** Sum over primitives (a shared accessor is counted once per primitive that references it). */
    readonly triangleCount: number;
    readonly vertexCount: number;
    readonly primitiveCount: number;
    readonly binaryByteLength: number;
  };
}

export const GEOMETRY_BIN_URI = "geometry.bin" as const;
export const NORMAL_MAP_URI = "normal-map.png" as const;

/** A valid 1x1 PNG (fixed bytes) referenced by normal-mapped materials. Never decoded by the geometry stages. */
const ONE_PIXEL_PNG_BASE64 = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==";

const COMPONENT = {
  BYTE: 5120,
  UNSIGNED_BYTE: 5121,
  SHORT: 5122,
  UNSIGNED_SHORT: 5123,
  UNSIGNED_INT: 5125,
  FLOAT: 5126,
} as const;

const TARGET_ARRAY_BUFFER = 34962;
const TARGET_ELEMENT_ARRAY_BUFFER = 34963;

interface StorageLayout {
  readonly componentType: number;
  readonly normalized: boolean;
  readonly bytesPerComponent: number;
}

function layoutOf(storage: AttributeStorage): StorageLayout {
  switch (storage) {
    case "FLOAT32":
      return { componentType: COMPONENT.FLOAT, normalized: false, bytesPerComponent: 4 };
    case "UNORM8":
      return { componentType: COMPONENT.UNSIGNED_BYTE, normalized: true, bytesPerComponent: 1 };
    case "UNORM16":
      return { componentType: COMPONENT.UNSIGNED_SHORT, normalized: true, bytesPerComponent: 2 };
    case "SNORM8":
      return { componentType: COMPONENT.BYTE, normalized: true, bytesPerComponent: 1 };
    case "SNORM16":
      return { componentType: COMPONENT.SHORT, normalized: true, bytesPerComponent: 2 };
  }
}

function clamp(value: number, low: number, high: number): number {
  return Math.min(high, Math.max(low, value));
}

class BufferAssembler {
  private readonly chunks: Uint8Array[] = [];
  private length = 0;
  public readonly bufferViews: CanonicalJsonValue[] = [];
  public readonly accessors: CanonicalJsonValue[] = [];

  public addBufferView(bytes: Uint8Array, target: number | undefined, byteStride: number | undefined): number {
    const padding = (4 - (this.length % 4)) % 4;
    if (padding > 0) {
      this.chunks.push(new Uint8Array(padding));
      this.length += padding;
    }
    const view: { [key: string]: CanonicalJsonValue | undefined } = { buffer: 0, byteOffset: this.length, byteLength: bytes.byteLength };
    if (target !== undefined) view.target = target;
    if (byteStride !== undefined) view.byteStride = byteStride;
    this.chunks.push(bytes);
    this.length += bytes.byteLength;
    this.bufferViews.push(view);
    return this.bufferViews.length - 1;
  }

  public addAccessor(accessor: { readonly [key: string]: CanonicalJsonValue | undefined }): number {
    this.accessors.push(accessor);
    return this.accessors.length - 1;
  }

  public finish(): Uint8Array {
    const padding = (4 - (this.length % 4)) % 4;
    const out = new Uint8Array(this.length + padding);
    let offset = 0;
    for (const chunk of this.chunks) {
      out.set(chunk, offset);
      offset += chunk.byteLength;
    }
    return out;
  }

  public get byteLength(): number {
    return this.length + ((4 - (this.length % 4)) % 4);
  }
}

function minMax(values: Float32Array, components: number): { readonly min: number[]; readonly max: number[] } {
  const min = new Array<number>(components).fill(Infinity);
  const max = new Array<number>(components).fill(-Infinity);
  for (let i = 0; i < values.length; i += components) {
    for (let c = 0; c < components; c += 1) {
      const v = values[i + c] ?? 0;
      if (v < (min[c] ?? Infinity)) min[c] = v;
      if (v > (max[c] ?? -Infinity)) max[c] = v;
    }
  }
  return { min, max };
}

export function buildSource(spec: SourceSpec): BuiltSource {
  const assembler = new BufferAssembler();
  const accessorCache = new Map<object, Map<string, number>>();

  const cached = (array: object, key: string, make: () => number): number => {
    let perArray = accessorCache.get(array);
    if (perArray === undefined) {
      perArray = new Map<string, number>();
      accessorCache.set(array, perArray);
    }
    const hit = perArray.get(key);
    if (hit !== undefined) return hit;
    const created = make();
    perArray.set(key, created);
    return created;
  };

  const floatAccessor = (values: Float32Array, components: 2 | 3 | 4 | 16, type: "VEC2" | "VEC3" | "VEC4" | "MAT4", withMinMax: boolean, storage: AttributeStorage): number =>
    cached(values, `${type}:${storage}:${withMinMax ? "mm" : "nomm"}`, () => {
      const count = values.length / components;
      const layout = layoutOf(storage);
      const elementBytes = components * layout.bytesPerComponent;
      const stride = Math.ceil(elementBytes / 4) * 4;
      let bytes: Uint8Array;
      if (storage === "FLOAT32") {
        bytes = new Uint8Array(values.buffer.slice(values.byteOffset, values.byteOffset + values.byteLength));
      } else {
        bytes = new Uint8Array(count * stride);
        const view = new DataView(bytes.buffer);
        for (let v = 0; v < count; v += 1) {
          for (let c = 0; c < components; c += 1) {
            const value = values[v * components + c] ?? 0;
            const offset = v * stride + c * layout.bytesPerComponent;
            switch (storage) {
              case "UNORM8":
                view.setUint8(offset, Math.round(clamp(value, 0, 1) * 255));
                break;
              case "UNORM16":
                view.setUint16(offset, Math.round(clamp(value, 0, 1) * 65535), true);
                break;
              case "SNORM8":
                view.setInt8(offset, Math.round(clamp(value, -1, 1) * 127));
                break;
              case "SNORM16":
                view.setInt16(offset, Math.round(clamp(value, -1, 1) * 32767), true);
                break;
            }
          }
        }
      }
      const view = assembler.addBufferView(bytes, type === "MAT4" ? undefined : TARGET_ARRAY_BUFFER, stride !== elementBytes ? stride : undefined);
      const accessor: { [key: string]: CanonicalJsonValue | undefined } = { bufferView: view, componentType: layout.componentType, count, type };
      if (layout.normalized) accessor.normalized = true;
      if (withMinMax) {
        const range = minMax(values, components);
        accessor.min = range.min;
        accessor.max = range.max;
      }
      return assembler.addAccessor(accessor);
    });

  const indexAccessor = (indices: Uint32Array, storage: "UINT16" | "UINT32"): number =>
    cached(indices, `SCALAR:${storage}`, () => {
      let bytes: Uint8Array;
      let componentType: number;
      if (storage === "UINT16") {
        const narrow = new Uint16Array(indices.length);
        for (let i = 0; i < indices.length; i += 1) {
          const value = indices[i] ?? 0;
          if (value > 65535) throw new RangeError(`index ${String(value)} does not fit UINT16`);
          narrow[i] = value;
        }
        bytes = new Uint8Array(narrow.buffer);
        componentType = COMPONENT.UNSIGNED_SHORT;
      } else {
        bytes = new Uint8Array(indices.buffer.slice(indices.byteOffset, indices.byteOffset + indices.byteLength));
        componentType = COMPONENT.UNSIGNED_INT;
      }
      const view = assembler.addBufferView(bytes, TARGET_ELEMENT_ARRAY_BUFFER, undefined);
      return assembler.addAccessor({ bufferView: view, componentType, count: indices.length, type: "SCALAR" });
    });

  const bytesAccessor = (array: Uint8Array, count: number, type: "VEC4"): number =>
    cached(array, `${type}:UNSIGNED_BYTE`, () => {
      const view = assembler.addBufferView(new Uint8Array(array), TARGET_ARRAY_BUFFER, undefined);
      return assembler.addAccessor({ bufferView: view, componentType: COMPONENT.UNSIGNED_BYTE, count, type });
    });

  let triangleCount = 0;
  let vertexCount = 0;
  let primitiveCount = 0;

  const meshesJson: CanonicalJsonValue[] = spec.meshes.map((mesh) => {
    const primitives: CanonicalJsonValue[] = mesh.primitives.map((primitive) => {
      const vertices = primitive.positions.length / 3;
      const attributes: { [key: string]: CanonicalJsonValue } = {
        POSITION: floatAccessor(primitive.positions, 3, "VEC3", true, "FLOAT32"),
      };
      if (primitive.normals !== undefined) {
        attributes.NORMAL = floatAccessor(primitive.normals.values, 3, "VEC3", false, primitive.normals.storage ?? "FLOAT32");
      }
      if (primitive.tangents !== undefined) {
        attributes.TANGENT = floatAccessor(primitive.tangents, 4, "VEC4", false, "FLOAT32");
      }
      (primitive.texcoords ?? []).forEach((texcoord, set) => {
        attributes[`TEXCOORD_${String(set)}`] = floatAccessor(texcoord.values, 2, "VEC2", false, texcoord.storage ?? "FLOAT32");
      });
      if (primitive.joints !== undefined) attributes.JOINTS_0 = bytesAccessor(primitive.joints, vertices, "VEC4");
      if (primitive.weights !== undefined) attributes.WEIGHTS_0 = floatAccessor(primitive.weights, 4, "VEC4", false, "FLOAT32");

      const json: { [key: string]: CanonicalJsonValue | undefined } = { attributes, mode: primitive.mode ?? 4 };
      if (primitive.indices !== undefined) json.indices = indexAccessor(primitive.indices, primitive.indexStorage ?? "UINT32");
      if (primitive.material !== undefined) json.material = primitive.material;
      if (primitive.morphTargetPositions !== undefined && primitive.morphTargetPositions.length > 0) {
        json.targets = primitive.morphTargetPositions.map((deltas): CanonicalJsonValue => ({ POSITION: floatAccessor(deltas, 3, "VEC3", true, "FLOAT32") }));
      }
      if (primitive.extras !== undefined) json.extras = primitive.extras;

      if ((primitive.mode ?? 4) === 4) {
        triangleCount += primitive.indices !== undefined ? primitive.indices.length / 3 : vertices / 3;
      }
      vertexCount += vertices;
      primitiveCount += 1;
      return json;
    });
    const meshJson: { [key: string]: CanonicalJsonValue | undefined } = { name: mesh.name, primitives };
    if (mesh.morphWeights !== undefined) meshJson.weights = [...mesh.morphWeights];
    return meshJson;
  });

  const nodeSpecs: readonly NodeSpec[] = spec.nodes ?? spec.meshes.map((mesh, index): NodeSpec => ({ name: `node-${mesh.name}`, mesh: index }));
  const nodesJson: CanonicalJsonValue[] = nodeSpecs.map((node) => {
    const json: { [key: string]: CanonicalJsonValue | undefined } = {};
    if (node.name !== undefined) json.name = node.name;
    if (node.mesh !== undefined) json.mesh = node.mesh;
    if (node.skin !== undefined) json.skin = node.skin;
    if (node.translation !== undefined) json.translation = [...node.translation];
    if (node.scale !== undefined) json.scale = [...node.scale];
    if (node.children !== undefined) json.children = [...node.children];
    return json;
  });
  const childSet = new Set<number>();
  for (const node of nodeSpecs) for (const child of node.children ?? []) childSet.add(child);
  const rootNodes = nodeSpecs.map((_, index) => index).filter((index) => !childSet.has(index));

  const root: { [key: string]: CanonicalJsonValue | undefined } = {
    asset: { version: "2.0", generator: "RetroStage-Prep RSP-6G-A calibration corpus (generated, no third-party art)" },
    scene: 0,
    scenes: [{ nodes: rootNodes }],
    nodes: nodesJson,
    meshes: meshesJson,
  };

  const skinSpecs = spec.skins ?? [];
  if (skinSpecs.length > 0) {
    root.skins = skinSpecs.map((skin): CanonicalJsonValue => {
      const matrices = new Float32Array(skin.joints.length * 16);
      for (let j = 0; j < skin.joints.length; j += 1) {
        for (const diagonal of [0, 5, 10, 15]) matrices[j * 16 + diagonal] = 1;
      }
      const inverseBindMatrices = floatAccessor(matrices, 16, "MAT4", false, "FLOAT32");
      return { joints: [...skin.joints], inverseBindMatrices };
    });
  }

  const materialSpecs = spec.materials ?? [];
  const resourceMap: Record<string, Uint8Array> = {};
  if (materialSpecs.length > 0) {
    const needsTexture = materialSpecs.some((material) => material.normalTexture !== undefined);
    if (needsTexture) {
      resourceMap[NORMAL_MAP_URI] = new Uint8Array(Buffer.from(ONE_PIXEL_PNG_BASE64, "base64"));
      root.images = [{ uri: NORMAL_MAP_URI, mimeType: "image/png" }];
      root.textures = [{ source: 0 }];
    }
    root.materials = materialSpecs.map((material): CanonicalJsonValue => {
      const json: { [key: string]: CanonicalJsonValue | undefined } = { name: material.name };
      if (material.baseColorFactor !== undefined) json.pbrMetallicRoughness = { baseColorFactor: [...material.baseColorFactor] };
      if (material.normalTexture !== undefined) {
        json.normalTexture = { index: 0, texCoord: material.normalTexture.texCoord ?? 0 };
      }
      return json;
    });
  }

  const binary = assembler.finish();
  resourceMap[GEOMETRY_BIN_URI] = binary;
  root.buffers = [{ uri: GEOMETRY_BIN_URI, byteLength: binary.byteLength }];
  root.bufferViews = assembler.bufferViews;
  root.accessors = assembler.accessors;

  return {
    gltfJson: root,
    resourceMap,
    counts: { triangleCount, vertexCount, primitiveCount, binaryByteLength: binary.byteLength },
  };
}

/** Convenience: one mesh primitive from generator output. */
/**
 * The float32 values a glTF consumer must read back from `values` stored as
 * `storage` (glTF 2.0 accessor de-normalization: c / 255, c / 65535,
 * max(c / 127, -1), max(c / 32767, -1)). M8 uses it to build a float32
 * CONTROL whose values equal the decoded normalized-integer values exactly.
 */
export function dequantizeThroughStorage(values: Float32Array, storage: AttributeStorage): Float32Array {
  const out = new Float32Array(values.length);
  for (let i = 0; i < values.length; i += 1) {
    const value = values[i] ?? 0;
    switch (storage) {
      case "FLOAT32":
        out[i] = value;
        break;
      case "UNORM8":
        out[i] = Math.round(clamp(value, 0, 1) * 255) / 255;
        break;
      case "UNORM16":
        out[i] = Math.round(clamp(value, 0, 1) * 65535) / 65535;
        break;
      case "SNORM8":
        out[i] = Math.max(Math.round(clamp(value, -1, 1) * 127) / 127, -1);
        break;
      case "SNORM16":
        out[i] = Math.max(Math.round(clamp(value, -1, 1) * 32767) / 32767, -1);
        break;
    }
  }
  return out;
}

export function primitiveFromMesh(mesh: MeshData, overrides?: Partial<PrimitiveSpec>): PrimitiveSpec {
  const texcoords: FloatAttribute[] = [];
  if (mesh.uv0 !== undefined) texcoords.push({ values: mesh.uv0 });
  if (mesh.uv1 !== undefined) texcoords.push({ values: mesh.uv1 });
  return {
    positions: mesh.positions,
    indices: mesh.indices,
    ...(mesh.normals !== undefined ? { normals: { values: mesh.normals } } : {}),
    ...(mesh.tangents !== undefined ? { tangents: mesh.tangents } : {}),
    ...(texcoords.length > 0 ? { texcoords } : {}),
    ...overrides,
  };
}

/** UTF-8 bytes of the canonical JSON text: what a `.gltf` root file's bytes are for hashing and validator input. */
export function gltfRootBytes(gltfJson: Record<string, unknown>): Uint8Array {
  return new TextEncoder().encode(canonicalJsonStringify(gltfJson));
}

/**
 * SHA-256 over the whole source: the canonical root JSON plus every
 * resource (sorted by URI) hashed individually. Recomputed from the LIVE
 * objects each time it is called, so any in-place mutation of the JSON or
 * of any resource byte changes the digest (M6 before/after comparison).
 */
export function sourceDigest(source: Pick<BuiltSource, "gltfJson" | "resourceMap">): string {
  const parts = [`root:${sha256Hex(gltfRootBytes(source.gltfJson))}`];
  for (const uri of Object.keys(source.resourceMap).sort()) {
    const bytes = source.resourceMap[uri];
    parts.push(`${uri}:${bytes === undefined ? "MISSING" : sha256Hex(bytes)}`);
  }
  return sha256Hex(parts.join("\n"));
}

/** An independent deep copy (JSON and every resource byte array) for before/after comparisons. */
export function cloneSource(source: Pick<BuiltSource, "gltfJson" | "resourceMap">): { gltfJson: Record<string, unknown>; resourceMap: Record<string, Uint8Array> } {
  const resourceMap: Record<string, Uint8Array> = {};
  for (const [uri, bytes] of Object.entries(source.resourceMap)) resourceMap[uri] = new Uint8Array(bytes);
  return { gltfJson: structuredClone(source.gltfJson), resourceMap };
}
