/**
 * RSP-6D §8.D: `startCandidateLadderJob` -- the host-side ladder
 * orchestrator that runs the EXISTING, unmodified
 * `startGeometryCandidateJob()` (RSP-6C's own real RSP-6B -> RSP-6C
 * job/worker path) sequentially, once per tier of an already-assembled
 * `CandidateLadderAssembly`. No new worker, no new runner, no new
 * meshoptimizer adapter, no worker-protocol duplication, no second
 * simplification path -- this module is a thin sequencing layer over the
 * existing, already-reviewed bounded job.
 *
 * AT MOST ONE ACTIVE HEAVY CHILD JOB (RSP-6D §8.D/§11): the three tiers
 * are run one at a time, in canonical order -- the next tier's
 * `startGeometryCandidateJob()` call is never made until the previous
 * tier's own `outcome` promise has settled. `Promise.all`/concurrent
 * dispatch is never used here.
 *
 * PER-TIER HONESTY (RSP-6D §9): every tier's own `GeometryCandidateJobOutcome`
 * -- including every `CANDIDATE_OUTCOME` state's own nested
 * `StaticGeometryCandidateOutcome.kind` (`GENERATED`, `NO_REDUCTION`,
 * `NOT_READY_FOR_SIMPLIFICATION`, `UNSUPPORTED_PRIMITIVE`,
 * `RESOURCE_LIMIT`, `SIMPLIFIER_UNSUPPORTED`, `INVALID_REQUEST`, or the
 * pure-core's own `IDENTITY_MISMATCH`) -- is recorded verbatim, attached
 * to the tier that produced it, in every case, with no exception: even
 * the one nested outcome kind that also stops the sequence (see below) is
 * still recorded exactly as the worker/job layer produced it, never
 * rewritten to a different kind. Most `CANDIDATE_OUTCOME` states are NOT
 * a stopping condition: a tier's `NO_REDUCTION` or `RESOURCE_LIMIT` is a
 * legitimate, honest per-tier result, not a ladder-level failure, and
 * later tiers still run.
 *
 * TERMINAL VS. NORMAL (RSP-6D §10; CORR1 BLOCKER 3 correction): a
 * `GeometryCandidateJobOutcome` stops the remaining sequence when either
 * (a) its OUTER `state` is one of `PRIMITIVE_NOT_FOUND`,
 * `BLOCKED_MISSING_REQUIRED_EXTENSION`, `READ_FAILED`, `IDENTITY_MISMATCH`
 * (the host-side, CORR1-added fail-closed transport-integrity check),
 * `MALFORMED_WORKER_RESULT`, `FAILED`, `CANCELLED`, or `TIMED_OUT`; OR (b)
 * its outer `state` is the normal `CANDIDATE_OUTCOME`, but its OWN nested
 * `candidateOutcome.kind` is `IDENTITY_MISMATCH` -- RSP-6C's own
 * fail-closed check that the candidate it just generated matches the
 * claimed identity of the SHARED, governed, prepared basis every tier is
 * supposed to be running against. Unlike `NO_REDUCTION`/`RESOURCE_LIMIT`/
 * etc., a nested `IDENTITY_MISMATCH` is not a per-tier simplification-
 * parameter difference -- it means the shared basis itself failed an
 * integrity check, so a later tier re-running against that same basis
 * could never do better. Every OTHER `CANDIDATE_OUTCOME` remains a
 * "normal", non-terminal outer state. See `isTerminalOutcome()` below for
 * the single, exact implementation of this rule.
 *
 * CANCELLATION / PARTIAL RESULTS (RSP-6D §10): `cancel()` requests a stop.
 * If a tier is currently running, its own child job is cancelled (via the
 * exact same `ProcessingJobRunner`-level cancellation `startGeometryCandidateJob`
 * already provides) and its outcome is recorded normally (typically
 * `CANCELLED`); if no tier is currently running (between tiers, or before
 * the first tier has started), the NEXT tier is prevented from starting.
 * Either way, every tier already recorded before the stop request is kept
 * in the returned evidence (`CandidateLadderRunResult.tiers`) --
 * "already completed tier evidence may be retained" -- and every tier
 * that never ran is explicitly represented as `{ state: "NOT_RUN" }`,
 * never fabricated as success or failure. No candidate is ever adopted by
 * this module (RSP-6D §13): it returns DERIVED CANDIDATE evidence only,
 * exactly like `startGeometryCandidateJob` itself.
 */
import type { ProcessingJobProgressEvent, ProcessingJobRunner } from "@retrostage-prep/processing-jobs";
import type { ToolchainManifest } from "@retrostage-prep/processing-ir";
import type { AssetSafeCleanupResourceBudget } from "./asset-safe-cleanup-protocol.ts";
import type { CandidateLadderAssembly, CandidateLadderTier, CandidateLadderTierIntent, GeometryAnalysisIdentity } from "@retrostage-prep/geometry";

import { DEFAULT_GEOMETRY_CANDIDATE_JOB_TIMEOUT_MS, startGeometryCandidateJob, type GeometryCandidateJobOutcome } from "./geometry-candidate-job.ts";
import {
  geometryAnalysisIdentitiesMatch,
  type GeometryAttributeRequestWire,
  type GeometryCandidateWorkerPayload,
  type GeometryPrecisionBasisResourceBudgetWire,
  type GeometryQuantizationResourceBudgetWire,
} from "./geometry-candidate-worker-protocol.ts";
import { isTrustedGeometryPrecisionRecipeBinding } from "./geometry-precision-recipe.ts";
import type { GeometryPrecisionRecipeBinding, GeometryPrecisionTierIntent } from "./geometry-precision-recipe.ts";

/**
 * The `GeometryCandidateWorkerPayload` fields that are IDENTICAL across
 * every tier of one ladder run -- everything except the per-tier
 * `identity` (shared, but sourced from `CandidateLadderAssembly.geometryAnalysisIdentity`
 * rather than this base payload -- see `buildTierPayload` below),
 * `logicalOutputIdentity`, and `simplification`. A distributive `Omit` so
 * the `"glb"` variant's `glbBytes` field is not accidentally dropped from
 * the resulting type (a plain, non-distributive `Omit` over a
 * discriminated union only keeps each member's COMMON keys).
 */
