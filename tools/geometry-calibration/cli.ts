/**
 * `geometry:calibrate` developer command (RSP-6G-A).
 *
 *   node tools/geometry-calibration/cli.ts [--profile smoke|standard|extended]
 *                                          [--heavy] [--out <dir>] [--write-manifest]
 *                                          [--run-twice] [--entry <id>]... [--completeness | --policy-mechanics]
 *
 * Defaults: profile `standard`, normal mode (safe L0/L1 assets only), NO files
 * written: without `--out` only the Markdown table goes to stdout. With
 * `--out <dir>` the logical JSON, the diagnostic JSON and the Markdown table
 * are written into that directory. `--write-manifest` is a standalone mode: it
 * regenerates `corpus-manifest.json` next to this file and exits without
 * measuring anything. `--heavy` is a SEPARATE flag: it adds the M9 progressive
 * small-rung safe-stop run, never larger than the 6G-A hard cap. The canonical
 * `validate` sequence never passes it.
 *
 * `--completeness` is a SEPARATE mode (RSP-6G-B): instead of the M1-M9 report it runs the
 * B1 cleanup / B2 attribute-quantization completeness evidence (`measure-completeness.ts`)
 * and prints its Markdown, or with `--out <dir>` writes `completeness.logical.json` and
 * `completeness.md`. It combines with `--run-twice`; the RSP-6G-A report and its digests are
 * unaffected.
 *
 * `--policy-mechanics` is ANOTHER SEPARATE mode (RSP-6G-C): it runs the governed-rig / full-coverage-gate / DF-1 / NO_REDUCTION_NEEDED / precision-only
 * mechanics evidence (`measure-policy-mechanics.ts`) and prints its Markdown, or with `--out <dir>` writes `policymechanics.logical.json` and
 * `policymechanics.md`. It combines with `--run-twice` and `--profile`; it cannot be combined with `--completeness`, `--heavy`, `--write-manifest` or
 * `--entry`. Every number in it is TEST-ONLY mechanics evidence (no calibration, no recommendation); the RSP-6G-A and RSP-6G-B records are unaffected.
 *
 * Exit codes: 0 success; 2 usage error; 3 "NEW IDENTITY ISSUE" (M7 stop);
 * 4 run-twice mismatch; 1 any other failure.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { calibrate, NewIdentityIssueError, type CalibrateOptions } from "./calibrate.ts";
import { buildCorpusManifest, CORPUS, type CorpusProfile } from "./corpus.ts";
import { canonicalJsonStringify } from "./canonical-json.ts";
import { COMPLETENESS_RUN_ID, measureCompleteness, renderCompletenessMarkdown } from "./measure-completeness.ts";
import { measurePolicyMechanics, POLICY_MECHANICS_RUN_ID, renderPolicyMechanicsMarkdown } from "./measure-policy-mechanics.ts";
import { buildCompletenessToolchain, buildPolicyMechanicsToolchain } from "./recipes.ts";
import { createHarnessRunner } from "./jobs.ts";
import { sha256OfCanonicalJson } from "./canonical-json.ts";
import { compareLogicalEvidence, logicalDigest, logicalJson, projectLogicalEvidence, renderMarkdown, type CalibrationReport } from "./report.ts";

export interface ParsedArguments {
  readonly profile: CorpusProfile;
  readonly heavy: boolean;
  readonly outDirectory: string | undefined;
  readonly writeManifest: boolean;
  readonly runTwice: boolean;
  readonly entryIds: readonly string[];
  readonly completeness: boolean;
  /** RSP-6G-C: the separate policy-mechanics evidence mode. */
  readonly policyMechanics: boolean;
}

export class UsageError extends Error {
  public constructor(message: string) {
    super(message);
    this.name = "UsageError";
  }
}

const PROFILES: readonly CorpusProfile[] = ["smoke", "standard", "extended"];

