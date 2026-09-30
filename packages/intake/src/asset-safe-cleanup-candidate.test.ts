/**
 * RSP-6G-B1 test group CJ: `AssetSafeCleanup` wired into the REAL
 * geometry-candidate worker/job path (real `node:worker_threads`
 * Workers via `startGeometryCandidateJob`).
 *
 * Fixture: the same independently-verified UV-sphere the sibling
 * candidate tests use (130 referenced vertices + one unreferenced), used
 * by TWO meshes -- mesh 0 owns POSITION accessor 0, mesh 1 owns
 * accessor 3, a byte-identical duplicate -- plus one unreferenced
 * accessor, one unreferenced (unnamed) material and one unreferenced
 * image. Cleanup PRUNES the unreferenced accessor/material/image but
 * must NOT merge the cross-mesh duplicate POSITION accessors (RSP-6B
 * mutates POSITION in place, so a merge would create shared ownership
 * RSP-6B could corrupt across meshes): accessors 0 and 3 are retained
 * as NOT_PROVEN_SAFE / DOWNSTREAM_MUTATION_ALIASING_HAZARD. (The two
 * meshes' ALREADY-shared index accessor 1 is existing source sharing and
 * is left exactly as authored.)
 *
 * DIFFERENTIAL PROOF (RSP-6G-B §"differential"): candidate generation
 * WITH `assetSafeCleanup` is compared, on every geometry-relevant
 * deterministic field (the full RSP-6B result, the RSP-6C candidate
 * indices/metrics/identity/hashes, the Stage-40 outcome), to candidate
 * generation WITHOUT it, for BOTH meshes.
 */
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { test } from "node:test";

import { ProcessingJobRunner, type ProcessingJobProgressEvent } from "@retrostage-prep/processing-jobs";
import { createMeshStructuralLocator, createPrimitiveStructuralLocator } from "@retrostage-prep/inspection";
import { createLogicalOutputIdentity } from "@retrostage-prep/contracts";
import { RSP6GB_ASSET_SAFE_CLEANUP_IMPLEMENTATION_VERSION, type AssetSafeCleanupEvidence } from "@retrostage-prep/geometry";

import {
  createGeometryCandidateOnlyTrustedWorkerEntrypoints,
  findAssetSafeCleanupEvidenceMismatch,
  findMissingRequiredAssetSafeCleanupEvidence,
  GEOMETRY_CANDIDATE_WORKER_ENTRYPOINT,
  startGeometryCandidateJob,
  type GeometryCandidateJobOutcome,
} from "./geometry-candidate-job.ts";
import { isGeometryCandidateWorkerPayload, isGeometryCandidateWorkerResult, type GeometryCandidateWorkerPayload } from "./geometry-candidate-worker-protocol.ts";

const GENEROUS_TIMEOUT_MS = 30_000;
const CANDIDATE_BUDGET = { maxInputVertexCount: 10_000, maxInputTriangleCount: 10_000 };
const CLEANUP_BUDGET = { maxResourceCount: 10_000, maxHashedBytes: 1_000_000_000 } as const;
const LOGICAL_IDENTITY = createLogicalOutputIdentity("logical-output:asc-candidate-fixture");
const PRECISION_LOGICAL_IDENTITY = createLogicalOutputIdentity("logical-output:asc-candidate-fixture-precision");
const SOURCE_GRAPH_HASH = "sha256:asc-candidate-test-source";

function f32(values: readonly number[]): Uint8Array {
  const arr = new Float32Array(values);
  return new Uint8Array(arr.buffer, arr.byteOffset, arr.byteLength);
}

function u32(values: readonly number[]): Uint8Array {
  const arr = new Uint32Array(values);
  return new Uint8Array(arr.buffer, arr.byteOffset, arr.byteLength);
}

function buildSphere(): { readonly positions: readonly number[]; readonly indices: readonly number[] } {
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
  positions.push(0, 0, 0); // one deliberately unreferenced vertex
  return { positions, indices };
}

interface Fixture {
  readonly gltfJson: Record<string, unknown>;
  readonly resourceMap: Record<string, Uint8Array>;
  readonly bytes: Uint8Array;
}