type DistributiveOmitPayloadFields<T, K extends keyof GeometryCandidateWorkerPayload> = T extends GeometryCandidateWorkerPayload ? Omit<T, K> : never;
/**
 * RSP-6E §40/CORR1 Blocker B: `preservationValidation` is now ALSO
 * omitted from the shared base payload, alongside `identity`/
 * `logicalOutputIdentity`/`simplification` -- it is this tier's own
 * resolved-recipe-owned policy (`CandidateLadderTierIntent.preservationValidation`),
 * not a value shared identically across every tier of one ladder run
 * (unlike `preservationResourceBudget`, which remains a genuine
 * orchestration-level constant and so stays part of the shared base
 * payload, exactly like `domainResourceBudget` already does).
 *
 * CORR2 Blocker 1: `geometryPrecision` is ALSO now omitted from the
 * shared base payload -- before CORR2 it was the one remaining field
 * that DID flow identically to every tier via `buildTierPayload`'s own
 * `...basePayload` spread, with no structural proof it was ever derived
 * from the SAME resolved recipe as that tier's own `logicalOutputIdentity`.
 * Each tier's own `geometryPrecision` wire value is now constructed
 * fresh, per tier, only from a caller-supplied, cross-verified
 * `GeometryPrecisionTierIntent` (see `StartCandidateLadderJobInput.geometryPrecisionByTier`
 * and `findGeometryPrecisionTierIntentMismatch` below).
 *
 * RSP-6F-D §7/§14: `tangentRegeneration` is DELIBERATELY left IN the
 * shared base payload -- unlike `geometryPrecision`/`preservationValidation`,
 * it is never omitted here, so `buildTierPayload`'s own `...basePayload`
 * spread already forwards it, unchanged, to every tier -- no per-tier
 * plumbing was added or is needed. This is intentional, not an
 * oversight: unlike Geometry Precision (an OPT-IN, per-tier, recipe-
 * gated aesthetic policy -- some tiers' own resolved recipes carry an
 * enabled `QuantizeGeometryPositions` operation and some don't) and
 * unlike `preservationValidation` (a per-tier, recipe-derived
 * validation POLICY), tangent correctness is never an aesthetic choice
 * that legitimately differs by ladder tier: whether a candidate NEEDS
 * tangent repair is resolved entirely from REAL EXECUTION FACTS, fresh
 * per tier, by the worker's own `resolveTangentNecessityEvidence` gate
 * (materialUsesTangentSpaceDetail/existingTangentPresent/topologyChanged/
 * positionsChanged -- see `tangent-necessity-types.ts`), never by a
 * recipe-authored "enable tangent regeneration" operation a tier could
 * omit. `tangentRegeneration`'s own wire shape
 * (`resourceBudget`/`applyToDocument`) is therefore a genuine
 * orchestration-level constant, exactly like `domainResourceBudget`/
 * `preservationResourceBudget` already are: the SAME admission is
 * offered uniformly to every tier, and each tier's own worker run
 * independently decides -- from that tier's own real, final geometry --
 * whether repair is actually necessary or performed.
 *
 * RSP-6G-B1: `assetSafeCleanup` is ALSO omitted from the shared base
 * payload -- like `geometryPrecision`, it is a per-tier, RECIPE-gated
 * request (a tier's resolved recipe either carries an enabled
 * `AssetSafeCleanup` operation or does not), so it is constructed fresh,
 * per tier, ONLY from that tier's own recipe-derived
 * `CandidateLadderTierIntent.assetSafeCleanupRequested` flag -- never
 * flowed uniformly to every tier via the base spread. Only the
 * execution-safety budget is orchestration-level and shared
 * (`StartCandidateLadderJobInput.assetSafeCleanupExecution`).
 */
export type CandidateLadderBasePayload = DistributiveOmitPayloadFields<
  GeometryCandidateWorkerPayload,
  "identity" | "logicalOutputIdentity" | "simplification" | "preservationValidation" | "geometryPrecision" | "geometryPrecisionLogicalOutputIdentity" | "assetSafeCleanup"
>;

function buildTierPayload(
  basePayload: CandidateLadderBasePayload,
  identity: GeometryAnalysisIdentity,
  logicalOutputIdentity: GeometryCandidateWorkerPayload["logicalOutputIdentity"],
  simplification: GeometryCandidateWorkerPayload["simplification"],
  preservationValidation: GeometryCandidateWorkerPayload["preservationValidation"],
  geometryPrecision: GeometryCandidateWorkerPayload["geometryPrecision"],
  /** CORR3 Blocker 1: this tier's own distinct Stage-40 FINAL identity -- paired 1:1 with `geometryPrecision` above, exactly like the wire payload itself requires. */
  geometryPrecisionLogicalOutputIdentity: GeometryCandidateWorkerPayload["geometryPrecisionLogicalOutputIdentity"],
  /** RSP-6G-B1: this tier's own recipe-gated asset-safe cleanup request (`undefined` for every tier whose recipe did not request it). */
  assetSafeCleanup: GeometryCandidateWorkerPayload["assetSafeCleanup"],
): GeometryCandidateWorkerPayload {
  if (basePayload.format === "glb") {
    return {
      ...basePayload,
      identity,
      logicalOutputIdentity,
      simplification,
      ...(preservationValidation !== undefined ? { preservationValidation } : {}),
      ...(geometryPrecision !== undefined ? { geometryPrecision } : {}),
      ...(geometryPrecisionLogicalOutputIdentity !== undefined ? { geometryPrecisionLogicalOutputIdentity } : {}),
      ...(assetSafeCleanup !== undefined ? { assetSafeCleanup } : {}),
    };
  }
  return {
    ...basePayload,
    identity,
    logicalOutputIdentity,
    simplification,
    ...(preservationValidation !== undefined ? { preservationValidation } : {}),
    ...(geometryPrecision !== undefined ? { geometryPrecision } : {}),
    ...(geometryPrecisionLogicalOutputIdentity !== undefined ? { geometryPrecisionLogicalOutputIdentity } : {}),
    ...(assetSafeCleanup !== undefined ? { assetSafeCleanup } : {}),
  };
}

