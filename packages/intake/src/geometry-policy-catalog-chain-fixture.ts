/**
 * RSP-6G-E CORR1 test-support module: the REAL D chain, end to end.
 *
 *   REAL D RESOLUTION (`resolveGeometryPolicy` over `GEOMETRY_POLICY_CATALOG_V1`)
 *     -> REAL DF-1 TARGETS (`resolveGeometryTargetsFromExactPreparation` over a real RSP-6B preparation run)
 *     -> REAL D RECIPE (`buildGeometryCalibratedTierRecipeOperations` -> `createRecipe` -> `resolveRecipe`)
 *     -> STRICT PARSED INTENT (the existing recipe parsers)
 *     -> REAL WORKER EXECUTION (`startCandidateLadderJob` / `startGeometryPrecisionOnlyCandidateJob`)
 *
 * and, for every tier, the minted `GeometryCatalogCandidateBinding` (the proof that the recipe WAS authored from the resolution). The earlier E integration
 * tests paired a TEST_ONLY `buildPolicyFixtureLadder` recipe with an unrelated real D resolution and let the D statuses ride along; this module is the
 * replacement for every test that needs a candidate whose catalog standing is real.
 *
 * Test support only: not exported from the package index, no production behavior. It throws plain `Error`s (never imports `node:assert`) so the compiled
 * `dist` output does not depend on the test runner. Every NON-catalog value (the sphere / quad source, the worker's resource budgets other than the
 * catalog's own raster budget) is a TEST_ONLY fixture value; every catalog number is the shipped catalog's.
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
import { createMeshStructuralLocator, createPrimitiveStructuralLocator } from "@retrostage-prep/inspection";
import { computeToolchainIdentity } from "@retrostage-prep/processing-ir";
import { ProcessingJobRunner } from "@retrostage-prep/processing-jobs";
import {
  createProfileComposition,
  createRecipe,
  createRecipeOperation,
  createResolvedResourceEntry,
  createSourceResourceGraph,
  type JsonValue,
  type RecipeOperation,
} from "@retrostage-prep/project-domain";
import { createOperationClassificationRegistry, resolveRecipe, type ResolvedRecipe } from "@retrostage-prep/translation-core";
import {
  assembleCandidateLadder,
  CANDIDATE_LADDER_TIERS,
  findGeometryPolicyProvenance,
  GEOMETRY_POLICY_CATALOG_V1,
  geometryPolicyParameterId as pid,
  resolveGeometryPolicy,
  type CandidateLadderTier,
  type GeometryAnalysisIdentity,
  type GeometryAssetRole,
  type GeometryPolicyCatalog,
  type GeometryPolicyResolution,
  type GeometryPolicyResolutionRequest,
  type GeometryPrecisionIntent,
  type GeometryReferenceRigBounds,
  type GeometryReferenceRigRasterBudget,
  type GeometryRelevanceHint,
  type GeometryTargetResolutionRecord,
} from "@retrostage-prep/geometry";

import { ASSET_SAFE_CLEANUP_OPERATION_TYPE } from "./asset-safe-cleanup-operation-definition.ts";
import { QUANTIZE_GEOMETRY_ATTRIBUTES_OPERATION_TYPE } from "./geometry-attribute-operation-definition.ts";
import { buildGeometryCalibratedTierRecipeOperations, type GeometryCalibratedTierRecipeOutcome } from "./geometry-calibrated-recipe-builder.ts";
import {
  bindGeometryCandidateToCatalogResolution,
  proveGeometryCandidateRecipeAgainstResolution,
  type GeometryCatalogBindingRecipeInput,
  type GeometryCatalogCandidateBinding,
  type GeometryCatalogCandidateBindingOutcome,
  type GeometryRecipeProofOutcome,
} from "./geometry-candidate-catalog-binding.ts";
import { createGeometryCandidateOnlyTrustedWorkerEntrypoints, GEOMETRY_CANDIDATE_WORKER_ENTRYPOINT } from "./geometry-candidate-job.ts";
import { parseCandidateLadderTierIntent } from "./geometry-candidate-ladder-recipe.ts";
import { type CandidateLadderBasePayload } from "./geometry-candidate-ladder-job.ts";
import { SIMPLIFY_MESH_OPERATION_TYPE } from "./geometry-candidate-operation-definition.ts";
import type { GeometryCandidateExpectedPreparedBasisWire } from "./geometry-candidate-worker-protocol.ts";
import { createGeometryPreparationOnlyTrustedWorkerEntrypoints } from "./geometry-preparation-job.ts";
import type { GeometryPreparationWorkerPayload } from "./geometry-preparation-worker-protocol.ts";
import { QUANTIZE_GEOMETRY_POSITIONS_OPERATION_TYPE } from "./geometry-precision-operation-definition.ts";
import {
  startGeometryPrecisionOnlyCandidateJob,
  type GeometryPrecisionOnlyBasePayload,
  type GeometryPrecisionOnlyJobOutcome,
} from "./geometry-precision-only-job.ts";
import { parsePrecisionOnlyTierIntent, type PrecisionOnlyTierIntent } from "./geometry-precision-only-recipe.ts";
import { parseGeometryPrecisionRecipeBinding, type GeometryPrecisionRecipeBinding } from "./geometry-precision-recipe.ts";
import { resolveGeometryTargetsFromExactPreparation } from "./geometry-prepared-target-resolution.ts";
import {
  buildPolicyFixtureGltf,
  buildPolicyFixtureManifest,
  POLICY_FIXTURE_ATTRIBUTE_BUDGET,
  POLICY_FIXTURE_SPHERE_TRIANGLE_COUNT,
  POLICY_FIXTURE_TIERS,
  policyFixtureGeometryAnalysisIdentity,
  runPolicyFixtureLadder,
  type PolicyFixtureCapturingRun,
  type PolicyFixtureLadder,
} from "./geometry-policy-mechanics-ladder-fixture.ts";

/** The shipped catalog (this module never builds a catalog of its own). */
export const CATALOG_CHAIN_CATALOG: GeometryPolicyCatalog = GEOMETRY_POLICY_CATALOG_V1;

