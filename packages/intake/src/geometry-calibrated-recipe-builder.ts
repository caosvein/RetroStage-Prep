/**
 * RSP-6G-D: the pure builder that turns ONE policy resolution plus ONE DF-1
 * target record into the recipe OPERATIONS of one ladder tier -- the first
 * place in the product where calibrated numbers meet the existing recipe
 * shapes.
 *
 * FLOW (identity discipline). The catalog and the resolver run BEFORE this
 * module; what reaches a recipe is only ABSOLUTE numbers and operations:
 *
 *   catalog -> resolveGeometryPolicy (absolute numbers + provenance refs)
 *           -> DF-1 `resolveGeometryTopologyTarget` (absolute target | NO_REDUCTION_NEEDED)
 *           -> THIS module (operation parameters, built through the full-coverage gate builder and the Reference View Rig)
 *           -> `createRecipeOperation` -> the existing recipe parsers (closed-key, trusted)
 *
 * The catalog's labels, versions, parameter ids and provenance never enter the
 * operations: two catalogs that emit the same absolute numbers produce
 * byte-identical operations (and therefore the same `RecipeHash`), and an old
 * recipe stays reproducible from its stored absolute numbers because nothing
 * is re-looked up at execution. The only label in the parameters is the recipe
 * parsers' own `geometryPrecisionIntent`, which is recipe parameter material
 * by the existing contract.
 *
 * WHAT THIS MODULE DOES NOT DO.
 *  - No recipe object (`createRecipe`), no source graph, no selection and no
 *    toolchain: those are the caller's (RSP-7 owns the production flow).
 *  - No gate policy outside the C full-coverage builder -- never `gatePolicy: {}`,
 *    never `IGNORE` / `WARN` as the incomplete-evidence action.
 *  - No calibration, no default, no clamp, no retry; a refusal is a structured
 *    outcome. No recommendation, ranking or adoption.
 *
 * OPERATION ORDER (the authored order equals the worker's fixed order):
 * optional `AssetSafeCleanup`, then `SimplifyMesh` (simplification tier only),
 * then `QuantizeGeometryPositions`, then `QuantizeGeometryAttributes`.
 */
import { createRecipeOperationId } from "@retrostage-prep/contracts";
import { createRecipeOperation, type JsonValue, type RecipeOperation } from "@retrostage-prep/project-domain";
import {
  buildFullCoverageGatePolicy,
  buildGeometryReferenceRig,
  resolveGeometryTierExecutionShape,
  type CandidateLadderTier,
  type GeometryPolicyResolution,
  type GeometryReferenceRigBounds,
  type GeometryReferenceRigRasterBudget,
  type GeometryTargetResolutionRecord,
} from "@retrostage-prep/geometry";

import { ASSET_SAFE_CLEANUP_OPERATION_TYPE } from "./asset-safe-cleanup-operation-definition.ts";
import { QUANTIZE_GEOMETRY_ATTRIBUTES_OPERATION_TYPE } from "./geometry-attribute-operation-definition.ts";
import { SIMPLIFY_MESH_OPERATION_TYPE } from "./geometry-candidate-operation-definition.ts";
import { QUANTIZE_GEOMETRY_POSITIONS_OPERATION_TYPE } from "./geometry-precision-operation-definition.ts";
import { PRECISION_ONLY_PRESERVATION_ANCHOR_KEY } from "./geometry-precision-recipe.ts";

/** Evidence-only version of this builder's output shape (never hashed, never part of any identity). */
export const GEOMETRY_CALIBRATED_RECIPE_BUILDER_VERSION = "rsp6g.calibratedRecipeBuilder.v1" as const;

export const GEOMETRY_CALIBRATED_RECIPE_INVALID_CODES = [
  "TARGET_RECORD_MISMATCH",
  "OPERATION_ID_PREFIX_INVALID",
  "RIG_REFUSED",
  "GATE_POLICY_REFUSED",
] as const;
export type GeometryCalibratedRecipeInvalidCode = (typeof GEOMETRY_CALIBRATED_RECIPE_INVALID_CODES)[number];

export interface GeometryCalibratedTierRecipeInput {
  /** The resolution of the SAME role / relevance / precision level this tier is built for. */
  readonly resolution: GeometryPolicyResolution;
  readonly tier: CandidateLadderTier;
  /** The DF-1 record of THIS tier, resolved against the exact prepared basis with `resolution.targetResolutionPolicy`. */
  readonly targetRecord: GeometryTargetResolutionRecord;
  /** Mesh-shared bounds of the PREPARED positions (the same bounds the resolution's position step was derived from). */
  readonly preparedBounds: GeometryReferenceRigBounds;
  /** The existing RSP-6E raster budget the rig must respect (never a second budget concept). */
  readonly rasterBudget: GeometryReferenceRigRasterBudget;
  /** Caller-supplied operation-id stem; the builder appends `-cleanup`, `-simplify`, `-quantize`, `-attributes`. Lowercase letters, digits and hyphens. */
  readonly operationIdPrefix: string;
  /** Adds an `AssetSafeCleanup` operation with empty parameters in front (RSP-6G-B1). Default: not added. */
  readonly includeAssetSafeCleanup?: boolean;
}

