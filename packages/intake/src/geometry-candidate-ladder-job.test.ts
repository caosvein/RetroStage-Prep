/**
 * RSP-6D test matrix items F ("real execution reuse"), G ("per-tier
 * outcome honesty"), H ("cancellation"), I ("timeout/infra failure"), and
 * J ("progress honesty"), for `startCandidateLadderJob`
 * (`geometry-candidate-ladder-job.ts`).
 *
 * Builds a REAL three-tier `CandidateLadderAssembly` via the real
 * `createRecipe` -> `resolveRecipe` -> `parseCandidateLadderTierIntent` ->
 * `assembleCandidateLadder` stack (mirroring
 * `geometry-candidate-ladder-recipe.test.ts`'s own fixture pattern), and a
 * real `CandidateLadderBasePayload` built from the same independently-
 * verified UV-sphere fixture `geometry-candidate-job.test.ts` uses, then
 * runs it through the REAL, unmodified `startGeometryCandidateJob`
 * worker/job path -- via real `node:worker_threads` Workers -- three
 * times via `startCandidateLadderJob`. Nothing here is mocked: the same
 * real worker entrypoint RSP-6C's own job tests exercise is reused
 * unchanged (RSP-6D §14).
 */
import assert from "node:assert/strict";
import { test } from "node:test";

