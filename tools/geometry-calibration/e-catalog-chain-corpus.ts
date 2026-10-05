/**
 * RSP-6G-E CORR1: the REAL D-chain evidence of the candidate-disposition evaluator.
 *
 * The independent review found that a candidate made by recipe A could borrow the D statuses of an unrelated D resolution B. The product chain is now
 *
 *   D RESOLUTION -> DF-1 TARGET -> ACTUAL RESOLVED RECIPE -> STRICT PARSED INTENT -> REAL WORKER EXECUTION -> FINAL LOGICAL OUTPUT IDENTITY -> E DISPOSITION
 *
 * and a D status may affect a candidate ONLY after that chain is proven (`bindGeometryCandidateToCatalogResolution`, then the adapter's final-identity proof).
 * This module drives that whole chain through the BUILT production code (the support-only `geometry-policy-catalog-chain-fixture` the intake package compiles,
 * re-exported by `built-packages.ts`): the REAL D resolution over the shipped catalog, the REAL DF-1 records, the D recipe BUILDER's actual recipes resolved into
 * real `ResolvedRecipe`s, the REAL strict parsers, the REAL worker (`runCatalogChainLadder` / `runCatalogChainPrecisionOnly`), the adapter and the pure
 * evaluator. It re-runs no D calibration and changes no D number: it reads the shipped catalog.
 *
 * It also records the NEGATIVE evidence the review asked for: a candidate of one recipe paired with the binding of another resolution, a forged copy of a
 * genuine binding, the old detached `{catalog, resolution}` shape, the binder refusing an actual recipe against a resolution it was not authored from, and an
 * unbound candidate (which reads NO D status at all). Each control's expected outcome is written down HERE by hand, not read back from the evaluator.
 *
 * Nothing here adopts, persists or writes: the harness only records what the pure functions return, and proves the real worker results are byte-for-byte
 * unchanged by assessment and suggestion.
 *
 * RSP-6G-E CORR3 adds the CANONICAL RIG block: every real-chain recipe's Reference View Rig against an independent regeneration from the authenticated prepared
 * bounds, and hand-declared controls for a changed matrix / view id / view order / raster size / view count and for a NONE position policy beside other bounds.
 */
import { catalogChainFixture, geometry, intake } from "./built-packages.ts";
import { deepDigest } from "./e-corpus.ts";
import type {
  ECatalogAuthenticatedRow,
  ECatalogAuthenticationBlock,
  ECatalogAuthenticationControl,
  ECatalogAuthenticationGoverned,
  ECatalogCanonicalRigBlock,
  ECatalogCanonicalRigControl,
  ECatalogCanonicalRigFlag,
  ECatalogCanonicalRigRow,
  ECatalogChainBlock,
  ECatalogChainLadder,
  ECatalogChainNegativeControl,
  ECatalogChainRow,
  ECatalogChainScenario,
  ECatalogChainStanding,
  ESuggestionEligibility,
} from "./e-disposition-evidence.ts";
import { E_PINNED_AUTHENTICATION_RULES, suggestionText } from "./e-disposition-evidence.ts";
import { HarnessSetupError } from "./recipes.ts";

export const E_CATALOG_CHAIN_VERSION = "rsp6ge.catalogChain.v1" as const;

type Chain = catalogChainFixture.CatalogChain;
type Tier = geometry.CandidateLadderTier;
type SlotRun = intake.GeometrySlotRun;
type SlotInput = intake.GeometryCandidateSlotInput;
type PrecisionOnlyOutcome = catalogChainFixture.CatalogChainPrecisionOnlyRun["outcome"];

const TIERS: readonly Tier[] = ["Conservative", "Balanced", "Aggressive"];
const IDENTITY_MATRIX = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
const HOSTILE_STATUSES: readonly string[] = ["BLOCKED", "UNSAFE_TO_AUTO_TRANSLATE", "REVIEW_REQUIRED"];
/** The D statuses that mean "calibrated, or deliberately none / unchanged, WITH evidence" (the independent oracle for catalog sufficiency). */
const SUFFICIENT_D_STATUSES: readonly string[] = ["CALIBRATED", "NONE_WITH_EVIDENCE", "UNCHANGED_FROM_EXISTING_WITH_EVIDENCE"];

export interface EChainScenarioSpec {
  readonly context: catalogChainFixture.CatalogChainContext;
  readonly sourceKind: catalogChainFixture.CatalogChainSourceKind;
}

/**
 * The scenarios. A bent-quad scenario runs every tier the D builder authored as a precision-only tier through the real precision-only worker; a sphere
 * scenario runs the real three-tier ladder. Contexts are chosen from the shipped D catalog: STATIC_PROP / DISTANT is fully calibrated (the benign case);
 * STATIC_PROP / CLOSE_VIEW, STATIC_PROP / MID_VIEW and UNSPECIFIED / UNSPECIFIED carry INSUFFICIENT_EVIDENCE numbers.
 */
export const E_CATALOG_CHAIN_SCENARIOS: readonly EChainScenarioSpec[] = [
  { context: { role: "STATIC_PROP", relevance: "DISTANT", precisionLevel: "PRECISION_MEDIUM" }, sourceKind: "BENT_QUAD" },
  { context: { role: "STATIC_PROP", relevance: "CLOSE_VIEW", precisionLevel: "PRECISION_MEDIUM" }, sourceKind: "BENT_QUAD" },
  { context: { role: "STATIC_PROP", relevance: "MID_VIEW", precisionLevel: "PRECISION_MEDIUM" }, sourceKind: "BENT_QUAD" },
  { context: { role: "UNSPECIFIED", relevance: "UNSPECIFIED", precisionLevel: "PRECISION_MEDIUM" }, sourceKind: "BENT_QUAD" },
  { context: { role: "STATIC_PROP", relevance: "DISTANT", precisionLevel: "PRECISION_NONE" }, sourceKind: "SPHERE" },
  { context: { role: "ENVIRONMENT_MODULE", relevance: "DISTANT", precisionLevel: "PRECISION_NONE" }, sourceKind: "SPHERE" },
  { context: { role: "STATIC_PROP", relevance: "CLOSE_VIEW", precisionLevel: "PRECISION_NONE" }, sourceKind: "SPHERE" },
];

const chainIdOf = (spec: EChainScenarioSpec): string => `${spec.context.role}/${spec.context.relevance}/${spec.context.precisionLevel}/${spec.sourceKind}`;

const INTENTS: readonly geometry.GeometrySelectionIntent[] = [
  { kind: "PREFER_PRESERVATION" },
  { kind: "PREFER_ECONOMY" },
  { kind: "EXACT_TIER", requestedTier: "Conservative" },
  { kind: "EXACT_TIER", requestedTier: "Balanced" },
  { kind: "EXACT_TIER", requestedTier: "Aggressive" },
];
const intentKey = (intent: geometry.GeometrySelectionIntent): string => (intent.kind === "EXACT_TIER" ? `EXACT_TIER:${intent.requestedTier}` : intent.kind);

// ---------------------------------------------------------------------------
// slot plumbing (the chain's own record, quantization and MINTED binding around a real run)
// ---------------------------------------------------------------------------

function admissionFor(preparedTriangleCount: number): intake.GeometryAdmissionDecision | undefined {
  const bounds = intake.resolveGeometryAdmissionBoundsFromCatalog(geometry.GEOMETRY_POLICY_CATALOG_V1);
  if (bounds.kind !== "RESOLVED") return undefined;
  return intake.evaluateGeometryAdmission({ sourceBytes: 1_000, primitiveTriangleCounts: [preparedTriangleCount] }, bounds.bounds);
}

/** A slot built from `source`'s tier (DF-1 record, bound quantization, scale evidence) around `run`, with the given catalog evidence (`undefined` = none). */
function slotOf(source: Chain, tier: Tier, run: SlotRun, catalogEvidence: SlotInput["catalogEvidence"]): SlotInput {
  const entry = source.tiers[tier];
  const admission = admissionFor(source.preparedTriangleCount);
  return {
    record: entry.record,
    quantization: entry.binding.quantization,
    run,
    ...(admission === undefined ? {} : { admission }),
    ...(entry.binding.quantization.position
      ? { scaleRiskEvidence: geometry.buildMeshLocalPrecisionScaleEvidence({ position: source.resolution.precision.position, occurrences: [{ occurrenceId: "occ:0", localMatrix: IDENTITY_MATRIX, worldMatrix: IDENTITY_MATRIX }] }) }
      : {}),
    ...(catalogEvidence === undefined ? {} : { catalogEvidence }),
  };
}

const boundEvidence = (chain: Chain, tier: Tier): SlotInput["catalogEvidence"] => ({ catalog: chain.catalog, binding: chain.tiers[tier].binding });

// ---------------------------------------------------------------------------
// raw worker facts (read straight from the real outcome, never from the disposition)
// ---------------------------------------------------------------------------

interface RawPreservation {
  readonly kind: string;
  readonly evaluation?: { readonly overallStatus: string; readonly gateCoverage: { readonly configuredKinds: readonly string[]; readonly unmeasuredKinds: readonly string[] } };
}

interface RawFacts {
  readonly rawGateStatus: string | null;
  readonly coverageComplete: boolean | null;
  readonly rawFactsProveBenign: boolean;
}

function rawFactsOf(preservation: RawPreservation | undefined, quantization: { readonly normal: boolean; readonly texcoord: boolean }): RawFacts {
  const required = geometry.findRequiredGateCoverageKinds({ attributeQuantizationRequested: quantization });
  const evaluated = preservation?.kind === "EVALUATED" ? preservation.evaluation : undefined;
  if (evaluated === undefined) return { rawGateStatus: null, coverageComplete: null, rawFactsProveBenign: false };
  const coverage = evaluated.gateCoverage;
  const coverageComplete = required.every((kind) => coverage.configuredKinds.includes(kind)) && coverage.unmeasuredKinds.length === 0;
  return { rawGateStatus: evaluated.overallStatus, coverageComplete, rawFactsProveBenign: !HOSTILE_STATUSES.includes(evaluated.overallStatus) && coverageComplete };
}

function laddersRawPreservation(result: Awaited<ReturnType<typeof catalogChainFixture.runCatalogChainLadder>>["result"]["tiers"][number]): RawPreservation | undefined {
  return result.state === "RAN" && result.outcome.state === "CANDIDATE_OUTCOME" ? result.outcome.preservationEvaluation : undefined;
}

function precisionOnlyRawPreservation(outcome: PrecisionOnlyOutcome): RawPreservation | undefined {
  return outcome.state === "PRECISION_ONLY_OUTCOME" ? outcome.preservationEvaluation : undefined;
}

