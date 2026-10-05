/**
 * RSP-6G-E: the REAL-WORKER corpus table for the candidate-disposition evaluator and the explicit-intent suggestion.
 *
 * Every row below comes from the REAL production path: a real inspection and exact RSP-6B preparation, the real DF-1 resolver over the exact prepared basis,
 * the real candidate-ladder worker (`runLadder`, the same `startCandidateLadderJob` production code calls) with the REAL full-coverage gate builder, the real
 * heavy-source admission policy over the shipped D catalog bounds, and then the intake adapter + the pure evaluator + the pure suggestion. Nothing is mocked and no
 * production module is changed. The recipe numbers are the C policy-mechanics TEST-ONLY numbers (no catalog evidence is supplied, so no D number is read or
 * re-measured): this table proves the STANDING logic over real measured outcomes, not a recommended tier.
 *
 * It re-runs no D grid and no D heavy ladder. The ladders here are small (smoke / thin-part assets), run once per (variant, gate profile), sequentially.
 * Assessment and suggestion are pure over the worker outcomes: the harness proves the source graph and the worker outcomes are byte-for-byte unchanged by them.
 */
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { geometry, intake } from "./built-packages.ts";
import { buildCorpusAsset, findCorpusEntry } from "./corpus.ts";
import type { ECatalogEvidenceStanding, ECorpusBlock, ECorpusLadderSummary, ECorpusRow, EIntegrityStanding, EScaleRiskStanding, ESuggestionEligibility } from "./e-disposition-evidence.ts";
import { findMarkersInIdentityMaterial, suggestionText } from "./e-disposition-evidence.ts";
import type { EligibilityMode } from "./evidence.ts";
import { gltfRootBytes, sourceDigest } from "./gltf-source.ts";
import { runLadder } from "./jobs.ts";
import { buildTargetContext, eligibilityFor, type MeasureContext } from "./measure-asset.ts";
import {
  POLICY_MECHANICS_NO_REDUCTION_POLICY,
  POLICY_MECHANICS_POSITION_STEP_DIAGONAL_FRACTION,
  POLICY_MECHANICS_RELEVANCE,
  POLICY_MECHANICS_RETENTION_POLICY,
  POLICY_MECHANICS_ROLE,
  buildPolicyMechanicsGatePolicy,
  buildPolicyMechanicsRig,
  buildPolicyMechanicsTierRequests,
  policyMechanicsBudgets,
  testOnlyGateConstraint,
  type PolicyMechanicsGatePolicy,
} from "./policy-mechanics-recipes.ts";
import { assembleHarnessLadder, HarnessSetupError, LADDER_TIER_SLOTS } from "./recipes.ts";

export const E_CORPUS_VERSION = "rsp6ge.corpus.v1" as const;

/** The D calibration evidence file recorded at RSP-6G-D CORR1 (read only: E re-runs no D calibration; this file is only compared with the shipped catalog). */
export function readRecordedDEvidenceText(): string {
  return readFileSync(fileURLToPath(new URL("./rsp6g-d-calibrated-catalog-evidence.json", import.meta.url)), "utf8");
}

/** The smoke assets C runs gate ladders on, plus the lowpoly sphere (DF-1 "no reduction needed" under the no-reduction policy). */
export const E_CORPUS_SMOKE_ASSETS: readonly string[] = ["L0-lowpoly-sphere-64", "L0-normalmap-tangents-sphere", "L1-sphere-welded-1k"];
/** Thin-part assets whose reduction really damages silhouettes: the damaging controls (a strict gate must keep them off RECOMMENDABLE). */
export const E_CORPUS_STANDARD_EXTRA_ASSETS: readonly string[] = ["L1-wire-loop-thin-2k", "L1-blade-thin-2k"];

export const E_CORPUS_VARIANTS = ["TOPOLOGY_ONLY", "POSITION_STEP", "POSITION_STEP_ATTRIBUTES"] as const;
export type ECorpusVariant = (typeof E_CORPUS_VARIANTS)[number];

/** `LOOSE` can never be violated by a finite measurement; `STRICT_*` are violated by real reduction damage with the named disposition. TEST-ONLY limits: never a product tolerance. */
export const E_GATE_PROFILES = ["LOOSE", "STRICT_REVIEW", "STRICT_BLOCKING", "STRICT_WARN"] as const;
export type EGateProfile = (typeof E_GATE_PROFILES)[number];

