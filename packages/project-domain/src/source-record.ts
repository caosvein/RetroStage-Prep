/**
 * RSP-3: canonical source-asset and source-resource-graph records.
 *
 * Ownership boundary (see docs/architecture/RSP-3_PREP_CANONICAL_DATA_FOUNDATION.md
 * and governance/frozen/rsp-1-v9-freeze1/ Sources 01/03/10): this module
 * stores source identity/resolution data, it does not compute it.
 * `SourceGraphId` and any `contentHash` values are opaque, externally
 * assigned identifiers/evidence as far as this package is concerned —
 * the algorithms that compute a resource graph's identity hash or a
 * file's content hash belong to RSP-4 (`processing-ir`) and later
 * milestones. `assetClass` is intentionally a free-form non-empty
 * string, not a closed enum: the set of asset classes this repository
 * ultimately supports is expected to grow, and `project-domain` must not
 * hard-code that taxonomy. `relativePath` / `referencePath` are evidence
 * fields (useful for diagnostics, authoring UX, and re-discovery), never
 * identity: path alone is never sufficient to establish that two source
 * assets are "the same" asset.
 *
 * Three distinct identities are kept separate here (RSP-3-CORR1 finding
 * A): source CONTAINER identity (`SourceAssetId` — a source asset
 * record), resource GRAPH identity (`SourceGraphId` — the resolved graph
 * as a whole), and individual RESOURCE identity within a graph
 * (`SourceResourceId` — one `ResolvedResourceEntry`). A
 * `SourceResourceGraph`'s root is a `rootResourceId: SourceResourceId`,
 * not a raw `SourceAssetId`: the root must correspond to an actual
 * `ResolvedResourceEntry` governed by that graph (enforced by
 * `createSourceResourceGraph` below), and that entry's own
 * `sourceAssetId` (once resolved) is what identifies which concrete
 * source asset the root currently resolves to. Collapsing the root
 * straight to a `SourceAssetId` would let a graph claim a root that no
 * resource entry in the graph actually represents.
 */

import {
  type DiagnosticId,
  type SourceAssetId,
  type SourceGraphId,
  type SourceResourceId,
} from "@retrostage-prep/contracts";

import { deepFreeze } from "./json-value.ts";

// ---------------------------------------------------------------------------
// SourceAssetRecord
// ---------------------------------------------------------------------------

export interface SourceAssetRecord {
  readonly sourceAssetId: SourceAssetId;
  readonly assetClass: string;
  readonly relativePath: string;
  readonly contentHash?: string;
  readonly sizeBytes?: number;
  readonly discoveredAt?: string;
}

export interface CreateSourceAssetRecordInput {
  readonly sourceAssetId: SourceAssetId;
  readonly assetClass: string;
  readonly relativePath: string;
  readonly contentHash?: string;
  readonly sizeBytes?: number;
  readonly discoveredAt?: string;
}

function isNonEmptyTrimmedString(value: unknown): value is string {
  return typeof value === "string" && value.length > 0 && value === value.trim();
}

export function createSourceAssetRecord(input: CreateSourceAssetRecordInput): SourceAssetRecord {
  if (!isNonEmptyTrimmedString(input.assetClass)) {
    throw new TypeError("SourceAssetRecord.assetClass must be a non-empty, untrimmed-safe string.");
  }
  if (!isNonEmptyTrimmedString(input.relativePath)) {
    throw new TypeError("SourceAssetRecord.relativePath must be a non-empty, untrimmed-safe string.");
  }
  if (input.contentHash !== undefined && !isNonEmptyTrimmedString(input.contentHash)) {
    throw new TypeError("SourceAssetRecord.contentHash, if present, must be a non-empty string.");
  }
  if (input.sizeBytes !== undefined) {
    if (!Number.isInteger(input.sizeBytes) || input.sizeBytes < 0) {
      throw new TypeError("SourceAssetRecord.sizeBytes, if present, must be a non-negative integer.");
    }
  }
  if (input.discoveredAt !== undefined) {
    if (!isNonEmptyTrimmedString(input.discoveredAt) || Number.isNaN(Date.parse(input.discoveredAt))) {
      throw new TypeError(
        "SourceAssetRecord.discoveredAt, if present, must be a non-empty, parseable timestamp string.",
      );
    }
  }

  const record: SourceAssetRecord = {
    sourceAssetId: input.sourceAssetId,
    assetClass: input.assetClass,
    relativePath: input.relativePath,
    ...(input.contentHash !== undefined ? { contentHash: input.contentHash } : {}),
    ...(input.sizeBytes !== undefined ? { sizeBytes: input.sizeBytes } : {}),
    ...(input.discoveredAt !== undefined ? { discoveredAt: input.discoveredAt } : {}),
  };
  return deepFreeze(record);
}

