/**
 * RSP-6C §16: `createStaticGeometryCandidate` -- the pure, headless
 * orchestration entry point for one static-geometry-candidate generation.
 * Implements the exact 12-step flow RSP-6C §16 specifies: validate
 * request shape; validate preparation identity; require downstream
 * readiness; enforce supported TRIANGLES/indexed scope; enforce domain
 * budget; copy/normalize simplifier inputs; await simplifier readiness;
 * fail visibly if unsupported; invoke baseline simplify once; validate
 * the returned index buffer; calculate honest metrics; return the
 * derived candidate.
 *
 * CORR1 (2026-09-24) STEP-ORDERING TIGHTENING (item 3): request-shape
 * validation is now split into a CHEAP pass
 * (`findCheapRequestShapeInvalidity` -- scalar/length checks only, O(1))
 * and a DEEP pass (`findDeepRequestShapeInvalidity` -- per-element
 * finite/range scans, O(N)). The cheap pass, the identity/readiness/mode
 * checks, the prepared-metrics consistency check, AND the explicit domain
 * resource budget check (RSP-6C §14) all run -- in that order -- strictly
 * BEFORE the deep O(N) scan, so an oversized or otherwise-budget-rejected
 * request is never element-by-element scanned, let alone copied or handed
 * to the third-party simplifier. This is a genuine step-ORDER change from
 * the original RSP-6C cut (which ran the O(N) scan as part of step 1,
 * before the step 5 budget check); the semantics of every individual
 * check are unchanged. CORR1 item 6: every non-null assertion this file
 * previously used for `noUncheckedIndexedAccess` array-index reads has
 * been replaced with an explicit local `=== undefined` narrowing check,
 * and `findPreparedMetricsInconsistency` now returns a discriminated
 * result carrying its own already-narrowed `triangleCountAfter` on
 * success, rather than requiring a later assertion at the call site.
 *
 * This is the ONLY function in this package that calls
 * `meshoptimizer-simplifier.ts` -- no other file reaches the third-party
 * library, directly or indirectly (RSP-6C §16).
 *
 * Every REJECTED/UNSUPPORTED/NOT-READY/OVER-BUDGET/MISMATCHED state is
 * returned as an explicit `StaticGeometryCandidateOutcome` (RSP-6C §22).
 * RSP-6F-C CORR1 (2026-09-28): a zero-length returned index buffer was
 * PREVIOUSLY treated as one of those "structurally impossible" internal
 * invariant failures and thrown -- direct reproduction proved that
 * framing wrong: `MeshoptSimplifier.simplify()` can legitimately
 * over-collapse a prepared mesh all the way to zero triangles for a
 * genuinely VALID, in-range request (a sufficiently loose `targetError`
 * at an ultra-low `targetTriangleCount`), so it is now its own explicit
 * `SIMPLIFIER_EMPTY_RESULT` outcome (RSP-6F-C CORR1 §3-6) -- never a
 * candidate, never a crash. A thrown `Error` remains reserved for the
 * OTHER, still-genuinely-unreachable-for-valid-input invariant failures
 * this step also guards (a non-zero index-buffer length that is not a
 * multiple of 3, an out-of-range index, or more triangles than the
 * simplifier was given) -- CORR1 deliberately narrows the "structurally
 * impossible" claim to exactly those, rather than weakening every
 * invariant this step enforces (RSP-6F-C CORR1 §7 "Keep unrelated
 * invariant protection intact").
 */
import type { GeometryAnalysisIdentity } from "./primitive-input.ts";
import {
  ensureMeshoptimizerSimplifierReady,
  simplifyStaticTriangleMesh,
  simplifyStaticTriangleMeshWithPreservation,
  STATIC_GEOMETRY_CANDIDATE_SIMPLIFIER_IMPLEMENTATION_VERSION,
  STATIC_GEOMETRY_CANDIDATE_PRESERVATION_SIMPLIFIER_IMPLEMENTATION_VERSION,
} from "./meshoptimizer-simplifier.ts";
import type { PreservationAwareAttributeChannel, PreservationAwareSimplifyPathEvidence } from "./meshoptimizer-simplifier.ts";
import { STATIC_GEOMETRY_CANDIDATE_VERSION } from "./static-candidate-version.ts";
import type {
  StaticGeometryCandidate,
  StaticGeometryCandidateMetrics,
  StaticGeometryCandidateOutcome,
  StaticGeometryCandidateRequest,
} from "./static-candidate-types.ts";
import { validComponentCountsForAttributeSemantic } from "./geometry-preservation-types.ts";

