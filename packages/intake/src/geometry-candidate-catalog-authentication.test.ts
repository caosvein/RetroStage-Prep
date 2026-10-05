/**
 * Test category: RSP-6G-E CORR2 -- the narrow D-catalog -> authentic-resolution AUTHORITY.
 *
 * THE DEFECT (the one blocker CORR1 left). CORR1 proves D resolution -> DF-1 -> ACTUAL recipe -> strict parse -> worker -> final LogicalOutputIdentity -> E
 * disposition, but it never proved that the supplied `GeometryPolicyResolution` is the one the GOVERNED D resolver produces for the ORIGINAL resolution request. A
 * forged resolution that copies the real catalogVersion / catalogEvidenceDigest / parameter ids / statuses, changes output-relevant values and is paired with the
 * recipe the D builder authors from IT, was therefore "consistent": CORR1's recipe proof alone accepts it (asserted below, on purpose).
 *
 * THE CHAIN. GOVERNED D CATALOG -> EXPLICIT RESOLUTION REQUEST -> PURE D RESOLVER -> AUTHENTIC D RESOLUTION -> DF-1 -> ACTUAL RECIPE -> STRICT PARSER -> REAL WORKER
 * -> FINAL LOGICAL OUTPUT IDENTITY -> E DISPOSITION. The one question CORR2 adds: "did this claimed resolution actually come from the governed D catalog for this
 * exact original resolution request?"
 *
 * CA1   catalog trust: the governed catalog (and an exact structural clone, by contract) is trusted; every other catalog is refused;
 * CA2   authentication of the real chains, and what the minted binding holds (frozen governed snapshot, frozen request copy);
 * CA3   NAMED REGRESSION 1 -- a forged RESOLUTION with a matching recipe (one output-relevant value at a time) is refused;
 * CA4   NAMED REGRESSION 2 -- a forged CATALOG (copied version / status label / evidence digest, one changed entry) is refused;
 * CA5   NAMED REGRESSION 3 -- a wrong ORIGINAL request (count, role, relevance, precision, bounds, attribute presence, missing, unrefusable) is refused;
 * CA6   the adapter: a forged catalog beside a genuine binding is refused; an exact clone is read through the binding's governed catalog;
 * CA7   an authentic INSUFFICIENT_EVIDENCE case is still EVIDENCE_INSUFFICIENT and an authentic NONE_WITH_EVIDENCE case still binds and assesses;
 * CA8   totality, purity, no mutation, minted-from-snapshot (not from the caller's objects);
 * CA9   identity neutrality: nothing authentication adds enters RecipeHash, ToolchainIdentity or LogicalOutputIdentity;
 * CA10  the authentication equality helpers and the public surface;
 * CA11  RSP-6G-E CORR3 -- the recipe's Reference View Rig must be the CANONICAL rig regenerated from the AUTHENTICATED prepared bounds (CA5c changed meaning).
 */
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import test from "node:test";
import { fileURLToPath } from "node:url";

import {
  GEOMETRY_POLICY_CATALOG_V1,
  GEOMETRY_REFERENCE_RIG_VIEW_COUNT,
  buildGeometryReferenceRig,
  buildMeshLocalPrecisionScaleEvidence,
  resolveGeometryPolicy,
  type CandidateLadderTier,
  type GeometryAssetRole,
  type GeometryPolicyCatalog,
  type GeometryPolicyResolution,
  type GeometryPolicyResolutionRequest,
  type GeometryPrecisionIntent,
  type GeometryRelevanceHint,
} from "@retrostage-prep/geometry";

import { evaluateGeometryAdmission, resolveGeometryAdmissionBoundsFromCatalog, type GeometryAdmissionDecision } from "./geometry-admission-policy.ts";
import {
  assessGeometryCandidateSlotDisposition,
  type GeometryCandidateSlotAssessment,
  type GeometryCandidateSlotInput,
  type GeometrySlotRun,
} from "./geometry-candidate-disposition-adapter.ts";
import {
  GEOMETRY_CATALOG_AUTHENTICATION_RULES,
  GEOMETRY_CATALOG_BINDING_INVALID_CODES,
  GEOMETRY_CATALOG_RESOLUTION_AUTHENTICATION_REASONS,
  authenticateGeometryPolicyResolution,
  bindGeometryCandidateToCatalogResolution,
  findGeometryCatalogBindingCatalogMismatch,
  findGovernedGeometryPolicyCatalogMismatch,
  isTrustedGeometryCatalogCandidateBinding,
  proveGeometryCandidateRecipeAgainstResolution,
  type GeometryCatalogBindingRecipeInput,
  type GeometryCatalogCandidateBinding,
  type GeometryCatalogCandidateBindingOutcome,
  type GeometryCatalogResolutionAuthenticationReason,
  type GeometryRecipeProofOutcome,
} from "./geometry-candidate-catalog-binding.ts";
import { parseCandidateLadderTierIntent } from "./geometry-candidate-ladder-recipe.ts";
import { slotRunFromLadderTierResult } from "./geometry-candidate-ladder-disposition.ts";
import { parsePrecisionOnlyTierIntent } from "./geometry-precision-only-recipe.ts";
import {
  CATALOG_CHAIN_RASTER_BUDGET,
  buildCatalogChain,
  buildForgedCatalogChainTier,
  catalogChainLadderBasePayload,
  resolveCatalogChainRecipe,
  runCatalogChainLadder,
  type CatalogChain,
  type CatalogChainLadderRun,
  type CatalogChainSourceKind,
  type ChainReferenceViewJson,
  type ForgeableData,
} from "./geometry-policy-catalog-chain-fixture.ts";

// ---------------------------------------------------------------------------
// shared plumbing
// ---------------------------------------------------------------------------

const CATALOG = GEOMETRY_POLICY_CATALOG_V1;
const IDENTITY_MATRIX = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
const AUTHENTICATION_FAILED = "CATALOG_RESOLUTION_AUTHENTICATION_FAILED" as const;

function memoized<T>(make: () => Promise<T>): () => Promise<T> {
  let cached: Promise<T> | undefined;
  return () => (cached ??= make());
}

function chainOf(role: GeometryAssetRole, relevance: GeometryRelevanceHint, precisionLevel: GeometryPrecisionIntent, source: CatalogChainSourceKind): () => Promise<CatalogChain> {
  return memoized(() => buildCatalogChain({ role, relevance, precisionLevel }, source));
}

/** STATIC_PROP / DISTANT / PRECISION_MEDIUM: simplification tiers + Stage 40 (position NONE_WITH_EVIDENCE, NORMAL + TEXCOORD quantized). */
const staticMediumSphere = chainOf("STATIC_PROP", "DISTANT", "PRECISION_MEDIUM", "SPHERE");
/** ENVIRONMENT_MODULE / DISTANT / PRECISION_MEDIUM: a QUANTIZED position step (a function of the prepared bounds) and INSUFFICIENT_EVIDENCE cells. */
const envMediumSphere = chainOf("ENVIRONMENT_MODULE", "DISTANT", "PRECISION_MEDIUM", "SPHERE");
/** UNSPECIFIED / UNSPECIFIED / PRECISION_MEDIUM: the calibration-insufficient context. */
const unspecifiedMediumSphere = chainOf("UNSPECIFIED", "UNSPECIFIED", "PRECISION_MEDIUM", "SPHERE");
/** A two-triangle source with no Stage 40: no candidate exists, so there is no recipe (a no-transform slot). */
const staticNoneQuad = chainOf("STATIC_PROP", "DISTANT", "PRECISION_NONE", "BENT_QUAD");
/** RSP-6G-E CORR3: the same two-triangle source WITH Stage 40 -- DF-1 resolves "no reduction needed", so every tier is a PRECISION-ONLY tier (its rig sits at `recipe.preservation.validation`). */
const staticMediumQuad = chainOf("STATIC_PROP", "DISTANT", "PRECISION_MEDIUM", "BENT_QUAD");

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
}

function mustBind(outcome: GeometryCatalogCandidateBindingOutcome): GeometryCatalogCandidateBinding {
  assert.equal(outcome.kind, "BOUND", JSON.stringify(outcome));
  if (outcome.kind !== "BOUND") throw new Error("unreachable");
  return outcome.binding;
}

/** The refusal is the CORR2 authentication failure with exactly this nested reason; nothing was minted. */
function mustFailAuthentication(
  outcome: GeometryCatalogCandidateBindingOutcome,
  reason: GeometryCatalogResolutionAuthenticationReason,
  path?: string | RegExp,
  innerKind?: string,
  label = "",
): Extract<GeometryCatalogCandidateBindingOutcome, { readonly kind: "INVALID_BINDING_INPUT" }> {
  assert.equal(outcome.kind, "INVALID_BINDING_INPUT", `${label}: expected an authentication refusal, got BOUND`);
  if (outcome.kind !== "INVALID_BINDING_INPUT") throw new Error("unreachable");
  assert.equal(outcome.code, AUTHENTICATION_FAILED, `${label}: ${outcome.code} at ${outcome.path}: ${outcome.reason}`);
  assert.equal(outcome.authenticationReason, reason, `${label}: ${outcome.path}: ${outcome.reason}`);
  if (typeof path === "string") assert.equal(outcome.path, path, label);
  else if (path !== undefined) assert.match(outcome.path, path, label);
  if (innerKind !== undefined) assert.equal(outcome.innerKind, innerKind, label);
  assert.ok(outcome.reason.length > 0, "a refusal always says why");
  return outcome;
}

/**
 * RSP-6G-E CORR3: the refusal is a RECIPE_FIELD_MISMATCH of the CORR1 recipe proof (the Reference View Rig is not the canonical one of the authenticated bounds),
 * naming this path. It is a BINDING failure: never an authentication failure, never a disposition, nothing was minted.
 */
function mustRefuseRecipeField(
  outcome: GeometryCatalogCandidateBindingOutcome | GeometryRecipeProofOutcome,
  path: string | RegExp,
  label = "",
): Extract<GeometryCatalogCandidateBindingOutcome, { readonly kind: "INVALID_BINDING_INPUT" }> {
  assert.notEqual(outcome.kind, "BOUND", `${label}: the binder must refuse, but it minted a binding`);
  assert.notEqual(outcome.kind, "PROVEN", `${label}: the recipe proof must refuse, but it proved the recipe`);
  assert.equal(outcome.kind, "INVALID_BINDING_INPUT", label);
  if (outcome.kind !== "INVALID_BINDING_INPUT") throw new Error("unreachable");
  assert.equal(outcome.code, "RECIPE_FIELD_MISMATCH", `${label}: ${outcome.code} at ${outcome.path}: ${outcome.reason}`);
  assert.equal(outcome.authenticationReason, undefined, `${label}: a rig mismatch is a recipe-binding refusal, not an authentication failure`);
  if (typeof path === "string") assert.equal(outcome.path, path, label);
  else assert.match(outcome.path, path, label);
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
    if (seen.has(node)) return;
    seen.add(node);
    for (const key of Object.keys(node).sort()) walk((node as Record<string, unknown>)[key], `${path}.${key}`);
  };
  walk(value, "$");
  return hash.digest("hex");
}

/** A writable deep copy of the shipped catalog, edited in place (the shipped constant is never touched). */
function forgedCatalogOf(edit: (catalog: ForgeableData<GeometryPolicyCatalog>) => void): GeometryPolicyCatalog {
  const copy = structuredClone(CATALOG) as ForgeableData<GeometryPolicyCatalog>;
  edit(copy);
  return copy;
}

function catalogEntryOf(catalog: ForgeableData<GeometryPolicyCatalog>, parameterId: string) {
  for (const family of catalog.families) {
    const entry = family.entries.find((candidate) => candidate.parameterId === parameterId);
    if (entry !== undefined) return entry;
  }
  throw new Error(`the catalog has no entry ${parameterId}`);
}

function numberIndexOf(resolution: ForgeableData<GeometryPolicyResolution>, predicate: (entry: ForgeableData<GeometryPolicyResolution>["numbers"][number]) => boolean): number {
  const index = resolution.numbers.findIndex(predicate);
  assert.ok(index >= 0, "the resolution has no number matching the forgery's precondition");
  return index;
}

function resolveFor(request: GeometryPolicyResolutionRequest, catalog: GeometryPolicyCatalog): GeometryPolicyResolution {
  const outcome = resolveGeometryPolicy(request, catalog);
  assert.equal(outcome.kind, "RESOLVED", JSON.stringify(outcome));
  if (outcome.kind !== "RESOLVED") throw new Error("unreachable");
  return outcome.resolution;
}

// ---------------------------------------------------------------------------
// CA1: catalog trust
// ---------------------------------------------------------------------------

