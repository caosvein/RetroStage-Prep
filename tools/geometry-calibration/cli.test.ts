/**
 * Test category: the `geometry:calibrate` developer command: argument
 * parsing, safe defaults (nothing written without --out, no heavy work
 * without --heavy), and the guarantee that canonical validation can never
 * reach heavy mode.
 */
import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

import { UsageError, isEntryPoint, main, parseArguments } from "./cli.ts";

const here = fileURLToPath(new URL(".", import.meta.url));
const repoRoot = join(here, "..", "..");

/** Runs `main` with injected sinks (never patches the process streams: that would swallow the test runner's own reports). */
async function runCli(argv: readonly string[]): Promise<{ readonly code: number; readonly stdout: string; readonly stderr: string }> {
  const out: string[] = [];
  const err: string[] = [];
  const code = await main(argv, {
    stdout: (text) => {
      out.push(text);
    },
    stderr: (text) => {
      err.push(text);
    },
  });
  return { code, stdout: out.join(""), stderr: err.join("") };
}

void test("defaults: standard profile, normal mode, nothing written, no run-twice", () => {
  assert.deepEqual(parseArguments([]), { profile: "standard", heavy: false, outDirectory: undefined, writeManifest: false, runTwice: false, entryIds: [], completeness: false, policyMechanics: false });
});

void test("flags are parsed and heavy mode needs its own explicit flag", () => {
  const parsed = parseArguments(["--profile", "smoke", "--heavy", "--out", "some-dir", "--run-twice", "--entry", "L0-cube-shared-corners-12", "--write-manifest"]);
  assert.equal(parsed.profile, "smoke");
  assert.equal(parsed.heavy, true);
  assert.equal(parsed.outDirectory, "some-dir");
  assert.equal(parsed.runTwice, true);
  assert.equal(parsed.writeManifest, true);
  assert.deepEqual(parsed.entryIds, ["L0-cube-shared-corners-12"]);
  assert.equal(parseArguments(["--profile", "extended"]).heavy, false, "a larger profile never implies heavy mode");
});

void test("--completeness is a separate mode: it parses, it never implies heavy mode, and it refuses to combine with --heavy, --write-manifest or --entry", () => {
  const parsed = parseArguments(["--profile", "smoke", "--completeness", "--run-twice", "--out", "some-dir"]);
  assert.equal(parsed.completeness, true);
  assert.equal(parsed.heavy, false);
  assert.equal(parsed.runTwice, true);
  assert.equal(parseArguments([]).completeness, false, "the default run is the RSP-6G-A report");
  assert.throws(() => parseArguments(["--completeness", "--heavy"]), UsageError);
  assert.throws(() => parseArguments(["--completeness", "--write-manifest"]), UsageError);
  assert.throws(() => parseArguments(["--completeness", "--entry", "L0-cube-shared-corners-12"]), UsageError);
});

void test("--policy-mechanics is the RSP-6G-C mode: it parses, it never implies heavy mode, and it refuses to combine with --completeness, --heavy, --write-manifest or --entry", () => {
  const parsed = parseArguments(["--profile", "smoke", "--policy-mechanics", "--run-twice", "--out", "some-dir"]);
  assert.equal(parsed.policyMechanics, true);
  assert.equal(parsed.completeness, false);
  assert.equal(parsed.heavy, false);
  assert.equal(parsed.runTwice, true);
  assert.equal(parseArguments([]).policyMechanics, false, "the default run is the RSP-6G-A report");
  assert.equal(parseArguments(["--completeness"]).policyMechanics, false, "the completeness run is the RSP-6G-B report");
  assert.throws(() => parseArguments(["--policy-mechanics", "--completeness"]), UsageError);
  assert.throws(() => parseArguments(["--policy-mechanics", "--heavy"]), UsageError);
  assert.throws(() => parseArguments(["--policy-mechanics", "--write-manifest"]), UsageError);
  assert.throws(() => parseArguments(["--policy-mechanics", "--entry", "L0-cube-shared-corners-12"]), UsageError);
});

