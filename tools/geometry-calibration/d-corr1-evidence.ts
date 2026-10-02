/**
 * RSP-6G-D CORR1: the two evidence blocks that sit beside the scale probe (`d-scale-probe.ts`) -- `heavyAdmissionSubsetSemantics` (Blocker 2) and
 * `informationBudgetEvidenceCoverage` (Blocker 3).
 *
 * Both are PURE over the catalog the calibration produced (generated in memory from the evidence assembled so far, exactly like the budget-independence
 * proof), the declared cases below and the pipeline rows. They measure nothing new: the admission block RE-EVALUATES the shipped admission mechanics over the
 * accepted heavy bounds with counts-only cases (the 30M-triangle heavy ladder is NOT re-run), and the coverage block drives the real information-budget builder
 * over a declared matrix of channel states.
 *
 * Neither block is catalog numeric material: they carry no number the resolver reads and no number a recipe contains.
 */
import { geometry, intake } from "./built-packages.ts";
import type { DCandidateRow } from "./d-measure-core.ts";
import type { DPipelineOutput } from "./d-pipeline.ts";
import { D_SCALE_PROBE_CASES, D_SCALE_PROBE_VERSION } from "./d-scale-probe.ts";

// ---------------------------------------------------------------------------
// Blocker 2: heavy admission -- subset semantics
// ---------------------------------------------------------------------------

export interface DHeavyAdmissionCaseRow {
  readonly caseId: string;
  readonly description: string;
  readonly inputSummary: string;
  readonly expectedOutcome: string;
  readonly outcome: string;
  readonly reasonCodes: readonly string[];
  readonly smallestPrimitiveTriangleCount: number;
  readonly matchesExpectation: boolean;
}

export interface DHeavyAdmissionSubsetSemanticsBlock {
  readonly admissionVersion: typeof intake.GEOMETRY_ADMISSION_VERSION;
  readonly status: "EVALUATED" | "BOUNDS_NOT_PROVEN";
  readonly bounds: Readonly<Record<string, number | null>> | null;
  readonly semantics: {
    readonly maxSourceBytesSemantic: "FULL_SOURCE_EVIDENCE_BOUND_NOT_UNIVERSAL_IMPORT_CEILING";
    readonly subsetIdentityOwner: "RSP-5";
    readonly deferToSubsetMeaning: "CONTINUATION_DECISION_NOT_A_SAFETY_CLAIM";
    readonly strictSubsetPredicate: string;
    readonly checkOrder: readonly string[];
    readonly automaticSubsetSelection: false;
    readonly automaticSubsetCreation: false;
    readonly automaticRetry: false;
    readonly byteSizeAlwaysOutranksSubsetAvailability: false;
    readonly heavyLadderRerun: false;
  };
  readonly cases: readonly DHeavyAdmissionCaseRow[];
  readonly invariants: { readonly everyCaseMatchesItsExpectation: boolean; readonly bytesExceededNeverAdmitsTheWholeSource: boolean };
}

const STRICT_SUBSET_PREDICATE =
  "at least two triangle-carrying primitives AND some strict subset of them satisfies the FULL-EVIDENCE bounds (a single-primitive subset must satisfy both fullEvidenceMaxPrimitiveTriangles and fullEvidenceMaxSourceTriangles; no byte estimate is made for a subset) -- equivalently, the smallest primitive alone fits both";

const CHECK_ORDER: readonly string[] = ["invalid policy", "invalid facts", "full-source eligibility (bytes + triangles)", "strict-subset continuation", "reject"];

interface AdmissionCaseSpec {
  readonly caseId: string;
  readonly description: string;
  readonly expectedOutcome: string;
  readonly sourceBytes: number;
  readonly counts: readonly number[];
}

function repeated(count: number, each: number): number[] {
  return Array.from({ length: count }, () => each);
}

