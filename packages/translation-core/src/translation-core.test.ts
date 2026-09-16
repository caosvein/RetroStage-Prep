import assert from "node:assert/strict";
import { test } from "node:test";

import {
  createDiagnosticId,
  createProfileId,
  createRecipeId,
  createRecipeOperationId,
  createSchemaVersion,
  createSourceAssetId,
  createSourceGraphId,
  createSourceResourceId,
} from "@retrostage-prep/contracts";
import {
  createProfileComposition,
  createRecipe,
  createRecipeOperation,
  createResolvedResourceEntry,
  createSourceResourceGraph,
  type Recipe,
  type SourceResourceGraph,
} from "@retrostage-prep/project-domain";

import {
  adviseSourceReconciliation,
  classifyRecipeOperation,
  classifyRecipeOperations,
  computeContentSelectionIdentity,
  computeIdentityHash,
  computeRecipeHash,
  computeSourceGraphHash,
  createLogicalContentSelector,
  createOperationClassificationRegistry,
  evaluateSourceFreshness,
  extractIdentityHashFormatTag,
  findReferenceRelocationCandidates,
  isLogicalContentSelector,
  resolveRecipe,
  UnclassifiedOperationTypeError,
} from "./index.ts";

// ---------------------------------------------------------------------------
// Fixtures
// ---------------------------------------------------------------------------

const sourceGraphId = createSourceGraphId("graph-chair-1");
const sourceAssetIdChair = createSourceAssetId("asset-chair-gltf");
const sourceAssetIdAlbedo = createSourceAssetId("asset-chair-albedo");
const sourceResourceIdRoot = createSourceResourceId("res-root-chair");
const sourceResourceIdAlbedo = createSourceResourceId("res-albedo");

function buildGraph(albedoContentHash: string, rootContentHash = "sha256:root-aaa"): SourceResourceGraph {
  return createSourceResourceGraph({
    sourceGraphId,
    rootResourceId: sourceResourceIdRoot,
    resources: [
      createResolvedResourceEntry({
        sourceResourceId: sourceResourceIdRoot,
        referencePath: "chair.gltf",
        state: "RESOLVED",
        sourceAssetId: sourceAssetIdChair,
        contentHash: rootContentHash,
      }),
      createResolvedResourceEntry({
        sourceResourceId: sourceResourceIdAlbedo,
        referencePath: "albedo.png",
        state: "RESOLVED",
        sourceAssetId: sourceAssetIdAlbedo,
        contentHash: albedoContentHash,
      }),
    ],
  });
}

const baseGraph = buildGraph("sha256:albedo-v1");
const baseSourceGraphHash = computeSourceGraphHash(baseGraph);
const baseContentSelectionIdentity = computeContentSelectionIdentity(baseSourceGraphHash, {
  kind: "WHOLE_SOURCE",
});

const recipeId = createRecipeId("recipe-brutalist-1");
const opIdSimplify = createRecipeOperationId("op-simplify");
const opIdPreview = createRecipeOperationId("op-preview-ao");
const opIdSuggestion = createRecipeOperationId("op-suggest-lod");

function buildRecipe(overrides: { readonly name?: string; readonly simplifyRatio?: number } = {}): Recipe {
  return createRecipe({
    recipeId,
    schemaVersion: createSchemaVersion(1, 0, 0),
    name: overrides.name ?? "Brutalist PSX Raw",
    sourceId: sourceAssetIdChair,
    sourceGraphId,
    profileComposition: createProfileComposition({
      aestheticProfileRef: createProfileId("rsp.aesthetic.brutalist-psx-raw"),
      genrePolicyRefs: [],
    }),
    operations: [
      createRecipeOperation({
        operationId: opIdSimplify,
        operationType: "SimplifyMesh",
        enabled: true,
        parameters: { ratio: overrides.simplifyRatio ?? 0.5 },
      }),
      createRecipeOperation({
        operationId: opIdPreview,
        operationType: "PreviewAmbientOcclusion",
        enabled: true,
        parameters: {},
      }),
      createRecipeOperation({
        operationId: opIdSuggestion,
        operationType: "SuggestLodGeneration",
        enabled: true,
        parameters: {},
      }),
    ],
  });
}

