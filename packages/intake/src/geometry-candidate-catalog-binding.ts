/**
 * RSP-6G-E CORR1: the narrow candidate <-> calibrated-policy BINDING proof.
 *
 * THE DEFECT THIS CLOSES. The pre-CORR1 disposition adapter accepted a catalog
 * resolution that sat BESIDE a candidate (`{ catalog, resolution }`) and checked
 * only the role, the relevance and the quantization booleans. It never proved
 * that the recipe which actually produced the candidate was authored from that
 * resolution, so a candidate made by recipe A (for example a TEST_ONLY policy
 * fixture) could borrow the CALIBRATED / INSUFFICIENT_EVIDENCE /
 * NONE_WITH_EVIDENCE / UNCHANGED_FROM_EXISTING_WITH_EVIDENCE standing of an
 * unrelated, perfectly real D resolution B.
 *
 * RSP-6G-E CORR2: THE LINK BEFORE THAT. CORR1 proved the recipe against a `GeometryPolicyResolution`, but a resolution is ordinary structural data: a caller
 * could forge one that copies the real `catalogVersion` / `catalogEvidenceDigest` / parameter ids / statuses and changes the output-relevant values to match an
 * arbitrary recipe, and the CORR1 recipe proof alone would find that recipe consistent with it. CORR2 therefore authenticates the D authority FIRST, atomically
 * inside the same binder (there is no second public entry point and no separately carried "authenticated" flag):
 *
 *   GOVERNED D CATALOG -> EXPLICIT RESOLUTION REQUEST -> PURE D RESOLVER -> AUTHENTIC D RESOLUTION
 *
 *   1. the supplied catalog must be STRUCTURALLY EQUAL, over its complete content (all families, entries, grids, fixture sets), to the governed V1 catalog
 *      (`GEOMETRY_POLICY_CATALOG_V1`, frozen once at module load into a private snapshot). `catalogVersion` / `statusLabel` / `evidenceDigest` are caller-visible
 *      fields and are NOT authority by themselves: a clone that copies them and changes one entry is refused. (Contract: an exact structural clone of the governed
 *      catalog IS accepted -- the catalog is trusted by what it says, not by object identity -- and one entry of difference is not.)
 *   2. the ORIGINAL `GeometryPolicyResolutionRequest` (role, relevance, precision level, prepared bounds, prepared triangle count, attribute presence) must be
 *      supplied explicitly; nothing is reconstructed from output values. Its role, relevance and precision level must equal the resolution's, and its prepared
 *      triangle count must equal the DF-1 record's prepared basis count.
 *   3. `resolveGeometryPolicy(request, governedCatalog)` -- the existing pure resolver, not re-implemented here -- must RESOLVE, and its resolution must equal the
 *      supplied resolution over the COMPLETE semantic shape (every field, every number reference's parameter id / value / status / derivation, the notes).
 *
 * This is AUTHENTICATION, not re-resolution: the supplied resolution stays the historical authoring claim and is the one the recipe is proven against and the one
 * the binding carries; the resolver's result is used only to prove or refuse that claim. No hidden "latest catalog" is consulted, and an authentication failure
 * is an invalid input -- never `EVIDENCE_INSUFFICIENT`, never a downgrade to "no catalog evidence".
 *
 * THE CHAIN THIS MODULE PROVES (and the order a D status may touch a candidate):
 *
 *   D RESOLUTION -> DF-1 TARGET -> ACTUAL RESOLVED RECIPE -> STRICT PARSED INTENT
 *     -> REAL WORKER EXECUTION -> FINAL LOGICAL OUTPUT IDENTITY -> E DISPOSITION
 *
 * This module owns the first four links plus the EXPECTED final identity; the
 * adapter owns the last two (it compares the real candidate's own
 * `LogicalOutputIdentity` with the expected one, and only then lets a catalog
 * status reach the evaluator).
 *
 * HOW. `bindGeometryCandidateToCatalogResolution` takes the FULL D resolution,
 * the DF-1 record and the ACTUAL `ResolvedRecipe` (with the toolchain facts the
 * existing strict parsers already require), then
 *   1. re-derives the DF-1 record from `record.basis` and the resolution's own
 *      `targetResolutionPolicy` (pure DF-1; never a catalog lookup) and demands
 *      exact equality with the supplied record;
 *   2. parses the recipe with the EXISTING strict parsers
 *      (`parseCandidateLadderTierIntent` + `parseGeometryPrecisionRecipeBinding`
 *      for a simplification tier, `parsePrecisionOnlyTierIntent` for a
 *      precision-only tier) -- nothing is re-parsed here, no JSON is read by this
 *      module;
 *   3. compares every output-relevant parsed field with the resolution by EXACT
 *      equality (no epsilon, no tolerance): tier, target triangle count, target
 *      error, preservation intent, gate policy (rebuilt by the existing C
 *      full-coverage builder), thin-part policy, raster size per view
 *      (`resolveGeometryReferenceRigRasterSize`), the canonical Reference View
 *      Rig regenerated from the AUTHENTICATED prepared bounds (CORR3: view ids
 *      and all 16 matrix elements of every view, in canonical order), Stage-40
 *      presence, the precision label and the position / NORMAL / TEXCOORD policies;
 *   4. derives the EXPECTED FINAL `LogicalOutputIdentity` from the parsed intent
 *      (Stage-40 final identity when Stage 40 exists, else the tier identity;
 *      the precision-only tier's own final identity).
 *
 * It computes no new hash and no new identity: the expected final identity is a
 * passthrough of the value the existing parsers already computed. The version
 * marker below is EVIDENCE ONLY -- it is not `RecipeHash`, `ToolchainIdentity` or
 * `LogicalOutputIdentity` material, and it never enters any of them.
 *
 * WHAT IT NEVER DOES. It never recomputes a D number itself (the resolver does,
 * for authentication only, over the explicit request and the governed catalog),
 * never reads a caller-authored scalar summary (a target error / gate limit /
 * position step supplied next to a resolution is not an input here), never
 * mutates its inputs, never retries, clamps or relaxes, never loads a catalog
 * or any file, and never recommends, ranks or adopts anything.
 *
 * TRUST. The minted binding is frozen, carries a compile-time brand and is
 * registered in a module-private `WeakSet` (the same discipline as
 * `GeometryPrecisionRecipeBinding`): only OBJECT IDENTITY minted by
 * {@link bindGeometryCandidateToCatalogResolution} counts. A structural copy, a
 * hand-built literal or a spread is never trusted.
 *
 * RSP-6G-E CORR3: THE REFERENCE VIEW RIG IS BOUND TO THE AUTHENTICATED BOUNDS. The reference views' clip matrices are preservation evidence (they decide what
 * the gates measure), and they are a function of the prepared bounds. CORR2 proved only the view COUNT and every view's raster width/height, so a recipe with
 * arbitrary or non-canonical matrices (or view ids) could still borrow a governed D calibration standing. The binder now also regenerates the CANONICAL rig --
 * with the existing `buildGeometryReferenceRig`, from the AUTHENTICATED original request's prepared bounds and the authentic resolution's raster policy /
 * relevance / role, under a proof-only deterministic raster budget -- and requires the recipe's reference views to equal it exactly (view ids, the 16 matrix
 * elements of every view, raster size, count and canonical order; no epsilon). The position policy does NOT exempt this: a NONE position policy means the
 * resolver may give the same policy for different bounds (so resolver authentication alone cannot tell them apart), but the recipe's rig is ALWAYS
 * bounds-dependent, so the binding must prove it. If the canonical rig cannot be regenerated the binding is refused (fail-closed; never a fallback).
 *
 * HONEST LIMITS (also in the architecture document): the explicit resolution request is the caller-preserved original: the existing DF-1 basis carries the
 * prepared triangle count (checked) but not the prepared bounds, so the bounds are authenticated through (a) their effect on the authentic resolution (the
 * position step, the NORMAL / TEXCOORD policies; for a NONE position policy the resolver alone may not distinguish bounds that yield the same policy result) and
 * (b) the canonical Reference View Rig the recipe must equal, not against a separate prepared-bounds evidence object (none exists in the current types). The
 * attribute presence of the request is authenticated only through its effect on the authentic resolution. A caller who supplies bounds that are NOT the real
 * prepared bounds but ARE self-consistent with the recipe's rig is not detected by this module (the original request is caller-preserved, not re-measured).
 */
