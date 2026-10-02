/**
 * RSP-6G-D: the PURE, DETERMINISTIC policy resolver.
 *
 * One explicit request (role, relevance, precision level, the prepared
 * bounds, the EXACT prepared triangle count, the attribute presence) plus one
 * explicit catalog in; one plain-data resolution out: the role-specific DF-1
 * retention policy, the calibrated rig raster policy, the thin-part policy, the
 * preservation intent, the per-tier `targetError` and full-coverage gate
 * constraints, and the resolved Geometry Precision -- every number ABSOLUTE and
 * every number accompanied by the reference of the catalog entry it came from.
 *
 * WHAT THIS MODULE DOES NOT DO.
 *  - No calibration, no search and no retry: it looks cells up. Where a cell
 *    is missing or unusable it refuses with a named code; it never substitutes
 *    a default, never clamps, never "falls back to the nearest cell".
 *  - No profile, preset or creator-facing choice is read (there is none to
 *    read): the request is the whole input, the catalog is the whole table.
 *  - No role or relevance inference; `UNSPECIFIED` is looked up like any
 *    other value (the catalog derived it as the most conservative reading and
 *    the evidence says so), so it can never loosen anything.
 *  - No recommendation, ranking, best-tier choice or adoption (RSP-6G-E).
 *  - No I/O, no clock, no randomness, no global mutable state. (The one
 *    module-level `WeakMap` memoizes a catalog's index by object identity;
 *    it is referentially transparent and never observable.)
 *
 * ARITHMETIC (documented, single rule each):
 *  - absolute position step = Number((diagonal * fraction).toPrecision(9)),
 *    `diagonal` the Euclidean length of `max - min` of the prepared bounds;
 *  - an absolute count limit from a rate = 0 for a rate of 0, otherwise
 *    `ceil(rate * preparedTriangleCount - 1e-9)`; ratio and radian limits
 *    are used as stored.
 */
import { CANDIDATE_LADDER_TIERS, type CandidateLadderTier } from "./candidate-ladder-version.ts";
import { NORMAL_QUANTIZATION_MAX_LEVELS } from "./geometry-attribute-quantization-types.ts";
import { isFullCoverageIncompleteEvidenceAction, type FullCoverageConstraintValues } from "./geometry-full-coverage-gate-policy.ts";
import {
  isGeometryPolicyCalibrationStatus,
  isGeometryPolicyDerivation,
  type GeometryPolicyCatalog,
  type GeometryPolicyCatalogEntry,
  type GeometryPolicyCatalogFamily,
  type GeometryPolicyProvenanceRecord,
  type GeometryPolicyResolution,
  type GeometryPolicyResolutionInvalidCode,
  type GeometryPolicyResolutionOutcome,
  type GeometryPolicyResolutionRequest,
  type GeometryPolicyValue,
  type GeometryResolvedNumberReference,
  type GeometryResolvedNormalPolicy,
  type GeometryResolvedPositionPolicy,
  type GeometryResolvedSimplificationIntent,
  type GeometryResolvedTexcoordPolicy,
  type GeometryResolvedTierPolicy,
} from "./geometry-policy-types.ts";
import {
  GEOMETRY_POLICY_CATALOG_STATUS_LABEL,
  GEOMETRY_POLICY_CATALOG_VERSION,
  GEOMETRY_POLICY_RESOLVER_VERSION,
} from "./geometry-policy-version.ts";
import { isGeometryAssetRole, isGeometryRelevanceHint } from "./geometry-policy-vocabulary.ts";
import { isGeometryPrecisionIntent, type GeometryPrecisionIntent } from "./geometry-precision-types.ts";
import { GEOMETRY_PRESERVATION_GATE_COVERAGE_KINDS, type GeometryPreservationGateCoverageKind } from "./geometry-preservation-gate-coverage.ts";
import { isGeometryPreservationConstraintViolationDisposition, type GeometryPreservationConstraintViolationDisposition } from "./geometry-preservation-types.ts";
import type { GeometryReferenceRigRasterPolicy } from "./geometry-reference-rig-types.ts";
import { findGeometryTargetResolutionPolicyInvalidity, type GeometryTargetResolutionPolicy, type GeometryTargetRetentionTable } from "./geometry-target-resolution.ts";

/** `rsp6g.geometry.<family>.<dotted parts>`: the stable identifier of every catalog entry. */
export const GEOMETRY_POLICY_PARAMETER_ID_PREFIX = "rsp6g.geometry" as const;
export function geometryPolicyParameterId(family: string, ...parts: readonly string[]): string {
  return [GEOMETRY_POLICY_PARAMETER_ID_PREFIX, family, ...parts].join(".");
}

