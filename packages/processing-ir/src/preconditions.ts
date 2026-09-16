/**
 * RSP-4: operation precondition model (canonical Source 18 S8; RSP-4 task
 * S20).
 *
 * RSP-4 has no real mesh/texture inspection (that is RSP-5+). So a
 * precondition here is a typed SEMANTIC requirement name (e.g.
 * `"TRIANGULATED_MESH"`, `"POSITIONS_PRESENT"`, `"TEXTURE_ROLE_COLOR"`) --
 * an open, non-empty-string vocabulary, like `RecipeOperation.operationType`
 * elsewhere in this repository -- evaluated against caller-supplied
 * `PlanningFacts` (the set of semantic facts a caller currently knows to
 * be true for this planning context, e.g. supplied by a future RSP-5
 * inspection result or, for RSP-4's own tests, a synthetic fixture).
 *
 * Fail-closed (Source 18 S8: "Silent best-effort mutation is not
 * accepted"): a fact not present in `PlanningFacts` is treated as
 * NOT satisfied -- there is no "assume true if unknown" path.
 */

function isNonEmptyTrimmedString(value: unknown): value is string {
  return typeof value === "string" && value.length > 0 && value === value.trim();
}

/** The set of semantic facts currently known to hold for a planning context. Caller-supplied; this module never infers facts itself. */
export type PlanningFacts = ReadonlySet<string>;

export function createPlanningFacts(facts: Iterable<string>): PlanningFacts {
  const set = new Set<string>();
  for (const fact of facts) {
    if (!isNonEmptyTrimmedString(fact)) {
      throw new TypeError("PlanningFacts: every fact must be a non-empty string.");
    }
    set.add(fact);
  }
  return set;
}

/** One typed semantic requirement an operation depends on. */
export interface PreconditionRequirement {
  readonly fact: string;
}

export function createPreconditionRequirement(fact: string): PreconditionRequirement {
  if (!isNonEmptyTrimmedString(fact)) {
    throw new TypeError("PreconditionRequirement.fact must be a non-empty string.");
  }
  return Object.freeze({ fact });
}

/**
 * Source 18 S8's three explicit reactions to an unsatisfied precondition
 * -- "block, skip with explicit non-success state, or use an explicitly
 * defined fallback". An operation definition declares exactly one of
 * these as its policy (see operation-definition.ts); this module does
 * not pick a default.
 */
const UNSATISFIED_PRECONDITION_POLICY_VALUES = ["BLOCK", "SKIP", "FALLBACK"] as const;
export type UnsatisfiedPreconditionPolicy = (typeof UNSATISFIED_PRECONDITION_POLICY_VALUES)[number];
export const UNSATISFIED_PRECONDITION_POLICIES: readonly UnsatisfiedPreconditionPolicy[] =
  UNSATISFIED_PRECONDITION_POLICY_VALUES;

export function isUnsatisfiedPreconditionPolicy(
  value: unknown,
): value is UnsatisfiedPreconditionPolicy {
  return (
    typeof value === "string" &&
    (UNSATISFIED_PRECONDITION_POLICY_VALUES as readonly string[]).includes(value)
  );
}

export type PreconditionEvaluationResult =
  | { readonly outcome: "SATISFIED" }
  | { readonly outcome: "BLOCKED"; readonly missingFacts: readonly string[] }
  | { readonly outcome: "SKIPPED"; readonly missingFacts: readonly string[] }
  | {
      readonly outcome: "FALLBACK";
      readonly missingFacts: readonly string[];
      readonly fallbackOperationType: string;
    };

/**
 * Evaluates `preconditions` against `facts` and, if any are missing,
 * applies `policy` (and `fallbackOperationType`, required when
 * `policy === "FALLBACK"`) to produce an explicit, never-silent outcome.
 */
export function evaluatePreconditions(
  preconditions: readonly PreconditionRequirement[],
  facts: PlanningFacts,
  policy: UnsatisfiedPreconditionPolicy,
  fallbackOperationType?: string,
): PreconditionEvaluationResult {
  const missingFacts = preconditions
    .map((requirement) => requirement.fact)
    .filter((fact) => !facts.has(fact));

  if (missingFacts.length === 0) {
    return { outcome: "SATISFIED" };
  }
  if (policy === "BLOCK") {
    return { outcome: "BLOCKED", missingFacts };
  }
  if (policy === "SKIP") {
    return { outcome: "SKIPPED", missingFacts };
  }
  // policy === "FALLBACK"
  if (fallbackOperationType === undefined || !isNonEmptyTrimmedString(fallbackOperationType)) {
    throw new TypeError(
      'evaluatePreconditions: policy "FALLBACK" requires a non-empty fallbackOperationType.',
    );
  }
  return { outcome: "FALLBACK", missingFacts, fallbackOperationType };
}
