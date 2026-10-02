/**
 * Test category: the RSP-6G-D calibration protocol (declared grids, declared selection-rule parameters, the fixture registry, the amendments record) and the
 * pure helpers of the selection rule. None of these tests reads a measured number: they prove the SEARCH SPACE is finite, explicit, ordered and honest, and
 * that the selection helpers behave as documented, so a later selected value can only come from a declared candidate.
 */
import assert from "node:assert/strict";
import { test } from "node:test";

import {
  D_CALIBRATION_STATUSES,
  D_COST_LADDER_ASSET_IDS,
  D_COUNT_RATE_LIMIT_CANDIDATES,
  D_DAMAGING_RETENTION_CONTROLS,
  D_DEFAULT_INTENT_ID,
  D_E4B_LEVELS,
  D_EVIDENCE_VERSION,
  D_EXPERIMENT_GRID_VERSION,
  D_FIXTURES,
  D_GRID_VERSION,
  D_INTENT_CANDIDATES,
  D_MEASURED_PRECISION_LEVELS,
  D_MEASURED_RELEVANCES,
  D_MEASURED_ROLES,
  D_NORMAL_LEVEL_CANDIDATES,
  D_POSITION_STEP_DIAGONAL_FRACTION_CANDIDATES,
  D_PRECISION_LEVELS,
  D_PRECISION_TIER_FIXTURE_IDS,
  D_PROTOCOL_AMENDMENTS,
  D_PROTOCOL_VERSION,
  D_RADIAN_LIMIT_CANDIDATES,
  D_RASTER_CANDIDATES,
  D_RASTER_PROBE_RETENTIONS,
  D_RASTER_REFERENCE,
  D_RATIO_LIMIT_CANDIDATES,
  D_RELEVANCES,
  D_RETENTION_CANDIDATES,
  D_RETENTION_SELECTING_CLASSES,
  D_ROLES,
  D_SELECTION_RULE_PARAMETERS,
  D_SELECTION_RULE_VERSION,
  D_SENSITIVITY_MULTIPLIERS,
  D_TARGET_ERROR_CANDIDATES,
  D_TEXCOORD_STEP_CANDIDATES,
  D_THIN_COUNT_LIMIT_CANDIDATES,
  D_THIN_DISTANCE_PIXEL_CANDIDATES,
  D_THIN_MIN_LOST_PIXEL_CANDIDATES,
  D_THIN_SWEEP_NOISE_FIXTURE_IDS,
  D_THIN_SWEEP_SIGNAL_FIXTURE_IDS,
  D_TIERS,
  angularPixelRadians,
  fixturesForRole,
  parameterId,
  retentionSelectingFixtures,
  uvPixel,
} from "./d-protocol.ts";
import { ceilToGrid, firstOfPassingSuffixIndex, lastContiguousPassIndex, quantile, sig9 } from "./d-selection.ts";

const strictlyAscending = (values: readonly number[]): boolean => values.every((value, index) => index === 0 || value > (values[index - 1] as number));
const strictlyDescending = (values: readonly number[]): boolean => values.every((value, index) => index === 0 || value < (values[index - 1] as number));

void test("P1: the protocol, grid, evidence and selection-rule versions are explicit and distinct from any execution identity", () => {
  assert.equal(D_PROTOCOL_VERSION, "rsp6gd.calibrationProtocol.v1");
  assert.equal(D_GRID_VERSION, "rsp6gd.calibrationGrid.v2", "PA-6 added the thin absolute-count ladder: the selection grid moved to v2");
  assert.equal(D_EXPERIMENT_GRID_VERSION, "rsp6gd.calibrationGrid.v1", "the measured experiment grid (the stage-cache key) did not change, so cached measurements stay valid");
  assert.equal(D_EVIDENCE_VERSION, "rsp6gd.calibrationEvidence.v1");
  assert.equal(D_SELECTION_RULE_VERSION, "rsp6g.geometryCalibrationSelection.v1");
  assert.equal(new Set([D_PROTOCOL_VERSION, D_GRID_VERSION, D_EXPERIMENT_GRID_VERSION, D_EVIDENCE_VERSION, D_SELECTION_RULE_VERSION]).size, 5);
});

