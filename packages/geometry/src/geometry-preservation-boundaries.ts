/**
 * RSP-6E §13/§14/§15: bounded edge-topology construction, REAL structural
 * UV-seam evidence (never "has TEXCOORD_0 == seams preserved"), and the
 * shared boundary-retention measurement reused by BOTH the UV-seam and
 * proven-material-boundary evidence categories (RSP-6E §15 "for every
 * source protected edge category").
 *
 * OWNERSHIP BOUNDARY (RSP-6E §14): this module knows nothing about a
 * glTF `Primitive`/`Material` -- material-boundary PROOF (target-
 * primitive-border-edge + geometrically-matching-sibling-primitive-
 * border-edge + different-material-identity all agreeing) is the format-
 * aware intake adapter's own responsibility; this module only MEASURES
 * retention of an already-proven, caller-supplied edge list, using the
 * exact same function it uses for UV-seam edges.
 *
 * EXACT POSITION EQUALITY (RSP-6E §13): "Do NOT use a hidden floating
 * epsilon to decide vertex equality -- prefer exact source-representation
 * equality (a bit-stable exact position key for Float32 data is
 * acceptable)." `exactPositionKey` below reads each coordinate's exact
 * IEEE-754 single-precision bit pattern (Float32 store first, so a
 * caller-supplied `Float64`/plain-`number[]` input that merely WIDENS an
 * already-Float32-precision value round-trips to the same key as a
 * genuine `Float32Array` would, with an explicit `-0`-to-`+0`
 * canonicalization step -- CORR1 item A3 -- since those are two distinct
 * IEEE-754 bit patterns representing the same geometric location) --
 * never a tolerance/epsilon comparison.
 */
import type { AnalyzedEvidence } from "./analysis-completeness.ts";
import { measured, notApplicable, skippedResourceLimit, unavailable } from "./analysis-completeness.ts";
import type { NumericBuffer } from "./primitive-input.ts";
import type {
  GeometryPreservationAttributeChannel,
  GeometryPreservationBoundaryRetentionEvidence,
  GeometryPreservationMaterialBoundaryInput,
  GeometryPreservationMissingEdgeLocation,
  GeometryPreservationProtectedEdge,
  GeometryPreservationProtectedEdgeCategory,
  GeometryPreservationUvSeamInput,
} from "./geometry-preservation-types.ts";

const FLOAT32_SCRATCH = new Float32Array(1);
const INT32_SCRATCH_VIEW = new Int32Array(FLOAT32_SCRATCH.buffer);

/**
 * RSP-6E §13: the exact, bit-stable Float32 key for one coordinate.
 *
 * CORR1 item A3 (confirmed defect, now fixed): `+0` and `-0` do NOT share
 * an IEEE-754 single-precision bit pattern -- `+0` is `0x00000000` and
 * `-0` is `0x80000000`, and `Math.fround` does not normalize between
 * them (`Math.fround(-0) === -0`). An earlier version of this function's
 * doc comment incorrectly claimed they "intentionally collide... via
 * Math.fround"; they did not, in either the comment's reasoning or the
 * code's actual behavior. Geometrically, `+0` and `-0` on a position
 * component ARE the same location, so this function now explicitly
 * canonicalizes any value that rounds to Float32 `-0` (including a
 * literal `-0` input AND a tiny negative double that underflows to `-0`
 * once stored at Float32 precision) to `+0` before deriving the bit
 * pattern, via `Object.is` (the only correct way to detect `-0`, since
 * `-0 === 0` is `true` and would silently defeat a naive check).
 *
 * `NaN` inputs collide on whatever single NaN bit pattern the Float32
 * store normalizes to, which is acceptable because a NaN coordinate is
 * already invalid geometry the caller-side validation (RSP-6C's own
 * finite-number checks) is expected to have rejected before this module
 * ever runs.
 */
function exactFloat32Component(value: number): number {
  FLOAT32_SCRATCH[0] = value;
  if (Object.is(FLOAT32_SCRATCH[0], -0)) {
    FLOAT32_SCRATCH[0] = 0;
  }
  const bits = INT32_SCRATCH_VIEW[0];
  if (bits === undefined) {
    throw new Error("geometry-preservation-boundaries: internal invariant violation -- Int32Array scratch view produced undefined.");
  }
  return bits;
}

