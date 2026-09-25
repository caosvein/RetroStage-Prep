/**
 * RSP-6C §39 test matrix, items T-AE ("real worker/job"): real
 * `node:worker_threads` Worker instances (via `geometry-candidate-worker.ts`),
 * dispatched through `startGeometryCandidateJob`, mirroring
 * `geometry-preparation-job.test.ts`'s own discipline exactly.
 *
 * Fixture: the same independently-verified closed-manifold UV-sphere (130
 * vertices, 256 triangles, plus one deliberately unreferenced vertex) used
 * in `geometry-candidate-adapter.test.ts`, embedded directly as a `.gltf`
 * JSON document with a base64 data-URI buffer -- mirroring
 * `geometry-preparation-job.test.ts`'s own `buildGeometryPreparationPayload`
 * fixture-construction technique exactly (no on-disk file needed at this
 * layer; the worker's own `NodeIO#readJSON` path is what is under test).
 */
import assert from "node:assert/strict";
import { test } from "node:test";

import { ProcessingJobRunner, type ProcessingJobProgressEvent } from "@retrostage-prep/processing-jobs";
import { createMeshStructuralLocator, createPrimitiveStructuralLocator } from "@retrostage-prep/inspection";
import { createLogicalOutputIdentity, type LogicalOutputIdentity } from "@retrostage-prep/contracts";
import {
  GEOMETRY_PRESERVATION_EVALUATION_VERSION,
  notApplicable,
  RSP6E_PRESERVATION_EVALUATOR_IMPLEMENTATION_VERSION,
  STATIC_GEOMETRY_CANDIDATE_PRESERVATION_SIMPLIFIER_IMPLEMENTATION_VERSION,
  STATIC_GEOMETRY_CANDIDATE_VERSION,
  type GeometryCandidatePreservationEvaluation,
} from "@retrostage-prep/geometry";

import {
  createGeometryCandidateOnlyTrustedWorkerEntrypoints,
  findGeneratedCandidateIdentityMismatch,
  findGeneratedCandidatePreservationEvaluationIdentityMismatch,
  findMissingRequiredPreservationEvaluation,
  GEOMETRY_CANDIDATE_WORKER_ENTRYPOINT,
  startGeometryCandidateJob,
} from "./geometry-candidate-job.ts";
import { isGeometryCandidateWorkerPayload, isGeometryCandidateWorkerResult, type GeometryCandidateWorkerPayload } from "./geometry-candidate-worker-protocol.ts";

const GENEROUS_TIMEOUT_MS = 20_000;
const GENEROUS_CANDIDATE_BUDGET = { maxInputVertexCount: 10_000, maxInputTriangleCount: 10_000 };
/** CORR1: opaque to the worker/job trio, threaded through as pure passthrough only. */
const DEFAULT_LOGICAL_OUTPUT_IDENTITY: LogicalOutputIdentity = createLogicalOutputIdentity("logical-output:rsp6c-job-test-fixture");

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
  readonly closedManifoldVertexCount: number;
}

/** Same independently-verified UV-sphere construction as `geometry-candidate-adapter.test.ts`'s own `buildSphereWithOneUnreferencedVertex` -- deliberately duplicated (test-file self-containment, matching this repo's own established convention), not shared. */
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
  const closedManifoldVertexCount = southPoleIndex + 1;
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
  return { positions, indices, closedManifoldVertexCount };
}

function buildGeometryCandidatePayload(options?: {
  readonly primitiveLocator?: { readonly meshIndex: number; readonly primitiveIndex: number };
  readonly identityOverride?: GeometryCandidateWorkerPayload["identity"];
  readonly logicalOutputIdentityOverride?: LogicalOutputIdentity;
  readonly omitTranslationEligibility?: boolean;
  readonly simplification?: { readonly targetTriangleCount: number; readonly targetError: number };
  /** CORR2 §18: opt into a real `simplification.preservation` intent (routes the real worker through its preservation-aware path). */
  readonly preservation?: GeometryCandidateWorkerPayload["simplification"]["preservation"];
  readonly preservationResourceBudget?: GeometryCandidateWorkerPayload["preservationResourceBudget"];
  readonly preservationValidation?: GeometryCandidateWorkerPayload["preservationValidation"];
}): GeometryCandidateWorkerPayload {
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
  const sourceGraphHash = "sha256:candidate-job-test-source";
  const realIdentity = {
    sourceGraphHash,
    primitiveLocatorValue: createPrimitiveStructuralLocator(sourceGraphHash, 0, 0).value,
    meshLocatorValue: createMeshStructuralLocator(sourceGraphHash, 0).value,
  };
  const identity = options?.identityOverride ?? realIdentity;
  return {
    format: "gltf",
    gltfJson,
    resourceMap: { [bufferUri]: combined },
    primitiveLocator: options?.primitiveLocator ?? { meshIndex: 0, primitiveIndex: 0 },
    identity,
    logicalOutputIdentity: options?.logicalOutputIdentityOverride ?? DEFAULT_LOGICAL_OUTPUT_IDENTITY,
    maxTriangleCountForDeepAnalysis: 1_000_000,
    applyAutoSafeRepairs: true,
    // CORR1: build translationEligibility from the ACTUAL identity used on
    // this payload (respecting identityOverride), not always realIdentity --
    // RSP-6B's own readiness check requires translationEligibility.identity
    // to structurally match payload.identity exactly (including
    // contentSelectionIdentityValue, when present).
    ...(options?.omitTranslationEligibility === true ? {} : { translationEligibility: eligible(identity) }),
    simplification: {
      ...(options?.simplification ?? { targetTriangleCount: 100, targetError: 0.05 }),
      ...(options?.preservation === undefined ? {} : { preservation: options.preservation }),
    },
    domainResourceBudget: GENEROUS_CANDIDATE_BUDGET,
    ...(options?.preservationResourceBudget === undefined ? {} : { preservationResourceBudget: options.preservationResourceBudget }),
    ...(options?.preservationValidation === undefined ? {} : { preservationValidation: options.preservationValidation }),
  };
}

function assertNoThirdPartyRuntimeObjects(value: unknown, path: string): void {
  if (value === null || typeof value !== "object") {
    return;
  }
  if (value instanceof Uint32Array) {
    // RSP-6C §29: a Uint32Array is explicitly permitted on the wire
    // (structured-clone-safe, unlike a Map/Set/class instance).
    return;
  }
  assert.ok(!(value instanceof Map), `${path} is a Map, not plain-data-serializable JSON`);
  assert.ok(!(value instanceof Set), `${path} is a Set, not plain-data-serializable JSON`);
  const proto: unknown = Object.getPrototypeOf(value);
  assert.ok(
    proto === Object.prototype || proto === Array.prototype || proto === null,
    `${path} has an unexpected prototype (${String((proto as { constructor?: { name?: string } } | null)?.constructor?.name)}) -- expected a plain object or array, never a third-party class instance`,
  );
  if (Array.isArray(value)) {
    value.forEach((entry, index) => {
      assertNoThirdPartyRuntimeObjects(entry, `${path}[${String(index)}]`);
    });
    return;
  }
  for (const [key, entry] of Object.entries(value as Record<string, unknown>)) {
    assertNoThirdPartyRuntimeObjects(entry, `${path}.${key}`);
  }
}

function assertStructuredCloneSafe(value: unknown): void {
  const cloned: unknown = structuredClone(value);
  assert.deepEqual(cloned, value);
}

void test("startGeometryCandidateJob: T -- a real worker/job dispatch runs RSP-6B then RSP-6C and produces a GENERATED candidate with real reduction", async () => {
  const runner = new ProcessingJobRunner(createGeometryCandidateOnlyTrustedWorkerEntrypoints());
  const handle = startGeometryCandidateJob({ runner, payload: buildGeometryCandidatePayload(), timeoutMs: GENEROUS_TIMEOUT_MS });
  const outcome = await handle.outcome;
  assert.equal(outcome.state, "CANDIDATE_OUTCOME");
  if (outcome.state !== "CANDIDATE_OUTCOME") return;
  assert.equal(outcome.preparationResult.readyForDownstreamSimplification, true);
  assert.equal(outcome.preparationResult.metrics.vertexCountBefore, 131);
  assert.equal(outcome.preparationResult.metrics.vertexCountAfter, 130);
  assert.equal(outcome.candidateOutcome.kind, "GENERATED");
  if (outcome.candidateOutcome.kind === "GENERATED") {
    assert.equal(outcome.candidateOutcome.candidate.metrics.preparedTriangleCountBeforeSimplification, 256);
    assert.equal(outcome.candidateOutcome.candidate.metrics.candidateTriangleCount, 100);
    assert.ok(outcome.candidateOutcome.candidate.indices instanceof Uint32Array);
  }
});

