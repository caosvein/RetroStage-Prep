/**
 * RSP-6G-D: the PURE Markdown renderer of the calibration evidence. It reads the evidence record only (no clock, no I/O, no measurement) and renders the
 * sections the review needs: the declared grids, the corpus, the status counts, a value matrix per parameter family, every tested / rejected / selected value
 * per cell (FULL detail), the monotonicity proofs, the tier and precision distinguishability tables, the thin policy, the controls, the sensitivity sweep,
 * the execution (D8) evidence and every finding. The machine-readable record is the source of truth; this is a view of it.
 */
import { readBudgetIndependenceEvidence } from "./d-budget-compare.ts";
import type { DCalibrationEvidence, DParameterRecord } from "./d-evidence.ts";

export type DReportDetail = "SUMMARY" | "FULL";

type Json = Record<string, unknown>;

const asRecord = (value: unknown): Json => (value !== null && typeof value === "object" && !Array.isArray(value) ? (value as Json) : {});
const asArray = (value: unknown): readonly unknown[] => (Array.isArray(value) ? value : []);
const asString = (value: unknown): string => {
  if (typeof value === "string") return value;
  if (value === null || value === undefined) return "";
  if (typeof value === "number" || typeof value === "boolean") return String(value);
  return JSON.stringify(value);
};

export function formatValue(value: unknown): string {
  if (value === null || value === undefined) return "NONE";
  if (typeof value === "number") return Number.isInteger(value) ? String(value) : String(Number(value.toPrecision(6)));
  if (typeof value === "boolean") return value ? "true" : "false";
  if (typeof value === "string") return value;
  return JSON.stringify(value);
}

const cell = (text: string): string => text.replace(/\|/g, "\\|").replace(/\r?\n/g, " ");
const row = (cells: readonly string[]): string => `| ${cells.map(cell).join(" | ")} |`;
const table = (header: readonly string[], rows: readonly (readonly string[])[]): string[] => [row(header), row(header.map(() => "---")), ...rows.map(row)];

const CONTEXT_ORDER = ["Conservative", "Balanced", "Aggressive", "PRECISION_HIGH", "PRECISION_MEDIUM", "PRECISION_COARSE"];

/** A matrix cell: the value plus a marker for status and derivation (legend in the report). */
export function matrixCell(record: DParameterRecord): string {
  const marks: string[] = [];
  if (record.status === "INSUFFICIENT_EVIDENCE") marks.push("(IE)");
  if (record.status === "NOT_APPLICABLE") return "n/a";
  if (record.status === "UNCHANGED_FROM_EXISTING_WITH_EVIDENCE") marks.push("(UE)");
  if (record.status === "REVIEW_REQUIRED") marks.push("(RR)");
  if (record.derivation === "MONOTONICITY_CLOSURE") marks.push("*");
  if (record.derivation === "UNSPECIFIED_MOST_CONSERVATIVE" || record.derivation === "BORROWED_FROM_MEASURED_ROLE") marks.push("^");
  return `${formatValue(record.value)}${marks.join("")}`;
}

function matrixFor(records: readonly DParameterRecord[]): string[] {
  const contexts = [...new Set(records.map((record) => record.context ?? "-"))].sort((a, b) => (CONTEXT_ORDER.indexOf(a) === -1 ? 99 : CONTEXT_ORDER.indexOf(a)) - (CONTEXT_ORDER.indexOf(b) === -1 ? 99 : CONTEXT_ORDER.indexOf(b)));
  const rowKeys: string[] = [];
  for (const record of records) {
    const key = `${record.role ?? "-"} / ${record.relevance ?? "-"}`;
    if (!rowKeys.includes(key)) rowKeys.push(key);
  }
  const lines = rowKeys.map((key) => [key, ...contexts.map((context) => {
    const found = records.find((record) => `${record.role ?? "-"} / ${record.relevance ?? "-"}` === key && (record.context ?? "-") === context);
    return found === undefined ? "" : matrixCell(found);
  })]);
  return table(["role / relevance", ...contexts], lines);
}

