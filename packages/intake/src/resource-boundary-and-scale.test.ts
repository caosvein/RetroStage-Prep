/**
 * RSP-5 prompt §6 step 7 / checkpoint test-matrix requirement: the
 * remaining resource-boundary, hostile-path-containment, and
 * heavier-than-trivial-scale cases not already covered by
 * `intake.test.ts` (unit-level resource-graph containment),
 * `intake-inspection-candidate.test.ts` (core orchestration outcomes),
 * or `content-identity-determinism.test.ts` (identity determinism).
 *
 * "Heavy" here means a moderately large but still fast-to-construct
 * fixture (tens of entities, or a data: URI right at a real byte budget
 * boundary) -- never an actual multi-hundred-megabyte file, which would
 * make this suite slow without testing anything the budget-boundary logic
 * itself doesn't already cover at smaller scale.
 */

import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";

import { resolveGltfResourceGraph, startIntakeInspectionCandidate } from "./index.ts";
import { readBoundedFile, IntakeReadError } from "./bounded-read.ts";

void test("CORR2: aggregate resource limit is checked before a second allocation; aliases share one read", () => withTempDir(async (dir) => {
  await writeFile(join(dir, "a.bin"), Buffer.alloc(12));
  await writeFile(join(dir, "b.bin"), Buffer.alloc(12));
  const json = { asset: { version: "2.0" }, buffers: [{ uri: "a.bin" }, { uri: "./a.bin" }, { uri: "b.bin" }] };
  const root = join(dir, "source.gltf");
  await writeFile(root, JSON.stringify(json));
  let reads = 0;
  const graph = await resolveGltfResourceGraph(json, root, dir, 20, () => { reads += 1; }, { maxTotalResolvedBytes: 20 });
  assert.equal(reads, 1);
  assert.equal(graph.resourceBytesByDeclaredUri.get("a.bin"), graph.resourceBytesByDeclaredUri.get("./a.bin"));
  assert.equal(graph.resourceSummaries[2]?.status, "BLOCKED");
}));

void test("CORR2: bounded reads reject oversize, non-finite budgets and cancellation", () => withTempDir(async (dir) => {
  const path = join(dir, "data.bin");
  await writeFile(path, Buffer.alloc(17));
  await assert.rejects(readBoundedFile(path, 16), (error: unknown) => error instanceof IntakeReadError && error.kind === "RESOURCE_BUDGET");
  await assert.rejects(readBoundedFile(path, Infinity), TypeError);
  await assert.rejects(readBoundedFile(path, 17, () => true), (error: unknown) => error instanceof IntakeReadError && error.kind === "CANCELLED");
  assert.equal((await readBoundedFile(path, 17)).length, 17);
}));

void test("CORR2: data URI respects the aggregate budget before decode and duplicate aliases reuse bytes", () => withTempDir(async (dir) => {
  const uri = "data:application/octet-stream;base64,QUJDRA==";
  const json = { asset: { version: "2.0" }, buffers: [{ uri }, { uri }] };
  const root = join(dir, "source.gltf");
  await writeFile(root, JSON.stringify(json));
  const blocked = await resolveGltfResourceGraph(json, root, dir, 16, undefined, { maxTotalResolvedBytes: 3 });
  assert.equal(blocked.resourceBytesByDeclaredUri.size, 0);
  const admitted = await resolveGltfResourceGraph(json, root, dir, 16, undefined, { maxTotalResolvedBytes: 4 });
  assert.equal(admitted.dataUriBytes, 4);
  assert.ok(admitted.resourceSummaries.every((entry) => entry.status === "RESOLVED"));
}));

void test("CORR2: excessive declared references and Windows alternate-stream URIs fail closed", () => withTempDir(async (dir) => {
  const root = join(dir, "source.gltf");
  const json = { asset: { version: "2.0" }, images: [{ uri: "image.png:stream" }] };
  await writeFile(root, JSON.stringify(json));
  const graph = await resolveGltfResourceGraph(json, root, dir);
  assert.equal(graph.unsafeReferences.length, 1);
  const jobs: string[] = [];
  const outcome = await startIntakeInspectionCandidate({ rootFilePath: root, maxDeclaredResourceReferences: 0, onWorkerJobStart: (job) => jobs.push(job) }).outcome;
  assert.equal(outcome.state, "BLOCKED_RESOURCE_GRAPH");
  assert.deepEqual(jobs, []);
}));

