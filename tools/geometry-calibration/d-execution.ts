/**
 * RSP-6G-D (D8): PURE derivation of the EXECUTION-side evidence and catalog records from RECORDED heavy-ladder evidence and the calibration rows.
 *
 * What this module decides (everything the heavy ladder and the calibration rows can prove, nothing they cannot):
 *
 *   - `admission.<bound>`            the five heavy-source admission bounds: each is the largest rung that actually completed `OK` within the product job
 *                                    timeouts (`deriveAdmissionBoundValues`); nothing above it is claimed; a bound nothing supports is `null` with
 *                                    `INSUFFICIENT_EVIDENCE`, which makes the admission policy fail closed.
 *   - `execution.deepAnalysis*`      the two deep-analysis triangle budgets (the values labelled PROVISIONAL before RSP-6G-D). A budget is a SAFETY CEILING:
 *                                    calibration never raises it. It is retained (`UNCHANGED_FROM_EXISTING_WITH_EVIDENCE`) when a rung with FULL deep
 *                                    evidence at or above its value completed `OK` within the product timeouts; otherwise it is lowered to the largest
 *                                    declared lower candidate that such a rung supports (`CALIBRATED`); with no such rung it is carried and marked
 *                                    `INSUFFICIENT_EVIDENCE` (never silently kept as if proven).
 *   - `execution.jobTimeoutMs.*`     the product job timeouts: retained when an `OK` rung's observed stage time, times the declared headroom, fits.
 *   - `execution.preservationRaster` the raster budget a caller must supply so a calibrated rig fits: derived from the calibrated raster edges and the
 *                                    rig's view count (a deterministic formula, never a free number).
 *   - `execution.budgetProfile.*`    the count-proportional budget profile under which every calibration measurement completed: retained when no
 *                                    measurement row ended in a RESOURCE_LIMIT.
 *
 * The heavy evidence is an INPUT (a recorded artifact), so the logical result is reproducible: timings and peak-memory figures never enter the logical
 * projection (`heavyLogicalProjection`); only statuses, realized sizes, evidence completeness and the product-timeout-fit verdicts do.
 *
 * Pure: no clock, file, environment, process or random source.
 */
import { sha256OfCanonicalJson } from "./canonical-json.ts";
import type { DParameterRecord, DParamValue } from "./d-evidence.ts";
import { D_HEAVY_PER_PRIMITIVE_RUNGS, D_HEAVY_SOURCE_TOTAL_RUNGS, D_HEAVY_TIMEOUT_HEADROOM_FACTOR, type DAdmissionBoundValues, type DDeepAnalysisBudgets, type DHeavyFitStage, type DHeavyProductTimeouts, type DHeavyRungResult, type DHeavySummary } from "./d-heavy-mechanics.ts";
import type { DCandidateRow } from "./d-measure-core.ts";
import { D_SELECTION_RULE_VERSION, parameterId, type DCalibrationStatus } from "./d-protocol.ts";

export const D_EXECUTION_VERSION = "rsp6gd.executionEvidence.v1" as const;
export const D_ADMISSION_BOUND_NAMES = ["maxSourceBytes", "fullEvidenceMaxSourceTriangles", "fullEvidenceMaxPrimitiveTriangles", "reducedEvidenceMaxSourceTriangles", "reducedEvidenceMaxPrimitiveTriangles"] as const;
export type DAdmissionBoundName = (typeof D_ADMISSION_BOUND_NAMES)[number];

/** The recorded heavy evidence the derivation reads (a structural subset of `DHeavyEvidence`, so a test can build it without the runner). */
export interface DExecutionHeavyRecord {
  readonly version: string;
  readonly childConfig: { readonly rasterEdge: number; readonly deepPerPrimitive: number; readonly deepCumulative: number };
  readonly perPrimitive: { readonly results: readonly DHeavyRungResult[]; readonly summary: DHeavySummary };
  readonly sourceTotal: { readonly results: readonly DHeavyRungResult[]; readonly summary: DHeavySummary };
  readonly deepProbes: { readonly results: readonly DHeavyRungResult[]; readonly summary: DHeavySummary };
  readonly admissionBounds: DAdmissionBoundValues;
}

export type DRasterRelevanceKey = "CLOSE_VIEW" | "MID_VIEW" | "DISTANT" | "UNSPECIFIED";