import {
  createLogicalOutputIdentity,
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
import { ASSET_TRANSLATION_PLAN_IMPLEMENTATION_VERSION, computeLogicalOutputIdentity, computeToolchainIdentity, createCapabilityManifest, createTechnicalRepairRegistry, type CapabilityManifest, type ToolchainManifest } from "@retrostage-prep/processing-ir";
import { createMeshStructuralLocator, createPrimitiveStructuralLocator } from "@retrostage-prep/inspection";
import { ProcessingJobRunner } from "@retrostage-prep/processing-jobs";
import {
  assembleCandidateLadder,
  GEOMETRY_POSITION_QUANTIZATION_CAPABILITY,
  GEOMETRY_PRESERVATION_EVALUATION_CAPABILITY,
  GEOMETRY_PRESERVATION_EVALUATION_VERSION,
  GEOMETRY_PRESERVATION_GATE_STATUSES,
  measured,
  notApplicable,
  RSP6E_PRESERVATION_EVALUATOR_IMPLEMENTATION_VERSION,
  RSP6F_POSITION_QUANTIZATION_IMPLEMENTATION_VERSION,
  STATIC_GEOMETRY_CANDIDATE_PRESERVATION_SIMPLIFIER_IMPLEMENTATION_VERSION,
  type CandidateLadderAssembly,
  type CandidateLadderTierIntent,
  type GeometryAnalysisIdentity,
  type GeometryCandidatePreservationEvaluation,
  type GeometryCandidatePreservationEvaluationOutcome,
  type GeometryPreparationResult,
  type GeometryPreservationGateStatus,
  type GeometryRepairKind,
  type StaticGeometryCandidateOutcome,
  type VertexStreamKnowledge,
} from "@retrostage-prep/geometry";

import { SIMPLIFY_MESH_CAPABILITY, SIMPLIFY_MESH_OPERATION_TYPE } from "./geometry-candidate-operation-definition.ts";
import { parseCandidateLadderTierIntent } from "./geometry-candidate-ladder-recipe.ts";
import { createGeometryCandidateOnlyTrustedWorkerEntrypoints, type GeometryCandidateJobOutcome } from "./geometry-candidate-job.ts";
import {
  findGeometryPrecisionTierIntentMismatch,
  isTerminalOutcome,
  startCandidateLadderJob,
  type CandidateLadderBasePayload,
  type CandidateLadderProgressEvent,
} from "./geometry-candidate-ladder-job.ts";
import type { GeometryCandidateWorkerPayload, TangentRegenerationResourceBudgetWire } from "./geometry-candidate-worker-protocol.ts";
// CORR2 Blocker 1: the trusted Geometry Precision recipe parser (now
// genuinely used by production ladder orchestration, not only its own
// test file) and the RSP-6F-B operation-definition constant a combined
// SimplifyMesh + QuantizeGeometryPositions resolved recipe requires.
import {
  parseGeometryPrecisionRecipeBinding,
  type GeometryPrecisionRecipeBinding,
  type GeometryPrecisionTierIntent,
} from "./geometry-precision-recipe.ts";
import { QUANTIZE_GEOMETRY_POSITIONS_OPERATION_TYPE } from "./geometry-precision-operation-definition.ts";
import { GEOMETRY_PRECISION_BASIS_RESOLUTION_CAPABILITY, GEOMETRY_PRECISION_BASIS_RESOLUTION_IMPLEMENTATION_VERSION } from "./geometry-precision-adapter.ts";

const GENEROUS_TIMEOUT_MS = 20_000;
const GENEROUS_CANDIDATE_BUDGET = { maxInputVertexCount: 10_000, maxInputTriangleCount: 10_000 };

const sourceGraphId = createSourceGraphId("graph-rsp6d-job-fixture");
const sourceAssetId = createSourceAssetId("asset-rsp6d-job-fixture-glb");
const sourceResourceIdRoot = createSourceResourceId("res-root-rsp6d-job-fixture");

function encodeFloat32(values: readonly number[]): Uint8Array {
  const arr = new Float32Array(values);
  return new Uint8Array(arr.buffer, arr.byteOffset, arr.byteLength);
}

function encodeUint32(values: readonly number[]): Uint8Array {
  const arr = new Uint32Array(values);
  return new Uint8Array(arr.buffer, arr.byteOffset, arr.byteLength);
}

function eligible(identity: GeometryCandidateWorkerPayload["identity"]): NonNullable<GeometryCandidateWorkerPayload["translationEligibility"]> {
  return { identity, eligibility: { status: "ELIGIBLE", reasons: [] } };
}

interface SpherePositionsAndIndices {
  readonly positions: readonly number[];
  readonly indices: readonly number[];
}

/** Same independently-verified UV-sphere construction `geometry-candidate-job.test.ts`/`geometry-candidate-adapter.test.ts` each already use -- deliberately duplicated (test-file self-containment, this repo's own established convention), not shared. */
function buildSphereWithOneUnreferencedVertex(): SpherePositionsAndIndices {
  const RINGS = 8;
  const SEGMENTS = 16;
  const RADIUS = 2;
  const positions: number[] = [0, RADIUS, 0];
  for (let r = 1; r <= RINGS; r += 1) {
    const theta = (Math.PI * r) / (RINGS + 1);
    const y = RADIUS * Math.cos(theta);
    const ringRadius = RADIUS * Math.sin(theta);
    for (let s = 0; s < SEGMENTS; s += 1) {
      const phi = (2 * Math.PI * s) / SEGMENTS;
      positions.push(ringRadius * Math.cos(phi), y, ringRadius * Math.sin(phi));
    }
  }
  const southPoleIndex = 1 + RINGS * SEGMENTS;
  positions.push(0, -RADIUS, 0);
  const ringVertex = (ring: number, seg: number): number => 1 + (ring - 1) * SEGMENTS + (seg % SEGMENTS);
  const indices: number[] = [];
  for (let s = 0; s < SEGMENTS; s += 1) {
    indices.push(0, ringVertex(1, s + 1), ringVertex(1, s));
  }
  for (let r = 1; r < RINGS; r += 1) {
    for (let s = 0; s < SEGMENTS; s += 1) {
      const a = ringVertex(r, s);
      const b = ringVertex(r, s + 1);
      const c = ringVertex(r + 1, s);
      const d = ringVertex(r + 1, s + 1);
      indices.push(a, b, c, b, d, c);
    }
  }
  for (let s = 0; s < SEGMENTS; s += 1) {
    indices.push(southPoleIndex, ringVertex(RINGS, s), ringVertex(RINGS, s + 1));
  }
  positions.push(0, 0, 0); // one deliberately unreferenced extra vertex
  return { positions, indices };
}

/** Builds one real `ResolvedRecipe` carrying exactly one enabled `SimplifyMesh` operation with the given tier parameters -- same real `createRecipe` -> `resolveRecipe` stack `geometry-candidate-ladder-recipe.test.ts` already uses (deliberately duplicated per this repo's own test-file self-containment convention). */
function buildResolvedRecipeForTier(simplifyParameters: JsonValue): ResolvedRecipe {
  const graph = createSourceResourceGraph({
    sourceGraphId,
    rootResourceId: sourceResourceIdRoot,
    resources: [
      createResolvedResourceEntry({
        sourceResourceId: sourceResourceIdRoot,
        referencePath: "fixture.glb",
        state: "RESOLVED",
        sourceAssetId,
        contentHash: "sha256:rsp6d-job-fixture",
      }),
    ],
  });
  const recipe = createRecipe({
    recipeId: createRecipeId("recipe-rsp6d-job-fixture"),
    schemaVersion: createSchemaVersion(1, 0, 0),
    name: "RSP-6D Job Fixture Recipe",
    sourceId: sourceAssetId,
    sourceGraphId,
    profileComposition: createProfileComposition({
      aestheticProfileRef: createProfileId("rsp.aesthetic.brutalist-psx-raw"),
      genrePolicyRefs: [],
    }),
    operations: [
      createRecipeOperation({
        operationId: createRecipeOperationId("op-rsp6d-job-simplify"),
        operationType: SIMPLIFY_MESH_OPERATION_TYPE,
        enabled: true,
        parameters: simplifyParameters,
      }),
    ],
  });
  const classificationRegistry = createOperationClassificationRegistry([[SIMPLIFY_MESH_OPERATION_TYPE, "BAKED_ASSET_OPERATION"]]);
  return resolveRecipe({
    recipe,
    sourceGraph: graph,
    contentSelector: { kind: "WHOLE_SOURCE" },
    operationClassificationRegistry: classificationRegistry,
  });
}

/**
 * CORR2 Blocker 1: builds one real `ResolvedRecipe` carrying BOTH this
 * tier's own enabled `SimplifyMesh` operation (identical construction to
 * `buildResolvedRecipeForTier` above) AND an enabled
 * `QuantizeGeometryPositions` operation -- the real production shape a
 * tier's combined topology+Geometry-Precision resolved recipe takes.
 * Parsing this SAME `ResolvedRecipe` via BOTH `parseCandidateLadderTierIntent`
 * (which locates only its own SimplifyMesh operation) and
 * `parseGeometryPrecisionTierIntent` (which locates only its own
 * QuantizeGeometryPositions operation) yields two intents that share one
 * real `RecipeHash`/`LogicalOutputIdentity` BY CONSTRUCTION -- see
 * `findGeometryPrecisionTierIntentMismatch`'s own doc comment
 * (geometry-candidate-ladder-job.ts) for why that equality is the
 * structural proof CORR2 Blocker 1 requires.
 */
function buildResolvedRecipeForTierWithGeometryPrecision(simplifyParameters: JsonValue, geometryPrecisionParameters: JsonValue): ResolvedRecipe {
  const graph = createSourceResourceGraph({
    sourceGraphId,
    rootResourceId: sourceResourceIdRoot,
    resources: [
      createResolvedResourceEntry({
        sourceResourceId: sourceResourceIdRoot,
        referencePath: "fixture.glb",
        state: "RESOLVED",
        sourceAssetId,
        contentHash: "sha256:rsp6d-job-fixture",
      }),
    ],
  });
  const recipe = createRecipe({
    recipeId: createRecipeId("recipe-corr2-blocker1-fixture"),
    schemaVersion: createSchemaVersion(1, 0, 0),
    name: "CORR2 Blocker 1 Fixture Recipe",
    sourceId: sourceAssetId,
    sourceGraphId,
    profileComposition: createProfileComposition({
      aestheticProfileRef: createProfileId("rsp.aesthetic.brutalist-psx-raw"),
      genrePolicyRefs: [],
    }),
    operations: [
      createRecipeOperation({
        operationId: createRecipeOperationId("op-corr2-blocker1-simplify"),
        operationType: SIMPLIFY_MESH_OPERATION_TYPE,
        enabled: true,
        parameters: simplifyParameters,
      }),
      createRecipeOperation({
        operationId: createRecipeOperationId("op-corr2-blocker1-quantize"),
        operationType: QUANTIZE_GEOMETRY_POSITIONS_OPERATION_TYPE,
        enabled: true,
        parameters: geometryPrecisionParameters,
      }),
    ],
  });
  const classificationRegistry = createOperationClassificationRegistry([
    [SIMPLIFY_MESH_OPERATION_TYPE, "BAKED_ASSET_OPERATION"],
    [QUANTIZE_GEOMETRY_POSITIONS_OPERATION_TYPE, "BAKED_ASSET_OPERATION"],
  ]);
  return resolveRecipe({
    recipe,
    sourceGraph: graph,
    contentSelector: { kind: "WHOLE_SOURCE" },
    operationClassificationRegistry: classificationRegistry,
  });
}

/** CORR2 Blocker 1: a toolchain manifest admitting BOTH the real RSP-6C simplifier capability AND the two real RSP-6F-B Geometry Precision capabilities (quantizer + basis resolver) -- required for `parseGeometryPrecisionTierIntent` to admit a `QUANTIZE` position policy. */
function buildGeometryPrecisionToolchainCapabilities(): CapabilityManifest {
  return createCapabilityManifest([
    { capability: SIMPLIFY_MESH_CAPABILITY, implementationVersion: "meshoptimizer@1.2.0+rsp6c-adapter-v1", determinismClass: "LOGICALLY_DETERMINISTIC" },
    { capability: GEOMETRY_POSITION_QUANTIZATION_CAPABILITY, implementationVersion: RSP6F_POSITION_QUANTIZATION_IMPLEMENTATION_VERSION, determinismClass: "LOGICALLY_DETERMINISTIC" },
    { capability: GEOMETRY_PRECISION_BASIS_RESOLUTION_CAPABILITY, implementationVersion: GEOMETRY_PRECISION_BASIS_RESOLUTION_IMPLEMENTATION_VERSION, determinismClass: "LOGICALLY_DETERMINISTIC" },
  ]);
}

function buildGeometryPrecisionToolchainManifest(): ToolchainManifest {
  return buildToolchainManifestFor(buildGeometryPrecisionToolchainCapabilities());
}

function buildGeometryPrecisionToolchainIdentity() {
  return computeToolchainIdentity(buildGeometryPrecisionToolchainManifest());
}

interface CombinedTierIntents {
  readonly ladderTierIntent: CandidateLadderTierIntent;
  readonly geometryPrecisionTierIntent: GeometryPrecisionTierIntent;
  /**
   * CORR4 §4-18: the SAME geometryPrecisionTierIntent above, wrapped
   * into a trusted, parser-minted `GeometryPrecisionRecipeBinding` via
   * the real `parseGeometryPrecisionRecipeBinding` -- never a hand-
   * constructed `{kind: "REQUESTED", intent: ...}` literal, which is no
   * longer trusted-parser-provenanced under CORR4's runtime WeakSet
   * check (`startCandidateLadderJob` now rejects any binding that is
   * not the exact object `parseGeometryPrecisionRecipeBinding` itself
   * minted).
   */
  readonly geometryPrecisionBinding: GeometryPrecisionRecipeBinding;
}

/**
 * CORR2 Blocker 1: parses ONE combined (SimplifyMesh + QuantizeGeometryPositions)
 * resolved recipe via BOTH real trusted parsers, asserting both succeed
 * (fixture setup, not the behavior under test) and returning both
 * intents -- the real, production-shaped inputs a caller of
 * `startCandidateLadderJob` is now required to construct for
 * `geometryPrecisionByTier`.
 */
function parseCombinedTierIntents(
  simplifyParameters: JsonValue,
  geometryPrecisionParameters: JsonValue,
  geometryAnalysisIdentity: GeometryAnalysisIdentity,
  toolchainIdentity: ReturnType<typeof computeToolchainIdentity>,
  toolchainManifest: ToolchainManifest,
): CombinedTierIntents {
  const resolvedRecipe = buildResolvedRecipeForTierWithGeometryPrecision(simplifyParameters, geometryPrecisionParameters);
  const ladderOutcome = parseCandidateLadderTierIntent({ resolvedRecipe, toolchainIdentity, toolchainManifest, geometryAnalysisIdentity });
  assert.equal(ladderOutcome.kind, "PARSED", `fixture setup: expected PARSED, got ${ladderOutcome.kind}${"reason" in ladderOutcome ? ` (${ladderOutcome.reason})` : ""}`);
  if (ladderOutcome.kind !== "PARSED") throw new Error("unreachable");
  const bindingOutcome = parseGeometryPrecisionRecipeBinding({ resolvedRecipe, toolchainIdentity, toolchainManifest, geometryAnalysisIdentity });
  assert.equal(bindingOutcome.kind, "BOUND", `fixture setup: expected BOUND, got ${bindingOutcome.kind}${"reason" in bindingOutcome ? ` (${bindingOutcome.reason})` : ""}`);
  if (bindingOutcome.kind !== "BOUND") throw new Error("unreachable");
  assert.equal(bindingOutcome.binding.kind, "REQUESTED", `fixture setup: expected a REQUESTED binding, got ${bindingOutcome.binding.kind}`);
  if (bindingOutcome.binding.kind !== "REQUESTED") throw new Error("unreachable");
  return { ladderTierIntent: ladderOutcome.tierIntent, geometryPrecisionTierIntent: bindingOutcome.binding.intent, geometryPrecisionBinding: bindingOutcome.binding };
}

// CORR2 Blocker 7: `toolchainIdentity` and `toolchainCapabilities` must
// always be the SAME manifest's hash and the manifest itself.
function buildToolchainCapabilities(): CapabilityManifest {
  return createCapabilityManifest([
    { capability: SIMPLIFY_MESH_CAPABILITY, implementationVersion: "meshoptimizer@1.2.0+rsp6c-adapter-v1", determinismClass: "LOGICALLY_DETERMINISTIC" },
  ]);
}

function buildToolchainManifestFor(capabilities: CapabilityManifest): ToolchainManifest {
  return {
    prepEngineVersion: "prep-engine-rsp6d-job-fixture",
    processingPlannerImplementationVersion: ASSET_TRANSLATION_PLAN_IMPLEMENTATION_VERSION,
    semanticNormalizationVersion: ASSET_SEMANTICS_NORMALIZATION_VERSION,
    capabilities,
    technicalRepairs: createTechnicalRepairRegistry([]),
  };
}

function buildToolchainManifest(): ToolchainManifest {
  return buildToolchainManifestFor(buildToolchainCapabilities());
}

function buildToolchainIdentity() {
  return computeToolchainIdentity(buildToolchainManifest());
}

// CORR2 Blocker 7: `buildPerTierPreservationLadder` below builds every
// tier's recipe with a real `preservation.simplification` (and the
// Conservative tier also with `preservation.validation`), so it must admit
// a toolchainCapabilities manifest that genuinely contains the real RSP-6E
// preservation-aware MESH_SIMPLIFICATION and GEOMETRY_PRESERVATION_EVALUATION
// implementations -- never the plain `buildToolchainCapabilities()` fixture
// above, which only admits the legacy RSP-6C simplifier version.
function buildPreservationToolchainCapabilities(): CapabilityManifest {
  return createCapabilityManifest([
    { capability: SIMPLIFY_MESH_CAPABILITY, implementationVersion: STATIC_GEOMETRY_CANDIDATE_PRESERVATION_SIMPLIFIER_IMPLEMENTATION_VERSION, determinismClass: "LOGICALLY_DETERMINISTIC" },
    { capability: GEOMETRY_PRESERVATION_EVALUATION_CAPABILITY, implementationVersion: RSP6E_PRESERVATION_EVALUATOR_IMPLEMENTATION_VERSION, determinismClass: "LOGICALLY_DETERMINISTIC" },
  ]);
}

function buildPreservationToolchainManifest(): ToolchainManifest {
  return buildToolchainManifestFor(buildPreservationToolchainCapabilities());
}

function buildPreservationToolchainIdentity() {
  return computeToolchainIdentity(buildPreservationToolchainManifest());
}

/**
 * CORR3 Blocker 2: derives one tier's genuine `{kind: "NOT_REQUESTED", ...}`
 * binding by running that tier's OWN already-built topology-only
 * `ResolvedRecipe` through the real trusted parser
 * `parseGeometryPrecisionRecipeBinding` -- never hand-constructed. Used by
 * every plain (non-Geometry-Precision) ladder fixture in this file to
 * satisfy `startCandidateLadderJob`'s now-required, complete
 * `geometryPrecisionByTier` input.
 */
function deriveNotRequestedGeometryPrecisionBinding(
  resolvedRecipe: ResolvedRecipe,
  geometryAnalysisIdentity: GeometryAnalysisIdentity,
  toolchainIdentity: ReturnType<typeof computeToolchainIdentity>,
  toolchainManifest: ToolchainManifest,
): GeometryPrecisionRecipeBinding {
  const outcome = parseGeometryPrecisionRecipeBinding({ resolvedRecipe, toolchainIdentity, toolchainManifest, geometryAnalysisIdentity });
  assert.equal(outcome.kind, "BOUND", `fixture setup: expected BOUND, got ${outcome.kind}${"reason" in outcome ? ` (${outcome.reason})` : ""}`);
  if (outcome.kind !== "BOUND") throw new Error("unreachable");
  assert.equal(
    outcome.binding.kind,
    "NOT_REQUESTED",
    `fixture setup: expected a NOT_REQUESTED binding (a topology-only resolved recipe with no QuantizeGeometryPositions operation), got ${outcome.binding.kind}`,
  );
  return outcome.binding;
}

interface RealLadderFixture {
  readonly ladder: CandidateLadderAssembly;
  readonly geometryAnalysisIdentity: GeometryAnalysisIdentity;
  /**
   * CORR3 Blocker 2: a complete, genuinely-derived `{kind: "NOT_REQUESTED", ...}`
   * binding for every one of this ladder's own three tiers, each parsed via
   * the real trusted parser `parseGeometryPrecisionRecipeBinding` from that
   * SAME tier's own topology-only `ResolvedRecipe` (the exact recipe object
   * this ladder's own `CandidateLadderTierIntent` was itself parsed from) --
   * never hand-constructed. `startCandidateLadderJob` now requires a
   * complete, explicit `geometryPrecisionByTier` binding for every tier
   * (CORR3 Blocker 2's fail-closed completeness requirement), so every
   * plain, topology-only ladder fixture in this file supplies this value
   * rather than omitting the field.
   */
  readonly notRequestedGeometryPrecisionByTier: Readonly<Record<"Conservative" | "Balanced" | "Aggressive", GeometryPrecisionRecipeBinding>>;
}

interface TierParams {
  readonly targetTriangleCount: number;
  readonly targetError: number;
}

/** Assembles a REAL three-tier ladder: one real ResolvedRecipe per tier (distinct SimplifyMesh parameters -- never a chain, per RSP-6D §7's sibling-candidate rule: each recipe shares the same source/selection but is independently resolved), parsed via the real `parseCandidateLadderTierIntent`, assembled via the real `assembleCandidateLadder`. `tierParams` lets individual tests vary each tier's own target/error. */
function buildRealLadder(tierParams: { readonly Conservative: TierParams; readonly Balanced: TierParams; readonly Aggressive: TierParams }): RealLadderFixture {
  const conservativeRecipe = buildResolvedRecipeForTier({ ladderTier: "Conservative", ...tierParams.Conservative });
  const geometryAnalysisIdentity: GeometryAnalysisIdentity = {
    sourceGraphHash: conservativeRecipe.sourceGraphHash,
    primitiveLocatorValue: createPrimitiveStructuralLocator(conservativeRecipe.sourceGraphHash, 0, 0).value,
    meshLocatorValue: createMeshStructuralLocator(conservativeRecipe.sourceGraphHash, 0).value,
    contentSelectionIdentityValue: conservativeRecipe.contentSelectionIdentity,
  };
  const toolchainManifest = buildToolchainManifest();
  const toolchainIdentity = buildToolchainIdentity();

  const balancedRecipe = buildResolvedRecipeForTier({ ladderTier: "Balanced", ...tierParams.Balanced });
  const aggressiveRecipe = buildResolvedRecipeForTier({ ladderTier: "Aggressive", ...tierParams.Aggressive });

  const parsedTiers = [conservativeRecipe, balancedRecipe, aggressiveRecipe].map((resolvedRecipe) => {
    const outcome = parseCandidateLadderTierIntent({ resolvedRecipe, toolchainIdentity, toolchainManifest, geometryAnalysisIdentity });
    assert.equal(outcome.kind, "PARSED", `fixture setup: expected PARSED, got ${outcome.kind}${"reason" in outcome ? ` (${outcome.reason})` : ""}`);
    if (outcome.kind !== "PARSED") throw new Error("unreachable");
    return outcome.tierIntent;
  });

  const assembly = assembleCandidateLadder(parsedTiers);
  assert.equal(assembly.kind, "ASSEMBLED", `fixture setup: expected ASSEMBLED, got ${assembly.kind}`);
  if (assembly.kind !== "ASSEMBLED") throw new Error("unreachable");

  return {
    ladder: assembly.ladder,
    geometryAnalysisIdentity,
    notRequestedGeometryPrecisionByTier: {
      Conservative: deriveNotRequestedGeometryPrecisionBinding(conservativeRecipe, geometryAnalysisIdentity, toolchainIdentity, toolchainManifest),
      Balanced: deriveNotRequestedGeometryPrecisionBinding(balancedRecipe, geometryAnalysisIdentity, toolchainIdentity, toolchainManifest),
      Aggressive: deriveNotRequestedGeometryPrecisionBinding(aggressiveRecipe, geometryAnalysisIdentity, toolchainIdentity, toolchainManifest),
    },
  };
}

interface RealLadderWithGeometryPrecisionFixture {
  readonly ladder: CandidateLadderAssembly;
  readonly geometryAnalysisIdentity: GeometryAnalysisIdentity;
  /**
   * Each tier's own `GeometryPrecisionTierIntent`, parsed from the EXACT
   * SAME `ResolvedRecipe` object used above to build that SAME tier's own
   * ladder-side `CandidateLadderTierIntent` (unlike `buildRealLadder`,
   * whose own tiers are parsed from a SimplifyMesh-only resolved recipe
   * that can never structurally match a `parseGeometryPrecisionTierIntent`
   * result parsed from a separately-constructed combined recipe -- see
   * `findGeometryPrecisionTierIntentMismatch`'s own doc comment for why
   * that requires one shared resolved recipe per tier, not two). Pairing
   * tier X's own entry here with `ladder`'s own tier X in a
   * `geometryPrecisionByTier` map is therefore guaranteed, by
   * construction, to satisfy `findGeometryPrecisionTierIntentMismatch`.
   */
  readonly geometryPrecisionTierIntentByTier: {
    readonly Conservative: GeometryPrecisionTierIntent;
    readonly Balanced: GeometryPrecisionTierIntent;
    readonly Aggressive: GeometryPrecisionTierIntent;
  };
  /**
   * CORR4 §4-18: each tier's own trusted, parser-minted `GeometryPrecisionRecipeBinding`
   * (REQUESTED, wrapping that SAME tier's own `geometryPrecisionTierIntentByTier`
   * entry above) -- the value callers must now use directly for
   * `geometryPrecisionByTier`, never a hand-constructed
   * `{kind: "REQUESTED", intent: ...}` literal.
   */
  readonly geometryPrecisionBindingByTier: {
    readonly Conservative: GeometryPrecisionRecipeBinding;
    readonly Balanced: GeometryPrecisionRecipeBinding;
    readonly Aggressive: GeometryPrecisionRecipeBinding;
  };
}

/**
 * CORR2 Blocker 1: like `buildRealLadder` above, but assembles the real
 * ladder from THREE combined (SimplifyMesh + QuantizeGeometryPositions)
 * resolved recipes -- one per tier, each built via
 * `buildResolvedRecipeForTierWithGeometryPrecision` from that tier's own
 * `tierParams` entry AND that tier's own `geometryPrecisionParametersByTier`
 * entry -- rather than `buildRealLadder`'s SimplifyMesh-only recipes. Also
 * returns each tier's own `GeometryPrecisionTierIntent`, parsed from that
 * SAME per-tier resolved recipe, so a caller can wire a genuinely
 * structurally-bound `geometryPrecisionByTier` entry for any subset of
 * tiers (CORR2 Blocker 1's own "fully independent, freely combinable
 * axes" requirement -- a caller may still choose to request Geometry
 * Precision on only one or two of the three tiers this fixture builds).
 */
function buildRealLadderWithGeometryPrecision(
  tierParams: { readonly Conservative: TierParams; readonly Balanced: TierParams; readonly Aggressive: TierParams },
  geometryPrecisionParametersByTier: { readonly Conservative: JsonValue; readonly Balanced: JsonValue; readonly Aggressive: JsonValue },
): RealLadderWithGeometryPrecisionFixture {
  const conservativeRecipe = buildResolvedRecipeForTierWithGeometryPrecision(
    { ladderTier: "Conservative", ...tierParams.Conservative },
    geometryPrecisionParametersByTier.Conservative,
  );
  const geometryAnalysisIdentity: GeometryAnalysisIdentity = {
    sourceGraphHash: conservativeRecipe.sourceGraphHash,
    primitiveLocatorValue: createPrimitiveStructuralLocator(conservativeRecipe.sourceGraphHash, 0, 0).value,
    meshLocatorValue: createMeshStructuralLocator(conservativeRecipe.sourceGraphHash, 0).value,
    contentSelectionIdentityValue: conservativeRecipe.contentSelectionIdentity,
  };
  const toolchainManifest = buildGeometryPrecisionToolchainManifest();
  const toolchainIdentity = buildGeometryPrecisionToolchainIdentity();

  const balancedRecipe = buildResolvedRecipeForTierWithGeometryPrecision(
    { ladderTier: "Balanced", ...tierParams.Balanced },
    geometryPrecisionParametersByTier.Balanced,
  );
  const aggressiveRecipe = buildResolvedRecipeForTierWithGeometryPrecision(
    { ladderTier: "Aggressive", ...tierParams.Aggressive },
    geometryPrecisionParametersByTier.Aggressive,
  );

  function parseBoth(resolvedRecipe: ResolvedRecipe): {
    readonly ladderTierIntent: CandidateLadderTierIntent;
    readonly geometryPrecisionTierIntent: GeometryPrecisionTierIntent;
    readonly geometryPrecisionBinding: GeometryPrecisionRecipeBinding;
  } {
    const ladderOutcome = parseCandidateLadderTierIntent({ resolvedRecipe, toolchainIdentity, toolchainManifest, geometryAnalysisIdentity });
    assert.equal(ladderOutcome.kind, "PARSED", `fixture setup: expected PARSED, got ${ladderOutcome.kind}${"reason" in ladderOutcome ? ` (${ladderOutcome.reason})` : ""}`);
    if (ladderOutcome.kind !== "PARSED") throw new Error("unreachable");
    const bindingOutcome = parseGeometryPrecisionRecipeBinding({ resolvedRecipe, toolchainIdentity, toolchainManifest, geometryAnalysisIdentity });
    assert.equal(bindingOutcome.kind, "BOUND", `fixture setup: expected BOUND, got ${bindingOutcome.kind}${"reason" in bindingOutcome ? ` (${bindingOutcome.reason})` : ""}`);
    if (bindingOutcome.kind !== "BOUND") throw new Error("unreachable");
    assert.equal(bindingOutcome.binding.kind, "REQUESTED", `fixture setup: expected a REQUESTED binding, got ${bindingOutcome.binding.kind}`);
    if (bindingOutcome.binding.kind !== "REQUESTED") throw new Error("unreachable");
    return { ladderTierIntent: ladderOutcome.tierIntent, geometryPrecisionTierIntent: bindingOutcome.binding.intent, geometryPrecisionBinding: bindingOutcome.binding };
  }

  const conservative = parseBoth(conservativeRecipe);
  const balanced = parseBoth(balancedRecipe);
  const aggressive = parseBoth(aggressiveRecipe);

  const assembly = assembleCandidateLadder([conservative.ladderTierIntent, balanced.ladderTierIntent, aggressive.ladderTierIntent]);
  assert.equal(assembly.kind, "ASSEMBLED", `fixture setup: expected ASSEMBLED, got ${assembly.kind}`);
  if (assembly.kind !== "ASSEMBLED") throw new Error("unreachable");

  return {
    ladder: assembly.ladder,
    geometryAnalysisIdentity,
    geometryPrecisionTierIntentByTier: {
      Conservative: conservative.geometryPrecisionTierIntent,
      Balanced: balanced.geometryPrecisionTierIntent,
      Aggressive: aggressive.geometryPrecisionTierIntent,
    },
    geometryPrecisionBindingByTier: {
      Conservative: conservative.geometryPrecisionBinding,
      Balanced: balanced.geometryPrecisionBinding,
      Aggressive: aggressive.geometryPrecisionBinding,
    },
  };
}

/** Deliberately non-monotonic-looking but otherwise ordinary per-tier targets -- RSP-6D §9 forbids assuming monotonic triangle-count ordering across tiers, and this fixture is not used to test monotonicity either way. */
const DEFAULT_TIER_PARAMS = {
  Conservative: { targetTriangleCount: 150, targetError: 0.02 },
  Balanced: { targetTriangleCount: 100, targetError: 0.1 },
  Aggressive: { targetTriangleCount: 40, targetError: 0.4 },
};

interface LadderBasePayloadFixture {
  readonly payload: CandidateLadderBasePayload;
  /** Same Uint8Array reference `payload.resourceMap` carries under `bufferUri` -- kept here separately so a test can snapshot-and-compare it without narrowing `payload`'s own discriminated-union type. */
  readonly resourceBytes: Uint8Array;
}

/** Builds a real `CandidateLadderBasePayload` whose `translationEligibility.identity` claim (when included) is the EXACT SAME object `startCandidateLadderJob` itself later attaches as each tier's own `payload.identity` (RSP-6D's `buildTierPayload` sets it from `ladder.geometryAnalysisIdentity`) -- RSP-6B's own readiness check requires the two to match exactly. Passing `omitTranslationEligibility: true` forces a legitimate, honest NOT_READY_FOR_SIMPLIFICATION outcome on every tier (item G/J's fixture). */
function buildLadderBasePayload(geometryAnalysisIdentity: GeometryAnalysisIdentity, options?: { readonly omitTranslationEligibility?: boolean }): LadderBasePayloadFixture {
  const sphere = buildSphereWithOneUnreferencedVertex();
  const vertexCount = sphere.positions.length / 3;
  const positionsBytes = encodeFloat32(sphere.positions);
  const indicesBytes = encodeUint32(sphere.indices);
  const combined = new Uint8Array(positionsBytes.byteLength + indicesBytes.byteLength);
  combined.set(positionsBytes, 0);
  combined.set(indicesBytes, positionsBytes.byteLength);
  const bufferUri = `data:application/octet-stream;base64,${Buffer.from(combined).toString("base64")}`;
  const gltfJson = {
    asset: { version: "2.0" },
    scene: 0,
    scenes: [{ nodes: [0] }],
    nodes: [{ mesh: 0, name: "SphereNode" }],
    meshes: [{ name: "Sphere", primitives: [{ attributes: { POSITION: 0 }, indices: 1, mode: 4 }] }],
    accessors: [
      { bufferView: 0, componentType: 5126, count: vertexCount, type: "VEC3" },
      { bufferView: 1, componentType: 5125, count: sphere.indices.length, type: "SCALAR" },
    ],
    bufferViews: [
      { buffer: 0, byteOffset: 0, byteLength: positionsBytes.byteLength },
      { buffer: 0, byteOffset: positionsBytes.byteLength, byteLength: indicesBytes.byteLength },
    ],
    buffers: [{ uri: bufferUri, byteLength: combined.byteLength }],
  };
  const payload: CandidateLadderBasePayload = {
    format: "gltf",
    gltfJson,
    resourceMap: { [bufferUri]: combined },
    primitiveLocator: { meshIndex: 0, primitiveIndex: 0 },
    maxTriangleCountForDeepAnalysis: 1_000_000,
    applyAutoSafeRepairs: true,
    ...(options?.omitTranslationEligibility === true ? {} : { translationEligibility: eligible(geometryAnalysisIdentity) }),
    domainResourceBudget: GENEROUS_CANDIDATE_BUDGET,
  };
  return { payload, resourceBytes: combined };
}

// ---------------------------------------------------------------------------
// F: real execution reuse.
// ---------------------------------------------------------------------------

void test("startCandidateLadderJob: F -- all three tiers run to completion through the real worker/job path when uncancelled, in canonical order, with unchanged source bytes and no adoption", async () => {
  const runner = new ProcessingJobRunner(createGeometryCandidateOnlyTrustedWorkerEntrypoints());
  const { ladder, geometryAnalysisIdentity, notRequestedGeometryPrecisionByTier } = buildRealLadder(DEFAULT_TIER_PARAMS);
  const { payload: basePayload, resourceBytes } = buildLadderBasePayload(geometryAnalysisIdentity);
  const originalResourceBytesSnapshot = Uint8Array.from(resourceBytes);

  const result = await startCandidateLadderJob({
    runner,
    ladder,
    basePayload,
    timeoutMsPerTier: GENEROUS_TIMEOUT_MS,
    geometryPrecisionByTier: notRequestedGeometryPrecisionByTier,
  }).outcome;

  assert.equal(result.tiers.length, 3, "every canonical tier must be represented, whether RAN or NOT_RUN");
  assert.equal(result.terminatedEarly, false);
  assert.equal(result.terminationReason, undefined);
  assert.deepEqual(
    result.tiers.map((tierResult) => tierResult.tier),
    ["Conservative", "Balanced", "Aggressive"],
    "tier results must appear in the ladder's own canonical order, not input/completion order",
  );

  for (const tierResult of result.tiers) {
    assert.equal(tierResult.state, "RAN", `tier "${tierResult.tier}" was expected to RAN, not NOT_RUN, when uncancelled`);
    if (tierResult.state !== "RAN") continue;
    assert.equal(tierResult.outcome.state, "CANDIDATE_OUTCOME");
    if (tierResult.outcome.state === "CANDIDATE_OUTCOME") {
      // RSP-6D §13: DERIVED CANDIDATE evidence only -- no adoption
      // mechanism exists on this return value at all (no
      // PreparedOutputManifest, no "winner" field, no file write).
      assert.equal(tierResult.outcome.candidateOutcome.kind, "GENERATED");
    }
  }

  // RSP-6D §11: the shared source bytes handed to the payload must be
  // unchanged after a real three-tier run (the worker boundary clones,
  // never transfers/neuters, the resourceMap's own ArrayBuffers).
  assert.deepEqual(resourceBytes, originalResourceBytesSnapshot);
});

// ---------------------------------------------------------------------------
// WK-LADDER: RSP-6F-D #226/#227 -- `tangentRegeneration` threads through
// the shared base payload, unchanged, to every tier via the real
// worker/job path (see `CandidateLadderBasePayload`'s own doc comment for
// why this stays a shared, orchestration-level constant rather than a
// per-tier `...ByTier` record like `geometryPrecisionByTier`).
// ---------------------------------------------------------------------------

const GENEROUS_TANGENT_RESOURCE_BUDGET: TangentRegenerationResourceBudgetWire = {
  maxTriangleCount: 100_000,
  maxCornerCount: 300_000,
  maxVertexCount: 100_000,
};

void test("startCandidateLadderJob (RSP-6F-D #226/#227): tangentRegeneration, supplied once on the shared base payload, is honored by EVERY tier's real worker/job call -- each RAN tier's own outcome carries a tangentRepairOutcome, never only some tiers", async () => {
  const runner = new ProcessingJobRunner(createGeometryCandidateOnlyTrustedWorkerEntrypoints());
  const { ladder, geometryAnalysisIdentity, notRequestedGeometryPrecisionByTier } = buildRealLadder(DEFAULT_TIER_PARAMS);
  const { payload: basePayloadWithoutTangent } = buildLadderBasePayload(geometryAnalysisIdentity);
  const basePayload: CandidateLadderBasePayload = {
    ...basePayloadWithoutTangent,
    tangentRegeneration: { resourceBudget: GENEROUS_TANGENT_RESOURCE_BUDGET, applyToDocument: true },
  };

  const result = await startCandidateLadderJob({
    runner,
    ladder,
    basePayload,
    timeoutMsPerTier: GENEROUS_TIMEOUT_MS,
    geometryPrecisionByTier: notRequestedGeometryPrecisionByTier,
  }).outcome;

  assert.equal(result.terminatedEarly, false, `expected every tier to run; terminationReason: ${String(result.terminationReason)}`);
  assert.equal(result.tiers.length, 3);

  for (const tierResult of result.tiers) {
    assert.equal(tierResult.state, "RAN", `tier "${tierResult.tier}" must have RAN`);
    if (tierResult.state !== "RAN" || tierResult.outcome.state !== "CANDIDATE_OUTCOME") {
      assert.fail(`tier "${tierResult.tier}": expected a RAN CANDIDATE_OUTCOME, got ${JSON.stringify(tierResult)}`);
      continue;
    }
    assert.equal(
      tierResult.outcome.candidateOutcome.kind,
      "GENERATED",
      `fixture sanity: tier "${tierResult.tier}" must have produced a real GENERATED candidate for tangent evaluation to have run against`,
    );
    // The fixture's own sphere primitive carries no material and no
    // NORMAL attribute at all, so `resolveTangentNecessityEvidence`
    // truthfully reports `materialUsesTangentSpaceDetail: false` for
    // every tier -- the point of this assertion is NOT the specific
    // outcome kind, only that the worker genuinely evaluated it (i.e.
    // this field is never silently dropped by `buildTierPayload`'s own
    // base-payload spread).
    assert.notEqual(
      tierResult.outcome.tangentRepairOutcome,
      undefined,
      `tier "${tierResult.tier}": a base-payload-supplied tangentRegeneration request must produce a tangentRepairOutcome on every RAN tier`,
    );
    assert.equal(
      tierResult.outcome.tangentRepairOutcome?.kind,
      "NOT_REQUIRED",
      `tier "${tierResult.tier}": the fixture primitive has no material and no NORMAL attribute, so tangent repair must be honestly reported as NOT_REQUIRED`,
    );
  }
});

void test("TC-FIX1b (RSP-6F-D three-blocker correction, Blocker 2 -- corrects the former WK-LADDER2, which encoded the now-forbidden optional-bypass semantics): omitting tangentRegeneration from the shared base payload does NOT skip tangent evaluation on any tier -- every RAN tier's outcome still carries a real tangentRepairOutcome (this fixture's sphere primitive has no material, so honestly NOT_REQUIRED), proving evaluation is mandatory whenever a usable final candidate exists, never merely opt-in on the presence of an execution-config field", async () => {
  const runner = new ProcessingJobRunner(createGeometryCandidateOnlyTrustedWorkerEntrypoints());
  const { ladder, geometryAnalysisIdentity, notRequestedGeometryPrecisionByTier } = buildRealLadder(DEFAULT_TIER_PARAMS);
  const { payload: basePayload } = buildLadderBasePayload(geometryAnalysisIdentity);
  assert.equal(basePayload.tangentRegeneration, undefined, "fixture sanity: buildLadderBasePayload's own default payload must not request tangent regeneration");

  const result = await startCandidateLadderJob({
    runner,
    ladder,
    basePayload,
    timeoutMsPerTier: GENEROUS_TIMEOUT_MS,
    geometryPrecisionByTier: notRequestedGeometryPrecisionByTier,
  }).outcome;

  assert.equal(result.terminatedEarly, false);
  assert.equal(result.tiers.length, 3);
  for (const tierResult of result.tiers) {
    assert.equal(tierResult.state, "RAN", `tier "${tierResult.tier}" must have RAN`);
    if (tierResult.state !== "RAN" || tierResult.outcome.state !== "CANDIDATE_OUTCOME") {
      assert.fail(`tier "${tierResult.tier}": expected a RAN CANDIDATE_OUTCOME, got ${JSON.stringify(tierResult)}`);
      continue;
    }
    assert.equal(
      tierResult.outcome.candidateOutcome.kind,
      "GENERATED",
      `fixture sanity: tier "${tierResult.tier}" must have produced a real GENERATED candidate for tangent evaluation to have run against`,
    );
    assert.notEqual(
      tierResult.outcome.tangentRepairOutcome,
      undefined,
      `tier "${tierResult.tier}": RSP-6F-D Blocker 2 -- tangent correctness must be evaluated whenever a usable final candidate exists, even with tangentRegeneration omitted from the base payload; it must never be left undefined merely because that optional execution-config field was absent`,
    );
    assert.equal(
      tierResult.outcome.tangentRepairOutcome?.kind,
      "NOT_REQUIRED",
      `tier "${tierResult.tier}": the fixture primitive has no material and no NORMAL attribute, so tangent repair must be honestly reported as NOT_REQUIRED, got ${JSON.stringify(tierResult.outcome.tangentRepairOutcome)}`,
    );
  }
});

// ---------------------------------------------------------------------------
// G: per-tier outcome honesty.
// ---------------------------------------------------------------------------

void test("startCandidateLadderJob: G -- a legitimate non-GENERATED outcome (NOT_READY_FOR_SIMPLIFICATION) is preserved per-tier, never collapsed into a fake success, and the ladder still reaches every tier", async () => {
  const runner = new ProcessingJobRunner(createGeometryCandidateOnlyTrustedWorkerEntrypoints());
  const { ladder, geometryAnalysisIdentity, notRequestedGeometryPrecisionByTier } = buildRealLadder(DEFAULT_TIER_PARAMS);
  const { payload: basePayload } = buildLadderBasePayload(geometryAnalysisIdentity, { omitTranslationEligibility: true });

  const result = await startCandidateLadderJob({
    runner,
    ladder,
    basePayload,
    timeoutMsPerTier: GENEROUS_TIMEOUT_MS,
    geometryPrecisionByTier: notRequestedGeometryPrecisionByTier,
  }).outcome;

  // CANDIDATE_OUTCOME (even nested NOT_READY_FOR_SIMPLIFICATION) is NEVER
  // a terminal job state (RSP-6D §9/§10) -- the ladder must still reach
  // every tier.
  assert.equal(result.terminatedEarly, false);
  assert.equal(result.tiers.length, 3);
  for (const tierResult of result.tiers) {
    assert.equal(tierResult.state, "RAN");
    if (tierResult.state !== "RAN") continue;
    assert.equal(tierResult.outcome.state, "CANDIDATE_OUTCOME");
    if (tierResult.outcome.state === "CANDIDATE_OUTCOME") {
      assert.equal(
        tierResult.outcome.candidateOutcome.kind,
        "NOT_READY_FOR_SIMPLIFICATION",
        `tier "${tierResult.tier}": a legitimate non-GENERATED outcome must never be silently rewritten to GENERATED`,
      );
    }
  }
});

// ---------------------------------------------------------------------------
// RSP-6F-C CORR1-LADDER: SIMPLIFIER_EMPTY_RESULT non-terminal sequencing.
// ---------------------------------------------------------------------------

void test("RSP-6F-C CORR1-LADDER: a tier that collapses to zero triangles (SIMPLIFIER_EMPTY_RESULT) is never ladder-terminal -- the ladder still reaches every later tier, and each tier's own real outcome is preserved honestly, never collapsed or fabricated", async () => {
  const runner = new ProcessingJobRunner(createGeometryCandidateOnlyTrustedWorkerEntrypoints());
  // Conservative and Balanced use ordinary targets that legitimately
  // GENERATE a real reduction; Aggressive uses targetTriangleCount:1,
  // targetError:0.6 -- confirmed (see static-candidate.test.ts's own
  // CORR1-CORE1 and geometry-candidate-job.test.ts's own CORR1-WORKER1,
  // both against this exact sphere fixture) to reliably collapse to a
  // genuinely empty (0-triangle) simplifier result.
  const tierParams = {
    Conservative: { targetTriangleCount: 150, targetError: 0.02 },
    Balanced: { targetTriangleCount: 100, targetError: 0.1 },
    Aggressive: { targetTriangleCount: 1, targetError: 0.6 },
  };
  const { ladder, geometryAnalysisIdentity, notRequestedGeometryPrecisionByTier } = buildRealLadder(tierParams);
  const { payload: basePayload } = buildLadderBasePayload(geometryAnalysisIdentity);

  const result = await startCandidateLadderJob({
    runner,
    ladder,
    basePayload,
    timeoutMsPerTier: GENEROUS_TIMEOUT_MS,
    geometryPrecisionByTier: notRequestedGeometryPrecisionByTier,
  }).outcome;

  // The core CORR1-LADDER proof: SIMPLIFIER_EMPTY_RESULT on one tier
  // never stops the ladder early and is never misreported as any kind of
  // terminal/infrastructure failure.
  assert.equal(result.terminatedEarly, false);
  assert.equal(result.terminationReason, undefined);
  assert.equal(result.tiers.length, 3, "every canonical tier must be represented, whether RAN or NOT_RUN");
  assert.deepEqual(
    result.tiers.map((tierResult) => tierResult.tier),
    ["Conservative", "Balanced", "Aggressive"],
  );

  for (const tierResult of result.tiers) {
    assert.equal(tierResult.state, "RAN", `tier "${tierResult.tier}" must RAN, never NOT_RUN, when uncancelled`);
  }

  const [conservative, balanced, aggressive] = result.tiers;
  assert.ok(conservative !== undefined && balanced !== undefined && aggressive !== undefined);

  if (conservative?.state === "RAN" && conservative.outcome.state === "CANDIDATE_OUTCOME") {
    assert.equal(conservative.outcome.candidateOutcome.kind, "GENERATED", "fixture sanity: Conservative must legitimately reduce, for this to be a meaningful mixed-tier proof");
  }
  if (balanced?.state === "RAN" && balanced.outcome.state === "CANDIDATE_OUTCOME") {
    assert.equal(balanced.outcome.candidateOutcome.kind, "GENERATED", "fixture sanity: Balanced must legitimately reduce, for this to be a meaningful mixed-tier proof");
  }
  // The tier under test: a genuine SIMPLIFIER_EMPTY_RESULT, preserved
  // honestly -- never collapsed into GENERATED/NO_REDUCTION, never
  // fabricated as a terminal infrastructure failure (TIMED_OUT/CANCELLED/
  // MALFORMED_WORKER_RESULT/etc.), and never silently dropped.
  assert.equal(aggressive?.state, "RAN");
  if (aggressive?.state === "RAN") {
    assert.equal(aggressive.outcome.state, "CANDIDATE_OUTCOME");
    if (aggressive.outcome.state === "CANDIDATE_OUTCOME") {
      assert.equal(
        aggressive.outcome.candidateOutcome.kind,
        "SIMPLIFIER_EMPTY_RESULT",
        `fixture sanity: the Aggressive tier must legitimately collapse to zero triangles, got ${JSON.stringify(aggressive.outcome.candidateOutcome)}`,
      );
    }
  }
});

// ---------------------------------------------------------------------------
// RSP-6F cumulative final review -- CORR1-LADDER middle-tier correction:
// the test above only proves SIMPLIFIER_EMPTY_RESULT on the FINAL
// (Aggressive) tier, which cannot by itself distinguish "the ladder
// continues past an empty-result tier" from "the ladder simply ran out of
// tiers." This test closes that gap directly: SIMPLIFIER_EMPTY_RESULT on
// the MIDDLE (Balanced) tier, with the Aggressive tier actually executing
// -- and reaching its own real, independent outcome -- afterward.
// ---------------------------------------------------------------------------

void test("RSP-6F cumulative final review -- CORR1-LADDER middle-tier correction: a MIDDLE tier (Balanced) collapsing to SIMPLIFIER_EMPTY_RESULT never stops the ladder -- the LATER tier (Aggressive) still actually executes and reaches its own real, independent outcome", async () => {
  const runner = new ProcessingJobRunner(createGeometryCandidateOnlyTrustedWorkerEntrypoints());
  // Conservative and Aggressive reuse the exact DEFAULT_TIER_PARAMS values
  // already proven (test F) to legitimately GENERATE a real reduction on
  // this fixture. Balanced reuses the exact targetTriangleCount:1,
  // targetError:0.6 values the CORR1-LADDER test above already proved
  // (on this SAME sphere fixture) reliably collapse to a genuine
  // zero-triangle SIMPLIFIER_EMPTY_RESULT -- here assigned to the MIDDLE
  // tier instead of the final one, which is the one structural change
  // this regression needs.
  const tierParams = {
    Conservative: DEFAULT_TIER_PARAMS.Conservative,
    Balanced: { targetTriangleCount: 1, targetError: 0.6 },
    Aggressive: DEFAULT_TIER_PARAMS.Aggressive,
  };
  const { ladder, geometryAnalysisIdentity, notRequestedGeometryPrecisionByTier } = buildRealLadder(tierParams);
  const { payload: basePayload } = buildLadderBasePayload(geometryAnalysisIdentity);

  const events: CandidateLadderProgressEvent[] = [];
  const result = await startCandidateLadderJob({
    runner,
    ladder,
    basePayload,
    timeoutMsPerTier: GENEROUS_TIMEOUT_MS,
    geometryPrecisionByTier: notRequestedGeometryPrecisionByTier,
    onProgress: (event) => {
      events.push(event);
    },
  }).outcome;

  // Top-level sequencing proof: the ladder ran to genuine completion, not
  // an early stop disguised as a normal-looking result.
  assert.equal(result.terminatedEarly, false);
  assert.equal(result.terminationReason, undefined);
  assert.equal(result.tiers.length, 3, "every canonical tier must be represented, whether RAN or NOT_RUN");
  assert.deepEqual(
    result.tiers.map((tierResult) => tierResult.tier),
    ["Conservative", "Balanced", "Aggressive"],
  );
  for (const tierResult of result.tiers) {
    assert.equal(tierResult.state, "RAN", `tier "${tierResult.tier}" must RAN, never NOT_RUN, when uncancelled`);
  }

  const [conservative, balanced, aggressive] = result.tiers;
  assert.ok(conservative !== undefined && balanced !== undefined && aggressive !== undefined);

  if (conservative?.state === "RAN" && conservative.outcome.state === "CANDIDATE_OUTCOME") {
    assert.equal(conservative.outcome.candidateOutcome.kind, "GENERATED", "fixture sanity: Conservative must legitimately reduce, for this to be a meaningful mixed-tier proof");
  }

  // The core proof, part 1: the MIDDLE tier genuinely collapses to zero
  // triangles, preserved honestly -- never collapsed into GENERATED/
  // NO_REDUCTION, never fabricated as a terminal infrastructure failure,
  // and never silently dropped.
  assert.equal(balanced?.state, "RAN");
  if (balanced?.state === "RAN") {
    assert.equal(balanced.outcome.state, "CANDIDATE_OUTCOME");
    if (balanced.outcome.state === "CANDIDATE_OUTCOME") {
      assert.equal(
        balanced.outcome.candidateOutcome.kind,
        "SIMPLIFIER_EMPTY_RESULT",
        `fixture sanity: the Balanced (middle) tier must legitimately collapse to zero triangles, got ${JSON.stringify(balanced.outcome.candidateOutcome)}`,
      );
      // No fabricated candidate and no later-stage evaluation against a
      // topology outcome that never produced a usable candidate to
      // evaluate anything against.
      assert.equal(balanced.outcome.tangentRepairOutcome, undefined, "no fabricated tangentRepairOutcome for a SIMPLIFIER_EMPTY_RESULT tier");
      assert.equal(balanced.outcome.geometryPrecisionOutcome, undefined, "Stage 40 must never run for a SIMPLIFIER_EMPTY_RESULT tier");
      assert.equal(balanced.outcome.preservationEvaluation, undefined, "Stage 100 must never run for a SIMPLIFIER_EMPTY_RESULT tier");
    }
  }

  // The core proof, part 2: the LATER tier (Aggressive) is not merely
  // "represented" -- it genuinely, independently executes ITS OWN real
  // simplification and reaches its own real, non-fabricated outcome, on
  // exactly the same base geometry (RSP-6D §7 sibling-candidate rule:
  // tiers are independent, never chained from a prior tier's output, so
  // Balanced's empty result cannot itself explain or contaminate
  // Aggressive's own real GENERATED outcome below).
  assert.equal(aggressive?.state, "RAN");
  if (aggressive?.state === "RAN") {
    assert.equal(aggressive.outcome.state, "CANDIDATE_OUTCOME");
    if (aggressive.outcome.state === "CANDIDATE_OUTCOME") {
      assert.equal(
        aggressive.outcome.candidateOutcome.kind,
        "GENERATED",
        `fixture sanity: the Aggressive tier must legitimately, independently reduce AFTER the Balanced tier's empty collapse, got ${JSON.stringify(aggressive.outcome.candidateOutcome)}`,
      );
    }
  }

  // The core proof, part 3 -- direct progress-event evidence (not just
  // final-state inference) that Aggressive actually ran its own real
  // simplifier pass strictly after Balanced's empty collapse: Balanced's
  // own phase stream never claims CANDIDATE_READY (nothing to be "ready"
  // for -- SIMPLIFYING produced zero triangles), while Aggressive's own
  // phase stream genuinely DOES reach CANDIDATE_READY, and no tier's
  // progress events ever interleave with another's (RSP-6D §8.D/§11 "at
  // most one active heavy worker").
  const balancedPhases = events.filter((event) => event.tierIndex === 1).map((event) => event.childPhase.phase);
  assert.ok(balancedPhases.includes("PARSING"), "Balanced must have genuinely started and run, not been skipped");
  assert.ok(!balancedPhases.includes("CANDIDATE_READY"), "Balanced must never report a fabricated CANDIDATE_READY for a SIMPLIFIER_EMPTY_RESULT outcome");

  const aggressivePhases = events.filter((event) => event.tierIndex === 2).map((event) => event.childPhase.phase);
  assert.ok(aggressivePhases.includes("SIMPLIFYING"), "Aggressive must genuinely run its own simplifier pass, not be skipped or short-circuited by Balanced's empty collapse");
  assert.ok(aggressivePhases.includes("CANDIDATE_READY"), "Aggressive must genuinely reach CANDIDATE_READY on its own real GENERATED outcome, proving it actually executed after Balanced");

  const tierIndexSequence = events.map((event) => event.tierIndex);
  const nonDecreasing = tierIndexSequence.every((value, index) => index === 0 || value >= (tierIndexSequence[index - 1] ?? 0));
  assert.ok(nonDecreasing, "progress events for different tiers must never interleave -- Aggressive's own events must all follow Balanced's, never precede or interleave with them");
});

// ---------------------------------------------------------------------------
// H: cancellation.
// ---------------------------------------------------------------------------

void test("startCandidateLadderJob: H -- cancelling immediately after start cancels the active tier's child job and prevents later tiers from starting, retaining completed-tier evidence", async () => {
  const runner = new ProcessingJobRunner(createGeometryCandidateOnlyTrustedWorkerEntrypoints());
  const { ladder, geometryAnalysisIdentity, notRequestedGeometryPrecisionByTier } = buildRealLadder(DEFAULT_TIER_PARAMS);
  const { payload: basePayload } = buildLadderBasePayload(geometryAnalysisIdentity);

  const handle = startCandidateLadderJob({
    runner,
    ladder,
    basePayload,
    timeoutMsPerTier: GENEROUS_TIMEOUT_MS,
    geometryPrecisionByTier: notRequestedGeometryPrecisionByTier,
  });
  handle.cancel();
  const result = await handle.outcome;

  assert.equal(result.terminatedEarly, true);
  assert.ok(typeof result.terminationReason === "string" && result.terminationReason.length > 0);
  assert.equal(result.tiers.length, 3);

  const [first, second, third] = result.tiers;
  assert.ok(first !== undefined && second !== undefined && third !== undefined);

  // The first (Conservative) tier was active when cancel() was requested:
  // its own real child job is cancelled and its outcome is recorded
  // normally (RSP-6D §10 -- "already completed tier evidence is
  // retained", and a cancelled-in-flight tier's own CANCELLED outcome is
  // exactly that kind of evidence, not a fabricated result).
  assert.equal(first.state, "RAN");
  if (first.state === "RAN") {
    assert.equal(first.outcome.state, "CANCELLED");
    assert.ok(!("candidateOutcome" in first.outcome));
  }

  // No later tier is ever started once a stop has been requested -- both
  // are explicitly represented as NOT_RUN, never fabricated as any kind
  // of success or failure.
  assert.equal(second.state, "NOT_RUN");
  assert.equal(third.state, "NOT_RUN");
});

// ---------------------------------------------------------------------------
// I: timeout / infra failure.
// ---------------------------------------------------------------------------

void test("startCandidateLadderJob: I -- an extremely short per-tier timeout produces TIMED_OUT on the active tier and leaves later tiers explicitly NOT_RUN, never fabricated", async () => {
  const runner = new ProcessingJobRunner(createGeometryCandidateOnlyTrustedWorkerEntrypoints());
  const { ladder, geometryAnalysisIdentity, notRequestedGeometryPrecisionByTier } = buildRealLadder(DEFAULT_TIER_PARAMS);
  const { payload: basePayload } = buildLadderBasePayload(geometryAnalysisIdentity);

  const result = await startCandidateLadderJob({
    runner,
    ladder,
    basePayload,
    timeoutMsPerTier: 1,
    geometryPrecisionByTier: notRequestedGeometryPrecisionByTier,
  }).outcome;

  assert.equal(result.terminatedEarly, true);
  assert.ok(typeof result.terminationReason === "string" && result.terminationReason.length > 0);

  const [first, second, third] = result.tiers;
  assert.ok(first !== undefined && second !== undefined && third !== undefined);

  assert.equal(first.state, "RAN");
  if (first.state === "RAN") {
    assert.equal(first.outcome.state, "TIMED_OUT");
    assert.ok(!("candidateOutcome" in first.outcome));
  }
  assert.equal(second.state, "NOT_RUN");
  assert.equal(third.state, "NOT_RUN");
});

// ---------------------------------------------------------------------------
// J: progress honesty.
// ---------------------------------------------------------------------------

void test("startCandidateLadderJob: J -- ladder-level progress carries correct tier/tierIndex/tierCount context over the real, unmodified per-tier phases, strictly in tier order, with no fabricated fine-grained progress", async () => {
  const runner = new ProcessingJobRunner(createGeometryCandidateOnlyTrustedWorkerEntrypoints());
  const { ladder, geometryAnalysisIdentity, notRequestedGeometryPrecisionByTier } = buildRealLadder(DEFAULT_TIER_PARAMS);
  const { payload: basePayload } = buildLadderBasePayload(geometryAnalysisIdentity);

  const events: CandidateLadderProgressEvent[] = [];
  const result = await startCandidateLadderJob({
    runner,
    ladder,
    basePayload,
    timeoutMsPerTier: GENEROUS_TIMEOUT_MS,
    geometryPrecisionByTier: notRequestedGeometryPrecisionByTier,
    onProgress: (event) => {
      events.push(event);
    },
  }).outcome;

  assert.equal(result.terminatedEarly, false);
  assert.ok(events.length > 0);

  // Every event must carry correct, closed-vocabulary tier context, and
  // tierCount must always be the full ladder size (3) -- never a
  // per-remaining-tier count.
  for (const event of events) {
    assert.ok(["Conservative", "Balanced", "Aggressive"].includes(event.tier));
    assert.equal(event.tierCount, 3);
    assert.ok(Number.isInteger(event.tierIndex) && event.tierIndex >= 0 && event.tierIndex < 3);
    assert.equal(ladder.tiers[event.tierIndex]?.tier, event.tier, "tierIndex must correctly locate this event's own tier within the ladder's canonical order");
    // RSP-6D §12: only the real, unmodified RSP-6C worker phases are ever
    // reported -- never a fabricated fine-grained meshoptimizer
    // percentage or a synthetic ladder-only phase name.
    assert.ok(["PARSING", "PREPARING", "SIMPLIFYING", "CANDIDATE_READY"].includes(event.childPhase.phase ?? ""));
  }

  // Strictly increasing tierIndex across the whole event stream (no
  // interleaving) is itself evidence that at most one tier's child job
  // was ever active at a time (RSP-6D §8.D/§11 "at most one active heavy
  // worker").
  const tierIndexSequence = events.map((event) => event.tierIndex);
  const nonDecreasing = tierIndexSequence.every((value, index) => index === 0 || value >= (tierIndexSequence[index - 1] ?? 0));
  assert.ok(nonDecreasing, "progress events for different tiers must never interleave");

  // CANDIDATE_READY only ever appears for a tier that actually reached
  // GENERATED -- proven here for the DEFAULT_TIER_PARAMS all-GENERATED
  // run; the complementary "never CANDIDATE_READY for a non-GENERATED
  // tier" case is proven by the next test in this file, reusing the same
  // omitTranslationEligibility fixture item G already established.
  const candidateReadyTierIndices = events.filter((event) => event.childPhase.phase === "CANDIDATE_READY").map((event) => event.tierIndex);
  assert.deepEqual(new Set(candidateReadyTierIndices), new Set([0, 1, 2]));
});

void test("startCandidateLadderJob: J2 -- no fake CANDIDATE_READY (or SIMPLIFYING) is ever reported for a tier whose outcome is decided before the simplifier runs", async () => {
  const runner = new ProcessingJobRunner(createGeometryCandidateOnlyTrustedWorkerEntrypoints());
  const { ladder, geometryAnalysisIdentity, notRequestedGeometryPrecisionByTier } = buildRealLadder(DEFAULT_TIER_PARAMS);
  const { payload: basePayload } = buildLadderBasePayload(geometryAnalysisIdentity, { omitTranslationEligibility: true });

  const events: CandidateLadderProgressEvent[] = [];
  const result = await startCandidateLadderJob({
    runner,
    ladder,
    basePayload,
    timeoutMsPerTier: GENEROUS_TIMEOUT_MS,
    geometryPrecisionByTier: notRequestedGeometryPrecisionByTier,
    onProgress: (event) => {
      events.push(event);
    },
  }).outcome;

  assert.equal(result.terminatedEarly, false);
  const phases = events.map((event) => event.childPhase.phase);
  assert.ok(!phases.includes("SIMPLIFYING"));
  assert.ok(!phases.includes("CANDIDATE_READY"));
  assert.ok(phases.includes("PARSING"));
  assert.ok(phases.includes("PREPARING"));
});

// ---------------------------------------------------------------------------
// CORR1 BLOCKER 3: a NESTED candidate-level IDENTITY_MISMATCH
// (state: "CANDIDATE_OUTCOME", candidateOutcome.kind: "IDENTITY_MISMATCH")
// is terminal for the ladder -- an integrity failure of the shared basis,
// distinct from every other CANDIDATE_OUTCOME kind, which stays honest and
// non-terminal. `isTerminalOutcome()` is the single, exact implementation
// of this rule (see geometry-candidate-ladder-job.ts's own module doc
// comment); it is unit-tested here directly against real, correctly-typed
// `GeometryCandidateJobOutcome` VALUES -- not a mocked worker or a faked
// execution, just direct construction of an already-fully-specified,
// closed, plain-data discriminated-union value, exactly like
// `candidate-ladder.test.ts`'s own E-series fixture values. This is the
// right level of test for this distinction: the real worker's own current
// wiring always derives `request.geometryPreparationResult.identity` and
// `request.identity` from the SAME claimed payload identity (confirmed by
// direct inspection of geometry-candidate-worker.ts and
// geometry-candidate-adapter.ts), so a nested IDENTITY_MISMATCH is not
// reachable through today's single real worker call -- it exists as a
// defense-in-depth check in RSP-6C's own pure core
// (static-candidate.ts's own `identitiesMatch` step) for callers who
// invoke it directly with independently-sourced preparation results. The
// sequencing behaviour itself (that a terminal signal produces a
// verbatim-recorded RAN tier followed by NOT_RUN tiers) is already proven
// against the real worker/job path by test items H and I above, via the
// EXACT SAME `stopReason` mechanism this predicate feeds -- BLOCKER 3 only
// changes WHEN that mechanism fires, so a focused, direct test of the new
// predicate is a complete proof, not a shortcut.
// ---------------------------------------------------------------------------

/** A minimal, explicitly-labelled test-only fixture: only `.state` and (when applicable) `.candidateOutcome.kind` are meaningful to `isTerminalOutcome()` -- the other CANDIDATE_OUTCOME fields are structurally required by the real type but irrelevant to the function under test, so they are filled with cheap placeholder values under a narrow, clearly-commented cast (never used to bypass type-checking of anything this test actually asserts on). */
function buildCandidateOutcomeJobOutcome(
  candidateOutcomeKind: StaticGeometryCandidateOutcome["kind"],
  /** RSP-6E §40/CORR1 Blocker B: optional, since most existing callers of this fixture predate preservation evaluation entirely -- an omitted evaluation exercises the exact same "legacy, no preservationValidation requested" shape those tests already cover. */
  preservationEvaluation?: GeometryCandidatePreservationEvaluationOutcome,
): GeometryCandidateJobOutcome {
  const candidateOutcome = (
    candidateOutcomeKind === "GENERATED"
      ? { kind: "GENERATED", reason: undefined, candidate: {} }
      : { kind: candidateOutcomeKind, reason: `test fixture placeholder for candidateOutcome.kind === "${candidateOutcomeKind}"` }
  ) as unknown as StaticGeometryCandidateOutcome;
  return {
    state: "CANDIDATE_OUTCOME",
    preparationResult: {} as unknown as GeometryPreparationResult,
    mutationApplied: false,
    appliedRepairKinds: [] as readonly GeometryRepairKind[],
    vertexStreamKnowledge: {} as unknown as VertexStreamKnowledge,
    candidateOutcome,
    ...(preservationEvaluation === undefined ? {} : { preservationEvaluation }),
  };
}

/** RSP-6E §40/CORR1 Blocker B: a minimal-but-type-correct `EVALUATED` preservation-evaluation outcome carrying the given gate status -- only `overallStatus` varies per test; every other field is real, validly-shaped placeholder evidence (mirrors `geometry-candidate-job.test.ts`'s own `buildPreservationEvaluationFixture`, deliberately duplicated per this repo's test-file self-containment convention). */
function buildEvaluatedPreservationOutcome(overallStatus: GeometryPreservationGateStatus): GeometryCandidatePreservationEvaluationOutcome {
  const evaluation: GeometryCandidatePreservationEvaluation = {
    version: GEOMETRY_PRESERVATION_EVALUATION_VERSION,
    identity: { sourceGraphHash: "sha256:x", primitiveLocatorValue: "prim:0", meshLocatorValue: "mesh:0" },
    logicalOutputIdentity: createLogicalOutputIdentity("logical-output:isTerminalOutcome-preservation-fixture"),
    overallStatus,
    silhouette: { perView: [], worstMeasuredView: undefined, meanXorOverUnionOfMeasuredViews: undefined },
    thinParts: [],
    uvSeams: notApplicable("test fixture"),
    materialBoundaries: notApplicable("test fixture"),
    // RSP-6F-C §11: mirrors geometry-candidate-job.test.ts's own fixture
    // (see that file's comment) -- deliberately duplicated per this repo's
    // test-file self-containment convention.
    finalGeometryDegeneracy: measured({
      candidateTriangleCount: 0,
      preStage40ZeroAreaTriangleCount: 0,
      finalZeroAreaTriangleCount: 0,
      introducedZeroAreaTriangleCount: 0,
      introducedZeroAreaTriangleLocations: [],
      preStage40CollapsedEdgeCount: 0,
      finalCollapsedEdgeCount: 0,
      introducedCollapsedEdgeCount: 0,
      introducedCollapsedEdgeLocations: [],
    }),
    // RSP-6G-C: required attribute-quantization evidence + gate coverage.
    attributeQuantization: {
      normal: notApplicable("test fixture"),
      texcoord: notApplicable("test fixture"),
    },
    gateCoverage: { configuredKinds: [], evaluatedKinds: [], unmeasuredKinds: [], isEmpty: true },
    diagnostics: [],
    evaluator: { implementationCapability: "GEOMETRY_PRESERVATION_EVALUATION", implementationVersion: GEOMETRY_PRESERVATION_EVALUATION_VERSION, determinismClass: "LOGICALLY_DETERMINISTIC" },
  };
  return { kind: "EVALUATED", evaluation };
}

void test("isTerminalOutcome: every NORMAL nested candidateOutcome.kind stays non-terminal (GENERATED, NO_REDUCTION, NOT_READY_FOR_SIMPLIFICATION, UNSUPPORTED_PRIMITIVE, RESOURCE_LIMIT, SIMPLIFIER_UNSUPPORTED, INVALID_REQUEST, PRESERVATION_INPUT_UNAVAILABLE)", () => {
  const normalKinds: readonly StaticGeometryCandidateOutcome["kind"][] = [
    "GENERATED",
    "NO_REDUCTION",
    "NOT_READY_FOR_SIMPLIFICATION",
    "UNSUPPORTED_PRIMITIVE",
    "RESOURCE_LIMIT",
    "SIMPLIFIER_UNSUPPORTED",
    "INVALID_REQUEST",
    // RSP-6F-C CORR1: the new SIMPLIFIER_EMPTY_RESULT outcome kind (a
    // real, valid request for which the admitted MeshoptSimplifier
    // baseline genuinely executed but returned a zero-length index
    // buffer) is exactly as "normal" as RESOURCE_LIMIT/NOT_READY_FOR_SIMPLIFICATION
    // here -- it is candidate-generation evidence, never a shared-basis
    // integrity failure like IDENTITY_MISMATCH, so it must never become
    // a ladder-terminal state. `isTerminalOutcome`'s own implementation
    // already classifies any OTHER nested kind -- this one included --
    // as non-terminal automatically, with no code change required; this
    // case proves that classification explicitly, so a future edit to
    // `isTerminalOutcome` cannot silently start treating it as terminal.
    // (See "RSP-6F-C CORR1-LADDER" below for the real end-to-end proof
    // over an actual three-tier ladder run.)
    "SIMPLIFIER_EMPTY_RESULT",
    // CORR2 §20/Blocker 1: the new PRESERVATION_INPUT_UNAVAILABLE outcome
    // kind (a per-tier preservation-input resolution failure, decided
    // BEFORE simplification ever runs) is exactly as "normal" as
    // RESOURCE_LIMIT/NOT_READY_FOR_SIMPLIFICATION here -- it is never a
    // shared-basis integrity failure like IDENTITY_MISMATCH, so it must
    // never become a ladder-terminal state. `isTerminalOutcome`'s own
    // implementation (an explicit `TERMINAL_JOB_STATES` outer-state set
    // plus exactly one special-cased nested kind, "IDENTITY_MISMATCH")
    // already classifies any OTHER nested kind -- this one included --
    // as non-terminal automatically, with no code change required; this
    // case proves that classification explicitly, so a future edit to
    // `isTerminalOutcome` cannot silently start treating it as terminal.
    "PRESERVATION_INPUT_UNAVAILABLE",
  ];
  for (const kind of normalKinds) {
    const outcome = buildCandidateOutcomeJobOutcome(kind);
    assert.equal(isTerminalOutcome(outcome), false, `candidateOutcome.kind === "${kind}" must remain a normal, non-terminal per-tier outcome`);
  }
});

void test("isTerminalOutcome (CORR1 BLOCKER 3): a NESTED candidateOutcome.kind === IDENTITY_MISMATCH IS terminal, unlike every other CANDIDATE_OUTCOME kind", () => {
  const outcome = buildCandidateOutcomeJobOutcome("IDENTITY_MISMATCH");
  assert.equal(outcome.state, "CANDIDATE_OUTCOME", "sanity: the OUTER state is still the normal CANDIDATE_OUTCOME shape");
  assert.equal(isTerminalOutcome(outcome), true, "a nested candidate-level IDENTITY_MISMATCH must be treated as terminal for the ladder (CORR1 BLOCKER 3)");
});

void test("isTerminalOutcome: every outer infrastructural terminal state remains terminal (unaffected by the BLOCKER 3 fix)", () => {
  const outerTerminalOutcomes: readonly GeometryCandidateJobOutcome[] = [
    { state: "PRIMITIVE_NOT_FOUND", reason: "test fixture" },
    { state: "BLOCKED_MISSING_REQUIRED_EXTENSION", extensionName: "test-extension" },
    { state: "READ_FAILED", reason: "test fixture" },
    { state: "IDENTITY_MISMATCH", reason: "test fixture -- this is the OUTER host-side state, distinct from the nested one above" },
    { state: "MALFORMED_WORKER_RESULT" },
    { state: "FAILED", failure: { kind: "WORKER_ERROR", message: "test fixture" } as unknown as GeometryCandidateJobOutcome extends { state: "FAILED"; failure: infer F } ? F : never },
    { state: "CANCELLED" },
    { state: "TIMED_OUT", timeoutMs: 1 },
  ];
  for (const outcome of outerTerminalOutcomes) {
    assert.equal(isTerminalOutcome(outcome), true, `outer state "${outcome.state}" must remain terminal`);
  }
});

void test("startCandidateLadderJob: BLOCKER 3 regression -- the ladder's own sequencing loop calls isTerminalOutcome (not a stale TERMINAL_JOB_STATES-only check) for a REAL run that legitimately reaches GENERATED on every tier", async () => {
  // A real, uncancelled, all-GENERATED run (item F's own scenario) must
  // NOT be affected by the BLOCKER 3 predicate change -- every tier's
  // real nested candidateOutcome.kind is GENERATED, never IDENTITY_MISMATCH,
  // so isTerminalOutcome must still return false for all three and the
  // ladder must still reach every tier, exactly as item F already proves
  // in detail. This is a narrow regression check that the swap from
  // `TERMINAL_JOB_STATES.has(outcome.state)` to `isTerminalOutcome(outcome)`
  // did not change real, everyday behaviour.
  const runner = new ProcessingJobRunner(createGeometryCandidateOnlyTrustedWorkerEntrypoints());
  const { ladder, geometryAnalysisIdentity, notRequestedGeometryPrecisionByTier } = buildRealLadder(DEFAULT_TIER_PARAMS);
  const { payload: basePayload } = buildLadderBasePayload(geometryAnalysisIdentity);

  const result = await startCandidateLadderJob({
    runner,
    ladder,
    basePayload,
    timeoutMsPerTier: GENEROUS_TIMEOUT_MS,
    geometryPrecisionByTier: notRequestedGeometryPrecisionByTier,
  }).outcome;

  assert.equal(result.terminatedEarly, false);
  for (const tierResult of result.tiers) {
    assert.equal(tierResult.state, "RAN");
    if (tierResult.state !== "RAN") continue;
    assert.equal(tierResult.outcome.state, "CANDIDATE_OUTCOME");
    if (tierResult.outcome.state === "CANDIDATE_OUTCOME") {
      assert.equal(tierResult.outcome.candidateOutcome.kind, "GENERATED");
    }
  }
});

// ---------------------------------------------------------------------------
// RSP-6E §40/CORR1 Blocker B: preservation-evaluation gate status is never
// a ladder-level stopping condition, and preservationValidation threads
// per-tier (not as a shared base-payload value).
// ---------------------------------------------------------------------------

void test("isTerminalOutcome (RSP-6E §40/CORR1 Blocker B): every preservation gate status, including BLOCKED, leaves a GENERATED candidateOutcome non-terminal", () => {
  for (const overallStatus of GEOMETRY_PRESERVATION_GATE_STATUSES) {
    const outcome = buildCandidateOutcomeJobOutcome("GENERATED", buildEvaluatedPreservationOutcome(overallStatus));
    assert.equal(
      isTerminalOutcome(outcome),
      false,
      `a GENERATED candidateOutcome carrying preservationEvaluation.overallStatus === "${overallStatus}" must remain non-terminal -- a preservation gate verdict is per-tier advisory evidence, never a ladder-level integrity failure of the shared prepared basis`,
    );
  }
});

void test("isTerminalOutcome (RSP-6E §40/CORR1 Blocker B): a BLOCKED preservation gate status does not rescue -- or otherwise affect -- a genuine nested IDENTITY_MISMATCH, which stays terminal", () => {
  const outcome = buildCandidateOutcomeJobOutcome("IDENTITY_MISMATCH", buildEvaluatedPreservationOutcome("BLOCKED"));
  assert.equal(
    isTerminalOutcome(outcome),
    true,
    "the two checks are independent: candidateOutcome.kind === IDENTITY_MISMATCH is terminal regardless of what preservationEvaluation.overallStatus says",
  );
});

/**
 * RSP-6E §40/CORR1 Blocker B: builds a real three-tier ladder where every
 * tier's own resolved recipe carries a real `preservation.simplification`
 * intent (required at every tier once `basePayload.preservationResourceBudget`
 * is supplied -- see `geometry-candidate-worker-protocol.ts`'s own
 * cross-field payload validation), but ONLY the Conservative tier's recipe
 * also carries `preservation.validation` -- so only `tierIntent.preservationValidation`
 * for that ONE tier is defined; the Balanced and Aggressive tiers'
 * `preservationValidation` stays `undefined`, exactly like E1's own
 * "simplification only, no validation" case.
 */
const BASELINE_PRESERVATION_SIMPLIFICATION: JsonValue = {
  mode: "BASELINE",
  protectPrimitiveBorders: false,
  protectUvSeams: false,
  attributeWeights: [],
  fallback: "NONE",
};

const SINGLE_VIEW_VALIDATION_POLICY: JsonValue = {
  referenceViews: [{ viewId: "front", clipFromPreparedPosition: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1], rasterWidth: 32, rasterHeight: 32 }],
  gatePolicy: {},
};

