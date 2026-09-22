/**
 * RSP-5 prompt §11 ("Immutable snapshot and external resources") and §6
 * step 2 (design doc: `resolveGltfResourceGraph(gltfJson, baseDir):
 * SourceResourceGraph`).
 *
 * Resolves a parsed root glTF JSON's `buffers`/`images` array entries
 * that declare an external `uri` into a `@retrostage-prep/project-domain`
 * `SourceResourceGraph`, applying a relative-local-only containment
 * policy that is independently implemented at this call site (per §11's
 * own instruction -- this deliberately duplicates, rather than imports,
 * `apps/desktop/src/main/untrusted-input-policy.ts`'s analogous
 * `checkPathBoundary`, since packages cannot depend on `apps/desktop` and
 * that module governs a different boundary -- IPC resource requests from
 * a renderer, not glTF-internal URI resolution during intake).
 *
 * Root's containing directory is the max local safe root (§11): every
 * `uri` is resolved against it, and any reference that would resolve
 * outside it -- syntactically (`../` traversal) or physically (a symlink/
 * junction whose real target escapes it) -- is `BLOCKED`, never silently
 * clamped or silently followed. Any URI naming an absolute path, a
 * Windows drive-qualified or drive-relative path, a UNC/protocol-relative
 * reference, or any URI scheme other than `data:` (`http:`, `https:`,
 * `file:`, and every other scheme) is rejected outright, before any
 * filesystem access at all. `data:` URIs (inline-embedded resource bytes)
 * are the one exception: they carry no path at all, so containment does
 * not apply to them -- they are decoded and bounded directly.
 *
 * A resource entry that is missing (containment-safe path, but nothing
 * exists there) and one that is blocked (containment failure) are always
 * recorded with distinct `status` values (§11) -- never collapsed into a
 * single generic failure. Two declared references that resolve to the
 * same real file, or carry the same `data:` URI text, share exactly one
 * `SourceResourceGraph` resource entry (§11 "duplicate references to one
 * resolved resource share one graph node") -- every declared reference is
 * fully resolved first, and entries are merged by their POST-resolution
 * identity (real file path, or exact data: URI text), never by raw
 * pre-resolution string equality alone, so two differently-spelled URIs
 * that resolve to the same real file (e.g. "tex.png" vs "./tex.png")
 * still correctly share one graph node. `resourceSummaries`, however,
 * still records one entry per DECLARED `buffers`/`images` array position,
 * since `InspectionResourceSummary.resourceIndex` is a structural locator
 * into that array, not a post-dedup identity.
 *
 * Both GLB and glTF may declare external resources. Their admitted JSON
 * uses this same resolver; embedded BIN/bufferView data needs no URI read.
 * `buildTrivialResourceGraph` is only a helper for known single-file inputs.
 */

import { realpath, stat } from "node:fs/promises";
import { isAbsolute, relative, resolve as resolvePath, sep } from "node:path";

import { createSourceGraphId, createSourceResourceId, type SourceGraphHash } from "@retrostage-prep/contracts";
import {
  createResolvedResourceEntry,
  createSourceResourceGraph,
  type SourceResourceGraph,
} from "@retrostage-prep/project-domain";
import { computeSourceGraphHash } from "@retrostage-prep/translation-core";
import {
  createInspectionDiagnostic,
  createInspectionResourceSummary,
  type InspectionDiagnostic,
  type InspectionResourceRole,
  type InspectionResourceSummary,
} from "@retrostage-prep/inspection";

import { hashBuffer, hashFileStreaming } from "./content-hash.ts";
import { assertByteBudget, IntakeReadError, readBoundedFile } from "./bounded-read.ts";

export const DEFAULT_RESOURCE_GRAPH_LIMITS = Object.freeze({
  modelVersion: "intake-resource-graph-v2",
  maxTotalResolvedBytes: 256 * 1024 * 1024,
  maxDeclaredReferences: 4096,
});

export interface ResourceGraphReadOptions {
  /** Hash of the exact root snapshot supplied to the workers, when available. */
  readonly rootContentHash?: string;
  readonly maxTotalResolvedBytes?: number;
  readonly maxDeclaredReferences?: number;
  readonly cancelled?: () => boolean;
}

