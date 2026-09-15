# RSP-2F -- Cache, Invalidation, and Workspace-Storage Baseline

**Package:** `@retrostage-prep/workspace-storage` (`packages/workspace-storage`)
**Status:** Foundation implementation, corrected per RSP-2F-CORR1 independent review, native validation PASS, pending promotion and closure.
**Canonical basis:** Source 17 (Cache, Derived Artifact, Source Storage, and Workspace Lifecycle Contract), Source 03 §"workspace-storage" (ownership assignment), Source 18 §9/§7 (declared invalidation), Source 05 (source-storage-mode openness), Source 14 (privacy), RSP-SOURCES-V9-FREEZE1.

**RSP-2F-CORR1 note:** independent ChatGPT source-level review of the initial RSP-2F implementation found three material blockers -- a forgeable `JobStorageAuthorization`, a bypassable `CacheIdentityMaterial` validation boundary, and a `StorageClassPolicy.isExplicitDiscardAllowed` field that overstated canonical authority beyond what Source 17 actually freezes. This document reflects the corrected state. Sections 3, 5, 9, and 11 below carry the correction; every other section is materially unchanged from the original RSP-2F implementation.

## 1. Package ownership

`workspace-storage` implements the physical ownership boundary Source 03 assigns behind Source 17: storage-class implementation, cache keys/invalidation, job scratch/cache authorization, adopted-output lifecycle facts, cleanup eligibility, source-storage-mode vocabulary, and cache/scratch privacy defaults. It is a **foundation**, not the complete production persistence subsystem -- no actual on-disk layout, no persisted cache index, no GC scheduler, no canonical project persistence (RSP-3 does not exist yet), and no Source-18 processing-plan execution are implemented here.

## 2. Source-17 storage classes

Eight classes, each represented exactly once (`storage-class.ts`): `SOURCE`, `CANONICAL_PROJECT_DATA`, `CACHE`, `DERIVED_CANDIDATE`, `ADOPTED_PREPARED_OUTPUT`, `TEMP_SCRATCH`, `EXPORT`, `EVIDENCE_PROVENANCE_ATTACHMENT`. Each carries a minimal, testable policy record: `isCanonicalAuthority` (true only for `CANONICAL_PROJECT_DATA`), `isDurableAdoptedOutputAuthority` (true only for `ADOPTED_PREPARED_OUTPUT`), and `isAutomaticCleanupEligible` (true only for `CACHE`/`TEMP_SCRATCH`).

## 3. Private/noncanonical cache boundary (corrected by RSP-2F-CORR1 blocker 3)

`CACHE`'s policy record always reports `isCanonicalAuthority: false` and `isDurableAdoptedOutputAuthority: false` -- the storage-policy API makes it structurally impossible to classify cache as canonical project data or an adopted prepared output. Cache is derived, disposable, and reconstructable by contract; deleting it must never be interpreted as deleting source, canonical project data, or adopted output.

`StorageClassPolicy` previously also carried a generic `isExplicitDiscardAllowed` boolean, freezing an absolute true/false explicit-discard rule across all eight classes. Source 17 does not actually establish a universal explicit-discard rule for `SOURCE`, `ADOPTED_PREPARED_OUTPUT`, `EXPORT`, or `EVIDENCE_PROVENANCE_ATTACHMENT` -- only `CACHE`'s disposability and `DERIVED_CANDIDATE`'s explicit-discard-allowed fact (Source 17 §8: "may be discarded without changing source") are canonically established. The generic field has been **removed** from `StorageClassPolicy`. `DERIVED_CANDIDATE`'s narrow, canonically-supported fact is now represented outside the generic per-class matrix, as a standalone constant: `DERIVED_CANDIDATE_EXPLICIT_DISCARD_ALLOWED = true`. No claim is made, or represented mechanically, about explicit deletion of `SOURCE`, `EXPORT`, `ADOPTED_PREPARED_OUTPUT`, or `EVIDENCE_PROVENANCE_ATTACHMENT` -- those remain open per Source 17.

## 4. Cache-key format/version

Explicit, versioned, deterministic: `CACHE_KEY_FORMAT_VERSION = "rsp-cache-key-v1"`. `computeCacheKey()` serializes a **fixed-order** tuple of identity fields (format version first, then each identity field in a stable declared order, with `null` sentinels for absent optional fields/groups) via `JSON.stringify`, then hashes with `node:crypto`'s SHA-256. Equivalent material always yields an identical key; any materially relevant identity difference yields a different key. Unchanged by RSP-2F-CORR1.

## 5. Cache identity material (hardened by RSP-2F-CORR1 blocker 2)

`CacheIdentityMaterial` is now an **opaque, factory-only** type (`cache-identity.ts`): a module-private `unique symbol`-branded intersection type, the same narrow pattern already accepted for RSP-2D's `ProcessingJobId`. An ordinary object literal is NOT structurally assignable to `CacheIdentityMaterial` -- the private brand cannot be named outside the module, so only {@link createCacheIdentityMaterial} can produce a value of this type. This closes the gap where a caller could previously construct a plain object satisfying the (structural) interface and hand malformed, unvalidated identity directly to `computeCacheKey()` or `evaluateCacheFreshness()`.

