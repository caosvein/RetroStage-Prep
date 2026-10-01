/**
 * RSP-6E §12/§14/§40 (CORR1 Blocker B): the glTF-specific adapter that
 * projects a real `@gltf-transform/core` `Primitive`'s attribute
 * accessors and its sibling primitives' index/position accessors into
 * the pure, format-neutral RSP-6E preservation-evaluation input
 * contracts (`@retrostage-prep/geometry`'s
 * `GeometryPreservationAttributeChannel`/`GeometryPreservationMaterialBoundaryInput`),
 * and assembles/calls the pure `evaluateGeometryCandidatePreservation`
 * entry point. Mirrors `geometry-candidate-adapter.ts`'s own ownership
 * split exactly (RSP-6C §24 precedent extended to RSP-6E): this is the
 * ONLY file in this package that reads a real glTF `Accessor`/
 * `Primitive`/`Material` for RSP-6E purposes; `packages/geometry` never
 * sees one.
 *
 * CORRECT NORMALIZED-INTEGER CONVERSION (CORR1 Blocker B): every
 * attribute channel this adapter extracts (NORMAL/TEXCOORD_n/COLOR_n) is
 * read via the real `Accessor#getElement()` API, never
 * `Accessor#getArray()` -- `getArray()` returns the RAW backing integers
 * for a normalized accessor (e.g. a quantized `COLOR_0` stored as
 * normalized `UNSIGNED_BYTE`), while `getElement()` applies the real,
 * installed `@gltf-transform/core@4.5.0` `MathUtils.decodeNormalizedInt`
 * denormalization whenever `Accessor#getNormalized() === true` (verified
 * directly against that package's own `src/properties/accessor.ts`).
 * POSITION/INDEX extraction (`geometry-candidate-adapter.ts`) is
 * unaffected by this concern -- those accessors are never normalized
 * integers in a conformant glTF asset.
 *
 * SINGLE SOURCE OF TRUTH FOR UV-SEAM DETECTION (RSP-6E §13, CORR1
 * Blocker B, CORR2 §3): `resolveGeometryPreservationUvSeamInputs` is
 * called EXACTLY ONCE per candidate -- by the worker, BEFORE
 * simplification, to build both the simplifier's own explicit vertex
 * lock AND (when the resolution is `READY`) the UV channel evidence
 * `evaluateGeneratedCandidatePreservation` needs. CORR1 originally called
 * this resolver a SECOND time, independently, from inside
 * `evaluateGeneratedCandidatePreservation` itself -- redundant adapter-
 * level work `detectUvSeamProtectedEdges` never needed to repeat merely
 * because two different downstream consumers (the simplifier and the
 * evaluator) both need UV-seam evidence. CORR2 §3 fixes that redundancy:
 * `evaluateGeneratedCandidatePreservation` now takes the worker's own
 * already-computed {@link GeometryCandidateUvSeamProtectionResolution} as
 * a parameter and reuses its `uvChannel` directly, rather than
 * recomputing the resolution itself. (The pure package's OWN internal
 * seam-RETENTION measurement, inside `evaluateGeometryCandidatePreservation`
 * in `@retrostage-prep/geometry`, still performs its own
 * `detectUvSeamProtectedEdges` call over that same channel -- that is
 * necessarily separate work, measuring how the candidate's OWN topology
 * retained the seam edges, not a second definition of what the seam
 * edges are.)
 *
 * REAL MATERIAL-BOUNDARY PROOF (RSP-6E §14, CORR1 Blocker B):
 * `computeGeometryPreservationMaterialBoundaryInput` below is the only
 * place in this repository that performs the real first-loop proof this
 * milestone requires -- a border edge of the TARGET primitive (an
 * undirected edge used by exactly one triangle of that primitive's own
 * index buffer) is proven material-boundary-protected only when some
 * OTHER primitive sharing the same parent mesh, with a DIFFERENT
 * `Material` identity (`Primitive#getMaterial()` reference inequality,
 * including `null` vs. a real material), has its OWN border edge whose
 * two endpoints' EXACT position keys (`@retrostage-prep/geometry`'s own
 * `exactPositionKey`, no epsilon) match the target edge's -- proving the
 * two primitives were authored with duplicated vertices along a shared,
 * material-differing boundary. `NOT_APPLICABLE`/`UNAVAILABLE`/`PROVEN`
 * are exactly the three states `GeometryPreservationMaterialBoundaryInput`
 * defines (CORR1 item A2) -- see that type's own doc comment for which
 * real adapter condition maps to which.
 *
 * EXPLICIT-ONLY REFERENCE VIEWS (RSP-6E §16/§36, CORR1 Blocker B): this
 * adapter never constructs a `GeometryPreservationReferenceView` itself
 * -- every view passed to `evaluateGeometryCandidatePreservation` comes
 * straight from the caller-supplied
 * `GeometryCandidateLadderPreservationValidationPolicy.referenceViews`
 * (ultimately, the resolved recipe's own explicit
 * `preservation.validation.referenceViews`, CORR1 Blocker C), unchanged.
 * `packages/intake` invents no camera model, no default front/back/near/
 * mid/far view, here or anywhere else.
 */
