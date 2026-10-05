/**
 * Test category: RSP-6G-E CORR1 -- the narrow candidate <-> calibrated-policy BINDING.
 *
 * THE DEFECT. The pre-CORR1 adapter accepted a catalog resolution BESIDE a candidate (`{ catalog, resolution }`) and checked only role / relevance / the
 * quantization booleans, so a candidate produced by recipe A (for example a TEST_ONLY policy-fixture recipe) could borrow the CALIBRATED /
 * INSUFFICIENT_EVIDENCE / NONE_WITH_EVIDENCE / UNCHANGED_FROM_EXISTING_WITH_EVIDENCE standing of an unrelated, real D resolution B.
 *
 * THE CHAIN. D RESOLUTION -> DF-1 TARGET -> ACTUAL RESOLVED RECIPE -> STRICT PARSED INTENT -> REAL WORKER EXECUTION -> FINAL LOGICAL OUTPUT IDENTITY -> E
 * DISPOSITION. A D status may affect a candidate only after the whole chain is proven. Everything below runs the REAL chain (see
 * `geometry-policy-catalog-chain-fixture.ts`): the shipped catalog, DF-1 over a real RSP-6B preparation, the D recipe builder, the existing recipe parsers and
 * the trusted candidate worker. Nothing is mocked.
 *
 * CB1  trust: only a binder-minted binding counts (structural copies are refused);
 * CB2  positive binds for every tier shape (simplification, simplification + Stage 40, precision-only, no-transform) with the expected final identity read
 *      from the existing parsers;
 * CB3  per-field mismatch: one defect at a time in a REAL recipe, the first mismatching path is named, never EVIDENCE_INSUFFICIENT, never downgraded;
 * CB4  record / presence refusals;
 * CB5  the named regression of the review blocker: a TEST_ONLY recipe candidate borrowing a real D resolution (M-EC3 / M-EC4 sensitive);
 * CB6  ordering: no D status reaches the evaluator before the candidate's identity is proven; a candidate that was never produced has no identity to prove;
 * CB7  `catalogEvidence === undefined` is the legacy behaviour (no catalog facts) and the legacy `{ catalog, resolution }` shape is refused;
 * CB8  purity, identity neutrality, no mutation.
 */
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import test from "node:test";
import { fileURLToPath } from "node:url";

import { createRecipeOperationId } from "@retrostage-prep/contracts";
import { computeToolchainIdentity } from "@retrostage-prep/processing-ir";
import { ProcessingJobRunner } from "@retrostage-prep/processing-jobs";
import { createRecipeOperation, type JsonValue, type RecipeOperation } from "@retrostage-prep/project-domain";
import {
  GEOMETRY_POLICY_CATALOG_V1,
  buildMeshLocalPrecisionScaleEvidence,
  type CandidateLadderTier,
  type GeometryAssetRole,
  type GeometryPolicyCatalog,
  type GeometryPolicyResolution,
  type GeometryPolicyResolutionRequest,
  type GeometryPrecisionIntent,
  type GeometryRelevanceHint,
  type GeometryTargetResolutionRecord,
} from "@retrostage-prep/geometry";

import { evaluateGeometryAdmission, resolveGeometryAdmissionBoundsFromCatalog, type GeometryAdmissionDecision } from "./geometry-admission-policy.ts";
import {
  assessGeometryCandidateSlotDisposition,
  deriveQuantizationRequestFromPrecisionTierIntent,
  deriveQuantizationRequestFromResolution,
  projectGeometryCandidateSlotToDispositionInput,
  type GeometryCandidateSlotAssessment,
  type GeometryCandidateSlotInput,
  type GeometrySlotRun,
} from "./geometry-candidate-disposition-adapter.ts";
import {
  GEOMETRY_CATALOG_BINDING_INVALID_CODES,
  GEOMETRY_CATALOG_CANDIDATE_BINDING_VERSION,
  bindGeometryCandidateToCatalogResolution,
  isTrustedGeometryCatalogCandidateBinding,
  proveGeometryCandidateRecipeAgainstResolution,
  type GeometryCatalogBindingRecipeInput,
  type GeometryCatalogCandidateBinding,
  type GeometryCatalogCandidateBindingOutcome,
} from "./geometry-candidate-catalog-binding.ts";
import { parseCandidateLadderTierIntent } from "./geometry-candidate-ladder-recipe.ts";
import { slotRunFromLadderTierResult } from "./geometry-candidate-ladder-disposition.ts";
import {
  buildCatalogChain,
  resolveCatalogChainRecipe,
  runCatalogChainLadder,
  runCatalogChainPrecisionOnly,
  type CatalogChain,
  type CatalogChainLadderRun,
  type CatalogChainSourceKind,
  type CatalogChainTier,
} from "./geometry-policy-catalog-chain-fixture.ts";
import {
  POLICY_FIXTURE_TIERS,
  buildPolicyFixtureFullCoverageGatePolicy,
  buildPolicyFixtureLadder,
  buildPolicyFixtureManifest,
  runPolicyFixtureLadder,
  type PolicyFixtureTierSpecs,
} from "./geometry-policy-mechanics-ladder-fixture.ts";
import { createGeometryPreparationOnlyTrustedWorkerEntrypoints } from "./geometry-preparation-job.ts";
import { parsePrecisionOnlyTierIntent } from "./geometry-precision-only-recipe.ts";
import { parseGeometryPrecisionRecipeBinding } from "./geometry-precision-recipe.ts";
import { resolveGeometryTargetsFromExactPreparation } from "./geometry-prepared-target-resolution.ts";

// ---------------------------------------------------------------------------
// shared plumbing
// ---------------------------------------------------------------------------

const CATALOG = GEOMETRY_POLICY_CATALOG_V1;
const IDENTITY_MATRIX = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
const BINDING_PATH_PREFIX = "catalogEvidence.binding";

function memoized<T>(make: () => Promise<T>): () => Promise<T> {
  let cached: Promise<T> | undefined;
  return () => (cached ??= make());
}

function chainOf(role: GeometryAssetRole, relevance: GeometryRelevanceHint, precisionLevel: GeometryPrecisionIntent, source: CatalogChainSourceKind): () => Promise<CatalogChain> {
  return memoized(() => buildCatalogChain({ role, relevance, precisionLevel }, source));
}

/** A simplification ladder with NO Stage 40 (PRECISION_NONE), real D STATIC_PROP / DISTANT numbers. */
const staticNoneSphere = chainOf("STATIC_PROP", "DISTANT", "PRECISION_NONE", "SPHERE");
/** A simplification ladder whose tiers also carry Stage 40 (position NONE + NORMAL + TEXCOORD quantization), real D STATIC_PROP numbers. */
const staticMediumSphere = chainOf("STATIC_PROP", "DISTANT", "PRECISION_MEDIUM", "SPHERE");
const staticCoarseSphere = chainOf("STATIC_PROP", "DISTANT", "PRECISION_COARSE", "SPHERE");
/** The calibration-insufficient contexts of the shipped catalog. */
const envMediumSphere = chainOf("ENVIRONMENT_MODULE", "DISTANT", "PRECISION_MEDIUM", "SPHERE");
const unspecifiedMediumSphere = chainOf("UNSPECIFIED", "UNSPECIFIED", "PRECISION_MEDIUM", "SPHERE");
const unspecifiedCoarseSphere = chainOf("UNSPECIFIED", "UNSPECIFIED", "PRECISION_COARSE", "SPHERE");
/** A two-triangle source: DF-1 resolves Conservative to NO_REDUCTION_NEEDED, so with quantization the tier is a PRECISION-ONLY tier; without it, no candidate exists. */
const staticMediumQuad = chainOf("STATIC_PROP", "DISTANT", "PRECISION_MEDIUM", "BENT_QUAD");
const staticNoneQuad = chainOf("STATIC_PROP", "DISTANT", "PRECISION_NONE", "BENT_QUAD");
const staticCloseMediumQuad = chainOf("STATIC_PROP", "CLOSE_VIEW", "PRECISION_MEDIUM", "BENT_QUAD");

const ladderRuns = new WeakMap<CatalogChain, Promise<CatalogChainLadderRun>>();
function ladderRunOf(chain: CatalogChain): Promise<CatalogChainLadderRun> {
  let run = ladderRuns.get(chain);
  if (run === undefined) {
    run = runCatalogChainLadder(chain);
    ladderRuns.set(chain, run);
  }
  return run;
}

function admissionFor(preparedTriangleCount: number): GeometryAdmissionDecision {
  const bounds = resolveGeometryAdmissionBoundsFromCatalog(CATALOG);
  assert.equal(bounds.kind, "RESOLVED");
  if (bounds.kind !== "RESOLVED") throw new Error("unreachable");
  return evaluateGeometryAdmission({ sourceBytes: 1_000, primitiveTriangleCounts: [preparedTriangleCount] }, bounds.bounds);
}

function scaleEvidenceOf(chain: CatalogChain) {
  return buildMeshLocalPrecisionScaleEvidence({ position: chain.resolution.precision.position, occurrences: [{ occurrenceId: "occ:0", localMatrix: IDENTITY_MATRIX, worldMatrix: IDENTITY_MATRIX }] });
}

function ladderRunKind(run: CatalogChainLadderRun, tier: CandidateLadderTier): GeometrySlotRun {
  const entry = run.result.tiers.find((candidate) => candidate.tier === tier);
  assert.ok(entry !== undefined, `no ladder result for ${tier}`);
  return slotRunFromLadderTierResult(entry);
}

/** A slot over the REAL chain: the tier's own DF-1 record, quantization and minted binding, around the given run. */
function slotFor(chain: CatalogChain, tier: CandidateLadderTier, run: GeometrySlotRun, extra: Partial<GeometryCandidateSlotInput> = {}): GeometryCandidateSlotInput {
  const entry = chain.tiers[tier];
  return {
    record: entry.record,
    quantization: entry.binding.quantization,
    run,
    admission: admissionFor(chain.preparedTriangleCount),
    ...(entry.binding.quantization.position ? { scaleRiskEvidence: scaleEvidenceOf(chain) } : {}),
    catalogEvidence: { catalog: chain.catalog, binding: entry.binding },
    ...extra,
  };
}

function mustAssess(input: GeometryCandidateSlotInput): Extract<GeometryCandidateSlotAssessment, { readonly kind: "ASSESSED" }> {
  const outcome = assessGeometryCandidateSlotDisposition(input);
  assert.equal(outcome.kind, "ASSESSED", JSON.stringify(outcome));
  if (outcome.kind !== "ASSESSED") throw new Error("unreachable");
  return outcome;
}

