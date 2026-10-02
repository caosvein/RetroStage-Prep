/**
 * RSP-6G-D (D8): the PURE mechanics of the progressive heavy-source ladder.
 *
 * What a heavy run is: a sequence of size RUNGS, each executed ONCE, in its own isolated child process (see `d-heavy-runner.ts`), smallest first. This
 * module decides what runs, what stops the progression and what the completed rungs prove. It does no I/O, reads no clock and owns no memory probe: the
 * executor is injected (the real one spawns a child process; the tests use simulated metrics).
 *
 * THE RULES (declared before any heavy measurement was taken):
 *
 *  1. FIRST NON-OK STOPS. After the first rung that does not end `OK` no later rung is executed (`NOT_EXECUTED_AFTER_FIRST_NON_OK`). There is no retry, no
 *     relaxed second attempt and no skipping over a failure to try a larger rung.
 *  2. PREDICTED-MEMORY GUARD. Before a rung runs, the peak resident memory it would need is PREDICTED from the rungs that already completed `OK`
 *     (linear in triangles, and at least the secant slope of the two largest `OK` rungs, times a declared margin). A rung whose prediction exceeds the
 *     declared ceiling (a fraction of the host's physical memory) is NOT executed: it is recorded `NOT_EXECUTED_ABOVE_SAFE_BOUND`. The first rung has no
 *     prediction and always runs (it is the smallest). The guard exists so the harness never destabilizes the host; it proves nothing about a rung it
 *     skipped.
 *  3. NO EXTRAPOLATED PROOF. A bound derived from a ladder is the largest rung that actually completed `OK`; nothing above it is claimed safe or unsafe.
 *  4. HONEST NAMES. The memory figure is `peakObservedRssBytes`: the peak resident set size of the child process as observed by the operating system. It
 *     is not a heap figure and not a guarantee of anything on another machine.
 *  5. PRODUCT-TIMEOUT FIT. The harness runs every job with a generous timeout so a cost is OBSERVED instead of cut off; the PRODUCT's job timeouts are not
 *     generous. A rung that completes `OK` only counts toward an admission bound when each of its job stages, times a declared headroom factor, still fits
 *     inside the corresponding product timeout (`timeoutFitOf`). The first rung that completes `OK` but does not fit stops the progression exactly like a
 *     non-OK rung (later rungs: `NOT_EXECUTED_AFTER_FIRST_NON_OK`, reason names the non-fit): a larger rung cannot fit if a smaller one does not.
 *  6. PREDICTED-WALL GUARD. Like the memory guard, a rung whose predicted wall time (same progression only, linear/secant, declared margin) exceeds the
 *     declared per-rung wall cap is not executed (`NOT_EXECUTED_ABOVE_SAFE_BOUND`): the cap would only kill it after a pointless wait.
 *  7. DEEP PROBES. The ordinary rung at a deep-analysis budget's size lands a hair above the budget and skips the deep analysis. A probe re-runs that size with
 *     deep analysis admitted and only after the ordinary rung of the same size completed OK within the product timeouts (`decideDeepProbe`); it is how the
 *     product budgets are proven safe AT their values. A budget is never RAISED by this evidence (it is a safety ceiling, not a target).
 *
 * NOT product policy: the rung sizes, the prediction margin and the ceiling fraction are protocol constants of the heavy MEASUREMENT, recorded in the
 * evidence. The product's admission bounds are derived from the measured results (`deriveAdmissionBoundValues`) and stored in the calibrated catalog.
 */

export const D_HEAVY_VERSION = "rsp6gd.heavyLadder.v1" as const;

// ---------------------------------------------------------------------------
// Declared protocol constants (CALIBRATION_CANDIDATE sizes; not product values)
// ---------------------------------------------------------------------------

/** Declared safety margin applied to the predicted peak memory of the next rung. */
export const D_HEAVY_PREDICTION_MARGIN = 1.25 as const;
/** Declared fraction of the host's physical memory a predicted peak may use before the next rung is not executed. */
export const D_HEAVY_RSS_CEILING_FRACTION = 0.7 as const;
/** Declared wall-clock cap of one rung (the child process is killed at it; the rung is `TIMED_OUT`). */
export const D_HEAVY_WALL_TIMEOUT_MS_PER_RUNG = 25 * 60 * 1000;
/** Declared headroom: a job stage "fits" a product timeout when its observed wall time times this factor is at most the timeout (an ordinary shared laptop must not sit at the edge of a timeout). */
export const D_HEAVY_TIMEOUT_HEADROOM_FACTOR = 4 as const;

