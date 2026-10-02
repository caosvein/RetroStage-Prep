/**
 * RSP-6G-D: the experiment PIPELINE (impure: it runs real worker jobs and caches stage rows).
 *
 * Order (each stage is parameterized only by earlier PURE selections from `d-chain.ts`):
 *   E1 rasters -> E2 retention curves -> E2b intent -> [chain A] -> E1b thin sweep -> E2c targetError -> E3 gate measures -> E4 precision -> [chain D].
 *
 * Stage rows are cached as `<cacheDir>/<stage>.json` = `{ inputDigest, rows }`; a cached stage is reused only when its input digest (protocol, fixtures,
 * upstream selections) matches, so an edited protocol or an upstream change can never silently reuse stale rows.
 */
import { sha256OfCanonicalJson } from "./canonical-json.ts";
import { deriveChainA, deriveGateLimits, derivePrecision, deriveTargetError, deriveThin, finalRetentionCells, planE3Cells, PRECISION_LEVEL_AS_TIER, type DChainA, type DGateLimitChain, type DPrecisionChain, type DTargetErrorChain } from "./d-chain.ts";
import { runE1RasterRows, runE1bThinRows, runE2RetentionRows, runE2bIntentRows, runE2cTargetErrorRows, runE3GateRows, runE4PrecisionRows, runE4bInterplayRows, D_NOMINAL_THIN, type DE4bPrecisionValues, type DLog } from "./d-experiments.ts";
import { analyzeDistinguishability, type DDistinguishability } from "./d-selection-distinguish.ts";
import { prepareDFixture, type DCandidateRow, type DPrepared } from "./d-measure-core.ts";
import {
  D_EXPERIMENT_GRID_VERSION,
  D_FIXTURES,
  D_MEASURED_PRECISION_LEVELS,
  D_MEASURED_RELEVANCES,
  D_MEASURED_ROLES,
  D_NORMAL_LEVEL_CANDIDATES,
  D_POSITION_STEP_DIAGONAL_FRACTION_CANDIDATES,
  D_PROTOCOL_VERSION,
  D_SELECTION_RULE_PARAMETERS,
  D_TEXCOORD_STEP_CANDIDATES,
  D_THIN_SWEEP_NOISE_FIXTURE_IDS,
  D_THIN_SWEEP_SIGNAL_FIXTURE_IDS,
  type DSelectionRuleParameters,
} from "./d-protocol.ts";
import { D_DEFAULT_INTENT_ID } from "./d-protocol.ts";
import type { DFixtureFacts } from "./d-selection.ts";
import type { DThinSelection } from "./d-selection-gates.ts";
import type { MeasureContext } from "./measure-asset.ts";

export function factsOf(prepared: DPrepared): DFixtureFacts {
  return {
    id: prepared.assetId,
    fixtureClass: prepared.fixture.fixtureClass,
    role: prepared.fixture.role,
    sourceSha256: prepared.sourceSha256,
    preparedTriangleCount: prepared.preparedTriangleCount,
    boundsDiagonal: prepared.boundsDiagonal,
    hasUv: prepared.hasUv,
    hasNormal: prepared.hasNormal,
    preparedEqualsSource: prepared.preparedEqualsSource,
    eligibilityMode: prepared.mode,
    exactBasisResolved: prepared.resolution !== null,
  };
}

export interface DStageRows {
  readonly E1: readonly DCandidateRow[];
  readonly E1b: readonly DCandidateRow[];
  readonly E2: readonly DCandidateRow[];
  readonly E2b: readonly DCandidateRow[];
  readonly E2c: readonly DCandidateRow[];
  readonly E3: readonly DCandidateRow[];
  readonly E4: readonly DCandidateRow[];
  readonly E4b: readonly DCandidateRow[];
}

export interface DPipelineOutput {
  readonly facts: readonly DFixtureFacts[];
  readonly rows: DStageRows;
  readonly params: DSelectionRuleParameters;
  readonly chainA: DChainA;
  readonly thin: DThinSelection;
  readonly thinPolicyUsed: { readonly distancePixels: number; readonly minLostPixels: number };
  readonly targetError: DTargetErrorChain;
  readonly gate: DGateLimitChain;
  readonly precision: DPrecisionChain;
  readonly distinguishability: DDistinguishability;
  readonly intentId: string;
}

/** The final precision values per (role, level, relevance) as the E4b interplay stage applies them. */
export function precisionValuesForInterplay(precision: DPrecisionChain): readonly DE4bPrecisionValues[] {
  const values: DE4bPrecisionValues[] = [];
  for (const role of D_MEASURED_ROLES) {
    for (const relevance of D_MEASURED_RELEVANCES) {
      for (const level of D_MEASURED_PRECISION_LEVELS) {
        const tier = PRECISION_LEVEL_AS_TIER[level];
        const pick = (family: "POSITION" | "NORMAL" | "TEXCOORD"): number | null => precision.assembledByFamily[family].cells.get(`${role}|${tier}|${relevance}`)?.value ?? null;
        values.push({ role, level, relevance, position: pick("POSITION"), normal: pick("NORMAL"), texcoord: pick("TEXCOORD") });
      }
    }
  }
  return values;
}

export interface DStageStore {
  load(stage: string, inputDigest: string): readonly DCandidateRow[] | null;
  save(stage: string, inputDigest: string, rows: readonly DCandidateRow[]): void;
}