export interface DExecutionInput {
  /** The recorded heavy evidence, or `null` when no heavy run exists (every heavy-derived record is then `INSUFFICIENT_EVIDENCE`). */
  readonly heavy: DExecutionHeavyRecord | null;
  /** The product's current job timeouts and deep-analysis budgets, READ from the built packages by the caller. */
  readonly productTimeouts: DHeavyProductTimeouts;
  readonly productDeepAnalysis: DDeepAnalysisBudgets;
  /** The calibrated rig raster edge per relevance (D3) and the status of each. */
  readonly rasterFinal: Readonly<Record<DRasterRelevanceKey, number>>;
  readonly rasterStatus: Readonly<Record<DRasterRelevanceKey, DCalibrationStatus>>;
  /** The view count of the governed rig (read from the built geometry package). */
  readonly referenceViewCount: number;
  /** The count-proportional budget profile the calibration rows ran under (`budgets.ts`). */
  readonly budgetProfile: { readonly countFactor: number; readonly attributeScalarsPerVertex: number };
  readonly rowsByStage: Readonly<Record<string, readonly DCandidateRow[]>>;
}

export interface DBudgetCandidateEvidence {
  readonly candidate: number;
  readonly supported: boolean;
  /** Rungs with FULL deep evidence that completed OK within the product timeouts and whose realized size reaches the candidate. */
  readonly supportingRungIds: readonly string[];
}

export interface DDeepBudgetDecision {
  readonly productValue: number;
  readonly emittedValue: number;
  readonly selectedCandidate: number | null;
  readonly status: DCalibrationStatus;
  readonly candidates: readonly DBudgetCandidateEvidence[];
  readonly supportingRungIds: readonly string[];
  readonly bindingRungIds: readonly string[];
  readonly limitation: string | null;
}

export interface DTimeoutDecision {
  readonly stage: DHeavyFitStage;
  readonly productTimeoutMs: number;
  readonly headroomFactor: number;
  readonly emittedValue: number;
  readonly status: DCalibrationStatus;
  readonly fittingRungIds: readonly string[];
  readonly bindingRungIds: readonly string[];
  readonly limitation: string | null;
}

export interface DExecutionBlock {
  readonly version: typeof D_EXECUTION_VERSION;
  readonly heavyVersion: string | null;
  /** Digest of the timing-free projection of the heavy evidence (`null` when there is none). */
  readonly heavyLogicalDigest: string | null;
  readonly heavyProjection: unknown;
  readonly deepAnalysis: { readonly perPrimitive: DDeepBudgetDecision; readonly cumulativePerSource: DDeepBudgetDecision };
  readonly jobTimeouts: readonly DTimeoutDecision[];
  readonly admission: {
    /** The bounds exactly as the heavy ladder observed them (the largest rung that completed OK). */
    readonly bounds: DAdmissionBoundValues | null;
    readonly statusByBound: Readonly<Record<DAdmissionBoundName, DCalibrationStatus>>;
    /**
     * The bounds the catalog emits: the observed bounds, except that a per-primitive bound is capped at the calibrated per-primitive deep-analysis budget
     * (the product refuses to prepare a primitive above that budget, so the admission policy must never say PROCESS for one).
     */
    readonly effectiveBounds: Readonly<Record<DAdmissionBoundName, number | null>>;
    readonly cappedByDeepBudget: readonly DAdmissionBoundName[];
  };
  readonly preservationRaster: { readonly maxEdge: number; readonly maxReferenceViewCount: number; readonly maxTotalPixels: number; readonly status: DCalibrationStatus; readonly limitation: string | null };
  readonly budgetProfile: { readonly countFactor: number; readonly attributeScalarsPerVertex: number; readonly resourceLimitRowCountByStage: Readonly<Record<string, number>>; readonly status: DCalibrationStatus; readonly limitation: string | null };
  readonly rule: string;
}

export interface DExecutionDerivation {
  readonly block: DExecutionBlock;
  readonly parameters: readonly DParameterRecord[];
  readonly findings: readonly string[];
}

