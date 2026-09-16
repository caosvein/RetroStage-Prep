/**
 * RSP-4: operation semantic classification (canonical Source 10 S6,
 * Source 03 "translation-core" ownership).
 *
 * Every resolved recipe operation belongs to exactly one of three
 * execution domains. This is a genuinely cross-package, stable
 * vocabulary -- `translation-core` classifies authoring operations into
 * these three classes when resolving a `ResolvedRecipe`, and
 * `processing-ir` filters strictly on this classification when building
 * an `AssetTranslationPlan` (only `BAKED_ASSET_OPERATION` may enter it) --
 * so it lives in `contracts` rather than being owned/redefined by either
 * package.
 */

const OPERATION_SEMANTIC_CLASS_VALUES = [
  "BAKED_ASSET_OPERATION",
  "PREVIEW_ONLY",
  "DOWNSTREAM_SUGGESTION",
] as const;

/**
 * - `BAKED_ASSET_OPERATION`: materially changes the prepared asset. The
 *   only class that may enter an `AssetTranslationPlan`.
 * - `PREVIEW_ONLY`: affects preview/inspection projection only; never
 *   baked into the prepared output.
 * - `DOWNSTREAM_SUGGESTION`: non-authoritative guidance carried for a
 *   later consumer (e.g. RetroStage Maker); never executed by Prep
 *   itself.
 */
export type OperationSemanticClass = (typeof OPERATION_SEMANTIC_CLASS_VALUES)[number];

export const OPERATION_SEMANTIC_CLASSES: readonly OperationSemanticClass[] =
  OPERATION_SEMANTIC_CLASS_VALUES;

export function isOperationSemanticClass(value: unknown): value is OperationSemanticClass {
  return (
    typeof value === "string" &&
    (OPERATION_SEMANTIC_CLASS_VALUES as readonly string[]).includes(value)
  );
}