export const D_HEAVY_PROGRESSIONS = ["PER_PRIMITIVE_SIZE", "SOURCE_TOTAL_SIZE"] as const;
export type DHeavyProgression = (typeof D_HEAVY_PROGRESSIONS)[number];

export interface DHeavyRungPlan {
  readonly rungId: string;
  readonly progression: DHeavyProgression;
  /** Primitives in the source (all welded UV spheres of equal size); the ladder runs on primitive 0 only. */
  readonly primitiveCount: number;
  /** NOMINAL triangles per primitive (the realized sphere is the smallest welded UV sphere with at least this many). */
  readonly nominalTrianglesPerPrimitive: number;
  readonly nominalTotalTriangles: number;
}

function rung(progression: DHeavyProgression, rungId: string, primitiveCount: number, nominalTrianglesPerPrimitive: number): DHeavyRungPlan {
  return { rungId, progression, primitiveCount, nominalTrianglesPerPrimitive, nominalTotalTriangles: primitiveCount * nominalTrianglesPerPrimitive };
}

/** Progression 1: ONE primitive of growing size (per-primitive limits: deep analysis, preservation, quantization). */
export const D_HEAVY_PER_PRIMITIVE_RUNGS: readonly DHeavyRungPlan[] = [20_000, 50_000, 100_000, 200_000, 500_000, 1_000_000, 2_000_000, 3_000_000, 10_000_000, 30_000_000].map((triangles) => rung("PER_PRIMITIVE_SIZE", `P1-${String(triangles)}`, 1, triangles));

/** Progression 2: many primitives of a fixed size (source-level limits: cumulative deep analysis, whole-source memory). Totals line up with progression 1's sizes. */
export const D_HEAVY_SOURCE_TOTAL_PRIMITIVE_TRIANGLES = 100_000 as const;
export const D_HEAVY_SOURCE_TOTAL_RUNGS: readonly DHeavyRungPlan[] = [5, 10, 20, 30, 100, 300].map((count) => rung("SOURCE_TOTAL_SIZE", `P2-${String(count)}x${String(D_HEAVY_SOURCE_TOTAL_PRIMITIVE_TRIANGLES)}`, count, D_HEAVY_SOURCE_TOTAL_PRIMITIVE_TRIANGLES));

/** The product's two deep-analysis triangle budgets (read from the built intake job module by the runner; never hard-coded in a pure module). */
export interface DDeepAnalysisBudgets {
  readonly perPrimitive: number;
  readonly cumulativePerSource: number;
}

/**
 * Progression 3: the DEEP PROBES. With the product's deep-analysis budgets in force, the ordinary ladder rung at a budget's size is (sphere sizes being
 * discrete) a hair ABOVE the budget and so SKIPS the very deep analysis the budget exists to bound. A probe is that rung's size executed again with deep
 * analysis admitted (both budgets lifted to `D_HEAVY_LIFTED_DEEP_BUDGET`), so what it times is the deep analysis AT the budget. A probe never runs unless
 * the ordinary rung of the same size already completed within the declared safety guards (`decideDeepProbe`): it is a re-run of a size that is already
 * known not to endanger the host.
 */
export const D_HEAVY_LIFTED_DEEP_BUDGET = 1_000_000_000 as const;

export function deepProbePlans(budgets: DDeepAnalysisBudgets): readonly DHeavyRungPlan[] {
  const count = Math.max(1, Math.ceil(budgets.cumulativePerSource / D_HEAVY_SOURCE_TOTAL_PRIMITIVE_TRIANGLES));
  return [
    rung("PER_PRIMITIVE_SIZE", `DP-P1-${String(budgets.perPrimitive)}`, 1, budgets.perPrimitive),
    rung("SOURCE_TOTAL_SIZE", `DP-P2-${String(count)}x${String(D_HEAVY_SOURCE_TOTAL_PRIMITIVE_TRIANGLES)}`, count, D_HEAVY_SOURCE_TOTAL_PRIMITIVE_TRIANGLES),
  ];
}