const GENEROUS_PRESERVATION_RESOURCE_BUDGET = {
  maxInputTriangleCount: 10_000,
  maxProtectedEdgeCount: 10_000,
  maxReferenceViewCount: 4,
  maxRasterWidth: 64,
  maxRasterHeight: 64,
  maxTotalRasterPixels: 100_000,
  maxAttributeScalarCount: 1_000,
  maxEdgeRecordsForPreservationAnalysis: 10_000,
  maxReportedMissingEdgeLocations: 100,
  maxReportedThinRegionLocations: 100,
};

function buildPerTierPreservationLadder(): RealLadderFixture {
  const conservativeRecipe = buildResolvedRecipeForTier({
    ladderTier: "Conservative",
    ...DEFAULT_TIER_PARAMS.Conservative,
    preservation: { simplification: BASELINE_PRESERVATION_SIMPLIFICATION, validation: SINGLE_VIEW_VALIDATION_POLICY },
  });
  const geometryAnalysisIdentity: GeometryAnalysisIdentity = {
    sourceGraphHash: conservativeRecipe.sourceGraphHash,
    primitiveLocatorValue: createPrimitiveStructuralLocator(conservativeRecipe.sourceGraphHash, 0, 0).value,
    meshLocatorValue: createMeshStructuralLocator(conservativeRecipe.sourceGraphHash, 0).value,
    contentSelectionIdentityValue: conservativeRecipe.contentSelectionIdentity,
  };
  const toolchainManifest = buildPreservationToolchainManifest();
  const toolchainIdentity = buildPreservationToolchainIdentity();

  // Balanced/Aggressive: `preservation.simplification` present (required
  // once the shared base payload's `preservationResourceBudget` is
  // supplied for every tier), but no `validation` -- E1's own shape.
  const balancedRecipe = buildResolvedRecipeForTier({
    ladderTier: "Balanced",
    ...DEFAULT_TIER_PARAMS.Balanced,
    preservation: { simplification: BASELINE_PRESERVATION_SIMPLIFICATION },
  });
  const aggressiveRecipe = buildResolvedRecipeForTier({
    ladderTier: "Aggressive",
    ...DEFAULT_TIER_PARAMS.Aggressive,
    preservation: { simplification: BASELINE_PRESERVATION_SIMPLIFICATION },
  });

  const parsedTiers = [conservativeRecipe, balancedRecipe, aggressiveRecipe].map((resolvedRecipe) => {
    const outcome = parseCandidateLadderTierIntent({ resolvedRecipe, toolchainIdentity, toolchainManifest, geometryAnalysisIdentity });
    assert.equal(outcome.kind, "PARSED", `fixture setup: expected PARSED, got ${outcome.kind}${"reason" in outcome ? ` (${outcome.reason})` : ""}`);
    if (outcome.kind !== "PARSED") throw new Error("unreachable");
    return outcome.tierIntent;
  });

  assert.notEqual(parsedTiers[0]?.preservationValidation, undefined, "fixture sanity: Conservative must carry a parsed preservationValidation");
  assert.equal(parsedTiers[1]?.preservationValidation, undefined, "fixture sanity: Balanced must NOT carry a parsed preservationValidation");
  assert.equal(parsedTiers[2]?.preservationValidation, undefined, "fixture sanity: Aggressive must NOT carry a parsed preservationValidation");

  const assembly = assembleCandidateLadder(parsedTiers);
  assert.equal(assembly.kind, "ASSEMBLED", `fixture setup: expected ASSEMBLED, got ${assembly.kind}`);
  if (assembly.kind !== "ASSEMBLED") throw new Error("unreachable");

  return {
    ladder: assembly.ladder,
    geometryAnalysisIdentity,
    notRequestedGeometryPrecisionByTier: {
      Conservative: deriveNotRequestedGeometryPrecisionBinding(conservativeRecipe, geometryAnalysisIdentity, toolchainIdentity, toolchainManifest),
      Balanced: deriveNotRequestedGeometryPrecisionBinding(balancedRecipe, geometryAnalysisIdentity, toolchainIdentity, toolchainManifest),
      Aggressive: deriveNotRequestedGeometryPrecisionBinding(aggressiveRecipe, geometryAnalysisIdentity, toolchainIdentity, toolchainManifest),
    },
  };
}

