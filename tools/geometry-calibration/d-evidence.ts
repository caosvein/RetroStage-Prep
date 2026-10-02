/**
 * RSP-6G-D: the machine-readable CALIBRATION EVIDENCE (pure: pipeline output in, plain JSON-able evidence out).
 *
 * The evidence carries, for the whole calibration, everything a reviewer needs to re-derive the catalog without trusting a winner-only summary:
 *   - the declared protocol (versions, selection-rule parameters, amendments) and every CALIBRATION_CANDIDATE grid;
 *   - the corpus facts and a digest of every measurement stage's rows (the rows themselves ship in the review bundle);
 *   - per selection: every TESTED candidate with its verdict (selected / rejected, failing fixtures, headroom), applicable and non-applicable
 *     fixtures, and the selection rule text;
 *   - per final catalog number a `DParameterRecord` (parameterId, units, role / relevance / context, status, derivation, fixtures, tested and selected
 *     candidates, rule, measurement digest, limitation): the catalog generator reads these and nothing else;
 *   - monotonicity proofs, distinguishability tables, the sensitivity sweep and the findings.
 *
 * No clock, file, environment or state: timings and host facts never enter (they travel in a separate environment record). `logicalDigest` covers every
 * field except itself, so two runs over equal rows give equal digests.
 */
import { sha256OfCanonicalJson } from "./canonical-json.ts";
import { PRECISION_LEVEL_AS_TIER, attributeLimitAsRawCell } from "./d-chain.ts";
import { dCellKey, proveMonotonicity, type DDerivation, type DDirection, type DFinalCell, type DMonotonicityCheck } from "./d-derive.ts";
import type { DCandidateRow } from "./d-measure-core.ts";
import type { DPipelineOutput } from "./d-pipeline.ts";
import {
  D_CATALOG_STATUS,
  D_COUNT_RATE_LIMIT_CANDIDATES,
  D_EVIDENCE_VERSION,
  D_GRID_VERSION,
  D_EXPERIMENT_GRID_VERSION,
  D_INTENT_CANDIDATES,
  D_MEASURED_RELEVANCES,
  D_NORMAL_LEVEL_CANDIDATES,
  D_POSITION_STEP_DIAGONAL_FRACTION_CANDIDATES,
  D_PROTOCOL_AMENDMENTS,
  D_PROTOCOL_VERSION,
  D_RADIAN_LIMIT_CANDIDATES,
  D_RASTER_CANDIDATES,
  D_RASTER_PROBE_RETENTIONS,
  D_RASTER_REFERENCE,
  D_RATIO_LIMIT_CANDIDATES,
  D_RETENTION_CANDIDATES,
  D_ROLES,
  D_SELECTION_RULE_VERSION,
  D_TARGET_ERROR_CANDIDATES,
  D_TEXCOORD_STEP_CANDIDATES,
  D_THIN_COUNT_LIMIT_CANDIDATES,
  D_THIN_DISTANCE_PIXEL_CANDIDATES,
  D_THIN_MIN_LOST_PIXEL_CANDIDATES,
  D_TIERS,
  parameterId,
  type DCalibrationStatus,
  type DMeasuredPrecisionLevel,
  type DMeasuredRole,
  type DProtocolAmendment,
  type DRelevance,
  type DRole,
  type DSelectionRuleParameters,
  type DTier,
} from "./d-protocol.ts";
import { D_GATE_LIMIT_KINDS, D_GATE_LIMIT_LADDERS, D_GATE_LIMIT_UNITS, isControlFinding, type DGateLimitKind } from "./d-selection-gates.ts";
import { D_PRECISION_FAMILIES, type DPrecisionFamily } from "./d-selection-precision.ts";
import { RETENTION_CANDIDATES_WITH_IDENTITY, type DCellSelection, type DFixtureFacts } from "./d-selection.ts";

export type DParamValue = number | string | boolean | null;

