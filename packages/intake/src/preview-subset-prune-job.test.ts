/**
 * RSP-5 FINAL CORRECTION §4/§7/§9/§10, §17 ("required tests"): real
 * worker-thread tests for the preview-subset-prune job adapter --
 * mirrors `gltf-transform-job.test.ts`'s own discipline of spawning
 * genuine `node:worker_threads` Worker instances (via
 * `preview-subset-prune-worker.ts`) rather than faking background
 * execution, PLUS re-parsing the returned GLB bytes with a fresh
 * `NodeIO` to empirically confirm the pruned output is a real, smaller,
 * still-valid document -- never trusting the job's own reported counts
 * alone.
 */

import assert from "node:assert/strict";
import { test } from "node:test";

import { NodeIO } from "@gltf-transform/core";
import { ProcessingJobRunner } from "@retrostage-prep/processing-jobs";

import {
  createPreviewSubsetPruneOnlyTrustedWorkerEntrypoints,
  startPreviewSubsetPruneJob,
} from "./preview-subset-prune-job.ts";
import {
  isPreviewSubsetPruneWorkerPayload,
  isPreviewSubsetPruneWorkerResult,
} from "./preview-subset-prune-worker-protocol.ts";
import type { PreviewSubsetPruneWorkerPayload } from "./preview-subset-prune-worker-protocol.ts";

const GENEROUS_TIMEOUT_MS = 20_000;

/**
 * Two triangles' worth of positions in ONE buffer, ONE bufferView each:
 * a fixture shaped like the module's own doc-comment scenario --
 *
 *   scene
 *    +-- node 0 "NodeA" (mesh 0 "TriA")           -- top-level, unselected
 *    +-- node 1 "Group" (no mesh)
 *         +-- node 2 "NodeB" (mesh 1 "TriB")       -- selected
 *
 * so a subset selecting only node 2 must produce: node 1 kept as a
 * transform pass-through, node 0 (and its own mesh "TriA") fully removed,
 * node 2 kept exactly as-is.
 */
function buildTwoNodeHierarchyPayload(selectedNodeIndices: readonly number[]): PreviewSubsetPruneWorkerPayload {
  const triangleA = new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]);
  const triangleB = new Float32Array([0, 0, 1, 1, 0, 1, 0, 1, 1]);
  const combined = new Float32Array(triangleA.length + triangleB.length);
  combined.set(triangleA, 0);
  combined.set(triangleB, triangleA.length);
  const combinedBytes = new Uint8Array(combined.buffer, combined.byteOffset, combined.byteLength);
  const bufferUri = `data:application/octet-stream;base64,${Buffer.from(combinedBytes).toString("base64")}`;
  const byteLengthEach = triangleA.byteLength;

  const gltfJson = {
    asset: { version: "2.0" },
    scene: 0,
    scenes: [{ nodes: [0, 1] }],
    nodes: [{ mesh: 0, name: "NodeA" }, { children: [2], name: "Group" }, { mesh: 1, name: "NodeB" }],
    meshes: [
      { name: "TriA", primitives: [{ attributes: { POSITION: 0 }, mode: 4 }] },
      { name: "TriB", primitives: [{ attributes: { POSITION: 1 }, mode: 4 }] },
    ],
    accessors: [
      { bufferView: 0, byteOffset: 0, componentType: 5126, count: 3, type: "VEC3", min: [0, 0, 0], max: [1, 1, 0] },
      { bufferView: 0, byteOffset: byteLengthEach, componentType: 5126, count: 3, type: "VEC3", min: [0, 0, 1], max: [1, 1, 1] },
    ],
    bufferViews: [{ buffer: 0, byteOffset: 0, byteLength: combinedBytes.byteLength }],
    buffers: [{ uri: bufferUri, byteLength: combinedBytes.byteLength }],
  };
  return {
    format: "gltf",
    sourceGraphHash: "sha256:preview-subset-prune-job-test",
    gltfJson,
    resourceMap: { [bufferUri]: combinedBytes },
    selectedNodeIndices,
  };
}

