/**
 * RSP-6G-C test-support module: a REAL three-tier ladder fixture (one
 * UV-sphere primitive, real resolved recipes, the real recipe parsers, the
 * real `startCandidateLadderJob` worker/job trio) shared by the RSP-6G-C
 * intake tests (gate-evidence wiring, DF-1, DI-1). Nothing here is mocked;
 * `runPolicyFixtureLadder` only WRAPS `runner.startJob` to capture the
 * payloads actually dispatched, exactly like `geometry-attribute-ladder.test.ts`.
 *
 * This module is test support only: it is not exported from the package
 * index and carries no production behavior. It deliberately throws plain
 * `Error`s (never imports `node:assert`) so the compiled `dist` output does
 * not depend on the test runner.
 *
 * Every numeric value below is a TEST_ONLY fixture value (a tiny sphere's
 * budgets, a deliberately loose/tight threshold a single test names) -- no
 * production default is defined or implied here.
 */
import {
  createProfileId,
  createRecipeId,
  createRecipeOperationId,
  createSchemaVersion,
  createSourceAssetId,
  createSourceGraphId,
  createSourceResourceId,
} from "@retrostage-prep/contracts";
import {
  createProfileComposition,
  createRecipe,
  createRecipeOperation,
  createResolvedResourceEntry,
  createSourceResourceGraph,
  type JsonValue,
} from "@retrostage-prep/project-domain";
import { createOperationClassificationRegistry, resolveRecipe, type ResolvedRecipe } from "@retrostage-prep/translation-core";
import { ASSET_SEMANTICS_NORMALIZATION_VERSION } from "@retrostage-prep/asset-semantics";
import {
  ASSET_TRANSLATION_PLAN_IMPLEMENTATION_VERSION,
  computeToolchainIdentity,
  createCapabilityManifest,
  createTechnicalRepairRegistry,
  type ToolchainManifest,
} from "@retrostage-prep/processing-ir";
import { createMeshStructuralLocator, createPrimitiveStructuralLocator } from "@retrostage-prep/inspection";
import { ProcessingJobRunner, type ProcessingJobProgressEvent } from "@retrostage-prep/processing-jobs";
import {
  assembleCandidateLadder,
  buildFullCoverageGatePolicy,
  findRequiredGateCoverageKinds,
  GEOMETRY_ATTRIBUTE_QUANTIZATION_CAPABILITY,
  GEOMETRY_POSITION_QUANTIZATION_CAPABILITY,
  GEOMETRY_PRESERVATION_EVALUATION_CAPABILITY,
  RSP6E_PRESERVATION_EVALUATOR_IMPLEMENTATION_VERSION,
  RSP6F_POSITION_QUANTIZATION_IMPLEMENTATION_VERSION,
  RSP6GB_ATTRIBUTE_QUANTIZER_IMPLEMENTATION_VERSION,
  STATIC_GEOMETRY_CANDIDATE_PRESERVATION_SIMPLIFIER_IMPLEMENTATION_VERSION,
  type CandidateLadderAssembly,
  type CandidateLadderTier,
  type FullCoverageConstraintValues,
  type GeometryAnalysisIdentity,
  type GeometryPreservationGateCoverageKind,
} from "@retrostage-prep/geometry";

import { QUANTIZE_GEOMETRY_ATTRIBUTES_OPERATION_TYPE } from "./geometry-attribute-operation-definition.ts";
import { createGeometryCandidateOnlyTrustedWorkerEntrypoints, GEOMETRY_CANDIDATE_WORKER_ENTRYPOINT } from "./geometry-candidate-job.ts";
import { parseCandidateLadderTierIntent } from "./geometry-candidate-ladder-recipe.ts";
import { startCandidateLadderJob, type CandidateLadderBasePayload, type CandidateLadderRunResult } from "./geometry-candidate-ladder-job.ts";
import { SIMPLIFY_MESH_CAPABILITY, SIMPLIFY_MESH_OPERATION_TYPE } from "./geometry-candidate-operation-definition.ts";
import { GEOMETRY_PRECISION_BASIS_RESOLUTION_CAPABILITY, GEOMETRY_PRECISION_BASIS_RESOLUTION_IMPLEMENTATION_VERSION } from "./geometry-precision-adapter.ts";
import { QUANTIZE_GEOMETRY_POSITIONS_OPERATION_TYPE } from "./geometry-precision-operation-definition.ts";
import {
  startGeometryPrecisionOnlyCandidateJob,
  type GeometryPrecisionOnlyBasePayload,
  type GeometryPrecisionOnlyJobOutcome,
} from "./geometry-precision-only-job.ts";
import { parsePrecisionOnlyTierIntent, type PrecisionOnlyTierIntent, type PrecisionOnlyTierParseOutcome } from "./geometry-precision-only-recipe.ts";
import { parseGeometryPrecisionRecipeBinding, type GeometryPrecisionRecipeBinding } from "./geometry-precision-recipe.ts";

export const POLICY_FIXTURE_TIERS: readonly CandidateLadderTier[] = ["Conservative", "Balanced", "Aggressive"];

