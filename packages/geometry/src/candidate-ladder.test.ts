/**
 * RSP-6D test matrix items A ("tier vocabulary / ordering") and E
 * ("ladder assembly"), at the pure `@retrostage-prep/geometry` layer.
 * Mirrors `static-candidate.test.ts`'s own discipline: real types, real
 * assembly function, no mocks.
 */
import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import type { LogicalOutputIdentity, RecipeHash, ToolchainIdentity } from "@retrostage-prep/contracts";
import { CANDIDATE_LADDER_TIERS, CANDIDATE_LADDER_VERSION, isCandidateLadderTier, type CandidateLadderTier } from "./candidate-ladder-version.ts";
import { assembleCandidateLadder } from "./candidate-ladder.ts";
import type { CandidateLadderTierIntent } from "./candidate-ladder-types.ts";
import type { GeometryAnalysisIdentity } from "./primitive-input.ts";

// ---------------------------------------------------------------------------
// A: tier vocabulary / ordering.
// ---------------------------------------------------------------------------

void test("A1: exactly three tier meanings exist, in canonical order Conservative, Balanced, Aggressive", () => {
  assert.deepEqual(CANDIDATE_LADDER_TIERS, ["Conservative", "Balanced", "Aggressive"]);
  assert.equal(CANDIDATE_LADDER_TIERS.length, 3);
});

void test("A2: isCandidateLadderTier accepts only the three canonical names -- no fourth hidden tier, no case-insensitive alias, no alias zoo", () => {
  assert.equal(isCandidateLadderTier("Conservative"), true);
  assert.equal(isCandidateLadderTier("Balanced"), true);
  assert.equal(isCandidateLadderTier("Aggressive"), true);
  assert.equal(isCandidateLadderTier("conservative"), false, "not case-insensitive");
  assert.equal(isCandidateLadderTier("Extreme"), false, "no fourth tier");
  assert.equal(isCandidateLadderTier("Medium"), false, "no alias for Balanced");
  assert.equal(isCandidateLadderTier(""), false);
  assert.equal(isCandidateLadderTier(123), false);
  assert.equal(isCandidateLadderTier(undefined), false);
  assert.equal(isCandidateLadderTier(null), false);
});

void test("A3: the ladder version marker is a real, versioned string constant, never a timestamp", () => {
  assert.equal(CANDIDATE_LADDER_VERSION, "rsp6d.candidateLadder.v1");
});

// ---------------------------------------------------------------------------
// E: ladder assembly.
// ---------------------------------------------------------------------------

const BASE_IDENTITY: GeometryAnalysisIdentity = {
  sourceGraphHash: "sha256:ladder-fixture-source",
  primitiveLocatorValue: "primitive-locator:mesh0/prim0",
  meshLocatorValue: "mesh-locator:mesh0",
  contentSelectionIdentityValue: "content-selection:whole-source",
};

let fixtureCounter = 0;
function fakeHash(prefix: string): string {
  fixtureCounter += 1;
  return `${prefix}-${String(fixtureCounter)}`;
}

function buildTierIntent(
  tier: CandidateLadderTier,
  overrides?: Partial<GeometryAnalysisIdentity>,
): CandidateLadderTierIntent {
  return {
    tier,
    geometryAnalysisIdentity: { ...BASE_IDENTITY, ...overrides },
    recipeHash: fakeHash("recipeHash") as unknown as RecipeHash,
    logicalOutputIdentity: fakeHash("logicalOutputIdentity") as unknown as LogicalOutputIdentity,
    // CORR3 Blocker 1: a real ToolchainIdentity value this ladder tier
    // intent's own logicalOutputIdentity was (fictionally, for this pure
    // fixture) computed against.
    toolchainIdentity: fakeHash("toolchainIdentity") as unknown as ToolchainIdentity,
    simplification: { targetTriangleCount: 100, targetError: 0.1 },
  };
}

function buildValidLadderEntries(): readonly CandidateLadderTierIntent[] {
  return [buildTierIntent("Aggressive"), buildTierIntent("Conservative"), buildTierIntent("Balanced")];
}

