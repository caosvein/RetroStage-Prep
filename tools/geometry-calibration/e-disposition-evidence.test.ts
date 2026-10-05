/**
 * Test category: RSP-6G-E evidence harness (`e-disposition-evidence.ts`, `e-corpus.ts`, CLI `e-cli.ts`). The pure parts (declared Layer-1 / Layer-2 case matrices, the
 * independent damaging-or-unproven oracle, the rule tables, the D catalog immutability proof, the identity-marker scan) run without a worker; the REAL-WORKER corpus
 * runs a small, bounded subset (the full smoke / standard corpus is the CLI's job) through the real candidate-ladder worker.
 *
 *  ET1  every declared evaluator case matches its hand-written expectation, and every disposition value is observed;
 *  ET2  every declared suggestion case matches (explicit intent only, no fallback tier, no tie-break, no cross-precision comparison);
 *  ET3  the independent oracle over the INPUT FACTS agrees with the declared expectation on every case (RECOMMENDABLE <=> proven clean);
 *  ET4  the printed rule tables are the evaluator's own constants;
 *  ET5  the D catalog is the accepted one (531 parameters, the recorded projection digest) and the proof is sensitive to a change;
 *  ET6  the identity-marker scan finds a marker and nothing else;
 *  ET7  the real-worker corpus: benign candidates are RECOMMENDABLE, damaging ones never are, suggestions only name RECOMMENDABLE slots, nothing is mutated;
 *  ET8  determinism: two independent measurements give the same logical digest;
 *  ET9  invariants gate the evidence (a damaging RECOMMENDABLE, a changed D catalog, an unproven binding row or a failed negative control fails it);
 *  ET10 static scope: the harness neither adopts, persists, nor reaches storage / export / UI, and the pure module has no I/O;
 *  ET11 CLI argument handling;
 *  ET13 RSP-6G-E CORR1: the REAL D chain (D resolution -> DF-1 -> actual recipe -> real worker -> final identity -> disposition): every row proven, benign
 *       RECOMMENDABLE exists, borrowed / forged / detached evidence is refused, an unbound candidate reads no D status;
 *  ET14 RSP-6G-E CORR2: the D AUTHORITY evidence (the governed catalog, every real-chain tier authenticated, every forged resolution / forged catalog / wrong or missing
 *       request refused at authentication with the hand-declared reason and no binding minted, CORR1's recipe proof alone accepting the forgeries);
 *  ET15 RSP-6G-E CORR3: the CANONICAL REFERENCE VIEW RIG evidence (every real-chain recipe's rig equals an independent regeneration from the authenticated prepared
 *       bounds; every changed matrix / view id / view order / raster size / view count, and a NONE position policy beside other bounds, is refused and mints nothing).
 */
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { geometry } from "./built-packages.ts";
import { E_CATALOG_CHAIN_SCENARIOS, runECatalogChain } from "./e-catalog-chain-corpus.ts";
import { E_CORPUS_SMOKE_ASSETS, readRecordedDEvidenceText, runECorpus, type ECorpusOptions } from "./e-corpus.ts";
import { ECliUsageError, createEMeasureContext, main, parseEArguments } from "./e-cli.ts";
import {
  E_EVIDENCE_VERSION,
  E_PINNED_AUTHENTICATION_RULES,
  E_PINNED_D_CATALOG,
  E_VERSION_MARKERS,
  assembleEvidence,
  buildRuleTables,
  checkDCatalogImmutability,
  declaredEvaluatorCases,
  declaredSuggestionCases,
  evidenceHolds,
  findMarkersInIdentityMaterial,
  renderEvidenceMarkdown,
  runEvaluatorCases,
  runSuggestionCases,
  unprovenOrDamagingFacts,
  type ECatalogAuthenticationBlock,
  type ECatalogAuthenticationControl,
  type ECatalogCanonicalRigBlock,
  type ECatalogCanonicalRigControl,
  type ECatalogChainBlock,
  type ECatalogChainNegativeControl,
  type ECatalogChainRow,
  type ECorpusBlock,
} from "./e-disposition-evidence.ts";

const here = fileURLToPath(new URL(".", import.meta.url));
const sourceOf = (name: string): string => readFileSync(`${here}${name}`, "utf8");
const codeOf = (text: string): string => text.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");

// Built from fragments so this file never contains the reserved adoption identifier verbatim (the repository-wide DV5 guard scans every tools module).
const PROJECT_OR_ADOPTION = new RegExp(["PrepProject", "PreparedOutputManifest", "createPreparedOutput", "persistAdoption", ["adopt", "Candidate"].join("")].join("|"));

const EMPTY_CORPUS: ECorpusBlock = {
  corpusVersion: "test",
  assetIds: [],
  rows: [],
  counts: { ladders: 0, slots: 0, byDisposition: {}, damagingRecommendableCount: 0, benignRecommendableCount: 0 },
  ladders: [],
  skipped: [],
  suggestionsOnlyNameEligibleSlots: true,
  sourceUnchangedByAssessment: true,
  identityMarkersFound: [],
};

/** One synthetic, plain-data real-D-chain row: a trusted, identity-proven, calibrated, RECOMMENDABLE candidate (the pure ET tests perturb it one field at a time). */
const BENIGN_CHAIN_ROW: ECatalogChainRow = {
  chainId: "test/chain",
  tier: "Conservative",
  builtKind: "PRECISION_ONLY_TIER",
  runState: "PRECISION_ONLY_JOB:PRECISION_ONLY_OUTCOME",
  finalTriangleCount: 2,
  rawGateStatus: "READY",
  coverageComplete: true,
  rawFactsProveBenign: true,
  bindingVersion: "rsp6g.catalogCandidateBinding.v1",
  bindingShape: "PRECISION_ONLY",
  bindingTrusted: true,
  recipeHash: "recipe",
  toolchainIdentity: "toolchain",
  boundFinalLogicalOutputIdentity: "loi:final",
  candidateFinalLogicalOutputIdentity: "loi:final",
  finalIdentityEqualsBound: true,
  resolutionPolicyInputIdentity: "policy:test",
  resolutionCatalogEvidenceDigest: "digest:test",
  activeNumberStatusCounts: { CALIBRATED: 1 },
  catalogEvidenceStanding: "SUFFICIENT",
  catalogNumberEvidence: [],
  disposition: "RECOMMENDABLE",
  reasonCodes: [],
  suggestionEligibility: "ELIGIBLE_CANDIDATE",
};

const MATCHING_CONTROL: ECatalogChainNegativeControl = {
  controlId: "NC-test",
  description: "a refusal",
  guards: "M-EC1",
  expected: "INVALID_SLOT_INPUT:CATALOG_RECIPE_BINDING_MISMATCH",
  actual: "INVALID_SLOT_INPUT:CATALOG_RECIPE_BINDING_MISMATCH",
  actualPath: "catalogEvidence.binding",
  matches: true,
  borrowedCatalogStatus: false,
  recommendable: false,
};

const REFUSED_FORGERY: ECatalogAuthenticationControl = {
  controlId: "AC-test",
  kind: "FORGED_RESOLUTION",
  description: "a refused forged resolution",
  guards: "M-EC2-2",
  expected: "INVALID_BINDING_INPUT:CATALOG_RESOLUTION_AUTHENTICATION_FAILED:RESOLUTION_SEMANTIC_MISMATCH",
  expectedPath: "^resolution\\.",
  actual: "INVALID_BINDING_INPUT:CATALOG_RESOLUTION_AUTHENTICATION_FAILED:RESOLUTION_SEMANTIC_MISMATCH",
  actualPath: "resolution.tiers.Balanced.targetError",
  matches: true,
  bindingMinted: false,
  corr1ProofAloneAccepts: true,
};

