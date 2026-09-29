/**
 * RSP-6F-B: the real, pure Stage-40 "Geometry Precision candidate"
 * assembly function. This is the honest, physical implementation the
 * `geometry-precision-candidate-types.ts` contract describes -- never
 * merely contract scaffolding (mirrors RSP-6F-A's own "real, physical
 * implementation mandatory" discipline for `quantizePositions`, which
 * this module wraps and NEVER reimplements).
 *
 * Deliberately ABSENT from this module (RSP-6F-B §69/§9): topology
 * repair, degeneracy/collapse analysis, vertex compaction, normal/tangent
 * recomputation, any glTF/Mesh/Primitive/Accessor concept, and any
 * High/Medium/Coarse numeric preset table. This module's only real work
 * is: (1) cheap structural validation of the index domain (something
 * `quantizePositions` itself has no concept of -- it is a pure
 * per-component position transform with no awareness that triangles
 * exist), (2) delegating the actual quantization to RSP-6F-A's own pure
 * core, unchanged, and (3) assembling the result into a real, identity-
 * carrying `GeometryPrecisionCandidate`.
 */
import type { GeometryPrecisionCandidateOutcome, GeometryPrecisionCandidateRequest } from "./geometry-precision-candidate-types.ts";
import { isGeometryPrecisionTopologyBasisKind } from "./geometry-precision-candidate-types.ts";
import { GEOMETRY_PRECISION_CANDIDATE_VERSION } from "./geometry-precision-candidate-version.ts";
import { findGeometryQuantizationResourceBudgetInvalidity, findResolvedGeometryPrecisionParametersInvalidity } from "./geometry-precision-validation.ts";
import { quantizePositions } from "./geometry-quantization.ts";
import type { NumericBuffer } from "./primitive-input.ts";

function isArrayLikeOfNumbers(value: unknown): value is NumericBuffer {
  return typeof value === "object" && value !== null && typeof (value as { length?: unknown }).length === "number";
}

/**
 * RSP-6F-B §75/§10: the real Stage-40 candidate assembly function.
 *
 * Validation/ordering discipline (mirrors `static-candidate.ts`/
 * `quantizePositions`'s own established cheap-checks-first ordering,
 * RSP-6F-A §16/§23): (1) `request.parameters` shape (delegates to
 * RSP-6F-A's own, unmodified `findResolvedGeometryPrecisionParametersInvalidity`);
 * (2) `request.resourceBudget` shape (likewise, RSP-6F-A's own
 * `findGeometryQuantizationResourceBudgetInvalidity`); (3)
 * `request.topologyBasisKind` is one of the two legitimate values; (4)
 * `request.indices` array-like shape and length-is-a-multiple-of-3; (5)
 * `request.preparedPositions` array-like shape and length-is-a-multiple-
 * of-3 (cheap shape only -- full finite-value scanning remains
 * `quantizePositions`'s own job, step 7 below, never duplicated here);
 * (6) every `request.indices` element is a real, in-range integer vertex
 * index into the `preparedPositions` domain (RSP-6F-B §75) -- still no
 * allocation, still no full positions value scan; (7) only once every
 * cheap check above has passed does this function call RSP-6F-A's own
 * `quantizePositions` (which performs ITS OWN resource-budget count
 * checks and full finite-value scan before allocating its output
 * buffer) -- so the full output allocation for either the index copy or
 * the quantized positions never happens before every cheaper check has
 * passed.
 */
