/**
 * RSP-6F-B §14: the real `QuantizeGeometryPositions`
 * `ProcessingOperationDefinition` this package registers with
 * `@retrostage-prep/processing-ir` for the Stage-40 Geometry Precision
 * work `geometry-precision-adapter.ts`/`geometry-precision-recipe.ts`/
 * `geometry-candidate-worker.ts` implement. Mirrors
 * `geometry-candidate-operation-definition.ts`'s own shape and discipline
 * exactly (§14 "do not hide Geometry Precision inside the RSP-6C topology
 * operation" -- this is its own, separate, honestly-declared operation):
 * a THIN, HONEST declaration that lets a real `AssetTranslationPlan`
 * reason about WHEN this operation may run, never a re-implementation of
 * HOW quantization itself works (that remains
 * `@retrostage-prep/geometry`'s `createGeometryPrecisionCandidate`).
 *
 * OPERATION TYPE NAME (§14): `"QuantizeGeometryPositions"` -- the exact
 * equivalent vocabulary `@retrostage-prep/processing-ir`'s own
 * `technical-repair.ts` Source-18 worked example anticipates for this
 * operation family (never `"SimplifyMesh"`, which is RSP-6C's own,
 * separate, already-registered topology operation).
 *
 * STAGE: `GEOMETRY_ATTRIBUTES` (id 40, `stages.ts`) -- the real Stage-40
 * this whole milestone is named for, strictly AFTER `TOPOLOGY` (id 30) in
 * `stages.ts`'s canonical numeric order. This is what guarantees
 * `resolveAssetTranslationPlan` always plans any `TOPOLOGY`-stage
 * operation (`SimplifyMesh`/`GeometrySafeTechnicalCleanup`) strictly
 * before this one -- unlike the SAME-stage `SimplifyMesh`/
 * `GeometrySafeTechnicalCleanup` ordering ambiguity documented in that
 * sibling module (author-order-preserving stable sort only WITHIN a
 * stage), a DIFFERENT-stage ordering (`TOPOLOGY` < `GEOMETRY_ATTRIBUTES`)
 * IS planner-enforced by `stages.ts`'s own numeric comparison. The real
 * RSP-6B-then-RSP-6C-then-RSP-6F execution guarantee this milestone
 * requires is still enforced entirely by `geometry-candidate-worker.ts`'s
 * own internal call sequence within one bounded worker execution (§22),
 * never by the planner alone -- the planner-level stage ordering is a
 * necessary, but not sufficient, half of that guarantee.
 *
 * SEMANTIC CLASS: `BAKED_ASSET_OPERATION` -- this operation produces real,
 * baked output geometry evidence (a `GeometryPrecisionCandidate`), the
 * same class every other real geometry-domain operation in this
 * repository (`SimplifyMesh`, `GeometrySafeTechnicalCleanup`) already
 * uses; never `PREVIEW_ONLY`/`DOWNSTREAM_SUGGESTION`.
 *
 * PRECONDITION: reuses {@link GEOMETRY_CANDIDATE_READY_FOR_SIMPLIFICATION_FACT}
 * (`geometry-candidate-operation-definition.ts`) rather than inventing a
 * second, parallel readiness fact -- RSP-6F-B §11 requires Stage 40 to
 * run only once real RSP-6B preparation has actually completed (the same
 * planning-time readiness signal `SimplifyMesh` itself already requires;
 * §11's own NOT_READY_FOR_SIMPLIFICATION/UNSUPPORTED_PRIMITIVE/
 * RESOURCE_LIMIT/etc. terminal-outcome discipline is enforced at RUNTIME
 * by the worker's own real outcome checks, never by this planning-time
 * fact alone -- mirrors `SimplifyMesh`'s own "a planner-level fact is NOT
 * a substitute for the runtime evidence" discipline exactly).
 * `onUnsatisfiedPrecondition: "BLOCK"`.
 *
 * INVALIDATES (§35-43): `"tangents"` -- the STORED tangent values remain
 * byte-unchanged (§30-34 "no tangent regeneration"), but any CACHED
 * evidence of tangent CORRECTNESS relative to the (now quantized)
 * geometry is stale (§30-34 "truthful tangent-staleness invalidation
 * metadata is required" -- this is exactly the same "both simultaneously
 * true, different vocabularies" pattern `geometry-candidate-operation-
 * definition.ts`'s own doc comment already establishes for this identical
 * tag). `"geometryPositionBounds"`/`"geometrySilhouetteEvidence"`/
 * `"geometryPreviewCache"`/`"geometryPositionMetrics"` -- all four are
 * real, position-VALUE-derived caches this operation's whole purpose is
 * to change (§35 "audit whether tangents/position-derived metrics/
 * bounds/silhouette evidence/preview cache are invalidated"). Deliberately
 * EXCLUDES `"geometryTriangleCount"`/`"geometryVertexCount"`/
 * `"topologyMetrics"` (§35 "do NOT invalidate ... merely because
 * positions changed unless existing semantics say so") -- this operation
 * changes position VALUES only, never triangle/vertex COUNT or index
 * connectivity, so those three caches remain genuinely valid.
 *
 * PRESERVES (§30-34): `"positions"` is preserved in the RSP-6C/asset-
 * semantics sense -- the attribute is never DROPPED, only its VALUES
 * change (§35-43 "the Stage-40 operation preserves the POSITION feature
 * (changes values, doesn't drop it)" -- an explicit, deliberate
 * `preserves`/`invalidates` distinction, not a contradiction: see the
 * sibling `SimplifyMesh` operation's own doc comment for the same
 * "simultaneously preserved-as-a-feature and invalidated-as-a-cache"
 * pattern). `"normals"`/`"tangents"`/`"uvSets"`/`"vertexColors"`/
 * `"customAttributes"` are all genuinely byte-for-byte untouched (§30-34
 * POSITION-only physical scope -- nothing here ever reads or writes any
 * other attribute semantic). `"skinJointsWeights"`/`"morphTargets"` are
 * genuinely untouched (§34 "skin/morph remain fully out of scope" --
 * JOINTS_n/WEIGHTS_n/morph POSITION/NORMAL/TANGENT are never read or
 * written by this operation), declared explicitly here even though the
 * sibling `SimplifyMesh` operation does not bother, because this
 * milestone's own spec calls out skin/morph scope explicitly enough to
 * warrant an equally explicit declaration. `"instancing"` mirrors
 * `SimplifyMesh`'s own precedent (node/scene graph untouched).
 *
 * LOSS DIMENSIONS (§35-43): `["geometry", "silhouette"]` -- quantization
 * changes position VALUES by construction (`"geometry"`), and MAY change
 * the outline/silhouette (`"silhouette"`) -- declaring a possible loss
 * dimension is not a claim that this operation MEASURES that loss (the
 * quantitative preservation-evidence measurement remains RSP-6E's own
 * job, via `evaluateGeometryCandidatePreservation`, reused not
 * duplicated -- §43). Deliberately excludes `"uv"` (RSP-6C's own
 * `SimplifyMesh` declares `"uv"` because topology/index changes can shift
 * UV interpolation across a changed triangle -- this operation never
 * touches indices or UV values at all, so UV interpolation across any
 * one triangle is unaffected by this operation specifically).
 *
 * DETERMINISM CLASS: `LOGICALLY_DETERMINISTIC` -- mirrors RSP-6F-A's own
 * pure quantizer's determinism class (`geometry-precision-candidate.ts`'s
 * `quantizer.determinismClass`) and the sibling `SimplifyMesh` operation
 * (never `BITWISE_DETERMINISTIC` without independent cross-host proof).
 */
