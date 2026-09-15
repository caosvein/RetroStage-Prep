/**
 * Source-17 semantic storage classes and their storage policy (RSP-2F;
 * corrected by RSP-2F-CORR1 blocker 3).
 *
 * These eight classes are the physical-layout-agnostic vocabulary Source 17
 * requires before any on-disk layout is frozen (see Source 17 §2, §25).
 * They classify *meaning*, not filesystem location: two classes may
 * eventually share a physical root without sharing semantic ownership.
 *
 * This module intentionally implements only the policy invariants Source 17
 * §5-§12 and §17 require at this foundation stage -- it does not implement
 * an actual cleanup scheduler, disk budget, or physical layout. See this
 * package's `index.ts` module doc for the full non-goals list.
 *
 * RSP-2F-CORR1 note: an earlier revision of this module included a generic
 * `isExplicitDiscardAllowed` field on every class's policy record. Source
 * 17 does not actually freeze a universal "may this class ever be
 * explicitly discarded?" rule for SOURCE, ADOPTED_PREPARED_OUTPUT, EXPORT,
 * or EVIDENCE_PROVENANCE_ATTACHMENT -- only CACHE's disposability and
 * DERIVED_CANDIDATE's explicit-discard-allowed fact are canonically
 * established. That generic field has been removed; only
 * DERIVED_CANDIDATE's narrow, canonically-supported fact is represented,
 * via {@link DERIVED_CANDIDATE_EXPLICIT_DISCARD_ALLOWED} below, outside the
 * generic per-class policy matrix.
 */

const STORAGE_CLASS_VALUES = [
  "SOURCE",
  "CANONICAL_PROJECT_DATA",
  "CACHE",
  "DERIVED_CANDIDATE",
  "ADOPTED_PREPARED_OUTPUT",
  "TEMP_SCRATCH",
  "EXPORT",
  "EVIDENCE_PROVENANCE_ATTACHMENT",
] as const;

/** Source-17 semantic storage classes (repository-compatible machine tokens). */
export type StorageClass = (typeof STORAGE_CLASS_VALUES)[number];

export const STORAGE_CLASSES: readonly StorageClass[] = STORAGE_CLASS_VALUES;

export function isStorageClass(value: unknown): value is StorageClass {
  return typeof value === "string" && (STORAGE_CLASS_VALUES as readonly string[]).includes(value);
}

/**
 * Per-class storage policy. Deliberately minimal: only the canonical
 * physical invariants Source 17 actually freezes at this foundation stage
 * (canonical authority, durable-adopted-output authority, and automatic-
 * cleanup eligibility). Cache size/retention/LRU policy is explicitly out
 * of scope (Source 15 places it at PRODUCTION maturity), and a generic
 * per-class "explicit discard" rule is deliberately NOT represented here
 * (RSP-2F-CORR1 blocker 3) -- see {@link DERIVED_CANDIDATE_EXPLICIT_DISCARD_ALLOWED}
 * for the one class-specific fact Source 17 does establish.
 */
export interface StorageClassPolicy {
  readonly storageClass: StorageClass;
  /** True only for CANONICAL_PROJECT_DATA. No other class may ever be treated as canonical domain authority. */
  readonly isCanonicalAuthority: boolean;
  /** True only for ADOPTED_PREPARED_OUTPUT. Cache/candidates/temp may never be classified as this. */
  readonly isDurableAdoptedOutputAuthority: boolean;
  /** Default automatic-cleanup/GC eligibility. Only CACHE and TEMP_SCRATCH are eligible by default. */
  readonly isAutomaticCleanupEligible: boolean;
  readonly notes: string;
}