/** TEST_ONLY job timeout (a generous bound, never a product default). */
const GENEROUS_TIMEOUT_MS = 60_000;
const CANDIDATE_BUDGET = { maxInputVertexCount: 10_000, maxInputTriangleCount: 10_000 };
const BASIS_BUDGET = { maxMeshPrimitiveCount: 10, maxAggregatePositionVertexCount: 10_000, maxAggregatePositionScalarCount: 100_000 };
const QUANTIZATION_BUDGET = { maxVertexCount: 10_000, maxScalarCount: 100_000, maxOutputBufferBytes: 10_000_000 };

function fail(message: string): never {
  throw new Error(`geometry-policy-catalog-chain-fixture: ${message}`);
}

function catalogNumber(parameterId: string): number {
  const provenance = findGeometryPolicyProvenance(CATALOG_CHAIN_CATALOG, parameterId);
  if (provenance === undefined || typeof provenance.value !== "number") fail(`the catalog has no numeric ${parameterId}`);
  return provenance.value;
}

/** The raster budget the CATALOG calibrates for the Reference View Rig (the execution values the product enforces) -- also the worker's preservation raster budget. */
export const CATALOG_CHAIN_RASTER_BUDGET: GeometryReferenceRigRasterBudget = {
  maxReferenceViewCount: catalogNumber(pid("execution.preservationRaster.maxReferenceViewCount")),
  maxRasterWidth: catalogNumber(pid("execution.preservationRaster.maxEdge")),
  maxRasterHeight: catalogNumber(pid("execution.preservationRaster.maxEdge")),
  maxTotalRasterPixels: catalogNumber(pid("execution.preservationRaster.maxTotalPixels")),
};

/** The worker's preservation resource budget: the catalog's raster numbers plus TEST_ONLY bounds for the quantities a two-hundred-triangle fixture cannot approach. */
const PRESERVATION_RESOURCE_BUDGET = {
  maxInputTriangleCount: 10_000,
  maxProtectedEdgeCount: 10_000,
  maxReferenceViewCount: CATALOG_CHAIN_RASTER_BUDGET.maxReferenceViewCount,
  maxRasterWidth: CATALOG_CHAIN_RASTER_BUDGET.maxRasterWidth,
  maxRasterHeight: CATALOG_CHAIN_RASTER_BUDGET.maxRasterHeight,
  maxTotalRasterPixels: CATALOG_CHAIN_RASTER_BUDGET.maxTotalRasterPixels,
  maxAttributeScalarCount: 100_000,
  maxEdgeRecordsForPreservationAnalysis: 10_000,
  maxReportedMissingEdgeLocations: 100,
  maxReportedThinRegionLocations: 100,
};

// ---------------------------------------------------------------------------
// sources
// ---------------------------------------------------------------------------

/** `SPHERE`: the 256-triangle UV sphere of the policy fixture. `BENT_QUAD`: a two-triangle quad with NORMAL + TEXCOORD_0 (a source DF-1 resolves "no reduction needed" for). */
export type CatalogChainSourceKind = "SPHERE" | "BENT_QUAD";

const SPHERE_BOUNDS: GeometryReferenceRigBounds = { min: [-2, -2, -2], max: [2, 2, 2] };
const QUAD_POSITIONS: readonly number[] = [-2, -2, -0.5, 2, -2, 0.5, 2, 2, -0.5, -2, 2, 0.5];
const QUAD_BOUNDS: GeometryReferenceRigBounds = { min: [-2, -2, -0.5], max: [2, 2, 0.5] };

