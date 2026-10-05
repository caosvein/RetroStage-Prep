/**
 * RSP-6G-E (Layer 1): which catalog numbers are ACTIVE for one candidate slot.
 *
 * WHY. `GeometryPolicyResolution.numbers` is the tier- and relevance-AGNOSTIC union of every number a recipe resolves
 * against (all three ladder tiers, all three raster relevances, every precision level the family carries). The D
 * catalog is honest that some cells -- the raster edge for CLOSE_VIEW / MID_VIEW / UNSPECIFIED, the material-boundary
 * gate limit for ENVIRONMENT_MODULE / UNSPECIFIED roles -- have `INSUFFICIENT_EVIDENCE`. Reading "any number in the
 * resolution is insufficient" as "this slot is insufficient" would block every slot (a STATIC_PROP / DISTANT slot never
 * uses the CLOSE_VIEW raster edge); reading it as "ignore insufficiency" would let an ENVIRONMENT_MODULE tier pass on a
 * material-boundary limit nobody calibrated. This module selects, from the resolved numbers, exactly the cells the slot
 * actually uses, using ONLY the catalog's own per-entry provenance fields (`role`, `relevance`, `context`).
 *
 * A number is ACTIVE for a slot iff
 *  - its `role` is `null` (role-agnostic) or equals the resolution's role, AND
 *  - its `relevance` is `null` (relevance-agnostic) or equals the resolution's relevance, AND
 *  - its `context` is `null`, or equals the slot's ladder tier (a simplification family), or equals the resolution's
 *    precision level (a precision family).
 *
 * PURE and read-only. It reads the catalog through `findGeometryPolicyProvenance`, moves no D number, upgrades no status
 * (an INSUFFICIENT cell stays INSUFFICIENT), calls no resolver and resolves nothing. A resolution that does not agree with
 * the catalog it is checked against (another catalog version, an unknown parameter id, a status that differs from the
 * catalog entry) is an explicit mismatch outcome -- never silently treated as sufficient.
 */
import type { CandidateLadderTier } from "./candidate-ladder-version.ts";
import type { GeometryDispositionCatalogNumberFact } from "./geometry-candidate-disposition-types.ts";
import { findGeometryPolicyProvenance } from "./geometry-policy-resolver.ts";
import type { GeometryPolicyCatalog, GeometryPolicyResolution } from "./geometry-policy-types.ts";

/** The slot the active numbers are selected for. `ladderTier` is the simplification tier the slot belongs to (`null` for a slot that is not a ladder tier). */
export interface GeometryActiveNumberSlot {
  readonly ladderTier: CandidateLadderTier | null;
}

export const GEOMETRY_ACTIVE_NUMBER_MISMATCH_CODES = ["CATALOG_VERSION_MISMATCH", "PARAMETER_UNKNOWN", "STATUS_MISMATCH"] as const;
export type GeometryActiveNumberMismatchCode = (typeof GEOMETRY_ACTIVE_NUMBER_MISMATCH_CODES)[number];

export type GeometryActiveNumbersOutcome =
  | { readonly kind: "SELECTED"; readonly numbers: readonly GeometryDispositionCatalogNumberFact[] }
  /** The resolution does not agree with the catalog; `parameterId` is the first offending id (`null` for a version mismatch). */
  | { readonly kind: "RESOLUTION_CATALOG_MISMATCH"; readonly code: GeometryActiveNumberMismatchCode; readonly parameterId: string | null };

function compareCodeUnits(left: string, right: string): number {
  return left < right ? -1 : left > right ? 1 : 0;
}

export function selectActiveGeometryPolicyNumbers(
  catalog: GeometryPolicyCatalog,
  resolution: Pick<GeometryPolicyResolution, "catalogVersion" | "role" | "relevance" | "precisionLevel" | "numbers">,
  slot: GeometryActiveNumberSlot,
): GeometryActiveNumbersOutcome {
  if (resolution.catalogVersion !== catalog.catalogVersion) {
    return { kind: "RESOLUTION_CATALOG_MISMATCH", code: "CATALOG_VERSION_MISMATCH", parameterId: null };
  }
  const active: GeometryDispositionCatalogNumberFact[] = [];
  for (const reference of resolution.numbers) {
    const provenance = findGeometryPolicyProvenance(catalog, reference.parameterId);
    if (provenance === undefined) {
      return { kind: "RESOLUTION_CATALOG_MISMATCH", code: "PARAMETER_UNKNOWN", parameterId: reference.parameterId };
    }
    if (provenance.status !== reference.status) {
      return { kind: "RESOLUTION_CATALOG_MISMATCH", code: "STATUS_MISMATCH", parameterId: reference.parameterId };
    }
    const roleActive = provenance.role === null || provenance.role === resolution.role;
    const relevanceActive = provenance.relevance === null || provenance.relevance === resolution.relevance;
    const contextActive = provenance.context === null || provenance.context === slot.ladderTier || provenance.context === resolution.precisionLevel;
    if (roleActive && relevanceActive && contextActive) {
      active.push({ parameterId: reference.parameterId, status: provenance.status });
    }
  }
  return { kind: "SELECTED", numbers: active.sort((left, right) => compareCodeUnits(left.parameterId, right.parameterId)) };
}
