/**
 * RSP-6G-C (C2): the structured EVALUATOR-COMPATIBILITY fixtures.
 *
 * These cases exercise `evaluateGeometryCandidatePreservation` with LEGACY
 * gate policies only (no RSP-6G-C key), across silhouette, thin-part,
 * UV-seam and material-boundary evidence, incomplete evidence
 * (UNAVAILABLE / SKIPPED_RESOURCE_LIMIT), every `incompleteEvidenceAction`,
 * a Stage-40-style `candidatePositions` buffer with a retained-but-collapsed
 * protected edge, and an empty policy. Each case's normalized output (the
 * evaluation minus the version markers and the additive RSP-6G-C
 * `gateCoverage`/`attributeQuantization` fields) was captured from the
 * pre-RSP-6G-C evaluator (`geometry-preservation-evaluator-v2`) into
 * `geometry-preservation-evaluator-v2.golden.json`, and the differential
 * test in `geometry-preservation-gate-extension.test.ts` proves the v3
 * evaluator reproduces every measured value, diagnostic and gate status
 * exactly for the same recipes.
 *
 * Test-support only: not exported from the package index.
 */
import { createLogicalOutputIdentity } from "@retrostage-prep/contracts";
import { evaluateGeometryCandidatePreservation } from "./geometry-preservation-evaluation.ts";
import type {
  GeometryCandidatePreservationEvaluationInput,
  GeometryCandidatePreservationEvaluationOutcome,
  GeometryPreservationGatePolicy,
  GeometryPreservationReferenceView,
  GeometryPreservationResourceBudget,
} from "./geometry-preservation-types.ts";

/** A flat 3x3-vertex, 2x2-cell grid in the XY plane at z = 0 (8 triangles, 2 columns of cells). */
const POSITIONS = Float32Array.from([0, 0, 0, 1, 0, 0, 2, 0, 0, 0, 1, 0, 1, 1, 0, 2, 1, 0, 0, 2, 0, 1, 2, 0, 2, 2, 0]);

function cellTriangles(cells: readonly (readonly [number, number])[]): Uint32Array {
  const indices: number[] = [];
  for (const [row, col] of cells) {
    const a = row * 3 + col;
    indices.push(a, a + 1, a + 4, a, a + 4, a + 3);
  }
  return Uint32Array.from(indices);
}

const FULL = cellTriangles([
  [0, 0],
  [0, 1],
  [1, 0],
  [1, 1],
]);
/** The right column of cells removed. */
const LEFT_HALF = cellTriangles([
  [0, 0],
  [1, 0],
]);

/** 16x16, maps the XY plane [0,2]^2 onto the whole clip window (orthographic, w = 1). */
const VIEW_FRONT: GeometryPreservationReferenceView = {
  viewId: "golden/front",
  clipFromPreparedPosition: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, -1, -1, 0, 1],
  rasterWidth: 16,
  rasterHeight: 16,
};
/** Looks along X: the flat grid is edge-on, so both masks are empty (a MEASURED view with an undefined ratio). */
const VIEW_SIDE: GeometryPreservationReferenceView = {
  viewId: "golden/side",
  clipFromPreparedPosition: [0, 0, 0, 0, 0, 1, 0, 0, 1, 0, 0, 0, 0, -1, 0, 1],
  rasterWidth: 16,
  rasterHeight: 16,
};
/** A matrix with `w = 0` everywhere: not renderable, so its evidence is UNAVAILABLE. */
const VIEW_UNRENDERABLE: GeometryPreservationReferenceView = {
  viewId: "golden/unrenderable",
  clipFromPreparedPosition: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
  rasterWidth: 16,
  rasterHeight: 16,
};

const BUDGET: GeometryPreservationResourceBudget = {
  maxInputTriangleCount: 1000,
  maxProtectedEdgeCount: 1000,
  maxReferenceViewCount: 8,
  maxRasterWidth: 64,
  maxRasterHeight: 64,
  maxTotalRasterPixels: 100_000,
  maxAttributeScalarCount: 1000,
  maxEdgeRecordsForPreservationAnalysis: 10_000,
  maxReportedMissingEdgeLocations: 100,
  maxReportedThinRegionLocations: 100,
};

function baseInput(overrides: Partial<GeometryCandidatePreservationEvaluationInput> = {}): GeometryCandidatePreservationEvaluationInput {
  return {
    identity: { sourceGraphHash: "sha256:rsp6gc-golden-source", primitiveLocatorValue: "prim:0", meshLocatorValue: "mesh:0" },
    logicalOutputIdentity: createLogicalOutputIdentity("logical-output:rsp6gc-golden"),
    preparedPositions: POSITIONS,
    preparedIndices: FULL,
    candidateIndices: LEFT_HALF,
    preservationIntent: { mode: "BASELINE", protectPrimitiveBorders: false, protectUvSeams: false, attributeWeights: [], fallback: "NONE" },
    uvSeamInput: { kind: "NOT_APPLICABLE", reason: "golden fixture: seam protection not requested" },
    materialBoundaryInput: { kind: "NOT_APPLICABLE", reason: "golden fixture: no sibling primitive" },
    referenceViews: [VIEW_FRONT, VIEW_SIDE],
    resourceBudget: BUDGET,
    gatePolicy: {},
    ...overrides,
  };
}

