/**
 * RSP-6F-B §19-29: the glTF-specific adapter for Stage-40 "Geometry
 * Precision" -- two real, physical responsibilities, both deliberately
 * kept out of `@retrostage-prep/geometry` (which stays glTF-unaware, per
 * §19):
 *
 *  1. `resolveMeshSharedPositionQuantizationOrigin` -- resolves a
 *     deterministic, MESH-SHARED position-quantization ORIGIN (never a
 *     step; step is an explicit, recipe-authored value handled entirely
 *     by `geometry-precision-recipe.ts`) from a mesh's own sibling
 *     primitives' ORIGINAL, unmutated POSITION accessors.
 *  2. `applyGeometryPrecisionCandidateToPrimitive` -- the safe POSITION
 *     accessor clone/rebind that applies a generated
 *     `GeometryPrecisionCandidate`'s quantized positions onto ONE
 *     selected primitive, mirroring `geometry-candidate-adapter.ts`'s own
 *     already-reviewed index-accessor clone/rebind pattern exactly
 *     (§27-29), never mutating a possibly-shared accessor in place.
 *
 * CRITICAL TIMING (§19/§22/§26): `resolveMeshSharedPositionQuantizationOrigin`
 * must be called against the mesh's primitives as read from the FRESH,
 * just-parsed source `Document` -- BEFORE `prepareGeometryForPrimitive`
 * (RSP-6B) mutates the selected primitive. `geometry-candidate-worker.ts`
 * already re-parses a brand-new `Document` from the original admitted
 * bytes on every independent job invocation (see that module's own doc
 * comment, "PARSING IS DELIBERATELY DUPLICATED, NOT SHARED") and already
 * resolves `mesh`/`primitive` from `document.getRoot().listMeshes()`
 * before calling `prepareGeometryForPrimitive` -- so calling this
 * resolver with that SAME already-resolved `mesh.listPrimitives()` list,
 * at that same point in the worker, automatically and trivially satisfies
 * "independent sibling-primitive jobs resolve the same basis" (every
 * independent job reparses byte-identical original source, and nothing
 * upstream of this call has mutated anything yet).
 *
 * CRITICAL BASIS RULE -- NO PRIMITIVE-LOCAL FAIL-OPEN FALLBACK (§20):
 * every rejection branch below (`BASIS_UNAVAILABLE`/`RESOURCE_LIMIT`) is a
 * terminal outcome for Stage 40 on this primitive -- the caller must
 * never respond to a rejection by silently falling back to a
 * primitive-local (single-primitive) bounds computation. "Unknown
 * grouping" is never treated as "isolated geometry".
 *
 * ORIGIN ALGORITHM (§23): the mesh-shared source POSITION bounds MINIMUM,
 * combined component-wise across every sibling primitive's own POSITION
 * accessor minimum -- never a primitive-local bound, a wall-clock/random
 * value, a node world transform, or a baked occurrence transform. The
 * bounds MAXIMUM is also returned, as neutral geometry evidence only
 * (§55-59) -- it plays no role in the resolved origin itself.
 *
 * RESOURCE BUDGET (§24/§25): three independent, caller-supplied limits
 * (mesh primitive count; aggregate POSITION vertex count; aggregate
 * POSITION scalar count), checked using ONLY cheap `Accessor#getCount()`/
 * `Accessor#getElementSize()` metadata (both real, O(1),
 * `@gltf-transform/core@4.5.0` APIs -- verified directly against that
 * package's own compiled `dist/index.js`: `getCount()` is `array.length /
 * elementSize`, not a scan) BEFORE any full accessor array is read.
 * `Accessor#getMin()`/`Accessor#getMax()` were verified against that same
 * compiled source to be genuine O(N) scans (they materialize
 * `getArray()` and loop it) -- NOT free/cached bounds -- so they are only
 * ever called after every cheap check above has already passed (§25 "do
 * not assume an accessor bound is cheap unless verified").
 */
import { Root, type Accessor, type Primitive } from "@gltf-transform/core";

import type { GeometryPrecisionCandidate } from "@retrostage-prep/geometry";