import type { Material, Primitive } from "@gltf-transform/core";
import type { LogicalOutputIdentity } from "@retrostage-prep/contracts";
import {
  detectUvSeamProtectedEdges,
  evaluateGeometryCandidatePreservation,
  exactPositionKey,
  type GeometryAnalysisIdentity,
  type GeometryCandidateLadderPreservationValidationPolicy,
  type GeometryCandidatePreservationEvaluationOutcome,
  type GeometryAttributeCandidate,
  type GeometryPreservationAttributeChannel,
  type GeometryPreservationAttributeQuantizationEvidenceInput,
  type GeometryPreservationMaterialBoundaryInput,
  type GeometryPreservationProtectedEdge,
  type GeometryPreservationResourceBudget,
  type GeometryPreservationUvSeamInput,
  type GeometrySimplificationPreservationIntent,
  type NormalQuantizationPolicy,
  type NumericBuffer,
  type TexcoordQuantizationPolicy,
} from "@retrostage-prep/geometry";

/**
 * RSP-6E §9: real, per-vertex denormalized extraction of one supported
 * attribute semantic from `primitive` -- `undefined` when the primitive
 * has no accessor bound to `semantic` at all (an honest, explicit "not
 * present", never a fabricated zero-filled channel). See this module's
 * own doc comment, "CORRECT NORMALIZED-INTEGER CONVERSION".
 */
export function extractGeometryPreservationAttributeChannel(primitive: Primitive, semantic: string): GeometryPreservationAttributeChannel | undefined {
  const accessor = primitive.getAttribute(semantic);
  if (accessor === null) {
    return undefined;
  }
  const componentCount = accessor.getElementSize();
  const count = accessor.getCount();
  const values = new Float32Array(count * componentCount);
  // CORR4 lint pass: `new Array(componentCount)` (a single numeric arg)
  // resolves to TS's `any[]`-returning constructor overload, so
  // `.fill(0)` on it is still `any[]` -- assigning that to a `number[]`-
  // typed local is @typescript-eslint/no-unsafe-assignment. The explicit
  // `Array<number>` type argument selects the correctly-typed overload
  // instead, with byte-for-byte the same runtime array.
  const scratch: number[] = new Array<number>(componentCount).fill(0);
  for (let i = 0; i < count; i += 1) {
    accessor.getElement(i, scratch);
    for (let k = 0; k < componentCount; k += 1) {
      values[i * componentCount + k] = scratch[k] ?? 0;
    }
  }
  return { semantic, componentCount, values };
}

/**
 * CORR2 Blocker 5/§13 (confirmed defect, now fixed): replaces
 * `extractGeometryPreservationAttributeChannels`, which silently OMITTED
 * any requested semantic with no matching accessor from the returned
 * array -- relying entirely on a claimed-but-not-directly-enforced-here
 * downstream check (`static-candidate.ts`'s cheap validation) to catch
 * the omission later. CORR2 requires this adapter itself to never let a
 * named, weighted attribute silently disappear: every requested channel
 * is either completely and safely extracted, or this function returns an
 * explicit non-success outcome, BEFORE any candidate generation is
 * attempted.
 *
 * CORR2 Blocker 5 (attribute allocation must be bounded BEFORE
 * allocating): this function computes the PROJECTED total scalar cost of
 * every requested channel -- `accessor.getCount() * accessor.getElementSize()`,
 * cheap metadata reads only, no array allocation -- and compares the SUM
 * against `resourceBudget.maxAttributeScalarCount` BEFORE calling
 * `extractGeometryPreservationAttributeChannel` (which allocates a real
 * `Float32Array`) for even the first channel. Exceeding the budget
 * returns `RESOURCE_LIMIT` with zero allocation having occurred -- never
 * allocate-first-reject-later.
 */
export type GeometryCandidatePreservationAttributeExtractionResolution =
  | { readonly kind: "NOT_REQUESTED"; readonly allocatedScalarCount: 0 }
  | {
      readonly kind: "READY";
      readonly channels: readonly GeometryPreservationAttributeChannel[];
      /**
       * CORR4 Blocker 2 (§4.1): the REAL total attribute scalar storage
       * this resolution newly allocated -- the same
       * `projectedTotalScalarCount` this function already computed and
       * budget-checked below, carried out so a caller performing a
       * SECOND, independent attribute-adjacent allocation (the UV-seam
       * resolver, when TEXCOORD_0 is not one of these weighted channels)
       * can bound its own allocation against what REMAINS of
       * `resourceBudget.maxAttributeScalarCount`, rather than the two
       * resolvers each independently believing they own the full budget.
       */
      readonly allocatedScalarCount: number;
    }
  | { readonly kind: "INPUT_UNAVAILABLE"; readonly reason: string }
  | { readonly kind: "INVALID_CHANNEL"; readonly reason: string }
  | { readonly kind: "RESOURCE_LIMIT"; readonly reason: string };

