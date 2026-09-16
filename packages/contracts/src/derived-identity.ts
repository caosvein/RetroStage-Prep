/**
 * RSP-4: derived/content identity domains for the Prep canonical data
 * model.
 *
 * Hard invariant (RSP-4 task S5): a derived identity is NEVER the same
 * kind of thing as an RSP-3 record ID, and must never be constructed by
 * repurposing one. `SourceGraphId` (project-domain/contracts, RSP-3)
 * names WHICH resolved graph a caller is talking about -- it is a
 * caller-supplied, stable pointer that survives content changes so a
 * `Recipe`/`Variant` can keep referencing "the same logical graph" across
 * edits. `SourceGraphHash` (this module, RSP-4) is a value DERIVED from
 * that graph's current resolved content -- it changes whenever the
 * content changes, by construction. The two must never be assignable to
 * one another; each is a distinct branded type. The same distinction
 * applies to every other pair here: `RecipeId` vs `RecipeHash`,
 * `OutputId` vs `LogicalOutputIdentity`. `ContentSelectionIdentity` and
 * `ToolchainIdentity` have no RSP-3 record-ID counterpart at all -- they
 * are new RSP-4 concepts.
 *
 * Every value here is an opaque, formatted, versioned identity string
 * (see `@retrostage-prep/translation-core`'s `hashing.ts`, which is the
 * ONLY place that constructs the underlying hash material and format --
 * this module only brands/validates the resulting string). Like
 * `ids.ts`, construction here is structural only (non-empty, no
 * surrounding whitespace): this module does not know or enforce any
 * particular hash algorithm, digest length, or prefix scheme, so it
 * cannot silently drift out of sync with whichever format version the
 * hashing foundation currently uses.
 */

function validateIdentityString(domainName: string, value: string): string {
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

function isValidIdentityString(value: unknown): value is string {
  return typeof value === "string" && value.length > 0 && value === value.trim();
}

// ---------------------------------------------------------------------------
// SourceGraphHash -- derived from a SourceResourceGraph's resolved content.
// Distinct from SourceGraphId (ids.ts), which names the graph, not its content.
// ---------------------------------------------------------------------------

declare const sourceGraphHashBrand: unique symbol;
export type SourceGraphHash = string & { readonly [sourceGraphHashBrand]: true };

export function createSourceGraphHash(value: string): SourceGraphHash {
  return validateIdentityString("SourceGraphHash", value) as SourceGraphHash;
}

export function isSourceGraphHash(value: unknown): value is SourceGraphHash {
  return isValidIdentityString(value);
}

// ---------------------------------------------------------------------------
// ContentSelectionIdentity -- binds a logical content selector to the
// SourceGraphHash it was resolved against. Has no RSP-3 record-ID
// counterpart (RSP-3 has no content-selection concept at all).
// ---------------------------------------------------------------------------

declare const contentSelectionIdentityBrand: unique symbol;
export type ContentSelectionIdentity = string & {
  readonly [contentSelectionIdentityBrand]: true;
};

export function createContentSelectionIdentity(value: string): ContentSelectionIdentity {
  return validateIdentityString("ContentSelectionIdentity", value) as ContentSelectionIdentity;
}

export function isContentSelectionIdentity(value: unknown): value is ContentSelectionIdentity {
  return isValidIdentityString(value);
}

// ---------------------------------------------------------------------------
// RecipeHash -- derived from a Recipe's semantic authoring intent.
// Distinct from RecipeId (ids.ts), which names the recipe record, not its
// semantic content: two different RecipeId records may share one
// RecipeHash (equal intent), and one RecipeId's RecipeHash changes when
// its semantic content changes.
// ---------------------------------------------------------------------------

declare const recipeHashBrand: unique symbol;
export type RecipeHash = string & { readonly [recipeHashBrand]: true };

export function createRecipeHash(value: string): RecipeHash {
  return validateIdentityString("RecipeHash", value) as RecipeHash;
}

export function isRecipeHash(value: unknown): value is RecipeHash {
  return isValidIdentityString(value);
}

// ---------------------------------------------------------------------------
// ToolchainIdentity -- derived from the admitted toolchain/capability
// material that materially affects a planned/prepared result. Has no
// RSP-3 record-ID counterpart.
// ---------------------------------------------------------------------------

declare const toolchainIdentityBrand: unique symbol;
export type ToolchainIdentity = string & { readonly [toolchainIdentityBrand]: true };

export function createToolchainIdentity(value: string): ToolchainIdentity {
  return validateIdentityString("ToolchainIdentity", value) as ToolchainIdentity;
}

export function isToolchainIdentity(value: unknown): value is ToolchainIdentity {
  return isValidIdentityString(value);
}

// ---------------------------------------------------------------------------
// LogicalOutputIdentity -- derived from
// SourceGraphHash + ContentSelectionIdentity + RecipeHash + ToolchainIdentity
// (RSP-4 exit equation). Distinct from OutputId (ids.ts), which names a
// PreparedOutputManifest record, not the logical identity of what would
// be produced by a given source+selection+recipe+toolchain combination.
// ---------------------------------------------------------------------------

declare const logicalOutputIdentityBrand: unique symbol;
export type LogicalOutputIdentity = string & {
  readonly [logicalOutputIdentityBrand]: true;
};

export function createLogicalOutputIdentity(value: string): LogicalOutputIdentity {
  return validateIdentityString("LogicalOutputIdentity", value) as LogicalOutputIdentity;
}

export function isLogicalOutputIdentity(value: unknown): value is LogicalOutputIdentity {
  return isValidIdentityString(value);
}
