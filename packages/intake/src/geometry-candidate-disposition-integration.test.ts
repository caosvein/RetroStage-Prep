/**
 * Test category: RSP-6G-E (Layer 1 + Layer 2) INTEGRATION -- the REAL candidate worker, the REAL D catalog / resolver and the REAL admission policy, projected
 * through the E adapter onto the pure disposition evaluator and the explicit-intent suggestion. Nothing the adapter reads is mocked: every outcome below is
 * produced by `startCandidateLadderJob` / `startGeometryPrecisionOnlyCandidateJob` running the trusted candidate worker over the fixture sphere (see
 * `geometry-policy-mechanics-ladder-fixture.ts`; every fixture number is TEST_ONLY), every DF-1 record by `resolveGeometryTargetsFromExactPreparation` over a
 * real RSP-6B preparation run, every policy resolution by `resolveGeometryPolicy` over `GEOMETRY_POLICY_CATALOG_V1`, and every admission decision by
 * `evaluateGeometryAdmission` over the catalog's own bounds.
 *
 * RSP-6G-E CORR1: the TEST_ONLY policy-fixture ladders / precision-only runs below are NOT the recipes the D builder authors, so they carry NO catalog evidence (a D
 * status is never borrowed by a recipe that was not authored from its resolution). The REAL D chain (resolution -> DF-1 -> D-built recipe -> strict parser ->
 * real worker -> final identity -> binder -> adapter) is exercised by EI1c / EI1e / EI2b / EI6c via `geometry-policy-catalog-chain-fixture.ts`; the binding
 * itself is proven in `geometry-candidate-catalog-binding.test.ts`.
 *
 * EI1  a real simplification ladder (three tiers, full-coverage gate) through the real catalog resolution: per-slot standing, no adoption;
 * EI2  a real precision-only tier (DF-1 NO_REDUCTION_NEEDED + a real Stage 40 over the REAL catalog numbers);
 * EI3  DF-1 NO_REDUCTION_NEEDED with no transform requested: the only source of NO_REDUCTION_NEEDED;
 * EI4  a real prepared-basis mismatch: terminal NOT_EVALUATED, later tiers NOT_RUN (never retried, never substituted);
 * EI5  the real admission vocabulary: PROCESS_REDUCED_EVIDENCE can never be RECOMMENDABLE; DEFER / REJECT never evaluate a candidate;
 * EI6  Layer 2 over the real ladder: explicit intents only, no fallback, no adoption;
 * EI7  source SHA and candidate bytes are unchanged by assessment and suggestion; results carry no candidate bytes;
 * EI8  identity neutrality: no E version marker is ToolchainIdentity / RecipeHash / LogicalOutputIdentity material;
 * EI9  determinism: the whole pipeline twice gives equal results.
 */
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import test from "node:test";
import { fileURLToPath } from "node:url";

import { ProcessingJobRunner } from "@retrostage-prep/processing-jobs";
import type { JsonValue } from "@retrostage-prep/project-domain";
import { computeToolchainIdentity } from "@retrostage-prep/processing-ir";
import {
  GEOMETRY_CANDIDATE_DISPOSITIONS,
  GEOMETRY_CANDIDATE_DISPOSITION_VERSION,
  GEOMETRY_CANDIDATE_SUGGESTION_VERSION,
  GEOMETRY_DISPOSITION_RULES_VERSION,
  GEOMETRY_POLICY_CATALOG_V1,
  GEOMETRY_SELECTION_INTENT_VERSION,
  buildFullCoverageGatePolicy,
  buildMeshLocalPrecisionScaleEvidence,
  findRequiredGateCoverageKinds,
  listGeometryPolicyProvenance,
  resolveGeometryPolicy,
  type CandidateLadderTier,
  type FullCoverageConstraintValues,
  type GeometryAssetRole,
  type GeometryCandidateDisposition,
  type GeometryPolicyResolution,
  type GeometryPrecisionIntent,
  type GeometryRelevanceHint,
  type GeometryTargetResolutionPolicy,
  type GeometryTargetResolutionRecord,
} from "@retrostage-prep/geometry";

import { evaluateGeometryAdmission, resolveGeometryAdmissionBoundsFromCatalog, type GeometryAdmissionDecision } from "./geometry-admission-policy.ts";
import {
  assessGeometryCandidateSlotDisposition,
  deriveQuantizationRequestFromPrecisionTierIntent,
  deriveQuantizationRequestFromResolution,
  type GeometryCandidateSlotAssessment,
  type GeometryCandidateSlotInput,
  type GeometrySlotRun,
} from "./geometry-candidate-disposition-adapter.ts";
import {
  assessGeometryLadderDispositions,
  slotRunFromLadderTierResult,
  suggestFromAssessedGeometryLadder,
  type GeometryLadderDispositionOutcome,
} from "./geometry-candidate-ladder-disposition.ts";
import type { CandidateLadderBasePayload } from "./geometry-candidate-ladder-job.ts";
import { createGeometryPreparationOnlyTrustedWorkerEntrypoints } from "./geometry-preparation-job.ts";
import { buildCatalogChain, runCatalogChainLadder, runCatalogChainPrecisionOnly, type CatalogChain, type CatalogChainSourceKind } from "./geometry-policy-catalog-chain-fixture.ts";
import type { GeometryPreparationWorkerPayload } from "./geometry-preparation-worker-protocol.ts";
import type { GeometryPrecisionOnlyBasePayload } from "./geometry-precision-only-job.ts";
import { resolveGeometryTargetsFromExactPreparation, type GeometryExactPreparationResolutionOutcome } from "./geometry-prepared-target-resolution.ts";
import {
  POLICY_FIXTURE_SPHERE_TRIANGLE_COUNT,
  POLICY_FIXTURE_TIERS,
  buildPolicyFixtureFullCoverageGatePolicy,
  buildPolicyFixtureLadder,
  buildPolicyFixtureManifest,
  buildPolicyFixtureTierRecipe,
  policyFixtureCandidateOutcomeOf,
  runPolicyFixtureLadder,
  runPolicyFixturePrecisionOnlyJob,
  type PolicyFixtureLadder,
  type PolicyFixturePrecisionOnlyRun,
  type PolicyFixturePrecisionOnlySpec,
  type PolicyFixtureTierSpecs,
} from "./geometry-policy-mechanics-ladder-fixture.ts";

// ---------------------------------------------------------------------------
// shared real-run plumbing
// ---------------------------------------------------------------------------

const CATALOG = GEOMETRY_POLICY_CATALOG_V1;
const FIXTURE_BOUNDS = { min: [-2, -2, -2], max: [2, 2, 2] } as const;
const THIN_PART_POLICY = { thinRegionMaxDistancePixels: 2, minimumLostThinPixelsToFlag: 1 };
const IDENTITY_MATRIX = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
const E_VERSION_MARKERS = [
  GEOMETRY_CANDIDATE_DISPOSITION_VERSION,
  GEOMETRY_DISPOSITION_RULES_VERSION,
  GEOMETRY_SELECTION_INTENT_VERSION,
  GEOMETRY_CANDIDATE_SUGGESTION_VERSION,
] as const;

function catalogResolution(role: GeometryAssetRole, relevance: GeometryRelevanceHint, precisionLevel: GeometryPrecisionIntent): GeometryPolicyResolution {
  const outcome = resolveGeometryPolicy(
    { role, relevance, precisionLevel, preparedBounds: FIXTURE_BOUNDS, preparedTriangleCount: POLICY_FIXTURE_SPHERE_TRIANGLE_COUNT, attributePresence: { normal: true, texcoordSet0: true } },
    CATALOG,
  );
  assert.equal(outcome.kind, "RESOLVED", outcome.kind === "INVALID_REQUEST" ? `${outcome.code}: ${outcome.reason}` : "");
  if (outcome.kind !== "RESOLVED") throw new Error("unreachable");
  return outcome.resolution;
}

/** The base payload of either run family, as the exact bounded RSP-6B preparation payload for the governed primitive. */
function preparationPayloadFor(base: CandidateLadderBasePayload | GeometryPrecisionOnlyBasePayload, identity: GeometryPreparationWorkerPayload["identity"]): GeometryPreparationWorkerPayload {
  if (base.format !== "gltf") throw new Error("EI fixture: expected a gltf base payload.");
  return {
    format: "gltf",
    gltfJson: base.gltfJson,
    resourceMap: base.resourceMap,
    primitiveLocator: base.primitiveLocator,
    identity,
    maxTriangleCountForDeepAnalysis: base.maxTriangleCountForDeepAnalysis,
    applyAutoSafeRepairs: base.applyAutoSafeRepairs,
    ...(base.translationEligibility === undefined ? {} : { translationEligibility: base.translationEligibility }),
  };
}

async function resolveRecords(
  base: CandidateLadderBasePayload | GeometryPrecisionOnlyBasePayload,
  identity: GeometryPreparationWorkerPayload["identity"],
  role: GeometryAssetRole,
  relevance: GeometryRelevanceHint,
  policy: GeometryTargetResolutionPolicy,
): Promise<Extract<GeometryExactPreparationResolutionOutcome, { readonly kind: "RESOLVED" }>> {
  const outcome = await resolveGeometryTargetsFromExactPreparation({
    runner: new ProcessingJobRunner(createGeometryPreparationOnlyTrustedWorkerEntrypoints()),
    preparationPayload: preparationPayloadFor(base, identity),
    role,
    relevance,
    policy,
    timeoutMs: 30_000,
  });
  assert.equal(outcome.kind, "RESOLVED", `expected RESOLVED, got ${JSON.stringify(outcome)}`);
  if (outcome.kind !== "RESOLVED") throw new Error("unreachable");
  return outcome;
}

