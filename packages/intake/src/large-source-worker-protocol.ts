/**
 * RSP-5 large-source route: the payload/result contract between
 * large-source-job.ts (host) and large-source-worker.ts (the trusted,
 * process-isolated entrypoint run through
 * `@retrostage-prep/processing-jobs`' `ProcessIsolatedJobRunner`). Data-
 * only, exactly like every other processing-jobs payload/result shape
 * (validator-worker-protocol.ts, gltf-transform-worker-protocol.ts).
 *
 * The worker is treated as an untrusted peer for protocol-shape purposes,
 * exactly like every other worker in this package:
 * {@link isLargeSourceWorkerResult} re-validates its returned value's
 * structure before large-source-job.ts ever trusts it as a real
 * `PreflightAdmitted`/`PreflightBlocked` result.
 */

import type { IntakePreflightBudget, PreflightAdmitted, PreflightBlocked } from "./preflight.ts";

export interface LargeSourceWorkerPayload {
  readonly rootFilePath: string;
  /**
   * The large-source route's own, higher root-JSON byte-size admission
   * ceiling -- NEVER a change to `preflightBudget.maxRootJsonBytes`
   * itself (that budget, and every other field on it, stays exactly as
   * the ordinary in-process preflight path enforces it).
   */
  readonly maxLargeRootJsonBytes: number;
  /** The SAME structural/extension budget the ordinary preflight path enforces -- reused unchanged. */
  readonly preflightBudget: IntakePreflightBudget;
}

export type LargeSourceWorkerResult =
  | { readonly admitted: true; readonly preflight: PreflightAdmitted }
  | { readonly admitted: false; readonly blocked: PreflightBlocked };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function isDiagnosticsArray(value: unknown): value is readonly unknown[] {
  return Array.isArray(value);
}

function isPreflightBlockedShape(value: unknown): value is PreflightBlocked {
  if (!isRecord(value)) return false;
  const validKinds = ["BLOCKED_INVALID_SOURCE", "BLOCKED_RESOURCE_BUDGET", "BLOCKED_UNSUPPORTED_SOURCE_FEATURE", "RESOURCE_MISSING"];
  return typeof value.kind === "string" && validKinds.includes(value.kind) && isDiagnosticsArray(value.diagnostics);
}

function isPreflightAdmittedShape(value: unknown): value is PreflightAdmitted {
  if (!isRecord(value)) return false;
  return (
    value.kind === "ADMITTED_FOR_FULL_INSPECTION" &&
    (value.detectedFormat === "GLB" || value.detectedFormat === "GLTF") &&
    typeof value.rootContainerBytes === "number" &&
    typeof value.rootJsonBytes === "number" &&
    typeof value.rootMtimeMs === "number" &&
    typeof value.rootJsonHash === "string" &&
    typeof value.declaredAssetVersion === "string" &&
    isRecord(value.gltfJson) &&
    (value.fileTypeMimeEvidence === undefined || typeof value.fileTypeMimeEvidence === "string") &&
    isDiagnosticsArray(value.diagnostics)
  );
}

/**
 * Structurally re-validates a large-source worker's raw result before it
 * is ever trusted -- the worker is an untrusted peer for protocol-shape
 * purposes, exactly like every other `processing-jobs` worker in this
 * package (see validator-job.ts / gltf-transform-job.ts's own precedent).
 */
export function isLargeSourceWorkerResult(value: unknown): value is LargeSourceWorkerResult {
  if (!isRecord(value)) return false;
  if (value.admitted === true) return isPreflightAdmittedShape(value.preflight);
  if (value.admitted === false) return isPreflightBlockedShape(value.blocked);
  return false;
}
