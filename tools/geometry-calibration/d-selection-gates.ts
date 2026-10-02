/**
 * RSP-6G-D (D4): pure selection of the thin-part policy (E1b) and of the full-coverage gate limits (E3).
 *
 * Gate limits are CEILINGS (`measured > limit` violates). A limit is the smallest value of a declared ladder that no BENIGN measurement of the cell
 * exceeds, so a calibrated limit never flags a candidate the calibration itself judged benign; and each limit is then checked against DAMAGING controls
 * (heavy reductions beside the benign tiers) so that a limit is shown to FIRE, not only to pass. A damaging control that passes every gate is reported
 * with the reason class (`GATE_INSENSITIVE_TO_CONTROL`, or `POTENTIAL_GATE_GAP` when a flipped-orientation or sliver / sub-epsilon blind spot is present).
 *
 * Pure: no clock, file, environment or state.
 */
import type { DCandidateRow } from "./d-measure-core.ts";
import {
  D_COUNT_RATE_LIMIT_CANDIDATES,
  D_MEASURED_RELEVANCES,
  D_MEASURED_ROLES,
  D_RATIO_LIMIT_CANDIDATES,
  D_RETENTION_SELECTING_CLASSES,
  D_THIN_COUNT_LIMIT_CANDIDATES,
  D_TIERS,
  type DCalibrationStatus,
  type DMeasuredRelevance,
  type DMeasuredRole,
  type DSelectionRuleParameters,
  type DTier,
} from "./d-protocol.ts";
import { sig9, usableForOracle, type DCellSelection, type DFixtureFacts, type DFixtureVerdict, type DNonApplicable, type DTableRow } from "./d-selection.ts";

// ---------------------------------------------------------------------------
// Thin-part policy (E1b)
// ---------------------------------------------------------------------------

export interface DThinPolicy {
  readonly distancePixels: number;
  readonly minLostPixels: number;
}

export interface DThinTableRow {
  readonly policy: DThinPolicy;
  readonly benignNoiseRowCount: number;
  /** Largest flagged-component count over the benign noise rows (candidates the oracle judges benign: any flag there is noise). */
  readonly benignNoiseMaxCount: number | null;
  readonly signalRowCount: number;
  readonly signalDetectedRowCount: number;
  /** Smallest flagged-component count over the signal rows (candidates that objectively lose silhouette area on a thin fixture). */
  readonly signalMinCount: number | null;
  readonly eligible: boolean;
  readonly ineligibleReason: string | null;
  readonly selected: boolean;
}

export interface DThinSelection {
  readonly selected: DThinPolicy | null;
  readonly status: DCalibrationStatus;
  readonly table: readonly DThinTableRow[];
  readonly noiseFixtureIds: readonly string[];
  readonly signalFixtureIds: readonly string[];
  readonly rule: string;
  readonly findings: readonly string[];
}

const flaggedOf = (row: DCandidateRow): number | null => row.gate?.measures?.flaggedThinRegionComponentSum ?? null;

