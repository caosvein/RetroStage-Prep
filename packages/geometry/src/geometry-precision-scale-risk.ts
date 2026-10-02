/**
 * RSP-6G-D CORR1 -- MESH-LOCAL POSITION-PRECISION SCALE-RISK EVIDENCE.
 *
 * WHY. Position quantization is applied in MESH-LOCAL coordinates: one local
 * grid step (a calibrated fraction of the prepared bounds diagonal) is baked
 * into the shared prepared geometry. A scene graph can nevertheless place that
 * geometry under non-unit, non-uniform or several different scales, so the
 * step the viewer actually sees (the WORLD-SPACE step) is the local step times
 * the effective axis scale of each occurrence. The D calibration measured only
 * the identity (mesh-local = world) context. This module makes that residual
 * risk VISIBLE as plain-data evidence; it does not remove it.
 *
 * WHAT IT IS. A pure, deterministic function from (resolved position policy,
 * the occurrences that reference the prepared geometry) to a
 * {@link GeometryMeshLocalPrecisionScaleEvidence}: whether position
 * quantization is requested, how many occurrences were measured, their
 * distinct effective scale contexts (unit / uniform enlarged / uniform reduced
 * / non-uniform), the local step, the world-space step and amplification per
 * context, a closed status and -- whenever the evidence cannot prove the
 * request safe -- the structured diagnostic
 * `MESH_LOCAL_PRECISION_SCALE_REVIEW_REQUIRED`.
 *
 * EFFECTIVE SCALE. Only the occurrence's WORLD matrix is read (the lengths of
 * its three basis columns). A missing or invalid world matrix is UNMEASURED:
 * the local matrix is never substituted (a local-identity node under a scaled
 * parent is exactly the case that substitution would hide -- RSP-6A CORR2
 * blocker C), and an absent occurrence list is never read as "one identity
 * occurrence". Missing evidence is never zero, never unit, never benign.
 *
 * WHAT IT DOES NOT DO. It does not change the quantizer (still mesh-local), bake
 * or rewrite any transform, duplicate a mesh, touch hierarchy or topology, add
 * runtime snapping, reject or auto-strengthen/disable anything, add a profile
 * rule, or move any catalog number. It reads no mesh data, performs no I/O and
 * has no clock. Nothing here is `ToolchainIdentity`, `RecipeHash`,
 * `LogicalOutputIdentity` or catalog numeric material: it is diagnostic evidence
 * about a request that is already fully determined without it. It is also NOT
 * an aesthetic judgment: a unit-scale result does not say the quantized asset
 * looks right, and a review-required result does not say it looks wrong.
 *
 * ROUNDING (documented): every derived real number is `Number(x.toPrecision(9))`.
 */
import { NON_UNIFORM_SCALE_RELATIVE_TOLERANCE } from "./constants.ts";
import type { GeometryResolvedPositionPolicy } from "./geometry-policy-types.ts";
import { GEOMETRY_MESH_LOCAL_PRECISION_SCALE_EVIDENCE_VERSION, type GeometryMeshLocalPrecisionScaleEvidenceVersion } from "./geometry-policy-version.ts";
import { basisColumns, isValidMat4, vecLength } from "./matrix-utils.ts";
import type { GeometryOccurrenceTransform } from "./primitive-input.ts";

/** Closed status vocabulary (one value per evidence object). */
export const MESH_LOCAL_PRECISION_SCALE_STATUSES = [
  /** The resolved position policy is NONE: there is no mesh-local position step whose scale could matter. */
  "NO_POSITION_QUANTIZATION_REQUESTED",
  /** Every occurrence was measured and every one sits in a single unit (identity) scale context: the calibrated context. */
  "SCALE_MEASURED_UNIT",
  /** Every occurrence was measured and they share ONE non-unit scale context (uniform or non-uniform). */
  "NON_UNIT_SCALE_MEASURED",
  /** Every occurrence was measured and the same prepared geometry is used under two or more DISTINCT effective scale contexts. */
  "MULTIPLE_SCALE_CONTEXTS_MEASURED",
  /** Position quantization is requested but no occurrence has a usable world matrix (or none was supplied): nothing is known, nothing is guessed. */
  "SCALE_NOT_MEASURED",
  /** Some occurrences were measured and some were not (or a scale is degenerate): the evidence is incomplete and cannot be read as safe. */
  "REVIEW_REQUIRED",
] as const;
export type MeshLocalPrecisionScaleStatus = (typeof MESH_LOCAL_PRECISION_SCALE_STATUSES)[number];