export function createGeometryPrecisionCandidate(request: GeometryPrecisionCandidateRequest): GeometryPrecisionCandidateOutcome {
  const parametersInvalidity = findResolvedGeometryPrecisionParametersInvalidity(request.parameters);
  if (parametersInvalidity !== undefined) {
    return { kind: "INVALID_REQUEST", reason: `request.parameters is invalid: ${parametersInvalidity}` };
  }
  const budgetInvalidity = findGeometryQuantizationResourceBudgetInvalidity(request.resourceBudget);
  if (budgetInvalidity !== undefined) {
    return { kind: "INVALID_REQUEST", reason: `request.resourceBudget is invalid: ${budgetInvalidity}` };
  }
  if (!isGeometryPrecisionTopologyBasisKind(request.topologyBasisKind)) {
    return {
      kind: "INVALID_REQUEST",
      reason: `request.topologyBasisKind must be "GENERATED_TOPOLOGY_CANDIDATE" or "NO_TOPOLOGY_REDUCTION"; got ${String(request.topologyBasisKind)}.`,
    };
  }

  const indices = request.indices;
  if (!isArrayLikeOfNumbers(indices)) {
    return { kind: "INVALID_REQUEST", reason: "request.indices must be an array-like object with a numeric length." };
  }
  const indexCount = indices.length;
  if (!Number.isInteger(indexCount) || indexCount < 0) {
    return { kind: "INVALID_REQUEST", reason: `request.indices.length must be a non-negative integer; got ${String(indexCount)}.` };
  }
  if (indexCount % 3 !== 0) {
    return {
      kind: "INVALID_REQUEST",
      reason: `request.indices.length must be a multiple of 3 (one index per triangle-family vertex reference); got ${String(indexCount)}.`,
    };
  }

  const preparedPositions = request.preparedPositions;
  if (!isArrayLikeOfNumbers(preparedPositions)) {
    return { kind: "INVALID_REQUEST", reason: "request.preparedPositions must be an array-like object with a numeric length." };
  }
  const scalarCount = preparedPositions.length;
  if (!Number.isInteger(scalarCount) || scalarCount < 0 || scalarCount % 3 !== 0) {
    return {
      kind: "INVALID_REQUEST",
      reason: `request.preparedPositions.length must be a non-negative integer multiple of 3; got ${String(scalarCount)}.`,
    };
  }
  const vertexCount = scalarCount / 3;

  // RSP-6F-B §75: every index must be an integer that actually references
  // a vertex in the prepared domain -- cheap integer/range scan only, no
  // allocation, no positions value scan yet.
  for (let i = 0; i < indexCount; i++) {
    const value = indices[i];
    if (typeof value !== "number" || !Number.isInteger(value) || value < 0 || value >= vertexCount) {
      return {
        kind: "INVALID_REQUEST",
        reason: `request.indices[${String(i)}] must be an integer in [0, ${String(vertexCount)}); got ${String(value)}.`,
      };
    }
  }

  // RSP-6F-B §37/§9: delegate the actual quantization to RSP-6F-A's own
  // pure, already-reviewed core -- never reimplemented here.
  const quantizationOutcome = quantizePositions({
    positions: preparedPositions,
    policy: request.parameters.position,
    resourceBudget: request.resourceBudget,
  });
  if (quantizationOutcome.kind === "INVALID_REQUEST" || quantizationOutcome.kind === "RESOURCE_LIMIT") {
    return quantizationOutcome;
  }

  const result = quantizationOutcome.result;
  const basis = request.parameters.position.kind === "QUANTIZE" ? request.parameters.position.basis : undefined;

  return {
    kind: "GENERATED",
    candidate: {
      candidateVersion: GEOMETRY_PRECISION_CANDIDATE_VERSION,
      identity: request.identity,
      logicalOutputIdentity: request.logicalOutputIdentity,
      topologyBasisKind: request.topologyBasisKind,
      // RSP-6F-B §43: an independent, owned copy -- never a direct alias
      // to the caller-supplied `indices` buffer (which may be a live
      // glTF accessor array).
      indices: new Uint32Array(indices),
      positions: result.positions,
      parameters: request.parameters,
      basis,
      quantizationMetrics: result.metrics,
      quantizer: {
        implementationCapability: result.implementationCapability,
        implementationVersion: result.implementationVersion,
        determinismClass: result.determinismClass,
      },
    },
  };
}
