/**
 * RSP-5 prompt §6 step 7: real end-to-end tests for
 * `startIntakeInspectionCandidate`, the single governed orchestration
 * entry point tying preflight, resource-graph resolution, both worker
 * jobs, and assembly together. No stage is mocked -- these spawn genuine
 * worker threads and read genuine temp-directory fixtures, exactly like
 * `gltf-transform-job.test.ts` and `inspection-assembly.test.ts`.
 *
 * CORR1 blockers #1/#2 (2026-09-18): an unsupported/unknown/
 * decoder-dependent REQUIRED extension now fails the whole candidate
 * `BLOCKED_PREFLIGHT` (never `INSPECTED`) -- see the tests below with
 * "CORR1 blocker" in their own names, each proving zero validator/
 * glTF-Transform invocation via the same `onWorkerJobStart` hook
 * `unsafe-reference-blocking.test.ts` already established the pattern
 * for.
 *
 * CORR1's KHR_texture_transform promotion (2026-09-18): the extension is
 * now SUPPORTED and registered, so a source that declares it required no
 * longer hits the `BLOCKED_PREFLIGHT` path the tests above prove for a
 * genuinely unsupported extension -- see the "declared required now
 * reaches INSPECTED" test below (real end-to-end proof, not only the
 * package-level `extension-capability.test.ts` coverage).
 *
 * CORR1's candidate-terminal-semantics correction (2026-09-18, supersedes
 * blocker #5's design): a glTF-Transform-side job-level failure
 * (`FAILED`/`TIMED_OUT`/`READ_FAILED`/`BLOCKED_MISSING_REQUIRED_EXTENSION`/
 * `MALFORMED_WORKER_RESULT`) no longer resolves this candidate `INSPECTED`
 * with only a nested `structuralInspectionComplete: false` flag as the
 * "not fully successful" signal -- it resolves the new, explicit
 * `state: "INSPECTION_JOB_UNSUCCESSFUL"` outcome instead (see
 * `intake-inspection-candidate.ts`'s own doc comment). The
 * previously-INSPECTED "extremely short glTF-Transform timeout" test
 * below still asserts this state directly.
 *
 * CORR1's validator-admission-gate correction (2026-09-19, a SECURITY-
 * ORDER fix): glTF-Transform must never receive a source's bytes until
 * the Khronos Validator job has both reached `SUCCEEDED` AND produced a
 * normalized report with zero blocking `"error"`-severity diagnostics --
 * see `intake-inspection-candidate.ts`'s own doc comment
 * ("CORR1's validator-admission-gate correction") for the full rationale.
 * This SUPERSEDES the OLDER design the "an extremely short validator
 * timeout also resolves INSPECTION_JOB_UNSUCCESSFUL... the glTF-Transform
 * job... still contributes its real evidence to partialResult" test used
 * to prove: that older test asserted glTF-Transform ran (and
 * successfully contributed evidence) even after the validator had
 * already timed out, purely to "gather maximum evidence" -- exactly the
 * unconditional ordering this correction fixes. That test is REPLACED
 * below by one proving the opposite: a validator timeout now blocks the
 * whole candidate `BLOCKED_VALIDATION`, with a proven ZERO glTF-Transform
 * invocations (`onWorkerJobStart` never fires `"gltf-transform"`). New
 * sibling tests below cover every other branch this correction
 * introduces: a validator report containing blocking ERROR diagnostics
 * (zero glTF-Transform invocation, and no "recoverable class" is ever
 * invented to let it continue), a warning/info-only validator report
 * (glTF-Transform still runs, per the existing deterministic warning
 * policy), and a subsequent safe source still reaching `INSPECTED` after
 * each blocking scenario (proving no leaked state/crash). A genuine
 * validator-job-level `FAILED` outcome (as opposed to `TIMED_OUT`) is
 * deliberately NOT re-proven at this candidate level: this module's own
 * gate (`if (validatorOutcome.state !== "SUCCEEDED")`) is a single,
 * unconditional branch that does not distinguish which non-`SUCCEEDED`
 * state occurred (`ValidationBlockReason`'s own
 * `jobOutcomeState: "FAILED" | "TIMED_OUT"` shape makes this explicit) --
 * the `TIMED_OUT` test below is real, structural proof of that exact
 * shared branch. `FAILED` itself is proven separately, and just as
 * genuinely (a real worker-thread crash, never mocked), in
 * `validator-job.test.ts`, which is the only place in this codebase
 * `FAILED` can be driven by real content at all: `validator-worker.ts`'s
 * own try/catch already folds every `validateBytes()` rejection into
 * `SUCCEEDED` with an error diagnostic (see that module's own doc
 * comment), so a genuine job-level `FAILED` is reachable only via an
 * actual worker-infrastructure fault (a crash), never via any glTF
 * fixture content this candidate-level test file could construct.
 */

import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";

import { startIntakeInspectionCandidate } from "./index.ts";

const GENEROUS_TIMEOUT_MS = 20_000;

void test("CORR2: GLB external image resolves, participates in identity, and preserves texture sharing", () => withTempDir(async (dir) => {
  const image = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=", "base64");
  await writeFile(join(dir, "pixel.png"), image);
  const root = join(dir, "source.glb");
  await writeFile(root, buildGlbBytes({ asset: { version: "2.0" }, images: [{ uri: "pixel.png" }], textures: [{ source: 0 }, { source: 0 }] }));
  const first = await startIntakeInspectionCandidate({ rootFilePath: root }).outcome;
  assert.equal(first.state, "INSPECTED", JSON.stringify(first));
  if (first.state !== "INSPECTED") return;
  assert.equal(first.result.images.length, 1);
  assert.equal(first.result.textures.length, 2);
  assert.equal(first.result.structuralInspectionComplete, true);
  assert.deepEqual(first.result.textures[0]?.imageId, first.result.images[0]?.imageId);
  assert.deepEqual(first.result.textures[1]?.imageId, first.result.images[0]?.imageId);
  assert.equal(first.result.resourceBudget.counts.resolvedResourceCount.value, 2);
  assert.ok(Object.isFrozen(first.result.textures[0]));
  // PNG trailing bytes are not consulted by structural inventory but are source identity.
  await writeFile(join(dir, "pixel.png"), Buffer.concat([image, Buffer.from([0])]));
  const second = await startIntakeInspectionCandidate({ rootFilePath: root }).outcome;
  assert.equal(second.state, "INSPECTED", JSON.stringify(second));
  if (second.state === "INSPECTED") assert.notEqual(first.result.sourceGraphHash, second.result.sourceGraphHash);
}));

void test("CORR2: missing GLB image and unsafe GLB reference stop before either worker", () => withTempDir(async (dir) => {
  const root = join(dir, "source.glb");
  for (const [uri, expected] of [["missing.png", "BLOCKED_RESOURCE_GRAPH"], ["../outside.png", "BLOCKED_UNSAFE_REFERENCE"]] as const) {
    await writeFile(root, buildGlbBytes({ asset: { version: "2.0" }, images: [{ uri }] }));
    const jobs: string[] = [];
    const outcome = await startIntakeInspectionCandidate({ rootFilePath: root, onWorkerJobStart: (job) => jobs.push(job) }).outcome;
    assert.equal(outcome.state, expected);
    assert.deepEqual(jobs, []);
  }
}));

