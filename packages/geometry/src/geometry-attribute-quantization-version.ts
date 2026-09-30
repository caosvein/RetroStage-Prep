/**
 * RSP-6G-B2: the explicit implementation-format/version markers for the
 * static ATTRIBUTE quantizer (NORMAL octahedral-grid snap and TEXCOORD_n
 * per-axis grid snap) -- mirrors `geometry-precision-version.ts`'s own
 * precedent exactly (plain versioned string constants, never a
 * timestamp; a versionless capability KEY distinct from its own
 * implementation VERSION, so the identity-sensitive VERSION is carried
 * alongside the key and admitted into a real `CapabilityManifest` by an
 * orchestration-layer caller -- `@retrostage-prep/geometry` never imports
 * `@retrostage-prep/processing-ir`).
 *
 * NO PARALLEL IDENTITY: no `AttributeQuantizationHash`/`NormalHash`/
 * `UvHash` or any other identity concept is introduced by this module.
 * These constants exist so (a) `ResolvedGeometryAttributeParameters`
 * (which carries `parametersVersion` directly) is versioned, and (b) the
 * EXISTING `ToolchainIdentity` -> `LogicalOutputIdentity` composition can
 * change whenever the OUTPUT-AFFECTING algorithm version below changes
 * (the trusted intake-layer recipe parser verifies the admitted
 * capability at exactly this version, so a manifest built for a
 * different quantizer version can never silently pass).
 *
 * STATIC-VALUE QUANTIZATION ONLY: nothing here is a storage encoding.
 * Quantized values stay in the primitive's existing Float32 storage --
 * no `KHR_mesh_quantization`, no meshoptimizer encoder filter, no export
 * encoding (RSP-6G-B2 scope).
 */

/** The explicit format/version marker for a `ResolvedGeometryAttributeParameters` value. Must change in a future migration if the meaning/shape of that contract changes materially. */
export const GEOMETRY_ATTRIBUTE_PARAMETERS_VERSION = "rsp6g.geometryAttributeParameters.v1" as const;
export type GeometryAttributeParametersVersion = typeof GEOMETRY_ATTRIBUTE_PARAMETERS_VERSION;

/** The explicit format/version marker for the pure per-attribute quantization results (`NormalQuantizationResult`/`TexcoordQuantizationResult`). */
export const GEOMETRY_ATTRIBUTE_QUANTIZATION_VERSION = "rsp6g.attributeQuantization.v1" as const;
export type GeometryAttributeQuantizationVersion = typeof GEOMETRY_ATTRIBUTE_QUANTIZATION_VERSION;

/** The explicit format/version marker for the assembled `GeometryAttributeCandidate` wrapper -- deliberately distinct from the inner quantization-result marker above (same "wrapper version is distinct from its own inner evidence version" discipline `GEOMETRY_PRECISION_CANDIDATE_VERSION` already established). */
export const GEOMETRY_ATTRIBUTE_CANDIDATE_VERSION = "rsp6g.geometryAttributeCandidate.v1" as const;
export type GeometryAttributeCandidateVersion = typeof GEOMETRY_ATTRIBUTE_CANDIDATE_VERSION;

/**
 * The OUTPUT-AFFECTING implementation version of this package's own pure
 * attribute quantizer -- no upstream third-party dependency participates
 * (RSP-6G-B adds none), so this is a plain RSP-owned string. It must
 * change whenever ANY emitted value could differ for identical input +
 * identical parameters: the octahedral encode/snap/decode/normalize
 * arithmetic, the tie-break rule, the sign convention, the UV grid
 * origin, or the -0 canonicalization.
 */
export const RSP6GB_ATTRIBUTE_QUANTIZER_IMPLEMENTATION_VERSION = "rsp6g-b2-attribute-quantizer-v1" as const;

/**
 * The real semantic capability NAME for the static attribute quantizer --
 * mirrors `GEOMETRY_POSITION_QUANTIZATION_CAPABILITY`'s own precedent
 * exactly: a plain, versionless capability KEY (the identity-sensitive
 * VERSION is `RSP6GB_ATTRIBUTE_QUANTIZER_IMPLEMENTATION_VERSION`).
 * Deliberately a SEPARATE capability from the position quantizer's --
 * the two implementations version independently.
 */
export const GEOMETRY_ATTRIBUTE_QUANTIZATION_CAPABILITY = "GEOMETRY_ATTRIBUTE_QUANTIZATION" as const;
