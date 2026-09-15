import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";

import {
  STORAGE_CLASSES,
  isStorageClass,
  getStorageClassPolicy,
  listStorageClassPolicies,
  isAutomaticCleanupEligible,
  isCanonicalAuthority,
  isDurableAdoptedOutputAuthority,
  DERIVED_CANDIDATE_EXPLICIT_DISCARD_ALLOWED,
  CACHE_KEY_FORMAT_VERSION,
  createCacheIdentityMaterial,
  computeCacheKey,
  CACHE_STALE_REASONS,
  isCacheStaleReason,
  evaluateCacheFreshness,
  evaluateDeclaredInvalidation,
  isValidJobScopeId,
  createJobStorageAuthorization,
  isWorkerWriteAuthorized,
  WORKER_TERMINAL_OUTCOMES,
  isWorkerTerminalOutcome,
  resolveCandidateAdoptionStatus,
  SOURCE_STORAGE_MODES,
  isSourceStorageMode,
  SOURCE_STORAGE_MODE_SELECTION_STATE,
  CACHE_SCRATCH_PRIVACY_POLICY,
} from "./index.ts";
import type { StorageClass, JobStorageAuthorization, CacheIdentityMaterial } from "./index.ts";
import * as SourceStorageModeModule from "./source-storage-mode.ts";

function baseIdentityInput() {
  return {
    cacheValueKind: "decoded-texture-preview",
    sourceGraphHash: "sgh-abc123",
    resolvedRecipeOrOperationIdentity: "recipe-op-001",
    toolchainFingerprint: "toolchain-v1",
    algorithmVersionIdentity: "algo-v1",
    operationParametersIdentity: "params-hash-1",
    semanticNormalizationVersion: "asset-semantics-v1",
  };
}

// ---------------------------------------------------------------------------
// A. Storage classes (#1-#10)
// ---------------------------------------------------------------------------

void test("(RSP-2F #1) all eight Source-17 storage classes are represented exactly once", () => {
  const expected = [
    "SOURCE",
    "CANONICAL_PROJECT_DATA",
    "CACHE",
    "DERIVED_CANDIDATE",
    "ADOPTED_PREPARED_OUTPUT",
    "TEMP_SCRATCH",
    "EXPORT",
    "EVIDENCE_PROVENANCE_ATTACHMENT",
  ];
  assert.equal(STORAGE_CLASSES.length, 8);
  assert.deepEqual([...STORAGE_CLASSES].sort(), [...expected].sort());
  assert.equal(new Set(STORAGE_CLASSES).size, 8);
  assert.equal(listStorageClassPolicies().length, 8);
  for (const value of expected) {
    assert.equal(isStorageClass(value), true);
  }
  assert.equal(isStorageClass("NOT_A_CLASS"), false);
});

void test("(RSP-2F #2) CACHE is noncanonical", () => {
  assert.equal(isCanonicalAuthority("CACHE"), false);
  assert.equal(isDurableAdoptedOutputAuthority("CACHE"), false);
  assert.equal(getStorageClassPolicy("CACHE").isCanonicalAuthority, false);
  assert.equal(getStorageClassPolicy("CACHE").isDurableAdoptedOutputAuthority, false);
});

void test("(RSP-2F #3) CACHE is automatic-cleanup eligible", () => {
  assert.equal(isAutomaticCleanupEligible("CACHE"), true);
});

void test("(RSP-2F #4) TEMP_SCRATCH is automatic-cleanup eligible", () => {
  assert.equal(isAutomaticCleanupEligible("TEMP_SCRATCH"), true);
});

void test("(RSP-2F #5) SOURCE is never automatic-cleanup eligible", () => {
  assert.equal(isAutomaticCleanupEligible("SOURCE"), false);
});

void test("(RSP-2F #6) CANONICAL_PROJECT_DATA is never automatic-cleanup eligible", () => {
  assert.equal(isAutomaticCleanupEligible("CANONICAL_PROJECT_DATA"), false);
});

