/**
 * Source-storage mode vocabulary (RSP-2F, Source 17 SS13, Source 05).
 *
 * The product decision among these four modes is explicitly OPEN. This
 * module represents the vocabulary only -- it selects no default, and
 * implements no copying/content-addressing/relocation/import/portability
 * behavior for any mode. Source preservation remains mandatory regardless
 * of which mode is eventually chosen.
 */

const SOURCE_STORAGE_MODE_VALUES = ["REFERENCE", "COPY_IN", "CONTENT_MANAGED", "HYBRID"] as const;

export type SourceStorageMode = (typeof SOURCE_STORAGE_MODE_VALUES)[number];

export const SOURCE_STORAGE_MODES: readonly SourceStorageMode[] = SOURCE_STORAGE_MODE_VALUES;

export function isSourceStorageMode(value: unknown): value is SourceStorageMode {
  return typeof value === "string" && (SOURCE_STORAGE_MODE_VALUES as readonly string[]).includes(value);
}

/**
 * The source-storage-mode product decision's current state. This package
 * deliberately does NOT export a `DEFAULT_SOURCE_STORAGE_MODE` constant or
 * prefer any one mode in production code -- see Source 17 SS13 ("Current
 * decision: OPEN") and RSP-2F boundary SSN.
 */
export const SOURCE_STORAGE_MODE_SELECTION_STATE = "OPEN" as const;

export type SourceStorageModeSelectionState = typeof SOURCE_STORAGE_MODE_SELECTION_STATE;
