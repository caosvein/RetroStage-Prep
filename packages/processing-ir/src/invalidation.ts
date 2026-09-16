/**
 * RSP-4: operation invalidation tokens (canonical Source 18 S9; RSP-4
 * task S21).
 *
 * An invalidation tag is a plain, opaque, non-empty string -- deliberately
 * the exact same shape `packages/workspace-storage/src/cache-invalidation.ts`'s
 * `evaluateDeclaredInvalidation` already consumes as
 * `operationInvalidatesTags: readonly string[]`, matched there by EXACT
 * set membership only ("no substring matching, no filename heuristics" --
 * see that module's doc comment). This module does not duplicate that
 * matching engine (RSP-4 task S21/S25: "Do not duplicate workspace-storage's
 * stale-cache engine" / "no cache-key duplication") -- it only validates
 * and canonically orders the tag SET an operation declares; Source-17
 * storage logic (`evaluateDeclaredInvalidation`) is what actually consumes
 * these tags for cache-staleness decisions.
 *
 * The tag vocabulary itself is deliberately open (like
 * `RecipeOperation.operationType`), not a closed enum -- new operation
 * kinds in later milestones will need new tags this module cannot
 * anticipate. RSP-4's own operation-definition fixtures use representative
 * examples straight from Source 18 S9 (e.g. `"tangents"`,
 * `"topologyMetrics"`, `"paletteResult"`).
 */

function isNonEmptyTrimmedString(value: unknown): value is string {
  return typeof value === "string" && value.length > 0 && value === value.trim();
}

/**
 * Validates and canonically orders an operation's declared invalidation
 * tag set (an unordered set, like every other unordered-set field in this
 * codebase -- sorted here for deterministic downstream comparison/
 * serialization). Throws `TypeError` on any empty/untrimmed tag or on a
 * duplicate.
 */
export function createInvalidationTags(tags: readonly string[]): readonly string[] {
  for (const tag of tags) {
    if (!isNonEmptyTrimmedString(tag)) {
      throw new TypeError("Invalidation tag must be a non-empty string.");
    }
  }
  const sorted = [...tags].sort();
  if (new Set(sorted).size !== sorted.length) {
    throw new TypeError("Invalidation tag set must not contain duplicates.");
  }
  return Object.freeze(sorted);
}
