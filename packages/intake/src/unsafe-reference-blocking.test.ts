/**
 * CORR1-A test matrix: every declared `buffers`/`images` reference
 * category `resolveGltfResourceGraph` classifies as `UNSAFE_REFERENCE`
 * must fail the WHOLE `startIntakeInspectionCandidate` candidate closed
 * (`BLOCKED_UNSAFE_REFERENCE`), with zero Khronos Validator and zero
 * glTF-Transform worker-job invocation, proven via the
 * `onWorkerJobStart` test-observability hook (see
 * `intake-inspection-candidate.ts`'s own doc comment) rather than by
 * mocking either job module.
 *
 * The parent-traversal category has its own dedicated test in
 * `resource-boundary-and-scale.test.ts` (it needs a real file placed
 * outside the fixture directory); every other category is exercised here.
 *
 * CORR1 blocker #3 (2026-09-18): the symlink/junction containment-escape
 * test below now creates an NTFS junction (a directory reparse point,
 * `fs.symlink(target, path, "junction")`) rather than a plain symlink --
 * a plain `fs.symlink` on Windows normally requires
 * `SeCreateSymbolicLinkPrivilege` (fails `EPERM` on a standard account
 * without Developer Mode, which is exactly what made the prior version of
 * this test skip on Windows CI). A junction needs no elevated privilege
 * on Windows, so this test always actually executes there instead of
 * being skipped -- the security requirement (real-target containment-
 * escape detection) is never closed out by a test that merely declined
 * to run. `resource-graph.ts`'s own containment check resolves a
 * junction identically to a symlink (both are `fs.realpath`-transparent
 * reparse points), so this is a fully authoritative, Windows-native proof
 * of the same detection code path the original symlink test exercised.
 */