const GENEROUS_TIMEOUT_MS = 30_000;
const CANDIDATE_BUDGET = { maxInputVertexCount: 10_000, maxInputTriangleCount: 10_000 };
const BASIS_BUDGET = { maxMeshPrimitiveCount: 10, maxAggregatePositionVertexCount: 10_000, maxAggregatePositionScalarCount: 100_000 };
const QUANTIZATION_BUDGET = { maxVertexCount: 10_000, maxScalarCount: 100_000, maxOutputBufferBytes: 10_000_000 };
export const POLICY_FIXTURE_ATTRIBUTE_BUDGET = { maxVertexCount: 10_000, maxIndexCount: 30_000, maxTexcoordSetCount: 8, maxScalarCount: 1_000_000, maxOutputBufferBytes: 8_000_000 };
const PRESERVATION_RESOURCE_BUDGET = {
  maxInputTriangleCount: 10_000,
  maxProtectedEdgeCount: 10_000,
  maxReferenceViewCount: 16,
  maxRasterWidth: 64,
  maxRasterHeight: 64,
  maxTotalRasterPixels: 200_000,
  maxAttributeScalarCount: 1_000,
  maxEdgeRecordsForPreservationAnalysis: 10_000,
  maxReportedMissingEdgeLocations: 100,
  maxReportedThinRegionLocations: 100,
};

const sourceGraphId = createSourceGraphId("graph-rsp6gc-policy-fixture");
const sourceAssetId = createSourceAssetId("asset-rsp6gc-policy-fixture-glb");
const sourceResourceIdRoot = createSourceResourceId("res-root-rsp6gc-policy-fixture");

function f32(values: readonly number[]): Uint8Array {
  const arr = new Float32Array(values);
  return new Uint8Array(arr.buffer, arr.byteOffset, arr.byteLength);
}
function u32(values: readonly number[]): Uint8Array {
  const arr = new Uint32Array(values);
  return new Uint8Array(arr.buffer, arr.byteOffset, arr.byteLength);
}

/** One UV-sphere (radius 2, 8 rings x 16 segments = 256 triangles) with exact unit NORMALs. */
export function buildPolicyFixtureSphere(): { readonly positions: readonly number[]; readonly normals: readonly number[]; readonly indices: readonly number[] } {
  const RINGS = 8;
  const SEGMENTS = 16;
  const RADIUS = 2;
  const positions: number[] = [0, RADIUS, 0];
  for (let r = 1; r <= RINGS; r += 1) {
    const theta = (Math.PI * r) / (RINGS + 1);
    for (let s = 0; s < SEGMENTS; s += 1) {
      const phi = (2 * Math.PI * s) / SEGMENTS;
      positions.push(RADIUS * Math.sin(theta) * Math.cos(phi), RADIUS * Math.cos(theta), RADIUS * Math.sin(theta) * Math.sin(phi));
    }
  }
  const south = 1 + RINGS * SEGMENTS;
  positions.push(0, -RADIUS, 0);
  const normals = positions.map((value) => value / RADIUS);
  const ring = (r: number, s: number): number => 1 + (r - 1) * SEGMENTS + (s % SEGMENTS);
  const indices: number[] = [];
  for (let s = 0; s < SEGMENTS; s += 1) indices.push(0, ring(1, s + 1), ring(1, s));
  for (let r = 1; r < RINGS; r += 1) {
    for (let s = 0; s < SEGMENTS; s += 1) {
      const a = ring(r, s);
      const b = ring(r, s + 1);
      const c = ring(r + 1, s);
      const d = ring(r + 1, s + 1);
      indices.push(a, b, c, b, d, c);
    }
  }
  for (let s = 0; s < SEGMENTS; s += 1) indices.push(south, ring(RINGS, s), ring(RINGS, s + 1));
  return { positions, normals, indices };
}

/** The fixture sphere's prepared triangle count (256), derived from the real builder. */
export const POLICY_FIXTURE_SPHERE_TRIANGLE_COUNT = buildPolicyFixtureSphere().indices.length / 3;

/** Spherical UV for the fixture sphere: u = longitude fraction, v = latitude fraction. Vertices are shared (no split at the wrap), so there are no UV-seam edges. */
function buildPolicyFixtureTexcoords(positions: readonly number[]): number[] {
  const uv: number[] = [];
  for (let i = 0; i < positions.length; i += 3) {
    const x = positions[i] ?? 0;
    const y = positions[i + 1] ?? 0;
    const z = positions[i + 2] ?? 0;
    uv.push(0.5 + Math.atan2(z, x) / (2 * Math.PI), 0.5 - Math.asin(Math.max(-1, Math.min(1, y / 2))) / Math.PI);
  }
  return uv;
}

/**
 * The fixture glTF. `extraDegenerateTriangleCount` appends that many
 * zero-area triangles (a repeated vertex index) to the sphere's index stream:
 * an inspection-level triangle count of `256 + n` whose exact RSP-6B prepared
 * count is still 256 (preparation removes the degenerates) -- the DF-1 case
 * where the inspection estimate and the exact prepared basis differ.
 */
