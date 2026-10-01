/**
 * RSP-6G-C (C6): recipe / policy assembly for the harness `--policy-mechanics`
 * mode.
 *
 * Everything here is a thin wrapper over the REAL production mechanics RSP-6G-C
 * added: the Geometry Preservation Reference View Rig
 * (`buildGeometryReferenceRig`), the full-coverage gate-policy builder
 * (`buildFullCoverageGatePolicy`), the DF-1 exact-preparation target resolver
 * (`resolveGeometryTargetsFromExactPreparation`) and the precision-only tier
 * parser/job (`parsePrecisionOnlyTierIntent` /
 * `startGeometryPrecisionOnlyCandidateJob`). Nothing is re-implemented and no
 * production behavior is changed; the harness never constructs a tier intent by
 * hand (they come out of the trusted parsers).
 *
 * EVERY NUMBER IN THIS MODULE IS TEST-ONLY: raster sizes, the thin-part policy,
 * the retention tables, the attribute grid, the position-step fraction and both
 * gate-limit profiles exist only so the mechanics can be exercised. None is a
 * product default, a tier, a calibrated limit or a recommendation (RSP-6G-D owns
 * calibration). Role and relevance are EXPLICIT test labels; nothing here detects
 * them.
 */
import type { HarnessExecutionBudgets } from "./budgets.ts";
import { deriveBudgets, type AssetCounts } from "./budgets.ts";
import { attributeOperation, cleanupOperation, contracts, geometry, intake, precisionOperation, projectDomain, simplifyOperation, translationCore } from "./built-packages.ts";
import type { processingJobs } from "./built-packages.ts";
import type { BuiltSource } from "./gltf-source.ts";
import { harnessAttributeResourceBudget } from "./jobs.ts";
import {
  HARNESS_PRECISION_INTENT_LABEL,
  HarnessSetupError,
  LADDER_TIER_SLOTS,
  buildAnalysisIdentity,
  idToken,
  type AttributeRequest,
  type HarnessToolchain,
  type PrimitiveTarget,
  type SourceGraphInput,
  type TierRequest,
} from "./recipes.ts";

/** Constant run id embedded in every policy-mechanics recipe id, so two runs are comparable. */
export const POLICY_MECHANICS_RUN_ID = "rsp6gc" as const;

/** TEST-ONLY explicit labels: the harness never detects a role or a relevance. */
export const POLICY_MECHANICS_ROLE: geometry.GeometryAssetRole = "STATIC_PROP";
export const POLICY_MECHANICS_RELEVANCE: geometry.GeometryRelevanceHint = "MID_VIEW";

/** TEST-ONLY relevance -> raster-size table handed to the rig (a smaller raster stands in for "farther"). */
export const POLICY_MECHANICS_RASTER_POLICY: geometry.GeometryReferenceRigRasterPolicy = {
  closeView: { width: 64, height: 64 },
  midView: { width: 48, height: 48 },
  distant: { width: 32, height: 32 },
};

/** TEST-ONLY thin-part policy in raster pixels. */
export const POLICY_MECHANICS_THIN_PART_POLICY = { thinRegionMaxDistancePixels: 2, minimumLostThinPixelsToFlag: 1 } as const;

/** TEST-ONLY DF-1 retention table (Conservative >= Balanced >= Aggressive for every relevance; close >= mid >= distant). */
export const POLICY_MECHANICS_RETENTION_POLICY: geometry.GeometryTargetResolutionPolicy = {
  policyInputIdentity: "rsp6gc.harness.test-only-retention.v1",
  retentionByTier: {
    Conservative: { closeView: 0.75, midView: 0.6, distant: 0.5 },
    Balanced: { closeView: 0.5, midView: 0.4, distant: 0.3 },
    Aggressive: { closeView: 0.25, midView: 0.2, distant: 0.1 },
  },
};

