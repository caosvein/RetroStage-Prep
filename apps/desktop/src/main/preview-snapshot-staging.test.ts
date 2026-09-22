import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";

import { resolveGltfResourceGraph } from "@retrostage-prep/intake";
import type { IntakePreflightBudget } from "@retrostage-prep/intake";
import type { InspectionResult } from "@retrostage-prep/inspection";

import { buildPreviewSourceSnapshot } from "./preview-snapshot-staging.ts";

/**
 * RSP-5 correction (2026-09-22): a real, genuinely-64+-MiB fixture file
 * would make these tests slow and heavy for no reason -- exactly like
 * `heavy-job-coordinator.test.ts`'s own real end-to-end large-source
 * test, this shrinks the ORDINARY path's own `maxRootJsonBytes` ceiling
 * down to a few hundred bytes instead, so a tiny real fixture reads as
 * "oversized" relative to it and exercises the exact same
 * `isOversizedGltfRootJsonBlock` escalation a genuinely large file would
 * trigger in production (which always uses the real, unmodified
 * `DEFAULT_INTAKE_PREFLIGHT_BUDGET` -- this override only ever appears in
 * tests).
 */
const TINY_ROOT_JSON_PREFLIGHT_BUDGET: IntakePreflightBudget = {
  maxRootContainerBytes: 10_000_000,
  maxRootJsonBytes: 500,
  maxDecodedAccessorBytes: 128 * 1024 * 1024,
  maxStructuralEntries: 100_000,
};

/**
 * A placeholder `SourceGraphHash`-shaped value for negative test cases
 * where `buildPreviewSourceSnapshot` is expected to refuse BEFORE it ever
 * compares hashes (e.g. an unsafe reference, or invalid JSON) -- its
 * actual value is never inspected in those cases.
 */
const IRRELEVANT_HASH = "irrelevant-placeholder-hash" as unknown as InspectionResult["sourceGraphHash"];

// ---------------------------------------------------------------------------
// Shared test helpers -- real GLB bytes and a real temp directory, mirroring
// heavy-job-coordinator.test.ts's own established fixture convention (no
// hand-typed/mocked snapshot objects).
// ---------------------------------------------------------------------------