export function selectThinPolicy(input: {
  readonly rows: readonly DCandidateRow[];
  readonly noiseFixtureIds: readonly string[];
  readonly signalFixtureIds: readonly string[];
  readonly params: DSelectionRuleParameters;
}): DThinSelection {
  const { rows, params } = input;
  const policyKey = (policy: DThinPolicy): string => `${String(policy.distancePixels)}/${String(policy.minLostPixels)}`;
  const policies = new Map<string, DThinPolicy>();
  for (const row of rows) policies.set(policyKey(row.spec.thin), row.spec.thin);
  const ordered = [...policies.values()].sort((a, b) => a.distancePixels - b.distancePixels || a.minLostPixels - b.minLostPixels);
  const aggressiveAnchor = params.tierToleranceAnchorsPixels.Aggressive;
  const isBenign = (row: DCandidateRow): boolean => {
    const oracle = row.oracle?.symmetricMax ?? null;
    const pixel = row.pixelOverDiagonal;
    return row.candidateKind === "GENERATED" && oracle !== null && pixel !== null && oracle <= aggressiveAnchor * pixel && (row.flippedAreaFraction ?? 0) < params.benignMaxFlippedAreaFraction;
  };
  const noiseIds = new Set(input.noiseFixtureIds);
  const signalIds = new Set(input.signalFixtureIds);
  const table = ordered.map((policy): Omit<DThinTableRow, "selected"> => {
    const mine = rows.filter((row) => policyKey(row.spec.thin) === policyKey(policy));
    const noiseCounts = mine.filter((row) => noiseIds.has(row.fixtureId) && isBenign(row)).map(flaggedOf).filter((value): value is number => value !== null);
    const signalCounts = mine
      .filter((row) => signalIds.has(row.fixtureId) && row.candidateKind === "GENERATED" && (row.gate?.measures?.worstLostOverSource ?? 0) >= params.thinSignalMinLostOverSource)
      .map(flaggedOf)
      .filter((value): value is number => value !== null);
    const detected = signalCounts.filter((value) => value >= 1).length;
    const full = signalCounts.length === 0 || detected / signalCounts.length >= params.requiredFixtureCoverage;
    return {
      policy,
      benignNoiseRowCount: noiseCounts.length,
      benignNoiseMaxCount: noiseCounts.length === 0 ? null : Math.max(...noiseCounts),
      signalRowCount: signalCounts.length,
      signalDetectedRowCount: detected,
      signalMinCount: signalCounts.length === 0 ? null : Math.min(...signalCounts),
      eligible: noiseCounts.length > 0 && full,
      ineligibleReason: noiseCounts.length === 0 ? "no benign noise rows" : full ? null : `detects only ${String(detected)} of ${String(signalCounts.length)} signal rows`,
    };
  });
  const anySignal = table.some((row) => row.signalRowCount > 0);
  const eligible = table.filter((row) => row.eligible);
  const better = (a: Omit<DThinTableRow, "selected">, b: Omit<DThinTableRow, "selected">): number => {
    const noiseA = a.benignNoiseMaxCount ?? Infinity;
    const noiseB = b.benignNoiseMaxCount ?? Infinity;
    if (noiseA !== noiseB) return noiseA - noiseB;
    const sigA = a.signalMinCount ?? -1;
    const sigB = b.signalMinCount ?? -1;
    if (sigA !== sigB) return sigB - sigA;
    if (a.policy.minLostPixels !== b.policy.minLostPixels) return a.policy.minLostPixels - b.policy.minLostPixels;
    return a.policy.distancePixels - b.policy.distancePixels;
  };
  const findings: string[] = [];
  let chosen: Omit<DThinTableRow, "selected"> | undefined;
  let status: DCalibrationStatus = "CALIBRATED";
  if (eligible.length > 0 && anySignal) {
    chosen = [...eligible].sort(better)[0];
  } else if (table.length > 0) {
    // No policy detects every signal row (or there is no signal row): choose the most detecting policy, then the least noisy, and record the gap.
    const withNoise = table.filter((row) => row.benignNoiseRowCount > 0);
    chosen = [...(withNoise.length > 0 ? withNoise : table)].sort((a, b) => b.signalDetectedRowCount - a.signalDetectedRowCount || better(a, b))[0];
    status = "INSUFFICIENT_EVIDENCE";
    findings.push(anySignal ? "THIN_POLICY_SIGNAL_NOT_FULLY_DETECTED: no tested policy flags every signal row" : "THIN_POLICY_NO_SIGNAL_ROWS: no thin fixture row loses silhouette area, so detection could not be tested");
  }
  if (chosen !== undefined && chosen.benignNoiseMaxCount !== null && chosen.benignNoiseMaxCount > 0) findings.push(`THIN_POLICY_NOISE_NONZERO: the selected policy still flags up to ${String(chosen.benignNoiseMaxCount)} component(s) on benign candidates; the thin-component gate limit is calibrated from that noise`);
  return {
    selected: chosen === undefined ? null : chosen.policy,
    status,
    table: table.map((row) => ({ ...row, selected: chosen !== undefined && policyKey(row.policy) === policyKey(chosen.policy) })),
    noiseFixtureIds: [...noiseIds].sort(),
    signalFixtureIds: [...signalIds].sort(),
    rule: "among policies that flag every thin-fixture row that objectively loses silhouette area, the one with the lowest benign-noise maximum (ties: higher minimum signal, then smaller minimum-lost pixels, then smaller distance); otherwise the most detecting policy with INSUFFICIENT_EVIDENCE",
    findings,
  };
}

