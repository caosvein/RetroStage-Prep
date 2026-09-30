/**
 * RSP-6G-B completeness evidence (`geometry:completeness`, CLI `--completeness`).
 *
 * A SEPARATE, additive measurement beside RSP-6G-A's M1-M9: it exercises the two
 * things RSP-6G-B adds -- B1 asset-safe cleanup and B2 static NORMAL/TEXCOORD
 * value quantization -- through the SAME built production job/worker path the rest
 * of the harness uses (real `node:worker_threads` workers behind
 * `startCandidateLadderJob`; nothing mocked, nothing re-implemented, no
 * production behavior changed). It does NOT touch the RSP-6G-A report schema,
 * the corpus manifest or the test-only grid: those keep their versions and
 * their recorded logical digests.
 *
 * Four kinds of case:
 *
 *   B2_VALUES            attribute quantization evidence at a TEST-ONLY grid of
 *                        absolute normal levels / UV steps on eligible L0/L1
 *                        assets: changed-vertex counts, NORMAL angular deviation,
 *                        UV displacement, introduced UV-degenerate triangles,
 *                        tangent repair outcome, and whether the tier reached
 *                        CANDIDATE_READY.
 *   B2_STORAGE_BOUNDARY  the M8 boundary: a request against normalized-integer
 *                        NORMAL/TEXCOORD storage must FAIL CLOSED (never be
 *                        rewritten) while the float32 control succeeds.
 *   B2_BLOCKED_CLASS     the skinned/morph boundary: the honest path never
 *                        reaches Stage 40 or the attribute stage; under the
 *                        harness-only asserted-eligibility probe the attribute
 *                        stage still never generates for these classes.
 *   B1_CLEANUP           cleanup yield and proof evidence on derived sources
 *                        (exact-duplicate GEOMETRY accessors RETAINED by the
 *                        downstream-mutation aliasing hazard, exact-duplicate
 *                        IMAGES deduplicated AUTO_SAFE, an unreferenced material,
 *                        an opaque-extension block, a nothing-to-remove control)
 *                        and the B1+B2 chain on the duplicate-image source.
 *
 * EVIDENCE ONLY: every number is a TEST-ONLY value (see
 * `COMPLETENESS_TEST_ONLY_STATEMENT`); nothing here is a product default, tier or
 * recommendation, and preservation evaluation does NOT measure quantized
 * attributes.
 */
import { roundDerived, sha256OfCanonicalJson, sha256OfTypedArray } from "./canonical-json.ts";
import { buildCorpusAsset, findCorpusEntry, sharedAccessorsSourceSpec, type BuiltCorpusAsset } from "./corpus.ts";
import type { EligibilityMode } from "./evidence.ts";
import { buildSource, cloneSource, NORMAL_MAP_URI, sourceDigest } from "./gltf-source.ts";
import { retentionToTarget } from "./grid.ts";
import { COMPLETENESS_EVIDENCE_VERSION, COMPLETENESS_TEST_ONLY_STATEMENT, LOGICAL_ROUNDING_DECIMALS } from "./harness-version.ts";
import { runLadder, type LadderExecution } from "./jobs.ts";
import { assertedEligibility, buildTargetContext, type MeasureContext, type TargetContext } from "./measure-asset.ts";
import { assembleHarnessLadder, LADDER_TIER_SLOTS, type AttributeRequest, type PrimitiveTarget, type TierRequest } from "./recipes.ts";
import type { geometry, intake } from "./built-packages.ts";

const round = (value: number): number => roundDerived(value, LOGICAL_ROUNDING_DECIMALS);

// ---------------------------------------------------------------------------
// TEST-ONLY completeness grid (never a product number)
// ---------------------------------------------------------------------------

/** Constant run id embedded in every completeness recipe id, so two runs are comparable. */
export const COMPLETENESS_RUN_ID = "rsp6gb" as const;

export const COMPLETENESS_GRID = {
  /** Per ladder slot (Conservative, Balanced, Aggressive): absolute octahedral normal levels. */
  normalLevels: [256, 32, 8],
  /** Per ladder slot: absolute UV grid step in UV units. */
  texcoordSteps: [1 / 1024, 1 / 64, 1 / 8],
  /** Triangle-count retention per slot (the simplifier still runs first; topology is not the subject here). */
  retention: [0.75, 0.5, 0.25],
} as const;

/** Fixed corpus assets (all `smoke` profile) the value evidence is taken from. */
export const COMPLETENESS_VALUE_ASSETS: readonly string[] = ["L0-lowpoly-sphere-64", "L0-normalmap-tangents-sphere", "L0-shared-accessors-two-meshes", "L1-sphere-welded-1k"];

/** The M8 storage variants the boundary case audits (the float32 control plus every normalized-integer variant). */
export const COMPLETENESS_STORAGE_ASSETS: readonly string[] = [
  "L0-storage-normal-float32",
  "L0-storage-normal-snorm8",
  "L0-storage-normal-snorm16",
  "L0-storage-uv0-unorm8",
  "L0-storage-uv0-unorm16",
  "L0-storage-uv0-snorm16",
  "L0-storage-uv1-unorm16",
];

export const COMPLETENESS_BLOCKED_ASSETS: readonly string[] = ["L0-skinned-sphere", "L0-morph-sphere"];

export const COMPLETENESS_STORAGE_CONTROL_ID = "L0-storage-normal-float32" as const;

