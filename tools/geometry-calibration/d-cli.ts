/**
 * `geometry:calibration:d` / `geometry:calibration:heavy` developer commands (RSP-6G-D). A SEPARATE entry point: the RSP-6G-A/B/C `cli.ts` is untouched.
 *
 *   node tools/geometry-calibration/d-cli.ts [--cache-dir <dir>] [--heavy-input <file>] [--out <dir>] [--run-twice]
 *   node tools/geometry-calibration/d-cli.ts --heavy --evidence <calibration-evidence.json> --heavy-out <file>
 *   node tools/geometry-calibration/d-cli.ts --emit-catalog --evidence <calibration-evidence.json> --catalog-out <module path>
 *   node tools/geometry-calibration/d-cli.ts --validate-catalog --evidence <calibration-evidence.json> [--validation-out <file>]
 *   node tools/geometry-calibration/d-cli.ts --budget-independence [--budget-independence-out <file>]
 *
 * CALIBRATE mode (default) runs the D experiment pipeline over the L0/L1 calibration corpus, selects every calibrated value offline with the pure
 * selection functions, derives the D8 execution evidence from a RECORDED heavy-ladder artifact (`--heavy-input`; without one every heavy-dependent value
 * is INSUFFICIENT_EVIDENCE), and prints the evidence's logical digest (`D_LOGICAL_DIGEST`). `--cache-dir` reuses stage rows whose input digests match
 * (an edited protocol or upstream selection can never reuse stale rows). With `--out <dir>` it writes `rsp6g-d-calibrated-catalog-evidence.json` and the
 * Markdown report there. `--run-twice` measures the whole thing a SECOND time with no cache and requires the two logical digests to be equal (exit 4).
 *
 * HEAVY mode (`--heavy`) is the explicit, opt-in progressive heavy-source ladder: it never runs in `pnpm test` / `validate`. It reads the calibrated
 * UNSPECIFIED raster edge from a calibration evidence file (no hidden default), runs the isolated, sequential ladder (`d-heavy-runner.ts`), and writes the
 * RAW artifact (with timings and peak observed memory, host dependent) to `--heavy-out`. That artifact is later passed to CALIBRATE mode as a recorded
 * input; only its logical projection (no timings, no memory) enters the evidence digest.
 *
 * VALIDATE-CATALOG mode (`--validate-catalog`) validates the shipped Catalog V1 against a calibration evidence file through the REAL resolver (D10: completeness,
 * vocabulary, monotonicity re-proved from the catalog, gate coverage of every benign measurement, UNSPECIFIED rules, provenance, determinism, damaging controls)
 * and writes the report to `--validation-out`; it never measures anything.
 *
 * BUDGET-INDEPENDENCE mode (`--budget-independence [--budget-independence-out <file>]`) resolves the SHIPPED Catalog V1 for the declared proof cases through the
 * real resolver / DF-1 / rig / full-coverage gate builders and runs the ladders through the real worker under budget A and a much larger budget B; any
 * difference in RecipeHash, LogicalOutputIdentity or candidate bytes is a NEW IDENTITY ISSUE. (Calibrate mode runs the same proof against the catalog its own
 * measurements produce, so the D logical evidence carries the result.)
 *
 * Exit codes: 0 success; 2 usage error; 4 run-twice mismatch; 5 catalog validation INVALID; 6 NEW IDENTITY ISSUE; 7 budget independence not concluded
 * (INSUFFICIENT_EVIDENCE); 1 any other failure.
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { geometry } from "./built-packages.ts";
import { canonicalJsonStringify, sha256OfCanonicalJson } from "./canonical-json.ts";
import { readBudgetIndependenceEvidence } from "./d-budget-compare.ts";
import { measureBudgetIndependence } from "./d-budget-independence.ts";
import { DCatalogGenerationError, generateCatalogFromEvidence, renderCatalogModuleSource } from "./d-catalog-generator.ts";
import { validateCatalogAgainstCorpus } from "./d-catalog-validation.ts";
import { buildHeavyAdmissionSubsetSemantics, buildInformationBudgetEvidenceCoverage, heavyAdmissionSubsetFindings, informationBudgetCoverageFindings } from "./d-corr1-evidence.ts";
import { deriveDeclaredPolicyRecords } from "./d-declared.ts";
import { deriveExecutionEvidence, type DExecutionHeavyRecord } from "./d-execution.ts";
import { buildCalibrationEvidence, type DCalibrationEvidence } from "./d-evidence.ts";
import { D_BUDGET_COUNT_FACTOR, D_MEASURE_RUN_ID, dBudgets } from "./d-measure-core.ts";
import { memoryStageStore, runDPipeline, type DPipelineOutput, type DStageStore } from "./d-pipeline.ts";
import { D_NORMAL_LEVEL_CANDIDATES, D_POSITION_STEP_DIAGONAL_FRACTION_CANDIDATES, D_TEXCOORD_STEP_CANDIDATES } from "./d-protocol.ts";
import { renderCalibrationMarkdown } from "./d-report.ts";
import { measureScaleRiskCalibration } from "./d-scale-probe.ts";
import { analyzeSensitivity } from "./d-sensitivity.ts";
import { fileStageStore } from "./d-stage-store.ts";
import { D_HEAVY_VERSION, D_HEAVY_WALL_TIMEOUT_MS_PER_RUNG } from "./d-heavy-mechanics.ts";
import { readProductDeepAnalysisBudgets, readProductTimeouts, runHeavyEvidence, type DHeavyEvidence } from "./d-heavy-runner.ts";
import { NOT_MEASURED } from "./harness-version.ts";
import { createHarnessRunner } from "./jobs.ts";
import type { MeasureContext } from "./measure-asset.ts";
import { NEW_IDENTITY_ISSUE } from "./measure-budget-independence.ts";
import { buildPolicyMechanicsToolchain } from "./recipes.ts";

export const D_EVIDENCE_FILE_NAME = "rsp6g-d-calibrated-catalog-evidence.json" as const;
export const D_REPORT_FILE_NAME = "rsp6g-d-calibration-report.md" as const;
export const D_HEAVY_ARTIFACT_VERSION = "rsp6gd.heavyArtifact.v1" as const;

export interface DParsedArguments {
  readonly heavy: boolean;
  readonly cacheDirectory: string | undefined;
  readonly heavyInput: string | undefined;
  readonly outDirectory: string | undefined;
  readonly runTwice: boolean;
  readonly evidenceFile: string | undefined;
  readonly heavyOut: string | undefined;
  readonly emitCatalog: boolean;
  readonly catalogOut: string | undefined;
  readonly validateCatalog: boolean;
  readonly validationOut: string | undefined;
  readonly budgetIndependence: boolean;
  readonly budgetIndependenceOut: string | undefined;
}

export class DUsageError extends Error {
  public constructor(message: string) {
    super(message);
    this.name = "DUsageError";
  }
}

export function parseDArguments(argv: readonly string[]): DParsedArguments {
  let heavy = false;
  let cacheDirectory: string | undefined;
  let heavyInput: string | undefined;
  let outDirectory: string | undefined;
  let runTwice = false;
  let evidenceFile: string | undefined;
  let heavyOut: string | undefined;
  let emitCatalog = false;
  let catalogOut: string | undefined;
  let validateCatalog = false;
  let validationOut: string | undefined;
  let budgetIndependence = false;
  let budgetIndependenceOut: string | undefined;
  const valueOf = (index: number, flag: string): string => {
    const value = argv[index + 1];
    if (value === undefined || value.startsWith("--")) throw new DUsageError(`${flag} needs a value`);
    return value;
  };
  for (let index = 0; index < argv.length; index += 1) {
    const argument = argv[index];
    switch (argument) {
      case "--heavy":
        heavy = true;
        break;
      case "--cache-dir":
        cacheDirectory = valueOf(index, "--cache-dir");
        index += 1;
        break;
      case "--heavy-input":
        heavyInput = valueOf(index, "--heavy-input");
        index += 1;
        break;
      case "--out":
        outDirectory = valueOf(index, "--out");
        index += 1;
        break;
      case "--run-twice":
        runTwice = true;
        break;
      case "--evidence":
        evidenceFile = valueOf(index, "--evidence");
        index += 1;
        break;
      case "--heavy-out":
        heavyOut = valueOf(index, "--heavy-out");
        index += 1;
        break;
      case "--emit-catalog":
        emitCatalog = true;
        break;
      case "--catalog-out":
        catalogOut = valueOf(index, "--catalog-out");
        index += 1;
        break;
      case "--validate-catalog":
        validateCatalog = true;
        break;
      case "--validation-out":
        validationOut = valueOf(index, "--validation-out");
        index += 1;
        break;
      case "--budget-independence":
        budgetIndependence = true;
        break;
      case "--budget-independence-out":
        budgetIndependenceOut = valueOf(index, "--budget-independence-out");
        index += 1;
        break;
      default:
        throw new DUsageError(`unknown argument "${String(argument)}"`);
    }
  }
  if ([heavy, emitCatalog, validateCatalog, budgetIndependence].filter(Boolean).length > 1) throw new DUsageError("--heavy, --emit-catalog, --validate-catalog and --budget-independence are separate modes");
  if (budgetIndependence) {
    if (cacheDirectory !== undefined || heavyInput !== undefined || outDirectory !== undefined || runTwice || evidenceFile !== undefined || heavyOut !== undefined || catalogOut !== undefined || validationOut !== undefined) {
      throw new DUsageError("--budget-independence is a separate mode (it runs the shipped catalog through the real worker under two budgets): it takes only --budget-independence-out <file>");
    }
  } else if (budgetIndependenceOut !== undefined) {
    throw new DUsageError("--budget-independence-out belongs to --budget-independence mode");
  } else if (validateCatalog) {
    if (evidenceFile === undefined) throw new DUsageError("--validate-catalog needs --evidence <calibration evidence file> (--validation-out <file> is optional)");
    if (cacheDirectory !== undefined || heavyInput !== undefined || outDirectory !== undefined || runTwice || heavyOut !== undefined || catalogOut !== undefined) throw new DUsageError("--validate-catalog is a separate mode: it cannot be combined with --cache-dir, --heavy-input, --out, --run-twice, --heavy-out or --catalog-out");
  } else if (validationOut !== undefined) {
    throw new DUsageError("--validation-out belongs to --validate-catalog mode");
  } else if (emitCatalog) {
    if (evidenceFile === undefined || catalogOut === undefined) throw new DUsageError("--emit-catalog needs --evidence <calibration evidence file> and --catalog-out <module path>");
    if (cacheDirectory !== undefined || heavyInput !== undefined || outDirectory !== undefined || runTwice || heavyOut !== undefined) throw new DUsageError("--emit-catalog is a separate mode: it cannot be combined with --cache-dir, --heavy-input, --out, --run-twice or --heavy-out");
  } else if (catalogOut !== undefined) {
    throw new DUsageError("--catalog-out belongs to --emit-catalog mode");
  } else if (heavy) {
    if (evidenceFile === undefined || heavyOut === undefined) throw new DUsageError("--heavy needs --evidence <calibration evidence file> (the calibrated raster edge is read from it) and --heavy-out <file>");
    if (cacheDirectory !== undefined || heavyInput !== undefined || outDirectory !== undefined || runTwice) throw new DUsageError("--heavy is a separate mode: it cannot be combined with --cache-dir, --heavy-input, --out or --run-twice");
  } else if (evidenceFile !== undefined || heavyOut !== undefined) {
    throw new DUsageError("--evidence and --heavy-out belong to --heavy mode (--evidence also to --emit-catalog and --validate-catalog)");
  }
  return { heavy, cacheDirectory, heavyInput, outDirectory, runTwice, evidenceFile, heavyOut, emitCatalog, catalogOut, validateCatalog, validationOut, budgetIndependence, budgetIndependenceOut };
}

/** Output sinks; injectable so tests capture output without patching the process streams. */
export interface DCliIo {
  readonly stdout: (text: string) => void;
  readonly stderr: (text: string) => void;
}