void test("startGeometryCandidateJob: U -- the raw worker result contains no third-party runtime objects and is structured-clone-safe", async () => {
  const runner = new ProcessingJobRunner(createGeometryCandidateOnlyTrustedWorkerEntrypoints());
  const rawHandle = runner.startJob({
    workerEntrypoint: GEOMETRY_CANDIDATE_WORKER_ENTRYPOINT,
    payload: buildGeometryCandidatePayload(),
    resourceBudget: { timeoutMs: GENEROUS_TIMEOUT_MS },
  });
  const rawOutcome = await rawHandle.outcome;
  assert.equal(rawOutcome.state, "SUCCEEDED");
  if (rawOutcome.state !== "SUCCEEDED") return;
  const rawValue: unknown = rawOutcome.result.value;
  assert.ok(isGeometryCandidateWorkerResult(rawValue));
  assertNoThirdPartyRuntimeObjects(rawValue, "rawValue");
  assertStructuredCloneSafe(rawValue);
});

void test("startGeometryCandidateJob: V/W -- mismatched mesh/primitive locator vs. claimed identity fails closed as IDENTITY_MISMATCH, no candidate produced", async () => {
  const runner = new ProcessingJobRunner(createGeometryCandidateOnlyTrustedWorkerEntrypoints());

  const wrongMesh = await startGeometryCandidateJob({
    runner,
    payload: buildGeometryCandidatePayload({
      identityOverride: {
        sourceGraphHash: "sha256:candidate-job-test-source",
        primitiveLocatorValue: createPrimitiveStructuralLocator("sha256:candidate-job-test-source", 0, 0).value,
        meshLocatorValue: createMeshStructuralLocator("sha256:candidate-job-test-source", 7).value,
      },
    }),
    timeoutMs: GENEROUS_TIMEOUT_MS,
  }).outcome;
  assert.equal(wrongMesh.state, "IDENTITY_MISMATCH");

  const wrongPrimitive = await startGeometryCandidateJob({
    runner,
    payload: buildGeometryCandidatePayload({
      identityOverride: {
        sourceGraphHash: "sha256:candidate-job-test-source",
        primitiveLocatorValue: createPrimitiveStructuralLocator("sha256:candidate-job-test-source", 0, 9).value,
        meshLocatorValue: createMeshStructuralLocator("sha256:candidate-job-test-source", 0).value,
      },
    }),
    timeoutMs: GENEROUS_TIMEOUT_MS,
  }).outcome;
  assert.equal(wrongPrimitive.state, "IDENTITY_MISMATCH");
});

void test("startGeometryCandidateJob: X -- a fully matching identity (including sourceGraphHash) succeeds through the real worker/job path", async () => {
  const runner = new ProcessingJobRunner(createGeometryCandidateOnlyTrustedWorkerEntrypoints());
  const outcome = await startGeometryCandidateJob({ runner, payload: buildGeometryCandidatePayload(), timeoutMs: GENEROUS_TIMEOUT_MS }).outcome;
  assert.equal(outcome.state, "CANDIDATE_OUTCOME");
});

void test("startGeometryCandidateJob: Y -- an extremely short timeout produces TIMED_OUT, never a hang, and no candidate is adopted", async () => {
  const runner = new ProcessingJobRunner(createGeometryCandidateOnlyTrustedWorkerEntrypoints());
  const outcome = await startGeometryCandidateJob({ runner, payload: buildGeometryCandidatePayload(), timeoutMs: 1 }).outcome;
  assert.equal(outcome.state, "TIMED_OUT");
  assert.ok(!("candidateOutcome" in outcome));
});

void test("startGeometryCandidateJob: Z -- cancelling immediately after start resolves CANCELLED, and no candidate is adopted", async () => {
  const runner = new ProcessingJobRunner(createGeometryCandidateOnlyTrustedWorkerEntrypoints());
  const handle = startGeometryCandidateJob({ runner, payload: buildGeometryCandidatePayload(), timeoutMs: GENEROUS_TIMEOUT_MS });
  handle.cancel();
  const outcome = await handle.outcome;
  assert.equal(outcome.state, "CANCELLED");
  assert.ok(!("candidateOutcome" in outcome));
});

void test("startGeometryCandidateJob: AA -- a job started after a prior cancel/timeout on the same runner still runs to completion", async () => {
  const runner = new ProcessingJobRunner(createGeometryCandidateOnlyTrustedWorkerEntrypoints());
  const timedOut = await startGeometryCandidateJob({ runner, payload: buildGeometryCandidatePayload(), timeoutMs: 1 }).outcome;
  assert.equal(timedOut.state, "TIMED_OUT");

  const cancelled = startGeometryCandidateJob({ runner, payload: buildGeometryCandidatePayload(), timeoutMs: GENEROUS_TIMEOUT_MS });
  cancelled.cancel();
  assert.equal((await cancelled.outcome).state, "CANCELLED");

  const succeeded = await startGeometryCandidateJob({ runner, payload: buildGeometryCandidatePayload(), timeoutMs: GENEROUS_TIMEOUT_MS }).outcome;
  assert.equal(succeeded.state, "CANDIDATE_OUTCOME");
});

void test("startGeometryCandidateJob: AB -- a malformed worker result fails closed as MALFORMED_WORKER_RESULT, never adopted", () => {
  // The worker itself always returns a well-formed result (proven by
  // every other test in this file); this test proves the HOST-side guard
  // itself rejects a corrupted/incompatible shape rather than silently
  // trusting it -- exactly the same "treat the worker as an untrusted
  // peer" proof `geometry-preparation-worker-protocol.test.ts`-equivalent
  // coverage establishes for the RSP-6B trio (here, since there is no
  // dedicated protocol-guard test file for either trio, the guard is
  // exercised directly).
  assert.equal(isGeometryCandidateWorkerResult({ outcome: "CANDIDATE_OUTCOME" }), false);
  assert.equal(isGeometryCandidateWorkerResult({ outcome: "NOT_A_REAL_OUTCOME" }), false);
  assert.equal(isGeometryCandidateWorkerResult(null), false);
  assert.equal(isGeometryCandidateWorkerResult("a string"), false);
});

void test("startGeometryCandidateJob: AC -- an out-of-bounds primitive locator resolves PRIMITIVE_NOT_FOUND, never a worker crash", async () => {
  const runner = new ProcessingJobRunner(createGeometryCandidateOnlyTrustedWorkerEntrypoints());
  const outcome = await startGeometryCandidateJob({
    runner,
    payload: buildGeometryCandidatePayload({ primitiveLocator: { meshIndex: 0, primitiveIndex: 9 } }),
    timeoutMs: GENEROUS_TIMEOUT_MS,
  }).outcome;
  assert.equal(outcome.state, "PRIMITIVE_NOT_FOUND");
});

void test("startGeometryCandidateJob: AD -- an RSP-6B not-ready basis (no translationEligibility supplied) never reaches a GENERATED candidate", async () => {
  const runner = new ProcessingJobRunner(createGeometryCandidateOnlyTrustedWorkerEntrypoints());
  const outcome = await startGeometryCandidateJob({
    runner,
    payload: buildGeometryCandidatePayload({ omitTranslationEligibility: true }),
    timeoutMs: GENEROUS_TIMEOUT_MS,
  }).outcome;
  assert.equal(outcome.state, "CANDIDATE_OUTCOME");
  if (outcome.state === "CANDIDATE_OUTCOME") {
    assert.equal(outcome.preparationResult.readyForDownstreamSimplification, false);
    assert.equal(outcome.candidateOutcome.kind, "NOT_READY_FOR_SIMPLIFICATION");
  }
});


// ---------------------------------------------------------------------------
// CORR1 -- item 2 (LogicalOutputIdentity threading), item 4 (real worker
// progress), item 7 (host-side fail-closed identity check + malformed
// nested result), item 8 (five new tests A-E).
// ---------------------------------------------------------------------------

void test("CORR1 item 2/8-E: LogicalOutputIdentity survives the real worker/job boundary byte-for-byte unchanged", async () => {
  const runner = new ProcessingJobRunner(createGeometryCandidateOnlyTrustedWorkerEntrypoints());
  const payload = buildGeometryCandidatePayload();
  const outcome = await startGeometryCandidateJob({ runner, payload, timeoutMs: GENEROUS_TIMEOUT_MS }).outcome;
  assert.equal(outcome.state, "CANDIDATE_OUTCOME");
  if (outcome.state !== "CANDIDATE_OUTCOME") return;
  assert.equal(outcome.candidateOutcome.kind, "GENERATED");
  if (outcome.candidateOutcome.kind === "GENERATED") {
    assert.equal(outcome.candidateOutcome.candidate.logicalOutputIdentity, payload.logicalOutputIdentity);
  }
});