void test("P2: every search grid is finite, positive where it must be, ordered, unique, and has more than one value", () => {
  const finitePositive = (values: readonly number[]): boolean => values.every((value) => Number.isFinite(value) && value > 0);
  for (const [name, grid] of Object.entries({
    retention: D_RETENTION_CANDIDATES,
    rasterProbeRetentions: D_RASTER_PROBE_RETENTIONS,
    targetError: D_TARGET_ERROR_CANDIDATES,
    positionFraction: D_POSITION_STEP_DIAGONAL_FRACTION_CANDIDATES,
    normalLevels: D_NORMAL_LEVEL_CANDIDATES,
    texcoordStep: D_TEXCOORD_STEP_CANDIDATES,
    raster: D_RASTER_CANDIDATES,
    thinDistance: D_THIN_DISTANCE_PIXEL_CANDIDATES,
    thinMinLost: D_THIN_MIN_LOST_PIXEL_CANDIDATES,
    ratioLimits: D_RATIO_LIMIT_CANDIDATES,
    radianLimits: D_RADIAN_LIMIT_CANDIDATES,
    damagingControls: D_DAMAGING_RETENTION_CONTROLS,
  })) {
    assert.ok(grid.length >= 2, `${name}: a grid of one value tests nothing`);
    assert.ok(finitePositive(grid), `${name}: finite and positive`);
    assert.equal(new Set(grid).size, grid.length, `${name}: unique`);
  }
  assert.ok(strictlyDescending(D_RETENTION_CANDIDATES), "retention candidates run from most to least conservative");
  assert.ok(D_RETENTION_CANDIDATES.every((value) => value < 1), "1 is the identity (NO_REDUCTION), added separately");
  assert.ok(strictlyDescending(D_TARGET_ERROR_CANDIDATES));
  assert.ok(strictlyDescending(D_POSITION_STEP_DIAGONAL_FRACTION_CANDIDATES), "finest to coarsest = largest fraction last");
  assert.ok(strictlyAscending(D_NORMAL_LEVEL_CANDIDATES) && D_NORMAL_LEVEL_CANDIDATES.every((value) => Number.isInteger(value) && value >= 2));
  assert.ok(strictlyDescending(D_TEXCOORD_STEP_CANDIDATES));
  assert.ok(strictlyAscending(D_RASTER_CANDIDATES) && D_RASTER_CANDIDATES.every((value) => Number.isInteger(value)));
  assert.ok(D_RASTER_REFERENCE > (D_RASTER_CANDIDATES[D_RASTER_CANDIDATES.length - 1] as number), "the reference raster is finer than every candidate");
  assert.ok(strictlyAscending(D_RATIO_LIMIT_CANDIDATES) && D_RATIO_LIMIT_CANDIDATES[D_RATIO_LIMIT_CANDIDATES.length - 1] === 1, "a ratio ladder ends at the loosest possible ratio");
  assert.ok(strictlyAscending(D_RADIAN_LIMIT_CANDIDATES) && D_RADIAN_LIMIT_CANDIDATES[D_RADIAN_LIMIT_CANDIDATES.length - 1] === Math.PI, "a radian ladder ends at the loosest possible angle");
  assert.equal(D_COUNT_RATE_LIMIT_CANDIDATES[0], 0, "the count-rate ladder starts at zero (no benign occurrence)");
  assert.ok(strictlyAscending(D_COUNT_RATE_LIMIT_CANDIDATES));
  assert.ok(D_COUNT_RATE_LIMIT_CANDIDATES.every((value) => Number.isFinite(value) && value >= 0));
  assert.equal(D_THIN_COUNT_LIMIT_CANDIDATES[0], 0, "the thin absolute-count ladder starts at zero (no benign occurrence)");
  assert.ok(strictlyAscending(D_THIN_COUNT_LIMIT_CANDIDATES) && D_THIN_COUNT_LIMIT_CANDIDATES.every((value) => Number.isInteger(value) && value >= 0), "whole-number counts, ascending");
});