function mustBeInvalidSlot(input: GeometryCandidateSlotInput, code: string, path: string): void {
  const outcome = assessGeometryCandidateSlotDisposition(input);
  assert.equal(outcome.kind, "INVALID_SLOT_INPUT", `expected INVALID_SLOT_INPUT, got ${JSON.stringify(outcome)}`);
  if (outcome.kind !== "INVALID_SLOT_INPUT") throw new Error("unreachable");
  assert.equal(outcome.code, code);
  assert.equal(outcome.path, path);
  // A refusal is never read as a disposition of any kind (never NOT_SUPPLIED, never EVIDENCE_INSUFFICIENT, never RECOMMENDABLE).
  assert.equal("evaluation" in outcome, false);
  const projected = projectGeometryCandidateSlotToDispositionInput(input);
  assert.equal(projected.kind, "INVALID_SLOT_INPUT");
}

function recipeInputOf(entry: CatalogChainTier): GeometryCatalogBindingRecipeInput {
  assert.ok(entry.recipeInput !== undefined, `${entry.tier} has no recipe`);
  if (entry.recipeInput === undefined) throw new Error("unreachable");
  return entry.recipeInput;
}

function mustBind(outcome: GeometryCatalogCandidateBindingOutcome): GeometryCatalogCandidateBinding {
  assert.equal(outcome.kind, "BOUND", JSON.stringify(outcome));
  if (outcome.kind !== "BOUND") throw new Error("unreachable");
  return outcome.binding;
}

function mustRefuse(
  outcome: GeometryCatalogCandidateBindingOutcome,
  code: (typeof GEOMETRY_CATALOG_BINDING_INVALID_CODES)[number],
  pathPrefix?: string,
  label = "",
): Extract<GeometryCatalogCandidateBindingOutcome, { readonly kind: "INVALID_BINDING_INPUT" }> {
  assert.equal(outcome.kind, "INVALID_BINDING_INPUT", `${label}: expected a refusal, got ${outcome.kind === "BOUND" ? "BOUND" : ""}`);
  if (outcome.kind !== "INVALID_BINDING_INPUT") throw new Error("unreachable");
  assert.equal(outcome.code, code, `${label}: ${outcome.code} at ${outcome.path}: ${outcome.reason}`);
  if (pathPrefix !== undefined) assert.ok(outcome.path === pathPrefix || outcome.path.startsWith(`${pathPrefix}.`) || outcome.path.startsWith(`${pathPrefix}[`), `${label}: path ${outcome.path} must be ${pathPrefix}`);
  assert.ok(outcome.reason.length > 0, "a refusal always says why");
  return outcome;
}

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

// ---------------------------------------------------------------------------
// recipe mutation: ONE defect at a time in a REAL recipe
// ---------------------------------------------------------------------------

interface MutableOperation {
  readonly source: RecipeOperation;
  parameters: Record<string, unknown>;
}

function parametersOf(operations: readonly MutableOperation[], operationType: string): Record<string, unknown> {
  const found = operations.find((operation) => String(operation.source.operationType) === operationType);
  assert.ok(found !== undefined, `the recipe carries no ${operationType} operation`);
  if (found === undefined) throw new Error("unreachable");
  return found.parameters;
}

function walkTo(root: Record<string, unknown>, segments: readonly string[]): Record<string, unknown> {
  let node: unknown = root;
  for (const segment of segments) {
    assert.ok(typeof node === "object" && node !== null, `cannot descend into ${segment}`);
    node = (node as Record<string, unknown>)[segment];
  }
  assert.ok(typeof node === "object" && node !== null, "the path does not end at an object");
  return node as Record<string, unknown>;
}

function setAt(root: Record<string, unknown>, path: string, value: unknown): void {
  const segments = path.split(".");
  const last = segments.pop();
  assert.ok(last !== undefined);
  if (last === undefined) throw new Error("unreachable");
  walkTo(root, segments)[last] = value;
}

function getAt(root: Record<string, unknown>, path: string): unknown {
  const segments = path.split(".");
  const last = segments.pop();
  if (last === undefined) throw new Error("unreachable");
  return walkTo(root, segments)[last];
}

function deleteAt(root: Record<string, unknown>, path: string): void {
  const segments = path.split(".");
  const last = segments.pop();
  if (last === undefined) throw new Error("unreachable");
  Reflect.deleteProperty(walkTo(root, segments), last);
}

const SIMPLIFY = "SimplifyMesh";
const POSITIONS = "QuantizeGeometryPositions";
const ATTRIBUTES = "QuantizeGeometryAttributes";
const SIMPLIFY_VALIDATION = "preservation.validation";

/** Rebuilds a REAL resolved recipe from the tier's own operations with one defect applied (the toolchain / identity facts are the chain's). */
function mutatedRecipeInput(chain: CatalogChain, tier: CandidateLadderTier, mutate: (operations: MutableOperation[]) => MutableOperation[] | void): GeometryCatalogBindingRecipeInput {
  const entry = chain.tiers[tier];
  assert.notEqual(entry.built.kind, "NO_TRANSFORM_CANDIDATE");
  if (entry.built.kind === "NO_TRANSFORM_CANDIDATE") throw new Error("unreachable");
  const copy: MutableOperation[] = entry.built.operations.map((source) => ({ source, parameters: JSON.parse(JSON.stringify(source.parameters)) as Record<string, unknown> }));
  const mutated = mutate(copy) ?? copy;
  const operations = mutated.map((operation) =>
    createRecipeOperation({
      operationId: createRecipeOperationId(String(operation.source.operationId)),
      operationType: operation.source.operationType,
      enabled: operation.source.enabled,
      parameters: operation.parameters as JsonValue,
    }),
  );
  const resolvedRecipe = resolveCatalogChainRecipe(operations, `mutated-${tier.toLowerCase()}`);
  return { resolvedRecipe, toolchainIdentity: chain.toolchainIdentity, toolchainManifest: chain.toolchainManifest, geometryAnalysisIdentity: chain.geometryAnalysisIdentity };
}

function bindWith(chain: CatalogChain, tier: CandidateLadderTier, recipe: GeometryCatalogBindingRecipeInput | undefined): GeometryCatalogCandidateBindingOutcome {
  const entry = chain.tiers[tier];
  return bindGeometryCandidateToCatalogResolution({ catalog: CATALOG, resolutionRequest: chain.resolutionRequest, resolution: chain.resolution, record: entry.record, ...(recipe === undefined ? {} : { recipe }) });
}

// ---------------------------------------------------------------------------
// CB1: trust
// ---------------------------------------------------------------------------

void test("CB1: only the binding the binder MINTED is trusted -- a spread, a JSON copy, a structured clone and a hand-built literal with the very same data are refused by the adapter (M-EC2 sensitive)", async () => {
  const chain = await staticMediumSphere();
  const run = await ladderRunOf(chain);
  const binding = chain.tiers.Balanced.binding;
  assert.equal(isTrustedGeometryCatalogCandidateBinding(binding), true);
  assert.equal(isTrustedGeometryCatalogCandidateBinding(undefined), false);

  const copies: readonly (readonly [string, GeometryCatalogCandidateBinding])[] = [
    ["spread", { ...binding }],
    ["JSON copy", JSON.parse(JSON.stringify(binding)) as GeometryCatalogCandidateBinding],
    ["structured clone", structuredClone(binding)],
    [
      "hand-built literal",
      {
        bindingVersion: GEOMETRY_CATALOG_CANDIDATE_BINDING_VERSION,
        shape: binding.shape,
        resolution: chain.resolution,
        record: chain.tiers.Balanced.record,
        catalog: chain.catalog,
        resolutionRequest: chain.resolutionRequest,
        authentication: { ...binding.authentication },
        quantization: { ...binding.quantization },
        expectedFinalLogicalOutputIdentity: binding.expectedFinalLogicalOutputIdentity,
        recipeHash: binding.recipeHash,
        toolchainIdentity: binding.toolchainIdentity,
      } as unknown as GeometryCatalogCandidateBinding,
    ],
  ];
  for (const [label, copy] of copies) {
    assert.equal(isTrustedGeometryCatalogCandidateBinding(copy), false, `${label} must not be trusted`);
    // The data is byte-identical; only the OBJECT IDENTITY the binder minted is trusted.
    assert.deepEqual(JSON.parse(JSON.stringify(copy)), JSON.parse(JSON.stringify(binding)), label);
    mustBeInvalidSlot(slotFor(chain, "Balanced", ladderRunKind(run, "Balanced"), { catalogEvidence: { catalog: chain.catalog, binding: copy } }), "CATALOG_RECIPE_BINDING_MISMATCH", BINDING_PATH_PREFIX);
  }
});

void test("CB1b: a minted binding is frozen all the way down -- neither it, its resolution copy, its record copy nor its quantization can be changed afterwards", async () => {
  const chain = await staticMediumSphere();
  const binding = chain.tiers.Balanced.binding;
  assert.equal(Object.isFrozen(binding), true);
  assert.equal(Object.isFrozen(binding.quantization), true);
  assert.equal(Object.isFrozen(binding.resolution), true);
  assert.equal(Object.isFrozen(binding.resolution.precision), true);
  assert.equal(Object.isFrozen(binding.resolution.tiers.Balanced), true);
  assert.equal(Object.isFrozen(binding.record), true);
  assert.equal(Object.isFrozen(binding.record.basis), true);
  // RSP-6G-E CORR2: the authority the binding was minted from is frozen too
  assert.equal(Object.isFrozen(binding.catalog), true);
  assert.equal(Object.isFrozen(binding.catalog.families), true);
  assert.equal(Object.isFrozen(binding.resolutionRequest), true);
  assert.equal(Object.isFrozen(binding.resolutionRequest.preparedBounds), true);
  assert.equal(Object.isFrozen(binding.authentication), true);
  assert.equal(Reflect.set(binding, "shape", "NO_TRANSFORM_CANDIDATE"), false);
  assert.equal(Reflect.set(binding.quantization, "position", true), false);
  assert.equal(Reflect.set(binding, "expectedFinalLogicalOutputIdentity", "x"), false);
  assert.equal(isTrustedGeometryCatalogCandidateBinding(binding), true);
});

// ---------------------------------------------------------------------------
// CB2: positive binds for every tier shape
// ---------------------------------------------------------------------------