void test("CORR2: a sparse accessor with huge declared decoded size is blocked before workers", () => withTempDir(async (dir) => {
  const root = join(dir, "source.gltf");
  await writeFile(root, JSON.stringify({ asset: { version: "2.0" }, accessors: [{ componentType: 5126, count: 100_000_000, type: "VEC3" }] }));
  const jobs: string[] = [];
  const outcome = await startIntakeInspectionCandidate({ rootFilePath: root, onWorkerJobStart: (job) => jobs.push(job) }).outcome;
  assert.equal(outcome.state, "BLOCKED_PREFLIGHT");
  if (outcome.state === "BLOCKED_PREFLIGHT") assert.equal(outcome.preflightKind, "BLOCKED_RESOURCE_BUDGET");
  assert.deepEqual(jobs, []);
}));

void test("RSP-5 correction \u00a73: a GLB with a real bufferView-embedded PNG image reaches INSPECTED with real, non-UNKNOWN_OR_UNSAFE texture-cost/working-set confidence -- regression coverage for the confirmed CORR2 producer/consumer mismatch (inspection-assembly.ts previously tagged aggregateTexturePixelCount/estimatedPreviewWorkingSetBytes UNKNOWN_OR_UNSAFE unconditionally, regardless of content, which made preview-babylon's checkPreviewResourceBudget refuse every real-world import via REFUSED_UNSAFE_RESOURCE_METADATA)", () =>
  withTempDir(async (dir) => {
    const pngBytes = Buffer.from(
      "iVBORw0KGgoAAAANSUhEUgAAAAQAAAADCAIAAAA7ljmRAAAAGklEQVR4nGPkZmdQZZCFIBYGU1kGBihC4QAALcACNPwPvCEAAAAASUVORK5CYII=",
      "base64",
    );
    const positions = new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]);
    const geomBytes = Buffer.from(positions.buffer, positions.byteOffset, positions.byteLength);
    const uvs = new Float32Array([0, 0, 1, 0, 0, 1]);
    const uvBytes = Buffer.from(uvs.buffer, uvs.byteOffset, uvs.byteLength);
    const uvByteOffset = geomBytes.length;
    const imageByteOffset = uvByteOffset + uvBytes.length;
    const binPayload = Buffer.concat([geomBytes, uvBytes, pngBytes]);
    const binPad = (4 - (binPayload.length % 4)) % 4;
    const binPadded = Buffer.concat([binPayload, Buffer.alloc(binPad, 0)]);

    const json = {
      asset: { version: "2.0" },
      scene: 0,
      scenes: [{ nodes: [0] }],
      nodes: [{ mesh: 0 }],
      meshes: [{ primitives: [{ attributes: { POSITION: 0, TEXCOORD_0: 1 }, mode: 4, material: 0 }] }],
      accessors: [
        { bufferView: 0, componentType: 5126, count: 3, type: "VEC3", min: [0, 0, 0], max: [1, 1, 0] },
        { bufferView: 1, componentType: 5126, count: 3, type: "VEC2", min: [0, 0], max: [1, 1] },
      ],
      bufferViews: [
        { buffer: 0, byteOffset: 0, byteLength: geomBytes.length },
        { buffer: 0, byteOffset: uvByteOffset, byteLength: uvBytes.length },
        { buffer: 0, byteOffset: imageByteOffset, byteLength: pngBytes.length },
      ],
      buffers: [{ byteLength: binPayload.length }],
      images: [{ bufferView: 2, mimeType: "image/png" }],
      textures: [{ source: 0 }],
      materials: [{ pbrMetallicRoughness: { baseColorTexture: { index: 0 } } }],
    };

    const container = buildGlbBytes(json);
    const binHeader = Buffer.alloc(8);
    binHeader.writeUInt32LE(binPadded.length, 0);
    binHeader.writeUInt32LE(0x004e4942, 4);
    const bytes = Buffer.concat([container, binHeader, binPadded]);
    bytes.writeUInt32LE(bytes.length, 8);

    const root = join(dir, "textured.glb");
    await writeFile(root, bytes);

    const outcome = await startIntakeInspectionCandidate({
      rootFilePath: root,
      validatorTimeoutMs: GENEROUS_TIMEOUT_MS,
      gltfTransformTimeoutMs: GENEROUS_TIMEOUT_MS,
    }).outcome;
    assert.equal(outcome.state, "INSPECTED", JSON.stringify(outcome));
    if (outcome.state !== "INSPECTED") return;

    assert.equal(outcome.result.images.length, 1);
    assert.deepEqual(outcome.result.images[0]?.dimensions?.value, { width: 4, height: 3 });
    assert.equal(outcome.result.images[0]?.dimensions?.confidence, "HEADER_DERIVED");
    assert.equal(outcome.result.images[0]?.hasAlpha?.value, false);

    const textureCost = outcome.result.resourceBudget.textureCost.aggregateTexturePixelCount;
    assert.notEqual(textureCost.confidence, "UNKNOWN_OR_UNSAFE");
    assert.equal(textureCost.value, 12);

    const previewWorkingSet = outcome.result.resourceBudget.workingSet.estimatedPreviewWorkingSetBytes;
    assert.notEqual(previewWorkingSet.confidence, "UNKNOWN_OR_UNSAFE");
    assert.ok(previewWorkingSet.value > 0);

    const inspectionWorkingSet = outcome.result.resourceBudget.workingSet.estimatedInspectionWorkingSetBytes;
    assert.notEqual(inspectionWorkingSet.confidence, "UNKNOWN_OR_UNSAFE");
  }));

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

void test("CORR2: GLB BIN geometry is mapped without rewriting source bytes", () => withTempDir(async (dir) => {
  const json = oneTriangleGltfJsonWithExternalBuffer("unused.bin");
  json.buffers = [{ byteLength: 36 }];
  const container = buildGlbBytes(json);
  const floats = new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]);
  const binHeader = Buffer.alloc(8);
  binHeader.writeUInt32LE(36, 0);
  binHeader.writeUInt32LE(0x004e4942, 4);
  const bytes = Buffer.concat([container, binHeader, Buffer.from(floats.buffer)]);
  bytes.writeUInt32LE(bytes.length, 8);
  const root = join(dir, "embedded.glb");
  await writeFile(root, bytes);
  const outcome = await startIntakeInspectionCandidate({ rootFilePath: root }).outcome;
  assert.equal(outcome.state, "INSPECTED", JSON.stringify(outcome));
  if (outcome.state === "INSPECTED") assert.equal(outcome.result.resourceBudget.geometry.triangleCount.value, 1);
  assert.deepEqual(await readFile(root), bytes);
}));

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

function oneTriangleGltfJsonEmbedded(): Record<string, unknown> {
  const floats = new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]);
  const bytes = new Uint8Array(floats.buffer, floats.byteOffset, floats.byteLength);
  const uri = `data:application/octet-stream;base64,${Buffer.from(bytes).toString("base64")}`;
  return {
    asset: { version: "2.0" },
    scene: 0,
    scenes: [{ nodes: [0] }],
    nodes: [{ mesh: 0 }],
    meshes: [{ primitives: [{ attributes: { POSITION: 0 }, mode: 4 }] }],
    accessors: [{ bufferView: 0, componentType: 5126, count: 3, type: "VEC3", min: [0, 0, 0], max: [1, 1, 0] }],
    bufferViews: [{ buffer: 0, byteOffset: 0, byteLength: bytes.byteLength }],
    buffers: [{ uri, byteLength: bytes.byteLength }],
  };
}