// ---------------------------------------------------------------------------
// Gate limits (E3)
// ---------------------------------------------------------------------------

export const D_GATE_LIMIT_KINDS = ["SILHOUETTE_XOR_OVER_UNION", "LOST_SILHOUETTE_RATIO", "THIN_REGION_COMPONENTS", "MISSING_UV_SEAM_EDGES", "MISSING_MATERIAL_BOUNDARY_EDGES", "INTRODUCED_DEGENERACY", "COLLAPSED_PROTECTED_EDGES"] as const;
export type DGateLimitKind = (typeof D_GATE_LIMIT_KINDS)[number];
/**
 * RATIO: a unitless ceiling. COUNT_RATE_PER_PREPARED_TRIANGLE: a rate that resolves to `ceil(rate * preparedTriangleCount)`.
 * COUNT_ABSOLUTE (PA-6): a whole-number count ceiling used as is (the thin-component count is a property of the silhouette image at the
 * calibrated raster, not of the triangle count, so a per-triangle rate would mis-normalize it).
 */
export type DGateLimitUnit = "RATIO" | "COUNT_RATE_PER_PREPARED_TRIANGLE" | "COUNT_ABSOLUTE";
export const D_GATE_LIMIT_UNITS: Readonly<Record<DGateLimitKind, DGateLimitUnit>> = {
  SILHOUETTE_XOR_OVER_UNION: "RATIO",
  LOST_SILHOUETTE_RATIO: "RATIO",
  THIN_REGION_COMPONENTS: "COUNT_ABSOLUTE",
  MISSING_UV_SEAM_EDGES: "COUNT_RATE_PER_PREPARED_TRIANGLE",
  MISSING_MATERIAL_BOUNDARY_EDGES: "COUNT_RATE_PER_PREPARED_TRIANGLE",
  INTRODUCED_DEGENERACY: "COUNT_RATE_PER_PREPARED_TRIANGLE",
  COLLAPSED_PROTECTED_EDGES: "COUNT_RATE_PER_PREPARED_TRIANGLE",
};
export const D_GATE_LIMIT_LADDERS: Readonly<Record<DGateLimitUnit, readonly number[]>> = {
  RATIO: D_RATIO_LIMIT_CANDIDATES,
  COUNT_RATE_PER_PREPARED_TRIANGLE: D_COUNT_RATE_LIMIT_CANDIDATES,
  COUNT_ABSOLUTE: D_THIN_COUNT_LIMIT_CANDIDATES,
};

/** A count limit expressed as a rate resolves to `ceil(rate * preparedTriangleCount)`; rate 0 is exactly 0. */
export function absoluteCountLimit(rate: number, preparedTriangleCount: number): number {
  if (rate <= 0) return 0;
  return Math.ceil(rate * preparedTriangleCount - 1e-9);
}

/** The limit a ladder value means for one fixture: RATIO and COUNT_ABSOLUTE pass through, a rate scales with the prepared triangle count. */
export function resolvedGateLimit(unit: DGateLimitUnit, value: number, preparedTriangleCount: number): number {
  return unit === "COUNT_RATE_PER_PREPARED_TRIANGLE" ? absoluteCountLimit(value, preparedTriangleCount) : value;
}