/** The D statuses of the numbers ACTIVE for `tier` of `chain`'s resolution, counted (the independent catalog oracle: read from the catalog, never from the evaluator). */
function activeStatusCounts(chain: Chain, tier: Tier): Readonly<Record<string, number>> {
  const selected = geometry.selectActiveGeometryPolicyNumbers(chain.catalog, chain.resolution, { ladderTier: tier });
  if (selected.kind !== "SELECTED") throw new HarnessSetupError(`${chainOf(chain)}/${tier}: the chain's own resolution disagrees with its catalog: ${selected.code}`);
  const counts: Record<string, number> = {};
  for (const number of selected.numbers) counts[number.status] = (counts[number.status] ?? 0) + 1;
  return counts;
}

const chainOf = (chain: Chain): string => `${chain.context.role}/${chain.context.relevance}/${chain.context.precisionLevel}/${chain.sourceKind}`;

// ---------------------------------------------------------------------------
// rows
// ---------------------------------------------------------------------------

type AssessedSlot = Extract<intake.GeometryCandidateSlotAssessment, { readonly kind: "ASSESSED" }>;

interface RowInput {
  readonly chain: Chain;
  readonly chainId: string;
  readonly tier: Tier;
  readonly runState: string;
  readonly raw: RawFacts;
  readonly assessment: AssessedSlot;
}

interface RowOutput {
  readonly row: ECatalogChainRow;
  /** The row is RECOMMENDABLE although the independent facts do not prove a clean, calibrated, bound candidate. */
  readonly damaging: boolean;
  readonly benign: boolean;
}

function rowOf(input: RowInput): RowOutput {
  const { chain, tier, assessment, raw } = input;
  const entry = chain.tiers[tier];
  const binding = entry.binding;
  const evaluation = assessment.evaluation;
  const reasons: readonly string[] = evaluation.reasonCodes;
  const candidateExists = evaluation.requiredCoverageKinds.length > 0;
  const catalogEvidenceStanding: ECatalogChainStanding = !candidateExists ? "NOT_APPLICABLE" : reasons.includes("CATALOG_EVIDENCE_INSUFFICIENT") ? "INSUFFICIENT" : reasons.includes("CATALOG_NUMBER_REVIEW_REQUIRED") ? "REVIEW_REQUIRED" : "SUFFICIENT";
  const statusCounts = activeStatusCounts(chain, tier);
  const catalogProvenSufficient = Object.keys(statusCounts).every((status) => SUFFICIENT_D_STATUSES.includes(status));
  const bindingTrusted = intake.isTrustedGeometryCatalogCandidateBinding(binding);
  const candidateIdentity = assessment.candidateLogicalOutputIdentity;
  const finalIdentityEqualsBound = candidateIdentity !== null && candidateIdentity === binding.expectedFinalLogicalOutputIdentity;
  const suggestionEligibility: ESuggestionEligibility = evaluation.disposition === "RECOMMENDABLE" ? "ELIGIBLE_CANDIDATE" : evaluation.disposition === "NO_REDUCTION_NEEDED" ? "ELIGIBLE_NO_REDUCTION" : "NOT_ELIGIBLE";
  const benignFacts = raw.rawFactsProveBenign && catalogProvenSufficient && bindingTrusted && finalIdentityEqualsBound && assessment.candidateTriangleCount !== null;
  const recommendable = evaluation.disposition === "RECOMMENDABLE";
  return {
    row: {
      chainId: input.chainId,
      tier,
      builtKind: entry.built.kind,
      runState: input.runState,
      finalTriangleCount: assessment.candidateTriangleCount,
      rawGateStatus: raw.rawGateStatus,
      coverageComplete: raw.coverageComplete,
      rawFactsProveBenign: raw.rawFactsProveBenign,
      bindingVersion: binding.bindingVersion,
      bindingShape: binding.shape,
      bindingTrusted,
      recipeHash: binding.recipeHash,
      toolchainIdentity: binding.toolchainIdentity,
      boundFinalLogicalOutputIdentity: binding.expectedFinalLogicalOutputIdentity,
      candidateFinalLogicalOutputIdentity: candidateIdentity,
      finalIdentityEqualsBound,
      resolutionPolicyInputIdentity: binding.resolution.targetResolutionPolicy.policyInputIdentity,
      resolutionCatalogEvidenceDigest: binding.resolution.catalogEvidenceDigest,
      activeNumberStatusCounts: statusCounts,
      catalogEvidenceStanding,
      catalogNumberEvidence: evaluation.sourceEvidence.filter((item) => item.source === "CATALOG_NUMBER").map((item) => `${item.code}:${item.subject ?? ""}`),
      disposition: evaluation.disposition,
      reasonCodes: [...evaluation.reasonCodes],
      suggestionEligibility,
    },
    damaging: recommendable && !benignFacts,
    benign: recommendable && benignFacts,
  };
}

function mustAssess(label: string, outcome: intake.GeometryCandidateSlotAssessment): AssessedSlot {
  if (outcome.kind !== "ASSESSED") throw new HarnessSetupError(`${label}: the real-chain slot was not assessed: ${outcome.kind} ${outcome.code} at ${outcome.path}`);
  return outcome;
}

// ---------------------------------------------------------------------------
// negative controls (expected outcomes are written here by hand)
// ---------------------------------------------------------------------------

interface NegativeControlSpec {
  readonly controlId: string;
  readonly description: string;
  readonly guards: string | null;
  readonly expected: string;
  readonly evaluate: () => { readonly actual: string; readonly actualPath: string | null; readonly borrowedCatalogStatus: boolean; readonly recommendable: boolean };
}

function slotOutcomeText(slot: SlotInput): { readonly actual: string; readonly actualPath: string | null; readonly borrowedCatalogStatus: boolean; readonly recommendable: boolean } {
  const outcome = intake.assessGeometryCandidateSlotDisposition(slot);
  if (outcome.kind === "ASSESSED") {
    const catalogNumbers = outcome.evaluation.sourceEvidence.some((item) => item.source === "CATALOG_NUMBER");
    return {
      actual: `ASSESSED:${outcome.evaluation.disposition}:${catalogNumbers ? "catalogEvidence" : "noCatalogEvidence"}`,
      actualPath: null,
      // A D status reached an assessment whose slot carried no binding at all.
      borrowedCatalogStatus: slot.catalogEvidence === undefined && catalogNumbers,
      recommendable: outcome.evaluation.disposition === "RECOMMENDABLE",
    };
  }
  return { actual: `${outcome.kind}:${outcome.code}`, actualPath: outcome.path, borrowedCatalogStatus: false, recommendable: false };
}

// ---------------------------------------------------------------------------
// the run
// ---------------------------------------------------------------------------

interface PrecisionRun {
  readonly tier: Tier;
  readonly outcome: PrecisionOnlyOutcome;
}

interface ScenarioRun {
  readonly spec: EChainScenarioSpec;
  readonly chainId: string;
  readonly chain: Chain;
  readonly precisionOnly: readonly PrecisionRun[];
}

/**
 * Runs the real D chain for every scenario and the negative controls. Sequential (the chains share one in-process fixture runner). A chain link that refuses is a
 * HARNESS failure (thrown), never a silently omitted row.
 */
export async function runECatalogChain(log: (line: string) => void = (): void => undefined, scenarios: readonly EChainScenarioSpec[] = E_CATALOG_CHAIN_SCENARIOS): Promise<ECatalogChainBlock> {
  const scenarioSummaries: ECatalogChainScenario[] = [];
  const rows: ECatalogChainRow[] = [];
  const ladders: ECatalogChainLadder[] = [];
  const notDispatched: { chainId: string; tier: string; builtKind: string }[] = [];
  const digests: { label: string; before: string; read: () => string }[] = [];
  const runs: ScenarioRun[] = [];
  let damaging = 0;
  let benign = 0;
  let everyRowBindingProven = true;
  let suggestionsOnlyEligible = true;
  const byDisposition: Record<string, number> = {};
  for (const value of geometry.GEOMETRY_CANDIDATE_DISPOSITIONS) byDisposition[value] = 0;

  const record = (output: RowOutput): void => {
    rows.push(output.row);
    byDisposition[output.row.disposition] = (byDisposition[output.row.disposition] ?? 0) + 1;
    if (output.damaging) damaging += 1;
    if (output.benign) benign += 1;
    everyRowBindingProven &&= output.row.bindingTrusted && output.row.finalIdentityEqualsBound;
  };

  for (const spec of scenarios) {
    const chainId = chainIdOf(spec);
    log(`E chain ${chainId}`);
    const chain = await catalogChainFixture.buildCatalogChain(spec.context, spec.sourceKind);
    scenarioSummaries.push({
      chainId,
      role: spec.context.role,
      relevance: spec.context.relevance,
      precisionLevel: spec.context.precisionLevel,
      sourceKind: spec.sourceKind,
      catalogVersion: chain.resolution.catalogVersion,
      resolverVersion: chain.resolution.resolverVersion,
      catalogEvidenceDigest: chain.resolution.catalogEvidenceDigest,
      policyInputIdentity: chain.resolution.targetResolutionPolicy.policyInputIdentity,
      builtKindByTier: Object.fromEntries(TIERS.map((tier) => [tier, chain.tiers[tier].built.kind])),
    });

    if (spec.sourceKind === "SPHERE") {
      const ladderRun = await catalogChainFixture.runCatalogChainLadder(chain);
      const read = (): string => deepDigest(ladderRun.result);
      digests.push({ label: chainId, before: read(), read });
      const slots = TIERS.map((tier) => {
        const result = ladderRun.result.tiers.find((candidate) => candidate.tier === tier);
        if (result === undefined) throw new HarnessSetupError(`${chainId}: the real ladder returned no result for ${tier}`);
        return { tier, slot: slotOf(chain, tier, intake.slotRunFromLadderTierResult(result), boundEvidence(chain, tier)), result };
      });
      const assessed = intake.assessGeometryLadderDispositions({ precisionLevel: chain.resolution.precisionLevel, slots: slots.map(({ tier, slot }) => ({ tier, slot })) });
      if (assessed.kind !== "ASSESSED") throw new HarnessSetupError(`${chainId}: the real ladder could not be assessed: ${assessed.code}`);
      for (const { tier, assessment } of assessed.slots) {
        const result = slots.find((candidate) => candidate.tier === tier)?.result;
        if (result === undefined) throw new HarnessSetupError(`${chainId}: no real result for ${tier}`);
        record(
          rowOf({
            chain, chainId, tier,
            runState: result.state === "RAN" ? `RAN:${result.outcome.state}` : "NOT_RUN",
            raw: rawFactsOf(laddersRawPreservation(result), chain.tiers[tier].binding.quantization),
            assessment: mustAssess(`${chainId}/${tier}`, assessment),
          }),
        );
      }
      const suggestions: Record<string, string> = {};
      for (const intent of INTENTS) {
        const outcome = intake.suggestFromAssessedGeometryLadder(assessed, intent);
        suggestions[intentKey(intent)] = suggestionText(outcome);
        if (outcome.kind === "SUGGESTED_CANDIDATE") {
          const named = assessed.slots.find((entry) => entry.tier === outcome.tier);
          if (named === undefined || named.assessment.kind !== "ASSESSED" || named.assessment.evaluation.disposition !== "RECOMMENDABLE") suggestionsOnlyEligible = false;
          if (chain.tiers[outcome.tier].binding.expectedFinalLogicalOutputIdentity !== outcome.candidateLogicalOutputIdentity) suggestionsOnlyEligible = false;
        } else if (outcome.kind === "SUGGESTED_NO_REDUCTION" || outcome.kind === "INVALID_INPUT") {
          suggestionsOnlyEligible = false;
        }
      }
      const dispositionsByTier: Record<string, string> = {};
      const policyInputIdentityByTier: Record<string, string> = {};
      for (const entry of assessed.slots) dispositionsByTier[entry.tier] = entry.assessment.kind === "ASSESSED" ? entry.assessment.evaluation.disposition : entry.assessment.kind;
      for (const entry of assessed.suggestionSlots) policyInputIdentityByTier[entry.tier] = entry.context.policyInputIdentity;
      ladders.push({ chainId, precisionLabel: assessed.precisionLevel, dispositionsByTier, suggestions, policyInputIdentityByTier });
      runs.push({ spec, chainId, chain, precisionOnly: [] });
      continue;
    }

    // BENT_QUAD: every tier the D builder authored as a precision-only tier goes through the real precision-only worker.
    const precisionOnly: PrecisionRun[] = [];
    for (const tier of TIERS) {
      const entry = chain.tiers[tier];
      if (entry.built.kind !== "PRECISION_ONLY_TIER") {
        notDispatched.push({ chainId, tier, builtKind: entry.built.kind });
        continue;
      }
      const real = await catalogChainFixture.runCatalogChainPrecisionOnly(chain, tier);
      const read = (): string => deepDigest(real.outcome);
      digests.push({ label: `${chainId}/${tier}`, before: read(), read });
      precisionOnly.push({ tier, outcome: real.outcome });
      const run: SlotRun = { kind: "PRECISION_ONLY_JOB", outcome: real.outcome };
      record(
        rowOf({
          chain, chainId, tier,
          runState: `PRECISION_ONLY_JOB:${real.outcome.state}`,
          raw: rawFactsOf(precisionOnlyRawPreservation(real.outcome), entry.binding.quantization),
          assessment: mustAssess(`${chainId}/${tier}`, intake.assessGeometryCandidateSlotDisposition(slotOf(chain, tier, run, boundEvidence(chain, tier)))),
        }),
      );
    }
    runs.push({ spec, chainId, chain, precisionOnly });
  }

  const negativeControls = buildNegativeControls(runs);
  const authentication = await buildCatalogAuthenticationBlock(runs, rows);
  const canonicalRig = await buildCatalogCanonicalRigBlock(runs);
  const sourceUnchanged = digests.every((entry) => entry.read() === entry.before);

  const counts = { rows: rows.length, byDisposition, damagingRecommendableCount: damaging, benignRecommendableCount: benign };
  return {
    chainVersion: E_CATALOG_CHAIN_VERSION,
    authentication,
    canonicalRig,
    scenarios: scenarioSummaries,
    rows,
    ladders,
    negativeControls,
    notDispatched,
    counts,
    everyRowBindingProven: rows.length > 0 && everyRowBindingProven,
    sourceUnchangedByAssessment: sourceUnchanged,
    suggestionsOnlyNameEligibleSlots: suggestionsOnlyEligible,
  };
}