// ---------------------------------------------------------------------------
// Vocabulary
// ---------------------------------------------------------------------------

export const D_HEAVY_EXECUTED_STATUSES = ["OK", "TIMED_OUT", "OUT_OF_MEMORY", "CRASHED", "REFUSED_RESOURCE_LIMIT", "FAILED"] as const;
export type DHeavyExecutedStatus = (typeof D_HEAVY_EXECUTED_STATUSES)[number];
export const D_HEAVY_NOT_EXECUTED_STATUSES = ["NOT_EXECUTED_ABOVE_SAFE_BOUND", "NOT_EXECUTED_AFTER_FIRST_NON_OK"] as const;
export type DHeavyNotExecutedStatus = (typeof D_HEAVY_NOT_EXECUTED_STATUSES)[number];
export type DHeavyRungStatus = DHeavyExecutedStatus | DHeavyNotExecutedStatus;

/** `FULL`: the deep topology analysis ran and every tier's candidate carries measured gate evidence. `REDUCED`: the rung completed, but some evidence is explicitly incomplete. */
export type DHeavyEvidenceCompleteness = "FULL" | "REDUCED";

/** What the injected executor reports for one executed rung (all figures observed, none predicted). */
export interface DHeavyObservation {
  readonly status: DHeavyExecutedStatus;
  readonly reason: string | null;
  readonly realizedTrianglesPerPrimitive: number | null;
  readonly realizedTotalTriangles: number | null;
  readonly sourceBytes: number | null;
  readonly evidenceCompleteness: DHeavyEvidenceCompleteness | null;
  /** Peak resident set size of the isolated child process, in bytes, as observed by the operating system; `null` when it could not be observed. */
  readonly peakObservedRssBytes: number | null;
  readonly wallMs: number | null;
  /** Host-observed wall time per stage (diagnostic; never part of logical evidence). */
  readonly stageWallMs: Readonly<Record<string, number>>;
}

/** The product's per-job timeouts (read by the runner from the intake package's exported defaults; never hard-coded here). */
export interface DHeavyProductTimeouts {
  /** Inspection job (the gltf-transform job family). */
  readonly inspectionMs: number;
  /** Preparation job (RSP-6B exact preparation). */
  readonly preparationMs: number;
  /** One candidate job. */
  readonly candidateMs: number;
}

export type DHeavyFitStage = "inspect" | "prepare" | "ladderSpecMax";

export interface DHeavyStageFit {
  readonly stage: DHeavyFitStage;
  /** `null` when the child did not observe the stage (then the stage does not fit: no evidence is not a fit). */
  readonly observedMs: number | null;
  readonly timeoutMs: number;
  readonly fits: boolean;
}

export interface DHeavyTimeoutFit {
  readonly headroomFactor: number;
  /** True only when EVERY stage was observed and fits. */
  readonly fits: boolean;
  readonly stages: readonly DHeavyStageFit[];
}

export interface DHeavyRungResult {
  readonly plan: DHeavyRungPlan;
  readonly status: DHeavyRungStatus;
  readonly reason: string | null;
  /** Present only for an executed rung. */
  readonly observation: DHeavyObservation | null;
  /** The peak-memory prediction the guard computed before the rung (`null` when there was none). */
  readonly predictedPeakRssBytes: number | null;
  /** The wall-time prediction the guard computed before the rung (`null` when there was none). */
  readonly predictedWallMs?: number | null;
  /** Present for an `OK` rung when the run carried the product timeouts. */
  readonly timeoutFit?: DHeavyTimeoutFit | null;
}

export interface DHeavyPolicy {
  /** Physical memory of the host in bytes, or `null` when unknown (then the guard cannot skip a rung; the executor's own limits still apply). */
  readonly hostMemoryBytes: number | null;
  readonly predictionMargin: number;
  readonly rssCeilingFraction: number;
  /** The product job timeouts the fit rule compares against, or `null` (then no fit is judged: every `OK` rung counts). */
  readonly productTimeouts?: DHeavyProductTimeouts | null;
}

export function declaredHeavyPolicy(hostMemoryBytes: number | null, productTimeouts: DHeavyProductTimeouts | null = null): DHeavyPolicy {
  return { hostMemoryBytes, predictionMargin: D_HEAVY_PREDICTION_MARGIN, rssCeilingFraction: D_HEAVY_RSS_CEILING_FRACTION, productTimeouts };
}

