/**
 * RSP-5 prompt §16: shared, side-effect-free wire contract between
 * `validator-worker.ts` (the actual worker-thread entry point, which
 * calls `runProcessingWorker()` at module load and therefore can NEVER be
 * imported as an ordinary value module by host code -- see that module's
 * own doc comment) and `validator-job.ts` (host-side code that starts the
 * job and must validate its result). Mirrors
 * `@retrostage-prep/processing-jobs`'s own protocol.ts split: the wire
 * shape and its runtime guards live in a plain data module, separate from
 * anything that has a load-time side effect.
 */

/**
 * Internal, worker-internal cap on how many issues the validator itself
 * accumulates before stopping (distinct from
 * `@retrostage-prep/inspection`'s
 * `ValidatorTranslationOptions.maxDiagnostics`, which caps the final
 * NORMALIZED diagnostic list host-side, in validator-job.ts). Generous
 * but bounded: large enough that legitimate assets are never truncated at
 * this layer, small enough that a maximally hostile, deliberately
 * error-saturated source cannot force the Dart-compiled validator itself
 * into unbounded internal accumulation before the host ever gets to apply
 * its own tighter cap.
 */
export const VALIDATOR_WORKER_MAX_INTERNAL_ISSUES = 2000;

export interface ValidatorWorkerPayload {
  /** The complete root asset bytes -- a whole GLB file, or a whole `.gltf` JSON file's bytes. Already bounded by the caller's own preflight budget before this payload was built. */
  readonly rootBytes: Uint8Array;
  readonly format: "glb" | "gltf";
  /** Evidence-only label copied into the validator's own report; never used for any resolution or trust decision. */
  readonly uri: string;
  /**
   * Governed external-resource map: declared URI (exactly as it appears
   * in the glTF JSON's `buffers`/`images` entries) -> already-resolved,
   * already-bounded bytes. Built entirely by trusted host code before
   * this job was started -- the worker never resolves a URI against
   * anything else.
   */
  readonly resourceMap: Readonly<Record<string, Uint8Array>>;
}

export type ValidatorWorkerResult =
  | { readonly outcome: "REPORT"; readonly report: unknown }
  | { readonly outcome: "VALIDATOR_REJECTED"; readonly reason: string };

function isUint8Array(value: unknown): value is Uint8Array {
  return value instanceof Uint8Array;
}

function isResourceMap(value: unknown): value is Readonly<Record<string, Uint8Array>> {
  if (typeof value !== "object" || value === null) {
    return false;
  }
  return Object.entries(value as Record<string, unknown>).every(([, entry]) => isUint8Array(entry));
}

export function isValidatorWorkerPayload(value: unknown): value is ValidatorWorkerPayload {
  if (typeof value !== "object" || value === null) {
    return false;
  }
  const candidate = value as Record<string, unknown>;
  return (
    isUint8Array(candidate.rootBytes) &&
    (candidate.format === "glb" || candidate.format === "gltf") &&
    typeof candidate.uri === "string" &&
    isResourceMap(candidate.resourceMap)
  );
}

export function isValidatorWorkerResult(value: unknown): value is ValidatorWorkerResult {
  if (typeof value !== "object" || value === null) {
    return false;
  }
  const candidate = value as Record<string, unknown>;
  if (candidate.outcome === "REPORT") {
    return "report" in candidate;
  }
  if (candidate.outcome === "VALIDATOR_REJECTED") {
    return typeof candidate.reason === "string";
  }
  return false;
}
