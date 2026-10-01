/**
 * Recipe and ladder assembly for the RSP-6G-A harness.
 *
 * This is a thin, honest wrapper over the EXISTING production stack, in the
 * same order the RSP-6D/6F tests use it:
 *
 *   createRecipe -> resolveRecipe -> parseCandidateLadderTierIntent
 *                                 -> parseGeometryPrecisionRecipeBinding
 *   -> assembleCandidateLadder
 *
 * The harness never constructs a tier intent or a precision binding by
 * hand: both come out of the trusted parsers, so the production identity
 * chain (RecipeHash, ToolchainIdentity, LogicalOutputIdentity) and the
 * trusted-binding WeakSet check are exercised exactly as production will.
 *
 * Every parameter value the harness passes in comes from `grid.ts` (the
 * TEST-ONLY grid). Nothing here is a product default.
 */
import { assetSemantics, attributeOperation, cleanupOperation, contracts, geometry, inspection, intake, precisionAdapter, precisionOperation, processingIr, projectDomain, simplifyOperation, translationCore } from "./built-packages.ts";

export type LadderTier = geometry.CandidateLadderTier;

/** The three ladder slots, in canonical order. The names are the production ladder's slot names; the harness attaches NO product meaning to the numbers placed in them. */
export const LADDER_TIER_SLOTS: readonly LadderTier[] = ["Conservative", "Balanced", "Aggressive"];

export class HarnessSetupError extends Error {
  public constructor(message: string) {
    super(message);
    this.name = "HarnessSetupError";
  }
}

export interface PrimitiveTarget {
  readonly meshIndex: number;
  readonly primitiveIndex: number;
}

export interface PreservationSimplificationRequest {
  readonly mode: "BASELINE" | "ATTRIBUTE_AWARE";
  readonly protectPrimitiveBorders: boolean;
  readonly protectUvSeams: boolean;
  readonly attributeWeights: readonly { readonly semantic: string; readonly weight: number }[];
  readonly fallback: "NONE" | "PERMISSIVE_IF_TARGET_NOT_REACHED";
}

export interface PreservationValidationRequest {
  readonly referenceViews: readonly { readonly viewId: string; readonly clipFromPreparedPosition: readonly number[]; readonly rasterWidth: number; readonly rasterHeight: number }[];
  readonly thinPartPolicy?: { readonly thinRegionMaxDistancePixels: number; readonly minimumLostThinPixelsToFlag: number };
  /**
   * RSP-6G-A/B harness runs use an EMPTY gate policy: evidence is recorded, no tolerance is imposed. RSP-6G-C's policy-mechanics mode supplies a
   * full-coverage policy built by the production `buildFullCoverageGatePolicy` from TEST-ONLY limits (never a product default); the empty `{}` every
   * legacy caller passes is emitted byte-for-byte as before.
   */
  readonly gatePolicy: { readonly [key: string]: projectDomain.JsonValue };
}

export interface TierRequest {
  readonly tier: LadderTier;
  readonly targetTriangleCount: number;
  readonly targetError: number;
  readonly preservationSimplification?: PreservationSimplificationRequest;
  readonly preservationValidation?: PreservationValidationRequest;
  /** Absolute position-quantization step in mesh-local units; omit for no Geometry Precision request on this tier. */
  readonly precisionStep?: number;
  /**
   * RSP-6G-B1 (completeness mode only): adds an `AssetSafeCleanup` operation with empty parameters to this tier's recipe. Omitted by every RSP-6G-A
   * family, so a legacy recipe is unchanged.
   */
  readonly assetSafeCleanup?: true;
  /**
   * RSP-6G-B2 (completeness mode only): adds a `QuantizeGeometryAttributes` operation (TEST-ONLY absolute values) to this tier's recipe. The recipe rule
   * requires an enabled position operation beside it, so one is added automatically (policy NONE unless `precisionStep` is set). Omitted by every
   * RSP-6G-A family, so a legacy recipe is unchanged.
   */
  readonly attributes?: AttributeRequest;
}

/** TEST-ONLY absolute attribute-quantization values (never product numbers). At least one of the two members must be present. */
export interface AttributeRequest {
  readonly normalLevels?: number;
  readonly texcoord?: { readonly step: number; readonly sets: readonly number[] };
}

export interface HarnessToolchain {
  readonly manifest: processingIr.ToolchainManifest;
  readonly identity: ReturnType<typeof processingIr.computeToolchainIdentity>;
}

