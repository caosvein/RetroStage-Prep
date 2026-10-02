/**
 * RSP-6G-D (D10): VALIDATION of the committed Geometry Policy Catalog V1 against the calibration corpus (pure).
 *
 * The catalog is data generated from the calibration evidence. This module asks, WITHOUT trusting the derivation code that produced it, whether that data
 * is complete, internally coherent and consistent with the very measurements it was calibrated on. Everything is read back through the REAL resolver
 * (`resolveGeometryPolicy`), never through the evidence's own selection tables:
 *
 *   1. completeness: the catalog holds exactly the expected parameter grid (every family x role x context x relevance cell plus the single-valued
 *      parameters), once each, with the evidence's parameters one-to-one; the identifier builders of the tools and of the geometry package agree;
 *   2. vocabulary: every entry carries a known status and derivation; CALIBRATED never has a null value; NONE exists only for the quantization families;
 *   3. monotonicity, re-proved from the catalog values alone: a tier (or precision level) never becomes more conservative toward the aggressive end, a
 *      relevance never becomes more conservative toward DISTANT, and the UNSPECIFIED role / relevance is exactly the most conservative of what it stands for;
 *   4. gate coverage: for every fixture of the corpus and every measured relevance, every BENIGN measurement of every gate kind stays within the limit the
 *      resolver emits for that fixture (count rates resolved against the fixture's own prepared triangle count); the resolver's count limit equals an
 *      independent recomputation from the catalog value;
 *   5. attribute-limit coverage: the NORMAL deviation and introduced-UV-degeneracy limits cover their benign maxima, and the resolver requests a limit
 *      exactly when it requests the quantization it guards;
 *   6. UNSPECIFIED never loosens at the resolver level (every gate limit, targetError) and the number of benign measurements UNSPECIFIED would flag is
 *      REPORTED (a stricter limit is the intended price of an unknown role / relevance, never a defect);
 *   7. provenance: every number a resolution emits references a catalog entry with a full provenance record;
 *   8. determinism: equal requests give byte-equal resolutions;
 *   9. controls: no damaging control is a POTENTIAL_GATE_GAP, and every control the evidence says FIRES is provably still firing under the FINAL catalog
 *      limit (final <= the raw selected limit it fired against) or is listed as unverifiable from the evidence alone.
 *  10. budget independence (D11): the evidence carries the real-worker budget-independence block, its counts and verdicts are re-derived from its own
 *      cases (never trusted), it is INDEPENDENT with no mismatched, no one-sided and no skipped case, and the digest of the catalog numbers it ran
 *      through equals the digest of the shipped catalog's numbers (the proof was run on the numbers that ship).
 *
 * Pure: no clock, no I/O. The caller supplies the evidence document and the catalog.
 */
import { geometry } from "./built-packages.ts";
import { catalogNumbersDigest, readBudgetIndependenceEvidence, rederiveBudgetCaseEvidence, summarizeBudgetIndependence } from "./d-budget-compare.ts";
import type { DCalibrationEvidence } from "./d-evidence.ts";
import {
  D_MEASURED_PRECISION_LEVELS,
  D_MEASURED_RELEVANCES,
  D_MEASURED_ROLES,
  D_RELEVANCES,
  D_ROLES,
  D_TIERS,
  parameterId,
  type DMeasuredPrecisionLevel,
  type DMeasuredRelevance,
  type DMeasuredRole,
  type DTier,
} from "./d-protocol.ts";
import { D_GATE_LIMIT_KINDS, D_GATE_LIMIT_UNITS, type DGateLimitKind } from "./d-selection-gates.ts";
import type { DFixtureFacts } from "./d-selection.ts";

export const D_CATALOG_VALIDATION_VERSION = "rsp6gd.catalogValidation.v1" as const;

export type DCatalogValidationVerdict = "VALID" | "INVALID";

export interface DGateCoverViolation {
  readonly fixtureId: string;
  readonly role: DMeasuredRole;
  readonly tier: DTier;
  readonly relevance: DMeasuredRelevance;
  readonly kind: DGateLimitKind;
  readonly measure: number;
  readonly resolvedLimit: number;
}

