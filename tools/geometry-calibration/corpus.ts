/**
 * The RSP-6G-A Geometry Calibration Corpus, layers L0 and L1.
 *
 * ================================================================
 * THIS IS NOT RSP-19 GOLDEN TRANSLATION CORPUS V1
 * ================================================================
 *
 * It is the small, generated, geometry-only subset RSP-6 needs to measure
 * the existing RSP-6A-F mechanisms (CORR1 section I). No third-party art,
 * no binary asset, no owner asset: every source is produced by arithmetic
 * in `mesh-generators.ts` and assembled by `gltf-source.ts`. L2 (real,
 * owner-provided assets) is later scope and is not represented here.
 *
 * L0: small deterministic unit-level fixtures (a few to a few hundred
 *     triangles).
 * L1: procedural calibration assets of roughly 1k to 200k triangles.
 *
 * Profiles: `smoke` (fast, used by the canonical tests) is a subset of
 * `standard` (the default developer run), which is a subset of `extended`
 * (adds the 50k and 200k rungs). Nothing here exceeds 200k triangles;
 * larger rungs belong to the RSP-6G-D heavy benchmark, not to 6G-A.
 */
import { GEOMETRY_BIN_URI, buildSource, dequantizeThroughStorage, primitiveFromMesh, sourceDigest, type AttributeStorage, type BuiltSource, type NodeSpec, type PrimitiveSpec, type SourceSpec } from "./gltf-source.ts";
import * as gen from "./mesh-generators.ts";
import { CORPUS_MANIFEST_VERSION, CORPUS_NOT_GOLDEN_STATEMENT } from "./harness-version.ts";
import type { PrimitiveTarget } from "./recipes.ts";

export type CorpusLayer = "L0" | "L1";
export type CorpusProfile = "smoke" | "standard" | "extended";

/** Roles a fixture plays beyond the generic grid run. */
export type CorpusRole = "GRID" | "M5_BLOCKED_CLASS" | "M6_SHARED_ACCESSORS" | "M7_BUDGET_INDEPENDENCE" | "M8_STORAGE_AUDIT";

export interface CorpusEntry {
  readonly id: string;
  readonly layer: CorpusLayer;
  /** Failure-mode / coverage areas (CORR1 section I table). */
  readonly categories: readonly string[];
  readonly description: string;
  /** Human-readable generator call, recorded in the manifest. */
  readonly generator: string;
  /** Smallest profile that includes this entry. */
  readonly profile: CorpusProfile;
  readonly roles: readonly CorpusRole[];
  /** The primitives the harness measures. */
  readonly targets: readonly PrimitiveTarget[];
  readonly build: () => SourceSpec;
  /** Snapshot of the HONEST (inspection-reported) eligibility status of the first target, checked by tests. */
  readonly expectedHonestEligibility?: string;
}

const T00: readonly PrimitiveTarget[] = [{ meshIndex: 0, primitiveIndex: 0 }];

function single(name: string, primitive: PrimitiveSpec, extra?: Partial<SourceSpec>): SourceSpec {
  return { meshes: [{ name, primitives: [primitive] }], ...extra };
}

function fromMesh(name: string, mesh: gen.MeshData, overrides?: Partial<PrimitiveSpec>, extra?: Partial<SourceSpec>): SourceSpec {
  return single(name, primitiveFromMesh(mesh, overrides), extra);
}

const NORMAL_MAP_MATERIAL = { name: "normal-mapped", normalTexture: {} } as const;

function weldedSphere(rings: number, segments: number, extra?: { readonly withTangents?: boolean; readonly radius?: number }): gen.MeshData {
  return gen.uvSphereWelded({ rings, segments, ...extra });
}

function skinnedSphereSpec(): SourceSpec {
  const mesh = weldedSphere(8, 12);
  const vertexCount = mesh.positions.length / 3;
  const joints = new Uint8Array(vertexCount * 4);
  const weights = new Float32Array(vertexCount * 4);
  for (let v = 0; v < vertexCount; v += 1) {
    joints[v * 4] = (mesh.positions[v * 3 + 1] ?? 0) > 0 ? 1 : 0;
    weights[v * 4] = 1;
  }
  const nodes: readonly NodeSpec[] = [{ name: "skinned", mesh: 0, skin: 0 }, { name: "joint-0", children: [2] }, { name: "joint-1", translation: [0, 1, 0] }];
  return { meshes: [{ name: "skinned-sphere", primitives: [primitiveFromMesh(mesh, { joints, weights })] }], nodes, skins: [{ joints: [1, 2] }] };
}

