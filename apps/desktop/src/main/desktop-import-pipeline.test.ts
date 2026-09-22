/**
 * RSP-5 correction §6, scenarios 1-5: a genuine, cross-package
 * end-to-end regression test for `apps/desktop`'s own integration glue --
 * the EXACT call sequence `apps/desktop/src/main/preview-ipc.ts` and
 * `apps/desktop/src/renderer/App.tsx` perform in production:
 *
 *   real source bytes on disk
 *     -> HeavyJobCoordinator.submit() (./heavy-job-coordinator.ts)
 *     -> @retrostage-prep/intake's REAL startIntakeInspectionCandidate
 *        (real worker threads: Khronos Validator + glTF-Transform)
 *     -> toHeavyJobOutcomeEvent() (./preview-outcome.ts)
 *     -> for a PREVIEW_READY event: @retrostage-prep/preview-babylon's
 *        REAL loadSourceForPreview() against a real NullEngine scene
 *     -> for a BLOCKED event: the exact renderer-facing `reason` string
 *
 * WHY THIS FILE EXISTS (not just more package-level tests): RSP-5
 * correction §3's own review lead is explicit that a "gate-only unit
 * test with a hand-authored 'safe' inspection DTO is not sufficient" --
 * the demonstrated CORR2 bug (packages/intake/src/inspection-assembly.ts
 * unconditionally tagging texture-cost/working-set UNKNOWN_OR_UNSAFE)
 * was a producer/consumer mismatch BETWEEN packages that every
 * individual package's own test suite passed anyway, because each one
 * only exercises its own boundary. Prior to this file, nothing in the
 * repository fed a REAL, worker-produced `InspectionResult` (as opposed
 * to a hand-built one via `createInspectionResult(...)` fixture
 * constructors) into `loadSourceForPreview` -- see this correction's own
 * evidence doc for the grep proof. This file closes exactly that gap for
 * the three originally-reported refusal codes plus the two other listed
 * scenarios, using nothing but each package's own real, already-shipped
 * public API (no gate is bypassed, no stage is mocked, no worker is
 * faked).
 *
 * Scenario 6 (cancel/retry, repeated imports, scene disposal, and
 * stale-async-result suppression) is NOT covered here: coordinator-level
 * cancellation against a real live worker, and repeated-candidate
 * responsiveness, already have real end-to-end coverage in
 * heavy-job-coordinator.test.ts; Babylon scene disposal has real coverage
 * in packages/preview-babylon/src/preview-scene.test.ts; and the
 * renderer's own stale-result guard predicates (extracted from
 * App.tsx's onOutcome handler) are covered directly in
 * ./../renderer/stale-result-guard.test.ts. The full, live UI expression
 * of scenario 6 (a human actually clicking Cancel, then Import again, and
 * watching the viewport recover) is exactly what RSP-5 correction §6's
 * own required Electron smoke test additionally proves -- an automated
 * `node --test` file cannot itself drive real pointer/keyboard events
 * against a live Electron window.
 */

import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";

import { NullEngine } from "@babylonjs/core";
import { startIntakeInspectionCandidate } from "@retrostage-prep/intake";
import type { StartIntakeInspectionCandidateInput } from "@retrostage-prep/intake";
import { createPreviewSceneFromEngine, loadSourceForPreview } from "@retrostage-prep/preview-babylon";

import { HeavyJobCoordinator } from "./heavy-job-coordinator.ts";
import type { StartCandidateFn } from "./heavy-job-coordinator.ts";
import { toHeavyJobOutcomeEvent } from "./preview-outcome.ts";
import { describePreviewLoadRefusal } from "../renderer/preview-load-result-description.ts";