export interface GltfResourceGraphResolution {
  readonly sourceResourceGraph: SourceResourceGraph;
  readonly sourceGraphHash: SourceGraphHash;
  readonly resourceSummaries: readonly InspectionResourceSummary[];
  /** Sum of the decoded byte length of every distinct (post-dedup) `data:` URI resource actually RESOLVED in this graph -- part of RSP-5 prompt §14's byte-dimension budget evidence. Always 0 for {@link buildTrivialResourceGraph} (known single-file inputs only). */
  readonly dataUriBytes: number;
  /** Every RESOLVED reference's actual bytes, keyed by its RAW declared URI text exactly as it appears in `gltfJson.buffers[i].uri`/`images[i].uri` -- never a resolved absolute path, never a dedup key. Populated once per declared reference (not once per dedup group), so two differently-spelled URIs that resolve to the same file each get their own map entry pointing at the same underlying bytes. Built entirely from this module's own already-vetted resolution pass (see this module's doc comment) -- never re-derived by a caller re-walking the containment logic itself, which would reopen a TOCTOU gap between the check and the read. Always empty for {@link buildTrivialResourceGraph}. */
  readonly resourceBytesByDeclaredUri: ReadonlyMap<string, Uint8Array>;
  /**
   * CORR1-A: every declared reference this module classified as a
   * containment/safety violation (traversal, absolute/drive-relative/UNC
   * path, an unsupported scheme such as `file:`/`http:`/`https:`,
   * malformed percent-encoding, a NUL/control character, or a
   * symlink/junction escape) -- as distinct from a merely MISSING resource
   * or a mundane RESOURCE_BUDGET/MALFORMED_RESOURCE block (an oversized or
   * malformed `data:` URI, an over-budget or non-regular-file external
   * resource). A non-empty array here means this candidate must resolve to
   * the overall `BLOCKED_UNSAFE_REFERENCE` outcome (see
   * `intake-inspection-candidate.ts`) BEFORE any validator/glTF-Transform
   * worker job ever starts -- never merely recorded as per-resource
   * evidence while the rest of the candidate proceeds. Always empty for
   * {@link buildTrivialResourceGraph} (known single-file inputs only).
   */
  readonly unsafeReferences: readonly UnsafeReferenceEvidence[];
  /**
   * CORR1-E: every declared reference `resolveOneReference` classified
   * `CHANGED_DURING_INTAKE` (its resolved local file's mtime/size differed
   * between the stat taken before and the stat taken immediately after
   * this module read it). A non-empty array here means this candidate
   * must resolve to `SOURCE_CHANGED_DURING_INTAKE` (see
   * `intake-inspection-candidate.ts`), exactly like `unsafeReferences`.
   * Always empty for {@link buildTrivialResourceGraph}; root snapshot consistency is checked separately at candidate level.
   */
  readonly changedDuringIntake: readonly ResourceChangeEvidence[];
  readonly diagnostics: readonly InspectionDiagnostic[];
}

/** One declared `buffers`/`images` reference CORR1-A classifies as an unsafe/hostile reference (containment or scheme violation), never a mundane budget/malformed-input block. See {@link GltfResourceGraphResolution.unsafeReferences}. */
export interface UnsafeReferenceEvidence {
  readonly role: InspectionResourceRole;
  readonly resourceIndex: number;
  readonly rawUri: string;
  readonly reason: string;
}

function diag(code: string, message: string): InspectionDiagnostic {
  return createInspectionDiagnostic({ severity: "error", code, message, source: "RESOURCE_GRAPH" });
}

interface ContainmentOk {
  readonly ok: true;
  readonly relativePath: string;
}
interface ContainmentRejected {
  readonly ok: false;
  readonly reason: string;
}

