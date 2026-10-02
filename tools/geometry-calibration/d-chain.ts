/**
 * RSP-6G-D: the PURE derivation chain.
 *
 * Experiments (`d-experiments.ts`) are parameterized by earlier selections (E1b by the rasters, E2c by the final retentions, E3 by the final shape, ...). To
 * keep the chain re-derivable from the recorded rows alone, every link is a pure function in this module; the pipeline (`d-pipeline.ts`) calls the same
 * functions to plan the next experiment, and the evidence builder (`d-evidence.ts`) calls them again over the stored rows. No clock, file or state here.
 */
import type { DCandidateRow } from "./d-measure-core.ts";
import {
  D_MEASURED_PRECISION_LEVELS,
  D_MEASURED_RELEVANCES,
  D_MEASURED_ROLES,
  D_RADIAN_LIMIT_CANDIDATES,
  D_RASTER_CANDIDATES,
  D_TARGET_ERROR_CANDIDATES,
  D_TIERS,
  type DCalibrationStatus,
  type DMeasuredPrecisionLevel,
  type DMeasuredRelevance,
  type DMeasuredRole,
  type DSelectionRuleParameters,
  type DTier,
} from "./d-protocol.ts";
import { assembleTierRelevanceTable, dCellKey, type DAssembled, type DFinalCell, type DRawCell } from "./d-derive.ts";
import {
  buildPixelTable,
  ceilToGrid,
  selectIntent,
  selectRasters,
  selectRetentionCells,
  selectTargetErrorCells,
  type DFixtureFacts,
  type DIntentSelection,
  type DRasterSelection,
  type DRetentionSelection,
  type DTargetErrorCell,
  type DTargetErrorInputCell,
  type PixelTable,
} from "./d-selection.ts";
import {
  classifyControls,
  controlFindingsOf,
  D_GATE_LIMIT_KINDS,
  selectGateLimits,
  selectThinPolicy,
  type DDamagingControlVerdict,
  type DGateLimitCell,
  type DGateLimitKind,
  type DGateLimitSelection,
  type DThinSelection,
} from "./d-selection-gates.ts";
import { D_PRECISION_FAMILIES, selectPrecisionCells, type DPrecisionFamily, type DPrecisionSelection } from "./d-selection-precision.ts";
import type { DE3Cell } from "./d-experiments.ts";
import { D_DEFAULT_INTENT_ID, D_INTENT_CANDIDATES } from "./d-protocol.ts";

// ---------------------------------------------------------------------------
// Chain A: rasters, retention, intent
// ---------------------------------------------------------------------------

export interface DChainA {
  readonly rasters: DRasterSelection;
  /** Final raster per relevance (after the closer-never-coarser closure). */
  readonly rasterFinal: Readonly<Record<DMeasuredRelevance, number>>;
  readonly rasterNotes: readonly string[];
  readonly pixelTable: PixelTable;
  readonly retentionRaw: DRetentionSelection;
  readonly retention: DAssembled;
  readonly intent: DIntentSelection;
  readonly findings: readonly string[];
}

/** Final rasters: the selected value per relevance, or the largest candidate when none converged; then closeView >= midView >= distant (the rig rule). */
export function finalizeRasters(selection: DRasterSelection): { readonly rasterFinal: Record<DMeasuredRelevance, number>; readonly notes: readonly string[] } {
  const notes: string[] = [];
  const largest = Math.max(...D_RASTER_CANDIDATES);
  const value = (relevance: DMeasuredRelevance): number => {
    const selected = selection.selectedByRelevance[relevance];
    if (selected === null) {
      notes.push(`${relevance}: no tested raster converged; the largest candidate ${String(largest)} is used with INSUFFICIENT_EVIDENCE`);
      return largest;
    }
    return selected;
  };
  const distant = value("DISTANT");
  const midRaw = value("MID_VIEW");
  const closeRaw = value("CLOSE_VIEW");
  const mid = Math.max(midRaw, distant);
  const close = Math.max(closeRaw, mid);
  if (mid !== midRaw) notes.push(`MID_VIEW raster raised ${String(midRaw)} -> ${String(mid)} (a closer view never uses a coarser raster)`);
  if (close !== closeRaw) notes.push(`CLOSE_VIEW raster raised ${String(closeRaw)} -> ${String(close)} (a closer view never uses a coarser raster)`);
  return { rasterFinal: { CLOSE_VIEW: close, MID_VIEW: mid, DISTANT: distant }, notes };
}