/** RSP-6F-B §24/§54: the admitted implementation-version evidence for the mesh-shared basis-resolution ALGORITHM below -- deliberately distinct from, and independently versioned from, the pure quantizer's own `implementationVersion` (`geometry-precision-candidate.ts`'s `quantizer.implementationVersion`). A change to either must independently affect `ToolchainIdentity` (§54) -- see `geometry-precision-recipe.ts`, which is the module that actually admits this into a `CapabilityManifest` and verifies it. */
export const GEOMETRY_PRECISION_BASIS_RESOLUTION_CAPABILITY = "GEOMETRY_PRECISION_BASIS_RESOLUTION" as const;
export const GEOMETRY_PRECISION_BASIS_RESOLUTION_IMPLEMENTATION_VERSION = "rsp6f.meshSharedPositionBasisResolution.v1" as const;

/**
 * RSP-6F-B §24: a dedicated, glTF-aware resource budget for MESH-SHARED
 * basis resolution -- deliberately distinct from
 * `GeometryQuantizationResourceBudget` (`@retrostage-prep/geometry`,
 * which bounds the PURE quantization transform over one already-resolved
 * vertex domain) and from `GeometryPreservationResourceBudget`
 * (`geometry-candidate-preservation-adapter.ts`, a different concern).
 * `maxMeshPrimitiveCount` is checked before any accessor is even read;
 * the other two are checked using only cheap per-accessor metadata (see
 * this module's own doc comment).
 */
export interface GeometryPrecisionBasisResourceBudget {
  /** Maximum number of primitives the mesh may contain. Checked first, with zero accessor reads. */
  readonly maxMeshPrimitiveCount: number;
  /** Maximum combined vertex count across every sibling primitive's own POSITION accessor. */
  readonly maxAggregatePositionVertexCount: number;
  /** Maximum combined scalar (component) count across every sibling primitive's own POSITION accessor (normally `3 * maxAggregatePositionVertexCount`, but supplied independently -- mirrors `GeometryQuantizationResourceBudget`'s own independent `maxVertexCount`/`maxScalarCount` pair). */
  readonly maxAggregatePositionScalarCount: number;
}

/**
 * RSP-6F-B §23/§55-59: the real, measured mesh-shared source POSITION
 * bounds this resolution was derived from -- neutral geometry evidence
 * only (never reinterpreted as a "small/large/hero" category by this
 * module or any caller in this slice).
 */
export interface GeometryPrecisionMeshSharedPositionBounds {
  readonly min: readonly [number, number, number];
  readonly max: readonly [number, number, number];
}

/**
 * RSP-6F-B §20/§24: an explicit discriminated outcome -- mirrors
 * `GeometryCandidatePreservationAttributeExtractionResolution`'s own
 * `READY`/`INPUT_UNAVAILABLE`/`RESOURCE_LIMIT` shape
 * (`geometry-candidate-preservation-adapter.ts`), renaming
 * `INPUT_UNAVAILABLE` to the more specific `BASIS_UNAVAILABLE` for this
 * module's own domain. Never an exception for an expected
 * unavailable/over-budget mesh.
 */
export type GeometryPrecisionBasisResolution =
  | {
      readonly kind: "READY";
      /** The resolved mesh-shared quantization origin: the component-wise minimum of every sibling primitive's own POSITION accessor minimum (§23). */
      readonly origin: readonly [number, number, number];
      readonly bounds: GeometryPrecisionMeshSharedPositionBounds;
    }
  | { readonly kind: "BASIS_UNAVAILABLE"; readonly reason: string }
  | { readonly kind: "RESOURCE_LIMIT"; readonly reason: string };

/**
 * RSP-6F-B §19-26: resolves the mesh-shared position-quantization origin
 * for `meshPrimitives` -- every primitive of ONE parent mesh, as read
 * from the immutable, freshly-parsed source `Document` (the caller --
 * `geometry-candidate-worker.ts` -- already holds this exact list via
 * `mesh.listPrimitives()`, mirroring
 * `computeGeometryPreservationMaterialBoundaryInput`'s own
 * `meshPrimitives: readonly Primitive[]` parameter convention). A
 * primitive with no POSITION attribute contributes nothing to the bounds
 * but does NOT make the mesh's basis unavailable by itself -- only when
 * NO primitive in the mesh has a POSITION accessor at all is the result
 * `BASIS_UNAVAILABLE` (§20: this is a real mesh-wide answer computed once
 * for every relevant sibling, never an isolated per-primitive fallback).
 */