/** A content digest of everything the run consumed from the source: the glTF JSON and every resource byte. */
function sourceDigest(base: CandidateLadderBasePayload | GeometryPrecisionOnlyBasePayload): string {
  if (base.format !== "gltf") throw new Error("EI fixture: expected a gltf base payload.");
  const hash = createHash("sha256");
  hash.update(JSON.stringify(base.gltfJson));
  for (const key of Object.keys(base.resourceMap).sort()) {
    hash.update(key);
    hash.update(base.resourceMap[key] ?? new Uint8Array());
  }
  return hash.digest("hex");
}

/** A deep digest of a whole runtime outcome: every field and every byte of every typed array reachable from it (any mutation of a candidate changes it). */
function deepDigest(value: unknown): string {
  const hash = createHash("sha256");
  const seen = new Set<object>();
  const walk = (node: unknown, path: string): void => {
    if (node === null || node === undefined || typeof node !== "object") {
      hash.update(`${path}=${typeof node}:${String(node)};`);
      return;
    }
    if (ArrayBuffer.isView(node)) {
      hash.update(`${path}=bytes:${String(node.byteLength)};`);
      hash.update(new Uint8Array(node.buffer, node.byteOffset, node.byteLength));
      return;
    }
    if (seen.has(node)) return;
    seen.add(node);
    for (const key of Object.keys(node).sort()) walk((node as Record<string, unknown>)[key], `${path}.${key}`);
  };
  walk(value, "$");
  return hash.digest("hex");
}

/** Every key and every typed-array occurrence below `value` (results must carry neither candidate bytes nor candidate buffers). */
function collectKeysAndBytes(value: unknown): { readonly keys: ReadonlySet<string>; readonly typedArrayCount: number } {
  const keys = new Set<string>();
  let typedArrayCount = 0;
  const seen = new Set<object>();
  const walk = (node: unknown): void => {
    if (node === null || typeof node !== "object") return;
    if (ArrayBuffer.isView(node)) {
      typedArrayCount += 1;
      return;
    }
    if (seen.has(node)) return;
    seen.add(node);
    for (const [key, child] of Object.entries(node)) {
      keys.add(key);
      walk(child);
    }
  };
  walk(value);
  return { keys, typedArrayCount };
}

function admissionDecision(sourceBytes: number, primitiveTriangleCounts: readonly number[]): GeometryAdmissionDecision {
  const bounds = resolveGeometryAdmissionBoundsFromCatalog(CATALOG);
  assert.equal(bounds.kind, "RESOLVED");
  if (bounds.kind !== "RESOLVED") throw new Error("unreachable");
  return evaluateGeometryAdmission({ sourceBytes, primitiveTriangleCounts }, bounds.bounds);
}

const PROCESS_DECISION = admissionDecision(1_000, [POLICY_FIXTURE_SPHERE_TRIANGLE_COUNT]);

function targetOf(record: GeometryTargetResolutionRecord): number {
  assert.equal(record.resolved.kind, "TARGET_TRIANGLE_COUNT", `${record.tier} must resolve to an absolute target`);
  if (record.resolved.kind !== "TARGET_TRIANGLE_COUNT") throw new Error("unreachable");
  return record.resolved.targetTriangleCount;
}

type GatePolicyByTier = Readonly<Partial<Record<CandidateLadderTier, JsonValue>>>;

function ladderSpecs(targets: Readonly<Record<CandidateLadderTier, number>>, resolution: GeometryPolicyResolution, gatePolicyByTier: GatePolicyByTier = {}): PolicyFixtureTierSpecs {
  const { normal, texcoord, position } = resolution.precision;
  // The ladder fixture authors position as the explicit NONE no-op companion only, so a real ladder here is built for contexts whose position policy is NONE.
  assert.equal(position.policy, "NONE", "the ladder fixture authors position as the NONE companion only");
  const spec = (tier: CandidateLadderTier) => ({
    position: true,
    protectUvSeams: true,
    thinPartPolicy: THIN_PART_POLICY,
    gatePolicy: gatePolicyByTier[tier] ?? buildPolicyFixtureFullCoverageGatePolicy({ normal: normal.policy === "QUANTIZE", texcoord: texcoord.policy === "QUANTIZE" }),
    targetTriangleCount: targets[tier],
    ...(normal.policy === "QUANTIZE" ? { normalLevels: normal.levels } : {}),
    ...(texcoord.policy === "QUANTIZE" ? { texcoordStep: texcoord.step } : {}),
  });
  return { Conservative: spec("Conservative"), Balanced: spec("Balanced"), Aggressive: spec("Aggressive") };
}

/** A TEST_ONLY full-coverage gate policy: every required kind configured with generous limits except the named ones (a real, measurable constraint). */
function fullCoverageGatePolicyWith(overrides: FullCoverageConstraintValues): JsonValue {
  const tier = { protectUvSeams: true, referenceViewCount: 1, thinPartPolicyPresent: true, attributeQuantizationRequested: { normal: false, texcoord: false } };
  const constraints: FullCoverageConstraintValues = {};
  for (const kind of findRequiredGateCoverageKinds(tier)) {
    constraints[kind] = overrides[kind] ?? { limit: kind === "SILHOUETTE_XOR_OVER_UNION" || kind === "LOST_SILHOUETTE_RATIO" ? 0.5 : 1_000, onViolation: "REVIEW_REQUIRED" };
  }
  const outcome = buildFullCoverageGatePolicy({ tier, constraints, incompleteEvidenceAction: "REVIEW_REQUIRED" });
  assert.equal(outcome.kind, "BUILT", outcome.kind === "INVALID" ? outcome.reason : "");
  if (outcome.kind !== "BUILT") throw new Error("unreachable");
  return JSON.parse(JSON.stringify(outcome.gatePolicy)) as JsonValue;
}

interface RealLadderRun {
  readonly resolution: GeometryPolicyResolution;
  readonly records: Readonly<Record<CandidateLadderTier, GeometryTargetResolutionRecord>>;
  readonly fixture: PolicyFixtureLadder;
  readonly run: Awaited<ReturnType<typeof runPolicyFixtureLadder>>;
  readonly sourceDigestBefore: string;
}

/**
 * The real pipeline for one catalog context: resolve the policy from the REAL catalog, run the REAL exact preparation to get the DF-1 records, build the ladder
 * whose SimplifyMesh targets ARE those records' absolute targets (bound to the exact prepared basis), and run the REAL ladder.
 */
interface RealLadderOptions {
  readonly precisionLevel?: GeometryPrecisionIntent;
  /** TEST_ONLY full-coverage gate policies replacing the permissive default for the named tiers (to make a real measured violation). */
  readonly gatePolicyByTier?: GatePolicyByTier;
  /** The prepared basis the ladder is (wrongly) bound to instead of the exact one DF-1 resolved against. */
  readonly boundBasisOverride?: { readonly preparedTriangleCount: number };
}

async function runRealLadder(role: GeometryAssetRole, relevance: GeometryRelevanceHint, options: RealLadderOptions = {}): Promise<RealLadderRun> {
  const precisionLevel = options.precisionLevel ?? "PRECISION_NONE";
  const resolution = catalogResolution(role, relevance, precisionLevel);
  const draft = buildPolicyFixtureLadder(ladderSpecs({ Conservative: 150, Balanced: 100, Aggressive: 60 }, resolution, options.gatePolicyByTier), { preservation: true, uv: true });
  const resolved = await resolveRecords(draft.basePayload, draft.geometryAnalysisIdentity, role, relevance, resolution.targetResolutionPolicy);
  const targets = {
    Conservative: targetOf(resolved.recordsByTier.Conservative),
    Balanced: targetOf(resolved.recordsByTier.Balanced),
    Aggressive: targetOf(resolved.recordsByTier.Aggressive),
  };
  const built = buildPolicyFixtureLadder(ladderSpecs(targets, resolution, options.gatePolicyByTier), { preservation: true, uv: true });
  const fixture: PolicyFixtureLadder = { ...built, basePayload: { ...built.basePayload, expectedPreparedBasis: options.boundBasisOverride ?? resolved.expectedPreparedBasis } };
  const sourceDigestBefore = sourceDigest(fixture.basePayload);
  const run = await runPolicyFixtureLadder(fixture);
  return { resolution, records: resolved.recordsByTier, fixture, run, sourceDigestBefore };
}

function ladderSlots(real: RealLadderRun, admission: GeometryAdmissionDecision | undefined = PROCESS_DECISION) {
  return POLICY_FIXTURE_TIERS.map((tier) => {
    const entry = real.run.result.tiers.find((candidate) => candidate.tier === tier);
    assert.ok(entry !== undefined, `no result for ${tier}`);
    const binding = real.fixture.bindings[tier];
    const quantization = deriveQuantizationRequestFromPrecisionTierIntent(binding.kind === "REQUESTED" ? binding.intent : undefined);
    assert.deepEqual(quantization, deriveQuantizationRequestFromResolution(real.resolution), "the request derived from the parsed tier equals the request derived from the catalog resolution");
    const slot: GeometryCandidateSlotInput = {
      record: real.records[tier],
      quantization,
      run: slotRunFromLadderTierResult(entry),
      admission,
      // RSP-6G-E CORR1: this ladder is a TEST_ONLY policy-fixture recipe (TEST_ONLY thin-part / gate / raster numbers), NOT the recipe the D builder authors from
      // `real.resolution`. It therefore has NO proven catalog binding and carries NO `catalogEvidence`: it must never borrow the D status of the real resolution
      // its DF-1 targets and Stage-40 numbers happen to come from. The real D chain (the real recipe, the real worker) is exercised by EI1c / EI1e / EI2b / EI6c.
    };
    return { tier, slot };
  });
}

