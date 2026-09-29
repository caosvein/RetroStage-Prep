/**
 * Test category: progressive heavy-ladder SAFE-STOP mechanics (M9), on tiny
 * rungs only. The 6G-A hard cap, the three deterministic stop causes and the
 * "never start a rung after a stop" rule are proven with REAL worker jobs;
 * the opt-in progression itself is never run here.
 */
import assert from "node:assert/strict";
import { test } from "node:test";

import { createHarnessRunner } from "./jobs.ts";
import {
  HEAVY_EXTENDED_RUNG,
  HEAVY_PROGRESSION_RUNGS,
  HEAVY_TRIANGLE_HARD_CAP,
  assertWithinHardCap,
  rungTriangleCount,
  runProgressive,
  runSafeStopMechanics,
} from "./heavy-ladder.ts";
import type { MeasureContext } from "./measure-asset.ts";
import { computeMeshStats, uvSphereWelded } from "./mesh-generators.ts";
import { HarnessSetupError, buildHarnessToolchain } from "./recipes.ts";
import { projectLogicalEvidence, type CalibrationReport } from "./report.ts";

const ctx: MeasureContext = { runner: createHarnessRunner(), toolchain: buildHarnessToolchain(), runId: "rsp6ga-test", profile: "smoke" };

void test("the rung triangle formula matches the generator", () => {
  assert.equal(rungTriangleCount(8), computeMeshStats(uvSphereWelded({ rings: 8, segments: 8 })).triangleCount);
  assert.equal(rungTriangleCount(24), 2 * 24 * 23);
});

void test("every rung stays at or below the hard cap and the progression strictly grows (no 3M/10M/30M rung exists)", () => {
  assert.equal(HEAVY_TRIANGLE_HARD_CAP, 200_000);
  const counts = HEAVY_PROGRESSION_RUNGS.map((rung) => rungTriangleCount(rung.n));
  for (let index = 1; index < counts.length; index += 1) assert.ok((counts[index] ?? 0) > (counts[index - 1] ?? 0));
  for (const rung of [...HEAVY_PROGRESSION_RUNGS, HEAVY_EXTENDED_RUNG]) {
    assert.doesNotThrow(() => assertWithinHardCap(rung), rung.id);
    assert.ok(rungTriangleCount(rung.n) <= 200_000);
  }
  assert.ok(rungTriangleCount(HEAVY_EXTENDED_RUNG.n) > (counts[counts.length - 1] ?? 0));
});

void test("a rung above the hard cap is refused before anything runs", async () => {
  const tooBig = { id: "too-big", n: 400 };
  assert.throws(() => assertWithinHardCap(tooBig), HarnessSetupError);
  await assert.rejects(runProgressive(ctx, { rungs: [tooBig], wallBudgetMsPerRung: 1000, timeoutMsPerTier: 1000, familyId: "topology-loose" }), HarnessSetupError);
});

void test("a healthy tiny rung completes and the progression records no stop", async () => {
  const result = await runProgressive(ctx, { rungs: [{ id: "tiny-ok", n: 8 }], wallBudgetMsPerRung: 300_000, timeoutMsPerTier: 120_000, familyId: "topology-loose" });
  assert.equal(result.logical.stoppedAtRung, null);
  assert.equal(result.logical.stopCause, null);
  assert.equal(result.logical.rungs[0]?.status, "COMPLETED");
  assert.equal(result.logical.hardCapTriangles, HEAVY_TRIANGLE_HARD_CAP);
  for (const tier of result.logical.rungs[0]?.ladder?.tiers ?? []) assert.equal(tier.candidateKind, "GENERATED");
});

void test("safe-stop mechanics: each forced cause stops the progression at the first rung and leaves later rungs NOT_RUN", async () => {
  const { logical, diagnostic } = await runSafeStopMechanics(ctx);

  const wall = logical.forcedWallBudget;
  assert.equal(wall.stoppedAtRung, "tiny-a");
  assert.equal(wall.stopCause, "WALL_BUDGET_EXCEEDED");
  assert.equal(wall.rungs[0]?.status, "STOPPED_AFTER");
  assert.equal(wall.rungs[1]?.status, "NOT_RUN");
  assert.match(wall.rungs[1]?.notRunReason ?? "", /tiny-a/);
  assert.equal(wall.rungs[1]?.ladder, null);

  const timeout = logical.forcedTierTimeout;
  assert.equal(timeout.stoppedAtRung, "tiny-a");
  assert.equal(timeout.stopCause, "TERMINAL_JOB_STATE");
  const timeoutTiers = timeout.rungs[0]?.ladder?.tiers ?? [];
  assert.equal(timeoutTiers[0]?.jobState, "TIMED_OUT");
  assert.deepEqual(
    timeoutTiers.slice(1).map((tier) => tier.runState),
    ["NOT_RUN", "NOT_RUN"],
    "the production ladder leaves later tiers NOT_RUN after a terminal job state",
  );
  assert.equal(timeout.rungs[1]?.status, "NOT_RUN");

  const limit = logical.forcedResourceLimit;
  assert.equal(limit.stoppedAtRung, "tiny-a");
  assert.equal(limit.stopCause, "RESOURCE_LIMIT");
  assert.ok((limit.rungs[0]?.ladder?.tiers ?? []).some((tier) => tier.candidateKind === "RESOURCE_LIMIT"));
  assert.equal(limit.rungs[1]?.status, "NOT_RUN");

  for (const rungs of [diagnostic.forcedWallBudget, diagnostic.forcedTierTimeout, diagnostic.forcedResourceLimit]) {
    assert.ok((rungs[0]?.wallMs ?? -1) >= 0);
    assert.equal(rungs[1]?.wallMs, null, "a rung that never ran has no timing");
  }
});

void test("the logical safe-stop evidence contains no timing-like key (it passes the projection guard)", async () => {
  const { logical } = await runSafeStopMechanics(ctx);
  assert.doesNotThrow(() => projectLogicalEvidence({ logical, diagnostic: {} } as unknown as CalibrationReport));
});
