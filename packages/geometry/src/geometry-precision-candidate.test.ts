/**
 * RSP-6F-B §79: the required pure-candidate test matrix for
 * `createGeometryPrecisionCandidate` (`geometry-precision-candidate.ts`).
 *
 * Deliberately does NOT re-test the quantization MATH itself in depth
 * (round-half-away-from-zero, -0 canonicalization, per-axis basis
 * correctness, displacement/bounds metrics) -- that is
 * `geometry-quantization.test.ts`'s own, already-exhaustive job
 * (RSP-6F-A), and this module never reimplements that transform, only
 * delegates to it. This file tests the CANDIDATE WRAPPER's own real
 * responsibilities: topology-basis-kind handling, identity/
 * logicalOutputIdentity passthrough, index-domain validation, source
 * immutability, determinism, and outcome propagation from the wrapped
 * `quantizePositions` call.
 */
import assert from "node:assert/strict";
import { test } from "node:test";

import { createGeometryPrecisionCandidate } from "./geometry-precision-candidate.ts";
import type { GeometryPrecisionCandidateRequest } from "./geometry-precision-candidate-types.ts";
import { GEOMETRY_PRECISION_CANDIDATE_VERSION } from "./geometry-precision-candidate-version.ts";
import { GEOMETRY_PRECISION_PARAMETERS_VERSION } from "./geometry-precision-version.ts";
import type { GeometryAnalysisIdentity } from "./primitive-input.ts";
import type { PositionQuantizationBasis, ResolvedGeometryPrecisionParameters } from "./geometry-precision-types.ts";
import type { LogicalOutputIdentity } from "@retrostage-prep/contracts";

const IDENTITY: GeometryAnalysisIdentity = {
  sourceGraphHash: "sourceGraph:test-1",
  primitiveLocatorValue: "primitive:0/0",
  meshLocatorValue: "mesh:0",
  contentSelectionIdentityValue: "contentSelection:test-1",
};

const LOGICAL_OUTPUT_IDENTITY = "rsp4.logicalOutputIdentity.v1:test-fixture" as unknown as LogicalOutputIdentity;

const UNIT_BASIS: PositionQuantizationBasis = {
  x: { origin: 0, step: 1 },
  y: { origin: 0, step: 1 },
  z: { origin: 0, step: 1 },
};

const QUANTIZE_PARAMETERS: ResolvedGeometryPrecisionParameters = {
  parametersVersion: GEOMETRY_PRECISION_PARAMETERS_VERSION,
  intent: "PRECISION_HIGH",
  position: { kind: "QUANTIZE", basis: UNIT_BASIS },
};

const NONE_PARAMETERS: ResolvedGeometryPrecisionParameters = {
  parametersVersion: GEOMETRY_PRECISION_PARAMETERS_VERSION,
  intent: "PRECISION_NONE",
  position: { kind: "NONE" },
};

const AMPLE_BUDGET = { maxVertexCount: 1_000, maxScalarCount: 3_000, maxOutputBufferBytes: 1_000_000 };

// A single triangle: 3 vertices, off-grid by a fraction of the unit step
// on every axis, so QUANTIZE parameters actually move every vertex.
const TRIANGLE_POSITIONS = new Float32Array([0.3, 0.3, 0.3, 1.2, 0.1, -0.4, -0.6, 1.4, 0.2]);
const TRIANGLE_INDICES = new Uint32Array([0, 1, 2]);

function baseRequest(overrides: Partial<GeometryPrecisionCandidateRequest> = {}): GeometryPrecisionCandidateRequest {
  return {
    identity: IDENTITY,
    logicalOutputIdentity: LOGICAL_OUTPUT_IDENTITY,
    topologyBasisKind: "GENERATED_TOPOLOGY_CANDIDATE",
    preparedPositions: TRIANGLE_POSITIONS,
    indices: TRIANGLE_INDICES,
    parameters: QUANTIZE_PARAMETERS,
    resourceBudget: AMPLE_BUDGET,
    ...overrides,
  };
}

void test("PC1: GENERATED_TOPOLOGY_CANDIDATE basis kind is echoed back on the candidate", () => {
  const outcome = createGeometryPrecisionCandidate(baseRequest({ topologyBasisKind: "GENERATED_TOPOLOGY_CANDIDATE" }));
  assert.equal(outcome.kind, "GENERATED");
  if (outcome.kind !== "GENERATED") throw new Error("unreachable");
  assert.equal(outcome.candidate.topologyBasisKind, "GENERATED_TOPOLOGY_CANDIDATE");
});

void test("PC2: NO_TOPOLOGY_REDUCTION basis kind is echoed back on the candidate -- NO_REDUCTION never means skip Stage 40", () => {
  const outcome = createGeometryPrecisionCandidate(baseRequest({ topologyBasisKind: "NO_TOPOLOGY_REDUCTION" }));
  assert.equal(outcome.kind, "GENERATED");
  if (outcome.kind !== "GENERATED") throw new Error("unreachable");
  assert.equal(outcome.candidate.topologyBasisKind, "NO_TOPOLOGY_REDUCTION");
  // Quantization itself still ran -- the topology basis kind is a label,
  // never a gate on whether quantization happens.
  assert.equal(outcome.candidate.parameters.position.kind, "QUANTIZE");
});

