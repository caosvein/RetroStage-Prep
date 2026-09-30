/**
 * RSP-6G-B2 -- the real, pure static ATTRIBUTE quantizers: NORMAL
 * (deterministic octahedral-grid snap -> reconstruct -> normalize),
 * TEXCOORD_n (per-axis grid snap in UV units), the attribute-domain
 * classifier, and the assembled Stage-40 attribute candidate.
 *
 * Deliberately ABSENT (RSP-6G-B2 anti-scope-creep): any storage encoding
 * (normalized-integer accessor types, `KHR_mesh_quantization`, meshoptimizer
 * encoder filters), UV regeneration/re-projection, vertex welding or
 * splitting, index rewriting, tangent generation, COLOR/JOINTS/WEIGHTS/
 * morph/custom handling, any hidden High/Medium/Coarse preset, and any
 * synthesized preservation SCORE. Every function here is a pure
 * per-component transform over already-resolved buffers and an
 * already-resolved policy; nothing reads or writes a glTF concept.
 *
 * DETERMINISM: only IEEE-754 correctly-rounded operations (`+ - * /`,
 * `Math.sqrt`, `Math.abs`, `Math.floor`) participate in any EMITTED
 * value. `Math.atan2` participates only in the angular-deviation
 * METRIC, never in an emitted buffer. The tie-break rule is the
 * package's own `roundHalfAwayFromZero` (never `Math.round`), and `-0`
 * is canonicalized away with the package's own `canonicalizeZero`.
 */
import { canonicalizeZero, roundHalfAwayFromZero } from "./geometry-quantization.ts";
import type {
  GeometryAttributeCandidateOutcome,
  GeometryAttributeCandidateRequest,
  GeometryAttributeDomainClassification,
  NormalQuantizationMetrics,
  NormalQuantizationOutcome,
  NormalQuantizationRequest,
  TexcoordQuantizationMetrics,
  TexcoordQuantizationOutcome,
  TexcoordQuantizationRequest,
} from "./geometry-attribute-quantization-types.ts";
import { TEXCOORD_QUANTIZATION_MAX_LATTICE_RATIO, TEXCOORD_QUANTIZATION_MAX_SET_INDEX } from "./geometry-attribute-quantization-types.ts";
import {
  findGeometryAttributeResourceBudgetInvalidity,
  findNormalQuantizationPolicyInvalidity,
  findResolvedGeometryAttributeParametersInvalidity,
} from "./geometry-attribute-validation.ts";
import {
  GEOMETRY_ATTRIBUTE_CANDIDATE_VERSION,
  GEOMETRY_ATTRIBUTE_QUANTIZATION_CAPABILITY,
  GEOMETRY_ATTRIBUTE_QUANTIZATION_VERSION,
  RSP6GB_ATTRIBUTE_QUANTIZER_IMPLEMENTATION_VERSION,
} from "./geometry-attribute-quantization-version.ts";
import type { NumericBuffer } from "./primitive-input.ts";

function isArrayLikeOfNumbers(value: unknown): value is ArrayLike<number> {
  return typeof value === "object" && value !== null && typeof (value as { length?: unknown }).length === "number";
}

/** `-0` and `+0` both map to `+1`, so the octahedral fold never depends on the sign of a zero. */
function signNotZero(value: number): 1 | -1 {
  return value >= 0 ? 1 : -1;
}

// ---------------------------------------------------------------------------
// NORMAL
// ---------------------------------------------------------------------------

/**
 * The real, pure NORMAL quantizer.
 *
 * ALGORITHM (per vertex, all double-precision until the final Float32
 * store): (1) `l1 = |x|+|y|+|z|` (a zero `l1` is a zero normal -> the
 * whole request fails closed); (2) project onto the octahedron
 * `p = n / l1`; (3) octahedral-map `(u, v)`: `(px, py)` for `pz >= 0`,
 * else the fold `((1-|py|)*sign(px), (1-|px|)*sign(py))`; (4) snap each of
 * `u`/`v` to the `k / levels` grid with round-half-AWAY-from-zero;
 * (5) reconstruct `z = 1-|u|-|v|`, un-fold when `z < 0`; (6) normalize by
 * the L2 length; (7) store as Float32 with `-0` canonicalized.
 *
 * Validation/budget ordering mirrors `quantizePositions`: policy shape,
 * budget shape (both `INVALID_REQUEST`), array-like shape and
 * length-is-a-multiple-of-3 (`INVALID_REQUEST`), cheap count checks
 * (`RESOURCE_LIMIT`), THEN the full value scan (`INVALID_VALUES` for any
 * non-finite/zero normal -- no partial output), and only then the output
 * allocation and transform.
 */
