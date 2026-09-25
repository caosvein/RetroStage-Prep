/**
 * RSP-6C §24: the glTF-specific adapter that applies
 * `@retrostage-prep/geometry`'s FORMAT-NEUTRAL static-geometry-candidate
 * core to a REAL, transient `@gltf-transform/core` `Document` primitive --
 * the same ownership split `geometry-preparation-adapter.ts` established
 * for RSP-6B: `packages/geometry` owns the pure candidate-generation
 * policy/algorithm boundary, this adapter is the only place that reads
 * the real POSITION/INDEX accessors and (optionally, for candidate-
 * validity proof only) replaces the selected primitive's index accessor
 * with an independent candidate copy -- CORR3 item 1: a glTF Accessor may
 * be shared by multiple Primitives, so the original, possibly-shared
 * index accessor is never mutated in place.
 *
 * Production execution boundary (mirrors RSP-6B §15/§16): this adapter
 * mutates only the IN-MEMORY, TRANSIENT `Document` a job already holds --
 * never the original source file/bytes, and performs no filesystem I/O
 * itself.
 *
 * CORR1 (2026-09-24) item 3, BUDGET BEFORE COPY: the explicit domain
 * resource budget (RSP-6C §14) is now checked here, using ONLY cheap O(1)
 * accessor metadata (`Accessor#getCount()` -- real
 * `@gltf-transform/core@4.5.0` API, never a full array materialization),
 * BEFORE either accessor's `.getArray()` is ever called. This adapter also
 * no longer makes its own `Float32Array.from`/`Uint32Array.from` copy of
 * the live accessor arrays: once the cheap budget gate passes, the live,
 * read-only `getArray()` result is passed directly into
 * `createStaticGeometryCandidate`, which already makes the ONE defensive
 * copy this package needs (`static-candidate.ts` step 6) -- avoiding a
 * redundant double-copy. `NumericBuffer` (`packages/geometry`'s own
 * `primitive-input.ts`) is deliberately `ArrayLike<number>`, so any
 * concrete TypedArray a glTF-Transform accessor returns already satisfies
 * it structurally, with no cast.
 *
 * RSP-6C §24 explicit non-goals, all honored here: never writes the
 * source file; never modifies original source bytes; never touches an
 * unrelated primitive; never removes materials/textures; never remaps
 * vertex attributes; never compacts vertex buffers (RSP-6C §4/§21 -- the
 * vertex domain is never touched by this slice at all, index-only); never
 * alters node transforms; never changes skin/morph semantics. Applying a
 * GENERATED candidate's index buffer onto the transient Document (when
 * `options.applyCandidateToDocument` is true) is candidate-VALIDITY
 * evidence only -- proving a real `Document` can still be serialized/
 * reparsed with the reduced index buffer (RSP-6C §24's own NodeIO round-
 * trip test) -- never RSP-11 export, and never production adoption
 * (RSP-6C §32: a successful candidate remains DERIVED/UNADOPTED evidence
 * regardless of whether this flag is set).
 */
import { Root, type Primitive } from "@gltf-transform/core";
import type { LogicalOutputIdentity } from "@retrostage-prep/contracts";
import {
  createStaticGeometryCandidate,
  type GeometryAnalysisIdentity,
  type GeometryCandidateResourceBudget,
  type GeometryPreparationResult,
  type GeometryPreservationAttributeChannel,
  type StaticGeometryCandidateOutcome,
  type StaticGeometryCandidateSimplificationRequest,
} from "@retrostage-prep/geometry";

import { modeNameFromPrimitive } from "./geometry-preparation-adapter.ts";

