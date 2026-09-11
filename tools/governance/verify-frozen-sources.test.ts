import assert from "node:assert/strict";
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";

import {
  CANONICAL_SOURCE_COUNT,
  EXPECTED_AGGREGATE_DIGEST,
  computeVerification,
  defaultFrozenSourcesDir,
} from "./verify-frozen-sources.ts";

void test("positive: untouched canonical Sources 00-19 reproduce the frozen aggregate digest", () => {
  const frozenDir = defaultFrozenSourcesDir();
  const result = computeVerification(frozenDir);
  assert.equal(result.files.length, CANONICAL_SOURCE_COUNT);
  assert.equal(result.aggregateDigest, EXPECTED_AGGREGATE_DIGEST);
  assert.equal(result.matches, true);
});

void test("negative: a single altered byte in a temporary copy fails verification", () => {
  const frozenDir = defaultFrozenSourcesDir();
  const tempDir = mkdtempSync(join(tmpdir(), "rsp-1a-verify-negative-"));
  try {
    cpSync(frozenDir, tempDir, { recursive: true });

    const target = join(tempDir, "00_RSP_PROJECT_CHARTER.md");
    const original = readFileSync(target);
    const mutated = Buffer.from(original);
    const firstByte = original.at(0) ?? 0;
    mutated[0] = (firstByte + 1) % 256;
    writeFileSync(target, mutated);

    const result = computeVerification(tempDir);
    assert.equal(result.matches, false);
    assert.notEqual(result.aggregateDigest, EXPECTED_AGGREGATE_DIGEST);
  } finally {
    rmSync(tempDir, { recursive: true, force: true });
  }

  // The real frozen directory must remain untouched by this test.
  const untouched = computeVerification(frozenDir);
  assert.equal(untouched.matches, true);
});

void test("computeVerification throws if the canonical source count is wrong", () => {
  const tempDir = mkdtempSync(join(tmpdir(), "rsp-1a-verify-count-"));
  try {
    writeFileSync(join(tempDir, "00_RSP_ONLY_ONE.md"), "not a real source");
    assert.throws(() => computeVerification(tempDir));
  } finally {
    rmSync(tempDir, { recursive: true, force: true });
  }
});
