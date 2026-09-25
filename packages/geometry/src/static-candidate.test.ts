/**
 * RSP-6C §39 test matrix, items A-M ("pure geometry core"): exercises
 * `createStaticGeometryCandidate` in isolation, against the REAL, vendor-
 * verified `meshoptimizer@1.2.0` baseline `simplify()` call (via this
 * package's own `meshoptimizer-simplifier.ts` adapter) -- never a mocked
 * or hand-faked simplifier. The RSP-6B `GeometryPreparationResult` each
 * fixture supplies is produced by the REAL `prepareGeometry()` (this
 * package's own RSP-6B entry point), not hand-built, so these tests also
 * genuinely exercise the RSP-6B -> RSP-6C boundary this module's own
 * identity/readiness checks are built around.
 *
 * Real glTF-adapter-layer coverage (matrix items N-S), real worker/job
 * coverage (T-AE), and the dependency-scope/processing-ir coverage are
 * exercised at `packages/intake` -- see that package's own RSP-6C test
 * files (RSP-6C §39).
 *
 * "No simplifier call" for a REJECTED outcome (matrix items F/G/H/I) is
 * established the same way `geometry-preparation-adapter.test.ts`
 * establishes the equivalent RSP-6B guarantee: by code review of
 * `static-candidate.ts`'s own control flow (every fail-closed branch
 * `return`s before the sole `await ensureMeshoptimizerSimplifierReady()`
 * call that gates any third-party call) plus the outcome-kind assertion
 * itself, not runtime call-spying -- `node:test`'s `mock.module` requires
 * an experimental CLI flag this repository's canonical test invocation
 * does not, and should not, carry merely for one package's convenience.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { NEUTRAL_GEOMETRY_CONVENTION } from "@retrostage-prep/asset-semantics";
import { createLogicalOutputIdentity, type LogicalOutputIdentity } from "@retrostage-prep/contracts";
import { measured } from "./analysis-completeness.ts";
import {
  prepareGeometry,
  createStaticGeometryCandidate,
  type GeometryAnalysisIdentity,
  type GeometryPreparationInput,
  type GeometryPreparationResult,
  type GeometryPreparationTranslationEligibilityEvidence,
  type GeometryCandidateResourceBudget,
  type StaticGeometryCandidateRequest,
} from "./index.ts";

const IDENTITY: GeometryAnalysisIdentity = {
  sourceGraphHash: "sha256:rsp6c-test-source",
  primitiveLocatorValue: "prim:0",
  meshLocatorValue: "mesh:0",
};

/** CORR1: a fixture LogicalOutputIdentity -- opaque to this package, threaded through as pure passthrough only (never computed here). */
const LOGICAL_OUTPUT_IDENTITY: LogicalOutputIdentity = createLogicalOutputIdentity("logical-output:rsp6c-test-fixture-a");
const OTHER_LOGICAL_OUTPUT_IDENTITY: LogicalOutputIdentity = createLogicalOutputIdentity("logical-output:rsp6c-test-fixture-b");

const GENEROUS_BUDGET: GeometryCandidateResourceBudget = {
  maxInputVertexCount: 10_000,
  maxInputTriangleCount: 10_000,
};

function eligible(): GeometryPreparationTranslationEligibilityEvidence {
  return { identity: IDENTITY, eligibility: { status: "ELIGIBLE", reasons: [] } };
}

interface GridFixture {
  readonly vertexCount: number;
  readonly positions: Float32Array;
  readonly indices: Uint32Array;
}

/**
 * A deterministic, synthetic, undulating (non-planar, non-degenerate)
 * triangle grid -- 121 vertices, 200 triangles for `segments = 10` -- with
 * enough real topology for the baseline meshoptimizer simplifier to do
 * genuine, meaningful, reproducible work (RSP-6C §44). Not a closed
 * manifold (an open grid has boundary edges) -- fine here, because these
 * PURE-package tests hand-supply `readyForDownstreamSimplification`
 * evidence through a real `prepareGeometry()` call rather than re-running
 * RSP-6A's own eligibility classification; RSP-6C §44's "avoid an open
 * plane" caution applies to the REAL glTF-adapter/worker fixtures, which
 * DO re-run RSP-6A classification (see `packages/intake`'s own RSP-6C
 * fixtures).
 */