export function quantizeNormals(request: NormalQuantizationRequest): NormalQuantizationOutcome {
  const policyInvalidity = findNormalQuantizationPolicyInvalidity(request.policy);
  if (policyInvalidity !== undefined) {
    return { kind: "INVALID_REQUEST", reason: `request.policy is invalid: ${policyInvalidity}` };
  }
  if (request.policy.kind !== "QUANTIZE") {
    return { kind: "INVALID_REQUEST", reason: 'request.policy.kind must be "QUANTIZE" -- a "NONE" policy never invokes the quantizer.' };
  }
  const levels = request.policy.levels;
  const budgetInvalidity = findGeometryAttributeResourceBudgetInvalidity(request.resourceBudget);
  if (budgetInvalidity !== undefined) {
    return { kind: "INVALID_REQUEST", reason: `request.resourceBudget is invalid: ${budgetInvalidity}` };
  }
  const normals = request.normals;
  if (!isArrayLikeOfNumbers(normals)) {
    return { kind: "INVALID_REQUEST", reason: "request.normals must be an array-like object with a numeric length." };
  }
  const scalarCount = normals.length;
  if (!Number.isInteger(scalarCount) || scalarCount < 0 || scalarCount % 3 !== 0) {
    return { kind: "INVALID_REQUEST", reason: `request.normals.length must be a non-negative integer multiple of 3; got ${String(scalarCount)}.` };
  }
  const vertexCount = scalarCount / 3;
  if (vertexCount > request.resourceBudget.maxVertexCount) {
    return { kind: "RESOURCE_LIMIT", reason: `request.normals contains ${String(vertexCount)} vertices, exceeding resourceBudget.maxVertexCount (${String(request.resourceBudget.maxVertexCount)}).` };
  }
  if (scalarCount > request.resourceBudget.maxScalarCount) {
    return { kind: "RESOURCE_LIMIT", reason: `request.normals contains ${String(scalarCount)} scalar components, exceeding resourceBudget.maxScalarCount (${String(request.resourceBudget.maxScalarCount)}).` };
  }
  const outputBytes = scalarCount * Float32Array.BYTES_PER_ELEMENT;
  if (outputBytes > request.resourceBudget.maxOutputBufferBytes) {
    return { kind: "RESOURCE_LIMIT", reason: `the output normal buffer would require ${String(outputBytes)} bytes, exceeding resourceBudget.maxOutputBufferBytes (${String(request.resourceBudget.maxOutputBufferBytes)}).` };
  }

  // Full value scan: count EVERY unusable vertex before failing closed so
  // the evidence is complete (never stop at the first).
  let zeroNormalCount = 0;
  let nonFiniteVertexCount = 0;
  for (let vertex = 0; vertex < vertexCount; vertex++) {
    const base = vertex * 3;
    const x = normals[base];
    const y = normals[base + 1];
    const z = normals[base + 2];
    if (typeof x !== "number" || typeof y !== "number" || typeof z !== "number" || !Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) {
      nonFiniteVertexCount += 1;
    } else if (x === 0 && y === 0 && z === 0) {
      zeroNormalCount += 1;
    }
  }
  if (zeroNormalCount > 0 || nonFiniteVertexCount > 0) {
    return {
      kind: "INVALID_VALUES",
      reason:
        `request.normals contains ${String(zeroNormalCount)} zero-length normal(s) and ${String(nonFiniteVertexCount)} vertex(es) with a non-finite component; ` +
        "a zero or non-finite normal has no direction to snap, so the whole NORMAL quantization request fails closed (no partial output, no substituted normal).",
      zeroNormalCount,
      nonFiniteVertexCount,
    };
  }

  const output = new Float32Array(scalarCount);
  let changedVertexCount = 0;
  let maxAngle = 0;
  let sumAngle = 0;

  for (let vertex = 0; vertex < vertexCount; vertex++) {
    const base = vertex * 3;
    const x = normals[base] as number;
    const y = normals[base + 1] as number;
    const z = normals[base + 2] as number;

    const l1 = Math.abs(x) + Math.abs(y) + Math.abs(z);
    const px = x / l1;
    const py = y / l1;
    let u = px;
    let v = py;
    if (z / l1 < 0) {
      u = (1 - Math.abs(py)) * signNotZero(px);
      v = (1 - Math.abs(px)) * signNotZero(py);
    }
    const snappedU = roundHalfAwayFromZero(u * levels) / levels;
    const snappedV = roundHalfAwayFromZero(v * levels) / levels;
    let rx = snappedU;
    let ry = snappedV;
    const rz = 1 - Math.abs(snappedU) - Math.abs(snappedV);
    if (rz < 0) {
      rx = (1 - Math.abs(snappedV)) * signNotZero(snappedU);
      ry = (1 - Math.abs(snappedU)) * signNotZero(snappedV);
    }
    const length = Math.sqrt(rx * rx + ry * ry + rz * rz);
    output[base] = canonicalizeZero(rx / length);
    output[base + 1] = canonicalizeZero(ry / length);
    output[base + 2] = canonicalizeZero(rz / length);

    // Read back the TRUE emitted Float32 values for every metric.
    const bx = output[base];
    const by = output[base + 1] as number;
    const bz = output[base + 2] as number;
    if (!Number.isFinite(bx) || !Number.isFinite(by) || !Number.isFinite(bz) || !(length > 0)) {
      return {
        kind: "INVALID_REQUEST",
        reason: `quantization of vertex ${String(vertex)} produced a non-finite/zero-length reconstructed normal from finite non-zero input (${String(x)}, ${String(y)}, ${String(z)}); a successful candidate must never contain NaN/Infinity normals.`,
      };
    }

    // Angle between the input direction and the emitted normal:
    // atan2(|a x b|, a . b) is invariant to the magnitude of both vectors,
    // so no input normalization (and no square-root of a possibly huge
    // squared length) is needed.
    const cx = y * bz - z * by;
    const cy = z * bx - x * bz;
    const cz = x * by - y * bx;
    const angle = Math.atan2(Math.sqrt(cx * cx + cy * cy + cz * cz), x * bx + y * by + z * bz);
    if (angle > maxAngle) {
      maxAngle = angle;
    }
    sumAngle += angle;
    if (bx !== x || by !== y || bz !== z) {
      changedVertexCount += 1;
    }
  }

  const metrics: NormalQuantizationMetrics = {
    inputVertexCount: vertexCount,
    changedVertexCount,
    unchangedVertexCount: vertexCount - changedVertexCount,
    maxAngularDeviationRadians: maxAngle,
    meanAngularDeviationRadians: vertexCount > 0 ? sumAngle / vertexCount : 0,
    zeroNormalCount: 0,
    levels,
  };
  return {
    kind: "SUCCESS",
    result: {
      resultVersion: GEOMETRY_ATTRIBUTE_QUANTIZATION_VERSION,
      implementationCapability: GEOMETRY_ATTRIBUTE_QUANTIZATION_CAPABILITY,
      implementationVersion: RSP6GB_ATTRIBUTE_QUANTIZER_IMPLEMENTATION_VERSION,
      determinismClass: "LOGICALLY_DETERMINISTIC",
      normals: output,
      metrics,
    },
  };
}