void test("(RSP-2F #7) ADOPTED_PREPARED_OUTPUT is never automatic-cleanup eligible", () => {
  assert.equal(isAutomaticCleanupEligible("ADOPTED_PREPARED_OUTPUT"), false);
});

void test("(RSP-2F #8) EXPORT is never automatic-cleanup eligible", () => {
  assert.equal(isAutomaticCleanupEligible("EXPORT"), false);
});

void test("(RSP-2F #9) EVIDENCE_PROVENANCE_ATTACHMENT is never automatic-cleanup eligible", () => {
  assert.equal(isAutomaticCleanupEligible("EVIDENCE_PROVENANCE_ATTACHMENT"), false);
});

void test("(RSP-2F #10) DERIVED_CANDIDATE is not automatically adopted and is conservative for automatic cleanup", () => {
  assert.equal(isAutomaticCleanupEligible("DERIVED_CANDIDATE"), false);
  const policy = getStorageClassPolicy("DERIVED_CANDIDATE");
  assert.equal(policy.isCanonicalAuthority, false);
  assert.equal(policy.isDurableAdoptedOutputAuthority, false);
  // RSP-2F-CORR1: explicit-discard-allowed is DERIVED_CANDIDATE's own narrow,
  // canonically-supported fact -- not a generic per-class policy field.
  assert.equal(DERIVED_CANDIDATE_EXPLICIT_DISCARD_ALLOWED, true);
  for (const outcome of WORKER_TERMINAL_OUTCOMES) {
    assert.notEqual(resolveCandidateAdoptionStatus(outcome), "ADOPTED");
  }
});

// ---------------------------------------------------------------------------
// B/C/D/G. Cache identity + deterministic cache key (#11-#27)
// ---------------------------------------------------------------------------

void test("(RSP-2F #11) exact same cache identity material produces exactly the same cache key", () => {
  const a = createCacheIdentityMaterial(baseIdentityInput());
  const b = createCacheIdentityMaterial(baseIdentityInput());
  assert.equal(computeCacheKey(a).hash, computeCacheKey(b).hash);
});

void test("(RSP-2F #12) cache-key construction uses an explicit format version", () => {
  const material = createCacheIdentityMaterial(baseIdentityInput());
  const key = computeCacheKey(material);
  assert.equal(key.formatVersion, CACHE_KEY_FORMAT_VERSION);
  assert.equal(key.formatVersion, "rsp-cache-key-v1");
  assert.equal(typeof key.hash, "string");
  assert.equal(/^[0-9a-f]{64}$/.test(key.hash), true);
});

void test("(RSP-2F #13) changing cacheValueKind changes the key", () => {
  const a = computeCacheKey(createCacheIdentityMaterial(baseIdentityInput()));
  const b = computeCacheKey(
    createCacheIdentityMaterial({ ...baseIdentityInput(), cacheValueKind: "other-kind" }),
  );
  assert.notEqual(a.hash, b.hash);
});

void test("(RSP-2F #14) changing sourceGraphHash changes the key and freshness becomes STALE", () => {
  const stored = createCacheIdentityMaterial(baseIdentityInput());
  const current = createCacheIdentityMaterial({ ...baseIdentityInput(), sourceGraphHash: "sgh-different" });
  assert.notEqual(computeCacheKey(stored).hash, computeCacheKey(current).hash);
  const freshness = evaluateCacheFreshness(stored, current);
  assert.equal(freshness.status, "STALE");
  assert.equal(freshness.status === "STALE" && freshness.reasons.includes("SOURCE_GRAPH_CHANGED"), true);
});

void test("(RSP-2F #15) changing recipe/operation identity changes key and becomes STALE", () => {
  const stored = createCacheIdentityMaterial(baseIdentityInput());
  const current = createCacheIdentityMaterial({
    ...baseIdentityInput(),
    resolvedRecipeOrOperationIdentity: "recipe-op-002",
  });
  assert.notEqual(computeCacheKey(stored).hash, computeCacheKey(current).hash);
  const freshness = evaluateCacheFreshness(stored, current);
  assert.equal(freshness.status, "STALE");
  assert.equal(
    freshness.status === "STALE" && freshness.reasons.includes("RECIPE_OR_OPERATION_CHANGED"),
    true,
  );
});