function buildUndulatingGridFixture(segments: number): GridFixture {
  const stride = segments + 1;
  const positions: number[] = [];
  for (let j = 0; j <= segments; j += 1) {
    for (let i = 0; i <= segments; i += 1) {
      positions.push(i, j, 0.6 * Math.sin(i * 0.7) * Math.cos(j * 0.5));
    }
  }
  const indices: number[] = [];
  for (let j = 0; j < segments; j += 1) {
    for (let i = 0; i < segments; i += 1) {
      const a = j * stride + i;
      const b = a + 1;
      const c = a + stride;
      const d = c + 1;
      indices.push(a, c, b, b, c, d);
    }
  }
  return { vertexCount: stride * stride, positions: Float32Array.from(positions), indices: Uint32Array.from(indices) };
}

/**
 * A small, genuinely 3D (non-planar), already-minimal closed pyramid: 4
 * vertices, 4 triangles -- used for the honest NO_REDUCTION case (matrix
 * item M): asked to reduce to 1 triangle under a vanishingly small error
 * budget, the real baseline simplifier legitimately keeps all 4 (verified
 * directly against the real vendor package before this test was written).
 */
function buildPyramidFixture(): GridFixture {
  return {
    vertexCount: 4,
    positions: Float32Array.from([0, 0, 0, 1, 0, -1, 1, 0, 1, -1, 0, 0]),
    indices: Uint32Array.from([0, 1, 2, 0, 2, 3, 0, 3, 1, 1, 3, 2]),
  };
}

function prepare(vertexCount: number, indices: Uint32Array): GeometryPreparationResult {
  const input: GeometryPreparationInput = {
    identity: IDENTITY,
    mode: "TRIANGLES",
    indexed: true,
    vertexCount,
    nonFinitePositionCount: measured(0),
    invalidIndexTriangleCount: measured(0),
    hasSkinJointsWeights: false,
    morphTargetCount: 0,
    indices: Array.from(indices),
    sourceCoordinateConvention: NEUTRAL_GEOMETRY_CONVENTION,
    translationEligibility: eligible(),
  };
  return prepareGeometry(input, { applyAutoSafeRepairs: true });
}

function baseRequest(overrides: Partial<StaticGeometryCandidateRequest> = {}): StaticGeometryCandidateRequest {
  const grid = buildUndulatingGridFixture(10);
  const preparationResult = prepare(grid.vertexCount, grid.indices);
  return {
    identity: IDENTITY,
    logicalOutputIdentity: LOGICAL_OUTPUT_IDENTITY,
    geometryPreparationResult: preparationResult,
    mode: "TRIANGLES",
    indexed: true,
    vertexCount: grid.vertexCount,
    positions: grid.positions,
    indices: grid.indices,
    simplification: { targetTriangleCount: 60, targetError: 0.01 },
    domainResourceBudget: GENEROUS_BUDGET,
    ...overrides,
  };
}

// --- A: real reduction -------------------------------------------------

void test("A: real reduction on a deterministic RSP-6B-ready fixture via the real meshoptimizer baseline call", async () => {
  const outcome = await createStaticGeometryCandidate(baseRequest());
  assert.equal(outcome.kind, "GENERATED");
  if (outcome.kind !== "GENERATED") return;
  const { candidate } = outcome;
  assert.equal(candidate.metrics.preparedVertexCountBeforeSimplification, 121);
  assert.equal(candidate.metrics.preparedTriangleCountBeforeSimplification, 200);
  assert.ok(candidate.metrics.candidateTriangleCount > 0 && candidate.metrics.candidateTriangleCount < 200);
  assert.equal(candidate.metrics.candidateIndexCount, candidate.indices.length);
  assert.equal(candidate.indices.length % 3, 0);
  assert.equal(candidate.metrics.simplificationRemovedTriangleCount, 200 - candidate.metrics.candidateTriangleCount);
  assert.ok(candidate.metrics.simplificationReductionFraction > 0 && candidate.metrics.simplificationReductionFraction < 1);
  assert.equal(candidate.candidateVersion, "rsp6c.staticGeometryCandidate.v1");
  assert.equal(candidate.simplifier.implementationVersion, "meshoptimizer@1.2.0+rsp6c-adapter-v1");
  assert.equal(candidate.simplifier.implementationCapability, "MESH_SIMPLIFICATION");
  assert.equal(candidate.simplifier.determinismClass, "LOGICALLY_DETERMINISTIC");
  assert.equal(candidate.identity.sourceGraphHash, IDENTITY.sourceGraphHash);
});

