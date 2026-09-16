import assert from "node:assert/strict";
import { test } from "node:test";

import {
  createDiagnosticId,
  createOutputId,
  createPrepProjectId,
  createProfileId,
  createProvenanceId,
  createRecipeId,
  createRecipeOperationId,
  createSchemaVersion,
  createSourceAssetId,
  createSourceGraphId,
  createSourceResourceId,
  createVariantId,
} from "@retrostage-prep/contracts";

import {
  canonicalStringify,
  checkPrepProjectReferentialIntegrity,
  createOutputManifestFileEntry,
  createPreparedOutputManifest,
  createPrepProject,
  createProfileComposition,
  createProjectDiagnostic,
  createProvenanceRecord,
  createRecipe,
  createRecipeOperation,
  createResolvedResourceEntry,
  createSourceAssetRecord,
  createSourceResourceGraph,
  createVariant,
  deepFreeze,
  isJsonValue,
  isPrepProject,
  isSourceResourceGraph,
  parsePrepProject,
  PREP_PROJECT_SCHEMA_VERSION,
  serializePrepProject,
  type PrepProject,
  type SourceAssetRecord,
} from "./index.ts";

// ---------------------------------------------------------------------------
// Shared fixture: one small, fully cross-referenced, valid PrepProject.
//
// The source graph's root is `sourceResourceIdRoot`, a real
// ResolvedResourceEntry in `resources[]` representing the scene asset
// itself (RSP-3-CORR1 finding A: the root is a resource within the
// graph, not a bare SourceAssetId floating outside it).
// ---------------------------------------------------------------------------

const prepProjectId = createPrepProjectId("proj-1");
const sourceAssetIdScene = createSourceAssetId("asset-scene");
const sourceAssetIdTexture = createSourceAssetId("asset-texture");
const sourceResourceIdRoot = createSourceResourceId("res-root-scene");
const sourceResourceIdTextureRef = createSourceResourceId("res-texture-ref");
const sourceGraphId = createSourceGraphId("graph-1");
const recipeId = createRecipeId("recipe-1");
const recipeOperationId = createRecipeOperationId("op-1");
const variantId = createVariantId("variant-1");
const provenanceId = createProvenanceId("prov-1");
const outputId = createOutputId("output-1");
const diagnosticId = createDiagnosticId("diag-1");
const diagnosticIdA = createDiagnosticId("diag-a");
const diagnosticIdB = createDiagnosticId("diag-b");
const profileIdAesthetic = createProfileId("rsp.aesthetic.brutalist-psx-raw");
const profileIdGenre = createProfileId("rsp.genre.platformer");
const profileIdHardware = createProfileId("rsp.hardware.psx-ntsc");

function buildFixtureSourceAssets() {
  return [
    createSourceAssetRecord({
      sourceAssetId: sourceAssetIdScene,
      assetClass: "scene",
      relativePath: "scenes/level1.scene",
    }),
    createSourceAssetRecord({
      sourceAssetId: sourceAssetIdTexture,
      assetClass: "texture",
      relativePath: "textures/wall.png",
      contentHash: "sha256:abc",
      sizeBytes: 2048,
      discoveredAt: "2026-01-01T00:00:00Z",
    }),
  ];
}

function buildFixtureSourceGraph() {
  return createSourceResourceGraph({
    sourceGraphId,
    rootResourceId: sourceResourceIdRoot,
    resources: [
      createResolvedResourceEntry({
        sourceResourceId: sourceResourceIdRoot,
        referencePath: "scenes/level1.scene",
        state: "RESOLVED",
        sourceAssetId: sourceAssetIdScene,
        contentHash: "sha256:scene-root",
        diagnosticIds: [diagnosticIdB, diagnosticIdA],
      }),
      createResolvedResourceEntry({
        sourceResourceId: sourceResourceIdTextureRef,
        referencePath: "../textures/wall.png",
        state: "RESOLVED",
        sourceAssetId: sourceAssetIdTexture,
        contentHash: "sha256:abc",
      }),
    ],
  });
}

function buildFixtureRecipe() {
  return createRecipe({
    recipeId,
    schemaVersion: createSchemaVersion(1, 0, 0),
    name: "PSX Texture Prep",
    sourceId: sourceAssetIdScene,
    sourceGraphId,
    profileComposition: createProfileComposition({
      aestheticProfileRef: profileIdAesthetic,
      hardwareConstraintRef: profileIdHardware,
      genrePolicyRefs: [profileIdGenre],
    }),
    operations: [
      createRecipeOperation({
        operationId: recipeOperationId,
        operationType: "downscale-texture",
        enabled: true,
        parameters: { targetWidth: 64, targetHeight: 64 },
      }),
    ],
  });
}

// `diagnosticIdA`/`diagnosticIdB` are referenced (deliberately out of order, to
// exercise RSP-3-CORR1 finding E's canonical sorting) from source-graph root
// resources and output manifests across several fixtures/tests below, so they
// must exist as real ProjectDiagnostic entries for referential integrity to
// hold wherever they are used.
function buildFixtureDiagnosticA() {
  return createProjectDiagnostic({
    diagnosticId: diagnosticIdA,
    severity: "info",
    code: "RSP3-002",
    message: "Source resource resolved from an alternate texture reference.",
    category: "source-resolution",
    scope: { sourceGraphId },
    isBlocking: false,
  });
}

function buildFixtureDiagnosticB() {
  return createProjectDiagnostic({
    diagnosticId: diagnosticIdB,
    severity: "info",
    code: "RSP3-004",
    message: "Source resource content hash recomputed during resolution.",
    category: "source-resolution",
    scope: { sourceGraphId },
    isBlocking: false,
  });
}