import type { ToolchainIdentity } from "@retrostage-prep/contracts";
import type { ToolchainManifest } from "@retrostage-prep/processing-ir";
import type { ResolvedRecipe } from "@retrostage-prep/translation-core";
import {
  buildFullCoverageGatePolicy,
  buildGeometryReferenceRig,
  GEOMETRY_POLICY_CATALOG_V1,
  GEOMETRY_REFERENCE_RIG_VIEW_COUNT,
  resolveGeometryPolicy,
  resolveGeometryReferenceRigRasterSize,
  resolveGeometryTierExecutionShape,
  resolveGeometryTopologyTarget,
  type GeometryAnalysisIdentity,
  type GeometryCandidateLadderPreservationValidationPolicy,
  type GeometryPolicyCatalog,
  type GeometryPolicyResolution,
  type GeometryPolicyResolutionOutcome,
  type GeometryPolicyResolutionRequest,
  type GeometryReferenceRigBounds,
  type GeometryTargetResolutionRecord,
  type GeometryTierExecutionShape,
} from "@retrostage-prep/geometry";

import type { GeometryAttributeRecipePolicy } from "./geometry-attribute-recipe.ts";
import { parseCandidateLadderTierIntent } from "./geometry-candidate-ladder-recipe.ts";
import { geometryAnalysisIdentitiesMatch } from "./geometry-candidate-worker-protocol.ts";
import { parsePrecisionOnlyTierIntent } from "./geometry-precision-only-recipe.ts";
import { parseGeometryPrecisionRecipeBinding, type GeometryPrecisionRecipePositionPolicy, type GeometryPrecisionTierIntent } from "./geometry-precision-recipe.ts";

/** Evidence-only marker of this binding's shape. NOT `RecipeHash`, `ToolchainIdentity` or `LogicalOutputIdentity` material; it never enters any identity. */
export const GEOMETRY_CATALOG_CANDIDATE_BINDING_VERSION = "rsp6g.catalogCandidateBinding.v1" as const;
export type GeometryCatalogCandidateBindingVersion = typeof GEOMETRY_CATALOG_CANDIDATE_BINDING_VERSION;

/** Which Stage-40 quantizations the BOUND recipe requests (derived from the parsed recipe, never defaulted). Structurally the adapter's `GeometryDispositionQuantizationRequest`. */
export interface GeometryBoundQuantizationRequest {
  readonly position: boolean;
  readonly normal: boolean;
  readonly texcoord: boolean;
}

/** The ACTUAL recipe the candidate's run was authored from, with the toolchain facts the existing strict parsers already require. */
export interface GeometryCatalogBindingRecipeInput {
  readonly resolvedRecipe: ResolvedRecipe;
  readonly toolchainIdentity: ToolchainIdentity;
  readonly toolchainManifest: ToolchainManifest;
  readonly geometryAnalysisIdentity: GeometryAnalysisIdentity;
}

export interface BindGeometryCandidateToCatalogResolutionInput {
  /** RSP-6G-E CORR2: the catalog the resolution claims to come from. Authenticated by COMPLETE structural equality with the governed V1 catalog; its version / digest fields alone authenticate nothing. */
  readonly catalog: GeometryPolicyCatalog;
  /** RSP-6G-E CORR2: the ORIGINAL request the resolution was produced from (never reconstructed from the resolution's output values). */
  readonly resolutionRequest: GeometryPolicyResolutionRequest;
  /** The FULL D resolution (every field the recipe is compared against). Never a `Pick`: a partial resolution cannot prove anything. */
  readonly resolution: GeometryPolicyResolution;
  /** The DF-1 record of the slot's tier (resolved against the exact prepared basis with `resolution.targetResolutionPolicy`). */
  readonly record: GeometryTargetResolutionRecord;
  /** The actual resolved recipe. REQUIRED for a simplification / precision-only tier; must be absent for a no-transform slot (no recipe exists; nothing is fabricated). */
  readonly recipe?: GeometryCatalogBindingRecipeInput | undefined;
}

export const GEOMETRY_CATALOG_BINDING_INVALID_CODES = [
  /** RSP-6G-E CORR2: the catalog or the resolution is not proven to be the governed D catalog's / resolver's own (`authenticationReason` names which link failed). Checked BEFORE any recipe comparison. */
  "CATALOG_RESOLUTION_AUTHENTICATION_FAILED",
  /** The DF-1 record is not the record DF-1 derives from this resolution (tier / role / relevance / policy identity / basis / target). */
  "RECORD_RESOLUTION_MISMATCH",
  /** The resolution and the record imply a tier shape that needs a recipe, and none was supplied. */
  "RECIPE_NOT_SUPPLIED",
  /** The resolution and the record imply NO candidate (no-transform), yet a recipe was supplied. */
  "RECIPE_NOT_EXPECTED",
  /** An existing strict parser refused the recipe (its named refusal is carried verbatim). */
  "RECIPE_PARSE_REFUSED",
  /** The recipe parsed, but an output-relevant parsed field differs from the resolution; `path` names the first one. */
  "RECIPE_FIELD_MISMATCH",
  /** The resolution's own gate constraints are refused by the C full-coverage builder, so no expected gate policy exists to compare against. */
  "RESOLUTION_GATE_POLICY_REFUSED",
] as const;
export type GeometryCatalogBindingInvalidCode = (typeof GEOMETRY_CATALOG_BINDING_INVALID_CODES)[number];

