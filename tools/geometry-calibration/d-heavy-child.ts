/**
 * RSP-6G-D (D8): the ISOLATED heavy-rung executor. One process runs ONE rung: it builds one synthetic source, runs the REAL production job path on
 * it (inspection with the candidate deep-analysis budgets, the exact RSP-6B preparation + DF-1 resolution, and a three-tier candidate ladder carrying
 * every operation kind: simplification with preservation evaluation and the full-coverage gate, position quantization, NORMAL and TEXCOORD
 * quantization), and prints one `D_HEAVY_RESULT <json>` line.
 *
 * Isolation is the point: the parent (`d-heavy-runner.ts`) watches the process from outside, so an out-of-memory crash or a hang ends THIS process and is
 * recorded as the rung's status, never the harness. Heavy mode is opt-in (`geometry:calibration:heavy`) and is never part of `pnpm test` / `validate`
 * beyond a tiny end-to-end smoke rung.
 *
 * The values used to SHAPE the ladder (retention fractions, the grid mid-points for the precision operations) only make the ladder carry every
 * operation so its cost is representative; they are cost-shape inputs, never results and never product numbers. Timings and the peak resident set
 * size are DIAGNOSTIC (host dependent).
 */
import { performance } from "node:perf_hooks";
import { pathToFileURL } from "node:url";
import { dBudgets, assembleDPrepared, runSimplificationSpecs, type DCandidateSpec } from "./d-measure-core.ts";
import {
  D_DEFAULT_INTENT_ID,
  D_NORMAL_LEVEL_CANDIDATES,
  D_POSITION_STEP_DIAGONAL_FRACTION_CANDIDATES,
  D_TARGET_ERROR_CANDIDATES,
  D_TEXCOORD_STEP_CANDIDATES,
  type DFixture,
} from "./d-protocol.ts";
import { D_HEAVY_RESULT_MARKER, type DHeavyEvidenceCompleteness, type DHeavyExecutedStatus, type DHeavyObservation, type DHeavyRungPlan } from "./d-heavy-mechanics.ts";
import type { BuiltCorpusAsset, CorpusEntry } from "./corpus.ts";
import { buildSource, gltfRootBytes, primitiveFromMesh, sourceDigest } from "./gltf-source.ts";
import { createHarnessRunner } from "./jobs.ts";
import { buildTargetContext } from "./measure-asset.ts";
import * as gen from "./mesh-generators.ts";
import { buildPolicyMechanicsToolchain } from "./recipes.ts";

export interface DHeavyChildConfig {
  /** Square raster edge of the rig the ladder evaluates against (a cost input; the calibrated raster size). */
  readonly rasterEdge: number;
  /** The candidate deep-analysis budgets the inspection and preparation run with (the existing intake defaults are 500_000 / 2_000_000). */
  readonly deepPerPrimitive: number;
  readonly deepCumulative: number;
  /** Per-job worker timeout: generous, so the cost is OBSERVED instead of cut off. */
  readonly timeoutMsPerJob: number;
}

export interface DHeavyChildInput {
  readonly plan: DHeavyRungPlan;
  readonly config: DHeavyChildConfig;
}

/** The smallest welded UV sphere (n rings x n segments, 2n(n-1) triangles) with at least `triangles` triangles. */
export function ringsForTriangles(triangles: number): number {
  let n = 3;
  while (2 * n * (n - 1) < triangles) n += 1;
  return n;
}

const HEAVY_FIXTURE_CLASS: DFixture["fixtureClass"] = "CORE_PROP";

function buildHeavyAsset(plan: DHeavyRungPlan): { readonly asset: BuiltCorpusAsset; readonly realizedTrianglesPerPrimitive: number } {
  const rings = ringsForTriangles(plan.nominalTrianglesPerPrimitive);
  const mesh = gen.uvSphereWelded({ rings, segments: rings });
  const primitives = Array.from({ length: plan.primitiveCount }, () => primitiveFromMesh(mesh));
  const source = buildSource({ meshes: [{ name: plan.rungId, primitives }] });
  const entry: CorpusEntry = {
    id: `heavy-${plan.rungId.toLowerCase()}`,
    layer: "L1",
    categories: ["heavy-progression"],
    description: `RSP-6G-D heavy rung ${plan.rungId}`,
    generator: `uvSphereWelded({rings:${String(rings)},segments:${String(rings)}}) x ${String(plan.primitiveCount)}`,
    profile: "extended",
    roles: [],
    targets: [{ meshIndex: 0, primitiveIndex: 0 }],
    build: () => ({ meshes: [] }),
  };
  return { asset: { entry, source, digest: sourceDigest(source) }, realizedTrianglesPerPrimitive: mesh.indices.length / 3 };
}

