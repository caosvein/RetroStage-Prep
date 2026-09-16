/**
 * RSP-4: processing-stage vocabulary and canonical ordering (canonical
 * Source 18 S5/S6).
 *
 * Every planned operation belongs to exactly one of these stages. The
 * numeric prefixes are Source 18's own stage identifiers (not arbitrary
 * array indices) -- kept explicit so a future stage can be inserted
 * between two existing ones (e.g. a hypothetical "45") without
 * renumbering everything, though RSP-4 itself does not add any stage
 * beyond Source 18's initial list (RSP-4 task S17: "Do not invent new
 * stages unless canonical Source 18 requires them").
 */

export interface ProcessingStage {
  readonly id: number;
  readonly name: string;
}

const PROCESSING_STAGES_LIST: readonly ProcessingStage[] = [
  { id: 0, name: "INGEST" },
  { id: 10, name: "NORMALIZE" },
  { id: 20, name: "ANALYZE" },
  { id: 30, name: "TOPOLOGY" },
  { id: 40, name: "GEOMETRY_ATTRIBUTES" },
  { id: 50, name: "APPEARANCE_TRANSFER" },
  { id: 60, name: "TEXTURE_SPATIAL" },
  { id: 70, name: "COLOR_PALETTE" },
  { id: 80, name: "MATERIAL_FINALIZATION" },
  { id: 90, name: "ANIMATION" },
  { id: 100, name: "CANDIDATE_VALIDATION" },
  { id: 110, name: "ENCODE_ASSEMBLE" },
  { id: 120, name: "FINAL_ARTIFACT_VALIDATION" },
  { id: 130, name: "PUBLISH_EXPORT" },
];

/** Every stage name, in canonical execution order. */
export type ProcessingStageName = (typeof PROCESSING_STAGES_LIST)[number]["name"];

/** All stages, in canonical execution order (ascending `id`). */
export const PROCESSING_STAGES: readonly ProcessingStage[] = PROCESSING_STAGES_LIST;

const STAGE_ORDER_BY_NAME: ReadonlyMap<ProcessingStageName, number> = new Map(
  PROCESSING_STAGES_LIST.map((stage) => [stage.name, stage.id]),
);

export function isProcessingStageName(value: unknown): value is ProcessingStageName {
  return typeof value === "string" && STAGE_ORDER_BY_NAME.has(value);
}

/** The canonical numeric order for `stageName`. Throws if `stageName` is not a known stage. */
export function processingStageOrder(stageName: ProcessingStageName): number {
  const order = STAGE_ORDER_BY_NAME.get(stageName);
  if (order === undefined) {
    throw new TypeError(`processingStageOrder: unknown processing stage "${String(stageName)}".`);
  }
  return order;
}

/**
 * Compares two stage names by canonical order (ascending) -- suitable for
 * `Array.prototype.sort`. Throws if either name is unknown.
 */
export function compareProcessingStages(a: ProcessingStageName, b: ProcessingStageName): number {
  return processingStageOrder(a) - processingStageOrder(b);
}