const baseRecipe = buildRecipe();

const classificationRegistry = createOperationClassificationRegistry([
  ["SimplifyMesh", "BAKED_ASSET_OPERATION"],
  ["RegenerateTangents", "BAKED_ASSET_OPERATION"],
  ["PreviewAmbientOcclusion", "PREVIEW_ONLY"],
  ["SuggestLodGeneration", "DOWNSTREAM_SUGGESTION"],
]);

// ---------------------------------------------------------------------------
// hashing.ts -- shared foundation
// ---------------------------------------------------------------------------

void test("RSP-4 computeIdentityHash: deterministic for equal material, differs for different material", () => {
  const a = computeIdentityHash("test.tag.v1", { x: 1, y: 2 });
  const b = computeIdentityHash("test.tag.v1", { y: 2, x: 1 });
  const c = computeIdentityHash("test.tag.v1", { x: 1, y: 3 });
  assert.equal(a, b, "key order must not affect the hash (canonical serialization)");
  assert.notEqual(a, c, "different material must produce a different hash");
});

void test("RSP-4 computeIdentityHash: embeds an explicit format/version prefix", () => {
  const hash = computeIdentityHash("rsp4.example.v1", { a: 1 });
  assert.equal(extractIdentityHashFormatTag(hash), "rsp4.example.v1");
  assert.match(hash, /^rsp4\.example\.v1:[0-9a-f]{64}$/);
});

void test("RSP-4 computeIdentityHash: rejects invalid JsonValue material", () => {
  assert.throws(() => computeIdentityHash("test.tag.v1", undefined as never), TypeError);
});

// ---------------------------------------------------------------------------
// source-graph-identity.ts
// ---------------------------------------------------------------------------

void test("RSP-4 SourceGraphHash: same resolved content, different resources array order -> same hash", () => {
  const graphA = buildGraph("sha256:albedo-v1");
  const graphB = createSourceResourceGraph({
    sourceGraphId,
    rootResourceId: sourceResourceIdRoot,
    resources: [...graphA.resources].reverse(),
  });
  assert.equal(computeSourceGraphHash(graphA), computeSourceGraphHash(graphB));
});

void test("RSP-4 SourceGraphHash: changing a non-root dependency's content changes the hash (albedo.png example)", () => {
  const before = computeSourceGraphHash(buildGraph("sha256:albedo-v1"));
  const after = computeSourceGraphHash(buildGraph("sha256:albedo-v2"));
  assert.notEqual(before, after);
});

void test("RSP-4 SourceGraphHash: changing the root resource's own content changes the hash", () => {
  const before = computeSourceGraphHash(buildGraph("sha256:albedo-v1", "sha256:root-aaa"));
  const after = computeSourceGraphHash(buildGraph("sha256:albedo-v1", "sha256:root-bbb"));
  assert.notEqual(before, after);
});

void test("RSP-4 SourceGraphHash: a diagnostic-only change does not affect the hash", () => {
  const withoutDiagnostic = buildGraph("sha256:albedo-v1");
  const withDiagnostic = createSourceResourceGraph({
    sourceGraphId,
    rootResourceId: sourceResourceIdRoot,
    resources: withoutDiagnostic.resources.map((resource) =>
      resource.sourceResourceId === sourceResourceIdAlbedo
        ? createResolvedResourceEntry({
            sourceResourceId: resource.sourceResourceId,
            referencePath: resource.referencePath,
            state: resource.state,
            ...(resource.sourceAssetId !== undefined ? { sourceAssetId: resource.sourceAssetId } : {}),
            ...(resource.contentHash !== undefined ? { contentHash: resource.contentHash } : {}),
            diagnosticIds: [createDiagnosticId("diag-informational-1")],
          })
        : resource,
    ),
  });
  assert.equal(computeSourceGraphHash(withoutDiagnostic), computeSourceGraphHash(withDiagnostic));
});

