/**
 * RSP-6G-D: version markers of the calibrated Geometry Policy Catalog V1 and
 * its pure resolver.
 *
 * PROVENANCE ONLY. None of these markers is `ToolchainIdentity` material and
 * none participates in `RecipeHash` by itself: the catalog and the resolver run
 * BEFORE a recipe exists, and only the ABSOLUTE numbers and operations they
 * emit become recipe material (and therefore hash material). Two catalogs that
 * emit the same absolute numbers produce byte-identical recipes whatever their
 * labels, versions or provenance say. `RECIPE_HASH_FORMAT_TAG` is unchanged.
 */

/** The calibrated catalog's own format/content version. Evidence for resolution records; never hashed. */
export const GEOMETRY_POLICY_CATALOG_VERSION = "rsp6g.geometryPolicyCatalog.v1" as const;
export type GeometryPolicyCatalogVersion = typeof GEOMETRY_POLICY_CATALOG_VERSION;

/** The pure resolver's version. Evidence for resolution records; never hashed. */
export const GEOMETRY_POLICY_RESOLVER_VERSION = "rsp6g.geometryPolicyResolver.v1" as const;
export type GeometryPolicyResolverVersion = typeof GEOMETRY_POLICY_RESOLVER_VERSION;

/**
 * The version of the declared calibration selection rule (the text each
 * catalog family names as its `selectionRule`). Provenance only: the rule is
 * applied by the calibration tooling, never at resolution time.
 */
export const GEOMETRY_CALIBRATION_SELECTION_RULE_VERSION = "rsp6g.geometryCalibrationSelection.v1" as const;
export type GeometryCalibrationSelectionRuleVersion = typeof GEOMETRY_CALIBRATION_SELECTION_RULE_VERSION;

/**
 * The honest status label of the V1 catalog: it is calibrated on the RSP-6
 * geometry golden subset (the L0 + L1 corpus), and it makes no claim about any
 * other corpus, any engine target, any product profile or any creator-facing
 * default. It is a LABEL: never a gate, never hashed.
 */
export const GEOMETRY_POLICY_CATALOG_STATUS_LABEL = "CALIBRATED_ON_RSP6_GEOMETRY_GOLDEN_SUBSET_V1" as const;
export type GeometryPolicyCatalogStatusLabel = typeof GEOMETRY_POLICY_CATALOG_STATUS_LABEL;

/**
 * Version of the first-pass information-budget diagnostic record (the
 * per-asset resolution record the resolver emits beside its numbers).
 * Provenance only.
 */
export const GEOMETRY_INFORMATION_BUDGET_VERSION = "rsp6g.geometryInformationBudget.v1" as const;
export type GeometryInformationBudgetVersion = typeof GEOMETRY_INFORMATION_BUDGET_VERSION;

/**
 * RSP-6G-D CORR1: version of the mesh-local position-precision SCALE-RISK
 * evidence (`geometry-precision-scale-risk.ts`) -- a genuinely new concept, so
 * it carries its own marker. Provenance only: never `ToolchainIdentity`
 * material, never hashed, never part of any `RecipeHash` or
 * `LogicalOutputIdentity`.
 */
export const GEOMETRY_MESH_LOCAL_PRECISION_SCALE_EVIDENCE_VERSION = "rsp6g.meshLocalPrecisionScaleEvidence.v1" as const;
export type GeometryMeshLocalPrecisionScaleEvidenceVersion = typeof GEOMETRY_MESH_LOCAL_PRECISION_SCALE_EVIDENCE_VERSION;
