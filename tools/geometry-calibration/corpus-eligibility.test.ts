/**
 * Test category: the corpus against the REAL production inspection and the
 * pinned glTF validator (worker-backed). Pins the recorded honest 6A
 * eligibility of every corpus entry and proves the generated sources are
 * validator-clean, apart from the storage variants that are invalid glTF on
 * purpose (that is what the M8 audit measures).
 */
import assert from "node:assert/strict";
import { test } from "node:test";

import { CORPUS, buildCorpusAsset, corpusEntriesForProfile } from "./corpus.ts";
import { createHarnessRunner, validateSource } from "./jobs.ts";
import { buildTargetContext, type MeasureContext } from "./measure-asset.ts";
import { validatorSummary } from "./measure-attribute-storage.ts";
import { buildHarnessToolchain } from "./recipes.ts";

const ctx: MeasureContext = { runner: createHarnessRunner(), toolchain: buildHarnessToolchain(), runId: "rsp6ga-test", profile: "standard" };
const entries = corpusEntriesForProfile("standard");

/** Storage variants whose source is invalid glTF 2.0 WITHOUT KHR_mesh_quantization (measured by M8; not a corpus defect). */
const INVALID_BY_DESIGN = new Set(["L0-storage-normal-snorm8", "L0-storage-normal-snorm16", "L0-storage-uv0-snorm16"]);

void test("every corpus entry records the honest eligibility it is expected to have", () => {
  for (const entry of CORPUS) assert.ok(entry.expectedHonestEligibility !== undefined, `${entry.id} has no expectedHonestEligibility`);
});

void test("the real inspection reports exactly the recorded honest eligibility for every entry (standard profile)", async () => {
  const mismatches: string[] = [];
  for (const entry of entries) {
    const target = entry.targets[0];
    assert.ok(target !== undefined);
    const tc = await buildTargetContext(ctx, buildCorpusAsset(entry), target);
    if (tc.inspection.state !== "INSPECTED" && tc.inspection.state !== "BLOCKED_MISSING_REQUIRED_EXTENSION") mismatches.push(`${entry.id}: inspection state ${tc.inspection.state}`);
    if (tc.inspection.eligibilityStatus !== entry.expectedHonestEligibility) mismatches.push(`${entry.id}: expected ${String(entry.expectedHonestEligibility)}, measured ${tc.inspection.eligibilityStatus} (${tc.inspection.eligibilityReasonCodes.join(",")})`);
  }
  assert.deepEqual(mismatches, []);
});

void test("the skinned and morph fixtures are BLOCKED by 6A and the small welded fixtures are ELIGIBLE (the two ends of the survey)", async () => {
  const status = async (id: string): Promise<string> => {
    const entry = CORPUS.find((candidate) => candidate.id === id);
    assert.ok(entry?.targets[0] !== undefined, id);
    return (await buildTargetContext(ctx, buildCorpusAsset(entry), entry.targets[0])).inspection.eligibilityStatus;
  };
  assert.equal(await status("L0-skinned-sphere"), "BLOCKED");
  assert.equal(await status("L0-morph-sphere"), "BLOCKED");
  assert.equal(await status("L0-lowpoly-sphere-64"), "ELIGIBLE");
  assert.equal(await status("L1-sphere-welded-1k"), "ELIGIBLE");
});

void test("every generated source passes the pinned glTF validator without errors (except the storage variants that are invalid on purpose)", async () => {
  const problems: string[] = [];
  for (const entry of entries) {
    const asset = buildCorpusAsset(entry);
    const outcome = await validateSource({ runner: ctx.runner, source: asset.source, uri: "model.gltf", timeoutMs: 120_000 });
    const summary = validatorSummary(outcome.value);
    if (summary.state !== "SUCCEEDED") {
      problems.push(`${entry.id}: validator job ${summary.state}`);
      continue;
    }
    if (INVALID_BY_DESIGN.has(entry.id)) {
      if (summary.errorCount === 0 || !summary.issueCodes.includes("error:GLTF_VALIDATOR:MESH_PRIMITIVE_ATTRIBUTES_ACCESSOR_INVALID_FORMAT")) problems.push(`${entry.id}: expected ACCESSOR_INVALID_FORMAT, got ${summary.issueCodes.join(",")}`);
    } else if (summary.errorCount !== 0) {
      problems.push(`${entry.id}: validator errors ${summary.issueCodes.join(",")}`);
    }
  }
  assert.deepEqual(problems, []);
});