void test("CORR1 item 8-A: a claimed identity including a real contentSelectionIdentityValue succeeds through the real worker/job path and is preserved on the returned candidate", async () => {
  const runner = new ProcessingJobRunner(createGeometryCandidateOnlyTrustedWorkerEntrypoints());
  const sourceGraphHash = "sha256:candidate-job-test-source";
  const identityWithContentSelection = {
    sourceGraphHash,
    primitiveLocatorValue: createPrimitiveStructuralLocator(sourceGraphHash, 0, 0).value,
    meshLocatorValue: createMeshStructuralLocator(sourceGraphHash, 0).value,
    contentSelectionIdentityValue: "content-selection:rsp6c-job-test-whole-source",
  };
  const outcome = await startGeometryCandidateJob({
    runner,
    payload: buildGeometryCandidatePayload({ identityOverride: identityWithContentSelection }),
    timeoutMs: GENEROUS_TIMEOUT_MS,
  }).outcome;
  assert.equal(outcome.state, "CANDIDATE_OUTCOME");
  if (outcome.state !== "CANDIDATE_OUTCOME") return;
  assert.equal(outcome.candidateOutcome.kind, "GENERATED");
  if (outcome.candidateOutcome.kind === "GENERATED") {
    assert.equal(outcome.candidateOutcome.candidate.identity.contentSelectionIdentityValue, identityWithContentSelection.contentSelectionIdentityValue);
  }
});

void test("CORR1 item 4/8-B: real worker progress reports the four honest coarse phases, in order, with CANDIDATE_READY only for a GENERATED outcome", async () => {
  const runner = new ProcessingJobRunner(createGeometryCandidateOnlyTrustedWorkerEntrypoints());
  const progressEvents: ProcessingJobProgressEvent[] = [];
  const outcome = await startGeometryCandidateJob({
    runner,
    payload: buildGeometryCandidatePayload(),
    timeoutMs: GENEROUS_TIMEOUT_MS,
    onProgress: (event) => {
      progressEvents.push(event);
    },
  }).outcome;
  assert.equal(outcome.state, "CANDIDATE_OUTCOME");
  if (outcome.state === "CANDIDATE_OUTCOME") {
    assert.equal(outcome.candidateOutcome.kind, "GENERATED");
  }

  const phases = progressEvents.map((e) => e.phase);
  assert.deepEqual(phases, ["PARSING", "PREPARING", "SIMPLIFYING", "CANDIDATE_READY"]);
  assert.deepEqual(
    progressEvents.map((e) => [e.completed, e.total]),
    [
      [1, 4],
      [2, 4],
      [3, 4],
      [4, 4],
    ],
  );
});

void test("CORR2 item 6: real worker progress reports only PARSING/PREPARING (no SIMPLIFYING, no CANDIDATE_READY) for an outcome decided BEFORE the simplifier ever runs", async () => {
  // NOT_READY_FOR_SIMPLIFICATION is decided by a cheap RSP-6B-readiness
  // gate inside createStaticGeometryCandidate, strictly before the real
  // MeshoptSimplifier.simplify() call -- CORR1 over-claimed SIMPLIFYING
  // here too (on the false premise that the RSP-6C stage "genuinely ran
  // to completion in every case"); CORR2 fixes that overclaim, so a
  // caller can trust SIMPLIFYING to mean the real simplifier call
  // actually happened.
  const runner = new ProcessingJobRunner(createGeometryCandidateOnlyTrustedWorkerEntrypoints());
  const progressEvents: ProcessingJobProgressEvent[] = [];
  const outcome = await startGeometryCandidateJob({
    runner,
    payload: buildGeometryCandidatePayload({ omitTranslationEligibility: true }),
    timeoutMs: GENEROUS_TIMEOUT_MS,
    onProgress: (event) => {
      progressEvents.push(event);
    },
  }).outcome;
  assert.equal(outcome.state, "CANDIDATE_OUTCOME");
  if (outcome.state === "CANDIDATE_OUTCOME") {
    assert.equal(outcome.candidateOutcome.kind, "NOT_READY_FOR_SIMPLIFICATION");
  }
  const phases = progressEvents.map((e) => e.phase);
  assert.deepEqual(
    phases,
    ["PARSING", "PREPARING"],
    "SIMPLIFYING/CANDIDATE_READY must never be claimed for an outcome decided before the simplifier ever ran",
  );
});

void test("CORR1 item 8-C: source/resource bytes handed to the payload are unchanged after a real worker/job run", async () => {
  const runner = new ProcessingJobRunner(createGeometryCandidateOnlyTrustedWorkerEntrypoints());
  const payload = buildGeometryCandidatePayload();
  const resourceMap = payload.format === "gltf" ? payload.resourceMap : undefined;
  assert.ok(resourceMap !== undefined);
  const bufferUri = Object.keys(resourceMap)[0];
  assert.ok(bufferUri !== undefined);
  const originalBytes = resourceMap[bufferUri];
  assert.ok(originalBytes !== undefined);
  const snapshotBefore = Array.from(originalBytes);

  const outcome = await startGeometryCandidateJob({ runner, payload, timeoutMs: GENEROUS_TIMEOUT_MS }).outcome;
  assert.equal(outcome.state, "CANDIDATE_OUTCOME");

  assert.deepEqual(Array.from(originalBytes), snapshotBefore, "the payload's own resource bytes must be byte-for-byte unchanged after a real worker/job run");
});

// --- CORR1 item 2/7: host-side fail-closed identity/logicalOutputIdentity check (exercised directly) ---

void test("CORR1 item 2/7: findGeneratedCandidateIdentityMismatch -- matching identity and logicalOutputIdentity produce no mismatch", () => {
  const identity = { sourceGraphHash: "sha256:x", primitiveLocatorValue: "prim:0", meshLocatorValue: "mesh:0" };
  const logicalOutputIdentity = createLogicalOutputIdentity("logical-output:match");
  const candidateOutcome = {
    kind: "GENERATED" as const,
    candidate: {
      candidateVersion: STATIC_GEOMETRY_CANDIDATE_VERSION,
      identity,
      logicalOutputIdentity,
      indices: new Uint32Array([0, 1, 2]),
      metrics: {
        preparedVertexCountBeforeSimplification: 3,
        preparedTriangleCountBeforeSimplification: 2,
        candidateStoredVertexCount: 3,
        candidateReferencedVertexCount: 3,
        candidateTriangleCount: 1,
        inputIndexCount: 6,
        candidateIndexCount: 3,
        simplificationRemovedTriangleCount: 1,
        simplificationReductionFraction: 0.5,
        requestedTargetTriangleCount: 1,
        targetReached: true,
        meshoptimizerResultError: 0,
      },
      simplifier: { implementationCapability: "MESH_SIMPLIFICATION" as const, implementationVersion: "meshoptimizer@1.2.0+rsp6c-adapter-v1", determinismClass: "LOGICALLY_DETERMINISTIC" as const },
    },
  };
  const payload = buildGeometryCandidatePayload({ identityOverride: identity, logicalOutputIdentityOverride: logicalOutputIdentity });
  assert.equal(findGeneratedCandidateIdentityMismatch(candidateOutcome, payload), undefined);
});

void test("CORR1 item 2/7: findGeneratedCandidateIdentityMismatch -- a mismatched identity fails closed with a reason", () => {
  const payloadIdentity = { sourceGraphHash: "sha256:x", primitiveLocatorValue: "prim:0", meshLocatorValue: "mesh:0" };
  const candidateIdentity = { sourceGraphHash: "sha256:x", primitiveLocatorValue: "prim:DIFFERENT", meshLocatorValue: "mesh:0" };
  const logicalOutputIdentity = createLogicalOutputIdentity("logical-output:match");
  const candidateOutcome = {
    kind: "GENERATED" as const,
    candidate: {
      candidateVersion: STATIC_GEOMETRY_CANDIDATE_VERSION,
      identity: candidateIdentity,
      logicalOutputIdentity,
      indices: new Uint32Array([0, 1, 2]),
      metrics: {
        preparedVertexCountBeforeSimplification: 3,
        preparedTriangleCountBeforeSimplification: 2,
        candidateStoredVertexCount: 3,
        candidateReferencedVertexCount: 3,
        candidateTriangleCount: 1,
        inputIndexCount: 6,
        candidateIndexCount: 3,
        simplificationRemovedTriangleCount: 1,
        simplificationReductionFraction: 0.5,
        requestedTargetTriangleCount: 1,
        targetReached: true,
        meshoptimizerResultError: 0,
      },
      simplifier: { implementationCapability: "MESH_SIMPLIFICATION" as const, implementationVersion: "meshoptimizer@1.2.0+rsp6c-adapter-v1", determinismClass: "LOGICALLY_DETERMINISTIC" as const },
    },
  };
  const payload = buildGeometryCandidatePayload({ identityOverride: payloadIdentity, logicalOutputIdentityOverride: logicalOutputIdentity });
  const mismatch = findGeneratedCandidateIdentityMismatch(candidateOutcome, payload);
  assert.ok(mismatch !== undefined && mismatch.length > 0);
});