export function resolveGeometryPreservationAttributeChannels(
  primitive: Primitive,
  preservationIntent: GeometrySimplificationPreservationIntent,
  resourceBudget: GeometryPreservationResourceBudget,
): GeometryCandidatePreservationAttributeExtractionResolution {
  if (preservationIntent.mode !== "ATTRIBUTE_AWARE" || preservationIntent.attributeWeights.length === 0) {
    // RSP-6E §9: attribute channels are consumed only under ATTRIBUTE_AWARE
    // mode with at least one weighted semantic -- mirrors
    // `static-candidate.ts`'s own "attribute channels are consumed only
    // under ATTRIBUTE_AWARE mode" rule. Never a failure -- this evidence
    // category simply does not apply.
    return { kind: "NOT_REQUESTED", allocatedScalarCount: 0 };
  }

  const positionAccessor = primitive.getAttribute("POSITION");
  if (positionAccessor === null) {
    return {
      kind: "INPUT_UNAVAILABLE",
      reason: "primitive has no POSITION accessor; RSP-6E attribute-aware extraction requires a real vertex domain to validate every requested channel against.",
    };
  }
  const expectedVertexCount = positionAccessor.getCount();

  // --- CORR2 Blocker 5: cheap metadata-only pass across EVERY requested
  // channel, BEFORE any allocation -- explicit non-success as soon as one
  // named semantic is missing or structurally incompatible, and a single
  // summed resource-budget check before any Float32Array is created. ---
  let projectedTotalScalarCount = 0;
  for (const weight of preservationIntent.attributeWeights) {
    const accessor = primitive.getAttribute(weight.semantic);
    if (accessor === null) {
      return {
        kind: "INPUT_UNAVAILABLE",
        reason: `simplification.preservation.attributeWeights names semantic "${weight.semantic}" but the primitive has no matching accessor -- CORR2 §13: a requested attribute channel is never silently dropped.`,
      };
    }
    if (accessor.getCount() !== expectedVertexCount) {
      return {
        kind: "INVALID_CHANNEL",
        reason: `accessor for semantic "${weight.semantic}" has ${String(accessor.getCount())} element(s), but the primitive's own POSITION accessor has ${String(expectedVertexCount)}; RSP-6E attribute-aware extraction requires every weighted channel to share the same prepared vertex domain.`,
      };
    }
    projectedTotalScalarCount += accessor.getCount() * accessor.getElementSize();
  }

  if (projectedTotalScalarCount > resourceBudget.maxAttributeScalarCount) {
    return {
      kind: "RESOURCE_LIMIT",
      reason:
        `simplification.preservation.attributeWeights would require allocating ${String(projectedTotalScalarCount)} total attribute scalar(s) ` +
        `across every weighted channel and every vertex (computed from cheap accessor metadata only), exceeding the supplied ` +
        `resourceBudget.maxAttributeScalarCount (${String(resourceBudget.maxAttributeScalarCount)}) -- rejected before any attribute buffer was allocated (RSP-6E CORR2 Blocker 5).`,
    };
  }

  // --- Budget cleared using cheap metadata only -- now safe to actually
  // allocate and extract every channel. Every accessor above was already
  // confirmed present and vertex-count-compatible, so `channel ===
  // undefined` here is a structural invariant failure, not an expected
  // input condition -- surfaced as an honest explicit outcome rather than
  // a non-null assertion, mirroring this package's "never throw for an
  // expected input condition" discipline. ---
  const channels: GeometryPreservationAttributeChannel[] = [];
  for (const weight of preservationIntent.attributeWeights) {
    const channel = extractGeometryPreservationAttributeChannel(primitive, weight.semantic);
    if (channel === undefined) {
      return {
        kind: "INPUT_UNAVAILABLE",
        reason: `accessor for semantic "${weight.semantic}" became unavailable during extraction, after already being confirmed present.`,
      };
    }
    channels.push(channel);
  }
  return { kind: "READY", channels, allocatedScalarCount: projectedTotalScalarCount };
}

/**
 * RSP-6E §13: the one designated UV channel RSP-6E seam detection reads
 * -- `TEXCOORD_0`, this repository's single canonical choice (mirrors
 * `isSupportedGeometryPreservationAttributeSemantic`'s own open-ended
 * `TEXCOORD_n` vocabulary for ATTRIBUTE_AWARE weighting, while keeping
 * seam DETECTION itself bound to exactly one, explicit, always-the-same
 * channel; RSP-6E does not define multi-UV-set seam detection).
 */
export const UV_SEAM_DETECTION_SEMANTIC = "TEXCOORD_0" as const;

/**
 * CORR2 Blocker 1 (confirmed defect, now fixed): replaces the earlier
 * `GeometryCandidatePreservationUvSeamResolution` shape, which always
 * returned `uvSeamLockedVertexIndices: []` on ANY failure (no usable UV
 * channel, malformed channel, or a resource-limited detection scan)
 * while leaving the caller free to proceed with simplification anyway --
 * silently downgrading "required seam protection could not be produced"
 * into "zero seams to protect", which is not the same thing and must
 * never be treated as equivalent. This explicit, four-way discriminated
 * outcome makes that distinction impossible to lose:
 *
 *  - `NOT_REQUESTED`: `preservationIntent.protectUvSeams` is `false` --
 *    nothing to resolve, never treated as a failure.
 *  - `READY`: seam detection genuinely completed -- carries the SAME
 *    `uvChannel`/`protectedEdges` evidence used to derive
 *    `lockedVertexIndices`, so a caller needing BOTH the simplifier lock
 *    AND the post-candidate evaluation channel can reuse this one
 *    resolution for both (RSP-6E §3/CORR2 "single source of truth" --
 *    see `evaluateGeneratedCandidatePreservation`'s own doc comment).
 *  - `INPUT_UNAVAILABLE`: no usable UV channel exists at all, or a
 *    supplied channel is structurally incompatible (wrong component
 *    count, wrong length for the prepared vertex domain).
 *  - `RESOURCE_LIMIT`: a usable channel exists, but completing the seam
 *    scan would exceed the supplied resource budget.
 *
 * The caller (`geometry-candidate-worker.ts`) MUST fail closed -- never
 * call the simplifier at all -- whenever `preservationIntent.protectUvSeams`
 * is `true` and this resolution is not `READY`; see that module's own doc
 * comment.
 */
