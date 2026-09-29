/**
 * RSP-6F-A Section 8/9/39: the explicit implementation-format/version markers
 * for RSP-6F-A's own Geometry Precision contract -- mirrors
 * `static-candidate-version.ts`/`candidate-ladder-version.ts`/
 * `geometry-preservation-version.ts`'s own precedent exactly (a plain,
 * versioned string constant, never a timestamp; a real capability-name
 * string distinct from its own version, mirroring
 * `SIMPLIFY_MESH_CAPABILITY`/`GEOMETRY_PRESERVATION_EVALUATION_CAPABILITY`
 * precedent).
 *
 * RSP-6F-A Section 39/40: no `GeometryPrecisionHash`/`QuantizationHash`/
 * `PositionHash` -- or any other parallel identity concept -- is
 * introduced anywhere in this module or by anything it exports. These
 * version constants exist so a future RSP-6F-B/RSP-9/RSP-10
 * orchestration-layer caller can admit `GEOMETRY_POSITION_QUANTIZATION`
 * into a real `CapabilityManifest` (feeding the EXISTING
 * `ToolchainIdentity` -> `LogicalOutputIdentity` composition,
 * `@retrostage-prep/processing-ir`), and so `ResolvedGeometryPrecisionParameters`
 * (which carries `parametersVersion` directly) can flow into `RecipeHash`
 * the same way `CandidateLadderTierIntent`'s own simplification request
 * already does -- never a redesign of that existing identity system.
 */

/** RSP-6F-A Section 39: the explicit implementation-format/version marker for a `ResolvedGeometryPrecisionParameters` value. Must change in a future migration if the meaning/shape of this contract changes materially. */
export const GEOMETRY_PRECISION_PARAMETERS_VERSION = "rsp6f.geometryPrecisionParameters.v1" as const;
export type GeometryPrecisionParametersVersion = typeof GEOMETRY_PRECISION_PARAMETERS_VERSION;

/** RSP-6F-A Section 15/39: the explicit implementation-format/version marker for a `PositionQuantizationResult` value. */
export const GEOMETRY_QUANTIZATION_VERSION = "rsp6f.positionQuantization.v1" as const;
export type GeometryQuantizationVersion = typeof GEOMETRY_QUANTIZATION_VERSION;

/**
 * RSP-6F-A Section 11/39: this package's own pure position-quantizer
 * implementation version -- no upstream third-party dependency
 * participates (RSP-6F-A adds none; Section 11 forbids it), so this is a
 * plain, unversioned-upstream RSP-owned string, unlike
 * `StaticGeometryCandidateSimplifierEvidence.implementationVersion`
 * (which encodes an admitted `meshoptimizer` package version alongside
 * this repository's own adapter version because that slice DOES wrap a
 * third-party dependency).
 */
export const RSP6F_POSITION_QUANTIZATION_IMPLEMENTATION_VERSION = "rsp6f-a-position-quantizer-v1" as const;

/**
 * RSP-6F-A Section 39: the real semantic capability NAME for RSP-6F-A's pure
 * position quantizer -- mirrors `GEOMETRY_PRESERVATION_EVALUATION_CAPABILITY`/
 * `SIMPLIFY_MESH_CAPABILITY` precedent exactly: a plain, versionless
 * capability KEY (the identity-sensitive VERSION is
 * `RSP6F_POSITION_QUANTIZATION_IMPLEMENTATION_VERSION` above, carried
 * alongside it, never folded into the key itself). `packages/geometry`
 * never imports `@retrostage-prep/processing-ir`'s `CapabilityManifest`/
 * `computeToolchainIdentity` machinery directly -- an orchestration-layer
 * caller (RSP-6F-B or later) admits this capability using this exact
 * string.
 */
export const GEOMETRY_POSITION_QUANTIZATION_CAPABILITY = "GEOMETRY_POSITION_QUANTIZATION" as const;