/** A synthetic D-authority block that satisfies every authentication invariant (the pure tests perturb it). */
const PASSING_AUTHENTICATION: ECatalogAuthenticationBlock = {
  governedCatalog: {
    catalogVersion: "test",
    statusLabel: "test",
    evidenceDigest: "digest:test",
    parameterCount: 1,
    catalogRule: E_PINNED_AUTHENTICATION_RULES.catalog,
    resolutionRule: E_PINNED_AUTHENTICATION_RULES.resolution,
    shippedCatalogIsGoverned: true,
  },
  authenticatedRows: [],
  controls: [REFUSED_FORGERY],
  counts: { authenticatedRows: 1, authenticRows: 1, controls: 1, refusalControls: 1, refusedAtAuthentication: 1, refusalControlsThatMintedABinding: 0, corr1AloneAcceptedForgeries: 1, acceptedByContractControls: 0 },
  allAuthenticRowsBound: true,
  allRefusalControlsRefused: true,
  authenticInsufficientRows: 1,
  authenticInsufficientStayEvidenceInsufficient: true,
  authenticNoneWithEvidenceRows: 1,
  authenticNoneWithEvidenceStayValid: true,
};

const PASSING_RIG_CONTROL: ECatalogCanonicalRigControl = {
  controlId: "CR-test",
  kind: "NON_CANONICAL_REFUSED",
  flag: "matrixTamperRefused",
  description: "a refused non-canonical rig",
  guards: "M-EC3-2",
  expected: "INVALID_BINDING_INPUT:RECIPE_FIELD_MISMATCH:-",
  expectedPath: "^recipe\\.",
  actual: "INVALID_BINDING_INPUT:RECIPE_FIELD_MISMATCH:-",
  actualPath: "recipe.simplification.preservation.validation.referenceViews[4].clipFromPreparedPosition[0]",
  matches: true,
  bindingMinted: false,
  resolverAuthenticationAccepts: true,
};

/** A synthetic canonical-rig block that satisfies every canonical-rig invariant (the pure tests perturb it). */
const PASSING_CANONICAL_RIG: ECatalogCanonicalRigBlock = {
  rows: [],
  controls: [PASSING_RIG_CONTROL],
  counts: {
    rows: 1,
    rowsEqualIndependentRegeneration: 1,
    controls: 1,
    refusalControls: 1,
    refusedByCanonicalRigProof: 1,
    refusedByStrictParser: 0,
    refusalControlsThatMintedABinding: 0,
    acceptedControls: 0,
    acceptedControlsBound: 0,
    resolverAloneAcceptedWrongBounds: 1,
  },
  canonicalRigPositivePass: true,
  matrixTamperRefused: true,
  viewIdTamperRefused: true,
  viewOrderTamperRefused: true,
  wrongBoundsPositionNoneRefused: true,
  correctBoundsPositionNonePass: true,
  rasterTamperRefused: true,
  extraViewRefused: true,
  missingViewRefused: true,
  nonCanonicalRigBindingsMinted: 0,
  allControlsHold: true,
};

/** A synthetic real-D-chain block that satisfies every chain invariant (the pure tests perturb it). */
const PASSING_CHAIN: ECatalogChainBlock = {
  chainVersion: "test",
  authentication: PASSING_AUTHENTICATION,
  canonicalRig: PASSING_CANONICAL_RIG,
  scenarios: [],
  rows: [BENIGN_CHAIN_ROW],
  ladders: [],
  negativeControls: [MATCHING_CONTROL],
  notDispatched: [],
  counts: { rows: 1, byDisposition: { RECOMMENDABLE: 1 }, damagingRecommendableCount: 0, benignRecommendableCount: 1 },
  everyRowBindingProven: true,
  sourceUnchangedByAssessment: true,
  suggestionsOnlyNameEligibleSlots: true,
};

// ---------------------------------------------------------------------------
// ET1 / ET2 / ET3
// ---------------------------------------------------------------------------

void test("ET1: every declared evaluator case matches its hand-written disposition AND ordered reason list; every disposition value is observed", () => {
  const rows = runEvaluatorCases();
  assert.ok(rows.length >= 30);
  for (const row of rows) assert.ok(row.matches, `${row.caseId}: expected ${row.expectedDisposition} [${row.expectedReasonCodes.join(",")}], got ${row.actualDisposition} [${row.actualReasonCodes.join(",")}]`);
  const observed = new Set<string>(rows.map((row) => row.actualDisposition));
  for (const value of geometry.GEOMETRY_CANDIDATE_DISPOSITIONS) assert.ok(observed.has(value), `${value} is observed by a declared case`);
  assert.equal(observed.has("INVALID_INPUT"), false, "no declared case is an invalid input");
  const guards = new Set(rows.flatMap((row) => (row.guards === null ? [] : [row.guards])));
  for (const guard of ["M-E1", "M-E2", "M-E3", "M-E4", "M-E8", "M-E9", "M-E10"]) assert.ok(guards.has(guard), `${guard} has a declared observable`);
});

void test("ET2: every declared suggestion case matches; the explicit intent is echoed, never defaulted, and no tier is substituted", () => {
  const rows = runSuggestionCases();
  assert.ok(rows.length >= 25);
  for (const row of rows) assert.ok(row.matches, `${row.caseId}: expected ${JSON.stringify(row.expected)}, got ${row.actual}`);
  const guards = new Set(rows.flatMap((row) => (row.guards === null ? [] : [row.guards])));
  for (const guard of ["M-E5", "M-E6", "M-EC6"]) assert.ok(guards.has(guard), `${guard} has a declared observable`);
  const noIntent = rows.find((row) => row.intent === "NOT_SUPPLIED");
  assert.equal(noIntent?.actual, "INVALID_INPUT:INTENT_NOT_SUPPLIED");
  // The matrix exercises every outcome kind and every suggestion reason code (a reason no case can reach would be dead vocabulary).
  const kinds = new Set(rows.map((row) => row.actual.split(":")[0]));
  for (const kind of ["SUGGESTED_CANDIDATE", "SUGGESTED_NO_REDUCTION", "NO_SUGGESTION", "INVALID_INPUT"]) assert.ok(kinds.has(kind), `${kind} is observed`);
  const text = rows.map((row) => row.actual).join("\n");
  for (const code of geometry.GEOMETRY_SUGGESTION_REASON_CODES) assert.ok(text.includes(code), `${code} is observed by a declared case`);
});

void test("ET3: an oracle over the INPUT FACTS alone agrees with the declared expectation on every case (RECOMMENDABLE <=> the facts prove a clean, fully-evidenced candidate)", () => {
  const specs = declaredEvaluatorCases();
  let benign = 0;
  for (const spec of specs) {
    const unproven = unprovenOrDamagingFacts(spec.input);
    assert.equal(unproven.length === 0, spec.expectedDisposition === "RECOMMENDABLE", `${spec.caseId}: unproven=[${unproven.join(",")}] expected=${spec.expectedDisposition}`);
    if (unproven.length === 0) benign += 1;
  }
  assert.ok(benign >= 1, "at least one declared case is proven benign (the evaluator is not vacuously safe)");
  const outcome = assembleEvidence(EMPTY_CORPUS, PASSING_CHAIN, readRecordedDEvidenceText());
  assert.equal(outcome.logical.invariants.declaredDamagingRecommendableCount, 0);
  assert.ok(outcome.logical.invariants.declaredBenignRecommendableCount >= 1);
});

// ---------------------------------------------------------------------------
// ET4 / ET5 / ET6
// ---------------------------------------------------------------------------