// ---------------------------------------------------------------------------
// TEXCOORD
// ---------------------------------------------------------------------------

/**
 * The real, pure TEXCOORD_n quantizer: per-axis grid snap in UV units
 * (`k * step`, grid origin exactly 0, round-half-AWAY-from-zero, `-0`
 * canonicalized). Never regenerates, re-projects, wraps, clamps or
 * re-tiles UVs -- values outside `[0, 1]` are snapped like any other.
 *
 * The final candidate's `indices` are READ ONLY, to produce the
 * introduced-degenerate-triangle evidence: source-side degeneracy is
 * exact-zero float64 signed area; candidate-side degeneracy is exact-zero
 * signed area over the integer LATTICE coordinates recovered from the
 * emitted Float32 values (exact because `|value / step|` is bounded by
 * {@link TEXCOORD_QUANTIZATION_MAX_LATTICE_RATIO}, so every lattice
 * difference product stays below 2^53).
 */
export function quantizeTexcoords(request: TexcoordQuantizationRequest): TexcoordQuantizationOutcome {
  const budgetInvalidity = findGeometryAttributeResourceBudgetInvalidity(request.resourceBudget);
  if (budgetInvalidity !== undefined) {
    return { kind: "INVALID_REQUEST", reason: `request.resourceBudget is invalid: ${budgetInvalidity}` };
  }
  const { step, set } = request;
  if (typeof step !== "number" || !Number.isFinite(step) || step <= 0) {
    return { kind: "INVALID_REQUEST", reason: `request.step must be a finite number strictly greater than zero; got ${String(step)}.` };
  }
  if (typeof set !== "number" || !Number.isInteger(set) || set < 0 || set > TEXCOORD_QUANTIZATION_MAX_SET_INDEX) {
    return { kind: "INVALID_REQUEST", reason: `request.set must be an integer in [0, ${String(TEXCOORD_QUANTIZATION_MAX_SET_INDEX)}]; got ${String(set)}.` };
  }
  const texcoords = request.texcoords;
  if (!isArrayLikeOfNumbers(texcoords)) {
    return { kind: "INVALID_REQUEST", reason: "request.texcoords must be an array-like object with a numeric length." };
  }
  const scalarCount = texcoords.length;
  if (!Number.isInteger(scalarCount) || scalarCount < 0 || scalarCount % 2 !== 0) {
    return { kind: "INVALID_REQUEST", reason: `request.texcoords.length must be a non-negative integer multiple of 2; got ${String(scalarCount)}.` };
  }
  const vertexCount = scalarCount / 2;
  const indices = request.indices;
  if (!isArrayLikeOfNumbers(indices)) {
    return { kind: "INVALID_REQUEST", reason: "request.indices must be an array-like object with a numeric length." };
  }
  const indexCount = indices.length;
  if (!Number.isInteger(indexCount) || indexCount < 0 || indexCount % 3 !== 0) {
    return { kind: "INVALID_REQUEST", reason: `request.indices.length must be a non-negative integer multiple of 3; got ${String(indexCount)}.` };
  }
  if (vertexCount > request.resourceBudget.maxVertexCount) {
    return { kind: "RESOURCE_LIMIT", reason: `request.texcoords contains ${String(vertexCount)} vertices, exceeding resourceBudget.maxVertexCount (${String(request.resourceBudget.maxVertexCount)}).` };
  }
  if (indexCount > request.resourceBudget.maxIndexCount) {
    return { kind: "RESOURCE_LIMIT", reason: `request.indices contains ${String(indexCount)} indices, exceeding resourceBudget.maxIndexCount (${String(request.resourceBudget.maxIndexCount)}).` };
  }
  if (scalarCount > request.resourceBudget.maxScalarCount) {
    return { kind: "RESOURCE_LIMIT", reason: `request.texcoords contains ${String(scalarCount)} scalar components, exceeding resourceBudget.maxScalarCount (${String(request.resourceBudget.maxScalarCount)}).` };
  }
  const outputBytes = scalarCount * Float32Array.BYTES_PER_ELEMENT;
  if (outputBytes > request.resourceBudget.maxOutputBufferBytes) {
    return { kind: "RESOURCE_LIMIT", reason: `the output texcoord buffer would require ${String(outputBytes)} bytes, exceeding resourceBudget.maxOutputBufferBytes (${String(request.resourceBudget.maxOutputBufferBytes)}).` };
  }

  for (let i = 0; i < indexCount; i++) {
    const index = indices[i];
    if (typeof index !== "number" || !Number.isInteger(index) || index < 0 || index >= vertexCount) {
      return { kind: "INVALID_REQUEST", reason: `request.indices[${String(i)}] must be an integer in [0, ${String(vertexCount)}); got ${String(index)}.` };
    }
  }
  let nonFiniteVertexCount = 0;
  for (let vertex = 0; vertex < vertexCount; vertex++) {
    const u = texcoords[vertex * 2];
    const v = texcoords[vertex * 2 + 1];
    if (typeof u !== "number" || typeof v !== "number" || !Number.isFinite(u) || !Number.isFinite(v)) {
      nonFiniteVertexCount += 1;
    }
  }
  if (nonFiniteVertexCount > 0) {
    return {
      kind: "INVALID_VALUES",
      reason: `request.texcoords contains ${String(nonFiniteVertexCount)} vertex(es) with a non-finite component; the whole TEXCOORD_${String(set)} quantization request fails closed.`,
      nonFiniteVertexCount,
    };
  }
  for (let i = 0; i < scalarCount; i++) {
    const value = texcoords[i] as number;
    if (Math.abs(value / step) > TEXCOORD_QUANTIZATION_MAX_LATTICE_RATIO) {
      return {
        kind: "INVALID_REQUEST",
        reason:
          `request.texcoords[${String(i)}] = ${String(value)} divided by step ${String(step)} exceeds the maximum lattice ratio (${String(TEXCOORD_QUANTIZATION_MAX_LATTICE_RATIO)}); ` +
          "a grid this fine (relative to the value magnitude) is beyond Float32 resolution and cannot produce exact degeneracy evidence.",
      };
    }
  }

  const output = new Float32Array(scalarCount);
  let changedVertexCount = 0;
  let changedCoordinateCount = 0;
  let maxDisplacement = 0;
  let sumDisplacement = 0;
  for (let vertex = 0; vertex < vertexCount; vertex++) {
    const base = vertex * 2;
    const uIn = texcoords[base] as number;
    const vIn = texcoords[base + 1] as number;
    // Identical arithmetic to `quantizeComponent(value, { origin: 0, step })`.
    output[base] = canonicalizeZero(0 + roundHalfAwayFromZero(uIn / step) * step);
    output[base + 1] = canonicalizeZero(0 + roundHalfAwayFromZero(vIn / step) * step);
    const uOut = output[base];
    const vOut = output[base + 1] as number;
    if (!Number.isFinite(uOut) || !Number.isFinite(vOut)) {
      return {
        kind: "INVALID_REQUEST",
        reason: `quantization of vertex ${String(vertex)} produced a non-finite emitted texcoord (${String(uOut)}, ${String(vOut)}) from finite input (${String(uIn)}, ${String(vIn)}).`,
      };
    }
    const uChanged = uOut !== uIn;
    const vChanged = vOut !== vIn;
    if (uChanged || vChanged) {
      changedVertexCount += 1;
    }
    changedCoordinateCount += (uChanged ? 1 : 0) + (vChanged ? 1 : 0);
    const du = uOut - uIn;
    const dv = vOut - vIn;
    const displacement = Math.sqrt(du * du + dv * dv);
    if (displacement > maxDisplacement) {
      maxDisplacement = displacement;
    }
    sumDisplacement += displacement;
  }

  const triangleCount = indexCount / 3;
  let sourceDegenerate = 0;
  let introducedDegenerate = 0;
  for (let triangle = 0; triangle < triangleCount; triangle++) {
    const i0 = (indices[triangle * 3] as number) * 2;
    const i1 = (indices[triangle * 3 + 1] as number) * 2;
    const i2 = (indices[triangle * 3 + 2] as number) * 2;
    const sourceCross =
      ((texcoords[i1] as number) - (texcoords[i0] as number)) * ((texcoords[i2 + 1] as number) - (texcoords[i0 + 1] as number)) -
      ((texcoords[i2] as number) - (texcoords[i0] as number)) * ((texcoords[i1 + 1] as number) - (texcoords[i0 + 1] as number));
    const sourceIsDegenerate = sourceCross === 0;
    if (sourceIsDegenerate) {
      sourceDegenerate += 1;
    }
    // Lattice coordinates recovered from the TRUE emitted values.
    const u0 = roundHalfAwayFromZero((output[i0] as number) / step);
    const v0 = roundHalfAwayFromZero((output[i0 + 1] as number) / step);
    const u1 = roundHalfAwayFromZero((output[i1] as number) / step);
    const v1 = roundHalfAwayFromZero((output[i1 + 1] as number) / step);
    const u2 = roundHalfAwayFromZero((output[i2] as number) / step);
    const v2 = roundHalfAwayFromZero((output[i2 + 1] as number) / step);
    const candidateIsDegenerate = (u1 - u0) * (v2 - v0) - (u2 - u0) * (v1 - v0) === 0;
    if (candidateIsDegenerate && !sourceIsDegenerate) {
      introducedDegenerate += 1;
    }
  }

  const metrics: TexcoordQuantizationMetrics = {
    set,
    inputVertexCount: vertexCount,
    changedVertexCount,
    changedCoordinateCount,
    maxUvDisplacement: maxDisplacement,
    meanUvDisplacement: vertexCount > 0 ? sumDisplacement / vertexCount : 0,
    triangleCount,
    sourceUvDegenerateTriangleCount: sourceDegenerate,
    introducedUvDegenerateTriangleCount: introducedDegenerate,
    step,
  };
  return {
    kind: "SUCCESS",
    result: {
      resultVersion: GEOMETRY_ATTRIBUTE_QUANTIZATION_VERSION,
      implementationCapability: GEOMETRY_ATTRIBUTE_QUANTIZATION_CAPABILITY,
      implementationVersion: RSP6GB_ATTRIBUTE_QUANTIZER_IMPLEMENTATION_VERSION,
      determinismClass: "LOGICALLY_DETERMINISTIC",
      texcoords: output,
      metrics,
    },
  };
}