/** The plain data of a minted binding (everything is frozen; the resolution and the record are deep copies, so later mutation of the caller's objects cannot change what was proven). */
interface GeometryCatalogCandidateBindingData {
  readonly bindingVersion: GeometryCatalogCandidateBindingVersion;
  /** The tier shape the resolution and the record imply (the proof was made for exactly this shape). */
  readonly shape: GeometryTierExecutionShape["kind"];
  /** The deep-frozen copy of the resolution the recipe was proven against. The adapter reads the catalog statuses ONLY through this value. */
  readonly resolution: GeometryPolicyResolution;
  /** The deep-frozen copy of the DF-1 record the proof was made for. */
  readonly record: GeometryTargetResolutionRecord;
  /** The quantizations the PARSED recipe requests (equal to the resolution's by the proof). All `false` for a no-transform slot. */
  readonly quantization: GeometryBoundQuantizationRequest;
  /** The final candidate's expected `LogicalOutputIdentity`, a passthrough of the value the existing parsers computed. `null` for a no-transform slot (no candidate exists to identify). */
  readonly expectedFinalLogicalOutputIdentity: string | null;
  /** The bound recipe's `RecipeHash` (evidence; `null` for a no-transform slot). */
  readonly recipeHash: string | null;
  /** The bound recipe's `ToolchainIdentity` (evidence; `null` for a no-transform slot). */
  readonly toolchainIdentity: string | null;
  /** RSP-6G-E CORR2: the AUTHENTICATED governed catalog (the module's private deep-frozen snapshot of `GEOMETRY_POLICY_CATALOG_V1`). The adapter reads catalog statuses only from this value. */
  readonly catalog: GeometryPolicyCatalog;
  /** RSP-6G-E CORR2: the deep-frozen copy of the ORIGINAL resolution request the resolution was authenticated against (evidence; never identity material). */
  readonly resolutionRequest: GeometryPolicyResolutionRequest;
  /** RSP-6G-E CORR2: which authentication rules proved this binding (descriptive evidence strings -- not a version, not identity material). */
  readonly authentication: { readonly catalogRule: typeof GEOMETRY_CATALOG_AUTHENTICATION_RULES.catalog; readonly resolutionRule: typeof GEOMETRY_CATALOG_AUTHENTICATION_RULES.resolution };
}

/**
 * Compile-time brand. Deliberately NOT exported: no module outside this file can build a value the type checker accepts as a binding without a visible
 * `as unknown as` escape hatch. The runtime `WeakSet` below is the actual trust boundary.
 */
declare const trustedGeometryCatalogCandidateBindingBrand: unique symbol;

export type GeometryCatalogCandidateBinding = GeometryCatalogCandidateBindingData & { readonly [trustedGeometryCatalogCandidateBindingBrand]: true };

const trustedGeometryCatalogCandidateBindings = new WeakSet<object>();

/** True iff `binding` is the exact object a successful {@link bindGeometryCandidateToCatalogResolution} minted. A structurally identical copy is never trusted; `undefined` is never trusted. */
export function isTrustedGeometryCatalogCandidateBinding(binding: GeometryCatalogCandidateBinding | undefined): boolean {
  return binding !== undefined && typeof binding === "object" && trustedGeometryCatalogCandidateBindings.has(binding);
}

/**
 * The path of the first difference between the DF-1 record a binding was proven for and the record a slot carries, or `undefined` when they are exactly
 * equal. The adapter uses it to refuse a binding that was proven for ANOTHER slot's record (plain-data equality; no identity is recomputed).
 */
export function findGeometryCatalogBindingRecordMismatch(binding: GeometryCatalogCandidateBinding, record: GeometryTargetResolutionRecord): string | undefined {
  return findDataMismatch(binding.record, record, "record");
}

/**
 * RSP-6G-E CORR2: the path of the first difference between the catalog a binding AUTHENTICATED and the catalog a slot carries beside it, or `undefined` when
 * they are exactly equal (plain-data equality over the complete catalog; version / digest equality alone is never enough). The adapter reads catalog statuses
 * from the binding's own authenticated snapshot, so a different catalog beside the binding is a contradiction, not a second opinion.
 */
export function findGeometryCatalogBindingCatalogMismatch(binding: GeometryCatalogCandidateBinding, catalog: GeometryPolicyCatalog): string | undefined {
  return binding.catalog === catalog ? undefined : findDataMismatch(binding.catalog, catalog, "catalog");
}

export type GeometryCatalogCandidateBindingOutcome =
  | { readonly kind: "BOUND"; readonly binding: GeometryCatalogCandidateBinding }
  /**
   * The recipe is NOT proven to have been authored from this resolution. `path` names the first mismatching / refused field. A parser refusal carries the
   * parser's own named kind in `innerKind`. Never a downgrade to "no catalog evidence": the caller must not proceed as though a binding existed.
   */
  | {
      readonly kind: "INVALID_BINDING_INPUT";
      readonly code: GeometryCatalogBindingInvalidCode;
      readonly path: string;
      readonly reason: string;
      readonly innerKind?: string;
      /** Present exactly when `code` is `CATALOG_RESOLUTION_AUTHENTICATION_FAILED`: the link of the D authority chain that failed. */
      readonly authenticationReason?: GeometryCatalogResolutionAuthenticationReason;
    };

// ---------------------------------------------------------------------------
// small exact-equality helpers (no epsilon, canonical for plain data)
// ---------------------------------------------------------------------------

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * The path of the first difference between two plain-data values, or `undefined` when they are exactly equal. Numbers compare with `Object.is` (no epsilon);
 * objects compare by key SET (an `undefined` value is an absent key), so key order never matters; arrays compare element by element in order.
 */
function findDataMismatch(expected: unknown, actual: unknown, path: string): string | undefined {
  if (Array.isArray(expected) || Array.isArray(actual)) {
    if (!Array.isArray(expected) || !Array.isArray(actual)) return path;
    if (expected.length !== actual.length) return `${path}.length`;
    for (let index = 0; index < expected.length; index += 1) {
      const inner = findDataMismatch(expected[index], actual[index], `${path}[${String(index)}]`);
      if (inner !== undefined) return inner;
    }
    return undefined;
  }
  if (isPlainRecord(expected) || isPlainRecord(actual)) {
    if (!isPlainRecord(expected) || !isPlainRecord(actual)) return path;
    const keys = [...new Set([...Object.keys(expected), ...Object.keys(actual)])].sort();
    for (const key of keys) {
      const expectedValue = expected[key];
      const actualValue = actual[key];
      if (expectedValue === undefined && actualValue === undefined) continue;
      if (expectedValue === undefined || actualValue === undefined) return `${path}.${key}`;
      const inner = findDataMismatch(expectedValue, actualValue, `${path}.${key}`);
      if (inner !== undefined) return inner;
    }
    return undefined;
  }
  return Object.is(expected, actual) ? undefined : path;
}

/** A deep, frozen copy of plain JSON-like data (the resolution / record). */
function deepFreezeCopy<T>(value: T): T {
  if (Array.isArray(value)) return Object.freeze(value.map((entry: unknown) => deepFreezeCopy(entry))) as unknown as T;
  if (isPlainRecord(value)) {
    const copy: Record<string, unknown> = {};
    for (const key of Object.keys(value)) {
      const child = value[key];
      if (child !== undefined) copy[key] = deepFreezeCopy(child);
    }
    return Object.freeze(copy) as T;
  }
  return value;
}

