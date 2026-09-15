/**
 * Extension support classification (RSP-2E, Source 16 §H/§I).
 *
 * This module classifies a PROPOSED extension capability into one of
 * Source 16's four canonical support classes. It does not parse actual
 * glTF extension objects — that belongs to a future intake/inspection
 * implementation.
 */

const EXTENSION_SUPPORT_CLASS_VALUES = [
  "SUPPORTED",
  "PRESERVE_OPAQUE",
  "UNSUPPORTED_BLOCKING",
  "EXPLICIT_DROP_ALLOWED",
] as const;

/** Source-16's exact extension-handling vocabulary — do not rename these into application-specific synonyms. */
export type ExtensionSupportClass = (typeof EXTENSION_SUPPORT_CLASS_VALUES)[number];

export const EXTENSION_SUPPORT_CLASSES: readonly ExtensionSupportClass[] =
  EXTENSION_SUPPORT_CLASS_VALUES;

export function isExtensionSupportClass(value: unknown): value is ExtensionSupportClass {
  return (
    typeof value === "string" &&
    (EXTENSION_SUPPORT_CLASS_VALUES as readonly string[]).includes(value)
  );
}

/**
 * Facts a caller can supply about a proposed extension capability, for
 * classification by {@link classifyExtensionSupport}.
 */
export interface ExtensionCapabilityFacts {
  /** Prep understands enough of the extension's semantics to process it safely. */
  readonly semanticsUnderstood: boolean;
  /** Prep does not interpret the extension, but can prove preservation through the selected path. */
  readonly opaquePreservationProven: boolean;
  /** An explicit user/profile drop policy, with visible evidence/diagnostic, is available for this extension. */
  readonly explicitDropPolicyAvailable: boolean;
}

/**
 * Resolves a proposed extension capability into one of the four canonical
 * {@link ExtensionSupportClass} values. Pure and deterministic.
 *
 * Fail-safe precedence (Source 16 §I):
 *  1. understood                                              -> SUPPORTED
 *  2. not understood + opaque preservation proven              -> PRESERVE_OPAQUE
 *  3. not understood + no preservation proof + explicit-drop
 *     policy explicitly available                              -> EXPLICIT_DROP_ALLOWED
 *  4. otherwise                                                 -> UNSUPPORTED_BLOCKING
 *
 * Unknown extensions are never automatically droppable, and "the parser
 * ignored it" is never treated as equivalent to preservation: both would
 * require `opaquePreservationProven` or `explicitDropPolicyAvailable` to
 * be explicitly and truthfully set to `true` by the caller — this
 * function itself never assumes either.
 */
export function classifyExtensionSupport(facts: ExtensionCapabilityFacts): ExtensionSupportClass {
  if (facts.semanticsUnderstood) {
    return "SUPPORTED";
  }
  if (facts.opaquePreservationProven) {
    return "PRESERVE_OPAQUE";
  }
  if (facts.explicitDropPolicyAvailable) {
    return "EXPLICIT_DROP_ALLOWED";
  }
  return "UNSUPPORTED_BLOCKING";
}