export function deriveChainA(input: { readonly facts: readonly DFixtureFacts[]; readonly E1: readonly DCandidateRow[]; readonly E2: readonly DCandidateRow[]; readonly E2b: readonly DCandidateRow[]; readonly params: DSelectionRuleParameters }): DChainA {
  const { facts, params } = input;
  const rasters = selectRasters({ rows: input.E1, fixtures: facts, params });
  const { rasterFinal, notes } = finalizeRasters(rasters);
  // The E2 retention rows ran at the cheapest raster; the rig's pixel size scales exactly as 1/raster, so the pixel table of the E1 rows serves every final raster.
  const pixelTable = buildPixelTable([...input.E1, ...input.E2]);
  const retentionRaw = selectRetentionCells({ rows: input.E2, fixtures: facts, rasterByRelevance: rasterFinal, pixelTable, params });
  const raw: DRawCell[] = retentionRaw.cells.map((cell) => ({ role: cell.role, tier: cell.tier, relevance: cell.relevance, selection: cell.selection }));
  const retention = assembleTierRelevanceTable({ family: "retention", raw, direction: "HIGHER_IS_MORE_CONSERVATIVE", minimumFixturesForRoleVariation: params.minimumFixturesForRoleVariation, closeOverRelevance: true, closeOverTier: true, closure: "TOWARD_CONSERVATIVE" });
  const intent = selectIntent({ rows: input.E2b, fixtures: facts, defaultIntentId: D_DEFAULT_INTENT_ID, intentIds: D_INTENT_CANDIDATES.map((entry) => entry.intentId), params });
  return { rasters, rasterFinal, rasterNotes: notes, pixelTable, retentionRaw, retention, intent, findings: [...rasters.findings, ...retentionRaw.findings, ...retention.findings] };
}

/** The measured (role, tier, relevance) cells at their FINAL retention, for E2c / E3 planning. Cells without a final retention are skipped (reported by the assembler). */
export function finalRetentionCells(chain: Pick<DChainA, "retention" | "rasterFinal">): readonly DTargetErrorInputCell[] {
  const cells: DTargetErrorInputCell[] = [];
  for (const role of D_MEASURED_ROLES) {
    for (const tier of D_TIERS) {
      for (const relevance of D_MEASURED_RELEVANCES) {
        const cell = chain.retention.cells.get(`${role}|${tier}|${relevance}`);
        if (cell === undefined || cell.value === null) continue;
        cells.push({ role, tier, relevance, raster: chain.rasterFinal[relevance], retention: cell.value });
      }
    }
  }
  return cells;
}

// ---------------------------------------------------------------------------
// Chain B: thin policy, targetError
// ---------------------------------------------------------------------------

export function deriveThin(input: { readonly E1b: readonly DCandidateRow[]; readonly noiseFixtureIds: readonly string[]; readonly signalFixtureIds: readonly string[]; readonly params: DSelectionRuleParameters }): DThinSelection {
  return selectThinPolicy({ rows: input.E1b, noiseFixtureIds: input.noiseFixtureIds, signalFixtureIds: input.signalFixtureIds, params: input.params });
}

export interface DTargetErrorChain {
  readonly raw: readonly DTargetErrorCell[];
  readonly assembled: DAssembled;
}

export function deriveTargetError(input: { readonly chainA: DChainA; readonly facts: readonly DFixtureFacts[]; readonly E2c: readonly DCandidateRow[]; readonly params: DSelectionRuleParameters }): DTargetErrorChain {
  const cells = finalRetentionCells(input.chainA);
  const raw = selectTargetErrorCells({ rows: input.E2c, fixtures: input.facts, cells, targetErrorCandidates: D_TARGET_ERROR_CANDIDATES, pixelTable: input.chainA.pixelTable, params: input.params });
  const assembled = assembleTierRelevanceTable({
    family: "targetError",
    raw: raw.map((cell) => ({ role: cell.role, tier: cell.tier, relevance: cell.relevance, selection: cell.selection })),
    direction: "LOWER_IS_MORE_CONSERVATIVE",
    minimumFixturesForRoleVariation: 0,
    closeOverRelevance: true,
    closeOverTier: true,
    closure: "TOWARD_CONSERVATIVE",
  });
  return { raw, assembled };
}

