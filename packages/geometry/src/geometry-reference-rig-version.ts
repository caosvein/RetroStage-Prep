/**
 * RSP-6G-C: the explicit version marker and fixed framing/rounding
 * constants of the Geometry Preservation Reference View Rig.
 *
 * The rig is a PRE-RECIPE builder: it runs before a resolved recipe
 * exists, and its entire effect on candidate identity is carried by the
 * values it emits (`viewId`, the 16 matrix entries and the raster
 * width/height of every reference view), which sit inside the recipe's
 * `preservation.validation.referenceViews` and therefore inside the
 * existing `RecipeHash`. The rig version below is PROVENANCE/EVIDENCE: it
 * is recorded next to the views and embedded in every `viewId`, but it is
 * deliberately NOT `ToolchainIdentity` material (the rig never runs
 * inside a job or a worker, so it is not a capability an executor
 * admits). No second identity, hash or manifest is introduced.
 *
 * WHEN TO BUMP: any change that can alter an emitted `viewId` or matrix
 * entry for identical input -- the direction set or its order, the
 * framing margin, the up-vector rule, the fit rule, the significant-digit
 * rounding rule, or the `viewId` layout. Bumping changes the `viewId`
 * prefix of every view, so a rig-v2 view can never be mistaken for, or
 * hash-collide with, a rig-v1 view.
 */

/** The rig's format/algorithm version, recorded as provenance and embedded in every `viewId`. */
export const GEOMETRY_REFERENCE_RIG_VERSION = "rsp6g.gpvr.v1" as const;
export type GeometryReferenceRigVersion = typeof GEOMETRY_REFERENCE_RIG_VERSION;

/** The `viewId` prefix of every view this rig emits: `<rig version>/`. */
export const GEOMETRY_REFERENCE_RIG_VIEW_ID_PREFIX = "rsp6g.gpvr.v1/" as const;

/**
 * The fixed framing margin, as a FRACTION of each view's fitted half
 * extent: every view's clip window is `(1 + margin)` times the projected
 * half extent of the bounds, so the whole bounding box projects strictly
 * inside `[-1, 1]` on every axis. `1/16` is exactly representable in
 * binary floating point, so `1 + margin` carries no rounding error. This
 * is a rig MECHANIC (a fixed geometric margin), not a product tolerance,
 * raster size, tier or preset.
 */
export const GEOMETRY_REFERENCE_RIG_FRAMING_MARGIN_FRACTION = 0.0625 as const;

/**
 * Every emitted matrix entry is canonicalized to this many SIGNIFICANT
 * decimal digits (`Number(entry.toPrecision(12))`), with `-0` mapped to
 * `0`. Significant digits (rather than a fixed count of decimals) keep the
 * same relative precision for a very small and a very large mesh, and
 * `Number.prototype.toPrecision` is exactly specified, so the result does
 * not depend on the platform's formatting code. Twelve digits perturb an
 * entry by at most ~5e-13 relative, which is far below the framing margin
 * above; the rig re-verifies containment against the ROUNDED matrix
 * rather than assuming it.
 */
export const GEOMETRY_REFERENCE_RIG_MATRIX_SIGNIFICANT_DIGITS = 12 as const;
