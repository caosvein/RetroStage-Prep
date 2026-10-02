/**
 * RSP-6G-D (D1): the DECLARED calibration protocol.
 *
 * This module is written BEFORE any D measurement or selection runs and contains no product number. It declares, once and for all:
 *
 *   - the versions of the protocol, the candidate grids, the evidence shape and the selection rule;
 *   - every `CALIBRATION_CANDIDATE` grid (the values that will be TESTED; a grid value is not a product value and is never emitted unless a pure
 *     selection function picks it from measured evidence);
 *   - the SELECTION-RULE PARAMETERS (tolerance anchors, convergence tolerances, quantiles): the only inputs of the selection functions that are not
 *     measured. They are declared here, recorded in the evidence, and swept (x0.5 / x2) in a sensitivity table, so the dependence of every selected
 *     value on them is visible rather than hidden;
 *   - the fixture registry: which corpus (or derived) assets calibrate which parameter families, and which are review-class (recorded, not used to
 *     select), decided from the corpus' own category tags and from structural facts, never from a measured outcome.
 *
 * A protocol change made after data has been seen must be recorded as a `PROTOCOL_AMENDMENT` (see `d-selection.ts`), never silently.
 */

export const D_PROTOCOL_VERSION = "rsp6gd.calibrationProtocol.v1" as const;
/**
 * The grid set as a whole (every ladder a SELECTION chooses from). v2 adds the absolute thin-component count ladder (PA-6).
 */
export const D_GRID_VERSION = "rsp6gd.calibrationGrid.v2" as const;
/**
 * The grids the EXPERIMENT stages (E1..E4b) measure over. Stage rows depend on nothing else, so a stage cache entry keys on this version and not on
 * `D_GRID_VERSION`: a ladder only a pure selection reads (the gate-limit ladders) can be amended without invalidating measured rows. It changes only
 * when a measured grid (rasters, retentions, targetError, position / normal / texcoord candidates, thin policy candidates) changes.
 */
export const D_EXPERIMENT_GRID_VERSION = "rsp6gd.calibrationGrid.v1" as const;
export const D_EVIDENCE_VERSION = "rsp6gd.calibrationEvidence.v1" as const;
export const D_SELECTION_RULE_VERSION = "rsp6g.geometryCalibrationSelection.v1" as const;
export const D_CATALOG_STATUS = "CALIBRATED_ON_RSP6_GEOMETRY_GOLDEN_SUBSET_V1" as const;

// ---------------------------------------------------------------------------
// Vocabulary
// ---------------------------------------------------------------------------

export const D_TIERS = ["Conservative", "Balanced", "Aggressive"] as const;
export type DTier = (typeof D_TIERS)[number];

export const D_RELEVANCES = ["CLOSE_VIEW", "MID_VIEW", "DISTANT", "UNSPECIFIED"] as const;
export type DRelevance = (typeof D_RELEVANCES)[number];
/** The relevances a measurement is taken at; UNSPECIFIED is DERIVED (the componentwise most conservative), never measured. */
export const D_MEASURED_RELEVANCES = ["CLOSE_VIEW", "MID_VIEW", "DISTANT"] as const;
export type DMeasuredRelevance = (typeof D_MEASURED_RELEVANCES)[number];

export const D_ROLES = ["STATIC_PROP", "ENVIRONMENT_MODULE", "UNSPECIFIED"] as const;
export type DRole = (typeof D_ROLES)[number];
export const D_MEASURED_ROLES = ["STATIC_PROP", "ENVIRONMENT_MODULE"] as const;
export type DMeasuredRole = (typeof D_MEASURED_ROLES)[number];

export const D_PRECISION_LEVELS = ["PRECISION_NONE", "PRECISION_HIGH", "PRECISION_MEDIUM", "PRECISION_COARSE"] as const;
export type DPrecisionLevel = (typeof D_PRECISION_LEVELS)[number];
export const D_MEASURED_PRECISION_LEVELS = ["PRECISION_HIGH", "PRECISION_MEDIUM", "PRECISION_COARSE"] as const;
export type DMeasuredPrecisionLevel = (typeof D_MEASURED_PRECISION_LEVELS)[number];