function buildFixtureProject(): PrepProject {
  const sourceAssets = buildFixtureSourceAssets();
  const sourceGraph = buildFixtureSourceGraph();
  const recipe = buildFixtureRecipe();

  const variant = createVariant({
    variantId,
    sourceId: sourceAssetIdScene,
    sourceGraphId,
    recipeId,
    outputId,
  });

  const diagnostic = createProjectDiagnostic({
    diagnosticId,
    severity: "warning",
    code: "RSP3-001",
    message: "Texture will be downsampled.",
    category: "recipe-preview",
    scope: { variantId },
    isBlocking: false,
  });

  const provenanceRecord = createProvenanceRecord({
    provenanceId,
    subjectRef: { kind: "OUTPUT", outputId },
    evidenceRefs: ["evidence://build-log/123"],
  });

  const output = createPreparedOutputManifest({
    outputId,
    sourceGraphId,
    sourceGraphHash: "sha256:graph1",
    recipeId,
    recipeHash: "sha256:recipe1",
    toolchainIdentity: "prep-toolchain@0.0.0",
    files: [createOutputManifestFileEntry({ path: "out/wall.tex", contentHash: "sha256:def" })],
    validationResult: "PASS",
    generatedAt: "2026-01-02T00:00:00Z",
    diagnosticIds: [diagnosticIdB, diagnosticIdA, diagnosticId],
  });

  return createPrepProject({
    prepProjectId,
    name: "Demo Project",
    sourceAssets,
    sourceGraphs: [sourceGraph],
    recipes: [recipe],
    variants: [variant],
    diagnostics: [diagnostic, buildFixtureDiagnosticA(), buildFixtureDiagnosticB()],
    provenanceRecords: [provenanceRecord],
    outputs: [output],
  });
}

// ---------------------------------------------------------------------------
// json-value.ts
// ---------------------------------------------------------------------------

void test("RSP-3 JsonValue: isJsonValue accepts valid shapes and rejects invalid ones", () => {
  assert.equal(isJsonValue(null), true);
  assert.equal(isJsonValue("x"), true);
  assert.equal(isJsonValue(42), true);
  assert.equal(isJsonValue(true), true);
  assert.equal(isJsonValue([1, "two", null, { a: 1 }]), true);
  assert.equal(isJsonValue({ a: { b: [1, 2, 3] } }), true);
  assert.equal(isJsonValue(Object.create(null, { a: { value: 1, enumerable: true } })), true);

  assert.equal(isJsonValue(undefined), false);
  assert.equal(isJsonValue(Number.NaN), false);
  assert.equal(isJsonValue(Number.POSITIVE_INFINITY), false);
  assert.equal(isJsonValue(Number.NEGATIVE_INFINITY), false);
  assert.equal(isJsonValue(10n), false);
  assert.equal(
    isJsonValue(() => {
      /* noop */
    }),
    false,
  );
  assert.equal(isJsonValue(Symbol("x")), false);
  assert.equal(isJsonValue({ a: undefined }), false);
});

void test("RSP-3 JsonValue (RSP-3-CORR1 finding D): isJsonValue rejects non-plain-object runtime objects", () => {
  class CustomClass {
    public x = 1;
  }

  assert.equal(isJsonValue(new Date()), false);
  assert.equal(isJsonValue(new Map([["a", 1]])), false);
  assert.equal(isJsonValue(new Set([1, 2, 3])), false);
  assert.equal(isJsonValue(/abc/), false);
  assert.equal(isJsonValue(new CustomClass()), false);
  // Nested inside an otherwise-valid structure, too.
  assert.equal(isJsonValue({ when: new Date() }), false);
  assert.equal(isJsonValue([new Map()]), false);
});

void test("RSP-3 JsonValue (RSP-3-CORR1 finding D): canonicalStringify rejects the same non-plain-object runtime objects", () => {
  class CustomClass {
    public x = 1;
  }

  assert.throws(() => canonicalStringify(new Date() as never), TypeError);
  assert.throws(() => canonicalStringify(new Map() as never), TypeError);
  assert.throws(() => canonicalStringify(new Set() as never), TypeError);
  assert.throws(() => canonicalStringify(/abc/ as never), TypeError);
  assert.throws(() => canonicalStringify(new CustomClass() as never), TypeError);
  assert.throws(() => canonicalStringify({ when: new Date() } as never), TypeError);
});

void test("RSP-3 JsonValue: canonicalStringify sorts object keys regardless of insertion order", () => {
  const a = { z: 1, a: 2, m: 3 };
  const b = { m: 3, z: 1, a: 2 };
  assert.equal(canonicalStringify(a), canonicalStringify(b));
  assert.equal(canonicalStringify(a), '{"a":2,"m":3,"z":1}');
});

void test("RSP-3 JsonValue: canonicalStringify preserves array element order exactly", () => {
  assert.equal(canonicalStringify([3, 1, 2]), "[3,1,2]");
});

void test("RSP-3 JsonValue: canonicalStringify rejects undefined, non-finite numbers, and unsupported types", () => {
  assert.throws(() => canonicalStringify(undefined as never), TypeError);
  assert.throws(() => canonicalStringify(Number.NaN), TypeError);
  assert.throws(() => canonicalStringify(Number.POSITIVE_INFINITY), TypeError);
  assert.throws(() => canonicalStringify((() => 1) as never), TypeError);
});

void test("RSP-3 JsonValue: deepFreeze recursively freezes nested arrays and objects", () => {
  const value = deepFreeze({ a: [1, { b: 2 }] });
  assert.equal(Object.isFrozen(value), true);
  assert.equal(Object.isFrozen(value.a), true);
  assert.equal(Object.isFrozen(value.a[1]), true);
  assert.throws(() => {
    // @ts-expect-error -- intentionally mutating a frozen object to prove deepFreeze took effect
    value.a[1].b = 99;
  }, TypeError);
});

// ---------------------------------------------------------------------------
// source-record.ts
// ---------------------------------------------------------------------------

void test("RSP-3 SourceAssetRecord: creates with required fields only, and with all optional evidence fields", () => {
  const minimal = createSourceAssetRecord({
    sourceAssetId: sourceAssetIdScene,
    assetClass: "scene",
    relativePath: "scenes/level1.scene",
  });
  assert.equal(minimal.contentHash, undefined);

  const full = createSourceAssetRecord({
    sourceAssetId: sourceAssetIdTexture,
    assetClass: "texture",
    relativePath: "textures/wall.png",
    contentHash: "sha256:abc",
    sizeBytes: 2048,
    discoveredAt: "2026-01-01T00:00:00Z",
  });
  assert.equal(full.sizeBytes, 2048);
});

