/**
 * RSP-3: canonical ID domains for the Prep canonical data model.
 *
 * Each ID here is an opaque branded string. Deliberately, these are
 * caller-supplied and structurally validated (non-empty, no leading/
 * trailing whitespace) rather than auto-generated UUIDs: RSP-3 must not
 * freeze UUID as the universal ID format, because some domains (for
 * example ProfileId) need to carry stable, human-authored, dotted
 * identifiers such as "rsp.aesthetic.brutalist-psx-raw" rather than a
 * generated opaque token. Charset is therefore intentionally
 * unrestricted beyond "non-empty, no surrounding whitespace" — callers
 * (RSP-4+ identity/hashing logic, authoring tools, etc.) own any
 * further charset or format policy for a given domain.
 *
 * Only the `createXId` factories below can produce a value of the
 * corresponding branded type; `isXId` guards perform the best-effort
 * structural (non-brand) runtime check used at deserialization
 * boundaries.
 */

function validateIdString(domainName: string, value: string): string {
  if (typeof value !== "string") {
    throw new TypeError(`${domainName} must be a string.`);
  }
  if (value.length === 0) {
    throw new TypeError(`${domainName} must not be empty.`);
  }
  if (value !== value.trim()) {
    throw new TypeError(`${domainName} must not have leading or trailing whitespace.`);
  }
  return value;
}

function isValidIdString(value: unknown): value is string {
  return typeof value === "string" && value.length > 0 && value === value.trim();
}

// ---------------------------------------------------------------------------
// PrepProjectId
// ---------------------------------------------------------------------------

declare const prepProjectIdBrand: unique symbol;
export type PrepProjectId = string & { readonly [prepProjectIdBrand]: true };

export function createPrepProjectId(value: string): PrepProjectId {
  return validateIdString("PrepProjectId", value) as PrepProjectId;
}

export function isPrepProjectId(value: unknown): value is PrepProjectId {
  return isValidIdString(value);
}

// ---------------------------------------------------------------------------
// SourceAssetId
// ---------------------------------------------------------------------------

declare const sourceAssetIdBrand: unique symbol;
export type SourceAssetId = string & { readonly [sourceAssetIdBrand]: true };

export function createSourceAssetId(value: string): SourceAssetId {
  return validateIdString("SourceAssetId", value) as SourceAssetId;
}

export function isSourceAssetId(value: unknown): value is SourceAssetId {
  return isValidIdString(value);
}

// ---------------------------------------------------------------------------
// SourceResourceId
// ---------------------------------------------------------------------------

declare const sourceResourceIdBrand: unique symbol;
export type SourceResourceId = string & { readonly [sourceResourceIdBrand]: true };

export function createSourceResourceId(value: string): SourceResourceId {
  return validateIdString("SourceResourceId", value) as SourceResourceId;
}

export function isSourceResourceId(value: unknown): value is SourceResourceId {
  return isValidIdString(value);
}

// ---------------------------------------------------------------------------
// SourceGraphId
// ---------------------------------------------------------------------------

declare const sourceGraphIdBrand: unique symbol;
export type SourceGraphId = string & { readonly [sourceGraphIdBrand]: true };

export function createSourceGraphId(value: string): SourceGraphId {
  return validateIdString("SourceGraphId", value) as SourceGraphId;
}

export function isSourceGraphId(value: unknown): value is SourceGraphId {
  return isValidIdString(value);
}

// ---------------------------------------------------------------------------
// RecipeId
// ---------------------------------------------------------------------------

declare const recipeIdBrand: unique symbol;
export type RecipeId = string & { readonly [recipeIdBrand]: true };

export function createRecipeId(value: string): RecipeId {
  return validateIdString("RecipeId", value) as RecipeId;
}

export function isRecipeId(value: unknown): value is RecipeId {
  return isValidIdString(value);
}

// ---------------------------------------------------------------------------
// RecipeOperationId
// ---------------------------------------------------------------------------

declare const recipeOperationIdBrand: unique symbol;
export type RecipeOperationId = string & { readonly [recipeOperationIdBrand]: true };

export function createRecipeOperationId(value: string): RecipeOperationId {
  return validateIdString("RecipeOperationId", value) as RecipeOperationId;
}

export function isRecipeOperationId(value: unknown): value is RecipeOperationId {
  return isValidIdString(value);
}

// ---------------------------------------------------------------------------
// VariantId
// ---------------------------------------------------------------------------

declare const variantIdBrand: unique symbol;
export type VariantId = string & { readonly [variantIdBrand]: true };

export function createVariantId(value: string): VariantId {
  return validateIdString("VariantId", value) as VariantId;
}

export function isVariantId(value: unknown): value is VariantId {
  return isValidIdString(value);
}

// ---------------------------------------------------------------------------
// ProvenanceId
// ---------------------------------------------------------------------------

declare const provenanceIdBrand: unique symbol;
export type ProvenanceId = string & { readonly [provenanceIdBrand]: true };

export function createProvenanceId(value: string): ProvenanceId {
  return validateIdString("ProvenanceId", value) as ProvenanceId;
}

export function isProvenanceId(value: unknown): value is ProvenanceId {
  return isValidIdString(value);
}

// ---------------------------------------------------------------------------
// OutputId
// ---------------------------------------------------------------------------

declare const outputIdBrand: unique symbol;
export type OutputId = string & { readonly [outputIdBrand]: true };

export function createOutputId(value: string): OutputId {
  return validateIdString("OutputId", value) as OutputId;
}

export function isOutputId(value: unknown): value is OutputId {
  return isValidIdString(value);
}

// ---------------------------------------------------------------------------
// DiagnosticId
// ---------------------------------------------------------------------------

declare const diagnosticIdBrand: unique symbol;
export type DiagnosticId = string & { readonly [diagnosticIdBrand]: true };

export function createDiagnosticId(value: string): DiagnosticId {
  return validateIdString("DiagnosticId", value) as DiagnosticId;
}

export function isDiagnosticId(value: unknown): value is DiagnosticId {
  return isValidIdString(value);
}

// ---------------------------------------------------------------------------
// ProfileId
//
// Deliberately permissive charset (beyond non-empty / no surrounding
// whitespace) so that dotted, human-authored identifiers such as
// "rsp.aesthetic.brutalist-psx-raw" or "rsp.hardware.psx-ntsc" are valid
// ProfileId values. Any stricter format policy (segment charset, casing,
// namespace rules) belongs to whichever later milestone owns profile
// authoring/validation, not to this shared ID domain.
// ---------------------------------------------------------------------------

declare const profileIdBrand: unique symbol;
export type ProfileId = string & { readonly [profileIdBrand]: true };

export function createProfileId(value: string): ProfileId {
  return validateIdString("ProfileId", value) as ProfileId;
}

export function isProfileId(value: unknown): value is ProfileId {
  return isValidIdString(value);
}
