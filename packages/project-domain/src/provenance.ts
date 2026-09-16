/**
 * RSP-3: canonical ProvenanceRecord model — a THIN REFERENCE only.
 *
 * Per governance/frozen/rsp-1-v9-freeze1/ Source 03's package ownership
 * map, rich provenance content (what actually happened, when, with which
 * tool/engine versions, under whose authority) belongs to a future
 * `provenance` package (RSP-16 scope). RSP-3 must NOT create that
 * package or its content model. What `project-domain` owns instead is
 * just enough structure to say "this subject has provenance evidence,
 * reachable via these opaque references" — `evidenceRefs` are treated as
 * opaque strings (IDs, URIs, or whatever addressing scheme the future
 * `provenance` package defines) that this package does not interpret or
 * validate beyond "non-empty string".
 */

import { type OutputId, type ProvenanceId, type SourceAssetId, type SourceGraphId } from "@retrostage-prep/contracts";

import { deepFreeze } from "./json-value.ts";

// ---------------------------------------------------------------------------
// ProvenanceSubjectRef
// ---------------------------------------------------------------------------

export type ProvenanceSubjectRef =
  | { readonly kind: "SOURCE_ASSET"; readonly sourceAssetId: SourceAssetId }
  | { readonly kind: "SOURCE_GRAPH"; readonly sourceGraphId: SourceGraphId }
  | { readonly kind: "OUTPUT"; readonly outputId: OutputId }
  | { readonly kind: "PROJECT" };

export function isProvenanceSubjectRef(value: unknown): value is ProvenanceSubjectRef {
  if (typeof value !== "object" || value === null) {
    return false;
  }
  const candidate = value as Record<string, unknown>;
  switch (candidate.kind) {
    case "SOURCE_ASSET":
      return typeof candidate.sourceAssetId === "string" && candidate.sourceAssetId.length > 0;
    case "SOURCE_GRAPH":
      return typeof candidate.sourceGraphId === "string" && candidate.sourceGraphId.length > 0;
    case "OUTPUT":
      return typeof candidate.outputId === "string" && candidate.outputId.length > 0;
    case "PROJECT":
      return true;
    default:
      return false;
  }
}

function freezeSubjectRef(subjectRef: ProvenanceSubjectRef): ProvenanceSubjectRef {
  return Object.freeze({ ...subjectRef });
}

// ---------------------------------------------------------------------------
// ProvenanceRecord
// ---------------------------------------------------------------------------

export interface ProvenanceRecord {
  readonly provenanceId: ProvenanceId;
  readonly subjectRef: ProvenanceSubjectRef;
  readonly evidenceRefs: readonly string[];
}

export interface CreateProvenanceRecordInput {
  readonly provenanceId: ProvenanceId;
  readonly subjectRef: ProvenanceSubjectRef;
  readonly evidenceRefs?: readonly string[];
}

export function createProvenanceRecord(input: CreateProvenanceRecordInput): ProvenanceRecord {
  if (!isProvenanceSubjectRef(input.subjectRef)) {
    throw new TypeError("ProvenanceRecord.subjectRef must be a valid ProvenanceSubjectRef.");
  }
  for (const ref of input.evidenceRefs ?? []) {
    if (typeof ref !== "string" || ref.length === 0) {
      throw new TypeError("ProvenanceRecord.evidenceRefs must contain only non-empty strings.");
    }
  }

  // Canonical ordering: evidenceRefs is an unordered set of opaque
  // pointers, sorted for deterministic serialization.
  const sortedEvidenceRefs = Object.freeze([...(input.evidenceRefs ?? [])].sort());

  const record: ProvenanceRecord = {
    provenanceId: input.provenanceId,
    subjectRef: freezeSubjectRef(input.subjectRef),
    evidenceRefs: sortedEvidenceRefs,
  };
  return deepFreeze(record);
}

export function isProvenanceRecord(value: unknown): value is ProvenanceRecord {
  if (typeof value !== "object" || value === null) {
    return false;
  }
  const candidate = value as Record<string, unknown>;
  if (typeof candidate.provenanceId !== "string" || !isProvenanceSubjectRef(candidate.subjectRef)) {
    return false;
  }
  if (!Array.isArray(candidate.evidenceRefs)) {
    return false;
  }
  return candidate.evidenceRefs.every((ref) => typeof ref === "string" && ref.length > 0);
}