export interface DCatalogValidationReport {
  readonly validationVersion: typeof D_CATALOG_VALIDATION_VERSION;
  readonly evidenceDigest: string;
  readonly catalogEvidenceDigest: string;
  readonly completeness: {
    readonly expectedCount: number;
    readonly catalogCount: number;
    readonly evidenceCount: number;
    readonly missingFromCatalog: readonly string[];
    readonly unexpectedInCatalog: readonly string[];
    readonly duplicatesInCatalog: readonly string[];
    readonly evidenceMismatches: readonly string[];
    readonly identifierBuilderMismatches: readonly string[];
  };
  readonly vocabulary: {
    readonly statusCounts: Readonly<Record<string, number>>;
    readonly derivationCounts: Readonly<Record<string, number>>;
    readonly problems: readonly string[];
  };
  readonly monotonicity: { readonly checks: number; readonly violations: readonly string[] };
  readonly unspecified: {
    readonly equalityChecks: number;
    readonly equalityViolations: readonly string[];
    readonly resolverChecks: number;
    readonly resolverLoosenings: readonly string[];
    /** REPORTED, never asserted: how many benign (explicit role, explicit relevance) measurements a stricter UNSPECIFIED limit would flag. */
    readonly benignFlagged: {
      readonly measureChecks: number;
      readonly flaggedByUnspecifiedRole: number;
      readonly flaggedByUnspecifiedRelevance: number;
      readonly flaggedByBothUnspecified: number;
      readonly byKindWithBothUnspecified: Readonly<Record<string, number>>;
    };
  };
  readonly gateCoverage: {
    readonly resolutions: number;
    readonly cellChecks: number;
    readonly violations: readonly DGateCoverViolation[];
    readonly limitMismatches: readonly string[];
  };
  readonly attributeCoverage: {
    readonly cellChecks: number;
    readonly violations: readonly string[];
    readonly resolverMismatches: readonly string[];
    readonly notRequestedCells: number;
  };
  readonly provenance: { readonly resolutions: number; readonly numbersChecked: number; readonly problems: readonly string[] };
  readonly determinism: { readonly requests: number; readonly mismatches: number };
  readonly controls: {
    readonly total: number;
    /** The verdicts recomputed through the REAL resolver from the raw gate measures stored with each control. */
    readonly reevaluatedByVerdict: Readonly<Record<string, number>>;
    readonly byClassAndVerdict: Readonly<Record<string, number>>;
    /** Controls whose recorded verdict / fired kinds differ from the re-evaluation (must be empty). */
    readonly verdictMismatches: readonly string[];
    /** DAMAGING controls no final gate limit fires on (REPORTED: a gate-insensitive control is a finding, not a defect). */
    readonly damagingNotFiring: readonly string[];
    /** The subset of those that also carry flipped-area / sliver evidence (a POTENTIAL_GATE_GAP: must be empty). */
    readonly potentialGateGaps: readonly string[];
    /** How many controls changed verdict between the raw per-cell selection and the final (closure-adjusted) limits. */
    readonly verdictChangedByAssembly: number;
  };
  /** D11: the real-worker budget-independence proof carried by the evidence, re-derived (never trusted) and tied to the shipped catalog numbers. */
  readonly budgetIndependence: {
    readonly present: boolean;
    /** The verdict RE-DERIVED from the recorded cases (`null` when the block is absent or malformed). */
    readonly verdict: string | null;
    readonly caseCount: number;
    readonly comparedTierCount: number;
    readonly mismatchCount: number;
    readonly oneSidedCount: number;
    readonly skippedCases: readonly string[];
    /** The digest of the shipped catalog's numbers, and whether it equals the one the proof ran through. */
    readonly shippedCatalogNumbersDigest: string;
    readonly provenCatalogNumbersDigest: string | null;
    readonly catalogNumbersMatch: boolean;
  };
  /** Every assertion failure of every section, prefixed by the section name; empty exactly when the verdict is VALID. */
  readonly problems: readonly string[];
  readonly verdict: DCatalogValidationVerdict;
}

// ---------------------------------------------------------------------------
// The expected parameter grid
// ---------------------------------------------------------------------------

const TIER_FAMILIES: readonly string[] = ["retention", "targetError", ...D_GATE_LIMIT_KINDS.map((kind) => `gateLimit.${kind}`)];
const LEVEL_FAMILIES: readonly string[] = ["precision.POSITION", "precision.NORMAL", "precision.TEXCOORD", "gateLimit.NORMAL_QUANTIZATION_DEVIATION", "gateLimit.INTRODUCED_UV_DEGENERACY"];
/** The families whose catalog value may be `null` (= NONE: do not quantize). */
const NONE_ALLOWED_FAMILIES: ReadonlySet<string> = new Set(["precision.POSITION", "precision.NORMAL", "precision.TEXCOORD"]);

const SINGLE_PARAMETER_PARTS: readonly (readonly [string, ...string[]])[] = [
  ...D_RELEVANCES.map((relevance) => ["rasterEdge", relevance] as const),
  ["thinPartPolicy.thinRegionMaxDistancePixels"],
  ["thinPartPolicy.minimumLostThinPixelsToFlag"],
  ["preservationIntent.mode"],
  ["preservationIntent.protectPrimitiveBorders"],
  ["preservationIntent.protectUvSeams"],
  ["preservationIntent.fallback"],
  ["admission.maxSourceBytes"],
  ["admission.fullEvidenceMaxSourceTriangles"],
  ["admission.fullEvidenceMaxPrimitiveTriangles"],
  ["admission.reducedEvidenceMaxSourceTriangles"],
  ["admission.reducedEvidenceMaxPrimitiveTriangles"],
  ["execution.deepAnalysisTrianglesPerPrimitive"],
  ["execution.deepAnalysisCumulativeTrianglesPerSource"],
  ["execution.jobTimeoutMs.inspection"],
  ["execution.jobTimeoutMs.preparation"],
  ["execution.jobTimeoutMs.candidate"],
  ["execution.preservationRaster.maxEdge"],
  ["execution.preservationRaster.maxReferenceViewCount"],
  ["execution.preservationRaster.maxTotalPixels"],
  ["execution.budgetProfile.countFactor"],
  ["execution.budgetProfile.attributeScalarsPerVertex"],
  ["gatePolicy.onViolation"],
  ["gatePolicy.incompleteEvidenceAction"],
];

type IdBuilder = (family: string, ...parts: readonly string[]) => string;

function buildExpectedIds(idOf: IdBuilder): readonly string[] {
  const ids: string[] = [];
  const grid = (family: string, contexts: readonly string[]): void => {
    for (const role of D_ROLES) for (const context of contexts) for (const relevance of D_RELEVANCES) ids.push(idOf(family, role, context, relevance));
  };
  for (const family of TIER_FAMILIES) grid(family, D_TIERS);
  for (const family of LEVEL_FAMILIES) grid(family, D_MEASURED_PRECISION_LEVELS);
  for (const [family, ...parts] of SINGLE_PARAMETER_PARTS) ids.push(idOf(family, ...parts));
  return ids;
}

/** Every parameter identifier Catalog V1 must hold, built with the GEOMETRY package's identifier builder (the one the resolver reads with). */
export function expectedCatalogParameterIds(): readonly string[] {
  return buildExpectedIds(geometry.geometryPolicyParameterId);
}

/** The same grid built with the calibration tools' own identifier builder (the one the evidence was written with): the two must agree id for id. */
export function expectedCatalogParameterIdsFromToolsBuilder(): readonly string[] {
  return buildExpectedIds(parameterId);
}

// ---------------------------------------------------------------------------
// Conservativeness
// ---------------------------------------------------------------------------

type Direction = "HIGHER_IS_MORE_CONSERVATIVE" | "LOWER_IS_MORE_CONSERVATIVE";
const directionOf = (family: string): Direction => (family === "retention" || family === "precision.NORMAL" ? "HIGHER_IS_MORE_CONSERVATIVE" : "LOWER_IS_MORE_CONSERVATIVE");