const PROCESS_IO: DCliIo = {
  stdout: (text) => {
    process.stdout.write(text);
  },
  stderr: (text) => {
    process.stderr.write(text);
  },
};

/** The count-proportional budget profile every D measurement ran under, READ from the harness derivation (never copied). */
export function harnessBudgetProfile(): { readonly countFactor: number; readonly attributeScalarsPerVertex: number } {
  const probeVertices = 500;
  const budgets = dBudgets({ triangleCount: 1000, vertexCount: probeVertices });
  return { countFactor: D_BUDGET_COUNT_FACTOR, attributeScalarsPerVertex: budgets.preservation.maxAttributeScalarCount / (probeVertices * D_BUDGET_COUNT_FACTOR) };
}

/** The raw artifact the heavy mode writes (diagnostic fields included) and the calibrate mode reads back as a recorded input. */
export interface DHeavyArtifact {
  readonly artifactVersion: typeof D_HEAVY_ARTIFACT_VERSION;
  readonly recordedAtUtc: string;
  readonly heavy: DHeavyEvidence;
}

export function parseHeavyArtifact(text: string): DExecutionHeavyRecord {
  const parsed = JSON.parse(text) as Partial<DHeavyArtifact>;
  if (parsed.artifactVersion !== D_HEAVY_ARTIFACT_VERSION || parsed.heavy === undefined) throw new DUsageError(`the heavy input is not a ${D_HEAVY_ARTIFACT_VERSION} artifact`);
  const heavy = parsed.heavy;
  if (heavy.version !== D_HEAVY_VERSION) throw new DUsageError(`the heavy input has version ${String(heavy.version)}, expected ${String(D_HEAVY_VERSION)}`);
  return heavy;
}