// ---------------------------------------------------------------------------
// Chain C: gate limits
// ---------------------------------------------------------------------------

export function planE3Cells(input: { readonly chainA: DChainA; readonly targetError: DTargetErrorChain }): readonly DE3Cell[] {
  const cells: DE3Cell[] = [];
  for (const base of finalRetentionCells(input.chainA)) {
    const targetError = input.targetError.assembled.cells.get(`${base.role}|${base.tier}|${base.relevance}`)?.value ?? 1;
    cells.push({ role: base.role, tier: base.tier, relevance: base.relevance, retention: base.retention, targetError });
  }
  return cells;
}

export interface DGateLimitChain {
  readonly raw: DGateLimitSelection;
  readonly assembledByKind: Readonly<Record<DGateLimitKind, DAssembled>>;
  /**
   * The damaging controls classified against the FINAL limits (the ones the catalog carries after monotonicity closure and borrowing), each with its
   * verdict at the raw selection alongside: a closure that loosens a limit past a damaging control is visible here and in `controlFindings`.
   */
  readonly controls: readonly DDamagingControlVerdict[];
  readonly controlFindings: readonly string[];
}

export function deriveGateLimits(input: { readonly facts: readonly DFixtureFacts[]; readonly E3: readonly DCandidateRow[]; readonly params: DSelectionRuleParameters }): DGateLimitChain {
  const raw = selectGateLimits({ rows: input.E3, fixtures: input.facts, params: input.params });
  const assembledByKind = {} as Record<DGateLimitKind, DAssembled>;
  for (const kind of D_GATE_LIMIT_KINDS) {
    assembledByKind[kind] = assembleTierRelevanceTable({
      family: `gateLimit.${kind}`,
      raw: raw.cells.filter((cell) => cell.kind === kind).map((cell) => ({ role: cell.role, tier: cell.tier, relevance: cell.relevance, selection: cell.selection })),
      direction: "LOWER_IS_MORE_CONSERVATIVE",
      minimumFixturesForRoleVariation: input.params.minimumFixturesForRoleVariation,
      closeOverRelevance: true,
      closeOverTier: true,
      closure: "COVER_BENIGN",
      // A gate limit must be a finite number wherever the gate runs: a role no fixture could measure borrows the most conservative measured limit (INSUFFICIENT_EVIDENCE).
      borrowing: "BINDABLE_THEN_WEAK_DONORS",
    });
  }
  // The damaging controls are verified against the limits the catalog actually carries (closure may raise a limit past a raw selection), not the raw ones.
  const finalCells: DGateLimitCell[] = raw.cells.map((cell) => {
    const assembled = assembledByKind[cell.kind].cells.get(dCellKey(cell.role, cell.tier, cell.relevance));
    return { ...cell, selection: { ...cell.selection, selectedValue: assembled === undefined ? null : assembled.value } };
  });
  const controls = classifyControls({ rows: input.E3, fixtures: input.facts, cells: finalCells, rawCells: raw.cells, params: input.params });
  return { raw, assembledByKind, controls, controlFindings: controlFindingsOf(controls) };
}

// ---------------------------------------------------------------------------
// Chain D: precision
// ---------------------------------------------------------------------------

/** Precision levels ride the TIER axis of the shared assembler (High <-> Conservative, Medium <-> Balanced, Coarse <-> Aggressive): the finest level is the most conservative. */
export const PRECISION_LEVEL_AS_TIER: Readonly<Record<DMeasuredPrecisionLevel, DTier>> = { PRECISION_HIGH: "Conservative", PRECISION_MEDIUM: "Balanced", PRECISION_COARSE: "Aggressive" };
export const TIER_AS_PRECISION_LEVEL: Readonly<Record<DTier, DMeasuredPrecisionLevel>> = { Conservative: "PRECISION_HIGH", Balanced: "PRECISION_MEDIUM", Aggressive: "PRECISION_COARSE" };

export interface DPrecisionChain {
  readonly raw: DPrecisionSelection;
  readonly assembledByFamily: Readonly<Record<DPrecisionFamily, DAssembled>>;
  /** Attribute gate limits derived from the selected values' benign measures (NORMAL deviation in radians; introduced UV degeneracy as a count). */
  readonly normalDeviationLimits: readonly DAttributeLimit[];
  readonly uvDegeneracyLimits: readonly DAttributeLimit[];
  /**
   * The same two limit families as COMPLETE tables: the measured roles' and relevances' cells plus the UNSPECIFIED role / relevance entries (the componentwise most
   * conservative = lowest limit of the measured entries, so uncertainty never loosens), with monotonicity closure over the level and relevance axes. The resolver
   * asks for an entry for every role and relevance whenever the attribute is quantized, UNSPECIFIED included.
   */
  readonly normalDeviationAssembled: DAssembled;
  readonly uvDegeneracyAssembled: DAssembled;
}