/**
 * The gate kinds whose stored limit is a COUNT rate over the prepared triangle count. The ratio kinds (silhouette XOR, lost silhouette) and the
 * thin-region component count are stored as they are: a thin-component count is a property of the silhouette image at the calibrated raster, not of
 * the triangle count, so its catalog value is an absolute count that passes through unchanged (RSP-6G-D protocol amendment PA-6).
 */
const COUNT_RATE_GATE_KINDS: ReadonlySet<GeometryPreservationGateCoverageKind> = new Set<GeometryPreservationGateCoverageKind>([
  "MISSING_UV_SEAM_EDGES",
  "MISSING_MATERIAL_BOUNDARY_EDGES",
  "INTRODUCED_DEGENERACY",
  "COLLAPSED_PROTECTED_EDGES",
]);
/** The base kinds EVERY full-coverage tier requires (a tier's required set is these plus the attribute kinds its quantization asks for). */
const BASE_GATE_KINDS: readonly GeometryPreservationGateCoverageKind[] = GEOMETRY_PRESERVATION_GATE_COVERAGE_KINDS.filter(
  (kind) => kind !== "NORMAL_QUANTIZATION_DEVIATION" && kind !== "INTRODUCED_UV_DEGENERACY",
);

/** A count limit expressed as a rate resolves to `ceil(rate * preparedTriangleCount - 1e-9)`; a rate of 0 is exactly 0. */
export function resolveGeometryAbsoluteCountLimit(rate: number, preparedTriangleCount: number): number {
  if (rate <= 0) return 0;
  return Math.ceil(rate * preparedTriangleCount - 1e-9);
}

/** The absolute position step of a diagonal fraction: `Number((diagonal * fraction).toPrecision(9))`. */
export function resolveGeometryAbsolutePositionStep(diagonal: number, fraction: number): number {
  return Number((diagonal * fraction).toPrecision(9));
}

// ---------------------------------------------------------------------------
// catalog index and structural validity
// ---------------------------------------------------------------------------

interface IndexedEntry {
  readonly entry: GeometryPolicyCatalogEntry;
  readonly family: GeometryPolicyCatalogFamily;
}
type CatalogIndex = { readonly kind: "INDEXED"; readonly byId: ReadonlyMap<string, IndexedEntry> } | { readonly kind: "INVALID"; readonly reason: string };

/** `Array.isArray` narrows a `readonly T[]` to `any[]`; this guard keeps the element type. */
function isReadonlyArray(value: unknown): value is readonly unknown[] {
  return Array.isArray(value);
}

function isPlainValue(value: unknown): value is GeometryPolicyValue {
  return value === null || typeof value === "boolean" || typeof value === "string" || (typeof value === "number" && Number.isFinite(value));
}