/**
 * The BASELINE deep-analysis budgets of the execution derivation: the ones the recorded ladder actually ran under (its child configuration), so the evidence
 * stays reproducible after the production constants are updated to the calibrated values; without a recorded ladder the production constants are the baseline.
 */
export function baselineDeepAnalysisBudgets(heavy: DExecutionHeavyRecord | null, production: { readonly perPrimitive: number; readonly cumulativePerSource: number }): { readonly perPrimitive: number; readonly cumulativePerSource: number } {
  if (heavy === null) return production;
  return { perPrimitive: heavy.childConfig.deepPerPrimitive, cumulativePerSource: heavy.childConfig.deepCumulative };
}

export interface DEvidenceRun {
  readonly out: DPipelineOutput;
  readonly evidence: DCalibrationEvidence;
}

/** The measurement context every D mode uses: the real harness worker runner and the policy-mechanics toolchain. */
export function createDMeasureContext(): MeasureContext {
  return { runner: createHarnessRunner(), toolchain: buildPolicyMechanicsToolchain(), runId: D_MEASURE_RUN_ID, profile: "smoke" };
}

/** One complete calibration: pipeline -> selections -> sensitivity -> execution derivation -> evidence. */
export async function runCalibrationOnce(options: { readonly store: DStageStore; readonly heavy: DExecutionHeavyRecord | null; readonly log: (line: string) => void }): Promise<DEvidenceRun> {
  const ctx = createDMeasureContext();
  const out = await runDPipeline(ctx, { store: options.store, log: options.log });
  const sensitivity = analyzeSensitivity({
    facts: out.facts,
    E1: out.rows.E1,
    E2: out.rows.E2,
    E2b: out.rows.E2b,
    E4: out.rows.E4,
    params: out.params,
    candidates: { POSITION: D_POSITION_STEP_DIAGONAL_FRACTION_CANDIDATES, NORMAL: D_NORMAL_LEVEL_CANDIDATES, TEXCOORD: D_TEXCOORD_STEP_CANDIDATES },
  });
  const explicitRaster = out.chainA.rasterFinal;
  const rasterFinal = { ...explicitRaster, UNSPECIFIED: Math.max(explicitRaster.CLOSE_VIEW, explicitRaster.MID_VIEW, explicitRaster.DISTANT) };
  const explicitStatus = out.chainA.rasters.statusByRelevance;
  const allCalibrated = explicitStatus.CLOSE_VIEW === "CALIBRATED" && explicitStatus.MID_VIEW === "CALIBRATED" && explicitStatus.DISTANT === "CALIBRATED";
  const rasterStatus = { ...explicitStatus, UNSPECIFIED: allCalibrated ? ("CALIBRATED" as const) : ("INSUFFICIENT_EVIDENCE" as const) };
  const execution = deriveExecutionEvidence({
    heavy: options.heavy,
    productTimeouts: readProductTimeouts(),
    productDeepAnalysis: baselineDeepAnalysisBudgets(options.heavy, readProductDeepAnalysisBudgets()),
    rasterFinal,
    rasterStatus,
    referenceViewCount: geometry.GEOMETRY_REFERENCE_RIG_VIEW_COUNT,
    budgetProfile: harnessBudgetProfile(),
    rowsByStage: out.rows as unknown as Readonly<Record<string, DPipelineOutput["rows"]["E1"]>>,
  });
  // RSP-6G-D CORR1 Blocker 1: the TEST_ONLY scale probe is computed directly here (pure, bounded, no stage cache: the stage cache keys on inputs, not code, so
  // a cached copy of a measurement that did not exist before CORR1 can never stand in for it).
  const scaleRiskCalibration = measureScaleRiskCalibration();
  options.log(`scale probe: ${String(scaleRiskCalibration.rows.length)} rows over ${String(scaleRiskCalibration.declaration.cases.length)} declared cases`);
  const extras = {
    sensitivity,
    execution: execution.block,
    scaleRiskCalibration,
    extraParameters: [...execution.parameters, ...deriveDeclaredPolicyRecords()],
    extraFindings: [...execution.findings, ...scaleRiskCalibration.findings],
  };
  // D11: the budget-independence proof runs through the catalog these measurements produce (generated in memory from the evidence assembled so far), so the
  // proof never depends on the shipped catalog (no circularity); the shipped catalog must carry the same numbers, which the catalog validation checks.
  const measured = buildCalibrationEvidence(out, extras);
  const measuredCatalog = generateCatalogFromEvidence(measured);
  // CORR1 Blocker 2 / 3: the admission-semantics and information-budget-coverage blocks are pure over this same in-memory catalog (no catalog number is read by them).
  const heavyAdmissionSubsetSemantics = buildHeavyAdmissionSubsetSemantics(measuredCatalog);
  const informationBudgetEvidenceCoverage = buildInformationBudgetEvidenceCoverage(measuredCatalog, out);
  const budgetIndependence = await measureBudgetIndependence(ctx, { catalog: measuredCatalog, log: options.log });
  options.log(`budget independence: ${budgetIndependence.verdict} (${String(budgetIndependence.comparedTierCount)} compared tiers, ${String(budgetIndependence.mismatchCount)} mismatched, ${String(budgetIndependence.oneSidedCount)} one-sided)`);
  const evidence = buildCalibrationEvidence(out, {
    ...extras,
    extraFindings: [...extras.extraFindings, ...heavyAdmissionSubsetFindings(heavyAdmissionSubsetSemantics), ...informationBudgetCoverageFindings(informationBudgetEvidenceCoverage)],
    budgetIndependence,
    heavyAdmissionSubsetSemantics,
    informationBudgetEvidenceCoverage,
  });
  return { out, evidence };
}