import {
  createInvalidationTags,
  createPreconditionRequirement,
  createProcessingOperationDefinition,
  type ProcessingOperationDefinition,
} from "@retrostage-prep/processing-ir";

import { GEOMETRY_POSITION_QUANTIZATION_CAPABILITY } from "@retrostage-prep/geometry";

import { GEOMETRY_CANDIDATE_READY_FOR_SIMPLIFICATION_FACT } from "./geometry-candidate-operation-definition.ts";

/** RSP-6F-B §14: the exact, reused-not-invented Stage-40 operation type name -- see this module's own doc comment. */
export const QUANTIZE_GEOMETRY_POSITIONS_OPERATION_TYPE = "QuantizeGeometryPositions" as const;

/**
 * The `CapabilityManifest` key a trusted caller must admit before
 * `QuantizeGeometryPositions` may ever appear in a resolved
 * `AssetTranslationPlan` -- reused, unmodified, from RSP-6F-A's own
 * `GEOMETRY_POSITION_QUANTIZATION_CAPABILITY` (`@retrostage-prep/geometry`'s
 * `geometry-precision-version.ts`), re-exported under this module's own
 * name so callers of this operation-definition module never need to
 * import `@retrostage-prep/geometry` directly just to reference it -- a
 * single real capability name, never a second, competing one for the
 * same quantizer.
 */
export const QUANTIZE_GEOMETRY_POSITIONS_CAPABILITY = GEOMETRY_POSITION_QUANTIZATION_CAPABILITY;

/**
 * Stage `GEOMETRY_ATTRIBUTES`: the real `QuantizeGeometryPositions`
 * operation definition. See this module's own doc comment for the full
 * reasoning behind every field below.
 */
export function createQuantizeGeometryPositionsOperationDefinition(): ProcessingOperationDefinition {
  return createProcessingOperationDefinition({
    operationType: QUANTIZE_GEOMETRY_POSITIONS_OPERATION_TYPE,
    stage: "GEOMETRY_ATTRIBUTES",
    semanticClass: "BAKED_ASSET_OPERATION",
    preconditions: [createPreconditionRequirement(GEOMETRY_CANDIDATE_READY_FOR_SIMPLIFICATION_FACT)],
    onUnsatisfiedPrecondition: "BLOCK",
    invalidates: createInvalidationTags(["tangents", "geometryPositionBounds", "geometrySilhouetteEvidence", "geometryPreviewCache", "geometryPositionMetrics"]),
    preserves: ["positions", "normals", "tangents", "uvSets", "vertexColors", "customAttributes", "skinJointsWeights", "morphTargets", "instancing"],
    lossDimensions: ["geometry", "silhouette"],
    determinismClass: "LOGICALLY_DETERMINISTIC",
    implementationCapability: QUANTIZE_GEOMETRY_POSITIONS_CAPABILITY,
  });
}
