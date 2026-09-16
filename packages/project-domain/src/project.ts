/**
 * RSP-3: canonical PrepProject root model.
 *
 * `PrepProject` is the single canonical aggregate root for this package:
 * a Prep project's source assets, resolved source resource graphs,
 * recipes, variants, diagnostics, provenance references, and prepared
 * output manifests. Each of the seven root collections is a SET of
 * entities (not a meaningfully ordered sequence), so `createPrepProject`
 * canonically sorts each by its entity's ID for deterministic
 * serialization (see json-value.ts) — this is independent of, and does
 * not affect, any collection whose *element* has its own internally
 * meaningful order (e.g. `Recipe.operations`, `SourceResourceGraph.resources`
 * is itself canonically sorted at that entity's own construction time).
 *
 * `createPrepProject` enforces referential integrity across every
 * cross-reference in the aggregate (see `checkPrepProjectReferentialIntegrity`)
 * and throws `TypeError` — listing every violation found, not just the
 * first — if any cross-reference points at an entity that does not exist
 * in this project, or if any collection contains a duplicate ID. This
 * package does NOT validate `ProfileId` references
 * (`ProfileComposition.aestheticProfileRef` etc.): profiles are not part
 * of `PrepProject`'s own canonical data (they are owned by a separate,
 * later milestone), so there is nothing in-project to check them
 * against — RSP-3 intentionally treats them as opaque external
 * references.
 */

import { createSchemaVersion, isSchemaVersion, type PrepProjectId, type SchemaVersion } from "@retrostage-prep/contracts";

import { deepFreeze } from "./json-value.ts";
import { type ProjectDiagnostic, isProjectDiagnostic } from "./project-diagnostic.ts";
import { type PreparedOutputManifest, isPreparedOutputManifest } from "./output-manifest.ts";
import { type ProvenanceRecord, isProvenanceRecord } from "./provenance.ts";
import { type Recipe, isRecipe } from "./recipe.ts";
import { type SourceAssetRecord, type SourceResourceGraph, isSourceAssetRecord, isSourceResourceGraph } from "./source-record.ts";
import { type Variant, isVariant } from "./variant.ts";

function isNonEmptyTrimmedString(value: unknown): value is string {
  return typeof value === "string" && value.length > 0 && value === value.trim();
}

/**
 * The schema version of the `PrepProject` shape defined by this module.
 * Bump the patch/minor/major component (see schema-version.ts's own
 * compatibility semantics — owned by `contracts`, not redefined here)
 * whenever this shape changes.
 */
export const PREP_PROJECT_SCHEMA_VERSION: SchemaVersion = createSchemaVersion(1, 0, 0);

// NOTE: `T` cannot be inferred from `idKey` alone, so every call site must
// supply it explicitly, e.g. `byId<SourceAssetRecord>("sourceAssetId")`.
// Deliberately unconstrained (not `T extends Record<string, unknown>`):
// none of this package's entity interfaces declare a string index
// signature, so that constraint would reject every real call site.
function byId<T>(idKey: keyof T): (a: T, b: T) => number {
  return (a, b) => {
    const av = a[idKey] as unknown as string;
    const bv = b[idKey] as unknown as string;
    return av < bv ? -1 : av > bv ? 1 : 0;
  };
}

function findDuplicateIds(ids: readonly string[]): readonly string[] {
  const seen = new Set<string>();
  const duplicates = new Set<string>();
  for (const id of ids) {
    if (seen.has(id)) {
      duplicates.add(id);
    }
    seen.add(id);
  }
  return [...duplicates];
}

// ---------------------------------------------------------------------------
// PrepProject
// ---------------------------------------------------------------------------

export interface PrepProject {
  readonly prepProjectId: PrepProjectId;
  readonly schemaVersion: SchemaVersion;
  readonly name: string;
  readonly sourceAssets: readonly SourceAssetRecord[];
  readonly sourceGraphs: readonly SourceResourceGraph[];
  readonly recipes: readonly Recipe[];
  readonly variants: readonly Variant[];
  readonly diagnostics: readonly ProjectDiagnostic[];
  readonly provenanceRecords: readonly ProvenanceRecord[];
  readonly outputs: readonly PreparedOutputManifest[];
}