/** Every top-level evidence block (the digest itself excluded: it differs whenever anything does) whose canonical form differs between two runs, in key order (diagnostic for a run-twice mismatch). */
export function differingBlocks(a: DCalibrationEvidence, b: DCalibrationEvidence): readonly string[] {
  const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
  const differing: string[] = [];
  for (const key of [...keys].sort()) {
    if (key === "logicalDigest") continue;
    const left = canonicalJsonStringify((a as unknown as Record<string, unknown>)[key] ?? null);
    const right = canonicalJsonStringify((b as unknown as Record<string, unknown>)[key] ?? null);
    if (left !== right) differing.push(key);
  }
  return differing;
}

/** The first top-level evidence block whose canonical form differs between two runs (diagnostic for a run-twice mismatch). */
export function firstDifferingBlock(a: DCalibrationEvidence, b: DCalibrationEvidence): string | null {
  return differingBlocks(a, b)[0] ?? null;
}

/** The experiment stages whose row digest differs between two runs. */
export function differingStages(a: DCalibrationEvidence, b: DCalibrationEvidence): readonly string[] {
  const digestOfStage = (evidence: DCalibrationEvidence): ReadonlyMap<string, string> => new Map(evidence.stages.map((stage) => [stage.stage, stage.digest]));
  const left = digestOfStage(a);
  const right = digestOfStage(b);
  return [...new Set([...left.keys(), ...right.keys()])].sort().filter((stage) => left.get(stage) !== right.get(stage));
}