/** The raw measurement a gate kind compares (identity candidates measure 0). `null` when the kind was not measured. */
export function gateMeasureOf(kind: DGateLimitKind, row: DCandidateRow): number | null {
  if (row.resolvedKind === "NO_REDUCTION_NEEDED" || row.candidateKind === "NO_REDUCTION") return 0;
  const m = row.gate?.measures;
  if (m === undefined || m === null) return null;
  switch (kind) {
    case "SILHOUETTE_XOR_OVER_UNION":
      return m.worstSilhouetteXorOverUnion;
    case "LOST_SILHOUETTE_RATIO":
      return m.worstLostOverSource;
    case "THIN_REGION_COMPONENTS":
      return m.flaggedThinRegionComponentSum;
    case "MISSING_UV_SEAM_EDGES":
      return m.missingUvSeamEdges;
    case "MISSING_MATERIAL_BOUNDARY_EDGES":
      return m.missingMaterialBoundaryEdges;
    case "INTRODUCED_DEGENERACY":
      return m.introducedZeroAreaTriangles === null || m.introducedCollapsedEdges === null ? null : Math.max(m.introducedZeroAreaTriangles, m.introducedCollapsedEdges);
    case "COLLAPSED_PROTECTED_EDGES":
      return m.collapsedRetainedProtectedEdges;
  }
}

export function benignCellOf(row: DCandidateRow): { readonly tier: DTier; readonly relevance: DMeasuredRelevance } | null {
  const parts = row.spec.specId.split("/");
  if (parts[0] !== "e3" || parts[1] !== "benign") return null;
  const tier = parts[2] as DTier | undefined;
  const relevance = parts[3] as DMeasuredRelevance | undefined;
  if (tier === undefined || relevance === undefined || !(D_TIERS as readonly string[]).includes(tier) || !(D_MEASURED_RELEVANCES as readonly string[]).includes(relevance)) return null;
  return { tier, relevance };
}

export interface DGateLimitCell {
  readonly role: DMeasuredRole;
  readonly tier: DTier;
  readonly relevance: DMeasuredRelevance;
  readonly kind: DGateLimitKind;
  readonly unit: DGateLimitUnit;
  /** Selected value: a ratio, or a rate per prepared triangle (null when no ladder value suffices). */
  readonly selection: DCellSelection<number>;
  /** Measure per applicable fixture (a ratio, or the raw count): the benign evidence the limit is the ladder ceiling of. */
  readonly benignMeasures: Readonly<Record<string, number>>;
  readonly benignMax: number | null;
  readonly bindingFixtureId: string | null;
}

export interface DDamagingControlVerdict {
  readonly fixtureId: string;
  readonly role: DMeasuredRole;
  readonly relevance: DMeasuredRelevance;
  readonly retention: number | null;
  /** oracle deviation divided by the Aggressive tolerance at the row's raster (null when the oracle is unavailable). */
  readonly oracleOverAggressiveTolerance: number | null;
  readonly class: "DAMAGING" | "OUT_OF_TOLERANCE" | "WITHIN_TOLERANCE" | "UNCLASSIFIED";
  readonly flippedAreaFraction: number | null;
  readonly sliverBelowEpsilonCount: number | null;
  readonly sliverNearCount: number | null;
  readonly firedKinds: readonly DGateLimitKind[];
  readonly verdict: "FIRES" | "PASSES_ALL_GATES" | "NOT_EVALUATED";
  /**
   * The verdict against the RAW per-cell selection (before monotonicity closure / borrowing). `verdict` is the verdict against the limits the catalog
   * actually carries when the controls are classified over the final cells (`deriveGateLimits`); a closure that loosens a limit past a control shows up
   * as `verdictAtRawSelection !== verdict`.
   */
  readonly verdictAtRawSelection: "FIRES" | "PASSES_ALL_GATES" | "NOT_EVALUATED";
  /** The raw gate measurement of every kind the row measured (a ratio, or the raw count): lets the catalog validation re-evaluate the control through the real resolver. */
  readonly measures: Readonly<Record<string, number>>;
  /** For a DAMAGING control that passes every gate: why. */
  readonly gapClass: "GATE_INSENSITIVE_TO_CONTROL" | "POTENTIAL_GATE_GAP" | null;
}

