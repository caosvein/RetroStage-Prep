/**
 * RSP-6F-D: `repairTangentsForCandidate` -- the single, pure, headless
 * orchestration entry point for one primitive's tangent-correctness
 * decision AND (when required) real generation. Mirrors
 * `createStaticGeometryCandidate`'s own 12-step discipline: cheap request
 * validation, explicit resource budget BEFORE any buffer copy or
 * third-party call, deep per-element validation only after the budget
 * gate passes, real third-party readiness check, exactly one generation
 * call, full output validation, honest result.
 *
 * This is the ONLY function in this package that calls
 * `meshoptimizer-tangents.ts` for tangent generation -- no other file in
 * `packages/geometry` reaches that adapter.
 *
 * Every rejected/unavailable/split-required state is returned as an
 * explicit `TangentRepairOutcome` member (governing task §68) -- never
 * thrown, except for a handful of genuinely-unreachable-for-valid-input
 * internal invariant violations (mirrors `static-candidate.ts`'s own
 * "structurally impossible" reservation for `throw`).
 */
import { evaluateTangentNecessity } from "./tangent-necessity.ts";
import { collapseCornerTangentsToVertexDomain } from "./tangent-corner-domain.ts";
import { ensureMeshoptimizerTangentsReady, generateCornerTangents } from "./meshoptimizer-tangents.ts";
import { TANGENT_REGENERATION_CONTRACT_VERSION, TANGENT_REGENERATION_IMPLEMENTATION_VERSION } from "./tangent-regeneration-version.ts";
import type { TangentRegenerationCandidate, TangentRepairOutcome, TangentRepairRequest } from "./tangent-regeneration-types.ts";

export type { TangentRepairRequest } from "./tangent-regeneration-types.ts";

function isFiniteNumber(value: number): boolean {
  return typeof value === "number" && Number.isFinite(value);
}

/**
 * Cheap, O(1) scalar/length-only shape checks -- run before any O(N)
 * per-element scan and before the resource-budget gate, mirroring
 * `findCheapRequestShapeInvalidity`'s own step-ordering discipline.
 */
function findCheapShapeInvalidity(request: TangentRepairRequest): string | undefined {
  if (!Number.isInteger(request.vertexCount) || request.vertexCount <= 0) {
    return `vertexCount must be a positive integer; got ${String(request.vertexCount)}.`;
  }
  if (request.indices.length === 0 || request.indices.length % 3 !== 0) {
    return `indices length ${String(request.indices.length)} must be a positive multiple of 3.`;
  }
  if (request.positions.length !== request.vertexCount * 3) {
    return `positions length ${String(request.positions.length)} does not equal vertexCount (${String(request.vertexCount)}) * 3.`;
  }
  if (request.normals.length !== request.vertexCount * 3) {
    return `normals length ${String(request.normals.length)} does not equal vertexCount (${String(request.vertexCount)}) * 3 -- normal count must equal the final candidate vertex-domain count.`;
  }
  if (request.effectiveUv.length !== request.vertexCount * 2) {
    return `effectiveUv length ${String(request.effectiveUv.length)} does not equal vertexCount (${String(request.vertexCount)}) * 2 -- UV element count must equal the final candidate vertex-domain count.`;
  }
  return undefined;
}

/** Deep, O(N) per-element scans -- run only after the cheap shape checks AND the resource budget gate have both already passed. */
function findDeepShapeInvalidity(request: TangentRepairRequest): string | undefined {
  for (let i = 0; i < request.positions.length; i += 1) {
    const value = request.positions[i];
    if (value === undefined || !isFiniteNumber(value)) {
      return `positions[${String(i)}] is not a finite number.`;
    }
  }
  for (let i = 0; i < request.normals.length; i += 1) {
    const value = request.normals[i];
    if (value === undefined || !isFiniteNumber(value)) {
      return `normals[${String(i)}] is not a finite number.`;
    }
  }
  for (let i = 0; i < request.effectiveUv.length; i += 1) {
    const value = request.effectiveUv[i];
    if (value === undefined || !isFiniteNumber(value)) {
      return `effectiveUv[${String(i)}] is not a finite number.`;
    }
  }
  for (let i = 0; i < request.indices.length; i += 1) {
    const value = request.indices[i];
    if (value === undefined || !Number.isInteger(value) || value < 0 || value >= request.vertexCount) {
      return `indices[${String(i)}] (${String(value)}) is not a valid index into the ${String(request.vertexCount)}-vertex final candidate domain.`;
    }
  }
  return undefined;
}