void test("PC3: an invalid topologyBasisKind is rejected as INVALID_REQUEST", () => {
  const outcome = createGeometryPrecisionCandidate(baseRequest({ topologyBasisKind: "SOMETHING_ELSE" as never }));
  assert.equal(outcome.kind, "INVALID_REQUEST");
});

void test("PC4: identity is passed through unchanged", () => {
  const outcome = createGeometryPrecisionCandidate(baseRequest());
  assert.equal(outcome.kind, "GENERATED");
  if (outcome.kind !== "GENERATED") throw new Error("unreachable");
  assert.deepEqual(outcome.candidate.identity, IDENTITY);
});

void test("PC5: logicalOutputIdentity is passed through unchanged, never recomputed", () => {
  const outcome = createGeometryPrecisionCandidate(baseRequest());
  assert.equal(outcome.kind, "GENERATED");
  if (outcome.kind !== "GENERATED") throw new Error("unreachable");
  assert.equal(outcome.candidate.logicalOutputIdentity, LOGICAL_OUTPUT_IDENTITY);
});

void test("PC6: candidateVersion is the real, versioned marker", () => {
  const outcome = createGeometryPrecisionCandidate(baseRequest());
  assert.equal(outcome.kind, "GENERATED");
  if (outcome.kind !== "GENERATED") throw new Error("unreachable");
  assert.equal(outcome.candidate.candidateVersion, GEOMETRY_PRECISION_CANDIDATE_VERSION);
});

void test("PC7: positions are actually quantized under a QUANTIZE policy -- every component moves onto the unit grid", () => {
  const outcome = createGeometryPrecisionCandidate(baseRequest());
  assert.equal(outcome.kind, "GENERATED");
  if (outcome.kind !== "GENERATED") throw new Error("unreachable");
  const { positions } = outcome.candidate;
  assert.equal(positions.length, TRIANGLE_POSITIONS.length);
  for (const value of positions) {
    assert.ok(Number.isInteger(value), `expected every quantized component to land on the unit grid; got ${String(value)}`);
  }
  // At least one component actually changed -- proves real quantization
  // occurred, not an accidental pass-through.
  assert.notDeepEqual(Array.from(positions), Array.from(TRIANGLE_POSITIONS));
});

void test("PC8: under NONE policy, positions are a real, owned, -0-canonicalized copy -- never a distinct NO_CHANGE outcome kind", () => {
  const outcome = createGeometryPrecisionCandidate(baseRequest({ parameters: NONE_PARAMETERS }));
  assert.equal(outcome.kind, "GENERATED");
  if (outcome.kind !== "GENERATED") throw new Error("unreachable");
  assert.deepEqual(Array.from(outcome.candidate.positions), Array.from(TRIANGLE_POSITIONS));
  assert.notEqual(outcome.candidate.positions, TRIANGLE_POSITIONS, "must be a newly-allocated buffer, never the same identity as the input");
  assert.equal(outcome.candidate.basis, undefined, "basis evidence must be undefined under the NONE policy");
});

void test("PC9: indices are unchanged in value but returned as an independent, owned Uint32Array", () => {
  const outcome = createGeometryPrecisionCandidate(baseRequest());
  assert.equal(outcome.kind, "GENERATED");
  if (outcome.kind !== "GENERATED") throw new Error("unreachable");
  assert.deepEqual(Array.from(outcome.candidate.indices), Array.from(TRIANGLE_INDICES));
  assert.notEqual(outcome.candidate.indices, TRIANGLE_INDICES, "must be an independent copy, never the same buffer identity as the input");
});

void test("PC10: basis evidence mirrors parameters.position.basis under QUANTIZE", () => {
  const outcome = createGeometryPrecisionCandidate(baseRequest());
  assert.equal(outcome.kind, "GENERATED");
  if (outcome.kind !== "GENERATED") throw new Error("unreachable");
  assert.deepEqual(outcome.candidate.basis, UNIT_BASIS);
});

void test("PC11: source preparedPositions buffer is never mutated", () => {
  const positionsCopy = Float32Array.from(TRIANGLE_POSITIONS);
  createGeometryPrecisionCandidate(baseRequest({ preparedPositions: positionsCopy }));
  assert.deepEqual(Array.from(positionsCopy), Array.from(TRIANGLE_POSITIONS));
});

void test("PC12: source indices buffer is never mutated", () => {
  const indicesCopy = Uint32Array.from(TRIANGLE_INDICES);
  createGeometryPrecisionCandidate(baseRequest({ indices: indicesCopy }));
  assert.deepEqual(Array.from(indicesCopy), Array.from(TRIANGLE_INDICES));
});