function summarizeCounts(counts: readonly number[]): string {
  if (counts.length <= 4) return `[${counts.join(", ")}]`;
  const first = counts[0];
  return counts.every((count) => count === first) ? `${String(counts.length)} x ${String(first)}` : `${String(counts.length)} primitives, ${String(counts.reduce((sum, count) => sum + count, 0))} triangles`;
}

/** Re-evaluates the shipped admission mechanics over the accepted heavy bounds with the declared counts-only cases. Pure. */
export function buildHeavyAdmissionSubsetSemantics(catalog: geometry.GeometryPolicyCatalog): DHeavyAdmissionSubsetSemanticsBlock {
  const semantics: DHeavyAdmissionSubsetSemanticsBlock["semantics"] = {
    maxSourceBytesSemantic: "FULL_SOURCE_EVIDENCE_BOUND_NOT_UNIVERSAL_IMPORT_CEILING",
    subsetIdentityOwner: "RSP-5",
    deferToSubsetMeaning: "CONTINUATION_DECISION_NOT_A_SAFETY_CLAIM",
    strictSubsetPredicate: STRICT_SUBSET_PREDICATE,
    checkOrder: CHECK_ORDER,
    automaticSubsetSelection: false,
    automaticSubsetCreation: false,
    automaticRetry: false,
    byteSizeAlwaysOutranksSubsetAvailability: false,
    heavyLadderRerun: false,
  };
  const resolved = intake.resolveGeometryAdmissionBoundsFromCatalog(catalog);
  const empty = { admissionVersion: intake.GEOMETRY_ADMISSION_VERSION, status: "BOUNDS_NOT_PROVEN" as const, bounds: null, semantics, cases: [], invariants: { everyCaseMatchesItsExpectation: false, bytesExceededNeverAdmitsTheWholeSource: false } };
  if (resolved.kind !== "RESOLVED") return empty;
  const { bounds } = resolved;
  const maxBytes = bounds.maxSourceBytes;
  const fullSource = bounds.fullEvidenceMaxSourceTriangles;
  const fullPrimitive = bounds.fullEvidenceMaxPrimitiveTriangles;
  const reducedSource = bounds.reducedEvidenceMaxSourceTriangles;
  if (maxBytes === null || fullSource === null || fullPrimitive === null || reducedSource === null || bounds.reducedEvidenceMaxPrimitiveTriangles === null) return { ...empty, bounds };

  const specs: readonly AdmissionCaseSpec[] = [
    { caseId: "A_BYTES_EXCEEDED_WITH_STRICT_SUBSET", description: "source bytes above the safe bound, two primitives, a strict subset within the full-evidence bounds", expectedOutcome: "DEFER_TO_SUBSET", sourceBytes: maxBytes + 1, counts: [10, 20] },
    { caseId: "B_BYTES_EXCEEDED_SINGLE_PRIMITIVE", description: "source bytes above the safe bound, one primitive (no strict subset of one primitive)", expectedOutcome: "REJECT_WITH_DIAGNOSTIC", sourceBytes: maxBytes + 1, counts: [10] },
    { caseId: "C_BYTES_EXCEEDED_NO_STRICT_SUBSET", description: "source bytes above the safe bound, every primitive above the full-evidence primitive bound", expectedOutcome: "REJECT_WITH_DIAGNOSTIC", sourceBytes: maxBytes + 1, counts: [fullPrimitive * 3, fullPrimitive * 4] },
    {
      caseId: "D_AGGREGATE_EXCEEDED_ALL_PRIMITIVES_SAFE",
      description: "aggregate triangles above even the reduced-evidence source bound while every primitive is individually within the full-evidence primitive bound",
      expectedOutcome: "DEFER_TO_SUBSET",
      sourceBytes: 1_000,
      counts: repeated(Math.floor(reducedSource / fullPrimitive) + 1, fullPrimitive),
    },
    { caseId: "E_PROCESS_WITHIN_FULL_EVIDENCE_BOUNDS", description: "every fact inside the full-evidence bounds", expectedOutcome: "PROCESS", sourceBytes: 1_000, counts: [1_000, 2_000] },
    {
      caseId: "F_PROCESS_REDUCED_EVIDENCE",
      description: "aggregate above the full-evidence source bound but inside the reduced-evidence bounds, bytes proven",
      expectedOutcome: "PROCESS_REDUCED_EVIDENCE",
      sourceBytes: 1_000,
      counts: repeated(Math.floor(fullSource / fullPrimitive) + 2, fullPrimitive),
    },
    { caseId: "G_BYTES_AT_THE_BOUND", description: "source bytes exactly at the safe bound are admitted (the bound is the largest observed OK)", expectedOutcome: "PROCESS", sourceBytes: maxBytes, counts: [10] },
    { caseId: "H_LONE_PRIMITIVE_OVER_THE_BOUND", description: "one primitive above every bound", expectedOutcome: "REJECT_WITH_DIAGNOSTIC", sourceBytes: 1_000, counts: [fullPrimitive * 3] },
  ];
  const cases: DHeavyAdmissionCaseRow[] = specs.map((spec) => {
    const decision = intake.evaluateGeometryAdmission({ sourceBytes: spec.sourceBytes, primitiveTriangleCounts: spec.counts }, bounds);
    return {
      caseId: spec.caseId,
      description: spec.description,
      inputSummary: `bytes ${String(spec.sourceBytes)}, primitives ${summarizeCounts(spec.counts)}`,
      expectedOutcome: spec.expectedOutcome,
      outcome: decision.outcome,
      reasonCodes: decision.reasons.map((reason) => reason.code),
      smallestPrimitiveTriangleCount: decision.facts.smallestPrimitiveTriangleCount,
      matchesExpectation: decision.outcome === spec.expectedOutcome,
    };
  });
  const bytesExceeded = cases.filter((row) => row.caseId.startsWith("A_") || row.caseId.startsWith("B_") || row.caseId.startsWith("C_"));
  return {
    admissionVersion: intake.GEOMETRY_ADMISSION_VERSION,
    status: "EVALUATED",
    bounds,
    semantics,
    cases,
    invariants: {
      everyCaseMatchesItsExpectation: cases.every((row) => row.matchesExpectation),
      bytesExceededNeverAdmitsTheWholeSource: bytesExceeded.every((row) => row.outcome === "DEFER_TO_SUBSET" || row.outcome === "REJECT_WITH_DIAGNOSTIC"),
    },
  };
}