void test("RSP-3 SourceAssetRecord: rejects invalid assetClass/relativePath/sizeBytes/discoveredAt", () => {
  assert.throws(
    () =>
      createSourceAssetRecord({ sourceAssetId: sourceAssetIdScene, assetClass: "", relativePath: "x" }),
    TypeError,
  );
  assert.throws(
    () =>
      createSourceAssetRecord({
        sourceAssetId: sourceAssetIdScene,
        assetClass: "scene",
        relativePath: "",
      }),
    TypeError,
  );
  assert.throws(
    () =>
      createSourceAssetRecord({
        sourceAssetId: sourceAssetIdScene,
        assetClass: "scene",
        relativePath: "x",
        sizeBytes: -1,
      }),
    TypeError,
  );
  assert.throws(
    () =>
      createSourceAssetRecord({
        sourceAssetId: sourceAssetIdScene,
        assetClass: "scene",
        relativePath: "x",
        discoveredAt: "not-a-date",
      }),
    TypeError,
  );
});

void test("RSP-3 ResolvedResourceEntry: RESOLVED requires contentHash; MISSING/BLOCKED forbid it", () => {
  assert.throws(
    () =>
      createResolvedResourceEntry({
        sourceResourceId: sourceResourceIdTextureRef,
        referencePath: "x",
        state: "RESOLVED",
      }),
    TypeError,
  );
  assert.throws(
    () =>
      createResolvedResourceEntry({
        sourceResourceId: sourceResourceIdTextureRef,
        referencePath: "x",
        state: "MISSING",
        contentHash: "sha256:abc",
      }),
    TypeError,
  );

  const resolved = createResolvedResourceEntry({
    sourceResourceId: sourceResourceIdTextureRef,
    referencePath: "x",
    state: "RESOLVED",
    contentHash: "sha256:abc",
  });
  assert.equal(resolved.contentHash, "sha256:abc");

  const missing = createResolvedResourceEntry({
    sourceResourceId: sourceResourceIdTextureRef,
    referencePath: "x",
    state: "MISSING",
  });
  assert.equal(missing.contentHash, undefined);
});

void test("RSP-3 ResolvedResourceEntry: rejects an invalid state value", () => {
  assert.throws(
    () =>
      createResolvedResourceEntry({
        sourceResourceId: sourceResourceIdTextureRef,
        referencePath: "x",
        // @ts-expect-error -- intentionally invalid state to prove runtime validation
        state: "UNKNOWN_STATE",
      }),
    TypeError,
  );
});

void test("RSP-3 ResolvedResourceEntry (RSP-3-CORR1 finding E): diagnosticIds is canonically sorted regardless of input order", () => {
  const entry = createResolvedResourceEntry({
    sourceResourceId: sourceResourceIdTextureRef,
    referencePath: "x",
    state: "MISSING",
    diagnosticIds: [diagnosticIdB, diagnosticIdA],
  });
  assert.deepEqual([...entry.diagnosticIds], ["diag-a", "diag-b"]);
});

void test("RSP-3 SourceResourceGraph: canonically sorts resources by sourceResourceId regardless of input order", () => {
  const resourceB = createResolvedResourceEntry({
    sourceResourceId: createSourceResourceId("res-b"),
    referencePath: "b",
    state: "MISSING",
  });
  const resourceA = createResolvedResourceEntry({
    sourceResourceId: createSourceResourceId("res-a"),
    referencePath: "a",
    state: "MISSING",
  });

  const graph = createSourceResourceGraph({
    sourceGraphId,
    rootResourceId: createSourceResourceId("res-a"),
    resources: [resourceB, resourceA],
  });

  assert.deepEqual(
    graph.resources.map((r) => r.sourceResourceId),
    ["res-a", "res-b"],
  );
  assert.equal(isSourceResourceGraph(graph), true);
});

void test("RSP-3 SourceResourceGraph (RSP-3-CORR1 finding A): rootResourceId must correspond to an actual resource entry", () => {
  const onlyResource = createResolvedResourceEntry({
    sourceResourceId: sourceResourceIdTextureRef,
    referencePath: "x",
    state: "MISSING",
  });

  assert.throws(
    () =>
      createSourceResourceGraph({
        sourceGraphId,
        rootResourceId: createSourceResourceId("res-does-not-exist"),
        resources: [onlyResource],
      }),
    /rootResourceId .* does not correspond to any entry/,
  );

  // A well-formed graph is unaffected.
  const graph = createSourceResourceGraph({
    sourceGraphId,
    rootResourceId: sourceResourceIdTextureRef,
    resources: [onlyResource],
  });
  assert.equal(graph.rootResourceId, sourceResourceIdTextureRef);
});

void test("RSP-3 SourceResourceGraph (RSP-3-CORR1 finding A): a multi-resource graph round-trips through JSON with root/resource linkage intact", () => {
  const graph = buildFixtureSourceGraph();
  const roundTripped: unknown = JSON.parse(JSON.stringify(graph));
  assert.equal(isSourceResourceGraph(roundTripped), true);
  assert.deepEqual(roundTripped, graph);
});

void test("RSP-3 SourceResourceGraph: sourceGraphHash-style evidence is stored on PreparedOutputManifest, never computed by this package", () => {
  // RSP-3 stores identity/evidence, it does not compute it (RSP-4 owns
  // graph-hash computation) -- this package exposes no function that
  // derives a hash from a SourceResourceGraph's contents; sourceGraphHash
  // is accepted purely as caller-supplied opaque evidence.
  const output = createPreparedOutputManifest({
    outputId,
    sourceGraphId,
    sourceGraphHash: "sha256:caller-supplied-evidence-only",
    recipeId,
  });
  assert.equal(output.sourceGraphHash, "sha256:caller-supplied-evidence-only");
});