// ---------------------------------------------------------------------------
// Logical evidence shapes
// ---------------------------------------------------------------------------

export type CompletenessCaseKind = "B2_VALUES" | "B2_STORAGE_BOUNDARY" | "B2_BLOCKED_CLASS" | "B1_CLEANUP";

export interface NormalEvidence {
  readonly levels: number;
  readonly inputVertexCount: number;
  readonly changedVertexCount: number;
  readonly unchangedVertexCount: number;
  readonly maxAngularDeviationRadians: number;
  readonly meanAngularDeviationRadians: number;
  readonly zeroNormalCount: number;
  readonly valuesSha256: string;
}

export interface TexcoordEvidence {
  readonly set: number;
  readonly step: number;
  readonly inputVertexCount: number;
  readonly changedVertexCount: number;
  readonly changedCoordinateCount: number;
  readonly maxUvDisplacement: number;
  readonly meanUvDisplacement: number;
  readonly triangleCount: number;
  readonly sourceUvDegenerateTriangleCount: number;
  readonly introducedUvDegenerateTriangleCount: number;
  readonly valuesSha256: string;
}

export interface AttributeEvidence {
  /** The attribute outcome kind exactly as the production worker reported it (`GENERATED`, `ATTRIBUTE_STORAGE_NOT_FLOAT32`, ...). */
  readonly kind: string;
  readonly semantic: string | null;
  readonly category: string | null;
  readonly reason: string | null;
  readonly normal: NormalEvidence | null;
  readonly texcoordSets: readonly TexcoordEvidence[];
}

export interface CleanupClassEvidence {
  readonly resourceClass: string;
  readonly sourceCount: number;
  readonly plannedPruneCount: number;
  readonly plannedDedupDropCount: number;
  readonly reportOnlyCount: number;
  readonly notProvenSafeCount: number;
  readonly plannedAfterCount: number;
}

export interface CleanupEvidence {
  readonly outcome: string;
  readonly implementationVersion: string;
  readonly appliedRemovalCount: number;
  readonly appliedRemovedPayloadBytes: number;
  readonly secondPassPlannedRemovalCount: number;
  readonly countsBefore: Readonly<Record<string, number>>;
  readonly countsAfter: Readonly<Record<string, number>>;
  readonly opaqueExtensionBlocked: boolean;
  readonly unregisteredExtensionNames: readonly string[];
  /** Accessors retained as NOT_PROVEN_SAFE / DOWNSTREAM_MUTATION_ALIASING_HAZARD (a primitive-attribute, index or morph-target owner: B1 never creates new sharing for them). */
  readonly hazardRetainedAccessorCount: number;
  /** Classes with at least one source entity, in the production class order. */
  readonly classes: readonly CleanupClassEvidence[];
  /** Digest of the whole evidence object: equal across tiers proves the cleanup is a pure function of the source. */
  readonly evidenceSha256: string;
}

export interface CompletenessTierLogical {
  readonly tier: string;
  readonly runState: "RAN" | "NOT_RUN";
  readonly jobState: string;
  readonly candidateKind: string;
  /** Job-level failure detail (`failureCode`/`reason`) when the job did not produce a candidate outcome. */
  readonly jobReason: string | null;
  readonly precisionKind: string | null;
  readonly attribute: AttributeEvidence | null;
  readonly tangentRepairKind: string | null;
  /** True iff the host observed the worker's `CANDIDATE_READY` progress event for this tier. */
  readonly reachedCandidateReady: boolean;
  readonly cleanup: CleanupEvidence | null;
}

export interface CompletenessCaseLogical {
  readonly caseId: string;
  readonly kind: CompletenessCaseKind;
  readonly assetId: string;
  readonly target: PrimitiveTarget;
  readonly sourceSha256: string;
  /** Recomputed from the LIVE source objects after measurement: must equal `sourceSha256` (source immutability). */
  readonly sourceSha256AfterMeasurement: string;
  readonly attributeSemantics: readonly string[];
  readonly honestEligibility: string;
  readonly eligibilityMode: EligibilityMode;
  /** Human-readable summary of what this case requested per tier. */
  readonly request: readonly string[];
  readonly tiers: readonly CompletenessTierLogical[];
}

