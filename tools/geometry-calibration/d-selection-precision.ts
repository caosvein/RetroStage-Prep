/**
 * RSP-6G-D (D6): pure selection of the calibrated Geometry Precision values (position step, NORMAL levels, TEXCOORD step) from the E4 precision rows.
 *
 * One cell per (family, role, relevance, precision level). A candidate passes when EVERY applicable fixture of the cell keeps its measured displacement
 * (position: vertex displacement over the bounds diagonal; NORMAL: max angular deviation; TEXCOORD: max UV displacement) within the precision anchor
 * expressed in raster pixels of the cell's relevance raster, and introduces no degenerate geometry / UV triangle. The selected value is the COARSEST
 * candidate from which every finer candidate also passes (a stable suffix, so one lucky coarse value cannot select itself). No passing candidate means
 * the family stays NONE for that cell (`NONE_WITH_EVIDENCE`): the grid was tested and no value satisfied the anchor.
 *
 * Pure: no clock, file, environment or state. Output is a function of the rows and the declared parameters.
 */
import type { DCandidateRow } from "./d-measure-core.ts";
import {
  D_MEASURED_PRECISION_LEVELS,
  D_MEASURED_RELEVANCES,
  D_MEASURED_ROLES,
  angularPixelRadians,
  uvPixel,
  type DMeasuredPrecisionLevel,
  type DMeasuredRelevance,
  type DMeasuredRole,
  type DSelectionRuleParameters,
} from "./d-protocol.ts";
import {
  firstOfPassingSuffixIndex,
  pixelOf,
  sig9,
  usableForGate,
  type DCellSelection,
  type DFixtureFacts,
  type DFixtureVerdict,
  type DNonApplicable,
  type DTableRow,
  type PixelTable,
} from "./d-selection.ts";

export type DPrecisionFamily = "POSITION" | "NORMAL" | "TEXCOORD";
export const D_PRECISION_FAMILIES: readonly DPrecisionFamily[] = ["POSITION", "NORMAL", "TEXCOORD"];

const SPEC_PREFIX: Readonly<Record<DPrecisionFamily, string>> = { POSITION: "e4/position/", NORMAL: "e4/normal/", TEXCOORD: "e4/texcoord/" };

export interface DPrecisionCell {
  readonly family: DPrecisionFamily;
  readonly role: DMeasuredRole;
  readonly relevance: DMeasuredRelevance;
  readonly level: DMeasuredPrecisionLevel;
  readonly raster: number;
  readonly anchorPixels: number;
  /** Position: step as a fraction of the bounds diagonal. NORMAL: levels. TEXCOORD: absolute UV step. `null` = NONE. */
  readonly selection: DCellSelection<number>;
}

export interface DPrecisionSelection {
  readonly cells: readonly DPrecisionCell[];
  readonly findings: readonly string[];
}

/** Candidate value encoded in the E4 spec id (`e4/<family>/<value>`). */
export function precisionCandidateValue(row: DCandidateRow, family: DPrecisionFamily): number | null {
  const prefix = SPEC_PREFIX[family];
  if (!row.spec.specId.startsWith(prefix)) return null;
  const value = Number(row.spec.specId.slice(prefix.length));
  return Number.isFinite(value) ? value : null;
}

function noIntroducedDegeneracy(row: DCandidateRow): string | null {
  const measures = row.gate?.measures;
  if (measures === undefined || measures === null) return null;
  if ((measures.introducedZeroAreaTriangles ?? 0) > 0) return `introduced ${String(measures.introducedZeroAreaTriangles)} zero-area triangle(s)`;
  if ((measures.introducedCollapsedEdges ?? 0) > 0) return `introduced ${String(measures.introducedCollapsedEdges)} collapsed edge(s)`;
  return null;
}

function verdictFor(input: {
  readonly fixture: DFixtureFacts;
  readonly row: DCandidateRow | undefined;
  readonly family: DPrecisionFamily;
  readonly anchorPixels: number;
  readonly raster: number;
  readonly pixelTable: PixelTable;
}): DFixtureVerdict {
  const { fixture, row, family } = input;
  if (row === undefined) return { fixtureId: fixture.id, metric: null, threshold: null, passes: null, note: "no measurement row" };
  let threshold: number;
  let metric: number | null;
  if (family === "POSITION") {
    const pixel = pixelOf(input.pixelTable, fixture.id, input.raster);
    if (pixel === null) return { fixtureId: fixture.id, metric: null, threshold: null, passes: null, note: `no pixel size for raster ${String(input.raster)}` };
    threshold = sig9(input.anchorPixels * pixel);
    metric = row.precision?.maxPositionDisplacementOverDiagonal ?? null;
  } else if (family === "NORMAL") {
    threshold = sig9(input.anchorPixels * angularPixelRadians(input.raster));
    metric = row.attribute?.normalMaxAngularDeviationRadians ?? null;
  } else {
    threshold = sig9(input.anchorPixels * uvPixel(input.raster));
    metric = row.attribute?.texcoordMaxUvDisplacement ?? null;
  }
  if (row.candidateKind !== "GENERATED" && family === "POSITION") return { fixtureId: fixture.id, metric, threshold, passes: false, note: `precision candidate ${row.candidateKind}${row.reason === null ? "" : `: ${row.reason}`}` };
  if (row.attribute !== null && row.attribute.kind !== "GENERATED" && family !== "POSITION") return { fixtureId: fixture.id, metric, threshold, passes: false, note: `attribute candidate ${row.attribute.kind}` };
  if (metric === null) return { fixtureId: fixture.id, metric, threshold, passes: null, note: "no displacement measure" };
  const degeneracy = noIntroducedDegeneracy(row);
  if (degeneracy !== null) return { fixtureId: fixture.id, metric, threshold, passes: false, note: degeneracy };
  if (family === "TEXCOORD" && (row.attribute?.texcoordIntroducedDegenerateTriangleCount ?? 0) > 0) return { fixtureId: fixture.id, metric, threshold, passes: false, note: `introduced ${String(row.attribute?.texcoordIntroducedDegenerateTriangleCount)} UV-degenerate triangle(s)` };
  return { fixtureId: fixture.id, metric, threshold, passes: metric <= threshold, note: null };
}

