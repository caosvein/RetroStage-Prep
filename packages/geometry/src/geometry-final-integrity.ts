/**
 * RSP-6F-C: final-geometry DEGENERACY evidence -- closes the gap RSP-6F-A/
 * RSP-6F-B/RSP-6E left open: "the candidate's indices survived" was never
 * proof that "the candidate's actual final geometry survived". A triangle
 * can remain triangle-index-valid (three distinct indices, no repeat) and
 * an edge can remain topologically present in `candidateIndices`, while
 * the ACTUAL FINAL positions those indices reference (Stage-40 Geometry
 * Precision quantization, when requested) collapse them into a
 * zero-length edge or a zero-area (possibly exactly-collinear) triangle.
 *
 * This module is deliberately separate from `geometry-preservation-
 * evaluation.ts`'s own silhouette/thin-part/boundary-retention evidence
 * (RSP-6F-C §44 "a small new pure geometry module is acceptable if
 * separation is cleaner") -- it needs no reference view, no rasterizer,
 * no protected-edge proof; it is a direct, bounded, deterministic
 * comparison of the SAME candidate topology (`candidateIndices`) read
 * against two different position buffers: the pre-Stage-40 (prepared)
 * domain and the final (Stage-40-quantized-when-requested, otherwise
 * identical to prepared) domain.
 *
 * EXACT COLLAPSE, NOT AN EPSILON (RSP-6F-C §13): a collapsed edge is
 * `position[a] === position[b]` component-wise, using the exact same
 * bit-stable Float32 equality `exactPositionKey` already applies
 * elsewhere in this package (RSP-6E's own "no hidden floating epsilon"
 * discipline, reused rather than redefined -- RSP-6F-C §23 "do not
 * re-detect protected edges" extends naturally to "do not redefine exact
 * position equality either"). A zero-area triangle is one whose final
 * three positions' cross-product area vector is EXACTLY the zero vector
 * -- computed directly from the same finite values the evaluation
 * already assumes (RSP-6F-C §15: a successful Stage-40 position buffer
 * was already proactively validated as finite by
 * `findCandidatePositionsInvalidity`, before this module ever runs), so
 * no NaN/Infinity-based metric is possible here.
 *
 * INTRODUCED VS. PRE-EXISTING (RSP-6F-C §12/§27/§28): for the SAME
 * `candidateIndices`, this module measures degeneracy against BOTH the
 * pre-Stage-40 (`preStage40Positions`, i.e. the prepared vertex domain --
 * RSP-6F-C §12 "the current simplification architecture is index/
 * topology-changing while preserving the prepared vertex-position
 * domain") and the final (`finalPositions`) position buffers, and reports
 * the difference as "introduced" -- Geometry Precision (or any future
 * Stage-40 policy) is never blamed for degeneracy the Stage-30 topology
 * candidate already had. When Geometry Precision was not requested, or a
 * real NONE-policy candidate leaves positions geometrically unchanged,
 * the caller passes the SAME buffer as both parameters (mirroring
 * `evaluateGeometryCandidatePreservation`'s own `candidatePositions ??
 * preparedPositions` fallback for the raster path) -- `introduced` is
 * then trivially zero for every triangle/edge, by construction, with no
 * special-casing required here (RSP-6F-C §10/§28 "must not fabricate
 * damage").
 *
 * INDEX DEGENERACY IS A DIFFERENT CATEGORY (RSP-6F-C §14): a
 * repeated-index triangle (e.g. `[4, 4, 7]`) is index-topology
 * degeneracy that existing topology validation already owns; this module
 * neither specially excludes nor specially double-counts it -- a
 * repeated-index triangle is geometrically zero-area under ANY position
 * buffer (two of its three vertex reads are always identical), so it
 * contributes identically to `preStage40ZeroAreaTriangleCount` and
 * `finalZeroAreaTriangleCount` and therefore never appears as
 * "introduced" merely because of its own pre-existing index shape.
 * Likewise a degenerate `a === b` edge candidate (from such a triangle)
 * is never emitted as an edge at all -- mirrors
 * `geometry-preservation-boundaries.ts`'s own `collectUndirectedEdges`
 * `a === b` skip exactly, the SAME undirected-edge vocabulary, never a
 * second, independently-defined edge set.
 *
 * RESOURCE BOUNDING (RSP-6F-C §16/§17): reuses the EXISTING
 * `GeometryPreservationResourceBudget.maxInputTriangleCount` (the same
 * field `evaluateGeometryCandidatePreservation` already checks
 * `preparedIndices`' own triangle count against) to bound
 * `candidateIndices`' own triangle count BEFORE any triangle/edge map is
 * built -- a cheap division/comparison, checked first. Reuses the
 * existing `GeometryPreservationResourceBudget.maxReportedMissingEdgeLocations`
 * to bound BOTH the introduced-zero-area-triangle and the
 * introduced-collapsed-edge location lists (RSP-6F-C §16 "reuse an
 * existing semantically-correct... budget if possible... do not
 * duplicate an existing bound under another name" -- both lists are the
 * same underlying resource concern, "how many bounded representative
 * location entries may this evaluation allocate/serialize", that field
 * already governs for the pre-existing boundary-retention evidence). The
 * TRUE counts (`introducedZeroAreaTriangleCount`/
 * `introducedCollapsedEdgeCount`) are always the real, complete counts --
 * only the location lists are capped (RSP-6F-C §18, mirrors
 * `GeometryPreservationBoundaryRetentionEvidence.missingEdgeLocations`'s
 * own doc comment exactly).
 *
 * DETERMINISM (RSP-6F-C §18/§29 DGN8): triangle locations are emitted in
 * ascending `candidateIndices` triangle-ordinal order; edge locations use
 * the same canonical `{vertexIndexA <= vertexIndexB}` ordering and
 * ascending sort `geometry-preservation-boundaries.ts` already
 * establishes -- never incidental `Map`/`Set` iteration order.
 *
 * OUT-OF-RANGE INDEX SAFETY: `candidateIndices` is only ever guaranteed
 * in-bounds against `finalPositions` when the caller supplied a real
 * `candidatePositions` buffer (proactively checked by
 * `findCandidatePositionsInvalidity` before this module ever runs).
 * There is no equivalent PRE-EXISTING guarantee that `candidateIndices`
 * is in-bounds against `preStage40Positions` (the legacy raster path
 * tolerates this by silently skipping an out-of-range triangle read --
 * see `rasterizeSilhouetteMask`'s own `readVertex`). This module mirrors
 * that same graceful-skip discipline, deliberately never throwing and
 * never turning an out-of-range index into a whole-evaluation
 * `INVALID_REQUEST` (which could regress an existing caller's
 * intentionally out-of-range test fixture for the untouched raster
 * path) -- a triangle/edge whose indices are out of range for a given
 * position buffer simply does not contribute to that buffer's own
 * measured count for that triangle/edge.
 */
