/**
 * CORR1-E: RSP-5 prompt §11's "coherent snapshot protocol" -- proves
 * `resolveGltfResourceGraph` classifies a declared external resource that
 * changed (mtime/size) between its own initial and final stat as
 * `CHANGED_DURING_INTAKE`, and that `startIntakeInspectionCandidate`
 * resolves the WHOLE candidate `SOURCE_CHANGED_DURING_INTAKE` -- fail-closed,
 * with zero Khronos Validator and zero glTF-Transform worker-job invocation
 * -- whenever either a declared resource or the root file itself changes
 * during intake. Uses the `onResourceBytesRead`/`onRootBytesRead`
 * test-observability hooks (see `resource-graph.ts`'s and
 * `intake-inspection-candidate.ts`'s own doc comments) to deterministically
 * land the mutation inside the exact window these checks are meant to
 * detect, rather than any race/sleep-based timing.
 */

import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";

import { resolveGltfResourceGraph, startIntakeInspectionCandidate } from "./index.ts";

const GENEROUS_TIMEOUT_MS = 20_000;

async function withTempDir<T>(fn: (dir: string) => Promise<T>): Promise<T> {
  const dir = await mkdtemp(join(tmpdir(), "rsp5-snapshot-consistency-test-"));
  try {
    return await fn(dir);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

/**
 * Real, valid one-triangle vertex data whose min/max exactly matches
 * `oneTriangleGltfJsonWithExternalBuffer`'s declared accessor min [0,0,0]
 * / max [1,1,0] -- unlike an arbitrary filler byte pattern, this passes
 * the Khronos Validator's own ACCESSOR_MIN_MISMATCH/ACCESSOR_MAX_MISMATCH/
 * ACCESSOR_ELEMENT_OUT_OF_*_BOUND checks, which is required for any test
 * fixture in this file that runs the full `startIntakeInspectionCandidate`
 * pipeline through to a real validator run (CORR1's validator-admission-
 * gate correction, 2026-09-19, now enforces those checks before
 * glTF-Transform -- a fixture with mismatched min/max, valid enough for
 * glTF-Transform's own lenient Document loader to have silently accepted
 * before this correction, is genuinely invalid glTF and must now
 * correctly fail admission). Reused for every buffer in this file (not
 * only the ones that reach the validator) so every fixture here describes
 * one consistent, genuinely valid triangle rather than mixing a
 * semantically meaningless filler pattern with real geometry for no
 * reason.
 */
function triangleVertexBytes(): Buffer {
  const floats = new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]);
  return Buffer.from(floats.buffer, floats.byteOffset, floats.byteLength);
}

function oneTriangleGltfJsonWithExternalBuffer(bufferFileName: string): Record<string, unknown> {
  return {
    asset: { version: "2.0" },
    scene: 0,
    scenes: [{ nodes: [0] }],
    nodes: [{ mesh: 0 }],
    meshes: [{ primitives: [{ attributes: { POSITION: 0 }, mode: 4 }] }],
    accessors: [{ bufferView: 0, componentType: 5126, count: 3, type: "VEC3", min: [0, 0, 0], max: [1, 1, 0] }],
    bufferViews: [{ buffer: 0, byteOffset: 0, byteLength: 36 }],
    buffers: [{ uri: bufferFileName, byteLength: 36 }],
  };
}

// --- resolveGltfResourceGraph (unit level) --------------------------------

void test("resolveGltfResourceGraph: an external resource whose size changes between the initial and final stat is classified CHANGED_DURING_INTAKE", () =>
  withTempDir(async (dir) => {
    const bufferPath = join(dir, "geom.bin");
    await writeFile(bufferPath, triangleVertexBytes());
    const gltfJson = oneTriangleGltfJsonWithExternalBuffer("geom.bin");
    const rootPath = join(dir, "sample.gltf");
    await writeFile(rootPath, JSON.stringify(gltfJson), "utf8");

    const resourceGraph = await resolveGltfResourceGraph(gltfJson, rootPath, dir, undefined, async () => {
      // Lands deterministically between resolveOneReference's own read
      // and its final consistency stat -- exactly the window this check
      // exists to catch.
      await writeFile(bufferPath, Buffer.alloc(40, 0x42));
    });

    assert.equal(resourceGraph.changedDuringIntake.length, 1);
    assert.equal(resourceGraph.unsafeReferences.length, 0, "a changed-during-intake resource must never also be classified unsafe/hostile");
    assert.match(resourceGraph.changedDuringIntake[0]?.reason ?? "", /modification time or size changed/);
    assert.ok(
      resourceGraph.diagnostics.some((d) => d.diagnostic.message.includes("is blocked:") && d.diagnostic.message.includes("changed")),
      "expected a diagnostic recording the change, matching the existing BLOCKED-reference diagnostic convention",
    );
  }));

void test("resolveGltfResourceGraph: an external resource that is untouched between the initial and final stat still resolves normally (no false positive)", () =>
  withTempDir(async (dir) => {
    const bufferPath = join(dir, "geom.bin");
    await writeFile(bufferPath, triangleVertexBytes());
    const gltfJson = oneTriangleGltfJsonWithExternalBuffer("geom.bin");
    const rootPath = join(dir, "sample.gltf");
    await writeFile(rootPath, JSON.stringify(gltfJson), "utf8");

    const resourceGraph = await resolveGltfResourceGraph(gltfJson, rootPath, dir);

    assert.equal(resourceGraph.changedDuringIntake.length, 0);
    assert.equal(resourceGraph.resourceSummaries[0]?.status, "RESOLVED");
  }));