/** The precision axis of the interplay and distinguishability tables: no precision applied, or one of the measured levels. */
export const D_PRECISION_NONE = "PRECISION_NONE" as const;
export type DE4bLevel = typeof D_PRECISION_NONE | DMeasuredPrecisionLevel;
export const D_E4B_LEVELS: readonly DE4bLevel[] = [D_PRECISION_NONE, ...D_MEASURED_PRECISION_LEVELS];

/** Calibration status of one emitted number (RSP-6G-D section "provenance"). */
export const D_CALIBRATION_STATUSES = ["CALIBRATED", "NONE_WITH_EVIDENCE", "UNCHANGED_FROM_EXISTING_WITH_EVIDENCE", "NOT_APPLICABLE", "REVIEW_REQUIRED", "INSUFFICIENT_EVIDENCE"] as const;
export type DCalibrationStatus = (typeof D_CALIBRATION_STATUSES)[number];

// ---------------------------------------------------------------------------
// CALIBRATION_CANDIDATE grids (tested values; NOT product values)
// ---------------------------------------------------------------------------

/** Square raster edge candidates for the rig. */
export const D_RASTER_CANDIDATES: readonly number[] = [32, 48, 64, 96, 128, 192, 256];
/** Reference raster used ONLY as the convergence reference of the raster experiment (never a candidate). Chosen for measurement cost (raster work grows with its square) before any E1 data existed. */
export const D_RASTER_REFERENCE = 384 as const;

/** DF-1 retention fractions, most conservative (highest) first. */
export const D_RETENTION_CANDIDATES: readonly number[] = [0.95, 0.9, 0.85, 0.8, 0.75, 0.7, 0.65, 0.6, 0.55, 0.5, 0.45, 0.4, 0.35, 0.3, 0.25, 0.2, 0.15, 0.1, 0.075, 0.05, 0.025];

/** The three probe retentions the raster-convergence experiment evaluates (mild, moderate, heavy reduction). */
export const D_RASTER_PROBE_RETENTIONS: readonly number[] = [0.5, 0.25, 0.1];

/** SimplifyMesh `targetError` candidates (relative to the mesh extent; 1 = no error guard), loosest first. */
export const D_TARGET_ERROR_CANDIDATES: readonly number[] = [1, 0.2, 0.1, 0.05, 0.02, 0.01, 0.005, 0.002, 0.001];

/** Absolute position step as a power-of-two fraction of the bounds diagonal, coarsest first. */
export const D_POSITION_STEP_DIAGONAL_FRACTION_CANDIDATES: readonly number[] = Array.from({ length: 11 }, (_, index) => 2 ** -(index + 4));

/** NORMAL octahedral quantization levels (grid steps per half-range), coarsest first. */
export const D_NORMAL_LEVEL_CANDIDATES: readonly number[] = [4, 8, 16, 32, 64, 128, 256, 512, 1024, 4096];

/** TEXCOORD absolute UV step candidates, coarsest first. */
export const D_TEXCOORD_STEP_CANDIDATES: readonly number[] = Array.from({ length: 12 }, (_, index) => 2 ** -(index + 3));

/** Thin-part policy candidates (raster pixels). */
export const D_THIN_DISTANCE_PIXEL_CANDIDATES: readonly number[] = [1, 2, 3, 4];
export const D_THIN_MIN_LOST_PIXEL_CANDIDATES: readonly number[] = [1, 2, 4];

export interface DIntentCandidate {
  readonly intentId: string;
  readonly mode: "BASELINE" | "ATTRIBUTE_AWARE";
  readonly protectPrimitiveBorders: boolean;
  readonly attributeWeights: readonly { readonly semantic: string; readonly weight: number }[];
  readonly fallback: "NONE" | "PERMISSIVE_IF_TARGET_NOT_REACHED";
}