// ---------------------------------------------------------------------------
// Blocker 3: information-budget evidence coverage
// ---------------------------------------------------------------------------

type Availability = geometry.GeometryInformationBudgetEvidenceAvailability;
const AVAILABILITIES: readonly Availability[] = geometry.GEOMETRY_INFORMATION_BUDGET_EVIDENCE_AVAILABILITIES;
const SCALE_SCENARIOS = ["UNIT_SCALE_MEASURED", "NON_UNIT_SCALE_MEASURED", "SCALE_PARTIALLY_MEASURED", "SCALE_NOT_SUPPLIED", "NO_POSITION_QUANTIZATION"] as const;
type ScaleScenario = (typeof SCALE_SCENARIOS)[number];

export interface DCoverageMatrixRow {
  readonly silhouette: Availability;
  readonly materialComplexity: Availability;
  readonly scaleScenario: ScaleScenario;
  readonly coverage: geometry.GeometryInformationBudgetEvidenceCoverage;
  readonly matchesOracle: boolean;
}

export interface DInformationBudgetEvidenceCoverageBlock {
  readonly budgetVersion: typeof geometry.GEOMETRY_INFORMATION_BUDGET_VERSION;
  readonly diagnosticOnly: true;
  readonly vocabulary: { readonly availabilities: readonly string[]; readonly missingEvidenceKinds: readonly string[]; readonly scaleScenarios: readonly string[] };
  readonly matrix: { readonly resolutionRole: string | null; readonly rowCount: number; readonly rows: readonly DCoverageMatrixRow[]; readonly mismatchCount: number };
  readonly realEvidenceAvailability: {
    readonly fixtureCount: number;
    readonly silhouetteMeasuredFixtureCount: number;
    readonly silhouetteNotMeasuredFixtureIds: readonly string[];
    readonly materialBoundaryMeasuredFixtureCount: number;
    readonly materialComplexity: "NOT_MEASURED_BY_THE_D_CORPUS_PIPELINE";
    readonly materialComplexityReason: string;
    readonly scaleRiskMeasuredByScaleProbeCases: readonly string[];
    readonly scaleRiskProbeVersion: typeof D_SCALE_PROBE_VERSION;
  };
  readonly invariants: {
    readonly everyRowMatchesTheOracle: boolean;
    readonly legacyFieldsIndependentOfTheChannels: boolean;
    readonly notMeasuredAndNotApplicableCarryNoNumbers: boolean;
    readonly noRankingScoreRecommendationOrDisposition: boolean;
  };
}

