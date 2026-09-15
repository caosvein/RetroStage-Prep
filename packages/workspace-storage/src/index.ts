/**
 * `@retrostage-prep/workspace-storage` -- RSP-2F cache, invalidation, and
 * workspace-storage baseline.
 *
 * ## Ownership
 *
 * Implements the physical ownership boundary Source 03's "workspace-storage"
 * section assigns behind Source 17 (Cache, Derived Artifact, Source
 * Storage, and Workspace Lifecycle Contract): semantic storage classes,
 * cache identity, deterministic cache-key generation, cache-current-vs-
 * stale evaluation, Source-18-owned declared-invalidation consumption,
 * worker scratch/cache authorization, candidate/adoption lifecycle safety,
 * cleanup eligibility, source-storage-mode vocabulary, and local/privacy
 * defaults.
 *
 * This is a FOUNDATION, not yet the complete production persistence
 * subsystem -- see "Non-goals" below.
 *
 * ## Semantic-normalization-version integration (RSP-2F SSD)
 *
 * `semanticNormalizationVersion` is REQUIRED cache-key identity material
 * ({@link CacheIdentityMaterial.semanticNormalizationVersion}). This
 * package does NOT import `@retrostage-prep/asset-semantics` and does NOT
 * define its own copy of `"asset-semantics-v1"` or any other semantic-
 * normalization-version string -- that would duplicate a production
 * constant this package does not own. Instead, future calling code (the
 * orchestration layer that physically wires intake/inspection/translation
 * to both packages) must supply the authoritative
 * `ASSET_SEMANTICS_NORMALIZATION_VERSION` exported by
 * `@retrostage-prep/asset-semantics` as this field's value. This keeps
 * ownership correct: `asset-semantics` owns the version; `workspace-storage`
 * only consumes it as cache identity. A version transition (e.g.
 * `"asset-semantics-v1"` -> `"asset-semantics-v2"`) with every other
 * identity field equal changes the cache key and produces a
 * `SEMANTIC_NORMALIZATION_CHANGED` stale reason (see
 * `cache-invalidation.ts`).
 *
 * ## Exact on-disk layout (RSP-2F SSR)
 *
 * Source 17 SS25 explicitly keeps the exact on-disk cache/scratch layout
 * UNFROZEN. This package exports no folder-name constants, no path
 * builders, and no on-disk schema of any kind. Nothing here should ever be
 * treated as a compatibility contract for physical cache-folder naming.
 *
 * ## Source-storage mode (RSP-2F SSN)
 *
 * `source-storage-mode.ts` represents the REFERENCE/COPY_IN/
 * CONTENT_MANAGED/HYBRID vocabulary and explicitly marks the product
 * decision among them as OPEN (`SOURCE_STORAGE_MODE_SELECTION_STATE`). No
 * default is selected or preferred anywhere in this package.
 *
 * ## Non-goals (RSP-2F SST/SSU/SSAC -- partial list; see the task record for
 * the full list)
 *
 * This package does NOT implement: actual source copying or a content-
 * managed source store; source resource-graph hashing (SourceGraphHash);
 * recipe/toolchain/output/profile identity generation; a persisted cache
 * database/index or any real GC scheduler; numeric disk budgets, retention
 * periods, or LRU; project save/recovery for a canonical project model
 * (RSP-3 does not exist yet); an adopted `OutputManifest` or an adoption
 * command; `processing-ir`, `AssetTranslationPlan`, or any Source-18
 * operation/stage/precondition logic (it only consumes opaque
 * Source-18-owned `invalidates` tags); mask/retarget/animation processing;
 * telemetry or network upload; a support-bundle implementation; or any
 * Electron/React/Babylon-engine/browser-DOM/GPU/native-binary/WASM-binary
 * functionality. Opaque values with RSP-3/RSP-4/Source-18 meanings may be
 * ACCEPTED as inputs by this package; they are never generated here.
 *
 * ## Dependencies
 *
 * Zero third-party dependencies. `node:crypto` (`createHash`) is the only
 * Node built-in this package relies on beyond ambient TypeScript/Node
 * types. No Electron/React/Babylon-engine/browser-DOM/native-binary/WASM
 * import anywhere in this package.
 */

export type { StorageClass, StorageClassPolicy } from "./storage-class.ts";
export {
  STORAGE_CLASSES,
  isStorageClass,
  getStorageClassPolicy,
  listStorageClassPolicies,
  isAutomaticCleanupEligible,
  isCanonicalAuthority,
  isDurableAdoptedOutputAuthority,
  DERIVED_CANDIDATE_EXPLICIT_DISCARD_ALLOWED,
} from "./storage-class.ts";

export type {
  CacheKeyFormatVersion,
  MaskIdentityGroup,
  RetargetIdentityGroup,
  MotionDeliveryIdentityGroup,
  CacheIdentityMaterial,
  CacheIdentityMaterialInput,
  CacheKey,
} from "./cache-identity.ts";
export {
  CACHE_KEY_FORMAT_VERSION,
  createCacheIdentityMaterial,
  computeCacheKey,
} from "./cache-identity.ts";

export type {
  CacheStaleReason,
  CacheFreshnessResult,
  DeclaredInvalidationResult,
} from "./cache-invalidation.ts";
export {
  CACHE_STALE_REASONS,
  isCacheStaleReason,
  evaluateCacheFreshness,
  evaluateDeclaredInvalidation,
} from "./cache-invalidation.ts";

export type { JobStorageAuthorization } from "./worker-storage.ts";
export {
  isValidJobScopeId,
  createJobStorageAuthorization,
  isWorkerWriteAuthorized,
} from "./worker-storage.ts";

export type { WorkerTerminalOutcome, CandidateAdoptionStatus } from "./lifecycle.ts";
export {
  WORKER_TERMINAL_OUTCOMES,
  isWorkerTerminalOutcome,
  CANDIDATE_ADOPTION_STATUSES,
  resolveCandidateAdoptionStatus,
} from "./lifecycle.ts";

export type {
  SourceStorageMode,
  SourceStorageModeSelectionState,
} from "./source-storage-mode.ts";
export {
  SOURCE_STORAGE_MODES,
  isSourceStorageMode,
  SOURCE_STORAGE_MODE_SELECTION_STATE,
} from "./source-storage-mode.ts";

export type { CacheScratchPrivacyPolicy } from "./privacy-policy.ts";
export { CACHE_SCRATCH_PRIVACY_POLICY } from "./privacy-policy.ts";
