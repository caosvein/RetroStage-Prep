/**
 * RSP-6A prompt §7/§9: the plain, Prep-owned, serializable input contract
 * this package's pure analysis functions consume. No glTF-Transform
 * `Document`, Babylon object, typed-array-only requirement, worker handle,
 * or filesystem handle may ever appear here -- see this file's own
 * `NumericBuffer` choice below for why typed arrays are accepted
 * structurally without being required.
 *
 * Two independent axes make this a genuinely two-level contract (RSP-6A
 * prompt §8/§27):
 *
 *  - "structural" evidence (attribute presence/counts, declared bounds,
 *    morph/skin classification, primitive mode) is always cheap and is
 *    expected to be supplied from an already-assembled
 *    `@retrostage-prep/inspection` `InspectionResult` -- see
 *    `inspection-adapter.ts`. This alone is enough for classification,
 *    transform, and attribute-presence evidence.
 *  - "geometry" evidence (raw position/index/normal/tangent buffers) is
 *    optional and, when present, unlocks the deeper bounded topology/
 *    orientation/degenerate-triangle/normal-validity scan
 *    (`triangle-scan.ts`, `normal-tangent-analysis.ts`). When absent,
 *    those checks report `UNAVAILABLE` (see `analysis-completeness.ts`)
 *    rather than silently passing.
 */
import type { GeometryPrimitiveMode } from "./geometry-primitive-mode.ts";
import type { NeutralGeometryConvention } from "@retrostage-prep/asset-semantics";

/**
 * Structurally accepts a plain `number[]`, `Float32Array`, `Float64Array`,
 * or `Uint32Array` alike -- callers (an adapter reading real glTF accessor
 * data) should pass the typed array they already have rather than copy it
 * into a plain array first.
 */
export type NumericBuffer = ArrayLike<number>;

export interface GeometryPrimitiveGeometry {
  /** Flattened vec3 positions, length must be a multiple of 3. */
  readonly positions: NumericBuffer;
  /** Flattened triangle-family indices (present only when `indexed` is true); absent means positions are consumed directly in primitive order. */
  readonly indices?: NumericBuffer;
  /** Flattened vec3 normals, one per vertex (`positions.length / 3`), when present in the source. */
  readonly normals?: NumericBuffer;
  /** Flattened vec4 tangents (xyz + w handedness), one per vertex, when present in the source. */
  readonly tangents?: NumericBuffer;
}

export function isNumericBuffer(value: unknown): value is NumericBuffer {
  if (typeof value !== "object" || value === null) {
    return false;
  }
  const candidate = value as ArrayLike<unknown>;
  if (typeof candidate.length !== "number" || !Number.isInteger(candidate.length) || candidate.length < 0) {
    return false;
  }
  return true;
}

/** One occurrence of a mesh resource in the scene graph -- RSP-6A prompt §8/§26: a single mesh resource may be referenced by multiple nodes under distinct transforms, and that must never collapse into one answer. */
export interface GeometryOccurrenceTransform {
  /** Stable, human-meaningful identifier for this occurrence (e.g. the owning node's `InspectionStructuralLocator.value`) -- used only for reporting, never for identity/hashing. */
  readonly occurrenceId: string;
  /** Column-major 4x4 local transform (glTF convention). */
  readonly localMatrix: readonly number[];
  /** Column-major 4x4 world transform, when the scene-graph hierarchy has been resolved; if absent, world-space evidence is reported `UNAVAILABLE`. */
  readonly worldMatrix?: readonly number[];
  /**
   * CORR2 (blocker C): depth of this occurrence's owning node in the real
   * resolved scene-graph hierarchy (0 for a root node, 1 for a direct
   * child of a root, and so on) -- required context before a topology-
   * changing operation (RSP-6A CORR2 §4). `undefined` when the caller has
   * no scene-graph hierarchy to report (e.g. a direct synthetic-fixture
   * test) -- never fabricated as 0.
   */
  readonly hierarchyDepth?: number;
}

export interface GeometryAttributePresenceEvidence {
  /** glTF attribute semantic: `"NORMAL"`, `"TANGENT"`, `"TEXCOORD_0"`, `"COLOR_0"`, `"JOINTS_0"`, `"WEIGHTS_0"`, or an application-specific `_`-prefixed custom attribute. */
  readonly semantic: string;
  readonly count: number;
}

