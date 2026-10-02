/**
 * RSP-6G-D (D2-D6): the measurement experiments.
 *
 * Each experiment turns a declared grid (and, for later stages, an earlier pure selection) into candidate specs, runs them through the real worker
 * path (`d-measure-core.ts`) and returns plain rows. Experiments never select; `d-selection.ts` does, from the rows alone.
 *
 *   E1  raster convergence            fixtures x rasters x probe retentions                 -> production silhouette measures per raster
 *   E1b thin-part policy sweep        noise + signal fixtures x relevance rasters x policy  -> thin-component counts per policy
 *   E2  retention curves              fixtures x DF-1 retention grid                         -> oracle deviation per retention
 *   E2b preservation-intent sweep     fixtures x intents x probe retentions                  -> oracle deviation per intent
 *   E2c targetError guard             fixtures x selected retentions x targetError grid      -> oracle deviation per targetError
 *   E3  gate measures                 fixtures x tiers x relevances (+ damaging controls)    -> production gate measures at the selected shape
 *   E4  precision                     fixtures x position / NORMAL / TEXCOORD grids          -> displacement / angular / UV measures
 *   E4b precision x tier              fixtures x tiers x precision levels                    -> interplay table rows
 */
import {
  D_DAMAGING_RETENTION_CONTROLS,
  D_NORMAL_LEVEL_CANDIDATES,
  D_POSITION_STEP_DIAGONAL_FRACTION_CANDIDATES,
  D_RASTER_CANDIDATES,
  D_RASTER_PROBE_RETENTIONS,
  D_RASTER_REFERENCE,
  D_RETENTION_CANDIDATES,
  D_TARGET_ERROR_CANDIDATES,
  D_TEXCOORD_STEP_CANDIDATES,
  D_THIN_DISTANCE_PIXEL_CANDIDATES,
  D_THIN_MIN_LOST_PIXEL_CANDIDATES,
  D_THIN_SWEEP_NOISE_FIXTURE_IDS,
  D_THIN_SWEEP_SIGNAL_FIXTURE_IDS,
  D_INTENT_CANDIDATES,
  D_DEFAULT_INTENT_ID,
  D_E4B_LEVELS,
  D_PRECISION_NONE,
  D_PRECISION_TIER_FIXTURE_IDS,
  type DMeasuredPrecisionLevel,
  type DMeasuredRelevance,
  type DMeasuredRole,
} from "./d-protocol.ts";
import { runPrecisionOnlySpec, runSimplificationSpecs, type DCandidateRow, type DCandidateSpec, type DPrepared } from "./d-measure-core.ts";
import type { MeasureContext } from "./measure-asset.ts";

/** The nominal thin-part policy the experiments use until the thin sweep has selected one (a CALIBRATION_CANDIDATE, not a product value). */
export const D_NOMINAL_THIN = { distancePixels: 2, minLostPixels: 1 } as const;
/** Cheapest rig raster: used by experiments whose gate measures are not read (the oracle is raster independent). */
export const D_ORACLE_ONLY_RASTER = 32 as const;

export type DLog = (line: string) => void;

function baseSpec(prepared: DPrepared, relevance: DMeasuredRelevance = "MID_VIEW"): Omit<DCandidateSpec, "specId" | "retention" | "raster"> {
  return { targetError: 1, intentId: D_DEFAULT_INTENT_ID, thin: D_NOMINAL_THIN, role: prepared.fixture.role, relevance };
}

const usable = (prepared: DPrepared): boolean => prepared.resolution !== null && prepared.hasUv && prepared.hasNormal;

// ---------------------------------------------------------------------------
// E1: raster convergence
// ---------------------------------------------------------------------------

export const D_E1_RASTERS: readonly number[] = [...D_RASTER_CANDIDATES, D_RASTER_REFERENCE];

export async function runE1RasterRows(ctx: MeasureContext, fixtures: readonly DPrepared[], log: DLog): Promise<readonly DCandidateRow[]> {
  const rows: DCandidateRow[] = [];
  for (const prepared of fixtures.filter(usable)) {
    for (const raster of D_E1_RASTERS) {
      const specs = D_RASTER_PROBE_RETENTIONS.map((retention): DCandidateSpec => ({ ...baseSpec(prepared), specId: `e1/${String(raster)}/${String(retention)}`, retention, raster }));
      rows.push(...(await runSimplificationSpecs(ctx, prepared, specs, log)));
    }
  }
  return rows;
}

// ---------------------------------------------------------------------------
// E1b: thin-part policy sweep (at the selected relevance rasters)
// ---------------------------------------------------------------------------