void test("startCandidateLadderJob (RSP-6E §40/CORR1 Blocker B): preservationValidation threads per-tier through the real worker/job path -- only the tier whose OWN resolved recipe requested it receives preservationEvaluation, never a shared/leaked value from another tier", async () => {
  const runner = new ProcessingJobRunner(createGeometryCandidateOnlyTrustedWorkerEntrypoints());
  const { ladder, geometryAnalysisIdentity, notRequestedGeometryPrecisionByTier } = buildPerTierPreservationLadder();
  const { payload: basePayloadWithoutBudget } = buildLadderBasePayload(geometryAnalysisIdentity);
  // `preservationResourceBudget` is a genuine orchestration-level constant
  // (like `domainResourceBudget`) and so is shared across every tier via
  // the base payload -- see `CandidateLadderBasePayload`'s own doc
  // comment. This is exactly what makes the per-tier assertion below
  // meaningful: every tier gets the SAME resource budget, so only a
  // correctly-threaded, tier-owned `preservationValidation` can explain
  // why Conservative alone produces evaluation evidence.
  const basePayload: CandidateLadderBasePayload = { ...basePayloadWithoutBudget, preservationResourceBudget: GENEROUS_PRESERVATION_RESOURCE_BUDGET };

  const result = await startCandidateLadderJob({
    runner,
    ladder,
    basePayload,
    timeoutMsPerTier: GENEROUS_TIMEOUT_MS,
    geometryPrecisionByTier: notRequestedGeometryPrecisionByTier,
  }).outcome;

  assert.equal(result.terminatedEarly, false, `expected every tier to run; terminationReason: ${String(result.terminationReason)}`);
  assert.equal(result.tiers.length, 3);

  const byTier = new Map(result.tiers.map((tierResult) => [tierResult.tier, tierResult]));
  const conservative = byTier.get("Conservative");
  const balanced = byTier.get("Balanced");
  const aggressive = byTier.get("Aggressive");
  assert.ok(conservative !== undefined && balanced !== undefined && aggressive !== undefined);

  for (const tierResult of [conservative, balanced, aggressive]) {
    assert.equal(tierResult?.state, "RAN", `tier "${String(tierResult?.tier)}" must have RAN (not NOT_RUN) -- every tier's own payload must pass the worker-protocol payload guard`);
  }

  // Conservative alone requested validation -- and alone produced a real
  // GENERATED candidate together with real evaluation evidence.
  if (conservative?.state === "RAN" && conservative.outcome.state === "CANDIDATE_OUTCOME") {
    assert.equal(conservative.outcome.candidateOutcome.kind, "GENERATED", "fixture sanity: Conservative's own real reduction must have produced a GENERATED candidate for evaluation to have run against");
    assert.notEqual(
      conservative.outcome.preservationEvaluation,
      undefined,
      "Conservative's OWN preservationValidation must have produced real evaluation evidence on its own tier outcome",
    );
  } else {
    assert.fail(`expected Conservative to be a RAN CANDIDATE_OUTCOME, got ${JSON.stringify(conservative)}`);
  }

  // Balanced and Aggressive never requested validation -- even though
  // they share the SAME base-payload preservationResourceBudget as
  // Conservative, and even though Conservative's own preservationValidation
  // ran immediately before them in the same sequential loop -- so neither
  // must carry any evaluation evidence at all. A failure here would mean
  // `buildTierPayload` leaked one tier's preservationValidation into
  // another tier's payload instead of threading each tier's own value.
  for (const tierResult of [balanced, aggressive]) {
    if (tierResult?.state === "RAN" && tierResult.outcome.state === "CANDIDATE_OUTCOME") {
      assert.equal(
        tierResult.outcome.preservationEvaluation,
        undefined,
        `tier "${tierResult.tier}" never requested preservationValidation and must NOT carry preservationEvaluation`,
      );
    } else {
      assert.fail(`expected tier "${String(tierResult?.tier)}" to be a RAN CANDIDATE_OUTCOME, got ${JSON.stringify(tierResult)}`);
    }
  }
});