/** TEST-ONLY DF-1 retention table that asks for no reduction at all (every fraction 1): every tier resolves to NO_REDUCTION_NEEDED. */
export const POLICY_MECHANICS_NO_REDUCTION_POLICY: geometry.GeometryTargetResolutionPolicy = {
  policyInputIdentity: "rsp6gc.harness.test-only-no-reduction.v1",
  retentionByTier: {
    Conservative: { closeView: 1, midView: 1, distant: 1 },
    Balanced: { closeView: 1, midView: 1, distant: 1 },
    Aggressive: { closeView: 1, midView: 1, distant: 1 },
  },
};

/** TEST-ONLY attribute-quantization grid per ladder slot (Conservative, Balanced, Aggressive). */
export const POLICY_MECHANICS_ATTRIBUTE_GRID = { normalLevels: [256, 32, 8], texcoordSteps: [1 / 1024, 1 / 64, 1 / 8] } as const;

/** TEST-ONLY absolute position step as a fraction of the primitive's bounds diagonal. */
export const POLICY_MECHANICS_POSITION_STEP_DIAGONAL_FRACTION = 1 / 128;

/** TEST-ONLY `maxReferenceViewCount` the C mode needs (the governed rig has 10 views; the RSP-6G-A harness budget caps at 8). */
export const POLICY_MECHANICS_MAX_REFERENCE_VIEW_COUNT = 16 as const;

/** Budgets for one asset: the harness-derived ones, with the preservation view-count cap raised for the governed rig (a harness input, not a product default). */
export function policyMechanicsBudgets(counts: AssetCounts): HarnessExecutionBudgets {
  const base = deriveBudgets(counts);
  return { ...base, preservation: { ...base.preservation, maxReferenceViewCount: POLICY_MECHANICS_MAX_REFERENCE_VIEW_COUNT } };
}

// ---------------------------------------------------------------------------
// Governed rig
// ---------------------------------------------------------------------------

export function buildPolicyMechanicsRig(input: {
  readonly bounds: geometry.GeometryReferenceRigBounds;
  readonly relevance: geometry.GeometryRelevanceHint;
  readonly role?: geometry.GeometryAssetRole;
  readonly budgets: HarnessExecutionBudgets;
}): geometry.GeometryReferenceRig {
  const { budgets } = input;
  const outcome = geometry.buildGeometryReferenceRig({
    bounds: input.bounds,
    rasterPolicy: POLICY_MECHANICS_RASTER_POLICY,
    relevance: input.relevance,
    role: input.role ?? POLICY_MECHANICS_ROLE,
    rasterBudget: {
      maxReferenceViewCount: budgets.preservation.maxReferenceViewCount,
      maxRasterWidth: budgets.preservation.maxRasterWidth,
      maxRasterHeight: budgets.preservation.maxRasterHeight,
      maxTotalRasterPixels: budgets.preservation.maxTotalRasterPixels,
    },
  });
  if (outcome.kind !== "BUILT") {
    throw new HarnessSetupError(`governed reference rig did not build: ${outcome.kind}: ${"reason" in outcome ? outcome.reason : ""}`);
  }
  return outcome.rig;
}

// ---------------------------------------------------------------------------
// Full-coverage gate policy (TEST-ONLY limit profiles)
// ---------------------------------------------------------------------------

export const LIMIT_PROFILES = ["LOOSE", "MODERATE", "STRICT"] as const;
export type LimitProfile = (typeof LIMIT_PROFILES)[number];

export type GateCoverageKind = geometry.GeometryPreservationGateCoverageKind;

/**
 * TEST-ONLY gate limits. None of the three profiles is a product tolerance, a tier, a calibrated limit or a recommendation.
 *
 * - `LOOSE` can never be violated by a finite measurement (ratios at 1, the normal deviation at pi, counts at one million): it exists to prove every
 *   required dimension is MEASURED and to show a READY standing.
 * - `STRICT` uses near-zero tolerances: it exists to prove the gate actually fires per dimension.
 * - `MODERATE` uses FINITE limits that real candidates can both pass and violate: it exists so the orientation-flip / sliver gap probe is not vacuous
 *   (`STRICT` is violated by every tier on the 48x48 raster-edge thin-region noise, so it can never show a tier that passes). The thin-region limit is
 *   deliberately loose because the thin-region component count is dominated by raster-edge noise at these raster sizes (see the thin-sum column);
 *   the structural count dimensions stay at zero so a passing tier is "no introduced / collapsed / missing structural damage".
 */
