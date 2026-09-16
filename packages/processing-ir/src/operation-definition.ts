/**
 * RSP-4: processing operation definition contract (canonical Source 18
 * S7; RSP-4 task S18).
 *
 * A `ProcessingOperationDefinition` is the PLANNING-TIME catalog entry for
 * one `operationType` -- what stage it belongs to, what it requires, what
 * it invalidates/preserves, and what capability implements it. RSP-4 does
 * not define any REAL operation (no geometry/texture/material/animation
 * algorithm exists until RSP-6+); this module is the CONTRACT + a
 * registry mechanism, populated with synthetic fixtures for RSP-4's own
 * tests (RSP-4 task S18: "Do not hard-code package names ... as
 * creator-facing semantic capabilities").
 *
 * Reuses Source-16 vocabulary rather than redefining it (RSP-4 task S18):
 * `preserves` is `readonly PreservationFeature[]` and `lossDimensions` is
 * `readonly LossDimension[]`, both imported from
 * `@retrostage-prep/asset-semantics`.
 */

import { isOperationSemanticClass, type OperationSemanticClass } from "@retrostage-prep/contracts";
import { isLossDimension, isPreservationFeature, type LossDimension, type PreservationFeature } from "@retrostage-prep/asset-semantics";

import { type CapabilityManifest, type DeterminismClass, isDeterminismClass, resolveCapability, type CapabilityResolutionResult } from "./capability.ts";
import { createInvalidationTags } from "./invalidation.ts";
import {
  createPlanningFacts,
  evaluatePreconditions,
  isUnsatisfiedPreconditionPolicy,
  type PlanningFacts,
  type PreconditionEvaluationResult,
  type PreconditionRequirement,
  type UnsatisfiedPreconditionPolicy,
} from "./preconditions.ts";
import { isProcessingStageName, type ProcessingStageName } from "./stages.ts";

export type { PlanningFacts };
export { createPlanningFacts };

function isNonEmptyTrimmedString(value: unknown): value is string {
  return typeof value === "string" && value.length > 0 && value === value.trim();
}

export interface ProcessingOperationDefinition {
  readonly operationType: string;
  readonly stage: ProcessingStageName;
  readonly semanticClass: OperationSemanticClass;
  readonly preconditions: readonly PreconditionRequirement[];
  readonly onUnsatisfiedPrecondition: UnsatisfiedPreconditionPolicy;
  readonly fallbackOperationType?: string;
  readonly invalidates: readonly string[];
  readonly preserves: readonly PreservationFeature[];
  readonly lossDimensions: readonly LossDimension[];
  readonly determinismClass: DeterminismClass;
  readonly implementationCapability: string;
}