/**
 * RSP-6E §9/§31: the real, installed `meshoptimizer@1.2.0` package's own
 * runtime assertion caps `attribute_weights.length <= 32` (verified
 * directly against the installed `meshopt_simplifier.js`). This is a
 * genuine third-party API constraint, not a Prep-invented product
 * default, so it is enforced here UNCONDITIONALLY whenever
 * `ATTRIBUTE_AWARE` mode is requested -- the ONE per-vertex technical
 * validity ceiling this pure package enforces (CORR2 §12: an earlier,
 * never-wired-end-to-end `domainResourceBudget.maxAttributeScalarCountPerVertex`
 * caller-policy field was removed rather than left as a field the real
 * worker wire could never populate -- see `static-candidate-types.ts`'s
 * own `GeometryCandidateResourceBudget` doc comment. The REAL, actually
 * enforced RSP-6E allocation/work budget for total attribute scalars
 * across every vertex is `GeometryPreservationResourceBudget.maxAttributeScalarCount`,
 * checked by the intake-layer adapter before allocation -- see
 * `geometry-candidate-preservation-adapter.ts`).
 */
const MESHOPTIMIZER_MAX_ATTRIBUTE_SCALAR_COUNT = 32;

function identitiesMatch(a: GeometryAnalysisIdentity, b: GeometryAnalysisIdentity): boolean {
  return (
    a.sourceGraphHash === b.sourceGraphHash &&
    a.primitiveLocatorValue === b.primitiveLocatorValue &&
    a.meshLocatorValue === b.meshLocatorValue &&
    a.contentSelectionIdentityValue === b.contentSelectionIdentityValue
  );
}

function isFiniteNumber(value: number): boolean {
  return typeof value === "number" && Number.isFinite(value);
}

function countDistinctReferencedVertices(indices: Uint32Array): number {
  const seen = new Set<number>();
  for (const index of indices) {
    seen.add(index);
  }
  return seen.size;
}

/**
 * RSP-6C §16 step 1a ("validate request shape", cheap sub-pass): scalar
 * and length-only checks, O(1) -- CORR1 item 3: deliberately never
 * iterates `positions`/`indices` element-by-element (that is
 * `findDeepRequestShapeInvalidity`'s job, run only after the cheap domain-
 * resource-budget gate below has already passed). CORR1 item 5:
 * `targetError` must satisfy `0 <= targetError <= 1`, not merely `>= 0`.
 */
function findCheapRequestShapeInvalidity(request: StaticGeometryCandidateRequest): string | undefined {
  if (!Number.isInteger(request.vertexCount) || request.vertexCount <= 0) {
    return `vertexCount must be a positive integer; got ${String(request.vertexCount)}.`;
  }
  if (request.positions.length !== request.vertexCount * 3) {
    return `positions length ${String(request.positions.length)} does not equal vertexCount (${String(request.vertexCount)}) * 3.`;
  }
  if (request.indices.length === 0 || request.indices.length % 3 !== 0) {
    return `indices length ${String(request.indices.length)} must be a positive multiple of 3.`;
  }
  if (!Number.isInteger(request.simplification.targetTriangleCount) || request.simplification.targetTriangleCount <= 0) {
    return `simplification.targetTriangleCount must be a positive integer; got ${String(request.simplification.targetTriangleCount)}.`;
  }
  if (
    !isFiniteNumber(request.simplification.targetError) ||
    request.simplification.targetError < 0 ||
    request.simplification.targetError > 1
  ) {
    return `simplification.targetError must be a finite number within [0, 1]; got ${String(request.simplification.targetError)}.`;
  }
  if (!Number.isInteger(request.domainResourceBudget.maxInputVertexCount) || request.domainResourceBudget.maxInputVertexCount <= 0) {
    return `domainResourceBudget.maxInputVertexCount must be a positive integer; got ${String(request.domainResourceBudget.maxInputVertexCount)}.`;
  }
  if (!Number.isInteger(request.domainResourceBudget.maxInputTriangleCount) || request.domainResourceBudget.maxInputTriangleCount <= 0) {
    return `domainResourceBudget.maxInputTriangleCount must be a positive integer; got ${String(request.domainResourceBudget.maxInputTriangleCount)}.`;
  }
  return undefined;
}