/** The final identity the EXISTING parsers imply for a tier's recipe (the value a binding must carry, read independently of the binder). */
function expectedFinalIdentityOf(chain: CatalogChain, entry: CatalogChainTier): string | null {
  if (entry.built.kind === "NO_TRANSFORM_CANDIDATE") return null;
  const recipe = recipeInputOf(entry);
  if (entry.built.kind === "PRECISION_ONLY_TIER") {
    const parsed = parsePrecisionOnlyTierIntent(recipe);
    assert.equal(parsed.kind, "PARSED");
    if (parsed.kind !== "PARSED") throw new Error("unreachable");
    return parsed.tierIntent.precisionTierIntent.logicalOutputIdentity;
  }
  const ladder = parseCandidateLadderTierIntent(recipe);
  assert.equal(ladder.kind, "PARSED");
  if (ladder.kind !== "PARSED") throw new Error("unreachable");
  const stage40 = parseGeometryPrecisionRecipeBinding(recipe);
  assert.equal(stage40.kind, "BOUND");
  if (stage40.kind !== "BOUND") throw new Error("unreachable");
  if (stage40.binding.kind === "REQUESTED") {
    assert.notEqual(stage40.binding.intent.logicalOutputIdentity, ladder.tierIntent.logicalOutputIdentity, "the Stage-40 candidate is a DIFFERENT output from the topology candidate");
    return stage40.binding.intent.logicalOutputIdentity;
  }
  return ladder.tierIntent.logicalOutputIdentity;
}

void test("CB2: every REAL D chain binds, tier by tier, for every tier shape -- the shape, quantization, recipe facts and the expected FINAL identity all equal what the existing parsers say", async () => {
  const chains: readonly (readonly [string, () => Promise<CatalogChain>, readonly string[]])[] = [
    ["static none sphere", staticNoneSphere, ["SIMPLIFICATION_TIER", "SIMPLIFICATION_TIER", "SIMPLIFICATION_TIER"]],
    ["static medium sphere", staticMediumSphere, ["SIMPLIFICATION_TIER", "SIMPLIFICATION_TIER", "SIMPLIFICATION_TIER"]],
    ["env medium sphere", envMediumSphere, ["SIMPLIFICATION_TIER", "SIMPLIFICATION_TIER", "SIMPLIFICATION_TIER"]],
    ["unspecified medium sphere", unspecifiedMediumSphere, ["SIMPLIFICATION_TIER", "SIMPLIFICATION_TIER", "SIMPLIFICATION_TIER"]],
    ["static medium quad", staticMediumQuad, ["PRECISION_ONLY_TIER", "SIMPLIFICATION_TIER", "SIMPLIFICATION_TIER"]],
    ["static none quad", staticNoneQuad, ["NO_TRANSFORM_CANDIDATE", "SIMPLIFICATION_TIER", "SIMPLIFICATION_TIER"]],
    ["static close medium quad", staticCloseMediumQuad, ["PRECISION_ONLY_TIER", "PRECISION_ONLY_TIER", "SIMPLIFICATION_TIER"]],
  ];
  const shapes = new Set<string>();
  for (const [label, make, expectedShapes] of chains) {
    const chain = await make();
    assert.equal(chain.resolution.catalogVersion, CATALOG.catalogVersion, label);
    for (const [index, tier] of POLICY_FIXTURE_TIERS.entries()) {
      const entry = chain.tiers[tier];
      const binding = entry.binding;
      const where = `${label}/${tier}`;
      assert.equal(entry.built.kind, expectedShapes[index], where);
      assert.equal(binding.shape, entry.built.kind, where);
      shapes.add(binding.shape);
      assert.equal(binding.bindingVersion, GEOMETRY_CATALOG_CANDIDATE_BINDING_VERSION, where);
      assert.equal(isTrustedGeometryCatalogCandidateBinding(binding), true, where);
      assert.deepEqual(binding.quantization, entry.built.kind === "NO_TRANSFORM_CANDIDATE" ? { position: false, normal: false, texcoord: false } : deriveQuantizationRequestFromResolution(chain.resolution), where);
      // The binding carries COPIES of the proven resolution / record (equal data, different objects).
      assert.deepEqual(binding.resolution, chain.resolution, where);
      assert.notEqual(binding.resolution, chain.resolution, where);
      assert.deepEqual(binding.record, entry.record, where);
      assert.notEqual(binding.record, entry.record, where);
      // The expected FINAL identity is a passthrough of what the existing parsers computed.
      assert.equal(binding.expectedFinalLogicalOutputIdentity, expectedFinalIdentityOf(chain, entry), where);
      if (entry.built.kind === "NO_TRANSFORM_CANDIDATE") {
        assert.equal(entry.resolvedRecipe, undefined, `${where}: no recipe is fabricated for a no-transform slot`);
        assert.deepEqual([binding.recipeHash, binding.toolchainIdentity, binding.expectedFinalLogicalOutputIdentity], [null, null, null], where);
      } else {
        assert.equal(binding.recipeHash, entry.resolvedRecipe?.recipeHash, where);
        assert.equal(binding.toolchainIdentity, chain.toolchainIdentity, where);
      }
    }
  }
  assert.deepEqual([...shapes].sort(), ["NO_TRANSFORM_CANDIDATE", "PRECISION_ONLY_TIER", "SIMPLIFICATION_TIER"]);
});

void test("CB2b: the REAL candidate's own LogicalOutputIdentity equals the bound recipe's expected FINAL identity -- ladder tiers with and without Stage 40, and a real precision-only tier", async () => {
  for (const make of [staticNoneSphere, staticMediumSphere, envMediumSphere]) {
    const chain = await make();
    const run = await ladderRunOf(chain);
    for (const tier of POLICY_FIXTURE_TIERS) {
      const assessed = mustAssess(slotFor(chain, tier, ladderRunKind(run, tier)));
      assert.equal(assessed.candidateLogicalOutputIdentity, chain.tiers[tier].binding.expectedFinalLogicalOutputIdentity, `${chain.context.role}/${chain.context.precisionLevel}/${tier}`);
      assert.notEqual(assessed.candidateLogicalOutputIdentity, null);
    }
  }
  const quad = await staticMediumQuad();
  const real = await runCatalogChainPrecisionOnly(quad, "Conservative");
  const assessed = mustAssess(slotFor(quad, "Conservative", { kind: "PRECISION_ONLY_JOB", outcome: real.outcome }));
  assert.equal(assessed.candidateLogicalOutputIdentity, quad.tiers.Conservative.binding.expectedFinalLogicalOutputIdentity);
  assert.notEqual(assessed.candidateLogicalOutputIdentity, null);
  assert.equal(assessed.candidateTriangleCount, 2, "a precision-only tier is the unreduced topology");
});

// ---------------------------------------------------------------------------
// CB3: one defect at a time in a REAL recipe -> a named first mismatch
// ---------------------------------------------------------------------------

interface FieldCase {
  readonly name: string;
  readonly mutate: (operations: MutableOperation[]) => MutableOperation[] | void;
  readonly code: (typeof GEOMETRY_CATALOG_BINDING_INVALID_CODES)[number];
  readonly path: string;
}

/** Every case whose outcome is not exactly the expected `code` at exactly the expected `path` (an empty list means every defect was refused where predicted; listing ALL deviations at once). */
function findCaseDeviations(chain: CatalogChain, tier: CandidateLadderTier, cases: readonly FieldCase[]): string[] {
  const deviations: string[] = [];
  for (const { name, mutate, code, path } of cases) {
    const outcome = bindWith(chain, tier, mutatedRecipeInput(chain, tier, mutate));
    if (outcome.kind !== "INVALID_BINDING_INPUT") deviations.push(`${name}: BOUND (expected ${code} at ${path})`);
    else if (outcome.code !== code || outcome.path !== path) deviations.push(`${name}: ${outcome.code} at ${outcome.path} (expected ${code} at ${path})`);
  }
  return deviations;
}

const SIM_PREFIX = "recipe.simplification";
const SIM_PRESERVATION = `${SIM_PREFIX}.preservation`;
const SIM_VALIDATION = `${SIM_PRESERVATION}.validation`;
const STAGE40 = "recipe.geometryPrecision";

