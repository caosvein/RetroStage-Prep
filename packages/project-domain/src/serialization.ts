/**
 * RSP-3: deterministic serialization / parsing for `PrepProject`.
 *
 * `serializePrepProject` delegates to `canonicalStringify`
 * (json-value.ts) rather than native `JSON.stringify`, so that
 * serializing the same logical project twice — regardless of the order
 * fields were supplied to `createPrepProject`, or of object-key
 * insertion order — always produces byte-identical output (see §17 of
 * the RSP-3 task and json-value.ts's module doc comment for exactly what
 * "canonical" means here).
 *
 * `parsePrepProject` requires an EXACT schema-version match against
 * `PREP_PROJECT_SCHEMA_VERSION` (major.minor.patch all equal) rather
 * than any compatibility-range check: RSP-3 does not define a schema
 * migration or compatibility policy — introducing one is explicitly out
 * of this milestone's scope (see docs/architecture/RSP-3_PREP_CANONICAL_DATA_FOUNDATION.md).
 * A future milestone that needs migration/compatibility behavior can
 * layer it on top of this exact-match primitive.
 *
 * `parsePrepProject` reconstructs the project through
 * `createPrepProject` — the same construction path used for a
 * freshly-authored project — rather than trusting the parsed shape
 * as-is, so a round-tripped project gets the exact same validation,
 * referential-integrity checking, and deep-freezing as one built from
 * scratch.
 */

import { compareSchemaVersions, isSchemaVersion, type PrepProjectId, schemaVersionToString } from "@retrostage-prep/contracts";

import { canonicalStringify, type JsonValue } from "./json-value.ts";
import type { PreparedOutputManifest } from "./output-manifest.ts";
import type { ProjectDiagnostic } from "./project-diagnostic.ts";
import { createPrepProject, isPrepProject, PREP_PROJECT_SCHEMA_VERSION, type PrepProject } from "./project.ts";
import type { ProvenanceRecord } from "./provenance.ts";
import type { Recipe } from "./recipe.ts";
import type { SourceAssetRecord, SourceResourceGraph } from "./source-record.ts";
import type { Variant } from "./variant.ts";

export function serializePrepProject(project: PrepProject): string {
  if (!isPrepProject(project)) {
    throw new TypeError("serializePrepProject: value is not a valid PrepProject.");
  }
  return canonicalStringify(project as unknown as JsonValue);
}

export function parsePrepProject(raw: unknown): PrepProject {
  if (typeof raw !== "object" || raw === null) {
    throw new TypeError("parsePrepProject: input must be a JSON object.");
  }
  const candidate = raw as Record<string, unknown>;

  if (!isSchemaVersion(candidate.schemaVersion)) {
    throw new TypeError("parsePrepProject: schemaVersion is missing or invalid.");
  }
  if (compareSchemaVersions(candidate.schemaVersion, PREP_PROJECT_SCHEMA_VERSION) !== 0) {
    throw new TypeError(
      `parsePrepProject: schemaVersion ${schemaVersionToString(candidate.schemaVersion)} ` +
        `does not exactly match the supported PrepProject schema version ` +
        `${schemaVersionToString(PREP_PROJECT_SCHEMA_VERSION)}.`,
    );
  }
  if (typeof candidate.prepProjectId !== "string" || candidate.prepProjectId.length === 0) {
    throw new TypeError("parsePrepProject: prepProjectId is missing or invalid.");
  }
  if (typeof candidate.name !== "string") {
    throw new TypeError("parsePrepProject: name is missing or invalid.");
  }

  // Each cast bridges `unknown` (from JSON.parse) to this package's typed
  // shapes; `createPrepProject`'s own `isX` guards (see project.ts) do the
  // real structural validation. The `?? []` (rather than passing a
  // `T[] | undefined`-typed value straight through) is required under
  // this repository's `exactOptionalPropertyTypes` setting, which treats
  // an optional property's value type and "the key may be absent"
  // as distinct -- an explicit `undefined` value is not the same as
  // omitting the key.
  return createPrepProject({
    prepProjectId: candidate.prepProjectId as PrepProjectId,
    schemaVersion: candidate.schemaVersion,
    name: candidate.name,
    sourceAssets: (candidate.sourceAssets as readonly SourceAssetRecord[] | undefined) ?? [],
    sourceGraphs: (candidate.sourceGraphs as readonly SourceResourceGraph[] | undefined) ?? [],
    recipes: (candidate.recipes as readonly Recipe[] | undefined) ?? [],
    variants: (candidate.variants as readonly Variant[] | undefined) ?? [],
    diagnostics: (candidate.diagnostics as readonly ProjectDiagnostic[] | undefined) ?? [],
    provenanceRecords: (candidate.provenanceRecords as readonly ProvenanceRecord[] | undefined) ?? [],
    outputs: (candidate.outputs as readonly PreparedOutputManifest[] | undefined) ?? [],
  });
}