export function selectPrecisionCells(input: {
  readonly rows: readonly DCandidateRow[];
  readonly fixtures: readonly DFixtureFacts[];
  readonly rasterByRelevance: Readonly<Record<DMeasuredRelevance, number>>;
  readonly pixelTable: PixelTable;
  readonly params: DSelectionRuleParameters;
  /** Candidate values per family, COARSEST first (the declared grids). */
  readonly candidates: Readonly<Record<DPrecisionFamily, readonly number[]>>;
}): DPrecisionSelection {
  const cells: DPrecisionCell[] = [];
  const findings: string[] = [];
  for (const family of D_PRECISION_FAMILIES) {
    const byValue = new Map<number, Map<string, DCandidateRow>>();
    for (const row of input.rows) {
      const value = precisionCandidateValue(row, family);
      if (value === null) continue;
      const forValue = byValue.get(value) ?? new Map<string, DCandidateRow>();
      forValue.set(row.fixtureId, row);
      byValue.set(value, forValue);
    }
    for (const role of D_MEASURED_ROLES) {
      const roleFixtures = input.fixtures.filter((fixture) => fixture.role === role);
      const applicable = roleFixtures.filter((fixture) => usableForGate(fixture) && (family === "POSITION" || (family === "NORMAL" ? fixture.hasNormal : fixture.hasUv)));
      const nonApplicable: DNonApplicable[] = roleFixtures
        .filter((fixture) => !applicable.includes(fixture))
        .map((fixture) => ({ fixtureId: fixture.id, reason: !usableForGate(fixture) ? "not usable for a full-coverage gate measurement" : `${family} attribute absent` }));
      for (const relevance of D_MEASURED_RELEVANCES) {
        const raster = input.rasterByRelevance[relevance];
        for (const level of D_MEASURED_PRECISION_LEVELS) {
          const anchor = input.params.precisionToleranceAnchorsPixels[level];
          const table = input.candidates[family].map((value): Omit<DTableRow<number>, "selected"> => {
            const perFixture = applicable.map((fixture) => verdictFor({ fixture, row: byValue.get(value)?.get(fixture.id), family, anchorPixels: anchor, raster, pixelTable: input.pixelTable }));
            const failing = perFixture.filter((entry) => entry.passes !== true).map((entry) => entry.fixtureId);
            const worst = perFixture.reduce<number | null>((acc, entry) => (entry.metric === null || entry.threshold === null || entry.threshold === 0 ? acc : acc === null ? entry.metric / entry.threshold : Math.max(acc, entry.metric / entry.threshold)), null);
            return { value, passes: perFixture.length > 0 && failing.length === 0, evaluatedFixtureCount: perFixture.filter((entry) => entry.passes !== null).length, failingFixtureIds: failing, worstMetricOverThreshold: worst === null ? null : sig9(worst), perFixture };
          });
          const index = firstOfPassingSuffixIndex(table.map((row) => row.passes));
          const selectedRow = index === null ? undefined : table[index];
          const previous = index === null || index === 0 ? undefined : table[index - 1];
          const status = index === null ? "NONE_WITH_EVIDENCE" : "CALIBRATED";
          cells.push({
            family,
            role,
            relevance,
            level,
            raster,
            anchorPixels: anchor,
            selection: {
              selectedValue: selectedRow === undefined ? null : selectedRow.value,
              status,
              table: table.map((row, rowIndex) => ({ ...row, selected: rowIndex === index })),
              applicableFixtureIds: applicable.map((fixture) => fixture.id).sort(),
              nonApplicable,
              bindingFixtureIds: previous === undefined ? [] : previous.failingFixtureIds,
              headroom: selectedRow?.worstMetricOverThreshold ?? null,
              limitation: applicable.length < input.params.minimumFixturesForRoleVariation ? `only ${String(applicable.length)} applicable fixture(s) for role ${role}` : index === null ? `no tested ${family} candidate satisfies the ${String(anchor)} px anchor for every applicable fixture: the family stays NONE` : null,
            },
          });
          if (index === null) findings.push(`PRECISION_NONE_FOR_CELL: ${family}/${role}/${relevance}/${level}: no grid value satisfies the anchor`);
        }
      }
    }
  }
  return { cells, findings };
}
