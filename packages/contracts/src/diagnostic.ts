/**
 * Diagnostic severity and diagnostic record contracts (RSP-1C).
 *
 * These are the shared, headless building blocks other RetroStage Prep
 * packages use to report structured problems/information. RSP-1C defines
 * only the shared shape here — no specific validation, translation, or IO
 * diagnostic content, which belongs to whichever package owns that concern.
 */

const DIAGNOSTIC_SEVERITY_VALUES = ["error", "warning", "info"] as const;

/** Severity level of a {@link Diagnostic}. */
export type DiagnosticSeverity = (typeof DIAGNOSTIC_SEVERITY_VALUES)[number];

/** All valid {@link DiagnosticSeverity} values, in descending severity order. */
export const DIAGNOSTIC_SEVERITIES: readonly DiagnosticSeverity[] = DIAGNOSTIC_SEVERITY_VALUES;

/** Runtime type guard for {@link DiagnosticSeverity}. */
export function isDiagnosticSeverity(value: unknown): value is DiagnosticSeverity {
  return (
    typeof value === "string" && (DIAGNOSTIC_SEVERITY_VALUES as readonly string[]).includes(value)
  );
}

/**
 * A small, serializable diagnostic record.
 *
 * Deliberately minimal and domain-agnostic — RSP-1C defines only the
 * shared shape, not any specific validation/translation diagnostic content.
 */
export interface Diagnostic {
  readonly severity: DiagnosticSeverity;
  readonly code: string;
  readonly message: string;
}

/**
 * Validates and constructs a {@link Diagnostic}.
 *
 * Throws a `TypeError` if `severity` is not a valid
 * {@link DiagnosticSeverity}, or if `code`/`message` is empty.
 */
export function createDiagnostic(
  severity: DiagnosticSeverity,
  code: string,
  message: string,
): Diagnostic {
  if (!isDiagnosticSeverity(severity)) {
    throw new TypeError(`Invalid Diagnostic severity: ${JSON.stringify(severity)}.`);
  }
  if (code.trim().length === 0) {
    throw new TypeError("Invalid Diagnostic: code must be a non-empty string.");
  }
  if (message.trim().length === 0) {
    throw new TypeError("Invalid Diagnostic: message must be a non-empty string.");
  }
  return { severity, code, message };
}

/** Runtime type guard for {@link Diagnostic}. */
export function isDiagnostic(value: unknown): value is Diagnostic {
  if (typeof value !== "object" || value === null) {
    return false;
  }
  const candidate = value as Record<string, unknown>;
  return (
    isDiagnosticSeverity(candidate.severity) &&
    typeof candidate.code === "string" &&
    candidate.code.trim().length > 0 &&
    typeof candidate.message === "string" &&
    candidate.message.trim().length > 0
  );
}