async function withTempDir<T>(fn: (dir: string) => Promise<T>): Promise<T> {
  const dir = await mkdtemp(join(tmpdir(), "rsp5-intake-candidate-test-"));
  try {
    return await fn(dir);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

void test("startIntakeInspectionCandidate: a standalone .gltf with a real external buffer reaches INSPECTED with a fully populated InspectionResult", () =>
  withTempDir(async (dir) => {
    const floats = new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]);
    await writeFile(join(dir, "geom.bin"), Buffer.from(floats.buffer, floats.byteOffset, floats.byteLength));
    const rootPath = join(dir, "sample.gltf");
    await writeFile(rootPath, JSON.stringify(oneTriangleGltfJsonWithExternalBuffer("geom.bin")), "utf8");

    const handle = startIntakeInspectionCandidate({
      rootFilePath: rootPath,
      validatorTimeoutMs: GENEROUS_TIMEOUT_MS,
      gltfTransformTimeoutMs: GENEROUS_TIMEOUT_MS,
    });
    const outcome = await handle.outcome;
    assert.equal(outcome.state, "INSPECTED");
    if (outcome.state === "INSPECTED") {
      assert.equal(outcome.result.meshes.length, 1);
      assert.equal(outcome.result.sceneGraph.nodes.length, 1);
      assert.equal(outcome.result.resources.length, 1);
      assert.equal(outcome.result.resources[0]?.status, "RESOLVED");
      assert.equal(outcome.result.resourceBudget.geometry.vertexCount.confidence, "VALIDATED");
      // CORR1 blocker #5: a real projection was assembled.
      assert.equal(outcome.result.structuralInspectionComplete, true);
    }
  }));

void test("startIntakeInspectionCandidate: RSP-5 closure §5 -- a real multi-resource standalone .gltf (external .bin buffer AND external texture file together) reaches INSPECTED with both resources resolved", () =>
  withTempDir(async (dir) => {
    // Deliberately combines BOTH external-resource kinds intake-inspection-candidate.test.ts
    // otherwise proves separately (a GLB with an external image above, and a
    // standalone .gltf with an external buffer below) in ONE standalone .gltf
    // root, since neither of those existing tests alone proves a source can
    // declare an external .bin buffer and an external texture file at the
    // same time and have resolveGltfResourceGraph resolve both correctly.
    const positions = new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]);
    const uvs = new Float32Array([0, 0, 1, 0, 0, 1]);
    const geomBytes = Buffer.concat([
      Buffer.from(positions.buffer, positions.byteOffset, positions.byteLength),
      Buffer.from(uvs.buffer, uvs.byteOffset, uvs.byteLength),
    ]);
    await writeFile(join(dir, "geom.bin"), geomBytes);
    const image = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=", "base64");
    await writeFile(join(dir, "pixel.png"), image);
    const gltfJson: Record<string, unknown> = {
      asset: { version: "2.0" },
      scene: 0,
      scenes: [{ nodes: [0] }],
      nodes: [{ mesh: 0 }],
      meshes: [{ primitives: [{ attributes: { POSITION: 0, TEXCOORD_0: 1 }, mode: 4, material: 0 }] }],
      materials: [{ pbrMetallicRoughness: { baseColorTexture: { index: 0 } } }],
      textures: [{ source: 0 }],
      images: [{ uri: "pixel.png" }],
      accessors: [
        { bufferView: 0, componentType: 5126, count: 3, type: "VEC3", min: [0, 0, 0], max: [1, 1, 0] },
        { bufferView: 1, componentType: 5126, count: 3, type: "VEC2", min: [0, 0], max: [1, 1] },
      ],
      bufferViews: [
        { buffer: 0, byteOffset: 0, byteLength: 36 },
        { buffer: 0, byteOffset: 36, byteLength: 24 },
      ],
      buffers: [{ uri: "geom.bin", byteLength: geomBytes.byteLength }],
    };
    const rootPath = join(dir, "sample.gltf");
    await writeFile(rootPath, JSON.stringify(gltfJson), "utf8");

    const outcome = await startIntakeInspectionCandidate({
      rootFilePath: rootPath,
      validatorTimeoutMs: GENEROUS_TIMEOUT_MS,
      gltfTransformTimeoutMs: GENEROUS_TIMEOUT_MS,
    }).outcome;
    assert.equal(outcome.state, "INSPECTED", JSON.stringify(outcome));
    if (outcome.state !== "INSPECTED") return;
    assert.equal(outcome.result.meshes.length, 1);
    assert.equal(outcome.result.images.length, 1);
    assert.equal(outcome.result.textures.length, 1);
    // One declared buffer position (geom.bin, referenced by two
    // bufferViews -- POSITION and TEXCOORD_0) AND one declared image
    // position (pixel.png) -- both external-resource kinds resolved
    // together, not just one.
    assert.equal(outcome.result.resources.length, 2);
    assert.deepEqual(outcome.result.resources.map((entry) => entry.role).sort(), ["BUFFER", "IMAGE"]);
    assert.ok(outcome.result.resources.every((entry) => entry.status === "RESOLVED"));
    assert.equal(outcome.result.structuralInspectionComplete, true);
  }));

void test("startIntakeInspectionCandidate: CORR1-D -- the root file and its external buffer are byte-identical before and after a full INSPECTED run (no source-byte mutation)", () =>
  withTempDir(async (dir) => {
    const floats = new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]);
    const bufferPath = join(dir, "geom.bin");
    await writeFile(bufferPath, Buffer.from(floats.buffer, floats.byteOffset, floats.byteLength));
    const rootPath = join(dir, "sample.gltf");
    await writeFile(rootPath, JSON.stringify(oneTriangleGltfJsonWithExternalBuffer("geom.bin")), "utf8");

    const rootBytesBefore = await readFile(rootPath);
    const bufferBytesBefore = await readFile(bufferPath);
    const rootStatBefore = await stat(rootPath);
    const bufferStatBefore = await stat(bufferPath);

    const handle = startIntakeInspectionCandidate({
      rootFilePath: rootPath,
      validatorTimeoutMs: GENEROUS_TIMEOUT_MS,
      gltfTransformTimeoutMs: GENEROUS_TIMEOUT_MS,
    });
    const outcome = await handle.outcome;
    assert.equal(outcome.state, "INSPECTED");

    const rootBytesAfter = await readFile(rootPath);
    const bufferBytesAfter = await readFile(bufferPath);
    const rootStatAfter = await stat(rootPath);
    const bufferStatAfter = await stat(bufferPath);

    assert.ok(rootBytesBefore.equals(rootBytesAfter), "root .gltf bytes must be byte-identical after inspection");
    assert.ok(bufferBytesBefore.equals(bufferBytesAfter), "external buffer bytes must be byte-identical after inspection");
    assert.equal(rootStatBefore.size, rootStatAfter.size, "root file size must be unchanged");
    assert.equal(bufferStatBefore.size, bufferStatAfter.size, "external buffer size must be unchanged");
    assert.equal(rootStatBefore.mtimeMs, rootStatAfter.mtimeMs, "root file mtime must be unchanged (never reopened for write)");
    assert.equal(bufferStatBefore.mtimeMs, bufferStatAfter.mtimeMs, "external buffer mtime must be unchanged (never reopened for write)");
  }));

void test("startIntakeInspectionCandidate: a minimal GLB source reaches INSPECTED", () =>
  withTempDir(async (dir) => {
    const glbPath = join(dir, "sample.glb");
    await writeFile(glbPath, buildGlbBytes(oneTriangleGltfJsonEmbedded()));

    const handle = startIntakeInspectionCandidate({
      rootFilePath: glbPath,
      validatorTimeoutMs: GENEROUS_TIMEOUT_MS,
      gltfTransformTimeoutMs: GENEROUS_TIMEOUT_MS,
    });
    const outcome = await handle.outcome;
    assert.equal(outcome.state, "INSPECTED");
    if (outcome.state === "INSPECTED") {
      assert.equal(outcome.result.containerEvidence.detectedFormat, "GLB");
      assert.equal(outcome.result.meshes.length, 1);
      // CORR1 blocker #5: a real projection was assembled.
      assert.equal(outcome.result.structuralInspectionComplete, true);
    }
  }));

