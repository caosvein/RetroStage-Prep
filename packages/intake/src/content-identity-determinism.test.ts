/**
 * RSP-5 prompt §6 step 6 (identity half) / §19 ("Logical content
 * identities"): confirms, across the FULL assembled pipeline (preflight ->
 * resource-graph -> gltf-transform -> `assembleInspectionResult`) rather
 * than any single stage in isolation, that:
 *
 *  - identical admitted source bytes produce byte-identical
 *    `InspectionStructuralLocator` values on repeated assembly (determinism);
 *  - two sources with different content produce different
 *    `SourceGraphHash`es and therefore different content IDs even at the
 *    exact same structural locator (the graph-hash binding actually
 *    distinguishes sources, not merely structural position);
 *  - a multi-mesh, multi-primitive source's content-ID locators track
 *    each entity's own DECLARED array position exactly, never
 *    construction/iteration order; and
 *  - every assembled `InspectionResult` satisfies its own
 *    `isInspectionResult` runtime guard end-to-end.
 *
 * `gltf-transform-job.test.ts` already covers determinism at the single
 * worker-projection level; this file exercises the same property one
 * layer up, at the fully-assembled `InspectionResult` `intake`'s own
 * callers actually consume.
 */

import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";

import { isInspectionResult, type InspectionResult } from "@retrostage-prep/inspection";
import { ProcessingJobRunner } from "@retrostage-prep/processing-jobs";

import {
  assembleInspectionResult,
  createGltfTransformOnlyTrustedWorkerEntrypoints,
  preflightSource,
  resolveGltfResourceGraph,
  startGltfTransformJob,
  type AdmittedIntakePreflightResult,
} from "./index.ts";
import type { GeometryAnalysisBudgetWire } from "./gltf-transform-worker-protocol.ts";

const GENEROUS_TIMEOUT_MS = 20_000;
// RSP-6A CORR1-C: `geometryAnalysisBudget` is now a required wire field.
const GENEROUS_GEOMETRY_ANALYSIS_BUDGET: GeometryAnalysisBudgetWire = {
  maxTriangleCountForDeepTopologyAnalysis: 1_000_000,
  // CORR2 (blocker E): generous on both axes -- this constant exists so
  // tests unrelated to budget behavior never hit either limit.
  maxCumulativeTriangleCountForDeepTopologyAnalysisPerSource: 10_000_000,
};

function positionBuffer(offset: number): { readonly bytes: Uint8Array; readonly uri: string } {
  // `offset` perturbs every vertex so two fixtures built with different
  // offsets are genuinely different admitted source bytes, not merely
  // differently-labeled copies of the same content.
  const floats = new Float32Array([0 + offset, 0, 0, 1 + offset, 0, 0, 0 + offset, 1, 0]);
  const bytes = new Uint8Array(floats.buffer, floats.byteOffset, floats.byteLength);
  return { bytes, uri: `data:application/octet-stream;base64,${Buffer.from(bytes).toString("base64")}` };
}

function buildOneMeshGltfJson(offset: number): Record<string, unknown> {
  const { bytes, uri } = positionBuffer(offset);
  return {
    asset: { version: "2.0" },
    scene: 0,
    scenes: [{ nodes: [0] }],
    nodes: [{ mesh: 0 }],
    meshes: [{ primitives: [{ attributes: { POSITION: 0 }, mode: 4 }] }],
    accessors: [{ bufferView: 0, componentType: 5126, count: 3, type: "VEC3", min: [0, 0, 0], max: [1, 1, 0] }],
    bufferViews: [{ buffer: 0, byteOffset: 0, byteLength: bytes.byteLength }],
    buffers: [{ uri, byteLength: bytes.byteLength }],
  };
}

/** Two meshes sharing one buffer's worth of position data: mesh 0 has one primitive, mesh 1 has two -- built to confirm content-ID locators track declared array position, never construction order. */
function buildTwoMeshGltfJson(): Record<string, unknown> {
  const { bytes, uri } = positionBuffer(0);
  return {
    asset: { version: "2.0" },
    scene: 0,
    scenes: [{ nodes: [0, 1] }],
    nodes: [{ mesh: 0 }, { mesh: 1 }],
    meshes: [
      { primitives: [{ attributes: { POSITION: 0 }, mode: 4 }] },
      { primitives: [{ attributes: { POSITION: 1 }, mode: 4 }, { attributes: { POSITION: 2 }, mode: 4 }] },
    ],
    accessors: [
      { bufferView: 0, componentType: 5126, count: 3, type: "VEC3", min: [0, 0, 0], max: [1, 1, 0] },
      { bufferView: 0, componentType: 5126, count: 3, type: "VEC3", min: [0, 0, 0], max: [1, 1, 0] },
      { bufferView: 0, componentType: 5126, count: 3, type: "VEC3", min: [0, 0, 0], max: [1, 1, 0] },
    ],
    bufferViews: [{ buffer: 0, byteOffset: 0, byteLength: bytes.byteLength }],
    buffers: [{ uri, byteLength: bytes.byteLength }],
  };
}