/**
 * RSP-6C §16 step 1b ("validate request shape", deep sub-pass): per-
 * element O(N) scans -- run ONLY after `findCheapRequestShapeInvalidity`
 * and the domain resource budget check (RSP-6C §14) have both already
 * passed (CORR1 item 3), so an over-budget request is rejected before
 * this package ever iterates its buffers. CORR1 item 6: local
 * `=== undefined` narrowing in place of a non-null assertion at each
 * `noUncheckedIndexedAccess` array read.
 */
function findDeepRequestShapeInvalidity(request: StaticGeometryCandidateRequest): string | undefined {
  for (let i = 0; i < request.positions.length; i += 1) {
    const value = request.positions[i];
    if (value === undefined || !isFiniteNumber(value)) {
      return `positions[${String(i)}] is not a finite number.`;
    }
  }
  for (let i = 0; i < request.indices.length; i += 1) {
    const value = request.indices[i];
    if (value === undefined || !Number.isInteger(value) || value < 0 || value >= request.vertexCount) {
      return `indices[${String(i)}] (${String(value)}) is not a valid index into the ${String(request.vertexCount)}-vertex prepared domain.`;
    }
  }
  return undefined;
}

/**
 * RSP-6C §16 step 1 (continued): once the primitive is confirmed
 * TRIANGLES/indexed (step 4), the supplied RSP-6B `GeometryPreparationResult`
 * metrics must actually agree with the request's own buffers -- this
 * proves `request.positions`/`request.indices` genuinely correspond to
 * the claimed prepared basis rather than merely carrying a matching
 * identity/readiness flag (RSP-6C §11 "Do not trust only a
 * caller-supplied boolean"). CORR1 item 6: returns a discriminated result
 * carrying the already-narrowed `triangleCountAfter` on success, rather
 * than `string | undefined` plus a later non-null assertion at the call
 * site -- the only definite-number `triangleCountAfter` this function's
 * caller ever sees is one this function itself already proved is not
 * `undefined`.
 */
type PreparedMetricsCheckResult =
  | { readonly ok: true; readonly triangleCountAfter: number }
  | { readonly ok: false; readonly reason: string };

function findPreparedMetricsInconsistency(request: StaticGeometryCandidateRequest): PreparedMetricsCheckResult {
  const { metrics } = request.geometryPreparationResult;
  const { triangleCountAfter } = metrics;
  if (triangleCountAfter === undefined) {
    return { ok: false, reason: "geometryPreparationResult.metrics.triangleCountAfter is undefined for a claimed TRIANGLES-mode primitive." };
  }
  if (metrics.vertexCountAfter !== request.vertexCount) {
    return {
      ok: false,
      reason: `geometryPreparationResult.metrics.vertexCountAfter (${String(metrics.vertexCountAfter)}) does not match request.vertexCount (${String(request.vertexCount)}).`,
    };
  }
  const requestTriangleCount = request.indices.length / 3;
  if (triangleCountAfter !== requestTriangleCount) {
    return {
      ok: false,
      reason: `geometryPreparationResult.metrics.triangleCountAfter (${String(triangleCountAfter)}) does not match request.indices' own triangle count (${String(requestTriangleCount)}).`,
    };
  }
  if (request.simplification.targetTriangleCount >= triangleCountAfter) {
    return {
      ok: false,
      reason: `simplification.targetTriangleCount (${String(request.simplification.targetTriangleCount)}) must be strictly below the prepared triangle count (${String(triangleCountAfter)}).`,
    };
  }
  return { ok: true, triangleCountAfter };
}