/** Whether the scale of the occurrences was actually measured. `PARTIAL` = some occurrences measured, some not. Never defaulted. */
export const MESH_LOCAL_PRECISION_SCALE_EVIDENCE_AVAILABILITIES = ["MEASURED", "PARTIAL", "NOT_MEASURED", "NOT_APPLICABLE"] as const;
export type MeshLocalPrecisionScaleEvidenceAvailability = (typeof MESH_LOCAL_PRECISION_SCALE_EVIDENCE_AVAILABILITIES)[number];

export const MESH_LOCAL_SCALE_CONTEXT_KINDS = ["UNIT", "UNIFORM_ENLARGED", "UNIFORM_REDUCED", "NON_UNIFORM"] as const;
export type MeshLocalScaleContextKind = (typeof MESH_LOCAL_SCALE_CONTEXT_KINDS)[number];

/** The structured diagnostic code emitted whenever a requested position quantization is NOT proven safe by unit-scale evidence. */
export const MESH_LOCAL_PRECISION_SCALE_DIAGNOSTIC_CODE = "MESH_LOCAL_PRECISION_SCALE_REVIEW_REQUIRED" as const;

export const MESH_LOCAL_PRECISION_SCALE_REVIEW_REASONS = [
  "SCALE_EVIDENCE_NOT_MEASURED",
  "SCALE_EVIDENCE_PARTIAL",
  "DEGENERATE_SCALE_CONTEXT",
  "NON_UNIT_SCALE_CONTEXT",
  "NON_UNIFORM_SCALE_CONTEXT",
  "MULTIPLE_SCALE_CONTEXTS",
] as const;
export type MeshLocalPrecisionScaleReviewReason = (typeof MESH_LOCAL_PRECISION_SCALE_REVIEW_REASONS)[number];

/** One distinct effective scale context of the prepared geometry (occurrences within the relative tolerance of one another share a context). */
export interface GeometryMeshLocalScaleContext {
  readonly kind: MeshLocalScaleContextKind;
  /** The effective scale along each LOCAL axis: the lengths of the world matrix's three basis columns. */
  readonly axisScales: readonly [number, number, number];
  /** How many occurrences fall in this context. */
  readonly occurrenceCount: number;
  /** `localPositionStep * axisScale` per local axis: the world-space size of ONE mesh-local grid step along that axis. */
  readonly worldStepPerAxis: readonly [number, number, number];
  /** Smallest / largest axis scale = world step over local step along the finest / coarsest local axis, versus the identity context (amplification 1). */
  readonly minAmplification: number;
  readonly maxAmplification: number;
  /** Largest over smallest axis scale; 1 for an isotropic context. */
  readonly anisotropyRatio: number;
}

export interface GeometryMeshLocalPrecisionScaleDiagnostic {
  readonly code: typeof MESH_LOCAL_PRECISION_SCALE_DIAGNOSTIC_CODE;
  readonly reasons: readonly MeshLocalPrecisionScaleReviewReason[];
  readonly localPositionStep: number;
  /** The largest world-space step over the measured contexts, or `null` when none was measured. */
  readonly maxWorldStep: number | null;
  readonly detail: string;
}