void test("RSP-4 SourceGraphHash: a relink to a different SourceAssetId with byte-identical content keeps the same hash", () => {
  const original = buildGraph("sha256:albedo-v1");
  const relinkedAssetId = createSourceAssetId("asset-chair-albedo-relinked");
  const relinked = createSourceResourceGraph({
    sourceGraphId,
    rootResourceId: sourceResourceIdRoot,
    resources: original.resources.map((resource) =>
      resource.sourceResourceId === sourceResourceIdAlbedo
        ? createResolvedResourceEntry({
            sourceResourceId: resource.sourceResourceId,
            referencePath: resource.referencePath,
            state: resource.state,
            sourceAssetId: relinkedAssetId,
            ...(resource.contentHash !== undefined ? { contentHash: resource.contentHash } : {}),
            diagnosticIds: resource.diagnosticIds,
          })
        : resource,
    ),
  });
  assert.equal(
    computeSourceGraphHash(original),
    computeSourceGraphHash(relinked),
    "SourceAssetId binding must not participate in graph-content identity (relink recognition depends on this)",
  );
});

void test("RSP-4 CORR1 SourceGraphHash: the same semantic graph with entirely different opaque sourceResourceId/rootResourceId values -> same hash", () => {
  const original = buildGraph("sha256:albedo-v1");
  const altRootId = createSourceResourceId("res-root-chair-ALT-RESOLVE");
  const altAlbedoId = createSourceResourceId("res-albedo-ALT-RESOLVE");
  const reResolved = createSourceResourceGraph({
    sourceGraphId,
    rootResourceId: altRootId,
    resources: [
      createResolvedResourceEntry({
        sourceResourceId: altRootId,
        referencePath: "chair.gltf",
        state: "RESOLVED",
        sourceAssetId: sourceAssetIdChair,
        contentHash: "sha256:root-aaa",
      }),
      createResolvedResourceEntry({
        sourceResourceId: altAlbedoId,
        referencePath: "albedo.png",
        state: "RESOLVED",
        sourceAssetId: sourceAssetIdAlbedo,
        contentHash: "sha256:albedo-v1",
      }),
    ],
  });
  assert.notEqual(
    original.rootResourceId,
    reResolved.rootResourceId,
    "sanity check: the two graphs really do carry different opaque record IDs",
  );
  assert.equal(
    computeSourceGraphHash(original),
    computeSourceGraphHash(reResolved),
    "opaque sourceResourceId/rootResourceId values must never participate -- a fresh resolve of byte-identical content is not guaranteed to reassign the same opaque IDs",
  );
});

void test("RSP-4 CORR1 SourceGraphHash: a physical relocation of only the root's own referencePath -> same hash", () => {
  const original = buildGraph("sha256:albedo-v1");
  const relocatedRoot = createSourceResourceGraph({
    sourceGraphId,
    rootResourceId: sourceResourceIdRoot,
    resources: original.resources.map((resource) =>
      resource.sourceResourceId === sourceResourceIdRoot
        ? createResolvedResourceEntry({
            sourceResourceId: resource.sourceResourceId,
            referencePath: "D:/relocated/elsewhere/chair-renamed.gltf",
            state: resource.state,
            ...(resource.sourceAssetId !== undefined ? { sourceAssetId: resource.sourceAssetId } : {}),
            ...(resource.contentHash !== undefined ? { contentHash: resource.contentHash } : {}),
            diagnosticIds: resource.diagnosticIds,
          })
        : resource,
    ),
  });
  assert.equal(
    computeSourceGraphHash(original),
    computeSourceGraphHash(relocatedRoot),
    "the root's own referencePath is physical/discovery-location evidence, not graph-relationship identity -- an otherwise-identical relocated graph must remain hash-equal",
  );
});