export interface DAttributeLimit {
  readonly role: DMeasuredRole;
  readonly level: DMeasuredPrecisionLevel;
  readonly relevance: DMeasuredRelevance;
  readonly selectedValue: number | null;
  readonly benignMax: number | null;
  readonly limit: number | null;
  readonly status: DCalibrationStatus;
  /** The fixtures of the role whose measurements at the selected value the limit covers (empty when the attribute is not quantized at this cell). */
  readonly fixtureIds: readonly string[];
  readonly note: string;
}

/** Wraps an attribute limit as a raw selection so the shared assembler can derive its UNSPECIFIED entries, closure and proofs. */
export function attributeLimitAsRawCell(limit: DAttributeLimit): DRawCell {
  return {
    role: limit.role,
    tier: PRECISION_LEVEL_AS_TIER[limit.level],
    relevance: limit.relevance,
    selection: { selectedValue: limit.limit, status: limit.status, table: [], applicableFixtureIds: limit.fixtureIds, nonApplicable: [], bindingFixtureIds: [], headroom: null, limitation: limit.note },
  };
}

const DIRECTION_BY_FAMILY: Readonly<Record<DPrecisionFamily, "HIGHER_IS_MORE_CONSERVATIVE" | "LOWER_IS_MORE_CONSERVATIVE">> = {
  POSITION: "LOWER_IS_MORE_CONSERVATIVE",
  NORMAL: "HIGHER_IS_MORE_CONSERVATIVE",
  TEXCOORD: "LOWER_IS_MORE_CONSERVATIVE",
};