async function runCalibrateMode(parsed: DParsedArguments, io: DCliIo, log: (line: string) => void): Promise<number> {
  let heavy: DExecutionHeavyRecord | null = null;
  if (parsed.heavyInput !== undefined) heavy = parseHeavyArtifact(readFileSync(parsed.heavyInput, "utf8"));
  const store = parsed.cacheDirectory === undefined ? memoryStageStore() : fileStageStore(parsed.cacheDirectory);
  const first = await runCalibrationOnce({ store, heavy, log });
  io.stdout(`D_LOGICAL_DIGEST ${first.evidence.logicalDigest}\n`);
  if (parsed.runTwice) {
    log("run-twice: measuring again with NO stage cache");
    const second = await runCalibrationOnce({ store: memoryStageStore(), heavy, log });
    const equal = second.evidence.logicalDigest === first.evidence.logicalDigest;
    io.stdout(`run-twice D logical equality: ${equal ? "EQUAL" : "DIFFERENT"} (${first.evidence.logicalDigest} / ${second.evidence.logicalDigest})\n`);
    if (!equal) {
      io.stderr(`differing evidence blocks: ${differingBlocks(first.evidence, second.evidence).join(", ") || "?"}; differing stages: ${differingStages(first.evidence, second.evidence).join(", ") || "none"}\n`);
      return 4;
    }
  }
  const budget = readBudgetIndependenceEvidence(first.evidence.budgetIndependence);
  const budgetVerdict = budget === null ? NOT_MEASURED : budget.verdict;
  io.stdout(`D_BUDGET_INDEPENDENCE ${budgetVerdict}\n`);
  const markdown = renderCalibrationMarkdown(first.evidence);
  if (parsed.outDirectory === undefined) {
    io.stdout(`${markdown}\n`);
  } else {
    mkdirSync(parsed.outDirectory, { recursive: true });
    writeFileSync(join(parsed.outDirectory, D_EVIDENCE_FILE_NAME), `${canonicalJsonStringify(first.evidence)}\n`);
    writeFileSync(join(parsed.outDirectory, D_REPORT_FILE_NAME), `${markdown}\n`);
    io.stdout(`wrote ${D_EVIDENCE_FILE_NAME} and ${D_REPORT_FILE_NAME} to ${parsed.outDirectory}\n`);
  }
  // The evidence is written either way (a failed proof is evidence too), but a run whose candidates depend on the execution budget, or whose proof is missing, never exits 0.
  return budgetExitCode(budgetVerdict);
}

