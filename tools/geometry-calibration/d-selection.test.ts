/**
 * Test category: RSP-6G-D pure selection rules on SYNTHETIC measurement rows (no pipeline, no corpus, no product package). The rows carry only the
 * fields the rules read; none of the numbers is a calibrated value. These tests prove the DOCUMENTED SELECTION BEHAVIOUR, including the two
 * protocol amendments the first real calibration run forced:
 *
 *   PA-6  the thin-component gate limit is selected from an ABSOLUTE count ladder (it does not scale with the prepared triangle count);
 *   PA-7  a retention target the loosest targetError guard cannot reach is not held against a tighter guard, and a cell's coverage and
 *         applicability count only fixtures of the cell's own role.
 */
import assert from "node:assert/strict";
import { test } from "node:test";

import type { DCandidateRow } from "./d-measure-core.ts";
import { D_COUNT_RATE_LIMIT_CANDIDATES, D_SELECTION_RULE_PARAMETERS, D_THIN_COUNT_LIMIT_CANDIDATES, type DMeasuredRole, type DTier } from "./d-protocol.ts";
import { absoluteCountLimit, D_GATE_LIMIT_LADDERS, D_GATE_LIMIT_UNITS, resolvedGateLimit, selectGateLimits } from "./d-selection-gates.ts";
import { selectTargetErrorCells, type DFixtureFacts, type PixelTable } from "./d-selection.ts";

const PARAMS = D_SELECTION_RULE_PARAMETERS;
const RASTER = 256;
const PIXEL = 0.004;

function fixture(id: string, role: DMeasuredRole, fixtureClass: DFixtureFacts["fixtureClass"], preparedTriangleCount = 1000): DFixtureFacts {
  return { id, fixtureClass, role, sourceSha256: `sha-${id}`, preparedTriangleCount, boundsDiagonal: 1, hasUv: true, hasNormal: true, preparedEqualsSource: true, eligibilityMode: "FULL", exactBasisResolved: true };
}

const pixelTable = (ids: readonly string[]): PixelTable => Object.fromEntries(ids.map((id) => [id, { [String(RASTER)]: PIXEL }]));

interface TeRowSpec {
  readonly fixtureId: string;
  readonly retention: number;
  readonly targetError: number;
  readonly reached: boolean;
  /** Oracle deviation in units of the raster pixel. */
  readonly deviationPixels: number;
}

function teRow(spec: TeRowSpec): DCandidateRow {
  return {
    fixtureId: spec.fixtureId,
    spec: { retention: spec.retention, targetError: spec.targetError },
    resolvedKind: "GENERATED",
    candidateKind: "GENERATED",
    targetReached: spec.reached,
    oracle: { symmetricMax: spec.deviationPixels * PIXEL },
    flippedAreaFraction: 0,
  } as unknown as DCandidateRow;
}

const RETENTION = 0.3;
const CANDIDATES = [1, 0.1, 0.01] as const;
const cellOf = (role: DMeasuredRole, tier: DTier = "Aggressive") => ({ role, tier, relevance: "CLOSE_VIEW" as const, raster: RASTER, retention: RETENTION });

void test("S1 (PA-7a): a retention target the loosest guard cannot reach is not held against a tighter guard", () => {
  const fixtures = [fixture("A", "STATIC_PROP", "CORE_PROP")];
  // A never reaches the retention target, even with the loosest guard; its deviation is within the Aggressive tolerance everywhere.
  const rows = CANDIDATES.map((targetError) => teRow({ fixtureId: "A", retention: RETENTION, targetError, reached: false, deviationPixels: 1 }));
  const [cell] = selectTargetErrorCells({ rows, fixtures, cells: [cellOf("STATIC_PROP")], targetErrorCandidates: CANDIDATES, pixelTable: pixelTable(["A"]), params: PARAMS });
  assert.ok(cell !== undefined);
  assert.equal(cell.selection.selectedValue, 1, "no guard improves anything: the loosest candidate stands");
  assert.equal(cell.selection.status, "UNCHANGED_FROM_EXISTING_WITH_EVIDENCE");
  assert.ok(cell.selection.table.every((row) => row.passes), "an unreachable target does not make any candidate infeasible");
});