export function testOnlyGateConstraint(kind: GateCoverageKind, profile: LimitProfile): { readonly limit: number; readonly onViolation: "REVIEW_REQUIRED" } {
  if (profile === "STRICT") {
    if (kind === "SILHOUETTE_XOR_OVER_UNION" || kind === "LOST_SILHOUETTE_RATIO" || kind === "NORMAL_QUANTIZATION_DEVIATION") return { limit: 0.02, onViolation: "REVIEW_REQUIRED" };
    return { limit: 0, onViolation: "REVIEW_REQUIRED" };
  }
  if (profile === "MODERATE") {
    if (kind === "SILHOUETTE_XOR_OVER_UNION" || kind === "LOST_SILHOUETTE_RATIO" || kind === "NORMAL_QUANTIZATION_DEVIATION") return { limit: 0.05, onViolation: "REVIEW_REQUIRED" };
    if (kind === "THIN_REGION_COMPONENTS") return { limit: 400, onViolation: "REVIEW_REQUIRED" };
    return { limit: 0, onViolation: "REVIEW_REQUIRED" };
  }
  if (kind === "SILHOUETTE_XOR_OVER_UNION" || kind === "LOST_SILHOUETTE_RATIO") return { limit: 1, onViolation: "REVIEW_REQUIRED" };
  if (kind === "NORMAL_QUANTIZATION_DEVIATION") return { limit: Math.PI, onViolation: "REVIEW_REQUIRED" };
  return { limit: 1_000_000, onViolation: "REVIEW_REQUIRED" };
}

export type GatePolicyJson = { readonly [key: string]: projectDomain.JsonValue };

export interface PolicyMechanicsGatePolicy {
  readonly gatePolicy: GatePolicyJson;
  readonly requiredKinds: readonly GateCoverageKind[];
  readonly limitProfile: LimitProfile;
}

/** Builds the full-coverage gate policy for one tier shape with the REAL production builder. */
export function buildPolicyMechanicsGatePolicy(input: {
  readonly attributeQuantizationRequested: { readonly normal: boolean; readonly texcoord: boolean };
  readonly referenceViewCount: number;
  readonly limitProfile: LimitProfile;
  readonly incompleteEvidenceAction?: geometry.FullCoverageIncompleteEvidenceAction;
}): PolicyMechanicsGatePolicy {
  const tier = { protectUvSeams: true, referenceViewCount: input.referenceViewCount, thinPartPolicyPresent: true, attributeQuantizationRequested: input.attributeQuantizationRequested };
  const constraints: geometry.FullCoverageConstraintValues = {};
  for (const kind of geometry.findRequiredGateCoverageKinds(tier)) {
    constraints[kind] = testOnlyGateConstraint(kind, input.limitProfile);
  }
  const outcome = geometry.buildFullCoverageGatePolicy({ tier, constraints, incompleteEvidenceAction: input.incompleteEvidenceAction ?? "REVIEW_REQUIRED" });
  if (outcome.kind !== "BUILT") {
    throw new HarnessSetupError(`full-coverage gate policy did not build: ${outcome.code}: ${outcome.reason}`);
  }
  return { gatePolicy: JSON.parse(JSON.stringify(outcome.gatePolicy)) as GatePolicyJson, requiredKinds: outcome.requiredKinds, limitProfile: input.limitProfile };
}

// ---------------------------------------------------------------------------
// Simplification ladder tiers
// ---------------------------------------------------------------------------

export interface PolicyMechanicsAttributeRequest {
  readonly normal: boolean;
  readonly texcoord: boolean;
}