/** The plain `parameters` objects of the operations a tier carries (kept beside the operations so tests and reports can read them without parsing a recipe). */
export interface GeometryCalibratedOperationParameters {
  readonly simplify?: JsonValue;
  readonly position?: JsonValue;
  readonly attributes?: JsonValue;
}

export type GeometryCalibratedTierRecipeOutcome =
  | {
      readonly kind: "SIMPLIFICATION_TIER" | "PRECISION_ONLY_TIER";
      readonly builderVersion: typeof GEOMETRY_CALIBRATED_RECIPE_BUILDER_VERSION;
      readonly operations: readonly RecipeOperation[];
      readonly parameters: GeometryCalibratedOperationParameters;
      /** The reference-view count the tier's validation carries (the rig's fixed ten). */
      readonly referenceViewCount: number;
    }
  /** DF-1 resolved `NO_REDUCTION_NEEDED` and the resolution requests no real quantization: there is no candidate to build (nothing is fabricated). */
  | { readonly kind: "NO_TRANSFORM_CANDIDATE"; readonly builderVersion: typeof GEOMETRY_CALIBRATED_RECIPE_BUILDER_VERSION; readonly reason: string }
  | { readonly kind: "INVALID_INPUT"; readonly code: GeometryCalibratedRecipeInvalidCode; readonly reason: string };

const OPERATION_ID_PREFIX_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

function invalid(code: GeometryCalibratedRecipeInvalidCode, reason: string): GeometryCalibratedTierRecipeOutcome {
  return { kind: "INVALID_INPUT", code, reason };
}

/**
 * Builds the operations of one tier. Pure and deterministic. The simplify
 * `targetTriangleCount` is the DF-1 target; the position step, NORMAL levels
 * and TEXCOORD step are the resolution's absolute numbers; the gate policy is
 * the C full-coverage builder's output over the resolution's constraints; the
 * reference views are the rig's ten views at the calibrated raster size.
 */