export interface CompletenessSummary {
  readonly caseCount: number;
  readonly countsByKind: Readonly<Record<string, number>>;
  /** Every case: source bytes/JSON identical before and after (never mutated by any B1/B2 step). */
  readonly allSourcesUnchanged: boolean;
  /** B2_VALUES: at least one tier reached the attribute stage (position half GENERATED), and EVERY tier that did produced a GENERATED attribute outcome. */
  readonly valueCasesAttributeGeneratedWheneverStageReached: boolean;
  /**
   * B2_VALUES: every tier with a GENERATED attribute outcome reached CANDIDATE_READY, except where the pre-existing RSP-6F-D tangent boundary
   * `VERTEX_DOMAIN_SPLIT_REQUIRED` applies (vertex splitting is out of scope; the legacy position-only families report the same boundary on the same asset).
   */
  readonly valueCasesReadyUnlessTangentSplitRequired: boolean;
  /** B2_VALUES: how many tiers reached the attribute stage (a non-vacuity count for the two invariants above). */
  readonly valueTiersThatReachedAttributeStage: number;
  /** B2_STORAGE_BOUNDARY: no case on a normalized-integer variant ever produced a GENERATED attribute outcome (never rewritten). */
  readonly normalizedIntegerStorageNeverGenerated: boolean;
  /** B2_STORAGE_BOUNDARY: the float32 control produced GENERATED on the honest path. */
  readonly float32ControlGenerated: boolean;
  /** B2_BLOCKED_CLASS: HONEST-path tiers reached neither Stage 40 nor the attribute stage. */
  readonly blockedHonestPathNeverReachedAttributeStage: boolean;
  /** B2_BLOCKED_CLASS: under the asserted probe, no tier ever GENERATED attributes for a skinned/morph primitive. */
  readonly blockedClassesNeverGeneratedAttributes: boolean;
  /** B1_CLEANUP: within each case, every tier's cleanup evidence is identical. */
  readonly cleanupEvidenceIdenticalAcrossTiers: boolean;
  /** B1_CLEANUP: every case's idempotence proof holds (a second plan over the cleaned Document removes nothing). */
  readonly cleanupSecondPassAlwaysEmpty: boolean;
  /** B1_CLEANUP: no accessor was EVER merged on any case (every harness accessor is primitive-owned, i.e. downstream-mutable geometry). */
  readonly cleanupNeverMergedGeometryAccessors: boolean;
  /** B1_CLEANUP: at least one case retained byte-identical geometry accessors by the aliasing hazard (a non-vacuity count for the invariant above). */
  readonly cleanupHazardRetentionObserved: boolean;
  /** B1_CLEANUP: at least one case genuinely deduplicated images AUTO_SAFE (the positive B1 dedup is retained). */
  readonly cleanupImageDedupObserved: boolean;
}

export interface CompletenessLogical {
  readonly evidenceVersion: typeof COMPLETENESS_EVIDENCE_VERSION;
  readonly statement: typeof COMPLETENESS_TEST_ONLY_STATEMENT;
  readonly harnessToolchainIdentity: string;
  readonly grid: typeof COMPLETENESS_GRID;
  readonly summary: CompletenessSummary;
  readonly cases: readonly CompletenessCaseLogical[];
}

// ---------------------------------------------------------------------------
// Extraction from the raw ladder result
// ---------------------------------------------------------------------------

function attributeEvidence(outcome: intake.GeometryAttributeWorkerOutcome): AttributeEvidence {
  if (outcome.kind === "GENERATED") {
    const { candidate } = outcome;
    const normal = candidate.normal;
    return {
      kind: "GENERATED",
      semantic: null,
      category: null,
      reason: null,
      normal:
        normal === undefined
          ? null
          : {
              levels: normal.metrics.levels,
              inputVertexCount: normal.metrics.inputVertexCount,
              changedVertexCount: normal.metrics.changedVertexCount,
              unchangedVertexCount: normal.metrics.unchangedVertexCount,
              maxAngularDeviationRadians: round(normal.metrics.maxAngularDeviationRadians),
              meanAngularDeviationRadians: round(normal.metrics.meanAngularDeviationRadians),
              zeroNormalCount: normal.metrics.zeroNormalCount,
              valuesSha256: sha256OfTypedArray(normal.values),
            },
      texcoordSets: candidate.texcoordSets.map((entry) => ({
        set: entry.set,
        step: entry.metrics.step,
        inputVertexCount: entry.metrics.inputVertexCount,
        changedVertexCount: entry.metrics.changedVertexCount,
        changedCoordinateCount: entry.metrics.changedCoordinateCount,
        maxUvDisplacement: round(entry.metrics.maxUvDisplacement),
        meanUvDisplacement: round(entry.metrics.meanUvDisplacement),
        triangleCount: entry.metrics.triangleCount,
        sourceUvDegenerateTriangleCount: entry.metrics.sourceUvDegenerateTriangleCount,
        introducedUvDegenerateTriangleCount: entry.metrics.introducedUvDegenerateTriangleCount,
        valuesSha256: sha256OfTypedArray(entry.values),
      })),
    };
  }
  return {
    kind: outcome.kind,
    semantic: "semantic" in outcome ? outcome.semantic : null,
    category: "category" in outcome ? outcome.category : null,
    reason: "reason" in outcome ? outcome.reason : null,
    normal: null,
    texcoordSets: [],
  };
}

function cleanupEvidence(evidence: geometry.AssetSafeCleanupEvidence): CleanupEvidence {
  const counts = (source: geometry.AssetSafeCleanupCounts): Record<string, number> => Object.fromEntries(Object.entries(source).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)));
  const classes: CleanupClassEvidence[] = evidence.plan.classSummaries
    .filter((summary) => summary.sourceCount > 0)
    .map((summary) => ({
      resourceClass: summary.resourceClass,
      sourceCount: summary.sourceCount,
      plannedPruneCount: summary.plannedPruneCount,
      plannedDedupDropCount: summary.plannedDedupDropCount,
      reportOnlyCount: summary.reportOnlyCount,
      notProvenSafeCount: summary.notProvenSafeCount,
      plannedAfterCount: summary.plannedAfterCount,
    }));
  return {
    outcome: evidence.outcome,
    implementationVersion: evidence.implementationVersion,
    appliedRemovalCount: evidence.appliedRemovalCount,
    appliedRemovedPayloadBytes: evidence.appliedRemovedPayloadBytes,
    secondPassPlannedRemovalCount: evidence.secondPassPlannedRemovalCount,
    countsBefore: counts(evidence.countsBefore),
    countsAfter: counts(evidence.countsAfter),
    opaqueExtensionBlocked: evidence.plan.opaqueExtensionBlock.blocked,
    unregisteredExtensionNames: evidence.plan.opaqueExtensionBlock.unregisteredExtensionNames,
    hazardRetainedAccessorCount: evidence.plan.items.filter((item) => item.resourceClass === "ACCESSOR" && item.reasonCode === "DOWNSTREAM_MUTATION_ALIASING_HAZARD").length,
    classes,
    evidenceSha256: sha256OfCanonicalJson(evidence),
  };
}

