/**
 * RSP-5 prompt §12 ("Content-based format detection") and §13 phase 1
 * ("header/root preflight"): a bounded, content-based check of a
 * candidate root file BEFORE any expensive parser, the Khronos validator,
 * or glTF-Transform ever sees the bytes.
 *
 * Hard invariant this module exists to enforce (§1, §12, §13): detection
 * NEVER allocates or reads more than a declared/observed size justifies.
 * A GLB header is read as a small, fixed number of bytes; a GLB's JSON
 * chunk is read only after its own declared length has been checked
 * against both the intake-owned budget AND the file's own observed size
 * (§12: "never allocate declared size just because header says so"). A
 * `.gltf` JSON root is read only after `fs.stat` has already confirmed
 * its size is within budget -- this module never opens a file whose
 * `stat.size` alone already exceeds the container budget.
 *
 * `file-type` (the admitted third-party dependency) is consulted for
 * GLB detection only as corroborating, best-effort EVIDENCE (recorded on
 * the outcome, never authoritative) -- per §12, "`file-type` is
 * best-effort evidence only, Khronos validation remains separate", and
 * this module's own byte-level magic/version/chunk checks are what
 * actually decide the outcome.
 *
 * Outcome naming deliberately reuses the RSP-5 prompt §15 vocabulary for
 * every case that applies to preflight's own narrow scope
 * (`ADMITTED_FOR_FULL_INSPECTION`, `BLOCKED_INVALID_SOURCE`,
 * `BLOCKED_RESOURCE_BUDGET`, `BLOCKED_UNSUPPORTED_SOURCE_FEATURE`,
 * `RESOURCE_MISSING`) -- the remaining §15 outcomes
 * (`ADMITTED_FOR_SOURCE_PREVIEW`, `PREFLIGHT_ONLY_TOO_LARGE`,
 * `PREVIEW_WITHHELD_BY_BUDGET`, `BLOCKED_UNSAFE_REFERENCE`,
 * `SOURCE_CHANGED_DURING_INTAKE`, `CANCELLED`, `TIMED_OUT`,
 * `WORKER_FAILED`, `PREVIEW_FAILED`) belong to later pipeline stages
 * (resource-graph resolution, preview admission, job execution) and are
 * intentionally not produced here.
 */

import { open, stat, type FileHandle } from "node:fs/promises";
import { fileTypeFromBuffer } from "file-type";

import { createInspectionDiagnostic, type InspectionDiagnostic } from "@retrostage-prep/inspection";

import { classifySourceExtensions } from "./extension-gate.ts";
import { hashBuffer } from "./content-hash.ts";
import { assertByteBudget } from "./bounded-read.ts";

export interface IntakePreflightBudget {
  /** Hard cap on the root container's own byte size (the whole GLB file, or the whole `.gltf` JSON file). Checked via `fs.stat` BEFORE any read. */
  readonly maxRootContainerBytes: number;
  /** Hard cap on the root JSON's byte size -- the GLB JSON chunk's declared length, or (for a standalone `.gltf`) the file's own size. */
  readonly maxRootJsonBytes: number;
  /** Conservative decoded accessor allocation ceiling, separate from encoded source size. */
  readonly maxDecodedAccessorBytes?: number;
  readonly maxStructuralEntries?: number;
}

/**
 * Intake-owned default preflight budget (implementation-owned exact
 * numbers per RSP-5 prompt §0 item 6 -- no canonical source names a
 * specific byte figure). Conservative but not exotic: large enough for
 * legitimate production assets, small enough that a hostile multi-GiB
 * declared size is rejected before a single content byte beyond the
 * header is ever read.
 */
export const DEFAULT_INTAKE_PREFLIGHT_BUDGET: IntakePreflightBudget = Object.freeze({
  maxRootContainerBytes: 256 * 1024 * 1024,
  maxRootJsonBytes: 64 * 1024 * 1024,
  maxDecodedAccessorBytes: 128 * 1024 * 1024,
  maxStructuralEntries: 100_000,
});

export const INTAKE_PREFLIGHT_BUDGET_VERSION = "intake-preflight-v2";

