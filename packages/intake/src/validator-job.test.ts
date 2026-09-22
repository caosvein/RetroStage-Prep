/**
 * RSP-5 prompt §16: real worker-thread tests for the Khronos glTF
 * Validator job adapter. Like `@retrostage-prep/processing-jobs`'s own
 * runner.test.ts, these spawn genuine `node:worker_threads` Worker
 * instances (via validator-worker.ts) rather than faking background
 * execution -- gltf-validator is a real, reasonably heavy (Dart-compiled)
 * dependency, so timeouts here are generous.
 */

import assert from "node:assert/strict";
import { test } from "node:test";

import { ProcessingJobRunner, createTrustedWorkerEntrypoints } from "@retrostage-prep/processing-jobs";

import { GLTF_VALIDATOR_WORKER_ENTRYPOINT, createIntakeTrustedWorkerEntrypoints, startGltfValidatorJob } from "./index.ts";

function buildGlbBytes(jsonObj: unknown): Buffer {
  const jsonBytesRaw = Buffer.from(JSON.stringify(jsonObj), "utf8");
  const pad = (4 - (jsonBytesRaw.length % 4)) % 4;
  const jsonBytes = Buffer.concat([jsonBytesRaw, Buffer.alloc(pad, 0x20)]);
  const totalLength = 12 + 8 + jsonBytes.length;
  const header = Buffer.alloc(12);
  header.writeUInt32LE(0x46546c67, 0);
  header.writeUInt32LE(2, 4);
  header.writeUInt32LE(totalLength, 8);
  const chunkHeader = Buffer.alloc(8);
  chunkHeader.writeUInt32LE(jsonBytes.length, 0);
  chunkHeader.writeUInt32LE(0x4e4f534a, 4);
  return Buffer.concat([header, chunkHeader, jsonBytes]);
}

const MINIMAL_GLTF_JSON = { asset: { version: "2.0" } };
const GENEROUS_TIMEOUT_MS = 20_000;

void test("startGltfValidatorJob: a minimal valid GLB produces a SUCCEEDED outcome with a diagnostics array", async () => {
  const runner = new ProcessingJobRunner(createIntakeTrustedWorkerEntrypoints());
  const handle = startGltfValidatorJob({
    runner,
    rootBytes: buildGlbBytes(MINIMAL_GLTF_JSON),
    format: "glb",
    uri: "sample.glb",
    resourceMap: {},
    timeoutMs: GENEROUS_TIMEOUT_MS,
  });
  const outcome = await handle.outcome;
  assert.equal(outcome.state, "SUCCEEDED");
  if (outcome.state === "SUCCEEDED") {
    assert.ok(Array.isArray(outcome.diagnostics));
  }
});

void test("startGltfValidatorJob: malformed root bytes still resolve SUCCEEDED with at least one error diagnostic, never a thrown exception", async () => {
  const runner = new ProcessingJobRunner(createIntakeTrustedWorkerEntrypoints());
  const handle = startGltfValidatorJob({
    runner,
    rootBytes: Buffer.from("not a real glb, definitely not"),
    format: "glb",
    uri: "broken.glb",
    resourceMap: {},
    timeoutMs: GENEROUS_TIMEOUT_MS,
  });
  const outcome = await handle.outcome;
  assert.equal(outcome.state, "SUCCEEDED");
  if (outcome.state === "SUCCEEDED") {
    assert.ok(outcome.diagnostics.some((d) => d.diagnostic.severity === "error"));
  }
});

void test("startGltfValidatorJob: a glTF referencing an external buffer absent from the governed resource map fails visibly with an error diagnostic, never a silent fetch", async () => {
  const runner = new ProcessingJobRunner(createIntakeTrustedWorkerEntrypoints());
  const gltfJson = { asset: { version: "2.0" }, buffers: [{ uri: "missing.bin", byteLength: 4 }] };
  const handle = startGltfValidatorJob({
    runner,
    rootBytes: Buffer.from(JSON.stringify(gltfJson), "utf8"),
    format: "gltf",
    uri: "sample.gltf",
    resourceMap: {},
    timeoutMs: GENEROUS_TIMEOUT_MS,
  });
  const outcome = await handle.outcome;
  assert.equal(outcome.state, "SUCCEEDED");
  if (outcome.state === "SUCCEEDED") {
    assert.ok(outcome.diagnostics.some((d) => d.diagnostic.severity === "error"));
  }
});