function sortedWeights(weights: readonly { readonly semantic: string; readonly weight: number }[]): readonly { readonly semantic: string; readonly weight: number }[] {
  return [...weights].map((entry) => ({ semantic: entry.semantic, weight: entry.weight })).sort((left, right) => (left.semantic < right.semantic ? -1 : left.semantic > right.semantic ? 1 : left.weight - right.weight));
}

// ---------------------------------------------------------------------------
// the proof
// ---------------------------------------------------------------------------

// ---------------------------------------------------------------------------
// RSP-6G-E CORR2: D authority -- the governed catalog and the authentic resolution
// ---------------------------------------------------------------------------

/** The authentication rules, as descriptive evidence strings. NOT a version, NOT `RecipeHash` / `ToolchainIdentity` / `LogicalOutputIdentity` material. */
export const GEOMETRY_CATALOG_AUTHENTICATION_RULES = Object.freeze({
  catalog: "GOVERNED_V1_COMPLETE_STRUCTURAL_EQUALITY",
  resolution: "RESOLVER_RECOMPUTE_COMPLETE_SEMANTIC_EQUALITY",
} as const);

/** The one small authentication refusal vocabulary (one top-level binder code, four nested reasons). */
export const GEOMETRY_CATALOG_RESOLUTION_AUTHENTICATION_REASONS = ["UNTRUSTED_CATALOG", "RESOLUTION_REQUEST_MISMATCH", "RESOLUTION_REFUSED", "RESOLUTION_SEMANTIC_MISMATCH"] as const;
export type GeometryCatalogResolutionAuthenticationReason = (typeof GEOMETRY_CATALOG_RESOLUTION_AUTHENTICATION_REASONS)[number];

/**
 * The governed RSP-6G-D V1 catalog, frozen ONCE at module load from the production constant (a deep, frozen copy): the authority every supplied catalog is compared
 * with, and the catalog every authentic resolution is recomputed from. It is the shipped production module's value -- nothing is read from the calibration tooling
 * or from any file, and no new hash or identity is computed. (A process that mutates the shipped constant before this module loads has changed the governed
 * authority itself; that is outside what a caller-supplied object can do and is not defended here.)
 */
const GOVERNED_GEOMETRY_POLICY_CATALOG: GeometryPolicyCatalog = deepFreezeCopy(GEOMETRY_POLICY_CATALOG_V1);

/**
 * The path of the first difference between `catalog` and the governed V1 catalog over the COMPLETE catalog content, or `undefined` when it is the governed
 * catalog (by identity of content, not by identity of object). `catalogVersion`, `statusLabel` and `evidenceDigest` are compared like every other field and
 * authenticate nothing on their own.
 */
export function findGovernedGeometryPolicyCatalogMismatch(catalog: GeometryPolicyCatalog): string | undefined {
  return findDataMismatch(GOVERNED_GEOMETRY_POLICY_CATALOG, catalog, "catalog");
}

export interface AuthenticateGeometryPolicyResolutionInput {
  readonly catalog: GeometryPolicyCatalog;
  readonly resolutionRequest: GeometryPolicyResolutionRequest;
  readonly resolution: GeometryPolicyResolution;
  readonly record: GeometryTargetResolutionRecord;
}

export type GeometryPolicyResolutionAuthenticationOutcome =
  | {
      readonly kind: "AUTHENTIC";
      /** The governed catalog (the private deep-frozen snapshot) the resolution was recomputed from. */
      readonly catalog: GeometryPolicyCatalog;
      /** The deep-frozen copy of the original request the resolver was called with. */
      readonly resolutionRequest: GeometryPolicyResolutionRequest;
    }
  | { readonly kind: "UNAUTHENTIC"; readonly reason: GeometryCatalogResolutionAuthenticationReason; readonly path: string; readonly detail: string; readonly innerKind?: string };

function unauthentic(reason: GeometryCatalogResolutionAuthenticationReason, path: string, detail: string, innerKind?: string): Extract<GeometryPolicyResolutionAuthenticationOutcome, { readonly kind: "UNAUTHENTIC" }> {
  return innerKind === undefined ? { kind: "UNAUTHENTIC", reason, path, detail } : { kind: "UNAUTHENTIC", reason, path, detail, innerKind };
}

/**
 * RSP-6G-E CORR2: proves, or refuses, that `resolution` is the resolution the governed D resolver produces for the ORIGINAL `resolutionRequest` over the governed
 * V1 catalog. The order is the contract: (1) the catalog is the governed catalog; (2) the request agrees with the resolution's role / relevance / precision level
 * and with the DF-1 record's prepared triangle count; (3) the pure resolver resolves the request; (4) its resolution equals the supplied one over the complete
 * semantic shape. Pure and total over its inputs (see the guarded wrapper below: an unreadable input or a resolver throw is a refusal, never an exception); never
 * mutates them; consults no catalog but the governed one.
 */
function authenticateGeometryPolicyResolutionUnguarded(input: AuthenticateGeometryPolicyResolutionInput): GeometryPolicyResolutionAuthenticationOutcome {
  const { catalog, resolutionRequest, resolution, record } = input;

  // 1. the governed catalog (a copied version / evidence digest with one changed entry is refused here)
  const catalogPath = findGovernedGeometryPolicyCatalogMismatch(catalog);
  if (catalogPath !== undefined) {
    return unauthentic("UNTRUSTED_CATALOG", catalogPath, "the supplied catalog is not the governed RSP-6G-D V1 catalog (its content differs; catalogVersion / statusLabel / evidenceDigest alone are not authority)");
  }

  // 2. the original request must be present and must agree with the resolution and the DF-1 record it is claimed to have produced
  if (!isPlainRecord(resolutionRequest)) {
    return unauthentic("RESOLUTION_REFUSED", "resolutionRequest", "the original resolution request is required (it is never reconstructed from the resolution's outputs) and must be an object", "REQUEST_NOT_AN_OBJECT");
  }
  if (resolutionRequest.role !== resolution.role) return unauthentic("RESOLUTION_REQUEST_MISMATCH", "resolutionRequest.role", "the original request's role differs from the resolution's");
  if (resolutionRequest.relevance !== resolution.relevance) return unauthentic("RESOLUTION_REQUEST_MISMATCH", "resolutionRequest.relevance", "the original request's relevance differs from the resolution's");
  if (resolutionRequest.precisionLevel !== resolution.precisionLevel) {
    return unauthentic("RESOLUTION_REQUEST_MISMATCH", "resolutionRequest.precisionLevel", "the original request's precision level differs from the resolution's");
  }
  if (resolutionRequest.preparedTriangleCount !== record.basis.preparedTriangleCount) {
    return unauthentic("RESOLUTION_REQUEST_MISMATCH", "resolutionRequest.preparedTriangleCount", "the original request's prepared triangle count differs from the DF-1 record's prepared basis count");
  }

  // 3. the pure governed resolver, over the explicit request and the governed catalog only
  const requestCopy = deepFreezeCopy(resolutionRequest);
  let outcome: GeometryPolicyResolutionOutcome;
  try {
    outcome = resolveGeometryPolicy(requestCopy, GOVERNED_GEOMETRY_POLICY_CATALOG);
  } catch (error) {
    return unauthentic("RESOLUTION_REFUSED", "resolutionRequest", `the governed resolver threw on the original request (${error instanceof Error ? error.name : "non-error"})`, "RESOLVER_THREW");
  }
  if (outcome.kind !== "RESOLVED") {
    return unauthentic("RESOLUTION_REFUSED", "resolutionRequest", `the governed resolver refuses the original request: ${outcome.code}: ${outcome.reason}`, outcome.code);
  }

  // 4. the supplied resolution must be exactly what the resolver produced (complete semantic shape; no handpicked subset)
  const semanticPath = findDataMismatch(outcome.resolution, resolution, "resolution");
  if (semanticPath !== undefined) {
    return unauthentic("RESOLUTION_SEMANTIC_MISMATCH", semanticPath, "the supplied resolution is not the resolution the governed resolver produces for the original request (exact equality over the complete resolution)");
  }
  return { kind: "AUTHENTIC", catalog: GOVERNED_GEOMETRY_POLICY_CATALOG, resolutionRequest: requestCopy };
}