void test("(RSP-2F #16) changing toolchain fingerprint changes key and becomes STALE", () => {
  const stored = createCacheIdentityMaterial(baseIdentityInput());
  const current = createCacheIdentityMaterial({ ...baseIdentityInput(), toolchainFingerprint: "toolchain-v2" });
  assert.notEqual(computeCacheKey(stored).hash, computeCacheKey(current).hash);
  const freshness = evaluateCacheFreshness(stored, current);
  assert.equal(freshness.status, "STALE");
  assert.equal(freshness.status === "STALE" && freshness.reasons.includes("TOOLCHAIN_CHANGED"), true);
});

void test("(RSP-2F #17) changing algorithm version changes key and becomes STALE", () => {
  const stored = createCacheIdentityMaterial(baseIdentityInput());
  const current = createCacheIdentityMaterial({ ...baseIdentityInput(), algorithmVersionIdentity: "algo-v2" });
  assert.notEqual(computeCacheKey(stored).hash, computeCacheKey(current).hash);
  const freshness = evaluateCacheFreshness(stored, current);
  assert.equal(freshness.status, "STALE");
  assert.equal(freshness.status === "STALE" && freshness.reasons.includes("ALGORITHM_VERSION_CHANGED"), true);
});

void test("(RSP-2F #18) changing operation-parameter identity changes key and becomes STALE", () => {
  const stored = createCacheIdentityMaterial(baseIdentityInput());
  const current = createCacheIdentityMaterial({
    ...baseIdentityInput(),
    operationParametersIdentity: "params-hash-2",
  });
  assert.notEqual(computeCacheKey(stored).hash, computeCacheKey(current).hash);
  const freshness = evaluateCacheFreshness(stored, current);
  assert.equal(freshness.status, "STALE");
  assert.equal(
    freshness.status === "STALE" && freshness.reasons.includes("OPERATION_PARAMETERS_CHANGED"),
    true,
  );
});

void test("(RSP-2F #19) changing semantic-normalization version changes key and becomes STALE", () => {
  const stored = createCacheIdentityMaterial(baseIdentityInput());
  const current = createCacheIdentityMaterial({
    ...baseIdentityInput(),
    semanticNormalizationVersion: "asset-semantics-v2",
  });
  assert.notEqual(computeCacheKey(stored).hash, computeCacheKey(current).hash);
  const freshness = evaluateCacheFreshness(stored, current);
  assert.equal(freshness.status, "STALE");
  assert.equal(
    freshness.status === "STALE" && freshness.reasons.includes("SEMANTIC_NORMALIZATION_CHANGED"),
    true,
  );
});

void test("(RSP-2F #20) an asset-semantics-v1 -> asset-semantics-v2 transition invalidates otherwise-identical material", () => {
  const stored = createCacheIdentityMaterial({
    ...baseIdentityInput(),
    semanticNormalizationVersion: "asset-semantics-v1",
  });
  const current = createCacheIdentityMaterial({
    ...baseIdentityInput(),
    semanticNormalizationVersion: "asset-semantics-v2",
  });
  assert.notEqual(computeCacheKey(stored).hash, computeCacheKey(current).hash);
  const freshness = evaluateCacheFreshness(stored, current);
  assert.deepEqual(freshness, { status: "STALE", reasons: ["SEMANTIC_NORMALIZATION_CHANGED"] });
});

void test("(RSP-2F #21) changing output-format/encoding identity when supplied changes key and becomes STALE", () => {
  const stored = createCacheIdentityMaterial({ ...baseIdentityInput(), outputFormatEncodingIdentity: "ktx2-uastc" });
  const current = createCacheIdentityMaterial({ ...baseIdentityInput(), outputFormatEncodingIdentity: "ktx2-etc1s" });
  assert.notEqual(computeCacheKey(stored).hash, computeCacheKey(current).hash);
  const freshness = evaluateCacheFreshness(stored, current);
  assert.equal(freshness.status, "STALE");
  assert.equal(
    freshness.status === "STALE" && freshness.reasons.includes("OUTPUT_FORMAT_ENCODING_CHANGED"),
    true,
  );
});

