/**
 * RSP-6G-D: contracts of the calibrated Geometry Policy Catalog V1 and of the
 * pure policy resolver that turns one explicit request into ABSOLUTE numbers.
 *
 * WHAT THIS IS. A catalog is DATA: a closed list of parameter entries, each
 * carrying the value a calibration run selected (or the explicit absence of a
 * value) together with the provenance the RSP-6G-D protocol requires for every
 * emitted number. The resolver reads one catalog and one explicit request and
 * returns the absolute numbers a recipe will carry. Neither performs any
 * calibration: the selection rule is applied by the calibration tooling, never
 * at resolution time, and no number here is a hand-chosen product default.
 *
 * WHAT THIS IS NOT. No profile mapping (Brutalist PSX Raw / Clean Early-PS2 /
 * PS1 Survival Horror), no creator-facing or default tier or precision, no
 * recommendation, no ranking, no candidate disposition (RSP-6G-E), no hero-prop
 * policy, no automatic role or relevance detection. The role and the relevance
 * are always explicit request fields; `UNSPECIFIED` is honest and never loosens.
 *
 * IDENTITY. A catalog's label, version and provenance are NOT recipe material
 * (see `geometry-policy-version.ts`); the absolute numbers a resolution emits
 * are. A resolution record is stored with a recipe by VALUE: an old recipe is
 * reproducible from its stored absolute numbers and never re-looks anything up.
 */
import type { CandidateLadderTier } from "./candidate-ladder-version.ts";
import type { FullCoverageConstraintValues, FullCoverageIncompleteEvidenceAction } from "./geometry-full-coverage-gate-policy.ts";
import type { GeometryAssetRole, GeometryRelevanceHint } from "./geometry-policy-vocabulary.ts";
import type {
  GeometryCalibrationSelectionRuleVersion,
  GeometryPolicyCatalogStatusLabel,
  GeometryPolicyCatalogVersion,
  GeometryPolicyResolverVersion,
} from "./geometry-policy-version.ts";
import type { GeometryPrecisionIntent } from "./geometry-precision-types.ts";
import type { GeometryPreservationGateCoverageKind } from "./geometry-preservation-gate-coverage.ts";
import type { GeometryPreservationConstraintViolationDisposition } from "./geometry-preservation-types.ts";
import type { GeometryReferenceRigBounds, GeometryReferenceRigRasterPolicy } from "./geometry-reference-rig-types.ts";
import type { GeometryTargetResolutionPolicy } from "./geometry-target-resolution.ts";

/** The closed calibration-status vocabulary of one emitted number. */
export const GEOMETRY_POLICY_CALIBRATION_STATUSES = [
  "CALIBRATED",
  "NONE_WITH_EVIDENCE",
  "UNCHANGED_FROM_EXISTING_WITH_EVIDENCE",
  "NOT_APPLICABLE",
  "REVIEW_REQUIRED",
  "INSUFFICIENT_EVIDENCE",
] as const;
export type GeometryPolicyCalibrationStatus = (typeof GEOMETRY_POLICY_CALIBRATION_STATUSES)[number];
export function isGeometryPolicyCalibrationStatus(value: unknown): value is GeometryPolicyCalibrationStatus {
  return typeof value === "string" && (GEOMETRY_POLICY_CALIBRATION_STATUSES as readonly string[]).includes(value);
}

/** How a catalog cell obtained its value (the assembler's rule, recorded verbatim). */
export const GEOMETRY_POLICY_DERIVATIONS = [
  "MEASURED",
  "BORROWED_FROM_MEASURED_ROLE",
  "MONOTONICITY_CLOSURE",
  "UNSPECIFIED_MOST_CONSERVATIVE",
  "DIRECT",
  "LARGEST_TESTED_CANDIDATE_FALLBACK",
  "RIG_RULE_UNSPECIFIED_MAX",
  "DECLARED_NOT_CALIBRATED",
] as const;
export type GeometryPolicyDerivation = (typeof GEOMETRY_POLICY_DERIVATIONS)[number];
export function isGeometryPolicyDerivation(value: unknown): value is GeometryPolicyDerivation {
  return typeof value === "string" && (GEOMETRY_POLICY_DERIVATIONS as readonly string[]).includes(value);
}

