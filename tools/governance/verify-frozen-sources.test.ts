import assert from "node:assert/strict";
import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";

import {
  CANONICAL_SOURCE_COUNT,
  EXPECTED_V8_DIGEST,
  EXPECTED_V9_CANONICAL_DIGEST,
  EXPECTED_V10_CANONICAL_DIGEST,
  computeVerification,
  defaultFrozenSourcesDir,
  frozenV9SourcesDir,
  promotionPrepV9SourcesDir,
  frozenV10SourcesDir,
  promotionPrepV10SourcesDir,
} from "./verify-frozen-sources.ts";

// ---------------------------------------------------------------------------
// Predecessor V8 (RSP-SOURCES-V8-FREEZE1, immutable) — unchanged rigor.
// ---------------------------------------------------------------------------

void test("positive: untouched canonical Sources 00-19 reproduce the frozen V8 aggregate digest", () => {
  const frozenDir = defaultFrozenSourcesDir();
  const result = computeVerification(frozenDir, EXPECTED_V8_DIGEST);
  assert.equal(result.files.length, CANONICAL_SOURCE_COUNT);
  assert.equal(result.aggregateDigest, EXPECTED_V8_DIGEST);
  assert.equal(result.matches, true);
});

void test("negative: a single altered byte in a temporary V8 copy fails verification", () => {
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

    const result = computeVerification(tempDir, EXPECTED_V8_DIGEST);
    assert.equal(result.matches, false);
    assert.notEqual(result.aggregateDigest, EXPECTED_V8_DIGEST);
  } finally {
    rmSync(tempDir, { recursive: true, force: true });
  }

  // The real frozen V8 directory must remain untouched by this test.
  const untouched = computeVerification(frozenDir, EXPECTED_V8_DIGEST);
  assert.equal(untouched.matches, true);
});

void test("computeVerification throws if the canonical source count is wrong (V8 fixture)", () => {
  const tempDir = mkdtempSync(join(tmpdir(), "rsp-1a-verify-count-"));
  try {
    writeFileSync(join(tempDir, "00_RSP_ONLY_ONE.md"), "not a real source");
    assert.throws(() => computeVerification(tempDir));
  } finally {
    rmSync(tempDir, { recursive: true, force: true });
  }
});

// ---------------------------------------------------------------------------
// Final frozen V9 payload (RSP-SOURCES-V9-FREEZE1) — added by RSP-1F, retargeted
// by RSP-1F-CORR1, made promotion-state-agnostic by RSP-1F-CORR5.
//
// These content-integrity tests must pass BOTH before and after mechanical
// promotion executes, and must not require
// `governance/candidates/source-set-v9-freeze1-promotion-prep/` to exist —
// that local change-control directory is not part of the intended final
// promotion commit, so a clean clone of that commit (which contains
// `frozenV9SourcesDir()` but not the candidate directory) must still pass
// this file's test suite. `v9FixtureDir()` below is a TEST-ONLY selector:
// it prefers the frozen directory when present (post-promotion state) and
// falls back to the promotion-prep candidate directory only when the frozen
// one does not yet exist (pre-promotion state). This selection logic exists
// only in this test file — it is NOT the production `verify:frozen` path
// (see `main()` in verify-frozen-sources.ts, which checks
// `frozenV9SourcesDir()` only, has no candidates fallback of its own, and
// FAILs clearly and explicitly if that directory does not exist).
// ---------------------------------------------------------------------------

function v9FixtureDir(): string {
  const frozen = frozenV9SourcesDir();
  return existsSync(frozen) ? frozen : promotionPrepV9SourcesDir();
}

void test("positive: final frozen V9 payload content reproduces the accepted V9 aggregate digest", () => {
  const v9Dir = v9FixtureDir();
  const result = computeVerification(v9Dir, EXPECTED_V9_CANONICAL_DIGEST);
  assert.equal(result.files.length, CANONICAL_SOURCE_COUNT);
  assert.equal(result.aggregateDigest, EXPECTED_V9_CANONICAL_DIGEST);
  assert.equal(result.matches, true);
});