/** Independently-implemented relative-local-only containment check (see this module's doc comment). Never touches the filesystem -- purely syntactic. */
function checkRelativeLocalUri(rawUri: string): ContainmentOk | ContainmentRejected {
  if (/[\x00-\x1f]/.test(rawUri)) {
    return { ok: false, reason: "the declared URI contains a NUL or control character" };
  }
  const schemeMatch = /^[a-zA-Z][a-zA-Z0-9+.-]*:/.exec(rawUri);
  if (schemeMatch) {
    return { ok: false, reason: `the declared URI names an absolute scheme ("${schemeMatch[0]}")` };
  }
  if (rawUri.startsWith("//") || rawUri.startsWith("\\\\")) {
    return { ok: false, reason: "the declared URI is a protocol-relative or UNC-style reference" };
  }
  let decoded: string;
  try {
    decoded = decodeURIComponent(rawUri);
  } catch {
    return { ok: false, reason: "the declared URI contains malformed percent-encoding" };
  }
  if (/[\x00-\x1f]/.test(decoded)) {
    return { ok: false, reason: "the declared URI decodes to a NUL or control character" };
  }
  if (decoded.startsWith("/") || decoded.startsWith("\\")) {
    return { ok: false, reason: "the declared URI is a rooted (absolute-style) path" };
  }
  if (/^[a-zA-Z]:/.test(decoded)) {
    return { ok: false, reason: "the declared URI is a Windows drive-qualified or drive-relative path" };
  }
  if (decoded.includes(":") || decoded.includes("\\")) {
    return { ok: false, reason: "the declared URI contains a Windows alternate-stream separator or backslash" };
  }
  return { ok: true, relativePath: decoded };
}

/** True if `candidate` is `base` itself or strictly inside it, using path-relationship comparison rather than string prefixing (safe across separator styles). */
function isWithin(base: string, candidate: string): boolean {
  const rel = relative(base, candidate);
  return rel === "" || (rel !== ".." && !rel.startsWith(`..${sep}`) && !isAbsolute(rel));
}

/**
 * CORR1-A/CORR1-E: a typed reason CODE for a BLOCKED reference, kept
 * separate from the free-text `reason` message (RSP-5 prompt §31: "stable
 * reason codes separate from messages"). `UNSAFE_REFERENCE` escalates to
 * the candidate-level `BLOCKED_UNSAFE_REFERENCE` outcome;
 * `CHANGED_DURING_INTAKE` escalates to the candidate-level
 * `SOURCE_CHANGED_DURING_INTAKE` outcome (RSP-5 prompt §11's "coherent
 * snapshot protocol", step 5) -- see `resolveOneReference`'s own
 * final-stat comparison and `ResourceChangeEvidence`.
 */
export type BlockedReferenceCategory = "UNSAFE_REFERENCE" | "RESOURCE_BUDGET" | "MALFORMED_RESOURCE" | "CHANGED_DURING_INTAKE";

/**
 * CORR1-E: one declared `buffers`/`images` reference whose resolved local
 * file's `stat()` evidence (mtime/size) differed between the check taken
 * BEFORE `resolveOneReference` read it and a second check taken
 * immediately AFTER -- RSP-5 prompt §11's "modification time is
 * change-during-read evidence, not content identity" (a best-effort race
 * detector, not a hash-level proof; `contentHash`/`SourceGraphHash` remain
 * the actual content-identity authority). A non-empty array here means
 * this candidate must resolve to `SOURCE_CHANGED_DURING_INTAKE` (see
 * `intake-inspection-candidate.ts`) BEFORE any validator/glTF-Transform
 * worker job ever starts, exactly like `UnsafeReferenceEvidence` -- never
 * merely recorded as per-resource evidence while the rest of the
 * candidate proceeds to `INSPECTED` on a possibly torn/mixed-revision
 * read.
 */
export interface ResourceChangeEvidence {
  readonly role: InspectionResourceRole;
  readonly resourceIndex: number;
  readonly rawUri: string;
  readonly reason: string;
}

type ResolvedReferenceOutcome =
  | { readonly state: "RESOLVED"; readonly dedupKey: string; readonly contentHash: string; readonly byteLength: number; readonly bytes: Uint8Array }
  | { readonly state: "MISSING"; readonly dedupKey: string }
  | { readonly state: "BLOCKED"; readonly dedupKey: string; readonly category: BlockedReferenceCategory; readonly reason: string };