// ---------------------------------------------------------------------------
// recipe.ts
// ---------------------------------------------------------------------------

void test("RSP-3 ProfileComposition: requires aestheticProfileRef and canonically sorts genrePolicyRefs", () => {
  assert.throws(
    () =>
      createProfileComposition({
        // @ts-expect-error -- intentionally missing required field
        aestheticProfileRef: undefined,
      }),
    TypeError,
  );

  const composition = createProfileComposition({
    aestheticProfileRef: profileIdAesthetic,
    genrePolicyRefs: [createProfileId("rsp.genre.z"), createProfileId("rsp.genre.a")],
  });
  assert.deepEqual([...composition.genrePolicyRefs], ["rsp.genre.a", "rsp.genre.z"]);
});

void test("RSP-3 RecipeOperation: validates operationType/enabled/parameters", () => {
  assert.throws(
    () => createRecipeOperation({ operationId: recipeOperationId, operationType: "", enabled: true }),
    TypeError,
  );
  const operation = createRecipeOperation({
    operationId: recipeOperationId,
    operationType: "downscale-texture",
    enabled: false,
  });
  assert.deepEqual(operation.parameters, {});
});

void test("RSP-3 Recipe: preserves authored operation order exactly (never re-sorted)", () => {
  const opZ = createRecipeOperation({
    operationId: createRecipeOperationId("op-z"),
    operationType: "z-operation",
    enabled: true,
  });
  const opA = createRecipeOperation({
    operationId: createRecipeOperationId("op-a"),
    operationType: "a-operation",
    enabled: true,
  });

  const recipe = createRecipe({
    recipeId,
    schemaVersion: createSchemaVersion(1, 0, 0),
    name: "Order-sensitive recipe",
    sourceId: sourceAssetIdScene,
    sourceGraphId,
    profileComposition: createProfileComposition({ aestheticProfileRef: profileIdAesthetic }),
    operations: [opZ, opA],
  });

  // Authored order (Z then A) is preserved — NOT sorted to (A then Z) the
  // way a root PrepProject collection or SourceResourceGraph.resources
  // would be.
  assert.deepEqual(
    recipe.operations.map((op) => op.operationId),
    ["op-z", "op-a"],
  );
});

void test("RSP-3 Recipe: rejects an invalid schemaVersion", () => {
  assert.throws(
    () =>
      createRecipe({
        recipeId,
        // @ts-expect-error -- intentionally invalid schemaVersion shape
        schemaVersion: { major: 1, minor: 0, patch: 0 },
        name: "x",
        sourceId: sourceAssetIdScene,
        sourceGraphId,
        profileComposition: createProfileComposition({ aestheticProfileRef: profileIdAesthetic }),
        operations: [],
      }),
    TypeError,
  );
});

void test("RSP-3 Recipe (RSP-3-CORR1 finding B, corrected by RSP-3-CORR2): requires both a sourceId and a sourceGraphId binding; both round-trip", () => {
  assert.throws(
    () =>
      createRecipe({
        recipeId,
        schemaVersion: createSchemaVersion(1, 0, 0),
        name: "x",
        // @ts-expect-error -- intentionally missing required sourceId
        sourceId: undefined,
        sourceGraphId,
        profileComposition: createProfileComposition({ aestheticProfileRef: profileIdAesthetic }),
        operations: [],
      }),
    TypeError,
  );

  assert.throws(
    () =>
      createRecipe({
        recipeId,
        schemaVersion: createSchemaVersion(1, 0, 0),
        name: "x",
        sourceId: sourceAssetIdScene,
        // @ts-expect-error -- intentionally missing required sourceGraphId
        sourceGraphId: undefined,
        profileComposition: createProfileComposition({ aestheticProfileRef: profileIdAesthetic }),
        operations: [],
      }),
    TypeError,
  );

  const recipe = buildFixtureRecipe();
  assert.equal(recipe.sourceId, sourceAssetIdScene);
  assert.equal(recipe.sourceGraphId, sourceGraphId);
});

// ---------------------------------------------------------------------------
// variant.ts
// ---------------------------------------------------------------------------

void test("RSP-3 Variant (RSP-3-CORR2): sourceId round-trips; creates with and without an outputId", () => {
  const withoutOutput = createVariant({ variantId, sourceId: sourceAssetIdScene, sourceGraphId, recipeId });
  assert.equal(withoutOutput.sourceId, sourceAssetIdScene);
  assert.equal(withoutOutput.outputId, undefined);

  const withOutput = createVariant({
    variantId,
    sourceId: sourceAssetIdScene,
    sourceGraphId,
    recipeId,
    outputId,
  });
  assert.equal(withOutput.sourceId, sourceAssetIdScene);
  assert.equal(withOutput.outputId, outputId);
});

// ---------------------------------------------------------------------------
// project-diagnostic.ts
// ---------------------------------------------------------------------------

void test("RSP-3 ProjectDiagnostic: delegates severity/code/message validation to contracts' createDiagnostic", () => {
  assert.throws(
    () =>
      createProjectDiagnostic({
        diagnosticId,
        severity: "warning",
        code: "",
        message: "x",
        category: "recipe-preview",
        scope: {},
        isBlocking: false,
      }),
    TypeError,
  );
});

void test("RSP-3 ProjectDiagnostic: isBlocking is independent of severity (not folded into a 4th severity value)", () => {
  const blockingWarning = createProjectDiagnostic({
    diagnosticId,
    severity: "warning",
    code: "RSP3-002",
    message: "Escalated by project policy.",
    category: "policy-escalation",
    scope: {},
    isBlocking: true,
  });
  assert.equal(blockingWarning.diagnostic.severity, "warning");
  assert.equal(blockingWarning.isBlocking, true);
});

// ---------------------------------------------------------------------------
// provenance.ts
// ---------------------------------------------------------------------------