/**
 * One toolchain manifest admitting every capability a harness run can use:
 * the preservation-aware simplifier, the 6E evaluator, the 6F position
 * quantizer and basis resolver, and tangent regeneration. Admitting the
 * superset means every measured run is bound to the SAME ToolchainIdentity,
 * so identity comparisons across grid points are meaningful.
 */
export function buildHarnessToolchain(): HarnessToolchain {
  const capabilities = processingIr.createCapabilityManifest([
    { capability: simplifyOperation.SIMPLIFY_MESH_CAPABILITY, implementationVersion: geometry.STATIC_GEOMETRY_CANDIDATE_PRESERVATION_SIMPLIFIER_IMPLEMENTATION_VERSION, determinismClass: "LOGICALLY_DETERMINISTIC" },
    { capability: geometry.GEOMETRY_PRESERVATION_EVALUATION_CAPABILITY, implementationVersion: geometry.RSP6E_PRESERVATION_EVALUATOR_IMPLEMENTATION_VERSION, determinismClass: "LOGICALLY_DETERMINISTIC" },
    { capability: geometry.GEOMETRY_POSITION_QUANTIZATION_CAPABILITY, implementationVersion: geometry.RSP6F_POSITION_QUANTIZATION_IMPLEMENTATION_VERSION, determinismClass: "LOGICALLY_DETERMINISTIC" },
    { capability: precisionAdapter.GEOMETRY_PRECISION_BASIS_RESOLUTION_CAPABILITY, implementationVersion: precisionAdapter.GEOMETRY_PRECISION_BASIS_RESOLUTION_IMPLEMENTATION_VERSION, determinismClass: "LOGICALLY_DETERMINISTIC" },
    { capability: geometry.TANGENT_REGENERATION_CAPABILITY, implementationVersion: geometry.TANGENT_REGENERATION_IMPLEMENTATION_VERSION, determinismClass: "LOGICALLY_DETERMINISTIC" },
  ]);
  const manifest: processingIr.ToolchainManifest = {
    prepEngineVersion: "prep-engine-rsp6ga-harness",
    processingPlannerImplementationVersion: processingIr.ASSET_TRANSLATION_PLAN_IMPLEMENTATION_VERSION,
    semanticNormalizationVersion: assetSemantics.ASSET_SEMANTICS_NORMALIZATION_VERSION,
    capabilities,
    technicalRepairs: processingIr.createTechnicalRepairRegistry([]),
  };
  return { manifest, identity: processingIr.computeToolchainIdentity(manifest) };
}

/**
 * RSP-6G-B completeness mode only: the RSP-6G-A harness toolchain PLUS the two
 * capabilities RSP-6G-B adds (asset-safe cleanup and static attribute
 * quantization). It is a SEPARATE builder on purpose: `buildHarnessToolchain`
 * (and therefore the `harnessToolchainIdentity` recorded in every RSP-6G-A
 * report) is byte-for-byte unchanged.
 */
export function buildCompletenessToolchain(): HarnessToolchain {
  const base = buildHarnessToolchain();
  const capabilities = processingIr.createCapabilityManifest([
    ...base.manifest.capabilities.values(),
    { capability: cleanupOperation.ASSET_SAFE_CLEANUP_OPERATION_CAPABILITY, implementationVersion: geometry.RSP6GB_ASSET_SAFE_CLEANUP_IMPLEMENTATION_VERSION, determinismClass: "LOGICALLY_DETERMINISTIC" },
    { capability: attributeOperation.QUANTIZE_GEOMETRY_ATTRIBUTES_CAPABILITY, implementationVersion: geometry.RSP6GB_ATTRIBUTE_QUANTIZER_IMPLEMENTATION_VERSION, determinismClass: "LOGICALLY_DETERMINISTIC" },
  ]);
  const manifest: processingIr.ToolchainManifest = { ...base.manifest, prepEngineVersion: "prep-engine-rsp6gb-completeness-harness", capabilities };
  return { manifest, identity: processingIr.computeToolchainIdentity(manifest) };
}

/**
 * RSP-6G-C policy-mechanics mode only: the completeness toolchain (which already carries the current, v3 preservation evaluator, the simplifier,
 * position and attribute quantization, the basis resolver, tangent regeneration and B1 cleanup) under its own `prepEngineVersion`. A SEPARATE
 * builder so `buildHarnessToolchain` and `buildCompletenessToolchain` stay unchanged. The rig version is NOT toolchain material (provenance only).
 */
