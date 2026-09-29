/**
 * M9: progressive heavy-ladder SAFE-STOP mechanics, on small rungs only.
 *
 * What this measures is the STOPPING behavior of a progressive run, not
 * product performance: a run that walks up a ladder of increasingly large
 * rungs must stop cleanly, record why, and never start a rung it should
 * not. Stop causes exercised:
 *
 *   TERMINAL_JOB_STATE      a tier job ended TIMED_OUT/FAILED/CANCELLED
 *                           (the production ladder then leaves later tiers NOT_RUN);
 *   RESOURCE_LIMIT          a tier's candidate outcome was RESOURCE_LIMIT
 *                           (a larger rung would only hit the same limit);
 *   WALL_BUDGET_EXCEEDED    a rung took longer than the harness wall budget.
 *
 * HARD SCOPE LIMITS (6G-A): no rung may exceed HEAVY_TRIANGLE_HARD_CAP
 * triangles (the 3M/10M/30M rungs belong to a later slice), no product budget
 * or timeout is changed (the production defaults are untouched; the harness
 * passes its own explicit values), and nothing here stresses memory: the RSS
 * after each rung is recorded only as a diagnostic.
 *
 * Heavy mode is opt-in (`geometry:calibrate --heavy`); the canonical
 * `validate` sequence exercises only the tiny mechanics probes, never the
 * progression.
 */
import { performance } from "node:perf_hooks";
import { buildSource, primitiveFromMesh, sourceDigest } from "./gltf-source.ts";
import * as gen from "./mesh-generators.ts";
import { deriveBudgets, type HarnessExecutionBudgets } from "./budgets.ts";
import type { LadderLogicalEvidence } from "./evidence.ts";
import { findFamily } from "./grid.ts";
import { buildTargetContext, runFamily, type MeasureContext } from "./measure-asset.ts";
import { HarnessSetupError } from "./recipes.ts";
import type { BuiltCorpusAsset, CorpusEntry } from "./corpus.ts";

/** No 6G-A rung may exceed this many triangles. */
export const HEAVY_TRIANGLE_HARD_CAP = 200_000 as const;

export type StopCause = "TERMINAL_JOB_STATE" | "RESOURCE_LIMIT" | "WALL_BUDGET_EXCEEDED";

export interface RungSpec {
  readonly id: string;
  /** Rings = segments of a welded UV sphere; triangles = 2 * n * (n - 1). */
  readonly n: number;
}

export interface ProgressiveConfig {
  readonly rungs: readonly RungSpec[];
  /** Harness safety stop: a rung slower than this ends the progression (diagnostic, environment dependent). */
  readonly wallBudgetMsPerRung: number;
  readonly timeoutMsPerTier: number;
  /** Optional override of the derived budgets (the RESOURCE_LIMIT probe uses tiny domain limits). */
  readonly budgetOverride?: (derived: HarnessExecutionBudgets) => HarnessExecutionBudgets;
  readonly familyId: string;
}

export interface RungLogical {
  readonly rungId: string;
  readonly triangleCount: number;
  readonly status: "COMPLETED" | "STOPPED_AFTER" | "NOT_RUN";
  readonly stopCause: StopCause | null;
  readonly notRunReason: string | null;
  readonly ladder: LadderLogicalEvidence | null;
}

export interface ProgressiveLogical {
  readonly familyId: string;
  readonly hardCapTriangles: number;
  readonly rungs: readonly RungLogical[];
  readonly stoppedAtRung: string | null;
  readonly stopCause: StopCause | null;
}

export interface RungDiagnostic {
  readonly rungId: string;
  readonly wallMs: number | null;
  readonly rssBytesAfter: number | null;
}

export interface ProgressiveMeasurement {
  readonly logical: ProgressiveLogical;
  readonly diagnostic: { readonly rungs: readonly RungDiagnostic[] };
}

export function rungTriangleCount(n: number): number {
  return 2 * n * (n - 1);
}

export function assertWithinHardCap(rung: RungSpec): void {
  if (rungTriangleCount(rung.n) > HEAVY_TRIANGLE_HARD_CAP) {
    throw new HarnessSetupError(`rung ${rung.id} has ${String(rungTriangleCount(rung.n))} triangles, above the 6G-A hard cap of ${String(HEAVY_TRIANGLE_HARD_CAP)} (larger rungs belong to a later slice)`);
  }
}

function rungAsset(rung: RungSpec): BuiltCorpusAsset {
  assertWithinHardCap(rung);
  const mesh = gen.uvSphereWelded({ rings: rung.n, segments: rung.n });
  const source = buildSource({ meshes: [{ name: rung.id, primitives: [primitiveFromMesh(mesh)] }] });
  const entry: CorpusEntry = {
    id: `heavy-${rung.id}`,
    layer: "L1",
    categories: ["heavy-progression"],
    description: `M9 rung ${rung.id}`,
    generator: `uvSphereWelded({rings:${String(rung.n)},segments:${String(rung.n)}})`,
    profile: "extended",
    roles: [],
    targets: [{ meshIndex: 0, primitiveIndex: 0 }],
    build: () => ({ meshes: [] }),
  };
  return { entry, source, digest: sourceDigest(source) };
}