interface SlimRow {
  readonly value: unknown;
  readonly passes: boolean;
  readonly selected: boolean;
  readonly failingFixtureIds: readonly string[];
}

function cellLines(familyBlock: Json): string[] {
  const raw = familyBlock["raw"];
  const cells: readonly unknown[] = Array.isArray(raw) ? raw : asArray(asRecord(raw)["cells"]);
  const lines: string[] = [];
  for (const entry of cells) {
    const cellRecord = asRecord(entry);
    const selection = asRecord(cellRecord["selection"]);
    const tableRows = asArray(selection["table"]);
    if (tableRows.length === 0) continue;
    const label = [cellRecord["role"], cellRecord["tier"] ?? cellRecord["level"], cellRecord["relevance"]].map(asString).join(" / ");
    const status = asString(selection["status"]);
    const binding = asArray(selection["bindingFixtureIds"]).map(asString);
    const marks = tableRows
      .map((tableRow) => {
        const slim = asRecord(tableRow) as unknown as SlimRow;
        const failing = slim.failingFixtureIds.length === 0 ? "" : `(${String(slim.failingFixtureIds.length)})`;
        return `${formatValue(slim.value)}${slim.passes ? "+" : "-"}${failing}${slim.selected ? "*" : ""}`;
      })
      .join(" ");
    const nonApplicable = asArray(selection["nonApplicable"]).length;
    lines.push(`- ${label} -> ${formatValue(selection["selectedValue"])} [${status}] applicable=${String(asArray(selection["applicableFixtureIds"]).length)} nonApplicable=${String(nonApplicable)} binding=${binding.join(",") === "" ? "-" : binding.join(",")}: ${marks}`);
  }
  return lines;
}

function section(title: string, body: readonly string[]): string[] {
  return [`## ${title}`, "", ...body, ""];
}

function scaleRiskLines(block: unknown, detail: DReportDetail): string[] {
  const record = asRecord(block);
  if (Object.keys(record).length === 0) return ["NOT MEASURED: this evidence carries no scale-probe block, so the effect of the mesh-local position step under scaled instancing is unmeasured (the scale-risk diagnostic still reports NOT_MEASURED / REVIEW_REQUIRED, never benign)."];
  const invariants = asRecord(record["invariants"]);
  const lines: string[] = [
    `Probe ${asString(record["probeVersion"])} (TEST_ONLY; scale-evidence version ${asString(record["scaleEvidenceVersion"])}); ${String(asArray(record["rows"]).length)} rows over ${String(asArray(asRecord(record["declaration"])["cases"]).length)} declared cases. The quantizer stays mesh-local; nothing here changes a policy, a candidate or a catalog value, and the scale problem is NOT claimed solved aesthetically.`,
    "",
    ...table(
      ["invariant", "holds"],
      Object.entries(invariants).map(([name, value]) => [name, formatValue(value)]),
    ),
    "",
  ];
  if (detail === "FULL") {
    lines.push(
      ...table(
        ["case", "step fraction", "local step", "scale status", "diagnostic", "world amplification vs identity (measured per occurrence)", "predicted"],
        asArray(record["rows"]).map((entry) => {
          const row = asRecord(entry);
          const occurrences = asArray(row["occurrences"]).map((occurrence) => formatValue(asRecord(occurrence)["amplificationVsIdentity"]));
          const range = asRecord(row["worldAmplificationRange"]);
          return [asString(row["caseId"]), formatValue(row["stepDiagonalFraction"]), formatValue(row["localStep"]), asString(row["scaleEvidenceStatus"]), asArray(row["diagnosticCodes"]).map(asString).join(", ") || "none", occurrences.length === 0 ? "NOT MEASURED" : occurrences.join(" / "), Object.keys(range).length === 0 ? "n/a" : `${formatValue(range["min"])}..${formatValue(range["max"])}`];
        }),
      ),
      "",
    );
  }
  lines.push(...asArray(record["limitations"]).map((limitation) => `- ${asString(limitation)}`));
  return lines;
}