// --- B: source immutability ---------------------------------------------

void test("B: source immutability -- request.positions/indices are byte-for-byte unchanged after generation", async () => {
  const request = baseRequest();
  const positionsBefore = Array.from(request.positions as Float32Array);
  const indicesBefore = Array.from(request.indices as Uint32Array);
  const outcome = await createStaticGeometryCandidate(request);
  assert.equal(outcome.kind, "GENERATED");
  assert.deepEqual(Array.from(request.positions as Float32Array), positionsBefore);
  assert.deepEqual(Array.from(request.indices as Uint32Array), indicesBefore);
});

// --- C: reproducibility ---------------------------------------------------

void test("C: same input + same admitted toolchain produces reproducible logical output", async () => {
  const outcome1 = await createStaticGeometryCandidate(baseRequest());
  const outcome2 = await createStaticGeometryCandidate(baseRequest());
  assert.equal(outcome1.kind, "GENERATED");
  assert.equal(outcome2.kind, "GENERATED");
  if (outcome1.kind !== "GENERATED" || outcome2.kind !== "GENERATED") return;
  assert.deepEqual(Array.from(outcome1.candidate.indices), Array.from(outcome2.candidate.indices));
  assert.deepEqual(outcome1.candidate.metrics, outcome2.candidate.metrics);
});

// --- D: requested vs. achieved recorded separately -------------------------

void test("D: requested vs. achieved target triangle count are recorded separately and honestly", async () => {
  // This fixture/target/error triple is documented, real, and
  // reproducible (verified directly against the vendor package): the
  // baseline simplifier stops at 65 triangles when asked for 60 -- an
  // honest "targetReached: false" example, exactly like RSP-6C §37's own
  // "100k -> 58k when target was 50k" illustration. If a future
  // meshoptimizer upgrade changes this exact number, that is itself
  // real, useful evidence -- update this documented expectation, never
  // loosen it to a vague inequality merely to keep the test passing.
  const underAchieved = await createStaticGeometryCandidate(baseRequest());
  assert.equal(underAchieved.kind, "GENERATED");
  if (underAchieved.kind === "GENERATED") {
    assert.equal(underAchieved.candidate.metrics.requestedTargetTriangleCount, 60);
    assert.equal(underAchieved.candidate.metrics.candidateTriangleCount, 65);
    assert.equal(underAchieved.candidate.metrics.targetReached, false);
  }

  const reached = await createStaticGeometryCandidate(
    baseRequest({ simplification: { targetTriangleCount: 150, targetError: 0.05 } }),
  );
  assert.equal(reached.kind, "GENERATED");
  if (reached.kind === "GENERATED") {
    assert.equal(reached.candidate.metrics.requestedTargetTriangleCount, 150);
    assert.ok(reached.candidate.metrics.candidateTriangleCount <= 150);
    assert.equal(reached.candidate.metrics.targetReached, true);
  }
});

// --- E: invalid request rejected pre-simplifier -----------------------------