void test("(RSP-2F #22) mask identity participates in key identity", () => {
  const stored = createCacheIdentityMaterial({
    ...baseIdentityInput(),
    mask: { sourceContentIdentity: "mask-src-1", descriptorIdentity: "mask-desc-1", resampleParametersIdentity: "mask-resample-1" },
  });
  const current = createCacheIdentityMaterial({
    ...baseIdentityInput(),
    mask: { sourceContentIdentity: "mask-src-2", descriptorIdentity: "mask-desc-1", resampleParametersIdentity: "mask-resample-1" },
  });
  assert.notEqual(computeCacheKey(stored).hash, computeCacheKey(current).hash);
  const freshness = evaluateCacheFreshness(stored, current);
  assert.equal(freshness.status, "STALE");
  assert.equal(freshness.status === "STALE" && freshness.reasons.includes("MASK_IDENTITY_CHANGED"), true);

  const withoutMask = createCacheIdentityMaterial(baseIdentityInput());
  assert.notEqual(computeCacheKey(withoutMask).hash, computeCacheKey(stored).hash);
});

void test("(RSP-2F #23) partial mask identity is rejected", () => {
  assert.throws(
    () =>
      createCacheIdentityMaterial({
        ...baseIdentityInput(),
        mask: { sourceContentIdentity: "mask-src-1" },
      }),
    TypeError,
  );
});

void test("(RSP-2F #24) retarget identity participates in key identity", () => {
  const stored = createCacheIdentityMaterial({
    ...baseIdentityInput(),
    retarget: { profileIdentity: "profile-1", targetSkeletonIdentity: "skeleton-1" },
  });
  const current = createCacheIdentityMaterial({
    ...baseIdentityInput(),
    retarget: { profileIdentity: "profile-2", targetSkeletonIdentity: "skeleton-1" },
  });
  assert.notEqual(computeCacheKey(stored).hash, computeCacheKey(current).hash);
  const freshness = evaluateCacheFreshness(stored, current);
  assert.equal(freshness.status, "STALE");
  assert.equal(freshness.status === "STALE" && freshness.reasons.includes("RETARGET_IDENTITY_CHANGED"), true);
});

void test("(RSP-2F #25) partial retarget identity is rejected", () => {
  assert.throws(
    () =>
      createCacheIdentityMaterial({
        ...baseIdentityInput(),
        retarget: { profileIdentity: "profile-1" },
      }),
    TypeError,
  );
});

void test("(RSP-2F #26) motion delivery identity participates when supplied", () => {
  const stored = createCacheIdentityMaterial({
    ...baseIdentityInput(),
    motionDelivery: { motionDeliveryModeIdentity: "mode-a" },
  });
  const current = createCacheIdentityMaterial({
    ...baseIdentityInput(),
    motionDelivery: { motionDeliveryModeIdentity: "mode-b" },
  });
  assert.notEqual(computeCacheKey(stored).hash, computeCacheKey(current).hash);
  const freshness = evaluateCacheFreshness(stored, current);
  assert.equal(freshness.status, "STALE");
  assert.equal(
    freshness.status === "STALE" && freshness.reasons.includes("MOTION_DELIVERY_MODE_CHANGED"),
    true,
  );

  const withoutMotion = createCacheIdentityMaterial(baseIdentityInput());
  const freshnessOmitted = evaluateCacheFreshness(withoutMotion, withoutMotion);
  assert.deepEqual(freshnessOmitted, { status: "CURRENT" });
});

void test("(RSP-2F #27) no path-only cache-key constructor exists; source identity input is a source-graph identity rather than a path", () => {
  assert.throws(() => createCacheIdentityMaterial({ ...baseIdentityInput(), sourceGraphHash: "" }), TypeError);
  assert.equal(computeCacheKey.length, 1);
});

