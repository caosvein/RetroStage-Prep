/**
 * RSP-6G-D: the SENSITIVITY sweep (pure: rows in, tables out).
 *
 * The selection-rule parameters (tier / precision tolerance anchors in raster pixels, raster convergence epsilons) are declared, not measured. This module
 * re-runs the PURE selection chain over the SAME measured rows with each parameter group scaled by the declared multipliers (x0.5, x1, x2), so the dependence of
 * every first-order calibrated value on those declarations is visible instead of hidden. It also removes each calibration fixture in turn (leave-one-out)
 * from the retention selection, which shows how much a single binding fixture drives a retention cell (for example a low-polygon sphere binding STATIC_PROP).
 *
 * Scope: only selections that read already-measured rows for EVERY candidate are swept (rasters, retention, precision). targetError and the gate limits
 * read rows planned from the nominal upstream selections; a changed upstream value would need new measurements, so they are reported as not swept.
 * Nothing here selects a catalog value: it is evidence about robustness only.
 */
import type { DCandidateRow } from "./d-measure-core.ts";
import { deriveChainA, derivePrecision, type DChainA } from "./d-chain.ts";
import { D_MEASURED_PRECISION_LEVELS, D_MEASURED_RELEVANCES, D_ROLES, D_SENSITIVITY_MULTIPLIERS, D_TIERS, type DSelectionRuleParameters } from "./d-protocol.ts";
import { dCellKey } from "./d-derive.ts";
import type { DFixtureFacts } from "./d-selection.ts";
import type { DPrecisionFamily } from "./d-selection-precision.ts";

export type DSensitivityGroup = "TIER_ANCHORS" | "PRECISION_ANCHORS" | "RASTER_EPSILON";
export const D_SENSITIVITY_GROUPS: readonly DSensitivityGroup[] = ["TIER_ANCHORS", "PRECISION_ANCHORS", "RASTER_EPSILON"];

export interface DSensitivityPoint {
  readonly group: DSensitivityGroup;
  readonly multiplier: number;
  readonly family: string;
  readonly key: string;
  readonly value: number | null;
}

export interface DSensitivitySummary {
  readonly group: DSensitivityGroup;
  readonly family: string;
  readonly key: string;
  readonly nominal: number | null;
  readonly valuesByMultiplier: Readonly<Record<string, number | null>>;
  /** True when at least one multiplier changes the value. */
  readonly sensitive: boolean;
}

export interface DLeaveOneOutPoint {
  readonly removedFixtureId: string;
  readonly key: string;
  readonly nominal: number | null;
  readonly value: number | null;
}

export interface DSensitivity {
  readonly multipliers: readonly number[];
  readonly points: readonly DSensitivityPoint[];
  readonly summary: readonly DSensitivitySummary[];
  readonly sensitiveCount: number;
  readonly totalCount: number;
  readonly leaveOneOut: readonly DLeaveOneOutPoint[];
  readonly leaveOneOutChangedCells: readonly { readonly removedFixtureId: string; readonly changedCellCount: number }[];
  readonly notSwept: readonly string[];
}

export function scaleParameters(params: DSelectionRuleParameters, group: DSensitivityGroup, multiplier: number): DSelectionRuleParameters {
  const scale = <K extends string>(record: Readonly<Record<K, number>>): Record<K, number> => Object.fromEntries(Object.entries<number>(record).map(([key, value]) => [key, Number((value * multiplier).toPrecision(9))])) as Record<K, number>;
  if (group === "TIER_ANCHORS") return { ...params, tierToleranceAnchorsPixels: scale(params.tierToleranceAnchorsPixels) };
  if (group === "PRECISION_ANCHORS") return { ...params, precisionToleranceAnchorsPixels: scale(params.precisionToleranceAnchorsPixels) };
  return { ...params, rasterConvergenceEpsilon: scale(params.rasterConvergenceEpsilon) };
}

interface Snapshot {
  readonly entries: ReadonlyMap<string, { readonly family: string; readonly value: number | null }>;
}

const retentionKeys = (chain: DChainA): Map<string, number | null> => {
  const map = new Map<string, number | null>();
  for (const role of D_ROLES) for (const tier of D_TIERS) for (const relevance of [...D_MEASURED_RELEVANCES, "UNSPECIFIED"] as const) map.set(`retention|${dCellKey(role, tier, relevance)}`, chain.retention.cells.get(dCellKey(role, tier, relevance))?.value ?? null);
  return map;
};