export function buildPolicyMechanicsToolchain(): HarnessToolchain {
  const base = buildCompletenessToolchain();
  const manifest: processingIr.ToolchainManifest = { ...base.manifest, prepEngineVersion: "prep-engine-rsp6gc-policy-mechanics-harness" };
  return { manifest, identity: processingIr.computeToolchainIdentity(manifest) };
}

/** Identifier-safe token: lowercase letters, digits and hyphens only. */
export function idToken(text: string): string {
  return text.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
}

/** Fixed, neutral Geometry Precision intent label used for every harness recipe. It is a LABEL only: the absolute step is what the quantizer uses, and no calibration meaning attaches to this value. */
export const HARNESS_PRECISION_INTENT_LABEL = "PRECISION_MEDIUM" as const;

function tierSimplifyParameters(request: TierRequest): projectDomain.JsonValue {
  const base: { [key: string]: projectDomain.JsonValue } = {
    ladderTier: request.tier,
    targetTriangleCount: request.targetTriangleCount,
    targetError: request.targetError,
  };
  if (request.preservationSimplification !== undefined || request.preservationValidation !== undefined) {
    const preservation: { [key: string]: projectDomain.JsonValue } = {};
    if (request.preservationSimplification !== undefined) {
      const s = request.preservationSimplification;
      preservation.simplification = {
        mode: s.mode,
        protectPrimitiveBorders: s.protectPrimitiveBorders,
        protectUvSeams: s.protectUvSeams,
        attributeWeights: s.attributeWeights.map((w) => ({ semantic: w.semantic, weight: w.weight })),
        fallback: s.fallback,
      };
    }
    if (request.preservationValidation !== undefined) {
      const v = request.preservationValidation;
      const validation: { [key: string]: projectDomain.JsonValue } = {
        referenceViews: v.referenceViews.map((view) => ({
          viewId: view.viewId,
          clipFromPreparedPosition: [...view.clipFromPreparedPosition],
          rasterWidth: view.rasterWidth,
          rasterHeight: view.rasterHeight,
        })),
        gatePolicy: { ...v.gatePolicy },
      };
      if (v.thinPartPolicy !== undefined) {
        validation.thinPartPolicy = { thinRegionMaxDistancePixels: v.thinPartPolicy.thinRegionMaxDistancePixels, minimumLostThinPixelsToFlag: v.thinPartPolicy.minimumLostThinPixelsToFlag };
      }
      preservation.validation = validation;
    }
    base.preservation = preservation;
  }
  return base;
}

function tierPrecisionParameters(step: number | undefined): projectDomain.JsonValue {
  return { geometryPrecisionIntent: HARNESS_PRECISION_INTENT_LABEL, position: step === undefined ? { policy: "NONE" } : { policy: "QUANTIZE", step } };
}

function tierAttributeParameters(request: AttributeRequest): projectDomain.JsonValue {
  const parameters: { [key: string]: projectDomain.JsonValue } = { geometryPrecisionIntent: HARNESS_PRECISION_INTENT_LABEL };
  if (request.normalLevels !== undefined) parameters.normal = { policy: "QUANTIZE", levels: request.normalLevels };
  if (request.texcoord !== undefined) parameters.texcoord = { policy: "QUANTIZE", step: request.texcoord.step, sets: [...request.texcoord.sets] };
  return parameters;
}

export interface SourceGraphInput {
  readonly assetId: string;
  /** SHA-256 hex of the whole source (see `sourceDigest` in gltf-source.ts). */
  readonly sourceDigest: string;
}