/** Exit code of a budget-independence verdict: 0 INDEPENDENT; 6 NEW IDENTITY ISSUE (a stop condition); 7 INSUFFICIENT_EVIDENCE or NOT_MEASURED (missing evidence is not independence). */
export function budgetExitCode(verdict: string): number {
  if (verdict === "INDEPENDENT") return 0;
  return verdict === NEW_IDENTITY_ISSUE ? 6 : 7;
}

/** The calibrated UNSPECIFIED raster edge, READ from a calibration evidence file; a missing or non-numeric value is a usage error (no hidden default). */
export function rasterEdgeFromEvidenceText(text: string): number {
  const evidence = JSON.parse(text) as { readonly parameters?: readonly { readonly family?: string; readonly value?: unknown }[] };
  const record = (evidence.parameters ?? []).find((entry) => entry.family === "rasterEdge.UNSPECIFIED");
  if (record === undefined || typeof record.value !== "number" || !Number.isInteger(record.value) || record.value <= 0) throw new DUsageError("the calibration evidence has no usable rasterEdge.UNSPECIFIED value");
  return record.value;
}

async function runHeavyMode(parsed: DParsedArguments, io: DCliIo, log: (line: string) => void): Promise<number> {
  const evidenceFile = parsed.evidenceFile;
  const heavyOut = parsed.heavyOut;
  if (evidenceFile === undefined || heavyOut === undefined) throw new DUsageError("--heavy needs --evidence and --heavy-out");
  const rasterEdge = rasterEdgeFromEvidenceText(readFileSync(evidenceFile, "utf8"));
  const budgets = readProductDeepAnalysisBudgets();
  const config = { rasterEdge, deepPerPrimitive: budgets.perPrimitive, deepCumulative: budgets.cumulativePerSource, timeoutMsPerJob: D_HEAVY_WALL_TIMEOUT_MS_PER_RUNG };
  log(`heavy ladder: raster edge ${String(rasterEdge)} (from ${evidenceFile}), product deep-analysis budgets ${String(budgets.perPrimitive)} / ${String(budgets.cumulativePerSource)}`);
  const heavy = await runHeavyEvidence(config, { log });
  const artifact: DHeavyArtifact = { artifactVersion: D_HEAVY_ARTIFACT_VERSION, recordedAtUtc: new Date().toISOString(), heavy };
  mkdirSync(resolve(heavyOut, ".."), { recursive: true });
  writeFileSync(heavyOut, `${JSON.stringify(artifact, null, 2)}\n`);
  io.stdout(`wrote ${heavyOut}\n`);
  return 0;
}