export interface GeometryDeclaredBounds {
  readonly min: readonly number[];
  readonly max: readonly number[];
  readonly qualifier: "STATIC" | "BIND_POSE" | "UNKNOWN";
}

export interface GeometryPreservationSensitivity {
  readonly hasSkinJointsWeights: boolean;
  /** 0 when the primitive carries no morph targets. */
  readonly morphTargetCount: number;
}

export interface GeometryAnalysisIdentity {
  /** RSP-4 `SourceGraphHash` (as a plain string) this primitive was discovered under. */
  readonly sourceGraphHash: string;
  /** The primitive's own `InspectionStructuralLocator.value` (or an equivalent stable structural locator for non-inspection callers/tests). */
  readonly primitiveLocatorValue: string;
  readonly meshLocatorValue: string;
  /** RSP-4 `ContentSelectionIdentity.value`, when the caller has already computed it (RSP-6A prompt §8: "must integrate with the logical-content identity/selection foundation"). */
  readonly contentSelectionIdentityValue?: string;
}

export interface GeometryAnalysisInput {
  readonly identity: GeometryAnalysisIdentity;
  readonly mode: GeometryPrimitiveMode;
  readonly indexed: boolean;
  readonly vertexCount: number;
  /** Present only for a triangle-family mode. */
  readonly triangleCount?: number;
  readonly attributePresence: readonly GeometryAttributePresenceEvidence[];
  readonly materialLocatorValue?: string;
  /** Whether the primitive's assigned material is known to use tangent-space normal mapping (RSP-6A prompt §20 tangent-repair evidence); `undefined` when not known. */
  readonly materialUsesNormalMap?: boolean;
  readonly preservation: GeometryPreservationSensitivity;
  readonly declaredBounds?: GeometryDeclaredBounds;
  /** At least one occurrence; more than one means this mesh resource is instanced/reused (RSP-6A prompt §26). */
  readonly occurrences: readonly GeometryOccurrenceTransform[];
  /** Raw buffers, when the caller has them available (RSP-6A prompt §8 "buffer-augmented" level); absent unlocks only structural evidence. */
  readonly geometry?: GeometryPrimitiveGeometry;
  /**
   * CORR2 (gap 1): the source FORMAT's own known/declared coordinate/
   * unit convention -- e.g. glTF's spec-mandated right-handed, +Y-up,
   * meter convention -- supplied by an adapter that knows what kind of
   * source this came from (RSP-6A's own glTF adapter always supplies
   * this; a direct synthetic-fixture test may reasonably omit it).
   * Deliberately NOT a measurement or a guess derived from this
   * primitive's own position data: it is what the SOURCE FORMAT declares,
   * independent of whether the actual authored content is physically
   * plausible under it (that remains `localBounds`/`perOccurrenceWorldBounds`'s
   * own, deliberately separate, concern -- RSP-6A prompt §14). `undefined`
   * means the caller did not supply this, never that it is known to
   * mismatch.
   */
  readonly sourceCoordinateConvention?: NeutralGeometryConvention;
}

export interface GeometryAnalysisResourceBudget {
  /** RSP-6A prompt §27/§46: above this triangle count, the bounded topology/orientation scan is skipped (`SKIPPED_RESOURCE_LIMIT`), never silently truncated or sampled and presented as complete. */
  readonly maxTriangleCountForDeepTopologyAnalysis: number;
}

/**
 * CORR1 (2026-09-23): this package previously exported a
 * `DEFAULT_GEOMETRY_ANALYSIS_RESOURCE_BUDGET` constant here, built from
 * `constants.ts`'s hardcoded `DEFAULT_DEEP_TOPOLOGY_TRIANGLE_BUDGET`.
 * Both are removed -- see `constants.ts`'s own doc comment at the site
 * of the removed constant for the full reasoning. `GeometryAnalysisResourceBudget`
 * itself is unchanged and still the exact contract `analyzeGeometrySemantics`
 * accepts; only the "this pure package supplies its own fallback value"
 * behavior is gone. Every caller -- production or test -- now supplies an
 * explicit budget value of its own.
 */