function buildCatalogIndex(catalog: GeometryPolicyCatalog): CatalogIndex {
  const invalid = (reason: string): CatalogIndex => ({ kind: "INVALID", reason });
  if (catalog === null || typeof catalog !== "object") return invalid("catalog must be an object.");
  if (catalog.catalogVersion !== GEOMETRY_POLICY_CATALOG_VERSION) return invalid(`catalogVersion must be ${String(GEOMETRY_POLICY_CATALOG_VERSION)}; got ${JSON.stringify(catalog.catalogVersion)}.`);
  if (catalog.statusLabel !== GEOMETRY_POLICY_CATALOG_STATUS_LABEL) return invalid(`statusLabel must be ${String(GEOMETRY_POLICY_CATALOG_STATUS_LABEL)}; got ${JSON.stringify(catalog.statusLabel)}.`);
  if (typeof catalog.evidenceDigest !== "string" || catalog.evidenceDigest.length === 0) return invalid("evidenceDigest must be a non-empty string.");
  if (!isReadonlyArray(catalog.families) || catalog.families.length === 0) return invalid("catalog.families must be a non-empty array.");

  const byId = new Map<string, IndexedEntry>();
  const familyKeys = new Set<string>();
  for (const family of catalog.families) {
    if (typeof family.family !== "string" || family.family.length === 0) return invalid("every family needs a non-empty family key.");
    if (familyKeys.has(family.family)) return invalid(`duplicate family key ${family.family}.`);
    familyKeys.add(family.family);
    if (typeof family.units !== "string" || family.units.length === 0) return invalid(`family ${family.family} needs non-empty units.`);
    if (typeof family.selectionRule !== "string" || family.selectionRule.length === 0) return invalid(`family ${family.family} needs a non-empty selectionRule.`);
    if (typeof family.measurementDigest !== "string" || family.measurementDigest.length === 0) return invalid(`family ${family.family} needs a non-empty measurementDigest.`);
    if (family.gridId !== null && catalog.grids[family.gridId] === undefined) return invalid(`family ${family.family} names unknown grid ${family.gridId}.`);
    if (!isReadonlyArray(family.entries) || family.entries.length === 0) return invalid(`family ${family.family} has no entries.`);
    const familyPrefix = geometryPolicyParameterId(family.family);
    for (const entry of family.entries) {
      if (typeof entry.parameterId !== "string" || !entry.parameterId.startsWith(familyPrefix)) {
        return invalid(`entry ${String(entry.parameterId)} does not belong to family ${family.family} (its id must start with ${familyPrefix}).`);
      }
      if (byId.has(entry.parameterId)) return invalid(`duplicate parameterId ${entry.parameterId}.`);
      if (!isGeometryPolicyCalibrationStatus(entry.status)) return invalid(`entry ${entry.parameterId} has an unknown status ${JSON.stringify(entry.status)}.`);
      if (!isGeometryPolicyDerivation(entry.derivation)) return invalid(`entry ${entry.parameterId} has an unknown derivation ${JSON.stringify(entry.derivation)}.`);
      if (!isPlainValue(entry.value)) return invalid(`entry ${entry.parameterId} has a non-finite or non-plain value.`);
      if (!isPlainValue(entry.selectedCandidate)) return invalid(`entry ${entry.parameterId} has a non-finite or non-plain selectedCandidate.`);
      if (entry.status === "CALIBRATED" && entry.value === null) return invalid(`entry ${entry.parameterId} is CALIBRATED but carries no value (a NONE policy is NONE_WITH_EVIDENCE).`);
      if (entry.fixtureSetId !== null && catalog.fixtureSets[entry.fixtureSetId] === undefined) return invalid(`entry ${entry.parameterId} names unknown fixture set ${entry.fixtureSetId}.`);
      if (entry.bindingFixtureSetId !== null && catalog.fixtureSets[entry.bindingFixtureSetId] === undefined) return invalid(`entry ${entry.parameterId} names unknown fixture set ${entry.bindingFixtureSetId}.`);
      byId.set(entry.parameterId, { entry, family });
    }
  }
  return { kind: "INDEXED", byId };
}

const catalogIndexCache = new WeakMap<GeometryPolicyCatalog, CatalogIndex>();
function indexOf(catalog: GeometryPolicyCatalog): CatalogIndex {
  const cached = catalogIndexCache.get(catalog);
  if (cached !== undefined) return cached;
  const built = buildCatalogIndex(catalog);
  catalogIndexCache.set(catalog, built);
  return built;
}

/** Structural validity of a catalog (closed vocabularies, unique ids, resolvable grid / fixture-set references). `undefined` means valid. Pure. */
export function findGeometryPolicyCatalogInvalidity(catalog: GeometryPolicyCatalog): string | undefined {
  const index = indexOf(catalog);
  return index.kind === "INVALID" ? index.reason : undefined;
}

/** The full flat provenance of one catalog entry, or `undefined` when the id is unknown (or the catalog is structurally invalid). Pure. */
export function findGeometryPolicyProvenance(catalog: GeometryPolicyCatalog, parameterId: string): GeometryPolicyProvenanceRecord | undefined {
  const index = indexOf(catalog);
  if (index.kind !== "INDEXED") return undefined;
  const indexed = index.byId.get(parameterId);
  if (indexed === undefined) return undefined;
  const { entry, family } = indexed;
  return {
    parameterId: entry.parameterId,
    catalogVersion: catalog.catalogVersion,
    family: family.family,
    value: entry.value,
    units: family.units,
    role: entry.role,
    relevance: entry.relevance,
    context: entry.context,
    status: entry.status,
    derivation: entry.derivation,
    fixtureIds: entry.fixtureSetId === null ? [] : (catalog.fixtureSets[entry.fixtureSetId] ?? []),
    bindingFixtureIds: entry.bindingFixtureSetId === null ? [] : (catalog.fixtureSets[entry.bindingFixtureSetId] ?? []),
    testedCandidateValues: family.gridId === null ? [] : (catalog.grids[family.gridId] ?? []),
    selectedCandidate: entry.selectedCandidate,
    selectionRule: family.selectionRule,
    measurementDigest: family.measurementDigest,
    limitation: entry.limitation,
  };
}

