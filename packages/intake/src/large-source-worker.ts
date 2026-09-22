/**
 * RSP-5 large-source route: the trusted, process-isolated entrypoint that
 * parses and admits a standalone root `.gltf` JSON too large for the
 * ordinary in-process preflight path's `maxRootJsonBytes` ceiling to
 * admit (the owner's real-world 87,135,103-byte case) -- WITHOUT raising
 * that ceiling itself. Runs inside a genuine, disposable child OS process
 * via `@retrostage-prep/processing-jobs`' `ProcessIsolatedJobRunner`, so a
 * hostile/pathological large JSON's parse/traversal cost is isolated from
 * the host (Electron main) process -- see
 * docs/security/RSP-5_LARGE_SOURCE_PROCESS_ISOLATION.md.
 *
 * SAME SECURITY DISCIPLINE AS THE ORDINARY PATH, NEVER WEAKER: every
 * check here is the EXACT function `preflight.ts`'s own `preflightSource`
 * uses for a normally-sized `.gltf` -- `stripBomAndParseJson`,
 * `checkRequiredExtensionCapability`, `checkStructuralBudget` (imported,
 * never re-implemented) -- with the SAME structural-entry/decoded-
 * accessor budgets, UNCHANGED. Only the raw byte-size admission ceiling
 * this module itself applies (`payload.maxLargeRootJsonBytes`, supplied
 * by the trusted host caller -- see large-source-job.ts) differs from
 * `preflightBudget.maxRootJsonBytes`.
 *
 * LEAST-PRIVILEGE FILESYSTEM AUTHORITY: this module reads exactly one
 * path -- `payload.rootFilePath`, the exact string the trusted host
 * caller supplied -- via the SAME bounded, coherent-snapshot-verified
 * `readBoundedFile` the rest of intake uses. It never resolves, opens, or
 * follows any OTHER path (no external resource resolution happens here --
 * that stays `resource-graph.ts`'s job, back on the host, after this
 * worker's result returns), and it never writes anything to disk itself
 * (its own `process.cwd()` scratch directory, provided by the runner, is
 * unused by this particular worker -- there is nothing this admission
 * step needs to persist).
 *
 * Scope: this route currently covers a standalone `.gltf` JSON root only
 * (the owner's reported case, and the direct cause of
 * `RSP5-INTAKE-PREFLIGHT-009`). A GLB whose JSON CHUNK alone exceeds
 * `maxRootJsonBytes` is not yet routed here -- a recorded, honest
 * follow-on, not silently claimed as covered (see
 * docs/security/RSP-5_LARGE_SOURCE_PROCESS_ISOLATION.md's own "Known
 * limitations" section).
 */

import { stat } from "node:fs/promises";

import { runProcessingChildProcess } from "@retrostage-prep/processing-jobs";

import { readBoundedFile } from "./bounded-read.ts";
import { hashBuffer } from "./content-hash.ts";
import {
  blocked,
  checkRequiredExtensionCapability,
  checkStructuralBudget,
  fileTypeEvidence,
  stripBomAndParseJson,
} from "./preflight.ts";
import type { LargeSourceWorkerPayload, LargeSourceWorkerResult } from "./large-source-worker-protocol.ts";

function isLargeSourceWorkerPayload(value: unknown): value is LargeSourceWorkerPayload {
  if (typeof value !== "object" || value === null) return false;
  const record = value as Record<string, unknown>;
  return (
    typeof record.rootFilePath === "string" &&
    record.rootFilePath.length > 0 &&
    typeof record.maxLargeRootJsonBytes === "number" &&
    typeof record.preflightBudget === "object" &&
    record.preflightBudget !== null
  );
}

runProcessingChildProcess(async (context): Promise<LargeSourceWorkerResult> => {
  if (!isLargeSourceWorkerPayload(context.payload)) {
    return {
      admitted: false,
      blocked: blocked("BLOCKED_INVALID_SOURCE", "RSP5-INTAKE-LARGESOURCE-001", "The large-source worker received a malformed payload."),
    };
  }
  const { rootFilePath, maxLargeRootJsonBytes, preflightBudget } = context.payload;

  let stats;
  try {
    stats = await stat(rootFilePath);
  } catch {
    return {
      admitted: false,
      blocked: blocked("RESOURCE_MISSING", "RSP5-INTAKE-LARGESOURCE-002", `Could not stat "${rootFilePath}": the file is missing or inaccessible.`),
    };
  }
  if (!stats.isFile()) {
    return {
      admitted: false,
      blocked: blocked("RESOURCE_MISSING", "RSP5-INTAKE-LARGESOURCE-003", `"${rootFilePath}" is not a regular file.`),
    };
  }
  if (stats.size > maxLargeRootJsonBytes) {
    return {
      admitted: false,
      blocked: blocked(
        "BLOCKED_RESOURCE_BUDGET",
        "RSP5-INTAKE-LARGESOURCE-004",
        `Root JSON is ${String(stats.size)} bytes, exceeding even the large-source route's own ${String(maxLargeRootJsonBytes)}-byte ceiling.`,
      ),
    };
  }

  context.reportProgress({ completed: 0, total: 3, phase: "reading" });
  const bytes = await readBoundedFile(rootFilePath, stats.size, () => false);

  context.reportProgress({ completed: 1, total: 3, phase: "parsing" });
  const parseResult = stripBomAndParseJson(bytes, "Root file");
  if ("kind" in parseResult) {
    return { admitted: false, blocked: parseResult };
  }

  context.reportProgress({ completed: 2, total: 3, phase: "validating" });
  const capabilityBlock = checkRequiredExtensionCapability(parseResult.json) ?? checkStructuralBudget(parseResult.json, preflightBudget);
  if (capabilityBlock !== undefined) {
    return { admitted: false, blocked: capabilityBlock };
  }

  const fileTypeMime = await fileTypeEvidence(bytes.subarray(0, Math.min(bytes.length, 4100)));
  context.reportProgress({ completed: 3, total: 3, phase: "done" });

  return {
    admitted: true,
    preflight: {
      kind: "ADMITTED_FOR_FULL_INSPECTION",
      detectedFormat: "GLTF",
      rootContainerBytes: stats.size,
      rootJsonBytes: bytes.length,
      rootMtimeMs: stats.mtimeMs,
      rootJsonHash: hashBuffer(bytes),
      declaredAssetVersion: parseResult.declaredAssetVersion,
      gltfJson: parseResult.json,
      ...(fileTypeMime !== undefined ? { fileTypeMimeEvidence: fileTypeMime } : {}),
      diagnostics: [],
    },
  };
});
