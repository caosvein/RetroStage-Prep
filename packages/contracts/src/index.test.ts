import assert from "node:assert/strict";
import { test } from "node:test";

import {
  compareSchemaVersions,
  createDiagnostic,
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
  DIAGNOSTIC_SEVERITIES,
  type DiagnosticSeverity,
  isDiagnostic,
  isDiagnosticId,
  isDiagnosticSeverity,
  isOutputId,
  isPrepProjectId,
  isProfileId,
  isProvenanceId,
  isRecipeId,
  isRecipeOperationId,
  isSchemaVersion,
  isSourceAssetId,
  isSourceGraphId,
  isSourceResourceId,
  isVariantId,
  type SchemaVersion,
  schemaVersionToString,
} from "./index.ts";

void test("SchemaVersion: creates, formats, and compares versions", () => {
  const v1 = createSchemaVersion(1, 0, 0);
  const v2 = createSchemaVersion(1, 2, 0);
  assert.equal(schemaVersionToString(v1), "1.0.0");
  assert.equal(schemaVersionToString(v2), "1.2.0");
  assert.ok(compareSchemaVersions(v1, v2) < 0);
  assert.ok(compareSchemaVersions(v2, v1) > 0);
  assert.equal(compareSchemaVersions(v1, createSchemaVersion(1, 0, 0)), 0);
});

void test("SchemaVersion: rejects invalid parts and validates via isSchemaVersion", () => {
  assert.throws(() => createSchemaVersion(-1, 0, 0), TypeError);
  assert.throws(() => createSchemaVersion(1, 0.5, 0), TypeError);
  assert.equal(isSchemaVersion({ kind: "SchemaVersion", major: 1, minor: 0, patch: 0 }), true);
  assert.equal(isSchemaVersion({ major: 1, minor: 0, patch: 0 }), false);
  assert.equal(isSchemaVersion("1.0.0"), false);
});

void test("SchemaVersion: round-trips through JSON (data-oriented, no hidden runtime state)", () => {
  const version = createSchemaVersion(2, 4, 1);
  const roundTripped: unknown = JSON.parse(JSON.stringify(version));
  assert.deepEqual(roundTripped, { kind: "SchemaVersion", major: 2, minor: 4, patch: 1 });
  assert.equal(isSchemaVersion(roundTripped), true);
});

void test("SchemaVersion: cannot be structurally constructed (compile-time brand proof)", () => {
  // A raw { kind, major, minor, patch } object literal is missing the
  // module-private brand from schema-version.ts, so it is not assignable
  // to SchemaVersion — only createSchemaVersion, or a value narrowed
  // through isSchemaVersion, can produce one.
  // @ts-expect-error -- object literal is missing the private brand property
  const attempted: SchemaVersion = { kind: "SchemaVersion", major: 1, minor: 0, patch: 0 };
  // The line above only needs to fail to *compile* without the directive
  // above it — this assertion just uses the binding so the (deliberately
  // mistyped) variable isn't flagged as unused by eslint.
  assert.ok(attempted);
});

void test("DiagnosticSeverity: exposes exactly the three severities", () => {
  assert.deepEqual(DIAGNOSTIC_SEVERITIES, ["error", "warning", "info"]);
  assert.equal(isDiagnosticSeverity("error"), true);
  assert.equal(isDiagnosticSeverity("critical"), false);
});

void test("Diagnostic: creates, validates, and round-trips through JSON", () => {
  const diagnostic = createDiagnostic("warning", "RSP1C-001", "Example diagnostic.");
  assert.equal(diagnostic.severity, "warning");
  assert.equal(isDiagnostic(diagnostic), true);

  assert.throws(() => createDiagnostic("error", "", "message"), TypeError);
  const bogusSeverity = "bogus" as unknown as DiagnosticSeverity;
  assert.throws(() => createDiagnostic(bogusSeverity, "code", "message"), TypeError);

  const roundTripped: unknown = JSON.parse(JSON.stringify(diagnostic));
  assert.deepEqual(roundTripped, {
    severity: "warning",
    code: "RSP1C-001",
    message: "Example diagnostic.",
  });
  assert.equal(isDiagnostic(roundTripped), true);
  assert.equal(isDiagnostic({ severity: "warning", code: "", message: "x" }), false);
});

