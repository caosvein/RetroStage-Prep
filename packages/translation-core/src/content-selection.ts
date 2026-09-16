/**
 * RSP-4: logical content selection -- format-independent identity for
 * "what part of a multi-content source does this recipe/operation
 * target" (canonical Source 10 S4A; RSP-4 task S8).
 *
 * `LogicalContentSelector` deliberately does NOT encode `one file = one
 * mesh` / `one file = one material` / `one file = one animation clip`
 * (RSP-4 task S8 hard rule, mirroring the same rule already enforced in
 * `packages/asset-semantics`'s module doc comment). RSP-5 will later
 * discover REAL logical content (meshes/materials/textures/animation
 * clips) from actual GLB/glTF intake; RSP-4 only establishes the
 * identity CONTRACT that later content discovery must plug into --
 * `contentClass` is an intentionally open, non-empty string (like
 * `SourceAssetRecord.assetClass`/`RecipeOperation.operationType`
 * elsewhere in this repository), not a closed enum naming glTF-specific
 * concepts, and `contentId` is a caller-supplied, format-independent
 * logical identifier -- never a filename or byte offset.
 *
 * A selection is always bound to a `SourceGraphHash`
 * (`ContentSelectionIdentity = hash(SourceGraphHash, selector)`): the
 * RSP-4 task requires "a selection from the previous graph revision must
 * not silently target a different logical item after the source graph
 * changes". Binding the identity to the CURRENT `SourceGraphHash` means
 * a `ContentSelectionIdentity` computed before a source-graph content
 * change is simply never equal to the identity computed after -- there is
 * no code path where a stale selection is silently reinterpreted against
 * new content.
 */

import { createContentSelectionIdentity, type ContentSelectionIdentity, type SourceGraphHash } from "@retrostage-prep/contracts";
import type { JsonValue } from "@retrostage-prep/project-domain";

import { computeIdentityHash } from "./hashing.ts";

/** Format/version tag for {@link computeContentSelectionIdentity}. */
export const CONTENT_SELECTION_IDENTITY_FORMAT_TAG = "rsp4.contentSelectionIdentity.v1" as const;

function isNonEmptyTrimmedString(value: unknown): value is string {
  return typeof value === "string" && value.length > 0 && value === value.trim();
}

/**
 * A caller-supplied, format-independent description of what a recipe or
 * operation targets within a source's logical content graph.
 *  - `WHOLE_SOURCE`: the entire resolved source graph.
 *  - `ITEM`: exactly one logical content item (e.g. one mesh, one
 *    material, one texture, one animation clip -- `contentClass` names
 *    which, `contentId` names which specific item).
 *  - `GROUP`: a governed, explicit set of logical content items (the
 *    RSP-4 task's "a governed group of logical items") -- e.g. "these
 *    three materials". `contentIds` is an unordered set (canonically
 *    sorted, like every other unordered-set field in this codebase), not
 *    a meaningfully ordered sequence.
 */
export type LogicalContentSelector =
  | { readonly kind: "WHOLE_SOURCE" }
  | { readonly kind: "ITEM"; readonly contentClass: string; readonly contentId: string }
  | { readonly kind: "GROUP"; readonly contentClass: string; readonly contentIds: readonly string[] };

export function isLogicalContentSelector(value: unknown): value is LogicalContentSelector {
  if (typeof value !== "object" || value === null) {
    return false;
  }
  const candidate = value as Record<string, unknown>;
  switch (candidate.kind) {
    case "WHOLE_SOURCE":
      return true;
    case "ITEM":
      return (
        isNonEmptyTrimmedString(candidate.contentClass) && isNonEmptyTrimmedString(candidate.contentId)
      );
    case "GROUP":
      return (
        isNonEmptyTrimmedString(candidate.contentClass) &&
        Array.isArray(candidate.contentIds) &&
        candidate.contentIds.length > 0 &&
        candidate.contentIds.every((id) => isNonEmptyTrimmedString(id)) &&
        new Set(candidate.contentIds).size === candidate.contentIds.length
      );
    default:
      return false;
  }
}

/**
 * Validates and normalizes a {@link LogicalContentSelector} (sorts
 * `GROUP.contentIds` -- an unordered set -- for deterministic identity).
 * Throws `TypeError` if `selector` is not a valid selector shape, if a
 * `GROUP` has an empty or duplicate `contentIds`, or if any string field
 * is empty/untrimmed.
 */
export function createLogicalContentSelector(
  selector: LogicalContentSelector,
): LogicalContentSelector {
  if (selector.kind === "WHOLE_SOURCE") {
    return Object.freeze({ kind: "WHOLE_SOURCE" });
  }
  if (selector.kind === "ITEM") {
    if (!isNonEmptyTrimmedString(selector.contentClass)) {
      throw new TypeError("LogicalContentSelector.contentClass must be a non-empty string.");
    }
    if (!isNonEmptyTrimmedString(selector.contentId)) {
      throw new TypeError("LogicalContentSelector.contentId must be a non-empty string.");
    }
    return Object.freeze({
      kind: "ITEM",
      contentClass: selector.contentClass,
      contentId: selector.contentId,
    });
  }
  if (selector.kind === "GROUP") {
    if (!isNonEmptyTrimmedString(selector.contentClass)) {
      throw new TypeError("LogicalContentSelector.contentClass must be a non-empty string.");
    }
    if (selector.contentIds.length === 0) {
      throw new TypeError("LogicalContentSelector.contentIds (GROUP) must not be empty.");
    }
    for (const id of selector.contentIds) {
      if (!isNonEmptyTrimmedString(id)) {
        throw new TypeError("LogicalContentSelector.contentIds (GROUP) must contain only non-empty strings.");
      }
    }
    const sorted = [...selector.contentIds].sort();
    if (new Set(sorted).size !== sorted.length) {
      throw new TypeError("LogicalContentSelector.contentIds (GROUP) must not contain duplicates.");
    }
    return Object.freeze({
      kind: "GROUP",
      contentClass: selector.contentClass,
      contentIds: Object.freeze(sorted),
    });
  }
  throw new TypeError(`LogicalContentSelector: unknown kind ${JSON.stringify((selector as { kind: unknown }).kind)}.`);
}

function selectorMaterial(selector: LogicalContentSelector): JsonValue {
  const normalized = createLogicalContentSelector(selector);
  if (normalized.kind === "WHOLE_SOURCE") {
    return { kind: "WHOLE_SOURCE" };
  }
  if (normalized.kind === "ITEM") {
    return { kind: "ITEM", contentClass: normalized.contentClass, contentId: normalized.contentId };
  }
  return { kind: "GROUP", contentClass: normalized.contentClass, contentIds: normalized.contentIds };
}

/**
 * Computes the deterministic {@link ContentSelectionIdentity} binding
 * `selector` to `sourceGraphHash`. Same selector + same source graph hash
 * always produces the same identity; a different selector, or the same
 * selector against a different `SourceGraphHash`, always produces a
 * different identity.
 */
export function computeContentSelectionIdentity(
  sourceGraphHash: SourceGraphHash,
  selector: LogicalContentSelector,
): ContentSelectionIdentity {
  const material: JsonValue = {
    sourceGraphHash,
    selector: selectorMaterial(selector),
  };
  return createContentSelectionIdentity(
    computeIdentityHash(CONTENT_SELECTION_IDENTITY_FORMAT_TAG, material),
  );
}