void test("P3: the position-step grid is a declared set of powers of two of the bounds diagonal (the rule is derived, never a free number)", () => {
  for (const fraction of D_POSITION_STEP_DIAGONAL_FRACTION_CANDIDATES) {
    assert.ok(Number.isInteger(Math.log2(fraction)), `${String(fraction)} is a power of two`);
    assert.ok(fraction > 0 && fraction < 1);
  }
  for (const step of D_TEXCOORD_STEP_CANDIDATES) assert.ok(Number.isInteger(Math.log2(step)), `${String(step)} is a power of two`);
});

void test("P4: the selection-rule parameters are declared, finite, and ordered along the meaning of each axis", () => {
  const p = D_SELECTION_RULE_PARAMETERS;
  assert.ok(p.tierToleranceAnchorsPixels.Conservative < p.tierToleranceAnchorsPixels.Balanced && p.tierToleranceAnchorsPixels.Balanced < p.tierToleranceAnchorsPixels.Aggressive, "tier anchors ascend (more reduction tolerates more deviation)");
  assert.ok(p.precisionToleranceAnchorsPixels.PRECISION_HIGH < p.precisionToleranceAnchorsPixels.PRECISION_MEDIUM && p.precisionToleranceAnchorsPixels.PRECISION_MEDIUM < p.precisionToleranceAnchorsPixels.PRECISION_COARSE, "precision anchors ascend");
  assert.ok(p.rasterConvergenceEpsilon.CLOSE_VIEW < p.rasterConvergenceEpsilon.MID_VIEW && p.rasterConvergenceEpsilon.MID_VIEW < p.rasterConvergenceEpsilon.DISTANT, "closer views demand a tighter convergence epsilon");
  for (const value of [p.rasterConvergenceQuantile, p.benignMaxFlippedAreaFraction, p.requiredFixtureCoverage, p.intentTieRelativeTolerance, p.distinguishabilityRelativeSeparation, p.thinSignalMinLostOverSource, p.distinguishableMinFixtureFraction]) {
    assert.ok(Number.isFinite(value) && value > 0 && value <= 1, `a declared fraction is in (0,1]: ${String(value)}`);
  }
  assert.ok(Number.isFinite(p.rasterConvergenceFloor) && p.rasterConvergenceFloor > 0);
  assert.ok(Number.isInteger(p.minimumFixturesForRoleVariation) && p.minimumFixturesForRoleVariation >= 2);
  assert.ok(p.damagingToleranceMultiple > 1);
  assert.deepEqual([...D_SENSITIVITY_MULTIPLIERS], [0.5, 1, 2]);
  assert.ok(D_SENSITIVITY_MULTIPLIERS.includes(1), "the nominal value is part of its own sweep");
});

void test("P5: vocabularies are complete and carry no profile, default or recommendation word", () => {
  assert.deepEqual([...D_TIERS], ["Conservative", "Balanced", "Aggressive"]);
  assert.deepEqual([...D_ROLES], ["STATIC_PROP", "ENVIRONMENT_MODULE", "UNSPECIFIED"]);
  assert.deepEqual([...D_MEASURED_ROLES], ["STATIC_PROP", "ENVIRONMENT_MODULE"]);
  assert.deepEqual([...D_RELEVANCES], ["CLOSE_VIEW", "MID_VIEW", "DISTANT", "UNSPECIFIED"]);
  assert.deepEqual([...D_MEASURED_RELEVANCES], ["CLOSE_VIEW", "MID_VIEW", "DISTANT"]);
  assert.deepEqual([...D_PRECISION_LEVELS], ["PRECISION_NONE", "PRECISION_HIGH", "PRECISION_MEDIUM", "PRECISION_COARSE"]);
  assert.deepEqual([...D_MEASURED_PRECISION_LEVELS], ["PRECISION_HIGH", "PRECISION_MEDIUM", "PRECISION_COARSE"]);
  assert.deepEqual([...D_E4B_LEVELS], ["PRECISION_NONE", "PRECISION_HIGH", "PRECISION_MEDIUM", "PRECISION_COARSE"], "the precision-none control is measured beside the three levels");
  assert.deepEqual([...D_CALIBRATION_STATUSES], ["CALIBRATED", "NONE_WITH_EVIDENCE", "UNCHANGED_FROM_EXISTING_WITH_EVIDENCE", "NOT_APPLICABLE", "REVIEW_REQUIRED", "INSUFFICIENT_EVIDENCE"]);
  assert.ok(!D_ROLES.some((role) => /HERO/i.test(role)), "HERO_PROP is not a D role");
});

