/**
 * Execution resource-budget foundation for the RSP-5 process-isolated
 * backend (process-runner.ts). Parallels resource-budget.ts's own
 * worker_threads budget, reusing its `isPositiveFiniteNumber` predicate
 * (the single source of truth for what counts as a valid positive
 * duration/size in either budget), but maps to `child_process.fork()`
 * options instead of Worker `resourceLimits`.
 *
 * Honesty about scope: `maxOldGenerationSizeMb`, when provided, maps to
 * the CHILD PROCESS's own `--max-old-space-size` V8 flag (via
 * `execArgv`), bounding that process's own V8 heap. This is NOT a
 * total-OS-process hard memory sandbox either -- native-addon/off-heap
 * allocations are not covered -- but unlike a worker thread's
 * `resourceLimits` (RSP-2D baseline §11), a runaway/OOM child OS process
 * cannot, by construction, crash or corrupt the HOST process's own heap:
 * the two are separate OS processes with separate address spaces. That
 * host-crash-containment property is exactly why RSP-5 requires this
 * backend for the large-source route -- see
 * docs/security/RSP-5_LARGE_SOURCE_PROCESS_ISOLATION.md.
 *
 * `timeoutMs` is enforced by process-runner.ts via a host-side timer plus
 * `ChildProcess#kill()` (escalating to `SIGKILL` if the child does not
 * exit within `killGracePeriodMs`), not by any V8/OS-native execution-time
 * limit -- exactly mirroring RSP-2D's own documented honesty about
 * `timeoutMs` enforcement.
 */

import { isPositiveFiniteNumber } from "./resource-budget.ts";
import type { ProcessingJobFailureInfo } from "./terminal-state.ts";

export interface ProcessIsolatedJobResourceBudget {
  /** Maximum wall-clock runtime for the job, in milliseconds. Required. */
  readonly timeoutMs: number;
  /** Maps to the child's `--max-old-space-size=<N>` V8 flag, when provided. */
  readonly maxOldGenerationSizeMb?: number;
  /**
   * Grace period after `kill()` (SIGTERM-equivalent) before this runner
   * escalates to a forceful `kill("SIGKILL")` if the child has not yet
   * physically exited. Required so a child stalled inside a long
   * synchronous operation (e.g. `JSON.parse` on a hostile payload) --
   * which cannot cooperatively check a cancellation flag -- is still
   * reliably reaped rather than left to linger indefinitely. Defaults to
   * 3000ms when omitted (see `DEFAULT_KILL_GRACE_PERIOD_MS`).
   */
  readonly killGracePeriodMs?: number;
}

export const DEFAULT_KILL_GRACE_PERIOD_MS = 3000;

export interface ProcessResourceBudgetValidationResult {
  readonly valid: boolean;
  readonly diagnostics: readonly ProcessingJobFailureInfo[];
}

/**
 * Validates a {@link ProcessIsolatedJobResourceBudget} BEFORE any child
 * process is spawned. An invalid budget must never reach
 * `child_process.fork(...)`.
 */
export function validateProcessResourceBudget(
  budget: ProcessIsolatedJobResourceBudget,
): ProcessResourceBudgetValidationResult {
  const diagnostics: ProcessingJobFailureInfo[] = [];

  if (!isPositiveFiniteNumber(budget.timeoutMs)) {
    diagnostics.push({
      code: "INVALID_TIMEOUT_MS",
      message: "resourceBudget.timeoutMs must be a positive, finite number of milliseconds.",
    });
  }
  if (budget.maxOldGenerationSizeMb !== undefined && !isPositiveFiniteNumber(budget.maxOldGenerationSizeMb)) {
    diagnostics.push({
      code: "INVALID_RESOURCE_LIMIT",
      message: "resourceBudget.maxOldGenerationSizeMb must be a positive, finite number of megabytes when provided.",
    });
  }
  if (budget.killGracePeriodMs !== undefined && !isPositiveFiniteNumber(budget.killGracePeriodMs)) {
    diagnostics.push({
      code: "INVALID_RESOURCE_LIMIT",
      message: "resourceBudget.killGracePeriodMs must be a positive, finite number of milliseconds when provided.",
    });
  }

  return { valid: diagnostics.length === 0, diagnostics };
}

/**
 * Deterministically maps a (pre-validated) budget's V8-heap field to the
 * child's `execArgv`. `timeoutMs`/`killGracePeriodMs` are intentionally
 * excluded -- both are enforced by the runner's own host-side timer, not
 * by a fork option.
 */
export function mapProcessResourceBudgetToExecArgv(budget: ProcessIsolatedJobResourceBudget): readonly string[] {
  if (budget.maxOldGenerationSizeMb === undefined) {
    return [];
  }
  return [`--max-old-space-size=${String(budget.maxOldGenerationSizeMb)}`];
}
