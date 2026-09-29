/**
 * RSP-6F-D: the pure, directly-unit-testable corner-domain output
 * validation and corner-to-indexed-vertex collapse logic -- deliberately
 * factored out of `tangent-regeneration.ts`'s own orchestration so every
 * malformed-OUTPUT test (wrong scalar count, NaN/Infinity, non-unit xyz,
 * `w` not exactly +-1, disagreeing corners) can construct a hand-crafted
 * `Float32Array` directly and call `collapseCornerTangentsToVertexDomain`
 * WITHOUT ever invoking the real third-party WASM call -- satisfying the
 * governing task's own "wrap the implementation behind an injectable/
 * narrow adapter boundary so malformed implementation output can be
 * tested without corrupting the real dependency" requirement (governing
 * task §50) through function decomposition rather than dependency
 * injection: this function never imports `meshoptimizer-tangents.ts` or
 * anything else third-party.
 *
 * CORNER -> INDEXED-VERTEX COLLAPSE (governing task's own flagged CRITICAL
 * correctness point, "one of the most important RSP-6F-D tests"): the
 * real, admitted `meshoptimizer/tangents` implementation ALWAYS returns
 * per-CORNER output (length = `indices.length * 4`), regardless of
 * whether an index buffer was supplied to it -- confirmed directly
 * against the installed package's own `meshopt_tangents.test.js`
 * fixture. This module determines, per indexed vertex, whether every
 * corner referencing it produced the EXACT SAME Float32 VEC4 tangent
 * (lossless collapse) or not (an explicit `VERTEX_DOMAIN_SPLIT_REQUIRED`
 * report -- never an average, a pick-first/pick-last choice, a silent
 * discard, or an undocumented epsilon merge threshold).
 */
import { UNIT_VECTOR_LENGTH_RELATIVE_TOLERANCE } from "./constants.ts";
import type { VertexDomainSplitMetrics } from "./tangent-regeneration-types.ts";

export type CornerTangentCollapseOutcome =
  | { readonly kind: "COLLAPSED"; readonly tangents: Float32Array }
  | { readonly kind: "VERTEX_DOMAIN_SPLIT_REQUIRED"; readonly reason: string; readonly metrics: VertexDomainSplitMetrics }
  | { readonly kind: "INVALID_IMPLEMENTATION_OUTPUT"; readonly reason: string };

export interface CollapseCornerTangentsInput {
  /** Raw output from `generateCornerTangents` (or a hand-crafted fixture for a malformed-output test) -- never assumed valid. */
  readonly cornerTangents: Float32Array;
  /** The SAME indices used for the generation call this `cornerTangents` buffer claims to be the output of. `cornerTangents.length` is expected to equal `indices.length * 4` -- any other length is `INVALID_IMPLEMENTATION_OUTPUT`, checked first, before any per-corner scan. */
  readonly indices: Uint32Array;
  readonly vertexCount: number;
}

/**
 * A vertex with zero referencing corners (a retained-but-unused vertex in
 * the candidate's own vertex domain -- an already-established, honest
 * possibility per `StaticGeometryCandidateMetrics.candidateReferencedVertexCount`
 * potentially being smaller than `candidateStoredVertexCount`) has no
 * corner data at all to derive a tangent from. This is NOT a defect and
 * is NOT "filling missing coordinates with zero" (that prohibition is
 * about UV input, not tangent output for a vertex no triangle touches) --
 * an arbitrary, well-formed, valid VEC4 placeholder is written instead,
 * since an unreferenced vertex is never sampled by any renderer for
 * shading purposes. Chosen as `(1, 0, 0, 1)` -- a valid unit tangent
 * aligned to +X with positive handedness -- rather than any
 * zero/degenerate value, so it can never be mistaken for a validation
 * failure if later re-inspected.
 */
const UNREFERENCED_VERTEX_TANGENT_PLACEHOLDER: readonly [number, number, number, number] = [1, 0, 0, 1];

function isValidCornerTangent(cornerTangents: Float32Array, cornerBase: number): boolean {
  const x = cornerTangents[cornerBase];
  const y = cornerTangents[cornerBase + 1];
  const z = cornerTangents[cornerBase + 2];
  const w = cornerTangents[cornerBase + 3];
  if (x === undefined || y === undefined || z === undefined || w === undefined) {
    return false;
  }
  if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) {
    return false;
  }
  // Exactly +-1, never 0, -0, 0.5, or any other handedness value.
  if (w !== 1 && w !== -1) {
    return false;
  }
  const length = Math.sqrt(x * x + y * y + z * z);
  if (!Number.isFinite(length) || Math.abs(length - 1) > UNIT_VECTOR_LENGTH_RELATIVE_TOLERANCE) {
    return false;
  }
  return true;
}

function cornersExactlyAgree(cornerTangents: Float32Array, aBase: number, bBase: number): boolean {
  return (
    cornerTangents[aBase] === cornerTangents[bBase] &&
    cornerTangents[aBase + 1] === cornerTangents[bBase + 1] &&
    cornerTangents[aBase + 2] === cornerTangents[bBase + 2] &&
    cornerTangents[aBase + 3] === cornerTangents[bBase + 3]
  );
}