void test("P6: the preservation-intent candidates all keep UV seams protected and the existing harness shape is the declared baseline", () => {
  assert.ok(D_INTENT_CANDIDATES.length >= 2);
  assert.equal(new Set(D_INTENT_CANDIDATES.map((candidate) => candidate.intentId)).size, D_INTENT_CANDIDATES.length);
  const baseline = D_INTENT_CANDIDATES.find((candidate) => candidate.intentId === D_DEFAULT_INTENT_ID);
  assert.ok(baseline !== undefined);
  assert.equal(baseline.mode, "BASELINE");
  assert.deepEqual(baseline.attributeWeights, []);
  assert.equal(baseline.fallback, "NONE");
  for (const candidate of D_INTENT_CANDIDATES) {
    for (const weight of candidate.attributeWeights) assert.ok(Number.isFinite(weight.weight) && weight.weight > 0, `${candidate.intentId}: attribute weights are finite and positive`);
  }
});

void test("P7: the fixture registry has unique ids, only measured roles, no hero role, and every retention-selecting class", () => {
  assert.equal(new Set(D_FIXTURES.map((fixture) => fixture.id)).size, D_FIXTURES.length);
  for (const fixture of D_FIXTURES) {
    assert.ok((D_MEASURED_ROLES as readonly string[]).includes(fixture.role), `${fixture.id}: role ${fixture.role}`);
    assert.ok(fixture.reason.length > 10, `${fixture.id}: states why it is in the set`);
    assert.ok(/^(?:L0|L1|DERIVED)-/.test(fixture.id), `${fixture.id}: an L0 / L1 corpus id or a derived harness fixture (no L2, no private asset)`);
  }
  for (const role of D_MEASURED_ROLES) {
    assert.ok(retentionSelectingFixtures(role).length >= 3, `${role}: at least 3 retention-selecting fixtures`);
    assert.ok(fixturesForRole(role).length >= retentionSelectingFixtures(role).length);
    for (const fixture of retentionSelectingFixtures(role)) assert.ok(D_RETENTION_SELECTING_CLASSES[role].includes(fixture.fixtureClass));
  }
  const ids = new Set(D_FIXTURES.map((fixture) => fixture.id));
  for (const id of [...D_THIN_SWEEP_NOISE_FIXTURE_IDS, ...D_THIN_SWEEP_SIGNAL_FIXTURE_IDS, ...D_PRECISION_TIER_FIXTURE_IDS]) assert.ok(ids.has(id), `${id} is a declared fixture`);
  assert.equal(D_THIN_SWEEP_NOISE_FIXTURE_IDS.filter((id) => D_THIN_SWEEP_SIGNAL_FIXTURE_IDS.includes(id)).length, 0, "noise and signal fixtures are disjoint");
  for (const id of D_COST_LADDER_ASSET_IDS) assert.ok(/^L1-sphere-welded-/.test(id), "the cost ladder is the welded-sphere size ladder");
  assert.ok(strictlyAscending(D_COST_LADDER_ASSET_IDS.map((id) => parseSize(id))), "the cost ladder ascends in size");
});

function parseSize(id: string): number {
  const match = /-(\d+)(k)?$/.exec(id);
  return Number(match?.[1] ?? "0") * (match?.[2] === "k" ? 1000 : 1);
}