void test("E: invalid request shapes are rejected as INVALID_REQUEST before any simplifier call", async () => {
  const grid = buildUndulatingGridFixture(10);

  const nonFinitePositions = Float32Array.from(grid.positions);
  nonFinitePositions[0] = Number.NaN;

  const outOfRangeIndices = Uint32Array.from(grid.indices);
  outOfRangeIndices[0] = grid.vertexCount;

  const cases: ReadonlyArray<{ label: string; overrides: Partial<StaticGeometryCandidateRequest> }> = [
    { label: "vertexCount/positions length mismatch", overrides: { vertexCount: 5 } },
    { label: "non-finite position", overrides: { positions: nonFinitePositions } },
    { label: "index out of range", overrides: { indices: outOfRangeIndices } },
    { label: "non-integer targetTriangleCount", overrides: { simplification: { targetTriangleCount: 60.5, targetError: 0.01 } } },
    { label: "targetTriangleCount not below prepared count", overrides: { simplification: { targetTriangleCount: 200, targetError: 0.01 } } },
    { label: "negative targetError", overrides: { simplification: { targetTriangleCount: 60, targetError: -1 } } },
    { label: "targetError above 1 (CORR1 item 5: 0 <= targetError <= 1)", overrides: { simplification: { targetTriangleCount: 60, targetError: 1.0001 } } },
    { label: "NaN targetError", overrides: { simplification: { targetTriangleCount: 60, targetError: Number.NaN } } },
    { label: "Infinity targetError", overrides: { simplification: { targetTriangleCount: 60, targetError: Number.POSITIVE_INFINITY } } },
  ];

  for (const { label, overrides } of cases) {
    const outcome = await createStaticGeometryCandidate(baseRequest(overrides));
    assert.equal(outcome.kind, "INVALID_REQUEST", `case "${label}" expected INVALID_REQUEST, got ${outcome.kind}`);
  }
});

// --- F: not-ready fails closed ----------------------------------------------

void test("F: RSP-6B not-ready basis -> NOT_READY_FOR_SIMPLIFICATION, no simplifier call", async () => {
  const grid = buildUndulatingGridFixture(10);
  const notReadyPrep: GeometryPreparationResult = { ...prepare(grid.vertexCount, grid.indices), readyForDownstreamSimplification: false };
  const outcome = await createStaticGeometryCandidate(baseRequest({ geometryPreparationResult: notReadyPrep }));
  assert.equal(outcome.kind, "NOT_READY_FOR_SIMPLIFICATION");
});

// --- G: identity mismatch fails closed --------------------------------------

void test("G: preparation identity != request identity fails closed as IDENTITY_MISMATCH", async () => {
  const outcome = await createStaticGeometryCandidate(
    baseRequest({ identity: { ...IDENTITY, primitiveLocatorValue: "prim:DIFFERENT" } }),
  );
  assert.equal(outcome.kind, "IDENTITY_MISMATCH");
});

// --- H: unsupported primitive mode ------------------------------------------

void test("H: unsupported primitive mode/non-indexed -> explicit UNSUPPORTED_PRIMITIVE outcome", async () => {
  const nonIndexed = await createStaticGeometryCandidate(baseRequest({ indexed: false }));
  assert.equal(nonIndexed.kind, "UNSUPPORTED_PRIMITIVE");

  const nonTriangles = await createStaticGeometryCandidate(baseRequest({ mode: "TRIANGLE_STRIP" }));
  assert.equal(nonTriangles.kind, "UNSUPPORTED_PRIMITIVE");
});

// --- I: domain resource limit ------------------------------------------------

void test("I: input exceeding the explicit domain resource budget -> RESOURCE_LIMIT, no simplifier call", async () => {
  const outcome = await createStaticGeometryCandidate(
    baseRequest({ domainResourceBudget: { maxInputVertexCount: 10, maxInputTriangleCount: 10 } }),
  );
  assert.equal(outcome.kind, "RESOURCE_LIMIT");
});

// --- J/K: candidate index-buffer validity -----------------------------------