function findRun(runs: readonly ScenarioRun[], relevance: string): ScenarioRun {
  const found = runs.find((entry) => entry.spec.sourceKind === "BENT_QUAD" && entry.spec.context.role === "STATIC_PROP" && entry.spec.context.relevance === relevance && entry.spec.context.precisionLevel === "PRECISION_MEDIUM");
  if (found === undefined) throw new HarnessSetupError(`the negative controls need the STATIC_PROP / ${relevance} / PRECISION_MEDIUM bent-quad scenario`);
  return found;
}

function conservativeOutcome(run: ScenarioRun): PrecisionOnlyOutcome {
  const found = run.precisionOnly.find((entry) => entry.tier === "Conservative");
  if (found === undefined) throw new HarnessSetupError(`${run.chainId}: the negative controls need the real Conservative precision-only run`);
  return found.outcome;
}

function buildNegativeControls(runs: readonly ScenarioRun[]): readonly ECatalogChainNegativeControl[] {
  const benignRun = findRun(runs, "DISTANT");
  const insufficientRun = findRun(runs, "CLOSE_VIEW");
  const benignChain = benignRun.chain;
  const insufficientChain = insufficientRun.chain;
  const benignOutcome = conservativeOutcome(benignRun);
  const insufficientOutcome = conservativeOutcome(insufficientRun);
  const benignJob: SlotRun = { kind: "PRECISION_ONLY_JOB", outcome: benignOutcome };
  const insufficientJob: SlotRun = { kind: "PRECISION_ONLY_JOB", outcome: insufficientOutcome };
  const tier: Tier = "Conservative";
  const bindingMismatch = "INVALID_SLOT_INPUT:CATALOG_RECIPE_BINDING_MISMATCH";

  const specs: readonly NegativeControlSpec[] = [
    {
      controlId: "NC-01 borrowed INSUFFICIENT status",
      description: "the candidate is the benign STATIC_PROP / DISTANT recipe's real output; the DF-1 record, quantization and MINTED binding are those of the STATIC_PROP / CLOSE_VIEW resolution (INSUFFICIENT_EVIDENCE numbers). The binding is genuine for ITS recipe, but that recipe did not produce this candidate",
      guards: "M-EC1",
      expected: bindingMismatch,
      evaluate: () => slotOutcomeText(slotOf(insufficientChain, tier, benignJob, boundEvidence(insufficientChain, tier))),
    },
    {
      controlId: "NC-02 borrowed CALIBRATED status",
      description: "the reverse: the candidate is the CLOSE_VIEW recipe's real output, paired with the benign DISTANT resolution's genuine binding: calibrated numbers must not be lent to a candidate made from other numbers",
      guards: "M-EC1",
      expected: bindingMismatch,
      evaluate: () => slotOutcomeText(slotOf(benignChain, tier, insufficientJob, boundEvidence(benignChain, tier))),
    },
    {
      controlId: "NC-03 binding of another record",
      description: "the candidate and the DF-1 record are the benign chain's, but the binding was proven for the CLOSE_VIEW resolution's record: a binding proves nothing for a slot whose record differs",
      guards: "M-EC4",
      expected: bindingMismatch,
      evaluate: () => slotOutcomeText({ ...slotOf(benignChain, tier, benignJob, undefined), catalogEvidence: boundEvidence(insufficientChain, tier) }),
    },
    {
      controlId: "NC-04 forged copy of a genuine binding",
      description: "a structurally identical spread copy of the benign chain's own binding is never trusted: only the object the binder minted is",
      guards: "M-EC2",
      expected: bindingMismatch,
      evaluate: () => slotOutcomeText(slotOf(benignChain, tier, benignJob, { catalog: benignChain.catalog, binding: { ...benignChain.tiers[tier].binding } as unknown as typeof benignChain.tiers.Conservative.binding })),
    },
    {
      controlId: "NC-05 detached resolution (pre-CORR1 shape)",
      description: "the pre-CORR1 evidence shape {catalog, resolution} -- a resolution sitting beside a candidate with no proof -- is refused outright",
      guards: "M-EC2",
      expected: bindingMismatch,
      evaluate: () => slotOutcomeText(slotOf(benignChain, tier, benignJob, { catalog: benignChain.catalog, resolution: insufficientChain.resolution } as unknown as SlotInput["catalogEvidence"])),
    },
    {
      controlId: "NC-06 binder refuses a recipe not authored from the resolution",
      description: "the benign chain's ACTUAL recipe is offered to the binder against the CLOSE_VIEW resolution and its DF-1 record: an output-relevant parsed field differs, so no binding is minted (observed here through the Stage-40 half; the binder's validation half is pinned by the binding tests CB3 / CB3d, mutation M-EC3)",
      guards: null,
      expected: "INVALID_BINDING_INPUT:RECIPE_FIELD_MISMATCH",
      evaluate: () => {
        const outcome = intake.bindGeometryCandidateToCatalogResolution({
          catalog: insufficientChain.catalog,
          resolutionRequest: insufficientChain.resolutionRequest,
          resolution: insufficientChain.resolution,
          record: insufficientChain.tiers[tier].record,
          recipe: benignChain.tiers[tier].recipeInput,
        });
        return outcome.kind === "BOUND"
          ? { actual: "BOUND", actualPath: null, borrowedCatalogStatus: true, recommendable: false }
          : { actual: `${outcome.kind}:${outcome.code}`, actualPath: outcome.path, borrowedCatalogStatus: false, recommendable: false };
      },
    },
    {
      controlId: "NC-07 unbound candidate reads no D status",
      description: "the CLOSE_VIEW candidate with NO catalog evidence (a recipe not resolved from the governed catalog, such as a TEST_ONLY recipe): no D status of any resolution reaches it -- it is judged on its real gate alone, and calibrated-policy sufficiency is never claimed for it",
      guards: null,
      expected: "ASSESSED:RECOMMENDABLE:noCatalogEvidence",
      evaluate: () => slotOutcomeText(slotOf(insufficientChain, tier, insufficientJob, undefined)),
    },
    {
      controlId: "NC-08 bound CLOSE_VIEW candidate keeps its insufficiency",
      description: "the same CLOSE_VIEW candidate WITH its own proven binding: its INSUFFICIENT_EVIDENCE number is read and the slot is EVIDENCE_INSUFFICIENT (the proven chain does carry the D status)",
      guards: null,
      expected: "ASSESSED:EVIDENCE_INSUFFICIENT:catalogEvidence",
      evaluate: () => slotOutcomeText(slotOf(insufficientChain, tier, insufficientJob, boundEvidence(insufficientChain, tier))),
    },
  ];

  return specs.map((spec): ECatalogChainNegativeControl => {
    const result = spec.evaluate();
    return { controlId: spec.controlId, description: spec.description, guards: spec.guards, expected: spec.expected, actual: result.actual, actualPath: result.actualPath, matches: result.actual === spec.expected, borrowedCatalogStatus: result.borrowedCatalogStatus, recommendable: result.recommendable };
  });
}

// ---------------------------------------------------------------------------
// RSP-6G-E CORR2: the D AUTHORITY evidence (catalog + resolution authentication)
// ---------------------------------------------------------------------------