/** Defects in a simplification tier whose recipe also carries Stage 40 (position NONE + NORMAL + TEXCOORD): real D STATIC_PROP / DISTANT / PRECISION_MEDIUM. */
const SIMPLIFICATION_CASES: readonly FieldCase[] = [
  { name: "target triangle count is not the DF-1 target", mutate: (ops) => setAt(parametersOf(ops, SIMPLIFY), "targetTriangleCount", (getAt(parametersOf(ops, SIMPLIFY), "targetTriangleCount") as number) + 1), code: "RECIPE_FIELD_MISMATCH", path: `${SIM_PREFIX}.targetTriangleCount` },
  { name: "target error differs by one part in a million", mutate: (ops) => setAt(parametersOf(ops, SIMPLIFY), "targetError", 0.050_000_05), code: "RECIPE_FIELD_MISMATCH", path: `${SIM_PREFIX}.targetError` },
  { name: "ladder tier is another tier", mutate: (ops) => setAt(parametersOf(ops, SIMPLIFY), "ladderTier", "Conservative"), code: "RECIPE_FIELD_MISMATCH", path: `${SIM_PREFIX}.ladderTier` },
  {
    name: "preservation mode is ATTRIBUTE_AWARE",
    mutate: (ops) => {
      setAt(parametersOf(ops, SIMPLIFY), "preservation.simplification.mode", "ATTRIBUTE_AWARE");
      setAt(parametersOf(ops, SIMPLIFY), "preservation.simplification.attributeWeights", [{ semantic: "NORMAL", weight: 1 }]);
    },
    code: "RECIPE_FIELD_MISMATCH",
    path: `${SIM_PRESERVATION}.mode`,
  },
  { name: "primitive borders are protected", mutate: (ops) => setAt(parametersOf(ops, SIMPLIFY), "preservation.simplification.protectPrimitiveBorders", true), code: "RECIPE_FIELD_MISMATCH", path: `${SIM_PRESERVATION}.protectPrimitiveBorders` },
  { name: "UV seams are not protected (the strict parser itself refuses a seam-less intent next to the resolution's seam coverage)", mutate: (ops) => setAt(parametersOf(ops, SIMPLIFY), "preservation.simplification.protectUvSeams", false), code: "RECIPE_PARSE_REFUSED", path: "recipe" },
  { name: "fallback is permissive", mutate: (ops) => setAt(parametersOf(ops, SIMPLIFY), "preservation.simplification.fallback", "PERMISSIVE_IF_TARGET_NOT_REACHED"), code: "RECIPE_FIELD_MISMATCH", path: `${SIM_PRESERVATION}.fallback` },
  { name: "thin-part distance differs", mutate: (ops) => setAt(parametersOf(ops, SIMPLIFY), `${SIMPLIFY_VALIDATION}.thinPartPolicy.thinRegionMaxDistancePixels`, 3), code: "RECIPE_FIELD_MISMATCH", path: `${SIM_VALIDATION}.thinPartPolicy.thinRegionMaxDistancePixels` },
  { name: "thin-part minimum lost pixels differs", mutate: (ops) => setAt(parametersOf(ops, SIMPLIFY), `${SIMPLIFY_VALIDATION}.thinPartPolicy.minimumLostThinPixelsToFlag`, 2), code: "RECIPE_FIELD_MISMATCH", path: `${SIM_VALIDATION}.thinPartPolicy.minimumLostThinPixelsToFlag` },
  { name: "the thin-part policy is absent (the strict parser requires it next to the full-coverage gate)", mutate: (ops) => deleteAt(parametersOf(ops, SIMPLIFY), `${SIMPLIFY_VALIDATION}.thinPartPolicy`), code: "RECIPE_PARSE_REFUSED", path: "recipe" },
  {
    name: "one reference view is missing",
    mutate: (ops) => {
      (getAt(parametersOf(ops, SIMPLIFY), `${SIMPLIFY_VALIDATION}.referenceViews`) as unknown[]).pop();
    },
    code: "RECIPE_FIELD_MISMATCH",
    path: `${SIM_VALIDATION}.referenceViews.length`,
  },
  { name: "one view's raster width differs", mutate: (ops) => setAt(parametersOf(ops, SIMPLIFY), `${SIMPLIFY_VALIDATION}.referenceViews.3.rasterWidth`, 256), code: "RECIPE_FIELD_MISMATCH", path: `${SIM_VALIDATION}.referenceViews[3].rasterWidth` },
  { name: "one view's raster height differs", mutate: (ops) => setAt(parametersOf(ops, SIMPLIFY), `${SIMPLIFY_VALIDATION}.referenceViews.3.rasterHeight`, 64), code: "RECIPE_FIELD_MISMATCH", path: `${SIM_VALIDATION}.referenceViews[3].rasterHeight` },
  { name: "a gate limit is looser", mutate: (ops) => setAt(parametersOf(ops, SIMPLIFY), `${SIMPLIFY_VALIDATION}.gatePolicy.maxSilhouetteXorOverUnion.limit`, 0.02), code: "RECIPE_FIELD_MISMATCH", path: `${SIM_VALIDATION}.gatePolicy.maxSilhouetteXorOverUnion.limit` },
  { name: "a gate violation action is WARN", mutate: (ops) => setAt(parametersOf(ops, SIMPLIFY), `${SIMPLIFY_VALIDATION}.gatePolicy.maxLostSilhouetteRatio.onViolation`, "WARN"), code: "RECIPE_FIELD_MISMATCH", path: `${SIM_VALIDATION}.gatePolicy.maxLostSilhouetteRatio.onViolation` },
  { name: "a gate constraint is missing", mutate: (ops) => deleteAt(parametersOf(ops, SIMPLIFY), `${SIMPLIFY_VALIDATION}.gatePolicy.maximumIntroducedDegeneracy`), code: "RECIPE_FIELD_MISMATCH", path: `${SIM_VALIDATION}.gatePolicy.maximumIntroducedDegeneracy` },
  { name: "the incomplete-evidence action is WARN", mutate: (ops) => setAt(parametersOf(ops, SIMPLIFY), `${SIMPLIFY_VALIDATION}.gatePolicy.incompleteEvidenceAction`, "WARN"), code: "RECIPE_FIELD_MISMATCH", path: `${SIM_VALIDATION}.gatePolicy.incompleteEvidenceAction` },
  {
    name: "the precision label differs on both Stage-40 operations",
    mutate: (ops) => {
      setAt(parametersOf(ops, POSITIONS), "geometryPrecisionIntent", "PRECISION_HIGH");
      setAt(parametersOf(ops, ATTRIBUTES), "geometryPrecisionIntent", "PRECISION_HIGH");
    },
    code: "RECIPE_FIELD_MISMATCH",
    path: `${STAGE40}.geometryPrecisionIntent`,
  },
  { name: "the position policy quantizes", mutate: (ops) => setAt(parametersOf(ops, POSITIONS), "position", { policy: "QUANTIZE", step: 0.5 }), code: "RECIPE_FIELD_MISMATCH", path: `${STAGE40}.position.kind` },
  { name: "NORMAL levels differ", mutate: (ops) => setAt(parametersOf(ops, ATTRIBUTES), "normal.levels", 255), code: "RECIPE_FIELD_MISMATCH", path: `${STAGE40}.attributes.normal.levels` },
  { name: "TEXCOORD step differs", mutate: (ops) => setAt(parametersOf(ops, ATTRIBUTES), "texcoord.step", 0.000_488_281_25), code: "RECIPE_FIELD_MISMATCH", path: `${STAGE40}.attributes.texcoord.step` },
  { name: "the attribute operation is missing (the parser refuses a gate policy that covers NORMAL / TEXCOORD deviation without the quantization)", mutate: (ops) => ops.filter((operation) => String(operation.source.operationType) !== ATTRIBUTES), code: "RECIPE_PARSE_REFUSED", path: "recipe" },
  { name: "no Stage-40 operation at all although the resolution requests quantization", mutate: (ops) => ops.filter((operation) => String(operation.source.operationType) === SIMPLIFY), code: "RECIPE_PARSE_REFUSED", path: "recipe" },
  { name: "the SimplifyMesh operation is missing (not a simplification recipe at all)", mutate: (ops) => ops.filter((operation) => String(operation.source.operationType) !== SIMPLIFY), code: "RECIPE_PARSE_REFUSED", path: "recipe" },
];

void test("CB3: a REAL simplification recipe with ONE defect is refused with the first mismatching path -- every output-relevant field is compared by exact equality (M-EC2 / M-EC5 sensitive)", async () => {
  const chain = await staticMediumSphere();
  const baseline = bindWith(chain, "Balanced", recipeInputOf(chain.tiers.Balanced));
  assert.equal(baseline.kind, "BOUND", "the unmutated recipe binds");
  assert.deepEqual(findCaseDeviations(chain, "Balanced", SIMPLIFICATION_CASES), []);
  assert.ok(new Set(SIMPLIFICATION_CASES.map((entry) => entry.path)).size >= 18, "the table exercises every output-relevant field family");
});

void test("CB3b: a mismatch is a REFUSED binding -- there is nothing to hand the adapter, so a D status can never be reached by a recipe that was not authored from the resolution", async () => {
  const chain = await staticMediumSphere();
  for (const { name, mutate } of SIMPLIFICATION_CASES) {
    const outcome = bindWith(chain, "Balanced", mutatedRecipeInput(chain, "Balanced", mutate));
    assert.equal(outcome.kind, "INVALID_BINDING_INPUT", name);
    assert.equal("binding" in outcome, false, `${name}: a refusal carries no binding`);
  }
});

void test("CB3c: real D ENVIRONMENT_MODULE numbers (a QUANTIZED position step): the position policy is compared exactly -- no epsilon", async () => {
  const chain = await envMediumSphere();
  const { position } = chain.resolution.precision;
  assert.equal(position.policy, "QUANTIZE");
  if (position.policy !== "QUANTIZE") throw new Error("unreachable");
  const { step } = position;
  const widen = (value: number) => (ops: MutableOperation[]) => setAt(parametersOf(ops, POSITIONS), "position.step", value);
  mustRefuse(bindWith(chain, "Balanced", mutatedRecipeInput(chain, "Balanced", widen(step * (1 + 1e-9)))), "RECIPE_FIELD_MISMATCH", `${STAGE40}.position`);
  mustRefuse(bindWith(chain, "Balanced", mutatedRecipeInput(chain, "Balanced", widen(step * 2))), "RECIPE_FIELD_MISMATCH", `${STAGE40}.position`);
  mustRefuse(bindWith(chain, "Balanced", mutatedRecipeInput(chain, "Balanced", (ops) => setAt(parametersOf(ops, POSITIONS), "position", { policy: "NONE" }))), "RECIPE_FIELD_MISMATCH", `${STAGE40}.position`);
  // and the unmutated recipe still binds
  assert.equal(bindWith(chain, "Balanced", recipeInputOf(chain.tiers.Balanced)).kind, "BOUND");
});

/** Defects in a PRECISION-ONLY tier (real D STATIC_PROP / DISTANT / PRECISION_MEDIUM over a two-triangle source; Conservative). */
const PRECISION_ONLY_CASES: readonly FieldCase[] = [
  { name: "NORMAL levels differ", mutate: (ops) => setAt(parametersOf(ops, ATTRIBUTES), "normal.levels", 255), code: "RECIPE_FIELD_MISMATCH", path: `${STAGE40}.attributes.normal.levels` },
  { name: "TEXCOORD step differs", mutate: (ops) => setAt(parametersOf(ops, ATTRIBUTES), "texcoord.step", 0.001), code: "RECIPE_FIELD_MISMATCH", path: `${STAGE40}.attributes.texcoord.step` },
  { name: "the position policy quantizes", mutate: (ops) => setAt(parametersOf(ops, POSITIONS), "position", { policy: "QUANTIZE", step: 0.25 }), code: "RECIPE_FIELD_MISMATCH", path: `${STAGE40}.position.kind` },
  { name: "evidence UV-seam protection differs (refused by the strict precision-only parser)", mutate: (ops) => setAt(parametersOf(ops, POSITIONS), "preservation.evidence.protectUvSeams", false), code: "RECIPE_PARSE_REFUSED", path: "recipe" },
  { name: "a gate limit is looser", mutate: (ops) => setAt(parametersOf(ops, POSITIONS), "preservation.validation.gatePolicy.maxSilhouetteXorOverUnion.limit", 0.5), code: "RECIPE_FIELD_MISMATCH", path: "recipe.preservation.validation.gatePolicy.maxSilhouetteXorOverUnion.limit" },
  { name: "thin-part policy differs", mutate: (ops) => setAt(parametersOf(ops, POSITIONS), "preservation.validation.thinPartPolicy.minimumLostThinPixelsToFlag", 5), code: "RECIPE_FIELD_MISMATCH", path: "recipe.preservation.validation.thinPartPolicy.minimumLostThinPixelsToFlag" },
  { name: "one view's raster size differs", mutate: (ops) => setAt(parametersOf(ops, POSITIONS), "preservation.validation.referenceViews.0.rasterWidth", 32), code: "RECIPE_FIELD_MISMATCH", path: "recipe.preservation.validation.referenceViews[0].rasterWidth" },
  { name: "the precision label differs", mutate: (ops) => { setAt(parametersOf(ops, POSITIONS), "geometryPrecisionIntent", "PRECISION_HIGH"); setAt(parametersOf(ops, ATTRIBUTES), "geometryPrecisionIntent", "PRECISION_HIGH"); }, code: "RECIPE_FIELD_MISMATCH", path: `${STAGE40}.geometryPrecisionIntent` },
  { name: "the preservation anchor is missing", mutate: (ops) => deleteAt(parametersOf(ops, POSITIONS), "preservation"), code: "RECIPE_PARSE_REFUSED", path: "recipe" },
];

