/**
 * RSP-3: canonical PreparedOutputManifest model.
 *
 * A `PreparedOutputManifest` records the *result* of preparing a
 * variant: which files were produced (with content-hash evidence), plus
 * enough evidence (source-graph hash, recipe hash, toolchain identity,
 * metrics, validation result, generation timestamp) to reason about what
 * produced it — WITHOUT this package computing any of that evidence
 * itself. `sourceGraphHash` / `recipeHash` / file `contentHash` values
 * are opaque strings supplied by RSP-4+ identity/hashing logic
 * (`processing-ir`); `project-domain` only stores and round-trips them.
 * `generatedAt` is evidence, not identity, exactly like
 * `SourceAssetRecord.discoveredAt`.
 *
 * `validationResult` ("PASS" | "FAIL" | "UNKNOWN") is a small, closed,
 * stable three-value outcome — unlike `assetClass` / `operationType` /
 * `ProjectDiagnostic.category` (open taxonomies expected to grow), the
 * concept of "did the produced output validate" is not expected to grow
 * new cases, so a closed union is appropriate here.
 */

import {
  type DiagnosticId,
  type OutputId,
  type RecipeId,
  type SourceGraphId,
} from "@retrostage-prep/contracts";

import { deepFreeze, isJsonValue, type JsonValue } from "./json-value.ts";

function isNonEmptyTrimmedString(value: unknown): value is string {
  return typeof value === "string" && value.length > 0 && value === value.trim();
}

// ---------------------------------------------------------------------------
// OutputManifestFileEntry
// ---------------------------------------------------------------------------

export interface OutputManifestFileEntry {
  readonly path: string;
  readonly contentHash: string;
}

export interface CreateOutputManifestFileEntryInput {
  readonly path: string;
  readonly contentHash: string;
}

export function createOutputManifestFileEntry(
  input: CreateOutputManifestFileEntryInput,
): OutputManifestFileEntry {
  if (!isNonEmptyTrimmedString(input.path)) {
    throw new TypeError("OutputManifestFileEntry.path must be a non-empty string.");
  }
  if (!isNonEmptyTrimmedString(input.contentHash)) {
    throw new TypeError("OutputManifestFileEntry.contentHash must be a non-empty string.");
  }
  return deepFreeze({ path: input.path, contentHash: input.contentHash });
}

export function isOutputManifestFileEntry(value: unknown): value is OutputManifestFileEntry {
  if (typeof value !== "object" || value === null) {
    return false;
  }
  const candidate = value as Record<string, unknown>;
  return isNonEmptyTrimmedString(candidate.path) && isNonEmptyTrimmedString(candidate.contentHash);
}

// ---------------------------------------------------------------------------
// PreparedOutputManifest
// ---------------------------------------------------------------------------

const VALIDATION_RESULTS = ["PASS", "FAIL", "UNKNOWN"] as const;
export type ValidationResult = (typeof VALIDATION_RESULTS)[number];
export const VALIDATION_RESULTS_LIST: readonly ValidationResult[] = VALIDATION_RESULTS;

export function isValidationResult(value: unknown): value is ValidationResult {
  return typeof value === "string" && (VALIDATION_RESULTS as readonly string[]).includes(value);
}

export interface PreparedOutputManifest {
  readonly outputId: OutputId;
  readonly sourceGraphId: SourceGraphId;
  readonly sourceGraphHash?: string;
  readonly recipeId: RecipeId;
  readonly recipeHash?: string;
  readonly toolchainIdentity?: string;
  readonly files: readonly OutputManifestFileEntry[];
  readonly metrics?: JsonValue;
  readonly validationResult?: ValidationResult;
  readonly generatedAt?: string;
  readonly diagnosticIds: readonly DiagnosticId[];
}

export interface CreatePreparedOutputManifestInput {
  readonly outputId: OutputId;
  readonly sourceGraphId: SourceGraphId;
  readonly sourceGraphHash?: string;
  readonly recipeId: RecipeId;
  readonly recipeHash?: string;
  readonly toolchainIdentity?: string;
  readonly files?: readonly OutputManifestFileEntry[];
  readonly metrics?: JsonValue;
  readonly validationResult?: ValidationResult;
  readonly generatedAt?: string;
  readonly diagnosticIds?: readonly DiagnosticId[];
}

