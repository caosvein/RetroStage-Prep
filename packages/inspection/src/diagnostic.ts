/**
 * RSP-5: inspection diagnostic -- a thin wrapper around
 * `@retrostage-prep/contracts`'s shared `Diagnostic` primitive, carrying
 * just enough intake-specific context (its `source`: which stage produced
 * it) to be actionable. Parallels `@retrostage-prep/project-domain`'s
 * `ProjectDiagnostic` pattern (severity/code/message + context), but does
 * NOT depend on `project-domain` -- an `InspectionResult` is transient
 * evidence produced by intake, not canonical project data, and
 * `packages/inspection` is deliberately dependency-light (see this
 * package's own module doc comment / the RSP-5 package-design document).
 */

import { createDiagnostic, isDiagnostic, type Diagnostic, type DiagnosticSeverity } from "@retrostage-prep/contracts";

/**
 * CORR1-D ("bounded individual diagnostic message length"): a diagnostic's
 * `message` text is not always this package's own static string -- e.g.
 * `validator-translation.ts` embeds the Khronos glTF Validator's own raw
 * third-party message text verbatim, and `intake`'s `resource-graph.ts`
 * embeds a hostile source's own raw declared `buffers`/`images` URI text
 * verbatim into an unsafe-reference diagnostic. Both are untrusted,
 * attacker-influenced content with no length limit of their own (a
 * maximally hostile source could declare an arbitrarily long `data:` URI,
 * or a validator could in principle echo back arbitrarily long input). This
 * is the single choke point every `InspectionDiagnostic` in this package is
 * built through (`createInspectionDiagnostic` below), so bounding it here
 * once protects every current and future caller, rather than requiring each
 * call site that happens to embed untrusted text to remember its own cap.
 *
 * Generous but bounded, matching `validator-worker-protocol.ts`'s own
 * `VALIDATOR_WORKER_MAX_INTERNAL_ISSUES` precedent: large enough that any
 * legitimate diagnostic message this codebase actually produces is never
 * truncated, small enough that a hostile source cannot force one
 * diagnostic's serialized message to grow unboundedly.
 */
export const INSPECTION_DIAGNOSTIC_MAX_MESSAGE_LENGTH = 4000;

/**
 * Bounds `message` to (approximately) {@link INSPECTION_DIAGNOSTIC_MAX_MESSAGE_LENGTH}
 * UTF-16 code units, keeping both a PREFIX and a SUFFIX of the original text
 * around an explicit, deterministic truncation marker (including the
 * original length as evidence), rather than keeping only a prefix. This
 * package's own diagnostic messages routinely interpolate untrusted,
 * unbounded content in the MIDDLE of an otherwise short, informative
 * sentence -- e.g. `resource-graph.ts`'s
 * `${role} ${index} ("${rawUri}") is blocked: ${reason}.` embeds a hostile
 * (or simply very large, e.g. an over-budget `data:` URI) `rawUri` before
 * its own short, load-bearing `reason` clause. Keeping only a prefix would
 * silently drop that reason for any message long enough to need bounding at
 * all -- keeping a suffix too preserves it while still bounding the total
 * length. A message at or under the cap is returned unchanged. Never
 * throws; a truncated non-empty message remains non-empty.
 */
function boundDiagnosticMessageLength(message: string): string {
  if (message.length <= INSPECTION_DIAGNOSTIC_MAX_MESSAGE_LENGTH) {
    return message;
  }
  const marker = ` ... [truncated, ${String(message.length)} total characters] ... `;
  const budget = Math.max(INSPECTION_DIAGNOSTIC_MAX_MESSAGE_LENGTH - marker.length, 0);
  const prefixLength = Math.ceil(budget / 2);
  const suffixLength = budget - prefixLength;
  const prefix = message.slice(0, prefixLength);
  const suffix = suffixLength > 0 ? message.slice(message.length - suffixLength) : "";
  return `${prefix}${marker}${suffix}`;
}

const INSPECTION_DIAGNOSTIC_SOURCE_VALUES = ["PREFLIGHT", "VALIDATOR", "GLTF_TRANSFORM", "RESOURCE_GRAPH"] as const;

/** Which stage of intake's pipeline produced this diagnostic (see docs/architecture/RSP-5_GLTF_INTAKE_INSPECTION_PREVIEW_PACKAGE_DESIGN.md §3). */
export type InspectionDiagnosticSource = (typeof INSPECTION_DIAGNOSTIC_SOURCE_VALUES)[number];

export const INSPECTION_DIAGNOSTIC_SOURCES: readonly InspectionDiagnosticSource[] =
  INSPECTION_DIAGNOSTIC_SOURCE_VALUES;

export function isInspectionDiagnosticSource(value: unknown): value is InspectionDiagnosticSource {
  return (
    typeof value === "string" &&
    (INSPECTION_DIAGNOSTIC_SOURCE_VALUES as readonly string[]).includes(value)
  );
}

export interface InspectionDiagnostic {
  readonly diagnostic: Diagnostic;
  readonly source: InspectionDiagnosticSource;
}

export interface CreateInspectionDiagnosticInput {
  readonly severity: DiagnosticSeverity;
  readonly code: string;
  readonly message: string;
  readonly source: InspectionDiagnosticSource;
}

export function createInspectionDiagnostic(
  input: CreateInspectionDiagnosticInput,
): InspectionDiagnostic {
  // Delegates severity/code/message validation to the shared contracts
  // primitive rather than re-implementing it (matches
  // project-domain/src/project-diagnostic.ts's own established pattern).
  const diagnostic = createDiagnostic(input.severity, input.code, boundDiagnosticMessageLength(input.message));
  if (!isInspectionDiagnosticSource(input.source)) {
    throw new TypeError("InspectionDiagnostic.source must be a valid InspectionDiagnosticSource.");
  }
  return Object.freeze({ diagnostic, source: input.source });
}

export function isInspectionDiagnostic(value: unknown): value is InspectionDiagnostic {
  if (typeof value !== "object" || value === null) {
    return false;
  }
  const candidate = value as Record<string, unknown>;
  return isDiagnostic(candidate.diagnostic) && isInspectionDiagnosticSource(candidate.source);
}