// ---------------------------------------------------------------------------
// RSP-6F-B §19/§60, CORR2 (RSP-6F-A+B, this milestone) Blocker 1: Geometry
// Precision and the candidate-ladder tier are fully independent axes --
// any subset of tiers may request Geometry Precision, and any two tiers
// may request the identical policy or two different ones. Before CORR2,
// `geometryPrecision` lived on the SHARED `CandidateLadderBasePayload`
// (never on a per-tier `CandidateLadderTierIntent`) and `buildTierPayload`'s
// own `...basePayload` spread threaded one IDENTICAL, UNVERIFIED Geometry
// Precision request into every tier -- with no structural proof it was
// ever derived from the same resolved recipe as that tier's own
// `logicalOutputIdentity` (CORR2 Blocker 1's confirmed defect). CORR2
// closes this: each tier now supplies its own `GeometryPrecisionTierIntent`
// via `StartCandidateLadderJobInput.geometryPrecisionByTier`, parsed from
// a resolved recipe carrying BOTH that tier's own SimplifyMesh operation
// and its QuantizeGeometryPositions operation, and
// `findGeometryPrecisionTierIntentMismatch` verifies the binding before
// either tier's own values are ever used. The tests immediately below
// still prove Geometry Precision requests MAY be applied identically
// across tiers (§19/§60's own determinism proof: three tiers are three
// genuinely independent worker invocations -- real, separate
// `node:worker_threads` Workers, RSP-6D §8.D "AT MOST ONE ACTIVE HEAVY
// CHILD JOB", sequential, never shared state -- each re-parsing its own
// fresh Document and independently resolving the mesh-shared basis from
// it; the SAME resolved origin across all three proves basis resolution
// is genuinely deterministic given the same source mesh, not an artifact
// of in-process worker reuse), now WITH CORR2's own structural binding
// verified per tier rather than via an unverified shared wire field. The
// CORR2 Blocker 1 section further below adds the required regressions for
// the binding itself: different-per-tier identities, and fail-closed
// rejection of a stale/misassembled pairing.
// ---------------------------------------------------------------------------