export interface PolicyMechanicsLadderInput {
  /** Absolute target per slot (Conservative, Balanced, Aggressive), resolved by DF-1 from the exact prepared basis. */
  readonly targets: readonly [number, number, number];
  readonly rig: geometry.GeometryReferenceRig;
  readonly gate: PolicyMechanicsGatePolicy;
  readonly attributes: PolicyMechanicsAttributeRequest;
  /** Absolute position-quantization step; omit for no position request beyond what attributes imply. */
  readonly precisionStep?: number;
}

function attributeRequestForSlot(slot: number, attributes: PolicyMechanicsAttributeRequest): AttributeRequest | undefined {
  if (!attributes.normal && !attributes.texcoord) return undefined;
  const levels = POLICY_MECHANICS_ATTRIBUTE_GRID.normalLevels[slot];
  const step = POLICY_MECHANICS_ATTRIBUTE_GRID.texcoordSteps[slot];
  if (levels === undefined || step === undefined) throw new RangeError(`no attribute grid value for slot ${String(slot)}`);
  return {
    ...(attributes.normal ? { normalLevels: levels } : {}),
    ...(attributes.texcoord ? { texcoord: { step, sets: [0] } } : {}),
  };
}

/** Three simplification tiers with UV-seam protection, the governed rig's views, a thin-part policy and the full-coverage gate policy. */
export function buildPolicyMechanicsTierRequests(input: PolicyMechanicsLadderInput): readonly [TierRequest, TierRequest, TierRequest] {
  const tiers = LADDER_TIER_SLOTS.map((tier, slot): TierRequest => {
    const target = input.targets[slot];
    if (target === undefined) throw new RangeError(`no target for slot ${String(slot)}`);
    const attributes = attributeRequestForSlot(slot, input.attributes);
    return {
      tier,
      targetTriangleCount: target,
      targetError: 1,
      preservationSimplification: { mode: "BASELINE", protectPrimitiveBorders: false, protectUvSeams: true, attributeWeights: [], fallback: "NONE" },
      preservationValidation: {
        referenceViews: input.rig.views,
        thinPartPolicy: POLICY_MECHANICS_THIN_PART_POLICY,
        gatePolicy: input.gate.gatePolicy,
      },
      ...(input.precisionStep === undefined ? {} : { precisionStep: input.precisionStep }),
      ...(attributes === undefined ? {} : { attributes }),
    };
  });
  const [first, second, third] = tiers;
  if (first === undefined || second === undefined || third === undefined) throw new RangeError("ladder needs exactly three tiers");
  return [first, second, third];
}

// ---------------------------------------------------------------------------
// Precision-only tier (DI-1)
// ---------------------------------------------------------------------------

export interface PrecisionOnlyHarnessSpec {
  /** Absolute position step; absent means an explicit no-op position half (policy NONE). */
  readonly positionStep?: number;
  readonly normalLevels?: number;
  readonly texcoordStep?: number;
}

function precisionOnlyOperations(input: {
  readonly token: string;
  readonly runId: string;
  readonly spec: PrecisionOnlyHarnessSpec;
  readonly rig: geometry.GeometryReferenceRig;
  readonly gatePolicy: GatePolicyJson;
}): readonly ReturnType<typeof projectDomain.createRecipeOperation>[] {
  const { token, runId, spec, rig, gatePolicy } = input;
  const position = projectDomain.createRecipeOperation({
    operationId: contracts.createRecipeOperationId(`op-${token}-${idToken(runId)}-po-position`),
    operationType: precisionOperation.QUANTIZE_GEOMETRY_POSITIONS_OPERATION_TYPE,
    enabled: true,
    parameters: {
      geometryPrecisionIntent: HARNESS_PRECISION_INTENT_LABEL,
      position: spec.positionStep === undefined ? { policy: "NONE" } : { policy: "QUANTIZE", step: spec.positionStep },
      preservation: {
        evidence: { protectUvSeams: true },
        validation: {
          referenceViews: rig.views.map((view) => ({ viewId: view.viewId, clipFromPreparedPosition: [...view.clipFromPreparedPosition], rasterWidth: view.rasterWidth, rasterHeight: view.rasterHeight })),
          thinPartPolicy: { ...POLICY_MECHANICS_THIN_PART_POLICY },
          gatePolicy: { ...gatePolicy },
        },
      },
    },
  });
  if (spec.normalLevels === undefined && spec.texcoordStep === undefined) return [position];
  const attributeParameters: { [key: string]: projectDomain.JsonValue } = { geometryPrecisionIntent: HARNESS_PRECISION_INTENT_LABEL };
  if (spec.normalLevels !== undefined) attributeParameters.normal = { policy: "QUANTIZE", levels: spec.normalLevels };
  if (spec.texcoordStep !== undefined) attributeParameters.texcoord = { policy: "QUANTIZE", step: spec.texcoordStep, sets: [0] };
  return [
    position,
    projectDomain.createRecipeOperation({
      operationId: contracts.createRecipeOperationId(`op-${token}-${idToken(runId)}-po-attributes`),
      operationType: attributeOperation.QUANTIZE_GEOMETRY_ATTRIBUTES_OPERATION_TYPE,
      enabled: true,
      parameters: attributeParameters,
    }),
  ];
}