function morphSphereSpec(): SourceSpec {
  const mesh = weldedSphere(8, 12);
  const deltas = new Float32Array(mesh.positions.length);
  for (let i = 0; i < deltas.length; i += 1) deltas[i] = (mesh.normals?.[i] ?? 0) * 0.1;
  return { meshes: [{ name: "morph-sphere", primitives: [primitiveFromMesh(mesh, { morphTargetPositions: [deltas] })], morphWeights: [0] }] };
}

/** The shared-accessor fixture: `shared` true reuses ONE set of accessors for both meshes; false gives each mesh its own identical copy (used by M6 to compare sharing against duplication). */
export function sharedAccessorsSourceSpec(shared: boolean): SourceSpec {
  const first = primitiveFromMesh(weldedSphere(12, 16));
  const second = shared ? first : primitiveFromMesh(weldedSphere(12, 16));
  return {
    meshes: [
      { name: "shared-a", primitives: [first] },
      { name: "shared-b", primitives: [second] },
    ],
    nodes: [{ name: "node-a", mesh: 0 }, { name: "node-b", mesh: 1, translation: [3, 0, 0], scale: [1, 3, 0.5] }],
  };
}

function instancedScaledSpec(): SourceSpec {
  return {
    meshes: [{ name: "instanced", primitives: [primitiveFromMesh(weldedSphere(12, 16))] }],
    nodes: [{ name: "instance-a", mesh: 0 }, { name: "instance-b", mesh: 0, translation: [3, 0, 0], scale: [2, 0.5, 3] }],
  };
}

function stripSpec(): SourceSpec {
  const positions = new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0, 1, 1, 0]);
  return single("strip", { positions, indices: new Uint32Array([0, 1, 2, 3]), mode: 5 });
}

function twoPrimitiveBorderSpec(): SourceSpec {
  const left = gen.gridPatch({ origin: [0, 0, 1], uAxis: [1, 0, 0], vAxis: [0, 0, -1], cellsU: 40, cellsV: 40 });
  const right = gen.gridPatch({ origin: [1, 0, 1], uAxis: [1, 0, 0], vAxis: [0, 0, -1], cellsU: 40, cellsV: 40 });
  return {
    meshes: [{ name: "two-materials", primitives: [primitiveFromMesh(left, { material: 0 }), primitiveFromMesh(right, { material: 1 })] }],
    materials: [{ name: "material-left" }, { name: "material-right" }],
  };
}

function nonUniformScaleTorusSpec(): SourceSpec {
  return {
    meshes: [{ name: "torus", primitives: [primitiveFromMesh(gen.torusWelded({ majorSegments: 48, minorSegments: 24 }))] }],
    nodes: [{ name: "scaled-node", mesh: 0, scale: [1, 12, 0.08] }],
  };
}

export interface StorageOptions {
  readonly normal?: "FLOAT32" | "SNORM8" | "SNORM16";
  readonly uv0?: "FLOAT32" | "UNORM8" | "UNORM16" | "SNORM16";
  readonly uv1?: "UNORM16";
}

/** The M8 storage variants: control plus normalized-integer NORMAL/TEXCOORD storage. */
export const STORAGE_VARIANTS: readonly (readonly [string, StorageOptions, string])[] = [
  ["L0-storage-normal-float32", { normal: "FLOAT32" }, "control: NORMAL and TEXCOORD stored as float32"],
  ["L0-storage-normal-snorm8", { normal: "SNORM8" }, "NORMAL stored as normalized signed 8-bit integers (needs KHR_mesh_quantization in glTF 2.0)"],
  ["L0-storage-normal-snorm16", { normal: "SNORM16" }, "NORMAL stored as normalized signed 16-bit integers (needs KHR_mesh_quantization in glTF 2.0)"],
  ["L0-storage-uv0-unorm8", { uv0: "UNORM8" }, "TEXCOORD_0 stored as normalized unsigned 8-bit integers (core glTF 2.0 allows this)"],
  ["L0-storage-uv0-unorm16", { uv0: "UNORM16" }, "TEXCOORD_0 stored as normalized unsigned 16-bit integers (core glTF 2.0 allows this)"],
  ["L0-storage-uv0-snorm16", { uv0: "SNORM16" }, "TEXCOORD_0 stored as normalized signed 16-bit integers (needs KHR_mesh_quantization)"],
  ["L0-storage-uv1-unorm16", { uv1: "UNORM16" }, "TEXCOORD_1 stored as normalized unsigned 16-bit integers beside float32 TEXCOORD_0"],
];

/**
 * The storage-variant source. With `decodedControl` true every attribute is
 * stored as float32 but holds the values a spec-conformant reader decodes
 * from the normalized-integer storage, so a correct production reader must
 * see the SAME numbers in both sources.
 */