export function buildPolicyFixtureGltf(uv = false, extraDegenerateTriangleCount = 0): { readonly gltfJson: Record<string, unknown>; readonly resourceMap: Record<string, Uint8Array> } {
  const base = buildPolicyFixtureSphere();
  const degenerateIndices: number[] = [];
  for (let i = 0; i < extraDegenerateTriangleCount; i += 1) degenerateIndices.push(1 + i, 1 + i, 2 + i);
  const sphere = { ...base, indices: [...base.indices, ...degenerateIndices] };
  const vertexCount = sphere.positions.length / 3;
  const parts = uv ? [f32(sphere.positions), f32(sphere.normals), u32(sphere.indices), f32(buildPolicyFixtureTexcoords(sphere.positions))] : [f32(sphere.positions), f32(sphere.normals), u32(sphere.indices)];
  const views: { buffer: number; byteOffset: number; byteLength: number }[] = [];
  let offset = 0;
  const total = parts.reduce((sum, part) => sum + part.byteLength + ((4 - (part.byteLength % 4)) % 4), 0);
  const bytes = new Uint8Array(total);
  for (const part of parts) {
    bytes.set(part, offset);
    views.push({ buffer: 0, byteOffset: offset, byteLength: part.byteLength });
    offset += part.byteLength + ((4 - (part.byteLength % 4)) % 4);
  }
  const uri = `data:application/octet-stream;base64,${Buffer.from(bytes).toString("base64")}`;
  return {
    gltfJson: {
      asset: { version: "2.0" },
      scene: 0,
      scenes: [{ nodes: [0] }],
      nodes: [{ mesh: 0, name: "Sphere" }],
      meshes: [{ name: "Sphere", primitives: [{ attributes: { POSITION: 0, NORMAL: 1, ...(uv ? { TEXCOORD_0: 3 } : {}) }, indices: 2, mode: 4 }] }],
      accessors: [
        { bufferView: 0, componentType: 5126, count: vertexCount, type: "VEC3" },
        { bufferView: 1, componentType: 5126, count: vertexCount, type: "VEC3" },
        { bufferView: 2, componentType: 5125, count: sphere.indices.length, type: "SCALAR" },
        ...(uv ? [{ bufferView: 3, componentType: 5126, count: vertexCount, type: "VEC2" }] : []),
      ],
      materials: [{}],
      bufferViews: views,
      buffers: [{ uri, byteLength: bytes.byteLength }],
    },
    resourceMap: { [uri]: bytes },
  };
}

/** What one tier's own resolved recipe authors. */
export interface PolicyFixtureTierSpec {
  /** A `QuantizeGeometryPositions` op (policy NONE: an explicit no-op that still yields a GENERATED Stage-40 candidate). */
  readonly position: boolean;
  /** When defined, a `QuantizeGeometryAttributes` op quantizing NORMAL at these levels. */
  readonly normalLevels?: number;
  /** When defined, the same `QuantizeGeometryAttributes` op also quantizes TEXCOORD_0 at this UV-unit step (requires a fixture built with `uv: true`). */
  readonly texcoordStep?: number;
  /** `preservation.simplification.protectUvSeams` (default false). */
  readonly protectUvSeams?: boolean;
  /** `preservation.validation.thinPartPolicy` (default: none). */
  readonly thinPartPolicy?: JsonValue;
  /** `preservation.validation.referenceViews` (default: one front view). */
  readonly referenceViews?: JsonValue;
  /** The `SimplifyMesh.targetTriangleCount` (default: a reduction target below the 256-triangle sphere). */
  readonly targetTriangleCount?: number;
  /**
   * When defined (and the fixture was built with `preservation: true`), this
   * tier's `preservation.validation.gatePolicy`. A caller-supplied test
   * value; never a default.
   */
  readonly gatePolicy?: JsonValue;
}

export type PolicyFixtureTierSpecs = Readonly<Record<CandidateLadderTier, PolicyFixtureTierSpec>>;

export const policyFixtureSameSpec = (spec: PolicyFixtureTierSpec): PolicyFixtureTierSpecs => ({ Conservative: spec, Balanced: spec, Aggressive: spec });

const BASELINE_PRESERVATION_SIMPLIFICATION = {
  mode: "BASELINE",
  protectPrimitiveBorders: false,
  protectUvSeams: false,
  attributeWeights: [],
  fallback: "NONE",
};

function referenceViews(): JsonValue {
  return [{ viewId: "front", clipFromPreparedPosition: [0.4, 0, 0, 0, 0, 0.4, 0, 0, 0, 0, 0.4, 0, 0, 0, 0, 1], rasterWidth: 32, rasterHeight: 32 }];
}