function tierLogical(execution: LadderExecution, tier: string): CompletenessTierLogical {
  const reachedCandidateReady = execution.phaseEvents.some((event) => event.tier === tier && event.phase === "CANDIDATE_READY");
  const entry = execution.result.tiers.find((candidate) => candidate.tier === tier);
  const empty = { precisionKind: null, attribute: null, tangentRepairKind: null, cleanup: null } as const;
  if (entry === undefined || entry.state === "NOT_RUN") {
    return { tier, runState: "NOT_RUN", jobState: "NOT_RUN", candidateKind: "NOT_APPLICABLE", jobReason: entry === undefined ? "no tier result recorded" : entry.reason, reachedCandidateReady, ...empty };
  }
  const { outcome } = entry;
  if (outcome.state !== "CANDIDATE_OUTCOME") {
    const jobReason =
      outcome.state === "ASSET_SAFE_CLEANUP_FAILED"
        ? `${outcome.failureCode}: ${outcome.reason}`
        : outcome.state === "FAILED"
          ? outcome.failure.code
          : "reason" in outcome
            ? outcome.reason
            : outcome.state === "BLOCKED_MISSING_REQUIRED_EXTENSION"
              ? outcome.extensionName
              : null;
    return { tier, runState: "RAN", jobState: outcome.state, candidateKind: "NOT_APPLICABLE", jobReason, reachedCandidateReady, ...empty };
  }
  return {
    tier,
    runState: "RAN",
    jobState: outcome.state,
    candidateKind: outcome.candidateOutcome.kind,
    jobReason: null,
    precisionKind: outcome.geometryPrecisionOutcome === undefined ? null : outcome.geometryPrecisionOutcome.kind,
    attribute: outcome.geometryAttributeOutcome === undefined ? null : attributeEvidence(outcome.geometryAttributeOutcome),
    tangentRepairKind: outcome.tangentRepairOutcome === undefined ? null : outcome.tangentRepairOutcome.kind,
    reachedCandidateReady,
    cleanup: outcome.assetSafeCleanupEvidence === undefined ? null : cleanupEvidence(outcome.assetSafeCleanupEvidence),
  };
}

// ---------------------------------------------------------------------------
// Running one case
// ---------------------------------------------------------------------------

type TierTriple = readonly [TierRequest, TierRequest, TierRequest];

interface CaseInput {
  readonly caseId: string;
  readonly kind: CompletenessCaseKind;
  readonly asset: BuiltCorpusAsset;
  readonly target: PrimitiveTarget;
  /** Builds the three tier requests from the primitive's inspected triangle count. */
  readonly tiersFor: (baseTriangleCount: number) => TierTriple;
  readonly describe: (tiers: TierTriple) => readonly string[];
  /** The modes to run. `AUTO`: HONEST, plus the asserted probe only where HONEST is not ELIGIBLE. `HONEST_ONLY`/`BOTH` are explicit. */
  readonly modes: "AUTO" | "HONEST_ONLY" | "BOTH";
}

function describeTier(request: TierRequest): string {
  const parts: string[] = [`${request.tier}: target ${String(request.targetTriangleCount)} tris`];
  if (request.assetSafeCleanup !== undefined) parts.push("AssetSafeCleanup");
  if (request.attributes !== undefined) {
    const { normalLevels, texcoord } = request.attributes;
    if (normalLevels !== undefined) parts.push(`normal levels ${String(normalLevels)}`);
    if (texcoord !== undefined) parts.push(`texcoord step ${String(texcoord.step)} sets [${texcoord.sets.join(",")}]`);
  }
  return parts.join(", ");
}

function modesFor(input: CaseInput, tc: TargetContext): readonly EligibilityMode[] {
  const honestlyEligible = tc.inspection.eligibilityStatus === "ELIGIBLE";
  if (input.modes === "HONEST_ONLY") return ["HONEST"];
  if (input.modes === "BOTH") return ["HONEST", "HARNESS_ASSERTED_ELIGIBLE"];
  return honestlyEligible ? ["HONEST"] : ["HONEST", "HARNESS_ASSERTED_ELIGIBLE"];
}