const STORAGE_CLASS_POLICIES: Readonly<Record<StorageClass, StorageClassPolicy>> = {
  SOURCE: {
    storageClass: "SOURCE",
    isCanonicalAuthority: false,
    isDurableAdoptedOutputAuthority: false,
    isAutomaticCleanupEligible: false,
    notes:
      "External/original translation input. Non-destructive by default; never automatically cleaned merely because cache/output is removed. Source 17 does not freeze a universal explicit-discard rule for this class.",
  },
  CANONICAL_PROJECT_DATA: {
    storageClass: "CANONICAL_PROJECT_DATA",
    isCanonicalAuthority: true,
    isDurableAdoptedOutputAuthority: false,
    isAutomaticCleanupEligible: false,
    notes:
      "Canonical domain authority once RSP-3 creates it (project identity, source records, recipes, variants, diagnostics/provenance references, adopted-output references). Never cache; never an automatic-cleanup target.",
  },
  CACHE: {
    storageClass: "CACHE",
    isCanonicalAuthority: false,
    isDurableAdoptedOutputAuthority: false,
    isAutomaticCleanupEligible: true,
    notes:
      "Derived, noncanonical, disposable, reconstructable by contract from admitted source + canonical intent/toolchain. Deleting it must not change project meaning.",
  },
  DERIVED_CANDIDATE: {
    storageClass: "DERIVED_CANDIDATE",
    isCanonicalAuthority: false,
    isDurableAdoptedOutputAuthority: false,
    isAutomaticCleanupEligible: false,
    notes:
      "Noncanonical translation-job output pending review. May be explicitly discarded (see DERIVED_CANDIDATE_EXPLICIT_DISCARD_ALLOWED); is not automatically adopted; is NOT automatically cleanup-eligible merely because it is derived (conservative by design).",
  },
  ADOPTED_PREPARED_OUTPUT: {
    storageClass: "ADOPTED_PREPARED_OUTPUT",
    isCanonicalAuthority: false,
    isDurableAdoptedOutputAuthority: true,
    isAutomaticCleanupEligible: false,
    notes:
      "Project-recognized prepared result. Durable relative to cache; not automatically disposable; not equivalent to export. Cannot be created merely by worker success (see lifecycle.ts). Source 17 does not freeze a universal explicit-discard rule for this class.",
  },
  TEMP_SCRATCH: {
    storageClass: "TEMP_SCRATCH",
    isCanonicalAuthority: false,
    isDurableAdoptedOutputAuthority: false,
    isAutomaticCleanupEligible: true,
    notes:
      "Transient in-progress writes/worker intermediates. Noncanonical, automatic-cleanup eligible; never a durable canonical reference target.",
  },
  EXPORT: {
    storageClass: "EXPORT",
    isCanonicalAuthority: false,
    isDurableAdoptedOutputAuthority: false,
    isAutomaticCleanupEligible: false,
    notes:
      "User-visible downstream artifact. Not internal cache; not automatically cleaned. Source 17 does not freeze a universal explicit-discard rule for this class.",
  },
  EVIDENCE_PROVENANCE_ATTACHMENT: {
    storageClass: "EVIDENCE_PROVENANCE_ATTACHMENT",
    isCanonicalAuthority: false,
    isDurableAdoptedOutputAuthority: false,
    isAutomaticCleanupEligible: false,
    notes:
      "License text, webpage snapshots, invoices, creator notes. Distinct from source and cache; not an automatic-cleanup target by default. Source 17 does not freeze a universal explicit-discard rule for this class.",
  },
};

const STORAGE_CLASS_POLICY_LIST: readonly StorageClassPolicy[] = STORAGE_CLASS_VALUES.map(
  (storageClass) => STORAGE_CLASS_POLICIES[storageClass],
);

export function getStorageClassPolicy(storageClass: StorageClass): StorageClassPolicy {
  return STORAGE_CLASS_POLICIES[storageClass];
}

export function listStorageClassPolicies(): readonly StorageClassPolicy[] {
  return STORAGE_CLASS_POLICY_LIST;
}

export function isAutomaticCleanupEligible(storageClass: StorageClass): boolean {
  return STORAGE_CLASS_POLICIES[storageClass].isAutomaticCleanupEligible;
}

export function isCanonicalAuthority(storageClass: StorageClass): boolean {
  return STORAGE_CLASS_POLICIES[storageClass].isCanonicalAuthority;
}

export function isDurableAdoptedOutputAuthority(storageClass: StorageClass): boolean {
  return STORAGE_CLASS_POLICIES[storageClass].isDurableAdoptedOutputAuthority;
}

/**
 * RSP-2F-CORR1 blocker 3: the ONE canonically-established explicit-discard
 * fact Source 17 actually freezes (§8: "may be discarded without changing
 * source") is DERIVED_CANDIDATE's. It is represented here as a narrow,
 * class-specific constant -- deliberately NOT a generic per-class
 * `isExplicitDiscardAllowed` policy field, and deliberately NOT extended
 * into any claim about SOURCE, EXPORT, ADOPTED_PREPARED_OUTPUT, or
 * EVIDENCE_PROVENANCE_ATTACHMENT explicit-deletion semantics, which Source
 * 17 leaves unfrozen.
 */
export const DERIVED_CANDIDATE_EXPLICIT_DISCARD_ALLOWED = true as const;