export interface GeometryMeshLocalPrecisionScaleEvidence {
  readonly evidenceVersion: GeometryMeshLocalPrecisionScaleEvidenceVersion;
  readonly status: MeshLocalPrecisionScaleStatus;
  /** True exactly when the resolved position policy quantizes. */
  readonly positionPrecisionRequested: boolean;
  /** The mesh-local position step, or `null` when position quantization is not requested. */
  readonly localPositionStep: number | null;
  readonly scaleEvidence: MeshLocalPrecisionScaleEvidenceAvailability;
  /** Occurrence counts; all `null` when the caller supplied no occurrence list (distinct from a supplied empty list, which is 0). */
  readonly occurrenceCount: number | null;
  readonly measuredOccurrenceCount: number | null;
  /** Occurrences without a usable (valid, finite) world matrix. */
  readonly unmeasuredOccurrenceCount: number | null;
  /** Occurrences whose world matrix has a zero (or non-finite) axis scale. */
  readonly degenerateOccurrenceCount: number | null;
  /** `true` / `false` only when determined; `null` when not measured, not applicable, or decided only by occurrences that were not measured. */
  readonly identityScaleOnly: boolean | null;
  readonly uniformScaleOnly: boolean | null;
  /** Number of distinct MEASURED scale contexts; `null` when nothing was measured or the check is not applicable. */
  readonly distinctScaleContextCount: number | null;
  /** Whether the same prepared geometry is used under more than one distinct effective scale (`true` is certain whenever two measured contexts differ). */
  readonly multipleScaleContextsOnSameGeometry: boolean | null;
  /** The distinct measured contexts, in a deterministic (axis-scale lexicographic) order independent of the input order. */
  readonly contexts: readonly GeometryMeshLocalScaleContext[];
  /** World-space aggregates over the measured contexts; `null` when none was measured. */
  readonly worldStep: {
    readonly minAmplification: number;
    readonly maxAmplification: number;
    readonly minWorldStep: number;
    readonly maxWorldStep: number;
    readonly maxAnisotropyRatio: number;
  } | null;
  /** Empty exactly when no review is needed (no quantization requested, or fully measured unit scale); otherwise the single structured review diagnostic. */
  readonly diagnostics: readonly GeometryMeshLocalPrecisionScaleDiagnostic[];
}

export interface GeometryMeshLocalPrecisionScaleInput {
  /** The RESOLVED position policy of the request (`resolution.precision.position`). */
  readonly position: GeometryResolvedPositionPolicy;
  /**
   * Every occurrence (node / instance / usage) that references the prepared geometry, each with its resolved WORLD matrix. `undefined` = the caller has
   * no scene-graph / instance evidence (never read as "a single identity occurrence").
   */
  readonly occurrences: readonly GeometryOccurrenceTransform[] | undefined;
}

const sig = (value: number): number => Number(value.toPrecision(9));

/** An axis scale at or below this is a degenerate (collapsed) axis, not a scale to amplify. */
const DEGENERATE_AXIS_SCALE_EPSILON = 1e-12;

/** The same relative tolerance the transform analysis uses for "non-uniform scale", reused for "unit" and for "same scale context" so all three agree. */
const SCALE_RELATIVE_TOLERANCE = NON_UNIFORM_SCALE_RELATIVE_TOLERANCE;

type AxisScales = readonly [number, number, number];

type OccurrenceMeasurement =
  | { readonly kind: "MEASURED"; readonly axisScales: AxisScales }
  | { readonly kind: "DEGENERATE" }
  | { readonly kind: "UNMEASURED" };

function measureOccurrence(occurrence: GeometryOccurrenceTransform): OccurrenceMeasurement {
  const world = occurrence.worldMatrix;
  if (world === undefined || !isValidMat4(world)) return { kind: "UNMEASURED" };
  const [column0, column1, column2] = basisColumns(world);
  const lengths: AxisScales = [vecLength(column0), vecLength(column1), vecLength(column2)];
  if (lengths.some((length) => !(length > DEGENERATE_AXIS_SCALE_EPSILON))) return { kind: "DEGENERATE" };
  return { kind: "MEASURED", axisScales: [sig(lengths[0]), sig(lengths[1]), sig(lengths[2])] };
}

function compareAxisScales(a: AxisScales, b: AxisScales): number {
  return a[0] - b[0] || a[1] - b[1] || a[2] - b[2];
}