/**
 * Exported (originally module-private) so RSP-5's large-source
 * process-isolated route (large-source-worker.ts, running inside
 * `@retrostage-prep/processing-jobs`' `ProcessIsolatedJobRunner`) can
 * reuse this EXACT same structural-budget check -- never a duplicate,
 * possibly-drifting copy of it -- for a root JSON too large for the
 * ordinary in-process preflight path to admit. The budget numbers
 * themselves (`maxDecodedAccessorBytes`/`maxStructuralEntries`) are
 * UNCHANGED by the large-source route; only the raw byte-size admission
 * ceiling this module's own `preflightSource` enforces differs there --
 * see docs/security/RSP-5_LARGE_SOURCE_PROCESS_ISOLATION.md.
 */
export function checkStructuralBudget(json: Record<string, unknown>, budget: IntakePreflightBudget): PreflightBlocked | undefined {
  const maxBytes = budget.maxDecodedAccessorBytes ?? 128 * 1024 * 1024;
  const maxEntries = budget.maxStructuralEntries ?? 100_000;
  assertByteBudget(maxBytes);
  assertByteBudget(maxEntries);
  let entries = 0;
  for (const field of ["accessors", "bufferViews", "buffers", "images", "textures", "materials", "nodes", "meshes", "scenes", "animations", "skins"]) {
    const value = json[field];
    entries += Array.isArray(value) ? value.length : 0;
  }
  if (entries > maxEntries) return blocked("BLOCKED_RESOURCE_BUDGET", "RSP5-INTAKE-PREFLIGHT-018", "Declared structural entries exceed the preflight budget.");
  const widths: Readonly<Record<string, number>> = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT2: 4, MAT3: 9, MAT4: 16 };
  let decodedBytes = 0;
  if (Array.isArray(json.accessors)) {
    for (const entry of json.accessors) {
      if (!isPlainJsonObject(entry)) continue; // Validator will reject malformed entries.
      const width = typeof entry.type === "string" && Object.hasOwn(widths, entry.type) ? widths[entry.type] : undefined;
      if (typeof entry.count !== "number" || width === undefined) continue;
      // Float-width accounting also bounds normalized and sparse expansion.
      const bytes = entry.count * width * 4;
      if (!Number.isSafeInteger(entry.count) || entry.count < 0 || !Number.isSafeInteger(bytes) || bytes > maxBytes - decodedBytes) {
        return blocked("BLOCKED_RESOURCE_BUDGET", "RSP5-INTAKE-PREFLIGHT-019", "Decoded accessor allocation exceeds the preflight budget or cannot be safely represented.");
      }
      decodedBytes += bytes;
    }
  }
  return undefined;
}

const GLB_MAGIC = 0x46546c67; // ASCII "glTF", read as uint32LE
const GLB_CHUNK_TYPE_JSON = 0x4e4f534a; // ASCII "JSON", read as uint32LE
const GLB_SUPPORTED_VERSION = 2;
const GLB_HEADER_BYTES = 12;
const GLB_CHUNK_HEADER_BYTES = 8;
const UTF8_BOM = Buffer.from([0xef, 0xbb, 0xbf]);
const UTF16LE_BOM = Buffer.from([0xff, 0xfe]);
const UTF16BE_BOM = Buffer.from([0xfe, 0xff]);

/**
 * CORR1-E: RSP-5 prompt §11's "coherent snapshot protocol" requires
 * collecting initial file evidence (here), then final file evidence after
 * every admitted resource is actually read, and rejecting the whole
 * candidate if anything changed in between (see `PreflightAdmitted`'s own
 * `rootMtimeMs` doc comment, `resource-graph.ts`'s per-resource final-stat
 * check, and `intake-inspection-candidate.ts`'s own root-file final-stat
 * check -- together these are steps 2/4/5/6 of that protocol; step 1
 * ("discover/normalize the bounded graph") is this module's own parse,
 * and `resource-graph.ts` is where the graph itself is discovered).
 */
export const INTAKE_DETECTED_FORMAT_VALUES = ["GLB", "GLTF"] as const;
export type IntakeDetectedFormat = (typeof INTAKE_DETECTED_FORMAT_VALUES)[number];

