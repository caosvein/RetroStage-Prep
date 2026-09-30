/**
 * RSP-6G-B2 test groups AC / AD / TG / IG: static ATTRIBUTE quantization
 * (`QuantizeGeometryAttributes`) wired into the REAL geometry-candidate
 * worker/job path (real `node:worker_threads` Workers through
 * `startGeometryCandidateJob`).
 *
 *  - AC  -- pure NORMAL, pure TEXCOORD, both; evidence, determinism, the
 *           single Stage-40 identity, source immutability, shared accessors.
 *  - AD  -- the fail-closed domain/storage/availability/value/resource
 *           outcomes (each is explicit and never reaches CANDIDATE_READY),
 *           and the skin/morph boundary end-to-end.
 *  - TG  -- tangent necessity after attribute quantization: NORMAL change
 *           and effective-UV change force regeneration, an UNRELATED
 *           TEXCOORD_1 does not, no tangent-space detail is NOT_REQUIRED,
 *           an unchanged normal-mapped primitive stays PRESERVED, final
 *           tangent inputs come from the FINAL Stage-40 candidate, a
 *           non-representable UV transform fails closed, and the 6F
 *           VERTEX_DOMAIN_SPLIT_REQUIRED outcome is preserved.
 *  - IG  -- the host-side identity/capability binding of a GENERATED
 *           attribute outcome through a real dispatch.
 *  - OR  -- (RSP-6G-B CORR1) ORDER TRUTH: the resolved recipe order, the
 *           resolved AssetTranslationPlan order and the order the real
 *           worker executes are one order (cleanup -> simplify ->
 *           positions -> attributes -> ONE final tangent repair).
 *
 * Fixtures are synthetic and generic. A 3x3 undulating grid that the
 * simplifier legitimately cannot reduce (the established NO_REDUCTION
 * idiom: target 1 triangle at a near-zero error budget) keeps topology
 * and positions FIXED, so every tangent-necessity difference below is
 * attributable to the attribute stage alone.
 */
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { test } from "node:test";

import { ASSET_SEMANTICS_NORMALIZATION_VERSION } from "@retrostage-prep/asset-semantics";
import {
  createContentSelectionIdentity,
  createLogicalOutputIdentity,
  createProfileId,
  createRecipeHash,
  createRecipeId,
  createRecipeOperationId,
  createSchemaVersion,
  createSourceAssetId,
  createSourceGraphHash,
  createSourceGraphId,
  createSourceResourceId,
} from "@retrostage-prep/contracts";
import { createProfileComposition, createRecipe, createRecipeOperation, createResolvedResourceEntry, createSourceResourceGraph } from "@retrostage-prep/project-domain";
import { createOperationClassificationRegistry, resolveRecipe } from "@retrostage-prep/translation-core";
import {
  GEOMETRY_ATTRIBUTE_QUANTIZATION_CAPABILITY,
  quantizeNormals,
  RSP6GB_ATTRIBUTE_QUANTIZER_IMPLEMENTATION_VERSION,
  TANGENT_REGENERATION_CAPABILITY,
  TANGENT_REGENERATION_IMPLEMENTATION_VERSION,
  type GeometryAttributeResourceBudget,
} from "@retrostage-prep/geometry";
import { createMeshStructuralLocator, createPrimitiveStructuralLocator } from "@retrostage-prep/inspection";
import {
  ASSET_TRANSLATION_PLAN_IMPLEMENTATION_VERSION,
  computeLogicalOutputIdentity,
  computeToolchainIdentity,
  createCapabilityManifest,
  createOperationDefinitionRegistry,
  createPlanningFacts,
  createProcessingOperationDefinition,
  createTechnicalRepairRegistry,
  resolveAssetTranslationPlan,
  type CapabilityManifest,
  type PlannedStep,
  type ToolchainManifest,
} from "@retrostage-prep/processing-ir";
import { ProcessingJobRunner, type ProcessingJobProgressEvent } from "@retrostage-prep/processing-jobs";

import {
  createGeometryCandidateOnlyTrustedWorkerEntrypoints,
  startGeometryCandidateJob,
  type GeometryCandidateJobOutcome,
} from "./geometry-candidate-job.ts";
import { ASSET_SAFE_CLEANUP_OPERATION_CAPABILITY, ASSET_SAFE_CLEANUP_OPERATION_TYPE, createAssetSafeCleanupOperationDefinition } from "./asset-safe-cleanup-operation-definition.ts";
import {
  createQuantizeGeometryAttributesOperationDefinition,
  QUANTIZE_GEOMETRY_ATTRIBUTES_CAPABILITY,
  QUANTIZE_GEOMETRY_ATTRIBUTES_OPERATION_TYPE,
} from "./geometry-attribute-operation-definition.ts";
import { createSimplifyMeshOperationDefinition, GEOMETRY_CANDIDATE_READY_FOR_SIMPLIFICATION_FACT, SIMPLIFY_MESH_CAPABILITY, SIMPLIFY_MESH_OPERATION_TYPE } from "./geometry-candidate-operation-definition.ts";
import {
  createQuantizeGeometryPositionsOperationDefinition,
  QUANTIZE_GEOMETRY_POSITIONS_CAPABILITY,
  QUANTIZE_GEOMETRY_POSITIONS_OPERATION_TYPE,
} from "./geometry-precision-operation-definition.ts";
import { createRegenerateTangentsOperationDefinition, REGENERATE_TANGENTS_CAPABILITY, REGENERATE_TANGENTS_OPERATION_TYPE } from "./tangent-regeneration-operation-definition.ts";
import type { GeometryAttributeRequestWire, GeometryCandidateWorkerPayload, GeometryPrecisionPositionPolicyWire } from "./geometry-candidate-worker-protocol.ts";

const GENEROUS_TIMEOUT_MS = 30_000;
const CANDIDATE_BUDGET = { maxInputVertexCount: 10_000, maxInputTriangleCount: 10_000 };
const TANGENT_BUDGET = { maxTriangleCount: 100_000, maxCornerCount: 300_000, maxVertexCount: 100_000 };
const ATTRIBUTE_BUDGET: GeometryAttributeResourceBudget = { maxVertexCount: 10_000, maxIndexCount: 30_000, maxTexcoordSetCount: 8, maxScalarCount: 1_000_000, maxOutputBufferBytes: 8_000_000 };
const LOGICAL_IDENTITY = createLogicalOutputIdentity("logical-output:rsp6gb2-attr-fixture");
const PRECISION_LOGICAL_IDENTITY = createLogicalOutputIdentity("logical-output:rsp6gb2-attr-fixture-precision");
const NORMAL_8 = { kind: "QUANTIZE", levels: 8 } as const;
const NORMAL_NONE = { kind: "NONE" } as const;
const UV_NONE = { kind: "NONE" } as const;
const uvQuantize = (step: number, ...sets: number[]) => ({ kind: "QUANTIZE" as const, step, sets });

// ---------------------------------------------------------------------------
// Toolchain: a real manifest admitting BOTH new-slice capabilities at their real versions.
// ---------------------------------------------------------------------------

function buildManifest(capabilities: CapabilityManifest): ToolchainManifest {
  return {
    prepEngineVersion: "prep-engine-rsp6gb2-fixture",
    processingPlannerImplementationVersion: ASSET_TRANSLATION_PLAN_IMPLEMENTATION_VERSION,
    semanticNormalizationVersion: ASSET_SEMANTICS_NORMALIZATION_VERSION,
    capabilities,
    technicalRepairs: createTechnicalRepairRegistry([]),
  };
}
const ATTRIBUTE_CAPABILITY = {
  capability: GEOMETRY_ATTRIBUTE_QUANTIZATION_CAPABILITY,
  implementationVersion: RSP6GB_ATTRIBUTE_QUANTIZER_IMPLEMENTATION_VERSION,
  determinismClass: "LOGICALLY_DETERMINISTIC",
} as const;
const TANGENT_CAPABILITY = {
  capability: TANGENT_REGENERATION_CAPABILITY,
  implementationVersion: TANGENT_REGENERATION_IMPLEMENTATION_VERSION,
  determinismClass: "LOGICALLY_DETERMINISTIC",
} as const;
const FULL_MANIFEST = buildManifest(createCapabilityManifest([ATTRIBUTE_CAPABILITY, TANGENT_CAPABILITY]));
const FULL_TOOLCHAIN_IDENTITY = computeToolchainIdentity(FULL_MANIFEST);

// ---------------------------------------------------------------------------
// Fixture builder: hand-assembled glTF JSON + one embedded buffer.
// ---------------------------------------------------------------------------

function f32Bytes(values: readonly number[]): Uint8Array {
  const arr = new Float32Array(values);
  return new Uint8Array(arr.buffer, arr.byteOffset, arr.byteLength);
}
function u32Bytes(values: readonly number[]): Uint8Array {
  const arr = new Uint32Array(values);
  return new Uint8Array(arr.buffer, arr.byteOffset, arr.byteLength);
}
function u16Bytes(values: readonly number[]): Uint8Array {
  const arr = new Uint16Array(values);
  return new Uint8Array(arr.buffer, arr.byteOffset, arr.byteLength);
}
function i16Bytes(values: readonly number[]): Uint8Array {
  const arr = new Int16Array(values);
  return new Uint8Array(arr.buffer, arr.byteOffset, arr.byteLength);
}
const pad4 = (n: number): number => (4 - (n % 4)) % 4;

interface AttrSpec {
  readonly semantic: string;
  readonly type: "SCALAR" | "VEC2" | "VEC3" | "VEC4";
  readonly componentType: 5126 | 5123 | 5122;
  readonly normalized?: boolean;
  readonly bytes: Uint8Array;
  readonly count: number;
}
const f32Attr = (semantic: string, type: AttrSpec["type"], values: readonly number[], components: number): AttrSpec => ({
  semantic,
  type,
  componentType: 5126,
  bytes: f32Bytes(values),
  count: values.length / components,
});