export interface GeometryCandidateAdapterOptions {
  readonly identity: GeometryAnalysisIdentity;
  /**
   * CORR1: the already-computed `LogicalOutputIdentity` for this exact
   * operation, reused not recomputed -- threaded straight through to
   * `createStaticGeometryCandidate`'s request, unchanged. See
   * `@retrostage-prep/geometry`'s own `static-candidate-types.ts` doc
   * comment.
   */
  readonly logicalOutputIdentity: LogicalOutputIdentity;
  /** The real RSP-6B preparation result for this EXACT primitive (RSP-6C §25: reuse `prepareGeometryForPrimitive`'s own result, never re-derived here). */
  readonly geometryPreparationResult: GeometryPreparationResult;
  readonly simplification: StaticGeometryCandidateSimplificationRequest;
  readonly domainResourceBudget: GeometryCandidateResourceBudget;
  /**
   * RSP-6C §24: when true and the outcome is `GENERATED`, rebinds ONLY
   * the selected primitive to an independent, cloned candidate index
   * accessor carrying the candidate's simplified index buffer --
   * candidate-validity evidence only. CORR3 item 1: a glTF Accessor may
   * be shared by multiple Primitives, so the original/shared index
   * accessor is never mutated in place -- only a clone is written to,
   * and only the selected primitive is rebound
   * (`Primitive#setIndices()`), so an unrelated primitive still
   * referencing the original accessor is provably unaffected. This
   * adapter never assumes a default; the caller states its intent
   * explicitly (mirrors `GeometryPreparationAdapterOptions.applyAutoSafeRepairs`'s
   * own explicit-opt-in discipline).
   */
  readonly applyCandidateToDocument: boolean;
  /**
   * RSP-6E §12/CORR1 Blocker B: real, format-neutral per-vertex attribute
   * channels for this EXACT primitive, over the SAME prepared vertex
   * domain as `positions` -- consumed by `createStaticGeometryCandidate`
   * ONLY when `simplification.preservation.mode === "ATTRIBUTE_AWARE"`.
   * The caller (`geometry-candidate-worker.ts`) computes this via
   * `resolveGeometryPreservationAttributeChannels`
   * (`geometry-candidate-preservation-adapter.ts`) -- this adapter never
   * reads a glTF accessor for RSP-6E purposes itself, keeping the
   * RSP-6C/RSP-6E glTF-reading responsibilities in their own dedicated
   * files. `undefined`/absent means "no attribute channels supplied",
   * identical in effect to an empty array.
   */
  readonly attributeChannels?: readonly GeometryPreservationAttributeChannel[];
  /**
   * RSP-6E §13/CORR1 item 6/Blocker B: explicit prepared-vertex-domain
   * indices to lock during simplification for UV-seam protection --
   * consumed ONLY when `simplification.preservation.protectUvSeams ===
   * true`. The caller computes this via
   * `resolveGeometryPreservationUvSeamInputs`
   * (`geometry-candidate-preservation-adapter.ts`), which is also the
   * SAME real UV-seam detection later reused, independently, by RSP-6E
   * evaluation -- see that module's own doc comment, "SINGLE SOURCE OF
   * TRUTH FOR UV-SEAM DETECTION".
   */
  readonly uvSeamLockedVertexIndices?: readonly number[];
}

export interface GeometryCandidateAdapterResult {
  readonly outcome: StaticGeometryCandidateOutcome;
  readonly appliedToDocument: boolean;
}

/**
 * Runs RSP-6C static-geometry-candidate generation for one real,
 * already-RSP-6B-prepared primitive. Never touches anything outside this
 * one primitive's own attribute accessors and index-accessor binding (no
 * scene/node/skin/animation/material mutation, no other primitive --
 * RSP-6C §24 scope), and never mutates anything at all unless
 * `options.applyCandidateToDocument` is explicitly true AND the outcome
 * is `GENERATED` -- and even then (CORR3 item 1), only a CLONED index
 * accessor is written to and bound to this primitive; the original index
 * accessor -- which another, unrelated primitive may still reference --
 * is never mutated in place.
 */
