/**
 * RSP-6G-D test group CLI: argument handling and the small pure helpers of the separate D command. No measurement, no child process, and file I/O only
 * inside a temporary directory (CLI9): the long-running modes are exercised by the explicit commands (calibrate and heavy), never by `pnpm test`.
 */
import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

import {
  D_EVIDENCE_FILE_NAME,
  D_HEAVY_ARTIFACT_VERSION,
  DUsageError,
  baselineDeepAnalysisBudgets,
  budgetExitCode,
  differingBlocks,
  differingStages,
  firstDifferingBlock,
  harnessBudgetProfile,
  main,
  parseDArguments,
  parseHeavyArtifact,
  rasterEdgeFromEvidenceText,
} from "./d-cli.ts";
import type { DCalibrationEvidence } from "./d-evidence.ts";
import type { DExecutionHeavyRecord } from "./d-execution.ts";
import { D_BUDGET_COUNT_FACTOR, dBudgets } from "./d-measure-core.ts";
import { D_HEAVY_VERSION } from "./d-heavy-mechanics.ts";

function capture(): { readonly io: { stdout: (text: string) => void; stderr: (text: string) => void }; readonly out: string[]; readonly err: string[] } {
  const out: string[] = [];
  const err: string[] = [];
  return { io: { stdout: (text) => void out.push(text), stderr: (text) => void err.push(text) }, out, err };
}

void test("CLI1: calibrate is the default mode and every option has an explicit flag (no hidden default)", () => {
  const parsed = parseDArguments([]);
  assert.equal(parsed.heavy, false);
  assert.equal(parsed.cacheDirectory, undefined);
  assert.equal(parsed.heavyInput, undefined);
  assert.equal(parsed.outDirectory, undefined);
  assert.equal(parsed.runTwice, false);
  const full = parseDArguments(["--cache-dir", "c", "--heavy-input", "h.json", "--out", "o", "--run-twice"]);
  assert.deepEqual([full.cacheDirectory, full.heavyInput, full.outDirectory, full.runTwice], ["c", "h.json", "o", true]);
});

void test("CLI2: heavy mode is separate: it needs the calibration evidence and an output file, and cannot be combined with calibrate options", () => {
  assert.throws(() => parseDArguments(["--heavy"]), DUsageError);
  assert.throws(() => parseDArguments(["--heavy", "--evidence", "e.json"]), DUsageError);
  assert.throws(() => parseDArguments(["--heavy", "--evidence", "e.json", "--heavy-out", "h.json", "--run-twice"]), DUsageError);
  assert.throws(() => parseDArguments(["--heavy", "--evidence", "e.json", "--heavy-out", "h.json", "--cache-dir", "c"]), DUsageError);
  const parsed = parseDArguments(["--heavy", "--evidence", "e.json", "--heavy-out", "h.json"]);
  assert.equal(parsed.heavy, true);
  assert.equal(parsed.evidenceFile, "e.json");
  assert.equal(parsed.heavyOut, "h.json");
  assert.throws(() => parseDArguments(["--evidence", "e.json"]), DUsageError);
  assert.throws(() => parseDArguments(["--heavy-out", "h.json"]), DUsageError);
});

void test("CLI3: unknown arguments and value-less flags are usage errors (exit code 2), never silently ignored", async () => {
  assert.throws(() => parseDArguments(["--nope"]), DUsageError);
  assert.throws(() => parseDArguments(["--out"]), DUsageError);
  assert.throws(() => parseDArguments(["--out", "--run-twice"]), DUsageError);
  const sink = capture();
  assert.equal(await main(["--nope"], sink.io), 2);
  assert.match(sink.err.join(""), /unknown argument/);
  assert.equal(sink.out.join(""), "");
});