export interface CreatePrepProjectInput {
  readonly prepProjectId: PrepProjectId;
  readonly schemaVersion?: SchemaVersion;
  readonly name: string;
  readonly sourceAssets?: readonly SourceAssetRecord[];
  readonly sourceGraphs?: readonly SourceResourceGraph[];
  readonly recipes?: readonly Recipe[];
  readonly variants?: readonly Variant[];
  readonly diagnostics?: readonly ProjectDiagnostic[];
  readonly provenanceRecords?: readonly ProvenanceRecord[];
  readonly outputs?: readonly PreparedOutputManifest[];
}

export function createPrepProject(input: CreatePrepProjectInput): PrepProject {
  const schemaVersion = input.schemaVersion ?? PREP_PROJECT_SCHEMA_VERSION;
  if (!isSchemaVersion(schemaVersion)) {
    throw new TypeError("PrepProject.schemaVersion must be a valid SchemaVersion.");
  }
  if (!isNonEmptyTrimmedString(input.name)) {
    throw new TypeError("PrepProject.name must be a non-empty string.");
  }

  const sourceAssets = input.sourceAssets ?? [];
  const sourceGraphs = input.sourceGraphs ?? [];
  const recipes = input.recipes ?? [];
  const variants = input.variants ?? [];
  const diagnostics = input.diagnostics ?? [];
  const provenanceRecords = input.provenanceRecords ?? [];
  const outputs = input.outputs ?? [];

  for (const sourceAsset of sourceAssets) {
    if (!isSourceAssetRecord(sourceAsset)) {
      throw new TypeError("PrepProject.sourceAssets must contain only SourceAssetRecord values.");
    }
  }
  for (const sourceGraph of sourceGraphs) {
    if (!isSourceResourceGraph(sourceGraph)) {
      throw new TypeError("PrepProject.sourceGraphs must contain only SourceResourceGraph values.");
    }
  }
  for (const recipe of recipes) {
    if (!isRecipe(recipe)) {
      throw new TypeError("PrepProject.recipes must contain only Recipe values.");
    }
  }
  for (const variant of variants) {
    if (!isVariant(variant)) {
      throw new TypeError("PrepProject.variants must contain only Variant values.");
    }
  }
  for (const diagnostic of diagnostics) {
    if (!isProjectDiagnostic(diagnostic)) {
      throw new TypeError("PrepProject.diagnostics must contain only ProjectDiagnostic values.");
    }
  }
  for (const provenanceRecord of provenanceRecords) {
    if (!isProvenanceRecord(provenanceRecord)) {
      throw new TypeError("PrepProject.provenanceRecords must contain only ProvenanceRecord values.");
    }
  }
  for (const output of outputs) {
    if (!isPreparedOutputManifest(output)) {
      throw new TypeError("PrepProject.outputs must contain only PreparedOutputManifest values.");
    }
  }

  // Canonical ordering: each root collection is a set of entities, sorted
  // by its own ID for deterministic serialization.
  const project: PrepProject = {
    prepProjectId: input.prepProjectId,
    schemaVersion,
    name: input.name,
    sourceAssets: Object.freeze([...sourceAssets].sort(byId<SourceAssetRecord>("sourceAssetId"))),
    sourceGraphs: Object.freeze([...sourceGraphs].sort(byId<SourceResourceGraph>("sourceGraphId"))),
    recipes: Object.freeze([...recipes].sort(byId<Recipe>("recipeId"))),
    variants: Object.freeze([...variants].sort(byId<Variant>("variantId"))),
    diagnostics: Object.freeze([...diagnostics].sort(byId<ProjectDiagnostic>("diagnosticId"))),
    provenanceRecords: Object.freeze(
      [...provenanceRecords].sort(byId<ProvenanceRecord>("provenanceId")),
    ),
    outputs: Object.freeze([...outputs].sort(byId<PreparedOutputManifest>("outputId"))),
  };

  const violations = checkPrepProjectReferentialIntegrity(project);
  if (violations.length > 0) {
    throw new TypeError(
      `PrepProject referential integrity violated:\n - ${violations.join("\n - ")}`,
    );
  }

  return deepFreeze(project);
}