/** Rule 5: does each observed job stage, times the headroom factor, fit inside the product timeout of its job? A stage that was not observed does not fit. */
export function timeoutFitOf(observation: DHeavyObservation, timeouts: DHeavyProductTimeouts, headroomFactor: number = D_HEAVY_TIMEOUT_HEADROOM_FACTOR): DHeavyTimeoutFit {
  const stageFit = (stage: DHeavyFitStage, key: string, timeoutMs: number): DHeavyStageFit => {
    const observedMs = observation.stageWallMs[key] ?? null;
    return { stage, observedMs, timeoutMs, fits: observedMs !== null && observedMs * headroomFactor <= timeoutMs };
  };
  const stages = [stageFit("inspect", "inspect", timeouts.inspectionMs), stageFit("prepare", "prepare", timeouts.preparationMs), stageFit("ladderSpecMax", "ladderSpecMax", timeouts.candidateMs)];
  return { headroomFactor, fits: stages.every((entry) => entry.fits), stages };
}

/** A completed rung stops its progression when it is not `OK`, or when it is `OK` but does not fit the product timeouts (rule 5). */
function stopsProgression(result: DHeavyRungResult): boolean {
  if (result.status === "NOT_EXECUTED_ABOVE_SAFE_BOUND" || result.status === "NOT_EXECUTED_AFTER_FIRST_NON_OK") return false;
  if (result.status !== "OK") return true;
  return result.timeoutFit?.fits === false;
}

function stopReason(result: DHeavyRungResult): string {
  if (result.status !== "OK") return `the progression stopped at ${result.plan.rungId} (${result.status}); no later rung is executed and nothing is retried`;
  const failing = (result.timeoutFit?.stages ?? []).filter((entry) => !entry.fits).map((entry) => `${entry.stage}: ${entry.observedMs === null ? "not observed" : `${String(entry.observedMs)} ms x ${String(result.timeoutFit?.headroomFactor ?? 0)}`} > ${String(entry.timeoutMs)} ms`);
  return `the progression stopped at ${result.plan.rungId}: it completed OK but did not fit the product job timeouts with the declared headroom (${failing.join("; ")}); no later rung is executed and nothing is retried`;
}

// ---------------------------------------------------------------------------
// Prediction and decision
// ---------------------------------------------------------------------------

function totalTrianglesOf(result: DHeavyRungResult): number {
  return result.observation?.realizedTotalTriangles ?? result.plan.nominalTotalTriangles;
}

/**
 * A prediction for `nextTriangles` from observations of `OK` rungs: linear in total triangles from the largest observation, and at least the secant
 * extrapolation from the two largest (a superlinear trend is not hidden), times the declared margin. `null` with no usable observation (the first rung
 * is never predicted).
 */
function predictLinearSecant(points: readonly { readonly triangles: number; readonly value: number }[], nextTriangles: number, margin: number): number | null {
  const usable = [...points].sort((a, b) => a.triangles - b.triangles);
  const largest = usable[usable.length - 1];
  if (largest === undefined || largest.triangles <= 0) return null;
  let predicted = (largest.value / largest.triangles) * nextTriangles;
  const previous = usable[usable.length - 2];
  if (previous !== undefined && largest.triangles > previous.triangles) {
    const secant = largest.value + ((largest.value - previous.value) / (largest.triangles - previous.triangles)) * (nextTriangles - largest.triangles);
    predicted = Math.max(predicted, secant);
  }
  return Math.ceil(predicted * margin);
}

/** Rule 2: the predicted peak resident memory of `next` from the `OK` rungs that completed before it (any progression passed in). */
export function predictPeakRssBytes(completed: readonly DHeavyRungResult[], next: DHeavyRungPlan, margin: number = D_HEAVY_PREDICTION_MARGIN): number | null {
  const points = completed
    .filter((result) => result.status === "OK" && result.observation !== null && result.observation.peakObservedRssBytes !== null)
    .map((result) => ({ triangles: totalTrianglesOf(result), value: result.observation?.peakObservedRssBytes ?? 0 }));
  return predictLinearSecant(points, next.nominalTotalTriangles, margin);
}

