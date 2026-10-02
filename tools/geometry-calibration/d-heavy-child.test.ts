/**
 * RSP-6G-D test group HC: the isolated heavy-rung executor and its parent, on TINY rungs only (a few thousand triangles). This is an end-to-end
 * mechanics smoke test of the real child process and the real production job path; the heavy progression itself is never part of `pnpm test`.
 */
import assert from "node:assert/strict";
import { test } from "node:test";

import { D_HEAVY_RESULT_MARKER, classifyHeavyChildEnd, type DHeavyChildEnd, type DHeavyObservation, type DHeavyRungPlan } from "./d-heavy-mechanics.ts";
import { executeHeavyRungInProcess, ringsForTriangles, type DHeavyChildConfig } from "./d-heavy-child.ts";
import { createChildProcessExecutor, recordHeavyEnvironment } from "./d-heavy-runner.ts";

const TINY_CONFIG: DHeavyChildConfig = { rasterEdge: 32, deepPerPrimitive: 500_000, deepCumulative: 2_000_000, timeoutMsPerJob: 120_000 };

function tinyPlan(rungId: string, primitiveCount: number, nominal: number): DHeavyRungPlan {
  return { rungId, progression: "PER_PRIMITIVE_SIZE", primitiveCount, nominalTrianglesPerPrimitive: nominal, nominalTotalTriangles: nominal * primitiveCount };
}

void test("HC1: ringsForTriangles is the smallest welded UV sphere with at least the requested triangles", () => {
  for (const triangles of [1, 12, 100, 2000, 20_000, 100_000, 3_000_000]) {
    const n = ringsForTriangles(triangles);
    assert.ok(2 * n * (n - 1) >= triangles, `${String(triangles)} -> ${String(n)}`);
    if (n > 3) assert.ok(2 * (n - 1) * (n - 2) < triangles);
  }
});

void test("HC2: a tiny rung runs the real production path in-process and reports observed (not predicted) figures", async () => {
  const plan = tinyPlan("SMOKE-IN-PROCESS", 2, 1500);
  const observation = await executeHeavyRungInProcess({ plan, config: TINY_CONFIG });
  assert.equal(observation.status, "OK", observation.reason ?? "");
  assert.ok((observation.realizedTrianglesPerPrimitive ?? 0) >= 1500);
  assert.equal(observation.realizedTotalTriangles, (observation.realizedTrianglesPerPrimitive ?? 0) * 2);
  assert.ok((observation.sourceBytes ?? 0) > 0);
  assert.equal(observation.evidenceCompleteness, "FULL", "a clean welded sphere inside the deep-analysis budgets carries full evidence");
  assert.ok((observation.peakObservedRssBytes ?? 0) > 0);
  for (const key of ["buildSource", "inspect", "prepare", "ladder", "ladderSpecMax"]) assert.ok(key in observation.stageWallMs, key);
  assert.ok((observation.stageWallMs["ladderSpecMax"] ?? Infinity) <= (observation.stageWallMs["ladder"] ?? 0), "the slowest single tier cannot exceed the whole ladder");
});

void test("HC3: a primitive above the candidate deep-analysis budget is NOT reported as full evidence", async () => {
  const observation = await executeHeavyRungInProcess({ plan: tinyPlan("SMOKE-OVER-DEEP-BUDGET", 1, 1500), config: { ...TINY_CONFIG, deepPerPrimitive: 100 } });
  // Whatever the production path does above its deep-analysis budget (complete with incomplete evidence, or refuse), it must never claim FULL evidence.
  assert.notEqual(observation.evidenceCompleteness, "FULL", `${observation.status}: ${observation.reason ?? ""}`);
});

void test("HC4: the parent runs a tiny rung in an ISOLATED child process and returns the child's own observation", async () => {
  const executor = createChildProcessExecutor(TINY_CONFIG, { wallTimeoutMs: 180_000 });
  const observation = await executor(tinyPlan("SMOKE-CHILD", 1, 1500));
  assert.equal(observation.status, "OK", observation.reason ?? "");
  assert.ok((observation.peakObservedRssBytes ?? 0) > 0);
  assert.ok((observation.wallMs ?? 0) > 0);
  assert.equal(observation.evidenceCompleteness, "FULL");
});

void test("HC5: the wall-clock cap kills the child and the rung is TIMED_OUT", async () => {
  const executor = createChildProcessExecutor(TINY_CONFIG, { wallTimeoutMs: 1 });
  const observation = await executor(tinyPlan("SMOKE-WALL-CAP", 1, 1500));
  assert.equal(observation.status, "TIMED_OUT");
  assert.match(observation.reason ?? "", /wall-clock cap/);
});

function end(overrides: Partial<DHeavyChildEnd>): DHeavyChildEnd {
  return { stdout: "", stderr: "", killedByWallCap: false, exitCode: 1, signal: null, wallTimeoutMs: 1000, wallMs: 5, ...overrides };
}

void test("HC6: how a child ended is classified: its own result wins, then the wall cap, then a memory signature, otherwise CRASHED; garbage is FAILED", () => {
  const own: DHeavyObservation = { status: "REFUSED_RESOURCE_LIMIT", reason: "SIMULATED", realizedTrianglesPerPrimitive: 10, realizedTotalTriangles: 10, sourceBytes: 100, evidenceCompleteness: "REDUCED", peakObservedRssBytes: 42, wallMs: 7, stageWallMs: { inspect: 1 } };
  assert.deepEqual(classifyHeavyChildEnd(end({ stdout: `noise\n${D_HEAVY_RESULT_MARKER} ${JSON.stringify(own)}\n`, exitCode: 0 })), own);
  // a result line wins even over a wall cap that fired right after it was written
  assert.equal(classifyHeavyChildEnd(end({ stdout: `${D_HEAVY_RESULT_MARKER} ${JSON.stringify(own)}\n`, killedByWallCap: true })).status, "REFUSED_RESOURCE_LIMIT");
  assert.equal(classifyHeavyChildEnd(end({ killedByWallCap: true, stderr: "FATAL ERROR: heap out of memory" })).status, "TIMED_OUT");
  for (const signature of ["FATAL ERROR: Reached heap limit Allocation failed - JavaScript heap out of memory", "RangeError: Array buffer allocation failed", "ERR_WORKER_OUT_OF_MEMORY", "terminate called after throwing an instance of 'std::bad_alloc'"]) {
    assert.equal(classifyHeavyChildEnd(end({ stderr: `line\n${signature}\n` })).status, "OUT_OF_MEMORY", signature);
  }
  const crash = classifyHeavyChildEnd(end({ stderr: "segfault", exitCode: null, signal: "SIGSEGV" }));
  assert.equal(crash.status, "CRASHED");
  assert.match(crash.reason ?? "", /SIGSEGV/);
  assert.equal(classifyHeavyChildEnd(end({ stdout: `${D_HEAVY_RESULT_MARKER} {not json\n` })).status, "FAILED");
  for (const result of [crash, classifyHeavyChildEnd(end({ killedByWallCap: true }))]) {
    assert.equal(result.peakObservedRssBytes, null, "an unobserved peak is null, never guessed");
    assert.equal(result.evidenceCompleteness, null);
  }
});

void test("HC7: the environment record carries the honest host facts and the no-universal-limit note", () => {
  const record = recordHeavyEnvironment();
  assert.equal(record.platform, process.platform);
  assert.ok(record.totalMemoryBytes > 0 && record.logicalCores > 0);
  assert.match(record.note, /not a universal polygon limit/);
});