/** One emitted catalog number (or choice) with the provenance the RSP-6G-D prompt requires for EVERY emitted number. */
export interface DParameterRecord {
  readonly parameterId: string;
  readonly family: string;
  readonly role: DRole | null;
  readonly relevance: DRelevance | null;
  /** The tier (simplification families) or precision level (precision families) the value belongs to. */
  readonly context: string | null;
  readonly value: DParamValue;
  readonly units: string;
  readonly status: DCalibrationStatus;
  readonly derivation: DDerivation | "DIRECT" | "LARGEST_TESTED_CANDIDATE_FALLBACK" | "RIG_RULE_UNSPECIFIED_MAX" | "DECLARED_NOT_CALIBRATED";
  /** Applicable fixtures of the measured cell the value comes from (empty for a derived value; its donor is named in `limitation`). */
  readonly fixtureIds: readonly string[];
  readonly bindingFixtureIds: readonly string[];
  readonly testedCandidateValues: readonly number[];
  readonly selectedCandidate: DParamValue;
  readonly selectionRule: string;
  /** Digest of the evidence block (the family's selection tables) this value was selected from. */
  readonly measurementDigest: string;
  readonly limitation: string | null;
}

interface SlimTableRow<V> {
  readonly value: V;
  readonly passes: boolean;
  readonly selected: boolean;
  readonly evaluatedFixtureCount: number;
  readonly failingFixtureIds: readonly string[];
  readonly worstMetricOverThreshold: number | null;
}

export interface DSlimSelection<V> {
  readonly selectedValue: V | null;
  readonly status: DCalibrationStatus;
  readonly applicableFixtureIds: readonly string[];
  readonly nonApplicable: readonly { readonly fixtureId: string; readonly reason: string }[];
  readonly bindingFixtureIds: readonly string[];
  readonly headroom: number | null;
  readonly limitation: string | null;
  readonly table: readonly SlimTableRow<V>[];
}

export function slimSelection<V>(selection: DCellSelection<V>): DSlimSelection<V> {
  return {
    selectedValue: selection.selectedValue,
    status: selection.status,
    applicableFixtureIds: selection.applicableFixtureIds,
    nonApplicable: selection.nonApplicable.map((entry) => ({ fixtureId: entry.fixtureId, reason: entry.reason })),
    bindingFixtureIds: selection.bindingFixtureIds,
    headroom: selection.headroom,
    limitation: selection.limitation,
    table: selection.table.map((row) => ({ value: row.value, passes: row.passes, selected: row.selected, evaluatedFixtureCount: row.evaluatedFixtureCount, failingFixtureIds: row.failingFixtureIds, worstMetricOverThreshold: row.worstMetricOverThreshold })),
  };
}

export interface DStageDigest {
  readonly stage: string;
  readonly rowCount: number;
  readonly digest: string;
}

export interface DFamilyBlock {
  readonly family: string;
  readonly direction: DDirection | null;
  readonly selectionRule: string;
  readonly testedCandidateValues: readonly number[];
  readonly raw: unknown;
  readonly measurementDigest: string;
  readonly monotonicity: readonly DMonotonicityCheck[];
}

export interface DCalibrationEvidence {
  readonly evidenceVersion: typeof D_EVIDENCE_VERSION;
  readonly protocolVersion: typeof D_PROTOCOL_VERSION;
  readonly gridVersion: typeof D_GRID_VERSION;
  /** Version of the measured experiment grid (the stage-cache key); D_GRID_VERSION also covers the selection ladders. */
  readonly experimentGridVersion: typeof D_EXPERIMENT_GRID_VERSION;
  readonly selectionRuleVersion: typeof D_SELECTION_RULE_VERSION;
  readonly catalogStatus: typeof D_CATALOG_STATUS;
  readonly selectionRuleParameters: DSelectionRuleParameters;
  readonly amendments: readonly DProtocolAmendment[];
  readonly candidateGrids: Readonly<Record<string, readonly number[]>>;
  readonly fixtures: readonly DFixtureFacts[];
  readonly stages: readonly DStageDigest[];
  readonly families: readonly DFamilyBlock[];
  readonly intent: unknown;
  readonly thin: unknown;
  readonly controls: unknown;
  readonly distinguishability: unknown;
  readonly parameters: readonly DParameterRecord[];
  readonly findings: readonly string[];
  /** Optional blocks measured by later stages (sensitivity sweep, D8 execution evidence). */
  readonly sensitivity: unknown;
  readonly execution: unknown;
  /** The D11 budget-independence block (`d-budget-compare.ts`), or `null` when the evidence was assembled without running the proof (the shipped evidence always carries it). */
  readonly budgetIndependence: unknown;
  /** RSP-6G-D CORR1 Blocker 1: the TEST_ONLY mesh-local-precision SCALE probe block (`d-scale-probe.ts`), or `null` when assembled without it (the shipped evidence always carries it). */
  readonly scaleRiskCalibration: unknown;
  /** RSP-6G-D CORR1 Blocker 2: the heavy-admission subset-semantics block (`d-corr1-evidence.ts`), or `null`. */
  readonly heavyAdmissionSubsetSemantics: unknown;
  /** RSP-6G-D CORR1 Blocker 3: the information-budget evidence-coverage block (`d-corr1-evidence.ts`), or `null`. */
  readonly informationBudgetEvidenceCoverage: unknown;
  readonly logicalDigest: string;
}

