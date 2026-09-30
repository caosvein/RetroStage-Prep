/**
 * RSP-6G-B1 test group CLD: `AssetSafeCleanup` through the REAL
 * `startCandidateLadderJob` path. A ladder tier requests cleanup ONLY via
 * its own recipe-derived `CandidateLadderTierIntent.assetSafeCleanupRequested`
 * (parsed from that tier's own resolved recipe by the real
 * `parseCandidateLadderTierIntent`), so these tests build REAL resolved
 * recipes per tier, parse and assemble them, and run them through the
 * real worker/job trio -- nothing mocked; `runner.startJob` is only
 * WRAPPED to capture the payloads actually dispatched.
 */
import assert from "node:assert/strict";
import { test } from "node:test";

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
import { ProcessingJobRunner } from "@retrostage-prep/processing-jobs";
import {
  assembleCandidateLadder,
  RSP6GB_ASSET_SAFE_CLEANUP_IMPLEMENTATION_VERSION,
  type CandidateLadderAssembly,
  type CandidateLadderTier,
  type GeometryAnalysisIdentity,
} from "@retrostage-prep/geometry";

import { ASSET_SAFE_CLEANUP_OPERATION_CAPABILITY, ASSET_SAFE_CLEANUP_OPERATION_TYPE } from "./asset-safe-cleanup-operation-definition.ts";
import { createGeometryCandidateOnlyTrustedWorkerEntrypoints, GEOMETRY_CANDIDATE_WORKER_ENTRYPOINT } from "./geometry-candidate-job.ts";
import { parseCandidateLadderTierIntent } from "./geometry-candidate-ladder-recipe.ts";
import { isTerminalOutcome, startCandidateLadderJob, type CandidateLadderBasePayload, type CandidateLadderRunResult } from "./geometry-candidate-ladder-job.ts";
import { SIMPLIFY_MESH_CAPABILITY, SIMPLIFY_MESH_OPERATION_TYPE } from "./geometry-candidate-operation-definition.ts";
import { parseGeometryPrecisionRecipeBinding, type GeometryPrecisionRecipeBinding } from "./geometry-precision-recipe.ts";

const GENEROUS_TIMEOUT_MS = 30_000;
const CANDIDATE_BUDGET = { maxInputVertexCount: 10_000, maxInputTriangleCount: 10_000 };
const CLEANUP_BUDGET = { maxResourceCount: 10_000, maxHashedBytes: 1_000_000_000 } as const;
const TIERS: readonly CandidateLadderTier[] = ["Conservative", "Balanced", "Aggressive"];

const sourceGraphId = createSourceGraphId("graph-rsp6gb-ladder-fixture");
const sourceAssetId = createSourceAssetId("asset-rsp6gb-ladder-fixture-glb");
const sourceResourceIdRoot = createSourceResourceId("res-root-rsp6gb-ladder-fixture");

// ---------------------------------------------------------------------------
// Geometry payload fixture: sphere x2 meshes + unreferenced accessor/material/image.
// ---------------------------------------------------------------------------

function f32(values: readonly number[]): Uint8Array {
  const arr = new Float32Array(values);
  return new Uint8Array(arr.buffer, arr.byteOffset, arr.byteLength);
}
function u32(values: readonly number[]): Uint8Array {
  const arr = new Uint32Array(values);
  return new Uint8Array(arr.buffer, arr.byteOffset, arr.byteLength);
}

function buildSphere(): { readonly positions: readonly number[]; readonly indices: readonly number[] } {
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
  positions.push(0, 0, 0);
  return { positions, indices };
}