const TEST_ONLY_BOUNDS = { min: [0, 0, 0], max: [2, 3, 6] } as const;
const TEST_ONLY_TRIANGLES = 1000;
const FORBIDDEN_KEY = /rank|score|recommend|best|winner|disposition|importance|select/i;

const TEST_ONLY_SILHOUETTE_FACTS: geometry.GeometryInformationBudgetSilhouetteFacts = {
  measuredAtRasterEdge: 64,
  referenceViewCount: 3,
  measuredViewCount: 3,
  worstSilhouetteXorOverUnion: 0.125,
  meanSilhouetteXorOverUnion: 0.0625,
  worstViewLostOverSource: 0.03125,
  measuredThinPartViewCount: 3,
  flaggedLostThinComponentSum: 0,
};
const TEST_ONLY_MATERIAL_FACTS: geometry.GeometryInformationBudgetMaterialFacts = {
  materialCount: 2,
  primitiveMaterialAssignmentCount: 2,
  materialBoundary: { availability: "MEASURED", facts: { sourceProtectedEdgeCount: 4 } },
};

function channelOf<T>(availability: Availability, facts: T): geometry.GeometryInformationBudgetChannel<T> {
  if (availability === "MEASURED") return { availability, facts };
  return { availability, reason: `TEST_ONLY_${availability}` };
}

function worldOccurrence(id: string, scale: readonly [number, number, number]): geometry.GeometryOccurrenceTransform {
  return { occurrenceId: id, localMatrix: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1], worldMatrix: [scale[0], 0, 0, 0, 0, scale[1], 0, 0, 0, 0, scale[2], 0, 0, 0, 0, 1] };
}

function occurrencesOf(scenario: ScaleScenario): readonly geometry.GeometryOccurrenceTransform[] | undefined {
  switch (scenario) {
    case "UNIT_SCALE_MEASURED":
      return [worldOccurrence("unit", [1, 1, 1])];
    case "NON_UNIT_SCALE_MEASURED":
      return [worldOccurrence("a", [1, 1, 1]), worldOccurrence("b", [8, 8, 8])];
    case "SCALE_PARTIALLY_MEASURED":
      return [worldOccurrence("a", [2, 2, 2]), { occurrenceId: "b", localMatrix: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1] }];
    case "SCALE_NOT_SUPPLIED":
    case "NO_POSITION_QUANTIZATION":
      return undefined;
  }
}

function expectedScaleAvailability(scenario: ScaleScenario): Availability {
  switch (scenario) {
    case "UNIT_SCALE_MEASURED":
    case "NON_UNIT_SCALE_MEASURED":
      return "MEASURED";
    case "SCALE_PARTIALLY_MEASURED":
    case "SCALE_NOT_SUPPLIED":
      return "NOT_MEASURED";
    case "NO_POSITION_QUANTIZATION":
      return "NOT_APPLICABLE";
  }
}