export interface DGateLimitSelection {
  readonly cells: readonly DGateLimitCell[];
  readonly controls: readonly DDamagingControlVerdict[];
  readonly findings: readonly string[];
}

/** Fixtures whose measurements may BIND a gate limit: the retention-selecting classes of the role plus the material-boundary class (which alone can carry that kind). */
function gateSelecting(fixtures: readonly DFixtureFacts[], role: DMeasuredRole): readonly DFixtureFacts[] {
  const classes = D_RETENTION_SELECTING_CLASSES[role];
  return fixtures.filter((fixture) => fixture.role === role && usableForOracle(fixture) && (classes.includes(fixture.fixtureClass) || fixture.fixtureClass === "MATERIAL_BOUNDARY"));
}

export function selectGateLimits(input: {
  readonly rows: readonly DCandidateRow[];
  readonly fixtures: readonly DFixtureFacts[];
  readonly params: DSelectionRuleParameters;
}): DGateLimitSelection {
  const { params } = input;
  const findings: string[] = [];
  const triOf = new Map(input.fixtures.map((fixture) => [fixture.id, fixture.preparedTriangleCount ?? 0] as const));
  const cells: DGateLimitCell[] = [];
  for (const role of D_MEASURED_ROLES) {
    const selecting = gateSelecting(input.fixtures, role);
    const selectingIds = new Set(selecting.map((fixture) => fixture.id));
    const nonApplicable: DNonApplicable[] = input.fixtures.filter((fixture) => fixture.role === role && !selectingIds.has(fixture.id)).map((fixture) => ({ fixtureId: fixture.id, reason: `class ${fixture.fixtureClass}: measured and reported, never binds a gate limit` }));
    for (const tier of D_TIERS) {
      for (const relevance of D_MEASURED_RELEVANCES) {
        const benignRows = input.rows.filter((row) => {
          const cell = benignCellOf(row);
          return cell !== null && cell.tier === tier && cell.relevance === relevance && row.spec.role === role && selectingIds.has(row.fixtureId);
        });
        for (const kind of D_GATE_LIMIT_KINDS) {
          const unit = D_GATE_LIMIT_UNITS[kind];
          const ladder = D_GATE_LIMIT_LADDERS[unit];
          const measures: Record<string, number> = {};
          const unmeasured: string[] = [];
          for (const row of benignRows) {
            const value = gateMeasureOf(kind, row);
            if (value === null) unmeasured.push(row.fixtureId);
            else measures[row.fixtureId] = value;
          }
          const applicableIds = Object.keys(measures).sort();
          let bindingFixtureId: string | null = null;
          let benignMax: number | null = null;
          for (const id of applicableIds) {
            const value = measures[id] as number;
            if (benignMax === null || value > benignMax) {
              benignMax = value;
              bindingFixtureId = id;
            }
          }
          const table = ladder.map((candidate): Omit<DTableRow<number>, "selected"> => {
            const failing = applicableIds.filter((id) => (measures[id] as number) > resolvedGateLimit(unit, candidate, triOf.get(id) ?? 0));
            const worst = applicableIds.reduce<number | null>((acc, id) => {
              const limit = resolvedGateLimit(unit, candidate, triOf.get(id) ?? 0);
              const value = measures[id] as number;
              const over = limit === 0 ? (value === 0 ? 0 : Infinity) : value / limit;
              return acc === null ? over : Math.max(acc, over);
            }, null);
            return { value: candidate, passes: applicableIds.length > 0 && failing.length === 0, evaluatedFixtureCount: applicableIds.length, failingFixtureIds: failing, worstMetricOverThreshold: worst === null || !Number.isFinite(worst) ? null : sig9(worst), perFixture: [] as readonly DFixtureVerdict[] };
          });
          const index = table.findIndex((row) => row.passes);
          const status: DCalibrationStatus = applicableIds.length === 0 ? "NOT_APPLICABLE" : index < 0 ? "INSUFFICIENT_EVIDENCE" : "CALIBRATED";
          const nonApplicableForKind: DNonApplicable[] = [...nonApplicable, ...unmeasured.sort().map((id) => ({ fixtureId: id, reason: "kind not measured for this fixture" }))];
          cells.push({
            role,
            tier,
            relevance,
            kind,
            unit,
            selection: {
              selectedValue: index < 0 ? null : (table[index] as Omit<DTableRow<number>, "selected">).value,
              status,
              table: table.map((row, rowIndex) => ({ ...row, selected: rowIndex === index })),
              applicableFixtureIds: applicableIds,
              nonApplicable: nonApplicableForKind,
              bindingFixtureIds: bindingFixtureId === null ? [] : [bindingFixtureId],
              headroom: index < 0 ? null : ((table[index] as Omit<DTableRow<number>, "selected">).worstMetricOverThreshold ?? null),
              limitation: applicableIds.length === 0 ? "no applicable benign measurement" : applicableIds.length < params.minimumFixturesForRoleVariation ? `only ${String(applicableIds.length)} applicable fixture(s)` : null,
            },
            benignMeasures: Object.fromEntries(applicableIds.map((id) => [id, measures[id] as number])),
            benignMax,
            bindingFixtureId,
          });
          if (index < 0 && applicableIds.length > 0) findings.push(`GATE_LIMIT_LADDER_EXCEEDED: ${role}/${tier}/${relevance}/${kind}: no ladder value covers the benign maximum ${String(benignMax)}`);
        }
      }
    }
  }
  const controls = classifyControls({ rows: input.rows, fixtures: input.fixtures, cells, params });
  findings.push(...controlFindingsOf(controls));
  return { cells, controls, findings };
}