/**
 * RSP-6F-B CORR1 (Blocker B3): converts an `Accessor#getMin()`/`getMax()`
 * output array into a real, validated 3-component tuple -- never a broad
 * unsafe cast. `Accessor#getMin()`/`getMax()` are typed as `number[]`
 * (unbounded) even though a POSITION (VEC3) accessor always yields
 * exactly 3 components in practice; this performs the real runtime check
 * that lets the compiler (and this module's own "fail visibly, never
 * invent a basis" discipline, per this file's own doc comment) treat the
 * result as the fixed 3-component tuple it is validated to be. Returns
 * `undefined` -- never a fabricated `0`/`NaN` filler -- when the
 * invariant does not hold, so the caller can fail closed exactly like
 * every other rejection branch in `resolveMeshSharedPositionQuantizationOrigin`.
 */
function toValidatedVec3Components(values: readonly number[]): readonly [number, number, number] | undefined {
  if (values.length !== 3) {
    return undefined;
  }
  const [x, y, z] = values;
  if (x === undefined || y === undefined || z === undefined) {
    return undefined;
  }
  return [x, y, z];
}

export function resolveMeshSharedPositionQuantizationOrigin(
  meshPrimitives: readonly Primitive[],
  resourceBudget: GeometryPrecisionBasisResourceBudget,
): GeometryPrecisionBasisResolution {
  if (meshPrimitives.length > resourceBudget.maxMeshPrimitiveCount) {
    return {
      kind: "RESOURCE_LIMIT",
      reason:
        `mesh has ${String(meshPrimitives.length)} primitive(s), exceeding resourceBudget.maxMeshPrimitiveCount ` +
        `(${String(resourceBudget.maxMeshPrimitiveCount)}) -- rejected before any accessor was read.`,
    };
  }

  // Cheap, O(1)-per-primitive metadata accumulation only
  // (`getCount()`/`getElementSize()` -- never `getArray()`/`getMin()`/
  // `getMax()` yet, §24/§25).
  const positionAccessors: Accessor[] = [];
  let aggregateVertexCount = 0;
  let aggregateScalarCount = 0;
  for (const primitive of meshPrimitives) {
    const positionAccessor = primitive.getAttribute("POSITION");
    if (positionAccessor === null) {
      continue;
    }
    positionAccessors.push(positionAccessor);
    const vertexCount = positionAccessor.getCount();
    aggregateVertexCount += vertexCount;
    aggregateScalarCount += vertexCount * positionAccessor.getElementSize();
  }

  if (aggregateVertexCount > resourceBudget.maxAggregatePositionVertexCount) {
    return {
      kind: "RESOURCE_LIMIT",
      reason:
        `mesh-shared POSITION accessors carry ${String(aggregateVertexCount)} vertices in aggregate (cheap accessor metadata only), ` +
        `exceeding resourceBudget.maxAggregatePositionVertexCount (${String(resourceBudget.maxAggregatePositionVertexCount)}) -- ` +
        `rejected before any accessor array was read.`,
    };
  }
  if (aggregateScalarCount > resourceBudget.maxAggregatePositionScalarCount) {
    return {
      kind: "RESOURCE_LIMIT",
      reason:
        `mesh-shared POSITION accessors carry ${String(aggregateScalarCount)} scalar components in aggregate (cheap accessor metadata only), ` +
        `exceeding resourceBudget.maxAggregatePositionScalarCount (${String(resourceBudget.maxAggregatePositionScalarCount)}) -- ` +
        `rejected before any accessor array was read.`,
    };
  }

  if (positionAccessors.length === 0) {
    return {
      kind: "BASIS_UNAVAILABLE",
      reason:
        "no primitive in this mesh has a POSITION accessor; a mesh-shared quantization origin cannot be derived (RSP-6F-B §20: " +
        "never falls back to a primitive-local or synthetic origin).",
    };
  }

  // Only now, once every cheap check above has passed, is each
  // qualifying accessor's backing array actually scanned
  // (`Accessor#getMin()`/`getMax()` -- confirmed genuine O(N) scans, not
  // cached bounds, §25).
  const min: [number, number, number] = [Infinity, Infinity, Infinity];
  const max: [number, number, number] = [-Infinity, -Infinity, -Infinity];
  const localMin: number[] = [0, 0, 0];
  const localMax: number[] = [0, 0, 0];
  for (const positionAccessor of positionAccessors) {
    positionAccessor.getMin(localMin);
    positionAccessor.getMax(localMax);
    const localMinVec3 = toValidatedVec3Components(localMin);
    const localMaxVec3 = toValidatedVec3Components(localMax);
    if (localMinVec3 === undefined || localMaxVec3 === undefined) {
      return {
        kind: "BASIS_UNAVAILABLE",
        reason:
          "a POSITION accessor's getMin()/getMax() did not produce exactly 3 numeric components -- internal invariant " +
          "violation; a mesh-shared quantization origin cannot be derived (RSP-6F-B fails closed rather than inventing a basis).",
      };
    }
    min[0] = Math.min(min[0], localMinVec3[0]);
    min[1] = Math.min(min[1], localMinVec3[1]);
    min[2] = Math.min(min[2], localMinVec3[2]);
    max[0] = Math.max(max[0], localMaxVec3[0]);
    max[1] = Math.max(max[1], localMaxVec3[1]);
    max[2] = Math.max(max[2], localMaxVec3[2]);
  }

  if (!min.every((value) => Number.isFinite(value)) || !max.every((value) => Number.isFinite(value))) {
    return {
      kind: "BASIS_UNAVAILABLE",
      reason:
        "every candidate POSITION accessor in this mesh has zero finite component values; a finite mesh-shared quantization " +
        "origin cannot be derived (RSP-6F-B fails closed rather than propagating a non-finite origin).",
    };
  }

  return {
    kind: "READY",
    origin: [min[0], min[1], min[2]],
    bounds: { min: [min[0], min[1], min[2]], max: [max[0], max[1], max[2]] },
  };
}