export const D_EXECUTION_RULE_TEXT =
  "a safety ceiling is never raised by calibration: an existing deep-analysis budget is retained when a rung with FULL deep evidence at or above its value completed OK within the product job timeouts (headroom x4), otherwise lowered to the largest declared lower candidate so supported, otherwise carried as INSUFFICIENT_EVIDENCE; an admission bound is the largest rung that actually completed OK within the product job timeouts (nothing extrapolated)";
const executionRule = (): string => `${D_SELECTION_RULE_VERSION}#executionBudget`;

// ---------------------------------------------------------------------------
// Heavy evidence, timing-free
// ---------------------------------------------------------------------------

/** A rung that supports a bound: it completed OK and (when the run carried product timeouts) fit them with the declared headroom. */
function supports(result: DHeavyRungResult): boolean {
  return result.status === "OK" && result.observation !== null && result.timeoutFit?.fits !== false;
}

function rungProjection(result: DHeavyRungResult): unknown {
  return {
    rungId: result.plan.rungId,
    progression: result.plan.progression,
    primitiveCount: result.plan.primitiveCount,
    nominalTrianglesPerPrimitive: result.plan.nominalTrianglesPerPrimitive,
    status: result.status,
    realizedTrianglesPerPrimitive: result.observation?.realizedTrianglesPerPrimitive ?? null,
    realizedTotalTriangles: result.observation?.realizedTotalTriangles ?? null,
    sourceBytes: result.observation?.sourceBytes ?? null,
    evidenceCompleteness: result.observation?.evidenceCompleteness ?? null,
    fitsProductTimeouts: result.timeoutFit === null || result.timeoutFit === undefined ? null : result.timeoutFit.fits,
    fitByStage: result.timeoutFit === null || result.timeoutFit === undefined ? null : result.timeoutFit.stages.map((stage) => ({ stage: stage.stage, observed: stage.observedMs !== null, fits: stage.fits })),
  };
}

/** The logical (reproducible) projection of the heavy evidence: statuses, realized sizes and verdicts; NEVER a timing or a memory peak. */
export function heavyLogicalProjection(heavy: DExecutionHeavyRecord): unknown {
  return {
    version: heavy.version,
    childConfig: heavy.childConfig,
    perPrimitive: heavy.perPrimitive.results.map(rungProjection),
    sourceTotal: heavy.sourceTotal.results.map(rungProjection),
    deepProbes: heavy.deepProbes.results.map(rungProjection),
    admissionBounds: heavy.admissionBounds,
  };
}

// ---------------------------------------------------------------------------
// Deep-analysis budgets
// ---------------------------------------------------------------------------

function uniqueDescending(values: readonly number[]): number[] {
  return [...new Set(values)].sort((a, b) => b - a);
}

function decideDeepBudget(input: {
  readonly productValue: number;
  readonly declaredCandidates: readonly number[];
  readonly results: readonly DHeavyRungResult[];
  readonly realizedOf: (result: DHeavyRungResult) => number | null;
  readonly unit: string;
}): DDeepBudgetDecision {
  const candidates = uniqueDescending([...input.declaredCandidates.filter((value) => value <= input.productValue), input.productValue]);
  const evidence: DBudgetCandidateEvidence[] = candidates.map((candidate) => {
    const supporting = input.results.filter((result) => supports(result) && result.observation?.evidenceCompleteness === "FULL" && (input.realizedOf(result) ?? -1) >= candidate).map((result) => result.plan.rungId);
    return { candidate, supported: supporting.length > 0, supportingRungIds: supporting.sort() };
  });
  const chosen = evidence.find((entry) => entry.supported);
  const ascending = [...evidence].sort((a, b) => a.candidate - b.candidate);
  if (chosen === undefined) {
    return {
      productValue: input.productValue,
      emittedValue: input.productValue,
      selectedCandidate: null,
      status: "INSUFFICIENT_EVIDENCE",
      candidates: ascending,
      supportingRungIds: [],
      bindingRungIds: [],
      limitation: `no rung with FULL deep evidence that completed OK within the product timeouts reaches even the smallest declared candidate (${String(Math.min(...candidates))} ${input.unit}); the existing value is carried unchanged and is NOT proven`,
    };
  }
  const retained = chosen.candidate === input.productValue;
  // The binding rung is the one with the SMALLEST realized size that still reaches the chosen candidate (the cheapest proof of it).
  const bySize = input.results
    .filter((result) => chosen.supportingRungIds.includes(result.plan.rungId))
    .sort((a, b) => (input.realizedOf(a) ?? Infinity) - (input.realizedOf(b) ?? Infinity));
  const binding = bySize[0];
  return {
    productValue: input.productValue,
    emittedValue: chosen.candidate,
    selectedCandidate: chosen.candidate,
    status: retained ? "UNCHANGED_FROM_EXISTING_WITH_EVIDENCE" : "CALIBRATED",
    candidates: ascending,
    supportingRungIds: chosen.supportingRungIds,
    bindingRungIds: binding === undefined ? [] : [binding.plan.rungId],
    limitation: retained ? null : `the existing value ${String(input.productValue)} ${input.unit} is NOT proven safe by any rung (FULL evidence, OK, within the product timeouts); lowered to the largest declared candidate a rung supports`,
  };
}