function withinTolerance(a: AxisScales, b: AxisScales): boolean {
  const close = (value: number, other: number): boolean => Math.abs(value - other) / Math.max(value, other) <= SCALE_RELATIVE_TOLERANCE;
  return close(a[0], b[0]) && close(a[1], b[1]) && close(a[2], b[2]);
}

function classifyContext(axisScales: AxisScales): MeshLocalScaleContextKind {
  const largest = Math.max(...axisScales);
  const smallest = Math.min(...axisScales);
  if (axisScales.every((scale) => Math.abs(scale - 1) <= SCALE_RELATIVE_TOLERANCE)) return "UNIT";
  if ((largest - smallest) / largest <= SCALE_RELATIVE_TOLERANCE) return smallest > 1 ? "UNIFORM_ENLARGED" : "UNIFORM_REDUCED";
  return "NON_UNIFORM";
}

const REVIEW_DETAIL =
  "Position quantization uses a mesh-local step and the calibration measured only a unit (identity) scale context; the world-space step under the scale evidence reported here was not calibrated. Evidence only: no policy, recipe, identity or catalog number is changed.";

/**
 * Builds the scale-risk evidence. Pure and deterministic; it refuses nothing and
 * invents nothing, and equal inputs (in any occurrence order) give equal output.
 */
