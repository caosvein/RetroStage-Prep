/**
 * RSP-6E §33/§50: the explicit implementation-format/version marker for a
 * {@link import("./geometry-preservation-types.ts").GeometryCandidatePreservationEvaluation},
 * plus the evaluator's own implementation-version string -- mirrors
 * `static-candidate-version.ts`/`candidate-ladder-version.ts`'s own
 * precedent exactly (a plain, versioned string constant, never a
 * timestamp).
 *
 * RSP-6E §33 explicit instruction: "introduce an explicit RSP-6E
 * preservation evaluator version constant" -- a real, versioned
 * identifier distinct from `STATIC_GEOMETRY_CANDIDATE_SIMPLIFIER_IMPLEMENTATION_VERSION`
 * (which continues to identify the SIMPLIFIER call path -- see
 * `meshoptimizer-simplifier.ts`'s own RSP-6E addition,
 * `RSP6E_PRESERVATION_SIMPLIFIER_ADAPTER_VERSION`). The evaluator (this
 * module's `GEOMETRY_PRESERVATION_EVALUATOR_VERSION`) and the simplifier
 * adapter are two SEPARATE pieces of versioned evidence, because a future
 * change to either one alone (e.g. a smarter silhouette rasterizer with
 * unchanged simplifier behavior, or vice versa) must be distinguishable
 * from the other via `ToolchainIdentity` (RSP-6E §33/§34) -- never
 * conflated into one shared version string.
 */
export const GEOMETRY_PRESERVATION_EVALUATION_VERSION = "rsp6e.geometryCandidatePreservationEvaluation.v1" as const;
export type GeometryPreservationEvaluationVersion = typeof GEOMETRY_PRESERVATION_EVALUATION_VERSION;

/**
 * RSP-6E §33: this package's own preservation-EVALUATOR implementation
 * version (silhouette rasterizer, thin-part detector, UV-seam/material-
 * boundary retention measurement, gate precedence logic) -- bumped
 * whenever ANY of that evaluation behavior changes materially, independent
 * of the admitted meshoptimizer package version or the simplifier
 * adapter's own version.
 */
export const RSP6E_PRESERVATION_EVALUATOR_IMPLEMENTATION_VERSION = "geometry-preservation-evaluator-v2" as const;

/**
 * CORR1 item 10: the real semantic capability NAME for RSP-6E preservation
 * evaluation -- mirrors `@retrostage-prep/intake`'s own
 * `SIMPLIFY_MESH_CAPABILITY` ("MESH_SIMPLIFICATION") precedent exactly:
 * a plain, versionless capability KEY (the identity-sensitive VERSION is
 * `RSP6E_PRESERVATION_EVALUATOR_IMPLEMENTATION_VERSION` above, carried
 * alongside it, never folded into the key itself).
 *
 * RSP-6F-C (2026-09-28): bumped v1 -> v2 -- the evaluator's own algorithm
 * materially changed: `evaluateUvSeamEvidence`/`evaluateMaterialBoundaryEvidence`
 * now additionally measure whether a topologically-RETAINED protected edge
 * geometrically COLLAPSED in the final candidate positions (new evidence
 * fields on `GeometryPreservationBoundaryRetentionEvidence`, RSP-6F-C
 * SS21/SS22), and `GeometryCandidatePreservationEvaluation` now additionally
 * carries `finalGeometryDegeneracy` (RSP-6F-C SS11, `geometry-final-
 * integrity.ts`) -- neither existed under v1. No test in this repository
 * hardcodes the v1 literal string (every caller imports this constant), so
 * this bump requires no test-fixture edits.
 *
 * `packages/geometry`
 * never imports `@retrostage-prep/processing-ir`'s `CapabilityManifest`/
 * `computeToolchainIdentity` machinery directly (this package stays
 * free of that orchestration-layer concept, exactly like
 * `static-candidate-types.ts`'s own `implementationCapability` field
 * does for `"MESH_SIMPLIFICATION"`); an orchestration-layer caller that
 * DOES build a real `CapabilityManifest` (RSP-9/10 territory) admits
 * this capability using this exact string, paired with
 * `RSP6E_PRESERVATION_EVALUATOR_IMPLEMENTATION_VERSION` as its
 * `implementationVersion` and `"LOGICALLY_DETERMINISTIC"` as its
 * `determinismClass` -- proven, in this milestone, by a real (never
 * mocked) `createCapabilityManifest`/`computeToolchainIdentity` test
 * showing a version change here changes `ToolchainIdentity` ->
 * `LogicalOutputIdentity`, the same proof
 * `geometry-candidate-ladder-recipe.test.ts`'s own D6 already gives for
 * `MESH_SIMPLIFICATION`.
 */
export const GEOMETRY_PRESERVATION_EVALUATION_CAPABILITY = "GEOMETRY_PRESERVATION_EVALUATION" as const;