/**
 * CORR1 blockers #1/#2 (2026-09-18): an unsupported/unknown declared
 * `extensionsRequired` entry -- including every decoder-dependent
 * compressed-source feature this build admits no decoder for
 * (`KHR_draco_mesh_compression`, `EXT_meshopt_compression`,
 * `KHR_texture_basisu`) -- must produce a candidate-level BLOCKED outcome,
 * never `ADMITTED_FOR_FULL_INSPECTION`/`INSPECTED` (see
 * `checkRequiredExtensionCapability` below). This module now performs
 * that check itself, during preflight, using `extension-gate.ts`'s
 * `classifySourceExtensions` -- the SAME single source of truth
 * `assembleInspectionResult` later records on an admitted candidate's own
 * `extensionUsage`, never a second, possibly-drifting copy of the
 * capability table. Placing the check here (rather than after preflight,
 * inside `intake-inspection-candidate.ts`) gives an explicit, structural
 * "zero-call" proof for free: this module imports no worker/job/
 * validator module at all (see the top of this file's own doc comment),
 * so a check that runs entirely inside `preflightSource`/`preflightGlb`
 * is categorically incapable of ever invoking the Khronos Validator or
 * constructing a glTF-Transform `Document` -- there is no import path by
 * which it could. `intake-inspection-candidate.test.ts` and
 * `preflight-extension-capability.test.ts` additionally prove this at the
 * orchestration level via the `onWorkerJobStart` test-observability hook.
 */

/**
 * Exported (originally module-private) for the same reason as
 * {@link PreflightBlocked} below -- RSP-5's large-source-job.ts adapter
 * synthesizes a value of this exact shape from large-source-worker.ts's
 * own (independently re-validated) result, so the rest of the intake
 * pipeline (`intake-inspection-candidate.ts`) can consume a
 * large-source-admitted result through the SAME `IntakePreflightResult`
 * contract every other admitted source already uses, with zero special
 * casing downstream.
 */
export interface PreflightAdmitted {
  readonly kind: "ADMITTED_FOR_FULL_INSPECTION";
  readonly detectedFormat: IntakeDetectedFormat;
  readonly rootContainerBytes: number;
  readonly rootJsonBytes: number;
  /**
   * RSP-5 prompt §11's "coherent snapshot protocol" step 2 ("collect
   * initial file evidence"): the root file's own `stat().mtimeMs` at the
   * moment preflight first admitted it -- BEFORE the root is read again in
   * full by `intake-inspection-candidate.ts` (for the worker payload's
   * `rootBytes`). The caller compares this against a fresh stat taken
   * right after that full read and resolves the whole candidate
   * `SOURCE_CHANGED_DURING_INTAKE` on any mismatch (step 5), rather than
   * silently building a result from bytes that may no longer match the
   * `gltfJson` this preflight pass already parsed and handed onward (step
   * 6: "never publish a mixed-revision SourceGraphHash"). Per the prompt's
   * own caveat, mtime is change-during-read EVIDENCE, not a content-
   * identity proof -- `SourceGraphHash`/per-resource `contentHash` remain
   * the actual identity authority.
   */
  readonly rootMtimeMs: number;
  /** Exact admitted JSON bytes, for comparison with the bounded worker snapshot. */
  readonly rootJsonHash: string;
  /** The declared `asset.version` string, read only as evidence -- never itself a support decision. */
  readonly declaredAssetVersion: string;
  /** The already-parsed root glTF JSON object, so later pipeline stages never re-open or re-read the root file. */
  readonly gltfJson: Record<string, unknown>;
  /** Best-effort `file-type` corroboration; `undefined` when `file-type` could not or did not classify the header bytes. Evidence only (§12). */
  readonly fileTypeMimeEvidence?: string;
  readonly diagnostics: readonly InspectionDiagnostic[];
}

/** Exported (originally module-private) -- see {@link PreflightAdmitted}'s own doc comment above for why. */
export interface PreflightBlocked {
  readonly kind: "BLOCKED_INVALID_SOURCE" | "BLOCKED_RESOURCE_BUDGET" | "BLOCKED_UNSUPPORTED_SOURCE_FEATURE" | "RESOURCE_MISSING";
  readonly diagnostics: readonly InspectionDiagnostic[];
}

export type IntakePreflightResult = PreflightAdmitted | PreflightBlocked;

/** Exported (originally module-private) so large-source-worker.ts's own diagnostics use the identical `"PREFLIGHT"`-sourced shape as every ordinary preflight diagnostic. */
export function diag(code: string, message: string): InspectionDiagnostic {
  return createInspectionDiagnostic({ severity: "error", code, message, source: "PREFLIGHT" });
}