/** EMIT-CATALOG mode: the committed evidence JSON -> the generated Catalog V1 module (deterministic; a test regenerates and compares it). */
function runEmitCatalogMode(parsed: DParsedArguments, io: DCliIo, log: (line: string) => void): number {
  const evidenceFile = parsed.evidenceFile;
  const catalogOut = parsed.catalogOut;
  if (evidenceFile === undefined || catalogOut === undefined) throw new DUsageError("--emit-catalog needs --evidence and --catalog-out");
  const evidence = JSON.parse(readFileSync(evidenceFile, "utf8")) as DCalibrationEvidence;
  let source: string;
  try {
    source = renderCatalogModuleSource(generateCatalogFromEvidence(evidence));
  } catch (error) {
    if (error instanceof DCatalogGenerationError) throw new DUsageError(`the evidence cannot be expressed as a catalog: ${error.message}`);
    throw error;
  }
  mkdirSync(resolve(catalogOut, ".."), { recursive: true });
  writeFileSync(catalogOut, source);
  log(`catalog module for D_LOGICAL_DIGEST ${evidence.logicalDigest}`);
  io.stdout(`wrote ${catalogOut}\n`);
  return 0;
}

/** VALIDATE-CATALOG mode: the shipped Catalog V1 against a calibration evidence file, through the real resolver (pure validation; this wrapper only reads and writes files). */
function runValidateCatalogMode(parsed: DParsedArguments, io: DCliIo, log: (line: string) => void): number {
  const evidenceFile = parsed.evidenceFile;
  if (evidenceFile === undefined) throw new DUsageError("--validate-catalog needs --evidence");
  const evidence = JSON.parse(readFileSync(evidenceFile, "utf8")) as DCalibrationEvidence;
  const report = validateCatalogAgainstCorpus({ evidence, catalog: geometry.GEOMETRY_POLICY_CATALOG_V1 });
  if (parsed.validationOut !== undefined) {
    mkdirSync(resolve(parsed.validationOut, ".."), { recursive: true });
    writeFileSync(parsed.validationOut, `${canonicalJsonStringify(report)}\n`);
    log(`wrote ${parsed.validationOut}`);
  }
  io.stdout(`D_CATALOG_VALIDATION ${report.verdict} problems=${String(report.problems.length)} catalog_evidence_digest=${report.catalogEvidenceDigest} evidence_digest=${report.evidenceDigest}\n`);
  for (const problem of report.problems.slice(0, 20)) io.stderr(`  ${problem}\n`);
  return report.verdict === "VALID" ? 0 : 5;
}

