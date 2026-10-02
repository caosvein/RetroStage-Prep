/**
 * RSP-6G-D (D3-D7): the PURE, deterministic selection functions (`rsp6g.geometryCalibrationSelection.v1`).
 *
 * Every function here takes measurement rows (and the declared protocol parameters) and returns a selection with its FULL candidate table: every tested
 * value, the per-fixture verdicts that made it pass or fail, the rejection reasons, the applicable and non-applicable fixtures, and the selected value.
 * Nothing reads a clock, a file, the environment or any state; the same rows give the same selection byte for byte, so the checked-in evidence can be
 * re-derived and compared (`d-evidence.ts`).
 *
 * The selection rules are the ONLY place a calibration number is chosen, and they only ever choose a value from a DECLARED grid (`d-protocol.ts`);
 * no function interpolates, searches at runtime, or invents a value.
 */
import type { DCandidateRow } from "./d-measure-core.ts";
import {
  D_RASTER_CANDIDATES,
  D_RASTER_REFERENCE,
  D_RETENTION_CANDIDATES,
  D_RETENTION_SELECTING_CLASSES,
  D_TIERS,
  type DCalibrationStatus,
  type DFixtureClass,
  type DMeasuredRelevance,
  type DMeasuredRole,
  type DSelectionRuleParameters,
  type DTier,
} from "./d-protocol.ts";

// ---------------------------------------------------------------------------
// Small pure helpers
// ---------------------------------------------------------------------------

/** Nearest-rank quantile (deterministic): the ceil(q*n)-th smallest value; NaN for an empty input. */
export function quantile(values: readonly number[], q: number): number {
  if (values.length === 0) return Number.NaN;
  const sorted = [...values].sort((a, b) => a - b);
  const index = Math.min(sorted.length - 1, Math.max(0, Math.ceil(q * sorted.length) - 1));
  return sorted[index] as number;
}

/** The first grid value >= `value` (within a relative 1e-9 tolerance); null when the value exceeds the whole grid. Grid must be ascending. */
export function ceilToGrid(value: number, grid: readonly number[]): number | null {
  for (const candidate of grid) if (candidate >= value - Math.abs(value) * 1e-9 - 1e-15) return candidate;
  return null;
}

/** Rounds a derived value to 9 significant digits so selections are stable across platforms. */
export const sig9 = (value: number): number => (Number.isFinite(value) ? Number(value.toPrecision(9)) : value);

export interface DFixtureFacts {
  readonly id: string;
  readonly fixtureClass: DFixtureClass;
  readonly role: DMeasuredRole;
  readonly sourceSha256: string;
  readonly preparedTriangleCount: number | null;
  readonly boundsDiagonal: number;
  readonly hasUv: boolean;
  readonly hasNormal: boolean;
  readonly preparedEqualsSource: boolean;
  readonly eligibilityMode: string;
  readonly exactBasisResolved: boolean;
}

/** A fixture can carry a full-coverage gate measurement only with NORMAL and TEXCOORD_0 and a resolved exact basis (the RSP-6G-C full-coverage rule). */
export const usableForGate = (fixture: DFixtureFacts): boolean => fixture.exactBasisResolved && fixture.hasUv && fixture.hasNormal;
/** The deviation oracle is valid only when preparation left the primitive unchanged. */
export const usableForOracle = (fixture: DFixtureFacts): boolean => usableForGate(fixture) && fixture.preparedEqualsSource;

export type PixelTable = Readonly<Record<string, Readonly<Record<string, number>>>>;

/** `pixelOverDiagonal` for one fixture at one raster, from the rows (the rig's finest pixel edge divided by the bounds diagonal). */
export function pixelOf(table: PixelTable, fixtureId: string, raster: number): number | null {
  const value = table[fixtureId]?.[String(raster)];
  return value === undefined ? null : value;
}

export function buildPixelTable(rows: readonly DCandidateRow[]): PixelTable {
  const table: Record<string, Record<string, number>> = {};
  for (const row of rows) {
    if (row.pixelOverDiagonal === null) continue;
    const forFixture = (table[row.fixtureId] ??= {});
    forFixture[String(row.spec.raster)] = row.pixelOverDiagonal;
  }
  return table;
}

// ---------------------------------------------------------------------------
// Shared selection result shapes
// ---------------------------------------------------------------------------

export interface DFixtureVerdict {
  readonly fixtureId: string;
  readonly metric: number | null;
  readonly threshold: number | null;
  /** null: the fixture could not be evaluated for this candidate (counted as not passing, with the reason in `note`). */
  readonly passes: boolean | null;
  readonly note: string | null;
}