void test("CORR1 item 2/7: findGeneratedCandidateIdentityMismatch -- a mismatched logicalOutputIdentity fails closed with a reason", () => {
  const identity = { sourceGraphHash: "sha256:x", primitiveLocatorValue: "prim:0", meshLocatorValue: "mesh:0" };
  const payloadLogicalOutputIdentity = createLogicalOutputIdentity("logical-output:payload-value");
  const candidateLogicalOutputIdentity = createLogicalOutputIdentity("logical-output:different-candidate-value");
  const candidateOutcome = {
    kind: "GENERATED" as const,
    candidate: {
      candidateVersion: STATIC_GEOMETRY_CANDIDATE_VERSION,
      identity,
      logicalOutputIdentity: candidateLogicalOutputIdentity,
      indices: new Uint32Array([0, 1, 2]),
      metrics: {
        preparedVertexCountBeforeSimplification: 3,
        preparedTriangleCountBeforeSimplification: 2,
        candidateStoredVertexCount: 3,
        candidateReferencedVertexCount: 3,
        candidateTriangleCount: 1,
        inputIndexCount: 6,
        candidateIndexCount: 3,
        simplificationRemovedTriangleCount: 1,
        simplificationReductionFraction: 0.5,
        requestedTargetTriangleCount: 1,
        targetReached: true,
        meshoptimizerResultError: 0,
      },
      simplifier: { implementationCapability: "MESH_SIMPLIFICATION" as const, implementationVersion: "meshoptimizer@1.2.0+rsp6c-adapter-v1", determinismClass: "LOGICALLY_DETERMINISTIC" as const },
    },
  };
  const payload = buildGeometryCandidatePayload({ identityOverride: identity, logicalOutputIdentityOverride: payloadLogicalOutputIdentity });
  const mismatch = findGeneratedCandidateIdentityMismatch(candidateOutcome, payload);
  assert.ok(mismatch !== undefined && mismatch.length > 0);
});

void test("CORR1 item 2/7: findGeneratedCandidateIdentityMismatch -- a non-GENERATED outcome is never checked (nothing to mismatch)", () => {
  const payload = buildGeometryCandidatePayload();
  assert.equal(findGeneratedCandidateIdentityMismatch({ kind: "NOT_READY_FOR_SIMPLIFICATION", reason: "n/a" }, payload), undefined);
  assert.equal(findGeneratedCandidateIdentityMismatch({ kind: "RESOURCE_LIMIT", reason: "n/a" }, payload), undefined);
});

/**
 * RSP-6E §40/CORR1 Blocker B: minimal-but-type-correct
 * `GeometryCandidatePreservationEvaluation` fixture -- every nested
 * evidence field is a real, validly-shaped value (never `as any`), using
 * the real `notApplicable` helper for the boundary-retention evidence
 * fields exactly as `evaluateGeometryCandidatePreservation` itself would
 * report them when no UV/material-boundary evidence was supplied. Only
 * `identity`/`logicalOutputIdentity` vary per test -- these two fields are
 * the entire surface `findGeneratedCandidatePreservationEvaluationIdentityMismatch`
 * inspects.
 */
function buildPreservationEvaluationFixture(overrides: {
  readonly identity: GeometryCandidatePreservationEvaluation["identity"];
  readonly logicalOutputIdentity: LogicalOutputIdentity;
}): GeometryCandidatePreservationEvaluation {
  return {
    version: GEOMETRY_PRESERVATION_EVALUATION_VERSION,
    identity: overrides.identity,
    logicalOutputIdentity: overrides.logicalOutputIdentity,
    overallStatus: "READY",
    silhouette: { perView: [], worstMeasuredView: undefined, meanXorOverUnionOfMeasuredViews: undefined },
    thinParts: [],
    uvSeams: notApplicable("no UV data supplied (test fixture)"),
    materialBoundaries: notApplicable("no sibling primitives (test fixture)"),
    diagnostics: [],
    evaluator: { implementationCapability: "GEOMETRY_PRESERVATION_EVALUATION", implementationVersion: GEOMETRY_PRESERVATION_EVALUATION_VERSION, determinismClass: "LOGICALLY_DETERMINISTIC" },
  };
}

void test("RSP-6E §40/CORR1 Blocker B: findGeneratedCandidatePreservationEvaluationIdentityMismatch -- matching identity and logicalOutputIdentity produce no mismatch", () => {
  const identity = { sourceGraphHash: "sha256:x", primitiveLocatorValue: "prim:0", meshLocatorValue: "mesh:0" };
  const logicalOutputIdentity = createLogicalOutputIdentity("logical-output:preservation-match");
  const preservationEvaluation = { kind: "EVALUATED" as const, evaluation: buildPreservationEvaluationFixture({ identity, logicalOutputIdentity }) };
  const payload = buildGeometryCandidatePayload({ identityOverride: identity, logicalOutputIdentityOverride: logicalOutputIdentity });
  assert.equal(findGeneratedCandidatePreservationEvaluationIdentityMismatch(preservationEvaluation, payload), undefined);
});

void test("RSP-6E §40/CORR1 Blocker B: findGeneratedCandidatePreservationEvaluationIdentityMismatch -- a mismatched identity fails closed with a reason", () => {
  const payloadIdentity = { sourceGraphHash: "sha256:x", primitiveLocatorValue: "prim:0", meshLocatorValue: "mesh:0" };
  const evaluationIdentity = { sourceGraphHash: "sha256:x", primitiveLocatorValue: "prim:DIFFERENT", meshLocatorValue: "mesh:0" };
  const logicalOutputIdentity = createLogicalOutputIdentity("logical-output:preservation-match");
  const preservationEvaluation = { kind: "EVALUATED" as const, evaluation: buildPreservationEvaluationFixture({ identity: evaluationIdentity, logicalOutputIdentity }) };
  const payload = buildGeometryCandidatePayload({ identityOverride: payloadIdentity, logicalOutputIdentityOverride: logicalOutputIdentity });
  const mismatch = findGeneratedCandidatePreservationEvaluationIdentityMismatch(preservationEvaluation, payload);
  assert.ok(mismatch !== undefined && mismatch.length > 0);
});

void test("RSP-6E §40/CORR1 Blocker B: findGeneratedCandidatePreservationEvaluationIdentityMismatch -- a mismatched logicalOutputIdentity fails closed with a reason", () => {
  const identity = { sourceGraphHash: "sha256:x", primitiveLocatorValue: "prim:0", meshLocatorValue: "mesh:0" };
  const payloadLogicalOutputIdentity = createLogicalOutputIdentity("logical-output:preservation-payload-value");
  const evaluationLogicalOutputIdentity = createLogicalOutputIdentity("logical-output:preservation-different-value");
  const preservationEvaluation = { kind: "EVALUATED" as const, evaluation: buildPreservationEvaluationFixture({ identity, logicalOutputIdentity: evaluationLogicalOutputIdentity }) };
  const payload = buildGeometryCandidatePayload({ identityOverride: identity, logicalOutputIdentityOverride: payloadLogicalOutputIdentity });
  const mismatch = findGeneratedCandidatePreservationEvaluationIdentityMismatch(preservationEvaluation, payload);
  assert.ok(mismatch !== undefined && mismatch.length > 0);
});

void test("RSP-6E §40/CORR1 Blocker B: findGeneratedCandidatePreservationEvaluationIdentityMismatch -- a non-EVALUATED outcome, or no outcome at all, is never checked (nothing to mismatch)", () => {
  const payload = buildGeometryCandidatePayload();
  assert.equal(findGeneratedCandidatePreservationEvaluationIdentityMismatch(undefined, payload), undefined);
  assert.equal(findGeneratedCandidatePreservationEvaluationIdentityMismatch({ kind: "INVALID_REQUEST", reason: "n/a" }, payload), undefined);
  assert.equal(findGeneratedCandidatePreservationEvaluationIdentityMismatch({ kind: "RESOURCE_LIMIT", reason: "n/a" }, payload), undefined);
});

// --- CORR1 item 7/8-D: malformed NESTED result rejected, not just top-level shape ---

// ---------------------------------------------------------------------------
// CORR2 §19/Blocker 3: findMissingRequiredPreservationEvaluation -- the
// host-level fail-closed check, exercised directly against all 4 cases
// its own doc comment distinguishes.
// ---------------------------------------------------------------------------