void test("P8: every protocol amendment is recorded with an id, a description and a reason (a protocol change after data is never silent)", () => {
  assert.ok(D_PROTOCOL_AMENDMENTS.length >= 1);
  assert.equal(new Set(D_PROTOCOL_AMENDMENTS.map((amendment) => amendment.amendmentId)).size, D_PROTOCOL_AMENDMENTS.length);
  for (const amendment of D_PROTOCOL_AMENDMENTS) {
    assert.match(amendment.amendmentId, /^PA-\d+$/);
    assert.ok(amendment.description.length > 20 && amendment.reason.length > 20, amendment.amendmentId);
  }
});

void test("P9: parameter ids are stable dotted identifiers under one namespace", () => {
  assert.equal(parameterId("retention", "STATIC_PROP", "Balanced", "CLOSE_VIEW"), "rsp6g.geometry.retention.STATIC_PROP.Balanced.CLOSE_VIEW");
  assert.equal(parameterId("rasterEdge", "DISTANT"), "rsp6g.geometry.rasterEdge.DISTANT");
  assert.equal(parameterId("gatePolicy"), "rsp6g.geometry.gatePolicy");
});

void test("P10: the pixel conventions convert a rig raster into angular and UV pixel units deterministically", () => {
  assert.equal(angularPixelRadians(64), 2 / 64);
  assert.equal(uvPixel(64), 1 / 64);
  assert.ok(angularPixelRadians(128) < angularPixelRadians(64), "a finer raster has a smaller angular pixel");
  assert.ok(uvPixel(128) < uvPixel(64));
});

void test("P11: quantile is the deterministic nearest-rank quantile, NaN on empty, order-independent", () => {
  assert.ok(Number.isNaN(quantile([], 0.5)));
  assert.equal(quantile([5], 0.9), 5);
  assert.equal(quantile([1, 2, 3, 4, 5, 6, 7, 8, 9, 10], 0.9), 9);
  assert.equal(quantile([10, 1, 9, 2, 8, 3, 7, 4, 6, 5], 0.9), 9, "input order does not matter");
  assert.equal(quantile([1, 2, 3, 4], 1), 4);
  assert.equal(quantile([1, 2, 3, 4], 0), 1);
});

void test("P12: ceilToGrid returns the first grid value at or above the input (null above the grid), and sig9 rounds deterministically", () => {
  assert.equal(ceilToGrid(0.012, D_RATIO_LIMIT_CANDIDATES), 0.015);
  assert.equal(ceilToGrid(0.01, D_RATIO_LIMIT_CANDIDATES), 0.01, "an exact grid value maps to itself");
  assert.equal(ceilToGrid(0, D_COUNT_RATE_LIMIT_CANDIDATES), 0, "zero stays zero");
  assert.equal(ceilToGrid(5, D_RATIO_LIMIT_CANDIDATES), null);
  assert.equal(sig9(1 / 3), 0.333333333);
  assert.equal(sig9(Number.POSITIVE_INFINITY), Number.POSITIVE_INFINITY);
  assert.equal(sig9(0.1 + 0.2), 0.3);
});

void test("P13: the contiguous-prefix and passing-suffix indices implement the documented selection direction", () => {
  assert.equal(lastContiguousPassIndex([true, true, false, true]), 1, "a pass after a failure is never reached (retention is the last CONTIGUOUS pass)");
  assert.equal(lastContiguousPassIndex([false, true, true]), null);
  assert.equal(lastContiguousPassIndex([true, true, true]), 2);
  assert.equal(lastContiguousPassIndex([]), null);
  assert.equal(firstOfPassingSuffixIndex([false, true, true]), 1);
  assert.equal(firstOfPassingSuffixIndex([true, false, true]), 2, "a limit must be passed by EVERY looser candidate");
  assert.equal(firstOfPassingSuffixIndex([true, true, false]), null);
  assert.equal(firstOfPassingSuffixIndex([true, true, true]), 0);
});
