/**
 * Test category: RSP-6G-D CORR1 -- the two evidence blocks beside the scale probe (`d-corr1-evidence.ts`): the heavy-admission SUBSET-SEMANTICS block (Blocker 2)
 * and the information-budget EVIDENCE-COVERAGE block (Blocker 3). Both are pure over a catalog; these tests drive them over the shipped Catalog V1 and over a
 * catalog whose admission bounds are unproven, and pin the semantics the documents state (maxSourceBytes is a full-source evidence bound, not an import
 * ceiling; RSP-5 owns subset identity; DEFER_TO_SUBSET is a continuation decision; no automatic selection; no ranking, score or recommendation).
 */
import assert from "node:assert/strict";
import { test } from "node:test";
import { geometry } from "./built-packages.ts";
import { buildHeavyAdmissionSubsetSemantics, buildInformationBudgetEvidenceCoverage, heavyAdmissionSubsetFindings, informationBudgetCoverageFindings } from "./d-corr1-evidence.ts";
import type { DPipelineOutput } from "./d-pipeline.ts";

const catalog = geometry.GEOMETRY_POLICY_CATALOG_V1;

/** A minimal pipeline-output stand-in: the coverage block reads only the fixture ids and each row's gate measures. */
function pipelineStandIn(rows: readonly { readonly fixtureId: string; readonly measures: { readonly worstSilhouetteXorOverUnion: number | null; readonly missingMaterialBoundaryEdges: number | null } | null }[], fixtureIds: readonly string[]): DPipelineOutput {
  return {
    rows: { E1: rows.map((row) => ({ fixtureId: row.fixtureId, gate: row.measures === null ? null : { measures: row.measures } })) },
    facts: fixtureIds.map((id) => ({ id })),
  } as unknown as DPipelineOutput;
}

void test("CE1: the admission block over the shipped catalog re-evaluates every declared counts-only case and each matches its expectation (A..H)", () => {
  const block = buildHeavyAdmissionSubsetSemantics(catalog);
  assert.equal(block.status, "EVALUATED");
  assert.equal(block.admissionVersion, "rsp6g.heavySourceAdmission.v1");
  assert.equal(block.invariants.everyCaseMatchesItsExpectation, true);
  assert.equal(block.invariants.bytesExceededNeverAdmitsTheWholeSource, true);
  const outcomeOf = (prefix: string): string => {
    const row = block.cases.find((entry) => entry.caseId.startsWith(prefix));
    assert.ok(row !== undefined, prefix);
    return row.outcome;
  };
  assert.equal(outcomeOf("A_"), "DEFER_TO_SUBSET", "bytes exceeded + a strict subset within the full-evidence bounds");
  assert.equal(outcomeOf("B_"), "REJECT_WITH_DIAGNOSTIC", "bytes exceeded + a single primitive");
  assert.equal(outcomeOf("C_"), "REJECT_WITH_DIAGNOSTIC", "bytes exceeded + no primitive within the full-evidence bounds");
  assert.equal(outcomeOf("D_"), "DEFER_TO_SUBSET", "aggregate exceeded while every primitive is individually safe");
  assert.equal(outcomeOf("E_"), "PROCESS");
  assert.equal(outcomeOf("F_"), "PROCESS_REDUCED_EVIDENCE");
  assert.equal(outcomeOf("G_"), "PROCESS", "bytes exactly at the bound");
  assert.equal(outcomeOf("H_"), "REJECT_WITH_DIAGNOSTIC");
  assert.equal(block.cases.length, 8);
  for (const row of block.cases) assert.equal(row.matchesExpectation, true, row.caseId);
});

void test("CE2: the accepted heavy bounds are carried unchanged (no recalibration) and the byte bound is still present", () => {
  const block = buildHeavyAdmissionSubsetSemantics(catalog);
  assert.deepEqual(block.bounds, {
    maxSourceBytes: 5_610_745,
    fullEvidenceMaxSourceTriangles: 3_024_000,
    fullEvidenceMaxPrimitiveTriangles: 200_000,
    reducedEvidenceMaxSourceTriangles: 30_240_000,
    reducedEvidenceMaxPrimitiveTriangles: 200_000,
  });
});