const GENEROUS_TIMEOUT_MS = 20_000;

async function withTempDir<T>(fn: (dir: string) => Promise<T>): Promise<T> {
  const dir = await mkdtemp(join(tmpdir(), "rsp5-resource-boundary-test-"));
  try {
    return await fn(dir);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

void test("resolveGltfResourceGraph: a data: URI decoding past the 64MB budget is BLOCKED, never partially admitted", () =>
  withTempDir(async (dir) => {
    // One byte over the module's internal 64 * 1024 * 1024 data-URI decode
    // budget, base64-encoded.
    const oversized = Buffer.alloc(64 * 1024 * 1024 + 1, 0x41);
    const uri = `data:application/octet-stream;base64,${oversized.toString("base64")}`;
    const gltfJson = { asset: { version: "2.0" }, buffers: [{ uri }] };
    const rootPath = join(dir, "sample.gltf");
    await writeFile(rootPath, JSON.stringify(gltfJson), "utf8");

    const result = await resolveGltfResourceGraph(gltfJson, rootPath, dir);
    assert.equal(result.resourceSummaries[0]?.status, "BLOCKED");
    assert.equal(result.resourceBytesByDeclaredUri.size, 0);
    assert.ok(result.diagnostics.some((d) => d.diagnostic.message.includes("data-URI budget")));
  }));

void test("CORR1-A: startIntakeInspectionCandidate: a path-traversal reference fails the whole candidate BLOCKED_UNSAFE_REFERENCE, never INSPECTED", () =>
  withTempDir(async (dir) => {
    // A real secret file OUTSIDE the source's own directory, at a
    // sibling location a naive resolver might reach via "../".
    const outerDir = join(dir, "..");
    const secretName = `rsp5-secret-${Date.now()}.bin`;
    const secretPath = join(outerDir, secretName);
    await writeFile(secretPath, Buffer.from("outside-the-boundary"));
    try {
      const gltfJson = { asset: { version: "2.0" }, buffers: [{ uri: `../${secretName}` }] };
      const rootPath = join(dir, "sample.gltf");
      await writeFile(rootPath, JSON.stringify(gltfJson), "utf8");

      const jobsStarted: string[] = [];
      const handle = startIntakeInspectionCandidate({
        rootFilePath: rootPath,
        validatorTimeoutMs: GENEROUS_TIMEOUT_MS,
        gltfTransformTimeoutMs: GENEROUS_TIMEOUT_MS,
        onWorkerJobStart: (job) => jobsStarted.push(job),
      });
      const outcome = await handle.outcome;
      assert.equal(outcome.state, "BLOCKED_UNSAFE_REFERENCE");
      if (outcome.state === "BLOCKED_UNSAFE_REFERENCE") {
        assert.equal(outcome.unsafeReferences.length, 1);
        assert.ok(outcome.unsafeReferences[0]?.reason.includes("escapes the source's own containing directory"));
        assert.ok(outcome.diagnostics.some((d) => d.diagnostic.message.includes("escapes the source's own containing directory")));
      }
      // CORR1-A zero-call proof: neither worker job was ever started.
      assert.deepEqual(jobsStarted, []);
    } finally {
      await rm(secretPath, { force: true });
    }
  }));

void test("CORR1-A: a subsequent safe candidate still succeeds after a blocked-unsafe-reference candidate", () =>
  withTempDir(async (dir) => {
    const outerDir = join(dir, "..");
    const secretName = `rsp5-secret-${Date.now()}-2.bin`;
    const secretPath = join(outerDir, secretName);
    await writeFile(secretPath, Buffer.from("outside-the-boundary"));
    try {
      const unsafeGltfJson = { asset: { version: "2.0" }, buffers: [{ uri: `../${secretName}` }] };
      const unsafeRootPath = join(dir, "unsafe.gltf");
      await writeFile(unsafeRootPath, JSON.stringify(unsafeGltfJson), "utf8");
      const unsafeOutcome = await startIntakeInspectionCandidate({
        rootFilePath: unsafeRootPath,
        validatorTimeoutMs: GENEROUS_TIMEOUT_MS,
        gltfTransformTimeoutMs: GENEROUS_TIMEOUT_MS,
      }).outcome;
      assert.equal(unsafeOutcome.state, "BLOCKED_UNSAFE_REFERENCE");

      const safeGltfJson = buildManyMeshGltfJson(1);
      const safeRootPath = join(dir, "safe.gltf");
      await writeFile(safeRootPath, JSON.stringify(safeGltfJson), "utf8");
      const safeOutcome = await startIntakeInspectionCandidate({
        rootFilePath: safeRootPath,
        validatorTimeoutMs: GENEROUS_TIMEOUT_MS,
        gltfTransformTimeoutMs: GENEROUS_TIMEOUT_MS,
      }).outcome;
      assert.equal(safeOutcome.state, "INSPECTED");
    } finally {
      await rm(secretPath, { force: true });
    }
  }));

void test("startIntakeInspectionCandidate: a malformed JSON root resolves BLOCKED_PREFLIGHT at the candidate level", () =>
  withTempDir(async (dir) => {
    const rootPath = join(dir, "broken.gltf");
    await writeFile(rootPath, "{ this is not valid JSON", "utf8");

    const handle = startIntakeInspectionCandidate({ rootFilePath: rootPath });
    const outcome = await handle.outcome;
    assert.equal(outcome.state, "BLOCKED_PREFLIGHT");
    if (outcome.state === "BLOCKED_PREFLIGHT") {
      assert.equal(outcome.preflightKind, "BLOCKED_INVALID_SOURCE");
    }
  }));

function buildManyMeshGltfJson(meshCount: number): Record<string, unknown> {
  const floats = new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]);
  const bytes = new Uint8Array(floats.buffer, floats.byteOffset, floats.byteLength);
  const uri = `data:application/octet-stream;base64,${Buffer.from(bytes).toString("base64")}`;
  const meshes = Array.from({ length: meshCount }, () => ({ primitives: [{ attributes: { POSITION: 0 }, mode: 4 }] }));
  const nodes = Array.from({ length: meshCount }, (_unused, meshIndex) => ({ mesh: meshIndex }));
  return {
    asset: { version: "2.0" },
    scene: 0,
    scenes: [{ nodes: nodes.map((_unused, nodeIndex) => nodeIndex) }],
    nodes,
    meshes,
    accessors: [{ bufferView: 0, componentType: 5126, count: 3, type: "VEC3", min: [0, 0, 0], max: [1, 1, 0] }],
    bufferViews: [{ buffer: 0, byteOffset: 0, byteLength: bytes.byteLength }],
    buffers: [{ uri, byteLength: bytes.byteLength }],
  };
}

