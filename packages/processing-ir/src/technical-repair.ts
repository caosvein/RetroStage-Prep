/**
 * RSP-4: required technical-repair insertion (canonical Source 18 S11;
 * RSP-4 task S23).
 *
 * Example from Source 18/the RSP-4 task: `SimplifyMesh` invalidates
 * `"tangents"` -> a registered repair (`RegenerateTangents`) must be
 * inserted, deterministically and visibly, immediately after the
 * operation that invalidated it. This module implements the REGISTRY +
 * insertion mechanism only; it does not implement any real
 * simplification or tangent-regeneration algorithm (RSP-4 task S23: "RSP-4
 * need not implement real simplification or tangent generation").
 *
 * A repair insertion:
 *  - is triggered by an EXACT invalidation-tag match against
 *    `TechnicalRepairRegistry` (no heuristics, matching this repository's
 *    established exact-tag-matching discipline -- see invalidation.ts);
 *  - inserts a `RepairInsertion` marked `plannerInserted: true`, distinct
 *    from an authored `PlannedOperation` (RSP-4 task S23: "must be marked
 *    as planner-inserted technical work"), which `asset-translation-plan.ts`
 *    threads into the final plan's step list;
 *  - never invents new aesthetic policy (RSP-4 task S23/S11: the inserted
 *    operation's own `ProcessingOperationDefinition.semanticClass` must be
 *    `BAKED_ASSET_OPERATION` and purely technical -- this module does not
 *    itself alter any profile/recipe intent).
 */

function isNonEmptyTrimmedString(value: unknown): value is string {
  return typeof value === "string" && value.length > 0 && value === value.trim();
}

/** A declared "if this invalidation tag fires, insert this repair operation" rule. */
export interface TechnicalRepairRule {
  readonly invalidatesTag: string;
  readonly repairOperationType: string;
}

export function createTechnicalRepairRule(input: TechnicalRepairRule): TechnicalRepairRule {
  if (!isNonEmptyTrimmedString(input.invalidatesTag)) {
    throw new TypeError("TechnicalRepairRule.invalidatesTag must be a non-empty string.");
  }
  if (!isNonEmptyTrimmedString(input.repairOperationType)) {
    throw new TypeError("TechnicalRepairRule.repairOperationType must be a non-empty string.");
  }
  return Object.freeze({
    invalidatesTag: input.invalidatesTag,
    repairOperationType: input.repairOperationType,
  });
}

/** `invalidatesTag -> TechnicalRepairRule`. At most one repair rule per invalidation tag (RSP-4 keeps this 1:1 for determinism/simplicity). */
export type TechnicalRepairRegistry = ReadonlyMap<string, TechnicalRepairRule>;

export function createTechnicalRepairRegistry(
  rules: Iterable<TechnicalRepairRule>,
): TechnicalRepairRegistry {
  const registry = new Map<string, TechnicalRepairRule>();
  for (const raw of rules) {
    const rule = createTechnicalRepairRule(raw);
    if (registry.has(rule.invalidatesTag)) {
      throw new TypeError(
        `createTechnicalRepairRegistry: duplicate rule for invalidation tag "${rule.invalidatesTag}".`,
      );
    }
    registry.set(rule.invalidatesTag, rule);
  }
  return registry;
}

/** One planner-inserted repair, distinct from an authored operation. */
export interface RepairInsertion {
  readonly plannerInserted: true;
  readonly repairOperationType: string;
  readonly triggeredByInvalidatesTag: string;
  /** The `operationType` (or a prior repair's `repairOperationType`) whose invalidation triggered this repair -- evidence only. */
  readonly triggeredAfterOperationType: string;
}

/**
 * Given the (deduplicated, order-preserving) list of invalidation tags one
 * planned operation declared, returns the deterministic, ordered list of
 * repairs `registry` requires -- one {@link RepairInsertion} per matching
 * tag, in the same order the tags were declared. Returns `[]` if no tag
 * matches (no repair required).
 */
export function resolveRequiredRepairs(
  triggeredAfterOperationType: string,
  invalidatesTags: readonly string[],
  registry: TechnicalRepairRegistry,
): readonly RepairInsertion[] {
  const repairs: RepairInsertion[] = [];
  for (const tag of invalidatesTags) {
    const rule = registry.get(tag);
    if (rule !== undefined) {
      repairs.push({
        plannerInserted: true,
        repairOperationType: rule.repairOperationType,
        triggeredByInvalidatesTag: tag,
        triggeredAfterOperationType,
      });
    }
  }
  return repairs;
}