/**
 * CORR2 Blocker 1: host-side, fail-closed structural proof that
 * `geometryPrecisionTierIntent` was genuinely parsed from the SAME
 * resolved recipe as `ladderTierIntent` -- i.e. a resolved recipe
 * carrying BOTH this tier's own enabled `SimplifyMesh` operation (what
 * `ladderTierIntent` was parsed from) AND an enabled
 * `QuantizeGeometryPositions` operation (what `geometryPrecisionTierIntent`
 * was parsed from). `parseCandidateLadderTierIntent` and
 * `parseGeometryPrecisionTierIntent` both compute their own
 * `recipeHash`/`logicalOutputIdentity` from the SAME `ResolvedRecipe`
 * fields (`recipeHash`, `sourceGraphHash`, `contentSelectionIdentity`)
 * plus the caller's own `toolchainIdentity` (RSP-4's existing, generic,
 * whole-recipe `RecipeHash` -- unchanged, `recipe-identity.ts`), so these
 * values are IDENTICAL, by construction, whenever both parsers genuinely
 * ran against the exact same `ResolvedRecipe`/`toolchainIdentity` pair.
 * A mismatch here means the caller supplied a Geometry Precision tier
 * intent parsed from a DIFFERENT resolved recipe than the one that
 * produced this tier's own ladder intent -- a stale intent, or one
 * assembled for a different tier entirely -- exactly the "a Geometry
 * Precision execution request can float independently from the
 * recipe-derived identity under which its output is returned" defect
 * CORR2 Blocker 1 closes. This is an equality check over the EXISTING
 * RSP-4 identity chain's own outputs -- no new identity mechanism, no
 * second hash.
 */
export function findGeometryPrecisionTierIntentMismatch(
  ladderTierIntent: CandidateLadderTierIntent,
  geometryPrecisionTierIntent: GeometryPrecisionTierIntent,
): string | undefined {
  if (!geometryAnalysisIdentitiesMatch(ladderTierIntent.geometryAnalysisIdentity, geometryPrecisionTierIntent.geometryAnalysisIdentity)) {
    return (
      `CORR2 Blocker 1 fail-closed check: tier "${ladderTierIntent.tier}"'s own geometryAnalysisIdentity does not match its supplied ` +
      `Geometry Precision tier intent's geometryAnalysisIdentity (ladder: ${JSON.stringify(ladderTierIntent.geometryAnalysisIdentity)}, ` +
      `geometryPrecision: ${JSON.stringify(geometryPrecisionTierIntent.geometryAnalysisIdentity)}).`
    );
  }
  if (ladderTierIntent.recipeHash !== geometryPrecisionTierIntent.recipeHash) {
    return (
      `CORR2 Blocker 1 fail-closed check: tier "${ladderTierIntent.tier}"'s own recipeHash (${JSON.stringify(ladderTierIntent.recipeHash)}) does not match its ` +
      `supplied Geometry Precision tier intent's recipeHash (${JSON.stringify(geometryPrecisionTierIntent.recipeHash)}) -- both must be parsed from the exact ` +
      "same resolved recipe (this tier's own SimplifyMesh operation together with its QuantizeGeometryPositions operation)."
    );
  }
  // CORR3 Blocker 1 (confirmed defect in the PRE-CORR3 version of this
  // check, now fixed): this third check used to compare
  // `logicalOutputIdentity` equality directly -- correct before CORR3,
  // when both intents' own `logicalOutputIdentity` were (incorrectly)
  // guaranteed byte-identical whenever they came from the same resolved
  // recipe/toolchain. After CORR3 Blocker 1's fix, a ladder tier intent's
  // own `logicalOutputIdentity` legitimately DIFFERS from its paired
  // Geometry Precision tier intent's `logicalOutputIdentity` -- the
  // ladder intent now names the Stage-30 TOPOLOGY INTERMEDIATE's own
  // identity, the Geometry Precision intent names the Stage-40 FINAL
  // identity, by design (RSP-6F-A+B CORR3 §9). Asserting them EQUAL here
  // would therefore reject every genuine combined tier as a false
  // "mismatch."
  //
  // This is replaced with a direct `toolchainIdentity` equality check --
  // mathematically equivalent proof of "these two intents were computed
  // against the same admitted toolchain", since `computeLogicalOutputIdentity`
  // is a pure function of {sourceGraphHash, contentSelectionIdentity,
  // recipeHash, toolchainIdentity}: the checks above already prove
  // `sourceGraphHash`/`contentSelectionIdentity` match (via
  // `geometryAnalysisIdentitiesMatch`) and `recipeHash` matches, so
  // `toolchainIdentity` is the one remaining input either
  // `logicalOutputIdentity` computation could still legitimately differ
  // on -- checking it directly, rather than a downstream identity value
  // that is now expected to differ, is the correct proof that both
  // intents share one real resolved-recipe/toolchain pair (RSP-6F-A+B
  // CORR3 §8 "reuse existing machinery", no new identity mechanism).
  if (ladderTierIntent.toolchainIdentity !== geometryPrecisionTierIntent.toolchainIdentity) {
    return (
      `CORR3 Blocker 1 fail-closed check: tier "${ladderTierIntent.tier}"'s own toolchainIdentity (${JSON.stringify(ladderTierIntent.toolchainIdentity)}) does not ` +
      `match its supplied Geometry Precision tier intent's toolchainIdentity (${JSON.stringify(geometryPrecisionTierIntent.toolchainIdentity)}) -- both must be ` +
      "computed against the exact same admitted toolchain."
    );
  }
  return undefined;
}