void test("PC13: identical input produces identical result (determinism)", () => {
  const outcomeA = createGeometryPrecisionCandidate(baseRequest());
  const outcomeB = createGeometryPrecisionCandidate(baseRequest());
  assert.equal(outcomeA.kind, "GENERATED");
  assert.equal(outcomeB.kind, "GENERATED");
  if (outcomeA.kind !== "GENERATED" || outcomeB.kind !== "GENERATED") throw new Error("unreachable");
  assert.deepEqual(Array.from(outcomeA.candidate.positions), Array.from(outcomeB.candidate.positions));
  assert.deepEqual(outcomeA.candidate.quantizationMetrics, outcomeB.candidate.quantizationMetrics);
});

void test("PC14: an indices.length not divisible by 3 is rejected as INVALID_REQUEST", () => {
  const outcome = createGeometryPrecisionCandidate(baseRequest({ indices: new Uint32Array([0, 1]) }));
  assert.equal(outcome.kind, "INVALID_REQUEST");
});

void test("PC15: an out-of-range index is rejected as INVALID_REQUEST, never a silent out-of-bounds read", () => {
  const outcome = createGeometryPrecisionCandidate(baseRequest({ indices: new Uint32Array([0, 1, 99]) }));
  assert.equal(outcome.kind, "INVALID_REQUEST");
});

void test("PC16: a negative/non-integer index is rejected as INVALID_REQUEST", () => {
  const outcome = createGeometryPrecisionCandidate(baseRequest({ indices: [0, 1, 1.5] }));
  assert.equal(outcome.kind, "INVALID_REQUEST");
});

void test("PC17: a preparedPositions.length not divisible by 3 is rejected as INVALID_REQUEST", () => {
  const outcome = createGeometryPrecisionCandidate(baseRequest({ preparedPositions: [0, 0], indices: new Uint32Array([]) }));
  assert.equal(outcome.kind, "INVALID_REQUEST");
});

void test("PC18: a malformed ResolvedGeometryPrecisionParameters value is rejected as INVALID_REQUEST -- reuses RSP-6F-A's own validator", () => {
  const outcome = createGeometryPrecisionCandidate(
    baseRequest({ parameters: { parametersVersion: GEOMETRY_PRECISION_PARAMETERS_VERSION, intent: "NOT_A_REAL_INTENT", position: { kind: "NONE" } } as never }),
  );
  assert.equal(outcome.kind, "INVALID_REQUEST");
});

void test("PC19: a malformed resourceBudget is rejected as INVALID_REQUEST -- reuses RSP-6F-A's own validator", () => {
  const outcome = createGeometryPrecisionCandidate(baseRequest({ resourceBudget: { maxVertexCount: 0, maxScalarCount: 3, maxOutputBufferBytes: 12 } }));
  assert.equal(outcome.kind, "INVALID_REQUEST");
});

void test("PC20: a request that exceeds the resource budget is rejected as RESOURCE_LIMIT, not INVALID_REQUEST -- propagated honestly from quantizePositions", () => {
  const outcome = createGeometryPrecisionCandidate(baseRequest({ resourceBudget: { maxVertexCount: 1, maxScalarCount: 3, maxOutputBufferBytes: 1_000_000 } }));
  assert.equal(outcome.kind, "RESOURCE_LIMIT");
});

void test("PC21: a non-finite position value is rejected as INVALID_REQUEST -- delegated to quantizePositions's own full value scan, never duplicated here", () => {
  const outcome = createGeometryPrecisionCandidate(baseRequest({ preparedPositions: [0, 0, 0, Number.NaN, 0, 0, 0, 0, 0] }));
  assert.equal(outcome.kind, "INVALID_REQUEST");
});

void test("PC22: quantizer implementation evidence is reused verbatim from RSP-6F-A's own PositionQuantizationResult", () => {
  const outcome = createGeometryPrecisionCandidate(baseRequest());
  assert.equal(outcome.kind, "GENERATED");
  if (outcome.kind !== "GENERATED") throw new Error("unreachable");
  assert.equal(outcome.candidate.quantizer.implementationCapability, "GEOMETRY_POSITION_QUANTIZATION");
  assert.equal(outcome.candidate.quantizer.determinismClass, "LOGICALLY_DETERMINISTIC");
  assert.ok(outcome.candidate.quantizer.implementationVersion.length > 0);
});

void test("PC23: an empty index buffer (zero vertices referenced) is a legitimate, valid request, not an error", () => {
  const outcome = createGeometryPrecisionCandidate(baseRequest({ indices: new Uint32Array([]), preparedPositions: new Float32Array([]) }));
  assert.equal(outcome.kind, "GENERATED");
  if (outcome.kind !== "GENERATED") throw new Error("unreachable");
  assert.equal(outcome.candidate.indices.length, 0);
  assert.equal(outcome.candidate.positions.length, 0);
});