/** RSP-6E §13: the exact position key for vertex `vertexIndex`'s xyz triple in `positions` (flattened vec3, stride 3). */
export function exactPositionKey(positions: NumericBuffer, vertexIndex: number): string {
  const base = vertexIndex * 3;
  const x = positions[base];
  const y = positions[base + 1];
  const z = positions[base + 2];
  if (x === undefined || y === undefined || z === undefined) {
    throw new Error(`geometry-preservation-boundaries: exactPositionKey vertexIndex ${String(vertexIndex)} is out of bounds for the supplied positions buffer.`);
  }
  return `${String(exactFloat32Component(x))}|${String(exactFloat32Component(y))}|${String(exactFloat32Component(z))}`;
}

/** RSP-6E §37: a stable, deterministic undirected-edge key -- always the SMALLER index first, so `{3,7}` and `{7,3}` produce the identical key. */
export function undirectedEdgeKey(vertexIndexA: number, vertexIndexB: number): string {
  const a = Math.min(vertexIndexA, vertexIndexB);
  const b = Math.max(vertexIndexA, vertexIndexB);
  return `${String(a)}:${String(b)}`;
}

/** RSP-6E §37: canonical `{vertexIndexA, vertexIndexB}` ordering -- `vertexIndexA <= vertexIndexB` always, matching `undirectedEdgeKey`'s own ordering. */
function canonicalEdge(vertexIndexA: number, vertexIndexB: number): GeometryPreservationProtectedEdge {
  return vertexIndexA <= vertexIndexB
    ? { vertexIndexA, vertexIndexB }
    : { vertexIndexA: vertexIndexB, vertexIndexB: vertexIndexA };
}

function readIndex(indices: NumericBuffer, i: number): number {
  const value = indices[i];
  if (value === undefined) {
    throw new Error(`geometry-preservation-boundaries: index ${String(i)} is out of bounds for the supplied index buffer.`);
  }
  return value;
}

/** Every undirected edge of every triangle in `indices` (a candidate/prepared index buffer, stride 3), deduplicated by `undirectedEdgeKey`. */
function collectUndirectedEdges(indices: NumericBuffer): Map<string, GeometryPreservationProtectedEdge> {
  const edges = new Map<string, GeometryPreservationProtectedEdge>();
  const triangleCount = Math.floor(indices.length / 3);
  for (let t = 0; t < triangleCount; t += 1) {
    const i0 = readIndex(indices, t * 3);
    const i1 = readIndex(indices, t * 3 + 1);
    const i2 = readIndex(indices, t * 3 + 2);
    for (const [a, b] of [
      [i0, i1],
      [i1, i2],
      [i2, i0],
    ] as const) {
      if (a === b) {
        continue;
      }
      const key = undirectedEdgeKey(a, b);
      if (!edges.has(key)) {
        edges.set(key, canonicalEdge(a, b));
      }
    }
  }
  return edges;
}

export type UvSeamDetectionOutcome =
  | { readonly kind: "DETECTED"; readonly edges: readonly GeometryPreservationProtectedEdge[] }
  | { readonly kind: "INVALID_CHANNEL"; readonly reason: string }
  | { readonly kind: "RESOURCE_LIMIT"; readonly reason: string };

/**
 * RSP-6E §13: real structural UV-seam detection. For every undirected
 * mesh edge, groups edges by their two endpoints' EXACT position keys
 * (order-independent). When more than one DISTINCT index-space edge
 * shares the same position-pair (the mesh was authored with duplicated
 * vertices along this geometric edge -- the standard glTF UV-seam
 * representation), and the UV values at the position-matched endpoints
 * differ between any two such index-space edges, every one of those
 * index-space edges is classified as UV-seam-protected (RSP-6E §13 "where
 * UV data is available detect duplicated geometric edge positions
 * represented by distinct vertex/index identities with different UV
 * endpoint values").
 *
 * `maxProtectedEdgeCount` (RSP-6E §15/§24) is enforced WHILE accumulating
 * -- this function never builds an unbounded edge list first and checks
 * the budget only afterward.
 */