export interface ECorpusOptions {
  readonly assetIds: readonly string[];
  readonly variants: readonly ECorpusVariant[];
  readonly gateProfiles: readonly EGateProfile[];
}

export const E_CORPUS_SMOKE_OPTIONS: ECorpusOptions = { assetIds: E_CORPUS_SMOKE_ASSETS, variants: E_CORPUS_VARIANTS, gateProfiles: E_GATE_PROFILES };
export const E_CORPUS_STANDARD_OPTIONS: ECorpusOptions = { assetIds: [...E_CORPUS_SMOKE_ASSETS, ...E_CORPUS_STANDARD_EXTRA_ASSETS], variants: E_CORPUS_VARIANTS, gateProfiles: E_GATE_PROFILES };

const VARIANT_CODES: Readonly<Record<ECorpusVariant, string>> = { TOPOLOGY_ONLY: "to", POSITION_STEP: "ps", POSITION_STEP_ATTRIBUTES: "pa" };
const PROFILE_CODES: Readonly<Record<EGateProfile, string>> = { LOOSE: "lo", STRICT_REVIEW: "sr", STRICT_BLOCKING: "sb", STRICT_WARN: "sw" };
const IDENTITY_MATRIX = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
const NO_REDUCTION_VARIANT = "NO_REDUCTION_POLICY" as const;
const NOT_APPLICABLE_PROFILE = "NOT_APPLICABLE" as const;

// ---------------------------------------------------------------------------
// digests (typed-array aware; the only way to prove a worker outcome was not mutated)
// ---------------------------------------------------------------------------

function feed(hash: ReturnType<typeof createHash>, value: unknown): void {
  if (value === null) return void hash.update("null;");
  if (value === undefined) return void hash.update("undefined;");
  if (typeof value === "number" || typeof value === "boolean" || typeof value === "bigint") return void hash.update(`${typeof value}:${String(value)};`);
  if (typeof value === "string") return void hash.update(`string:${String(value.length)}:${value};`);
  if (ArrayBuffer.isView(value)) {
    hash.update(`bytes:${String(value.byteLength)}:`);
    hash.update(new Uint8Array(value.buffer, value.byteOffset, value.byteLength));
    return void hash.update(";");
  }
  if (Array.isArray(value)) {
    hash.update(`array:${String(value.length)}[`);
    for (const item of value as readonly unknown[]) feed(hash, item);
    return void hash.update("];");
  }
  if (value instanceof Map) {
    hash.update(`map:${String(value.size)}{`);
    for (const [key, item] of value as ReadonlyMap<unknown, unknown>) {
      feed(hash, key);
      feed(hash, item);
    }
    return void hash.update("};");
  }
  if (typeof value === "object") {
    const record = value as Readonly<Record<string, unknown>>;
    const keys = Object.keys(record).sort();
    hash.update(`object:${String(keys.length)}{`);
    for (const key of keys) {
      hash.update(`key:${key}=`);
      feed(hash, record[key]);
    }
    return void hash.update("};");
  }
  hash.update(`other:${typeof value};`);
}

/** SHA-256 over a value's full structure and every typed-array byte (key-order independent). */
export function deepDigest(value: unknown): string {
  const hash = createHash("sha256");
  feed(hash, value);
  return hash.digest("hex");
}

/** Identity material rendered as text (Maps and Sets expanded) so a version marker hiding anywhere inside it is found. */
function materialText(value: unknown): string {
  return JSON.stringify(value, (_key, item: unknown) => (item instanceof Map ? [...(item as ReadonlyMap<unknown, unknown>).entries()] : item instanceof Set ? [...(item as ReadonlySet<unknown>)] : item));
}

// ---------------------------------------------------------------------------
// recipe plumbing (the C policy-mechanics numbers; none is a product value)
// ---------------------------------------------------------------------------