function buildFixture(): Fixture {
  const sphere = buildSphere();
  const vertexCount = sphere.positions.length / 3;
  const positionBytes = f32(sphere.positions);
  const indexBytes = u32(sphere.indices);
  const extraBytes = f32([0, 0, 0, 1, 1, 1, 2, 2, 2, 3, 3, 3]); // unreferenced accessor payload
  const imageBytes = new TextEncoder().encode("asc-candidate-unreferenced-image-bytes");
  const parts = [positionBytes, indexBytes, extraBytes, positionBytes, imageBytes];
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
  const gltfJson = {
    asset: { version: "2.0" },
    scene: 0,
    scenes: [{ nodes: [0, 1] }],
    nodes: [
      { mesh: 0, name: "NodeA" },
      { mesh: 1, name: "NodeB" },
    ],
    meshes: [
      { name: "MeshA", primitives: [{ attributes: { POSITION: 0 }, indices: 1, mode: 4 }] },
      { name: "MeshB", primitives: [{ attributes: { POSITION: 3 }, indices: 1, mode: 4 }] },
    ],
    accessors: [
      { bufferView: 0, componentType: 5126, count: vertexCount, type: "VEC3" },
      { bufferView: 1, componentType: 5125, count: sphere.indices.length, type: "SCALAR" },
      { bufferView: 2, componentType: 5126, count: 4, type: "VEC3" },
      { bufferView: 3, componentType: 5126, count: vertexCount, type: "VEC3" },
    ],
    materials: [{}],
    images: [{ bufferView: 4, mimeType: "image/png" }],
    bufferViews: views,
    buffers: [{ uri, byteLength: bytes.byteLength }],
  };
  return { gltfJson, resourceMap: { [uri]: bytes }, bytes };
}

interface PayloadOptions {
  readonly meshIndex?: number;
  readonly cleanup?: { readonly maxResourceCount: number; readonly maxHashedBytes: number } | false;
  readonly geometryPrecision?: boolean;
  readonly identityOverride?: GeometryCandidateWorkerPayload["identity"];
}

function buildPayload(options: PayloadOptions = {}): GeometryCandidateWorkerPayload {
  const { gltfJson, resourceMap } = buildFixture();
  const meshIndex = options.meshIndex ?? 1;
  const identity = options.identityOverride ?? {
    sourceGraphHash: SOURCE_GRAPH_HASH,
    primitiveLocatorValue: createPrimitiveStructuralLocator(SOURCE_GRAPH_HASH, meshIndex, 0).value,
    meshLocatorValue: createMeshStructuralLocator(SOURCE_GRAPH_HASH, meshIndex).value,
    contentSelectionIdentityValue: "content-selection:asc-candidate",
  };
  return {
    format: "gltf",
    gltfJson,
    resourceMap,
    primitiveLocator: { meshIndex, primitiveIndex: 0 },
    identity,
    logicalOutputIdentity: LOGICAL_IDENTITY,
    maxTriangleCountForDeepAnalysis: 1_000_000,
    applyAutoSafeRepairs: true,
    translationEligibility: { identity, eligibility: { status: "ELIGIBLE", reasons: [] } },
    simplification: { targetTriangleCount: 100, targetError: 0.05 },
    domainResourceBudget: CANDIDATE_BUDGET,
    ...(options.geometryPrecision === true
      ? {
          geometryPrecision: {
            geometryPrecisionIntent: "PRECISION_MEDIUM" as const,
            positionPolicy: { kind: "QUANTIZE" as const, step: 0.01 },
            basisResourceBudget: { maxMeshPrimitiveCount: 10, maxAggregatePositionVertexCount: 10_000, maxAggregatePositionScalarCount: 100_000 },
            quantizationResourceBudget: { maxVertexCount: 10_000, maxScalarCount: 100_000, maxOutputBufferBytes: 10_000_000 },
            applyToDocument: true,
          },
          geometryPrecisionLogicalOutputIdentity: PRECISION_LOGICAL_IDENTITY,
        }
      : {}),
    ...(options.cleanup === undefined || options.cleanup === false ? {} : { assetSafeCleanup: { resourceBudget: options.cleanup } }),
  };
}