async function resolveOneReference(
  rawUri: string,
  baseDir: string,
  baseDirReal: string,
  maxResolvedResourceBytes: number,
  onResourceBytesRead?: (resolvedPath: string) => Promise<void> | void,
  cache: Map<string, Extract<ResolvedReferenceOutcome, { state: "RESOLVED" }>> = new Map(),
  remainingBytes: number = DEFAULT_RESOURCE_GRAPH_LIMITS.maxTotalResolvedBytes,
  cancelled: () => boolean = () => false,
): Promise<ResolvedReferenceOutcome> {
  if (rawUri.startsWith("data:")) {
    const cached = cache.get(`data:${rawUri}`);
    if (cached) return cached;
    const decoded = decodeDataUri(rawUri, Math.min(maxResolvedResourceBytes, remainingBytes));
    if (!decoded.ok) {
      return { state: "BLOCKED", dedupKey: `data:${rawUri}`, category: decoded.category, reason: decoded.reason };
    }
    return { state: "RESOLVED", dedupKey: `data:${rawUri}`, contentHash: hashBuffer(decoded.bytes), byteLength: decoded.bytes.length, bytes: decoded.bytes };
  }

  const containment = checkRelativeLocalUri(rawUri);
  if (!containment.ok) {
    return { state: "BLOCKED", dedupKey: `rejected:${rawUri}`, category: "UNSAFE_REFERENCE", reason: containment.reason };
  }
  const candidate = resolvePath(baseDir, containment.relativePath);
  if (!isWithin(baseDir, candidate)) {
    return { state: "BLOCKED", dedupKey: `escape:${candidate}`, category: "UNSAFE_REFERENCE", reason: "the resolved path escapes the source's own containing directory" };
  }
  let stats;
  try {
    stats = await stat(candidate);
  } catch {
    return { state: "MISSING", dedupKey: `missing:${candidate}` };
  }
  if (!stats.isFile()) {
    return { state: "BLOCKED", dedupKey: `notfile:${candidate}`, category: "MALFORMED_RESOURCE", reason: "the resolved path is not a regular file" };
  }
  let realCandidate: string;
  try {
    realCandidate = await realpath(candidate);
  } catch {
    return { state: "MISSING", dedupKey: `missing:${candidate}` };
  }
  if (!isWithin(baseDirReal, realCandidate)) {
    return {
      state: "BLOCKED",
      dedupKey: `escape-real:${realCandidate}`,
      category: "UNSAFE_REFERENCE",
      reason: "the resolved path's real (symlink-resolved) target escapes the source's own containing directory",
    };
  }
  const cached = cache.get(`file:${realCandidate}`);
  if (cached) return cached;
  const effectiveBudget = Math.min(maxResolvedResourceBytes, remainingBytes);
  if (stats.size > effectiveBudget) {
    return {
      state: "BLOCKED",
      dedupKey: `budget:${realCandidate}`,
      category: "RESOURCE_BUDGET",
      reason: `resolved resource is ${String(stats.size)} bytes, exceeding the ${String(effectiveBudget)}-byte remaining resolved-resource budget; rejected before being read into memory`,
    };
  }
  let bytes: Buffer;
  try {
    bytes = await readBoundedFile(realCandidate, effectiveBudget, cancelled);
  } catch (error) {
    if (!(error instanceof IntakeReadError) || error.kind === "CANCELLED") throw error;
    if (error.kind === "RESOURCE_MISSING") return { state: "MISSING", dedupKey: `missing:${realCandidate}` };
    return { state: "BLOCKED", dedupKey: `read:${realCandidate}`, category: error.kind === "RESOURCE_BUDGET" ? "RESOURCE_BUDGET" : "CHANGED_DURING_INTAKE", reason: error.message };
  }
  // CORR1-E test-observability hook (in the same spirit as
  // `onWorkerJobStart`): lets a test deterministically mutate the file at
  // exactly the window the snapshot-consistency check below is meant to
  // detect, without any race/sleep-based timing. Production callers omit
  // it; it never alters production behavior.
  await onResourceBytesRead?.(realCandidate);
  // CORR1-E: RSP-5 prompt §11's "coherent snapshot protocol" steps 4/5 --
  // collect final file evidence right after the read and reject if it
  // disagrees with the initial evidence (`stats`, captured above before
  // this read) rather than silently trusting bytes that may no longer
  // correspond to what was size-checked/admitted a moment earlier.
  let finalStats;
  try {
    finalStats = await stat(realCandidate);
  } catch {
    return {
      state: "BLOCKED",
      dedupKey: `changed:${realCandidate}`,
      category: "CHANGED_DURING_INTAKE",
      reason: "the resolved resource became unreadable immediately after being read (removed or replaced while intake was reading it)",
    };
  }
  if (finalStats.mtimeMs !== stats.mtimeMs || finalStats.size !== stats.size) {
    return {
      state: "BLOCKED",
      dedupKey: `changed:${realCandidate}`,
      category: "CHANGED_DURING_INTAKE",
      reason: `the resolved resource's modification time or size changed while intake was reading it (observed ${String(stats.size)} bytes at mtimeMs ${String(stats.mtimeMs)} before the read, ${String(finalStats.size)} bytes at mtimeMs ${String(finalStats.mtimeMs)} immediately after)`,
    };
  }
  const contentHash = hashBuffer(bytes);
  return { state: "RESOLVED", dedupKey: `file:${realCandidate}`, contentHash, byteLength: stats.size, bytes };
}

