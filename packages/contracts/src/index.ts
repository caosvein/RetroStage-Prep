/**
 * `@retrostage-prep/contracts` — public package exports (RSP-1C, extended
 * RSP-3).
 *
 * Stable, headless, data-oriented shared TypeScript contracts only. See
 * governance/frozen/rsp-0-v8-freeze1/03_RSP_ARCHITECTURE_AND_PACKAGE_MAP.md
 * §4 ("contracts") for this package's canonical ownership boundary.
 */

export {
  createSchemaVersion,
  isSchemaVersion,
  schemaVersionToString,
  compareSchemaVersions,
} from "./schema-version.ts";
export type { SchemaVersion } from "./schema-version.ts";

export {
  DIAGNOSTIC_SEVERITIES,
  isDiagnosticSeverity,
  createDiagnostic,
  isDiagnostic,
} from "./diagnostic.ts";
export type { DiagnosticSeverity, Diagnostic } from "./diagnostic.ts";

// RSP-3: canonical ID domains for the Prep canonical data model
// (packages/project-domain). Kept in `contracts` rather than
// `project-domain` itself, consistent with this package's ownership of
// shared ID types / schema-version / diagnostic primitives.
export {
  createPrepProjectId,
  isPrepProjectId,
  createSourceAssetId,
  isSourceAssetId,
  createSourceResourceId,
  isSourceResourceId,
  createSourceGraphId,
  isSourceGraphId,
  createRecipeId,
  isRecipeId,
  createRecipeOperationId,
  isRecipeOperationId,
  createVariantId,
  isVariantId,
  createProvenanceId,
  isProvenanceId,
  createOutputId,
  isOutputId,
  createDiagnosticId,
  isDiagnosticId,
  createProfileId,
  isProfileId,
} from "./ids.ts";
export type {
  PrepProjectId,
  SourceAssetId,
  SourceResourceId,
  SourceGraphId,
  RecipeId,
  RecipeOperationId,
  VariantId,
  ProvenanceId,
  OutputId,
  DiagnosticId,
  ProfileId,
} from "./ids.ts";