export function detectUvSeamProtectedEdges(
  preparedPositions: NumericBuffer,
  preparedIndices: NumericBuffer,
  uvChannel: GeometryPreservationAttributeChannel,
  maxProtectedEdgeCount: number,
  maxEdgeRecordsForPreservationAnalysis: number,
): UvSeamDetectionOutcome {
  if (uvChannel.componentCount !== 2) {
    return {
      kind: "INVALID_CHANNEL",
      reason: `UV channel "${uvChannel.semantic}" has componentCount ${String(uvChannel.componentCount)}; RSP-6E UV-seam detection requires a VEC2 (componentCount 2) TEXCOORD channel.`,
    };
  }
  const vertexCount = preparedPositions.length / 3;
  if (uvChannel.values.length !== vertexCount * 2) {
    return {
      kind: "INVALID_CHANNEL",
      reason: `UV channel "${uvChannel.semantic}" has ${String(uvChannel.values.length)} values; expected ${String(vertexCount * 2)} (vertexCount * 2) over the same prepared vertex domain.`,
    };
  }

  // CORR1 item 13: bound the O(triangleCount) directed edge-record work
  // BEFORE building the (potentially large) position-pair grouping map --
  // a single cheap multiplication, checked up front, rather than
  // inspecting a silently truncated partial scan. Each triangle
  // contributes exactly 3 directed edge-records to that map.
  const triangleCountForBound = Math.floor(preparedIndices.length / 3);
  const projectedEdgeRecordCount = triangleCountForBound * 3;
  if (projectedEdgeRecordCount > maxEdgeRecordsForPreservationAnalysis) {
    return {
      kind: "RESOURCE_LIMIT",
      reason: `UV-seam detection would need to accumulate ${String(projectedEdgeRecordCount)} directed edge-records (triangleCount ${String(triangleCountForBound)} * 3), exceeding the supplied maxEdgeRecordsForPreservationAnalysis (${String(maxEdgeRecordsForPreservationAnalysis)}) -- rejected before the position-pair grouping map was ever constructed (RSP-6E §13/§24, CORR1 item 13).`,
    };
  }

  function uvOf(vertexIndex: number): readonly [number, number] {
    const u = uvChannel.values[vertexIndex * 2];
    const v = uvChannel.values[vertexIndex * 2 + 1];
    if (u === undefined || v === undefined || !Number.isFinite(u) || !Number.isFinite(v)) {
      throw new Error(`geometry-preservation-boundaries: UV channel "${uvChannel.semantic}" vertexIndex ${String(vertexIndex)} is missing or non-finite.`);
    }
    return [u, v];
  }

  // Group every index-space edge by its position-pair key.
  const positionPairToEdges = new Map<string, GeometryPreservationProtectedEdge[]>();
  const triangleCount = Math.floor(preparedIndices.length / 3);
  for (let t = 0; t < triangleCount; t += 1) {
    const i0 = readIndex(preparedIndices, t * 3);
    const i1 = readIndex(preparedIndices, t * 3 + 1);
    const i2 = readIndex(preparedIndices, t * 3 + 2);
    for (const [a, b] of [
      [i0, i1],
      [i1, i2],
      [i2, i0],
    ] as const) {
      if (a === b) {
        continue;
      }
      const posKeyA = exactPositionKey(preparedPositions, a);
      const posKeyB = exactPositionKey(preparedPositions, b);
      const pairKey = posKeyA < posKeyB ? `${posKeyA}~${posKeyB}` : `${posKeyB}~${posKeyA}`;
      const edge = canonicalEdge(a, b);
      const bucket = positionPairToEdges.get(pairKey);
      if (bucket === undefined) {
        positionPairToEdges.set(pairKey, [edge]);
        continue;
      }
      const alreadyPresent = bucket.some((existing) => existing.vertexIndexA === edge.vertexIndexA && existing.vertexIndexB === edge.vertexIndexB);
      if (!alreadyPresent) {
        bucket.push(edge);
      }
    }
  }

  const seamEdgeKeys = new Set<string>();
  const seamEdges: GeometryPreservationProtectedEdge[] = [];

  function pushSeamEdge(edge: GeometryPreservationProtectedEdge): boolean {
    const key = undirectedEdgeKey(edge.vertexIndexA, edge.vertexIndexB);
    if (seamEdgeKeys.has(key)) {
      return true;
    }
    if (seamEdges.length >= maxProtectedEdgeCount) {
      return false;
    }
    seamEdgeKeys.add(key);
    seamEdges.push(edge);
    return true;
  }

  for (const bucket of positionPairToEdges.values()) {
    if (bucket.length < 2) {
      continue;
    }
    // Compare every pair of distinct index-space edges sharing this
    // position-pair; if their position-matched endpoints carry different
    // UV values, every edge in the offending pair is seam-protected.
    for (let i = 0; i < bucket.length; i += 1) {
      for (let j = i + 1; j < bucket.length; j += 1) {
        const edge1 = bucket[i];
        const edge2 = bucket[j];
        if (edge1 === undefined || edge2 === undefined) {
          continue;
        }
        // Determine endpoint correspondence by matching exact position
        // keys (not index order): edge1's A may correspond to edge2's A
        // or edge2's B.
        const edge1AKey = exactPositionKey(preparedPositions, edge1.vertexIndexA);
        const edge2AKey = exactPositionKey(preparedPositions, edge2.vertexIndexA);
        const aCorrespondsToA = edge1AKey === edge2AKey;
        const [edge2CorrespondingA, edge2CorrespondingB] = aCorrespondsToA
          ? [edge2.vertexIndexA, edge2.vertexIndexB]
          : [edge2.vertexIndexB, edge2.vertexIndexA];

        const [u1a, v1a] = uvOf(edge1.vertexIndexA);
        const [u1b, v1b] = uvOf(edge1.vertexIndexB);
        const [u2a, v2a] = uvOf(edge2CorrespondingA);
        const [u2b, v2b] = uvOf(edge2CorrespondingB);

        const uvDiffers = u1a !== u2a || v1a !== v2a || u1b !== u2b || v1b !== v2b;
        if (uvDiffers) {
          if (!pushSeamEdge(edge1) || !pushSeamEdge(edge2)) {
            return {
              kind: "RESOURCE_LIMIT",
              reason: `UV-seam detection exceeded the supplied maxProtectedEdgeCount (${String(maxProtectedEdgeCount)}) while scanning (RSP-6E §15/§24) -- rejected rather than silently truncated.`,
            };
          }
        }
      }
    }
  }

  // RSP-6E §37: deterministic order -- stable edge-key (vertex-index)
  // ascending order, never incidental Map iteration order.
  seamEdges.sort((a, b) => (a.vertexIndexA !== b.vertexIndexA ? a.vertexIndexA - b.vertexIndexA : a.vertexIndexB - b.vertexIndexB));

  return { kind: "DETECTED", edges: seamEdges };
}

