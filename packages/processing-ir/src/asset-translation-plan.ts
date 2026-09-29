/**
 * RSP-4: deterministic `AssetTranslationPlan` resolution (canonical
 * Source 10 S21, Source 18 S11; RSP-4 task S19).
 *
 * ```text
 * ResolvedRecipe + AssetSemantics(-derived PlanningFacts) + CapabilityManifest + StageConstraints(ProcessingOperationDefinition.stage)
 *   = AssetTranslationPlan
 * ```
 *
 * Only `BAKED_ASSET_OPERATION`-classified, `enabled` resolved operations
 * ever enter `steps` (RSP-4 task S12 hard rule) -- `PREVIEW_ONLY` and
 * `DOWNSTREAM_SUGGESTION` operations are resolved separately by
 * preview-downstream.ts and can never reach this plan. This resolver is
 * pure: it never touches the filesystem, never mutates
 * `input.resolvedRecipe`, and never consults external/"current" profile
 * defaults (RSP-4 task S13/S14) -- every input it reasons about is
 * supplied explicitly by the caller.
 *
 * RSP-4 scope limit, stated explicitly (not silently): technical-repair
 * insertion (technical-repair.ts) is ONE level deep -- an inserted repair
 * step's own invalidations are recorded but do not themselves trigger a
 * further repair cascade. Source 18/the RSP-4 task's own worked example
 * ("simplify -> tangents invalid -> regenerate tangents required") is a
 * single-level cascade; multi-level repair-of-repair resolution is left
 * to a later milestone if real operations ever require it.
 *
 * RSP-6F-D Blocker 1 correction: a single `repairOperationType` can be
 * triggered by MORE THAN ONE authored operation (e.g. both `SimplifyMesh`
 * and `QuantizeGeometryPositions` independently invalidate "tangents").
 * That is still only a one-level cascade (no repair's own invalidates
 * feed back in), but inserting one repair step per triggering operation
 * would let the plan claim a repair is satisfied and then, later in the
 * same plan, silently go stale again -- so this resolver deduplicates by
 * `repairOperationType` across the whole plan and keeps only the repair
 * required by the LAST authored operation (by authored/stage order) that
 * needs it. See the `latestRepairByType` map below.
 */

import type { RecipeHash, ToolchainIdentity } from "@retrostage-prep/contracts";
import type { JsonValue } from "@retrostage-prep/project-domain";
import type { LossDimension, PreservationFeature } from "@retrostage-prep/asset-semantics";
import type { ResolvedRecipe, ResolvedRecipeOperation } from "@retrostage-prep/translation-core";

import type { CapabilityManifest } from "./capability.ts";
import {
  evaluateOperationPreconditions,
  requireOperationDefinition,
  resolveOperationCapability,
  type OperationDefinitionRegistry,
  type ProcessingOperationDefinition,
} from "./operation-definition.ts";
import type { PlanningFacts } from "./preconditions.ts";
import { compareProcessingStages, type ProcessingStageName } from "./stages.ts";
import {
  createTechnicalRepairRegistry,
  resolveRequiredRepairs,
  type RepairInsertion,
  type TechnicalRepairRegistry,
} from "./technical-repair.ts";
import type { DeterminismClass } from "./capability.ts";

/**
 * RSP-6F-D three-blocker correction (PLAN-ID): the one canonical version
 * string representing `resolveAssetTranslationPlan`'s own semantic
 * execution-planning/repair-insertion ALGORITHM behavior -- as opposed to
 * `TechnicalRepairRegistry`'s DATA (which tags trigger which repair
 * type), which already participated in `ToolchainIdentity` via CORR1.
 * Every real caller building a `ToolchainManifest`
 * (`processingPlannerImplementationVersion`, `toolchain-identity.ts`)
 * reuses this constant rather than inventing its own string, mirroring
 * `ASSET_SEMANTICS_NORMALIZATION_VERSION`'s existing single-source-of-
 * truth discipline for `semanticNormalizationVersion`. Bumped whenever
 * this resolver's planning/repair-insertion semantics materially change
 * -- the Blocker 1 correction (deduplicate a repeatedly-triggered repair
 * type to one insertion at the last authored trigger, rather than one
 * insertion per triggering operation) is the change that MOTIVATED this
 * constant's existence, so it starts at v2 (v1 names the pre-correction,
 * one-repair-per-trigger behavior this module no longer implements).
 * This constant is never read by `resolveAssetTranslationPlan` itself --
 * like `prepEngineVersion`, it exists purely as opaque identity-authority
 * bookkeeping for `computeToolchainIdentity`, not runtime-consumed
 * configuration.
 */