import assert from "node:assert/strict";
import { mkdir, mkdtemp, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";

import { INSPECTION_DIAGNOSTIC_MAX_MESSAGE_LENGTH } from "@retrostage-prep/inspection";

import { startIntakeInspectionCandidate } from "./index.ts";

const GENEROUS_TIMEOUT_MS = 20_000;

async function withTempDir<T>(fn: (dir: string) => Promise<T>): Promise<T> {
  const dir = await mkdtemp(join(tmpdir(), "rsp5-unsafe-ref-test-"));
  try {
    return await fn(dir);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

async function runUnsafeReferenceCase(dir: string, rawUri: string): Promise<{
  readonly outcome: Awaited<ReturnType<typeof startIntakeInspectionCandidate>["outcome"]>;
  readonly jobsStarted: readonly string[];
}> {
  const gltfJson = { asset: { version: "2.0" }, buffers: [{ uri: rawUri }] };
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
  return { outcome, jobsStarted };
}

const UNSAFE_REFERENCE_CASES: ReadonlyArray<{ readonly name: string; readonly rawUri: string }> = [
  { name: "absolute POSIX path", rawUri: "/etc/passwd" },
  { name: "UNC path", rawUri: "\\\\server\\share\\file.bin" },
  { name: "protocol-relative reference", rawUri: "//evil.example/file.bin" },
  { name: "file: scheme", rawUri: "file:///etc/passwd" },
  { name: "http: scheme", rawUri: "http://evil.example/tex.png" },
  { name: "https: scheme", rawUri: "https://evil.example/tex.png" },
  { name: "Windows drive-qualified path", rawUri: "C:\\Windows\\win.ini" },
  { name: "malformed percent-encoding", rawUri: "tex%zz.png" },
  { name: "raw NUL character", rawUri: "tex\u0000.png" },
  { name: "percent-encoded NUL character", rawUri: "tex%00.png" },
  { name: "raw control character", rawUri: "tex\u0007.png" },
];

for (const { name, rawUri } of UNSAFE_REFERENCE_CASES) {
  void test(`CORR1-A: ${name} ("${JSON.stringify(rawUri)}") fails BLOCKED_UNSAFE_REFERENCE with zero worker-job invocation`, () =>
    withTempDir(async (dir) => {
      const { outcome, jobsStarted } = await runUnsafeReferenceCase(dir, rawUri);
      assert.equal(outcome.state, "BLOCKED_UNSAFE_REFERENCE");
      if (outcome.state === "BLOCKED_UNSAFE_REFERENCE") {
        assert.ok(outcome.unsafeReferences.length >= 1, "expected at least one recorded unsafeReferences entry");
      }
      assert.deepEqual(jobsStarted, [], "expected zero validator/glTF-Transform invocation");
    }));
}

void test("CORR1-A/CORR1 blocker #3: a Windows junction (directory reparse point) whose real target escapes the source directory fails BLOCKED_UNSAFE_REFERENCE with zero worker-job invocation -- executable Windows-native proof, never skipped (junctions need no elevated privilege, unlike a plain symlink)", () =>
  withTempDir(async (dir) => {
    const outerDir = join(dir, "..");
    const secretDirName = `rsp5-junction-secret-${Date.now()}`;
    const secretDirPath = join(outerDir, secretDirName);
    const secretFileName = "escape-payload.bin";
    await mkdir(secretDirPath, { recursive: true });
    await writeFile(join(secretDirPath, secretFileName), Buffer.from("outside-the-boundary-via-junction"));
    // A junction can only target a DIRECTORY (unlike a file symlink), so
    // the declared reference is a relative subpath THROUGH the junction --
    // `resolveOneReference` (resource-graph.ts) still resolves this exactly
    // like any other relative buffers[].uri, then `fs.realpath` resolves the
    // junction component transparently, exactly as it would a symlink.
    const junctionName = "escape-junction";
    const junctionPath = join(dir, junctionName);
    await symlink(secretDirPath, junctionPath, "junction");
    try {
      const { outcome, jobsStarted } = await runUnsafeReferenceCase(dir, `${junctionName}/${secretFileName}`);
      assert.equal(outcome.state, "BLOCKED_UNSAFE_REFERENCE");
      if (outcome.state === "BLOCKED_UNSAFE_REFERENCE") {
        assert.ok(
          outcome.unsafeReferences.some((r) => r.reason.includes("real (symlink-resolved) target escapes")),
        );
      }
      assert.deepEqual(jobsStarted, []);
    } finally {
      await rm(junctionPath, { force: true });
      await rm(secretDirPath, { recursive: true, force: true });
    }
  }));

void test("CORR2: a resource-budget rejection blocks intake before workers, separately from unsafe references", () =>
  withTempDir(async (dir) => {
    const bigName = "big.bin";
    const bigPath = join(dir, bigName);
    await writeFile(bigPath, Buffer.alloc(64, 0x41));
    const gltfJson = { asset: { version: "2.0" }, buffers: [{ uri: bigName }] };
    const rootPath = join(dir, "sample.gltf");
    await writeFile(rootPath, JSON.stringify(gltfJson), "utf8");

    // Import lazily to use the tiny override budget without affecting the
    // module-level import list's production defaults.
    const { resolveGltfResourceGraph } = await import("./resource-graph.ts");
    const resourceGraph = await resolveGltfResourceGraph(gltfJson, rootPath, dir, 16);
    assert.equal(resourceGraph.unsafeReferences.length, 0, "a byte-budget block must never be classified UNSAFE_REFERENCE");
    assert.equal(resourceGraph.resourceSummaries[0]?.status, "BLOCKED");
    const jobs: string[] = [];
    const outcome = await startIntakeInspectionCandidate({ rootFilePath: rootPath, resolvedResourceBytesBudget: 16, onWorkerJobStart: (job) => jobs.push(job) }).outcome;
    assert.equal(outcome.state, "BLOCKED_RESOURCE_GRAPH");
    assert.deepEqual(jobs, []);
  }));

void test("CORR1-D: an unsafe reference with an extremely long hostile rawUri still yields a bounded diagnostic message", () =>
  withTempDir(async (dir) => {
    // A hostile source can declare an arbitrarily long absolute path; this
    // is exactly the raw, attacker-controlled text resource-graph.ts embeds
    // verbatim into its BLOCKED_UNSAFE_REFERENCE diagnostic message. The
    // shared createInspectionDiagnostic choke point (packages/inspection's
    // diagnostic.ts) must bound it regardless of how long the source made it.
    const hostileRawUri = `/${"a".repeat(INSPECTION_DIAGNOSTIC_MAX_MESSAGE_LENGTH * 3)}`;
    const { outcome } = await runUnsafeReferenceCase(dir, hostileRawUri);
    assert.equal(outcome.state, "BLOCKED_UNSAFE_REFERENCE");
    if (outcome.state === "BLOCKED_UNSAFE_REFERENCE") {
      assert.ok(outcome.diagnostics.length >= 1);
      for (const d of outcome.diagnostics) {
        assert.ok(
          d.diagnostic.message.length <= INSPECTION_DIAGNOSTIC_MAX_MESSAGE_LENGTH + 60,
          `diagnostic message was not bounded: ${String(d.diagnostic.message.length)} characters`,
        );
      }
      assert.ok(
        outcome.diagnostics.some((d) => d.diagnostic.message.includes("total characters")),
        "expected the oversized rawUri diagnostic to carry an explicit truncation marker",
      );
      assert.ok(
        outcome.diagnostics.some((d) =>
          d.diagnostic.message.endsWith("is blocked: the declared URI is a rooted (absolute-style) path."),
        ),
        "the short, load-bearing reason clause must survive truncation of the huge rawUri that precedes it",
      );
    }
  }));