function resolveFor(catalog: geometry.GeometryPolicyCatalog, role: geometry.GeometryAssetRole, precisionLevel: geometry.GeometryPrecisionIntent): geometry.GeometryPolicyResolution | null {
  const outcome = geometry.resolveGeometryPolicy({ role, relevance: "MID_VIEW", precisionLevel, preparedBounds: TEST_ONLY_BOUNDS, preparedTriangleCount: TEST_ONLY_TRIANGLES, attributePresence: { normal: true, texcoordSet0: true } }, catalog);
  return outcome.kind === "RESOLVED" ? outcome.resolution : null;
}

function targetRecords(resolution: geometry.GeometryPolicyResolution): Record<geometry.CandidateLadderTier, geometry.GeometryTargetResolutionRecord> | null {
  const recordOf = (tier: geometry.CandidateLadderTier): geometry.GeometryTargetResolutionRecord | null => {
    const outcome = geometry.resolveGeometryTopologyTarget({
      basis: { identity: { sourceGraphHash: "sha256:d-corr1", primitiveLocatorValue: "prim:0", meshLocatorValue: "mesh:0" }, preparedTriangleCount: TEST_ONLY_TRIANGLES, preparationEvidenceIdentity: "evidence:d-corr1" },
      tier,
      role: resolution.role,
      relevance: resolution.relevance,
      policy: resolution.targetResolutionPolicy,
    });
    return outcome.kind === "RESOLVED" ? outcome.record : null;
  };
  const conservative = recordOf("Conservative");
  const balanced = recordOf("Balanced");
  const aggressive = recordOf("Aggressive");
  return conservative === null || balanced === null || aggressive === null ? null : { Conservative: conservative, Balanced: balanced, Aggressive: aggressive };
}

function collectKeys(value: unknown, into: Set<string> = new Set()): Set<string> {
  if (Array.isArray(value)) {
    const items: readonly unknown[] = value;
    for (const item of items) collectKeys(item, into);
  } else if (typeof value === "object" && value !== null) {
    for (const [key, child] of Object.entries(value as Record<string, unknown>)) {
      into.add(key);
      collectKeys(child, into);
    }
  }
  return into;
}

const LEGACY_EXCLUDED_KEYS: ReadonlySet<string> = new Set(["silhouetteEvidence", "materialComplexityEvidence", "scaleRiskEvidence", "evidenceCoverage"]);
const legacyProjection = (record: geometry.GeometryInformationBudgetRecord): string => JSON.stringify(Object.fromEntries(Object.entries(record).filter(([key]) => !LEGACY_EXCLUDED_KEYS.has(key))));

function expectedMissing(silhouette: Availability, material: Availability, scale: Availability): readonly string[] {
  const missing: string[] = [];
  if (silhouette === "NOT_MEASURED") missing.push("SILHOUETTE");
  if (material === "NOT_MEASURED") missing.push("MATERIAL_COMPLEXITY");
  if (scale === "NOT_MEASURED") missing.push("SCALE_RISK");
  return missing;
}