/** Every provenance record of a catalog in family-then-entry order (the machine-readable expansion a validator or report reads). Pure. */
export function listGeometryPolicyProvenance(catalog: GeometryPolicyCatalog): readonly GeometryPolicyProvenanceRecord[] {
  const records: GeometryPolicyProvenanceRecord[] = [];
  for (const family of catalog.families) {
    for (const entry of family.entries) {
      const record = findGeometryPolicyProvenance(catalog, entry.parameterId);
      if (record !== undefined) records.push(record);
    }
  }
  return records;
}

// ---------------------------------------------------------------------------
// resolution
// ---------------------------------------------------------------------------

class ResolutionRefusal extends Error {
  public readonly code: GeometryPolicyResolutionInvalidCode;
  public constructor(code: GeometryPolicyResolutionInvalidCode, reason: string) {
    super(reason);
    this.name = "ResolutionRefusal";
    this.code = code;
  }
}

function deepFreeze<T>(value: T): T {
  if (value !== null && typeof value === "object" && !Object.isFrozen(value)) {
    for (const child of Object.values(value as Record<string, unknown>)) deepFreeze(child);
    Object.freeze(value);
  }
  return value;
}

type ExplicitRelevance = "CLOSE_VIEW" | "MID_VIEW" | "DISTANT";
const NON_NONE_PRECISION_LEVELS: ReadonlySet<GeometryPrecisionIntent> = new Set<GeometryPrecisionIntent>(["PRECISION_HIGH", "PRECISION_MEDIUM", "PRECISION_COARSE"]);

function isFinitePositive(value: number): boolean {
  return Number.isFinite(value) && value > 0;
}
function isFiniteNonNegative(value: number): boolean {
  return Number.isFinite(value) && value >= 0;
}
function isPositiveInteger(value: number): boolean {
  return Number.isInteger(value) && value > 0;
}
function isRetentionFraction(value: number): boolean {
  return Number.isFinite(value) && value > 0 && value <= 1;
}

function validateRequest(request: GeometryPolicyResolutionRequest): number {
  if (!isGeometryAssetRole(request.role)) {
    throw new ResolutionRefusal("INVALID_ROLE", `role must be a member of the closed role vocabulary; got ${JSON.stringify(request.role)}.`);
  }
  if (!isGeometryRelevanceHint(request.relevance)) {
    throw new ResolutionRefusal("INVALID_RELEVANCE", `relevance must be a member of the closed relevance vocabulary; got ${JSON.stringify(request.relevance)}.`);
  }
  if (!isGeometryPrecisionIntent(request.precisionLevel)) {
    throw new ResolutionRefusal("INVALID_PRECISION_LEVEL", `precisionLevel must be PRECISION_NONE, PRECISION_HIGH, PRECISION_MEDIUM or PRECISION_COARSE; got ${JSON.stringify(request.precisionLevel)}.`);
  }
  const bounds = request.preparedBounds;
  const finiteTriple = (triple: readonly number[] | undefined): boolean => Array.isArray(triple) && triple.length === 3 && triple.every((component) => typeof component === "number" && Number.isFinite(component));
  if (bounds === null || typeof bounds !== "object" || !finiteTriple(bounds.min) || !finiteTriple(bounds.max)) {
    throw new ResolutionRefusal("INVALID_BOUNDS", "preparedBounds must carry finite min and max triples.");
  }
  const extents = [0, 1, 2].map((axis) => (bounds.max[axis] ?? 0) - (bounds.min[axis] ?? 0));
  if (extents.some((extent) => extent < 0)) {
    throw new ResolutionRefusal("INVALID_BOUNDS", "preparedBounds.max must not be below preparedBounds.min on any axis.");
  }
  const diagonal = Math.hypot(...extents);
  if (!Number.isFinite(diagonal) || diagonal <= 0) {
    throw new ResolutionRefusal("INVALID_BOUNDS", "preparedBounds must have a positive, finite diagonal (a point-like primitive has no scale to resolve against).");
  }
  if (!Number.isInteger(request.preparedTriangleCount) || request.preparedTriangleCount < 1) {
    throw new ResolutionRefusal("INVALID_PREPARED_TRIANGLE_COUNT", `preparedTriangleCount must be a positive integer read from the exact RSP-6B preparation evidence; got ${String(request.preparedTriangleCount)}.`);
  }
  const presence = request.attributePresence;
  if (presence === null || typeof presence !== "object" || typeof presence.normal !== "boolean" || typeof presence.texcoordSet0 !== "boolean") {
    throw new ResolutionRefusal("INVALID_ATTRIBUTE_PRESENCE", "attributePresence must carry boolean normal and texcoordSet0 members.");
  }
  return diagonal;
}