void test("startPreviewSubsetPruneJob: selecting the nested node produces a real, smaller, re-parseable GLB with the ancestor kept as a pass-through", async () => {
  const runner = new ProcessingJobRunner(createPreviewSubsetPruneOnlyTrustedWorkerEntrypoints());
  const handle = startPreviewSubsetPruneJob({
    runner,
    payload: buildTwoNodeHierarchyPayload([2]),
    timeoutMs: GENEROUS_TIMEOUT_MS,
  });
  const outcome = await handle.outcome;
  assert.equal(outcome.state, "PRUNED");
  if (outcome.state !== "PRUNED") {
    return;
  }
  assert.equal(outcome.keptSelectedNodeCount, 1);
  assert.equal(outcome.passthroughAncestorNodeCount, 1);
  assert.equal(outcome.removedNodeCount, 1);
  assert.equal(outcome.buffersConsolidated, false, "this fixture only ever declared one buffer, so consolidation must not have run");
  assert.ok(outcome.glbBytes instanceof Uint8Array);
  assert.ok(outcome.glbBytes.byteLength > 0);

  // Empirical re-parse: never trust the job's own reported counts alone.
  const reparsed = await new NodeIO().readBinary(outcome.glbBytes);
  const root = reparsed.getRoot();
  assert.equal(root.listNodes().length, 2);
  assert.equal(root.listMeshes().length, 1);
  assert.equal(root.listMeshes()[0]?.getName(), "TriB");
  const nodeNames = root.listNodes().map((node) => node.getName());
  assert.ok(nodeNames.includes("NodeB"));
  assert.ok(nodeNames.includes("Group"));
  assert.ok(!nodeNames.includes("NodeA"));
});

/**
 * Genuinely TWO separate declared buffers -- one accessor's data in
 * each -- mirroring a standalone multi-buffer/external-resource `.gltf`
 * source (the real ~87 MB acceptance-target source's own shape; see
 * `preview-subset-prune.ts`'s own top doc comment, "GLB BUFFER
 * CONSOLIDATION"). Two independent top-level nodes, each with its own
 * mesh/accessor/bufferView/buffer, so selecting BOTH forces the pruned
 * Document to still reference more than one original `Buffer` --
 * exactly the real, material blocker (`"GLB must have 0-1 buffers."`)
 * reported against the real source before the 2026-09-22 correction:
 *
 *   scene
 *    +-- node 0 "NodeA" (mesh 0 "TriA", accessor 0 -> buffer 0)
 *    +-- node 1 "NodeB" (mesh 1 "TriB", accessor 1 -> buffer 1)
 */
function buildTwoBufferHierarchyPayload(selectedNodeIndices: readonly number[]): PreviewSubsetPruneWorkerPayload {
  const triangleA = new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]);
  const triangleB = new Float32Array([0, 0, 1, 1, 0, 1, 0, 1, 1]);
  const bytesA = new Uint8Array(triangleA.buffer, triangleA.byteOffset, triangleA.byteLength);
  const bytesB = new Uint8Array(triangleB.buffer, triangleB.byteOffset, triangleB.byteLength);
  // Plain relative filenames, exactly like a standalone .gltf's own
  // declared external-resource URIs -- resolved through the same
  // resourceMap-keyed-by-declared-URI contract this worker's .gltf
  // branch already uses for every other test in this file, never a
  // data URI (which would still trigger the same >1-buffer condition,
  // but would not mirror the real, external-resource-file source this
  // regression test exists to cover).
  const bufferUriA = "part-a.bin";
  const bufferUriB = "part-b.bin";

  const gltfJson = {
    asset: { version: "2.0" },
    scene: 0,
    scenes: [{ nodes: [0, 1] }],
    nodes: [{ mesh: 0, name: "NodeA" }, { mesh: 1, name: "NodeB" }],
    meshes: [
      { name: "TriA", primitives: [{ attributes: { POSITION: 0 }, mode: 4 }] },
      { name: "TriB", primitives: [{ attributes: { POSITION: 1 }, mode: 4 }] },
    ],
    accessors: [
      { bufferView: 0, byteOffset: 0, componentType: 5126, count: 3, type: "VEC3", min: [0, 0, 0], max: [1, 1, 0] },
      { bufferView: 1, byteOffset: 0, componentType: 5126, count: 3, type: "VEC3", min: [0, 0, 1], max: [1, 1, 1] },
    ],
    bufferViews: [
      { buffer: 0, byteOffset: 0, byteLength: bytesA.byteLength },
      { buffer: 1, byteOffset: 0, byteLength: bytesB.byteLength },
    ],
    buffers: [
      { uri: bufferUriA, byteLength: bytesA.byteLength },
      { uri: bufferUriB, byteLength: bytesB.byteLength },
    ],
  };
  return {
    format: "gltf",
    sourceGraphHash: "sha256:preview-subset-prune-job-test-multi-buffer",
    gltfJson,
    resourceMap: { [bufferUriA]: bytesA, [bufferUriB]: bytesB },
    selectedNodeIndices,
  };
}

