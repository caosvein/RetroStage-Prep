/**
 * `@retrostage-prep/project-domain` — public package exports (RSP-3).
 *
 * Canonical, headless data model for a Prep project: source records,
 * source resource-graph identity references, recipes, variants,
 * diagnostics, provenance references, and prepared output manifests —
 * with deterministic serialization and schema versioning. Deliberately
 * contains NO execution/hashing/translation logic (RSP-4+); see
 * docs/architecture/RSP-3_PREP_CANONICAL_DATA_FOUNDATION.md for the
 * exact ownership boundary and scoping decisions.
 */

export { canonicalStringify, deepFreeze, isJsonValue } from "./json-value.ts";
export type { JsonValue } from "./json-value.ts";

export {
  createResolvedResourceEntry,
  createSourceAssetRecord,
  createSourceResourceGraph,
  isResolvedResourceEntry,
  isResolvedResourceState,
  isSourceAssetRecord,
  isSourceResourceGraph,
  RESOLVED_RESOURCE_STATES_LIST,
} from "./source-record.ts";
export type {
  CreateResolvedResourceEntryInput,
  CreateSourceAssetRecordInput,
  CreateSourceResourceGraphInput,
  ResolvedResourceEntry,
  ResolvedResourceState,
  SourceAssetRecord,
  SourceResourceGraph,
} from "./source-record.ts";

export {
  createProfileComposition,
  createRecipe,
  createRecipeOperation,
  isProfileComposition,
  isRecipe,
  isRecipeOperation,
} from "./recipe.ts";
export type {
  CreateProfileCompositionInput,
  CreateRecipeInput,
  CreateRecipeOperationInput,
  ProfileComposition,
  Recipe,
  RecipeOperation,
} from "./recipe.ts";

export { createVariant, isVariant } from "./variant.ts";
export type { CreateVariantInput, Variant } from "./variant.ts";

export { createProjectDiagnostic, isDiagnosticScope, isProjectDiagnostic } from "./project-diagnostic.ts";
export type {
  CreateProjectDiagnosticInput,
  DiagnosticScope,
  ProjectDiagnostic,
} from "./project-diagnostic.ts";

export {
  createProvenanceRecord,
  isProvenanceRecord,
  isProvenanceSubjectRef,
} from "./provenance.ts";
export type {
  CreateProvenanceRecordInput,
  ProvenanceRecord,
  ProvenanceSubjectRef,
} from "./provenance.ts";

export {
  createOutputManifestFileEntry,
  createPreparedOutputManifest,
  isOutputManifestFileEntry,
  isPreparedOutputManifest,
  isValidationResult,
  VALIDATION_RESULTS_LIST,
} from "./output-manifest.ts";
export type {
  CreateOutputManifestFileEntryInput,
  CreatePreparedOutputManifestInput,
  OutputManifestFileEntry,
  PreparedOutputManifest,
  ValidationResult,
} from "./output-manifest.ts";

export {
  checkPrepProjectReferentialIntegrity,
  createPrepProject,
  isPrepProject,
  PREP_PROJECT_SCHEMA_VERSION,
} from "./project.ts";
export type { CreatePrepProjectInput, PrepProject } from "./project.ts";

export { parsePrepProject, serializePrepProject } from "./serialization.ts";