void test("startIntakeInspectionCandidate: a missing root file resolves BLOCKED_PREFLIGHT with preflightKind RESOURCE_MISSING, never starting a worker job", () =>
  withTempDir(async (dir) => {
    const handle = startIntakeInspectionCandidate({ rootFilePath: join(dir, "does-not-exist.gltf") });
    const outcome = await handle.outcome;
    assert.equal(outcome.state, "BLOCKED_PREFLIGHT");
    if (outcome.state === "BLOCKED_PREFLIGHT") {
      assert.equal(outcome.preflightKind, "RESOURCE_MISSING");
      assert.ok(outcome.diagnostics.length > 0);
    }
  }));

void test("startIntakeInspectionCandidate: cancelling immediately resolves CANCELLED", () =>
  withTempDir(async (dir) => {
    const rootPath = join(dir, "sample.gltf");
    await writeFile(rootPath, JSON.stringify(oneTriangleGltfJsonEmbedded()), "utf8");
    const handle = startIntakeInspectionCandidate({ rootFilePath: rootPath });
    handle.cancel();
    const outcome = await handle.outcome;
    assert.equal(outcome.state, "CANCELLED");
  }));

void test("startIntakeInspectionCandidate: CORR1 blocker #1/#2 -- a source requiring an unsupported/unknown extension is BLOCKED_PREFLIGHT, never INSPECTED, with zero validator/glTF-Transform invocation", () =>
  withTempDir(async (dir) => {
    const gltfJson = {
      ...oneTriangleGltfJsonEmbedded(),
      extensionsUsed: ["RSP_TEST_NONEXISTENT_EXTENSION"],
      extensionsRequired: ["RSP_TEST_NONEXISTENT_EXTENSION"],
    };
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
    // CORR1 blocker #1: an unsupported/unknown REQUIRED extension is now a
    // candidate-level BLOCKED outcome, never INSPECTED -- there is no
    // partial/degraded "success" shape for this case any more.
    assert.equal(outcome.state, "BLOCKED_PREFLIGHT");
    if (outcome.state === "BLOCKED_PREFLIGHT") {
      assert.equal(outcome.preflightKind, "BLOCKED_UNSUPPORTED_SOURCE_FEATURE");
      assert.ok(outcome.diagnostics.some((d) => d.diagnostic.code === "RSP5-INTAKE-PREFLIGHT-017"));
      assert.ok(outcome.diagnostics.some((d) => d.diagnostic.message.includes("RSP_TEST_NONEXISTENT_EXTENSION")));
    }
    // CORR1 blocker #2: explicit zero-call proof -- this block fires during
    // preflight, strictly before either worker job ever starts.
    assert.deepEqual(jobsStarted, [], "expected zero validator/glTF-Transform invocation");
  }));

for (const decoderExtensionName of ["KHR_draco_mesh_compression", "EXT_meshopt_compression", "KHR_texture_basisu"]) {
  void test(`startIntakeInspectionCandidate: CORR1 blocker #1/#2 -- ${decoderExtensionName} declared required (no decoder admitted) is BLOCKED_PREFLIGHT, never INSPECTED, with zero validator/glTF-Transform invocation`, () =>
    withTempDir(async (dir) => {
      const gltfJson = {
        ...oneTriangleGltfJsonEmbedded(),
        extensionsUsed: [decoderExtensionName],
        extensionsRequired: [decoderExtensionName],
      };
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
      assert.equal(outcome.state, "BLOCKED_PREFLIGHT");
      if (outcome.state === "BLOCKED_PREFLIGHT") {
        assert.equal(outcome.preflightKind, "BLOCKED_UNSUPPORTED_SOURCE_FEATURE");
      }
      assert.deepEqual(jobsStarted, [], "expected zero validator/glTF-Transform invocation");
    }));
}

void test("startIntakeInspectionCandidate: CORR1's KHR_texture_transform promotion -- a source declaring it required now reaches INSPECTED end to end (real worker run, never a mock), never BLOCKED_PREFLIGHT -- directly superseding the prior BLOCKED_PREFLIGHT expectation for this same fixture", () =>
  withTempDir(async (dir) => {
    const gltfJson = {
      ...oneTriangleGltfJsonEmbedded(),
      extensionsUsed: ["KHR_texture_transform"],
      extensionsRequired: ["KHR_texture_transform"],
    };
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
    assert.equal(outcome.state, "INSPECTED");
    if (outcome.state === "INSPECTED") {
      assert.equal(outcome.result.extensionUsage.some((e) => e.extensionName === "KHR_texture_transform" && e.supportClass === "SUPPORTED"), true);
    }
    assert.deepEqual(jobsStarted, ["validator", "gltf-transform"], "a SUPPORTED required extension must admit through preflight and run both worker jobs");
  }));

void test("startIntakeInspectionCandidate: CORR1 blocker #1/#2 -- a GLB source requiring an unsupported extension is also BLOCKED_PREFLIGHT (the GLB preflight path, not only the standalone .gltf path)", () =>
  withTempDir(async (dir) => {
    const gltfJson = {
      ...oneTriangleGltfJsonEmbedded(),
      extensionsUsed: ["KHR_draco_mesh_compression"],
      extensionsRequired: ["KHR_draco_mesh_compression"],
    };
    const glbPath = join(dir, "sample.glb");
    await writeFile(glbPath, buildGlbBytes(gltfJson));

    const jobsStarted: string[] = [];
    const handle = startIntakeInspectionCandidate({
      rootFilePath: glbPath,
      validatorTimeoutMs: GENEROUS_TIMEOUT_MS,
      gltfTransformTimeoutMs: GENEROUS_TIMEOUT_MS,
      onWorkerJobStart: (job) => jobsStarted.push(job),
    });
    const outcome = await handle.outcome;
    assert.equal(outcome.state, "BLOCKED_PREFLIGHT");
    if (outcome.state === "BLOCKED_PREFLIGHT") {
      assert.equal(outcome.preflightKind, "BLOCKED_UNSUPPORTED_SOURCE_FEATURE");
    }
    assert.deepEqual(jobsStarted, [], "expected zero validator/glTF-Transform invocation");
  }));

void test("startIntakeInspectionCandidate: an extremely short glTF-Transform timeout resolves INSPECTION_JOB_UNSUCCESSFUL, never a hang and never INSPECTED -- CORR1's candidate-terminal-semantics correction (supersedes blocker #5's INSPECTED-with-structuralInspectionComplete-false design)", () =>
  withTempDir(async (dir) => {
    const rootPath = join(dir, "sample.gltf");
    await writeFile(rootPath, JSON.stringify(oneTriangleGltfJsonEmbedded()), "utf8");

    const handle = startIntakeInspectionCandidate({
      rootFilePath: rootPath,
      validatorTimeoutMs: GENEROUS_TIMEOUT_MS,
      gltfTransformTimeoutMs: 1,
    });
    const outcome = await handle.outcome;
    assert.equal(outcome.state, "INSPECTION_JOB_UNSUCCESSFUL");
    if (outcome.state !== "INSPECTION_JOB_UNSUCCESSFUL") {
      return;
    }
    assert.deepEqual(outcome.jobFailures, [{ job: "gltf-transform", jobOutcomeState: "TIMED_OUT" }]);
    assert.ok(outcome.diagnostics.some((d) => d.diagnostic.code === "GLTF_TRANSFORM:JOB_TIMED_OUT"));
    // The partial evidence this outcome carries is real -- assembled by the
    // exact same assembleInspectionResult call an INSPECTED outcome would
    // have used -- but attached as SUPPORTING evidence on the honest outer
    // state, never as a substitute for it.
    assert.equal(outcome.partialResult.meshes.length, 0);
    assert.equal(outcome.partialResult.structuralInspectionComplete, false);
  }));