void test("RSP-4 CORR1 SourceGraphHash: a non-root resource's referencePath (graph-internal relationship/URI) changing -> different hash", () => {
  const original = buildGraph("sha256:albedo-v1");
  const rewiredReference = createSourceResourceGraph({
    sourceGraphId,
    rootResourceId: sourceResourceIdRoot,
    resources: original.resources.map((resource) =>
      resource.sourceResourceId === sourceResourceIdAlbedo
        ? createResolvedResourceEntry({
            sourceResourceId: resource.sourceResourceId,
            referencePath: "textures/albedo_alt.png",
            state: resource.state,
            ...(resource.sourceAssetId !== undefined ? { sourceAssetId: resource.sourceAssetId } : {}),
            ...(resource.contentHash !== undefined ? { contentHash: resource.contentHash } : {}),
            diagnosticIds: resource.diagnosticIds,
          })
        : resource,
    ),
  });
  assert.notEqual(
    computeSourceGraphHash(original),
    computeSourceGraphHash(rewiredReference),
    "a non-root entry's referencePath is genuine graph-relationship identity (documented expected result: it participates)",
  );
});

// ---------------------------------------------------------------------------
// content-selection.ts
// ---------------------------------------------------------------------------

void test("RSP-4 ContentSelectionIdentity: same graph + same selector -> same identity", () => {
  const graphHash = computeSourceGraphHash(baseGraph);
  const a = computeContentSelectionIdentity(graphHash, { kind: "ITEM", contentClass: "mesh", contentId: "body" });
  const b = computeContentSelectionIdentity(graphHash, { kind: "ITEM", contentClass: "mesh", contentId: "body" });
  assert.equal(a, b);
});

void test("RSP-4 ContentSelectionIdentity: same selector against a different SourceGraphHash -> different identity", () => {
  const hashA = computeSourceGraphHash(buildGraph("sha256:albedo-v1"));
  const hashB = computeSourceGraphHash(buildGraph("sha256:albedo-v2"));
  const selector = { kind: "WHOLE_SOURCE" } as const;
  assert.notEqual(computeContentSelectionIdentity(hashA, selector), computeContentSelectionIdentity(hashB, selector));
});

void test("RSP-4 ContentSelectionIdentity: whole-source vs item vs group selectors all differ", () => {
  const graphHash = computeSourceGraphHash(baseGraph);
  const whole = computeContentSelectionIdentity(graphHash, { kind: "WHOLE_SOURCE" });
  const item = computeContentSelectionIdentity(graphHash, { kind: "ITEM", contentClass: "mesh", contentId: "body" });
  const group = computeContentSelectionIdentity(graphHash, {
    kind: "GROUP",
    contentClass: "material",
    contentIds: ["mat-a", "mat-b"],
  });
  assert.notEqual(whole, item);
  assert.notEqual(whole, group);
  assert.notEqual(item, group);
});

void test("RSP-4 ContentSelectionIdentity: GROUP contentIds order does not affect identity (unordered set)", () => {
  const graphHash = computeSourceGraphHash(baseGraph);
  const a = computeContentSelectionIdentity(graphHash, {
    kind: "GROUP",
    contentClass: "material",
    contentIds: ["mat-a", "mat-b", "mat-c"],
  });
  const b = computeContentSelectionIdentity(graphHash, {
    kind: "GROUP",
    contentClass: "material",
    contentIds: ["mat-c", "mat-a", "mat-b"],
  });
  assert.equal(a, b);
});

void test("RSP-4 LogicalContentSelector: rejects an empty/duplicate GROUP and unknown kind", () => {
  assert.throws(() => createLogicalContentSelector({ kind: "GROUP", contentClass: "mesh", contentIds: [] }), TypeError);
  assert.throws(
    () => createLogicalContentSelector({ kind: "GROUP", contentClass: "mesh", contentIds: ["a", "a"] }),
    TypeError,
  );
  assert.equal(isLogicalContentSelector({ kind: "SOMETHING_ELSE" }), false);
});

// ---------------------------------------------------------------------------
// operation-classification.ts
// ---------------------------------------------------------------------------