export const D_SELECTION_RULE_TEXT: Readonly<Record<string, string>> = {
  raster: "smallest candidate raster from which every finer candidate's gate silhouette measures stay within the relevance's convergence epsilon (quantile of per-(fixture, probe) relative errors) of the reference raster; none converging -> the largest tested candidate with INSUFFICIENT_EVIDENCE",
  retention: "last contiguous retention candidate (identity first, most conservative first) whose oracle deviation stays within the tier anchor in raster pixels for every selecting fixture of the role; a cell no fixture can bind is INSUFFICIENT_EVIDENCE (GRID_FLOOR_NOT_BINDING)",
  targetError: "the targetError guard with the highest oracle coverage over the role's selecting fixtures that keeps every selecting fixture within tolerance and at the retention target whenever the loosest guard reaches it (a target the loosest guard cannot reach is not held against a tighter guard); ties: the loosest; the loosest = UNCHANGED_FROM_EXISTING (PA-7)",
  gateLimit: "the smallest ladder value at or above the largest BENIGN measurement of the cell (a ratio; the thin-component kind as an absolute count (PA-6); the other count kinds as a rate per prepared triangle), verified against damaging controls",
  precision: "the coarsest candidate from which every finer candidate keeps displacement / angle / UV step within the precision anchor in raster pixels with no introduced degeneracy; none -> NONE_WITH_EVIDENCE",
  thin: "among thin-part policy candidates that flag every thin-fixture row that objectively loses silhouette area, the lowest benign-noise maximum",
  intent: "the preservation intent with the lowest oracle deviation that does not reach the target less often; ties and no improvement keep the existing default (UNCHANGED_FROM_EXISTING)",
};

const rule = (key: string): string => `${D_SELECTION_RULE_VERSION}#${key}`;
const digestOf = (value: unknown): string => sha256OfCanonicalJson(value);

function stageDigest(stage: string, rows: readonly DCandidateRow[]): DStageDigest {
  return { stage, rowCount: rows.length, digest: digestOf(rows) };
}

const ROLE_KEYS: readonly DRole[] = D_ROLES;
const RELEVANCE_KEYS: readonly DRelevance[] = ["CLOSE_VIEW", "MID_VIEW", "DISTANT", "UNSPECIFIED"];

interface TableFamilyInput {
  readonly familyId: string;
  readonly units: string;
  readonly cells: ReadonlyMap<string, DFinalCell>;
  readonly raw: ReadonlyMap<string, DCellSelection<number>>;
  readonly tested: readonly number[];
  readonly ruleKey: string;
  readonly measurementDigest: string;
  /** Maps the tier slot to the context label (a tier, or the precision level riding the tier axis). */
  readonly contextOf: (tier: DTier) => string;
}

function recordsOfTable(input: TableFamilyInput): DParameterRecord[] {
  const records: DParameterRecord[] = [];
  for (const role of ROLE_KEYS) {
    for (const tier of D_TIERS) {
      for (const relevance of RELEVANCE_KEYS) {
        const cell = input.cells.get(dCellKey(role, tier, relevance));
        if (cell === undefined) continue;
        const raw = cell.derivation === "MEASURED" || cell.derivation === "MONOTONICITY_CLOSURE" ? input.raw.get(dCellKey(role, tier, relevance)) : undefined;
        const context = input.contextOf(tier);
        records.push({
          parameterId: parameterId(input.familyId, role, context, relevance),
          family: input.familyId,
          role,
          relevance,
          context,
          value: cell.value,
          units: input.units,
          status: cell.value === null && cell.status === "CALIBRATED" ? "NONE_WITH_EVIDENCE" : cell.status,
          derivation: cell.derivation,
          fixtureIds: raw?.applicableFixtureIds ?? [],
          bindingFixtureIds: raw?.bindingFixtureIds ?? [],
          testedCandidateValues: input.tested,
          selectedCandidate: cell.rawValue,
          selectionRule: rule(input.ruleKey),
          measurementDigest: input.measurementDigest,
          limitation: cell.note,
        });
      }
    }
  }
  return records;
}

