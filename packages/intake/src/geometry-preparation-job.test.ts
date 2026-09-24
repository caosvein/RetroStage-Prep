/**
 * RSP-6B CORR1 blocker 1 (2026-09-24): real worker-thread tests proving
 * `prepareGeometryForPrimitive` actually runs through the bounded
 * `@retrostage-prep/processing-jobs` worker/job boundary -- mirroring
 * `gltf-transform-job.test.ts`'s and `preview-subset-prune-job.test.ts`'s
 * own discipline of spawning genuine `node:worker_threads` Worker
 * instances (via `geometry-preparation-worker.ts`) rather than faking
 * background execution.
 *
 * Independent review correctly found the prior RSP-6B milestone proved
 * `prepareGeometryForPrimitive` only via a direct NodeIO + adapter test
 * running on the CALLER's own thread -- never through this package's
 * actual bounded worker/job dispatch. This file is that missing proof,
 * plus the two previously-unproven behaviors at this new seam: an
 * insufficient `timeoutMs` budget resolving `TIMED_OUT` (never a hang,
 * never an adopted result), and cancellation resolving `CANCELLED` the
 * same way -- both proven with the exact same technique
 * `gltf-transform-job.test.ts` already established as reliable for a
 * real NodeIO-based worker job (`timeoutMs: 1` / `handle.cancel()`
 * immediately after `startJob()`).
 */
import assert from "node:assert/strict";
import { test } from "node:test";

import { ProcessingJobRunner } from "@retrostage-prep/processing-jobs";
import { createMeshStructuralLocator, createPrimitiveStructuralLocator } from "@retrostage-prep/inspection";

import {
  createGeometryPreparationOnlyTrustedWorkerEntrypoints,
  GEOMETRY_PREPARATION_WORKER_ENTRYPOINT,
  startGeometryPreparationJob,
} from "./geometry-preparation-job.ts";
import { isGeometryPreparationWorkerResult, type GeometryPreparationWorkerPayload } from "./geometry-preparation-worker-protocol.ts";

const GENEROUS_TIMEOUT_MS = 20_000;

function encodeFloat32(values: readonly number[]): Uint8Array {
  const arr = new Float32Array(values);
  return new Uint8Array(arr.buffer, arr.byteOffset, arr.byteLength);
}

function encodeUint16(values: readonly number[]): Uint8Array {
  const arr = new Uint16Array(values);
  return new Uint8Array(arr.buffer, arr.byteOffset, arr.byteLength);
}

/** RSP-6B CORR2 (2026-09-24): an ELIGIBLE RSP-6A translation-eligibility wrapper bound to `identity` -- reused by every fixture below that expects `readyForDownstreamSimplification` to resolve `true`. */
function eligible(identity: GeometryPreparationWorkerPayload["identity"]): NonNullable<GeometryPreparationWorkerPayload["translationEligibility"]> {
  return { identity, eligibility: { status: "ELIGIBLE", reasons: [] } };
}

/**
 * A minimal indexed single-primitive `.gltf` fixture: four vertices, one
 * (non-degenerate, valid) triangle referencing only vertex indices 0/1/2
 * -- vertex index 3 is deliberately never referenced by any triangle, so
 * `UNREFERENCED_VERTEX_PRUNE` has something real to prune when
 * `applyAutoSafeRepairs` is `true`. No degenerate triangle, no skin/morph
 * data, glTF's own declared meter/+Y/right-handed convention (so
 * coordinate normalization resolves `ALREADY_NEUTRAL_NO_OP`/`AUTO_SAFE`,
 * exactly like `geometry-preparation-adapter.test.ts`'s own equivalent
 * fixtures).
 */