function gatePolicyFor(profile: EGateProfile, attributes: { readonly normal: boolean; readonly texcoord: boolean }, referenceViewCount: number): PolicyMechanicsGatePolicy {
  if (profile === "LOOSE") return buildPolicyMechanicsGatePolicy({ attributeQuantizationRequested: attributes, referenceViewCount, limitProfile: "LOOSE" });
  if (profile === "STRICT_REVIEW") return buildPolicyMechanicsGatePolicy({ attributeQuantizationRequested: attributes, referenceViewCount, limitProfile: "STRICT" });
  const onViolation = profile === "STRICT_BLOCKING" ? "BLOCKED" : "WARN";
  const tier = { protectUvSeams: true, referenceViewCount, thinPartPolicyPresent: true, attributeQuantizationRequested: attributes };
  const constraints: geometry.FullCoverageConstraintValues = {};
  for (const kind of geometry.findRequiredGateCoverageKinds(tier)) constraints[kind] = { limit: testOnlyGateConstraint(kind, "STRICT").limit, onViolation };
  const outcome = geometry.buildFullCoverageGatePolicy({ tier, constraints, incompleteEvidenceAction: "REVIEW_REQUIRED" });
  if (outcome.kind !== "BUILT") throw new HarnessSetupError(`E full-coverage gate policy did not build: ${outcome.code}: ${outcome.reason}`);
  return { gatePolicy: JSON.parse(JSON.stringify(outcome.gatePolicy)) as PolicyMechanicsGatePolicy["gatePolicy"], requiredKinds: outcome.requiredKinds, limitProfile: "STRICT" };
}

type ExactResolution = intake.GeometryExactPreparationResolutionOutcome;
type ResolvedExact = Extract<ExactResolution, { readonly kind: "RESOLVED" }>;
type PreparationPayload = Parameters<typeof intake.startGeometryPreparationJob>[0]["payload"];

function targetsOf(resolution: ResolvedExact): readonly [number, number, number] | undefined {
  const targets = LADDER_TIER_SLOTS.map((tier): number | undefined => {
    const record = resolution.recordsByTier[tier];
    return record.resolved.kind === "TARGET_TRIANGLE_COUNT" ? record.resolved.targetTriangleCount : undefined;
  });
  const [first, second, third] = targets;
  return first === undefined || second === undefined || third === undefined ? undefined : [first, second, third];
}

const allNoReduction = (resolution: ResolvedExact): boolean => LADDER_TIER_SLOTS.every((tier) => resolution.recordsByTier[tier].resolved.kind === "NO_REDUCTION_NEEDED");

function admissionFor(sourceBytes: number, preparedTriangleCount: number): intake.GeometryAdmissionDecision | undefined {
  const bounds = intake.resolveGeometryAdmissionBoundsFromCatalog(geometry.GEOMETRY_POLICY_CATALOG_V1);
  if (bounds.kind !== "RESOLVED") return undefined;
  return intake.evaluateGeometryAdmission({ sourceBytes, primitiveTriangleCounts: [preparedTriangleCount] }, bounds.bounds);
}

// ---------------------------------------------------------------------------
// the corpus run
// ---------------------------------------------------------------------------

const HOSTILE_STATUSES: readonly string[] = ["BLOCKED", "UNSAFE_TO_AUTO_TRANSLATE", "REVIEW_REQUIRED"];

interface LadderRunInput {
  readonly assetId: string;
  readonly variant: string;
  readonly gateProfile: string;
  readonly attributes: { readonly normal: boolean; readonly texcoord: boolean };
  readonly resolution: ResolvedExact;
  /** `undefined` = no job was dispatched (every tier resolved NO_REDUCTION_NEEDED with no transform requested). */
  readonly execution: Awaited<ReturnType<typeof runLadder>> | undefined;
  readonly positionRequested: boolean;
  readonly scaleRiskEvidence: geometry.GeometryMeshLocalPrecisionScaleEvidence | undefined;
  readonly admission: intake.GeometryAdmissionDecision | undefined;
  /** The `LogicalOutputIdentity` the pipeline BOUND to each tier's final output (read from the assembled ladder, independent of the adapter); `undefined` when nothing was dispatched. */
  readonly boundFinalIdentityByTier: Readonly<Record<geometry.CandidateLadderTier, string>> | undefined;
}