// ---------------------------------------------------------------------------
// E/F. Freshness evaluation shape (#28-#29)
// ---------------------------------------------------------------------------

void test("(RSP-2F #28) stale evaluation returns explicit reason codes, not only a boolean", () => {
  const stored = createCacheIdentityMaterial(baseIdentityInput());
  const current = createCacheIdentityMaterial({ ...baseIdentityInput(), toolchainFingerprint: "toolchain-v2" });
  const freshness = evaluateCacheFreshness(stored, current);
  assert.equal(freshness.status, "STALE");
  assert.equal(Array.isArray(freshness.status === "STALE" ? freshness.reasons : []), true);
  for (const reason of CACHE_STALE_REASONS) {
    assert.equal(isCacheStaleReason(reason), true);
  }
  assert.equal(isCacheStaleReason("NOT_A_REASON"), false);
});

void test("(RSP-2F #29) stale physical existence is never interpreted as current identity", () => {
  assert.equal(evaluateCacheFreshness.length, 2);
  const identical = createCacheIdentityMaterial(baseIdentityInput());
  const result = evaluateCacheFreshness(identical, identical);
  assert.deepEqual(result, { status: "CURRENT" });
});

// ---------------------------------------------------------------------------
// H. Source-18 declared invalidation consumption (#30-#33)
// ---------------------------------------------------------------------------

void test("(RSP-2F #30) exact declared Source-18 invalidation token intersection marks relevant cache state stale", () => {
  const result = evaluateDeclaredInvalidation(["tangents", "topology-metrics"], ["tangents"]);
  assert.equal(result.invalidated, true);
  assert.deepEqual(result.invalidated ? result.matchedTags : [], ["tangents"]);
});

void test("(RSP-2F #31) an unrelated invalidation token does not mark it stale", () => {
  const result = evaluateDeclaredInvalidation(["palette-result"], ["dither-result"]);
  assert.deepEqual(result, { invalidated: false });
});

void test("(RSP-2F #32) empty declared invalidations do not cause guessed invalidation", () => {
  assert.deepEqual(evaluateDeclaredInvalidation(["tangents"], []), { invalidated: false });
  assert.deepEqual(evaluateDeclaredInvalidation([], ["tangents"]), { invalidated: false });
});

void test("(RSP-2F #33) token matching is exact, not substring-based", () => {
  assert.deepEqual(evaluateDeclaredInvalidation(["texture"], ["tex"]), { invalidated: false });
  assert.deepEqual(evaluateDeclaredInvalidation(["tex"], ["texture"]), { invalidated: false });
});

// ---------------------------------------------------------------------------
// I/J. Worker storage authorization + job-scope safety (#34-#43)
// ---------------------------------------------------------------------------

const JOB_A = "11111111-1111-4111-8111-111111111111";
const JOB_B = "22222222-2222-4222-8222-222222222222";

void test("(RSP-2F #34) worker authorization permits CACHE for the same job", () => {
  const auth = createJobStorageAuthorization(JOB_A);
  assert.equal(isWorkerWriteAuthorized(auth, JOB_A, "CACHE"), true);
});

void test("(RSP-2F #35) worker authorization permits TEMP_SCRATCH for the same job", () => {
  const auth = createJobStorageAuthorization(JOB_A);
  assert.equal(isWorkerWriteAuthorized(auth, JOB_A, "TEMP_SCRATCH"), true);
});

void test("(RSP-2F #36) a different job ID is denied", () => {
  const auth = createJobStorageAuthorization(JOB_A);
  assert.equal(isWorkerWriteAuthorized(auth, JOB_B, "CACHE"), false);
});

void test("(RSP-2F #37) worker write to SOURCE is denied", () => {
  const auth = createJobStorageAuthorization(JOB_A);
  assert.equal(isWorkerWriteAuthorized(auth, JOB_A, "SOURCE"), false);
});