async function run(payload: GeometryCandidateWorkerPayload, progress?: ProcessingJobProgressEvent[]): Promise<GeometryCandidateJobOutcome> {
  const runner = new ProcessingJobRunner(createGeometryCandidateOnlyTrustedWorkerEntrypoints());
  return startGeometryCandidateJob({
    runner,
    payload,
    timeoutMs: GENEROUS_TIMEOUT_MS,
    ...(progress === undefined
      ? {}
      : {
          onProgress: (event: ProcessingJobProgressEvent): void => {
            progress.push(event);
          },
        }),
  }).outcome;
}

function mustCandidate(outcome: GeometryCandidateJobOutcome): Extract<GeometryCandidateJobOutcome, { readonly state: "CANDIDATE_OUTCOME" }> {
  assert.equal(outcome.state, "CANDIDATE_OUTCOME", JSON.stringify(outcome).slice(0, 600));
  if (outcome.state !== "CANDIDATE_OUTCOME") {
    throw new Error("unreachable");
  }
  return outcome;
}

function sha256(bytes: Uint8Array): string {
  return createHash("sha256").update(bytes).digest("hex");
}

// ---------------------------------------------------------------------------
// CJ-1: real worker run with cleanup.
// ---------------------------------------------------------------------------

void test("CJ-1: a requested cleanup runs on the derived Document before RSP-6B/6C, prunes the proven-safe resources, retains the cross-mesh duplicate POSITION accessors (alias hazard), and the candidate is still GENERATED", async () => {
  const outcome = mustCandidate(await run(buildPayload({ cleanup: CLEANUP_BUDGET })));
  assert.equal(outcome.candidateOutcome.kind, "GENERATED");
  const evidence = outcome.assetSafeCleanupEvidence;
  assert.ok(evidence !== undefined, "requested cleanup must return evidence");
  assert.equal(evidence.outcome, "APPLIED");
  assert.equal(evidence.implementationVersion, RSP6GB_ASSET_SAFE_CLEANUP_IMPLEMENTATION_VERSION);
  assert.equal(evidence.sourceGraphHash, SOURCE_GRAPH_HASH);
  assert.equal(evidence.contentSelectionIdentityValue, "content-selection:asc-candidate");
  assert.equal(evidence.secondPassPlannedRemovalCount, 0, "cleanup must be idempotent on its own output");
  // accessor 2 (unreferenced) pruned, material + image pruned; accessor 3 (byte-identical to 0, owned by ANOTHER mesh) is NOT merged.
  assert.equal(evidence.countsBefore.ACCESSOR - evidence.countsAfter.ACCESSOR, 1);
  assert.equal(evidence.countsBefore.MATERIAL - evidence.countsAfter.MATERIAL, 1);
  assert.equal(evidence.countsBefore.IMAGE - evidence.countsAfter.IMAGE, 1);
  assert.equal(evidence.appliedRemovalCount, 3);
  assert.ok(evidence.appliedRemovedPayloadBytes > 0);
  assert.equal(evidence.plan.items.some((item) => item.action === "DEDUP_DROP" || item.action === "DEDUP_SURVIVOR"), false, "no accessor dedup for downstream-mutable geometry");
  for (const locator of ["accessors[0]", "accessors[3]"]) {
    const held: AssetSafeCleanupEvidence["plan"]["items"][number] | undefined = evidence.plan.items.find((item) => item.locator === locator);
    assert.equal(held?.disposition, "NOT_PROVEN_SAFE", locator);
    assert.equal(held?.reasonCode, "DOWNSTREAM_MUTATION_ALIASING_HAZARD", locator);
  }
  // Report-only classes are untouched.
  assert.equal(evidence.countsAfter.MESH, evidence.countsBefore.MESH);
  assert.equal(evidence.countsAfter.NODE, evidence.countsBefore.NODE);
  assert.equal(evidence.countsAfter.SCENE, evidence.countsBefore.SCENE);
});

