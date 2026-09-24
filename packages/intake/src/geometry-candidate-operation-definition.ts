/**
 * RSP-6C §33: the real `SimplifyMesh` `ProcessingOperationDefinition` this
 * package registers with `@retrostage-prep/processing-ir` for the static-
 * geometry-candidate work `geometry-candidate-adapter.ts`/
 * `geometry-candidate-worker.ts` actually implement. Mirrors
 * `geometry-preparation-operation-definition.ts`'s own shape and
 * discipline exactly: a THIN, HONEST declaration -- it does not distort
 * `TechnicalRepairRegistry` or duplicate `@retrostage-prep/geometry`'s
 * own real disposition/outcome logic (`static-candidate.ts`'s own
 * `createStaticGeometryCandidate`); it exists only so a real
 * `AssetTranslationPlan` can honestly reason about WHEN this operation may
 * run (stage/preconditions/capability), not to re-decide HOW simplification
 * itself works.
 *
 * OPERATION TYPE NAME (RSP-6C §33 "reuse exact vocabulary name, don't
 * invent an almost-equivalent second name"): `"SimplifyMesh"` is not a
 * name this package invented -- it is the literal string
 * `@retrostage-prep/processing-ir`'s own `technical-repair.ts` already
 * uses in its canonical Source-18 worked example ("SimplifyMesh
 * invalidates 'tangents' -> a registered repair (RegenerateTangents) must
 * be inserted"), confirming it is the established, correct vocabulary
 * term to reuse here, not a name this milestone is free to bikeshed.
 *
 * STAGE: `TOPOLOGY` -- this operation changes triangle connectivity
 * (RSP-6C §3/§4), the same stage `GeometrySafeTechnicalCleanup` already
 * occupies. CORR1 (2026-09-24) item 9 CORRECTION: the claim this doc
 * comment previously made here -- that RSP-6C §25's "run RSP-6B
 * preparation ... THEN run RSP-6C simplification" ordering is "enforced
 * at the planning level" -- was misleading and has been removed. What IS
 * true, and IS planner-enforced: `stages.ts`'s canonical numeric order
 * places `TOPOLOGY` strictly after `NORMALIZE`, so
 * `GeometryNormalizeCoordinates` (a different, earlier stage) is always
 * planned before EITHER TOPOLOGY-stage operation. What is NOT
 * planner-enforced: the relative order BETWEEN this operation and its
 * same-stage TOPOLOGY sibling, `GeometrySafeTechnicalCleanup`.
 * `resolveAssetTranslationPlan`'s own sort is a STABLE sort by stage
 * number only -- confirmed empirically
 * (`geometry-candidate-operation-definition.test.ts`'s own `buildResolvedRecipeFixture`
 * comment records the exact observation) -- so it preserves whatever
 * relative order the two same-stage operations were AUTHORED in; it never
 * reorders them relative to each other. The real RSP-6B-then-RSP-6C
 * execution guarantee RSP-6C §25 actually requires is enforced entirely
 * by `geometry-candidate-worker.ts`'s own internal call sequence (real
 * RSP-6B preparation, then, only once it reports
 * `readyForDownstreamSimplification === true`, real RSP-6C candidate
 * generation, inside one bounded worker execution) -- never by the
 * planner, and a recipe author who authors `SimplifyMesh` before
 * `GeometrySafeTechnicalCleanup` within the shared TOPOLOGY stage gets
 * exactly that (wrong) authored order back in the resolved plan, with no
 * planner-level correction.
 *
 * PRECONDITION (RSP-6C §33): the one real RSP-6B readiness planning fact,
 * {@link GEOMETRY_CANDIDATE_READY_FOR_SIMPLIFICATION_FACT} -- a
 * repository-consistent semantic equivalent of
 * `geometry.rsp6b.readyForDownstreamSimplification`. A planner-level fact
 * is NOT a substitute for the runtime evidence
 * `createStaticGeometryCandidate`/`createStaticGeometryCandidateForPrimitive`
 * itself re-checks from the real, supplied `GeometryPreparationResult`
 * (RSP-6C §33 "Runtime worker MUST still verify the actual preparation
 * result") -- this precondition only lets the PLANNER refuse to schedule
 * `SimplifyMesh` at all when nothing upstream has even claimed readiness
 * yet; it can never make the real worker skip its own re-check.
 * `onUnsatisfiedPrecondition: "BLOCK"` (RSP-6C §33 explicit instruction).
 *
 * INVALIDATES / PRESERVES (RSP-6C §34/§35/§36) -- deliberately DISTINCT
 * vocabularies serving different purposes, not a contradiction:
 * `invalidates` (`invalidation.ts`'s opaque cache-staleness TAG set,
 * consumed by `workspace-storage`'s `evaluateDeclaredInvalidation`) marks
 * which CACHED derived data becomes stale; `preserves` (the closed
 * `PreservationFeature` vocabulary) declares which structural feature
 * CATEGORIES this operation does not silently drop from the output. Both
 * `"tangents"` as an invalidation tag AND `"tangents"` as a preserved
 * feature are simultaneously true and non-contradictory: the raw tangent
 * attribute VALUES remain present, byte-for-byte, in the candidate's
 * unchanged vertex domain (RSP-6C §35 "leave all prepared vertex streams
 * untouched" -- `preserves`), but any CACHED result computed from the OLD
 * triangulation's tangent basis is stale now that topology changed (RSP-6C
 * §36 "honestly invalidate tangent correctness where required" --
 * `invalidates`). CORR3 item 3: `"geometryTriangleCount"` is invalidated
 * because this is the one operation that actually changes it (RSP-6C §4),
 * but it is a NARROW, specific-count tag -- not a substitute for the
 * broader canonical `"topologyMetrics"` tag this module's own doc comment
 * already cites as one of Source 18 S9's representative examples for
 * exactly this kind of operation. `evaluateDeclaredInvalidation` matches
 * by EXACT tag membership (`invalidation.ts`'s own doc comment), so any
 * cache keyed on the broader topology-metrics tag rather than the
 * narrower triangle-count tag would have gone stale, undetected, without
 * also declaring `"topologyMetrics"` here. Both are declared together:
 * `"geometryTriangleCount"` for the specific count/evidence cache,
 * `"topologyMetrics"` for any broader topology-derived evidence. The
 * STORED vertex count (`"geometryVertexCount"`) is NOT invalidated,
 * because it never changes (RSP-6C §4/§21 -- index-only, no vertex
 * compaction).
 *
 * LOSS DIMENSIONS (RSP-6C §34 "Do NOT claim zero loss dimensions"):
 * `["geometry", "silhouette", "uv"]` -- topology reduction changes
 * geometry by construction; MAY change the outline/silhouette; MAY affect
 * UV interpolation/seam behavior even though the original UV VALUES
 * remain stored unchanged (declaring a possible loss dimension is not the
 * same as claiming RSP-6C measured it -- RSP-6C §34 "Do NOT claim RSP-6C
 * measured silhouette/UV damage": that quantified measurement is RSP-6E's
 * own future work, deferred, never fabricated here).
 *
 * DETERMINISM CLASS: `LOGICALLY_DETERMINISTIC`, never `BITWISE_DETERMINISTIC`
 * (RSP-6C §19/§37 -- the admitted meshoptimizer baseline algorithm is
 * reproducible given the same input on the same toolchain, but this
 * package never claims byte-identical output across every possible host
 * without independent proof).
 */