function buildResolvedRecipe(input: SourceGraphInput, runId: string, request: TierRequest): translationCore.ResolvedRecipe {
  const token = idToken(input.assetId);
  const sourceGraphId = contracts.createSourceGraphId(`graph-${token}`);
  const sourceAssetId = contracts.createSourceAssetId(`asset-${token}`);
  const rootResourceId = contracts.createSourceResourceId(`res-root-${token}`);
  const graph = projectDomain.createSourceResourceGraph({
    sourceGraphId,
    rootResourceId,
    resources: [
      projectDomain.createResolvedResourceEntry({
        sourceResourceId: rootResourceId,
        referencePath: "source.gltf",
        state: "RESOLVED",
        sourceAssetId,
        contentHash: `sha256:${input.sourceDigest}`,
      }),
    ],
  });
  // RSP-6G-B CORR1: the authored order MUST equal the worker's fixed order
  // (Stage 30 cleanup BEFORE simplify; Stage 40 positions BEFORE attributes) --
  // the trusted recipe boundary rejects any other order with
  // INVALID_OPERATION_ORDER. Legacy recipes (no cleanup) are byte-identical.
  const operations = [
    ...(request.assetSafeCleanup === undefined
      ? []
      : [
          projectDomain.createRecipeOperation({
            operationId: contracts.createRecipeOperationId(`op-${token}-${idToken(runId)}-cleanup`),
            operationType: cleanupOperation.ASSET_SAFE_CLEANUP_OPERATION_TYPE,
            enabled: true,
            parameters: {},
          }),
        ]),
    projectDomain.createRecipeOperation({
      operationId: contracts.createRecipeOperationId(`op-${token}-${idToken(runId)}-simplify`),
      operationType: simplifyOperation.SIMPLIFY_MESH_OPERATION_TYPE,
      enabled: true,
      parameters: tierSimplifyParameters(request),
    }),
    ...(request.precisionStep === undefined && request.attributes === undefined
      ? []
      : [
          projectDomain.createRecipeOperation({
            operationId: contracts.createRecipeOperationId(`op-${token}-${idToken(runId)}-quantize`),
            operationType: precisionOperation.QUANTIZE_GEOMETRY_POSITIONS_OPERATION_TYPE,
            enabled: true,
            parameters: tierPrecisionParameters(request.precisionStep),
          }),
        ]),
    ...(request.attributes === undefined
      ? []
      : [
          projectDomain.createRecipeOperation({
            operationId: contracts.createRecipeOperationId(`op-${token}-${idToken(runId)}-attributes`),
            operationType: attributeOperation.QUANTIZE_GEOMETRY_ATTRIBUTES_OPERATION_TYPE,
            enabled: true,
            parameters: tierAttributeParameters(request.attributes),
          }),
        ]),
  ];
  const recipe = projectDomain.createRecipe({
    recipeId: contracts.createRecipeId(`recipe-${token}-${idToken(runId)}-${idToken(request.tier)}`),
    schemaVersion: contracts.createSchemaVersion(1, 0, 0),
    name: `RSP-6G-A harness recipe ${input.assetId} ${runId} ${request.tier}`,
    sourceId: sourceAssetId,
    sourceGraphId,
    profileComposition: projectDomain.createProfileComposition({
      aestheticProfileRef: contracts.createProfileId("rsp.aesthetic.brutalist-psx-raw"),
      genrePolicyRefs: [],
    }),
    operations,
  });
  const classification = translationCore.createOperationClassificationRegistry([
    [simplifyOperation.SIMPLIFY_MESH_OPERATION_TYPE, "BAKED_ASSET_OPERATION"],
    [precisionOperation.QUANTIZE_GEOMETRY_POSITIONS_OPERATION_TYPE, "BAKED_ASSET_OPERATION"],
    [cleanupOperation.ASSET_SAFE_CLEANUP_OPERATION_TYPE, "BAKED_ASSET_OPERATION"],
    [attributeOperation.QUANTIZE_GEOMETRY_ATTRIBUTES_OPERATION_TYPE, "BAKED_ASSET_OPERATION"],
  ]);
  return translationCore.resolveRecipe({ recipe, sourceGraph: graph, contentSelector: { kind: "WHOLE_SOURCE" }, operationClassificationRegistry: classification });
}

export interface AssembledLadder {
  readonly ladder: geometry.CandidateLadderAssembly;
  readonly bindings: Readonly<Record<LadderTier, intake.GeometryPrecisionRecipeBinding>>;
  readonly identity: geometry.GeometryAnalysisIdentity;
  readonly toolchain: HarnessToolchain;
  readonly requests: readonly TierRequest[];
  readonly anyPrecisionRequested: boolean;
  /** RSP-6G-B1: true iff at least one tier's recipe carries an `AssetSafeCleanup` operation. */
  readonly anyAssetSafeCleanup: boolean;
  /** RSP-6G-B2: true iff at least one tier's recipe carries a `QuantizeGeometryAttributes` operation. */
  readonly anyAttributes: boolean;
  readonly anyPreservationSimplification: boolean;
  readonly anyPreservationValidation: boolean;
}

/** The per-primitive analysis identity the ladder, the payload and the eligibility evidence must all agree on. */
export function buildAnalysisIdentity(resolved: translationCore.ResolvedRecipe, target: PrimitiveTarget): geometry.GeometryAnalysisIdentity {
  return {
    sourceGraphHash: resolved.sourceGraphHash,
    primitiveLocatorValue: inspection.createPrimitiveStructuralLocator(resolved.sourceGraphHash, target.meshIndex, target.primitiveIndex).value,
    meshLocatorValue: inspection.createMeshStructuralLocator(resolved.sourceGraphHash, target.meshIndex).value,
    contentSelectionIdentityValue: resolved.contentSelectionIdentity,
  };
}