void test("CE3: the block states the semantics -- full-source evidence bound, RSP-5 owns subset identity, continuation decision not a safety claim, nothing automatic, no heavy re-run", () => {
  const { semantics } = buildHeavyAdmissionSubsetSemantics(catalog);
  assert.equal(semantics.maxSourceBytesSemantic, "FULL_SOURCE_EVIDENCE_BOUND_NOT_UNIVERSAL_IMPORT_CEILING");
  assert.equal(semantics.subsetIdentityOwner, "RSP-5");
  assert.equal(semantics.deferToSubsetMeaning, "CONTINUATION_DECISION_NOT_A_SAFETY_CLAIM");
  assert.equal(semantics.automaticSubsetSelection, false);
  assert.equal(semantics.automaticSubsetCreation, false);
  assert.equal(semantics.automaticRetry, false);
  assert.equal(semantics.byteSizeAlwaysOutranksSubsetAvailability, false);
  assert.equal(semantics.heavyLadderRerun, false);
  assert.deepEqual(semantics.checkOrder, ["invalid policy", "invalid facts", "full-source eligibility (bytes + triangles)", "strict-subset continuation", "reject"]);
  assert.match(semantics.strictSubsetPredicate, /at least two triangle-carrying primitives/);
  assert.match(semantics.strictSubsetPredicate, /no byte estimate is made for a subset/);
});

void test("CE4: unproven admission bounds are BOUNDS_NOT_PROVEN with no cases and no invented verdict (never guessed)", () => {
  const unproven: geometry.GeometryPolicyCatalog = {
    ...catalog,
    families: catalog.families.map((family) => ({
      ...family,
      entries: family.entries.map((entry) => (entry.parameterId.startsWith("rsp6g.geometry.admission.") ? { ...entry, status: "INSUFFICIENT_EVIDENCE" as const, value: null } : entry)),
    })),
  };
  const block = buildHeavyAdmissionSubsetSemantics(unproven);
  assert.equal(block.status, "BOUNDS_NOT_PROVEN");
  assert.deepEqual(block.cases, []);
  assert.equal(block.invariants.everyCaseMatchesItsExpectation, false);
  assert.equal(heavyAdmissionSubsetFindings(block)[0]?.startsWith("HEAVY_ADMISSION_SUBSET_SEMANTICS_NOT_EVALUATED"), true);
});

void test("CE5: the admission finding states the semantics in plain words (and the evaluated count)", () => {
  const [finding] = heavyAdmissionSubsetFindings(buildHeavyAdmissionSubsetSemantics(catalog));
  assert.ok(finding !== undefined);
  assert.match(finding, /^HEAVY_ADMISSION_SUBSET_SEMANTICS: 8\/8 declared counts-only admission cases match/);
  assert.match(finding, /FULL-SOURCE evidence bound, not a universal import ceiling/);
  assert.match(finding, /RSP-5 owns intake and subset identity/);
  assert.match(finding, /continuation decision \(not a safety claim\)/);
  assert.match(finding, /D selects, creates and runs no subset and retries nothing/);
});