/** Preservation-intent candidates. `protectUvSeams` is always true (the RSP-6G-C full-coverage rule). I0 equals the RSP-6G-C harness shape. */
export const D_INTENT_CANDIDATES: readonly DIntentCandidate[] = [
  { intentId: "I0-baseline", mode: "BASELINE", protectPrimitiveBorders: false, attributeWeights: [], fallback: "NONE" },
  { intentId: "I1-baseline-borders", mode: "BASELINE", protectPrimitiveBorders: true, attributeWeights: [], fallback: "NONE" },
  { intentId: "I2-baseline-permissive", mode: "BASELINE", protectPrimitiveBorders: false, attributeWeights: [], fallback: "PERMISSIVE_IF_TARGET_NOT_REACHED" },
  { intentId: "I3-attr-normal", mode: "ATTRIBUTE_AWARE", protectPrimitiveBorders: false, attributeWeights: [{ semantic: "NORMAL", weight: 1 }], fallback: "NONE" },
  { intentId: "I4-attr-normal-uv", mode: "ATTRIBUTE_AWARE", protectPrimitiveBorders: false, attributeWeights: [{ semantic: "NORMAL", weight: 1 }, { semantic: "TEXCOORD_0", weight: 1 }], fallback: "NONE" },
  { intentId: "I5-attr-normal-quarter", mode: "ATTRIBUTE_AWARE", protectPrimitiveBorders: false, attributeWeights: [{ semantic: "NORMAL", weight: 0.25 }], fallback: "NONE" },
];
export const D_DEFAULT_INTENT_ID = "I0-baseline" as const;

/** Per-kind gate-limit candidate ladders (loosest ceiling grids; the selected limit is the first ladder value >= the benign maximum). */
export const D_RATIO_LIMIT_CANDIDATES: readonly number[] = [0.001, 0.0025, 0.005, 0.01, 0.015, 0.02, 0.03, 0.04, 0.05, 0.075, 0.1, 0.15, 0.2, 0.3, 0.5, 0.75, 1];
export const D_RADIAN_LIMIT_CANDIDATES: readonly number[] = [0.0025, 0.005, 0.01, 0.02, 0.03, 0.04, 0.05, 0.075, 0.1, 0.15, 0.2, 0.3, 0.5, 0.75, 1, Math.PI];
/** Count limits are expressed as a RATE per prepared triangle (so a resolved absolute limit scales with the asset); 0 means "no benign occurrence". */
export const D_COUNT_RATE_LIMIT_CANDIDATES: readonly number[] = [0, 0.0005, 0.001, 0.002, 0.005, 0.01, 0.02, 0.05, 0.1];
/**
 * PA-6: the thin-region component limit is an ABSOLUTE count of flagged components summed over the ten rig views (it scales with silhouette boundary
 * pixels, not with triangles, so a per-triangle rate is the wrong unit for it). Powers of two; 0 means "no benign occurrence".
 */
export const D_THIN_COUNT_LIMIT_CANDIDATES: readonly number[] = [0, 1, 2, 4, 8, 16, 32, 64, 128, 256, 512, 1024, 2048, 4096];

// ---------------------------------------------------------------------------
// SELECTION-RULE PARAMETERS (declared, recorded, swept)
// ---------------------------------------------------------------------------

