/**
 * RSP-6F-D: the real `RegenerateTangents` `ProcessingOperationDefinition`
 * this package registers with `@retrostage-prep/processing-ir` for the
 * tangent-necessity/regeneration work `tangent-necessity-adapter.ts`/
 * `tangent-regeneration-adapter.ts`/`geometry-candidate-worker.ts`
 * implement. Mirrors `geometry-candidate-operation-definition.ts`'s
 * (`SimplifyMesh`) and `geometry-precision-operation-definition.ts`'s
 * (`QuantizeGeometryPositions`) own shape and discipline exactly: a THIN,
 * HONEST declaration -- it does not re-decide HOW tangent regeneration
 * itself works (that remains `@retrostage-prep/geometry`'s own
 * `repairTangentsForCandidate`); it exists only so a real
 * `AssetTranslationPlan` can honestly reason about WHEN this operation
 * may run.
 *
 * OPERATION TYPE NAME: `"RegenerateTangents"` is not a name this
 * milestone invented -- it is the literal string
 * `@retrostage-prep/processing-ir`'s own `technical-repair.ts` already
 * uses in its canonical Source-18 worked example ("SimplifyMesh
 * invalidates 'tangents' -> a registered repair (RegenerateTangents) must
 * be inserted" -- see `geometry-candidate-operation-definition.ts`'s own
 * doc comment, which quotes this exact example), confirming it is the
 * established, correct vocabulary term to reuse here.
 *
 * STAGE: `GEOMETRY_ATTRIBUTES` (id 40, `stages.ts`) -- the same stage
 * `QuantizeGeometryPositions` occupies, strictly AFTER `TOPOLOGY` (id 30)
 * in `stages.ts`'s canonical numeric order. This is deliberate and
 * necessary: tangent regeneration must read the FINAL positions/index
 * buffer (after any `SimplifyMesh` topology change AND after any
 * `QuantizeGeometryPositions` position-value change), never the
 * pre-Stage-30/pre-Stage-40 geometry -- exactly the Source-18 worked
 * example's own "SimplifyMesh invalidates tangents -> RegenerateTangents
 * must be inserted [after it]" ordering. The relative order between this
 * operation and its same-stage `QuantizeGeometryPositions` sibling is NOT
 * planner-enforced (same "author-order-preserving stable sort only WITHIN
 * a stage" caveat `geometry-candidate-operation-definition.ts`'s own doc
 * comment already documents for its own same-stage sibling pair); the
 * real RSP-6B-then-RSP-6C-then-RSP-6F(-B then -D)-execution guarantee
 * this milestone requires is enforced entirely by
 * `geometry-candidate-worker.ts`'s own internal call sequence within one
 * bounded worker execution, never by the planner alone.
 *
 * SEMANTIC CLASS: `BAKED_ASSET_OPERATION` -- produces real, baked output
 * evidence (a `TangentRegenerationCandidate`), the same class every other
 * real geometry-domain operation in this repository already uses.
 *
 * PRECONDITION: reuses {@link GEOMETRY_CANDIDATE_READY_FOR_SIMPLIFICATION_FACT}
 * rather than inventing a second, parallel readiness fact -- mirrors
 * `QuantizeGeometryPositions`'s own precedent exactly: RSP-6F-D's own
 * NOT_REQUIRED/PRESERVED/INPUT_UNAVAILABLE/CAPABILITY_UNAVAILABLE/
 * RESOURCE_LIMIT/VERTEX_DOMAIN_SPLIT_REQUIRED/INVALID_IMPLEMENTATION_OUTPUT
 * terminal-outcome discipline is enforced at RUNTIME by the worker's own
 * real necessity evaluation and outcome checks (`tangent-necessity.ts`'s
 * `evaluateTangentNecessity` plus `tangent-regeneration.ts`'s
 * `repairTangentsForCandidate`), never by this planning-time fact alone
 * -- a planner-level fact is NOT a substitute for that runtime evidence.
 * `onUnsatisfiedPrecondition: "BLOCK"`.
 *
 * INVALIDATES: `[]` -- RSP-6F-D CONTINUATION (2026-09-28), FIRST ACTION:
 * this field previously declared `["tangents"]`, on the reasoning that
 * this operation WRITES new tangent bytes, so `"tangents"` was "the
 * strongest possible reading of the tag." That reasoning was backwards:
 * `"tangents"` on THIS operation's own `invalidates` set means "running
 * RegenerateTangents makes tangent data newly STALE" -- the opposite of
 * what actually happens (running it makes tangent data newly CORRECT).
 * `SimplifyMesh`/`QuantizeGeometryPositions` legitimately declare
 * `"tangents"` in their OWN `invalidates` sets because THEY are the
 * operations that make a previously-valid tangent basis stale (a
 * topology/position change invalidates the OLD tangent data); the
 * registered repair for that staleness is `RegenerateTangents` itself
 * (`technical-repair.ts`'s own canonical Source-18 worked example, which
 * this module's own doc comment already quotes). A repair operation
 * self-declaring the very tag it exists to repair, as newly invalid the
 * instant it finishes repairing it, has no honest meaning under this
 * registry's own vocabulary.
 *
 * Verified from the real code, not assumed, before this change (Do not
 * guess): `resolveAssetTranslationPlan` (`asset-translation-plan.ts`)
 * calls `resolveRequiredRepairs` ONLY inside its own `bakedOperations.forEach`
 * loop over AUTHORED steps (`planSingleBakedOperation`'s own callers) --
 * a `PlannedRepairStep` produced by `planRepair` is pushed into
 * `orderedSteps` but is NEVER itself re-fed into `resolveRequiredRepairs`
 * (confirmed by reading `resolveAssetTranslationPlan`'s own loop body:
 * no recursive/nested call exists). RSP-4's own repair-insertion
 * mechanism is proven, by this direct reading, to be exactly ONE level
 * deep -- so the previous `["tangents"]` value could never have caused a
 * literal infinite or doubly-recursive repair-insertion loop even before
 * this change (`RegenerateTangents` is only ever PLANNED as a repair
 * itself, never as an authored step whose own `invalidates` would be
 * looked up a second time). It was still the wrong value: harmless by
 * accident of the planner's one-level-deep scope limit, not correct by
 * design. `createInvalidationTags([])` is valid (`invalidation.ts`
 * rejects only an empty/untrimmed individual tag or a duplicate within a
 * non-empty set -- an empty set itself is explicitly allowed).
 *
 * Also verified: `.invalidates`/`operationInvalidatesTags` has exactly
 * one REAL, wired production consumer repository-wide today --
 * `resolveRequiredRepairs`/`resolveAssetTranslationPlan`'s own
 * repair-insertion mechanism described above. `workspace-storage/src/cache-invalidation.ts`'s
 * `evaluateDeclaredInvalidation` is a second function that COULD consume
 * a declared invalidation-tag set, but grepping every real call site
 * confirms it is invoked only from its own test file
 * (`workspace-storage.test.ts`) -- no real caller anywhere threads any
 * `ProcessingOperationDefinition.invalidates` value into it, so this
 * field carries no other real effect to reason about here either.
 *
 * `[]` is therefore the smallest truthful value: this operation's own
 * real, physical write scope (TANGENT accessor bytes only, per PRESERVES
 * below) never makes any OTHER real, wired cache-staleness fact newly
 * invalid, and it must not self-declare its own repaired tag as
 * newly-stale. No other real cache is affected either: `"tangents"`
 * regeneration reads (but never writes) positions/normals/the effective
 * UV set, and never touches triangle/vertex counts, index connectivity,
 * or position bounds -- so
 * `"geometryTriangleCount"`/`"geometryVertexCount"`/`"topologyMetrics"`/
 * `"geometryPositionBounds"`/`"geometryPositionMetrics"`/
 * `"geometrySilhouetteEvidence"`/`"geometryPreviewCache"` are all
 * deliberately excluded too (mirrors both sibling operations' own "do NOT
 * invalidate a cache merely because a same-stage sibling operation ran,
 * unless this operation's own real physical scope touches it" discipline).
 * See `tangent-regeneration-operation-definition.test.ts`'s own
 * "no recursive re-invalidation" regression, which exercises the real
 * `resolveAssetTranslationPlan` pipeline directly (a resolved recipe
 * authoring both `SimplifyMesh` and `QuantizeGeometryPositions`, each of
 * which still legitimately triggers its own single `RegenerateTangents`
 * repair insertion) to prove this operation's own corrected `invalidates`
 * set never causes a further, third repair insertion.
 *
 * PRESERVES: `"tangents"` is preserved in the RSP-6C/asset-semantics
 * "this operation never silently DROPS the feature category" sense --
 * this operation's whole purpose is to ENSURE the category is present
 * and basis-correct when required (`REGENERATED`), or to leave it exactly
 * as-is (`NOT_REQUIRED`/`PRESERVED`), never to drop it. `"positions"`/
 * `"normals"`/`"uvSets"`/`"vertexColors"`/`"customAttributes"`/
 * `"skinJointsWeights"`/`"morphTargets"`/`"instancing"` are all genuinely
 * byte-for-byte untouched -- this operation's real physical scope is the
 * TANGENT accessor only (reads positions/normals/the effective UV set,
 * writes only TANGENT; mirrors `QuantizeGeometryPositions`'s own
 * "POSITION-only physical scope -- nothing here ever reads or writes any
 * other attribute semantic" declaration, inverted to TANGENT-only).
 *
 * LOSS DIMENSIONS: `["materialResponse"]` -- regenerating the tangent
 * basis can change how a normal-mapped material's lighting RESPONSE
 * looks (a different, valid tangent-generation algorithm than whatever
 * authored the original TANGENT accessor may produce a basis that is
 * equally correct but not byte-identical), without changing geometry,
 * silhouette, UV values, vertex color, or any other loss dimension --
 * this operation reads but never writes positions/UVs, so `"geometry"`/
 * `"silhouette"`/`"uv"` are deliberately excluded (unlike `SimplifyMesh`,
 * which changes topology/index connectivity itself, or
 * `QuantizeGeometryPositions`, which changes position values itself).
 * Declaring this loss dimension is not a claim that this operation
 * MEASURES that loss (quantitative preservation-evidence measurement
 * remains RSP-6E's own separate job).
 *
 * DETERMINISM CLASS: `LOGICALLY_DETERMINISTIC`, never
 * `BITWISE_DETERMINISTIC` -- mirrors both sibling operations' own
 * discipline: the admitted `meshoptimizer@1.2.0` `/tangents` baseline
 * algorithm is reproducible given the same input on the same toolchain,
 * but this package never claims byte-identical output across every
 * possible host without independent cross-host proof.
 */
