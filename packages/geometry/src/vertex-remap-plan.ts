/**
 * RSP-6B prompt §9: the deliberately small, provably-safe topology
 * CLEANUP PLAN -- repeated-index degenerate-triangle removal (independent
 * TRIANGLES mode only) and cascading unreferenced-vertex pruning. This
 * module is FORMAT-NEUTRAL and INDEX-ONLY: it never reads or writes a
 * single attribute VALUE (position, normal, UV, color, custom, ...) --
 * it only reasons about which original triangle/vertex INDICES survive,
 * in a fully deterministic order (ascending numeric index, never Map/Set
 * iteration order).
 *
 * Ownership split (RSP-6B §9's own explicit preferred architecture):
 * packages/geometry (this module) owns the FORMAT-NEUTRAL remap/cleanup
 * POLICY and produces a deterministic remap PLAN; a glTF-specific adapter
 * (packages/intake) is the only place that actually reads every real
 * accessor/attribute and applies this plan's index remap to each one --
 * this module never depends on glTF-Transform and never assumes which
 * vertex-domain streams exist beyond the indices/vertex-count it is
 * given. An adapter that cannot prove every one of its real streams is
 * covered by this remap (RSP-6B §9(B)/§L) must not apply the plan at
 * all -- that provability is the adapter's responsibility, checked in
 * `repair-assessment.ts` via `VertexStreamKnowledge`, never guessed here.
 *
 * Explicitly NOT implemented here (RSP-6B §9A, kept as evidence only,
 * never auto-applied): zero-area/collinear triangles with distinct
 * indices, disconnected islands, duplicate-position vertices, UV-seam/
 * hard-normal-boundary vertex duplication, material-boundary vertices,
 * arbitrary "small shells," non-manifold repair, unknown custom-record
 * repair, or any generalized topology/vertex-welding repair.
 */
import type { GeometryPrimitiveMode } from "./geometry-primitive-mode.ts";
import type { NumericBuffer } from "./primitive-input.ts";

export interface DegenerateTriangleRemovalPlan {
  readonly applicable: true;
  readonly originalTriangleCount: number;
  /** Original (pre-removal) triangle indices, ascending, that are degenerate (repeated vertex index within the triangle) and safe to remove. */
  readonly removedTriangleIndices: readonly number[];
  /** Original triangle indices, ascending, that survive unchanged. */
  readonly survivingTriangleIndices: readonly number[];
}

export interface DegenerateTriangleRemovalNotApplicable {
  readonly applicable: false;
  readonly reason: string;
}

export type DegenerateTriangleRemovalOutcome = DegenerateTriangleRemovalPlan | DegenerateTriangleRemovalNotApplicable;

function isValidTriangleIndex(i: unknown, vertexCount: number): i is number {
  return typeof i === "number" && Number.isInteger(i) && i >= 0 && i < vertexCount;
}

/**
 * RSP-6B §9(A)/J: degenerate-triangle detection is ONLY implemented for
 * independent TRIANGLES mode -- TRIANGLE_STRIP/TRIANGLE_FAN (where
 * consecutive triangles share indices by construction, so the same
 * "i0==i1||i1==i2||i0==i2" test does not mean the same thing) are always
 * reported `applicable: false`, never naively processed with TRIANGLES
 * assumptions (RSP-6B test matrix item J).
 *
 * A triangle with an out-of-range/non-integer index, or whose removal
 * evaluation this function cannot otherwise trust, is never itself
 * "removed" by this function -- invalid-index geometry is a BLOCKING
 * concern handled upstream (`repair-assessment.ts`/RSP-6A eligibility),
 * never silently dropped here to "make cleanup easier."
 */