/**
 * RSP-6E §15: shared boundary-retention measurement, reused for BOTH the
 * UV-seam and proven-material-boundary evidence categories. A protected
 * source edge counts as "retained" only when the exact same undirected
 * index-space edge is still present in `candidateIndices`' own topology
 * (RSP-6E §15 "not 'preserved' merely because both vertices still
 * exist").
 */
export function measureBoundaryRetention(
  category: GeometryPreservationProtectedEdgeCategory,
  protectedEdges: readonly GeometryPreservationProtectedEdge[],
  candidateIndices: NumericBuffer,
  maxMissingLocationsToReport: number,
  /**
   * RSP-6F-C §21/§22: the OPTIONAL final (Stage-40-quantized-when-
   * requested) position buffer -- `undefined` is the byte-for-byte
   * pre-RSP-6F-C legacy path (every existing call site, including every
   * pre-existing test calling this exported function directly, is
   * unaffected: the two new fields below are simply `0`/`[]`). When
   * supplied, every edge already counted as topologically RETAINED above
   * is additionally checked for exact final-position coincidence
   * (`exactPositionKey` equality -- the same bit-stable equality this
   * module already uses, never a second definition) -- see
   * `GeometryPreservationBoundaryRetentionEvidence.candidateGeometricallyCollapsedRetainedEdgeCount`'s
   * own doc comment. Reuses `maxMissingLocationsToReport` for the new
   * location list too (RSP-6F-C §16 "do not duplicate an existing bound
   * under another name" -- the same "how many bounded location entries"
   * resource concern this parameter already governs).
   */
  finalPositions?: NumericBuffer,
): GeometryPreservationBoundaryRetentionEvidence {
  const candidateEdgeKeys = new Set<string>();
  for (const edge of collectUndirectedEdges(candidateIndices).values()) {
    candidateEdgeKeys.add(undirectedEdgeKey(edge.vertexIndexA, edge.vertexIndexB));
  }

  const sortedProtectedEdges = [...protectedEdges].sort((a, b) =>
    a.vertexIndexA !== b.vertexIndexA ? a.vertexIndexA - b.vertexIndexA : a.vertexIndexB - b.vertexIndexB,
  );

  const finalVertexCount = finalPositions !== undefined ? Math.floor(finalPositions.length / 3) : 0;

  let retainedCount = 0;
  let geometricallyCollapsedRetainedCount = 0;
  const missingLocations: GeometryPreservationMissingEdgeLocation[] = [];
  const geometricallyCollapsedRetainedLocations: GeometryPreservationMissingEdgeLocation[] = [];
  for (const edge of sortedProtectedEdges) {
    const key = undirectedEdgeKey(edge.vertexIndexA, edge.vertexIndexB);
    if (candidateEdgeKeys.has(key)) {
      retainedCount += 1;
      // RSP-6F-C §21/§22: a RETAINED protected edge may still have
      // geometrically collapsed in the final candidate positions --
      // measured only for edges already counted as retained above,
      // never re-litigating retention itself.
      if (
        finalPositions !== undefined &&
        edge.vertexIndexA >= 0 &&
        edge.vertexIndexA < finalVertexCount &&
        edge.vertexIndexB >= 0 &&
        edge.vertexIndexB < finalVertexCount &&
        exactPositionKey(finalPositions, edge.vertexIndexA) === exactPositionKey(finalPositions, edge.vertexIndexB)
      ) {
        geometricallyCollapsedRetainedCount += 1;
        if (geometricallyCollapsedRetainedLocations.length < maxMissingLocationsToReport) {
          geometricallyCollapsedRetainedLocations.push({ vertexIndexA: edge.vertexIndexA, vertexIndexB: edge.vertexIndexB });
        }
      }
    } else if (missingLocations.length < maxMissingLocationsToReport) {
      missingLocations.push({ vertexIndexA: edge.vertexIndexA, vertexIndexB: edge.vertexIndexB });
    }
  }

  return {
    category,
    sourceProtectedEdgeCount: sortedProtectedEdges.length,
    candidateRetainedEdgeCount: retainedCount,
    candidateMissingProtectedEdgeCount: sortedProtectedEdges.length - retainedCount,
    missingEdgeLocations: missingLocations,
    candidateGeometricallyCollapsedRetainedEdgeCount: geometricallyCollapsedRetainedCount,
    geometricallyCollapsedRetainedEdgeLocations: geometricallyCollapsedRetainedLocations,
  };
}