/** A comparable score where LARGER is MORE conservative; `null` (NONE = do not quantize) is the most conservative value of a quantization family. */
function scoreOf(family: string, value: geometry.GeometryPolicyValue | undefined): number | undefined {
  if (value === undefined) return undefined;
  if (value === null) return NONE_ALLOWED_FAMILIES.has(family) ? Number.POSITIVE_INFINITY : undefined;
  if (typeof value !== "number" || !Number.isFinite(value)) return undefined;
  return directionOf(family) === "HIGHER_IS_MORE_CONSERVATIVE" ? value : -value;
}

function mostConservativeOf(family: string, values: readonly (geometry.GeometryPolicyValue | undefined)[]): { readonly ok: true; readonly value: geometry.GeometryPolicyValue } | { readonly ok: false } {
  let best: geometry.GeometryPolicyValue = null;
  let bestScore = Number.NEGATIVE_INFINITY;
  let any = false;
  for (const value of values) {
    const score = scoreOf(family, value);
    if (score === undefined || value === undefined) return { ok: false };
    if (!any || score > bestScore) {
      best = value;
      bestScore = score;
      any = true;
    }
  }
  return any ? { ok: true, value: best } : { ok: false };
}

const sameValue = (a: geometry.GeometryPolicyValue | undefined, b: geometry.GeometryPolicyValue | undefined): boolean => a !== undefined && b !== undefined && Object.is(a === 0 ? 0 : a, b === 0 ? 0 : b);

// ---------------------------------------------------------------------------
// Evidence readers (the evidence blocks are `unknown` in the document type; they are narrowed here, never trusted)
// ---------------------------------------------------------------------------

type Json = Readonly<Record<string, unknown>>;
const isRecord = (value: unknown): value is Json => typeof value === "object" && value !== null && !Array.isArray(value);
const asString = (value: unknown): string | undefined => (typeof value === "string" ? value : undefined);
const asNumber = (value: unknown): number | undefined => (typeof value === "number" && Number.isFinite(value) ? value : undefined);

function recordsOf(value: unknown): readonly Json[] {
  if (!Array.isArray(value)) return [];
  const out: Json[] = [];
  for (const item of value as readonly unknown[]) if (isRecord(item)) out.push(item);
  return out;
}

function rawCellsOf(evidence: DCalibrationEvidence, family: string): readonly Json[] {
  const block = evidence.families.find((candidate) => candidate.family === family);
  return block === undefined ? [] : recordsOf(block.raw);
}

const isTier = (value: string | undefined): value is DTier => value !== undefined && (D_TIERS as readonly string[]).includes(value);
const isMeasuredRole = (value: string | undefined): value is DMeasuredRole => value !== undefined && (D_MEASURED_ROLES as readonly string[]).includes(value);
const isMeasuredRelevance = (value: string | undefined): value is DMeasuredRelevance => value !== undefined && (D_MEASURED_RELEVANCES as readonly string[]).includes(value);
const isMeasuredLevel = (value: string | undefined): value is DMeasuredPrecisionLevel => value !== undefined && (D_MEASURED_PRECISION_LEVELS as readonly string[]).includes(value);

function pairsOf<T>(items: readonly T[]): readonly (readonly [T, T])[] {
  const pairs: (readonly [T, T])[] = [];
  for (let index = 0; index + 1 < items.length; index += 1) {
    const first = items[index];
    const second = items[index + 1];
    if (first !== undefined && second !== undefined) pairs.push([first, second]);
  }
  return pairs;
}

const bump = (counts: Record<string, number>, key: string): void => {
  counts[key] = (counts[key] ?? 0) + 1;
};
const sortedCounts = (counts: Readonly<Record<string, number>>): Readonly<Record<string, number>> => Object.fromEntries(Object.entries(counts).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)));
const byId = (a: DFixtureFacts, b: DFixtureFacts): number => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

/** The independent recomputation of a stored gate value for a fixture (the resolver's own helper lives in another package; this one is deliberately separate). */
function expectedResolvedLimit(kind: DGateLimitKind, stored: number, preparedTriangleCount: number): number {
  if (D_GATE_LIMIT_UNITS[kind] !== "COUNT_RATE_PER_PREPARED_TRIANGLE") return stored;
  return stored <= 0 ? 0 : Math.ceil(stored * preparedTriangleCount - 1e-9);
}

// ---------------------------------------------------------------------------
// The validation
// ---------------------------------------------------------------------------