void test("RSP-4 operation classification: classifies registered operation types into all three semantic classes", () => {
  const classified = classifyRecipeOperations(baseRecipe.operations, classificationRegistry);
  assert.deepEqual(
    classified.map((entry) => entry.semanticClass),
    ["BAKED_ASSET_OPERATION", "PREVIEW_ONLY", "DOWNSTREAM_SUGGESTION"],
  );
});

void test("RSP-4 operation classification: an unregistered operationType fails closed", () => {
  const unknownOperation = createRecipeOperation({
    operationId: createRecipeOperationId("op-unknown"),
    operationType: "SomeFutureOperation",
    enabled: true,
    parameters: {},
  });
  assert.throws(
    () => classifyRecipeOperation(unknownOperation, classificationRegistry),
    UnclassifiedOperationTypeError,
  );
});

// ---------------------------------------------------------------------------
// recipe-identity.ts
// ---------------------------------------------------------------------------

void test("RSP-4 RecipeHash: same semantic recipe content resolved against the same source (rebuilt independently) -> same hash", () => {
  const recipeA = buildRecipe();
  const recipeB = buildRecipe();
  const classifiedA = classifyRecipeOperations(recipeA.operations, classificationRegistry);
  const classifiedB = classifyRecipeOperations(recipeB.operations, classificationRegistry);
  assert.equal(
    computeRecipeHash(recipeA, classifiedA, baseSourceGraphHash, baseContentSelectionIdentity),
    computeRecipeHash(recipeB, classifiedB, baseSourceGraphHash, baseContentSelectionIdentity),
  );
});

void test("RSP-4 RecipeHash: an operation parameter change changes the hash", () => {
  const recipeA = buildRecipe({ simplifyRatio: 0.5 });
  const recipeB = buildRecipe({ simplifyRatio: 0.75 });
  const classifiedA = classifyRecipeOperations(recipeA.operations, classificationRegistry);
  const classifiedB = classifyRecipeOperations(recipeB.operations, classificationRegistry);
  assert.notEqual(
    computeRecipeHash(recipeA, classifiedA, baseSourceGraphHash, baseContentSelectionIdentity),
    computeRecipeHash(recipeB, classifiedB, baseSourceGraphHash, baseContentSelectionIdentity),
  );
});

void test("RSP-4 RecipeHash: an operation order change changes the hash", () => {
  const classifiedA = classifyRecipeOperations(baseRecipe.operations, classificationRegistry);
  const reorderedRecipe = createRecipe({
    recipeId,
    schemaVersion: baseRecipe.schemaVersion,
    name: baseRecipe.name,
    sourceId: baseRecipe.sourceId,
    sourceGraphId: baseRecipe.sourceGraphId,
    profileComposition: baseRecipe.profileComposition,
    operations: [...baseRecipe.operations].reverse(),
  });
  const classifiedReordered = classifyRecipeOperations(reorderedRecipe.operations, classificationRegistry);
  assert.notEqual(
    computeRecipeHash(baseRecipe, classifiedA, baseSourceGraphHash, baseContentSelectionIdentity),
    computeRecipeHash(reorderedRecipe, classifiedReordered, baseSourceGraphHash, baseContentSelectionIdentity),
  );
});

void test("RSP-4 RecipeHash: a display-name-only change does not change the hash", () => {
  const recipeA = buildRecipe({ name: "Brutalist PSX Raw" });
  const recipeB = buildRecipe({ name: "My Renamed Variant" });
  const classifiedA = classifyRecipeOperations(recipeA.operations, classificationRegistry);
  const classifiedB = classifyRecipeOperations(recipeB.operations, classificationRegistry);
  assert.equal(
    computeRecipeHash(recipeA, classifiedA, baseSourceGraphHash, baseContentSelectionIdentity),
    computeRecipeHash(recipeB, classifiedB, baseSourceGraphHash, baseContentSelectionIdentity),
  );
});