import { exactPositionKey } from "./geometry-preservation-boundaries.ts";
import type { AnalyzedEvidence } from "./analysis-completeness.ts";
import { measured, skippedResourceLimit } from "./analysis-completeness.ts";
import type { GeometryPreservationMissingEdgeLocation } from "./geometry-preservation-types.ts";
import type { NumericBuffer } from "./primitive-input.ts";

/** RSP-6F-C §18/§29 DGN3: a bounded, deterministic location for one triangle newly found to be exactly zero-area in the final candidate geometry -- geometry evidence only, never an inferred semantic label. */
export interface GeometryFinalIntegrityTriangleLocation {
  /** Ascending ordinal position of this triangle within `candidateIndices` (triangle 0 = indices[0..2], triangle 1 = indices[3..5], ...). */
  readonly triangleOrdinal: number;
}

/** RSP-6F-C §11: the real, measured final-geometry degeneracy evidence for one candidate. */
export interface GeometryFinalIntegrityMeasurement {
  readonly candidateTriangleCount: number;
  readonly preStage40ZeroAreaTriangleCount: number;
  readonly finalZeroAreaTriangleCount: number;
  readonly introducedZeroAreaTriangleCount: number;
  /** Bounded (RSP-6F-C §16/§18) -- the count above is always the true total; only this location list is capped. */
  readonly introducedZeroAreaTriangleLocations: readonly GeometryFinalIntegrityTriangleLocation[];
  readonly preStage40CollapsedEdgeCount: number;
  readonly finalCollapsedEdgeCount: number;
  readonly introducedCollapsedEdgeCount: number;
  /** Bounded (RSP-6F-C §16/§18), same discipline. Reuses the existing `GeometryPreservationMissingEdgeLocation` shape -- never a second, near-duplicate edge-location type. */
  readonly introducedCollapsedEdgeLocations: readonly GeometryPreservationMissingEdgeLocation[];
}

function readComponent(positions: NumericBuffer, vertexIndex: number, axis: 0 | 1 | 2): number {
  const value = positions[vertexIndex * 3 + axis];
  if (value === undefined) {
    throw new Error(`geometry-final-integrity: internal invariant violation -- vertexIndex ${String(vertexIndex)} axis ${String(axis)} is out of bounds for a buffer this module already bounds-checked.`);
  }
  return value;
}