interface MeshSpec {
  readonly label: string;
  readonly positions: readonly number[];
  readonly indices: readonly number[];
  readonly attributes: readonly AttrSpec[];
  /** Raw glTF material JSON, or `undefined` for no material at all. */
  readonly material?: Record<string, unknown>;
  readonly extensionsUsed?: readonly string[];
  readonly skin?: boolean;
  readonly morph?: boolean;
  /** Adds a SECOND primitive to the same mesh that references exactly the same accessors (shared NORMAL/TEXCOORD accessors). */
  readonly duplicatePrimitive?: boolean;
  readonly simplification: { readonly targetTriangleCount: number; readonly targetError: number };
}

interface Built {
  readonly gltfJson: Record<string, unknown>;
  readonly resourceMap: Record<string, Uint8Array>;
  readonly bytes: Uint8Array;
}

function buildGltf(spec: MeshSpec): Built {
  const vertexCount = spec.positions.length / 3;
  const attributes: Record<string, number> = {};
  const accessors: Record<string, unknown>[] = [];
  const views: { buffer: number; byteOffset: number; byteLength: number }[] = [];
  let offset = 0;
  const chunks: Uint8Array[] = [];
  const addPart = (bytes: Uint8Array): number => {
    const viewIndex = views.length;
    views.push({ buffer: 0, byteOffset: offset, byteLength: bytes.byteLength });
    chunks.push(bytes, new Uint8Array(pad4(bytes.byteLength)));
    offset += bytes.byteLength + pad4(bytes.byteLength);
    return viewIndex;
  };
  const addAccessor = (bytes: Uint8Array, accessor: Record<string, unknown>): number => {
    const view = addPart(bytes);
    accessors.push({ bufferView: view, ...accessor });
    return accessors.length - 1;
  };
  attributes.POSITION = addAccessor(f32Bytes(spec.positions), { componentType: 5126, count: vertexCount, type: "VEC3" });
  for (const attr of spec.attributes) {
    attributes[attr.semantic] = addAccessor(attr.bytes, {
      componentType: attr.componentType,
      count: attr.count,
      type: attr.type,
      ...(attr.normalized === true ? { normalized: true } : {}),
    });
  }
  const indicesAccessor = addAccessor(u32Bytes(spec.indices), { componentType: 5125, count: spec.indices.length, type: "SCALAR" });
  let targets: Record<string, number>[] | undefined;
  if (spec.morph === true) {
    targets = [{ POSITION: addAccessor(f32Bytes(spec.positions.map(() => 0)), { componentType: 5126, count: vertexCount, type: "VEC3" }) }];
  }
  const wantsNormalTexture = spec.material !== undefined && "normalTexture" in spec.material;
  let imageView: number | undefined;
  if (wantsNormalTexture) {
    imageView = addPart(new Uint8Array([0, 1, 2, 3]));
  }
  const total = offset;
  const combined = new Uint8Array(total);
  let cursor = 0;
  for (const chunk of chunks) {
    combined.set(chunk, cursor);
    cursor += chunk.byteLength;
  }
  const uri = `data:application/octet-stream;base64,${Buffer.from(combined).toString("base64")}`;
  const primitive: Record<string, unknown> = {
    attributes,
    indices: indicesAccessor,
    mode: 4,
    ...(spec.material === undefined ? {} : { material: 0 }),
    ...(targets === undefined ? {} : { targets }),
  };
  const gltfJson: Record<string, unknown> = {
    asset: { version: "2.0" },
    scene: 0,
    scenes: [{ nodes: spec.skin === true ? [0, 1] : [0] }],
    nodes: spec.skin === true ? [{ mesh: 0, skin: 0, name: "Node" }, { name: "Joint" }] : [{ mesh: 0, name: "Node" }],
    ...(spec.skin === true ? { skins: [{ joints: [1] }] } : {}),
    meshes: [{ name: "Mesh", primitives: spec.duplicatePrimitive === true ? [primitive, { ...primitive }] : [primitive] }],
    accessors,
    bufferViews: views,
    buffers: [{ uri, byteLength: combined.byteLength }],
    ...(spec.material === undefined ? {} : { materials: [spec.material] }),
    ...(wantsNormalTexture ? { textures: [{ source: 0 }], images: [{ mimeType: "image/png", bufferView: imageView }] } : {}),
    ...(spec.extensionsUsed === undefined ? {} : { extensionsUsed: [...spec.extensionsUsed] }),
  };
  return { gltfJson, resourceMap: { [uri]: combined }, bytes: combined };
}

// ---------------------------------------------------------------------------
// Geometry: the 3x3 undulating grid the simplifier cannot reduce.
// ---------------------------------------------------------------------------

const SEGMENTS = 2;
const VERTEX_COUNT = (SEGMENTS + 1) * (SEGMENTS + 1);

function gridGeometry(): { readonly positions: readonly number[]; readonly indices: readonly number[] } {
  const stride = SEGMENTS + 1;
  const positions: number[] = [];
  for (let j = 0; j <= SEGMENTS; j += 1) {
    for (let i = 0; i <= SEGMENTS; i += 1) {
      positions.push(i, j, 0.05 * Math.sin(i * 1.3) * Math.cos(j * 0.9));
    }
  }
  const indices: number[] = [];
  for (let j = 0; j < SEGMENTS; j += 1) {
    for (let i = 0; i < SEGMENTS; i += 1) {
      const a = j * stride + i;
      const b = a + 1;
      const c = a + stride;
      const d = c + 1;
      indices.push(a, c, b, b, c, d);
    }
  }
  return { positions, indices };
}
const TRIANGLE_COUNT = SEGMENTS * SEGMENTS * 2;

/** Normals that a levels=8 octahedral snap CHANGES (off-grid, all non-zero, unit). */
function tiltedNormals(): number[] {
  const out: number[] = [];
  for (let j = 0; j <= SEGMENTS; j += 1) {
    for (let i = 0; i <= SEGMENTS; i += 1) {
      const x = 0.35 * (i - 1) + 0.03;
      const y = 0.25 * (j - 1) + 0.11;
      const len = Math.hypot(x, y, 1);
      out.push(x / len, y / len, 1 / len);
    }
  }
  return out;
}
/** Normals already exactly on every octahedral grid (0,0,1): quantization changes NOTHING. */
function upNormals(): number[] {
  return Array.from({ length: VERTEX_COUNT }, () => [0, 0, 1]).flat();
}
/** UVs at i/2, j/2 -- exactly on a 0.25 grid (unchanged by step 0.25) and moved by step 0.3. */
function uvGrid(): number[] {
  const out: number[] = [];
  for (let j = 0; j <= SEGMENTS; j += 1) {
    for (let i = 0; i <= SEGMENTS; i += 1) {
      out.push(i / SEGMENTS, j / SEGMENTS);
    }
  }
  return out;
}
/** A second UV set, off every grid used below. */
function uvOffGrid(): number[] {
  const out: number[] = [];
  for (let j = 0; j <= SEGMENTS; j += 1) {
    for (let i = 0; i <= SEGMENTS; i += 1) {
      out.push(0.11 * i + 0.03, 0.17 * j + 0.05);
    }
  }
  return out;
}
const uniformTangents = (): number[] => Array.from({ length: VERTEX_COUNT }, () => [1, 0, 0, 1]).flat();
const NO_REDUCTION = { targetTriangleCount: 1, targetError: 1e-7 } as const;

interface GridOptions {
  readonly label: string;
  readonly normals?: readonly number[] | "none";
  readonly uv0?: boolean;
  readonly uv1?: boolean;
  readonly tangent?: boolean;
  readonly colors?: boolean;
  readonly custom?: boolean;
  readonly material?: Record<string, unknown>;
  readonly extensionsUsed?: readonly string[];
  readonly skin?: boolean;
  readonly morph?: boolean;
  readonly duplicatePrimitive?: boolean;
  readonly extraAttributes?: readonly AttrSpec[];
}

function gridSpec(options: GridOptions): MeshSpec {
  const { positions, indices } = gridGeometry();
  const attributes: AttrSpec[] = [];
  if (options.normals !== "none") {
    attributes.push(f32Attr("NORMAL", "VEC3", options.normals ?? tiltedNormals(), 3));
  }
  if (options.uv0 !== false) {
    attributes.push(f32Attr("TEXCOORD_0", "VEC2", uvGrid(), 2));
  }
  if (options.uv1 === true) {
    attributes.push(f32Attr("TEXCOORD_1", "VEC2", uvOffGrid(), 2));
  }
  if (options.tangent === true) {
    attributes.push(f32Attr("TANGENT", "VEC4", uniformTangents(), 4));
  }
  if (options.colors === true) {
    attributes.push(f32Attr("COLOR_0", "VEC4", Array.from({ length: VERTEX_COUNT }, () => [0.2, 0.4, 0.6, 1]).flat(), 4));
  }
  if (options.custom === true) {
    attributes.push(f32Attr("_CUSTOM", "SCALAR", Array.from({ length: VERTEX_COUNT }, (_, index) => index * 0.5), 1));
  }
  if (options.skin === true) {
    attributes.push({ semantic: "JOINTS_0", type: "VEC4", componentType: 5123, bytes: u16Bytes(new Array<number>(VERTEX_COUNT * 4).fill(0)), count: VERTEX_COUNT });
    attributes.push(f32Attr("WEIGHTS_0", "VEC4", Array.from({ length: VERTEX_COUNT }, () => [1, 0, 0, 0]).flat(), 4));
  }
  attributes.push(...(options.extraAttributes ?? []));
  return {
    label: options.label,
    positions,
    indices,
    attributes,
    ...(options.material === undefined ? {} : { material: options.material }),
    ...(options.extensionsUsed === undefined ? {} : { extensionsUsed: options.extensionsUsed }),
    ...(options.skin === true ? { skin: true } : {}),
    ...(options.morph === true ? { morph: true } : {}),
    ...(options.duplicatePrimitive === true ? { duplicatePrimitive: true } : {}),
    simplification: NO_REDUCTION,
  };
}
const NORMAL_MAP_MATERIAL = { name: "NormalMapped", normalTexture: { index: 0 } } as const;
const NORMAL_MAP_UV1_MATERIAL = { name: "NormalMappedUv1", normalTexture: { index: 0, texCoord: 1 } } as const;
const PLAIN_MATERIAL = { name: "Plain" } as const;