function heavyAdmissionLines(block: unknown): string[] {
  const record = asRecord(block);
  if (Object.keys(record).length === 0) return ["NOT MEASURED: this evidence carries no admission-semantics block."];
  const semantics = asRecord(record["semantics"]);
  return [
    `Admission ${asString(record["admissionVersion"])}: status ${asString(record["status"])}. maxSourceBytes is ${asString(semantics["maxSourceBytesSemantic"])}; subset identity is owned by ${asString(semantics["subsetIdentityOwner"])}; DEFER_TO_SUBSET is a ${asString(semantics["deferToSubsetMeaning"])}. Automatic subset selection: ${asString(semantics["automaticSubsetSelection"])}; creation: ${asString(semantics["automaticSubsetCreation"])}; retry: ${asString(semantics["automaticRetry"])}; heavy ladder re-run: ${asString(semantics["heavyLadderRerun"])}.`,
    "",
    `Strict-subset predicate: ${asString(semantics["strictSubsetPredicate"])}`,
    "",
    ...table(
      ["case", "input", "expected", "outcome", "reasons", "matches"],
      asArray(record["cases"]).map((entry) => {
        const row = asRecord(entry);
        return [asString(row["caseId"]), asString(row["inputSummary"]), asString(row["expectedOutcome"]), asString(row["outcome"]), asArray(row["reasonCodes"]).map(asString).join(", "), formatValue(row["matchesExpectation"])];
      }),
    ),
  ];
}

function informationBudgetCoverageLines(block: unknown): string[] {
  const record = asRecord(block);
  if (Object.keys(record).length === 0) return ["NOT MEASURED: this evidence carries no information-budget coverage block."];
  const matrix = asRecord(record["matrix"]);
  const real = asRecord(record["realEvidenceAvailability"]);
  return [
    `Information budget ${asString(record["budgetVersion"])}: diagnostic only -- no score, no ranking, no recommendation, no disposition. ${asString(matrix["rowCount"])} declared channel-state rows (${asString(matrix["mismatchCount"])} mismatching the oracle).`,
    "",
    ...table(
      ["invariant", "holds"],
      Object.entries(asRecord(record["invariants"])).map(([name, value]) => [name, formatValue(value)]),
    ),
    "",
    `Real D-pipeline availability: silhouette measured on ${asString(real["silhouetteMeasuredFixtureCount"])}/${asString(real["fixtureCount"])} fixtures; material boundary measured on ${asString(real["materialBoundaryMeasuredFixtureCount"])}/${asString(real["fixtureCount"])}; material complexity ${asString(real["materialComplexity"])}.`,
  ];
}