interface Lookup {
  readonly entry: (parameterId: string) => GeometryPolicyCatalogEntry;
  readonly numeric: (parameterId: string, accept: (value: number) => boolean, what: string) => number;
  readonly text: <T extends string>(parameterId: string, allowed: readonly T[]) => T;
  readonly flag: (parameterId: string) => boolean;
  readonly idsWithPrefix: (prefix: string) => readonly string[];
  readonly references: () => readonly GeometryResolvedNumberReference[];
  readonly notes: () => readonly string[];
}

const NOTE_DERIVATIONS: ReadonlySet<string> = new Set(["BORROWED_FROM_MEASURED_ROLE", "MONOTONICITY_CLOSURE", "UNSPECIFIED_MOST_CONSERVATIVE", "LARGEST_TESTED_CANDIDATE_FALLBACK", "DECLARED_NOT_CALIBRATED"]);

function makeLookup(byId: ReadonlyMap<string, IndexedEntry>): Lookup {
  const references = new Map<string, GeometryResolvedNumberReference>();
  const noteById = new Map<string, string>();
  const entry = (parameterId: string): GeometryPolicyCatalogEntry => {
    const found = byId.get(parameterId);
    if (found === undefined) {
      throw new ResolutionRefusal("CATALOG_INCOMPLETE", `the catalog has no entry ${parameterId}; there is no default to fall back to.`);
    }
    const { entry: catalogEntry } = found;
    if (!references.has(parameterId)) {
      references.set(parameterId, { parameterId, value: catalogEntry.value, status: catalogEntry.status, derivation: catalogEntry.derivation });
      if (catalogEntry.status !== "CALIBRATED" || NOTE_DERIVATIONS.has(catalogEntry.derivation)) {
        noteById.set(parameterId, `${parameterId}: status ${catalogEntry.status}, derivation ${catalogEntry.derivation}${catalogEntry.limitation === null ? "" : ` -- ${catalogEntry.limitation}`}`);
      }
    }
    return catalogEntry;
  };
  return {
    entry,
    numeric: (parameterId, accept, what) => {
      const { value } = entry(parameterId);
      if (typeof value !== "number" || !accept(value)) {
        throw new ResolutionRefusal("CATALOG_VALUE_UNUSABLE", `${parameterId} must be ${what}; got ${JSON.stringify(value)}.`);
      }
      return value;
    },
    text: <T extends string>(parameterId: string, allowed: readonly T[]): T => {
      const { value } = entry(parameterId);
      const match = allowed.find((candidate) => candidate === value);
      if (match === undefined) {
        throw new ResolutionRefusal("CATALOG_VALUE_UNUSABLE", `${parameterId} must be one of ${allowed.join(", ")}; got ${JSON.stringify(value)}.`);
      }
      return match;
    },
    flag: (parameterId) => {
      const { value } = entry(parameterId);
      if (typeof value !== "boolean") {
        throw new ResolutionRefusal("CATALOG_VALUE_UNUSABLE", `${parameterId} must be a boolean; got ${JSON.stringify(value)}.`);
      }
      return value;
    },
    idsWithPrefix: (prefix) => [...byId.keys()].filter((id) => id.startsWith(prefix)).sort(),
    references: () => [...references.values()],
    notes: () => [...noteById.values()],
  };
}

function buildSimplificationIntent(lookup: Lookup): GeometryResolvedSimplificationIntent {
  const mode = lookup.text(geometryPolicyParameterId("preservationIntent.mode"), ["BASELINE", "ATTRIBUTE_AWARE"] as const);
  const protectPrimitiveBorders = lookup.flag(geometryPolicyParameterId("preservationIntent.protectPrimitiveBorders"));
  const protectUvSeams = lookup.flag(geometryPolicyParameterId("preservationIntent.protectUvSeams"));
  if (!protectUvSeams) {
    throw new ResolutionRefusal("CATALOG_VALUE_UNUSABLE", "preservationIntent.protectUvSeams must be true: the full-coverage gate policy requires UV-seam protection and the catalog may not relax it.");
  }
  const fallback = lookup.text(geometryPolicyParameterId("preservationIntent.fallback"), ["NONE", "PERMISSIVE_IF_TARGET_NOT_REACHED"] as const);
  const weightPrefix = `${geometryPolicyParameterId("preservationIntent.attributeWeight")}.`;
  const attributeWeights = lookup.idsWithPrefix(weightPrefix).map((id) => ({ semantic: id.slice(weightPrefix.length), weight: lookup.numeric(id, isFinitePositive, "a finite positive weight") }));
  return { mode, protectPrimitiveBorders, protectUvSeams: true, attributeWeights, fallback };
}