void test("CJ-2 (DIFFERENTIAL): candidate generation WITH vs WITHOUT cleanup is equivalent on every geometry-relevant deterministic field (mesh 1, whose POSITION duplicates mesh 0's)", async () => {
  const without = mustCandidate(await run(buildPayload({ cleanup: false })));
  const withCleanup = mustCandidate(await run(buildPayload({ cleanup: CLEANUP_BUDGET })));
  assert.equal(without.assetSafeCleanupEvidence, undefined);
  assert.ok(withCleanup.assetSafeCleanupEvidence !== undefined);

  assert.deepStrictEqual(withCleanup.preparationResult, without.preparationResult, "RSP-6B result must be identical");
  assert.equal(withCleanup.mutationApplied, without.mutationApplied);
  assert.deepStrictEqual(withCleanup.appliedRepairKinds, without.appliedRepairKinds);
  assert.deepStrictEqual(withCleanup.vertexStreamKnowledge, without.vertexStreamKnowledge);
  assert.deepStrictEqual(withCleanup.candidateOutcome, without.candidateOutcome, "RSP-6C candidate (indices, metrics, identity) must be identical");
  assert.deepStrictEqual(withCleanup.tangentRepairOutcome, without.tangentRepairOutcome);

  if (withCleanup.candidateOutcome.kind === "GENERATED" && without.candidateOutcome.kind === "GENERATED") {
    assert.equal(sha256(new Uint8Array(withCleanup.candidateOutcome.candidate.indices.buffer)), sha256(new Uint8Array(without.candidateOutcome.candidate.indices.buffer)));
  }
});

void test("CJ-3 (DIFFERENTIAL): equivalence also holds for the OTHER primitive (mesh 0) and for a Stage-40 QUANTIZE request", async () => {
  for (const meshIndex of [0, 1]) {
    for (const geometryPrecision of [false, true]) {
      const without = mustCandidate(await run(buildPayload({ meshIndex, geometryPrecision, cleanup: false })));
      const withCleanup = mustCandidate(await run(buildPayload({ meshIndex, geometryPrecision, cleanup: CLEANUP_BUDGET })));
      const label = `mesh ${String(meshIndex)} precision=${String(geometryPrecision)}`;
      assert.deepStrictEqual(withCleanup.preparationResult, without.preparationResult, label);
      assert.deepStrictEqual(withCleanup.candidateOutcome, without.candidateOutcome, label);
      assert.deepStrictEqual(withCleanup.geometryPrecisionOutcome, without.geometryPrecisionOutcome, label);
      if (geometryPrecision) {
        assert.equal(withCleanup.geometryPrecisionOutcome?.kind, "GENERATED", label);
      }
    }
  }
});

// ---------------------------------------------------------------------------
// CJ-4: progress honesty.
// ---------------------------------------------------------------------------

void test("CJ-4: CLEANING_ASSETS is reported (as phase 2 of 5) ONLY when cleanup was requested; a legacy payload keeps the byte-identical 4-phase numbering", async () => {
  const legacy: ProcessingJobProgressEvent[] = [];
  mustCandidate(await run(buildPayload({ cleanup: false }), legacy));
  assert.deepEqual(
    legacy.map((e) => [e.phase, e.completed, e.total]),
    [
      ["PARSING", 1, 4],
      ["PREPARING", 2, 4],
      ["SIMPLIFYING", 3, 4],
      ["CANDIDATE_READY", 4, 4],
    ],
  );
  const cleaned: ProcessingJobProgressEvent[] = [];
  mustCandidate(await run(buildPayload({ cleanup: CLEANUP_BUDGET }), cleaned));
  assert.deepEqual(
    cleaned.map((e) => [e.phase, e.completed, e.total]),
    [
      ["PARSING", 1, 5],
      ["CLEANING_ASSETS", 2, 5],
      ["PREPARING", 3, 5],
      ["SIMPLIFYING", 4, 5],
      ["CANDIDATE_READY", 5, 5],
    ],
  );
});

// ---------------------------------------------------------------------------
// CJ-5: fail-closed outcomes.
// ---------------------------------------------------------------------------

void test("CJ-5: a cleanup that exceeds its resource budget is TERMINAL (ASSET_SAFE_CLEANUP_FAILED / RESOURCE_LIMIT) -- no candidate, no silent continuation past an uncleaned Document", async () => {
  const progress: ProcessingJobProgressEvent[] = [];
  const outcome = await run(buildPayload({ cleanup: { maxResourceCount: 1, maxHashedBytes: 1_000_000_000 } }), progress);
  assert.equal(outcome.state, "ASSET_SAFE_CLEANUP_FAILED");
  if (outcome.state === "ASSET_SAFE_CLEANUP_FAILED") {
    assert.equal(outcome.failureCode, "RESOURCE_LIMIT");
    assert.ok(outcome.reason.length > 0);
  }
  assert.deepEqual(progress.map((e) => e.phase), ["PARSING"], "no CLEANING_ASSETS/PREPARING/... phase may be claimed for a failed cleanup");
});

