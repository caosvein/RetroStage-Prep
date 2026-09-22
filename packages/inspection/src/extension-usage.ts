/**
 * RSP-5: per-extension classification, reusing (never redefining)
 * `@retrostage-prep/asset-semantics`'s `ExtensionSupportClass` vocabulary
 * (`SUPPORTED` / `PRESERVE_OPAQUE` / `UNSUPPORTED_BLOCKING` /
 * `EXPLICIT_DROP_ALLOWED`). This package does not itself decide a source's
 * extension classification -- `intake` computes each entry's
 * `supportClass` by calling asset-semantics's `classifyExtensionSupport`
 * (and, for the two known compressed-source features, cross-checking
 * `resolveSourceFeatureCompatibility`); this module only defines the typed,
 * validated shape that decision is recorded in.
 *
 * `hasBlockingExtension` is the single, shared "is this source safe to hand
 * to a real decoder/renderer" check both `intake` (primary gate, before any
 * decode is attempted) and `preview-babylon` (independent defense-in-depth
 * re-check, before Babylon's loader is ever invoked) call -- so the
 * definition of "blocking" lives in exactly one place. See
 * docs/architecture/RSP-5_GLTF_INTAKE_INSPECTION_PREVIEW_PACKAGE_DESIGN.md
 * §3 step 3 and §4 for the two call sites this function anchors.
 */

import { isExtensionSupportClass, type ExtensionSupportClass } from "@retrostage-prep/asset-semantics";

function isNonEmptyTrimmedString(value: unknown): value is string {
  return typeof value === "string" && value.length > 0 && value === value.trim();
}

export interface InspectionExtensionEntry {
  readonly extensionName: string;
  /** Whether this extension appeared in the source's `extensionsRequired` (not merely `extensionsUsed`). */
  readonly required: boolean;
  readonly supportClass: ExtensionSupportClass;
}

export interface CreateInspectionExtensionEntryInput {
  readonly extensionName: string;
  readonly required: boolean;
  readonly supportClass: ExtensionSupportClass;
}

export function createInspectionExtensionEntry(
  input: CreateInspectionExtensionEntryInput,
): InspectionExtensionEntry {
  if (!isNonEmptyTrimmedString(input.extensionName)) {
    throw new TypeError("InspectionExtensionEntry.extensionName must be a non-empty string.");
  }
  if (typeof input.required !== "boolean") {
    throw new TypeError("InspectionExtensionEntry.required must be a boolean.");
  }
  if (!isExtensionSupportClass(input.supportClass)) {
    throw new TypeError("InspectionExtensionEntry.supportClass must be a valid ExtensionSupportClass.");
  }
  return Object.freeze({
    extensionName: input.extensionName,
    required: input.required,
    supportClass: input.supportClass,
  });
}

export function isInspectionExtensionEntry(value: unknown): value is InspectionExtensionEntry {
  if (typeof value !== "object" || value === null) {
    return false;
  }
  const candidate = value as Record<string, unknown>;
  return (
    isNonEmptyTrimmedString(candidate.extensionName) &&
    typeof candidate.required === "boolean" &&
    isExtensionSupportClass(candidate.supportClass)
  );
}

/** Every extension entry found in a source, canonically sorted by `extensionName` for deterministic serialization. */
export type InspectionExtensionUsage = readonly InspectionExtensionEntry[];

export function createInspectionExtensionUsage(
  entries: readonly InspectionExtensionEntry[],
): InspectionExtensionUsage {
  const names = new Set<string>();
  for (const entry of entries) {
    if (!isInspectionExtensionEntry(entry)) {
      throw new TypeError("InspectionExtensionUsage must contain only InspectionExtensionEntry values.");
    }
    if (names.has(entry.extensionName)) {
      throw new TypeError(
        `createInspectionExtensionUsage: duplicate extensionName "${entry.extensionName}".`,
      );
    }
    names.add(entry.extensionName);
  }
  const sorted = [...entries].sort((a, b) =>
    a.extensionName < b.extensionName ? -1 : a.extensionName > b.extensionName ? 1 : 0,
  );
  return Object.freeze(sorted);
}

export function isInspectionExtensionUsage(value: unknown): value is InspectionExtensionUsage {
  return Array.isArray(value) && value.every((entry) => isInspectionExtensionEntry(entry));
}

/**
 * True if any extension in `usage` is classified `UNSUPPORTED_BLOCKING`.
 * Per the RSP-5 dependency-admission decision
 * (docs/dependency-admission/RSP-5_GLTF_INTAKE_DEPENDENCY_ADMISSION.md §4),
 * `KHR_draco_mesh_compression`, `EXT_meshopt_compression`, and
 * `KHR_texture_basisu` are always classified `UNSUPPORTED_BLOCKING` today
 * (no decoder is admitted) -- but this function does not hard-code those
 * three names; it reads whatever classification `intake` already computed,
 * so any other extension `intake`'s registry someday classifies as
 * blocking is caught by the same single check.
 */
export function hasBlockingExtension(usage: InspectionExtensionUsage): boolean {
  return usage.some((entry) => entry.supportClass === "UNSUPPORTED_BLOCKING");
}
