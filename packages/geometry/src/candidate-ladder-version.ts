/**
 * RSP-6D: the closed, named candidate-ladder tier vocabulary and the
 * implementation-format/version marker for a
 * {@link import("./candidate-ladder-types.ts").CandidateLadderAssembly}.
 * Mirrors `static-candidate-version.ts`'s own precedent exactly (a plain,
 * versioned string constant, never a timestamp) -- see this package's own
 * `index.ts` module doc comment for the full RSP-6A/6B/6C/6D lineage.
 *
 * TIER VOCABULARY (RSP-6D §5/§6, Source 05 PD-051, Source 11 §30): exactly
 * three tier meanings, closed and ordered -- `Conservative`, `Balanced`,
 * `Aggressive`, in that canonical order. This is a NAME vocabulary only:
 * no numeric preset (triangle ratio, target-triangle formula, targetError
 * value) is frozen anywhere in this module or by anything it exports (OD-040
 * remains open pending RSP-6G golden-corpus calibration) -- see
 * `candidate-ladder-types.ts`'s own doc comment for where the EXPLICIT,
 * caller-supplied numeric parameters actually live.
 */

/** RSP-6D: the closed, canonically-ordered tier vocabulary. Array order IS canonical order (see `assembleCandidateLadder` in `candidate-ladder.ts`). */
export const CANDIDATE_LADDER_TIERS = ["Conservative", "Balanced", "Aggressive"] as const;

export type CandidateLadderTier = (typeof CANDIDATE_LADDER_TIERS)[number];

/** Fail-closed membership check -- never a loose string comparison or a fourth, silently-accepted tier name. */
export function isCandidateLadderTier(value: unknown): value is CandidateLadderTier {
  return typeof value === "string" && (CANDIDATE_LADDER_TIERS as readonly string[]).includes(value);
}

/** RSP-6D §10: the explicit implementation-format/version marker for a `CandidateLadderAssembly`. Must change in a future migration if the meaning/shape of an RSP-6D ladder changes materially. */
export const CANDIDATE_LADDER_VERSION = "rsp6d.candidateLadder.v1" as const;
export type CandidateLadderVersion = typeof CANDIDATE_LADDER_VERSION;