void test("CA1: the governed catalog is trusted -- the shipped constant, a deep clone and a JSON round trip all equal the governed catalog over its COMPLETE content (an exact structural clone is accepted by contract)", async () => {
  const chain = await staticMediumSphere();
  assert.equal(findGovernedGeometryPolicyCatalogMismatch(CATALOG), undefined);
  for (const [label, copy] of [
    ["structured clone", structuredClone(CATALOG)],
    ["JSON round trip", JSON.parse(JSON.stringify(CATALOG)) as GeometryPolicyCatalog],
  ] as const) {
    assert.equal(findGovernedGeometryPolicyCatalogMismatch(copy), undefined, label);
    // an exact clone is the governed catalog by content: it binds, and the minted binding holds the GOVERNED snapshot, never the caller's clone
    const binding = mustBind(
      bindGeometryCandidateToCatalogResolution({
        catalog: copy,
        resolutionRequest: chain.resolutionRequest,
        resolution: chain.resolution,
        record: chain.tiers.Balanced.record,
        ...(chain.tiers.Balanced.recipeInput === undefined ? {} : { recipe: chain.tiers.Balanced.recipeInput }),
      }),
    );
    assert.notEqual(binding.catalog, copy, `${label}: the binding never keeps the caller's catalog object`);
    assert.equal(binding.catalog, chain.tiers.Balanced.binding.catalog, `${label}: every binding shares the one governed snapshot`);
  }
});

void test("CA1b: every other catalog is refused UNTRUSTED_CATALOG -- version, status label and evidence digest copied is NOT authority; one changed entry, an added or removed entry, a changed grid or fixture set are each refused (M-EC2-1 sensitive)", async () => {
  const chain = await staticMediumSphere();
  const entry = chain.tiers.Balanced;
  const recipe = entry.recipeInput;
  assert.ok(recipe !== undefined);
  if (recipe === undefined) throw new Error("unreachable");
  const bind = (catalog: unknown) =>
    bindGeometryCandidateToCatalogResolution({ catalog: catalog as GeometryPolicyCatalog, resolutionRequest: chain.resolutionRequest, resolution: chain.resolution, record: entry.record, recipe });

  // an entry the chain's context does not even USE: a catalog that differs only there still is not the governed catalog
  const unusedIds = new Set(chain.resolution.numbers.map((number) => number.parameterId));
  const unusedEntryId = (() => {
    for (const family of CATALOG.families) for (const candidate of family.entries) if (!unusedIds.has(candidate.parameterId) && typeof candidate.value === "number") return candidate.parameterId;
    throw new Error("every catalog entry is used by the chain");
  })();
  const usedEntryId = chain.resolution.numbers.find((number) => typeof number.value === "number")?.parameterId;
  assert.ok(usedEntryId !== undefined);
  if (usedEntryId === undefined) throw new Error("unreachable");

  const cases: readonly (readonly [string, unknown, RegExp])[] = [
    ["one UNUSED entry value changed (version / label / digest all copied)", forgedCatalogOf((c) => { const e = catalogEntryOf(c, unusedEntryId); e.value = (e.value as number) + 1; }), /^catalog\.families\[\d+\]\.entries\[\d+\]\.value$/],
    ["one USED entry value changed", forgedCatalogOf((c) => { const e = catalogEntryOf(c, usedEntryId); e.value = (e.value as number) * 2 + 1; }), /^catalog\.families\[\d+\]\.entries\[\d+\]\.value$/],
    [
      "one entry status changed",
      forgedCatalogOf((c) => { const e = catalogEntryOf(c, usedEntryId); e.status = e.status === "CALIBRATED" ? "INSUFFICIENT_EVIDENCE" : "CALIBRATED"; }),
      /^catalog\.families\[\d+\]\.entries\[\d+\]\.status$/,
    ],
    [
      "one entry derivation changed",
      forgedCatalogOf((c) => { const e = catalogEntryOf(c, usedEntryId); e.derivation = e.derivation === "DIRECT" ? "DECLARED_NOT_CALIBRATED" : "DIRECT"; }),
      /^catalog\.families\[\d+\]\.entries\[\d+\]\.derivation$/,
    ],
    ["only the evidence digest changed", forgedCatalogOf((c) => { c.evidenceDigest = `${c.evidenceDigest.slice(0, -1)}${c.evidenceDigest.endsWith("0") ? "1" : "0"}`; }), /^catalog\.evidenceDigest$/],
    ["the catalog version string changed", forgedCatalogOf((c) => { (c as { catalogVersion: string }).catalogVersion = "rsp6g.geometryPolicyCatalog.v2"; }), /^catalog\.catalogVersion$/],
    [
      "an extra entry appended to a family",
      forgedCatalogOf((c) => {
        const family = must(c.families[0], "a family");
        const first = must(family.entries[0], "an entry");
        family.entries.push({ ...first, parameterId: `${first.parameterId}.extra` });
      }),
      /^catalog\.families\[0\]\.entries\.length$/,
    ],
    ["an entry removed from a family", forgedCatalogOf((c) => { must(c.families[c.families.length - 1], "a family").entries.pop(); }), /^catalog\.families\[\d+\]\.entries\.length$/],
    ["a family removed", forgedCatalogOf((c) => { c.families.pop(); }), /^catalog\.families\.length$/],
    ["a tested-candidate grid changed", forgedCatalogOf((c) => { must(c.grids[must(Object.keys(c.grids)[0], "a grid key")], "a grid").push(12345); }), /^catalog\.grids\./],
    ["a fixture set changed", forgedCatalogOf((c) => { must(c.fixtureSets[must(Object.keys(c.fixtureSets)[0], "a fixture set key")], "a fixture set").push("forged-fixture"); }), /^catalog\.fixtureSets\./],
    ["an unknown key added at the top level", forgedCatalogOf((c) => { (c as Record<string, unknown>).extra = true; }), /^catalog\.extra$/],
    ["not an object (undefined)", undefined, /^catalog$/],
    ["not an object (null)", null, /^catalog$/],
    ["not an object (a string)", "rsp6g.geometryPolicyCatalog.v1", /^catalog$/],
  ];
  for (const [label, catalog, path] of cases) {
    // the equality helper agrees with the binder: the mismatch path is the refusal path
    const mismatch = findGovernedGeometryPolicyCatalogMismatch(catalog as GeometryPolicyCatalog);
    assert.notEqual(mismatch, undefined, label);
    const refusal = mustFailAuthentication(bind(catalog), "UNTRUSTED_CATALOG", path, undefined, label);
    assert.equal(refusal.path, mismatch, label);
  }
});

// ---------------------------------------------------------------------------
// CA2: authentication of the real chains, and what the minted binding holds
// ---------------------------------------------------------------------------

void test("CA2: every real D chain authenticates -- the resolver recomputation over the original request equals the resolution tier by tier (M-EC2-2 sensitive)", async () => {
  for (const make of [staticMediumSphere, envMediumSphere, unspecifiedMediumSphere, staticNoneQuad]) {
    const chain = await make();
    for (const tier of ["Conservative", "Balanced", "Aggressive"] as const) {
      const authentication = authenticateGeometryPolicyResolution({ catalog: CATALOG, resolutionRequest: chain.resolutionRequest, resolution: chain.resolution, record: chain.tiers[tier].record });
      assert.equal(authentication.kind, "AUTHENTIC", JSON.stringify(authentication));
      if (authentication.kind !== "AUTHENTIC") throw new Error("unreachable");
      // what authentication hands back: the governed snapshot and a frozen COPY of the request -- not the caller's objects
      assert.notEqual(authentication.catalog, CATALOG);
      assert.notEqual(authentication.resolutionRequest, chain.resolutionRequest);
      assert.deepEqual(authentication.resolutionRequest, chain.resolutionRequest);
      assert.equal(Object.isFrozen(authentication.catalog), true);
      assert.equal(Object.isFrozen(authentication.resolutionRequest), true);
      assert.equal(Object.isFrozen(authentication.resolutionRequest.preparedBounds), true);
      assert.equal(findGovernedGeometryPolicyCatalogMismatch(authentication.catalog), undefined);
    }
  }
});

void test("CA2b: authentication is a pure recomputation -- the resolver's resolution for the original request is bit-equal to the chain's, and the authentication result is not a binding (nothing trusted can come out of it)", async () => {
  const chain = await staticMediumSphere();
  const recomputed = resolveFor(chain.resolutionRequest, CATALOG);
  assert.deepEqual(JSON.parse(JSON.stringify(recomputed)), JSON.parse(JSON.stringify(chain.resolution)));
  const authentication = authenticateGeometryPolicyResolution({ catalog: CATALOG, resolutionRequest: chain.resolutionRequest, resolution: chain.resolution, record: chain.tiers.Balanced.record });
  assert.equal(authentication.kind, "AUTHENTIC");
  assert.equal(isTrustedGeometryCatalogCandidateBinding(authentication as unknown as GeometryCatalogCandidateBinding), false);
  assert.equal("binding" in authentication, false);
  assert.deepEqual([...GEOMETRY_CATALOG_RESOLUTION_AUTHENTICATION_REASONS], ["UNTRUSTED_CATALOG", "RESOLUTION_REQUEST_MISMATCH", "RESOLUTION_REFUSED", "RESOLUTION_SEMANTIC_MISMATCH"]);
  assert.equal(GEOMETRY_CATALOG_BINDING_INVALID_CODES[0], AUTHENTICATION_FAILED);
});

// ---------------------------------------------------------------------------
// CA3: NAMED REGRESSION 1 -- a forged RESOLUTION with a matching recipe
// ---------------------------------------------------------------------------

function must<T>(value: T | undefined, what: string): T {
  if (value === undefined) throw new Error(`missing ${what}`);
  return value;
}

type WritableResolution = ForgeableData<GeometryPolicyResolution>;

interface ResolutionForgery {
  readonly id: string;
  readonly description: string;
  readonly chain: () => Promise<CatalogChain>;
  readonly tier: CandidateLadderTier;
  readonly forge: (resolution: WritableResolution) => void;
  /** The path of the FIRST difference between the governed resolver's resolution and the forged one. */
  readonly path: RegExp;
}