/**
 * CORR3 Blocker 2: the same fail-closed structural proof as
 * {@link findGeometryPrecisionTierIntentMismatch}, generalized to cover
 * BOTH possible {@link GeometryPrecisionRecipeBinding} states -- a
 * `"REQUESTED"` binding delegates entirely to that existing check (its
 * own `intent` is exactly a `GeometryPrecisionTierIntent`); a
 * `"NOT_REQUESTED"` binding is checked against its own three evidence
 * fields the same way -- `geometryAnalysisIdentity`/`recipeHash`/
 * `toolchainIdentity` must all match `ladderTierIntent`'s own. A mismatch
 * here means the supplied binding -- REQUESTED or NOT_REQUESTED alike --
 * was not genuinely derived from the same resolved recipe/toolchain as
 * this tier's own ladder intent (a stale binding, one assembled for a
 * different tier, or one hand-constructed rather than produced by
 * `parseGeometryPrecisionRecipeBinding`) -- fails closed as
 * `IDENTITY_MISMATCH`, exactly like the REQUESTED-only check already
 * did, never silently treated as "not requested" or "requested anyway"
 * (RSP-6F-A+B CORR3 §22 Case D).
 */
export function findGeometryPrecisionRecipeBindingMismatch(
  ladderTierIntent: CandidateLadderTierIntent,
  binding: GeometryPrecisionRecipeBinding,
): string | undefined {
  if (binding.kind === "REQUESTED") {
    return findGeometryPrecisionTierIntentMismatch(ladderTierIntent, binding.intent);
  }
  if (!geometryAnalysisIdentitiesMatch(ladderTierIntent.geometryAnalysisIdentity, binding.geometryAnalysisIdentity)) {
    return (
      `CORR3 Blocker 2 fail-closed check: tier "${ladderTierIntent.tier}"'s own geometryAnalysisIdentity does not match its supplied ` +
      `NOT_REQUESTED Geometry Precision binding's geometryAnalysisIdentity (ladder: ${JSON.stringify(ladderTierIntent.geometryAnalysisIdentity)}, ` +
      `binding: ${JSON.stringify(binding.geometryAnalysisIdentity)}).`
    );
  }
  if (ladderTierIntent.recipeHash !== binding.recipeHash) {
    return (
      `CORR3 Blocker 2 fail-closed check: tier "${ladderTierIntent.tier}"'s own recipeHash (${JSON.stringify(ladderTierIntent.recipeHash)}) does not match its ` +
      `supplied NOT_REQUESTED Geometry Precision binding's recipeHash (${JSON.stringify(binding.recipeHash)}) -- both must be derived from the exact same ` +
      "resolved recipe."
    );
  }
  if (ladderTierIntent.toolchainIdentity !== binding.toolchainIdentity) {
    return (
      `CORR3 Blocker 2 fail-closed check: tier "${ladderTierIntent.tier}"'s own toolchainIdentity (${JSON.stringify(ladderTierIntent.toolchainIdentity)}) does not ` +
      `match its supplied NOT_REQUESTED Geometry Precision binding's toolchainIdentity (${JSON.stringify(binding.toolchainIdentity)}).`
    );
  }
  return undefined;
}

/**
 * RSP-6D §10: outer job states that stop the ladder run -- see this
 * module's own doc comment for why each one qualifies. `CANDIDATE_OUTCOME`
 * is deliberately absent from this OUTER set: most nested
 * `candidateOutcome.kind` values (`GENERATED`, `NO_REDUCTION`,
 * `NOT_READY_FOR_SIMPLIFICATION`, `UNSUPPORTED_PRIMITIVE`,
 * `RESOURCE_LIMIT`, `SIMPLIFIER_UNSUPPORTED`, `INVALID_REQUEST`) are
 * normal, non-terminal, honest per-tier results.
 *
 * CORR1 BLOCKER 3 (exception): the pure-core's own NESTED
 * `candidateOutcome.kind === "IDENTITY_MISMATCH"` is different from those
 * -- it means RSP-6C's own fail-closed check found the candidate it just
 * generated does not match the claimed identity of the SHARED, governed
 * prepared basis every tier is supposed to be running against. That is an
 * integrity failure of the shared basis itself, not a per-tier
 * simplification-parameter difference -- a later tier re-running against
 * the same broken/misidentified basis could never do better. This is
 * checked separately from `TERMINAL_JOB_STATES` (see `isTerminalOutcome`
 * below) because it depends on the nested `candidateOutcome`, not just the
 * outer `state`; it is NEVER rewritten to a different outcome kind -- the
 * tier's real `CANDIDATE_OUTCOME`/`IDENTITY_MISMATCH` result is still
 * recorded verbatim, exactly like every other tier outcome.
 */
const TERMINAL_JOB_STATES: ReadonlySet<GeometryCandidateJobOutcome["state"]> = new Set([
  "PRIMITIVE_NOT_FOUND",
  "BLOCKED_MISSING_REQUIRED_EXTENSION",
  "READ_FAILED",
  "IDENTITY_MISMATCH",
  // RSP-6G-B1: a cleanup failure is deterministic for one shared source
  // (an integrity/resource failure of the shared asset, not a per-tier
  // simplification-parameter difference), so later tiers cannot do better.
  "ASSET_SAFE_CLEANUP_FAILED",
  // RSP-6G-C DF-1: a prepared-basis mismatch means the exact RSP-6B
  // prepared basis every tier's target was resolved against is not the
  // basis this source actually prepares to. That is a property of the
  // shared source/preparation, not of one tier's parameters, so later tiers
  // cannot do better and are NOT_RUN -- never retried, recomputed or clamped.
  "PREPARED_BASIS_MISMATCH",
  "MALFORMED_WORKER_RESULT",
  "FAILED",
  "CANCELLED",
  "TIMED_OUT",
]);

/**
 * CORR1 BLOCKER 3: true iff `outcome` should stop the ladder sequence --
 * either an outer, infrastructural terminal state (`TERMINAL_JOB_STATES`),
 * or a normal outer `CANDIDATE_OUTCOME` whose OWN nested
 * `candidateOutcome.kind` is `IDENTITY_MISMATCH` (see this module's own
 * doc comment above `TERMINAL_JOB_STATES` for why that nested case is the
 * one deliberate exception to "CANDIDATE_OUTCOME never stops the ladder").
 */