async function withTempDir<T>(fn: (dir: string) => Promise<T>): Promise<T> {
  const dir = await mkdtemp(join(tmpdir(), "rsp5-preview-snapshot-staging-test-"));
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

const MINIMAL_GLTF_JSON = { asset: { version: "2.0" } };

void test("buildPreviewSourceSnapshot: a self-contained GLB stages with empty resolvedResources", async () => {
  await withTempDir(async (dir) => {
    const glbPath = join(dir, "model.glb");
    await writeFile(glbPath, buildGlbBytes(MINIMAL_GLTF_JSON));
    // RSP-5 correction, task 15 (2026-09-21): "expected" must be computed
    // the same way `buildPreviewSourceSnapshot` itself now always
    // computes it (`resolveGltfResourceGraph`, never
    // `buildTrivialResourceGraph`'s root-only shortcut) -- see this
    // module's own top doc comment for why the two disagreed for any GLB
    // declaring a buffer/image URI (not the case here: `MINIMAL_GLTF_JSON`
    // declares none, so both builders would actually agree, but this test
    // now exercises the real production call shape regardless).
    const expected = await resolveGltfResourceGraph(MINIMAL_GLTF_JSON, glbPath, dir);

    const outcome = await buildPreviewSourceSnapshot(glbPath, expected.sourceGraphHash);

    assert.equal(outcome.ok, true);
    if (!outcome.ok) return;
    assert.equal(outcome.snapshot.primaryFileName, "model.glb");
    assert.ok(outcome.snapshot.primaryBytes instanceof Uint8Array);
    assert.ok(outcome.snapshot.primaryBytes.byteLength > 0);
    assert.equal(outcome.snapshot.resolvedResources.size, 0);
  });
});

void test("buildPreviewSourceSnapshot: refuses when the freshly-computed hash disagrees with the expected one (file changed)", async () => {
  await withTempDir(async (dir) => {
    const glbPath = join(dir, "model.glb");
    await writeFile(glbPath, buildGlbBytes(MINIMAL_GLTF_JSON));
    const expected = await resolveGltfResourceGraph(MINIMAL_GLTF_JSON, glbPath, dir);

    // Mutate the file after computing "expected" -- simulates a source
    // that changed between INSPECTED and preview staging.
    await writeFile(glbPath, buildGlbBytes({ asset: { version: "2.0" }, extras: { mutated: true } }));

    const outcome = await buildPreviewSourceSnapshot(glbPath, expected.sourceGraphHash);

    assert.equal(outcome.ok, false);
    if (outcome.ok) return;
    assert.match(outcome.reason, /changed/);
  });
});

void test("buildPreviewSourceSnapshot: a GLB whose JSON chunk declares a data:-URI buffer (no embedded BIN chunk) stages successfully, resolving the data: URI -- regression for the fix that stopped routing GLB roots through buildTrivialResourceGraph's root-only shortcut", async () => {
  await withTempDir(async (dir) => {
    const floatBytes = Buffer.from(new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]).buffer);
    const dataUri = `data:application/octet-stream;base64,${floatBytes.toString("base64")}`;
    const gltfJson = {
      asset: { version: "2.0" },
      buffers: [{ uri: dataUri, byteLength: floatBytes.length }],
    };
    const glbPath = join(dir, "model.glb");
    await writeFile(glbPath, buildGlbBytes(gltfJson));

    // The real resource-graph resolver sees TWO resources here (root +
    // the declared data: URI buffer) -- unlike the old
    // `buildTrivialResourceGraph` shortcut, which never looked at the
    // GLB's own JSON chunk and would have produced a root-only, 1-entry
    // graph (and therefore a different hash) for this exact file.
    const expected = await resolveGltfResourceGraph(gltfJson, glbPath, dir);
    assert.equal(expected.unsafeReferences.length, 0);
    assert.equal(expected.sourceResourceGraph.resources.length, 2);

    const outcome = await buildPreviewSourceSnapshot(glbPath, expected.sourceGraphHash);

    assert.equal(outcome.ok, true, outcome.ok ? "" : `unexpected refusal: ${outcome.reason}`);
    if (!outcome.ok) return;
    assert.equal(outcome.snapshot.resolvedResources.size, 1);
    const resolved = outcome.snapshot.resolvedResources.get(dataUri);
    assert.ok(resolved instanceof Uint8Array);
    assert.deepEqual(Buffer.from(resolved), floatBytes);
  });
});

void test("buildPreviewSourceSnapshot: a .gltf with a sibling buffer resolves both into the snapshot", async () => {
  await withTempDir(async (dir) => {
    const binBytes = Buffer.from([1, 2, 3, 4, 5, 6, 7, 8]);
    await writeFile(join(dir, "data.bin"), binBytes);
    const gltfJson = {
      asset: { version: "2.0" },
      buffers: [{ uri: "data.bin", byteLength: binBytes.length }],
    };
    const gltfPath = join(dir, "model.gltf");
    await writeFile(gltfPath, JSON.stringify(gltfJson));
    const expected = await resolveGltfResourceGraph(gltfJson, gltfPath, dir);
    assert.equal(expected.unsafeReferences.length, 0);

    const outcome = await buildPreviewSourceSnapshot(gltfPath, expected.sourceGraphHash);

    assert.equal(outcome.ok, true);
    if (!outcome.ok) return;
    assert.equal(outcome.snapshot.primaryFileName, "model.gltf");
    assert.equal(outcome.snapshot.resolvedResources.size, 1);
    const resolved = outcome.snapshot.resolvedResources.get("data.bin");
    assert.ok(resolved instanceof Uint8Array);
    assert.deepEqual(Buffer.from(resolved), binBytes);
  });
});

void test("buildPreviewSourceSnapshot: a .gltf declaring a path-traversal buffer reference is refused, never staged", async () => {
  await withTempDir(async (dir) => {
    const gltfJson = {
      asset: { version: "2.0" },
      buffers: [{ uri: "../../../../etc/passwd", byteLength: 1 }],
    };
    const gltfPath = join(dir, "model.gltf");
    await writeFile(gltfPath, JSON.stringify(gltfJson));

    // The expected hash is irrelevant here -- the unsafe-reference check
    // fires before any hash comparison, matching CORR1-A's own
    // hard-stop-before-anything-else discipline.
    const outcome = await buildPreviewSourceSnapshot(gltfPath, IRRELEVANT_HASH);

    assert.equal(outcome.ok, false);
    if (outcome.ok) return;
    assert.match(outcome.reason, /unsafe/);
  });
});

