// RSP-5 FINAL CORRECTION §4/§7/§8/§10 ("Tier 2" wiring): the creator-
// facing panel for a source whose WHOLE aggregate preview budget was
// refused (`BlockedCategory === "PREVIEW_BUDGET"`) -- lets the creator
// pick a bounded SUBSET of the source's own mesh-bearing nodes (Tier 1's
// `buildSubsetInventory`, `@retrostage-prep/preview-babylon`, entirely
// Babylon-free) and request a real, bytes-reduced Tier 2 preview of
// exactly that subset once its own estimated cost fits
// (`checkSubsetPreviewResourceBudget`) -- never a hidden simplification/
// decimation of the whole source (RSP-5 FINAL CORRECTION §5.2), and never
// a claim that the resulting bounded render IS the complete source
// (§5.3 -- see `App.tsx`'s own always-visible "bounded preview" banner,
// driven by the outcome of `onPreviewSelection`, not by this component
// itself, which only ever requests one).
//
// Selection is keyed by node `InspectionStructuralLocator.value`
// (`SubsetInventoryNodeEntry.nodeLocatorValue`), never node `name` or
// mesh asset -- see `preview-subset-selection.ts`'s own top doc comment
// for the real, confirmed exporter quirk (six distinct nodes sharing one
// literal name across the owner's own acceptance-target source) this
// guards against. `App.tsx` owns the actual `Set<string>` selection
// state (and its own `nodeIndicesForSelection` translation to Tier 2's
// `selectedNodeIndices`, see `./subset-selection.ts`) -- this component
// is deliberately a plain controlled view over it, no local selection
// state of its own.
import { useMemo } from "react";
import {
  buildSubsetInventory,
  checkSubsetPreviewResourceBudget,
  type SubsetInventoryNodeEntry,
} from "@retrostage-prep/preview-babylon";
import type { InspectionResult } from "@retrostage-prep/inspection";
import { describePreviewBudgetCheck } from "./preview-load-result-description.ts";

export interface SubsetPreviewPanelProps {
  readonly result: InspectionResult;
  readonly selectedNodeLocatorValues: ReadonlySet<string>;
  readonly onToggleNode: (nodeLocatorValue: string) => void;
  readonly onClearSelection: () => void;
  readonly onPreviewSelection: () => void;
  readonly busy: boolean;
  readonly errorMessage: string | undefined;
}

export function SubsetPreviewPanel({
  result,
  selectedNodeLocatorValues,
  onToggleNode,
  onClearSelection,
  onPreviewSelection,
  busy,
  errorMessage,
}: SubsetPreviewPanelProps) {
  const rows = useMemo(() => buildSubsetInventory(result), [result]);
  const budgetCheck = useMemo(
    () => checkSubsetPreviewResourceBudget(result, selectedNodeLocatorValues),
    [result, selectedNodeLocatorValues],
  );
  const hasSelection = selectedNodeLocatorValues.size > 0;
  // `WITHIN_BUDGET` is the only eligible verdict -- see
  // `checkSubsetPreviewResourceBudget`'s own fail-closed doctrine
  // (`UNSAFE_METADATA` takes precedence over `BUDGET_EXCEEDED`, and
  // neither is ever silently treated as "probably fine").
  const eligible = hasSelection && budgetCheck.outcome === "WITHIN_BUDGET";

  return (
    <div className="subset-preview">
      <p className="subset-preview__intro">
        This source&apos;s full content exceeds this preview&apos;s resource budget. Select a subset of its objects
        below to preview a bounded, real (never simplified or decimated) render of just that selection.
      </p>
      {rows.length === 0 ? (
        <p className="subset-preview__empty">This source has no selectable mesh-bearing objects.</p>
      ) : (
        <ul className="subset-preview__list" role="list" aria-label="Selectable source objects">
          {rows.map((row, index) => (
            <SubsetPreviewRow
              key={row.nodeLocatorValue}
              row={row}
              index={index}
              selected={selectedNodeLocatorValues.has(row.nodeLocatorValue)}
              onToggle={onToggleNode}
            />
          ))}
        </ul>
      )}
      <p className="subset-preview__verdict" aria-live="polite">
        {hasSelection
          ? `Selected ${String(selectedNodeLocatorValues.size)} object${selectedNodeLocatorValues.size === 1 ? "" : "s"} — ${describePreviewBudgetCheck(budgetCheck)}.`
          : "Select at least one object above."}
      </p>
      {errorMessage !== undefined && <p className="subset-preview__error">{errorMessage}</p>}
      <div className="subset-preview__actions">
        <button type="button" onClick={onClearSelection} disabled={!hasSelection || busy}>
          Clear selection
        </button>
        <button type="button" onClick={onPreviewSelection} disabled={!eligible || busy}>
          {busy ? "Previewing…" : "Preview selection"}
        </button>
      </div>
    </div>
  );
}

function SubsetPreviewRow({
  row,
  index,
  selected,
  onToggle,
}: {
  readonly row: SubsetInventoryNodeEntry;
  readonly index: number;
  readonly selected: boolean;
  readonly onToggle: (nodeLocatorValue: string) => void;
}) {
  const label = row.name ?? `Object ${String(index)}`;
  return (
    <li className="subset-preview__row">
      <label>
        <input type="checkbox" checked={selected} onChange={() => onToggle(row.nodeLocatorValue)} />
        {/* RSP-5 FINAL CORRECTION §13 ("truncate/tooltip long names"): the
            real ~87 MB acceptance-target source has several distinct
            nodes sharing one long, truncated declared name -- a hover
            tooltip is what lets a creator actually read the full name to
            tell them apart, never relied on for identity itself (that
            stays `row.nodeLocatorValue`, never this label). */}
        <span className="subset-preview__row-label" title={label}>
          {label}
        </span>
        <span className="subset-preview__row-detail">
          {row.triangleCount.toLocaleString("en-US")} triangle{row.triangleCount === 1 ? "" : "s"}
          {row.triangleCountConfidence === "UNKNOWN_OR_UNSAFE" ? " (unknown)" : ""}
        </span>
      </label>
    </li>
  );
}