// ---------------------------------------------------------------------------
// Job timeouts
// ---------------------------------------------------------------------------

const TIMEOUT_STAGES: readonly { readonly stage: DHeavyFitStage; readonly name: "inspection" | "preparation" | "candidate"; readonly key: keyof DHeavyProductTimeouts }[] = [
  { stage: "inspect", name: "inspection", key: "inspectionMs" },
  { stage: "prepare", name: "preparation", key: "preparationMs" },
  { stage: "ladderSpecMax", name: "candidate", key: "candidateMs" },
];

function decideTimeout(input: { readonly stage: DHeavyFitStage; readonly productTimeoutMs: number; readonly results: readonly DHeavyRungResult[] }): DTimeoutDecision {
  const okRungs = input.results.filter((result) => result.status === "OK" && result.observation !== null);
  const stageOf = (result: DHeavyRungResult) => result.timeoutFit?.stages.find((entry) => entry.stage === input.stage);
  const fitting = okRungs.filter((result) => stageOf(result)?.fits === true);
  const observed = (result: DHeavyRungResult): boolean => {
    const entry = stageOf(result);
    return entry !== undefined && entry.observedMs !== null;
  };
  const observedButNeverFit = fitting.length === 0 && okRungs.some(observed);
  const bySize = [...fitting].sort((a, b) => (b.observation?.realizedTotalTriangles ?? 0) - (a.observation?.realizedTotalTriangles ?? 0));
  const status: DCalibrationStatus = fitting.length > 0 ? "UNCHANGED_FROM_EXISTING_WITH_EVIDENCE" : observedButNeverFit ? "REVIEW_REQUIRED" : "INSUFFICIENT_EVIDENCE";
  return {
    stage: input.stage,
    productTimeoutMs: input.productTimeoutMs,
    headroomFactor: D_HEAVY_TIMEOUT_HEADROOM_FACTOR,
    emittedValue: input.productTimeoutMs,
    status,
    fittingRungIds: fitting.map((result) => result.plan.rungId).sort(),
    bindingRungIds: bySize[0] === undefined ? [] : [bySize[0].plan.rungId],
    limitation:
      status === "UNCHANGED_FROM_EXISTING_WITH_EVIDENCE"
        ? null
        : status === "REVIEW_REQUIRED"
          ? "the stage was observed on OK rungs but never fit the product timeout with the declared headroom, even on the smallest rung: the existing timeout needs review"
          : "no OK rung observed this stage against the product timeouts: the existing timeout is carried and is NOT proven",
  };
}

// ---------------------------------------------------------------------------
// Calibration-row evidence
// ---------------------------------------------------------------------------

function isResourceLimitRow(row: DCandidateRow): boolean {
  const text = [row.candidateKind, row.runState, row.jobState, row.gate?.outcomeKind ?? ""].join("|");
  return /RESOURCE_LIMIT/i.test(text);
}

// ---------------------------------------------------------------------------
// The derivation
// ---------------------------------------------------------------------------