// ---------------------------------------------------------------------------
// Payload / run helpers.
// ---------------------------------------------------------------------------

interface PayloadOptions {
  readonly spec: MeshSpec;
  readonly primitiveIndex?: number;
  readonly attributes?: GeometryAttributeRequestWire | undefined;
  readonly positionPolicy?: GeometryPrecisionPositionPolicyWire;
  readonly quantizationMaxVertexCount?: number;
  readonly applyToDocument?: boolean;
  readonly tangent?: { readonly applyToDocument: boolean } | undefined;
  readonly contentSelectionIdentityValue?: string;
  readonly logicalOutputIdentity?: GeometryCandidateWorkerPayload["logicalOutputIdentity"];
  readonly geometryPrecisionLogicalOutputIdentity?: GeometryCandidateWorkerPayload["logicalOutputIdentity"];
}

function attributesWire(normal: GeometryAttributeRequestWire["normal"], texcoord: GeometryAttributeRequestWire["texcoord"], resourceBudget: GeometryAttributeResourceBudget = ATTRIBUTE_BUDGET): GeometryAttributeRequestWire {
  return { normal, texcoord, resourceBudget };
}

function buildPayload(options: PayloadOptions): GeometryCandidateWorkerPayload {
  const { gltfJson, resourceMap } = buildGltf(options.spec);
  const primitiveIndex = options.primitiveIndex ?? 0;
  const sourceGraphHash = `sha256:rsp6gb2-${options.spec.label}`;
  const identity = {
    sourceGraphHash,
    primitiveLocatorValue: createPrimitiveStructuralLocator(sourceGraphHash, 0, primitiveIndex).value,
    meshLocatorValue: createMeshStructuralLocator(sourceGraphHash, 0).value,
    ...(options.contentSelectionIdentityValue === undefined ? {} : { contentSelectionIdentityValue: options.contentSelectionIdentityValue }),
  };
  return {
    format: "gltf",
    gltfJson,
    resourceMap,
    primitiveLocator: { meshIndex: 0, primitiveIndex },
    identity,
    logicalOutputIdentity: options.logicalOutputIdentity ?? LOGICAL_IDENTITY,
    maxTriangleCountForDeepAnalysis: 1_000_000,
    applyAutoSafeRepairs: true,
    translationEligibility: { identity, eligibility: { status: "ELIGIBLE", reasons: [] } },
    simplification: options.spec.simplification,
    domainResourceBudget: CANDIDATE_BUDGET,
    geometryPrecision: {
      geometryPrecisionIntent: "PRECISION_MEDIUM",
      positionPolicy: options.positionPolicy ?? { kind: "NONE" },
      basisResourceBudget: { maxMeshPrimitiveCount: 10, maxAggregatePositionVertexCount: 10_000, maxAggregatePositionScalarCount: 100_000 },
      quantizationResourceBudget: { maxVertexCount: options.quantizationMaxVertexCount ?? 10_000, maxScalarCount: 100_000, maxOutputBufferBytes: 10_000_000 },
      ...(options.attributes === undefined ? {} : { attributes: options.attributes }),
      applyToDocument: options.applyToDocument ?? true,
    },
    geometryPrecisionLogicalOutputIdentity: options.geometryPrecisionLogicalOutputIdentity ?? PRECISION_LOGICAL_IDENTITY,
    ...(options.tangent === undefined ? {} : { tangentRegeneration: { resourceBudget: TANGENT_BUDGET, applyToDocument: options.tangent.applyToDocument } }),
  };
}

interface RunExtras {
  readonly toolchainManifest?: ToolchainManifest | undefined;
  readonly toolchainIdentity?: ReturnType<typeof computeToolchainIdentity> | undefined;
  readonly recipeHash?: ReturnType<typeof createRecipeHash> | undefined;
  readonly progress?: ProcessingJobProgressEvent[];
}

const DEFAULT_EXTRAS: RunExtras = { toolchainManifest: FULL_MANIFEST, toolchainIdentity: FULL_TOOLCHAIN_IDENTITY };

async function run(payload: GeometryCandidateWorkerPayload, extras: RunExtras = DEFAULT_EXTRAS): Promise<GeometryCandidateJobOutcome> {
  const runner = new ProcessingJobRunner(createGeometryCandidateOnlyTrustedWorkerEntrypoints());
  return startGeometryCandidateJob({
    runner,
    payload,
    timeoutMs: GENEROUS_TIMEOUT_MS,
    ...(extras.toolchainManifest === undefined ? {} : { toolchainManifest: extras.toolchainManifest }),
    ...(extras.toolchainIdentity === undefined ? {} : { toolchainIdentity: extras.toolchainIdentity }),
    ...(extras.recipeHash === undefined ? {} : { recipeHash: extras.recipeHash }),
    ...(extras.progress === undefined
      ? {}
      : {
          onProgress: (event: ProcessingJobProgressEvent): void => {
            extras.progress?.push(event);
          },
        }),
  }).outcome;
}

type CandidateOutcome = Extract<GeometryCandidateJobOutcome, { readonly state: "CANDIDATE_OUTCOME" }>;
function mustCandidate(outcome: GeometryCandidateJobOutcome): CandidateOutcome {
  assert.equal(outcome.state, "CANDIDATE_OUTCOME", JSON.stringify(outcome).slice(0, 800));
  if (outcome.state !== "CANDIDATE_OUTCOME") {
    throw new Error("unreachable");
  }
  return outcome;
}

async function runProgress(payload: GeometryCandidateWorkerPayload, extras: RunExtras = DEFAULT_EXTRAS): Promise<{ readonly outcome: CandidateOutcome; readonly reachedReady: boolean; readonly phases: readonly string[] }> {
  const progress: ProcessingJobProgressEvent[] = [];
  const outcome = mustCandidate(await run(payload, { ...extras, progress }));
  const phases = progress.map((event) => event.phase ?? "");
  return { outcome, reachedReady: phases.includes("CANDIDATE_READY"), phases };
}

function sha256(bytes: Uint8Array): string {
  return createHash("sha256").update(bytes).digest("hex");
}

function generatedAttribute(outcome: CandidateOutcome): Extract<NonNullable<CandidateOutcome["geometryAttributeOutcome"]>, { readonly kind: "GENERATED" }> {
  const attribute = outcome.geometryAttributeOutcome;
  assert.equal(attribute?.kind, "GENERATED", `expected a GENERATED attribute outcome, got ${JSON.stringify(attribute)?.slice(0, 500)}`);
  if (attribute?.kind !== "GENERATED") {
    throw new Error("unreachable");
  }
  return attribute;
}

// ---------------------------------------------------------------------------
// AC: pure NORMAL / pure TEXCOORD / both
// ---------------------------------------------------------------------------

void test("AC1: pure NORMAL quantization through the real worker -- GENERATED, real evidence, values equal the pure quantizer's, ONE Stage-40 identity, CANDIDATE_READY reached (no tangent-space detail)", async () => {
  const spec = gridSpec({ label: "ac1", material: PLAIN_MATERIAL });
  const { outcome, reachedReady } = await runProgress(buildPayload({ spec, attributes: attributesWire(NORMAL_8, UV_NONE) }));
  assert.equal(outcome.candidateOutcome.kind, "NO_REDUCTION", "fixture sanity: topology is fixed");
  assert.equal(outcome.geometryPrecisionOutcome?.kind, "GENERATED");
  const attribute = generatedAttribute(outcome);
  const candidate = attribute.candidate;
  assert.deepEqual(candidate.parameters.normal, NORMAL_8);
  assert.deepEqual(candidate.parameters.texcoord, UV_NONE);
  assert.equal(candidate.texcoordSets.length, 0, "a NONE texcoord policy touches no set");
  assert.ok(candidate.normal !== undefined);
  const metrics = candidate.normal.metrics;
  assert.equal(metrics.inputVertexCount, VERTEX_COUNT);
  assert.ok(metrics.changedVertexCount > 0 && metrics.changedVertexCount <= VERTEX_COUNT);
  assert.equal(metrics.changedVertexCount + metrics.unchangedVertexCount, VERTEX_COUNT);
  assert.equal(metrics.zeroNormalCount, 0);
  assert.equal(metrics.levels, 8);
  assert.ok(metrics.maxAngularDeviationRadians > 0 && metrics.maxAngularDeviationRadians < 0.5);
  assert.ok(metrics.meanAngularDeviationRadians > 0 && metrics.meanAngularDeviationRadians <= metrics.maxAngularDeviationRadians);
  // Every emitted normal is unit length.
  for (let v = 0; v < VERTEX_COUNT; v += 1) {
    const length = Math.hypot(candidate.normal.values[3 * v] ?? 0, candidate.normal.values[3 * v + 1] ?? 0, candidate.normal.values[3 * v + 2] ?? 0);
    assert.ok(Math.abs(length - 1) < 1e-6, `vertex ${String(v)} normal length ${String(length)}`);
  }
  // The worker's values are exactly the RSP-owned pure function's values over the same source.
  const expected = quantizeNormals({ normals: new Float32Array(tiltedNormals()), policy: NORMAL_8, resourceBudget: ATTRIBUTE_BUDGET });
  assert.equal(expected.kind, "SUCCESS");
  if (expected.kind === "SUCCESS") {
    assert.deepEqual(Array.from(candidate.normal.values), Array.from(expected.result.normals));
  }
  // ONE candidate, ONE identity: the attribute half carries the SAME final Stage-40 identity the position half carries.
  assert.equal(candidate.logicalOutputIdentity, PRECISION_LOGICAL_IDENTITY);
  assert.equal(outcome.geometryPrecisionOutcome?.kind === "GENERATED" ? outcome.geometryPrecisionOutcome.candidate.logicalOutputIdentity : undefined, PRECISION_LOGICAL_IDENTITY);
  assert.equal(candidate.quantizer.implementationVersion, RSP6GB_ATTRIBUTE_QUANTIZER_IMPLEMENTATION_VERSION);
  assert.equal(outcome.tangentRepairOutcome?.kind, "NOT_REQUIRED", "no tangent-space detail => tangent repair is NOT_REQUIRED even though normals changed");
  assert.equal(reachedReady, true);
});