function buildGeometryPreparationPayload(options?: {
  readonly applyAutoSafeRepairs?: boolean;
  readonly primitiveLocator?: { readonly meshIndex: number; readonly primitiveIndex: number };
}): GeometryPreparationWorkerPayload {
  const positions = encodeFloat32([0, 0, 0, 1, 0, 0, 0, 1, 0, 5, 5, 5]);
  const indices = encodeUint16([0, 1, 2]);
  const combined = new Uint8Array(positions.byteLength + indices.byteLength);
  combined.set(positions, 0);
  combined.set(indices, positions.byteLength);
  const bufferUri = `data:application/octet-stream;base64,${Buffer.from(combined).toString("base64")}`;
  const gltfJson = {
    asset: { version: "2.0" },
    scene: 0,
    scenes: [{ nodes: [0] }],
    nodes: [{ mesh: 0, name: "TriNode" }],
    meshes: [{ name: "Tri", primitives: [{ attributes: { POSITION: 0 }, indices: 1, mode: 4 }] }],
    accessors: [
      { bufferView: 0, componentType: 5126, count: 4, type: "VEC3", min: [0, 0, 0], max: [5, 5, 5] },
      { bufferView: 1, componentType: 5123, count: 3, type: "SCALAR", min: [0], max: [2] },
    ],
    bufferViews: [
      { buffer: 0, byteOffset: 0, byteLength: positions.byteLength },
      { buffer: 0, byteOffset: positions.byteLength, byteLength: indices.byteLength },
    ],
    buffers: [{ uri: bufferUri, byteLength: combined.byteLength }],
  };
  // RSP-6B CORR3 (2026-09-24): the REAL InspectionStructuralLocator.value
  // format for meshIndex/primitiveIndex 0/0 (see
  // geometry-preparation-worker.ts's own identity-binding check) --
  // never a hand-written placeholder string like "meshes[0].primitives[0]",
  // which the worker's new check would now correctly reject as a
  // mismatch against the primitive it actually selects.
  const sourceGraphHash = "sha256:test-source";
  const identity = {
    sourceGraphHash,
    primitiveLocatorValue: createPrimitiveStructuralLocator(sourceGraphHash, 0, 0).value,
    meshLocatorValue: createMeshStructuralLocator(sourceGraphHash, 0).value,
  };
  return {
    format: "gltf",
    gltfJson,
    resourceMap: { [bufferUri]: combined },
    primitiveLocator: options?.primitiveLocator ?? { meshIndex: 0, primitiveIndex: 0 },
    identity,
    maxTriangleCountForDeepAnalysis: 1_000_000,
    applyAutoSafeRepairs: options?.applyAutoSafeRepairs ?? true,
    // RSP-6B CORR2 (2026-09-24): readiness now also requires a supplied,
    // identity-matched, ELIGIBLE RSP-6A translation eligibility -- every
    // existing fixture consumer of this builder expected
    // `readyForDownstreamSimplification === true`, so the default here
    // supplies one bound to this same fixture identity.
    translationEligibility: eligible(identity),
  };
}

/**
 * RSP-6B CORR2 (2026-09-24) test E fixture: a genuine TWO-triangle indexed
 * quad (four vertices, every vertex referenced by exactly one of the two
 * triangles) -- deliberately more than one triangle so a
 * `maxTriangleCountForDeepAnalysis` budget can be set BELOW the fixture's
 * actual triangle count to force the real adapter's `runTriangleScan` into
 * `SKIPPED_RESOURCE_LIMIT`, the missing DOMAIN-budget proof (distinct from
 * test Q's execution-safety TIME budget, `timeoutMs: 1`).
 */
function buildTwoTrianglePreparationPayload(options?: {
  readonly maxTriangleCountForDeepAnalysis?: number;
}): GeometryPreparationWorkerPayload {
  const positions = encodeFloat32([0, 0, 0, 1, 0, 0, 0, 1, 0, 1, 1, 0]);
  const indices = encodeUint16([0, 1, 2, 1, 3, 2]);
  const combined = new Uint8Array(positions.byteLength + indices.byteLength);
  combined.set(positions, 0);
  combined.set(indices, positions.byteLength);
  const bufferUri = `data:application/octet-stream;base64,${Buffer.from(combined).toString("base64")}`;
  const gltfJson = {
    asset: { version: "2.0" },
    scene: 0,
    scenes: [{ nodes: [0] }],
    nodes: [{ mesh: 0, name: "QuadNode" }],
    meshes: [{ name: "Quad", primitives: [{ attributes: { POSITION: 0 }, indices: 1, mode: 4 }] }],
    accessors: [
      { bufferView: 0, componentType: 5126, count: 4, type: "VEC3", min: [0, 0, 0], max: [1, 1, 0] },
      { bufferView: 1, componentType: 5123, count: 6, type: "SCALAR", min: [0], max: [3] },
    ],
    bufferViews: [
      { buffer: 0, byteOffset: 0, byteLength: positions.byteLength },
      { buffer: 0, byteOffset: positions.byteLength, byteLength: indices.byteLength },
    ],
    buffers: [{ uri: bufferUri, byteLength: combined.byteLength }],
  };
  const sourceGraphHash = "sha256:test-source-two-triangle";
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
    maxTriangleCountForDeepAnalysis: options?.maxTriangleCountForDeepAnalysis ?? 1_000_000,
    applyAutoSafeRepairs: true,
    translationEligibility: eligible(identity),
  };
}