// --- CORR1's validator-admission-gate correction (2026-09-19) ------------

void test("startIntakeInspectionCandidate: a validator timeout blocks the whole candidate BLOCKED_VALIDATION, with zero glTF-Transform invocation -- REPLACES the older design's expectation that glTF-Transform still ran (with a generous timeout of its own) to 'gather maximum evidence' even after the validator had already timed out; that unconditional ordering was the security-order defect this correction fixes", () =>
  withTempDir(async (dir) => {
    const rootPath = join(dir, "sample.gltf");
    await writeFile(rootPath, JSON.stringify(oneTriangleGltfJsonEmbedded()), "utf8");

    const jobsStarted: string[] = [];
    const handle = startIntakeInspectionCandidate({
      rootFilePath: rootPath,
      validatorTimeoutMs: 1,
      gltfTransformTimeoutMs: GENEROUS_TIMEOUT_MS,
      onWorkerJobStart: (job) => jobsStarted.push(job),
    });
    const outcome = await handle.outcome;
    assert.equal(outcome.state, "BLOCKED_VALIDATION");
    if (outcome.state === "BLOCKED_VALIDATION") {
      assert.deepEqual(outcome.reason, { kind: "JOB_UNSUCCESSFUL", jobOutcomeState: "TIMED_OUT" });
      assert.ok(outcome.diagnostics.some((d) => d.diagnostic.code === "GLTF_VALIDATOR:JOB_TIMED_OUT"));
    }
    // The proof requirement 1 asks for: glTF-Transform is never started at
    // all -- not "started but ignored," not "started and its result
    // discarded." onWorkerJobStart records only "validator".
    assert.deepEqual(jobsStarted, ["validator"], "expected zero glTF-Transform invocation after a validator timeout");
  }));

void test("startIntakeInspectionCandidate: a validator report containing blocking ERROR diagnostics blocks the whole candidate BLOCKED_VALIDATION before glTF-Transform ever runs, with zero glTF-Transform invocation -- no 'recoverable class' is invented to let it continue; every error-severity diagnostic blocks, unconditionally", () =>
  withTempDir(async (dir) => {
    // A genuinely invalid source: the accessor's declared min/max ([0,0,0]
    // .. [1,1,0]) does not match its own real buffer content (filler bytes
    // whose float32 value is ~12.078), which the Khronos Validator flags
    // with real ACCESSOR_MIN_MISMATCH/ACCESSOR_MAX_MISMATCH/
    // ACCESSOR_ELEMENT_OUT_OF_*_BOUND errors -- structurally well-formed
    // enough for glTF-Transform's own lenient Document loader to have
    // silently accepted before this correction, but genuinely invalid
    // glTF that the Khronos Validator has always correctly rejected.
    await writeFile(join(dir, "geom.bin"), Buffer.alloc(36, 0x41));
    const rootPath = join(dir, "sample.gltf");
    await writeFile(rootPath, JSON.stringify(oneTriangleGltfJsonWithExternalBuffer("geom.bin")), "utf8");

    const jobsStarted: string[] = [];
    const handle = startIntakeInspectionCandidate({
      rootFilePath: rootPath,
      validatorTimeoutMs: GENEROUS_TIMEOUT_MS,
      gltfTransformTimeoutMs: GENEROUS_TIMEOUT_MS,
      onWorkerJobStart: (job) => jobsStarted.push(job),
    });
    const outcome = await handle.outcome;
    assert.equal(outcome.state, "BLOCKED_VALIDATION");
    if (outcome.state === "BLOCKED_VALIDATION") {
      assert.equal(outcome.reason.kind, "BLOCKING_ERROR_DIAGNOSTICS");
      if (outcome.reason.kind === "BLOCKING_ERROR_DIAGNOSTICS") {
        assert.ok(outcome.reason.blockingDiagnostics.length > 0);
        // Every entry in this list is itself blocking -- never a mix of
        // severities, and never a diagnostic silently downgraded/excused
        // by some invented recoverable class.
        assert.ok(outcome.reason.blockingDiagnostics.every((d) => d.diagnostic.severity === "error"));
        assert.ok(outcome.reason.blockingDiagnostics.some((d) => d.diagnostic.code === "GLTF_VALIDATOR:ACCESSOR_MIN_MISMATCH"));
      }
    }
    assert.deepEqual(jobsStarted, ["validator"], "expected zero glTF-Transform invocation after blocking validator errors");
  }));

void test("startIntakeInspectionCandidate: a warning/info-only validator report does NOT block admission -- glTF-Transform still runs and inspection proceeds to INSPECTED, per the existing deterministic warning policy", () =>
  withTempDir(async (dir) => {
    // materials[0].alphaCutoff is set while alphaMode is the OPAQUE
    // default (not MASK) -- a real Khronos Validator WARNING
    // (MATERIAL_ALPHA_CUTOFF_INVALID_MODE), never an error, and
    // structurally valid glTF glTF-Transform can genuinely inspect.
    const floats = new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]);
    const bytes = new Uint8Array(floats.buffer, floats.byteOffset, floats.byteLength);
    const uri = `data:application/octet-stream;base64,${Buffer.from(bytes).toString("base64")}`;
    const gltfJson = {
      asset: { version: "2.0" },
      scene: 0,
      scenes: [{ nodes: [0] }],
      nodes: [{ mesh: 0 }],
      meshes: [{ primitives: [{ attributes: { POSITION: 0 }, material: 0, mode: 4 }] }],
      materials: [{ alphaMode: "OPAQUE", alphaCutoff: 0.5 }],
      accessors: [{ bufferView: 0, byteOffset: 0, componentType: 5126, count: 3, type: "VEC3", min: [0, 0, 0], max: [1, 1, 0] }],
      bufferViews: [{ buffer: 0, byteOffset: 0, byteLength: bytes.byteLength }],
      buffers: [{ uri, byteLength: bytes.byteLength }],
    };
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
    assert.equal(outcome.state, "INSPECTED");
    if (outcome.state === "INSPECTED") {
      assert.equal(outcome.result.materials.length, 1);
      assert.equal(outcome.result.structuralInspectionComplete, true);
    }
    assert.deepEqual(jobsStarted, ["validator", "gltf-transform"], "a warning-only validator report must not block glTF-Transform");
  }));

void test("startIntakeInspectionCandidate: a subsequent safe source still reaches INSPECTED after a validator-timeout-blocked candidate (no leaked runner/worker state)", () =>
  withTempDir(async (dir) => {
    const blockedRootPath = join(dir, "blocked.gltf");
    await writeFile(blockedRootPath, JSON.stringify(oneTriangleGltfJsonEmbedded()), "utf8");
    const blockedHandle = startIntakeInspectionCandidate({ rootFilePath: blockedRootPath, validatorTimeoutMs: 1, gltfTransformTimeoutMs: GENEROUS_TIMEOUT_MS });
    const blockedOutcome = await blockedHandle.outcome;
    assert.equal(blockedOutcome.state, "BLOCKED_VALIDATION");

    const safeRootPath = join(dir, "safe.gltf");
    await writeFile(safeRootPath, JSON.stringify(oneTriangleGltfJsonEmbedded()), "utf8");
    const safeHandle = startIntakeInspectionCandidate({
      rootFilePath: safeRootPath,
      validatorTimeoutMs: GENEROUS_TIMEOUT_MS,
      gltfTransformTimeoutMs: GENEROUS_TIMEOUT_MS,
    });
    const safeOutcome = await safeHandle.outcome;
    assert.equal(safeOutcome.state, "INSPECTED");
  }));