export async function repairTangentsForCandidate(request: TangentRepairRequest): Promise<TangentRepairOutcome> {
  const necessity = evaluateTangentNecessity(request.necessityEvidence);

  if (necessity.kind === "NOT_REQUIRED") {
    return { kind: "NOT_REQUIRED", reason: necessity.reason };
  }
  if (necessity.kind === "PRESERVED") {
    return { kind: "PRESERVED", reason: necessity.reason };
  }
  if (necessity.kind === "REGENERATION_REQUIRED_BUT_INPUT_UNAVAILABLE") {
    return { kind: "INPUT_UNAVAILABLE", reason: necessity.reason };
  }

  // necessity.kind === "REGENERATION_REQUIRED" from here on.

  const cheapShapeInvalidity = findCheapShapeInvalidity(request);
  if (cheapShapeInvalidity !== undefined) {
    return { kind: "INPUT_UNAVAILABLE", reason: cheapShapeInvalidity };
  }

  // Explicit resource budget, BEFORE any defensive buffer copy, the deep
  // O(N) shape scan, or the third-party call itself -- governing task,
  // CRITICAL: "bounded before allocation -- never allocate
  // triangleCount*cornerStride first and check limits later."
  const triangleCount = request.indices.length / 3;
  if (
    triangleCount > request.resourceBudget.maxTriangleCount ||
    request.indices.length > request.resourceBudget.maxCornerCount ||
    request.vertexCount > request.resourceBudget.maxVertexCount
  ) {
    return {
      kind: "RESOURCE_LIMIT",
      reason: `input (${String(request.vertexCount)} vertices, ${String(triangleCount)} triangles, ${String(request.indices.length)} corners) exceeds the supplied resource budget (max ${String(request.resourceBudget.maxVertexCount)} vertices, ${String(request.resourceBudget.maxTriangleCount)} triangles, ${String(request.resourceBudget.maxCornerCount)} corners). Rejected before any corner-domain buffer was allocated.`,
    };
  }

  const deepShapeInvalidity = findDeepShapeInvalidity(request);
  if (deepShapeInvalidity !== undefined) {
    return { kind: "INPUT_UNAVAILABLE", reason: deepShapeInvalidity };
  }

  const copiedIndices = Uint32Array.from(request.indices);
  const copiedPositions = Float32Array.from(request.positions);
  const copiedNormals = Float32Array.from(request.normals);
  const copiedUv = Float32Array.from(request.effectiveUv);

  const readiness = await ensureMeshoptimizerTangentsReady();
  if (!readiness.supported) {
    return {
      kind: "CAPABILITY_UNAVAILABLE",
      reason: "MeshoptTangents.supported is false on this host/runtime; RSP-6F-D never falls back to a different tangent-generation library or a home-grown approximate generator.",
    };
  }

  const cornerTangents = generateCornerTangents({
    indices: copiedIndices,
    positions: copiedPositions,
    normals: copiedNormals,
    uvs: copiedUv,
  });

  const collapseOutcome = collapseCornerTangentsToVertexDomain({
    cornerTangents,
    indices: copiedIndices,
    vertexCount: request.vertexCount,
  });

  if (collapseOutcome.kind === "VERTEX_DOMAIN_SPLIT_REQUIRED") {
    return { kind: "VERTEX_DOMAIN_SPLIT_REQUIRED", reason: collapseOutcome.reason, metrics: collapseOutcome.metrics };
  }
  if (collapseOutcome.kind === "INVALID_IMPLEMENTATION_OUTPUT") {
    return { kind: "INVALID_IMPLEMENTATION_OUTPUT", reason: collapseOutcome.reason };
  }

  const candidate: TangentRegenerationCandidate = {
    contractVersion: TANGENT_REGENERATION_CONTRACT_VERSION,
    identity: request.identity,
    logicalOutputIdentity: request.logicalOutputIdentity,
    tangents: collapseOutcome.tangents,
    vertexCount: request.vertexCount,
    generator: {
      implementationCapability: "TANGENT_REGENERATION",
      implementationVersion: TANGENT_REGENERATION_IMPLEMENTATION_VERSION,
      determinismClass: "LOGICALLY_DETERMINISTIC",
    },
  };
  return { kind: "REGENERATED", candidate };
}