void test("AC2: pure TEXCOORD quantization -- only the selected set is emitted, evidence carries the changed-coordinate count, displacement, step and introduced-degenerate count", async () => {
  const spec = gridSpec({ label: "ac2", uv1: true, material: PLAIN_MATERIAL });
  const { outcome, reachedReady } = await runProgress(buildPayload({ spec, attributes: attributesWire(NORMAL_NONE, uvQuantize(0.3, 0)) }));
  const candidate = generatedAttribute(outcome).candidate;
  assert.equal(candidate.normal, undefined, "a NONE normal policy emits no NORMAL entry");
  assert.deepEqual(candidate.texcoordSets.map((entry) => entry.set), [0], "the unselected TEXCOORD_1 is never emitted");
  const entry = candidate.texcoordSets[0];
  assert.ok(entry !== undefined);
  assert.equal(entry.metrics.set, 0);
  assert.equal(entry.metrics.step, 0.3);
  assert.equal(entry.metrics.inputVertexCount, VERTEX_COUNT);
  assert.ok(entry.metrics.changedCoordinateCount > 0);
  assert.ok(entry.metrics.maxUvDisplacement > 0 && entry.metrics.meanUvDisplacement <= entry.metrics.maxUvDisplacement);
  assert.equal(entry.metrics.triangleCount, TRIANGLE_COUNT);
  assert.equal(entry.metrics.introducedUvDegenerateTriangleCount, 0);
  assert.equal(reachedReady, true);
});

void test("AC3: a step so coarse that every UV snaps to the origin is REPORTED as introduced-degenerate triangles (evidence, never silently hidden)", async () => {
  const spec = gridSpec({ label: "ac3", material: PLAIN_MATERIAL });
  const { outcome } = await runProgress(buildPayload({ spec, attributes: attributesWire(NORMAL_NONE, uvQuantize(4, 0)) }));
  const entry = generatedAttribute(outcome).candidate.texcoordSets[0];
  assert.ok(entry !== undefined);
  assert.equal(entry.metrics.sourceUvDegenerateTriangleCount, 0);
  assert.equal(entry.metrics.introducedUvDegenerateTriangleCount, TRIANGLE_COUNT);
  assert.ok(Array.from(entry.values).every((value) => value === 0));
});

void test("AC4: NORMAL and TEXCOORD together, two selected sets -- both halves GENERATED under the one identity; COLOR/TANGENT/custom attributes are simply never named", async () => {
  const spec = gridSpec({ label: "ac4", uv1: true, tangent: true, colors: true, custom: true, material: PLAIN_MATERIAL });
  const { outcome, reachedReady } = await runProgress(buildPayload({ spec, attributes: attributesWire(NORMAL_8, uvQuantize(0.3, 0, 1)) }));
  const candidate = generatedAttribute(outcome).candidate;
  assert.ok(candidate.normal !== undefined);
  assert.deepEqual(candidate.texcoordSets.map((entry) => entry.set), [0, 1]);
  assert.equal(candidate.logicalOutputIdentity, PRECISION_LOGICAL_IDENTITY);
  assert.equal(outcome.tangentRepairOutcome?.kind, "NOT_REQUIRED");
  assert.equal(reachedReady, true);
});

void test("AC5: the same request twice produces byte-identical attribute candidates (LOGICALLY_DETERMINISTIC on one host)", async () => {
  const spec = gridSpec({ label: "ac5", uv1: true, material: PLAIN_MATERIAL });
  const wire = attributesWire(NORMAL_8, uvQuantize(0.3, 0, 1));
  const first = generatedAttribute(mustCandidate(await run(buildPayload({ spec, attributes: wire })))).candidate;
  const second = generatedAttribute(mustCandidate(await run(buildPayload({ spec, attributes: wire })))).candidate;
  assert.deepStrictEqual(first, second);
});

void test("AC6: SOURCE immutability -- the caller's glTF JSON and resource bytes are byte-identical before and after an attribute-quantizing job (the worker only ever derives)", async () => {
  const spec = gridSpec({ label: "ac6", uv1: true, tangent: true, material: NORMAL_MAP_MATERIAL });
  const payload = buildPayload({ spec, attributes: attributesWire(NORMAL_8, uvQuantize(0.3, 0, 1)), tangent: { applyToDocument: true } });
  const jsonBefore = JSON.stringify(payload.gltfJson);
  const resourceHashesBefore = Object.values(payload.resourceMap ?? {}).map(sha256);
  assert.ok(resourceHashesBefore.length > 0, "fixture sanity: an embedded buffer exists");
  mustCandidate(await run(payload));
  assert.equal(JSON.stringify(payload.gltfJson), jsonBefore);
  assert.deepEqual(Object.values(payload.resourceMap ?? {}).map(sha256), resourceHashesBefore);
});

void test("AC7: SHARED accessors -- two primitives referencing the very same NORMAL/TEXCOORD accessors each get candidate values computed from the UNMODIFIED shared source (applying primitive 0's candidate can never contaminate primitive 1)", async () => {
  const spec = gridSpec({ label: "ac7", material: PLAIN_MATERIAL, duplicatePrimitive: true });
  const wire = attributesWire(NORMAL_8, uvQuantize(0.3, 0));
  const first = generatedAttribute(mustCandidate(await run(buildPayload({ spec, primitiveIndex: 0, attributes: wire, applyToDocument: true })))).candidate;
  const second = generatedAttribute(mustCandidate(await run(buildPayload({ spec, primitiveIndex: 1, attributes: wire, applyToDocument: true })))).candidate;
  assert.deepEqual(Array.from(first.normal?.values ?? []), Array.from(second.normal?.values ?? []));
  assert.deepEqual(Array.from(first.texcoordSets[0]?.values ?? []), Array.from(second.texcoordSets[0]?.values ?? []));
  const expected = quantizeNormals({ normals: new Float32Array(tiltedNormals()), policy: NORMAL_8, resourceBudget: ATTRIBUTE_BUDGET });
  assert.equal(expected.kind, "SUCCESS");
  if (expected.kind === "SUCCESS") {
    assert.deepEqual(Array.from(second.normal?.values ?? []), Array.from(expected.result.normals), "primitive 1's values come from the un-quantized shared source");
  }
});

void test("AC8: LEGACY payloads (no `attributes`) never carry a geometryAttributeOutcome key at all and keep the legacy 4-phase progress numbering", async () => {
  const spec = gridSpec({ label: "ac8", material: PLAIN_MATERIAL });
  const progress: ProcessingJobProgressEvent[] = [];
  const outcome = mustCandidate(await run(buildPayload({ spec }), { ...DEFAULT_EXTRAS, progress }));
  assert.equal("geometryAttributeOutcome" in outcome, false);
  assert.equal(outcome.geometryPrecisionOutcome?.kind, "GENERATED");
  assert.deepEqual(
    progress.map((event) => [event.phase, event.completed, event.total]),
    [
      ["PARSING", 1, 5],
      ["PREPARING", 2, 5],
      ["SIMPLIFYING", 3, 5],
      ["QUANTIZING_GEOMETRY", 4, 5],
      ["CANDIDATE_READY", 5, 5],
    ],
  );
});

void test("AC9: attribute quantization shares the QUANTIZING_GEOMETRY phase -- requesting it adds NO progress phase and does not shift any numbering", async () => {
  const spec = gridSpec({ label: "ac9", material: PLAIN_MATERIAL });
  const progress: ProcessingJobProgressEvent[] = [];
  mustCandidate(await run(buildPayload({ spec, attributes: attributesWire(NORMAL_8, uvQuantize(0.3, 0)) }), { ...DEFAULT_EXTRAS, progress }));
  assert.deepEqual(progress.map((event) => event.phase), ["PARSING", "PREPARING", "SIMPLIFYING", "QUANTIZING_GEOMETRY", "CANDIDATE_READY"]);
});

// ---------------------------------------------------------------------------
// AD: fail-closed outcomes -- explicit, never CANDIDATE_READY
// ---------------------------------------------------------------------------

async function expectAttributeFailure(spec: MeshSpec, wire: GeometryAttributeRequestWire, kind: string): Promise<Record<string, unknown>> {
  const { outcome, reachedReady, phases } = await runProgress(buildPayload({ spec, attributes: wire }));
  assert.equal(outcome.geometryPrecisionOutcome?.kind, "GENERATED", "the position half is a completed, honest Stage-40 attempt");
  const attribute = outcome.geometryAttributeOutcome;
  assert.equal(attribute?.kind, kind, `expected ${kind}, got ${JSON.stringify(attribute)?.slice(0, 500)}`);
  assert.equal(reachedReady, false, `a ${kind} attribute outcome must never reach CANDIDATE_READY (phases: ${phases.join(",")})`);
  assert.ok(attribute !== undefined);
  return { ...attribute };
}