void test("RSP-4 RecipeHash: differs from RecipeId and RecipeOperationId (two differently-recordId'd, semantically-equal recipes share one RecipeHash)", () => {
  const recipeA = createRecipe({
    recipeId: createRecipeId("recipe-copy-a"),
    schemaVersion: baseRecipe.schemaVersion,
    name: baseRecipe.name,
    sourceId: baseRecipe.sourceId,
    sourceGraphId: baseRecipe.sourceGraphId,
    profileComposition: baseRecipe.profileComposition,
    operations: baseRecipe.operations,
  });
  // recipeB additionally carries entirely different RecipeOperationId
  // values for the same semantic operations, proving operationId -- not
  // just recipeId -- is excluded from the material too.
  const recipeB = createRecipe({
    recipeId: createRecipeId("recipe-copy-b"),
    schemaVersion: baseRecipe.schemaVersion,
    name: baseRecipe.name,
    sourceId: baseRecipe.sourceId,
    sourceGraphId: baseRecipe.sourceGraphId,
    profileComposition: baseRecipe.profileComposition,
    operations: baseRecipe.operations.map((operation, index) =>
      createRecipeOperation({
        operationId: createRecipeOperationId(`op-copy-b-${String(index)}`),
        operationType: operation.operationType,
        enabled: operation.enabled,
        parameters: operation.parameters,
      }),
    ),
  });
  const classifiedA = classifyRecipeOperations(recipeA.operations, classificationRegistry);
  const classifiedB = classifyRecipeOperations(recipeB.operations, classificationRegistry);
  assert.notEqual(recipeA.recipeId, recipeB.recipeId);
  assert.notEqual(recipeA.operations[0]?.operationId, recipeB.operations[0]?.operationId);
  assert.equal(
    computeRecipeHash(recipeA, classifiedA, baseSourceGraphHash, baseContentSelectionIdentity),
    computeRecipeHash(recipeB, classifiedB, baseSourceGraphHash, baseContentSelectionIdentity),
  );
});

void test("RSP-4 CORR1 RecipeHash: a different SourceGraphHash (same canonical recipe) -> different RecipeHash", () => {
  const classified = classifyRecipeOperations(baseRecipe.operations, classificationRegistry);
  const graphHashA = computeSourceGraphHash(buildGraph("sha256:albedo-v1"));
  const graphHashB = computeSourceGraphHash(buildGraph("sha256:albedo-v2"));
  const selectionA = computeContentSelectionIdentity(graphHashA, { kind: "WHOLE_SOURCE" });
  const selectionB = computeContentSelectionIdentity(graphHashB, { kind: "WHOLE_SOURCE" });
  assert.notEqual(
    computeRecipeHash(baseRecipe, classified, graphHashA, selectionA),
    computeRecipeHash(baseRecipe, classified, graphHashB, selectionB),
    "the exact same canonical recipe resolved against materially different resolved content must not share one RecipeHash",
  );
});

void test("RSP-4 CORR1 RecipeHash: a different ContentSelectionIdentity against the SAME SourceGraphHash -> different RecipeHash", () => {
  const classified = classifyRecipeOperations(baseRecipe.operations, classificationRegistry);
  const wholeSource = computeContentSelectionIdentity(baseSourceGraphHash, { kind: "WHOLE_SOURCE" });
  const oneMesh = computeContentSelectionIdentity(baseSourceGraphHash, {
    kind: "ITEM",
    contentClass: "mesh",
    contentId: "body",
  });
  assert.notEqual(
    computeRecipeHash(baseRecipe, classified, baseSourceGraphHash, wholeSource),
    computeRecipeHash(baseRecipe, classified, baseSourceGraphHash, oneMesh),
    "targeting a different logical content selection within the same resolved source must change RecipeHash",
  );
});