export interface DTableRow<V> {
  readonly value: V;
  readonly passes: boolean;
  readonly selected: boolean;
  readonly evaluatedFixtureCount: number;
  readonly failingFixtureIds: readonly string[];
  readonly worstMetricOverThreshold: number | null;
  readonly perFixture: readonly DFixtureVerdict[];
}

export interface DNonApplicable {
  readonly fixtureId: string;
  readonly reason: string;
}

export interface DCellSelection<V> {
  readonly selectedValue: V | null;
  readonly status: DCalibrationStatus;
  readonly table: readonly DTableRow<V>[];
  readonly applicableFixtureIds: readonly string[];
  readonly nonApplicable: readonly DNonApplicable[];
  /** The fixtures that fail the first rejected candidate: what stopped the selection from going further. */
  readonly bindingFixtureIds: readonly string[];
  readonly headroom: number | null;
  readonly limitation: string | null;
}

/** Returns the table with `selected` marked at `selectedIndex`. */
function markSelected<V>(rows: readonly Omit<DTableRow<V>, "selected">[], selectedIndex: number | null): readonly DTableRow<V>[] {
  return rows.map((row, index) => ({ ...row, selected: index === selectedIndex }));
}

/** Index of the last candidate of the contiguous passing prefix (candidates ordered most conservative first); null when the first fails. */
export function lastContiguousPassIndex(passes: readonly boolean[]): number | null {
  let last: number | null = null;
  for (let i = 0; i < passes.length; i += 1) {
    if (passes[i] === true) last = i;
    else break;
  }
  return last;
}

/** Index of the first candidate from which EVERY later candidate passes (candidates ordered loosest first); null when the last fails. */
export function firstOfPassingSuffixIndex(passes: readonly boolean[]): number | null {
  let first: number | null = null;
  for (let i = passes.length - 1; i >= 0; i -= 1) {
    if (passes[i] === true) first = i;
    else break;
  }
  return first;
}

// ---------------------------------------------------------------------------
// S1: rig raster per relevance (E1 convergence)
// ---------------------------------------------------------------------------

export interface DRasterTableRow {
  readonly raster: number;
  readonly pairCount: number;
  readonly xorQuantileRelativeError: number | null;
  readonly lostQuantileRelativeError: number | null;
  /** max of the two quantile errors: the convergence metric the epsilon is compared with. */
  readonly convergenceMetric: number | null;
}

export interface DRasterSelection {
  readonly referenceRaster: number;
  readonly table: readonly DRasterTableRow[];
  readonly selectedByRelevance: Readonly<Record<DMeasuredRelevance, number | null>>;
  readonly statusByRelevance: Readonly<Record<DMeasuredRelevance, DCalibrationStatus>>;
  readonly epsilonByRelevance: Readonly<Record<DMeasuredRelevance, number>>;
  readonly pixelTable: PixelTable;
  readonly applicableFixtureIds: readonly string[];
  readonly nonApplicable: readonly DNonApplicable[];
  readonly findings: readonly string[];
}

function xorOf(row: DCandidateRow | undefined): number | null {
  return row?.gate?.measures?.worstSilhouetteXorOverUnion ?? null;
}
function lostOf(row: DCandidateRow | undefined): number | null {
  return row?.gate?.measures?.worstLostOverSource ?? null;
}

