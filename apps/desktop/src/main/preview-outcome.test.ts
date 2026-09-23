import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";

import {
  createInspectionContainerEvidence,
  createInspectionExtensionUsage,
  createInspectionPreservationCoverage,
  createInspectionResourceBudgetEstimate,
  createInspectionResult,
  createInspectionSceneGraph,
  type InspectionResult,
} from "@retrostage-prep/inspection";
import { buildTrivialResourceGraph } from "@retrostage-prep/intake";
import type { IntakeInspectionCandidateOutcome } from "@retrostage-prep/intake";

import type { HeavyJobId } from "./heavy-job-coordinator.ts";
import { describeBlockedOutcome, toHeavyJobOutcomeEvent, toPreviewSubsetPruneOutcomeEvent } from "./preview-outcome.ts";
import type { PreviewSubsetPruneRequestId, PreviewSubsetPruneRequestOutcome } from "./preview-subset-prune-coordinator.ts";

// ---------------------------------------------------------------------------
// Shared fixtures -- real @retrostage-prep/inspection constructors (never
// hand-typed InspectionResult literals), mirroring
// packages/preview-babylon/src/preview-admission.test.ts's own established
// buildInspectionResult()/buildMinimalGlb() pattern.
// ---------------------------------------------------------------------------

async function withTempDir<T>(fn: (dir: string) => Promise<T>): Promise<T> {
  const dir = await mkdtemp(join(tmpdir(), "rsp5-preview-ipc-test-"));
  try {
    return await fn(dir);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

function measured(value: number) {
  return { value, confidence: "VALIDATED" as const };
}

/**
 * All 15 `@retrostage-prep/asset-semantics` `PreservationFeature` keys,
 * hardcoded here rather than imported: `apps/desktop` has no dependency
 * on `@retrostage-prep/asset-semantics` (it never needs that package's
 * own vocabulary directly, only `@retrostage-prep/inspection`'s already-
 * normalized `InspectionResult`), so adding one purely for this test
 * fixture would be an unnecessary new dependency for a minimal step.
 * `createInspectionPreservationCoverage` itself is the authority that
 * enforces this exact key set; a real mismatch here would fail these
 * tests' own typecheck, not silently pass.
 */
function fullPreservationCoverage() {
  return {
    positions: false,
    normals: false,
    tangents: false,
    uvSets: false,
    vertexColors: false,
    customAttributes: false,
    skinJointsWeights: false,
    morphTargets: false,
    animations: false,
    cameras: false,
    lights: false,
    instancing: false,
    knownExtensions: false,
    unknownExtensions: false,
    extrasMetadata: false,
  };
}

function buildInspectionResult(sourceGraphHash: string): InspectionResult {
  return createInspectionResult({
    semanticNormalizationVersion: "asset-semantics-v1",
    sourceGraphHash,
    containerEvidence: createInspectionContainerEvidence({
      detectedFormat: "GLB",
      formatVersion: { value: "2.0", confidence: "HEADER_DERIVED" },
      extensionMismatch: false,
    }),
    resources: [],
    sceneGraph: createInspectionSceneGraph({ scenes: [], nodes: [] }),
    extensionUsage: createInspectionExtensionUsage([]),
    preservationCoverage: createInspectionPreservationCoverage(fullPreservationCoverage()),
    resourceBudget: createInspectionResourceBudgetEstimate({
      bytes: {
        rootContainerBytes: measured(64),
        rootJsonBytes: measured(64),
        totalResolvedSourceBytes: measured(64),
        dataUriBytes: measured(0),
      },
      counts: {
        resolvedResourceCount: measured(0),
        nodeCount: measured(0),
        meshCount: measured(0),
        primitiveCount: measured(0),
        accessorCount: measured(0),
        materialCount: measured(0),
        textureCount: measured(0),
        imageCount: measured(0),
        animationCount: measured(0),
        animationChannelCount: measured(0),
        animationSamplerCount: measured(0),
        skinCount: measured(0),
        jointCount: measured(0),
        morphTargetCount: measured(0),
      },
      geometry: { vertexCount: measured(0), triangleCount: measured(0) },
      textureCost: { aggregateTexturePixelCount: measured(0) },
      workingSet: {
        estimatedInspectionWorkingSetBytes: measured(65536),
        estimatedPreviewWorkingSetBytes: measured(65536),
      },
    }),
    structuralInspectionComplete: true,
  });
}

function buildGlbBytes(jsonObj: unknown): Buffer {
  const jsonBytesRaw = Buffer.from(JSON.stringify(jsonObj), "utf8");
  const pad = (4 - (jsonBytesRaw.length % 4)) % 4;
  const jsonBytes = Buffer.concat([jsonBytesRaw, Buffer.alloc(pad, 0x20)]);
  const totalLength = 12 + 8 + jsonBytes.length;
  const header = Buffer.alloc(12);
  header.writeUInt32LE(0x46546c67, 0);
  header.writeUInt32LE(2, 4);
  header.writeUInt32LE(totalLength, 8);
  const chunkHeader = Buffer.alloc(8);
  chunkHeader.writeUInt32LE(jsonBytes.length, 0);
  chunkHeader.writeUInt32LE(0x4e4f534a, 4);
  return Buffer.concat([header, chunkHeader, jsonBytes]);
}

const FAKE_JOB_ID = "fake-job-id" as HeavyJobId;

void test("describeBlockedOutcome: describes every non-INSPECTED candidate outcome without throwing, always a non-empty reason plus a diagnostics array", () => {
  const cases: readonly Exclude<IntakeInspectionCandidateOutcome, { readonly state: "INSPECTED" }>[] = [
    { state: "BLOCKED_RESOURCE_GRAPH", diagnostics: [] },
    { state: "INSPECTION_INCOMPLETE", diagnostics: [], partialResult: buildInspectionResult("x".repeat(64)) },
    { state: "BLOCKED_PREFLIGHT", preflightKind: "BLOCKED_RESOURCE_BUDGET", diagnostics: [] },
    {
      state: "BLOCKED_UNSAFE_REFERENCE",
      unsafeReferences: [{ role: "BUFFER", resourceIndex: 0, rawUri: "../evil", reason: "traversal" }],
      diagnostics: [],
    },
    { state: "SOURCE_CHANGED_DURING_INTAKE", reason: "mtime differed", changedResources: [], diagnostics: [] },
    {
      state: "BLOCKED_VALIDATION",
      reason: { kind: "JOB_UNSUCCESSFUL", jobOutcomeState: "TIMED_OUT" },
      diagnostics: [],
    },
    {
      state: "INSPECTION_JOB_UNSUCCESSFUL",
      jobFailures: [{ job: "gltf-transform", jobOutcomeState: "FAILED" }],
      diagnostics: [],
      partialResult: buildInspectionResult("y".repeat(64)),
    },
    { state: "BLOCKED_LARGE_SOURCE_JOB", reason: "FAILED", diagnostics: [] },
    { state: "BLOCKED_LARGE_SOURCE_JOB", reason: "TIMED_OUT", diagnostics: [] },
    { state: "CANCELLED" },
  ];

  for (const outcome of cases) {
    const description = describeBlockedOutcome(outcome);
    assert.equal(typeof description.reason, "string");
    assert.ok(description.reason.length > 0, `expected a non-empty reason for state "${outcome.state}"`);
    assert.ok(Array.isArray(description.diagnostics), `expected a diagnostics array for state "${outcome.state}"`);
  }
});

void test("describeBlockedOutcome: RSP-5 correction \u00a72 -- a real BLOCKED_PREFLIGHT diagnostic's own exact message (e.g. preflight.ts's byte-count-vs-limit text) surfaces in `reason`, not the old generic template alone; the full diagnostic is also carried in `diagnostics`, never discarded", () => {
  const realDiagnosticMessage =
    'Root container is 340000000 bytes, exceeding the 268435456-byte budget; rejected before any content beyond this size check was read.';
  const outcome: Exclude<IntakeInspectionCandidateOutcome, { readonly state: "INSPECTED" }> = {
    state: "BLOCKED_PREFLIGHT",
    preflightKind: "BLOCKED_RESOURCE_BUDGET",
    diagnostics: [
      {
        diagnostic: { severity: "error", code: "RSP5-INTAKE-PREFLIGHT-007", message: realDiagnosticMessage },
        source: "PREFLIGHT",
      },
    ],
  };

  const description = describeBlockedOutcome(outcome);

  // The prior bug: `reason` was ONLY `the source was not admitted for
  // inspection (BLOCKED_RESOURCE_BUDGET)` -- the exact text the owner's
  // screenshot showed, with zero numbers. It must now contain the real,
  // specific diagnostic message.
  assert.ok(
    description.reason.includes(realDiagnosticMessage),
    `expected reason to include the real preflight diagnostic message, got: ${description.reason}`,
  );
  assert.ok(description.reason.includes("BLOCKED_RESOURCE_BUDGET"));

  assert.equal(description.diagnostics.length, 1);
  assert.deepEqual(description.diagnostics[0], {
    severity: "error",
    code: "RSP5-INTAKE-PREFLIGHT-007",
    message: realDiagnosticMessage,
    source: "PREFLIGHT",
  });
});

void test("describeBlockedOutcome: a BLOCKED_PREFLIGHT outcome with genuinely empty diagnostics still falls back to the generic template (never throws, never fabricates detail that was not there)", () => {
  const outcome: Exclude<IntakeInspectionCandidateOutcome, { readonly state: "INSPECTED" }> = {
    state: "BLOCKED_PREFLIGHT",
    preflightKind: "RESOURCE_MISSING",
    diagnostics: [],
  };
  const description = describeBlockedOutcome(outcome);
  assert.equal(description.reason, "the source was not admitted for inspection (RESOURCE_MISSING)");
  assert.deepEqual(description.diagnostics, []);
});

void test("describeBlockedOutcome: BLOCKED_LARGE_SOURCE_JOB prefers a real underlying diagnostic's message, and falls back to a distinct FAILED-vs-TIMED_OUT template when diagnostics is genuinely empty", () => {
  const withDiagnostic: Exclude<IntakeInspectionCandidateOutcome, { readonly state: "INSPECTED" }> = {
    state: "BLOCKED_LARGE_SOURCE_JOB",
    reason: "FAILED",
    diagnostics: [
      {
        diagnostic: { severity: "error", code: "RSP5-INTAKE-LARGESOURCE-JOB-001", message: "the large-source child process exited unexpectedly" },
        source: "PREFLIGHT",
      },
    ],
  };
  const describedWithDiagnostic = describeBlockedOutcome(withDiagnostic);
  assert.equal(describedWithDiagnostic.reason, "the large-source child process exited unexpectedly");
  assert.equal(describedWithDiagnostic.diagnostics.length, 1);

  const failedNoDiagnostics: Exclude<IntakeInspectionCandidateOutcome, { readonly state: "INSPECTED" }> = {
    state: "BLOCKED_LARGE_SOURCE_JOB",
    reason: "FAILED",
    diagnostics: [],
  };
  assert.equal(describeBlockedOutcome(failedNoDiagnostics).reason, "the large-source admission check failed");

  const timedOutNoDiagnostics: Exclude<IntakeInspectionCandidateOutcome, { readonly state: "INSPECTED" }> = {
    state: "BLOCKED_LARGE_SOURCE_JOB",
    reason: "TIMED_OUT",
    diagnostics: [],
  };
  assert.equal(describeBlockedOutcome(timedOutNoDiagnostics).reason, "the large-source admission check timed out");
});

void test("toHeavyJobOutcomeEvent: a STALLED_NO_PROGRESS coordinator outcome passes through unchanged", async () => {
  const event = await toHeavyJobOutcomeEvent(FAKE_JOB_ID, "/does/not/matter", {
    kind: "STALLED_NO_PROGRESS",
    stallMs: 12345,
  });
  assert.deepEqual(event, { jobId: FAKE_JOB_ID, kind: "STALLED_NO_PROGRESS", stallMs: 12345 });
});

void test("toHeavyJobOutcomeEvent: a non-INSPECTED candidate outcome becomes a BLOCKED event carrying both reason and diagnostics", async () => {
  const event = await toHeavyJobOutcomeEvent(FAKE_JOB_ID, "/does/not/matter", {
    kind: "CANDIDATE_OUTCOME",
    outcome: { state: "CANCELLED" },
  });
  assert.equal(event.kind, "BLOCKED");
  if (event.kind !== "BLOCKED") return;
  assert.match(event.reason, /cancelled/);
  assert.deepEqual(event.diagnostics, []);
});

void test("toHeavyJobOutcomeEvent: RSP-5 correction \u00a72 -- a BLOCKED_PREFLIGHT/BLOCKED_RESOURCE_BUDGET candidate outcome's real diagnostic reaches the pushed BLOCKED event's reason and diagnostics, not just the bare preflightKind", async () => {
  const realDiagnosticMessage =
    'GLB\'s JSON chunk declares 999999999 bytes, exceeding the 67108864-byte root-JSON budget.';
  const event = await toHeavyJobOutcomeEvent(FAKE_JOB_ID, "/does/not/matter", {
    kind: "CANDIDATE_OUTCOME",
    outcome: {
      state: "BLOCKED_PREFLIGHT",
      preflightKind: "BLOCKED_RESOURCE_BUDGET",
      diagnostics: [
        {
          diagnostic: { severity: "error", code: "RSP5-INTAKE-PREFLIGHT-015", message: realDiagnosticMessage },
          source: "PREFLIGHT",
        },
      ],
    },
  });
  assert.equal(event.kind, "BLOCKED");
  if (event.kind !== "BLOCKED") return;
  assert.ok(event.reason.includes(realDiagnosticMessage));
  assert.equal(event.diagnostics.length, 1);
  assert.equal(event.diagnostics[0]?.code, "RSP5-INTAKE-PREFLIGHT-015");
});

void test("toHeavyJobOutcomeEvent: an INSPECTED outcome stages a real snapshot into a PREVIEW_READY event", async () => {
  await withTempDir(async (dir) => {
    const glbPath = join(dir, "model.glb");
    await writeFile(glbPath, buildGlbBytes({ asset: { version: "2.0" } }));
    const graph = await buildTrivialResourceGraph(glbPath);
    const result = buildInspectionResult(String(graph.sourceGraphHash));

    const event = await toHeavyJobOutcomeEvent(FAKE_JOB_ID, glbPath, {
      kind: "CANDIDATE_OUTCOME",
      outcome: { state: "INSPECTED", result, contentSelectionIdentities: new Map(), geometrySemantics: [] },
    });

    assert.equal(event.kind, "PREVIEW_READY");
    if (event.kind !== "PREVIEW_READY") return;
    assert.equal(event.result, result);
    assert.equal(event.snapshot.primaryFileName, "model.glb");
    assert.equal(event.snapshot.resolvedResources.size, 0);
  });
});

void test("toHeavyJobOutcomeEvent: an INSPECTED outcome whose file changed since inspection becomes BLOCKED, not a stale preview", async () => {
  await withTempDir(async (dir) => {
    const glbPath = join(dir, "model.glb");
    await writeFile(glbPath, buildGlbBytes({ asset: { version: "2.0" } }));
    // A result claiming a hash that does not match the real file on disk.
    const result = buildInspectionResult("0".repeat(64));

    const event = await toHeavyJobOutcomeEvent(FAKE_JOB_ID, glbPath, {
      kind: "CANDIDATE_OUTCOME",
      outcome: { state: "INSPECTED", result, contentSelectionIdentities: new Map(), geometrySemantics: [] },
    });

    assert.equal(event.kind, "BLOCKED");
    if (event.kind !== "BLOCKED") return;
    assert.match(event.reason, /changed/);
    assert.equal(event.diagnostics.length, 1);
    assert.equal(event.diagnostics[0]?.source, "PREVIEW_STAGING");
  });
});


// ---------------------------------------------------------------------------
// toPreviewSubsetPruneOutcomeEvent
// ---------------------------------------------------------------------------

const FAKE_SUBSET_REQUEST_ID = "22222222-2222-2222-2222-222222222222" as PreviewSubsetPruneRequestId;

void test("toPreviewSubsetPruneOutcomeEvent: a PRUNED outcome becomes SUBSET_PREVIEW_READY, wrapping glbBytes into a snapshot with a synthetic file name and empty resolvedResources", () => {
  const glbBytes = new Uint8Array([1, 2, 3, 4]);
  const outcome: PreviewSubsetPruneRequestOutcome = {
    kind: "PRUNED",
    glbBytes,
    keptSelectedNodeCount: 1,
    passthroughAncestorNodeCount: 2,
    removedNodeCount: 3,
    buffersConsolidated: true,
  };

  const event = toPreviewSubsetPruneOutcomeEvent(FAKE_SUBSET_REQUEST_ID, outcome);

  assert.equal(event.kind, "SUBSET_PREVIEW_READY");
  if (event.kind !== "SUBSET_PREVIEW_READY") return;
  assert.equal(event.requestId, FAKE_SUBSET_REQUEST_ID);
  assert.equal(event.snapshot.primaryBytes, glbBytes);
  assert.equal(event.snapshot.resolvedResources.size, 0);
  assert.ok(event.snapshot.primaryFileName.length > 0);
  assert.notEqual(event.snapshot.primaryFileName, "hierarchy.gltf", "must never reuse the canonical source's own file name -- see this module's own doc comment");
  assert.equal(event.keptSelectedNodeCount, 1);
  assert.equal(event.passthroughAncestorNodeCount, 2);
  assert.equal(event.removedNodeCount, 3);
  assert.equal(event.buffersConsolidated, true, "buffersConsolidated must be carried through from the coordinator outcome, not dropped");
});

void test("toPreviewSubsetPruneOutcomeEvent: every non-PRUNED outcome kind becomes SUBSET_PREVIEW_BLOCKED with a non-empty reason", () => {
  const nonPrunedOutcomes: readonly PreviewSubsetPruneRequestOutcome[] = [
    { kind: "BLOCKED_MISSING_REQUIRED_EXTENSION", extensionName: "KHR_example" },
    { kind: "READ_FAILED", reason: "bad glb" },
    { kind: "STAGING_FAILED", reason: "could not re-verify the source" },
    { kind: "UNKNOWN_SOURCE" },
    { kind: "MALFORMED_WORKER_RESULT" },
    { kind: "FAILED", message: "boom" },
    { kind: "CANCELLED" },
    { kind: "TIMED_OUT", timeoutMs: 30_000 },
  ];

  for (const outcome of nonPrunedOutcomes) {
    const event = toPreviewSubsetPruneOutcomeEvent(FAKE_SUBSET_REQUEST_ID, outcome);
    assert.equal(event.kind, "SUBSET_PREVIEW_BLOCKED", `outcome kind "${outcome.kind}" must translate to SUBSET_PREVIEW_BLOCKED`);
    if (event.kind !== "SUBSET_PREVIEW_BLOCKED") continue;
    assert.equal(event.requestId, FAKE_SUBSET_REQUEST_ID);
    assert.ok(event.reason.length > 0, `outcome kind "${outcome.kind}" must produce a non-empty reason`);
  }
});
