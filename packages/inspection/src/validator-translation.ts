/**
 * RSP-5 prompt §16 ("Khronos Validator integration") and §7 (`inspection`
 * owns "validator translation"): normalizes the Khronos glTF Validator's own
 * raw JSON report into this package's `InspectionDiagnostic[]` contract.
 *
 * This module intentionally does not import `gltf-validator`'s own types
 * (that package has no bundled `.d.ts` at all -- see the RSP-5
 * dependency-admission document -- and `inspection` must never depend on a
 * private/raw third-party report shape per §31 "no private third-party
 * types"). It instead defines the minimal expected raw-report shape inline
 * and validates defensively; `intake` is the only package that actually
 * calls `gltf-validator`, and hands this module its raw JSON result as
 * plain data.
 *
 * Per §16:
 * - original validator issue codes/locations are preserved alongside the
 *   Prep-facing severity/message (never replaced);
 * - errors are never downgraded and warnings are never discarded -- the one
 *   exception, documented here, is Khronos's own fourth severity level
 *   ("Hint", numeric 3), which has no counterpart in this repository's
 *   three-level `DiagnosticSeverity` (`error`/`warning`/`info` --
 *   `@retrostage-prep/contracts`, RSP-1C) and is folded into `"info"` --
 *   strictly a mapping into the least-severe existing bucket, never a
 *   downgrade of `error`/`warning` content;
 * - issue count/output is capped, with an explicit truncation diagnostic
 *   appended when the cap is hit;
 * - timestamps and absolute paths are excluded from the normalized,
 *   deterministic evidence (the raw report's own `validatedAt`/`uri`
 *   fields are never copied into a diagnostic's code/message identity);
 * - normalized diagnostics are sorted deterministically (by pointer, then
 *   code, then message) so discovery/iteration order in the raw report
 *   never leaks into `InspectionResult`'s own determinism guarantee (§28).
 *
 * Diagnostic `message` text is untrusted display text (§16 "treat
 * diagnostic text as untrusted display text, never HTML") -- this module
 * only ever produces plain-string `message` values; nothing here parses or
 * renders it as markup.
 */

import { createInspectionDiagnostic, type InspectionDiagnostic } from "./diagnostic.ts";

/** Khronos glTF Validator numeric severities: 0=Error, 1=Warning, 2=Information, 3=Hint. */
const KHRONOS_SEVERITY_ERROR = 0;
const KHRONOS_SEVERITY_WARNING = 1;
const KHRONOS_SEVERITY_INFO = 2;
const KHRONOS_SEVERITY_HINT = 3;

export interface RawValidatorMessage {
  readonly code?: unknown;
  readonly message?: unknown;
  readonly severity?: unknown;
  readonly pointer?: unknown;
}

export interface RawValidatorReport {
  readonly issues?: {
    readonly messages?: readonly unknown[];
    readonly truncated?: unknown;
  };
}