void test("CB3d: a REAL precision-only recipe with ONE defect is refused with the first mismatching path (the DI-1 parser's anchor, Stage-40 numbers and validation are all compared)", async () => {
  const chain = await staticMediumQuad();
  assert.equal(chain.tiers.Conservative.built.kind, "PRECISION_ONLY_TIER");
  assert.equal(bindWith(chain, "Conservative", recipeInputOf(chain.tiers.Conservative)).kind, "BOUND", "the unmutated recipe binds");
  assert.deepEqual(findCaseDeviations(chain, "Conservative", PRECISION_ONLY_CASES), []);
});

void test("CB3e: the recipe's source / selection / primitive identity must be the DF-1 basis' identity", async () => {
  const chain = await staticMediumSphere();
  const recipe = recipeInputOf(chain.tiers.Balanced);
  const other = { ...chain.geometryAnalysisIdentity, primitiveLocatorValue: chain.geometryAnalysisIdentity.primitiveLocatorValue.replace(/0\.0$/, "0.1") };
  assert.notEqual(other.primitiveLocatorValue, chain.geometryAnalysisIdentity.primitiveLocatorValue);
  const outcome = bindWith(chain, "Balanced", { ...recipe, geometryAnalysisIdentity: other });
  // either the strict parser refuses the foreign identity or the binder refuses the identity mismatch -- never a binding
  assert.equal(outcome.kind, "INVALID_BINDING_INPUT");
});

void test("CB3f: a quantization the resolution does NOT request is refused too -- Stage-40 operations borrowed from another real resolution cannot ride along on a PRECISION_NONE recipe", async () => {
  const none = await staticNoneSphere();
  const donor = await staticMediumSphere();
  assert.equal(none.tiers.Balanced.built.kind, "SIMPLIFICATION_TIER");
  assert.equal(donor.tiers.Balanced.built.kind, "SIMPLIFICATION_TIER");
  const borrowed = donor.tiers.Balanced.built.operations.filter((operation) => [POSITIONS, ATTRIBUTES].includes(String(operation.operationType)));
  assert.equal(borrowed.length, 2, "the donor (PRECISION_MEDIUM) recipe carries both Stage-40 operations");
  assert.equal(bindWith(none, "Balanced", recipeInputOf(none.tiers.Balanced)).kind, "BOUND", "the unmutated PRECISION_NONE recipe binds");
  const outcome = bindWith(
    none,
    "Balanced",
    mutatedRecipeInput(none, "Balanced", (operations) => [
      ...operations,
      ...borrowed.map((source) => ({ source: createRecipeOperation({ operationId: createRecipeOperationId(`borrowed-${String(source.operationId)}`), operationType: source.operationType, enabled: source.enabled, parameters: source.parameters }), parameters: JSON.parse(JSON.stringify(source.parameters)) as Record<string, unknown> })),
    ]),
  );
  assert.equal(outcome.kind, "INVALID_BINDING_INPUT", "the NONE-precision resolution requests no Stage 40; a recipe that quantizes anyway is not that resolution's recipe");
  assert.ok(outcome.kind === "INVALID_BINDING_INPUT" && (outcome.code === "RECIPE_FIELD_MISMATCH" || outcome.code === "RECIPE_PARSE_REFUSED"), JSON.stringify(outcome));
});

// ---------------------------------------------------------------------------
// CB4: record / presence refusals
// ---------------------------------------------------------------------------

void test("CB4: the closed refusal vocabulary is exactly the seven named codes (the six CORR1 codes plus the single CORR2 authentication code, whose four reasons are nested, not new top-level codes)", () => {
  assert.deepEqual([...GEOMETRY_CATALOG_BINDING_INVALID_CODES], [
    "CATALOG_RESOLUTION_AUTHENTICATION_FAILED",
    "RECORD_RESOLUTION_MISMATCH",
    "RECIPE_NOT_SUPPLIED",
    "RECIPE_NOT_EXPECTED",
    "RECIPE_PARSE_REFUSED",
    "RECIPE_FIELD_MISMATCH",
    "RESOLUTION_GATE_POLICY_REFUSED",
  ]);
});

void test("CB4b: a recipe is required for every tier that produces a candidate and refused for the one that does not -- nothing is fabricated either way", async () => {
  const sphere = await staticMediumSphere();
  mustRefuse(bindWith(sphere, "Balanced", undefined), "RECIPE_NOT_SUPPLIED", "recipe");
  const quad = await staticMediumQuad();
  mustRefuse(bindWith(quad, "Conservative", undefined), "RECIPE_NOT_SUPPLIED", "recipe");
  const noTransform = await staticNoneQuad();
  assert.equal(noTransform.tiers.Conservative.built.kind, "NO_TRANSFORM_CANDIDATE");
  // a no-transform slot binds WITHOUT a recipe ...
  assert.equal(bindWith(noTransform, "Conservative", undefined).kind, "BOUND");
  // ... and refuses any recipe (a recipe for a slot that produces no candidate would be a fabricated or borrowed one)
  mustRefuse(bindWith(noTransform, "Conservative", recipeInputOf(sphere.tiers.Balanced)), "RECIPE_NOT_EXPECTED", "recipe");
  mustRefuse(bindWith(noTransform, "Conservative", recipeInputOf(quad.tiers.Balanced)), "RECIPE_NOT_EXPECTED", "recipe");
});

void test("CB4c: the DF-1 record must be exactly what DF-1 derives from THIS resolution's target policy -- tier, role, relevance, policy identity, target and basis tampering are each refused", async () => {
  const chain = await staticMediumSphere();
  const record = chain.tiers.Balanced.record;
  assert.equal(record.resolved.kind, "TARGET_TRIANGLE_COUNT");
  if (record.resolved.kind !== "TARGET_TRIANGLE_COUNT") throw new Error("unreachable");
  const recipe = recipeInputOf(chain.tiers.Balanced);
  const bindRecord = (tampered: unknown, resolutionRequest: GeometryPolicyResolutionRequest = chain.resolutionRequest) =>
    bindGeometryCandidateToCatalogResolution({ catalog: CATALOG, resolutionRequest, resolution: chain.resolution, record: tampered as GeometryTargetResolutionRecord, recipe });

  mustRefuse(bindRecord({ ...record, role: "ENVIRONMENT_MODULE" }), "RECORD_RESOLUTION_MISMATCH", "record.role");
  mustRefuse(bindRecord({ ...record, relevance: "CLOSE_VIEW" }), "RECORD_RESOLUTION_MISMATCH", "record.relevance");
  mustRefuse(bindRecord({ ...record, policyInputIdentity: `${record.policyInputIdentity}:other` }), "RECORD_RESOLUTION_MISMATCH", "record.policyInputIdentity");
  mustRefuse(bindRecord({ ...record, tier: "Conservative" }), "RECORD_RESOLUTION_MISMATCH", "record");
  mustRefuse(bindRecord({ ...record, resolved: { kind: "TARGET_TRIANGLE_COUNT", targetTriangleCount: record.resolved.targetTriangleCount + 1 } }), "RECORD_RESOLUTION_MISMATCH", "record.resolved");
  mustRefuse(bindRecord({ ...record, retentionFraction: 0.5 }), "RECORD_RESOLUTION_MISMATCH", "record.retentionFraction");
  // RSP-6G-E CORR2: a record whose DF-1 basis count is not the count of the ORIGINAL resolution request is refused at authentication, before any CORR1 check.
  const countMismatch = mustRefuse(bindRecord({ ...record, basis: { ...record.basis, preparedTriangleCount: 0 } }), "CATALOG_RESOLUTION_AUTHENTICATION_FAILED", "resolutionRequest.preparedTriangleCount");
  assert.equal(countMismatch.authenticationReason, "RESOLUTION_REQUEST_MISMATCH");
  // The CORR1 record check is still reached once the request is consistent with the (tampered) basis: the count 0 is not a DF-1 target.
  mustRefuse(bindRecord({ ...record, basis: { ...record.basis, preparedTriangleCount: 0 } }, { ...chain.resolutionRequest, preparedTriangleCount: 0 }), "CATALOG_RESOLUTION_AUTHENTICATION_FAILED", "resolutionRequest");
  // A basis changed together with a CONSISTENT re-derived target and a CONSISTENT request passes DF-1, but the recipe still targets the original count: refused at the recipe.
  const moved = { ...record, basis: { ...record.basis, preparedTriangleCount: 300 }, resolved: { kind: "TARGET_TRIANGLE_COUNT", targetTriangleCount: 120 } };
  mustRefuse(bindRecord(moved), "CATALOG_RESOLUTION_AUTHENTICATION_FAILED", "resolutionRequest.preparedTriangleCount");
  mustRefuse(bindRecord(moved, { ...chain.resolutionRequest, preparedTriangleCount: 300 }), "RECIPE_FIELD_MISMATCH", `${SIM_PREFIX}.targetTriangleCount`);
  // A basis of ANOTHER primitive: the recipe's identity is not the basis' identity.
  const foreign = { ...record.basis, identity: { ...record.basis.identity, primitiveLocatorValue: `${record.basis.identity.primitiveLocatorValue}.other` } };
  mustRefuse(bindRecord({ ...record, basis: foreign }), "RECIPE_FIELD_MISMATCH", "recipe.geometryAnalysisIdentity");
});