export function renderCalibrationMarkdown(evidence: DCalibrationEvidence, detail: DReportDetail = "FULL"): string {
  const out: string[] = [];
  out.push("# RSP-6G-D calibration evidence (generated)", "");
  out.push(
    ...table(
      ["field", "value"],
      [
        ["D_LOGICAL_DIGEST", evidence.logicalDigest],
        ["catalog status label", evidence.catalogStatus],
        ["evidence version", evidence.evidenceVersion],
        ["protocol version", evidence.protocolVersion],
        ["grid version", evidence.gridVersion],
        ["experiment grid version (stage cache key)", evidence.experimentGridVersion],
        ["selection rule version", evidence.selectionRuleVersion],
        ["fixtures", String(evidence.fixtures.length)],
        ["parameters (each with provenance)", String(evidence.parameters.length)],
        ["findings", String(evidence.findings.length)],
      ],
    ),
    "",
  );

  out.push(
    ...section(
      "1 Corpus",
      table(
        ["fixture", "class", "role", "prepared triangles", "UV", "NORMAL", "eligibility", "source sha256"],
        evidence.fixtures.map((fixture) => [fixture.id, fixture.fixtureClass, fixture.role, String(fixture.preparedTriangleCount), String(fixture.hasUv), String(fixture.hasNormal), fixture.eligibilityMode, fixture.sourceSha256]),
      ),
    ),
  );

  out.push(...section("2 Declared candidate grids (declared before selection)", table(["grid", "candidate values"], Object.entries(evidence.candidateGrids).map(([name, values]) => [name, values.map(formatValue).join(", ")]))));
  out.push(...section("2b Selection-rule parameters", table(["parameter", "value"], Object.entries(evidence.selectionRuleParameters).map(([name, value]) => [name, JSON.stringify(value)]))));
  out.push(...section("2c Protocol amendments (recorded, never silent)", evidence.amendments.map((amendment) => `- **${amendment.amendmentId}**: ${amendment.description} (reason: ${amendment.reason})`)));

  const families = [...new Set(evidence.parameters.map((record) => record.family))];
  const statusCounts = families.map((family) => {
    const records = evidence.parameters.filter((record) => record.family === family);
    const counts = new Map<string, number>();
    for (const record of records) counts.set(record.status, (counts.get(record.status) ?? 0) + 1);
    return [family, String(records.length), [...counts.entries()].map(([status, count]) => `${status}=${String(count)}`).join(", ")];
  });
  out.push(...section("3 Parameter status by family", table(["family", "parameters", "statuses"], statusCounts)));

  const legend = "Legend: `(IE)` INSUFFICIENT_EVIDENCE (value carried is the largest tested candidate); `(UE)` UNCHANGED_FROM_EXISTING_WITH_EVIDENCE; `(RR)` REVIEW_REQUIRED; `n/a` NOT_APPLICABLE; `NONE` NONE_WITH_EVIDENCE (no value satisfies the anchor); `*` raised by monotonicity closure; `^` derived as the most conservative / borrowed value.";
  const matrices: string[] = [legend, ""];
  for (const family of families) {
    const records = evidence.parameters.filter((record) => record.family === family);
    const hasGrid = records.some((record) => record.role !== null || record.relevance !== null) && records.length > 1;
    matrices.push(`### ${family}`, "");
    if (hasGrid) matrices.push(...matrixFor(records), "");
    else matrices.push(...table(["parameterId", "value", "units", "status", "derivation"], records.map((record) => [record.parameterId, formatValue(record.value), record.units, record.status, record.derivation])), "");
  }
  out.push(...section("4 Calibrated values", matrices));

  if (detail === "FULL") {
    const lines: string[] = ["Per cell: `value+` passed, `value-` failed (n failing fixtures), `*` selected. Candidate order is the declared grid order.", ""];
    for (const family of evidence.families) {
      const cells = cellLines(family as unknown as Json);
      if (cells.length === 0) continue;
      lines.push(`### ${family.family}`, "", `Selection rule: ${family.selectionRule}`, "", ...cells, "");
    }
    out.push(...section("5 Tested, rejected and selected values per cell", lines));
  }

  const monotonicity = evidence.families.flatMap((family) => family.monotonicity);
  out.push(
    ...section("6 Monotonicity proofs", [
      `${String(monotonicity.filter((check) => check.holds).length)} of ${String(monotonicity.length)} checks hold.`,
      "",
      ...table(
        ["family", "checks", "holds", "violations"],
        evidence.families.filter((family) => family.monotonicity.length > 0).map((family) => [family.family, String(family.monotonicity.length), String(family.monotonicity.filter((check) => check.holds).length), String(family.monotonicity.filter((check) => !check.holds).length)]),
      ),
    ]),
  );

  const distinguishability = asRecord(evidence.distinguishability);
  const distinguishabilityRows = asArray(distinguishability["rows"]);
  out.push(
    ...section("7 Tier and precision distinguishability", [
      `Cross-check (the same measurement through two paths): ${JSON.stringify(distinguishability["crossCheck"])}`,
      "",
      ...table(
        ["axis", "role", "relevance", "held fixed", "lower", "higher", "measured", "identical", "separated", "inverted", "verdict"],
        distinguishabilityRows.map((entry) => {
          const record = asRecord(entry);
          return [asString(record["axis"]), asString(record["role"]), asString(record["relevance"]), asString(record["heldFixed"]), asString(record["lower"]), asString(record["higher"]), asString(record["measuredFixtures"]), asString(record["identicalOutput"]), asString(record["separated"]), asString(record["inverted"]), asString(record["verdict"])];
        }),
      ),
    ]),
  );

  const thin = asRecord(evidence.thin);
  out.push(
    ...section("8 Thin-part policy", [
      `Selected: ${JSON.stringify(thin["selected"])} (${asString(thin["status"])}). Rule: ${asString(thin["rule"])}`,
      "",
      ...table(
        ["distance px", "min lost px", "benign rows", "benign max count", "signal rows", "signal detected", "signal min count", "eligible", "selected"],
        asArray(thin["table"]).map((entry) => {
          const record = asRecord(entry);
          const policy = asRecord(record["policy"]);
          return [asString(policy["distancePixels"]), asString(policy["minLostPixels"]), asString(record["benignNoiseRowCount"]), asString(record["benignNoiseMaxCount"]), asString(record["signalRowCount"]), asString(record["signalDetectedRowCount"]), asString(record["signalMinCount"]), asString(record["eligible"]), asString(record["selected"])];
        }),
      ),
    ]),
  );

  const intent = asRecord(evidence.intent);
  out.push(
    ...section("9 Preservation intent", [
      `Selected: ${asString(intent["selectedIntentId"])} (${asString(intent["status"])}). Rule: ${asString(intent["rule"])}`,
      "",
      ...table(
        ["intent", "geomean ratio", "worst ratio", "target reached", "default reached", "pairs", "eligible", "selected"],
        asArray(intent["table"]).map((entry) => {
          const record = asRecord(entry);
          return [asString(record["intentId"]), formatValue(record["geomeanDeviationRatio"]), formatValue(record["worstDeviationRatio"]), formatValue(record["targetReachedRate"]), formatValue(record["defaultTargetReachedRate"]), asString(record["pairCount"]), asString(record["eligible"]), asString(record["selected"])];
        }),
      ),
    ]),
  );

  const controls = asArray(evidence.controls).map(asRecord);
  const controlCounts = new Map<string, number>();
  for (const control of controls) {
    const key = `${asString(control["class"])} -> ${asString(control["verdict"])} (raw selection: ${asString(control["verdictAtRawSelection"])})`;
    controlCounts.set(key, (controlCounts.get(key) ?? 0) + 1);
  }
  out.push(
    ...section("10 Damaging controls (do the calibrated gates fire on out-of-tolerance candidates?)", [
      "Verdicts are against the FINAL limits (the ones Catalog V1 carries, after monotonicity closure and borrowing); the verdict against the raw per-cell selection is shown alongside, so a closure that loosens a limit past a control is visible.",
      "",
      ...table(["oracle class -> gate verdict", "rows"], [...controlCounts.entries()].sort().map(([key, count]) => [key, String(count)])),
    ]),
  );

  const sensitivity = asRecord(evidence.sensitivity);
  out.push(
    ...section("11 Sensitivity of the selected values to the declared anchors", [
      `Anchors swept at multipliers ${JSON.stringify(sensitivity["multipliers"])}: ${asString(sensitivity["sensitiveCount"])} of ${asString(sensitivity["totalCount"])} swept cells change value. Leave-one-fixture-out changed-cell counts: ${JSON.stringify(sensitivity["leaveOneOutChangedCells"])}.`,
      `Not swept (rows are planned from the nominal selections): ${JSON.stringify(sensitivity["notSwept"])}`,
    ]),
  );

  const execution = asRecord(evidence.execution);
  if (Object.keys(execution).length > 0) {
    const deepAnalysis = asRecord(execution["deepAnalysis"]);
    const bounds = asRecord(asRecord(execution["admission"])["bounds"]);
    out.push(
      ...section("12 Execution evidence (D8)", [
        `Heavy ladder logical digest (timings and memory excluded): ${asString(execution["heavyLogicalDigest"])}`,
        "",
        ...table(
          ["deep-analysis budget", "product value", "emitted", "status"],
          (["perPrimitive", "cumulativePerSource"] as const).map((name) => {
            const decision = asRecord(deepAnalysis[name]);
            return [name, formatValue(decision["productValue"]), formatValue(decision["emittedValue"]), asString(decision["status"])];
          }),
        ),
        "",
        ...table(
          ["job timeout stage", "product timeout ms", "emitted ms", "status"],
          asArray(execution["jobTimeouts"]).map((entry) => {
            const record = asRecord(entry);
            return [asString(record["stage"]), formatValue(record["productTimeoutMs"]), formatValue(record["emittedValue"]), asString(record["status"])];
          }),
        ),
        "",
        ...table(
          ["admission bound", "value", "basis"],
          Object.entries(bounds).map(([name, entry]) => [name, formatValue(asRecord(entry)["value"]), asString(asRecord(entry)["basis"])]),
        ),
      ]),
    );
  } else {
    out.push(...section("12 Execution evidence (D8)", ["No heavy-ladder artifact was supplied to this run."]));
  }

  const budget = readBudgetIndependenceEvidence(evidence.budgetIndependence);
  if (budget === null) {
    out.push(...section("12b Budget independence (D11)", ["NOT MEASURED: this evidence carries no budget-independence block, so the independence of the catalog's candidates from the execution budget is unproven."]));
  } else {
    out.push(
      ...section("12b Budget independence (D11)", [
        `Verdict: **${budget.verdict}** (${String(budget.comparedTierCount)} tiers compared under both budgets, ${String(budget.mismatchCount)} mismatched, ${String(budget.oneSidedCount)} one-sided). Catalog numbers digest: ${budget.catalogNumbersDigest}.`,
        "",
        budget.rule,
        "",
        ...table(
          ["profile", "count factor", "timeout ms / job", "reference views", "raster edge", "total raster px", "deep-analysis multiplier"],
          [budget.profiles.A, budget.profiles.B].map((profile) => [profile.budgetId, String(profile.countFactor), String(profile.timeoutMsPerJob), String(profile.maxReferenceViewCount), String(profile.maxRasterEdge), String(profile.maxTotalRasterPixels), String(profile.deepAnalysisMultiplier)]),
        ),
        "",
        ...table(
          ["case", "fixture", "role / relevance / precision", "status", "tiers compared", "mismatched", "one-sided", "verdict"],
          budget.cases.map((entry) => [entry.caseId, entry.fixtureId, `${entry.role} / ${entry.relevance} / ${entry.precisionLevel}`, entry.skipReason === null ? entry.status : `${entry.status} (${entry.skipReason})`, String(entry.comparedTierCount), String(entry.mismatchCount), String(entry.oneSidedCount), entry.verdict]),
        ),
      ]),
    );
  }

  out.push(...section("12c Mesh-local precision scale risk (CORR1, TEST_ONLY probe)", scaleRiskLines(evidence.scaleRiskCalibration, detail)));
  out.push(...section("12d Heavy admission subset semantics (CORR1)", heavyAdmissionLines(evidence.heavyAdmissionSubsetSemantics)));
  out.push(...section("12e Information-budget evidence coverage (CORR1, diagnostic only)", informationBudgetCoverageLines(evidence.informationBudgetEvidenceCoverage)));

  out.push(...section("13 Findings", evidence.findings.map((finding) => `- ${finding}`)));
  out.push(...section("14 Stage digests", table(["stage", "rows", "digest"], evidence.stages.map((stage) => [stage.stage, String(stage.rowCount), stage.digest]))));
  return out.join("\n");
}