function f32(values: readonly number[]): Uint8Array {
  const arr = new Float32Array(values);
  return new Uint8Array(arr.buffer, arr.byteOffset, arr.byteLength);
}
function u32(values: readonly number[]): Uint8Array {
  const arr = new Uint32Array(values);
  return new Uint8Array(arr.buffer, arr.byteOffset, arr.byteLength);
}

/** The bent quad: four vertices, two triangles, unit NORMALs and spherical-free UVs in [0,1]. */
function buildBentQuadGltf(): { readonly gltfJson: Record<string, unknown>; readonly resourceMap: Record<string, Uint8Array> } {
  const normals = [0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1];
  const uv = [0, 0, 1, 0, 1, 1, 0, 1];
  const indices = [0, 1, 2, 0, 2, 3];
  const parts = [f32(QUAD_POSITIONS), f32(normals), u32(indices), f32(uv)];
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
      nodes: [{ mesh: 0, name: "BentQuad" }],
      meshes: [{ name: "BentQuad", primitives: [{ attributes: { POSITION: 0, NORMAL: 1, TEXCOORD_0: 3 }, indices: 2, mode: 4 }] }],
      accessors: [
        { bufferView: 0, componentType: 5126, count: 4, type: "VEC3", min: [-2, -2, -0.5], max: [2, 2, 0.5] },
        { bufferView: 1, componentType: 5126, count: 4, type: "VEC3" },
        { bufferView: 2, componentType: 5125, count: 6, type: "SCALAR" },
        { bufferView: 3, componentType: 5126, count: 4, type: "VEC2" },
      ],
      materials: [{}],
      bufferViews: views,
      buffers: [{ uri, byteLength: bytes.byteLength }],
    },
    resourceMap: { [uri]: bytes },
  };
}

interface ChainSource {
  readonly gltf: { readonly gltfJson: Record<string, unknown>; readonly resourceMap: Record<string, Uint8Array> };
  readonly bounds: GeometryReferenceRigBounds;
  readonly preparedTriangleCount: number;
}

function sourceOf(kind: CatalogChainSourceKind): ChainSource {
  if (kind === "SPHERE") return { gltf: buildPolicyFixtureGltf(true), bounds: SPHERE_BOUNDS, preparedTriangleCount: POLICY_FIXTURE_SPHERE_TRIANGLE_COUNT };
  return { gltf: buildBentQuadGltf(), bounds: QUAD_BOUNDS, preparedTriangleCount: 2 };
}

// ---------------------------------------------------------------------------
// recipes
// ---------------------------------------------------------------------------

const sourceGraphId = createSourceGraphId("graph-rsp6ge-corr1-catalog-chain");
const sourceAssetId = createSourceAssetId("asset-rsp6ge-corr1-catalog-chain-glb");
const sourceResourceIdRoot = createSourceResourceId("res-root-rsp6ge-corr1-catalog-chain");

/**
 * Resolves operations into a REAL `ResolvedRecipe` over the chain's one-resource source graph (the same classification registry the D integration test
 * uses). The recipe id is derived from `label` so two recipes never collide.
 */
export function resolveCatalogChainRecipe(operations: readonly RecipeOperation[], label = "chain"): ResolvedRecipe {
  const graph = createSourceResourceGraph({
    sourceGraphId,
    rootResourceId: sourceResourceIdRoot,
    resources: [createResolvedResourceEntry({ sourceResourceId: sourceResourceIdRoot, referencePath: "fixture.glb", state: "RESOLVED", sourceAssetId, contentHash: "sha256:rsp6ge-corr1-catalog-chain" })],
  });
  const recipe = createRecipe({
    recipeId: createRecipeId(`recipe-rsp6ge-corr1-${label}`),
    schemaVersion: createSchemaVersion(1, 0, 0),
    name: `RSP-6G-E CORR1 Catalog Chain ${label}`,
    sourceId: sourceAssetId,
    sourceGraphId,
    profileComposition: createProfileComposition({ aestheticProfileRef: createProfileId("rsp.aesthetic.brutalist-psx-raw"), genrePolicyRefs: [] }),
    operations: [...operations],
  });
  return resolveRecipe({
    recipe,
    sourceGraph: graph,
    contentSelector: { kind: "WHOLE_SOURCE" },
    operationClassificationRegistry: createOperationClassificationRegistry([
      [ASSET_SAFE_CLEANUP_OPERATION_TYPE, "BAKED_ASSET_OPERATION"],
      [SIMPLIFY_MESH_OPERATION_TYPE, "BAKED_ASSET_OPERATION"],
      [QUANTIZE_GEOMETRY_POSITIONS_OPERATION_TYPE, "BAKED_ASSET_OPERATION"],
      [QUANTIZE_GEOMETRY_ATTRIBUTES_OPERATION_TYPE, "BAKED_ASSET_OPERATION"],
    ]),
  });
}