/**
 * RSP-6G-E CORR2: the guarded entry point. Authentication is TOTAL: whatever the caller supplies (a throwing accessor, a hostile prototype, a value of the wrong
 * type) is either authenticated or REFUSED -- it is never an exception, and never a silent acceptance. A throw from the checks below can only be an input that
 * could not be read, so it is `RESOLUTION_REFUSED` / `AUTHENTICATION_INPUT_UNREADABLE`.
 */
export function authenticateGeometryPolicyResolution(input: AuthenticateGeometryPolicyResolutionInput): GeometryPolicyResolutionAuthenticationOutcome {
  try {
    return authenticateGeometryPolicyResolutionUnguarded(input);
  } catch (error) {
    return unauthentic("RESOLUTION_REFUSED", "resolutionRequest", `an authentication input could not be read (${error instanceof Error ? error.name : "non-error"})`, "AUTHENTICATION_INPUT_UNREADABLE");
  }
}

type Refusal = Extract<GeometryCatalogCandidateBindingOutcome, { readonly kind: "INVALID_BINDING_INPUT" }>;

function refuse(code: GeometryCatalogBindingInvalidCode, path: string, reason: string, innerKind?: string): Refusal {
  return innerKind === undefined ? { kind: "INVALID_BINDING_INPUT", code, path, reason } : { kind: "INVALID_BINDING_INPUT", code, path, reason, innerKind };
}

function fieldMismatch(path: string, reason: string): Refusal {
  return refuse("RECIPE_FIELD_MISMATCH", path, reason);
}

/** The Stage-40 half of the proof: the parsed Stage-40 intent (or its absence) must equal the resolution's precision numbers exactly. */
function findPrecisionMismatch(intent: GeometryPrecisionTierIntent | undefined, resolution: GeometryPolicyResolution): Refusal | undefined {
  const { precision } = resolution;
  const base = "recipe.geometryPrecision";
  if (intent === undefined) {
    if (precision.requestsQuantization) return fieldMismatch(`${base}.requested`, "the resolution requests a Stage-40 quantization but the recipe carries no Stage-40 operation");
    return undefined;
  }
  if (!precision.requestsQuantization) return fieldMismatch(`${base}.requested`, "the recipe carries a Stage-40 operation but the resolution requests no quantization");
  if (intent.geometryPrecisionIntent !== precision.geometryPrecisionIntent) {
    return fieldMismatch(`${base}.geometryPrecisionIntent`, `the recipe's precision label ${JSON.stringify(intent.geometryPrecisionIntent)} differs from the resolution's ${JSON.stringify(precision.geometryPrecisionIntent)}`);
  }
  const expectedPosition: GeometryPrecisionRecipePositionPolicy = precision.position.policy === "QUANTIZE" ? { kind: "QUANTIZE", step: precision.position.step } : { kind: "NONE" };
  const positionPath = findDataMismatch(expectedPosition, intent.positionPolicy, `${base}.position`);
  if (positionPath !== undefined) return fieldMismatch(positionPath, "the recipe's position policy differs from the resolution's (exact equality, no epsilon)");

  const attributes: GeometryAttributeRecipePolicy | undefined = intent.attributePolicy;
  if (attributes !== undefined && attributes.geometryPrecisionIntent !== precision.geometryPrecisionIntent) {
    return fieldMismatch(`${base}.attributes.geometryPrecisionIntent`, "the recipe's attribute operation carries a precision label that differs from the resolution's");
  }
  const expectedNormal = precision.normal.policy === "QUANTIZE" ? { kind: "QUANTIZE", levels: precision.normal.levels } : { kind: "NONE" };
  const normalPath = findDataMismatch(expectedNormal, attributes === undefined ? { kind: "NONE" } : attributes.normal, `${base}.attributes.normal`);
  if (normalPath !== undefined) return fieldMismatch(normalPath, "the recipe's NORMAL policy differs from the resolution's");
  const expectedTexcoord = precision.texcoord.policy === "QUANTIZE" ? { kind: "QUANTIZE", step: precision.texcoord.step, sets: [...precision.texcoord.sets] } : { kind: "NONE" };
  const texcoordPath = findDataMismatch(expectedTexcoord, attributes === undefined ? { kind: "NONE" } : attributes.texcoord, `${base}.attributes.texcoord`);
  if (texcoordPath !== undefined) return fieldMismatch(texcoordPath, "the recipe's TEXCOORD policy differs from the resolution's");
  return undefined;
}

/**
 * RSP-6G-E CORR3: proves that the recipe's reference views ARE the canonical Reference View Rig of the AUTHENTICATED prepared bounds.
 *
 * The reference views' clip matrices are PRESERVATION EVIDENCE (they decide what silhouette / coverage the gates measure), not decoration, so a recipe whose
 * matrices are arbitrary must not borrow a governed D calibration standing. The canonical rig is regenerated by the EXISTING `buildGeometryReferenceRig` (no
 * matrix, framing or rounding logic is duplicated here) from exactly the inputs the calibrated recipe builder feeds it: the original request's prepared
 * bounds, the authentic resolution's raster policy / relevance / role. The raster BUDGET is a proof-only, deterministic one (the rig's own view count and the
 * calibrated raster size, so the budget gate can never refuse a legitimate rig and never relaxes anything); it is not recipe, toolchain or identity material
 * and not a new product policy. If the rig cannot be regenerated there is no canonical rig to compare against: that is a fail-closed binding refusal, never a
 * fallback and never "evidence insufficient". Then every view, IN ORDER, is compared with exact equality (no epsilon): `viewId`, matrix length, each of the 16
 * matrix elements, `rasterWidth`, `rasterHeight` (key order of an object is irrelevant; array order is not; `-0` and `+0` are different values to `Object.is`).
 * The bounds are only READ; the request, the resolution and the recipe are never mutated or normalized.
 */