export function buildPolicyFixtureTierRecipe(tier: CandidateLadderTier, spec: PolicyFixtureTierSpec, preservation: boolean): ResolvedRecipe {
  const graph = createSourceResourceGraph({
    sourceGraphId,
    rootResourceId: sourceResourceIdRoot,
    resources: [
      createResolvedResourceEntry({
        sourceResourceId: sourceResourceIdRoot,
        referencePath: "fixture.glb",
        state: "RESOLVED",
        sourceAssetId,
        contentHash: "sha256:rsp6gc-policy-fixture",
      }),
    ],
  });
  const target = spec.targetTriangleCount ?? (tier === "Conservative" ? 150 : tier === "Balanced" ? 100 : 60);
  const simplifyParameters: JsonValue = {
    ladderTier: tier,
    targetTriangleCount: target,
    targetError: 0.05,
    ...(preservation
      ? {
          preservation: {
            simplification: { ...BASELINE_PRESERVATION_SIMPLIFICATION, protectUvSeams: spec.protectUvSeams === true },
            validation: {
              referenceViews: spec.referenceViews ?? referenceViews(),
              ...(spec.thinPartPolicy === undefined ? {} : { thinPartPolicy: spec.thinPartPolicy }),
              gatePolicy: spec.gatePolicy ?? {},
            },
          },
        }
      : {}),
  };
  const positionParameters: JsonValue = { geometryPrecisionIntent: "PRECISION_MEDIUM", position: { policy: "NONE" } };
  const recipe = createRecipe({
    recipeId: createRecipeId(`recipe-rsp6gc-policy-fixture-${tier}`),
    schemaVersion: createSchemaVersion(1, 0, 0),
    name: `RSP-6G-C Policy Fixture ${tier}`,
    sourceId: sourceAssetId,
    sourceGraphId,
    profileComposition: createProfileComposition({ aestheticProfileRef: createProfileId("rsp.aesthetic.brutalist-psx-raw"), genrePolicyRefs: [] }),
    operations: [
      createRecipeOperation({ operationId: createRecipeOperationId(`op-rsp6gc-policy-simplify-${tier}`), operationType: SIMPLIFY_MESH_OPERATION_TYPE, enabled: true, parameters: simplifyParameters }),
      ...(spec.position
        ? [createRecipeOperation({ operationId: createRecipeOperationId(`op-rsp6gc-policy-position-${tier}`), operationType: QUANTIZE_GEOMETRY_POSITIONS_OPERATION_TYPE, enabled: true, parameters: positionParameters })]
        : []),
      ...(spec.normalLevels === undefined && spec.texcoordStep === undefined
        ? []
        : [
            createRecipeOperation({
              operationId: createRecipeOperationId(`op-rsp6gc-policy-attributes-${tier}`),
              operationType: QUANTIZE_GEOMETRY_ATTRIBUTES_OPERATION_TYPE,
              enabled: true,
              parameters: {
                geometryPrecisionIntent: "PRECISION_MEDIUM",
                ...(spec.normalLevels === undefined ? {} : { normal: { policy: "QUANTIZE", levels: spec.normalLevels } }),
                ...(spec.texcoordStep === undefined ? {} : { texcoord: { policy: "QUANTIZE", step: spec.texcoordStep, sets: [0] } }),
              },
            }),
          ]),
    ],
  });
  return resolveRecipe({
    recipe,
    sourceGraph: graph,
    contentSelector: { kind: "WHOLE_SOURCE" },
    operationClassificationRegistry: createOperationClassificationRegistry([
      [SIMPLIFY_MESH_OPERATION_TYPE, "BAKED_ASSET_OPERATION"],
      [QUANTIZE_GEOMETRY_POSITIONS_OPERATION_TYPE, "BAKED_ASSET_OPERATION"],
      [QUANTIZE_GEOMETRY_ATTRIBUTES_OPERATION_TYPE, "BAKED_ASSET_OPERATION"],
    ]),
  });
}

export function buildPolicyFixtureManifest(preservation: boolean): ToolchainManifest {
  return {
    prepEngineVersion: "prep-engine-rsp6gc-policy-fixture",
    processingPlannerImplementationVersion: ASSET_TRANSLATION_PLAN_IMPLEMENTATION_VERSION,
    semanticNormalizationVersion: ASSET_SEMANTICS_NORMALIZATION_VERSION,
    capabilities: createCapabilityManifest([
      {
        capability: SIMPLIFY_MESH_CAPABILITY,
        implementationVersion: preservation ? STATIC_GEOMETRY_CANDIDATE_PRESERVATION_SIMPLIFIER_IMPLEMENTATION_VERSION : "meshoptimizer@1.2.0+rsp6c-adapter-v1",
        determinismClass: "LOGICALLY_DETERMINISTIC",
      },
      ...(preservation
        ? [{ capability: GEOMETRY_PRESERVATION_EVALUATION_CAPABILITY, implementationVersion: RSP6E_PRESERVATION_EVALUATOR_IMPLEMENTATION_VERSION, determinismClass: "LOGICALLY_DETERMINISTIC" as const }]
        : []),
      { capability: GEOMETRY_POSITION_QUANTIZATION_CAPABILITY, implementationVersion: RSP6F_POSITION_QUANTIZATION_IMPLEMENTATION_VERSION, determinismClass: "LOGICALLY_DETERMINISTIC" },
      { capability: GEOMETRY_PRECISION_BASIS_RESOLUTION_CAPABILITY, implementationVersion: GEOMETRY_PRECISION_BASIS_RESOLUTION_IMPLEMENTATION_VERSION, determinismClass: "LOGICALLY_DETERMINISTIC" },
      { capability: GEOMETRY_ATTRIBUTE_QUANTIZATION_CAPABILITY, implementationVersion: RSP6GB_ATTRIBUTE_QUANTIZER_IMPLEMENTATION_VERSION, determinismClass: "LOGICALLY_DETERMINISTIC" },
    ]),
    technicalRepairs: createTechnicalRepairRegistry([]),
  };
}

export interface PolicyFixtureLadder {
  readonly ladder: CandidateLadderAssembly;
  readonly basePayload: CandidateLadderBasePayload;
  readonly bindings: Readonly<Record<CandidateLadderTier, GeometryPrecisionRecipeBinding>>;
  readonly preservation: boolean;
  readonly recipes: ReadonlyMap<CandidateLadderTier, ResolvedRecipe>;
  readonly geometryAnalysisIdentity: GeometryAnalysisIdentity;
}

export interface BuildPolicyFixtureLadderOptions {
  /** When true, every tier's recipe carries `preservation.simplification` + `validation` and the base payload supplies the preservation resource budget. */
  readonly preservation?: boolean;
  /** When true, the fixture primitive also carries TEXCOORD_0 (shared vertices; no UV-seam edges). */
  readonly uv?: boolean;
  /** Appends this many zero-area triangles to the fixture primitive (see {@link buildPolicyFixtureGltf}). Default 0. */
  readonly extraDegenerateTriangleCount?: number;
}