/** The governed-primitive identity of every recipe on the chain's source (mesh 0, primitive 0): a function of the source graph and selection, never of the operations. */
function chainGeometryAnalysisIdentity(): GeometryAnalysisIdentity {
  const probe = resolveCatalogChainRecipe([createRecipeOperation({ operationId: createRecipeOperationId("op-rsp6ge-corr1-probe-cleanup"), operationType: ASSET_SAFE_CLEANUP_OPERATION_TYPE, enabled: true, parameters: {} })], "identity-probe");
  const identity = policyFixtureGeometryAnalysisIdentity(probe);
  // Cross-check the construction against the locator helpers the parsers use (a drifted identity here would make every binding below fail for the wrong reason).
  if (identity.primitiveLocatorValue !== createPrimitiveStructuralLocator(probe.sourceGraphHash, 0, 0).value || identity.meshLocatorValue !== createMeshStructuralLocator(probe.sourceGraphHash, 0).value) {
    fail("the governed-primitive identity does not match the structural locators");
  }
  return identity;
}

// ---------------------------------------------------------------------------
// the chain
// ---------------------------------------------------------------------------

export interface CatalogChainContext {
  readonly role: GeometryAssetRole;
  readonly relevance: GeometryRelevanceHint;
  readonly precisionLevel: GeometryPrecisionIntent;
}

/** What the builder produced for one tier (never `INVALID_INPUT`: the chain throws instead). */
export type CatalogChainBuiltTier = Exclude<GeometryCalibratedTierRecipeOutcome, { readonly kind: "INVALID_INPUT" }>;

export interface CatalogChainTier {
  readonly tier: CandidateLadderTier;
  /** The REAL DF-1 record (resolved against the exact prepared basis with `resolution.targetResolutionPolicy`). */
  readonly record: GeometryTargetResolutionRecord;
  /** The D builder's own outcome for this tier (operations + the plain parameters). */
  readonly built: CatalogChainBuiltTier;
  /** The REAL resolved recipe; absent for a no-transform slot (nothing is fabricated). */
  readonly resolvedRecipe: ResolvedRecipe | undefined;
  /** The recipe plus toolchain facts the binder / parsers take; absent for a no-transform slot. */
  readonly recipeInput: GeometryCatalogBindingRecipeInput | undefined;
  /** The MINTED binding of this tier (the recipe was authored from `resolution`). */
  readonly binding: GeometryCatalogCandidateBinding;
}

export interface CatalogChain {
  readonly context: CatalogChainContext;
  readonly sourceKind: CatalogChainSourceKind;
  readonly catalog: GeometryPolicyCatalog;
  /**
   * RSP-6G-E CORR2: the ORIGINAL request the resolution was produced from, preserved with it as one provenance chain (never rebuilt from the resolution's outputs).
   * The binder authenticates the resolution against exactly this request and the governed catalog.
   */
  readonly resolutionRequest: GeometryPolicyResolutionRequest;
  /** The REAL D resolution for the context, over the exact prepared triangle count and bounds of the source. */
  readonly resolution: GeometryPolicyResolution;
  readonly preparedBounds: GeometryReferenceRigBounds;
  readonly preparedTriangleCount: number;
  readonly expectedPreparedBasis: GeometryCandidateExpectedPreparedBasisWire;
  readonly geometryAnalysisIdentity: GeometryAnalysisIdentity;
  readonly toolchainManifest: ReturnType<typeof buildPolicyFixtureManifest>;
  readonly toolchainIdentity: ReturnType<typeof computeToolchainIdentity>;
  readonly tiers: Readonly<Record<CandidateLadderTier, CatalogChainTier>>;
}

function tierOperationIdPrefix(tier: CandidateLadderTier): string {
  return `rsp6ge-corr1-${tier.toLowerCase()}`;
}

/** DF-1 over a REAL RSP-6B preparation run of the chain's source, resolved with `policy` (a REAL resolution's target policy, or -- for a forgery test -- a forged one). */
async function resolveChainDf1Records(context: CatalogChainContext, source: ChainSource, identity: GeometryAnalysisIdentity, policy: GeometryPolicyResolution["targetResolutionPolicy"]) {
  const preparationPayload: GeometryPreparationWorkerPayload = {
    format: "gltf",
    gltfJson: source.gltf.gltfJson,
    resourceMap: source.gltf.resourceMap,
    primitiveLocator: { meshIndex: 0, primitiveIndex: 0 },
    identity,
    maxTriangleCountForDeepAnalysis: 1_000_000,
    applyAutoSafeRepairs: true,
    translationEligibility: { identity, eligibility: { status: "ELIGIBLE", reasons: [] } },
  };
  const resolved = await resolveGeometryTargetsFromExactPreparation({
    runner: new ProcessingJobRunner(createGeometryPreparationOnlyTrustedWorkerEntrypoints()),
    preparationPayload,
    role: context.role,
    relevance: context.relevance,
    policy,
    timeoutMs: GENEROUS_TIMEOUT_MS,
  });
  if (resolved.kind !== "RESOLVED") fail(`DF-1 did not resolve ${JSON.stringify(context)}: ${JSON.stringify(resolved)}`);
  if (resolved.basis.preparedTriangleCount !== source.preparedTriangleCount) {
    fail(`the exact prepared triangle count (${String(resolved.basis.preparedTriangleCount)}) differs from the count the policy was resolved over (${String(source.preparedTriangleCount)})`);
  }
  return resolved;
}