// --- startIntakeInspectionCandidate (full-candidate level) ----------------

void test("startIntakeInspectionCandidate: an external resource changed during intake fails the WHOLE candidate SOURCE_CHANGED_DURING_INTAKE, with zero worker-job invocation", () =>
  withTempDir(async (dir) => {
    const bufferPath = join(dir, "geom.bin");
    await writeFile(bufferPath, triangleVertexBytes());
    const rootPath = join(dir, "sample.gltf");
    await writeFile(rootPath, JSON.stringify(oneTriangleGltfJsonWithExternalBuffer("geom.bin")), "utf8");

    const jobsStarted: string[] = [];
    const handle = startIntakeInspectionCandidate({
      rootFilePath: rootPath,
      validatorTimeoutMs: GENEROUS_TIMEOUT_MS,
      gltfTransformTimeoutMs: GENEROUS_TIMEOUT_MS,
      onWorkerJobStart: (job) => jobsStarted.push(job),
      onResourceBytesRead: async () => {
        await writeFile(bufferPath, Buffer.alloc(40, 0x42));
      },
    });
    const outcome = await handle.outcome;
    assert.equal(outcome.state, "SOURCE_CHANGED_DURING_INTAKE");
    if (outcome.state === "SOURCE_CHANGED_DURING_INTAKE") {
      assert.equal(outcome.changedResources.length, 1);
      assert.match(outcome.reason, /declared resource\(s\) changed/);
    }
    assert.deepEqual(jobsStarted, [], "expected zero validator/glTF-Transform invocation");
  }));

void test("startIntakeInspectionCandidate: the root file changed during intake (between preflight admission and the full read) fails the WHOLE candidate SOURCE_CHANGED_DURING_INTAKE, with zero worker-job invocation", () =>
  withTempDir(async (dir) => {
    const floats = new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]);
    const bufferBytes = Buffer.from(floats.buffer, floats.byteOffset, floats.byteLength);
    const uri = `data:application/octet-stream;base64,${bufferBytes.toString("base64")}`;
    const gltfJson = {
      asset: { version: "2.0" },
      scene: 0,
      scenes: [{ nodes: [0] }],
      nodes: [{ mesh: 0 }],
      meshes: [{ primitives: [{ attributes: { POSITION: 0 }, mode: 4 }] }],
      accessors: [{ bufferView: 0, componentType: 5126, count: 3, type: "VEC3", min: [0, 0, 0], max: [1, 1, 0] }],
      bufferViews: [{ buffer: 0, byteOffset: 0, byteLength: bufferBytes.byteLength }],
      buffers: [{ uri, byteLength: bufferBytes.byteLength }],
    };
    const rootPath = join(dir, "sample.gltf");
    await writeFile(rootPath, JSON.stringify(gltfJson), "utf8");

    const jobsStarted: string[] = [];
    const handle = startIntakeInspectionCandidate({
      rootFilePath: rootPath,
      validatorTimeoutMs: GENEROUS_TIMEOUT_MS,
      gltfTransformTimeoutMs: GENEROUS_TIMEOUT_MS,
      onWorkerJobStart: (job) => jobsStarted.push(job),
      onRootBytesRead: async () => {
        // Appends a trailing byte -- guaranteed to change the file's size
        // (and, on most filesystems, its mtime too), lands strictly
        // between preflight's own admission stat and this module's own
        // post-full-read consistency stat.
        await writeFile(rootPath, `${JSON.stringify(gltfJson)} `, "utf8");
      },
    });
    const outcome = await handle.outcome;
    assert.equal(outcome.state, "SOURCE_CHANGED_DURING_INTAKE");
    if (outcome.state === "SOURCE_CHANGED_DURING_INTAKE") {
      assert.equal(outcome.changedResources.length, 0, "a root-file change carries no per-resource evidence");
      assert.match(outcome.reason, /root file's modification time or size changed/);
    }
    assert.deepEqual(jobsStarted, [], "expected zero validator/glTF-Transform invocation");
  }));

void test("startIntakeInspectionCandidate: an untouched source (no hooks firing any mutation) still reaches INSPECTED normally (no false positive at the candidate level)", () =>
  withTempDir(async (dir) => {
    const bufferPath = join(dir, "geom.bin");
    await writeFile(bufferPath, triangleVertexBytes());
    const rootPath = join(dir, "sample.gltf");
    await writeFile(rootPath, JSON.stringify(oneTriangleGltfJsonWithExternalBuffer("geom.bin")), "utf8");

    const handle = startIntakeInspectionCandidate({
      rootFilePath: rootPath,
      validatorTimeoutMs: GENEROUS_TIMEOUT_MS,
      gltfTransformTimeoutMs: GENEROUS_TIMEOUT_MS,
    });
    const outcome = await handle.outcome;
    assert.equal(outcome.state, "INSPECTED");
  }));