void test("J/K: candidate indices reference only the unchanged, original prepared vertex domain -- in range, triangle-aligned, no malformed value", async () => {
  const outcome = await createStaticGeometryCandidate(baseRequest());
  assert.equal(outcome.kind, "GENERATED");
  if (outcome.kind !== "GENERATED") return;
  const { candidate } = outcome;
  assert.equal(candidate.metrics.candidateStoredVertexCount, candidate.metrics.preparedVertexCountBeforeSimplification);
  assert.equal(candidate.indices.length % 3, 0);
  assert.ok(candidate.metrics.candidateReferencedVertexCount > 0);
  assert.ok(candidate.metrics.candidateReferencedVertexCount <= candidate.metrics.candidateStoredVertexCount);
  for (const index of candidate.indices) {
    assert.ok(Number.isInteger(index), `index ${String(index)} is not an integer`);
    assert.ok(index >= 0 && index < candidate.metrics.preparedVertexCountBeforeSimplification, `index ${String(index)} is outside the prepared vertex domain`);
  }
});

// --- L: no hidden sloppy/permissive/second-simplifier fallback -------------

void test("L: the meshoptimizer adapter calls only the admitted baseline simplify() and RSP-6E preservation-aware simplifyWithAttributes() APIs, and never the decoder/encoder/destructive subpaths", () => {
  // CORR6: this test's `forbiddenCallPatterns` list previously included
  // "MeshoptSimplifier.simplifyWithAttributes(" -- an obsolete RSP-6C-era
  // restriction. RSP-6E intentionally added the preservation-aware
  // `simplifyWithAttributes` path alongside the legacy baseline `simplify()`
  // path (see meshoptimizer-simplifier.ts's own doc comments and the O-series
  // tests in geometry-preservation.test.ts), so forbidding it here was
  // asserting against the current, accepted design rather than protecting
  // against a regression. The fix updates the regression semantically: it
  // keeps proving the baseline path is real and every decoder/encoder/
  // destructive API remains absent, while now proving (not merely
  // permitting) that the RSP-6E preservation-aware call is genuinely present.
  const adapterPath = fileURLToPath(new URL("./meshoptimizer-simplifier.ts", import.meta.url));
  const source = readFileSync(adapterPath, "utf8");

  assert.ok(source.includes("MeshoptSimplifier.simplify("), "must call the real, admitted baseline MeshoptSimplifier.simplify(...)");
  assert.ok(source.includes("MeshoptSimplifier.simplifyWithAttributes("), "RSP-6E's preservation-aware path must call the real MeshoptSimplifier.simplifyWithAttributes(...)");

  const forbiddenCallPatterns = [
    "MeshoptSimplifier.simplifySloppy(",
    "MeshoptSimplifier.simplifyWithUpdate(",
    "MeshoptSimplifier.simplifyPrune(",
    "MeshoptSimplifier.simplifyPoints(",
    "MeshoptSimplifier.compactMesh(",
    "MeshoptSimplifier.generatePositionRemap(",
  ];
  const forbiddenImportPatterns = [
    'from "meshoptimizer/decoder"',
    "from 'meshoptimizer/decoder'",
    'from "meshoptimizer/encoder"',
    "from 'meshoptimizer/encoder'",
    'from "meshoptimizer"',
    "from 'meshoptimizer'",
  ];
  for (const forbidden of [...forbiddenCallPatterns, ...forbiddenImportPatterns]) {
    assert.ok(!source.includes(forbidden), `meshoptimizer-simplifier.ts must never contain "${forbidden}"`);
  }

  // No second simplifier dependency: the only bare-specifier import this
  // file draws from meshoptimizer is "meshoptimizer/simplifier".
  const meshoptimizerImports = [...source.matchAll(/from\s+["'](meshoptimizer[^"']*)["']/g)].map((m) => m[1]);
  assert.deepEqual([...new Set(meshoptimizerImports)], ["meshoptimizer/simplifier"]);
});

// --- M: honest NO_REDUCTION --------------------------------------------------

