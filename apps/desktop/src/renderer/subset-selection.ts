/**
 * RSP-5 FINAL CORRECTION §4/§7/§9/§10 ("Tier 2" wiring): the one place
 * `App.tsx` converts a creator's `SubsetPreviewPanel` selection (node
 * `InspectionStructuralLocator.value` strings -- see that panel's own
 * top doc comment for why NODE locator, never name/mesh asset) into the
 * plain, ordered `selectedNodeIndices: readonly number[]` Tier 2's own
 * `window.retrostagePrep.requestSubsetPrune` IPC call expects
 * (`SubsetInventoryNodeEntry.nodeIndex` -- see that field's own doc
 * comment in `@retrostage-prep/preview-babylon` for why it, not this
 * row's own array position, is the authoritative bridge). Pure and
 * React-free so it can be exercised directly under `node --test`,
 * matching this renderer's own established
 * `stale-result-guard.ts`/`preview-load-result-description.ts`
 * "pure logic separated from React" split.
 */
import type { SubsetInventoryNodeEntry } from "@retrostage-prep/preview-babylon";

/**
 * Every `rows` entry whose `nodeLocatorValue` is in `selectedNodeLocatorValues`,
 * reduced to its own `nodeIndex` and sorted ascending -- a deterministic,
 * human-debuggable request payload order, never the creator's own
 * click/toggle order (a `Set`'s own iteration order, while stable within
 * one session, is otherwise an implementation detail this module does
 * not rely on).
 */
export function nodeIndicesForSelection(
  rows: readonly SubsetInventoryNodeEntry[],
  selectedNodeLocatorValues: ReadonlySet<string>,
): readonly number[] {
  return rows
    .filter((row) => selectedNodeLocatorValues.has(row.nodeLocatorValue))
    .map((row) => row.nodeIndex)
    .sort((a, b) => a - b);
}