export function isSourceAssetRecord(value: unknown): value is SourceAssetRecord {
  if (typeof value !== "object" || value === null) {
    return false;
  }
  const candidate = value as Record<string, unknown>;
  if (typeof candidate.sourceAssetId !== "string" || !isNonEmptyTrimmedString(candidate.assetClass)) {
    return false;
  }
  if (!isNonEmptyTrimmedString(candidate.relativePath)) {
    return false;
  }
  if (candidate.contentHash !== undefined && !isNonEmptyTrimmedString(candidate.contentHash)) {
    return false;
  }
  if (
    candidate.sizeBytes !== undefined &&
    (!Number.isInteger(candidate.sizeBytes) || (candidate.sizeBytes as number) < 0)
  ) {
    return false;
  }
  if (
    candidate.discoveredAt !== undefined &&
    (!isNonEmptyTrimmedString(candidate.discoveredAt) ||
      Number.isNaN(Date.parse(candidate.discoveredAt)))
  ) {
    return false;
  }
  return true;
}

// ---------------------------------------------------------------------------
// ResolvedResourceEntry
// ---------------------------------------------------------------------------

const RESOLVED_RESOURCE_STATES = ["RESOLVED", "MISSING", "BLOCKED"] as const;
export type ResolvedResourceState = (typeof RESOLVED_RESOURCE_STATES)[number];
export const RESOLVED_RESOURCE_STATES_LIST: readonly ResolvedResourceState[] =
  RESOLVED_RESOURCE_STATES;

export function isResolvedResourceState(value: unknown): value is ResolvedResourceState {
  return (
    typeof value === "string" && (RESOLVED_RESOURCE_STATES as readonly string[]).includes(value)
  );
}

export interface ResolvedResourceEntry {
  readonly sourceResourceId: SourceResourceId;
  readonly referencePath: string;
  readonly state: ResolvedResourceState;
  readonly sourceAssetId?: SourceAssetId;
  readonly contentHash?: string;
  readonly diagnosticIds: readonly DiagnosticId[];
}

export interface CreateResolvedResourceEntryInput {
  readonly sourceResourceId: SourceResourceId;
  readonly referencePath: string;
  readonly state: ResolvedResourceState;
  readonly sourceAssetId?: SourceAssetId;
  readonly contentHash?: string;
  readonly diagnosticIds?: readonly DiagnosticId[];
}

export function createResolvedResourceEntry(
  input: CreateResolvedResourceEntryInput,
): ResolvedResourceEntry {
  if (!isNonEmptyTrimmedString(input.referencePath)) {
    throw new TypeError("ResolvedResourceEntry.referencePath must be a non-empty string.");
  }
  if (!isResolvedResourceState(input.state)) {
    throw new TypeError(
      `ResolvedResourceEntry.state must be one of ${RESOLVED_RESOURCE_STATES.join(", ")}.`,
    );
  }
  if (input.state === "RESOLVED") {
    if (input.contentHash === undefined || !isNonEmptyTrimmedString(input.contentHash)) {
      throw new TypeError(
        "ResolvedResourceEntry.contentHash is required and must be non-empty when state is RESOLVED.",
      );
    }
  } else if (input.contentHash !== undefined) {
    throw new TypeError(
      "ResolvedResourceEntry.contentHash must not be present unless state is RESOLVED.",
    );
  }
  if (input.sourceAssetId !== undefined && typeof input.sourceAssetId !== "string") {
    throw new TypeError("ResolvedResourceEntry.sourceAssetId, if present, must be a SourceAssetId.");
  }

  // Canonical ordering: diagnosticIds is an unordered set of associated
  // diagnostic references, sorted (plain ordinal string sort) for
  // deterministic serialization (RSP-3-CORR1 finding E).
  const diagnosticIds = Object.freeze([...(input.diagnosticIds ?? [])].sort());

  const entry: ResolvedResourceEntry = {
    sourceResourceId: input.sourceResourceId,
    referencePath: input.referencePath,
    state: input.state,
    ...(input.sourceAssetId !== undefined ? { sourceAssetId: input.sourceAssetId } : {}),
    ...(input.contentHash !== undefined ? { contentHash: input.contentHash } : {}),
    diagnosticIds,
  };
  return deepFreeze(entry);
}