void test("E1: three valid sibling intents assemble; output order is canonical regardless of input insertion order", () => {
  const outcome = assembleCandidateLadder(buildValidLadderEntries());
  assert.equal(outcome.kind, "ASSEMBLED");
  if (outcome.kind !== "ASSEMBLED") return;
  assert.deepEqual(
    outcome.ladder.tiers.map((t) => t.tier),
    ["Conservative", "Balanced", "Aggressive"],
    "canonical order must not depend on the caller's own (here: Aggressive, Conservative, Balanced) insertion order",
  );
  assert.equal(outcome.ladder.ladderVersion, "rsp6d.candidateLadder.v1");
  assert.deepEqual(outcome.ladder.geometryAnalysisIdentity, BASE_IDENTITY);
});

void test("E2: each assembled entry keeps its own RecipeHash/LogicalOutputIdentity -- never collapsed to one shared value", () => {
  const entries = buildValidLadderEntries();
  const outcome = assembleCandidateLadder(entries);
  assert.equal(outcome.kind, "ASSEMBLED");
  if (outcome.kind !== "ASSEMBLED") return;
  const recipeHashes = new Set(outcome.ladder.tiers.map((t) => t.recipeHash));
  const outputIdentities = new Set(outcome.ladder.tiers.map((t) => t.logicalOutputIdentity));
  assert.equal(recipeHashes.size, 3, "every tier's RecipeHash must remain distinct");
  assert.equal(outputIdentities.size, 3, "every tier's LogicalOutputIdentity must remain distinct");
});

void test("E3: a duplicate tier is rejected (DUPLICATE_TIER), never silently overwritten or averaged", () => {
  const outcome = assembleCandidateLadder([buildTierIntent("Conservative"), buildTierIntent("Conservative"), buildTierIntent("Balanced"), buildTierIntent("Aggressive")]);
  assert.equal(outcome.kind, "DUPLICATE_TIER");
});

void test("E4: a missing tier is rejected (MISSING_TIER), never silently defaulted", () => {
  const outcome = assembleCandidateLadder([buildTierIntent("Conservative"), buildTierIntent("Balanced")]);
  assert.equal(outcome.kind, "MISSING_TIER");
  if (outcome.kind === "MISSING_TIER") {
    assert.match(outcome.reason, /Aggressive/);
  }
});

void test("E5: an empty entry list is rejected as MISSING_TIER (all three tiers absent)", () => {
  const outcome = assembleCandidateLadder([]);
  assert.equal(outcome.kind, "MISSING_TIER");
});

void test("E6: a cross-source tier set is rejected (CROSS_SOURCE_MISMATCH), never silently mixed", () => {
  const outcome = assembleCandidateLadder([
    buildTierIntent("Conservative"),
    buildTierIntent("Balanced", { sourceGraphHash: "sha256:a-totally-different-source" }),
    buildTierIntent("Aggressive"),
  ]);
  assert.equal(outcome.kind, "CROSS_SOURCE_MISMATCH");
});

void test("E7: a cross-content-selection tier set is rejected (CROSS_SELECTION_MISMATCH)", () => {
  const outcome = assembleCandidateLadder([
    buildTierIntent("Conservative"),
    buildTierIntent("Balanced", { contentSelectionIdentityValue: "content-selection:a-different-selection" }),
    buildTierIntent("Aggressive"),
  ]);
  assert.equal(outcome.kind, "CROSS_SELECTION_MISMATCH");
});

void test("E8: a cross-primitive tier set is rejected (CROSS_PRIMITIVE_MISMATCH) -- different mesh", () => {
  const outcome = assembleCandidateLadder([
    buildTierIntent("Conservative"),
    buildTierIntent("Balanced", { meshLocatorValue: "mesh-locator:mesh9" }),
    buildTierIntent("Aggressive"),
  ]);
  assert.equal(outcome.kind, "CROSS_PRIMITIVE_MISMATCH");
});

