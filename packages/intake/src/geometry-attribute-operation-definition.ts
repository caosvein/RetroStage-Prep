/**
 * RSP-6G-B2: the real `QuantizeGeometryAttributes`
 * `ProcessingOperationDefinition` this package registers with
 * `@retrostage-prep/processing-ir` for the Stage-40 static ATTRIBUTE
 * quantization work (`geometry-attribute-adapter.ts`/
 * `geometry-attribute-recipe.ts`/`geometry-candidate-worker.ts`
 * implement it). Mirrors `geometry-precision-operation-definition.ts`'s
 * own shape and discipline exactly, as a SEPARATE, honestly-declared
 * operation -- attribute quantization is deliberately NOT hidden inside
 * `QuantizeGeometryPositions` (that operation owns POSITION only and is
 * unchanged by RSP-6G-B).
 *
 * OPERATION TYPE NAME: `"QuantizeGeometryAttributes"`.
 *
 * STAGE: `GEOMETRY_ATTRIBUTES` (id 40), the same stage as
 * `QuantizeGeometryPositions` and `RegenerateTangents`. The planner
 * orders operations of the SAME stage by author order only (a
 * documented `processing-ir` limitation shared with the RSP-6C/6F
 * siblings), so the REAL Stage-40 execution order --
 * `QuantizeGeometryPositions` -> `QuantizeGeometryAttributes` ->
 * tangent repair -- is guaranteed by `geometry-candidate-worker.ts`'s
 * own fixed internal call sequence inside one bounded worker execution,
 * never by the planner alone (see `geometry-attribute-operation-
 * definition.test.ts`, which pins BOTH the planned order and that
 * limitation).
 *
 * SEMANTIC CLASS: `BAKED_ASSET_OPERATION` -- it produces real baked
 * output geometry evidence (`GeometryAttributeCandidate`).
 *
 * PRECONDITION: reuses `GEOMETRY_CANDIDATE_READY_FOR_SIMPLIFICATION_FACT`
 * (never a second parallel readiness fact); `onUnsatisfiedPrecondition:
 * "BLOCK"`.
 *
 * INVALIDATES: exactly `"tangents"`. Quantized NORMAL values and
 * quantized effective-UV values both make any stored TANGENT's
 * CORRECTNESS stale (the stored tangent values themselves remain
 * byte-unchanged -- TANGENT is never quantized here -- the same "both
 * simultaneously true, different vocabularies" pattern the sibling
 * operations already document). The registered technical-repair rule for
 * `"tangents"` therefore inserts `RegenerateTangents` (exactly ONE per
 * plan, after the LAST authored invalidator -- `resolveAssetTranslationPlan`
 * already deduplicates repairs by repair operation type).
 *
 * PRESERVES: every attribute category the operation never drops. NORMAL
 * and TEXCOORD values change but the FEATURES are preserved (the exact
 * "preserved-as-a-feature and value-changed" distinction
 * `QuantizeGeometryPositions` already documents for positions);
 * `vertexColors`/`customAttributes`/`skinJointsWeights`/`morphTargets`
 * are genuinely byte-untouched.
 *
 * LOSS DIMENSIONS: `["materialResponse", "uv"]` -- quantized normals
 * change shading response, quantized UVs change sampling positions.
 * Declaring a possible loss dimension is not a claim that this operation
 * MEASURES it (no preservation score is invented by RSP-6G-B).
 *
 * DETERMINISM CLASS: `LOGICALLY_DETERMINISTIC` (mirrors the pure
 * quantizer's own class; never `BITWISE_DETERMINISTIC` without
 * independent cross-host proof).
 */
import {
  createInvalidationTags,
  createPreconditionRequirement,
  createProcessingOperationDefinition,
  type ProcessingOperationDefinition,
} from "@retrostage-prep/processing-ir";

import { GEOMETRY_ATTRIBUTE_QUANTIZATION_CAPABILITY } from "@retrostage-prep/geometry";

import { GEOMETRY_CANDIDATE_READY_FOR_SIMPLIFICATION_FACT } from "./geometry-candidate-operation-definition.ts";

/** The exact operation type name for Stage-40 static attribute quantization. */
export const QUANTIZE_GEOMETRY_ATTRIBUTES_OPERATION_TYPE = "QuantizeGeometryAttributes" as const;

/**
 * The `CapabilityManifest` key a trusted caller must admit -- reused,
 * unmodified, from `@retrostage-prep/geometry`'s
 * `GEOMETRY_ATTRIBUTE_QUANTIZATION_CAPABILITY` (a single real capability
 * name, never a second competing one). Deliberately DISTINCT from
 * `QUANTIZE_GEOMETRY_POSITIONS_CAPABILITY`.
 */
export const QUANTIZE_GEOMETRY_ATTRIBUTES_CAPABILITY = GEOMETRY_ATTRIBUTE_QUANTIZATION_CAPABILITY;

/** Stage `GEOMETRY_ATTRIBUTES`: the real `QuantizeGeometryAttributes` operation definition. */
export function createQuantizeGeometryAttributesOperationDefinition(): ProcessingOperationDefinition {
  return createProcessingOperationDefinition({
    operationType: QUANTIZE_GEOMETRY_ATTRIBUTES_OPERATION_TYPE,
    stage: "GEOMETRY_ATTRIBUTES",
    semanticClass: "BAKED_ASSET_OPERATION",
    preconditions: [createPreconditionRequirement(GEOMETRY_CANDIDATE_READY_FOR_SIMPLIFICATION_FACT)],
    onUnsatisfiedPrecondition: "BLOCK",
    invalidates: createInvalidationTags(["tangents"]),
    preserves: ["positions", "normals", "tangents", "uvSets", "vertexColors", "customAttributes", "skinJointsWeights", "morphTargets", "instancing"],
    lossDimensions: ["materialResponse", "uv"],
    determinismClass: "LOGICALLY_DETERMINISTIC",
    implementationCapability: QUANTIZE_GEOMETRY_ATTRIBUTES_CAPABILITY,
  });
}