import {
  createInvalidationTags,
  createPreconditionRequirement,
  createProcessingOperationDefinition,
  type ProcessingOperationDefinition,
} from "@retrostage-prep/processing-ir";

import { TANGENT_REGENERATION_CAPABILITY as GEOMETRY_TANGENT_REGENERATION_CAPABILITY } from "@retrostage-prep/geometry";

import { GEOMETRY_CANDIDATE_READY_FOR_SIMPLIFICATION_FACT } from "./geometry-candidate-operation-definition.ts";

/** RSP-6F-D: the exact, reused-not-invented operation type name -- see this module's own doc comment. */
export const REGENERATE_TANGENTS_OPERATION_TYPE = "RegenerateTangents" as const;

/**
 * The `CapabilityManifest` key a trusted caller must admit before
 * `RegenerateTangents` may ever appear in a resolved `AssetTranslationPlan`
 * -- reused, unmodified, from `@retrostage-prep/geometry`'s own
 * `TANGENT_REGENERATION_CAPABILITY` (`tangent-regeneration-version.ts`),
 * re-exported under this module's own name so callers of this
 * operation-definition module never need to import
 * `@retrostage-prep/geometry` directly just to reference it -- a single
 * real capability name, never a second, competing one for the same
 * generator (mirrors `QuantizeGeometryPositions`'s own
 * `QUANTIZE_GEOMETRY_POSITIONS_CAPABILITY` re-export precedent exactly).
 */
