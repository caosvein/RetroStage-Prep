/**
 * RSP-6F-B: the explicit implementation-format/version marker for a
 * {@link import("./geometry-precision-candidate-types.ts").GeometryPrecisionCandidate}
 * -- mirrors `static-candidate-version.ts`/`candidate-ladder-version.ts`'s
 * own precedent exactly (a plain, versioned string constant, never a
 * timestamp). Must change in a future migration if the meaning/shape of
 * a Stage-40 candidate changes materially.
 *
 * Deliberately DISTINCT from `GEOMETRY_QUANTIZATION_VERSION`
 * (`geometry-precision-version.ts`, RSP-6F-A): that marker versions the
 * pure `PositionQuantizationResult` the quantizer itself returns; this
 * marker versions the ASSEMBLED Stage-40 candidate wrapper this module
 * produces around it (identity, topology-basis-kind, resolved
 * parameters, basis evidence, and the quantization result together) -- a
 * materially different, higher-level contract that can change on its own
 * schedule (e.g. a new candidate field) without the pure quantizer's own
 * result shape changing at all, and vice versa. Mirrors the same
 * "candidate wrapper version is distinct from its own inner
 * evidence/version fields" discipline `StaticGeometryCandidateVersion`
 * already established relative to `StaticGeometryCandidateSimplifierEvidence
 * .implementationVersion`.
 */
export const GEOMETRY_PRECISION_CANDIDATE_VERSION = "rsp6f.geometryPrecisionCandidate.v1" as const;
export type GeometryPrecisionCandidateVersion = typeof GEOMETRY_PRECISION_CANDIDATE_VERSION;
