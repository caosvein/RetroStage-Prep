/**
 * RSP-6F-D: version/capability constants for the tangent-correctness &
 * MikkTSpace-interoperability slice, mirroring every earlier RSP-6F
 * sibling's own `*-version.ts` pattern (`geometry-precision-version.ts`,
 * `static-candidate-version.ts`) -- a small, standalone module with no
 * behavior of its own, so every other module in this slice (and every
 * caller outside this package) imports ONE stable, non-circular source
 * for these strings rather than duplicating them.
 */

/** Bumped whenever the PUBLIC contract shape of the tangent-necessity/regeneration types in this slice changes in a way a caller needs to know about (mirrors `StaticGeometryCandidateVersion`/`GeometryPrecisionCandidateVersion`'s own role). */
export const TANGENT_REGENERATION_CONTRACT_VERSION = "rsp6f-d.tangentRegeneration.v1" as const;
export type TangentRegenerationContractVersion = typeof TANGENT_REGENERATION_CONTRACT_VERSION;

/**
 * The real, installed upstream `meshoptimizer` package version this
 * slice's tangent generator is admitted against -- identical to
 * `MESHOPTIMIZER_PACKAGE_VERSION` in `meshoptimizer-simplifier.ts`
 * (SAME already-installed package, no version bump for this admission --
 * see `docs/dependency-admission/RSP-6F-D_MIKKTSPACE_ADMISSION_CHECKPOINT.md`).
 * Kept as an independent constant (not re-exported from the simplifier
 * module) so the two capabilities' own implementation-version strings can
 * never accidentally collide or silently share a single point of
 * failure, even though today they happen to name the same upstream
 * version.
 */
export const MESHOPTIMIZER_TANGENTS_PACKAGE_VERSION = "1.2.0" as const;

/** This package's own tangent-adapter implementation version -- bumped whenever `meshoptimizer-tangents.ts`'s own call sequence/flags/validation changes materially, independent of the admitted upstream package version (mirrors `RSP6C_SIMPLIFIER_ADAPTER_VERSION`). */
export const RSP6FD_TANGENTS_ADAPTER_VERSION = "v1" as const;

/**
 * The combined, version-distinguishing implementation string carried on
 * every generated tangent candidate's own evidence field -- never a bare,
 * unversioned `"meshoptimizer"` string (mirrors
 * `STATIC_GEOMETRY_CANDIDATE_SIMPLIFIER_IMPLEMENTATION_VERSION`'s own
 * discipline exactly). Changes whenever EITHER the admitted upstream
 * version OR this adapter's own version changes, so `ToolchainIdentity`
 * (and therefore `LogicalOutputIdentity`) can never silently collide
 * across either kind of upgrade (RSP-6F-D required identity regression
 * ID5).
 */
export const TANGENT_REGENERATION_IMPLEMENTATION_VERSION =
  `meshoptimizer@${MESHOPTIMIZER_TANGENTS_PACKAGE_VERSION}+rsp6fd-tangents-adapter-${RSP6FD_TANGENTS_ADAPTER_VERSION}` as const;

/**
 * The real, format-neutral capability name this slice registers into
 * `ToolchainManifest.capabilities` (`@retrostage-prep/processing-ir`) --
 * the SAME string `packages/processing-ir/src/capability.ts`'s own doc
 * comment already uses as its canonical worked example, chosen there
 * before this slice existed. Never invented independently by this
 * package -- this constant is the single source of truth every caller
 * (this package's own necessity/regeneration modules, and the
 * intake-layer operation definition / ladder-recipe wiring) imports
 * instead of repeating the literal string.
 */
export const TANGENT_REGENERATION_CAPABILITY = "TANGENT_REGENERATION" as const;
export type TangentRegenerationCapability = typeof TANGENT_REGENERATION_CAPABILITY;