export type GeometryCandidateUvSeamProtectionResolution =
  | { readonly kind: "NOT_REQUESTED" }
  | {
      readonly kind: "READY";
      readonly uvChannel: GeometryPreservationAttributeChannel;
      readonly lockedVertexIndices: readonly number[];
      readonly protectedEdges: readonly GeometryPreservationProtectedEdge[];
    }
  | { readonly kind: "INPUT_UNAVAILABLE"; readonly reason: string }
  | { readonly kind: "RESOURCE_LIMIT"; readonly reason: string };

/**
 * RSP-6E §13/CORR1 item 6/CORR2 Blocker 1/§3/§15: resolves the UV channel,
 * detected protected edges, AND the vertex-lock array to hand to the
 * simplifier, from ONE real glTF extraction and (when applicable) ONE
 * real `detectUvSeamProtectedEdges` call -- see this module's own doc
 * comment, "SINGLE SOURCE OF TRUTH FOR UV-SEAM DETECTION", and
 * {@link GeometryCandidateUvSeamProtectionResolution}'s own doc comment
 * for the exact four-way outcome discipline (mirrors
 * `evaluateUvSeamEvidence`'s own NOT_APPLICABLE/UNAVAILABLE/
 * SKIPPED_RESOURCE_LIMIT/MEASURED discipline in `geometry-preservation-boundaries.ts`,
 * CORR2 §15 "apply the same completeness discipline to UV-seam analysis"
 * at this adapter boundary too).
 */
export function resolveGeometryPreservationUvSeamInputs(
  primitive: Primitive,
  preservationIntent: GeometrySimplificationPreservationIntent,
  preparedPositions: NumericBuffer,
  preparedIndices: NumericBuffer,
  resourceBudget: GeometryPreservationResourceBudget,
  /**
   * CORR3 Blocker 2 ("avoid double-counting attribute budget"): when the
   * SAME TEXCOORD_0 channel was already extracted (and already
   * budget-checked) as one of `resolveGeometryPreservationAttributeChannels`'s
   * own ATTRIBUTE_AWARE weighted-channel extractions, the caller passes
   * that already-extracted channel here so this function reuses it
   * directly, rather than allocating a second, duplicate `Float32Array`
   * for the identical accessor. `undefined` (the common case -- TEXCOORD_0
   * was not ALSO requested as a weighted attribute channel) means this
   * function performs its own bounded extraction below.
   */
  alreadyExtractedTexcoord0Channel?: GeometryPreservationAttributeChannel,
  /**
   * CORR4 Blocker 2 (§4.2, confirmed defect, now fixed): the REAL total
   * attribute scalar count `resolveGeometryPreservationAttributeChannels`
   * already allocated for THIS SAME candidate (its resolution's own
   * `allocatedScalarCount` -- 0 when that resolution was NOT_REQUESTED,
   * or any non-READY outcome short-circuited before this function is
   * even called). Without this, a FRESH TEXCOORD_0 extraction below
   * (the `alreadyExtractedTexcoord0Channel === undefined` branch) bounded
   * its own requiredScalarCount against the FULL
   * `resourceBudget.maxAttributeScalarCount`, independently of whatever
   * the weighted-attribute extraction already consumed -- letting the
   * two allocations' combined total exceed the budget even though each
   * individually appeared to fit (CORR4 §4: "weighted NORMAL=18 + seam
   * TEXCOORD_0=12, budget=20 -- both pass individually but total=30 must
   * fail"). Defaults to 0 so an existing caller with nothing else
   * allocated (or a pure unit test exercising this function in
   * isolation) is unaffected. When `alreadyExtractedTexcoord0Channel` is
   * supplied (the reuse path), this value is not consulted at all -- no
   * additional allocation occurs, so there is nothing new to charge
   * against the budget (CORR4 §4.3: never double-charge a reused
   * channel).
   */
  alreadyAllocatedAttributeScalarCount = 0,
): GeometryCandidateUvSeamProtectionResolution {
  if (!preservationIntent.protectUvSeams) {
    return { kind: "NOT_REQUESTED" };
  }

  let uvChannel: GeometryPreservationAttributeChannel;
  if (alreadyExtractedTexcoord0Channel !== undefined) {
    // Already extracted AND already budget-checked by the caller's own
    // resolveGeometryPreservationAttributeChannels call -- no further
    // allocation, no further budget accounting needed here. Its
    // structural validity (componentCount, vertex-domain length) is still
    // checked below by detectUvSeamProtectedEdges itself, exactly as it
    // would be for a freshly-extracted channel.
    uvChannel = alreadyExtractedTexcoord0Channel;
  } else {
    // --- CORR3 Blocker 2 (confirmed defect, now fixed): bounded BEFORE
    // allocation. Cheap accessor metadata only (getCount()/getElementSize())
    // is read, validated, and budget-checked BEFORE any Float32Array is
    // allocated -- mirrors resolveGeometryPreservationAttributeChannels's
    // own "cheap metadata pass, then a single summed budget check, then
    // allocate" discipline exactly. Never allocation-first-reject-later. ---
    const accessor = primitive.getAttribute(UV_SEAM_DETECTION_SEMANTIC);
    if (accessor === null) {
      return {
        kind: "INPUT_UNAVAILABLE",
        reason: `protectUvSeams is true but the primitive has no usable ${UV_SEAM_DETECTION_SEMANTIC} accessor for seam detection.`,
      };
    }
    const componentCount = accessor.getElementSize();
    const count = accessor.getCount();
    const expectedVertexCount = preparedPositions.length / 3;
    if (componentCount !== 2) {
      return {
        kind: "INPUT_UNAVAILABLE",
        reason: `${UV_SEAM_DETECTION_SEMANTIC} accessor has componentCount ${String(componentCount)} (computed from cheap accessor metadata only, before any allocation); RSP-6E UV-seam detection requires a VEC2 (componentCount 2) TEXCOORD channel.`,
      };
    }
    if (count !== expectedVertexCount) {
      return {
        kind: "INPUT_UNAVAILABLE",
        reason: `${UV_SEAM_DETECTION_SEMANTIC} accessor has ${String(count)} element(s) (computed from cheap accessor metadata only, before any allocation), but the prepared POSITION vertex domain has ${String(expectedVertexCount)}; RSP-6E UV-seam detection requires the UV channel to share the same prepared vertex domain.`,
      };
    }
    const requiredScalarCount = count * componentCount;
    const combinedScalarCount = alreadyAllocatedAttributeScalarCount + requiredScalarCount;
    if (combinedScalarCount > resourceBudget.maxAttributeScalarCount) {
      // CORR4 Blocker 2 (§4, confirmed defect, now fixed): bound the
      // COMBINED total -- this fresh TEXCOORD_0 allocation's own
      // requiredScalarCount PLUS whatever the weighted-attribute
      // extraction already allocated for this same candidate -- never
      // requiredScalarCount alone, which let two independently-bounded
      // allocations each pass individually while their real combined
      // total exceeded the budget.
      return {
        kind: "RESOURCE_LIMIT",
        reason:
          `UV-seam detection would require allocating ${String(requiredScalarCount)} attribute scalar(s) for ${UV_SEAM_DETECTION_SEMANTIC} ` +
          `(computed from cheap accessor metadata only) on top of the ${String(alreadyAllocatedAttributeScalarCount)} attribute scalar(s) ` +
          `already allocated for this candidate's weighted attribute channels, for a combined total of ${String(combinedScalarCount)}, ` +
          `exceeding the supplied resourceBudget.maxAttributeScalarCount (${String(resourceBudget.maxAttributeScalarCount)}) ` +
          `-- rejected before any attribute buffer was allocated (RSP-6E CORR3 Blocker 2, extended by CORR4 Blocker 2 to cover the combined total).`,
      };
    }
    const extracted = extractGeometryPreservationAttributeChannel(primitive, UV_SEAM_DETECTION_SEMANTIC);
    if (extracted === undefined) {
      return {
        kind: "INPUT_UNAVAILABLE",
        reason: `${UV_SEAM_DETECTION_SEMANTIC} accessor became unavailable during extraction, after already being confirmed present.`,
      };
    }
    uvChannel = extracted;
  }

  const detection = detectUvSeamProtectedEdges(
    preparedPositions,
    preparedIndices,
    uvChannel,
    resourceBudget.maxProtectedEdgeCount,
    resourceBudget.maxEdgeRecordsForPreservationAnalysis,
  );
  if (detection.kind === "INVALID_CHANNEL") {
    return { kind: "INPUT_UNAVAILABLE", reason: detection.reason };
  }
  if (detection.kind === "RESOURCE_LIMIT") {
    return { kind: "RESOURCE_LIMIT", reason: detection.reason };
  }
  const lockedVertexIndices = new Set<number>();
  for (const edge of detection.edges) {
    lockedVertexIndices.add(edge.vertexIndexA);
    lockedVertexIndices.add(edge.vertexIndexB);
  }
  return {
    kind: "READY",
    uvChannel,
    lockedVertexIndices: Array.from(lockedVertexIndices).sort((a, b) => a - b),
    protectedEdges: detection.edges,
  };
}

