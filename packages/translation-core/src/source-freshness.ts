/**
 * RSP-4: immutable source / non-destructive reference policy (canonical
 * Source 10 S17; RSP-4 task S9).
 *
 * Pure, headless comparison of a previously recorded `SourceGraphHash`
 * snapshot against a freshly resolved `SourceResourceGraph` -- mirrors
 * the already-established `evaluateCacheFreshness` pattern in
 * `packages/workspace-storage/src/cache-invalidation.ts`
 * (`{status:"CURRENT"} | {status:"STALE", reasons}`) rather than
 * inventing a new shape for the same kind of result. Never touches the
 * filesystem; never mutates source bytes; never auto-adopts anything --
 * see {@link adviseSourceReconciliation}'s doc comment for the explicit
 * "never relink/adopt automatically" boundary (RSP-4 task S9/S36).
 */

import type { SourceGraphHash } from "@retrostage-prep/contracts";
import type { SourceResourceGraph } from "@retrostage-prep/project-domain";

// ---------------------------------------------------------------------------
// Freshness evaluation
// ---------------------------------------------------------------------------

const SOURCE_FRESHNESS_REASON_VALUES = [
  "CONTENT_CHANGED",
  "RESOURCE_GRAPH_CHANGED",
  "SELECTION_STALE",
  "RESOURCE_MISSING",
  "RESOURCE_BLOCKED",
] as const;

/**
 * - `CONTENT_CHANGED`: the tracked graph's OWN root resource content hash
 *   changed (the file everyone points at changed bytes at the same
 *   nominal slot).
 * - `RESOURCE_GRAPH_CHANGED`: a non-root dependency's content/state
 *   changed (RSP-4 task S7's `albedo.png` example) or the resolved
 *   resource SET itself changed (a dependency was added/removed), while
 *   the root resource's own content did not necessarily change.
 * - `SELECTION_STALE`: a `ContentSelectionIdentity` was supplied and no
 *   longer matches (any `SourceGraphHash` change invalidates every
 *   selection bound to it, by construction -- see content-selection.ts).
 * - `RESOURCE_MISSING` / `RESOURCE_BLOCKED`: the tracked resource now
 *   resolves to `MISSING`/`BLOCKED` state.
 */
export type SourceFreshnessReason = (typeof SOURCE_FRESHNESS_REASON_VALUES)[number];

export const SOURCE_FRESHNESS_REASONS: readonly SourceFreshnessReason[] =
  SOURCE_FRESHNESS_REASON_VALUES;

export type SourceFreshnessResult =
  | { readonly status: "CURRENT" }
  | { readonly status: "STALE"; readonly reasons: readonly SourceFreshnessReason[] };

/** What was previously recorded about a tracked source graph (and, optionally, a selection within it). */
export interface SourceFreshnessSnapshot {
  readonly sourceGraphHash: SourceGraphHash;
  /** If a specific content selection was bound to this snapshot, its identity, so a graph-hash change can be reported as SELECTION_STALE too. */
  readonly hadContentSelection?: boolean;
}

/**
 * Compares `previous` (a recorded snapshot) against `currentGraph` (a
 * freshly resolved graph for what the caller has already determined is
 * "the same nominal source slot" -- this function does not decide graph
 * identity, only content freshness) plus its freshly computed
 * `currentGraphHash`. Path changes are never part of this comparison
 * (RSP-4 task S9: "path change alone must not silently declare a new
 * source") -- only resolved content/state.
 */