/**
 * RSP-6E §9/§12/§13/§24: cheap (O(1)-per-declared-channel, never O(vertex
 * count)) structural validation of `request.simplification.preservation`
 * and its companion `request.attributeChannels`/`request.uvSeamLockedVertexIndices`
 * fields -- run as part of the SAME cheap sub-pass as
 * `findCheapRequestShapeInvalidity` (RSP-6C §16 step 1a, CORR1 item 3
 * step-ordering discipline: never before the plain shape checks, always
 * before the domain-budget gate and the deep O(N) scan). Returns
 * `undefined` when `preservation` is absent (legacy request -- nothing to
 * validate) or when every declared preservation field is internally
 * consistent.
 */
function findCheapPreservationRequestInvalidity(request: StaticGeometryCandidateRequest): string | undefined {
  const preservation = request.simplification.preservation;
  if (preservation === undefined) {
    return undefined;
  }

  if (preservation.mode === "ATTRIBUTE_AWARE") {
    const seenSemantics = new Set<string>();
    let totalScalarCount = 0;
    for (const weight of preservation.attributeWeights) {
      if (seenSemantics.has(weight.semantic)) {
        return `simplification.preservation.attributeWeights contains a duplicate semantic "${weight.semantic}".`;
      }
      seenSemantics.add(weight.semantic);
      if (!isFiniteNumber(weight.weight) || weight.weight < 0) {
        return `simplification.preservation.attributeWeights["${weight.semantic}"].weight must be a finite number >= 0; got ${String(weight.weight)}.`;
      }
      const channel = (request.attributeChannels ?? []).find((c) => c.semantic === weight.semantic);
      if (channel === undefined) {
        return `simplification.preservation.attributeWeights names semantic "${weight.semantic}" but request.attributeChannels has no matching entry.`;
      }
      const validCounts = validComponentCountsForAttributeSemantic(weight.semantic);
      if (validCounts.length === 0) {
        return `simplification.preservation.attributeWeights names unsupported semantic "${weight.semantic}" (RSP-6E §9: only NORMAL/TEXCOORD_n/COLOR_n are supported).`;
      }
      if (!validCounts.includes(channel.componentCount)) {
        return `request.attributeChannels["${weight.semantic}"].componentCount (${String(channel.componentCount)}) is not a valid component count for semantic "${weight.semantic}" (expected one of ${validCounts.join(", ")}).`;
      }
      if (channel.values.length !== request.vertexCount * channel.componentCount) {
        return `request.attributeChannels["${weight.semantic}"].values.length (${String(channel.values.length)}) does not equal vertexCount (${String(request.vertexCount)}) * componentCount (${String(channel.componentCount)}).`;
      }
      totalScalarCount += channel.componentCount;
    }
    if (totalScalarCount > MESHOPTIMIZER_MAX_ATTRIBUTE_SCALAR_COUNT) {
      return `simplification.preservation.attributeWeights declares ${String(totalScalarCount)} total attribute scalar(s) per vertex, exceeding the real, installed meshoptimizer@1.2.0 package's own unconditional runtime cap of ${String(MESHOPTIMIZER_MAX_ATTRIBUTE_SCALAR_COUNT)} (RSP-6E §9/§31).`;
    }
  } else if ((request.attributeChannels?.length ?? 0) > 0) {
    return `request.attributeChannels was supplied but simplification.preservation.mode is "BASELINE" (RSP-6E §9: attribute channels are consumed only under ATTRIBUTE_AWARE mode -- supplying them under BASELINE is rejected rather than silently ignored, to avoid a caller mistakenly believing they took effect).`;
  }

  if (preservation.protectUvSeams) {
    if (request.uvSeamLockedVertexIndices === undefined) {
      return `simplification.preservation.protectUvSeams is true but request.uvSeamLockedVertexIndices was not supplied.`;
    }
  } else if (request.uvSeamLockedVertexIndices !== undefined && request.uvSeamLockedVertexIndices.length > 0) {
    return `request.uvSeamLockedVertexIndices was supplied (non-empty) but simplification.preservation.protectUvSeams is false (RSP-6E §13: explicit vertex locking is consumed only when protectUvSeams is requested).`;
  }

  return undefined;
}

