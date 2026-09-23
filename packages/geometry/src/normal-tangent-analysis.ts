/**
 * RSP-6A prompt §19/§20: inspects existing normal/tangent data without
 * recomputing it. Missing normals are NOT automatically invalid glTF
 * geometry (prompt §19) -- this module only ever reports evidence, never
 * a pass/fail verdict, and never distinguishes "smooth-shaded interpolated
 * normal" from "invalid" (that would require the same per-face comparison
 * `triangle-scan.ts`'s `normalOpposesFaceCount` already provides more
 * conservatively, as aggregate evidence, not a per-vertex flag).
 *
 * Deliberately split into two independent evidence layers, each with its
 * own {@link AnalysisCompleteness}:
 *
 *  - `presence` -- is the attribute declared at all, and how many entries
 *    -- always knowable from structural inventory evidence alone (no raw
 *    buffer required), so it is `MEASURED` even for a Level-1-only input.
 *  - `validity` -- are the actual vector values finite/non-zero/unit-
 *    length -- only knowable from a raw buffer, so it is honestly
 *    `UNAVAILABLE` when none was supplied (RSP-6A prompt §11: "do not turn
 *    'we didn't check it' into 'it passed'").
 */
import { NEAR_ZERO_VECTOR_LENGTH_EPSILON, UNIT_VECTOR_LENGTH_RELATIVE_TOLERANCE } from "./constants.ts";
import type { NumericBuffer } from "./primitive-input.ts";
import { measured, unavailable, type AnalyzedEvidence } from "./analysis-completeness.ts";

export interface AttributePresenceEvidence {
  readonly present: boolean;
  readonly count: number;
  readonly countMatchesVertexCount: boolean;
}

export interface VectorValidityEvidence {
  readonly nonFiniteCount: number;
  readonly nearZeroLengthCount: number;
  readonly materiallyNonUnitLengthCount: number;
}

export interface TangentValidityEvidence extends VectorValidityEvidence {
  readonly invalidHandednessCount: number;
}

export interface NormalEvidence {
  readonly presence: AnalyzedEvidence<AttributePresenceEvidence>;
  readonly validity: AnalyzedEvidence<VectorValidityEvidence>;
}

export interface TangentEvidence {
  readonly presence: AnalyzedEvidence<AttributePresenceEvidence>;
  readonly validity: AnalyzedEvidence<TangentValidityEvidence>;
  /** `undefined` when it is not known whether the assigned material needs tangent-space normal mapping. */
  readonly materialUsesNormalMap: boolean | undefined;
}

function scanVec3Validity(buffer: NumericBuffer): VectorValidityEvidence {
  const count = Math.floor(buffer.length / 3);
  let nonFiniteCount = 0;
  let nearZeroLengthCount = 0;
  let materiallyNonUnitLengthCount = 0;
  for (let i = 0; i < count; i++) {
    const x = buffer[i * 3] as number;
    const y = buffer[i * 3 + 1] as number;
    const z = buffer[i * 3 + 2] as number;
    if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) {
      nonFiniteCount++;
      continue;
    }
    const len = Math.sqrt(x * x + y * y + z * z);
    if (len < NEAR_ZERO_VECTOR_LENGTH_EPSILON) {
      nearZeroLengthCount++;
      continue;
    }
    if (Math.abs(len - 1) > UNIT_VECTOR_LENGTH_RELATIVE_TOLERANCE) {
      materiallyNonUnitLengthCount++;
    }
  }
  return { nonFiniteCount, nearZeroLengthCount, materiallyNonUnitLengthCount };
}

function scanVec4TangentValidity(buffer: NumericBuffer): TangentValidityEvidence {
  const count = Math.floor(buffer.length / 4);
  let nonFiniteCount = 0;
  let nearZeroLengthCount = 0;
  let materiallyNonUnitLengthCount = 0;
  let invalidHandednessCount = 0;
  for (let i = 0; i < count; i++) {
    const x = buffer[i * 4] as number;
    const y = buffer[i * 4 + 1] as number;
    const z = buffer[i * 4 + 2] as number;
    const w = buffer[i * 4 + 3] as number;
    if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z) || !Number.isFinite(w)) {
      nonFiniteCount++;
      continue;
    }
    if (w !== 1 && w !== -1) {
      invalidHandednessCount++;
    }
    const len = Math.sqrt(x * x + y * y + z * z);
    if (len < NEAR_ZERO_VECTOR_LENGTH_EPSILON) {
      nearZeroLengthCount++;
      continue;
    }
    if (Math.abs(len - 1) > UNIT_VECTOR_LENGTH_RELATIVE_TOLERANCE) {
      materiallyNonUnitLengthCount++;
    }
  }
  return { nonFiniteCount, nearZeroLengthCount, materiallyNonUnitLengthCount, invalidHandednessCount };
}

function presenceFromStructural(present: boolean, declaredCount: number | undefined, vertexCount: number): AnalyzedEvidence<AttributePresenceEvidence> {
  if (!present) {
    return measured({ present: false, count: 0, countMatchesVertexCount: false });
  }
  const count = declaredCount ?? 0;
  return measured({ present: true, count, countMatchesVertexCount: count === vertexCount });
}

export function analyzeNormalEvidence(params: {
  readonly declaredPresent: boolean;
  readonly declaredCount: number | undefined;
  readonly vertexCount: number;
  readonly rawNormals: NumericBuffer | undefined;
}): NormalEvidence {
  const presence = presenceFromStructural(params.declaredPresent, params.declaredCount, params.vertexCount);
  if (!params.declaredPresent) {
    return { presence, validity: measured({ nonFiniteCount: 0, nearZeroLengthCount: 0, materiallyNonUnitLengthCount: 0 }) };
  }
  if (params.rawNormals === undefined) {
    return { presence, validity: unavailable("raw normal buffer was not supplied to this analysis") };
  }
  return { presence, validity: measured(scanVec3Validity(params.rawNormals)) };
}

export function analyzeTangentEvidence(params: {
  readonly declaredPresent: boolean;
  readonly declaredCount: number | undefined;
  readonly vertexCount: number;
  readonly rawTangents: NumericBuffer | undefined;
  readonly materialUsesNormalMap: boolean | undefined;
}): TangentEvidence {
  const presence = presenceFromStructural(params.declaredPresent, params.declaredCount, params.vertexCount);
  if (!params.declaredPresent) {
    return {
      presence,
      validity: measured({ nonFiniteCount: 0, nearZeroLengthCount: 0, materiallyNonUnitLengthCount: 0, invalidHandednessCount: 0 }),
      materialUsesNormalMap: params.materialUsesNormalMap,
    };
  }
  if (params.rawTangents === undefined) {
    return {
      presence,
      validity: unavailable("raw tangent buffer was not supplied to this analysis"),
      materialUsesNormalMap: params.materialUsesNormalMap,
    };
  }
  return {
    presence,
    validity: measured(scanVec4TangentValidity(params.rawTangents)),
    materialUsesNormalMap: params.materialUsesNormalMap,
  };
}