`createCacheIdentityMaterial()` still requires seven non-empty core fields (`cacheValueKind`, `sourceGraphHash`, `resolvedRecipeOrOperationIdentity`, `toolchainFingerprint`, `algorithmVersionIdentity`, `operationParametersIdentity`, `semanticNormalizationVersion`) plus optional `outputFormatEncodingIdentity`, `mask` (all-or-nothing: `sourceContentIdentity`/`descriptorIdentity`/`resampleParametersIdentity`), `retarget` (all-or-nothing: `profileIdentity`/`targetSkeletonIdentity`), and `motionDelivery` (`motionDeliveryModeIdentity`). A partially-supplied mask or retarget group throws `TypeError`. There is no path/filename-based constructor of any kind.

The factory now additionally: builds a **fresh** object for each nested group (`mask`/`retarget`/`motionDelivery`) rather than referencing the caller's own input objects, and `Object.freeze()`s every nested group plus the final material. A caller mutating their own input object after construction, or attempting to mutate the returned material directly, can never change already-validated identity semantics -- the latter throws `TypeError` at runtime (frozen object, strict-mode ES module).

## 6. Deterministic serialization/hash method

Fixed field order (format version, then 7 core fields, then `outputFormatEncodingIdentity ?? null`, then mask fields, retarget fields, motion field, each `?? null` when absent) → `JSON.stringify(tuple)` → `createHash("sha256").update(...).digest("hex")`. Unchanged by RSP-2F-CORR1 -- `computeCacheKey()` and `evaluateCacheFreshness()` continue to accept the (now opaque) `CacheIdentityMaterial` and read the same public fields.

## 7. Semantic-normalization-version handling

`semanticNormalizationVersion` is **required**, non-optional. `workspace-storage` imports nothing from `@retrostage-prep/asset-semantics` and defines no local copy of `"asset-semantics-v1"`. Callers must supply the authoritative `ASSET_SEMANTICS_NORMALIZATION_VERSION` when the orchestration layer exists. Verified by test: a `v1`→`v2` transition (all else equal) changes the key and yields exactly `["SEMANTIC_NORMALIZATION_CHANGED"]`. Unchanged by RSP-2F-CORR1.

## 8. Cache freshness/invalidation reasons