export function createProcessingOperationDefinition(
  input: ProcessingOperationDefinition,
): ProcessingOperationDefinition {
  if (!isNonEmptyTrimmedString(input.operationType)) {
    throw new TypeError("ProcessingOperationDefinition.operationType must be a non-empty string.");
  }
  if (!isProcessingStageName(input.stage)) {
    throw new TypeError(`ProcessingOperationDefinition.stage "${String(input.stage)}" is not a known processing stage.`);
  }
  if (!isOperationSemanticClass(input.semanticClass)) {
    throw new TypeError("ProcessingOperationDefinition.semanticClass must be a valid OperationSemanticClass.");
  }
  if (!isUnsatisfiedPreconditionPolicy(input.onUnsatisfiedPrecondition)) {
    throw new TypeError("ProcessingOperationDefinition.onUnsatisfiedPrecondition must be a valid policy.");
  }
  if (input.onUnsatisfiedPrecondition === "FALLBACK" && !isNonEmptyTrimmedString(input.fallbackOperationType)) {
    throw new TypeError(
      'ProcessingOperationDefinition.fallbackOperationType is required when onUnsatisfiedPrecondition is "FALLBACK".',
    );
  }
  for (const feature of input.preserves) {
    if (!isPreservationFeature(feature)) {
      throw new TypeError(`ProcessingOperationDefinition.preserves contains an invalid PreservationFeature.`);
    }
  }
  for (const dimension of input.lossDimensions) {
    if (!isLossDimension(dimension)) {
      throw new TypeError(`ProcessingOperationDefinition.lossDimensions contains an invalid LossDimension.`);
    }
  }
  if (!isDeterminismClass(input.determinismClass)) {
    throw new TypeError("ProcessingOperationDefinition.determinismClass must be a valid DeterminismClass.");
  }
  if (!isNonEmptyTrimmedString(input.implementationCapability)) {
    throw new TypeError("ProcessingOperationDefinition.implementationCapability must be a non-empty string.");
  }

  const invalidates = createInvalidationTags(input.invalidates);
  // preserves/lossDimensions are unordered sets from a closed governed
  // vocabulary (Source 16) -- sorted here for deterministic comparison,
  // matching this codebase's established unordered-set-sorting convention.
  const preserves = Object.freeze([...input.preserves].sort());
  const lossDimensions = Object.freeze([...input.lossDimensions].sort());

  return Object.freeze({
    operationType: input.operationType,
    stage: input.stage,
    semanticClass: input.semanticClass,
    preconditions: Object.freeze([...input.preconditions]),
    onUnsatisfiedPrecondition: input.onUnsatisfiedPrecondition,
    ...(input.fallbackOperationType !== undefined
      ? { fallbackOperationType: input.fallbackOperationType }
      : {}),
    invalidates,
    preserves,
    lossDimensions,
    determinismClass: input.determinismClass,
    implementationCapability: input.implementationCapability,
  });
}

/** The planning-time catalog: `operationType -> ProcessingOperationDefinition`. */
export type OperationDefinitionRegistry = ReadonlyMap<string, ProcessingOperationDefinition>;

export function createOperationDefinitionRegistry(
  definitions: Iterable<ProcessingOperationDefinition>,
): OperationDefinitionRegistry {
  const registry = new Map<string, ProcessingOperationDefinition>();
  for (const raw of definitions) {
    const definition = createProcessingOperationDefinition(raw);
    if (registry.has(definition.operationType)) {
      throw new TypeError(
        `createOperationDefinitionRegistry: duplicate operationType "${definition.operationType}".`,
      );
    }
    registry.set(definition.operationType, definition);
  }
  return registry;
}

/** Thrown when a resolved operation's `operationType` has no registered {@link ProcessingOperationDefinition}. */
export class UnknownOperationTypeError extends Error {
  public readonly operationType: string;

  constructor(operationType: string) {
    super(
      `No ProcessingOperationDefinition is registered for operation type "${operationType}". ` +
        "Planning must fail closed rather than guess a stage/precondition/capability contract.",
    );
    this.name = "UnknownOperationTypeError";
    this.operationType = operationType;
  }
}

/** Looks up `operationType`'s {@link ProcessingOperationDefinition}. Throws {@link UnknownOperationTypeError} if unregistered (fail-closed). */
export function requireOperationDefinition(
  registry: OperationDefinitionRegistry,
  operationType: string,
): ProcessingOperationDefinition {
  const definition = registry.get(operationType);
  if (definition === undefined) {
    throw new UnknownOperationTypeError(operationType);
  }
  return definition;
}

/** Evaluates one operation definition's preconditions against `facts`. Thin, explicit composition over preconditions.ts -- see that module for outcome semantics. */
export function evaluateOperationPreconditions(
  definition: ProcessingOperationDefinition,
  facts: PlanningFacts,
): PreconditionEvaluationResult {
  return evaluatePreconditions(
    definition.preconditions,
    facts,
    definition.onUnsatisfiedPrecondition,
    definition.fallbackOperationType,
  );
}

/** Resolves whether `definition.implementationCapability` is admitted in `manifest`. Thin, explicit composition over capability.ts. */
export function resolveOperationCapability(
  definition: ProcessingOperationDefinition,
  manifest: CapabilityManifest,
): CapabilityResolutionResult {
  return resolveCapability(manifest, definition.implementationCapability);
}