function findCanonicalReferenceRigMismatch(
  referenceViews: GeometryCandidateLadderPreservationValidationPolicy["referenceViews"],
  resolution: GeometryPolicyResolution,
  preparedBounds: GeometryReferenceRigBounds,
  rasterSize: { readonly width: number; readonly height: number },
  base: string,
): Refusal | undefined {
  const rigOutcome = buildGeometryReferenceRig({
    bounds: preparedBounds,
    rasterPolicy: resolution.rasterPolicy,
    relevance: resolution.relevance,
    role: resolution.role,
    rasterBudget: {
      maxReferenceViewCount: GEOMETRY_REFERENCE_RIG_VIEW_COUNT,
      maxRasterWidth: rasterSize.width,
      maxRasterHeight: rasterSize.height,
      maxTotalRasterPixels: GEOMETRY_REFERENCE_RIG_VIEW_COUNT * rasterSize.width * rasterSize.height,
    },
  });
  if (rigOutcome.kind !== "BUILT") {
    const detail = rigOutcome.kind === "INVALID_REQUEST" ? `${rigOutcome.kind} ${rigOutcome.code}: ${rigOutcome.reason}` : `${rigOutcome.kind}: ${rigOutcome.reason}`;
    return fieldMismatch(`${base}.referenceViews`, `the canonical Reference View Rig cannot be regenerated from the authenticated prepared bounds, so the recipe's reference views cannot be proven (${detail})`);
  }
  const canonicalViews = rigOutcome.rig.views.map((view) => ({
    viewId: view.viewId,
    clipFromPreparedPosition: [...view.clipFromPreparedPosition],
    rasterWidth: view.rasterWidth,
    rasterHeight: view.rasterHeight,
  }));
  const rigPath = findDataMismatch(canonicalViews, referenceViews, `${base}.referenceViews`);
  if (rigPath !== undefined) {
    return fieldMismatch(rigPath, "the recipe's reference views differ from the canonical Reference View Rig regenerated from the authenticated prepared bounds (exact equality, canonical order, no epsilon)");
  }
  return undefined;
}

/** The validation half of the proof (raster size per view, canonical Reference View Rig, thin-part policy, full-coverage gate policy) -- shared by both tier shapes. */
function findValidationMismatch(
  validation: GeometryCandidateLadderPreservationValidationPolicy | undefined,
  resolution: GeometryPolicyResolution,
  tier: GeometryTargetResolutionRecord["tier"],
  preparedBounds: GeometryReferenceRigBounds,
  base: string,
): Refusal | undefined {
  if (validation === undefined) return fieldMismatch(`${base}`, "the recipe carries no preservation validation policy (an ungated tier is never a calibrated tier)");

  // raster size: the rig's fixed view count, every view at the calibrated size for the resolution's relevance
  if (validation.referenceViews.length !== GEOMETRY_REFERENCE_RIG_VIEW_COUNT) {
    return fieldMismatch(`${base}.referenceViews.length`, `the recipe carries ${String(validation.referenceViews.length)} reference view(s); the Reference View Rig has ${String(GEOMETRY_REFERENCE_RIG_VIEW_COUNT)}`);
  }
  const { size } = resolveGeometryReferenceRigRasterSize(resolution.relevance, resolution.rasterPolicy);
  for (let index = 0; index < validation.referenceViews.length; index += 1) {
    const view = validation.referenceViews[index];
    if (view === undefined) return fieldMismatch(`${base}.referenceViews[${String(index)}]`, "missing reference view");
    if (view.rasterWidth !== size.width) return fieldMismatch(`${base}.referenceViews[${String(index)}].rasterWidth`, "the recipe's raster width differs from the resolution's calibrated raster size");
    if (view.rasterHeight !== size.height) return fieldMismatch(`${base}.referenceViews[${String(index)}].rasterHeight`, "the recipe's raster height differs from the resolution's calibrated raster size");
  }

  // RSP-6G-E CORR3: the matrices (and the view ids) must be the canonical rig of the AUTHENTICATED prepared bounds
  const rigMismatch = findCanonicalReferenceRigMismatch(validation.referenceViews, resolution, preparedBounds, size, base);
  if (rigMismatch !== undefined) return rigMismatch;

  // thin-part policy
  if (validation.thinPartPolicy === undefined) return fieldMismatch(`${base}.thinPartPolicy`, "the recipe carries no thin-part policy");
  const thinPath = findDataMismatch(
    { thinRegionMaxDistancePixels: resolution.thinPartPolicy.thinRegionMaxDistancePixels, minimumLostThinPixelsToFlag: resolution.thinPartPolicy.minimumLostThinPixelsToFlag },
    validation.thinPartPolicy,
    `${base}.thinPartPolicy`,
  );
  if (thinPath !== undefined) return fieldMismatch(thinPath, "the recipe's thin-part policy differs from the resolution's");

  // gate policy: rebuilt by the EXISTING C full-coverage builder over the resolution's own constraints, then compared whole (every limit, every disposition,
  // the incomplete-evidence action; no extra and no missing key)
  const tierPolicy = resolution.tiers[tier];
  const gate = buildFullCoverageGatePolicy({
    tier: {
      protectUvSeams: resolution.simplification.protectUvSeams,
      referenceViewCount: GEOMETRY_REFERENCE_RIG_VIEW_COUNT,
      thinPartPolicyPresent: true,
      attributeQuantizationRequested: tierPolicy.attributeQuantizationRequested,
    },
    constraints: tierPolicy.gateConstraints,
    incompleteEvidenceAction: resolution.incompleteEvidenceAction,
  });
  if (gate.kind !== "BUILT") {
    return refuse("RESOLUTION_GATE_POLICY_REFUSED", `resolution.tiers.${tier}.gateConstraints`, `the full-coverage gate-policy builder refused the resolution's constraints: ${gate.code}`, gate.code);
  }
  const gatePath = findDataMismatch(gate.gatePolicy, validation.gatePolicy, `${base}.gatePolicy`);
  if (gatePath !== undefined) return fieldMismatch(gatePath, "the recipe's gate policy differs from the full-coverage policy built from the resolution");
  return undefined;
}

function quantizationOf(intent: GeometryPrecisionTierIntent | undefined): GeometryBoundQuantizationRequest {
  if (intent === undefined) return { position: false, normal: false, texcoord: false };
  return {
    position: intent.positionPolicy.kind === "QUANTIZE",
    normal: intent.attributePolicy?.normal.kind === "QUANTIZE",
    texcoord: intent.attributePolicy?.texcoord.kind === "QUANTIZE",
  };
}

function mint(data: GeometryCatalogCandidateBindingData): GeometryCatalogCandidateBinding {
  const frozen = Object.freeze({ ...data, quantization: Object.freeze({ ...data.quantization }) }) as GeometryCatalogCandidateBinding;
  trustedGeometryCatalogCandidateBindings.add(frozen);
  return frozen;
}