/**
 * RSP-6E §13, CORR3 Blocker 3 (confirmed defect, now fixed): honest
 * top-level UV-seam evidence assembly -- now a pure RETENTION measurement
 * of an already-proven edge list, exactly mirroring
 * `evaluateMaterialBoundaryEvidence`'s own shape and discipline, rather
 * than independently re-running `detectUvSeamProtectedEdges` itself. See
 * {@link GeometryPreservationUvSeamInput}'s own doc comment for the exact
 * meaning of each of its four variants and why this module no longer
 * calls `detectUvSeamProtectedEdges` at all (source seam detection has
 * exactly one owner -- the caller that produced `uvSeamInput`, before
 * simplification -- never this evidence-assembly step).
 *
 * `NOT_APPLICABLE` when the intent did not request seam protection;
 * `UNAVAILABLE` when seam protection WAS requested but no usable UV
 * channel was available, or a supplied channel was malformed;
 * `SKIPPED_RESOURCE_LIMIT` when the one real detection run (or this
 * function's own budget check below) determined the edge count/scan would
 * exceed a resource budget; `MEASURED` with real retention evidence
 * otherwise. Never "0 seam risks" for an unmeasured input (RSP-6E
 * §13/§23).
 */
export function evaluateUvSeamEvidence(
  uvSeamInput: GeometryPreservationUvSeamInput,
  candidateIndices: NumericBuffer,
  maxProtectedEdgeCount: number,
  maxMissingLocationsToReport: number,
  /** RSP-6F-C §21: threaded straight through to `measureBoundaryRetention` -- see that function's own doc comment on this parameter. */
  finalPositions?: NumericBuffer,
): AnalyzedEvidence<GeometryPreservationBoundaryRetentionEvidence> {
  if (uvSeamInput.kind === "NOT_APPLICABLE") {
    // CORR1 item A1 (confirmed defect, now fixed): this branch previously
    // returned `unavailable(...)`, conflating "not requested" (this
    // evidence category simply does not apply to this evaluation) with
    // "should exist but could not be produced" (genuinely unavailable).
    return notApplicable(uvSeamInput.reason);
  }
  if (uvSeamInput.kind === "UNAVAILABLE") {
    return unavailable(uvSeamInput.reason);
  }
  if (uvSeamInput.kind === "SKIPPED_RESOURCE_LIMIT") {
    return skippedResourceLimit(uvSeamInput.reason);
  }
  const provenUvSeamEdges = uvSeamInput.edges;
  if (provenUvSeamEdges.length > maxProtectedEdgeCount) {
    return skippedResourceLimit(
      `${String(provenUvSeamEdges.length)} proven UV-seam edges exceed the supplied maxProtectedEdgeCount (${String(maxProtectedEdgeCount)}).`,
    );
  }
  return measured(measureBoundaryRetention("UV_SEAM", provenUvSeamEdges, candidateIndices, maxMissingLocationsToReport, finalPositions));
}