function snapshot(input: {
  readonly facts: readonly DFixtureFacts[];
  readonly E1: readonly DCandidateRow[];
  readonly E2: readonly DCandidateRow[];
  readonly E2b: readonly DCandidateRow[];
  readonly E4: readonly DCandidateRow[];
  readonly params: DSelectionRuleParameters;
  readonly candidates: Readonly<Record<DPrecisionFamily, readonly number[]>>;
}): Snapshot {
  const chain = deriveChainA({ facts: input.facts, E1: input.E1, E2: input.E2, E2b: input.E2b, params: input.params });
  const entries = new Map<string, { readonly family: string; readonly value: number | null }>();
  for (const [key, value] of retentionKeys(chain)) entries.set(key, { family: "retention", value });
  for (const relevance of D_MEASURED_RELEVANCES) entries.set(`rasterEdge|${relevance}`, { family: "rasterEdge", value: chain.rasterFinal[relevance] });
  const precision = derivePrecision({ facts: input.facts, E4: input.E4, rasterFinal: chain.rasterFinal, pixelTable: chain.pixelTable, candidates: input.candidates, params: input.params });
  for (const family of ["POSITION", "NORMAL", "TEXCOORD"] as const) {
    for (const role of D_ROLES) {
      for (const level of D_MEASURED_PRECISION_LEVELS) {
        for (const relevance of [...D_MEASURED_RELEVANCES, "UNSPECIFIED"] as const) {
          const tier = ({ PRECISION_HIGH: "Conservative", PRECISION_MEDIUM: "Balanced", PRECISION_COARSE: "Aggressive" } as const)[level];
          entries.set(`precision.${family}|${role}|${level}|${relevance}`, { family: `precision.${family}`, value: precision.assembledByFamily[family].cells.get(dCellKey(role, tier, relevance))?.value ?? null });
        }
      }
    }
  }
  return { entries };
}

export function analyzeSensitivity(input: {
  readonly facts: readonly DFixtureFacts[];
  readonly E1: readonly DCandidateRow[];
  readonly E2: readonly DCandidateRow[];
  readonly E2b: readonly DCandidateRow[];
  readonly E4: readonly DCandidateRow[];
  readonly params: DSelectionRuleParameters;
  readonly candidates: Readonly<Record<DPrecisionFamily, readonly number[]>>;
}): DSensitivity {
  const nominal = snapshot(input);
  const points: DSensitivityPoint[] = [];
  const byGroupKey = new Map<string, Map<number, number | null>>();
  for (const group of D_SENSITIVITY_GROUPS) {
    for (const multiplier of D_SENSITIVITY_MULTIPLIERS) {
      const snap = multiplier === 1 ? nominal : snapshot({ ...input, params: scaleParameters(input.params, group, multiplier) });
      for (const [key, entry] of snap.entries) {
        points.push({ group, multiplier, family: entry.family, key, value: entry.value });
        const mapKey = `${group}|${key}`;
        const perMultiplier = byGroupKey.get(mapKey) ?? new Map<number, number | null>();
        perMultiplier.set(multiplier, entry.value);
        byGroupKey.set(mapKey, perMultiplier);
      }
    }
  }
  const summary: DSensitivitySummary[] = [];
  for (const [mapKey, perMultiplier] of byGroupKey) {
    const separator = mapKey.indexOf("|");
    const group = mapKey.slice(0, separator) as DSensitivityGroup;
    const key = mapKey.slice(separator + 1);
    const nominalEntry = nominal.entries.get(key);
    const nominalValue = perMultiplier.get(1) ?? null;
    const valuesByMultiplier: Record<string, number | null> = {};
    for (const multiplier of D_SENSITIVITY_MULTIPLIERS) valuesByMultiplier[String(multiplier)] = perMultiplier.get(multiplier) ?? null;
    summary.push({ group, family: nominalEntry?.family ?? "", key, nominal: nominalValue, valuesByMultiplier, sensitive: Object.values(valuesByMultiplier).some((value) => value !== nominalValue) });
  }
  // Leave-one-out over the retention selection: every fixture that could bind a cell is removed in turn.
  const leaveOneOut: DLeaveOneOutPoint[] = [];
  const changed: { readonly removedFixtureId: string; readonly changedCellCount: number }[] = [];
  const nominalRetention = retentionKeys(deriveChainA({ facts: input.facts, E1: input.E1, E2: input.E2, E2b: input.E2b, params: input.params }));
  for (const fixture of input.facts) {
    if (!input.E2.some((row) => row.fixtureId === fixture.id)) continue;
    const without = input.facts.filter((entry) => entry.id !== fixture.id);
    const retention = retentionKeys(deriveChainA({ facts: without, E1: input.E1, E2: input.E2, E2b: input.E2b, params: input.params }));
    let count = 0;
    for (const [key, value] of retention) {
      const reference = nominalRetention.get(key) ?? null;
      if (value !== reference) {
        count += 1;
        leaveOneOut.push({ removedFixtureId: fixture.id, key, nominal: reference, value });
      }
    }
    changed.push({ removedFixtureId: fixture.id, changedCellCount: count });
  }
  return {
    multipliers: D_SENSITIVITY_MULTIPLIERS,
    points,
    summary,
    sensitiveCount: summary.filter((entry) => entry.sensitive).length,
    totalCount: summary.length,
    leaveOneOut,
    leaveOneOutChangedCells: changed,
    notSwept: ["targetError: its rows are planned from the nominal retention selection", "gate limits: their rows are planned from the nominal retention and targetError selections", "thin-part policy: its rows are planned from the nominal rasters"],
  };
}