/** The facts the CORR1 recipe proof establishes (everything a binding needs besides the resolution, the record and the CORR2 authentication facts). */
export interface GeometryRecipeProof {
  readonly shape: GeometryTierExecutionShape["kind"];
  readonly quantization: GeometryBoundQuantizationRequest;
  readonly expectedFinalLogicalOutputIdentity: string | null;
  readonly recipeHash: string | null;
  readonly toolchainIdentity: string | null;
}

/**
 * The CORR1 proof input. RSP-6G-E CORR3: `preparedBounds` is REQUIRED -- the prepared bounds of the AUTHENTICATED original resolution request (the binder passes
 * `authentication.resolutionRequest.preparedBounds`; never candidate, post-simplification, post-quantization or display bounds, never bounds reconstructed from
 * matrices). They are the only input the canonical Reference View Rig is regenerated from.
 */
export type GeometryRecipeProofInput = Omit<BindGeometryCandidateToCatalogResolutionInput, "catalog" | "resolutionRequest"> & { readonly preparedBounds: GeometryReferenceRigBounds };

export type GeometryRecipeProofOutcome = { readonly kind: "PROVEN"; readonly proof: GeometryRecipeProof } | Refusal;

/**
 * The CORR1 recipe proof (plus, since CORR3, the canonical Reference View Rig proof against the supplied `preparedBounds`): proves, or refuses, that the ACTUAL recipe a candidate was produced from was authored from `resolution` for the
 * DF-1 `record`. It proves nothing about where `resolution` came from and NEVER mints a binding -- it is exported only so the tests can show that, on its own, it
 * finds a recipe consistent with a self-consistent FORGED resolution (which is exactly why {@link bindGeometryCandidateToCatalogResolution} authenticates first).
 * Pure and total over its inputs; never mutates them. The refusal names the first mismatching field. See the module doc for the exact checks and their order.
 */
export function proveGeometryCandidateRecipeAgainstResolution(input: GeometryRecipeProofInput): GeometryRecipeProofOutcome {
  const { resolution, record, recipe, preparedBounds } = input;

  // 1. the DF-1 record must be exactly what DF-1 derives from THIS resolution's target policy (pure DF-1; no catalog is consulted).
  const tierPolicy = resolution.tiers[record.tier];
  if (tierPolicy === undefined || tierPolicy.tier !== record.tier) return refuse("RECORD_RESOLUTION_MISMATCH", "record.tier", `the resolution carries no policy for tier ${JSON.stringify(record.tier)}`);
  if (record.role !== resolution.role) return refuse("RECORD_RESOLUTION_MISMATCH", "record.role", "the DF-1 record's role differs from the resolution's");
  if (record.relevance !== resolution.relevance) return refuse("RECORD_RESOLUTION_MISMATCH", "record.relevance", "the DF-1 record's relevance differs from the resolution's");
  if (record.policyInputIdentity !== resolution.targetResolutionPolicy.policyInputIdentity) {
    return refuse("RECORD_RESOLUTION_MISMATCH", "record.policyInputIdentity", "the DF-1 record was resolved with a different target-resolution policy than the resolution's");
  }
  const derived = resolveGeometryTopologyTarget({ basis: record.basis, tier: record.tier, role: resolution.role, relevance: resolution.relevance, policy: resolution.targetResolutionPolicy });
  if (derived.kind !== "RESOLVED") return refuse("RECORD_RESOLUTION_MISMATCH", "record", `DF-1 refuses to resolve this basis with the resolution's policy (${derived.code})`, derived.code);
  const recordPath = findDataMismatch(derived.record, record, "record");
  if (recordPath !== undefined) return refuse("RECORD_RESOLUTION_MISMATCH", recordPath, "the DF-1 record is not what DF-1 derives from the resolution's target policy and the record's own prepared basis");

  const shape = resolveGeometryTierExecutionShape(record, resolution.precision.requestsQuantization);

  // 2. a no-transform slot has NO candidate and therefore no recipe: nothing is fabricated.
  if (shape.kind === "NO_TRANSFORM_CANDIDATE") {
    if (recipe !== undefined) return refuse("RECIPE_NOT_EXPECTED", "recipe", "the resolution and the DF-1 record imply no candidate (no reduction needed and no quantization); no recipe exists for this slot");
    return {
      kind: "PROVEN",
      proof: { shape: shape.kind, quantization: { position: false, normal: false, texcoord: false }, expectedFinalLogicalOutputIdentity: null, recipeHash: null, toolchainIdentity: null },
    };
  }
  if (recipe === undefined) return refuse("RECIPE_NOT_SUPPLIED", "recipe", `the resolution and the DF-1 record imply a ${shape.kind}; the actual resolved recipe is required to bind a candidate to it`);

  const parseInput = {
    resolvedRecipe: recipe.resolvedRecipe,
    toolchainIdentity: recipe.toolchainIdentity,
    geometryAnalysisIdentity: recipe.geometryAnalysisIdentity,
    toolchainManifest: recipe.toolchainManifest,
  };

  if (shape.kind === "PRECISION_ONLY_TIER") {
    // 3a. precision-only tier: the strict DI-1 parser, then the Stage-40 / validation / evidence-intent comparison.
    const parsed = parsePrecisionOnlyTierIntent(parseInput);
    if (parsed.kind !== "PARSED") return refuse("RECIPE_PARSE_REFUSED", "recipe", `the precision-only recipe parser refused the recipe: ${parsed.kind}`, parsed.kind);
    const { tierIntent } = parsed;
    const stage40 = tierIntent.precisionTierIntent;

    if (!geometryAnalysisIdentitiesMatch(stage40.geometryAnalysisIdentity, record.basis.identity)) {
      return fieldMismatch("recipe.geometryAnalysisIdentity", "the recipe's source / selection / primitive identity differs from the DF-1 record's prepared basis identity");
    }
    if (tierIntent.preservationIntent.protectUvSeams !== resolution.simplification.protectUvSeams) {
      return fieldMismatch("recipe.preservation.evidence.protectUvSeams", "the precision-only evidence intent's UV-seam protection differs from the resolution's");
    }
    const validationMismatch = findValidationMismatch(tierIntent.preservationValidation, resolution, record.tier, preparedBounds, "recipe.preservation.validation");
    if (validationMismatch !== undefined) return validationMismatch;
    const precisionMismatch = findPrecisionMismatch(stage40, resolution);
    if (precisionMismatch !== undefined) return precisionMismatch;

    return {
      kind: "PROVEN",
      proof: { shape: shape.kind, quantization: quantizationOf(stage40), expectedFinalLogicalOutputIdentity: stage40.logicalOutputIdentity, recipeHash: stage40.recipeHash, toolchainIdentity: stage40.toolchainIdentity },
    };
  }

  // 3b. simplification tier: the strict ladder parser + the strict Stage-40 binding parser.
  const ladder = parseCandidateLadderTierIntent(parseInput);
  if (ladder.kind !== "PARSED") return refuse("RECIPE_PARSE_REFUSED", "recipe", `the candidate-ladder recipe parser refused the recipe: ${ladder.kind}`, ladder.kind);
  const { tierIntent } = ladder;
  const precisionBinding = parseGeometryPrecisionRecipeBinding(parseInput);
  if (precisionBinding.kind !== "BOUND") {
    return refuse("RECIPE_PARSE_REFUSED", "recipe.geometryPrecision", `the Stage-40 recipe parser refused the recipe: ${precisionBinding.innerKind}`, precisionBinding.innerKind);
  }
  const stage40: GeometryPrecisionTierIntent | undefined = precisionBinding.binding.kind === "REQUESTED" ? precisionBinding.binding.intent : undefined;

  if (!geometryAnalysisIdentitiesMatch(tierIntent.geometryAnalysisIdentity, record.basis.identity)) {
    return fieldMismatch("recipe.geometryAnalysisIdentity", "the recipe's source / selection / primitive identity differs from the DF-1 record's prepared basis identity");
  }
  if (tierIntent.tier !== record.tier) return fieldMismatch("recipe.simplification.ladderTier", "the recipe's ladder tier differs from the DF-1 record's tier");
  if (stage40 !== undefined) {
    // the two parsed intents must describe ONE recipe on ONE toolchain (the same cross-check the ladder job makes)
    if (!geometryAnalysisIdentitiesMatch(stage40.geometryAnalysisIdentity, tierIntent.geometryAnalysisIdentity) || stage40.recipeHash !== tierIntent.recipeHash || stage40.toolchainIdentity !== tierIntent.toolchainIdentity) {
      return fieldMismatch("recipe.geometryPrecision", "the Stage-40 intent and the tier intent do not describe the same recipe on the same toolchain");
    }
  }

  if (tierIntent.simplification.targetTriangleCount !== shape.targetTriangleCount) {
    return fieldMismatch("recipe.simplification.targetTriangleCount", "the recipe's target triangle count differs from the DF-1 target");
  }
  if (tierIntent.simplification.targetError !== tierPolicy.targetError) {
    return fieldMismatch("recipe.simplification.targetError", "the recipe's target error differs from the resolution's tier target error (exact equality)");
  }
  const preservation = tierIntent.simplification.preservation;
  if (preservation === undefined) return fieldMismatch("recipe.simplification.preservation", "the recipe carries no preservation intent (a calibrated simplification tier always carries one)");
  const { simplification } = resolution;
  if (preservation.mode !== simplification.mode) return fieldMismatch("recipe.simplification.preservation.mode", "the recipe's preservation mode differs from the resolution's");
  if (preservation.protectPrimitiveBorders !== simplification.protectPrimitiveBorders) {
    return fieldMismatch("recipe.simplification.preservation.protectPrimitiveBorders", "the recipe's border protection differs from the resolution's");
  }
  if (preservation.protectUvSeams !== simplification.protectUvSeams) {
    return fieldMismatch("recipe.simplification.preservation.protectUvSeams", "the recipe's UV-seam protection differs from the resolution's");
  }
  if (preservation.fallback !== simplification.fallback) return fieldMismatch("recipe.simplification.preservation.fallback", "the recipe's fallback policy differs from the resolution's");
  const weightsPath = findDataMismatch(sortedWeights(simplification.attributeWeights), sortedWeights(preservation.attributeWeights), "recipe.simplification.preservation.attributeWeights");
  if (weightsPath !== undefined) return fieldMismatch(weightsPath, "the recipe's attribute weights differ from the resolution's (compared in canonical semantic order)");

  const validationMismatch = findValidationMismatch(tierIntent.preservationValidation, resolution, record.tier, preparedBounds, "recipe.simplification.preservation.validation");
  if (validationMismatch !== undefined) return validationMismatch;
  const precisionMismatch = findPrecisionMismatch(stage40, resolution);
  if (precisionMismatch !== undefined) return precisionMismatch;

  return {
    kind: "PROVEN",
    proof: {
      shape: shape.kind,
      quantization: quantizationOf(stage40),
      // The FINAL candidate is the Stage-40 candidate when Stage 40 exists (its own, different, identity); otherwise the tier's whole-recipe identity.
      expectedFinalLogicalOutputIdentity: stage40 !== undefined ? stage40.logicalOutputIdentity : tierIntent.logicalOutputIdentity,
      recipeHash: tierIntent.recipeHash,
      toolchainIdentity: tierIntent.toolchainIdentity,
    },
  };
}