void test("(RSP-2F #38) worker write to CANONICAL_PROJECT_DATA is denied", () => {
  const auth = createJobStorageAuthorization(JOB_A);
  assert.equal(isWorkerWriteAuthorized(auth, JOB_A, "CANONICAL_PROJECT_DATA"), false);
});

void test("(RSP-2F #39) worker write to ADOPTED_PREPARED_OUTPUT is denied", () => {
  const auth = createJobStorageAuthorization(JOB_A);
  assert.equal(isWorkerWriteAuthorized(auth, JOB_A, "ADOPTED_PREPARED_OUTPUT"), false);
});

void test("(RSP-2F #40) worker write to EXPORT is denied", () => {
  const auth = createJobStorageAuthorization(JOB_A);
  assert.equal(isWorkerWriteAuthorized(auth, JOB_A, "EXPORT"), false);
});

void test("(RSP-2F #41) worker write to evidence/provenance is denied", () => {
  const auth = createJobStorageAuthorization(JOB_A);
  assert.equal(isWorkerWriteAuthorized(auth, JOB_A, "EVIDENCE_PROVENANCE_ATTACHMENT"), false);
  const deniedForWorkers: readonly StorageClass[] = [
    "SOURCE",
    "CANONICAL_PROJECT_DATA",
    "DERIVED_CANDIDATE",
    "ADOPTED_PREPARED_OUTPUT",
    "EXPORT",
    "EVIDENCE_PROVENANCE_ATTACHMENT",
  ];
  for (const storageClass of deniedForWorkers) {
    assert.equal(isWorkerWriteAuthorized(auth, JOB_A, storageClass), false);
  }
});

void test("(RSP-2F #42) unsafe job scope IDs are rejected", () => {
  const unsafe = ["", "  ", ".", "..", "a/b", "a\\b", "a\0b", "has space", "trailing "];
  for (const value of unsafe) {
    assert.equal(isValidJobScopeId(value), false, `expected "${value}" to be rejected`);
    assert.throws(() => createJobStorageAuthorization(value), TypeError);
  }
});

void test("(RSP-2F #43) current UUID-shaped processing-job IDs are accepted by job-scope validation", () => {
  const uuids = [JOB_A, "a1b2c3d4-e5f6-4789-9abc-def012345678"];
  for (const uuid of uuids) {
    assert.equal(isValidJobScopeId(uuid), true);
    const auth = createJobStorageAuthorization(uuid);
    assert.equal(auth.jobId, uuid);
  }
});

// ---------------------------------------------------------------------------
// K. Worker-result / adoption safety (#44-#47)
// ---------------------------------------------------------------------------

void test("(RSP-2F #44) a SUCCEEDED worker result remains candidate/review-required rather than adopted", () => {
  assert.equal(resolveCandidateAdoptionStatus("SUCCEEDED"), "CANDIDATE_REVIEW_REQUIRED");
});

void test("(RSP-2F #45) a FAILED worker result remains unadopted", () => {
  assert.equal(resolveCandidateAdoptionStatus("FAILED"), "UNADOPTED");
});

void test("(RSP-2F #46) a CANCELLED worker result remains unadopted", () => {
  assert.equal(resolveCandidateAdoptionStatus("CANCELLED"), "UNADOPTED");
});

void test("(RSP-2F #47) a TIMED_OUT worker result remains unadopted", () => {
  assert.equal(resolveCandidateAdoptionStatus("TIMED_OUT"), "UNADOPTED");
  for (const outcome of WORKER_TERMINAL_OUTCOMES) {
    assert.equal(isWorkerTerminalOutcome(outcome), true);
  }
  assert.equal(isWorkerTerminalOutcome("RUNNING"), false);
});

// ---------------------------------------------------------------------------
// N. Source-storage mode vocabulary (#48-#49)
// ---------------------------------------------------------------------------