void test("CB4d: a recipe authored from ANOTHER resolution is refused -- real resolution K (PRECISION_COARSE) cannot vouch for the recipe built from real resolution M (PRECISION_MEDIUM)", async () => {
  const medium = await staticMediumSphere();
  const coarse = await staticCoarseSphere();
  assert.deepEqual(medium.tiers.Balanced.record, coarse.tiers.Balanced.record, "same source, same policy, same DF-1 record: ONLY the precision resolution differs");
  assert.notDeepEqual(medium.resolution.precision, coarse.resolution.precision);
  const refusal = mustRefuse(
    // coarse.resolution IS authentic for ITS OWN original request, so authentication passes and the CORR1 recipe proof is what refuses
    bindGeometryCandidateToCatalogResolution({ catalog: CATALOG, resolutionRequest: coarse.resolutionRequest, resolution: coarse.resolution, record: medium.tiers.Balanced.record, recipe: recipeInputOf(medium.tiers.Balanced) }),
    "RECIPE_FIELD_MISMATCH",
    "recipe",
  );
  // The precision resolution changes this tier's own gate limits (a coarser level tolerates more NORMAL deviation) AND its Stage-40 numbers: whichever the binder
  // meets first is named, and either one proves the recipe was not authored from resolution K.
  assert.ok(refusal.path.startsWith(`${SIM_VALIDATION}.gatePolicy`) || refusal.path.startsWith(STAGE40), refusal.path);
  const env = await envMediumSphere();
  mustRefuse(
    bindGeometryCandidateToCatalogResolution({ catalog: CATALOG, resolutionRequest: env.resolutionRequest, resolution: env.resolution, record: medium.tiers.Balanced.record, recipe: recipeInputOf(medium.tiers.Balanced) }),
    "RECORD_RESOLUTION_MISMATCH",
    "record.role",
  );
});

void test("CB4e: a resolution whose own gate constraints cannot build a full-coverage policy proves nothing", async () => {
  const chain = await staticMediumSphere();
  const tampered = JSON.parse(JSON.stringify(chain.resolution)) as GeometryPolicyResolution & { tiers: Record<string, { gateConstraints: Record<string, unknown> }> };
  const kinds = Object.keys(tampered.tiers.Balanced?.gateConstraints ?? {});
  assert.ok(kinds.length > 0);
  const [first] = kinds;
  if (first === undefined) throw new Error("unreachable");
  Reflect.deleteProperty(tampered.tiers.Balanced?.gateConstraints ?? {}, first);
  // The CORR1 recipe proof ALONE (module-only; never exported from the package) still refuses an unusable resolution at its own gate constraints ...
  const proof = proveGeometryCandidateRecipeAgainstResolution({ resolution: tampered, record: chain.tiers.Balanced.record, preparedBounds: chain.preparedBounds, recipe: recipeInputOf(chain.tiers.Balanced) });
  if (proof.kind === "PROVEN") throw new Error("a resolution without a gate constraint must not be proven");
  mustRefuse(proof, "RESOLUTION_GATE_POLICY_REFUSED", "resolution.tiers.Balanced.gateConstraints");
  // ... and the public binder refuses it earlier still: it is not what the governed resolver produces for the original request.
  const refusal = mustRefuse(
    bindGeometryCandidateToCatalogResolution({ catalog: CATALOG, resolutionRequest: chain.resolutionRequest, resolution: tampered, record: chain.tiers.Balanced.record, recipe: recipeInputOf(chain.tiers.Balanced) }),
    "CATALOG_RESOLUTION_AUTHENTICATION_FAILED",
    "resolution.tiers.Balanced.gateConstraints",
  );
  assert.equal(refusal.authenticationReason, "RESOLUTION_SEMANTIC_MISMATCH");
});

// ---------------------------------------------------------------------------
// CB5: THE NAMED REGRESSION of the review blocker
// ---------------------------------------------------------------------------

const TEST_ONLY_THIN_PART_POLICY = { thinRegionMaxDistancePixels: 2, minimumLostThinPixelsToFlag: 1 };

/**
 * The PRE-CORR1 pattern, rebuilt: a TEST_ONLY `buildPolicyFixtureLadder` ladder whose recipes borrow the REAL D resolution's numbers piecemeal (the DF-1 targets,
 * the NORMAL levels, the TEXCOORD step) but whose recipes were NOT authored from that resolution (one 32x32 view, loose TEST_ONLY gate limits, a TEST_ONLY thin
 * part policy), run through the real candidate worker. Its records are DF-1 records of the fixture's own primitive resolved with the real D target policy.
 */
async function runTestOnlyLadderAgainstRealResolution(chain: CatalogChain) {
  const { normal, texcoord } = chain.resolution.precision;
  assert.equal(normal.policy, "QUANTIZE");
  assert.equal(texcoord.policy, "QUANTIZE");
  if (normal.policy !== "QUANTIZE" || texcoord.policy !== "QUANTIZE") throw new Error("unreachable");
  const specs = (targets: Readonly<Record<CandidateLadderTier, number>>): PolicyFixtureTierSpecs => {
    const spec = (tier: CandidateLadderTier) => ({
      position: true,
      protectUvSeams: true,
      thinPartPolicy: TEST_ONLY_THIN_PART_POLICY,
      gatePolicy: buildPolicyFixtureFullCoverageGatePolicy({ normal: true, texcoord: true }),
      targetTriangleCount: targets[tier],
      normalLevels: normal.levels,
      texcoordStep: texcoord.step,
    });
    return { Conservative: spec("Conservative"), Balanced: spec("Balanced"), Aggressive: spec("Aggressive") };
  };
  const draft = buildPolicyFixtureLadder(specs({ Conservative: 150, Balanced: 100, Aggressive: 60 }), { preservation: true, uv: true });
  const base = draft.basePayload;
  if (base.format !== "gltf") throw new Error("unreachable");
  const resolved = await resolveGeometryTargetsFromExactPreparation({
    runner: new ProcessingJobRunner(createGeometryPreparationOnlyTrustedWorkerEntrypoints()),
    preparationPayload: {
      format: "gltf",
      gltfJson: base.gltfJson,
      resourceMap: base.resourceMap,
      primitiveLocator: base.primitiveLocator,
      identity: draft.geometryAnalysisIdentity,
      maxTriangleCountForDeepAnalysis: base.maxTriangleCountForDeepAnalysis,
      applyAutoSafeRepairs: base.applyAutoSafeRepairs,
      ...(base.translationEligibility === undefined ? {} : { translationEligibility: base.translationEligibility }),
    },
    role: chain.context.role,
    relevance: chain.context.relevance,
    policy: chain.resolution.targetResolutionPolicy,
    timeoutMs: 30_000,
  });
  assert.equal(resolved.kind, "RESOLVED");
  if (resolved.kind !== "RESOLVED") throw new Error("unreachable");
  const target = (tier: CandidateLadderTier): number => {
    const record = resolved.recordsByTier[tier];
    assert.equal(record.resolved.kind, "TARGET_TRIANGLE_COUNT");
    return record.resolved.kind === "TARGET_TRIANGLE_COUNT" ? record.resolved.targetTriangleCount : -1;
  };
  const built = buildPolicyFixtureLadder(specs({ Conservative: target("Conservative"), Balanced: target("Balanced"), Aggressive: target("Aggressive") }), { preservation: true, uv: true });
  const fixture = { ...built, basePayload: { ...built.basePayload, expectedPreparedBasis: resolved.expectedPreparedBasis } };
  const run = await runPolicyFixtureLadder(fixture);
  return { fixture, run, records: resolved.recordsByTier };
}

void test("CB5: NAMED REGRESSION -- a TEST_ONLY recipe's candidate can no longer borrow a real D resolution's statuses: no binding can be minted for that recipe, and the real recipe's binding does not vouch for that candidate (M-EC3 / M-EC4 sensitive)", async () => {
  const chain = await staticMediumSphere();
  const testOnly = await runTestOnlyLadderAgainstRealResolution(chain);
  assert.equal(testOnly.run.result.terminatedEarly, false);
  const manifest = buildPolicyFixtureManifest(true);
  const toolchainIdentity = computeToolchainIdentity(manifest);

  for (const tier of POLICY_FIXTURE_TIERS) {
    const record = testOnly.records[tier];
    const recipe = testOnly.fixture.recipes.get(tier);
    assert.ok(recipe !== undefined);
    if (recipe === undefined) throw new Error("unreachable");
    // (1) The TEST_ONLY recipe takes the real DF-1 target, protects the same seams, uses the real NORMAL / TEXCOORD numbers -- and still cannot be bound: it
    //     was not authored from the resolution (ONE view instead of the rig's ten, loose TEST_ONLY gate limits, a TEST_ONLY thin-part policy).
    const refusal = mustRefuse(
      bindGeometryCandidateToCatalogResolution({
        catalog: CATALOG,
        resolutionRequest: chain.resolutionRequest,
        resolution: chain.resolution,
        record,
        recipe: { resolvedRecipe: recipe, toolchainIdentity, toolchainManifest: manifest, geometryAnalysisIdentity: testOnly.fixture.geometryAnalysisIdentity },
      }),
      "RECIPE_FIELD_MISMATCH",
      SIM_VALIDATION,
    );
    assert.equal(refusal.path, `${SIM_VALIDATION}.referenceViews.length`, `${tier}: the first mismatch the TEST_ONLY recipe has with the real resolution`);
  }

  // (2) The pre-CORR1 borrowing itself, replayed: the TEST_ONLY candidate, ITS OWN DF-1 record, the quantization its recipe parses to and the shipped catalog --
  //     plus the REAL recipe's binding of the real resolution (the only binding there is). The old adapter accepted this and attached the real resolution's
  //     CALIBRATED / INSUFFICIENT_EVIDENCE statuses to the TEST_ONLY candidate; the binding was proven for a DIFFERENT record, so it is refused.
  for (const tier of POLICY_FIXTURE_TIERS) {
    const entry = testOnly.run.result.tiers.find((candidate) => candidate.tier === tier);
    assert.ok(entry !== undefined);
    if (entry === undefined) throw new Error("unreachable");
    const fixtureBinding = testOnly.fixture.bindings[tier];
    const slot: GeometryCandidateSlotInput = {
      record: testOnly.records[tier],
      quantization: deriveQuantizationRequestFromPrecisionTierIntent(fixtureBinding.kind === "REQUESTED" ? fixtureBinding.intent : undefined),
      run: slotRunFromLadderTierResult(entry),
      admission: admissionFor(chain.preparedTriangleCount),
      catalogEvidence: { catalog: chain.catalog, binding: chain.tiers[tier].binding },
    };
    const outcome = assessGeometryCandidateSlotDisposition(slot);
    assert.equal(outcome.kind, "INVALID_SLOT_INPUT", `${tier}: the borrowed standing is refused, not assessed`);
    if (outcome.kind !== "INVALID_SLOT_INPUT") throw new Error("unreachable");
    assert.equal(outcome.code, "CATALOG_RECIPE_BINDING_MISMATCH");
    assert.ok(outcome.path.startsWith(`${BINDING_PATH_PREFIX}.record`), outcome.path);
    // without ANY catalog evidence the same candidate is assessed on its own measured facts (legacy behaviour), carrying no D status at all
    const own = mustAssess({ ...slot, catalogEvidence: undefined });
    assert.equal(own.evaluation.sourceEvidence.some((item) => item.source === "CATALOG_NUMBER"), false, `${tier}: no D status without a proven binding`);
  }

  // (3) Even the real DF-1 record does not rescue it: the TEST_ONLY candidate was prepared from another source identity, so the real record's basis is not its
  //     basis -- the slot is NOT_EVALUATED (a stand-down), and no catalog status is attached to it.
  for (const tier of POLICY_FIXTURE_TIERS) {
    const entry = testOnly.run.result.tiers.find((candidate) => candidate.tier === tier);
    assert.ok(entry !== undefined);
    if (entry === undefined) throw new Error("unreachable");
    const assessed = mustAssess(slotFor(chain, tier, slotRunFromLadderTierResult(entry)));
    assert.equal(assessed.evaluation.disposition, "NOT_EVALUATED", tier);
    assert.equal(assessed.evaluation.sourceEvidence.some((item) => item.source === "CATALOG_NUMBER"), false, tier);
    assert.equal(assessed.candidateLogicalOutputIdentity, null);
  }
});