export const ASSET_TRANSLATION_PLAN_IMPLEMENTATION_VERSION = "rsp6fd.asset-translation-plan.v2-dedup-last-trigger-wins" as const;

// ---------------------------------------------------------------------------
// Plan step shapes
// ---------------------------------------------------------------------------

interface PlannedStepCommon {
  readonly stage: ProcessingStageName;
  readonly invalidates: readonly string[];
  readonly preserves: readonly PreservationFeature[];
  readonly lossDimensions: readonly LossDimension[];
  readonly determinismClass: DeterminismClass;
  readonly implementationCapability: string;
}

export interface PlannedOperationStep extends PlannedStepCommon {
  readonly kind: "AUTHORED";
  readonly operationId: ResolvedRecipeOperation["operationId"];
  readonly operationType: string;
  readonly parameters: JsonValue;
}

export interface PlannedRepairStep extends PlannedStepCommon {
  readonly kind: "REPAIR";
  readonly repairOperationType: string;
  readonly triggeredByInvalidatesTag: string;
  readonly triggeredAfterOperationType: string;
}

export type PlannedStep = PlannedOperationStep | PlannedRepairStep;

const PLAN_BLOCK_REASON_VALUES = [
  "UNKNOWN_OPERATION_TYPE",
  "CAPABILITY_UNAVAILABLE",
  "PRECONDITION_BLOCKED",
  "PRECONDITION_SKIPPED",
  "FALLBACK_UNAVAILABLE",
] as const;
export type PlanBlockReason = (typeof PLAN_BLOCK_REASON_VALUES)[number];
export const PLAN_BLOCK_REASONS: readonly PlanBlockReason[] = PLAN_BLOCK_REASON_VALUES;

export interface PlanBlockedEntry {
  readonly operationType: string;
  readonly reason: PlanBlockReason;
  readonly detail: string;
}

export interface AssetTranslationPlan {
  readonly recipeId: ResolvedRecipe["recipeId"];
  readonly recipeHash: RecipeHash;
  readonly toolchainIdentity: ToolchainIdentity;
  /** Canonical stage order, then authored order within a stage; inserted repairs immediately follow the step that triggered them. */
  readonly steps: readonly PlannedStep[];
  readonly blocked: readonly PlanBlockedEntry[];
}

export interface ResolveAssetTranslationPlanInput {
  readonly resolvedRecipe: ResolvedRecipe;
  readonly toolchainIdentity: ToolchainIdentity;
  readonly operationDefinitions: OperationDefinitionRegistry;
  readonly capabilities: CapabilityManifest;
  readonly planningFacts: PlanningFacts;
  readonly technicalRepairs?: TechnicalRepairRegistry;
}

interface SingleOperationPlanResult {
  readonly step?: PlannedOperationStep;
  readonly blocked?: PlanBlockedEntry;
}