export function storageSourceSpec(options: StorageOptions, decodedControl = false): SourceSpec {
  const base = gen.withSecondUvSet(weldedSphere(8, 12));
  const attribute = (values: Float32Array | undefined, storage: AttributeStorage | undefined): { readonly values: Float32Array; readonly storage: AttributeStorage } => {
    const source = values ?? new Float32Array(0);
    const chosen = storage ?? "FLOAT32";
    return decodedControl ? { values: dequantizeThroughStorage(source, chosen), storage: "FLOAT32" } : { values: source, storage: chosen };
  };
  const primitive: PrimitiveSpec = {
    positions: base.positions,
    indices: base.indices,
    normals: attribute(base.normals, options.normal),
    texcoords: [attribute(base.uv0, options.uv0), ...(options.uv1 === undefined ? [] : [attribute(base.uv1, options.uv1)])],
  };
  return single("storage-variant", primitive);
}

/** The float32 control that holds an M8 entry's decoded values, or undefined when the entry is not a storage variant. */
export function buildDecodedControlAsset(entry: CorpusEntry): BuiltCorpusAsset | undefined {
  const variant = STORAGE_VARIANTS.find(([id]) => id === entry.id);
  if (variant === undefined) return undefined;
  const source = buildSource(storageSourceSpec(variant[1], true));
  return { entry: { ...entry, id: `${entry.id}+decoded-float32-control` }, source, digest: sourceDigest(source) };
}