void test("buildPreviewSourceSnapshot: a file that is neither GLB nor valid glTF JSON is refused", async () => {
  await withTempDir(async (dir) => {
    const junkPath = join(dir, "model.gltf");
    await writeFile(junkPath, "not json at all {{{");

    const outcome = await buildPreviewSourceSnapshot(junkPath, IRRELEVANT_HASH);

    assert.equal(outcome.ok, false);
    if (outcome.ok) return;
    // RSP-5 correction, task 15 (2026-09-21): staging now re-runs the
    // same `preflightSource` bounded check the real pipeline uses, so an
    // invalid-JSON root is refused with THAT function's own diagnostic
    // text ("... is not valid JSON."), not a bespoke message this module
    // used to produce itself.
    assert.match(outcome.reason, /not valid JSON/);
  });
});

// ---------------------------------------------------------------------------
// RSP-5 correction (2026-09-22): preview-staging's own large-source
// escalation. Regression coverage for the owner's real, live-GUI-observed
// bug: intake's candidate pipeline admits an oversized standalone `.gltf`
// root through its large-source route and reaches `INSPECTED`, but this
// module's OWN ordinary preflight re-check used to reject the identical,
// unchanged file a second time -- see buildPreviewSourceSnapshot's own doc
// comment.
// ---------------------------------------------------------------------------

void test("buildPreviewSourceSnapshot: a standalone .gltf whose root JSON is oversized relative to the ordinary preflight budget, but within the large-source route's own ceiling, escalates and stages successfully", async () => {
  await withTempDir(async (dir) => {
    const gltfJson = { asset: { version: "2.0" }, __pad: "x".repeat(2_000) };
    const gltfPath = join(dir, "oversized.gltf");
    await writeFile(gltfPath, JSON.stringify(gltfJson), "utf8");
    const expected = await resolveGltfResourceGraph(gltfJson, gltfPath, dir);
    assert.equal(expected.unsafeReferences.length, 0);

    const outcome = await buildPreviewSourceSnapshot(gltfPath, expected.sourceGraphHash, {
      preflightBudget: TINY_ROOT_JSON_PREFLIGHT_BUDGET,
    });

    assert.equal(outcome.ok, true, outcome.ok ? "" : `unexpected refusal: ${outcome.reason}`);
    if (!outcome.ok) return;
    assert.equal(outcome.snapshot.primaryFileName, "oversized.gltf");
    assert.ok(outcome.snapshot.primaryBytes.byteLength > 500);
  });
});

void test("buildPreviewSourceSnapshot: escalation disabled (allowLargeSourceRoute: false) still refuses an oversized root with the ordinary, non-escalated message -- proves escalation is opt-out-able, not unconditional", async () => {
  await withTempDir(async (dir) => {
    const gltfJson = { asset: { version: "2.0" }, __pad: "x".repeat(2_000) };
    const gltfPath = join(dir, "oversized.gltf");
    await writeFile(gltfPath, JSON.stringify(gltfJson), "utf8");

    const outcome = await buildPreviewSourceSnapshot(gltfPath, IRRELEVANT_HASH, {
      preflightBudget: TINY_ROOT_JSON_PREFLIGHT_BUDGET,
      allowLargeSourceRoute: false,
    });

    assert.equal(outcome.ok, false);
    if (outcome.ok) return;
    assert.match(outcome.reason, /no longer passes the same bounded preflight check/);
  });
});

void test("buildPreviewSourceSnapshot: a root that exceeds even the large-source route's own ceiling is refused with the escalation's own (distinct) message, never silently staged", async () => {
  await withTempDir(async (dir) => {
    const gltfJson = { asset: { version: "2.0" }, __pad: "x".repeat(2_000) };
    const gltfPath = join(dir, "oversized.gltf");
    await writeFile(gltfPath, JSON.stringify(gltfJson), "utf8");

    const outcome = await buildPreviewSourceSnapshot(gltfPath, IRRELEVANT_HASH, {
      preflightBudget: TINY_ROOT_JSON_PREFLIGHT_BUDGET,
      largeSourceMaxRootJsonBytes: 10,
    });

    assert.equal(outcome.ok, false);
    if (outcome.ok) return;
    assert.match(outcome.reason, /large-source (admission check|route's own)/);
  });
});
