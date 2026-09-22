/**
 * RSP-5 prompt §16 ("Khronos Validator integration"): the worker-thread
 * module that actually invokes the official Khronos glTF Validator
 * (`gltf-validator`), run through `@retrostage-prep/processing-jobs`'s
 * bounded single-job worker isolation (see that package's runner.ts /
 * worker-runtime.ts).
 *
 * This module NEVER touches the filesystem and NEVER performs network
 * I/O: every byte it validates -- the root asset and every external
 * resource the validator may ask for -- is supplied in its job payload by
 * trusted host code (validator-job.ts), which itself only ever hands over
 * bytes already admitted by `preflight.ts`'s bounded read and
 * `resource-graph.ts`'s governed, containment-checked resource
 * resolution. `externalResourceFunction` below resolves EXCLUSIVELY from
 * that pre-admitted resource map: a URI the validator requests that is
 * not present in the map is rejected, never fetched, read from disk, or
 * silently substituted -- exactly the "unknown/missing/blocked reference
 * fails visibly" behavior RSP-5 requires.
 *
 * The raw validator report is returned as-is; normalization into
 * `InspectionDiagnostic[]` (severity mapping, timestamp/URI stripping,
 * deterministic sort, diagnostic-count capping) is
 * `@retrostage-prep/inspection`'s `translateValidatorReport`, called by
 * host-side code (validator-job.ts) once the job's raw result is back on
 * the orchestrating side -- this worker module never imports or
 * duplicates that normalization logic.
 *
 * This module calls `runProcessingWorker()` at load time (see
 * `@retrostage-prep/processing-jobs`'s worker-runtime.ts): it is a worker
 * ENTRY POINT, selected only by URL through
 * `createIntakeTrustedWorkerEntrypoints()` (validator-job.ts), never
 * imported as an ordinary value module by host code -- doing so would
 * throw immediately outside a worker thread. Shared types/guards live in
 * the side-effect-free validator-worker-protocol.ts specifically so host
 * code can depend on them without ever loading this file.
 */

import { validateBytes } from "gltf-validator";

import { runProcessingWorker } from "@retrostage-prep/processing-jobs";

import {
  isValidatorWorkerPayload,
  VALIDATOR_WORKER_MAX_INTERNAL_ISSUES,
  type ValidatorWorkerResult,
} from "./validator-worker-protocol.ts";

function buildExternalResourceFunction(
  resourceMap: Readonly<Record<string, Uint8Array>>,
): (uri: string) => Promise<Uint8Array> {
  return (uri: string): Promise<Uint8Array> => {
    // Own-property-safe lookup: an inherited Object.prototype name (e.g.
    // "toString", "constructor", "__proto__") must never resolve to
    // anything other than "not an admitted resource".
    if (!Object.hasOwn(resourceMap, uri)) {
      return Promise.reject(
        new Error(
          `"${uri}" is not an admitted external resource: only resources already resolved and governed by the intake resource-graph step may be loaded during validation.`,
        ),
      );
    }
    return Promise.resolve(resourceMap[uri] as Uint8Array);
  };
}

runProcessingWorker(async (context) => {
  if (!isValidatorWorkerPayload(context.payload)) {
    throw new Error(
      "validator-worker received a payload that does not match the expected ValidatorWorkerPayload contract.",
    );
  }
  const payload = context.payload;

  try {
    const report: unknown = await validateBytes(payload.rootBytes, {
      uri: payload.uri,
      format: payload.format,
      writeTimestamp: false,
      maxIssues: VALIDATOR_WORKER_MAX_INTERNAL_ISSUES,
      externalResourceFunction: buildExternalResourceFunction(payload.resourceMap),
    });
    const result: ValidatorWorkerResult = { outcome: "REPORT", report };
    return result;
  } catch (error) {
    // Per gltf-validator's own contract, validateBytes() rejects only
    // when its arguments were invalid or the asset's format could not be
    // detected -- a normal validation failure (malformed glTF content)
    // instead resolves with a report full of "error"-severity issues.
    // This rejection path is therefore itself informative evidence
    // (VALIDATOR_REJECTED), never silently swallowed and never rethrown
    // as an opaque worker crash.
    const result: ValidatorWorkerResult = {
      outcome: "VALIDATOR_REJECTED",
      reason: error instanceof Error ? error.message : String(error),
    };
    return result;
  }
});