function buildGeneratedCandidateOutcomeFixture(identity: GeometryCandidateWorkerPayload["identity"], logicalOutputIdentity: LogicalOutputIdentity) {
  return {
    kind: "GENERATED" as const,
    candidate: {
      candidateVersion: STATIC_GEOMETRY_CANDIDATE_VERSION,
      identity,
      logicalOutputIdentity,
      indices: new Uint32Array([0, 1, 2]),
      metrics: {
        preparedVertexCountBeforeSimplification: 3,
        preparedTriangleCountBeforeSimplification: 2,
        candidateStoredVertexCount: 3,
        candidateReferencedVertexCount: 3,
        candidateTriangleCount: 1,
        inputIndexCount: 6,
        candidateIndexCount: 3,
        simplificationRemovedTriangleCount: 1,
        simplificationReductionFraction: 0.5,
        requestedTargetTriangleCount: 1,
        targetReached: true,
        meshoptimizerResultError: 0,
      },
      simplifier: { implementationCapability: "MESH_SIMPLIFICATION" as const, implementationVersion: "meshoptimizer@1.2.0+rsp6c-adapter-v1", determinismClass: "LOGICALLY_DETERMINISTIC" as const },
    },
  };
}

void test("CORR2 §19-1: findMissingRequiredPreservationEvaluation -- preservationValidation absent means evaluation was never required, whatever preservationEvaluation is (even undefined, even a GENERATED candidate)", () => {
  const identity = { sourceGraphHash: "sha256:x", primitiveLocatorValue: "prim:0", meshLocatorValue: "mesh:0" };
  const logicalOutputIdentity = createLogicalOutputIdentity("logical-output:blk3-s1");
  const candidateOutcome = buildGeneratedCandidateOutcomeFixture(identity, logicalOutputIdentity);
  const payload = buildGeometryCandidatePayload({ identityOverride: identity, logicalOutputIdentityOverride: logicalOutputIdentity }); // no preservationValidation
  assert.equal(findMissingRequiredPreservationEvaluation(candidateOutcome, undefined, payload), false);
  assert.equal(
    findMissingRequiredPreservationEvaluation(candidateOutcome, { kind: "EVALUATED", evaluation: buildPreservationEvaluationFixture({ identity, logicalOutputIdentity }) }, payload),
    false,
  );
});

void test("CORR2 §19-2: findMissingRequiredPreservationEvaluation -- preservationValidation present but the candidate outcome is NOT GENERATED: nothing to validate, never a violation", () => {
  const identity = { sourceGraphHash: "sha256:x", primitiveLocatorValue: "prim:0", meshLocatorValue: "mesh:0" };
  const logicalOutputIdentity = createLogicalOutputIdentity("logical-output:blk3-s2");
  const payload = buildGeometryCandidatePayload({
    identityOverride: identity,
    logicalOutputIdentityOverride: logicalOutputIdentity,
    preservation: VALID_PRESERVATION_INTENT,
    preservationResourceBudget: VALID_PRESERVATION_RESOURCE_BUDGET,
    preservationValidation: VALID_PRESERVATION_VALIDATION_POLICY,
  });
  for (const nonGenerated of [
    { kind: "NOT_READY_FOR_SIMPLIFICATION" as const, reason: "n/a" },
    { kind: "RESOURCE_LIMIT" as const, reason: "n/a" },
    { kind: "PRESERVATION_INPUT_UNAVAILABLE" as const, reason: "n/a" },
  ]) {
    assert.equal(findMissingRequiredPreservationEvaluation(nonGenerated, undefined, payload), false, `kind=${nonGenerated.kind} carries nothing to validate`);
  }
});

void test("CORR2 §19-3: findMissingRequiredPreservationEvaluation -- preservationValidation present, GENERATED, and preservationEvaluation genuinely present (of ANY outcome kind) is never a violation", () => {
  const identity = { sourceGraphHash: "sha256:x", primitiveLocatorValue: "prim:0", meshLocatorValue: "mesh:0" };
  const logicalOutputIdentity = createLogicalOutputIdentity("logical-output:blk3-s3");
  const candidateOutcome = buildGeneratedCandidateOutcomeFixture(identity, logicalOutputIdentity);
  const payload = buildGeometryCandidatePayload({
    identityOverride: identity,
    logicalOutputIdentityOverride: logicalOutputIdentity,
    preservation: VALID_PRESERVATION_INTENT,
    preservationResourceBudget: VALID_PRESERVATION_RESOURCE_BUDGET,
    preservationValidation: VALID_PRESERVATION_VALIDATION_POLICY,
  });
  assert.equal(
    findMissingRequiredPreservationEvaluation(candidateOutcome, { kind: "EVALUATED", evaluation: buildPreservationEvaluationFixture({ identity, logicalOutputIdentity }) }, payload),
    false,
    "EVALUATED counts as an honest, real result -- the worker attempted evaluation",
  );
  assert.equal(findMissingRequiredPreservationEvaluation(candidateOutcome, { kind: "INVALID_REQUEST", reason: "n/a" }, payload), false);
  assert.equal(findMissingRequiredPreservationEvaluation(candidateOutcome, { kind: "RESOURCE_LIMIT", reason: "n/a" }, payload), false);
});

void test("CORR2 §19-4: findMissingRequiredPreservationEvaluation -- preservationValidation present, GENERATED, preservationEvaluation undefined: the genuine violation, fails closed as true", () => {
  const identity = { sourceGraphHash: "sha256:x", primitiveLocatorValue: "prim:0", meshLocatorValue: "mesh:0" };
  const logicalOutputIdentity = createLogicalOutputIdentity("logical-output:blk3-s4");
  const candidateOutcome = buildGeneratedCandidateOutcomeFixture(identity, logicalOutputIdentity);
  const payload = buildGeometryCandidatePayload({
    identityOverride: identity,
    logicalOutputIdentityOverride: logicalOutputIdentity,
    preservation: VALID_PRESERVATION_INTENT,
    preservationResourceBudget: VALID_PRESERVATION_RESOURCE_BUDGET,
    preservationValidation: VALID_PRESERVATION_VALIDATION_POLICY,
  });
  assert.equal(findMissingRequiredPreservationEvaluation(candidateOutcome, undefined, payload), true);
});

// CORR2 §19: `findMissingRequiredPreservationEvaluation`'s call site
// inside `startGeometryCandidateJob`'s own SUCCEEDED branch (this
// module, directly above) is a single unconditional `if (...) { return
// { state: "MALFORMED_WORKER_RESULT" }; }` -- this file's own established
// convention (see test "AB" above: "the guard is exercised directly", no
// mocked runner/worker exists anywhere in this suite) is to prove each
// host-side guard correct as a pure function, exactly as §19-1 through
// §19-4 above do; the one-line call site itself is verified by direct
// source inspection, matching how every other host-side guard in this
// file (`findGeneratedCandidateIdentityMismatch`,
// `findGeneratedCandidatePreservationEvaluationIdentityMismatch`) is
// covered.

// --- CORR1 item 7/8-D: malformed NESTED result rejected, not just top-level shape ---

function buildWellFormedNestedCandidateOutcomeResultShape(): Record<string, unknown> {
  return {
    outcome: "CANDIDATE_OUTCOME",
    preparation: {
      preparationVersion: "rsp6b.preparation.v1",
      identity: { sourceGraphHash: "sha256:x", primitiveLocatorValue: "prim:0", meshLocatorValue: "mesh:0" },
      normalization: { kind: "NO_CONVERSION_NEEDED" },
      repairAssessments: [],
      appliedRepairs: [],
      metrics: { vertexCountBefore: 3, vertexCountAfter: 3, triangleCountBefore: 1, triangleCountAfter: 1, countsChangedOnlyDueToTechnicalCleanup: true },
      readyForDownstreamSimplification: true,
      reviewRequiredReasons: [],
      blockedReasons: [],
      downstreamReadinessBlockedReasons: [],
    },
    mutationApplied: false,
    appliedRepairKinds: [],
    vertexStreamKnowledge: {},
    candidateOutcome: {
      kind: "GENERATED",
      candidate: {
        candidateVersion: STATIC_GEOMETRY_CANDIDATE_VERSION,
        identity: { sourceGraphHash: "sha256:x", primitiveLocatorValue: "prim:0", meshLocatorValue: "mesh:0" },
        logicalOutputIdentity: createLogicalOutputIdentity("logical-output:malformed-nested-test"),
        indices: new Uint32Array([0, 1, 2]),
        metrics: {
          preparedVertexCountBeforeSimplification: 3,
          preparedTriangleCountBeforeSimplification: 2,
          candidateStoredVertexCount: 3,
          candidateReferencedVertexCount: 3,
          candidateTriangleCount: 1,
          inputIndexCount: 6,
          candidateIndexCount: 3,
          simplificationRemovedTriangleCount: 1,
          simplificationReductionFraction: 0.5,
          requestedTargetTriangleCount: 1,
          targetReached: true,
          meshoptimizerResultError: 0,
        },
        simplifier: { implementationCapability: "MESH_SIMPLIFICATION", implementationVersion: "meshoptimizer@1.2.0+rsp6c-adapter-v1", determinismClass: "LOGICALLY_DETERMINISTIC" },
      },
    },
  };
}

