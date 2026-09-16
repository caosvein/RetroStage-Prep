/**
 * RSP-4: shared deterministic, versioned identity-hashing foundation.
 *
 * One function (`computeIdentityHash`) underlies every derived identity
 * this package and `packages/processing-ir` compute (`SourceGraphHash`,
 * `ContentSelectionIdentity`, `RecipeHash`, `ToolchainIdentity`,
 * `LogicalOutputIdentity`) -- see the RSP-4 task S6/S32 requirement for
 * "one deterministic, versioned hashing foundation" and "no duplicate
 * source of identity truth". `processing-ir` depends on this package (to
 * consume `ResolvedRecipe`) and reuses this same function for its own
 * derived identities rather than re-implementing hashing.
 *
 * Uses only `node:crypto` (SHA-256) -- no new third-party dependency
 * (RSP-4 S28). Canonical material serialization reuses
 * `@retrostage-prep/project-domain`'s already-public, already-tested
 * `canonicalStringify` (deterministic key sorting, strict rejection of
 * `undefined`/non-finite numbers/non-plain objects) rather than
 * duplicating a second canonical JSON serializer -- this package already
 * depends on `project-domain` to consume canonical `Recipe`/
 * `SourceResourceGraph` shapes, so reusing its serialization primitive
 * introduces no new dependency and keeps exactly one canonical-JSON
 * implementation in the repository.
 *
 * Every identity hash produced here is a plain string of the form
 * `"<formatTag>:<sha256-hex>"` -- an explicit format/version prefix
 * followed by the digest (RSP-4 S6: "explicit format/version prefix").
 * `formatTag` values are owned by each identity's own module (e.g.
 * `source-graph-identity.ts` defines `"rsp4.sourceGraphHash.v1"`) so a
 * future material/algorithm change for one identity kind bumps only that
 * identity's own tag, never this shared function's contract.
 *
 * `material` must already be exactly and only the identity-affecting
 * evidence for the identity being computed -- this function does not
 * decide what belongs in the material (that is each identity module's
 * job); it only serializes+hashes whatever `JsonValue` it is given,
 * deterministically. No hidden runtime/environment values, wall-clock
 * time, random UUIDs, or process-specific information may ever be placed
 * in `material` by a caller (RSP-4 S6).
 */

import { createHash } from "node:crypto";

import { canonicalStringify, type JsonValue } from "@retrostage-prep/project-domain";

/**
 * Computes a deterministic `"<formatTag>:<sha256-hex>"` identity hash over
 * `material`. Equal `formatTag` + equal canonical `material` always
 * produces an identical result; any identity-affecting change to either
 * produces a different result. Throws `TypeError` (via `canonicalStringify`)
 * if `material` is not a valid `JsonValue`.
 */
export function computeIdentityHash(formatTag: string, material: JsonValue): string {
  if (typeof formatTag !== "string" || formatTag.trim().length === 0) {
    throw new TypeError("computeIdentityHash: formatTag must be a non-empty string.");
  }
  const canonicalMaterial = canonicalStringify(material);
  const digest = createHash("sha256").update(canonicalMaterial, "utf8").digest("hex");
  return `${formatTag}:${digest}`;
}

/**
 * Extracts the `formatTag` prefix from a hash string produced by
 * {@link computeIdentityHash}. Returns `undefined` if `value` does not
 * match the `"<formatTag>:<hex>"` shape -- callers use this only for
 * diagnostics/evidence, never to re-derive identity.
 */
export function extractIdentityHashFormatTag(value: string): string | undefined {
  const separatorIndex = value.indexOf(":");
  if (separatorIndex <= 0) {
    return undefined;
  }
  return value.slice(0, separatorIndex);
}