export interface DSelectionRuleParameters {
  /** Tier meaning in raster pixels of the relevance's own rig raster: the largest oracle deviation a tier may introduce. */
  readonly tierToleranceAnchorsPixels: Readonly<Record<DTier, number>>;
  /** Precision meaning in raster pixels of the CLOSE_VIEW rig raster (position, normal-angle-equivalent and UV-step equivalent). */
  readonly precisionToleranceAnchorsPixels: Readonly<Record<DMeasuredPrecisionLevel, number>>;
  /** Raster convergence: relative deviation of a gate silhouette measure from the reference raster, per relevance (closer views demand finer measurement). */
  readonly rasterConvergenceEpsilon: Readonly<Record<DMeasuredRelevance, number>>;
  /** Raster convergence is judged on this quantile of the per-(fixture, probe) relative errors. */
  readonly rasterConvergenceQuantile: number;
  /** Absolute floor added to the convergence denominator so a near-zero reference measure is not divided by ~0. */
  readonly rasterConvergenceFloor: number;
  /** A candidate is BENIGN when its oracle deviation is within the tier tolerance AND its flipped-area fraction is below this value. */
  readonly benignMaxFlippedAreaFraction: number;
  /** A candidate is DAMAGING when its oracle deviation exceeds this multiple of the Aggressive tier tolerance (a control, not a tier). */
  readonly damagingToleranceMultiple: number;
  /** Fraction of calibration fixtures a table value must satisfy; 1 = every non-review-class fixture (the max rule). */
  readonly requiredFixtureCoverage: number;
  /** Role-specific variation is only emitted with at least this many APPLICABLE fixtures of that role. */
  readonly minimumFixturesForRoleVariation: number;
  /** Two oracle deviations closer than this relative difference are a tie (the existing default wins a tie). */
  readonly intentTieRelativeTolerance: number;
  /** A distinguishability separation is real only when two adjacent levels differ in oracle deviation by at least this relative amount. */
  readonly distinguishabilityRelativeSeparation: number;
  /** PA-3: a thin-fixture row is a thin-part SIGNAL row when its policy-independent lost-silhouette ratio is at least this value. */
  readonly thinSignalMinLostOverSource: number;
  /** PA-4: an adjacent tier / precision pair is DISTINGUISHABLE for a role and relevance when at least this fraction of its applicable fixtures is SEPARATED. */
  readonly distinguishableMinFixtureFraction: number;
}

export const D_SELECTION_RULE_PARAMETERS: DSelectionRuleParameters = {
  tierToleranceAnchorsPixels: { Conservative: 1, Balanced: 2, Aggressive: 4 },
  precisionToleranceAnchorsPixels: { PRECISION_HIGH: 0.25, PRECISION_MEDIUM: 0.5, PRECISION_COARSE: 1 },
  rasterConvergenceEpsilon: { CLOSE_VIEW: 0.1, MID_VIEW: 0.2, DISTANT: 0.4 },
  rasterConvergenceQuantile: 0.9,
  rasterConvergenceFloor: 0.001,
  benignMaxFlippedAreaFraction: 0.01,
  damagingToleranceMultiple: 4,
  requiredFixtureCoverage: 1,
  minimumFixturesForRoleVariation: 3,
  intentTieRelativeTolerance: 0.05,
  distinguishabilityRelativeSeparation: 0.1,
  thinSignalMinLostOverSource: 0.05,
  distinguishableMinFixtureFraction: 0.5,
};

/** Multipliers applied to every anchor / epsilon in the sensitivity sweep (the nominal value is multiplier 1). */
export const D_SENSITIVITY_MULTIPLIERS: readonly number[] = [0.5, 1, 2];

// ---------------------------------------------------------------------------
// Fixture registry
// ---------------------------------------------------------------------------

export type DFixtureClass = "CORE_PROP" | "THIN_FEATURE" | "ENVIRONMENT" | "ENVIRONMENT_STRESS" | "LOW_POLY_BOUNDARY" | "MATERIAL_BOUNDARY";

export interface DFixture {
  /** A corpus entry id, or a harness-derived id (`DERIVED-*`, built in `d-fixtures.ts`). */
  readonly id: string;
  readonly fixtureClass: DFixtureClass;
  /** The explicit role label the fixture is measured under (never detected). */
  readonly role: DMeasuredRole;
  /** Why the fixture is in the set (from the corpus tags / structure, never from a measured outcome). */
  readonly reason: string;
}

/**
 * The calibration fixture set (L0 + L1 corpus, plus derived UV-bearing variants so the full-coverage gate can be required). Every fixture carries
 * POSITION, NORMAL and TEXCOORD_0 so that every gate kind can be required (UV-less assets fail closed under the RSP-6G-C full-coverage policy: that is
 * recorded as UV-less applicability evidence, not calibrated around).
 */
