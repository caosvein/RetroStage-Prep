import assert from "node:assert/strict";
import { test } from "node:test";

import {
  compareSchemaVersions,
  createDiagnostic,
  createSchemaVersion,
  DIAGNOSTIC_SEVERITIES,
  type DiagnosticSeverity,
  isDiagnostic,
  isDiagnosticSeverity,
  isSchemaVersion,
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