/**
 * BUDGET-INDEPENDENCE mode: the SHIPPED Catalog V1 resolved through the real resolver / DF-1 / rig / full-coverage gate builders, and the resulting
 * ladders run through the real worker under budget A and a much larger budget B (D11). Exit 0 = INDEPENDENT; 6 = NEW IDENTITY ISSUE (a stop condition);
 * 7 = INSUFFICIENT_EVIDENCE or NOT_MEASURED (missing evidence is not independence).
 */
async function runBudgetIndependenceMode(parsed: DParsedArguments, io: DCliIo, log: (line: string) => void): Promise<number> {
  const evidence = await measureBudgetIndependence(createDMeasureContext(), { catalog: geometry.GEOMETRY_POLICY_CATALOG_V1, log });
  if (parsed.budgetIndependenceOut !== undefined) {
    mkdirSync(resolve(parsed.budgetIndependenceOut, ".."), { recursive: true });
    writeFileSync(parsed.budgetIndependenceOut, `${canonicalJsonStringify(evidence)}\n`);
    log(`wrote ${parsed.budgetIndependenceOut}`);
  }
  io.stdout(`D_BUDGET_INDEPENDENCE ${evidence.verdict} compared=${String(evidence.comparedTierCount)} mismatched=${String(evidence.mismatchCount)} one_sided=${String(evidence.oneSidedCount)} catalog_numbers_digest=${evidence.catalogNumbersDigest} digest=${sha256OfCanonicalJson(evidence)}\n`);
  for (const entry of evidence.cases) {
    io.stdout(`  ${entry.caseId} ${entry.fixtureId} ${entry.role}/${entry.relevance}/${entry.precisionLevel}: ${entry.verdict} (${entry.status}${entry.skipReason === null ? "" : ` ${entry.skipReason}`}; compared ${String(entry.comparedTierCount)}, mismatched ${String(entry.mismatchCount)}, one-sided ${String(entry.oneSidedCount)})\n`);
  }
  return budgetExitCode(evidence.verdict);
}

export async function main(argv: readonly string[], io: DCliIo = PROCESS_IO): Promise<number> {
  const log = (line: string): void => {
    io.stderr(`[geometry:calibration:d] ${line}\n`);
  };
  try {
    const parsed = parseDArguments(argv);
    if (parsed.emitCatalog) return runEmitCatalogMode(parsed, io, log);
    if (parsed.validateCatalog) return runValidateCatalogMode(parsed, io, log);
    if (parsed.budgetIndependence) return await runBudgetIndependenceMode(parsed, io, log);
    return parsed.heavy ? await runHeavyMode(parsed, io, log) : await runCalibrateMode(parsed, io, log);
  } catch (error) {
    if (error instanceof DUsageError) {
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