export function selectRasters(input: { readonly rows: readonly DCandidateRow[]; readonly fixtures: readonly DFixtureFacts[]; readonly params: DSelectionRuleParameters; readonly rasterCandidates?: readonly number[]; readonly referenceRaster?: number }): DRasterSelection {
  const { rows, params } = input;
  const candidates = input.rasterCandidates ?? D_RASTER_CANDIDATES;
  const reference = input.referenceRaster ?? D_RASTER_REFERENCE;
  const byKey = new Map<string, DCandidateRow>();
  for (const row of rows) byKey.set(`${row.fixtureId}|${String(row.spec.retention)}|${String(row.spec.raster)}`, row);
  const fixtureIds = [...new Set(rows.map((row) => row.fixtureId))].sort();
  const retentions = [...new Set(rows.map((row) => row.spec.retention))].filter((value): value is number => value !== null).sort((a, b) => b - a);
  const nonApplicable: DNonApplicable[] = [];
  const applicable = new Set<string>();
  const table: DRasterTableRow[] = candidates.map((raster) => {
    const xorErrors: number[] = [];
    const lostErrors: number[] = [];
    for (const fixtureId of fixtureIds) {
      for (const retention of retentions) {
        const ref = byKey.get(`${fixtureId}|${String(retention)}|${String(reference)}`);
        const row = byKey.get(`${fixtureId}|${String(retention)}|${String(raster)}`);
        const refX = xorOf(ref);
        const rowX = xorOf(row);
        const refL = lostOf(ref);
        const rowL = lostOf(row);
        if (refX === null || rowX === null || refL === null || rowL === null) continue;
        applicable.add(fixtureId);
        xorErrors.push(Math.abs(rowX - refX) / (refX + params.rasterConvergenceFloor));
        lostErrors.push(Math.abs(rowL - refL) / (refL + params.rasterConvergenceFloor));
      }
    }
    const xorQ = xorErrors.length === 0 ? null : sig9(quantile(xorErrors, params.rasterConvergenceQuantile));
    const lostQ = lostErrors.length === 0 ? null : sig9(quantile(lostErrors, params.rasterConvergenceQuantile));
    return { raster, pairCount: xorErrors.length, xorQuantileRelativeError: xorQ, lostQuantileRelativeError: lostQ, convergenceMetric: xorQ === null || lostQ === null ? null : Math.max(xorQ, lostQ) };
  });
  for (const fixture of input.fixtures) if (!applicable.has(fixture.id)) nonApplicable.push({ fixtureId: fixture.id, reason: usableForGate(fixture) ? "no convergence rows" : "not usable for a full-coverage gate measurement (needs NORMAL, TEXCOORD_0 and a resolved exact basis)" });

  const selectedByRelevance = {} as Record<DMeasuredRelevance, number | null>;
  const statusByRelevance = {} as Record<DMeasuredRelevance, DCalibrationStatus>;
  const findings: string[] = [];
  for (const relevance of ["CLOSE_VIEW", "MID_VIEW", "DISTANT"] as const) {
    const epsilon = params.rasterConvergenceEpsilon[relevance];
    // Stable-suffix rule: the smallest raster from which every larger candidate also converges.
    const passes = table.map((row) => row.convergenceMetric !== null && row.convergenceMetric <= epsilon);
    const index = firstOfPassingSuffixIndex(passes);
    selectedByRelevance[relevance] = index === null ? null : (table[index] as DRasterTableRow).raster;
    statusByRelevance[relevance] = index === null ? "INSUFFICIENT_EVIDENCE" : "CALIBRATED";
    if (index === null) findings.push(`RASTER_NOT_CONVERGED: no candidate raster converges within epsilon ${String(epsilon)} for ${relevance}`);
  }
  if (selectedByRelevance.CLOSE_VIEW !== null && selectedByRelevance.MID_VIEW !== null && selectedByRelevance.CLOSE_VIEW === selectedByRelevance.MID_VIEW) findings.push("RELEVANCE_RASTER_INDISTINGUISHABLE: CLOSE_VIEW and MID_VIEW select the same raster");
  if (selectedByRelevance.MID_VIEW !== null && selectedByRelevance.DISTANT !== null && selectedByRelevance.MID_VIEW === selectedByRelevance.DISTANT) findings.push("RELEVANCE_RASTER_INDISTINGUISHABLE: MID_VIEW and DISTANT select the same raster");
  return {
    referenceRaster: reference,
    table,
    selectedByRelevance,
    statusByRelevance,
    epsilonByRelevance: params.rasterConvergenceEpsilon,
    pixelTable: buildPixelTable(rows),
    applicableFixtureIds: [...applicable].sort(),
    nonApplicable,
    findings,
  };
}

// ---------------------------------------------------------------------------
// S2: DF-1 retention per (role, tier, relevance) from the oracle retention curves (E2)
// ---------------------------------------------------------------------------

/** The identity candidate (retention 1 = NO_REDUCTION_NEEDED, zero deviation by definition) followed by the declared grid, most conservative first. */
export const RETENTION_CANDIDATES_WITH_IDENTITY: readonly number[] = [1, ...D_RETENTION_CANDIDATES];

export interface DRetentionCell {
  readonly role: DMeasuredRole;
  readonly tier: DTier;
  readonly relevance: DMeasuredRelevance;
  readonly raster: number;
  readonly selection: DCellSelection<number>;
}

export interface DRetentionSelection {
  readonly cells: readonly DRetentionCell[];
  readonly selectingFixtureIdsByRole: Readonly<Record<DMeasuredRole, readonly string[]>>;
  readonly findings: readonly string[];
}