/** Drives the REAL information-budget builder over the declared channel-state matrix and reports the real per-fixture availability the D pipeline holds. Pure. */
export function buildInformationBudgetEvidenceCoverage(catalog: geometry.GeometryPolicyCatalog, out: DPipelineOutput): DInformationBudgetEvidenceCoverageBlock {
  const quantizingRole = geometry.GEOMETRY_ASSET_ROLES.find((role) => resolveFor(catalog, role, "PRECISION_MEDIUM")?.precision.position.policy === "QUANTIZE") ?? null;
  const rows: DCoverageMatrixRow[] = [];
  let legacyIndependent = true;
  let noNumbers = true;
  let noForbiddenKeys = true;
  if (quantizingRole !== null) {
    const quantizing = resolveFor(catalog, quantizingRole, "PRECISION_MEDIUM");
    const none = resolveFor(catalog, quantizingRole, "PRECISION_NONE");
    if (quantizing !== null && none !== null) {
      const baselineLegacy = new Set<string>();
      for (const silhouette of AVAILABILITIES) {
        for (const material of AVAILABILITIES) {
          for (const scenario of SCALE_SCENARIOS) {
            const resolution = scenario === "NO_POSITION_QUANTIZATION" ? none : quantizing;
            const records = targetRecords(resolution);
            if (records === null) continue;
            const silhouetteChannel = channelOf(silhouette, TEST_ONLY_SILHOUETTE_FACTS);
            const materialChannel = channelOf(material, TEST_ONLY_MATERIAL_FACTS);
            const record = geometry.buildGeometryInformationBudgetRecord({
              resolution,
              preparedBounds: TEST_ONLY_BOUNDS,
              preparedTriangleCount: TEST_ONLY_TRIANGLES,
              targetRecordsByTier: records,
              silhouetteEvidence: silhouetteChannel,
              materialComplexityEvidence: materialChannel,
              scaleRiskEvidence: geometry.buildMeshLocalPrecisionScaleEvidence({ position: resolution.precision.position, occurrences: occurrencesOf(scenario) }),
            });
            const scaleExpected = expectedScaleAvailability(scenario);
            const matchesOracle =
              record.evidenceCoverage.silhouette === silhouette &&
              record.evidenceCoverage.materialComplexity === material &&
              record.evidenceCoverage.scaleRisk === scaleExpected &&
              JSON.stringify(record.evidenceCoverage.missingEvidence) === JSON.stringify(expectedMissing(silhouette, material, scaleExpected)) &&
              record.evidenceCoverage.scaleRiskConsistentWithResolution;
            rows.push({ silhouette, materialComplexity: material, scaleScenario: scenario, coverage: record.evidenceCoverage, matchesOracle });
            baselineLegacy.add(`${scenario === "NO_POSITION_QUANTIZATION" ? "none" : "quantize"}|${legacyProjection(record)}`);
            if (silhouette !== "MEASURED" && JSON.stringify(record.silhouetteEvidence).includes("xorOverUnion")) noNumbers = false;
            if (material !== "MEASURED" && JSON.stringify(record.materialComplexityEvidence).includes("materialCount")) noNumbers = false;
            if ([...collectKeys(record)].some((key) => FORBIDDEN_KEY.test(key))) noForbiddenKeys = false;
          }
        }
      }
      // the legacy (pre-CORR1) fields depend on the resolution only: exactly one projection per resolution, however the channels vary.
      legacyIndependent = baselineLegacy.size === 2;
    }
  }

  const allRows = Object.values(out.rows).flat() as readonly DCandidateRow[];
  const silhouetteMeasured = new Set<string>();
  const boundaryMeasured = new Set<string>();
  for (const row of allRows) {
    const measures = row.gate?.measures;
    if (measures === null || measures === undefined) continue;
    if (measures.worstSilhouetteXorOverUnion !== null) silhouetteMeasured.add(row.fixtureId);
    if (measures.missingMaterialBoundaryEdges !== null) boundaryMeasured.add(row.fixtureId);
  }
  const fixtureIds = out.facts.map((fixture) => fixture.id);
  return {
    budgetVersion: geometry.GEOMETRY_INFORMATION_BUDGET_VERSION,
    diagnosticOnly: true,
    vocabulary: { availabilities: AVAILABILITIES, missingEvidenceKinds: geometry.GEOMETRY_INFORMATION_BUDGET_MISSING_EVIDENCE_KINDS, scaleScenarios: SCALE_SCENARIOS },
    matrix: { resolutionRole: quantizingRole, rowCount: rows.length, rows, mismatchCount: rows.filter((row) => !row.matchesOracle).length },
    realEvidenceAvailability: {
      fixtureCount: fixtureIds.length,
      silhouetteMeasuredFixtureCount: fixtureIds.filter((id) => silhouetteMeasured.has(id)).length,
      silhouetteNotMeasuredFixtureIds: fixtureIds.filter((id) => !silhouetteMeasured.has(id)),
      materialBoundaryMeasuredFixtureCount: fixtureIds.filter((id) => boundaryMeasured.has(id)).length,
      materialComplexity: "NOT_MEASURED_BY_THE_D_CORPUS_PIPELINE",
      materialComplexityReason: "the calibration pipeline measures preservation gates, not material counts or primitive/material assignments; a caller supplies the material channel from the inspection facts it already holds, and an unsupplied channel is NOT_MEASURED (never zero)",
      scaleRiskMeasuredByScaleProbeCases: D_SCALE_PROBE_CASES.map((declaration) => declaration.caseId),
      scaleRiskProbeVersion: D_SCALE_PROBE_VERSION,
    },
    invariants: {
      everyRowMatchesTheOracle: rows.length > 0 && rows.every((row) => row.matchesOracle),
      legacyFieldsIndependentOfTheChannels: legacyIndependent,
      notMeasuredAndNotApplicableCarryNoNumbers: noNumbers,
      noRankingScoreRecommendationOrDisposition: noForbiddenKeys,
    },
  };
}