function buildRasterPolicy(lookup: Lookup, relevance: GeometryPolicyResolutionRequest["relevance"]): GeometryReferenceRigRasterPolicy {
  const edge = (id: string): number => lookup.numeric(id, isPositiveInteger, "a positive integer raster edge");
  const closeView = edge(geometryPolicyParameterId("rasterEdge", "CLOSE_VIEW"));
  const midView = edge(geometryPolicyParameterId("rasterEdge", "MID_VIEW"));
  const distant = edge(geometryPolicyParameterId("rasterEdge", "DISTANT"));
  if (closeView < midView || midView < distant) {
    throw new ResolutionRefusal("CATALOG_VALUE_UNUSABLE", `rasterEdge must satisfy CLOSE_VIEW >= MID_VIEW >= DISTANT; got ${String(closeView)}, ${String(midView)}, ${String(distant)}.`);
  }
  if (relevance === "UNSPECIFIED") {
    const unspecified = edge(geometryPolicyParameterId("rasterEdge", "UNSPECIFIED"));
    if (unspecified !== Math.max(closeView, midView, distant)) {
      throw new ResolutionRefusal("CATALOG_VALUE_UNUSABLE", `rasterEdge.UNSPECIFIED must equal the largest explicit raster edge (the rig's UNSPECIFIED rule); got ${String(unspecified)}.`);
    }
  }
  return { closeView: { width: closeView, height: closeView }, midView: { width: midView, height: midView }, distant: { width: distant, height: distant } };
}

function buildTargetResolutionPolicy(lookup: Lookup, catalog: GeometryPolicyCatalog, role: GeometryPolicyResolutionRequest["role"], relevance: GeometryPolicyResolutionRequest["relevance"]): GeometryTargetResolutionPolicy {
  const table = (tier: CandidateLadderTier): GeometryTargetRetentionTable => {
    const fraction = (rel: ExplicitRelevance): number => lookup.numeric(geometryPolicyParameterId("retention", role, tier, rel), isRetentionFraction, "a retention fraction in (0, 1]");
    const closeView = fraction("CLOSE_VIEW");
    const midView = fraction("MID_VIEW");
    const distant = fraction("DISTANT");
    if (relevance === "UNSPECIFIED") {
      const unspecified = lookup.numeric(geometryPolicyParameterId("retention", role, tier, "UNSPECIFIED"), isRetentionFraction, "a retention fraction in (0, 1]");
      if (unspecified !== Math.max(closeView, midView, distant)) {
        throw new ResolutionRefusal("CATALOG_VALUE_UNUSABLE", `retention.${role}.${tier}.UNSPECIFIED must equal the largest explicit retention (the DF-1 UNSPECIFIED rule); got ${String(unspecified)}.`);
      }
    }
    return { closeView, midView, distant };
  };
  const policy: GeometryTargetResolutionPolicy = {
    policyInputIdentity: `${catalog.catalogVersion}:${catalog.evidenceDigest}:role=${role}`,
    retentionByTier: { Conservative: table("Conservative"), Balanced: table("Balanced"), Aggressive: table("Aggressive") },
  };
  const invalidity = findGeometryTargetResolutionPolicyInvalidity(policy);
  if (invalidity !== undefined) {
    throw new ResolutionRefusal("CATALOG_VALUE_UNUSABLE", `the catalog's retention cells for role ${role} do not form a valid DF-1 policy: ${invalidity}`);
  }
  return policy;
}

