/**
 * RSP-6B prompt §14, corrected by RSP-6B CORR1 blocker 3 (Source 18 stage
 * ownership, 2026-09-24): the two honest `ProcessingOperationDefinition`s
 * this milestone registers with `@retrostage-prep/processing-ir` for the
 * geometry-preparation (normalization + safe technical repair) work this
 * package's `geometry-preparation-adapter.ts` actually implements.
 *
 * CORR1 correction: this used to be ONE operation
 * (`GeometryPreparationNormalizeAndRepair`) registered entirely at stage
 * `NORMALIZE`, even though it also performs degenerate-triangle removal
 * and unreferenced-vertex pruning -- independent review correctly found
 * that canonical Source 18 assigns units/axis/handedness/transform
 * conversion to `NORMALIZE` and prune/dedup/topology repair to
 * `TOPOLOGY`, and "use the earlier stage for the whole composite
 * operation" is not an acceptable way to reconcile that. This module now
 * registers TWO operations instead:
 *
 *  - {@link GEOMETRY_NORMALIZE_COORDINATES_OPERATION_TYPE} (stage
 *    `NORMALIZE`) -- covers only the coordinate-basis-normalization
 *    repair kind (`prepareGeometry`'s `COORDINATE_BASIS_NORMALIZATION`
 *    assessment).
 *  - {@link GEOMETRY_SAFE_TECHNICAL_CLEANUP_OPERATION_TYPE} (stage
 *    `TOPOLOGY`) -- covers the two safe-cleanup repair kinds
 *    (`DEGENERATE_TRIANGLE_REMOVAL`, `UNREFERENCED_VERTEX_PRUNE`).
 *
 * `NORMALIZE` (stage id 10) always sorts before `TOPOLOGY` (stage id 30)
 * in a resolved `AssetTranslationPlan` (`stages.ts`'s own canonical
 * numeric order) -- this is what actually enforces coordinate
 * normalization happening before topology cleanup at the processing-ir
 * planning level now, rather than relying on internal sub-step ordering
 * inside one operation to imply it. The FORMAT-NEUTRAL `prepareGeometry`
 * pure function itself is unchanged by this split -- it remains one
 * function that assesses and (optionally) applies every implemented
 * repair kind together, because a caller invoking the real glTF adapter
 * still calls `prepareGeometryForPrimitive` once per primitive; this
 * split only affects how the two *categories* of repair this operation
 * performs are DECLARED to processing-ir's planner, not how the pure
 * package itself is implemented or invoked.
 *
 * Both definitions are THIN, HONEST declarations -- neither distorts
 * `TechnicalRepairRegistry` (exact invalidation-tag matching for
 * planner-inserted repairs triggered by a DIFFERENT operation's
 * invalidation) into a source-condition classifier (RSP-6B §14 explicit
 * warning); the real per-repair AUTO_SAFE/REVIEW_REQUIRED/UNSAFE_TO_REPAIR
 * disposition logic stays entirely owned by
 * `@retrostage-prep/geometry`'s `GeometryRepairAssessment`
 * (`repair-assessment.ts`). These definitions exist only so a real
 * `AssetTranslationPlan` can honestly reason about WHEN each category of
 * work may run (stage/preconditions/capability), not to re-decide HOW it
 * decides what to repair.
 *
 * `lossDimensions: []` on both is a deliberate, meaningful choice, not an
 * oversight: every technical repair RSP-6B actually applies (a no-op
 * coordinate normalization, or the two provably-safe cleanup operations)
 * is, by construction, lossless along every governed `LossDimension` --
 * it changes nothing a viewer could perceive (RSP-6B §12: a triangle-
 * count reduction here is proven technical-degeneracy removal, never a
 * simplification/quality trade-off). `preserves` on each lists only the
 * `PreservationFeature`s that operation is actually capable of touching
 * without silently dropping (RSP-6B §5/§10) -- it does not list features
 * that operation never touches at all (skinJointsWeights/morphTargets/
 * animations/cameras/lights, all of which the pure package's own
 * disposition logic already refuses to mutate -- see
 * `repair-assessment.ts`'s preservation-sensitive gating).
 */
import {
  createInvalidationTags,
  createPreconditionRequirement,
  createProcessingOperationDefinition,
  type ProcessingOperationDefinition,
} from "@retrostage-prep/processing-ir";

/** This milestone's coordinate-normalization operation type -- distinct from any future RSP-6C `SimplifyMesh`-style operation type, which this definition never claims to be. */
export const GEOMETRY_NORMALIZE_COORDINATES_OPERATION_TYPE = "GeometryNormalizeCoordinates" as const;

/** This milestone's safe-technical-cleanup operation type (degenerate-triangle removal + unreferenced-vertex pruning). */
export const GEOMETRY_SAFE_TECHNICAL_CLEANUP_OPERATION_TYPE = "GeometrySafeTechnicalCleanup" as const;