function sourceByteLength(source: BuiltCorpusAsset["source"]): number {
  let total = gltfRootBytes(source.gltfJson).byteLength;
  for (const bytes of Object.values(source.resourceMap)) total += bytes.byteLength;
  return total;
}

function peakObservedRssBytes(): number | null {
  try {
    // `maxRSS` is reported in kilobytes on every supported platform (Windows: the peak working set).
    const kilobytes = process.resourceUsage().maxRSS;
    return Number.isFinite(kilobytes) && kilobytes > 0 ? Math.round(kilobytes * 1024) : null;
  } catch {
    return null;
  }
}

function failed(status: DHeavyExecutedStatus, reason: string, partial: Partial<DHeavyObservation>): DHeavyObservation {
  return {
    status,
    reason,
    realizedTrianglesPerPrimitive: null,
    realizedTotalTriangles: null,
    sourceBytes: null,
    evidenceCompleteness: null,
    peakObservedRssBytes: peakObservedRssBytes(),
    wallMs: null,
    stageWallMs: {},
    ...partial,
  };
}

/** Runs one rung in THIS process (the child entry calls it; the smoke test calls it with a tiny plan). Never throws for a rung-level failure: that is the returned status. */
export async function executeHeavyRungInProcess(input: DHeavyChildInput): Promise<DHeavyObservation> {
  const { plan, config } = input;
  const stage: Record<string, number> = {};
  const started = performance.now();
  const mark = (name: string, since: number): number => {
    const now = performance.now();
    stage[name] = Math.round(now - since);
    return now;
  };

  let clock = performance.now();
  const { asset, realizedTrianglesPerPrimitive } = buildHeavyAsset(plan);
  clock = mark("buildSource", clock);
  const realizedTotalTriangles = realizedTrianglesPerPrimitive * plan.primitiveCount;
  const sourceBytes = sourceByteLength(asset.source);
  const identityFacts = { realizedTrianglesPerPrimitive, realizedTotalTriangles, sourceBytes };

  const target = asset.entry.targets[0];
  if (target === undefined) return failed("FAILED", "the heavy asset has no target", identityFacts);
  const ctx = { runner: createHarnessRunner(), toolchain: buildPolicyMechanicsToolchain(), runId: "rsp6gd-heavy", profile: "smoke" as const };
  const baseBudgets = dBudgets(asset.source.counts);
  const budgets = {
    ...baseBudgets,
    timeoutMsPerJob: config.timeoutMsPerJob,
    deepAnalysis: { maxTriangleCountForDeepTopologyAnalysis: config.deepPerPrimitive, maxCumulativeTriangleCountForDeepTopologyAnalysisPerSource: config.deepCumulative },
    preservation: { ...baseBudgets.preservation, maxRasterWidth: Math.max(baseBudgets.preservation.maxRasterWidth, config.rasterEdge), maxRasterHeight: Math.max(baseBudgets.preservation.maxRasterHeight, config.rasterEdge), maxTotalRasterPixels: Math.max(baseBudgets.preservation.maxTotalRasterPixels, baseBudgets.preservation.maxReferenceViewCount * config.rasterEdge * config.rasterEdge) },
  };

  const tc = await buildTargetContext(ctx, asset, target, budgets);
  clock = mark("inspect", clock);
  if (tc.inspection.state !== "INSPECTED" || !tc.inspection.primitiveFound) {
    return failed("FAILED", `inspection ended ${tc.inspection.state} (primitiveFound=${String(tc.inspection.primitiveFound)})`, { ...identityFacts, stageWallMs: stage, wallMs: Math.round(performance.now() - started) });
  }

  const fixture: DFixture = { id: `HEAVY-${plan.rungId}`, fixtureClass: HEAVY_FIXTURE_CLASS, role: "STATIC_PROP", reason: "heavy-source cost rung (production path only, no oracle)" };
  const prepared = await assembleDPrepared(ctx, { fixture, asset, target, tc, budgets, withOracle: false });
  clock = mark("prepare", clock);
  if (prepared.resolution === null) {
    return failed("REFUSED_RESOURCE_LIMIT", "the exact preparation did not resolve a prepared basis (the production job refused or failed before the ladder)", { ...identityFacts, evidenceCompleteness: "REDUCED", stageWallMs: stage, wallMs: Math.round(performance.now() - started) });
  }

  // Cost-shape specs: three tiers (retention 0.8 / 0.5 / 0.25) each carrying position + NORMAL + TEXCOORD quantization at grid mid-points.
  const midFraction = D_POSITION_STEP_DIAGONAL_FRACTION_CANDIDATES[5] ?? 2 ** -9;
  const specFor = (index: number, retention: number): DCandidateSpec => ({
    specId: `heavy-${plan.rungId}-${String(index)}`,
    retention,
    targetError: D_TARGET_ERROR_CANDIDATES[3] ?? 0.05,
    intentId: D_DEFAULT_INTENT_ID,
    raster: config.rasterEdge,
    thin: { distancePixels: 2, minLostPixels: 1 },
    role: "STATIC_PROP",
    relevance: "MID_VIEW",
    positionStep: Number((prepared.boundsDiagonal * midFraction).toPrecision(9)),
    normalLevels: D_NORMAL_LEVEL_CANDIDATES[4] ?? 64,
    texcoordStep: D_TEXCOORD_STEP_CANDIDATES[6] ?? 2 ** -9,
  });
  // One tier at a time (as one candidate job at a time): `ladderSpecMax` is the slowest single candidate job, the figure the product's per-job timeout is judged against.
  const rows: Awaited<ReturnType<typeof runSimplificationSpecs>>[number][] = [];
  let ladderSpecMax = 0;
  for (const spec of [specFor(0, 0.8), specFor(1, 0.5), specFor(2, 0.25)]) {
    const specStarted = performance.now();
    rows.push(...(await runSimplificationSpecs(ctx, prepared, [spec])));
    ladderSpecMax = Math.max(ladderSpecMax, Math.round(performance.now() - specStarted));
  }
  mark("ladder", clock);
  stage["ladderSpecMax"] = ladderSpecMax;

  const wallMs = Math.round(performance.now() - started);
  const base = { ...identityFacts, stageWallMs: stage, wallMs };
  const timedOut = rows.find((row) => row.jobState === "TIMED_OUT" || row.runState === "TIMED_OUT");
  if (timedOut !== undefined) return failed("TIMED_OUT", `a candidate job ended TIMED_OUT (${timedOut.reason ?? "no reason"})`, base);
  const resourceLimited = rows.find((row) => row.candidateKind === "RESOURCE_LIMIT");
  if (resourceLimited !== undefined) return failed("REFUSED_RESOURCE_LIMIT", `a candidate outcome was RESOURCE_LIMIT (${resourceLimited.reason ?? "no reason"})`, { ...base, evidenceCompleteness: "REDUCED" });
  const unfinished = rows.find((row) => row.runState !== "RAN" || row.jobState !== "CANDIDATE_OUTCOME");
  if (unfinished !== undefined) return failed("FAILED", `a tier did not finish: runState=${unfinished.runState} jobState=${unfinished.jobState} (${unfinished.reason ?? "no reason"})`, base);

  const honest = tc.inspection.eligibilityStatus === "ELIGIBLE";
  const everyGateMeasured = rows.every((row) => row.candidateKind === "GENERATED" && row.gate !== null && row.gate.unmeasuredKinds.length === 0 && row.gate.measures !== null);
  const evidenceCompleteness: DHeavyEvidenceCompleteness = honest && everyGateMeasured ? "FULL" : "REDUCED";
  const reason = `eligibility=${tc.inspection.eligibilityStatus}${tc.inspection.eligibilityReasonCodes.length === 0 ? "" : `:${tc.inspection.eligibilityReasonCodes.join("|")}`}; mode=${prepared.mode}; candidateKinds=${rows.map((row) => row.candidateKind).join("|")}`;
  return { status: "OK", reason, ...identityFacts, evidenceCompleteness, peakObservedRssBytes: peakObservedRssBytes(), wallMs, stageWallMs: stage };
}

async function main(): Promise<void> {
  const raw = process.argv[2];
  if (raw === undefined) {
    process.stderr.write("usage: d-heavy-child.ts <json {plan, config}>\n");
    process.exit(2);
  }
  const input = JSON.parse(raw) as DHeavyChildInput;
  const observation = await executeHeavyRungInProcess(input);
  process.stdout.write(`${D_HEAVY_RESULT_MARKER} ${JSON.stringify(observation)}\n`);
  // Worker threads and open handles must not keep the child alive after the result is out.
  process.exit(0);
}

if (process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href) {
  void main();
}