void test("startGeometryPreparationJob: a real worker/job dispatch prepares a primitive through the actual bounded execution boundary -- an unreferenced vertex is actually pruned, never merely assessed", async () => {
  const runner = new ProcessingJobRunner(createGeometryPreparationOnlyTrustedWorkerEntrypoints());
  const handle = startGeometryPreparationJob({ runner, payload: buildGeometryPreparationPayload(), timeoutMs: GENEROUS_TIMEOUT_MS });
  const outcome = await handle.outcome;
  assert.equal(outcome.state, "PREPARED");
  if (outcome.state === "PREPARED") {
    assert.equal(outcome.preparationResult.normalization.kind, "ALREADY_NEUTRAL_NO_OP");
    assert.equal(outcome.preparationResult.readyForDownstreamSimplification, true);
    assert.ok(outcome.appliedRepairKinds.includes("UNREFERENCED_VERTEX_PRUNE"));
    assert.equal(outcome.mutationApplied, true);
    assert.equal(outcome.preparationResult.metrics.vertexCountBefore, 4);
    assert.equal(outcome.preparationResult.metrics.vertexCountAfter, 3);
    assert.equal(outcome.preparationResult.metrics.countsChangedOnlyDueToTechnicalCleanup, true);
  }
});

void test("startGeometryPreparationJob: the reconstructed vertexRemapPlan.newIndexOfOriginal is a real Map matching @retrostage-prep/geometry's own public VertexRemapPlan contract", async () => {
  const runner = new ProcessingJobRunner(createGeometryPreparationOnlyTrustedWorkerEntrypoints());
  const handle = startGeometryPreparationJob({ runner, payload: buildGeometryPreparationPayload(), timeoutMs: GENEROUS_TIMEOUT_MS });
  const outcome = await handle.outcome;
  assert.equal(outcome.state, "PREPARED");
  if (outcome.state === "PREPARED") {
    const plan = outcome.preparationResult.vertexRemapPlan;
    assert.ok(plan !== undefined);
    if (plan !== undefined) {
      assert.ok(plan.newIndexOfOriginal instanceof Map);
      assert.equal(plan.newIndexOfOriginal.get(0), 0);
      assert.equal(plan.newIndexOfOriginal.get(1), 1);
      assert.equal(plan.newIndexOfOriginal.get(2), 2);
      assert.equal(plan.newIndexOfOriginal.has(3), false);
      assert.deepEqual(plan.survivingOriginalVertexIndices, [0, 1, 2]);
      assert.deepEqual(plan.remappedTriangleIndices, [0, 1, 2]);
    }
  }
});

void test("startGeometryPreparationJob: CORR1 blocker 1 -- the RAW worker result (before host-side Map reconstruction) crosses the worker_threads boundary as plain, structured-clone-safe data, with no Map/Set anywhere, exactly this repo's own established job-result convention", async () => {
  const runner = new ProcessingJobRunner(createGeometryPreparationOnlyTrustedWorkerEntrypoints());
  const rawHandle = runner.startJob({
    workerEntrypoint: GEOMETRY_PREPARATION_WORKER_ENTRYPOINT,
    payload: buildGeometryPreparationPayload(),
    resourceBudget: { timeoutMs: GENEROUS_TIMEOUT_MS },
  });
  const rawOutcome = await rawHandle.outcome;
  assert.equal(rawOutcome.state, "SUCCEEDED");
  if (rawOutcome.state === "SUCCEEDED") {
    const rawValue: unknown = rawOutcome.result.value;
    assert.ok(isGeometryPreparationWorkerResult(rawValue));
    assertNoThirdPartyRuntimeObjects(rawValue, "rawValue");
    assertStructuredCloneSafe(rawValue);
    if (isGeometryPreparationWorkerResult(rawValue) && rawValue.outcome === "PREPARED") {
      assert.ok(Array.isArray(rawValue.preparation.vertexRemapPlan?.newIndexOfOriginalEntries));
      assert.deepEqual(rawValue.preparation.vertexRemapPlan?.newIndexOfOriginalEntries, [
        [0, 0],
        [1, 1],
        [2, 2],
      ]);
    }
  }
});

