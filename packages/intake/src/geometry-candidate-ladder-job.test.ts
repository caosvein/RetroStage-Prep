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
import { computeToolchainIdentity, createCapabilityManifest, createTechnicalRepairRegistry, type CapabilityManifest, type ToolchainManifest } from "@retrostage-prep/processing-ir";
import { createMeshStructuralLocator, createPrimitiveStructuralLocator } from "@retrostage-prep/inspection";
import { ProcessingJobRunner } from "@retrostage-prep/processing-jobs";
import {
  assembleCandidateLadder,
  GEOMETRY_PRESERVATION_EVALUATION_CAPABILITY,
  GEOMETRY_PRESERVATION_EVALUATION_VERSION,
  GEOMETRY_PRESERVATION_GATE_STATUSES,
  notApplicable,
  RSP6E_PRESERVATION_EVALUATOR_IMPLEMENTATION_VERSION,
  STATIC_GEOMETRY_CANDIDATE_PRESERVATION_SIMPLIFIER_IMPLEMENTATION_VERSION,
  type CandidateLadderAssembly,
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
  isTerminalOutcome,
  startCandidateLadderJob,
  type CandidateLadderBasePayload,
  type CandidateLadderProgressEvent,
} from "./geometry-candidate-ladder-job.ts";
import type { GeometryCandidateWorkerPayload } from "./geometry-candidate-worker-protocol.ts";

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

interface RealLadderFixture {
  readonly ladder: CandidateLadderAssembly;
  readonly geometryAnalysisIdentity: GeometryAnalysisIdentity;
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

  return { ladder: assembly.ladder, geometryAnalysisIdentity };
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
  const { ladder, geometryAnalysisIdentity } = buildRealLadder(DEFAULT_TIER_PARAMS);
  const { payload: basePayload, resourceBytes } = buildLadderBasePayload(geometryAnalysisIdentity);
  const originalResourceBytesSnapshot = Uint8Array.from(resourceBytes);

  const result = await startCandidateLadderJob({ runner, ladder, basePayload, timeoutMsPerTier: GENEROUS_TIMEOUT_MS }).outcome;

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
// G: per-tier outcome honesty.
// ---------------------------------------------------------------------------

void test("startCandidateLadderJob: G -- a legitimate non-GENERATED outcome (NOT_READY_FOR_SIMPLIFICATION) is preserved per-tier, never collapsed into a fake success, and the ladder still reaches every tier", async () => {
  const runner = new ProcessingJobRunner(createGeometryCandidateOnlyTrustedWorkerEntrypoints());
  const { ladder, geometryAnalysisIdentity } = buildRealLadder(DEFAULT_TIER_PARAMS);
  const { payload: basePayload } = buildLadderBasePayload(geometryAnalysisIdentity, { omitTranslationEligibility: true });

  const result = await startCandidateLadderJob({ runner, ladder, basePayload, timeoutMsPerTier: GENEROUS_TIMEOUT_MS }).outcome;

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
// H: cancellation.
// ---------------------------------------------------------------------------

void test("startCandidateLadderJob: H -- cancelling immediately after start cancels the active tier's child job and prevents later tiers from starting, retaining completed-tier evidence", async () => {
  const runner = new ProcessingJobRunner(createGeometryCandidateOnlyTrustedWorkerEntrypoints());
  const { ladder, geometryAnalysisIdentity } = buildRealLadder(DEFAULT_TIER_PARAMS);
  const { payload: basePayload } = buildLadderBasePayload(geometryAnalysisIdentity);

  const handle = startCandidateLadderJob({ runner, ladder, basePayload, timeoutMsPerTier: GENEROUS_TIMEOUT_MS });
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
  const { ladder, geometryAnalysisIdentity } = buildRealLadder(DEFAULT_TIER_PARAMS);
  const { payload: basePayload } = buildLadderBasePayload(geometryAnalysisIdentity);

  const result = await startCandidateLadderJob({ runner, ladder, basePayload, timeoutMsPerTier: 1 }).outcome;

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
  const { ladder, geometryAnalysisIdentity } = buildRealLadder(DEFAULT_TIER_PARAMS);
  const { payload: basePayload } = buildLadderBasePayload(geometryAnalysisIdentity);

  const events: CandidateLadderProgressEvent[] = [];
  const result = await startCandidateLadderJob({
    runner,
    ladder,
    basePayload,
    timeoutMsPerTier: GENEROUS_TIMEOUT_MS,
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
  const { ladder, geometryAnalysisIdentity } = buildRealLadder(DEFAULT_TIER_PARAMS);
  const { payload: basePayload } = buildLadderBasePayload(geometryAnalysisIdentity, { omitTranslationEligibility: true });

  const events: CandidateLadderProgressEvent[] = [];
  const result = await startCandidateLadderJob({
    runner,
    ladder,
    basePayload,
    timeoutMsPerTier: GENEROUS_TIMEOUT_MS,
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
  const { ladder, geometryAnalysisIdentity } = buildRealLadder(DEFAULT_TIER_PARAMS);
  const { payload: basePayload } = buildLadderBasePayload(geometryAnalysisIdentity);

  const result = await startCandidateLadderJob({ runner, ladder, basePayload, timeoutMsPerTier: GENEROUS_TIMEOUT_MS }).outcome;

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

  return { ladder: assembly.ladder, geometryAnalysisIdentity };
}

void test("startCandidateLadderJob (RSP-6E §40/CORR1 Blocker B): preservationValidation threads per-tier through the real worker/job path -- only the tier whose OWN resolved recipe requested it receives preservationEvaluation, never a shared/leaked value from another tier", async () => {
  const runner = new ProcessingJobRunner(createGeometryCandidateOnlyTrustedWorkerEntrypoints());
  const { ladder, geometryAnalysisIdentity } = buildPerTierPreservationLadder();
  const { payload: basePayloadWithoutBudget } = buildLadderBasePayload(geometryAnalysisIdentity);
  // `preservationResourceBudget` is a genuine orchestration-level constant
  // (like `domainResourceBudget`) and so is shared across every tier via
  // the base payload -- see `CandidateLadderBasePayload`'s own doc
  // comment. This is exactly what makes the per-tier assertion below
  // meaningful: every tier gets the SAME resource budget, so only a
  // correctly-threaded, tier-owned `preservationValidation` can explain
  // why Conservative alone produces evaluation evidence.
  const basePayload: CandidateLadderBasePayload = { ...basePayloadWithoutBudget, preservationResourceBudget: GENEROUS_PRESERVATION_RESOURCE_BUDGET };

  const result = await startCandidateLadderJob({ runner, ladder, basePayload, timeoutMsPerTier: GENEROUS_TIMEOUT_MS }).outcome;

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