/** Exported (originally module-private) -- see {@link diag}'s own doc comment above. */
export function blocked(kind: PreflightBlocked["kind"], code: string, message: string): PreflightBlocked {
  return { kind, diagnostics: [diag(code, message)] };
}

function isPlainJsonObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function readDeclaredAssetVersion(gltfJson: Record<string, unknown>): string | undefined {
  const asset = gltfJson.asset;
  if (!isPlainJsonObject(asset)) {
    return undefined;
  }
  const version = asset.version;
  return typeof version === "string" && version.length > 0 ? version : undefined;
}

/** Exported (originally module-private) so large-source-worker.ts parses/validates a large root `.gltf` JSON via the EXACT same BOM/parse/shape/`asset.version` rules as the ordinary path -- never a second, possibly-drifting copy. */
export function stripBomAndParseJson(bytes: Buffer, sourceLabel: string): { json: Record<string, unknown>; declaredAssetVersion: string } | PreflightBlocked {
  if (bytes.subarray(0, 2).equals(UTF16LE_BOM) || bytes.subarray(0, 2).equals(UTF16BE_BOM)) {
    return blocked(
      "BLOCKED_INVALID_SOURCE",
      "RSP5-INTAKE-PREFLIGHT-001",
      `${sourceLabel} declares a UTF-16 byte-order mark; only UTF-8 (with or without a UTF-8 BOM) is accepted.`,
    );
  }
  const withoutBom = bytes.subarray(0, 3).equals(UTF8_BOM) ? bytes.subarray(3) : bytes;
  let parsed: unknown;
  try {
    parsed = JSON.parse(withoutBom.toString("utf8"));
  } catch {
    return blocked("BLOCKED_INVALID_SOURCE", "RSP5-INTAKE-PREFLIGHT-002", `${sourceLabel} is not valid JSON.`);
  }
  if (!isPlainJsonObject(parsed)) {
    return blocked(
      "BLOCKED_INVALID_SOURCE",
      "RSP5-INTAKE-PREFLIGHT-003",
      `${sourceLabel} must parse to a JSON object, not an array or primitive.`,
    );
  }
  const declaredAssetVersion = readDeclaredAssetVersion(parsed);
  if (declaredAssetVersion === undefined) {
    return blocked(
      "BLOCKED_INVALID_SOURCE",
      "RSP5-INTAKE-PREFLIGHT-004",
      `${sourceLabel} is missing a non-empty top-level "asset.version" string.`,
    );
  }
  return { json: parsed, declaredAssetVersion };
}

/**
 * CORR1 blockers #1/#2: rejects a parsed root glTF JSON whose
 * `extensionsRequired` names at least one extension that does not
 * classify `SUPPORTED` (`extension-gate.ts`'s `classifySourceExtensions`)
 * -- this covers every unknown extension name AND every decoder-
 * dependent compressed-source feature RSP-5 admits no decoder for
 * (Draco/meshopt/Basis-KTX2), whether required alone or required and
 * merely unrecognized. Returns `undefined` (admit) when every required
 * extension is `SUPPORTED`, or when there are none. See this module's
 * own doc comment above `INTAKE_DETECTED_FORMAT_VALUES` for why running
 * this check here (rather than later, in `intake-inspection-candidate.ts`)
 * is itself the "zero Khronos Validator / zero glTF-Transform call" proof
 * blocker #2 requires.
 */
/** Exported (originally module-private) so large-source-worker.ts enforces the EXACT same required-extension capability gate for a large root -- see this function's own doc comment above for the full rationale, unchanged here. */
export function checkRequiredExtensionCapability(gltfJson: Record<string, unknown>): PreflightBlocked | undefined {
  const unsupportedRequired = classifySourceExtensions(gltfJson).filter(
    (entry) => entry.required && entry.supportClass !== "SUPPORTED",
  );
  if (unsupportedRequired.length === 0) {
    return undefined;
  }
  const names = unsupportedRequired.map((entry) => `${entry.extensionName} (${entry.supportClass})`).join(", ");
  return blocked(
    "BLOCKED_UNSUPPORTED_SOURCE_FEATURE",
    "RSP5-INTAKE-PREFLIGHT-017",
    `Root file's "extensionsRequired" names ${String(unsupportedRequired.length)} extension(s) this build cannot admit as required: ${names}. Every REQUIRED extension must classify SUPPORTED (RSP-5 prompt \u00a77's fail-safe extension-capability contract) -- this includes every decoder-dependent compressed-source feature (Draco/meshopt/Basis-KTX2) and every unknown/unrecognized extension name. Rejected here, during preflight, before the Khronos Validator or glTF-Transform ever see this source.`,
  );
}

