/**
 * `@retrostage-prep/contracts` — public package exports (RSP-1C).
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