const RESOLUTION_FORGERIES: readonly ResolutionForgery[] = [
  {
    id: "F01",
    description: "the Balanced tier's simplification targetError",
    chain: staticMediumSphere,
    tier: "Balanced",
    forge: (r) => { r.tiers.Balanced.targetError = r.tiers.Balanced.targetError * 1.5 + 0.001; },
    path: /^resolution\.tiers\.Balanced\.targetError$/,
  },
  {
    id: "F02",
    description: "a gate limit (LOST_SILHOUETTE_RATIO loosened so a damaging candidate would pass)",
    chain: staticMediumSphere,
    tier: "Balanced",
    forge: (r) => { must((r.tiers.Balanced.gateConstraints as Record<string, { limit: number } | undefined>).LOST_SILHOUETTE_RATIO, "LOST_SILHOUETTE_RATIO gate").limit = 0.9; },
    path: /^resolution\.tiers\.Balanced\.gateConstraints\.LOST_SILHOUETTE_RATIO\.limit$/,
  },
  {
    id: "F03",
    description: "the DISTANT raster size the Reference View Rig renders at",
    chain: staticMediumSphere,
    tier: "Balanced",
    forge: (r) => { r.rasterPolicy.distant.width = 64; r.rasterPolicy.distant.height = 64; },
    path: /^resolution\.rasterPolicy\.distant\.(height|width)$/,
  },
  {
    id: "F04",
    description: "the thin-part policy distance",
    chain: staticMediumSphere,
    tier: "Balanced",
    forge: (r) => { r.thinPartPolicy.thinRegionMaxDistancePixels = 8; },
    path: /^resolution\.thinPartPolicy\.thinRegionMaxDistancePixels$/,
  },
  {
    id: "F05",
    description: "the simplification border protection",
    chain: staticMediumSphere,
    tier: "Balanced",
    forge: (r) => { r.simplification.protectPrimitiveBorders = !r.simplification.protectPrimitiveBorders; },
    path: /^resolution\.simplification\.protectPrimitiveBorders$/,
  },
  {
    id: "F06",
    description: "the NORMAL quantization levels",
    chain: staticMediumSphere,
    tier: "Balanced",
    forge: (r) => {
      assert.equal(r.precision.normal.policy, "QUANTIZE");
      if (r.precision.normal.policy === "QUANTIZE") r.precision.normal.levels = 64;
    },
    path: /^resolution\.precision\.normal\.levels$/,
  },
  {
    id: "F07",
    description: "the TEXCOORD quantization step",
    chain: staticMediumSphere,
    tier: "Balanced",
    forge: (r) => {
      assert.equal(r.precision.texcoord.policy, "QUANTIZE");
      if (r.precision.texcoord.policy === "QUANTIZE") r.precision.texcoord.step = 0.01;
    },
    path: /^resolution\.precision\.texcoord\.step$/,
  },
  {
    id: "F08",
    description: "the DF-1 retention fraction (the target triangle count changes with it; the DF-1 record is re-resolved from the FORGED policy)",
    chain: staticMediumSphere,
    tier: "Balanced",
    forge: (r) => { r.targetResolutionPolicy.retentionByTier.Balanced.distant = r.targetResolutionPolicy.retentionByTier.Balanced.distant * 0.9; },
    path: /^resolution\.targetResolutionPolicy\.retentionByTier\.Balanced\.distant$/,
  },
  {
    id: "F09",
    description: "the DF-1 policy input identity (the Layer-2 homogeneity key)",
    chain: staticMediumSphere,
    tier: "Balanced",
    forge: (r) => { r.targetResolutionPolicy.policyInputIdentity = `${r.targetResolutionPolicy.policyInputIdentity}:forged`; },
    path: /^resolution\.targetResolutionPolicy\.policyInputIdentity$/,
  },
  {
    id: "F10",
    description: "the value of one emitted number (statuses and ids untouched)",
    chain: staticMediumSphere,
    tier: "Balanced",
    forge: (r) => {
      const index = numberIndexOf(r, (entry) => entry.status === "CALIBRATED" && typeof entry.value === "number");
      const entry = must(r.numbers[index], "number");
      entry.value = (entry.value as number) * 2 + 1;
    },
    path: /^resolution\.numbers\[\d+\]\.value$/,
  },
  {
    id: "F11",
    description: "the derivation of one emitted number",
    chain: staticMediumSphere,
    tier: "Balanced",
    forge: (r) => { must(r.numbers[numberIndexOf(r, (entry) => entry.derivation === "DIRECT")], "number").derivation = "DECLARED_NOT_CALIBRATED"; },
    path: /^resolution\.numbers\[\d+\]\.derivation$/,
  },
  {
    id: "F12",
    description: "a note appended",
    chain: staticMediumSphere,
    tier: "Balanced",
    forge: (r) => { r.notes.push("forged note"); },
    path: /^resolution\.notes\.length$/,
  },
  {
    id: "F13",
    description: "the catalog evidence digest the resolution claims",
    chain: staticMediumSphere,
    tier: "Balanced",
    forge: (r) => { r.catalogEvidenceDigest = `${r.catalogEvidenceDigest.slice(0, -1)}${r.catalogEvidenceDigest.endsWith("0") ? "1" : "0"}`; },
    path: /^resolution\.catalogEvidenceDigest$/,
  },
  {
    id: "F14",
    description: "the resolver version the resolution claims",
    chain: staticMediumSphere,
    tier: "Balanced",
    forge: (r) => { (r as { resolverVersion: string }).resolverVersion = "rsp6g.geometryPolicyResolver.v2"; },
    path: /^resolution\.resolverVersion$/,
  },
  {
    id: "F15",
    description: "a QUANTIZED position step (a function of the prepared bounds)",
    chain: envMediumSphere,
    tier: "Balanced",
    forge: (r) => {
      assert.equal(r.precision.position.policy, "QUANTIZE");
      if (r.precision.position.policy === "QUANTIZE") r.precision.position.step = r.precision.position.step * 2;
    },
    path: /^resolution\.precision\.position\.step$/,
  },
  {
    id: "F16",
    description: "an INSUFFICIENT_EVIDENCE status lifted to CALIBRATED (the damaging one: the candidate would stop being EVIDENCE_INSUFFICIENT)",
    chain: unspecifiedMediumSphere,
    tier: "Balanced",
    forge: (r) => { must(r.numbers[numberIndexOf(r, (entry) => entry.status === "INSUFFICIENT_EVIDENCE")], "number").status = "CALIBRATED"; },
    path: /^resolution\.numbers\[\d+\]\.status$/,
  },
  {
    id: "F17",
    description: "the same lifted status AND the insufficiency notes deleted (a forger who hides the limitation too)",
    chain: unspecifiedMediumSphere,
    tier: "Balanced",
    forge: (r) => {
      const entry = must(r.numbers[numberIndexOf(r, (candidate) => candidate.status === "INSUFFICIENT_EVIDENCE")], "number");
      entry.status = "CALIBRATED";
      r.notes = r.notes.filter((note) => !note.includes("INSUFFICIENT_EVIDENCE"));
    },
    path: /^resolution\.notes/,
  },
  {
    id: "F18",
    description: "a value of ANOTHER tier than the one being bound (the whole resolution is authenticated, not the bound tier's slice)",
    chain: staticMediumSphere,
    tier: "Balanced",
    forge: (r) => { r.tiers.Aggressive.targetError = r.tiers.Aggressive.targetError * 2 + 0.01; },
    path: /^resolution\.tiers\.Aggressive\.targetError$/,
  },
];

void test("CA3: NAMED REGRESSION 1 -- a forged RESOLUTION with the REAL catalog identity and the recipe the D builder authors from IT is accepted by CORR1's recipe proof alone and REFUSED by the CORR2 binder (RESOLUTION_SEMANTIC_MISMATCH at the first differing path; M-EC2-2 / M-EC2-3 sensitive)", async () => {
  assert.ok(RESOLUTION_FORGERIES.length >= 18);
  for (const forgery of RESOLUTION_FORGERIES) {
    const chain = await forgery.chain();
    const authenticBefore = deepDigest(chain.resolution);
    const forged = await buildForgedCatalogChainTier({ chain, tier: forgery.tier, forge: forgery.forge });
    const label = `${forgery.id} (${forgery.description})`;

    // the forgery really changed something, but kept the parameter ids (a forger copies the identity and the id list)
    assert.notEqual(deepDigest(forged.resolution), authenticBefore, label);
    assert.deepEqual(forged.resolution.numbers.map((entry) => entry.parameterId), chain.resolution.numbers.map((entry) => entry.parameterId), label);
    if (forgery.id !== "F13" && forgery.id !== "F14") {
      assert.equal(forged.resolution.catalogVersion, chain.resolution.catalogVersion, label);
      assert.equal(forged.resolution.catalogEvidenceDigest, chain.resolution.catalogEvidenceDigest, label);
      assert.equal(forged.resolution.catalogStatusLabel, chain.resolution.catalogStatusLabel, label);
    }
    // a MATCHING recipe exists (the D builder authored it from the forged resolution) ...
    assert.ok(forged.built.kind === "NO_TRANSFORM_CANDIDATE" || forged.recipeInput !== undefined, label);
    // ... and CORR1's recipe proof ALONE accepts the forged resolution: this is the exact trust gap CORR2 closes
    assert.equal(forged.corr1Proof.kind, "PROVEN", `${label}: CORR1 alone must accept it (otherwise this forgery does not exercise the gap): ${JSON.stringify(forged.corr1Proof)}`);
    // the CORR2 binder refuses it, at authentication, naming the first differing path, and mints nothing
    mustFailAuthentication(forged.bound, "RESOLUTION_SEMANTIC_MISMATCH", forgery.path, undefined, label);
    // the chain's own authentic resolution was never touched
    assert.equal(deepDigest(chain.resolution), authenticBefore, label);
  }
});

void test("CA3b: a forged resolution cannot reach a D status by any other road -- a spread of a genuine binding carrying the forged resolution is an untrusted binding, and the genuine binding of the authentic resolution still works", async () => {
  const chain = await unspecifiedMediumSphere();
  const run = await ladderRunOf(chain);
  const forged = await buildForgedCatalogChainTier({
    chain,
    tier: "Balanced",
    forge: (r) => { must(r.numbers[numberIndexOf(r, (entry) => entry.status === "INSUFFICIENT_EVIDENCE")], "number").status = "CALIBRATED"; },
  });
  assert.equal(forged.bound.kind, "INVALID_BINDING_INPUT");
  const genuine = chain.tiers.Balanced.binding;
  const grafted = { ...genuine, resolution: forged.resolution } as unknown as GeometryCatalogCandidateBinding;
  assert.equal(isTrustedGeometryCatalogCandidateBinding(grafted), false);
  mustBeInvalidSlot(slotFor(chain, "Balanced", ladderRunKind(run, "Balanced"), { catalogEvidence: { catalog: chain.catalog, binding: grafted } }), "CATALOG_RECIPE_BINDING_MISMATCH", "catalogEvidence.binding");
  // the authentic chain is unaffected: its candidate is EVIDENCE_INSUFFICIENT through its own minted binding
  const assessed = mustAssess(slotFor(chain, "Balanced", ladderRunKind(run, "Balanced")));
  assert.equal(assessed.evaluation.disposition, "EVIDENCE_INSUFFICIENT");
});

void test("CA3c: a no-transform slot (no recipe, nothing to prove against a recipe) is authenticated too -- a forged resolution cannot bind even when there is no recipe to compare", async () => {
  const chain = await staticNoneQuad();
  assert.equal(chain.tiers.Conservative.built.kind, "NO_TRANSFORM_CANDIDATE");
  const forged = await buildForgedCatalogChainTier({ chain, tier: "Conservative", forge: (r) => { r.tiers.Conservative.targetError = r.tiers.Conservative.targetError * 2 + 0.01; } });
  assert.equal(forged.corr1Proof.kind, "PROVEN", "CORR1 alone proves a no-transform slot against any resolution whose target policy it derives");
  mustFailAuthentication(forged.bound, "RESOLUTION_SEMANTIC_MISMATCH", /^resolution\.tiers\.Conservative\.targetError$/);
  // the authentic no-transform slot binds without a recipe
  assert.equal(chain.tiers.Conservative.binding.shape, "NO_TRANSFORM_CANDIDATE");
});

// ---------------------------------------------------------------------------
// CA4: NAMED REGRESSION 2 -- a forged CATALOG
// ---------------------------------------------------------------------------

void test("CA4: NAMED REGRESSION 2 -- a FORGED CATALOG (copied version / status label / evidence digest, one gate limit changed) with a resolution RECOMPUTED from it and the matching recipe is refused as UNTRUSTED_CATALOG; offered the governed catalog instead, the forged resolution is refused as a semantic mismatch (M-EC2-1 sensitive)", async () => {
  const chain = await staticMediumSphere();
  const gateEntry = must(
    chain.resolution.numbers.find((entry) => entry.parameterId.includes("gateLimit.LOST_SILHOUETTE_RATIO") && entry.parameterId.includes("Balanced") && typeof entry.value === "number"),
    "the Balanced LOST_SILHOUETTE_RATIO gate number",
  );
  const forgedCatalog = forgedCatalogOf((c) => { const entry = catalogEntryOf(c, gateEntry.parameterId); entry.value = 0.9; });
  // the forgery copies the governed catalog's identity ...
  assert.equal(forgedCatalog.catalogVersion, CATALOG.catalogVersion);
  assert.equal(forgedCatalog.statusLabel, CATALOG.statusLabel);
  assert.equal(forgedCatalog.evidenceDigest, CATALOG.evidenceDigest);
  // ... and the resolver run over it, for the SAME original request, gives a resolution that is internally consistent with the forged catalog
  const forgedResolution = resolveFor(chain.resolutionRequest, forgedCatalog);
  assert.notDeepEqual(JSON.parse(JSON.stringify(forgedResolution)), JSON.parse(JSON.stringify(chain.resolution)));
  assert.equal(forgedResolution.catalogEvidenceDigest, chain.resolution.catalogEvidenceDigest);

  const withForgedCatalog = await buildForgedCatalogChainTier({ chain, tier: "Balanced", forge: () => structuredClone(forgedResolution) as WritableResolution, catalog: forgedCatalog });
  assert.equal(withForgedCatalog.corr1Proof.kind, "PROVEN", "CORR1 alone accepts the forged catalog's resolution with its matching recipe");
  mustFailAuthentication(withForgedCatalog.bound, "UNTRUSTED_CATALOG", /^catalog\.families\[\d+\]\.entries\[\d+\]\.value$/);

  const withGovernedCatalog = await buildForgedCatalogChainTier({ chain, tier: "Balanced", forge: () => structuredClone(forgedResolution) as WritableResolution });
  // (`numbers` precedes `tiers` in the key order, so the first differing path is the emitted number; the gate limit itself differs too)
  mustFailAuthentication(withGovernedCatalog.bound, "RESOLUTION_SEMANTIC_MISMATCH", /^resolution\.numbers\[\d+\]\.value$/);
  assert.notEqual(
    must((withGovernedCatalog.resolution.tiers.Balanced.gateConstraints as Record<string, { limit: number } | undefined>).LOST_SILHOUETTE_RATIO, "gate").limit,
    must((chain.resolution.tiers.Balanced.gateConstraints as Record<string, { limit: number } | undefined>).LOST_SILHOUETTE_RATIO, "gate").limit,
  );

  // the forged catalog is never consulted for anything: the authentic chain still binds, and the shipped constant is untouched
  assert.equal(isTrustedGeometryCatalogCandidateBinding(chain.tiers.Balanced.binding), true);
  assert.equal(findGovernedGeometryPolicyCatalogMismatch(CATALOG), undefined);
});