function evaluateRetentionCandidate(input: {
  readonly value: number;
  readonly fixtures: readonly DFixtureFacts[];
  readonly rowsByFixture: ReadonlyMap<string, DCandidateRow>;
  readonly anchorPixels: number;
  readonly raster: number;
  readonly pixelTable: PixelTable;
  readonly params: DSelectionRuleParameters;
}): Omit<DTableRow<number>, "selected"> {
  const perFixture: DFixtureVerdict[] = input.fixtures.map((fixture): DFixtureVerdict => {
    const pixel = pixelOf(input.pixelTable, fixture.id, input.raster);
    if (pixel === null) return { fixtureId: fixture.id, metric: null, threshold: null, passes: null, note: `no pixel size for raster ${String(input.raster)}` };
    const threshold = sig9(input.anchorPixels * pixel);
    if (input.value === 1) return { fixtureId: fixture.id, metric: 0, threshold, passes: true, note: "identity candidate: retention 1 is NO_REDUCTION_NEEDED (zero deviation by definition)" };
    const row = input.rowsByFixture.get(fixture.id);
    if (row === undefined) return { fixtureId: fixture.id, metric: null, threshold, passes: null, note: "no measurement row" };
    if (row.resolvedKind === "NO_REDUCTION_NEEDED") return { fixtureId: fixture.id, metric: 0, threshold, passes: true, note: "DF-1 resolved NO_REDUCTION_NEEDED (zero deviation)" };
    if (row.candidateKind === "NO_REDUCTION") return { fixtureId: fixture.id, metric: 0, threshold, passes: true, note: "the simplifier produced no reduction at this request (the candidate equals the prepared topology: zero deviation by identity)" };
    if (row.candidateKind !== "GENERATED") return { fixtureId: fixture.id, metric: null, threshold, passes: false, note: `candidate ${row.candidateKind}${row.reason === null ? "" : `: ${row.reason}`}` };
    const deviation = row.oracle?.symmetricMax ?? null;
    if (deviation === null) return { fixtureId: fixture.id, metric: null, threshold, passes: null, note: "no oracle deviation" };
    const flipped = row.flippedAreaFraction ?? 0;
    if (flipped >= input.params.benignMaxFlippedAreaFraction) return { fixtureId: fixture.id, metric: deviation, threshold, passes: false, note: `flipped area fraction ${String(flipped)} >= ${String(input.params.benignMaxFlippedAreaFraction)}` };
    return { fixtureId: fixture.id, metric: deviation, threshold, passes: deviation <= threshold, note: null };
  });
  const evaluated = perFixture.filter((entry) => entry.passes !== null);
  const failing = perFixture.filter((entry) => entry.passes === false || entry.passes === null).map((entry) => entry.fixtureId);
  const worst = perFixture.reduce<number | null>((acc, entry) => (entry.metric === null || entry.threshold === null || entry.threshold === 0 ? acc : acc === null ? entry.metric / entry.threshold : Math.max(acc, entry.metric / entry.threshold)), null);
  const coverage = perFixture.length === 0 ? 0 : perFixture.filter((entry) => entry.passes === true).length / perFixture.length;
  return { value: input.value, passes: perFixture.length > 0 && coverage >= input.params.requiredFixtureCoverage, evaluatedFixtureCount: evaluated.length, failingFixtureIds: failing, worstMetricOverThreshold: worst === null ? null : sig9(worst), perFixture };
}