function planSingleBakedOperation(
  operationId: ResolvedRecipeOperation["operationId"],
  operationType: string,
  parameters: JsonValue,
  operationDefinitions: OperationDefinitionRegistry,
  capabilities: CapabilityManifest,
  planningFacts: PlanningFacts,
): SingleOperationPlanResult {
  let definition: ProcessingOperationDefinition;
  try {
    definition = requireOperationDefinition(operationDefinitions, operationType);
  } catch {
    return {
      blocked: {
        operationType,
        reason: "UNKNOWN_OPERATION_TYPE",
        detail: `No ProcessingOperationDefinition is registered for "${operationType}".`,
      },
    };
  }

  const preconditionResult = evaluateOperationPreconditions(definition, planningFacts);
  if (preconditionResult.outcome === "BLOCKED") {
    return {
      blocked: {
        operationType,
        reason: "PRECONDITION_BLOCKED",
        detail: `Missing required facts: ${preconditionResult.missingFacts.join(", ")}.`,
      },
    };
  }
  if (preconditionResult.outcome === "SKIPPED") {
    return {
      blocked: {
        operationType,
        reason: "PRECONDITION_SKIPPED",
        detail: `Skipped -- missing facts: ${preconditionResult.missingFacts.join(", ")}.`,
      },
    };
  }
  if (preconditionResult.outcome === "FALLBACK") {
    const fallbackResult = planSingleBakedOperation(
      operationId,
      preconditionResult.fallbackOperationType,
      parameters,
      operationDefinitions,
      capabilities,
      planningFacts,
    );
    if (fallbackResult.step !== undefined) {
      return fallbackResult;
    }
    return {
      blocked: {
        operationType,
        reason: "FALLBACK_UNAVAILABLE",
        detail: `Fallback "${preconditionResult.fallbackOperationType}" for "${operationType}" is also unavailable: ${fallbackResult.blocked?.detail ?? "unknown reason"}`,
      },
    };
  }

  const capabilityResult = resolveOperationCapability(definition, capabilities);
  if (capabilityResult.status === "UNAVAILABLE") {
    return {
      blocked: {
        operationType,
        reason: "CAPABILITY_UNAVAILABLE",
        detail: `Required capability "${definition.implementationCapability}" is not admitted.`,
      },
    };
  }

  return {
    step: {
      kind: "AUTHORED",
      operationId,
      operationType,
      stage: definition.stage,
      parameters,
      invalidates: definition.invalidates,
      preserves: definition.preserves,
      lossDimensions: definition.lossDimensions,
      determinismClass: definition.determinismClass,
      implementationCapability: definition.implementationCapability,
    },
  };
}

function planRepair(
  repair: RepairInsertion,
  operationDefinitions: OperationDefinitionRegistry,
  capabilities: CapabilityManifest,
): PlannedRepairStep | PlanBlockedEntry {
  let definition: ProcessingOperationDefinition;
  try {
    definition = requireOperationDefinition(operationDefinitions, repair.repairOperationType);
  } catch {
    return {
      operationType: repair.repairOperationType,
      reason: "UNKNOWN_OPERATION_TYPE",
      detail: `Repair operation "${repair.repairOperationType}" (triggered by "${repair.triggeredByInvalidatesTag}") has no registered definition.`,
    };
  }
  const capabilityResult = resolveOperationCapability(definition, capabilities);
  if (capabilityResult.status === "UNAVAILABLE") {
    return {
      operationType: repair.repairOperationType,
      reason: "CAPABILITY_UNAVAILABLE",
      detail: `Repair operation "${repair.repairOperationType}" requires capability "${definition.implementationCapability}", which is not admitted.`,
    };
  }
  return {
    kind: "REPAIR",
    repairOperationType: repair.repairOperationType,
    triggeredByInvalidatesTag: repair.triggeredByInvalidatesTag,
    triggeredAfterOperationType: repair.triggeredAfterOperationType,
    stage: definition.stage,
    invalidates: definition.invalidates,
    preserves: definition.preserves,
    lossDimensions: definition.lossDimensions,
    determinismClass: definition.determinismClass,
    implementationCapability: definition.implementationCapability,
  };
}

function isBlockedEntry(value: PlannedRepairStep | PlanBlockedEntry): value is PlanBlockedEntry {
  return !("kind" in value);
}

/**
 * Resolves a deterministic {@link AssetTranslationPlan} from
 * `input.resolvedRecipe`. See this module's doc comment for the exact
 * algorithm and RSP-4's stated single-level repair-cascade scope limit.
 */