void test("CA4b: a forged catalog that LIFTS an insufficiency (an INSUFFICIENT_EVIDENCE entry made CALIBRATED) is refused the same way -- a candidate can never be made RECOMMENDABLE by editing the catalog it is judged against", async () => {
  const chain = await unspecifiedMediumSphere();
  const insufficient = must(chain.resolution.numbers.find((entry) => entry.status === "INSUFFICIENT_EVIDENCE" && typeof entry.value === "number"), "an INSUFFICIENT_EVIDENCE number");
  const forgedCatalog = forgedCatalogOf((c) => { catalogEntryOf(c, insufficient.parameterId).status = "CALIBRATED"; });
  const forgedResolution = resolveFor(chain.resolutionRequest, forgedCatalog);
  assert.equal(forgedResolution.numbers.find((entry) => entry.parameterId === insufficient.parameterId)?.status, "CALIBRATED");
  const attempt = await buildForgedCatalogChainTier({ chain, tier: "Balanced", forge: () => structuredClone(forgedResolution) as WritableResolution, catalog: forgedCatalog });
  assert.equal(attempt.corr1Proof.kind, "PROVEN");
  mustFailAuthentication(attempt.bound, "UNTRUSTED_CATALOG", /^catalog\.families\[\d+\]\.entries\[\d+\]\.status$/);
});

// ---------------------------------------------------------------------------
// CA5: NAMED REGRESSION 3 -- the ORIGINAL request
// ---------------------------------------------------------------------------

void test("CA5: NAMED REGRESSION 3 -- a request that is not the one the resolution came from is refused: prepared triangle count (against the DF-1 record), role, relevance and precision level (against the resolution) (M-EC2-4 sensitive)", async () => {
  const chain = await staticMediumSphere();
  const entry = chain.tiers.Balanced;
  const recipe = entry.recipeInput;
  assert.ok(recipe !== undefined);
  if (recipe === undefined) throw new Error("unreachable");
  const bindWith = (resolutionRequest: unknown) =>
    bindGeometryCandidateToCatalogResolution({ catalog: CATALOG, resolutionRequest: resolutionRequest as GeometryPolicyResolutionRequest, resolution: chain.resolution, record: entry.record, recipe });

  mustFailAuthentication(bindWith({ ...chain.resolutionRequest, preparedTriangleCount: chain.resolutionRequest.preparedTriangleCount + 1 }), "RESOLUTION_REQUEST_MISMATCH", "resolutionRequest.preparedTriangleCount");
  mustFailAuthentication(bindWith({ ...chain.resolutionRequest, role: "ENVIRONMENT_MODULE" }), "RESOLUTION_REQUEST_MISMATCH", "resolutionRequest.role");
  mustFailAuthentication(bindWith({ ...chain.resolutionRequest, relevance: "CLOSE_VIEW" }), "RESOLUTION_REQUEST_MISMATCH", "resolutionRequest.relevance");
  mustFailAuthentication(bindWith({ ...chain.resolutionRequest, precisionLevel: "PRECISION_COARSE" }), "RESOLUTION_REQUEST_MISMATCH", "resolutionRequest.precisionLevel");
  // the unmodified request binds (the control)
  assert.equal(bindWith(chain.resolutionRequest).kind, "BOUND");
});

void test("CA5b: the prepared BOUNDS and the attribute presence are authenticated through their effect on the authentic resolution -- a changed position-quantizing request (bounds) and a changed attribute presence give a different governed resolution and are refused (RESOLUTION_SEMANTIC_MISMATCH)", async () => {
  const env = await envMediumSphere();
  const envEntry = env.tiers.Balanced;
  const bindEnv = (resolutionRequest: GeometryPolicyResolutionRequest) =>
    bindGeometryCandidateToCatalogResolution({ catalog: CATALOG, resolutionRequest, resolution: env.resolution, record: envEntry.record, ...(envEntry.recipeInput === undefined ? {} : { recipe: envEntry.recipeInput }) });
  const bigger = { min: [-8, -8, -8], max: [8, 8, 8] } as const;
  // the absolute position step is a fraction of the bounds' diagonal: other bounds -> another governed step
  mustFailAuthentication(bindEnv({ ...env.resolutionRequest, preparedBounds: { min: [...bigger.min], max: [...bigger.max] } }), "RESOLUTION_SEMANTIC_MISMATCH", /^resolution\.precision\.position\.step$/);
  assert.equal(bindEnv(env.resolutionRequest).kind, "BOUND");

  const chain = await staticMediumSphere();
  const entry = chain.tiers.Balanced;
  const bindStatic = (resolutionRequest: GeometryPolicyResolutionRequest) =>
    bindGeometryCandidateToCatalogResolution({ catalog: CATALOG, resolutionRequest, resolution: chain.resolution, record: entry.record, ...(entry.recipeInput === undefined ? {} : { recipe: entry.recipeInput }) });
  // NORMAL absent from the prepared primitive: the governed resolver emits no NORMAL quantization -> a different resolution
  const withoutNormal = bindStatic({ ...chain.resolutionRequest, attributePresence: { normal: false, texcoordSet0: true } });
  mustFailAuthentication(withoutNormal, "RESOLUTION_SEMANTIC_MISMATCH", /^resolution\./);
  const withoutTexcoord = bindStatic({ ...chain.resolutionRequest, attributePresence: { normal: true, texcoordSet0: false } });
  mustFailAuthentication(withoutTexcoord, "RESOLUTION_SEMANTIC_MISMATCH", /^resolution\./);
});

void test("CA5c: bounds that do not change the governed resolution (position policy NONE) still AUTHENTICATE at the resolver -- but CORR3 no longer lets them stand alone: the binder refuses the recipe's Reference View Rig against the authenticated bounds (the CORR2 'any bounds are accepted' limit is closed; M-EC3-5 sensitive)", async () => {
  const chain = await staticMediumSphere();
  assert.equal(chain.resolution.precision.position.policy, "NONE");
  const entry = chain.tiers.Balanced;
  const recipe = entry.recipeInput;
  assert.ok(recipe !== undefined);
  if (recipe === undefined) throw new Error("unreachable");
  const otherRequest = { ...chain.resolutionRequest, preparedBounds: { min: [-8, -8, -8], max: [8, 8, 8] } } as GeometryPolicyResolutionRequest;
  // Fact A (valid resolver behaviour): the OTHER bounds feed nothing into the governed resolution, so the resolver-level authentication alone cannot tell them apart ...
  const authentication = authenticateGeometryPolicyResolution({ catalog: CATALOG, resolutionRequest: otherRequest, resolution: chain.resolution, record: entry.record });
  assert.equal(authentication.kind, "AUTHENTIC", "resolver authentication alone is NOT weakened and still passes");
  // Fact B (the CORR3 arrow): ... but the recipe's rig is ALWAYS bounds-dependent, so the binder proves it against the authenticated bounds and refuses the old rig.
  const otherBounds = bindGeometryCandidateToCatalogResolution({ catalog: CATALOG, resolutionRequest: otherRequest, resolution: chain.resolution, record: entry.record, recipe });
  mustRefuseRecipeField(otherBounds, /^recipe\.simplification\.preservation\.validation\.referenceViews\[\d+\]\.clipFromPreparedPosition\[\d+\]$/, "other bounds + the old rig");
  // the control: the bounds the recipe's rig was authored from still bind
  mustBind(bindGeometryCandidateToCatalogResolution({ catalog: CATALOG, resolutionRequest: chain.resolutionRequest, resolution: chain.resolution, record: entry.record, recipe }));
});

void test("CA5d: a missing, malformed or unresolvable original request is refused as RESOLUTION_REFUSED -- never reconstructed from the resolution's outputs, never treated as 'no authentication needed'", async () => {
  const chain = await staticMediumSphere();
  const entry = chain.tiers.Balanced;
  const recipe = entry.recipeInput;
  assert.ok(recipe !== undefined);
  if (recipe === undefined) throw new Error("unreachable");
  const bindWith = (resolutionRequest: unknown) =>
    bindGeometryCandidateToCatalogResolution({ catalog: CATALOG, resolutionRequest: resolutionRequest as GeometryPolicyResolutionRequest, resolution: chain.resolution, record: entry.record, recipe });

  for (const missing of [undefined, null, "request", 7, [chain.resolutionRequest]]) {
    mustFailAuthentication(bindWith(missing), "RESOLUTION_REFUSED", "resolutionRequest", "REQUEST_NOT_AN_OBJECT", `request=${JSON.stringify(missing)}`);
  }
  // the governed resolver refuses these requests; its own code is carried as the inner kind, and no resolution is fabricated
  mustFailAuthentication(bindWith({ ...chain.resolutionRequest, preparedBounds: { min: [1, 1, 1], max: [0, 0, 0] } }), "RESOLUTION_REFUSED", "resolutionRequest", "INVALID_BOUNDS");
  mustFailAuthentication(bindWith({ ...chain.resolutionRequest, attributePresence: { normal: "yes", texcoordSet0: true } }), "RESOLUTION_REFUSED", "resolutionRequest", "INVALID_ATTRIBUTE_PRESENCE");
  mustFailAuthentication(bindWith({ ...chain.resolutionRequest, preparedBounds: undefined }), "RESOLUTION_REFUSED", "resolutionRequest", "INVALID_BOUNDS");
});

// ---------------------------------------------------------------------------
// CA6: the adapter
// ---------------------------------------------------------------------------

void test("CA6: the adapter refuses a catalog that is not the binding's governed catalog -- version / status label / evidence digest copied with one status lifted, a changed value, a missing or malformed catalog are each CATALOG_RESOLUTION_MISMATCH at catalogEvidence.catalog, never a disposition (M-EC2-5 / M-EC7 sensitive)", async () => {
  const chain = await unspecifiedMediumSphere();
  const run = await ladderRunOf(chain);
  const binding = chain.tiers.Balanced.binding;
  const insufficient = must(chain.resolution.numbers.find((entry) => entry.status === "INSUFFICIENT_EVIDENCE" && typeof entry.value === "number"), "an INSUFFICIENT_EVIDENCE number");

  const lifted = forgedCatalogOf((c) => { catalogEntryOf(c, insufficient.parameterId).status = "CALIBRATED"; });
  assert.equal(lifted.evidenceDigest, CATALOG.evidenceDigest);
  const changed = forgedCatalogOf((c) => { const e = catalogEntryOf(c, insufficient.parameterId); e.value = (e.value as number) + 1; });
  const cases: readonly (readonly [string, unknown])[] = [
    ["a status lifted INSUFFICIENT_EVIDENCE -> CALIBRATED", lifted],
    ["a value changed", changed],
    ["undefined", undefined],
    ["null", null],
    ["an empty object", {}],
    ["a string", "rsp6g.geometryPolicyCatalog.v1"],
  ];
  for (const [label, catalog] of cases) {
    mustBeInvalidSlot(slotFor(chain, "Balanced", ladderRunKind(run, "Balanced"), { catalogEvidence: { catalog: catalog as GeometryPolicyCatalog, binding } }), "CATALOG_RESOLUTION_MISMATCH", "catalogEvidence.catalog");
    void label;
  }
  // the control: the governed catalog beside the genuine binding is EVIDENCE_INSUFFICIENT (the insufficiency is never liftable through the catalog argument)
  assert.equal(mustAssess(slotFor(chain, "Balanced", ladderRunKind(run, "Balanced"))).evaluation.disposition, "EVIDENCE_INSUFFICIENT");
});

void test("CA6b: an exact structural clone of the catalog beside a genuine binding is the governed catalog by content -- accepted by contract, and the statuses are read from the binding's governed snapshot, so the assessment equals the one made with the shipped object", async () => {
  const chain = await staticMediumSphere();
  const run = await ladderRunOf(chain);
  const reference = mustAssess(slotFor(chain, "Balanced", ladderRunKind(run, "Balanced")));
  for (const clone of [structuredClone(CATALOG), JSON.parse(JSON.stringify(CATALOG)) as GeometryPolicyCatalog]) {
    assert.notEqual(clone, CATALOG);
    const viaClone = mustAssess(slotFor(chain, "Balanced", ladderRunKind(run, "Balanced"), { catalogEvidence: { catalog: clone, binding: chain.tiers.Balanced.binding } }));
    assert.deepEqual(JSON.parse(JSON.stringify(viaClone)), JSON.parse(JSON.stringify(reference)));
  }
});