const SEAM_INTENT = { mode: "BASELINE", protectPrimitiveBorders: false, protectUvSeams: true, attributeWeights: [], fallback: "NONE" } as const;

/** Protected edges the left-half candidate still contains (0-1, 0-3, 1-4) and ones it dropped (2-5, 4-5). */
const PROVEN_EDGES = [
  { vertexIndexA: 0, vertexIndexB: 1 },
  { vertexIndexA: 0, vertexIndexB: 3 },
  { vertexIndexA: 1, vertexIndexB: 4 },
  { vertexIndexA: 2, vertexIndexB: 5 },
  { vertexIndexA: 4, vertexIndexB: 5 },
] as const;

/** Every legacy constraint at once, with a review-class incomplete-evidence action. */
const FULL_LEGACY_POLICY: GeometryPreservationGatePolicy = {
  maxSilhouetteXorOverUnion: { limit: 0.1, onViolation: "REVIEW_REQUIRED" },
  maxLostSilhouetteRatio: { limit: 0.1, onViolation: "UNSAFE_TO_AUTO_TRANSLATE" },
  maxFlaggedThinRegionComponentCount: { limit: 0, onViolation: "REVIEW_REQUIRED" },
  maximumMissingUvSeamEdges: { limit: 0, onViolation: "BLOCKED" },
  maximumMissingMaterialBoundaryEdges: { limit: 0, onViolation: "REVIEW_REQUIRED" },
  incompleteEvidenceAction: "REVIEW_REQUIRED",
};

/**
 * Shared, read-only building blocks re-used by the RSP-6G-C gate-extension
 * tests, so their new-constraint cases sit on exactly the same geometry as the
 * v2 golden cases.
 */
export const GOLDEN_POSITIONS = POSITIONS;
export const GOLDEN_FULL_INDICES = FULL;
export const GOLDEN_PROVEN_EDGES = PROVEN_EDGES;
export const GOLDEN_SEAM_INTENT = SEAM_INTENT;
export const GOLDEN_VIEW_FRONT = VIEW_FRONT;
export const GOLDEN_VIEW_UNRENDERABLE = VIEW_UNRENDERABLE;
export const GOLDEN_RESOURCE_BUDGET = BUDGET;
export const goldenBaseInput = baseInput;

export interface GoldenEvaluationCase {
  readonly id: string;
  readonly description: string;
  readonly build: () => GeometryCandidatePreservationEvaluationInput;
}