/**
 * RSP-6F-C §13: EXACT zero-area detection -- the cross-product area
 * vector of the triangle's two edge vectors (from vertex `i0`) must be
 * the exact zero vector. This detects a repeated-index triangle (two
 * reads are identical, so both edge vectors -- or the cross product
 * itself -- come out exactly zero) AND three genuinely distinct indices
 * whose final positions are exactly collinear (RSP-6F-C §13 "This also
 * detects three distinct but collinear final points even if no two
 * endpoint positions are identical"), with no epsilon anywhere. Callers
 * must have already bounds-checked `i0`/`i1`/`i2` against `positions`'
 * own vertex count.
 */
function triangleIsExactlyZeroArea(positions: NumericBuffer, i0: number, i1: number, i2: number): boolean {
  const p0x = readComponent(positions, i0, 0);
  const p0y = readComponent(positions, i0, 1);
  const p0z = readComponent(positions, i0, 2);
  const p1x = readComponent(positions, i1, 0);
  const p1y = readComponent(positions, i1, 1);
  const p1z = readComponent(positions, i1, 2);
  const p2x = readComponent(positions, i2, 0);
  const p2y = readComponent(positions, i2, 1);
  const p2z = readComponent(positions, i2, 2);

  const e1x = p1x - p0x;
  const e1y = p1y - p0y;
  const e1z = p1z - p0z;
  const e2x = p2x - p0x;
  const e2y = p2y - p0y;
  const e2z = p2z - p0z;

  const crossX = e1y * e2z - e1z * e2y;
  const crossY = e1z * e2x - e1x * e2z;
  const crossZ = e1x * e2y - e1y * e2x;
  return crossX === 0 && crossY === 0 && crossZ === 0;
}

interface CanonicalEdge {
  readonly vertexIndexA: number;
  readonly vertexIndexB: number;
}

/** Every undirected edge of every triangle in `candidateIndices`, deduplicated -- mirrors `geometry-preservation-boundaries.ts`'s own `collectUndirectedEdges` exactly (same `a === b` self-loop skip, same canonical `{min, max}` ordering), deliberately reimplemented locally rather than imported since that function is not exported (RSP-6F-C §23's "do not re-detect protected edges" concerns PROTECTED edges specifically; this is the unrelated, pre-existing, unprotected candidate-topology edge set every triangle already implies). */
function collectCandidateUndirectedEdges(candidateIndices: NumericBuffer, triangleCount: number): readonly CanonicalEdge[] {
  const edges = new Map<string, CanonicalEdge>();
  for (let t = 0; t < triangleCount; t += 1) {
    const i0 = candidateIndices[t * 3];
    const i1 = candidateIndices[t * 3 + 1];
    const i2 = candidateIndices[t * 3 + 2];
    if (i0 === undefined || i1 === undefined || i2 === undefined) {
      continue;
    }
    for (const [a, b] of [
      [i0, i1],
      [i1, i2],
      [i2, i0],
    ] as const) {
      if (a === b) {
        continue;
      }
      const vertexIndexA = Math.min(a, b);
      const vertexIndexB = Math.max(a, b);
      const key = `${String(vertexIndexA)}:${String(vertexIndexB)}`;
      if (!edges.has(key)) {
        edges.set(key, { vertexIndexA, vertexIndexB });
      }
    }
  }
  return Array.from(edges.values()).sort((a, b) => (a.vertexIndexA !== b.vertexIndexA ? a.vertexIndexA - b.vertexIndexA : a.vertexIndexB - b.vertexIndexB));
}

/**
 * RSP-6F-C §11/§16/§17: the real, bounded, deterministic top-level
 * degeneracy comparison. `maxInputTriangleCount`/`maxReportedLocations`
 * are the caller's OWN `resourceBudget.maxInputTriangleCount`/
 * `resourceBudget.maxReportedMissingEdgeLocations` fields -- this
 * function defines no resource-budget contract of its own (RSP-6F-C
 * §16 "reuse... do not duplicate an existing bound under another
 * name").
 */