/**
 * CORR3 Blocker 3: converts the worker's own already-computed
 * {@link GeometryCandidateUvSeamProtectionResolution} (from the ONE real
 * `resolveGeometryPreservationUvSeamInputs` call made before simplification)
 * into the pure package's {@link GeometryPreservationUvSeamInput} --
 * carrying the ALREADY-PROVEN edges themselves, never a raw channel the
 * pure package would need to re-detect seams from. See this module's own
 * doc comment, "SINGLE SOURCE OF TRUTH FOR UV-SEAM DETECTION".
 */
function toGeometryPreservationUvSeamInput(resolution: GeometryCandidateUvSeamProtectionResolution): GeometryPreservationUvSeamInput {
  if (resolution.kind === "NOT_REQUESTED") {
    return { kind: "NOT_APPLICABLE", reason: "protectUvSeams was not requested by the resolved preservation intent." };
  }
  if (resolution.kind === "READY") {
    return { kind: "PROVEN", edges: resolution.protectedEdges };
  }
  if (resolution.kind === "INPUT_UNAVAILABLE") {
    return { kind: "UNAVAILABLE", reason: resolution.reason };
  }
  return { kind: "SKIPPED_RESOURCE_LIMIT", reason: resolution.reason };
}

// ---------------------------------------------------------------------------
// Material-boundary proof (RSP-6E §14).
// ---------------------------------------------------------------------------