void test("CORR1 item 7/8-D: a well-formed nested result (control case) is accepted", () => {
  assert.equal(isGeometryCandidateWorkerResult(buildWellFormedNestedCandidateOutcomeResultShape()), true);
});

void test("CORR1 item 7/8-D: a nested preparation result missing RSP-6B's own reason-array fields is rejected -- proves the real isPreparationResultWire guard replaced the old shallow duplicate (which never checked these fields)", () => {
  const malformed = buildWellFormedNestedCandidateOutcomeResultShape();
  const preparation = malformed.preparation as Record<string, unknown>;
  delete preparation.blockedReasons;
  delete preparation.downstreamReadinessBlockedReasons;
  assert.equal(isGeometryCandidateWorkerResult(malformed), false);
});

void test("CORR1 item 7/8-D: a nested candidate with the wrong candidateVersion is rejected", () => {
  const malformed = buildWellFormedNestedCandidateOutcomeResultShape();
  const candidateOutcome = malformed.candidateOutcome as Record<string, unknown>;
  const candidate = candidateOutcome.candidate as Record<string, unknown>;
  candidate.candidateVersion = "some-other-version";
  assert.equal(isGeometryCandidateWorkerResult(malformed), false);
});

void test("CORR1 item 7/8-D: a nested candidate with a malformed logicalOutputIdentity is rejected", () => {
  const malformed = buildWellFormedNestedCandidateOutcomeResultShape();
  const candidateOutcome = malformed.candidateOutcome as Record<string, unknown>;
  const candidate = candidateOutcome.candidate as Record<string, unknown>;
  candidate.logicalOutputIdentity = "";
  assert.equal(isGeometryCandidateWorkerResult(malformed), false);
});

void test("CORR1 item 7/8-D: a nested candidate whose indices length is not divisible by 3 is rejected", () => {
  const malformed = buildWellFormedNestedCandidateOutcomeResultShape();
  const candidateOutcome = malformed.candidateOutcome as Record<string, unknown>;
  const candidate = candidateOutcome.candidate as Record<string, unknown>;
  candidate.indices = new Uint32Array([0, 1]);
  assert.equal(isGeometryCandidateWorkerResult(malformed), false);
});

void test("CORR1 item 7/8-D: a nested candidate whose candidateIndexCount disagrees with the real indices buffer length is rejected", () => {
  const malformed = buildWellFormedNestedCandidateOutcomeResultShape();
  const candidateOutcome = malformed.candidateOutcome as Record<string, unknown>;
  const candidate = candidateOutcome.candidate as Record<string, unknown>;
  const metrics = candidate.metrics as Record<string, unknown>;
  metrics.candidateIndexCount = 999;
  assert.equal(isGeometryCandidateWorkerResult(malformed), false);
});

void test("CORR1 item 7/8-D: a nested candidate whose candidateTriangleCount disagrees with indices.length / 3 is rejected", () => {
  const malformed = buildWellFormedNestedCandidateOutcomeResultShape();
  const candidateOutcome = malformed.candidateOutcome as Record<string, unknown>;
  const candidate = candidateOutcome.candidate as Record<string, unknown>;
  const metrics = candidate.metrics as Record<string, unknown>;
  metrics.candidateTriangleCount = 999;
  assert.equal(isGeometryCandidateWorkerResult(malformed), false);
});

void test("CORR1 item 7/8-D: a nested candidate whose candidateStoredVertexCount is less than candidateReferencedVertexCount is rejected", () => {
  const malformed = buildWellFormedNestedCandidateOutcomeResultShape();
  const candidateOutcome = malformed.candidateOutcome as Record<string, unknown>;
  const candidate = candidateOutcome.candidate as Record<string, unknown>;
  const metrics = candidate.metrics as Record<string, unknown>;
  metrics.candidateStoredVertexCount = 1;
  metrics.candidateReferencedVertexCount = 3;
  assert.equal(isGeometryCandidateWorkerResult(malformed), false);
});

void test("CORR1 item 7/8-D: a nested candidate with the wrong implementationCapability or determinismClass is rejected", () => {
  const malformedCapability = buildWellFormedNestedCandidateOutcomeResultShape();
  const candidateA = ((malformedCapability.candidateOutcome as Record<string, unknown>).candidate as Record<string, unknown>).simplifier as Record<string, unknown>;
  candidateA.implementationCapability = "SOME_OTHER_CAPABILITY";
  assert.equal(isGeometryCandidateWorkerResult(malformedCapability), false);

  const malformedDeterminism = buildWellFormedNestedCandidateOutcomeResultShape();
  const candidateB = ((malformedDeterminism.candidateOutcome as Record<string, unknown>).candidate as Record<string, unknown>).simplifier as Record<string, unknown>;
  candidateB.determinismClass = "BITWISE_DETERMINISTIC";
  assert.equal(isGeometryCandidateWorkerResult(malformedDeterminism), false);
});

void test("CORR1 item 7/8-D: a nested candidate with an empty implementationVersion is rejected", () => {
  const malformed = buildWellFormedNestedCandidateOutcomeResultShape();
  const simplifier = ((malformed.candidateOutcome as Record<string, unknown>).candidate as Record<string, unknown>).simplifier as Record<string, unknown>;
  simplifier.implementationVersion = "";
  assert.equal(isGeometryCandidateWorkerResult(malformed), false);
});

void test("CORR3 Blocker 10/§10: a nested LEGACY (no `preservation` field) candidate with a non-empty but WRONG (stale) implementationVersion is rejected -- a merely non-empty string is no longer sufficient", () => {
  const malformed = buildWellFormedNestedCandidateOutcomeResultShape();
  const simplifier = ((malformed.candidateOutcome as Record<string, unknown>).candidate as Record<string, unknown>).simplifier as Record<string, unknown>;
  simplifier.implementationVersion = "meshoptimizer@0.0.1+some-stale-or-forged-adapter-version";
  assert.equal(isGeometryCandidateWorkerResult(malformed), false);
});

void test("CORR3 Blocker 10/§10: a nested PRESERVATION-AWARE candidate (`simplifier.preservation` present) with the correct STATIC_GEOMETRY_CANDIDATE_PRESERVATION_SIMPLIFIER_IMPLEMENTATION_VERSION is accepted (control case for the preservation-aware branch, previously untested)", () => {
  const wellFormed = buildWellFormedNestedCandidateOutcomeResultShape();
  const simplifier = ((wellFormed.candidateOutcome as Record<string, unknown>).candidate as Record<string, unknown>).simplifier as Record<string, unknown>;
  simplifier.implementationVersion = STATIC_GEOMETRY_CANDIDATE_PRESERVATION_SIMPLIFIER_IMPLEMENTATION_VERSION;
  simplifier.preservation = {};
  assert.equal(isGeometryCandidateWorkerResult(wellFormed), true);
});

void test("CORR3 Blocker 10/§10: a nested PRESERVATION-AWARE candidate (`simplifier.preservation` present) still reporting the LEGACY implementationVersion is rejected -- the two paths' version strings must never cross-validate each other", () => {
  const malformed = buildWellFormedNestedCandidateOutcomeResultShape();
  const simplifier = ((malformed.candidateOutcome as Record<string, unknown>).candidate as Record<string, unknown>).simplifier as Record<string, unknown>;
  // implementationVersion is already the LEGACY constant from the shared
  // well-formed fixture -- only add `preservation` to flip which exact
  // version string is now required.
  simplifier.preservation = {};
  assert.equal(isGeometryCandidateWorkerResult(malformed), false);
});

void test("CORR3 Blocker 10/§10: a nested LEGACY (no `preservation` field) candidate reporting the PRESERVATION-AWARE implementationVersion is rejected -- the two paths' version strings must never cross-validate each other", () => {
  const malformed = buildWellFormedNestedCandidateOutcomeResultShape();
  const simplifier = ((malformed.candidateOutcome as Record<string, unknown>).candidate as Record<string, unknown>).simplifier as Record<string, unknown>;
  simplifier.implementationVersion = STATIC_GEOMETRY_CANDIDATE_PRESERVATION_SIMPLIFIER_IMPLEMENTATION_VERSION;
  assert.equal(isGeometryCandidateWorkerResult(malformed), false);
});

// ---------------------------------------------------------------------------
// RSP-6E §40/CORR1 Blocker B: preservation payload/result guard fail-closed
// validation -- direct tests of `isGeometryCandidateWorkerPayload`'s new
// cross-field preservation checks and `isGeometryCandidateWorkerResult`'s
// new `preservationEvaluation` shallow guard. This package's convention is
// no standalone `*-worker-protocol.test.ts` file (six sibling protocol
// modules all rely on indirect job-level coverage instead) -- these tests
// keep that convention, living here alongside this file's own existing
// direct `isGeometryCandidateWorkerResult` proofs (the "CORR1 item 7/8-D"
// section above), rather than starting a new file.
// ---------------------------------------------------------------------------