export function computeFinalGeometryDegeneracy(
  candidateIndices: NumericBuffer,
  preStage40Positions: NumericBuffer,
  finalPositions: NumericBuffer,
  maxInputTriangleCount: number,
  maxReportedLocations: number,
): AnalyzedEvidence<GeometryFinalIntegrityMeasurement> {
  // --- RSP-6F-C §17: cheap bound check BEFORE any triangle/edge map is
  // built. ---
  const triangleCount = Math.floor(candidateIndices.length / 3);
  if (triangleCount > maxInputTriangleCount) {
    return skippedResourceLimit(
      `final-geometry degeneracy analysis would need to scan ${String(triangleCount)} candidate triangle(s), exceeding the supplied resourceBudget.maxInputTriangleCount (${String(maxInputTriangleCount)}) -- rejected before any triangle/edge map was constructed (RSP-6F-C §16/§17).`,
    );
  }

  const preVertexCount = Math.floor(preStage40Positions.length / 3);
  const finalVertexCount = Math.floor(finalPositions.length / 3);

  function inRange(index: number, vertexCount: number): boolean {
    return Number.isInteger(index) && index >= 0 && index < vertexCount;
  }

  // --- Triangle (zero-area) pass. ---
  let preStage40ZeroAreaTriangleCount = 0;
  let finalZeroAreaTriangleCount = 0;
  let introducedZeroAreaTriangleCount = 0;
  const introducedZeroAreaTriangleLocations: GeometryFinalIntegrityTriangleLocation[] = [];

  for (let t = 0; t < triangleCount; t += 1) {
    const i0 = candidateIndices[t * 3];
    const i1 = candidateIndices[t * 3 + 1];
    const i2 = candidateIndices[t * 3 + 2];
    if (i0 === undefined || i1 === undefined || i2 === undefined) {
      continue;
    }
    const preOk = inRange(i0, preVertexCount) && inRange(i1, preVertexCount) && inRange(i2, preVertexCount);
    const finalOk = inRange(i0, finalVertexCount) && inRange(i1, finalVertexCount) && inRange(i2, finalVertexCount);

    let wasZeroPreStage40 = false;
    if (preOk) {
      wasZeroPreStage40 = triangleIsExactlyZeroArea(preStage40Positions, i0, i1, i2);
      if (wasZeroPreStage40) {
        preStage40ZeroAreaTriangleCount += 1;
      }
    }
    let isZeroFinal = false;
    if (finalOk) {
      isZeroFinal = triangleIsExactlyZeroArea(finalPositions, i0, i1, i2);
      if (isZeroFinal) {
        finalZeroAreaTriangleCount += 1;
      }
    }
    if (preOk && finalOk && !wasZeroPreStage40 && isZeroFinal) {
      introducedZeroAreaTriangleCount += 1;
      if (introducedZeroAreaTriangleLocations.length < maxReportedLocations) {
        introducedZeroAreaTriangleLocations.push({ triangleOrdinal: t });
      }
    }
  }

  // --- Edge (collapsed) pass. ---
  const candidateEdges = collectCandidateUndirectedEdges(candidateIndices, triangleCount);
  let preStage40CollapsedEdgeCount = 0;
  let finalCollapsedEdgeCount = 0;
  let introducedCollapsedEdgeCount = 0;
  const introducedCollapsedEdgeLocations: GeometryPreservationMissingEdgeLocation[] = [];

  for (const edge of candidateEdges) {
    const preOk = inRange(edge.vertexIndexA, preVertexCount) && inRange(edge.vertexIndexB, preVertexCount);
    const finalOk = inRange(edge.vertexIndexA, finalVertexCount) && inRange(edge.vertexIndexB, finalVertexCount);

    let wasCollapsedPreStage40 = false;
    if (preOk) {
      wasCollapsedPreStage40 = exactPositionKey(preStage40Positions, edge.vertexIndexA) === exactPositionKey(preStage40Positions, edge.vertexIndexB);
      if (wasCollapsedPreStage40) {
        preStage40CollapsedEdgeCount += 1;
      }
    }
    let isCollapsedFinal = false;
    if (finalOk) {
      isCollapsedFinal = exactPositionKey(finalPositions, edge.vertexIndexA) === exactPositionKey(finalPositions, edge.vertexIndexB);
      if (isCollapsedFinal) {
        finalCollapsedEdgeCount += 1;
      }
    }
    if (preOk && finalOk && !wasCollapsedPreStage40 && isCollapsedFinal) {
      introducedCollapsedEdgeCount += 1;
      if (introducedCollapsedEdgeLocations.length < maxReportedLocations) {
        introducedCollapsedEdgeLocations.push({ vertexIndexA: edge.vertexIndexA, vertexIndexB: edge.vertexIndexB });
      }
    }
  }

  return measured({
    candidateTriangleCount: triangleCount,
    preStage40ZeroAreaTriangleCount,
    finalZeroAreaTriangleCount,
    introducedZeroAreaTriangleCount,
    introducedZeroAreaTriangleLocations,
    preStage40CollapsedEdgeCount,
    finalCollapsedEdgeCount,
    introducedCollapsedEdgeCount,
    introducedCollapsedEdgeLocations,
  });
}