type BindOutcome = ReturnType<typeof intake.bindGeometryCandidateToCatalogResolution>;
type WritableResolution = catalogChainFixture.ForgeableData<geometry.GeometryPolicyResolution>;
type WritableCatalog = catalogChainFixture.ForgeableData<geometry.GeometryPolicyCatalog>;

const AUTHENTICATION_REFUSAL = "INVALID_BINDING_INPUT:CATALOG_RESOLUTION_AUTHENTICATION_FAILED";

interface AuthenticationControlSpec {
  readonly controlId: string;
  readonly kind: ECatalogAuthenticationControl["kind"];
  readonly description: string;
  readonly guards: string | null;
  /** Written by hand from the design: the exact refusal (or `BOUND`). */
  readonly expected: string;
  /** Written by hand: a regular expression for the refusal's path (`null` for `BOUND`). */
  readonly expectedPath: string | null;
  readonly evaluate: () => Promise<{ readonly outcome: BindOutcome; readonly corr1ProofAloneAccepts: boolean | null }>;
}

const mustHave = <T>(value: T | undefined, what: string): T => {
  if (value === undefined) throw new HarnessSetupError(`the authentication controls need ${what}`);
  return value;
};

function chainOfScenario(runs: readonly ScenarioRun[], role: string, relevance: string, precisionLevel: string, sourceKind: string): Chain {
  const found = runs.find((entry) => entry.spec.context.role === role && entry.spec.context.relevance === relevance && entry.spec.context.precisionLevel === precisionLevel && entry.spec.sourceKind === sourceKind);
  return mustHave(found, `the ${role} / ${relevance} / ${precisionLevel} / ${sourceKind} scenario`).chain;
}

function statusCountsOf(resolution: geometry.GeometryPolicyResolution): Readonly<Record<string, number>> {
  const counts: Record<string, number> = {};
  for (const entry of resolution.numbers) counts[entry.status] = (counts[entry.status] ?? 0) + 1;
  return counts;
}

/** A writable deep copy of the shipped catalog (the shipped constant is never touched), edited in place. */
function forgedCatalogOf(edit: (catalog: WritableCatalog) => void): geometry.GeometryPolicyCatalog {
  const copy = structuredClone(geometry.GEOMETRY_POLICY_CATALOG_V1) as WritableCatalog;
  edit(copy);
  return copy;
}

function catalogEntryOf(catalog: WritableCatalog, parameterId: string): WritableCatalog["families"][number]["entries"][number] {
  for (const family of catalog.families) {
    const entry = family.entries.find((candidate) => candidate.parameterId === parameterId);
    if (entry !== undefined) return entry;
  }
  throw new HarnessSetupError(`the shipped catalog has no entry ${parameterId}`);
}

function resolveOrThrow(request: geometry.GeometryPolicyResolutionRequest, catalog: geometry.GeometryPolicyCatalog): geometry.GeometryPolicyResolution {
  const outcome = geometry.resolveGeometryPolicy(request, catalog);
  if (outcome.kind !== "RESOLVED") throw new HarnessSetupError(`the resolver refused a request the forged-catalog controls need resolved: ${outcome.code}`);
  return outcome.resolution;
}

function describeBindOutcome(outcome: BindOutcome): { readonly actual: string; readonly actualPath: string | null; readonly minted: boolean } {
  if (outcome.kind === "BOUND") return { actual: "BOUND", actualPath: null, minted: true };
  return { actual: `${outcome.kind}:${outcome.code}:${outcome.authenticationReason ?? "-"}`, actualPath: outcome.path, minted: false };
}