export function buildMeshLocalPrecisionScaleEvidence(input: GeometryMeshLocalPrecisionScaleInput): GeometryMeshLocalPrecisionScaleEvidence {
  const { position, occurrences } = input;
  const localStep = position.policy === "QUANTIZE" ? position.step : null;

  const measurements = occurrences === undefined ? undefined : occurrences.map(measureOccurrence);
  const measuredScales: AxisScales[] = [];
  let unmeasured = 0;
  let degenerate = 0;
  for (const measurement of measurements ?? []) {
    if (measurement.kind === "MEASURED") measuredScales.push(measurement.axisScales);
    else if (measurement.kind === "DEGENERATE") degenerate += 1;
    else unmeasured += 1;
  }
  const occurrenceCount = occurrences === undefined ? null : occurrences.length;
  const counts = {
    occurrenceCount,
    measuredOccurrenceCount: occurrences === undefined ? null : measuredScales.length,
    unmeasuredOccurrenceCount: occurrences === undefined ? null : unmeasured,
    degenerateOccurrenceCount: occurrences === undefined ? null : degenerate,
  };

  if (localStep === null) {
    return {
      evidenceVersion: GEOMETRY_MESH_LOCAL_PRECISION_SCALE_EVIDENCE_VERSION,
      status: "NO_POSITION_QUANTIZATION_REQUESTED",
      positionPrecisionRequested: false,
      localPositionStep: null,
      scaleEvidence: "NOT_APPLICABLE",
      ...counts,
      identityScaleOnly: null,
      uniformScaleOnly: null,
      distinctScaleContextCount: null,
      multipleScaleContextsOnSameGeometry: null,
      contexts: [],
      worldStep: null,
      diagnostics: [],
    };
  }

  // Distinct contexts: sort the measured axis-scale triples (input order never matters), then group into the first group whose representative is within tolerance.
  const sorted = [...measuredScales].sort(compareAxisScales);
  const groups: { readonly representative: AxisScales; count: number }[] = [];
  for (const scales of sorted) {
    const group = groups.find((candidate) => withinTolerance(candidate.representative, scales));
    if (group === undefined) groups.push({ representative: scales, count: 1 });
    else group.count += 1;
  }
  const contexts: GeometryMeshLocalScaleContext[] = groups.map((group) => {
    const [scaleX, scaleY, scaleZ] = group.representative;
    const smallest = Math.min(scaleX, scaleY, scaleZ);
    const largest = Math.max(scaleX, scaleY, scaleZ);
    return {
      kind: classifyContext(group.representative),
      axisScales: group.representative,
      occurrenceCount: group.count,
      worldStepPerAxis: [sig(localStep * scaleX), sig(localStep * scaleY), sig(localStep * scaleZ)],
      minAmplification: smallest,
      maxAmplification: largest,
      anisotropyRatio: sig(largest / smallest),
    };
  });

  const totalOccurrences = occurrences === undefined ? 0 : occurrences.length;
  const allMeasured = totalOccurrences > 0 && measuredScales.length === totalOccurrences;
  const nothingMeasured = measuredScales.length === 0 && degenerate === 0;
  // PARTIAL = not every occurrence yielded a usable scale (some unmeasured and / or degenerate).
  const scaleEvidence: MeshLocalPrecisionScaleEvidenceAvailability = allMeasured ? "MEASURED" : nothingMeasured ? "NOT_MEASURED" : "PARTIAL";
  const fullyDetermined = allMeasured;

  const hasNonUnit = contexts.some((context) => context.kind !== "UNIT");
  const hasNonUniform = contexts.some((context) => context.kind === "NON_UNIFORM");
  const identityScaleOnly: boolean | null = hasNonUnit ? false : fullyDetermined ? true : null;
  const uniformScaleOnly: boolean | null = hasNonUniform ? false : fullyDetermined ? true : null;
  const multipleScaleContextsOnSameGeometry: boolean | null = contexts.length >= 2 ? true : fullyDetermined ? false : null;

  const status: MeshLocalPrecisionScaleStatus = nothingMeasured
    ? "SCALE_NOT_MEASURED"
    : !allMeasured
      ? "REVIEW_REQUIRED"
      : contexts.length >= 2
        ? "MULTIPLE_SCALE_CONTEXTS_MEASURED"
        : hasNonUnit
          ? "NON_UNIT_SCALE_MEASURED"
          : "SCALE_MEASURED_UNIT";

  const worldStep =
    contexts.length === 0
      ? null
      : (() => {
          const minAmplification = Math.min(...contexts.map((context) => context.minAmplification));
          const maxAmplification = Math.max(...contexts.map((context) => context.maxAmplification));
          return {
            minAmplification,
            maxAmplification,
            minWorldStep: sig(localStep * minAmplification),
            maxWorldStep: sig(localStep * maxAmplification),
            maxAnisotropyRatio: Math.max(...contexts.map((context) => context.anisotropyRatio)),
          };
        })();

  const flagged = new Set<MeshLocalPrecisionScaleReviewReason>();
  if (nothingMeasured) flagged.add("SCALE_EVIDENCE_NOT_MEASURED");
  if (unmeasured > 0 && !nothingMeasured) flagged.add("SCALE_EVIDENCE_PARTIAL");
  if (degenerate > 0) flagged.add("DEGENERATE_SCALE_CONTEXT");
  if (hasNonUnit) flagged.add("NON_UNIT_SCALE_CONTEXT");
  if (hasNonUniform) flagged.add("NON_UNIFORM_SCALE_CONTEXT");
  if (contexts.length >= 2) flagged.add("MULTIPLE_SCALE_CONTEXTS");
  const reasons = MESH_LOCAL_PRECISION_SCALE_REVIEW_REASONS.filter((reason) => flagged.has(reason));
  const diagnostics: GeometryMeshLocalPrecisionScaleDiagnostic[] =
    reasons.length === 0
      ? []
      : [{ code: MESH_LOCAL_PRECISION_SCALE_DIAGNOSTIC_CODE, reasons, localPositionStep: localStep, maxWorldStep: worldStep === null ? null : worldStep.maxWorldStep, detail: REVIEW_DETAIL }];

  return {
    evidenceVersion: GEOMETRY_MESH_LOCAL_PRECISION_SCALE_EVIDENCE_VERSION,
    status,
    positionPrecisionRequested: true,
    localPositionStep: localStep,
    scaleEvidence,
    ...counts,
    identityScaleOnly,
    uniformScaleOnly,
    distinctScaleContextCount: contexts.length === 0 ? null : contexts.length,
    multipleScaleContextsOnSameGeometry,
    contexts,
    worldStep,
    diagnostics,
  };
}