/** Rule 6: the predicted wall time of `next` from the `OK` rungs of ITS OWN progression (a different progression has a different cost shape). */
export function predictWallMs(completed: readonly DHeavyRungResult[], next: DHeavyRungPlan, margin: number = D_HEAVY_PREDICTION_MARGIN): number | null {
  const points = completed
    .filter((result) => result.status === "OK" && result.observation !== null && result.observation.wallMs !== null && result.plan.progression === next.progression)
    .map((result) => ({ triangles: totalTrianglesOf(result), value: result.observation?.wallMs ?? 0 }));
  return predictLinearSecant(points, next.nominalTotalTriangles, margin);
}

export type DHeavyRungDecision =
  | { readonly execute: true; readonly predictedPeakRssBytes: number | null; readonly predictedWallMs: number | null }
  | { readonly execute: false; readonly status: DHeavyNotExecutedStatus; readonly reason: string; readonly predictedPeakRssBytes: number | null; readonly predictedWallMs: number | null };

/**
 * `predictionSeed` are results of ANOTHER progression of the same run: they inform the memory prediction only (an `OK` rung of any shape is a real
 * observation of this host) and never stop this progression (a failure elsewhere says nothing proven about this one).
 */
export function decideHeavyRung(completed: readonly DHeavyRungResult[], plan: DHeavyRungPlan, policy: DHeavyPolicy, predictionSeed: readonly DHeavyRungResult[] = []): DHeavyRungDecision {
  const stopper = completed.find(stopsProgression);
  if (stopper !== undefined) {
    return { execute: false, status: "NOT_EXECUTED_AFTER_FIRST_NON_OK", reason: stopReason(stopper), predictedPeakRssBytes: null, predictedWallMs: null };
  }
  const predicted = predictPeakRssBytes([...predictionSeed, ...completed], plan, policy.predictionMargin);
  const predictedWall = predictWallMs(completed, plan, policy.predictionMargin);
  if (predicted !== null && policy.hostMemoryBytes !== null) {
    const ceiling = Math.floor(policy.hostMemoryBytes * policy.rssCeilingFraction);
    if (predicted > ceiling) {
      return { execute: false, status: "NOT_EXECUTED_ABOVE_SAFE_BOUND", reason: `predicted peak resident memory ${String(predicted)} bytes exceeds the declared ceiling ${String(ceiling)} bytes (${String(policy.rssCeilingFraction)} of ${String(policy.hostMemoryBytes)} bytes of host memory); the rung was not executed and nothing is claimed about it`, predictedPeakRssBytes: predicted, predictedWallMs: predictedWall };
    }
  }
  if (predictedWall !== null && predictedWall > D_HEAVY_WALL_TIMEOUT_MS_PER_RUNG) {
    return { execute: false, status: "NOT_EXECUTED_ABOVE_SAFE_BOUND", reason: `predicted wall time ${String(predictedWall)} ms exceeds the declared per-rung wall cap ${String(D_HEAVY_WALL_TIMEOUT_MS_PER_RUNG)} ms; the rung was not executed and nothing is claimed about it`, predictedPeakRssBytes: predicted, predictedWallMs: predictedWall };
  }
  return { execute: true, predictedPeakRssBytes: predicted, predictedWallMs: predictedWall };
}

/**
 * Whether a deep probe may run: only when the ORDINARY rung of the same size (same progression, same nominal total) completed `OK` and fit the product
 * timeouts, or was REFUSED by the product itself (`REFUSED_RESOURCE_LIMIT`: the budget declined the size before any heavy work, which proves nothing about
 * the host). An ordinary rung that was not executed (above the safe bound, or after a non-OK) leaves the probe not executed with the same status; an
 * ordinary rung that ended in any other non-OK status or did not fit leaves it `NOT_EXECUTED_AFTER_FIRST_NON_OK`; with no ordinary rung of that size there is
 * no proof the size is safe, so the probe is `NOT_EXECUTED_ABOVE_SAFE_BOUND`. The memory and wall guards of `decideHeavyRung` still gate the probe. Pure.
 */