async function buildCatalogAuthenticationBlock(runs: readonly ScenarioRun[], chainRows: readonly ECatalogChainRow[]): Promise<ECatalogAuthenticationBlock> {
  const shipped = geometry.GEOMETRY_POLICY_CATALOG_V1;
  const governedCatalog: ECatalogAuthenticationGoverned = {
    catalogVersion: shipped.catalogVersion,
    statusLabel: shipped.statusLabel,
    evidenceDigest: shipped.evidenceDigest,
    parameterCount: shipped.families.reduce((total, family) => total + family.entries.length, 0),
    catalogRule: intake.GEOMETRY_CATALOG_AUTHENTICATION_RULES.catalog,
    resolutionRule: intake.GEOMETRY_CATALOG_AUTHENTICATION_RULES.resolution,
    shippedCatalogIsGoverned: intake.findGovernedGeometryPolicyCatalogMismatch(shipped) === undefined,
  };

  // (b) every real-chain tier: the authentication over the chain's own preserved request, and what the minted binding holds
  const authenticatedRows: ECatalogAuthenticatedRow[] = [];
  for (const run of runs) {
    const { chain } = run;
    for (const tier of TIERS) {
      const entry = chain.tiers[tier];
      const binding = entry.binding;
      const authenticated = intake.authenticateGeometryPolicyResolution({ catalog: shipped, resolutionRequest: chain.resolutionRequest, resolution: chain.resolution, record: entry.record });
      authenticatedRows.push({
        chainId: run.chainId,
        tier,
        request: { role: chain.resolutionRequest.role, relevance: chain.resolutionRequest.relevance, precisionLevel: chain.resolutionRequest.precisionLevel, preparedTriangleCount: chain.resolutionRequest.preparedTriangleCount },
        authentic: authenticated.kind === "AUTHENTIC",
        bindingTrusted: intake.isTrustedGeometryCatalogCandidateBinding(binding),
        bindingCatalogIsGoverned: intake.findGovernedGeometryPolicyCatalogMismatch(binding.catalog) === undefined,
        bindingRequestEqualsOriginal: deepDigest(binding.resolutionRequest) === deepDigest(chain.resolutionRequest),
        bindingCatalogRule: binding.authentication.catalogRule,
        bindingResolutionRule: binding.authentication.resolutionRule,
        resolutionStatusCounts: statusCountsOf(chain.resolution),
      });
    }
  }
  const authenticRows = authenticatedRows.filter((row) => row.authentic).length;
  const allAuthenticRowsBound =
    authenticatedRows.length > 0 &&
    authenticatedRows.every(
      (row) =>
        row.authentic &&
        row.bindingTrusted &&
        row.bindingCatalogIsGoverned &&
        row.bindingRequestEqualsOriginal &&
        row.bindingCatalogRule === E_PINNED_AUTHENTICATION_RULES.catalog &&
        row.bindingResolutionRule === E_PINNED_AUTHENTICATION_RULES.resolution,
    );

  // (c) the hand-declared controls
  const sphere = chainOfScenario(runs, "STATIC_PROP", "DISTANT", "PRECISION_NONE", "SPHERE");
  const closeQuad = chainOfScenario(runs, "STATIC_PROP", "CLOSE_VIEW", "PRECISION_MEDIUM", "BENT_QUAD");
  const distantQuad = chainOfScenario(runs, "STATIC_PROP", "DISTANT", "PRECISION_MEDIUM", "BENT_QUAD");
  const tierOfSphere: Tier = "Balanced";
  const tierOfQuad: Tier = "Conservative";

  const forgedResolution = (chain: Chain, tier: Tier, forge: (resolution: WritableResolution) => void): AuthenticationControlSpec["evaluate"] => async () => {
    const forged = await catalogChainFixture.buildForgedCatalogChainTier({ chain, tier, forge });
    return { outcome: forged.bound, corr1ProofAloneAccepts: forged.corr1Proof.kind === "PROVEN" };
  };
  const forgedCatalog = (chain: Chain, tier: Tier, catalog: geometry.GeometryPolicyCatalog): AuthenticationControlSpec["evaluate"] => async () => {
    const recomputed = resolveOrThrow(chain.resolutionRequest, catalog);
    const forged = await catalogChainFixture.buildForgedCatalogChainTier({ chain, tier, forge: () => structuredClone(recomputed) as WritableResolution, catalog });
    return { outcome: forged.bound, corr1ProofAloneAccepts: forged.corr1Proof.kind === "PROVEN" };
  };
  const bindWithRequest = (chain: Chain, tier: Tier, resolutionRequest: unknown): AuthenticationControlSpec["evaluate"] => () => {
    const entry = chain.tiers[tier];
    return Promise.resolve({
      outcome: intake.bindGeometryCandidateToCatalogResolution({
        catalog: chain.catalog,
        resolutionRequest: resolutionRequest as geometry.GeometryPolicyResolutionRequest,
        resolution: chain.resolution,
        record: entry.record,
        ...(entry.recipeInput === undefined ? {} : { recipe: entry.recipeInput }),
      }),
      corr1ProofAloneAccepts: null,
    });
  };

  const numberWhere = (resolution: WritableResolution, predicate: (entry: WritableResolution["numbers"][number]) => boolean, what: string): WritableResolution["numbers"][number] =>
    mustHave(resolution.numbers.find(predicate), what);
  const gateNumber = mustHave(
    sphere.resolution.numbers.find((entry) => entry.parameterId.includes("gateLimit.LOST_SILHOUETTE_RATIO") && entry.parameterId.includes(tierOfSphere) && typeof entry.value === "number"),
    "the Balanced LOST_SILHOUETTE_RATIO gate number of the STATIC_PROP / DISTANT sphere resolution",
  );
  const insufficientNumber = mustHave(
    closeQuad.resolution.numbers.find((entry) => entry.status === "INSUFFICIENT_EVIDENCE" && typeof entry.value === "number"),
    "an INSUFFICIENT_EVIDENCE number in the STATIC_PROP / CLOSE_VIEW resolution",
  );

  const specs: readonly AuthenticationControlSpec[] = [
    // --- FORGED RESOLUTION: the REAL catalog identity, the actual recipe the D builder authors from the forged resolution (CORR1's recipe proof alone accepts each of these)
    {
      controlId: "AC-F01 forged simplification targetError",
      kind: "FORGED_RESOLUTION",
      description: "the Balanced tier's simplification targetError is changed in a copy of the authentic STATIC_PROP / DISTANT resolution (catalog version, status label, evidence digest, parameter ids and statuses copied); the D builder authors the matching recipe from the forged resolution",
      guards: "M-EC2-2",
      expected: `${AUTHENTICATION_REFUSAL}:RESOLUTION_SEMANTIC_MISMATCH`,
      expectedPath: "^resolution\\.tiers\\.Balanced\\.targetError$",
      evaluate: forgedResolution(sphere, tierOfSphere, (r) => { r.tiers.Balanced.targetError = r.tiers.Balanced.targetError * 1.5 + 0.001; }),
    },
    {
      controlId: "AC-F02 forged gate limit",
      kind: "FORGED_RESOLUTION",
      description: "a gate limit (LOST_SILHOUETTE_RATIO) is loosened so a damaging candidate would pass its own gate",
      guards: "M-EC2-2",
      expected: `${AUTHENTICATION_REFUSAL}:RESOLUTION_SEMANTIC_MISMATCH`,
      expectedPath: "^resolution\\.tiers\\.Balanced\\.gateConstraints\\.LOST_SILHOUETTE_RATIO\\.limit$",
      evaluate: forgedResolution(sphere, tierOfSphere, (r) => { mustHave((r.tiers.Balanced.gateConstraints as Record<string, { limit: number } | undefined>)["LOST_SILHOUETTE_RATIO"], "the Balanced LOST_SILHOUETTE_RATIO gate").limit = 0.9; }),
    },
    {
      controlId: "AC-F03 forged raster size",
      kind: "FORGED_RESOLUTION",
      description: "the DISTANT raster size the Reference View Rig renders at is changed",
      guards: "M-EC2-2",
      expected: `${AUTHENTICATION_REFUSAL}:RESOLUTION_SEMANTIC_MISMATCH`,
      expectedPath: "^resolution\\.rasterPolicy\\.distant\\.(height|width)$",
      evaluate: forgedResolution(sphere, tierOfSphere, (r) => { r.rasterPolicy.distant.width = 64; r.rasterPolicy.distant.height = 64; }),
    },
    {
      controlId: "AC-F04 forged thin-part distance",
      kind: "FORGED_RESOLUTION",
      description: "the thin-part policy distance (thinRegionMaxDistancePixels) is changed in a copy of the authentic resolution; the matching recipe is authored from it",
      guards: "M-EC2-2",
      expected: `${AUTHENTICATION_REFUSAL}:RESOLUTION_SEMANTIC_MISMATCH`,
      expectedPath: "^resolution\\.thinPartPolicy\\.thinRegionMaxDistancePixels$",
      evaluate: forgedResolution(sphere, tierOfSphere, (r) => { r.thinPartPolicy.thinRegionMaxDistancePixels = 8; }),
    },
    {
      controlId: "AC-F05 forged border protection",
      kind: "FORGED_RESOLUTION",
      description: "the simplification border protection flag is flipped",
      guards: "M-EC2-2",
      expected: `${AUTHENTICATION_REFUSAL}:RESOLUTION_SEMANTIC_MISMATCH`,
      expectedPath: "^resolution\\.simplification\\.protectPrimitiveBorders$",
      evaluate: forgedResolution(sphere, tierOfSphere, (r) => { r.simplification.protectPrimitiveBorders = !r.simplification.protectPrimitiveBorders; }),
    },
    {
      controlId: "AC-F06 forged emitted number value",
      kind: "FORGED_RESOLUTION",
      description: "the value of one emitted CALIBRATED number is changed (its status and parameter id untouched)",
      guards: "M-EC2-2",
      expected: `${AUTHENTICATION_REFUSAL}:RESOLUTION_SEMANTIC_MISMATCH`,
      expectedPath: "^resolution\\.numbers\\[\\d+\\]\\.value$",
      evaluate: forgedResolution(sphere, tierOfSphere, (r) => {
        const entry = numberWhere(r, (candidate) => candidate.status === "CALIBRATED" && typeof candidate.value === "number", "a CALIBRATED numeric number");
        entry.value = (entry.value as number) * 2 + 1;
      }),
    },
    {
      controlId: "AC-F07 forged value of another tier",
      kind: "FORGED_RESOLUTION",
      description: "a value of the Aggressive tier is changed while the Balanced tier is bound: the WHOLE resolution is authenticated, never only the bound tier's slice",
      guards: "M-EC2-2",
      expected: `${AUTHENTICATION_REFUSAL}:RESOLUTION_SEMANTIC_MISMATCH`,
      expectedPath: "^resolution\\.tiers\\.Aggressive\\.targetError$",
      evaluate: forgedResolution(sphere, tierOfSphere, (r) => { r.tiers.Aggressive.targetError = r.tiers.Aggressive.targetError * 2 + 0.01; }),
    },
    {
      controlId: "AC-F08 forged claimed evidence digest",
      kind: "FORGED_RESOLUTION",
      description: "the resolution claims another catalog evidence digest (a copied digest authenticates nothing, and a changed one is no authority either)",
      guards: "M-EC2-2",
      expected: `${AUTHENTICATION_REFUSAL}:RESOLUTION_SEMANTIC_MISMATCH`,
      expectedPath: "^resolution\\.catalogEvidenceDigest$",
      evaluate: forgedResolution(sphere, tierOfSphere, (r) => { r.catalogEvidenceDigest = `${r.catalogEvidenceDigest.slice(0, -1)}${r.catalogEvidenceDigest.endsWith("0") ? "1" : "0"}`; }),
    },
    {
      controlId: "AC-F09 forged insufficiency lifted",
      kind: "FORGED_RESOLUTION",
      description: "an INSUFFICIENT_EVIDENCE number of the CLOSE_VIEW resolution is relabelled CALIBRATED: the damaging forgery (the candidate would stop being EVIDENCE_INSUFFICIENT)",
      guards: "M-EC2-2",
      expected: `${AUTHENTICATION_REFUSAL}:RESOLUTION_SEMANTIC_MISMATCH`,
      expectedPath: "^resolution\\.numbers\\[\\d+\\]\\.status$",
      evaluate: forgedResolution(closeQuad, tierOfQuad, (r) => { numberWhere(r, (candidate) => candidate.parameterId === insufficientNumber.parameterId, "the insufficient number").status = "CALIBRATED"; }),
    },
    {
      controlId: "AC-F10 forged insufficiency lifted and its notes deleted",
      kind: "FORGED_RESOLUTION",
      description: "the same lifted status AND every note that records the insufficiency deleted (a forger who hides the limitation too)",
      guards: "M-EC2-2",
      expected: `${AUTHENTICATION_REFUSAL}:RESOLUTION_SEMANTIC_MISMATCH`,
      expectedPath: "^resolution\\.notes\\.length$",
      evaluate: forgedResolution(closeQuad, tierOfQuad, (r) => {
        numberWhere(r, (candidate) => candidate.parameterId === insufficientNumber.parameterId, "the insufficient number").status = "CALIBRATED";
        const before = r.notes.length;
        r.notes = r.notes.filter((note) => !note.includes("INSUFFICIENT_EVIDENCE"));
        if (r.notes.length === before) throw new HarnessSetupError("the CLOSE_VIEW resolution records no INSUFFICIENT_EVIDENCE note to delete: this control would not exercise the note path");
      }),
    },
    // --- FORGED CATALOG: copied version / status label / evidence digest, a resolution RECOMPUTED from the forged catalog, and the matching recipe
    {
      controlId: "AC-C01 forged catalog gate limit",
      kind: "FORGED_CATALOG",
      description: "a copy of the shipped catalog (version, status label and evidence digest copied) with ONE gate limit changed; the resolver is run over it for the same original request and the D builder authors the matching recipe, so the resolution is consistent with the forged catalog",
      guards: "M-EC2-1",
      expected: `${AUTHENTICATION_REFUSAL}:UNTRUSTED_CATALOG`,
      expectedPath: "^catalog\\.families\\[\\d+\\]\\.entries\\[\\d+\\]\\.value$",
      evaluate: forgedCatalog(sphere, tierOfSphere, forgedCatalogOf((catalog) => { catalogEntryOf(catalog, gateNumber.parameterId).value = 0.9; })),
    },
    {
      controlId: "AC-C02 forged catalog lifting an insufficiency",
      kind: "FORGED_CATALOG",
      description: "a copy of the shipped catalog with an INSUFFICIENT_EVIDENCE entry relabelled CALIBRATED: a candidate must never become RECOMMENDABLE by editing the catalog it is judged against",
      guards: "M-EC2-1",
      expected: `${AUTHENTICATION_REFUSAL}:UNTRUSTED_CATALOG`,
      expectedPath: "^catalog\\.families\\[\\d+\\]\\.entries\\[\\d+\\]\\.status$",
      evaluate: forgedCatalog(closeQuad, tierOfQuad, forgedCatalogOf((catalog) => { catalogEntryOf(catalog, insufficientNumber.parameterId).status = "CALIBRATED"; })),
    },
    {
      controlId: "AC-C03 forged catalog with an entry removed",
      kind: "FORGED_CATALOG",
      description: "the AUTHENTIC resolution and recipe offered beside a copy of the shipped catalog with one entry removed from a family (identity copied): the COMPLETE content is compared, so a removed entry is refused",
      guards: "M-EC2-1",
      expected: `${AUTHENTICATION_REFUSAL}:UNTRUSTED_CATALOG`,
      expectedPath: "^catalog\\.families\\[\\d+\\]\\.entries\\.length$",
      evaluate: () => {
        const entry = sphere.tiers[tierOfSphere];
        const catalog = forgedCatalogOf((candidate) => { mustHave(candidate.families[candidate.families.length - 1], "a catalog family").entries.pop(); });
        return Promise.resolve({
          outcome: intake.bindGeometryCandidateToCatalogResolution({ catalog, resolutionRequest: sphere.resolutionRequest, resolution: sphere.resolution, record: entry.record, ...(entry.recipeInput === undefined ? {} : { recipe: entry.recipeInput }) }),
          corr1ProofAloneAccepts: null,
        });
      },
    },
    {
      controlId: "AC-C04 forged catalog offered with the authentic resolution",
      kind: "FORGED_CATALOG",
      description: "the AUTHENTIC resolution and recipe offered beside a forged catalog (one gate limit changed, identity copied): the catalog is refused before the authentic resolution is even considered",
      guards: "M-EC2-1",
      expected: `${AUTHENTICATION_REFUSAL}:UNTRUSTED_CATALOG`,
      expectedPath: "^catalog\\.families\\[\\d+\\]\\.entries\\[\\d+\\]\\.value$",
      evaluate: () => {
        const entry = sphere.tiers[tierOfSphere];
        const catalog = forgedCatalogOf((candidate) => { catalogEntryOf(candidate, gateNumber.parameterId).value = 0.9; });
        return Promise.resolve({
          outcome: intake.bindGeometryCandidateToCatalogResolution({ catalog, resolutionRequest: sphere.resolutionRequest, resolution: sphere.resolution, record: entry.record, ...(entry.recipeInput === undefined ? {} : { recipe: entry.recipeInput }) }),
          corr1ProofAloneAccepts: null,
        });
      },
    },
    // --- WRONG / MISSING ORIGINAL REQUEST
    {
      controlId: "AC-R01 wrong prepared triangle count",
      kind: "WRONG_REQUEST",
      description: "the original request's prepared triangle count is not the DF-1 record's prepared basis count (authentic resolution, record and recipe)",
      guards: "M-EC2-4",
      expected: `${AUTHENTICATION_REFUSAL}:RESOLUTION_REQUEST_MISMATCH`,
      expectedPath: "^resolutionRequest\\.preparedTriangleCount$",
      evaluate: bindWithRequest(distantQuad, tierOfQuad, { ...distantQuad.resolutionRequest, preparedTriangleCount: distantQuad.resolutionRequest.preparedTriangleCount + 1 }),
    },
    {
      controlId: "AC-R02 wrong role",
      kind: "WRONG_REQUEST",
      description: "the original request names another asset role than the resolution",
      guards: "M-EC2-4",
      expected: `${AUTHENTICATION_REFUSAL}:RESOLUTION_REQUEST_MISMATCH`,
      expectedPath: "^resolutionRequest\\.role$",
      evaluate: bindWithRequest(distantQuad, tierOfQuad, { ...distantQuad.resolutionRequest, role: "ENVIRONMENT_MODULE" }),
    },
    {
      controlId: "AC-R03 request borrowed from another resolution",
      kind: "WRONG_REQUEST",
      description: "the STATIC_PROP / DISTANT resolution is offered with the original request of the STATIC_PROP / CLOSE_VIEW resolution (a request that produced a different resolution)",
      guards: "M-EC2-4",
      expected: `${AUTHENTICATION_REFUSAL}:RESOLUTION_REQUEST_MISMATCH`,
      expectedPath: "^resolutionRequest\\.relevance$",
      evaluate: bindWithRequest(distantQuad, tierOfQuad, closeQuad.resolutionRequest),
    },
    {
      controlId: "AC-R04 wrong precision level",
      kind: "WRONG_REQUEST",
      description: "the original request names another precision level than the resolution",
      guards: "M-EC2-4",
      expected: `${AUTHENTICATION_REFUSAL}:RESOLUTION_REQUEST_MISMATCH`,
      expectedPath: "^resolutionRequest\\.precisionLevel$",
      evaluate: bindWithRequest(distantQuad, tierOfQuad, { ...distantQuad.resolutionRequest, precisionLevel: "PRECISION_COARSE" }),
    },
    {
      controlId: "AC-R05 changed attribute presence",
      kind: "WRONG_REQUEST",
      description: "the original request says NORMAL is absent from the prepared primitive, which the governed resolver turns into a different resolution (attribute presence is authenticated through its effect on the resolution)",
      guards: "M-EC2-3",
      expected: `${AUTHENTICATION_REFUSAL}:RESOLUTION_SEMANTIC_MISMATCH`,
      expectedPath: "^resolution\\.",
      evaluate: bindWithRequest(distantQuad, tierOfQuad, { ...distantQuad.resolutionRequest, attributePresence: { normal: false, texcoordSet0: true } }),
    },
    {
      controlId: "AC-R06 missing original request",
      kind: "MISSING_REQUEST",
      description: "no original request: it is never reconstructed from the resolution's outputs and never treated as 'no authentication needed'",
      guards: "M-EC2-3",
      expected: `${AUTHENTICATION_REFUSAL}:RESOLUTION_REFUSED`,
      expectedPath: "^resolutionRequest$",
      evaluate: bindWithRequest(distantQuad, tierOfQuad, undefined),
    },
    {
      controlId: "AC-R07 request the governed resolver refuses",
      kind: "MISSING_REQUEST",
      description: "an original request whose prepared bounds are inverted: the governed resolver refuses it, so no resolution is fabricated and nothing is bound",
      guards: "M-EC2-3",
      expected: `${AUTHENTICATION_REFUSAL}:RESOLUTION_REFUSED`,
      expectedPath: "^resolutionRequest$",
      evaluate: bindWithRequest(distantQuad, tierOfQuad, { ...distantQuad.resolutionRequest, preparedBounds: { min: [1, 1, 1], max: [0, 0, 0] } }),
    },
    // --- the documented contract: an exact structural clone of the governed catalog IS the governed catalog
    {
      controlId: "AC-A01 exact structural clone of the governed catalog",
      kind: "ACCEPTED_BY_CONTRACT",
      description: "a deep clone of the shipped catalog is the governed catalog by CONTENT (complete structural equality; object identity is not the rule): it is accepted, and the binding holds the governed snapshot, not the clone",
      guards: null,
      expected: "BOUND",
      expectedPath: null,
      evaluate: () => {
        const entry = distantQuad.tiers[tierOfQuad];
        return Promise.resolve({
          outcome: intake.bindGeometryCandidateToCatalogResolution({
            catalog: structuredClone(geometry.GEOMETRY_POLICY_CATALOG_V1),
            resolutionRequest: distantQuad.resolutionRequest,
            resolution: distantQuad.resolution,
            record: entry.record,
            ...(entry.recipeInput === undefined ? {} : { recipe: entry.recipeInput }),
          }),
          corr1ProofAloneAccepts: null,
        });
      },
    },
  ];

  const controls: ECatalogAuthenticationControl[] = [];
  for (const spec of specs) {
    const { outcome, corr1ProofAloneAccepts } = await spec.evaluate();
    const described = describeBindOutcome(outcome);
    const pathMatches = spec.expectedPath === null ? described.actualPath === null : described.actualPath !== null && new RegExp(spec.expectedPath).test(described.actualPath);
    controls.push({
      controlId: spec.controlId,
      kind: spec.kind,
      description: spec.description,
      guards: spec.guards,
      expected: spec.expected,
      expectedPath: spec.expectedPath,
      actual: described.actual,
      actualPath: described.actualPath,
      matches: described.actual === spec.expected && pathMatches,
      bindingMinted: described.minted,
      corr1ProofAloneAccepts,
    });
  }
  const refusalControls = controls.filter((control) => control.kind !== "ACCEPTED_BY_CONTRACT");
  const contractControls = controls.filter((control) => control.kind === "ACCEPTED_BY_CONTRACT");

  // the authentic D statuses keep their meaning: insufficiency is still EVIDENCE_INSUFFICIENT, "none with evidence" is still valid
  const insufficientRows = chainRows.filter((row) => (row.activeNumberStatusCounts["INSUFFICIENT_EVIDENCE"] ?? 0) > 0);
  const noneRows = chainRows.filter((row) => (row.activeNumberStatusCounts["NONE_WITH_EVIDENCE"] ?? 0) > 0);
  return {
    governedCatalog,
    authenticatedRows,
    controls,
    counts: {
      authenticatedRows: authenticatedRows.length,
      authenticRows,
      controls: controls.length,
      refusalControls: refusalControls.length,
      refusedAtAuthentication: refusalControls.filter((control) => control.actual.startsWith(AUTHENTICATION_REFUSAL)).length,
      refusalControlsThatMintedABinding: refusalControls.filter((control) => control.bindingMinted).length,
      corr1AloneAcceptedForgeries: controls.filter((control) => control.corr1ProofAloneAccepts === true).length,
      acceptedByContractControls: contractControls.length,
    },
    allAuthenticRowsBound,
    allRefusalControlsRefused: refusalControls.length > 0 && refusalControls.every((control) => control.matches && !control.bindingMinted) && contractControls.every((control) => control.matches && control.bindingMinted),
    authenticInsufficientRows: insufficientRows.length,
    authenticInsufficientStayEvidenceInsufficient: insufficientRows.every((row) => row.disposition === "EVIDENCE_INSUFFICIENT" && row.reasonCodes.includes("CATALOG_EVIDENCE_INSUFFICIENT")),
    authenticNoneWithEvidenceRows: noneRows.length,
    authenticNoneWithEvidenceStayValid: noneRows.filter((row) => (row.activeNumberStatusCounts["INSUFFICIENT_EVIDENCE"] ?? 0) === 0).every((row) => row.catalogEvidenceStanding === "SUFFICIENT" && !row.reasonCodes.includes("CATALOG_EVIDENCE_INSUFFICIENT")),
  };
}