// ---------------------------------------------------------------------------
// Attribute-domain classification
// ---------------------------------------------------------------------------

const TEXCOORD_SEMANTIC_PATTERN = /^TEXCOORD_(0|[1-9][0-9]*)$/;
const COLOR_SEMANTIC_PATTERN = /^COLOR_(0|[1-9][0-9]*)$/;
const JOINTS_SEMANTIC_PATTERN = /^JOINTS_(0|[1-9][0-9]*)$/;
const WEIGHTS_SEMANTIC_PATTERN = /^WEIGHTS_(0|[1-9][0-9]*)$/;

/**
 * Classifies ONE glTF attribute semantic name for this operation:
 * `NORMAL` and `TEXCOORD_n` (within the set-index bound) are ADMITTED;
 * everything else is NOT_ADMITTED and is PRESERVED byte-for-byte -- an
 * explicit request to quantize it fails closed with
 * `ATTRIBUTE_DOMAIN_NOT_ADMITTED`. Pure; never reads a buffer.
 */
export function classifyGeometryAttributeDomain(semantic: string): GeometryAttributeDomainClassification {
  if (semantic === "NORMAL") {
    return { kind: "ADMITTED_NORMAL" };
  }
  const texcoordMatch = TEXCOORD_SEMANTIC_PATTERN.exec(semantic);
  if (texcoordMatch !== null) {
    const set = Number(texcoordMatch[1]);
    if (set <= TEXCOORD_QUANTIZATION_MAX_SET_INDEX) {
      return { kind: "ADMITTED_TEXCOORD", set };
    }
    return {
      kind: "NOT_ADMITTED",
      category: "CUSTOM_OR_UNKNOWN",
      reason: `${semantic} exceeds the maximum admitted TEXCOORD set index (${String(TEXCOORD_QUANTIZATION_MAX_SET_INDEX)}); it is preserved untouched.`,
    };
  }
  if (semantic === "POSITION") {
    return { kind: "NOT_ADMITTED", category: "POSITION_OWNED_BY_POSITION_QUANTIZER", reason: "POSITION is owned by QuantizeGeometryPositions (RSP-6F); attribute quantization never touches it." };
  }
  if (semantic === "TANGENT") {
    return { kind: "NOT_ADMITTED", category: "TANGENT_NEVER_QUANTIZED", reason: "TANGENT is never quantized: an existing valid tangent is preserved, and an invalid one is regenerated only by the existing tangent repair." };
  }
  if (COLOR_SEMANTIC_PATTERN.test(semantic)) {
    return { kind: "NOT_ADMITTED", category: "COLOR_PRESERVED", reason: `${semantic} vertex-color domains are preserved untouched (no color-domain quantization is admitted).` };
  }
  if (JOINTS_SEMANTIC_PATTERN.test(semantic) || WEIGHTS_SEMANTIC_PATTERN.test(semantic)) {
    return { kind: "NOT_ADMITTED", category: "SKIN_JOINTS_WEIGHTS", reason: `${semantic} is skin data; skinned geometry is out of scope and preserved untouched.` };
  }
  return { kind: "NOT_ADMITTED", category: "CUSTOM_OR_UNKNOWN", reason: `${semantic} is a custom/unknown attribute; it is preserved untouched.` };
}