export function decideDeepProbe(ordinary: readonly DHeavyRungResult[], plan: DHeavyRungPlan): { readonly execute: true } | { readonly execute: false; readonly status: DHeavyNotExecutedStatus; readonly reason: string } {
  const sameSize = ordinary.find((result) => result.plan.progression === plan.progression && result.plan.nominalTotalTriangles === plan.nominalTotalTriangles);
  if (sameSize === undefined) {
    return { execute: false, status: "NOT_EXECUTED_ABOVE_SAFE_BOUND", reason: `no ordinary rung of the probe's size (${String(plan.nominalTotalTriangles)} nominal triangles) exists, so the size is not known to be safe; the probe was not executed and nothing is claimed about it` };
  }
  if (sameSize.status === "NOT_EXECUTED_ABOVE_SAFE_BOUND" || sameSize.status === "NOT_EXECUTED_AFTER_FIRST_NON_OK") {
    return { execute: false, status: sameSize.status, reason: `the ordinary rung ${sameSize.plan.rungId} of the same size was not executed (${sameSize.status}), so the probe was not executed either` };
  }
  // The product's own budget refuses the discrete sphere that sits just above it (a quick refusal before any heavy work): that proves nothing about the
  // host's capacity, and the probe is then the only way to measure the very size the budget is about. The probe is still gated by the memory / wall guards.
  if (sameSize.status === "REFUSED_RESOURCE_LIMIT") return { execute: true };
  if (stopsProgression(sameSize)) {
    return { execute: false, status: "NOT_EXECUTED_AFTER_FIRST_NON_OK", reason: `the ordinary rung ${sameSize.plan.rungId} of the same size did not complete OK within the product timeouts, so the probe was not executed (nothing is retried)` };
  }
  return { execute: true };
}

// ---------------------------------------------------------------------------
// The progression
// ---------------------------------------------------------------------------

export type DHeavyExecutor = (plan: DHeavyRungPlan) => Promise<DHeavyObservation>;

/**
 * Runs one progression, smallest rung first, each rung at most once. An executor that throws is a `FAILED` rung (the progression stops). Deterministic in
 * (plans, policy, executor results); no clock, no I/O, no retry.
 */
export async function runHeavyProgression(plans: readonly DHeavyRungPlan[], policy: DHeavyPolicy, executor: DHeavyExecutor, predictionSeed: readonly DHeavyRungResult[] = []): Promise<readonly DHeavyRungResult[]> {
  const results: DHeavyRungResult[] = [];
  for (const plan of plans) {
    const decision = decideHeavyRung(results, plan, policy, predictionSeed);
    if (!decision.execute) {
      results.push({ plan, status: decision.status, reason: decision.reason, observation: null, predictedPeakRssBytes: decision.predictedPeakRssBytes, predictedWallMs: decision.predictedWallMs, timeoutFit: null });
      continue;
    }
    let observation: DHeavyObservation;
    try {
      observation = await executor(plan);
    } catch (error) {
      observation = { status: "FAILED", reason: `the executor threw: ${error instanceof Error ? error.message : String(error)}`, realizedTrianglesPerPrimitive: null, realizedTotalTriangles: null, sourceBytes: null, evidenceCompleteness: null, peakObservedRssBytes: null, wallMs: null, stageWallMs: {} };
    }
    const timeoutFit = observation.status === "OK" && policy.productTimeouts !== null && policy.productTimeouts !== undefined ? timeoutFitOf(observation, policy.productTimeouts) : null;
    results.push({ plan, status: observation.status, reason: observation.reason, observation, predictedPeakRssBytes: decision.predictedPeakRssBytes, predictedWallMs: decision.predictedWallMs, timeoutFit });
  }
  return results;
}

// ---------------------------------------------------------------------------
// Classification of how an isolated child process ended (pure string handling; the parent owns the I/O)
// ---------------------------------------------------------------------------

/** The marker of the one result line the child prints. */
export const D_HEAVY_RESULT_MARKER = "D_HEAVY_RESULT" as const;

const OOM_SIGNATURE = /heap out of memory|ERR_WORKER_OUT_OF_MEMORY|Allocation failed|Array buffer allocation failed|std::bad_alloc|out of memory/i;

export interface DHeavyChildEnd {
  readonly stdout: string;
  readonly stderr: string;
  readonly killedByWallCap: boolean;
  readonly exitCode: number | null;
  readonly signal: string | null;
  readonly wallTimeoutMs: number;
  /** Parent-observed wall time of the rung. */
  readonly wallMs: number;
}