/** Rungs of the opt-in heavy progression (all at or below the hard cap). */
export const HEAVY_PROGRESSION_RUNGS: readonly RungSpec[] = [
  { id: "rung-1k", n: 24 },
  { id: "rung-5k", n: 50 },
  { id: "rung-20k", n: 100 },
  { id: "rung-50k", n: 158 },
  { id: "rung-100k", n: 224 },
];

/** The rung added to the progression by the `extended` profile. */
export const HEAVY_EXTENDED_RUNG: RungSpec = { id: "rung-200k", n: 316 };

function stopCauseOf(ladder: LadderLogicalEvidence): StopCause | null {
  if (ladder.tiers.some((tier) => tier.runState === "RAN" && tier.jobState !== "CANDIDATE_OUTCOME")) return "TERMINAL_JOB_STATE";
  if (ladder.tiers.some((tier) => tier.candidateKind === "RESOURCE_LIMIT")) return "RESOURCE_LIMIT";
  return null;
}

export async function runProgressive(ctx: MeasureContext, config: ProgressiveConfig): Promise<ProgressiveMeasurement> {
  const family = findFamily(config.familyId);
  const logical: RungLogical[] = [];
  const diagnostics: RungDiagnostic[] = [];
  let stopped: { readonly rungId: string; readonly cause: StopCause } | undefined;
  for (const rung of config.rungs) {
    assertWithinHardCap(rung);
    const triangleCount = rungTriangleCount(rung.n);
    if (stopped !== undefined) {
      logical.push({ rungId: rung.id, triangleCount, status: "NOT_RUN", stopCause: null, notRunReason: `progression stopped after ${stopped.rungId} (${stopped.cause})`, ladder: null });
      diagnostics.push({ rungId: rung.id, wallMs: null, rssBytesAfter: null });
      continue;
    }
    const asset = rungAsset(rung);
    const target = { meshIndex: 0, primitiveIndex: 0 } as const;
    const tc = await buildTargetContext(ctx, asset, target);
    const derived = deriveBudgets(asset.source.counts, 4, config.timeoutMsPerTier);
    const budgets = config.budgetOverride === undefined ? derived : config.budgetOverride(derived);
    const started = performance.now();
    const result = await runFamily(tc, family, "HONEST", { budgets, timeoutMsPerTier: config.timeoutMsPerTier, runIdSuffix: "m9" });
    const wallMs = performance.now() - started;
    const ladder = result.logical.ladder;
    const cause: StopCause | null = ladder === null ? null : (stopCauseOf(ladder) ?? (wallMs > config.wallBudgetMsPerRung ? "WALL_BUDGET_EXCEEDED" : null));
    logical.push({ rungId: rung.id, triangleCount, status: cause === null ? "COMPLETED" : "STOPPED_AFTER", stopCause: cause, notRunReason: null, ladder });
    diagnostics.push({ rungId: rung.id, wallMs, rssBytesAfter: process.memoryUsage().rss });
    if (cause !== null) stopped = { rungId: rung.id, cause };
  }
  return {
    logical: { familyId: family.id, hardCapTriangles: HEAVY_TRIANGLE_HARD_CAP, rungs: logical, stoppedAtRung: stopped?.rungId ?? null, stopCause: stopped?.cause ?? null },
    diagnostic: { rungs: diagnostics },
  };
}

/** The three deterministic stop-cause probes, on tiny rungs (safe inside `validate`). */
export interface SafeStopMechanicsLogical {
  readonly forcedWallBudget: ProgressiveLogical;
  readonly forcedTierTimeout: ProgressiveLogical;
  readonly forcedResourceLimit: ProgressiveLogical;
}

export interface SafeStopMechanicsMeasurement {
  readonly logical: SafeStopMechanicsLogical;
  readonly diagnostic: { readonly forcedWallBudget: readonly RungDiagnostic[]; readonly forcedTierTimeout: readonly RungDiagnostic[]; readonly forcedResourceLimit: readonly RungDiagnostic[] };
}

const TINY_RUNGS: readonly RungSpec[] = [
  { id: "tiny-a", n: 8 },
  { id: "tiny-b", n: 12 },
];

export async function runSafeStopMechanics(ctx: MeasureContext): Promise<SafeStopMechanicsMeasurement> {
  const forcedWallBudget = await runProgressive(ctx, { rungs: TINY_RUNGS, wallBudgetMsPerRung: 0, timeoutMsPerTier: 120_000, familyId: "topology-loose" });
  // A 1 ms tier timeout always fires before a worker thread can even start.
  const forcedTierTimeout = await runProgressive(ctx, { rungs: TINY_RUNGS, wallBudgetMsPerRung: 120_000, timeoutMsPerTier: 1, familyId: "topology-loose" });
  const forcedResourceLimit = await runProgressive(ctx, {
    rungs: TINY_RUNGS,
    wallBudgetMsPerRung: 120_000,
    timeoutMsPerTier: 120_000,
    familyId: "topology-loose",
    budgetOverride: (derived) => ({ ...derived, domain: { maxInputVertexCount: 10, maxInputTriangleCount: 10 } }),
  });
  return {
    logical: { forcedWallBudget: forcedWallBudget.logical, forcedTierTimeout: forcedTierTimeout.logical, forcedResourceLimit: forcedResourceLimit.logical },
    diagnostic: { forcedWallBudget: forcedWallBudget.diagnostic.rungs, forcedTierTimeout: forcedTierTimeout.diagnostic.rungs, forcedResourceLimit: forcedResourceLimit.diagnostic.rungs },
  };
}