const GENEROUS_BASIS_RESOURCE_BUDGET = { maxMeshPrimitiveCount: 10, maxAggregatePositionVertexCount: 10_000, maxAggregatePositionScalarCount: 100_000 };
const GENEROUS_QUANTIZATION_RESOURCE_BUDGET = { maxVertexCount: 10_000, maxScalarCount: 100_000, maxOutputBufferBytes: 10_000_000 };

void test("startCandidateLadderJob (RSP-6F-B §19/§60, CORR2 Blocker 1): the SAME Geometry Precision request, independently parsed and structurally bound per tier from each tier's own combined resolved recipe, produces a GENERATED Stage-40 candidate on every tier with the IDENTICAL resolved intent/basis -- proving the shared policy is genuinely tier-independent and mesh-shared basis resolution is deterministic across three separate real worker invocations", async () => {
  const runner = new ProcessingJobRunner(createGeometryCandidateOnlyTrustedWorkerEntrypoints());

  // CORR2 Blocker 1: `geometryPrecision` is no longer one raw wire value
  // shared, unverified, across every tier via the base payload -- each
  // tier now supplies its OWN structurally-bound `GeometryPrecisionTierIntent`,
  // parsed from a resolved recipe carrying THAT tier's own SimplifyMesh
  // parameters together with the Geometry Precision request (the SAME
  // resolved recipe `buildRealLadderWithGeometryPrecision` also uses to
  // build that tier's own ladder-side `CandidateLadderTierIntent`, so the
  // two are structurally bound by construction). The three tiers below
  // deliberately share the SAME geometryPrecisionParameters value -- that
  // is still what proves the RSP-6F-B §19/§60 claim that the resolved
  // Stage-40 parameters/basis are shared/tier-independent, now WITH the
  // structural identity binding CORR2 Blocker 1 requires, rather than via
  // an unverified shared wire field.
  const sharedGeometryPrecisionParameters: JsonValue = { geometryPrecisionIntent: "PRECISION_MEDIUM", position: { policy: "QUANTIZE", step: 0.05 } };
  const { ladder, geometryAnalysisIdentity, geometryPrecisionBindingByTier } = buildRealLadderWithGeometryPrecision(DEFAULT_TIER_PARAMS, {
    Conservative: sharedGeometryPrecisionParameters,
    Balanced: sharedGeometryPrecisionParameters,
    Aggressive: sharedGeometryPrecisionParameters,
  });
  const { payload: basePayload } = buildLadderBasePayload(geometryAnalysisIdentity);

  const result = await startCandidateLadderJob({
    runner,
    ladder,
    basePayload,
    timeoutMsPerTier: GENEROUS_TIMEOUT_MS,
    geometryPrecisionByTier: {
      Conservative: geometryPrecisionBindingByTier.Conservative,
      Balanced: geometryPrecisionBindingByTier.Balanced,
      Aggressive: geometryPrecisionBindingByTier.Aggressive,
    },
    geometryPrecisionExecution: { basisResourceBudget: GENEROUS_BASIS_RESOURCE_BUDGET, quantizationResourceBudget: GENEROUS_QUANTIZATION_RESOURCE_BUDGET, applyToDocument: false },
  }).outcome;

  assert.equal(result.terminatedEarly, false, "a per-tier Stage-40 GENERATED outcome must never be treated as ladder-terminal");
  assert.equal(result.tiers.length, 3);

  const generatedGeometryPrecisionParameters: unknown[] = [];
  for (const tierResult of result.tiers) {
    assert.equal(tierResult.state, "RAN", `tier "${tierResult.tier}" was expected to RAN`);
    if (tierResult.state !== "RAN") continue;
    assert.equal(tierResult.outcome.state, "CANDIDATE_OUTCOME");
    if (tierResult.outcome.state !== "CANDIDATE_OUTCOME") continue;
    assert.equal(tierResult.outcome.candidateOutcome.kind, "GENERATED", `tier "${tierResult.tier}": fixture sanity, RSP-6C's own topology stage must have generated a real candidate for Stage 40 to run against`);
    const geometryPrecisionOutcome = tierResult.outcome.geometryPrecisionOutcome;
    assert.notEqual(geometryPrecisionOutcome, undefined, `tier "${tierResult.tier}": a requested geometryPrecision must produce a real Stage-40 outcome on every tier, independent of that tier's own topology parameters`);
    assert.equal(geometryPrecisionOutcome?.kind, "GENERATED", `tier "${tierResult.tier}": expected a real GENERATED Stage-40 candidate, got ${JSON.stringify(geometryPrecisionOutcome)}`);
    if (geometryPrecisionOutcome?.kind === "GENERATED") {
      generatedGeometryPrecisionParameters.push({ parameters: geometryPrecisionOutcome.candidate.parameters, basis: geometryPrecisionOutcome.candidate.basis });
    }
  }

  assert.equal(generatedGeometryPrecisionParameters.length, 3, "fixture sanity: all three tiers must have reached a GENERATED Stage-40 outcome for this proof to be meaningful");
  assert.deepEqual(
    generatedGeometryPrecisionParameters[1],
    generatedGeometryPrecisionParameters[0],
    "Balanced's resolved Geometry Precision parameters/basis must be byte-for-byte identical to Conservative's -- the SAME shared policy over the SAME mesh-shared origin, never a per-tier-varying Stage-40 parameter",
  );
  assert.deepEqual(
    generatedGeometryPrecisionParameters[2],
    generatedGeometryPrecisionParameters[0],
    "Aggressive's resolved Geometry Precision parameters/basis must be byte-for-byte identical to Conservative's, even though Aggressive's own topology reduction is far more aggressive -- Geometry Precision and candidate-ladder tier are fully independent axes",
  );

  // CORR2 Blocker 1: each tier's own RETURNED final LogicalOutputIdentity
  // must still differ across tiers (each tier's own topology intent
  // differs), even though the Geometry Precision request itself was
  // identical -- proving the structural binding did not collapse the
  // three tiers onto one shared identity.
  const returnedIdentities = result.tiers.map((tierResult) =>
    tierResult.state === "RAN" && tierResult.outcome.state === "CANDIDATE_OUTCOME" && tierResult.outcome.geometryPrecisionOutcome?.kind === "GENERATED"
      ? tierResult.outcome.geometryPrecisionOutcome.candidate.logicalOutputIdentity
      : undefined,
  );
  assert.equal(new Set(returnedIdentities).size, 3, "each tier's own returned final LogicalOutputIdentity must be distinct");
});

void test("startCandidateLadderJob (RSP-6F-B §19, CORR2 Blocker 1): a per-tier Stage-40 basis-resolution resource-limit rejection (BASIS_RESOURCE_LIMIT) is recorded verbatim on every tier and is never ladder-terminal -- later tiers still run", async () => {
  const runner = new ProcessingJobRunner(createGeometryCandidateOnlyTrustedWorkerEntrypoints());

  const sharedGeometryPrecisionParameters: JsonValue = { geometryPrecisionIntent: "PRECISION_MEDIUM", position: { policy: "QUANTIZE", step: 0.05 } };
  const { ladder, geometryAnalysisIdentity, geometryPrecisionBindingByTier } = buildRealLadderWithGeometryPrecision(DEFAULT_TIER_PARAMS, {
    Conservative: sharedGeometryPrecisionParameters,
    Balanced: sharedGeometryPrecisionParameters,
    Aggressive: sharedGeometryPrecisionParameters,
  });
  const { payload: basePayload } = buildLadderBasePayload(geometryAnalysisIdentity);

  const result = await startCandidateLadderJob({
    runner,
    ladder,
    basePayload,
    timeoutMsPerTier: GENEROUS_TIMEOUT_MS,
    geometryPrecisionByTier: {
      Conservative: geometryPrecisionBindingByTier.Conservative,
      Balanced: geometryPrecisionBindingByTier.Balanced,
      Aggressive: geometryPrecisionBindingByTier.Aggressive,
    },
    geometryPrecisionExecution: {
      // Deliberately rejects this fixture's own single-primitive mesh
      // (1 primitive > maxMeshPrimitiveCount: 0) -- an honest,
      // over-budget basis-resolution rejection, never a crash.
      basisResourceBudget: { maxMeshPrimitiveCount: 0, maxAggregatePositionVertexCount: 10_000, maxAggregatePositionScalarCount: 100_000 },
      quantizationResourceBudget: GENEROUS_QUANTIZATION_RESOURCE_BUDGET,
      applyToDocument: false,
    },
  }).outcome;

  assert.equal(result.terminatedEarly, false, "a per-tier BASIS_RESOURCE_LIMIT is honest evidence about THAT tier's own Stage-40 attempt, never a ladder-level integrity failure of the shared prepared basis");
  assert.equal(result.tiers.length, 3);
  for (const tierResult of result.tiers) {
    assert.equal(tierResult.state, "RAN", `tier "${tierResult.tier}" was expected to RAN`);
    if (tierResult.state !== "RAN") continue;
    assert.equal(isTerminalOutcome(tierResult.outcome), false, `tier "${tierResult.tier}": isTerminalOutcome must never treat a per-tier geometryPrecisionOutcome as ladder-terminal`);
    assert.equal(tierResult.outcome.state, "CANDIDATE_OUTCOME");
    if (tierResult.outcome.state !== "CANDIDATE_OUTCOME") continue;
    assert.equal(
      tierResult.outcome.geometryPrecisionOutcome?.kind,
      "BASIS_RESOURCE_LIMIT",
      `tier "${tierResult.tier}": expected an honest BASIS_RESOURCE_LIMIT outcome, got ${JSON.stringify(tierResult.outcome.geometryPrecisionOutcome)}`,
    );
  }
});

// ---------------------------------------------------------------------------
// CORR2 (RSP-6F-A+B, this milestone) Blocker 1 required regressions: the
// structural identity binding itself, exercised through the real
// production job/orchestration path (never only `computeRecipeHash()` in
// isolation).
// ---------------------------------------------------------------------------

void test("startCandidateLadderJob (CORR2 Blocker 1): same source/topology tier, different Geometry Precision step -- different RETURNED final LogicalOutputIdentity", async () => {
  const runner = new ProcessingJobRunner(createGeometryCandidateOnlyTrustedWorkerEntrypoints());

  // CORR2 Blocker 1: `recipeHash` (and therefore `logicalOutputIdentity`)
  // is a fingerprint of the WHOLE resolved recipe a tier intent was
  // parsed from, including its QuantizeGeometryPositions operation's own
  // parameters -- not just the SimplifyMesh operation
  // `parseCandidateLadderTierIntent` itself looks for. This is exactly
  // what makes `findGeometryPrecisionTierIntentMismatch`'s equality check
  // a meaningful structural proof (see its own doc comment), but it also
  // means a genuinely different `step` requires its OWN freshly-built
  // combined resolved recipe -- and therefore its own freshly-assembled
  // ladder -- per call below, not one shared `ladder` reused across two
  // different `step` values.
  async function runConservativeWithStep(step: number): Promise<unknown> {
    const geometryPrecisionParameters: JsonValue = { geometryPrecisionIntent: "PRECISION_MEDIUM", position: { policy: "QUANTIZE", step } };
    const { ladder, geometryAnalysisIdentity, geometryPrecisionBindingByTier } = buildRealLadderWithGeometryPrecision(DEFAULT_TIER_PARAMS, {
      Conservative: geometryPrecisionParameters,
      Balanced: geometryPrecisionParameters,
      Aggressive: geometryPrecisionParameters,
    });
    const { payload: basePayload } = buildLadderBasePayload(geometryAnalysisIdentity);
    const result = await startCandidateLadderJob({
      runner,
      ladder,
      basePayload,
      timeoutMsPerTier: GENEROUS_TIMEOUT_MS,
      geometryPrecisionByTier: {
        Conservative: geometryPrecisionBindingByTier.Conservative,
        Balanced: geometryPrecisionBindingByTier.Balanced,
        Aggressive: geometryPrecisionBindingByTier.Aggressive,
      },
      geometryPrecisionExecution: { basisResourceBudget: GENEROUS_BASIS_RESOURCE_BUDGET, quantizationResourceBudget: GENEROUS_QUANTIZATION_RESOURCE_BUDGET, applyToDocument: false },
    }).outcome;
    const conservativeResult = result.tiers.find((tierResult) => tierResult.tier === "Conservative");
    if (conservativeResult?.state !== "RAN" || conservativeResult.outcome.state !== "CANDIDATE_OUTCOME") {
      throw new Error(`fixture sanity: expected Conservative to be a RAN CANDIDATE_OUTCOME, got ${JSON.stringify(conservativeResult)}`);
    }
    const geometryPrecisionOutcome = conservativeResult.outcome.geometryPrecisionOutcome;
    if (geometryPrecisionOutcome?.kind !== "GENERATED") {
      throw new Error(`fixture sanity: expected a real GENERATED Stage-40 candidate, got ${JSON.stringify(geometryPrecisionOutcome)}`);
    }
    return geometryPrecisionOutcome.candidate.logicalOutputIdentity;
  }

  const identityA = await runConservativeWithStep(0.05);
  const identityB = await runConservativeWithStep(0.5);
  assert.notEqual(
    identityA,
    identityB,
    "changing ONLY the Geometry Precision step (same source, same topology tier, same everything else) must change the RETURNED final LogicalOutputIdentity",
  );
});