export function selectRetentionCells(input: {
  readonly rows: readonly DCandidateRow[];
  readonly fixtures: readonly DFixtureFacts[];
  readonly rasterByRelevance: Readonly<Record<DMeasuredRelevance, number>>;
  readonly pixelTable: PixelTable;
  readonly params: DSelectionRuleParameters;
}): DRetentionSelection {
  const { params } = input;
  const cells: DRetentionCell[] = [];
  const findings: string[] = [];
  const selectingIdsByRole = { STATIC_PROP: [] as string[], ENVIRONMENT_MODULE: [] as string[] } as Record<DMeasuredRole, string[]>;
  for (const role of ["STATIC_PROP", "ENVIRONMENT_MODULE"] as const) {
    const classes = D_RETENTION_SELECTING_CLASSES[role];
    // A fixture the existing simplifier cannot reduce at ANY candidate (an unwelded / fully protected topology) carries no deviation information: it is
    // applicability evidence (NO_REDUCTION at every request), not a deviation, and is excluded from the cell with that reason.
    const generatedSomewhere = new Set<string>();
    for (const row of input.rows) if (row.candidateKind === "GENERATED") generatedSomewhere.add(row.fixtureId);
    const selecting = input.fixtures.filter((fixture) => fixture.role === role && classes.includes(fixture.fixtureClass) && usableForOracle(fixture) && generatedSomewhere.has(fixture.id));
    const nonApplicable: DNonApplicable[] = input.fixtures
      .filter((fixture) => fixture.role === role && !selecting.includes(fixture))
      .map((fixture) => ({
        fixtureId: fixture.id,
        reason: !classes.includes(fixture.fixtureClass)
          ? `review class ${fixture.fixtureClass}: measured and reported, never selects a retention`
          : !usableForOracle(fixture)
            ? "not usable for the oracle (needs NORMAL, TEXCOORD_0, an exact basis and an unchanged preparation)"
            : "NO_REDUCTION_AT_EVERY_REQUEST: the existing simplifier cannot reduce this prepared topology (applicability evidence, not a deviation)",
      }));
    selectingIdsByRole[role] = selecting.map((fixture) => fixture.id).sort();
    for (const tier of D_TIERS) {
      for (const relevance of ["CLOSE_VIEW", "MID_VIEW", "DISTANT"] as const) {
        const raster = input.rasterByRelevance[relevance];
        const anchor = params.tierToleranceAnchorsPixels[tier];
        const table = RETENTION_CANDIDATES_WITH_IDENTITY.map((value) => {
          const rowsByFixture = new Map<string, DCandidateRow>();
          for (const row of input.rows) if (row.spec.retention === value) rowsByFixture.set(row.fixtureId, row);
          return evaluateRetentionCandidate({ value, fixtures: selecting, rowsByFixture, anchorPixels: anchor, raster, pixelTable: input.pixelTable, params });
        });
        const index = lastContiguousPassIndex(table.map((row) => row.passes));
        const next = index === null ? undefined : table[index + 1];
        const selectedRow = index === null ? undefined : table[index];
        // A cell is CALIBRATED only when its value is BOUND by evidence: some applicable fixture fails the next candidate. When the whole grid passes, the
        // evidence cannot say where retention becomes unsafe (GRID_FLOOR_NOT_BINDING): the tested floor is recorded, the status is INSUFFICIENT_EVIDENCE.
        const floorNotBinding = index !== null && index === table.length - 1;
        const status: DCalibrationStatus = index === null || floorNotBinding ? "INSUFFICIENT_EVIDENCE" : "CALIBRATED";
        if (floorNotBinding) findings.push(`GRID_FLOOR_NOT_BINDING: ${role}/${tier}/${relevance}: every applicable fixture passes the whole retention grid; the evidence cannot bind this cell`);
        cells.push({
          role,
          tier,
          relevance,
          raster,
          selection: {
            selectedValue: selectedRow === undefined ? null : selectedRow.value,
            status,
            table: markSelected(table, index),
            applicableFixtureIds: selecting.map((fixture) => fixture.id).sort(),
            nonApplicable,
            bindingFixtureIds: next === undefined ? [] : next.failingFixtureIds,
            headroom: selectedRow?.worstMetricOverThreshold ?? null,
            limitation: selecting.length < params.minimumFixturesForRoleVariation ? `only ${String(selecting.length)} applicable fixture(s) for role ${role}` : null,
          },
        });
        if (index === null) findings.push(`RETENTION_NOT_SELECTABLE: ${role}/${tier}/${relevance}: even the first candidate fails`);
      }
    }
  }
  return { cells, selectingFixtureIdsByRole: selectingIdsByRole, findings };
}

/** The retention tables per role in DF-1 shape: tier -> { closeView, midView, distant }; null when a cell has no selection. */
export type RetentionTable = Readonly<Record<DTier, { readonly closeView: number | null; readonly midView: number | null; readonly distant: number | null }>>;

export function retentionTableForRole(selection: DRetentionSelection, role: DMeasuredRole): RetentionTable {
  const value = (tier: DTier, relevance: DMeasuredRelevance): number | null => selection.cells.find((cell) => cell.role === role && cell.tier === tier && cell.relevance === relevance)?.selection.selectedValue ?? null;
  const entry = (tier: DTier): RetentionTable[DTier] => ({ closeView: value(tier, "CLOSE_VIEW"), midView: value(tier, "MID_VIEW"), distant: value(tier, "DISTANT") });
  return { Conservative: entry("Conservative"), Balanced: entry("Balanced"), Aggressive: entry("Aggressive") };
}