void test("AD1: normalized-integer NORMAL storage is ATTRIBUTE_STORAGE_NOT_FLOAT32 -- never rewritten, never CANDIDATE_READY", async () => {
  const spec = gridSpec({
    label: "ad1",
    normals: "none",
    material: PLAIN_MATERIAL,
    extraAttributes: [{ semantic: "NORMAL", type: "VEC3", componentType: 5122, normalized: true, bytes: i16Bytes(Array.from({ length: VERTEX_COUNT }, () => [0, 0, 32767]).flat()), count: VERTEX_COUNT }],
  });
  const failure = await expectAttributeFailure(spec, attributesWire(NORMAL_8, UV_NONE), "ATTRIBUTE_STORAGE_NOT_FLOAT32");
  assert.equal(failure.semantic, "NORMAL");
});

void test("AD2: a requested NORMAL the primitive does not carry is ATTRIBUTE_UNAVAILABLE", async () => {
  const failure = await expectAttributeFailure(gridSpec({ label: "ad2", normals: "none", material: PLAIN_MATERIAL }), attributesWire(NORMAL_8, UV_NONE), "ATTRIBUTE_UNAVAILABLE");
  assert.equal(failure.semantic, "NORMAL");
});

void test("AD3: a selected TEXCOORD set the primitive does not carry is ATTRIBUTE_UNAVAILABLE (TEXCOORD_1 absent) -- selection is explicit, never guessed", async () => {
  const failure = await expectAttributeFailure(gridSpec({ label: "ad3", material: PLAIN_MATERIAL }), attributesWire(NORMAL_NONE, uvQuantize(0.3, 0, 1)), "ATTRIBUTE_UNAVAILABLE");
  assert.equal(failure.semantic, "TEXCOORD_1");
});

void test("AD4: a zero-length NORMAL fails the whole request closed as INVALID_VALUES with zeroNormalCount", async () => {
  const normals = tiltedNormals();
  normals[12] = 0;
  normals[13] = 0;
  normals[14] = 0;
  const failure = await expectAttributeFailure(gridSpec({ label: "ad4", normals, material: PLAIN_MATERIAL }), attributesWire(NORMAL_8, UV_NONE), "INVALID_VALUES");
  assert.equal(failure.zeroNormalCount, 1);
});

void test("AD5: a non-finite NORMAL component fails closed as INVALID_VALUES with nonFiniteVertexCount", async () => {
  const normals = tiltedNormals();
  normals[3] = Number.NaN;
  const failure = await expectAttributeFailure(gridSpec({ label: "ad5", normals, material: PLAIN_MATERIAL }), attributesWire(NORMAL_8, UV_NONE), "INVALID_VALUES");
  assert.equal(failure.nonFiniteVertexCount, 1);
});

void test("AD6: an attribute resource budget the request exceeds is RESOURCE_LIMIT (checked before any output allocation)", async () => {
  const tiny: GeometryAttributeResourceBudget = { ...ATTRIBUTE_BUDGET, maxVertexCount: 1 };
  await expectAttributeFailure(gridSpec({ label: "ad6", material: PLAIN_MATERIAL }), attributesWire(NORMAL_8, UV_NONE, tiny), "RESOURCE_LIMIT");
});

void test("AD7: when the same-candidate POSITION half is not GENERATED, NO attribute outcome is fabricated and CANDIDATE_READY is never reached", async () => {
  const spec = gridSpec({ label: "ad7", material: PLAIN_MATERIAL });
  const { outcome, reachedReady } = await runProgress(
    buildPayload({ spec, positionPolicy: { kind: "QUANTIZE", step: 0.01 }, quantizationMaxVertexCount: 1, attributes: attributesWire(NORMAL_8, UV_NONE) }),
  );
  assert.notEqual(outcome.geometryPrecisionOutcome?.kind, "GENERATED", `fixture sanity: the position half must not be GENERATED, got ${JSON.stringify(outcome.geometryPrecisionOutcome)?.slice(0, 300)}`);
  assert.equal(outcome.geometryAttributeOutcome, undefined);
  assert.equal(reachedReady, false);
});

/** The eligibility evidence the REAL production path (`aggregateEligibility`) derives for a skinned / morphed primitive. */
function blockedEligibility(payload: GeometryCandidateWorkerPayload, code: "GEOMETRY_SKINNED_TOPOLOGY_TRANSLATION_UNSUPPORTED" | "GEOMETRY_MORPH_TARGET_TOPOLOGY_TRANSLATION_REQUIRES_PROOF"): GeometryCandidateWorkerPayload {
  return { ...payload, translationEligibility: { identity: payload.identity, eligibility: { status: "BLOCKED", reasons: [{ code, message: "rsp6gb2 boundary fixture" }] } } };
}

void test("AD8: SKINNED primitive, production-shaped BLOCKED eligibility -- the topology stage refuses it (NOT_READY_FOR_SIMPLIFICATION), so Stage 40 and attribute quantization are never reached: every attribute is preserved and there is no attribute outcome", async () => {
  const spec = gridSpec({ label: "ad8", skin: true, material: PLAIN_MATERIAL });
  const payload = blockedEligibility(buildPayload({ spec, attributes: attributesWire(NORMAL_8, uvQuantize(0.3, 0)) }), "GEOMETRY_SKINNED_TOPOLOGY_TRANSLATION_UNSUPPORTED");
  const { outcome, reachedReady } = await runProgress(payload);
  assert.equal(outcome.candidateOutcome.kind, "NOT_READY_FOR_SIMPLIFICATION");
  assert.equal(outcome.geometryPrecisionOutcome, undefined);
  assert.equal(outcome.geometryAttributeOutcome, undefined);
  assert.equal(reachedReady, false);
});

void test("AD9: MORPHED primitive, production-shaped BLOCKED eligibility -- same end-to-end boundary", async () => {
  const spec = gridSpec({ label: "ad9", morph: true, material: PLAIN_MATERIAL });
  const payload = blockedEligibility(buildPayload({ spec, attributes: attributesWire(NORMAL_8, uvQuantize(0.3, 0)) }), "GEOMETRY_MORPH_TARGET_TOPOLOGY_TRANSLATION_REQUIRES_PROOF");
  const { outcome, reachedReady } = await runProgress(payload);
  assert.equal(outcome.candidateOutcome.kind, "NOT_READY_FOR_SIMPLIFICATION");
  assert.equal(outcome.geometryPrecisionOutcome, undefined);
  assert.equal(outcome.geometryAttributeOutcome, undefined);
  assert.equal(reachedReady, false);
});

void test("AD10: DEFENSE IN DEPTH -- even if a caller wrongly supplied ELIGIBLE evidence for a skinned primitive, the attribute stage itself refuses it (ATTRIBUTE_DOMAIN_NOT_ADMITTED / SKIN_JOINTS_WEIGHTS) and CANDIDATE_READY is never reached", async () => {
  const spec = gridSpec({ label: "ad10", skin: true, material: PLAIN_MATERIAL });
  const failure = await expectAttributeFailure(spec, attributesWire(NORMAL_8, uvQuantize(0.3, 0)), "ATTRIBUTE_DOMAIN_NOT_ADMITTED");
  assert.equal(failure.category, "SKIN_JOINTS_WEIGHTS");
});

void test("AD11: DEFENSE IN DEPTH -- a morphed primitive wrongly declared ELIGIBLE is refused by the attribute stage (ATTRIBUTE_DOMAIN_NOT_ADMITTED / MORPH_TARGET)", async () => {
  const spec = gridSpec({ label: "ad11", morph: true, material: PLAIN_MATERIAL });
  const failure = await expectAttributeFailure(spec, attributesWire(NORMAL_8, uvQuantize(0.3, 0)), "ATTRIBUTE_DOMAIN_NOT_ADMITTED");
  assert.equal(failure.category, "MORPH_TARGET");
});

// ---------------------------------------------------------------------------
// TG: tangent necessity after attribute quantization
// ---------------------------------------------------------------------------

const TG_TANGENT = { applyToDocument: true } as const;

async function tangentKind(spec: MeshSpec, wire: GeometryAttributeRequestWire | undefined): Promise<{ readonly kind: string | undefined; readonly outcome: CandidateOutcome; readonly reachedReady: boolean }> {
  const { outcome, reachedReady } = await runProgress(buildPayload({ spec, attributes: wire, tangent: TG_TANGENT }));
  return { kind: outcome.tangentRepairOutcome?.kind, outcome, reachedReady };
}

void test("TG1: a normal-mapped primitive with a valid existing TANGENT -- CONTROL without attributes keeps it PRESERVED; attribute quantization that CHANGES normals invalidates it and it is REGENERATED (CANDIDATE_READY reached)", async () => {
  const spec = gridSpec({ label: "tg1", tangent: true, material: NORMAL_MAP_MATERIAL });
  assert.equal((await tangentKind(spec, undefined)).kind, "PRESERVED", "control: nothing changed, the existing tangent stays trusted");
  const changed = await tangentKind(spec, attributesWire(NORMAL_8, UV_NONE));
  assert.equal(changed.kind, "REGENERATED");
  assert.equal(changed.outcome.geometryAttributeOutcome?.kind, "GENERATED");
  assert.equal(changed.reachedReady, true);
  const normalMetrics = generatedAttribute(changed.outcome).candidate.normal?.metrics;
  assert.ok((normalMetrics?.changedVertexCount ?? 0) > 0, "the regeneration is driven by the REAL changed-normal count");
});

