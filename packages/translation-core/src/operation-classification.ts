/**
 * RSP-4: authoring-operation semantic classification (canonical Source 10
 * S6; RSP-4 task S12).
 *
 * `translation-core` resolves/classifies authoring operations into the
 * three execution domains (`OperationSemanticClass`, from
 * `@retrostage-prep/contracts`). RSP-4 does not yet define any REAL
 * operation type -- no geometry/texture/material/animation operation
 * catalog exists until RSP-6+ implements one -- so this module is a
 * classification MECHANISM (an explicit, fail-closed registry lookup),
 * not a catalog. A future milestone registers real `operationType` ->
 * `OperationSemanticClass` entries; RSP-4's own tests register synthetic
 * ones.
 *
 * Fail-closed by design (RSP-4 task S32 "no silent capability fallback"):
 * an unregistered `operationType` is a hard error, never a guessed
 * default class -- silently defaulting an unknown operation to
 * `PREVIEW_ONLY` (harmless-seeming) or `BAKED_ASSET_OPERATION`
 * (dangerous) would both be exactly the kind of silent misclassification
 * S12/S32 forbid ("Never coerce preview/suggestion operations into the
 * baked plan").
 */

import { isOperationSemanticClass, type OperationSemanticClass } from "@retrostage-prep/contracts";
import type { RecipeOperation } from "@retrostage-prep/project-domain";

/**
 * An explicit `operationType -> OperationSemanticClass` registry. Plain,
 * immutable, caller-supplied data -- this module does not maintain global
 * mutable state.
 */
export type OperationClassificationRegistry = ReadonlyMap<string, OperationSemanticClass>;

export function createOperationClassificationRegistry(
  entries: ReadonlyMap<string, OperationSemanticClass> | Iterable<readonly [string, OperationSemanticClass]>,
): OperationClassificationRegistry {
  const map = new Map<string, OperationSemanticClass>();
  for (const [operationType, semanticClass] of entries) {
    if (typeof operationType !== "string" || operationType.trim().length === 0) {
      throw new TypeError("OperationClassificationRegistry: operationType must be a non-empty string.");
    }
    if (!isOperationSemanticClass(semanticClass)) {
      throw new TypeError(
        `OperationClassificationRegistry: invalid OperationSemanticClass for "${operationType}".`,
      );
    }
    map.set(operationType, semanticClass);
  }
  return map;
}

/** Thrown by {@link classifyRecipeOperation} for an unregistered `operationType`. */
export class UnclassifiedOperationTypeError extends Error {
  public readonly operationType: string;

  constructor(operationType: string) {
    super(
      `No OperationSemanticClass is registered for operation type "${operationType}". ` +
        "Classification must fail closed -- register this operation type's semantic class " +
        "explicitly rather than guessing a default.",
    );
    this.name = "UnclassifiedOperationTypeError";
    this.operationType = operationType;
  }
}

/**
 * Classifies one {@link RecipeOperation} using `registry`. Throws
 * {@link UnclassifiedOperationTypeError} (fail-closed) if
 * `operation.operationType` is not registered.
 */
export function classifyRecipeOperation(
  operation: RecipeOperation,
  registry: OperationClassificationRegistry,
): OperationSemanticClass {
  const semanticClass = registry.get(operation.operationType);
  if (semanticClass === undefined) {
    throw new UnclassifiedOperationTypeError(operation.operationType);
  }
  return semanticClass;
}

/** A {@link RecipeOperation} paired with its resolved {@link OperationSemanticClass}. */
export interface ClassifiedRecipeOperation {
  readonly operation: RecipeOperation;
  readonly semanticClass: OperationSemanticClass;
}

/**
 * Classifies every operation in `operations` (creator-authored order
 * preserved exactly -- never re-sorted, matching `Recipe.operations`'s own
 * ordering contract). Throws on the first unregistered `operationType`
 * (fail-closed; does not partially classify and silently drop the rest).
 */
export function classifyRecipeOperations(
  operations: readonly RecipeOperation[],
  registry: OperationClassificationRegistry,
): readonly ClassifiedRecipeOperation[] {
  return operations.map((operation) => ({
    operation,
    semanticClass: classifyRecipeOperation(operation, registry),
  }));
}
