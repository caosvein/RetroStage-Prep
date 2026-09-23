/**
 * RSP-5 prompt §6 step 6: tests for the pure `assembleInspectionResult`
 * combination function. Exercises real `preflightSource` /
 * `resolveGltfResourceGraph` / `startGltfTransformJob` output (never
 * hand-rolled fixture stand-ins for those stages' own result shapes) so
 * this file catches a real contract drift between this module and its
 * upstream stages, not just a drift against a stale mental model of them.
 */

import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";

import { ProcessingJobRunner } from "@retrostage-prep/processing-jobs";

import {
  assembleInspectionResult,
  createGltfTransformOnlyTrustedWorkerEntrypoints,
  preflightSource,
  resolveGltfResourceGraph,
  startGltfTransformJob,
  type AdmittedIntakePreflightResult,
} from "./index.ts";
import type { GltfTransformInspection } from "./gltf-transform-job.ts";
import type { GeometryAnalysisBudgetWire } from "./gltf-transform-worker-protocol.ts";
import type { GltfResourceGraphResolution } from "./resource-graph.ts";

const GENEROUS_TIMEOUT_MS = 20_000;
// RSP-6A CORR1-C: `geometryAnalysisBudget` is now a required wire field.
const GENEROUS_GEOMETRY_ANALYSIS_BUDGET: GeometryAnalysisBudgetWire = {
  maxTriangleCountForDeepTopologyAnalysis: 1_000_000,
  // CORR2 (blocker E): generous on both axes -- this constant exists so
  // tests unrelated to budget behavior never hit either limit.
  maxCumulativeTriangleCountForDeepTopologyAnalysisPerSource: 10_000_000,
};

void test("CORR2: assembly never labels a projection complete when declared images are omitted", () => withTempDir(async (dir) => {
  const json = buildOneTriangleGltfJson();
  const root = join(dir, "source.gltf");
  await writeFile(root, JSON.stringify(json));
  const preflight = await admitPreflight(root);
  const graph = await resolveGltfResourceGraph(json, root, dir);
  const projection = await runGltfTransform(json, graph);
  const result = assembleInspectionResult({ rootFilePath: root,
    preflight: { ...preflight, gltfJson: { ...json, images: [{ uri: "missing.png" }] } },
    resourceGraph: graph, validatorDiagnostics: [], gltfTransformInspection: projection, gltfTransformDiagnostics: [],
  });
  assert.equal(result.structuralInspectionComplete, false);
}));

function buildOneTriangleGltfJson(): Record<string, unknown> {
  const bufferBytes = new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]);
  const bufferUint8 = new Uint8Array(bufferBytes.buffer, bufferBytes.byteOffset, bufferBytes.byteLength);
  const bufferUri = `data:application/octet-stream;base64,${Buffer.from(bufferUint8).toString("base64")}`;
  return {
    asset: { version: "2.0" },
    scene: 0,
    scenes: [{ nodes: [0] }],
    nodes: [{ mesh: 0, name: "TriNode" }],
    meshes: [{ name: "Tri", primitives: [{ attributes: { POSITION: 0 }, mode: 4 }] }],
    accessors: [{ bufferView: 0, componentType: 5126, count: 3, type: "VEC3", min: [0, 0, 0], max: [1, 1, 0] }],
    bufferViews: [{ buffer: 0, byteOffset: 0, byteLength: bufferUint8.byteLength }],
    buffers: [{ uri: bufferUri, byteLength: bufferUint8.byteLength }],
  };
}