// ---------------------------------------------------------------------------
// RSP-6G-E CORR3: the CANONICAL REFERENCE VIEW RIG evidence
//
// CORR2 authenticated the governed catalog and the resolution, but a recipe's reference views were checked only for COUNT and raster size, so a recipe with
// arbitrary matrices could borrow a governed D standing. CORR3 regenerates the canonical rig (the existing `buildGeometryReferenceRig`) from the AUTHENTICATED
// `resolutionRequest.preparedBounds` and requires the recipe's views to equal it (view ids, 16 matrix elements per view, raster size, count, order). This block records
//   (a) every real-chain recipe against an INDEPENDENT regeneration (this module's own call of the rig builder and its own sorted-key text comparison, never the binder's), and
//   (b) hand-declared controls: the real D builder's own recipes edited in place (`tamperReferenceViews`) or authored for other bounds (`recipeBounds`). Each control's
//       expected outcome and refusal path are written HERE by hand from the design, never read back from the binder.
// ---------------------------------------------------------------------------

type RigViewJson = catalogChainFixture.ChainReferenceViewJson;
type RigControlKind = ECatalogCanonicalRigControl["kind"];
type RigBounds = geometry.GeometryPolicyResolutionRequest["preparedBounds"];

const RECIPE_FIELD_REFUSAL = "INVALID_BINDING_INPUT:RECIPE_FIELD_MISMATCH:-";
const RECIPE_PARSE_REFUSAL = "INVALID_BINDING_INPUT:RECIPE_PARSE_REFUSED:-";
/** Where the recipe's reference views sit: inside the simplify operation's preservation validation (a simplification tier), or the precision-only anchor's (a precision-only tier). */
const SIMPLIFICATION_RIG_PATH = "^recipe\\.simplification\\.preservation\\.validation\\.referenceViews";
const PRECISION_ONLY_RIG_PATH = "^recipe\\.preservation\\.validation\\.referenceViews";
/** Bounds the governed resolver ignores under a NONE position policy (so resolver authentication alone cannot tell them from the authentic bounds). */
const OTHER_RIG_BOUNDS: RigBounds = { min: [-8, -8, -8], max: [8, 8, 8] };
const LAST_RIG_VIEW = geometry.GEOMETRY_REFERENCE_RIG_VIEW_COUNT - 1;

/** Key-sorted JSON text: an order-insensitive-for-keys, order-sensitive-for-arrays rendering used ONLY by this independent oracle. */
function canonicalText(value: unknown): string {
  return JSON.stringify(value, (_key, item: unknown) =>
    item !== null && typeof item === "object" && !Array.isArray(item)
      ? Object.fromEntries(Object.entries(item as Record<string, unknown>).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)))
      : item,
  );
}

/** The canonical rig of the ORIGINAL request's bounds, regenerated here with the catalog's REAL raster budget (the oracle the binder's proof-only budget must agree with). */
function independentCanonicalViews(chain: Chain): readonly unknown[] {
  const outcome = geometry.buildGeometryReferenceRig({
    bounds: chain.resolutionRequest.preparedBounds,
    rasterPolicy: chain.resolution.rasterPolicy,
    relevance: chain.resolution.relevance,
    role: chain.resolution.role,
    rasterBudget: catalogChainFixture.CATALOG_CHAIN_RASTER_BUDGET,
  });
  if (outcome.kind !== "BUILT") throw new HarnessSetupError(`${chainOf(chain)}: the canonical rig could not be regenerated for the independent oracle (${outcome.kind})`);
  return outcome.rig.views.map((view) => ({ viewId: view.viewId, clipFromPreparedPosition: [...view.clipFromPreparedPosition], rasterWidth: view.rasterWidth, rasterHeight: view.rasterHeight }));
}