export function derivePrecision(input: {
  readonly facts: readonly DFixtureFacts[];
  readonly E4: readonly DCandidateRow[];
  readonly rasterFinal: Readonly<Record<DMeasuredRelevance, number>>;
  readonly pixelTable: PixelTable;
  readonly candidates: Readonly<Record<DPrecisionFamily, readonly number[]>>;
  readonly params: DSelectionRuleParameters;
}): DPrecisionChain {
  const raw = selectPrecisionCells({ rows: input.E4, fixtures: input.facts, rasterByRelevance: input.rasterFinal, pixelTable: input.pixelTable, params: input.params, candidates: input.candidates });
  const assembledByFamily = {} as Record<DPrecisionFamily, DAssembled>;
  for (const family of D_PRECISION_FAMILIES) {
    assembledByFamily[family] = assembleTierRelevanceTable({
      family: `precision.${family}`,
      raw: raw.cells.filter((cell) => cell.family === family).map((cell) => ({ role: cell.role, tier: PRECISION_LEVEL_AS_TIER[cell.level], relevance: cell.relevance, selection: cell.selection })),
      direction: DIRECTION_BY_FAMILY[family],
      minimumFixturesForRoleVariation: input.params.minimumFixturesForRoleVariation,
      closeOverRelevance: true,
      closeOverTier: true,
      closure: "TOWARD_CONSERVATIVE",
      // NONE (do not quantize) is the finest, most conservative state: another role's step never replaces it, closure never coarsens it, UNSPECIFIED inherits it.
      nullMeaning: "MOST_CONSERVATIVE",
    });
  }
  const normalDeviationLimits: DAttributeLimit[] = [];
  const uvDegeneracyLimits: DAttributeLimit[] = [];
  for (const role of D_MEASURED_ROLES) {
    for (const relevance of D_MEASURED_RELEVANCES) {
      for (const level of D_MEASURED_PRECISION_LEVELS) {
        const tier = PRECISION_LEVEL_AS_TIER[level];
        const normalCell = assembledByFamily.NORMAL.cells.get(`${role}|${tier}|${relevance}`);
        const uvCell = assembledByFamily.TEXCOORD.cells.get(`${role}|${tier}|${relevance}`);
        const normalFinal = normalCell?.value ?? null;
        const uvFinal = uvCell?.value ?? null;
        const roleFixtures = new Set(input.facts.filter((fixture) => fixture.role === role).map((fixture) => fixture.id));
        const rowsAt = (family: "normal" | "texcoord", value: number): DCandidateRow[] => input.E4.filter((row) => roleFixtures.has(row.fixtureId) && row.spec.specId === `e4/${family}/${String(value)}`);
        /** No limit applies where the attribute is not quantized: the cell carries the precision cell's own non-number status (a NONE with evidence stays NONE_WITH_EVIDENCE). */
        const notQuantizedStatus = (cell: DFinalCell | undefined): DCalibrationStatus => (cell === undefined || cell.status === "CALIBRATED" ? "NONE_WITH_EVIDENCE" : cell.status);
        if (normalFinal === null) {
          normalDeviationLimits.push({ role, level, relevance, selectedValue: null, benignMax: null, limit: null, status: notQuantizedStatus(normalCell), fixtureIds: [], note: "the NORMAL precision is NONE at this cell: the attribute is not quantized, so no deviation limit applies" });
        } else {
          const rows = rowsAt("normal", normalFinal).filter((row) => typeof row.attribute?.normalMaxAngularDeviationRadians === "number");
          const measures = rows.map((row) => row.attribute?.normalMaxAngularDeviationRadians).filter((value): value is number => typeof value === "number");
          const benignMax = measures.length === 0 ? null : Math.max(...measures);
          const limit = benignMax === null ? null : ceilToGrid(benignMax, D_RADIAN_LIMIT_CANDIDATES);
          const fixtureIds = [...new Set(rows.map((row) => row.fixtureId))].sort();
          normalDeviationLimits.push({ role, level, relevance, selectedValue: normalFinal, benignMax, limit, status: limit === null ? "INSUFFICIENT_EVIDENCE" : "CALIBRATED", fixtureIds, note: benignMax === null ? "no benign measurement at the selected NORMAL precision value" : `benign maximum ${String(benignMax)} rad at the selected value ${String(normalFinal)}` });
        }
        if (uvFinal === null) {
          uvDegeneracyLimits.push({ role, level, relevance, selectedValue: null, benignMax: null, limit: null, status: notQuantizedStatus(uvCell), fixtureIds: [], note: "the TEXCOORD precision is NONE at this cell: the attribute is not quantized, so no introduced-degeneracy limit applies" });
        } else {
          const rows = rowsAt("texcoord", uvFinal).filter((row) => typeof row.attribute?.texcoordIntroducedDegenerateTriangleCount === "number");
          const measures = rows.map((row) => row.attribute?.texcoordIntroducedDegenerateTriangleCount).filter((value): value is number => typeof value === "number");
          const benignMax = measures.length === 0 ? null : Math.max(...measures);
          const fixtureIds = [...new Set(rows.map((row) => row.fixtureId))].sort();
          uvDegeneracyLimits.push({ role, level, relevance, selectedValue: uvFinal, benignMax, limit: benignMax, status: benignMax === null ? "INSUFFICIENT_EVIDENCE" : "CALIBRATED", fixtureIds, note: benignMax === null ? "no benign measurement at the selected TEXCOORD precision value" : `benign maximum ${String(benignMax)} introduced degenerate triangle(s) at the selected value ${String(uvFinal)}` });
        }
      }
    }
  }
  // The limit tables are completed with their UNSPECIFIED role / relevance entries by the shared assembler. No borrowing (an empty cell means "the attribute is not
  // quantized here") and no closure over empty cells; the proofs over the final cells report whether the level / relevance axes are monotone.
  const completeLimits = (family: string, limits: readonly DAttributeLimit[]): DAssembled =>
    assembleTierRelevanceTable({ family, raw: limits.map(attributeLimitAsRawCell), direction: "LOWER_IS_MORE_CONSERVATIVE", minimumFixturesForRoleVariation: 0, closeOverRelevance: false, closeOverTier: false, closure: "COVER_BENIGN", borrowing: "NONE" });
  return {
    raw,
    assembledByFamily,
    normalDeviationLimits,
    uvDegeneracyLimits,
    normalDeviationAssembled: completeLimits("gateLimit.NORMAL_QUANTIZATION_DEVIATION", normalDeviationLimits),
    uvDegeneracyAssembled: completeLimits("gateLimit.INTRODUCED_UV_DEGENERACY", uvDegeneracyLimits),
  };
}