function mustAssessLadder(real: RealLadderRun, admission?: GeometryAdmissionDecision): Extract<GeometryLadderDispositionOutcome, { readonly kind: "ASSESSED" }> {
  const outcome = assessGeometryLadderDispositions({ precisionLevel: real.resolution.precisionLevel, slots: ladderSlots(real, admission) });
  assert.equal(outcome.kind, "ASSESSED", JSON.stringify(outcome));
  if (outcome.kind !== "ASSESSED") throw new Error("unreachable");
  return outcome;
}

function dispositionsOf(assessed: Extract<GeometryLadderDispositionOutcome, { readonly kind: "ASSESSED" }>): Readonly<Record<string, GeometryCandidateDisposition>> {
  return Object.fromEntries(assessed.slots.map((entry) => [entry.tier, entry.assessment.evaluation.disposition]));
}

/** TEST_ONLY retention: Conservative retains everything (-> DF-1 NO_REDUCTION_NEEDED); the other tiers reduce. */
const NO_REDUCTION_CONSERVATIVE_POLICY: GeometryTargetResolutionPolicy = {
  policyInputIdentity: "TEST_ONLY:rsp6ge-integration-no-reduction-conservative",
  retentionByTier: {
    Conservative: { closeView: 1, midView: 1, distant: 1 },
    Balanced: { closeView: 0.4, midView: 0.35, distant: 0.3 },
    Aggressive: { closeView: 0.25, midView: 0.2, distant: 0.15 },
  },
};

interface RealPrecisionOnlyRun {
  readonly resolution: GeometryPolicyResolution;
  readonly record: GeometryTargetResolutionRecord;
  readonly spec: PolicyFixturePrecisionOnlySpec;
  readonly run: PolicyFixturePrecisionOnlyRun;
  readonly sourceDigestBefore: string;
}

/** The precision-only tier whose Stage-40 numbers ARE the real catalog resolution's numbers, bound to the exact prepared basis DF-1 resolved `NO_REDUCTION_NEEDED` against. */
async function runRealPrecisionOnly(role: GeometryAssetRole, relevance: GeometryRelevanceHint, precisionLevel: GeometryPrecisionIntent): Promise<RealPrecisionOnlyRun> {
  const resolution = catalogResolution(role, relevance, precisionLevel);
  const { position, normal, texcoord } = resolution.precision;
  const spec: PolicyFixturePrecisionOnlySpec = {
    ...(position.policy === "QUANTIZE" ? { positionStep: position.step } : {}),
    ...(normal.policy === "QUANTIZE" ? { normalLevels: normal.levels } : {}),
    ...(texcoord.policy === "QUANTIZE" ? { texcoordStep: texcoord.step } : {}),
  };
  const probe = await runPolicyFixturePrecisionOnlyJob(spec, { uv: true });
  const resolved = await resolveRecords(probe.basePayload, probe.parsed.geometryAnalysisIdentity, role, relevance, NO_REDUCTION_CONSERVATIVE_POLICY);
  const record = resolved.recordsByTier.Conservative;
  assert.equal(record.resolved.kind, "NO_REDUCTION_NEEDED");
  const run = await runPolicyFixturePrecisionOnlyJob(spec, { uv: true, expectedPreparedBasis: resolved.expectedPreparedBasis });
  return { resolution, record, spec, run, sourceDigestBefore: sourceDigest(run.basePayload) };
}

function precisionOnlySlot(real: RealPrecisionOnlyRun, overrides: Partial<GeometryCandidateSlotInput> = {}): GeometryCandidateSlotInput {
  const quantization = deriveQuantizationRequestFromPrecisionTierIntent(real.run.tierIntent.precisionTierIntent);
  assert.deepEqual(quantization, deriveQuantizationRequestFromResolution(real.resolution), "the request derived from the parsed tier equals the request derived from the catalog resolution");
  const scaleRiskEvidence = quantization.position
    ? buildMeshLocalPrecisionScaleEvidence({ position: real.resolution.precision.position, occurrences: [{ occurrenceId: "occ:0", localMatrix: IDENTITY_MATRIX, worldMatrix: IDENTITY_MATRIX }] })
    : undefined;
  return {
    record: real.record,
    quantization,
    run: { kind: "PRECISION_ONLY_JOB", outcome: real.run.outcome },
    admission: PROCESS_DECISION,
    ...(scaleRiskEvidence === undefined ? {} : { scaleRiskEvidence }),
    // A TEST_ONLY precision-only recipe has no proven catalog binding (RSP-6G-E CORR1): no `catalogEvidence`.
    ...overrides,
  };
}

function mustAssess(input: GeometryCandidateSlotInput): Extract<GeometryCandidateSlotAssessment, { readonly kind: "ASSESSED" }> {
  const outcome = assessGeometryCandidateSlotDisposition(input);
  assert.equal(outcome.kind, "ASSESSED", JSON.stringify(outcome));
  if (outcome.kind !== "ASSESSED") throw new Error("unreachable");
  return outcome;
}

function memoized<T>(make: () => Promise<T>): () => Promise<T> {
  let cached: Promise<T> | undefined;
  return () => (cached ??= make());
}

// ---------------------------------------------------------------------------
// the REAL D chain (RSP-6G-E CORR1): D resolution -> DF-1 target -> the ACTUAL D-built recipe -> strict parsed intent -> real worker -> final identity
// ---------------------------------------------------------------------------

/** One real D chain (resolution, DF-1 records, D-built recipes, minted bindings), memoized per context. */
function realChain(role: GeometryAssetRole, relevance: GeometryRelevanceHint, precisionLevel: GeometryPrecisionIntent, source: CatalogChainSourceKind): () => Promise<CatalogChain> {
  return memoized(() => buildCatalogChain({ role, relevance, precisionLevel }, source));
}

const chainRuns = new WeakMap<CatalogChain, Promise<Awaited<ReturnType<typeof runCatalogChainLadder>>>>();

function chainLadderRun(chain: CatalogChain): Promise<Awaited<ReturnType<typeof runCatalogChainLadder>>> {
  let run = chainRuns.get(chain);
  if (run === undefined) {
    run = runCatalogChainLadder(chain);
    chainRuns.set(chain, run);
  }
  return run;
}

/** A slot over the REAL chain: the tier's own DF-1 record, quantization and MINTED binding around the given real run. */
function chainSlot(chain: CatalogChain, tier: CandidateLadderTier, run: GeometrySlotRun): GeometryCandidateSlotInput {
  const entry = chain.tiers[tier];
  return {
    record: entry.record,
    quantization: entry.binding.quantization,
    run,
    admission: admissionDecision(1_000, [chain.preparedTriangleCount]),
    ...(entry.binding.quantization.position
      ? { scaleRiskEvidence: buildMeshLocalPrecisionScaleEvidence({ position: chain.resolution.precision.position, occurrences: [{ occurrenceId: "occ:0", localMatrix: IDENTITY_MATRIX, worldMatrix: IDENTITY_MATRIX }] }) }
      : {}),
    catalogEvidence: { catalog: chain.catalog, binding: entry.binding },
  };
}

function chainLadderSlots(chain: CatalogChain, run: Awaited<ReturnType<typeof runCatalogChainLadder>>) {
  return POLICY_FIXTURE_TIERS.map((tier) => {
    const entry = run.result.tiers.find((candidate) => candidate.tier === tier);
    assert.ok(entry !== undefined, `no result for ${tier}`);
    return { tier, slot: chainSlot(chain, tier, slotRunFromLadderTierResult(entry)) };
  });
}

function mustAssessChainLadder(chain: CatalogChain, run: Awaited<ReturnType<typeof runCatalogChainLadder>>): Extract<GeometryLadderDispositionOutcome, { readonly kind: "ASSESSED" }> {
  const outcome = assessGeometryLadderDispositions({ precisionLevel: chain.resolution.precisionLevel, slots: chainLadderSlots(chain, run) });
  assert.equal(outcome.kind, "ASSESSED", JSON.stringify(outcome));
  if (outcome.kind !== "ASSESSED") throw new Error("unreachable");
  return outcome;
}

async function assessChainPrecisionOnly(chain: CatalogChain): Promise<Extract<GeometryCandidateSlotAssessment, { readonly kind: "ASSESSED" }>> {
  assert.equal(chain.tiers.Conservative.built.kind, "PRECISION_ONLY_TIER", "the two-triangle source resolves Conservative to a precision-only tier");
  const real = await runCatalogChainPrecisionOnly(chain, "Conservative");
  return mustAssess(chainSlot(chain, "Conservative", { kind: "PRECISION_ONLY_JOB", outcome: real.outcome }));
}

type CandidateJobOutcomeEvidence = ReturnType<typeof policyFixtureCandidateOutcomeOf>;

/** The FINAL candidate's triangle count straight from the real worker outcome (the Stage-40 candidate when Stage 40 ran, otherwise the topology candidate). */
function finalTriangleCountOf(outcome: CandidateJobOutcomeEvidence): number {
  const precision = outcome.geometryPrecisionOutcome;
  if (precision?.kind === "GENERATED") return precision.candidate.indices.length / 3;
  if (outcome.candidateOutcome.kind === "GENERATED") return outcome.candidateOutcome.candidate.indices.length / 3;
  throw new Error("the real outcome carries no candidate");
}

