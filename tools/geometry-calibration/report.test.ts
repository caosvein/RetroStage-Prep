/**
 * Test category: the explicit logical projection, the run-twice comparator
 * and environment metadata.
 */
import assert from "node:assert/strict";
import { test } from "node:test";

import { HARNESS_VERSION } from "./harness-version.ts";
import { LogicalEvidenceError, collectEnvironment, compareLogicalEvidence, logicalDigest, logicalJson, projectLogicalEvidence, type CalibrationReport, type LogicalReport } from "./report.ts";

function report(logical: unknown, diagnostic: unknown = { totalWallMs: 1 }): CalibrationReport {
  return { logical, diagnostic } as unknown as CalibrationReport;
}

void test("the projection keeps integers, rounds other numbers to 6 decimals and drops undefined members", () => {
  const projection = projectLogicalEvidence(report({ a: 3, b: 1.23456789, c: undefined, d: [0.1 + 0.2, { e: -0 }] })) as unknown as Record<string, unknown>;
  assert.deepEqual(projection, { a: 3, b: 1.234568, d: [0.3, { e: 0 }] });
});

void test("the projection reads ONLY the logical half: diagnostic timing can differ freely", () => {
  const a = report({ x: 1 }, { totalWallMs: 5, environment: { cpuCount: 8 } });
  const b = report({ x: 1 }, { totalWallMs: 5000, environment: { cpuCount: 2 } });
  assert.equal(compareLogicalEvidence(a, b).logicalEqual, true);
  assert.equal(compareLogicalEvidence(a, b).firstDifference, null);
});

void test("timing-, sampling- and clock-like keys inside logical evidence are rejected", () => {
  for (const key of ["wallMs", "preparationMsSamples", "prepMedian", "createdTimestamp", "startTime", "date", "time", "hostname", "runDate", "pid"]) {
    assert.throws(() => projectLogicalEvidence(report({ nested: { [key]: 1 } })), LogicalEvidenceError, key);
  }
  for (const key of ["candidate", "timeoutMsPerJob", "runtimeKind", "updates"]) {
    assert.doesNotThrow(() => projectLogicalEvidence(report({ [key]: 1 })), key);
  }
});

void test("non-finite numbers and unsupported values are rejected", () => {
  assert.throws(() => projectLogicalEvidence(report({ a: Number.NaN })), LogicalEvidenceError);
  assert.throws(() => projectLogicalEvidence(report({ a: Number.POSITIVE_INFINITY })), LogicalEvidenceError);
  assert.throws(() => projectLogicalEvidence(report({ a: () => 1 })), LogicalEvidenceError);
  assert.throws(() => projectLogicalEvidence(report({ a: 1n })), LogicalEvidenceError);
});

void test("the comparator reports the first differing path and different digests", () => {
  const a = report({ summary: { count: 1 }, items: [{ v: 1 }, { v: 2 }] });
  const b = report({ summary: { count: 1 }, items: [{ v: 1 }, { v: 3 }] });
  const comparison = compareLogicalEvidence(a, b);
  assert.equal(comparison.logicalEqual, false);
  assert.notEqual(comparison.digestA, comparison.digestB);
  assert.equal(comparison.firstDifference, "$.items[1].v");
  const shorter = compareLogicalEvidence(report({ items: [1, 2] }), report({ items: [1] }));
  assert.equal(shorter.logicalEqual, false);
  assert.equal(shorter.firstDifference, "$.items[1]");
});

void test("digest and JSON are independent of key order and the JSON is stable text", () => {
  const first = projectLogicalEvidence(report({ b: 1, a: { d: 2, c: 3 } }));
  const second = projectLogicalEvidence(report({ a: { c: 3, d: 2 }, b: 1 }));
  assert.equal(logicalDigest(first), logicalDigest(second));
  assert.equal(logicalJson(first), logicalJson(second));
  assert.deepEqual(JSON.parse(logicalJson(first)) as LogicalReport, first);
  assert.match(logicalDigest(first), /^[0-9a-f]{64}$/);
});

void test("environment metadata carries the documented fields", () => {
  const environment = collectEnvironment();
  assert.equal(environment.harnessVersion, HARNESS_VERSION);
  assert.equal(environment.nodeVersion, process.version);
  assert.ok(environment.cpuCount >= 1);
  assert.ok(environment.totalMemoryBytes > 0);
  for (const key of ["platform", "arch", "osRelease", "osVersion", "v8Version"] as const) assert.ok(environment[key].length > 0, key);
});