function lastLines(text: string, count: number): string {
  return text.split(/\r?\n/).filter((line) => line.length > 0).slice(-count).join(" | ");
}

function withoutResult(status: DHeavyExecutedStatus, reason: string, wallMs: number): DHeavyObservation {
  return { status, reason, realizedTrianglesPerPrimitive: null, realizedTotalTriangles: null, sourceBytes: null, evidenceCompleteness: null, peakObservedRssBytes: null, wallMs, stageWallMs: {} };
}

/**
 * How a rung's child ended, as one observation: its own result line wins (its status is the rung's status); otherwise the wall-clock cap is
 * `TIMED_OUT`; otherwise a memory-failure signature on stderr is `OUT_OF_MEMORY`; otherwise `CRASHED`. A malformed result line is `FAILED`.
 */
export function classifyHeavyChildEnd(end: DHeavyChildEnd): DHeavyObservation {
  const resultLine = end.stdout.split(/\r?\n/).reverse().find((line) => line.startsWith(`${D_HEAVY_RESULT_MARKER} `));
  if (resultLine !== undefined) {
    try {
      const parsed = JSON.parse(resultLine.slice(D_HEAVY_RESULT_MARKER.length + 1)) as DHeavyObservation;
      return { ...parsed, wallMs: parsed.wallMs ?? end.wallMs };
    } catch (error) {
      return withoutResult("FAILED", `the child's result line was not valid JSON: ${error instanceof Error ? error.message : String(error)}`, end.wallMs);
    }
  }
  if (end.killedByWallCap) return withoutResult("TIMED_OUT", `the rung exceeded the declared wall-clock cap of ${String(end.wallTimeoutMs)} ms and the child was killed`, end.wallMs);
  const tail = lastLines(end.stderr, 6);
  if (OOM_SIGNATURE.test(end.stderr)) return withoutResult("OUT_OF_MEMORY", `the child ended without a result and reported a memory failure (exit code ${String(end.exitCode)}, signal ${String(end.signal)}): ${tail}`, end.wallMs);
  return withoutResult("CRASHED", `the child ended without a result (exit code ${String(end.exitCode)}, signal ${String(end.signal)}): ${tail}`, end.wallMs);
}

// ---------------------------------------------------------------------------
// Summary and admission-bound derivation
// ---------------------------------------------------------------------------

export interface DHeavySummary {
  /** Rungs that completed `OK` but did not fit the product job timeouts with the declared headroom: they support no bound (rule 5). */
  readonly okRungsExceedingProductTimeouts: readonly string[];
  readonly progression: DHeavyProgression | "MIXED";
  readonly executedRungCount: number;
  readonly okRungCount: number;
  readonly firstNonOk: { readonly rungId: string; readonly status: DHeavyRungStatus } | null;
  readonly notExecuted: readonly { readonly rungId: string; readonly status: DHeavyNotExecutedStatus }[];
  readonly largestOkTotalTriangles: number | null;
  readonly largestOkTrianglesPerPrimitive: number | null;
  readonly largestFullEvidenceOkTotalTriangles: number | null;
  readonly largestFullEvidenceOkTrianglesPerPrimitive: number | null;
  readonly largestOkSourceBytes: number | null;
  readonly peakObservedRssBytesMax: number | null;
}

function maxOrNull(values: readonly (number | null)[]): number | null {
  let best: number | null = null;
  for (const value of values) if (value !== null && (best === null || value > best)) best = value;
  return best;
}