export async function createStaticGeometryCandidateForPrimitive(
  primitive: Primitive,
  options: GeometryCandidateAdapterOptions,
): Promise<GeometryCandidateAdapterResult> {
  const positionAccessor = primitive.getAttribute("POSITION");
  if (positionAccessor === null) {
    throw new Error(
      "geometry-candidate-adapter: primitive has no POSITION accessor; caller must not invoke this adapter for a structurally invalid primitive.",
    );
  }
  const mode = modeNameFromPrimitive(primitive);
  const indexAccessor = primitive.getIndices();
  const indexed = indexAccessor !== null;

  if (!indexed || indexAccessor === null) {
    return {
      outcome: {
        kind: "UNSUPPORTED_PRIMITIVE",
        reason: `primitive is not indexed (indexed=${String(indexed)}); RSP-6C requires an indexed TRIANGLES primitive (RSP-6C §12).`,
      },
      appliedToDocument: false,
    };
  }

  // CORR1 item 3: cheap O(1) accessor metadata ONLY -- `getCount()` never
  // materializes the backing array (RSP-6C §14/§24). A POSITION (VEC3)
  // accessor's count is the vertex count; the indices (SCALAR) accessor's
  // count is the raw index count, so `indexCount / 3` is this primitive's
  // triangle count -- the same quantity `static-candidate.ts`'s own step 5
  // budget check compares against.
  const vertexCount = positionAccessor.getCount();
  const indexCount = indexAccessor.getCount();
  const triangleCount = indexCount / 3;
  if (vertexCount > options.domainResourceBudget.maxInputVertexCount || triangleCount > options.domainResourceBudget.maxInputTriangleCount) {
    return {
      outcome: {
        kind: "RESOURCE_LIMIT",
        reason: `input (${String(vertexCount)} vertices, ${String(triangleCount)} triangles, from cheap accessor metadata) exceeds the supplied domain resource budget (max ${String(options.domainResourceBudget.maxInputVertexCount)} vertices, ${String(options.domainResourceBudget.maxInputTriangleCount)} triangles) -- RSP-6C §14. Rejected before any accessor array was read.`,
      },
      appliedToDocument: false,
    };
  }

  // Only now, once the cheap budget gate has passed, are the accessors'
  // backing arrays actually read. These live, read-only arrays are passed
  // straight into `createStaticGeometryCandidate` -- this adapter makes no
  // copy of its own (CORR1 item 3: avoid the redundant double-copy;
  // `static-candidate.ts` step 6 remains the ONE defensive copy this
  // package makes before any third-party call -- RSP-6C §15).
  const positionsArray = positionAccessor.getArray();
  if (positionsArray === null) {
    throw new Error("geometry-candidate-adapter: POSITION accessor has no backing array.");
  }
  const indicesArray = indexAccessor.getArray();
  if (indicesArray === null) {
    throw new Error("geometry-candidate-adapter: INDEX accessor has no backing array.");
  }

  const outcome = await createStaticGeometryCandidate({
    identity: options.identity,
    logicalOutputIdentity: options.logicalOutputIdentity,
    geometryPreparationResult: options.geometryPreparationResult,
    mode,
    indexed: true,
    vertexCount,
    positions: positionsArray,
    indices: indicesArray,
    simplification: options.simplification,
    domainResourceBudget: options.domainResourceBudget,
    ...(options.attributeChannels !== undefined ? { attributeChannels: options.attributeChannels } : {}),
    ...(options.uvSeamLockedVertexIndices !== undefined ? { uvSeamLockedVertexIndices: options.uvSeamLockedVertexIndices } : {}),
  });

  let appliedToDocument = false;
  if (options.applyCandidateToDocument && outcome.kind === "GENERATED") {
    // CORR3 item 1 (BLOCKER fix): a glTF Accessor may be shared by
    // multiple Primitives' index slots. Calling `indexAccessor.setArray()`
    // directly would mutate data visible to every OTHER Primitive that
    // also references this same Accessor, violating this adapter's own
    // "never modify an unrelated primitive" guarantee (RSP-6C §24). So
    // instead of mutating the shared/original accessor, clone it --
    // `Property#clone()` (real `@gltf-transform/core@4.5.0` API) returns
    // an independent Accessor with its own copied backing array and the
    // same Buffer reference -- write the candidate's index buffer onto
    // that INDEPENDENT clone, and rebind ONLY this selected primitive to
    // it via `Primitive#setIndices()`. The original accessor, and every
    // other primitive that may still reference it, is left byte-for-byte
    // untouched.
    //
    // RSP-6C §24/§35 (unchanged from before CORR3): still only ever
    // touches the index accessor/binding. POSITION/NORMAL/TANGENT/
    // TEXCOORD_n/COLOR_n/custom vertex streams, materials, node
    // transforms, and skin/morph semantics remain completely untouched --
    // the vertex domain itself is never compacted or remapped by this
    // slice (RSP-6C §4/§21).
    const candidateIndexAccessor = indexAccessor.clone().setArray(new Uint32Array(outcome.candidate.indices));
    primitive.setIndices(candidateIndexAccessor);

    // Only dispose the now-unbound original accessor if this was its last
    // real consumer. `listParents()` (real `@gltf-transform/core@4.5.0`
    // API) returns every Property still holding a reference to it; the
    // Document's own Root is always one such parent and is not a real
    // consumer -- this reuses the exact same `propertyType !== Root`
    // filter glTF-Transform's own `Property#detach()` uses internally,
    // rather than inventing new disposal logic. If any non-Root parent
    // remains (another Primitive still uses this Accessor for its own
    // indices, or for any attribute), the original accessor is left
    // fully intact and is NOT disposed.
    const remainingRealConsumers = indexAccessor.listParents().filter((parent) => !(parent instanceof Root));
    if (remainingRealConsumers.length === 0) {
      indexAccessor.dispose();
    }

    appliedToDocument = true;
  }

  return { outcome, appliedToDocument };
}