export function isPrepProject(value: unknown): value is PrepProject {
  if (typeof value !== "object" || value === null) {
    return false;
  }
  const candidate = value as Record<string, unknown>;
  if (typeof candidate.prepProjectId !== "string" || !isSchemaVersion(candidate.schemaVersion)) {
    return false;
  }
  if (!isNonEmptyTrimmedString(candidate.name)) {
    return false;
  }
  const collections: ReadonlyArray<[unknown, (v: unknown) => boolean]> = [
    [candidate.sourceAssets, isSourceAssetRecord],
    [candidate.sourceGraphs, isSourceResourceGraph],
    [candidate.recipes, isRecipe],
    [candidate.variants, isVariant],
    [candidate.diagnostics, isProjectDiagnostic],
    [candidate.provenanceRecords, isProvenanceRecord],
    [candidate.outputs, isPreparedOutputManifest],
  ];
  return collections.every(
    ([collection, guard]) => Array.isArray(collection) && collection.every((entry) => guard(entry)),
  );
}

// ---------------------------------------------------------------------------
// Referential integrity
// ---------------------------------------------------------------------------

/**
 * Checks every cross-reference and per-collection ID uniqueness
 * constraint in `project`. Returns a (possibly empty) list of
 * human-readable violation descriptions; an empty array means the
 * project is referentially consistent. Exported as a standalone
 * function (rather than only being reachable via `createPrepProject`) so
 * callers that already hold a `PrepProject`-shaped value obtained by
 * some other means (e.g. deserialization) can re-check integrity
 * independently.
 */