void test("RSP-3 ProvenanceRecord: supports every subjectRef kind and sorts evidenceRefs", () => {
  const projectLevel = createProvenanceRecord({
    provenanceId,
    subjectRef: { kind: "PROJECT" },
    evidenceRefs: ["evidence://z", "evidence://a"],
  });
  assert.deepEqual([...projectLevel.evidenceRefs], ["evidence://a", "evidence://z"]);

  const sourceAssetLevel = createProvenanceRecord({
    provenanceId,
    subjectRef: { kind: "SOURCE_ASSET", sourceAssetId: sourceAssetIdScene },
  });
  assert.equal(sourceAssetLevel.subjectRef.kind, "SOURCE_ASSET");

  const sourceGraphLevel = createProvenanceRecord({
    provenanceId,
    subjectRef: { kind: "SOURCE_GRAPH", sourceGraphId },
  });
  assert.equal(sourceGraphLevel.subjectRef.kind, "SOURCE_GRAPH");

  const outputLevel = createProvenanceRecord({
    provenanceId,
    subjectRef: { kind: "OUTPUT", outputId },
  });
  assert.equal(outputLevel.subjectRef.kind, "OUTPUT");
});

void test("RSP-3 ProvenanceRecord: rejects an invalid subjectRef", () => {
  assert.throws(
    () =>
      createProvenanceRecord({
        provenanceId,
        // @ts-expect-error -- intentionally invalid subjectRef kind
        subjectRef: { kind: "NOT_A_KIND" },
      }),
    TypeError,
  );
});

// ---------------------------------------------------------------------------
// output-manifest.ts
// ---------------------------------------------------------------------------

void test("RSP-3 PreparedOutputManifest: sorts files by path and validates validationResult/generatedAt", () => {
  const manifest = createPreparedOutputManifest({
    outputId,
    sourceGraphId,
    recipeId,
    files: [
      createOutputManifestFileEntry({ path: "z.tex", contentHash: "sha256:z" }),
      createOutputManifestFileEntry({ path: "a.tex", contentHash: "sha256:a" }),
    ],
    validationResult: "PASS",
    generatedAt: "2026-01-02T00:00:00Z",
  });
  assert.deepEqual(
    manifest.files.map((f) => f.path),
    ["a.tex", "z.tex"],
  );

  assert.throws(
    () =>
      createPreparedOutputManifest({
        outputId,
        sourceGraphId,
        recipeId,
        // @ts-expect-error -- intentionally invalid validationResult
        validationResult: "MAYBE",
      }),
    TypeError,
  );
  assert.throws(
    () =>
      createPreparedOutputManifest({
        outputId,
        sourceGraphId,
        recipeId,
        generatedAt: "not-a-date",
      }),
    TypeError,
  );
});

void test("RSP-3 PreparedOutputManifest (RSP-3-CORR1 finding E): diagnosticIds is canonically sorted regardless of input order", () => {
  const manifest = createPreparedOutputManifest({
    outputId,
    sourceGraphId,
    recipeId,
    diagnosticIds: [diagnosticIdB, diagnosticId, diagnosticIdA],
  });
  assert.deepEqual([...manifest.diagnosticIds], ["diag-a", "diag-b", "diag-1"].sort());
});

void test("RSP-3 PreparedOutputManifest (RSP-3-CORR1 finding G): generatedAt is stored only when the caller supplies it -- no implicit wall-clock access", () => {
  const withoutTimestamp = createPreparedOutputManifest({ outputId, sourceGraphId, recipeId });
  assert.equal(withoutTimestamp.generatedAt, undefined);
  assert.equal("generatedAt" in withoutTimestamp, false);

  const withTimestamp = createPreparedOutputManifest({
    outputId,
    sourceGraphId,
    recipeId,
    generatedAt: "2026-01-02T00:00:00Z",
  });
  assert.equal(withTimestamp.generatedAt, "2026-01-02T00:00:00Z");
});

// ---------------------------------------------------------------------------
// project.ts — PrepProject construction, canonical ordering, referential integrity
// ---------------------------------------------------------------------------

void test("RSP-3 PrepProject: the fixture project constructs successfully with zero integrity violations", () => {
  const project = buildFixtureProject();
  assert.equal(isPrepProject(project), true);
  assert.deepEqual(checkPrepProjectReferentialIntegrity(project), []);
});

void test("RSP-3 PrepProject: root collections are canonically sorted by id regardless of input order", () => {
  const assetA = createSourceAssetRecord({
    sourceAssetId: createSourceAssetId("asset-a"),
    assetClass: "scene",
    relativePath: "a.scene",
  });
  const assetZ = createSourceAssetRecord({
    sourceAssetId: createSourceAssetId("asset-z"),
    assetClass: "scene",
    relativePath: "z.scene",
  });

  const project = createPrepProject({
    prepProjectId,
    name: "Ordering check",
    sourceAssets: [assetZ, assetA],
  });

  assert.deepEqual(
    project.sourceAssets.map((a) => a.sourceAssetId),
    ["asset-a", "asset-z"],
  );
});

void test("RSP-3 PrepProject: rejects duplicate ids within a single root collection", () => {
  const duplicateA = createSourceAssetRecord({
    sourceAssetId: sourceAssetIdScene,
    assetClass: "scene",
    relativePath: "a.scene",
  });
  const duplicateB = createSourceAssetRecord({
    sourceAssetId: sourceAssetIdScene,
    assetClass: "scene",
    relativePath: "b.scene",
  });

  assert.throws(
    () =>
      createPrepProject({
        prepProjectId,
        name: "Duplicate ids",
        sourceAssets: [duplicateA, duplicateB],
      }),
    /duplicate id/,
  );
});

void test("RSP-3 PrepProject (RSP-3-CORR1 finding B): rejects a Recipe referencing a nonexistent sourceGraphId", () => {
  const orphanRecipe = createRecipe({
    recipeId,
    schemaVersion: createSchemaVersion(1, 0, 0),
    name: "Orphan recipe",
    sourceId: sourceAssetIdScene,
    sourceGraphId: createSourceGraphId("graph-does-not-exist"),
    profileComposition: createProfileComposition({ aestheticProfileRef: profileIdAesthetic }),
    operations: [],
  });

  assert.throws(
    () => createPrepProject({ prepProjectId, name: "Orphan recipe project", recipes: [orphanRecipe] }),
    /recipes\[recipe-1\]\.sourceGraphId .* does not reference an existing sourceGraphs entry/,
  );
});