function buildGltf(): { readonly gltfJson: Record<string, unknown>; readonly resourceMap: Record<string, Uint8Array> } {
  const sphere = buildSphere();
  const vertexCount = sphere.positions.length / 3;
  const positionBytes = f32(sphere.positions);
  const parts = [positionBytes, u32(sphere.indices), f32([0, 0, 0, 1, 1, 1, 2, 2, 2, 3, 3, 3]), positionBytes, new TextEncoder().encode("asc-ladder-unreferenced-image")];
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
      scenes: [{ nodes: [0, 1] }],
      nodes: [
        { mesh: 0, name: "NodeA" },
        { mesh: 1, name: "NodeB" },
      ],
      meshes: [
        { name: "MeshA", primitives: [{ attributes: { POSITION: 0 }, indices: 1, mode: 4 }] },
        { name: "MeshB", primitives: [{ attributes: { POSITION: 3 }, indices: 1, mode: 4 }] },
      ],
      accessors: [
        { bufferView: 0, componentType: 5126, count: vertexCount, type: "VEC3" },
        { bufferView: 1, componentType: 5125, count: sphere.indices.length, type: "SCALAR" },
        { bufferView: 2, componentType: 5126, count: 4, type: "VEC3" },
        { bufferView: 3, componentType: 5126, count: vertexCount, type: "VEC3" },
      ],
      materials: [{}],
      images: [{ bufferView: 4, mimeType: "image/png" }],
      bufferViews: views,
      buffers: [{ uri, byteLength: bytes.byteLength }],
    },
    resourceMap: { [uri]: bytes },
  };
}

// ---------------------------------------------------------------------------
// Recipe/ladder fixture.
// ---------------------------------------------------------------------------

/** `authoredOrder` is ONLY ever "SIMPLIFY_FIRST" for the CLD-O rejection proof; every runnable recipe authors cleanup first. */
function buildTierRecipe(tier: CandidateLadderTier, withCleanup: boolean, authoredOrder: "CLEANUP_FIRST" | "SIMPLIFY_FIRST" = "CLEANUP_FIRST"): ResolvedRecipe {
  const graph = createSourceResourceGraph({
    sourceGraphId,
    rootResourceId: sourceResourceIdRoot,
    resources: [
      createResolvedResourceEntry({
        sourceResourceId: sourceResourceIdRoot,
        referencePath: "fixture.glb",
        state: "RESOLVED",
        sourceAssetId,
        contentHash: "sha256:rsp6gb-ladder-fixture",
      }),
    ],
  });
  const simplifyParameters: JsonValue = { ladderTier: tier, targetTriangleCount: tier === "Conservative" ? 150 : tier === "Balanced" ? 100 : 60, targetError: 0.05 };
  const simplifyOperation = createRecipeOperation({ operationId: createRecipeOperationId(`op-rsp6gb-ladder-simplify-${tier}`), operationType: SIMPLIFY_MESH_OPERATION_TYPE, enabled: true, parameters: simplifyParameters });
  const cleanupOperations = withCleanup
    ? [createRecipeOperation({ operationId: createRecipeOperationId(`op-rsp6gb-ladder-cleanup-${tier}`), operationType: ASSET_SAFE_CLEANUP_OPERATION_TYPE, enabled: true, parameters: {} })]
    : [];
  const recipe = createRecipe({
    recipeId: createRecipeId(`recipe-rsp6gb-ladder-${tier}`),
    schemaVersion: createSchemaVersion(1, 0, 0),
    name: `RSP-6G-B Ladder Fixture ${tier}`,
    sourceId: sourceAssetId,
    sourceGraphId,
    profileComposition: createProfileComposition({ aestheticProfileRef: createProfileId("rsp.aesthetic.brutalist-psx-raw"), genrePolicyRefs: [] }),
    // CORR1: authored order == worker order (cleanup BEFORE simplify); the opposite order is rejected at the boundary.
    operations: authoredOrder === "CLEANUP_FIRST" ? [...cleanupOperations, simplifyOperation] : [simplifyOperation, ...cleanupOperations],
  });
  return resolveRecipe({
    recipe,
    sourceGraph: graph,
    contentSelector: { kind: "WHOLE_SOURCE" },
    operationClassificationRegistry: createOperationClassificationRegistry([
      [SIMPLIFY_MESH_OPERATION_TYPE, "BAKED_ASSET_OPERATION"],
      [ASSET_SAFE_CLEANUP_OPERATION_TYPE, "BAKED_ASSET_OPERATION"],
    ]),
  });
}