void test("RSP-4 CORR1 RecipeHash: assetClass cannot participate -- canonical Recipe carries no assetClass field for computeRecipeHash/resolveRecipe to read", () => {
  // assetClass lives on SourceAssetRecord (project-domain/src/source-record.ts),
  // never on Recipe, and neither computeRecipeHash nor its only production
  // caller (resolveRecipe) is ever given a SourceAssetRecord. This is the
  // documented, current, correct identity result (see recipe-identity.ts's
  // doc comment): assetClass structurally cannot be part of the material.
  assert.equal(Object.prototype.hasOwnProperty.call(baseRecipe, "assetClass"), false);
});

// ---------------------------------------------------------------------------
// resolved-recipe.ts
// ---------------------------------------------------------------------------

void test("RSP-4 resolveRecipe: builds a fully-bound, immutable ResolvedRecipe", () => {
  const resolved = resolveRecipe({
    recipe: baseRecipe,
    sourceGraph: baseGraph,
    contentSelector: { kind: "WHOLE_SOURCE" },
    operationClassificationRegistry: classificationRegistry,
  });
  assert.equal(resolved.recipeId, baseRecipe.recipeId);
  assert.equal(resolved.sourceId, baseRecipe.sourceId);
  assert.equal(resolved.sourceGraphId, baseRecipe.sourceGraphId);
  assert.equal(resolved.sourceGraphHash, computeSourceGraphHash(baseGraph));
  assert.equal(
    resolved.recipeHash,
    computeRecipeHash(
      baseRecipe,
      classifyRecipeOperations(baseRecipe.operations, classificationRegistry),
      resolved.sourceGraphHash,
      resolved.contentSelectionIdentity,
    ),
    "resolveRecipe must compute recipeHash from the SAME sourceGraphHash/contentSelectionIdentity it resolves",
  );
  assert.equal(resolved.operations.length, 3);
  assert.deepEqual(
    resolved.operations.map((op) => op.semanticClass),
    ["BAKED_ASSET_OPERATION", "PREVIEW_ONLY", "DOWNSTREAM_SUGGESTION"],
  );
  assert.throws(() => {
    (resolved.operations as unknown[]).push({});
  });
});

void test("RSP-4 resolveRecipe: rejects a sourceGraph whose sourceGraphId does not match the recipe's binding", () => {
  const mismatchedGraph = createSourceResourceGraph({
    sourceGraphId: createSourceGraphId("graph-other"),
    rootResourceId: sourceResourceIdRoot,
    resources: baseGraph.resources,
  });
  assert.throws(
    () =>
      resolveRecipe({
        recipe: baseRecipe,
        sourceGraph: mismatchedGraph,
        contentSelector: { kind: "WHOLE_SOURCE" },
        operationClassificationRegistry: classificationRegistry,
      }),
    TypeError,
  );
});

void test("RSP-4 CORR1 resolveRecipe: re-resolving the SAME canonical recipe after the tracked source's content changed produces a different recipeHash", () => {
  const editedGraph = buildGraph("sha256:albedo-v2");
  const resolvedBefore = resolveRecipe({
    recipe: baseRecipe,
    sourceGraph: baseGraph,
    contentSelector: { kind: "WHOLE_SOURCE" },
    operationClassificationRegistry: classificationRegistry,
  });
  const resolvedAfter = resolveRecipe({
    recipe: baseRecipe,
    sourceGraph: editedGraph,
    contentSelector: { kind: "WHOLE_SOURCE" },
    operationClassificationRegistry: classificationRegistry,
  });
  assert.notEqual(resolvedBefore.sourceGraphHash, resolvedAfter.sourceGraphHash);
  assert.notEqual(
    resolvedBefore.recipeHash,
    resolvedAfter.recipeHash,
    "CORR1: RecipeHash must change when the resolved source content it was resolved against changes, even though recipe.sourceGraphId (the stable pointer) did not",
  );
});

// ---------------------------------------------------------------------------
// source-freshness.ts
// ---------------------------------------------------------------------------

void test("RSP-4 source freshness: unchanged content -> CURRENT", () => {
  const hash = computeSourceGraphHash(baseGraph);
  const result = evaluateSourceFreshness({ sourceGraphHash: hash }, baseGraph, hash);
  assert.deepEqual(result, { status: "CURRENT" });
});