const VALID_PRESERVATION_INTENT = {
  mode: "BASELINE",
  protectPrimitiveBorders: false,
  protectUvSeams: false,
  attributeWeights: [],
  fallback: "NONE",
} as const;

const VALID_PRESERVATION_VALIDATION_POLICY = {
  referenceViews: [{ viewId: "front", clipFromPreparedPosition: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1], rasterWidth: 32, rasterHeight: 32 }],
  gatePolicy: {},
};

const VALID_PRESERVATION_RESOURCE_BUDGET = {
  maxInputTriangleCount: 1000,
  maxProtectedEdgeCount: 1000,
  maxReferenceViewCount: 4,
  maxRasterWidth: 64,
  maxRasterHeight: 64,
  maxTotalRasterPixels: 100_000,
  maxAttributeScalarCount: 32,
  maxEdgeRecordsForPreservationAnalysis: 10_000,
  maxReportedMissingEdgeLocations: 100,
  maxReportedThinRegionLocations: 100,
};

void test("RSP-6E §40/CORR1 Blocker B: isGeometryCandidateWorkerPayload -- a legacy payload with no preservation fields at all is accepted (byte-for-byte pre-RSP-6E behavior)", () => {
  const payload = buildGeometryCandidatePayload();
  assert.equal(isGeometryCandidateWorkerPayload(payload), true);
});

void test("RSP-6E §40/CORR1 Blocker B: isGeometryCandidateWorkerPayload -- simplification.preservation together with a valid preservationResourceBudget (validation omitted) is accepted", () => {
  const payload = buildGeometryCandidatePayload();
  const withPreservation = {
    ...payload,
    simplification: { ...payload.simplification, preservation: VALID_PRESERVATION_INTENT },
    preservationResourceBudget: VALID_PRESERVATION_RESOURCE_BUDGET,
  };
  assert.equal(isGeometryCandidateWorkerPayload(withPreservation), true);
});

void test("RSP-6E §40/CORR1 Blocker B: isGeometryCandidateWorkerPayload -- simplification.preservation together with both preservationResourceBudget and a valid preservationValidation is accepted", () => {
  const payload = buildGeometryCandidatePayload();
  const withPreservation = {
    ...payload,
    simplification: { ...payload.simplification, preservation: VALID_PRESERVATION_INTENT },
    preservationResourceBudget: VALID_PRESERVATION_RESOURCE_BUDGET,
    preservationValidation: VALID_PRESERVATION_VALIDATION_POLICY,
  };
  assert.equal(isGeometryCandidateWorkerPayload(withPreservation), true);
});

void test("RSP-6E §40/CORR1 Blocker B: isGeometryCandidateWorkerPayload -- preservationResourceBudget present without simplification.preservation is rejected, not silently ignored", () => {
  const payload = buildGeometryCandidatePayload();
  const malformed = { ...payload, preservationResourceBudget: VALID_PRESERVATION_RESOURCE_BUDGET };
  assert.equal(isGeometryCandidateWorkerPayload(malformed), false);
});

void test("RSP-6E §40/CORR1 Blocker B: isGeometryCandidateWorkerPayload -- preservationValidation present without simplification.preservation is rejected, not silently ignored", () => {
  const payload = buildGeometryCandidatePayload();
  const malformed = { ...payload, preservationValidation: VALID_PRESERVATION_VALIDATION_POLICY };
  assert.equal(isGeometryCandidateWorkerPayload(malformed), false);
});

void test("RSP-6E §40/CORR1 Blocker B: isGeometryCandidateWorkerPayload -- simplification.preservation present without the REQUIRED preservationResourceBudget is rejected", () => {
  const payload = buildGeometryCandidatePayload();
  const malformed = { ...payload, simplification: { ...payload.simplification, preservation: VALID_PRESERVATION_INTENT } };
  assert.equal(isGeometryCandidateWorkerPayload(malformed), false);
});

void test("RSP-6E §40/CORR1 Blocker B: isGeometryCandidateWorkerPayload -- a malformed preservationResourceBudget (non-integer field) is rejected", () => {
  const payload = buildGeometryCandidatePayload();
  const malformed = {
    ...payload,
    simplification: { ...payload.simplification, preservation: VALID_PRESERVATION_INTENT },
    preservationResourceBudget: { ...VALID_PRESERVATION_RESOURCE_BUDGET, maxRasterWidth: 1.5 },
  };
  assert.equal(isGeometryCandidateWorkerPayload(malformed), false);
});

void test("RSP-6E §40/CORR1 Blocker B: isGeometryCandidateWorkerPayload -- a malformed preservationValidation (unrecognized gatePolicy.onViolation) is rejected", () => {
  const payload = buildGeometryCandidatePayload();
  const malformed = {
    ...payload,
    simplification: { ...payload.simplification, preservation: VALID_PRESERVATION_INTENT },
    preservationResourceBudget: VALID_PRESERVATION_RESOURCE_BUDGET,
    preservationValidation: {
      ...VALID_PRESERVATION_VALIDATION_POLICY,
      gatePolicy: { maxSilhouetteXorOverUnion: { limit: 0.1, onViolation: "NOT_A_REAL_DISPOSITION" } },
    },
  };
  assert.equal(isGeometryCandidateWorkerPayload(malformed), false);
});

// ---------------------------------------------------------------------------
// CORR2 §18: real-worker progress regression -- proving the exact
// corrected phase order (Blocker 2: VALIDATING_PRESERVATION reported
// BEFORE CANDIDATE_READY, never after) for a genuine preservation-aware
// request, running the REAL worker end to end (mirrors the CORR1 item
// 4/8-B legacy-phase test above, which already independently proves the
// legacy 4-phase order is unaffected).
// ---------------------------------------------------------------------------

void test("CORR2 §18: real worker progress reports the corrected 5-phase order PARSING->PREPARING->SIMPLIFYING->VALIDATING_PRESERVATION->CANDIDATE_READY for a preservation-aware request that also requests validation, with CANDIDATE_READY only after the real evaluation actually completed", async () => {
  const runner = new ProcessingJobRunner(createGeometryCandidateOnlyTrustedWorkerEntrypoints());
  const progressEvents: ProcessingJobProgressEvent[] = [];
  const outcome = await startGeometryCandidateJob({
    runner,
    payload: buildGeometryCandidatePayload({
      preservation: VALID_PRESERVATION_INTENT,
      preservationResourceBudget: VALID_PRESERVATION_RESOURCE_BUDGET,
      preservationValidation: VALID_PRESERVATION_VALIDATION_POLICY,
    }),
    timeoutMs: GENEROUS_TIMEOUT_MS,
    onProgress: (event) => {
      progressEvents.push(event);
    },
  }).outcome;
  assert.equal(outcome.state, "CANDIDATE_OUTCOME");
  if (outcome.state !== "CANDIDATE_OUTCOME") return;
  assert.equal(outcome.candidateOutcome.kind, "GENERATED");
  assert.notEqual(outcome.preservationEvaluation, undefined, "a preservation-validation-requesting request must have a real, completed preservationEvaluation by the time CANDIDATE_READY is ever claimed");

  const phases = progressEvents.map((e) => e.phase);
  assert.deepEqual(
    phases,
    ["PARSING", "PREPARING", "SIMPLIFYING", "VALIDATING_PRESERVATION", "CANDIDATE_READY"],
    "VALIDATING_PRESERVATION must be reported BEFORE CANDIDATE_READY, never after -- CORR2 Blocker 2",
  );
  assert.deepEqual(
    progressEvents.map((e) => [e.completed, e.total]),
    [
      [1, 5],
      [2, 5],
      [3, 5],
      [4, 5],
      [5, 5],
    ],
  );
});