export function createPreparedOutputManifest(
  input: CreatePreparedOutputManifestInput,
): PreparedOutputManifest {
  if (typeof input.sourceGraphId !== "string" || input.sourceGraphId.length === 0) {
    throw new TypeError("PreparedOutputManifest.sourceGraphId must be a SourceGraphId.");
  }
  if (typeof input.recipeId !== "string" || input.recipeId.length === 0) {
    throw new TypeError("PreparedOutputManifest.recipeId must be a RecipeId.");
  }
  if (input.sourceGraphHash !== undefined && !isNonEmptyTrimmedString(input.sourceGraphHash)) {
    throw new TypeError("PreparedOutputManifest.sourceGraphHash, if present, must be a non-empty string.");
  }
  if (input.recipeHash !== undefined && !isNonEmptyTrimmedString(input.recipeHash)) {
    throw new TypeError("PreparedOutputManifest.recipeHash, if present, must be a non-empty string.");
  }
  if (input.toolchainIdentity !== undefined && !isNonEmptyTrimmedString(input.toolchainIdentity)) {
    throw new TypeError(
      "PreparedOutputManifest.toolchainIdentity, if present, must be a non-empty string.",
    );
  }
  for (const file of input.files ?? []) {
    if (!isOutputManifestFileEntry(file)) {
      throw new TypeError("PreparedOutputManifest.files must contain only OutputManifestFileEntry values.");
    }
  }
  if (input.metrics !== undefined && !isJsonValue(input.metrics)) {
    throw new TypeError("PreparedOutputManifest.metrics, if present, must be a valid JsonValue.");
  }
  if (input.validationResult !== undefined && !isValidationResult(input.validationResult)) {
    throw new TypeError(
      `PreparedOutputManifest.validationResult, if present, must be one of ${VALIDATION_RESULTS.join(", ")}.`,
    );
  }
  if (input.generatedAt !== undefined) {
    if (!isNonEmptyTrimmedString(input.generatedAt) || Number.isNaN(Date.parse(input.generatedAt))) {
      throw new TypeError(
        "PreparedOutputManifest.generatedAt, if present, must be a non-empty, parseable timestamp string.",
      );
    }
  }

  // Canonical ordering: files is an unordered set of produced artifacts,
  // sorted by path for deterministic serialization.
  const sortedFiles = Object.freeze(
    [...(input.files ?? [])].sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0)),
  );
  // Canonical ordering: diagnosticIds is an unordered set of associated
  // diagnostic references, sorted (plain ordinal string sort) for
  // deterministic serialization (RSP-3-CORR1 finding E).
  const diagnosticIds = Object.freeze([...(input.diagnosticIds ?? [])].sort());

  const manifest: PreparedOutputManifest = {
    outputId: input.outputId,
    sourceGraphId: input.sourceGraphId,
    ...(input.sourceGraphHash !== undefined ? { sourceGraphHash: input.sourceGraphHash } : {}),
    recipeId: input.recipeId,
    ...(input.recipeHash !== undefined ? { recipeHash: input.recipeHash } : {}),
    ...(input.toolchainIdentity !== undefined ? { toolchainIdentity: input.toolchainIdentity } : {}),
    files: sortedFiles,
    ...(input.metrics !== undefined ? { metrics: input.metrics } : {}),
    ...(input.validationResult !== undefined ? { validationResult: input.validationResult } : {}),
    ...(input.generatedAt !== undefined ? { generatedAt: input.generatedAt } : {}),
    diagnosticIds,
  };
  return deepFreeze(manifest);
}

export function isPreparedOutputManifest(value: unknown): value is PreparedOutputManifest {
  if (typeof value !== "object" || value === null) {
    return false;
  }
  const candidate = value as Record<string, unknown>;
  if (
    typeof candidate.outputId !== "string" ||
    typeof candidate.sourceGraphId !== "string" ||
    typeof candidate.recipeId !== "string"
  ) {
    return false;
  }
  if (candidate.sourceGraphHash !== undefined && !isNonEmptyTrimmedString(candidate.sourceGraphHash)) {
    return false;
  }
  if (candidate.recipeHash !== undefined && !isNonEmptyTrimmedString(candidate.recipeHash)) {
    return false;
  }
  if (
    candidate.toolchainIdentity !== undefined &&
    !isNonEmptyTrimmedString(candidate.toolchainIdentity)
  ) {
    return false;
  }
  if (!Array.isArray(candidate.files) || !candidate.files.every((f) => isOutputManifestFileEntry(f))) {
    return false;
  }
  if (candidate.metrics !== undefined && !isJsonValue(candidate.metrics)) {
    return false;
  }
  if (candidate.validationResult !== undefined && !isValidationResult(candidate.validationResult)) {
    return false;
  }
  if (
    candidate.generatedAt !== undefined &&
    (!isNonEmptyTrimmedString(candidate.generatedAt) ||
      Number.isNaN(Date.parse(candidate.generatedAt)))
  ) {
    return false;
  }
  if (!Array.isArray(candidate.diagnosticIds)) {
    return false;
  }
  return candidate.diagnosticIds.every((id) => typeof id === "string");
}
