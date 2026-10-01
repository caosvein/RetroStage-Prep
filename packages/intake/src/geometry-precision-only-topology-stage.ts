/**
 * RSP-6G-C (DI-1): the topology stage of a PRECISION-ONLY tier.
 *
 * A precision-only tier has no `SimplifyMesh` operation and never invokes the
 * simplifier. Its "topology basis" is the RSP-6B-prepared primitive exactly as
 * it is (`NO_TOPOLOGY_REDUCTION`): the Stage-40 quantizers run directly over
 * the prepared vertex/index domain, and the preservation evaluator compares
 * the final candidate against that same prepared domain.
 *
 * This module is the precision-only counterpart of the gate sequence
 * `geometry-candidate-adapter.ts` runs before it calls the simplifier, minus
 * the simplifier-specific parts (there is no target, no fallback, no
 * attribute-weighted simplification). It returns explicit, structured stage
 * outcomes -- never a fabricated 6C `NO_REDUCTION` outcome (that outcome means
 * "the simplifier ran and produced no size reduction", which is not true
 * here), and never a silent continue past a failed gate.
 *
 * It mutates nothing and reads only cheap accessor metadata plus the
 * already-computed RSP-6B preparation result. Gate order (fixed, so the
 * outcome for a given input is deterministic):
 *
 * 1. a required preservation input that could not be resolved (attribute
 *    channel / UV-seam inputs) -- fail closed before anything else;
 * 2. RSP-6B readiness (`readyForDownstreamSimplification`);
 * 3. an indexed TRIANGLES primitive with a POSITION accessor and a whole
 *    number of triangles;
 * 4. the explicit domain resource budget, from cheap accessor metadata;
 * 5. agreement between the RSP-6B metrics and the live accessors;
 * 6. at least one prepared triangle.
 *
 * Only then is `NO_TOPOLOGY_REDUCTION` returned, carrying the prepared
 * triangle/vertex counts the Stage-40 evidence and the DF-1 basis check refer
 * to.
 */
import type { Primitive } from "@gltf-transform/core";
import type { GeometryCandidateResourceBudget, GeometryPreparationResult } from "@retrostage-prep/geometry";

import { modeNameFromPrimitive } from "./geometry-preparation-adapter.ts";

/** Stage-outcome kinds of the precision-only topology stage, in declaration order. */
export const GEOMETRY_PRECISION_ONLY_TOPOLOGY_STAGE_KINDS = [
  "NO_TOPOLOGY_REDUCTION",
  "NOT_READY_FOR_PRECISION_ONLY",
  "UNSUPPORTED_PRIMITIVE",
  "RESOURCE_LIMIT",
  "PRESERVATION_INPUT_UNAVAILABLE",
] as const;

export type GeometryPrecisionOnlyTopologyStageKind = (typeof GEOMETRY_PRECISION_ONLY_TOPOLOGY_STAGE_KINDS)[number];

export function isGeometryPrecisionOnlyTopologyStageKind(value: unknown): value is GeometryPrecisionOnlyTopologyStageKind {
  return typeof value === "string" && (GEOMETRY_PRECISION_ONLY_TOPOLOGY_STAGE_KINDS as readonly string[]).includes(value);
}

/** The plain-data outcome of the precision-only topology stage (also the wire shape). */
export type GeometryPrecisionOnlyTopologyStage =
  | {
      readonly kind: "NO_TOPOLOGY_REDUCTION";
      /** Always `false`: a precision-only tier never invokes the simplifier. Carried as evidence, not a switch. */
      readonly simplifierInvoked: false;
      readonly preparedTriangleCount: number;
      readonly preparedVertexCount: number;
    }
  | { readonly kind: "NOT_READY_FOR_PRECISION_ONLY"; readonly reason: string }
  | { readonly kind: "UNSUPPORTED_PRIMITIVE"; readonly reason: string }
  | { readonly kind: "RESOURCE_LIMIT"; readonly reason: string }
  | { readonly kind: "PRESERVATION_INPUT_UNAVAILABLE"; readonly reason: string };

export interface GeometryPrecisionOnlyTopologyStageInput {
  /** The real RSP-6B preparation result for this exact primitive. */
  readonly geometryPreparationResult: GeometryPreparationResult;
  /** The same explicit domain resource budget the simplification path uses. */
  readonly domainResourceBudget: GeometryCandidateResourceBudget;
  /** A required preservation input (attribute channels / UV-seam inputs) that could not be honestly resolved, when one failed. */
  readonly preservationInputFailure?: { readonly kind: "PRESERVATION_INPUT_UNAVAILABLE" | "RESOURCE_LIMIT"; readonly reason: string };
}

