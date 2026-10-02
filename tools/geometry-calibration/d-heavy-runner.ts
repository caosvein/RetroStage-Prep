/**
 * RSP-6G-D (D8): the PARENT side of the isolated heavy ladder. It spawns `d-heavy-child.ts` once per rung, watches it from outside (a wall-clock cap
 * and the exit status), and turns whatever happened into one `DHeavyObservation` (`classifyHeavyChildEnd` in the pure mechanics module decides which).
 * It also records the environment the numbers were measured on.
 *
 * An out-of-memory crash, a hang or a hard crash ends the CHILD process only; the parent classifies it (its own result line, the wall-clock cap, a
 * memory-failure signature, or a plain crash).
 *
 * This is I/O and clock code and lives outside the logical modules; `d-heavy-mechanics.ts` decides what runs and when the progression stops.
 */
import { spawn } from "node:child_process";
import os from "node:os";
import { performance } from "node:perf_hooks";
import { fileURLToPath } from "node:url";
import { gltfTransformJobModule, intake } from "./built-packages.ts";
import type { DHeavyChildConfig } from "./d-heavy-child.ts";
import {
  D_HEAVY_LIFTED_DEEP_BUDGET,
  D_HEAVY_PER_PRIMITIVE_RUNGS,
  D_HEAVY_SOURCE_TOTAL_RUNGS,
  D_HEAVY_VERSION,
  D_HEAVY_WALL_TIMEOUT_MS_PER_RUNG,
  classifyHeavyChildEnd,
  declaredHeavyPolicy,
  decideDeepProbe,
  deepProbePlans,
  deriveAdmissionBoundValues,
  runHeavyProgression,
  summarizeHeavyProgression,
  type DAdmissionBoundValues,
  type DDeepAnalysisBudgets,
  type DHeavyExecutor,
  type DHeavyObservation,
  type DHeavyPolicy,
  type DHeavyProductTimeouts,
  type DHeavyRungPlan,
  type DHeavyRungResult,
  type DHeavySummary,
} from "./d-heavy-mechanics.ts";

/** Declared V8 old-space cap of the child (the same order as the repository's own validation runs); external (typed-array) memory is NOT capped by it. */
export const D_HEAVY_CHILD_MAX_OLD_SPACE_MB = 4096 as const;

const CHILD_PATH = fileURLToPath(new URL("./d-heavy-child.ts", import.meta.url));

/** The product's current per-job timeouts, READ from the built intake package (the harness never copies a product value). */
export function readProductTimeouts(): DHeavyProductTimeouts {
  return { inspectionMs: intake.DEFAULT_GLTF_TRANSFORM_JOB_TIMEOUT_MS, preparationMs: intake.DEFAULT_GEOMETRY_PREPARATION_JOB_TIMEOUT_MS, candidateMs: intake.DEFAULT_GEOMETRY_CANDIDATE_JOB_TIMEOUT_MS };
}

/** The product's current deep-analysis triangle budgets (the two values labelled PROVISIONAL before RSP-6G-D), READ from the built job module. */
export function readProductDeepAnalysisBudgets(): DDeepAnalysisBudgets {
  return { perPrimitive: gltfTransformJobModule.DEFAULT_GEOMETRY_DEEP_ANALYSIS_TRIANGLE_BUDGET, cumulativePerSource: gltfTransformJobModule.DEFAULT_GEOMETRY_DEEP_ANALYSIS_CUMULATIVE_TRIANGLE_BUDGET_PER_SOURCE };
}

export interface DHeavyEnvironmentRecord {
  readonly nodeVersion: string;
  readonly platform: string;
  readonly osRelease: string;
  readonly arch: string;
  readonly logicalCores: number;
  readonly cpuModel: string;
  readonly totalMemoryBytes: number;
  readonly freeMemoryBytesAtStart: number;
  readonly childMaxOldSpaceMb: number;
  readonly note: string;
}