function fail(message: string): never {
  throw new Error(`geometry-policy-mechanics-ladder-fixture: ${message}`);
}

export function buildPolicyFixtureLadder(specs: PolicyFixtureTierSpecs, options: BuildPolicyFixtureLadderOptions = {}): PolicyFixtureLadder {
  const preservation = options.preservation === true;
  const recipes = new Map(POLICY_FIXTURE_TIERS.map((tier) => [tier, buildPolicyFixtureTierRecipe(tier, specs[tier], preservation)] as const));
  const anyRecipe = recipes.get("Conservative");
  if (anyRecipe === undefined) fail("missing Conservative recipe");
  const geometryAnalysisIdentity: GeometryAnalysisIdentity = {
    sourceGraphHash: anyRecipe.sourceGraphHash,
    primitiveLocatorValue: createPrimitiveStructuralLocator(anyRecipe.sourceGraphHash, 0, 0).value,
    meshLocatorValue: createMeshStructuralLocator(anyRecipe.sourceGraphHash, 0).value,
    contentSelectionIdentityValue: anyRecipe.contentSelectionIdentity,
  };
  const toolchainManifest = buildPolicyFixtureManifest(preservation);
  const toolchainIdentity = computeToolchainIdentity(toolchainManifest);
  const intents = POLICY_FIXTURE_TIERS.map((tier) => {
    const resolvedRecipe = recipes.get(tier);
    if (resolvedRecipe === undefined) fail(`missing ${tier} recipe`);
    const outcome = parseCandidateLadderTierIntent({ resolvedRecipe, toolchainIdentity, toolchainManifest, geometryAnalysisIdentity });
    if (outcome.kind !== "PARSED") fail(`tier ${tier} did not parse: ${outcome.kind}: ${outcome.reason}`);
    return outcome.tierIntent;
  });
  const assembly = assembleCandidateLadder(intents);
  if (assembly.kind !== "ASSEMBLED") fail(`ladder did not assemble: ${assembly.kind}`);

  const binding = (tier: CandidateLadderTier): GeometryPrecisionRecipeBinding => {
    const resolvedRecipe = recipes.get(tier);
    if (resolvedRecipe === undefined) fail(`missing ${tier} recipe`);
    const outcome = parseGeometryPrecisionRecipeBinding({ resolvedRecipe, toolchainIdentity, toolchainManifest, geometryAnalysisIdentity });
    if (outcome.kind !== "BOUND") fail(`binding for ${tier} did not bind: ${outcome.kind}`);
    return outcome.binding;
  };

  const { gltfJson, resourceMap } = buildPolicyFixtureGltf(options.uv === true, options.extraDegenerateTriangleCount ?? 0);
  const basePayload: CandidateLadderBasePayload = {
    format: "gltf",
    gltfJson,
    resourceMap,
    primitiveLocator: { meshIndex: 0, primitiveIndex: 0 },
    maxTriangleCountForDeepAnalysis: 1_000_000,
    applyAutoSafeRepairs: true,
    translationEligibility: { identity: geometryAnalysisIdentity, eligibility: { status: "ELIGIBLE", reasons: [] } },
    domainResourceBudget: CANDIDATE_BUDGET,
    ...(preservation ? { preservationResourceBudget: PRESERVATION_RESOURCE_BUDGET } : {}),
  };
  return {
    ladder: assembly.ladder,
    basePayload,
    bindings: { Conservative: binding("Conservative"), Balanced: binding("Balanced"), Aggressive: binding("Aggressive") },
    preservation,
    recipes,
    geometryAnalysisIdentity,
  };
}

export interface PolicyFixtureCapturingRun {
  readonly result: CandidateLadderRunResult;
  readonly dispatched: Record<string, unknown>[];
}

export async function runPolicyFixtureLadder(fixture: PolicyFixtureLadder): Promise<PolicyFixtureCapturingRun> {
  const runner = new ProcessingJobRunner(createGeometryCandidateOnlyTrustedWorkerEntrypoints());
  const dispatched: Record<string, unknown>[] = [];
  const original = runner.startJob.bind(runner);
  runner.startJob = (startOptions) => {
    if (startOptions.workerEntrypoint !== GEOMETRY_CANDIDATE_WORKER_ENTRYPOINT) fail("unexpected worker entrypoint");
    dispatched.push(startOptions.payload as Record<string, unknown>);
    return original(startOptions);
  };
  const result = await startCandidateLadderJob({
    runner,
    ladder: fixture.ladder,
    basePayload: fixture.basePayload,
    timeoutMsPerTier: GENEROUS_TIMEOUT_MS,
    geometryPrecisionByTier: fixture.bindings,
    geometryPrecisionExecution: {
      basisResourceBudget: BASIS_BUDGET,
      quantizationResourceBudget: QUANTIZATION_BUDGET,
      applyToDocument: false,
      attributeResourceBudget: POLICY_FIXTURE_ATTRIBUTE_BUDGET,
    },
    toolchainManifest: buildPolicyFixtureManifest(fixture.preservation),
  }).outcome;
  return { result, dispatched };
}