export const CORPUS: readonly CorpusEntry[] = [
  // ------------------------------------------------------------------ L0
  {
    id: "L0-cube-shared-corners-12",
    layer: "L0",
    categories: ["low-poly", "very-low-targets", "empty-result-boundary", "closed-manifold"],
    description: "Closed 8-vertex, 12-triangle cube with shared corners (a closed index-welded manifold).",
    generator: "sharedCornerCube({halfExtent:1})",
    profile: "smoke",
    roles: ["GRID"],
    expectedHonestEligibility: "ELIGIBLE",
    targets: T00,
    build: () => fromMesh("cube", gen.sharedCornerCube({ halfExtent: 1 })),
  },
  {
    id: "L0-lowpoly-sphere-64",
    layer: "L0",
    categories: ["low-poly", "sub-100-triangle-prop", "closed-manifold"],
    description: "Welded UV sphere with 64 triangles (a sub-100-triangle prop).",
    generator: "uvSphereWelded({rings:5,segments:8})",
    profile: "smoke",
    roles: ["GRID", "M7_BUDGET_INDEPENDENCE"],
    expectedHonestEligibility: "ELIGIBLE",
    targets: T00,
    build: () => fromMesh("lowpoly-sphere", weldedSphere(5, 8)),
  },
  {
    id: "L0-quad-2",
    layer: "L0",
    categories: ["minimal", "open-boundary"],
    description: "One quad (two triangles), an open shell.",
    generator: "gridPatch({cells:1x1})",
    profile: "standard",
    roles: ["GRID"],
    expectedHonestEligibility: "REVIEW_REQUIRED",
    targets: T00,
    build: () => fromMesh("quad", gen.gridPatch({ origin: [0, 0, 1], uAxis: [1, 0, 0], vAxis: [0, 0, -1], cellsU: 1, cellsV: 1 })),
  },
  {
    id: "L0-unreferenced-vertex-sphere",
    layer: "L0",
    categories: ["technical-cleanup", "unreferenced-vertex", "inspection-vs-prepared-counts"],
    description: "Welded sphere plus one deliberately unreferenced vertex (preparation removes it; triangle counts must agree).",
    generator: "withUnreferencedVertex(uvSphereWelded({rings:8,segments:12}))",
    profile: "smoke",
    roles: ["GRID"],
    expectedHonestEligibility: "ELIGIBLE",
    targets: T00,
    build: () => fromMesh("unreferenced-vertex-sphere", gen.withUnreferencedVertex(weldedSphere(8, 12))),
  },
  {
    id: "L0-degenerate-triangles-cube",
    layer: "L0",
    categories: ["technical-cleanup", "degenerate-triangle", "inspection-vs-prepared-counts"],
    description: "Shared-corner cube plus two zero-area triangles (any preparation-time triangle-count divergence shows here).",
    generator: "withDegenerateTriangles(sharedCornerCube(),2)",
    profile: "standard",
    roles: ["GRID"],
    expectedHonestEligibility: "REVIEW_REQUIRED",
    targets: T00,
    build: () => fromMesh("degenerate-cube", gen.withDegenerateTriangles(gen.sharedCornerCube({ halfExtent: 1 }), 2)),
  },
  {
    id: "L0-non-indexed-cube",
    layer: "L0",
    categories: ["non-indexed"],
    description: "Cube as a non-indexed triangle soup (36 vertices, no index accessor).",
    generator: "expandToNonIndexed(sharedCornerCube())",
    profile: "standard",
    roles: ["GRID"],
    expectedHonestEligibility: "REVIEW_REQUIRED",
    targets: T00,
    build: () => {
      const soup = gen.expandToNonIndexed(gen.sharedCornerCube({ halfExtent: 1 }));
      return single("soup", { positions: soup.positions, ...(soup.normals !== undefined ? { normals: { values: soup.normals } } : {}) });
    },
  },
  {
    id: "L0-u16-indices-sphere",
    layer: "L0",
    categories: ["index-storage"],
    description: "Welded sphere with UNSIGNED_SHORT indices.",
    generator: "uvSphereWelded({rings:8,segments:12}) + indexStorage UINT16",
    profile: "standard",
    roles: ["GRID"],
    expectedHonestEligibility: "ELIGIBLE",
    targets: T00,
    build: () => fromMesh("u16-sphere", weldedSphere(8, 12), { indexStorage: "UINT16" }),
  },
  {
    id: "L0-triangle-strip-mode",
    layer: "L0",
    categories: ["blocked-classes", "unsupported-primitive-mode"],
    description: "A TRIANGLE_STRIP primitive (mode 5): not a triangle-list, must never be simplified.",
    generator: "hand-written 4-vertex strip",
    profile: "standard",
    roles: ["GRID"],
    expectedHonestEligibility: "REVIEW_REQUIRED",
    targets: T00,
    build: stripSpec,
  },
  {
    id: "L0-no-normals-sphere",
    layer: "L0",
    categories: ["missing-attributes"],
    description: "Welded sphere with POSITION only (no NORMAL, no TEXCOORD).",
    generator: "uvSphereWelded({rings:8,segments:12}) positions+indices only",
    profile: "standard",
    roles: ["GRID"],
    expectedHonestEligibility: "ELIGIBLE",
    targets: T00,
    build: () => {
      const mesh = weldedSphere(8, 12);
      return single("bare-sphere", { positions: mesh.positions, indices: mesh.indices });
    },
  },
  {
    id: "L0-skinned-sphere",
    layer: "L0",
    categories: ["blocked-classes", "skinned"],
    description: "Skinned primitive (JOINTS_0/WEIGHTS_0 with a skin): outside the static RSP-6 closure, must never reach Stage 40.",
    generator: "uvSphereWelded + JOINTS_0/WEIGHTS_0 + skin",
    profile: "smoke",
    roles: ["M5_BLOCKED_CLASS"],
    expectedHonestEligibility: "BLOCKED",
    targets: T00,
    build: skinnedSphereSpec,
  },
  {
    id: "L0-morph-sphere",
    layer: "L0",
    categories: ["blocked-classes", "morph-targets"],
    description: "Primitive with a morph target: outside the static RSP-6 closure, must never reach Stage 40.",
    generator: "uvSphereWelded + one POSITION morph target",
    profile: "smoke",
    roles: ["M5_BLOCKED_CLASS"],
    expectedHonestEligibility: "BLOCKED",
    targets: T00,
    build: morphSphereSpec,
  },
  {
    id: "L0-shared-accessors-two-meshes",
    layer: "L0",
    categories: ["sharing-instancing", "shared-accessors"],
    description: "Two meshes whose primitives share the SAME accessors (one geometry, two meshes, one node scaled non-uniformly).",
    generator: "primitiveFromMesh(uvSphereWelded) reused by two meshes",
    profile: "smoke",
    roles: ["GRID", "M6_SHARED_ACCESSORS"],
    expectedHonestEligibility: "ELIGIBLE",
    targets: [
      { meshIndex: 0, primitiveIndex: 0 },
      { meshIndex: 1, primitiveIndex: 0 },
    ],
    build: () => sharedAccessorsSourceSpec(true),
  },
  {
    id: "L0-instanced-scaled-nodes",
    layer: "L0",
    categories: ["sharing-instancing", "scaled-instance", "non-uniform-scale"],
    description: "One mesh referenced by two nodes, the second scaled non-uniformly (two occurrences).",
    generator: "uvSphereWelded + two nodes",
    profile: "standard",
    roles: ["GRID"],
    expectedHonestEligibility: "REVIEW_REQUIRED",
    targets: T00,
    build: instancedScaledSpec,
  },
  {
    id: "L0-normalmap-tangents-sphere",
    layer: "L0",
    categories: ["normal-mapped", "tangent-present"],
    description: "Welded sphere with TANGENT, TEXCOORD_0 and a material using a normalTexture.",
    generator: "uvSphereWelded({withTangents}) + normalTexture material",
    profile: "smoke",
    roles: ["GRID"],
    expectedHonestEligibility: "ELIGIBLE",
    targets: T00,
    build: () => fromMesh("normalmap-tangents", weldedSphere(12, 16, { withTangents: true }), { material: 0 }, { materials: [NORMAL_MAP_MATERIAL] }),
  },
  {
    id: "L0-normalmap-no-tangents-sphere",
    layer: "L0",
    categories: ["normal-mapped", "tangent-absent"],
    description: "Welded sphere with a normalTexture material but NO TANGENT attribute (tangent regeneration territory).",
    generator: "uvSphereWelded + normalTexture material, no tangents",
    profile: "standard",
    roles: ["GRID"],
    expectedHonestEligibility: "REVIEW_REQUIRED",
    targets: T00,
    build: () => fromMesh("normalmap-no-tangents", weldedSphere(12, 16), { material: 0 }, { materials: [NORMAL_MAP_MATERIAL] }),
  },
  {
    id: "L0-normalmap-texcoord1-sphere",
    layer: "L0",
    categories: ["normal-mapped", "texcoord-override"],
    description: "normalTexture.texCoord = 1 with two UV sets (the UV set a tangent must be derived from is not TEXCOORD_0).",
    generator: "withSecondUvSet(uvSphereWelded) + normalTexture.texCoord=1",
    profile: "standard",
    roles: ["GRID"],
    expectedHonestEligibility: "REVIEW_REQUIRED",
    targets: T00,
    build: () => fromMesh("normalmap-uv1", gen.withSecondUvSet(weldedSphere(12, 16)), { material: 0 }, { materials: [{ name: "normal-mapped-uv1", normalTexture: { texCoord: 1 } }] }),
  },
  {
    id: "L0-normalmap-split-required-cube",
    layer: "L0",
    categories: ["normal-mapped", "vertex-split-required"],
    description: "Shared-corner cube with a normalTexture material and no tangents: per-corner tangents cannot agree at a shared vertex.",
    generator: "sharedCornerCube + normalTexture material",
    profile: "standard",
    roles: ["GRID"],
    expectedHonestEligibility: "REVIEW_REQUIRED",
    targets: T00,
    build: () => fromMesh("normalmap-split-cube", gen.sharedCornerCube({ halfExtent: 1 }), { material: 0 }, { materials: [NORMAL_MAP_MATERIAL] }),
  },
  // M8 storage variants (control + normalized-integer storage)
  ...STORAGE_VARIANTS.map(
    ([id, options, description]): CorpusEntry => ({
      id,
      layer: "L0",
      categories: ["attribute-storage"],
      description: `${description}.`,
      generator: `uvSphereWelded({rings:8,segments:12}) with storage ${JSON.stringify(options)}`,
      profile: "smoke",
      roles: ["M8_STORAGE_AUDIT"],
      expectedHonestEligibility: "ELIGIBLE",
      targets: T00,
      build: () => storageSourceSpec(options),
    }),
  ),
  // ------------------------------------------------------------------ L1
  {
    id: "L1-sphere-welded-1k",
    layer: "L1",
    categories: ["curved-silhouette", "closed-manifold", "size-ladder"],
    description: "Welded UV sphere, about 1.1k triangles.",
    generator: "uvSphereWelded({rings:24,segments:24})",
    profile: "smoke",
    roles: ["GRID", "M7_BUDGET_INDEPENDENCE"],
    expectedHonestEligibility: "ELIGIBLE",
    targets: T00,
    build: () => fromMesh("sphere-1k", weldedSphere(24, 24)),
  },
  {
    id: "L1-sphere-welded-5k",
    layer: "L1",
    categories: ["curved-silhouette", "closed-manifold", "size-ladder"],
    description: "Welded UV sphere, about 4.9k triangles.",
    generator: "uvSphereWelded({rings:50,segments:50})",
    profile: "standard",
    roles: ["GRID"],
    expectedHonestEligibility: "ELIGIBLE",
    targets: T00,
    build: () => fromMesh("sphere-5k", weldedSphere(50, 50)),
  },
  {
    id: "L1-sphere-welded-20k",
    layer: "L1",
    categories: ["curved-silhouette", "closed-manifold", "size-ladder"],
    description: "Welded UV sphere, about 19.8k triangles.",
    generator: "uvSphereWelded({rings:100,segments:100})",
    profile: "standard",
    roles: ["GRID"],
    expectedHonestEligibility: "ELIGIBLE",
    targets: T00,
    build: () => fromMesh("sphere-20k", weldedSphere(100, 100)),
  },
  {
    id: "L1-sphere-welded-50k",
    layer: "L1",
    categories: ["curved-silhouette", "closed-manifold", "size-ladder"],
    description: "Welded UV sphere, about 49.6k triangles (extended profile).",
    generator: "uvSphereWelded({rings:158,segments:158})",
    profile: "extended",
    roles: ["GRID"],
    expectedHonestEligibility: "ELIGIBLE",
    targets: T00,
    build: () => fromMesh("sphere-50k", weldedSphere(158, 158)),
  },
  {
    id: "L1-sphere-welded-200k",
    layer: "L1",
    categories: ["curved-silhouette", "closed-manifold", "size-ladder"],
    description: "Welded UV sphere, about 199k triangles (extended profile; the largest rung 6G-A generates).",
    generator: "uvSphereWelded({rings:316,segments:316})",
    profile: "extended",
    roles: ["GRID"],
    expectedHonestEligibility: "ELIGIBLE",
    targets: T00,
    build: () => fromMesh("sphere-200k", weldedSphere(316, 316)),
  },
  {
    id: "L1-sphere-uv-seam-5k",
    layer: "L1",
    categories: ["uv-seams", "curved-silhouette"],
    description: "UV sphere with a duplicated seam column and pole vertices (a real UV seam), about 4.9k triangles.",
    generator: "uvSphere({rings:50,segments:50})",
    profile: "standard",
    roles: ["GRID"],
    expectedHonestEligibility: "REVIEW_REQUIRED",
    targets: T00,
    build: () => fromMesh("sphere-seam-5k", gen.uvSphere({ rings: 50, segments: 50 })),
  },
  {
    id: "L1-sphere-flatshaded-5k",
    layer: "L1",
    categories: ["hard-normals", "curved-silhouette"],
    description: "Sphere unwelded into per-triangle vertices with face normals (hard normals everywhere), about 4.9k triangles.",
    generator: "flatShaded(uvSphereWelded({rings:50,segments:50}))",
    profile: "standard",
    roles: ["GRID"],
    expectedHonestEligibility: "REVIEW_REQUIRED",
    targets: T00,
    build: () => fromMesh("sphere-flat-5k", gen.flatShaded(weldedSphere(50, 50))),
  },
  {
    id: "L1-torus-welded-2k",
    layer: "L1",
    categories: ["curved-silhouette", "closed-manifold", "genus-1"],
    description: "Welded torus, 2,304 triangles.",
    generator: "torusWelded({majorSegments:48,minorSegments:24})",
    profile: "standard",
    roles: ["GRID"],
    expectedHonestEligibility: "ELIGIBLE",
    targets: T00,
    build: () => fromMesh("torus-2k", gen.torusWelded({ majorSegments: 48, minorSegments: 24 })),
  },
  {
    id: "L1-torus-welded-50k",
    layer: "L1",
    categories: ["curved-silhouette", "closed-manifold", "genus-1", "size-ladder"],
    description: "Welded torus, 50,000 triangles (extended profile).",
    generator: "torusWelded({majorSegments:200,minorSegments:125})",
    profile: "extended",
    roles: ["GRID"],
    expectedHonestEligibility: "ELIGIBLE",
    targets: T00,
    build: () => fromMesh("torus-50k", gen.torusWelded({ majorSegments: 200, minorSegments: 125 })),
  },
  {
    id: "L1-cylinder-capped-3k",
    layer: "L1",
    categories: ["curved-silhouette", "hard-normals", "cap-edges"],
    description: "Capped cylinder with smooth sides, seam duplicates and flat caps, about 2.5k triangles.",
    generator: "cylinder({radialSegments:96,heightSegments:12})",
    profile: "standard",
    roles: ["GRID"],
    expectedHonestEligibility: "REVIEW_REQUIRED",
    targets: T00,
    build: () => fromMesh("cylinder-3k", gen.cylinder({ radialSegments: 96, heightSegments: 12 })),
  },
  {
    id: "L1-box-hard-subdiv8",
    layer: "L1",
    categories: ["hard-normals", "uv-seams", "cube-and-chamfer"],
    description: "Box with six separate subdivided faces (hard normals, split UVs), 768 triangles.",
    generator: "box({subdivisions:8})",
    profile: "standard",
    roles: ["GRID"],
    expectedHonestEligibility: "REVIEW_REQUIRED",
    targets: T00,
    build: () => fromMesh("box-hard", gen.box({ width: 2, height: 2, depth: 2, subdivisions: 8 })),
  },
  {
    id: "L1-flat-plane-20k",
    layer: "L1",
    categories: ["large-flat-environment", "open-boundary"],
    description: "One large flat subdivided plane, 20,000 coplanar triangles.",
    generator: "gridPatch({cells:100x100})",
    profile: "standard",
    roles: ["GRID"],
    expectedHonestEligibility: "REVIEW_REQUIRED",
    targets: T00,
    build: () => fromMesh("flat-plane", gen.gridPatch({ origin: [-50, 0, 50], uAxis: [100, 0, 0], vAxis: [0, 0, -100], cellsU: 100, cellsV: 100, uvScale: 16 })),
  },
  {
    id: "L1-room-module-4k",
    layer: "L1",
    categories: ["large-flat-environment", "open-boundary", "uv-tiling"],
    description: "Room-like environment module: floor plus four walls merged in one primitive, UVs tiled in metres (out of [0,1]).",
    generator: "roomModule({width:8,depth:6,height:3,cellsPerSide:28})",
    profile: "standard",
    roles: ["GRID"],
    expectedHonestEligibility: "REVIEW_REQUIRED",
    targets: T00,
    build: () => fromMesh("room", gen.roomModule({ width: 8, depth: 6, height: 3, cellsPerSide: 28 })),
  },
  {
    id: "L1-fence-thin-2k",
    layer: "L1",
    categories: ["thin-geometry", "railing"],
    description: "Fence: 20 thin posts and two rails, all thin boxes merged in one primitive.",
    generator: "fence({postCount:20,spacing:0.5,postHeight:1.2,thickness:0.03,subdivisions:3})",
    profile: "standard",
    roles: ["GRID"],
    expectedHonestEligibility: "REVIEW_REQUIRED",
    targets: T00,
    build: () => fromMesh("fence", gen.fence({ postCount: 20, spacing: 0.5, postHeight: 1.2, thickness: 0.03, subdivisions: 3 })),
  },
  {
    id: "L1-blade-thin-2k",
    layer: "L1",
    categories: ["thin-geometry", "blade"],
    description: "A blade: 3 m by 0.6 m by 2 mm, finely subdivided.",
    generator: "box({width:0.6,height:0.002,depth:3,subdivisions:12})",
    profile: "standard",
    roles: ["GRID"],
    expectedHonestEligibility: "REVIEW_REQUIRED",
    targets: T00,
    build: () => fromMesh("blade", gen.box({ width: 0.6, height: 0.002, depth: 3, subdivisions: 12 })),
  },
  {
    id: "L1-wire-loop-thin-2k",
    layer: "L1",
    categories: ["thin-geometry", "wire"],
    description: "A wire loop: torus with a 4 mm tube radius on a 1 m loop.",
    generator: "torusWelded({majorSegments:128,minorSegments:6,majorRadius:1,minorRadius:0.004})",
    profile: "standard",
    roles: ["GRID"],
    expectedHonestEligibility: "ELIGIBLE",
    targets: T00,
    build: () => fromMesh("wire", gen.torusWelded({ majorSegments: 128, minorSegments: 6, majorRadius: 1, minorRadius: 0.004 })),
  },
  {
    id: "L1-two-primitive-border-3k",
    layer: "L1",
    categories: ["material-boundaries", "shared-border", "open-boundary"],
    description: "Two primitives with two materials sharing one border edge (a material boundary across primitives).",
    generator: "two gridPatch({cells:40x40}) sharing x=1",
    profile: "standard",
    roles: ["GRID"],
    expectedHonestEligibility: "REVIEW_REQUIRED",
    targets: [
      { meshIndex: 0, primitiveIndex: 0 },
      { meshIndex: 0, primitiveIndex: 1 },
    ],
    build: twoPrimitiveBorderSpec,
  },
  {
    id: "L1-normalmap-welded-sphere-5k",
    layer: "L1",
    categories: ["normal-mapped", "tangent-present"],
    description: "Welded sphere with TANGENT, TEXCOORD_0 and a normalTexture material, about 4.9k triangles.",
    generator: "uvSphereWelded({rings:50,segments:50,withTangents}) + normalTexture material",
    profile: "standard",
    roles: ["GRID"],
    expectedHonestEligibility: "ELIGIBLE",
    targets: T00,
    build: () => fromMesh("normalmap-5k", weldedSphere(50, 50, { withTangents: true }), { material: 0 }, { materials: [NORMAL_MAP_MATERIAL] }),
  },
  {
    id: "L1-tiny-feature-plate-2k",
    layer: "L1",
    categories: ["quantization-stress", "tiny-features"],
    description: "A 100 m plate with one 5 cm pyramid at its centre: a tiny feature against a coarse quantization grid.",
    generator: "plateWithTinyFeature({plateSize:100,plateCells:30,featureSize:0.05})",
    profile: "standard",
    roles: ["GRID"],
    expectedHonestEligibility: "REVIEW_REQUIRED",
    targets: T00,
    build: () => fromMesh("tiny-feature-plate", gen.plateWithTinyFeature({ plateSize: 100, plateCells: 30, featureSize: 0.05 })),
  },
  {
    id: "L1-far-from-origin-sphere-5k",
    layer: "L1",
    categories: ["quantization-stress", "far-from-origin"],
    description: "Welded sphere translated 4 km from the origin on two axes (float32 precision stress).",
    generator: "transformMesh(uvSphereWelded({rings:50,segments:50}),{translate:[4000,0,-4000]})",
    profile: "standard",
    roles: ["GRID"],
    expectedHonestEligibility: "ELIGIBLE",
    targets: T00,
    build: () => fromMesh("far-sphere", gen.transformMesh(weldedSphere(50, 50), { translate: [4000, 0, -4000] })),
  },
  {
    id: "L1-nonuniform-scale-torus-2k",
    layer: "L1",
    categories: ["quantization-stress", "non-uniform-scale", "scaled-instance"],
    description: "Welded torus under a node with non-uniform scale [1, 12, 0.08] (mesh-local step versus world-space effect).",
    generator: "torusWelded({48,24}) with node scale [1,12,0.08]",
    profile: "standard",
    roles: ["GRID"],
    expectedHonestEligibility: "REVIEW_REQUIRED",
    targets: T00,
    build: nonUniformScaleTorusSpec,
  },
];