/**
 * Builds the whole chain for one context over one source. Each tier: DF-1 record -> D builder -> real recipe -> binder. Throws (a fixture defect, not a test
 * assertion) when a link refuses.
 */
export async function buildCatalogChain(context: CatalogChainContext, sourceKind: CatalogChainSourceKind): Promise<CatalogChain> {
  const source = sourceOf(sourceKind);
  const identity = chainGeometryAnalysisIdentity();

  const resolutionRequest: GeometryPolicyResolutionRequest = {
    role: context.role,
    relevance: context.relevance,
    precisionLevel: context.precisionLevel,
    preparedBounds: source.bounds,
    preparedTriangleCount: source.preparedTriangleCount,
    attributePresence: { normal: true, texcoordSet0: true },
  };
  const policy = resolveGeometryPolicy(resolutionRequest, CATALOG_CHAIN_CATALOG);
  if (policy.kind !== "RESOLVED") fail(`the catalog did not resolve ${JSON.stringify(context)}: ${policy.code}: ${policy.reason}`);
  const resolution = policy.resolution;

  const resolved = await resolveChainDf1Records(context, source, identity, resolution.targetResolutionPolicy);

  const toolchainManifest = buildPolicyFixtureManifest(true);
  const toolchainIdentity = computeToolchainIdentity(toolchainManifest);

  const tiers = {} as Record<CandidateLadderTier, CatalogChainTier>;
  for (const tier of CANDIDATE_LADDER_TIERS) {
    const record = resolved.recordsByTier[tier];
    const outcome = buildGeometryCalibratedTierRecipeOperations({
      resolution,
      tier,
      targetRecord: record,
      preparedBounds: source.bounds,
      rasterBudget: CATALOG_CHAIN_RASTER_BUDGET,
      operationIdPrefix: tierOperationIdPrefix(tier),
    });
    if (outcome.kind === "INVALID_INPUT") fail(`the D builder refused ${tier} of ${JSON.stringify(context)}: ${outcome.code}: ${outcome.reason}`);
    let resolvedRecipe: ResolvedRecipe | undefined;
    let recipeInput: GeometryCatalogBindingRecipeInput | undefined;
    if (outcome.kind !== "NO_TRANSFORM_CANDIDATE") {
      resolvedRecipe = resolveCatalogChainRecipe(outcome.operations, `${sourceKind.toLowerCase()}-${tier.toLowerCase()}`);
      recipeInput = { resolvedRecipe, toolchainIdentity, toolchainManifest, geometryAnalysisIdentity: identity };
    }
    const bound = bindGeometryCandidateToCatalogResolution({ catalog: CATALOG_CHAIN_CATALOG, resolutionRequest, resolution, record, ...(recipeInput === undefined ? {} : { recipe: recipeInput }) });
    if (bound.kind !== "BOUND") fail(`the binder refused ${tier} of ${JSON.stringify(context)}: ${bound.code} at ${bound.path}: ${bound.reason}`);
    tiers[tier] = { tier, record, built: outcome, resolvedRecipe, recipeInput, binding: bound.binding };
  }

  return {
    context,
    sourceKind,
    catalog: CATALOG_CHAIN_CATALOG,
    resolutionRequest,
    resolution,
    preparedBounds: source.bounds,
    preparedTriangleCount: source.preparedTriangleCount,
    expectedPreparedBasis: resolved.expectedPreparedBasis,
    geometryAnalysisIdentity: identity,
    toolchainManifest,
    toolchainIdentity,
    tiers,
  };
}

// ---------------------------------------------------------------------------
// RSP-6G-E CORR2: forged chains (test support for the authentication regressions)
// ---------------------------------------------------------------------------

/** A deep, writable view of a plain-data type (the forge callbacks edit a COPY of the authentic resolution in place). */
export type ForgeableData<T> = T extends readonly (infer U)[] ? ForgeableData<U>[] : T extends object ? { -readonly [K in keyof T]: ForgeableData<T[K]> } : T;

