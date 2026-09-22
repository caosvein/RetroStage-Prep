/**
 * RSP-5 correction §2/§4 (2026-09-20): pure, renderer-side translation
 * from a `PreviewLoadResult` (packages/preview-babylon/src/preview-
 * admission.ts) refusal into a human-readable reason -- separated from
 * `App.tsx` the same way `../main/preview-outcome.ts`'s own top doc
 * comment separates `describeBlockedOutcome` from Electron glue: this
 * module imports no React/DOM API, so it can be exercised directly under
 * `node --test`, not only by driving the whole rendered UI.
 *
 * Fixes the pre-correction bug in `App.tsx`'s `onOutcome` handler, which
 * used to do `setStatus({ kind: "blocked", reason: loadResult.status })`
 * for every non-`"LOADED"`/non-`"LOAD_FAILED"` status -- displaying the
 * BARE ENUM STRING itself (e.g. literally "REFUSED_UNSAFE_RESOURCE_
 * METADATA") with zero elaboration, exactly matching the owner's reported
 * screen text ("Blocked: REFUSED_UNSAFE_RESOURCE_METADATA" / "Blocked:
 * REFUSED_BLOCKING_EXTENSION"). This module extracts the real evidence
 * `loadSourceForPreview` already computed (`blockingExtensions`,
 * `budgetCheck`'s per-dimension limit/observed or unsafe-dimension names)
 * instead.
 */
import type {
  PreviewBudgetCheckResult,
  PreviewBudgetDimension,
  PreviewLoadResult,
} from "@retrostage-prep/preview-babylon";

const BUDGET_DIMENSION_LABELS: Readonly<Record<PreviewBudgetDimension, string>> = {
  triangleCount: "triangle count",
  vertexCount: "vertex count",
  nodeCount: "node count",
  meshCount: "mesh count",
  materialCount: "material count",
  textureCount: "texture count",
  aggregateTexturePixelCount: "aggregate texture pixel count",
  estimatedPreviewWorkingSetBytes: "estimated preview working-set size (bytes)",
};

/**
 * Describes a `PreviewBudgetCheckResult` with the real dimension name(s)
 * and, for an exceeded numeric dimension, its exact observed value and
 * limit -- never just "budget exceeded" or "metadata unsafe" with no
 * further detail. `"WITHIN_BUDGET"` is unreachable from either of this
 * module's own two `describePreviewLoadRefusal` call sites below
 * (`loadSourceForPreview`/`loadSubsetPreview` only attach a `budgetCheck`
 * to a `REFUSED_*` result when it is NOT within budget), but is handled
 * (as a real, honest "within budget" string) rather than assumed away --
 * `subset-preview-panel.tsx`'s own live ELIGIBLE verdict display, the
 * third call site, reaches exactly this branch on every eligible
 * selection.
 */
export function describePreviewBudgetCheck(budgetCheck: PreviewBudgetCheckResult): string {
  if (budgetCheck.outcome === "UNSAFE_METADATA") {
    const names = budgetCheck.unsafeDimensions.map((d) => BUDGET_DIMENSION_LABELS[d.dimension]).join(", ");
    return `metadata needed to safely estimate preview cost is unknown for: ${names}`;
  }
  if (budgetCheck.outcome === "BUDGET_EXCEEDED") {
    const parts = budgetCheck.exceededDimensions.map(
      (d) => `${BUDGET_DIMENSION_LABELS[d.dimension]} is ${String(d.observed)}, exceeding the ${String(d.limit)} preview limit`,
    );
    return parts.join("; ");
  }
  return "within budget";
}

/**
 * Describes every non-`"LOADED"` {@link PreviewLoadResult} for display.
 * `"LOAD_FAILED"` is deliberately excluded -- it already carries a plain
 * `message` string the caller (`App.tsx`) reads directly, with nothing
 * this module could usefully add. Exhaustive over the remaining four
 * refusal variants (a `never` check below fails the typecheck, not
 * silently at runtime, if a sixth `PreviewLoadResult` variant is ever
 * added without updating this function).
 */
export function describePreviewLoadRefusal(
  loadResult: Exclude<PreviewLoadResult, { readonly status: "LOADED" } | { readonly status: "LOAD_FAILED" }>,
): string {
  switch (loadResult.status) {
    case "REFUSED_BLOCKING_EXTENSION": {
      const names = loadResult.blockingExtensions.map((entry) => entry.extensionName);
      return names.length > 0
        ? `uses an extension this preview cannot render: ${names.join(", ")}`
        : "uses an extension this preview cannot render";
    }
    case "REFUSED_BUDGET_EXCEEDED":
      return `exceeds the preview resource budget (${describePreviewBudgetCheck(loadResult.budgetCheck)})`;
    case "REFUSED_UNSAFE_RESOURCE_METADATA":
      return `cannot be safely previewed (${describePreviewBudgetCheck(loadResult.budgetCheck)})`;
    case "REFUSED_MALFORMED_SNAPSHOT":
      return "the staged preview data was malformed";
    default: {
      const exhaustive: never = loadResult;
      return `unrecognized preview refusal: ${JSON.stringify(exhaustive)}`;
    }
  }
}
