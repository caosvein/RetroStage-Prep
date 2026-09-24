/**
 * RSP-6C §10: the explicit implementation-format/version marker for a
 * {@link import("./static-candidate-types.ts").StaticGeometryCandidate}
 * -- mirrors `preparation-version.ts`'s own precedent exactly (a plain,
 * versioned string constant, never a timestamp). Must change in a future
 * migration if the meaning/shape of an RSP-6C candidate changes
 * materially (RSP-6C §10).
 */
export const STATIC_GEOMETRY_CANDIDATE_VERSION = "rsp6c.staticGeometryCandidate.v1" as const;
export type StaticGeometryCandidateVersion = typeof STATIC_GEOMETRY_CANDIDATE_VERSION;