/**
 * RSP-6F-B §27-29: the safe POSITION accessor clone/rebind that applies a
 * generated `GeometryPrecisionCandidate`'s quantized positions onto ONE
 * selected primitive. Mirrors `geometry-candidate-adapter.ts`'s own
 * already-reviewed index-accessor clone/rebind pattern exactly (CORR3
 * item 1's "never mutate a possibly-shared accessor in place" discipline,
 * applied here to POSITION instead of the index accessor): the ORIGINAL
 * POSITION accessor -- which another, unrelated primitive may still
 * reference -- is never mutated via `setArray()` in place. Instead, a
 * CLONE receives the candidate's quantized positions and ONLY the
 * selected `primitive` is rebound to it (`Primitive#setAttribute()`); the
 * original accessor is disposed only when this rebind was its last real
 * (non-`Root`) consumer.
 *
 * POSITION-only physical scope (§30-34): this function never reads or
 * touches NORMAL/TANGENT/TEXCOORD_n/COLOR_n/custom attributes, indices,
 * materials, node transforms, or skin/morph data -- those remain
 * byte/value-unchanged by construction, simply because nothing here
 * references them.
 */
export function applyGeometryPrecisionCandidateToPrimitive(primitive: Primitive, candidate: GeometryPrecisionCandidate): void {
  const originalPositionAccessor = primitive.getAttribute("POSITION");
  if (originalPositionAccessor === null) {
    throw new Error(
      "geometry-precision-adapter: primitive has no POSITION accessor; caller must not invoke this for a structurally invalid primitive.",
    );
  }

  // `Property#clone()` (real `@gltf-transform/core@4.5.0` API, already
  // relied on by `geometry-candidate-adapter.ts`) returns an independent
  // Accessor with its own copied backing array. Writing the candidate's
  // quantized positions onto that clone -- via an independent defensive
  // copy of `candidate.positions`, never the candidate's own owned buffer
  // reference directly -- and rebinding ONLY `primitive` to it leaves the
  // original accessor, and every other primitive that may still reference
  // it, byte-for-byte untouched.
  const clonedPositionAccessor = originalPositionAccessor.clone().setArray(new Float32Array(candidate.positions));
  primitive.setAttribute("POSITION", clonedPositionAccessor);

  // Only dispose the now-unbound original accessor if this was its last
  // real consumer -- identical `listParents().filter(!(instanceof Root))`
  // discipline as `geometry-candidate-adapter.ts`'s own index-accessor
  // disposal, reused verbatim rather than inventing new disposal logic.
  const remainingRealConsumers = originalPositionAccessor.listParents().filter((parent) => !(parent instanceof Root));
  if (remainingRealConsumers.length === 0) {
    originalPositionAccessor.dispose();
  }
}