export interface BuildForgedCatalogChainTierInput {
  readonly chain: CatalogChain;
  readonly tier: CandidateLadderTier;
  /** Receives a writable deep COPY of the chain's authentic resolution; edits it in place (or returns a replacement). The chain's own resolution is never touched. Omitted: the authentic resolution is used unchanged. */
  readonly forge?: (authentic: ForgeableData<GeometryPolicyResolution>) => ForgeableData<GeometryPolicyResolution> | void;
  /** The catalog handed to the binder (default: the shipped catalog). */
  readonly catalog?: GeometryPolicyCatalog;
  /** The ORIGINAL request handed to the binder (default: the request the chain's authentic resolution was produced from). */
  readonly resolutionRequest?: GeometryPolicyResolutionRequest;
  /**
   * RSP-6G-E CORR3: the prepared bounds the D builder authors the recipe's Reference View Rig from (default: the chain source's real bounds). Setting it makes the
   * recipe carry the canonical rig of OTHER bounds than the request the binder authenticates (unless `resolutionRequest` carries the same bounds).
   */
  readonly recipeBounds?: GeometryReferenceRigBounds;
  /**
   * RSP-6G-E CORR3: receives a writable deep COPY of every `referenceViews` array the REAL D builder authored (the simplify operation's validation, or the
   * precision-only anchor's); edits it in place (or returns a replacement). The recipe is re-created from the edited operations, so what the parsers and the binder
   * see is a recipe whose rig is NOT the canonical one.
   */
  readonly tamperReferenceViews?: (views: ChainReferenceViewJson[]) => ChainReferenceViewJson[] | void;
}

/** One reference view exactly as it sits in a recipe's JSON (writable, for the CORR3 rig-tamper builders). */
export interface ChainReferenceViewJson {
  viewId: string;
  clipFromPreparedPosition: number[];
  rasterWidth: number;
  rasterHeight: number;
}

function forEachReferenceViewsHolder(value: unknown, visit: (holder: Record<string, unknown>) => void): void {
  if (Array.isArray(value)) {
    for (const item of value) forEachReferenceViewsHolder(item, visit);
    return;
  }
  if (typeof value === "object" && value !== null) {
    const record = value as Record<string, unknown>;
    if (Array.isArray(record.referenceViews)) visit(record);
    for (const inner of Object.values(record)) forEachReferenceViewsHolder(inner, visit);
  }
}

/** Re-creates the operations with every `referenceViews` array replaced by what `tamper` makes of a writable deep copy (nothing else changes). */
function tamperOperationsReferenceViews(operations: readonly RecipeOperation[], tamper: (views: ChainReferenceViewJson[]) => ChainReferenceViewJson[] | void): RecipeOperation[] {
  let tampered = 0;
  const out = operations.map((operation) => {
    const parameters = structuredClone(operation.parameters) as unknown;
    forEachReferenceViewsHolder(parameters, (holder) => {
      const copy = structuredClone(holder.referenceViews) as ChainReferenceViewJson[];
      holder.referenceViews = tamper(copy) ?? copy;
      tampered += 1;
    });
    return createRecipeOperation({ operationId: operation.operationId, operationType: operation.operationType, enabled: operation.enabled, parameters: parameters as JsonValue });
  });
  if (tampered === 0) fail("tamperReferenceViews found no `referenceViews` array in the recipe's operations");
  return out;
}

export interface ForgedCatalogChainTier {
  readonly tier: CandidateLadderTier;
  /** The forged resolution exactly as supplied to the binder (a plain, unfrozen copy). */
  readonly resolution: GeometryPolicyResolution;
  /** The DF-1 record derived from the FORGED resolution's target policy (re-resolved against the real preparation only when the policy was forged). */
  readonly record: GeometryTargetResolutionRecord;
  /** What the D builder authored from the FORGED resolution: a recipe that is a faithful match for it. */
  readonly built: CatalogChainBuiltTier;
  readonly resolvedRecipe: ResolvedRecipe | undefined;
  readonly recipeInput: GeometryCatalogBindingRecipeInput | undefined;
  /** CORR1's recipe-against-resolution proof ALONE (no D authority): what the pre-CORR2 binder would have decided for these inputs. */
  readonly corr1Proof: GeometryRecipeProofOutcome;
  /** The public CORR2 binder over the same inputs (the supplied catalog and ORIGINAL request). */
  readonly bound: GeometryCatalogCandidateBindingOutcome;
}

/**
 * The strongest honest forgery of the CORR1 trust gap, built end to end: a resolution that keeps the REAL catalog version, status label, evidence digest, parameter
 * ids and statuses but carries changed OUTPUT-RELEVANT values; the DF-1 record the forged target policy implies; the ACTUAL recipe the D builder authors from the
 * forged resolution; and then (a) CORR1's recipe proof alone and (b) the public binder over the ORIGINAL request. A forgery the D builder cannot author a recipe for
 * is a fixture defect (throws): the point of every forgery here is that a MATCHING recipe exists.
 */