async function withTempDir<T>(fn: (dir: string) => Promise<T>): Promise<T> {
  const dir = await mkdtemp(join(tmpdir(), "rsp5-content-identity-test-"));
  try {
    return await fn(dir);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

async function assembleFromFixture(dir: string, gltfJson: Record<string, unknown>): Promise<InspectionResult> {
  const rootPath = join(dir, "sample.gltf");
  await writeFile(rootPath, JSON.stringify(gltfJson), "utf8");

  const preflight = (await preflightSource(rootPath)) as AdmittedIntakePreflightResult;
  assert.equal(preflight.kind, "ADMITTED_FOR_FULL_INSPECTION");
  const resourceGraph = await resolveGltfResourceGraph(gltfJson, rootPath, dir);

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

  return assembleInspectionResult({
    rootFilePath: rootPath,
    preflight,
    resourceGraph,
    validatorDiagnostics: [],
    gltfTransformInspection: outcome.inspection,
    gltfTransformDiagnostics: outcome.diagnostics,
  });
}

void test("content identity: repeated full-pipeline assembly of the same physical source produces byte-identical content IDs and SourceGraphHash", () =>
  withTempDir(async (dir) => {
    const gltfJson = buildOneMeshGltfJson(0);
    const first = await assembleFromFixture(dir, gltfJson);
    const second = await assembleFromFixture(dir, gltfJson);

    assert.equal(first.sourceGraphHash, second.sourceGraphHash);
    assert.equal(first.meshes[0]?.meshId.value, second.meshes[0]?.meshId.value);
    assert.equal(first.sceneGraph.nodes[0]?.nodeId.value, second.sceneGraph.nodes[0]?.nodeId.value);
    assert.equal(first.meshes[0]?.primitives[0]?.primitiveId.value, second.meshes[0]?.primitives[0]?.primitiveId.value);
  }));

void test("content identity: two sources with different content produce different SourceGraphHash and different content IDs at the same structural locator", () =>
  Promise.all([withTempDir((dir) => assembleFromFixture(dir, buildOneMeshGltfJson(0))), withTempDir((dir) => assembleFromFixture(dir, buildOneMeshGltfJson(100)))]).then(
    ([first, second]) => {
      assert.notEqual(first.sourceGraphHash, second.sourceGraphHash);
      // Same locator ("0") on both sides -- proves the difference comes
      // from the SourceGraphHash binding, not from a different position.
      assert.equal(first.meshes[0]?.meshId.locator, "0");
      assert.equal(second.meshes[0]?.meshId.locator, "0");
      assert.notEqual(first.meshes[0]?.meshId.value, second.meshes[0]?.meshId.value);
    },
  ));

void test("content identity: locators track declared array position exactly, never construction order", () =>
  withTempDir(async (dir) => {
    const result = await assembleFromFixture(dir, buildTwoMeshGltfJson());

    assert.equal(result.meshes.length, 2);
    assert.equal(result.meshes[0]?.meshId.locator, "0");
    assert.equal(result.meshes[1]?.meshId.locator, "1");
    assert.equal(result.meshes[1]?.primitives.length, 2);
    assert.equal(result.meshes[1]?.primitives[0]?.primitiveId.locator, "1.0");
    assert.equal(result.meshes[1]?.primitives[1]?.primitiveId.locator, "1.1");

    // Every content ID's own `value` must match the documented template
    // exactly -- never re-derived differently by a different call site.
    for (const mesh of result.meshes) {
      assert.equal(mesh.meshId.value, `mesh:${result.sourceGraphHash}:${mesh.meshId.locator}`);
    }
  }));

void test("content identity: the fully assembled InspectionResult satisfies its own isInspectionResult runtime guard", () =>
  withTempDir(async (dir) => {
    const result = await assembleFromFixture(dir, buildTwoMeshGltfJson());
    assert.ok(isInspectionResult(result));
  }));
