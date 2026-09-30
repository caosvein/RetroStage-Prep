/**
 * RSP-6G-B2 test group LAD: `QuantizeGeometryAttributes` through the REAL
 * `startCandidateLadderJob` path. A ladder tier requests attribute
 * quantization ONLY via its own trusted `GeometryPrecisionRecipeBinding`
 * (`intent.attributePolicy`, parsed from that tier's own resolved recipe
 * by the real `parseGeometryPrecisionRecipeBinding`); the shared
 * `geometryPrecisionExecution.attributeResourceBudget` is orchestration
 * input only and can never turn attribute quantization on or off for a
 * tier. These tests build REAL resolved recipes per tier, parse and
 * assemble them, and run them through the real worker/job trio -- nothing
 * mocked; `runner.startJob` is only WRAPPED to capture the payloads
 * actually dispatched.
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
  GEOMETRY_ATTRIBUTE_QUANTIZATION_CAPABILITY,
  GEOMETRY_POSITION_QUANTIZATION_CAPABILITY,
  RSP6F_POSITION_QUANTIZATION_IMPLEMENTATION_VERSION,
  RSP6GB_ATTRIBUTE_QUANTIZER_IMPLEMENTATION_VERSION,
  type CandidateLadderAssembly,
  type CandidateLadderTier,
  type GeometryAnalysisIdentity,
} from "@retrostage-prep/geometry";

import { QUANTIZE_GEOMETRY_ATTRIBUTES_OPERATION_TYPE } from "./geometry-attribute-operation-definition.ts";
import { createGeometryCandidateOnlyTrustedWorkerEntrypoints, GEOMETRY_CANDIDATE_WORKER_ENTRYPOINT } from "./geometry-candidate-job.ts";
import { parseCandidateLadderTierIntent } from "./geometry-candidate-ladder-recipe.ts";
import { startCandidateLadderJob, type CandidateLadderBasePayload, type CandidateLadderRunResult } from "./geometry-candidate-ladder-job.ts";
import { SIMPLIFY_MESH_CAPABILITY, SIMPLIFY_MESH_OPERATION_TYPE } from "./geometry-candidate-operation-definition.ts";
import { GEOMETRY_PRECISION_BASIS_RESOLUTION_CAPABILITY, GEOMETRY_PRECISION_BASIS_RESOLUTION_IMPLEMENTATION_VERSION } from "./geometry-precision-adapter.ts";
import { QUANTIZE_GEOMETRY_POSITIONS_OPERATION_TYPE } from "./geometry-precision-operation-definition.ts";
import { parseGeometryPrecisionRecipeBinding, type GeometryPrecisionRecipeBinding } from "./geometry-precision-recipe.ts";

const GENEROUS_TIMEOUT_MS = 30_000;
const CANDIDATE_BUDGET = { maxInputVertexCount: 10_000, maxInputTriangleCount: 10_000 };
const BASIS_BUDGET = { maxMeshPrimitiveCount: 10, maxAggregatePositionVertexCount: 10_000, maxAggregatePositionScalarCount: 100_000 };
const QUANTIZATION_BUDGET = { maxVertexCount: 10_000, maxScalarCount: 100_000, maxOutputBufferBytes: 10_000_000 };
const ATTRIBUTE_BUDGET = { maxVertexCount: 10_000, maxIndexCount: 30_000, maxTexcoordSetCount: 8, maxScalarCount: 1_000_000, maxOutputBufferBytes: 8_000_000 };
const TIERS: readonly CandidateLadderTier[] = ["Conservative", "Balanced", "Aggressive"];

const sourceGraphId = createSourceGraphId("graph-rsp6gb2-ladder-fixture");
const sourceAssetId = createSourceAssetId("asset-rsp6gb2-ladder-fixture-glb");
const sourceResourceIdRoot = createSourceResourceId("res-root-rsp6gb2-ladder-fixture");

// ---------------------------------------------------------------------------
// Geometry payload fixture: one UV-sphere primitive (POSITION + unit NORMAL).
// ---------------------------------------------------------------------------

function f32(values: readonly number[]): Uint8Array {
  const arr = new Float32Array(values);
  return new Uint8Array(arr.buffer, arr.byteOffset, arr.byteLength);
}
function u32(values: readonly number[]): Uint8Array {
  const arr = new Uint32Array(values);
  return new Uint8Array(arr.buffer, arr.byteOffset, arr.byteLength);
}

function buildSphere(): { readonly positions: readonly number[]; readonly normals: readonly number[]; readonly indices: readonly number[] } {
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
  // Every position lies on the sphere, so its outward unit normal is position / RADIUS (never zero).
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

function buildGltf(): { readonly gltfJson: Record<string, unknown>; readonly resourceMap: Record<string, Uint8Array> } {
  const sphere = buildSphere();
  const vertexCount = sphere.positions.length / 3;
  const parts = [f32(sphere.positions), f32(sphere.normals), u32(sphere.indices)];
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
      meshes: [{ name: "Sphere", primitives: [{ attributes: { POSITION: 0, NORMAL: 1 }, indices: 2, mode: 4 }] }],
      accessors: [
        { bufferView: 0, componentType: 5126, count: vertexCount, type: "VEC3" },
        { bufferView: 1, componentType: 5126, count: vertexCount, type: "VEC3" },
        { bufferView: 2, componentType: 5125, count: sphere.indices.length, type: "SCALAR" },
      ],
      materials: [{}],
      bufferViews: views,
      buffers: [{ uri, byteLength: bytes.byteLength }],
    },
    resourceMap: { [uri]: bytes },
  };
}

// ---------------------------------------------------------------------------
// Recipe/ladder fixture.
// ---------------------------------------------------------------------------

/** What one tier's own resolved recipe authors beyond `SimplifyMesh`. */
interface TierSpec {
  /** A `QuantizeGeometryPositions` op (policy NONE: an explicit, honest no-op that yields a GENERATED Stage-40 candidate). */
  readonly position: boolean;
  /** When defined, a `QuantizeGeometryAttributes` op quantizing NORMAL at these levels. */
  readonly normalLevels?: number;
}