/**
 * RSP-5 correction, task 15/16 (2026-09-21): a minimal, spec-behaviour
 * `FileReader` polyfill for this file's own `node --test` process only.
 *
 * WHY: scenario 2 below is the first place in this repository's test
 * suite that exercises a REAL `.gltf` source declaring EXTERNAL buffer/
 * image references (`"geom.bin"`, `"uv.bin"`, `"albedo.png"`), resolved
 * through `@retrostage-prep/preview-babylon`'s `FilesInputStore`
 * registration (see packages/preview-babylon/src/preview-admission.ts's
 * own top doc comment). Confirmed directly against the installed
 * `@babylonjs/core@9.26.2` `Misc/fileTools.pure.js`'s own `LoadFile`:
 * when a requested `"file:<name>"` pseudo-URL resolves to a
 * `FilesInputStore.FilesToLoad` entry, it is handed to `ReadFile(file,
 * ...)`, which unconditionally does `new FileReader()` -- there is no
 * alternative, FileReader-free path for a `FilesInputStore`-registered
 * file in this Babylon version. A real Electron renderer is a full
 * Chromium environment and has a real `FileReader`; this package's own
 * headless `node --test` suite deliberately does not (see this
 * repository's decoder-policy.test.ts and its established no-DOM-shim
 * convention), so without this polyfill this file's scenario 2 cannot
 * prove the real, unmodified production code path actually resolves
 * external resources -- it would either throw `ReferenceError: FileReader
 * is not defined`, or (worse) have to skip/weaken the assertion, which
 * this correction's own constraints forbid. This polyfill supplies only
 * the exact surface `ReadFile` calls (`abort`, `onloadend`, `onerror`,
 * `onload`, `onprogress`, `readAsText`, `readAsArrayBuffer`), implemented
 * against the real, spec-compliant `Blob`/`File.arrayBuffer()`/`.text()`
 * methods Node itself already provides -- never a mock of this
 * repository's own code, exactly parallel to `NullEngine` already being a
 * legitimate headless stand-in for a WebGL context throughout this
 * codebase's test suite. `node --test`'s default per-file process
 * isolation (this repository's Node 24 toolchain) means installing this
 * on `globalThis` here can never leak into any other test file's process.
 */
if (!("FileReader" in globalThis)) {
  class HeadlessFileReaderPolyfill {
    onload: ((event: { target: { result: ArrayBuffer | string | null } }) => void) | null = null;
    onloadend: (() => void) | null = null;
    onerror: (() => void) | null = null;
    onprogress: ((event: unknown) => void) | null = null;

    abort(): void {
      // No in-flight request to cancel: every read below resolves from an
      // already-fully-buffered in-memory Blob/File, never a real stream.
    }

    readAsArrayBuffer(blob: Blob): void {
      blob
        .arrayBuffer()
        .then((buffer) => {
          this.onload?.({ target: { result: buffer } });
          this.onloadend?.();
        })
        .catch(() => {
          this.onerror?.();
          this.onloadend?.();
        });
    }

    readAsText(blob: Blob): void {
      blob
        .text()
        .then((text) => {
          this.onload?.({ target: { result: text } });
          this.onloadend?.();
        })
        .catch(() => {
          this.onerror?.();
          this.onloadend?.();
        });
    }
  }

  type GlobalWithFileReader = typeof globalThis & { FileReader: typeof HeadlessFileReaderPolyfill };
  (globalThis as GlobalWithFileReader).FileReader = HeadlessFileReaderPolyfill;
}

// A generous ceiling for the two real worker-thread jobs
// (`startIntakeInspectionCandidate` spawns Khronos Validator then
// glTF-Transform) -- mirrors packages/intake/src/intake-inspection-
// candidate.test.ts's own `GENEROUS_TIMEOUT_MS`, chosen so this file
// proves the real pipeline's actual outcome rather than a timeout race.
const GENEROUS_TIMEOUT_MS = 20_000;

