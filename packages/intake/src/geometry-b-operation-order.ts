/**
 * RSP-6G-B CORR1 (Blocker 2): the narrow, B-specific SAME-STAGE ORDER
 * validation.
 *
 * THE DEFECT THIS CLOSES. `@retrostage-prep/processing-ir`'s
 * `AssetTranslationPlan` orders two operations of the SAME stage by AUTHORED
 * order only. The real execution order of RSP-6G-B's same-stage operations is
 * not authored -- it is a fixed internal call sequence of the trusted
 * geometry-candidate worker:
 *
 *   Stage 30 (TOPOLOGY):             `AssetSafeCleanup`          BEFORE `SimplifyMesh`
 *   Stage 40 (GEOMETRY_ATTRIBUTES):  `QuantizeGeometryPositions` BEFORE `QuantizeGeometryAttributes`
 *
 * so a recipe authoring the opposite order would yield a resolved plan that
 * DISAGREES with what actually runs (and with the evidence the worker
 * returns). The earlier slice recorded that as an accepted limitation; it is
 * not acceptable: a plan must not describe an order the worker will not run.
 *
 * THE FIX: fail closed, never reorder. A resolved recipe whose enabled B
 * operations are authored in an order the worker cannot honor is REJECTED at
 * the existing trusted recipe/binding boundaries
 * (`parseCandidateLadderTierIntent` for Stage 30,
 * `parseGeometryPrecisionTierIntent` / `parseGeometryPrecisionRecipeBinding`
 * for Stage 40) with the stable outcome kind `INVALID_OPERATION_ORDER`,
 * BEFORE any worker is dispatched. Nothing is silently reordered, and the
 * generic processing-ir planner is untouched.
 *
 * SCOPE. Only ENABLED operations count (a disabled operation expresses no
 * intent). A rule binds only when BOTH of its operations are present -- a
 * cleanup-only, simplify-only, positions-only or attributes-only recipe is
 * never rejected by this module (other boundaries own those defects).
 * Operations of other types, and operations in other stages, never
 * participate. Legacy recipes (neither B operation) are unaffected.
 *
 * The tangent repair that follows Stage 40 is planner-INSERTED after the last
 * authored invalidator and executed exactly once at the end of the worker; it
 * is never authored, so it has no rule here (the integration test pins it).
 */
import type { ResolvedRecipe } from "@retrostage-prep/translation-core";

import { ASSET_SAFE_CLEANUP_OPERATION_TYPE } from "./asset-safe-cleanup-operation-definition.ts";
import { QUANTIZE_GEOMETRY_ATTRIBUTES_OPERATION_TYPE } from "./geometry-attribute-operation-definition.ts";
import { SIMPLIFY_MESH_OPERATION_TYPE } from "./geometry-candidate-operation-definition.ts";
import { QUANTIZE_GEOMETRY_POSITIONS_OPERATION_TYPE } from "./geometry-precision-operation-definition.ts";

/** The stable failure name callers and tests key on (never free text). */
export const INVALID_OPERATION_ORDER = "INVALID_OPERATION_ORDER" as const;

/** One fixed worker ordering: within `stageName`, `first` always executes before `second`. */
export interface BOperationOrderRule {
  readonly stageName: "TOPOLOGY" | "GEOMETRY_ATTRIBUTES";
  readonly stageId: 30 | 40;
  readonly first: string;
  readonly second: string;
}

/** Stage 30: cleanup runs on the derived Document before the simplifier ever sees it. */
export const STAGE_30_CLEANUP_BEFORE_SIMPLIFY_RULE: BOperationOrderRule = Object.freeze({
  stageName: "TOPOLOGY",
  stageId: 30,
  first: ASSET_SAFE_CLEANUP_OPERATION_TYPE,
  second: SIMPLIFY_MESH_OPERATION_TYPE,
});

/** Stage 40: the position half of the one Stage-40 candidate runs before the attribute half. */
export const STAGE_40_POSITIONS_BEFORE_ATTRIBUTES_RULE: BOperationOrderRule = Object.freeze({
  stageName: "GEOMETRY_ATTRIBUTES",
  stageId: 40,
  first: QUANTIZE_GEOMETRY_POSITIONS_OPERATION_TYPE,
  second: QUANTIZE_GEOMETRY_ATTRIBUTES_OPERATION_TYPE,
});

/** Every B same-stage rule, in stage order. */
export const B_SAME_STAGE_OPERATION_ORDER_RULES: readonly BOperationOrderRule[] = Object.freeze([
  STAGE_30_CLEANUP_BEFORE_SIMPLIFY_RULE,
  STAGE_40_POSITIONS_BEFORE_ATTRIBUTES_RULE,
]);

/**
 * Returns a human-readable violation reason when `resolvedRecipe` authors an
 * enabled `rule.second` operation BEFORE an enabled `rule.first` operation,
 * or `undefined` when the order is honorable (including whenever either
 * operation is absent or disabled).
 *
 * With duplicates (rejected by their own boundaries as ambiguous) the check is
 * the strictest one: ANY enabled `second` positioned before ANY enabled
 * `first` is a violation.
 */
export function findBOperationOrderViolation(resolvedRecipe: ResolvedRecipe, rule: BOperationOrderRule): string | undefined {
  let earliestSecond = -1;
  let latestFirst = -1;
  for (const [index, operation] of resolvedRecipe.operations.entries()) {
    if (!operation.enabled) {
      continue;
    }
    if (operation.operationType === rule.first) {
      latestFirst = index;
    } else if (operation.operationType === rule.second && earliestSecond === -1) {
      earliestSecond = index;
    }
  }
  if (earliestSecond === -1 || latestFirst === -1 || earliestSecond > latestFirst) {
    return undefined;
  }
  return (
    `resolvedRecipe "${resolvedRecipe.recipeId}" authors "${rule.second}" (operation index ${String(earliestSecond)}) before "${rule.first}" (operation index ${String(latestFirst)}); ` +
    `Stage ${String(rule.stageId)} (${rule.stageName}) always executes "${rule.first}" before "${rule.second}", so this authored order would make the resolved AssetTranslationPlan disagree with the order the worker runs. ` +
    `Author "${rule.first}" first -- the order is never silently rewritten.`
  );
}