void test("CJ-6: an IDENTITY_MISMATCH / PRIMITIVE_NOT_FOUND exit precedes cleanup -- no cleanup evidence, no candidate", async () => {
  const wrongIdentity = await run(
    buildPayload({
      cleanup: CLEANUP_BUDGET,
      identityOverride: {
        sourceGraphHash: SOURCE_GRAPH_HASH,
        primitiveLocatorValue: createPrimitiveStructuralLocator(SOURCE_GRAPH_HASH, 0, 0).value,
        meshLocatorValue: createMeshStructuralLocator(SOURCE_GRAPH_HASH, 0).value,
      },
    }),
  );
  assert.equal(wrongIdentity.state, "IDENTITY_MISMATCH");
  const missing = buildPayload({ cleanup: CLEANUP_BUDGET });
  const outcome = await run({ ...missing, primitiveLocator: { meshIndex: 9, primitiveIndex: 0 } });
  assert.equal(outcome.state, "PRIMITIVE_NOT_FOUND");
});

// ---------------------------------------------------------------------------
// CJ-7: source immutability + wire safety.
// ---------------------------------------------------------------------------

void test("CJ-7: source bytes and source JSON are byte-identical before and after a cleanup run (cleanup only ever mutates the worker's derived Document)", async () => {
  const payload = buildPayload({ cleanup: CLEANUP_BUDGET });
  const jsonBefore = JSON.stringify(payload.gltfJson);
  const resourcesBefore = Object.entries(payload.resourceMap ?? {}).map(([key, value]) => [key, sha256(value)] as const);
  mustCandidate(await run(payload));
  assert.equal(JSON.stringify(payload.gltfJson), jsonBefore);
  assert.deepEqual(
    Object.entries(payload.resourceMap ?? {}).map(([key, value]) => [key, sha256(value)] as const),
    resourcesBefore,
  );
});

void test("CJ-8: the raw worker result is structured-clone-safe and passes the wire guard; the dispatched payload passes the payload guard", async () => {
  const payload = buildPayload({ cleanup: CLEANUP_BUDGET });
  assert.ok(isGeometryCandidateWorkerPayload(payload));
  const runner = new ProcessingJobRunner(createGeometryCandidateOnlyTrustedWorkerEntrypoints());
  const raw = await runner.startJob({ workerEntrypoint: GEOMETRY_CANDIDATE_WORKER_ENTRYPOINT, payload, resourceBudget: { timeoutMs: GENEROUS_TIMEOUT_MS } }).outcome;
  assert.equal(raw.state, "SUCCEEDED");
  if (raw.state !== "SUCCEEDED") return;
  const value: unknown = raw.result.value;
  assert.ok(isGeometryCandidateWorkerResult(value));
  assert.deepEqual(structuredClone(value), value);
});

void test("CJ-9: payload wire guard -- assetSafeCleanup is a closed shape with an explicit, valid resource budget", () => {
  const base = buildPayload({ cleanup: false });
  assert.ok(isGeometryCandidateWorkerPayload({ ...base, assetSafeCleanup: { resourceBudget: CLEANUP_BUDGET } }));
  const bad: readonly unknown[] = [
    {},
    { resourceBudget: { maxResourceCount: 0, maxHashedBytes: 1 } },
    { resourceBudget: { maxResourceCount: 1, maxHashedBytes: -1 } },
    { resourceBudget: { maxResourceCount: 1.5, maxHashedBytes: 1 } },
    { resourceBudget: CLEANUP_BUDGET, aggressiveness: 3 },
    { resourceBudget: "big" },
    "on",
    true,
  ];
  for (const assetSafeCleanup of bad) {
    assert.equal(isGeometryCandidateWorkerPayload({ ...base, assetSafeCleanup }), false, JSON.stringify(assetSafeCleanup));
  }
});

// ---------------------------------------------------------------------------
// CJ-10: host-side verification guards.
// ---------------------------------------------------------------------------