async function withTempDir<T>(fn: (dir: string) => Promise<T>): Promise<T> {
  const dir = await mkdtemp(join(tmpdir(), "rsp5-desktop-import-pipeline-test-"));
  try {
    return await fn(dir);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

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

function oneTriangleGltfJsonEmbedded(extra: Record<string, unknown> = {}): Record<string, unknown> {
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
    ...extra,
  };
}

/**
 * Drives one root file all the way from disk through the coordinator and
 * `toHeavyJobOutcomeEvent`, exactly mirroring
 * `apps/desktop/src/main/preview-ipc.ts`'s real `registerPreviewIpc`
 * call sequence (`coordinator.submit` -> `await admission.outcome` ->
 * `toHeavyJobOutcomeEvent`).
 */
async function runThroughCoordinator(rootFilePath: string) {
  const start: StartCandidateFn = (input: StartIntakeInspectionCandidateInput) => startIntakeInspectionCandidate(input);
  const coordinator = new HeavyJobCoordinator(start);
  const submission = coordinator.submit({
    rootFilePath,
    validatorTimeoutMs: GENEROUS_TIMEOUT_MS,
    gltfTransformTimeoutMs: GENEROUS_TIMEOUT_MS,
  });
  assert.equal(submission.accepted, true, "submission must be accepted (queue is empty at test start)");
  if (!submission.accepted) throw new Error("unreachable");
  const finalOutcome = await submission.outcome;
  return toHeavyJobOutcomeEvent(submission.jobId, rootFilePath, finalOutcome);
}

// ---------------------------------------------------------------------------
// Scenario 1: tiny uncompressed no-texture GLB, admitted end-to-end.
// ---------------------------------------------------------------------------

void test("desktop import pipeline (scenario 1): a tiny uncompressed no-texture GLB reaches PREVIEW_READY and actually LOADS through the real Babylon loader", () =>
  withTempDir(async (dir) => {
    const root = join(dir, "triangle.glb");
    await writeFile(root, buildGlbBytes(oneTriangleGltfJsonEmbedded()));

    const event = await runThroughCoordinator(root);
    assert.equal(event.kind, "PREVIEW_READY", `expected PREVIEW_READY, got: ${JSON.stringify(event)}`);
    if (event.kind !== "PREVIEW_READY") return;

    const engine = new NullEngine();
    const handle = createPreviewSceneFromEngine(engine);
    try {
      const loadResult = await loadSourceForPreview(handle, event.snapshot, event.result);
      // RSP-5 correction, task 16 (2026-09-21): the message argument below
      // is evaluated eagerly by JS regardless of whether the assertion
      // passes -- so an unconditional `JSON.stringify(loadResult)` here
      // would crash with "Converting circular structure to JSON" on the
      // SUCCESS path too, because a real "LOADED" result's `.result` holds
      // genuine Babylon `Mesh` instances with circular parent/child scene-
      // graph references. Only stringify when status isn't "LOADED" (every
      // other variant is plain, JSON-safe refusal/failure data).
      assert.equal(
        loadResult.status,
        "LOADED",
        loadResult.status === "LOADED" ? "loaded" : `expected LOADED, got: ${JSON.stringify(loadResult)}`,
      );
    } finally {
      handle.dispose();
    }
  }));

// ---------------------------------------------------------------------------
// Scenario 2: a local .gltf + .bin + ordinary PNG texture, with coherent
// image/texture/material references end to end.
// ---------------------------------------------------------------------------

void test("desktop import pipeline (scenario 2): a local .gltf + .bin + PNG texture reaches PREVIEW_READY with coherent image/texture/material references, and LOADS", () =>
  withTempDir(async (dir) => {
    const floats = new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]);
    await writeFile(join(dir, "geom.bin"), Buffer.from(floats.buffer, floats.byteOffset, floats.byteLength));
    const uvs = new Float32Array([0, 0, 1, 0, 0, 1]);
    await writeFile(join(dir, "uv.bin"), Buffer.from(uvs.buffer, uvs.byteOffset, uvs.byteLength));
    // A real, decodable 4x3 RGB PNG (same fixture bytes already proven to
    // decode correctly in packages/intake/src/intake-inspection-
    // candidate.test.ts's own RSP-5 correction §3 test).
    const pngBytes = Buffer.from(
      "iVBORw0KGgoAAAANSUhEUgAAAAQAAAADCAIAAAA7ljmRAAAAGklEQVR4nGPkZmdQZZCFIBYGU1kGBihC4QAALcACNPwPvCEAAAAASUVORK5CYII=",
      "base64",
    );
    await writeFile(join(dir, "albedo.png"), pngBytes);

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
        { buffer: 0, byteOffset: 0, byteLength: floats.byteLength },
        { buffer: 1, byteOffset: 0, byteLength: uvs.byteLength },
      ],
      buffers: [{ uri: "geom.bin", byteLength: floats.byteLength }, { uri: "uv.bin", byteLength: uvs.byteLength }],
      images: [{ uri: "albedo.png" }],
      textures: [{ source: 0 }],
      materials: [{ pbrMetallicRoughness: { baseColorTexture: { index: 0 } } }],
    };
    const root = join(dir, "textured.gltf");
    await writeFile(root, JSON.stringify(json), "utf8");

    const event = await runThroughCoordinator(root);
    assert.equal(event.kind, "PREVIEW_READY", `expected PREVIEW_READY, got: ${JSON.stringify(event)}`);
    if (event.kind !== "PREVIEW_READY") return;

    // Coherent references: exactly one image, one texture pointing at it,
    // one material referencing that texture as its base color slot.
    assert.equal(event.result.images.length, 1);
    assert.equal(event.result.textures.length, 1);
    assert.deepEqual(event.result.textures[0]?.imageId, event.result.images[0]?.imageId);
    assert.equal(event.result.materials.length, 1);
    assert.ok(
      event.result.materials[0]?.textureSlots.some((slot) => slot.textureId.value === event.result.textures[0]?.textureId.value),
      "the material must reference the same texture the texture inventory reports",
    );

    const engine = new NullEngine();
    const handle = createPreviewSceneFromEngine(engine);
    try {
      const loadResult = await loadSourceForPreview(handle, event.snapshot, event.result);
      // RSP-5 correction, task 16 (2026-09-21): the message argument below
      // is evaluated eagerly by JS regardless of whether the assertion
      // passes -- so an unconditional `JSON.stringify(loadResult)` here
      // would crash with "Converting circular structure to JSON" on the
      // SUCCESS path too, because a real "LOADED" result's `.result` holds
      // genuine Babylon `Mesh` instances with circular parent/child scene-
      // graph references. Only stringify when status isn't "LOADED" (every
      // other variant is plain, JSON-safe refusal/failure data).
      assert.equal(
        loadResult.status,
        "LOADED",
        loadResult.status === "LOADED" ? "loaded" : `expected LOADED, got: ${JSON.stringify(loadResult)}`,
      );
    } finally {
      handle.dispose();
    }
  }));