void test("bad arguments are usage errors", () => {
  assert.throws(() => parseArguments(["--profile"]), UsageError);
  assert.throws(() => parseArguments(["--profile", "huge"]), UsageError);
  assert.throws(() => parseArguments(["--out"]), UsageError);
  assert.throws(() => parseArguments(["--out", "--heavy"]), UsageError);
  assert.throws(() => parseArguments(["--entry", "no-such-entry"]), UsageError);
  assert.throws(() => parseArguments(["--frobnicate"]), UsageError);
});

void test("main returns exit code 2 for a usage error and prints the message to stderr only", async () => {
  const { code, stdout, stderr } = await runCli(["--profile", "huge"]);
  assert.equal(code, 2);
  assert.equal(stdout, "");
  assert.match(stderr, /--profile needs one of/);
});

void test("importing the CLI module does not start a run (not the process entry point)", () => {
  assert.equal(isEntryPoint(), false);
});

void test("a default run measures, prints the Markdown report to stdout and writes no file", async () => {
  const before = readdirSync(here).sort();
  const { code, stdout } = await runCli(["--profile", "smoke", "--entry", "L0-cube-shared-corners-12"]);
  assert.equal(code, 0);
  assert.match(stdout, /THIS IS NOT RSP-19 GOLDEN TRANSLATION CORPUS V1/);
  assert.match(stdout, /TEST-ONLY PARAMETER GRID/);
  assert.match(stdout, /mode NORMAL/);
  assert.match(stdout, /Not run: heavy mode not requested/);
  assert.deepEqual(readdirSync(here).sort(), before, "no file may appear next to the harness");
});

void test("--out writes the logical JSON, the diagnostic JSON and the Markdown table, and --run-twice reports equality", async () => {
  const out = mkdtempSync(join(tmpdir(), "rsp6ga-cli-"));
  try {
    const { code, stdout } = await runCli(["--profile", "smoke", "--entry", "L0-cube-shared-corners-12", "--out", out, "--run-twice"]);
    assert.equal(code, 0);
    assert.match(stdout, /run-twice logical equality: EQUAL/);
    assert.deepEqual(readdirSync(out).sort(), ["calibration.diagnostic.json", "calibration.logical.json", "calibration.md"]);
    const logicalText = readFileSync(join(out, "calibration.logical.json"), "utf8");
    assert.doesNotMatch(logicalText, /wallMs|inspectionMs|preparationMs/);
    const diagnostic = JSON.parse(readFileSync(join(out, "calibration.diagnostic.json"), "utf8")) as { readonly environment: { readonly nodeVersion: string } };
    assert.equal(diagnostic.environment.nodeVersion, process.version);
  } finally {
    rmSync(out, { recursive: true, force: true });
  }
});

void test("canonical validation cannot reach heavy mode: no script other than the explicit heavy one passes --heavy, and validate/test never call the calibrate command", () => {
  const packageJson = JSON.parse(readFileSync(join(repoRoot, "package.json"), "utf8")) as { readonly scripts: Readonly<Record<string, string>> };
  const scripts = packageJson.scripts;
  const heavyScripts = Object.entries(scripts).filter(([, command]) => command.includes("--heavy")).map(([name]) => name);
  // RSP-6G-D adds one explicit heavy script of its own (the D progressive ladder); no other script may pass --heavy.
  assert.deepEqual([...heavyScripts].sort(), ["geometry:calibrate:heavy", "geometry:calibration:heavy"]);
  assert.match(scripts["geometry:calibrate"] ?? "", /tools\/geometry-calibration\/cli\.ts/);
  assert.doesNotMatch(scripts["geometry:calibrate"] ?? "", /--heavy/);
  assert.match(scripts["geometry:calibration:heavy"] ?? "", /tools\/geometry-calibration\/d-cli\.ts --heavy/);
  assert.match(scripts["geometry:calibration:d"] ?? "", /tools\/geometry-calibration\/d-cli\.ts/);
  assert.doesNotMatch(scripts["geometry:calibration:d"] ?? "", /--heavy/);
  for (const name of ["validate", "test", "build", "typecheck", "lint", "build:packages"]) {
    assert.doesNotMatch(scripts[name] ?? "", /geometry:calibrat|tools\/geometry-calibration\/(?:d-)?cli\.ts/, `${name} must not run a calibration command`);
  }
  assert.ok(!existsSync(join(here, "calibration.md")), "no report is committed beside the harness");
});