function gateStatusOf(outcome: CandidateJobOutcomeEvidence): string | undefined {
  const evaluation = outcome.preservationEvaluation;
  return evaluation?.kind === "EVALUATED" ? evaluation.evaluation.overallStatus : undefined;
}

const sameGate = (gate: JsonValue): GatePolicyByTier => ({ Conservative: gate, Balanced: gate, Aggressive: gate });

const benignLadder = memoized(() => runRealLadder("STATIC_PROP", "DISTANT"));
const quantizedLadder = memoized(() => runRealLadder("STATIC_PROP", "DISTANT", { precisionLevel: "PRECISION_MEDIUM" }));
const staticPrecisionOnly = memoized(() => runRealPrecisionOnly("STATIC_PROP", "DISTANT", "PRECISION_MEDIUM"));
const environmentPrecisionOnly = memoized(() => runRealPrecisionOnly("ENVIRONMENT_MODULE", "DISTANT", "PRECISION_MEDIUM"));
/** The REAL D chains (RSP-6G-E CORR1): the D-built recipe, minted binding and real worker run. */
const chainStaticDistantNoneSphere = realChain("STATIC_PROP", "DISTANT", "PRECISION_NONE", "SPHERE");
const chainStaticDistantMediumQuad = realChain("STATIC_PROP", "DISTANT", "PRECISION_MEDIUM", "BENT_QUAD");

// ---------------------------------------------------------------------------
// EI0: the D catalog the integration runs against is the accepted one
// ---------------------------------------------------------------------------

void test("EI0: the shipped D catalog is the accepted one -- 531 parameters with the accepted status counts (E reads it, never recalibrates it)", () => {
  const records = listGeometryPolicyProvenance(CATALOG);
  assert.equal(CATALOG.catalogVersion, "rsp6g.geometryPolicyCatalog.v1");
  assert.equal(records.length, 531);
  const counts: Record<string, number> = {};
  for (const record of records) counts[record.status] = (counts[record.status] ?? 0) + 1;
  assert.deepEqual(counts, { CALIBRATED: 453, INSUFFICIENT_EVIDENCE: 29, NONE_WITH_EVIDENCE: 24, UNCHANGED_FROM_EXISTING_WITH_EVIDENCE: 25 });
});

// ---------------------------------------------------------------------------
// EI1: a real simplification ladder through the real catalog resolution
// ---------------------------------------------------------------------------

void test("EI1: a real simplification ladder (STATIC_PROP / DISTANT, catalog policy, full-coverage gate) -- every slot has its OWN standing, derived from the real outcome, with no adoption", async () => {
  const real = await benignLadder();
  assert.equal(real.run.result.terminatedEarly, false);
  assert.equal(real.run.dispatched.length, 3);
  const assessed = mustAssessLadder(real);
  assert.deepEqual(assessed.slots.map((entry) => entry.tier), [...POLICY_FIXTURE_TIERS]);
  assert.equal(assessed.precisionLevel, "PRECISION_NONE");

  for (const entry of assessed.slots) {
    const outcome = policyFixtureCandidateOutcomeOf(real.run.result, entry.tier);
    const { evaluation, candidateTriangleCount } = entry.assessment;
    // The real facts the standing is derived from.
    assert.equal(outcome.candidateOutcome.kind, "GENERATED");
    assert.equal(gateStatusOf(outcome), "READY");
    const record = real.records[entry.tier];
    assert.equal(record.basis.preparedTriangleCount, POLICY_FIXTURE_SPHERE_TRIANGLE_COUNT);
    assert.equal(record.policyInputIdentity, real.resolution.targetResolutionPolicy.policyInputIdentity, "the DF-1 record was resolved with the real catalog's own retention policy");
    // The standing.
    assert.equal(evaluation.disposition, "RECOMMENDABLE", entry.tier);
    assert.deepEqual(evaluation.reasonCodes, []);
    assert.equal(evaluation.requiredCoverageKinds.length, 7, "no attribute quantization requested: the seven base coverage kinds");
    assert.deepEqual(evaluation.missingCoverageKinds, []);
    assert.deepEqual(evaluation.unmeasuredCoverageKinds, []);
    assert.equal(evaluation.sourceEvidence.some((item) => item.code === "INSUFFICIENT_EVIDENCE"), false);
    assert.equal(evaluation.sourceEvidence.some((item) => item.source === "CATALOG_NUMBER"), false, "a TEST_ONLY recipe has no proven catalog binding: no D status of any kind is attached to it");
    assert.equal(candidateTriangleCount, finalTriangleCountOf(outcome), "the final count comes from the real candidate");
    assert.ok(candidateTriangleCount !== null && candidateTriangleCount > 0 && candidateTriangleCount <= POLICY_FIXTURE_SPHERE_TRIANGLE_COUNT);
    assert.equal(evaluation.dispositionRulesVersion, GEOMETRY_DISPOSITION_RULES_VERSION);
    assert.equal(evaluation.candidateDispositionVersion, GEOMETRY_CANDIDATE_DISPOSITION_VERSION);
  }
});

void test("EI1b: a real ladder that also quantizes NORMAL and TEXCOORD (Stage 40 through the real worker, real catalog numbers) requires all nine coverage kinds and is RECOMMENDABLE when all nine are measured", async () => {
  const real = await quantizedLadder();
  const assessed = mustAssessLadder(real);
  assert.equal(assessed.precisionLevel, "PRECISION_MEDIUM");
  for (const entry of assessed.slots) {
    const outcome = policyFixtureCandidateOutcomeOf(real.run.result, entry.tier);
    assert.equal(outcome.geometryPrecisionOutcome?.kind, "GENERATED");
    assert.equal(outcome.geometryAttributeOutcome?.kind, "GENERATED");
    assert.equal(entry.assessment.evaluation.requiredCoverageKinds.length, 9);
    assert.deepEqual(entry.assessment.evaluation.unmeasuredCoverageKinds, []);
    assert.equal(entry.assessment.evaluation.disposition, "RECOMMENDABLE", entry.tier);
    assert.equal(entry.assessment.candidateTriangleCount, finalTriangleCountOf(outcome), "the final count is the Stage-40 candidate's");
  }
});

void test("EI1c: over the REAL D chain, calibration insufficiency is EVIDENCE_INSUFFICIENT and never damage -- a READY real gate carries the catalog insufficiency as its ONLY reason; a real REVIEW_REQUIRED gate keeps its own (measured) reason beside it, and the status is read only through the proven binding", async () => {
  // A benign real tier (the real D recipe over the bent quad, real worker, real READY gate) in contexts whose D numbers are INSUFFICIENT_EVIDENCE.
  for (const [role, relevance, subject] of [
    ["STATIC_PROP", "CLOSE_VIEW", "rsp6g.geometry.rasterEdge.CLOSE_VIEW"],
    ["STATIC_PROP", "MID_VIEW", "rsp6g.geometry.rasterEdge.MID_VIEW"],
    ["UNSPECIFIED", "UNSPECIFIED", "rsp6g.geometry.gateLimit.MISSING_MATERIAL_BOUNDARY_EDGES.UNSPECIFIED.Conservative.UNSPECIFIED"],
  ] as const) {
    const chain = await realChain(role, relevance, "PRECISION_MEDIUM", "BENT_QUAD")();
    const assessed = await assessChainPrecisionOnly(chain);
    const { evaluation } = assessed;
    assert.equal(evaluation.disposition, "EVIDENCE_INSUFFICIENT", `${role}/${relevance}`);
    assert.deepEqual(evaluation.reasonCodes, ["CATALOG_EVIDENCE_INSUFFICIENT"], `${role}/${relevance}: missing calibration evidence is the ONLY reason; nothing was measured to be damaged`);
    assert.ok(evaluation.sourceEvidence.some((item) => item.source === "CATALOG_NUMBER" && item.code === "INSUFFICIENT_EVIDENCE" && (item.subject ?? "").includes(subject)), `${role}/${relevance}`);
    assert.notEqual(assessed.candidateTriangleCount, null, "the candidate exists; only the evidence behind its numbers is insufficient");
  }
  // A real ladder (real recipes, real worker) in a context whose D numbers are insufficient: the real measured gate is REVIEW_REQUIRED, and BOTH are reported -- the
  // insufficiency does not hide the measurement and the measurement does not hide the insufficiency.
  for (const [role, relevance] of [
    ["ENVIRONMENT_MODULE", "DISTANT"],
    ["UNSPECIFIED", "UNSPECIFIED"],
    ["STATIC_PROP", "CLOSE_VIEW"],
  ] as const) {
    const chain = await realChain(role, relevance, "PRECISION_NONE", "SPHERE")();
    const assessed = mustAssessChainLadder(chain, await chainLadderRun(chain));
    for (const entry of assessed.slots) {
      const { evaluation } = entry.assessment;
      assert.equal(evaluation.disposition, "EVIDENCE_INSUFFICIENT", `${role}/${relevance}/${entry.tier}`);
      assert.deepEqual(evaluation.reasonCodes, ["CATALOG_EVIDENCE_INSUFFICIENT", "PRESERVATION_REVIEW_REQUIRED"], `${role}/${relevance}/${entry.tier}`);
      assert.ok(evaluation.sourceEvidence.some((item) => item.source === "CATALOG_NUMBER" && item.code === "INSUFFICIENT_EVIDENCE"), `${role}/${relevance}/${entry.tier}`);
    }
  }
});