void test("ET4: the printed rule tables are the evaluator's own constants", () => {
  const tables = buildRuleTables();
  assert.deepEqual(tables.dispositions, [...geometry.GEOMETRY_CANDIDATE_DISPOSITIONS]);
  assert.deepEqual(tables.reasonOrder, [...geometry.GEOMETRY_DISPOSITION_REASON_ORDER]);
  assert.deepEqual(tables.generatedDispositionRules.map((rule) => rule.disposition), ["INTEGRITY_REJECTED", "PRESERVATION_REJECTED", "EVIDENCE_INSUFFICIENT", "NEEDS_HUMAN_REVIEW"]);
  assert.equal(tables.generatedDispositionRules.some((rule) => rule.anyOf.includes("GATE_WARNINGS_PRESENT")), false, "a warning appears in no rule row");
  assert.deepEqual(tables.suggestionIntentKinds, ["EXACT_TIER", "PREFER_PRESERVATION", "PREFER_ECONOMY"]);
  assert.deepEqual(tables.suggestionReasonCodes, [...geometry.GEOMETRY_SUGGESTION_REASON_CODES]);
  assert.deepEqual(tables.suggestionContextKeys, [...geometry.GEOMETRY_SUGGESTION_CONTEXT_KEYS]);
  assert.equal(tables.suggestionContextKeys.length, 11, "RSP-6G-E CORR1: eleven Layer-2 homogeneity context keys");
  assert.equal(tables.suggestionContextKeys.at(-1), "policyInputIdentity", "policyInputIdentity is the 11th key");
  assert.deepEqual(tables.suggestionInvalidInputCodes, [...geometry.GEOMETRY_SUGGESTION_INVALID_INPUT_CODES]);
  const markdown = renderEvidenceMarkdown(assembleEvidence(EMPTY_CORPUS, PASSING_CHAIN, readRecordedDEvidenceText()).logical, "0".repeat(64));
  for (const value of geometry.GEOMETRY_CANDIDATE_DISPOSITIONS) assert.ok(markdown.includes(value), `the report names ${value}`);
});

void test("ET5: the D catalog the evaluator reads is the accepted one, proven without re-running D, and the proof is sensitive to a change", () => {
  const text = readRecordedDEvidenceText();
  const proof = checkDCatalogImmutability(text);
  assert.equal(proof.dCalibrationRerun, false);
  assert.equal(proof.parameterCount, E_PINNED_D_CATALOG.parameterCount);
  assert.equal(proof.catalogProjectionDigest, E_PINNED_D_CATALOG.catalogProjectionDigest);
  assert.equal(proof.catalogEvidenceDigest, E_PINNED_D_CATALOG.dLogicalDigest);
  assert.deepEqual(proof.statusCounts, E_PINNED_D_CATALOG.statusCounts);
  assert.ok(proof.matchesPinnedIdentities && proof.catalogEqualsRecordedEvidence);

  const recorded = JSON.parse(text) as { parameters: { value: unknown }[] };
  const changed = recorded.parameters.find((parameter) => typeof parameter.value === "number");
  assert.ok(changed !== undefined);
  changed.value = (changed.value as number) + 1;
  const tampered = checkDCatalogImmutability(JSON.stringify(recorded));
  assert.equal(tampered.catalogEqualsRecordedEvidence, false, "a changed recorded number is detected");
  assert.equal(tampered.matchesPinnedIdentities, true, "the shipped catalog itself is unchanged by tampering with the recorded file");
  assert.notEqual(tampered.recordedEvidenceProjectionDigest, proof.recordedEvidenceProjectionDigest);
});

void test("ET6: the identity-marker scan finds an E version marker inside identity material and nothing else", () => {
  assert.equal(E_VERSION_MARKERS.length, 4);
  assert.deepEqual(findMarkersInIdentityMaterial([{ label: "toolchain", text: JSON.stringify({ recipeHash: "abc", logicalOutputIdentity: "def" }) }]), []);
  const found = findMarkersInIdentityMaterial([
    { label: "recipe", text: `{"tag":"${geometry.GEOMETRY_CANDIDATE_SUGGESTION_VERSION}"}` },
    { label: "toolchain", text: `x ${E_EVIDENCE_VERSION} y` },
  ]);
  assert.deepEqual(found.map((item) => `${item.label}:${item.marker}`), [`recipe:${geometry.GEOMETRY_CANDIDATE_SUGGESTION_VERSION}`, `toolchain:${E_EVIDENCE_VERSION}`]);
});

// ---------------------------------------------------------------------------
// ET7 / ET8: the REAL-WORKER corpus (bounded subset)
// ---------------------------------------------------------------------------

const SUBSET: ECorpusOptions = { assetIds: ["L0-lowpoly-sphere-64", "L1-sphere-welded-1k"], variants: ["TOPOLOGY_ONLY", "POSITION_STEP_ATTRIBUTES"], gateProfiles: ["LOOSE", "STRICT_BLOCKING"] };
let measured: Promise<ECorpusBlock> | undefined;
const measureSubset = (): Promise<ECorpusBlock> => (measured ??= runECorpus(createEMeasureContext(), SUBSET));
let measuredChain: Promise<ECatalogChainBlock> | undefined;
const measureChain = (): Promise<ECatalogChainBlock> => (measuredChain ??= runECatalogChain());