void test("TG1b: the same invalidation with NO tangentRegeneration execution config fails closed to CAPABILITY_UNAVAILABLE -- never PRESERVED, never CANDIDATE_READY", async () => {
  const spec = gridSpec({ label: "tg1b", tangent: true, material: NORMAL_MAP_MATERIAL });
  const { outcome, reachedReady } = await runProgress(buildPayload({ spec, attributes: attributesWire(NORMAL_8, UV_NONE) }));
  assert.equal(outcome.tangentRepairOutcome?.kind, "CAPABILITY_UNAVAILABLE");
  assert.equal(reachedReady, false);
});

void test("TG2: REQUESTING NORMAL quantization is not the trigger -- when every normal is already on the grid (changedVertexCount 0) the existing tangent stays PRESERVED", async () => {
  const spec = gridSpec({ label: "tg2", normals: upNormals(), tangent: true, material: NORMAL_MAP_MATERIAL });
  const result = await tangentKind(spec, attributesWire(NORMAL_8, UV_NONE));
  assert.equal(generatedAttribute(result.outcome).candidate.normal?.metrics.changedVertexCount, 0, "fixture sanity: nothing changed");
  assert.equal(result.kind, "PRESERVED");
});

void test("TG3: quantizing the EFFECTIVE normal-texture UV set (TEXCOORD_0) with a changing step forces regeneration; a step the UVs already sit on (0 changed coordinates) does not", async () => {
  const spec = gridSpec({ label: "tg3", tangent: true, material: NORMAL_MAP_MATERIAL });
  const changing = await tangentKind(spec, attributesWire(NORMAL_NONE, uvQuantize(0.3, 0)));
  assert.equal(changing.kind, "REGENERATED");
  assert.ok((generatedAttribute(changing.outcome).candidate.texcoordSets[0]?.metrics.changedCoordinateCount ?? 0) > 0);
  const onGrid = await tangentKind(spec, attributesWire(NORMAL_NONE, uvQuantize(0.25, 0)));
  assert.equal(generatedAttribute(onGrid.outcome).candidate.texcoordSets[0]?.metrics.changedCoordinateCount, 0, "fixture sanity: UVs already sit on the 0.25 grid");
  assert.equal(onGrid.kind, "PRESERVED");
});

void test("TG4: an UNRELATED TEXCOORD_1 (not the normal texture's set) that quantization changes does NOT force regeneration -- the existing tangent stays PRESERVED", async () => {
  const spec = gridSpec({ label: "tg4", uv1: true, tangent: true, material: NORMAL_MAP_MATERIAL });
  const result = await tangentKind(spec, attributesWire(NORMAL_NONE, uvQuantize(0.3, 1)));
  assert.ok((generatedAttribute(result.outcome).candidate.texcoordSets[0]?.metrics.changedCoordinateCount ?? 0) > 0, "fixture sanity: TEXCOORD_1 really changed");
  assert.equal(result.kind, "PRESERVED");
});

void test("TG4b: the SAME data with the normal texture bound to TEXCOORD_1 flips the answer -- TEXCOORD_1 is now the effective set (REGENERATED) and TEXCOORD_0 is the unrelated one (PRESERVED)", async () => {
  const spec = gridSpec({ label: "tg4b", uv1: true, tangent: true, material: NORMAL_MAP_UV1_MATERIAL });
  assert.equal((await tangentKind(spec, attributesWire(NORMAL_NONE, uvQuantize(0.3, 1)))).kind, "REGENERATED");
  assert.equal((await tangentKind(spec, attributesWire(NORMAL_NONE, uvQuantize(0.3, 0)))).kind, "PRESERVED");
});

void test("TG5: no tangent-space detail (a material without a normal texture) -- changed normals never require tangents: NOT_REQUIRED, even with an existing TANGENT accessor", async () => {
  const spec = gridSpec({ label: "tg5", tangent: true, material: PLAIN_MATERIAL });
  const result = await tangentKind(spec, attributesWire(NORMAL_8, uvQuantize(0.3, 0)));
  assert.equal(result.kind, "NOT_REQUIRED");
  assert.equal(result.reachedReady, true);
});

void test("TG6: a normal-mapped primitive with NO existing TANGENT and changed normals is deterministically REGENERATED -- finite VEC4 tangents with w = +/-1 over the whole vertex domain", async () => {
  const spec = gridSpec({ label: "tg6", material: NORMAL_MAP_MATERIAL });
  const result = await tangentKind(spec, attributesWire(NORMAL_8, UV_NONE));
  assert.equal(result.kind, "REGENERATED");
  const tangentOutcome = result.outcome.tangentRepairOutcome;
  if (tangentOutcome?.kind !== "REGENERATED") {
    throw new Error("unreachable");
  }
  assert.equal(tangentOutcome.candidate.tangents.length, VERTEX_COUNT * 4);
  assert.equal(tangentOutcome.candidate.vertexCount, VERTEX_COUNT);
  for (let v = 0; v < VERTEX_COUNT; v += 1) {
    for (let c = 0; c < 4; c += 1) {
      assert.ok(Number.isFinite(tangentOutcome.candidate.tangents[4 * v + c] ?? Number.NaN));
    }
    assert.equal(Math.abs(tangentOutcome.candidate.tangents[4 * v + 3] ?? 0), 1);
  }
  assert.equal(tangentOutcome.candidate.logicalOutputIdentity, PRECISION_LOGICAL_IDENTITY, "the tangent candidate reuses the single final Stage-40 identity");
  const again = await tangentKind(spec, attributesWire(NORMAL_8, UV_NONE));
  assert.deepStrictEqual(again.outcome.tangentRepairOutcome, tangentOutcome, "deterministic");
});

void test("TG7: FINAL tangent inputs come from the FINAL Stage-40 candidate -- tangents are identical whether or not the quantized attributes were applied to the live Document, and differ from tangents generated from the un-quantized source", async () => {
  const spec = gridSpec({ label: "tg7", material: NORMAL_MAP_MATERIAL });
  const wire = attributesWire(NORMAL_8, uvQuantize(0.3, 0));
  const notApplied = mustCandidate(await run(buildPayload({ spec, attributes: wire, applyToDocument: false, tangent: { applyToDocument: false } })));
  const applied = mustCandidate(await run(buildPayload({ spec, attributes: wire, applyToDocument: true, tangent: { applyToDocument: true } })));
  const sourceBased = mustCandidate(await run(buildPayload({ spec, attributes: attributesWire(NORMAL_NONE, UV_NONE), applyToDocument: false, tangent: { applyToDocument: false } })));
  for (const outcome of [notApplied, applied, sourceBased]) {
    assert.equal(outcome.tangentRepairOutcome?.kind, "REGENERATED");
  }
  const tangentsOf = (outcome: CandidateOutcome): number[] => (outcome.tangentRepairOutcome?.kind === "REGENERATED" ? Array.from(outcome.tangentRepairOutcome.candidate.tangents) : []);
  assert.deepEqual(tangentsOf(notApplied), tangentsOf(applied), "applyToDocument must not change which values feed tangent generation");
  assert.notDeepEqual(tangentsOf(notApplied), tangentsOf(sourceBased), "the tangents must reflect the QUANTIZED normal/UV, not the source values");
});

void test("TG8: a NON-representable normal-texture UV transform fails closed -- untouched attributes keep the existing tangent PRESERVED, but ANY changed selected UV set (even TEXCOORD_1) is INPUT_UNAVAILABLE and never CANDIDATE_READY", async () => {
  const material = { name: "Transformed", normalTexture: { index: 0, extensions: { KHR_texture_transform: { offset: [0.25, 0] } } } };
  const spec = gridSpec({ label: "tg8", uv1: true, tangent: true, material, extensionsUsed: ["KHR_texture_transform"] });
  assert.equal((await tangentKind(spec, attributesWire(NORMAL_NONE, uvQuantize(0.25, 0)))).kind, "PRESERVED", "nothing changed: the existing tangent is still trusted");
  for (const set of [0, 1]) {
    const result = await tangentKind(spec, attributesWire(NORMAL_NONE, uvQuantize(0.3, set)));
    assert.equal(result.kind, "INPUT_UNAVAILABLE", `set ${String(set)}`);
    assert.equal(result.reachedReady, false);
  }
});

void test("TG9: the 6F VERTEX_DOMAIN_SPLIT_REQUIRED outcome is PRESERVED with attribute quantization in play -- a UV-seam bowtie still surfaces the explicit split requirement, never a partial bind, never CANDIDATE_READY", async () => {
  const bowtie: MeshSpec = {
    label: "tg9",
    positions: [0, 0, 0, 1, 0, 0, 1, 1, 0, -1, 0, 0, -1, 1, 0],
    indices: [0, 1, 2, 0, 4, 3],
    attributes: [f32Attr("NORMAL", "VEC3", [0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1], 3), f32Attr("TEXCOORD_0", "VEC2", [0, 0, 1, 0, 1, 1, 1, 0, 1, 1], 2)],
    material: NORMAL_MAP_MATERIAL,
    simplification: { targetTriangleCount: 1, targetError: 0 },
  };
  const control = await tangentKind(bowtie, undefined);
  assert.equal(control.kind, "VERTEX_DOMAIN_SPLIT_REQUIRED", "control: the pre-B2 behavior");
  const withAttributes = await tangentKind(bowtie, attributesWire(NORMAL_8, uvQuantize(0.3, 0)));
  assert.equal(withAttributes.kind, "VERTEX_DOMAIN_SPLIT_REQUIRED");
  assert.equal(withAttributes.outcome.geometryAttributeOutcome?.kind, "GENERATED");
  assert.equal(withAttributes.reachedReady, false);
});

// ---------------------------------------------------------------------------
// IG: host-side identity / capability binding through a real dispatch
// ---------------------------------------------------------------------------