void test("E9: a cross-primitive tier set is rejected (CROSS_PRIMITIVE_MISMATCH) -- same mesh, different primitive within it", () => {
  const outcome = assembleCandidateLadder([
    buildTierIntent("Conservative"),
    buildTierIntent("Balanced", { primitiveLocatorValue: "primitive-locator:mesh0/prim9" }),
    buildTierIntent("Aggressive"),
  ]);
  assert.equal(outcome.kind, "CROSS_PRIMITIVE_MISMATCH");
});

void test("E10 (CORR1 BLOCKER 2): an entry with an unsupported/unknown runtime tier is rejected (UNSUPPORTED_TIER), never silently dropped from the canonical-order output", () => {
  // A caller-constructed fourth entry whose `tier` is outside the closed
  // vocabulary at RUNTIME (TypeScript's own `CandidateLadderTier` union
  // cannot express this at compile time, which is exactly why this needs
  // its own runtime guard -- e.g. data arriving from an untyped boundary).
  const rogueEntry = { ...buildTierIntent("Conservative"), tier: "Extreme" } as unknown as CandidateLadderTierIntent;
  const outcome = assembleCandidateLadder([rogueEntry, buildTierIntent("Balanced"), buildTierIntent("Aggressive")]);
  assert.equal(outcome.kind, "UNSUPPORTED_TIER");
  if (outcome.kind === "UNSUPPORTED_TIER") {
    assert.match(outcome.reason, /Extreme/);
  }
});

void test("E10b: an unsupported tier is rejected even when all three real canonical tiers are ALSO present -- never silently ignored as an inert fourth entry", () => {
  const rogueEntry = { ...buildTierIntent("Conservative"), tier: "Extreme" } as unknown as CandidateLadderTierIntent;
  const outcome = assembleCandidateLadder([buildTierIntent("Conservative"), buildTierIntent("Balanced"), buildTierIntent("Aggressive"), rogueEntry]);
  assert.equal(outcome.kind, "UNSUPPORTED_TIER", "a real, complete, valid 3-tier ladder plus one extra unsupported-tier entry must still fail closed, not silently assemble the valid 3 and drop the 4th");
});

// ---------------------------------------------------------------------------
// CORR1 BLOCKER 2: the assembled ladder is a genuinely immutable, stable
// snapshot -- mutating caller-owned input objects AFTER assembly must
// never change what the returned ladder reports, and the returned ladder
// itself must be frozen (a direct mutation attempt on it throws, since
// this package's own modules run in ESM/strict mode).
// ---------------------------------------------------------------------------

void test("E11: mutating the ORIGINAL entries' nested geometryAnalysisIdentity object after assembly does not change the assembled ladder's own geometry identity", () => {
  const entries = buildValidLadderEntries();
  const outcome = assembleCandidateLadder(entries);
  assert.equal(outcome.kind, "ASSEMBLED");
  if (outcome.kind !== "ASSEMBLED") return;
  const before = { ...outcome.ladder.geometryAnalysisIdentity };

  // Mutate the caller's own, still-referenced original nested object IN
  // PLACE (not by reassigning `entries[i].geometryAnalysisIdentity` to a
  // new object -- the whole point is that assembly must not have kept a
  // live reference into this same mutable object).
  const originalIdentity = entries[0]?.geometryAnalysisIdentity;
  assert.ok(originalIdentity !== undefined);
  (originalIdentity as { sourceGraphHash: string }).sourceGraphHash = "sha256:mutated-after-assembly";

  assert.deepEqual(outcome.ladder.geometryAnalysisIdentity, before, "the assembled ladder's geometryAnalysisIdentity must be a stable snapshot, immune to a later mutation of the caller's own original object");
  for (const tier of outcome.ladder.tiers) {
    assert.notEqual(tier.geometryAnalysisIdentity.sourceGraphHash, "sha256:mutated-after-assembly");
  }
});