/** The named findings of a classified control set (a damaging control that passes every gate). */
export function controlFindingsOf(controls: readonly DDamagingControlVerdict[]): readonly string[] {
  const findings: string[] = [];
  for (const control of controls) {
    if (control.gapClass === "POTENTIAL_GATE_GAP") findings.push(`POTENTIAL_GATE_GAP: ${control.fixtureId} ${control.role}/${control.relevance} retention ${String(control.retention)} is damaging by the oracle, passes every gate and carries flipped/sliver evidence`);
    if (control.gapClass === "GATE_INSENSITIVE_TO_CONTROL") findings.push(`GATE_INSENSITIVE_TO_CONTROL: ${control.fixtureId} ${control.role}/${control.relevance} retention ${String(control.retention)} is damaging by the oracle but no calibrated gate limit fires`);
  }
  return findings;
}

/** `true` for the two findings `controlFindingsOf` names (the evidence replaces the raw-selection ones with the final-limit ones). */
export const isControlFinding = (finding: string): boolean => finding.startsWith("POTENTIAL_GATE_GAP:") || finding.startsWith("GATE_INSENSITIVE_TO_CONTROL:");

/** The Aggressive-tier (loosest) limit of a kind for a fixture, as an absolute number (ratio, or integer count). */
function limitFor(cells: readonly DGateLimitCell[], role: DMeasuredRole, relevance: DMeasuredRelevance, kind: DGateLimitKind, preparedTriangleCount: number): number | null {
  const cell = cells.find((entry) => entry.role === role && entry.tier === "Aggressive" && entry.relevance === relevance && entry.kind === kind);
  const value = cell?.selection.selectedValue ?? null;
  if (value === null || cell === undefined) return null;
  return resolvedGateLimit(cell.unit, value, preparedTriangleCount);
}

/**
 * Classifies every damaging-control row against the Aggressive-tier (loosest) limit of `cells`. `rawCells` (optional) are the raw per-cell selections: when
 * given, `cells` are the FINAL cells (the limits the catalog carries) and each control also records its verdict at the raw selection.
 */