async function runCase(ctx: MeasureContext, input: CaseInput): Promise<readonly CompletenessCaseLogical[]> {
  const { asset, target } = input;
  const tc = await buildTargetContext(ctx, asset, target);
  // Where inspection cannot report a count (e.g. a source that requires an extension the worker does not register), the generator's own count stands in; it is only a target-count basis for the TEST-ONLY retention fractions.
  const baseTriangleCount = tc.inspection.triangleCount ?? asset.source.counts.triangleCount;
  const tiers = input.tiersFor(baseTriangleCount);
  const cases: CompletenessCaseLogical[] = [];
  for (const mode of modesFor(input, tc)) {
    const assembled = assembleHarnessLadder({ source: tc.sgInput, runId: `${ctx.runId}-${input.caseId}`, target, tiers, toolchain: ctx.toolchain });
    const eligibility = mode === "HONEST" ? tc.honestEligibility : assertedEligibility(tc.identity);
    const eligibilityForRun = eligibility === undefined ? undefined : { identity: assembled.identity, eligibility: eligibility.eligibility };
    const execution = await runLadder({ runner: ctx.runner, source: asset.source, target, assembled, eligibility: eligibilityForRun, budgets: tc.budgets, options: { applyToDocument: false } });
    cases.push({
      caseId: mode === "HONEST" ? input.caseId : `${input.caseId}@asserted-eligibility`,
      kind: input.kind,
      assetId: asset.entry.id,
      target,
      sourceSha256: asset.digest,
      sourceSha256AfterMeasurement: sourceDigest(asset.source),
      attributeSemantics: tc.attributes,
      honestEligibility: tc.inspection.eligibilityStatus,
      eligibilityMode: mode,
      request: input.describe(tiers),
      tiers: LADDER_TIER_SLOTS.map((slot) => tierLogical(execution, slot)),
    });
  }
  return cases;
}

const targetKeyOf = (target: PrimitiveTarget): string => `m${String(target.meshIndex)}p${String(target.primitiveIndex)}`;

/** Three tiers whose simplification target follows the TEST-ONLY retention fractions; `extra` adds the B1/B2 requests per slot. */
function tiersWith(baseTriangleCount: number, extra: (slotIndex: number) => Partial<TierRequest>): TierTriple {
  const built = LADDER_TIER_SLOTS.map((tier, index): TierRequest => {
    const fraction = COMPLETENESS_GRID.retention[index];
    if (fraction === undefined) throw new RangeError(`no retention for slot ${String(index)}`);
    return { tier, targetTriangleCount: retentionToTarget(fraction, baseTriangleCount), targetError: 1, ...extra(index) };
  });
  const [first, second, third] = built;
  if (first === undefined || second === undefined || third === undefined) throw new RangeError("ladder needs exactly three tiers");
  return [first, second, third];
}

function attributeRequestFor(index: number, options: { readonly normal: boolean; readonly sets: readonly number[] }): AttributeRequest {
  const levels = COMPLETENESS_GRID.normalLevels[index];
  const step = COMPLETENESS_GRID.texcoordSteps[index];
  if (levels === undefined || step === undefined) throw new RangeError(`no attribute grid value for slot ${String(index)}`);
  return {
    ...(options.normal ? { normalLevels: levels } : {}),
    ...(options.sets.length > 0 ? { texcoord: { step, sets: options.sets } } : {}),
  };
}

// ---------------------------------------------------------------------------
// Derived B1 sources
// ---------------------------------------------------------------------------

function derivedAsset(base: BuiltCorpusAsset, id: string, mutate: (json: Record<string, unknown>) => void): BuiltCorpusAsset {
  const cloned = cloneSource(base.source);
  mutate(cloned.gltfJson);
  const source = { ...cloned, counts: base.source.counts };
  return { entry: { ...base.entry, id }, source, digest: sourceDigest(source) };
}

/**
 * The exact-duplicate-GEOMETRY-accessor source: each mesh owns an identical, separate copy of the accessors (`sharedAccessorsSourceSpec(false)`).
 * B1 must NOT merge them (RSP-6B mutates primitive attribute/index accessors in place, so a merge would create shared ownership one mesh's
 * preparation could corrupt in the other): this source is the hazard-RETENTION evidence. The second node's non-uniform scale is removed so
 * BOTH primitives are honestly eligible; nothing else about the source changes.
 */
function duplicatedAccessorsAsset(): BuiltCorpusAsset {
  const entry = findCorpusEntry("L0-shared-accessors-two-meshes");
  const built = buildSource(sharedAccessorsSourceSpec(false));
  const cloned = cloneSource(built);
  const nodes = cloned.gltfJson.nodes;
  if (!Array.isArray(nodes)) throw new RangeError("duplicate-accessor fixture has no nodes array");
  for (const node of nodes) {
    if (typeof node === "object" && node !== null) delete (node as Record<string, unknown>).scale;
  }
  const source = { ...cloned, counts: built.counts };
  return { entry: { ...entry, id: "B1-duplicate-accessors-two-meshes" }, source, digest: sourceDigest(source) };
}

/**
 * The exact-duplicate-IMAGE source (the positive B1 dedup): the low-poly sphere gains one material whose base-color and metallic-roughness
 * textures point at two image entries with the SAME uri (hence byte-identical encoded bytes, mimeType, name and extras). Images are read-only
 * downstream, so B1 may merge them AUTO_SAFE; the geometry is untouched.
 */