export function resolveAssetTranslationPlan(
  input: ResolveAssetTranslationPlanInput,
): AssetTranslationPlan {
  const technicalRepairs = input.technicalRepairs ?? createTechnicalRepairRegistry([]);
  const blocked: PlanBlockedEntry[] = [];

  // Only BAKED_ASSET_OPERATION, enabled operations may ever enter the
  // plan (RSP-4 task S12 hard rule) -- authored order preserved for the
  // initial pass; final ordering is stage order + authored order within
  // a stage, applied by the stable sort below.
  const bakedOperations = input.resolvedRecipe.operations.filter(
    (operation) => operation.enabled && operation.semanticClass === "BAKED_ASSET_OPERATION",
  );

  interface OrderedStep {
    readonly step: PlannedStep;
    readonly authoredIndex: number;
  }
  const orderedSteps: OrderedStep[] = [];

  // RSP-6F-D Blocker 1: a `repairOperationType` must appear AT MOST ONCE
  // in the final plan, never once per authored operation that happens to
  // invalidate it. Two (or more) authored operations independently
  // declaring the same invalidation tag in their own `invalidates` set
  // (e.g. both `SimplifyMesh` and `QuantizeGeometryPositions` declaring
  // "tangents") is legitimate -- each one's own repair requirement is
  // still resolved via `resolveRequiredRepairs` below -- but claiming the
  // repair twice would be a lie: a plan must never assert a repair is
  // satisfied before a LATER geometry mutation in the same plan makes it
  // stale again. So candidate repairs are collected keyed by
  // `repairOperationType` as authored operations are visited in order;
  // each later trigger for the same repair type overwrites the earlier
  // one, so only the LAST authored operation that required it survives,
  // and the single resulting repair is inserted at THAT operation's
  // authored index (i.e. after the last operation that actually needs
  // it) once the full authored pass below completes. This keeps
  // `resolveRequiredRepairs`/`technical-repair.ts` itself untouched --
  // "given one operation's invalidates set, return the repairs it
  // individually triggers" is still correct -- the dedup belongs in this
  // caller's aggregation across the whole plan.
  const latestRepairByType = new Map<
    string,
    { readonly repair: RepairInsertion; readonly authoredIndex: number }
  >();

  bakedOperations.forEach((operation, authoredIndex) => {
    const result = planSingleBakedOperation(
      operation.operationId,
      operation.operationType,
      operation.parameters,
      input.operationDefinitions,
      input.capabilities,
      input.planningFacts,
    );
    if (result.blocked !== undefined) {
      blocked.push(result.blocked);
      return;
    }
    const step = result.step as PlannedOperationStep;
    orderedSteps.push({ step, authoredIndex });

    const repairs = resolveRequiredRepairs(step.operationType, step.invalidates, technicalRepairs);
    for (const repair of repairs) {
      latestRepairByType.set(repair.repairOperationType, { repair, authoredIndex });
    }
  });

  // Insert each deduplicated repair exactly once, at the authored index
  // of the LAST operation that required it -- never before an earlier
  // trigger's own index, which would place the repair before a later
  // mutation that invalidates it all over again.
  for (const { repair, authoredIndex } of latestRepairByType.values()) {
    const repairResult = planRepair(repair, input.operationDefinitions, input.capabilities);
    if (isBlockedEntry(repairResult)) {
      blocked.push(repairResult);
    } else {
      orderedSteps.push({ step: repairResult, authoredIndex });
    }
  }

  // Canonical final ordering: ascending processing-stage order; ties
  // (same stage) broken by authored order, then AUTHORED-before-REPAIR
  // (a repair inserted at the same authored index as its trigger sorts
  // immediately after it only because it is pushed after in the array
  // above and Array#sort is stable in this JS runtime).
  orderedSteps.sort((a, b) => {
    const stageOrder = compareProcessingStages(a.step.stage, b.step.stage);
    if (stageOrder !== 0) {
      return stageOrder;
    }
    return a.authoredIndex - b.authoredIndex;
  });

  return Object.freeze({
    recipeId: input.resolvedRecipe.recipeId,
    recipeHash: input.resolvedRecipe.recipeHash,
    toolchainIdentity: input.toolchainIdentity,
    steps: Object.freeze(orderedSteps.map((entry) => entry.step)),
    blocked: Object.freeze(blocked),
  });
}
