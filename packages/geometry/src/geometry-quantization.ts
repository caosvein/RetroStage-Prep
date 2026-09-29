/**
 * RSP-6F-A -- the real, pure POSITION quantizer (Section 15: "real,
 * physical implementation mandatory", not merely contract scaffolding).
 *
 * Deliberately ABSENT from this module, per Section 15/32/65 (anti-scope-
 * creep): vertex compaction/deduplication, index rewriting, triangle
 * deletion, topology repair, mesh simplification, any implicit unit/axis
 * transform, any implicit bounding-box normalization, and any hidden
 * High/Medium/Coarse preset table (Section 8/9). This module never
 * receives or touches an index buffer at all -- it is a pure per-
 * component transform over a flat position buffer, nothing else. It also
 * never recomputes normals/tangents (Section 25/27) -- it has no
 * awareness that normals or tangents exist.
 */

import type {
  PositionBounds,
  PositionQuantizationAxisBasis,
  PositionQuantizationMetrics,
  PositionQuantizationOutcome,
  PositionQuantizationRequest,
} from "./geometry-precision-types.ts";
import { findGeometryQuantizationResourceBudgetInvalidity, findResolvedPositionQuantizationPolicyInvalidity } from "./geometry-precision-validation.ts";
import { GEOMETRY_POSITION_QUANTIZATION_CAPABILITY, GEOMETRY_QUANTIZATION_VERSION, RSP6F_POSITION_QUANTIZATION_IMPLEMENTATION_VERSION } from "./geometry-precision-version.ts";

/**
 * RSP-6F-A Section 19: explicit, symmetric, documented half-step tie-break
 * -- round-half-AWAY-from-zero. Deliberately not a plain `Math.round`,
 * whose own native tie behavior is asymmetric for negative numbers in
 * JavaScript (`Math.round(-2.5) === -2`, rounding the negative half-case
 * TOWARD zero/positive-infinity rather than away from it) -- exactly the
 * kind of undocumented incidental host behavior Section 19 forbids
 * relying on. `roundHalfAwayFromZero(-2.5) === -3`, symmetric with
 * `roundHalfAwayFromZero(2.5) === 3`.
 */
export function roundHalfAwayFromZero(value: number): number {
  return value >= 0 ? Math.floor(value + 0.5) : -Math.floor(-value + 0.5);
}

/**
 * RSP-6F-A Section 18/20: canonicalizes an exact-zero result so that a
 * negative zero (`-0`) is never emitted -- `-0 === 0` is `true` in
 * IEEE754/JavaScript, so this simply forces the sign back to positive
 * for any exact-zero value, leaving every non-zero value (including
 * negative non-zero values) completely untouched.
 */
export function canonicalizeZero(value: number): number {
  return value === 0 ? 0 : value;
}

/**
 * RSP-6F-A Section 15/18/19: the atomic single-axis quantization
 * transform. `basis.step` is guaranteed finite and strictly positive by
 * `findPositionQuantizationBasisInvalidity` (called transitively, before
 * this function is ever reached, by `quantizePositions`), so this never
 * divides by zero (Section 17) regardless of the sign or magnitude of
 * `value` or `basis.origin` -- negative-coordinate quantization is
 * exactly as deterministic as positive-coordinate quantization (Section
 * 18), since `roundHalfAwayFromZero` is itself sign-symmetric.
 */
export function quantizeComponent(value: number, basis: PositionQuantizationAxisBasis): number {
  const ratio = (value - basis.origin) / basis.step;
  const roundedRatio = roundHalfAwayFromZero(ratio);
  const quantized = basis.origin + roundedRatio * basis.step;
  return canonicalizeZero(quantized);
}

function isArrayLikeOfNumbers(value: unknown): value is ArrayLike<number> {
  return typeof value === "object" && value !== null && typeof (value as { length?: unknown }).length === "number";
}