export function classifyControls(input: {
  readonly rows: readonly DCandidateRow[];
  readonly fixtures: readonly DFixtureFacts[];
  readonly cells: readonly DGateLimitCell[];
  readonly rawCells?: readonly DGateLimitCell[];
  readonly params: DSelectionRuleParameters;
}): readonly DDamagingControlVerdict[] {
  const { params } = input;
  const out: DDamagingControlVerdict[] = [];
  const triOf = new Map(input.fixtures.map((fixture) => [fixture.id, fixture.preparedTriangleCount ?? 0] as const));
  for (const row of input.rows) {
    if (!row.spec.specId.startsWith("e3/damaging/")) continue;
    const role = row.spec.role;
    const relevance = row.spec.relevance;
    const oracle = row.oracle?.symmetricMax ?? null;
    const pixel = row.pixelOverDiagonal;
    const tolerance = pixel === null ? null : params.tierToleranceAnchorsPixels.Aggressive * pixel;
    const ratio = oracle === null || tolerance === null || tolerance === 0 ? null : sig9(oracle / tolerance);
    const cls: DDamagingControlVerdict["class"] = ratio === null ? "UNCLASSIFIED" : ratio > params.damagingToleranceMultiple ? "DAMAGING" : ratio > 1 ? "OUT_OF_TOLERANCE" : "WITHIN_TOLERANCE";
    const evaluateOver = (cells: readonly DGateLimitCell[]): { readonly fired: readonly DGateLimitKind[]; readonly verdict: DDamagingControlVerdict["verdict"] } => {
      const firedKinds: DGateLimitKind[] = [];
      let evaluatedAny = false;
      for (const kind of D_GATE_LIMIT_KINDS) {
        const measure = gateMeasureOf(kind, row);
        const limit = limitFor(cells, role, relevance, kind, triOf.get(row.fixtureId) ?? 0);
        if (measure === null || limit === null) continue;
        evaluatedAny = true;
        if (measure > limit) firedKinds.push(kind);
      }
      return { fired: firedKinds, verdict: !evaluatedAny ? "NOT_EVALUATED" : firedKinds.length > 0 ? "FIRES" : "PASSES_ALL_GATES" };
    };
    const final = evaluateOver(input.cells);
    const fired = final.fired;
    const verdict = final.verdict;
    const verdictAtRawSelection = input.rawCells === undefined ? verdict : evaluateOver(input.rawCells).verdict;
    const flipped = row.flippedAreaFraction ?? null;
    const belowEpsilon = row.sliver?.belowProductionEpsilonCount ?? null;
    const near = row.sliver?.nearSliverCount ?? null;
    const blindSpot = (flipped !== null && flipped >= params.benignMaxFlippedAreaFraction) || (belowEpsilon ?? 0) > 0 || (near ?? 0) > 0;
    out.push({
      fixtureId: row.fixtureId,
      role,
      relevance,
      retention: row.spec.retention,
      oracleOverAggressiveTolerance: ratio,
      class: cls,
      flippedAreaFraction: flipped,
      sliverBelowEpsilonCount: belowEpsilon,
      sliverNearCount: near,
      firedKinds: fired,
      verdict,
      verdictAtRawSelection,
      measures: Object.fromEntries(D_GATE_LIMIT_KINDS.flatMap((kind) => {
        const measure = gateMeasureOf(kind, row);
        return measure === null ? [] : [[kind, measure] as const];
      })),
      gapClass: cls === "DAMAGING" && verdict === "PASSES_ALL_GATES" ? (blindSpot ? "POTENTIAL_GATE_GAP" : "GATE_INSENSITIVE_TO_CONTROL") : null,
    });
  }
  return out.sort((a, b) => (a.fixtureId < b.fixtureId ? -1 : a.fixtureId > b.fixtureId ? 1 : a.relevance < b.relevance ? -1 : a.relevance > b.relevance ? 1 : (a.retention ?? 0) - (b.retention ?? 0)));
}