/**
 * The precision-only tier's REAL resolved recipe: no `SimplifyMesh`, one Stage-40 position operation carrying the closed `preservation` anchor, and an
 * optional attribute operation. The source graph is built exactly like the ladder harness builds it, so the analysis identity lines up with inspection.
 */
export function buildPrecisionOnlyHarnessRecipe(input: {
  readonly source: SourceGraphInput;
  readonly runId: string;
  readonly spec: PrecisionOnlyHarnessSpec;
  readonly rig: geometry.GeometryReferenceRig;
  readonly gatePolicy: GatePolicyJson;
}): translationCore.ResolvedRecipe {
  const token = idToken(input.source.assetId);
  const sourceGraphId = contracts.createSourceGraphId(`graph-${token}`);
  const sourceAssetId = contracts.createSourceAssetId(`asset-${token}`);
  const rootResourceId = contracts.createSourceResourceId(`res-root-${token}`);
  const graph = projectDomain.createSourceResourceGraph({
    sourceGraphId,
    rootResourceId,
    resources: [projectDomain.createResolvedResourceEntry({ sourceResourceId: rootResourceId, referencePath: "source.gltf", state: "RESOLVED", sourceAssetId, contentHash: `sha256:${input.source.sourceDigest}` })],
  });
  const recipe = projectDomain.createRecipe({
    recipeId: contracts.createRecipeId(`recipe-${token}-${idToken(input.runId)}-precision-only`),
    schemaVersion: contracts.createSchemaVersion(1, 0, 0),
    name: `RSP-6G-C harness precision-only recipe ${input.source.assetId} ${input.runId}`,
    sourceId: sourceAssetId,
    sourceGraphId,
    profileComposition: projectDomain.createProfileComposition({ aestheticProfileRef: contracts.createProfileId("rsp.aesthetic.brutalist-psx-raw"), genrePolicyRefs: [] }),
    operations: [...precisionOnlyOperations({ token, runId: input.runId, spec: input.spec, rig: input.rig, gatePolicy: input.gatePolicy })],
  });
  return translationCore.resolveRecipe({
    recipe,
    sourceGraph: graph,
    contentSelector: { kind: "WHOLE_SOURCE" },
    operationClassificationRegistry: translationCore.createOperationClassificationRegistry([
      [simplifyOperation.SIMPLIFY_MESH_OPERATION_TYPE, "BAKED_ASSET_OPERATION"],
      [precisionOperation.QUANTIZE_GEOMETRY_POSITIONS_OPERATION_TYPE, "BAKED_ASSET_OPERATION"],
      [cleanupOperation.ASSET_SAFE_CLEANUP_OPERATION_TYPE, "BAKED_ASSET_OPERATION"],
      [attributeOperation.QUANTIZE_GEOMETRY_ATTRIBUTES_OPERATION_TYPE, "BAKED_ASSET_OPERATION"],
    ]),
  });
}