void test("CORR2 §18: real worker progress reports the SAME 4-phase order (totalPhases stays 4, VALIDATING_PRESERVATION is never claimed) for a preservation-aware request that requests simplification ONLY, no validation", async () => {
  const runner = new ProcessingJobRunner(createGeometryCandidateOnlyTrustedWorkerEntrypoints());
  const progressEvents: ProcessingJobProgressEvent[] = [];
  const outcome = await startGeometryCandidateJob({
    runner,
    payload: buildGeometryCandidatePayload({
      preservation: VALID_PRESERVATION_INTENT,
      preservationResourceBudget: VALID_PRESERVATION_RESOURCE_BUDGET,
      // preservationValidation deliberately omitted.
    }),
    timeoutMs: GENEROUS_TIMEOUT_MS,
    onProgress: (event) => {
      progressEvents.push(event);
    },
  }).outcome;
  assert.equal(outcome.state, "CANDIDATE_OUTCOME");
  if (outcome.state !== "CANDIDATE_OUTCOME") return;
  assert.equal(outcome.candidateOutcome.kind, "GENERATED");
  assert.equal(outcome.preservationEvaluation, undefined, "no preservationValidation was requested, so no evaluation should have run at all");

  const phases = progressEvents.map((e) => e.phase);
  assert.deepEqual(
    phases,
    ["PARSING", "PREPARING", "SIMPLIFYING", "CANDIDATE_READY"],
    "a preservation-simplification-ONLY request (no validation requested) must report the same 4-phase shape as a legacy request -- VALIDATING_PRESERVATION is only ever claimed when validation was actually requested",
  );
  assert.deepEqual(
    progressEvents.map((e) => [e.completed, e.total]),
    [
      [1, 4],
      [2, 4],
      [3, 4],
      [4, 4],
    ],
  );
});


void test("RSP-6E §40/CORR1 Blocker B: isGeometryCandidateWorkerResult -- a well-formed EVALUATED preservationEvaluation (control case) is accepted", () => {
  const wellFormed = buildWellFormedNestedCandidateOutcomeResultShape();
  wellFormed.preservationEvaluation = {
    kind: "EVALUATED",
    evaluation: {
      version: "rsp6e.geometryCandidatePreservationEvaluation.v1",
      identity: { sourceGraphHash: "sha256:x", primitiveLocatorValue: "prim:0", meshLocatorValue: "mesh:0" },
      logicalOutputIdentity: createLogicalOutputIdentity("logical-output:malformed-nested-test"),
      overallStatus: "READY",
      silhouette: { perView: [], worstMeasuredView: undefined, meanXorOverUnionOfMeasuredViews: undefined },
      thinParts: [],
      uvSeams: { completeness: "NOT_APPLICABLE", reason: "test fixture" },
      materialBoundaries: { completeness: "NOT_APPLICABLE", reason: "test fixture" },
      diagnostics: [],
      evaluator: { implementationCapability: "GEOMETRY_PRESERVATION_EVALUATION", implementationVersion: RSP6E_PRESERVATION_EVALUATOR_IMPLEMENTATION_VERSION, determinismClass: "LOGICALLY_DETERMINISTIC" },
    },
  };
  assert.equal(isGeometryCandidateWorkerResult(wellFormed), true);
});

void test("RSP-6E §40/CORR1 Blocker B: isGeometryCandidateWorkerResult -- a preservationEvaluation with an unrecognized overallStatus is rejected", () => {
  const malformed = buildWellFormedNestedCandidateOutcomeResultShape();
  malformed.preservationEvaluation = {
    kind: "EVALUATED",
    evaluation: {
      version: "rsp6e.geometryCandidatePreservationEvaluation.v1",
      identity: { sourceGraphHash: "sha256:x", primitiveLocatorValue: "prim:0", meshLocatorValue: "mesh:0" },
      logicalOutputIdentity: createLogicalOutputIdentity("logical-output:malformed-nested-test"),
      overallStatus: "NOT_A_REAL_GATE_STATUS",
      silhouette: { perView: [], worstMeasuredView: undefined, meanXorOverUnionOfMeasuredViews: undefined },
      thinParts: [],
      uvSeams: { completeness: "NOT_APPLICABLE", reason: "test fixture" },
      materialBoundaries: { completeness: "NOT_APPLICABLE", reason: "test fixture" },
      diagnostics: [],
      evaluator: { implementationCapability: "GEOMETRY_PRESERVATION_EVALUATION", implementationVersion: RSP6E_PRESERVATION_EVALUATOR_IMPLEMENTATION_VERSION, determinismClass: "LOGICALLY_DETERMINISTIC" },
    },
  };
  assert.equal(isGeometryCandidateWorkerResult(malformed), false);
});

void test("RSP-6E §40/CORR1 Blocker B: isGeometryCandidateWorkerResult -- a preservationEvaluation with the wrong evaluator.implementationCapability is rejected", () => {
  const malformed = buildWellFormedNestedCandidateOutcomeResultShape();
  malformed.preservationEvaluation = {
    kind: "EVALUATED",
    evaluation: {
      version: "rsp6e.geometryCandidatePreservationEvaluation.v1",
      identity: { sourceGraphHash: "sha256:x", primitiveLocatorValue: "prim:0", meshLocatorValue: "mesh:0" },
      logicalOutputIdentity: createLogicalOutputIdentity("logical-output:malformed-nested-test"),
      overallStatus: "READY",
      silhouette: { perView: [], worstMeasuredView: undefined, meanXorOverUnionOfMeasuredViews: undefined },
      thinParts: [],
      uvSeams: { completeness: "NOT_APPLICABLE", reason: "test fixture" },
      materialBoundaries: { completeness: "NOT_APPLICABLE", reason: "test fixture" },
      diagnostics: [],
      evaluator: { implementationCapability: "SOME_OTHER_CAPABILITY", implementationVersion: RSP6E_PRESERVATION_EVALUATOR_IMPLEMENTATION_VERSION, determinismClass: "LOGICALLY_DETERMINISTIC" },
    },
  };
  assert.equal(isGeometryCandidateWorkerResult(malformed), false);
});

void test("RSP-6E §40/CORR1 Blocker B: isGeometryCandidateWorkerResult -- a preservationEvaluation with an empty evaluator.implementationVersion is rejected", () => {
  const malformed = buildWellFormedNestedCandidateOutcomeResultShape();
  malformed.preservationEvaluation = {
    kind: "EVALUATED",
    evaluation: {
      version: "rsp6e.geometryCandidatePreservationEvaluation.v1",
      identity: { sourceGraphHash: "sha256:x", primitiveLocatorValue: "prim:0", meshLocatorValue: "mesh:0" },
      logicalOutputIdentity: createLogicalOutputIdentity("logical-output:malformed-nested-test"),
      overallStatus: "READY",
      silhouette: { perView: [], worstMeasuredView: undefined, meanXorOverUnionOfMeasuredViews: undefined },
      thinParts: [],
      uvSeams: { completeness: "NOT_APPLICABLE", reason: "test fixture" },
      materialBoundaries: { completeness: "NOT_APPLICABLE", reason: "test fixture" },
      diagnostics: [],
      evaluator: { implementationCapability: "GEOMETRY_PRESERVATION_EVALUATION", implementationVersion: "", determinismClass: "LOGICALLY_DETERMINISTIC" },
    },
  };
  assert.equal(isGeometryCandidateWorkerResult(malformed), false);
});

void test("CORR3 Blocker 10/§10: a preservationEvaluation with a non-empty but WRONG (stale) evaluator.implementationVersion is rejected -- a merely non-empty string is no longer sufficient; the exact RSP6E_PRESERVATION_EVALUATOR_IMPLEMENTATION_VERSION is required", () => {
  const malformed = buildWellFormedNestedCandidateOutcomeResultShape();
  malformed.preservationEvaluation = {
    kind: "EVALUATED",
    evaluation: {
      version: "rsp6e.geometryCandidatePreservationEvaluation.v1",
      identity: { sourceGraphHash: "sha256:x", primitiveLocatorValue: "prim:0", meshLocatorValue: "mesh:0" },
      logicalOutputIdentity: createLogicalOutputIdentity("logical-output:malformed-nested-test"),
      overallStatus: "READY",
      silhouette: { perView: [], worstMeasuredView: undefined, meanXorOverUnionOfMeasuredViews: undefined },
      thinParts: [],
      uvSeams: { completeness: "NOT_APPLICABLE", reason: "test fixture" },
      materialBoundaries: { completeness: "NOT_APPLICABLE", reason: "test fixture" },
      diagnostics: [],
      evaluator: { implementationCapability: "GEOMETRY_PRESERVATION_EVALUATION", implementationVersion: "geometry-preservation-evaluator-v0-stale-or-forged", determinismClass: "LOGICALLY_DETERMINISTIC" },
    },
  };
  assert.equal(isGeometryCandidateWorkerResult(malformed), false);
});

void test("RSP-6E §40/CORR1 Blocker B: isGeometryCandidateWorkerResult -- INVALID_REQUEST/RESOURCE_LIMIT preservationEvaluation kinds are accepted with only a string reason, no evaluation payload required", () => {
  for (const kind of ["INVALID_REQUEST", "RESOURCE_LIMIT"] as const) {
    const wellFormed = buildWellFormedNestedCandidateOutcomeResultShape();
    wellFormed.preservationEvaluation = { kind, reason: "test fixture" };
    assert.equal(isGeometryCandidateWorkerResult(wellFormed), true, `preservationEvaluation.kind === "${kind}" must be accepted`);
  }
});