/** The identity the pipeline bound to a tier's FINAL output: the Stage-40 tier intent's identity when the tier has a precision binding, else the tier's own ladder-intent identity. */
function boundFinalIdentities(assembled: { readonly ladder: geometry.CandidateLadderAssembly; readonly bindings: Readonly<Record<geometry.CandidateLadderTier, intake.GeometryPrecisionRecipeBinding>> }): Readonly<Record<geometry.CandidateLadderTier, string>> {
  const identityOf = (tier: geometry.CandidateLadderTier): string => {
    const binding = assembled.bindings[tier];
    if (binding.kind === "REQUESTED") return binding.intent.logicalOutputIdentity;
    const intent = assembled.ladder.tiers.find((entry) => entry.tier === tier);
    if (intent === undefined) throw new HarnessSetupError(`no ladder intent for tier ${tier}`);
    return intent.logicalOutputIdentity;
  };
  return { Conservative: identityOf("Conservative"), Balanced: identityOf("Balanced"), Aggressive: identityOf("Aggressive") };
}

const INTENTS: readonly geometry.GeometrySelectionIntent[] = [
  { kind: "PREFER_PRESERVATION" },
  { kind: "PREFER_ECONOMY" },
  { kind: "EXACT_TIER", requestedTier: "Conservative" },
  { kind: "EXACT_TIER", requestedTier: "Balanced" },
  { kind: "EXACT_TIER", requestedTier: "Aggressive" },
];
const intentKey = (intent: geometry.GeometrySelectionIntent): string => (intent.kind === "EXACT_TIER" ? `EXACT_TIER:${intent.requestedTier}` : intent.kind);