function duplicateImagesSphereAsset(sphere: BuiltCorpusAsset): BuiltCorpusAsset {
  const donor = buildCorpusAsset(findCorpusEntry("L0-normalmap-tangents-sphere")).source.resourceMap[NORMAL_MAP_URI];
  if (donor === undefined) throw new RangeError("the normal-map corpus asset has no image resource");
  const cloned = cloneSource(sphere.source);
  const json = cloned.gltfJson;
  const meshes = json.meshes;
  const firstMesh = Array.isArray(meshes) ? (meshes[0] as { primitives?: unknown } | undefined) : undefined;
  const firstPrimitive = Array.isArray(firstMesh?.primitives) ? (firstMesh.primitives[0] as Record<string, unknown> | undefined) : undefined;
  if (firstPrimitive === undefined) throw new RangeError("duplicate-image fixture: the base sphere has no primitive");
  firstPrimitive.material = 0;
  json.images = [
    { uri: NORMAL_MAP_URI, mimeType: "image/png" },
    { uri: NORMAL_MAP_URI, mimeType: "image/png" },
  ];
  json.textures = [{ source: 0 }, { source: 1 }];
  json.materials = [{ name: "duplicate-image-material", pbrMetallicRoughness: { baseColorTexture: { index: 0 }, metallicRoughnessTexture: { index: 1 } } }];
  const source = { gltfJson: json, resourceMap: { ...cloned.resourceMap, [NORMAL_MAP_URI]: new Uint8Array(donor) }, counts: sphere.source.counts };
  return { entry: { ...sphere.entry, id: "B1-duplicate-images-sphere" }, source, digest: sourceDigest(source) };
}

const OPAQUE_EXTENSION_NAME = "EXT_rsp6gb_opaque_probe";

// ---------------------------------------------------------------------------
// The measurement
// ---------------------------------------------------------------------------

function summarize(cases: readonly CompletenessCaseLogical[]): CompletenessSummary {
  const ofKind = (kind: CompletenessCaseKind): readonly CompletenessCaseLogical[] => cases.filter((entry) => entry.kind === kind);
  const tiersOf = (entries: readonly CompletenessCaseLogical[]): readonly CompletenessTierLogical[] => entries.flatMap((entry) => entry.tiers);
  const countsByKind: Record<string, number> = {};
  for (const entry of cases) countsByKind[entry.kind] = (countsByKind[entry.kind] ?? 0) + 1;

  const values = ofKind("B2_VALUES");
  const storage = ofKind("B2_STORAGE_BOUNDARY");
  const blocked = ofKind("B2_BLOCKED_CLASS");
  const cleanup = ofKind("B1_CLEANUP");

  const valueTiersAtStage = tiersOf(values).filter((tier) => tier.precisionKind === "GENERATED");
  const storageVariants = storage.filter((entry) => entry.assetId !== COMPLETENESS_STORAGE_CONTROL_ID);
  const control = storage.filter((entry) => entry.assetId === COMPLETENESS_STORAGE_CONTROL_ID && entry.eligibilityMode === "HONEST");
  const cleanupTierGroups = cleanup.map((entry) => entry.tiers.filter((tier) => tier.cleanup !== null));
  const cleanupTiers = cleanupTierGroups.flat();
  const classOf = (tier: CompletenessTierLogical, resourceClass: string): CleanupClassEvidence | undefined => tier.cleanup?.classes.find((entry) => entry.resourceClass === resourceClass);

  return {
    caseCount: cases.length,
    countsByKind: Object.fromEntries(Object.entries(countsByKind).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))),
    allSourcesUnchanged: cases.every((entry) => entry.sourceSha256 === entry.sourceSha256AfterMeasurement),
    valueCasesAttributeGeneratedWheneverStageReached: valueTiersAtStage.length > 0 && valueTiersAtStage.every((tier) => tier.attribute?.kind === "GENERATED"),
    valueCasesReadyUnlessTangentSplitRequired: valueTiersAtStage.length > 0 && valueTiersAtStage.every((tier) => tier.reachedCandidateReady || tier.tangentRepairKind === "VERTEX_DOMAIN_SPLIT_REQUIRED"),
    valueTiersThatReachedAttributeStage: valueTiersAtStage.length,
    normalizedIntegerStorageNeverGenerated: storageVariants.length > 0 && tiersOf(storageVariants).every((tier) => tier.attribute?.kind !== "GENERATED"),
    float32ControlGenerated: control.length > 0 && tiersOf(control).every((tier) => tier.attribute?.kind === "GENERATED"),
    blockedHonestPathNeverReachedAttributeStage: blocked.filter((entry) => entry.eligibilityMode === "HONEST").every((entry) => entry.tiers.every((tier) => tier.precisionKind === null && tier.attribute === null)),
    blockedClassesNeverGeneratedAttributes: blocked.length > 0 && tiersOf(blocked).every((tier) => tier.attribute?.kind !== "GENERATED"),
    cleanupEvidenceIdenticalAcrossTiers: cleanupTierGroups.length > 0 && cleanupTierGroups.every((group) => group.length > 0 && group.every((tier) => tier.cleanup?.evidenceSha256 === group[0]?.cleanup?.evidenceSha256)),
    cleanupSecondPassAlwaysEmpty: cleanupTierGroups.length > 0 && cleanupTierGroups.every((group) => group.length > 0 && group.every((tier) => tier.cleanup?.secondPassPlannedRemovalCount === 0)),
    cleanupNeverMergedGeometryAccessors: cleanupTiers.length > 0 && cleanupTiers.every((tier) => classOf(tier, "ACCESSOR")?.plannedDedupDropCount === 0 || classOf(tier, "ACCESSOR") === undefined),
    cleanupHazardRetentionObserved: cleanupTiers.some((tier) => (tier.cleanup?.hazardRetainedAccessorCount ?? 0) > 0),
    cleanupImageDedupObserved: cleanupTiers.some((tier) => tier.cleanup?.outcome === "APPLIED" && (classOf(tier, "IMAGE")?.plannedDedupDropCount ?? 0) > 0),
  };
}