/** Exported (originally module-private) so large-source-worker.ts records the SAME best-effort, non-authoritative `file-type` evidence field an ordinary admitted preflight result carries -- see this module's own §12 doc-comment note ("`file-type` is best-effort evidence only"). */
export async function fileTypeEvidence(bytes: Buffer): Promise<string | undefined> {
  try {
    const detected = await fileTypeFromBuffer(bytes);
    return detected?.mime;
  } catch {
    // file-type is best-effort evidence only (§12); a detection failure
    // here must never affect the byte-level decision this module makes.
    return undefined;
  }
}

/**
 * Bounded preflight of a candidate root GLB/glTF file. Never reads more
 * than `budget` allows, and never invokes the Khronos validator,
 * glTF-Transform, or any heavier parser.
 */
export async function preflightSource(
  filePath: string,
  budget: IntakePreflightBudget = DEFAULT_INTAKE_PREFLIGHT_BUDGET,
): Promise<IntakePreflightResult> {
  assertByteBudget(budget.maxRootContainerBytes);
  assertByteBudget(budget.maxRootJsonBytes);
  let stats;
  try {
    stats = await stat(filePath);
  } catch {
    return blocked("RESOURCE_MISSING", "RSP5-INTAKE-PREFLIGHT-005", `Could not stat "${filePath}": the file is missing or inaccessible.`);
  }
  if (!stats.isFile()) {
    return blocked("RESOURCE_MISSING", "RSP5-INTAKE-PREFLIGHT-006", `"${filePath}" is not a regular file.`);
  }
  if (stats.size > budget.maxRootContainerBytes) {
    return blocked(
      "BLOCKED_RESOURCE_BUDGET",
      "RSP5-INTAKE-PREFLIGHT-007",
      `Root container is ${String(stats.size)} bytes, exceeding the ${String(budget.maxRootContainerBytes)}-byte budget; rejected before any content beyond this size check was read.`,
    );
  }

  const handle = await open(filePath, "r");
  try {
    const headerBuffer = Buffer.alloc(GLB_HEADER_BYTES);
    const headerRead = await handle.read(headerBuffer, 0, GLB_HEADER_BYTES, 0);
    if (headerRead.bytesRead < 4) {
      return blocked("BLOCKED_INVALID_SOURCE", "RSP5-INTAKE-PREFLIGHT-008", "Root file is too short to contain a GLB header or glTF JSON.");
    }
    const magic = headerBuffer.readUInt32LE(0);

    if (magic === GLB_MAGIC) {
      return await preflightGlb(handle, headerBuffer, headerRead.bytesRead, stats.size, stats.mtimeMs, budget);
    }

    // Not GLB-magic: treat as a standalone `.gltf` JSON root.
    if (stats.size > budget.maxRootJsonBytes) {
      return blocked(
        "BLOCKED_RESOURCE_BUDGET",
        "RSP5-INTAKE-PREFLIGHT-009",
        `Root JSON is ${String(stats.size)} bytes, exceeding the ${String(budget.maxRootJsonBytes)}-byte root-JSON budget.`,
      );
    }
    const wholeFile = Buffer.alloc(stats.size);
    const wholeRead = await handle.read(wholeFile, 0, stats.size, 0);
    const bytes = wholeFile.subarray(0, wholeRead.bytesRead);
    const parseResult = stripBomAndParseJson(bytes, "Root file");
    if ("kind" in parseResult) {
      return parseResult;
    }
    const extensionCapabilityBlock = checkRequiredExtensionCapability(parseResult.json) ?? checkStructuralBudget(parseResult.json, budget);
    if (extensionCapabilityBlock !== undefined) {
      return extensionCapabilityBlock;
    }
    const fileTypeMime = await fileTypeEvidence(bytes.subarray(0, Math.min(bytes.length, 4100)));
    return {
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
    };
  } finally {
    await handle.close();
  }
}

