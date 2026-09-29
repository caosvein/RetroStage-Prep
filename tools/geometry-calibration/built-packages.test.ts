/**
 * RSP-6G-A placement proof: the harness location `tools/geometry-calibration/`
 * can consume the built package entry points cleanly under the repository's own
 * validation workflow (typecheck, lint and `node --test` all run this file).
 */
import assert from "node:assert/strict";
import { test } from "node:test";

import { geometry, intake, processingJobs, simplifyOperation } from "./built-packages.ts";

void test("built package entry points load and expose the APIs the harness drives", () => {
  assert.equal(typeof intake.startCandidateLadderJob, "function");
  assert.equal(typeof intake.startGeometryPreparationJob, "function");
  assert.equal(typeof intake.startGltfTransformJob, "function");
  assert.equal(typeof geometry.assembleCandidateLadder, "function");
  assert.equal(typeof processingJobs.ProcessingJobRunner, "function");
  assert.equal(typeof simplifyOperation.SIMPLIFY_MESH_OPERATION_TYPE, "string");
});