export function summarizeHeavyProgression(results: readonly DHeavyRungResult[]): DHeavySummary {
  const progressions = new Set(results.map((result) => result.plan.progression));
  // Rule 5: only an `OK` rung that fits the product timeouts (or was run without product timeouts) supports a bound.
  const ok = results.filter((result) => result.status === "OK" && result.observation !== null && result.timeoutFit?.fits !== false);
  const full = ok.filter((result) => result.observation?.evidenceCompleteness === "FULL");
  const firstNonOk = results.find((result) => result.status !== "OK" && result.status !== "NOT_EXECUTED_ABOVE_SAFE_BOUND" && result.status !== "NOT_EXECUTED_AFTER_FIRST_NON_OK");
  const okButNotFitting = results.filter((result) => result.status === "OK" && result.timeoutFit?.fits === false).map((result) => result.plan.rungId);
  return {
    okRungsExceedingProductTimeouts: okButNotFitting,
    progression: progressions.size === 1 ? ([...progressions][0] ?? "MIXED") : "MIXED",
    executedRungCount: results.filter((result) => result.observation !== null).length,
    okRungCount: ok.length,
    firstNonOk: firstNonOk === undefined ? null : { rungId: firstNonOk.plan.rungId, status: firstNonOk.status },
    notExecuted: results.flatMap((result) => (result.status === "NOT_EXECUTED_ABOVE_SAFE_BOUND" || result.status === "NOT_EXECUTED_AFTER_FIRST_NON_OK" ? [{ rungId: result.plan.rungId, status: result.status }] : [])),
    largestOkTotalTriangles: maxOrNull(ok.map((result) => result.observation?.realizedTotalTriangles ?? null)),
    largestOkTrianglesPerPrimitive: maxOrNull(ok.map((result) => result.observation?.realizedTrianglesPerPrimitive ?? null)),
    largestFullEvidenceOkTotalTriangles: maxOrNull(full.map((result) => result.observation?.realizedTotalTriangles ?? null)),
    largestFullEvidenceOkTrianglesPerPrimitive: maxOrNull(full.map((result) => result.observation?.realizedTrianglesPerPrimitive ?? null)),
    largestOkSourceBytes: maxOrNull(ok.map((result) => result.observation?.sourceBytes ?? null)),
    peakObservedRssBytesMax: maxOrNull(results.map((result) => result.observation?.peakObservedRssBytes ?? null)),
  };
}

export interface DAdmissionBoundValue {
  readonly value: number | null;
  /** The measured rung(s) the value is the maximum of; `null` value means nothing completed that supports the bound. */
  readonly basis: string;
}

export interface DAdmissionBoundValues {
  readonly maxSourceBytes: DAdmissionBoundValue;
  readonly fullEvidenceMaxSourceTriangles: DAdmissionBoundValue;
  readonly fullEvidenceMaxPrimitiveTriangles: DAdmissionBoundValue;
  readonly reducedEvidenceMaxSourceTriangles: DAdmissionBoundValue;
  readonly reducedEvidenceMaxPrimitiveTriangles: DAdmissionBoundValue;
}

/**
 * The admission bounds the measured ladders prove: each is the largest rung that actually completed `OK` (rule 3: nothing extrapolated). A single-primitive
 * source is also a source, so the source-level bounds are never below the per-primitive ones; the reduced-evidence bounds are never below the full ones.
 */
export function deriveAdmissionBoundValues(perPrimitive: DHeavySummary, sourceTotal: DHeavySummary): DAdmissionBoundValues {
  const bytes = maxOrNull([perPrimitive.largestOkSourceBytes, sourceTotal.largestOkSourceBytes]);
  const fullPrimitive = perPrimitive.largestFullEvidenceOkTrianglesPerPrimitive;
  const reducedPrimitive = maxOrNull([perPrimitive.largestOkTrianglesPerPrimitive, fullPrimitive]);
  const fullSource = maxOrNull([sourceTotal.largestFullEvidenceOkTotalTriangles, perPrimitive.largestFullEvidenceOkTotalTriangles]);
  const reducedSource = maxOrNull([sourceTotal.largestOkTotalTriangles, perPrimitive.largestOkTotalTriangles, fullSource]);
  const basis = (label: string, value: number | null): DAdmissionBoundValue => ({ value, basis: value === null ? `${label}: no rung completed OK with that evidence level` : `${label}: the largest rung that completed OK` });
  return {
    maxSourceBytes: basis("source bytes of the largest source that completed OK (any evidence level)", bytes),
    fullEvidenceMaxSourceTriangles: basis("total triangles of the largest source that completed OK with FULL evidence", fullSource),
    fullEvidenceMaxPrimitiveTriangles: basis("triangles of the largest single primitive that completed OK with FULL evidence", fullPrimitive),
    reducedEvidenceMaxSourceTriangles: basis("total triangles of the largest source that completed OK (any evidence level)", reducedSource),
    reducedEvidenceMaxPrimitiveTriangles: basis("triangles of the largest single primitive that completed OK (any evidence level)", reducedPrimitive),
  };
}