/** Every `referenceViews` array found anywhere inside the tier's resolved recipe (a walk over plain data; the binder's locator is not used). */
function referenceViewsInRecipe(chain: Chain, tier: Tier): readonly unknown[] {
  const found: unknown[] = [];
  const seen = new Set<object>();
  const walk = (value: unknown): void => {
    if (typeof value !== "object" || value === null || seen.has(value)) return;
    seen.add(value);
    if (Array.isArray(value)) {
      for (const item of value) walk(item);
      return;
    }
    for (const [key, inner] of Object.entries(value)) {
      if (key === "referenceViews") found.push(inner);
      else walk(inner);
    }
  };
  walk(chain.tiers[tier].resolvedRecipe);
  return found;
}

interface RigControlSpec {
  readonly controlId: string;
  readonly kind: RigControlKind;
  readonly flag: ECatalogCanonicalRigFlag;
  readonly description: string;
  readonly guards: string | null;
  /** Written by hand from the design: the exact refusal (or `BOUND`). */
  readonly expected: string;
  /** Written by hand: a regular expression for the refusal's path (`null` for `BOUND`). */
  readonly expectedPath: string | null;
  readonly evaluate: () => Promise<{ readonly outcome: BindOutcome; readonly resolverAuthenticationAccepts: boolean | null }>;
}

const ACCEPTED_RIG_KINDS: readonly RigControlKind[] = ["CANONICAL_ACCEPTED", "POSITION_NONE_CORRECT_BOUNDS_ACCEPTED"];