void test("startGeometryPreparationJob: applyAutoSafeRepairs: false is a real dry run -- no mutation, no applied repairs, disposition still honestly reported", async () => {
  const runner = new ProcessingJobRunner(createGeometryPreparationOnlyTrustedWorkerEntrypoints());
  const handle = startGeometryPreparationJob({
    runner,
    payload: buildGeometryPreparationPayload({ applyAutoSafeRepairs: false }),
    timeoutMs: GENEROUS_TIMEOUT_MS,
  });
  const outcome = await handle.outcome;
  assert.equal(outcome.state, "PREPARED");
  if (outcome.state === "PREPARED") {
    assert.equal(outcome.mutationApplied, false);
    assert.deepEqual(outcome.appliedRepairKinds, []);
    assert.equal(outcome.preparationResult.vertexRemapPlan, undefined);
    assert.equal(outcome.preparationResult.metrics.vertexCountBefore, 4);
    assert.equal(outcome.preparationResult.metrics.vertexCountAfter, 4);
    // Dry-run mode never mutates, but the AUTO_SAFE disposition itself
    // is still honestly assessed and reported (RSP-6B §6's "assessment
    // vs application" split) -- this is what `repairAssessments` proves.
    const pruneAssessment = outcome.preparationResult.repairAssessments.find((a) => a.kind === "UNREFERENCED_VERTEX_PRUNE");
    assert.equal(pruneAssessment?.disposition, "AUTO_SAFE");
  }
});

void test("startGeometryPreparationJob: an out-of-bounds primitive locator resolves PRIMITIVE_NOT_FOUND, never a worker crash", async () => {
  const runner = new ProcessingJobRunner(createGeometryPreparationOnlyTrustedWorkerEntrypoints());
  const payload = buildGeometryPreparationPayload({ primitiveLocator: { meshIndex: 0, primitiveIndex: 7 } });
  const handle = startGeometryPreparationJob({ runner, payload, timeoutMs: GENEROUS_TIMEOUT_MS });
  const outcome = await handle.outcome;
  assert.equal(outcome.state, "PRIMITIVE_NOT_FOUND");
});

void test("startGeometryPreparationJob: Q -- an extremely short timeout produces TIMED_OUT, never a hang, and no result is adopted", async () => {
  const runner = new ProcessingJobRunner(createGeometryPreparationOnlyTrustedWorkerEntrypoints());
  const handle = startGeometryPreparationJob({ runner, payload: buildGeometryPreparationPayload(), timeoutMs: 1 });
  const outcome = await handle.outcome;
  assert.equal(outcome.state, "TIMED_OUT");
  assert.ok(!("preparationResult" in outcome));
});

void test("startGeometryPreparationJob: R -- cancelling immediately after start resolves CANCELLED, and no result is adopted", async () => {
  const runner = new ProcessingJobRunner(createGeometryPreparationOnlyTrustedWorkerEntrypoints());
  const handle = startGeometryPreparationJob({ runner, payload: buildGeometryPreparationPayload(), timeoutMs: GENEROUS_TIMEOUT_MS });
  handle.cancel();
  const outcome = await handle.outcome;
  assert.equal(outcome.state, "CANCELLED");
  assert.ok(!("preparationResult" in outcome));
});

