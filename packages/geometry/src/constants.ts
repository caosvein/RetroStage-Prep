/**
 * RSP-6A prompt §47: numerical robustness constants, kept explicitly
 * distinct from any retro/aesthetic profile threshold (those belong to a
 * later, golden-corpus-calibrated milestone -- RSP-6G -- and are never
 * frozen here; see RSP-6A prompt §43/§47).
 *
 * Every constant below exists only to make floating-point comparisons
 * (determinant near zero, vector near zero length, unit-length tolerance,
 * zero-area triangle test) well-defined in the presence of ordinary
 * floating-point noise from an upstream source/parser -- none of them
 * encode a product-quality or retro-aesthetic opinion.
 */

/** Below this absolute value, a 3x3 linear-transform determinant is treated as numerically singular (RSP-6A prompt §15). */
export const NEAR_ZERO_DETERMINANT_EPSILON = 1e-9;

/** Below this length, a normal/tangent/basis vector is treated as numerically zero-length (RSP-6A prompt §19/§47). */
export const NEAR_ZERO_VECTOR_LENGTH_EPSILON = 1e-8;

/** Relative tolerance for "is this vector's length materially non-unit" (RSP-6A prompt §19: a normal/tangent is expected to be unit-length). */
export const UNIT_VECTOR_LENGTH_RELATIVE_TOLERANCE = 0.02;

/** Relative tolerance for "are these basis-column lengths uniform" (RSP-6A prompt §15 non-uniform-scale evidence). */
export const NON_UNIFORM_SCALE_RELATIVE_TOLERANCE = 1e-3;

/**
 * Absolute area epsilon (in squared local-space units) below which a
 * triangle is treated as zero-area for degenerate-triangle evidence
 * (RSP-6A prompt §25). Deliberately a narrow numerical-robustness
 * constant, not an aesthetic cleanup tolerance -- RSP-6A never removes
 * these triangles, only counts them as evidence for a later RSP-6B pass.
 */
export const ZERO_AREA_TRIANGLE_EPSILON = 1e-12;

/**
 * CORR1 (2026-09-23): this package previously exported a hardcoded
 * `DEFAULT_DEEP_TOPOLOGY_TRIANGLE_BUDGET = 500_000` here, presented as
 * this pure package's own default execution-safety budget. Independent
 * review rejected that as an unexplained "product-like" default baked
 * into an analysis-only package: RSP-6A needs an execution-safety bound,
 * not a second, competing asset-policy ceiling, and it must be owned and
 * justified by the TRUSTED CALLER/ORCHESTRATION layer that actually
 * knows the execution environment (job timeout, worker isolation), not
 * by this headless package, which has no idea what environment it is
 * running in.
 *
 * `analyzeGeometrySemantics` (`geometry-semantic-report.ts`) therefore now
 * REQUIRES an explicit {@link GeometryAnalysisResourceBudget} argument --
 * there is no default parameter value and no constant exported from this
 * module to fall back on. The real, execution-safety-framed default now
 * lives at the trusted orchestration layer that actually invokes deep
 * analysis inside a bounded worker --
 * `packages/intake/src/gltf-transform-job.ts`'s
 * `DEFAULT_GEOMETRY_DEEP_ANALYSIS_TRIANGLE_BUDGET`, right beside that
 * module's own `DEFAULT_GLTF_TRANSFORM_JOB_TIMEOUT_MS` precedent -- see
 * that constant's own doc comment, and
 * docs/architecture/RSP-6A_GEOMETRY_SEMANTICS_ELIGIBILITY.md
 * ("CORR1: execution budget, not asset policy"), for the full
 * reasoning. A test that wants to exercise `SKIPPED_RESOURCE_LIMIT`
 * supplies its own small, explicitly test-only budget inline (see
 * `geometry-semantics.test.ts`) -- it does not need, and must not
 * require, a real 500k+-triangle fixture to do so.
 */