export const D_FIXTURES: readonly DFixture[] = [
  { id: "L1-sphere-welded-1k", fixtureClass: "CORE_PROP", role: "STATIC_PROP", reason: "closed smooth prop, size ladder (1k)" },
  { id: "L1-sphere-welded-5k", fixtureClass: "CORE_PROP", role: "STATIC_PROP", reason: "closed smooth prop, size ladder (5k)" },
  { id: "L1-sphere-welded-20k", fixtureClass: "CORE_PROP", role: "STATIC_PROP", reason: "closed smooth prop, size ladder (20k)" },
  { id: "L1-sphere-uv-seam-5k", fixtureClass: "CORE_PROP", role: "STATIC_PROP", reason: "UV seams on a curved prop" },
  { id: "L1-sphere-flatshaded-5k", fixtureClass: "CORE_PROP", role: "STATIC_PROP", reason: "hard normals on a curved prop" },
  { id: "L1-cylinder-capped-3k", fixtureClass: "CORE_PROP", role: "STATIC_PROP", reason: "hard cap edges on a curved prop" },
  { id: "L1-box-hard-subdiv8", fixtureClass: "CORE_PROP", role: "STATIC_PROP", reason: "hard-edged cube-and-chamfer prop with UV seams" },
  { id: "L1-normalmap-welded-sphere-5k", fixtureClass: "CORE_PROP", role: "STATIC_PROP", reason: "normal-mapped prop with tangents" },
  { id: "L1-far-from-origin-sphere-5k", fixtureClass: "CORE_PROP", role: "STATIC_PROP", reason: "prop far from the origin (quantization frame)" },
  { id: "DERIVED-torus-uv-2k", fixtureClass: "CORE_PROP", role: "STATIC_PROP", reason: "genus-1 prop with UVs (the corpus torus has no TEXCOORD_0)" },
  { id: "L1-blade-thin-2k", fixtureClass: "THIN_FEATURE", role: "STATIC_PROP", reason: "thin blade prop (thin-part evidence; review class for retention)" },
  { id: "DERIVED-wire-loop-thin-uv", fixtureClass: "THIN_FEATURE", role: "STATIC_PROP", reason: "thin wire loop with UVs (thin-part evidence; review class for retention)" },
  { id: "L1-flat-plane-20k", fixtureClass: "ENVIRONMENT", role: "ENVIRONMENT_MODULE", reason: "large flat environment surface" },
  { id: "L1-room-module-4k", fixtureClass: "ENVIRONMENT", role: "ENVIRONMENT_MODULE", reason: "environment module with open boundaries and UV tiling" },
  { id: "L1-fence-thin-2k", fixtureClass: "ENVIRONMENT", role: "ENVIRONMENT_MODULE", reason: "railing-like environment module with thin parts" },
  { id: "L1-tiny-feature-plate-2k", fixtureClass: "ENVIRONMENT_STRESS", role: "ENVIRONMENT_MODULE", reason: "tiny feature on a large plate (quantization / scale stress)" },
  { id: "L1-two-primitive-border-3k", fixtureClass: "MATERIAL_BOUNDARY", role: "STATIC_PROP", reason: "two primitives sharing a border (corpus tag material-boundaries): the only fixture that can carry a proven material boundary; target 0 is measured" },
  { id: "L0-lowpoly-sphere-64", fixtureClass: "LOW_POLY_BOUNDARY", role: "STATIC_PROP", reason: "sub-100-triangle prop (corpus tag low-poly): a fraction table cannot be meaningful here; recorded as review class" },
  { id: "L0-cube-shared-corners-12", fixtureClass: "LOW_POLY_BOUNDARY", role: "STATIC_PROP", reason: "12-triangle cube (corpus tag empty-result-boundary): recorded as review class" },
  { id: "DERIVED-vault-tube-2k", fixtureClass: "ENVIRONMENT", role: "ENVIRONMENT_MODULE", reason: "PA-5: open tube / tunnel module curved around one axis (the corpus environment fixtures are all flat-faceted)" },
  { id: "DERIVED-dome-shell-3k", fixtureClass: "ENVIRONMENT", role: "ENVIRONMENT_MODULE", reason: "PA-5: open dome / cupola module curved around two axes" },
];

/** Fixture classes that DRIVE a retention table for their role (the others are measured and reported, but never select). */
export const D_RETENTION_SELECTING_CLASSES: Readonly<Record<DMeasuredRole, readonly DFixtureClass[]>> = {
  STATIC_PROP: ["CORE_PROP"],
  ENVIRONMENT_MODULE: ["ENVIRONMENT", "ENVIRONMENT_STRESS"],
};