function assessLadder(input: LadderRunInput): { readonly rows: readonly ECorpusRow[]; readonly summary: ECorpusLadderSummary; readonly suggestionsOnlyEligible: boolean } {
  const quantization = { position: input.positionRequested, normal: input.attributes.normal, texcoord: input.attributes.texcoord };
  const required = geometry.findRequiredGateCoverageKinds({ attributeQuantizationRequested: input.attributes });
  const slots = LADDER_TIER_SLOTS.map((tier) => {
    const result = input.execution?.result.tiers.find((entry) => entry.tier === tier);
    const slot: intake.GeometryCandidateSlotInput = {
      record: input.resolution.recordsByTier[tier],
      quantization,
      run: result === undefined ? { kind: "NOT_DISPATCHED" } : intake.slotRunFromLadderTierResult(result),
      ...(input.admission === undefined ? {} : { admission: input.admission }),
      ...(input.scaleRiskEvidence === undefined ? {} : { scaleRiskEvidence: input.scaleRiskEvidence }),
    };
    return { tier, slot };
  });
  const assessed = intake.assessGeometryLadderDispositions({ precisionLevel: input.variant, slots });
  if (assessed.kind !== "ASSESSED") throw new HarnessSetupError(`${input.assetId}/${input.variant}/${input.gateProfile}: the ladder could not be assessed: ${assessed.code} at ${assessed.path}`);

  const rows: ECorpusRow[] = assessed.slots.map(({ tier, assessment }): ECorpusRow => {
    const result = input.execution?.result.tiers.find((entry) => entry.tier === tier);
    const outcome = result?.state === "RAN" && result.outcome.state === "CANDIDATE_OUTCOME" ? result.outcome : undefined;
    const preservation = outcome?.preservationEvaluation;
    const evaluated = preservation?.kind === "EVALUATED" ? preservation.evaluation : undefined;
    const rawGateStatus = evaluated?.overallStatus ?? null;
    const coverage = evaluated?.gateCoverage;
    const rawFactsProveBenign =
      rawGateStatus !== null && !HOSTILE_STATUSES.includes(rawGateStatus) && coverage !== undefined && required.every((kind) => coverage.configuredKinds.includes(kind)) && coverage.unmeasuredKinds.length === 0;
    const evaluation = assessment.evaluation;
    const reasons: readonly string[] = evaluation.reasonCodes;
    // A candidate exists iff the evaluator reported the tier's required coverage kinds (empty when no candidate was generated).
    const candidateExists = evaluation.requiredCoverageKinds.length > 0;
    const integrityStanding: EIntegrityStanding = !candidateExists ? "NOT_APPLICABLE" : reasons.includes("CANDIDATE_INTEGRITY_UNSATISFIED") ? "UNSATISFIED" : "SATISFIED";
    const catalogEvidenceStanding: ECatalogEvidenceStanding = !candidateExists
      ? "NOT_APPLICABLE"
      : reasons.includes("CATALOG_EVIDENCE_INSUFFICIENT")
        ? "INSUFFICIENT"
        : reasons.includes("CATALOG_NUMBER_REVIEW_REQUIRED")
          ? "REVIEW_REQUIRED"
          : evaluation.sourceEvidence.some((entry) => entry.source === "CATALOG_NUMBER")
            ? "SUFFICIENT"
            : "NOT_SUPPLIED";
    const scaleRiskStanding: EScaleRiskStanding = !candidateExists || !input.positionRequested ? "NOT_APPLICABLE" : reasons.includes("MESH_LOCAL_PRECISION_SCALE_REVIEW_REQUIRED") ? "REVIEW_REQUIRED" : "MEASURED_UNIT";
    const suggestionEligibility: ESuggestionEligibility = evaluation.disposition === "RECOMMENDABLE" ? "ELIGIBLE_CANDIDATE" : evaluation.disposition === "NO_REDUCTION_NEEDED" ? "ELIGIBLE_NO_REDUCTION" : "NOT_ELIGIBLE";
    return {
      assetId: input.assetId,
      variant: input.variant,
      gateProfile: input.gateProfile,
      tier,
      runState: result === undefined ? "NOT_DISPATCHED" : result.state === "RAN" ? `RAN:${result.outcome.state}` : "NOT_RUN",
      finalTriangleCount: assessment.candidateTriangleCount,
      rawGateStatus,
      coverageComplete: evaluated === undefined ? null : evaluation.missingCoverageKinds.length === 0 && evaluation.unmeasuredCoverageKinds.length === 0,
      integrityStanding,
      catalogEvidenceStanding,
      scaleRiskStanding,
      disposition: evaluation.disposition,
      reasonCodes: [...evaluation.reasonCodes],
      suggestionEligibility,
      warningCodes: [...evaluation.warningCodes],
      requiredCoverageKinds: evaluation.requiredCoverageKinds.length,
      unmeasuredCoverageKinds: evaluation.unmeasuredCoverageKinds.length,
      missingCoverageKinds: evaluation.missingCoverageKinds.length,
      rawFactsProveBenign,
    };
  });

  const suggestions: Record<string, string> = {};
  let suggestionsOnlyEligible = true;
  for (const intent of INTENTS) {
    const outcome = intake.suggestFromAssessedGeometryLadder(assessed, intent);
    suggestions[intentKey(intent)] = suggestionText(outcome);
    if (outcome.kind === "SUGGESTED_CANDIDATE") {
      // The named slot must be RECOMMENDABLE by its OWN disposition, and the referenced identity must be the one the pipeline BOUND to that tier's output.
      const named = assessed.slots.find((entry) => entry.tier === outcome.tier);
      const bound = input.boundFinalIdentityByTier?.[outcome.tier];
      if (named === undefined || named.assessment.evaluation.disposition !== "RECOMMENDABLE") suggestionsOnlyEligible = false;
      if (bound === undefined || bound !== outcome.candidateLogicalOutputIdentity) suggestionsOnlyEligible = false;
    } else if (outcome.kind === "SUGGESTED_NO_REDUCTION") {
      const named = assessed.slots.find((entry) => entry.tier === outcome.tier);
      if (named === undefined || named.assessment.evaluation.disposition !== "NO_REDUCTION_NEEDED") suggestionsOnlyEligible = false;
    } else if (outcome.kind === "INVALID_INPUT") {
      suggestionsOnlyEligible = false;
    }
  }
  const dispositionsByTier: Record<string, string> = {};
  for (const entry of assessed.slots) dispositionsByTier[entry.tier] = entry.assessment.evaluation.disposition;
  return { rows, summary: { assetId: input.assetId, variant: input.variant, gateProfile: input.gateProfile, precisionLabel: assessed.precisionLevel, dispositionsByTier, suggestions }, suggestionsOnlyEligible };
}

/**
 * Runs the corpus. Sequential; every ladder goes through the real worker. A ladder the harness cannot assess is a HARNESS failure (thrown), never a silently
 * omitted row; an asset the C recipe builder cannot express (mixed DF-1 resolutions) is recorded in `skipped` with its structured reason.
 */