void test("RSP-3 PrepProject (RSP-3-CORR2): rejects a Recipe whose sourceId references a nonexistent SourceAssetRecord", () => {
  const orphanSourceRecipe = createRecipe({
    recipeId,
    schemaVersion: createSchemaVersion(1, 0, 0),
    name: "Orphan source recipe",
    sourceId: createSourceAssetId("asset-does-not-exist"),
    sourceGraphId: createSourceGraphId("graph-does-not-exist"),
    profileComposition: createProfileComposition({ aestheticProfileRef: profileIdAesthetic }),
    operations: [],
  });

  assert.throws(
    () =>
      createPrepProject({ prepProjectId, name: "Orphan source project", recipes: [orphanSourceRecipe] }),
    /recipes\[recipe-1\]\.sourceId .* does not reference an existing sourceAssets entry/,
  );
});

void test("RSP-3 PrepProject (RSP-3-CORR2): rejects a Recipe whose sourceId does not match its sourceGraphId's declared root resource", () => {
  const mismatchedRecipe = createRecipe({
    recipeId,
    schemaVersion: createSchemaVersion(1, 0, 0),
    name: "Mismatched source recipe",
    // `sourceGraphId`'s root resource (see buildFixtureSourceGraph) resolves
    // to `sourceAssetIdScene`, not `sourceAssetIdTexture` -- both are real,
    // existing sourceAssets entries, so this is a contradiction between two
    // individually-valid references, not a dangling one.
    sourceId: sourceAssetIdTexture,
    sourceGraphId,
    profileComposition: createProfileComposition({ aestheticProfileRef: profileIdAesthetic }),
    operations: [],
  });

  assert.throws(
    () =>
      createPrepProject({
        prepProjectId,
        name: "Mismatched source project",
        sourceAssets: buildFixtureSourceAssets(),
        sourceGraphs: [buildFixtureSourceGraph()],
        recipes: [mismatchedRecipe],
        diagnostics: [buildFixtureDiagnosticA(), buildFixtureDiagnosticB()],
      }),
    /recipes\[recipe-1\]\.sourceId .* does not match sourceGraphs\[graph-1\]'s root resource sourceAssetId/,
  );
});

void test("RSP-3 PrepProject: rejects a Variant referencing an unknown sourceGraphId/recipeId/outputId", () => {
  const orphanVariant = createVariant({
    variantId,
    sourceId: sourceAssetIdScene,
    sourceGraphId: createSourceGraphId("graph-does-not-exist"),
    recipeId,
  });

  assert.throws(
    () =>
      createPrepProject({
        prepProjectId,
        name: "Orphan variant",
        variants: [orphanVariant],
      }),
    /does not reference an existing sourceGraphs entry/,
  );
});

// Shared two-source, two-graph fixture for the RSP-3-CORR2 cross-record
// consistency tests below: Source_A/Graph_A and Source_B/Graph_B are each
// individually valid and internally consistent (each graph's root resource
// resolves to the matching source asset), so any failure exercised against
// them comes purely from the cross-record contradiction being tested, not
// from a dangling reference.
function buildCrossSourceFixture() {
  const sourceA = createSourceAssetRecord({
    sourceAssetId: createSourceAssetId("asset-a"),
    assetClass: "scene",
    relativePath: "a.scene",
  });
  const sourceB = createSourceAssetRecord({
    sourceAssetId: createSourceAssetId("asset-b"),
    assetClass: "scene",
    relativePath: "b.scene",
  });
  const rootA = createResolvedResourceEntry({
    sourceResourceId: createSourceResourceId("res-a-root"),
    referencePath: "a",
    state: "RESOLVED",
    sourceAssetId: createSourceAssetId("asset-a"),
    contentHash: "sha256:a",
  });
  const graphA = createSourceResourceGraph({
    sourceGraphId: createSourceGraphId("graph-a"),
    rootResourceId: createSourceResourceId("res-a-root"),
    resources: [rootA],
  });
  const rootB = createResolvedResourceEntry({
    sourceResourceId: createSourceResourceId("res-b-root"),
    referencePath: "b",
    state: "RESOLVED",
    sourceAssetId: createSourceAssetId("asset-b"),
    contentHash: "sha256:b",
  });
  const graphB = createSourceResourceGraph({
    sourceGraphId: createSourceGraphId("graph-b"),
    rootResourceId: createSourceResourceId("res-b-root"),
    resources: [rootB],
  });
  // Recipe_A is resolved against Source_A/Graph_A.
  const recipeA = createRecipe({
    recipeId: createRecipeId("recipe-a"),
    schemaVersion: createSchemaVersion(1, 0, 0),
    name: "Recipe A",
    sourceId: createSourceAssetId("asset-a"),
    sourceGraphId: createSourceGraphId("graph-a"),
    profileComposition: createProfileComposition({ aestheticProfileRef: profileIdAesthetic }),
    operations: [],
  });
  return { sourceA, sourceB, graphA, graphB, recipeA };
}

void test("RSP-3 PrepProject (RSP-3-CORR1 finding C, revalidated by RSP-3-CORR2): rejects a Variant/Recipe source-graph mismatch even though both references individually exist", () => {
  const { sourceA, sourceB, graphA, graphB, recipeA } = buildCrossSourceFixture();

  // Variant_X binds Recipe_A (sourceId=asset-a, sourceGraphId=graph-a)
  // together with Graph_B: sourceId agrees with Recipe_A, but
  // sourceGraphId does not. Individually, graph-b and recipe-a both exist
  // in the project, but this combination is logically contradictory and
  // must fail closed.
  const contradictoryVariant = createVariant({
    variantId,
    sourceId: createSourceAssetId("asset-a"),
    sourceGraphId: createSourceGraphId("graph-b"),
    recipeId: createRecipeId("recipe-a"),
  });

  assert.throws(
    () =>
      createPrepProject({
        prepProjectId,
        name: "Cross-source-graph contradiction",
        sourceAssets: [sourceA, sourceB],
        sourceGraphs: [graphA, graphB],
        recipes: [recipeA],
        variants: [contradictoryVariant],
      }),
    /variants\[variant-1\]\.sourceGraphId "graph-b" does not match recipes\[recipe-a\]\.sourceGraphId "graph-a"/,
  );
});