/** The `CapabilityManifest` key a trusted caller must admit before the coordinate-normalization operation may ever appear in a resolved `AssetTranslationPlan` (RSP-4/processing-ir capability-resolution discipline; fails closed when unadmitted -- `resolveCapability`). */
export const GEOMETRY_NORMALIZE_COORDINATES_CAPABILITY = "GEOMETRY_NORMALIZE_COORDINATES" as const;

/** The `CapabilityManifest` key a trusted caller must admit before the safe-technical-cleanup operation may ever appear in a resolved `AssetTranslationPlan`. */
export const GEOMETRY_SAFE_TECHNICAL_CLEANUP_CAPABILITY = "GEOMETRY_SAFE_TECHNICAL_CLEANUP" as const;

/** The one `PlanningFacts` entry both operations require: that the primitive's RSP-6A structural/semantic analysis has already run (RSP-6B §4 reuses RSP-6A evidence, never re-derives it; the precondition makes that reuse an enforced planning-time fact, never an assumption). Shared by both operations -- they consume the same upstream RSP-6A evidence. */
export const GEOMETRY_PREPARATION_REQUIRED_FACT = "geometry.rsp6a.semanticsAnalyzed" as const;

/**
 * Stage `NORMALIZE`: covers only `prepareGeometry`'s
 * `COORDINATE_BASIS_NORMALIZATION` assessment/repair kind. `invalidates`
 * lists only `geometryCoordinateBasis` -- this operation never changes
 * vertex/triangle counts (RSP-6B's coordinate conversion never removes or
 * adds geometry, only transforms it).
 */
export function createGeometryNormalizeCoordinatesOperationDefinition(): ProcessingOperationDefinition {
  return createProcessingOperationDefinition({
    operationType: GEOMETRY_NORMALIZE_COORDINATES_OPERATION_TYPE,
    stage: "NORMALIZE",
    semanticClass: "BAKED_ASSET_OPERATION",
    preconditions: [createPreconditionRequirement(GEOMETRY_PREPARATION_REQUIRED_FACT)],
    onUnsatisfiedPrecondition: "BLOCK",
    invalidates: createInvalidationTags(["geometryCoordinateBasis"]),
    preserves: ["positions", "normals", "tangents", "instancing"],
    lossDimensions: [],
    // Coordinate-basis conversion math is exact floating-point arithmetic
    // over caller-supplied inputs (no RNG, no timing, no platform-
    // dependent parallelism) -- reproducible given the same input on the
    // same toolchain, but not asserted bit-identical across every
    // possible host (RSP-6B §21 explicitly warns against asserting exact
    // byte/float equality of a derived re-encoding), hence
    // LOGICALLY_DETERMINISTIC rather than BITWISE_DETERMINISTIC.
    determinismClass: "LOGICALLY_DETERMINISTIC",
    implementationCapability: GEOMETRY_NORMALIZE_COORDINATES_CAPABILITY,
  });
}

/**
 * Stage `TOPOLOGY`: covers `prepareGeometry`'s `DEGENERATE_TRIANGLE_REMOVAL`
 * and `UNREFERENCED_VERTEX_PRUNE` assessment/repair kinds. `invalidates`
 * lists the vertex/triangle count tags this cleanup can actually change --
 * never `geometryCoordinateBasis`, which this operation never touches.
 */
export function createGeometrySafeTechnicalCleanupOperationDefinition(): ProcessingOperationDefinition {
  return createProcessingOperationDefinition({
    operationType: GEOMETRY_SAFE_TECHNICAL_CLEANUP_OPERATION_TYPE,
    stage: "TOPOLOGY",
    semanticClass: "BAKED_ASSET_OPERATION",
    preconditions: [createPreconditionRequirement(GEOMETRY_PREPARATION_REQUIRED_FACT)],
    onUnsatisfiedPrecondition: "BLOCK",
    invalidates: createInvalidationTags(["geometryVertexCount", "geometryTriangleCount"]),
    preserves: ["positions", "normals", "tangents", "uvSets", "vertexColors", "customAttributes", "instancing"],
    lossDimensions: [],
    // Pure index-arithmetic cleanup (repeated-index triangle removal,
    // cascading unreferenced-vertex prune) over caller-supplied inputs --
    // no RNG, no timing dependence, no platform-dependent parallelism.
    // Kept LOGICALLY_DETERMINISTIC rather than BITWISE_DETERMINISTIC for
    // the same reason as the coordinate-normalization operation above:
    // real application also depends on the format-specific adapter's own
    // accessor/typed-array construction, which this definition does not
    // itself claim to be bit-identical across every possible host.
    determinismClass: "LOGICALLY_DETERMINISTIC",
    implementationCapability: GEOMETRY_SAFE_TECHNICAL_CLEANUP_CAPABILITY,
  });
}