/** Size-ladder corpus assets used for the execution-cost / budget experiments (D8). */
export const D_COST_LADDER_ASSET_IDS: readonly string[] = ["L1-sphere-welded-1k", "L1-sphere-welded-5k", "L1-sphere-welded-20k", "L1-sphere-welded-50k", "L1-sphere-welded-200k"];

export function fixturesForRole(role: DMeasuredRole): readonly DFixture[] {
  return D_FIXTURES.filter((fixture) => fixture.role === role);
}

export function retentionSelectingFixtures(role: DMeasuredRole): readonly DFixture[] {
  const classes = D_RETENTION_SELECTING_CLASSES[role];
  return D_FIXTURES.filter((fixture) => fixture.role === role && classes.includes(fixture.fixtureClass));
}

/** Declared subset for the thin-part policy sweep (it multiplies jobs by the 12 policy candidates): five core props (noise floor) and three thin fixtures (signal). */
export const D_THIN_SWEEP_NOISE_FIXTURE_IDS: readonly string[] = ["L1-sphere-welded-5k", "L1-sphere-uv-seam-5k", "L1-cylinder-capped-3k", "L1-box-hard-subdiv8", "DERIVED-torus-uv-2k"];
export const D_THIN_SWEEP_SIGNAL_FIXTURE_IDS: readonly string[] = ["L1-blade-thin-2k", "DERIVED-wire-loop-thin-uv", "L1-fence-thin-2k"];

/** Declared subset for the precision x tier interplay table. */
export const D_PRECISION_TIER_FIXTURE_IDS: readonly string[] = ["L1-sphere-welded-5k", "L1-sphere-uv-seam-5k", "L1-cylinder-capped-3k", "L1-box-hard-subdiv8", "DERIVED-torus-uv-2k", "L1-normalmap-welded-sphere-5k", "L1-room-module-4k", "L1-blade-thin-2k"];

/** Damaging-control retentions: heavy reductions run beside the benign candidates so a gate limit is shown to fire, not only to pass. */
export const D_DAMAGING_RETENTION_CONTROLS: readonly number[] = [0.05, 0.025];

/** Resolution convention that turns a rig raster into the angular / UV pixel units of the precision anchors (declared, not measured). */
export function angularPixelRadians(raster: number): number {
  // A sphere filling the frame spans raster/2 pixels in radius: one pixel step changes the surface normal by 2/raster radians.
  return 2 / raster;
}
export function uvPixel(raster: number): number {
  // The full [0,1] UV range of an island is assumed to span the raster once.
  return 1 / raster;
}