// ---------------------------------------------------------------------------
// Assembled candidate
// ---------------------------------------------------------------------------

function isNonNegativeInteger(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= 0;
}

/**
 * The real Stage-40 attribute-candidate assembly. Validation ordering
 * (cheap first, mirroring `createGeometryPrecisionCandidate`): parameters
 * -> budget -> vertexCount -> indices shape/range -> required buffers
 * present and correctly sized -> COMBINED resource-budget checks (before
 * any allocation) -> the per-attribute quantizers, in a fixed order
 * (NORMAL, then TEXCOORD sets in strictly ascending order).
 *
 * A `NONE`/`NONE` parameter set legitimately yields a `GENERATED`
 * candidate with no `normal` and no `texcoordSets` (an explicit no-op,
 * consistent with the position quantizer's own "NONE still returns a
 * candidate" convention).
 */
export function createGeometryAttributeCandidate(request: GeometryAttributeCandidateRequest): GeometryAttributeCandidateOutcome {
  const parametersInvalidity = findResolvedGeometryAttributeParametersInvalidity(request.parameters);
  if (parametersInvalidity !== undefined) {
    return { kind: "INVALID_REQUEST", reason: `request.parameters is invalid: ${parametersInvalidity}` };
  }
  const budgetInvalidity = findGeometryAttributeResourceBudgetInvalidity(request.resourceBudget);
  if (budgetInvalidity !== undefined) {
    return { kind: "INVALID_REQUEST", reason: `request.resourceBudget is invalid: ${budgetInvalidity}` };
  }
  const { parameters, resourceBudget } = request;
  if (!isNonNegativeInteger(request.vertexCount)) {
    return { kind: "INVALID_REQUEST", reason: `request.vertexCount must be a non-negative integer; got ${String(request.vertexCount)}.` };
  }
  const vertexCount = request.vertexCount;
  const indices = request.indices;
  if (!isArrayLikeOfNumbers(indices)) {
    return { kind: "INVALID_REQUEST", reason: "request.indices must be an array-like object with a numeric length." };
  }
  const indexCount = indices.length;
  if (!Number.isInteger(indexCount) || indexCount < 0 || indexCount % 3 !== 0) {
    return { kind: "INVALID_REQUEST", reason: `request.indices.length must be a non-negative integer multiple of 3; got ${String(indexCount)}.` };
  }

  const normalRequested = parameters.normal.kind === "QUANTIZE";
  const requestedSets = parameters.texcoord.kind === "QUANTIZE" ? parameters.texcoord.sets : [];

  // Cheap counts BEFORE any per-index scan or allocation.
  if (vertexCount > resourceBudget.maxVertexCount) {
    return { kind: "RESOURCE_LIMIT", reason: `request.vertexCount (${String(vertexCount)}) exceeds resourceBudget.maxVertexCount (${String(resourceBudget.maxVertexCount)}).` };
  }
  if (requestedSets.length > resourceBudget.maxTexcoordSetCount) {
    return { kind: "RESOURCE_LIMIT", reason: `${String(requestedSets.length)} TEXCOORD sets were selected, exceeding resourceBudget.maxTexcoordSetCount (${String(resourceBudget.maxTexcoordSetCount)}).` };
  }
  if (requestedSets.length > 0 && indexCount > resourceBudget.maxIndexCount) {
    return { kind: "RESOURCE_LIMIT", reason: `request.indices contains ${String(indexCount)} indices, exceeding resourceBudget.maxIndexCount (${String(resourceBudget.maxIndexCount)}).` };
  }
  const totalScalarCount = (normalRequested ? 3 * vertexCount : 0) + requestedSets.length * 2 * vertexCount;
  if (totalScalarCount > resourceBudget.maxScalarCount) {
    return { kind: "RESOURCE_LIMIT", reason: `the requested attribute buffers total ${String(totalScalarCount)} scalar components, exceeding resourceBudget.maxScalarCount (${String(resourceBudget.maxScalarCount)}).` };
  }
  const totalBytes = totalScalarCount * Float32Array.BYTES_PER_ELEMENT;
  if (totalBytes > resourceBudget.maxOutputBufferBytes) {
    return { kind: "RESOURCE_LIMIT", reason: `the requested attribute output buffers would require ${String(totalBytes)} bytes in total, exceeding resourceBudget.maxOutputBufferBytes (${String(resourceBudget.maxOutputBufferBytes)}).` };
  }

  // Buffers present and correctly sized.
  if (normalRequested) {
    if (request.normals === undefined) {
      return { kind: "ATTRIBUTE_UNAVAILABLE", semantic: "NORMAL", reason: "NORMAL quantization was requested but the primitive supplies no usable NORMAL buffer." };
    }
    if (!isArrayLikeOfNumbers(request.normals) || request.normals.length !== vertexCount * 3) {
      return { kind: "INVALID_REQUEST", reason: `request.normals must be an array-like with length 3 * vertexCount (${String(vertexCount * 3)}); got ${isArrayLikeOfNumbers(request.normals) ? String(request.normals.length) : "a non-array-like value"}.` };
    }
  }
  const setValues = new Map<number, NumericBuffer>();
  for (const entry of request.texcoordSets) {
    if (setValues.has(entry.set)) {
      return { kind: "INVALID_REQUEST", reason: `request.texcoordSets carries TEXCOORD_${String(entry.set)} more than once.` };
    }
    setValues.set(entry.set, entry.values);
  }
  for (const set of requestedSets) {
    const values = setValues.get(set);
    if (values === undefined) {
      return { kind: "ATTRIBUTE_UNAVAILABLE", semantic: `TEXCOORD_${String(set)}`, reason: `TEXCOORD_${String(set)} quantization was requested but the primitive supplies no usable TEXCOORD_${String(set)} buffer.` };
    }
    if (!isArrayLikeOfNumbers(values) || values.length !== vertexCount * 2) {
      return { kind: "INVALID_REQUEST", reason: `request.texcoordSets[TEXCOORD_${String(set)}] must be an array-like with length 2 * vertexCount (${String(vertexCount * 2)}).` };
    }
  }

  let normal: { values: Float32Array; metrics: NormalQuantizationMetrics } | undefined;
  if (normalRequested && request.normals !== undefined) {
    const outcome = quantizeNormals({ normals: request.normals, policy: parameters.normal, resourceBudget });
    if (outcome.kind === "INVALID_VALUES") {
      return { kind: "INVALID_VALUES", semantic: "NORMAL", reason: outcome.reason, zeroNormalCount: outcome.zeroNormalCount, nonFiniteVertexCount: outcome.nonFiniteVertexCount };
    }
    if (outcome.kind !== "SUCCESS") {
      return outcome;
    }
    normal = { values: outcome.result.normals, metrics: outcome.result.metrics };
  }

  const texcoordSets: { set: number; values: Float32Array; metrics: TexcoordQuantizationMetrics }[] = [];
  if (parameters.texcoord.kind === "QUANTIZE") {
    for (const set of parameters.texcoord.sets) {
      const values = setValues.get(set) as NumericBuffer;
      const outcome = quantizeTexcoords({ set, texcoords: values, indices, step: parameters.texcoord.step, resourceBudget });
      if (outcome.kind === "INVALID_VALUES") {
        return { kind: "INVALID_VALUES", semantic: `TEXCOORD_${String(set)}`, reason: outcome.reason, zeroNormalCount: 0, nonFiniteVertexCount: outcome.nonFiniteVertexCount };
      }
      if (outcome.kind !== "SUCCESS") {
        return outcome;
      }
      texcoordSets.push({ set, values: outcome.result.texcoords, metrics: outcome.result.metrics });
    }
  }

  return {
    kind: "GENERATED",
    candidate: {
      candidateVersion: GEOMETRY_ATTRIBUTE_CANDIDATE_VERSION,
      identity: request.identity,
      logicalOutputIdentity: request.logicalOutputIdentity,
      parameters,
      ...(normal === undefined ? {} : { normal }),
      texcoordSets,
      quantizer: {
        implementationCapability: GEOMETRY_ATTRIBUTE_QUANTIZATION_CAPABILITY,
        implementationVersion: RSP6GB_ATTRIBUTE_QUANTIZER_IMPLEMENTATION_VERSION,
        determinismClass: "LOGICALLY_DETERMINISTIC",
      },
    },
  };
}
