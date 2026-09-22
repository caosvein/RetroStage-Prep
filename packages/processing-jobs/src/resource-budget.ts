/**
 * Execution resource-budget foundation (RSP-2D).
 *
 * This is an EXECUTION budget, not a domain-input budget: it bounds how
 * long a job may run and (where Node's Worker `resourceLimits` support it)
 * how much V8 heap/stack a worker thread may use. It deliberately does not
 * know about meshes, textures, triangle counts, or any other
 * translation-domain concept — those checks belong to future intake and
 * translation packages that can consume this foundation.
 *
 * Honesty about scope: Node's `resourceLimits` bound the worker thread's
 * own V8 isolate (old/young generation heap, code range, and stack size).
 * They are NOT a total-process hard memory sandbox — native addons,
 * off-heap/external allocations, and the process's other threads are not
 * covered. `timeoutMs` is enforced by this package via a host-side timer
 * plus `Worker#terminate()`, not by a Node/V8-native execution-time limit.
 */

import type { WorkerOptions } from "node:worker_threads";
import type { ProcessingJobFailureInfo } from "./terminal-state.ts";

export interface ProcessingJobResourceBudget {
  /** Maximum wall-clock runtime for the job, in milliseconds. Required. */
  readonly timeoutMs: number;
  /** Maps to Worker `resourceLimits.maxOldGenerationSizeMb`, when provided. */
  readonly maxOldGenerationSizeMb?: number;
  /** Maps to Worker `resourceLimits.maxYoungGenerationSizeMb`, when provided. */
  readonly maxYoungGenerationSizeMb?: number;
  /** Maps to Worker `resourceLimits.codeRangeSizeMb`, when provided. */
  readonly codeRangeSizeMb?: number;
  /** Maps to Worker `resourceLimits.stackSizeMb`, when provided. */
  readonly stackSizeMb?: number;
}

/**
 * Exported (originally module-private under RSP-2D) so the RSP-5
 * process-isolated backend (process-resource-budget.ts) can reuse the
 * exact same positive-finite-number validation rule rather than
 * duplicating it -- both budgets share this one predicate as their
 * single source of truth.
 */
export function isPositiveFiniteNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value) && value > 0;
}

export interface ResourceBudgetValidationResult {
  readonly valid: boolean;
  readonly diagnostics: readonly ProcessingJobFailureInfo[];
}

/**
 * Validates a {@link ProcessingJobResourceBudget} BEFORE any worker is
 * spawned. An invalid budget must never reach `new Worker(...)`.
 */
export function validateResourceBudget(
  budget: ProcessingJobResourceBudget,
): ResourceBudgetValidationResult {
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
  if (budget.maxYoungGenerationSizeMb !== undefined && !isPositiveFiniteNumber(budget.maxYoungGenerationSizeMb)) {
    diagnostics.push({
      code: "INVALID_RESOURCE_LIMIT",
      message: "resourceBudget.maxYoungGenerationSizeMb must be a positive, finite number of megabytes when provided.",
    });
  }
  if (budget.codeRangeSizeMb !== undefined && !isPositiveFiniteNumber(budget.codeRangeSizeMb)) {
    diagnostics.push({
      code: "INVALID_RESOURCE_LIMIT",
      message: "resourceBudget.codeRangeSizeMb must be a positive, finite number of megabytes when provided.",
    });
  }
  if (budget.stackSizeMb !== undefined && !isPositiveFiniteNumber(budget.stackSizeMb)) {
    diagnostics.push({
      code: "INVALID_RESOURCE_LIMIT",
      message: "resourceBudget.stackSizeMb must be a positive, finite number of megabytes when provided.",
    });
  }

  return { valid: diagnostics.length === 0, diagnostics };
}

/**
 * Deterministically maps a (pre-validated) {@link ProcessingJobResourceBudget}
 * to the `resourceLimits` field of Node's `WorkerOptions`. `timeoutMs` is
 * intentionally excluded — it is enforced by the runner's own host-side
 * timer, not by a Worker construction option.
 */
export function mapResourceBudgetToWorkerOptions(
  budget: ProcessingJobResourceBudget,
): Pick<WorkerOptions, "resourceLimits"> {
  const resourceLimits: NonNullable<WorkerOptions["resourceLimits"]> = {};

  if (budget.maxOldGenerationSizeMb !== undefined) {
    resourceLimits.maxOldGenerationSizeMb = budget.maxOldGenerationSizeMb;
  }
  if (budget.maxYoungGenerationSizeMb !== undefined) {
    resourceLimits.maxYoungGenerationSizeMb = budget.maxYoungGenerationSizeMb;
  }
  if (budget.codeRangeSizeMb !== undefined) {
    resourceLimits.codeRangeSizeMb = budget.codeRangeSizeMb;
  }
  if (budget.stackSizeMb !== undefined) {
    resourceLimits.stackSizeMb = budget.stackSizeMb;
  }

  return Object.keys(resourceLimits).length > 0 ? { resourceLimits } : {};
}
