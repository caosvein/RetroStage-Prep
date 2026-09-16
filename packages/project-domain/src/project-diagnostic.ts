/**
 * RSP-3: canonical ProjectDiagnostic model.
 *
 * A `ProjectDiagnostic` wraps the shared, headless `Diagnostic`
 * primitive from `@retrostage-prep/contracts` (severity/code/message)
 * with the project-domain-specific context needed to make a diagnostic
 * actionable within a Prep project: a stable `diagnosticId` (so other
 * canonical records — e.g. `ResolvedResourceEntry.diagnosticIds` — can
 * reference it), an open `category` taxonomy (like `assetClass` /
 * `operationType`, deliberately not a closed enum), a `scope` identifying
 * which canonical entities the diagnostic concerns, and an explicit
 * `isBlocking` boolean.
 *
 * `isBlocking` is a plain boolean field rather than a fourth
 * `DiagnosticSeverity` value: `DiagnosticSeverity` ("error" | "warning" |
 * "info") is an existing, frozen `contracts` primitive used elsewhere in
 * the repository, and RSP-3 must not redefine it. "Blocking" and
 * "severity" are independent axes here (e.g. an "error"-severity
 * diagnostic that is nonetheless auto-recoverable, or a "warning" that a
 * project policy has escalated to blocking) — collapsing them into one
 * closed enum would lose that.
 */

import {
  createDiagnostic,
  type Diagnostic,
  type DiagnosticId,
  type DiagnosticSeverity,
  isDiagnostic,
  type OutputId,
  type RecipeId,
  type SourceAssetId,
  type SourceGraphId,
  type VariantId,
} from "@retrostage-prep/contracts";

import { deepFreeze } from "./json-value.ts";

function isNonEmptyTrimmedString(value: unknown): value is string {
  return typeof value === "string" && value.length > 0 && value === value.trim();
}

// ---------------------------------------------------------------------------
// DiagnosticScope
// ---------------------------------------------------------------------------

export interface DiagnosticScope {
  readonly sourceAssetId?: SourceAssetId;
  readonly sourceGraphId?: SourceGraphId;
  readonly recipeId?: RecipeId;
  readonly variantId?: VariantId;
  readonly outputId?: OutputId;
}

function isOptionalIdString(value: unknown): boolean {
  return value === undefined || (typeof value === "string" && value.length > 0);
}

export function isDiagnosticScope(value: unknown): value is DiagnosticScope {
  if (typeof value !== "object" || value === null) {
    return false;
  }
  const candidate = value as Record<string, unknown>;
  return (
    isOptionalIdString(candidate.sourceAssetId) &&
    isOptionalIdString(candidate.sourceGraphId) &&
    isOptionalIdString(candidate.recipeId) &&
    isOptionalIdString(candidate.variantId) &&
    isOptionalIdString(candidate.outputId)
  );
}

function freezeScope(scope: DiagnosticScope): DiagnosticScope {
  const frozen: DiagnosticScope = {
    ...(scope.sourceAssetId !== undefined ? { sourceAssetId: scope.sourceAssetId } : {}),
    ...(scope.sourceGraphId !== undefined ? { sourceGraphId: scope.sourceGraphId } : {}),
    ...(scope.recipeId !== undefined ? { recipeId: scope.recipeId } : {}),
    ...(scope.variantId !== undefined ? { variantId: scope.variantId } : {}),
    ...(scope.outputId !== undefined ? { outputId: scope.outputId } : {}),
  };
  return Object.freeze(frozen);
}

// ---------------------------------------------------------------------------
// ProjectDiagnostic
// ---------------------------------------------------------------------------

export interface ProjectDiagnostic {
  readonly diagnosticId: DiagnosticId;
  readonly diagnostic: Diagnostic;
  readonly category: string;
  readonly scope: DiagnosticScope;
  readonly detail?: string;
  readonly suggestedAction?: string;
  readonly isBlocking: boolean;
}

export interface CreateProjectDiagnosticInput {
  readonly diagnosticId: DiagnosticId;
  readonly severity: DiagnosticSeverity;
  readonly code: string;
  readonly message: string;
  readonly category: string;
  readonly scope: DiagnosticScope;
  readonly detail?: string;
  readonly suggestedAction?: string;
  readonly isBlocking: boolean;
}

export function createProjectDiagnostic(input: CreateProjectDiagnosticInput): ProjectDiagnostic {
  // Delegates severity/code/message validation to the shared contracts
  // primitive rather than re-implementing it.
  const diagnostic = createDiagnostic(input.severity, input.code, input.message);

  if (!isNonEmptyTrimmedString(input.category)) {
    throw new TypeError("ProjectDiagnostic.category must be a non-empty string.");
  }
  if (!isDiagnosticScope(input.scope)) {
    throw new TypeError("ProjectDiagnostic.scope must be a valid DiagnosticScope.");
  }
  if (input.detail !== undefined && !isNonEmptyTrimmedString(input.detail)) {
    throw new TypeError("ProjectDiagnostic.detail, if present, must be a non-empty string.");
  }
  if (input.suggestedAction !== undefined && !isNonEmptyTrimmedString(input.suggestedAction)) {
    throw new TypeError("ProjectDiagnostic.suggestedAction, if present, must be a non-empty string.");
  }
  if (typeof input.isBlocking !== "boolean") {
    throw new TypeError("ProjectDiagnostic.isBlocking must be a boolean.");
  }

  const projectDiagnostic: ProjectDiagnostic = {
    diagnosticId: input.diagnosticId,
    diagnostic,
    category: input.category,
    scope: freezeScope(input.scope),
    ...(input.detail !== undefined ? { detail: input.detail } : {}),
    ...(input.suggestedAction !== undefined ? { suggestedAction: input.suggestedAction } : {}),
    isBlocking: input.isBlocking,
  };
  return deepFreeze(projectDiagnostic);
}

export function isProjectDiagnostic(value: unknown): value is ProjectDiagnostic {
  if (typeof value !== "object" || value === null) {
    return false;
  }
  const candidate = value as Record<string, unknown>;
  if (typeof candidate.diagnosticId !== "string" || !isDiagnostic(candidate.diagnostic)) {
    return false;
  }
  if (!isNonEmptyTrimmedString(candidate.category) || !isDiagnosticScope(candidate.scope)) {
    return false;
  }
  if (candidate.detail !== undefined && !isNonEmptyTrimmedString(candidate.detail)) {
    return false;
  }
  if (candidate.suggestedAction !== undefined && !isNonEmptyTrimmedString(candidate.suggestedAction)) {
    return false;
  }
  return typeof candidate.isBlocking === "boolean";
}