/** One undirected topological border edge of a primitive's OWN index buffer -- an edge used by exactly one triangle within that SAME primitive (never counting a triangle from a sibling primitive, which has its own separate index buffer). */
function collectBorderEdges(indices: NumericBuffer): readonly GeometryPreservationProtectedEdge[] {
  const occurrenceCount = new Map<string, { readonly edge: GeometryPreservationProtectedEdge; count: number }>();
  const triangleCount = Math.floor(indices.length / 3);
  for (let t = 0; t < triangleCount; t += 1) {
    const i0raw = indices[t * 3];
    const i1raw = indices[t * 3 + 1];
    const i2raw = indices[t * 3 + 2];
    if (i0raw === undefined || i1raw === undefined || i2raw === undefined) {
      continue;
    }
    for (const [a, b] of [
      [i0raw, i1raw],
      [i1raw, i2raw],
      [i2raw, i0raw],
    ] as const) {
      if (a === b) {
        continue;
      }
      const vertexIndexA = Math.min(a, b);
      const vertexIndexB = Math.max(a, b);
      const key = `${String(vertexIndexA)}:${String(vertexIndexB)}`;
      const existing = occurrenceCount.get(key);
      if (existing === undefined) {
        occurrenceCount.set(key, { edge: { vertexIndexA, vertexIndexB }, count: 1 });
      } else {
        existing.count += 1;
      }
    }
  }
  const borderEdges: GeometryPreservationProtectedEdge[] = [];
  for (const { edge, count } of occurrenceCount.values()) {
    if (count === 1) {
      borderEdges.push(edge);
    }
  }
  return borderEdges;
}

/** Real POSITION/INDEX extraction for a sibling primitive, for material-boundary proof only -- deliberately narrow, mirrors `geometry-candidate-adapter.ts`'s own POSITION/INDEX reads but never rebinds/mutates the sibling in any way (read-only evidence gathering). `undefined` when the sibling is structurally unusable for this proof (no POSITION accessor, not indexed, or no backing array). */
function readSiblingPositionsAndIndices(sibling: Primitive): { readonly positions: NumericBuffer; readonly indices: NumericBuffer } | undefined {
  const positionAccessor = sibling.getAttribute("POSITION");
  const indexAccessor = sibling.getIndices();
  if (positionAccessor === null || indexAccessor === null) {
    return undefined;
  }
  const positions = positionAccessor.getArray();
  const indices = indexAccessor.getArray();
  if (positions === null || indices === null) {
    return undefined;
  }
  return { positions, indices };
}

/**
 * RSP-6E §14: real material-boundary proof -- see this module's own doc
 * comment, "REAL MATERIAL-BOUNDARY PROOF", for the exact algorithm.
 * `meshPrimitives` is every primitive of the parent mesh, INCLUDING
 * `primitive` itself (the caller -- the worker, which already lists them
 * via `mesh.listPrimitives()` -- passes the full list; this function
 * filters `primitive` back out).
 */
export function computeGeometryPreservationMaterialBoundaryInput(
  primitive: Primitive,
  meshPrimitives: readonly Primitive[],
  preparedPositions: NumericBuffer,
  preparedIndices: NumericBuffer,
  resourceBudget: GeometryPreservationResourceBudget,
): GeometryPreservationMaterialBoundaryInput {
  const thisMaterial: Material | null = primitive.getMaterial();
  const siblings = meshPrimitives.filter((candidate) => candidate !== primitive);
  const differentMaterialSiblings = siblings.filter((sibling) => sibling.getMaterial() !== thisMaterial);

  if (differentMaterialSiblings.length === 0) {
    return {
      kind: "NOT_APPLICABLE",
      reason:
        siblings.length === 0
          ? "primitive has no sibling primitives in its parent mesh."
          : `primitive has ${String(siblings.length)} sibling primitive(s), but none has a different material identity.`,
    };
  }

  // CORR4 Blocker 3 (§5, confirmed defect, now fixed): CORR2 Blocker 6
  // bounded the O(triangleCount) edge-record work using cheap metadata
  // ONLY, before building any per-primitive occurrence map -- but the
  // ordering here still called collectBorderEdges(preparedIndices)
  // (which scans the target's ENTIRE topology and allocates a real
  // occurrence map) unconditionally, before that same budget gate. Real
  // required ordering, now: (1) projected edge-record count from cheap
  // accessor metadata only (preparedIndices.length and each different-
  // material sibling's own getIndices().getCount() -- no scan, no
  // allocation of any kind); (2) the resource-limit gate against that
  // projected count; (3) only once the budget has genuinely cleared may
  // collectBorderEdges run at all, starting with the target primitive.
  let projectedEdgeRecordCount = Math.floor(preparedIndices.length / 3) * 3;
  for (const sibling of differentMaterialSiblings) {
    const siblingIndexAccessor = sibling.getIndices();
    if (siblingIndexAccessor === null) {
      return {
        kind: "UNAVAILABLE",
        reason: "a different-material sibling primitive is not indexed; material-boundary proof requires every participating primitive to be indexed.",
      };
    }
    projectedEdgeRecordCount += Math.floor(siblingIndexAccessor.getCount() / 3) * 3;
  }
  if (projectedEdgeRecordCount > resourceBudget.maxEdgeRecordsForPreservationAnalysis) {
    // CORR2 Blocker 6 (confirmed defect, now fixed): the data needed for
    // this proof EXISTS -- the analysis was intentionally not attempted
    // because completing it would exceed the supplied execution-safety
    // budget. That is a resource-limit skip, not "unavailable" (which
    // means the adapter tried and could not complete the proof, e.g.
    // missing sibling data) -- see GeometryPreservationMaterialBoundaryInput's
    // own doc comment for why these must stay distinguishable all the
    // way out to the final gate evidence.
    return {
      kind: "SKIPPED_RESOURCE_LIMIT",
      reason: `material-boundary proof would need to accumulate ${String(projectedEdgeRecordCount)} directed edge-records across the target primitive and its different-material siblings, exceeding the supplied resourceBudget.maxEdgeRecordsForPreservationAnalysis (${String(resourceBudget.maxEdgeRecordsForPreservationAnalysis)}).`,
    };
  }

  // Budget cleared using cheap metadata only -- now, and only now, is it
  // safe to actually scan the target primitive's own topology for border
  // edges (CORR4 §5: "do not allocate the target occurrence map before
  // this gate").
  const targetBorderEdges = collectBorderEdges(preparedIndices);
  if (targetBorderEdges.length === 0) {
    // A real, legitimate PROVEN result: the target primitive genuinely
    // has no border edges of its own (e.g. a closed sub-mesh) even
    // though material-differing siblings exist -- MEASURED with
    // sourceProtectedEdgeCount 0, never NOT_APPLICABLE (see
    // GeometryPreservationMaterialBoundaryInput's own doc comment).
    return { kind: "PROVEN", edges: [] };
  }

  const targetBorderPositionKeys = targetBorderEdges.map((edge) => ({
    edge,
    keyA: exactPositionKey(preparedPositions, edge.vertexIndexA),
    keyB: exactPositionKey(preparedPositions, edge.vertexIndexB),
  }));

  const provenEdgeKeys = new Set<string>();
  const provenEdges: GeometryPreservationProtectedEdge[] = [];

  for (const sibling of differentMaterialSiblings) {
    const siblingGeometry = readSiblingPositionsAndIndices(sibling);
    if (siblingGeometry === undefined) {
      return {
        kind: "UNAVAILABLE",
        reason: "a different-material sibling primitive has no usable POSITION/index accessor data; material-boundary proof could not be completed.",
      };
    }
    const siblingBorderEdges = collectBorderEdges(siblingGeometry.indices);
    const siblingBorderPositionKeyPairs = new Set<string>();
    for (const edge of siblingBorderEdges) {
      const keyA = exactPositionKey(siblingGeometry.positions, edge.vertexIndexA);
      const keyB = exactPositionKey(siblingGeometry.positions, edge.vertexIndexB);
      siblingBorderPositionKeyPairs.add(keyA < keyB ? `${keyA}~${keyB}` : `${keyB}~${keyA}`);
    }
    for (const { edge, keyA, keyB } of targetBorderPositionKeys) {
      const pairKey = keyA < keyB ? `${keyA}~${keyB}` : `${keyB}~${keyA}`;
      if (!siblingBorderPositionKeyPairs.has(pairKey)) {
        continue;
      }
      const edgeKey = `${String(edge.vertexIndexA)}:${String(edge.vertexIndexB)}`;
      if (!provenEdgeKeys.has(edgeKey)) {
        provenEdgeKeys.add(edgeKey);
        provenEdges.push(edge);
      }
    }
  }

  provenEdges.sort((a, b) => (a.vertexIndexA !== b.vertexIndexA ? a.vertexIndexA - b.vertexIndexA : a.vertexIndexB - b.vertexIndexB));
  return { kind: "PROVEN", edges: provenEdges };
}