void test(
  "startPreviewSubsetPruneJob: a genuinely multi-buffer standalone .gltf source (mirroring an external-resource source) prunes into one consolidated, valid GLB -- never throws \"GLB must have 0-1 buffers\" (2026-09-22 correction regression test)",
  async () => {
    const runner = new ProcessingJobRunner(createPreviewSubsetPruneOnlyTrustedWorkerEntrypoints());
    const handle = startPreviewSubsetPruneJob({
      runner,
      payload: buildTwoBufferHierarchyPayload([0, 1]),
      timeoutMs: GENEROUS_TIMEOUT_MS,
    });
    const outcome = await handle.outcome;
    assert.equal(outcome.state, "PRUNED", outcome.state === "PRUNED" ? "" : JSON.stringify(outcome));
    if (outcome.state !== "PRUNED") {
      return;
    }
    assert.equal(outcome.keptSelectedNodeCount, 2);
    assert.equal(outcome.passthroughAncestorNodeCount, 0);
    assert.equal(outcome.removedNodeCount, 0);
    assert.equal(outcome.buffersConsolidated, true, "two distinct original buffers survived pruning, so consolidation must have run");
    assert.ok(outcome.glbBytes instanceof Uint8Array);
    assert.ok(outcome.glbBytes.byteLength > 0);

    // Empirical re-parse: prove the consolidated GLB is not just
    // non-throwing but genuinely lossless -- both triangles' own
    // position data survive byte-for-byte, never trusting the job's
    // own reported counts/flag alone.
    const reparsed = await new NodeIO().readBinary(outcome.glbBytes);
    const root = reparsed.getRoot();
    assert.equal(root.listBuffers().length, 1, "a valid GLB always re-parses to exactly one buffer");
    assert.equal(root.listNodes().length, 2);
    const nodeNames = root.listNodes().map((node) => node.getName());
    assert.ok(nodeNames.includes("NodeA"));
    assert.ok(nodeNames.includes("NodeB"));
    const accessorsByMeshName = new Map(
      root.listMeshes().map((mesh) => {
        const primitive = mesh.listPrimitives()[0];
        return [mesh.getName(), primitive?.getAttribute("POSITION") ?? null] as const;
      }),
    );
    const triAArray = Array.from(accessorsByMeshName.get("TriA")?.getArray() ?? []);
    const triBArray = Array.from(accessorsByMeshName.get("TriB")?.getArray() ?? []);
    assert.deepEqual(triAArray, [0, 0, 0, 1, 0, 0, 0, 1, 0], "NodeA's own triangle position data must survive byte-for-byte through consolidation");
    assert.deepEqual(triBArray, [0, 0, 1, 1, 0, 1, 0, 1, 1], "NodeB's own triangle position data must survive byte-for-byte through consolidation");
  },
);

void test("startPreviewSubsetPruneJob: an empty selection produces a valid, empty GLB", async () => {
  const runner = new ProcessingJobRunner(createPreviewSubsetPruneOnlyTrustedWorkerEntrypoints());
  const handle = startPreviewSubsetPruneJob({
    runner,
    payload: buildTwoNodeHierarchyPayload([]),
    timeoutMs: GENEROUS_TIMEOUT_MS,
  });
  const outcome = await handle.outcome;
  assert.equal(outcome.state, "PRUNED");
  if (outcome.state !== "PRUNED") {
    return;
  }
  assert.equal(outcome.keptSelectedNodeCount, 0);
  assert.equal(outcome.passthroughAncestorNodeCount, 0);
  assert.equal(outcome.removedNodeCount, 3);
  const reparsed = await new NodeIO().readBinary(outcome.glbBytes);
  assert.equal(reparsed.getRoot().listNodes().length, 0);
  assert.equal(reparsed.getRoot().listMeshes().length, 0);
});

void test("startPreviewSubsetPruneJob: selecting an out-of-range index behaves exactly like selecting nothing (ignored, never a crash)", async () => {
  const runner = new ProcessingJobRunner(createPreviewSubsetPruneOnlyTrustedWorkerEntrypoints());
  const handle = startPreviewSubsetPruneJob({
    runner,
    payload: buildTwoNodeHierarchyPayload([999]),
    timeoutMs: GENEROUS_TIMEOUT_MS,
  });
  const outcome = await handle.outcome;
  assert.equal(outcome.state, "PRUNED");
  if (outcome.state === "PRUNED") {
    assert.equal(outcome.keptSelectedNodeCount, 0);
  }
});

void test("startPreviewSubsetPruneJob: a source requiring an unadmitted extension fails visibly as BLOCKED_MISSING_REQUIRED_EXTENSION", async () => {
  const runner = new ProcessingJobRunner(createPreviewSubsetPruneOnlyTrustedWorkerEntrypoints());
  const gltfJson = {
    asset: { version: "2.0" },
    extensionsUsed: ["RSP_TEST_NONEXISTENT_EXTENSION"],
    extensionsRequired: ["RSP_TEST_NONEXISTENT_EXTENSION"],
  };
  const handle = startPreviewSubsetPruneJob({
    runner,
    payload: { format: "gltf", sourceGraphHash: "sha256:ext-required", gltfJson, resourceMap: {}, selectedNodeIndices: [] },
    timeoutMs: GENEROUS_TIMEOUT_MS,
  });
  const outcome = await handle.outcome;
  assert.equal(outcome.state, "BLOCKED_MISSING_REQUIRED_EXTENSION");
  if (outcome.state === "BLOCKED_MISSING_REQUIRED_EXTENSION") {
    assert.equal(outcome.extensionName, "RSP_TEST_NONEXISTENT_EXTENSION");
  }
});