async function ig(extras: RunExtras, label: string, payloadOverrides: Partial<PayloadOptions> = {}): Promise<GeometryCandidateJobOutcome> {
  const spec = gridSpec({ label, material: PLAIN_MATERIAL });
  return run(buildPayload({ spec, attributes: attributesWire(NORMAL_8, UV_NONE), ...payloadOverrides }), extras);
}

void test("IG1: a GENERATED attribute outcome with NO toolchain manifest supplied is never silently accepted -- IDENTITY_MISMATCH", async () => {
  const outcome = await ig({}, "ig1");
  assert.equal(outcome.state, "IDENTITY_MISMATCH");
  if (outcome.state === "IDENTITY_MISMATCH") {
    assert.match(outcome.reason, /no CapabilityManifest was supplied/);
  }
});

void test("IG2: a manifest that does not ADMIT GEOMETRY_ATTRIBUTE_QUANTIZATION is rejected (the caller's own ToolchainIdentity was unaware of the executed capability)", async () => {
  const manifest = buildManifest(createCapabilityManifest([TANGENT_CAPABILITY]));
  const outcome = await ig({ toolchainManifest: manifest, toolchainIdentity: computeToolchainIdentity(manifest) }, "ig2");
  assert.equal(outcome.state, "IDENTITY_MISMATCH");
  if (outcome.state === "IDENTITY_MISMATCH") {
    assert.match(outcome.reason, /does not admit "GEOMETRY_ATTRIBUTE_QUANTIZATION"/);
  }
});

void test("IG3: a manifest admitting the capability at the WRONG implementation version is rejected", async () => {
  const manifest = buildManifest(createCapabilityManifest([{ ...ATTRIBUTE_CAPABILITY, implementationVersion: "rsp6g-b2-attribute-quantizer-v0" }]));
  const outcome = await ig({ toolchainManifest: manifest, toolchainIdentity: computeToolchainIdentity(manifest) }, "ig3");
  assert.equal(outcome.state, "IDENTITY_MISMATCH");
  if (outcome.state === "IDENTITY_MISMATCH") {
    assert.match(outcome.reason, /DIFFERENT version\/determinism/);
  }
});

void test("IG4: a manifest without its toolchainIdentity, and a toolchainIdentity that is not the manifest's own, are both rejected (ID-BIND)", async () => {
  const missing = await ig({ toolchainManifest: FULL_MANIFEST }, "ig4a");
  assert.equal(missing.state, "IDENTITY_MISMATCH");
  if (missing.state === "IDENTITY_MISMATCH") {
    assert.match(missing.reason, /no toolchainIdentity was supplied/);
  }
  const other = buildManifest(createCapabilityManifest([ATTRIBUTE_CAPABILITY]));
  const wrong = await ig({ toolchainManifest: FULL_MANIFEST, toolchainIdentity: computeToolchainIdentity(other) }, "ig4b");
  assert.equal(wrong.state, "IDENTITY_MISMATCH");
  if (wrong.state === "IDENTITY_MISMATCH") {
    assert.match(wrong.reason, /computeToolchainIdentity\(toolchainManifest\)/);
  }
});

void test("IG5: full LogicalOutputIdentity binding -- when recipeHash/contentSelection are supplied, the Stage-40 identity must EQUAL the re-derived computeLogicalOutputIdentity; the correct one is accepted, a foreign one rejected", async () => {
  const label = "ig5";
  const sourceGraphHash = `sha256:rsp6gb2-${label}`;
  const recipeHash = createRecipeHash("recipe-hash:rsp6gb2-ig5");
  const contentSelectionIdentityValue = "content-selection:rsp6gb2-ig5";
  const bound = computeLogicalOutputIdentity({
    sourceGraphHash: createSourceGraphHash(sourceGraphHash),
    contentSelectionIdentity: createContentSelectionIdentity(contentSelectionIdentityValue),
    recipeHash,
    toolchainIdentity: FULL_TOOLCHAIN_IDENTITY,
  });
  const extras: RunExtras = { toolchainManifest: FULL_MANIFEST, toolchainIdentity: FULL_TOOLCHAIN_IDENTITY, recipeHash };
  const accepted = mustCandidate(await ig(extras, label, { contentSelectionIdentityValue, geometryPrecisionLogicalOutputIdentity: bound }));
  assert.equal(generatedAttribute(accepted).candidate.logicalOutputIdentity, bound);
  const rejected = await ig(extras, label, { contentSelectionIdentityValue, geometryPrecisionLogicalOutputIdentity: PRECISION_LOGICAL_IDENTITY });
  assert.equal(rejected.state, "IDENTITY_MISMATCH");
  if (rejected.state === "IDENTITY_MISMATCH") {
    assert.match(rejected.reason, /re-deriving computeLogicalOutputIdentity/);
  }
});

void test("IG6: a NON-GENERATED attribute outcome needs no capability evidence -- an honest fail-closed result is returned as-is even with no manifest supplied", async () => {
  const spec = gridSpec({ label: "ig6", normals: "none", material: PLAIN_MATERIAL });
  const outcome = mustCandidate(await run(buildPayload({ spec, attributes: attributesWire(NORMAL_8, UV_NONE) }), {}));
  assert.equal(outcome.geometryAttributeOutcome?.kind, "ATTRIBUTE_UNAVAILABLE");
});

// ---------------------------------------------------------------------------
// OR: RSP-6G-B CORR1 Blocker 2 -- ORDER TRUTH end to end. The RESOLVED
// RECIPE order, the resolved AssetTranslationPlan order and the order the
// REAL worker actually executes (its honest progress phases and the evidence
// it returns) are ONE order:
//
//   cleanup -> simplify -> positions -> attributes -> ONE final tangent
//   repair -> Stage-100 validation           (comparing only operations present)
//
// The Stage-100 validation step is planner-visible only: this worker run
// requests no RSP-6E preservation validation, so its VALIDATING_PRESERVATION
// phase is (honestly) absent and the comparison drops it -- the plan still
// places it strictly last.
// ---------------------------------------------------------------------------

const OR_CLEANUP_BUDGET = { maxResourceCount: 10_000, maxHashedBytes: 1_000_000_000 } as const;
const OR_TEST_VALIDATION_OPERATION_TYPE = "Rsp6gbTestCandidateValidation";
const OR_TEST_VALIDATION_CAPABILITY = "RSP6GB_TEST_CANDIDATE_VALIDATION";

const orDefinitions = createOperationDefinitionRegistry([
  createAssetSafeCleanupOperationDefinition(),
  createSimplifyMeshOperationDefinition(),
  createQuantizeGeometryPositionsOperationDefinition(),
  createQuantizeGeometryAttributesOperationDefinition(),
  createRegenerateTangentsOperationDefinition(),
  createProcessingOperationDefinition({
    operationType: OR_TEST_VALIDATION_OPERATION_TYPE,
    stage: "CANDIDATE_VALIDATION",
    semanticClass: "BAKED_ASSET_OPERATION",
    preconditions: [],
    onUnsatisfiedPrecondition: "BLOCK",
    invalidates: [],
    preserves: [],
    lossDimensions: [],
    determinismClass: "LOGICALLY_DETERMINISTIC",
    implementationCapability: OR_TEST_VALIDATION_CAPABILITY,
  }),
]);

const OR_CAPABILITIES: CapabilityManifest = createCapabilityManifest([
  { capability: ASSET_SAFE_CLEANUP_OPERATION_CAPABILITY, implementationVersion: "or-cleanup-v1", determinismClass: "LOGICALLY_DETERMINISTIC" },
  { capability: SIMPLIFY_MESH_CAPABILITY, implementationVersion: "or-simplify-v1", determinismClass: "LOGICALLY_DETERMINISTIC" },
  { capability: QUANTIZE_GEOMETRY_POSITIONS_CAPABILITY, implementationVersion: "or-positions-v1", determinismClass: "LOGICALLY_DETERMINISTIC" },
  { capability: QUANTIZE_GEOMETRY_ATTRIBUTES_CAPABILITY, implementationVersion: RSP6GB_ATTRIBUTE_QUANTIZER_IMPLEMENTATION_VERSION, determinismClass: "LOGICALLY_DETERMINISTIC" },
  { capability: REGENERATE_TANGENTS_CAPABILITY, implementationVersion: "or-tangents-v1", determinismClass: "LOGICALLY_DETERMINISTIC" },
  { capability: OR_TEST_VALIDATION_CAPABILITY, implementationVersion: "or-validation-v1", determinismClass: "LOGICALLY_DETERMINISTIC" },
]);

const OR_TANGENT_REPAIRS = createTechnicalRepairRegistry([{ invalidatesTag: "tangents", repairOperationType: REGENERATE_TANGENTS_OPERATION_TYPE }]);

