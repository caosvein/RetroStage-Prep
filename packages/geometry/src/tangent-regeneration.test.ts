/**
 * RSP-6F-D test group TG1-TG8: `repairTangentsForCandidate` exercised
 * end-to-end, against the REAL, admitted `meshoptimizer@1.2.0`
 * `'Compatible'`-flagged tangent generator (via this package's own
 * `meshoptimizer-tangents.ts` adapter) for every outcome that reaches
 * real generation -- never a mocked/hand-faked generator, mirroring
 * `static-candidate.test.ts`'s own "real vendor-verified call, never
 * mocked" discipline.
 *
 * SIGN-CONVENTION / DOUBLE-FLIP-DETECTION FIXTURE PAIR (TG4/TG4-mirrored):
 * a flat quad in the XY plane with `normal = (0,0,1)` for every vertex.
 * Fixture A's UV is the IDENTITY mapping (u tracks +X, v tracks +Y) --
 * analytically, `dPosition/du` points along `(1,0,0)` and
 * `dPosition/dv` along `(0,1,0)`, and (per the independently-verified
 * `bitangent = cross(normal, tangent.xyz) * tangent.w` convention --
 * see `meshoptimizer-tangents.ts`'s own doc comment) that requires
 * `tangent.xyz ≈ (1,0,0)` and `tangent.w === +1`. Fixture B is the SAME
 * geometry with U mirrored (`u' = 1 - u`) -- `dPosition/du'` now points
 * along `(-1,0,0)`, which analytically requires `tangent.w === -1`. A
 * single accidental sign flip anywhere in the adapter would make EXACTLY
 * ONE of these two fixtures assert the wrong `w` -- a double flip (a
 * no-op) would not be caught by this pair, which is expected and fine
 * (a double flip is harmless by construction).
 */
import { test } from "node:test";
import assert from "node:assert/strict";

import { createLogicalOutputIdentity, type LogicalOutputIdentity } from "@retrostage-prep/contracts";
import { repairTangentsForCandidate } from "./index.ts";
import type { GeometryAnalysisIdentity, TangentNecessityEvidence, TangentRepairRequest } from "./index.ts";

const IDENTITY: GeometryAnalysisIdentity = {
  sourceGraphHash: "sha256:rsp6fd-test-source",
  primitiveLocatorValue: "prim:0",
  meshLocatorValue: "mesh:0",
};
const LOGICAL_OUTPUT_IDENTITY: LogicalOutputIdentity = createLogicalOutputIdentity("logical-output:rsp6fd-test-fixture");

const GENEROUS_BUDGET = { maxTriangleCount: 10_000, maxCornerCount: 40_000, maxVertexCount: 10_000 };

const REQUIRED_EVIDENCE: TangentNecessityEvidence = {
  materialUsesTangentSpaceDetail: true,
  existingTangentPresent: false,
  topologyChanged: false,
  positionsChanged: false,
  normalSemanticAvailable: true,
  effectiveTexcoordSemanticAvailable: true,
};

// Flat quad: v0=(0,0,0), v1=(1,0,0), v2=(1,1,0), v3=(0,1,0), normal +Z,
// two CCW triangles [0,1,2] and [0,2,3].
const QUAD_POSITIONS = new Float32Array([0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 1, 0]);
const QUAD_NORMALS = new Float32Array([0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1]);
const QUAD_INDICES = new Uint32Array([0, 1, 2, 0, 2, 3]);
const QUAD_UV_IDENTITY = new Float32Array([0, 0, 1, 0, 1, 1, 0, 1]);
// Mirrored in U: u' = 1 - u.
const QUAD_UV_MIRRORED = new Float32Array([1, 0, 0, 0, 0, 1, 1, 1]);

