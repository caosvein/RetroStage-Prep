/**
 * Test category: static scope guards for the RSP-6G-D calibration modules. D is calibration + pre-recipe policy: its logical modules (protocol, selection,
 * derivation, evidence assembly, heavy-ladder mechanics) are pure; only a small, named set of D modules touches the file system, spawns a child process or
 * reads a clock; no D module knows an aesthetic profile; and D reaches production only through the built package entry points.
 */
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const here = fileURLToPath(new URL(".", import.meta.url));
const repoRoot = join(here, "..", "..");
const read = (name: string): string => readFileSync(join(here, name), "utf8");

/** Strips comments so a rule is judged on code, not on prose that names the forbidden thing. */
function code(text: string): string {
  return text.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");
}

const dModules = readdirSync(here).filter((name) => (name.startsWith("d-") || name === "deviation-probe.ts") && name.endsWith(".ts") && !name.endsWith(".test.ts"));

/** D modules that are PURE: no clock, randomness, process identity, file system, child process or environment read. */
const PURE_D_MODULES: readonly string[] = ["d-protocol.ts", "d-derive.ts", "d-selection.ts", "d-selection-gates.ts", "d-selection-precision.ts", "d-selection-distinguish.ts", "d-chain.ts", "d-evidence.ts", "d-sensitivity.ts", "d-heavy-mechanics.ts", "d-execution.ts", "d-report.ts", "d-declared.ts", "d-catalog-generator.ts", "d-catalog-validation.ts", "d-budget-compare.ts"];

/** D modules that measure on this host and therefore read a clock (their timings are diagnostics, never logical evidence). */
const TIMING_D_MODULES: readonly string[] = ["d-pipeline.ts", "d-heavy-child.ts", "d-heavy-runner.ts"];

void test("D has modules to guard, and every pure module exists", () => {
  assert.ok(dModules.length >= 15, `found ${String(dModules.length)} D modules`);
  for (const name of PURE_D_MODULES) assert.ok(dModules.includes(name), `${name} exists`);
});

void test("pure D modules read no clock, randomness, process identity, environment, file system or child process", () => {
  for (const name of PURE_D_MODULES) {
    const text = code(read(name));
    assert.doesNotMatch(text, /Date\.now|new Date|Math\.random|performance\.now|process\.hrtime|process\.pid|process\.env|process\.memoryUsage|randomUUID|os\.hostname|hostname\(|os\.totalmem|os\.cpus/, `${name}: clock / randomness / environment`);
    assert.doesNotMatch(text, /from\s+"node:(?:fs|fs\/promises|child_process|worker_threads|os|net|http|https)"/, `${name}: I/O import`);
  }
});

void test("the file-writing and file-reading D modules are exactly the named ones", () => {
  const writers = dModules.filter((name) => /writeFileSync|writeFile\(|appendFileSync|mkdirSync|rmSync|unlinkSync|createWriteStream|renameSync/.test(code(read(name))));
  assert.deepEqual(writers.sort(), ["d-stage-store.ts", ...(existsSync(join(here, "d-cli.ts")) ? ["d-cli.ts"] : [])].sort());
  const fsImporters = dModules.filter((name) => /from\s+"node:fs(?:\/promises)?"/.test(code(read(name))));
  assert.deepEqual(fsImporters.sort(), ["d-stage-store.ts", ...(existsSync(join(here, "d-cli.ts")) ? ["d-cli.ts"] : [])].sort());
});

void test("only the heavy runner (and the D CLI) spawns a process, and only the timing modules read a clock", () => {
  const spawners = dModules.filter((name) => /from\s+"node:child_process"/.test(code(read(name))));
  assert.deepEqual(spawners.sort(), ["d-heavy-runner.ts"], "the isolated child process is started in exactly one place");
  const clockReaders = dModules.filter((name) => /Date\.now|new Date|performance\.now|process\.hrtime/.test(code(read(name))));
  for (const name of clockReaders) assert.ok(TIMING_D_MODULES.includes(name) || name === "d-cli.ts", `${name} reads a clock but is not a declared timing module`);
});

void test("no D module reads a random source or a process id into a result", () => {
  for (const name of dModules) {
    assert.doesNotMatch(code(read(name)), /Math\.random|randomUUID|process\.pid|os\.hostname|hostname\(/, name);
  }
});

void test("no D module or policy source maps an aesthetic profile, a default tier or a recommendation (RSP-6G-E / RSP-10 own those)", () => {
  const sources: { readonly label: string; readonly text: string }[] = dModules.map((name) => ({ label: name, text: code(read(name)) }));
  const geometrySrc = join(repoRoot, "packages", "geometry", "src");
  for (const name of ["geometry-policy-types.ts", "geometry-policy-version.ts", "geometry-policy-resolver.ts", "geometry-policy-catalog.ts", "geometry-information-budget.ts"]) {
    if (existsSync(join(geometrySrc, name))) sources.push({ label: `geometry/${name}`, text: code(readFileSync(join(geometrySrc, name), "utf8")) });
  }
  const intakeSrc = join(repoRoot, "packages", "intake", "src");
  for (const name of ["geometry-calibrated-recipe-builder.ts", "geometry-admission-policy.ts"]) {
    if (existsSync(join(intakeSrc, name))) sources.push({ label: `intake/${name}`, text: code(readFileSync(join(intakeSrc, name), "utf8")) });
  }
  assert.ok(sources.length >= 20);
  for (const { label, text } of sources) {
    assert.doesNotMatch(text, /Brutalist|Early-PS2|PS1 Survival|PSX Raw|profileId|aestheticProfile|selectedProfile/i, `${label}: aesthetic profile mapping`);
    assert.doesNotMatch(text, /\bRECOMMENDABLE\b|recommendedTier|bestTier|rankCandidates|autoAdopt|autoSelect/i, `${label}: recommendation / best-tier / auto-selection`);
    assert.doesNotMatch(text, /candidateDisposition\s*[:=]\s*"/, `${label}: candidateDisposition evaluation belongs to RSP-6G-E`);
  }
});

void test("the D grid is declared as calibration candidates, never as defaults, production values or console presets", () => {
  const protocol = read("d-protocol.ts");
  assert.match(protocol, /rsp6gd\.calibrationGrid\.v1/);
  assert.match(protocol, /CALIBRATED_ON_RSP6_GEOMETRY_GOLDEN_SUBSET_V1/);
  assert.doesNotMatch(code(protocol), /\bDEFAULT_TIER\b|defaultTier|defaultPrecision|PRODUCTION_/i);
});

void test("D adds no dependency and edits no forbidden path by construction (no D module imports a package by name)", () => {
  for (const name of dModules) {
    const text = code(read(name));
    assert.doesNotMatch(text, /@retrostage-prep\//, `${name} must use ./built-packages.ts`);
    assert.doesNotMatch(text, /from\s+"(?!node:|\.\/|\.\.\/\.\.\/packages\/)[^"]+"/, `${name}: only node built-ins and local files may be imported`);
  }
});