/**
 * Decides the precision-only topology stage for one prepared primitive. Pure
 * with respect to the Document: reads cheap accessor metadata only.
 */
export function resolveGeometryPrecisionOnlyTopologyStage(primitive: Primitive, input: GeometryPrecisionOnlyTopologyStageInput): GeometryPrecisionOnlyTopologyStage {
  const { geometryPreparationResult, domainResourceBudget, preservationInputFailure } = input;

  if (preservationInputFailure !== undefined) {
    return preservationInputFailure;
  }
  if (!geometryPreparationResult.readyForDownstreamSimplification) {
    return {
      kind: "NOT_READY_FOR_PRECISION_ONLY",
      reason: "geometryPreparationResult.readyForDownstreamSimplification is not true; a precision-only tier never processes a primitive RSP-6B has not proven safe.",
    };
  }

  const positionAccessor = primitive.getAttribute("POSITION");
  const indexAccessor = primitive.getIndices();
  if (positionAccessor === null || indexAccessor === null) {
    return {
      kind: "UNSUPPORTED_PRIMITIVE",
      reason: `primitive is not an indexed primitive with a POSITION accessor (POSITION present=${String(positionAccessor !== null)}, indexed=${String(indexAccessor !== null)}); a precision-only tier requires an indexed TRIANGLES primitive.`,
    };
  }
  const mode = modeNameFromPrimitive(primitive);
  if (mode !== "TRIANGLES") {
    return { kind: "UNSUPPORTED_PRIMITIVE", reason: `primitive mode=${mode} is outside the supported scope (indexed TRIANGLES only).` };
  }

  const vertexCount = positionAccessor.getCount();
  const indexCount = indexAccessor.getCount();
  if (indexCount % 3 !== 0) {
    return { kind: "UNSUPPORTED_PRIMITIVE", reason: `the index count (${String(indexCount)}) is not a whole number of triangles.` };
  }
  const triangleCount = indexCount / 3;
  if (vertexCount > domainResourceBudget.maxInputVertexCount || triangleCount > domainResourceBudget.maxInputTriangleCount) {
    return {
      kind: "RESOURCE_LIMIT",
      reason: `input (${String(vertexCount)} vertices, ${String(triangleCount)} triangles, from cheap accessor metadata) exceeds the supplied domain resource budget (max ${String(domainResourceBudget.maxInputVertexCount)} vertices, ${String(domainResourceBudget.maxInputTriangleCount)} triangles). Rejected before any accessor array was read.`,
    };
  }

  // The RSP-6B metrics must agree with the live accessors: this proves the
  // domain Stage 40 is about to quantize really is the prepared domain the
  // preparation result describes, rather than merely carrying a readiness flag.
  const { metrics } = geometryPreparationResult;
  if (metrics.triangleCountAfter === undefined) {
    return { kind: "NOT_READY_FOR_PRECISION_ONLY", reason: "geometryPreparationResult.metrics.triangleCountAfter is undefined for a TRIANGLES-mode primitive." };
  }
  if (metrics.triangleCountAfter !== triangleCount) {
    return {
      kind: "NOT_READY_FOR_PRECISION_ONLY",
      reason: `geometryPreparationResult.metrics.triangleCountAfter (${String(metrics.triangleCountAfter)}) does not match the live index accessor's triangle count (${String(triangleCount)}).`,
    };
  }
  if (metrics.vertexCountAfter !== vertexCount) {
    return {
      kind: "NOT_READY_FOR_PRECISION_ONLY",
      reason: `geometryPreparationResult.metrics.vertexCountAfter (${String(metrics.vertexCountAfter)}) does not match the live POSITION accessor's vertex count (${String(vertexCount)}).`,
    };
  }
  if (triangleCount === 0) {
    return { kind: "UNSUPPORTED_PRIMITIVE", reason: "the prepared primitive has no triangles; there is no geometry to reduce precision of." };
  }

  return { kind: "NO_TOPOLOGY_REDUCTION", simplifierInvoked: false, preparedTriangleCount: triangleCount, preparedVertexCount: vertexCount };
}
