/**
 * Test category: RSP-6G-D CORR1 (Blocker 1) -- the bounded, deterministic, TEST_ONLY SCALE PROBE (`d-scale-probe.ts`). The probe runs the REAL position quantizer,
 * the REAL final-geometry integrity measurement and the REAL scale-risk evidence builder over declared scale contexts; these tests pin the declaration (made
 * before the run), every measured invariant and the stated limits. The probe is pure, so each assertion is on a value the probe itself measured.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { geometry } from "./built-packages.ts";
import { D_POSITION_STEP_DIAGONAL_FRACTION_CANDIDATES } from "./d-protocol.ts";
import { D_SCALE_PROBE_CASES, D_SCALE_PROBE_STEP_DIAGONAL_FRACTIONS, D_SCALE_PROBE_VERSION, measureScaleRiskCalibration, type DScaleProbeRow } from "./d-scale-probe.ts";

const block = measureScaleRiskCalibration();
const FINEST_FRACTION_ROW = D_SCALE_PROBE_STEP_DIAGONAL_FRACTIONS[0];

function rowOf(caseId: string, fraction: number | undefined = FINEST_FRACTION_ROW): DScaleProbeRow {
  const row = block.rows.find((candidate) => candidate.caseId === caseId && candidate.stepDiagonalFraction === fraction);
  assert.ok(row !== undefined, `${caseId} @ ${String(fraction)}`);
  return row;
}

function onlyOccurrence(row: DScaleProbeRow): NonNullable<DScaleProbeRow["occurrences"]>[number] {
  const occurrence = row.occurrences?.[0];
  assert.ok(occurrence !== undefined, `${row.caseId} has an occurrence`);
  return occurrence;
}

void test("SP1: the probe is declared before it runs -- the required cases, TEST_ONLY, step fractions drawn from the D position grid, versioned", () => {
  const ids = D_SCALE_PROBE_CASES.map((declaration) => declaration.caseId);
  for (const required of ["IDENTITY", "UNIFORM_ENLARGEMENT_X8", "UNIFORM_REDUCTION_X0_125", "NON_UNIFORM_1_4_0_25", "SAME_MESH_MULTI_CONTEXT", "SCALE_NOT_SUPPLIED", "CORPUS_INSTANCED_SCALED_NODES", "CORPUS_NON_UNIFORM_SCALE_TORUS"]) {
    assert.ok(ids.includes(required), required);
  }
  assert.equal(new Set(ids).size, ids.length, "unique case ids");
  assert.equal(block.testOnly, true);
  assert.equal(block.probeVersion, D_SCALE_PROBE_VERSION);
  assert.equal(block.scaleEvidenceVersion, "rsp6g.meshLocalPrecisionScaleEvidence.v1");
  for (const fraction of D_SCALE_PROBE_STEP_DIAGONAL_FRACTIONS) assert.ok(D_POSITION_STEP_DIAGONAL_FRACTION_CANDIDATES.includes(fraction), `fraction ${String(fraction)} is a member of the D position-step grid`);
  assert.equal(block.rows.length, D_SCALE_PROBE_CASES.length * D_SCALE_PROBE_STEP_DIAGONAL_FRACTIONS.length);
  assert.deepEqual(block.declaration.stepDiagonalFractions, D_SCALE_PROBE_STEP_DIAGONAL_FRACTIONS);
});

void test("SP2: every probe invariant holds (candidate bytes scale-independent, source unchanged, repeatable, within the half-step bound and the prediction, unit benign, non-unit reviewed, unsupplied NOT_MEASURED)", () => {
  for (const [name, value] of Object.entries(block.invariants)) assert.equal(value, true, name);
});

void test("SP3: identity scale is benign and unit -- no diagnostic, amplification 1", () => {
  for (const fraction of D_SCALE_PROBE_STEP_DIAGONAL_FRACTIONS) {
    const row = rowOf("IDENTITY", fraction);
    assert.equal(row.scaleEvidenceStatus, "SCALE_MEASURED_UNIT");
    assert.equal(row.scaleEvidenceAvailability, "MEASURED");
    assert.deepEqual(row.diagnosticCodes, []);
    const occurrence = onlyOccurrence(row);
    assert.equal(occurrence.contextKind, "UNIT");
    assert.equal(occurrence.amplificationVsIdentity, 1);
  }
});

void test("SP4: one uniform enlargement multiplies the world displacement (x8), one uniform reduction divides it (x0.125) -- measured, and both carry the review diagnostic", () => {
  for (const fraction of D_SCALE_PROBE_STEP_DIAGONAL_FRACTIONS) {
    const identity = onlyOccurrence(rowOf("IDENTITY", fraction));
    const enlarged = onlyOccurrence(rowOf("UNIFORM_ENLARGEMENT_X8", fraction));
    const reduced = onlyOccurrence(rowOf("UNIFORM_REDUCTION_X0_125", fraction));
    assert.ok(enlarged.worldMaxDisplacement > identity.worldMaxDisplacement, "enlargement increases the world effect");
    assert.ok(reduced.worldMaxDisplacement < identity.worldMaxDisplacement, "reduction decreases the world effect");
    assert.ok(Math.abs((enlarged.amplificationVsIdentity ?? Number.NaN) - 8) < 1e-6, `enlargement amplification ${String(enlarged.amplificationVsIdentity)}`);
    assert.ok(Math.abs((reduced.amplificationVsIdentity ?? Number.NaN) - 0.125) < 1e-6, `reduction amplification ${String(reduced.amplificationVsIdentity)}`);
    assert.equal(enlarged.contextKind, "UNIFORM_ENLARGED");
    assert.equal(reduced.contextKind, "UNIFORM_REDUCED");
    for (const caseId of ["UNIFORM_ENLARGEMENT_X8", "UNIFORM_REDUCTION_X0_125"]) {
      const row = rowOf(caseId, fraction);
      assert.equal(row.scaleEvidenceStatus, "NON_UNIT_SCALE_MEASURED");
      assert.deepEqual(row.diagnosticCodes, [geometry.MESH_LOCAL_PRECISION_SCALE_DIAGNOSTIC_CODE]);
    }
  }
});

void test("SP5: a non-uniform scale is ANISOTROPIC -- the world step differs per axis (16x between the extreme axes), the measured amplification stays within the prediction, and the review diagnostic is present", () => {
  const row = rowOf("NON_UNIFORM_1_4_0_25");
  const occurrence = onlyOccurrence(row);
  assert.equal(occurrence.contextKind, "NON_UNIFORM");
  assert.ok(row.diagnosticReasons.includes("NON_UNIFORM_SCALE_CONTEXT"));
  assert.equal(row.scaleEvidenceStatus, "NON_UNIT_SCALE_MEASURED");
  assert.deepEqual(row.diagnosticCodes, [geometry.MESH_LOCAL_PRECISION_SCALE_DIAGNOSTIC_CODE]);
  const [x, y, z] = occurrence.worldStepPerAxis;
  assert.ok(Math.abs(y / z - 16) < 1e-6, `anisotropy ${String(y / z)}`);
  assert.ok(Math.abs(y / x - 4) < 1e-6);
  assert.ok((occurrence.amplificationVsIdentity ?? Number.NaN) <= occurrence.predictedMaxAmplification * (1 + 1e-6));
  assert.ok((occurrence.amplificationVsIdentity ?? 0) > 1, "the strongest axis enlarges the world effect");
});

void test("SP6: the SAME mesh under several instance scales -- one candidate, varying world effect, multiple-scale-context evidence", () => {
  for (const fraction of D_SCALE_PROBE_STEP_DIAGONAL_FRACTIONS) {
    const row = rowOf("SAME_MESH_MULTI_CONTEXT", fraction);
    assert.equal(row.scaleEvidenceStatus, "MULTIPLE_SCALE_CONTEXTS_MEASURED");
    assert.equal(row.distinctScaleContextCount, 3);
    assert.equal(row.multipleScaleContextsOnSameGeometry, true);
    assert.ok(row.diagnosticReasons.includes("MULTIPLE_SCALE_CONTEXTS"));
    assert.deepEqual(row.diagnosticCodes, [geometry.MESH_LOCAL_PRECISION_SCALE_DIAGNOSTIC_CODE]);
    const amplifications = (row.occurrences ?? []).map((occurrence) => occurrence.amplificationVsIdentity ?? Number.NaN);
    assert.equal(amplifications.length, 3);
    assert.ok(new Set(amplifications).size === 3, "three distinct world effects for one mesh");
    // The ONE candidate: identical bytes for the identity case and for the multi-context case (the quantizer never sees the instance scale).
    assert.equal(row.candidatePositionsSha256, rowOf("IDENTITY", fraction).candidatePositionsSha256);
    assert.equal(row.localMaxDisplacement, rowOf("IDENTITY", fraction).localMaxDisplacement);
  }
});

void test("SP7: an unsupplied scale is NOT_MEASURED with the review diagnostic -- never guessed benign, never a zero world displacement", () => {
  for (const fraction of D_SCALE_PROBE_STEP_DIAGONAL_FRACTIONS) {
    const row = rowOf("SCALE_NOT_SUPPLIED", fraction);
    assert.equal(row.scaleEvidenceStatus, "SCALE_NOT_MEASURED");
    assert.equal(row.scaleEvidenceAvailability, "NOT_MEASURED");
    assert.deepEqual(row.diagnosticCodes, [geometry.MESH_LOCAL_PRECISION_SCALE_DIAGNOSTIC_CODE]);
    assert.ok(row.diagnosticReasons.includes("SCALE_EVIDENCE_NOT_MEASURED"));
    assert.equal(row.occurrences, null, "no world displacement is invented");
    assert.equal(row.worldAmplificationRange, null);
    assert.equal(row.distinctScaleContextCount, null);
  }
});

void test("SP8: the two corpus fixtures use their REAL node scales (a scaled instance beside an unscaled one; a strongly non-uniform torus)", () => {
  const instanced = rowOf("CORPUS_INSTANCED_SCALED_NODES");
  assert.equal(instanced.occurrences?.length, 2);
  assert.equal(instanced.scaleEvidenceStatus, "MULTIPLE_SCALE_CONTEXTS_MEASURED");
  assert.deepEqual(instanced.occurrences?.map((occurrence) => occurrence.scale), [
    [1, 1, 1],
    [2, 0.5, 3],
  ]);
  const torus = rowOf("CORPUS_NON_UNIFORM_SCALE_TORUS");
  const torusOccurrence = onlyOccurrence(torus);
  assert.deepEqual(torusOccurrence.scale, [1, 12, 0.08]);
  assert.equal(torusOccurrence.contextKind, "NON_UNIFORM");
  assert.ok(torus.diagnosticCodes.includes(geometry.MESH_LOCAL_PRECISION_SCALE_DIAGNOSTIC_CODE));
  assert.ok(block.declaration.meshes.some((mesh) => mesh.meshId === "corpus:L1-nonuniform-scale-torus-2k" && mesh.triangleCount > 0));
});

void test("SP9: the quantizer stays mesh-local -- identical candidate bytes and local displacement under every scale of a mesh; scale changes only the world effect", () => {
  for (const fraction of D_SCALE_PROBE_STEP_DIAGONAL_FRACTIONS) {
    const sphereRows = ["IDENTITY", "UNIFORM_ENLARGEMENT_X8", "UNIFORM_REDUCTION_X0_125", "NON_UNIFORM_1_4_0_25", "SAME_MESH_MULTI_CONTEXT", "SCALE_NOT_SUPPLIED"].map((caseId) => rowOf(caseId, fraction));
    assert.equal(new Set(sphereRows.map((row) => row.candidatePositionsSha256)).size, 1);
    assert.equal(new Set(sphereRows.map((row) => row.localMaxDisplacement)).size, 1);
    assert.equal(new Set(sphereRows.map((row) => row.localStep)).size, 1);
    // exact integrity evidence is a property of the (source, candidate) pair, so the scaled measurement matches the local one
    for (const row of sphereRows) for (const occurrence of row.occurrences ?? []) assert.equal(occurrence.integrityMatchesLocal, true, `${row.caseId} integrity`);
  }
});

void test("SP10: repeat-run identical, source buffers untouched, the silhouette under scale is stated NOT_MEASURED, the findings never claim the scale problem solved", () => {
  const again = measureScaleRiskCalibration();
  assert.equal(JSON.stringify(again), JSON.stringify(block));
  assert.equal(block.invariants.repeatable, true);
  assert.equal(block.invariants.sourceBuffersUnchanged, true);
  assert.equal(block.silhouettePreservationUnderScale, "NOT_MEASURED");
  assert.ok(block.limitations.some((limitation) => limitation.includes("NOT claimed solved") || limitation.includes("no claim that the scale problem is solved")));
  assert.ok(block.findings.some((finding) => finding.startsWith("SCALED_INSTANCE_FINDING: MEASURED")));
  assert.ok(block.findings.some((finding) => finding.startsWith("SCALE_RISK_NOT_CALIBRATED:")));
  assert.ok(block.findings.some((finding) => finding.startsWith("SCALE_SILHOUETTE_NOT_MEASURED:")));
  assert.ok(!block.findings.some((finding) => /solved aesthetically/.test(finding) && !/NOT claimed solved aesthetically/.test(finding)));
});

void test("SP11: the probe is evidence only -- it never reads the catalog, a recipe, an identity or a runner, and the block carries no policy-changing vocabulary", () => {
  const source = readFileSync(new URL("./d-scale-probe.ts", import.meta.url), "utf8");
  // Parsed line by line: this file is itself scanned by the harness scope guard, which reads every import-looking `from "..."` pattern in a harness file.
  const imports = source.split("\n").filter((line) => line.startsWith("import ")).map((line) => (line.split(" ").at(-1) ?? "").replace(/^"|";$/g, ""));
  assert.deepEqual([...imports].sort(), ["./built-packages.ts", "./canonical-json.ts", "./corpus.ts", "./d-selection.ts", "./gltf-source.ts", "./mesh-generators.ts"]);
  const code = source.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
  assert.ok(!/GEOMETRY_POLICY_CATALOG|RecipeHash|LogicalOutputIdentity|ProcessingJobRunner|resolveGeometryPolicy|process\.env|Date\.now|performance\.now|readFileSync|writeFileSync/.test(code));
  const serialized = JSON.stringify(block);
  for (const forbidden of ["recommend", "candidateDisposition", "\"rank", "winner", "bestTier", "disposition"]) assert.ok(!serialized.includes(forbidden), forbidden);
});