export interface ValidatorTranslationOptions {
  /** Maximum normalized issue messages, excluding bounded truncation and blocking-evidence sentinels. Presentation caps must never erase admission errors. */
  readonly maxDiagnostics: number;
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function mapKhronosSeverity(rawSeverity: unknown): "error" | "warning" | "info" {
  switch (rawSeverity) {
    case KHRONOS_SEVERITY_ERROR:
      return "error";
    case KHRONOS_SEVERITY_WARNING:
      return "warning";
    case KHRONOS_SEVERITY_INFO:
    case KHRONOS_SEVERITY_HINT:
      return "info";
    default:
      // An unrecognized/missing severity is surfaced as "error" -- fail
      // toward the more visible bucket rather than silently hiding an
      // unrecognized validator message (never discard a warning/error, and
      // an unmapped severity might have been either).
      return "error";
  }
}

function normalizeOneMessage(raw: unknown, index: number): InspectionDiagnostic | undefined {
  if (!isPlainRecord(raw)) {
    return createInspectionDiagnostic({ severity: "error", code: "GLTF_VALIDATOR:MALFORMED_MESSAGE", message: "The validator returned a malformed issue entry.", source: "VALIDATOR" });
  }
  const rawCode = typeof raw.code === "string" && raw.code.trim().length > 0 ? raw.code : `UNKNOWN_${index}`;
  const rawMessage =
    typeof raw.message === "string" && raw.message.trim().length > 0 ? raw.message : "(no validator message text)";
  const pointer = typeof raw.pointer === "string" ? raw.pointer : undefined;
  const severity = mapKhronosSeverity(raw.severity);
  const prepMessage = pointer ? `${rawMessage} (at ${pointer})` : rawMessage;
  return createInspectionDiagnostic({
    severity,
    code: `GLTF_VALIDATOR:${rawCode}`,
    message: prepMessage,
    source: "VALIDATOR",
  });
}

function compareDiagnostics(a: InspectionDiagnostic, b: InspectionDiagnostic): number {
  if (a.diagnostic.code !== b.diagnostic.code) {
    return a.diagnostic.code < b.diagnostic.code ? -1 : 1;
  }
  if (a.diagnostic.message !== b.diagnostic.message) {
    return a.diagnostic.message < b.diagnostic.message ? -1 : 1;
  }
  return 0;
}

/**
 * Translates a raw Khronos validator report into normalized, sorted, capped
 * `InspectionDiagnostic[]`. Never throws on a malformed/unexpected raw
 * report shape -- an unreadable report becomes a single `"error"`-severity
 * diagnostic explaining that, rather than propagating an exception into
 * `intake`'s pipeline (matches this repository's "typed terminal outcomes,
 * not thrown exceptions, for expected failure modes" convention).
 */
export function translateValidatorReport(
  rawReport: unknown,
  options: ValidatorTranslationOptions,
): readonly InspectionDiagnostic[] {
  if (!Number.isInteger(options.maxDiagnostics) || options.maxDiagnostics < 0) {
    throw new TypeError("ValidatorTranslationOptions.maxDiagnostics must be a non-negative integer.");
  }

  if (!isPlainRecord(rawReport) || !isPlainRecord(rawReport.issues) || !Array.isArray(rawReport.issues.messages)) {
    return Object.freeze([
      createInspectionDiagnostic({
        severity: "error",
        code: "GLTF_VALIDATOR:UNREADABLE_REPORT",
        message: "The Khronos glTF Validator report could not be read (unexpected shape).",
        source: "VALIDATOR",
      }),
    ]);
  }

  const rawMessages = rawReport.issues.messages;
  const normalized: InspectionDiagnostic[] = [];
  for (let index = 0; index < rawMessages.length; index += 1) {
    const entry = normalizeOneMessage(rawMessages[index], index);
    if (entry) {
      normalized.push(entry);
    }
  }
  normalized.sort(compareDiagnostics);

  const wasTruncatedBySource = rawReport.issues.truncated === true;
  const exceedsCap = normalized.length > options.maxDiagnostics;
  const capped = exceedsCap ? normalized.slice(0, options.maxDiagnostics) : normalized;

  // Admission must not depend on which messages fit in the display budget.
  // A truncated upstream report cannot prove the absence of unseen errors.
  const reportedErrors = rawReport.issues.numErrors;
  const invalidErrorCount = reportedErrors !== undefined &&
    (typeof reportedErrors !== "number" || !Number.isSafeInteger(reportedErrors) || reportedErrors < 0);
  const hasBlockingEvidence = wasTruncatedBySource || invalidErrorCount ||
    (typeof reportedErrors === "number" && reportedErrors > 0) ||
    normalized.some((entry) => entry.diagnostic.severity === "error");
  if (hasBlockingEvidence && !capped.some((entry) => entry.diagnostic.severity === "error")) {
    capped.push(createInspectionDiagnostic({
      severity: "error",
      code: "GLTF_VALIDATOR:BLOCKING_EVIDENCE",
      message: "The validator reported errors, malformed error evidence, or an incomplete issue list. The diagnostic display limit does not authorize this source.",
      source: "VALIDATOR",
    }));
  }

  if (wasTruncatedBySource || exceedsCap) {
    capped.push(
      createInspectionDiagnostic({
        severity: "info",
        code: "GLTF_VALIDATOR:DIAGNOSTICS_TRUNCATED",
        message: exceedsCap
          ? `Validator diagnostics were truncated to ${String(options.maxDiagnostics)} of ${String(normalized.length)} normalized messages.`
          : "The Khronos glTF Validator itself reported a truncated issue list.",
        source: "VALIDATOR",
      }),
    );
  }

  return Object.freeze(capped);
}