/** The `sourceGraphHash` a source-level job (inspection) must be given so its locators line up with the recipes' identity. */
export function sourceGraphHashFor(input: SourceGraphInput): string {
  const probe: TierRequest = { tier: "Conservative", targetTriangleCount: 1, targetError: 0 };
  return buildResolvedRecipe(input, "probe", probe).sourceGraphHash;
}

export function assembleHarnessLadder(input: { readonly source: SourceGraphInput; readonly runId: string; readonly target: PrimitiveTarget; readonly tiers: readonly [TierRequest, TierRequest, TierRequest]; readonly toolchain: HarnessToolchain }): AssembledLadder {
  const { source, runId, target, tiers, toolchain } = input;
  if (tiers.map((t) => t.tier).join(",") !== LADDER_TIER_SLOTS.join(",")) {
    throw new HarnessSetupError(`tiers must be supplied in canonical slot order ${LADDER_TIER_SLOTS.join(",")}; got ${tiers.map((t) => t.tier).join(",")}`);
  }
  const resolvedByTier = tiers.map((request) => buildResolvedRecipe(source, runId, request));
  const firstResolved = resolvedByTier[0];
  if (firstResolved === undefined) throw new HarnessSetupError("no resolved recipe");
  const identity = buildAnalysisIdentity(firstResolved, target);

  const parsedTierIntents: geometry.CandidateLadderTierIntent[] = [];
  const bindingEntries: [LadderTier, intake.GeometryPrecisionRecipeBinding][] = [];
  tiers.forEach((request, index) => {
    const resolvedRecipe = resolvedByTier[index];
    if (resolvedRecipe === undefined) throw new HarnessSetupError(`no resolved recipe for tier ${request.tier}`);
    const ladderOutcome = intake.parseCandidateLadderTierIntent({ resolvedRecipe, toolchainIdentity: toolchain.identity, toolchainManifest: toolchain.manifest, geometryAnalysisIdentity: identity });
    if (ladderOutcome.kind !== "PARSED") {
      throw new HarnessSetupError(`tier ${request.tier}: parseCandidateLadderTierIntent returned ${ladderOutcome.kind}: ${"reason" in ladderOutcome ? ladderOutcome.reason : ""}`);
    }
    parsedTierIntents.push(ladderOutcome.tierIntent);
    const bindingOutcome = intake.parseGeometryPrecisionRecipeBinding({ resolvedRecipe, toolchainIdentity: toolchain.identity, toolchainManifest: toolchain.manifest, geometryAnalysisIdentity: identity });
    if (bindingOutcome.kind !== "BOUND") {
      throw new HarnessSetupError(`tier ${request.tier}: parseGeometryPrecisionRecipeBinding returned ${bindingOutcome.kind}: ${"reason" in bindingOutcome ? bindingOutcome.reason : ""}`);
    }
    const expectedKind = request.precisionStep === undefined && request.attributes === undefined ? "NOT_REQUESTED" : "REQUESTED";
    if (bindingOutcome.binding.kind !== expectedKind) {
      throw new HarnessSetupError(`tier ${request.tier}: expected a ${expectedKind} binding, got ${bindingOutcome.binding.kind}`);
    }
    bindingEntries.push([request.tier, bindingOutcome.binding]);
  });

  const assembly = geometry.assembleCandidateLadder(parsedTierIntents);
  if (assembly.kind !== "ASSEMBLED") {
    throw new HarnessSetupError(`assembleCandidateLadder returned ${assembly.kind}`);
  }
  const bindings = Object.fromEntries(bindingEntries) as Record<LadderTier, intake.GeometryPrecisionRecipeBinding>;
  return {
    ladder: assembly.ladder,
    bindings,
    identity,
    toolchain,
    requests: tiers,
    anyPrecisionRequested: tiers.some((t) => t.precisionStep !== undefined || t.attributes !== undefined),
    anyAssetSafeCleanup: tiers.some((t) => t.assetSafeCleanup !== undefined),
    anyAttributes: tiers.some((t) => t.attributes !== undefined),
    anyPreservationSimplification: tiers.some((t) => t.preservationSimplification !== undefined),
    anyPreservationValidation: tiers.some((t) => t.preservationValidation !== undefined),
  };
}