void test("EI1e: THE REAL D CHAIN -- a calibrated context carries no insufficiency; the benign real tier (the bent-quad precision-only recipe) is RECOMMENDABLE with its final identity equal to the bound recipe's, and the real sphere ladder is NEEDS_HUMAN_REVIEW under the real D gate -- a real measured outcome, never replaced by an easy pass", async () => {
  const quad = await chainStaticDistantMediumQuad();
  const benign = await assessChainPrecisionOnly(quad);
  assert.equal(benign.evaluation.disposition, "RECOMMENDABLE");
  assert.deepEqual(benign.evaluation.reasonCodes, []);
  assert.equal(benign.evaluation.sourceEvidence.some((item) => item.source === "CATALOG_NUMBER" && item.code === "INSUFFICIENT_EVIDENCE"), false, "STATIC_PROP / DISTANT has no active INSUFFICIENT number");
  assert.equal(benign.evaluation.requiredCoverageKinds.length, 9, "NORMAL and TEXCOORD quantization requested: all nine coverage kinds");
  assert.deepEqual(benign.evaluation.unmeasuredCoverageKinds, []);
  assert.equal(benign.candidateTriangleCount, quad.preparedTriangleCount, "a precision-only tier is the unreduced topology");
  assert.equal(benign.candidateLogicalOutputIdentity, quad.tiers.Conservative.binding.expectedFinalLogicalOutputIdentity, "the real candidate's own identity IS the identity the bound real recipe implies");

  const sphere = await chainStaticDistantNoneSphere();
  const assessed = mustAssessChainLadder(sphere, await chainLadderRun(sphere));
  for (const entry of assessed.slots) {
    assert.equal(entry.assessment.evaluation.disposition, "NEEDS_HUMAN_REVIEW", entry.tier);
    assert.deepEqual(entry.assessment.evaluation.reasonCodes, ["PRESERVATION_REVIEW_REQUIRED"], entry.tier);
    assert.equal(entry.assessment.candidateLogicalOutputIdentity, sphere.tiers[entry.tier].binding.expectedFinalLogicalOutputIdentity, `${entry.tier}: identity proven before any D status`);
    assert.equal(entry.assessment.evaluation.sourceEvidence.some((item) => item.source === "CATALOG_NUMBER" && item.code === "INSUFFICIENT_EVIDENCE"), false, entry.tier);
  }
});

void test("EI1d: real MEASURED damage -- BLOCKED / UNSAFE gate violations are PRESERVATION_REJECTED, a review-class violation is NEEDS_HUMAN_REVIEW, a warn-level violation stays RECOMMENDABLE with the warning kept (M-E1..M-E3 sensitive)", async () => {
  const cases = [
    { name: "BLOCKED", gate: fullCoverageGatePolicyWith({ SILHOUETTE_XOR_OVER_UNION: { limit: 0, onViolation: "BLOCKED" } }), status: "BLOCKED", disposition: "PRESERVATION_REJECTED", reasons: ["PRESERVATION_CONSTRAINT_VIOLATED"], warnings: [] },
    { name: "UNSAFE", gate: fullCoverageGatePolicyWith({ SILHOUETTE_XOR_OVER_UNION: { limit: 0, onViolation: "UNSAFE_TO_AUTO_TRANSLATE" } }), status: "UNSAFE_TO_AUTO_TRANSLATE", disposition: "PRESERVATION_REJECTED", reasons: ["PRESERVATION_CONSTRAINT_VIOLATED"], warnings: [] },
    { name: "REVIEW", gate: fullCoverageGatePolicyWith({ LOST_SILHOUETTE_RATIO: { limit: 0, onViolation: "REVIEW_REQUIRED" } }), status: "REVIEW_REQUIRED", disposition: "NEEDS_HUMAN_REVIEW", reasons: ["PRESERVATION_REVIEW_REQUIRED"], warnings: [] },
    { name: "WARN", gate: fullCoverageGatePolicyWith({ SILHOUETTE_XOR_OVER_UNION: { limit: 0, onViolation: "WARN" } }), status: "READY_WITH_WARNINGS", disposition: "RECOMMENDABLE", reasons: ["GATE_WARNINGS_PRESENT"], warnings: ["SILHOUETTE_XOR_OVER_UNION_EXCEEDED"] },
  ] as const;
  for (const { name, gate, status, disposition, reasons, warnings } of cases) {
    const real = await runRealLadder("STATIC_PROP", "DISTANT", { gatePolicyByTier: sameGate(gate) });
    const assessed = mustAssessLadder(real);
    for (const entry of assessed.slots) {
      const outcome = policyFixtureCandidateOutcomeOf(real.run.result, entry.tier);
      assert.equal(gateStatusOf(outcome), status, `${name}/${entry.tier}: the real measured gate status`);
      assert.equal(entry.assessment.evaluation.disposition, disposition, `${name}/${entry.tier}`);
      assert.deepEqual(entry.assessment.evaluation.reasonCodes, reasons, `${name}/${entry.tier}`);
      assert.deepEqual(entry.assessment.evaluation.warningCodes, warnings, `${name}/${entry.tier}`);
    }
  }
});

// ---------------------------------------------------------------------------
// EI2: a real precision-only tier (DF-1 NO_REDUCTION_NEEDED + a real Stage 40)
// ---------------------------------------------------------------------------

void test("EI2: a real precision-only tier is a real CANDIDATE -- RECOMMENDABLE over the unreduced topology (count == prepared count), never labeled NO_REDUCTION_NEEDED (M-E8)", async () => {
  const real = await staticPrecisionOnly();
  assert.equal(real.record.resolved.kind, "NO_REDUCTION_NEEDED");
  const { outcome } = real.run;
  assert.equal(outcome.state, "PRECISION_ONLY_OUTCOME");
  if (outcome.state !== "PRECISION_ONLY_OUTCOME") throw new Error("unreachable");
  assert.equal(outcome.topologyStage.kind, "NO_TOPOLOGY_REDUCTION");
  const assessed = mustAssess(precisionOnlySlot(real));
  assert.equal(assessed.evaluation.disposition, "RECOMMENDABLE");
  assert.notEqual(assessed.evaluation.disposition, "NO_REDUCTION_NEEDED", "a generated precision-only candidate is a candidate, not the absence of one");
  assert.deepEqual(assessed.evaluation.reasonCodes, []);
  assert.equal(assessed.candidateTriangleCount, POLICY_FIXTURE_SPHERE_TRIANGLE_COUNT, "output triangle count == exact prepared count");
  assert.equal(assessed.evaluation.requiredCoverageKinds.length, 9);
  assert.equal(sourceDigest(real.run.basePayload), real.sourceDigestBefore, "the source consumed by the run is unchanged");
});

void test("EI2b: a real precision-only tier over the REAL D chain in a calibration-insufficient context (STATIC_PROP / CLOSE_VIEW: the raster-edge limit is INSUFFICIENT_EVIDENCE) is EVIDENCE_INSUFFICIENT -- the D status is read through the proven binding only after the candidate's identity equals the bound recipe's", async () => {
  const chain = await realChain("STATIC_PROP", "CLOSE_VIEW", "PRECISION_MEDIUM", "BENT_QUAD")();
  const assessed = await assessChainPrecisionOnly(chain);
  assert.equal(assessed.evaluation.disposition, "EVIDENCE_INSUFFICIENT");
  assert.deepEqual(assessed.evaluation.reasonCodes, ["CATALOG_EVIDENCE_INSUFFICIENT"]);
  assert.ok(assessed.evaluation.sourceEvidence.some((item) => item.source === "CATALOG_NUMBER" && item.code === "INSUFFICIENT_EVIDENCE" && (item.subject ?? "").endsWith("rasterEdge.CLOSE_VIEW")));
  assert.equal(assessed.candidateLogicalOutputIdentity, chain.tiers.Conservative.binding.expectedFinalLogicalOutputIdentity);
});

void test("EI2c (M-E4): with a REAL position-quantized candidate and no catalog insufficiency in play, the mesh-local scale-risk evidence decides -- unit scale RECOMMENDABLE; non-unit scale or missing evidence NEEDS_HUMAN_REVIEW", async () => {
  const real = await environmentPrecisionOnly();
  const withoutCatalog = (extra: Partial<GeometryCandidateSlotInput>) => mustAssess(precisionOnlySlot(real, extra));
  const position = real.resolution.precision.position;
  const evidenceFor = (worldMatrix: readonly number[]) => buildMeshLocalPrecisionScaleEvidence({ position, occurrences: [{ occurrenceId: "occ:0", localMatrix: IDENTITY_MATRIX, worldMatrix }] });

  const unit = withoutCatalog({});
  assert.equal(unit.evaluation.disposition, "RECOMMENDABLE");
  const enlarged = withoutCatalog({ scaleRiskEvidence: evidenceFor([8, 0, 0, 0, 0, 8, 0, 0, 0, 0, 8, 0, 0, 0, 0, 1]) });
  assert.equal(enlarged.evaluation.disposition, "NEEDS_HUMAN_REVIEW");
  assert.deepEqual(enlarged.evaluation.reasonCodes, ["MESH_LOCAL_PRECISION_SCALE_REVIEW_REQUIRED"]);
  const notSupplied = withoutCatalog({ scaleRiskEvidence: undefined });
  assert.equal(notSupplied.evaluation.disposition, "NEEDS_HUMAN_REVIEW", "position quantization with no scale evidence is never silently fine");
  assert.deepEqual(notSupplied.evaluation.reasonCodes, ["MESH_LOCAL_PRECISION_SCALE_REVIEW_REQUIRED"]);
});