export function isTerminalOutcome(outcome: GeometryCandidateJobOutcome): boolean {
  if (TERMINAL_JOB_STATES.has(outcome.state)) {
    return true;
  }
  // RSP-6E §40/CORR1 Blocker B: `outcome.preservationEvaluation`'s own
  // `overallStatus` (READY/READY_WITH_WARNINGS/REVIEW_REQUIRED/
  // UNSAFE_TO_AUTO_TRANSLATE/BLOCKED -- RSP-6E's own gate precedence, a
  // DIFFERENT vocabulary from `candidateOutcome.kind`) is deliberately
  // NEVER inspected here, by design: a preservation gate verdict --
  // including the strongest disposition, `BLOCKED` -- is per-tier
  // ADVISORY evidence about that tier's own candidate, never a ladder-
  // level integrity failure of the shared prepared basis (unlike a
  // nested `candidateOutcome.kind === "IDENTITY_MISMATCH"`, which IS
  // such a failure -- see this module's own doc comment). A `BLOCKED`
  // tier is recorded verbatim, exactly like every other tier, and later
  // tiers still run (RSP-6D §9 "most CANDIDATE_OUTCOME states are NOT a
  // stopping condition", extended to RSP-6E gate status).
  return outcome.state === "CANDIDATE_OUTCOME" && outcome.candidateOutcome.kind === "IDENTITY_MISMATCH";
}

export type CandidateLadderTierExecutionResult =
  | { readonly tier: CandidateLadderTier; readonly state: "RAN"; readonly outcome: GeometryCandidateJobOutcome }
  | { readonly tier: CandidateLadderTier; readonly state: "NOT_RUN"; readonly reason: string };

export interface CandidateLadderRunResult {
  /** Always exactly `ladder.tiers.length` entries, in the ladder's own canonical order. */
  readonly tiers: readonly CandidateLadderTierExecutionResult[];
  /** True iff at least one tier is `NOT_RUN` -- the ladder did not reach every tier. */
  readonly terminatedEarly: boolean;
  /** Present iff the run stopped (cancelled or hit a terminal job state) at any point, even on the final tier. */
  readonly terminationReason?: string;
}

/** RSP-6D §12: ladder-level progress context layered over the real, honest, coarse child-job progress phases -- never a fabricated fine-grained meshoptimizer percentage. */
export interface CandidateLadderProgressEvent {
  readonly tier: CandidateLadderTier;
  /** 0-based index of `tier` within the ladder's own canonical order. */
  readonly tierIndex: number;
  readonly tierCount: number;
  /** The real, unmodified child-job progress event (RSP-6C's own `PARSING`/`PREPARING`/`SIMPLIFYING`/`CANDIDATE_READY` phases) -- never re-labelled or re-interpreted here. */
  readonly childPhase: ProcessingJobProgressEvent;
}

export interface StartCandidateLadderJobInput {
  readonly runner: ProcessingJobRunner;
  readonly ladder: CandidateLadderAssembly;
  readonly basePayload: CandidateLadderBasePayload;
  readonly timeoutMsPerTier?: number;
  readonly onProgress?: (event: CandidateLadderProgressEvent) => void;
  /**
   * RSP-6F-D three-blocker correction (Blocker 3), extended by the
   * ID-BIND identity-binding continuation: forwarded to every tier's own
   * `startGeometryCandidateJob` call, alongside that TIER'S OWN
   * `tierIntent.toolchainIdentity` (never a separately-supplied identity
   * -- this ladder job layer already has real, trusted per-tier
   * `toolchainIdentity` evidence via `input.ladder`'s own
   * `CandidateLadderTierIntent` values, which is STRONGER than the
   * bare-manifest layer `startGeometryCandidateJob` itself offers a
   * standalone caller) -- see that function's own
   * `StartGeometryCandidateJobInput.toolchainManifest`/`.toolchainIdentity`
   * doc comments for the full identity-authority-chain reasoning. A
   * single ladder run shares one `ToolchainManifest` across every tier
   * (mirrors `geometryPrecisionResourceBudget`'s own "orchestration-only,
   * shared across tiers" precedent above) -- capability admission is a
   * toolchain-wide fact, never tier-scoped; each tier's OWN
   * `toolchainIdentity` still individually binds it, proving this SAME
   * shared manifest is genuinely what THAT tier's own identity was
   * computed from.
   */
  readonly toolchainManifest?: ToolchainManifest;
  /**
   * CORR3 Blocker 2 (confirmed defect, now fixed): before CORR3 this was
   * an OPTIONAL, PARTIAL map (`Partial<Record<CandidateLadderTier,
   * GeometryPrecisionTierIntent>>`) -- a tier absent from it was
   * ambiguous between "this tier's real resolved recipe genuinely does
   * not request Geometry Precision" and "orchestration forgot/omitted
   * its execution binding", and the API could not tell the two apart.
   * This is now a REQUIRED, COMPLETE record: every canonical
   * `CandidateLadderTier` MUST resolve to exactly one explicit
   * {@link GeometryPrecisionRecipeBinding} -- `"REQUESTED"` (this tier's
   * resolved recipe genuinely carries an enabled
   * `QuantizeGeometryPositions` operation) or `"NOT_REQUESTED"` (it
   * genuinely does not). Every entry MUST be produced by the exported
   * `parseGeometryPrecisionRecipeBinding` (never hand-constructed --
   * `"NOT_REQUESTED"` is proof of absence, never "caller omitted a
   * field"), from a resolved recipe that ALSO carries this SAME tier's
   * own `SimplifyMesh` operation -- the one `input.ladder`'s own tier for
   * this `CandidateLadderTier` was itself parsed from (via
   * `parseCandidateLadderTierIntent`) -- so both share one real
   * `RecipeHash`/`ToolchainIdentity` by construction
   * (`findGeometryPrecisionRecipeBindingMismatch` verifies this
   * structurally, for either binding kind, before either is used --
   * `startCandidateLadderJob` also verifies every tier genuinely has an
   * entry at runtime, independent of the type system, before any tier
   * runs). Conservative/Balanced/Aggressive ladder tier and Geometry
   * Precision intent remain fully independent axes: each tier's own
   * binding is resolved completely independently of its siblings'.
   */
  readonly geometryPrecisionByTier: Readonly<Record<CandidateLadderTier, GeometryPrecisionRecipeBinding>>;
  /**
   * CORR2 Blocker 1 (Section 2 requirement 5): the orchestration-only
   * Stage-40 execution inputs -- resource budgets and the
   * document-mutation flag -- which are NOT output/aesthetic identity,
   * and so MAY remain one value shared across every tier that requests
   * Geometry Precision (unlike `geometryPrecisionIntent`/`positionPolicy`,
   * which are always tier-bound via `geometryPrecisionByTier` above).
   * Required whenever `geometryPrecisionByTier` carries at least one
   * entry; a ladder run that supplies tier intents without this fails
   * closed before any tier runs (see `startCandidateLadderJob`).
   */
  readonly geometryPrecisionExecution?: {
    readonly basisResourceBudget: GeometryPrecisionBasisResourceBudgetWire;
    readonly quantizationResourceBudget: GeometryQuantizationResourceBudgetWire;
    readonly applyToDocument: boolean;
    /**
     * RSP-6G-B2: the orchestration-only execution-safety budget for
     * static attribute quantization -- shared across every tier that
     * requests it (a tier requests attribute quantization ONLY via its own
     * trusted `GeometryPrecisionRecipeBinding.intent.attributePolicy`,
     * parsed from its own resolved recipe -- there is no caller-supplied
     * side map that could disagree with the recipe). REQUIRED whenever at
     * least one REQUESTED tier binding carries an attribute request: a
     * ladder run that has such a tier without it fails closed before any
     * tier runs. Never attached to a tier whose recipe did not request
     * attribute quantization, so an omitted/extra budget can never
     * silently turn it on or off.
     */
    readonly attributeResourceBudget?: GeometryAttributeRequestWire["resourceBudget"];
  };
  /**
   * RSP-6G-B1: the orchestration-only execution-safety budget for
   * asset-safe cleanup -- shared across every tier that requests it (a
   * tier requests cleanup ONLY via its own recipe-derived
   * `CandidateLadderTierIntent.assetSafeCleanupRequested`, structurally
   * carried by the tier intent -- there is no caller-supplied per-tier
   * side map that could disagree with the recipe). REQUIRED whenever at
   * least one tier's intent requests cleanup: a ladder run that has such
   * a tier without this fails closed before any tier runs (mirrors
   * `geometryPrecisionExecution`'s own up-front guard). Ignored -- never
   * attached to a payload -- for tiers whose recipe did not request
   * cleanup, so an omitted/extra budget can never silently turn cleanup
   * on or off.
   */
  readonly assetSafeCleanupExecution?: {
    readonly resourceBudget: AssetSafeCleanupResourceBudget;
  };
}