void test("ET7: real-worker corpus -- benign candidates are RECOMMENDABLE, measured damage never is, suggestions only name eligible slots by their bound identity, nothing is mutated", async () => {
  const corpus = await measureSubset();
  assert.ok(E_CORPUS_SMOKE_ASSETS.includes("L1-sphere-welded-1k"));
  assert.equal(corpus.skipped.length, 0, JSON.stringify(corpus.skipped));
  assert.equal(corpus.counts.damagingRecommendableCount, 0);
  assert.ok(corpus.counts.benignRecommendableCount >= 1);
  assert.equal(corpus.sourceUnchangedByAssessment, true);
  assert.equal(corpus.suggestionsOnlyNameEligibleSlots, true);
  assert.deepEqual(corpus.identityMarkersFound, []);

  const noReduction = corpus.rows.filter((row) => row.variant === "NO_REDUCTION_POLICY");
  assert.ok(noReduction.length >= 3);
  for (const row of noReduction) {
    assert.equal(row.disposition, "NO_REDUCTION_NEEDED");
    assert.equal(row.runState, "NOT_DISPATCHED");
    assert.equal(row.finalTriangleCount, null);
  }
  for (const row of corpus.rows) {
    const where = `${row.assetId}/${row.variant}/${row.gateProfile}/${row.tier}`;
    // The §106 columns: eligibility follows the FINAL disposition alone.
    assert.equal(row.suggestionEligibility, row.disposition === "RECOMMENDABLE" ? "ELIGIBLE_CANDIDATE" : row.disposition === "NO_REDUCTION_NEEDED" ? "ELIGIBLE_NO_REDUCTION" : "NOT_ELIGIBLE", where);
    if (row.disposition === "RECOMMENDABLE") {
      assert.ok(row.rawFactsProveBenign && row.finalTriangleCount !== null, `${where}: a RECOMMENDABLE slot is proven benign by the raw worker facts`);
      assert.ok(row.rawGateStatus === "READY" || row.rawGateStatus === "READY_WITH_WARNINGS");
      assert.equal(row.coverageComplete, true, where);
      assert.equal(row.integrityStanding, "SATISFIED", where);
    }
    if (row.disposition === "NO_REDUCTION_NEEDED") assert.deepEqual([row.coverageComplete, row.integrityStanding, row.catalogEvidenceStanding, row.scaleRiskStanding], [null, "NOT_APPLICABLE", "NOT_APPLICABLE", "NOT_APPLICABLE"], where);
    if (row.rawGateStatus === "BLOCKED" || row.rawGateStatus === "UNSAFE_TO_AUTO_TRANSLATE") assert.notEqual(row.disposition, "RECOMMENDABLE");
    if (row.variant !== "NO_REDUCTION_POLICY") assert.equal(row.missingCoverageKinds, 0, "the full-coverage gate configures every required kind");
  }

  const welded = (profile: string, variant: string) => corpus.ladders.find((ladder) => ladder.assetId === "L1-sphere-welded-1k" && ladder.gateProfile === profile && ladder.variant === variant);
  const loose = welded("LOOSE", "TOPOLOGY_ONLY");
  assert.ok(loose !== undefined);
  assert.deepEqual(Object.values(loose.dispositionsByTier), ["RECOMMENDABLE", "RECOMMENDABLE", "RECOMMENDABLE"]);
  assert.match(loose.suggestions["PREFER_PRESERVATION"] ?? "", /^SUGGESTED_CANDIDATE:Conservative:\d+:PRESERVATION_INTENT_SELECTED$/);
  assert.match(loose.suggestions["PREFER_ECONOMY"] ?? "", /^SUGGESTED_CANDIDATE:Aggressive:\d+:ECONOMY_INTENT_SELECTED$/);
  const blocking = welded("STRICT_BLOCKING", "TOPOLOGY_ONLY");
  assert.ok(blocking !== undefined);
  assert.deepEqual(Object.values(blocking.dispositionsByTier), ["PRESERVATION_REJECTED", "PRESERVATION_REJECTED", "PRESERVATION_REJECTED"]);
  assert.equal(blocking.suggestions["PREFER_PRESERVATION"], "NO_SUGGESTION:NO_RECOMMENDABLE_CANDIDATES:[]");
  assert.equal(blocking.suggestions["EXACT_TIER:Aggressive"], "NO_SUGGESTION:REQUESTED_TIER_NOT_RECOMMENDABLE:[Aggressive]:PRESERVATION_REJECTED");

  // A ladder whose every tier needs no reduction: keeping the prepared geometry is suggestible; economy has no generated candidate to compare.
  const keep = corpus.ladders.find((ladder) => ladder.variant === "NO_REDUCTION_POLICY");
  assert.ok(keep !== undefined);
  assert.equal(keep.suggestions["PREFER_PRESERVATION"], "SUGGESTED_NO_REDUCTION:Conservative:PRESERVATION_INTENT_SELECTED+NO_REDUCTION_OPTION_SELECTED");
  assert.equal(keep.suggestions["PREFER_ECONOMY"], "NO_SUGGESTION:NO_RECOMMENDABLE_CANDIDATES:[]");
  assert.equal(keep.suggestions["EXACT_TIER:Balanced"], "SUGGESTED_NO_REDUCTION:Balanced:EXACT_TIER_SELECTED+NO_REDUCTION_OPTION_SELECTED");
});

void test("ET8: two independent measurements of the evidence give the same logical digest", async () => {
  const text = readRecordedDEvidenceText();
  const first = assembleEvidence(await measureSubset(), await measureChain(), text);
  const second = assembleEvidence(await runECorpus(createEMeasureContext(), SUBSET), await runECatalogChain(), text);
  assert.equal(second.logicalDigest, first.logicalDigest);
  assert.match(first.logicalDigest, /^[0-9a-f]{64}$/);
  assert.ok(evidenceHolds(first.logical.invariants), JSON.stringify(first.logical.invariants));
});

// ---------------------------------------------------------------------------
// ET9: the invariants gate the evidence
// ---------------------------------------------------------------------------

void test("ET9: a damaging RECOMMENDABLE, a changed D catalog, a missing benign case, an unproven binding row, a failed negative control or a mutated source each fail the evidence", () => {
  const text = readRecordedDEvidenceText();
  assert.ok(evidenceHolds(assembleEvidence(EMPTY_CORPUS, PASSING_CHAIN, text).logical.invariants));
  const withCorpus = (patch: Partial<ECorpusBlock>, counts: Partial<ECorpusBlock["counts"]> = {}): boolean =>
    evidenceHolds(assembleEvidence({ ...EMPTY_CORPUS, ...patch, counts: { ...EMPTY_CORPUS.counts, ...counts } }, PASSING_CHAIN, text).logical.invariants);
  const withChain = (patch: Partial<ECatalogChainBlock>, counts: Partial<ECatalogChainBlock["counts"]> = {}): boolean =>
    evidenceHolds(assembleEvidence(EMPTY_CORPUS, { ...PASSING_CHAIN, ...patch, counts: { ...PASSING_CHAIN.counts, ...counts } }, text).logical.invariants);
  assert.equal(withChain({}, { damagingRecommendableCount: 1 }), false, "a damaging RECOMMENDABLE on the real D chain fails the evidence");
  assert.equal(withChain({}, { benignRecommendableCount: 0 }), false, "the real D chain must show at least one benign RECOMMENDABLE candidate");
  assert.equal(withChain({ everyRowBindingProven: false }), false, "a row without a proven binding / identity fails the evidence");
  assert.equal(withChain({ sourceUnchangedByAssessment: false }), false);
  assert.equal(withChain({ suggestionsOnlyNameEligibleSlots: false }), false);
  assert.equal(withChain({ negativeControls: [] }), false, "no negative control is no negative evidence");
  assert.equal(withChain({ negativeControls: [{ ...MATCHING_CONTROL, matches: false }] }), false, "a control that did not produce the expected refusal fails the evidence");
  assert.equal(withChain({ negativeControls: [{ ...MATCHING_CONTROL, borrowedCatalogStatus: true }] }), false, "a borrowed D status fails the evidence");
  // RSP-6G-E CORR2: every authentication invariant gates the evidence
  const withAuthentication = (patch: Partial<ECatalogAuthenticationBlock>, counts: Partial<ECatalogAuthenticationBlock["counts"]> = {}): boolean =>
    evidenceHolds(assembleEvidence(EMPTY_CORPUS, { ...PASSING_CHAIN, authentication: { ...PASSING_AUTHENTICATION, ...patch, counts: { ...PASSING_AUTHENTICATION.counts, ...counts } } }, text).logical.invariants);
  assert.equal(withAuthentication({}), true);
  assert.equal(withAuthentication({ governedCatalog: { ...PASSING_AUTHENTICATION.governedCatalog, shippedCatalogIsGoverned: false } }), false, "the shipped catalog must be the governed one");
  assert.equal(withAuthentication({ governedCatalog: { ...PASSING_AUTHENTICATION.governedCatalog, catalogRule: "SOMETHING_ELSE" } }), false, "the binder must report the documented catalog rule");
  assert.equal(withAuthentication({ governedCatalog: { ...PASSING_AUTHENTICATION.governedCatalog, resolutionRule: "SOMETHING_ELSE" } }), false, "the binder must report the documented resolution rule");
  assert.equal(withAuthentication({ allAuthenticRowsBound: false }), false, "an authentic tier whose binding is not proven fails the evidence");
  assert.equal(withAuthentication({}, { authenticatedRows: 0 }), false, "no authenticated row is no evidence");
  assert.equal(withAuthentication({ allRefusalControlsRefused: false }), false, "a forged input that was not refused fails the evidence");
  assert.equal(withAuthentication({}, { refusalControls: 0 }), false, "no forged control is no negative evidence");
  assert.equal(withAuthentication({}, { corr1AloneAcceptedForgeries: 0 }), false, "the evidence must show a forgery CORR1's recipe proof alone accepts (not vacuous)");
  assert.equal(withAuthentication({ authenticInsufficientRows: 0 }), false, "an authentic INSUFFICIENT_EVIDENCE slot must be exercised");
  assert.equal(withAuthentication({ authenticInsufficientStayEvidenceInsufficient: false }), false, "authentication must not change what an authentic insufficiency means");
  assert.equal(withAuthentication({ authenticNoneWithEvidenceStayValid: false }), false, "an authentic NONE_WITH_EVIDENCE slot must stay valid");
  assert.equal(withAuthentication({ authenticNoneWithEvidenceRows: 0 }), false, "an authentic NONE_WITH_EVIDENCE slot must be exercised (not vacuous)");
  // RSP-6G-E CORR3: every canonical-rig invariant gates the evidence
  const withRig = (patch: Partial<ECatalogCanonicalRigBlock>, counts: Partial<ECatalogCanonicalRigBlock["counts"]> = {}): boolean =>
    evidenceHolds(assembleEvidence(EMPTY_CORPUS, { ...PASSING_CHAIN, canonicalRig: { ...PASSING_CANONICAL_RIG, ...patch, counts: { ...PASSING_CANONICAL_RIG.counts, ...counts } } }, text).logical.invariants);
  assert.equal(withRig({}), true);
  assert.equal(withRig({}, { rows: 0 }), false, "a real-chain recipe count of zero is no evidence");
  assert.equal(withRig({}, { rowsEqualIndependentRegeneration: 0 }), false, "a real-chain recipe whose rig is not the independent regeneration fails the evidence");
  assert.equal(withRig({ allControlsHold: false }), false, "a canonical-rig control that did not produce the hand-declared outcome fails the evidence");
  for (const flag of ["canonicalRigPositivePass", "matrixTamperRefused", "viewIdTamperRefused", "viewOrderTamperRefused", "wrongBoundsPositionNoneRefused", "correctBoundsPositionNonePass", "rasterTamperRefused", "extraViewRefused", "missingViewRefused"] as const) {
    assert.equal(withRig({ [flag]: false }), false, `${flag} gates the evidence`);
  }
  assert.equal(withRig({ nonCanonicalRigBindingsMinted: 1 }), false, "a non-canonical rig that minted a binding fails the evidence");
  assert.equal(withRig({}, { refusalControls: 0 }), false, "no refusal control is no negative evidence");
  assert.equal(withRig({}, { resolverAloneAcceptedWrongBounds: 0 }), false, "the evidence must show wrong bounds that resolver authentication alone accepts (not vacuous)");
  assert.equal(withCorpus({}, { damagingRecommendableCount: 1 }), false);
  assert.equal(withCorpus({ sourceUnchangedByAssessment: false }), false);
  assert.equal(withCorpus({ suggestionsOnlyNameEligibleSlots: false }), false);
  assert.equal(withCorpus({ identityMarkersFound: [{ marker: E_VERSION_MARKERS[0], label: "recipe" }] }), false);
  const recorded = JSON.parse(text) as { parameters: { value: unknown }[] };
  const first = recorded.parameters.find((parameter) => typeof parameter.value === "number");
  assert.ok(first !== undefined);
  first.value = (first.value as number) * 2 + 1;
  assert.equal(evidenceHolds(assembleEvidence(EMPTY_CORPUS, PASSING_CHAIN, JSON.stringify(recorded)).logical.invariants), false, "a changed D number fails the evidence");
});

