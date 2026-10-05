/**
 * `geometry:calibration:e` developer command (RSP-6G-E). A SEPARATE entry point: the RSP-6G-A/B/C `cli.ts` and the D `d-cli.ts` are untouched.
 *
 *   node tools/geometry-calibration/e-cli.ts [--corpus smoke|standard] [--run-twice] [--out <dir>]
 *
 * Builds the candidate-disposition / explicit-intent-suggestion evidence (`rsp6ge.dispositionEvidence.v1`): the declared Layer-1 and Layer-2 case matrices
 * through the real pure functions, the real-worker corpus table (`e-corpus.ts`), the real D-chain table with its negative controls (`e-catalog-chain-corpus.ts`,
 * RSP-6G-E CORR1: a candidate bound to the real D resolution its actual recipe was authored from), and the mechanical proof that the D catalog is unchanged. It prints
 * `E_LOGICAL_DIGEST`; with `--out <dir>` it writes `rsp6g-e-disposition-evidence.json` and the Markdown report there. `--run-twice` measures the corpus a SECOND time
 * and requires the two logical digests to be equal (`E_RUN_TWICE=EQUAL`, exit 4 otherwise).
 *
 * It re-runs NO D calibration and NO D heavy ladder (`E_D_CALIBRATION_RERUN=false`); it never adopts a candidate, persists anything beyond the optional report files,
 * or changes a D number.
 *
 * Exit codes: 0 success; 2 usage error; 4 run-twice mismatch; 8 an evidence invariant does not hold; 1 any other failure.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { canonicalJsonStringify } from "./canonical-json.ts";
import { runECatalogChain } from "./e-catalog-chain-corpus.ts";
import { E_CORPUS_SMOKE_OPTIONS, E_CORPUS_STANDARD_OPTIONS, readRecordedDEvidenceText, runECorpus, type ECorpusOptions } from "./e-corpus.ts";
import { assembleEvidence, E_EVIDENCE_VERSION, evidenceHolds, renderEvidenceMarkdown } from "./e-disposition-evidence.ts";
import { createHarnessRunner } from "./jobs.ts";
import type { MeasureContext } from "./measure-asset.ts";
import { POLICY_MECHANICS_RUN_ID } from "./policy-mechanics-recipes.ts";
import { buildPolicyMechanicsToolchain } from "./recipes.ts";

export class ECliUsageError extends Error {
  public constructor(message: string) {
    super(message);
    this.name = "ECliUsageError";
  }
}

export interface ECliArguments {
  readonly corpus: "smoke" | "standard";
  readonly runTwice: boolean;
  readonly out: string | undefined;
}

export function parseEArguments(argv: readonly string[]): ECliArguments {
  let corpus: "smoke" | "standard" = "smoke";
  let runTwice = false;
  let out: string | undefined;
  for (let index = 0; index < argv.length; index += 1) {
    const argument = argv[index];
    if (argument === "--run-twice") runTwice = true;
    else if (argument === "--corpus") {
      const value = argv[(index += 1)];
      if (value !== "smoke" && value !== "standard") throw new ECliUsageError("--corpus expects smoke or standard");
      corpus = value;
    } else if (argument === "--out") {
      const value = argv[(index += 1)];
      if (value === undefined || value.startsWith("--")) throw new ECliUsageError("--out expects a directory");
      out = value;
    } else throw new ECliUsageError(`unknown argument: ${String(argument)}`);
  }
  return { corpus, runTwice, out };
}

export interface ECliIo {
  readonly stdout: (text: string) => void;
  readonly stderr: (text: string) => void;
}

const PROCESS_IO: ECliIo = { stdout: (text) => void process.stdout.write(text), stderr: (text) => void process.stderr.write(text) };

export function createEMeasureContext(): MeasureContext {
  return { runner: createHarnessRunner(), toolchain: buildPolicyMechanicsToolchain(), runId: POLICY_MECHANICS_RUN_ID, profile: "smoke" };
}

export async function measureEEvidenceOnce(options: ECorpusOptions, log: (line: string) => void = (): void => undefined): Promise<ReturnType<typeof assembleEvidence>> {
  const corpus = await runECorpus(createEMeasureContext(), options, log);
  const catalogChain = await runECatalogChain(log);
  return assembleEvidence(corpus, catalogChain, readRecordedDEvidenceText());
}

export async function main(argv: readonly string[], io: ECliIo = PROCESS_IO): Promise<number> {
  const log = (line: string): void => io.stderr(`[geometry:calibration:e] ${line}\n`);
  try {
    const parsed = parseEArguments(argv);
    const options = parsed.corpus === "standard" ? E_CORPUS_STANDARD_OPTIONS : E_CORPUS_SMOKE_OPTIONS;
    const first = await measureEEvidenceOnce(options, log);
    let runTwice = "NOT_RUN";
    if (parsed.runTwice) {
      const second = await measureEEvidenceOnce(options, log);
      runTwice = second.logicalDigest === first.logicalDigest ? "EQUAL" : "DIFFERENT";
    }
    const { invariants } = first.logical;
    io.stdout(`E_EVIDENCE_VERSION=${E_EVIDENCE_VERSION}\n`);
    io.stdout(`E_CORPUS=${parsed.corpus}\n`);
    io.stdout(`E_LOGICAL_DIGEST=${first.logicalDigest}\n`);
    io.stdout(`E_RUN_TWICE=${runTwice}\n`);
    io.stdout(`E_EVALUATOR_CASES=${String(first.logical.evaluatorCases.length)} E_EVALUATOR_CASES_MATCH=${String(invariants.everyEvaluatorCaseMatches)}\n`);
    io.stdout(`E_SUGGESTION_CASES=${String(first.logical.suggestionCases.length)} E_SUGGESTION_CASES_MATCH=${String(invariants.everySuggestionCaseMatches)}\n`);
    io.stdout(`E_CORPUS_LADDERS=${String(first.logical.corpus.counts.ladders)} E_CORPUS_SLOTS=${String(first.logical.corpus.counts.slots)}\n`);
    io.stdout(`E_CORPUS_DISPOSITIONS=${JSON.stringify(first.logical.corpus.counts.byDisposition)}\n`);
    io.stdout(`E_DAMAGING_RECOMMENDABLE_COUNT=${String(invariants.damagingRecommendableCount)}\n`);
    io.stdout(`E_BENIGN_RECOMMENDABLE_COUNT=${String(invariants.benignRecommendableCount)}\n`);
    io.stdout(`E_D_CATALOG_UNCHANGED=${String(invariants.dCatalogUnchanged)} E_D_CALIBRATION_RERUN=${String(first.logical.dCatalog.dCalibrationRerun)}\n`);
    io.stdout(`E_D_CATALOG_PROJECTION_DIGEST=${first.logical.dCatalog.catalogProjectionDigest} E_D_PARAMETER_COUNT=${String(first.logical.dCatalog.parameterCount)}\n`);
    io.stdout(`E_SOURCE_UNCHANGED_BY_ASSESSMENT=${String(invariants.corpusSourceUnchanged)} E_NO_IDENTITY_MARKER=${String(invariants.noEIdentityMarkerInIdentityMaterial)}\n`);
    const chain = first.logical.catalogChain;
    io.stdout(`E_CATALOG_CHAIN_VERSION=${chain.chainVersion} E_CATALOG_CHAIN_SCENARIOS=${String(chain.scenarios.length)} E_CATALOG_CHAIN_ROWS=${String(chain.counts.rows)}\n`);
    io.stdout(`E_CATALOG_CHAIN_DISPOSITIONS=${JSON.stringify(chain.counts.byDisposition)}\n`);
    io.stdout(`E_CATALOG_CHAIN_BENIGN_RECOMMENDABLE=${String(invariants.catalogChainBenignRecommendableCount)} E_CATALOG_CHAIN_DAMAGING_RECOMMENDABLE=${String(invariants.catalogChainDamagingRecommendableCount)}\n`);
    io.stdout(`E_CATALOG_CHAIN_EVERY_ROW_BINDING_PROVEN=${String(invariants.catalogChainEveryRowBindingProven)} E_CATALOG_CHAIN_NEGATIVE_CONTROLS=${String(chain.negativeControls.length)} E_CATALOG_CHAIN_NEGATIVE_CONTROLS_HOLD=${String(invariants.catalogChainNegativeControlsHold)}\n`);
    io.stdout(`E_CATALOG_CHAIN_SOURCE_UNCHANGED=${String(invariants.catalogChainSourceUnchanged)} E_LAYER2_POLICY_INPUT_IDENTITY_KEY=${String(invariants.layer2ContextHasPolicyInputIdentity)}\n`);
    const authentication = chain.authentication;
    io.stdout(`E_CATALOG_AUTH_GOVERNED_CATALOG=${String(invariants.catalogAuthenticationGovernedCatalog)} E_CATALOG_AUTH_ROWS=${String(authentication.counts.authenticatedRows)} E_CATALOG_AUTH_AUTHENTIC_ROWS=${String(authentication.counts.authenticRows)} E_CATALOG_AUTH_EVERY_ROW_AUTHENTIC=${String(invariants.catalogAuthenticationEveryRowAuthentic)}\n`);
    io.stdout(`E_CATALOG_AUTH_REFUSAL_CONTROLS=${String(authentication.counts.refusalControls)} E_CATALOG_AUTH_REFUSED=${String(authentication.counts.refusedAtAuthentication)} E_CATALOG_AUTH_FORGED_BINDINGS_MINTED=${String(authentication.counts.refusalControlsThatMintedABinding)} E_CATALOG_AUTH_ALL_FORGED_REFUSED=${String(invariants.catalogAuthenticationAllForgedRefused)}\n`);
    io.stdout(`E_CATALOG_AUTH_CORR1_ALONE_ACCEPTED_FORGERIES=${String(authentication.counts.corr1AloneAcceptedForgeries)} E_CATALOG_AUTH_CONTRACT_CONTROLS=${String(authentication.counts.acceptedByContractControls)} E_CATALOG_AUTH_INSUFFICIENT_ROWS=${String(authentication.authenticInsufficientRows)} E_CATALOG_AUTH_INSUFFICIENCY_PRESERVED=${String(invariants.catalogAuthenticationInsufficiencyPreserved)} E_CATALOG_AUTH_NONE_WITH_EVIDENCE_ROWS=${String(authentication.authenticNoneWithEvidenceRows)} E_CATALOG_AUTH_NONE_WITH_EVIDENCE_VALID=${String(invariants.catalogAuthenticationNoneWithEvidenceValid)}\n`);
    const canonicalRig = chain.canonicalRig;
    io.stdout(`E_CATALOG_CANONICAL_RIG_ROWS=${String(canonicalRig.counts.rows)} E_CATALOG_CANONICAL_RIG_ROWS_EQUAL_INDEPENDENT_REGENERATION=${String(canonicalRig.counts.rowsEqualIndependentRegeneration)} E_CATALOG_CANONICAL_RIG_REAL_ROWS_MATCH=${String(invariants.catalogCanonicalRigRealRowsMatch)}\n`);
    io.stdout(`E_CATALOG_CANONICAL_RIG_CONTROLS=${String(canonicalRig.counts.controls)} E_CATALOG_CANONICAL_RIG_ACCEPTED_CONTROLS=${String(canonicalRig.counts.acceptedControls)} E_CATALOG_CANONICAL_RIG_ACCEPTED_CONTROLS_BOUND=${String(canonicalRig.counts.acceptedControlsBound)} E_CATALOG_CANONICAL_RIG_REFUSAL_CONTROLS=${String(canonicalRig.counts.refusalControls)} E_CATALOG_CANONICAL_RIG_REFUSED_BY_PROOF=${String(canonicalRig.counts.refusedByCanonicalRigProof)} E_CATALOG_CANONICAL_RIG_REFUSED_BY_STRICT_PARSER=${String(canonicalRig.counts.refusedByStrictParser)}\n`);
    io.stdout(`E_CATALOG_CANONICAL_RIG_NON_CANONICAL_BINDINGS_MINTED=${String(canonicalRig.nonCanonicalRigBindingsMinted)} E_CATALOG_CANONICAL_RIG_NO_NON_CANONICAL_BINDING=${String(invariants.catalogCanonicalRigNoNonCanonicalBinding)} E_CATALOG_CANONICAL_RIG_RESOLVER_ALONE_ACCEPTED_WRONG_BOUNDS=${String(canonicalRig.counts.resolverAloneAcceptedWrongBounds)} E_CATALOG_CANONICAL_RIG_RESOLVER_GAP_DEMONSTRATED=${String(invariants.catalogCanonicalRigResolverGapDemonstrated)} E_CATALOG_CANONICAL_RIG_CONTROLS_HOLD=${String(invariants.catalogCanonicalRigControlsHold)}\n`);
    io.stdout(`E_CATALOG_CANONICAL_RIG_FLAGS canonicalRigPositivePass=${String(canonicalRig.canonicalRigPositivePass)} matrixTamperRefused=${String(canonicalRig.matrixTamperRefused)} viewIdTamperRefused=${String(canonicalRig.viewIdTamperRefused)} viewOrderTamperRefused=${String(canonicalRig.viewOrderTamperRefused)} wrongBoundsPositionNoneRefused=${String(canonicalRig.wrongBoundsPositionNoneRefused)} correctBoundsPositionNonePass=${String(canonicalRig.correctBoundsPositionNonePass)} rasterTamperRefused=${String(canonicalRig.rasterTamperRefused)} extraViewRefused=${String(canonicalRig.extraViewRefused)} missingViewRefused=${String(canonicalRig.missingViewRefused)}\n`);
    if (parsed.out !== undefined) {
      const directory = resolve(parsed.out);
      mkdirSync(directory, { recursive: true });
      writeFileSync(join(directory, "rsp6g-e-disposition-evidence.json"), `${canonicalJsonStringify({ logicalDigest: first.logicalDigest, logical: first.logical }, 2)}\n`);
      writeFileSync(join(directory, "rsp6g-e-disposition-evidence.md"), renderEvidenceMarkdown(first.logical, first.logicalDigest));
      log(`wrote the evidence to ${directory}`);
    }
    if (runTwice === "DIFFERENT") return 4;
    return evidenceHolds(invariants) ? 0 : 8;
  } catch (error) {
    if (error instanceof ECliUsageError) {
      io.stderr(`${error.message}\n`);
      return 2;
    }
    throw error;
  }
}

/** True when this module is the process entry point (so importing it in a test never starts a run). */
export function isEntryPoint(): boolean {
  const entry = process.argv[1];
  return entry !== undefined && import.meta.url === pathToFileURL(resolve(entry)).href;
}

if (isEntryPoint()) {
  main(process.argv.slice(2)).then(
    (code) => {
      process.exitCode = code;
    },
    (error: unknown) => {
      console.error(error);
      process.exitCode = 1;
    },
  );
}