// ---------------------------------------------------------------------------
// EI3: DF-1 NO_REDUCTION_NEEDED with no transform requested -- the ONLY source of NO_REDUCTION_NEEDED
// ---------------------------------------------------------------------------

void test("EI3: DF-1 resolves NO_REDUCTION_NEEDED and no transform is requested -> nothing is dispatched and the slot is NO_REDUCTION_NEEDED; it is never a candidate, and it is suggestible only as the explicit keep-the-prepared-geometry option", async () => {
  const resolution = catalogResolution("STATIC_PROP", "DISTANT", "PRECISION_NONE");
  assert.equal(deriveQuantizationRequestFromResolution(resolution).position, false);
  const draft = buildPolicyFixtureLadder(ladderSpecs({ Conservative: 150, Balanced: 100, Aggressive: 60 }, resolution), { preservation: true, uv: true });
  const resolved = await resolveRecords(draft.basePayload, draft.geometryAnalysisIdentity, "STATIC_PROP", "DISTANT", NO_REDUCTION_CONSERVATIVE_POLICY);
  const conservative = resolved.recordsByTier.Conservative;
  assert.deepEqual(conservative.resolved, { kind: "NO_REDUCTION_NEEDED", reason: "RESOLVED_TARGET_AT_OR_ABOVE_PREPARED" });

  const slotFor = (record: GeometryTargetResolutionRecord): GeometryCandidateSlotInput => ({
    record,
    quantization: deriveQuantizationRequestFromResolution(resolution),
    run: { kind: "NOT_DISPATCHED" },
    admission: PROCESS_DECISION,
  });
  const noTransform = mustAssess(slotFor(conservative));
  assert.equal(noTransform.evaluation.disposition, "NO_REDUCTION_NEEDED");
  assert.equal(noTransform.candidateTriangleCount, null);
  assert.deepEqual(noTransform.evaluation.sourceEvidence.filter((item) => item.source === "RESOLUTION").map((item) => item.code), ["RESOLVED_TARGET_AT_OR_ABOVE_PREPARED"]);

  // A resolved TARGET that was simply never dispatched is NOT_EVALUATED -- not "no reduction needed".
  const undispatched = mustAssess(slotFor(resolved.recordsByTier.Balanced));
  assert.equal(undispatched.evaluation.disposition, "NOT_EVALUATED");

  const outcome = assessGeometryLadderDispositions({
    precisionLevel: resolution.precisionLevel,
    slots: [
      { tier: "Conservative", slot: slotFor(conservative) },
      { tier: "Balanced", slot: slotFor(resolved.recordsByTier.Balanced) },
      { tier: "Aggressive", slot: slotFor(resolved.recordsByTier.Aggressive) },
    ],
  });
  assert.equal(outcome.kind, "ASSESSED");
  if (outcome.kind !== "ASSESSED") throw new Error("unreachable");
  assert.deepEqual(outcome.suggestionSlots.map((entry) => [entry.tier, entry.disposition, entry.candidateTriangleCount, entry.candidateLogicalOutputIdentity]), [
    ["Conservative", "NO_REDUCTION_NEEDED", null, null],
    ["Balanced", "NOT_EVALUATED", null, null],
    ["Aggressive", "NOT_EVALUATED", null, null],
  ]);
  const keep = suggestFromAssessedGeometryLadder(outcome, { kind: "PREFER_PRESERVATION" });
  assert.equal(keep.kind, "SUGGESTED_NO_REDUCTION", "keeping the prepared geometry is an explicit, suggestible option");
  if (keep.kind !== "SUGGESTED_NO_REDUCTION") throw new Error("unreachable");
  assert.deepEqual([keep.tier, keep.disposition, [...keep.noReductionTiers], [...keep.reasonCodes]], ["Conservative", "NO_REDUCTION_NEEDED", ["Conservative"], ["PRESERVATION_INTENT_SELECTED", "NO_REDUCTION_OPTION_SELECTED"]]);
  assert.equal("candidateLogicalOutputIdentity" in keep, false, "there is no candidate to reference: none is invented");

  const exactKeep = suggestFromAssessedGeometryLadder(outcome, { kind: "EXACT_TIER", requestedTier: "Conservative" });
  assert.equal(exactKeep.kind, "SUGGESTED_NO_REDUCTION");
  const exactOther = suggestFromAssessedGeometryLadder(outcome, { kind: "EXACT_TIER", requestedTier: "Balanced" });
  assert.equal(exactOther.kind, "NO_SUGGESTION", "an explicit tier that was not evaluated is never replaced by the no-reduction tier");
  if (exactOther.kind === "NO_SUGGESTION") assert.equal(exactOther.requestedTierDisposition, "NOT_EVALUATED");

  const economy = suggestFromAssessedGeometryLadder(outcome, { kind: "PREFER_ECONOMY" });
  assert.equal(economy.kind, "NO_SUGGESTION", "economy compares generated candidates only; a no-reduction slot has no candidate to compare");
  if (economy.kind !== "NO_SUGGESTION") throw new Error("unreachable");
  assert.deepEqual([...economy.reasonCodes], ["NO_RECOMMENDABLE_CANDIDATES"]);
});

// ---------------------------------------------------------------------------
// EI4: a real prepared-basis mismatch
// ---------------------------------------------------------------------------

void test("EI4: a ladder bound to the WRONG prepared basis is refused by the real worker -- terminal NOT_EVALUATED for that tier, NOT_RUN for the rest; nothing is retried, clamped or suggested", async () => {
  const wrongBasis = { preparedTriangleCount: POLICY_FIXTURE_SPHERE_TRIANGLE_COUNT + 2 };
  const real = await runRealLadder("STATIC_PROP", "DISTANT", { boundBasisOverride: wrongBasis });
  assert.equal(real.run.dispatched.length, 1, "no retry, no later tier");
  assert.equal(real.run.result.terminatedEarly, true);
  const first = real.run.result.tiers[0];
  assert.ok(first !== undefined && first.state === "RAN");
  if (first === undefined || first.state !== "RAN") throw new Error("unreachable");
  assert.equal(first.outcome.state, "PREPARED_BASIS_MISMATCH");
  assert.equal(real.run.result.tiers[1]?.state, "NOT_RUN");
  assert.equal(real.run.result.tiers[2]?.state, "NOT_RUN");

  const assessed = mustAssessLadder(real);
  const [conservative, balanced, aggressive] = assessed.slots;
  assert.ok(conservative !== undefined && balanced !== undefined && aggressive !== undefined);
  if (conservative === undefined || balanced === undefined || aggressive === undefined) throw new Error("unreachable");
  assert.equal(conservative.assessment.evaluation.disposition, "NOT_EVALUATED");
  assert.deepEqual(conservative.assessment.evaluation.reasonCodes, ["PREPARED_BASIS_MISMATCH"]);
  assert.equal(conservative.assessment.candidateTriangleCount, null);
  for (const entry of [balanced, aggressive]) {
    assert.equal(entry.assessment.evaluation.disposition, "NOT_EVALUATED", entry.tier);
    assert.deepEqual(entry.assessment.evaluation.reasonCodes, ["EXECUTION_NOT_EVALUATED"]);
    assert.ok(entry.assessment.evaluation.sourceEvidence.some((item) => item.source === "EXECUTION" && item.code === "LADDER_TIER_NOT_RUN"));
  }
  for (const intent of [{ kind: "PREFER_ECONOMY" }, { kind: "PREFER_PRESERVATION" }, { kind: "EXACT_TIER", requestedTier: "Balanced" }] as const) {
    const suggestion = suggestFromAssessedGeometryLadder(assessed, intent);
    assert.equal(suggestion.kind, "NO_SUGGESTION", intent.kind);
  }
});

// ---------------------------------------------------------------------------
// EI5: the real admission vocabulary
// ---------------------------------------------------------------------------

function realAdmissionDecisions() {
  const bounds = resolveGeometryAdmissionBoundsFromCatalog(CATALOG);
  assert.equal(bounds.kind, "RESOLVED");
  if (bounds.kind !== "RESOLVED") throw new Error("unreachable");
  const fullPrimitive = bounds.bounds.fullEvidenceMaxPrimitiveTriangles as number;
  const fullSource = bounds.bounds.fullEvidenceMaxSourceTriangles as number;
  const reduced = admissionDecision(1_000, Array.from({ length: Math.floor(fullSource / fullPrimitive) + 2 }, () => fullPrimitive));
  const defer = admissionDecision(1_000, [100, fullPrimitive * 3]);
  const reject = admissionDecision(1_000, [fullPrimitive * 3]);
  assert.equal(PROCESS_DECISION.outcome, "PROCESS");
  assert.equal(reduced.outcome, "PROCESS_REDUCED_EVIDENCE");
  assert.equal(defer.outcome, "DEFER_TO_SUBSET");
  assert.equal(reject.outcome, "REJECT_WITH_DIAGNOSTIC");
  return { reduced, defer, reject };
}