export function parseArguments(argv: readonly string[]): ParsedArguments {
  let profile: CorpusProfile = "standard";
  let heavy = false;
  let outDirectory: string | undefined;
  let writeManifest = false;
  let runTwice = false;
  let completeness = false;
  let policyMechanics = false;
  const entryIds: string[] = [];
  for (let index = 0; index < argv.length; index += 1) {
    const argument = argv[index];
    switch (argument) {
      case "--profile": {
        const value = argv[index + 1];
        if (value === undefined || !(PROFILES as readonly string[]).includes(value)) throw new UsageError(`--profile needs one of ${PROFILES.join(", ")}`);
        profile = value as CorpusProfile;
        index += 1;
        break;
      }
      case "--heavy":
        heavy = true;
        break;
      case "--out": {
        const value = argv[index + 1];
        if (value === undefined || value.startsWith("--")) throw new UsageError("--out needs a directory");
        outDirectory = value;
        index += 1;
        break;
      }
      case "--entry": {
        const value = argv[index + 1];
        if (value === undefined || value.startsWith("--")) throw new UsageError("--entry needs a corpus entry id");
        if (!CORPUS.some((entry) => entry.id === value)) throw new UsageError(`unknown corpus entry "${value}"`);
        entryIds.push(value);
        index += 1;
        break;
      }
      case "--write-manifest":
        writeManifest = true;
        break;
      case "--run-twice":
        runTwice = true;
        break;
      case "--completeness":
        completeness = true;
        break;
      case "--policy-mechanics":
        policyMechanics = true;
        break;
      default:
        throw new UsageError(`unknown argument "${String(argument)}"`);
    }
  }
  if (completeness && (heavy || writeManifest || entryIds.length > 0)) throw new UsageError("--completeness is a separate mode: it cannot be combined with --heavy, --write-manifest or --entry");
  if (policyMechanics && (heavy || writeManifest || entryIds.length > 0 || completeness)) throw new UsageError("--policy-mechanics is a separate mode: it cannot be combined with --completeness, --heavy, --write-manifest or --entry");
  return { profile, heavy, outDirectory, writeManifest, runTwice, entryIds, completeness, policyMechanics };
}

/** Output sinks. Injectable so tests capture output without patching the process streams (which would swallow the test runner's own reports). */
export interface CliIo {
  readonly stdout: (text: string) => void;
  readonly stderr: (text: string) => void;
}

const PROCESS_IO: CliIo = {
  stdout: (text) => {
    process.stdout.write(text);
  },
  stderr: (text) => {
    process.stderr.write(text);
  },
};

/** RSP-6G-B: the separate completeness mode (B1 cleanup / B2 attribute-quantization evidence). */
async function runCompletenessMode(parsed: ParsedArguments, io: CliIo, log: (line: string) => void): Promise<number> {
  const measureOnce = (): ReturnType<typeof measureCompleteness> => measureCompleteness({ runner: createHarnessRunner(), toolchain: buildCompletenessToolchain(), runId: COMPLETENESS_RUN_ID, profile: parsed.profile }, log);
  const logical = await measureOnce();
  const digest = sha256OfCanonicalJson(logical);
  if (parsed.runTwice) {
    log("run-twice: measuring again");
    const second = sha256OfCanonicalJson(await measureOnce());
    io.stdout(`run-twice completeness logical equality: ${second === digest ? "EQUAL" : "DIFFERENT"} (${digest} / ${second})\n`);
    if (second !== digest) return 4;
  }
  const markdown = renderCompletenessMarkdown(logical);
  if (parsed.outDirectory === undefined) {
    io.stdout(`${markdown}\n`);
    return 0;
  }
  mkdirSync(parsed.outDirectory, { recursive: true });
  writeFileSync(join(parsed.outDirectory, "completeness.logical.json"), `${canonicalJsonStringify(logical, 2)}\n`);
  writeFileSync(join(parsed.outDirectory, "completeness.md"), `${markdown}\n`);
  io.stdout(`wrote completeness.logical.json and completeness.md to ${parsed.outDirectory}\nlogical digest ${digest}\n`);
  return 0;
}

/**
 * RSP-6G-C: the separate policy-mechanics mode. Logical evidence only is hashed and written; wall-clock timing is never part of it. With
 * `--run-twice` the whole measurement runs a second time and the two logical records must be canonical-JSON equal (exit 4 otherwise).
 */