function buildManifest(): ToolchainManifest {
  return {
    prepEngineVersion: "prep-engine-rsp6gb-ladder-fixture",
    processingPlannerImplementationVersion: ASSET_TRANSLATION_PLAN_IMPLEMENTATION_VERSION,
    semanticNormalizationVersion: ASSET_SEMANTICS_NORMALIZATION_VERSION,
    capabilities: createCapabilityManifest([
      { capability: SIMPLIFY_MESH_CAPABILITY, implementationVersion: "meshoptimizer@1.2.0+rsp6c-adapter-v1", determinismClass: "LOGICALLY_DETERMINISTIC" },
      { capability: ASSET_SAFE_CLEANUP_OPERATION_CAPABILITY, implementationVersion: RSP6GB_ASSET_SAFE_CLEANUP_IMPLEMENTATION_VERSION, determinismClass: "LOGICALLY_DETERMINISTIC" },
    ]),
    technicalRepairs: createTechnicalRepairRegistry([]),
  };
}

interface LadderFixture {
  readonly ladder: CandidateLadderAssembly;
  readonly basePayload: CandidateLadderBasePayload;
  readonly notRequested: Readonly<Record<CandidateLadderTier, GeometryPrecisionRecipeBinding>>;
}

function buildLadderFixture(cleanupTiers: readonly CandidateLadderTier[]): LadderFixture {
  const recipes = new Map(TIERS.map((tier) => [tier, buildTierRecipe(tier, cleanupTiers.includes(tier))] as const));
  const anyRecipe = recipes.get("Conservative");
  assert.ok(anyRecipe !== undefined);
  // Mesh 1 owns a byte-identical duplicate of mesh 0's POSITION accessor; cleanup retains it (alias hazard) and prunes only the unreferenced resources.
  const geometryAnalysisIdentity: GeometryAnalysisIdentity = {
    sourceGraphHash: anyRecipe.sourceGraphHash,
    primitiveLocatorValue: createPrimitiveStructuralLocator(anyRecipe.sourceGraphHash, 1, 0).value,
    meshLocatorValue: createMeshStructuralLocator(anyRecipe.sourceGraphHash, 1).value,
    contentSelectionIdentityValue: anyRecipe.contentSelectionIdentity,
  };
  const toolchainManifest = buildManifest();
  const toolchainIdentity = computeToolchainIdentity(toolchainManifest);
  const intents = TIERS.map((tier) => {
    const resolvedRecipe = recipes.get(tier);
    assert.ok(resolvedRecipe !== undefined);
    const outcome = parseCandidateLadderTierIntent({ resolvedRecipe, toolchainIdentity, toolchainManifest, geometryAnalysisIdentity });
    assert.equal(outcome.kind, "PARSED", outcome.kind === "PARSED" ? "" : outcome.reason);
    if (outcome.kind !== "PARSED") throw new Error("unreachable");
    return outcome.tierIntent;
  });
  const assembly = assembleCandidateLadder(intents);
  assert.equal(assembly.kind, "ASSEMBLED");
  if (assembly.kind !== "ASSEMBLED") throw new Error("unreachable");

  const binding = (tier: CandidateLadderTier): GeometryPrecisionRecipeBinding => {
    const resolvedRecipe = recipes.get(tier);
    assert.ok(resolvedRecipe !== undefined);
    const outcome = parseGeometryPrecisionRecipeBinding({ resolvedRecipe, toolchainIdentity, toolchainManifest, geometryAnalysisIdentity });
    assert.equal(outcome.kind, "BOUND");
    if (outcome.kind !== "BOUND") throw new Error("unreachable");
    return outcome.binding;
  };

  const { gltfJson, resourceMap } = buildGltf();
  const basePayload: CandidateLadderBasePayload = {
    format: "gltf",
    gltfJson,
    resourceMap,
    primitiveLocator: { meshIndex: 1, primitiveIndex: 0 },
    maxTriangleCountForDeepAnalysis: 1_000_000,
    applyAutoSafeRepairs: true,
    translationEligibility: { identity: geometryAnalysisIdentity, eligibility: { status: "ELIGIBLE", reasons: [] } },
    domainResourceBudget: CANDIDATE_BUDGET,
  };
  return {
    ladder: assembly.ladder,
    basePayload,
    notRequested: { Conservative: binding("Conservative"), Balanced: binding("Balanced"), Aggressive: binding("Aggressive") },
  };
}

interface CapturingRun {
  readonly result: CandidateLadderRunResult;
  readonly dispatched: Record<string, unknown>[];
}