/**
 * RSP-6E §9/§12/§13: the deep (O(N)) counterpart to
 * `findCheapPreservationRequestInvalidity` -- per-element finite-value and
 * index-range scans, run alongside `findDeepRequestShapeInvalidity` (RSP-6C
 * §16 step 1b), i.e. only AFTER the domain resource budget gate has
 * already passed (CORR1 item 3 discipline extended to the RSP-6E fields).
 */
function findDeepPreservationRequestInvalidity(request: StaticGeometryCandidateRequest): string | undefined {
  const preservation = request.simplification.preservation;
  if (preservation === undefined) {
    return undefined;
  }

  if (preservation.mode === "ATTRIBUTE_AWARE") {
    for (const channel of request.attributeChannels ?? []) {
      for (let i = 0; i < channel.values.length; i += 1) {
        const value = channel.values[i];
        if (value === undefined || !isFiniteNumber(value)) {
          return `request.attributeChannels["${channel.semantic}"].values[${String(i)}] is not a finite number.`;
        }
      }
    }
  }

  if (preservation.protectUvSeams && request.uvSeamLockedVertexIndices !== undefined) {
    // CORR1 item 6: full array validation -- every element an integer in
    // range, AND the array strictly ascending (which implies no
    // duplicates and a canonical, deterministic order) -- never silently
    // sorted or deduplicated by this package.
    let previousIndex: number | undefined;
    for (const index of request.uvSeamLockedVertexIndices) {
      if (!Number.isInteger(index) || index < 0 || index >= request.vertexCount) {
        return `request.uvSeamLockedVertexIndices contains ${String(index)}, which is not a valid index into the ${String(request.vertexCount)}-vertex prepared domain.`;
      }
      if (previousIndex !== undefined && index <= previousIndex) {
        return `request.uvSeamLockedVertexIndices must be in strictly ascending order with no duplicates; found ${String(index)} after ${String(previousIndex)}.`;
      }
      previousIndex = index;
    }
  }

  return undefined;
}