export const REGENERATE_TANGENTS_CAPABILITY = GEOMETRY_TANGENT_REGENERATION_CAPABILITY;

/**
 * Stage `GEOMETRY_ATTRIBUTES`: the real `RegenerateTangents` operation
 * definition. See this module's own doc comment for the full reasoning
 * behind every field below.
 */
export function createRegenerateTangentsOperationDefinition(): ProcessingOperationDefinition {
  return createProcessingOperationDefinition({
    operationType: REGENERATE_TANGENTS_OPERATION_TYPE,
    stage: "GEOMETRY_ATTRIBUTES",
    semanticClass: "BAKED_ASSET_OPERATION",
    preconditions: [createPreconditionRequirement(GEOMETRY_CANDIDATE_READY_FOR_SIMPLIFICATION_FACT)],
    onUnsatisfiedPrecondition: "BLOCK",
    // RSP-6F-D CONTINUATION (2026-09-28), FIRST ACTION: `[]`, not
    // `["tangents"]` -- see this module's own doc comment, "INVALIDATES",
    // for the full, code-verified reasoning.
    invalidates: createInvalidationTags([]),
    preserves: ["positions", "normals", "tangents", "uvSets", "vertexColors", "customAttributes", "skinJointsWeights", "morphTargets", "instancing"],
    lossDimensions: ["materialResponse"],
    determinismClass: "LOGICALLY_DETERMINISTIC",
    implementationCapability: REGENERATE_TANGENTS_CAPABILITY,
  });
}