export async function buildForgedCatalogChainTier(input: BuildForgedCatalogChainTierInput): Promise<ForgedCatalogChainTier> {
  const { chain, tier } = input;
  const copy = structuredClone(chain.resolution) as ForgeableData<GeometryPolicyResolution>;
  const returned = input.forge?.(copy);
  const forged = (returned ?? copy) as unknown as GeometryPolicyResolution;

  const source = sourceOf(chain.sourceKind);
  const authenticPolicy = JSON.stringify(chain.resolution.targetResolutionPolicy);
  const record =
    JSON.stringify(forged.targetResolutionPolicy) === authenticPolicy
      ? chain.tiers[tier].record
      : (await resolveChainDf1Records(chain.context, source, chain.geometryAnalysisIdentity, forged.targetResolutionPolicy)).recordsByTier[tier];

  const built = buildGeometryCalibratedTierRecipeOperations({
    resolution: forged,
    tier,
    targetRecord: record,
    preparedBounds: input.recipeBounds ?? source.bounds,
    rasterBudget: CATALOG_CHAIN_RASTER_BUDGET,
    operationIdPrefix: `${tierOperationIdPrefix(tier)}-forged`,
  });
  if (built.kind === "INVALID_INPUT") fail(`the D builder cannot author a recipe from the forged resolution (${built.code}: ${built.reason}): this is not a usable forgery`);
  let resolvedRecipe: ResolvedRecipe | undefined;
  let recipeInput: GeometryCatalogBindingRecipeInput | undefined;
  if (built.kind !== "NO_TRANSFORM_CANDIDATE") {
    const operations = input.tamperReferenceViews === undefined ? built.operations : tamperOperationsReferenceViews(built.operations, input.tamperReferenceViews);
    resolvedRecipe = resolveCatalogChainRecipe(operations, `${chain.sourceKind.toLowerCase()}-${tier.toLowerCase()}-forged`);
    recipeInput = { resolvedRecipe, toolchainIdentity: chain.toolchainIdentity, toolchainManifest: chain.toolchainManifest, geometryAnalysisIdentity: chain.geometryAnalysisIdentity };
  }
  const recipePart = recipeInput === undefined ? {} : { recipe: recipeInput };
  // CORR3: the proof is made against the SAME prepared bounds the binder authenticates (the request handed to it), so the two decisions are comparable.
  const bindingRequest = input.resolutionRequest ?? chain.resolutionRequest;
  const corr1Proof = proveGeometryCandidateRecipeAgainstResolution({ resolution: forged, record, preparedBounds: bindingRequest.preparedBounds, ...recipePart });
  const bound = bindGeometryCandidateToCatalogResolution({
    catalog: input.catalog ?? CATALOG_CHAIN_CATALOG,
    resolutionRequest: bindingRequest,
    resolution: forged,
    record,
    ...recipePart,
  });
  return { tier, resolution: forged, record, built, resolvedRecipe, recipeInput, corr1Proof, bound };
}

// ---------------------------------------------------------------------------
// real worker runs
// ---------------------------------------------------------------------------

/** A fresh base payload of the chain's source for a ladder run (a fresh copy per call, so a test can digest it before and after a run). */
export function catalogChainLadderBasePayload(chain: CatalogChain, expectedPreparedBasis: GeometryCandidateExpectedPreparedBasisWire = chain.expectedPreparedBasis): CandidateLadderBasePayload {
  const source = sourceOf(chain.sourceKind);
  return {
    format: "gltf",
    gltfJson: source.gltf.gltfJson,
    resourceMap: source.gltf.resourceMap,
    primitiveLocator: { meshIndex: 0, primitiveIndex: 0 },
    maxTriangleCountForDeepAnalysis: 1_000_000,
    applyAutoSafeRepairs: true,
    translationEligibility: { identity: chain.geometryAnalysisIdentity, eligibility: { status: "ELIGIBLE", reasons: [] } },
    domainResourceBudget: CANDIDATE_BUDGET,
    preservationResourceBudget: PRESERVATION_RESOURCE_BUDGET,
    expectedPreparedBasis,
  };
}