void test("startCandidateLadderJob (CORR2 Blocker 1): same Geometry Precision request applied to two different ladder tiers -- different RETURNED final LogicalOutputIdentity per tier", async () => {
  const runner = new ProcessingJobRunner(createGeometryCandidateOnlyTrustedWorkerEntrypoints());

  const sharedGeometryPrecisionParameters: JsonValue = { geometryPrecisionIntent: "PRECISION_MEDIUM", position: { policy: "QUANTIZE", step: 0.05 } };
  const { ladder, geometryAnalysisIdentity, geometryPrecisionBindingByTier } = buildRealLadderWithGeometryPrecision(DEFAULT_TIER_PARAMS, {
    Conservative: sharedGeometryPrecisionParameters,
    Balanced: sharedGeometryPrecisionParameters,
    Aggressive: sharedGeometryPrecisionParameters,
  });
  const { payload: basePayload } = buildLadderBasePayload(geometryAnalysisIdentity);

  const result = await startCandidateLadderJob({
    runner,
    ladder,
    basePayload,
    timeoutMsPerTier: GENEROUS_TIMEOUT_MS,
    geometryPrecisionByTier: {
      Conservative: geometryPrecisionBindingByTier.Conservative,
      Balanced: geometryPrecisionBindingByTier.Balanced,
      Aggressive: geometryPrecisionBindingByTier.Aggressive,
    },
    geometryPrecisionExecution: { basisResourceBudget: GENEROUS_BASIS_RESOURCE_BUDGET, quantizationResourceBudget: GENEROUS_QUANTIZATION_RESOURCE_BUDGET, applyToDocument: false },
  }).outcome;

  assert.equal(result.terminatedEarly, false, `expected every tier to run; terminationReason: ${String(result.terminationReason)}`);
  const byTier = new Map(result.tiers.map((tierResult) => [tierResult.tier, tierResult]));
  const conservativeResult = byTier.get("Conservative");
  const balancedResult = byTier.get("Balanced");
  if (conservativeResult?.state !== "RAN" || conservativeResult.outcome.state !== "CANDIDATE_OUTCOME" || balancedResult?.state !== "RAN" || balancedResult.outcome.state !== "CANDIDATE_OUTCOME") {
    throw new Error(`fixture sanity: expected both Conservative and Balanced to be RAN CANDIDATE_OUTCOME, got ${JSON.stringify({ conservativeResult, balancedResult })}`);
  }
  const conservativeGeometryPrecisionOutcome = conservativeResult.outcome.geometryPrecisionOutcome;
  const balancedGeometryPrecisionOutcome = balancedResult.outcome.geometryPrecisionOutcome;
  if (conservativeGeometryPrecisionOutcome?.kind !== "GENERATED" || balancedGeometryPrecisionOutcome?.kind !== "GENERATED") {
    throw new Error(`fixture sanity: expected real GENERATED Stage-40 candidates on both tiers, got ${JSON.stringify({ conservativeGeometryPrecisionOutcome, balancedGeometryPrecisionOutcome })}`);
  }
  assert.notEqual(
    conservativeGeometryPrecisionOutcome.candidate.logicalOutputIdentity,
    balancedGeometryPrecisionOutcome.candidate.logicalOutputIdentity,
    "the SAME Geometry Precision request applied to two different ladder tiers must still return two different final LogicalOutputIdentity values -- Conservative/Balanced/Aggressive and Geometry Precision intent remain fully independent axes",
  );
});

void test("startCandidateLadderJob (CORR2 Blocker 1): a stale/misassembled Geometry Precision tier intent (parsed from a DIFFERENT tier's resolved recipe) fails closed as IDENTITY_MISMATCH -- never executed, never returned as a valid GENERATED candidate under a different top-level output identity, and stops later tiers from running", async () => {
  const runner = new ProcessingJobRunner(createGeometryCandidateOnlyTrustedWorkerEntrypoints());

  const sharedGeometryPrecisionParameters: JsonValue = { geometryPrecisionIntent: "PRECISION_MEDIUM", position: { policy: "QUANTIZE", step: 0.05 } };
  const { ladder, geometryAnalysisIdentity, geometryPrecisionBindingByTier } = buildRealLadderWithGeometryPrecision(DEFAULT_TIER_PARAMS, {
    Conservative: sharedGeometryPrecisionParameters,
    Balanced: sharedGeometryPrecisionParameters,
    Aggressive: sharedGeometryPrecisionParameters,
  });
  const { payload: basePayload } = buildLadderBasePayload(geometryAnalysisIdentity);

  // Deliberately BALANCED's own `GeometryPrecisionTierIntent` (parsed from
  // Balanced's own combined resolved recipe, which carries Balanced's own
  // DIFFERENT SimplifyMesh parameters), wired onto the CONSERVATIVE tier
  // below -- a genuinely stale/misassembled pairing (e.g. a caller-side
  // bug that mixed up which tier a parsed Geometry Precision intent
  // belongs to).
  const result = await startCandidateLadderJob({
    runner,
    ladder,
    basePayload,
    timeoutMsPerTier: GENEROUS_TIMEOUT_MS,
    geometryPrecisionByTier: {
      Conservative: geometryPrecisionBindingByTier.Balanced,
      Balanced: geometryPrecisionBindingByTier.Balanced,
      Aggressive: geometryPrecisionBindingByTier.Aggressive,
    },
    geometryPrecisionExecution: { basisResourceBudget: GENEROUS_BASIS_RESOURCE_BUDGET, quantizationResourceBudget: GENEROUS_QUANTIZATION_RESOURCE_BUDGET, applyToDocument: false },
  }).outcome;

  assert.equal(result.terminatedEarly, true, "a host-side Geometry Precision identity-binding mismatch must stop the ladder run");
  assert.equal(result.tiers.length, 3);
  const [conservativeResult, balancedResult, aggressiveResult] = result.tiers;
  assert.ok(conservativeResult !== undefined && balancedResult !== undefined && aggressiveResult !== undefined);

  assert.equal(conservativeResult.state, "RAN");
  if (conservativeResult.state === "RAN") {
    assert.equal(
      conservativeResult.outcome.state,
      "IDENTITY_MISMATCH",
      `expected the mismatch to fail closed as IDENTITY_MISMATCH before any worker was ever dispatched for this tier, got ${JSON.stringify(conservativeResult.outcome)}`,
    );
    if (conservativeResult.outcome.state === "IDENTITY_MISMATCH") {
      assert.ok(conservativeResult.outcome.reason.length > 0);
    }
    // No candidate evidence of any kind is ever attached to a
    // host-side-rejected outcome -- the mismatch is caught BEFORE any
    // worker is even dispatched for this tier, so it can never be
    // returned as a valid GENERATED candidate under a different
    // top-level output identity.
    assert.ok(!("candidateOutcome" in conservativeResult.outcome));
  }
  // Later tiers never run once a mismatch is detected (RSP-6D §10, CORR2
  // Blocker 1).
  assert.equal(balancedResult.state, "NOT_RUN");
  assert.equal(aggressiveResult.state, "NOT_RUN");
});

void test("findGeometryPrecisionTierIntentMismatch (CORR2 Blocker 1): a Geometry Precision tier intent genuinely parsed from the SAME combined resolved recipe as the ladder tier intent produces no mismatch", () => {
  const sharedGeometryPrecisionParameters: JsonValue = { geometryPrecisionIntent: "PRECISION_MEDIUM", position: { policy: "QUANTIZE", step: 0.05 } };
  const { ladder, geometryPrecisionTierIntentByTier } = buildRealLadderWithGeometryPrecision(DEFAULT_TIER_PARAMS, {
    Conservative: sharedGeometryPrecisionParameters,
    Balanced: sharedGeometryPrecisionParameters,
    Aggressive: sharedGeometryPrecisionParameters,
  });
  const conservativeLadderTierIntent = ladder.tiers.find((tierIntent) => tierIntent.tier === "Conservative");
  assert.ok(conservativeLadderTierIntent !== undefined);
  if (conservativeLadderTierIntent === undefined) return;

  assert.equal(findGeometryPrecisionTierIntentMismatch(conservativeLadderTierIntent, geometryPrecisionTierIntentByTier.Conservative), undefined);
});

void test("findGeometryPrecisionTierIntentMismatch (CORR2 Blocker 1): a Geometry Precision tier intent parsed from a DIFFERENT tier's resolved recipe fails closed with a reason", () => {
  const sharedGeometryPrecisionParameters: JsonValue = { geometryPrecisionIntent: "PRECISION_MEDIUM", position: { policy: "QUANTIZE", step: 0.05 } };
  const { ladder, geometryPrecisionTierIntentByTier } = buildRealLadderWithGeometryPrecision(DEFAULT_TIER_PARAMS, {
    Conservative: sharedGeometryPrecisionParameters,
    Balanced: sharedGeometryPrecisionParameters,
    Aggressive: sharedGeometryPrecisionParameters,
  });
  const conservativeLadderTierIntent = ladder.tiers.find((tierIntent) => tierIntent.tier === "Conservative");
  assert.ok(conservativeLadderTierIntent !== undefined);
  if (conservativeLadderTierIntent === undefined) return;

  const mismatch = findGeometryPrecisionTierIntentMismatch(conservativeLadderTierIntent, geometryPrecisionTierIntentByTier.Balanced);
  assert.ok(mismatch !== undefined && mismatch.length > 0);
});

void test("startCandidateLadderJob (CORR2 Blocker 1): geometryPrecisionByTier without geometryPrecisionExecution fails closed before any tier runs", async () => {
  const runner = new ProcessingJobRunner(createGeometryCandidateOnlyTrustedWorkerEntrypoints());
  const { ladder, geometryAnalysisIdentity, notRequestedGeometryPrecisionByTier } = buildRealLadder(DEFAULT_TIER_PARAMS);
  const { payload: basePayload } = buildLadderBasePayload(geometryAnalysisIdentity);
  const toolchainManifest = buildGeometryPrecisionToolchainManifest();
  const toolchainIdentity = buildGeometryPrecisionToolchainIdentity();

  const { geometryPrecisionBinding } = parseCombinedTierIntents(
    { ladderTier: "Conservative", ...DEFAULT_TIER_PARAMS.Conservative },
    { geometryPrecisionIntent: "PRECISION_MEDIUM", position: { policy: "QUANTIZE", step: 0.05 } },
    geometryAnalysisIdentity,
    toolchainIdentity,
    toolchainManifest,
  );

  const result = await startCandidateLadderJob({
    runner,
    ladder,
    basePayload,
    timeoutMsPerTier: GENEROUS_TIMEOUT_MS,
    geometryPrecisionByTier: {
      Conservative: geometryPrecisionBinding,
      Balanced: notRequestedGeometryPrecisionByTier.Balanced,
      Aggressive: notRequestedGeometryPrecisionByTier.Aggressive,
    },
    // geometryPrecisionExecution deliberately omitted.
  }).outcome;

  assert.equal(result.terminatedEarly, true);
  assert.ok(result.terminationReason !== undefined && result.terminationReason.includes("geometryPrecisionExecution"));
  for (const tierResult of result.tiers) {
    assert.equal(tierResult.state, "NOT_RUN", "no tier may be dispatched to a real worker without the required orchestration-only Stage-40 execution inputs");
  }
});

// ---------------------------------------------------------------------------
// RSP-6F-A+B CORR3 Blocker 2: EX3/EX5 -- Case C (an execution binding map
// that omits a tier's binding entirely) and a heterogeneous-coverage proof
// (one tier genuinely NOT_REQUESTED, the others genuinely REQUESTED, all
// three coexisting in ONE real ladder run). Case A/B (legacy ->
// NOT_REQUESTED, combined -> REQUESTED) and Case D (a stale/misassigned
// binding) are EX1/EX2/EX4, in geometry-precision-recipe.test.ts (Case A/
// B/the generalized fail-closed proof) and the pre-existing "stale/
// misassembled IDENTITY_MISMATCH" test above (Case D) respectively.
// ---------------------------------------------------------------------------

void test("startCandidateLadderJob (CORR3 Blocker 2 EX3, Case C): a geometryPrecisionByTier map that omits one tier's binding entirely fails closed before any tier runs -- never silently treated as NOT_REQUESTED for the omitted tier, and no worker is ever dispatched for ANY tier, including the tiers whose own binding was genuinely supplied", async () => {
  const runner = new ProcessingJobRunner(createGeometryCandidateOnlyTrustedWorkerEntrypoints());
  const { ladder, geometryAnalysisIdentity, notRequestedGeometryPrecisionByTier } = buildRealLadder(DEFAULT_TIER_PARAMS);
  const { payload: basePayload } = buildLadderBasePayload(geometryAnalysisIdentity);

  // Deliberately omit the Aggressive tier's binding entirely -- a
  // hostile/malformed caller bypassing the type system via an unsafe
  // cast (the type itself is a REQUIRED, complete Record, so this could
  // never arise from a well-typed call site; this proves the RUNTIME
  // guard, independent of what the type system alone would catch).
  const incompleteGeometryPrecisionByTier = {
    Conservative: notRequestedGeometryPrecisionByTier.Conservative,
    Balanced: notRequestedGeometryPrecisionByTier.Balanced,
  } as unknown as Readonly<Record<"Conservative" | "Balanced" | "Aggressive", GeometryPrecisionRecipeBinding>>;

  const result = await startCandidateLadderJob({
    runner,
    ladder,
    basePayload,
    timeoutMsPerTier: GENEROUS_TIMEOUT_MS,
    geometryPrecisionByTier: incompleteGeometryPrecisionByTier,
  }).outcome;

  assert.equal(result.terminatedEarly, true, "an incomplete geometryPrecisionByTier map must stop the ladder before any tier runs");
  assert.ok(
    result.terminationReason !== undefined && result.terminationReason.includes("Aggressive"),
    `expected the termination reason to name the missing tier, got ${String(result.terminationReason)}`,
  );
  assert.ok(result.terminationReason !== undefined && result.terminationReason.includes("CORR3 Blocker 2"));
  assert.equal(result.tiers.length, 3);
  for (const tierResult of result.tiers) {
    assert.equal(
      tierResult.state,
      "NOT_RUN",
      `tier "${tierResult.tier}": no tier may be dispatched to a real worker when the geometryPrecisionByTier map is incomplete, even for a tier whose OWN binding was genuinely supplied`,
    );
  }
});

void test("startCandidateLadderJob (CORR3 Blocker 2 EX5): a heterogeneous geometryPrecisionByTier -- one tier genuinely NOT_REQUESTED, the other two genuinely REQUESTED -- executes correctly per tier in one real ladder run: the NOT_REQUESTED tier produces no Stage-40 outcome at all, while the REQUESTED tiers each produce a real GENERATED Stage-40 candidate, all three tiers coexisting in the SAME successful run", async () => {
  const runner = new ProcessingJobRunner(createGeometryCandidateOnlyTrustedWorkerEntrypoints());
  const toolchainManifest = buildGeometryPrecisionToolchainManifest();
  const toolchainIdentity = buildGeometryPrecisionToolchainIdentity();

  // Conservative: topology-only (genuinely NOT_REQUESTED).
  const conservativeRecipe = buildResolvedRecipeForTier({ ladderTier: "Conservative", ...DEFAULT_TIER_PARAMS.Conservative });
  const geometryAnalysisIdentity: GeometryAnalysisIdentity = {
    sourceGraphHash: conservativeRecipe.sourceGraphHash,
    primitiveLocatorValue: createPrimitiveStructuralLocator(conservativeRecipe.sourceGraphHash, 0, 0).value,
    meshLocatorValue: createMeshStructuralLocator(conservativeRecipe.sourceGraphHash, 0).value,
    contentSelectionIdentityValue: conservativeRecipe.contentSelectionIdentity,
  };
  const conservativeLadderOutcome = parseCandidateLadderTierIntent({ resolvedRecipe: conservativeRecipe, toolchainIdentity, toolchainManifest, geometryAnalysisIdentity });
  assert.equal(conservativeLadderOutcome.kind, "PARSED");
  if (conservativeLadderOutcome.kind !== "PARSED") throw new Error("unreachable");
  const conservativeBinding = deriveNotRequestedGeometryPrecisionBinding(conservativeRecipe, geometryAnalysisIdentity, toolchainIdentity, toolchainManifest);

  // Balanced/Aggressive: combined (genuinely REQUESTED).
  const geometryPrecisionParameters: JsonValue = { geometryPrecisionIntent: "PRECISION_MEDIUM", position: { policy: "QUANTIZE", step: 0.05 } };
  const { ladderTierIntent: balancedLadderTierIntent, geometryPrecisionBinding: balancedGeometryPrecisionBinding } = parseCombinedTierIntents(
    { ladderTier: "Balanced", ...DEFAULT_TIER_PARAMS.Balanced },
    geometryPrecisionParameters,
    geometryAnalysisIdentity,
    toolchainIdentity,
    toolchainManifest,
  );
  const { ladderTierIntent: aggressiveLadderTierIntent, geometryPrecisionBinding: aggressiveGeometryPrecisionBinding } = parseCombinedTierIntents(
    { ladderTier: "Aggressive", ...DEFAULT_TIER_PARAMS.Aggressive },
    geometryPrecisionParameters,
    geometryAnalysisIdentity,
    toolchainIdentity,
    toolchainManifest,
  );

  const assembly = assembleCandidateLadder([conservativeLadderOutcome.tierIntent, balancedLadderTierIntent, aggressiveLadderTierIntent]);
  assert.equal(assembly.kind, "ASSEMBLED");
  if (assembly.kind !== "ASSEMBLED") throw new Error("unreachable");

  const { payload: basePayload } = buildLadderBasePayload(geometryAnalysisIdentity);

  const result = await startCandidateLadderJob({
    runner,
    ladder: assembly.ladder,
    basePayload,
    timeoutMsPerTier: GENEROUS_TIMEOUT_MS,
    geometryPrecisionByTier: {
      Conservative: conservativeBinding,
      Balanced: balancedGeometryPrecisionBinding,
      Aggressive: aggressiveGeometryPrecisionBinding,
    },
    geometryPrecisionExecution: { basisResourceBudget: GENEROUS_BASIS_RESOURCE_BUDGET, quantizationResourceBudget: GENEROUS_QUANTIZATION_RESOURCE_BUDGET, applyToDocument: false },
  }).outcome;

  assert.equal(result.terminatedEarly, false, `expected every tier to run; terminationReason: ${String(result.terminationReason)}`);
  assert.equal(result.tiers.length, 3);
  const byTier = new Map(result.tiers.map((tierResult) => [tierResult.tier, tierResult]));

  const conservativeResult = byTier.get("Conservative");
  assert.equal(conservativeResult?.state, "RAN");
  if (conservativeResult?.state === "RAN") {
    assert.equal(conservativeResult.outcome.state, "CANDIDATE_OUTCOME");
    if (conservativeResult.outcome.state === "CANDIDATE_OUTCOME") {
      assert.equal(conservativeResult.outcome.geometryPrecisionOutcome, undefined, "the NOT_REQUESTED tier must produce no Stage-40 outcome of any kind");
    }
  }

  for (const tier of ["Balanced", "Aggressive"] as const) {
    const tierResult = byTier.get(tier);
    assert.equal(tierResult?.state, "RAN", `tier "${tier}" was expected to RAN`);
    if (tierResult?.state !== "RAN") continue;
    assert.equal(tierResult.outcome.state, "CANDIDATE_OUTCOME");
    if (tierResult.outcome.state !== "CANDIDATE_OUTCOME") continue;
    assert.equal(
      tierResult.outcome.geometryPrecisionOutcome?.kind,
      "GENERATED",
      `tier "${tier}": expected a real GENERATED Stage-40 candidate, got ${JSON.stringify(tierResult.outcome.geometryPrecisionOutcome)}`,
    );
  }
});

