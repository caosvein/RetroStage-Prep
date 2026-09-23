/**
 * RSP-6A prompt §16/§18/§19: conservative orientation/winding evidence,
 * built on the bounded `triangle-scan.ts` pass. Deliberately keeps three
 * separate technical concerns distinct (prompt §16): triangle winding,
 * closed-shell signed-volume sign, and normal-vs-face-orientation
 * evidence are three different fields, never collapsed into one
 * "flip normals until outside" verdict -- this package never auto-flips
 * anything.
 */
import { runTriangleScan, type TriangleScanResult } from "./triangle-scan.ts";
import type { GeometryPrimitiveMode } from "./geometry-primitive-mode.ts";
import type { NumericBuffer } from "./primitive-input.ts";
import {
  measured,
  notApplicable,
  skippedResourceLimit,
  unavailable,
  type AnalyzedEvidence,
} from "./analysis-completeness.ts";

/**
 * `VALID` -- available evidence is internally coherent (consistent
 * winding on every shared edge). `SUSPICIOUS` -- evidence suggests a
 * local orientation problem (winding inconsistency on at least one shared
 * edge). `AMBIGUOUS` -- the system cannot safely infer a unique "outside"
 * (open boundary and/or non-manifold topology present) even though no
 * local winding inconsistency was found. Not automatically corrupt
 * geometry -- an open plane is legitimately `AMBIGUOUS`, not `SUSPICIOUS`.
 */
export const ORIENTATION_STATES = ["VALID", "SUSPICIOUS", "AMBIGUOUS"] as const;
export type OrientationState = (typeof ORIENTATION_STATES)[number];

export interface ClosedShellSignedVolumeEvidence {
  readonly signedVolume: number;
  /** `POSSIBLY_INVERTED` is advisory only (RSP-6A prompt §18/§19): it never mutates geometry and never by itself changes `OrientationState`. */
  readonly classification: "CONVENTIONAL" | "POSSIBLY_INVERTED" | "ZERO_VOLUME";
}

export interface OrientationAnalysis {
  readonly state: AnalyzedEvidence<OrientationState>;
  readonly topology: AnalyzedEvidence<TriangleScanResult>;
  /** Only `MEASURED` when the topology scan ran AND the surface is fully closed (`boundaryEdgeCount === 0`) -- open/skipped/non-manifold-with-boundary cases correctly leave this `NOT_APPLICABLE`/`UNAVAILABLE` rather than fabricating a shell-orientation opinion. */
  readonly closedShellSignedVolume: AnalyzedEvidence<ClosedShellSignedVolumeEvidence>;
}

export interface OrientationAnalysisInput {
  readonly mode: GeometryPrimitiveMode;
  readonly indexed: boolean;
  readonly vertexCount: number;
  readonly positions: NumericBuffer;
  readonly indices?: NumericBuffer;
  readonly normals?: NumericBuffer;
  readonly maxTriangleCount: number;
}

export function analyzeOrientation(input: OrientationAnalysisInput): OrientationAnalysis {
  const outcome = runTriangleScan({
    mode: input.mode,
    indexed: input.indexed,
    vertexCount: input.vertexCount,
    positions: input.positions,
    ...(input.indices !== undefined ? { indices: input.indices } : {}),
    ...(input.normals !== undefined ? { normals: input.normals } : {}),
    maxTriangleCount: input.maxTriangleCount,
  });

  if (outcome.kind === "NOT_APPLICABLE") {
    return {
      state: notApplicable(outcome.reason),
      topology: notApplicable(outcome.reason),
      closedShellSignedVolume: notApplicable(outcome.reason),
    };
  }
  if (outcome.kind === "SKIPPED_RESOURCE_LIMIT") {
    const reason = `triangle count ${String(outcome.triangleCount)} exceeds deep-analysis budget ${String(outcome.budget)}`;
    return {
      state: skippedResourceLimit(reason),
      topology: skippedResourceLimit(reason),
      closedShellSignedVolume: skippedResourceLimit(reason),
    };
  }

  const result = outcome.result;

  // CORR2-FIX1: independent review found that `state` (the global
  // VALID/SUSPICIOUS/AMBIGUOUS winding/manifold conclusion) was computed
  // and presented as `measured(...)` unconditionally -- even when
  // `result.invalidIndexTriangleCount > 0` or
  // `result.nonFinitePositionTriangleCount > 0`, i.e. even when the scan
  // had to silently skip some of the primitive's required triangles to
  // produce it. In that situation `state` is only a conclusion about the
  // SURVIVING subset, not the whole declared primitive, and presenting it
  // as a confident, complete result is exactly the "falsely-complete
  // global orientation conclusion" this correction removes. The raw
  // counts (`topology`, including `invalidIndexTriangleCount`/
  // `nonFinitePositionTriangleCount` themselves) remain honestly
  // `measured` below -- they are measurements, not conclusions, and
  // downstream callers (`eligibility.ts` blocker A/B) already BLOCK
  // directly on them. Only the derived VALID/SUSPICIOUS/AMBIGUOUS
  // classification is withheld here, mirroring the same condition
  // `closedShellSignedVolume` below already used.
  const hasInvalidRequiredTopologyInput =
    result.invalidIndexTriangleCount > 0 || result.nonFinitePositionTriangleCount > 0;

  let state: AnalyzedEvidence<OrientationState>;
  if (hasInvalidRequiredTopologyInput) {
    state = unavailable(
      "required topology input (triangle indices and/or vertex positions) was invalid for one or more triangles; a global orientation conclusion cannot be presented as complete",
    );
  } else if (result.windingInconsistentEdgeCount > 0) {
    state = measured("SUSPICIOUS");
  } else if (result.nonManifoldEdgeCount > 0 || result.boundaryEdgeCount > 0) {
    state = measured("AMBIGUOUS");
  } else {
    state = measured("VALID");
  }

  let closedShellSignedVolume: AnalyzedEvidence<ClosedShellSignedVolumeEvidence>;
  if (result.trianglesScanned === 0) {
    closedShellSignedVolume = notApplicable("no triangles to evaluate");
  } else if (result.boundaryEdgeCount !== 0) {
    closedShellSignedVolume = notApplicable("surface is not fully closed (open boundary edges present)");
  } else if (hasInvalidRequiredTopologyInput) {
    closedShellSignedVolume = unavailable("some triangles had invalid indices or non-finite positions");
  } else {
    const classification: ClosedShellSignedVolumeEvidence["classification"] =
      Math.abs(result.signedVolume) < 1e-9 ? "ZERO_VOLUME" : result.signedVolume < 0 ? "POSSIBLY_INVERTED" : "CONVENTIONAL";
    closedShellSignedVolume = measured({ signedVolume: result.signedVolume, classification });
  }

  return {
    state,
    topology: measured(result),
    closedShellSignedVolume,
  };
}