export async function measureCompleteness(ctx: MeasureContext, log: (line: string) => void = (): void => undefined): Promise<CompletenessLogical> {
  const cases: CompletenessCaseLogical[] = [];
  const push = async (input: CaseInput): Promise<void> => {
    log(`B ${input.caseId}`);
    cases.push(...(await runCase(ctx, input)));
  };

  // ---- B2 value evidence on eligible float32 assets
  for (const id of COMPLETENESS_VALUE_ASSETS) {
    const asset = buildCorpusAsset(findCorpusEntry(id));
    for (const target of asset.entry.targets) {
      await push({
        caseId: `B2-values/${id}#${targetKeyOf(target)}`,
        kind: "B2_VALUES",
        asset,
        target,
        modes: "HONEST_ONLY",
        tiersFor: (base) => tiersWith(base, (index) => ({ attributes: attributeRequestFor(index, { normal: true, sets: [0] }) })),
        describe: (tiers) => tiers.map(describeTier),
      });
    }
  }

  // ---- B2 storage boundary (M8): normalized-integer storage must fail closed
  for (const id of COMPLETENESS_STORAGE_ASSETS) {
    const base = buildCorpusAsset(findCorpusEntry(id));
    const sets = id === "L0-storage-uv1-unorm16" ? [0, 1] : [0];
    for (const variant of ["EXTENSION_UNDECLARED", "KHR_MESH_QUANTIZATION_USED_AND_REQUIRED"] as const) {
      const asset =
        variant === "EXTENSION_UNDECLARED"
          ? base
          : derivedAsset(base, `${id}+khr-declared`, (json) => {
              json.extensionsUsed = ["KHR_mesh_quantization"];
              json.extensionsRequired = ["KHR_mesh_quantization"];
            });
      const target = base.entry.targets[0];
      if (target === undefined) continue;
      await push({
        caseId: `B2-storage/${asset.entry.id}`,
        kind: "B2_STORAGE_BOUNDARY",
        asset,
        target,
        // The KHR-declared variant is blocked at inspection by the worker's extension registry either way (M8 records it); an asserted-eligibility repeat adds nothing.
        modes: variant === "EXTENSION_UNDECLARED" ? "AUTO" : "HONEST_ONLY",
        tiersFor: (count) => tiersWith(count, (index) => ({ attributes: attributeRequestFor(index, { normal: true, sets }) })),
        describe: (tiers) => tiers.map(describeTier),
      });
    }
  }

  // ---- B2 blocked classes (skinned / morph)
  for (const id of COMPLETENESS_BLOCKED_ASSETS) {
    const asset = buildCorpusAsset(findCorpusEntry(id));
    const target = asset.entry.targets[0];
    if (target === undefined) continue;
    await push({
      caseId: `B2-blocked/${id}`,
      kind: "B2_BLOCKED_CLASS",
      asset,
      target,
      modes: "BOTH",
      tiersFor: (count) => tiersWith(count, (index) => ({ attributes: attributeRequestFor(index, { normal: true, sets: [0] }) })),
      describe: (tiers) => tiers.map(describeTier),
    });
  }

  // ---- B1 cleanup
  const sphere = buildCorpusAsset(findCorpusEntry("L0-lowpoly-sphere-64"));
  const duplicated = duplicatedAccessorsAsset();
  const duplicateImages = duplicateImagesSphereAsset(sphere);
  const cleanupOnly = (count: number): TierTriple => tiersWith(count, () => ({ assetSafeCleanup: true }));
  const cleanupCases: readonly { readonly caseId: string; readonly asset: BuiltCorpusAsset; readonly target: PrimitiveTarget }[] = [
    // Mesh 1 owns byte-identical copies of mesh 0's geometry accessors: cleanup RETAINS them (downstream-mutation aliasing hazard) and merges nothing.
    { caseId: "B1-cleanup/exact-duplicate-geometry-accessors-retained", asset: duplicated, target: { meshIndex: 1, primitiveIndex: 0 } },
    // The positive dedup: byte-identical images are merged AUTO_SAFE (read-only downstream).
    { caseId: "B1-cleanup/exact-duplicate-images", asset: duplicateImages, target: { meshIndex: 0, primitiveIndex: 0 } },
    {
      caseId: "B1-cleanup/unreferenced-material",
      asset: derivedAsset(sphere, "B1-unreferenced-material-sphere", (json) => {
        json.materials = [{ name: "unreferenced-material" }];
      }),
      target: { meshIndex: 0, primitiveIndex: 0 },
    },
    {
      caseId: "B1-cleanup/opaque-extension-blocks-material-prune",
      asset: derivedAsset(sphere, "B1-opaque-extension-sphere", (json) => {
        json.extensionsUsed = [OPAQUE_EXTENSION_NAME];
        json.materials = [{ name: "unreferenced-material-with-opaque-extension", extensions: { [OPAQUE_EXTENSION_NAME]: {} } }];
      }),
      target: { meshIndex: 0, primitiveIndex: 0 },
    },
    { caseId: "B1-cleanup/control-nothing-to-remove", asset: sphere, target: { meshIndex: 0, primitiveIndex: 0 } },
  ];
  for (const entry of cleanupCases) {
    await push({ ...entry, kind: "B1_CLEANUP", modes: "HONEST_ONLY", tiersFor: cleanupOnly, describe: (tiers) => tiers.map(describeTier) });
  }
  // The B1 -> B2 chain: cleanup genuinely applies (duplicate images merged), and attribute quantization then runs on the CLEANED candidate inputs.
  await push({
    caseId: "B1+B2-chain/exact-duplicate-images",
    kind: "B1_CLEANUP",
    asset: duplicateImages,
    target: { meshIndex: 0, primitiveIndex: 0 },
    modes: "HONEST_ONLY",
    tiersFor: (count) => tiersWith(count, (index) => ({ assetSafeCleanup: true, attributes: attributeRequestFor(index, { normal: true, sets: [0] }) })),
    describe: (tiers) => tiers.map(describeTier),
  });

  return {
    evidenceVersion: COMPLETENESS_EVIDENCE_VERSION,
    statement: COMPLETENESS_TEST_ONLY_STATEMENT,
    harnessToolchainIdentity: String(ctx.toolchain.identity),
    grid: COMPLETENESS_GRID,
    summary: summarize(cases),
    cases,
  };
}