/** A catalog value: a finite number, a closed enum string, a boolean, or `null` (the explicit "NONE"). */
export type GeometryPolicyValue = number | string | boolean | null;

/**
 * One catalog entry: a single emitted number (or choice) and its per-cell
 * provenance. The per-family provenance (units, selection rule, measurement
 * digest, tested candidate grid) lives on the owning family; the full flat
 * record is rebuilt by `findGeometryPolicyProvenance`.
 */
export interface GeometryPolicyCatalogEntry {
  /** `rsp6g.geometry.<family>.<role>.<context>.<relevance>` style identifier; unique across the catalog. */
  readonly parameterId: string;
  readonly role: GeometryAssetRole | null;
  readonly relevance: GeometryRelevanceHint | null;
  /** The ladder tier (simplification families) or precision level (precision families) the value belongs to; `null` when the family has no such axis. */
  readonly context: string | null;
  /** The emitted value; `null` is the explicit "no value" (a NONE policy or an unmeasured cell, see `status`). */
  readonly value: GeometryPolicyValue;
  readonly status: GeometryPolicyCalibrationStatus;
  readonly derivation: GeometryPolicyDerivation;
  /** Key into the catalog's `fixtureSets`: the fixtures the measured cell was evaluated on (`null` for a derived value; its donor is named in `limitation`). */
  readonly fixtureSetId: string | null;
  /** Key into `fixtureSets`: the fixtures whose evidence bound the selection. */
  readonly bindingFixtureSetId: string | null;
  /** The grid candidate the selection rule chose BEFORE any monotonicity closure (a closure may raise the emitted value). */
  readonly selectedCandidate: GeometryPolicyValue;
  readonly limitation: string | null;
}

/** One family of entries sharing units, rule, measurement block and candidate grid. */
export interface GeometryPolicyCatalogFamily {
  /** Unique family key, e.g. `retention`, `gateLimit.LOST_SILHOUETTE_RATIO`, `precision.POSITION`, `rasterEdge`, `thinPartPolicy.thinRegionMaxDistancePixels`. */
  readonly family: string;
  readonly units: string;
  /** `rsp6g.geometryCalibrationSelection.v1#<rule key>` (or a named mechanics rule for a rig-derived value). */
  readonly selectionRule: string;
  /** Digest of the calibration evidence block the family's values were selected from. */
  readonly measurementDigest: string;
  /** Key into the catalog's `grids`: the CALIBRATION_CANDIDATE values that were tested (`null` when the family has no grid, e.g. an enum). */
  readonly gridId: string | null;
  readonly entries: readonly GeometryPolicyCatalogEntry[];
}

/** The full calibrated catalog. Plain, closed data. */
export interface GeometryPolicyCatalog {
  readonly catalogVersion: GeometryPolicyCatalogVersion;
  readonly statusLabel: GeometryPolicyCatalogStatusLabel;
  readonly selectionRuleVersion: GeometryCalibrationSelectionRuleVersion;
  readonly protocolVersion: string;
  readonly gridVersion: string;
  /** The logical digest of the calibration evidence document this catalog was generated from. */
  readonly evidenceDigest: string;
  readonly grids: Readonly<Record<string, readonly number[]>>;
  readonly fixtureSets: Readonly<Record<string, readonly string[]>>;
  readonly families: readonly GeometryPolicyCatalogFamily[];
}

/** The full flat provenance of one emitted number (what the RSP-6G-D protocol requires for every emitted number). */
export interface GeometryPolicyProvenanceRecord {
  readonly parameterId: string;
  readonly catalogVersion: GeometryPolicyCatalogVersion;
  readonly family: string;
  readonly value: GeometryPolicyValue;
  readonly units: string;
  readonly role: GeometryAssetRole | null;
  readonly relevance: GeometryRelevanceHint | null;
  readonly context: string | null;
  readonly status: GeometryPolicyCalibrationStatus;
  readonly derivation: GeometryPolicyDerivation;
  readonly fixtureIds: readonly string[];
  readonly bindingFixtureIds: readonly string[];
  readonly testedCandidateValues: readonly number[];
  readonly selectedCandidate: GeometryPolicyValue;
  readonly selectionRule: string;
  readonly measurementDigest: string;
  readonly limitation: string | null;
}