export function corpusEntriesForProfile(profile: CorpusProfile): readonly CorpusEntry[] {
  const rank: Record<CorpusProfile, number> = { smoke: 0, standard: 1, extended: 2 };
  return CORPUS.filter((entry) => rank[entry.profile] <= rank[profile]);
}

export function findCorpusEntry(id: string): CorpusEntry {
  const entry = CORPUS.find((candidate) => candidate.id === id);
  if (entry === undefined) throw new RangeError(`unknown corpus entry "${id}"`);
  return entry;
}

export interface BuiltCorpusAsset {
  readonly entry: CorpusEntry;
  readonly source: BuiltSource;
  readonly digest: string;
}

export function buildCorpusAsset(entry: CorpusEntry): BuiltCorpusAsset {
  const source = buildSource(entry.build());
  return { entry, source, digest: sourceDigest(source) };
}

export interface CorpusManifestEntry {
  readonly id: string;
  readonly layer: CorpusLayer;
  readonly categories: readonly string[];
  readonly description: string;
  readonly generator: string;
  readonly profile: CorpusProfile;
  readonly roles: readonly CorpusRole[];
  readonly targets: readonly PrimitiveTarget[];
  readonly sourceSha256: string;
  readonly triangleCount: number;
  readonly vertexCount: number;
  readonly primitiveCount: number;
  readonly binaryByteLength: number;
  readonly expectedHonestEligibility?: string;
}