void test("RSP-3 PrepProject (RSP-3-CORR2): rejects a Variant/Recipe source mismatch even though both references individually exist", () => {
  const { sourceA, sourceB, graphA, graphB, recipeA } = buildCrossSourceFixture();

  // Variant_Y binds Recipe_A (sourceId=asset-a, sourceGraphId=graph-a)
  // together with Source_B: sourceGraphId agrees with Recipe_A, but
  // sourceId does not. Individually, asset-b and recipe-a both exist in
  // the project, but this combination is logically contradictory and must
  // fail closed.
  const contradictoryVariant = createVariant({
    variantId,
    sourceId: createSourceAssetId("asset-b"),
    sourceGraphId: createSourceGraphId("graph-a"),
    recipeId: createRecipeId("recipe-a"),
  });

  assert.throws(
    () =>
      createPrepProject({
        prepProjectId,
        name: "Cross-source contradiction",
        sourceAssets: [sourceA, sourceB],
        sourceGraphs: [graphA, graphB],
        recipes: [recipeA],
        variants: [contradictoryVariant],
      }),
    /variants\[variant-1\]\.sourceId "asset-b" does not match recipes\[recipe-a\]\.sourceId "asset-a"/,
  );
});

void test("RSP-3 PrepProject: multiple valid variants against the same recipe/graph coexist without mutating one another", () => {
  const sourceGraph = buildFixtureSourceGraph();
  const recipe = buildFixtureRecipe();
  const variantOne = createVariant({ variantId, sourceId: sourceAssetIdScene, sourceGraphId, recipeId });
  const variantTwo = createVariant({
    variantId: createVariantId("variant-2"),
    sourceId: sourceAssetIdScene,
    sourceGraphId,
    recipeId,
  });

  const project = createPrepProject({
    prepProjectId,
    name: "Multiple variants",
    sourceAssets: buildFixtureSourceAssets(),
    sourceGraphs: [sourceGraph],
    recipes: [recipe],
    variants: [variantOne, variantTwo],
    diagnostics: [buildFixtureDiagnosticA(), buildFixtureDiagnosticB()],
  });

  assert.equal(project.variants.length, 2);
  assert.deepEqual(checkPrepProjectReferentialIntegrity(project), []);
  // Constructing the second project did not retroactively mutate the
  // first variant/recipe/graph values used to build it.
  assert.equal(variantOne.recipeId, recipeId);
  assert.equal(variantTwo.recipeId, recipeId);
});

void test("RSP-3 PrepProject: rejects a ProjectDiagnostic whose scope references an unknown entity", () => {
  const orphanDiagnostic = createProjectDiagnostic({
    diagnosticId,
    severity: "info",
    code: "RSP3-003",
    message: "x",
    category: "test",
    scope: { variantId: createVariantId("variant-does-not-exist") },
    isBlocking: false,
  });

  assert.throws(
    () =>
      createPrepProject({
        prepProjectId,
        name: "Orphan diagnostic scope",
        diagnostics: [orphanDiagnostic],
      }),
    /scope\.variantId .* does not reference an existing variants entry/,
  );
});

void test("RSP-3 PrepProject: rejects a ProvenanceRecord whose subjectRef references an unknown entity", () => {
  const orphanProvenance = createProvenanceRecord({
    provenanceId,
    subjectRef: { kind: "OUTPUT", outputId: createOutputId("output-does-not-exist") },
  });

  assert.throws(
    () =>
      createPrepProject({
        prepProjectId,
        name: "Orphan provenance",
        provenanceRecords: [orphanProvenance],
      }),
    /references unknown output/,
  );
});

void test("RSP-3 PrepProject: reports every violation at once, not just the first", () => {
  const orphanVariant = createVariant({
    variantId,
    sourceId: createSourceAssetId("asset-missing"),
    sourceGraphId: createSourceGraphId("graph-missing"),
    recipeId: createRecipeId("recipe-missing"),
  });

  try {
    createPrepProject({ prepProjectId, name: "Multiple violations", variants: [orphanVariant] });
    assert.fail("expected createPrepProject to throw");
  } catch (error) {
    assert.ok(error instanceof TypeError);
    assert.match(error.message, /sourceId/);
    assert.match(error.message, /sourceGraphId/);
    assert.match(error.message, /recipeId/);
  }
});

void test("RSP-3 PrepProject: does NOT validate ProfileId references (profiles are an out-of-scope external reference)", () => {
  const sourceGraph = buildFixtureSourceGraph();
  const recipeWithDanglingProfile = createRecipe({
    recipeId,
    schemaVersion: createSchemaVersion(1, 0, 0),
    name: "Dangling profile refs",
    sourceId: sourceAssetIdScene,
    sourceGraphId,
    profileComposition: createProfileComposition({
      aestheticProfileRef: createProfileId("rsp.aesthetic.does-not-exist-anywhere"),
    }),
    operations: [],
  });

  // No ProfileId is ever stored anywhere else in PrepProject, so there is
  // nothing to check this reference against — construction must succeed.
  const project = createPrepProject({
    prepProjectId,
    name: "Dangling profile refs project",
    sourceAssets: buildFixtureSourceAssets(),
    sourceGraphs: [sourceGraph],
    recipes: [recipeWithDanglingProfile],
    diagnostics: [buildFixtureDiagnosticA(), buildFixtureDiagnosticB()],
  });
  assert.deepEqual(checkPrepProjectReferentialIntegrity(project), []);
});