// ---------------------------------------------------------------------------
// Top-level evaluation assembly (RSP-6E §40).
// ---------------------------------------------------------------------------

/**
 * RSP-6G-C (C2): projects the B2 attribute-stage result into the explicit
 * {@link GeometryPreservationAttributeQuantizationEvidenceInput} the pure
 * evaluator consumes. Pure and total:
 *
 *  - `attributes === undefined` (the Stage-40 request carried no attribute
 *    half at all) -> `undefined` (no evidence supplied; both categories read
 *    `NOT_APPLICABLE` in the evaluation and a NORMAL/UV gate constraint is
 *    semantically invalid for such a recipe).
 *  - a channel whose policy is `NONE` -> `NOT_APPLICABLE` (not requested).
 *  - a channel whose policy is `QUANTIZE` and whose real B2 metrics exist
 *    on the GENERATED attribute candidate -> `MEASURED` with those exact
 *    metrics (never re-derived here).
 *  - a channel whose policy is `QUANTIZE` but for which no metrics exist
 *    (no GENERATED attribute candidate, or the candidate lacks that
 *    channel) -> `UNAVAILABLE` with a reason -- never read as "no
 *    deviation".
 *
 * This function never measures anything itself and never reads geometry.
 */
export function buildAttributeQuantizationEvidenceInput(
  attributes: { readonly normal: NormalQuantizationPolicy; readonly texcoord: TexcoordQuantizationPolicy } | undefined,
  attributeCandidate: GeometryAttributeCandidate | undefined,
): GeometryPreservationAttributeQuantizationEvidenceInput | undefined {
  if (attributes === undefined) {
    return undefined;
  }
  const normal: GeometryPreservationAttributeQuantizationEvidenceInput["normal"] =
    attributes.normal.kind === "NONE"
      ? { kind: "NOT_APPLICABLE", reason: "NORMAL quantization was not requested (policy NONE)" }
      : attributeCandidate?.normal !== undefined
        ? { kind: "MEASURED", metrics: attributeCandidate.normal.metrics }
        : { kind: "UNAVAILABLE", reason: "NORMAL quantization was requested but the attribute stage produced no NORMAL metrics" };
  const texcoord: GeometryPreservationAttributeQuantizationEvidenceInput["texcoord"] =
    attributes.texcoord.kind === "NONE"
      ? { kind: "NOT_APPLICABLE", reason: "TEXCOORD quantization was not requested (policy NONE)" }
      : attributeCandidate !== undefined && attributeCandidate.texcoordSets.length > 0
        ? { kind: "MEASURED", sets: attributeCandidate.texcoordSets.map((candidateSet) => candidateSet.metrics) }
        : { kind: "UNAVAILABLE", reason: "TEXCOORD quantization was requested but the attribute stage produced no TEXCOORD metrics" };
  return { normal, texcoord };
}