void test("startIntakeInspectionCandidate: a subsequent safe source still reaches INSPECTED after a candidate blocked by validator ERROR diagnostics (no leaked runner/worker state)", () =>
  withTempDir(async (dir) => {
    await writeFile(join(dir, "geom.bin"), Buffer.alloc(36, 0x41));
    const blockedRootPath = join(dir, "blocked.gltf");
    await writeFile(blockedRootPath, JSON.stringify(oneTriangleGltfJsonWithExternalBuffer("geom.bin")), "utf8");
    const blockedHandle = startIntakeInspectionCandidate({
      rootFilePath: blockedRootPath,
      validatorTimeoutMs: GENEROUS_TIMEOUT_MS,
      gltfTransformTimeoutMs: GENEROUS_TIMEOUT_MS,
    });
    const blockedOutcome = await blockedHandle.outcome;
    assert.equal(blockedOutcome.state, "BLOCKED_VALIDATION");

    const safeRootPath = join(dir, "safe.gltf");
    await writeFile(safeRootPath, JSON.stringify(oneTriangleGltfJsonEmbedded()), "utf8");
    const safeHandle = startIntakeInspectionCandidate({
      rootFilePath: safeRootPath,
      validatorTimeoutMs: GENEROUS_TIMEOUT_MS,
      gltfTransformTimeoutMs: GENEROUS_TIMEOUT_MS,
    });
    const safeOutcome = await safeHandle.outcome;
    assert.equal(safeOutcome.state, "INSPECTED");
  }));


// --- RSP-6A CORR1 §4: real-fixture integration proof ---
// The tests above (and `gltf-transform-job.test.ts`) already prove the
// ordinary structural-inventory pipeline end-to-end. These two tests
// additionally prove CORR1's specific real-source deep-geometry-analysis
// requirements: real POSITION/INDEX buffers (not a manually-constructed
// `GeometryAnalysisInput`) reach `@retrostage-prep/geometry`'s deep
// topology/orientation analysis through the SAME real, governed,
// worker_threads-backed pipeline every other test in this file already
// exercises (`startIntakeInspectionCandidate` -> preflight -> resource
// graph -> validator job -> the real glTF-Transform worker job -> this
// candidate's own assembly) -- never a shortcut, never a synchronous
// renderer-side call.

/**
 * A verified closed-manifold unit cube: 8 vertices, 12 indexed triangles,
 * every triangle wound consistently outward (confirmed independently, at
 * fixture-authoring time, via a normal-vs-centroid check and a
 * divergence-theorem signed-volume computation -- both came out exactly
 * as this cube's real geometric properties require: all 12 triangles
 * face outward, and the signed volume is +8, matching a 2x2x2 cube).
 * Encoded as a real GLB BIN chunk, exactly like the existing
 * "GLB BIN geometry is mapped without rewriting source bytes" fixture
 * above -- this is real binary accessor data the pipeline must decode
 * for itself, not evidence assembled by the test.
 */
function buildCubeGlbBytes(): Buffer {
  const CUBE_POSITIONS = new Float32Array([
    -1, -1, -1, 1, -1, -1, 1, 1, -1, -1, 1, -1,
    -1, -1, 1, 1, -1, 1, 1, 1, 1, -1, 1, 1,
  ]);
  const CUBE_INDICES = new Uint16Array([
    0, 3, 2, 0, 2, 1,
    4, 5, 6, 4, 6, 7,
    0, 4, 7, 0, 7, 3,
    1, 2, 6, 1, 6, 5,
    0, 1, 5, 0, 5, 4,
    3, 7, 6, 3, 6, 2,
  ]);
  const positionsBytes = Buffer.from(CUBE_POSITIONS.buffer, CUBE_POSITIONS.byteOffset, CUBE_POSITIONS.byteLength);
  const indicesBytes = Buffer.from(CUBE_INDICES.buffer, CUBE_INDICES.byteOffset, CUBE_INDICES.byteLength);
  const binPayload = Buffer.concat([positionsBytes, indicesBytes]);

  const json = {
    asset: { version: "2.0" },
    scene: 0,
    scenes: [{ nodes: [0] }],
    nodes: [{ mesh: 0, name: "Cube" }],
    meshes: [{ name: "Cube", primitives: [{ attributes: { POSITION: 0 }, indices: 1, mode: 4 }] }],
    accessors: [
      { bufferView: 0, componentType: 5126, count: 8, type: "VEC3", min: [-1, -1, -1], max: [1, 1, 1] },
      { bufferView: 1, componentType: 5123, count: 36, type: "SCALAR" },
    ],
    bufferViews: [
      { buffer: 0, byteOffset: 0, byteLength: positionsBytes.length },
      { buffer: 0, byteOffset: positionsBytes.length, byteLength: indicesBytes.length },
    ],
    buffers: [{ byteLength: binPayload.length }],
  };

  const container = buildGlbBytes(json);
  const binPad = (4 - (binPayload.length % 4)) % 4;
  const binPadded = binPad === 0 ? binPayload : Buffer.concat([binPayload, Buffer.alloc(binPad, 0)]);
  const binHeader = Buffer.alloc(8);
  binHeader.writeUInt32LE(binPadded.length, 0);
  binHeader.writeUInt32LE(0x004e4942, 4);
  const bytes = Buffer.concat([container, binHeader, binPadded]);
  bytes.writeUInt32LE(bytes.length, 8);
  return bytes;
}