// ---------------------------------------------------------------------------
// ET10: static scope
// ---------------------------------------------------------------------------

void test("ET10: the harness neither adopts, persists nor reaches storage / export / UI; the pure module has no I/O, clock or randomness", () => {
  const pure = codeOf(sourceOf("e-disposition-evidence.ts"));
  assert.doesNotMatch(pure, /from\s+"node:(?:fs|fs\/promises|child_process|worker_threads|os|net|http|https)"/, "no I/O import in the pure module");
  assert.doesNotMatch(pure, /Date\.now|new Date|Math\.random|performance\.now|process\.hrtime|process\.env|process\.pid|randomUUID/);
  for (const name of ["e-disposition-evidence.ts", "e-corpus.ts", "e-catalog-chain-corpus.ts", "e-cli.ts"]) {
    const text = codeOf(sourceOf(name));
    assert.doesNotMatch(text, /workspace-storage|preview-babylon|packages\/export|apps\/desktop|@retrostage-prep\/(?:workspace-storage|export|preview-babylon)/, `${name}: no storage / export / UI`);
    assert.doesNotMatch(text, /Math\.random|Date\.now|performance\.now/, `${name}: no clock or randomness`);
    assert.doesNotMatch(text, PROJECT_OR_ADOPTION, `${name}: no project, manifest or adoption`);
  }
  assert.doesNotMatch(codeOf(sourceOf("e-corpus.ts")), /writeFile|appendFile|mkdirSync|rmSync|unlink/, "the corpus runner writes nothing");
  assert.match(codeOf(sourceOf("e-cli.ts")), /writeFileSync/, "only the CLI writes the optional report files");
  // The exact E file-I/O surface (pinned here; `scope-guard.test.ts` lists the same names as its additive E extension).
  const eModules = readdirSync(here).filter((name) => name.startsWith("e-") && name.endsWith(".ts") && !name.endsWith(".test.ts"));
  assert.deepEqual(["e-catalog-chain-corpus.ts", "e-cli.ts", "e-corpus.ts", "e-disposition-evidence.ts"], [...eModules].sort(), "the E modules are exactly these four");
  const writers = eModules.filter((name) => /writeFileSync|writeFile\(|appendFileSync|mkdirSync|rmSync|unlinkSync|createWriteStream|renameSync/.test(codeOf(sourceOf(name))));
  assert.deepEqual(writers, ["e-cli.ts"], "only e-cli.ts writes files");
  const fsImporters = eModules.filter((name) => /from\s+"node:fs(?:\/promises)?"/.test(codeOf(sourceOf(name)))).sort();
  assert.deepEqual(fsImporters, ["e-cli.ts", "e-corpus.ts"], "only e-cli.ts (writes) and e-corpus.ts (reads the recorded D evidence) import node:fs");
});

// ---------------------------------------------------------------------------
// ET11: CLI argument handling
// ---------------------------------------------------------------------------

void test("ET11: CLI arguments -- smoke by default, an explicit corpus / out, usage errors are exit code 2", async () => {
  assert.deepEqual(parseEArguments([]), { corpus: "smoke", runTwice: false, out: undefined });
  assert.deepEqual(parseEArguments(["--corpus", "standard", "--run-twice", "--out", "x"]), { corpus: "standard", runTwice: true, out: "x" });
  assert.throws(() => parseEArguments(["--corpus", "huge"]), ECliUsageError);
  assert.throws(() => parseEArguments(["--bogus"]), ECliUsageError);
  assert.throws(() => parseEArguments(["--out"]), ECliUsageError);
  const errors: string[] = [];
  const code = await main(["--corpus", "huge"], { stdout: () => undefined, stderr: (text) => void errors.push(text) });
  assert.equal(code, 2);
  assert.match(errors.join(""), /--corpus expects smoke or standard/);
});

// ---------------------------------------------------------------------------
// ET13: the REAL D chain (RSP-6G-E CORR1)
// ---------------------------------------------------------------------------

const SUFFICIENT_D_STATUSES = ["CALIBRATED", "NONE_WITH_EVIDENCE", "UNCHANGED_FROM_EXISTING_WITH_EVIDENCE"];

void test("ET13: the REAL D chain -- every row's binding is the minted object with its final identity proven; the benign real tier is RECOMMENDABLE, insufficiency is never damage, measured review stays review", async () => {
  const chain = await measureChain();
  assert.equal(chain.scenarios.length, E_CATALOG_CHAIN_SCENARIOS.length);
  assert.ok(chain.rows.length >= 10, "the chain yields real rows");
  assert.equal(chain.counts.damagingRecommendableCount, 0);
  assert.ok(chain.counts.benignRecommendableCount >= 1, "at least one benign real-D-chain RECOMMENDABLE (the evaluator is not vacuously safe)");
  assert.equal(chain.everyRowBindingProven, true);
  assert.equal(chain.sourceUnchangedByAssessment, true);
  assert.equal(chain.suggestionsOnlyNameEligibleSlots, true);
  for (const row of chain.rows) {
    const where = `${row.chainId}/${row.tier}`;
    assert.equal(row.bindingVersion, "rsp6g.catalogCandidateBinding.v1", where);
    assert.equal(row.bindingTrusted, true, where);
    assert.equal(row.finalIdentityEqualsBound, true, where);
    assert.notEqual(row.boundFinalLogicalOutputIdentity, null, where);
    assert.equal(row.resolutionCatalogEvidenceDigest, geometry.GEOMETRY_POLICY_CATALOG_V1.evidenceDigest, where);
    // The independent oracle: the catalog standing follows the D statuses of the ACTIVE numbers (counted from the shipped catalog, never from the evaluator).
    const sufficient = Object.keys(row.activeNumberStatusCounts).every((status) => SUFFICIENT_D_STATUSES.includes(status));
    assert.equal(row.catalogEvidenceStanding === "SUFFICIENT", sufficient, where);
    if (!sufficient) {
      assert.equal(row.disposition, "EVIDENCE_INSUFFICIENT", `${where}: missing calibration evidence is EVIDENCE_INSUFFICIENT`);
      assert.ok(row.reasonCodes.includes("CATALOG_EVIDENCE_INSUFFICIENT"), where);
      assert.ok(row.catalogNumberEvidence.length > 0, `${where}: the insufficient D numbers are named`);
    } else {
      assert.equal(row.catalogNumberEvidence.length, 0, where);
      // The evaluator is neither vacuously safe nor vacuously strict: raw benign facts + sufficient D statuses <=> RECOMMENDABLE.
      assert.equal(row.disposition === "RECOMMENDABLE", row.rawFactsProveBenign, where);
    }
    if (row.disposition === "RECOMMENDABLE") assert.ok(row.rawFactsProveBenign && sufficient && row.coverageComplete === true && row.finalTriangleCount !== null, where);
    assert.equal(row.suggestionEligibility, row.disposition === "RECOMMENDABLE" ? "ELIGIBLE_CANDIDATE" : "NOT_ELIGIBLE", where);
  }

  const find = (chainId: string, tier: string): ECatalogChainRow => {
    const found = chain.rows.find((row) => row.chainId === chainId && row.tier === tier);
    assert.ok(found !== undefined, `${chainId}/${tier} has a row`);
    return found;
  };
  // The benign real tier: STATIC_PROP / DISTANT, the D-built precision-only recipe over the bent quad, real READY gate, nine coverage kinds, no insufficient number.
  const benign = find("STATIC_PROP/DISTANT/PRECISION_MEDIUM/BENT_QUAD", "Conservative");
  assert.equal(benign.disposition, "RECOMMENDABLE");
  assert.deepEqual([benign.builtKind, benign.rawGateStatus, benign.coverageComplete, benign.finalTriangleCount], ["PRECISION_ONLY_TIER", "READY", true, 2]);
  assert.equal(benign.activeNumberStatusCounts["INSUFFICIENT_EVIDENCE"], undefined);
  // The same real tier shape in a context whose D numbers are insufficient: the D status is read through the PROVEN binding; nothing was measured as damaged.
  const close = find("STATIC_PROP/CLOSE_VIEW/PRECISION_MEDIUM/BENT_QUAD", "Conservative");
  assert.deepEqual([close.disposition, close.rawGateStatus], ["EVIDENCE_INSUFFICIENT", "READY"]);
  assert.deepEqual(close.reasonCodes, ["CATALOG_EVIDENCE_INSUFFICIENT"]);
  assert.deepEqual(close.catalogNumberEvidence, ["INSUFFICIENT_EVIDENCE:rsp6g.geometry.rasterEdge.CLOSE_VIEW"]);
  // The real sphere ladders: a real measured REVIEW_REQUIRED under the real D gate stays a review; with insufficient D numbers both reasons are reported.
  for (const tier of ["Conservative", "Balanced", "Aggressive"]) {
    const staticRow = find("STATIC_PROP/DISTANT/PRECISION_NONE/SPHERE", tier);
    assert.deepEqual([staticRow.disposition, staticRow.rawGateStatus, staticRow.reasonCodes], ["NEEDS_HUMAN_REVIEW", "REVIEW_REQUIRED", ["PRESERVATION_REVIEW_REQUIRED"]]);
    const environmentRow = find("ENVIRONMENT_MODULE/DISTANT/PRECISION_NONE/SPHERE", tier);
    assert.deepEqual([environmentRow.disposition, environmentRow.reasonCodes], ["EVIDENCE_INSUFFICIENT", ["CATALOG_EVIDENCE_INSUFFICIENT", "PRESERVATION_REVIEW_REQUIRED"]]);
  }

  // Layer 2 over the real ladders: no RECOMMENDABLE slot, so no suggestion; every slot carries the policy identity of ITS resolution.
  const policyOf = (chainId: string): string => {
    const scenario = chain.scenarios.find((entry) => entry.chainId === chainId);
    assert.ok(scenario !== undefined, chainId);
    return scenario.policyInputIdentity;
  };
  assert.equal(chain.ladders.length, 3);
  for (const ladder of chain.ladders) {
    assert.deepEqual(Object.values(ladder.policyInputIdentityByTier), [policyOf(ladder.chainId), policyOf(ladder.chainId), policyOf(ladder.chainId)], ladder.chainId);
    assert.equal(ladder.suggestions["PREFER_PRESERVATION"], "NO_SUGGESTION:NO_RECOMMENDABLE_CANDIDATES:[]", ladder.chainId);
    assert.equal(ladder.suggestions["PREFER_ECONOMY"], "NO_SUGGESTION:NO_RECOMMENDABLE_CANDIDATES:[]", ladder.chainId);
  }
  assert.notEqual(policyOf("STATIC_PROP/DISTANT/PRECISION_NONE/SPHERE"), policyOf("ENVIRONMENT_MODULE/DISTANT/PRECISION_NONE/SPHERE"), "resolutions of different roles carry different DF-1 policy identities");
});

void test("ET13b: the detached-resolution negative controls -- a candidate of recipe A can never borrow the D statuses of resolution B, a forged or detached binding is refused, the binder refuses a recipe that was not authored from the resolution, and an unbound candidate reads no D status", async () => {
  const { negativeControls } = await measureChain();
  const control = (prefix: string): ECatalogChainNegativeControl => {
    const found = negativeControls.find((entry) => entry.controlId.startsWith(prefix));
    assert.ok(found !== undefined, `${prefix} exists`);
    return found;
  };
  assert.ok(negativeControls.length >= 8);
  for (const entry of negativeControls) {
    assert.equal(entry.matches, true, `${entry.controlId}: expected ${entry.expected}, got ${entry.actual}`);
    assert.equal(entry.borrowedCatalogStatus, false, `${entry.controlId}: no borrowed D status`);
    assert.ok(entry.description.length > 40, `${entry.controlId} documents what it proves`);
  }
  // A candidate whose real recipe is NOT the one the binding was proven for is refused outright -- never RECOMMENDABLE, never EVIDENCE_INSUFFICIENT.
  assert.equal(control("NC-01").actual, "INVALID_SLOT_INPUT:CATALOG_RECIPE_BINDING_MISMATCH");
  assert.equal(control("NC-01").actualPath, "catalogEvidence.binding.expectedFinalLogicalOutputIdentity", "the FINAL identity proof refuses it (the binding itself is genuine for its own recipe)");
  assert.equal(control("NC-02").actualPath, "catalogEvidence.binding.expectedFinalLogicalOutputIdentity");
  assert.match(control("NC-03").actualPath ?? "", /^catalogEvidence\.binding\.record\./, "a binding proven for another record proves nothing here");
  assert.equal(control("NC-04").actualPath, "catalogEvidence.binding", "a spread copy is not the minted object");
  assert.equal(control("NC-05").actualPath, "catalogEvidence.binding", "the pre-CORR1 {catalog, resolution} shape carries no binding");
  assert.equal(control("NC-06").actual, "INVALID_BINDING_INPUT:RECIPE_FIELD_MISMATCH");
  assert.match(control("NC-06").actualPath ?? "", /^recipe\./, "the binder names the first mismatching recipe field");
  for (const prefix of ["NC-01", "NC-02", "NC-03", "NC-04", "NC-05", "NC-06"]) assert.equal(control(prefix).recommendable, false, prefix);
  // The legacy / TEST_ONLY path: no catalog evidence means no D status is read -- not a borrowed one, and not a manufactured insufficiency.
  assert.equal(control("NC-07").actual, "ASSESSED:RECOMMENDABLE:noCatalogEvidence");
  // The proven chain does carry the D status.
  assert.equal(control("NC-08").actual, "ASSESSED:EVIDENCE_INSUFFICIENT:catalogEvidence");
  const guards = new Set(negativeControls.flatMap((entry) => (entry.guards === null ? [] : entry.guards.split(" / "))));
  for (const guard of ["M-EC1", "M-EC2", "M-EC4"]) assert.ok(guards.has(guard), `${guard} has a negative-control observable`);
});

void test("ET12: the declared case matrices are stable plain data (no function or non-JSON value in a case row)", () => {
  assert.equal(declaredEvaluatorCases().length, runEvaluatorCases().length);
  assert.equal(declaredSuggestionCases().length, runSuggestionCases().length);
  for (const row of [...runEvaluatorCases(), ...runSuggestionCases()]) assert.doesNotThrow(() => JSON.stringify(row));
});

// ---------------------------------------------------------------------------
// ET14: the D AUTHORITY evidence (RSP-6G-E CORR2)
// ---------------------------------------------------------------------------

void test("ET14: the D AUTHORITY evidence -- the shipped catalog is the governed one, every real-chain tier authenticates (its binding holds the governed catalog and the ORIGINAL request), every forged resolution / forged catalog / wrong or missing request is refused at authentication with the hand-declared reason and mints nothing, and CORR1's recipe proof alone would have accepted the forgeries", async () => {
  const chain = await measureChain();
  const { authentication } = chain;
  const governed = authentication.governedCatalog;
  assert.equal(governed.shippedCatalogIsGoverned, true);
  assert.deepEqual([governed.catalogVersion, governed.parameterCount, governed.evidenceDigest], [E_PINNED_D_CATALOG.catalogVersion, E_PINNED_D_CATALOG.parameterCount, geometry.GEOMETRY_POLICY_CATALOG_V1.evidenceDigest]);
  assert.equal(governed.catalogRule, E_PINNED_AUTHENTICATION_RULES.catalog);
  assert.equal(governed.resolutionRule, E_PINNED_AUTHENTICATION_RULES.resolution);

  // every tier of every real chain (not only the dispatched ones): authentic, minted, holding the governed catalog and the original request
  assert.equal(authentication.authenticatedRows.length, E_CATALOG_CHAIN_SCENARIOS.length * 3);
  assert.equal(authentication.counts.authenticatedRows, authentication.counts.authenticRows);
  assert.equal(authentication.allAuthenticRowsBound, true);
  for (const row of authentication.authenticatedRows) {
    const where = `${row.chainId}/${row.tier}`;
    assert.deepEqual([row.authentic, row.bindingTrusted, row.bindingCatalogIsGoverned, row.bindingRequestEqualsOriginal], [true, true, true, true], where);
    assert.equal(row.bindingCatalogRule, E_PINNED_AUTHENTICATION_RULES.catalog, where);
    assert.equal(row.bindingResolutionRule, E_PINNED_AUTHENTICATION_RULES.resolution, where);
    assert.ok(row.request.preparedTriangleCount > 0, where);
    assert.ok(chain.scenarios.some((scenario) => scenario.chainId === row.chainId && scenario.role === row.request.role && scenario.relevance === row.request.relevance && scenario.precisionLevel === row.request.precisionLevel), `${where}: the row's request is its scenario's own`);
  }

  // the hand-declared controls
  const { controls } = authentication;
  const control = (prefix: string): ECatalogAuthenticationControl => {
    const found = controls.find((entry) => entry.controlId.startsWith(prefix));
    assert.ok(found !== undefined, `${prefix} exists`);
    return found;
  };
  assert.ok(controls.length >= 20);
  assert.equal(authentication.allRefusalControlsRefused, true);
  for (const entry of controls) {
    assert.equal(entry.matches, true, `${entry.controlId}: expected ${entry.expected} at /${entry.expectedPath ?? ""}/, got ${entry.actual} at ${entry.actualPath ?? "-"}`);
    assert.ok(entry.description.length > 40, `${entry.controlId} documents what it proves`);
    if (entry.kind === "ACCEPTED_BY_CONTRACT") assert.equal(entry.bindingMinted, true, entry.controlId);
    else {
      assert.equal(entry.bindingMinted, false, `${entry.controlId}: a refused input mints no binding`);
      assert.match(entry.expected, /^INVALID_BINDING_INPUT:CATALOG_RESOLUTION_AUTHENTICATION_FAILED:/, entry.controlId);
      assert.equal(entry.actualPath === null, false, entry.controlId);
    }
  }
  const byKind = (kind: string): ECatalogAuthenticationControl[] => controls.filter((entry) => entry.kind === kind);
  assert.ok(byKind("FORGED_RESOLUTION").length >= 8, "forged resolutions");
  assert.ok(byKind("FORGED_CATALOG").length >= 3, "forged catalogs");
  assert.ok(byKind("WRONG_REQUEST").length >= 4, "wrong requests");
  assert.ok(byKind("MISSING_REQUEST").length >= 2, "missing / unresolvable requests");
  assert.equal(byKind("ACCEPTED_BY_CONTRACT").length, 1);
  // every forged RESOLUTION is one CORR1's recipe proof alone accepts (the trust gap CORR2 closes), yet is refused as a semantic mismatch
  for (const entry of byKind("FORGED_RESOLUTION")) {
    assert.equal(entry.corr1ProofAloneAccepts, true, `${entry.controlId}: CORR1 alone must accept it, otherwise it does not exercise the gap`);
    assert.match(entry.actual, /:RESOLUTION_SEMANTIC_MISMATCH$/, entry.controlId);
  }
  for (const entry of byKind("FORGED_CATALOG")) assert.match(entry.actual, /:UNTRUSTED_CATALOG$/, entry.controlId);
  assert.ok(authentication.counts.corr1AloneAcceptedForgeries >= byKind("FORGED_RESOLUTION").length);
  assert.equal(authentication.counts.refusalControlsThatMintedABinding, 0);
  assert.equal(authentication.counts.refusedAtAuthentication, authentication.counts.refusalControls);
  // the named regressions: the insufficiency-lifting forgeries (the damaging ones) and the forged gate limit
  assert.match(control("AC-F09").actualPath ?? "", /^resolution\.numbers\[\d+\]\.status$/);
  assert.equal(control("AC-F10").actualPath, "resolution.notes.length");
  assert.match(control("AC-C02").actualPath ?? "", /^catalog\.families\[\d+\]\.entries\[\d+\]\.status$/);
  assert.equal(control("AC-R06").actual, "INVALID_BINDING_INPUT:CATALOG_RESOLUTION_AUTHENTICATION_FAILED:RESOLUTION_REFUSED");
  const guards = new Set(controls.flatMap((entry) => (entry.guards === null ? [] : [entry.guards])));
  for (const guard of ["M-EC2-1", "M-EC2-2", "M-EC2-3", "M-EC2-4"]) assert.ok(guards.has(guard), `${guard} has an authentication-control observable`);

  // authenticating changes no D meaning: an authentic insufficiency is still EVIDENCE_INSUFFICIENT; "none with evidence" is still valid
  assert.ok(authentication.authenticInsufficientRows >= 1);
  assert.equal(authentication.authenticInsufficientStayEvidenceInsufficient, true);
  assert.ok(authentication.authenticNoneWithEvidenceRows >= 1);
  assert.equal(authentication.authenticNoneWithEvidenceStayValid, true);
  for (const row of chain.rows) {
    if ((row.activeNumberStatusCounts["INSUFFICIENT_EVIDENCE"] ?? 0) > 0) assert.equal(row.disposition, "EVIDENCE_INSUFFICIENT", `${row.chainId}/${row.tier}`);
  }
});

// ---------------------------------------------------------------------------
// ET15: the CANONICAL REFERENCE VIEW RIG evidence (RSP-6G-E CORR3)
// ---------------------------------------------------------------------------

void test("ET15: the CANONICAL RIG evidence -- every real-chain recipe's Reference View Rig equals an independent regeneration from the authenticated prepared bounds, and every changed matrix / view id / view order / raster size / view count (and a NONE position policy beside other bounds) is refused with the hand-declared reason and mints nothing", async () => {
  const chain = await measureChain();
  const { canonicalRig } = chain;

  // (a) the real D recipes: both tier shapes, every one equal to the independent regeneration and carrying a minted binding
  assert.ok(canonicalRig.rows.length >= 10, "the real chain yields recipe rows");
  assert.equal(canonicalRig.counts.rows, canonicalRig.rows.length);
  assert.equal(canonicalRig.counts.rowsEqualIndependentRegeneration, canonicalRig.counts.rows);
  const shapes = new Set(canonicalRig.rows.map((row) => row.shape));
  assert.ok(shapes.has("SIMPLIFICATION_TIER") && shapes.has("PRECISION_ONLY_TIER"), "both recipe shapes are exercised");
  for (const row of canonicalRig.rows) {
    const where = `${row.chainId}/${row.tier}`;
    assert.equal(row.viewCount, geometry.GEOMETRY_REFERENCE_RIG_VIEW_COUNT, where);
    assert.equal(row.equalsIndependentRegeneration, true, where);
    assert.equal(row.bindingTrusted, true, where);
  }

  // (b) the hand-declared controls
  const { controls } = canonicalRig;
  const control = (prefix: string): ECatalogCanonicalRigControl => {
    const found = controls.find((entry) => entry.controlId.startsWith(prefix));
    assert.ok(found !== undefined, `${prefix} exists`);
    return found;
  };
  assert.ok(controls.length >= 19);
  assert.equal(canonicalRig.allControlsHold, true);
  for (const entry of controls) {
    assert.equal(entry.matches, true, `${entry.controlId}: expected ${entry.expected} at /${entry.expectedPath ?? ""}/, got ${entry.actual} at ${entry.actualPath ?? "-"}`);
    assert.ok(entry.description.length > 40, `${entry.controlId} documents what it proves`);
    if (entry.kind === "CANONICAL_ACCEPTED" || entry.kind === "POSITION_NONE_CORRECT_BOUNDS_ACCEPTED") {
      assert.equal(entry.expected, "BOUND", entry.controlId);
      assert.equal(entry.bindingMinted, true, entry.controlId);
    } else {
      assert.match(entry.expected, /^INVALID_BINDING_INPUT:RECIPE_(?:FIELD_MISMATCH|PARSE_REFUSED):-$/, entry.controlId);
      assert.equal(entry.bindingMinted, false, `${entry.controlId}: a refused rig mints no binding`);
      assert.equal(entry.actualPath === null, false, entry.controlId);
    }
  }
  // the named flags the review asked for
  for (const flag of [
    "canonicalRigPositivePass",
    "matrixTamperRefused",
    "viewIdTamperRefused",
    "viewOrderTamperRefused",
    "wrongBoundsPositionNoneRefused",
    "correctBoundsPositionNonePass",
    "rasterTamperRefused",
    "extraViewRefused",
    "missingViewRefused",
  ] as const) {
    assert.equal(canonicalRig[flag], true, flag);
    assert.ok(controls.some((entry) => entry.flag === flag), `${flag} is carried by at least one control`);
  }
  assert.equal(canonicalRig.counts.refusalControlsThatMintedABinding, 0);
  assert.equal(canonicalRig.nonCanonicalRigBindingsMinted, 0);
  assert.equal(canonicalRig.counts.acceptedControlsBound, canonicalRig.counts.acceptedControls);
  assert.equal(canonicalRig.counts.refusedByCanonicalRigProof + canonicalRig.counts.refusedByStrictParser, canonicalRig.counts.refusalControls);
  assert.ok(canonicalRig.counts.refusedByCanonicalRigProof >= 10, "the binder's own proof (not only the strict parser) is what refuses the shape-valid tampers");

  // the binder is the guard exactly where the strict parser accepts the tampered recipe
  assert.equal(control("CR-N03").actual, "INVALID_BINDING_INPUT:RECIPE_FIELD_MISMATCH:-");
  assert.match(control("CR-N03").actualPath ?? "", /^recipe\.simplification\.preservation\.validation\.referenceViews\[4\]\.clipFromPreparedPosition\[\d+\]$/);
  assert.match(control("CR-N04").actualPath ?? "", /^recipe\.preservation\.validation\.referenceViews\[4\]\.clipFromPreparedPosition\[\d+\]$/, "the precision-only anchor's rig is proven too");
  assert.match(control("CR-N09").actualPath ?? "", /referenceViews\[0\]\.viewId$/);
  assert.match(control("CR-N10").actualPath ?? "", /referenceViews\[3\]\.viewId$/);
  assert.match(control("CR-N16").actualPath ?? "", /referenceViews\.length$/);
  // a malformed SHAPE is refused by the EXISTING strict parser first (nothing binds either way)
  for (const prefix of ["CR-N07", "CR-N08", "CR-N15"]) assert.equal(control(prefix).actual, "INVALID_BINDING_INPUT:RECIPE_PARSE_REFUSED:-", prefix);

  // position NONE does not exempt the proof: the resolver accepts the other bounds (its output ignores them), the rig still decides
  assert.equal(control("CR-N01").kind, "POSITION_NONE_WRONG_BOUNDS_REFUSED");
  assert.equal(control("CR-N01").resolverAuthenticationAccepts, true, "resolver authentication alone accepts the other bounds under a NONE position policy (the gap CORR3 closes)");
  assert.ok(canonicalRig.counts.resolverAloneAcceptedWrongBounds >= 1);
  assert.equal(control("CR-P03").actual, "BOUND", "a recipe authored for the other bounds beside a request carrying them binds");
  assert.equal(control("CR-P03").resolverAuthenticationAccepts, true);

  const guards = new Set(controls.flatMap((entry) => (entry.guards === null ? [] : entry.guards.split(", "))));
  for (const guard of ["M-EC3-1", "M-EC3-2", "M-EC3-3", "M-EC3-4", "M-EC3-5"]) assert.ok(guards.has(guard), `${guard} has a canonical-rig control observable`);
});