// ---------------------------------------------------------------------------
// Markdown
// ---------------------------------------------------------------------------

function cell(value: string | number | boolean | null): string {
  return value === null ? "-" : String(value).replace(/\|/g, "\\|");
}

function table(headers: readonly string[], rows: readonly (readonly (string | number | boolean | null)[])[]): string[] {
  return [`| ${headers.join(" | ")} |`, `| ${headers.map(() => "---").join(" | ")} |`, ...rows.map((row) => `| ${row.map(cell).join(" | ")} |`)];
}

export function renderCompletenessMarkdown(logical: CompletenessLogical): string {
  const lines: string[] = [];
  lines.push("# RSP-6G-B completeness evidence", "", `Evidence version \`${logical.evidenceVersion}\`. ${logical.statement}.`, "");
  lines.push("## Summary", "", ...table(["invariant", "value"], Object.entries(logical.summary).map(([key, value]) => [key, typeof value === "object" ? JSON.stringify(value) : (value as string | number | boolean)])), "");
  const of = (kind: CompletenessCaseKind): readonly CompletenessCaseLogical[] => logical.cases.filter((entry) => entry.kind === kind);

  lines.push("## B2 values (test-only grid)", "");
  lines.push(
    ...table(
      ["case", "tier", "candidate", "attribute", "normal changed/in", "normal max dev (rad)", "uv0 changed/in", "uv0 max disp", "uv0 introduced degenerate", "tangent", "ready"],
      of("B2_VALUES").flatMap((entry) =>
        entry.tiers.map((tier) => {
          const normal = tier.attribute?.normal ?? null;
          const uv = tier.attribute?.texcoordSets.find((set) => set.set === 0) ?? null;
          return [
            entry.caseId,
            tier.tier,
            tier.candidateKind,
            tier.attribute?.kind ?? null,
            normal === null ? null : `${String(normal.changedVertexCount)}/${String(normal.inputVertexCount)}`,
            normal === null ? null : normal.maxAngularDeviationRadians,
            uv === null ? null : `${String(uv.changedVertexCount)}/${String(uv.inputVertexCount)}`,
            uv === null ? null : uv.maxUvDisplacement,
            uv === null ? null : uv.introducedUvDegenerateTriangleCount,
            tier.tangentRepairKind,
            tier.reachedCandidateReady,
          ];
        }),
      ),
    ),
    "",
  );

  lines.push("## B2 storage boundary (M8) and blocked classes", "");
  lines.push(
    ...table(
      ["case", "mode", "honest eligibility", "tier", "job", "candidate", "stage 40", "attribute", "semantic", "ready"],
      [...of("B2_STORAGE_BOUNDARY"), ...of("B2_BLOCKED_CLASS")].flatMap((entry) =>
        entry.tiers.map((tier) => [entry.caseId, entry.eligibilityMode, entry.honestEligibility, tier.tier, tier.jobState, tier.candidateKind, tier.precisionKind, tier.attribute?.kind ?? null, tier.attribute?.semantic ?? tier.attribute?.category ?? null, tier.reachedCandidateReady]),
      ),
    ),
    "",
  );

  lines.push("## B1 cleanup", "");
  lines.push(
    ...table(
      ["case", "tier", "job", "candidate", "outcome", "removed", "payload bytes removed", "second pass", "opaque block", "hazard-retained accessors", "accessors before/after", "images before/after", "materials before/after", "attribute", "ready"],
      of("B1_CLEANUP").flatMap((entry) =>
        entry.tiers.map((tier) => {
          const evidence = tier.cleanup;
          return [
            entry.caseId,
            tier.tier,
            tier.jobState,
            tier.candidateKind,
            evidence?.outcome ?? null,
            evidence?.appliedRemovalCount ?? null,
            evidence?.appliedRemovedPayloadBytes ?? null,
            evidence?.secondPassPlannedRemovalCount ?? null,
            evidence?.opaqueExtensionBlocked ?? null,
            evidence?.hazardRetainedAccessorCount ?? null,
            evidence === null ? null : `${String(evidence.countsBefore.ACCESSOR)}/${String(evidence.countsAfter.ACCESSOR)}`,
            evidence === null ? null : `${String(evidence.countsBefore.IMAGE)}/${String(evidence.countsAfter.IMAGE)}`,
            evidence === null ? null : `${String(evidence.countsBefore.MATERIAL)}/${String(evidence.countsAfter.MATERIAL)}`,
            tier.attribute?.kind ?? null,
            tier.reachedCandidateReady,
          ];
        }),
      ),
    ),
    "",
  );
  return lines.join("\n");
}