void test("CE6: the coverage block drives the REAL builder over silhouette x material x scale states -- every row matches the oracle, legacy fields independent of the channels", () => {
  const out = pipelineStandIn([], []);
  const block = buildInformationBudgetEvidenceCoverage(catalog, out);
  assert.equal(block.budgetVersion, "rsp6g.geometryInformationBudget.v1");
  assert.equal(block.diagnosticOnly, true);
  assert.notEqual(block.matrix.resolutionRole, null);
  assert.equal(block.matrix.rowCount, 3 * 3 * 5);
  assert.equal(block.matrix.mismatchCount, 0);
  for (const [name, value] of Object.entries(block.invariants)) assert.equal(value, true, name);
  assert.deepEqual(block.vocabulary.availabilities, ["MEASURED", "NOT_MEASURED", "NOT_APPLICABLE"]);
  for (const row of block.matrix.rows) assert.equal(row.matchesOracle, true, `${row.silhouette}/${row.materialComplexity}/${row.scaleScenario}`);
  // a NOT_MEASURED channel is listed as missing evidence; a NOT_APPLICABLE one is not
  const missingSilhouette = block.matrix.rows.find((row) => row.silhouette === "NOT_MEASURED" && row.materialComplexity === "MEASURED" && row.scaleScenario === "UNIT_SCALE_MEASURED");
  assert.deepEqual(missingSilhouette?.coverage.missingEvidence, ["SILHOUETTE"]);
  const notApplicable = block.matrix.rows.find((row) => row.silhouette === "NOT_APPLICABLE" && row.materialComplexity === "NOT_APPLICABLE" && row.scaleScenario === "NO_POSITION_QUANTIZATION");
  assert.deepEqual(notApplicable?.coverage.missingEvidence, []);
});

void test("CE7: the real D-pipeline availability lists unmeasured fixtures instead of counting them as zero, and states material complexity NOT_MEASURED by the pipeline", () => {
  const out = pipelineStandIn(
    [
      { fixtureId: "F-A", measures: { worstSilhouetteXorOverUnion: 0.25, missingMaterialBoundaryEdges: 0 } },
      { fixtureId: "F-B", measures: { worstSilhouetteXorOverUnion: null, missingMaterialBoundaryEdges: null } },
      { fixtureId: "F-C", measures: null },
    ],
    ["F-A", "F-B", "F-C", "F-D"],
  );
  const real = buildInformationBudgetEvidenceCoverage(catalog, out).realEvidenceAvailability;
  assert.equal(real.fixtureCount, 4);
  assert.equal(real.silhouetteMeasuredFixtureCount, 1);
  assert.deepEqual(real.silhouetteNotMeasuredFixtureIds, ["F-B", "F-C", "F-D"]);
  assert.equal(real.materialBoundaryMeasuredFixtureCount, 1);
  assert.equal(real.materialComplexity, "NOT_MEASURED_BY_THE_D_CORPUS_PIPELINE");
  assert.deepEqual(real.scaleRiskMeasuredByScaleProbeCases.slice(0, 2), ["IDENTITY", "UNIFORM_ENLARGEMENT_X8"]);
});

void test("CE8: the coverage finding is diagnostic-only wording -- no score, no ranking, no recommendation, no disposition; unsupplied channels are never zero", () => {
  const block = buildInformationBudgetEvidenceCoverage(catalog, pipelineStandIn([{ fixtureId: "F-A", measures: { worstSilhouetteXorOverUnion: 0.25, missingMaterialBoundaryEdges: 0 } }], ["F-A"]));
  const [finding] = informationBudgetCoverageFindings(block);
  assert.ok(finding !== undefined);
  assert.match(finding, /^INFORMATION_BUDGET_EVIDENCE_COVERAGE: diagnostic only \(no score, ranking, recommendation or disposition\): 45 declared channel-state rows/);
  assert.match(finding, /silhouette evidence for 1\/1 fixtures/);
  assert.match(finding, /an unsupplied channel is NOT_MEASURED and never zero/);
});

void test("CE9: the blocks are pure -- equal inputs give byte-equal JSON", () => {
  const out = pipelineStandIn([{ fixtureId: "F-A", measures: { worstSilhouetteXorOverUnion: 0.25, missingMaterialBoundaryEdges: 0 } }], ["F-A"]);
  assert.equal(JSON.stringify(buildHeavyAdmissionSubsetSemantics(catalog)), JSON.stringify(buildHeavyAdmissionSubsetSemantics(catalog)));
  assert.equal(JSON.stringify(buildInformationBudgetEvidenceCoverage(catalog, out)), JSON.stringify(buildInformationBudgetEvidenceCoverage(catalog, out)));
});