void test("CB5b: a candidate of real recipe M cannot borrow the CALIBRATED standing of real recipe K -- same source, same DF-1 record, same quantization, same shape, same catalog: only the identity differs (M-EC1 sensitive)", async () => {
  const medium = await staticMediumSphere();
  const coarse = await staticCoarseSphere();
  const run = await ladderRunOf(medium);
  for (const tier of POLICY_FIXTURE_TIERS) {
    // what the OLD adapter checked is identical for the two chains ...
    assert.deepEqual(medium.tiers[tier].record, coarse.tiers[tier].record);
    assert.deepEqual(medium.tiers[tier].binding.quantization, coarse.tiers[tier].binding.quantization);
    assert.equal(medium.tiers[tier].binding.shape, coarse.tiers[tier].binding.shape);
    assert.equal(medium.catalog.catalogVersion, coarse.catalog.catalogVersion);
    // ... yet the candidate is M's, and the binding is K's.
    const borrowed = slotFor(medium, tier, ladderRunKind(run, tier), { catalogEvidence: { catalog: coarse.catalog, binding: coarse.tiers[tier].binding } });
    mustBeInvalidSlot(borrowed, "CATALOG_RECIPE_BINDING_MISMATCH", `${BINDING_PATH_PREFIX}.expectedFinalLogicalOutputIdentity`);
    // the honest pairing is assessed
    assert.equal(mustAssess(slotFor(medium, tier, ladderRunKind(run, tier))).candidateLogicalOutputIdentity, medium.tiers[tier].binding.expectedFinalLogicalOutputIdentity);
  }
});

void test("CB5c: the same borrowing is refused for the INSUFFICIENT_EVIDENCE side too -- a candidate of one UNSPECIFIED recipe is never EVIDENCE_INSUFFICIENT because ANOTHER recipe's binding said so, and never silently NOT_SUPPLIED", async () => {
  const medium = await unspecifiedMediumSphere();
  const coarse = await unspecifiedCoarseSphere();
  const run = await ladderRunOf(medium);
  for (const tier of POLICY_FIXTURE_TIERS) {
    assert.deepEqual(medium.tiers[tier].record, coarse.tiers[tier].record);
    mustBeInvalidSlot(slotFor(medium, tier, ladderRunKind(run, tier), { catalogEvidence: { catalog: coarse.catalog, binding: coarse.tiers[tier].binding } }), "CATALOG_RECIPE_BINDING_MISMATCH", `${BINDING_PATH_PREFIX}.expectedFinalLogicalOutputIdentity`);
    const honest = mustAssess(slotFor(medium, tier, ladderRunKind(run, tier)));
    assert.ok(honest.evaluation.reasonCodes.includes("CATALOG_EVIDENCE_INSUFFICIENT"), `${tier}: the HONEST pairing reports the real insufficiency`);
  }
});

void test("CB5d: a binding proven for ANOTHER tier's record, another quantization, or another catalog is refused with the path of the first difference", async () => {
  const chain = await staticMediumSphere();
  const run = await ladderRunOf(chain);
  // another tier's binding
  const crossTier = slotFor(chain, "Conservative", ladderRunKind(run, "Conservative"), { catalogEvidence: { catalog: chain.catalog, binding: chain.tiers.Balanced.binding } });
  const outcome = assessGeometryCandidateSlotDisposition(crossTier);
  assert.equal(outcome.kind, "INVALID_SLOT_INPUT");
  if (outcome.kind !== "INVALID_SLOT_INPUT") throw new Error("unreachable");
  assert.equal(outcome.code, "CATALOG_RECIPE_BINDING_MISMATCH");
  assert.ok(outcome.path.startsWith(`${BINDING_PATH_PREFIX}.record`), outcome.path);
  // another quantization request than the bound recipe's
  mustBeInvalidSlot(slotFor(chain, "Balanced", ladderRunKind(run, "Balanced"), { quantization: { position: false, normal: true, texcoord: false } }), "CATALOG_RECIPE_BINDING_MISMATCH", "quantization");
  mustBeInvalidSlot(slotFor(chain, "Balanced", ladderRunKind(run, "Balanced"), { quantization: { position: true, normal: true, texcoord: true } }), "CATALOG_RECIPE_BINDING_MISMATCH", "quantization");
  // another catalog (version / evidence digest)
  const otherCatalog = { ...chain.catalog, evidenceDigest: `${chain.catalog.evidenceDigest}-other` };
  mustBeInvalidSlot(slotFor(chain, "Balanced", ladderRunKind(run, "Balanced"), { catalogEvidence: { catalog: otherCatalog, binding: chain.tiers.Balanced.binding } }), "CATALOG_RESOLUTION_MISMATCH", "catalogEvidence.catalog");
  const otherVersion = { ...chain.catalog, catalogVersion: `${chain.catalog.catalogVersion}.x` } as unknown as GeometryPolicyCatalog;
  mustBeInvalidSlot(slotFor(chain, "Balanced", ladderRunKind(run, "Balanced"), { catalogEvidence: { catalog: otherVersion, binding: chain.tiers.Balanced.binding } }), "CATALOG_RESOLUTION_MISMATCH", "catalogEvidence.catalog");
});

// ---------------------------------------------------------------------------
// CB6: ordering -- a D status reaches the evaluator only AFTER the whole chain is proven
// ---------------------------------------------------------------------------

void test("CB6: the binding's trust is proven BEFORE anything about the candidate is read, even when the slot has no candidate (a tier that did not run)", async () => {
  const chain = await staticMediumSphere();
  const forged = { ...chain.tiers.Balanced.binding } as unknown as GeometryCatalogCandidateBinding;
  for (const run of [{ kind: "LADDER_TIER_NOT_RUN" }, { kind: "NOT_DISPATCHED" }] as const) {
    mustBeInvalidSlot(slotFor(chain, "Balanced", run, { catalogEvidence: { catalog: chain.catalog, binding: forged } }), "CATALOG_RECIPE_BINDING_MISMATCH", BINDING_PATH_PREFIX);
  }
});

void test("CB6b: a candidate that was never produced has no identity to prove and no catalog status to carry -- the slot is NOT_EVALUATED with NO catalog evidence, never EVIDENCE_INSUFFICIENT", async () => {
  const chain = await unspecifiedMediumSphere();
  const notRun = mustAssess(slotFor(chain, "Balanced", { kind: "LADDER_TIER_NOT_RUN" }));
  assert.equal(notRun.evaluation.disposition, "NOT_EVALUATED");
  assert.equal(notRun.candidateLogicalOutputIdentity, null);
  assert.equal(notRun.evaluation.sourceEvidence.some((item) => item.source === "CATALOG_NUMBER"), false, "no D status is attached to a tier that produced nothing");
  assert.equal(notRun.evaluation.reasonCodes.includes("CATALOG_EVIDENCE_INSUFFICIENT"), false);
});

void test("CB6c: the D status of a REAL candidate is read only through the proven binding -- UNSPECIFIED context: EVIDENCE_INSUFFICIENT with the real insufficient numbers; with a mismatched identity: refused, never a disposition", async () => {
  const chain = await unspecifiedMediumSphere();
  const run = await ladderRunOf(chain);
  for (const tier of POLICY_FIXTURE_TIERS) {
    const assessed = mustAssess(slotFor(chain, tier, ladderRunKind(run, tier)));
    assert.equal(assessed.evaluation.disposition, "EVIDENCE_INSUFFICIENT", tier);
    assert.ok(assessed.evaluation.sourceEvidence.some((item) => item.source === "CATALOG_NUMBER" && item.code === "INSUFFICIENT_EVIDENCE"), tier);
    assert.equal(assessed.candidateLogicalOutputIdentity, chain.tiers[tier].binding.expectedFinalLogicalOutputIdentity);
  }
});

void test("CB6d: a real calibrated candidate of a tier with NO insufficiency reports no catalog reason -- calibration is not damage and a calibrated number is not 'evidence' (STATIC_PROP / DISTANT)", async () => {
  const chain = await staticNoneSphere();
  const run = await ladderRunOf(chain);
  for (const tier of POLICY_FIXTURE_TIERS) {
    const assessed = mustAssess(slotFor(chain, tier, ladderRunKind(run, tier)));
    assert.equal(assessed.evaluation.reasonCodes.includes("CATALOG_EVIDENCE_INSUFFICIENT"), false, tier);
    assert.equal(assessed.evaluation.sourceEvidence.some((item) => item.source === "CATALOG_NUMBER"), false, tier);
  }
});

void test("CB6e: the no-transform slot binds without a recipe and is NO_REDUCTION_NEEDED with no candidate identity; the precision-only slot binds with its own final identity", async () => {
  const noTransform = await staticNoneQuad();
  const slot = slotFor(noTransform, "Conservative", { kind: "NOT_DISPATCHED" });
  const assessed = mustAssess(slot);
  assert.equal(assessed.evaluation.disposition, "NO_REDUCTION_NEEDED");
  assert.equal(assessed.candidateLogicalOutputIdentity, null);
  assert.equal(assessed.candidateTriangleCount, null);
  // a binding of another tier's shape cannot be reused for the no-transform slot
  mustBeInvalidSlot(slotFor(noTransform, "Conservative", { kind: "NOT_DISPATCHED" }, { catalogEvidence: { catalog: noTransform.catalog, binding: noTransform.tiers.Balanced.binding } }), "CATALOG_RECIPE_BINDING_MISMATCH", `${BINDING_PATH_PREFIX}.record.resolved.kind`);
});