async function withTempDir<T>(fn: (dir: string) => Promise<T>): Promise<T> {
  const dir = await mkdtemp(join(tmpdir(), "rsp5-inspection-assembly-test-"));
  try {
    return await fn(dir);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

async function admitPreflight(rootPath: string): Promise<AdmittedIntakePreflightResult> {
  const result = await preflightSource(rootPath);
  assert.equal(result.kind, "ADMITTED_FOR_FULL_INSPECTION");
  return result;
}

async function runGltfTransform(gltfJson: Record<string, unknown>, resourceGraph: GltfResourceGraphResolution): Promise<GltfTransformInspection> {
  const runner = new ProcessingJobRunner(createGltfTransformOnlyTrustedWorkerEntrypoints());
  const handle = startGltfTransformJob({
    runner,
    payload: { format: "gltf", sourceGraphHash: resourceGraph.sourceGraphHash, gltfJson, resourceMap: {}, geometryAnalysisBudget: GENEROUS_GEOMETRY_ANALYSIS_BUDGET },
    timeoutMs: GENEROUS_TIMEOUT_MS,
  });
  const outcome = await handle.outcome;
  assert.equal(outcome.state, "INSPECTED");
  if (outcome.state !== "INSPECTED") {
    throw new Error("unreachable: asserted above");
  }
  return outcome.inspection;
}

void test("assembleInspectionResult: with a full gltf-transform inspection, combines every stage at VALIDATED confidence", () =>
  withTempDir(async (dir) => {
    const gltfJson = buildOneTriangleGltfJson();
    const rootPath = join(dir, "sample.gltf");
    await writeFile(rootPath, JSON.stringify(gltfJson), "utf8");

    const preflight = await admitPreflight(rootPath);
    const resourceGraph = await resolveGltfResourceGraph(gltfJson, rootPath, dir);
    const inspection = await runGltfTransform(gltfJson, resourceGraph);

    const result = assembleInspectionResult({
      rootFilePath: rootPath,
      preflight,
      resourceGraph,
      validatorDiagnostics: [],
      gltfTransformInspection: inspection,
      gltfTransformDiagnostics: [],
    });

    assert.equal(result.contractVersion, "inspection-v2");
    assert.equal(result.sourceGraphHash, resourceGraph.sourceGraphHash);
    assert.equal(result.containerEvidence.detectedFormat, "GLTF");
    assert.equal(result.containerEvidence.extensionMismatch, false);
    assert.equal(result.meshes.length, 1);
    assert.equal(result.sceneGraph.nodes.length, 1);
    assert.equal(result.resourceBudget.geometry.vertexCount.confidence, "VALIDATED");
    assert.equal(result.resourceBudget.geometry.vertexCount.value, 3);
    assert.equal(result.resourceBudget.bytes.dataUriBytes.value, resourceGraph.dataUriBytes);
    assert.ok(resourceGraph.dataUriBytes > 0);
    assert.equal(result.preservationCoverage.animations, false);
    assert.ok(!result.diagnostics.some((d) => d.diagnostic.code === "GLTF_TRANSFORM:NO_STRUCTURAL_DATA"));
    // CORR1 blocker #5: a real projection was assembled, so this result
    // must report itself complete.
    assert.equal(result.structuralInspectionComplete, true);
  }));

void test("assembleInspectionResult: without a gltf-transform inspection, degrades honestly instead of fabricating data", () =>
  withTempDir(async (dir) => {
    const gltfJson = buildOneTriangleGltfJson();
    const rootPath = join(dir, "sample.gltf");
    await writeFile(rootPath, JSON.stringify(gltfJson), "utf8");

    const preflight = await admitPreflight(rootPath);
    const resourceGraph = await resolveGltfResourceGraph(gltfJson, rootPath, dir);

    const result = assembleInspectionResult({
      rootFilePath: rootPath,
      preflight,
      resourceGraph,
      validatorDiagnostics: [],
      gltfTransformDiagnostics: [],
    });

    assert.equal(result.meshes.length, 0);
    assert.equal(result.sceneGraph.nodes.length, 0);
    for (const feature of Object.keys(result.preservationCoverage)) {
      assert.equal((result.preservationCoverage as Record<string, boolean>)[feature], false);
    }
    assert.equal(result.resourceBudget.geometry.vertexCount.confidence, "UNKNOWN_OR_UNSAFE");
    assert.equal(result.resourceBudget.counts.meshCount.confidence, "DECLARED_ONLY");
    assert.equal(result.resourceBudget.counts.meshCount.value, 1);
    assert.equal(result.resourceBudget.counts.primitiveCount.confidence, "UNKNOWN_OR_UNSAFE");
    assert.ok(result.diagnostics.some((d) => d.diagnostic.code === "GLTF_TRANSFORM:NO_STRUCTURAL_DATA"));
    // CORR1 blocker #5: no projection was supplied, so this degraded
    // result must never claim structural-inspection completeness.
    assert.equal(result.structuralInspectionComplete, false);
  }));

void test("assembleInspectionResult: extensionMismatch is true when the root file's extension disagrees with the content-detected format", () =>
  withTempDir(async (dir) => {
    const gltfJson = buildOneTriangleGltfJson();
    // Deliberately misnamed: valid standalone glTF JSON bytes (detected
    // format GLTF), but saved with a ".glb" extension.
    const rootPath = join(dir, "sample.glb");
    await writeFile(rootPath, JSON.stringify(gltfJson), "utf8");

    const preflight = await admitPreflight(rootPath);
    const resourceGraph = await resolveGltfResourceGraph(gltfJson, rootPath, dir);

    const result = assembleInspectionResult({
      rootFilePath: rootPath,
      preflight,
      resourceGraph,
      validatorDiagnostics: [],
      gltfTransformDiagnostics: [],
    });

    assert.equal(result.containerEvidence.detectedFormat, "GLTF");
    assert.equal(result.containerEvidence.extensionMismatch, true);
  }));