void test("EI5 (M-E3): with a REAL candidate in hand, PROCESS_REDUCED_EVIDENCE admission is EVIDENCE_INSUFFICIENT -- never RECOMMENDABLE; DEFER / REJECT with a run present is an explicit invalid input; without a run it is NOT_EVALUATED", async () => {
  const real = await benignLadder();
  const { reduced, defer, reject } = realAdmissionDecisions();

  const reducedAssessed = mustAssessLadder(real, reduced);
  for (const entry of reducedAssessed.slots) {
    assert.equal(entry.assessment.evaluation.disposition, "EVIDENCE_INSUFFICIENT", entry.tier);
    assert.deepEqual(entry.assessment.evaluation.reasonCodes, ["REDUCED_EVIDENCE_ADMISSION"]);
    assert.ok(entry.assessment.candidateTriangleCount !== null, "the candidate exists; only the evidence admitted for it is reduced");
  }
  assert.equal(suggestFromAssessedGeometryLadder(reducedAssessed, { kind: "PREFER_ECONOMY" }).kind, "NO_SUGGESTION");

  for (const decision of [defer, reject]) {
    const invalid = assessGeometryLadderDispositions({ precisionLevel: real.resolution.precisionLevel, slots: ladderSlots(real, decision) });
    assert.equal(invalid.kind, "INVALID_LADDER_INPUT");
    if (invalid.kind !== "INVALID_LADDER_INPUT") throw new Error("unreachable");
    assert.equal(invalid.code, "SLOT_NOT_ASSESSED");
    assert.equal(invalid.cause?.kind, "INVALID_SLOT_INPUT");
    if (invalid.cause?.kind === "INVALID_SLOT_INPUT") assert.equal(invalid.cause.code, "ADMISSION_NOT_PROCESSABLE_BUT_RUN_PRESENT");

    const notDispatched = assessGeometryLadderDispositions({
      precisionLevel: real.resolution.precisionLevel,
      slots: ladderSlots(real, decision).map(({ tier, slot }) => ({ tier, slot: { ...slot, run: { kind: "NOT_DISPATCHED" as const } } })),
    });
    assert.equal(notDispatched.kind, "ASSESSED");
    if (notDispatched.kind !== "ASSESSED") throw new Error("unreachable");
    const expectedReason = decision.outcome === "DEFER_TO_SUBSET" ? "FULL_SOURCE_DEFERRED_TO_SUBSET" : "FULL_SOURCE_ADMISSION_REJECTED";
    for (const entry of notDispatched.slots) {
      assert.equal(entry.assessment.evaluation.disposition, "NOT_EVALUATED");
      assert.ok(entry.assessment.evaluation.reasonCodes.includes(expectedReason));
      assert.ok(entry.assessment.evaluation.reasonCodes.includes("EXECUTION_NOT_EVALUATED"));
    }
  }
});

// ---------------------------------------------------------------------------
// EI6: Layer 2 over the real ladder
// ---------------------------------------------------------------------------

const MIXED_STANDING_STRICT_AGGRESSIVE: GatePolicyByTier = { Aggressive: fullCoverageGatePolicyWith({ SILHOUETTE_XOR_OVER_UNION: { limit: 0, onViolation: "BLOCKED" } }) };
const mixedLadder = memoized(() => runRealLadder("STATIC_PROP", "DISTANT", { gatePolicyByTier: MIXED_STANDING_STRICT_AGGRESSIVE }));

/** The candidate identity the REAL pipeline binds to a tier's FINAL output: the Stage-40 tier intent's identity when the tier has a precision binding, else the tier's own. Independent of the adapter. */
function boundFinalIdentityOf(real: RealLadderRun, tier: CandidateLadderTier): string {
  const binding = real.fixture.bindings[tier];
  if (binding.kind === "REQUESTED") return binding.intent.logicalOutputIdentity;
  const intent = real.fixture.ladder.tiers.find((entry) => entry.tier === tier);
  assert.ok(intent !== undefined, `no ladder intent for ${tier}`);
  return intent.logicalOutputIdentity;
}

void test("EI6: Layer 2 over the real ladder -- explicit intents only; EXACT_TIER never falls back; PREFER_PRESERVATION takes the most conservative RECOMMENDABLE tier; PREFER_ECONOMY compares only RECOMMENDABLE counts; the suggestion references the candidate by its bound LogicalOutputIdentity", async () => {
  const real = await benignLadder();
  const assessed = mustAssessLadder(real);
  const counts = Object.fromEntries(assessed.slots.map((entry) => [entry.tier, entry.assessment.candidateTriangleCount])) as Record<CandidateLadderTier, number | null>;

  for (const tier of POLICY_FIXTURE_TIERS) {
    const suggestion = suggestFromAssessedGeometryLadder(assessed, { kind: "EXACT_TIER", requestedTier: tier });
    assert.equal(suggestion.kind, "SUGGESTED_CANDIDATE");
    if (suggestion.kind !== "SUGGESTED_CANDIDATE") throw new Error("unreachable");
    assert.equal(suggestion.tier, tier);
    assert.equal(suggestion.candidateTriangleCount, counts[tier]);
    assert.equal(suggestion.disposition, "RECOMMENDABLE");
    assert.equal(suggestion.candidateLogicalOutputIdentity, boundFinalIdentityOf(real, tier), `${tier}: the suggestion names the identity the pipeline bound to this tier's final candidate`);
    assert.deepEqual([...suggestion.reasonCodes], ["EXACT_TIER_SELECTED"]);
  }
  const preservation = suggestFromAssessedGeometryLadder(assessed, { kind: "PREFER_PRESERVATION" });
  assert.equal(preservation.kind === "SUGGESTED_CANDIDATE" ? preservation.tier : preservation.kind, "Conservative");

  const economy = suggestFromAssessedGeometryLadder(assessed, { kind: "PREFER_ECONOMY" });
  const lowest = Math.min(...POLICY_FIXTURE_TIERS.map((tier) => counts[tier] ?? Number.POSITIVE_INFINITY));
  const atLowest = POLICY_FIXTURE_TIERS.filter((tier) => counts[tier] === lowest);
  if (atLowest.length === 1) {
    assert.equal(economy.kind === "SUGGESTED_CANDIDATE" ? economy.tier : economy.kind, atLowest[0]);
  } else {
    assert.equal(economy.kind, "NO_SUGGESTION");
    if (economy.kind === "NO_SUGGESTION") assert.deepEqual([...economy.reasonCodes], ["NO_UNIQUE_SUGGESTION"]);
  }
  // The echoed intent is exactly the caller's; both version markers are provenance only.
  assert.deepEqual(economy.kind === "INVALID_INPUT" ? undefined : economy.intent, { kind: "PREFER_ECONOMY" });
  // The context the slots share is read from the real DF-1 basis and the real catalog resolution.
  const contexts = assessed.suggestionSlots.map((entry) => entry.context);
  assert.equal(new Set(contexts.map((context) => JSON.stringify(context))).size, 1, "one homogeneous context for the whole ladder");
  assert.deepEqual(
    [contexts[0]?.catalogVersion, contexts[0]?.resolverVersion, contexts[0]?.catalogEvidenceDigest, contexts[0]?.policyInputIdentity],
    [null, null, null, real.resolution.targetResolutionPolicy.policyInputIdentity],
    "a TEST_ONLY recipe carries no catalog identity (it has no proven binding); the DF-1 policy identity is read from the slot's own record",
  );
});

void test("EI6b (M-E5 / M-E6): a RECOMMENDABLE economy choice is never an unsafe lowest-triangle candidate, and an EXACT_TIER request for a non-recommendable tier never falls back to another", async () => {
  const real = await mixedLadder();
  const assessed = mustAssessLadder(real);
  const byTier = Object.fromEntries(assessed.slots.map((entry) => [entry.tier, entry.assessment])) as Record<CandidateLadderTier, Extract<GeometryCandidateSlotAssessment, { readonly kind: "ASSESSED" }>>;
  assert.deepEqual(dispositionsOf(assessed), { Conservative: "RECOMMENDABLE", Balanced: "RECOMMENDABLE", Aggressive: "PRESERVATION_REJECTED" });
  const aggressiveCount = byTier.Aggressive.candidateTriangleCount;
  const balancedCount = byTier.Balanced.candidateTriangleCount;
  assert.ok(aggressiveCount !== null && balancedCount !== null && aggressiveCount < balancedCount, "precondition: the REJECTED tier has the lowest triangle count");

  const economy = suggestFromAssessedGeometryLadder(assessed, { kind: "PREFER_ECONOMY" });
  assert.equal(economy.kind, "SUGGESTED_CANDIDATE");
  if (economy.kind !== "SUGGESTED_CANDIDATE") throw new Error("unreachable");
  assert.equal(economy.tier, "Balanced", "the cheapest RECOMMENDABLE candidate, not the cheapest candidate");
  assert.equal(economy.candidateTriangleCount, balancedCount);
  assert.equal(economy.candidateLogicalOutputIdentity, boundFinalIdentityOf(real, "Balanced"));

  const exact = suggestFromAssessedGeometryLadder(assessed, { kind: "EXACT_TIER", requestedTier: "Aggressive" });
  assert.equal(exact.kind, "NO_SUGGESTION");
  if (exact.kind !== "NO_SUGGESTION" || exact.reasonCodes.join(",") !== "REQUESTED_TIER_NOT_RECOMMENDABLE") throw new Error(`unexpected ${JSON.stringify(exact)}`);
  assert.equal(exact.requestedTierDisposition, "PRESERVATION_REJECTED");
  assert.equal(JSON.stringify(exact).includes(boundFinalIdentityOf(real, "Balanced")), true, "the other tiers are still REPORTED (considered) -- but none is suggested");
  assert.deepEqual(exact.considered.map((entry) => entry.disposition), ["RECOMMENDABLE", "RECOMMENDABLE", "PRESERVATION_REJECTED"]);

  const preservation = suggestFromAssessedGeometryLadder(assessed, { kind: "PREFER_PRESERVATION" });
  assert.equal(preservation.kind === "SUGGESTED_CANDIDATE" ? preservation.tier : preservation.kind, "Conservative");
});

