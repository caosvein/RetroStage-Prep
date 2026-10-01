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
/**
 * RSP-6G-C (C2): bumped `.v1` -> `.v2` ONCE. The evaluation OUTPUT SHAPE
 * gained two required fields -- `attributeQuantization` and `gateCoverage` --
 * so a consumer must be able to tell a v1-shaped evaluation from a v2-shaped
 * one from the version marker alone (the worker protocol's evaluation-version
 * equality check therefore rejects a stale-shaped evaluation instead of
 * silently accepting it). No measured value, diagnostic, or gate status of a
 * legacy-policy recipe changed (proven by the golden differential in
 * `geometry-preservation-gate-extension.test.ts`); RSP-6F-C, which added
 * `finalGeometryDegeneracy`, bumped only the implementation version below --
 * this marker is bumped now because the required-field additions here are
 * consumed structurally (`gateCoverage` is read by the RSP-6G disposition layer).
 */
export const GEOMETRY_PRESERVATION_EVALUATION_VERSION = "rsp6e.geometryCandidatePreservationEvaluation.v2" as const;
export type GeometryPreservationEvaluationVersion = typeof GEOMETRY_PRESERVATION_EVALUATION_VERSION;

/**
 * RSP-6E §33: this package's own preservation-EVALUATOR implementation
 * version (silhouette rasterizer, thin-part detector, UV-seam/material-
 * boundary retention measurement, gate precedence logic) -- bumped
 * whenever ANY of that evaluation behavior changes materially, independent
 * of the admitted meshoptimizer package version or the simplifier
 * adapter's own version.
 *
 * RSP-6G-C (C2): bumped v2 -> v3 ONCE (`geometry-preservation-evaluator-v3`)
 * for the whole slice: four additive gate constraints (introduced
 * degeneracy, retained-but-collapsed protected edges, NORMAL quantization
 * deviation, introduced UV degeneracy), the additive `attributeQuantization`
 * and `gateCoverage` evidence, and the widened gate-policy key set. This
 * flows into `ToolchainIdentity` and therefore `LogicalOutputIdentity` of
 * every tier that runs preservation evaluation -- INTENTIONALLY; `RecipeHash`
 * of an unchanged legacy recipe is unaffected (the evaluator version is not
 * recipe material).
 */
export const RSP6E_PRESERVATION_EVALUATOR_IMPLEMENTATION_VERSION = "geometry-preservation-evaluator-v3" as const;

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