async function runPolicyMechanicsMode(parsed: ParsedArguments, io: CliIo, log: (line: string) => void): Promise<number> {
  const measureOnce = (): ReturnType<typeof measurePolicyMechanics> => measurePolicyMechanics({ runner: createHarnessRunner(), toolchain: buildPolicyMechanicsToolchain(), runId: POLICY_MECHANICS_RUN_ID, profile: parsed.profile }, log);
  const logical = await measureOnce();
  const digest = sha256OfCanonicalJson(logical);
  if (parsed.runTwice) {
    log("run-twice: measuring again");
    const second = sha256OfCanonicalJson(await measureOnce());
    io.stdout(`run-twice policy-mechanics logical equality: ${second === digest ? "EQUAL" : "DIFFERENT"} (${digest} / ${second})\n`);
    if (second !== digest) return 4;
  }
  const markdown = renderPolicyMechanicsMarkdown(logical);
  if (parsed.outDirectory === undefined) {
    io.stdout(`${markdown}\n`);
    return 0;
  }
  mkdirSync(parsed.outDirectory, { recursive: true });
  writeFileSync(join(parsed.outDirectory, "policymechanics.logical.json"), `${canonicalJsonStringify(logical, 2)}\n`);
  writeFileSync(join(parsed.outDirectory, "policymechanics.md"), `${markdown}\n`);
  io.stdout(`wrote policymechanics.logical.json and policymechanics.md to ${parsed.outDirectory}\nlogical digest ${digest}\n`);
  return 0;
}

export async function main(argv: readonly string[], io: CliIo = PROCESS_IO): Promise<number> {
  const stderrLog = (line: string): void => {
    io.stderr(`[geometry:calibrate] ${line}\n`);
  };
  let parsed: ParsedArguments;
  try {
    parsed = parseArguments(argv);
  } catch (error) {
    if (error instanceof UsageError) {
      io.stderr(`${error.message}\n`);
      return 2;
    }
    throw error;
  }
  if (parsed.writeManifest) {
    const path = fileURLToPath(new URL("./corpus-manifest.json", import.meta.url));
    writeFileSync(path, `${canonicalJsonStringify(buildCorpusManifest(), 2)}\n`);
    stderrLog(`wrote ${path}`);
    return 0;
  }
  if (parsed.completeness) return runCompletenessMode(parsed, io, stderrLog);
  if (parsed.policyMechanics) return runPolicyMechanicsMode(parsed, io, stderrLog);
  const options: CalibrateOptions = { profile: parsed.profile, heavy: parsed.heavy, ...(parsed.entryIds.length > 0 ? { entryIds: parsed.entryIds } : {}), log: stderrLog };
  let report: CalibrationReport;
  try {
    report = await calibrate(options);
  } catch (error) {
    if (error instanceof NewIdentityIssueError) {
      io.stderr(`${error.message}\n`);
      io.stdout(`${JSON.stringify(error.evidence, null, 2)}\n`);
      return 3;
    }
    throw error;
  }
  if (parsed.runTwice) {
    stderrLog("run-twice: measuring again");
    const second = await calibrate(options);
    const comparison = compareLogicalEvidence(report, second);
    io.stdout(`run-twice logical equality: ${comparison.logicalEqual ? "EQUAL" : "DIFFERENT"} (${comparison.digestA} / ${comparison.digestB})\n`);
    if (!comparison.logicalEqual) {
      io.stderr(`first difference at ${comparison.firstDifference ?? "?"}\n`);
      return 4;
    }
  }
  const projection = projectLogicalEvidence(report);
  const markdown = renderMarkdown(report);
  if (parsed.outDirectory === undefined) {
    io.stdout(`${markdown}\n`);
    return 0;
  }
  mkdirSync(parsed.outDirectory, { recursive: true });
  writeFileSync(join(parsed.outDirectory, "calibration.logical.json"), `${logicalJson(projection)}\n`);
  writeFileSync(join(parsed.outDirectory, "calibration.diagnostic.json"), `${canonicalJsonStringify(report.diagnostic, 2)}\n`);
  writeFileSync(join(parsed.outDirectory, "calibration.md"), `${markdown}\n`);
  io.stdout(`wrote calibration.logical.json, calibration.diagnostic.json and calibration.md to ${parsed.outDirectory}\nlogical digest ${logicalDigest(projection)}\n`);
  return 0;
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