import {
  createInvalidationTags,
  createPreconditionRequirement,
  createProcessingOperationDefinition,
  type ProcessingOperationDefinition,
} from "@retrostage-prep/processing-ir";

/** RSP-6C §33: the exact, reused-not-invented operation type name -- see this module's own doc comment. */
export const SIMPLIFY_MESH_OPERATION_TYPE = "SimplifyMesh" as const;

/** The `CapabilityManifest` key a trusted caller must admit before `SimplifyMesh` may ever appear in a resolved `AssetTranslationPlan` (RSP-6C §19's own real semantic capability name, reused from `meshoptimizer-simplifier.ts`'s own `StaticGeometryCandidateSimplifierEvidence.implementationCapability` literal). */
export const SIMPLIFY_MESH_CAPABILITY = "MESH_SIMPLIFICATION" as const;

/** RSP-6C §33: the one real RSP-6B readiness planning fact this operation requires -- a repository-consistent semantic equivalent of `geometry.rsp6b.readyForDownstreamSimplification`. Deliberately a DIFFERENT fact than `GEOMETRY_PREPARATION_REQUIRED_FACT` (`geometry-preparation-operation-definition.ts`'s own RSP-6A-analysis fact): RSP-6B's own `readyForDownstreamSimplification` semantics already require RSP-6A eligibility to be satisfied (see `@retrostage-prep/geometry`'s own `GeometryPreparationResult.readyForDownstreamSimplification` doc comment), so requiring this one fact alone -- rather than re-requiring the upstream RSP-6A fact separately -- avoids a redundant, duplicated precondition while still faithfully representing what this specific operation actually needs to know before it may be planned. */
export const GEOMETRY_CANDIDATE_READY_FOR_SIMPLIFICATION_FACT = "geometry.rsp6b.readyForDownstreamSimplification" as const;

/**
 * Stage `TOPOLOGY`: the real `SimplifyMesh` operation definition. See this
 * module's own doc comment for the full reasoning behind every field
 * below.
 */
export function createSimplifyMeshOperationDefinition(): ProcessingOperationDefinition {
  return createProcessingOperationDefinition({
    operationType: SIMPLIFY_MESH_OPERATION_TYPE,
    stage: "TOPOLOGY",
    semanticClass: "BAKED_ASSET_OPERATION",
    preconditions: [createPreconditionRequirement(GEOMETRY_CANDIDATE_READY_FOR_SIMPLIFICATION_FACT)],
    onUnsatisfiedPrecondition: "BLOCK",
    invalidates: createInvalidationTags(["geometryTriangleCount", "topologyMetrics", "tangents"]),
    preserves: ["positions", "normals", "tangents", "uvSets", "vertexColors", "customAttributes", "instancing"],
    lossDimensions: ["geometry", "silhouette", "uv"],
    determinismClass: "LOGICALLY_DETERMINISTIC",
    implementationCapability: SIMPLIFY_MESH_CAPABILITY,
  });
}