void test("E12: mutating an ORIGINAL entry's nested simplification object after assembly does not change the assembled tier's own simplification parameters", () => {
  const entries = buildValidLadderEntries();
  const outcome = assembleCandidateLadder(entries);
  assert.equal(outcome.kind, "ASSEMBLED");
  if (outcome.kind !== "ASSEMBLED") return;
  const conservativeBefore = outcome.ladder.tiers.find((t) => t.tier === "Conservative");
  assert.ok(conservativeBefore !== undefined);
  const beforeSnapshot = { ...conservativeBefore.simplification };

  const conservativeEntry = entries.find((e) => e.tier === "Conservative");
  assert.ok(conservativeEntry !== undefined);
  (conservativeEntry.simplification as { targetTriangleCount: number }).targetTriangleCount = 999999;
  (conservativeEntry.simplification as { targetError: number }).targetError = 0.999;

  const conservativeAfter = outcome.ladder.tiers.find((t) => t.tier === "Conservative");
  assert.ok(conservativeAfter !== undefined);
  assert.deepEqual(conservativeAfter.simplification, beforeSnapshot, "the assembled tier's own simplification parameters must be a stable snapshot -- the exact parameters RecipeHash/LogicalOutputIdentity were computed against must never drift after assembly");
});

void test("E13: reassigning an ORIGINAL entry's own top-level fields (tier, recipeHash, logicalOutputIdentity) after assembly does not change the assembled ladder", () => {
  const entries = buildValidLadderEntries();
  const outcome = assembleCandidateLadder(entries);
  assert.equal(outcome.kind, "ASSEMBLED");
  if (outcome.kind !== "ASSEMBLED") return;
  const conservativeBefore = outcome.ladder.tiers.find((t) => t.tier === "Conservative");
  assert.ok(conservativeBefore !== undefined);
  const { recipeHash: recipeHashBefore, logicalOutputIdentity: logicalOutputIdentityBefore, tier: tierBefore } = conservativeBefore;

  const conservativeEntry = entries.find((e) => e.tier === "Conservative");
  assert.ok(conservativeEntry !== undefined);
  const mutableEntry = conservativeEntry as { tier: string; recipeHash: string; logicalOutputIdentity: string };
  mutableEntry.tier = "Aggressive";
  mutableEntry.recipeHash = "recipeHash-mutated-after-assembly";
  mutableEntry.logicalOutputIdentity = "logicalOutputIdentity-mutated-after-assembly";

  const conservativeAfter = outcome.ladder.tiers.find((t) => t.tier === "Conservative");
  assert.ok(conservativeAfter !== undefined, "the assembled Conservative tier entry must still report tier === Conservative -- unaffected by the caller mutating its own original object's tier field");
  assert.equal(conservativeAfter.tier, tierBefore);
  assert.equal(conservativeAfter.recipeHash, recipeHashBefore);
  assert.equal(conservativeAfter.logicalOutputIdentity, logicalOutputIdentityBefore);
});

void test("E14: the returned ladder object itself is frozen -- a direct mutation attempt throws", () => {
  const outcome = assembleCandidateLadder(buildValidLadderEntries());
  assert.equal(outcome.kind, "ASSEMBLED");
  if (outcome.kind !== "ASSEMBLED") return;
  assert.throws(() => {
    (outcome.ladder as { ladderVersion: string }).ladderVersion = "tampered";
  }, TypeError);
  assert.throws(() => {
    (outcome.ladder as { tiers: unknown }).tiers = [];
  }, TypeError);
});

void test("E15: every assembled tier entry, its geometryAnalysisIdentity, and its simplification are each frozen -- direct mutation attempts throw", () => {
  const outcome = assembleCandidateLadder(buildValidLadderEntries());
  assert.equal(outcome.kind, "ASSEMBLED");
  if (outcome.kind !== "ASSEMBLED") return;
  const tier = outcome.ladder.tiers[0];
  assert.ok(tier !== undefined);
  assert.throws(() => {
    (tier as { tier: string }).tier = "Aggressive";
  }, TypeError);
  assert.throws(() => {
    (tier.geometryAnalysisIdentity as { sourceGraphHash: string }).sourceGraphHash = "tampered";
  }, TypeError);
  assert.throws(() => {
    (tier.simplification as { targetTriangleCount: number }).targetTriangleCount = 1;
  }, TypeError);
});