/**
 * RSP-6F-A Section 15: the real, pure position quantizer. Consumes only an
 * already-RESOLVED `ResolvedPositionQuantizationPolicy` (Section 8/9 --
 * never a `GeometryPrecisionIntent`, never an internal preset table) and
 * an explicit `GeometryQuantizationResourceBudget` (Section 23). Never
 * mutates `request.positions` -- every value is only ever READ from it;
 * the returned `positions` (on a `"SUCCESS"` outcome) is always a newly
 * allocated, owned `Float32Array`, including under the `"NONE"` policy
 * (Section 15's "new owned buffer when transformed" requirement, applied
 * uniformly).
 *
 * Validation/budget-check ordering (Section 16/23): (1) `request.policy`
 * shape, (2) `request.resourceBudget` shape -- both malformed-config
 * cases, always `"INVALID_REQUEST"`; (3) `request.positions` array-like
 * shape and length-is-a-multiple-of-3 -- also `"INVALID_REQUEST"`; (4)
 * resource-budget COUNT checks against `request.positions.length` alone
 * (no value scan, no allocation yet) -- `"RESOURCE_LIMIT"` when exceeded;
 * (5) only once the budget has cleared, a full finite-value scan over
 * every component -- `"INVALID_REQUEST"` on the first non-finite value
 * found; (6) only once all of the above has passed does this function
 * allocate the output `Float32Array` and perform the transform + metrics
 * pass. Nothing above ever performs the full output allocation before
 * every cheaper check has passed (Section 23).
 */