/** The `CANDIDATE_OUTCOME` of one tier, or throws (test-support equivalent of an assertion). */
export function policyFixtureCandidateOutcomeOf(result: CandidateLadderRunResult, tier: CandidateLadderTier) {
  const entry = result.tiers.find((candidate) => candidate.tier === tier);
  if (entry === undefined) fail(`no entry for tier ${tier}`);
  if (entry.state !== "RAN" || entry.outcome.state !== "CANDIDATE_OUTCOME") fail(`tier ${tier} did not produce a CANDIDATE_OUTCOME`);
  return entry.outcome;
}

// ---------------------------------------------------------------------------
// RSP-6G-C (DI-1): precision-only fixture support. A precision-only tier has no
// `SimplifyMesh` operation, so it cannot be built by the ladder helpers above;
// these helpers build its REAL resolved recipe, run the REAL trusted parser and
// dispatch the REAL worker through `startGeometryPrecisionOnlyCandidateJob`.
// Every numeric value is a TEST_ONLY fixture value.
// ---------------------------------------------------------------------------

/** TEST_ONLY thin-part policy for the fixture's tiny raster. */
const TEST_ONLY_THIN_PART_POLICY: JsonValue = { thinRegionMaxDistancePixels: 2, minimumLostThinPixelsToFlag: 1 };

function testOnlyFullCoverageConstraint(kind: GeometryPreservationGateCoverageKind): { readonly limit: number; readonly onViolation: "REVIEW_REQUIRED" } {
  switch (kind) {
    case "SILHOUETTE_XOR_OVER_UNION":
    case "LOST_SILHOUETTE_RATIO":
    case "NORMAL_QUANTIZATION_DEVIATION":
      return { limit: 0.5, onViolation: "REVIEW_REQUIRED" };
    default:
      return { limit: 1_000, onViolation: "REVIEW_REQUIRED" };
  }
}

/**
 * The full-coverage gate policy (as plain JSON, ready to be a recipe's
 * `gatePolicy`) for the fixture tier shape, built by the REAL
 * `buildFullCoverageGatePolicy` from TEST_ONLY limits.
 */
export function buildPolicyFixtureFullCoverageGatePolicy(attributeQuantizationRequested: { readonly normal: boolean; readonly texcoord: boolean } = { normal: false, texcoord: false }): JsonValue {
  const tier = { protectUvSeams: true, referenceViewCount: 1, thinPartPolicyPresent: true, attributeQuantizationRequested };
  const constraints: FullCoverageConstraintValues = {};
  for (const kind of findRequiredGateCoverageKinds(tier)) {
    constraints[kind] = testOnlyFullCoverageConstraint(kind);
  }
  const outcome = buildFullCoverageGatePolicy({ tier, constraints, incompleteEvidenceAction: "REVIEW_REQUIRED" });
  if (outcome.kind !== "BUILT") fail(`full-coverage gate policy did not build: ${outcome.code}: ${outcome.reason}`);
  return JSON.parse(JSON.stringify(outcome.gatePolicy)) as JsonValue;
}

/** What one precision-only recipe authors. Every override exists so a test can build exactly one named defect. */
export interface PolicyFixturePrecisionOnlySpec {
  /** `position.policy` QUANTIZE at this step; absent = policy NONE (an explicit no-op position half). */
  readonly positionStep?: number;
  /** When defined, a `QuantizeGeometryAttributes` op quantizing NORMAL at these levels. */
  readonly normalLevels?: number;
  /** When defined, the same attribute op also quantizes TEXCOORD_0 at this UV-unit step (requires `uv: true` at run time). */
  readonly texcoordStep?: number;
  /** `preservation.evidence.protectUvSeams` (default true -- the full-coverage builder's prerequisite). */
  readonly protectUvSeams?: boolean;
  /** Replaces `preservation.validation.gatePolicy` (default: the full-coverage policy for the requested attribute channels). */
  readonly gatePolicy?: JsonValue;
  /** Omits `preservation.validation.thinPartPolicy`. */
  readonly omitThinPartPolicy?: boolean;
  /** Replaces the whole `preservation.validation` object. */
  readonly validationOverride?: JsonValue;
  /** Replaces the whole `preservation` anchor. */
  readonly anchorOverride?: JsonValue;
  /** Omits the `preservation` anchor entirely. */
  readonly omitAnchor?: boolean;
  /** Adds an enabled `SimplifyMesh` operation (NOT a precision-only tier any more). */
  readonly includeSimplifyMesh?: boolean;
  /** Authors the attribute operation BEFORE the position operation (the invalid B order). */
  readonly attributesBeforePositions?: boolean;
}