async function preflightGlb(
  handle: FileHandle,
  headerBuffer: Buffer,
  headerBytesRead: number,
  fileSize: number,
  fileMtimeMs: number,
  budget: IntakePreflightBudget,
): Promise<IntakePreflightResult> {
  if (headerBytesRead < GLB_HEADER_BYTES) {
    return blocked("BLOCKED_INVALID_SOURCE", "RSP5-INTAKE-PREFLIGHT-010", "GLB header is truncated (fewer than 12 bytes).");
  }
  const version = headerBuffer.readUInt32LE(4);
  const declaredLength = headerBuffer.readUInt32LE(8);
  if (version !== GLB_SUPPORTED_VERSION) {
    return blocked(
      "BLOCKED_UNSUPPORTED_SOURCE_FEATURE",
      "RSP5-INTAKE-PREFLIGHT-011",
      `GLB declares version ${String(version)}; only version ${String(GLB_SUPPORTED_VERSION)} is supported.`,
    );
  }
  if (declaredLength !== fileSize) {
    return blocked(
      "BLOCKED_INVALID_SOURCE",
      "RSP5-INTAKE-PREFLIGHT-012",
      `GLB header declares total length ${String(declaredLength)} bytes but the file is ${String(fileSize)} bytes.`,
    );
  }

  const chunkHeaderBuffer = Buffer.alloc(GLB_CHUNK_HEADER_BYTES);
  const chunkHeaderRead = await handle.read(chunkHeaderBuffer, 0, GLB_CHUNK_HEADER_BYTES, GLB_HEADER_BYTES);
  if (chunkHeaderRead.bytesRead < GLB_CHUNK_HEADER_BYTES) {
    return blocked("BLOCKED_INVALID_SOURCE", "RSP5-INTAKE-PREFLIGHT-013", "GLB is missing its first chunk header.");
  }
  const chunkLength = chunkHeaderBuffer.readUInt32LE(0);
  const chunkType = chunkHeaderBuffer.readUInt32LE(4);
  if (chunkType !== GLB_CHUNK_TYPE_JSON) {
    return blocked("BLOCKED_INVALID_SOURCE", "RSP5-INTAKE-PREFLIGHT-014", "GLB's first chunk is not a JSON chunk.");
  }
  if (chunkLength > budget.maxRootJsonBytes) {
    return blocked(
      "BLOCKED_RESOURCE_BUDGET",
      "RSP5-INTAKE-PREFLIGHT-015",
      `GLB's JSON chunk declares ${String(chunkLength)} bytes, exceeding the ${String(budget.maxRootJsonBytes)}-byte root-JSON budget.`,
    );
  }
  const jsonChunkEnd = GLB_HEADER_BYTES + GLB_CHUNK_HEADER_BYTES + chunkLength;
  if (jsonChunkEnd > fileSize) {
    return blocked(
      "BLOCKED_INVALID_SOURCE",
      "RSP5-INTAKE-PREFLIGHT-016",
      "GLB's JSON chunk extends past the end of the file (chunk-length/file-size relationship is inconsistent).",
    );
  }

  const jsonBuffer = Buffer.alloc(chunkLength);
  const jsonRead = await handle.read(jsonBuffer, 0, chunkLength, GLB_HEADER_BYTES + GLB_CHUNK_HEADER_BYTES);
  const jsonBytes = jsonBuffer.subarray(0, jsonRead.bytesRead);
  const parseResult = stripBomAndParseJson(jsonBytes, "GLB JSON chunk");
  if ("kind" in parseResult) {
    return parseResult;
  }
  const extensionCapabilityBlock = checkRequiredExtensionCapability(parseResult.json) ?? checkStructuralBudget(parseResult.json, budget);
  if (extensionCapabilityBlock !== undefined) {
    return extensionCapabilityBlock;
  }

  const evidenceHeader = Buffer.concat([headerBuffer, chunkHeaderBuffer]);
  const fileTypeMime = await fileTypeEvidence(evidenceHeader);

  return {
    kind: "ADMITTED_FOR_FULL_INSPECTION",
    detectedFormat: "GLB",
    rootContainerBytes: fileSize,
    rootJsonBytes: chunkLength,
    rootMtimeMs: fileMtimeMs,
    rootJsonHash: hashBuffer(jsonBytes),
    declaredAssetVersion: parseResult.declaredAssetVersion,
    gltfJson: parseResult.json,
    ...(fileTypeMime !== undefined ? { fileTypeMimeEvidence: fileTypeMime } : {}),
    diagnostics: [],
  };
}
