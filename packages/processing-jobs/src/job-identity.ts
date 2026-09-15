/**
 * Runtime processing-job identity (RSP-2D).
 *
 * A {@link ProcessingJobId} identifies one in-memory worker-thread
 * execution attempt so host/worker protocol messages can be matched to
 * the job that is actually still active. It is RUNTIME EXECUTION IDENTITY
 * ONLY: it is never canonical asset/project identity, must not be
 * persisted as such, and carries no meaning once the job that produced it
 * has reached a terminal state.
 *
 * The brand is enforced at compile time only, via `processingJobIdBrand`
 * below: a module-private `unique symbol` used as a phantom property. No
 * code outside this module can name that symbol, so a hand-written string
 * is not assignable to {@link ProcessingJobId} — only
 * {@link createProcessingJobId} can produce one. The phantom property is
 * never assigned at runtime.
 */

import { randomUUID } from "node:crypto";

declare const processingJobIdBrand: unique symbol;

export type ProcessingJobId = string & { readonly [processingJobIdBrand]: true };

/** Creates a fresh, unique {@link ProcessingJobId} for one job execution attempt. */
export function createProcessingJobId(): ProcessingJobId {
  return randomUUID() as ProcessingJobId;
}

/**
 * Structural runtime check for {@link ProcessingJobId}-shaped values.
 *
 * This validates only that `value` is a non-empty string — the compile-time
 * brand cannot be checked at runtime. It exists so wire messages received
 * from a worker thread (which cannot see the brand either) can be
 * structurally validated before being treated as carrying a job ID.
 */
export function isProcessingJobId(value: unknown): value is ProcessingJobId {
  return typeof value === "string" && value.length > 0;
}