export function evaluateSourceFreshness(
  previous: SourceFreshnessSnapshot,
  currentGraph: SourceResourceGraph,
  currentGraphHash: SourceGraphHash,
): SourceFreshnessResult {
  const reasons: SourceFreshnessReason[] = [];

  if (previous.sourceGraphHash !== currentGraphHash) {
    const rootEntry = currentGraph.resources.find(
      (resource) => resource.sourceResourceId === currentGraph.rootResourceId,
    );
    if (rootEntry === undefined) {
      // createSourceResourceGraph guarantees the root entry exists; this
      // branch exists only as an explicit fail-closed guard should that
      // invariant ever be violated by a future change.
      reasons.push("RESOURCE_GRAPH_CHANGED");
    } else if (rootEntry.state === "MISSING") {
      reasons.push("RESOURCE_MISSING");
    } else if (rootEntry.state === "BLOCKED") {
      reasons.push("RESOURCE_BLOCKED");
    } else {
      reasons.push("CONTENT_CHANGED");
    }
    // Whether the change was in the root or a dependency, the overall
    // graph hash changed -- report RESOURCE_GRAPH_CHANGED too whenever
    // more than the root alone could plausibly explain it (i.e. always,
    // since SourceGraphHash aggregates every resource -- see
    // source-graph-identity.ts). This keeps "an external dependency such
    // as a texture changed" (RSP-4 task S7) reported accurately even when
    // the root resource's own state/content did not change.
    if (!reasons.includes("RESOURCE_GRAPH_CHANGED")) {
      reasons.push("RESOURCE_GRAPH_CHANGED");
    }
    if (previous.hadContentSelection === true) {
      reasons.push("SELECTION_STALE");
    }
  }

  if (reasons.length === 0) {
    return { status: "CURRENT" };
  }
  return { status: "STALE", reasons };
}

// ---------------------------------------------------------------------------
// Reference relocation (relink) candidate discovery -- never auto-applied
// ---------------------------------------------------------------------------

/** One candidate location whose CURRENT resolved graph hash equals a previously known one. */
export interface ReferenceRelocationCandidate {
  readonly referencePath: string;
  readonly sourceGraphHash: SourceGraphHash;
}

/**
 * Given a previously known `sourceGraphHash` and a list of candidate
 * `(referencePath, graph)` pairs the caller has already resolved (e.g.
 * from re-scanning a directory after a reported RESOURCE_MISSING), returns
 * exactly those candidates whose CURRENTLY resolved graph hash equals
 * `previousGraphHash` -- i.e. "identical content/resource identity at a
 * different path" (RSP-4 task S9). This function never inspects the
 * filesystem itself (the caller supplies already-resolved graphs) and
 * never mutates/relinks anything -- it only reports candidates.
 */
export function findReferenceRelocationCandidates(
  previousGraphHash: SourceGraphHash,
  candidates: readonly { readonly referencePath: string; readonly sourceGraphHash: SourceGraphHash }[],
): readonly ReferenceRelocationCandidate[] {
  return candidates
    .filter((candidate) => candidate.sourceGraphHash === previousGraphHash)
    .map((candidate) => ({
      referencePath: candidate.referencePath,
      sourceGraphHash: candidate.sourceGraphHash,
    }));
}

// ---------------------------------------------------------------------------
// Reconciliation advice -- explicit, never auto-applied
// ---------------------------------------------------------------------------

export type SourceReconciliationAdvice =
  | { readonly kind: "NONE" }
  | {
      readonly kind: "RELOCATION_CANDIDATE_AVAILABLE";
      readonly candidates: readonly ReferenceRelocationCandidate[];
    }
  | { readonly kind: "RELINK_OR_REIMPORT_REQUIRED"; readonly reasons: readonly SourceFreshnessReason[] };

/**
 * Advises what an explicit user/policy decision would need to resolve,
 * given a {@link SourceFreshnessResult} and any relocation candidates
 * already discovered via {@link findReferenceRelocationCandidates}. This
 * function makes NO decision and performs NO filesystem/canonical
 * mutation -- it only classifies which explicit decision is needed (RSP-4
 * task S9: "canonical adoption remains explicit"; S36: "do NOT auto-relink
 * sources", "do NOT auto-adopt outputs"). A caller must never treat
 * `RELOCATION_CANDIDATE_AVAILABLE` as authorization to relink -- it is
 * evidence for a human/policy decision, never a decision itself.
 */
export function adviseSourceReconciliation(
  freshness: SourceFreshnessResult,
  relocationCandidates: readonly ReferenceRelocationCandidate[] = [],
): SourceReconciliationAdvice {
  if (freshness.status === "CURRENT") {
    return { kind: "NONE" };
  }
  if (relocationCandidates.length > 0) {
    return { kind: "RELOCATION_CANDIDATE_AVAILABLE", candidates: relocationCandidates };
  }
  return { kind: "RELINK_OR_REIMPORT_REQUIRED", reasons: freshness.reasons };
}