export function buildPolicyFixturePrecisionOnlyRecipe(spec: PolicyFixturePrecisionOnlySpec = {}): ResolvedRecipe {
  const graph = createSourceResourceGraph({
    sourceGraphId,
    rootResourceId: sourceResourceIdRoot,
    resources: [
      createResolvedResourceEntry({
        sourceResourceId: sourceResourceIdRoot,
        referencePath: "fixture.glb",
        state: "RESOLVED",
        sourceAssetId,
        contentHash: "sha256:rsp6gc-policy-fixture",
      }),
    ],
  });
  const protectUvSeams = spec.protectUvSeams ?? true;
  const attributeRequested = { normal: spec.normalLevels !== undefined, texcoord: spec.texcoordStep !== undefined };
  const validation: JsonValue = spec.validationOverride ?? {
    referenceViews: referenceViews(),
    ...(spec.omitThinPartPolicy === true ? {} : { thinPartPolicy: TEST_ONLY_THIN_PART_POLICY }),
    gatePolicy: spec.gatePolicy ?? buildPolicyFixtureFullCoverageGatePolicy(attributeRequested),
  };
  const anchor: JsonValue = spec.anchorOverride ?? { evidence: { protectUvSeams }, validation };
  const positionParameters: JsonValue = {
    geometryPrecisionIntent: "PRECISION_MEDIUM",
    position: spec.positionStep === undefined ? { policy: "NONE" } : { policy: "QUANTIZE", step: spec.positionStep },
    ...(spec.omitAnchor === true ? {} : { preservation: anchor }),
  };
  const positionOperation = createRecipeOperation({
    operationId: createRecipeOperationId("op-rsp6gc-precision-only-position"),
    operationType: QUANTIZE_GEOMETRY_POSITIONS_OPERATION_TYPE,
    enabled: true,
    parameters: positionParameters,
  });
  const attributeOperations =
    spec.normalLevels === undefined && spec.texcoordStep === undefined
      ? []
      : [
          createRecipeOperation({
            operationId: createRecipeOperationId("op-rsp6gc-precision-only-attributes"),
            operationType: QUANTIZE_GEOMETRY_ATTRIBUTES_OPERATION_TYPE,
            enabled: true,
            parameters: {
              geometryPrecisionIntent: "PRECISION_MEDIUM",
              ...(spec.normalLevels === undefined ? {} : { normal: { policy: "QUANTIZE", levels: spec.normalLevels } }),
              ...(spec.texcoordStep === undefined ? {} : { texcoord: { policy: "QUANTIZE", step: spec.texcoordStep, sets: [0] } }),
            },
          }),
        ];
  const simplifyOperations = spec.includeSimplifyMesh === true
    ? [
        createRecipeOperation({
          operationId: createRecipeOperationId("op-rsp6gc-precision-only-simplify"),
          operationType: SIMPLIFY_MESH_OPERATION_TYPE,
          enabled: true,
          parameters: { ladderTier: "Balanced", targetTriangleCount: 100, targetError: 0.05 },
        }),
      ]
    : [];
  const recipe = createRecipe({
    recipeId: createRecipeId("recipe-rsp6gc-precision-only-fixture"),
    schemaVersion: createSchemaVersion(1, 0, 0),
    name: "RSP-6G-C Precision-Only Fixture",
    sourceId: sourceAssetId,
    sourceGraphId,
    profileComposition: createProfileComposition({ aestheticProfileRef: createProfileId("rsp.aesthetic.brutalist-psx-raw"), genrePolicyRefs: [] }),
    operations: [...simplifyOperations, ...(spec.attributesBeforePositions === true ? [...attributeOperations, positionOperation] : [positionOperation, ...attributeOperations])],
  });
  return resolveRecipe({
    recipe,
    sourceGraph: graph,
    contentSelector: { kind: "WHOLE_SOURCE" },
    operationClassificationRegistry: createOperationClassificationRegistry([
      [SIMPLIFY_MESH_OPERATION_TYPE, "BAKED_ASSET_OPERATION"],
      [QUANTIZE_GEOMETRY_POSITIONS_OPERATION_TYPE, "BAKED_ASSET_OPERATION"],
      [QUANTIZE_GEOMETRY_ATTRIBUTES_OPERATION_TYPE, "BAKED_ASSET_OPERATION"],
    ]),
  });
}

/** The governed-primitive identity of a fixture recipe (mesh 0, primitive 0). */
export function policyFixtureGeometryAnalysisIdentity(resolvedRecipe: ResolvedRecipe): GeometryAnalysisIdentity {
  return {
    sourceGraphHash: resolvedRecipe.sourceGraphHash,
    primitiveLocatorValue: createPrimitiveStructuralLocator(resolvedRecipe.sourceGraphHash, 0, 0).value,
    meshLocatorValue: createMeshStructuralLocator(resolvedRecipe.sourceGraphHash, 0).value,
    contentSelectionIdentityValue: resolvedRecipe.contentSelectionIdentity,
  };
}

export interface PolicyFixturePrecisionOnlyParsed {
  readonly resolvedRecipe: ResolvedRecipe;
  readonly toolchainManifest: ToolchainManifest;
  readonly toolchainIdentity: ReturnType<typeof computeToolchainIdentity>;
  readonly geometryAnalysisIdentity: GeometryAnalysisIdentity;
  readonly outcome: PrecisionOnlyTierParseOutcome;
}

/** Builds the fixture recipe and runs the REAL `parsePrecisionOnlyTierIntent` on it. */
export function parsePolicyFixturePrecisionOnlyTier(spec: PolicyFixturePrecisionOnlySpec = {}, toolchainManifest: ToolchainManifest = buildPolicyFixtureManifest(true)): PolicyFixturePrecisionOnlyParsed {
  const resolvedRecipe = buildPolicyFixturePrecisionOnlyRecipe(spec);
  const geometryAnalysisIdentity = policyFixtureGeometryAnalysisIdentity(resolvedRecipe);
  const toolchainIdentity = computeToolchainIdentity(toolchainManifest);
  const outcome = parsePrecisionOnlyTierIntent({ resolvedRecipe, toolchainIdentity, toolchainManifest, geometryAnalysisIdentity });
  return { resolvedRecipe, toolchainManifest, toolchainIdentity, geometryAnalysisIdentity, outcome };
}