void test("RSP-3 PrepProject: the constructed value is deeply frozen", () => {
  const project = buildFixtureProject();
  assert.equal(Object.isFrozen(project), true);
  assert.equal(Object.isFrozen(project.sourceAssets), true);
  assert.equal(Object.isFrozen(project.sourceAssets[0]), true);
  const [firstSourceAsset] = project.sourceAssets;
  assert.ok(firstSourceAsset !== undefined);
  assert.throws(() => {
    // `sourceAssets` is `readonly SourceAssetRecord[]` at the type level. Cast to a
    // mutable array type (rather than `@ts-expect-error`-ing a real compile error)
    // so this line type-checks normally and satisfies type-aware lint rules, while
    // still exercising the real runtime deep-freeze behavior: Object.freeze makes
    // Array.prototype.push throw a TypeError regardless of the static type used to
    // reference the array.
    (project.sourceAssets as SourceAssetRecord[]).push(firstSourceAsset);
  }, TypeError);
});

// ---------------------------------------------------------------------------
// serialization.ts — determinism, round-trip, schema-version enforcement
// ---------------------------------------------------------------------------

void test("RSP-3 Serialization: serializePrepProject is deterministic across different construction-input orderings", () => {
  const projectV1 = buildFixtureProject();

  // Re-build the same logical project but supply every root collection's
  // members, this project's own top-level construction fields, and every
  // set-like nested collection (resources, diagnosticIds) in a different
  // order.
  const sourceAssets = [...buildFixtureSourceAssets()].reverse();
  const sourceGraph = createSourceResourceGraph({
    sourceGraphId,
    rootResourceId: sourceResourceIdRoot,
    resources: [
      createResolvedResourceEntry({
        sourceResourceId: sourceResourceIdTextureRef,
        referencePath: "../textures/wall.png",
        state: "RESOLVED",
        sourceAssetId: sourceAssetIdTexture,
        contentHash: "sha256:abc",
      }),
      createResolvedResourceEntry({
        sourceResourceId: sourceResourceIdRoot,
        referencePath: "scenes/level1.scene",
        state: "RESOLVED",
        sourceAssetId: sourceAssetIdScene,
        contentHash: "sha256:scene-root",
        diagnosticIds: [diagnosticIdA, diagnosticIdB],
      }),
    ],
  });
  const recipe = createRecipe({
    recipeId,
    schemaVersion: createSchemaVersion(1, 0, 0),
    name: "PSX Texture Prep",
    sourceId: sourceAssetIdScene,
    sourceGraphId,
    profileComposition: createProfileComposition({
      aestheticProfileRef: profileIdAesthetic,
      hardwareConstraintRef: profileIdHardware,
      genrePolicyRefs: [profileIdGenre],
    }),
    operations: [
      createRecipeOperation({
        operationId: recipeOperationId,
        operationType: "downscale-texture",
        enabled: true,
        parameters: { targetHeight: 64, targetWidth: 64 },
      }),
    ],
  });
  const variant = createVariant({
    variantId,
    sourceId: sourceAssetIdScene,
    sourceGraphId,
    recipeId,
    outputId,
  });
  const diagnostic = createProjectDiagnostic({
    diagnosticId,
    severity: "warning",
    code: "RSP3-001",
    message: "Texture will be downsampled.",
    category: "recipe-preview",
    scope: { variantId },
    isBlocking: false,
  });
  const provenanceRecord = createProvenanceRecord({
    provenanceId,
    subjectRef: { kind: "OUTPUT", outputId },
    evidenceRefs: ["evidence://build-log/123"],
  });
  const output = createPreparedOutputManifest({
    outputId,
    sourceGraphId,
    sourceGraphHash: "sha256:graph1",
    recipeId,
    recipeHash: "sha256:recipe1",
    toolchainIdentity: "prep-toolchain@0.0.0",
    files: [createOutputManifestFileEntry({ path: "out/wall.tex", contentHash: "sha256:def" })],
    validationResult: "PASS",
    generatedAt: "2026-01-02T00:00:00Z",
    diagnosticIds: [diagnosticId, diagnosticIdA, diagnosticIdB],
  });

  const projectV2 = createPrepProject({
    name: "Demo Project",
    prepProjectId,
    outputs: [output],
    provenanceRecords: [provenanceRecord],
    diagnostics: [diagnostic, buildFixtureDiagnosticA(), buildFixtureDiagnosticB()],
    variants: [variant],
    recipes: [recipe],
    sourceGraphs: [sourceGraph],
    sourceAssets,
  });

  assert.equal(serializePrepProject(projectV1), serializePrepProject(projectV2));
});

void test("RSP-3 Serialization: parsePrepProject(JSON.parse(serializePrepProject(project))) round-trips to an equal project", () => {
  const project = buildFixtureProject();
  const json = serializePrepProject(project);
  const revived = parsePrepProject(JSON.parse(json));

  assert.deepEqual(revived, project);
  assert.equal(serializePrepProject(revived), json);
});

void test("RSP-3 Serialization: parsePrepProject rejects a schema-version mismatch", () => {
  const project = buildFixtureProject();
  const raw = JSON.parse(serializePrepProject(project)) as Record<string, unknown>;
  raw.schemaVersion = { kind: "SchemaVersion", major: 99, minor: 0, patch: 0 };

  assert.throws(() => parsePrepProject(raw), /does not exactly match/);
});

void test("RSP-3 Serialization: parsePrepProject rejects missing/invalid prepProjectId or name", () => {
  const project = buildFixtureProject();
  const raw = JSON.parse(serializePrepProject(project)) as Record<string, unknown>;

  const missingId = { ...raw, prepProjectId: "" };
  assert.throws(() => parsePrepProject(missingId), TypeError);

  const missingName = { ...raw };
  delete missingName.name;
  assert.throws(() => parsePrepProject(missingName), TypeError);
});

void test("RSP-3 Serialization: PREP_PROJECT_SCHEMA_VERSION is 1.0.0", () => {
  assert.equal(PREP_PROJECT_SCHEMA_VERSION.major, 1);
  assert.equal(PREP_PROJECT_SCHEMA_VERSION.minor, 0);
  assert.equal(PREP_PROJECT_SCHEMA_VERSION.patch, 0);
});