const DATA_URI_PATTERN = /^data:([^;,]*)?(;base64)?,(.*)$/s;
const MAX_DATA_URI_DECODED_BYTES = 64 * 1024 * 1024;

/**
 * Implementation-owned cap (mirrors `preflight.ts`'s own
 * `DEFAULT_INTAKE_PREFLIGHT_BUDGET.maxRootContainerBytes` precedent --
 * no canonical source names a specific figure) on a single externally-
 * referenced `buffers`/`images` file this module will read fully into
 * memory. Only applies once a reference has already passed containment
 * (this is a resource-budget check, not a security decision) --
 * enforced via `stat.size` BEFORE the file is ever opened for reading,
 * exactly like `preflight.ts`'s own root-container check. Exists
 * because a resolved external resource's bytes are now returned to the
 * caller (via `resourceBytesByDeclaredUri`, for building bounded
 * validator/glTF-Transform worker job payloads) rather than only
 * streamed through a hash -- an unbounded external sibling file would
 * otherwise be read fully into memory with no cap at all.
 */
export const DEFAULT_RESOLVED_RESOURCE_BYTES_BUDGET = 256 * 1024 * 1024;

function decodeDataUri(rawUri: string, availableBytes: number): { ok: true; bytes: Buffer } | { ok: false; category: BlockedReferenceCategory; reason: string } {
  const match = DATA_URI_PATTERN.exec(rawUri);
  if (!match) {
    return { ok: false, category: "MALFORMED_RESOURCE", reason: "malformed data: URI" };
  }
  const isBase64 = match[2] !== undefined;
  const payload = match[3] ?? "";
  const budget = Math.min(MAX_DATA_URI_DECODED_BYTES, availableBytes);
  // Check decoded length BEFORE allocating a decoded Buffer.
  const estimatedBytes = isBase64 ? payload.length / 4 * 3 - (payload.endsWith("==") ? 2 : payload.endsWith("=") ? 1 : 0) : undefined;
  if (estimatedBytes !== undefined && estimatedBytes > budget) {
    return { ok: false, category: "RESOURCE_BUDGET", reason: `data-URI budget of ${String(budget)} bytes exceeded before decode` };
  }
  const padding = payload.endsWith("==") ? 2 : payload.endsWith("=") ? 1 : 0;
  if (isBase64 && (payload.length % 4 !== 0 || /[^A-Za-z0-9+/=]/.test(payload) ||
      (payload.includes("=") && payload.indexOf("=") !== payload.length - padding))) {
    return { ok: false, category: "MALFORMED_RESOURCE", reason: "malformed base64 data: URI payload" };
  }
  let bytes: Buffer;
  try {
    const text = isBase64 ? undefined : decodeURIComponent(payload);
    if (text !== undefined && Buffer.byteLength(text, "utf8") > budget) {
      return { ok: false, category: "RESOURCE_BUDGET", reason: "data-URI budget exceeded before byte allocation" };
    }
    bytes = isBase64 ? Buffer.from(payload, "base64") : Buffer.from(text ?? "", "utf8");
  } catch {
    return { ok: false, category: "MALFORMED_RESOURCE", reason: "data: URI payload could not be decoded" };
  }
  if (bytes.length > MAX_DATA_URI_DECODED_BYTES) {
    return { ok: false, category: "RESOURCE_BUDGET", reason: `data: URI decodes to ${String(bytes.length)} bytes, exceeding the ${String(MAX_DATA_URI_DECODED_BYTES)}-byte data-URI budget` };
  }
  return { ok: true, bytes };
}

interface DeclaredReference {
  readonly resourceIndex: number;
  readonly role: InspectionResourceRole;
  readonly rawUri: string;
}