void test("CA6c: the catalog equality is checked BEFORE any D status is selected -- a refused catalog leaves no catalog evidence, and an adapter slot without catalog evidence (legacy) reads no D status at all", async () => {
  const chain = await unspecifiedMediumSphere();
  const run = await ladderRunOf(chain);
  const lifted = forgedCatalogOf((c) => { catalogEntryOf(c, must(chain.resolution.numbers.find((entry) => entry.status === "INSUFFICIENT_EVIDENCE"), "number").parameterId).status = "CALIBRATED"; });
  const outcome = assessGeometryCandidateSlotDisposition(slotFor(chain, "Balanced", ladderRunKind(run, "Balanced"), { catalogEvidence: { catalog: lifted, binding: chain.tiers.Balanced.binding } }));
  assert.equal(outcome.kind, "INVALID_SLOT_INPUT");
  // legacy: no catalogEvidence at all keeps the CORR1 behaviour -- no D status, no authentication, and never EVIDENCE_INSUFFICIENT
  const legacy = mustAssess(slotFor(chain, "Balanced", ladderRunKind(run, "Balanced"), { catalogEvidence: undefined }));
  assert.notEqual(legacy.evaluation.disposition, "EVIDENCE_INSUFFICIENT");
  assert.equal(legacy.evaluation.sourceEvidence.some((item) => item.source === "CATALOG_NUMBER"), false);
});

// ---------------------------------------------------------------------------
// CA7: authentic INSUFFICIENT_EVIDENCE and NONE_WITH_EVIDENCE keep their meaning
// ---------------------------------------------------------------------------

void test("CA7: an AUTHENTIC INSUFFICIENT_EVIDENCE case still gives EVIDENCE_INSUFFICIENT through the whole chain (authentication does not turn calibration insufficiency into an invalid input, and it is not an authentication failure)", async () => {
  const chain = await unspecifiedMediumSphere();
  const run = await ladderRunOf(chain);
  assert.ok(chain.resolution.numbers.some((entry) => entry.status === "INSUFFICIENT_EVIDENCE"));
  for (const tier of ["Conservative", "Balanced", "Aggressive"] as const) {
    const binding = chain.tiers[tier].binding;
    assert.equal(isTrustedGeometryCatalogCandidateBinding(binding), true);
    const assessed = mustAssess(slotFor(chain, tier, ladderRunKind(run, tier)));
    assert.equal(assessed.evaluation.disposition, "EVIDENCE_INSUFFICIENT", tier);
    assert.equal(assessed.evaluation.sourceEvidence.some((item) => item.source === "CATALOG_NUMBER"), true, tier);
  }
});

void test("CA7b: an AUTHENTIC NONE_WITH_EVIDENCE case stays valid -- it binds, authenticates and assesses, and it is neither refused nor EVIDENCE_INSUFFICIENT for being 'none'", async () => {
  const chain = await staticMediumSphere();
  const run = await ladderRunOf(chain);
  assert.ok(chain.resolution.numbers.some((entry) => entry.status === "NONE_WITH_EVIDENCE"), "the STATIC_PROP / PRECISION_MEDIUM position cell is NONE_WITH_EVIDENCE");
  // authentic and bound: the binding holds the NONE_WITH_EVIDENCE number as the resolver produced it
  const binding = chain.tiers.Balanced.binding;
  assert.equal(isTrustedGeometryCatalogCandidateBinding(binding), true);
  assert.ok(binding.resolution.numbers.some((entry) => entry.status === "NONE_WITH_EVIDENCE"));
  const assessed = mustAssess(slotFor(chain, "Balanced", ladderRunKind(run, "Balanced")));
  // 'none, with evidence' is a measured answer, not missing evidence: it is no catalog insufficiency, and it is not refused
  assert.notEqual(assessed.evaluation.disposition, "EVIDENCE_INSUFFICIENT");
  assert.equal(assessed.evaluation.reasonCodes.includes("CATALOG_EVIDENCE_INSUFFICIENT"), false);
});

// ---------------------------------------------------------------------------
// CA8: minted from the snapshot, totality, purity, no mutation
// ---------------------------------------------------------------------------

void test("CA8: the minted binding holds the governed snapshot and a frozen COPY of the request -- never the caller's objects; the caller mutating its own catalog / request afterwards cannot change what was proven (M-EC2-6 sensitive)", async () => {
  const chain = await staticMediumSphere();
  const entry = chain.tiers.Balanced;
  const recipe = must(entry.recipeInput, "recipe");
  const catalogCopy = structuredClone(CATALOG);
  const requestCopy = structuredClone(chain.resolutionRequest);
  const binding = mustBind(bindGeometryCandidateToCatalogResolution({ catalog: catalogCopy, resolutionRequest: requestCopy, resolution: chain.resolution, record: entry.record, recipe }));

  assert.notEqual(binding.catalog, catalogCopy);
  assert.notEqual(binding.resolutionRequest, requestCopy);
  assert.equal(Object.isFrozen(binding.catalog), true);
  assert.equal(Object.isFrozen(binding.resolutionRequest), true);
  assert.deepEqual(binding.authentication, { catalogRule: GEOMETRY_CATALOG_AUTHENTICATION_RULES.catalog, resolutionRule: GEOMETRY_CATALOG_AUTHENTICATION_RULES.resolution });
  const requestBefore = deepDigest(binding.resolutionRequest);
  const catalogBefore = deepDigest(binding.catalog);

  // the caller edits its own objects afterwards
  Reflect.set(requestCopy, "preparedTriangleCount", 1);
  Reflect.set(requestCopy.preparedBounds.max, 0, 99);
  const family = must(catalogCopy.families[0], "a family");
  Reflect.set(must(family.entries[0], "an entry"), "value", 123456);

  assert.equal(deepDigest(binding.resolutionRequest), requestBefore, "the request copy is the binding's own");
  assert.equal(deepDigest(binding.catalog), catalogBefore, "the catalog snapshot is the module's own");
  assert.equal(findGovernedGeometryPolicyCatalogMismatch(binding.catalog), undefined);
  assert.notEqual(findGovernedGeometryPolicyCatalogMismatch(catalogCopy), undefined, "the caller's edited catalog is now a different catalog");
  // the binding still works beside the governed catalog
  assert.equal(isTrustedGeometryCatalogCandidateBinding(binding), true);
});

void test("CA8b: authentication is TOTAL -- a throwing accessor, null / wrong-typed resolution, record or catalog is a REFUSAL (RESOLUTION_REFUSED / AUTHENTICATION_INPUT_UNREADABLE), never an exception and never a binding", async () => {
  const chain = await staticMediumSphere();
  const entry = chain.tiers.Balanced;
  const recipe = must(entry.recipeInput, "recipe");
  const hostile = (): never => { throw new Error("hostile accessor"); };
  const throwingRequest = Object.defineProperty({}, "role", { get: hostile, enumerable: true }) as unknown as GeometryPolicyResolutionRequest;
  const throwingCatalog = Object.defineProperty({}, "catalogVersion", { get: hostile, enumerable: true }) as unknown as GeometryPolicyCatalog;
  const throwingResolution = Object.defineProperty({}, "role", { get: hostile, enumerable: true }) as unknown as GeometryPolicyResolution;

  const attempts: readonly (readonly [string, () => GeometryCatalogCandidateBindingOutcome])[] = [
    ["a request with a throwing accessor", () => bindGeometryCandidateToCatalogResolution({ catalog: CATALOG, resolutionRequest: throwingRequest, resolution: chain.resolution, record: entry.record, recipe })],
    ["a catalog with a throwing accessor", () => bindGeometryCandidateToCatalogResolution({ catalog: throwingCatalog, resolutionRequest: chain.resolutionRequest, resolution: chain.resolution, record: entry.record, recipe })],
    ["a resolution with a throwing accessor", () => bindGeometryCandidateToCatalogResolution({ catalog: CATALOG, resolutionRequest: chain.resolutionRequest, resolution: throwingResolution, record: entry.record, recipe })],
    ["a null resolution", () => bindGeometryCandidateToCatalogResolution({ catalog: CATALOG, resolutionRequest: chain.resolutionRequest, resolution: null as unknown as GeometryPolicyResolution, record: entry.record, recipe })],
    ["a null record", () => bindGeometryCandidateToCatalogResolution({ catalog: CATALOG, resolutionRequest: chain.resolutionRequest, resolution: chain.resolution, record: null as never, recipe })],
  ];
  for (const [label, attempt] of attempts) {
    let outcome: GeometryCatalogCandidateBindingOutcome | undefined;
    assert.doesNotThrow(() => { outcome = attempt(); }, label);
    if (outcome === undefined) throw new Error("unreachable");
    mustFailAuthentication(outcome, "RESOLUTION_REFUSED", undefined, "AUTHENTICATION_INPUT_UNREADABLE", label);
  }
});

void test("CA8c: authentication and binding mutate nothing -- the shipped catalog, the resolution, the record and the original request have the same digest after a successful bind, a refused forgery and a refused catalog", async () => {
  const chain = await staticMediumSphere();
  const entry = chain.tiers.Balanced;
  const recipe = must(entry.recipeInput, "recipe");
  const before = { catalog: deepDigest(CATALOG), resolution: deepDigest(chain.resolution), record: deepDigest(entry.record), request: deepDigest(chain.resolutionRequest), recipe: deepDigest(recipe.resolvedRecipe) };
  const forged = await buildForgedCatalogChainTier({ chain, tier: "Balanced", forge: (r) => { r.tiers.Balanced.targetError = r.tiers.Balanced.targetError * 2 + 0.01; } });
  assert.equal(forged.bound.kind, "INVALID_BINDING_INPUT");
  mustBind(bindGeometryCandidateToCatalogResolution({ catalog: CATALOG, resolutionRequest: chain.resolutionRequest, resolution: chain.resolution, record: entry.record, recipe }));
  const refusedCatalog = bindGeometryCandidateToCatalogResolution({ catalog: forgedCatalogOf((c) => { c.evidenceDigest = "0".repeat(64); }), resolutionRequest: chain.resolutionRequest, resolution: chain.resolution, record: entry.record, recipe });
  mustFailAuthentication(refusedCatalog, "UNTRUSTED_CATALOG", "catalog.evidenceDigest");
  assert.deepEqual({ catalog: deepDigest(CATALOG), resolution: deepDigest(chain.resolution), record: deepDigest(entry.record), request: deepDigest(chain.resolutionRequest), recipe: deepDigest(recipe.resolvedRecipe) }, before);
});

void test("CA8d: the order is the contract -- an untrusted catalog is reported before the request is even read, and a request mismatch before the resolver runs, and an authentic resolution is reached by the CORR1 recipe proof only AFTER authentication", async () => {
  const chain = await staticMediumSphere();
  const entry = chain.tiers.Balanced;
  const recipe = must(entry.recipeInput, "recipe");
  const forgedCatalog = forgedCatalogOf((c) => { c.evidenceDigest = "f".repeat(64); });
  // untrusted catalog AND a missing request: the catalog is reported first
  mustFailAuthentication(
    bindGeometryCandidateToCatalogResolution({ catalog: forgedCatalog, resolutionRequest: undefined as unknown as GeometryPolicyResolutionRequest, resolution: chain.resolution, record: entry.record, recipe }),
    "UNTRUSTED_CATALOG",
  );
  // request mismatch AND a forged resolution: the request is reported first
  const forged = structuredClone(chain.resolution) as WritableResolution;
  forged.tiers.Balanced.targetError = forged.tiers.Balanced.targetError * 2 + 0.01;
  mustFailAuthentication(
    bindGeometryCandidateToCatalogResolution({ catalog: CATALOG, resolutionRequest: { ...chain.resolutionRequest, role: "ENVIRONMENT_MODULE" }, resolution: forged, record: entry.record, recipe }),
    "RESOLUTION_REQUEST_MISMATCH",
    "resolutionRequest.role",
  );
  // forged resolution AND a wrong recipe: authentication is reported first (the recipe is never compared against an unauthentic resolution)
  const wrongRecipe = must(chain.tiers.Conservative.recipeInput, "recipe");
  mustFailAuthentication(
    bindGeometryCandidateToCatalogResolution({ catalog: CATALOG, resolutionRequest: chain.resolutionRequest, resolution: forged, record: entry.record, recipe: wrongRecipe }),
    "RESOLUTION_SEMANTIC_MISMATCH",
  );
  // and with an AUTHENTIC resolution the same wrong recipe is a CORR1 recipe refusal, not an authentication failure
  const recipeRefusal = bindGeometryCandidateToCatalogResolution({ catalog: CATALOG, resolutionRequest: chain.resolutionRequest, resolution: chain.resolution, record: entry.record, recipe: wrongRecipe });
  assert.equal(recipeRefusal.kind, "INVALID_BINDING_INPUT");
  if (recipeRefusal.kind === "INVALID_BINDING_INPUT") assert.notEqual(recipeRefusal.code, AUTHENTICATION_FAILED);
  // the CORR1 proof ALONE (module-only) is what the binder runs second; it is not on the package surface
  assert.equal(proveGeometryCandidateRecipeAgainstResolution({ resolution: chain.resolution, record: entry.record, preparedBounds: chain.preparedBounds, recipe }).kind, "PROVEN");
});