function buildPrecision(
  lookup: Lookup,
  request: GeometryPolicyResolutionRequest,
  diagonal: number,
): { readonly position: GeometryResolvedPositionPolicy; readonly normal: GeometryResolvedNormalPolicy; readonly texcoord: GeometryResolvedTexcoordPolicy } {
  const { role, relevance, precisionLevel } = request;
  if (!NON_NONE_PRECISION_LEVELS.has(precisionLevel)) {
    return { position: { policy: "NONE" }, normal: { policy: "NONE" }, texcoord: { policy: "NONE" } };
  }
  const cell = (family: string): string => geometryPolicyParameterId(family, role, precisionLevel, relevance);

  const positionId = cell("precision.POSITION");
  const positionEntry = lookup.entry(positionId);
  let position: GeometryResolvedPositionPolicy = { policy: "NONE" };
  if (positionEntry.value !== null) {
    const fraction = lookup.numeric(positionId, isFinitePositive, "a finite positive fraction of the bounds diagonal (or null for NONE)");
    const step = resolveGeometryAbsolutePositionStep(diagonal, fraction);
    if (!isFinitePositive(step)) {
      throw new ResolutionRefusal("CATALOG_VALUE_UNUSABLE", `${positionId}: the absolute step ${String(step)} (diagonal ${String(diagonal)} x fraction ${String(fraction)}) is not finite and positive.`);
    }
    position = { policy: "QUANTIZE", step };
  }

  let normal: GeometryResolvedNormalPolicy = { policy: "NONE" };
  if (request.attributePresence.normal) {
    const normalId = cell("precision.NORMAL");
    if (lookup.entry(normalId).value !== null) {
      const levels = lookup.numeric(normalId, (value) => isPositiveInteger(value) && value <= NORMAL_QUANTIZATION_MAX_LEVELS, `a positive integer number of octahedral levels no greater than ${String(NORMAL_QUANTIZATION_MAX_LEVELS)} (or null for NONE)`);
      normal = { policy: "QUANTIZE", levels };
    }
  }

  let texcoord: GeometryResolvedTexcoordPolicy = { policy: "NONE" };
  if (request.attributePresence.texcoordSet0) {
    const texcoordId = cell("precision.TEXCOORD");
    if (lookup.entry(texcoordId).value !== null) {
      const step = lookup.numeric(texcoordId, isFinitePositive, "a finite positive UV-unit step (or null for NONE)");
      texcoord = { policy: "QUANTIZE", step, sets: [0] };
    }
  }
  return { position, normal, texcoord };
}

function buildTierPolicy(
  lookup: Lookup,
  request: GeometryPolicyResolutionRequest,
  tier: CandidateLadderTier,
  onViolation: GeometryPreservationConstraintViolationDisposition,
  attributeQuantizationRequested: { readonly normal: boolean; readonly texcoord: boolean },
): GeometryResolvedTierPolicy {
  const { role, relevance, precisionLevel, preparedTriangleCount } = request;
  const targetError = lookup.numeric(geometryPolicyParameterId("targetError", role, tier, relevance), isFinitePositive, "a finite positive targetError");

  const constraints: { -readonly [K in GeometryPreservationGateCoverageKind]?: { readonly limit: number; readonly onViolation: GeometryPreservationConstraintViolationDisposition } } = {};
  for (const kind of BASE_GATE_KINDS) {
    const id = geometryPolicyParameterId(`gateLimit.${kind}`, role, tier, relevance);
    const stored = lookup.numeric(id, isFiniteNonNegative, "a finite non-negative gate limit");
    constraints[kind] = { limit: COUNT_RATE_GATE_KINDS.has(kind) ? resolveGeometryAbsoluteCountLimit(stored, preparedTriangleCount) : stored, onViolation };
  }
  if (attributeQuantizationRequested.normal) {
    const id = geometryPolicyParameterId("gateLimit.NORMAL_QUANTIZATION_DEVIATION", role, precisionLevel, relevance);
    constraints.NORMAL_QUANTIZATION_DEVIATION = { limit: lookup.numeric(id, isFiniteNonNegative, "a finite non-negative angular limit in radians"), onViolation };
  }
  if (attributeQuantizationRequested.texcoord) {
    const id = geometryPolicyParameterId("gateLimit.INTRODUCED_UV_DEGENERACY", role, precisionLevel, relevance);
    constraints.INTRODUCED_UV_DEGENERACY = { limit: lookup.numeric(id, (value) => Number.isInteger(value) && value >= 0, "a non-negative integer count limit"), onViolation };
  }
  const gateConstraints: FullCoverageConstraintValues = constraints;
  return { tier, targetError, gateConstraints, attributeQuantizationRequested };
}