// ---------------------------------------------------------------------------
// S3: preservation intent (E2b)
// ---------------------------------------------------------------------------

export interface DIntentTableRow {
  readonly intentId: string;
  /** Geometric mean over (fixture, probe) of oracle deviation divided by the default intent's deviation at the same point. */
  readonly geomeanDeviationRatio: number | null;
  readonly worstDeviationRatio: number | null;
  readonly targetReachedRate: number | null;
  readonly defaultTargetReachedRate: number | null;
  readonly pairCount: number;
  readonly eligible: boolean;
  readonly ineligibleReason: string | null;
  readonly selected: boolean;
}

export interface DIntentSelection {
  readonly selectedIntentId: string;
  readonly status: DCalibrationStatus;
  readonly table: readonly DIntentTableRow[];
  readonly applicableFixtureIds: readonly string[];
  readonly rule: string;
}

export function selectIntent(input: { readonly rows: readonly DCandidateRow[]; readonly fixtures: readonly DFixtureFacts[]; readonly defaultIntentId: string; readonly intentIds: readonly string[]; readonly params: DSelectionRuleParameters }): DIntentSelection {
  const { rows, params } = input;
  const key = (row: DCandidateRow): string => `${row.fixtureId}|${String(row.spec.retention)}`;
  const byIntent = new Map<string, Map<string, DCandidateRow>>();
  for (const row of rows) {
    const map = byIntent.get(row.spec.intentId) ?? new Map<string, DCandidateRow>();
    map.set(key(row), row);
    byIntent.set(row.spec.intentId, map);
  }
  const defaults = byIntent.get(input.defaultIntentId) ?? new Map<string, DCandidateRow>();
  const applicable = new Set<string>();
  const stats = input.intentIds.map((intentId) => {
    const map = byIntent.get(intentId) ?? new Map<string, DCandidateRow>();
    const logRatios: number[] = [];
    let worst: number | null = null;
    let reached = 0;
    let defaultReached = 0;
    let pairs = 0;
    for (const [pairKey, base] of defaults) {
      const row = map.get(pairKey);
      if (row === undefined || base.oracle?.symmetricMax == null || row.oracle?.symmetricMax == null || base.candidateKind !== "GENERATED") continue;
      pairs += 1;
      applicable.add(row.fixtureId);
      if (row.targetReached === true) reached += 1;
      if (base.targetReached === true) defaultReached += 1;
      const baseline = Math.max(base.oracle.symmetricMax, 1e-12);
      const ratio = Math.max(row.oracle.symmetricMax, 1e-12) / baseline;
      logRatios.push(Math.log(ratio));
      worst = worst === null ? ratio : Math.max(worst, ratio);
    }
    const geomean = logRatios.length === 0 ? null : Math.exp(logRatios.reduce((a, b) => a + b, 0) / logRatios.length);
    return { intentId, geomean, worst, reachedRate: pairs === 0 ? null : reached / pairs, defaultRate: pairs === 0 ? null : defaultReached / pairs, pairs };
  });
  const tie = params.intentTieRelativeTolerance;
  const eligibleOf = (entry: (typeof stats)[number]): { readonly eligible: boolean; readonly reason: string | null } => {
    if (entry.intentId === input.defaultIntentId) return { eligible: true, reason: null };
    if (entry.geomean === null || entry.worst === null || entry.reachedRate === null || entry.defaultRate === null) return { eligible: false, reason: "not measured" };
    if (entry.reachedRate < entry.defaultRate) return { eligible: false, reason: "reaches the retention target less often than the default intent" };
    if (entry.worst > 1 + tie) return { eligible: false, reason: `worst-case deviation ratio ${String(sig9(entry.worst))} exceeds 1 + tie tolerance` };
    if (entry.geomean >= 1 - tie) return { eligible: false, reason: `no improvement beyond the tie tolerance (geomean ratio ${String(sig9(entry.geomean))})` };
    return { eligible: true, reason: null };
  };
  const candidates = stats.filter((entry) => entry.intentId !== input.defaultIntentId && eligibleOf(entry).eligible);
  const best = candidates.reduce<(typeof stats)[number] | null>((acc, entry) => (acc === null || (entry.geomean ?? Infinity) < (acc.geomean ?? Infinity) ? entry : acc), null);
  const selectedIntentId = best === null ? input.defaultIntentId : best.intentId;
  return {
    selectedIntentId,
    status: best === null ? "UNCHANGED_FROM_EXISTING_WITH_EVIDENCE" : "CALIBRATED",
    table: stats.map((entry) => {
      const verdict = eligibleOf(entry);
      return {
        intentId: entry.intentId,
        geomeanDeviationRatio: entry.geomean === null ? null : sig9(entry.geomean),
        worstDeviationRatio: entry.worst === null ? null : sig9(entry.worst),
        targetReachedRate: entry.reachedRate === null ? null : sig9(entry.reachedRate),
        defaultTargetReachedRate: entry.defaultRate === null ? null : sig9(entry.defaultRate),
        pairCount: entry.pairs,
        eligible: verdict.eligible,
        ineligibleReason: verdict.reason,
        selected: entry.intentId === selectedIntentId,
      };
    }),
    applicableFixtureIds: [...applicable].sort(),
    rule: `lowest geometric-mean oracle-deviation ratio among intents that reach the target at least as often as the default and do not worsen the worst case beyond ${String(tie)}; otherwise the default (${input.defaultIntentId}) stands`,
  };
}