export function memoryStageStore(): DStageStore {
  const map = new Map<string, { readonly inputDigest: string; readonly rows: readonly DCandidateRow[] }>();
  return {
    load: (stage, inputDigest) => (map.get(stage)?.inputDigest === inputDigest ? (map.get(stage)?.rows ?? null) : null),
    save: (stage, inputDigest, rows) => void map.set(stage, { inputDigest, rows }),
  };
}

export interface DPipelineConfig {
  readonly store: DStageStore;
  readonly log: DLog;
  /** Restricts the fixture set (smoke runs only; a restricted run is never a catalog run). */
  readonly fixtureIds?: readonly string[];
  readonly params?: DSelectionRuleParameters;
}

const positionCandidates = D_POSITION_STEP_DIAGONAL_FRACTION_CANDIDATES;

/** The digest a cached stage must carry to be reused (exported so a stage collected by a separate process can be imported into the cache). */
export function stageInputDigest(name: string, inputs: unknown): string {
  return sha256OfCanonicalJson({ stage: name, protocol: D_PROTOCOL_VERSION, grid: D_EXPERIMENT_GRID_VERSION, inputs });
}

async function stage(config: DPipelineConfig, name: string, inputs: unknown, run: () => Promise<readonly DCandidateRow[]>): Promise<readonly DCandidateRow[]> {
  const inputDigest = stageInputDigest(name, inputs);
  const cached = config.store.load(name, inputDigest);
  if (cached !== null) {
    config.log(`STAGE ${name}: reused ${String(cached.length)} cached rows`);
    return cached;
  }
  const started = Date.now();
  const rows = await run();
  config.store.save(name, inputDigest, rows);
  config.log(`STAGE ${name}: ${String(rows.length)} rows in ${String(Math.round((Date.now() - started) / 1000))} s`);
  return rows;
}

export async function runDPipeline(ctx: MeasureContext, config: DPipelineConfig): Promise<DPipelineOutput> {
  const params = config.params ?? D_SELECTION_RULE_PARAMETERS;
  const fixtures = D_FIXTURES.filter((fixture) => config.fixtureIds === undefined || config.fixtureIds.includes(fixture.id));
  const prepared: DPrepared[] = [];
  for (const fixture of fixtures) prepared.push(await prepareDFixture(ctx, fixture, config.log));
  const facts = prepared.map(factsOf);
  const factsKey = facts.map((fact) => `${fact.id}:${fact.sourceSha256}`);

  const E1 = await stage(config, "E1", { factsKey }, () => runE1RasterRows(ctx, prepared, config.log));
  const E2 = await stage(config, "E2", { factsKey }, () => runE2RetentionRows(ctx, prepared, config.log));
  const E2b = await stage(config, "E2b", { factsKey }, () => runE2bIntentRows(ctx, prepared, config.log));
  const chainA = deriveChainA({ facts, E1, E2, E2b, params });

  const E1b = await stage(config, "E1b", { factsKey, rasterFinal: chainA.rasterFinal }, () => runE1bThinRows(ctx, prepared, chainA.rasterFinal, config.log));
  const thin = deriveThin({ E1b, noiseFixtureIds: D_THIN_SWEEP_NOISE_FIXTURE_IDS, signalFixtureIds: D_THIN_SWEEP_SIGNAL_FIXTURE_IDS, params });
  const thinPolicyUsed = thin.selected ?? D_NOMINAL_THIN;
  const intentId = chainA.intent.selectedIntentId ?? D_DEFAULT_INTENT_ID;

  const retentions = finalRetentionCells(chainA).map((cell) => cell.retention);
  const E2c = await stage(config, "E2c", { factsKey, retentions: [...new Set(retentions)].sort((a, b) => b - a), intentId }, () => runE2cTargetErrorRows(ctx, prepared, retentions, intentId, config.log));
  const targetError = deriveTargetError({ chainA, facts, E2c, params });

  const cells = planE3Cells({ chainA, targetError });
  const E3 = await stage(config, "E3", { factsKey, cells, rasterFinal: chainA.rasterFinal, thinPolicyUsed, intentId }, () => runE3GateRows(ctx, prepared, { cells, rasterByRelevance: chainA.rasterFinal, thin: thinPolicyUsed, intentId }, config.log));
  const gate = deriveGateLimits({ facts, E3, params });

  const E4 = await stage(config, "E4", { factsKey, raster: chainA.rasterFinal.CLOSE_VIEW }, () => runE4PrecisionRows(ctx, prepared, chainA.rasterFinal.CLOSE_VIEW, config.log));
  const precision = derivePrecision({
    facts,
    E4,
    rasterFinal: chainA.rasterFinal,
    pixelTable: chainA.pixelTable,
    candidates: { POSITION: positionCandidates, NORMAL: D_NORMAL_LEVEL_CANDIDATES, TEXCOORD: D_TEXCOORD_STEP_CANDIDATES },
    params,
  });
  const precisionValues = precisionValuesForInterplay(precision);
  const E4b = await stage(config, "E4b", { factsKey, cells, precisionValues, rasterFinal: chainA.rasterFinal, thinPolicyUsed, intentId }, () => runE4bInterplayRows(ctx, prepared, { cells, precision: precisionValues, rasterByRelevance: chainA.rasterFinal, thin: thinPolicyUsed, intentId }, config.log));
  const distinguishability = analyzeDistinguishability({ fixtures: facts, E3, E4b, params });
  return { facts, rows: { E1, E1b, E2, E2b, E2c, E3, E4, E4b }, params, chainA, thin, thinPolicyUsed, targetError, gate, precision, distinguishability, intentId };
}