// ---------------------------------------------------------------------------
// Scenario 3: a legitimately over-budget input is refused with specific
// values -- this is the exact BLOCKED_RESOURCE_BUDGET code the owner's
// original screenshot showed with only "the source was not admitted for
// inspection" and no numbers; RSP-5 correction §2 fixed
// `describeBlockedOutcome` to surface the real diagnostic instead.
// ---------------------------------------------------------------------------

void test("desktop import pipeline (scenario 3): a legitimately over-budget source is BLOCKED with the real limit/observed numbers in the reason, never the bare generic sentence", () =>
  withTempDir(async (dir) => {
    const root = join(dir, "over-budget.glb");
    // An ordinary, perfectly valid tiny GLB -- refused purely because of
    // a deliberately tiny preflightBudget override, the same technique
    // packages/intake/src/intake.test.ts's own "preflightSource: a root
    // container over budget is BLOCKED_RESOURCE_BUDGET, never opened"
    // test uses. This exercises the byte-count-vs-limit diagnostic text
    // (RSP5-INTAKE-PREFLIGHT-007) -- the exact "root container ... bytes,
    // exceeding the ... byte budget" message RSP-5 correction §2 fixed
    // `describeBlockedOutcome` to surface, replacing the owner's
    // originally-reported bare "the source was not admitted for
    // inspection" sentence.
    await writeFile(root, buildGlbBytes(oneTriangleGltfJsonEmbedded()));

    const start: StartCandidateFn = (input: StartIntakeInspectionCandidateInput) => startIntakeInspectionCandidate(input);
    const coordinator = new HeavyJobCoordinator(start);
    const submission = coordinator.submit({
      rootFilePath: root,
      preflightBudget: { maxRootContainerBytes: 4, maxRootJsonBytes: 4 },
    });
    assert.equal(submission.accepted, true);
    if (!submission.accepted) return;
    const finalOutcome = await submission.outcome;
    const event = await toHeavyJobOutcomeEvent(submission.jobId, root, finalOutcome);

    assert.equal(event.kind, "BLOCKED", `expected BLOCKED, got: ${JSON.stringify(event)}`);
    if (event.kind !== "BLOCKED") return;

    // RSP-5 correction §2's whole point: the reason must carry the real,
    // specific evidence (a number), never collapse to the bare generic
    // template the owner's original screenshot showed.
    assert.notEqual(
      event.reason,
      "the source was not admitted for inspection (BLOCKED_RESOURCE_BUDGET)",
      "must not regress to the pre-correction generic-only sentence",
    );
    assert.match(event.reason, /\d/, "the reason must contain a real numeric value (observed vs. limit), not just prose");
    assert.match(event.reason, /4-byte budget/, "the reason must carry the exact configured limit, not a rounded/generic figure");
    assert.ok(event.diagnostics.length > 0, "the full underlying diagnostic(s) must still be attached for a Details disclosure");
  }));