void test("S2 (PA-7a): a guard that DEFEATS a target the loosest guard reaches is infeasible, and the tighter feasible guard is CALIBRATED", () => {
  const fixtures = [fixture("B", "STATIC_PROP", "CORE_PROP")];
  const rows = [
    teRow({ fixtureId: "B", retention: RETENTION, targetError: 1, reached: true, deviationPixels: 5 }), // reaches the target but exceeds the Aggressive anchor (4 px)
    teRow({ fixtureId: "B", retention: RETENTION, targetError: 0.1, reached: true, deviationPixels: 3 }), // reaches it within tolerance
    teRow({ fixtureId: "B", retention: RETENTION, targetError: 0.01, reached: false, deviationPixels: 1 }), // within tolerance, but the guard defeated the retention target
  ];
  const [cell] = selectTargetErrorCells({ rows, fixtures, cells: [cellOf("STATIC_PROP")], targetErrorCandidates: CANDIDATES, pixelTable: pixelTable(["B"]), params: PARAMS });
  assert.ok(cell !== undefined);
  assert.equal(cell.selection.selectedValue, 0.1);
  assert.equal(cell.selection.status, "CALIBRATED");
  assert.deepEqual(
    cell.selection.table.map((row) => row.passes),
    [false, true, false],
    "loosest: out of tolerance; middle: feasible; tightest: defeats a target the loosest guard reaches",
  );
  assert.deepEqual(cell.selection.table[0]?.failingFixtureIds, ["B"]);
});

void test("S3 (PA-7b): coverage and applicability count only fixtures of the cell's own role", () => {
  const fixtures = [fixture("P", "STATIC_PROP", "CORE_PROP"), fixture("E", "ENVIRONMENT_MODULE", "ENVIRONMENT")];
  // E (another role) is measured at the same retention and is wildly out of tolerance at every guard; P is within tolerance at every guard.
  const rows = [
    ...CANDIDATES.map((targetError) => teRow({ fixtureId: "P", retention: RETENTION, targetError, reached: true, deviationPixels: 1 })),
    ...CANDIDATES.map((targetError) => teRow({ fixtureId: "E", retention: RETENTION, targetError, reached: true, deviationPixels: 50 })),
  ];
  const [cell] = selectTargetErrorCells({ rows, fixtures, cells: [cellOf("STATIC_PROP")], targetErrorCandidates: CANDIDATES, pixelTable: pixelTable(["P", "E"]), params: PARAMS });
  assert.ok(cell !== undefined);
  assert.deepEqual(cell.selection.applicableFixtureIds, ["P"], "the other role's fixture is not evidence for this cell");
  assert.deepEqual(
    cell.selection.nonApplicable.map((entry) => entry.fixtureId),
    ["E"],
  );
  assert.match(cell.selection.nonApplicable[0]?.reason ?? "", /carries no evidence for role STATIC_PROP/);
  assert.equal(cell.selection.selectedValue, 1);
  assert.equal(cell.selection.status, "UNCHANGED_FROM_EXISTING_WITH_EVIDENCE");
  assert.ok(cell.selection.table.every((row) => row.evaluatedFixtureCount === 1 && row.failingFixtureIds.length === 0));
});

void test("S4: when no candidate keeps a reachable target within tolerance the cell is INSUFFICIENT_EVIDENCE, never a silent pick", () => {
  const fixtures = [fixture("C", "STATIC_PROP", "CORE_PROP")];
  const rows = CANDIDATES.map((targetError) => teRow({ fixtureId: "C", retention: RETENTION, targetError, reached: true, deviationPixels: 9 }));
  const [cell] = selectTargetErrorCells({ rows, fixtures, cells: [cellOf("STATIC_PROP")], targetErrorCandidates: CANDIDATES, pixelTable: pixelTable(["C"]), params: PARAMS });
  assert.ok(cell !== undefined);
  assert.equal(cell.selection.selectedValue, null);
  assert.equal(cell.selection.status, "INSUFFICIENT_EVIDENCE");
  assert.ok(cell.selection.limitation !== null);
});

// ---------------------------------------------------------------------------
// Gate limits (PA-6)
// ---------------------------------------------------------------------------

interface GateMeasures {
  readonly thin: number;
  readonly uvSeam: number;
  readonly xor: number;
}

function benignGateRow(fixtureId: string, measures: GateMeasures, tier: DTier = "Balanced"): DCandidateRow {
  return {
    fixtureId,
    spec: { specId: `e3/benign/${tier}/MID_VIEW`, role: "STATIC_PROP", relevance: "MID_VIEW", retention: 0.5 },
    resolvedKind: "GENERATED",
    candidateKind: "GENERATED",
    gate: {
      measures: {
        worstSilhouetteXorOverUnion: measures.xor,
        worstLostOverSource: 0,
        flaggedThinRegionComponentSum: measures.thin,
        missingUvSeamEdges: measures.uvSeam,
        missingMaterialBoundaryEdges: 0,
        introducedZeroAreaTriangles: 0,
        introducedCollapsedEdges: 0,
        collapsedRetainedProtectedEdges: 0,
      },
    },
  } as unknown as DCandidateRow;
}

