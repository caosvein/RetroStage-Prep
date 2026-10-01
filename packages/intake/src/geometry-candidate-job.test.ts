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
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { ProcessingJobRunner, type ProcessingJobProgressEvent } from "@retrostage-prep/processing-jobs";
import { createMeshStructuralLocator, createPrimitiveStructuralLocator } from "@retrostage-prep/inspection";
import { createLogicalOutputIdentity, type LogicalOutputIdentity } from "@retrostage-prep/contracts";
import {
  GEOMETRY_POSITION_QUANTIZATION_CAPABILITY,
  GEOMETRY_PRECISION_CANDIDATE_VERSION,
  GEOMETRY_PRECISION_PARAMETERS_VERSION,
  GEOMETRY_PRESERVATION_EVALUATION_VERSION,
  measured,
  notApplicable,
  RSP6E_PRESERVATION_EVALUATOR_IMPLEMENTATION_VERSION,
  RSP6F_POSITION_QUANTIZATION_IMPLEMENTATION_VERSION,
  STATIC_GEOMETRY_CANDIDATE_PRESERVATION_SIMPLIFIER_IMPLEMENTATION_VERSION,
  STATIC_GEOMETRY_CANDIDATE_VERSION,
  TANGENT_REGENERATION_CAPABILITY,
  TANGENT_REGENERATION_IMPLEMENTATION_VERSION,
  type GeometryCandidatePreservationEvaluation,
  type TangentRepairOutcome,
} from "@retrostage-prep/geometry";
import {
  ASSET_TRANSLATION_PLAN_IMPLEMENTATION_VERSION,
  computeToolchainIdentity,
  createCapabilityManifest,
  createTechnicalRepairRegistry,
  type CapabilityManifest,
  type ToolchainManifest,
} from "@retrostage-prep/processing-ir";
import { ASSET_SEMANTICS_NORMALIZATION_VERSION } from "@retrostage-prep/asset-semantics";

import {
  createGeometryCandidateOnlyTrustedWorkerEntrypoints,
  findGeneratedCandidateIdentityMismatch,
  findGeneratedCandidatePreservationEvaluationIdentityMismatch,
  findGeneratedGeometryPrecisionOutcomeIdentityMismatch,
  findUnverifiedTangentRegenerationCapability,
  findMissingRequiredGeometryPrecisionOutcome,
  findMissingRequiredPreservationEvaluation,
  GEOMETRY_CANDIDATE_WORKER_ENTRYPOINT,
  startGeometryCandidateJob,
} from "./geometry-candidate-job.ts";
import { isGeometryCandidateWorkerPayload, isGeometryCandidateWorkerResult, type GeometryCandidateWorkerPayload, type TangentRegenerationResourceBudgetWire } from "./geometry-candidate-worker-protocol.ts";

const GENEROUS_TIMEOUT_MS = 20_000;
const GENEROUS_CANDIDATE_BUDGET = { maxInputVertexCount: 10_000, maxInputTriangleCount: 10_000 };
/** CORR1: opaque to the worker/job trio, threaded through as pure passthrough only. */
const DEFAULT_LOGICAL_OUTPUT_IDENTITY: LogicalOutputIdentity = createLogicalOutputIdentity("logical-output:rsp6c-job-test-fixture");
/**
 * CORR3 Blocker 1: Stage-30 (topology) and Stage-40 (Geometry Precision)
 * LogicalOutputIdentity values must be structurally DIFFERENT once Stage 40
 * materially exists in the resolved execution -- this fixture default is
 * deliberately a distinct string from DEFAULT_LOGICAL_OUTPUT_IDENTITY above,
 * mirroring real production behavior (see
 * `geometry-candidate-ladder-recipe.ts`'s own `computeTopologyIntermediateRecipeHash`
 * gating). Every real-worker `startGeometryCandidateJob` fixture below that
 * requests Geometry Precision supplies this as the payload's own
 * `geometryPrecisionLogicalOutputIdentity` -- required, since
 * `isGeometryCandidateWorkerPayload` now rejects a payload carrying
 * `geometryPrecision` without a paired `geometryPrecisionLogicalOutputIdentity`.
 */
