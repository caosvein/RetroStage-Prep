import assert from "node:assert/strict";
import { mkdtemp, mkdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";

import {
  classifySourceExtensions,
  DEFAULT_INTAKE_PREFLIGHT_BUDGET,
  preflightSource,
  resolveGltfResourceGraph,
  buildTrivialResourceGraph,
} from "./index.ts";
import { readFile } from "node:fs/promises";

// Test fixtures are built in-memory / in a per-test temp directory rather
// than as repo-owned fixture files: this test file covers this
// increment's own modules (preflight, resource-graph, extension-gate) in
// isolation. RSP-5 prompt §29's formal, provenance-documented fixture
// matrix (valid/invalid-malformed/resource-security/unsupported/
// heavy-hostile/lifecycle categories) is a separate, later task and will
// exercise the full assembled pipeline, not duplicate these unit tests.

function buildGlbBytes(jsonObj: unknown, options: { readonly version?: number; readonly declaredLengthOverride?: number } = {}): Buffer {
  const jsonBytesRaw = Buffer.from(JSON.stringify(jsonObj), "utf8");
  const pad = (4 - (jsonBytesRaw.length % 4)) % 4;
  const jsonBytes = Buffer.concat([jsonBytesRaw, Buffer.alloc(pad, 0x20)]);
  const totalLength = 12 + 8 + jsonBytes.length;
  const header = Buffer.alloc(12);
  header.writeUInt32LE(0x46546c67, 0);
  header.writeUInt32LE(options.version ?? 2, 4);
  header.writeUInt32LE(options.declaredLengthOverride ?? totalLength, 8);
  const chunkHeader = Buffer.alloc(8);
  chunkHeader.writeUInt32LE(jsonBytes.length, 0);
  chunkHeader.writeUInt32LE(0x4e4f534a, 4);
  return Buffer.concat([header, chunkHeader, jsonBytes]);
}

async function withTempDir<T>(fn: (dir: string) => Promise<T>): Promise<T> {
  const dir = await mkdtemp(join(tmpdir(), "rsp5-intake-test-"));
  try {
    return await fn(dir);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

const MINIMAL_GLTF_JSON = { asset: { version: "2.0" } };

// ---------------------------------------------------------------------------
// preflight.ts
// ---------------------------------------------------------------------------

void test("preflightSource: admits a valid tiny GLB and returns its parsed JSON", () =>
  withTempDir(async (dir) => {
    const glbPath = join(dir, "sample.glb");
    await writeFile(glbPath, buildGlbBytes(MINIMAL_GLTF_JSON));
    const result = await preflightSource(glbPath);
    assert.equal(result.kind, "ADMITTED_FOR_FULL_INSPECTION");
    if (result.kind === "ADMITTED_FOR_FULL_INSPECTION") {
      assert.equal(result.detectedFormat, "GLB");
      assert.equal(result.declaredAssetVersion, "2.0");
      assert.deepEqual(result.gltfJson, MINIMAL_GLTF_JSON);
    }
  }));

void test("preflightSource: admits a valid tiny standalone .gltf JSON file", () =>
  withTempDir(async (dir) => {
    const gltfPath = join(dir, "sample.gltf");
    await writeFile(gltfPath, JSON.stringify(MINIMAL_GLTF_JSON), "utf8");
    const result = await preflightSource(gltfPath);
    assert.equal(result.kind, "ADMITTED_FOR_FULL_INSPECTION");
    if (result.kind === "ADMITTED_FOR_FULL_INSPECTION") {
      assert.equal(result.detectedFormat, "GLTF");
    }
  }));

void test("preflightSource: a missing file is RESOURCE_MISSING, never a thrown exception", () =>
  withTempDir(async (dir) => {
    const result = await preflightSource(join(dir, "does-not-exist.glb"));
    assert.equal(result.kind, "RESOURCE_MISSING");
  }));

void test("preflightSource: a root container over budget is BLOCKED_RESOURCE_BUDGET, never opened", () =>
  withTempDir(async (dir) => {
    const glbPath = join(dir, "big.glb");
    await writeFile(glbPath, buildGlbBytes(MINIMAL_GLTF_JSON));
    const result = await preflightSource(glbPath, { maxRootContainerBytes: 4, maxRootJsonBytes: 4 });
    assert.equal(result.kind, "BLOCKED_RESOURCE_BUDGET");
  }));

// ---------------------------------------------------------------------------
// RSP-5 correction, task 15 (2026-09-21): regression coverage for the
// owner-reported evidence screenshot ("Root JSON is 87135103 bytes,
// exceeding the 67108864-byte root JSON budget", where 67108864 is exactly
// DEFAULT_INTAKE_PREFLIGHT_BUDGET's default 64 MiB maxRootJsonBytes). Code
// review of preflightSource/preflightGlb above already showed the
// accounting is format-specific and correct: a standalone .gltf's
// root-JSON budget is checked against the WHOLE FILE's `stat().size`
// (RSP5-INTAKE-PREFLIGHT-009, since a .gltf root IS its own JSON, nothing
// else), while a GLB's root-JSON budget is checked ONLY against its first
// chunk's own declared length from the GLB chunk header
// (RSP5-INTAKE-PREFLIGHT-015) -- never the whole container's file size.
// These three tests lock that in at the test level (it was previously
// unverified by any test) and confirm the owner's originally-reported
// message text matches the .gltf (whole-file) branch exactly, not a GLB
// miscounted by container size.
// ---------------------------------------------------------------------------

function buildGlbWithTrailingPadding(jsonObj: unknown, paddingBytes: number): Buffer {
  // A real GLB with a second (BIN) chunk that preflight never reads: it
  // stops as soon as it has bounds-checked and parsed the first (JSON)
  // chunk. The trailing bytes here stand in for that BIN chunk's raw
  // payload -- their exact content is irrelevant to preflight, only their
  // count (via the GLB header's own declared total length) is.
  const jsonBytesRaw = Buffer.from(JSON.stringify(jsonObj), "utf8");
  const pad = (4 - (jsonBytesRaw.length % 4)) % 4;
  const jsonBytes = Buffer.concat([jsonBytesRaw, Buffer.alloc(pad, 0x20)]);
  const trailer = Buffer.alloc(paddingBytes, 0);
  const totalLength = 12 + 8 + jsonBytes.length + trailer.length;
  const header = Buffer.alloc(12);
  header.writeUInt32LE(0x46546c67, 0);
  header.writeUInt32LE(2, 4);
  header.writeUInt32LE(totalLength, 8);
  const chunkHeader = Buffer.alloc(8);
  chunkHeader.writeUInt32LE(jsonBytes.length, 0);
  chunkHeader.writeUInt32LE(0x4e4f534a, 4);
  return Buffer.concat([header, chunkHeader, jsonBytes, trailer]);
}

void test("preflightSource / preflightGlb: a GLB's root-JSON budget is checked against the JSON CHUNK's own declared length, never the whole container's file size -- a small JSON chunk is admitted even when the container (chunk + a large simulated BIN chunk) is far larger than maxRootJsonBytes", () =>
  withTempDir(async (dir) => {
    const glbPath = join(dir, "small-json-chunk-big-container.glb");
    await writeFile(glbPath, buildGlbWithTrailingPadding(MINIMAL_GLTF_JSON, 20_000));
    const result = await preflightSource(glbPath, { maxRootContainerBytes: 1_000_000, maxRootJsonBytes: 500 });
    assert.equal(
      result.kind,
      "ADMITTED_FOR_FULL_INSPECTION",
      `expected admission (JSON chunk is well under the 500-byte budget even though the ~20KB container is not), got: ${JSON.stringify(result)}`,
    );
    if (result.kind === "ADMITTED_FOR_FULL_INSPECTION") {
      assert.equal(result.detectedFormat, "GLB");
      assert.ok(result.rootJsonBytes < 500, "rootJsonBytes must reflect the small JSON chunk, not the ~20KB container");
    }
  }));

void test("preflightGlb: a GLB whose JSON CHUNK itself exceeds the root-JSON budget is BLOCKED_RESOURCE_BUDGET, citing the chunk's own declared length (RSP5-INTAKE-PREFLIGHT-015), even though the whole container stays well under maxRootContainerBytes", () =>
  withTempDir(async (dir) => {
    const glbPath = join(dir, "big-json-chunk.glb");
    const bigJson = { asset: { version: "2.0" }, extras: { padding: "x".repeat(2000) } };
    await writeFile(glbPath, buildGlbBytes(bigJson));
    const result = await preflightSource(glbPath, { maxRootContainerBytes: 1_000_000, maxRootJsonBytes: 500 });
    assert.equal(result.kind, "BLOCKED_RESOURCE_BUDGET", `expected BLOCKED_RESOURCE_BUDGET, got: ${JSON.stringify(result)}`);
    if (result.kind !== "BLOCKED_RESOURCE_BUDGET") return;
    assert.match(
      result.diagnostics[0]?.diagnostic.message ?? "",
      /^GLB's JSON chunk declares \d+ bytes, exceeding the 500-byte root-JSON budget\.$/,
      "must name the CHUNK's own declared length and cite RSP5-INTAKE-PREFLIGHT-015's exact message shape, never a container-size-based message",
    );
  }));

void test("preflightSource: a standalone .gltf's root-JSON budget is checked against the WHOLE FILE's size (RSP5-INTAKE-PREFLIGHT-009) -- reproduces the owner's originally-reported evidence message shape ('Root JSON is <N> bytes, exceeding the <limit>-byte root-JSON budget'), confirming that report matches a large standalone .gltf, never a GLB miscounted by container size", () =>
  withTempDir(async (dir) => {
    const gltfPath = join(dir, "big.gltf");
    const bigJson = { asset: { version: "2.0" }, extras: { padding: "x".repeat(2000) } };
    await writeFile(gltfPath, JSON.stringify(bigJson), "utf8");
    const result = await preflightSource(gltfPath, { maxRootContainerBytes: 1_000_000, maxRootJsonBytes: 500 });
    assert.equal(result.kind, "BLOCKED_RESOURCE_BUDGET", `expected BLOCKED_RESOURCE_BUDGET, got: ${JSON.stringify(result)}`);
    if (result.kind !== "BLOCKED_RESOURCE_BUDGET") return;
    assert.match(
      result.diagnostics[0]?.diagnostic.message ?? "",
      /^Root JSON is \d+ bytes, exceeding the 500-byte root-JSON budget\.$/,
      "must cite RSP5-INTAKE-PREFLIGHT-009's exact message shape -- the same shape as the owner's original screenshot",
    );
  }));

void test("preflightSource: malformed JSON in a .gltf file is BLOCKED_INVALID_SOURCE", () =>
  withTempDir(async (dir) => {
    const gltfPath = join(dir, "broken.gltf");
    await writeFile(gltfPath, "{ not valid json", "utf8");
    const result = await preflightSource(gltfPath);
    assert.equal(result.kind, "BLOCKED_INVALID_SOURCE");
  }));

void test("preflightSource: a .gltf JSON missing asset.version is BLOCKED_INVALID_SOURCE", () =>
  withTempDir(async (dir) => {
    const gltfPath = join(dir, "no-version.gltf");
    await writeFile(gltfPath, JSON.stringify({ asset: {} }), "utf8");
    const result = await preflightSource(gltfPath);
    assert.equal(result.kind, "BLOCKED_INVALID_SOURCE");
  }));

void test("preflightSource: an unsupported GLB version is BLOCKED_UNSUPPORTED_SOURCE_FEATURE", () =>
  withTempDir(async (dir) => {
    const glbPath = join(dir, "old-version.glb");
    await writeFile(glbPath, buildGlbBytes(MINIMAL_GLTF_JSON, { version: 1 }));
    const result = await preflightSource(glbPath);
    assert.equal(result.kind, "BLOCKED_UNSUPPORTED_SOURCE_FEATURE");
  }));

void test("preflightSource: a GLB whose declared total length disagrees with the file's actual size is BLOCKED_INVALID_SOURCE", () =>
  withTempDir(async (dir) => {
    const glbPath = join(dir, "length-mismatch.glb");
    await writeFile(glbPath, buildGlbBytes(MINIMAL_GLTF_JSON, { declaredLengthOverride: 999999 }));
    const result = await preflightSource(glbPath);
    assert.equal(result.kind, "BLOCKED_INVALID_SOURCE");
  }));

void test("DEFAULT_INTAKE_PREFLIGHT_BUDGET: is a frozen, positive-byte budget", () => {
  assert.ok(Object.isFrozen(DEFAULT_INTAKE_PREFLIGHT_BUDGET));
  assert.ok(DEFAULT_INTAKE_PREFLIGHT_BUDGET.maxRootContainerBytes > 0);
  assert.ok(DEFAULT_INTAKE_PREFLIGHT_BUDGET.maxRootJsonBytes > 0);
});

// ---------------------------------------------------------------------------
// resource-graph.ts
// ---------------------------------------------------------------------------

void test("resolveGltfResourceGraph: resolves a real sibling buffer and produces a stable SourceGraphHash", () =>
  withTempDir(async (dir) => {
    await writeFile(join(dir, "data.bin"), Buffer.from([1, 2, 3, 4]));
    const gltfJson = { asset: { version: "2.0" }, buffers: [{ uri: "data.bin", byteLength: 4 }] };
    const rootPath = join(dir, "sample.gltf");
    await writeFile(rootPath, JSON.stringify(gltfJson), "utf8");

    const first = await resolveGltfResourceGraph(gltfJson, rootPath, dir);
    const second = await resolveGltfResourceGraph(gltfJson, rootPath, dir);

    assert.equal(first.sourceGraphHash, second.sourceGraphHash);
    assert.equal(first.diagnostics.length, 0);
    assert.equal(first.resourceSummaries.length, 1);
    assert.equal(first.resourceSummaries[0]?.status, "RESOLVED");
    assert.equal(first.resourceSummaries[0]?.byteLength, 4);
    // root + the one resolved buffer.
    assert.equal(first.sourceResourceGraph.resources.length, 2);
  }));

void test("resolveGltfResourceGraph: a missing sibling resource is MISSING, not BLOCKED, and does not throw", () =>
  withTempDir(async (dir) => {
    const gltfJson = { asset: { version: "2.0" }, buffers: [{ uri: "absent.bin" }] };
    const rootPath = join(dir, "sample.gltf");
    await writeFile(rootPath, JSON.stringify(gltfJson), "utf8");
    const result = await resolveGltfResourceGraph(gltfJson, rootPath, dir);
    assert.equal(result.resourceSummaries[0]?.status, "MISSING");
    assert.equal(result.diagnostics.length, 0);
  }));

void test("resolveGltfResourceGraph: a parent-directory-traversal reference is BLOCKED with a diagnostic, even when a real file sits at the escaped path", () =>
  withTempDir(async (dir) => {
    // "secret.bin" sits OUTSIDE the root's own containing directory
    // ("project") -- a real file existing there must not matter; only
    // whether the resolved path stays within the safe root does.
    await writeFile(join(dir, "secret.bin"), Buffer.from([9, 9]));
    const projectDir = join(dir, "project");
    await mkdir(projectDir);
    const gltfJson = { asset: { version: "2.0" }, buffers: [{ uri: "../secret.bin" }] };
    const rootPath = join(projectDir, "sample.gltf");
    await writeFile(rootPath, JSON.stringify(gltfJson), "utf8");
    const result = await resolveGltfResourceGraph(gltfJson, rootPath, projectDir);
    assert.equal(result.resourceSummaries[0]?.status, "BLOCKED");
    assert.equal(result.diagnostics.length, 1);
  }));

void test("resolveGltfResourceGraph: an absolute-path reference is BLOCKED", () =>
  withTempDir(async (dir) => {
    const gltfJson = { asset: { version: "2.0" }, images: [{ uri: process.platform === "win32" ? "C:\\Windows\\system.ini" : "/etc/passwd" }] };
    const rootPath = join(dir, "sample.gltf");
    await writeFile(rootPath, JSON.stringify(gltfJson), "utf8");
    const result = await resolveGltfResourceGraph(gltfJson, rootPath, dir);
    assert.equal(result.resourceSummaries[0]?.status, "BLOCKED");
  }));

void test("resolveGltfResourceGraph: an http(s) URI reference is BLOCKED, never fetched", () =>
  withTempDir(async (dir) => {
    const gltfJson = { asset: { version: "2.0" }, images: [{ uri: "https://example.com/texture.png" }] };
    const rootPath = join(dir, "sample.gltf");
    await writeFile(rootPath, JSON.stringify(gltfJson), "utf8");
    const result = await resolveGltfResourceGraph(gltfJson, rootPath, dir);
    assert.equal(result.resourceSummaries[0]?.status, "BLOCKED");
  }));

void test("resolveGltfResourceGraph: a base64 data: URI is decoded and RESOLVED with the correct byte length", () =>
  withTempDir(async (dir) => {
    const payload = Buffer.from([10, 20, 30]).toString("base64");
    const gltfJson = { asset: { version: "2.0" }, buffers: [{ uri: `data:application/octet-stream;base64,${payload}` }] };
    const rootPath = join(dir, "sample.gltf");
    await writeFile(rootPath, JSON.stringify(gltfJson), "utf8");
    const result = await resolveGltfResourceGraph(gltfJson, rootPath, dir);
    assert.equal(result.resourceSummaries[0]?.status, "RESOLVED");
    assert.equal(result.resourceSummaries[0]?.byteLength, 3);
    assert.equal(result.dataUriBytes, 3);
  }));

void test("resolveGltfResourceGraph: two declared references to the same file share one graph node", () =>
  withTempDir(async (dir) => {
    await writeFile(join(dir, "shared.png"), Buffer.from([1, 2, 3]));
    const gltfJson = { asset: { version: "2.0" }, images: [{ uri: "shared.png" }, { uri: "shared.png" }] };
    const rootPath = join(dir, "sample.gltf");
    await writeFile(rootPath, JSON.stringify(gltfJson), "utf8");
    const result = await resolveGltfResourceGraph(gltfJson, rootPath, dir);
    assert.equal(result.resourceSummaries.length, 2);
    // root + exactly one deduped resource entry, not two.
    assert.equal(result.sourceResourceGraph.resources.length, 2);
  }));

void test("resolveGltfResourceGraph: resourceBytesByDeclaredUri carries the actual resolved bytes, keyed by the raw declared URI", () =>
  withTempDir(async (dir) => {
    await writeFile(join(dir, "shared.png"), Buffer.from([9, 8, 7]));
    const gltfJson = { asset: { version: "2.0" }, images: [{ uri: "shared.png" }] };
    const rootPath = join(dir, "sample.gltf");
    await writeFile(rootPath, JSON.stringify(gltfJson), "utf8");
    const result = await resolveGltfResourceGraph(gltfJson, rootPath, dir);
    const bytes = result.resourceBytesByDeclaredUri.get("shared.png");
    assert.ok(bytes);
    assert.deepEqual(Buffer.from(bytes), await readFile(join(dir, "shared.png")));
  }));

void test("resolveGltfResourceGraph: an external resource over the resolved-resource byte budget is BLOCKED before being read", () =>
  withTempDir(async (dir) => {
    await writeFile(join(dir, "big.bin"), Buffer.alloc(1024, 0x42));
    const gltfJson = { asset: { version: "2.0" }, buffers: [{ uri: "big.bin" }] };
    const rootPath = join(dir, "sample.gltf");
    await writeFile(rootPath, JSON.stringify(gltfJson), "utf8");
    // A deliberately tiny override budget (16 bytes) so this test never
    // needs to allocate a real multi-hundred-megabyte fixture.
    const result = await resolveGltfResourceGraph(gltfJson, rootPath, dir, 16);
    assert.equal(result.resourceSummaries[0]?.status, "BLOCKED");
    assert.equal(result.resourceBytesByDeclaredUri.size, 0);
    assert.ok(result.diagnostics.some((d) => d.diagnostic.message.includes("resolved-resource budget")));
  }));

void test("buildTrivialResourceGraph: a GLB-style single-file root produces a root-only graph", () =>
  withTempDir(async (dir) => {
    const glbPath = join(dir, "sample.glb");
    await writeFile(glbPath, buildGlbBytes(MINIMAL_GLTF_JSON));
    const result = await buildTrivialResourceGraph(glbPath);
    assert.equal(result.sourceResourceGraph.resources.length, 1);
    assert.equal(result.resourceSummaries.length, 0);
    assert.equal(result.dataUriBytes, 0);
  }));

// ---------------------------------------------------------------------------
// extension-gate.ts
// ---------------------------------------------------------------------------

void test("classifySourceExtensions: a compressed-source feature extension is UNSUPPORTED_BLOCKING (no decoder admitted)", () => {
  const usage = classifySourceExtensions({ extensionsUsed: ["KHR_draco_mesh_compression"] });
  assert.equal(usage.length, 1);
  assert.equal(usage[0]?.supportClass, "UNSUPPORTED_BLOCKING");
  assert.equal(usage[0]?.required, false);
});

void test("classifySourceExtensions: EXT_meshopt_compression (flagged, not an asset-semantics CompressedSourceFeature) is still UNSUPPORTED_BLOCKING", () => {
  const usage = classifySourceExtensions({ extensionsUsed: ["EXT_meshopt_compression"], extensionsRequired: ["EXT_meshopt_compression"] });
  assert.equal(usage[0]?.supportClass, "UNSUPPORTED_BLOCKING");
  assert.equal(usage[0]?.required, true);
});

void test("classifySourceExtensions: no declared extensions produces an empty usage list", () => {
  const usage = classifySourceExtensions({ asset: { version: "2.0" } });
  assert.equal(usage.length, 0);
});

void test("classifySourceExtensions: extensionsRequired names not present in extensionsUsed are still recorded, marked required", () => {
  const usage = classifySourceExtensions({ extensionsRequired: ["KHR_some_future_extension"] });
  assert.equal(usage.length, 1);
  assert.equal(usage[0]?.extensionName, "KHR_some_future_extension");
  assert.equal(usage[0]?.required, true);
});