`evaluateCacheFreshness(stored, current)` → `{status:"CURRENT"}` or `{status:"STALE", reasons:[...]}` with 11 explicit reason codes. Pure, no filesystem access, never treats existence as currency. Unchanged by RSP-2F-CORR1 (the function's own code did not need to change -- only the type of the values it accepts became opaque).

## 9. Worker storage authorization (hardened by RSP-2F-CORR1 blocker 1)

`JobStorageAuthorization` is now an **opaque, factory-only** type (`worker-storage.ts`): a module-private `unique symbol`-branded intersection type, mirroring `CacheIdentityMaterial`'s and `ProcessingJobId`'s pattern. An ordinary object literal such as `{ jobId: "x" }` is NOT structurally assignable to `JobStorageAuthorization` without an explicit unsafe type escape. This closes the forgery gap where a caller could previously construct an authorization containing an unvalidated (e.g. traversal-like) job id and have it accepted whenever the requesting id happened to match.

`createJobStorageAuthorization(runtimeJobId)` remains the only supported constructor: it validates the job-scope id, then snapshots it into a fresh, frozen object. `isWorkerWriteAuthorized(authorization, requestingJobId, storageClass)` now additionally **fails closed**: it rejects immediately if `requestingJobId` itself is not a valid job-scope id (previously it only compared the raw string against the authorized job id, so a malformed requester string could coincidentally equal a malformed stored value). It still permits a write only when the requesting job id matches the authorized job **and** the storage class is `CACHE` or `TEMP_SCRATCH`; every other storage class, and any mismatched or malformed job id, is denied.

## 10. Candidate/adoption rule

`resolveCandidateAdoptionStatus(outcome)` (`lifecycle.ts`) maps the four terminal worker outcomes -- `SUCCEEDED`/`FAILED`/`CANCELLED`/`TIMED_OUT` (the same vocabulary as RSP-2D's `ProcessingJobTerminalState`, defined locally here to avoid package-to-package runtime coupling) -- to exactly two adoption statuses: `SUCCEEDED` → `CANDIDATE_REVIEW_REQUIRED` (never automatically adopted); every non-success outcome → `UNADOPTED`. No path through this package can ever produce `ADOPTED_PREPARED_OUTPUT`. Unchanged by RSP-2F-CORR1.

## 11. Cleanup eligibility (corrected by RSP-2F-CORR1 blocker 3)

Automatic cleanup defaults to `CACHE` and `TEMP_SCRATCH` only (`isAutomaticCleanupEligible`). `SOURCE`, `CANONICAL_PROJECT_DATA`, `ADOPTED_PREPARED_OUTPUT`, `EXPORT`, and `EVIDENCE_PROVENANCE_ATTACHMENT` are never automatic-cleanup targets. `DERIVED_CANDIDATE` is deliberately conservative: it is **not** automatic-cleanup eligible merely because it is derived. Its explicit-discard-allowed fact is represented by the narrow `DERIVED_CANDIDATE_EXPLICIT_DISCARD_ALLOWED` constant (see §3), not by a generic per-class policy field. No disk-budget numbers, retention periods, or LRU policy are implemented (Source 15 places these at PRODUCTION maturity).

## 12. Source-storage mode remains OPEN

`source-storage-mode.ts` represents `REFERENCE`/`COPY_IN`/`CONTENT_MANAGED`/`HYBRID` and exports `SOURCE_STORAGE_MODE_SELECTION_STATE = "OPEN"`. No `DEFAULT_SOURCE_STORAGE_MODE` constant exists, and no mode is preferred anywhere in this package. No copying, content-addressing, relocation, import, or portability packaging is implemented for any mode. Unchanged by RSP-2F-CORR1.

## 13. Privacy/local-default policy

`CACHE_SCRATCH_PRIVACY_POLICY` (`privacy-policy.ts`) fixes cache/scratch content as local-by-default, not telemetry, no implicit upload, no implicit export inclusion, and no raw content in a support bundle by default. No network, telemetry, or support-bundle functionality is implemented. Unchanged by RSP-2F-CORR1.

## 14. Exact on-disk layout remains unfrozen

No folder-name constants, path builders, or on-disk schema are exported anywhere in this package (Source 17 §25). Nothing here is a compatibility contract for physical cache/scratch folder naming. Unchanged by RSP-2F-CORR1.

## 15. Atomic persistence/recovery -- deferred boundary

Source 17 §19's write-temp → validate → atomic-replace pattern is recorded here only as documentation, not implemented: canonical `PrepProject` persistence is RSP-3-owned, and building a fake project-save implementation without a project model would create artificial infrastructure with no real requirement behind it. Unchanged by RSP-2F-CORR1.

## 16. RSP-3/RSP-4 boundary

Not implemented: `PrepProject`, `SourceAssetId`, `SourceGraphHash` generation, source resource-graph hashing, `Recipe`/`Variant`/`Diagnostic` domain expansion, `Provenance`, `OutputManifest`, recipe hashing, toolchain-fingerprint generation, output-identity generation, external source stale detection. Opaque values with these meanings may be **accepted** as cache-identity input; they are never generated by this package. Unchanged by RSP-2F-CORR1.

## 17. Zero-third-party-dependency decision

`packages/workspace-storage/package.json` declares zero dependencies and zero devDependencies. The only Node built-in beyond ambient types is `node:crypto`'s `createHash`. No Electron/React/Babylon-engine/browser-DOM/GPU/native-binary/WASM-binary import anywhere in the package (verified both by the package's own dependency manifest and by a source-level import-specifier check in the test suite). Unchanged by RSP-2F-CORR1.

## 18. Validation evidence

Focused RSP-2F post-CORR1 sanity validation: **59/59 PASS**.

Authoritative native validation was then completed on the pinned repository toolchain:

- `pnpm install --lockfile-only`: PASS; lockfile already up to date;
- `pnpm-lock.yaml`: unchanged;
- `pnpm-workspace.yaml`: unchanged;
- frozen-source verification: PASS for immutable V8 predecessor and canonical V9 payload;
- dependency/native baseline verification: PASS, with the existing non-blocking other-platform optional-native warning;
- typecheck: PASS;
- lint: PASS;
- full test suite: **250/250 PASS**, 0 failed, 0 skipped;
- build: PASS.

No third-party dependency was added by RSP-2F. The dependency baseline remains at 11 direct dependency entries and 4 admitted native/WASM component entries. `third-party/THIRD_PARTY_NOTICES.md` and `third-party/NATIVE_WASM_INVENTORY.md` remain unchanged.

## 19. Deferred future integration -- not RSP-2 closure requirements

RSP-2F establishes the Source-17 cache/invalidation/storage foundation required by RSP-2. The following remain intentionally deferred and are NOT requirements for RSP-2 closure:

- a future orchestration layer physically supplying `ASSET_SEMANTICS_NORMALIZATION_VERSION` into cache identity;
- `packages/processing-ir` and concrete Source-18 operation/stage production, which belong to later processing/recipe implementation;
- canonical `PrepProject`, source records, recipes, variants, provenance, and output manifests, which belong to RSP-3;
- source resource-graph hashing, recipe/toolchain/output identity generation, and `AssetTranslationPlan` resolution, which belong to RSP-4;
- exact physical cache/scratch on-disk layout, which Source 17 explicitly leaves unfrozen;
- selection of a default source-storage mode, which Source 17 explicitly leaves OPEN.

RSP-2 closure is determined by the canonical RSP-2 roadmap criteria, not by completion of these later-milestone or explicitly-open decisions.