void test("(RSP-2F #48) source-storage modes contain REFERENCE/COPY_IN/CONTENT_MANAGED/HYBRID", () => {
  assert.deepEqual([...SOURCE_STORAGE_MODES].sort(), ["CONTENT_MANAGED", "COPY_IN", "HYBRID", "REFERENCE"]);
  for (const mode of SOURCE_STORAGE_MODES) {
    assert.equal(isSourceStorageMode(mode), true);
  }
  assert.equal(isSourceStorageMode("MANAGED_BY_DEFAULT"), false);
});

void test("(RSP-2F #49) no default source-storage mode is chosen", () => {
  assert.equal(SOURCE_STORAGE_MODE_SELECTION_STATE, "OPEN");
  const exportNames = Object.keys(SourceStorageModeModule);
  assert.equal(
    exportNames.some((name) => name.toUpperCase().includes("DEFAULT")),
    false,
  );
});

// ---------------------------------------------------------------------------
// O. Privacy baseline (#50-#51)
// ---------------------------------------------------------------------------

void test("(RSP-2F #50) cache privacy is local-by-default", () => {
  assert.equal(CACHE_SCRATCH_PRIVACY_POLICY.localByDefault, true);
});

void test("(RSP-2F #51) cache/scratch are not implicit telemetry/upload/export content", () => {
  assert.equal(CACHE_SCRATCH_PRIVACY_POLICY.isTelemetry, false);
  assert.equal(CACHE_SCRATCH_PRIVACY_POLICY.implicitUploadAllowed, false);
  assert.equal(CACHE_SCRATCH_PRIVACY_POLICY.implicitExportInclusionAllowed, false);
  assert.equal(CACHE_SCRATCH_PRIVACY_POLICY.supportBundleIncludesRawContentByDefault, false);
});

// ---------------------------------------------------------------------------
// Zero-dependency / no-Electron-React-Babylon-native surface (#52)
// ---------------------------------------------------------------------------

void test("(RSP-2F #52) package public data/functions contain no Electron/React/Babylon/native objects", () => {
  const plainDataExports = {
    STORAGE_CLASSES,
    CACHE_KEY_FORMAT_VERSION,
    CACHE_STALE_REASONS,
    SOURCE_STORAGE_MODES,
    SOURCE_STORAGE_MODE_SELECTION_STATE,
    CACHE_SCRATCH_PRIVACY_POLICY,
    WORKER_TERMINAL_OUTCOMES,
    policies: listStorageClassPolicies(),
  };
  const roundTripped: unknown = JSON.parse(JSON.stringify(plainDataExports));
  assert.deepEqual(roundTripped, plainDataExports);

  const here = import.meta.dirname;
  const sourceFiles = [
    "storage-class.ts",
    "cache-identity.ts",
    "cache-invalidation.ts",
    "worker-storage.ts",
    "lifecycle.ts",
    "source-storage-mode.ts",
    "privacy-policy.ts",
    "index.ts",
  ];
  const importPattern = /^import\s[^;]*?from\s+["']([^"']+)["'];?$/gm;
  const forbiddenImportSubstrings = ["electron", "react", "babylon", "node-gyp"];
  for (const file of sourceFiles) {
    const text = readFileSync(join(here, file), "utf8");
    const specifiers = [...text.matchAll(importPattern)].map((match) => match[1] ?? "");
    for (const specifier of specifiers) {
      const lower = specifier.toLowerCase();
      for (const forbidden of forbiddenImportSubstrings) {
        assert.equal(lower.includes(forbidden), false, `${file} imports forbidden specifier "${specifier}"`);
      }
      assert.equal(
        lower.startsWith("node:") || lower.startsWith("./") || lower.startsWith("../"),
        true,
        `${file} imports unexpected non-relative/non-node specifier "${specifier}"`,
      );
    }
  }
});

// ---------------------------------------------------------------------------
// RSP-2F-CORR1 -- trust-boundary and storage-semantics corrections (#53-#59)
// ---------------------------------------------------------------------------

