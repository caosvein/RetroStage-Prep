/**
 * RSP-5 large-source route -- real tests for both the direct
 * `startLargeSourcePreflightJob` adapter (large-source-job.ts, spawning
 * a genuine child OS process via `ProcessIsolatedJobRunner`) and its
 * integration into `startIntakeInspectionCandidate`
 * (intake-inspection-candidate.ts). Fixtures use a padded top-level JSON
 * field to push a real `.gltf` file's byte size past a small, test-owned
 * `maxRootJsonBytes`/`maxLargeRootJsonBytes` pair, rather than committing
 * multi-megabyte binary fixtures -- the routing/admission LOGIC under
 * test does not depend on the padding's content, only on byte counts.
 */

import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createHash } from "node:crypto";

import { ProcessIsolatedJobRunner } from "@retrostage-prep/processing-jobs";

import { createLargeSourceTrustedProcessEntrypoints, startLargeSourcePreflightJob } from "./large-source-job.ts";
import { startIntakeInspectionCandidate } from "./intake-inspection-candidate.ts";
import type { IntakePreflightBudget } from "./preflight.ts";

const GENEROUS_TIMEOUT_MS = 15_000;

async function withTempDir<T>(fn: (dir: string) => Promise<T>): Promise<T> {
  const dir = await mkdtemp(join(tmpdir(), "rsp5-large-source-test-"));
  try {
    return await fn(dir);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

/**
 * RSP-5 closure §5 -- independent (NOT reusing `./content-hash.ts`'s own
 * `hashBuffer`) byte-fidelity verification helper, so these tests do not
 * rely on the correctness of the very hashing utility the production
 * code under test also uses. Used to prove the large-source route never
 * mutates the root source it reads, across every terminal outcome
 * (admission, every rejection kind, cancellation, and timeout).
 */
function sha256Hex(bytes: Uint8Array): string {
  return createHash("sha256").update(bytes).digest("hex");
}

async function hashFileNow(path: string): Promise<string> {
  return sha256Hex(await readFile(path));
}

function paddedGltfJson(extraBytes: number, overrides: Record<string, unknown> = {}): string {
  const doc = { asset: { version: "2.0" }, __pad: "x".repeat(Math.max(0, extraBytes)), ...overrides };
  return JSON.stringify(doc);
}

const TEST_BUDGET: IntakePreflightBudget = {
  maxRootContainerBytes: 10_000_000,
  maxRootJsonBytes: 500,
  maxDecodedAccessorBytes: 128 * 1024 * 1024,
  maxStructuralEntries: 100_000,
};

const trustedProcessEntrypoints = createLargeSourceTrustedProcessEntrypoints();

// --- (RSP-5-LARGESOURCE #1) -----------------------------------------------
void test("(RSP-5-LARGESOURCE #1) a legitimate root JSON too large for the ordinary ceiling is admitted through the isolated route, with its bytes left completely unchanged", async () => {
  await withTempDir(async (dir) => {
    const filePath = join(dir, "large.gltf");
    const originalBytes = Buffer.from(paddedGltfJson(2000), "utf8");
    await writeFile(filePath, originalBytes);
    const hashBefore = sha256Hex(originalBytes);
    const runner = new ProcessIsolatedJobRunner(trustedProcessEntrypoints);
    const handle = startLargeSourcePreflightJob({
      runner,
      rootFilePath: filePath,
      preflightBudget: TEST_BUDGET,
      maxLargeRootJsonBytes: 100_000,
      timeoutMs: GENEROUS_TIMEOUT_MS,
    });
    const outcome = await handle.outcome;
    assert.equal(outcome.state, "ADMITTED");
    if (outcome.state !== "ADMITTED") throw new Error("unreachable");
    assert.equal(outcome.preflight.kind, "ADMITTED_FOR_FULL_INSPECTION");
    assert.equal(outcome.preflight.detectedFormat, "GLTF");
    assert.equal(typeof outcome.preflight.gltfJson, "object");
    // RSP-5 closure §5 -- byte-fidelity on the SUCCESS (admission) path:
    // the isolated worker's own self-reported hash (`content-hash.ts`'s
    // `hashBuffer`, formatted as the `"sha256:<hex>"` content-identity
    // string used elsewhere across intake), AND an independent re-read
    // of the file from this host process after the job has fully
    // resolved, must both match the exact bytes written before the job
    // ever started.
    assert.equal(outcome.preflight.rootJsonHash, `sha256:${hashBefore}`);
    assert.equal(await hashFileNow(filePath), hashBefore);
  });
});

// --- (RSP-5-LARGESOURCE #2) -----------------------------------------------
void test("(RSP-5-LARGESOURCE #2) malformed JSON in an oversized root is still rejected (BLOCKED_INVALID_SOURCE), never silently admitted, and the root file is left completely unchanged", async () => {
  await withTempDir(async (dir) => {
    const filePath = join(dir, "large-invalid.gltf");
    const originalBytes = Buffer.from(`{"asset": {"version": "2.0"}, "__pad": "${"x".repeat(2000)}"`, "utf8"); // deliberately truncated/invalid JSON
    await writeFile(filePath, originalBytes);
    const hashBefore = sha256Hex(originalBytes);
    const runner = new ProcessIsolatedJobRunner(trustedProcessEntrypoints);
    const handle = startLargeSourcePreflightJob({
      runner,
      rootFilePath: filePath,
      preflightBudget: TEST_BUDGET,
      maxLargeRootJsonBytes: 100_000,
      timeoutMs: GENEROUS_TIMEOUT_MS,
    });
    const outcome = await handle.outcome;
    assert.equal(outcome.state, "BLOCKED");
    if (outcome.state !== "BLOCKED") throw new Error("unreachable");
    assert.equal(outcome.blocked.kind, "BLOCKED_INVALID_SOURCE");
    // RSP-5 closure §5 -- byte-fidelity on a REJECTION path.
    assert.equal(await hashFileNow(filePath), hashBefore);
  });
});

// --- (RSP-5-LARGESOURCE #3) -----------------------------------------------
void test("(RSP-5-LARGESOURCE #3) an oversized root declaring an unsupported REQUIRED extension is blocked exactly as the ordinary path blocks it, and the root file is left completely unchanged", async () => {
  await withTempDir(async (dir) => {
    const filePath = join(dir, "large-unsupported-ext.gltf");
    const originalBytes = Buffer.from(
      paddedGltfJson(2000, { extensionsRequired: ["KHR_totally_made_up_extension"], extensionsUsed: ["KHR_totally_made_up_extension"] }),
      "utf8",
    );
    await writeFile(filePath, originalBytes);
    const hashBefore = sha256Hex(originalBytes);
    const runner = new ProcessIsolatedJobRunner(trustedProcessEntrypoints);
    const handle = startLargeSourcePreflightJob({
      runner,
      rootFilePath: filePath,
      preflightBudget: TEST_BUDGET,
      maxLargeRootJsonBytes: 100_000,
      timeoutMs: GENEROUS_TIMEOUT_MS,
    });
    const outcome = await handle.outcome;
    assert.equal(outcome.state, "BLOCKED");
    if (outcome.state !== "BLOCKED") throw new Error("unreachable");
    assert.equal(outcome.blocked.kind, "BLOCKED_UNSUPPORTED_SOURCE_FEATURE");
    // RSP-5 closure §5 -- byte-fidelity on a REJECTION path.
    assert.equal(await hashFileNow(filePath), hashBefore);
  });
});

// --- (RSP-5-LARGESOURCE #4) -----------------------------------------------
void test("(RSP-5-LARGESOURCE #4) a root exceeding even the large-source route's own ceiling is still rejected (BLOCKED_RESOURCE_BUDGET), and the root file is left completely unchanged", async () => {
  await withTempDir(async (dir) => {
    const filePath = join(dir, "too-large-even-for-large-route.gltf");
    const originalBytes = Buffer.from(paddedGltfJson(5000), "utf8");
    await writeFile(filePath, originalBytes);
    const hashBefore = sha256Hex(originalBytes);
    const runner = new ProcessIsolatedJobRunner(trustedProcessEntrypoints);
    const handle = startLargeSourcePreflightJob({
      runner,
      rootFilePath: filePath,
      preflightBudget: TEST_BUDGET,
      maxLargeRootJsonBytes: 1000, // deliberately smaller than the fixture
      timeoutMs: GENEROUS_TIMEOUT_MS,
    });
    const outcome = await handle.outcome;
    assert.equal(outcome.state, "BLOCKED");
    if (outcome.state !== "BLOCKED") throw new Error("unreachable");
    assert.equal(outcome.blocked.kind, "BLOCKED_RESOURCE_BUDGET");
    // RSP-5 closure §5 -- byte-fidelity on a REJECTION path. This
    // particular rejection (RSP5-INTAKE-LARGESOURCE-004) is decided from
    // `stat()` size alone, before the worker ever reads the file's
    // contents -- so this assertion also confirms the stat-only fast
    // path never touches the file as a side effect either.
    assert.equal(await hashFileNow(filePath), hashBefore);
  });
});

// --- (RSP-5-LARGESOURCE #5) -----------------------------------------------
void test("(RSP-5-LARGESOURCE #5) a missing root file resolves RESOURCE_MISSING", async () => {
  const runner = new ProcessIsolatedJobRunner(trustedProcessEntrypoints);
  const handle = startLargeSourcePreflightJob({
    runner,
    rootFilePath: "C:\\definitely\\does\\not\\exist\\missing.gltf",
    preflightBudget: TEST_BUDGET,
    maxLargeRootJsonBytes: 100_000,
    timeoutMs: GENEROUS_TIMEOUT_MS,
  });
  const outcome = await handle.outcome;
  assert.equal(outcome.state, "BLOCKED");
  if (outcome.state !== "BLOCKED") throw new Error("unreachable");
  assert.equal(outcome.blocked.kind, "RESOURCE_MISSING");
});

// --- (RSP-5-LARGESOURCE #6) -----------------------------------------------
void test("(RSP-5-LARGESOURCE #6) cancelling the isolated admission job resolves CANCELLED, and the root file is left completely unchanged", async () => {
  await withTempDir(async (dir) => {
    const filePath = join(dir, "large-cancel.gltf");
    const originalBytes = Buffer.from(paddedGltfJson(2000), "utf8");
    await writeFile(filePath, originalBytes);
    const hashBefore = sha256Hex(originalBytes);
    const runner = new ProcessIsolatedJobRunner(trustedProcessEntrypoints);
    const handle = startLargeSourcePreflightJob({
      runner,
      rootFilePath: filePath,
      preflightBudget: TEST_BUDGET,
      maxLargeRootJsonBytes: 100_000,
      timeoutMs: GENEROUS_TIMEOUT_MS,
    });
    handle.cancel();
    const outcome = await handle.outcome;
    assert.equal(outcome.state, "CANCELLED");
    // RSP-5 closure §5 -- byte-fidelity across CANCELLATION.
    assert.equal(await hashFileNow(filePath), hashBefore);
  });
});

// --- (RSP-5-LARGESOURCE #6B) -----------------------------------------------
void test("RSP-5 closure §5 -- a large-source job that TIMES OUT resolves TIMED_OUT and leaves the root file's bytes completely unchanged", async () => {
  await withTempDir(async (dir) => {
    const filePath = join(dir, "large-timeout.gltf");
    const originalBytes = Buffer.from(paddedGltfJson(2000), "utf8");
    await writeFile(filePath, originalBytes);
    const hashBefore = sha256Hex(originalBytes);
    const runner = new ProcessIsolatedJobRunner(trustedProcessEntrypoints);
    const handle = startLargeSourcePreflightJob({
      runner,
      rootFilePath: filePath,
      preflightBudget: TEST_BUDGET,
      maxLargeRootJsonBytes: 100_000,
      // Deliberately tighter than any real OS process spawn can complete
      // within -- mirrors process-runner.ts's own SHORT_TIMEOUT_MS-based
      // timeout proof (RSP-5-PROC #5) at the generic-runner level; this
      // test additionally proves the large-source ROUTE's own root file
      // is left untouched when its job is the one that times out.
      timeoutMs: 1,
      killGracePeriodMs: 500,
    });
    const outcome = await handle.outcome;
    assert.equal(outcome.state, "TIMED_OUT", JSON.stringify(outcome));
    // RSP-5 closure §5 -- byte-fidelity across TIMEOUT.
    assert.equal(await hashFileNow(filePath), hashBefore);
  });
});

// --- (RSP-5-LARGESOURCE #7) -----------------------------------------------
void test("(RSP-5-LARGESOURCE #7) startIntakeInspectionCandidate's default behavior is UNCHANGED: an oversized .gltf is still BLOCKED_PREFLIGHT when allowLargeSourceRoute is omitted", async () => {
  await withTempDir(async (dir) => {
    const filePath = join(dir, "large.gltf");
    await writeFile(filePath, paddedGltfJson(2000));
    const jobStarts: string[] = [];
    const handle = startIntakeInspectionCandidate({
      rootFilePath: filePath,
      preflightBudget: TEST_BUDGET,
      onWorkerJobStart: (job) => {
        jobStarts.push(job);
      },
    });
    const outcome = await handle.outcome;
    assert.equal(outcome.state, "BLOCKED_PREFLIGHT");
    if (outcome.state !== "BLOCKED_PREFLIGHT") throw new Error("unreachable");
    assert.equal(outcome.preflightKind, "BLOCKED_RESOURCE_BUDGET");
    assert.deepEqual(jobStarts, [], "no worker job -- including the large-source job -- may ever start for a candidate that stays on its default (opted-out) behavior");
  });
});

// --- (RSP-5-LARGESOURCE #8) -----------------------------------------------
void test("(RSP-5-LARGESOURCE #8) with allowLargeSourceRoute opted in, an oversized-but-legitimate .gltf proceeds past preflight into the SAME pipeline any ordinary admitted source uses", async () => {
  await withTempDir(async (dir) => {
    const filePath = join(dir, "large-opted-in.gltf");
    await writeFile(filePath, paddedGltfJson(2000));
    const jobStarts: string[] = [];
    const handle = startIntakeInspectionCandidate({
      rootFilePath: filePath,
      preflightBudget: TEST_BUDGET,
      allowLargeSourceRoute: true,
      largeSourceMaxRootJsonBytes: 100_000,
      largeSourceTimeoutMs: GENEROUS_TIMEOUT_MS,
      onWorkerJobStart: (job) => {
        jobStarts.push(job);
      },
    });
    const outcome = await handle.outcome;
    // The fixture has no meshes/buffers/materials, so the Khronos
    // Validator/glTF-Transform stages that run next may still end this
    // candidate in a non-INSPECTED terminal state -- the property this
    // test proves is narrower and more important: preflight itself did
    // NOT block it, and the pipeline genuinely continued into the SAME
    // validator/gltf-transform stages any ordinarily-admitted source
    // reaches (proven directly by the job-start sequence), never a
    // special-cased or truncated path for a large source.
    assert.notEqual(outcome.state, "BLOCKED_PREFLIGHT");
    assert.notEqual(outcome.state, "BLOCKED_LARGE_SOURCE_JOB");
    // The minimal fixture happens to pass Khronos validation with zero
    // blocking errors, so the pipeline continues on into glTF-Transform
    // too -- this assertion only pins the property this test actually
    // cares about: preflight admitted it, and the validator job (the
    // very next stage any ordinarily-admitted source reaches) genuinely
    // ran.
    assert.equal(jobStarts[0], "large-source");
    assert.ok(jobStarts.includes("validator"));
  });
});

// --- (RSP-5-LARGESOURCE #9) -----------------------------------------------
void test("(RSP-5-LARGESOURCE #9) a structural-entry-budget rejection is NEVER retried through the large-source route, even when opted in", async () => {
  await withTempDir(async (dir) => {
    const filePath = join(dir, "structural-budget.gltf");
    // Small file, well within maxRootJsonBytes -- but declares more
    // "nodes" entries than a deliberately tiny maxStructuralEntries
    // allows, so it is blocked for a DIFFERENT reason
    // (RSP5-INTAKE-PREFLIGHT-018) than the byte-size ceiling
    // (RSP5-INTAKE-PREFLIGHT-009) the large-source route exists to fix.
    const nodes = Array.from({ length: 10 }, () => ({}));
    await writeFile(filePath, JSON.stringify({ asset: { version: "2.0" }, nodes }));
    const jobStarts: string[] = [];
    const tinyStructuralBudget: IntakePreflightBudget = { ...TEST_BUDGET, maxRootJsonBytes: 10_000, maxStructuralEntries: 5 };
    const handle = startIntakeInspectionCandidate({
      rootFilePath: filePath,
      preflightBudget: tinyStructuralBudget,
      allowLargeSourceRoute: true,
      largeSourceMaxRootJsonBytes: 100_000,
      largeSourceTimeoutMs: GENEROUS_TIMEOUT_MS,
      onWorkerJobStart: (job) => {
        jobStarts.push(job);
      },
    });
    const outcome = await handle.outcome;
    assert.equal(outcome.state, "BLOCKED_PREFLIGHT");
    if (outcome.state !== "BLOCKED_PREFLIGHT") throw new Error("unreachable");
    assert.equal(outcome.preflightKind, "BLOCKED_RESOURCE_BUDGET");
    assert.deepEqual(jobStarts, [], "a structural-budget rejection must never route through the large-source job, opted in or not");
  });
});