void test("negative: a single altered byte in a temporary V9 copy fails verification", () => {
  const v9Dir = v9FixtureDir();
  const tempDir = mkdtempSync(join(tmpdir(), "rsp-1f-verify-v9-negative-"));
  try {
    cpSync(v9Dir, tempDir, { recursive: true });

    const target = join(tempDir, "02_RSP_CURRENT_PROJECT_STATE.md");
    const original = readFileSync(target);
    const mutated = Buffer.from(original);
    const firstByte = original.at(0) ?? 0;
    mutated[0] = (firstByte + 1) % 256;
    writeFileSync(target, mutated);

    const result = computeVerification(tempDir, EXPECTED_V9_CANONICAL_DIGEST);
    assert.equal(result.matches, false);
    assert.notEqual(result.aggregateDigest, EXPECTED_V9_CANONICAL_DIGEST);
  } finally {
    rmSync(tempDir, { recursive: true, force: true });
  }

  // The real V9 fixture directory (frozen or promotion-prep, whichever
  // v9FixtureDir() selected) must remain untouched by this test.
  const untouched = computeVerification(v9Dir, EXPECTED_V9_CANONICAL_DIGEST);
  assert.equal(untouched.matches, true);
});

void test("computeVerification throws if the canonical source count is wrong (V9 fixture)", () => {
  const tempDir = mkdtempSync(join(tmpdir(), "rsp-1f-verify-v9-count-"));
  try {
    writeFileSync(join(tempDir, "00_RSP_ONLY_ONE.md"), "not a real source");
    assert.throws(() => computeVerification(tempDir));
  } finally {
    rmSync(tempDir, { recursive: true, force: true });
  }
});

// ---------------------------------------------------------------------------
// Strict-canonical production behavior (added by RSP-1F-CORR1, made
// promotion-state-agnostic by RSP-1F-CORR5).
//
// `frozenV9SourcesDir()` and `promotionPrepV9SourcesDir()` must always
// resolve to two DIFFERENT paths — this must remain true both before and
// after mechanical promotion executes, since it is what makes production
// `verify:frozen`'s "FAIL clearly, never silently fall back" behavior
// meaningful: if these two paths ever collapsed into one, the
// strict/fallback distinction would be untestable. Unlike RSP-1F-CORR1's
// original version of this suite, the tests below do NOT assume
// `frozenV9SourcesDir()` stays absent forever — that assumption would make
// this file permanently un-promotable (a clean clone of the final
// promotion commit, which legitimately contains the frozen V9 directory,
// would then fail this test suite for a state the commit is supposed to
// reach).
// ---------------------------------------------------------------------------

void test("frozenV9SourcesDir and promotionPrepV9SourcesDir are distinct paths", () => {
  assert.notEqual(frozenV9SourcesDir(), promotionPrepV9SourcesDir());
});

void test("frozenV9SourcesDir names the frozen path unconditionally — it never resolves to promotionPrepV9SourcesDir, whether or not the frozen directory currently exists", () => {
  // frozenV9SourcesDir() is a pure path-construction function (join() of
  // fixed path segments) — it does not call existsSync or otherwise branch
  // on filesystem state to decide what to return. That is the actual
  // mechanism behind production `verify:frozen`'s "no implicit candidates
  // fallback" guarantee: the function production code asks for the frozen
  // path is incapable of silently naming the candidates path instead, in
  // either promotion state. This invariant is checked directly, so it
  // remains true forever — before mechanical promotion (frozen dir absent),
  // immediately after (frozen dir present, gate not yet verified), and once
  // fully verified.
  const frozenPath = frozenV9SourcesDir();
  const promotionPrepPath = promotionPrepV9SourcesDir();

  assert.equal(frozenPath.endsWith(join("governance", "frozen", "rsp-1-v9-freeze1")), true);
  assert.notEqual(frozenPath, promotionPrepPath);

  // The assertions above do not depend on which of the two currently
  // exists — demonstrated by computing (but never branching on) that state
  // here too.
  void existsSync(frozenPath);
  void existsSync(promotionPrepPath);
});