async function runLadder(fixture: LadderFixture, extra: { readonly assetSafeCleanupExecution?: { readonly resourceBudget: { readonly maxResourceCount: number; readonly maxHashedBytes: number } } }): Promise<CapturingRun> {
  const runner = new ProcessingJobRunner(createGeometryCandidateOnlyTrustedWorkerEntrypoints());
  const dispatched: Record<string, unknown>[] = [];
  const original = runner.startJob.bind(runner);
  runner.startJob = (options) => {
    assert.equal(options.workerEntrypoint, GEOMETRY_CANDIDATE_WORKER_ENTRYPOINT);
    dispatched.push(options.payload as Record<string, unknown>);
    return original(options);
  };
  const result = await startCandidateLadderJob({
    runner,
    ladder: fixture.ladder,
    basePayload: fixture.basePayload,
    timeoutMsPerTier: GENEROUS_TIMEOUT_MS,
    geometryPrecisionByTier: fixture.notRequested,
    ...extra,
  }).outcome;
  return { result, dispatched };
}

function tierOutcome(result: CandidateLadderRunResult, tier: CandidateLadderTier) {
  const entry = result.tiers.find((candidate) => candidate.tier === tier);
  assert.ok(entry !== undefined);
  return entry;
}

// ---------------------------------------------------------------------------
// Tests.
// ---------------------------------------------------------------------------

void test("CLD-1: a tier requests cleanup ONLY via its own recipe-derived intent -- Balanced runs cleanup, Conservative/Aggressive never do, even with a shared execution budget", async () => {
  const fixture = buildLadderFixture(["Balanced"]);
  assert.equal(fixture.ladder.tiers.find((tier) => tier.tier === "Balanced")?.assetSafeCleanupRequested, true);
  assert.equal("assetSafeCleanupRequested" in (fixture.ladder.tiers.find((tier) => tier.tier === "Conservative") ?? {}), false);

  const { result, dispatched } = await runLadder(fixture, { assetSafeCleanupExecution: { resourceBudget: CLEANUP_BUDGET } });
  assert.equal(result.terminatedEarly, false);
  assert.equal(dispatched.length, 3);
  assert.deepEqual(
    dispatched.map((payload) => "assetSafeCleanup" in payload),
    [false, true, false],
    "only the tier whose own recipe requested cleanup carries the request on its dispatched payload",
  );
  for (const tier of TIERS) {
    const entry = tierOutcome(result, tier);
    assert.equal(entry.state, "RAN");
    if (entry.state !== "RAN" || entry.outcome.state !== "CANDIDATE_OUTCOME") {
      assert.fail(`tier ${tier} did not produce a CANDIDATE_OUTCOME`);
    }
    if (tier === "Balanced") {
      assert.equal(entry.outcome.assetSafeCleanupEvidence?.outcome, "APPLIED");
    } else {
      assert.equal(entry.outcome.assetSafeCleanupEvidence, undefined, `${tier} must carry no cleanup evidence`);
    }
    assert.equal(entry.outcome.candidateOutcome.kind, "GENERATED");
  }
});

void test("CLD-2: a tier that requests cleanup with NO assetSafeCleanupExecution fails closed up front -- every tier NOT_RUN, no job ever dispatched", async () => {
  const fixture = buildLadderFixture(["Aggressive"]);
  const { result, dispatched } = await runLadder(fixture, {});
  assert.equal(dispatched.length, 0);
  assert.equal(result.terminatedEarly, true);
  assert.match(result.terminationReason ?? "", /assetSafeCleanupExecution/);
  assert.ok(result.tiers.every((entry) => entry.state === "NOT_RUN"));
});

void test("CLD-3: a supplied execution budget never turns cleanup ON for a ladder where no tier's recipe requested it (and no evidence is fabricated)", async () => {
  const fixture = buildLadderFixture([]);
  const { result, dispatched } = await runLadder(fixture, { assetSafeCleanupExecution: { resourceBudget: CLEANUP_BUDGET } });
  assert.equal(dispatched.length, 3);
  assert.ok(dispatched.every((payload) => !("assetSafeCleanup" in payload)));
  for (const entry of result.tiers) {
    assert.equal(entry.state, "RAN");
    if (entry.state === "RAN" && entry.outcome.state === "CANDIDATE_OUTCOME") {
      assert.equal(entry.outcome.assetSafeCleanupEvidence, undefined);
    }
  }
});