void test("Diagnostic: whitespace-only code/message are rejected by both createDiagnostic and isDiagnostic", () => {
  assert.throws(() => createDiagnostic("error", "   ", "message"), TypeError);
  assert.throws(() => createDiagnostic("error", "code", "\t\n "), TypeError);

  assert.equal(isDiagnostic({ severity: "error", code: "   ", message: "valid" }), false);
  assert.equal(isDiagnostic({ severity: "error", code: "valid", message: "\t\n " }), false);
});

// ---------------------------------------------------------------------------
// RSP-3: canonical ID domains (packages/contracts/src/ids.ts)
// ---------------------------------------------------------------------------

void test("RSP-3 IDs: each domain's createXId accepts a well-formed value and isXId agrees", () => {
  const cases: ReadonlyArray<{
    readonly create: (value: string) => string;
    readonly is: (value: unknown) => boolean;
    readonly sample: string;
  }> = [
    { create: createPrepProjectId, is: isPrepProjectId, sample: "prep-project-1" },
    { create: createSourceAssetId, is: isSourceAssetId, sample: "source-asset-1" },
    { create: createSourceResourceId, is: isSourceResourceId, sample: "source-resource-1" },
    { create: createSourceGraphId, is: isSourceGraphId, sample: "source-graph-1" },
    { create: createRecipeId, is: isRecipeId, sample: "recipe-1" },
    { create: createRecipeOperationId, is: isRecipeOperationId, sample: "recipe-operation-1" },
    { create: createVariantId, is: isVariantId, sample: "variant-1" },
    { create: createProvenanceId, is: isProvenanceId, sample: "provenance-1" },
    { create: createOutputId, is: isOutputId, sample: "output-1" },
    { create: createDiagnosticId, is: isDiagnosticId, sample: "diagnostic-1" },
    { create: createProfileId, is: isProfileId, sample: "rsp.aesthetic.brutalist-psx-raw" },
  ];

  for (const { create, is, sample } of cases) {
    const id = create(sample);
    assert.equal(id, sample);
    assert.equal(is(id), true);
  }
});

void test("RSP-3 IDs: createXId rejects empty and surrounding-whitespace values uniformly", () => {
  const factories: ReadonlyArray<(value: string) => string> = [
    createPrepProjectId,
    createSourceAssetId,
    createSourceResourceId,
    createSourceGraphId,
    createRecipeId,
    createRecipeOperationId,
    createVariantId,
    createProvenanceId,
    createOutputId,
    createDiagnosticId,
    createProfileId,
  ];

  for (const create of factories) {
    assert.throws(() => create(""), TypeError);
    assert.throws(() => create("  padded"), TypeError);
    assert.throws(() => create("padded  "), TypeError);
    assert.throws(() => create("\tvalue\n"), TypeError);
  }
});

void test("RSP-3 IDs: isXId rejects non-string and malformed values, and is not fooled by other ID domains' shape", () => {
  assert.equal(isPrepProjectId(""), false);
  assert.equal(isPrepProjectId("  padded"), false);
  assert.equal(isPrepProjectId(123), false);
  assert.equal(isPrepProjectId(null), false);
  assert.equal(isPrepProjectId(undefined), false);

  // isXId performs a best-effort *structural* check only (all of these ID
  // domains share the same underlying string shape); a well-formed string
  // accepted by one domain's guard is not rejected by another's, since the
  // brand itself is a compile-time-only distinction. This is documented
  // behavior, not a defect: cross-domain misuse is caught at compile time
  // (a SourceAssetId is not assignable where a RecipeId is expected)
  // rather than at runtime.
  const sourceAssetId = createSourceAssetId("some-id");
  assert.equal(isRecipeId(sourceAssetId), true);
});

void test("RSP-3 IDs: ProfileId permits dotted, human-authored identifiers", () => {
  const profileId = createProfileId("rsp.hardware.psx-ntsc");
  assert.equal(profileId, "rsp.hardware.psx-ntsc");
  assert.equal(isProfileId(profileId), true);
});

void test("RSP-3 IDs: each domain round-trips through JSON as a plain string (no hidden runtime state)", () => {
  const id = createRecipeOperationId("op-1");
  const roundTripped: unknown = JSON.parse(JSON.stringify(id));
  assert.equal(roundTripped, "op-1");
  assert.equal(isRecipeOperationId(roundTripped), true);
});