function baseRequest(overrides: Partial<TangentRepairRequest>): TangentRepairRequest {
  return {
    necessityEvidence: REQUIRED_EVIDENCE,
    identity: IDENTITY,
    logicalOutputIdentity: LOGICAL_OUTPUT_IDENTITY,
    vertexCount: 4,
    indices: QUAD_INDICES,
    positions: QUAD_POSITIONS,
    normals: QUAD_NORMALS,
    effectiveUv: QUAD_UV_IDENTITY,
    resourceBudget: GENEROUS_BUDGET,
    ...overrides,
  };
}

void test("TG1: NOT_REQUIRED short-circuits before any generation attempt", async () => {
  const outcome = await repairTangentsForCandidate(
    baseRequest({ necessityEvidence: { ...REQUIRED_EVIDENCE, materialUsesTangentSpaceDetail: false } }),
  );
  assert.equal(outcome.kind, "NOT_REQUIRED");
});

void test("TG2: PRESERVED short-circuits before any generation attempt", async () => {
  const outcome = await repairTangentsForCandidate(
    baseRequest({ necessityEvidence: { ...REQUIRED_EVIDENCE, existingTangentPresent: true } }),
  );
  assert.equal(outcome.kind, "PRESERVED");
});

void test("TG3: necessity REQUIRED_BUT_INPUT_UNAVAILABLE maps to INPUT_UNAVAILABLE and never reaches generation", async () => {
  const outcome = await repairTangentsForCandidate(
    baseRequest({ necessityEvidence: { ...REQUIRED_EVIDENCE, normalSemanticAvailable: false } }),
  );
  assert.equal(outcome.kind, "INPUT_UNAVAILABLE");
});

void test("TG4: real generation against the real, admitted meshoptimizer tangent generator -- identity-UV quad yields tangent aligned with +X and w = +1", async () => {
  const outcome = await repairTangentsForCandidate(baseRequest({ effectiveUv: QUAD_UV_IDENTITY }));
  assert.equal(outcome.kind, "REGENERATED");
  if (outcome.kind !== "REGENERATED") {
    return;
  }
  assert.equal(outcome.candidate.tangents.length, 16);
  assert.equal(outcome.candidate.vertexCount, 4);
  assert.equal(outcome.candidate.generator.implementationCapability, "TANGENT_REGENERATION");
  assert.equal(outcome.candidate.generator.determinismClass, "LOGICALLY_DETERMINISTIC");
  assert.match(outcome.candidate.generator.implementationVersion, /^meshoptimizer@1\.2\.0\+rsp6fd-tangents-adapter-v1$/);
  for (let v = 0; v < 4; v += 1) {
    const x = outcome.candidate.tangents[v * 4];
    const y = outcome.candidate.tangents[v * 4 + 1];
    const z = outcome.candidate.tangents[v * 4 + 2];
    const w: number | undefined = outcome.candidate.tangents[v * 4 + 3];
    assert.ok(x !== undefined && y !== undefined && z !== undefined && w !== undefined, `vertex ${String(v)} tangent components must all be defined (tangents.length must be 16)`);
    assert.ok(Math.abs(x - 1) < 1e-4, `vertex ${String(v)} tangent.x expected ~1, got ${String(x)}`);
    assert.ok(Math.abs(y) < 1e-4, `vertex ${String(v)} tangent.y expected ~0, got ${String(y)}`);
    assert.ok(Math.abs(z) < 1e-4, `vertex ${String(v)} tangent.z expected ~0, got ${String(z)}`);
    assert.equal(w, 1, `vertex ${String(v)} tangent.w expected exactly +1 (double-flip-detection fixture A)`);
  }
});