/**
 * Proves, or refuses, that a candidate's ACTUAL recipe was authored from a D resolution that is itself AUTHENTIC, and mints the only trusted binding.
 *
 *   1. RSP-6G-E CORR2 authentication (governed catalog, explicit request, pure resolver, complete semantic equality) -- a failure is
 *      `CATALOG_RESOLUTION_AUTHENTICATION_FAILED` and nothing else is evaluated;
 *   2. the CORR1 recipe proof against the (now authentic) resolution -- DF-1 record, strict parsers, every output-relevant field, the expected final identity;
 *   3. only then is the binding minted (deep-frozen copies of the resolution, the record and the request; the governed catalog snapshot; the proven facts).
 *
 * The request's precision level equals the recipe's precision label by transitivity of the proofs (request = resolution in step 1; resolution = recipe in step 2).
 * Pure and total over its inputs; never mutates them. The refusal names the first mismatching field.
 */
export function bindGeometryCandidateToCatalogResolution(input: BindGeometryCandidateToCatalogResolutionInput): GeometryCatalogCandidateBindingOutcome {
  const { catalog, resolutionRequest, resolution, record, recipe } = input;

  const authentication = authenticateGeometryPolicyResolution({ catalog, resolutionRequest, resolution, record });
  if (authentication.kind !== "AUTHENTIC") {
    return { kind: "INVALID_BINDING_INPUT", code: "CATALOG_RESOLUTION_AUTHENTICATION_FAILED", path: authentication.path, reason: authentication.detail, authenticationReason: authentication.reason, ...(authentication.innerKind === undefined ? {} : { innerKind: authentication.innerKind }) };
  }

  // RSP-6G-E CORR3: the recipe is proven against the AUTHENTICATED request's prepared bounds (the frozen copy), so the Reference View Rig is bound to bounds the
  // governed D chain has already accepted -- not to anything the recipe, the candidate or the caller's loose fields say.
  const proven = proveGeometryCandidateRecipeAgainstResolution({ resolution, record, preparedBounds: authentication.resolutionRequest.preparedBounds, ...(recipe === undefined ? {} : { recipe }) });
  if (proven.kind !== "PROVEN") return proven;

  return {
    kind: "BOUND",
    binding: mint({
      bindingVersion: GEOMETRY_CATALOG_CANDIDATE_BINDING_VERSION,
      ...proven.proof,
      resolution: deepFreezeCopy(resolution),
      record: deepFreezeCopy(record),
      catalog: authentication.catalog,
      resolutionRequest: authentication.resolutionRequest,
      authentication: Object.freeze({ catalogRule: GEOMETRY_CATALOG_AUTHENTICATION_RULES.catalog, resolutionRule: GEOMETRY_CATALOG_AUTHENTICATION_RULES.resolution }),
    }),
  };
}