void test("S5 (PA-6): the thin-component limit is an absolute count; a rate kind still scales with the prepared triangle count", () => {
  assert.equal(D_GATE_LIMIT_UNITS.THIN_REGION_COMPONENTS, "COUNT_ABSOLUTE");
  assert.equal(D_GATE_LIMIT_UNITS.MISSING_UV_SEAM_EDGES, "COUNT_RATE_PER_PREPARED_TRIANGLE");
  assert.equal(D_GATE_LIMIT_LADDERS.COUNT_ABSOLUTE, D_THIN_COUNT_LIMIT_CANDIDATES);
  assert.equal(D_GATE_LIMIT_LADDERS.COUNT_RATE_PER_PREPARED_TRIANGLE, D_COUNT_RATE_LIMIT_CANDIDATES);
  assert.equal(resolvedGateLimit("COUNT_ABSOLUTE", 8, 1_000_000), 8);
  assert.equal(resolvedGateLimit("RATIO", 0.05, 1_000_000), 0.05);
  assert.equal(resolvedGateLimit("COUNT_RATE_PER_PREPARED_TRIANGLE", 0.002, 1000), absoluteCountLimit(0.002, 1000));
  assert.equal(absoluteCountLimit(0.002, 1000), 2);

  const fixtures = [fixture("small", "STATIC_PROP", "CORE_PROP", 100), fixture("large", "STATIC_PROP", "CORE_PROP", 1_000_000)];
  const rows = [benignGateRow("small", { thin: 3, uvSeam: 0, xor: 0.01 }), benignGateRow("large", { thin: 40, uvSeam: 5, xor: 0.02 })];
  const { cells } = selectGateLimits({ rows, fixtures, params: PARAMS });
  const pick = (kind: string) => cells.find((cell) => cell.role === "STATIC_PROP" && cell.tier === "Balanced" && cell.relevance === "MID_VIEW" && cell.kind === kind);

  const thin = pick("THIN_REGION_COMPONENTS");
  assert.ok(thin !== undefined);
  assert.equal(thin.unit, "COUNT_ABSOLUTE");
  assert.equal(thin.selection.selectedValue, 64, "the smallest absolute-count ladder value at or above the largest benign count (40)");
  assert.equal(thin.selection.status, "CALIBRATED");
  assert.equal(thin.bindingFixtureId, "large");
  assert.equal(thin.benignMax, 40);

  const uv = pick("MISSING_UV_SEAM_EDGES");
  assert.ok(uv !== undefined);
  assert.equal(uv.unit, "COUNT_RATE_PER_PREPARED_TRIANGLE");
  assert.equal(uv.selection.selectedValue, 0.0005, "a rate: ceil(0.0005 * 1 000 000) = 500 covers 5 benign edges, ceil(0.0005 * 100) = 1 covers 0");
  assert.equal(uv.selection.status, "CALIBRATED");

  const xor = pick("SILHOUETTE_XOR_OVER_UNION");
  assert.ok(xor !== undefined);
  assert.equal(xor.unit, "RATIO");
  assert.equal(xor.selection.selectedValue, 0.02, "a ratio: the smallest ladder value at or above the largest benign ratio (0.02)");
});

void test("S6 (PA-6): a thin count beyond the absolute ladder is INSUFFICIENT_EVIDENCE with a named finding, not a silently clipped limit", () => {
  const fixtures = [fixture("big", "STATIC_PROP", "CORE_PROP")];
  const top = D_THIN_COUNT_LIMIT_CANDIDATES[D_THIN_COUNT_LIMIT_CANDIDATES.length - 1] as number;
  const rows = [benignGateRow("big", { thin: top + 1, uvSeam: 0, xor: 0 })];
  const result = selectGateLimits({ rows, fixtures, params: PARAMS });
  const cell = result.cells.find((entry) => entry.role === "STATIC_PROP" && entry.tier === "Balanced" && entry.relevance === "MID_VIEW" && entry.kind === "THIN_REGION_COMPONENTS");
  assert.ok(cell !== undefined);
  assert.equal(cell.selection.selectedValue, null);
  assert.equal(cell.selection.status, "INSUFFICIENT_EVIDENCE");
  assert.ok(result.findings.some((finding) => finding.startsWith("GATE_LIMIT_LADDER_EXCEEDED") && finding.includes("THIN_REGION_COMPONENTS")));
});

void test("S7: a cell with no benign measurement is NOT_APPLICABLE (never a made-up limit)", () => {
  const fixtures = [fixture("only", "STATIC_PROP", "CORE_PROP")];
  const rows = [benignGateRow("only", { thin: 0, uvSeam: 0, xor: 0 }, "Balanced")];
  const { cells } = selectGateLimits({ rows, fixtures, params: PARAMS });
  const other = cells.find((cell) => cell.role === "STATIC_PROP" && cell.tier === "Aggressive" && cell.relevance === "CLOSE_VIEW" && cell.kind === "THIN_REGION_COMPONENTS");
  assert.ok(other !== undefined);
  assert.equal(other.selection.selectedValue, null);
  assert.equal(other.selection.status, "NOT_APPLICABLE");
});