// ---------------------------------------------------------------------------
// resolution
// ---------------------------------------------------------------------------

/** What the prepared primitive carries that decides whether an attribute quantization is meaningful. Supplied by the caller from the RSP-6B prepared evidence; never inferred here. */
export interface GeometryPolicyAttributePresence {
  readonly normal: boolean;
  /** Whether `TEXCOORD_0` is present. No other set is ever quantized by the V1 catalog (`sets` is `[0]` or the TEXCOORD policy is absent). */
  readonly texcoordSet0: boolean;
}

/** The explicit request of one resolution. Every field is caller-supplied; there is no default, no profile and no inference. */
export interface GeometryPolicyResolutionRequest {
  readonly role: GeometryAssetRole;
  readonly relevance: GeometryRelevanceHint;
  /** The semantic precision level; `PRECISION_NONE` means "do not quantize" (position `NONE`, no attribute quantization). */
  readonly precisionLevel: GeometryPrecisionIntent;
  /** Mesh-shared bounds of the PREPARED positions (the rig's input); the absolute position step is a fraction of its diagonal. */
  readonly preparedBounds: GeometryReferenceRigBounds;
  /** The EXACT RSP-6B prepared triangle count; the absolute count gate limits are rates over it. */
  readonly preparedTriangleCount: number;
  readonly attributePresence: GeometryPolicyAttributePresence;
}

/** The recipe-shaped position policy a resolution emits. */
export type GeometryResolvedPositionPolicy = { readonly policy: "NONE" } | { readonly policy: "QUANTIZE"; readonly step: number };
/** The recipe-shaped NORMAL policy a resolution emits (`NONE` means no NORMAL quantization is requested at all). */
export type GeometryResolvedNormalPolicy = { readonly policy: "NONE" } | { readonly policy: "QUANTIZE"; readonly levels: number };
/** The recipe-shaped TEXCOORD policy a resolution emits (`sets` is always `[0]`). */
export type GeometryResolvedTexcoordPolicy = { readonly policy: "NONE" } | { readonly policy: "QUANTIZE"; readonly step: number; readonly sets: readonly number[] };

export interface GeometryResolvedPrecision {
  /** The recipe's `geometryPrecisionIntent` LABEL (recipe material: the existing recipe parsers require it). */
  readonly geometryPrecisionIntent: GeometryPrecisionIntent;
  readonly position: GeometryResolvedPositionPolicy;
  readonly normal: GeometryResolvedNormalPolicy;
  readonly texcoord: GeometryResolvedTexcoordPolicy;
  /**
   * `true` iff at least one of position / NORMAL / TEXCOORD resolves to a real quantization. A non-`NONE` level whose
   * catalog cells are all `NONE_WITH_EVIDENCE` (or whose attributes are absent) resolves to `false`: the request is
   * honest about asking for nothing, and a tier shape must not pretend it quantizes anything.
   */
  readonly requestsQuantization: boolean;
}

export interface GeometryResolvedSimplificationIntent {
  readonly mode: "BASELINE" | "ATTRIBUTE_AWARE";
  readonly protectPrimitiveBorders: boolean;
  /** Always `true`: the full-coverage gate policy requires UV-seam protection. */
  readonly protectUvSeams: true;
  readonly attributeWeights: readonly { readonly semantic: string; readonly weight: number }[];
  readonly fallback: "NONE" | "PERMISSIVE_IF_TARGET_NOT_REACHED";
}

export interface GeometryResolvedThinPartPolicy {
  readonly thinRegionMaxDistancePixels: number;
  readonly minimumLostThinPixelsToFlag: number;
}