function resolveOrThrow(request: GeometryPolicyResolutionRequest, catalog: GeometryPolicyCatalog): GeometryPolicyResolution {
  const diagonal = validateRequest(request);
  const index = indexOf(catalog);
  if (index.kind === "INVALID") {
    throw new ResolutionRefusal("CATALOG_INCOMPLETE", `the catalog is structurally invalid: ${index.reason}`);
  }
  const lookup = makeLookup(index.byId);

  const rasterPolicy = buildRasterPolicy(lookup, request.relevance);
  const thinPartPolicy = {
    thinRegionMaxDistancePixels: lookup.numeric(geometryPolicyParameterId("thinPartPolicy.thinRegionMaxDistancePixels"), isFinitePositive, "a finite positive pixel distance"),
    minimumLostThinPixelsToFlag: lookup.numeric(geometryPolicyParameterId("thinPartPolicy.minimumLostThinPixelsToFlag"), isFinitePositive, "a finite positive pixel count"),
  };
  const simplification = buildSimplificationIntent(lookup);

  const onViolationText = lookup.entry(geometryPolicyParameterId("gatePolicy.onViolation")).value;
  if (!isGeometryPreservationConstraintViolationDisposition(onViolationText)) {
    throw new ResolutionRefusal("CATALOG_VALUE_UNUSABLE", `gatePolicy.onViolation must be a violation disposition; got ${JSON.stringify(onViolationText)}.`);
  }
  const incompleteAction = lookup.entry(geometryPolicyParameterId("gatePolicy.incompleteEvidenceAction")).value;
  if (!isFullCoverageIncompleteEvidenceAction(incompleteAction)) {
    throw new ResolutionRefusal("CATALOG_VALUE_UNUSABLE", `gatePolicy.incompleteEvidenceAction must be REVIEW_REQUIRED, UNSAFE_TO_AUTO_TRANSLATE or BLOCKED (never IGNORE, never WARN); got ${JSON.stringify(incompleteAction)}.`);
  }

  const targetResolutionPolicy = buildTargetResolutionPolicy(lookup, catalog, request.role, request.relevance);
  const precisionCells = buildPrecision(lookup, request, diagonal);
  const attributeQuantizationRequested = { normal: precisionCells.normal.policy === "QUANTIZE", texcoord: precisionCells.texcoord.policy === "QUANTIZE" };
  const tiers = Object.fromEntries(
    CANDIDATE_LADDER_TIERS.map((tier) => [tier, buildTierPolicy(lookup, request, tier, onViolationText, attributeQuantizationRequested)] as const),
  ) as Record<CandidateLadderTier, GeometryResolvedTierPolicy>;

  const precision = {
    geometryPrecisionIntent: request.precisionLevel,
    position: precisionCells.position,
    normal: precisionCells.normal,
    texcoord: precisionCells.texcoord,
    requestsQuantization: precisionCells.position.policy === "QUANTIZE" || precisionCells.normal.policy === "QUANTIZE" || precisionCells.texcoord.policy === "QUANTIZE",
  };
  const notes = [...lookup.notes()];
  if (request.precisionLevel !== "PRECISION_NONE" && !precision.requestsQuantization) {
    notes.push(`precisionLevel ${request.precisionLevel} resolves to no quantization for this request (every applicable catalog cell is NONE or the attribute is absent); the tier shape must not claim a precision reduction.`);
  }

  return deepFreeze({
    resolverVersion: GEOMETRY_POLICY_RESOLVER_VERSION,
    catalogVersion: catalog.catalogVersion,
    catalogStatusLabel: catalog.statusLabel,
    catalogEvidenceDigest: catalog.evidenceDigest,
    role: request.role,
    relevance: request.relevance,
    precisionLevel: request.precisionLevel,
    targetResolutionPolicy,
    rasterPolicy,
    thinPartPolicy,
    simplification,
    tiers,
    precision,
    onViolation: onViolationText,
    incompleteEvidenceAction: incompleteAction,
    numbers: lookup.references(),
    notes,
  });
}

/**
 * Resolves one explicit request against one explicit catalog. Pure and
 * deterministic: equal arguments give equal (deep-frozen) resolutions. A
 * request or catalog problem is a structured `INVALID_REQUEST`, never a
 * thrown error and never a silently substituted value.
 */
export function resolveGeometryPolicy(request: GeometryPolicyResolutionRequest, catalog: GeometryPolicyCatalog): GeometryPolicyResolutionOutcome {
  try {
    return { kind: "RESOLVED", resolution: resolveOrThrow(request, catalog) };
  } catch (error) {
    if (error instanceof ResolutionRefusal) {
      return { kind: "INVALID_REQUEST", code: error.code, reason: error.message };
    }
    throw error;
  }
}
