/**
 * RSP-5 correction §5: a small, honest classification of WHY a "blocked"
 * status happened, used to compose the diagnostics panel's WHAT HAPPENED /
 * WHY IT MATTERS / WHAT TO DO structure (design pack §13) without
 * fabricating per-instance detail this app does not actually have. WHY IT
 * MATTERS and WHAT TO DO below are deliberately general, always-true
 * statements about the CATEGORY, never invented specifics about one
 * particular file -- the specific evidence (exact byte counts, the named
 * extension, which dimension is unknown) already lives in `reason`
 * (`describeBlockedOutcome`/`describePreviewLoadRefusal`) and in the raw
 * `diagnostics` shown under "Details".
 */

export type BlockedCategory =
  | "INTAKE_REFUSED"
  | "PREVIEW_EXTENSION_NO_DECODER"
  | "PREVIEW_EXTENSION_UNSUPPORTED"
  | "PREVIEW_BUDGET"
  | "PREVIEW_UNSAFE_METADATA"
  | "PREVIEW_MALFORMED";

export interface BlockedCategoryCopy {
  readonly whyItMatters: string;
  readonly whatToDo: string;
}

const COPY: Readonly<Record<BlockedCategory, BlockedCategoryCopy>> = {
  INTAKE_REFUSED: {
    whyItMatters: "The source could not be admitted for inspection, so nothing was loaded.",
    whatToDo: "Check the details below, then adjust the source (or try a different file) and import again.",
  },
  // RSP-5 task 15 correction (2026-09-21): split from one generic
  // "no decoder" copy into two honest categories -- see
  // `@retrostage-prep/preview-babylon`'s `PreviewExtensionRefusalReason`
  // doc comment for the full rationale. A material/scene feature this
  // build has not yet classified SUPPORTED (e.g. KHR_materials_specular
  // before this correction) is NOT a missing decoder: the geometry and
  // texture bytes are perfectly readable, only that one extension's own
  // semantics are not recognized yet.
  PREVIEW_EXTENSION_NO_DECODER: {
    whyItMatters:
      "This build has no decoder for the named extension, so the geometry or texture data cannot be safely read.",
    whatToDo: "Re-export the source without this extension (or with a fallback), then import again.",
  },
  PREVIEW_EXTENSION_UNSUPPORTED: {
    whyItMatters:
      "This build does not yet recognize this required extension's own data, so it cannot confirm what it changes about the material or scene -- the underlying geometry and texture data itself is readable.",
    whatToDo: "Re-export the source without requiring this extension (letting a viewer fall back to the base material/scene data), then import again.",
  },
  PREVIEW_BUDGET: {
    whyItMatters: "Rendering this source could exceed what this preview can safely handle.",
    whatToDo: "Reduce the source's size or complexity (fewer/smaller textures, less geometry), then import again.",
  },
  PREVIEW_UNSAFE_METADATA: {
    whyItMatters: "The exact resource cost could not be determined from the source, so it was not safe to guess.",
    whatToDo: "Check that the source's image/texture data isn't missing or corrupted, then import again.",
  },
  PREVIEW_MALFORMED: {
    whyItMatters: "The staged preview data was incomplete or invalid.",
    whatToDo: "Try importing the source again.",
  },
};

export function blockedCategoryCopy(category: BlockedCategory): BlockedCategoryCopy {
  return COPY[category];
}