/** What one ladder tier resolves to, apart from its topology target (which DF-1 resolves from the exact prepared basis). */
export interface GeometryResolvedTierPolicy {
  readonly tier: CandidateLadderTier;
  readonly targetError: number;
  /** The explicit gate constraints (absolute count limits already scaled by the prepared triangle count); feed them to `buildFullCoverageGatePolicy`. */
  readonly gateConstraints: FullCoverageConstraintValues;
  /** Which attribute channels the tier's precision request quantizes (the full-coverage builder derives the REQUIRED gate kinds from it). */
  readonly attributeQuantizationRequested: { readonly normal: boolean; readonly texcoord: boolean };
}

/** The reference of one emitted number to its catalog entry. */
export interface GeometryResolvedNumberReference {
  readonly parameterId: string;
  readonly value: GeometryPolicyValue;
  readonly status: GeometryPolicyCalibrationStatus;
  readonly derivation: GeometryPolicyDerivation;
}

/** The deterministic, plain-data result of one resolution. Everything a recipe needs is an absolute number here; every number has a provenance reference. */
export interface GeometryPolicyResolution {
  readonly resolverVersion: GeometryPolicyResolverVersion;
  readonly catalogVersion: GeometryPolicyCatalogVersion;
  readonly catalogStatusLabel: GeometryPolicyCatalogStatusLabel;
  readonly catalogEvidenceDigest: string;
  readonly role: GeometryAssetRole;
  readonly relevance: GeometryRelevanceHint;
  readonly precisionLevel: GeometryPrecisionIntent;
  /** Role-specific DF-1 policy: feed it to `resolveGeometryTopologyTarget` with the exact prepared basis. */
  readonly targetResolutionPolicy: GeometryTargetResolutionPolicy;
  /** The calibrated relevance -> raster-size table the Reference View Rig consumes. */
  readonly rasterPolicy: GeometryReferenceRigRasterPolicy;
  readonly thinPartPolicy: GeometryResolvedThinPartPolicy;
  readonly simplification: GeometryResolvedSimplificationIntent;
  readonly tiers: Readonly<Record<CandidateLadderTier, GeometryResolvedTierPolicy>>;
  readonly precision: GeometryResolvedPrecision;
  /** The declared (not calibrated) disposition every gate constraint carries when violated: a review-class value from the catalog's `gatePolicy.onViolation` entry. */
  readonly onViolation: GeometryPreservationConstraintViolationDisposition;
  /** Always a fail-closed action; never `IGNORE`, never `WARN`. */
  readonly incompleteEvidenceAction: FullCoverageIncompleteEvidenceAction;
  /** One reference per emitted number, in a fixed order. */
  readonly numbers: readonly GeometryResolvedNumberReference[];
  /** Plain-language notes about every number whose status is not `CALIBRATED` (or that was derived rather than measured); never a recommendation. */
  readonly notes: readonly string[];
}

export const GEOMETRY_POLICY_RESOLUTION_INVALID_CODES = [
  "INVALID_ROLE",
  "INVALID_RELEVANCE",
  "INVALID_PRECISION_LEVEL",
  "INVALID_BOUNDS",
  "INVALID_PREPARED_TRIANGLE_COUNT",
  "INVALID_ATTRIBUTE_PRESENCE",
  "CATALOG_INCOMPLETE",
  "CATALOG_VALUE_UNUSABLE",
] as const;
export type GeometryPolicyResolutionInvalidCode = (typeof GEOMETRY_POLICY_RESOLUTION_INVALID_CODES)[number];

export type GeometryPolicyResolutionOutcome =
  | { readonly kind: "RESOLVED"; readonly resolution: GeometryPolicyResolution }
  | { readonly kind: "INVALID_REQUEST"; readonly code: GeometryPolicyResolutionInvalidCode; readonly reason: string };

/** The gate kinds the catalog calibrates as `gateLimit.<KIND>` families (the seven base kinds plus the two attribute kinds). */
export type GeometryPolicyGateKind = GeometryPreservationGateCoverageKind;