void test("(RSP-2F-CORR1 #53) storage-class policy no longer exposes a generic isExplicitDiscardAllowed field", () => {
  for (const policy of listStorageClassPolicies()) {
    assert.equal(Object.hasOwn(policy, "isExplicitDiscardAllowed"), false);
  }
  assert.equal(DERIVED_CANDIDATE_EXPLICIT_DISCARD_ALLOWED, true);
});

void test("(RSP-2F-CORR1 #54) isWorkerWriteAuthorized fails closed when requestingJobId is not a valid job-scope id", () => {
  const auth = createJobStorageAuthorization(JOB_A);
  const malformedRequesters = ["", "..", "a/b", "a\\b", "has space", "."];
  for (const malformed of malformedRequesters) {
    assert.equal(isWorkerWriteAuthorized(auth, malformed, "CACHE"), false);
    assert.equal(isWorkerWriteAuthorized(auth, malformed, "TEMP_SCRATCH"), false);
  }
});

void test("(RSP-2F-CORR1 #55) a plain structural object cannot satisfy JobStorageAuthorization without an explicit unsafe type escape", () => {
  // @ts-expect-error -- JobStorageAuthorization is opaque/factory-only (RSP-2F-CORR1 blocker 1); a plain object literal lacks the module-private brand and must not be structurally assignable.
  const forged: JobStorageAuthorization = { jobId: JOB_A };
  assert.equal(typeof forged, "object");
});

void test("(RSP-2F-CORR1 #56) an ordinary structural object cannot type-check as CacheIdentityMaterial without an explicit unsafe type escape", () => {
  // @ts-expect-error -- CacheIdentityMaterial is opaque/factory-only (RSP-2F-CORR1 blocker 2); a plain object literal lacks the module-private brand and must not be structurally assignable.
  const forged: CacheIdentityMaterial = { ...baseIdentityInput() };
  assert.equal(typeof forged, "object");
});

void test("(RSP-2F-CORR1 #57) factory rejects empty required identity fields", () => {
  const requiredFields = [
    "cacheValueKind",
    "sourceGraphHash",
    "resolvedRecipeOrOperationIdentity",
    "toolchainFingerprint",
    "algorithmVersionIdentity",
    "operationParametersIdentity",
    "semanticNormalizationVersion",
  ] as const;
  for (const field of requiredFields) {
    assert.throws(() => createCacheIdentityMaterial({ ...baseIdentityInput(), [field]: "" }), TypeError);
  }
});

void test("(RSP-2F-CORR1 #58) factory-created material is stable after caller-owned input objects are mutated", () => {
  const mutableMask = {
    sourceContentIdentity: "mask-src-1",
    descriptorIdentity: "mask-desc-1",
    resampleParametersIdentity: "mask-resample-1",
  };
  const input = { ...baseIdentityInput(), mask: mutableMask };
  const material = createCacheIdentityMaterial(input);
  const keyBefore = computeCacheKey(material).hash;

  mutableMask.sourceContentIdentity = "mask-src-MUTATED";
  input.cacheValueKind = "mutated-kind";

  assert.equal(material.mask?.sourceContentIdentity, "mask-src-1");
  assert.equal(material.cacheValueKind, baseIdentityInput().cacheValueKind);
  assert.equal(computeCacheKey(material).hash, keyBefore);
});

void test("(RSP-2F-CORR1 #59) frozen validated cache identity material resists mutation and preserves cache-key semantics", () => {
  const material = createCacheIdentityMaterial({
    ...baseIdentityInput(),
    mask: { sourceContentIdentity: "mask-src-1", descriptorIdentity: "mask-desc-1", resampleParametersIdentity: "mask-resample-1" },
  });
  assert.equal(Object.isFrozen(material), true);
  assert.equal(material.mask !== undefined && Object.isFrozen(material.mask), true);
  const keyBefore = computeCacheKey(material).hash;
  assert.throws(() => {
    // @ts-expect-error -- CacheIdentityMaterial fields are readonly; deliberate runtime mutation attempt against a frozen object.
    material.cacheValueKind = "attempted-mutation";
  }, TypeError);
  assert.equal(computeCacheKey(material).hash, keyBefore);
});