void test("startPreviewSubsetPruneJob: malformed GLB bytes resolve READ_FAILED, never a thrown exception", async () => {
  const runner = new ProcessingJobRunner(createPreviewSubsetPruneOnlyTrustedWorkerEntrypoints());
  const handle = startPreviewSubsetPruneJob({
    runner,
    payload: {
      format: "glb",
      sourceGraphHash: "sha256:malformed",
      glbBytes: new TextEncoder().encode("not a real glb, definitely not"),
      gltfJson: { asset: { version: "2.0" } },
      selectedNodeIndices: [],
    },
    timeoutMs: GENEROUS_TIMEOUT_MS,
  });
  const outcome = await handle.outcome;
  assert.equal(outcome.state, "READ_FAILED");
});

void test("startPreviewSubsetPruneJob: an extremely short timeout produces TIMED_OUT, never a hang", async () => {
  const runner = new ProcessingJobRunner(createPreviewSubsetPruneOnlyTrustedWorkerEntrypoints());
  const handle = startPreviewSubsetPruneJob({ runner, payload: buildTwoNodeHierarchyPayload([2]), timeoutMs: 1 });
  const outcome = await handle.outcome;
  assert.equal(outcome.state, "TIMED_OUT");
});

void test("startPreviewSubsetPruneJob: cancelling immediately after start resolves CANCELLED", async () => {
  const runner = new ProcessingJobRunner(createPreviewSubsetPruneOnlyTrustedWorkerEntrypoints());
  const handle = startPreviewSubsetPruneJob({ runner, payload: buildTwoNodeHierarchyPayload([2]), timeoutMs: GENEROUS_TIMEOUT_MS });
  handle.cancel();
  const outcome = await handle.outcome;
  assert.equal(outcome.state, "CANCELLED");
});

void test("isPreviewSubsetPruneWorkerPayload: accepts a well-formed .gltf payload and rejects a negative/non-integer node index", () => {
  const payload = buildTwoNodeHierarchyPayload([0, 2]);
  assert.equal(isPreviewSubsetPruneWorkerPayload(payload), true);
  assert.equal(isPreviewSubsetPruneWorkerPayload({ ...payload, selectedNodeIndices: [-1] }), false);
  assert.equal(isPreviewSubsetPruneWorkerPayload({ ...payload, selectedNodeIndices: [1.5] }), false);
  assert.equal(isPreviewSubsetPruneWorkerPayload({ ...payload, selectedNodeIndices: "0,2" }), false);
  assert.equal(isPreviewSubsetPruneWorkerPayload({ ...payload, sourceGraphHash: "" }), false);
  assert.equal(isPreviewSubsetPruneWorkerPayload(null), false);
});

void test("isPreviewSubsetPruneWorkerResult: accepts every real outcome shape and rejects a malformed PRUNED result", () => {
  assert.equal(
    isPreviewSubsetPruneWorkerResult({
      outcome: "PRUNED",
      glbBytes: new Uint8Array([1, 2, 3]),
      keptSelectedNodeCount: 1,
      passthroughAncestorNodeCount: 0,
      removedNodeCount: 0,
      buffersConsolidated: false,
    }),
    true,
  );
  assert.equal(
    isPreviewSubsetPruneWorkerResult({ outcome: "PRUNED", glbBytes: [1, 2, 3], keptSelectedNodeCount: 1, passthroughAncestorNodeCount: 0, removedNodeCount: 0, buffersConsolidated: false }),
    false,
  );
  assert.equal(
    isPreviewSubsetPruneWorkerResult({
      outcome: "PRUNED",
      glbBytes: new Uint8Array([1, 2, 3]),
      keptSelectedNodeCount: 1,
      passthroughAncestorNodeCount: 0,
      removedNodeCount: 0,
    }),
    false,
    "a PRUNED result missing buffersConsolidated is rejected, not silently accepted",
  );
  assert.equal(isPreviewSubsetPruneWorkerResult({ outcome: "BLOCKED_MISSING_REQUIRED_EXTENSION", extensionName: "X" }), true);
  assert.equal(isPreviewSubsetPruneWorkerResult({ outcome: "READ_FAILED", reason: "bad bytes" }), true);
  assert.equal(isPreviewSubsetPruneWorkerResult({ outcome: "SOMETHING_ELSE" }), false);
});