void test("EI6c: Layer 2 over the REAL D chain -- the shared context carries the real catalog identity AND the DF-1 policy identity; a ladder with no RECOMMENDABLE tier suggests nothing under any explicit intent (no fallback, no adoption)", async () => {
  const chain = await chainStaticDistantNoneSphere();
  const assessed = mustAssessChainLadder(chain, await chainLadderRun(chain));
  const contexts = assessed.suggestionSlots.map((entry) => entry.context);
  assert.equal(new Set(contexts.map((context) => JSON.stringify(context))).size, 1, "one homogeneous context for the whole ladder");
  assert.deepEqual(
    [contexts[0]?.catalogVersion, contexts[0]?.resolverVersion, contexts[0]?.catalogEvidenceDigest, contexts[0]?.policyInputIdentity],
    [chain.resolution.catalogVersion, chain.resolution.resolverVersion, chain.resolution.catalogEvidenceDigest, chain.resolution.targetResolutionPolicy.policyInputIdentity],
  );
  for (const intent of [{ kind: "PREFER_ECONOMY" }, { kind: "PREFER_PRESERVATION" }, { kind: "EXACT_TIER", requestedTier: "Balanced" }] as const) {
    const suggestion = suggestFromAssessedGeometryLadder(assessed, intent);
    assert.equal(suggestion.kind, "NO_SUGGESTION", intent.kind);
    if (suggestion.kind !== "NO_SUGGESTION") throw new Error("unreachable");
    assert.deepEqual([...suggestion.reasonCodes], intent.kind === "EXACT_TIER" ? ["REQUESTED_TIER_NOT_RECOMMENDABLE"] : ["NO_RECOMMENDABLE_CANDIDATES"], intent.kind);
    if (intent.kind === "EXACT_TIER") assert.equal(suggestion.requestedTierDisposition, "NEEDS_HUMAN_REVIEW");
  }
});

// ---------------------------------------------------------------------------
// EI7: source and candidate bytes are unchanged; results carry no bytes
// ---------------------------------------------------------------------------

const FORBIDDEN_RESULT_KEYS = ["indices", "positions", "normals", "texcoords", "texcoordSets", "values", "candidate", "preparedOutput", "preparedOutputManifest", "adopted", "adoption"] as const;

void test("EI7: assessment and suggestion leave the source SHA and every candidate byte unchanged, and their results carry no candidate bytes and no adoption", async () => {
  const real = await benignLadder();
  const precisionOnly = await staticPrecisionOnly();
  const before = {
    source: sourceDigest(real.fixture.basePayload),
    ladder: deepDigest(real.run.result),
    precisionOnlySource: sourceDigest(precisionOnly.run.basePayload),
    precisionOnly: deepDigest(precisionOnly.run.outcome),
  };
  assert.equal(before.source, real.sourceDigestBefore, "the real run left the source unchanged");
  assert.equal(before.precisionOnlySource, precisionOnly.sourceDigestBefore);

  const assessed = mustAssessLadder(real);
  const suggestions = [
    suggestFromAssessedGeometryLadder(assessed, { kind: "PREFER_ECONOMY" }),
    suggestFromAssessedGeometryLadder(assessed, { kind: "PREFER_PRESERVATION" }),
    suggestFromAssessedGeometryLadder(assessed, { kind: "EXACT_TIER", requestedTier: "Balanced" }),
  ];
  const precisionAssessed = mustAssess(precisionOnlySlot(precisionOnly));

  assert.equal(sourceDigest(real.fixture.basePayload), before.source, "source bytes unchanged by assessment");
  assert.equal(deepDigest(real.run.result), before.ladder, "candidate bytes and every outcome field unchanged by assessment and suggestion");
  assert.equal(sourceDigest(precisionOnly.run.basePayload), before.precisionOnlySource);
  assert.equal(deepDigest(precisionOnly.run.outcome), before.precisionOnly);

  const { keys, typedArrayCount } = collectKeysAndBytes({ assessed, suggestions, precisionAssessed });
  assert.equal(typedArrayCount, 0, "no typed array (candidate bytes) in any result");
  for (const name of FORBIDDEN_RESULT_KEYS) assert.equal(keys.has(name), false, `no \"${name}\" key in any result`);
  assert.ok(Object.keys(assessed).every((key) => ["kind", "precisionLevel", "slots", "suggestionSlots"].includes(key)), "the assessed ladder has exactly the documented members");
});

// ---------------------------------------------------------------------------
// EI8: identity neutrality
// ---------------------------------------------------------------------------

const IDENTITY_MATERIAL_SOURCE_DIRS = ["../../processing-ir/src/", "../../translation-core/src/", "../../contracts/src/"] as const;
const IDENTITY_BEARING_INTAKE_FILES = [
  "geometry-candidate-ladder-recipe.ts",
  "geometry-precision-recipe.ts",
  "geometry-precision-only-recipe.ts",
  "geometry-calibrated-recipe-builder.ts",
  "geometry-candidate-job.ts",
  "geometry-candidate-ladder-job.ts",
  "geometry-precision-only-job.ts",
  "geometry-candidate-worker.ts",
] as const;
const E_REFERENCE = /rsp6g\.(candidateDisposition|dispositionRules|geometrySelectionIntent|candidateSuggestion)|GEOMETRY_(CANDIDATE_DISPOSITION|DISPOSITION_RULES|SELECTION_INTENT|CANDIDATE_SUGGESTION)_VERSION|candidate-disposition|candidate-suggestion|assessGeometry(Candidate|Ladder)|suggestGeometryCandidate|suggestFromAssessedGeometryLadder/;

void test("EI8: no E version marker is ToolchainIdentity, RecipeHash or LogicalOutputIdentity material -- not in the manifest, the resolved recipes, the tier intents or the dispatched payloads -- and the E pipeline moves none of them", async () => {
  const real = await benignLadder();
  const manifest = buildPolicyFixtureManifest(true);
  const identities = () => ({
    toolchain: JSON.stringify(computeToolchainIdentity(manifest)),
    recipeHashes: POLICY_FIXTURE_TIERS.map((tier) => buildPolicyFixtureTierRecipe(tier, ladderSpecs({ Conservative: 150, Balanced: 100, Aggressive: 60 }, real.resolution)[tier], true).recipeHash),
    logicalOutputIdentities: real.fixture.ladder.tiers.map((tierIntent) => tierIntent.logicalOutputIdentity),
  });
  const before = identities();

  const material = JSON.stringify({
    manifest: {
      prepEngineVersion: manifest.prepEngineVersion,
      processingPlannerImplementationVersion: manifest.processingPlannerImplementationVersion,
      semanticNormalizationVersion: manifest.semanticNormalizationVersion,
      capabilities: [...manifest.capabilities.values()],
    },
    identities: before,
    recipes: [...real.fixture.recipes.values()],
    tierIntents: real.fixture.ladder.tiers,
    dispatched: real.run.dispatched.map((payload) => ({ ...payload, gltfJson: undefined, resourceMap: undefined })),
  });
  for (const marker of E_MARKERS_UNDER_TEST()) assert.equal(material.includes(marker), false, `${marker} must not be identity material`);

  // Running the whole E pipeline changes none of the identities.
  const assessed = mustAssessLadder(real);
  suggestFromAssessedGeometryLadder(assessed, { kind: "PREFER_ECONOMY" });
  suggestFromAssessedGeometryLadder(assessed, { kind: "EXACT_TIER", requestedTier: "Conservative" });
  assert.deepEqual(identities(), before);

  // And no identity-bearing source references the E modules, version markers or functions.
  let scanned = 0;
  const offenders: string[] = [];
  const scan = (path: string): void => {
    scanned += 1;
    if (E_REFERENCE.test(readFileSync(path, "utf8"))) offenders.push(path);
  };
  for (const directory of IDENTITY_MATERIAL_SOURCE_DIRS) {
    const root = fileURLToPath(new URL(directory, import.meta.url));
    if (!existsSync(root)) continue;
    for (const name of readdirSync(root)) if (name.endsWith(".ts") && !name.endsWith(".test.ts")) scan(`${root}${name}`);
  }
  for (const name of IDENTITY_BEARING_INTAKE_FILES) scan(fileURLToPath(new URL(name, import.meta.url)));
  assert.ok(scanned > IDENTITY_BEARING_INTAKE_FILES.length, "the identity-bearing package sources were scanned");
  assert.deepEqual(offenders, [], "no identity-bearing source references E");
});

function E_MARKERS_UNDER_TEST(): readonly string[] {
  return [...E_VERSION_MARKERS, "rsp6g.candidateDisposition", "rsp6g.dispositionRules", "rsp6g.geometrySelectionIntent", "rsp6g.candidateSuggestion"];
}

// ---------------------------------------------------------------------------
// EI9: determinism
// ---------------------------------------------------------------------------

void test("EI9: the whole pipeline twice -- two independent real ladder runs give equal assessments and equal suggestions; assessing the same run twice is equal too", async () => {
  const first = await benignLadder();
  const second = await runRealLadder("STATIC_PROP", "DISTANT");
  const summarize = (real: RealLadderRun) => {
    const assessed = mustAssessLadder(real);
    return JSON.stringify({
      slots: assessed.slots.map((entry) => entry.assessment),
      suggestions: GEOMETRY_CANDIDATE_DISPOSITIONS.length > 0
        ? [suggestFromAssessedGeometryLadder(assessed, { kind: "PREFER_ECONOMY" }), suggestFromAssessedGeometryLadder(assessed, { kind: "PREFER_PRESERVATION" })]
        : [],
    });
  };
  assert.equal(summarize(first), summarize(second));
  assert.equal(summarize(first), summarize(first));
});