export async function createStaticGeometryCandidate(
  request: StaticGeometryCandidateRequest,
): Promise<StaticGeometryCandidateOutcome> {
  // Step 1a: validate request shape -- cheap sub-pass only (CORR1 item 3).
  const cheapShapeInvalidity = findCheapRequestShapeInvalidity(request);
  if (cheapShapeInvalidity !== undefined) {
    return { kind: "INVALID_REQUEST", reason: cheapShapeInvalidity };
  }

  // RSP-6E: cheap preservation-intent structural validation -- same cheap
  // sub-pass, same step-ordering discipline (undefined when no
  // preservation was requested).
  const cheapPreservationInvalidity = findCheapPreservationRequestInvalidity(request);
  if (cheapPreservationInvalidity !== undefined) {
    return { kind: "INVALID_REQUEST", reason: cheapPreservationInvalidity };
  }

  // Step 2: validate preparation identity -- the supplied
  // GeometryPreparationResult must genuinely belong to the claimed
  // primitive identity (RSP-6C §11 point 2, §26).
  if (!identitiesMatch(request.identity, request.geometryPreparationResult.identity)) {
    return {
      kind: "IDENTITY_MISMATCH",
      reason:
        "request.identity does not structurally match request.geometryPreparationResult.identity; the supplied RSP-6B preparation result cannot be trusted for this primitive (RSP-6C §11/§26).",
    };
  }

  // Step 3: require downstream readiness -- re-read from the real RSP-6B
  // result itself, never a second caller-supplied flag (RSP-6C §11 point 3).
  if (!request.geometryPreparationResult.readyForDownstreamSimplification) {
    return {
      kind: "NOT_READY_FOR_SIMPLIFICATION",
      reason:
        "geometryPreparationResult.readyForDownstreamSimplification is not true; RSP-6C never simplifies a primitive RSP-6B has not proven safe (RSP-6C §3/§11/§25).",
    };
  }

  // Step 4: enforce supported TRIANGLES/indexed scope (RSP-6C §12).
  if (request.mode !== "TRIANGLES" || !request.indexed) {
    return {
      kind: "UNSUPPORTED_PRIMITIVE",
      reason: `mode=${request.mode}, indexed=${String(request.indexed)} is outside RSP-6C's supported scope (indexed TRIANGLES only -- RSP-6C §12).`,
    };
  }

  // Step 1 (continued): now that TRIANGLES/indexed is confirmed, the
  // prepared-metrics consistency check below can safely read
  // `triangleCountAfter` as a definite number.
  const metricsCheck = findPreparedMetricsInconsistency(request);
  if (!metricsCheck.ok) {
    return { kind: "INVALID_REQUEST", reason: metricsCheck.reason };
  }

  // Step 5: enforce the explicit domain resource budget BEFORE any
  // buffer copy, simplifier initialization, OR the deep O(N) shape scan
  // below (RSP-6C §14; CORR1 item 3 tightens the ordering against the
  // scan specifically -- an oversized request is never element-by-element
  // scanned).
  const requestTriangleCount = request.indices.length / 3;
  if (
    request.vertexCount > request.domainResourceBudget.maxInputVertexCount ||
    requestTriangleCount > request.domainResourceBudget.maxInputTriangleCount
  ) {
    return {
      kind: "RESOURCE_LIMIT",
      reason: `input (${String(request.vertexCount)} vertices, ${String(requestTriangleCount)} triangles) exceeds the supplied domain resource budget (max ${String(request.domainResourceBudget.maxInputVertexCount)} vertices, ${String(request.domainResourceBudget.maxInputTriangleCount)} triangles) -- RSP-6C §14.`,
    };
  }

  // Step 1b: validate request shape -- deep, O(N) sub-pass (CORR1 item 3:
  // only reached once every cheap check above, including the budget gate,
  // has already passed).
  const deepShapeInvalidity = findDeepRequestShapeInvalidity(request);
  if (deepShapeInvalidity !== undefined) {
    return { kind: "INVALID_REQUEST", reason: deepShapeInvalidity };
  }

  // RSP-6E: deep preservation-intent validation -- same deep sub-pass,
  // same step-ordering discipline.
  const deepPreservationInvalidity = findDeepPreservationRequestInvalidity(request);
  if (deepPreservationInvalidity !== undefined) {
    return { kind: "INVALID_REQUEST", reason: deepPreservationInvalidity };
  }

  const preparedVertexCountBeforeSimplification = request.geometryPreparationResult.metrics.vertexCountAfter;
  const preparedTriangleCountBeforeSimplification = metricsCheck.triangleCountAfter;

  // Step 6: copy/normalize simplifier inputs -- defensive copies only;
  // `request.positions`/`request.indices` are never mutated and never
  // handed to the third-party call by reference (RSP-6C §15 "Source
  // immutability (ABSOLUTE)"). This is the ONLY copy of the input buffers
  // this package ever makes (CORR1 item 3: callers such as
  // `geometry-candidate-adapter.ts` pass live, read-only accessor arrays
  // directly -- they no longer make their own redundant copy first).
  // `request.positions`/`request.indices` are already typed as
  // `NumericBuffer` (= `ArrayLike<number>`, see `primitive-input.ts`), so
  // no cast is needed here (CORR2 item 5: the previous `as ArrayLike<number>`
  // assertions were redundant and have been removed).
  const copiedPositions = Float32Array.from(request.positions);
  const copiedIndices = Uint32Array.from(request.indices);

  // Step 7/8: await real simplifier readiness; fail visibly (as an
  // explicit outcome, not an exception) if unsupported (RSP-6C §8/§22).
  const readiness = await ensureMeshoptimizerSimplifierReady();
  if (!readiness.supported) {
    return {
      kind: "SIMPLIFIER_UNSUPPORTED",
      reason: "MeshoptSimplifier.supported is false on this host/runtime; RSP-6C never falls back to a different simplification library (RSP-6C §8).",
    };
  }

  // Step 9: invoke the simplify() call exactly once -- the legacy
  // baseline path when no preservation intent was supplied (byte-for-byte
  // unchanged from before RSP-6E), or the RSP-6E preservation-aware path
  // otherwise.
  const targetIndexCount = request.simplification.targetTriangleCount * 3;
  const preservation = request.simplification.preservation;

  interface BranchedSimplifyResult {
    readonly indices: Uint32Array;
    readonly resultError: number;
    readonly pathEvidence: PreservationAwareSimplifyPathEvidence | undefined;
  }

  const simplifyResult: BranchedSimplifyResult =
    preservation === undefined
      ? {
          ...simplifyStaticTriangleMesh({
            indices: copiedIndices,
            positions: copiedPositions,
            targetIndexCount,
            targetError: request.simplification.targetError,
          }),
          pathEvidence: undefined,
        }
      : (() => {
          const attributeChannels: PreservationAwareAttributeChannel[] =
            preservation.mode === "ATTRIBUTE_AWARE"
              ? (request.attributeChannels ?? []).map((channel) => ({
                  semantic: channel.semantic,
                  componentCount: channel.componentCount,
                  values: Float32Array.from(channel.values),
                }))
              : [];
          const preservationResult = simplifyStaticTriangleMeshWithPreservation({
            indices: copiedIndices,
            positions: copiedPositions,
            targetIndexCount,
            targetError: request.simplification.targetError,
            mode: preservation.mode,
            protectPrimitiveBorders: preservation.protectPrimitiveBorders,
            protectUvSeams: preservation.protectUvSeams,
            attributeWeights: preservation.attributeWeights,
            attributeChannels,
            uvSeamLockedVertexIndices: request.uvSeamLockedVertexIndices ?? [],
            fallback: preservation.fallback,
          });
          return {
            indices: preservationResult.indices,
            resultError: preservationResult.resultError,
            pathEvidence: preservationResult.pathEvidence,
          };
        })();

  // Step 10: validate the returned index buffer.
  const resultIndices = simplifyResult.indices;
  // RSP-6F-C CORR1 §3-6/§40: a genuinely EMPTY result is a real,
  // reachable outcome for a valid request -- not a crash, not a
  // fabricated candidate, not a silently-rewritten request. Checked
  // FIRST and returned as its own explicit outcome, strictly before the
  // (still-thrown) invariant checks below, which guard conditions CORR1
  // did not reproduce as reachable for valid input (RSP-6F-C CORR1 §7).
  if (resultIndices.length === 0) {
    return {
      kind: "SIMPLIFIER_EMPTY_RESULT",
      reason: `MeshoptSimplifier.simplify() genuinely executed for a valid request but returned an empty (0-triangle) index buffer -- requested ${String(request.simplification.targetTriangleCount)} target triangle(s) from a ${String(preparedTriangleCountBeforeSimplification)}-triangle prepared domain; no usable candidate was produced (RSP-6F-C CORR1 §6: real candidate-generation evidence, never an infrastructure failure, and never reinterpreted as GENERATED, NO_REDUCTION, INVALID_REQUEST, or RESOURCE_LIMIT).`,
      metrics: {
        preparedVertexCountBeforeSimplification,
        preparedTriangleCountBeforeSimplification,
        requestedTargetTriangleCount: request.simplification.targetTriangleCount,
        meshoptimizerResultError: simplifyResult.resultError,
      },
    };
  }
  // Step 10 (continued): every OTHER failure here is the admitted,
  // trusted meshoptimizer baseline call returning something structurally
  // impossible -- an internal invariant failure, not an expected
  // caller-input condition, so this still throws rather than returning
  // an outcome (RSP-6C §22/§23; RSP-6F-C CORR1 §7 "Keep unrelated
  // invariant protection intact" -- a non-zero, non-triangle-aligned
  // result is NOT proven legitimate by CORR1's own zero-length
  // reproduction, so it is never silently folded into the same outcome).
  if (resultIndices.length % 3 !== 0) {
    throw new Error(
      `RSP-6C internal invariant violation: MeshoptSimplifier.simplify returned an index buffer of length ${String(resultIndices.length)}, which is not a positive multiple of 3.`,
    );
  }
  for (let i = 0; i < resultIndices.length; i += 1) {
    const value = resultIndices[i];
    if (value === undefined || !Number.isInteger(value) || value < 0 || value >= preparedVertexCountBeforeSimplification) {
      throw new Error(
        `RSP-6C internal invariant violation: MeshoptSimplifier.simplify returned indices[${String(i)}] = ${String(value)}, outside the prepared ${String(preparedVertexCountBeforeSimplification)}-vertex domain.`,
      );
    }
  }
  const candidateTriangleCount = resultIndices.length / 3;
  if (candidateTriangleCount > preparedTriangleCountBeforeSimplification) {
    throw new Error(
      `RSP-6C internal invariant violation: MeshoptSimplifier.simplify returned ${String(candidateTriangleCount)} triangles, more than the ${String(preparedTriangleCountBeforeSimplification)} triangles it was given.`,
    );
  }

  // Step 11: calculate honest metrics (RSP-6C §20/§21).
  const simplificationRemovedTriangleCount = preparedTriangleCountBeforeSimplification - candidateTriangleCount;
  const metrics: StaticGeometryCandidateMetrics = {
    preparedVertexCountBeforeSimplification,
    preparedTriangleCountBeforeSimplification,
    candidateStoredVertexCount: preparedVertexCountBeforeSimplification,
    candidateReferencedVertexCount: countDistinctReferencedVertices(resultIndices),
    candidateTriangleCount,
    inputIndexCount: request.indices.length,
    candidateIndexCount: resultIndices.length,
    simplificationRemovedTriangleCount,
    simplificationReductionFraction:
      preparedTriangleCountBeforeSimplification > 0
        ? simplificationRemovedTriangleCount / preparedTriangleCountBeforeSimplification
        : 0,
    requestedTargetTriangleCount: request.simplification.targetTriangleCount,
    targetReached: candidateTriangleCount <= request.simplification.targetTriangleCount,
    meshoptimizerResultError: simplifyResult.resultError,
  };

  // RSP-6C §23: GENERATED means actual topology reduction occurred --
  // never merely because the simplifier returned normally.
  if (simplificationRemovedTriangleCount <= 0) {
    return {
      kind: "NO_REDUCTION",
      reason:
        "MeshoptSimplifier.simplify did not reduce the triangle count below the prepared baseline for the requested target/error (a legitimate, honestly-reported outcome -- RSP-6C §22/§37).",
      metrics,
    };
  }

  // Step 12: return the derived candidate (never adopted -- RSP-6C §32).
  // CORR1 item 2: `logicalOutputIdentity` is a pure passthrough of the
  // caller-supplied `request.logicalOutputIdentity` -- never computed,
  // never derived here.
  // RSP-6E §8/§33: the implementation-version string, and whether
  // `simplifier.preservation` path evidence is attached at all, depend
  // ONLY on whether this request actually opted into preservation -- a
  // legacy no-preservation request reports the EXACT same
  // `STATIC_GEOMETRY_CANDIDATE_SIMPLIFIER_IMPLEMENTATION_VERSION` and
  // omits `preservation` entirely, byte-for-byte as before RSP-6E.
  const candidate: StaticGeometryCandidate = {
    candidateVersion: STATIC_GEOMETRY_CANDIDATE_VERSION,
    identity: request.identity,
    logicalOutputIdentity: request.logicalOutputIdentity,
    indices: resultIndices,
    metrics,
    simplifier:
      simplifyResult.pathEvidence === undefined
        ? {
            implementationCapability: "MESH_SIMPLIFICATION",
            implementationVersion: STATIC_GEOMETRY_CANDIDATE_SIMPLIFIER_IMPLEMENTATION_VERSION,
            determinismClass: "LOGICALLY_DETERMINISTIC",
          }
        : {
            implementationCapability: "MESH_SIMPLIFICATION",
            implementationVersion: STATIC_GEOMETRY_CANDIDATE_PRESERVATION_SIMPLIFIER_IMPLEMENTATION_VERSION,
            determinismClass: "LOGICALLY_DETERMINISTIC",
            preservation: simplifyResult.pathEvidence,
          },
  };
  return { kind: "GENERATED", candidate };
}
