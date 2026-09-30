/**
 * RSP-6G-B1: the shared, side-effect-free wire contract between
 * `asset-safe-cleanup-worker.ts` (the actual worker-thread entry point --
 * calls `runProcessingWorker()` at module load, so it can never be imported
 * as an ordinary value module) and `asset-safe-cleanup-job.ts` (host-side
 * code that starts the job and must validate its result). Mirrors
 * `geometry-preparation-worker-protocol.ts`'s own split and payload shape
 * exactly: a `.glb`/`.gltf` discriminated payload carrying already-admitted
 * bytes/JSON plus an already-resolved, already-governed external-resource
 * map -- the worker never receives raw filesystem access or a network
 * capability.
 *
 * NO DERIVED GLB OUTPUT: the worker's live derived `Document` -- including
 * whatever proven-safe prune/dedup it applied -- is never serialized or
 * written back out, and never adopted as canonical. The wire result is the
 * validated cleanup EVIDENCE (`AssetSafeCleanupEvidence`) only.
 */
import { findAssetSafeCleanupEvidenceInvalidity } from "@retrostage-prep/geometry";
import type { AssetSafeCleanupEvidence } from "@retrostage-prep/geometry";

/** RSP-6G-B1: the closed failure vocabulary of one cleanup pass. Every one of these leaves the derived Document unusable for downstream cleanup claims -- the caller fails the operation closed. */
export type AssetSafeCleanupFailureCode =
  | "RESOURCE_LIMIT"
  | "INVALID_SNAPSHOT"
  | "APPLICATION_PRECONDITION_FAILED"
  | "APPLICATION_VERIFICATION_FAILED"
  | "NOT_IDEMPOTENT";

/** RSP-6G-B1: explicit, caller-supplied execution-safety budget -- this module never invents a default (mirrors `GeometryAnalysisBudgetWire`'s own discipline). Bounds the fact-projection/hash cost of the cleanup pass. */
export interface AssetSafeCleanupResourceBudget {
  /** Maximum accessors + images + materials the pass may project and analyze. */
  readonly maxResourceCount: number;
  /** Maximum accessor-array bytes + encoded image bytes the pass may hash. */
  readonly maxHashedBytes: number;
}

/** Evidence-only identity the trusted caller already knows for the source being cleaned (never derived or guessed by the worker). */
export interface AssetSafeCleanupSourceIdentity {
  readonly sourceGraphHash: string;
  readonly contentSelectionIdentityValue?: string;
}

export interface AssetSafeCleanupWorkerPayloadGlb {
  readonly format: "glb";
  readonly glbBytes: Uint8Array;
  readonly gltfJson: Record<string, unknown>;
  readonly resourceMap?: Readonly<Record<string, Uint8Array>>;
  readonly identity: AssetSafeCleanupSourceIdentity;
  readonly resourceBudget: AssetSafeCleanupResourceBudget;
}

export interface AssetSafeCleanupWorkerPayloadGltf {
  readonly format: "gltf";
  readonly gltfJson: Record<string, unknown>;
  readonly resourceMap: Readonly<Record<string, Uint8Array>>;
  readonly identity: AssetSafeCleanupSourceIdentity;
  readonly resourceBudget: AssetSafeCleanupResourceBudget;
}

export type AssetSafeCleanupWorkerPayload = AssetSafeCleanupWorkerPayloadGlb | AssetSafeCleanupWorkerPayloadGltf;

export type AssetSafeCleanupWorkerResult =
  | { readonly outcome: "CLEANED"; readonly evidence: AssetSafeCleanupEvidence }
  | { readonly outcome: "CLEANUP_FAILED"; readonly failureCode: AssetSafeCleanupFailureCode; readonly reason: string }
  | { readonly outcome: "BLOCKED_MISSING_REQUIRED_EXTENSION"; readonly extensionName: string }
  | { readonly outcome: "READ_FAILED"; readonly reason: string };

function isUint8Array(value: unknown): value is Uint8Array {
  return value instanceof Uint8Array;
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isResourceMap(value: unknown): value is Readonly<Record<string, Uint8Array>> {
  return isPlainRecord(value) && Object.values(value).every((entry) => isUint8Array(entry));
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === "string" && value.length > 0;
}

function isPositiveSafeInteger(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value > 0;
}

/** Guards a {@link AssetSafeCleanupResourceBudget} (exported for the candidate-worker protocol, which carries the same budget). */
export function isAssetSafeCleanupResourceBudget(value: unknown): value is AssetSafeCleanupResourceBudget {
  return isPlainRecord(value) && isPositiveSafeInteger(value["maxResourceCount"]) && isPositiveSafeInteger(value["maxHashedBytes"]);
}

/** Guards a {@link AssetSafeCleanupSourceIdentity}. */
export function isAssetSafeCleanupSourceIdentity(value: unknown): value is AssetSafeCleanupSourceIdentity {
  if (!isPlainRecord(value) || !isNonEmptyString(value["sourceGraphHash"])) {
    return false;
  }
  return value["contentSelectionIdentityValue"] === undefined || typeof value["contentSelectionIdentityValue"] === "string";
}

export function isAssetSafeCleanupWorkerPayload(value: unknown): value is AssetSafeCleanupWorkerPayload {
  if (!isPlainRecord(value) || !isPlainRecord(value["gltfJson"])) {
    return false;
  }
  if (!isAssetSafeCleanupSourceIdentity(value["identity"]) || !isAssetSafeCleanupResourceBudget(value["resourceBudget"])) {
    return false;
  }
  if (value["format"] === "glb") {
    return isUint8Array(value["glbBytes"]) && (value["resourceMap"] === undefined || isResourceMap(value["resourceMap"]));
  }
  if (value["format"] === "gltf") {
    return isResourceMap(value["resourceMap"]);
  }
  return false;
}

const FAILURE_CODES: ReadonlySet<string> = new Set<AssetSafeCleanupFailureCode>([
  "RESOURCE_LIMIT",
  "INVALID_SNAPSHOT",
  "APPLICATION_PRECONDITION_FAILED",
  "APPLICATION_VERIFICATION_FAILED",
  "NOT_IDEMPOTENT",
]);

/** Guards a failure code (exported for the candidate-worker protocol). */
export function isAssetSafeCleanupFailureCode(value: unknown): value is AssetSafeCleanupFailureCode {
  return typeof value === "string" && FAILURE_CODES.has(value);
}

/** Guards a cleanup evidence value crossing a worker boundary (full structural validation via the pure package's own guard). */
export function isAssetSafeCleanupEvidence(value: unknown): value is AssetSafeCleanupEvidence {
  return findAssetSafeCleanupEvidenceInvalidity(value) === undefined;
}

export function isAssetSafeCleanupWorkerResult(value: unknown): value is AssetSafeCleanupWorkerResult {
  if (!isPlainRecord(value)) {
    return false;
  }
  switch (value["outcome"]) {
    case "CLEANED":
      return isAssetSafeCleanupEvidence(value["evidence"]);
    case "CLEANUP_FAILED":
      return isAssetSafeCleanupFailureCode(value["failureCode"]) && typeof value["reason"] === "string";
    case "BLOCKED_MISSING_REQUIRED_EXTENSION":
      return isNonEmptyString(value["extensionName"]);
    case "READ_FAILED":
      return typeof value["reason"] === "string";
    default:
      return false;
  }
}
