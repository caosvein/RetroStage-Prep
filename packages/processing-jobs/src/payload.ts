/**
 * Worker-safe payload validation (RSP-2D).
 *
 * Worker input must be explicitly structured-clone compatible: this
 * package validates that BEFORE spawning a worker, using the built-in
 * `structuredClone` global as the clonability proof (the same algorithm
 * Node's `worker_threads` message-passing itself uses). A payload that
 * cannot be cloned never reaches `new Worker(...)` — it fails explicitly
 * with a deterministic diagnostic instead.
 *
 * This deliberately never serializes functions, never accepts arbitrary
 * code strings, and never silently `JSON.stringify`s a value merely to
 * force it through the boundary — the protocol stays data-oriented.
 */

import type { ProcessingJobFailureInfo } from "./terminal-state.ts";

export type PayloadCloneCheckResult =
  | { readonly cloneable: true }
  | { readonly cloneable: false; readonly diagnostic: ProcessingJobFailureInfo };

/** Checks whether `payload` can safely cross the worker_threads boundary. */
export function checkPayloadCloneable(payload: unknown): PayloadCloneCheckResult {
  try {
    structuredClone(payload);
    return { cloneable: true };
  } catch (error) {
    return {
      cloneable: false,
      diagnostic: {
        code: "UNCLONEABLE_PAYLOAD",
        message: `Processing job payload failed structured-clone validation: ${
          error instanceof Error ? error.message : String(error)
        }`,
      },
    };
  }
}