/** The ladder fixture of a chain whose three tiers are all simplification tiers (parsed by the REAL parsers, assembled by the REAL assembler). */
export function buildCatalogChainLadderFixture(chain: CatalogChain, expectedPreparedBasis: GeometryCandidateExpectedPreparedBasisWire = chain.expectedPreparedBasis): PolicyFixtureLadder {
  const recipes = new Map<CandidateLadderTier, ResolvedRecipe>();
  const bindings = {} as Record<CandidateLadderTier, GeometryPrecisionRecipeBinding>;
  const intents = POLICY_FIXTURE_TIERS.map((tier) => {
    const entry = chain.tiers[tier];
    if (entry.built.kind !== "SIMPLIFICATION_TIER" || entry.recipeInput === undefined || entry.resolvedRecipe === undefined) {
      fail(`tier ${tier} of ${JSON.stringify(chain.context)} is ${entry.built.kind}, not a simplification tier: no ladder exists for this context over this source`);
    }
    const parsed = parseCandidateLadderTierIntent(entry.recipeInput);
    if (parsed.kind !== "PARSED") fail(`tier ${tier} did not parse: ${parsed.kind}: ${parsed.reason}`);
    const binding = parseGeometryPrecisionRecipeBinding(entry.recipeInput);
    if (binding.kind !== "BOUND") fail(`tier ${tier} precision binding did not bind: ${binding.kind}`);
    recipes.set(tier, entry.resolvedRecipe);
    bindings[tier] = binding.binding;
    return parsed.tierIntent;
  });
  const assembly = assembleCandidateLadder(intents);
  if (assembly.kind !== "ASSEMBLED") fail(`the ladder did not assemble for ${JSON.stringify(chain.context)}: ${assembly.kind}`);
  return {
    ladder: assembly.ladder,
    basePayload: catalogChainLadderBasePayload(chain, expectedPreparedBasis),
    bindings,
    preservation: true,
    recipes,
    geometryAnalysisIdentity: chain.geometryAnalysisIdentity,
  };
}

export interface CatalogChainLadderRun extends PolicyFixtureCapturingRun {
  readonly fixture: PolicyFixtureLadder;
}

/** Runs the REAL ladder worker over the chain's recipes (the base payload carries the exact prepared basis DF-1 resolved against unless overridden). */
export async function runCatalogChainLadder(chain: CatalogChain, expectedPreparedBasis?: GeometryCandidateExpectedPreparedBasisWire): Promise<CatalogChainLadderRun> {
  const fixture = buildCatalogChainLadderFixture(chain, expectedPreparedBasis);
  const run = await runPolicyFixtureLadder(fixture);
  return { ...run, fixture };
}

export interface CatalogChainPrecisionOnlyRun {
  readonly outcome: GeometryPrecisionOnlyJobOutcome;
  readonly tierIntent: PrecisionOnlyTierIntent;
  readonly basePayload: GeometryPrecisionOnlyBasePayload;
  /** The payloads actually dispatched to the worker. */
  readonly dispatched: Record<string, unknown>[];
}

/** Runs the REAL precision-only worker for one tier whose D recipe is a precision-only tier. */
export async function runCatalogChainPrecisionOnly(chain: CatalogChain, tier: CandidateLadderTier = "Conservative", expectedPreparedBasis: GeometryCandidateExpectedPreparedBasisWire = chain.expectedPreparedBasis): Promise<CatalogChainPrecisionOnlyRun> {
  const entry = chain.tiers[tier];
  if (entry.built.kind !== "PRECISION_ONLY_TIER" || entry.recipeInput === undefined) {
    fail(`tier ${tier} of ${JSON.stringify(chain.context)} is ${entry.built.kind}, not a precision-only tier`);
  }
  const parsed = parsePrecisionOnlyTierIntent(entry.recipeInput);
  if (parsed.kind !== "PARSED") fail(`the precision-only tier did not parse: ${parsed.kind}: ${parsed.reason}`);
  const source = sourceOf(chain.sourceKind);
  const basePayload: GeometryPrecisionOnlyBasePayload = {
    format: "gltf",
    gltfJson: source.gltf.gltfJson,
    resourceMap: source.gltf.resourceMap,
    primitiveLocator: { meshIndex: 0, primitiveIndex: 0 },
    maxTriangleCountForDeepAnalysis: 1_000_000,
    applyAutoSafeRepairs: true,
    translationEligibility: { identity: chain.geometryAnalysisIdentity, eligibility: { status: "ELIGIBLE", reasons: [] } },
    domainResourceBudget: CANDIDATE_BUDGET,
    preservationResourceBudget: PRESERVATION_RESOURCE_BUDGET,
    expectedPreparedBasis,
  };
  const runner = new ProcessingJobRunner(createGeometryCandidateOnlyTrustedWorkerEntrypoints());
  const dispatched: Record<string, unknown>[] = [];
  const original = runner.startJob.bind(runner);
  runner.startJob = (startOptions) => {
    if (startOptions.workerEntrypoint !== GEOMETRY_CANDIDATE_WORKER_ENTRYPOINT) fail("unexpected worker entrypoint");
    dispatched.push(startOptions.payload as Record<string, unknown>);
    return original(startOptions);
  };
  const handle = startGeometryPrecisionOnlyCandidateJob({
    runner,
    tierIntent: parsed.tierIntent,
    basePayload,
    execution: { basisResourceBudget: BASIS_BUDGET, quantizationResourceBudget: QUANTIZATION_BUDGET, applyToDocument: false, attributeResourceBudget: POLICY_FIXTURE_ATTRIBUTE_BUDGET },
    toolchainManifest: chain.toolchainManifest,
    timeoutMs: GENEROUS_TIMEOUT_MS,
  });
  const outcome = await handle.outcome;
  return { outcome, tierIntent: parsed.tierIntent, basePayload, dispatched };
}