void test("startIntakeInspectionCandidate: a moderately large multi-mesh source (50 meshes) is inspected correctly with every locator intact", () =>
  withTempDir(async (dir) => {
    const meshCount = 50;
    const rootPath = join(dir, "sample.gltf");
    await writeFile(rootPath, JSON.stringify(buildManyMeshGltfJson(meshCount)), "utf8");

    const handle = startIntakeInspectionCandidate({
      rootFilePath: rootPath,
      validatorTimeoutMs: GENEROUS_TIMEOUT_MS,
      gltfTransformTimeoutMs: GENEROUS_TIMEOUT_MS,
    });
    const outcome = await handle.outcome;
    assert.equal(outcome.state, "INSPECTED");
    if (outcome.state === "INSPECTED") {
      assert.equal(outcome.result.meshes.length, meshCount);
      assert.equal(outcome.result.sceneGraph.nodes.length, meshCount);
      assert.equal(outcome.result.meshes[0]?.meshId.locator, "0");
      assert.equal(outcome.result.meshes[meshCount - 1]?.meshId.locator, String(meshCount - 1));
      assert.equal(outcome.result.resourceBudget.counts.meshCount.value, meshCount);
      assert.equal(outcome.result.resourceBudget.counts.meshCount.confidence, "VALIDATED");
    }
  }));