export function quantizePositions(request: PositionQuantizationRequest): PositionQuantizationOutcome {
  const policyInvalidity = findResolvedPositionQuantizationPolicyInvalidity(request.policy);
  if (policyInvalidity !== undefined) {
    return { kind: "INVALID_REQUEST", reason: `request.policy is invalid: ${policyInvalidity}` };
  }
  const budgetInvalidity = findGeometryQuantizationResourceBudgetInvalidity(request.resourceBudget);
  if (budgetInvalidity !== undefined) {
    return { kind: "INVALID_REQUEST", reason: `request.resourceBudget is invalid: ${budgetInvalidity}` };
  }

  const positions = request.positions;
  if (!isArrayLikeOfNumbers(positions)) {
    return { kind: "INVALID_REQUEST", reason: "request.positions must be an array-like object with a numeric length." };
  }
  const scalarCount = positions.length;
  if (!Number.isInteger(scalarCount) || scalarCount < 0) {
    return { kind: "INVALID_REQUEST", reason: `request.positions.length must be a non-negative integer; got ${String(scalarCount)}.` };
  }
  if (scalarCount % 3 !== 0) {
    return {
      kind: "INVALID_REQUEST",
      reason: `request.positions.length must be a multiple of 3 (one scalar per x/y/z component); got ${scalarCount}.`,
    };
  }
  const vertexCount = scalarCount / 3;

  if (vertexCount > request.resourceBudget.maxVertexCount) {
    return {
      kind: "RESOURCE_LIMIT",
      reason: `request.positions contains ${vertexCount} vertices, exceeding resourceBudget.maxVertexCount (${request.resourceBudget.maxVertexCount}).`,
    };
  }
  if (scalarCount > request.resourceBudget.maxScalarCount) {
    return {
      kind: "RESOURCE_LIMIT",
      reason: `request.positions contains ${scalarCount} scalar components, exceeding resourceBudget.maxScalarCount (${request.resourceBudget.maxScalarCount}).`,
    };
  }
  const outputBufferBytes = scalarCount * Float32Array.BYTES_PER_ELEMENT;
  if (outputBufferBytes > request.resourceBudget.maxOutputBufferBytes) {
    return {
      kind: "RESOURCE_LIMIT",
      reason: `the output position buffer would require ${outputBufferBytes} bytes, exceeding resourceBudget.maxOutputBufferBytes (${request.resourceBudget.maxOutputBufferBytes}).`,
    };
  }

  for (let i = 0; i < scalarCount; i++) {
    const value = positions[i];
    if (typeof value !== "number" || !Number.isFinite(value)) {
      return { kind: "INVALID_REQUEST", reason: `request.positions[${i}] must be a finite number; got ${String(value)}.` };
    }
  }

  const policy = request.policy;
  const output = new Float32Array(scalarCount);

  let changedVertexCount = 0;
  let maxPositionDisplacement = 0;
  let sumPositionDisplacement = 0;
  let sumSquaredPositionDisplacement = 0;
  let sourceMinX = 0;
  let sourceMinY = 0;
  let sourceMinZ = 0;
  let sourceMaxX = 0;
  let sourceMaxY = 0;
  let sourceMaxZ = 0;
  let candidateMinX = 0;
  let candidateMinY = 0;
  let candidateMinZ = 0;
  let candidateMaxX = 0;
  let candidateMaxY = 0;
  let candidateMaxZ = 0;

  for (let vertex = 0; vertex < vertexCount; vertex++) {
    const baseIndex = vertex * 3;
    const xIn = positions[baseIndex] as number;
    const yIn = positions[baseIndex + 1] as number;
    const zIn = positions[baseIndex + 2] as number;

    if (policy.kind === "QUANTIZE") {
      output[baseIndex] = quantizeComponent(xIn, policy.basis.x);
      output[baseIndex + 1] = quantizeComponent(yIn, policy.basis.y);
      output[baseIndex + 2] = quantizeComponent(zIn, policy.basis.z);
    } else {
      output[baseIndex] = canonicalizeZero(xIn);
      output[baseIndex + 1] = canonicalizeZero(yIn);
      output[baseIndex + 2] = canonicalizeZero(zIn);
    }

    // RSP-6F-A Section 20: read back the TRUE emitted Float32 values --
    // never the pre-narrowing JS-double locals used in the assignment
    // above -- for every displacement/bounds metric below.
    // output[baseIndex] was just assigned a `number` on the line(s) above
    // in this same iteration, so TypeScript's control-flow analysis
    // already narrows this read to `number` without help -- an `as
    // number` here is flagged as an unnecessary assertion.
    const xEmitted = output[baseIndex];
    const yEmitted = output[baseIndex + 1] as number;
    const zEmitted = output[baseIndex + 2] as number;

    // RSP-6F-A+B CORR3 Blocker 3 (confirmed defect, now fixed): every
    // input component was already proven finite above (the scalar-scan
    // loop before this one), but the intermediate arithmetic inside
    // `quantizeComponent` -- `(value - origin) / step`, the rounded
    // ratio, and `origin + roundedRatio * step` -- can still overflow to
    // +/-Infinity for a mathematically-valid-looking combination of
    // large finite value/origin and a very small finite positive step,
    // even though every individual input remains finite. This checks
    // the ACTUAL EMITTED Float32 value read back from `output` above
    // (never a pre-narrowing JS-double local), so it also catches a
    // value whose double-precision arithmetic stayed finite but
    // overflowed Float32's own, narrower representable range once
    // stored into the Float32Array. A non-finite emitted component
    // STOPS quantization immediately -- no further vertex is processed,
    // no metric (displacement/bounds/mean/RMS) is ever accumulated from
    // a poisoned value, and this function returns a non-success outcome
    // instead. `request.positions` (the source buffer) is never written
    // to anywhere in this function -- only the freshly-allocated,
    // still-local `output` array is -- so source-buffer immutability on
    // rejection holds automatically: `output` is simply discarded, never
    // returned. This reuses the EXISTING `"INVALID_REQUEST"` result
    // vocabulary (RSP-6F-A+B CORR3 §30 "a narrow INVALID_REQUEST ... is
    // acceptable ... a new NUMERIC_OVERFLOW outcome is NOT required")
    // rather than inventing a new outcome kind, and introduces NO
    // production minimum quantization step -- this is a postcondition
    // check on the actual emitted result, never a bound on `basis.step`
    // itself (RSP-6F-A+B CORR3 §28).
    if (!Number.isFinite(xEmitted) || !Number.isFinite(yEmitted) || !Number.isFinite(zEmitted)) {
      return {
        kind: "INVALID_REQUEST",
        reason:
          `quantization of vertex ${vertex} produced a non-finite emitted position component ` +
          `(x=${String(xEmitted)}, y=${String(yEmitted)}, z=${String(zEmitted)}) from finite input ` +
          `(x=${String(xIn)}, y=${String(yIn)}, z=${String(zIn)}); a successful candidate must never contain NaN/Infinity positions.`,
      };
    }

    if (vertex === 0) {
      sourceMinX = sourceMaxX = xIn;
      sourceMinY = sourceMaxY = yIn;
      sourceMinZ = sourceMaxZ = zIn;
      candidateMinX = candidateMaxX = xEmitted;
      candidateMinY = candidateMaxY = yEmitted;
      candidateMinZ = candidateMaxZ = zEmitted;
    } else {
      sourceMinX = Math.min(sourceMinX, xIn);
      sourceMinY = Math.min(sourceMinY, yIn);
      sourceMinZ = Math.min(sourceMinZ, zIn);
      sourceMaxX = Math.max(sourceMaxX, xIn);
      sourceMaxY = Math.max(sourceMaxY, yIn);
      sourceMaxZ = Math.max(sourceMaxZ, zIn);
      candidateMinX = Math.min(candidateMinX, xEmitted);
      candidateMinY = Math.min(candidateMinY, yEmitted);
      candidateMinZ = Math.min(candidateMinZ, zEmitted);
      candidateMaxX = Math.max(candidateMaxX, xEmitted);
      candidateMaxY = Math.max(candidateMaxY, yEmitted);
      candidateMaxZ = Math.max(candidateMaxZ, zEmitted);
    }

    const dx = xEmitted - xIn;
    const dy = yEmitted - yIn;
    const dz = zEmitted - zIn;
    const displacement = Math.sqrt(dx * dx + dy * dy + dz * dz);
    if (displacement > maxPositionDisplacement) {
      maxPositionDisplacement = displacement;
    }
    sumPositionDisplacement += displacement;
    sumSquaredPositionDisplacement += displacement * displacement;
    if (xEmitted !== xIn || yEmitted !== yIn || zEmitted !== zIn) {
      changedVertexCount += 1;
    }
  }

  const unchangedVertexCount = vertexCount - changedVertexCount;
  const meanPositionDisplacement = vertexCount > 0 ? sumPositionDisplacement / vertexCount : 0;
  const rmsPositionDisplacement = vertexCount > 0 ? Math.sqrt(sumSquaredPositionDisplacement / vertexCount) : 0;

  const sourceBounds: PositionBounds | undefined =
    vertexCount > 0 ? { min: [sourceMinX, sourceMinY, sourceMinZ], max: [sourceMaxX, sourceMaxY, sourceMaxZ] } : undefined;
  const candidateBounds: PositionBounds | undefined =
    vertexCount > 0 ? { min: [candidateMinX, candidateMinY, candidateMinZ], max: [candidateMaxX, candidateMaxY, candidateMaxZ] } : undefined;

  // RSP-6F-A Section 22: `undefined` exactly when the source bounding-box
  // diagonal extent is 0 (zero vertices, or every vertex coincident) --
  // never a `0/0` NaN.
  let maxDisplacementRelativeToSourceBounds: number | undefined;
  if (sourceBounds === undefined) {
    maxDisplacementRelativeToSourceBounds = undefined;
  } else {
    const dx = sourceBounds.max[0] - sourceBounds.min[0];
    const dy = sourceBounds.max[1] - sourceBounds.min[1];
    const dz = sourceBounds.max[2] - sourceBounds.min[2];
    const diagonal = Math.sqrt(dx * dx + dy * dy + dz * dz);
    maxDisplacementRelativeToSourceBounds = diagonal > 0 ? maxPositionDisplacement / diagonal : undefined;
  }

  const metrics: PositionQuantizationMetrics = {
    inputVertexCount: vertexCount,
    changedVertexCount,
    unchangedVertexCount,
    maxPositionDisplacement,
    meanPositionDisplacement,
    rmsPositionDisplacement,
    sourceBounds,
    candidateBounds,
    maxDisplacementRelativeToSourceBounds,
  };

  return {
    kind: "SUCCESS",
    result: {
      resultVersion: GEOMETRY_QUANTIZATION_VERSION,
      implementationCapability: GEOMETRY_POSITION_QUANTIZATION_CAPABILITY,
      implementationVersion: RSP6F_POSITION_QUANTIZATION_IMPLEMENTATION_VERSION,
      determinismClass: "LOGICALLY_DETERMINISTIC",
      positions: output,
      metrics,
    },
  };
}