export function recordHeavyEnvironment(): DHeavyEnvironmentRecord {
  const cpus = os.cpus();
  return {
    nodeVersion: process.version,
    platform: process.platform,
    osRelease: os.release(),
    arch: process.arch,
    logicalCores: cpus.length,
    cpuModel: cpus[0]?.model ?? "unknown",
    totalMemoryBytes: os.totalmem(),
    freeMemoryBytesAtStart: os.freemem(),
    childMaxOldSpaceMb: D_HEAVY_CHILD_MAX_OLD_SPACE_MB,
    note: "Heavy figures describe THIS host class under isolated, sequential execution of a synthetic welded-sphere source; they are not a universal polygon limit and not a statement about any other machine or content.",
  };
}

/** The executor that runs one rung in an isolated child process. */
export function createChildProcessExecutor(config: DHeavyChildConfig, options: { readonly wallTimeoutMs?: number; readonly log?: (line: string) => void } = {}): DHeavyExecutor {
  const wallTimeoutMs = options.wallTimeoutMs ?? D_HEAVY_WALL_TIMEOUT_MS_PER_RUNG;
  const log = options.log ?? ((): void => undefined);
  return (plan: DHeavyRungPlan): Promise<DHeavyObservation> =>
    new Promise((resolve) => {
      const started = performance.now();
      log(`D heavy rung ${plan.rungId} starting (nominal ${String(plan.nominalTotalTriangles)} triangles in ${String(plan.primitiveCount)} primitive(s))`);
      const child = spawn(process.execPath, [`--max-old-space-size=${String(D_HEAVY_CHILD_MAX_OLD_SPACE_MB)}`, CHILD_PATH, JSON.stringify({ plan, config })], { stdio: ["ignore", "pipe", "pipe"], windowsHide: true });
      let stdout = "";
      let stderr = "";
      let killedByWallCap = false;
      let settled = false;
      child.stdout.on("data", (chunk: Buffer) => {
        stdout += chunk.toString("utf8");
        if (stdout.length > 4_000_000) stdout = stdout.slice(-2_000_000);
      });
      child.stderr.on("data", (chunk: Buffer) => {
        stderr += chunk.toString("utf8");
        if (stderr.length > 200_000) stderr = stderr.slice(-100_000);
      });
      const timer = setTimeout(() => {
        killedByWallCap = true;
        child.kill();
      }, wallTimeoutMs);
      const finish = (observation: DHeavyObservation): void => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        log(`D heavy rung ${plan.rungId} ended ${observation.status} in ${String(Math.round(performance.now() - started))} ms`);
        resolve(observation);
      };
      child.on("error", (error) => finish({ status: "FAILED", reason: `the child process could not be started: ${error.message}`, realizedTrianglesPerPrimitive: null, realizedTotalTriangles: null, sourceBytes: null, evidenceCompleteness: null, peakObservedRssBytes: null, wallMs: Math.round(performance.now() - started), stageWallMs: {} }));
      child.on("close", (code, signal) => finish(classifyHeavyChildEnd({ stdout, stderr, killedByWallCap, exitCode: code, signal, wallTimeoutMs, wallMs: Math.round(performance.now() - started) })));
    });
}

export interface DHeavyProgressionRecord {
  readonly results: readonly DHeavyRungResult[];
  readonly summary: DHeavySummary;
}

export interface DHeavyEvidence {
  readonly version: typeof D_HEAVY_VERSION;
  readonly environment: DHeavyEnvironmentRecord;
  readonly policy: DHeavyPolicy;
  readonly childConfig: DHeavyChildConfig;
  readonly perPrimitive: DHeavyProgressionRecord;
  readonly sourceTotal: DHeavyProgressionRecord;
  /** The deep probes (deep analysis admitted at the product budgets' sizes); a probe that was not eligible to run is recorded with its not-executed status. */
  readonly deepProbes: DHeavyProgressionRecord;
  /** The product deep-analysis budgets the ordinary rungs ran under (`childConfig.deepPerPrimitive` / `deepCumulative`) and the probes were sized from. */
  readonly deepAnalysisBudgets: DDeepAnalysisBudgets;
  readonly admissionBounds: DAdmissionBoundValues;
}