void test("CLD-4: a cleanup failure on the first tier is TERMINAL for the ladder -- recorded verbatim, later tiers NOT_RUN", async () => {
  const fixture = buildLadderFixture(["Conservative", "Balanced", "Aggressive"]);
  const { result, dispatched } = await runLadder(fixture, { assetSafeCleanupExecution: { resourceBudget: { maxResourceCount: 1, maxHashedBytes: 1_000_000_000 } } });
  assert.equal(dispatched.length, 1, "later tiers are never dispatched after a terminal cleanup failure");
  const first = tierOutcome(result, "Conservative");
  assert.equal(first.state, "RAN");
  if (first.state === "RAN") {
    assert.equal(first.outcome.state, "ASSET_SAFE_CLEANUP_FAILED");
    assert.equal(isTerminalOutcome(first.outcome), true);
    if (first.outcome.state === "ASSET_SAFE_CLEANUP_FAILED") {
      assert.equal(first.outcome.failureCode, "RESOURCE_LIMIT");
    }
  }
  assert.equal(tierOutcome(result, "Balanced").state, "NOT_RUN");
  assert.equal(tierOutcome(result, "Aggressive").state, "NOT_RUN");
  assert.equal(result.terminatedEarly, true);
});

void test("CLD-5: a legacy ladder (no cleanup anywhere, no execution supplied) dispatches payloads with no cleanup key and behaves exactly as before", async () => {
  const fixture = buildLadderFixture([]);
  const { result, dispatched } = await runLadder(fixture, {});
  assert.equal(result.terminatedEarly, false);
  assert.ok(dispatched.every((payload) => !("assetSafeCleanup" in payload)));
  assert.ok(result.tiers.every((entry) => entry.state === "RAN" && entry.outcome.state === "CANDIDATE_OUTCOME" && entry.outcome.candidateOutcome.kind === "GENERATED"));
});

void test("CLD-O: a tier recipe authoring simplify BEFORE cleanup is rejected at the trusted boundary with INVALID_OPERATION_ORDER -- it yields no tier intent, so the ladder can never be assembled and NO worker payload is ever dispatched", () => {
  const manifest = buildManifest();
  const toolchainIdentity = computeToolchainIdentity(manifest);
  const recipes = new Map(TIERS.map((tier) => [tier, buildTierRecipe(tier, true, tier === "Balanced" ? "SIMPLIFY_FIRST" : "CLEANUP_FIRST")] as const));
  const anyRecipe = recipes.get("Conservative");
  assert.ok(anyRecipe !== undefined);
  const geometryAnalysisIdentity: GeometryAnalysisIdentity = {
    sourceGraphHash: anyRecipe.sourceGraphHash,
    primitiveLocatorValue: createPrimitiveStructuralLocator(anyRecipe.sourceGraphHash, 1, 0).value,
    meshLocatorValue: createMeshStructuralLocator(anyRecipe.sourceGraphHash, 1).value,
    contentSelectionIdentityValue: anyRecipe.contentSelectionIdentity,
  };
  const outcomes = TIERS.map((tier) => {
    const resolvedRecipe = recipes.get(tier);
    assert.ok(resolvedRecipe !== undefined);
    return [tier, parseCandidateLadderTierIntent({ resolvedRecipe, toolchainIdentity, toolchainManifest: manifest, geometryAnalysisIdentity })] as const;
  });
  const byTier = new Map(outcomes);
  assert.equal(byTier.get("Conservative")?.kind, "PARSED");
  assert.equal(byTier.get("Aggressive")?.kind, "PARSED");
  const balanced = byTier.get("Balanced");
  assert.equal(balanced?.kind, "INVALID_OPERATION_ORDER");
  if (balanced?.kind === "INVALID_OPERATION_ORDER") {
    assert.match(balanced.reason, /"AssetSafeCleanup" first/);
  }

  const parsedIntents = outcomes.flatMap(([, outcome]) => (outcome.kind === "PARSED" ? [outcome.tierIntent] : []));
  assert.equal(parsedIntents.length, 2, "only the two correctly-ordered tiers yield an intent");
  const assembly = assembleCandidateLadder(parsedIntents);
  assert.equal(assembly.kind, "MISSING_TIER", "a ladder with a rejected tier can never be assembled, so startCandidateLadderJob has nothing to run");
});