// ---------------------------------------------------------------------------
// Findings (plain strings, de-duplicated by the evidence builder)
// ---------------------------------------------------------------------------

/** The findings of the heavy-admission subset-semantics block. */
export function heavyAdmissionSubsetFindings(block: DHeavyAdmissionSubsetSemanticsBlock): readonly string[] {
  if (block.status !== "EVALUATED") {
    return ["HEAVY_ADMISSION_SUBSET_SEMANTICS_NOT_EVALUATED: the accepted heavy bounds are not all proven in this catalog, so the admission mechanics were not re-evaluated (never guessed)"];
  }
  const matching = block.cases.filter((row) => row.matchesExpectation).length;
  return [
    `HEAVY_ADMISSION_SUBSET_SEMANTICS: ${String(matching)}/${String(block.cases.length)} declared counts-only admission cases match their expectation over the accepted bounds (the 30M-triangle heavy ladder is NOT re-run); maxSourceBytes is a FULL-SOURCE evidence bound, not a universal import ceiling: a source above it is never PROCESS / PROCESS_REDUCED_EVIDENCE but is DEFER_TO_SUBSET when it has at least two triangle-carrying primitives and a strict subset satisfies the full-evidence bounds, otherwise REJECT_WITH_DIAGNOSTIC; RSP-5 owns intake and subset identity, DEFER_TO_SUBSET is a continuation decision (not a safety claim), and D selects, creates and runs no subset and retries nothing`,
  ];
}

/** The findings of the information-budget evidence-coverage block. */
export function informationBudgetCoverageFindings(block: DInformationBudgetEvidenceCoverageBlock): readonly string[] {
  const real = block.realEvidenceAvailability;
  return [
    `INFORMATION_BUDGET_EVIDENCE_COVERAGE: diagnostic only (no score, ranking, recommendation or disposition): ${String(block.matrix.rowCount)} declared channel-state rows over silhouette x material-complexity x scale-risk availability (${String(block.matrix.mismatchCount)} mismatching the oracle); the D pipeline holds silhouette evidence for ${String(real.silhouetteMeasuredFixtureCount)}/${String(real.fixtureCount)} fixtures and material-boundary evidence for ${String(real.materialBoundaryMeasuredFixtureCount)}/${String(real.fixtureCount)}; material complexity (material count / primitive-material assignments) is ${real.materialComplexity}; an unsupplied channel is NOT_MEASURED and never zero`,
  ];
}
