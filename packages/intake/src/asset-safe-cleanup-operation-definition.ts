/**
 * RSP-6G-B1: the real `AssetSafeCleanup` `ProcessingOperationDefinition`
 * this package registers with `@retrostage-prep/processing-ir` for the
 * asset-safe cleanup work `asset-safe-cleanup-adapter.ts` /
 * `asset-safe-cleanup-worker.ts` implement. Mirrors
 * `geometry-precision-operation-definition.ts`'s discipline: a THIN,
 * HONEST declaration that lets a real `AssetTranslationPlan` reason about
 * WHEN this operation may run, never a re-implementation of HOW cleanup
 * works (that remains `@retrostage-prep/geometry`'s pure
 * `planAssetSafeCleanup` plus this package's Document-facing adapter).
 *
 * OPERATION TYPE: `"AssetSafeCleanup"` -- its own, separate operation
 * (never folded into `GeometrySafeTechnicalCleanup`, which is RSP-6B's
 * PRIMITIVE-level index/vertex cleanup, nor into `SimplifyMesh`).
 *
 * STAGE: `TOPOLOGY` (id 30, `stages.ts`) -- the same stage as RSP-6B's
 * `GeometrySafeTechnicalCleanup` and RSP-6C's `SimplifyMesh`. The generic
 * planner orders same-stage operations by authored order only (unchanged).
 * The REAL order is fixed by `geometry-candidate-worker.ts`'s own internal
 * call sequence: cleanup is always the first mutation of the job's derived
 * Document, before any primitive is prepared or simplified. RSP-6G-B CORR1
 * makes the plan tell that same truth: a recipe that authors `SimplifyMesh`
 * BEFORE `AssetSafeCleanup` is rejected before execution at the trusted
 * recipe boundary with `INVALID_OPERATION_ORDER`
 * (`geometry-b-operation-order.ts`, `parseCandidateLadderTierIntent`), and is
 * never silently reordered.
 *
 * SEMANTIC CLASS: `BAKED_ASSET_OPERATION` -- it changes the derived
 * candidate's resource inventory (never source bytes).
 *
 * PRECONDITIONS: none. Cleanup needs no upstream readiness fact: it
 * operates on the glTF resource layer only and is precisely what runs
 * first. `onUnsatisfiedPrecondition: "BLOCK"` is retained as the
 * conservative default of the closed policy vocabulary.
 *
 * INVALIDATES: `"assetPayloadBytes"` (a pruned/deduplicated accessor or
 * image changes the derived asset's payload byte inventory) and
 * `"assetResourceInventory"` (resource counts / index-space change).
 * Deliberately EXCLUDES every geometry-value tag (`geometryPositionBounds`,
 * `geometryTriangleCount`, `tangents`, ...): cleanup never alters a
 * primitive's vertex values, index connectivity, or triangle/vertex
 * counts (a deduplicated accessor is byte-identical to its survivor).
 *
 * PRESERVES: every governed `PreservationFeature`. Cleanup only removes
 * resources that no semantic role references (or byte-identical
 * duplicates under identical role signatures); it never drops a
 * semantic attribute, extension payload, or extras metadata of a
 * SURVIVING resource, and a resource carrying extras / extension payload
 * is never touched (`NOT_PROVEN_SAFE`).
 *
 * LOSS DIMENSIONS: `["metadataExtensionInformation"]` -- removing an
 * unreferenced resource necessarily discards that resource's own
 * (unreferenced) metadata such as a name; declaring a possible loss
 * dimension is not a claim that this operation measures it.
 *
 * DETERMINISM CLASS: `LOGICALLY_DETERMINISTIC` -- the plan is a pure,
 * deterministic function of the snapshot; consistent with the sibling
 * operations (never `BITWISE_DETERMINISTIC` without cross-host proof).
 */
import {
  createInvalidationTags,
  createProcessingOperationDefinition,
  type ProcessingOperationDefinition,
} from "@retrostage-prep/processing-ir";
import { PRESERVATION_FEATURES } from "@retrostage-prep/asset-semantics";
import { ASSET_SAFE_CLEANUP_CAPABILITY } from "@retrostage-prep/geometry";

/** RSP-6G-B1: the exact operation type name recipes carry. */
export const ASSET_SAFE_CLEANUP_OPERATION_TYPE = "AssetSafeCleanup" as const;

/**
 * The `CapabilityManifest` key a trusted caller must admit before
 * `AssetSafeCleanup` may appear in a resolved `AssetTranslationPlan` --
 * reused, unmodified, from `@retrostage-prep/geometry`'s own
 * `ASSET_SAFE_CLEANUP_CAPABILITY`, re-exported under this module's own
 * name (mirrors `QUANTIZE_GEOMETRY_POSITIONS_CAPABILITY`).
 */
export const ASSET_SAFE_CLEANUP_OPERATION_CAPABILITY = ASSET_SAFE_CLEANUP_CAPABILITY;

/** Invalidation tag: the derived asset's payload byte inventory changes. */
export const ASSET_PAYLOAD_BYTES_INVALIDATION_TAG = "assetPayloadBytes" as const;

/** Invalidation tag: the derived asset's resource inventory / index space changes. */
export const ASSET_RESOURCE_INVENTORY_INVALIDATION_TAG = "assetResourceInventory" as const;

/** Stage `TOPOLOGY`: the real `AssetSafeCleanup` operation definition. See this module's own doc comment. */
export function createAssetSafeCleanupOperationDefinition(): ProcessingOperationDefinition {
  return createProcessingOperationDefinition({
    operationType: ASSET_SAFE_CLEANUP_OPERATION_TYPE,
    stage: "TOPOLOGY",
    semanticClass: "BAKED_ASSET_OPERATION",
    preconditions: [],
    onUnsatisfiedPrecondition: "BLOCK",
    invalidates: createInvalidationTags([ASSET_PAYLOAD_BYTES_INVALIDATION_TAG, ASSET_RESOURCE_INVENTORY_INVALIDATION_TAG]),
    preserves: [...PRESERVATION_FEATURES],
    lossDimensions: ["metadataExtensionInformation"],
    determinismClass: "LOGICALLY_DETERMINISTIC",
    implementationCapability: ASSET_SAFE_CLEANUP_OPERATION_CAPABILITY,
  });
}