// ---------------------------------------------------------------------------
// S4: targetError guard (E2c)
// ---------------------------------------------------------------------------

/** A (role, tier, relevance) cell at its FINAL retention: the shape E2c measures and `selectTargetErrorCells` evaluates. */
export interface DTargetErrorInputCell {
  readonly role: DMeasuredRole;
  readonly tier: DTier;
  readonly relevance: DMeasuredRelevance;
  readonly raster: number;
  readonly retention: number;
}

export interface DTargetErrorCell {
  readonly role: DMeasuredRole;
  readonly tier: DTier;
  readonly relevance: DMeasuredRelevance;
  readonly retention: number;
  readonly selection: DCellSelection<number>;
}

/**
 * `targetError` is a GUARD on top of the retention table (it can only stop the simplifier earlier), so it is selected, per cell and at the cell's final
 * retention, by this rule:
 *
 *   feasible(E)  = every retention-selecting fixture of the role stays within the tier tolerance AND still reaches its retention target at E
 *                  (a guard that defeats the retention table is not a guard) -- PA-7(a): a fixture whose retention target the simplifier cannot
 *                  reach even with the LOOSEST guard is not held against a tighter guard (the guard did not cause that miss);
 *   coverage(E)  = the number of usable fixtures OF THE CELL'S ROLE (review classes included) within the tier tolerance at E -- PA-7(b): a fixture
 *                  of another role measured at this cell's retention carries no evidence for the role;
 *   selected     = the feasible E with the greatest coverage; ties go to the LOOSEST E (the least intervention).
 *
 * When the loosest candidate already attains the greatest feasible coverage, no guard improves anything and the value stays at that loosest candidate
 * (`UNCHANGED_FROM_EXISTING_WITH_EVIDENCE`); a tighter value is CALIBRATED only when it protects more fixtures than no guard does.
 */