void test("computeVerification against frozenV9SourcesDir either FAILs clearly (absent) or verifies the real frozen payload (present) — never a silent candidates substitution", () => {
  // This is the state-agnostic replacement for RSP-1F-CORR1's original
  // "...does not exist" test, which asserted an unconditional throw and so
  // would become false the moment mechanical promotion executes. Both
  // branches below independently confirm no implicit fallback occurred:
  // computeVerification() only ever inspects the exact directory it is
  // given, and production `verify:frozen` (main(), not exercised directly
  // here) passes it frozenV9SourcesDir() only.
  const frozenPath = frozenV9SourcesDir();
  if (existsSync(frozenPath)) {
    const result = computeVerification(frozenPath, EXPECTED_V9_CANONICAL_DIGEST);
    assert.equal(result.files.length, CANONICAL_SOURCE_COUNT);
    assert.equal(result.matches, true);
  } else {
    assert.throws(() => computeVerification(frozenPath, EXPECTED_V9_CANONICAL_DIGEST));
  }
});
// ---------------------------------------------------------------------------
// Accepted, mechanically-archived V10 payload (RSP-SOURCES-V10-FREEZE1) --
// added by the V10 promotion filesystem-preparation task, mirroring the V9
// section above one generation later. Same rationale: these content-
// integrity tests must pass both before and after V10's own verified
// promotion gate completes, and must not require
// `governance/candidates/source-set-v10-freeze1-promotion-prep/` to exist.
// `v10FixtureDir()` below is a TEST-ONLY selector, not the production
// `verify:frozen` path (which checks `frozenV10SourcesDir()` only, with no
// fallback).
// ---------------------------------------------------------------------------

function v10FixtureDir(): string {
  const frozen = frozenV10SourcesDir();
  return existsSync(frozen) ? frozen : promotionPrepV10SourcesDir();
}

void test("positive: accepted, mechanically-archived V10 payload content reproduces the accepted V10 aggregate digest", () => {
  const v10Dir = v10FixtureDir();
  const result = computeVerification(v10Dir, EXPECTED_V10_CANONICAL_DIGEST);
  assert.equal(result.files.length, CANONICAL_SOURCE_COUNT);
  assert.equal(result.aggregateDigest, EXPECTED_V10_CANONICAL_DIGEST);
  assert.equal(result.matches, true);
});

void test("negative: a single altered byte in a temporary V10 copy fails verification", () => {
  const v10Dir = v10FixtureDir();
  const tempDir = mkdtempSync(join(tmpdir(), "rsp-6-verify-v10-negative-"));
  try {
    cpSync(v10Dir, tempDir, { recursive: true });

    const target = join(tempDir, "02_RSP_CURRENT_PROJECT_STATE.md");
    const original = readFileSync(target);
    const mutated = Buffer.from(original);
    const firstByte = original.at(0) ?? 0;
    mutated[0] = (firstByte + 1) % 256;
    writeFileSync(target, mutated);

    const result = computeVerification(tempDir, EXPECTED_V10_CANONICAL_DIGEST);
    assert.equal(result.matches, false);
    assert.notEqual(result.aggregateDigest, EXPECTED_V10_CANONICAL_DIGEST);
  } finally {
    rmSync(tempDir, { recursive: true, force: true });
  }

  // The real V10 fixture directory (frozen or promotion-prep, whichever
  // v10FixtureDir() selected) must remain untouched by this test.
  const untouched = computeVerification(v10Dir, EXPECTED_V10_CANONICAL_DIGEST);
  assert.equal(untouched.matches, true);
});

void test("computeVerification throws if the canonical source count is wrong (V10 fixture)", () => {
  const tempDir = mkdtempSync(join(tmpdir(), "rsp-6-verify-v10-count-"));
  try {
    writeFileSync(join(tempDir, "00_RSP_ONLY_ONE.md"), "not a real source");
    assert.throws(() => computeVerification(tempDir));
  } finally {
    rmSync(tempDir, { recursive: true, force: true });
  }
});

void test("frozenV9SourcesDir and frozenV10SourcesDir are distinct paths", () => {
  assert.notEqual(frozenV9SourcesDir(), frozenV10SourcesDir());
});

void test("frozenV10SourcesDir and promotionPrepV10SourcesDir are distinct paths", () => {
  assert.notEqual(frozenV10SourcesDir(), promotionPrepV10SourcesDir());
});