export function deriveExecutionEvidence(input: DExecutionInput): DExecutionDerivation {
  const findings: string[] = [];
  const heavy = input.heavy;
  const projection = heavy === null ? null : heavyLogicalProjection(heavy);
  const heavyDigest = projection === null ? null : sha256OfCanonicalJson(projection);
  const allResults: readonly DHeavyRungResult[] = heavy === null ? [] : [...heavy.perPrimitive.results, ...heavy.sourceTotal.results, ...heavy.deepProbes.results];
  if (heavy === null) findings.push("HEAVY_EVIDENCE_ABSENT: no heavy-ladder evidence was recorded; every admission bound, deep-analysis budget and job timeout is INSUFFICIENT_EVIDENCE");

  // --- deep-analysis budgets ---
  const perPrimitive = decideDeepBudget({
    productValue: input.productDeepAnalysis.perPrimitive,
    declaredCandidates: D_HEAVY_PER_PRIMITIVE_RUNGS.map((plan) => plan.nominalTrianglesPerPrimitive),
    results: allResults.filter((result) => result.plan.progression === "PER_PRIMITIVE_SIZE"),
    realizedOf: (result) => result.observation?.realizedTrianglesPerPrimitive ?? null,
    unit: "triangles per primitive",
  });
  const cumulative = decideDeepBudget({
    productValue: input.productDeepAnalysis.cumulativePerSource,
    declaredCandidates: D_HEAVY_SOURCE_TOTAL_RUNGS.map((plan) => plan.nominalTotalTriangles),
    results: allResults.filter((result) => result.plan.progression === "SOURCE_TOTAL_SIZE"),
    realizedOf: (result) => result.observation?.realizedTotalTriangles ?? null,
    unit: "triangles per source",
  });
  for (const [label, decision] of [
    ["trianglesPerPrimitive", perPrimitive],
    ["cumulativeTrianglesPerSource", cumulative],
  ] as const) {
    if (decision.status === "CALIBRATED") findings.push(`DEEP_BUDGET_LOWERED: execution.deepAnalysis.${label} ${String(decision.productValue)} -> ${String(decision.emittedValue)}: the existing value was not proven safe`);
    if (decision.status === "INSUFFICIENT_EVIDENCE") findings.push(`DEEP_BUDGET_NOT_PROVEN: execution.deepAnalysis.${label} ${String(decision.productValue)} is carried but no rung proves it`);
  }

  // --- job timeouts ---
  const jobTimeouts = TIMEOUT_STAGES.map((entry) => decideTimeout({ stage: entry.stage, productTimeoutMs: input.productTimeouts[entry.key], results: allResults }));
  for (const decision of jobTimeouts) {
    if (decision.status !== "UNCHANGED_FROM_EXISTING_WITH_EVIDENCE") findings.push(`JOB_TIMEOUT_NOT_PROVEN: execution.jobTimeoutMs ${decision.stage}: ${decision.limitation ?? ""}`);
  }

  // --- admission bounds ---
  const bounds = heavy === null ? null : heavy.admissionBounds;
  const statusByBound = Object.fromEntries(D_ADMISSION_BOUND_NAMES.map((name) => [name, bounds !== null && bounds[name].value !== null ? "CALIBRATED" : "INSUFFICIENT_EVIDENCE"])) as Record<DAdmissionBoundName, DCalibrationStatus>;
  for (const name of D_ADMISSION_BOUND_NAMES) {
    if (statusByBound[name] !== "CALIBRATED") findings.push(`ADMISSION_BOUND_NOT_PROVEN: admission.${name} is null: ${bounds === null ? "no heavy evidence" : bounds[name].basis}; the admission policy fails closed on it`);
  }

  // A per-primitive bound is never above the (calibrated) per-primitive deep-analysis budget: the production preparation refuses a larger primitive.
  const effectiveBounds = Object.fromEntries(
    D_ADMISSION_BOUND_NAMES.map((name) => {
      const observed = bounds === null ? null : bounds[name].value;
      const isPrimitiveBound = name === "fullEvidenceMaxPrimitiveTriangles" || name === "reducedEvidenceMaxPrimitiveTriangles";
      return [name, observed !== null && isPrimitiveBound && observed > perPrimitive.emittedValue ? perPrimitive.emittedValue : observed];
    }),
  ) as Record<DAdmissionBoundName, number | null>;
  const cappedByDeepBudget = D_ADMISSION_BOUND_NAMES.filter((name) => bounds !== null && bounds[name].value !== null && effectiveBounds[name] !== bounds[name].value);
  for (const name of cappedByDeepBudget) findings.push(`ADMISSION_BOUND_CAPPED_BY_DEEP_BUDGET: admission.${name} observed ${String(bounds === null ? null : bounds[name].value)} -> ${String(effectiveBounds[name])}: a primitive above the per-primitive deep-analysis budget ${String(perPrimitive.emittedValue)} is refused by the production preparation`);

  // --- preservation raster budget (derived from the calibrated raster edges) ---
  const edges = (Object.values(input.rasterFinal)).filter((value) => Number.isFinite(value) && value > 0);
  const maxEdge = edges.length === 0 ? 0 : Math.max(...edges);
  const allRasterCalibrated = (Object.values(input.rasterStatus)).every((status) => status === "CALIBRATED");
  const raster: DExecutionBlock["preservationRaster"] = {
    maxEdge,
    maxReferenceViewCount: input.referenceViewCount,
    maxTotalPixels: input.referenceViewCount * maxEdge * maxEdge,
    status: edges.length === 0 ? "INSUFFICIENT_EVIDENCE" : allRasterCalibrated ? "CALIBRATED" : "INSUFFICIENT_EVIDENCE",
    limitation: edges.length === 0 ? "no calibrated raster edge exists" : allRasterCalibrated ? null : "derived from raster edges of which at least one is INSUFFICIENT_EVIDENCE (the largest tested raster); the budget is exactly as proven as its inputs",
  };

  // --- budget profile ---
  const resourceLimitRowCountByStage: Record<string, number> = {};
  for (const stage of Object.keys(input.rowsByStage).sort()) resourceLimitRowCountByStage[stage] = (input.rowsByStage[stage] ?? []).filter(isResourceLimitRow).length;
  const totalResourceLimit = Object.values(resourceLimitRowCountByStage).reduce((sum, count) => sum + count, 0);
  const totalRows = Object.values(input.rowsByStage).reduce((sum, rows) => sum + rows.length, 0);
  const profile: DExecutionBlock["budgetProfile"] = {
    countFactor: input.budgetProfile.countFactor,
    attributeScalarsPerVertex: input.budgetProfile.attributeScalarsPerVertex,
    resourceLimitRowCountByStage,
    status: totalRows === 0 ? "INSUFFICIENT_EVIDENCE" : totalResourceLimit === 0 ? "UNCHANGED_FROM_EXISTING_WITH_EVIDENCE" : "REVIEW_REQUIRED",
    limitation: totalRows === 0 ? "no calibration row was supplied" : totalResourceLimit === 0 ? null : `${String(totalResourceLimit)} calibration row(s) ended in a RESOURCE_LIMIT under this budget profile`,
  };
  if (totalResourceLimit > 0) findings.push(`BUDGET_PROFILE_RESOURCE_LIMIT_ROWS: ${String(totalResourceLimit)} calibration row(s) hit a RESOURCE_LIMIT under the count-proportional budget profile`);

  const block: DExecutionBlock = {
    version: D_EXECUTION_VERSION,
    heavyVersion: heavy === null ? null : heavy.version,
    heavyLogicalDigest: heavyDigest,
    heavyProjection: projection,
    deepAnalysis: { perPrimitive, cumulativePerSource: cumulative },
    jobTimeouts,
    admission: { bounds, statusByBound, effectiveBounds, cappedByDeepBudget },
    preservationRaster: raster,
    budgetProfile: profile,
    rule: D_EXECUTION_RULE_TEXT,
  };
  const blockDigest = sha256OfCanonicalJson(block);

  // --- catalog records ---
  const records: DParameterRecord[] = [];
  const record = (family: string, value: DParamValue, units: string, status: DCalibrationStatus, extra: { readonly derivation?: DParameterRecord["derivation"]; readonly fixtureIds?: readonly string[]; readonly bindingFixtureIds?: readonly string[]; readonly tested?: readonly number[]; readonly selected?: DParamValue; readonly limitation?: string | null }): void => {
    records.push({
      parameterId: parameterId(family),
      family,
      role: null,
      relevance: null,
      context: null,
      value,
      units,
      status,
      derivation: extra.derivation ?? "DIRECT",
      fixtureIds: extra.fixtureIds ?? [],
      bindingFixtureIds: extra.bindingFixtureIds ?? [],
      testedCandidateValues: extra.tested ?? [],
      selectedCandidate: extra.selected === undefined ? value : extra.selected,
      selectionRule: executionRule(),
      measurementDigest: blockDigest,
      limitation: extra.limitation ?? null,
    });
  };

  for (const name of D_ADMISSION_BOUND_NAMES) {
    const bound = bounds === null ? null : bounds[name];
    const observed = bound === null ? null : bound.value;
    const value = effectiveBounds[name];
    const capped = observed !== null && value !== observed;
    const supporting = allResults.filter((result) => supports(result)).map((result) => result.plan.rungId).sort();
    const tested = [...new Set((heavy === null ? [] : [...heavy.perPrimitive.results, ...heavy.sourceTotal.results]).map((result) => (name === "maxSourceBytes" ? result.observation?.sourceBytes : name.endsWith("PrimitiveTriangles") ? result.observation?.realizedTrianglesPerPrimitive : result.observation?.realizedTotalTriangles) ?? null).filter((entry): entry is number => entry !== null))].sort((a, b) => a - b);
    record(`admission.${name}`, value, name === "maxSourceBytes" ? "BYTES" : "TRIANGLES", statusByBound[name], {
      fixtureIds: value === null ? [] : supporting,
      tested,
      selected: value,
      limitation:
        bound === null
          ? "no heavy evidence"
          : value === null
            ? `${bound.basis}; the bound is not proven (null), so the admission policy fails closed on it`
            : `${bound.basis}; synthetic welded-sphere sources on the recorded host class, sequential isolated runs, nothing extrapolated above the largest completed rung${capped ? `; observed ${String(observed)}, capped at the calibrated per-primitive deep-analysis budget ${String(value)} (the production preparation refuses a larger primitive)` : ""}`,
    });
  }
  record("execution.deepAnalysisTrianglesPerPrimitive", perPrimitive.emittedValue, "TRIANGLES", perPrimitive.status, {
    fixtureIds: perPrimitive.supportingRungIds,
    bindingFixtureIds: perPrimitive.bindingRungIds,
    tested: perPrimitive.candidates.map((entry) => entry.candidate),
    selected: perPrimitive.selectedCandidate,
    limitation: perPrimitive.limitation,
  });
  record("execution.deepAnalysisCumulativeTrianglesPerSource", cumulative.emittedValue, "TRIANGLES", cumulative.status, {
    fixtureIds: cumulative.supportingRungIds,
    bindingFixtureIds: cumulative.bindingRungIds,
    tested: cumulative.candidates.map((entry) => entry.candidate),
    selected: cumulative.selectedCandidate,
    limitation: cumulative.limitation,
  });
  for (const entry of TIMEOUT_STAGES) {
    const decision = jobTimeouts.find((candidate) => candidate.stage === entry.stage);
    if (decision === undefined) continue;
    record(`execution.jobTimeoutMs.${entry.name}`, decision.emittedValue, "MILLISECONDS", decision.status, { fixtureIds: decision.fittingRungIds, bindingFixtureIds: decision.bindingRungIds, tested: [decision.productTimeoutMs], selected: decision.emittedValue, limitation: decision.limitation });
  }
  record("execution.preservationRaster.maxEdge", raster.maxEdge, "PIXELS", raster.status, { derivation: "RIG_RULE_UNSPECIFIED_MAX", tested: [], limitation: raster.limitation });
  record("execution.preservationRaster.maxReferenceViewCount", raster.maxReferenceViewCount, "VIEWS", "UNCHANGED_FROM_EXISTING_WITH_EVIDENCE", { derivation: "DIRECT", tested: [], limitation: "the governed rig has a fixed number of views; this is that count, not a calibrated choice" });
  record("execution.preservationRaster.maxTotalPixels", raster.maxTotalPixels, "PIXELS", raster.status, { derivation: "DIRECT", tested: [], limitation: raster.limitation === null ? "maxReferenceViewCount x maxEdge x maxEdge" : `maxReferenceViewCount x maxEdge x maxEdge; ${raster.limitation}` });
  record("execution.budgetProfile.countFactor", profile.countFactor, "FACTOR", profile.status, { tested: [], limitation: profile.limitation });
  record("execution.budgetProfile.attributeScalarsPerVertex", profile.attributeScalarsPerVertex, "SCALARS_PER_VERTEX", profile.status, { tested: [], limitation: profile.limitation });

  return { block, parameters: records, findings };
}