export interface GeometryCandidatePreservationEvaluationRequest {
  readonly identity: GeometryAnalysisIdentity;
  readonly logicalOutputIdentity: LogicalOutputIdentity;
  readonly preservationIntent: GeometrySimplificationPreservationIntent;
  readonly validationPolicy: GeometryCandidateLadderPreservationValidationPolicy;
  readonly resourceBudget: GeometryPreservationResourceBudget;
}

/**
 * RSP-6E §40: assembles the full, real
 * `GeometryCandidatePreservationEvaluationInput` for one primitive's
 * already-GENERATED candidate and calls the pure
 * `evaluateGeometryCandidatePreservation` -- the one place in
 * `packages/intake` that does so. `preparedPositions`/`preparedIndices`
 * must be the EXACT SAME arrays already used to build this primitive's
 * `StaticGeometryCandidateRequest` (RSP-6C's own real POSITION/INDEX
 * extraction, `geometry-candidate-adapter.ts`) -- this function performs
 * no extraction of its own for those two.
 */
export function evaluateGeneratedCandidatePreservation(
  primitive: Primitive,
  meshPrimitives: readonly Primitive[],
  request: GeometryCandidatePreservationEvaluationRequest,
  preparedPositions: NumericBuffer,
  preparedIndices: NumericBuffer,
  candidateIndices: NumericBuffer,
  /**
   * CORR2 §3: the caller's OWN already-computed UV-seam resolution
   * (from the SAME `resolveGeometryPreservationUvSeamInputs` call it made
   * before simplification, to build the simplifier's own vertex lock) --
   * reused directly here rather than recomputed a second time. See this
   * module's own doc comment, "SINGLE SOURCE OF TRUTH FOR UV-SEAM
   * DETECTION".
   */
  uvSeamResolution: GeometryCandidateUvSeamProtectionResolution,
  /**
   * RSP-6F-B §43: the FINAL, Stage-40-quantized candidate positions, when
   * a Geometry Precision candidate was generated for this exact candidate
   * -- `undefined` for a legacy (no Geometry Precision requested) or
   * NONE-policy candidate, in which case the pure evaluator falls back to
   * `preparedPositions` for BOTH rasters exactly as before (unchanged
   * behavior -- this parameter is purely additive). When supplied, this
   * is passed straight through to the pure package's own
   * `GeometryCandidatePreservationEvaluationInput.candidatePositions`
   * (which already fully supports it -- RSP-6F-A §33/34), so preservation
   * evidence is computed against the geometry that will ACTUALLY reach
   * the output, never the pre-quantization topology candidate (RSP-6F-B
   * §43 "preservation evaluation must run against the FINAL quantized
   * candidate").
   */
  candidatePositions?: NumericBuffer,
  /**
   * RSP-6G-C (C2): the B2 attribute-stage evidence, already projected by
   * {@link buildAttributeQuantizationEvidenceInput} -- `undefined` for a
   * candidate whose Stage-40 request carried no attribute half (legacy,
   * unchanged). Purely additive: passed straight through to the pure
   * evaluator's `attributeQuantizationEvidence`.
   */
  attributeQuantizationEvidence?: GeometryPreservationAttributeQuantizationEvidenceInput,
): GeometryCandidatePreservationEvaluationOutcome {
  // NOTE: attribute channels (NORMAL/TEXCOORD_n/COLOR_n, ATTRIBUTE_AWARE
  // mode) are NOT part of GeometryCandidatePreservationEvaluationInput --
  // they feed StaticGeometryCandidateRequest.attributeChannels instead,
  // built by the caller BEFORE simplification (RSP-6C's own
  // `geometry-candidate-adapter.ts`, via
  // resolveGeometryPreservationAttributeChannels above). This function is
  // deliberately called AFTER a candidate already exists, so it never
  // re-derives them.
  const materialBoundaryInput = computeGeometryPreservationMaterialBoundaryInput(
    primitive,
    meshPrimitives,
    preparedPositions,
    preparedIndices,
    request.resourceBudget,
  );

  return evaluateGeometryCandidatePreservation({
    identity: request.identity,
    logicalOutputIdentity: request.logicalOutputIdentity,
    preparedPositions,
    preparedIndices,
    candidateIndices,
    preservationIntent: request.preservationIntent,
    // CORR3 Blocker 3: the worker's own already-computed uvSeamResolution
    // (from the ONE real resolveGeometryPreservationUvSeamInputs call it
    // made before simplification) is converted directly into the pure
    // package's GeometryPreservationUvSeamInput -- carrying the
    // ALREADY-PROVEN edges, never a raw channel the pure package would
    // independently re-run detectUvSeamProtectedEdges against.
    uvSeamInput: toGeometryPreservationUvSeamInput(uvSeamResolution),
    materialBoundaryInput,
    ...(candidatePositions !== undefined ? { candidatePositions } : {}),
    ...(attributeQuantizationEvidence !== undefined ? { attributeQuantizationEvidence } : {}),
    referenceViews: request.validationPolicy.referenceViews,
    ...(request.validationPolicy.thinPartPolicy !== undefined ? { thinPartPolicy: request.validationPolicy.thinPartPolicy } : {}),
    resourceBudget: request.resourceBudget,
    gatePolicy: request.validationPolicy.gatePolicy,
  });
}