export interface ParsedPrecisionOnlyTier {
  readonly resolvedRecipe: translationCore.ResolvedRecipe;
  readonly identity: geometry.GeometryAnalysisIdentity;
  readonly tierIntent: intake.PrecisionOnlyTierIntent;
}

/** Builds the precision-only recipe and runs the REAL trusted parser on it; any refusal is a harness setup error (the honest refusals are proven by the intake tests). */
export function parsePrecisionOnlyHarnessTier(input: {
  readonly source: SourceGraphInput;
  readonly runId: string;
  readonly target: PrimitiveTarget;
  readonly spec: PrecisionOnlyHarnessSpec;
  readonly rig: geometry.GeometryReferenceRig;
  readonly gatePolicy: GatePolicyJson;
  readonly toolchain: HarnessToolchain;
}): ParsedPrecisionOnlyTier {
  const resolvedRecipe = buildPrecisionOnlyHarnessRecipe(input);
  const identity = buildAnalysisIdentity(resolvedRecipe, input.target);
  const outcome = intake.parsePrecisionOnlyTierIntent({ resolvedRecipe, toolchainIdentity: input.toolchain.identity, toolchainManifest: input.toolchain.manifest, geometryAnalysisIdentity: identity });
  if (outcome.kind !== "PARSED") {
    throw new HarnessSetupError(`precision-only tier did not parse: ${outcome.kind}: ${outcome.reason}`);
  }
  return { resolvedRecipe, identity, tierIntent: outcome.tierIntent };
}

export interface PrecisionOnlyRunInput {
  readonly runner: processingJobs.ProcessingJobRunner;
  readonly source: Pick<BuiltSource, "gltfJson" | "resourceMap">;
  readonly target: PrimitiveTarget;
  readonly parsed: ParsedPrecisionOnlyTier;
  readonly toolchain: HarnessToolchain;
  readonly eligibility: geometry.GeometryPreparationTranslationEligibilityEvidence | undefined;
  readonly budgets: HarnessExecutionBudgets;
  readonly hasAttributes: boolean;
  /** DF-1: the exact prepared basis this tier's (absent) target was resolved against. */
  readonly expectedPreparedBasis?: { readonly preparedTriangleCount: number };
}

/** Dispatches the REAL precision-only job (real worker thread). */
export async function runPrecisionOnlyTier(input: PrecisionOnlyRunInput): Promise<intake.GeometryPrecisionOnlyJobOutcome> {
  const { budgets } = input;
  const basePayload: intake.GeometryPrecisionOnlyBasePayload = {
    format: "gltf",
    gltfJson: input.source.gltfJson,
    resourceMap: input.source.resourceMap,
    primitiveLocator: { meshIndex: input.target.meshIndex, primitiveIndex: input.target.primitiveIndex },
    maxTriangleCountForDeepAnalysis: budgets.deepAnalysis.maxTriangleCountForDeepTopologyAnalysis,
    applyAutoSafeRepairs: true,
    ...(input.eligibility === undefined ? {} : { translationEligibility: { identity: input.parsed.identity, eligibility: input.eligibility.eligibility } }),
    domainResourceBudget: budgets.domain,
    preservationResourceBudget: budgets.preservation,
    ...(input.expectedPreparedBasis === undefined ? {} : { expectedPreparedBasis: { preparedTriangleCount: input.expectedPreparedBasis.preparedTriangleCount } }),
  };
  const handle = intake.startGeometryPrecisionOnlyCandidateJob({
    runner: input.runner,
    tierIntent: input.parsed.tierIntent,
    basePayload,
    execution: {
      basisResourceBudget: budgets.basis,
      quantizationResourceBudget: budgets.quantization,
      applyToDocument: false,
      ...(input.hasAttributes ? { attributeResourceBudget: harnessAttributeResourceBudget(budgets) } : {}),
    },
    toolchainManifest: input.toolchain.manifest,
    timeoutMs: budgets.timeoutMsPerJob,
  });
  return handle.outcome;
}