void test("startGltfValidatorJob: a base64 data: buffer resolves without needing an external resourceMap entry", async () => {
  const runner = new ProcessingJobRunner(createIntakeTrustedWorkerEntrypoints());
  const payload = Buffer.from([1, 2, 3, 4]).toString("base64");
  const gltfJson = {
    asset: { version: "2.0" },
    buffers: [{ uri: `data:application/octet-stream;base64,${payload}`, byteLength: 4 }],
  };
  const handle = startGltfValidatorJob({
    runner,
    rootBytes: Buffer.from(JSON.stringify(gltfJson), "utf8"),
    format: "gltf",
    uri: "sample.gltf",
    resourceMap: {},
    timeoutMs: GENEROUS_TIMEOUT_MS,
  });
  const outcome = await handle.outcome;
  assert.equal(outcome.state, "SUCCEEDED");
});

void test("startGltfValidatorJob: a genuine worker-thread crash (not a validateBytes() rejection) normalizes to a real FAILED outcome, never SUCCEEDED-with-diagnostic and never a hang -- CORR1's validator-admission-gate correction (2026-09-19) treats FAILED and TIMED_OUT identically (see intake-inspection-candidate.ts's own gate), so this closes a pre-existing gap: nothing in this file previously exercised FAILED at all. Real worker content (malformed/hostile glTF bytes) can never reach FAILED here -- validator-worker.ts's own try/catch always folds a validateBytes() rejection into SUCCEEDED+VALIDATOR_REJECTED instead (see the 'malformed root bytes' test above) -- so FAILED is only reachable via a genuine worker-infrastructure fault. This drives one with a deliberately-throwing worker fixture bound to the real 'gltf-validator' entrypoint name, the same technique @retrostage-prep/processing-jobs' own runner.test.ts (RSP-2D #12) uses for the identical scenario -- a real worker thread really crashes here, nothing is mocked", async () => {
  const runner = new ProcessingJobRunner(
    createTrustedWorkerEntrypoints({
      [GLTF_VALIDATOR_WORKER_ENTRYPOINT]: new URL("./test-fixtures/throwing-validator-worker.ts", import.meta.url),
    }),
  );
  const handle = startGltfValidatorJob({
    runner,
    rootBytes: buildGlbBytes(MINIMAL_GLTF_JSON),
    format: "glb",
    uri: "sample.glb",
    resourceMap: {},
    timeoutMs: GENEROUS_TIMEOUT_MS,
  });
  const outcome = await handle.outcome;
  assert.equal(outcome.state, "FAILED");
  if (outcome.state === "FAILED") {
    assert.equal(outcome.failure.code, "WORKER_ERROR");
  }
});

void test("startGltfValidatorJob: an extremely short timeout produces TIMED_OUT, never a hang", async () => {
  const runner = new ProcessingJobRunner(createIntakeTrustedWorkerEntrypoints());
  const handle = startGltfValidatorJob({
    runner,
    rootBytes: buildGlbBytes(MINIMAL_GLTF_JSON),
    format: "glb",
    uri: "sample.glb",
    resourceMap: {},
    timeoutMs: 1,
  });
  const outcome = await handle.outcome;
  assert.equal(outcome.state, "TIMED_OUT");
});

void test("startGltfValidatorJob: cancelling immediately after start resolves CANCELLED", async () => {
  const runner = new ProcessingJobRunner(createIntakeTrustedWorkerEntrypoints());
  const handle = startGltfValidatorJob({
    runner,
    rootBytes: buildGlbBytes(MINIMAL_GLTF_JSON),
    format: "glb",
    uri: "sample.glb",
    resourceMap: {},
    timeoutMs: GENEROUS_TIMEOUT_MS,
  });
  handle.cancel();
  const outcome = await handle.outcome;
  assert.equal(outcome.state, "CANCELLED");
});

void test("createIntakeTrustedWorkerEntrypoints: registers exactly the gltf-validator entrypoint as a local file: URL", () => {
  const entrypoints = createIntakeTrustedWorkerEntrypoints();
  assert.ok(Object.hasOwn(entrypoints, "gltf-validator"));
  const href = (entrypoints as unknown as Record<string, string>)["gltf-validator"];
  assert.ok(href?.startsWith("file://"));
});
