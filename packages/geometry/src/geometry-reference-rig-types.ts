/**
 * RSP-6G-C: contracts of the Geometry Preservation Reference View Rig --
 * a PURE, headless builder that turns mesh-shared PREPARED-position bounds
 * plus an explicit caller-supplied raster policy into the
 * `GeometryPreservationReferenceView[]` the RSP-6E preservation evaluator
 * consumes. It is NOT Source 11's Reference Presentation Rig: no
 * lighting, background, atmosphere, profile, A/B presentation, perspective
 * camera, Babylon object or UI concept exists here.
 *
 * NO HIDDEN NUMBERS: every raster size is supplied by the caller (tests
 * label theirs `TEST_ONLY`); this module ships no production raster size,
 * no near/mid/far distance and no default relevance. The only numbers it
 * fixes are the rig's own geometric mechanics (the direction set, the
 * framing margin and the rounding rule), all versioned in
 * `geometry-reference-rig-version.ts`.
 */
import type { GeometryPreservationReferenceView, GeometryPreservationResourceBudget } from "./geometry-preservation-types.ts";
import type { GeometryAssetRole, GeometryRelevanceHint } from "./geometry-policy-vocabulary.ts";
import type { GeometryReferenceRigVersion } from "./geometry-reference-rig-version.ts";

export type GeometryReferenceRigVec3 = readonly [number, number, number];

/** The mesh-shared bounds of the PREPARED positions (mesh-local space). The rig never reads a mesh; the caller measures the bounds. */
export interface GeometryReferenceRigBounds {
  readonly min: GeometryReferenceRigVec3;
  readonly max: GeometryReferenceRigVec3;
}

export interface GeometryReferenceRigRasterSize {
  readonly width: number;
  readonly height: number;
}

/**
 * The caller's explicit relevance -> raster-size table. A smaller raster
 * stands in for "farther" (an orthographic silhouette has no distance), so
 * `closeView >= midView >= distant` in BOTH dimensions is required. Every
 * member is required: there is no default for a missing one.
 */
export interface GeometryReferenceRigRasterPolicy {
  readonly closeView: GeometryReferenceRigRasterSize;
  readonly midView: GeometryReferenceRigRasterSize;
  readonly distant: GeometryReferenceRigRasterSize;
}

/** The existing RSP-6E raster budgets the rig must respect (a strict subset of `GeometryPreservationResourceBudget`, never a second budget concept). */
export type GeometryReferenceRigRasterBudget = Pick<
  GeometryPreservationResourceBudget,
  "maxReferenceViewCount" | "maxRasterWidth" | "maxRasterHeight" | "maxTotalRasterPixels"
>;

export interface GeometryReferenceRigRequest {
  readonly bounds: GeometryReferenceRigBounds;
  /** Explicit; may not be omitted, and has no default. */
  readonly rasterPolicy: GeometryReferenceRigRasterPolicy;
  /** Explicit; `UNSPECIFIED` is honest and resolves conservatively (see `resolveGeometryReferenceRigRasterSize`). Never inferred from the bounds. */
  readonly relevance: GeometryRelevanceHint;
  /** Provenance only: the rig's views do not depend on the role. Never inferred. */
  readonly role: GeometryAssetRole;
  readonly rasterBudget: GeometryReferenceRigRasterBudget;
}

export const GEOMETRY_REFERENCE_RIG_RASTER_RULES = ["EXPLICIT_SIZE_FOR_RELEVANCE", "UNSPECIFIED_COMPONENTWISE_MAX_OF_SUPPLIED_SIZES"] as const;
export type GeometryReferenceRigRasterRule = (typeof GEOMETRY_REFERENCE_RIG_RASTER_RULES)[number];

export type GeometryReferenceRigViewKind = "AXIS_ALIGNED" | "OBLIQUE";

/** One fixed view direction of the rig: its stable short name (part of the `viewId`), kind, and the exact unit vector along which the orthographic camera's depth axis points. */
export interface GeometryReferenceRigDirection {
  readonly name: string;
  readonly kind: GeometryReferenceRigViewKind;
  readonly forward: GeometryReferenceRigVec3;
}

/** A successfully built rig: provenance plus the canonical-order views. Only `views` is recipe material; every other field is provenance/evidence. */
export interface GeometryReferenceRig {
  readonly rigVersion: GeometryReferenceRigVersion;
  readonly viewIdPrefix: string;
  readonly projection: "ORTHOGRAPHIC";
  readonly framingMarginFraction: number;
  readonly matrixSignificantDigits: number;
  readonly role: GeometryAssetRole;
  readonly relevance: GeometryRelevanceHint;
  readonly rasterRule: GeometryReferenceRigRasterRule;
  readonly rasterSize: GeometryReferenceRigRasterSize;
  /** The view names, in the same canonical order as `views`. */
  readonly viewNames: readonly string[];
  /** Canonical order: six axis-aligned views, then the fixed oblique views. Same shape the 6E evaluator and the recipe parser already accept. */
  readonly views: readonly GeometryPreservationReferenceView[];
}

export const GEOMETRY_REFERENCE_RIG_INVALID_CODES = [
  "INVALID_BOUNDS",
  "DEGENERATE_BOUNDS",
  "INVALID_RASTER_POLICY",
  "INVALID_RASTER_BUDGET",
  "INVALID_RELEVANCE",
  "INVALID_ROLE",
  "DEGENERATE_VIEW_FIT",
  "NON_FINITE_MATRIX",
  "FRAMING_NOT_CONTAINED",
] as const;
export type GeometryReferenceRigInvalidCode = (typeof GEOMETRY_REFERENCE_RIG_INVALID_CODES)[number];

/** Discriminated outcome: a rig is either built completely or not at all -- there is never a partial view set. */
export type GeometryReferenceRigOutcome =
  | { readonly kind: "BUILT"; readonly rig: GeometryReferenceRig }
  | { readonly kind: "INVALID_REQUEST"; readonly code: GeometryReferenceRigInvalidCode; readonly reason: string }
  | { readonly kind: "RESOURCE_LIMIT"; readonly reason: string };
