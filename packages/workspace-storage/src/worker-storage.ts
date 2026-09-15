/**
 * Worker storage authorization and job-scope safety (RSP-2F, Source 17
 * §18, §10; hardened by RSP-2F-CORR1 blocker 1).
 *
 * Workers may write only to job-authorized CACHE/TEMP_SCRATCH storage.
 * This module makes that rule mechanically observable and checkable; it
 * does not implement any actual scratch directory layout or spawn worker
 * threads (that remains RSP-2D's `processing-jobs` package).
 *
 * `JobStorageAuthorization` is deliberately OPAQUE/factory-only
 * (RSP-2F-CORR1): it is a module-private `unique symbol`-branded type, the
 * same narrow pattern already accepted for RSP-2D's `ProcessingJobId`
 * (`packages/processing-jobs/src/job-identity.ts`). An ordinary object
 * literal such as `{ jobId: "x" }` is NOT structurally assignable to
 * `JobStorageAuthorization` -- it is missing the private brand property,
 * which nothing outside this module can name. The only supported way to
 * obtain a value of this type is {@link createJobStorageAuthorization},
 * which validates the job-scope id first. This closes the forgery gap
 * where a caller could previously construct an authorization containing
 * an unvalidated (e.g. traversal-like) job id and have it accepted by
 * {@link isWorkerWriteAuthorized} whenever the requesting id happened to
 * match it.
 */

import type { StorageClass } from "./storage-class.ts";

/** Storage classes a worker may ever be authorized to write to. */
const WORKER_WRITABLE_STORAGE_CLASSES: readonly StorageClass[] = ["CACHE", "TEMP_SCRATCH"];

/**
 * Conservative job-scope identifier policy.
 *
 * Real RSP-2D `ProcessingJobId` values are `node:crypto`'s `randomUUID()`
 * output (lowercase hex + hyphens), which this pattern accepts. Rejects:
 * empty, whitespace-only, ".", "..", any "/" or "\", NUL, and any
 * character outside a narrow alphanumeric/hyphen/underscore token.
 */
const JOB_SCOPE_ID_PATTERN = /^[A-Za-z0-9_-]+$/;

export function isValidJobScopeId(value: unknown): value is string {
  if (typeof value !== "string") return false;
  if (value.length === 0) return false;
  if (value !== value.trim()) return false;
  if (value === "." || value === "..") return false;
  return JOB_SCOPE_ID_PATTERN.test(value);
}

declare const jobStorageAuthorizationBrand: unique symbol;

interface JobStorageAuthorizationShape {
  readonly jobId: string;
}

/**
 * A job-storage authorization for one runtime job. Not a filesystem path
 * itself. Opaque/factory-only (RSP-2F-CORR1): only
 * {@link createJobStorageAuthorization} can produce one -- a plain object
 * literal is not structurally assignable to this type without an explicit
 * unsafe type escape, because the module-private brand below cannot be
 * named outside this file. The phantom brand property is never assigned
 * at runtime; it exists purely as a compile-time nominal-typing guard,
 * the same technique `ProcessingJobId` already uses.
 */
export type JobStorageAuthorization = JobStorageAuthorizationShape & {
  readonly [jobStorageAuthorizationBrand]: true;
};

/**
 * Validates `runtimeJobId` and creates a {@link JobStorageAuthorization}
 * for it. Throws `TypeError` on an unsafe/malformed identifier. Snapshots
 * the validated job id into a fresh, frozen object -- no caller-owned
 * mutable object is retained (the input is a primitive string, which is
 * already immutable, but the returned container is frozen regardless).
 */
export function createJobStorageAuthorization(runtimeJobId: string): JobStorageAuthorization {
  if (!isValidJobScopeId(runtimeJobId)) {
    throw new TypeError(
      `createJobStorageAuthorization: "${String(runtimeJobId)}" is not a valid job-scope identifier.`,
    );
  }
  return Object.freeze({ jobId: runtimeJobId }) as JobStorageAuthorization;
}

/**
 * True only when `requestingJobId` is itself a valid job-scope id AND it
 * matches the authorized job AND `storageClass` is one of the
 * worker-writable classes (CACHE, TEMP_SCRATCH). Fails closed
 * (RSP-2F-CORR1): a malformed/unsafe `requestingJobId` is always denied,
 * even if it happens to equal the authorized job's raw string value. A
 * different job id, or any other storage class (SOURCE,
 * CANONICAL_PROJECT_DATA, DERIVED_CANDIDATE, ADOPTED_PREPARED_OUTPUT,
 * EXPORT, EVIDENCE_PROVENANCE_ATTACHMENT), is always denied -- workers
 * never get direct canonical/adoption authority.
 */
export function isWorkerWriteAuthorized(
  authorization: JobStorageAuthorization,
  requestingJobId: string,
  storageClass: StorageClass,
): boolean {
  if (!isValidJobScopeId(requestingJobId)) return false;
  if (requestingJobId !== authorization.jobId) return false;
  return (WORKER_WRITABLE_STORAGE_CLASSES as readonly string[]).includes(storageClass);
}
