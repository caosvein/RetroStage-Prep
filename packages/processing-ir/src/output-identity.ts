/**
 * RSP-4: deterministic `LogicalOutputIdentity` computation -- the RSP-4
 * exit equation (canonical roadmap: "same admitted source + same
 * canonical recipe + same admitted deterministic toolchain = reproducible
 * logical output"; RSP-4 task S16).
 *
 * Material:
 *   SourceGraphHash + ContentSelectionIdentity + RecipeHash + ToolchainIdentity
 *   [+ outputFormatEncodingIdentity, when the caller supplies one --
 *    RSP-4 task S16: "If output-format/encoding identity materially
 *    affects the identity in this layer, make its participation explicit
 *    and tested."]
 *
 * Deliberately EXCLUDED: any generation timestamp (RSP-4 task S16: "must
 * not include generation timestamp" -- mirrors `PreparedOutputManifest
 * .generatedAt` being evidence, not identity, in `project-domain`).
 *
 * `OutputId` (RSP-3, `project-domain`) remains the canonical
 * `PreparedOutputManifest` RECORD identity; `LogicalOutputIdentity` is a
 * DERIVED value describing what a given source+selection+recipe+toolchain
 * combination would logically produce -- the two must never be confused
 * (see `@retrostage-prep/contracts`'s `derived-identity.ts`).
 */

import { createLogicalOutputIdentity, type ContentSelectionIdentity, type LogicalOutputIdentity, type RecipeHash, type SourceGraphHash, type ToolchainIdentity } from "@retrostage-prep/contracts";
import { computeIdentityHash } from "@retrostage-prep/translation-core";
import type { JsonValue } from "@retrostage-prep/project-domain";

/** Format/version tag for {@link computeLogicalOutputIdentity}. */
export const LOGICAL_OUTPUT_IDENTITY_FORMAT_TAG = "rsp4.logicalOutputIdentity.v1" as const;

export interface LogicalOutputIdentityInput {
  readonly sourceGraphHash: SourceGraphHash;
  readonly contentSelectionIdentity: ContentSelectionIdentity;
  readonly recipeHash: RecipeHash;
  readonly toolchainIdentity: ToolchainIdentity;
  readonly outputFormatEncodingIdentity?: string;
}

/**
 * Computes the deterministic {@link LogicalOutputIdentity} for the RSP-4
 * exit equation's four (or five, with output-format/encoding identity)
 * inputs. Equal inputs always produce an equal identity; a change to any
 * one input produces a different identity.
 */
export function computeLogicalOutputIdentity(
  input: LogicalOutputIdentityInput,
): LogicalOutputIdentity {
  const material: JsonValue = {
    sourceGraphHash: input.sourceGraphHash,
    contentSelectionIdentity: input.contentSelectionIdentity,
    recipeHash: input.recipeHash,
    toolchainIdentity: input.toolchainIdentity,
    outputFormatEncodingIdentity: input.outputFormatEncodingIdentity ?? null,
  };
  return createLogicalOutputIdentity(
    computeIdentityHash(LOGICAL_OUTPUT_IDENTITY_FORMAT_TAG, material),
  );
}