export async function runE1bThinRows(ctx: MeasureContext, fixtures: readonly DPrepared[], rasterByRelevance: Readonly<Record<DMeasuredRelevance, number>>, log: DLog): Promise<readonly DCandidateRow[]> {
  const ids = new Set([...D_THIN_SWEEP_NOISE_FIXTURE_IDS, ...D_THIN_SWEEP_SIGNAL_FIXTURE_IDS]);
  const rows: DCandidateRow[] = [];
  for (const prepared of fixtures.filter((entry) => usable(entry) && ids.has(entry.assetId))) {
    for (const relevance of ["CLOSE_VIEW", "MID_VIEW", "DISTANT"] as const) {
      const raster = rasterByRelevance[relevance];
      for (const distancePixels of D_THIN_DISTANCE_PIXEL_CANDIDATES) {
        for (const minLostPixels of D_THIN_MIN_LOST_PIXEL_CANDIDATES) {
          const specs = D_RASTER_PROBE_RETENTIONS.map((retention): DCandidateSpec => ({ ...baseSpec(prepared, relevance), thin: { distancePixels, minLostPixels }, specId: `e1b/${relevance}/${String(distancePixels)}/${String(minLostPixels)}/${String(retention)}`, retention, raster }));
          rows.push(...(await runSimplificationSpecs(ctx, prepared, specs, log)));
        }
      }
    }
  }
  return rows;
}

// ---------------------------------------------------------------------------
// E2: retention curves and intent sweep (oracle only: raster independent, cheapest raster)
// ---------------------------------------------------------------------------

export async function runE2RetentionRows(ctx: MeasureContext, fixtures: readonly DPrepared[], log: DLog): Promise<readonly DCandidateRow[]> {
  const rows: DCandidateRow[] = [];
  for (const prepared of fixtures.filter(usable)) {
    const specs = D_RETENTION_CANDIDATES.map((retention): DCandidateSpec => ({ ...baseSpec(prepared), specId: `e2/${String(retention)}`, retention, raster: D_ORACLE_ONLY_RASTER }));
    rows.push(...(await runSimplificationSpecs(ctx, prepared, specs, log)));
  }
  return rows;
}

export async function runE2bIntentRows(ctx: MeasureContext, fixtures: readonly DPrepared[], log: DLog): Promise<readonly DCandidateRow[]> {
  const rows: DCandidateRow[] = [];
  for (const prepared of fixtures.filter(usable)) {
    const specs: DCandidateSpec[] = [];
    for (const intent of D_INTENT_CANDIDATES) {
      for (const retention of D_RASTER_PROBE_RETENTIONS) {
        specs.push({ ...baseSpec(prepared), intentId: intent.intentId, specId: `e2b/${intent.intentId}/${String(retention)}`, retention, raster: D_ORACLE_ONLY_RASTER });
      }
    }
    rows.push(...(await runSimplificationSpecs(ctx, prepared, specs, log)));
  }
  return rows;
}

// ---------------------------------------------------------------------------
// E2c: targetError guard at the selected retentions
// ---------------------------------------------------------------------------

export interface DSelectedRetentionCell {
  readonly role: DMeasuredRole;
  readonly tier: string;
  readonly relevance: DMeasuredRelevance;
  readonly retention: number;
}

export async function runE2cTargetErrorRows(ctx: MeasureContext, fixtures: readonly DPrepared[], retentions: readonly number[], intentId: string, log: DLog): Promise<readonly DCandidateRow[]> {
  const rows: DCandidateRow[] = [];
  const distinct = [...new Set(retentions)].sort((a, b) => b - a);
  for (const prepared of fixtures.filter(usable)) {
    const specs: DCandidateSpec[] = [];
    for (const retention of distinct) {
      for (const targetError of D_TARGET_ERROR_CANDIDATES) {
        specs.push({ ...baseSpec(prepared), intentId, targetError, specId: `e2c/${String(retention)}/${String(targetError)}`, retention, raster: D_ORACLE_ONLY_RASTER });
      }
    }
    rows.push(...(await runSimplificationSpecs(ctx, prepared, specs, log)));
  }
  return rows;
}

// ---------------------------------------------------------------------------
// E3: gate measures at the selected shape (benign tiers + damaging controls)
// ---------------------------------------------------------------------------

export interface DE3Cell {
  readonly tier: string;
  readonly relevance: DMeasuredRelevance;
  readonly role: DMeasuredRole;
  readonly retention: number;
  readonly targetError: number;
}