void test("CLI4: the heavy input must be a recorded artifact of the declared versions", () => {
  assert.throws(() => parseHeavyArtifact("{}"), DUsageError);
  assert.throws(() => parseHeavyArtifact(JSON.stringify({ artifactVersion: "other", heavy: {} })), DUsageError);
  assert.throws(() => parseHeavyArtifact(JSON.stringify({ artifactVersion: D_HEAVY_ARTIFACT_VERSION, heavy: { version: "other" } })), DUsageError);
  const record = parseHeavyArtifact(JSON.stringify({ artifactVersion: D_HEAVY_ARTIFACT_VERSION, recordedAtUtc: "SIMULATED", heavy: { version: D_HEAVY_VERSION, marker: "SIMULATED" } }));
  assert.equal(record.version, D_HEAVY_VERSION);
});

void test("CLI5: the heavy raster edge is READ from the calibration evidence; a missing or malformed value is refused", () => {
  const evidence = (value: unknown): string => JSON.stringify({ parameters: [{ family: "rasterEdge", value: 128 }, { family: "rasterEdge.UNSPECIFIED", value }] });
  assert.equal(rasterEdgeFromEvidenceText(evidence(256)), 256);
  assert.throws(() => rasterEdgeFromEvidenceText(evidence(null)), DUsageError);
  assert.throws(() => rasterEdgeFromEvidenceText(evidence(0)), DUsageError);
  assert.throws(() => rasterEdgeFromEvidenceText(evidence(12.5)), DUsageError);
  assert.throws(() => rasterEdgeFromEvidenceText(JSON.stringify({ parameters: [] })), DUsageError);
});

void test("CLI6: the budget profile is READ from the harness derivation the measurements ran under", () => {
  const profile = harnessBudgetProfile();
  assert.equal(profile.countFactor, D_BUDGET_COUNT_FACTOR);
  const counts = { triangleCount: 4000, vertexCount: 2000 };
  const budgets = dBudgets(counts);
  assert.equal(profile.attributeScalarsPerVertex * counts.vertexCount * D_BUDGET_COUNT_FACTOR, budgets.preservation.maxAttributeScalarCount);
});

void test("CLI8: emit-catalog is a separate mode: it needs the evidence and an explicit module path and combines with nothing else", () => {
  assert.throws(() => parseDArguments(["--emit-catalog"]), DUsageError);
  assert.throws(() => parseDArguments(["--emit-catalog", "--evidence", "e.json"]), DUsageError);
  assert.throws(() => parseDArguments(["--emit-catalog", "--catalog-out", "c.ts"]), DUsageError);
  assert.throws(() => parseDArguments(["--emit-catalog", "--evidence", "e.json", "--catalog-out", "c.ts", "--heavy"]), DUsageError);
  assert.throws(() => parseDArguments(["--emit-catalog", "--evidence", "e.json", "--catalog-out", "c.ts", "--run-twice"]), DUsageError);
  assert.throws(() => parseDArguments(["--emit-catalog", "--evidence", "e.json", "--catalog-out", "c.ts", "--out", "o"]), DUsageError);
  assert.throws(() => parseDArguments(["--catalog-out", "c.ts"]), DUsageError);
  const parsed = parseDArguments(["--emit-catalog", "--evidence", "e.json", "--catalog-out", "c.ts"]);
  assert.equal(parsed.emitCatalog, true);
  assert.equal(parsed.evidenceFile, "e.json");
  assert.equal(parsed.catalogOut, "c.ts");
  assert.equal(parsed.heavy, false);
});