export function selectTargetErrorCells(input: {
  readonly rows: readonly DCandidateRow[];
  readonly fixtures: readonly DFixtureFacts[];
  readonly cells: readonly DTargetErrorInputCell[];
  /** Candidates, LOOSEST first. */
  readonly targetErrorCandidates: readonly number[];
  readonly pixelTable: PixelTable;
  readonly params: DSelectionRuleParameters;
}): readonly DTargetErrorCell[] {
  const usable = input.fixtures.filter(usableForOracle);
  const loosest = input.targetErrorCandidates[0];
  return input.cells.map((cell): DTargetErrorCell => {
    const anchor = input.params.tierToleranceAnchorsPixels[cell.tier];
    // PA-7(b): only the cell's own role is evidence for the cell.
    const guarded = usable.filter((fixture) => fixture.role === cell.role);
    const nonApplicable: DNonApplicable[] = input.fixtures
      .filter((fixture) => !guarded.includes(fixture))
      .map((fixture) => ({ fixtureId: fixture.id, reason: fixture.role !== cell.role ? `role ${fixture.role}: measured at this retention but carries no evidence for role ${cell.role}` : "not usable for the oracle" }));
    const selectingIds = new Set(input.fixtures.filter((fixture) => fixture.role === cell.role && D_RETENTION_SELECTING_CLASSES[cell.role].includes(fixture.fixtureClass) && usableForOracle(fixture)).map((fixture) => fixture.id));
    // PA-7(a): which fixtures reach this retention target with the LOOSEST guard (only those can be defeated by a tighter one).
    const reachedAtLoosest = new Set<string>();
    for (const row of input.rows) {
      if (row.spec.retention !== cell.retention || row.spec.targetError !== loosest) continue;
      if (row.resolvedKind === "NO_REDUCTION_NEEDED" || row.candidateKind === "NO_REDUCTION" || row.targetReached === true) reachedAtLoosest.add(row.fixtureId);
    }
    const table = input.targetErrorCandidates.map((value) => {
      const rowsByFixture = new Map<string, DCandidateRow>();
      for (const row of input.rows) if (row.spec.retention === cell.retention && row.spec.targetError === value) rowsByFixture.set(row.fixtureId, row);
      const reached = new Set<string>();
      const perFixture = guarded.map((fixture): DFixtureVerdict => {
        const pixel = pixelOf(input.pixelTable, fixture.id, cell.raster);
        const row = rowsByFixture.get(fixture.id);
        if (pixel === null || row === undefined) return { fixtureId: fixture.id, metric: null, threshold: null, passes: null, note: "no measurement row" };
        const threshold = sig9(anchor * pixel);
        if (row.resolvedKind === "NO_REDUCTION_NEEDED") {
          reached.add(fixture.id);
          return { fixtureId: fixture.id, metric: 0, threshold, passes: true, note: "NO_REDUCTION_NEEDED" };
        }
        if (row.candidateKind === "NO_REDUCTION") return { fixtureId: fixture.id, metric: 0, threshold, passes: true, note: "the simplifier produced no reduction (zero deviation by identity)" };
        if (row.candidateKind !== "GENERATED") return { fixtureId: fixture.id, metric: null, threshold, passes: false, note: `candidate ${row.candidateKind}` };
        if (row.targetReached === true) reached.add(fixture.id);
        const deviation = row.oracle?.symmetricMax ?? null;
        if (deviation === null) return { fixtureId: fixture.id, metric: null, threshold, passes: null, note: "no oracle deviation" };
        return { fixtureId: fixture.id, metric: deviation, threshold, passes: deviation <= threshold && (row.flippedAreaFraction ?? 0) < input.params.benignMaxFlippedAreaFraction, note: null };
      });
      const failing = perFixture.filter((entry) => entry.passes !== true).map((entry) => entry.fixtureId);
      const coverage = perFixture.filter((entry) => entry.passes === true).length;
      const selectingOk = [...selectingIds].every((id) => perFixture.find((entry) => entry.fixtureId === id)?.passes === true && (reached.has(id) || !reachedAtLoosest.has(id) || rowsByFixture.get(id)?.candidateKind === "NO_REDUCTION"));
      const worst = perFixture.reduce<number | null>((acc, entry) => (entry.metric === null || entry.threshold === null || entry.threshold === 0 ? acc : acc === null ? entry.metric / entry.threshold : Math.max(acc, entry.metric / entry.threshold)), null);
      return { value, passes: selectingOk && perFixture.length > 0, coverage, evaluatedFixtureCount: perFixture.filter((entry) => entry.passes !== null).length, failingFixtureIds: failing, worstMetricOverThreshold: worst === null ? null : sig9(worst), perFixture };
    });
    // Feasible candidate with the greatest coverage; ties -> the loosest (earliest) candidate.
    let index: number | null = null;
    for (let i = 0; i < table.length; i += 1) {
      const row = table[i];
      if (row === undefined || !row.passes) continue;
      const best = index === null ? undefined : table[index];
      if (best === undefined || row.coverage > best.coverage) index = i;
    }
    const selectedRow = index === null ? undefined : table[index];
    const unguarded = index !== null && table[index]?.value === loosest;
    return {
      role: cell.role,
      tier: cell.tier,
      relevance: cell.relevance,
      retention: cell.retention,
      selection: {
        selectedValue: selectedRow === undefined ? null : selectedRow.value,
        status: index === null ? "INSUFFICIENT_EVIDENCE" : unguarded ? "UNCHANGED_FROM_EXISTING_WITH_EVIDENCE" : "CALIBRATED",
        table: markSelected(
          table.map(({ coverage: _coverage, ...rest }) => rest),
          index,
        ),
        applicableFixtureIds: guarded.map((fixture) => fixture.id).sort(),
        nonApplicable,
        bindingFixtureIds: selectedRow === undefined ? [] : selectedRow.failingFixtureIds,
        headroom: selectedRow?.worstMetricOverThreshold ?? null,
        limitation: index === null ? "no candidate keeps every retention-selecting fixture of the role within tolerance while still reaching a retention target the loosest guard reaches" : null,
      },
    };
  });
}