export async function runE3GateRows(
  ctx: MeasureContext,
  fixtures: readonly DPrepared[],
  input: { readonly cells: readonly DE3Cell[]; readonly rasterByRelevance: Readonly<Record<DMeasuredRelevance, number>>; readonly thin: { readonly distancePixels: number; readonly minLostPixels: number }; readonly intentId: string },
  log: DLog,
): Promise<readonly DCandidateRow[]> {
  const rows: DCandidateRow[] = [];
  for (const prepared of fixtures.filter(usable)) {
    for (const relevance of ["CLOSE_VIEW", "MID_VIEW", "DISTANT"] as const) {
      const raster = input.rasterByRelevance[relevance];
      const specs: DCandidateSpec[] = [];
      for (const cell of input.cells.filter((entry) => entry.relevance === relevance && entry.role === prepared.fixture.role)) {
        specs.push({ ...baseSpec(prepared, relevance), intentId: input.intentId, thin: input.thin, targetError: cell.targetError, specId: `e3/benign/${cell.tier}/${relevance}`, retention: cell.retention, raster });
      }
      for (const retention of D_DAMAGING_RETENTION_CONTROLS) {
        specs.push({ ...baseSpec(prepared, relevance), intentId: input.intentId, thin: input.thin, specId: `e3/damaging/${relevance}/${String(retention)}`, retention, raster });
      }
      rows.push(...(await runSimplificationSpecs(ctx, prepared, specs, log)));
    }
  }
  return rows;
}

// ---------------------------------------------------------------------------
// E4: precision grids (precision-only tiers: the exact prepared topology is the basis)
// ---------------------------------------------------------------------------

export async function runE4PrecisionRows(ctx: MeasureContext, fixtures: readonly DPrepared[], raster: number, log: DLog): Promise<readonly DCandidateRow[]> {
  const rows: DCandidateRow[] = [];
  for (const prepared of fixtures.filter(usable)) {
    const diagonal = prepared.boundsDiagonal;
    const common = { ...baseSpec(prepared), retention: null, raster };
    for (const fraction of D_POSITION_STEP_DIAGONAL_FRACTION_CANDIDATES) {
      rows.push(await runPrecisionOnlySpec(ctx, prepared, { ...common, specId: `e4/position/${String(fraction)}`, positionStep: Number((diagonal * fraction).toPrecision(9)) }, log));
    }
    for (const levels of D_NORMAL_LEVEL_CANDIDATES) {
      rows.push(await runPrecisionOnlySpec(ctx, prepared, { ...common, specId: `e4/normal/${String(levels)}`, normalLevels: levels }, log));
    }
    for (const step of D_TEXCOORD_STEP_CANDIDATES) {
      rows.push(await runPrecisionOnlySpec(ctx, prepared, { ...common, specId: `e4/texcoord/${String(step)}`, texcoordStep: step }, log));
    }
  }
  return rows;
}

// ---------------------------------------------------------------------------
// E4b: precision x tier (combined recipes: the tier's simplification AND a precision level's values)
// ---------------------------------------------------------------------------

/** One final precision level's values for a (role, relevance); a null family is NONE (not applied). */
export interface DE4bPrecisionValues {
  readonly role: DMeasuredRole;
  readonly level: DMeasuredPrecisionLevel;
  readonly relevance: DMeasuredRelevance;
  /** Position step as a fraction of the bounds diagonal. */
  readonly position: number | null;
  readonly normal: number | null;
  readonly texcoord: number | null;
}


export async function runE4bInterplayRows(
  ctx: MeasureContext,
  fixtures: readonly DPrepared[],
  input: {
    readonly cells: readonly DE3Cell[];
    readonly precision: readonly DE4bPrecisionValues[];
    readonly rasterByRelevance: Readonly<Record<DMeasuredRelevance, number>>;
    readonly thin: { readonly distancePixels: number; readonly minLostPixels: number };
    readonly intentId: string;
  },
  log: DLog,
): Promise<readonly DCandidateRow[]> {
  const rows: DCandidateRow[] = [];
  const ids = new Set(D_PRECISION_TIER_FIXTURE_IDS);
  for (const prepared of fixtures.filter((entry) => usable(entry) && ids.has(entry.assetId))) {
    for (const relevance of ["CLOSE_VIEW", "MID_VIEW", "DISTANT"] as const) {
      const raster = input.rasterByRelevance[relevance];
      const specs: DCandidateSpec[] = [];
      for (const cell of input.cells.filter((entry) => entry.relevance === relevance && entry.role === prepared.fixture.role)) {
        for (const level of D_E4B_LEVELS) {
          const values = level === D_PRECISION_NONE ? null : input.precision.find((entry) => entry.role === prepared.fixture.role && entry.level === level && entry.relevance === relevance) ?? null;
          if (level !== D_PRECISION_NONE && values === null) continue;
          specs.push({
            ...baseSpec(prepared, relevance),
            intentId: input.intentId,
            thin: input.thin,
            targetError: cell.targetError,
            specId: `e4b/${cell.tier}/${relevance}/${level}`,
            retention: cell.retention,
            raster,
            ...(values?.position == null ? {} : { positionStep: Number((prepared.boundsDiagonal * values.position).toPrecision(9)) }),
            ...(values?.normal == null ? {} : { normalLevels: values.normal }),
            ...(values?.texcoord == null ? {} : { texcoordStep: values.texcoord }),
          });
        }
      }
      rows.push(...(await runSimplificationSpecs(ctx, prepared, specs, log)));
    }
  }
  return rows;
}