export interface PolicyFixturePrecisionOnlyRunOptions {
  /** The fixture primitive also carries TEXCOORD_0 (shared vertices; no UV-seam edges). */
  readonly uv?: boolean;
  /** Appends this many zero-area triangles (see {@link buildPolicyFixtureGltf}). */
  readonly extraDegenerateTriangleCount?: number;
  /** DF-1: the exact prepared basis the tier's target was resolved against. */
  readonly expectedPreparedBasis?: { readonly preparedTriangleCount: number };
}

export function buildPolicyFixturePrecisionOnlyBasePayload(
  geometryAnalysisIdentity: GeometryAnalysisIdentity,
  options: PolicyFixturePrecisionOnlyRunOptions = {},
): GeometryPrecisionOnlyBasePayload {
  const { gltfJson, resourceMap } = buildPolicyFixtureGltf(options.uv === true, options.extraDegenerateTriangleCount ?? 0);
  return {
    format: "gltf",
    gltfJson,
    resourceMap,
    primitiveLocator: { meshIndex: 0, primitiveIndex: 0 },
    maxTriangleCountForDeepAnalysis: 1_000_000,
    applyAutoSafeRepairs: true,
    translationEligibility: { identity: geometryAnalysisIdentity, eligibility: { status: "ELIGIBLE", reasons: [] } },
    domainResourceBudget: CANDIDATE_BUDGET,
    preservationResourceBudget: PRESERVATION_RESOURCE_BUDGET,
    ...(options.expectedPreparedBasis === undefined ? {} : { expectedPreparedBasis: options.expectedPreparedBasis }),
  };
}

/** Test hooks for {@link runPolicyFixturePrecisionOnlyJob}; never production behavior. */
export interface PolicyFixturePrecisionOnlyRunHooks {
  /** Replaces the SUCCEEDED worker value the host sees -- a corrupted/forged untrusted peer. The genuine value is still captured in `rawWorkerValues`. */
  readonly forgeWorkerValue?: (genuineValue: unknown) => unknown;
}

export interface PolicyFixturePrecisionOnlyRun {
  readonly outcome: GeometryPrecisionOnlyJobOutcome;
  /** The payloads actually dispatched to the worker. */
  readonly dispatched: Record<string, unknown>[];
  /** The genuine SUCCEEDED worker values (before any forging), in dispatch order. */
  readonly rawWorkerValues: unknown[];
  readonly progress: ProcessingJobProgressEvent[];
  readonly tierIntent: PrecisionOnlyTierIntent;
  readonly basePayload: GeometryPrecisionOnlyBasePayload;
  readonly parsed: PolicyFixturePrecisionOnlyParsed;
}

/**
 * Parses the fixture recipe with the REAL trusted parser and runs the REAL
 * worker through `startGeometryPrecisionOnlyCandidateJob`. `runner.startJob`
 * is only WRAPPED, to capture the payloads actually dispatched.
 */
export async function runPolicyFixturePrecisionOnlyJob(
  spec: PolicyFixturePrecisionOnlySpec = {},
  options: PolicyFixturePrecisionOnlyRunOptions = {},
  hooks: PolicyFixturePrecisionOnlyRunHooks = {},
): Promise<PolicyFixturePrecisionOnlyRun> {
  const parsed = parsePolicyFixturePrecisionOnlyTier(spec);
  if (parsed.outcome.kind !== "PARSED") fail(`precision-only tier did not parse: ${parsed.outcome.kind}: ${parsed.outcome.reason}`);
  const tierIntent = parsed.outcome.tierIntent;
  const basePayload = buildPolicyFixturePrecisionOnlyBasePayload(parsed.geometryAnalysisIdentity, options);
  const runner = new ProcessingJobRunner(createGeometryCandidateOnlyTrustedWorkerEntrypoints());
  const dispatched: Record<string, unknown>[] = [];
  const rawWorkerValues: unknown[] = [];
  const original = runner.startJob.bind(runner);
  runner.startJob = (startOptions) => {
    if (startOptions.workerEntrypoint !== GEOMETRY_CANDIDATE_WORKER_ENTRYPOINT) fail("unexpected worker entrypoint");
    dispatched.push(startOptions.payload as Record<string, unknown>);
    const handle = original(startOptions);
    return {
      ...handle,
      outcome: handle.outcome.then((workerOutcome) => {
        if (workerOutcome.state !== "SUCCEEDED") return workerOutcome;
        rawWorkerValues.push(workerOutcome.result.value);
        return hooks.forgeWorkerValue === undefined ? workerOutcome : { ...workerOutcome, result: { ...workerOutcome.result, value: hooks.forgeWorkerValue(workerOutcome.result.value) } };
      }),
    };
  };
  const progress: ProcessingJobProgressEvent[] = [];
  const handle = startGeometryPrecisionOnlyCandidateJob({
    runner,
    tierIntent,
    basePayload,
    execution: {
      basisResourceBudget: BASIS_BUDGET,
      quantizationResourceBudget: QUANTIZATION_BUDGET,
      applyToDocument: false,
      attributeResourceBudget: POLICY_FIXTURE_ATTRIBUTE_BUDGET,
    },
    toolchainManifest: parsed.toolchainManifest,
    timeoutMs: GENEROUS_TIMEOUT_MS,
    onProgress: (event) => {
      progress.push(event);
    },
  });
  const outcome = await handle.outcome;
  return { outcome, dispatched, rawWorkerValues, progress, tierIntent, basePayload, parsed };
}