// ---------------------------------------------------------------------------
// CA9: identity neutrality
// ---------------------------------------------------------------------------

void test("CA9: IDENTITY NEUTRALITY -- nothing authentication adds (the rule strings, the governed snapshot, the request copy) is in any recipe operation, RecipeHash, ToolchainIdentity or LogicalOutputIdentity, and authenticating or refusing changes none of them", async () => {
  const chain = await staticMediumSphere();
  const run = await ladderRunOf(chain);
  const markers = [GEOMETRY_CATALOG_AUTHENTICATION_RULES.catalog, GEOMETRY_CATALOG_AUTHENTICATION_RULES.resolution, "authentication", "resolutionRequest"];
  const manifestText = JSON.stringify(chain.toolchainManifest);
  const toolchainBefore = chain.toolchainIdentity;
  for (const marker of markers) assert.equal(manifestText.includes(marker), false, `manifest must not carry ${marker}`);

  const forged = await buildForgedCatalogChainTier({ chain, tier: "Balanced", forge: (r) => { r.thinPartPolicy.thinRegionMaxDistancePixels = 8; } });
  assert.equal(forged.bound.kind, "INVALID_BINDING_INPUT");

  for (const tier of ["Conservative", "Balanced", "Aggressive"] as const) {
    const entry = chain.tiers[tier];
    assert.notEqual(entry.built.kind, "NO_TRANSFORM_CANDIDATE");
    if (entry.built.kind === "NO_TRANSFORM_CANDIDATE" || entry.resolvedRecipe === undefined) throw new Error("unreachable");
    const operationsBefore = deepDigest(entry.built.operations);
    const authentication = authenticateGeometryPolicyResolution({ catalog: CATALOG, resolutionRequest: chain.resolutionRequest, resolution: chain.resolution, record: entry.record });
    assert.equal(authentication.kind, "AUTHENTIC");
    for (const marker of markers) {
      assert.equal(JSON.stringify(entry.built.operations).includes(marker), false, `${tier}: no operation carries ${marker}`);
      assert.equal(JSON.stringify(entry.built.parameters).includes(marker), false, `${tier}: no parameter carries ${marker}`);
      assert.equal(entry.resolvedRecipe.recipeHash.includes(marker), false, tier);
    }
    // re-resolving the very same operations after authentication gives the same RecipeHash; the operations themselves are untouched
    assert.equal(deepDigest(entry.built.operations), operationsBefore, tier);
    assert.equal(resolveCatalogChainRecipe(entry.built.operations, `${chain.sourceKind.toLowerCase()}-${tier.toLowerCase()}`).recipeHash, entry.resolvedRecipe.recipeHash, tier);
    const identity = entry.binding.expectedFinalLogicalOutputIdentity;
    assert.ok(identity !== null);
    if (identity === null) throw new Error("unreachable");
    for (const marker of markers) assert.equal(identity.includes(marker), false, tier);
    // the REAL candidate's own LogicalOutputIdentity equals the bound expectation (authentication changed no output identity)
    assert.equal(mustAssess(slotFor(chain, tier, ladderRunKind(run, tier))).candidateLogicalOutputIdentity, identity, tier);
  }
  assert.equal(chain.toolchainIdentity, toolchainBefore);
});

// ---------------------------------------------------------------------------
// CA10: the equality helpers and the public surface
// ---------------------------------------------------------------------------

function reverseKeys(value: unknown): unknown {
  if (Array.isArray(value)) return value.map((entry: unknown) => reverseKeys(entry));
  if (typeof value === "object" && value !== null) {
    const out: Record<string, unknown> = {};
    for (const key of Object.keys(value).reverse()) out[key] = reverseKeys((value as Record<string, unknown>)[key]);
    return out;
  }
  return value;
}

void test("CA10: the authentication equality is exact structural equality of plain data -- key order is irrelevant, an `undefined` value is an absent key, a number differing by one ULP, an extra key, a reordered array or a changed string is a mismatch (no epsilon, no canonicalization beyond that)", async () => {
  const chain = await staticMediumSphere();
  assert.equal(findGovernedGeometryPolicyCatalogMismatch(reverseKeys(CATALOG) as GeometryPolicyCatalog), undefined, "key order is irrelevant");
  assert.equal(findGovernedGeometryPolicyCatalogMismatch({ ...structuredClone(CATALOG), extraUndefined: undefined } as unknown as GeometryPolicyCatalog), undefined, "an undefined value is an absent key");
  const oneUlp = forgedCatalogOf((c) => { const e = must(c.families[0]?.entries.find((entry) => typeof entry.value === "number" && entry.value !== 0), "a numeric entry"); e.value = (e.value as number) * (1 + Number.EPSILON); });
  assert.match(must(findGovernedGeometryPolicyCatalogMismatch(oneUlp), "a mismatch"), /^catalog\.families\[0\]\.entries\[\d+\]\.value$/);
  const reordered = forgedCatalogOf((c) => { const first = must(c.families[0], "family"); const second = must(c.families[1], "family"); c.families[0] = second; c.families[1] = first; });
  assert.notEqual(findGovernedGeometryPolicyCatalogMismatch(reordered), undefined);
  assert.notEqual(findGovernedGeometryPolicyCatalogMismatch(forgedCatalogOf((c) => { c.statusLabel = "FORGED" as never; })), undefined);

  const binding = chain.tiers.Balanced.binding;
  assert.equal(findGeometryCatalogBindingCatalogMismatch(binding, CATALOG), undefined);
  assert.equal(findGeometryCatalogBindingCatalogMismatch(binding, binding.catalog), undefined, "identity fast path");
  assert.equal(findGeometryCatalogBindingCatalogMismatch(binding, structuredClone(CATALOG)), undefined);
  assert.match(must(findGeometryCatalogBindingCatalogMismatch(binding, oneUlp), "a mismatch"), /^catalog\./);
  assert.notEqual(findGeometryCatalogBindingCatalogMismatch(binding, undefined as unknown as GeometryPolicyCatalog), undefined);
});