export function checkPrepProjectReferentialIntegrity(project: PrepProject): readonly string[] {
  const violations: string[] = [];

  const sourceAssetIds = new Set(project.sourceAssets.map((a) => a.sourceAssetId));
  const sourceGraphIds = new Set(project.sourceGraphs.map((g) => g.sourceGraphId));
  const sourceGraphsById = new Map(project.sourceGraphs.map((g) => [g.sourceGraphId, g]));
  const recipeIds = new Set(project.recipes.map((r) => r.recipeId));
  const variantIds = new Set(project.variants.map((v) => v.variantId));
  const diagnosticIds = new Set(project.diagnostics.map((d) => d.diagnosticId));
  const outputIds = new Set(project.outputs.map((o) => o.outputId));

  for (const [label, ids] of [
    ["sourceAssets", project.sourceAssets.map((a) => a.sourceAssetId)],
    ["sourceGraphs", project.sourceGraphs.map((g) => g.sourceGraphId)],
    ["recipes", project.recipes.map((r) => r.recipeId)],
    ["variants", project.variants.map((v) => v.variantId)],
    ["diagnostics", project.diagnostics.map((d) => d.diagnosticId)],
    ["provenanceRecords", project.provenanceRecords.map((p) => p.provenanceId)],
    ["outputs", project.outputs.map((o) => o.outputId)],
  ] as const) {
    for (const duplicate of findDuplicateIds(ids)) {
      violations.push(`duplicate id "${duplicate}" in ${label}`);
    }
  }

  for (const sourceGraph of project.sourceGraphs) {
    // RSP-3-CORR1 finding A: sourceGraph.rootResourceId is validated
    // against sourceGraph.resources at graph-construction time
    // (createSourceResourceGraph) and re-checked structurally by
    // isSourceResourceGraph (which every sourceGraphs[] entry has already
    // passed by this point) -- so no separate cross-collection check is
    // needed here for that invariant.
    for (const resource of sourceGraph.resources) {
      if (resource.sourceAssetId !== undefined && !sourceAssetIds.has(resource.sourceAssetId)) {
        violations.push(
          `sourceGraphs[${sourceGraph.sourceGraphId}].resources[${resource.sourceResourceId}].sourceAssetId "${resource.sourceAssetId}" does not reference an existing sourceAssets entry`,
        );
      }
      for (const diagnosticId of resource.diagnosticIds) {
        if (!diagnosticIds.has(diagnosticId)) {
          violations.push(
            `sourceGraphs[${sourceGraph.sourceGraphId}].resources[${resource.sourceResourceId}].diagnosticIds references unknown diagnostic "${diagnosticId}"`,
          );
        }
      }
    }
  }

  // RSP-3-CORR1 finding B: a recipe's own sourceGraphId must reference an
  // existing sourceGraphs entry. RSP-3-CORR2: a recipe's own sourceId must
  // likewise reference an existing sourceAssets entry, and -- since
  // sourceId and sourceGraphId are two independent, caller-supplied
  // references rather than one derived from the other -- they must agree
  // with each other: sourceId must be the sourceAssetId that
  // sourceGraphId's own root resource has actually resolved to. Two
  // individually-valid-but-contradictory references (e.g. a sourceId that
  // names a real source asset, paired with a sourceGraphId whose root
  // resource resolved to a *different* asset) must fail closed rather
  // than being silently repaired.
  const recipesById = new Map(project.recipes.map((r) => [r.recipeId, r]));
  for (const recipe of project.recipes) {
    if (!sourceAssetIds.has(recipe.sourceId)) {
      violations.push(
        `recipes[${recipe.recipeId}].sourceId "${recipe.sourceId}" does not reference an existing sourceAssets entry`,
      );
    }
    if (!sourceGraphIds.has(recipe.sourceGraphId)) {
      violations.push(
        `recipes[${recipe.recipeId}].sourceGraphId "${recipe.sourceGraphId}" does not reference an existing sourceGraphs entry`,
      );
    } else {
      const sourceGraph = sourceGraphsById.get(recipe.sourceGraphId);
      const rootResourceId = sourceGraph?.rootResourceId;
      const rootResource = sourceGraph?.resources.find(
        (resource) => resource.sourceResourceId === rootResourceId,
      );
      if (rootResource === undefined || rootResource.sourceAssetId !== recipe.sourceId) {
        violations.push(
          `recipes[${recipe.recipeId}].sourceId "${recipe.sourceId}" does not match ` +
            `sourceGraphs[${recipe.sourceGraphId}]'s root resource sourceAssetId ` +
            `"${rootResource?.sourceAssetId}" -- a recipe's declared source and source graph must agree`,
        );
      }
    }
  }

  for (const variant of project.variants) {
    if (!sourceAssetIds.has(variant.sourceId)) {
      violations.push(
        `variants[${variant.variantId}].sourceId "${variant.sourceId}" does not reference an existing sourceAssets entry`,
      );
    }
    if (!sourceGraphIds.has(variant.sourceGraphId)) {
      violations.push(
        `variants[${variant.variantId}].sourceGraphId "${variant.sourceGraphId}" does not reference an existing sourceGraphs entry`,
      );
    }
    if (!recipeIds.has(variant.recipeId)) {
      violations.push(
        `variants[${variant.variantId}].recipeId "${variant.recipeId}" does not reference an existing recipes entry`,
      );
    } else {
      // RSP-3-CORR1 finding C, extended by RSP-3-CORR2: do not validate
      // variant.sourceId/sourceGraphId and variant.recipeId only
      // independently -- a variant whose recipe targets a DIFFERENT
      // source, or was resolved against a DIFFERENT source graph, than
      // the one the variant itself binds is a logically contradictory
      // (not merely individually-invalid) canonical state, and must fail
      // closed even though every ID individually exists in the project.
      // (Recipe.sourceId/sourceGraphId's own agreement with its declared
      // source graph's root resource is separately enforced above, in the
      // recipes loop -- so a variant that agrees with its recipe
      // transitively agrees with that relationship too.)
      const boundRecipe = recipesById.get(variant.recipeId);
      if (boundRecipe !== undefined) {
        if (boundRecipe.sourceId !== variant.sourceId) {
          violations.push(
            `variants[${variant.variantId}].sourceId "${variant.sourceId}" does not match ` +
              `recipes[${variant.recipeId}].sourceId "${boundRecipe.sourceId}" -- ` +
              `a variant's recipe must target the same source the variant binds`,
          );
        }
        if (boundRecipe.sourceGraphId !== variant.sourceGraphId) {
          violations.push(
            `variants[${variant.variantId}].sourceGraphId "${variant.sourceGraphId}" does not match ` +
              `recipes[${variant.recipeId}].sourceGraphId "${boundRecipe.sourceGraphId}" -- ` +
              `a variant's recipe must have been resolved against the same source graph the variant binds`,
          );
        }
      }
    }
    if (variant.outputId !== undefined && !outputIds.has(variant.outputId)) {
      violations.push(
        `variants[${variant.variantId}].outputId "${variant.outputId}" does not reference an existing outputs entry`,
      );
    }
  }

  for (const diagnostic of project.diagnostics) {
    const scope = diagnostic.scope;
    if (scope.sourceAssetId !== undefined && !sourceAssetIds.has(scope.sourceAssetId)) {
      violations.push(
        `diagnostics[${diagnostic.diagnosticId}].scope.sourceAssetId "${scope.sourceAssetId}" does not reference an existing sourceAssets entry`,
      );
    }
    if (scope.sourceGraphId !== undefined && !sourceGraphIds.has(scope.sourceGraphId)) {
      violations.push(
        `diagnostics[${diagnostic.diagnosticId}].scope.sourceGraphId "${scope.sourceGraphId}" does not reference an existing sourceGraphs entry`,
      );
    }
    if (scope.recipeId !== undefined && !recipeIds.has(scope.recipeId)) {
      violations.push(
        `diagnostics[${diagnostic.diagnosticId}].scope.recipeId "${scope.recipeId}" does not reference an existing recipes entry`,
      );
    }
    if (scope.variantId !== undefined && !variantIds.has(scope.variantId)) {
      violations.push(
        `diagnostics[${diagnostic.diagnosticId}].scope.variantId "${scope.variantId}" does not reference an existing variants entry`,
      );
    }
    if (scope.outputId !== undefined && !outputIds.has(scope.outputId)) {
      violations.push(
        `diagnostics[${diagnostic.diagnosticId}].scope.outputId "${scope.outputId}" does not reference an existing outputs entry`,
      );
    }
  }

  for (const provenanceRecord of project.provenanceRecords) {
    const subjectRef = provenanceRecord.subjectRef;
    if (subjectRef.kind === "SOURCE_ASSET" && !sourceAssetIds.has(subjectRef.sourceAssetId)) {
      violations.push(
        `provenanceRecords[${provenanceRecord.provenanceId}].subjectRef references unknown source asset "${subjectRef.sourceAssetId}"`,
      );
    }
    if (subjectRef.kind === "SOURCE_GRAPH" && !sourceGraphIds.has(subjectRef.sourceGraphId)) {
      violations.push(
        `provenanceRecords[${provenanceRecord.provenanceId}].subjectRef references unknown source graph "${subjectRef.sourceGraphId}"`,
      );
    }
    if (subjectRef.kind === "OUTPUT" && !outputIds.has(subjectRef.outputId)) {
      violations.push(
        `provenanceRecords[${provenanceRecord.provenanceId}].subjectRef references unknown output "${subjectRef.outputId}"`,
      );
    }
  }

  for (const output of project.outputs) {
    if (!sourceGraphIds.has(output.sourceGraphId)) {
      violations.push(
        `outputs[${output.outputId}].sourceGraphId "${output.sourceGraphId}" does not reference an existing sourceGraphs entry`,
      );
    }
    if (!recipeIds.has(output.recipeId)) {
      violations.push(
        `outputs[${output.outputId}].recipeId "${output.recipeId}" does not reference an existing recipes entry`,
      );
    }
    for (const diagnosticId of output.diagnosticIds) {
      if (!diagnosticIds.has(diagnosticId)) {
        violations.push(
          `outputs[${output.outputId}].diagnosticIds references unknown diagnostic "${diagnosticId}"`,
        );
      }
    }
  }

  return violations;
}