async function realEvidence(): Promise<AssetSafeCleanupEvidence> {
  const outcome = mustCandidate(await run(buildPayload({ cleanup: CLEANUP_BUDGET })));
  assert.ok(outcome.assetSafeCleanupEvidence !== undefined);
  return outcome.assetSafeCleanupEvidence;
}

void test("CJ-10: findAssetSafeCleanupEvidenceMismatch / findMissingRequiredAssetSafeCleanupEvidence fail closed on every unsolicited / mismatched / missing / non-idempotent case", async () => {
  const evidence = await realEvidence();
  const requested = buildPayload({ cleanup: CLEANUP_BUDGET });
  const notRequested = buildPayload({ cleanup: false });

  assert.equal(findAssetSafeCleanupEvidenceMismatch(evidence, requested), undefined, "genuine evidence for a matching request is accepted");
  assert.equal(findAssetSafeCleanupEvidenceMismatch(undefined, requested), undefined);
  assert.match(findAssetSafeCleanupEvidenceMismatch(evidence, notRequested) ?? "", /did not request cleanup/);
  assert.match(findAssetSafeCleanupEvidenceMismatch({ ...evidence, sourceGraphHash: "sha256:someone-else" }, requested) ?? "", /sourceGraphHash/);
  assert.match(findAssetSafeCleanupEvidenceMismatch({ ...evidence, contentSelectionIdentityValue: null }, requested) ?? "", /contentSelectionIdentityValue/);
  assert.match(findAssetSafeCleanupEvidenceMismatch({ ...evidence, contentSelectionIdentityValue: "content-selection:other" }, requested) ?? "", /contentSelectionIdentityValue/);
  assert.match(findAssetSafeCleanupEvidenceMismatch({ ...evidence, implementationVersion: "rsp6g-b1-asset-safe-cleanup-v0" }, requested) ?? "", /implementationVersion/);
  assert.match(findAssetSafeCleanupEvidenceMismatch({ ...evidence, secondPassPlannedRemovalCount: 1 }, requested) ?? "", /idempotent/);

  assert.equal(findMissingRequiredAssetSafeCleanupEvidence(undefined, requested), true, "requested + no evidence => missing");
  assert.equal(findMissingRequiredAssetSafeCleanupEvidence(evidence, requested), false);
  assert.equal(findMissingRequiredAssetSafeCleanupEvidence(undefined, notRequested), false);
});

void test("CJ-11: result wire guard rejects malformed cleanup evidence and unknown/absent failure codes", async () => {
  const payload = buildPayload({ cleanup: CLEANUP_BUDGET });
  const runner = new ProcessingJobRunner(createGeometryCandidateOnlyTrustedWorkerEntrypoints());
  const raw = await runner.startJob({ workerEntrypoint: GEOMETRY_CANDIDATE_WORKER_ENTRYPOINT, payload, resourceBudget: { timeoutMs: GENEROUS_TIMEOUT_MS } }).outcome;
  assert.equal(raw.state, "SUCCEEDED");
  if (raw.state !== "SUCCEEDED") return;
  const value = raw.result.value as { readonly assetSafeCleanupEvidence: Record<string, unknown> } & Record<string, unknown>;
  assert.ok(isGeometryCandidateWorkerResult(value));
  assert.equal(isGeometryCandidateWorkerResult({ ...value, assetSafeCleanupEvidence: { ...value.assetSafeCleanupEvidence, outcome: "BOGUS" } }), false);
  assert.equal(isGeometryCandidateWorkerResult({ ...value, assetSafeCleanupEvidence: { ...value.assetSafeCleanupEvidence, plan: null } }), false);
  assert.equal(isGeometryCandidateWorkerResult({ ...value, assetSafeCleanupEvidence: "applied" }), false);

  assert.ok(isGeometryCandidateWorkerResult({ outcome: "ASSET_SAFE_CLEANUP_FAILED", failureCode: "RESOURCE_LIMIT", reason: "x" }));
  assert.equal(isGeometryCandidateWorkerResult({ outcome: "ASSET_SAFE_CLEANUP_FAILED", failureCode: "SURPRISE", reason: "x" }), false);
  assert.equal(isGeometryCandidateWorkerResult({ outcome: "ASSET_SAFE_CLEANUP_FAILED", failureCode: "RESOURCE_LIMIT" }), false);
});