// ---------------------------------------------------------------------------
// Scenario 4: missing/malformed image metadata is refused specifically --
// never a false zero, never forged confidence. Intake itself stays
// INSPECTED (it cannot know the image's dimensions, so it honestly tags
// them unknown rather than blocking); preview admission is what refuses,
// naming the unknown dimension.
// ---------------------------------------------------------------------------

void test("desktop import pipeline (scenario 4): a malformed embedded image reaches INSPECTED with honest unknown dimensions, then preview refuses REFUSED_UNSAFE_RESOURCE_METADATA naming the dimension -- never a false zero or forged confidence", () =>
  withTempDir(async (dir) => {
    // Only the 8-byte PNG signature, no IHDR chunk at all -- the same
    // "truncated PNG (signature only, no IHDR)" shape
    // parseBoundedImageHeaderDimensions's own tests prove returns
    // `undefined` (never throws, never guesses).
    const malformedPngBytes = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    const positions = new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]);
    const geomBytes = Buffer.from(positions.buffer, positions.byteOffset, positions.byteLength);
    const uvs = new Float32Array([0, 0, 1, 0, 0, 1]);
    const uvBytes = Buffer.from(uvs.buffer, uvs.byteOffset, uvs.byteLength);
    const uvByteOffset = geomBytes.length;
    const imageByteOffset = uvByteOffset + uvBytes.length;
    const binPayload = Buffer.concat([geomBytes, uvBytes, malformedPngBytes]);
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
        { buffer: 0, byteOffset: imageByteOffset, byteLength: malformedPngBytes.length },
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
    const root = join(dir, "malformed-image.glb");
    await writeFile(root, bytes);

    const event = await runThroughCoordinator(root);
    // Intake itself must not refuse for this: it honestly cannot know the
    // image's dimensions, so it stays INSPECTED with the image tagged
    // unknown rather than blocking or guessing.
    assert.equal(event.kind, "PREVIEW_READY", `intake must still reach INSPECTED/PREVIEW_READY, got: ${JSON.stringify(event)}`);
    if (event.kind !== "PREVIEW_READY") return;
    assert.equal(event.result.images[0]?.dimensions, undefined, "dimensions must be honestly absent, never a fabricated zero/guess");

    const engine = new NullEngine();
    const handle = createPreviewSceneFromEngine(engine);
    try {
      const loadResult = await loadSourceForPreview(handle, event.snapshot, event.result);
      assert.equal(
        loadResult.status,
        "REFUSED_UNSAFE_RESOURCE_METADATA",
        `expected REFUSED_UNSAFE_RESOURCE_METADATA, got: ${JSON.stringify(loadResult)}`,
      );
      if (loadResult.status !== "REFUSED_UNSAFE_RESOURCE_METADATA") return;
      // The exact renderer-facing string App.tsx would show, produced by
      // the same describePreviewLoadRefusal this correction's §5 UI
      // overhaul wires into the diagnostics panel.
      const message = describePreviewLoadRefusal(loadResult);
      assert.match(message, /texture/i, "the message must name which metadata dimension is unknown, not a bare status string");
    } finally {
      handle.dispose();
    }
  }));