function orResolvedRecipe(operationTypes: readonly string[]) {
  const orSourceGraphId = createSourceGraphId("graph-rsp6gb-corr1-order-fixture");
  const orSourceAssetId = createSourceAssetId("asset-rsp6gb-corr1-order-fixture-glb");
  const orRootResourceId = createSourceResourceId("res-root-rsp6gb-corr1-order-fixture");
  const graph = createSourceResourceGraph({
    sourceGraphId: orSourceGraphId,
    rootResourceId: orRootResourceId,
    resources: [
      createResolvedResourceEntry({ sourceResourceId: orRootResourceId, referencePath: "fixture.glb", state: "RESOLVED", sourceAssetId: orSourceAssetId, contentHash: "sha256:rsp6gb-corr1-order-fixture" }),
    ],
  });
  const recipe = createRecipe({
    recipeId: createRecipeId("recipe-rsp6gb-corr1-order-fixture"),
    schemaVersion: createSchemaVersion(1, 0, 0),
    name: "RSP-6G-B CORR1 order fixture",
    sourceId: orSourceAssetId,
    sourceGraphId: orSourceGraphId,
    profileComposition: createProfileComposition({ aestheticProfileRef: createProfileId("rsp.aesthetic.brutalist-psx-raw"), genrePolicyRefs: [] }),
    operations: operationTypes.map((operationType, index) => createRecipeOperation({ operationId: createRecipeOperationId(`op-rsp6gb-corr1-order-${String(index)}`), operationType, enabled: true, parameters: {} })),
  });
  return resolveRecipe({
    recipe,
    sourceGraph: graph,
    contentSelector: { kind: "WHOLE_SOURCE" },
    operationClassificationRegistry: createOperationClassificationRegistry(
      [ASSET_SAFE_CLEANUP_OPERATION_TYPE, SIMPLIFY_MESH_OPERATION_TYPE, QUANTIZE_GEOMETRY_POSITIONS_OPERATION_TYPE, QUANTIZE_GEOMETRY_ATTRIBUTES_OPERATION_TYPE, OR_TEST_VALIDATION_OPERATION_TYPE].map(
        (operationType) => [operationType, "BAKED_ASSET_OPERATION"] as const,
      ),
    ),
  });
}

function orPlanStepTypes(steps: readonly PlannedStep[]): string[] {
  return steps.map((step) => (step.kind === "AUTHORED" ? step.operationType : step.repairOperationType));
}

/** The honest progress phase the REAL worker reports for one planned operation (Stage 40's position and attribute halves share ONE phase). */
const OR_WORKER_PHASE_OF_OPERATION: Readonly<Record<string, string>> = {
  [ASSET_SAFE_CLEANUP_OPERATION_TYPE]: "CLEANING_ASSETS",
  [SIMPLIFY_MESH_OPERATION_TYPE]: "SIMPLIFYING",
  [QUANTIZE_GEOMETRY_POSITIONS_OPERATION_TYPE]: "QUANTIZING_GEOMETRY",
  [QUANTIZE_GEOMETRY_ATTRIBUTES_OPERATION_TYPE]: "QUANTIZING_GEOMETRY",
  [REGENERATE_TANGENTS_OPERATION_TYPE]: "REPAIRING_TANGENTS",
  [OR_TEST_VALIDATION_OPERATION_TYPE]: "VALIDATING_PRESERVATION",
};

function collapseConsecutive(values: readonly string[]): string[] {
  return values.filter((value, index) => index === 0 || values[index - 1] !== value);
}

void test("OR1: the resolved recipe order == the AssetTranslationPlan order == the order the REAL worker executes (cleanup -> simplify -> positions -> attributes -> ONE final tangent repair; Stage-100 validation last in the plan, absent from this worker run)", async () => {
  // 1) resolved recipe: authored cleanup-first (the only order the trusted boundary accepts).
  const authored = [ASSET_SAFE_CLEANUP_OPERATION_TYPE, SIMPLIFY_MESH_OPERATION_TYPE, QUANTIZE_GEOMETRY_POSITIONS_OPERATION_TYPE, QUANTIZE_GEOMETRY_ATTRIBUTES_OPERATION_TYPE, OR_TEST_VALIDATION_OPERATION_TYPE];
  const resolvedRecipe = orResolvedRecipe(authored);
  const resolvedOrder = resolvedRecipe.operations.map((operation) => operation.operationType);
  assert.deepEqual(resolvedOrder, authored, "the resolved recipe keeps the authored order");

  // 2) the resolved AssetTranslationPlan.
  const planResult = resolveAssetTranslationPlan({
    resolvedRecipe,
    toolchainIdentity: computeToolchainIdentity({
      prepEngineVersion: "prep-engine-rsp6gb-corr1-order-fixture",
      processingPlannerImplementationVersion: ASSET_TRANSLATION_PLAN_IMPLEMENTATION_VERSION,
      semanticNormalizationVersion: ASSET_SEMANTICS_NORMALIZATION_VERSION,
      capabilities: OR_CAPABILITIES,
      technicalRepairs: OR_TANGENT_REPAIRS,
    }),
    operationDefinitions: orDefinitions,
    capabilities: OR_CAPABILITIES,
    planningFacts: createPlanningFacts([GEOMETRY_CANDIDATE_READY_FOR_SIMPLIFICATION_FACT]),
    technicalRepairs: OR_TANGENT_REPAIRS,
  });
  assert.equal(planResult.blocked.length, 0, JSON.stringify(planResult.blocked));
  const planOrder = orPlanStepTypes(planResult.steps);
  assert.deepEqual(planOrder, [
    ASSET_SAFE_CLEANUP_OPERATION_TYPE,
    SIMPLIFY_MESH_OPERATION_TYPE,
    QUANTIZE_GEOMETRY_POSITIONS_OPERATION_TYPE,
    QUANTIZE_GEOMETRY_ATTRIBUTES_OPERATION_TYPE,
    REGENERATE_TANGENTS_OPERATION_TYPE,
    OR_TEST_VALIDATION_OPERATION_TYPE,
  ]);
  assert.deepEqual(
    planOrder.filter((operationType) => operationType !== REGENERATE_TANGENTS_OPERATION_TYPE),
    resolvedOrder,
    "the plan's AUTHORED steps are exactly the resolved recipe's operations in the same order (only the planner-inserted repair is added)",
  );
  const repairSteps = planResult.steps.filter((step): step is Extract<PlannedStep, { readonly kind: "REPAIR" }> => step.kind === "REPAIR");
  assert.equal(repairSteps.length, 1, "exactly ONE planner-inserted tangent repair -- never one per invalidator");
  assert.equal(repairSteps[0]?.triggeredAfterOperationType, QUANTIZE_GEOMETRY_ATTRIBUTES_OPERATION_TYPE, "attributed to the LAST invalidator");

  // 3) the REAL worker (real node:worker_threads), the same operations in one request.
  const spec = gridSpec({ label: "or1", tangent: true, material: NORMAL_MAP_MATERIAL });
  const payload: GeometryCandidateWorkerPayload = { ...buildPayload({ spec, attributes: attributesWire(NORMAL_8, UV_NONE), tangent: TG_TANGENT }), assetSafeCleanup: { resourceBudget: OR_CLEANUP_BUDGET } };
  const { outcome, reachedReady, phases } = await runProgress(payload);
  assert.equal(reachedReady, true, `the full sequence must reach CANDIDATE_READY (phases: ${phases.join(",")})`);

  // 3a) observed phase order == plan order (operations present only; PARSING/PREPARING/CANDIDATE_READY are bookkeeping, not operations).
  const observedOperationPhases = collapseConsecutive(phases.filter((phase) => !["PARSING", "PREPARING", "CANDIDATE_READY"].includes(phase)));
  const plannedOperationPhases = collapseConsecutive(planOrder.map((operationType) => OR_WORKER_PHASE_OF_OPERATION[operationType] ?? "UNMAPPED"));
  assert.ok(!plannedOperationPhases.includes("UNMAPPED"));
  assert.equal(planOrder[planOrder.length - 1], OR_TEST_VALIDATION_OPERATION_TYPE, "Stage-100 validation is strictly last in the plan");
  assert.ok(!observedOperationPhases.includes("VALIDATING_PRESERVATION"), "fixture sanity: this run requests no preservation validation, so that phase is honestly absent");
  assert.deepEqual(observedOperationPhases, plannedOperationPhases.filter((phase) => phase !== "VALIDATING_PRESERVATION"), "the worker's real execution order equals the plan's order for every operation present");
  assert.deepEqual(observedOperationPhases, ["CLEANING_ASSETS", "SIMPLIFYING", "QUANTIZING_GEOMETRY", "REPAIRING_TANGENTS"]);

  // 3b) the evidence the worker returned is the outcome of exactly those operations, each present.
  assert.ok(outcome.assetSafeCleanupEvidence !== undefined, "cleanup ran (evidence present)");
  assert.equal(outcome.geometryPrecisionOutcome?.kind, "GENERATED", "the position half ran");
  assert.equal(outcome.geometryAttributeOutcome?.kind, "GENERATED", "the attribute half ran, on the same Stage-40 candidate");
  assert.equal(outcome.tangentRepairOutcome?.kind, "REGENERATED", "the ONE final tangent repair ran after the last invalidator");

  // 3c) exactly ONE tangent-repair phase, after Stage 40 and before CANDIDATE_READY.
  const repairIndexes = phases.flatMap((phase, index) => (phase === "REPAIRING_TANGENTS" ? [index] : []));
  assert.equal(repairIndexes.length, 1, "exactly ONE final tangent repair phase");
  assert.ok((repairIndexes[0] ?? -1) > phases.lastIndexOf("QUANTIZING_GEOMETRY"));
  assert.ok((repairIndexes[0] ?? Number.POSITIVE_INFINITY) < phases.indexOf("CANDIDATE_READY"));
});

void test("OR2: position-before-attribute inside the shared Stage-40 phase is OBSERVABLE, not assumed -- when the position half is not GENERATED the attribute half is never attempted (no fabricated outcome), so the worker's order is positions THEN attributes", async () => {
  const spec = gridSpec({ label: "or2", material: PLAIN_MATERIAL });
  const { outcome, reachedReady } = await runProgress(
    buildPayload({ spec, positionPolicy: { kind: "QUANTIZE", step: 0.01 }, quantizationMaxVertexCount: 1, attributes: attributesWire(NORMAL_8, UV_NONE) }),
  );
  assert.notEqual(outcome.geometryPrecisionOutcome?.kind, "GENERATED");
  assert.equal(outcome.geometryAttributeOutcome, undefined, "the attribute half is gated on the position half having run first");
  assert.equal(reachedReady, false);
});