void test("CA10b: the public surface -- the package index exports the authentication and the catalog-equality helpers but NOT the CORR1 recipe proof (which would mint nothing, yet stays module-only); the Layer-1 evaluator, the suggestion and the status selector never call the resolver", () => {
  const intakeIndex = readFileSync(fileURLToPath(new URL("index.ts", import.meta.url)), "utf8");
  for (const name of ["authenticateGeometryPolicyResolution", "findGovernedGeometryPolicyCatalogMismatch", "findGeometryCatalogBindingCatalogMismatch", "GEOMETRY_CATALOG_AUTHENTICATION_RULES", "GEOMETRY_CATALOG_RESOLUTION_AUTHENTICATION_REASONS", "bindGeometryCandidateToCatalogResolution"]) {
    assert.equal(new RegExp(`\\b${name}\\b`).test(intakeIndex), true, `index.ts must export ${name}`);
  }
  assert.equal(/proveGeometryCandidateRecipeAgainstResolution/.test(intakeIndex), false, "the recipe proof alone is not on the package surface");
  for (const file of ["geometry-candidate-disposition.ts", "geometry-candidate-suggestion.ts", "geometry-candidate-catalog-evidence.ts"]) {
    const code = readFileSync(fileURLToPath(new URL(`../../geometry/src/${file}`, import.meta.url)), "utf8")
      .replace(/\/\*[\s\S]*?\*\//g, "")
      .replace(/^\s*\/\/.*$/gm, "");
    assert.equal(/\bresolveGeometryPolicy\b/.test(code), false, `${file}: the pure Layer-1 / Layer-2 code never resolves a policy (authentication lives in the intake binder)`);
  }
});

void test("CA10c: the governed authority is a snapshot taken at module load -- editing the SHIPPED catalog constant afterwards does not change what is governed: the edited constant is itself refused (and the edit is restored)", async () => {
  const chain = await staticMediumSphere();
  const entry = chain.tiers.Balanced;
  const recipe = must(entry.recipeInput, "recipe");
  const family = must(CATALOG.families[0], "a family");
  const target = must(family.entries.find((candidate) => typeof candidate.value === "number" && candidate.value !== 0), "a numeric entry");
  const original = target.value;
  try {
    Reflect.set(target, "value", (original as number) + 1);
    mustFailAuthentication(
      bindGeometryCandidateToCatalogResolution({ catalog: CATALOG, resolutionRequest: chain.resolutionRequest, resolution: chain.resolution, record: entry.record, recipe }),
      "UNTRUSTED_CATALOG",
      /^catalog\.families\[0\]\.entries\[\d+\]\.value$/,
    );
  } finally {
    Reflect.set(target, "value", original);
  }
  assert.equal(findGovernedGeometryPolicyCatalogMismatch(CATALOG), undefined, "restored");
  assert.equal(bindGeometryCandidateToCatalogResolution({ catalog: CATALOG, resolutionRequest: chain.resolutionRequest, resolution: chain.resolution, record: entry.record, recipe }).kind, "BOUND");
});

// ---------------------------------------------------------------------------
// CA11: RSP-6G-E CORR3 -- the Reference View Rig is bound to the AUTHENTICATED prepared bounds
//
// THE DEFECT (the CORR2 review finding). The binder proved only the reference-view COUNT and every view's raster width / height. It did NOT prove the view ids or
// the 16-element `clipFromPreparedPosition` of any view, so a recipe with arbitrary or non-canonical matrices could still borrow a governed D calibration standing
// (and CA5c pinned that, for a NONE position policy, any bounds authenticated). The reference matrices are PRESERVATION EVIDENCE: they decide what the gates measure.
//
// THE ARROW CORR3 ADDS. AUTHENTICATED `resolutionRequest.preparedBounds` -> CANONICAL RIG (the existing `buildGeometryReferenceRig`) -> the recipe's `referenceViews`,
// compared with exact equality (view ids, 16 matrix elements per view, raster size, count, canonical order). A NONE position policy does not exempt it.
// ---------------------------------------------------------------------------

const SIM_RIG_VIEWS = "recipe.simplification.preservation.validation.referenceViews";
const PRECISION_ONLY_RIG_VIEWS = "recipe.preservation.validation.referenceViews";
const SIM_RIG_VIEW_MATRIX = /^recipe\.simplification\.preservation\.validation\.referenceViews\[\d+\]\.clipFromPreparedPosition\[\d+\]$/;
const BIGGER_BOUNDS = { min: [-8, -8, -8], max: [8, 8, 8] } as const;
const SHIFTED_BOUNDS = { min: [-1, -2, -2], max: [3, 2, 2] } as const;
const TIERS = ["Conservative", "Balanced", "Aggressive"] as const;

interface RigScenario {
  readonly label: string;
  readonly chain: () => Promise<CatalogChain>;
  readonly tier: CandidateLadderTier;
}

/** One real chain per tier shape: a simplification tier under a NONE position policy, one under a QUANTIZE position policy, and a precision-only tier. */
const RIG_SCENARIOS: readonly RigScenario[] = [
  { label: "STATIC_PROP sphere, simplification tier, position NONE", chain: staticMediumSphere, tier: "Balanced" },
  { label: "ENVIRONMENT_MODULE sphere, simplification tier, position QUANTIZE", chain: envMediumSphere, tier: "Aggressive" },
  { label: "STATIC_PROP quad, precision-only tier", chain: staticMediumQuad, tier: "Conservative" },
];

function rigViewsPathOf(chain: CatalogChain, tier: CandidateLadderTier): string {
  const { kind } = chain.tiers[tier].built;
  assert.ok(kind === "SIMPLIFICATION_TIER" || kind === "PRECISION_ONLY_TIER", `${tier} must carry a recipe`);
  return kind === "SIMPLIFICATION_TIER" ? SIM_RIG_VIEWS : PRECISION_ONLY_RIG_VIEWS;
}

/** What the EXISTING strict parser says about a recipe (the binder is the guard only where the parser accepts it). */
function parserKindOf(builtKind: string, recipe: GeometryCatalogBindingRecipeInput): string {
  return builtKind === "SIMPLIFICATION_TIER" ? parseCandidateLadderTierIntent(recipe).kind : parsePrecisionOnlyTierIntent(recipe).kind;
}

/** The reference views exactly as the existing strict parser reads them out of the tier's recipe. */
function parsedReferenceViewsOf(chain: CatalogChain, tier: CandidateLadderTier): readonly unknown[] {
  const entry = chain.tiers[tier];
  const recipe = must(entry.recipeInput, "recipe");
  if (entry.built.kind === "SIMPLIFICATION_TIER") {
    const parsed = parseCandidateLadderTierIntent(recipe);
    assert.equal(parsed.kind, "PARSED");
    if (parsed.kind !== "PARSED") throw new Error("unreachable");
    return must(parsed.tierIntent.preservationValidation, "preservation validation").referenceViews;
  }
  const parsed = parsePrecisionOnlyTierIntent(recipe);
  assert.equal(parsed.kind, "PARSED");
  if (parsed.kind !== "PARSED") throw new Error("unreachable");
  return must(parsed.tierIntent.preservationValidation, "preservation validation").referenceViews;
}

function viewAt(views: ChainReferenceViewJson[], index: number): ChainReferenceViewJson {
  return must(views[index], `reference view ${String(index)}`);
}

function firstIndexWhere(values: readonly number[], predicate: (value: number) => boolean): number {
  const index = values.findIndex(predicate);
  assert.ok(index >= 0, "the matrix has no element for this tamper");
  return index;
}

/** The next representable number AWAY from zero's side of `value` by a relative factor of epsilon (a representable, finite change; never NaN / Infinity). */
function nudge(value: number): number {
  const changed = value === 0 ? Number.MIN_VALUE : value * (1 + Number.EPSILON);
  assert.notEqual(changed, value);
  assert.ok(Number.isFinite(changed));
  return changed;
}

/** A reordering is refused at VIEW 0 (the first position whose content differs); inside the view the comparison walks the keys in sorted order, so the first difference is a matrix element or the view id. */
function firstViewMismatchPath(base: string): RegExp {
  return new RegExp(`^${base.replace(/[.[\]]/g, "\\$&")}\\[0\\]\\.(clipFromPreparedPosition\\[\\d+\\]|viewId)$`);
}

interface RigTamper {
  readonly id: string;
  readonly describe: string;
  readonly tamper: (views: ChainReferenceViewJson[], touched: { index: number }) => void;
  /** The refusal path the BINDER reports (relative to the recipe's `referenceViews` path). */
  readonly path: (base: string, touched: { index: number }) => string | RegExp;
  /** True: the tampered recipe is still SHAPE-valid, so the EXISTING strict parser accepts it and the binder is the only guard. False: the parser may refuse the malformed shape first. */
  readonly shapeValid: boolean;
}

const LAST_VIEW = GEOMETRY_REFERENCE_RIG_VIEW_COUNT - 1;

const RIG_TAMPERS: readonly RigTamper[] = [
  {
    id: "viewId-swapped",
    describe: "the ids of view 0 and view 1 exchanged, matrices untouched",
    tamper: (views) => { const a = viewAt(views, 0); const b = viewAt(views, 1); const id = a.viewId; a.viewId = b.viewId; b.viewId = id; },
    path: (base) => `${base}[0].viewId`,
    shapeValid: true,
  },
  {
    id: "viewId-renamed",
    describe: "view 3 carries an id the rig never produces",
    tamper: (views) => { const view = viewAt(views, 3); view.viewId = `${view.viewId}-forged`; },
    path: (base) => `${base}[3].viewId`,
    shapeValid: false,
  },
  {
    id: "matrix-element-changed",
    describe: "ONE non-zero element of view 4 changed by one representable step",
    tamper: (views, touched) => { const m = viewAt(views, 4).clipFromPreparedPosition; touched.index = firstIndexWhere(m, (v) => v !== 0); m[touched.index] = nudge(m[touched.index] ?? 0); },
    path: (base, touched) => `${base}[4].clipFromPreparedPosition[${String(touched.index)}]`,
    shapeValid: true,
  },
  {
    id: "matrix-zero-element-nudged",
    describe: "ONE zero element of view 5 made the smallest positive number",
    tamper: (views, touched) => { const m = viewAt(views, 5).clipFromPreparedPosition; touched.index = firstIndexWhere(m, (v) => v === 0); m[touched.index] = nudge(0); },
    path: (base, touched) => `${base}[5].clipFromPreparedPosition[${String(touched.index)}]`,
    shapeValid: true,
  },
  {
    id: "matrix-sign-flipped",
    describe: "ONE non-zero element of the LAST view negated",
    tamper: (views, touched) => { const m = viewAt(views, LAST_VIEW).clipFromPreparedPosition; touched.index = firstIndexWhere(m, (v) => v !== 0); m[touched.index] = -(m[touched.index] ?? 0); },
    path: (base, touched) => `${base}[${String(LAST_VIEW)}].clipFromPreparedPosition[${String(touched.index)}]`,
    shapeValid: true,
  },
  {
    id: "matrix-elements-swapped",
    describe: "two DIFFERENT elements of view 2 exchanged",
    tamper: (views, touched) => {
      const m = viewAt(views, 2).clipFromPreparedPosition;
      const i = firstIndexWhere(m, (v) => v !== 0);
      const j = firstIndexWhere(m, (v) => v !== m[i]);
      const first = m[i] ?? 0;
      m[i] = m[j] ?? 0;
      m[j] = first;
      touched.index = Math.min(i, j);
    },
    path: (base, touched) => `${base}[2].clipFromPreparedPosition[${String(touched.index)}]`,
    shapeValid: true,
  },
  {
    id: "matrix-replaced-by-identity",
    describe: "the whole matrix of view 0 replaced by the identity",
    tamper: (views) => { viewAt(views, 0).clipFromPreparedPosition = [...IDENTITY_MATRIX]; },
    path: (base) => new RegExp(`^${base.replace(/[.[\]]/g, "\\$&")}\\[0\\]\\.clipFromPreparedPosition\\[\\d+\\]$`),
    shapeValid: true,
  },
  {
    id: "views-reordered",
    describe: "view 0 and view 1 (whole objects) exchanged",
    tamper: (views) => { const a = viewAt(views, 0); const b = viewAt(views, 1); views[0] = b; views[1] = a; },
    path: (base) => firstViewMismatchPath(base),
    shapeValid: true,
  },
  {
    id: "views-reversed",
    describe: "the canonical order reversed",
    tamper: (views) => { views.reverse(); },
    path: (base) => firstViewMismatchPath(base),
    shapeValid: true,
  },
  {
    id: "matrix-too-long",
    describe: "the matrix of view 6 carries 17 elements",
    tamper: (views) => { viewAt(views, 6).clipFromPreparedPosition.push(0); },
    path: (base) => `${base}[6].clipFromPreparedPosition.length`,
    shapeValid: false,
  },
  {
    id: "matrix-too-short",
    describe: "the matrix of view 7 carries 15 elements",
    tamper: (views) => { viewAt(views, 7).clipFromPreparedPosition.pop(); },
    path: (base) => `${base}[7].clipFromPreparedPosition.length`,
    shapeValid: false,
  },
  {
    id: "view-missing",
    describe: "the last view is missing (one fewer than GEOMETRY_REFERENCE_RIG_VIEW_COUNT)",
    tamper: (views) => { views.pop(); },
    path: (base) => `${base}.length`,
    shapeValid: false,
  },
  {
    id: "view-extra",
    describe: "one view more than GEOMETRY_REFERENCE_RIG_VIEW_COUNT",
    tamper: (views) => { views.push(structuredClone(viewAt(views, 0))); },
    path: (base) => `${base}.length`,
    shapeValid: false,
  },
  {
    id: "raster-width",
    describe: "the raster WIDTH of view 2 differs (the pre-existing CORR2 check is preserved)",
    tamper: (views) => { viewAt(views, 2).rasterWidth -= 1; },
    path: (base) => `${base}[2].rasterWidth`,
    shapeValid: true,
  },
  {
    id: "raster-height",
    describe: "the raster HEIGHT of view 8 differs (the pre-existing CORR2 check is preserved)",
    tamper: (views) => { viewAt(views, 8).rasterHeight -= 1; },
    path: (base) => `${base}[8].rasterHeight`,
    shapeValid: true,
  },
];

void test("CORR3: a recipe with a non-canonical reference-view matrix cannot borrow governed D calibration authority (M-EC3-1 / M-EC3-2 / M-EC3-3 / M-EC3-5 sensitive)", async () => {
  let binderRefusals = 0;
  for (const scenario of RIG_SCENARIOS) {
    const chain = await scenario.chain();
    const entry = chain.tiers[scenario.tier];
    const base = rigViewsPathOf(chain, scenario.tier);
    assert.equal(parsedReferenceViewsOf(chain, scenario.tier).length, GEOMETRY_REFERENCE_RIG_VIEW_COUNT, scenario.label);
    assert.equal(isTrustedGeometryCatalogCandidateBinding(entry.binding), true, scenario.label);

    // the control: the untampered recipe the D builder authors (and the binder authenticates) binds, so every refusal below is caused by the tamper alone
    const control = await buildForgedCatalogChainTier({ chain, tier: scenario.tier });
    assert.equal(control.bound.kind, "BOUND", `${scenario.label}: ${JSON.stringify(control.bound)}`);
    assert.equal(control.corr1Proof.kind, "PROVEN", scenario.label);

    for (const tamper of RIG_TAMPERS) {
      const touched = { index: -1 };
      const forged = await buildForgedCatalogChainTier({ chain, tier: scenario.tier, tamperReferenceViews: (views) => tamper.tamper(views, touched) });
      const label = `${scenario.label}: ${tamper.id} (${tamper.describe})`;
      const recipe = must(forged.recipeInput, `${label}: recipe`);
      const parserKind = parserKindOf(forged.built.kind, recipe);
      if (tamper.shapeValid) assert.equal(parserKind, "PARSED", `${label}: the EXISTING strict parser accepts this recipe -- the binder is the only guard`);

      if (parserKind === "PARSED") {
        const path = tamper.path(base, touched);
        mustRefuseRecipeField(forged.bound, path, label);
        mustRefuseRecipeField(forged.corr1Proof, path, `${label} (the recipe proof alone)`);
        binderRefusals += 1;
      } else {
        // a malformed SHAPE may be refused by the existing strict parser before the binder's proof is reached; either way nothing binds
        assert.equal(tamper.shapeValid, false, label);
        assert.equal(forged.bound.kind, "INVALID_BINDING_INPUT", label);
        if (forged.bound.kind === "INVALID_BINDING_INPUT") assert.equal(forged.bound.code, "RECIPE_PARSE_REFUSED", label);
        assert.equal(forged.corr1Proof.kind, "INVALID_BINDING_INPUT", label);
      }
      // nothing the tamper made is a trusted binding, however it is graded: a graft of the genuine binding around the tampered recipe is untrusted too
      const grafted = { ...entry.binding, recipeHash: forged.resolvedRecipe?.recipeHash ?? null } as unknown as GeometryCatalogCandidateBinding;
      assert.equal(isTrustedGeometryCatalogCandidateBinding(grafted), false, label);
      // the chain's own authentic binding is unaffected
      assert.equal(isTrustedGeometryCatalogCandidateBinding(entry.binding), true, label);
    }
  }
  // the binder's proof (not the parser) was exercised for every shape-valid tamper in every scenario
  assert.ok(binderRefusals >= RIG_TAMPERS.filter((tamper) => tamper.shapeValid).length * RIG_SCENARIOS.length, `binder refusals: ${String(binderRefusals)}`);
});

void test("CORR3: position NONE does not allow prepared-bounds provenance to bypass canonical reference-rig binding (M-EC3-4 / M-EC3-5 sensitive)", async () => {
  const chain = await staticMediumSphere();
  assert.equal(chain.resolution.precision.position.policy, "NONE");
  const authenticBounds = chain.resolutionRequest.preparedBounds;
  for (const [label, bounds] of [["bigger", BIGGER_BOUNDS], ["shifted", SHIFTED_BOUNDS]] as const) {
    const otherBounds: GeometryPolicyResolutionRequest["preparedBounds"] = { min: bounds.min, max: bounds.max };
    const otherRequest: GeometryPolicyResolutionRequest = { ...chain.resolutionRequest, preparedBounds: otherBounds };
    // FACT A (valid resolver behaviour): the governed resolver gives the SAME resolution for these bounds, so resolver authentication alone cannot tell them apart
    assert.equal(deepDigest(resolveFor(otherRequest, CATALOG)), deepDigest(chain.resolution), `${label}: the governed resolver ignores these bounds under a NONE position policy`);
    for (const tier of TIERS) {
      const entry = chain.tiers[tier];
      const recipe = must(entry.recipeInput, `${tier} recipe`);
      const where = `${label} bounds, ${tier}`;
      const authentication = authenticateGeometryPolicyResolution({ catalog: CATALOG, resolutionRequest: otherRequest, resolution: chain.resolution, record: entry.record });
      assert.equal(authentication.kind, "AUTHENTIC", `${where}: resolver authentication is not weakened and still passes`);

      // FACT B (the CORR3 arrow): the recipe's rig is ALWAYS bounds-dependent, so the binder refuses the rig authored for the OTHER bounds
      mustRefuseRecipeField(bindGeometryCandidateToCatalogResolution({ catalog: CATALOG, resolutionRequest: otherRequest, resolution: chain.resolution, record: entry.record, recipe }), SIM_RIG_VIEW_MATRIX, `${where}: the old rig against the other bounds`);
      mustRefuseRecipeField(proveGeometryCandidateRecipeAgainstResolution({ resolution: chain.resolution, record: entry.record, recipe, preparedBounds: otherBounds }), SIM_RIG_VIEW_MATRIX, `${where}: the recipe proof alone`);
      assert.equal(proveGeometryCandidateRecipeAgainstResolution({ resolution: chain.resolution, record: entry.record, recipe, preparedBounds: authenticBounds }).kind, "PROVEN", `${where}: the bounds the rig was authored from prove it`);

      // the CORRECT pair binds: a recipe authored (by the real D builder) for the other bounds, beside the request carrying exactly those bounds
      const matched = await buildForgedCatalogChainTier({ chain, tier, recipeBounds: otherBounds, resolutionRequest: otherRequest });
      const binding = mustBind(matched.bound);
      assert.deepEqual(binding.resolutionRequest.preparedBounds, otherBounds, `${where}: the binding keeps the request it authenticated`);
      assert.equal(Object.isFrozen(binding.resolutionRequest.preparedBounds), true, where);
      // ... and the symmetric mistake is refused: the rig of the OTHER bounds beside the ORIGINAL request
      const crossed = await buildForgedCatalogChainTier({ chain, tier, recipeBounds: otherBounds });
      mustRefuseRecipeField(crossed.bound, SIM_RIG_VIEW_MATRIX, `${where}: the other bounds' rig against the authentic request`);
    }
  }
});

void test("CORR3: the canonical rig regenerated from the authenticated prepared bounds binds successfully (real D recipes of every tier shape; a deep structural clone binds; the proof-only budget yields the same rig as the catalog's real raster budget)", async () => {
  for (const scenario of RIG_SCENARIOS) {
    const chain = await scenario.chain();
    const entry = chain.tiers[scenario.tier];
    const where = scenario.label;
    // (1) the REAL tier was minted by the public binder (the fixture throws if it refuses)
    assert.equal(isTrustedGeometryCatalogCandidateBinding(entry.binding), true, where);

    // (2) an independent regeneration, with the catalog's REAL raster budget, equals what the strict parser reads out of the recipe -- the proof-only budget cannot
    //     have changed anything but whether the rig is built at all
    const request = {
      bounds: chain.resolutionRequest.preparedBounds,
      rasterPolicy: chain.resolution.rasterPolicy,
      relevance: chain.resolution.relevance,
      role: chain.resolution.role,
      rasterBudget: CATALOG_CHAIN_RASTER_BUDGET,
    };
    const rig = buildGeometryReferenceRig(request);
    assert.equal(rig.kind, "BUILT", where);
    if (rig.kind !== "BUILT") throw new Error("unreachable");
    assert.equal(rig.rig.views.length, GEOMETRY_REFERENCE_RIG_VIEW_COUNT, where);
    assert.deepEqual(JSON.parse(JSON.stringify(parsedReferenceViewsOf(chain, scenario.tier))), JSON.parse(JSON.stringify(rig.rig.views)), where);
    // determinism: the same authenticated inputs always give the same rig
    const again = buildGeometryReferenceRig(request);
    assert.equal(again.kind, "BUILT");
    if (again.kind === "BUILT") assert.deepEqual(JSON.parse(JSON.stringify(again.rig.views)), JSON.parse(JSON.stringify(rig.rig.views)), where);

    // (3) a deep structural clone of the canonical views (and the same with every object's key order reversed, and a JSON round trip) is the SAME rig and binds
    const clones: readonly (readonly [string, (views: ChainReferenceViewJson[]) => ChainReferenceViewJson[]])[] = [
      ["structured clone", (views) => structuredClone(views)],
      ["key order reversed", (views) => reverseKeys(views) as ChainReferenceViewJson[]],
      ["JSON round trip", (views) => JSON.parse(JSON.stringify(views)) as ChainReferenceViewJson[]],
    ];
    for (const [cloneLabel, clone] of clones) {
      const forged = await buildForgedCatalogChainTier({ chain, tier: scenario.tier, tamperReferenceViews: clone });
      assert.equal(forged.bound.kind, "BOUND", `${where}: ${cloneLabel}: ${JSON.stringify(forged.bound)}`);
      assert.equal(forged.corr1Proof.kind, "PROVEN", `${where}: ${cloneLabel}`);
    }
  }
});

void test("CORR3: when the canonical rig cannot be regenerated there is no fallback -- the recipe proof refuses (RECIPE_FIELD_MISMATCH at the reference views, never a throw) and bounds the governed resolver refuses never reach the rig", async () => {
  const chain = await staticMediumSphere();
  const entry = chain.tiers.Balanced;
  const recipe = must(entry.recipeInput, "recipe");
  const unbuildable: readonly (readonly [string, unknown])[] = [
    ["a single point", { min: [0, 0, 0], max: [0, 0, 0] }],
    ["a NaN coordinate", { min: [Number.NaN, 0, 0], max: [1, 1, 1] }],
    ["an extent overflowing double precision", { min: [-1e308, 0, 0], max: [1e308, 1, 1] }],
    ["missing bounds", undefined],
    ["a non-object", "bounds"],
  ];
  for (const [label, bounds] of unbuildable) {
    let outcome: GeometryRecipeProofOutcome | undefined;
    assert.doesNotThrow(() => { outcome = proveGeometryCandidateRecipeAgainstResolution({ resolution: chain.resolution, record: entry.record, recipe, preparedBounds: bounds as never }); }, label);
    if (outcome === undefined) throw new Error("unreachable");
    const refusal = mustRefuseRecipeField(outcome, SIM_RIG_VIEWS, label);
    assert.match(refusal.reason, /cannot be regenerated/, label);
  }
  // through the public binder the unusable bounds are refused earlier still, by the governed resolver (no rig, no recipe comparison, no fallback)
  const bindWith = (preparedBounds: unknown) =>
    bindGeometryCandidateToCatalogResolution({ catalog: CATALOG, resolutionRequest: { ...chain.resolutionRequest, preparedBounds } as GeometryPolicyResolutionRequest, resolution: chain.resolution, record: entry.record, recipe });
  mustFailAuthentication(bindWith({ min: [0, 0, 0], max: [0, 0, 0] }), "RESOLUTION_REFUSED", "resolutionRequest", "INVALID_BOUNDS");
  mustFailAuthentication(bindWith({ min: [Number.NaN, 0, 0], max: [1, 1, 1] }), "RESOLUTION_REFUSED", "resolutionRequest", "INVALID_BOUNDS");
});

/** Like `deepDigest`, but typed arrays and buffers are hashed by their BYTES (a source or candidate payload is large). */
function bytesAwareDigest(value: unknown): string {
  const hash = createHash("sha256");
  const seen = new Set<object>();
  const walk = (node: unknown, path: string): void => {
    if (node === null || node === undefined || typeof node !== "object") {
      hash.update(`${path}=${typeof node}:${String(node)};`);
      return;
    }
    if (ArrayBuffer.isView(node)) {
      hash.update(`${path}=bytes:`);
      hash.update(new Uint8Array(node.buffer, node.byteOffset, node.byteLength));
      return;
    }
    if (node instanceof ArrayBuffer) {
      hash.update(`${path}=buffer:`);
      hash.update(new Uint8Array(node));
      return;
    }
    if (seen.has(node)) return;
    seen.add(node);
    for (const key of Object.keys(node).sort()) walk((node as Record<string, unknown>)[key], `${path}.${key}`);
  };
  walk(value, "$");
  return hash.digest("hex");
}

void test("CORR3: the rig proof mutates nothing and is identity-neutral -- request, bounds, resolution, record, recipe, source and candidate bytes keep their digests through a bind, a refused rig and a refused bounds request; the rig proof and its proof-only budget are in no recipe operation, RecipeHash, ToolchainIdentity, LogicalOutputIdentity or binding field", async () => {
  const chain = await staticMediumSphere();
  const run = await ladderRunOf(chain);
  const entry = chain.tiers.Balanced;
  const recipe = must(entry.recipeInput, "recipe");
  assert.notEqual(entry.built.kind, "NO_TRANSFORM_CANDIDATE");
  if (entry.built.kind === "NO_TRANSFORM_CANDIDATE" || entry.resolvedRecipe === undefined) throw new Error("unreachable");
  const operations = entry.built.operations;

  const snapshot = () => ({
    request: deepDigest(chain.resolutionRequest),
    bounds: deepDigest(chain.resolutionRequest.preparedBounds),
    resolution: deepDigest(chain.resolution),
    record: deepDigest(entry.record),
    recipe: deepDigest(recipe.resolvedRecipe),
    operations: deepDigest(operations),
    toolchain: chain.toolchainIdentity,
    source: bytesAwareDigest(catalogChainLadderBasePayload(chain)),
    candidates: bytesAwareDigest(run.result),
  });
  const before = snapshot();

  const binding = mustBind(bindGeometryCandidateToCatalogResolution({ catalog: CATALOG, resolutionRequest: chain.resolutionRequest, resolution: chain.resolution, record: entry.record, recipe }));
  const tampered = await buildForgedCatalogChainTier({ chain, tier: "Balanced", tamperReferenceViews: (views) => { viewAt(views, 4).clipFromPreparedPosition[0] = nudge(viewAt(views, 4).clipFromPreparedPosition[0] ?? 0); } });
  mustRefuseRecipeField(tampered.bound, /referenceViews\[4\]\.clipFromPreparedPosition\[0\]$/);
  const otherRequest: GeometryPolicyResolutionRequest = { ...chain.resolutionRequest, preparedBounds: BIGGER_BOUNDS };
  mustRefuseRecipeField(bindGeometryCandidateToCatalogResolution({ catalog: CATALOG, resolutionRequest: otherRequest, resolution: chain.resolution, record: entry.record, recipe }), SIM_RIG_VIEW_MATRIX);
  assert.deepEqual(snapshot(), before, "bound, refused rig and refused bounds change nothing the caller owns");

  // the binding carries a FROZEN COPY of the authenticated request (its bounds are what the rig was proven against); its data shape gained nothing
  assert.equal(Object.isFrozen(binding.resolutionRequest.preparedBounds), true);
  assert.notEqual(binding.resolutionRequest.preparedBounds, chain.resolutionRequest.preparedBounds);
  assert.deepEqual(Object.keys(binding).sort(), ["authentication", "bindingVersion", "catalog", "expectedFinalLogicalOutputIdentity", "quantization", "recipeHash", "record", "resolution", "resolutionRequest", "shape", "toolchainIdentity"]);
  assert.deepEqual(binding.authentication, { catalogRule: GEOMETRY_CATALOG_AUTHENTICATION_RULES.catalog, resolutionRule: GEOMETRY_CATALOG_AUTHENTICATION_RULES.resolution });

  // identity neutrality: the proof-only raster budget and the rig proof are in no recipe material and no identity; re-resolving the same operations gives the same hash
  const operationsText = JSON.stringify(operations);
  for (const marker of ["maxReferenceViewCount", "maxRasterWidth", "maxRasterHeight", "maxTotalRasterPixels", "rasterBudget", "canonicalRig", "preparedBounds"]) {
    assert.equal(operationsText.includes(marker), false, `no operation carries ${marker}`);
    assert.equal(JSON.stringify(chain.toolchainManifest).includes(marker), false, `the toolchain manifest does not carry ${marker}`);
  }
  assert.equal(resolveCatalogChainRecipe(operations, `${chain.sourceKind.toLowerCase()}-balanced`).recipeHash, entry.resolvedRecipe.recipeHash);
  const identity = binding.expectedFinalLogicalOutputIdentity;
  assert.ok(identity !== null);
  assert.equal(mustAssess(slotFor(chain, "Balanced", ladderRunKind(run, "Balanced"))).candidateLogicalOutputIdentity, identity, "the REAL candidate's own LogicalOutputIdentity equals the bound expectation");
});