// ---------------------------------------------------------------------------
// RSP-6F-A+B CORR3 Blocker 1: ID1-ID5 -- pure, parser-level identity
// regressions (no real worker dispatch needed) for
// `computeTopologyIntermediateRecipeHash`'s own gating in
// `parseCandidateLadderTierIntent` (geometry-candidate-ladder-recipe.ts).
// Real-worker-level identity proofs already exist further above (e.g.
// "same source/topology tier, different Geometry Precision step --
// different RETURNED final LogicalOutputIdentity"); these five are the
// cheap, direct, parser-only complements the CORR3 spec requires,
// including ID5 -- named for the exact CORR3 requirement
// `computeTopologyIntermediateRecipeHash`'s own doc comment already
// references by that name ("topology intermediate identity should remain
// semantically appropriate for the unchanged topology operation").
// ---------------------------------------------------------------------------

function buildGeometryAnalysisIdentityForFixtures(): GeometryAnalysisIdentity {
  const recipe = buildResolvedRecipeForTier({ ladderTier: "Conservative", ...DEFAULT_TIER_PARAMS.Conservative });
  return {
    sourceGraphHash: recipe.sourceGraphHash,
    primitiveLocatorValue: createPrimitiveStructuralLocator(recipe.sourceGraphHash, 0, 0).value,
    meshLocatorValue: createMeshStructuralLocator(recipe.sourceGraphHash, 0).value,
    contentSelectionIdentityValue: recipe.contentSelectionIdentity,
  };
}

void test("CORR3 Blocker 1 ID1: when Stage 40 materially exists (a combined recipe carries both an enabled SimplifyMesh AND an enabled QuantizeGeometryPositions operation), the Stage-30 ladder tier intent's own logicalOutputIdentity and the Stage-40 Geometry Precision tier intent's own logicalOutputIdentity -- parsed from the SAME resolved recipe and the SAME toolchainIdentity -- are genuinely DIFFERENT, never equal", () => {
  const toolchainManifest = buildGeometryPrecisionToolchainManifest();
  const toolchainIdentity = buildGeometryPrecisionToolchainIdentity();
  const geometryAnalysisIdentity = buildGeometryAnalysisIdentityForFixtures();
  const { ladderTierIntent, geometryPrecisionTierIntent } = parseCombinedTierIntents(
    { ladderTier: "Conservative", ...DEFAULT_TIER_PARAMS.Conservative },
    { geometryPrecisionIntent: "PRECISION_MEDIUM", position: { policy: "QUANTIZE", step: 0.05 } },
    geometryAnalysisIdentity,
    toolchainIdentity,
    toolchainManifest,
  );
  assert.notEqual(
    ladderTierIntent.logicalOutputIdentity,
    geometryPrecisionTierIntent.logicalOutputIdentity,
    "the Stage-30 intermediate identity must never equal the Stage-40 final identity once Stage 40 materially exists",
  );
});

void test("CORR3 Blocker 1 ID2: a legacy, topology-only resolved recipe (no QuantizeGeometryPositions operation at all -- Stage 40 does not materially exist) still computes its ladder tier intent's logicalOutputIdentity from the WHOLE-RECIPE recipeHash, byte-identical to the pre-CORR3 formula -- proving the CORR3 Blocker 1 narrowing applies ONLY when Stage 40 materially exists, never to a legacy recipe", () => {
  const toolchainManifest = buildToolchainManifest();
  const toolchainIdentity = buildToolchainIdentity();
  const resolvedRecipe = buildResolvedRecipeForTier({ ladderTier: "Conservative", ...DEFAULT_TIER_PARAMS.Conservative });
  const geometryAnalysisIdentity: GeometryAnalysisIdentity = {
    sourceGraphHash: resolvedRecipe.sourceGraphHash,
    primitiveLocatorValue: createPrimitiveStructuralLocator(resolvedRecipe.sourceGraphHash, 0, 0).value,
    meshLocatorValue: createMeshStructuralLocator(resolvedRecipe.sourceGraphHash, 0).value,
    contentSelectionIdentityValue: resolvedRecipe.contentSelectionIdentity,
  };
  const outcome = parseCandidateLadderTierIntent({ resolvedRecipe, toolchainIdentity, toolchainManifest, geometryAnalysisIdentity });
  assert.equal(outcome.kind, "PARSED");
  if (outcome.kind !== "PARSED") return;

  const expectedLegacyIdentity = computeLogicalOutputIdentity({
    sourceGraphHash: resolvedRecipe.sourceGraphHash,
    contentSelectionIdentity: resolvedRecipe.contentSelectionIdentity,
    recipeHash: resolvedRecipe.recipeHash,
    toolchainIdentity,
  });
  assert.equal(
    outcome.tierIntent.logicalOutputIdentity,
    expectedLegacyIdentity,
    "a topology-only recipe's ladder tier intent must reuse the EXISTING whole-recipe RSP-4 exit equation unchanged -- no narrower Stage-40-aware hash is ever substituted when Stage 40 does not materially exist",
  );
});

void test("CORR3 Blocker 1 ID3: changing ONLY the ladder tier's own SimplifyMesh parameters (the SAME QuantizeGeometryPositions operation held fixed) still changes the Stage-30 topology-intermediate logicalOutputIdentity -- the narrower topology-scoped hash remains genuinely sensitive to its own material, not merely a constant", () => {
  const toolchainManifest = buildGeometryPrecisionToolchainManifest();
  const toolchainIdentity = buildGeometryPrecisionToolchainIdentity();
  const geometryAnalysisIdentity = buildGeometryAnalysisIdentityForFixtures();
  const sharedGeometryPrecisionParameters: JsonValue = { geometryPrecisionIntent: "PRECISION_MEDIUM", position: { policy: "QUANTIZE", step: 0.05 } };

  const a = parseCombinedTierIntents({ ladderTier: "Conservative", targetTriangleCount: 150, targetError: 0.02 }, sharedGeometryPrecisionParameters, geometryAnalysisIdentity, toolchainIdentity, toolchainManifest);
  const b = parseCombinedTierIntents({ ladderTier: "Conservative", targetTriangleCount: 75, targetError: 0.02 }, sharedGeometryPrecisionParameters, geometryAnalysisIdentity, toolchainIdentity, toolchainManifest);

  assert.notEqual(
    a.ladderTierIntent.logicalOutputIdentity,
    b.ladderTierIntent.logicalOutputIdentity,
    "a genuinely different targetTriangleCount must change the Stage-30 topology-intermediate identity",
  );
});

void test("CORR3 Blocker 1 ID4: changing ONLY the QuantizeGeometryPositions operation's own parameters (the SAME topology operation held fixed) changes the Stage-40 Geometry Precision tier intent's own logicalOutputIdentity -- the final Stage-40 identity still genuinely includes Geometry Precision intent/parameters, exactly as CORR3 requires", () => {
  const toolchainManifest = buildGeometryPrecisionToolchainManifest();
  const toolchainIdentity = buildGeometryPrecisionToolchainIdentity();
  const geometryAnalysisIdentity = buildGeometryAnalysisIdentityForFixtures();
  const sameTopologyParams = { ladderTier: "Conservative", ...DEFAULT_TIER_PARAMS.Conservative };

  const a = parseCombinedTierIntents(sameTopologyParams, { geometryPrecisionIntent: "PRECISION_MEDIUM", position: { policy: "QUANTIZE", step: 0.05 } }, geometryAnalysisIdentity, toolchainIdentity, toolchainManifest);
  const b = parseCombinedTierIntents(sameTopologyParams, { geometryPrecisionIntent: "PRECISION_MEDIUM", position: { policy: "QUANTIZE", step: 0.5 } }, geometryAnalysisIdentity, toolchainIdentity, toolchainManifest);

  assert.notEqual(
    a.geometryPrecisionTierIntent.logicalOutputIdentity,
    b.geometryPrecisionTierIntent.logicalOutputIdentity,
    "a genuinely different Geometry Precision step must change the Stage-40 final identity",
  );
});

void test("CORR3 Blocker 1 ID5: changing ONLY the QuantizeGeometryPositions operation's own parameters (the SAME topology operation held fixed) does NOT change the Stage-30 topology-intermediate logicalOutputIdentity -- the topology-scoped hash deliberately excludes every other operation, so the unchanged topology operation's own identity remains semantically appropriate and stable", () => {
  const toolchainManifest = buildGeometryPrecisionToolchainManifest();
  const toolchainIdentity = buildGeometryPrecisionToolchainIdentity();
  const geometryAnalysisIdentity = buildGeometryAnalysisIdentityForFixtures();
  const sameTopologyParams = { ladderTier: "Conservative", ...DEFAULT_TIER_PARAMS.Conservative };

  const a = parseCombinedTierIntents(sameTopologyParams, { geometryPrecisionIntent: "PRECISION_MEDIUM", position: { policy: "QUANTIZE", step: 0.05 } }, geometryAnalysisIdentity, toolchainIdentity, toolchainManifest);
  const b = parseCombinedTierIntents(sameTopologyParams, { geometryPrecisionIntent: "PRECISION_MEDIUM", position: { policy: "QUANTIZE", step: 0.5 } }, geometryAnalysisIdentity, toolchainIdentity, toolchainManifest);

  assert.equal(
    a.ladderTierIntent.logicalOutputIdentity,
    b.ladderTierIntent.logicalOutputIdentity,
    "the Stage-30 topology-intermediate identity must be INVARIANT to a QuantizeGeometryPositions parameter change when the topology operation itself is unchanged",
  );
});

// ---------------------------------------------------------------------------
// RSP-6F-A+B CORR4 §4-18: TRUST1/TRUST2 -- dedicated coverage proving
// startCandidateLadderJob's own pre-dispatch trust/provenance check
// (CORR4's runtime WeakSet-based fix) actually closes the hole an
// independent review found: a GeometryPrecisionRecipeBinding was, before
// CORR4, a normal structural TypeScript discriminated union any caller
// could freely hand-construct -- including with identity/recipeHash/
// toolchainIdentity fields COPIED from a genuine, legitimately-parsed
// binding for the same tier, which the pre-CORR4
// findGeometryPrecisionRecipeBindingMismatch check alone would have
// found MATCHING (it only ever compares those three evidence fields,
// never the binding's own object identity). TRUST3-TRUST6 (parser-
// level, no worker dispatch required) live in
// geometry-precision-recipe.test.ts instead.
// ---------------------------------------------------------------------------

void test("CORR4 TRUST1: a forged NOT_REQUESTED binding -- hand-constructed with geometryAnalysisIdentity/recipeHash/toolchainIdentity fields COPIED verbatim from a tier whose resolved recipe genuinely DOES carry an enabled QuantizeGeometryPositions operation -- fails closed BEFORE any worker is dispatched, never silently treated as a legitimate absence. Pre-CORR4 code would NOT have caught this: findGeometryPrecisionRecipeBindingMismatch's own NOT_REQUESTED check only compares those three copied (and therefore genuinely matching) evidence fields, never proves the recipe actually lacks the operation", async () => {
  const runner = new ProcessingJobRunner(createGeometryCandidateOnlyTrustedWorkerEntrypoints());
  const sharedGeometryPrecisionParameters: JsonValue = { geometryPrecisionIntent: "PRECISION_MEDIUM", position: { policy: "QUANTIZE", step: 0.05 } };
  const { ladder, geometryAnalysisIdentity, geometryPrecisionTierIntentByTier, geometryPrecisionBindingByTier } = buildRealLadderWithGeometryPrecision(DEFAULT_TIER_PARAMS, {
    Conservative: sharedGeometryPrecisionParameters,
    Balanced: sharedGeometryPrecisionParameters,
    Aggressive: sharedGeometryPrecisionParameters,
  });
  const { payload: basePayload } = buildLadderBasePayload(geometryAnalysisIdentity);

  // The forged binding's own evidence fields are copied VERBATIM from
  // the Conservative tier's own genuine, legitimately-parsed intent --
  // so they genuinely match that tier's own ladder intent, exactly like
  // a real NOT_REQUESTED binding's evidence would. Only the object
  // itself was never produced by parseGeometryPrecisionRecipeBinding.
  const conservativeIntent = geometryPrecisionTierIntentByTier.Conservative;
  const forgedNotRequested = {
    kind: "NOT_REQUESTED",
    geometryAnalysisIdentity: conservativeIntent.geometryAnalysisIdentity,
    recipeHash: conservativeIntent.recipeHash,
    toolchainIdentity: conservativeIntent.toolchainIdentity,
  } as unknown as GeometryPrecisionRecipeBinding;

  const result = await startCandidateLadderJob({
    runner,
    ladder,
    basePayload,
    timeoutMsPerTier: GENEROUS_TIMEOUT_MS,
    geometryPrecisionByTier: {
      Conservative: forgedNotRequested,
      Balanced: geometryPrecisionBindingByTier.Balanced,
      Aggressive: geometryPrecisionBindingByTier.Aggressive,
    },
    geometryPrecisionExecution: { basisResourceBudget: GENEROUS_BASIS_RESOURCE_BUDGET, quantizationResourceBudget: GENEROUS_QUANTIZATION_RESOURCE_BUDGET, applyToDocument: false },
  }).outcome;

  assert.equal(result.terminatedEarly, true, "a forged, untrusted binding anywhere in geometryPrecisionByTier must stop the whole ladder run before any tier's worker is dispatched");
  for (const tierResult of result.tiers) {
    assert.equal(tierResult.state, "NOT_RUN", `tier "${tierResult.tier}" must never run when ANY tier's own binding is untrusted -- got state "${tierResult.state}"`);
  }
  assert.ok(
    result.terminationReason !== undefined && result.terminationReason.includes("CORR4") && result.terminationReason.toLowerCase().includes("trust"),
    `expected a CORR4 trust/provenance termination reason, got ${String(result.terminationReason)}`,
  );
});

void test("CORR4 TRUST2: a forged REQUESTED binding -- a copy of a genuine, legitimately-parsed intent with its own geometryAnalysisIdentity/recipeHash/toolchainIdentity evidence fields left UNCHANGED (so they still genuinely match that tier's own ladder intent) but its execution parameter (positionPolicy.step) silently ALTERED after the fact -- fails closed BEFORE any worker is dispatched. Pre-CORR4 code would NOT have caught this: findGeometryPrecisionTierIntentMismatch only compares geometryAnalysisIdentity/recipeHash/toolchainIdentity, never re-verifies that the intent's OWN execution parameters are still exactly what the trusted parser produced", async () => {
  const runner = new ProcessingJobRunner(createGeometryCandidateOnlyTrustedWorkerEntrypoints());
  const sharedGeometryPrecisionParameters: JsonValue = { geometryPrecisionIntent: "PRECISION_MEDIUM", position: { policy: "QUANTIZE", step: 0.05 } };
  const { ladder, geometryAnalysisIdentity, geometryPrecisionTierIntentByTier, geometryPrecisionBindingByTier } = buildRealLadderWithGeometryPrecision(DEFAULT_TIER_PARAMS, {
    Conservative: sharedGeometryPrecisionParameters,
    Balanced: sharedGeometryPrecisionParameters,
    Aggressive: sharedGeometryPrecisionParameters,
  });
  const { payload: basePayload } = buildLadderBasePayload(geometryAnalysisIdentity);

  const conservativeIntent = geometryPrecisionTierIntentByTier.Conservative;
  assert.equal(conservativeIntent.positionPolicy.kind, "QUANTIZE");
  const genuineStep = conservativeIntent.positionPolicy.kind === "QUANTIZE" ? conservativeIntent.positionPolicy.step : undefined;
  assert.equal(genuineStep, 0.05, "fixture sanity: the genuine, trusted-parser-produced step must be 0.05 before tampering");
  const tamperedIntent = {
    ...conservativeIntent,
    positionPolicy: { kind: "QUANTIZE", step: 12.5 },
  };
  const forgedRequested = { kind: "REQUESTED", intent: tamperedIntent } as unknown as GeometryPrecisionRecipeBinding;

  const result = await startCandidateLadderJob({
    runner,
    ladder,
    basePayload,
    timeoutMsPerTier: GENEROUS_TIMEOUT_MS,
    geometryPrecisionByTier: {
      Conservative: forgedRequested,
      Balanced: geometryPrecisionBindingByTier.Balanced,
      Aggressive: geometryPrecisionBindingByTier.Aggressive,
    },
    geometryPrecisionExecution: { basisResourceBudget: GENEROUS_BASIS_RESOURCE_BUDGET, quantizationResourceBudget: GENEROUS_QUANTIZATION_RESOURCE_BUDGET, applyToDocument: false },
  }).outcome;

  assert.equal(result.terminatedEarly, true, "a forged, untrusted REQUESTED binding (tampered execution parameters, matching identity fields) must stop the whole ladder run before any tier's worker is dispatched with the tampered step");
  for (const tierResult of result.tiers) {
    assert.equal(tierResult.state, "NOT_RUN", `tier "${tierResult.tier}" must never run when ANY tier's own binding is untrusted -- got state "${tierResult.state}"`);
  }
  assert.ok(
    result.terminationReason !== undefined && result.terminationReason.includes("CORR4") && result.terminationReason.toLowerCase().includes("trust"),
    `expected a CORR4 trust/provenance termination reason, got ${String(result.terminationReason)}`,
  );
});