void test("RSP-6A CORR1 §4: a real closed-manifold cube GLB proves real POSITION/INDEX reaches deep geometry analysis through the actual admitted adapter/job path", () =>
  withTempDir(async (dir) => {
    const root = join(dir, "cube.glb");
    await writeFile(root, buildCubeGlbBytes());
    const bytesBeforeAnalysis = await readFile(root);

    // Deliberately omits `geometryAnalysisBudget` -- this exercises
    // CORR1-C's default-budget-application site in
    // `intake-inspection-candidate.ts` for real, not merely at the
    // package-unit-test level.
    const outcome = await startIntakeInspectionCandidate({
      rootFilePath: root,
      validatorTimeoutMs: GENEROUS_TIMEOUT_MS,
      gltfTransformTimeoutMs: GENEROUS_TIMEOUT_MS,
    }).outcome;
    assert.equal(outcome.state, "INSPECTED", JSON.stringify(outcome));
    if (outcome.state !== "INSPECTED") return;

    // (5) source bytes unchanged: the file on disk is byte-identical
    // before and after the real analysis pipeline ran against it.
    assert.deepEqual(await readFile(root), bytesBeforeAnalysis);

    // (3) result stays tied to source/primitive/selection context: the
    // deep-analysis entry's own locator is exactly the same
    // content-addressed identity already assigned to this primitive in
    // the ordinary structural `InspectionResult` the rest of the app
    // displays -- never a coincidental index match.
    const structuralPrimitiveId = outcome.result.meshes[0]?.primitives[0]?.primitiveId.value;
    assert.ok(structuralPrimitiveId !== undefined);
    assert.equal(outcome.geometrySemantics.length, 1);
    const entry = outcome.geometrySemantics[0];
    assert.ok(entry !== undefined);
    assert.equal(entry.primitiveLocatorValue, structuralPrimitiveId);
    assert.equal(entry.report.identity.primitiveLocatorValue, structuralPrimitiveId);

    // (1) real POSITION/INDEX reached deep analysis (not skipped, not
    // fabricated from counts alone).
    const { report } = entry;
    assert.equal(report.metrics.vertexCount, 8);
    assert.equal(report.metrics.triangleCount, 12);
    assert.equal(report.orientation.state.completeness, "MEASURED");
    assert.equal(report.orientation.topology.completeness, "MEASURED");
    assert.equal(report.orientation.closedShellSignedVolume.completeness, "MEASURED");

    // (2) winding/boundary evidence comes from REAL geometry, not from
    // counts alone: this cube's 12 triangles were constructed with
    // consistent outward winding and zero open/non-manifold edges, and
    // that is exactly what the real scan -- run against the real decoded
    // accessor buffers, inside the real worker -- reports back.
    if (report.orientation.topology.completeness === "MEASURED") {
      const topology = report.orientation.topology.value;
      assert.equal(topology.trianglesScanned, 12);
      assert.equal(topology.boundaryEdgeCount, 0);
      assert.equal(topology.nonManifoldEdgeCount, 0);
      assert.equal(topology.windingInconsistentEdgeCount, 0);
      assert.equal(topology.invalidIndexTriangleCount, 0);
      assert.equal(topology.degenerateTriangleCount, 0);
    }
    if (report.orientation.state.completeness === "MEASURED") {
      assert.equal(report.orientation.state.value, "VALID");
    }
    if (report.orientation.closedShellSignedVolume.completeness === "MEASURED") {
      const volume = report.orientation.closedShellSignedVolume.value;
      assert.equal(volume.classification, "CONVENTIONAL");
      assert.ok(
        Math.abs(volume.signedVolume - 8) < 1e-4,
        `expected signed volume near 8 (a 2x2x2 cube), got ${String(volume.signedVolume)}`,
      );
    }

    // (4) the result crossing the worker/IPC-shaped boundary is plain,
    // structured-clone-safe Prep data -- the same technique the geometry
    // package's own "(X CORR1)" unit test uses, proven again here at the
    // real worker-thread boundary. Deliberately a structuredClone
    // round-trip, not a JSON.stringify one: the real transport this data
    // crosses (`node:worker_threads` `postMessage`, then a plain-object
    // Electron IPC hop) is the HTML structured-clone algorithm, and
    // `orientation.topology`'s accepted, pre-CORR1 shape
    // (`normalOpposesFaceCount`/`normalTrianglesEvaluated`, from
    // `triangle-scan.ts`) legitimately carries `undefined`-valued keys
    // when no `normals` buffer was supplied -- `structuredClone`
    // reproduces those faithfully; `JSON.stringify` would silently drop
    // them, proving something weaker than what actually happens.
    const structuredClonedEntries = structuredClone(outcome.geometrySemantics);
    assert.deepEqual(structuredClonedEntries, outcome.geometrySemantics);

    // (6) no renderer-side heavy computation: this test reads
    // `entry.report` directly off the real worker-produced outcome --
    // never calling `analyzeGeometrySemantics` itself -- exactly the same
    // precomputed shape `apps/desktop/src/renderer/inspection-
    // inventory.tsx` now consumes; that file no longer imports
    // `analyzeGeometrySemantics` or
    // `buildGeometryAnalysisInputsFromInspectionResult` at all (see its
    // own top-of-file doc comment).
  }));

void test("RSP-6A CORR1 §4/§5: an explicit, intentionally tiny caller-supplied geometryAnalysisBudget forces SKIPPED_RESOURCE_LIMIT end-to-end through the real pipeline -- never silently reported as PASS, and never requiring a huge fixture", () =>
  withTempDir(async (dir) => {
    const root = join(dir, "cube-tiny-budget.glb");
    await writeFile(root, buildCubeGlbBytes());

    const outcome = await startIntakeInspectionCandidate({
      rootFilePath: root,
      validatorTimeoutMs: GENEROUS_TIMEOUT_MS,
      gltfTransformTimeoutMs: GENEROUS_TIMEOUT_MS,
      geometryAnalysisBudget: {
        maxTriangleCountForDeepTopologyAnalysis: 1,
        // CORR2 (blocker E): deliberately generous -- this test isolates the
        // PER-PRIMITIVE budget above, not the source-level cumulative one.
        maxCumulativeTriangleCountForDeepTopologyAnalysisPerSource: 1_000_000,
      },
    }).outcome;
    assert.equal(outcome.state, "INSPECTED", JSON.stringify(outcome));
    if (outcome.state !== "INSPECTED") return;

    assert.equal(outcome.geometrySemantics.length, 1);
    const entry = outcome.geometrySemantics[0];
    assert.ok(entry !== undefined);
    // The 12-triangle cube exceeds the caller's 1-triangle budget: deep
    // topology/orientation evidence is explicitly SKIPPED_RESOURCE_LIMIT,
    // never silently reported as if it had passed, and structural
    // evidence (this is still the SAME real primitive) remains available.
    assert.equal(entry.report.orientation.state.completeness, "SKIPPED_RESOURCE_LIMIT");
    assert.equal(entry.report.orientation.topology.completeness, "SKIPPED_RESOURCE_LIMIT");
    assert.equal(entry.report.orientation.closedShellSignedVolume.completeness, "SKIPPED_RESOURCE_LIMIT");
    assert.equal(entry.report.metrics.vertexCount, 8);
    assert.equal(entry.report.metrics.triangleCount, 12);
  }));

// --- RSP-6A CORR2 blocker D: a real GLB/glTF integration fixture proving
// the PRODUCTION glTF worker path (never a synthetic unit-test-only
// input) reaches the same "future tangent repair required" evidence the
// pure package's own synthetic test already proved was correctly
// implemented -- by wiring real, already-built CORR1 material evidence
// (`buildMaterials`'s `textureSlots`) into `buildGeometryAnalysisInputsFromInspectionResult`'s
// `materialUsesNormalMapByLocatorValue` option, rather than leaving that
// option unsupplied as production code did before this correction.