void test("TG4-mirrored: the SAME quad with U mirrored yields tangent aligned with -X and w = -1 -- completes the double-flip-detection pair", async () => {
  const outcome = await repairTangentsForCandidate(baseRequest({ effectiveUv: QUAD_UV_MIRRORED }));
  assert.equal(outcome.kind, "REGENERATED");
  if (outcome.kind !== "REGENERATED") {
    return;
  }
  for (let v = 0; v < 4; v += 1) {
    const x = outcome.candidate.tangents[v * 4];
    const w: number | undefined = outcome.candidate.tangents[v * 4 + 3];
    assert.ok(x !== undefined && w !== undefined, `vertex ${String(v)} tangent.x/w must both be defined (tangents.length must be 16)`);
    assert.ok(Math.abs(x + 1) < 1e-4, `vertex ${String(v)} tangent.x expected ~-1, got ${String(x)}`);
    assert.equal(w, -1, `vertex ${String(v)} tangent.w expected exactly -1 (double-flip-detection fixture B)`);
  }
});

void test("TG5: resource budget exceeded -> RESOURCE_LIMIT, rejected before any corner-domain buffer is allocated", async () => {
  const outcome = await repairTangentsForCandidate(
    baseRequest({ resourceBudget: { maxTriangleCount: 1, maxCornerCount: 3, maxVertexCount: 4 } }),
  );
  assert.equal(outcome.kind, "RESOURCE_LIMIT");
});

void test("TG6: an out-of-range index in the request -> INPUT_UNAVAILABLE, rejected by deep shape validation before the third-party call", async () => {
  const badIndices = new Uint32Array([0, 1, 99, 0, 2, 3]);
  const outcome = await repairTangentsForCandidate(baseRequest({ indices: badIndices }));
  assert.equal(outcome.kind, "INPUT_UNAVAILABLE");
});

void test("TG7: a non-finite value in positions -> INPUT_UNAVAILABLE, rejected by deep shape validation before the third-party call", async () => {
  const badPositions = Float32Array.from(QUAD_POSITIONS);
  badPositions[0] = Number.NaN;
  const outcome = await repairTangentsForCandidate(baseRequest({ positions: badPositions }));
  assert.equal(outcome.kind, "INPUT_UNAVAILABLE");
});

void test("TG8: a mismatched normal-count (governing task: verify normal count == final candidate vertex-domain count before invoking the third-party call) -> INPUT_UNAVAILABLE via the cheap shape gate, before any deep scan or third-party call", async () => {
  const shortNormals = QUAD_NORMALS.slice(0, 9); // 3 vertices' worth instead of 4
  const outcome = await repairTangentsForCandidate(baseRequest({ normals: shortNormals }));
  assert.equal(outcome.kind, "INPUT_UNAVAILABLE");
});

void test("zero-triangle request is rejected by cheap shape validation (indices length must be a positive multiple of 3)", async () => {
  const outcome = await repairTangentsForCandidate(baseRequest({ indices: new Uint32Array(0) }));
  assert.equal(outcome.kind, "INPUT_UNAVAILABLE");
});

void test("SAF7 (RSP-6F-D Sec 19, pure-core level): a mismatched UV (effectiveUv) count -- the pure-core mirror of TG8's normal-count case -- verify UV element count == final candidate vertex-domain count * 2 before invoking the third-party call -> INPUT_UNAVAILABLE via the cheap shape gate, before any deep scan or third-party call", async () => {
  const shortUv = QUAD_UV_IDENTITY.slice(0, 6); // 3 vertices' worth (6 scalars) instead of 4 (8 scalars)
  const outcome = await repairTangentsForCandidate(baseRequest({ effectiveUv: shortUv }));
  assert.equal(outcome.kind, "INPUT_UNAVAILABLE");
});

void test("SAF4 (RSP-6F-D Sec 19, pure-core level): a nonzero indices length that is still not a multiple of 3 (malformed / invalid triangle shape, distinct from the zero-length case above) -> INPUT_UNAVAILABLE via the cheap shape gate", async () => {
  const malformedIndices = new Uint32Array([0, 1, 2, 3]); // 4 indices: one full triangle plus one dangling corner
  const outcome = await repairTangentsForCandidate(baseRequest({ indices: malformedIndices }));
  assert.equal(outcome.kind, "INPUT_UNAVAILABLE");
});