void test("startGeometryPreparationJob: E (CORR2 domain-budget proof) -- a triangle-analysis budget lower than the fixture's actual triangle count is a bounded, honest completion (never a crash/hang), produces SKIPPED_RESOURCE_LIMIT deep invalid-index evidence, applies no unsafe cleanup, reports readyForDownstreamSimplification === false with explicit review evidence, and never adopts a partial output", async () => {
  const runner = new ProcessingJobRunner(createGeometryPreparationOnlyTrustedWorkerEntrypoints());
  // The real fixture has 2 triangles; a budget of 1 forces the real
  // adapter's runTriangleScan into SKIPPED_RESOURCE_LIMIT -- distinct
  // from test Q's execution-safety TIME budget (timeoutMs: 1) above,
  // this is the DOMAIN (triangle-count) budget CORR2 requires proof of.
  const payload = buildTwoTrianglePreparationPayload({ maxTriangleCountForDeepAnalysis: 1 });
  const handle = startGeometryPreparationJob({ runner, payload, timeoutMs: GENEROUS_TIMEOUT_MS });
  const outcome = await handle.outcome;
  assert.equal(outcome.state, "PREPARED", "a budget-exceeded deep scan is a bounded, honest completion -- never TIMED_OUT/FAILED/a hang");
  if (outcome.state === "PREPARED") {
    // "We did not check it" must never become "it passed": readiness is
    // false, with explicit evidence naming the incomplete required check.
    assert.equal(outcome.preparationResult.readyForDownstreamSimplification, false);
    assert.ok(
      outcome.preparationResult.downstreamReadinessBlockedReasons.some((r) => r.code === "GEOMETRY_PREP_REQUIRED_EVIDENCE_INCOMPLETE"),
      "downstreamReadinessBlockedReasons must explicitly name the incomplete required evidence check",
    );
    // Explicit review evidence: the per-repair assessment for degenerate-
    // triangle removal honestly reports index validity as unproven
    // (never silently treated as clean, never UNSAFE_TO_REPAIR either --
    // "unproven" is its own disposition, distinct from "proven invalid").
    const degen = outcome.preparationResult.repairAssessments.find((a) => a.kind === "DEGENERATE_TRIANGLE_REMOVAL");
    assert.equal(degen?.disposition, "REVIEW_REQUIRED");
    assert.ok(outcome.preparationResult.reviewRequiredReasons.some((r) => r.code === "GEOMETRY_PREP_DEGENERATE_TRIANGLE_INDEX_VALIDITY_UNPROVEN"));
    // No unsafe cleanup applied, and no partial/adopted mutation either.
    assert.deepEqual(outcome.appliedRepairKinds, []);
    assert.equal(outcome.mutationApplied, false);
    assert.equal(outcome.preparationResult.metrics.vertexCountAfter, outcome.preparationResult.metrics.vertexCountBefore);
  }
});

void test("startGeometryPreparationJob: F (CORR2 identity-binding proof) -- RSP-6A translation-eligibility evidence bound to a DIFFERENT primitive identity than the one actually being prepared fails closed through the real worker/job path, never trusted for the wrong primitive", async () => {
  const runner = new ProcessingJobRunner(createGeometryPreparationOnlyTrustedWorkerEntrypoints());
  const basePayload = buildGeometryPreparationPayload();
  const mismatchedPayload: GeometryPreparationWorkerPayload = {
    ...basePayload,
    translationEligibility: {
      identity: { sourceGraphHash: "sha256:a-completely-different-source", primitiveLocatorValue: "meshes[9].primitives[9]", meshLocatorValue: "meshes[9]" },
      eligibility: { status: "ELIGIBLE", reasons: [] },
    },
  };
  const handle = startGeometryPreparationJob({ runner, payload: mismatchedPayload, timeoutMs: GENEROUS_TIMEOUT_MS });
  const outcome = await handle.outcome;
  assert.equal(outcome.state, "PREPARED", "an identity-mismatched eligibility supply is a data-evidence problem, never a job-execution failure");
  if (outcome.state === "PREPARED") {
    assert.equal(outcome.preparationResult.readyForDownstreamSimplification, false, "eligibility evidence bound to a different primitive identity must never be trusted for this one");
    assert.ok(outcome.preparationResult.downstreamReadinessBlockedReasons.some((r) => r.code === "GEOMETRY_PREP_TRANSLATION_ELIGIBILITY_IDENTITY_MISMATCH"));
  }
});

// --- RSP-6B CORR3 (2026-09-24): the actual worker-selected primitive
// (`primitiveLocator`, an array-index selection resolved against the
// real parsed Document) and the primitive `identity` CLAIMS to be must
// be bound to each other -- independent review correctly found these
// were two unrelated targeting descriptions on the same payload, so a
// worker could mutate primitive A while reporting the identity/
// eligibility evidence of primitive B. -----------------------------------