/**
 * RSP-6E §14: honest top-level material-boundary evidence assembly.
 *
 * CORR1 item A2 (confirmed defect, now fixed): this function previously
 * took `readonly GeometryPreservationProtectedEdge[] | undefined` and
 * overloaded `undefined` to mean "not applicable", conflating it with
 * "should exist but could not be produced". It now takes the explicit,
 * caller-supplied three-way {@link GeometryPreservationMaterialBoundaryInput}:
 * `NOT_APPLICABLE` (no sibling-primitive material split exists for this
 * primitive -- there is genuinely nothing to prove) maps straight to
 * `notApplicable()`; `UNAVAILABLE` (a check was relevant but the adapter
 * could not complete the proof) maps to `unavailable()`; `PROVEN` (the
 * adapter ran its real proof and supplies the resulting, possibly empty,
 * edge list) is budget-checked and measured exactly like UV-seam
 * evidence -- an empty `PROVEN` list means the adapter attempted proof
 * and genuinely found zero proven material-boundary edges for this
 * primitive, i.e. `MEASURED` with `sourceProtectedEdgeCount: 0`, never
 * `NOT_APPLICABLE`.
 */
export function evaluateMaterialBoundaryEvidence(
  materialBoundaryInput: GeometryPreservationMaterialBoundaryInput,
  candidateIndices: NumericBuffer,
  maxProtectedEdgeCount: number,
  maxMissingLocationsToReport: number,
  /** RSP-6F-C §22: threaded straight through to `measureBoundaryRetention` -- see that function's own doc comment on this parameter. */
  finalPositions?: NumericBuffer,
): AnalyzedEvidence<GeometryPreservationBoundaryRetentionEvidence> {
  if (materialBoundaryInput.kind === "NOT_APPLICABLE") {
    return notApplicable(materialBoundaryInput.reason);
  }
  if (materialBoundaryInput.kind === "UNAVAILABLE") {
    return unavailable(materialBoundaryInput.reason);
  }
  // CORR2 Blocker 6: the adapter intentionally skipped the proof under an
  // explicit resource budget -- the data was not missing, so this must
  // stay distinguishable from UNAVAILABLE all the way out to the final
  // evidence (see GeometryPreservationMaterialBoundaryInput's own doc
  // comment).
  if (materialBoundaryInput.kind === "SKIPPED_RESOURCE_LIMIT") {
    return skippedResourceLimit(materialBoundaryInput.reason);
  }
  const provenMaterialBoundaryEdges = materialBoundaryInput.edges;
  if (provenMaterialBoundaryEdges.length > maxProtectedEdgeCount) {
    return skippedResourceLimit(
      `${String(provenMaterialBoundaryEdges.length)} proven material-boundary edges exceed the supplied maxProtectedEdgeCount (${String(maxProtectedEdgeCount)}).`,
    );
  }
  return measured(measureBoundaryRetention("MATERIAL_BOUNDARY", provenMaterialBoundaryEdges, candidateIndices, maxMissingLocationsToReport, finalPositions));
}
