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

// RSP-4: derived/content identity domains -- distinct from the RSP-3
// record IDs above (see derived-identity.ts's module doc comment for the
// hard invariant this separation protects).
export {
  createSourceGraphHash,
  isSourceGraphHash,
  createContentSelectionIdentity,
  isContentSelectionIdentity,
  createRecipeHash,
  isRecipeHash,
  createToolchainIdentity,
  isToolchainIdentity,
  createLogicalOutputIdentity,
  isLogicalOutputIdentity,
} from "./derived-identity.ts";
export type {
  SourceGraphHash,
  ContentSelectionIdentity,
  RecipeHash,
  ToolchainIdentity,
  LogicalOutputIdentity,
} from "./derived-identity.ts";

// RSP-4: shared operation semantic classification (Source 10 S6) -- see
// operation-semantic-class.ts's module doc comment for why this shared
// vocabulary lives in contracts rather than translation-core/processing-ir.
export {
  OPERATION_SEMANTIC_CLASSES,
  isOperationSemanticClass,
} from "./operation-semantic-class.ts";
export type { OperationSemanticClass } from "./operation-semantic-class.ts";