function rawMap<V extends { readonly role: DMeasuredRole; readonly relevance: DRelevance; readonly selection: DCellSelection<number> }>(cells: readonly V[], tierOf: (cell: V) => DTier): Map<string, DCellSelection<number>> {
  const map = new Map<string, DCellSelection<number>>();
  for (const cell of cells) map.set(dCellKey(cell.role, tierOf(cell), cell.relevance), cell.selection);
  return map;
}

export interface DEvidenceExtras {
  readonly sensitivity?: unknown;
  readonly execution?: unknown;
  readonly budgetIndependence?: unknown;
  readonly scaleRiskCalibration?: unknown;
  readonly heavyAdmissionSubsetSemantics?: unknown;
  readonly informationBudgetEvidenceCoverage?: unknown;
  readonly extraParameters?: readonly DParameterRecord[];
  readonly extraFindings?: readonly string[];
}

export function buildCalibrationEvidence(out: DPipelineOutput, extras: DEvidenceExtras = {}): DCalibrationEvidence {
  const families: DFamilyBlock[] = [];
  const parameters: DParameterRecord[] = [];
  const findings: string[] = [...out.chainA.findings];

  // --- rasters ---
  const rasterBlock = { selection: { table: out.chainA.rasters.table, selectedByRelevance: out.chainA.rasters.selectedByRelevance, statusByRelevance: out.chainA.rasters.statusByRelevance, epsilonByRelevance: out.chainA.rasters.epsilonByRelevance, referenceRaster: out.chainA.rasters.referenceRaster, applicableFixtureIds: out.chainA.rasters.applicableFixtureIds, nonApplicable: out.chainA.rasters.nonApplicable }, rasterFinal: out.chainA.rasterFinal, notes: out.chainA.rasterNotes };
  const rasterDigest = digestOf(rasterBlock);
  families.push({ family: "rasterEdge", direction: null, selectionRule: rule("raster"), testedCandidateValues: D_RASTER_CANDIDATES, raw: rasterBlock, measurementDigest: rasterDigest, monotonicity: [] });
  for (const relevance of D_MEASURED_RELEVANCES) {
    const selected = out.chainA.rasters.selectedByRelevance[relevance];
    const final = out.chainA.rasterFinal[relevance];
    const status = out.chainA.rasters.statusByRelevance[relevance];
    const closure = selected !== null && selected !== final;
    parameters.push({
      parameterId: parameterId("rasterEdge", relevance),
      family: "rasterEdge",
      role: null,
      relevance,
      context: null,
      value: final,
      units: "PIXELS_SQUARE_EDGE",
      status,
      derivation: selected === null ? "LARGEST_TESTED_CANDIDATE_FALLBACK" : closure ? "MONOTONICITY_CLOSURE" : "DIRECT",
      fixtureIds: out.chainA.rasters.applicableFixtureIds,
      bindingFixtureIds: [],
      testedCandidateValues: D_RASTER_CANDIDATES,
      selectedCandidate: selected,
      selectionRule: rule("raster"),
      measurementDigest: rasterDigest,
      limitation: selected === null ? `no tested raster converged within epsilon ${String(out.chainA.rasters.epsilonByRelevance[relevance])}; the largest tested candidate is used` : closure ? "raised so a closer view never uses a coarser raster" : null,
    });
  }
  parameters.push({
    parameterId: parameterId("rasterEdge", "UNSPECIFIED"),
    family: "rasterEdge.UNSPECIFIED",
    role: null,
    relevance: "UNSPECIFIED",
    context: null,
    value: Math.max(...D_MEASURED_RELEVANCES.map((relevance) => out.chainA.rasterFinal[relevance])),
    units: "PIXELS_SQUARE_EDGE",
    status: D_MEASURED_RELEVANCES.every((relevance) => out.chainA.rasters.statusByRelevance[relevance] === "CALIBRATED") ? "CALIBRATED" : "INSUFFICIENT_EVIDENCE",
    derivation: "RIG_RULE_UNSPECIFIED_MAX",
    fixtureIds: [],
    bindingFixtureIds: [],
    testedCandidateValues: D_RASTER_CANDIDATES,
    selectedCandidate: null,
    selectionRule: "rsp6g.gpvr.v1#unspecifiedRelevanceComponentwiseMax",
    measurementDigest: rasterDigest,
    limitation: D_MEASURED_RELEVANCES.every((relevance) => out.chainA.rasters.statusByRelevance[relevance] === "CALIBRATED")
      ? "the Reference View Rig resolves UNSPECIFIED to the componentwise maximum of the explicit raster sizes (RSP-6G-C mechanics, unchanged)"
      : "the Reference View Rig resolves UNSPECIFIED to the componentwise maximum of the explicit raster sizes (RSP-6G-C mechanics, unchanged); at least one explicit raster is INSUFFICIENT_EVIDENCE (the largest tested raster), so this value is exactly as proven as its inputs",
  });

  // --- retention ---
  const retentionRaw = out.chainA.retentionRaw.cells.map((cell) => ({ role: cell.role, tier: cell.tier, relevance: cell.relevance, raster: cell.raster, selection: slimSelection(cell.selection) }));
  const retentionDigest = digestOf({ retentionRaw, selecting: out.chainA.retentionRaw.selectingFixtureIdsByRole });
  const retentionCells = out.chainA.retention.cells;
  families.push({
    family: "retention",
    direction: "HIGHER_IS_MORE_CONSERVATIVE",
    selectionRule: rule("retention"),
    testedCandidateValues: RETENTION_CANDIDATES_WITH_IDENTITY,
    raw: { cells: retentionRaw, selectingFixtureIdsByRole: out.chainA.retentionRaw.selectingFixtureIdsByRole },
    measurementDigest: retentionDigest,
    monotonicity: proveMonotonicity("retention", retentionCells, "HIGHER_IS_MORE_CONSERVATIVE"),
  });
  parameters.push(
    ...recordsOfTable({ familyId: "retention", units: "FRACTION_OF_PREPARED_TRIANGLES", cells: retentionCells, raw: rawMap(out.chainA.retentionRaw.cells, (cell) => cell.tier), tested: RETENTION_CANDIDATES_WITH_IDENTITY, ruleKey: "retention", measurementDigest: retentionDigest, contextOf: (tier) => tier }),
  );

  // --- targetError ---
  const targetErrorRaw = out.targetError.raw.map((cell) => ({ role: cell.role, tier: cell.tier, relevance: cell.relevance, retention: cell.retention, selection: slimSelection(cell.selection) }));
  const targetErrorDigest = digestOf(targetErrorRaw);
  families.push({
    family: "targetError",
    direction: "LOWER_IS_MORE_CONSERVATIVE",
    selectionRule: rule("targetError"),
    testedCandidateValues: D_TARGET_ERROR_CANDIDATES,
    raw: targetErrorRaw,
    measurementDigest: targetErrorDigest,
    monotonicity: proveMonotonicity("targetError", out.targetError.assembled.cells, "LOWER_IS_MORE_CONSERVATIVE"),
  });
  parameters.push(
    ...recordsOfTable({ familyId: "targetError", units: "RELATIVE_TO_MESH_EXTENT", cells: out.targetError.assembled.cells, raw: rawMap(out.targetError.raw, (cell) => cell.tier), tested: D_TARGET_ERROR_CANDIDATES, ruleKey: "targetError", measurementDigest: targetErrorDigest, contextOf: (tier) => tier }),
  );
  findings.push(...out.targetError.assembled.findings);

  // --- gate limits ---
  const ladderOf = (kind: DGateLimitKind): readonly number[] => D_GATE_LIMIT_LADDERS[D_GATE_LIMIT_UNITS[kind]];
  const gateRawAll = out.gate.raw.cells.map((cell) => ({ role: cell.role, tier: cell.tier, relevance: cell.relevance, kind: cell.kind, unit: cell.unit, selection: slimSelection(cell.selection), benignMeasures: cell.benignMeasures, benignMax: cell.benignMax, bindingFixtureId: cell.bindingFixtureId }));
  for (const kind of D_GATE_LIMIT_KINDS) {
    const raw = gateRawAll.filter((cell) => cell.kind === kind);
    const digest = digestOf(raw);
    const assembled = out.gate.assembledByKind[kind];
    families.push({ family: `gateLimit.${kind}`, direction: "LOWER_IS_MORE_CONSERVATIVE", selectionRule: rule("gateLimit"), testedCandidateValues: ladderOf(kind), raw, measurementDigest: digest, monotonicity: proveMonotonicity(`gateLimit.${kind}`, assembled.cells, "LOWER_IS_MORE_CONSERVATIVE") });
    parameters.push(
      ...recordsOfTable({ familyId: `gateLimit.${kind}`, units: D_GATE_LIMIT_UNITS[kind], cells: assembled.cells, raw: rawMap(out.gate.raw.cells.filter((cell) => cell.kind === kind), (cell) => cell.tier), tested: ladderOf(kind), ruleKey: "gateLimit", measurementDigest: digest, contextOf: (tier) => tier }),
    );
    findings.push(...assembled.findings);
  }
  // The ladder findings come from the raw selection; the control findings from the controls classified against the FINAL limits.
  findings.push(...out.gate.raw.findings.filter((finding) => !isControlFinding(finding)), ...out.gate.controlFindings);

  // --- thin policy ---
  const thinDigest = digestOf(out.thin);
  families.push({ family: "thinPartPolicy", direction: null, selectionRule: rule("thin"), testedCandidateValues: [...D_THIN_DISTANCE_PIXEL_CANDIDATES, ...D_THIN_MIN_LOST_PIXEL_CANDIDATES], raw: out.thin, measurementDigest: thinDigest, monotonicity: [] });
  for (const [name, value, tested] of [
    ["thinRegionMaxDistancePixels", out.thinPolicyUsed.distancePixels, D_THIN_DISTANCE_PIXEL_CANDIDATES],
    ["minimumLostThinPixelsToFlag", out.thinPolicyUsed.minLostPixels, D_THIN_MIN_LOST_PIXEL_CANDIDATES],
  ] as const) {
    parameters.push({
      parameterId: parameterId("thinPartPolicy", name),
      family: `thinPartPolicy.${name}`,
      role: null,
      relevance: null,
      context: null,
      value,
      units: "PIXELS_OF_THE_RELEVANCE_RASTER",
      status: out.thin.selected === null ? "INSUFFICIENT_EVIDENCE" : out.thin.status,
      derivation: out.thin.selected === null ? "LARGEST_TESTED_CANDIDATE_FALLBACK" : "DIRECT",
      fixtureIds: [...out.thin.noiseFixtureIds, ...out.thin.signalFixtureIds],
      bindingFixtureIds: [],
      testedCandidateValues: tested,
      selectedCandidate: out.thin.selected === null ? null : value,
      selectionRule: rule("thin"),
      measurementDigest: thinDigest,
      limitation: out.thin.selected === null ? "no thin-part policy could be selected; the nominal candidate is carried and marked INSUFFICIENT_EVIDENCE" : null,
    });
  }
  findings.push(...out.thin.findings);
  // Discrimination of the thin-component GATE: a limit calibrated from benign noise that sits at or above the smallest thin-part signal cannot be the gate that stops that loss.
  const selectedThinRow = out.thin.table.find((row) => row.selected);
  const thinSignalMin = selectedThinRow?.signalMinCount ?? null;
  if (thinSignalMin !== null) {
    const thinLimits = parameters.filter((record) => record.family === "gateLimit.THIN_REGION_COMPONENTS").flatMap((record) => (typeof record.value === "number" ? [record.value] : []));
    const notSeparating = thinLimits.filter((limit) => limit >= thinSignalMin);
    if (notSeparating.length > 0) {
      findings.push(
        `THIN_GATE_NOT_SEPARATING: ${String(notSeparating.length)}/${String(thinLimits.length)} calibrated thin-component limits (range ${String(Math.min(...thinLimits))}-${String(Math.max(...thinLimits))}) are at or above the smallest thin-part signal ${String(thinSignalMin)} measured on ${out.thin.signalFixtureIds.join(", ")}; at those cells the thin-component gate is not the gate that stops that loss (the silhouette gates remain the discriminating gates; see the controls)`,
      );
    }
  }

  // --- precision ---
  const testedByFamily: Readonly<Record<DPrecisionFamily, readonly number[]>> = { POSITION: D_POSITION_STEP_DIAGONAL_FRACTION_CANDIDATES, NORMAL: D_NORMAL_LEVEL_CANDIDATES, TEXCOORD: D_TEXCOORD_STEP_CANDIDATES };
  const unitsByFamily: Readonly<Record<DPrecisionFamily, string>> = { POSITION: "FRACTION_OF_BOUNDS_DIAGONAL", NORMAL: "OCTAHEDRAL_LEVELS", TEXCOORD: "UV_STEP" };
  const tierOfLevel = (level: DMeasuredPrecisionLevel): DTier => PRECISION_LEVEL_AS_TIER[level];
  for (const family of D_PRECISION_FAMILIES) {
    const rawCells = out.precision.raw.cells.filter((cell) => cell.family === family);
    const raw = rawCells.map((cell) => ({ role: cell.role, level: cell.level, relevance: cell.relevance, raster: cell.raster, anchorPixels: cell.anchorPixels, selection: slimSelection(cell.selection) }));
    const digest = digestOf(raw);
    const assembled = out.precision.assembledByFamily[family];
    const direction: DDirection = family === "NORMAL" ? "HIGHER_IS_MORE_CONSERVATIVE" : "LOWER_IS_MORE_CONSERVATIVE";
    families.push({ family: `precision.${family}`, direction, selectionRule: rule("precision"), testedCandidateValues: testedByFamily[family], raw, measurementDigest: digest, monotonicity: proveMonotonicity(`precision.${family}`, assembled.cells, direction, "MOST_CONSERVATIVE") });
    parameters.push(
      ...recordsOfTable({
        familyId: `precision.${family}`,
        units: unitsByFamily[family],
        cells: assembled.cells,
        raw: rawMap(rawCells.map((cell) => ({ role: cell.role, relevance: cell.relevance, level: cell.level, selection: cell.selection })), (cell) => tierOfLevel(cell.level)),
        tested: testedByFamily[family],
        ruleKey: "precision",
        measurementDigest: digest,
        contextOf: (tier) => (Object.entries(PRECISION_LEVEL_AS_TIER).find(([, mapped]) => mapped === tier)?.[0] ?? tier),
      }),
    );
    findings.push(...assembled.findings);
  }
  const normalDigest = digestOf(out.precision.normalDeviationLimits);
  const uvDigest = digestOf(out.precision.uvDegeneracyLimits);
  // The two attribute-limit families are complete tables (measured entries + the UNSPECIFIED role / relevance entries), proven monotone like every other family.
  const attributeFamilies = [
    { family: "gateLimit.NORMAL_QUANTIZATION_DEVIATION", units: "RADIANS", tested: D_RADIAN_LIMIT_CANDIDATES, limits: out.precision.normalDeviationLimits, assembled: out.precision.normalDeviationAssembled, digest: normalDigest },
    { family: "gateLimit.INTRODUCED_UV_DEGENERACY", units: "COUNT", tested: [] as readonly number[], limits: out.precision.uvDegeneracyLimits, assembled: out.precision.uvDegeneracyAssembled, digest: uvDigest },
  ] as const;
  for (const attribute of attributeFamilies) {
    families.push({ family: attribute.family, direction: "LOWER_IS_MORE_CONSERVATIVE", selectionRule: rule("gateLimit"), testedCandidateValues: attribute.tested, raw: attribute.limits, measurementDigest: attribute.digest, monotonicity: proveMonotonicity(attribute.family, attribute.assembled.cells, "LOWER_IS_MORE_CONSERVATIVE") });
    parameters.push(
      ...recordsOfTable({
        familyId: attribute.family,
        units: attribute.units,
        cells: attribute.assembled.cells,
        raw: rawMap(attribute.limits.map(attributeLimitAsRawCell), (cell) => cell.tier),
        tested: attribute.tested,
        ruleKey: "gateLimit",
        measurementDigest: attribute.digest,
        contextOf: (tier) => (Object.entries(PRECISION_LEVEL_AS_TIER).find(([, mapped]) => mapped === tier)?.[0] ?? tier),
      }),
    );
    findings.push(...attribute.assembled.findings);
  }
  findings.push(...out.precision.raw.findings);

  // --- preservation intent ---
  const intentDigest = digestOf(out.chainA.intent);
  const intent = D_INTENT_CANDIDATES.find((candidate) => candidate.intentId === out.intentId);
  families.push({ family: "preservationIntent", direction: null, selectionRule: rule("intent"), testedCandidateValues: [], raw: out.chainA.intent, measurementDigest: intentDigest, monotonicity: [] });
  const intentRecord = (name: string, value: DParamValue, units: string): DParameterRecord => ({
    parameterId: parameterId("preservationIntent", name),
    family: `preservationIntent.${name}`,
    role: null,
    relevance: null,
    context: null,
    value,
    units,
    status: out.chainA.intent.status,
    derivation: "DIRECT",
    fixtureIds: out.chainA.intent.applicableFixtureIds,
    bindingFixtureIds: [],
    testedCandidateValues: [],
    selectedCandidate: out.intentId,
    selectionRule: rule("intent"),
    measurementDigest: intentDigest,
    limitation: null,
  });
  if (intent !== undefined) {
    parameters.push(intentRecord("mode", intent.mode, "ENUM"));
    parameters.push(intentRecord("protectPrimitiveBorders", intent.protectPrimitiveBorders, "BOOLEAN"));
    parameters.push(intentRecord("protectUvSeams", true, "BOOLEAN"));
    parameters.push(intentRecord("fallback", intent.fallback, "ENUM"));
    for (const weight of intent.attributeWeights) parameters.push(intentRecord(`attributeWeight.${weight.semantic}`, weight.weight, "WEIGHT"));
  }

  findings.push(...out.distinguishability.findings);
  for (const family of families) for (const check of family.monotonicity) if (!check.holds) findings.push(`MONOTONICITY_VIOLATION: ${check.family} ${check.axis} ${check.fixed}: ${check.violation ?? ""}`);
  parameters.push(...(extras.extraParameters ?? []));
  findings.push(...(extras.extraFindings ?? []));

  const stages: DStageDigest[] = (Object.entries(out.rows) as [string, readonly DCandidateRow[]][]).sort(([a], [b]) => a.localeCompare(b)).map(([stage, rows]) => stageDigest(stage, rows));
  const body = {
    evidenceVersion: D_EVIDENCE_VERSION,
    protocolVersion: D_PROTOCOL_VERSION,
    gridVersion: D_GRID_VERSION,
    experimentGridVersion: D_EXPERIMENT_GRID_VERSION,
    selectionRuleVersion: D_SELECTION_RULE_VERSION,
    catalogStatus: D_CATALOG_STATUS,
    selectionRuleParameters: out.params,
    amendments: D_PROTOCOL_AMENDMENTS,
    candidateGrids: {
      rasters: D_RASTER_CANDIDATES,
      rasterReference: [D_RASTER_REFERENCE],
      rasterProbeRetentions: D_RASTER_PROBE_RETENTIONS,
      retentions: D_RETENTION_CANDIDATES,
      targetError: D_TARGET_ERROR_CANDIDATES,
      positionStepDiagonalFraction: D_POSITION_STEP_DIAGONAL_FRACTION_CANDIDATES,
      normalLevels: D_NORMAL_LEVEL_CANDIDATES,
      texcoordStep: D_TEXCOORD_STEP_CANDIDATES,
      thinDistancePixels: D_THIN_DISTANCE_PIXEL_CANDIDATES,
      thinMinLostPixels: D_THIN_MIN_LOST_PIXEL_CANDIDATES,
      ratioLimits: D_RATIO_LIMIT_CANDIDATES,
      radianLimits: D_RADIAN_LIMIT_CANDIDATES,
      countRateLimits: D_COUNT_RATE_LIMIT_CANDIDATES,
      thinCountLimits: D_THIN_COUNT_LIMIT_CANDIDATES,
    },
    fixtures: out.facts,
    stages,
    families,
    intent: out.chainA.intent,
    thin: out.thin,
    controls: out.gate.controls,
    distinguishability: out.distinguishability,
    parameters,
    findings: [...new Set(findings)],
    sensitivity: extras.sensitivity ?? null,
    execution: extras.execution ?? null,
    budgetIndependence: extras.budgetIndependence ?? null,
    scaleRiskCalibration: extras.scaleRiskCalibration ?? null,
    heavyAdmissionSubsetSemantics: extras.heavyAdmissionSubsetSemantics ?? null,
    informationBudgetEvidenceCoverage: extras.informationBudgetEvidenceCoverage ?? null,
  };
  return { ...body, logicalDigest: digestOf(body) };
}
