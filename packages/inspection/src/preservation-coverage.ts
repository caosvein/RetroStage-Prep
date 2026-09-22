/**
 * RSP-5: per-source preservation-feature coverage.
 *
 * Reuses (never redefines) `@retrostage-prep/asset-semantics`'s
 * `PreservationFeature` vocabulary (Source 16's 15 governed features).
 * `InspectionPreservationCoverage` records, for THIS specific source,
 * whether each governed feature is actually exercised (e.g. does it have
 * `vertexColors`, `morphTargets`) -- a factual observation about the
 * source, never a policy decision. What must happen as a *result* of a
 * feature being present (its `PreservationFeaturePolicy`) is looked up
 * separately, from asset-semantics itself, by whichever later milestone
 * acts on this coverage -- this module does not duplicate that policy
 * table.
 *
 * Every one of asset-semantics's 15 `PreservationFeature` values must be
 * present as a key -- a coverage record that is silently missing a
 * governed feature (e.g. because a future Source-16 revision adds a 16th
 * feature that this package's construction path forgot to handle) is
 * rejected rather than treated as "false"/"not present", so a schema drift
 * is caught at construction time rather than silently under-reporting
 * coverage.
 */

import { PRESERVATION_FEATURES, type PreservationFeature } from "@retrostage-prep/asset-semantics";

export type InspectionPreservationCoverage = Readonly<Record<PreservationFeature, boolean>>;

export function createInspectionPreservationCoverage(
  input: Readonly<Record<PreservationFeature, boolean>>,
): InspectionPreservationCoverage {
  const coverage = {} as Record<PreservationFeature, boolean>;
  for (const feature of PRESERVATION_FEATURES) {
    const value = input[feature];
    if (typeof value !== "boolean") {
      throw new TypeError(
        `InspectionPreservationCoverage must include a boolean value for governed feature "${feature}".`,
      );
    }
    coverage[feature] = value;
  }
  return Object.freeze(coverage);
}

export function isInspectionPreservationCoverage(
  value: unknown,
): value is InspectionPreservationCoverage {
  if (typeof value !== "object" || value === null) {
    return false;
  }
  const candidate = value as Record<string, unknown>;
  return PRESERVATION_FEATURES.every((feature) => typeof candidate[feature] === "boolean");
}