/** A change made to this protocol AFTER data was seen (never silent). Empty until one is recorded. */
export interface DProtocolAmendment {
  readonly amendmentId: string;
  readonly description: string;
  readonly reason: string;
}
export const D_PROTOCOL_AMENDMENTS: readonly DProtocolAmendment[] = [
  {
    amendmentId: "PA-1",
    description: "A fixture the existing simplifier cannot reduce at any retention request (candidateKind NO_REDUCTION at every candidate) is excluded from retention selection as applicability evidence; a NO_REDUCTION row at one request counts as zero deviation by identity.",
    reason: "Observed in E2: the unwelded flat-shaded sphere returns NO_REDUCTION at all 21 requests (nothing is collapsible without a weld, which is out of scope). Counting those rows as failures would make every cell unselectable; counting the fixture as a pass would invent evidence.",
  },
  {
    amendmentId: "PA-2",
    description: "A retention cell whose whole candidate grid passes for every applicable fixture is recorded INSUFFICIENT_EVIDENCE (GRID_FLOOR_NOT_BINDING), not CALIBRATED; the catalog assembler never lets such a cell loosen a table below a CALIBRATED donor.",
    reason: "Observed in E2: the flat-faceted environment fixtures (plane, room, fence, tiny plate) deviate by exactly 0 at every retention down to the simplifier floor, so they cannot bind a tolerance; reading that as tolerance evidence would loosen environment retention to the grid floor without any evidence of where it becomes unsafe.",
  },
  {
    amendmentId: "PA-3",
    description: "Added the selection-rule parameter thinSignalMinLostOverSource (a candidate is a thin-part SIGNAL row when the policy-independent lost-silhouette ratio of a thin fixture is at least this value) for the thin-part policy selection.",
    reason: "Declared after E2 and before E1b / E3 / E4 ran. The E2 thin fixtures show that only the wire loop loses silhouette area under reduction, so a signal definition by oracle deviation would be empty; the lost-silhouette ratio is measured independently of the thin policy being selected.",
  },
  {
    amendmentId: "PA-4",
    description: "Added the selection-rule parameter distinguishableMinFixtureFraction (an adjacent tier or precision pair is DISTINGUISHABLE for a role and relevance when at least this fraction of its applicable fixtures is SEPARATED by distinguishabilityRelativeSeparation) for the distinguishability tables.",
    reason: "Declared after E2 and before E3 / E4 / E4b ran; the distinguishability analysis reads no earlier stage, so no earlier selection can have been shaped by it.",
  },
  {
    amendmentId: "PA-5",
    description: "Added two derived curved ENVIRONMENT fixtures (DERIVED-vault-tube-2k, DERIVED-dome-shell-3k) to the declared fixture registry; their E1 / E2 / E2b rows were measured separately and merged by fixture order into the stage rows of the other fixtures. No threshold, anchor or rule changed.",
    reason: "Observed in E2: every corpus ENVIRONMENT fixture is flat-faceted and deviates by exactly 0 at every retention, so no environment retention cell could be bound by evidence (PA-2 records them INSUFFICIENT_EVIDENCE). Curved environment modules are ordinary content; without a curved fixture the role policy would only borrow the STATIC_PROP values. The fixtures use the existing mesh generators only and are neither committed nor written to disk.",
  },
  {
    amendmentId: "PA-6",
    description: "The THIN_REGION_COMPONENTS gate limit is selected from an ABSOLUTE count ladder (D_THIN_COUNT_LIMIT_CANDIDATES, flagged components summed over the ten rig views, unit COUNT_ABSOLUTE) instead of the per-prepared-triangle rate ladder the other count kinds use; the geometry resolver passes that kind's stored value through without scaling. Grid version v1 -> v2; the experiment grids (and so every cached stage row) are unchanged (D_EXPERIMENT_GRID_VERSION stays v1).",
    reason: "Observed in E3: the flagged thin-region component count of BENIGN candidates is silhouette boundary noise (1160 components on the 1,104-triangle sphere, 207 on the 19,800-triangle sphere: inversely related to triangle count), so 35 of 36 cells exceeded every rate ladder value (maximum 0.1 per triangle) and stayed INSUFFICIENT_EVIDENCE. A rate per triangle is the wrong normalization for a boundary-driven count; the ladder is only read by the pure gate-limit selection, so no measurement changes.",
  },
  {
    amendmentId: "PA-7",
    description: "targetError selection: (a) a retention-selecting fixture that does not reach the cell's retention target even with the LOOSEST targetError candidate is not held against a tighter candidate (reachability is judged relative to the loosest guard); (b) a cell's applicable fixtures and coverage are the usable fixtures OF THE CELL'S ROLE only (other roles' fixtures measured at the cell's retention are recorded as non-applicable).",
    reason: "Observed in E2c: all 18 cells of role ENVIRONMENT_MODULE and the STATIC_PROP Aggressive DISTANT cell were INSUFFICIENT_EVIDENCE. L1-fence-thin-2k never reaches a 15% retention target (the simplifier stops at 55.6%) at ANY guard including the loosest, so no guard could be feasible; and every cell counted all 21 fixtures, so spheres measured at the environment retentions drove the coverage of environment cells. Neither effect is caused by the guard being selected. E3 and E4b are planned from the targetError selection and are re-measured; E1, E1b, E2, E2b, E2c and E4 rows are unchanged.",
  },
];

// ---------------------------------------------------------------------------
// Parameter identifiers
// ---------------------------------------------------------------------------

/** `rsp6g.geometry.<family>.<dotted parts>`: stable identifiers for every emitted number. */
export function parameterId(family: string, ...parts: readonly string[]): string {
  return ["rsp6g.geometry", family, ...parts].join(".");
}
