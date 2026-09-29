/**
 * Harness-local resource budgets.
 *
 * The production jobs require EXPLICIT, caller-supplied domain budgets
 * (there is no pure-package default). The harness derives generous,
 * proportional budgets from the asset's own counts so a budget never gates
 * a measurement in normal L0/L1 mode; any limit that is nevertheless hit
 * is recorded as evidence (`RESOURCE_LIMIT`), never hidden.
 *
 * These are harness inputs, NOT product defaults, and are not used to
 * change any product budget or timeout.
 */

export interface AssetCounts {
  readonly triangleCount: number;
  readonly vertexCount: number;
}

export interface HarnessExecutionBudgets {
  readonly timeoutMsPerJob: number;
  readonly domain: { readonly maxInputVertexCount: number; readonly maxInputTriangleCount: number };
  readonly preservation: {
    readonly maxInputTriangleCount: number;
    readonly maxProtectedEdgeCount: number;
    readonly maxReferenceViewCount: number;
    readonly maxRasterWidth: number;
    readonly maxRasterHeight: number;
    readonly maxTotalRasterPixels: number;
    readonly maxAttributeScalarCount: number;
    readonly maxEdgeRecordsForPreservationAnalysis: number;
    readonly maxReportedMissingEdgeLocations: number;
    readonly maxReportedThinRegionLocations: number;
  };
  readonly basis: { readonly maxMeshPrimitiveCount: number; readonly maxAggregatePositionVertexCount: number; readonly maxAggregatePositionScalarCount: number };
  readonly quantization: { readonly maxVertexCount: number; readonly maxScalarCount: number; readonly maxOutputBufferBytes: number };
  readonly tangent: { readonly maxTriangleCount: number; readonly maxCornerCount: number; readonly maxVertexCount: number };
  readonly deepAnalysis: { readonly maxTriangleCountForDeepTopologyAnalysis: number; readonly maxCumulativeTriangleCountForDeepTopologyAnalysisPerSource: number };
}

/** Wall-clock ceiling per worker job in normal mode. A safety net, not a product timeout. */
export const HARNESS_DEFAULT_JOB_TIMEOUT_MS = 120_000 as const;

/**
 * Budgets scaled from the asset's counts. `factor` (>= 1) multiplies every
 * count-derived limit; M7 uses two different factors to prove a
 * successful candidate does not depend on them.
 */
export function deriveBudgets(counts: AssetCounts, factor = 4, timeoutMsPerJob: number = HARNESS_DEFAULT_JOB_TIMEOUT_MS): HarnessExecutionBudgets {
  const t = Math.max(counts.triangleCount, 12) * factor;
  const v = Math.max(counts.vertexCount, 12) * factor;
  return {
    timeoutMsPerJob,
    domain: { maxInputVertexCount: v, maxInputTriangleCount: t },
    preservation: {
      maxInputTriangleCount: t,
      maxProtectedEdgeCount: t * 3,
      maxReferenceViewCount: 8,
      maxRasterWidth: 256,
      maxRasterHeight: 256,
      maxTotalRasterPixels: 8 * 256 * 256,
      maxAttributeScalarCount: v * 16,
      maxEdgeRecordsForPreservationAnalysis: t * 3,
      maxReportedMissingEdgeLocations: 100,
      maxReportedThinRegionLocations: 100,
    },
    basis: { maxMeshPrimitiveCount: 64, maxAggregatePositionVertexCount: v, maxAggregatePositionScalarCount: v * 3 },
    quantization: { maxVertexCount: v, maxScalarCount: v * 3, maxOutputBufferBytes: v * 12 + 1024 },
    tangent: { maxTriangleCount: t, maxCornerCount: t * 3, maxVertexCount: v },
    deepAnalysis: { maxTriangleCountForDeepTopologyAnalysis: Math.max(t, 500_000), maxCumulativeTriangleCountForDeepTopologyAnalysisPerSource: Math.max(t * 4, 2_000_000) },
  };
}