export interface CandidateLadderRunHandle {
  readonly outcome: Promise<CandidateLadderRunResult>;
  /** Cancels the currently active tier's child job (if any) and prevents any later tier from starting (RSP-6D §10). Idempotent. */
  cancel(): void;
}

/**
 * Runs `input.ladder`'s three tiers sequentially through the real,
 * unmodified `startGeometryCandidateJob()`. See this module's own doc
 * comment for the full termination/cancellation/honesty contract.
 */
export function startCandidateLadderJob(input: StartCandidateLadderJobInput): CandidateLadderRunHandle {
  let stopReason: string | undefined;
  let activeChildCancel: (() => void) | undefined;

  const cancel = (): void => {
    if (stopReason === undefined) {
      stopReason = "cancelled by caller before the ladder run reached every tier.";
    }
    activeChildCancel?.();
  };

  const run = async (): Promise<CandidateLadderRunResult> => {
    const results: CandidateLadderTierExecutionResult[] = [];

    // CORR3 Blocker 2: every ladder tier must resolve to an explicit
    // Geometry Precision binding -- checked here, up front, at runtime,
    // independent of whatever the type system alone proves (a caller
    // could still construct an incomplete record via an unsafe cast).
    // Fails closed, before any tier is started, rather than silently
    // treating a genuinely-missing tier entry as "not requested."
    const missingBindingTier = input.ladder.tiers.find((tierIntent) => input.geometryPrecisionByTier[tierIntent.tier] === undefined);
    if (missingBindingTier !== undefined) {
      const reason =
        `CORR3 Blocker 2: input.geometryPrecisionByTier is missing an explicit Geometry Precision binding for tier "${missingBindingTier.tier}" -- ` +
        "every ladder tier must resolve to exactly one REQUESTED or NOT_REQUESTED binding (RSP-6F-A+B CORR3 §20); no tier is run.";
      return {
        tiers: input.ladder.tiers.map((tierIntent) => ({ tier: tierIntent.tier, state: "NOT_RUN", reason })),
        terminatedEarly: true,
        terminationReason: reason,
      };
    }

    // CORR4 §4-18: every supplied Geometry Precision binding must be
    // genuinely trusted-parser-provenanced -- produced ONLY by
    // `parseGeometryPrecisionRecipeBinding` itself, proven at runtime via
    // that module's own private WeakSet registry, never by a binding's
    // structural shape alone (which any caller can freely replicate,
    // including via `{...trusted} as unknown as GeometryPrecisionRecipeBinding`
    // -- an independent review found this was previously the ENTIRE
    // trust boundary, since `GeometryPrecisionRecipeBinding` was, before
    // CORR4, a normal structural discriminated union any caller could
    // hand-construct, defeating the "recipe intent == execution binding"
    // guarantee `geometryPrecisionByTier` is supposed to provide).
    // Checked here, in bulk, for every tier, before ANY tier's worker is
    // dispatched -- mirrors the up-front completeness guard immediately
    // above exactly: a single untrusted binding anywhere in the map is
    // just as severe as a missing one, so no tier is run, rather than
    // only the specific affected tier failing once the loop happens to
    // reach it (CORR4 §14's own ordering -- exists, then trusted-
    // provenance, then identity-match, then interpret kind -- applied
    // here at its strongest: "exists" and "trusted" are both verified
    // for every tier before any dispatch, exactly like each other).
    const untrustedBindingTier = input.ladder.tiers.find(
      (tierIntent) => !isTrustedGeometryPrecisionRecipeBinding(input.geometryPrecisionByTier[tierIntent.tier]),
    );
    if (untrustedBindingTier !== undefined) {
      const reason =
        `CORR4: input.geometryPrecisionByTier carries a Geometry Precision binding for tier "${untrustedBindingTier.tier}" that is not trusted-parser-provenanced -- ` +
        "every binding must originate from parseGeometryPrecisionRecipeBinding itself (RSP-6F-A+B CORR4 §4-18); a hand-constructed, forged, or copied/spread " +
        "binding is never trusted, regardless of whether its fields happen to look structurally valid; no tier is run.";
      return {
        tiers: input.ladder.tiers.map((tierIntent) => ({ tier: tierIntent.tier, state: "NOT_RUN", reason })),
        terminatedEarly: true,
        terminationReason: reason,
      };
    }

    // CORR2 Blocker 1 / CORR3 Blocker 2: `geometryPrecisionExecution` is
    // required orchestration input the moment ANY tier's binding is
    // REQUESTED -- a caller configuration defect, not a per-tier worker
    // fact, so it is checked once, up front, before any tier is started,
    // rather than surfaced as a fabricated per-tier outcome.
    const anyTierRequestsGeometryPrecision = Object.values(input.geometryPrecisionByTier).some((binding) => binding.kind === "REQUESTED");
    if (anyTierRequestsGeometryPrecision && input.geometryPrecisionExecution === undefined) {
      const reason =
        "CORR2 Blocker 1: input.geometryPrecisionByTier carries at least one tier's REQUESTED Geometry Precision binding, but input.geometryPrecisionExecution " +
        "(the shared orchestration-only Stage-40 resource budgets/applyToDocument flag) was not supplied -- no tier is run.";
      return {
        tiers: input.ladder.tiers.map((tierIntent) => ({ tier: tierIntent.tier, state: "NOT_RUN", reason })),
        terminatedEarly: true,
        terminationReason: reason,
      };
    }

    // RSP-6G-B2: `attributeResourceBudget` is required orchestration input
    // the moment ANY REQUESTED tier binding carries an attribute request --
    // a caller configuration defect, checked once, up front, before any
    // tier is started (mirrors the guards immediately around it).
    const anyTierRequestsGeometryAttributes = Object.values(input.geometryPrecisionByTier).some(
      (binding) => binding.kind === "REQUESTED" && binding.intent.attributePolicy !== undefined,
    );
    if (anyTierRequestsGeometryAttributes && input.geometryPrecisionExecution?.attributeResourceBudget === undefined) {
      const reason =
        "RSP-6G-B2: at least one REQUESTED Geometry Precision tier binding carries a QuantizeGeometryAttributes request, but input.geometryPrecisionExecution.attributeResourceBudget " +
        "(the shared orchestration-only attribute-quantization resource budget) was not supplied -- no tier is run.";
      return {
        tiers: input.ladder.tiers.map((tierIntent) => ({ tier: tierIntent.tier, state: "NOT_RUN", reason })),
        terminatedEarly: true,
        terminationReason: reason,
      };
    }

    // RSP-6G-B1: `assetSafeCleanupExecution` is required orchestration
    // input the moment ANY tier's own recipe-derived intent requests
    // cleanup -- a caller configuration defect, checked once, up front,
    // before any tier is started (mirrors the geometryPrecisionExecution
    // guard immediately above).
    const anyTierRequestsAssetSafeCleanup = input.ladder.tiers.some((tierIntent) => tierIntent.assetSafeCleanupRequested === true);
    if (anyTierRequestsAssetSafeCleanup && input.assetSafeCleanupExecution === undefined) {
      const reason =
        "RSP-6G-B1: at least one ladder tier's recipe-derived intent requests AssetSafeCleanup, but input.assetSafeCleanupExecution " +
        "(the shared orchestration-only cleanup resource budget) was not supplied -- no tier is run.";
      return {
        tiers: input.ladder.tiers.map((tierIntent) => ({ tier: tierIntent.tier, state: "NOT_RUN", reason })),
        terminatedEarly: true,
        terminationReason: reason,
      };
    }

    for (const tierIntent of input.ladder.tiers) {
      if (stopReason !== undefined) {
        results.push({ tier: tierIntent.tier, state: "NOT_RUN", reason: stopReason });
        continue;
      }

      const tierIndex = results.length;

      // CORR3 Blocker 2: this tier's own complete, recipe-derived Geometry
      // Precision binding -- guaranteed present by the up-front
      // completeness guard above (never `undefined`/omitted). Structurally
      // cross-checked against this tier's own ladder intent -- for EITHER
      // binding kind -- before either is ever trusted; a stale/
      // misassigned binding fails closed as IDENTITY_MISMATCH, never
      // silently treated as "not requested" (RSP-6F-A+B CORR3 §22 Case D).
      const geometryPrecisionBinding = input.geometryPrecisionByTier[tierIntent.tier];
      if (geometryPrecisionBinding === undefined) {
        throw new Error(
          `startCandidateLadderJob: internal invariant violation -- tier "${tierIntent.tier}" has no Geometry Precision binding despite the up-front completeness guard.`,
        );
      }
      const bindingMismatchReason = findGeometryPrecisionRecipeBindingMismatch(tierIntent, geometryPrecisionBinding);
      if (bindingMismatchReason !== undefined) {
        const outcome: GeometryCandidateJobOutcome = { state: "IDENTITY_MISMATCH", reason: bindingMismatchReason };
        results.push({ tier: tierIntent.tier, state: "RAN", outcome });
        stopReason = `tier "${tierIntent.tier}" ended with a host-side Geometry Precision identity-binding mismatch (CORR2 Blocker 1 / CORR3 Blocker 2; see the recorded outcome's own reason); later tiers are not run (RSP-6D §10).`;
        continue;
      }

      // CORR3 Blocker 2: this tier's own Geometry Precision wire value
      // (and its paired, distinct Stage-40 final identity -- CORR3
      // Blocker 1) is built fresh only when the binding is genuinely
      // REQUESTED. A NOT_REQUESTED binding leaves both `undefined` --
      // byte-for-byte legacy behavior (RSP-6F-A+B CORR3 §22 Case A).
      let geometryPrecisionWire: GeometryCandidateWorkerPayload["geometryPrecision"];
      let geometryPrecisionLogicalOutputIdentity: GeometryCandidateWorkerPayload["geometryPrecisionLogicalOutputIdentity"];
      if (geometryPrecisionBinding.kind === "REQUESTED") {
        // Guaranteed defined here by the up-front guard above (a defensive
        // re-check rather than a non-null assertion -- mirrors this
        // module's own "never silently trust" discipline).
        const geometryPrecisionExecution = input.geometryPrecisionExecution;
        if (geometryPrecisionExecution === undefined) {
          throw new Error("startCandidateLadderJob: internal invariant violation -- geometryPrecisionExecution was verified present before the tier loop began.");
        }
        // RSP-6G-B2: the attribute request rides on the SAME Stage-40 wire
        // (one candidate, one identity) -- built ONLY when this tier's own
        // trusted binding carries an attribute policy. The up-front guard
        // above proves the shared budget is present whenever any tier
        // needs it (re-checked defensively here, never a non-null
        // assertion).
        const attributePolicy = geometryPrecisionBinding.intent.attributePolicy;
        let attributesWire: GeometryAttributeRequestWire | undefined;
        if (attributePolicy !== undefined) {
          const attributeResourceBudget = geometryPrecisionExecution.attributeResourceBudget;
          if (attributeResourceBudget === undefined) {
            throw new Error("startCandidateLadderJob: internal invariant violation -- attributeResourceBudget was verified present before the tier loop began.");
          }
          attributesWire = { normal: attributePolicy.normal, texcoord: attributePolicy.texcoord, resourceBudget: attributeResourceBudget };
        }
        geometryPrecisionWire = {
          geometryPrecisionIntent: geometryPrecisionBinding.intent.geometryPrecisionIntent,
          positionPolicy: geometryPrecisionBinding.intent.positionPolicy,
          basisResourceBudget: geometryPrecisionExecution.basisResourceBudget,
          quantizationResourceBudget: geometryPrecisionExecution.quantizationResourceBudget,
          applyToDocument: geometryPrecisionExecution.applyToDocument,
          ...(attributesWire === undefined ? {} : { attributes: attributesWire }),
        };
        geometryPrecisionLogicalOutputIdentity = geometryPrecisionBinding.intent.logicalOutputIdentity;
      }

      const payload = buildTierPayload(
        input.basePayload,
        input.ladder.geometryAnalysisIdentity,
        tierIntent.logicalOutputIdentity,
        tierIntent.simplification,
        tierIntent.preservationValidation,
        geometryPrecisionWire,
        geometryPrecisionLogicalOutputIdentity,
        // RSP-6G-B1: recipe-gated per tier -- attached ONLY when this
        // tier's own intent (parsed from its own resolved recipe)
        // requested cleanup.
        tierIntent.assetSafeCleanupRequested === true && input.assetSafeCleanupExecution !== undefined
          ? { resourceBudget: input.assetSafeCleanupExecution.resourceBudget }
          : undefined,
      );

      const handle = startGeometryCandidateJob({
        runner: input.runner,
        payload,
        timeoutMs: input.timeoutMsPerTier ?? DEFAULT_GEOMETRY_CANDIDATE_JOB_TIMEOUT_MS,
        // ID-BIND: bind the shared toolchainManifest to THIS tier's own
        // real, already-verified toolchainIdentity (tierIntent.toolchainIdentity)
        // -- never a separately-supplied identity, so there is no way for
        // a caller to pass a manifest/identity pair that does not
        // genuinely correspond to this specific tier.
        //
        // RSP-6F-D (Logical Output Identity Binding & Closure Completion):
        // the ladder layer already has stronger, fully-trusted identity
        // evidence than any standalone caller could supply -- this specific
        // tier's own `recipeHash`, produced exclusively by
        // `parseCandidateLadderTierIntent` (RSP-6D ownership boundary) and
        // never caller-controlled. Passing it through lets
        // `findLogicalOutputIdentityBindingMismatch` re-derive and verify
        // this tier's full LogicalOutputIdentity using ONLY trusted
        // tier-intent material, with no new caller-facing field on
        // `StartCandidateLadderJobInput` -- exactly the "use the tier
        // intent's existing identity material rather than separately
        // requiring duplicate caller fields" guidance.
        ...(input.toolchainManifest === undefined
          ? {}
          : { toolchainManifest: input.toolchainManifest, toolchainIdentity: tierIntent.toolchainIdentity, recipeHash: tierIntent.recipeHash }),
        ...(input.onProgress === undefined
          ? {}
          : {
              onProgress: (childPhase: ProcessingJobProgressEvent): void => {
                input.onProgress?.({ tier: tierIntent.tier, tierIndex, tierCount: input.ladder.tiers.length, childPhase });
              },
            }),
      });
      // @typescript-eslint/unbound-method: wrap in a closure so the
      // call stays bound to `handle` rather than passing the bare method
      // reference (no behavior change; no lint-rule suppression).
      activeChildCancel = (): void => {
        handle.cancel();
      };

      const outcome = await handle.outcome;
      activeChildCancel = undefined;

      results.push({ tier: tierIntent.tier, state: "RAN", outcome });

      if (isTerminalOutcome(outcome)) {
        const terminalDescription =
          outcome.state === "CANDIDATE_OUTCOME"
            ? `a nested candidate-level IDENTITY_MISMATCH (an integrity failure of the shared governed/prepared basis, not a per-tier parameter difference -- CORR1 BLOCKER 3)`
            : `terminal job state "${outcome.state}"`;
        stopReason = `tier "${tierIntent.tier}" ended with ${terminalDescription}; later tiers are not run (RSP-6D §10).`;
      }
    }

    return {
      tiers: results,
      terminatedEarly: results.some((result) => result.state === "NOT_RUN"),
      ...(stopReason === undefined ? {} : { terminationReason: stopReason }),
    };
  };

  return { outcome: run(), cancel };
}