void test("startGeometryPreparationJob: CORR3 D (worker locator/identity binding) -- primitiveLocator actually selects primitive 0, but payload.identity claims a DIFFERENT primitive locator -> IDENTITY_MISMATCH, no adapter call, no mutation, no preparationResult adopted", async () => {
  const runner = new ProcessingJobRunner(createGeometryPreparationOnlyTrustedWorkerEntrypoints());
  const basePayload = buildGeometryPreparationPayload();
  const payload: GeometryPreparationWorkerPayload = {
    ...basePayload,
    identity: {
      ...basePayload.identity,
      // A real locator VALUE, correctly formatted, but for a DIFFERENT
      // primitive (meshIndex 0 / primitiveIndex 1) than the one
      // primitiveLocator (meshIndex 0 / primitiveIndex 0, unchanged
      // below) actually selects.
      primitiveLocatorValue: createPrimitiveStructuralLocator(basePayload.identity.sourceGraphHash, 0, 1).value,
    },
  };
  const handle = startGeometryPreparationJob({ runner, payload, timeoutMs: GENEROUS_TIMEOUT_MS });
  const outcome = await handle.outcome;
  assert.equal(outcome.state, "IDENTITY_MISMATCH");
  assert.ok(!("preparationResult" in outcome), "no preparation evidence is ever adopted for a mismatched identity");
  if (outcome.state === "IDENTITY_MISMATCH") {
    assert.ok(outcome.reason.length > 0);
  }
});

void test("startGeometryPreparationJob: CORR3 E (worker locator/identity binding) -- primitiveLocator actually selects mesh 0, but payload.identity.meshLocatorValue claims a different mesh -> fails closed with IDENTITY_MISMATCH", async () => {
  const runner = new ProcessingJobRunner(createGeometryPreparationOnlyTrustedWorkerEntrypoints());
  const basePayload = buildGeometryPreparationPayload();
  const payload: GeometryPreparationWorkerPayload = {
    ...basePayload,
    identity: {
      ...basePayload.identity,
      meshLocatorValue: createMeshStructuralLocator(basePayload.identity.sourceGraphHash, 1).value,
    },
  };
  const handle = startGeometryPreparationJob({ runner, payload, timeoutMs: GENEROUS_TIMEOUT_MS });
  const outcome = await handle.outcome;
  assert.equal(outcome.state, "IDENTITY_MISMATCH");
  assert.ok(!("preparationResult" in outcome));
});

void test("startGeometryPreparationJob: CORR3 F (worker locator/identity binding) -- primitiveLocator and a COMPLETE GeometryAnalysisIdentity (including a matching contentSelectionIdentityValue) all agree -> the existing PREPARED path remains fully successful", async () => {
  const runner = new ProcessingJobRunner(createGeometryPreparationOnlyTrustedWorkerEntrypoints());
  const basePayload = buildGeometryPreparationPayload();
  const identity = { ...basePayload.identity, contentSelectionIdentityValue: "content-selection:sha256:test-source:selector-a" };
  const payload: GeometryPreparationWorkerPayload = {
    ...basePayload,
    identity,
    translationEligibility: { identity, eligibility: { status: "ELIGIBLE", reasons: [] } },
  };
  const handle = startGeometryPreparationJob({ runner, payload, timeoutMs: GENEROUS_TIMEOUT_MS });
  const outcome = await handle.outcome;
  assert.equal(outcome.state, "PREPARED");
  if (outcome.state === "PREPARED") {
    assert.equal(outcome.preparationResult.readyForDownstreamSimplification, true);
    assert.deepEqual(outcome.preparationResult.downstreamReadinessBlockedReasons, []);
  }
});

/**
 * Recursively confirms `value` contains nothing but plain,
 * worker_threads-structured-clone-safe data -- mirrors
 * `gltf-transform-job.test.ts`'s own `assertNoThirdPartyRuntimeObjects`
 * helper exactly (see that file's doc comment for the full rationale).
 */
function assertNoThirdPartyRuntimeObjects(value: unknown, path: string): void {
  if (value === null || typeof value !== "object") {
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

/** Mirrors `gltf-transform-job.test.ts`'s own `assertStructuredCloneSafe` helper exactly: proves round-trip fidelity against the real `structuredClone` global (the actual algorithm `postMessage` uses), not `JSON.stringify`. */
function assertStructuredCloneSafe(value: unknown): void {
  const cloned: unknown = structuredClone(value);
  assert.deepEqual(cloned, value);
}