function collectDeclaredReferences(gltfJson: Record<string, unknown>, field: "buffers" | "images", role: InspectionResourceRole): DeclaredReference[] {
  const rawArray = gltfJson[field];
  if (!Array.isArray(rawArray)) {
    return [];
  }
  const references: DeclaredReference[] = [];
  for (let resourceIndex = 0; resourceIndex < rawArray.length; resourceIndex += 1) {
    const entry: unknown = rawArray[resourceIndex];
    const uri = typeof entry === "object" && entry !== null ? (entry as Record<string, unknown>).uri : undefined;
    if (typeof uri === "string" && uri.length > 0) {
      // Entries with no `uri` are GLB-embedded-chunk or bufferView-sourced
      // -- not a separate external resource (see this module's doc
      // comment).
      references.push({ resourceIndex, role, rawUri: uri });
    }
  }
  return references;
}

/**
 * Resolves a `.gltf` root's `buffers`/`images` external-URI references
 * into a full `SourceResourceGraph` (root entry + one entry per unique
 * resolved resource), its `SourceGraphHash`, and per-declared-entry
 * `InspectionResourceSummary` evidence.
 */
export async function resolveGltfResourceGraph(
  gltfJson: Record<string, unknown>,
  rootFilePath: string,
  baseDir: string,
  maxResolvedResourceBytes: number = DEFAULT_RESOLVED_RESOURCE_BYTES_BUDGET,
  /**
   * CORR1-E test-observability hook, in the same spirit as
   * `StartIntakeInspectionCandidateInput.onWorkerJobStart`: called, if
   * provided, once per resolved local file reference, immediately after
   * its bytes are read and BEFORE the snapshot-consistency final stat is
   * taken (see `resolveOneReference`). Optional and side-effect-free from
   * this module's own perspective; production callers omit it.
   */
  onResourceBytesRead?: (resolvedPath: string) => Promise<void> | void,
  options: ResourceGraphReadOptions = {},
): Promise<GltfResourceGraphResolution> {
  const totalBudget = options.maxTotalResolvedBytes ?? DEFAULT_RESOURCE_GRAPH_LIMITS.maxTotalResolvedBytes;
  const referenceBudget = options.maxDeclaredReferences ?? DEFAULT_RESOURCE_GRAPH_LIMITS.maxDeclaredReferences;
  assertByteBudget(maxResolvedResourceBytes);
  assertByteBudget(totalBudget);
  assertByteBudget(referenceBudget);
  const baseDirReal = await realpath(baseDir);
  const rootContentHash = options.rootContentHash ?? await hashFileStreaming(rootFilePath);

  const declaredCount = [gltfJson.buffers, gltfJson.images].reduce<number>((sum, array) => sum + (Array.isArray(array) ? array.length : 0), 0);
  if (declaredCount > referenceBudget) throw new IntakeReadError("RESOURCE_BUDGET", "Declared resource count exceeds the graph budget.");

  const declaredReferences = [
    ...collectDeclaredReferences(gltfJson, "buffers", "BUFFER"),
    ...collectDeclaredReferences(gltfJson, "images", "IMAGE"),
  ];

  const byDedupKey = new Map<string, { readonly sourceResourceId: string; readonly outcome: ResolvedReferenceOutcome; readonly rawUri: string }>();
  let resourceCounter = 0;
  let dataUriBytesTotal = 0;
  const summaries: InspectionResourceSummary[] = [];
  const diagnostics: InspectionDiagnostic[] = [];
  const resourceBytesByDeclaredUri = new Map<string, Uint8Array>();
  const unsafeReferences: UnsafeReferenceEvidence[] = [];
  const changedDuringIntake: ResourceChangeEvidence[] = [];
  const readCache = new Map<string, Extract<ResolvedReferenceOutcome, { state: "RESOLVED" }>>();
  let totalResolvedBytes = 0;

  for (const reference of declaredReferences) {
    if (options.cancelled?.()) throw new IntakeReadError("CANCELLED", "Intake was cancelled.");
    const outcome = await resolveOneReference(reference.rawUri, baseDir, baseDirReal, maxResolvedResourceBytes, onResourceBytesRead, readCache, totalBudget - totalResolvedBytes, options.cancelled);
    if (outcome.state === "RESOLVED") {
      if (!readCache.has(outcome.dedupKey)) {
        readCache.set(outcome.dedupKey, outcome);
        totalResolvedBytes += outcome.byteLength;
      }
      // Keyed by this declared reference's OWN raw URI text -- every
      // differently-spelled reference to the same underlying resource
      // gets its own map entry, sharing the same bytes object (see this
      // interface field's own doc comment).
      resourceBytesByDeclaredUri.set(reference.rawUri, outcome.bytes);
    }
    let entry = byDedupKey.get(outcome.dedupKey);
    if (entry === undefined) {
      const sourceResourceId = `resource-${String(resourceCounter)}`;
      resourceCounter += 1;
      entry = { sourceResourceId, outcome, rawUri: reference.rawUri };
      byDedupKey.set(outcome.dedupKey, entry);
      // Counted once per distinct (post-dedup) data: URI, matching this
      // module's own "duplicate references share one graph node" rule --
      // never once per raw declared reference.
      if (outcome.state === "RESOLVED" && outcome.dedupKey.startsWith("data:")) {
        dataUriBytesTotal += outcome.byteLength;
      }
    }
    if (outcome.state === "BLOCKED") {
      diagnostics.push(diag("RSP5-INTAKE-RESOURCE-001", `${reference.role} ${String(reference.resourceIndex)} ("${reference.rawUri}") is blocked: ${outcome.reason}.`));
      // CORR1-A: a containment/scheme violation is recorded separately so
      // the candidate-level orchestrator (intake-inspection-candidate.ts)
      // can fail the WHOLE candidate closed before any validator/
      // glTF-Transform job starts -- never merely as per-resource
      // evidence alongside an otherwise-INSPECTED result.
      if (outcome.category === "UNSAFE_REFERENCE") {
        unsafeReferences.push({ role: reference.role, resourceIndex: reference.resourceIndex, rawUri: reference.rawUri, reason: outcome.reason });
      } else if (outcome.category === "CHANGED_DURING_INTAKE") {
        changedDuringIntake.push({ role: reference.role, resourceIndex: reference.resourceIndex, rawUri: reference.rawUri, reason: outcome.reason });
      }
    }
    summaries.push(
      outcome.state === "RESOLVED"
        ? createInspectionResourceSummary({ role: reference.role, resourceIndex: reference.resourceIndex, status: "RESOLVED", byteLength: outcome.byteLength })
        : createInspectionResourceSummary({ role: reference.role, resourceIndex: reference.resourceIndex, status: outcome.state }),
    );
  }

  const rootResourceId = createSourceResourceId("root");
  const resources = [
    createResolvedResourceEntry({ sourceResourceId: rootResourceId, referencePath: rootFilePath, state: "RESOLVED", contentHash: rootContentHash }),
    ...[...byDedupKey.values()].map(({ sourceResourceId, outcome, rawUri }) =>
      createResolvedResourceEntry({
        sourceResourceId: createSourceResourceId(sourceResourceId),
        referencePath: rawUri,
        state: outcome.state,
        ...(outcome.state === "RESOLVED" ? { contentHash: outcome.contentHash } : {}),
      }),
    ),
  ];

  const sourceResourceGraph = createSourceResourceGraph({
    sourceGraphId: createSourceGraphId(rootFilePath),
    rootResourceId,
    resources,
  });

  return {
    sourceResourceGraph,
    sourceGraphHash: computeSourceGraphHash(sourceResourceGraph),
    resourceSummaries: summaries,
    dataUriBytes: dataUriBytesTotal,
    resourceBytesByDeclaredUri,
    unsafeReferences,
    changedDuringIntake,
    diagnostics,
  };
}

/**
 * Builds the trivial single-resource graph for a source with no external
 * resources to resolve. Do not use for GLB/glTF roots with declared URIs.
 */
export async function buildTrivialResourceGraph(rootFilePath: string): Promise<GltfResourceGraphResolution> {
  const rootContentHash = await hashFileStreaming(rootFilePath);
  const rootResourceId = createSourceResourceId("root");
  const sourceResourceGraph = createSourceResourceGraph({
    sourceGraphId: createSourceGraphId(rootFilePath),
    rootResourceId,
    resources: [createResolvedResourceEntry({ sourceResourceId: rootResourceId, referencePath: rootFilePath, state: "RESOLVED", contentHash: rootContentHash })],
  });
  return {
    sourceResourceGraph,
    sourceGraphHash: computeSourceGraphHash(sourceResourceGraph),
    resourceSummaries: [],
    dataUriBytes: 0,
    resourceBytesByDeclaredUri: new Map(),
    unsafeReferences: [],
    changedDuringIntake: [],
    diagnostics: [],
  };
}