async function buildCatalogCanonicalRigBlock(runs: readonly ScenarioRun[]): Promise<ECatalogCanonicalRigBlock> {
  const shipped = geometry.GEOMETRY_POLICY_CATALOG_V1;

  // (a) every real-chain recipe against an independent regeneration
  const rows: ECatalogCanonicalRigRow[] = [];
  for (const run of runs) {
    const canonical = canonicalText(independentCanonicalViews(run.chain));
    for (const tier of TIERS) {
      const entry = run.chain.tiers[tier];
      if (entry.recipeInput === undefined) continue; // a no-transform slot carries no recipe, so it has no rig
      const holders = referenceViewsInRecipe(run.chain, tier);
      rows.push({
        chainId: run.chainId,
        tier,
        shape: entry.built.kind,
        viewCount: holders.length === 0 ? 0 : (Array.isArray(holders[0]) ? (holders[0] as readonly unknown[]).length : 0),
        equalsIndependentRegeneration: holders.length >= 1 && holders.every((views) => canonicalText(views) === canonical),
        bindingTrusted: intake.isTrustedGeometryCatalogCandidateBinding(entry.binding),
      });
    }
  }

  // (b) the hand-declared controls
  const sphere = chainOfScenario(runs, "STATIC_PROP", "DISTANT", "PRECISION_NONE", "SPHERE");
  const quad = chainOfScenario(runs, "STATIC_PROP", "DISTANT", "PRECISION_MEDIUM", "BENT_QUAD");
  const sphereTier: Tier = "Balanced";
  const quadTier: Tier = "Conservative";
  if (sphere.resolution.precision.position.policy !== "NONE") throw new HarnessSetupError("the position-NONE controls need a sphere scenario whose resolved position policy is NONE");
  if (sphere.tiers[sphereTier].built.kind !== "SIMPLIFICATION_TIER") throw new HarnessSetupError("the sphere control tier must be a simplification tier");
  if (quad.tiers[quadTier].built.kind !== "PRECISION_ONLY_TIER") throw new HarnessSetupError("the quad control tier must be a precision-only tier");
  const SIM = SIMPLIFICATION_RIG_PATH;
  const PRE = PRECISION_ONLY_RIG_PATH;

  const viewAt = (views: RigViewJson[], index: number): RigViewJson => mustHave(views[index], `reference view ${String(index)}`);
  const firstWhere = (values: readonly number[], predicate: (value: number) => boolean): number => {
    const index = values.findIndex(predicate);
    if (index < 0) throw new HarnessSetupError("the matrix has no element this control can change");
    return index;
  };
  const nudge = (value: number): number => {
    const changed = value === 0 ? Number.MIN_VALUE : value * (1 + Number.EPSILON);
    if (changed === value || !Number.isFinite(changed)) throw new HarnessSetupError("a nudge must be a representable, finite change");
    return changed;
  };
  const resolverAccepts = (chain: Chain, tier: Tier, request: geometry.GeometryPolicyResolutionRequest): boolean =>
    intake.authenticateGeometryPolicyResolution({ catalog: shipped, resolutionRequest: request, resolution: chain.resolution, record: chain.tiers[tier].record }).kind === "AUTHENTIC";

  /** The real D recipe with its reference views edited in place (the request is the chain's authentic one). */
  const tampered = (chain: Chain, tier: Tier, tamper: (views: RigViewJson[]) => void): RigControlSpec["evaluate"] => async () => {
    const forged = await catalogChainFixture.buildForgedCatalogChainTier({ chain, tier, tamperReferenceViews: (views) => { tamper(views); } });
    return { outcome: forged.bound, resolverAuthenticationAccepts: resolverAccepts(chain, tier, chain.resolutionRequest) };
  };
  /** The real D recipe authored for `recipeBounds`, handed to the binder beside a request carrying `requestBounds`. */
  const withBounds = (chain: Chain, tier: Tier, recipeBounds: RigBounds | undefined, requestBounds: RigBounds | undefined): RigControlSpec["evaluate"] => async () => {
    const request = requestBounds === undefined ? chain.resolutionRequest : { ...chain.resolutionRequest, preparedBounds: requestBounds };
    const forged = await catalogChainFixture.buildForgedCatalogChainTier({
      chain,
      tier,
      resolutionRequest: request,
      ...(recipeBounds === undefined ? {} : { recipeBounds }),
    });
    return { outcome: forged.bound, resolverAuthenticationAccepts: resolverAccepts(chain, tier, request) };
  };

  const specs: readonly RigControlSpec[] = [
    // --- the canonical rig of the authenticated bounds binds
    {
      controlId: "CR-P01 canonical rig, simplification tier",
      kind: "CANONICAL_ACCEPTED",
      flag: "canonicalRigPositivePass",
      description: "the real D builder's untouched STATIC_PROP / DISTANT sphere Balanced recipe: its rig IS the canonical rig regenerated from the authenticated prepared bounds",
      guards: "M-EC3-1",
      expected: "BOUND",
      expectedPath: null,
      evaluate: tampered(sphere, sphereTier, () => undefined),
    },
    {
      controlId: "CR-P02 canonical rig, precision-only tier",
      kind: "CANONICAL_ACCEPTED",
      flag: "canonicalRigPositivePass",
      description: "the real D builder's untouched STATIC_PROP / DISTANT bent-quad Conservative precision-only recipe binds",
      guards: "M-EC3-1",
      expected: "BOUND",
      expectedPath: null,
      evaluate: tampered(quad, quadTier, () => undefined),
    },
    // --- position NONE does not exempt the proof
    {
      controlId: "CR-P03 position NONE, correct bounds",
      kind: "POSITION_NONE_CORRECT_BOUNDS_ACCEPTED",
      flag: "correctBoundsPositionNonePass",
      description: "a NONE position policy and OTHER bounds: the recipe is authored (by the real D builder) for those bounds and the request carries exactly those bounds, so the recipe's rig equals the canonical rig of the authenticated bounds",
      guards: "M-EC3-4",
      expected: "BOUND",
      expectedPath: null,
      evaluate: withBounds(sphere, sphereTier, OTHER_RIG_BOUNDS, OTHER_RIG_BOUNDS),
    },
    {
      controlId: "CR-N01 position NONE, authentic rig beside other bounds",
      kind: "POSITION_NONE_WRONG_BOUNDS_REFUSED",
      flag: "wrongBoundsPositionNoneRefused",
      description: "a NONE position policy: the governed resolver gives the SAME resolution for other bounds, so resolver authentication alone accepts the request; the recipe still carries the rig of the ORIGINAL bounds, which is not the canonical rig of the authenticated bounds",
      guards: "M-EC3-4",
      expected: RECIPE_FIELD_REFUSAL,
      expectedPath: `${SIM}\\[\\d+\\]\\.clipFromPreparedPosition\\[\\d+\\]$`,
      evaluate: withBounds(sphere, sphereTier, undefined, OTHER_RIG_BOUNDS),
    },
    {
      controlId: "CR-N02 position NONE, other bounds' rig beside the authentic request",
      kind: "POSITION_NONE_WRONG_BOUNDS_REFUSED",
      flag: "wrongBoundsPositionNoneRefused",
      description: "the symmetric mistake: the recipe carries the rig of OTHER bounds while the authenticated request carries the original bounds",
      guards: "M-EC3-4",
      expected: RECIPE_FIELD_REFUSAL,
      expectedPath: `${SIM}\\[\\d+\\]\\.clipFromPreparedPosition\\[\\d+\\]$`,
      evaluate: withBounds(sphere, sphereTier, OTHER_RIG_BOUNDS, undefined),
    },
    // --- a changed matrix
    {
      controlId: "CR-N03 one matrix element changed",
      kind: "NON_CANONICAL_REFUSED",
      flag: "matrixTamperRefused",
      description: "ONE non-zero element of view 4 changes by one representable step (the recipe stays shape-valid: the strict parser accepts it)",
      guards: "M-EC3-1, M-EC3-2",
      expected: RECIPE_FIELD_REFUSAL,
      expectedPath: `${SIM}\\[4\\]\\.clipFromPreparedPosition\\[\\d+\\]$`,
      evaluate: tampered(sphere, sphereTier, (views) => {
        const matrix = viewAt(views, 4).clipFromPreparedPosition;
        const index = firstWhere(matrix, (value) => value !== 0);
        matrix[index] = nudge(matrix[index] ?? 0);
      }),
    },
    {
      controlId: "CR-N04 one matrix element changed, precision-only tier",
      kind: "NON_CANONICAL_REFUSED",
      flag: "matrixTamperRefused",
      description: "the same single-element change inside the precision-only anchor's validation",
      guards: "M-EC3-1, M-EC3-2",
      expected: RECIPE_FIELD_REFUSAL,
      expectedPath: `${PRE}\\[4\\]\\.clipFromPreparedPosition\\[\\d+\\]$`,
      evaluate: tampered(quad, quadTier, (views) => {
        const matrix = viewAt(views, 4).clipFromPreparedPosition;
        const index = firstWhere(matrix, (value) => value !== 0);
        matrix[index] = nudge(matrix[index] ?? 0);
      }),
    },
    {
      controlId: "CR-N05 matrix replaced by the identity",
      kind: "NON_CANONICAL_REFUSED",
      flag: "matrixTamperRefused",
      description: "the whole matrix of view 0 is replaced by the identity: the arbitrary-matrix recipe the review described",
      guards: "M-EC3-2",
      expected: RECIPE_FIELD_REFUSAL,
      expectedPath: `${SIM}\\[0\\]\\.clipFromPreparedPosition\\[\\d+\\]$`,
      evaluate: tampered(sphere, sphereTier, (views) => { viewAt(views, 0).clipFromPreparedPosition = [...IDENTITY_MATRIX]; }),
    },
    {
      controlId: "CR-N06 matrix sign flipped",
      kind: "NON_CANONICAL_REFUSED",
      flag: "matrixTamperRefused",
      description: "ONE non-zero element of the LAST view is negated (precision-only tier)",
      guards: "M-EC3-2",
      expected: RECIPE_FIELD_REFUSAL,
      expectedPath: `${PRE}\\[${String(LAST_RIG_VIEW)}\\]\\.clipFromPreparedPosition\\[\\d+\\]$`,
      evaluate: tampered(quad, quadTier, (views) => {
        const matrix = viewAt(views, LAST_RIG_VIEW).clipFromPreparedPosition;
        const index = firstWhere(matrix, (value) => value !== 0);
        matrix[index] = -(matrix[index] ?? 0);
      }),
    },
    {
      controlId: "CR-N07 matrix too long",
      kind: "NON_CANONICAL_REFUSED",
      flag: "matrixTamperRefused",
      description: "the matrix of view 6 carries 17 elements: a malformed SHAPE, refused by the EXISTING strict recipe parser before the binder's proof is reached (nothing binds either way)",
      guards: null,
      expected: RECIPE_PARSE_REFUSAL,
      expectedPath: "^recipe$",
      evaluate: tampered(sphere, sphereTier, (views) => { viewAt(views, 6).clipFromPreparedPosition.push(0); }),
    },
    {
      controlId: "CR-N08 matrix too short",
      kind: "NON_CANONICAL_REFUSED",
      flag: "matrixTamperRefused",
      description: "the matrix of view 7 carries 15 elements (malformed shape, refused by the existing strict parser)",
      guards: null,
      expected: RECIPE_PARSE_REFUSAL,
      expectedPath: "^recipe$",
      evaluate: tampered(quad, quadTier, (views) => { viewAt(views, 7).clipFromPreparedPosition.pop(); }),
    },
    // --- a changed view id
    {
      controlId: "CR-N09 view ids swapped",
      kind: "NON_CANONICAL_REFUSED",
      flag: "viewIdTamperRefused",
      description: "the ids of view 0 and view 1 are exchanged, matrices untouched (shape-valid: the strict parser accepts it)",
      guards: "M-EC3-3",
      expected: RECIPE_FIELD_REFUSAL,
      expectedPath: `${SIM}\\[0\\]\\.viewId$`,
      evaluate: tampered(sphere, sphereTier, (views) => {
        const first = viewAt(views, 0);
        const second = viewAt(views, 1);
        const id = first.viewId;
        first.viewId = second.viewId;
        second.viewId = id;
      }),
    },
    {
      controlId: "CR-N10 view id renamed",
      kind: "NON_CANONICAL_REFUSED",
      flag: "viewIdTamperRefused",
      description: "view 3 carries an id the canonical rig never produces",
      guards: "M-EC3-3",
      expected: RECIPE_FIELD_REFUSAL,
      expectedPath: `${PRE}\\[3\\]\\.viewId$`,
      evaluate: tampered(quad, quadTier, (views) => { const view = viewAt(views, 3); view.viewId = `${view.viewId}-forged`; }),
    },
    // --- a changed view ORDER
    {
      controlId: "CR-N11 two views exchanged",
      kind: "NON_CANONICAL_REFUSED",
      flag: "viewOrderTamperRefused",
      description: "view 0 and view 1 (whole objects, each internally canonical) are exchanged: the canonical ORDER is part of the rig",
      guards: "M-EC3-5",
      expected: RECIPE_FIELD_REFUSAL,
      expectedPath: `${SIM}\\[0\\]\\.(clipFromPreparedPosition\\[\\d+\\]|viewId)$`,
      evaluate: tampered(sphere, sphereTier, (views) => {
        const first = viewAt(views, 0);
        const second = viewAt(views, 1);
        views[0] = second;
        views[1] = first;
      }),
    },
    {
      controlId: "CR-N12 order reversed",
      kind: "NON_CANONICAL_REFUSED",
      flag: "viewOrderTamperRefused",
      description: "the canonical order reversed (precision-only tier)",
      guards: "M-EC3-5",
      expected: RECIPE_FIELD_REFUSAL,
      expectedPath: `${PRE}\\[0\\]\\.(clipFromPreparedPosition\\[\\d+\\]|viewId)$`,
      evaluate: tampered(quad, quadTier, (views) => { views.reverse(); }),
    },
    // --- raster size (the pre-existing CORR2 check is preserved)
    {
      controlId: "CR-N13 raster width changed",
      kind: "NON_CANONICAL_REFUSED",
      flag: "rasterTamperRefused",
      description: "the raster WIDTH of view 2 differs from the resolution's raster policy",
      guards: null,
      expected: RECIPE_FIELD_REFUSAL,
      expectedPath: `${SIM}\\[2\\]\\.rasterWidth$`,
      evaluate: tampered(sphere, sphereTier, (views) => { viewAt(views, 2).rasterWidth -= 1; }),
    },
    {
      controlId: "CR-N14 raster height changed",
      kind: "NON_CANONICAL_REFUSED",
      flag: "rasterTamperRefused",
      description: "the raster HEIGHT of view 8 differs from the resolution's raster policy (precision-only tier)",
      guards: null,
      expected: RECIPE_FIELD_REFUSAL,
      expectedPath: `${PRE}\\[8\\]\\.rasterHeight$`,
      evaluate: tampered(quad, quadTier, (views) => { viewAt(views, 8).rasterHeight -= 1; }),
    },
    // --- the number of views
    {
      controlId: "CR-N15 extra view",
      kind: "NON_CANONICAL_REFUSED",
      flag: "extraViewRefused",
      description: "one view more than GEOMETRY_REFERENCE_RIG_VIEW_COUNT (refused by the existing strict parser, which pins the count; nothing binds either way)",
      guards: null,
      expected: RECIPE_PARSE_REFUSAL,
      expectedPath: "^recipe$",
      evaluate: tampered(sphere, sphereTier, (views) => { views.push(structuredClone(viewAt(views, 0))); }),
    },
    {
      controlId: "CR-N16 missing view",
      kind: "NON_CANONICAL_REFUSED",
      flag: "missingViewRefused",
      description: "the last view is missing: the strict parser accepts a shorter list, so the binder's count check is the guard",
      guards: "M-EC3-1",
      expected: RECIPE_FIELD_REFUSAL,
      expectedPath: `${PRE}\\.length$`,
      evaluate: tampered(quad, quadTier, (views) => { views.pop(); }),
    },
  ];

  const controls: ECatalogCanonicalRigControl[] = [];
  for (const spec of specs) {
    const { outcome, resolverAuthenticationAccepts } = await spec.evaluate();
    const described = describeBindOutcome(outcome);
    const pathMatches = spec.expectedPath === null ? described.actualPath === null : described.actualPath !== null && new RegExp(spec.expectedPath).test(described.actualPath);
    controls.push({
      controlId: spec.controlId,
      kind: spec.kind,
      flag: spec.flag,
      description: spec.description,
      guards: spec.guards,
      expected: spec.expected,
      expectedPath: spec.expectedPath,
      actual: described.actual,
      actualPath: described.actualPath,
      matches: described.actual === spec.expected && pathMatches,
      bindingMinted: described.minted,
      resolverAuthenticationAccepts,
    });
  }

  const isAccepted = (control: ECatalogCanonicalRigControl): boolean => ACCEPTED_RIG_KINDS.includes(control.kind);
  /** A control is HELD when it matched the hand-written expectation AND (for a refusal) minted nothing / (for an accepted one) minted a binding. */
  const holds = (control: ECatalogCanonicalRigControl): boolean => control.matches && (isAccepted(control) ? control.bindingMinted : !control.bindingMinted);
  const flagHolds = (flag: ECatalogCanonicalRigFlag): boolean => {
    const carriers = controls.filter((control) => control.flag === flag);
    return carriers.length > 0 && carriers.every(holds);
  };
  const refusalControls = controls.filter((control) => !isAccepted(control));
  const acceptedControls = controls.filter(isAccepted);
  return {
    rows,
    controls,
    counts: {
      rows: rows.length,
      rowsEqualIndependentRegeneration: rows.filter((row) => row.equalsIndependentRegeneration).length,
      controls: controls.length,
      refusalControls: refusalControls.length,
      refusedByCanonicalRigProof: refusalControls.filter((control) => control.actual === RECIPE_FIELD_REFUSAL).length,
      refusedByStrictParser: refusalControls.filter((control) => control.actual === RECIPE_PARSE_REFUSAL).length,
      refusalControlsThatMintedABinding: refusalControls.filter((control) => control.bindingMinted).length,
      acceptedControls: acceptedControls.length,
      acceptedControlsBound: acceptedControls.filter((control) => control.bindingMinted).length,
      resolverAloneAcceptedWrongBounds: controls.filter((control) => control.kind === "POSITION_NONE_WRONG_BOUNDS_REFUSED" && control.resolverAuthenticationAccepts === true).length,
    },
    canonicalRigPositivePass: flagHolds("canonicalRigPositivePass"),
    matrixTamperRefused: flagHolds("matrixTamperRefused"),
    viewIdTamperRefused: flagHolds("viewIdTamperRefused"),
    viewOrderTamperRefused: flagHolds("viewOrderTamperRefused"),
    wrongBoundsPositionNoneRefused: flagHolds("wrongBoundsPositionNoneRefused"),
    correctBoundsPositionNonePass: flagHolds("correctBoundsPositionNonePass"),
    rasterTamperRefused: flagHolds("rasterTamperRefused"),
    extraViewRefused: flagHolds("extraViewRefused"),
    missingViewRefused: flagHolds("missingViewRefused"),
    nonCanonicalRigBindingsMinted: refusalControls.filter((control) => control.bindingMinted).length,
    allControlsHold: controls.length > 0 && controls.every(holds),
  };
}