// ---------------------------------------------------------------------------
// CB7: legacy behaviour is explicit; the pre-CORR1 shape is gone
// ---------------------------------------------------------------------------

void test("CB7: `catalogEvidence === undefined` is the legacy behaviour -- no catalog facts at all (an UNSPECIFIED candidate is NOT EVIDENCE_INSUFFICIENT without a proven binding)", async () => {
  const chain = await unspecifiedMediumSphere();
  const run = await ladderRunOf(chain);
  for (const tier of POLICY_FIXTURE_TIERS) {
    const detached = mustAssess(slotFor(chain, tier, ladderRunKind(run, tier), { catalogEvidence: undefined }));
    assert.equal(detached.evaluation.reasonCodes.includes("CATALOG_EVIDENCE_INSUFFICIENT"), false, `${tier}: no binding, no catalog standing`);
    assert.equal(detached.evaluation.sourceEvidence.some((item) => item.source === "CATALOG_NUMBER"), false, tier);
  }
});

void test("CB7b: the pre-CORR1 `{ catalog, resolution }` shape (and a missing / undefined binding) is refused as an unproven binding -- never read as 'no catalog evidence'", async () => {
  const chain = await staticMediumSphere();
  const run = await ladderRunOf(chain);
  const legacy = { catalog: chain.catalog, resolution: chain.resolution } as unknown as NonNullable<GeometryCandidateSlotInput["catalogEvidence"]>;
  mustBeInvalidSlot(slotFor(chain, "Balanced", ladderRunKind(run, "Balanced"), { catalogEvidence: legacy }), "CATALOG_RECIPE_BINDING_MISMATCH", BINDING_PATH_PREFIX);
  const missing = { catalog: chain.catalog } as unknown as NonNullable<GeometryCandidateSlotInput["catalogEvidence"]>;
  mustBeInvalidSlot(slotFor(chain, "Balanced", ladderRunKind(run, "Balanced"), { catalogEvidence: missing }), "CATALOG_RECIPE_BINDING_MISMATCH", BINDING_PATH_PREFIX);
  const undefinedBinding = { catalog: chain.catalog, binding: undefined } as unknown as NonNullable<GeometryCandidateSlotInput["catalogEvidence"]>;
  mustBeInvalidSlot(slotFor(chain, "Balanced", ladderRunKind(run, "Balanced"), { catalogEvidence: undefinedBinding }), "CATALOG_RECIPE_BINDING_MISMATCH", BINDING_PATH_PREFIX);
});

// ---------------------------------------------------------------------------
// CB8: purity, no mutation, identity neutrality
// ---------------------------------------------------------------------------

void test("CB8: binding is pure -- it neither mutates its inputs, nor depends on later mutation of them, and equal inputs give equal bindings (the resolution and record are COPIED)", async () => {
  const chain = await staticMediumSphere();
  const entry = chain.tiers.Balanced;
  const recipe = recipeInputOf(entry);
  const resolution = structuredClone(chain.resolution);
  const record = structuredClone(entry.record);
  const before = { resolution: deepDigest(resolution), record: deepDigest(record), recipe: deepDigest(recipe.resolvedRecipe), manifest: deepDigest(recipe.toolchainManifest) };

  const resolutionRequest = structuredClone(chain.resolutionRequest);
  const catalogCopy = structuredClone(CATALOG);
  const requestBefore = deepDigest(resolutionRequest);
  const catalogBefore = deepDigest(catalogCopy);
  const first = mustBind(bindGeometryCandidateToCatalogResolution({ catalog: catalogCopy, resolutionRequest, resolution, record, recipe }));
  const second = mustBind(bindGeometryCandidateToCatalogResolution({ catalog: catalogCopy, resolutionRequest, resolution, record, recipe }));
  assert.equal(deepDigest(resolutionRequest), requestBefore, "the original request was not mutated");
  assert.equal(deepDigest(catalogCopy), catalogBefore, "the supplied catalog was not mutated");
  assert.deepEqual(JSON.parse(JSON.stringify(first)), JSON.parse(JSON.stringify(second)));
  assert.notEqual(first, second, "every call mints its own object");
  assert.deepEqual({ resolution: deepDigest(resolution), record: deepDigest(record), recipe: deepDigest(recipe.resolvedRecipe), manifest: deepDigest(recipe.toolchainManifest) }, before, "no input was mutated");

  // later mutation of the caller's objects cannot change what was proven
  Reflect.set(resolution.precision.normal, "levels", 3);
  Reflect.set(resolution.tiers.Balanced, "targetError", 0.9);
  Reflect.set(record, "retentionFraction", 0.99);
  assert.deepEqual(first.resolution, chain.resolution);
  assert.deepEqual(first.record, entry.record);
});

void test("CB8b: IDENTITY NEUTRALITY -- the binding version marker is evidence only: it is in no recipe operation, no RecipeHash, no ToolchainIdentity, no LogicalOutputIdentity, and minting bindings changes none of them", async () => {
  const chain = await staticMediumSphere();
  const run = await ladderRunOf(chain);
  const marker = GEOMETRY_CATALOG_CANDIDATE_BINDING_VERSION;
  assert.equal(marker, "rsp6g.catalogCandidateBinding.v1");
  const manifestText = JSON.stringify(chain.toolchainManifest);
  assert.equal(manifestText.includes(marker), false);
  assert.equal(computeToolchainIdentity(chain.toolchainManifest), chain.toolchainIdentity);
  for (const tier of POLICY_FIXTURE_TIERS) {
    const entry = chain.tiers[tier];
    assert.notEqual(entry.built.kind, "NO_TRANSFORM_CANDIDATE");
    if (entry.built.kind === "NO_TRANSFORM_CANDIDATE" || entry.resolvedRecipe === undefined) throw new Error("unreachable");
    assert.equal(JSON.stringify(entry.built.operations).includes(marker), false, `${tier}: no operation carries the marker`);
    assert.equal(JSON.stringify(entry.built.parameters).includes(marker), false, tier);
    assert.equal(entry.resolvedRecipe.recipeHash.includes(marker), false);
    // re-resolving the very same operations after the binding exists gives the same RecipeHash
    assert.equal(resolveCatalogChainRecipe(entry.built.operations, `${chain.sourceKind.toLowerCase()}-${tier.toLowerCase()}`).recipeHash, entry.resolvedRecipe.recipeHash, tier);
    const identity = entry.binding.expectedFinalLogicalOutputIdentity;
    assert.ok(identity !== null && !identity.includes(marker));
    assert.equal(mustAssess(slotFor(chain, tier, ladderRunKind(run, tier))).candidateLogicalOutputIdentity, identity);
  }
});

void test("CB8c: assessing a slot with a binding never mutates the real run outcome, the binding or the record", async () => {
  const chain = await staticMediumSphere();
  const run = await ladderRunOf(chain);
  const entry = run.result.tiers.find((candidate) => candidate.tier === "Balanced");
  assert.ok(entry !== undefined);
  if (entry === undefined) throw new Error("unreachable");
  const before = deepDigest({ entry, binding: chain.tiers.Balanced.binding, record: chain.tiers.Balanced.record });
  mustAssess(slotFor(chain, "Balanced", slotRunFromLadderTierResult(entry)));
  mustBeInvalidSlot(slotFor(chain, "Balanced", slotRunFromLadderTierResult(entry), { catalogEvidence: { catalog: chain.catalog, binding: chain.tiers.Conservative.binding } }), "CATALOG_RECIPE_BINDING_MISMATCH", `${BINDING_PATH_PREFIX}.record.resolved.targetTriangleCount`);
  assert.equal(deepDigest({ entry, binding: chain.tiers.Balanced.binding, record: chain.tiers.Balanced.record }), before);
});

void test("CB8d: SOURCE GUARD -- the binder is pure: no clock, randomness, process, file system, network, runner / worker, storage, export, preview or project mutation; its one resolver call is the CORR2 authentication recompute, and it never selects catalog statuses or adopts anything", () => {
  const file = "geometry-candidate-catalog-binding.ts";
  const code = readFileSync(fileURLToPath(new URL(file, import.meta.url)), "utf8")
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/^\s*\/\/.*$/gm, "");
  for (const pattern of [/Math\.random/, /Date\.now/, /new Date/, /performance\.now/, /\bprocess\./, /from "node:/, /\brequire\(/, /\bfetch\(/]) assert.equal(pattern.test(code), false, `${file}: ${String(pattern)}`);
  for (const specifier of ["workspace-storage", "project-domain", "preview-babylon", "export", "desktop", "processing-jobs", "geometry-candidate-worker\\.ts", "geometry-candidate-job\\.ts", "geometry-candidate-ladder-job\\.ts", "geometry-precision-only-job\\.ts"]) {
    assert.equal(new RegExp(`from "[^"]*${specifier}[^"]*"`).test(code), false, `${file}: must not import ${specifier}`);
  }
  // RSP-6G-E CORR2: the binder AUTHENTICATES the resolution it was given by recomputing it with the pure governed resolver over the governed catalog -- that is
  // the one place `resolveGeometryPolicy` is used. It still never selects catalog numbers (active status selection is the adapter's, after both authentication
  // layers), never runs a job, and never reads the calibration tooling or the D evidence file.
  assert.equal((code.match(/\bresolveGeometryPolicy\(/g) ?? []).length, 1, `${file}: exactly one resolver call (the authentication recompute)`);
  for (const name of ["selectActiveGeometryPolicyNumbers", "startCandidateLadderJob", "startGeometryPrecisionOnlyCandidateJob", "ProcessingJobRunner"]) {
    assert.equal(new RegExp(`\\b${name}\\b`).test(code), false, `${file}: must not use ${name}`);
  }
  assert.equal(/geometry-calibration/.test(code), false, `${file}: production never imports the calibration tooling`);
  assert.equal(/calibrated-catalog-evidence|\.json["']/.test(code), false, `${file}: the D evidence JSON is never loaded`);
  assert.equal(/\b(adopt|persist|writeFile|createPreparedOutputManifest|createCanonical)\w*\(/.test(code), false, `${file}: nothing is adopted, persisted or exported`);
  assert.equal(/\.(subarray|fill|buffer)\b/.test(code), false, `${file}: candidate bytes are never touched`);
});