void test("CLI9: emit-catalog refuses evidence the generator cannot express (exit code 2) and writes nothing", async () => {
  const directory = mkdtempSync(join(tmpdir(), "rsp6gd-cli-"));
  try {
    const evidenceFile = join(directory, "evidence.json");
    const catalogOut = join(directory, "catalog.ts");
    writeFileSync(evidenceFile, JSON.stringify({ parameters: [{ parameterId: "p", family: "f", role: null, relevance: null, context: null, value: 1, units: "U", status: "NOT_A_STATUS", derivation: "MEASURED", fixtureIds: [], bindingFixtureIds: [], testedCandidateValues: [], selectedCandidate: 1, selectionRule: "r", measurementDigest: "m", limitation: null }], candidateGrids: {}, logicalDigest: "d" }));
    const sink = capture();
    assert.equal(await main(["--emit-catalog", "--evidence", evidenceFile, "--catalog-out", catalogOut], sink.io), 2);
    assert.match(sink.err.join(""), /cannot be expressed as a catalog/);
    assert.equal(existsSync(catalogOut), false);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

void test("CLI10: the derivation baseline is the budgets the recorded ladder ran under (not the production constants that may since have been updated)", () => {
  const production = { perPrimitive: 200_000, cumulativePerSource: 2_000_000 };
  assert.deepEqual(baselineDeepAnalysisBudgets(null, production), production);
  const heavy = { version: "v", childConfig: { rasterEdge: 256, deepPerPrimitive: 500_000, deepCumulative: 2_000_000 } } as unknown as DExecutionHeavyRecord;
  assert.deepEqual(baselineDeepAnalysisBudgets(heavy, production), { perPrimitive: 500_000, cumulativePerSource: 2_000_000 });
});

void test("CLI11: validate-catalog is a separate mode: it needs the evidence, takes an optional report path and combines with nothing else", () => {
  assert.throws(() => parseDArguments(["--validate-catalog"]), DUsageError);
  assert.throws(() => parseDArguments(["--validate-catalog", "--evidence", "e.json", "--heavy"]), DUsageError);
  assert.throws(() => parseDArguments(["--validate-catalog", "--evidence", "e.json", "--emit-catalog", "--catalog-out", "c.ts"]), DUsageError);
  assert.throws(() => parseDArguments(["--validate-catalog", "--evidence", "e.json", "--run-twice"]), DUsageError);
  assert.throws(() => parseDArguments(["--validate-catalog", "--evidence", "e.json", "--out", "o"]), DUsageError);
  assert.throws(() => parseDArguments(["--validation-out", "v.json"]), DUsageError);
  const parsed = parseDArguments(["--validate-catalog", "--evidence", "e.json", "--validation-out", "v.json"]);
  assert.equal(parsed.validateCatalog, true);
  assert.equal(parsed.evidenceFile, "e.json");
  assert.equal(parsed.validationOut, "v.json");
  assert.equal(parsed.heavy, false);
  assert.equal(parsed.emitCatalog, false);
  assert.equal(parseDArguments(["--validate-catalog", "--evidence", "e.json"]).validationOut, undefined);
});

void test("CLI12: validate-catalog validates the shipped catalog against the committed evidence (exit 0) and refuses a doctored evidence file (exit 5)", async () => {
  const directory = mkdtempSync(join(tmpdir(), "rsp6gd-cli-validate-"));
  try {
    const committed = readFileSync(join(fileURLToPath(new URL(".", import.meta.url)), D_EVIDENCE_FILE_NAME), "utf8");
    const evidenceFile = join(directory, "evidence.json");
    const reportFile = join(directory, "validation.json");
    writeFileSync(evidenceFile, committed);
    const ok = capture();
    assert.equal(await main(["--validate-catalog", "--evidence", evidenceFile, "--validation-out", reportFile], ok.io), 0);
    assert.match(ok.out.join(""), /^D_CATALOG_VALIDATION VALID problems=0 /);
    const report = JSON.parse(readFileSync(reportFile, "utf8")) as { readonly verdict: string; readonly problems: readonly string[] };
    assert.equal(report.verdict, "VALID");
    assert.deepEqual(report.problems, []);

    // a doctored evidence parameter no longer matches the shipped catalog
    const doctored = JSON.parse(committed) as { parameters: { parameterId: string; value: unknown }[] };
    const target = doctored.parameters.find((parameter) => parameter.parameterId.includes(".retention."));
    assert.ok(target !== undefined);
    target.value = 0.123456;
    writeFileSync(evidenceFile, JSON.stringify(doctored));
    const bad = capture();
    assert.equal(await main(["--validate-catalog", "--evidence", evidenceFile], bad.io), 5);
    assert.match(bad.out.join(""), /^D_CATALOG_VALIDATION INVALID /);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

void test("CLI13: budget-independence is a separate mode: it takes only an optional output file and combines with nothing else", () => {
  const parsed = parseDArguments(["--budget-independence", "--budget-independence-out", "b.json"]);
  assert.equal(parsed.budgetIndependence, true);
  assert.equal(parsed.budgetIndependenceOut, "b.json");
  assert.equal(parsed.heavy, false);
  assert.equal(parsed.emitCatalog, false);
  assert.equal(parsed.validateCatalog, false);
  assert.equal(parseDArguments(["--budget-independence"]).budgetIndependenceOut, undefined);
  assert.equal(parseDArguments([]).budgetIndependence, false);
  assert.throws(() => parseDArguments(["--budget-independence-out", "b.json"]), DUsageError);
  assert.throws(() => parseDArguments(["--budget-independence", "--heavy", "--evidence", "e.json", "--heavy-out", "h.json"]), DUsageError);
  assert.throws(() => parseDArguments(["--budget-independence", "--validate-catalog", "--evidence", "e.json"]), DUsageError);
  assert.throws(() => parseDArguments(["--budget-independence", "--emit-catalog", "--evidence", "e.json", "--catalog-out", "c.ts"]), DUsageError);
  assert.throws(() => parseDArguments(["--budget-independence", "--run-twice"]), DUsageError);
  assert.throws(() => parseDArguments(["--budget-independence", "--cache-dir", "c"]), DUsageError);
  assert.throws(() => parseDArguments(["--budget-independence", "--out", "o"]), DUsageError);
  assert.throws(() => parseDArguments(["--budget-independence", "--evidence", "e.json"]), DUsageError);
  assert.throws(() => parseDArguments(["--budget-independence", "--budget-independence-out"]), DUsageError);
  assert.equal(budgetExitCode("INDEPENDENT"), 0);
  assert.equal(budgetExitCode("NEW IDENTITY ISSUE"), 6, "a candidate that depends on the execution budget is a stop condition");
  assert.equal(budgetExitCode("INSUFFICIENT_EVIDENCE"), 7, "no evidence is not evidence of independence");
  assert.equal(budgetExitCode("NOT_MEASURED"), 7);
  assert.equal(budgetExitCode("anything else"), 7);
});

void test("CLI7: a run-twice mismatch names the first differing top-level evidence block", () => {
  const base = { evidenceVersion: "v", parameters: [{ parameterId: "a", value: 1 }], findings: [], logicalDigest: "x" } as unknown as DCalibrationEvidence;
  assert.equal(firstDifferingBlock(base, { ...base }), null);
  const changed = { ...base, parameters: [{ parameterId: "a", value: 2 }] } as unknown as DCalibrationEvidence;
  assert.equal(firstDifferingBlock(base, changed), "parameters");
  // The digest itself differs whenever any block does: it is never named as the difference (it sorts before `parameters` and used to mask it).
  const redigested: DCalibrationEvidence = { ...changed, logicalDigest: "y" };
  assert.deepEqual(differingBlocks(base, redigested), ["parameters"]);
  assert.equal(firstDifferingBlock(base, redigested), "parameters");
  assert.deepEqual(differingBlocks(base, { ...base, logicalDigest: "y" }), []);
});

void test("CLI7b: a run-twice mismatch names the experiment stages whose row digest differs", () => {
  const withStages = (stages: readonly { readonly stage: string; readonly rowCount: number; readonly digest: string }[]): DCalibrationEvidence => ({ stages }) as unknown as DCalibrationEvidence;
  const first = withStages([
    { stage: "E1", rowCount: 2, digest: "a" },
    { stage: "E2", rowCount: 2, digest: "b" },
  ]);
  assert.deepEqual(differingStages(first, first), []);
  assert.deepEqual(
    differingStages(
      first,
      withStages([
        { stage: "E1", rowCount: 2, digest: "a" },
        { stage: "E2", rowCount: 2, digest: "c" },
        { stage: "E3", rowCount: 1, digest: "d" },
      ]),
    ),
    ["E2", "E3"],
  );
});