export function isResolvedResourceEntry(value: unknown): value is ResolvedResourceEntry {
  if (typeof value !== "object" || value === null) {
    return false;
  }
  const candidate = value as Record<string, unknown>;
  if (typeof candidate.sourceResourceId !== "string") {
    return false;
  }
  if (!isNonEmptyTrimmedString(candidate.referencePath)) {
    return false;
  }
  if (!isResolvedResourceState(candidate.state)) {
    return false;
  }
  if (candidate.state === "RESOLVED") {
    if (!isNonEmptyTrimmedString(candidate.contentHash)) {
      return false;
    }
  } else if (candidate.contentHash !== undefined) {
    return false;
  }
  if (candidate.sourceAssetId !== undefined && typeof candidate.sourceAssetId !== "string") {
    return false;
  }
  if (!Array.isArray(candidate.diagnosticIds)) {
    return false;
  }
  return candidate.diagnosticIds.every((id) => typeof id === "string");
}

// ---------------------------------------------------------------------------
// SourceResourceGraph
// ---------------------------------------------------------------------------

export interface SourceResourceGraph {
  readonly sourceGraphId: SourceGraphId;
  readonly rootResourceId: SourceResourceId;
  readonly resources: readonly ResolvedResourceEntry[];
}

export interface CreateSourceResourceGraphInput {
  readonly sourceGraphId: SourceGraphId;
  readonly rootResourceId: SourceResourceId;
  readonly resources: readonly ResolvedResourceEntry[];
}

export function createSourceResourceGraph(
  input: CreateSourceResourceGraphInput,
): SourceResourceGraph {
  if (typeof input.rootResourceId !== "string" || input.rootResourceId.length === 0) {
    throw new TypeError("SourceResourceGraph.rootResourceId must be a SourceResourceId.");
  }
  for (const resource of input.resources) {
    if (!isResolvedResourceEntry(resource)) {
      throw new TypeError("SourceResourceGraph.resources must contain only ResolvedResourceEntry values.");
    }
  }
  // RSP-3-CORR1 finding A: the graph's root must correspond to an actual
  // resource entry governed by this graph -- a graph must not claim a
  // root that no ResolvedResourceEntry in `resources` represents.
  if (!input.resources.some((resource) => resource.sourceResourceId === input.rootResourceId)) {
    throw new TypeError(
      `SourceResourceGraph.rootResourceId "${input.rootResourceId}" does not correspond to any entry in resources.`,
    );
  }

  // Canonical array ordering: resources are sorted by sourceResourceId so
  // that two graphs built from the same logical resource set serialize
  // identically regardless of discovery/authoring order.
  const sortedResources = [...input.resources].sort((a, b) =>
    a.sourceResourceId < b.sourceResourceId ? -1 : a.sourceResourceId > b.sourceResourceId ? 1 : 0,
  );

  const graph: SourceResourceGraph = {
    sourceGraphId: input.sourceGraphId,
    rootResourceId: input.rootResourceId,
    resources: Object.freeze(sortedResources),
  };
  return deepFreeze(graph);
}

export function isSourceResourceGraph(value: unknown): value is SourceResourceGraph {
  if (typeof value !== "object" || value === null) {
    return false;
  }
  const candidate = value as Record<string, unknown>;
  if (typeof candidate.sourceGraphId !== "string" || typeof candidate.rootResourceId !== "string") {
    return false;
  }
  if (!Array.isArray(candidate.resources)) {
    return false;
  }
  if (!candidate.resources.every((resource) => isResolvedResourceEntry(resource))) {
    return false;
  }
  return candidate.resources.some(
    (resource) => resource.sourceResourceId === candidate.rootResourceId,
  );
}