export interface CorpusManifest {
  readonly statement: typeof CORPUS_NOT_GOLDEN_STATEMENT;
  readonly manifestVersion: typeof CORPUS_MANIFEST_VERSION;
  readonly layers: { readonly L0: string; readonly L1: string; readonly L2: string };
  readonly provenance: string;
  readonly entryCount: number;
  readonly entries: readonly CorpusManifestEntry[];
}

/** Builds the versioned corpus manifest from the generators. `entries` selects a subset (tests); the committed manifest lists every entry. */
export function buildCorpusManifest(entries: readonly CorpusEntry[] = CORPUS): CorpusManifest {
  const manifestEntries = entries.map((entry): CorpusManifestEntry => {
    const asset = buildCorpusAsset(entry);
    return {
      id: entry.id,
      layer: entry.layer,
      categories: entry.categories,
      description: entry.description,
      generator: entry.generator,
      profile: entry.profile,
      roles: entry.roles,
      targets: entry.targets,
      sourceSha256: asset.digest,
      triangleCount: asset.source.counts.triangleCount,
      vertexCount: asset.source.counts.vertexCount,
      primitiveCount: asset.source.counts.primitiveCount,
      binaryByteLength: asset.source.counts.binaryByteLength,
      ...(entry.expectedHonestEligibility !== undefined ? { expectedHonestEligibility: entry.expectedHonestEligibility } : {}),
    };
  });
  return {
    statement: CORPUS_NOT_GOLDEN_STATEMENT,
    manifestVersion: CORPUS_MANIFEST_VERSION,
    layers: {
      L0: "small deterministic synthetic fixtures (code-generated)",
      L1: "generated procedural calibration assets, about 1k to 200k triangles (code-generated)",
      L2: "NOT PRESENT: real owner-provided assets are later scope (RSP-6G-F)",
    },
    provenance: "Every source is generated by arithmetic (tools/geometry-calibration/mesh-generators.ts); no third-party art, no binary asset, no owner asset; nothing here is redistributable art and nothing needs a licence.",
    entryCount: manifestEntries.length,
    entries: manifestEntries,
  };
}

export { GEOMETRY_BIN_URI };