void test("RSP-4 source freshness: root content change -> STALE with CONTENT_CHANGED + RESOURCE_GRAPH_CHANGED", () => {
  const previousGraph = buildGraph("sha256:albedo-v1", "sha256:root-aaa");
  const previousHash = computeSourceGraphHash(previousGraph);
  const currentGraph = buildGraph("sha256:albedo-v1", "sha256:root-bbb");
  const currentHash = computeSourceGraphHash(currentGraph);
  const result = evaluateSourceFreshness({ sourceGraphHash: previousHash }, currentGraph, currentHash);
  assert.equal(result.status, "STALE");
  if (result.status === "STALE") {
    assert.ok(result.reasons.includes("CONTENT_CHANGED"));
    assert.ok(result.reasons.includes("RESOURCE_GRAPH_CHANGED"));
  }
});

void test("RSP-4 source freshness: tracked selection becomes SELECTION_STALE when the graph changes", () => {
  const previousHash = computeSourceGraphHash(buildGraph("sha256:albedo-v1"));
  const currentGraph = buildGraph("sha256:albedo-v2");
  const currentHash = computeSourceGraphHash(currentGraph);
  const result = evaluateSourceFreshness(
    { sourceGraphHash: previousHash, hadContentSelection: true },
    currentGraph,
    currentHash,
  );
  assert.equal(result.status, "STALE");
  if (result.status === "STALE") {
    assert.ok(result.reasons.includes("SELECTION_STALE"));
  }
});

void test("RSP-4 source freshness: root resource MISSING is reported explicitly", () => {
  const previousHash = computeSourceGraphHash(buildGraph("sha256:albedo-v1"));
  const missingGraph = createSourceResourceGraph({
    sourceGraphId,
    rootResourceId: sourceResourceIdRoot,
    resources: [
      createResolvedResourceEntry({
        sourceResourceId: sourceResourceIdRoot,
        referencePath: "chair.gltf",
        state: "MISSING",
        diagnosticIds: [],
      }),
      ...baseGraph.resources.filter((r) => r.sourceResourceId !== sourceResourceIdRoot),
    ],
  });
  const currentHash = computeSourceGraphHash(missingGraph);
  const result = evaluateSourceFreshness({ sourceGraphHash: previousHash }, missingGraph, currentHash);
  assert.equal(result.status, "STALE");
  if (result.status === "STALE") {
    assert.ok(result.reasons.includes("RESOURCE_MISSING"));
  }
});

void test("RSP-4 source freshness: relocation candidates are found by hash equality, never auto-applied", () => {
  const previousHash = computeSourceGraphHash(buildGraph("sha256:albedo-v1"));
  const candidates = findReferenceRelocationCandidates(previousHash, [
    { referencePath: "new-location/chair.gltf", sourceGraphHash: computeSourceGraphHash(buildGraph("sha256:albedo-v1")) },
    { referencePath: "unrelated/other.gltf", sourceGraphHash: computeSourceGraphHash(buildGraph("sha256:albedo-v2")) },
  ]);
  assert.equal(candidates.length, 1);
  assert.equal(candidates[0]?.referencePath, "new-location/chair.gltf");

  const staleResult = evaluateSourceFreshness(
    { sourceGraphHash: previousHash },
    buildGraph("sha256:albedo-v2"),
    computeSourceGraphHash(buildGraph("sha256:albedo-v2")),
  );
  const advice = adviseSourceReconciliation(staleResult, candidates);
  assert.equal(advice.kind, "RELOCATION_CANDIDATE_AVAILABLE");

  const noneAdvice = adviseSourceReconciliation({ status: "CURRENT" });
  assert.equal(noneAdvice.kind, "NONE");

  const requiredAdvice = adviseSourceReconciliation(staleResult, []);
  assert.equal(requiredAdvice.kind, "RELINK_OR_REIMPORT_REQUIRED");
});