type TierSpecs = Readonly<Record<CandidateLadderTier, TierSpec>>;

const SAME_SPEC = (spec: TierSpec): TierSpecs => ({ Conservative: spec, Balanced: spec, Aggressive: spec });

function buildTierRecipe(tier: CandidateLadderTier, spec: TierSpec): ResolvedRecipe {
  const graph = createSourceResourceGraph({
    sourceGraphId,
    rootResourceId: sourceResourceIdRoot,
    resources: [
      createResolvedResourceEntry({
        sourceResourceId: sourceResourceIdRoot,
        referencePath: "fixture.glb",
        state: "RESOLVED",
        sourceAssetId,
        contentHash: "sha256:rsp6gb2-ladder-fixture",
      }),
    ],
  });
  const simplifyParameters: JsonValue = { ladderTier: tier, targetTriangleCount: tier === "Conservative" ? 150 : tier === "Balanced" ? 100 : 60, targetError: 0.05 };
  const positionParameters: JsonValue = { geometryPrecisionIntent: "PRECISION_MEDIUM", position: { policy: "NONE" } };
  const recipe = createRecipe({
    recipeId: createRecipeId(`recipe-rsp6gb2-ladder-${tier}`),
    schemaVersion: createSchemaVersion(1, 0, 0),
    name: `RSP-6G-B2 Ladder Fixture ${tier}`,
    sourceId: sourceAssetId,
    sourceGraphId,
    profileComposition: createProfileComposition({ aestheticProfileRef: createProfileId("rsp.aesthetic.brutalist-psx-raw"), genrePolicyRefs: [] }),
    operations: [
      createRecipeOperation({ operationId: createRecipeOperationId(`op-rsp6gb2-ladder-simplify-${tier}`), operationType: SIMPLIFY_MESH_OPERATION_TYPE, enabled: true, parameters: simplifyParameters }),
      ...(spec.position
        ? [createRecipeOperation({ operationId: createRecipeOperationId(`op-rsp6gb2-ladder-position-${tier}`), operationType: QUANTIZE_GEOMETRY_POSITIONS_OPERATION_TYPE, enabled: true, parameters: positionParameters })]
        : []),
      ...(spec.normalLevels === undefined
        ? []
        : [
            createRecipeOperation({
              operationId: createRecipeOperationId(`op-rsp6gb2-ladder-attributes-${tier}`),
              operationType: QUANTIZE_GEOMETRY_ATTRIBUTES_OPERATION_TYPE,
              enabled: true,
              parameters: { geometryPrecisionIntent: "PRECISION_MEDIUM", normal: { policy: "QUANTIZE", levels: spec.normalLevels } },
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

function buildManifest(): ToolchainManifest {
  return {
    prepEngineVersion: "prep-engine-rsp6gb2-ladder-fixture",
    processingPlannerImplementationVersion: ASSET_TRANSLATION_PLAN_IMPLEMENTATION_VERSION,
    semanticNormalizationVersion: ASSET_SEMANTICS_NORMALIZATION_VERSION,
    capabilities: createCapabilityManifest([
      { capability: SIMPLIFY_MESH_CAPABILITY, implementationVersion: "meshoptimizer@1.2.0+rsp6c-adapter-v1", determinismClass: "LOGICALLY_DETERMINISTIC" },
      { capability: GEOMETRY_POSITION_QUANTIZATION_CAPABILITY, implementationVersion: RSP6F_POSITION_QUANTIZATION_IMPLEMENTATION_VERSION, determinismClass: "LOGICALLY_DETERMINISTIC" },
      { capability: GEOMETRY_PRECISION_BASIS_RESOLUTION_CAPABILITY, implementationVersion: GEOMETRY_PRECISION_BASIS_RESOLUTION_IMPLEMENTATION_VERSION, determinismClass: "LOGICALLY_DETERMINISTIC" },
      { capability: GEOMETRY_ATTRIBUTE_QUANTIZATION_CAPABILITY, implementationVersion: RSP6GB_ATTRIBUTE_QUANTIZER_IMPLEMENTATION_VERSION, determinismClass: "LOGICALLY_DETERMINISTIC" },
    ]),
    technicalRepairs: createTechnicalRepairRegistry([]),
  };
}

interface LadderFixture {
  readonly ladder: CandidateLadderAssembly;
  readonly basePayload: CandidateLadderBasePayload;
  readonly bindings: Readonly<Record<CandidateLadderTier, GeometryPrecisionRecipeBinding>>;
}

function buildLadderFixture(specs: TierSpecs): LadderFixture {
  const recipes = new Map(TIERS.map((tier) => [tier, buildTierRecipe(tier, specs[tier])] as const));
  const anyRecipe = recipes.get("Conservative");
  assert.ok(anyRecipe !== undefined);
  const geometryAnalysisIdentity: GeometryAnalysisIdentity = {
    sourceGraphHash: anyRecipe.sourceGraphHash,
    primitiveLocatorValue: createPrimitiveStructuralLocator(anyRecipe.sourceGraphHash, 0, 0).value,
    meshLocatorValue: createMeshStructuralLocator(anyRecipe.sourceGraphHash, 0).value,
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
    assert.equal(outcome.kind, "BOUND", outcome.kind === "BOUND" ? "" : `binding for ${tier} did not bind: ${outcome.kind}`);
    if (outcome.kind !== "BOUND") throw new Error("unreachable");
    return outcome.binding;
  };

  const { gltfJson, resourceMap } = buildGltf();
  const basePayload: CandidateLadderBasePayload = {
    format: "gltf",
    gltfJson,
    resourceMap,
    primitiveLocator: { meshIndex: 0, primitiveIndex: 0 },
    maxTriangleCountForDeepAnalysis: 1_000_000,
    applyAutoSafeRepairs: true,
    translationEligibility: { identity: geometryAnalysisIdentity, eligibility: { status: "ELIGIBLE", reasons: [] } },
    domainResourceBudget: CANDIDATE_BUDGET,
  };
  return {
    ladder: assembly.ladder,
    basePayload,
    bindings: { Conservative: binding("Conservative"), Balanced: binding("Balanced"), Aggressive: binding("Aggressive") },
  };
}

interface CapturingRun {
  readonly result: CandidateLadderRunResult;
  readonly dispatched: Record<string, unknown>[];
}

interface ExecutionOptions {
  /** Omit the field entirely to prove the up-front guard. */
  readonly attributeResourceBudget?: typeof ATTRIBUTE_BUDGET | undefined;
}

async function runLadder(fixture: LadderFixture, options: ExecutionOptions = {}): Promise<CapturingRun> {
  const runner = new ProcessingJobRunner(createGeometryCandidateOnlyTrustedWorkerEntrypoints());
  const dispatched: Record<string, unknown>[] = [];
  const original = runner.startJob.bind(runner);
  runner.startJob = (startOptions) => {
    assert.equal(startOptions.workerEntrypoint, GEOMETRY_CANDIDATE_WORKER_ENTRYPOINT);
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
      ...(options.attributeResourceBudget === undefined ? {} : { attributeResourceBudget: options.attributeResourceBudget }),
    },
    toolchainManifest: buildManifest(),
  }).outcome;
  return { result, dispatched };
}

function tierOutcome(result: CandidateLadderRunResult, tier: CandidateLadderTier) {
  const entry = result.tiers.find((candidate) => candidate.tier === tier);
  assert.ok(entry !== undefined);
  return entry;
}

function candidateOutcomeOf(result: CandidateLadderRunResult, tier: CandidateLadderTier) {
  const entry = tierOutcome(result, tier);
  assert.equal(entry.state, "RAN", `${tier} did not run`);
  if (entry.state !== "RAN" || entry.outcome.state !== "CANDIDATE_OUTCOME") {
    assert.fail(`tier ${tier} did not produce a CANDIDATE_OUTCOME`);
  }
  return entry.outcome;
}

function precisionWireOf(payload: Record<string, unknown>): Record<string, unknown> | undefined {
  const wire = payload["geometryPrecision"];
  return wire === undefined ? undefined : (wire as Record<string, unknown>);
}

function normalLevelsOf(outcome: ReturnType<typeof candidateOutcomeOf>): number | undefined {
  const attribute = outcome.geometryAttributeOutcome;
  if (attribute === undefined || attribute.kind !== "GENERATED") return undefined;
  const policy = attribute.candidate.parameters.normal;
  return policy.kind === "QUANTIZE" ? policy.levels : undefined;
}

// ---------------------------------------------------------------------------
// Tests.
// ---------------------------------------------------------------------------

void test("LAD-1: a tier requests attribute quantization ONLY via its own trusted binding -- Balanced carries the wire, position-only Conservative and Stage-40-free Aggressive never do, even with a shared attributeResourceBudget", async () => {
  const fixture = buildLadderFixture({
    Conservative: { position: true },
    Balanced: { position: true, normalLevels: 64 },
    Aggressive: { position: false },
  });
  assert.equal(fixture.bindings.Conservative.kind, "REQUESTED");
  assert.equal(fixture.bindings.Balanced.kind, "REQUESTED");
  assert.equal(fixture.bindings.Aggressive.kind, "NOT_REQUESTED");
  if (fixture.bindings.Conservative.kind === "REQUESTED") assert.equal(fixture.bindings.Conservative.intent.attributePolicy, undefined);
  if (fixture.bindings.Balanced.kind === "REQUESTED") assert.notEqual(fixture.bindings.Balanced.intent.attributePolicy, undefined);

  const { result, dispatched } = await runLadder(fixture, { attributeResourceBudget: ATTRIBUTE_BUDGET });
  assert.equal(result.terminatedEarly, false);
  assert.equal(dispatched.length, 3);

  const [conservativeWire, balancedWire, aggressiveWire] = dispatched.map(precisionWireOf);
  assert.ok(conservativeWire !== undefined && !("attributes" in conservativeWire), "position-only tier carries no attributes request");
  assert.ok(balancedWire !== undefined && "attributes" in balancedWire, "the tier whose own recipe authored the op carries the request");
  assert.equal(aggressiveWire, undefined, "a tier with no Stage-40 op carries no geometryPrecision wire at all");
  assert.deepEqual(balancedWire["attributes"], {
    normal: { kind: "QUANTIZE", levels: 64 },
    texcoord: { kind: "NONE" },
    resourceBudget: ATTRIBUTE_BUDGET,
  });

  const conservative = candidateOutcomeOf(result, "Conservative");
  const balanced = candidateOutcomeOf(result, "Balanced");
  const aggressive = candidateOutcomeOf(result, "Aggressive");
  assert.equal(conservative.geometryPrecisionOutcome?.kind, "GENERATED");
  assert.equal(conservative.geometryAttributeOutcome, undefined, "no attribute outcome for a tier that never requested it");
  assert.equal(balanced.geometryAttributeOutcome?.kind, "GENERATED");
  assert.equal(normalLevelsOf(balanced), 64);
  assert.equal(aggressive.geometryPrecisionOutcome, undefined);
  assert.equal(aggressive.geometryAttributeOutcome, undefined);
});

void test("LAD-2: a REQUESTED tier binding with an attribute request but NO attributeResourceBudget fails closed up front -- every tier NOT_RUN, no job ever dispatched", async () => {
  const fixture = buildLadderFixture({
    Conservative: { position: true },
    Balanced: { position: true },
    Aggressive: { position: true, normalLevels: 8 },
  });
  const { result, dispatched } = await runLadder(fixture);
  assert.equal(dispatched.length, 0);
  assert.equal(result.terminatedEarly, true);
  assert.match(result.terminationReason ?? "", /attributeResourceBudget/);
  assert.ok(result.tiers.every((entry) => entry.state === "NOT_RUN"));
});

void test("LAD-3: a supplied attributeResourceBudget never turns attribute quantization ON for a ladder where no tier's recipe requested it (no wire, no fabricated outcome)", async () => {
  const fixture = buildLadderFixture(SAME_SPEC({ position: true }));
  const { result, dispatched } = await runLadder(fixture, { attributeResourceBudget: ATTRIBUTE_BUDGET });
  assert.equal(result.terminatedEarly, false);
  assert.equal(dispatched.length, 3);
  for (const payload of dispatched) {
    const wire = precisionWireOf(payload);
    assert.ok(wire !== undefined);
    assert.equal("attributes" in wire, false);
  }
  for (const tier of TIERS) {
    const outcome = candidateOutcomeOf(result, tier);
    assert.equal(outcome.geometryPrecisionOutcome?.kind, "GENERATED");
    assert.equal(outcome.geometryAttributeOutcome, undefined);
  }
});

void test("LAD-4: each tier's attribute policy comes from its OWN recipe -- three different normal levels ride three different dispatched wires and produce three distinct GENERATED candidates", async () => {
  const fixture = buildLadderFixture({
    Conservative: { position: true, normalLevels: 256 },
    Balanced: { position: true, normalLevels: 64 },
    Aggressive: { position: true, normalLevels: 8 },
  });
  const { result, dispatched } = await runLadder(fixture, { attributeResourceBudget: ATTRIBUTE_BUDGET });
  assert.equal(result.terminatedEarly, false);
  assert.deepEqual(
    dispatched.map((payload) => {
      const attributes = precisionWireOf(payload)?.["attributes"] as { normal?: { levels?: number } } | undefined;
      return attributes?.normal?.levels;
    }),
    [256, 64, 8],
  );
  const levels = TIERS.map((tier) => normalLevelsOf(candidateOutcomeOf(result, tier)));
  assert.deepEqual(levels, [256, 64, 8]);

  // Distinct recipes => distinct logical output identities (one candidate, one identity per tier).
  const identities = TIERS.map((tier) => {
    const attribute = candidateOutcomeOf(result, tier).geometryAttributeOutcome;
    assert.equal(attribute?.kind, "GENERATED");
    return attribute?.kind === "GENERATED" ? JSON.stringify(attribute.candidate.logicalOutputIdentity) : "";
  });
  assert.equal(new Set(identities).size, 3);
});

void test("LAD-5: an attribute-stage failure (resource limit) is recorded verbatim per tier, is never CANDIDATE_READY, and does not invent evidence for later tiers", async () => {
  const fixture = buildLadderFixture(SAME_SPEC({ position: true, normalLevels: 64 }));
  const { result, dispatched } = await runLadder(fixture, { attributeResourceBudget: { ...ATTRIBUTE_BUDGET, maxVertexCount: 1 } });
  assert.equal(dispatched.length, 3, "a resource limit is per-tier evidence, not a ladder-terminal state");
  for (const tier of TIERS) {
    const outcome = candidateOutcomeOf(result, tier);
    assert.equal(outcome.geometryPrecisionOutcome?.kind, "GENERATED", `${tier}: the position half is an honest completed attempt`);
    assert.equal(outcome.geometryAttributeOutcome?.kind, "RESOURCE_LIMIT", `${tier}: attribute failure is recorded verbatim`);
  }
});

void test("LAD-6: a legacy ladder (no Stage-40 op anywhere, no geometryPrecision wire, no attribute budget) dispatches exactly as before RSP-6G-B2", async () => {
  const fixture = buildLadderFixture(SAME_SPEC({ position: false }));
  for (const tier of TIERS) assert.equal(fixture.bindings[tier].kind, "NOT_REQUESTED");
  const { result, dispatched } = await runLadder(fixture);
  assert.equal(result.terminatedEarly, false);
  assert.equal(dispatched.length, 3);
  assert.ok(dispatched.every((payload) => !("geometryPrecision" in payload)));
  for (const tier of TIERS) {
    const outcome = candidateOutcomeOf(result, tier);
    assert.equal(outcome.geometryPrecisionOutcome, undefined);
    assert.equal(outcome.geometryAttributeOutcome, undefined);
    assert.equal(outcome.candidateOutcome.kind, "GENERATED");
  }
});