export function buildGeometryCalibratedTierRecipeOperations(input: GeometryCalibratedTierRecipeInput): GeometryCalibratedTierRecipeOutcome {
  const { resolution, tier, targetRecord, preparedBounds, rasterBudget, operationIdPrefix } = input;

  if (!OPERATION_ID_PREFIX_PATTERN.test(operationIdPrefix)) {
    return invalid("OPERATION_ID_PREFIX_INVALID", `operationIdPrefix must be lowercase letters, digits and hyphens (no leading, trailing or double hyphen); got ${JSON.stringify(operationIdPrefix)}.`);
  }
  if (
    targetRecord.tier !== tier ||
    targetRecord.role !== resolution.role ||
    targetRecord.relevance !== resolution.relevance ||
    targetRecord.policyInputIdentity !== resolution.targetResolutionPolicy.policyInputIdentity
  ) {
    return invalid(
      "TARGET_RECORD_MISMATCH",
      `the DF-1 record (tier ${targetRecord.tier}, role ${targetRecord.role}, relevance ${targetRecord.relevance}, policy ${targetRecord.policyInputIdentity}) was not resolved for this tier / role / relevance / policy (${tier}, ${resolution.role}, ${resolution.relevance}, ${resolution.targetResolutionPolicy.policyInputIdentity}).`,
    );
  }

  const { precision } = resolution;
  const shape = resolveGeometryTierExecutionShape(targetRecord, precision.requestsQuantization);
  if (shape.kind === "NO_TRANSFORM_CANDIDATE") {
    return {
      kind: "NO_TRANSFORM_CANDIDATE",
      builderVersion: GEOMETRY_CALIBRATED_RECIPE_BUILDER_VERSION,
      reason: `tier ${tier}: the prepared topology already satisfies the resolved target (${targetRecord.resolved.kind === "NO_REDUCTION_NEEDED" ? targetRecord.resolved.reason : "n/a"}) and precision level ${resolution.precisionLevel} resolves to no quantization; no candidate exists.`,
    };
  }

  const rigOutcome = buildGeometryReferenceRig({ bounds: preparedBounds, rasterPolicy: resolution.rasterPolicy, relevance: resolution.relevance, role: resolution.role, rasterBudget });
  if (rigOutcome.kind !== "BUILT") {
    return invalid("RIG_REFUSED", `the Reference View Rig refused the request: ${rigOutcome.kind}: ${rigOutcome.reason}`);
  }
  const { rig } = rigOutcome;

  const tierPolicy = resolution.tiers[tier];
  const gate = buildFullCoverageGatePolicy({
    tier: {
      protectUvSeams: resolution.simplification.protectUvSeams,
      referenceViewCount: rig.views.length,
      thinPartPolicyPresent: true,
      attributeQuantizationRequested: tierPolicy.attributeQuantizationRequested,
    },
    constraints: tierPolicy.gateConstraints,
    incompleteEvidenceAction: resolution.incompleteEvidenceAction,
  });
  if (gate.kind !== "BUILT") {
    return invalid("GATE_POLICY_REFUSED", `the full-coverage gate-policy builder refused the resolved constraints: ${gate.code}: ${gate.reason}`);
  }

  const referenceViews: JsonValue = rig.views.map((view) => ({
    viewId: view.viewId,
    clipFromPreparedPosition: [...view.clipFromPreparedPosition],
    rasterWidth: view.rasterWidth,
    rasterHeight: view.rasterHeight,
  }));
  const thinPartPolicy: JsonValue = {
    thinRegionMaxDistancePixels: resolution.thinPartPolicy.thinRegionMaxDistancePixels,
    minimumLostThinPixelsToFlag: resolution.thinPartPolicy.minimumLostThinPixelsToFlag,
  };
  const validation: JsonValue = { referenceViews, gatePolicy: JSON.parse(JSON.stringify(gate.gatePolicy)) as JsonValue, thinPartPolicy };

  const parameters: { simplify?: JsonValue; position?: JsonValue; attributes?: JsonValue } = {};
  const operations: RecipeOperation[] = [];
  const operationId = (suffix: string) => createRecipeOperationId(`op-${input.operationIdPrefix}-${suffix}`);

  if (input.includeAssetSafeCleanup === true) {
    operations.push(createRecipeOperation({ operationId: operationId("cleanup"), operationType: ASSET_SAFE_CLEANUP_OPERATION_TYPE, enabled: true, parameters: {} }));
  }

  if (shape.kind === "SIMPLIFICATION_TIER") {
    parameters.simplify = {
      ladderTier: tier,
      targetTriangleCount: shape.targetTriangleCount,
      targetError: tierPolicy.targetError,
      preservation: {
        simplification: {
          mode: resolution.simplification.mode,
          protectPrimitiveBorders: resolution.simplification.protectPrimitiveBorders,
          protectUvSeams: resolution.simplification.protectUvSeams,
          attributeWeights: resolution.simplification.attributeWeights.map((entry) => ({ semantic: entry.semantic, weight: entry.weight })),
          fallback: resolution.simplification.fallback,
        },
        validation,
      },
    };
    operations.push(createRecipeOperation({ operationId: operationId("simplify"), operationType: SIMPLIFY_MESH_OPERATION_TYPE, enabled: true, parameters: parameters.simplify }));
  }

  // Stage 40. A simplification tier carries a position operation only when some quantization is requested; a precision-only tier ALWAYS carries one
  // (it is the anchor of the tier's evidence intent and validation policy).
  if (shape.kind === "PRECISION_ONLY_TIER" || precision.requestsQuantization) {
    const positionParameters: { [key: string]: JsonValue } = {
      geometryPrecisionIntent: precision.geometryPrecisionIntent,
      position: precision.position.policy === "NONE" ? { policy: "NONE" } : { policy: "QUANTIZE", step: precision.position.step },
    };
    if (shape.kind === "PRECISION_ONLY_TIER") {
      positionParameters[PRECISION_ONLY_PRESERVATION_ANCHOR_KEY] = { evidence: { protectUvSeams: resolution.simplification.protectUvSeams }, validation };
    }
    parameters.position = positionParameters;
    operations.push(createRecipeOperation({ operationId: operationId("quantize"), operationType: QUANTIZE_GEOMETRY_POSITIONS_OPERATION_TYPE, enabled: true, parameters: parameters.position }));
  }

  if (precision.normal.policy === "QUANTIZE" || precision.texcoord.policy === "QUANTIZE") {
    const attributeParameters: { [key: string]: JsonValue } = { geometryPrecisionIntent: precision.geometryPrecisionIntent };
    if (precision.normal.policy === "QUANTIZE") attributeParameters.normal = { policy: "QUANTIZE", levels: precision.normal.levels };
    if (precision.texcoord.policy === "QUANTIZE") attributeParameters.texcoord = { policy: "QUANTIZE", step: precision.texcoord.step, sets: [...precision.texcoord.sets] };
    parameters.attributes = attributeParameters;
    operations.push(createRecipeOperation({ operationId: operationId("attributes"), operationType: QUANTIZE_GEOMETRY_ATTRIBUTES_OPERATION_TYPE, enabled: true, parameters: parameters.attributes }));
  }

  return { kind: shape.kind, builderVersion: GEOMETRY_CALIBRATED_RECIPE_BUILDER_VERSION, operations, parameters, referenceViewCount: rig.views.length };
}