export async function runECorpus(ctx: MeasureContext, options: ECorpusOptions, log: (line: string) => void = (): void => undefined): Promise<ECorpusBlock> {
  const rows: ECorpusRow[] = [];
  const ladders: ECorpusLadderSummary[] = [];
  const skipped: { assetId: string; reason: string }[] = [];
  const identityMaterial: { label: string; text: string }[] = [];
  let sourceUnchanged = true;
  let suggestionsOnlyEligible = true;

  for (const assetId of options.assetIds) {
    const asset = buildCorpusAsset(findCorpusEntry(assetId));
    const target = asset.entry.targets[0];
    if (target === undefined) throw new HarnessSetupError(`corpus entry ${assetId} has no target`);
    const digestBefore = sourceDigest(asset.source);
    log(`E inspect ${assetId}`);
    const tc = await buildTargetContext(ctx, asset, target);
    const mode: EligibilityMode = tc.inspection.eligibilityStatus === "ELIGIBLE" ? "HONEST" : "HARNESS_ASSERTED_ELIGIBLE";
    const budgets = policyMechanicsBudgets(asset.source.counts);
    const eligibility = eligibilityFor(tc, mode);
    const preparationPayload: PreparationPayload = {
      format: "gltf",
      gltfJson: asset.source.gltfJson,
      resourceMap: asset.source.resourceMap,
      primitiveLocator: { meshIndex: target.meshIndex, primitiveIndex: target.primitiveIndex },
      identity: tc.identity,
      maxTriangleCountForDeepAnalysis: budgets.deepAnalysis.maxTriangleCountForDeepTopologyAnalysis,
      applyAutoSafeRepairs: true,
      ...(eligibility === undefined ? {} : { translationEligibility: eligibility }),
    };
    const resolve = (policy: geometry.GeometryTargetResolutionPolicy): Promise<ExactResolution> =>
      intake.resolveGeometryTargetsFromExactPreparation({ runner: ctx.runner, preparationPayload, role: POLICY_MECHANICS_ROLE, relevance: POLICY_MECHANICS_RELEVANCE, policy, timeoutMs: budgets.timeoutMsPerJob });
    const sourceBytes = Object.values(asset.source.resourceMap).reduce((sum, bytes) => sum + bytes.byteLength, 0) + gltfRootBytes(asset.source.gltfJson).byteLength;
    const rig = buildPolicyMechanicsRig({ bounds: { min: tc.bounds.min, max: tc.bounds.max }, relevance: POLICY_MECHANICS_RELEVANCE, budgets });

    const noReduction = await resolve(POLICY_MECHANICS_NO_REDUCTION_POLICY);
    if (noReduction.kind === "RESOLVED" && allNoReduction(noReduction)) {
      // DF-1 says no reduction is needed on every tier and no transform is requested: nothing is dispatched.
      const assessedRun: LadderRunInput = {
        assetId, variant: NO_REDUCTION_VARIANT, gateProfile: NOT_APPLICABLE_PROFILE, attributes: { normal: false, texcoord: false }, resolution: noReduction,
        execution: undefined, positionRequested: false, scaleRiskEvidence: undefined, admission: admissionFor(sourceBytes, noReduction.basis.preparedTriangleCount), boundFinalIdentityByTier: undefined,
      };
      const assessed = assessLadder(assessedRun);
      rows.push(...assessed.rows);
      ladders.push(assessed.summary);
      suggestionsOnlyEligible &&= assessed.suggestionsOnlyEligible;
    } else if (noReduction.kind !== "RESOLVED") {
      skipped.push({ assetId: `${assetId} (no-reduction policy)`, reason: `DF1_${noReduction.kind}` });
    }

    const retention = await resolve(POLICY_MECHANICS_RETENTION_POLICY);
    if (retention.kind !== "RESOLVED") {
      skipped.push({ assetId, reason: `DF1_${retention.kind}` });
      sourceUnchanged &&= sourceDigest(asset.source) === digestBefore;
      continue;
    }
    const targets = targetsOf(retention);
    if (targets === undefined) {
      skipped.push({ assetId, reason: "DF1_NOT_EVERY_TIER_HAS_AN_ABSOLUTE_TARGET" });
      sourceUnchanged &&= sourceDigest(asset.source) === digestBefore;
      continue;
    }
    const hasAttributes = tc.attributes.includes("NORMAL") && tc.attributes.includes("TEXCOORD_0");
    const admission = admissionFor(sourceBytes, retention.basis.preparedTriangleCount);

    for (const variant of options.variants) {
      if (variant === "POSITION_STEP_ATTRIBUTES" && !hasAttributes) {
        skipped.push({ assetId: `${assetId} (${variant})`, reason: "SOURCE_LACKS_NORMAL_AND_TEXCOORD_0" });
        continue;
      }
      const attributes = variant === "POSITION_STEP_ATTRIBUTES" ? { normal: true, texcoord: true } : { normal: false, texcoord: false };
      const positionRequested = variant !== "TOPOLOGY_ONLY";
      const precisionStep = positionRequested ? Number((tc.bounds.diagonal * POLICY_MECHANICS_POSITION_STEP_DIAGONAL_FRACTION).toPrecision(9)) : undefined;
      const scaleRiskEvidence = positionRequested && precisionStep !== undefined
        ? geometry.buildMeshLocalPrecisionScaleEvidence({ position: { policy: "QUANTIZE", step: precisionStep }, occurrences: [{ occurrenceId: "occ:0", localMatrix: IDENTITY_MATRIX, worldMatrix: IDENTITY_MATRIX }] })
        : undefined;
      for (const profile of options.gateProfiles) {
        log(`E ladder ${assetId}/${variant}/${profile}`);
        const gate = gatePolicyFor(profile, attributes, rig.views.length);
        const tiers = buildPolicyMechanicsTierRequests({ targets, rig, gate, attributes, ...(precisionStep === undefined ? {} : { precisionStep }) });
        const assembled = assembleHarnessLadder({ source: tc.sgInput, runId: `${ctx.runId}-e-${VARIANT_CODES[variant]}-${PROFILE_CODES[profile]}`, target, tiers, toolchain: ctx.toolchain });
        const eligibilityForRun = eligibility === undefined ? undefined : { identity: assembled.identity, eligibility: eligibility.eligibility };
        const execution = await runLadder({
          runner: ctx.runner, source: asset.source, target, assembled, eligibility: eligibilityForRun, budgets, options: { applyToDocument: false },
          expectedPreparedBasis: retention.expectedPreparedBasis,
        });
        const outcomesBefore = deepDigest(execution.result);
        const assessed = assessLadder({
          assetId, variant, gateProfile: profile, attributes, resolution: retention, execution, positionRequested, scaleRiskEvidence, admission, boundFinalIdentityByTier: boundFinalIdentities(assembled),
        });
        sourceUnchanged &&= deepDigest(execution.result) === outcomesBefore;
        rows.push(...assessed.rows);
        ladders.push(assessed.summary);
        suggestionsOnlyEligible &&= assessed.suggestionsOnlyEligible;
        identityMaterial.push({ label: `${assetId}/${variant}/${profile}/ladder`, text: materialText(assembled.ladder) }, { label: `${assetId}/${variant}/${profile}/toolchain`, text: materialText(assembled.toolchain.manifest) });
      }
    }
    sourceUnchanged &&= sourceDigest(asset.source) === digestBefore;
  }

  const byDisposition: Record<string, number> = {};
  for (const value of geometry.GEOMETRY_CANDIDATE_DISPOSITIONS) byDisposition[value] = 0;
  let damagingRecommendable = 0;
  let benignRecommendable = 0;
  for (const row of rows) {
    byDisposition[row.disposition] = (byDisposition[row.disposition] ?? 0) + 1;
    if (row.disposition === "RECOMMENDABLE") {
      if (row.rawFactsProveBenign && row.finalTriangleCount !== null) benignRecommendable += 1;
      else damagingRecommendable += 1;
    }
  }
  return {
    corpusVersion: E_CORPUS_VERSION,
    assetIds: [...options.assetIds],
    rows,
    counts: { ladders: ladders.length, slots: rows.length, byDisposition, damagingRecommendableCount: damagingRecommendable, benignRecommendableCount: benignRecommendable },
    ladders,
    skipped,
    suggestionsOnlyNameEligibleSlots: suggestionsOnlyEligible,
    sourceUnchangedByAssessment: sourceUnchanged,
    identityMarkersFound: findMarkersInIdentityMaterial(identityMaterial),
  };
}