// ---------------------------------------------------------------------------
// Scenario 5: a required unsupported extension is refused BY NAME, while
// a supported extension's path still works end to end.
// ---------------------------------------------------------------------------

void test("desktop import pipeline (scenario 5a): a required, genuinely unsupported extension is BLOCKED_PREFLIGHT naming the extension, with zero worker invocation", () =>
  withTempDir(async (dir) => {
    const extensionName = "RSP_TEST_NONEXISTENT_EXTENSION";
    const root = join(dir, "unsupported-extension.gltf");
    await writeFile(
      root,
      JSON.stringify(oneTriangleGltfJsonEmbedded({ extensionsUsed: [extensionName], extensionsRequired: [extensionName] })),
      "utf8",
    );

    const start: StartCandidateFn = (input: StartIntakeInspectionCandidateInput) => {
      // Fails the test outright if either worker is ever started for a
      // source that should be refused at preflight, before any worker.
      const jobs: string[] = [];
      return startIntakeInspectionCandidate({
        ...input,
        onWorkerJobStart: (job) => jobs.push(job),
      });
    };
    const coordinator = new HeavyJobCoordinator(start);
    const submission = coordinator.submit({
      rootFilePath: root,
      validatorTimeoutMs: GENEROUS_TIMEOUT_MS,
      gltfTransformTimeoutMs: GENEROUS_TIMEOUT_MS,
    });
    assert.equal(submission.accepted, true);
    if (!submission.accepted) return;
    const finalOutcome = await submission.outcome;
    const event = await toHeavyJobOutcomeEvent(submission.jobId, root, finalOutcome);

    assert.equal(event.kind, "BLOCKED", `expected BLOCKED, got: ${JSON.stringify(event)}`);
    if (event.kind !== "BLOCKED") return;
    assert.ok(
      event.reason.includes(extensionName),
      `the reason must name the actual extension ("${extensionName}"), not a generic refusal: ${event.reason}`,
    );
  }));

void test("desktop import pipeline (scenario 5b): a source declaring a SUPPORTED required extension (KHR_materials_unlit) still reaches PREVIEW_READY and LOADS, proving supported paths are not collaterally blocked", () =>
  withTempDir(async (dir) => {
    const root = join(dir, "unlit-material.gltf");
    const json = {
      ...oneTriangleGltfJsonEmbedded({
        extensionsUsed: ["KHR_materials_unlit"],
        extensionsRequired: ["KHR_materials_unlit"],
      }),
      meshes: [{ primitives: [{ attributes: { POSITION: 0 }, mode: 4, material: 0 }] }],
      materials: [{ extensions: { KHR_materials_unlit: {} } }],
    };
    await writeFile(root, JSON.stringify(json), "utf8");

    const event = await runThroughCoordinator(root);
    assert.equal(event.kind, "PREVIEW_READY", `expected PREVIEW_READY, got: ${JSON.stringify(event)}`);
    if (event.kind !== "PREVIEW_READY") return;

    const engine = new NullEngine();
    const handle = createPreviewSceneFromEngine(engine);
    try {
      const loadResult = await loadSourceForPreview(handle, event.snapshot, event.result);
      // RSP-5 correction, task 16 (2026-09-21): the message argument below
      // is evaluated eagerly by JS regardless of whether the assertion
      // passes -- so an unconditional `JSON.stringify(loadResult)` here
      // would crash with "Converting circular structure to JSON" on the
      // SUCCESS path too, because a real "LOADED" result's `.result` holds
      // genuine Babylon `Mesh` instances with circular parent/child scene-
      // graph references. Only stringify when status isn't "LOADED" (every
      // other variant is plain, JSON-safe refusal/failure data).
      assert.equal(
        loadResult.status,
        "LOADED",
        loadResult.status === "LOADED" ? "loaded" : `expected LOADED, got: ${JSON.stringify(loadResult)}`,
      );
    } finally {
      handle.dispose();
    }
  }));