export function planDegenerateTriangleRemoval(params: {
  readonly mode: GeometryPrimitiveMode;
  readonly indexed: boolean;
  readonly vertexCount: number;
  readonly indices: NumericBuffer | undefined;
}): DegenerateTriangleRemovalOutcome {
  if (params.mode !== "TRIANGLES") {
    return { applicable: false, reason: `primitive mode ${params.mode} is not independent TRIANGLES mode; degenerate-triangle removal is not implemented for it (RSP-6B §9A/J).` };
  }
  const indexCount = params.indices !== undefined ? params.indices.length : 0;
  const n = params.indexed ? indexCount : params.vertexCount;
  const triangleCount = Math.floor(n / 3);
  if (triangleCount === 0) {
    return { applicable: true, originalTriangleCount: 0, removedTriangleIndices: [], survivingTriangleIndices: [] };
  }
  const at = (i: number): number => (params.indexed && params.indices !== undefined ? (params.indices[i] as number) : i);

  const removed: number[] = [];
  const surviving: number[] = [];
  for (let t = 0; t < triangleCount; t++) {
    const ia = at(t * 3);
    const ib = at(t * 3 + 1);
    const ic = at(t * 3 + 2);
    const validIndices =
      isValidTriangleIndex(ia, params.vertexCount) &&
      isValidTriangleIndex(ib, params.vertexCount) &&
      isValidTriangleIndex(ic, params.vertexCount);
    if (!validIndices) {
      // Invalid-index triangles are neither removed nor counted as safe
      // survivors by this pure planner -- the caller (repair-assessment.ts)
      // must have already gated on `invalidIndexTriangleCount === 0` before
      // ever invoking this function for real application (RSP-6B §H).
      surviving.push(t);
      continue;
    }
    if (ia === ib || ib === ic || ia === ic) {
      removed.push(t);
    } else {
      surviving.push(t);
    }
  }
  return { applicable: true, originalTriangleCount: triangleCount, removedTriangleIndices: removed, survivingTriangleIndices: surviving };
}

export interface VertexRemapPlan {
  readonly originalVertexCount: number;
  /** Ascending original vertex indices that survive (are referenced by at least one surviving triangle). */
  readonly survivingOriginalVertexIndices: readonly number[];
  /** `survivingOriginalVertexIndices[i]` maps to new index `i` -- exposed both ways for convenience. */
  readonly newIndexOfOriginal: ReadonlyMap<number, number>;
  /** The surviving triangles' vertex indices, flattened, already re-expressed in NEW vertex-index space, in original triangle order. */
  readonly remappedTriangleIndices: readonly number[];
}

/**
 * RSP-6B §9(B)/§9(C)/K: builds the unreferenced-vertex-prune plan from a
 * (possibly already degenerate-triangle-cleaned) flat triangle index
 * list. Purely index arithmetic -- no attribute values are read or
 * written. Deterministic: iterates triangles/vertices in ascending
 * numeric order only.
 */
export function planUnreferencedVertexPrune(params: {
  readonly originalVertexCount: number;
  /** Flattened original-index-space triangle list (3 indices per triangle) of the triangles that will actually survive in the output -- typically `survivingTriangleIndices` from {@link planDegenerateTriangleRemoval}, already expanded to raw indices by the caller. */
  readonly survivingTriangleVertexIndicesFlat: readonly number[];
}): VertexRemapPlan {
  const referenced = new Uint8Array(params.originalVertexCount);
  for (const i of params.survivingTriangleVertexIndicesFlat) {
    if (Number.isInteger(i) && i >= 0 && i < params.originalVertexCount) {
      referenced[i] = 1;
    }
  }
  const survivingOriginalVertexIndices: number[] = [];
  const newIndexOfOriginal = new Map<number, number>();
  for (let original = 0; original < params.originalVertexCount; original++) {
    if (referenced[original] === 1) {
      newIndexOfOriginal.set(original, survivingOriginalVertexIndices.length);
      survivingOriginalVertexIndices.push(original);
    }
  }
  const remappedTriangleIndices = params.survivingTriangleVertexIndicesFlat.map((original) => {
    const mapped = newIndexOfOriginal.get(original);
    // Every index in `survivingTriangleVertexIndicesFlat` was, by
    // construction, marked referenced above, so `mapped` is always
    // defined here; the fallback is unreachable defensive code, never a
    // silent data-loss path.
    return mapped ?? original;
  });
  return {
    originalVertexCount: params.originalVertexCount,
    survivingOriginalVertexIndices,
    newIndexOfOriginal,
    remappedTriangleIndices,
  };
}

/** Expands `planDegenerateTriangleRemoval`'s surviving triangle indices back into a flat original-vertex-index list, using the same `at()` index lookup rule (indexed vs. non-indexed). */
export function expandSurvivingTriangleIndicesToFlatVertexIndices(params: {
  readonly indexed: boolean;
  readonly indices: NumericBuffer | undefined;
  readonly survivingTriangleIndices: readonly number[];
}): readonly number[] {
  const at = (i: number): number => (params.indexed && params.indices !== undefined ? (params.indices[i] as number) : i);
  const flat: number[] = [];
  for (const t of params.survivingTriangleIndices) {
    flat.push(at(t * 3), at(t * 3 + 1), at(t * 3 + 2));
  }
  return flat;
}