export const GOLDEN_EVALUATION_CASES: readonly GoldenEvaluationCase[] = [
  { id: "G01", description: "identical topology, empty gate policy", build: () => baseInput({ candidateIndices: FULL }) },
  { id: "G02", description: "half candidate, empty gate policy (legacy `{}` reads READY)", build: () => baseInput() },
  {
    id: "G03",
    description: "half candidate, silhouette xor + lost-ratio constraints violated, WARN for incomplete evidence",
    build: () =>
      baseInput({
        gatePolicy: {
          maxSilhouetteXorOverUnion: { limit: 0.1, onViolation: "REVIEW_REQUIRED" },
          maxLostSilhouetteRatio: { limit: 0.1, onViolation: "UNSAFE_TO_AUTO_TRANSLATE" },
          incompleteEvidenceAction: "WARN",
        },
      }),
  },
  {
    id: "G04",
    description: "half candidate, thin-part policy with a thin-region constraint",
    build: () =>
      baseInput({
        thinPartPolicy: { thinRegionMaxDistancePixels: 1, minimumLostThinPixelsToFlag: 1 },
        gatePolicy: { maxFlaggedThinRegionComponentCount: { limit: 0, onViolation: "REVIEW_REQUIRED" }, incompleteEvidenceAction: "REVIEW_REQUIRED" },
      }),
  },
  {
    id: "G05",
    description: "PROVEN UV-seam and material-boundary edges, half candidate drops some, both constraints violated",
    build: () =>
      baseInput({
        preservationIntent: SEAM_INTENT,
        uvSeamInput: { kind: "PROVEN", edges: PROVEN_EDGES },
        materialBoundaryInput: { kind: "PROVEN", edges: PROVEN_EDGES.slice(2) },
        gatePolicy: {
          maximumMissingUvSeamEdges: { limit: 0, onViolation: "BLOCKED" },
          maximumMissingMaterialBoundaryEdges: { limit: 1, onViolation: "REVIEW_REQUIRED" },
          incompleteEvidenceAction: "REVIEW_REQUIRED",
        },
      }),
  },
  {
    id: "G06",
    description: "Stage-40-style candidatePositions collapse a retained protected edge; every legacy constraint configured",
    build: () => {
      const collapsed = Float32Array.from(POSITIONS);
      collapsed.set([0, 0, 0], 3); // vertex 1 collapses onto vertex 0
      return baseInput({
        preservationIntent: SEAM_INTENT,
        candidateIndices: FULL,
        candidatePositions: collapsed,
        uvSeamInput: { kind: "PROVEN", edges: PROVEN_EDGES },
        materialBoundaryInput: { kind: "PROVEN", edges: PROVEN_EDGES.slice(0, 3) },
        thinPartPolicy: { thinRegionMaxDistancePixels: 1, minimumLostThinPixelsToFlag: 1 },
        gatePolicy: FULL_LEGACY_POLICY,
      });
    },
  },
  {
    id: "G07",
    description: "an unrenderable view beside a measured one, silhouette constraint, WARN",
    build: () =>
      baseInput({
        referenceViews: [VIEW_FRONT, VIEW_UNRENDERABLE],
        gatePolicy: { maxSilhouetteXorOverUnion: { limit: 0.5, onViolation: "REVIEW_REQUIRED" }, incompleteEvidenceAction: "WARN" },
      }),
  },
  {
    id: "G08",
    description: "raster pixel budget skips the second view (SKIPPED_RESOURCE_LIMIT), silhouette constraint, REVIEW_REQUIRED",
    build: () =>
      baseInput({
        resourceBudget: { ...BUDGET, maxTotalRasterPixels: 256 },
        gatePolicy: { maxSilhouetteXorOverUnion: { limit: 0.9, onViolation: "REVIEW_REQUIRED" }, incompleteEvidenceAction: "REVIEW_REQUIRED" },
      }),
  },
  {
    id: "G09",
    description: "UV-seam UNAVAILABLE and material-boundary SKIPPED_RESOURCE_LIMIT under UNSAFE_TO_AUTO_TRANSLATE",
    build: () =>
      baseInput({
        preservationIntent: SEAM_INTENT,
        uvSeamInput: { kind: "UNAVAILABLE", reason: "golden: no usable UV channel" },
        materialBoundaryInput: { kind: "SKIPPED_RESOURCE_LIMIT", reason: "golden: over the edge-record budget" },
        gatePolicy: {
          maximumMissingUvSeamEdges: { limit: 0, onViolation: "REVIEW_REQUIRED" },
          maximumMissingMaterialBoundaryEdges: { limit: 0, onViolation: "REVIEW_REQUIRED" },
          incompleteEvidenceAction: "UNSAFE_TO_AUTO_TRANSLATE",
        },
      }),
  },
  {
    id: "G10",
    description: "the same incomplete evidence with incompleteEvidenceAction IGNORE contributes no reason",
    build: () =>
      baseInput({
        preservationIntent: SEAM_INTENT,
        uvSeamInput: { kind: "UNAVAILABLE", reason: "golden: no usable UV channel" },
        gatePolicy: { maximumMissingUvSeamEdges: { limit: 0, onViolation: "BLOCKED" }, incompleteEvidenceAction: "IGNORE" },
      }),
  },
  {
    id: "G11",
    description: "all constraints satisfied (identical topology, full legacy policy, seams retained) reads READY",
    build: () =>
      baseInput({
        preservationIntent: SEAM_INTENT,
        candidateIndices: FULL,
        uvSeamInput: { kind: "PROVEN", edges: PROVEN_EDGES },
        materialBoundaryInput: { kind: "PROVEN", edges: PROVEN_EDGES.slice(0, 2) },
        thinPartPolicy: { thinRegionMaxDistancePixels: 1, minimumLostThinPixelsToFlag: 1 },
        gatePolicy: FULL_LEGACY_POLICY,
      }),
  },
];

/**
 * The JSON-safe, version-neutral projection of an evaluation used for the
 * v2 -> v3 differential: everything the evaluator measured or decided, and
 * nothing that legitimately changed with RSP-6G-C (the two version markers
 * and the additive `gateCoverage` / `attributeQuantization` fields).
 */
export function projectEvaluationForCompatibility(outcome: GeometryCandidatePreservationEvaluationOutcome): unknown {
  if (outcome.kind !== "EVALUATED") {
    return { kind: outcome.kind, reason: outcome.reason };
  }
  const { version: _version, evaluator: _evaluator, gateCoverage: _gateCoverage, attributeQuantization: _attributeQuantization, ...rest } = outcome.evaluation as unknown as Record<string, unknown>;
  void _version;
  void _evaluator;
  void _gateCoverage;
  void _attributeQuantization;
  return JSON.parse(JSON.stringify({ kind: outcome.kind, evaluation: rest })) as unknown;
}

export function evaluateGoldenCase(goldenCase: GoldenEvaluationCase): unknown {
  return projectEvaluationForCompatibility(evaluateGeometryCandidatePreservation(goldenCase.build()));
}