void test("E16: every tier shares the exact same frozen geometryAnalysisIdentity object as ladder.geometryAnalysisIdentity -- one canonical snapshot, not three independently-equal copies", () => {
  const outcome = assembleCandidateLadder(buildValidLadderEntries());
  assert.equal(outcome.kind, "ASSEMBLED");
  if (outcome.kind !== "ASSEMBLED") return;
  for (const tier of outcome.ladder.tiers) {
    assert.equal(tier.geometryAnalysisIdentity, outcome.ladder.geometryAnalysisIdentity, `tier "${tier.tier}" must reference the SAME frozen identity object as the ladder's own geometryAnalysisIdentity`);
  }
});

// ---------------------------------------------------------------------------
// L: scope guard -- RSP-6D itself never adds a second direct meshoptimizer
// import or a new third-party dependency to this package (RSP-6D §14/§19).
// RSP-6F-D later added its own SEPARATE, deliberately admitted boundary
// file (meshoptimizer-tangents.ts) for tangent generation; this guard is
// updated to admit exactly that one additional, reviewed file, while still
// catching any undisciplined THIRD direct-import site.
// ---------------------------------------------------------------------------

void test("L: RSP-6D's own new source files import no third-party module other than @retrostage-prep/* and node builtins; meshoptimizer is still imported only from its admitted boundary files", () => {
  const here = path.dirname(fileURLToPath(import.meta.url));
  const newFiles = ["candidate-ladder-version.ts", "candidate-ladder-types.ts", "candidate-ladder.ts"];
  for (const file of newFiles) {
    const source = readFileSync(path.join(here, file), "utf8");
    assert.ok(!/from ["']meshoptimizer/.exec(source), `${file} must never IMPORT meshoptimizer directly -- RSP-6C's static-candidate.ts/meshoptimizer-simplifier.ts remain the only boundary (RSP-6D §14). (Doc-comment prose mentioning the name is fine; this checks real import statements only.)`);
    assert.ok(!/from ["']@gltf-transform/.exec(source), `${file} must not import @gltf-transform/core (RSP-6D §8.A format-neutral boundary).`);
  }

  const allSrcFiles = readdirSync(here).filter((name) => name.endsWith(".ts") && !name.endsWith(".test.ts"));
  const filesImportingMeshoptimizer = allSrcFiles.filter((name) => readFileSync(path.join(here, name), "utf8").includes('from "meshoptimizer'));
  // RSP-6C's original simplifier boundary, plus RSP-6F-D's own deliberately
  // admitted second boundary file for tangent generation (meshoptimizer-tangents.ts,
  // documented at that file's own top-of-file comment) -- this guard's real
  // intent is to catch an UNDISCIPLINED new direct import appearing outside
  // the package's reviewed, named boundary files, not to freeze the count at
  // exactly one forever.
  assert.deepEqual(filesImportingMeshoptimizer.slice().sort(), ["meshoptimizer-simplifier.ts", "meshoptimizer-tangents.ts"], "meshoptimizer must be imported directly only from this package's admitted boundary files: meshoptimizer-simplifier.ts (RSP-6C §16) and meshoptimizer-tangents.ts (RSP-6F-D)");
});

void test("L2: the package manifest still admits exactly meshoptimizer@1.2.0 -- RSP-6D added no dependency", () => {
  const here = path.dirname(fileURLToPath(import.meta.url));
  const packageJson: { readonly dependencies?: Readonly<Record<string, string>> } = JSON.parse(readFileSync(path.join(here, "..", "package.json"), "utf8")) as { readonly dependencies?: Readonly<Record<string, string>> };
  assert.equal(packageJson.dependencies?.meshoptimizer, "1.2.0");
  const dependencyNames = Object.keys(packageJson.dependencies ?? {}).sort();
  assert.deepEqual(dependencyNames, ["@retrostage-prep/asset-semantics", "@retrostage-prep/contracts", "@retrostage-prep/inspection", "meshoptimizer"]);
});