const DEFAULT_GEOMETRY_PRECISION_LOGICAL_OUTPUT_IDENTITY: LogicalOutputIdentity = createLogicalOutputIdentity(
  "logical-output:rsp6c-job-test-fixture-geometry-precision",
);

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
  if (ArrayBuffer.isView(value)) {
    // RSP-6C §29 (generalized for item 23 / SAF-wire-safety, beyond the
    // original Uint32Array-only case): ANY TypedArray/DataView (e.g. the
    // Uint32Array indices RSP-6C already covered, plus the raw Uint8Array
    // buffer bytes a `resourceMap` legitimately carries) is explicitly
    // permitted on the wire -- every TypedArray is genuinely
    // structured-clone-safe, unlike a Map/Set/class instance, which is
    // what this whole scan exists to catch.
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

void test("startGeometryCandidateJob: item 23 (structured-clone/wire safety) -- the toolchainManifest/CapabilityManifest supplied to startGeometryCandidateJob (a real Map, per capability.ts's own createCapabilityManifest) never crosses into the payload actually dispatched across the worker boundary via ProcessingJobRunner.startJob", async () => {
  const runner = new ProcessingJobRunner(createGeometryCandidateOnlyTrustedWorkerEntrypoints());
  let capturedStartJobPayload: unknown;
  const originalStartJob = runner.startJob.bind(runner);
  runner.startJob = (options) => {
    capturedStartJobPayload = options.payload;
    return originalStartJob(options);
  };

  const payload = buildNormalMappedGridPayload({
    tangentRegeneration: { resourceBudget: GENEROUS_TANGENT_RESOURCE_BUDGET, applyToDocument: true },
  });
  const outcome = await startGeometryCandidateJob({
    runner,
    payload,
    timeoutMs: GENEROUS_TIMEOUT_MS,
    toolchainManifest: TEST_TOOLCHAIN_MANIFEST_WITH_TANGENT_REGENERATION,
    toolchainIdentity: TEST_TOOLCHAIN_IDENTITY_WITH_TANGENT_REGENERATION,
  }).outcome;
  assert.equal(outcome.state, "CANDIDATE_OUTCOME");
  if (outcome.state === "CANDIDATE_OUTCOME") {
    assert.equal(outcome.tangentRepairOutcome?.kind, "REGENERATED", "fixture sanity: the toolchainManifest-verified REGENERATED path must genuinely be exercised, not skipped");
  }

  assert.notEqual(capturedStartJobPayload, undefined, "fixture sanity: runner.startJob must genuinely have been called");
  const dispatchedPayloadRecord = capturedStartJobPayload as Record<string, unknown>;
  assert.ok(
    !("toolchainManifest" in dispatchedPayloadRecord),
    "the payload actually dispatched to runner.startJob must never carry a toolchainManifest key at all",
  );
  assert.ok(
    !("capabilities" in dispatchedPayloadRecord),
    "the payload actually dispatched to runner.startJob must never carry a capabilities key at all",
  );
  // The stronger, structural proof: no Map instance (which is exactly
  // what a real CapabilityManifest is -- see capability.ts's own
  // `new Map<string, CapabilityDescriptor>()`) exists anywhere in the
  // actually-dispatched payload, at any depth, and the whole payload
  // remains genuinely structured-clone-safe wire data.
  assertNoThirdPartyRuntimeObjects(capturedStartJobPayload, "dispatchedPayload");
  assertStructuredCloneSafe(capturedStartJobPayload);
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

// ---------------------------------------------------------------------------
// SAF9 / item 22 (RSP-6F-D Sec 19/22): "prove tangent work remains inside
// existing failure containment" -- the SAME generic timeout/cancellation
// proof as Y/Z/AA above (deliberately reusing `ProcessingJobRunner`'s own
// RSP-2D/RSP-5-PROC process-isolation semantics -- no tangent-specific
// worker infrastructure was created), but exercised over a real
// tangent-REQUIRED, tangent-REGENERATED payload instead of a
// tangent-agnostic one, so the proof genuinely covers the tangent path
// rather than merely asserting it "should" generalize.
// ---------------------------------------------------------------------------

void test("SAF9 / item 22 (a): an extremely short timeout during a real tangent-REQUIRED job produces TIMED_OUT, never a hang, and no candidate (partial or otherwise) is ever adopted", async () => {
  const runner = new ProcessingJobRunner(createGeometryCandidateOnlyTrustedWorkerEntrypoints());
  const payload = buildNormalMappedGridPayload({
    tangentRegeneration: { resourceBudget: GENEROUS_TANGENT_RESOURCE_BUDGET, applyToDocument: true },
  });
  const outcome = await startGeometryCandidateJob({
    runner,
    payload,
    timeoutMs: 1,
    toolchainManifest: TEST_TOOLCHAIN_MANIFEST_WITH_TANGENT_REGENERATION,
    toolchainIdentity: TEST_TOOLCHAIN_IDENTITY_WITH_TANGENT_REGENERATION,
  }).outcome;
  assert.equal(outcome.state, "TIMED_OUT");
  assert.ok(!("candidateOutcome" in outcome), "SAF9/22a: no candidate of any kind, partial or otherwise, on timeout");
});

void test("SAF9 / item 22 (b): cancelling immediately after start during a real tangent-REQUIRED job resolves CANCELLED, and no candidate (partial or otherwise) is ever adopted", async () => {
  const runner = new ProcessingJobRunner(createGeometryCandidateOnlyTrustedWorkerEntrypoints());
  const payload = buildNormalMappedGridPayload({
    tangentRegeneration: { resourceBudget: GENEROUS_TANGENT_RESOURCE_BUDGET, applyToDocument: true },
  });
  const handle = startGeometryCandidateJob({
    runner,
    payload,
    timeoutMs: GENEROUS_TIMEOUT_MS,
    toolchainManifest: TEST_TOOLCHAIN_MANIFEST_WITH_TANGENT_REGENERATION,
    toolchainIdentity: TEST_TOOLCHAIN_IDENTITY_WITH_TANGENT_REGENERATION,
  });
  handle.cancel();
  const outcome = await handle.outcome;
  assert.equal(outcome.state, "CANCELLED");
  assert.ok(!("candidateOutcome" in outcome), "SAF9/22b: no candidate of any kind, partial or otherwise, on cancellation");
});

void test("SAF9 / item 22 (c): after a timed-out and a cancelled tangent-REQUIRED job on the same runner, a subsequent SAFE tangent-REQUIRED job still runs to completion and genuinely reaches CANDIDATE_READY with a real REGENERATED tangent -- the failure containment is bounded per-job, never contaminates the runner", async () => {
  const runner = new ProcessingJobRunner(createGeometryCandidateOnlyTrustedWorkerEntrypoints());
  const tangentPayload = () =>
    buildNormalMappedGridPayload({
      tangentRegeneration: { resourceBudget: GENEROUS_TANGENT_RESOURCE_BUDGET, applyToDocument: true },
    });

  const timedOut = await startGeometryCandidateJob({
    runner,
    payload: tangentPayload(),
    timeoutMs: 1,
    toolchainManifest: TEST_TOOLCHAIN_MANIFEST_WITH_TANGENT_REGENERATION,
    toolchainIdentity: TEST_TOOLCHAIN_IDENTITY_WITH_TANGENT_REGENERATION,
  }).outcome;
  assert.equal(timedOut.state, "TIMED_OUT");

  const cancelled = startGeometryCandidateJob({
    runner,
    payload: tangentPayload(),
    timeoutMs: GENEROUS_TIMEOUT_MS,
    toolchainManifest: TEST_TOOLCHAIN_MANIFEST_WITH_TANGENT_REGENERATION,
    toolchainIdentity: TEST_TOOLCHAIN_IDENTITY_WITH_TANGENT_REGENERATION,
  });
  cancelled.cancel();
  assert.equal((await cancelled.outcome).state, "CANCELLED");

  const progressEvents: ProcessingJobProgressEvent[] = [];
  const succeeded = await startGeometryCandidateJob({
    runner,
    payload: tangentPayload(),
    timeoutMs: GENEROUS_TIMEOUT_MS,
    toolchainManifest: TEST_TOOLCHAIN_MANIFEST_WITH_TANGENT_REGENERATION,
    toolchainIdentity: TEST_TOOLCHAIN_IDENTITY_WITH_TANGENT_REGENERATION,
    onProgress: (event) => {
      progressEvents.push(event);
    },
  }).outcome;
  assert.equal(succeeded.state, "CANDIDATE_OUTCOME");
  if (succeeded.state !== "CANDIDATE_OUTCOME") return;
  assert.equal(succeeded.tangentRepairOutcome?.kind, "REGENERATED", "SAF9/22c: the subsequent safe job must genuinely regenerate real tangents, not merely complete");
  const phases = progressEvents.map((e) => e.phase);
  assert.ok(phases.includes("CANDIDATE_READY"), `SAF9/22c: the subsequent safe job must genuinely reach CANDIDATE_READY, got phases: ${JSON.stringify(phases)}`);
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

// ---------------------------------------------------------------------------
// ID-FIX: RSP-6F-D three-blocker correction, Blocker 3 --
// findUnverifiedTangentRegenerationCapability pure-function proofs.
// Mirrors this file's own established pure-unit-test pattern for the
// sibling identity checks above. See that function's own doc comment
// (geometry-candidate-job.ts) for the full identity-authority-chain
// reasoning this enforces.
// ---------------------------------------------------------------------------

const ID_FIX_REAL_GENERATOR_EVIDENCE = {
  implementationCapability: "TANGENT_REGENERATION" as const,
  implementationVersion: TANGENT_REGENERATION_IMPLEMENTATION_VERSION,
  determinismClass: "LOGICALLY_DETERMINISTIC" as const,
};

function buildRegeneratedTangentOutcomeForIdFix(generator: {
  readonly implementationCapability: "TANGENT_REGENERATION";
  readonly implementationVersion: string;
  readonly determinismClass: "LOGICALLY_DETERMINISTIC";
}): TangentRepairOutcome {
  return {
    kind: "REGENERATED",
    candidate: {
      contractVersion: "rsp6f-d.tangentRegeneration.v1",
      identity: { sourceGraphHash: "sha256:id-fix-fixture", primitiveLocatorValue: "id-fix-primitive", meshLocatorValue: "id-fix-mesh" },
      logicalOutputIdentity: DEFAULT_LOGICAL_OUTPUT_IDENTITY,
      tangents: new Float32Array([1, 0, 0, 1]),
      vertexCount: 1,
      generator,
    },
  };
}

void test("ID-FIX1: capability admitted at the exact real implementationVersion/determinismClass -- allowed (no violation reason)", () => {
  const outcome = buildRegeneratedTangentOutcomeForIdFix(ID_FIX_REAL_GENERATOR_EVIDENCE);
  const capabilities = createCapabilityManifest([
    { capability: TANGENT_REGENERATION_CAPABILITY, implementationVersion: TANGENT_REGENERATION_IMPLEMENTATION_VERSION, determinismClass: "LOGICALLY_DETERMINISTIC" },
  ]);
  assert.equal(findUnverifiedTangentRegenerationCapability(outcome, capabilities), undefined);
});

void test("ID-FIX2: capability missing entirely -- no capabilities manifest supplied at all -- fails closed with a reason naming the capability", () => {
  const outcome = buildRegeneratedTangentOutcomeForIdFix(ID_FIX_REAL_GENERATOR_EVIDENCE);
  const reason = findUnverifiedTangentRegenerationCapability(outcome, undefined);
  assert.notEqual(reason, undefined, "omitting the capabilities manifest must fail closed, never silently accept the REGENERATED result");
  assert.match(reason ?? "", /no CapabilityManifest was supplied/);
});

void test("ID-FIX2b: capability missing -- a real, non-empty manifest supplied but it does not admit TANGENT_REGENERATION at all -- fails closed", () => {
  const outcome = buildRegeneratedTangentOutcomeForIdFix(ID_FIX_REAL_GENERATOR_EVIDENCE);
  const capabilities = createCapabilityManifest([{ capability: "UNRELATED_CAPABILITY", implementationVersion: "unrelated@1.0.0", determinismClass: "LOGICALLY_DETERMINISTIC" }]);
  const reason = findUnverifiedTangentRegenerationCapability(outcome, capabilities);
  assert.notEqual(reason, undefined);
  assert.match(reason ?? "", /does not admit/);
});

void test("ID-FIX3: wrong version -- the manifest admits TANGENT_REGENERATION, but at a DIFFERENT implementationVersion than the real generator evidence -- fails closed", () => {
  const outcome = buildRegeneratedTangentOutcomeForIdFix(ID_FIX_REAL_GENERATOR_EVIDENCE);
  const capabilities = createCapabilityManifest([
    { capability: TANGENT_REGENERATION_CAPABILITY, implementationVersion: "meshoptimizer@0.9.0+stale-adapter", determinismClass: "LOGICALLY_DETERMINISTIC" },
  ]);
  const reason = findUnverifiedTangentRegenerationCapability(outcome, capabilities);
  assert.notEqual(reason, undefined, "a merely-present capability at the WRONG version must still fail closed -- never treated as sufficient merely because SOME version is admitted");
  assert.match(reason ?? "", /DIFFERENT version\/determinism/);
});

void test("ID-FIX4: changing the admitted implementationVersion changes whether the SAME REGENERATED outcome is verified -- the exact version, not merely presence, is what is checked", () => {
  const outcome = buildRegeneratedTangentOutcomeForIdFix(ID_FIX_REAL_GENERATOR_EVIDENCE);
  const capabilitiesCorrectVersion = createCapabilityManifest([
    { capability: TANGENT_REGENERATION_CAPABILITY, implementationVersion: TANGENT_REGENERATION_IMPLEMENTATION_VERSION, determinismClass: "LOGICALLY_DETERMINISTIC" },
  ]);
  const capabilitiesDifferentVersion = createCapabilityManifest([
    { capability: TANGENT_REGENERATION_CAPABILITY, implementationVersion: `${TANGENT_REGENERATION_IMPLEMENTATION_VERSION}-different`, determinismClass: "LOGICALLY_DETERMINISTIC" },
  ]);
  assert.equal(findUnverifiedTangentRegenerationCapability(outcome, capabilitiesCorrectVersion), undefined, "the correct version must verify cleanly");
  assert.notEqual(
    findUnverifiedTangentRegenerationCapability(outcome, capabilitiesDifferentVersion),
    undefined,
    "changing ONLY the admitted implementationVersion must change the verification result from allowed to fail-closed",
  );
});

void test("ID-FIX5: NOT_REQUIRED (or any non-REGENERATED outcome) with no capabilities manifest supplied at all is completely unaffected -- the check only ever applies to a genuine REGENERATED outcome", () => {
  const notRequired: TangentRepairOutcome = { kind: "NOT_REQUIRED", reason: "no bound material" };
  const preserved: TangentRepairOutcome = { kind: "PRESERVED", reason: "existing tangent still valid" };
  const capabilityUnavailable: TangentRepairOutcome = { kind: "CAPABILITY_UNAVAILABLE", reason: "no execution config supplied" };
  assert.equal(findUnverifiedTangentRegenerationCapability(notRequired, undefined), undefined);
  assert.equal(findUnverifiedTangentRegenerationCapability(preserved, undefined), undefined);
  assert.equal(findUnverifiedTangentRegenerationCapability(capabilityUnavailable, undefined), undefined);
  assert.equal(findUnverifiedTangentRegenerationCapability(undefined, undefined), undefined, "no tangent repair outcome at all carries nothing to verify");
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
    // RSP-6F-C §11: real evaluator runs, never NOT_APPLICABLE -- a
    // healthy zero-degeneracy MEASURED result mirrors what
    // evaluateGeometryCandidatePreservation itself would report for this
    // fixture's trivial (no real geometry) candidate.
    finalGeometryDegeneracy: measured({
      candidateTriangleCount: 0,
      preStage40ZeroAreaTriangleCount: 0,
      finalZeroAreaTriangleCount: 0,
      introducedZeroAreaTriangleCount: 0,
      introducedZeroAreaTriangleLocations: [],
      preStage40CollapsedEdgeCount: 0,
      finalCollapsedEdgeCount: 0,
      introducedCollapsedEdgeCount: 0,
      introducedCollapsedEdgeLocations: [],
    }),
    // RSP-6G-C: the evaluation shape now carries attribute-quantization
    // evidence and the gate-coverage record (both required fields).
    attributeQuantization: {
      normal: notApplicable("no NORMAL quantization requested (test fixture)"),
      texcoord: notApplicable("no TEXCOORD quantization requested (test fixture)"),
    },
    gateCoverage: { configuredKinds: [], evaluatedKinds: [], unmeasuredKinds: [], isEmpty: true },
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

void test("RSP-6F-C FP3/CORR3 Blocker 1: findGeneratedCandidatePreservationEvaluationIdentityMismatch -- when geometryPrecision was requested, the evaluation's logicalOutputIdentity is checked against the Stage-40 (geometryPrecisionLogicalOutputIdentity) final identity, never the Stage-30 (logicalOutputIdentity) topology identity", () => {
  // This is the pure host-side proof for RSP-6F-C §59's closing principle
  // ("the indices survived, therefore the geometry survived" is false):
  // the production check in geometry-candidate-job.ts already branches on
  // `payload.geometryPrecision !== undefined` to pick the expected
  // logicalOutputIdentity (CORR3 Blocker 1); this test exercises that
  // branch directly, which the pre-existing sibling tests above never do
  // (they all call `buildGeometryCandidatePayload()` with no
  // `geometryPrecision`, so they only ever cover the Stage-30/legacy
  // branch). The real-worker test at "startGeometryCandidateJob
  // (RSP-6F-B): geometryPrecision AND preservationValidation requested
  // together..." proves the happy path end-to-end but has no fixture for
  // what happens when the evaluation instead carries the Stage-30
  // identity -- this test supplies that missing negative case.
  const identity = { sourceGraphHash: "sha256:x", primitiveLocatorValue: "prim:0", meshLocatorValue: "mesh:0" };
  const stage30LogicalOutputIdentity = createLogicalOutputIdentity("logical-output:fp3-stage30-topology");
  const stage40LogicalOutputIdentity = createLogicalOutputIdentity("logical-output:fp3-stage40-final");
  const payload = {
    ...buildGeometryCandidatePayload({ identityOverride: identity, logicalOutputIdentityOverride: stage30LogicalOutputIdentity }),
    geometryPrecision: VALID_GEOMETRY_PRECISION_QUANTIZE_REQUEST,
    geometryPrecisionLogicalOutputIdentity: stage40LogicalOutputIdentity,
  };

  // Control: an evaluation whose own logicalOutputIdentity genuinely
  // equals the Stage-40 FINAL identity is accepted -- proves the Stage-40
  // value is the one actually being checked once geometryPrecision is
  // present, not merely tolerated as one of two acceptable values.
  const evaluationAgainstStage40 = { kind: "EVALUATED" as const, evaluation: buildPreservationEvaluationFixture({ identity, logicalOutputIdentity: stage40LogicalOutputIdentity }) };
  assert.equal(findGeneratedCandidatePreservationEvaluationIdentityMismatch(evaluationAgainstStage40, payload), undefined);

  // The false-assumption case this closes: an evaluation carrying the
  // Stage-30 TOPOLOGY identity instead of the Stage-40 final identity
  // must fail closed with a reason -- if the check silently accepted the
  // Stage-30 value once geometryPrecision was requested, this would be
  // exactly the "indices survived, therefore the geometry survived" bug
  // §59 requires closed.
  const evaluationAgainstStage30 = { kind: "EVALUATED" as const, evaluation: buildPreservationEvaluationFixture({ identity, logicalOutputIdentity: stage30LogicalOutputIdentity }) };
  const mismatch = findGeneratedCandidatePreservationEvaluationIdentityMismatch(evaluationAgainstStage30, payload);
  assert.ok(mismatch !== undefined && mismatch.length > 0, "an evaluation carrying the Stage-30 topology identity instead of the Stage-40 final identity must be rejected as a mismatch");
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
  assert.equal(findMissingRequiredPreservationEvaluation(candidateOutcome, undefined, undefined, payload), false);
  assert.equal(
    findMissingRequiredPreservationEvaluation(candidateOutcome, undefined, { kind: "EVALUATED", evaluation: buildPreservationEvaluationFixture({ identity, logicalOutputIdentity }) }, payload),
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
    assert.equal(findMissingRequiredPreservationEvaluation(nonGenerated, undefined, undefined, payload), false, `kind=${nonGenerated.kind} carries nothing to validate`);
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
    findMissingRequiredPreservationEvaluation(candidateOutcome, undefined, { kind: "EVALUATED", evaluation: buildPreservationEvaluationFixture({ identity, logicalOutputIdentity }) }, payload),
    false,
    "EVALUATED counts as an honest, real result -- the worker attempted evaluation",
  );
  assert.equal(findMissingRequiredPreservationEvaluation(candidateOutcome, undefined, { kind: "INVALID_REQUEST", reason: "n/a" }, payload), false);
  assert.equal(findMissingRequiredPreservationEvaluation(candidateOutcome, undefined, { kind: "RESOURCE_LIMIT", reason: "n/a" }, payload), false);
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
  assert.equal(findMissingRequiredPreservationEvaluation(candidateOutcome, undefined, undefined, payload), true);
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

// ---------------------------------------------------------------------------
// RSP-6F-C CORR1-PARSER: the worker-protocol result-union parser's own
// shallow-shape validation for the new SIMPLIFIER_EMPTY_RESULT outcome
// kind (isGeometryCandidateWorkerResult -> isCandidateOutcomeShallow's new
// "SIMPLIFIER_EMPTY_RESULT" case + the new isEmptyResultMetricsShallow
// helper, geometry-candidate-worker-protocol.ts) -- same direct-parser-test
// convention as the surrounding CORR1 item 7/8-D / RSP-6E §40 sections
// (this package deliberately has no standalone
// geometry-candidate-worker-protocol.test.ts file).
// ---------------------------------------------------------------------------

/** A well-formed nested SIMPLIFIER_EMPTY_RESULT candidateOutcome -- the honest, non-candidate-shaped `StaticGeometryCandidateEmptyResultMetrics` shape, never the full GENERATED `StaticGeometryCandidateMetrics`. */
function buildWellFormedEmptyResultCandidateOutcome(): Record<string, unknown> {
  return {
    kind: "SIMPLIFIER_EMPTY_RESULT",
    reason: "test fixture: MeshoptSimplifier.simplify() genuinely executed but returned a zero-length index buffer",
    metrics: {
      preparedVertexCountBeforeSimplification: 130,
      preparedTriangleCountBeforeSimplification: 256,
      requestedTargetTriangleCount: 1,
      meshoptimizerResultError: 0.61,
    },
  };
}

void test("RSP-6F-C CORR1-PARSER: a well-formed nested SIMPLIFIER_EMPTY_RESULT result (control case) is accepted", () => {
  const wellFormed = buildWellFormedNestedCandidateOutcomeResultShape();
  wellFormed.candidateOutcome = buildWellFormedEmptyResultCandidateOutcome();
  assert.equal(isGeometryCandidateWorkerResult(wellFormed), true);
});

void test("RSP-6F-C CORR1-PARSER: a SIMPLIFIER_EMPTY_RESULT result missing its reason string is rejected", () => {
  const malformed = buildWellFormedNestedCandidateOutcomeResultShape();
  const emptyResult = buildWellFormedEmptyResultCandidateOutcome();
  delete (emptyResult as { reason?: unknown }).reason;
  malformed.candidateOutcome = emptyResult;
  assert.equal(isGeometryCandidateWorkerResult(malformed), false);
});

void test("RSP-6F-C CORR1-PARSER: a SIMPLIFIER_EMPTY_RESULT result missing its metrics object entirely is rejected", () => {
  const malformed = buildWellFormedNestedCandidateOutcomeResultShape();
  const emptyResult = buildWellFormedEmptyResultCandidateOutcome();
  delete (emptyResult as { metrics?: unknown }).metrics;
  malformed.candidateOutcome = emptyResult;
  assert.equal(isGeometryCandidateWorkerResult(malformed), false);
});

void test("RSP-6F-C CORR1-PARSER: a SIMPLIFIER_EMPTY_RESULT result whose metrics is missing any one required field is rejected", () => {
  for (const field of ["preparedVertexCountBeforeSimplification", "preparedTriangleCountBeforeSimplification", "requestedTargetTriangleCount", "meshoptimizerResultError"]) {
    const malformed = buildWellFormedNestedCandidateOutcomeResultShape();
    const emptyResult = buildWellFormedEmptyResultCandidateOutcome();
    const metrics = emptyResult.metrics as Record<string, unknown>;
    delete metrics[field];
    malformed.candidateOutcome = emptyResult;
    assert.equal(isGeometryCandidateWorkerResult(malformed), false, `metrics missing "${field}" must be rejected`);
  }
});

void test("RSP-6F-C CORR1-PARSER: a SIMPLIFIER_EMPTY_RESULT result whose metrics carries a non-integer/negative count field is rejected", () => {
  for (const field of ["preparedVertexCountBeforeSimplification", "preparedTriangleCountBeforeSimplification", "requestedTargetTriangleCount"]) {
    const malformed = buildWellFormedNestedCandidateOutcomeResultShape();
    const emptyResult = buildWellFormedEmptyResultCandidateOutcome();
    const metrics = emptyResult.metrics as Record<string, unknown>;
    metrics[field] = -1;
    malformed.candidateOutcome = emptyResult;
    assert.equal(isGeometryCandidateWorkerResult(malformed), false, `metrics.${field} = -1 must be rejected`);

    const malformedFraction = buildWellFormedNestedCandidateOutcomeResultShape();
    const emptyResultFraction = buildWellFormedEmptyResultCandidateOutcome();
    const metricsFraction = emptyResultFraction.metrics as Record<string, unknown>;
    metricsFraction[field] = 1.5;
    malformedFraction.candidateOutcome = emptyResultFraction;
    assert.equal(isGeometryCandidateWorkerResult(malformedFraction), false, `metrics.${field} = 1.5 (non-integer) must be rejected`);
  }
});

void test("RSP-6F-C CORR1-PARSER: a SIMPLIFIER_EMPTY_RESULT result whose metrics.meshoptimizerResultError is non-finite is rejected", () => {
  for (const badValue of [Number.NaN, Number.POSITIVE_INFINITY, "0.5"]) {
    const malformed = buildWellFormedNestedCandidateOutcomeResultShape();
    const emptyResult = buildWellFormedEmptyResultCandidateOutcome();
    const metrics = emptyResult.metrics as Record<string, unknown>;
    metrics.meshoptimizerResultError = badValue;
    malformed.candidateOutcome = emptyResult;
    assert.equal(isGeometryCandidateWorkerResult(malformed), false, `metrics.meshoptimizerResultError = ${JSON.stringify(badValue)} must be rejected`);
  }
});

void test("RSP-6F-C CORR1-PARSER: a SIMPLIFIER_EMPTY_RESULT result carrying GENERATED-only candidate-shaped fields (a fabricated `candidate`) instead of the required honest `metrics` is rejected -- never lets a full candidate masquerade as a valid empty result", () => {
  const malformed = buildWellFormedNestedCandidateOutcomeResultShape();
  const wellFormedGenerated = buildWellFormedNestedCandidateOutcomeResultShape().candidateOutcome as Record<string, unknown>;
  malformed.candidateOutcome = {
    kind: "SIMPLIFIER_EMPTY_RESULT",
    reason: "test fixture: a forged empty-result outcome smuggling a real candidate",
    // Deliberately the GENERATED shape's own `candidate` field instead of
    // the required `metrics` field -- must be rejected, not silently
    // accepted as "close enough".
    candidate: (wellFormedGenerated.candidate as Record<string, unknown>),
  };
  assert.equal(isGeometryCandidateWorkerResult(malformed), false);
});

void test("RSP-6F-C CORR1-PARSER: a SIMPLIFIER_EMPTY_RESULT result whose metrics carries an extra GENERATED-only field (candidateTriangleCount) alongside the honest fields is still accepted -- the shallow validator checks required fields are present and well-typed, it does not reject unexpected additional properties", () => {
  const wellFormed = buildWellFormedNestedCandidateOutcomeResultShape();
  const emptyResult = buildWellFormedEmptyResultCandidateOutcome();
  (emptyResult.metrics as Record<string, unknown>).candidateTriangleCount = 0;
  wellFormed.candidateOutcome = emptyResult;
  assert.equal(isGeometryCandidateWorkerResult(wellFormed), true);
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
      version: GEOMETRY_PRESERVATION_EVALUATION_VERSION,
      identity: { sourceGraphHash: "sha256:x", primitiveLocatorValue: "prim:0", meshLocatorValue: "mesh:0" },
      logicalOutputIdentity: createLogicalOutputIdentity("logical-output:malformed-nested-test"),
      overallStatus: "READY",
      silhouette: { perView: [], worstMeasuredView: undefined, meanXorOverUnionOfMeasuredViews: undefined },
      thinParts: [],
      uvSeams: { completeness: "NOT_APPLICABLE", reason: "test fixture" },
      materialBoundaries: { completeness: "NOT_APPLICABLE", reason: "test fixture" },
      // RSP-6G-C (C2): the v2 wire shape always carries these two required fields.
      attributeQuantization: {
        normal: { completeness: "NOT_APPLICABLE", reason: "test fixture" },
        texcoord: { completeness: "NOT_APPLICABLE", reason: "test fixture" },
      },
      gateCoverage: { configuredKinds: [], evaluatedKinds: [], unmeasuredKinds: [], isEmpty: true },
      diagnostics: [],
      evaluator: { implementationCapability: "GEOMETRY_PRESERVATION_EVALUATION", implementationVersion: RSP6E_PRESERVATION_EVALUATOR_IMPLEMENTATION_VERSION, determinismClass: "LOGICALLY_DETERMINISTIC" },
    },
  };
  assert.equal(isGeometryCandidateWorkerResult(wellFormed), true);
});

/**
 * RSP-6G-C (C2): builds the well-formed v2 EVALUATED wire shape (the same
 * shape the control case above accepts) and lets one test mutate exactly
 * one of the two new required fields (`attributeQuantization`,
 * `gateCoverage`), so each rejection below is attributable to that single
 * mutation, never to an unrelated malformed field.
 */
function buildWireResultWithMutatedEvaluation(mutate: (evaluation: Record<string, unknown>) => void): Record<string, unknown> {
  const wire = buildWellFormedNestedCandidateOutcomeResultShape();
  const evaluation: Record<string, unknown> = {
    version: GEOMETRY_PRESERVATION_EVALUATION_VERSION,
    identity: { sourceGraphHash: "sha256:x", primitiveLocatorValue: "prim:0", meshLocatorValue: "mesh:0" },
    logicalOutputIdentity: createLogicalOutputIdentity("logical-output:malformed-nested-test"),
    overallStatus: "READY",
    silhouette: { perView: [], worstMeasuredView: undefined, meanXorOverUnionOfMeasuredViews: undefined },
    thinParts: [],
    uvSeams: { completeness: "NOT_APPLICABLE", reason: "test fixture" },
    materialBoundaries: { completeness: "NOT_APPLICABLE", reason: "test fixture" },
    attributeQuantization: {
      normal: {
        completeness: "MEASURED",
        value: {
          inputVertexCount: 4,
          changedVertexCount: 3,
          unchangedVertexCount: 1,
          maxAngularDeviationRadians: 0.05,
          meanAngularDeviationRadians: 0.02,
          zeroNormalCount: 0,
          levels: 8,
        },
      },
      texcoord: { completeness: "NOT_APPLICABLE", reason: "test fixture" },
    },
    gateCoverage: {
      configuredKinds: ["NORMAL_QUANTIZATION_DEVIATION", "INTRODUCED_DEGENERACY"],
      evaluatedKinds: ["NORMAL_QUANTIZATION_DEVIATION"],
      unmeasuredKinds: ["INTRODUCED_DEGENERACY"],
      isEmpty: false,
    },
    diagnostics: [],
    evaluator: { implementationCapability: "GEOMETRY_PRESERVATION_EVALUATION", implementationVersion: RSP6E_PRESERVATION_EVALUATOR_IMPLEMENTATION_VERSION, determinismClass: "LOGICALLY_DETERMINISTIC" },
  };
  mutate(evaluation);
  wire.preservationEvaluation = { kind: "EVALUATED", evaluation };
  return wire;
}

void test("RSP-6G-C (C2): isGeometryCandidateWorkerResult -- a v2 evaluation carrying measured NORMAL evidence and a partitioned gateCoverage (control case) is accepted", () => {
  assert.equal(isGeometryCandidateWorkerResult(buildWireResultWithMutatedEvaluation(() => undefined)), true);
});

void test("RSP-6G-C (C2): isGeometryCandidateWorkerResult -- a v2 evaluation missing the required attributeQuantization or gateCoverage field is rejected, never defaulted", () => {
  for (const field of ["attributeQuantization", "gateCoverage"] as const) {
    const wire = buildWireResultWithMutatedEvaluation((evaluation) => {
      delete evaluation[field];
    });
    assert.equal(isGeometryCandidateWorkerResult(wire), false, `dropping ${field} must be rejected`);
  }
});

void test("RSP-6G-C (C2): isGeometryCandidateWorkerResult -- an internally inconsistent gateCoverage (evaluated kind outside configured, isEmpty lie, unknown kind, non-partitioning evaluated/unmeasured, duplicate kinds) is rejected", () => {
  const rejects = (mutate: (coverage: Record<string, unknown>) => void): boolean =>
    isGeometryCandidateWorkerResult(
      buildWireResultWithMutatedEvaluation((evaluation) => {
        mutate(evaluation["gateCoverage"] as Record<string, unknown>);
      }),
    ) === false;
  assert.ok(rejects((coverage) => { coverage["evaluatedKinds"] = ["MISSING_UV_SEAM_EDGES"]; }), "evaluated kind outside configured");
  assert.ok(rejects((coverage) => { coverage["isEmpty"] = true; }), "isEmpty must equal 'nothing configured'");
  assert.ok(rejects((coverage) => { coverage["configuredKinds"] = ["NOT_A_KIND"]; coverage["evaluatedKinds"] = []; coverage["unmeasuredKinds"] = ["NOT_A_KIND"]; }), "unknown kind");
  assert.ok(rejects((coverage) => { coverage["unmeasuredKinds"] = []; }), "evaluated + unmeasured must partition configured");
  assert.ok(rejects((coverage) => { coverage["evaluatedKinds"] = ["NORMAL_QUANTIZATION_DEVIATION", "NORMAL_QUANTIZATION_DEVIATION"]; coverage["unmeasuredKinds"] = []; }), "duplicate evaluated kind");
  assert.ok(rejects((coverage) => { coverage["unmeasuredKinds"] = ["NORMAL_QUANTIZATION_DEVIATION"]; }), "a kind cannot be both evaluated and unmeasured");
});

void test("RSP-6G-C (C2): isGeometryCandidateWorkerResult -- malformed NORMAL-quantization metrics (negative deviation, changed+unchanged != input, non-finite) are rejected", () => {
  const rejects = (mutate: (normalValue: Record<string, unknown>) => void): boolean =>
    isGeometryCandidateWorkerResult(
      buildWireResultWithMutatedEvaluation((evaluation) => {
        const attributeQuantization = evaluation["attributeQuantization"] as { normal: { value: Record<string, unknown> } };
        mutate(attributeQuantization.normal.value);
      }),
    ) === false;
  assert.ok(rejects((metrics) => { metrics["maxAngularDeviationRadians"] = -0.1; }));
  assert.ok(rejects((metrics) => { metrics["changedVertexCount"] = 1_000_000; }));
  assert.ok(rejects((metrics) => { metrics["meanAngularDeviationRadians"] = Number.NaN; }));
});

void test("RSP-6E §40/CORR1 Blocker B: isGeometryCandidateWorkerResult -- a preservationEvaluation with an unrecognized overallStatus is rejected", () => {
  const malformed = buildWellFormedNestedCandidateOutcomeResultShape();
  malformed.preservationEvaluation = {
    kind: "EVALUATED",
    evaluation: {
      version: GEOMETRY_PRESERVATION_EVALUATION_VERSION,
      identity: { sourceGraphHash: "sha256:x", primitiveLocatorValue: "prim:0", meshLocatorValue: "mesh:0" },
      logicalOutputIdentity: createLogicalOutputIdentity("logical-output:malformed-nested-test"),
      overallStatus: "NOT_A_REAL_GATE_STATUS",
      silhouette: { perView: [], worstMeasuredView: undefined, meanXorOverUnionOfMeasuredViews: undefined },
      thinParts: [],
      uvSeams: { completeness: "NOT_APPLICABLE", reason: "test fixture" },
      materialBoundaries: { completeness: "NOT_APPLICABLE", reason: "test fixture" },
      // RSP-6G-C (C2): the v2 wire shape always carries these two required fields.
      attributeQuantization: {
        normal: { completeness: "NOT_APPLICABLE", reason: "test fixture" },
        texcoord: { completeness: "NOT_APPLICABLE", reason: "test fixture" },
      },
      gateCoverage: { configuredKinds: [], evaluatedKinds: [], unmeasuredKinds: [], isEmpty: true },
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
      version: GEOMETRY_PRESERVATION_EVALUATION_VERSION,
      identity: { sourceGraphHash: "sha256:x", primitiveLocatorValue: "prim:0", meshLocatorValue: "mesh:0" },
      logicalOutputIdentity: createLogicalOutputIdentity("logical-output:malformed-nested-test"),
      overallStatus: "READY",
      silhouette: { perView: [], worstMeasuredView: undefined, meanXorOverUnionOfMeasuredViews: undefined },
      thinParts: [],
      uvSeams: { completeness: "NOT_APPLICABLE", reason: "test fixture" },
      materialBoundaries: { completeness: "NOT_APPLICABLE", reason: "test fixture" },
      // RSP-6G-C (C2): the v2 wire shape always carries these two required fields.
      attributeQuantization: {
        normal: { completeness: "NOT_APPLICABLE", reason: "test fixture" },
        texcoord: { completeness: "NOT_APPLICABLE", reason: "test fixture" },
      },
      gateCoverage: { configuredKinds: [], evaluatedKinds: [], unmeasuredKinds: [], isEmpty: true },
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
      version: GEOMETRY_PRESERVATION_EVALUATION_VERSION,
      identity: { sourceGraphHash: "sha256:x", primitiveLocatorValue: "prim:0", meshLocatorValue: "mesh:0" },
      logicalOutputIdentity: createLogicalOutputIdentity("logical-output:malformed-nested-test"),
      overallStatus: "READY",
      silhouette: { perView: [], worstMeasuredView: undefined, meanXorOverUnionOfMeasuredViews: undefined },
      thinParts: [],
      uvSeams: { completeness: "NOT_APPLICABLE", reason: "test fixture" },
      materialBoundaries: { completeness: "NOT_APPLICABLE", reason: "test fixture" },
      // RSP-6G-C (C2): the v2 wire shape always carries these two required fields.
      attributeQuantization: {
        normal: { completeness: "NOT_APPLICABLE", reason: "test fixture" },
        texcoord: { completeness: "NOT_APPLICABLE", reason: "test fixture" },
      },
      gateCoverage: { configuredKinds: [], evaluatedKinds: [], unmeasuredKinds: [], isEmpty: true },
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
      version: GEOMETRY_PRESERVATION_EVALUATION_VERSION,
      identity: { sourceGraphHash: "sha256:x", primitiveLocatorValue: "prim:0", meshLocatorValue: "mesh:0" },
      logicalOutputIdentity: createLogicalOutputIdentity("logical-output:malformed-nested-test"),
      overallStatus: "READY",
      silhouette: { perView: [], worstMeasuredView: undefined, meanXorOverUnionOfMeasuredViews: undefined },
      thinParts: [],
      uvSeams: { completeness: "NOT_APPLICABLE", reason: "test fixture" },
      materialBoundaries: { completeness: "NOT_APPLICABLE", reason: "test fixture" },
      // RSP-6G-C (C2): the v2 wire shape always carries these two required fields.
      attributeQuantization: {
        normal: { completeness: "NOT_APPLICABLE", reason: "test fixture" },
        texcoord: { completeness: "NOT_APPLICABLE", reason: "test fixture" },
      },
      gateCoverage: { configuredKinds: [], evaluatedKinds: [], unmeasuredKinds: [], isEmpty: true },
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

// ---------------------------------------------------------------------------
// RSP-6F-B: Stage 40 Geometry Precision, threaded through the real
// worker/job path exactly like RSP-6E preservation evaluation above --
// same three-part treatment (real-execution proof, direct host-side
// identity-mismatch guard, direct host-side missing-required guard).
// ---------------------------------------------------------------------------

const GENEROUS_BASIS_RESOURCE_BUDGET = { maxMeshPrimitiveCount: 10, maxAggregatePositionVertexCount: 10_000, maxAggregatePositionScalarCount: 100_000 };
const GENEROUS_QUANTIZATION_RESOURCE_BUDGET = { maxVertexCount: 10_000, maxScalarCount: 100_000, maxOutputBufferBytes: 10_000_000 };
const VALID_GEOMETRY_PRECISION_QUANTIZE_REQUEST = {
  geometryPrecisionIntent: "PRECISION_MEDIUM" as const,
  positionPolicy: { kind: "QUANTIZE" as const, step: 0.05 },
  basisResourceBudget: GENEROUS_BASIS_RESOURCE_BUDGET,
  quantizationResourceBudget: GENEROUS_QUANTIZATION_RESOURCE_BUDGET,
  applyToDocument: false,
};

void test("startGeometryCandidateJob (RSP-6F-B): a real worker/job dispatch with geometryPrecision requested produces a GENERATED Stage-40 candidate over the real RSP-6C-generated topology (GENERATED_TOPOLOGY_CANDIDATE), and reports the honest 5-phase progress order PARSING->PREPARING->SIMPLIFYING->QUANTIZING_GEOMETRY->CANDIDATE_READY", async () => {
  const runner = new ProcessingJobRunner(createGeometryCandidateOnlyTrustedWorkerEntrypoints());
  const events: ProcessingJobProgressEvent[] = [];
  const handle = startGeometryCandidateJob({
    runner,
    payload: {
      ...buildGeometryCandidatePayload(),
      geometryPrecision: VALID_GEOMETRY_PRECISION_QUANTIZE_REQUEST,
      geometryPrecisionLogicalOutputIdentity: DEFAULT_GEOMETRY_PRECISION_LOGICAL_OUTPUT_IDENTITY,
    },
    timeoutMs: GENEROUS_TIMEOUT_MS,
    onProgress: (event) => events.push(event),
  });
  const outcome = await handle.outcome;
  assert.equal(outcome.state, "CANDIDATE_OUTCOME");
  if (outcome.state !== "CANDIDATE_OUTCOME") return;
  assert.equal(outcome.candidateOutcome.kind, "GENERATED", "fixture sanity: RSP-6C's own real reduction must have produced a GENERATED candidate for Stage 40 to run against");
  assert.notEqual(outcome.geometryPrecisionOutcome, undefined);
  assert.equal(outcome.geometryPrecisionOutcome?.kind, "GENERATED", `expected a real GENERATED Stage-40 candidate, got ${JSON.stringify(outcome.geometryPrecisionOutcome)}`);
  if (outcome.geometryPrecisionOutcome?.kind === "GENERATED") {
    assert.equal(outcome.geometryPrecisionOutcome.candidate.topologyBasisKind, "GENERATED_TOPOLOGY_CANDIDATE");
    assert.ok(outcome.geometryPrecisionOutcome.candidate.positions instanceof Float32Array);
    assert.equal(outcome.geometryPrecisionOutcome.candidate.positions.length, outcome.candidateOutcome.candidate.metrics.candidateStoredVertexCount * 3);
    assert.equal(outcome.geometryPrecisionOutcome.candidate.parameters.position.kind, "QUANTIZE");

    // RSP-6F-A+B CORR4 SS27 IDREAL1: the SAME real, end-to-end worker
    // dispatch this test already exercises also proves -- not merely at
    // the parser level (CORR3's own ID1-ID5, in
    // geometry-candidate-ladder-job.test.ts, cover that) -- that the
    // Stage-30 topology candidate's own logicalOutputIdentity genuinely
    // differs from the Stage-40 final candidate's own
    // logicalOutputIdentity for one successful combined run, and that
    // the Stage-40 final identity genuinely equals the recipe-derived
    // expected final identity this test's own payload supplied
    // (DEFAULT_GEOMETRY_PRECISION_LOGICAL_OUTPUT_IDENTITY) -- never
    // silently defaulting to, or colliding with, the Stage-30 identity
    // (RSP-6F-A+B CORR3 SS9's Stage-30/Stage-40 separation, verified
    // here against a REAL worker result, not only the trusted parser's
    // own output).
    assert.notEqual(
      outcome.candidateOutcome.candidate.logicalOutputIdentity,
      outcome.geometryPrecisionOutcome.candidate.logicalOutputIdentity,
      "the Stage-30 topology candidate's own logicalOutputIdentity must genuinely differ from the Stage-40 final candidate's own logicalOutputIdentity",
    );
    assert.equal(
      outcome.geometryPrecisionOutcome.candidate.logicalOutputIdentity,
      DEFAULT_GEOMETRY_PRECISION_LOGICAL_OUTPUT_IDENTITY,
      "the Stage-40 final candidate's own logicalOutputIdentity must equal the recipe-derived expected final identity this payload supplied",
    );
  }

  const phases = events.map((event) => event.phase);
  assert.deepEqual(phases, ["PARSING", "PREPARING", "SIMPLIFYING", "QUANTIZING_GEOMETRY", "CANDIDATE_READY"]);
  const totals = new Set(events.map((event) => event.total));
  assert.deepEqual(totals, new Set([5]), "geometryPrecision alone (no preservationValidation) must add exactly one phase -- 5 total, never the legacy 4 or the both-requested 6");
  const quantizing = events.find((event) => event.phase === "QUANTIZING_GEOMETRY");
  assert.equal(quantizing?.completed, 4);
  const ready = events.find((event) => event.phase === "CANDIDATE_READY");
  assert.equal(ready?.completed, 5);
});

void test("startGeometryCandidateJob (RSP-6F-B): geometryPrecision AND preservationValidation requested together report the 6-phase order with VALIDATING_PRESERVATION at step 5 and CANDIDATE_READY at step 6, and the final (Stage-40-quantized) positions genuinely reach RSP-6E preservation evaluation end-to-end", async () => {
  const runner = new ProcessingJobRunner(createGeometryCandidateOnlyTrustedWorkerEntrypoints());
  const events: ProcessingJobProgressEvent[] = [];
  const handle = startGeometryCandidateJob({
    runner,
    payload: {
      ...buildGeometryCandidatePayload({
        preservation: VALID_PRESERVATION_INTENT,
        preservationResourceBudget: VALID_PRESERVATION_RESOURCE_BUDGET,
        preservationValidation: VALID_PRESERVATION_VALIDATION_POLICY,
      }),
      geometryPrecision: VALID_GEOMETRY_PRECISION_QUANTIZE_REQUEST,
      geometryPrecisionLogicalOutputIdentity: DEFAULT_GEOMETRY_PRECISION_LOGICAL_OUTPUT_IDENTITY,
    },
    timeoutMs: GENEROUS_TIMEOUT_MS,
    onProgress: (event) => events.push(event),
  });
  const outcome = await handle.outcome;
  assert.equal(outcome.state, "CANDIDATE_OUTCOME");
  if (outcome.state !== "CANDIDATE_OUTCOME") return;
  assert.equal(outcome.candidateOutcome.kind, "GENERATED");
  assert.equal(outcome.geometryPrecisionOutcome?.kind, "GENERATED");
  // RSP-6F-B §43: the whole point of wiring candidatePositions through --
  // a real, end-to-end proof (complementing
  // geometry-candidate-preservation-adapter.test.ts's own precise
  // "measurably different" unit proof) that requesting both stages
  // together genuinely connects Stage 40's output to RSP-6E's input
  // without throwing or silently dropping it.
  assert.notEqual(outcome.preservationEvaluation, undefined, "preservationValidation was requested and the candidate was GENERATED -- evaluation must have run");
  assert.equal(outcome.preservationEvaluation?.kind, "EVALUATED", `expected a real EVALUATED preservation outcome, got ${JSON.stringify(outcome.preservationEvaluation)}`);

  const phases = events.map((event) => event.phase);
  assert.deepEqual(phases, ["PARSING", "PREPARING", "SIMPLIFYING", "QUANTIZING_GEOMETRY", "VALIDATING_PRESERVATION", "CANDIDATE_READY"]);
  const totals = new Set(events.map((event) => event.total));
  assert.deepEqual(totals, new Set([6]), "both geometryPrecision and preservationValidation requested together must report 6 total phases");
  assert.equal(events.find((event) => event.phase === "QUANTIZING_GEOMETRY")?.completed, 4);
  assert.equal(events.find((event) => event.phase === "VALIDATING_PRESERVATION")?.completed, 5);
  assert.equal(events.find((event) => event.phase === "CANDIDATE_READY")?.completed, 6);
});

void test("startGeometryCandidateJob (RSP-6F-B §11): a simplification target that legitimately produces NO_REDUCTION still runs Stage 40 -- NO_REDUCTION never means skip Stage 40 -- and the GENERATED Stage-40 candidate is correctly labelled NO_TOPOLOGY_REDUCTION", async () => {
  const runner = new ProcessingJobRunner(createGeometryCandidateOnlyTrustedWorkerEntrypoints());
  const handle = startGeometryCandidateJob({
    runner,
    payload: {
      // CORR1 Blocker C fix: a targetTriangleCount AT OR ABOVE the
      // fixture sphere's own 256 prepared triangles is not a legitimate
      // NO_REDUCTION fixture at all -- `static-candidate.ts` explicitly
      // rejects `targetTriangleCount >= triangleCountAfter` as
      // INVALID_REQUEST (by design: a target that isn't even a
      // reduction is a malformed request, not a "nothing to do"
      // outcome). The real, proven mechanism for a legitimate
      // NO_REDUCTION -- mirrored exactly from `static-candidate.test.ts`'s
      // own "M: honest NO_REDUCTION when the baseline simplifier
      // legitimately cannot reduce within the requested error budget" --
      // is a target STRICTLY BELOW the prepared triangle count paired
      // with an error budget so tight the simplifier legitimately cannot
      // reach it.
      ...buildGeometryCandidatePayload({ simplification: { targetTriangleCount: 1, targetError: 1e-7 } }),
      geometryPrecision: VALID_GEOMETRY_PRECISION_QUANTIZE_REQUEST,
      geometryPrecisionLogicalOutputIdentity: DEFAULT_GEOMETRY_PRECISION_LOGICAL_OUTPUT_IDENTITY,
    },
    timeoutMs: GENEROUS_TIMEOUT_MS,
  });
  const outcome = await handle.outcome;
  assert.equal(outcome.state, "CANDIDATE_OUTCOME");
  if (outcome.state !== "CANDIDATE_OUTCOME") return;
  assert.equal(outcome.candidateOutcome.kind, "NO_REDUCTION", "fixture sanity: this target must legitimately produce NO_REDUCTION, not GENERATED, for this to be a meaningful proof");
  assert.notEqual(outcome.geometryPrecisionOutcome, undefined, "Stage 40 must still have run for a NO_REDUCTION topology outcome");
  assert.equal(outcome.geometryPrecisionOutcome?.kind, "GENERATED", `expected a real GENERATED Stage-40 candidate over the NO_REDUCTION topology, got ${JSON.stringify(outcome.geometryPrecisionOutcome)}`);
  if (outcome.geometryPrecisionOutcome?.kind === "GENERATED") {
    assert.equal(outcome.geometryPrecisionOutcome.candidate.topologyBasisKind, "NO_TOPOLOGY_REDUCTION");
  }
});

// ---------------------------------------------------------------------------
// CORR2 (RSP-6F-A+B, this milestone) Blocker 2, Section 4 required
// regressions A/B/C: the worker's own FINAL REQUESTED CANDIDATE semantics
// (see geometry-candidate-worker.ts's own doc comment above
// `finalRequestedCandidateGenerated`) exercised end-to-end through the
// real job/worker path -- not merely `findMissingRequiredPreservationEvaluation`
// as a pure function (§19-1..4 above already cover that in isolation).
// ---------------------------------------------------------------------------

void test("CORR2 Blocker 2 Section 4 Test A: NO_REDUCTION topology + GeometryPrecision GENERATED + preservationValidation requested -- preservation evaluation genuinely runs against the Stage-40 quantized candidatePositions, VALIDATING_PRESERVATION occurs, and CANDIDATE_READY occurs only afterward", async () => {
  const runner = new ProcessingJobRunner(createGeometryCandidateOnlyTrustedWorkerEntrypoints());
  const events: ProcessingJobProgressEvent[] = [];
  const largeStepGeometryPrecisionRequest = {
    ...VALID_GEOMETRY_PRECISION_QUANTIZE_REQUEST,
    // Deliberately large relative to the fixture sphere's own RADIUS=2,
    // so quantization produces a real, measurable position displacement
    // -- see the "genuinely consumed" proof below.
    positionPolicy: { kind: "QUANTIZE" as const, step: 1.0 },
  };
  // The shared VALID_PRESERVATION_VALIDATION_POLICY's reference view uses
  // an IDENTITY clipFromPreparedPosition, which (for this fixture's
  // RADIUS=2 sphere) only frames the innermost NDC [-1,1] box -- a region
  // that lies strictly INSIDE the sphere's own silhouette both before and
  // after quantization, so the raster is fully covered either way and
  // measuredMeanXor is always 0 regardless of whether candidatePositions
  // were genuinely consumed (confirmed empirically: this is exactly why
  // this test originally failed against the correct Blocker-2 fix). This
  // test needs a camera that actually frames the sphere's own silhouette
  // BOUNDARY -- where a step=1.0 quantization's displacement is visible --
  // so a scaled-down clip matrix (world radius 2 -> NDC ±1, i.e. an
  // orthographic view that exactly fits the sphere) is used here instead.
  const sphereFramingPreservationValidationPolicy = {
    ...VALID_PRESERVATION_VALIDATION_POLICY,
    referenceViews: VALID_PRESERVATION_VALIDATION_POLICY.referenceViews.map((view) => ({
      ...view,
      clipFromPreparedPosition: [0.5, 0, 0, 0, 0, 0.5, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1],
    })),
  };
  const handle = startGeometryCandidateJob({
    runner,
    payload: {
      // Same proven NO_REDUCTION construction as the RSP-6F-B §11 test
      // above: a target STRICTLY below the prepared triangle count,
      // paired with an error budget so tight the simplifier legitimately
      // cannot reach it (CORR1 Blocker C fix).
      ...buildGeometryCandidatePayload({
        simplification: { targetTriangleCount: 1, targetError: 1e-7 },
        preservation: VALID_PRESERVATION_INTENT,
        preservationResourceBudget: VALID_PRESERVATION_RESOURCE_BUDGET,
        preservationValidation: sphereFramingPreservationValidationPolicy,
      }),
      geometryPrecision: largeStepGeometryPrecisionRequest,
      geometryPrecisionLogicalOutputIdentity: DEFAULT_GEOMETRY_PRECISION_LOGICAL_OUTPUT_IDENTITY,
    },
    timeoutMs: GENEROUS_TIMEOUT_MS,
    onProgress: (event) => events.push(event),
  });
  const outcome = await handle.outcome;
  assert.equal(outcome.state, "CANDIDATE_OUTCOME");
  if (outcome.state !== "CANDIDATE_OUTCOME") return;

  assert.equal(outcome.candidateOutcome.kind, "NO_REDUCTION", "fixture sanity: this target must legitimately produce NO_REDUCTION for this to be a meaningful CORR2 Blocker 2 proof");
  assert.notEqual(outcome.geometryPrecisionOutcome, undefined, "Stage 40 must still have run for a NO_REDUCTION topology outcome (RSP-6F-B §11)");
  assert.equal(outcome.geometryPrecisionOutcome?.kind, "GENERATED", `expected a real GENERATED Stage-40 candidate over the NO_REDUCTION topology, got ${JSON.stringify(outcome.geometryPrecisionOutcome)}`);
  if (outcome.geometryPrecisionOutcome?.kind !== "GENERATED") return;
  assert.equal(outcome.geometryPrecisionOutcome.candidate.topologyBasisKind, "NO_TOPOLOGY_REDUCTION");

  // CORR2 Blocker 2 (confirmed defect, now fixed): before this fix,
  // `preservationEvaluation` was never even attempted for a NO_REDUCTION
  // topology outcome -- the worker's own gate incorrectly required
  // `candidateOutcome.outcome.kind === "GENERATED"` unconditionally, even
  // when Geometry Precision (not topology reduction) was the thing
  // actually requested and generated. This is exactly the defect this
  // test proves fixed.
  assert.notEqual(
    outcome.preservationEvaluation,
    undefined,
    "preservationValidation was requested and the FINAL requested candidate (Stage 40's own GENERATED quantized candidate) was produced -- evaluation must have run, even though RSP-6C's own topology outcome was NO_REDUCTION",
  );
  assert.equal(outcome.preservationEvaluation?.kind, "EVALUATED", `expected a real EVALUATED preservation outcome, got ${JSON.stringify(outcome.preservationEvaluation)}`);
  if (outcome.preservationEvaluation?.kind !== "EVALUATED") return;

  // CORR2 Blocker 2 (Section 4 Test A): prove `candidatePositions` were
  // GENUINELY CONSUMED by the evaluation, not merely that an evaluation
  // object exists. A NO_REDUCTION candidate's own effective indices are
  // IDENTICAL to the prepared source's own indices (no topology reduction
  // occurred) -- so if the evaluator had silently fallen back to the
  // UNQUANTIZED prepared positions instead of Stage 40's own quantized
  // `candidate.positions`, the measured candidate raster would be
  // pixel-identical to the source raster (same topology AND same
  // positions), and every measured view's own silhouette xorOverUnion
  // would be exactly 0. The deliberately large `step` above produces a
  // real position displacement, so a genuinely non-zero measured
  // silhouette difference here is only possible if the quantized
  // positions were truly the ones evaluated.
  const measuredMeanXor = outcome.preservationEvaluation.evaluation.silhouette.meanXorOverUnionOfMeasuredViews;
  assert.notEqual(measuredMeanXor, undefined, "fixture sanity: the single requested reference view must have been genuinely MEASURED");
  assert.ok(
    measuredMeanXor !== undefined && measuredMeanXor > 0,
    `expected a non-zero measured silhouette difference (proving candidatePositions were genuinely consumed, not silently replaced by the unquantized prepared positions), got ${String(measuredMeanXor)}`,
  );

  // CORR2 Blocker 2: progress ordering -- VALIDATING_PRESERVATION occurs,
  // and CANDIDATE_READY occurs only afterward (never fabricated before
  // the required evaluation actually completed).
  const phases = events.map((event) => event.phase);
  const validatingIndex = phases.indexOf("VALIDATING_PRESERVATION");
  const readyIndex = phases.indexOf("CANDIDATE_READY");
  assert.ok(validatingIndex >= 0, "VALIDATING_PRESERVATION must occur");
  assert.ok(readyIndex >= 0, "CANDIDATE_READY must occur");
  assert.ok(validatingIndex < readyIndex, "VALIDATING_PRESERVATION must occur strictly before CANDIDATE_READY");
});

void test("RSP-6F-C FP2: thin-part evidence genuinely observes the Stage-40 final (quantized) candidatePositions, not the unquantized preparedPositions -- a real worker/job proof mirroring CORR2 Blocker 2 Section 4 Test A's own silhouette proof", async () => {
  const runner = new ProcessingJobRunner(createGeometryCandidateOnlyTrustedWorkerEntrypoints());
  const events: ProcessingJobProgressEvent[] = [];
  const largeStepGeometryPrecisionRequest = {
    ...VALID_GEOMETRY_PRECISION_QUANTIZE_REQUEST,
    // Deliberately large relative to the fixture sphere's own RADIUS=2,
    // so quantization produces a real, measurable position displacement
    // -- see the "genuinely consumed" proof below. Unlike Test A's own
    // step=1.0 (a silhouette-only proof, which only needs SOME xor
    // difference, gained or lost pixels alike), this value was chosen
    // empirically so that the resulting boundary displacement is
    // dominated by LOST pixels specifically (step=1.0 on this exact
    // fixture/camera happens to produce a purely GAINED displacement --
    // the candidate silhouette strictly grows, so zero pixels are ever
    // "in source but not candidate" and thin-part evidence, which only
    // ever measures LOST narrow pixels, would show zero components
    // regardless of whether candidatePositions were genuinely consumed).
    positionPolicy: { kind: "QUANTIZE" as const, step: 0.9 },
  };
  // Same sphere-framing camera as Test A -- see that test's own comment
  // for why the shared VALID_PRESERVATION_VALIDATION_POLICY's identity
  // clip matrix cannot see any boundary change at all for this fixture.
  const sphereFramingThinPartPreservationValidationPolicy = {
    ...VALID_PRESERVATION_VALIDATION_POLICY,
    referenceViews: VALID_PRESERVATION_VALIDATION_POLICY.referenceViews.map((view) => ({
      ...view,
      clipFromPreparedPosition: [0.5, 0, 0, 0, 0, 0.5, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1],
    })),
    // RSP-6E §20-22: thinPartPolicy has no hidden default -- a
    // deliberately large thinRegionMaxDistancePixels (comfortably larger
    // than this fixture's own 32x32 raster) so every lost boundary pixel
    // counts as "narrow", and the minimum positive
    // minimumLostThinPixelsToFlag (1), so this proof does not depend on
    // tuning a precise pixel-count threshold -- only on whether any
    // boundary loss was measured against the genuinely quantized
    // candidate at all.
    thinPartPolicy: { thinRegionMaxDistancePixels: 100, minimumLostThinPixelsToFlag: 1 },
  };
  const handle = startGeometryCandidateJob({
    runner,
    payload: {
      // Same proven NO_REDUCTION construction as Test A.
      ...buildGeometryCandidatePayload({
        simplification: { targetTriangleCount: 1, targetError: 1e-7 },
        preservation: VALID_PRESERVATION_INTENT,
        preservationResourceBudget: VALID_PRESERVATION_RESOURCE_BUDGET,
        preservationValidation: sphereFramingThinPartPreservationValidationPolicy,
      }),
      geometryPrecision: largeStepGeometryPrecisionRequest,
      geometryPrecisionLogicalOutputIdentity: DEFAULT_GEOMETRY_PRECISION_LOGICAL_OUTPUT_IDENTITY,
    },
    timeoutMs: GENEROUS_TIMEOUT_MS,
    onProgress: (event) => events.push(event),
  });
  const outcome = await handle.outcome;
  assert.equal(outcome.state, "CANDIDATE_OUTCOME");
  if (outcome.state !== "CANDIDATE_OUTCOME") return;

  assert.equal(outcome.candidateOutcome.kind, "NO_REDUCTION", "fixture sanity: this target must legitimately produce NO_REDUCTION for this to be a meaningful proof");
  assert.equal(outcome.geometryPrecisionOutcome?.kind, "GENERATED", `expected a real GENERATED Stage-40 candidate over the NO_REDUCTION topology, got ${JSON.stringify(outcome.geometryPrecisionOutcome)}`);
  if (outcome.geometryPrecisionOutcome?.kind !== "GENERATED") return;
  assert.equal(outcome.geometryPrecisionOutcome.candidate.topologyBasisKind, "NO_TOPOLOGY_REDUCTION");

  assert.equal(outcome.preservationEvaluation?.kind, "EVALUATED", `expected a real EVALUATED preservation outcome, got ${JSON.stringify(outcome.preservationEvaluation)}`);
  if (outcome.preservationEvaluation?.kind !== "EVALUATED") return;

  // FP2: prove thin-part evidence was genuinely measured against Stage
  // 40's own quantized candidatePositions, not silently against the
  // unquantized preparedPositions. As in Test A: a NO_REDUCTION
  // candidate's effective indices equal the prepared source's own
  // indices exactly, so if the evaluator had fallen back to
  // preparedPositions, the candidate raster would be pixel-identical to
  // the source raster and NO thin-region loss could ever be flagged
  // (there would be nothing to lose). A genuinely non-zero flagged
  // component count here is only possible if the quantized positions
  // were truly the ones rasterized for thin-part analysis.
  const thinParts = outcome.preservationEvaluation.evaluation.thinParts;
  assert.equal(thinParts.length, 1, "fixture sanity: exactly one reference view was requested");
  const thinPartsForView = thinParts[0];
  assert.equal(thinPartsForView?.completeness, "MEASURED", `fixture sanity: the single requested reference view's thin-part evidence must have been genuinely MEASURED, got ${JSON.stringify(thinPartsForView)}`);
  if (thinPartsForView?.completeness !== "MEASURED") return;
  assert.ok(
    thinPartsForView.value.flaggedLostThinComponentCount > 0,
    `expected at least one flagged lost-thin-region component (proving candidatePositions were genuinely consumed by thin-part analysis, not silently replaced by the unquantized prepared positions), got ${String(thinPartsForView.value.flaggedLostThinComponentCount)}`,
  );

  // Same honest progress-order proof as Test A/FP1.
  const phases = events.map((event) => event.phase);
  const validatingIndex = phases.indexOf("VALIDATING_PRESERVATION");
  const readyIndex = phases.indexOf("CANDIDATE_READY");
  assert.ok(validatingIndex >= 0 && readyIndex >= 0 && validatingIndex < readyIndex, "VALIDATING_PRESERVATION must occur strictly before CANDIDATE_READY");
});

void test("CORR2 Blocker 2 Section 4 Test B: topology GENERATED + geometryPrecision requested + Stage 40 BASIS_RESOURCE_LIMIT -- no successful final-candidate-ready claim, and no fabricated preservation evidence against the topology-only result", async () => {
  const runner = new ProcessingJobRunner(createGeometryCandidateOnlyTrustedWorkerEntrypoints());
  const events: ProcessingJobProgressEvent[] = [];
  const rejectedBasisGeometryPrecisionRequest = {
    ...VALID_GEOMETRY_PRECISION_QUANTIZE_REQUEST,
    // Deliberately rejects this fixture's own single-primitive mesh (1
    // primitive > maxMeshPrimitiveCount: 0) -- an honest, over-budget
    // basis-resolution rejection, never a crash (mirrors
    // geometry-candidate-ladder-job.test.ts's own identical fixture
    // technique).
    basisResourceBudget: { maxMeshPrimitiveCount: 0, maxAggregatePositionVertexCount: 10_000, maxAggregatePositionScalarCount: 100_000 },
  };
  const handle = startGeometryCandidateJob({
    runner,
    payload: {
      ...buildGeometryCandidatePayload({
        preservation: VALID_PRESERVATION_INTENT,
        preservationResourceBudget: VALID_PRESERVATION_RESOURCE_BUDGET,
        preservationValidation: VALID_PRESERVATION_VALIDATION_POLICY,
      }),
      geometryPrecision: rejectedBasisGeometryPrecisionRequest,
      geometryPrecisionLogicalOutputIdentity: DEFAULT_GEOMETRY_PRECISION_LOGICAL_OUTPUT_IDENTITY,
    },
    timeoutMs: GENEROUS_TIMEOUT_MS,
    onProgress: (event) => events.push(event),
  });
  const outcome = await handle.outcome;
  assert.equal(outcome.state, "CANDIDATE_OUTCOME");
  if (outcome.state !== "CANDIDATE_OUTCOME") return;

  assert.equal(outcome.candidateOutcome.kind, "GENERATED", "fixture sanity: RSP-6C's own real reduction must have produced a GENERATED topology candidate");
  assert.equal(outcome.geometryPrecisionOutcome?.kind, "BASIS_RESOURCE_LIMIT", `expected an honest BASIS_RESOURCE_LIMIT Stage-40 outcome, got ${JSON.stringify(outcome.geometryPrecisionOutcome)}`);

  // CORR2 Blocker 2: the topology-only GENERATED result is never silently
  // reinterpreted as a successful execution of the requested Geometry
  // Precision recipe -- no preservation evidence is fabricated against
  // it, and CANDIDATE_READY is never claimed for the requested final
  // recipe output. (Ladder-level non-terminality of a per-tier
  // BASIS_RESOURCE_LIMIT is already proven separately by
  // geometry-candidate-ladder-job.test.ts's own RSP-6F-B §19 test --
  // unaffected by this CORR2, so not duplicated here.)
  assert.equal(outcome.preservationEvaluation, undefined, "no preservation evaluation may be fabricated when the final requested (Geometry-Precision) candidate was never generated");
  const phases = events.map((event) => event.phase);
  assert.ok(!phases.includes("VALIDATING_PRESERVATION"), "VALIDATING_PRESERVATION must never be claimed when no final requested candidate exists to evaluate");
  assert.ok(!phases.includes("CANDIDATE_READY"), "CANDIDATE_READY must never be claimed for a Geometry-Precision-requested job whose Stage-40 outcome did not itself reach GENERATED");
});

void test("CORR2 Blocker 2 Section 4 Test C: legacy request (no geometryPrecision, RSP-6C GENERATED) -- progress/result behavior is unchanged by CORR2 Blocker 2", async () => {
  const runner = new ProcessingJobRunner(createGeometryCandidateOnlyTrustedWorkerEntrypoints());
  const events: ProcessingJobProgressEvent[] = [];
  const handle = startGeometryCandidateJob({
    runner,
    payload: buildGeometryCandidatePayload({
      preservation: VALID_PRESERVATION_INTENT,
      preservationResourceBudget: VALID_PRESERVATION_RESOURCE_BUDGET,
      preservationValidation: VALID_PRESERVATION_VALIDATION_POLICY,
    }), // no geometryPrecision at all
    timeoutMs: GENEROUS_TIMEOUT_MS,
    onProgress: (event) => events.push(event),
  });
  const outcome = await handle.outcome;
  assert.equal(outcome.state, "CANDIDATE_OUTCOME");
  if (outcome.state !== "CANDIDATE_OUTCOME") return;
  assert.equal(outcome.candidateOutcome.kind, "GENERATED");
  assert.equal(outcome.geometryPrecisionOutcome, undefined, "geometryPrecision was never requested -- Stage 40 must never run");
  assert.notEqual(outcome.preservationEvaluation, undefined, "preservationValidation was requested and the topology candidate was GENERATED -- evaluation must have run, exactly as before CORR2");
  assert.equal(outcome.preservationEvaluation?.kind, "EVALUATED");

  const phases = events.map((event) => event.phase);
  assert.deepEqual(
    phases,
    ["PARSING", "PREPARING", "SIMPLIFYING", "VALIDATING_PRESERVATION", "CANDIDATE_READY"],
    "legacy (no geometryPrecision) preservation-aware progress order must remain byte-for-byte unchanged -- 5 phases, no QUANTIZING_GEOMETRY step",
  );
  const totals = new Set(events.map((event) => event.total));
  assert.deepEqual(totals, new Set([5]));
});

function buildGeneratedGeometryPrecisionOutcomeFixture(identity: GeometryCandidateWorkerPayload["identity"], logicalOutputIdentity: LogicalOutputIdentity) {
  return {
    kind: "GENERATED" as const,
    candidate: {
      candidateVersion: GEOMETRY_PRECISION_CANDIDATE_VERSION,
      identity,
      logicalOutputIdentity,
      topologyBasisKind: "GENERATED_TOPOLOGY_CANDIDATE" as const,
      indices: new Uint32Array([0, 1, 2]),
      positions: new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]),
      parameters: {
        parametersVersion: GEOMETRY_PRECISION_PARAMETERS_VERSION,
        intent: "PRECISION_MEDIUM" as const,
        position: { kind: "NONE" as const },
      },
      basis: undefined,
      quantizationMetrics: {
        inputVertexCount: 3,
        changedVertexCount: 0,
        unchangedVertexCount: 3,
        maxPositionDisplacement: 0,
        meanPositionDisplacement: 0,
        rmsPositionDisplacement: 0,
        sourceBounds: undefined,
        candidateBounds: undefined,
        maxDisplacementRelativeToSourceBounds: undefined,
      },
      quantizer: {
        implementationCapability: GEOMETRY_POSITION_QUANTIZATION_CAPABILITY,
        implementationVersion: RSP6F_POSITION_QUANTIZATION_IMPLEMENTATION_VERSION,
        determinismClass: "LOGICALLY_DETERMINISTIC" as const,
      },
    },
  };
}

void test("RSP-6F-B: findGeneratedGeometryPrecisionOutcomeIdentityMismatch -- matching identity and logicalOutputIdentity produce no mismatch", () => {
  const identity = { sourceGraphHash: "sha256:x", primitiveLocatorValue: "prim:0", meshLocatorValue: "mesh:0" };
  const logicalOutputIdentity = createLogicalOutputIdentity("logical-output:geometry-precision-match");
  const geometryPrecisionOutcome = buildGeneratedGeometryPrecisionOutcomeFixture(identity, logicalOutputIdentity);
  // CORR3 Blocker 1: findGeneratedGeometryPrecisionOutcomeIdentityMismatch now
  // compares against payload.geometryPrecisionLogicalOutputIdentity (the
  // Stage-40-specific field), not the outer payload.logicalOutputIdentity --
  // so the payload fixture must carry a matching value on THAT field for this
  // to be a genuine "no mismatch" proof.
  const payload = {
    ...buildGeometryCandidatePayload({ identityOverride: identity, logicalOutputIdentityOverride: logicalOutputIdentity }),
    geometryPrecisionLogicalOutputIdentity: logicalOutputIdentity,
  };
  assert.equal(findGeneratedGeometryPrecisionOutcomeIdentityMismatch(geometryPrecisionOutcome, payload), undefined);
});

void test("RSP-6F-B: findGeneratedGeometryPrecisionOutcomeIdentityMismatch -- a mismatched identity fails closed with a reason", () => {
  const payloadIdentity = { sourceGraphHash: "sha256:x", primitiveLocatorValue: "prim:0", meshLocatorValue: "mesh:0" };
  const candidateIdentity = { sourceGraphHash: "sha256:x", primitiveLocatorValue: "prim:DIFFERENT", meshLocatorValue: "mesh:0" };
  const logicalOutputIdentity = createLogicalOutputIdentity("logical-output:geometry-precision-match");
  const geometryPrecisionOutcome = buildGeneratedGeometryPrecisionOutcomeFixture(candidateIdentity, logicalOutputIdentity);
  // CORR3 Blocker 1: geometryPrecisionLogicalOutputIdentity is deliberately kept
  // matching here (mirroring the "no mismatch" fixture above) so the ONLY
  // deliberate mismatch axis under test is `identity`, not the LOI field.
  const payload = {
    ...buildGeometryCandidatePayload({ identityOverride: payloadIdentity, logicalOutputIdentityOverride: logicalOutputIdentity }),
    geometryPrecisionLogicalOutputIdentity: logicalOutputIdentity,
  };
  const mismatch = findGeneratedGeometryPrecisionOutcomeIdentityMismatch(geometryPrecisionOutcome, payload);
  assert.ok(mismatch !== undefined && mismatch.length > 0);
});

void test("RSP-6F-B: findGeneratedGeometryPrecisionOutcomeIdentityMismatch -- a mismatched logicalOutputIdentity fails closed with a reason", () => {
  const identity = { sourceGraphHash: "sha256:x", primitiveLocatorValue: "prim:0", meshLocatorValue: "mesh:0" };
  const payloadLogicalOutputIdentity = createLogicalOutputIdentity("logical-output:geometry-precision-payload-value");
  const candidateLogicalOutputIdentity = createLogicalOutputIdentity("logical-output:geometry-precision-different-value");
  const geometryPrecisionOutcome = buildGeneratedGeometryPrecisionOutcomeFixture(identity, candidateLogicalOutputIdentity);
  // CORR3 Blocker 1: the field findGeneratedGeometryPrecisionOutcomeIdentityMismatch
  // now compares against is payload.geometryPrecisionLogicalOutputIdentity, so the
  // deliberately-mismatched value goes there (not the outer logicalOutputIdentity,
  // which this test leaves at its ordinary default and is irrelevant here).
  const payload = {
    ...buildGeometryCandidatePayload({ identityOverride: identity }),
    geometryPrecisionLogicalOutputIdentity: payloadLogicalOutputIdentity,
  };
  const mismatch = findGeneratedGeometryPrecisionOutcomeIdentityMismatch(geometryPrecisionOutcome, payload);
  assert.ok(mismatch !== undefined && mismatch.length > 0);
});

void test("RSP-6F-B: findGeneratedGeometryPrecisionOutcomeIdentityMismatch -- a non-GENERATED outcome, or no outcome at all, is never checked (nothing to mismatch)", () => {
  const payload = buildGeometryCandidatePayload();
  assert.equal(findGeneratedGeometryPrecisionOutcomeIdentityMismatch(undefined, payload), undefined);
  assert.equal(findGeneratedGeometryPrecisionOutcomeIdentityMismatch({ kind: "INVALID_REQUEST", reason: "n/a" }, payload), undefined);
  assert.equal(findGeneratedGeometryPrecisionOutcomeIdentityMismatch({ kind: "RESOURCE_LIMIT", reason: "n/a" }, payload), undefined);
  assert.equal(findGeneratedGeometryPrecisionOutcomeIdentityMismatch({ kind: "BASIS_UNAVAILABLE", reason: "n/a" }, payload), undefined);
  assert.equal(findGeneratedGeometryPrecisionOutcomeIdentityMismatch({ kind: "BASIS_RESOURCE_LIMIT", reason: "n/a" }, payload), undefined);
});

void test("RSP-6F-B §11/§22: findMissingRequiredGeometryPrecisionOutcome -- geometryPrecision absent means Stage 40 was never required, whatever geometryPrecisionOutcome is (even undefined, even a GENERATED candidate)", () => {
  const identity = { sourceGraphHash: "sha256:x", primitiveLocatorValue: "prim:0", meshLocatorValue: "mesh:0" };
  const logicalOutputIdentity = createLogicalOutputIdentity("logical-output:gp-missing-s1");
  const candidateOutcome = buildGeneratedCandidateOutcomeFixture(identity, logicalOutputIdentity);
  const payload = buildGeometryCandidatePayload({ identityOverride: identity, logicalOutputIdentityOverride: logicalOutputIdentity }); // no geometryPrecision
  assert.equal(findMissingRequiredGeometryPrecisionOutcome(candidateOutcome, undefined, payload), false);
  assert.equal(findMissingRequiredGeometryPrecisionOutcome(candidateOutcome, buildGeneratedGeometryPrecisionOutcomeFixture(identity, logicalOutputIdentity), payload), false);
});

void test("RSP-6F-B §11/§22: findMissingRequiredGeometryPrecisionOutcome -- geometryPrecision present but the simplifier never actually ran (NOT_READY_FOR_SIMPLIFICATION/etc.): nothing to run Stage 40 against, never a violation", () => {
  const identity = { sourceGraphHash: "sha256:x", primitiveLocatorValue: "prim:0", meshLocatorValue: "mesh:0" };
  const logicalOutputIdentity = createLogicalOutputIdentity("logical-output:gp-missing-s2");
  const payload = { ...buildGeometryCandidatePayload({ identityOverride: identity, logicalOutputIdentityOverride: logicalOutputIdentity }), geometryPrecision: VALID_GEOMETRY_PRECISION_QUANTIZE_REQUEST };
  for (const nonSimplified of [
    { kind: "NOT_READY_FOR_SIMPLIFICATION" as const, reason: "n/a" },
    { kind: "RESOURCE_LIMIT" as const, reason: "n/a" },
    { kind: "PRESERVATION_INPUT_UNAVAILABLE" as const, reason: "n/a" },
  ]) {
    assert.equal(findMissingRequiredGeometryPrecisionOutcome(nonSimplified, undefined, payload), false, `kind=${nonSimplified.kind} never reaches Stage 40`);
  }
});

void test("RSP-6F-B §11/§22: findMissingRequiredGeometryPrecisionOutcome -- geometryPrecision present, simplifier ran (GENERATED or NO_REDUCTION), and geometryPrecisionOutcome genuinely present (of ANY outcome kind) is never a violation", () => {
  const identity = { sourceGraphHash: "sha256:x", primitiveLocatorValue: "prim:0", meshLocatorValue: "mesh:0" };
  const logicalOutputIdentity = createLogicalOutputIdentity("logical-output:gp-missing-s3");
  const payload = { ...buildGeometryCandidatePayload({ identityOverride: identity, logicalOutputIdentityOverride: logicalOutputIdentity }), geometryPrecision: VALID_GEOMETRY_PRECISION_QUANTIZE_REQUEST };
  for (const simplified of [buildGeneratedCandidateOutcomeFixture(identity, logicalOutputIdentity), { kind: "NO_REDUCTION" as const, reason: "n/a", metrics: buildGeneratedCandidateOutcomeFixture(identity, logicalOutputIdentity).candidate.metrics }]) {
    assert.equal(findMissingRequiredGeometryPrecisionOutcome(simplified, buildGeneratedGeometryPrecisionOutcomeFixture(identity, logicalOutputIdentity), payload), false, "GENERATED counts as an honest, real result");
    assert.equal(findMissingRequiredGeometryPrecisionOutcome(simplified, { kind: "INVALID_REQUEST", reason: "n/a" }, payload), false);
    assert.equal(findMissingRequiredGeometryPrecisionOutcome(simplified, { kind: "BASIS_UNAVAILABLE", reason: "n/a" }, payload), false);
    assert.equal(findMissingRequiredGeometryPrecisionOutcome(simplified, { kind: "BASIS_RESOURCE_LIMIT", reason: "n/a" }, payload), false);
  }
});

void test("RSP-6F-B §11/§22: findMissingRequiredGeometryPrecisionOutcome -- geometryPrecision present, simplifier ran, geometryPrecisionOutcome undefined: the genuine violation, fails closed as true", () => {
  const identity = { sourceGraphHash: "sha256:x", primitiveLocatorValue: "prim:0", meshLocatorValue: "mesh:0" };
  const logicalOutputIdentity = createLogicalOutputIdentity("logical-output:gp-missing-s4");
  const candidateOutcome = buildGeneratedCandidateOutcomeFixture(identity, logicalOutputIdentity);
  const payload = { ...buildGeometryCandidatePayload({ identityOverride: identity, logicalOutputIdentityOverride: logicalOutputIdentity }), geometryPrecision: VALID_GEOMETRY_PRECISION_QUANTIZE_REQUEST };
  assert.equal(findMissingRequiredGeometryPrecisionOutcome(candidateOutcome, undefined, payload), true);
});

// ---------------------------------------------------------------------------
// RSP-6F-C UL1-6: the ultra-low real-worker matrix. Section 1's own
// non-goals require that "ultra-low targets (1 or 2 triangles) must remain
// representable, never silently clamped" and that this be proven at the
// REAL worker/job level (not merely the pure-core `createStaticGeometryCandidate`
// matrix `static-candidate.test.ts` already covers) -- every test below
// dispatches a real `startGeometryCandidateJob` over a real, deterministic
// fixture mesh, never a hand-faked outcome.
//
// Fixture note: the standard 256-triangle UV sphere used throughout this
// file cannot honestly collapse below 2 triangles (confirmed by direct
// exploration against the real baseline `MeshoptSimplifier.simplify()`
// call: a targetError loose enough to ask for 1 triangle instead collapses
// the WHOLE sphere to a degenerate 0-triangle result, which
// `static-candidate.ts`'s own Step 10 invariant check treats as an
// unreachable internal error and throws -- a genuine, pre-existing Stage-30
// defect, out of RSP-6F-C's scope ("must NOT recalibrate Stage 30"; see the
// implementation report's own Deferred section). UL1/UL3 below therefore
// use a small, genuinely-reducible grid mesh instead, where 1-triangle
// requests are honestly reachable without hitting that defect; UL2/UL5/UL6
// keep the standard sphere fixture, at targets/configurations verified NOT
// to hit it.
// ---------------------------------------------------------------------------

function buildSmallUndulatingGrid(segments: number): { readonly positions: readonly number[]; readonly indices: readonly number[] } {
  const stride = segments + 1;
  const positions: number[] = [];
  for (let j = 0; j <= segments; j += 1) {
    for (let i = 0; i <= segments; i += 1) {
      // A small Z perturbation keeps this genuinely 3D (non-planar), same
      // rationale as this file's own sphere fixture never being flat.
      positions.push(i, j, 0.05 * Math.sin(i * 1.3) * Math.cos(j * 0.9));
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
  return { positions, indices };
}

/** Same 8-triangle undulating grid as `buildSmallUndulatingGrid(2)`, plus one deliberately needle-thin spike triangle (two adjacent base vertices joined to a far-away apex) -- UL4's ultra-thin feature. */
function buildGridWithThinSpike(): { readonly positions: readonly number[]; readonly indices: readonly number[] } {
  const grid = buildSmallUndulatingGrid(2);
  const apexIndex = grid.positions.length / 3;
  const positions = [...grid.positions, 0.5, 0, 8];
  const indices = [...grid.indices, 0, 1, apexIndex];
  return { positions, indices };
}

/** Same construction technique as `buildGeometryCandidatePayload` above, generalized to an arbitrary mesh (positions/indices) rather than only the standard sphere fixture -- this section's own fixtures are deliberately small/distinct, so this is a parameterized sibling, not a replacement. */
function buildGeometryCandidatePayloadForMesh(
  mesh: { readonly positions: readonly number[]; readonly indices: readonly number[] },
  sourceLabel: string,
  options: {
    readonly simplification: { readonly targetTriangleCount: number; readonly targetError: number };
    readonly preservation?: GeometryCandidateWorkerPayload["simplification"]["preservation"];
    readonly preservationResourceBudget?: GeometryCandidateWorkerPayload["preservationResourceBudget"];
    readonly preservationValidation?: GeometryCandidateWorkerPayload["preservationValidation"];
    readonly geometryPrecision?: GeometryCandidateWorkerPayload["geometryPrecision"];
    readonly geometryPrecisionLogicalOutputIdentity?: LogicalOutputIdentity;
  },
): GeometryCandidateWorkerPayload {
  const vertexCount = mesh.positions.length / 3;
  const positionsBytes = encodeFloat32(mesh.positions);
  const indicesBytes = encodeUint32(mesh.indices);
  const combined = new Uint8Array(positionsBytes.byteLength + indicesBytes.byteLength);
  combined.set(positionsBytes, 0);
  combined.set(indicesBytes, positionsBytes.byteLength);
  const bufferUri = `data:application/octet-stream;base64,${Buffer.from(combined).toString("base64")}`;
  const gltfJson = {
    asset: { version: "2.0" },
    scene: 0,
    scenes: [{ nodes: [0] }],
    nodes: [{ mesh: 0, name: "Mesh" }],
    meshes: [{ name: "Mesh", primitives: [{ attributes: { POSITION: 0 }, indices: 1, mode: 4 }] }],
    accessors: [
      { bufferView: 0, componentType: 5126, count: vertexCount, type: "VEC3" },
      { bufferView: 1, componentType: 5125, count: mesh.indices.length, type: "SCALAR" },
    ],
    bufferViews: [
      { buffer: 0, byteOffset: 0, byteLength: positionsBytes.byteLength },
      { buffer: 0, byteOffset: positionsBytes.byteLength, byteLength: indicesBytes.byteLength },
    ],
    buffers: [{ uri: bufferUri, byteLength: combined.byteLength }],
  };
  const sourceGraphHash = `sha256:ul-matrix-${sourceLabel}`;
  const identity = {
    sourceGraphHash,
    primitiveLocatorValue: createPrimitiveStructuralLocator(sourceGraphHash, 0, 0).value,
    meshLocatorValue: createMeshStructuralLocator(sourceGraphHash, 0).value,
  };
  return {
    format: "gltf",
    gltfJson,
    resourceMap: { [bufferUri]: combined },
    primitiveLocator: { meshIndex: 0, primitiveIndex: 0 },
    identity,
    logicalOutputIdentity: DEFAULT_LOGICAL_OUTPUT_IDENTITY,
    maxTriangleCountForDeepAnalysis: 1_000_000,
    applyAutoSafeRepairs: true,
    translationEligibility: eligible(identity),
    simplification: {
      ...options.simplification,
      ...(options.preservation === undefined ? {} : { preservation: options.preservation }),
    },
    domainResourceBudget: GENEROUS_CANDIDATE_BUDGET,
    ...(options.preservationResourceBudget === undefined ? {} : { preservationResourceBudget: options.preservationResourceBudget }),
    ...(options.preservationValidation === undefined ? {} : { preservationValidation: options.preservationValidation }),
    ...(options.geometryPrecision === undefined
      ? {}
      : { geometryPrecision: options.geometryPrecision, geometryPrecisionLogicalOutputIdentity: options.geometryPrecisionLogicalOutputIdentity ?? DEFAULT_GEOMETRY_PRECISION_LOGICAL_OUTPUT_IDENTITY }),
  };
}

void test("RSP-6F-C UL1: targetTriangleCount=1 is genuinely representable through the real worker/job path -- never silently clamped to some higher floor -- for a mesh where 1 triangle is honestly reachable", async () => {
  const grid = buildSmallUndulatingGrid(2); // 8 prepared triangles.
  const runner = new ProcessingJobRunner(createGeometryCandidateOnlyTrustedWorkerEntrypoints());
  const payload = buildGeometryCandidatePayloadForMesh(grid, "ul1-grid", { simplification: { targetTriangleCount: 1, targetError: 0.5 } });
  const handle = startGeometryCandidateJob({ runner, payload, timeoutMs: GENEROUS_TIMEOUT_MS });
  const outcome = await handle.outcome;
  assert.equal(outcome.state, "CANDIDATE_OUTCOME");
  if (outcome.state !== "CANDIDATE_OUTCOME") return;
  assert.equal(outcome.candidateOutcome.kind, "GENERATED", `expected a real GENERATED reduction all the way to 1 triangle, got ${JSON.stringify(outcome.candidateOutcome)}`);
  if (outcome.candidateOutcome.kind !== "GENERATED") return;
  // The exact point of UL1: the real reported count is 1, not silently
  // bumped up to some internal floor (2, 4, or any other value).
  assert.equal(outcome.candidateOutcome.candidate.metrics.candidateTriangleCount, 1);
  assert.equal(outcome.candidateOutcome.candidate.indices.length, 3);
  assert.equal(outcome.candidateOutcome.candidate.metrics.targetReached, true);
});

void test("RSP-6F-C UL2: targetTriangleCount=2 is genuinely representable through the real worker/job path -- never silently clamped -- over this file's own standard sphere fixture", async () => {
  const sphere = buildSphereWithOneUnreferencedVertex();
  const runner = new ProcessingJobRunner(createGeometryCandidateOnlyTrustedWorkerEntrypoints());
  const payload = buildGeometryCandidatePayloadForMesh(sphere, "ul2-sphere", { simplification: { targetTriangleCount: 2, targetError: 0.5 } });
  const handle = startGeometryCandidateJob({ runner, payload, timeoutMs: GENEROUS_TIMEOUT_MS });
  const outcome = await handle.outcome;
  assert.equal(outcome.state, "CANDIDATE_OUTCOME");
  if (outcome.state !== "CANDIDATE_OUTCOME") return;
  assert.equal(outcome.candidateOutcome.kind, "GENERATED", `expected a real GENERATED reduction all the way to 2 triangles, got ${JSON.stringify(outcome.candidateOutcome)}`);
  if (outcome.candidateOutcome.kind !== "GENERATED") return;
  assert.equal(outcome.candidateOutcome.candidate.metrics.candidateTriangleCount, 2);
  assert.equal(outcome.candidateOutcome.candidate.indices.length, 6);
  assert.equal(outcome.candidateOutcome.candidate.metrics.targetReached, true);
});

void test("RSP-6F-C UL3: a tiny, already-near-minimal mesh honestly reports NO_REDUCTION at an ultra-low target -- never a fabricated 'success', even when the request is for just 1 triangle", async () => {
  // A single flat-ish quad split into 2 triangles -- as small/minimal a
  // real mesh as this file's own fixtures get (short of the degenerate
  // 0/1-triangle inputs `static-candidate.test.ts` already covers at the
  // pure-core level). A near-zero error budget (the same proven idiom this
  // file already uses everywhere else for an honest NO_REDUCTION) means
  // the real simplifier legitimately cannot even collapse these 2
  // triangles into 1 without exceeding it.
  const grid = buildSmallUndulatingGrid(1); // 2 prepared triangles.
  const runner = new ProcessingJobRunner(createGeometryCandidateOnlyTrustedWorkerEntrypoints());
  const payload = buildGeometryCandidatePayloadForMesh(grid, "ul3-tiny", { simplification: { targetTriangleCount: 1, targetError: 1e-7 } });
  const handle = startGeometryCandidateJob({ runner, payload, timeoutMs: GENEROUS_TIMEOUT_MS });
  const outcome = await handle.outcome;
  assert.equal(outcome.state, "CANDIDATE_OUTCOME");
  if (outcome.state !== "CANDIDATE_OUTCOME") return;
  assert.equal(outcome.candidateOutcome.kind, "NO_REDUCTION", `fixture sanity: this tiny mesh under a near-zero error budget must legitimately produce NO_REDUCTION, not a fabricated GENERATED reduction, got ${JSON.stringify(outcome.candidateOutcome)}`);
});

void test("RSP-6F-C UL4: an ultra-thin feature survives an ultra-low-target real worker/job run without crashing, without a non-finite position, and with honestly MEASURED (never fabricated or silently missing) final preservation evidence", async () => {
  const spikeMesh = buildGridWithThinSpike(); // 9 prepared triangles (8-triangle grid + 1 needle-thin spike).
  const runner = new ProcessingJobRunner(createGeometryCandidateOnlyTrustedWorkerEntrypoints());
  const payload = buildGeometryCandidatePayloadForMesh(spikeMesh, "ul4-spike", {
    simplification: { targetTriangleCount: 2, targetError: 0.5 },
    preservation: VALID_PRESERVATION_INTENT,
    preservationResourceBudget: VALID_PRESERVATION_RESOURCE_BUDGET,
    preservationValidation: {
      referenceViews: [{ viewId: "front", clipFromPreparedPosition: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1], rasterWidth: 32, rasterHeight: 32 }],
      gatePolicy: {},
      thinPartPolicy: { thinRegionMaxDistancePixels: 100, minimumLostThinPixelsToFlag: 1 },
    },
    geometryPrecision: { ...VALID_GEOMETRY_PRECISION_QUANTIZE_REQUEST, positionPolicy: { kind: "QUANTIZE", step: 0.1 } },
  });
  const runOutcome = await (async () => {
    const handle = startGeometryCandidateJob({ runner, payload, timeoutMs: GENEROUS_TIMEOUT_MS });
    return handle.outcome;
  })();
  assert.equal(runOutcome.state, "CANDIDATE_OUTCOME", `an ultra-thin feature at an ultra-low target must never crash the job -- got state ${runOutcome.state}`);
  if (runOutcome.state !== "CANDIDATE_OUTCOME") return;

  // Ultra-low target genuinely reached, thin feature and all -- never
  // silently kept larger "to protect" the thin feature.
  assert.equal(runOutcome.candidateOutcome.kind, "GENERATED");
  if (runOutcome.candidateOutcome.kind !== "GENERATED") return;
  assert.equal(runOutcome.candidateOutcome.candidate.metrics.candidateTriangleCount, 2);

  // Finite-position postcondition (Section 1's own "remains authoritative"
  // requirement) genuinely holds at this extreme, over Stage 40's own
  // final positions -- not merely assumed.
  assert.equal(runOutcome.geometryPrecisionOutcome?.kind, "GENERATED", `expected a real GENERATED Stage-40 candidate, got ${JSON.stringify(runOutcome.geometryPrecisionOutcome)}`);
  if (runOutcome.geometryPrecisionOutcome?.kind !== "GENERATED") return;
  const stage40Positions = runOutcome.geometryPrecisionOutcome.candidate.positions;
  assert.ok(stage40Positions.length > 0);
  for (let i = 0; i < stage40Positions.length; i += 1) {
    assert.ok(Number.isFinite(stage40Positions[i]), `Stage-40 final position component [${String(i)}] is not finite: ${String(stage40Positions[i])}`);
  }

  // Final preservation evidence -- including this session's own new
  // degeneracy evidence -- was genuinely MEASURED for this run, never
  // silently missing (preservationValidation was requested) and never
  // fabricated (an INVALID_REQUEST/RESOURCE_LIMIT kind would also be an
  // honest, acceptable outcome here -- only a missing outcome, or a crash,
  // would be a violation).
  assert.equal(runOutcome.preservationEvaluation?.kind, "EVALUATED", `expected a real EVALUATED preservation outcome, got ${JSON.stringify(runOutcome.preservationEvaluation)}`);
  if (runOutcome.preservationEvaluation?.kind !== "EVALUATED") return;
  assert.equal(runOutcome.preservationEvaluation.evaluation.finalGeometryDegeneracy.completeness, "MEASURED");
});

void test("RSP-6F-C UL5: coarse Stage-40 quantization at the real worker/job level introduces genuine, honestly measured triangle/edge degeneracy -- finalGeometryDegeneracy is never fabricated as zero-loss", async () => {
  // Reuses CORR2 Blocker 2 Section 4 Test A's own exact, already-proven
  // fixture/configuration (NO_REDUCTION topology + a deliberately coarse
  // step=1.0 quantization over this file's own standard sphere) -- that
  // test already proves the silhouette moved; this test proves the SAME
  // real run's `finalGeometryDegeneracy` evidence honestly reports real,
  // non-zero introduced degeneracy, closing Section 59's own principle at
  // the coarsest end of the ultra-low matrix.
  const sphere = buildSphereWithOneUnreferencedVertex();
  const runner = new ProcessingJobRunner(createGeometryCandidateOnlyTrustedWorkerEntrypoints());
  const payload = buildGeometryCandidatePayloadForMesh(sphere, "ul5-coarse", {
    simplification: { targetTriangleCount: 1, targetError: 1e-7 },
    preservation: VALID_PRESERVATION_INTENT,
    preservationResourceBudget: VALID_PRESERVATION_RESOURCE_BUDGET,
    preservationValidation: {
      referenceViews: [{ viewId: "front", clipFromPreparedPosition: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1], rasterWidth: 32, rasterHeight: 32 }],
      gatePolicy: {},
    },
    geometryPrecision: { ...VALID_GEOMETRY_PRECISION_QUANTIZE_REQUEST, positionPolicy: { kind: "QUANTIZE", step: 1.0 } },
  });
  const handle = startGeometryCandidateJob({ runner, payload, timeoutMs: GENEROUS_TIMEOUT_MS });
  const outcome = await handle.outcome;
  assert.equal(outcome.state, "CANDIDATE_OUTCOME");
  if (outcome.state !== "CANDIDATE_OUTCOME") return;
  assert.equal(outcome.candidateOutcome.kind, "NO_REDUCTION", "fixture sanity: this target must legitimately produce NO_REDUCTION (same proven construction as CORR2 Blocker 2 Section 4 Test A)");
  assert.equal(outcome.geometryPrecisionOutcome?.kind, "GENERATED");
  assert.equal(outcome.preservationEvaluation?.kind, "EVALUATED");
  if (outcome.preservationEvaluation?.kind !== "EVALUATED") return;

  const degeneracy = outcome.preservationEvaluation.evaluation.finalGeometryDegeneracy;
  assert.equal(degeneracy.completeness, "MEASURED", `fixture sanity: finalGeometryDegeneracy must have been genuinely MEASURED, got ${JSON.stringify(degeneracy)}`);
  if (degeneracy.completeness !== "MEASURED") return;
  // A NO_REDUCTION topology outcome's own candidateIndices equal the
  // prepared source's indices exactly (no Stage-30 reduction occurred), so
  // preStage40 degeneracy is necessarily zero for this closed, healthy
  // sphere -- any degeneracy measured here can only be Stage-40-introduced.
  assert.equal(degeneracy.value.preStage40ZeroAreaTriangleCount, 0);
  assert.equal(degeneracy.value.preStage40CollapsedEdgeCount, 0);
  assert.ok(
    degeneracy.value.introducedZeroAreaTriangleCount > 0,
    `expected coarse step=1.0 quantization to introduce at least one zero-area triangle, got ${String(degeneracy.value.introducedZeroAreaTriangleCount)}`,
  );
  assert.ok(
    degeneracy.value.introducedCollapsedEdgeCount > 0,
    `expected coarse step=1.0 quantization to introduce at least one collapsed edge, got ${String(degeneracy.value.introducedCollapsedEdgeCount)}`,
  );
});

void test("RSP-6F-C UL6: repeated execution of the same real worker/job request is deterministic end-to-end -- candidateOutcome, geometryPrecisionOutcome, and preservationEvaluation (including finalGeometryDegeneracy) are all deep-equal across two independent runs", async () => {
  const sphere = buildSphereWithOneUnreferencedVertex();
  const buildPayload = () =>
    buildGeometryCandidatePayloadForMesh(sphere, "ul6-determinism", {
      simplification: { targetTriangleCount: 1, targetError: 1e-7 },
      preservation: VALID_PRESERVATION_INTENT,
      preservationResourceBudget: VALID_PRESERVATION_RESOURCE_BUDGET,
      preservationValidation: {
        referenceViews: [{ viewId: "front", clipFromPreparedPosition: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1], rasterWidth: 32, rasterHeight: 32 }],
        gatePolicy: {},
      },
      geometryPrecision: { ...VALID_GEOMETRY_PRECISION_QUANTIZE_REQUEST, positionPolicy: { kind: "QUANTIZE", step: 1.0 } },
    });

  async function runOnce() {
    const runner = new ProcessingJobRunner(createGeometryCandidateOnlyTrustedWorkerEntrypoints());
    const handle = startGeometryCandidateJob({ runner, payload: buildPayload(), timeoutMs: GENEROUS_TIMEOUT_MS });
    return handle.outcome;
  }

  const outcomeA = await runOnce();
  const outcomeB = await runOnce();
  assert.equal(outcomeA.state, "CANDIDATE_OUTCOME");
  assert.equal(outcomeB.state, "CANDIDATE_OUTCOME");
  if (outcomeA.state !== "CANDIDATE_OUTCOME" || outcomeB.state !== "CANDIDATE_OUTCOME") return;

  assert.deepEqual(outcomeA.candidateOutcome, outcomeB.candidateOutcome);
  assert.deepEqual(outcomeA.geometryPrecisionOutcome, outcomeB.geometryPrecisionOutcome);
  assert.deepEqual(outcomeA.preservationEvaluation, outcomeB.preservationEvaluation);
  // Fixture sanity: this is only a meaningful determinism proof if real,
  // substantial evidence was actually produced both times (not two
  // trivially-equal empty/undefined results).
  assert.equal(outcomeA.preservationEvaluation?.kind, "EVALUATED");
  if (outcomeA.preservationEvaluation?.kind === "EVALUATED") {
    assert.equal(outcomeA.preservationEvaluation.evaluation.finalGeometryDegeneracy.completeness, "MEASURED");
  }
});

// ---------------------------------------------------------------------------
// RSP-6F-C CORR1 -- real worker/job/ladder-layer regressions for the
// SIMPLIFIER_EMPTY_RESULT hardening fix (see static-candidate.test.ts's
// own CORR1-CORE1/CORE2 for the pure-core-level reproduction and negative
// control). These four tests exercise the REAL `ProcessingJobRunner` ->
// geometry candidate worker -> `createStaticGeometryCandidate` path end
// to end, using this file's own standard `buildSphereWithOneUnreferencedVertex`
// fixture at `targetTriangleCount: 1, targetError: 0.6` -- confirmed via
// direct sweep (see static-candidate.test.ts) to reliably and reproducibly
// collapse to a genuinely EMPTY (0-triangle) simplifier result, comfortably
// inside the always-empty range, not the fragile transition boundary.
// ---------------------------------------------------------------------------

const CORR1_EMPTY_RESULT_SIMPLIFICATION = { targetTriangleCount: 1, targetError: 0.6 } as const;

void test("RSP-6F-C CORR1-WORKER1: a real worker/job dispatch that collapses to zero triangles completes normally as SIMPLIFIER_EMPTY_RESULT -- no throw, no crash, no timeout -- and reports only the genuinely-completed PARSING/PREPARING progress phases", async () => {
  const runner = new ProcessingJobRunner(createGeometryCandidateOnlyTrustedWorkerEntrypoints());
  const sphere = buildSphereWithOneUnreferencedVertex();
  const progressEvents: ProcessingJobProgressEvent[] = [];
  const handle = startGeometryCandidateJob({
    runner,
    payload: buildGeometryCandidatePayloadForMesh(sphere, "corr1-worker1", { simplification: CORR1_EMPTY_RESULT_SIMPLIFICATION }),
    timeoutMs: GENEROUS_TIMEOUT_MS,
    onProgress: (event) => {
      progressEvents.push(event);
    },
  });
  const outcome = await handle.outcome;

  // The core CORR1 proof at the real-worker layer: this completes as an
  // ordinary CANDIDATE_OUTCOME, never TIMED_OUT, never CANCELLED, and the
  // real worker/job/runner machinery never throws an uncaught exception
  // (if it had, this `await` itself would reject and fail this test).
  assert.equal(outcome.state, "CANDIDATE_OUTCOME");
  if (outcome.state !== "CANDIDATE_OUTCOME") return;
  assert.equal(outcome.candidateOutcome.kind, "SIMPLIFIER_EMPTY_RESULT", `fixture sanity: this target/error must legitimately collapse to zero triangles, got ${JSON.stringify(outcome.candidateOutcome)}`);
  if (outcome.candidateOutcome.kind !== "SIMPLIFIER_EMPTY_RESULT") return;
  assert.equal(outcome.candidateOutcome.metrics.preparedTriangleCountBeforeSimplification, 256);
  assert.equal(outcome.candidateOutcome.metrics.requestedTargetTriangleCount, 1);
  assert.ok(!("candidate" in outcome.candidateOutcome), "SIMPLIFIER_EMPTY_RESULT must never carry a fabricated `candidate` field over the real worker path either");

  // Neither Stage 40 nor Stage 100 was requested by this payload, so both
  // are correctly absent -- confirmed properly (with both stages actually
  // REQUESTED) by CORR1-STAGE40 and CORR1-PRESERVATION below.
  assert.equal(outcome.geometryPrecisionOutcome, undefined);
  assert.equal(outcome.preservationEvaluation, undefined);

  // Progress stays truthful: PARSING and PREPARING genuinely completed;
  // SIMPLIFYING is silently never claimed for this outcome (the shared
  // `simplifierActuallyRan` gate is scoped to GENERATED/NO_REDUCTION only
  // -- silence, not a false claim, per this fix's own deliberate,
  // minimal-risk design choice not to also broaden that gate); no
  // CANDIDATE_READY is ever fabricated.
  const phases = progressEvents.map((e) => e.phase);
  assert.deepEqual(phases, ["PARSING", "PREPARING"], "no fabricated SIMPLIFYING/CANDIDATE_READY for a SIMPLIFIER_EMPTY_RESULT outcome");
});

void test("RSP-6F-C CORR1-STAGE40: SIMPLIFIER_EMPTY_RESULT + Geometry Precision requested -- Stage 40 is never invoked, geometryPrecisionOutcome stays absent (never fabricated), and no QUANTIZING_GEOMETRY/CANDIDATE_READY progress is ever claimed", async () => {
  const runner = new ProcessingJobRunner(createGeometryCandidateOnlyTrustedWorkerEntrypoints());
  const sphere = buildSphereWithOneUnreferencedVertex();
  const progressEvents: ProcessingJobProgressEvent[] = [];
  const payload = buildGeometryCandidatePayloadForMesh(sphere, "corr1-stage40", {
    simplification: CORR1_EMPTY_RESULT_SIMPLIFICATION,
    geometryPrecision: VALID_GEOMETRY_PRECISION_QUANTIZE_REQUEST,
    geometryPrecisionLogicalOutputIdentity: DEFAULT_GEOMETRY_PRECISION_LOGICAL_OUTPUT_IDENTITY,
  });
  const handle = startGeometryCandidateJob({
    runner,
    payload,
    timeoutMs: GENEROUS_TIMEOUT_MS,
    onProgress: (event) => {
      progressEvents.push(event);
    },
  });
  const outcome = await handle.outcome;
  assert.equal(outcome.state, "CANDIDATE_OUTCOME");
  if (outcome.state !== "CANDIDATE_OUTCOME") return;
  assert.equal(outcome.candidateOutcome.kind, "SIMPLIFIER_EMPTY_RESULT");

  // The existing GENERATED/NO_REDUCTION-only Stage-40 gate
  // (`simplifierActuallyRan` in geometry-candidate-worker.ts and the
  // mirrored `findMissingRequiredGeometryPrecisionOutcome` gate in
  // geometry-candidate-job.ts) already, correctly, and automatically
  // excludes SIMPLIFIER_EMPTY_RESULT with zero code changes -- this is
  // the real end-to-end proof, requesting Geometry Precision against a
  // request that is KNOWN to collapse to zero triangles.
  assert.equal(outcome.geometryPrecisionOutcome, undefined, "Geometry Precision (Stage 40) must never run against a SIMPLIFIER_EMPTY_RESULT topology outcome, even when requested");
  // Direct host-side confirmation of the same gate
  // (findMissingRequiredGeometryPrecisionOutcome): with no
  // geometryPrecisionOutcome present at all, there is nothing for this
  // fail-closed guard to flag as MISSING -- it must report false (no
  // violation), exactly like an ordinary
  // NOT_READY_FOR_SIMPLIFICATION/INVALID_REQUEST outcome would.
  assert.equal(findMissingRequiredGeometryPrecisionOutcome(outcome.candidateOutcome, outcome.geometryPrecisionOutcome, payload), false);

  const phases = progressEvents.map((e) => e.phase);
  assert.deepEqual(phases, ["PARSING", "PREPARING"], "no QUANTIZING_GEOMETRY/CANDIDATE_READY may ever be claimed when Stage 40 never ran");
});

void test("RSP-6F-C CORR1-PRESERVATION: SIMPLIFIER_EMPTY_RESULT + preservation validation requested -- preservationEvaluation is never fabricated, and no VALIDATING_PRESERVATION/CANDIDATE_READY progress is ever claimed", async () => {
  const runner = new ProcessingJobRunner(createGeometryCandidateOnlyTrustedWorkerEntrypoints());
  const sphere = buildSphereWithOneUnreferencedVertex();
  const progressEvents: ProcessingJobProgressEvent[] = [];
  const handle = startGeometryCandidateJob({
    runner,
    payload: buildGeometryCandidatePayloadForMesh(sphere, "corr1-preservation", {
      simplification: CORR1_EMPTY_RESULT_SIMPLIFICATION,
      preservation: VALID_PRESERVATION_INTENT,
      preservationResourceBudget: VALID_PRESERVATION_RESOURCE_BUDGET,
      preservationValidation: VALID_PRESERVATION_VALIDATION_POLICY,
    }),
    timeoutMs: GENEROUS_TIMEOUT_MS,
    onProgress: (event) => {
      progressEvents.push(event);
    },
  });
  const outcome = await handle.outcome;
  assert.equal(outcome.state, "CANDIDATE_OUTCOME");
  if (outcome.state !== "CANDIDATE_OUTCOME") return;
  assert.equal(outcome.candidateOutcome.kind, "SIMPLIFIER_EMPTY_RESULT");

  // No CANDIDATE_READY, no fabricated VALIDATING_PRESERVATION: the
  // worker's own `finalRequestedCandidateGenerated` gate is keyed off
  // `candidateOutcome.outcome.kind === "GENERATED"` (legacy path, no
  // Geometry Precision requested here) -- SIMPLIFIER_EMPTY_RESULT already
  // falls outside that check with zero code changes.
  assert.equal(outcome.preservationEvaluation, undefined, "preservation evaluation (Stage 100) must never run against a SIMPLIFIER_EMPTY_RESULT topology outcome, even when validation was requested");

  const phases = progressEvents.map((e) => e.phase);
  assert.deepEqual(phases, ["PARSING", "PREPARING"], "no VALIDATING_PRESERVATION/CANDIDATE_READY may ever be claimed when preservation evaluation never ran");
});

void test("RSP-6F-C CORR1-IMMUTABILITY: source/resource bytes handed to the payload are byte-for-byte unchanged after a real worker/job run that hits SIMPLIFIER_EMPTY_RESULT", async () => {
  const runner = new ProcessingJobRunner(createGeometryCandidateOnlyTrustedWorkerEntrypoints());
  const sphere = buildSphereWithOneUnreferencedVertex();
  const payload = buildGeometryCandidatePayloadForMesh(sphere, "corr1-immutability", { simplification: CORR1_EMPTY_RESULT_SIMPLIFICATION });
  const resourceMap = payload.format === "gltf" ? payload.resourceMap : undefined;
  assert.ok(resourceMap !== undefined);
  const bufferUri = Object.keys(resourceMap)[0];
  assert.ok(bufferUri !== undefined);
  const originalBytes = resourceMap[bufferUri];
  assert.ok(originalBytes !== undefined);
  const snapshotBeforeRun = Uint8Array.from(originalBytes);

  const outcome = await startGeometryCandidateJob({ runner, payload, timeoutMs: GENEROUS_TIMEOUT_MS }).outcome;
  assert.equal(outcome.state, "CANDIDATE_OUTCOME");
  if (outcome.state === "CANDIDATE_OUTCOME") {
    assert.equal(outcome.candidateOutcome.kind, "SIMPLIFIER_EMPTY_RESULT", "fixture sanity: this run must genuinely hit the empty-result path for this to be a meaningful CORR1 immutability proof");
  }

  assert.deepEqual(Array.from(resourceMap[bufferUri] ?? new Uint8Array()), Array.from(snapshotBeforeRun), "the source resource bytes handed to the payload must be byte-for-byte unchanged after a SIMPLIFIER_EMPTY_RESULT worker/job run");
});


// ---------------------------------------------------------------------------
// WK: RSP-6F-D #226 -- tangent repair through the REAL worker/job path
// (worker-thread dispatch via `startGeometryCandidateJob`, exactly like
// every other real-worker group in this file -- `geometry-candidate-worker.ts`
// has no dedicated test file of its own; it is only ever exercised through
// this real job-dispatch boundary, matching this file's own established
// convention for every other worker-internal stage).
// ---------------------------------------------------------------------------

const GENEROUS_TANGENT_RESOURCE_BUDGET: TangentRegenerationResourceBudgetWire = {
  maxTriangleCount: 100_000,
  maxCornerCount: 300_000,
  maxVertexCount: 100_000,
};

/**
 * RSP-6F-D three-blocker correction (Blocker 3): the `CapabilityManifest`
 * a real caller would have admitted `TANGENT_REGENERATION_CAPABILITY`
 * into, at the exact real implementation version/determinism class this
 * repository's own real generator (`repairTangentsForCandidate`) reports
 * on a genuine `REGENERATED` outcome (`TANGENT_REGENERATION_IMPLEMENTATION_VERSION`,
 * `LOGICALLY_DETERMINISTIC`) -- passed as `startGeometryCandidateJob`'s
 * own `capabilities` input wherever a test expects a REGENERATED outcome
 * to be genuinely ACCEPTED as CANDIDATE_OUTCOME (see
 * `findUnverifiedTangentRegenerationCapability`'s own doc comment for
 * why this is now required: a REGENERATED result is never accepted
 * without proving the caller's own admitted evidence covers it).
 */
const TEST_CAPABILITIES_WITH_TANGENT_REGENERATION: CapabilityManifest = createCapabilityManifest([
  { capability: TANGENT_REGENERATION_CAPABILITY, implementationVersion: TANGENT_REGENERATION_IMPLEMENTATION_VERSION, determinismClass: "LOGICALLY_DETERMINISTIC" },
]);

/**
 * RSP-6F-D identity-binding continuation (ID-BIND): the full
 * `ToolchainManifest` wrapping `TEST_CAPABILITIES_WITH_TANGENT_REGENERATION`
 * above, plus its OWN real `computeToolchainIdentity` result -- passed as
 * `startGeometryCandidateJob`'s `toolchainManifest`/`toolchainIdentity`
 * pair wherever a test expects a REGENERATED outcome to be genuinely
 * ACCEPTED as CANDIDATE_OUTCOME post-ID-BIND (see
 * `findToolchainManifestIdentityMismatch`'s own doc comment: a bare
 * `CapabilityManifest` with no bound `toolchainIdentity` no longer
 * suffices).
 */
const TEST_TOOLCHAIN_MANIFEST_WITH_TANGENT_REGENERATION: ToolchainManifest = {
  prepEngineVersion: "prep-engine-rsp6fd-id-bind-job-test-fixture",
  semanticNormalizationVersion: ASSET_SEMANTICS_NORMALIZATION_VERSION,
  capabilities: TEST_CAPABILITIES_WITH_TANGENT_REGENERATION,
  technicalRepairs: createTechnicalRepairRegistry([]),
  processingPlannerImplementationVersion: ASSET_TRANSLATION_PLAN_IMPLEMENTATION_VERSION,
};
const TEST_TOOLCHAIN_IDENTITY_WITH_TANGENT_REGENERATION = computeToolchainIdentity(TEST_TOOLCHAIN_MANIFEST_WITH_TANGENT_REGENERATION);

/** Same loop order as `buildSmallUndulatingGrid` above (outer j, inner i) -- vertex index `k = j*stride+i` -- so a uniform "up" normal and a simple (i/segments, j/segments) UV line up with it exactly, vertex for vertex. */
function buildUniformUpNormalsForGrid(segments: number): readonly number[] {
  const normals: number[] = [];
  for (let j = 0; j <= segments; j += 1) {
    for (let i = 0; i <= segments; i += 1) {
      normals.push(0, 0, 1);
    }
  }
  return normals;
}

function buildUvForGrid(segments: number): readonly number[] {
  const uv: number[] = [];
  for (let j = 0; j <= segments; j += 1) {
    for (let i = 0; i <= segments; i += 1) {
      uv.push(i / segments, j / segments);
    }
  }
  return uv;
}

/**
 * Builds a real `GeometryCandidateWorkerPayload` for a small, near-flat
 * undulating grid carrying POSITION/NORMAL/TEXCOORD_0 and a real material
 * with a `normalTexture` -- the minimal real shape
 * `materialUsesTangentSpaceDetail: true` requires (see
 * `tangent-necessity-adapter.ts`'s own `resolveEffectiveNormalTextureTexCoord`).
 * The referenced image's own bytes are an arbitrary, never-decoded
 * placeholder -- gltf-transform's own `NodeIO#readJSON` never decodes
 * pixel content merely to answer `Material#getNormalTextureInfo()`/
 * `TextureInfo#getTexCoord()`, so no real PNG is needed for this to be a
 * genuine, real-worker-read glTF document. `includeNormal: false` builds
 * the deliberately-missing-precondition variant WK3 needs, from the exact
 * same otherwise-valid base.
 */
function buildNormalMappedGridPayload(options: {
  readonly tangentRegeneration?: GeometryCandidateWorkerPayload["tangentRegeneration"];
  readonly includeNormal?: boolean;
  /** WK5: overrides ONE flattened normal component (e.g. index 0 = vertex 0's x) with a deliberately non-finite value, keeping every other real fact (material/NORMAL-presence/UV/shape) genuinely valid -- exercises the real worker/job path's own deep-shape validation (`findDeepShapeInvalidity` in `tangent-regeneration.ts`), never a hand-constructed pure-core request. */
  readonly corruptNormalComponentAtIndex?: number;
  /** SAF1 (RSP-6F-D "Logical Output Identity Binding & Closure Completion" Sec 19): the same idea as `corruptNormalComponentAtIndex`, applied to ONE flattened POSITION component instead. */
  readonly corruptPositionComponentAtIndex?: number;
  /** SAF3 (RSP-6F-D Sec 19): the same idea as `corruptNormalComponentAtIndex`, applied to ONE flattened TEXCOORD_0 (UV) component instead. */
  readonly corruptUvComponentAtIndex?: number;
  /** SAF5 (RSP-6F-D Sec 19): overrides ONE index value in the real indices accessor with a deliberately out-of-range value (>= vertexCount), keeping the accessor's own count/byte-length structurally valid glTF (a real document a loader would accept) -- exercises the real worker/job path's own deep-shape validation of index bounds, never a hand-constructed pure-core request. */
  readonly corruptIndexValueAtPosition?: number;
  /** RSP-6F-D three-blocker correction (Blocker 2, TC-FIX2): adds a real, already-present TANGENT accessor (uniform VEC4, w = +1) over the same vertex domain -- `evaluateTangentNecessity`'s PRESERVED outcome (TN4) is decided purely from `existingTangentPresent`/`topologyChanged`/`positionsChanged`, never from the actual stored tangent values, so a uniform placeholder is a genuine, sufficient fixture for proving PRESERVED is honestly reached (never revalidated/regenerated) through the real worker/job path. */
  readonly includeExistingTangent?: boolean;
  /** RSP-6F-D three-blocker correction (Blocker 2, TC-FIX2/TC-FIX3): overrides the default (topology-reducing) `simplification` request -- e.g. a target/error pair that legitimately produces NO_REDUCTION (mirrors the RSP-6F-B §11 fixture technique exactly), needed so `topologyChanged`/`positionsChanged` are both honestly `false` for a PRESERVED proof, or so a REGENERATION_REQUIRED proof is not confounded by a topology change. */
  readonly simplification?: GeometryCandidateWorkerPayload["simplification"];
}): GeometryCandidateWorkerPayload {
  const segments = 2;
  const grid = buildSmallUndulatingGrid(segments);
  const vertexCount = grid.positions.length / 3;
  const includeNormal = options.includeNormal ?? true;
  const includeExistingTangent = options.includeExistingTangent ?? false;

  const positionValues = [...grid.positions];
  if (options.corruptPositionComponentAtIndex !== undefined) {
    positionValues[options.corruptPositionComponentAtIndex] = Number.NaN;
  }
  const positionsBytes = encodeFloat32(positionValues);
  const normalValues = [...buildUniformUpNormalsForGrid(segments)];
  if (options.corruptNormalComponentAtIndex !== undefined) {
    normalValues[options.corruptNormalComponentAtIndex] = Number.NaN;
  }
  const normalsBytes = encodeFloat32(normalValues);
  const uvValues = [...buildUvForGrid(segments)];
  if (options.corruptUvComponentAtIndex !== undefined) {
    uvValues[options.corruptUvComponentAtIndex] = Number.NaN;
  }
  const uvBytes = encodeFloat32(uvValues);
  const indexValues = [...grid.indices];
  if (options.corruptIndexValueAtPosition !== undefined) {
    indexValues[options.corruptIndexValueAtPosition] = vertexCount + 100;
  }
  const indicesBytes = encodeUint32(indexValues);
  const imageBytes = new Uint8Array([0, 1, 2, 3]);
  const tangentValues: number[] = [];
  if (includeExistingTangent) {
    for (let v = 0; v < vertexCount; v += 1) {
      tangentValues.push(1, 0, 0, 1);
    }
  }
  const tangentBytes = includeExistingTangent ? encodeFloat32(tangentValues) : undefined;

  const parts = [
    positionsBytes,
    ...(includeNormal ? [normalsBytes] : []),
    uvBytes,
    ...(tangentBytes !== undefined ? [tangentBytes] : []),
    indicesBytes,
    imageBytes,
  ];
  const totalLength = parts.reduce((sum, part) => sum + part.byteLength, 0);
  const combined = new Uint8Array(totalLength);
  const bufferViews: { readonly buffer: 0; readonly byteOffset: number; readonly byteLength: number }[] = [];
  let offset = 0;
  for (const part of parts) {
    combined.set(part, offset);
    bufferViews.push({ buffer: 0, byteOffset: offset, byteLength: part.byteLength });
    offset += part.byteLength;
  }
  const bufferUri = `data:application/octet-stream;base64,${Buffer.from(combined).toString("base64")}`;

  const attributes: Record<string, number> = { POSITION: 0 };
  const accessors: Record<string, unknown>[] = [{ bufferView: 0, componentType: 5126, count: vertexCount, type: "VEC3" }];
  let nextAccessor = 1;
  if (includeNormal) {
    accessors.push({ bufferView: nextAccessor, componentType: 5126, count: vertexCount, type: "VEC3" });
    attributes.NORMAL = nextAccessor;
    nextAccessor += 1;
  }
  accessors.push({ bufferView: nextAccessor, componentType: 5126, count: vertexCount, type: "VEC2" });
  attributes.TEXCOORD_0 = nextAccessor;
  nextAccessor += 1;
  if (includeExistingTangent) {
    accessors.push({ bufferView: nextAccessor, componentType: 5126, count: vertexCount, type: "VEC4" });
    attributes.TANGENT = nextAccessor;
    nextAccessor += 1;
  }
  const indicesAccessorIndex = nextAccessor;
  accessors.push({ bufferView: nextAccessor, componentType: 5125, count: grid.indices.length, type: "SCALAR" });
  nextAccessor += 1;
  const imageBufferViewIndex = bufferViews.length - 1;

  const gltfJson: Record<string, unknown> = {
    asset: { version: "2.0" },
    scene: 0,
    scenes: [{ nodes: [0] }],
    nodes: [{ mesh: 0, name: "NormalMappedGrid" }],
    meshes: [{ name: "NormalMappedGrid", primitives: [{ attributes, indices: indicesAccessorIndex, material: 0, mode: 4 }] }],
    accessors,
    bufferViews,
    buffers: [{ uri: bufferUri, byteLength: combined.byteLength }],
    materials: [{ name: "NormalMappedMaterial", normalTexture: { index: 0 } }],
    textures: [{ source: 0 }],
    images: [{ mimeType: "image/png", bufferView: imageBufferViewIndex }],
  };

  const sourceGraphHash = `sha256:wk-normal-mapped-grid-${includeNormal ? "n" : "nn"}-${includeExistingTangent ? "tan" : "notan"}-${options.corruptNormalComponentAtIndex ?? "clean"}`;
  const identity = {
    sourceGraphHash,
    primitiveLocatorValue: createPrimitiveStructuralLocator(sourceGraphHash, 0, 0).value,
    meshLocatorValue: createMeshStructuralLocator(sourceGraphHash, 0).value,
  };
  return {
    format: "gltf",
    gltfJson,
    resourceMap: { [bufferUri]: combined },
    primitiveLocator: { meshIndex: 0, primitiveIndex: 0 },
    identity,
    logicalOutputIdentity: DEFAULT_LOGICAL_OUTPUT_IDENTITY,
    maxTriangleCountForDeepAnalysis: 1_000_000,
    applyAutoSafeRepairs: true,
    translationEligibility: eligible(identity),
    simplification: options.simplification ?? { targetTriangleCount: 4, targetError: 0.5 },
    domainResourceBudget: GENEROUS_CANDIDATE_BUDGET,
    ...(options.tangentRegeneration !== undefined ? { tangentRegeneration: options.tangentRegeneration } : {}),
  };
}


// ---------------------------------------------------------------------------
// EMPTY-TANGENT1 (RSP-6F-D "Logical Output Identity Binding & Closure
// Completion", Sec 16-17): the CORR1-WORKER1/STAGE40/PRESERVATION tests
// above already prove Stage 40 (Geometry Precision) and Stage 100
// (preservation evaluation) are never attempted for a SIMPLIFIER_EMPTY_RESULT
// topology outcome, via the shared `simplifierActuallyRan` gate
// (`geometry-candidate-worker.ts`: `kind === "GENERATED" || kind ===
// "NO_REDUCTION"`, which by construction and by reading the full
// `StaticGeometryCandidateOutcome` union excludes SIMPLIFIER_EMPTY_RESULT
// and all other non-candidate kinds). This test closes the one remaining
// gap: none of those tests ever requested tangent regeneration, so the
// SAME gate's effect on `tangentRepairOutcome` (also scoped to
// `simplifierActuallyRan`) was never directly exercised end to end. This
// is the RSP-6F-C CORR1 boundary EMPTY-TANGENT1 is required to protect.
// ---------------------------------------------------------------------------

/**
 * The real, established `buildSphereWithOneUnreferencedVertex` fixture
 * with `CORR1_EMPTY_RESULT_SIMPLIFICATION` reliably collapses to a
 * genuine zero-triangle `SIMPLIFIER_EMPTY_RESULT` (confirmed by
 * CORR1-WORKER1 above), but that shared mesh helper carries no
 * NORMAL/TEXCOORD_0 attributes or normal-mapped material, so it is never
 * itself tangent-repair-eligible. This dedicated fixture adds real,
 * well-formed NORMAL (per-vertex outward sphere normal) and TEXCOORD_0
 * attributes plus a `normalTexture` material -- genuinely
 * `materialUsesTangentSpaceDetail`-eligible, with no existing TANGENT
 * accessor -- over the exact same positions/indices, so the identical,
 * already-proven-reliable empty-collapse simplification request applies.
 */
function buildEmptyResultNormalMappedSpherePayload(tangentRegeneration: GeometryCandidateWorkerPayload["tangentRegeneration"]): GeometryCandidateWorkerPayload {
  const sphere = buildSphereWithOneUnreferencedVertex();
  const vertexCount = sphere.positions.length / 3;

  const normalValues: number[] = [];
  for (let v = 0; v < vertexCount; v += 1) {
    const x = sphere.positions[v * 3] ?? 0;
    const y = sphere.positions[v * 3 + 1] ?? 0;
    const z = sphere.positions[v * 3 + 2] ?? 0;
    const length = Math.sqrt(x * x + y * y + z * z) || 1;
    normalValues.push(x / length, y / length, z / length);
  }
  const uvValues: number[] = [];
  for (let v = 0; v < vertexCount; v += 1) {
    uvValues.push((v % 2) * 1.0, ((v + 1) % 2) * 1.0);
  }

  const positionsBytes = encodeFloat32(sphere.positions);
  const normalsBytes = encodeFloat32(normalValues);
  const uvBytes = encodeFloat32(uvValues);
  const indicesBytes = encodeUint32(sphere.indices);
  const imageBytes = new Uint8Array([0, 1, 2, 3]);

  const parts = [positionsBytes, normalsBytes, uvBytes, indicesBytes, imageBytes];
  const totalLength = parts.reduce((sum, part) => sum + part.byteLength, 0);
  const combined = new Uint8Array(totalLength);
  const bufferViews: { readonly buffer: 0; readonly byteOffset: number; readonly byteLength: number }[] = [];
  let offset = 0;
  for (const part of parts) {
    combined.set(part, offset);
    bufferViews.push({ buffer: 0, byteOffset: offset, byteLength: part.byteLength });
    offset += part.byteLength;
  }
  const bufferUri = `data:application/octet-stream;base64,${Buffer.from(combined).toString("base64")}`;

  const gltfJson = {
    asset: { version: "2.0" },
    scene: 0,
    scenes: [{ nodes: [0] }],
    nodes: [{ mesh: 0, name: "EmptyResultNormalMappedSphere" }],
    meshes: [{ name: "EmptyResultNormalMappedSphere", primitives: [{ attributes: { POSITION: 0, NORMAL: 1, TEXCOORD_0: 2 }, indices: 3, material: 0, mode: 4 }] }],
    accessors: [
      { bufferView: 0, componentType: 5126, count: vertexCount, type: "VEC3" },
      { bufferView: 1, componentType: 5126, count: vertexCount, type: "VEC3" },
      { bufferView: 2, componentType: 5126, count: vertexCount, type: "VEC2" },
      { bufferView: 3, componentType: 5125, count: sphere.indices.length, type: "SCALAR" },
    ],
    bufferViews,
    buffers: [{ uri: bufferUri, byteLength: combined.byteLength }],
    materials: [{ name: "NormalMappedMaterial", normalTexture: { index: 0 } }],
    textures: [{ source: 0 }],
    images: [{ mimeType: "image/png", bufferView: 4 }],
  };

  const sourceGraphHash = "sha256:rsp6f-d-empty-tangent1-normal-mapped-sphere";
  const identity = {
    sourceGraphHash,
    primitiveLocatorValue: createPrimitiveStructuralLocator(sourceGraphHash, 0, 0).value,
    meshLocatorValue: createMeshStructuralLocator(sourceGraphHash, 0).value,
  };
  return {
    format: "gltf",
    gltfJson,
    resourceMap: { [bufferUri]: combined },
    primitiveLocator: { meshIndex: 0, primitiveIndex: 0 },
    identity,
    logicalOutputIdentity: DEFAULT_LOGICAL_OUTPUT_IDENTITY,
    maxTriangleCountForDeepAnalysis: 1_000_000,
    applyAutoSafeRepairs: true,
    translationEligibility: eligible(identity),
    simplification: CORR1_EMPTY_RESULT_SIMPLIFICATION,
    domainResourceBudget: GENEROUS_CANDIDATE_BUDGET,
    ...(tangentRegeneration === undefined ? {} : { tangentRegeneration }),
  };
}

void test("EMPTY-TANGENT1: a SIMPLIFIER_EMPTY_RESULT candidate over normal-mapped source material (tangent generation genuinely required, no existing TANGENT) never produces a tangentRepairOutcome, never runs tangent generation, never runs Stage 40, never runs Stage 100, and CANDIDATE_READY is never reached -- protects the RSP-6F-C CORR1 boundary end to end through the real worker/job/runner path", async () => {
  const runner = new ProcessingJobRunner(createGeometryCandidateOnlyTrustedWorkerEntrypoints());
  const progressEvents: ProcessingJobProgressEvent[] = [];
  const payload = buildEmptyResultNormalMappedSpherePayload({ resourceBudget: GENEROUS_TANGENT_RESOURCE_BUDGET, applyToDocument: true });

  const outcome = await startGeometryCandidateJob({
    runner,
    payload,
    timeoutMs: GENEROUS_TIMEOUT_MS,
    toolchainManifest: TEST_TOOLCHAIN_MANIFEST_WITH_TANGENT_REGENERATION,
    toolchainIdentity: TEST_TOOLCHAIN_IDENTITY_WITH_TANGENT_REGENERATION,
    onProgress: (event) => {
      progressEvents.push(event);
    },
  }).outcome;

  assert.equal(outcome.state, "CANDIDATE_OUTCOME", `EMPTY-TANGENT1: expected an ordinary completed CANDIDATE_OUTCOME (never IDENTITY_MISMATCH/TIMED_OUT/CANCELLED), got ${outcome.state}`);
  if (outcome.state !== "CANDIDATE_OUTCOME") return;
  assert.equal(
    outcome.candidateOutcome.kind,
    "SIMPLIFIER_EMPTY_RESULT",
    `fixture sanity: this exact mesh/target/error combination is the same one CORR1-WORKER1 already confirmed reliably collapses to zero triangles, got ${JSON.stringify(outcome.candidateOutcome)}`,
  );

  // The core EMPTY-TANGENT1 proof: a genuinely tangent-eligible request
  // (normal-mapped material, no existing TANGENT, a real tangentRegeneration
  // config admitted by a manifest that genuinely supports it) still never
  // produces a tangentRepairOutcome when the simplifier itself never
  // produced a usable final candidate to evaluate tangents against.
  assert.equal(
    outcome.tangentRepairOutcome,
    undefined,
    `tangentRepairOutcome must stay absent (never fabricated, never a real REGENERATED/PRESERVED/etc computed against no candidate) for a SIMPLIFIER_EMPTY_RESULT outcome, got ${JSON.stringify(outcome.tangentRepairOutcome)}`,
  );
  assert.equal(outcome.geometryPrecisionOutcome, undefined, "Stage 40 must never run either, for the same reason CORR1-STAGE40 already proves");
  assert.equal(outcome.preservationEvaluation, undefined, "Stage 100 must never run either, for the same reason CORR1-PRESERVATION already proves");

  // No REPAIRING_TANGENTS/CANDIDATE_READY progress may ever be claimed --
  // only the genuinely-completed PARSING/PREPARING phases, exactly like
  // every other CORR1 SIMPLIFIER_EMPTY_RESULT proof in this file.
  const phases = progressEvents.map((e) => e.phase);
  assert.deepEqual(phases, ["PARSING", "PREPARING"], "no fabricated SIMPLIFYING/REPAIRING_TANGENTS/CANDIDATE_READY progress for a SIMPLIFIER_EMPTY_RESULT outcome, even with tangent regeneration genuinely requested and genuinely admitted");
});

void test("startGeometryCandidateJob (RSP-6F-D #226/#227 WK1): a normal-mapped primitive with no existing TANGENT accessor genuinely REGENERATES a real tangent accessor through the real worker/job path -- correct vertex count, correct generator evidence, REPAIRING_TANGENTS reported before CANDIDATE_READY, and CANDIDATE_READY is genuinely reached", async () => {
  const runner = new ProcessingJobRunner(createGeometryCandidateOnlyTrustedWorkerEntrypoints());
  const payload = buildNormalMappedGridPayload({ tangentRegeneration: { resourceBudget: GENEROUS_TANGENT_RESOURCE_BUDGET, applyToDocument: true } });
  const progressEvents: ProcessingJobProgressEvent[] = [];
  const outcome = await startGeometryCandidateJob({
    runner,
    payload,
    timeoutMs: GENEROUS_TIMEOUT_MS,
    toolchainManifest: TEST_TOOLCHAIN_MANIFEST_WITH_TANGENT_REGENERATION,
    toolchainIdentity: TEST_TOOLCHAIN_IDENTITY_WITH_TANGENT_REGENERATION,
    onProgress: (event) => {
      progressEvents.push(event);
    },
  }).outcome;

  assert.equal(outcome.state, "CANDIDATE_OUTCOME");
  if (outcome.state !== "CANDIDATE_OUTCOME") return;
  assert.ok(
    outcome.candidateOutcome.kind === "GENERATED" || outcome.candidateOutcome.kind === "NO_REDUCTION",
    `fixture sanity: expected a real, completed simplifier run (GENERATED or NO_REDUCTION) for tangent evaluation to have run against, got ${outcome.candidateOutcome.kind}`,
  );

  const tangentOutcome: TangentRepairOutcome | undefined = outcome.tangentRepairOutcome;
  assert.notEqual(tangentOutcome, undefined, "a tangentRegeneration request against a normal-mapped primitive with no existing TANGENT must produce a tangentRepairOutcome");
  assert.equal(tangentOutcome?.kind, "REGENERATED", `expected REGENERATED (real material needs tangent-space detail, no existing TANGENT, NORMAL/UV both present), got ${JSON.stringify(tangentOutcome)}`);
  if (tangentOutcome?.kind !== "REGENERATED") return;

  const { candidate } = tangentOutcome;
  assert.equal(candidate.tangents.length, candidate.vertexCount * 4, "REGENERATED tangents must be one VEC4 per indexed vertex");
  assert.equal(candidate.vertexCount, 9, "fixture sanity: the 3x3 grid has 9 indexed vertices, and Geometry Precision was never requested, so the vertex domain is untouched");
  assert.equal(candidate.generator.implementationCapability, "TANGENT_REGENERATION");
  assert.equal(candidate.generator.implementationVersion, TANGENT_REGENERATION_IMPLEMENTATION_VERSION);
  assert.equal(candidate.generator.determinismClass, "LOGICALLY_DETERMINISTIC");
  assert.deepEqual(candidate.identity, payload.identity);
  assert.equal(candidate.logicalOutputIdentity, payload.logicalOutputIdentity, "no Geometry Precision was requested, so the tangent request's own logicalOutputIdentity must be the SAME finalLogicalOutputIdentity as the Stage-30-only candidate -- see this milestone's own #227 design (reuse, never a parallel identity system)");
  for (let i = 0; i < candidate.vertexCount; i += 1) {
    const w = candidate.tangents[i * 4 + 3];
    assert.ok(w === 1 || w === -1, `tangent handedness (component w) must be exactly +-1 for vertex ${i}, got ${String(w)}`);
  }

  const phases = progressEvents.map((e) => e.phase);
  const repairingIndex = phases.indexOf("REPAIRING_TANGENTS");
  const readyIndex = phases.indexOf("CANDIDATE_READY");
  assert.ok(repairingIndex >= 0, `REPAIRING_TANGENTS must be reported at least once, got phases: ${JSON.stringify(phases)}`);
  assert.ok(readyIndex >= 0, `CANDIDATE_READY must be genuinely reached once a REGENERATED tangent repair is satisfied, got phases: ${JSON.stringify(phases)}`);
  assert.ok(repairingIndex < readyIndex, "REPAIRING_TANGENTS must be reported strictly BEFORE CANDIDATE_READY, never after");
});

// ---------------------------------------------------------------------------
// ORD1 / ORD2 / ORD6 (RSP-6F-D "Logical Output Identity Binding & Closure
// Completion" Sec 15, formal ORD1-6 closure matrix): the plan-level
// ORD-FIX1-4 tests (`tangent-regeneration-operation-definition.test.ts`)
// already prove `resolveAssetTranslationPlan` is semantically honest about
// ordering and single-repair-insertion -- but that function has ZERO real
// production callers (the real worker uses its own separate imperative
// sequencing), so those tests alone do not prove REAL EXECUTION order
// (Sec 16: "plan is semantically honest" and "worker performs the required
// final operation exactly once" are related but not identical claims,
// neither proves the other). This test proves the real, governing
// execution order directly through the real worker/job/runner path, via
// genuine progress-phase evidence (never merely comparing numeric stage
// IDs, per Sec 15's own explicit caution) -- ORD1 (Simplify before
// Quantize), ORD2 (Quantize before RegenerateTangents), and ORD6 (both
// topology AND positions genuinely changed, yet still exactly one final
// tangentRepairOutcome, never a separate one per mutating stage) all in a
// single real dispatch where every stage genuinely, observably runs and
// genuinely mutates the candidate (never NO_REDUCTION, never an
// unrequested/skipped stage masking the ordering proof).
//
// ORD3 (RegenerateTangents precedes CandidateValidation) is proven
// elsewhere in this same file, not restated here: every
// IDENTITY_MISMATCH/INPUT_UNAVAILABLE/CAPABILITY_UNAVAILABLE test in this
// file already demonstrates that a candidate is never adopted
// (CANDIDATE_OUTCOME/CANDIDATE_READY) until tangent evaluation has both
// completed AND been verified correct -- "CandidateValidation" is exactly
// those job-level gates (`findGeneratedTangentRepairIdentityMismatch`,
// `findToolchainManifestIdentityMismatch`, `findLogicalOutputIdentityBindingMismatch`,
// `findUnverifiedTangentRegenerationCapability`), all of which run only
// AFTER a tangentRepairOutcome exists and all of which can still reject
// the whole job. ORD4 (exactly one RegenerateTangents) is proven by
// ORD-FIX1 at the plan level and, at the worker level, by construction:
// `tangentRepairOutcome` is a single scalar field on the outcome type,
// never an array or a repeatable event, so "more than one" is not even
// structurally representable. ORD5 (no tangent-dependent material -> zero
// actual tangent regeneration) is the existing NOT_REQUIRED coverage
// above ("no bound material at all -- materialUsesTangentSpaceDetail is
// honestly false -- so NOT_REQUIRED").
// ---------------------------------------------------------------------------

void test("ORD1/ORD2/ORD6 (production path): a single real worker/job dispatch that genuinely reduces topology (SimplifyMesh), genuinely quantizes positions (Geometry Precision), and genuinely regenerates tangents over a normal-mapped primitive with no existing TANGENT -- reports the real phase order PARSING -> PREPARING -> SIMPLIFYING -> QUANTIZING_GEOMETRY -> REPAIRING_TANGENTS -> CANDIDATE_READY (ORD1: Simplify before Quantize; ORD2: Quantize before RegenerateTangents), and produces exactly ONE tangentRepairOutcome reflecting the FINAL post-quantization vertex domain even though both topology and positions genuinely changed (ORD6)", async () => {
  const runner = new ProcessingJobRunner(createGeometryCandidateOnlyTrustedWorkerEntrypoints());
  const progressEvents: ProcessingJobProgressEvent[] = [];
  const basePayload = buildNormalMappedGridPayload({
    tangentRegeneration: { resourceBudget: GENEROUS_TANGENT_RESOURCE_BUDGET, applyToDocument: true },
    // The 3x3 grid (8 prepared triangles) genuinely reduces at this
    // target/error -- confirmed by this file's own existing WK1 test
    // (same grid, same default simplification) always reaching GENERATED,
    // never NO_REDUCTION, for the un-quantized case.
    simplification: { targetTriangleCount: 4, targetError: 0.5 },
  });
  const payload: GeometryCandidateWorkerPayload = {
    ...basePayload,
    geometryPrecision: VALID_GEOMETRY_PRECISION_QUANTIZE_REQUEST,
    geometryPrecisionLogicalOutputIdentity: DEFAULT_GEOMETRY_PRECISION_LOGICAL_OUTPUT_IDENTITY,
  };

  const outcome = await startGeometryCandidateJob({
    runner,
    payload,
    timeoutMs: GENEROUS_TIMEOUT_MS,
    toolchainManifest: TEST_TOOLCHAIN_MANIFEST_WITH_TANGENT_REGENERATION,
    toolchainIdentity: TEST_TOOLCHAIN_IDENTITY_WITH_TANGENT_REGENERATION,
    onProgress: (event) => {
      progressEvents.push(event);
    },
  }).outcome;

  assert.equal(outcome.state, "CANDIDATE_OUTCOME", `fixture sanity: expected an ordinary completed dispatch, got ${outcome.state}`);
  if (outcome.state !== "CANDIDATE_OUTCOME") return;
  assert.equal(outcome.candidateOutcome.kind, "GENERATED", "ORD1/ORD2/ORD6 fixture sanity: topology must genuinely change (real reduction), never NO_REDUCTION -- this is the same grid/target this file's WK1 test already confirms reduces");
  assert.equal(outcome.geometryPrecisionOutcome?.kind, "GENERATED", "ORD1/ORD2/ORD6 fixture sanity: Stage 40 must genuinely run and genuinely produce a quantized candidate, never be skipped");

  // ORD1 + ORD2: the real, observed phase order. Never satisfied merely
  // by comparing numeric stage IDs -- this is the actual sequence of
  // progress events the real worker emitted for one real dispatch.
  const phases = progressEvents.map((e) => e.phase);
  assert.deepEqual(
    phases,
    ["PARSING", "PREPARING", "SIMPLIFYING", "QUANTIZING_GEOMETRY", "REPAIRING_TANGENTS", "CANDIDATE_READY"],
    `ORD1 (Simplify before Quantize) and ORD2 (Quantize before RegenerateTangents) require exactly this real phase order, got: ${JSON.stringify(phases)}`,
  );

  // ORD6: exactly one tangentRepairOutcome exists at all (a single field,
  // never a collection) -- and it is REGENERATED over the FINAL,
  // post-quantization vertex domain, not the pre-quantization Stage-30
  // domain, proving the single repair genuinely reflects both the
  // topology change AND the position change together, never a stale or
  // duplicated evaluation against an intermediate stage.
  assert.notEqual(outcome.tangentRepairOutcome, undefined, "ORD6: a tangentRepairOutcome must exist -- normal-mapped material, no existing TANGENT, generation genuinely required");
  assert.equal(outcome.tangentRepairOutcome?.kind, "REGENERATED", `ORD6: expected REGENERATED, got ${JSON.stringify(outcome.tangentRepairOutcome)}`);
  if (outcome.tangentRepairOutcome?.kind !== "REGENERATED") return;
  assert.equal(
    outcome.tangentRepairOutcome.candidate.logicalOutputIdentity,
    payload.geometryPrecisionLogicalOutputIdentity,
    "ORD6: the single surviving tangentRepairOutcome must carry the Stage-40 (post-quantization) geometryPrecisionLogicalOutputIdentity, never the Stage-30-only logicalOutputIdentity -- proving it was evaluated against the FINAL geometry, after both mutating stages, exactly once",
  );
});

// ---------------------------------------------------------------------------
// FG5 / WK7 (RSP-6F-D "Logical Output Identity Binding & Closure
// Completion" Sec 17/20): `tangent-corner-domain.test.ts` (packages/geometry)
// already proves `collapseCornerTangentsToVertexDomain` itself correctly
// detects a genuine per-corner disagreement using a hand-constructed
// synthetic corner-tangent buffer -- but that is pure generator/core
// coverage of the collapse step in isolation, never proof that a REAL
// geometry, run through the REAL, admitted meshoptimizer generator, over
// the real worker/job path, can actually produce such a disagreement and
// have it correctly surface as VERTEX_DOMAIN_SPLIT_REQUIRED with no
// partial bind. This closes that gap with a genuine UV-seam fixture: a
// "bowtie" mesh where two otherwise-disjoint triangles share exactly one
// real indexed vertex, each triangle carrying its own internally
// consistent but MUTUALLY INCOMPATIBLE UV gradient at that shared vertex
// -- directly reusing `tangent-regeneration.test.ts`'s own
// independently-verified TG4/TG4-mirrored technique (a flat quad, +Z
// normal, where reversing the U gradient direction reverses the computed
// tangent direction) applied to two real triangles meeting at one vertex
// instead of two independent fixtures.
// ---------------------------------------------------------------------------

/**
 * A "bowtie": triangle A = (v0, v1, v2) with an identity-like UV gradient
 * (matches TG4's own quad corners exactly: uv0=(0,0), uv1=(1,0),
 * uv2=(1,1) over positions v0=(0,0,0), v1=(1,0,0), v2=(1,1,0) --
 * TG4 independently confirms this yields tangent ~= (+1,0,0)); triangle B
 * = (v0, v4, v3) with positions MIRRORED in X (v3=(-1,0,0), v4=(-1,1,0))
 * but the SAME identity-like local UV pattern (uv3=(1,0), uv4=(1,1)) --
 * since triangle B's own dPosition/du now points along -X instead of +X,
 * the real generator must compute a tangent ~= (-1,0,0) for triangle B's
 * corners, directly opposite triangle A's. Both triangles share vertex
 * index 0 (the bowtie's apex) with a single POSITION/NORMAL/UV record --
 * so vertex 0 genuinely receives two disagreeing corner tangents from the
 * SAME real generator call, over ONE real mesh, never two separate
 * fixtures compared after the fact.
 */
function buildBowtieVertexDomainSplitPayload(tangentRegeneration: GeometryCandidateWorkerPayload["tangentRegeneration"]): GeometryCandidateWorkerPayload {
  const positions = new Float32Array([
    0, 0, 0, // v0: shared apex
    1, 0, 0, // v1
    1, 1, 0, // v2
    -1, 0, 0, // v3
    -1, 1, 0, // v4
  ]);
  const normals = new Float32Array([0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1]);
  const uv = new Float32Array([
    0, 0, // v0
    1, 0, // v1
    1, 1, // v2
    1, 0, // v3 (same local pattern as v1, but on the mirrored-position triangle)
    1, 1, // v4 (same local pattern as v2, but on the mirrored-position triangle)
  ]);
  // Triangle A: (0,1,2), CCW under +Z. Triangle B: (0,4,3) -- deliberately
  // (v0, v4, v3), not (v0, v3, v4), so it is also CCW under +Z (cross(v4-v0, v3-v0) = +Z).
  const indices = new Uint32Array([0, 1, 2, 0, 4, 3]);
  const vertexCount = 5;

  const positionsBytes = encodeFloat32(Array.from(positions));
  const normalsBytes = encodeFloat32(Array.from(normals));
  const uvBytes = encodeFloat32(Array.from(uv));
  const indicesBytes = encodeUint32(Array.from(indices));
  const imageBytes = new Uint8Array([0, 1, 2, 3]);

  const parts = [positionsBytes, normalsBytes, uvBytes, indicesBytes, imageBytes];
  const totalLength = parts.reduce((sum, part) => sum + part.byteLength, 0);
  const combined = new Uint8Array(totalLength);
  const bufferViews: { readonly buffer: 0; readonly byteOffset: number; readonly byteLength: number }[] = [];
  let offset = 0;
  for (const part of parts) {
    combined.set(part, offset);
    bufferViews.push({ buffer: 0, byteOffset: offset, byteLength: part.byteLength });
    offset += part.byteLength;
  }
  const bufferUri = `data:application/octet-stream;base64,${Buffer.from(combined).toString("base64")}`;

  const gltfJson = {
    asset: { version: "2.0" },
    scene: 0,
    scenes: [{ nodes: [0] }],
    nodes: [{ mesh: 0, name: "BowtieVertexDomainSplit" }],
    meshes: [{ name: "BowtieVertexDomainSplit", primitives: [{ attributes: { POSITION: 0, NORMAL: 1, TEXCOORD_0: 2 }, indices: 3, material: 0, mode: 4 }] }],
    accessors: [
      { bufferView: 0, componentType: 5126, count: vertexCount, type: "VEC3" },
      { bufferView: 1, componentType: 5126, count: vertexCount, type: "VEC3" },
      { bufferView: 2, componentType: 5126, count: vertexCount, type: "VEC2" },
      { bufferView: 3, componentType: 5125, count: indices.length, type: "SCALAR" },
    ],
    bufferViews,
    buffers: [{ uri: bufferUri, byteLength: combined.byteLength }],
    materials: [{ name: "NormalMappedMaterial", normalTexture: { index: 0 } }],
    textures: [{ source: 0 }],
    images: [{ mimeType: "image/png", bufferView: 4 }],
  };

  const sourceGraphHash = "sha256:rsp6f-d-fg5-wk7-bowtie-vertex-domain-split";
  const identity = {
    sourceGraphHash,
    primitiveLocatorValue: createPrimitiveStructuralLocator(sourceGraphHash, 0, 0).value,
    meshLocatorValue: createMeshStructuralLocator(sourceGraphHash, 0).value,
  };
  return {
    format: "gltf",
    gltfJson,
    resourceMap: { [bufferUri]: combined },
    primitiveLocator: { meshIndex: 0, primitiveIndex: 0 },
    identity,
    logicalOutputIdentity: DEFAULT_LOGICAL_OUTPUT_IDENTITY,
    maxTriangleCountForDeepAnalysis: 1_000_000,
    applyAutoSafeRepairs: true,
    translationEligibility: eligible(identity),
    // An error budget this exact 2-triangle bowtie legitimately cannot
    // reach with any reduction (mirrors the established TC-FIX2/UL3
    // near-zero-error idiom used throughout this file) -- both triangles
    // and the original indices must survive completely unchanged for the
    // hand-placed UV seam to still exist in the final candidate.
    simplification: { targetTriangleCount: 1, targetError: 0 },
    domainResourceBudget: GENEROUS_CANDIDATE_BUDGET,
    ...(tangentRegeneration === undefined ? {} : { tangentRegeneration }),
  };
}

void test("FG5 / WK7: a real bowtie UV-seam mesh -- two triangles sharing exactly one indexed vertex, each with an internally-consistent but mutually incompatible UV gradient at that shared vertex -- makes the REAL, admitted meshoptimizer generator produce genuinely disagreeing corner tangents, correctly surfacing as VERTEX_DOMAIN_SPLIT_REQUIRED through the real worker/job path: indices/POSITION/NORMAL/UV all genuinely unchanged, no new TANGENT bound (not structurally possible for this outcome kind), and CANDIDATE_READY is never reached", async () => {
  const runner = new ProcessingJobRunner(createGeometryCandidateOnlyTrustedWorkerEntrypoints());
  const payload = buildBowtieVertexDomainSplitPayload({ resourceBudget: GENEROUS_TANGENT_RESOURCE_BUDGET, applyToDocument: true });
  const progressEvents: ProcessingJobProgressEvent[] = [];
  const outcome = await startGeometryCandidateJob({
    runner,
    payload,
    timeoutMs: GENEROUS_TIMEOUT_MS,
    toolchainManifest: TEST_TOOLCHAIN_MANIFEST_WITH_TANGENT_REGENERATION,
    toolchainIdentity: TEST_TOOLCHAIN_IDENTITY_WITH_TANGENT_REGENERATION,
    onProgress: (event) => {
      progressEvents.push(event);
    },
  }).outcome;

  assert.equal(outcome.state, "CANDIDATE_OUTCOME", `expected an ordinary completed dispatch, got ${outcome.state}`);
  if (outcome.state !== "CANDIDATE_OUTCOME") return;

  // indices / POSITION / NORMAL / UV genuinely unchanged: this exact
  // error budget cannot reduce the bowtie at all (fixture sanity, mirrors
  // this file's own TC-FIX2/UL3 near-zero-error idiom), so Stage 30 is a
  // real, honest NO_REDUCTION over the ORIGINAL, unmodified topology --
  // never a fabricated or silently-reduced substitute.
  assert.equal(outcome.candidateOutcome.kind, "NO_REDUCTION", `fixture sanity: this exact bowtie/target/error combination must legitimately produce NO_REDUCTION, got ${JSON.stringify(outcome.candidateOutcome)}`);
  if (outcome.candidateOutcome.kind === "NO_REDUCTION") {
    assert.equal(outcome.candidateOutcome.metrics.simplificationRemovedTriangleCount, 0, "no triangle was removed -- topology genuinely unchanged");
    assert.equal(outcome.candidateOutcome.metrics.candidateIndexCount, outcome.candidateOutcome.metrics.inputIndexCount, "index count genuinely unchanged");
    assert.equal(outcome.candidateOutcome.metrics.candidateStoredVertexCount, 5, "fixture sanity: all 5 bowtie vertices are still present, unchanged");
  }
  // No Geometry Precision was requested, so POSITION/NORMAL/UV were never
  // touched by any later stage either.
  assert.equal(outcome.geometryPrecisionOutcome, undefined, "Geometry Precision was never requested for this fixture");

  // The core FG5/WK7 proof.
  assert.notEqual(outcome.tangentRepairOutcome, undefined, "tangent evaluation must genuinely be attempted (normal-mapped material, no existing TANGENT)");
  assert.equal(
    outcome.tangentRepairOutcome?.kind,
    "VERTEX_DOMAIN_SPLIT_REQUIRED",
    `expected the real generator to genuinely disagree at the shared bowtie-apex vertex, got ${JSON.stringify(outcome.tangentRepairOutcome)}`,
  );
  if (outcome.tangentRepairOutcome?.kind === "VERTEX_DOMAIN_SPLIT_REQUIRED") {
    assert.equal(outcome.tangentRepairOutcome.metrics.disagreeingVertexCount, 1, "exactly the one bowtie-apex vertex (index 0) must be flagged");
    assert.equal(outcome.tangentRepairOutcome.metrics.firstDisagreeingVertexIndex, 0, "the apex is vertex index 0 in this fixture");
    // No new TANGENT bound: this outcome kind's own type shape carries
    // only `reason`/`metrics`, never a `candidate` -- structurally
    // impossible for any tangent data to have been produced or applied,
    // let alone partially bound to the (untouched) source document.
    assert.ok(!("candidate" in outcome.tangentRepairOutcome), "VERTEX_DOMAIN_SPLIT_REQUIRED must never carry a candidate/tangent payload of any kind");
  }

  // No CANDIDATE_READY (FG5), but evaluation was genuinely attempted, not
  // silently skipped.
  const phases = progressEvents.map((e) => e.phase);
  assert.ok(phases.includes("REPAIRING_TANGENTS"), `REPAIRING_TANGENTS must still be reported -- evaluation was genuinely attempted, got phases: ${JSON.stringify(phases)}`);
  assert.ok(
    !phases.includes("CANDIDATE_READY"),
    `FG5: VERTEX_DOMAIN_SPLIT_REQUIRED must never reach CANDIDATE_READY -- vertex splitting is out of RSP-6F-D's scope, this must be an explicit bounded failure, got phases: ${JSON.stringify(phases)}`,
  );
});

// ---------------------------------------------------------------------------
// FG6 (RSP-6F-D "Logical Output Identity Binding & Closure Completion"
// Sec 17/21, formal FG1-6 closure matrix): INVALID_IMPLEMENTATION_OUTPUT
// itself (wrong tangent scalar count, NaN, Infinity, w=0, w=0.5, non-unit
// xyz) is already thoroughly proven at the real "injectable/narrow
// adapter boundary" this repository deliberately built for exactly this
// purpose (`packages/geometry/src/tangent-corner-domain.ts`'s own doc
// comment: "wrap the implementation behind an injectable/narrow adapter
// boundary so malformed implementation output can be tested without
// corrupting the real dependency" -- via function decomposition, not
// literal dependency injection; `collapseCornerTangentsToVertexDomain`
// never imports the real third-party generator at all). See
// `tangent-corner-domain.test.ts`'s own IDX4 and "malformed output: ..."
// tests for every one of Sec 21's named minimum cases.
//
// What remains to prove for FG6 specifically is that this repository's
// worker-level CANDIDATE_READY gate genuinely, uniformly excludes
// INVALID_IMPLEMENTATION_OUTPUT exactly like every other tangent failure
// kind already proven above (INPUT_UNAVAILABLE via WK3,
// CAPABILITY_UNAVAILABLE via TC-FIX3, VERTEX_DOMAIN_SPLIT_REQUIRED via
// FG5/WK7 above) -- but the REAL, admitted meshoptimizer generator this
// repository is bound to never itself produces malformed output (that is
// the entire reason the injectable boundary above exists as a SEPARATE,
// decomposed function rather than testing malformed output through a
// real end-to-end generation call), so there is no legitimate real
// geometry fixture that reaches INVALID_IMPLEMENTATION_OUTPUT through a
// real worker/job dispatch without literally corrupting the real
// dependency -- exactly the outcome the injectable-boundary design was
// built to avoid. This is therefore proven by direct, real inspection of
// the worker's own source: the SAME single `requiredTangentRepairSatisfied`
// gate already exhaustively enumerated and exercised above for every
// OTHER failure kind is confirmed, by reading the file that exists at
// test time (never a cached assumption), to explicitly exclude
// INVALID_IMPLEMENTATION_OUTPUT too -- never a separate, unaudited code
// path that could diverge from the other failure kinds' proven behavior.
// ---------------------------------------------------------------------------

void test("FG6: the real worker's own source proves requiredTangentRepairSatisfied -- the single gate already proven (WK3/TC-FIX3/FG5-WK7 above) to exclude INPUT_UNAVAILABLE/CAPABILITY_UNAVAILABLE/VERTEX_DOMAIN_SPLIT_REQUIRED from CANDIDATE_READY -- excludes INVALID_IMPLEMENTATION_OUTPUT through that SAME shared gate, never a separate, unaudited code path", () => {
  const workerPath = fileURLToPath(new URL("./geometry-candidate-worker.ts", import.meta.url));
  const source = readFileSync(workerPath, "utf8");

  const gateDeclarationIndex = source.indexOf("const requiredTangentRepairSatisfied =");
  assert.ok(gateDeclarationIndex >= 0, "expected to find the requiredTangentRepairSatisfied gate declaration in the worker's source");

  // The gate body: the exact boolean expression, from its `=` to the
  // statement's closing `;`.
  const gateBodyEnd = source.indexOf(";", gateDeclarationIndex);
  assert.ok(gateBodyEnd > gateDeclarationIndex, "expected the gate declaration statement to terminate with a semicolon");
  const gateBody = source.slice(gateDeclarationIndex, gateBodyEnd);

  // The gate must be a closed allowlist of exactly the three genuine
  // success/non-blocking kinds (plus the vacuous `undefined` case,
  // already covered by CORR1-WORKER1/STAGE40/PRESERVATION above) -- never
  // mentioning INVALID_IMPLEMENTATION_OUTPUT (or any other failure kind)
  // as something that also satisfies it.
  assert.match(gateBody, /tangentRepairOutcome\.kind === "NOT_REQUIRED"/);
  assert.match(gateBody, /tangentRepairOutcome\.kind === "PRESERVED"/);
  assert.match(gateBody, /tangentRepairOutcome\.kind === "REGENERATED"/);
  assert.ok(
    !gateBody.includes('tangentRepairOutcome.kind === "INVALID_IMPLEMENTATION_OUTPUT"'),
    "FG6: the CANDIDATE_READY gate must never separately admit INVALID_IMPLEMENTATION_OUTPUT",
  );

  // The gate's own doc comment (immediately preceding it) must still
  // explicitly, textually name INVALID_IMPLEMENTATION_OUTPUT as Blocked
  // -- proving this exclusion is a documented, deliberate design
  // decision this specific continuation's own closure work re-confirmed
  // by direct source read, never an unexamined accident of whichever
  // kinds happened to be listed.
  const docCommentWindowStart = Math.max(0, gateDeclarationIndex - 1500);
  const docCommentWindow = source.slice(docCommentWindowStart, gateDeclarationIndex);
  assert.match(
    docCommentWindow,
    /Blocked:[\s\S]*INVALID_IMPLEMENTATION_OUTPUT/,
    "expected the gate's own preceding doc comment to explicitly list INVALID_IMPLEMENTATION_OUTPUT as Blocked",
  );

  // Finally, confirm the gate is actually USED to guard the real
  // CANDIDATE_READY progress report -- not merely computed and ignored.
  const readyReportIndex = source.indexOf("CANDIDATE_WORKER_PROGRESS_PHASES.CANDIDATE_READY", gateBodyEnd);
  assert.ok(readyReportIndex >= 0, "expected a CANDIDATE_READY progress report after the gate declaration");
  const guardWindow = source.slice(gateBodyEnd, readyReportIndex);
  assert.match(guardWindow, /requiredTangentRepairSatisfied/, "expected the CANDIDATE_READY report to be textually guarded by requiredTangentRepairSatisfied");
});

void test("startGeometryCandidateJob (RSP-6F-D #226 WK2): applyToDocument: false still computes and returns the SAME real REGENERATED tangent repair -- the flag only controls whether the live primitive is mutated, never whether necessity/generation itself runs", async () => {
  const runner = new ProcessingJobRunner(createGeometryCandidateOnlyTrustedWorkerEntrypoints());
  const payload = buildNormalMappedGridPayload({ tangentRegeneration: { resourceBudget: GENEROUS_TANGENT_RESOURCE_BUDGET, applyToDocument: false } });
  const outcome = await startGeometryCandidateJob({ runner, payload, timeoutMs: GENEROUS_TIMEOUT_MS, toolchainManifest: TEST_TOOLCHAIN_MANIFEST_WITH_TANGENT_REGENERATION, toolchainIdentity: TEST_TOOLCHAIN_IDENTITY_WITH_TANGENT_REGENERATION }).outcome;

  assert.equal(outcome.state, "CANDIDATE_OUTCOME");
  if (outcome.state !== "CANDIDATE_OUTCOME") return;
  assert.equal(outcome.tangentRepairOutcome?.kind, "REGENERATED", `expected the same REGENERATED computation regardless of applyToDocument, got ${JSON.stringify(outcome.tangentRepairOutcome)}`);
});

void test("startGeometryCandidateJob (RSP-6F-D #226/#227 WK3, Section 12): a normal-mapped primitive with NO NORMAL accessor honestly reports INPUT_UNAVAILABLE -- and CANDIDATE_READY is NEVER reached, even though the underlying simplifier run itself succeeded", async () => {
  const runner = new ProcessingJobRunner(createGeometryCandidateOnlyTrustedWorkerEntrypoints());
  const payload = buildNormalMappedGridPayload({
    includeNormal: false,
    tangentRegeneration: { resourceBudget: GENEROUS_TANGENT_RESOURCE_BUDGET, applyToDocument: true },
  });
  const progressEvents: ProcessingJobProgressEvent[] = [];
  const outcome = await startGeometryCandidateJob({
    runner,
    payload,
    timeoutMs: GENEROUS_TIMEOUT_MS,
    onProgress: (event) => {
      progressEvents.push(event);
    },
  }).outcome;

  assert.equal(outcome.state, "CANDIDATE_OUTCOME");
  if (outcome.state !== "CANDIDATE_OUTCOME") return;
  assert.ok(
    outcome.candidateOutcome.kind === "GENERATED" || outcome.candidateOutcome.kind === "NO_REDUCTION",
    `fixture sanity: the simplifier itself must still have genuinely run, got ${outcome.candidateOutcome.kind}`,
  );
  assert.equal(
    outcome.tangentRepairOutcome?.kind,
    "INPUT_UNAVAILABLE",
    `expected INPUT_UNAVAILABLE (material needs tangent-space detail, no existing TANGENT, but NORMAL is absent), got ${JSON.stringify(outcome.tangentRepairOutcome)}`,
  );

  const phases = progressEvents.map((e) => e.phase);
  assert.ok(phases.includes("REPAIRING_TANGENTS"), `REPAIRING_TANGENTS must still be reported (evaluation was genuinely attempted), got phases: ${JSON.stringify(phases)}`);
  assert.ok(
    !phases.includes("CANDIDATE_READY"),
    `CANDIDATE_READY must NEVER be reported when the required tangent repair did not resolve to NOT_REQUIRED/PRESERVED/REGENERATED (RSP-6F-D Section 12's own candidate-ready gate), got phases: ${JSON.stringify(phases)}`,
  );
});

void test("startGeometryCandidateJob (RSP-6F-D #226 WK4, Section 12): a resource budget too small for the real final triangle/corner/vertex count honestly reports RESOURCE_LIMIT through the real worker/job path -- rejected before any corner-domain buffer would have been allocated -- and CANDIDATE_READY is never reached", async () => {
  const runner = new ProcessingJobRunner(createGeometryCandidateOnlyTrustedWorkerEntrypoints());
  const tooSmallBudget: TangentRegenerationResourceBudgetWire = { maxTriangleCount: 1, maxCornerCount: 3, maxVertexCount: 1 };
  const payload = buildNormalMappedGridPayload({ tangentRegeneration: { resourceBudget: tooSmallBudget, applyToDocument: true } });
  const progressEvents: ProcessingJobProgressEvent[] = [];
  const outcome = await startGeometryCandidateJob({
    runner,
    payload,
    timeoutMs: GENEROUS_TIMEOUT_MS,
    onProgress: (event) => {
      progressEvents.push(event);
    },
  }).outcome;

  assert.equal(outcome.state, "CANDIDATE_OUTCOME");
  if (outcome.state !== "CANDIDATE_OUTCOME") return;
  assert.equal(
    outcome.tangentRepairOutcome?.kind,
    "RESOURCE_LIMIT",
    `expected RESOURCE_LIMIT (the real final geometry's own vertex/triangle/corner count exceeds the deliberately tiny supplied budget), got ${JSON.stringify(outcome.tangentRepairOutcome)}`,
  );

  const phases = progressEvents.map((e) => e.phase);
  assert.ok(phases.includes("REPAIRING_TANGENTS"), `REPAIRING_TANGENTS must still be reported, got phases: ${JSON.stringify(phases)}`);
  assert.ok(!phases.includes("CANDIDATE_READY"), `CANDIDATE_READY must never be reported when the required tangent repair resolved to RESOURCE_LIMIT, got phases: ${JSON.stringify(phases)}`);
});

void test("startGeometryCandidateJob (RSP-6F-D #226 WK5, Source-14 safety gate): a non-finite NORMAL component on an otherwise genuinely valid normal-mapped primitive honestly reports INPUT_UNAVAILABLE through the real worker/job path's own deep-shape validation -- never a thrown exception, never a fabricated CANDIDATE_READY", async () => {
  const runner = new ProcessingJobRunner(createGeometryCandidateOnlyTrustedWorkerEntrypoints());
  const payload = buildNormalMappedGridPayload({
    tangentRegeneration: { resourceBudget: GENEROUS_TANGENT_RESOURCE_BUDGET, applyToDocument: true },
    corruptNormalComponentAtIndex: 4, // vertex 1's y component -- an interior value, not index 0 (guards against an off-by-one silently reading index 0 by coincidence).
  });
  const progressEvents: ProcessingJobProgressEvent[] = [];
  const outcome = await startGeometryCandidateJob({
    runner,
    payload,
    timeoutMs: GENEROUS_TIMEOUT_MS,
    onProgress: (event) => {
      progressEvents.push(event);
    },
  }).outcome;

  assert.equal(outcome.state, "CANDIDATE_OUTCOME", `the worker must never throw/crash on a non-finite NORMAL -- must complete normally and report the defect as an ordinary outcome, got state ${outcome.state}`);
  if (outcome.state !== "CANDIDATE_OUTCOME") return;
  assert.ok(
    outcome.candidateOutcome.kind === "GENERATED" || outcome.candidateOutcome.kind === "NO_REDUCTION",
    `fixture sanity: the simplifier itself never reads NORMAL, so it must still have genuinely run, got ${outcome.candidateOutcome.kind}`,
  );
  assert.equal(
    outcome.tangentRepairOutcome?.kind,
    "INPUT_UNAVAILABLE",
    `expected INPUT_UNAVAILABLE (deep-shape validation must catch the non-finite normal component before any third-party call), got ${JSON.stringify(outcome.tangentRepairOutcome)}`,
  );
  assert.match(
    outcome.tangentRepairOutcome?.kind === "INPUT_UNAVAILABLE" ? outcome.tangentRepairOutcome.reason : "",
    /not a finite number/,
    "the reported reason must genuinely name the non-finite-value defect, not a generic/unrelated message",
  );

  const phases = progressEvents.map((e) => e.phase);
  assert.ok(!phases.includes("CANDIDATE_READY"), `CANDIDATE_READY must never be reported when the required tangent repair resolved to INPUT_UNAVAILABLE, got phases: ${JSON.stringify(phases)}`);
});

// ---------------------------------------------------------------------------
// SAF1 / SAF3 (RSP-6F-D "Logical Output Identity Binding & Closure
// Completion" Sec 19, Source-14 safety matrix): the same real worker/job
// proof WK5 already established for a non-finite NORMAL component,
// applied to POSITION and UV -- deep-shape validation must catch these
// BEFORE any third-party call, over the real worker/job path, never a
// thrown exception, never a fabricated CANDIDATE_READY, never a partial
// tangent bind.
// ---------------------------------------------------------------------------

void test("SAF1 (Source-14 safety gate): a non-finite POSITION component on an otherwise genuinely valid normal-mapped primitive is caught by the real worker/job path's own upstream RSP-6B/RSP-6C geometry-preparation readiness gate BEFORE the simplifier (and therefore before any tangent-specific evaluation) ever runs -- never a thrown exception, never a fabricated CANDIDATE_READY, tangent evaluation correctly never attempted", async () => {
  const runner = new ProcessingJobRunner(createGeometryCandidateOnlyTrustedWorkerEntrypoints());
  const payload = buildNormalMappedGridPayload({
    tangentRegeneration: { resourceBudget: GENEROUS_TANGENT_RESOURCE_BUDGET, applyToDocument: true },
    corruptPositionComponentAtIndex: 4,
    // A near-zero error budget the real (now slightly corrupted, but
    // still shape-valid) grid legitimately cannot reduce -- NO_REDUCTION
    // keeps this a clean, single-variable proof (position corruption
    // alone), never confounded by a real Stage-30 topology change.
    simplification: { targetTriangleCount: 1, targetError: 1e-7 },
  });
  const progressEvents: ProcessingJobProgressEvent[] = [];
  const outcome = await startGeometryCandidateJob({
    runner,
    payload,
    timeoutMs: GENEROUS_TIMEOUT_MS,
    onProgress: (event) => {
      progressEvents.push(event);
    },
  }).outcome;

  assert.equal(outcome.state, "CANDIDATE_OUTCOME", `the worker must never throw/crash on a non-finite POSITION -- must complete normally and report the defect as an ordinary outcome, got state ${outcome.state}`);
  if (outcome.state !== "CANDIDATE_OUTCOME") return;

  // Unlike NORMAL (WK5) and UV (SAF3), which the simplifier never reads,
  // POSITION is load-bearing for every downstream stage including
  // simplification itself. The real worker/job path catches this at the
  // earliest possible point -- RSP-6B/RSP-6C's own readiness gate --
  // never even reaching Stage 30 (simplification) or tangent evaluation.
  // This is a strictly stronger safety proof than a tangent-specific
  // INPUT_UNAVAILABLE would be: the defect is contained before the
  // real third-party simplifier call, not merely before the tangent call.
  assert.equal(
    outcome.candidateOutcome.kind,
    "NOT_READY_FOR_SIMPLIFICATION",
    `expected the non-finite POSITION to be caught by the upstream RSP-6B/RSP-6C geometry-preparation readiness gate before simplification, got ${JSON.stringify(outcome.candidateOutcome)}`,
  );
  assert.match(
    outcome.candidateOutcome.kind === "NOT_READY_FOR_SIMPLIFICATION" ? outcome.candidateOutcome.reason : "",
    /readyForDownstreamSimplification/,
    "the reported reason must genuinely name the readiness-gate defect",
  );

  // Because candidateOutcome never reached GENERATED/NO_REDUCTION,
  // simplifierActuallyRan is false and tangent evaluation is correctly
  // SKIPPED entirely -- not merely resolved to a failure kind.
  assert.equal(
    outcome.tangentRepairOutcome,
    undefined,
    `SAF1: tangent evaluation must never be attempted once the non-finite POSITION already failed the upstream readiness gate, got ${JSON.stringify(outcome.tangentRepairOutcome)}`,
  );
  assert.equal(outcome.geometryPrecisionOutcome, undefined, "SAF1: Geometry Precision evaluation must likewise never be attempted");
  assert.ok(!("candidate" in outcome), "SAF1: no partial candidate of any kind is ever produced for a non-finite POSITION");

  const phases = progressEvents.map((e) => e.phase);
  assert.ok(!phases.includes("CANDIDATE_READY"), `SAF1: CANDIDATE_READY must never be reported, got phases: ${JSON.stringify(phases)}`);
  assert.ok(!phases.includes("REPAIRING_TANGENTS"), "SAF1: the pipeline must never even reach the tangent-repair phase for a non-finite POSITION");
});

void test("SAF5 (Source-14 safety gate): an out-of-range index value in an otherwise structurally-valid indices accessor (real glTF a loader would accept -- only the VALUE is corrupt, not the accessor shape) is caught by the real worker/job path's own upstream RSP-6B/RSP-6C geometry-preparation readiness gate BEFORE the simplifier (and therefore before any tangent-specific evaluation) ever runs -- never a thrown exception, never a fabricated CANDIDATE_READY, tangent evaluation correctly never attempted", async () => {
  const runner = new ProcessingJobRunner(createGeometryCandidateOnlyTrustedWorkerEntrypoints());
  const payload = buildNormalMappedGridPayload({
    tangentRegeneration: { resourceBudget: GENEROUS_TANGENT_RESOURCE_BUDGET, applyToDocument: true },
    corruptIndexValueAtPosition: 4,
    simplification: { targetTriangleCount: 1, targetError: 1e-7 },
  });
  const progressEvents: ProcessingJobProgressEvent[] = [];
  const outcome = await startGeometryCandidateJob({
    runner,
    payload,
    timeoutMs: GENEROUS_TIMEOUT_MS,
    onProgress: (event) => {
      progressEvents.push(event);
    },
  }).outcome;

  assert.equal(outcome.state, "CANDIDATE_OUTCOME", `the worker must never throw/crash on an out-of-range index -- must complete normally and report the defect as an ordinary outcome, got state ${outcome.state}`);
  if (outcome.state !== "CANDIDATE_OUTCOME") return;

  // Mirrors SAF1: a structural mesh-validity defect is caught at the
  // earliest possible point (RSP-6B/RSP-6C's own readiness gate), never
  // even reaching Stage 30 (simplification) or tangent evaluation.
  assert.equal(
    outcome.candidateOutcome.kind,
    "NOT_READY_FOR_SIMPLIFICATION",
    `expected the out-of-range index to be caught by the upstream RSP-6B/RSP-6C geometry-preparation readiness gate before simplification, got ${JSON.stringify(outcome.candidateOutcome)}`,
  );
  assert.match(
    outcome.candidateOutcome.kind === "NOT_READY_FOR_SIMPLIFICATION" ? outcome.candidateOutcome.reason : "",
    /readyForDownstreamSimplification/,
    "the reported reason must genuinely name the readiness-gate defect",
  );
  assert.equal(
    outcome.tangentRepairOutcome,
    undefined,
    `SAF5: tangent evaluation must never be attempted once the out-of-range index already failed the upstream readiness gate, got ${JSON.stringify(outcome.tangentRepairOutcome)}`,
  );
  assert.equal(outcome.geometryPrecisionOutcome, undefined, "SAF5: Geometry Precision evaluation must likewise never be attempted");
  assert.ok(!("candidate" in outcome), "SAF5: no partial candidate of any kind is ever produced for an out-of-range index");

  const phases = progressEvents.map((e) => e.phase);
  assert.ok(!phases.includes("CANDIDATE_READY"), `SAF5: CANDIDATE_READY must never be reported, got phases: ${JSON.stringify(phases)}`);
  assert.ok(!phases.includes("REPAIRING_TANGENTS"), "SAF5: the pipeline must never even reach the tangent-repair phase for an out-of-range index");
});

void test("SAF3 (Source-14 safety gate): a non-finite UV (TEXCOORD_0) component on an otherwise genuinely valid normal-mapped primitive honestly reports INPUT_UNAVAILABLE through the real worker/job path's own deep-shape validation -- never a thrown exception, never a fabricated CANDIDATE_READY, no source mutation", async () => {
  const runner = new ProcessingJobRunner(createGeometryCandidateOnlyTrustedWorkerEntrypoints());
  const payload = buildNormalMappedGridPayload({
    tangentRegeneration: { resourceBudget: GENEROUS_TANGENT_RESOURCE_BUDGET, applyToDocument: true },
    corruptUvComponentAtIndex: 4,
    simplification: { targetTriangleCount: 1, targetError: 1e-7 },
  });
  const progressEvents: ProcessingJobProgressEvent[] = [];
  const outcome = await startGeometryCandidateJob({
    runner,
    payload,
    timeoutMs: GENEROUS_TIMEOUT_MS,
    onProgress: (event) => {
      progressEvents.push(event);
    },
  }).outcome;

  assert.equal(outcome.state, "CANDIDATE_OUTCOME", `the worker must never throw/crash on a non-finite UV -- must complete normally and report the defect as an ordinary outcome, got state ${outcome.state}`);
  if (outcome.state !== "CANDIDATE_OUTCOME") return;
  assert.equal(
    outcome.tangentRepairOutcome?.kind,
    "INPUT_UNAVAILABLE",
    `expected INPUT_UNAVAILABLE (deep-shape validation must catch the non-finite UV component before any third-party call), got ${JSON.stringify(outcome.tangentRepairOutcome)}`,
  );
  assert.match(
    outcome.tangentRepairOutcome?.kind === "INPUT_UNAVAILABLE" ? outcome.tangentRepairOutcome.reason : "",
    /not a finite number/,
    "the reported reason must genuinely name the non-finite-value defect",
  );
  assert.ok(!("candidate" in (outcome.tangentRepairOutcome ?? {})), "SAF3: no partial tangent bind -- INPUT_UNAVAILABLE never carries a candidate");

  const phases = progressEvents.map((e) => e.phase);
  assert.ok(!phases.includes("CANDIDATE_READY"), `SAF3: CANDIDATE_READY must never be reported, got phases: ${JSON.stringify(phases)}`);
});

// ---------------------------------------------------------------------------
// TC-FIX: RSP-6F-D three-blocker correction, Blocker 2 -- tangent
// correctness EVALUATION must never be skippable merely because the
// caller omitted the optional `tangentRegeneration` payload field. Every
// test below deliberately OMITS `tangentRegeneration` from the payload
// (mirrors `buildNormalMappedGridPayload`'s own default -- the field is
// simply never included in the returned payload object unless supplied)
// and proves evaluation still genuinely happens, through the real
// worker/job path, exactly as the governing continuation prompt's own
// truth table requires.
// ---------------------------------------------------------------------------

void test("TC-FIX1 / FG2: normalTexture absent -- no material at all -- tangentRegeneration omitted from the payload, and the worker still evaluates and honestly reports NOT_REQUIRED (never silently skipped, never undefined) -- and CANDIDATE_READY IS genuinely reached (FG2: NOT_REQUIRED may reach CANDIDATE_READY)", async () => {
  const runner = new ProcessingJobRunner(createGeometryCandidateOnlyTrustedWorkerEntrypoints());
  // The plain sphere fixture (used throughout this file for non-tangent
  // scenarios) carries no material and no normalTexture at all.
  const payload = buildGeometryCandidatePayload({});
  assert.equal(payload.tangentRegeneration, undefined, "fixture sanity: this payload must genuinely omit tangentRegeneration");

  const progressEvents: ProcessingJobProgressEvent[] = [];
  const outcome = await startGeometryCandidateJob({
    runner,
    payload,
    timeoutMs: GENEROUS_TIMEOUT_MS,
    onProgress: (event) => {
      progressEvents.push(event);
    },
  }).outcome;
  assert.equal(outcome.state, "CANDIDATE_OUTCOME");
  if (outcome.state !== "CANDIDATE_OUTCOME") return;
  assert.ok(
    outcome.candidateOutcome.kind === "GENERATED" || outcome.candidateOutcome.kind === "NO_REDUCTION",
    `fixture sanity: a usable final candidate must exist for tangent evaluation to be reachable at all, got ${outcome.candidateOutcome.kind}`,
  );
  assert.notEqual(
    outcome.tangentRepairOutcome,
    undefined,
    "RSP-6F-D Blocker 2: tangent correctness must be evaluated whenever a usable final candidate exists, even with tangentRegeneration omitted from the payload -- never left undefined merely because the field was absent",
  );
  assert.equal(outcome.tangentRepairOutcome?.kind, "NOT_REQUIRED", "no bound material at all -- materialUsesTangentSpaceDetail is honestly false -- so NOT_REQUIRED, never anything else");

  // FG2 (formal FG1-6 closure matrix): NOT_REQUIRED must genuinely be
  // able to reach CANDIDATE_READY -- a non-required tangent evaluation is
  // not itself a blocking failure.
  const phases = progressEvents.map((e) => e.phase);
  assert.ok(phases.includes("CANDIDATE_READY"), `FG2: NOT_REQUIRED must still allow CANDIDATE_READY to be genuinely reached, got phases: ${JSON.stringify(phases)}`);
});

void test("TC-FIX2: normal-mapped material + a real, already-present, still-valid TANGENT accessor + genuinely unchanged topology/positions -- tangentRegeneration omitted from the payload, and the worker still honestly reports PRESERVED (never regenerates, never skips evaluation)", async () => {
  const runner = new ProcessingJobRunner(createGeometryCandidateOnlyTrustedWorkerEntrypoints());
  const payload = buildNormalMappedGridPayload({
    includeExistingTangent: true,
    // Mirrors the RSP-6F-B §11 NO_REDUCTION fixture technique exactly
    // (target strictly below the prepared triangle count, paired with an
    // error budget the non-planar grid legitimately cannot reach) -- so
    // topologyChanged is honestly false. No geometryPrecision is
    // requested at all, so positionsChanged is honestly false too.
    simplification: { targetTriangleCount: 1, targetError: 1e-7 },
  });
  assert.equal(payload.tangentRegeneration, undefined, "fixture sanity: this payload must genuinely omit tangentRegeneration");

  const outcome = await startGeometryCandidateJob({ runner, payload, timeoutMs: GENEROUS_TIMEOUT_MS }).outcome;
  assert.equal(outcome.state, "CANDIDATE_OUTCOME");
  if (outcome.state !== "CANDIDATE_OUTCOME") return;
  // NOTE (FG2b precision, RSP-6F-D closure work): this fixture is
  // deliberately NO_REDUCTION with no Geometry Precision requested, so
  // `finalRequestedCandidateGenerated` (an EARLIER, tangent-unrelated
  // gate keyed purely on whether the topology/Geometry-Precision stage
  // itself reached a real GENERATED reduction) is honestly false here,
  // and CANDIDATE_READY is correctly never reached for THIS specific
  // fixture -- that is not a tangent-correctness failure. The dedicated
  // "FG2b (CANDIDATE_READY)" test below proves PRESERVED can reach
  // CANDIDATE_READY using a fixture where that earlier gate is also
  // satisfied, without disturbing this test's own, separate, already-
  // established purpose (proving PRESERVED itself is correctly and
  // honestly computed).
  assert.equal(outcome.candidateOutcome.kind, "NO_REDUCTION", "fixture sanity: this target must legitimately produce NO_REDUCTION -- topologyChanged must be honestly false for this to be a meaningful PRESERVED proof");
  assert.notEqual(
    outcome.tangentRepairOutcome,
    undefined,
    "RSP-6F-D Blocker 2: tangent correctness must be evaluated even with tangentRegeneration omitted from the payload",
  );
  assert.equal(
    outcome.tangentRepairOutcome?.kind,
    "PRESERVED",
    `material uses tangent-space detail, a real TANGENT accessor already exists, and neither topology nor positions changed -- expected PRESERVED, got ${JSON.stringify(outcome.tangentRepairOutcome)}`,
  );
});

/**
 * FG2b (CANDIDATE_READY): a flat, all-integer-coordinate quad (mirrors
 * `tangent-regeneration.test.ts`'s own TG4 quad exactly: positions
 * 0/1 only) with a real, already-present TANGENT accessor, NO_REDUCTION
 * topology (forced the same way as TC-FIX2), and a real Geometry
 * Precision QUANTIZE request at `step: 1.0` -- since every position
 * component here is already an exact integer, and 1.0 is exactly
 * representable in IEEE-754, quantizing at step 1.0 round-trips every
 * vertex to the SAME bit-exact value (`round(x / 1.0) * 1.0 === x` for
 * any float32-representable integer x), so Stage 40 genuinely runs and
 * reaches GENERATED (satisfying `finalRequestedCandidateGenerated` via
 * the Geometry-Precision branch), while `quantizationMetrics.changedVertexCount`
 * is genuinely 0 (satisfying `positionsChanged === false`). Combined
 * with the already-NO_REDUCTION topology (`topologyChanged === false`)
 * and the real existing TANGENT accessor, tangent necessity is
 * `PRESERVED` -- and, unlike TC-FIX2's own deliberately Geometry-
 * Precision-free fixture, `finalRequestedCandidateGenerated` is
 * genuinely true here, so this is a real, non-vacuous proof that FG2b's
 * "PRESERVED may reach CANDIDATE_READY" is not merely a job-acceptance
 * claim but a genuine CANDIDATE_READY progress-phase claim.
 */
function buildIntegerQuadPreservedCandidateReadyPayload(): GeometryCandidateWorkerPayload {
  const positions = new Float32Array([0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 1, 0]);
  const normals = new Float32Array([0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1]);
  const uv = new Float32Array([0, 0, 1, 0, 1, 1, 0, 1]);
  const indices = new Uint32Array([0, 1, 2, 0, 2, 3]);
  const vertexCount = 4;
  const tangents = new Float32Array([1, 0, 0, 1, 1, 0, 0, 1, 1, 0, 0, 1, 1, 0, 0, 1]);

  const positionsBytes = encodeFloat32(Array.from(positions));
  const normalsBytes = encodeFloat32(Array.from(normals));
  const uvBytes = encodeFloat32(Array.from(uv));
  const tangentBytes = encodeFloat32(Array.from(tangents));
  const indicesBytes = encodeUint32(Array.from(indices));
  const imageBytes = new Uint8Array([0, 1, 2, 3]);

  const parts = [positionsBytes, normalsBytes, uvBytes, tangentBytes, indicesBytes, imageBytes];
  const totalLength = parts.reduce((sum, part) => sum + part.byteLength, 0);
  const combined = new Uint8Array(totalLength);
  const bufferViews: { readonly buffer: 0; readonly byteOffset: number; readonly byteLength: number }[] = [];
  let offset = 0;
  for (const part of parts) {
    combined.set(part, offset);
    bufferViews.push({ buffer: 0, byteOffset: offset, byteLength: part.byteLength });
    offset += part.byteLength;
  }
  const bufferUri = `data:application/octet-stream;base64,${Buffer.from(combined).toString("base64")}`;

  const gltfJson = {
    asset: { version: "2.0" },
    scene: 0,
    scenes: [{ nodes: [0] }],
    nodes: [{ mesh: 0, name: "IntegerQuadPreservedCandidateReady" }],
    meshes: [{ name: "IntegerQuadPreservedCandidateReady", primitives: [{ attributes: { POSITION: 0, NORMAL: 1, TEXCOORD_0: 2, TANGENT: 3 }, indices: 4, material: 0, mode: 4 }] }],
    accessors: [
      { bufferView: 0, componentType: 5126, count: vertexCount, type: "VEC3" },
      { bufferView: 1, componentType: 5126, count: vertexCount, type: "VEC3" },
      { bufferView: 2, componentType: 5126, count: vertexCount, type: "VEC2" },
      { bufferView: 3, componentType: 5126, count: vertexCount, type: "VEC4" },
      { bufferView: 4, componentType: 5125, count: indices.length, type: "SCALAR" },
    ],
    bufferViews,
    buffers: [{ uri: bufferUri, byteLength: combined.byteLength }],
    materials: [{ name: "NormalMappedMaterial", normalTexture: { index: 0 } }],
    textures: [{ source: 0 }],
    images: [{ mimeType: "image/png", bufferView: 5 }],
  };

  const sourceGraphHash = "sha256:rsp6f-d-fg2b-candidate-ready-integer-quad";
  const identity = {
    sourceGraphHash,
    primitiveLocatorValue: createPrimitiveStructuralLocator(sourceGraphHash, 0, 0).value,
    meshLocatorValue: createMeshStructuralLocator(sourceGraphHash, 0).value,
  };
  return {
    format: "gltf",
    gltfJson,
    resourceMap: { [bufferUri]: combined },
    primitiveLocator: { meshIndex: 0, primitiveIndex: 0 },
    identity,
    logicalOutputIdentity: DEFAULT_LOGICAL_OUTPUT_IDENTITY,
    maxTriangleCountForDeepAnalysis: 1_000_000,
    applyAutoSafeRepairs: true,
    translationEligibility: eligible(identity),
    // This exact 2-triangle quad cannot be reduced under a zero error
    // budget -- the same established near-zero-error NO_REDUCTION idiom
    // used throughout this file.
    simplification: { targetTriangleCount: 1, targetError: 0 },
    domainResourceBudget: GENEROUS_CANDIDATE_BUDGET,
    geometryPrecision: {
      geometryPrecisionIntent: "PRECISION_MEDIUM",
      positionPolicy: { kind: "QUANTIZE", step: 1.0 },
      basisResourceBudget: GENEROUS_BASIS_RESOURCE_BUDGET,
      quantizationResourceBudget: GENEROUS_QUANTIZATION_RESOURCE_BUDGET,
      applyToDocument: false,
    },
    geometryPrecisionLogicalOutputIdentity: DEFAULT_GEOMETRY_PRECISION_LOGICAL_OUTPUT_IDENTITY,
  };
}

void test("FG2b (CANDIDATE_READY): PRESERVED genuinely reaches CANDIDATE_READY when combined with a real Geometry-Precision GENERATED outcome that itself changed zero vertices -- proving FG2b's claim as a real progress-phase fact, not merely a job-acceptance fact", async () => {
  const runner = new ProcessingJobRunner(createGeometryCandidateOnlyTrustedWorkerEntrypoints());
  const payload = buildIntegerQuadPreservedCandidateReadyPayload();
  assert.equal(payload.tangentRegeneration, undefined, "fixture sanity: tangentRegeneration is genuinely omitted -- PRESERVED must still be evaluated per Blocker 2");

  const progressEvents: ProcessingJobProgressEvent[] = [];
  const outcome = await startGeometryCandidateJob({
    runner,
    payload,
    timeoutMs: GENEROUS_TIMEOUT_MS,
    onProgress: (event) => {
      progressEvents.push(event);
    },
  }).outcome;

  assert.equal(outcome.state, "CANDIDATE_OUTCOME", `expected an ordinary completed dispatch, got ${outcome.state}`);
  if (outcome.state !== "CANDIDATE_OUTCOME") return;
  assert.equal(outcome.candidateOutcome.kind, "NO_REDUCTION", "fixture sanity: topology must genuinely be unchanged");
  assert.equal(outcome.geometryPrecisionOutcome?.kind, "GENERATED", "fixture sanity: Stage 40 must genuinely run and reach GENERATED");
  if (outcome.geometryPrecisionOutcome?.kind === "GENERATED") {
    assert.equal(
      outcome.geometryPrecisionOutcome.candidate.quantizationMetrics.changedVertexCount,
      0,
      "fixture sanity: every position is already an exact multiple of step=1.0, so quantization must genuinely change zero vertices",
    );
  }
  assert.equal(
    outcome.tangentRepairOutcome?.kind,
    "PRESERVED",
    `material uses tangent-space detail, a real TANGENT accessor already exists, and neither topology nor positions genuinely changed -- expected PRESERVED, got ${JSON.stringify(outcome.tangentRepairOutcome)}`,
  );

  const phases = progressEvents.map((e) => e.phase);
  assert.ok(phases.includes("CANDIDATE_READY"), `FG2b: PRESERVED, combined with a genuinely satisfied finalRequestedCandidateGenerated gate, must allow CANDIDATE_READY to be genuinely reached, got phases: ${JSON.stringify(phases)}`);
});

void test("TC-FIX3 (the governing counterexample): NO_REDUCTION topology + no Geometry Precision requested + normal-mapped material + NO existing TANGENT accessor -- tangentRegeneration omitted from the payload -- generation is genuinely REQUIRED but no execution config was supplied, so the worker fails closed to CAPABILITY_UNAVAILABLE, and CANDIDATE_READY is never reached (never silently skipped, never a false CANDIDATE_READY)", async () => {
  const runner = new ProcessingJobRunner(createGeometryCandidateOnlyTrustedWorkerEntrypoints());
  const payload = buildNormalMappedGridPayload({
    // No includeExistingTangent -- this fixture never adds a TANGENT
    // accessor at all, so existingTangentPresent is honestly false.
    simplification: { targetTriangleCount: 1, targetError: 1e-7 },
  });
  assert.equal(payload.tangentRegeneration, undefined, "fixture sanity: this payload must genuinely omit tangentRegeneration");

  const progressEvents: ProcessingJobProgressEvent[] = [];
  const outcome = await startGeometryCandidateJob({
    runner,
    payload,
    timeoutMs: GENEROUS_TIMEOUT_MS,
    onProgress: (event) => {
      progressEvents.push(event);
    },
  }).outcome;

  assert.equal(outcome.state, "CANDIDATE_OUTCOME");
  if (outcome.state !== "CANDIDATE_OUTCOME") return;
  assert.equal(
    outcome.candidateOutcome.kind,
    "NO_REDUCTION",
    "fixture sanity: this is deliberately the NO_REDUCTION case the governing continuation prompt names -- tangent generation is still required purely because the TANGENT accessor is missing, independent of topology change",
  );
  assert.notEqual(
    outcome.tangentRepairOutcome,
    undefined,
    "RSP-6F-D Blocker 2: must never be silently skipped merely because tangentRegeneration was omitted, even though real generation is genuinely required here",
  );
  assert.equal(
    outcome.tangentRepairOutcome?.kind,
    "CAPABILITY_UNAVAILABLE",
    `generation is required (normal-mapped material, no existing TANGENT) but no execution config was supplied -- expected an explicit fail-closed CAPABILITY_UNAVAILABLE, got ${JSON.stringify(outcome.tangentRepairOutcome)}`,
  );

  const phases = progressEvents.map((e) => e.phase);
  assert.ok(
    !phases.includes("CANDIDATE_READY"),
    `CANDIDATE_READY must never be reported when required tangent repair failed closed -- this is the exact defect Blocker 2 fixes (a candidate silently becoming "ready" because evaluation was skipped), got phases: ${JSON.stringify(phases)}`,
  );
});