function buildCubeGlbBytesWithNormalMapMaterialAndNoTangent(): Buffer {
  const CUBE_POSITIONS = new Float32Array([
    -1, -1, -1, 1, -1, -1, 1, 1, -1, -1, 1, -1,
    -1, -1, 1, 1, -1, 1, 1, 1, 1, -1, 1, 1,
  ]);
  // A real glTF-validator-admitted normal-mapped material requires
  // TEXCOORD_0 on the primitive (MESH_PRIMITIVE_TOO_FEW_TEXCOORDS) --
  // arbitrary but valid per-vertex UVs, never used by this test itself.
  const CUBE_TEXCOORDS = new Float32Array([
    0, 0, 1, 0, 1, 1, 0, 1,
    0, 0, 1, 0, 1, 1, 0, 1,
  ]);
  const CUBE_INDICES = new Uint16Array([
    0, 3, 2, 0, 2, 1,
    4, 5, 6, 4, 6, 7,
    0, 4, 7, 0, 7, 3,
    1, 2, 6, 1, 6, 5,
    0, 1, 5, 0, 5, 4,
    3, 7, 6, 3, 6, 2,
  ]);
  const positionsBytes = Buffer.from(CUBE_POSITIONS.buffer, CUBE_POSITIONS.byteOffset, CUBE_POSITIONS.byteLength);
  const texcoordsBytes = Buffer.from(CUBE_TEXCOORDS.buffer, CUBE_TEXCOORDS.byteOffset, CUBE_TEXCOORDS.byteLength);
  const indicesBytes = Buffer.from(CUBE_INDICES.buffer, CUBE_INDICES.byteOffset, CUBE_INDICES.byteLength);
  const binPayload = Buffer.concat([positionsBytes, texcoordsBytes, indicesBytes]);

  // A real, minimal, valid 1x1 PNG -- this worker never decodes image
  // pixel data itself (RSP-5 prompt §21's "no unreviewed decoder"), but
  // the real glTF validator this test's full public path runs THROUGH
  // does check that a declared `image/png` data: URI's embedded content
  // actually is a PNG (INVALID_URI otherwise) -- arbitrary placeholder
  // bytes are not admitted end to end, so real (if trivial) PNG bytes
  // are used here.
  const normalMapImageBytes = Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=",
    "base64",
  );
  const normalMapImageUri = `data:image/png;base64,${normalMapImageBytes.toString("base64")}`;

  const json = {
    asset: { version: "2.0" },
    scene: 0,
    scenes: [{ nodes: [0] }],
    nodes: [{ mesh: 0, name: "Cube" }],
    // Deliberately declares NO TANGENT attribute -- the assigned
    // material below uses a normal-map texture, so this primitive must
    // be flagged for future tangent repair, never silently ELIGIBLE.
    meshes: [
      { name: "Cube", primitives: [{ attributes: { POSITION: 0, TEXCOORD_0: 1 }, indices: 2, mode: 4, material: 0 }] },
    ],
    accessors: [
      { bufferView: 0, componentType: 5126, count: 8, type: "VEC3", min: [-1, -1, -1], max: [1, 1, 1] },
      { bufferView: 1, componentType: 5126, count: 8, type: "VEC2", min: [0, 0], max: [1, 1] },
      { bufferView: 2, componentType: 5123, count: 36, type: "SCALAR" },
    ],
    bufferViews: [
      { buffer: 0, byteOffset: 0, byteLength: positionsBytes.length },
      { buffer: 0, byteOffset: positionsBytes.length, byteLength: texcoordsBytes.length },
      { buffer: 0, byteOffset: positionsBytes.length + texcoordsBytes.length, byteLength: indicesBytes.length },
    ],
    buffers: [{ byteLength: binPayload.length }],
    images: [{ uri: normalMapImageUri }],
    textures: [{ source: 0 }],
    materials: [{ normalTexture: { index: 0 } }],
  };

  const container = buildGlbBytes(json);
  const binPad = (4 - (binPayload.length % 4)) % 4;
  const binPadded = binPad === 0 ? binPayload : Buffer.concat([binPayload, Buffer.alloc(binPad, 0)]);
  const binHeader = Buffer.alloc(8);
  binHeader.writeUInt32LE(binPadded.length, 0);
  binHeader.writeUInt32LE(0x004e4942, 4);
  const bytes = Buffer.concat([container, binHeader, binPadded]);
  bytes.writeUInt32LE(bytes.length, 8);
  return bytes;
}

void test("RSP-6A CORR2 blocker D: a real GLB with a material declaring a normal-map texture and a primitive with no TANGENT attribute reaches REVIEW_REQUIRED via real production material evidence, through the actual public intake path -- never silently ELIGIBLE, never pixel inspection, never a material translator, never MikkTSpace regeneration", () =>
  withTempDir(async (dir) => {
    const root = join(dir, "cube-normal-map-no-tangent.glb");
    await writeFile(root, buildCubeGlbBytesWithNormalMapMaterialAndNoTangent());

    // Deliberately omits `geometryAnalysisBudget` -- exercises the real
    // default-budget-application site, and exercises the real production
    // `materialUsesNormalMapByLocatorValue` wiring this correction added
    // to `gltf-transform-worker.ts`'s `buildPrimitiveGeometrySemantics`
    // call site (never a test-only override of that map).
    const outcome = await startIntakeInspectionCandidate({
      rootFilePath: root,
      validatorTimeoutMs: GENEROUS_TIMEOUT_MS,
      gltfTransformTimeoutMs: GENEROUS_TIMEOUT_MS,
    }).outcome;
    assert.equal(outcome.state, "INSPECTED", JSON.stringify(outcome));
    if (outcome.state !== "INSPECTED") return;

    assert.equal(outcome.geometrySemantics.length, 1);
    const entry = outcome.geometrySemantics[0];
    assert.ok(entry !== undefined);

    // The worker's own real, already-built material/texture-slot
    // evidence (buildMaterials's textureSlots) reached this primitive's
    // geometry-analysis input through the real production call site --
    // no pixel inspection, no material translator, no MikkTSpace.
    assert.equal(entry.report.tangents.materialUsesNormalMap, true);

    // No TANGENT attribute was declared, so presence evidence must say
    // so -- never fabricating a "present" answer.
    if (entry.report.tangents.presence.completeness === "MEASURED") {
      assert.equal(entry.report.tangents.presence.value.present, false);
    }

    // Real production behavior required by CORR2 blocker D: material has
    // a normal texture + primitive has no valid TANGENT => future
    // tangent-repair evidence / REVIEW_REQUIRED, never a silent ELIGIBLE.
    assert.equal(entry.report.eligibility.status, "REVIEW_REQUIRED");
    assert.ok(
      entry.report.eligibility.reasons.some((r) => r.code === "GEOMETRY_TANGENTS_INVALID"),
      `expected GEOMETRY_TANGENTS_INVALID among eligibility reasons, got ${JSON.stringify(entry.report.eligibility.reasons)}`,
    );

    // Structural cheap evidence -- unrelated to the tangent question --
    // remains available; a REVIEW_REQUIRED verdict must never masquerade
    // as an absence of the rest of the report.
    assert.equal(entry.report.metrics.vertexCount, 8);
    assert.equal(entry.report.metrics.triangleCount, 12);
  }));

void test("RSP-6A CORR2 gap 2: the production geometry-semantics report is bound to the governed RSP-4 ContentSelectionIdentity authority, keyed by the same primitive locator both use, never a second/invented hash", () =>
  withTempDir(async (dir) => {
    const root = join(dir, "cube-selection-identity.glb");
    await writeFile(root, buildCubeGlbBytes());

    const outcome = await startIntakeInspectionCandidate({
      rootFilePath: root,
      validatorTimeoutMs: GENEROUS_TIMEOUT_MS,
      gltfTransformTimeoutMs: GENEROUS_TIMEOUT_MS,
    }).outcome;
    assert.equal(outcome.state, "INSPECTED", JSON.stringify(outcome));
    if (outcome.state !== "INSPECTED") return;

    assert.equal(outcome.geometrySemantics.length, 1);
    const entry = outcome.geometrySemantics[0];
    assert.ok(entry !== undefined);

    // The exact same governed authority this composition boundary
    // already exposes as `outcome.contentSelectionIdentities` (RSP-4's
    // real `computeContentSelectionIdentity`, via
    // `content-selection-identity.ts` -- never a second, independently-
    // derived hash) is now ALSO reachable directly off the geometry-
    // semantics report itself, looked up by the identical
    // `primitiveLocatorValue` key.
    const expectedIdentity = outcome.contentSelectionIdentities.get(entry.primitiveLocatorValue);
    assert.ok(expectedIdentity !== undefined, "the production primitive locator must be bound in contentSelectionIdentities");
    assert.equal(entry.report.identity.contentSelectionIdentityValue, expectedIdentity);

    // Enrichment never altered anything else about the already-produced,
    // immutable report.
    assert.equal(entry.report.identity.primitiveLocatorValue, entry.primitiveLocatorValue);
    assert.equal(entry.report.identity.meshLocatorValue, entry.meshLocatorValue);
    assert.equal(entry.report.metrics.vertexCount, 8);
    assert.equal(entry.report.metrics.triangleCount, 12);
  }));