void test("M: honest NO_REDUCTION when the baseline simplifier legitimately cannot reduce within the requested error budget", async () => {
  const pyramid = buildPyramidFixture();
  const prep = prepare(pyramid.vertexCount, pyramid.indices);
  const outcome = await createStaticGeometryCandidate({
    identity: IDENTITY,
    logicalOutputIdentity: LOGICAL_OUTPUT_IDENTITY,
    geometryPreparationResult: prep,
    mode: "TRIANGLES",
    indexed: true,
    vertexCount: pyramid.vertexCount,
    positions: pyramid.positions,
    indices: pyramid.indices,
    simplification: { targetTriangleCount: 1, targetError: 1e-7 },
    domainResourceBudget: GENEROUS_BUDGET,
  });
  assert.equal(outcome.kind, "NO_REDUCTION");
  if (outcome.kind === "NO_REDUCTION") {
    assert.equal(outcome.metrics.candidateTriangleCount, outcome.metrics.preparedTriangleCountBeforeSimplification);
    assert.equal(outcome.metrics.simplificationRemovedTriangleCount, 0);
    assert.equal(outcome.metrics.requestedTargetTriangleCount, 1);
    assert.equal(outcome.metrics.targetReached, false);
  }
});

// --- CORR1 item 5: targetError boundary acceptance ([0, 1] inclusive) ------

void test("CORR1 item 5: targetError boundary values 0 and 1 are both accepted (never rejected as INVALID_REQUEST)", async () => {
  const zero = await createStaticGeometryCandidate(baseRequest({ simplification: { targetTriangleCount: 60, targetError: 0 } }));
  assert.notEqual(zero.kind, "INVALID_REQUEST", `targetError=0 must not be rejected as INVALID_REQUEST (got reason: ${"reason" in zero ? zero.reason : "n/a"})`);

  const one = await createStaticGeometryCandidate(baseRequest({ simplification: { targetTriangleCount: 60, targetError: 1 } }));
  assert.notEqual(one.kind, "INVALID_REQUEST", `targetError=1 must not be rejected as INVALID_REQUEST (got reason: ${"reason" in one ? one.reason : "n/a"})`);
});

// --- CORR1 item 2: LogicalOutputIdentity pure passthrough -------------------

void test("CORR1 item 2: LogicalOutputIdentity is threaded through as an exact, byte-for-byte passthrough -- never recomputed, never derived", async () => {
  const outcomeA = await createStaticGeometryCandidate(baseRequest({ logicalOutputIdentity: LOGICAL_OUTPUT_IDENTITY }));
  assert.equal(outcomeA.kind, "GENERATED");
  if (outcomeA.kind === "GENERATED") {
    assert.equal(outcomeA.candidate.logicalOutputIdentity, LOGICAL_OUTPUT_IDENTITY);
  }

  // A DIFFERENT caller-supplied value must come back unchanged too -- this
  // package never substitutes, hashes, or otherwise derives its own value
  // (a hardcoded/ignored field would make both outcomes identical).
  const outcomeB = await createStaticGeometryCandidate(baseRequest({ logicalOutputIdentity: OTHER_LOGICAL_OUTPUT_IDENTITY }));
  assert.equal(outcomeB.kind, "GENERATED");
  if (outcomeB.kind === "GENERATED") {
    assert.equal(outcomeB.candidate.logicalOutputIdentity, OTHER_LOGICAL_OUTPUT_IDENTITY);
  }
  if (outcomeA.kind === "GENERATED" && outcomeB.kind === "GENERATED") {
    assert.notEqual(outcomeA.candidate.logicalOutputIdentity, outcomeB.candidate.logicalOutputIdentity);
  }
});

// --- CORR1 item 3: domain resource budget gates before the O(N) deep scan --

void test("CORR1 item 3: an over-budget request rejects as RESOURCE_LIMIT even when it ALSO contains a non-finite position -- proves the cheap budget gate runs before the O(N) finite-value scan, not after", async () => {
  const grid = buildUndulatingGridFixture(10);
  const nonFinitePositions = Float32Array.from(grid.positions);
  nonFinitePositions[0] = Number.NaN;

  const outcome = await createStaticGeometryCandidate(
    baseRequest({
      positions: nonFinitePositions,
      domainResourceBudget: { maxInputVertexCount: 10, maxInputTriangleCount: 10 },
    }),
  );
  // If the deep O(N) scan ran first (the pre-CORR1 ordering), this would
  // be INVALID_REQUEST (non-finite position found first). CORR1 requires
  // the cheap budget gate to run first, so this must be RESOURCE_LIMIT.
  assert.equal(outcome.kind, "RESOURCE_LIMIT");
});
