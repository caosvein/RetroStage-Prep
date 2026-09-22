// RSP-5 correction §5: the compact, expandable evidence/diagnostics area.
// Starts collapsed (design pack §"bottom evidence panel starts
// collapsed"), structured as WHAT HAPPENED / WHY IT MATTERS / WHAT TO DO
// (design pack §13), with raw enum codes surfaced only inside "Details"
// (never as the primary message -- design pack: "Avoid exposing
// parser/library error strings as the primary message").
import { useState } from "react";
import type { BlockedCategory } from "./blocked-category";
import { blockedCategoryCopy } from "./blocked-category";

export interface DiagnosticsPanelDiagnostic {
  readonly severity: "error" | "warning" | "info";
  readonly code: string;
  readonly message: string;
  readonly source: string;
}

export interface DiagnosticsPanelProps {
  readonly category: BlockedCategory;
  readonly reason: string;
  readonly diagnostics: readonly DiagnosticsPanelDiagnostic[];
}

const SEVERITY_GLYPH: Readonly<Record<DiagnosticsPanelDiagnostic["severity"], string>> = {
  error: "⛔",
  warning: "△",
  info: "ℹ",
};

export function DiagnosticsPanel({ category, reason, diagnostics }: DiagnosticsPanelProps) {
  const [expanded, setExpanded] = useState(false);
  const copy = blockedCategoryCopy(category);

  return (
    <section className="diagnostics-panel" aria-label="Import diagnostics">
      <button
        type="button"
        className="diagnostics-panel__toggle"
        onClick={() => setExpanded((prev) => !prev)}
        aria-expanded={expanded}
      >
        <span aria-hidden="true">⛔</span> Blocked
        <span className="diagnostics-panel__toggle-caret">{expanded ? "▴" : "▾"}</span>
      </button>
      {expanded && (
        <div className="diagnostics-panel__body">
          <dl className="diagnostics-panel__structure">
            <dt>What happened</dt>
            <dd>{reason}</dd>
            <dt>Why it matters</dt>
            <dd>{copy.whyItMatters}</dd>
            <dt>What to do</dt>
            <dd>{copy.whatToDo}</dd>
          </dl>
          {diagnostics.length > 0 && <DiagnosticsDetails diagnostics={diagnostics} />}
        </div>
      )}
    </section>
  );
}

function DiagnosticsDetails({ diagnostics }: { readonly diagnostics: readonly DiagnosticsPanelDiagnostic[] }) {
  const [detailsExpanded, setDetailsExpanded] = useState(false);
  return (
    <div className="diagnostics-panel__details">
      <button
        type="button"
        className="diagnostics-panel__details-toggle"
        onClick={() => setDetailsExpanded((prev) => !prev)}
        aria-expanded={detailsExpanded}
      >
        Details {detailsExpanded ? "▴" : "▾"}
      </button>
      {detailsExpanded && (
        <ul className="diagnostics-panel__details-list">
          {diagnostics.map((diagnostic, index) => (
            <li key={`${diagnostic.code}-${String(index)}`} className="diagnostics-panel__details-item">
              <span aria-hidden="true">{SEVERITY_GLYPH[diagnostic.severity]}</span>{" "}
              <code>{diagnostic.code}</code> <span className="diagnostics-panel__details-source">({diagnostic.source})</span>
              <div className="diagnostics-panel__details-message">{diagnostic.message}</div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