export function validateCatalogAgainstCorpus(input: { readonly evidence: DCalibrationEvidence; readonly catalog: geometry.GeometryPolicyCatalog }): DCatalogValidationReport {
  const { evidence, catalog } = input;
  const problems: string[] = [];
  const fail = (section: string, message: string): void => {
    problems.push(`${section}: ${message}`);
  };

  // --- catalog index ------------------------------------------------------------------------------------------------------------------------------
  const entryById = new Map<string, geometry.GeometryPolicyCatalogEntry>();
  const familyOfEntry = new Map<string, string>();
  const duplicates = new Set<string>();
  for (const family of catalog.families) {
    for (const entry of family.entries) {
      if (entryById.has(entry.parameterId)) duplicates.add(entry.parameterId);
      entryById.set(entry.parameterId, entry);
      familyOfEntry.set(entry.parameterId, family.family);
    }
  }
  const valueAt = (family: string, role: string, context: string, relevance: string): geometry.GeometryPolicyValue | undefined => entryById.get(geometry.geometryPolicyParameterId(family, role, context, relevance))?.value;

  // --- 1. completeness ----------------------------------------------------------------------------------------------------------------------------
  const expected = expectedCatalogParameterIds();
  const expectedSet = new Set(expected);
  const missingFromCatalog = expected.filter((id) => !entryById.has(id)).sort();
  const unexpectedInCatalog = [...entryById.keys()].filter((id) => !expectedSet.has(id)).sort();
  const evidenceById = new Map(evidence.parameters.map((parameter) => [parameter.parameterId, parameter] as const));
  const evidenceMismatches: string[] = [];
  for (const parameter of evidence.parameters) {
    const entry = entryById.get(parameter.parameterId);
    if (entry === undefined) evidenceMismatches.push(`${parameter.parameterId}: in the evidence, not in the catalog`);
    else if (!sameValue(entry.value, parameter.value) || entry.status !== parameter.status || entry.derivation !== parameter.derivation) evidenceMismatches.push(`${parameter.parameterId}: catalog entry differs from the evidence parameter`);
  }
  for (const id of entryById.keys()) if (!evidenceById.has(id)) evidenceMismatches.push(`${id}: in the catalog, not in the evidence`);
  evidenceMismatches.sort();
  const toolsIds = expectedCatalogParameterIdsFromToolsBuilder();
  const identifierBuilderMismatches = expected.flatMap((id, index) => (toolsIds[index] === id ? [] : [`${id} != ${String(toolsIds[index])}`]));
  if (toolsIds.length !== expected.length) identifierBuilderMismatches.push(`grid size ${String(expected.length)} != ${String(toolsIds.length)}`);
  for (const id of missingFromCatalog) fail("completeness", `missing ${id}`);
  for (const id of unexpectedInCatalog) fail("completeness", `unexpected ${id}`);
  for (const id of [...duplicates].sort()) fail("completeness", `duplicate ${id}`);
  for (const message of evidenceMismatches) fail("completeness", message);
  for (const message of identifierBuilderMismatches) fail("completeness", `identifier builders disagree: ${message}`);
  if (catalog.evidenceDigest !== evidence.logicalDigest) fail("completeness", `catalog evidenceDigest ${catalog.evidenceDigest} != evidence logicalDigest ${evidence.logicalDigest}`);
  if (catalog.statusLabel !== evidence.catalogStatus) fail("completeness", `catalog status label ${String(catalog.statusLabel)} != evidence catalog status ${String(evidence.catalogStatus)}`);
  const structural = geometry.findGeometryPolicyCatalogInvalidity(catalog);
  if (structural !== undefined) fail("completeness", `catalog structurally invalid: ${structural}`);

  // --- 2. vocabulary ------------------------------------------------------------------------------------------------------------------------------
  const statusCounts: Record<string, number> = {};
  const derivationCounts: Record<string, number> = {};
  const vocabularyProblems: string[] = [];
  for (const family of catalog.families) {
    for (const entry of family.entries) {
      bump(statusCounts, entry.status);
      bump(derivationCounts, entry.derivation);
      if (!geometry.isGeometryPolicyCalibrationStatus(entry.status)) vocabularyProblems.push(`${entry.parameterId}: unknown status ${String(entry.status)}`);
      if (!geometry.isGeometryPolicyDerivation(entry.derivation)) vocabularyProblems.push(`${entry.parameterId}: unknown derivation ${String(entry.derivation)}`);
      if (entry.status === "CALIBRATED" && entry.value === null) vocabularyProblems.push(`${entry.parameterId}: CALIBRATED without a value`);
      if (entry.value === null && !NONE_ALLOWED_FAMILIES.has(family.family)) vocabularyProblems.push(`${entry.parameterId}: a null (NONE) value outside the quantization families`);
      if (entry.status === "NONE_WITH_EVIDENCE" && entry.value !== null) vocabularyProblems.push(`${entry.parameterId}: NONE_WITH_EVIDENCE with a value`);
    }
  }
  vocabularyProblems.sort();
  for (const message of vocabularyProblems) fail("vocabulary", message);

  // --- 3 + 6a. monotonicity and the UNSPECIFIED equality, re-proved from the catalog values -------------------------------------------------------------
  const monotonicityViolations: string[] = [];
  const equalityViolations: string[] = [];
  let monotonicityChecks = 0;
  let equalityChecks = 0;
  const specs: readonly { readonly family: string; readonly contexts: readonly string[] }[] = [
    ...TIER_FAMILIES.map((family) => ({ family, contexts: D_TIERS })),
    ...LEVEL_FAMILIES.map((family) => ({ family, contexts: D_MEASURED_PRECISION_LEVELS })),
  ];
  const checkNotLessConservative = (family: string, moreId: string, moreValue: geometry.GeometryPolicyValue | undefined, lessId: string, lessValue: geometry.GeometryPolicyValue | undefined): void => {
    monotonicityChecks += 1;
    const more = scoreOf(family, moreValue);
    const less = scoreOf(family, lessValue);
    if (more === undefined || less === undefined) monotonicityViolations.push(`${family}: ${moreId} / ${lessId}: a value is missing or not a finite number`);
    else if (more < less) monotonicityViolations.push(`${family}: ${moreId} (${String(moreValue)}) is LESS conservative than ${lessId} (${String(lessValue)})`);
  };
  for (const { family, contexts } of specs) {
    const id = (role: string, context: string, relevance: string): string => geometry.geometryPolicyParameterId(family, role, context, relevance);
    // the tier / precision-level axis: the first context is the most conservative
    for (const role of D_ROLES) {
      for (const relevance of D_RELEVANCES) {
        for (const [first, second] of pairsOf(contexts)) checkNotLessConservative(family, id(role, first, relevance), valueAt(family, role, first, relevance), id(role, second, relevance), valueAt(family, role, second, relevance));
      }
    }
    // the relevance axis: CLOSE_VIEW is the most conservative, DISTANT the least; UNSPECIFIED is exactly the most conservative explicit relevance
    for (const role of D_ROLES) {
      for (const context of contexts) {
        for (const [first, second] of pairsOf(D_MEASURED_RELEVANCES)) checkNotLessConservative(family, id(role, context, first), valueAt(family, role, context, first), id(role, context, second), valueAt(family, role, context, second));
        equalityChecks += 1;
        const explicit = mostConservativeOf(family, D_MEASURED_RELEVANCES.map((relevance) => valueAt(family, role, context, relevance)));
        const unspecified = valueAt(family, role, context, "UNSPECIFIED");
        if (!explicit.ok || !sameValue(explicit.value, unspecified)) equalityViolations.push(`${id(role, context, "UNSPECIFIED")} (${String(unspecified)}) is not the most conservative explicit relevance (${explicit.ok ? String(explicit.value) : "unreadable"})`);
      }
    }
    // the role axis: UNSPECIFIED is exactly the most conservative measured role
    for (const context of contexts) {
      for (const relevance of D_RELEVANCES) {
        equalityChecks += 1;
        const explicit = mostConservativeOf(family, D_MEASURED_ROLES.map((role) => valueAt(family, role, context, relevance)));
        const unspecified = valueAt(family, "UNSPECIFIED", context, relevance);
        if (!explicit.ok || !sameValue(explicit.value, unspecified)) equalityViolations.push(`${id("UNSPECIFIED", context, relevance)} (${String(unspecified)}) is not the most conservative measured role (${explicit.ok ? String(explicit.value) : "unreadable"})`);
      }
    }
  }
  // the raster edge: a larger raster is more conservative; UNSPECIFIED is the largest
  {
    const edges = D_MEASURED_RELEVANCES.map((relevance) => entryById.get(geometry.geometryPolicyParameterId("rasterEdge", relevance))?.value);
    equalityChecks += 1;
    const unspecified = entryById.get(geometry.geometryPolicyParameterId("rasterEdge", "UNSPECIFIED"))?.value;
    const numbers = edges.filter((edge): edge is number => typeof edge === "number");
    if (numbers.length !== edges.length || typeof unspecified !== "number" || unspecified < Math.max(...numbers)) equalityViolations.push(`rasterEdge.UNSPECIFIED (${String(unspecified)}) is below an explicit relevance raster (${edges.map(String).join(", ")})`);
  }
  monotonicityViolations.sort();
  equalityViolations.sort();
  for (const message of monotonicityViolations) fail("monotonicity", message);
  for (const message of equalityViolations) fail("unspecified", message);

  // --- resolver plumbing --------------------------------------------------------------------------------------------------------------------------
  const fixtures = [...evidence.fixtures].sort(byId);
  const resolutionCache = new Map<string, geometry.GeometryPolicyResolution | undefined>();
  const resolutions: geometry.GeometryPolicyResolution[] = [];
  let determinismRequests = 0;
  let determinismMismatches = 0;
  const resolve = (fixture: DFixtureFacts, role: geometry.GeometryAssetRole, relevance: geometry.GeometryRelevanceHint, level: geometry.GeometryPrecisionIntent): geometry.GeometryPolicyResolution | undefined => {
    const key = `${role}|${relevance}|${level}|${fixture.id}`;
    if (resolutionCache.has(key)) return resolutionCache.get(key);
    let resolution: geometry.GeometryPolicyResolution | undefined;
    if (fixture.preparedTriangleCount === null || fixture.preparedTriangleCount < 1) {
      fail("resolver", `${key}: the fixture carries no prepared triangle count`);
    } else {
      const request: geometry.GeometryPolicyResolutionRequest = {
        role,
        relevance,
        precisionLevel: level,
        preparedBounds: { min: [0, 0, 0], max: [fixture.boundsDiagonal, 0, 0] },
        preparedTriangleCount: fixture.preparedTriangleCount,
        attributePresence: { normal: fixture.hasNormal, texcoordSet0: fixture.hasUv },
      };
      const outcome = geometry.resolveGeometryPolicy(request, catalog);
      if (outcome.kind === "RESOLVED") {
        resolution = outcome.resolution;
        determinismRequests += 1;
        const again = geometry.resolveGeometryPolicy(request, catalog);
        if (again.kind !== "RESOLVED" || JSON.stringify(again.resolution) !== JSON.stringify(outcome.resolution)) determinismMismatches += 1;
        resolutions.push(outcome.resolution);
      } else {
        fail("resolver", `${key}: the request was refused (${outcome.code}): ${outcome.reason}`);
      }
    }
    resolutionCache.set(key, resolution);
    return resolution;
  };

  // --- 4 + 6b. gate coverage of the benign measurements through the real resolver -----------------------------------------------------------------------
  const gateViolations: DGateCoverViolation[] = [];
  const limitMismatches: string[] = [];
  let gateCellChecks = 0;
  let flaggedMeasureChecks = 0;
  let flaggedByUnspecifiedRole = 0;
  let flaggedByUnspecifiedRelevance = 0;
  let flaggedByBoth = 0;
  const flaggedByKind: Record<string, number> = {};
  const resolverLoosenings: string[] = [];
  let resolverChecks = 0;
  const cellsByKind = new Map<DGateLimitKind, readonly Json[]>(D_GATE_LIMIT_KINDS.map((kind) => [kind, rawCellsOf(evidence, `gateLimit.${kind}`)] as const));
  for (const fixture of fixtures) {
    for (const relevance of D_MEASURED_RELEVANCES) {
      const explicit = resolve(fixture, fixture.role, relevance, "PRECISION_NONE");
      const unspecifiedRole = resolve(fixture, "UNSPECIFIED", relevance, "PRECISION_NONE");
      const unspecifiedRelevance = resolve(fixture, fixture.role, "UNSPECIFIED", "PRECISION_NONE");
      const unspecifiedBoth = resolve(fixture, "UNSPECIFIED", "UNSPECIFIED", "PRECISION_NONE");
      if (explicit === undefined || unspecifiedRole === undefined || unspecifiedRelevance === undefined || unspecifiedBoth === undefined) continue;
      // UNSPECIFIED never loosens, as the resolver emits it
      for (const [label, stricter] of [["UNSPECIFIED role", unspecifiedRole], ["UNSPECIFIED relevance", unspecifiedRelevance], ["UNSPECIFIED role and relevance", unspecifiedBoth]] as const) {
        for (const tier of D_TIERS) {
          resolverChecks += 1;
          if (stricter.tiers[tier].targetError > explicit.tiers[tier].targetError) resolverLoosenings.push(`${fixture.id}/${relevance}/${tier}: ${label} targetError ${String(stricter.tiers[tier].targetError)} > explicit ${String(explicit.tiers[tier].targetError)}`);
          for (const kind of D_GATE_LIMIT_KINDS) {
            resolverChecks += 1;
            const strict = stricter.tiers[tier].gateConstraints[kind]?.limit;
            const loose = explicit.tiers[tier].gateConstraints[kind]?.limit;
            if (strict === undefined || loose === undefined) resolverLoosenings.push(`${fixture.id}/${relevance}/${tier}/${kind}: ${label}: a gate constraint is missing`);
            else if (strict > loose) resolverLoosenings.push(`${fixture.id}/${relevance}/${tier}/${kind}: ${label} limit ${String(strict)} > explicit ${String(loose)}`);
          }
        }
      }
      for (const kind of D_GATE_LIMIT_KINDS) {
        for (const cell of cellsByKind.get(kind) ?? []) {
          const cellRole = asString(cell["role"]);
          const cellTier = asString(cell["tier"]);
          const cellRelevance = asString(cell["relevance"]);
          if (cellRole !== fixture.role || cellRelevance !== relevance || !isTier(cellTier)) continue;
          const measures = cell["benignMeasures"];
          if (!isRecord(measures)) continue;
          const measure = asNumber(measures[fixture.id]);
          if (measure === undefined) continue;
          gateCellChecks += 1;
          const limit = explicit.tiers[cellTier].gateConstraints[kind]?.limit;
          if (limit === undefined) {
            limitMismatches.push(`${fixture.id}/${relevance}/${cellTier}/${kind}: the resolver emitted no constraint`);
            continue;
          }
          const stored = valueAt(`gateLimit.${kind}`, fixture.role, cellTier, relevance);
          const recomputed = typeof stored === "number" && fixture.preparedTriangleCount !== null ? expectedResolvedLimit(kind, stored, fixture.preparedTriangleCount) : undefined;
          if (recomputed === undefined || recomputed !== limit) limitMismatches.push(`${fixture.id}/${relevance}/${cellTier}/${kind}: resolver limit ${String(limit)} != recomputed ${String(recomputed)} from catalog value ${String(stored)}`);
          if (measure > limit) gateViolations.push({ fixtureId: fixture.id, role: fixture.role, tier: cellTier, relevance, kind, measure, resolvedLimit: limit });
          // how many benign measurements would the UNSPECIFIED limits flag (REPORTED only)
          flaggedMeasureChecks += 1;
          const roleLimit = unspecifiedRole.tiers[cellTier].gateConstraints[kind]?.limit;
          const relevanceLimit = unspecifiedRelevance.tiers[cellTier].gateConstraints[kind]?.limit;
          const bothLimit = unspecifiedBoth.tiers[cellTier].gateConstraints[kind]?.limit;
          if (roleLimit !== undefined && measure > roleLimit) flaggedByUnspecifiedRole += 1;
          if (relevanceLimit !== undefined && measure > relevanceLimit) flaggedByUnspecifiedRelevance += 1;
          if (bothLimit !== undefined && measure > bothLimit) {
            flaggedByBoth += 1;
            bump(flaggedByKind, kind);
          }
        }
      }
    }
  }
  limitMismatches.sort();
  resolverLoosenings.sort();
  for (const violation of gateViolations) fail("gateCoverage", `${violation.fixtureId} ${violation.role}/${violation.tier}/${violation.relevance} ${violation.kind}: benign measure ${String(violation.measure)} exceeds the resolved limit ${String(violation.resolvedLimit)}`);
  for (const message of limitMismatches) fail("gateCoverage", message);
  for (const message of resolverLoosenings) fail("unspecified", `the resolver loosens: ${message}`);

  // --- 5. attribute-limit coverage ----------------------------------------------------------------------------------------------------------------
  const attributeViolations: string[] = [];
  const attributeResolverMismatches: string[] = [];
  let attributeCellChecks = 0;
  let notRequestedCells = 0;
  const attributeSpecs: readonly { readonly family: string; readonly kind: "NORMAL_QUANTIZATION_DEVIATION" | "INTRODUCED_UV_DEGENERACY"; readonly quantizationFamily: string }[] = [
    { family: "gateLimit.NORMAL_QUANTIZATION_DEVIATION", kind: "NORMAL_QUANTIZATION_DEVIATION", quantizationFamily: "precision.NORMAL" },
    { family: "gateLimit.INTRODUCED_UV_DEGENERACY", kind: "INTRODUCED_UV_DEGENERACY", quantizationFamily: "precision.TEXCOORD" },
  ];
  for (const spec of attributeSpecs) {
    for (const cell of rawCellsOf(evidence, spec.family)) {
      const role = asString(cell["role"]);
      const level = asString(cell["level"]);
      const relevance = asString(cell["relevance"]);
      if (!isMeasuredRole(role) || !isMeasuredLevel(level) || !isMeasuredRelevance(relevance)) {
        attributeViolations.push(`${spec.family}: a raw cell has an unreadable role / level / relevance`);
        continue;
      }
      attributeCellChecks += 1;
      const benignMax = cell["benignMax"] === null ? null : asNumber(cell["benignMax"]);
      const catalogValue = valueAt(spec.family, role, level, relevance);
      if (typeof catalogValue !== "number") attributeViolations.push(`${spec.family}/${role}/${level}/${relevance}: the catalog limit is not a number (${String(catalogValue)})`);
      else if (benignMax !== undefined && benignMax !== null && benignMax > catalogValue) attributeViolations.push(`${spec.family}/${role}/${level}/${relevance}: benign maximum ${String(benignMax)} exceeds the catalog limit ${String(catalogValue)}`);
      const fixture = fixtures.find((candidate) => candidate.role === role && candidate.hasNormal && candidate.hasUv && candidate.preparedTriangleCount !== null);
      if (fixture === undefined) continue;
      const resolution = resolve(fixture, role, relevance, level);
      if (resolution === undefined) continue;
      const quantization = valueAt(spec.quantizationFamily, role, level, relevance);
      for (const tier of D_TIERS) {
        const constraint = resolution.tiers[tier].gateConstraints[spec.kind];
        if (quantization === null || quantization === undefined) {
          if (constraint !== undefined) attributeResolverMismatches.push(`${spec.family}/${role}/${level}/${relevance}/${tier}: a limit was emitted although ${spec.quantizationFamily} is NONE`);
          else if (tier === "Conservative") notRequestedCells += 1;
        } else if (constraint === undefined) {
          attributeResolverMismatches.push(`${spec.family}/${role}/${level}/${relevance}/${tier}: no limit was emitted although ${spec.quantizationFamily} quantizes`);
        } else if (constraint.limit !== catalogValue) {
          attributeResolverMismatches.push(`${spec.family}/${role}/${level}/${relevance}/${tier}: resolver limit ${String(constraint.limit)} != catalog value ${String(catalogValue)}`);
        }
      }
    }
  }
  attributeViolations.sort();
  attributeResolverMismatches.sort();
  for (const message of attributeViolations) fail("attributeCoverage", message);
  for (const message of attributeResolverMismatches) fail("attributeCoverage", message);

  // The precision levels through the resolver once per (role, relevance) so provenance covers the precision cells too.
  for (const role of [...D_ROLES]) {
    const fixture = fixtures.find((candidate) => candidate.hasNormal && candidate.hasUv && candidate.preparedTriangleCount !== null && (role === "UNSPECIFIED" || candidate.role === role));
    if (fixture === undefined) continue;
    for (const relevance of D_RELEVANCES) for (const level of D_MEASURED_PRECISION_LEVELS) resolve(fixture, role, relevance, level);
  }

  // --- 7. provenance ------------------------------------------------------------------------------------------------------------------------------
  const provenanceProblems: string[] = [];
  const checkedNumbers = new Set<string>();
  for (const resolution of resolutions) {
    for (const reference of resolution.numbers) {
      if (checkedNumbers.has(reference.parameterId)) continue;
      checkedNumbers.add(reference.parameterId);
      const entry = entryById.get(reference.parameterId);
      const record = geometry.findGeometryPolicyProvenance(catalog, reference.parameterId);
      if (entry === undefined || record === undefined) provenanceProblems.push(`${reference.parameterId}: an emitted number has no catalog entry / provenance record`);
      else if (record.status !== reference.status || record.derivation !== reference.derivation || !sameValue(record.value, reference.value)) provenanceProblems.push(`${reference.parameterId}: the resolution's reference differs from the provenance record`);
      else if (record.measurementDigest.length === 0 || record.selectionRule.length === 0 || record.units.length === 0) provenanceProblems.push(`${reference.parameterId}: the provenance record is incomplete`);
    }
  }
  provenanceProblems.sort();
  for (const message of provenanceProblems) fail("provenance", message);
  if (determinismMismatches > 0) fail("determinism", `${String(determinismMismatches)} equal request(s) produced different resolutions`);

  // --- 9. controls: every damaging-control row re-evaluated through the real resolver ------------------------------------------------------------------
  const controlRecords = recordsOf(evidence.controls);
  const fixtureById = new Map(fixtures.map((fixture) => [fixture.id, fixture] as const));
  const reevaluatedByVerdict: Record<string, number> = {};
  const byClassAndVerdict: Record<string, number> = {};
  const verdictMismatches: string[] = [];
  const potentialGateGaps: string[] = [];
  const damagingNotFiring: string[] = [];
  let verdictChangedByAssembly = 0;
  const benignMaxFlipped = evidence.selectionRuleParameters.benignMaxFlippedAreaFraction;
  for (const control of controlRecords) {
    const fixtureId = asString(control["fixtureId"]) ?? "?";
    const role = asString(control["role"]);
    const relevance = asString(control["relevance"]);
    const controlClass = asString(control["class"]) ?? "?";
    const retention = asNumber(control["retention"]) ?? null;
    const label = `${fixtureId} ${String(role)}/${String(relevance)} retention ${String(retention)}`;
    const fixture = fixtureById.get(fixtureId);
    const measures = control["measures"];
    if (fixture === undefined || !isMeasuredRole(role) || !isMeasuredRelevance(relevance) || !isRecord(measures)) {
      verdictMismatches.push(`${label}: the control record is unreadable (fixture, role, relevance or measures)`);
      continue;
    }
    const resolution = resolve(fixture, role, relevance, "PRECISION_NONE");
    if (resolution === undefined) continue;
    const fired: string[] = [];
    let evaluated = false;
    for (const kind of D_GATE_LIMIT_KINDS) {
      const measure = asNumber(measures[kind]);
      const limit = resolution.tiers.Aggressive.gateConstraints[kind]?.limit;
      if (measure === undefined || limit === undefined) continue;
      evaluated = true;
      if (measure > limit) fired.push(kind);
    }
    const verdict = !evaluated ? "NOT_EVALUATED" : fired.length > 0 ? "FIRES" : "PASSES_ALL_GATES";
    bump(reevaluatedByVerdict, verdict);
    bump(byClassAndVerdict, `${controlClass} -> ${verdict}`);
    const recordedFired = Array.isArray(control["firedKinds"]) ? (control["firedKinds"] as readonly unknown[]).filter((kind): kind is string => typeof kind === "string") : [];
    if (asString(control["verdict"]) !== verdict || JSON.stringify(recordedFired) !== JSON.stringify(fired)) verdictMismatches.push(`${label}: the evidence says ${String(control["verdict"])} [${recordedFired.join(",")}], the real resolver says ${verdict} [${fired.join(",")}]`);
    if (asString(control["verdictAtRawSelection"]) !== asString(control["verdict"])) verdictChangedByAssembly += 1;
    if (controlClass === "DAMAGING" && verdict !== "FIRES") {
      damagingNotFiring.push(label);
      const flipped = asNumber(control["flippedAreaFraction"]);
      const belowEpsilon = asNumber(control["sliverBelowEpsilonCount"]) ?? 0;
      const near = asNumber(control["sliverNearCount"]) ?? 0;
      if ((flipped !== undefined && flipped >= benignMaxFlipped) || belowEpsilon > 0 || near > 0) potentialGateGaps.push(label);
    }
  }
  verdictMismatches.sort();
  damagingNotFiring.sort();
  potentialGateGaps.sort();
  for (const message of verdictMismatches) fail("controls", message);
  for (const gap of potentialGateGaps) fail("controls", `POTENTIAL_GATE_GAP ${gap}`);
  for (const finding of evidence.findings) if (finding.startsWith("POTENTIAL_GATE_GAP")) fail("controls", `the evidence reports ${finding}`);

  // --- 10. budget independence (D11) ----------------------------------------------------------------------------------------------------------------
  const shippedNumbersDigest = catalogNumbersDigest(catalog);
  const recordedBudget = readBudgetIndependenceEvidence(evidence.budgetIndependence);
  let budgetIndependence: DCatalogValidationReport["budgetIndependence"];
  if (recordedBudget === null) {
    fail("budgetIndependence", "the evidence carries no (or a malformed) budget-independence block; independence of the catalog's candidates from the execution budget is unproven");
    budgetIndependence = { present: false, verdict: null, caseCount: 0, comparedTierCount: 0, mismatchCount: 0, oneSidedCount: 0, skippedCases: [], shippedCatalogNumbersDigest: shippedNumbersDigest, provenCatalogNumbersDigest: null, catalogNumbersMatch: false };
  } else {
    // Nothing recorded is trusted: the case verdicts and counts are recomputed from the recorded tier observations with the pure comparator.
    const rederived = summarizeBudgetIndependence({
      profiles: recordedBudget.profiles,
      catalogNumbersDigest: recordedBudget.catalogNumbersDigest,
      cases: recordedBudget.cases.map((entry) => rederiveBudgetCaseEvidence(entry)),
    });
    const skippedCases = recordedBudget.cases.filter((entry) => entry.status === "SKIPPED").map((entry) => `${entry.caseId} (${String(entry.skipReason)})`);
    const catalogNumbersMatch = recordedBudget.catalogNumbersDigest === shippedNumbersDigest;
    if (rederived.verdict !== recordedBudget.verdict) fail("budgetIndependence", `the recorded verdict ${recordedBudget.verdict} differs from the verdict re-derived from the recorded cases (${rederived.verdict})`);
    if (rederived.comparedTierCount !== recordedBudget.comparedTierCount || rederived.mismatchCount !== recordedBudget.mismatchCount || rederived.oneSidedCount !== recordedBudget.oneSidedCount) fail("budgetIndependence", "the recorded counts differ from the counts re-derived from the recorded cases");
    if (rederived.verdict !== "INDEPENDENT") fail("budgetIndependence", `the re-derived verdict is ${rederived.verdict}, not INDEPENDENT`);
    if (rederived.mismatchCount > 0) fail("budgetIndependence", `${String(rederived.mismatchCount)} tier(s) differ between budgets: a NEW IDENTITY ISSUE`);
    if (rederived.oneSidedCount > 0) fail("budgetIndependence", `${String(rederived.oneSidedCount)} tier(s) succeeded under one budget only`);
    for (const skipped of skippedCases) fail("budgetIndependence", `proof case skipped: ${skipped}`);
    if (!catalogNumbersMatch) fail("budgetIndependence", `the proof ran through catalog numbers ${recordedBudget.catalogNumbersDigest}, the shipped catalog's numbers digest is ${shippedNumbersDigest}`);
    budgetIndependence = {
      present: true,
      verdict: rederived.verdict,
      caseCount: recordedBudget.cases.length,
      comparedTierCount: rederived.comparedTierCount,
      mismatchCount: rederived.mismatchCount,
      oneSidedCount: rederived.oneSidedCount,
      skippedCases,
      shippedCatalogNumbersDigest: shippedNumbersDigest,
      provenCatalogNumbersDigest: recordedBudget.catalogNumbersDigest,
      catalogNumbersMatch,
    };
  }

  return {
    validationVersion: D_CATALOG_VALIDATION_VERSION,
    evidenceDigest: evidence.logicalDigest,
    catalogEvidenceDigest: catalog.evidenceDigest,
    completeness: {
      expectedCount: expected.length,
      catalogCount: entryById.size,
      evidenceCount: evidence.parameters.length,
      missingFromCatalog,
      unexpectedInCatalog,
      duplicatesInCatalog: [...duplicates].sort(),
      evidenceMismatches,
      identifierBuilderMismatches,
    },
    vocabulary: { statusCounts: sortedCounts(statusCounts), derivationCounts: sortedCounts(derivationCounts), problems: vocabularyProblems },
    monotonicity: { checks: monotonicityChecks, violations: monotonicityViolations },
    unspecified: {
      equalityChecks,
      equalityViolations,
      resolverChecks,
      resolverLoosenings,
      benignFlagged: { measureChecks: flaggedMeasureChecks, flaggedByUnspecifiedRole, flaggedByUnspecifiedRelevance, flaggedByBothUnspecified: flaggedByBoth, byKindWithBothUnspecified: sortedCounts(flaggedByKind) },
    },
    gateCoverage: { resolutions: resolutionCache.size, cellChecks: gateCellChecks, violations: gateViolations, limitMismatches },
    attributeCoverage: { cellChecks: attributeCellChecks, violations: attributeViolations, resolverMismatches: attributeResolverMismatches, notRequestedCells },
    provenance: { resolutions: resolutions.length, numbersChecked: checkedNumbers.size, problems: provenanceProblems },
    determinism: { requests: determinismRequests, mismatches: determinismMismatches },
    controls: { total: controlRecords.length, reevaluatedByVerdict: sortedCounts(reevaluatedByVerdict), byClassAndVerdict: sortedCounts(byClassAndVerdict), verdictMismatches, damagingNotFiring, potentialGateGaps, verdictChangedByAssembly },
    budgetIndependence,
    problems,
    verdict: problems.length === 0 ? "VALID" : "INVALID",
  };
}