export function collapseCornerTangentsToVertexDomain(input: CollapseCornerTangentsInput): CornerTangentCollapseOutcome {
  const { cornerTangents, indices, vertexCount } = input;

  if (cornerTangents.length !== indices.length * 4) {
    return {
      kind: "INVALID_IMPLEMENTATION_OUTPUT",
      reason: `Corner tangent output length ${String(cornerTangents.length)} does not equal indices.length (${String(indices.length)}) * 4 -- expected exactly one VEC4 per triangle corner.`,
    };
  }

  // Per-corner shape/finiteness/handedness/unit-length validation -- run
  // BEFORE any collapse attempt, so a single malformed corner fails the
  // whole regeneration closed rather than silently propagating into a
  // "collapsed" value or being excluded from disagreement detection.
  for (let corner = 0; corner < indices.length; corner += 1) {
    const cornerBase = corner * 4;
    if (!isValidCornerTangent(cornerTangents, cornerBase)) {
      const w = cornerTangents[cornerBase + 3];
      return {
        kind: "INVALID_IMPLEMENTATION_OUTPUT",
        reason: `Corner ${String(corner)}'s generated tangent is invalid (xyz must be finite and unit-length, w must be exactly +1 or -1; got w=${String(w)}).`,
      };
    }
  }

  const tangents = new Float32Array(vertexCount * 4);
  const collapsedFlag = new Uint8Array(vertexCount);
  let disagreeingVertexCount = 0;
  let firstDisagreeingVertexIndex = -1;
  // First referencing corner seen per vertex, for exact-agreement
  // comparison against every subsequent referencing corner.
  const firstCornerBaseOfVertex = new Int32Array(vertexCount).fill(-1);

  for (let corner = 0; corner < indices.length; corner += 1) {
    const vertex = indices[corner];
    if (vertex === undefined || !Number.isInteger(vertex) || vertex < 0 || vertex >= vertexCount) {
      return {
        kind: "INVALID_IMPLEMENTATION_OUTPUT",
        reason: `indices[${String(corner)}] = ${String(vertex)} is not a valid index into the ${String(vertexCount)}-vertex domain -- internal invariant violation (the SAME indices used for generation must already have been validated before this call).`,
      };
    }
    const cornerBase = corner * 4;
    const existingFirstBase = firstCornerBaseOfVertex[vertex];
    if (existingFirstBase === undefined || existingFirstBase === -1) {
      firstCornerBaseOfVertex[vertex] = cornerBase;
      tangents[vertex * 4] = cornerTangents[cornerBase] ?? 0;
      tangents[vertex * 4 + 1] = cornerTangents[cornerBase + 1] ?? 0;
      tangents[vertex * 4 + 2] = cornerTangents[cornerBase + 2] ?? 0;
      tangents[vertex * 4 + 3] = cornerTangents[cornerBase + 3] ?? 0;
      collapsedFlag[vertex] = 1;
    } else if (!cornersExactlyAgree(cornerTangents, existingFirstBase, cornerBase)) {
      if (collapsedFlag[vertex] !== 2) {
        // First time this vertex is found to disagree -- count it once.
        collapsedFlag[vertex] = 2;
        disagreeingVertexCount += 1;
        if (firstDisagreeingVertexIndex === -1) {
          firstDisagreeingVertexIndex = vertex;
        }
      }
    }
  }

  if (disagreeingVertexCount > 0) {
    return {
      kind: "VERTEX_DOMAIN_SPLIT_REQUIRED",
      reason: `${String(disagreeingVertexCount)} of ${String(vertexCount)} indexed vertices have corners whose generated tangents do not exactly agree (first at vertex index ${String(firstDisagreeingVertexIndex)}) -- a lossless collapse to the existing indexed vertex domain is not possible. Vertex splitting is out of RSP-6F-D's scope; this is reported, never silently resolved by averaging, picking a corner, discarding, or an undocumented epsilon merge.`,
      metrics: { vertexCount, disagreeingVertexCount, firstDisagreeingVertexIndex },
    };
  }

  // Vertices with zero referencing corners get the documented, explicit,
  // valid placeholder -- never left as an all-zero (invalid: w would be
  // 0, and xyz would be a zero-length, non-unit vector) uninitialized
  // Float32Array slot.
  for (let vertex = 0; vertex < vertexCount; vertex += 1) {
    if (collapsedFlag[vertex] === 0) {
      const [x, y, z, w] = UNREFERENCED_VERTEX_TANGENT_PLACEHOLDER;
      tangents[vertex * 4] = x;
      tangents[vertex * 4 + 1] = y;
      tangents[vertex * 4 + 2] = z;
      tangents[vertex * 4 + 3] = w;
    }
  }

  return { kind: "COLLAPSED", tangents };
}