export interface DHeavyRunOptions {
  readonly log?: (line: string) => void;
  readonly wallTimeoutMs?: number;
  /** Executor for the ordinary rungs (default: the isolated child process with `config`). */
  readonly executor?: DHeavyExecutor;
  /** Executor for the deep probes (default: the isolated child process with both deep budgets lifted). */
  readonly probeExecutor?: DHeavyExecutor;
  readonly environment?: DHeavyEnvironmentRecord;
  readonly productTimeouts?: DHeavyProductTimeouts | null;
}

/**
 * Runs the progressions sequentially (never concurrently: the figures are timings and memory peaks) and derives the admission bound values. The ordinary
 * ladders run with `config` (the product deep-analysis budgets in force); the deep probes run afterwards with both budgets lifted.
 */
export async function runHeavyEvidence(config: DHeavyChildConfig, options: DHeavyRunOptions = {}): Promise<DHeavyEvidence> {
  const environment = options.environment ?? recordHeavyEnvironment();
  const policy = declaredHeavyPolicy(environment.totalMemoryBytes, options.productTimeouts === undefined ? readProductTimeouts() : options.productTimeouts);
  const childOptions = { ...(options.wallTimeoutMs === undefined ? {} : { wallTimeoutMs: options.wallTimeoutMs }), ...(options.log === undefined ? {} : { log: options.log }) };
  const executor = options.executor ?? createChildProcessExecutor(config, childOptions);
  const probeExecutor = options.probeExecutor ?? createChildProcessExecutor({ ...config, deepPerPrimitive: D_HEAVY_LIFTED_DEEP_BUDGET, deepCumulative: D_HEAVY_LIFTED_DEEP_BUDGET }, childOptions);
  const perPrimitiveResults = await runHeavyProgression(D_HEAVY_PER_PRIMITIVE_RUNGS, policy, executor);
  // The first progression's OK rungs seed the second one's memory prediction (real observations of this host), so the second never starts blind.
  const sourceTotalResults = await runHeavyProgression(D_HEAVY_SOURCE_TOTAL_RUNGS, policy, executor, perPrimitiveResults);
  const deepAnalysisBudgets: DDeepAnalysisBudgets = { perPrimitive: config.deepPerPrimitive, cumulativePerSource: config.deepCumulative };
  const probeResults: DHeavyRungResult[] = [];
  const ordinary = [...perPrimitiveResults, ...sourceTotalResults];
  for (const plan of deepProbePlans(deepAnalysisBudgets)) {
    const decision = decideDeepProbe(ordinary, plan);
    if (!decision.execute) {
      probeResults.push({ plan, status: decision.status, reason: decision.reason, observation: null, predictedPeakRssBytes: null, predictedWallMs: null, timeoutFit: null });
      continue;
    }
    // One plan per call: each probe is its own progression of one rung (the memory prediction is seeded by every ordinary rung that completed).
    probeResults.push(...(await runHeavyProgression([plan], policy, probeExecutor, ordinary)));
  }
  const perPrimitive: DHeavyProgressionRecord = { results: perPrimitiveResults, summary: summarizeHeavyProgression(perPrimitiveResults) };
  const sourceTotal: DHeavyProgressionRecord = { results: sourceTotalResults, summary: summarizeHeavyProgression(sourceTotalResults) };
  const deepProbes: DHeavyProgressionRecord = { results: probeResults, summary: summarizeHeavyProgression(probeResults) };
  return { version: D_HEAVY_VERSION, environment, policy, childConfig: config, perPrimitive, sourceTotal, deepProbes, deepAnalysisBudgets, admissionBounds: deriveAdmissionBoundValues(perPrimitive.summary, sourceTotal.summary) };
}
