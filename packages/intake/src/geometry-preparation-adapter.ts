/**
 * RSP-6B prompt §9/§15: the glTF-specific adapter that applies
 * `@retrostage-prep/geometry`'s FORMAT-NEUTRAL preparation assessment and
 * remap PLAN to a REAL, transient `@gltf-transform/core` `Document`
 * primitive -- the ownership split RSP-6B §9 asks for explicitly:
 * packages/geometry owns the policy/plan, this adapter is the only place
 * that reads every real accessor/attribute and actually mutates them.
 *
 * Production execution boundary (RSP-6B §15/§16): this adapter mutates
 * only the IN-MEMORY, TRANSIENT `Document` a job already holds (e.g. the
 * one `gltf-transform-worker.ts` builds from admitted source bytes) --
 * never the original source file/bytes. It performs no filesystem I/O
 * itself. A caller that wants a materialized derived GLB writes the
 * mutated `Document` out through the caller's own trusted boundary
 * (`NodeIO#write`), never through this module.
 *
 * Vertex-stream-completeness proof (RSP-6B §9(B)/§L): this adapter
 * classifies POSITION/NORMAL/TANGENT/TEXCOORD_n/COLOR_n as provably
 * remappable (plain per-vertex numeric arrays this adapter gathers
 * generically via `Accessor#getElementSize()`), and everything else --
 * JOINTS_n/WEIGHTS_n (preservation-sensitive skin data; RSP-6A/RSP-6B
 * treat a destructive transform of skin data as requiring dedicated proof
 * this adapter does not yet supply) and any other custom/application-
 * specific semantic -- as UNRESOLVED. A primitive with morph targets is
 * also marked unresolved (`MORPH_TARGETS`), since each target's own
 * POSITION/NORMAL/TANGENT delta accessors would also need remapping in
 * lockstep and this adapter does not implement that. This is a
 * deliberately conservative, honest starting classification -- widening
 * it is future work, not silently assumed here.
 *
 * Mutation scope (adapter-level, distinct from and narrower than the
 * pure package's own AUTO_SAFE disposition): this adapter only APPLIES a
 * repair for an INDEXED primitive. A non-indexed primitive may still be
 * correctly ASSESSED AUTO_SAFE by the pure package (e.g. a degenerate
 * triangle in a raw, non-indexed TRIANGLES stream), but this adapter
 * version does not yet implement the real mutation for that case and
 * reports `mutationApplied: false` honestly rather than partially
 * applying one.
 */
import type { Accessor, Primitive } from "@gltf-transform/core";
import { NEUTRAL_GEOMETRY_CONVENTION } from "@retrostage-prep/asset-semantics";
import {
  countNonFinitePositions,
  expandSurvivingTriangleIndicesToFlatVertexIndices,
  isTriangleFamilyMode,
  measured,
  notApplicable,
  planDegenerateTriangleRemoval,
  prepareGeometry,
  runTriangleScan,
  skippedResourceLimit,
  type AnalyzedEvidence,
  type GeometryAnalysisIdentity,
  type GeometryPreparationResult,
  type GeometryPreparationTranslationEligibilityEvidence,
  type GeometryPrimitiveMode,
  type GeometryRepairKind,
  type NumericBuffer,
  type VertexStreamKnowledge,
} from "@retrostage-prep/geometry";

const MODE_NUMBER_TO_NAME: ReadonlyMap<number, GeometryPrimitiveMode> = new Map([
  [0, "POINTS"],
  [1, "LINES"],
  [2, "LINE_LOOP"],
  [3, "LINE_STRIP"],
  [4, "TRIANGLES"],
  [5, "TRIANGLE_STRIP"],
  [6, "TRIANGLE_FAN"],
]);

// RSP-6C (2026-09-24): exported -- this small, glTF-mode-number-to-
// name decoder has nothing preparation-specific about it, and
// `geometry-candidate-adapter.ts` needs the exact same decoding. A
// narrow, additive export surface widening, not a rewrite of any
// accepted RSP-6B behavior (RSP-6C §46 "keep surgical").
export function modeNameFromPrimitive(primitive: Primitive): GeometryPrimitiveMode {
  const name = MODE_NUMBER_TO_NAME.get(primitive.getMode());
  if (name === undefined) {
    throw new Error(`geometry-preparation-adapter: unrecognized glTF primitive mode number ${String(primitive.getMode())}.`);
  }
  return name;
}

/** Semantics this adapter can generically gather/reindex without any per-semantic special-casing (plain per-vertex numeric arrays; element size read from the real accessor, never assumed). */
function isGenericallyRemappableSemantic(semantic: string): boolean {
  return (
    semantic === "POSITION" ||
    semantic === "NORMAL" ||
    semantic === "TANGENT" ||
    semantic.startsWith("TEXCOORD_") ||
    semantic.startsWith("COLOR_")
  );
}

function buildVertexStreamKnowledge(primitive: Primitive): VertexStreamKnowledge {
  const semantics = primitive.listSemantics();
  const unresolved = semantics.filter((s) => !isGenericallyRemappableSemantic(s));
  const morphTargetCount = primitive.listTargets().length;
  const unresolvedSemantics = morphTargetCount > 0 ? [...unresolved, "MORPH_TARGETS"] : unresolved;
  return {
    allStreamsKnownAndRemappable: unresolvedSemantics.length === 0,
    presentSemantics: semantics,
    unresolvedSemantics,
  };
}

function computeInvalidIndexTriangleCountEvidence(params: {
  readonly mode: GeometryPrimitiveMode;
  readonly indexed: boolean;
  readonly vertexCount: number;
  readonly positions: NumericBuffer;
  readonly indices: NumericBuffer | undefined;
  readonly maxTriangleCountForDeepAnalysis: number;
}): AnalyzedEvidence<number> {
  if (!isTriangleFamilyMode(params.mode)) {
    return notApplicable("primitive mode is not a triangle-family mode");
  }
  const outcome = runTriangleScan({
    mode: params.mode,
    indexed: params.indexed,
    vertexCount: params.vertexCount,
    positions: params.positions,
    ...(params.indices !== undefined ? { indices: params.indices } : {}),
    maxTriangleCount: params.maxTriangleCountForDeepAnalysis,
  });
  if (outcome.kind === "SKIPPED_RESOURCE_LIMIT") {
    return skippedResourceLimit(`triangle count ${String(outcome.triangleCount)} exceeds the supplied execution-safety budget (${String(outcome.budget)}).`);
  }
  if (outcome.kind === "NOT_APPLICABLE") {
    return notApplicable(outcome.reason);
  }
  return measured(outcome.result.invalidIndexTriangleCount);
}

export interface GeometryPreparationAdapterOptions {
  readonly identity: GeometryAnalysisIdentity;
  /** Explicit, orchestration-supplied execution-safety budget (RSP-6B §17: this adapter never invents its own default) -- reuse the caller's existing `DEFAULT_GEOMETRY_DEEP_ANALYSIS_TRIANGLE_BUDGET`-style constant. */
  readonly maxTriangleCountForDeepAnalysis: number;
  readonly applyAutoSafeRepairs: boolean;
  /**
   * RSP-6B CORR2 (2026-09-24): the caller's already-accepted RSP-6A
   * `GeometryTranslationEligibility` for this exact primitive, bound to
   * `identity` above -- passed straight through to `prepareGeometry` as
   * evidence, never recomputed or approximated here. See
   * `GeometryPreparationInput.translationEligibility`'s own doc comment
   * (`@retrostage-prep/geometry`) for the exact readiness-gating rule.
   */
  readonly translationEligibility?: GeometryPreparationTranslationEligibilityEvidence;
}

export interface GeometryPreparationAdapterResult {
  readonly preparationResult: GeometryPreparationResult;
  readonly mutationApplied: boolean;
  readonly appliedRepairKinds: readonly GeometryRepairKind[];
  readonly vertexStreamKnowledge: VertexStreamKnowledge;
}

/** A same-typed, fresh TypedArray of `length` elements, constructed from `sample`'s own constructor -- preserves the accessor's real component type (e.g. Float32Array for POSITION, a normalized Uint8Array for a packed COLOR_0) without this module needing to enumerate every possible glTF component type itself. */
function sameTypedArray(sample: NonNullable<ReturnType<Accessor["getArray"]>>, length: number): NonNullable<ReturnType<Accessor["getArray"]>> {
  const Ctor = sample.constructor as unknown as new (n: number) => NonNullable<ReturnType<Accessor["getArray"]>>;
  return new Ctor(length);
}

function gatherAccessorRows(accessor: Accessor, survivingOriginalVertexIndices: readonly number[]): Accessor {
  const elementSize = accessor.getElementSize();
  const sourceArray = accessor.getArray();
  if (sourceArray === null) {
    throw new Error("geometry-preparation-adapter: accessor has no backing array to gather from.");
  }
  const output = sameTypedArray(sourceArray, survivingOriginalVertexIndices.length * elementSize);
  survivingOriginalVertexIndices.forEach((originalIndex, newIndex) => {
    for (let c = 0; c < elementSize; c++) {
      output[newIndex * elementSize + c] = sourceArray[originalIndex * elementSize + c] as number;
    }
  });
  accessor.setArray(output);
  return accessor;
}

/**
 * Runs RSP-6B geometry preparation for one real primitive and, when
 * `options.applyAutoSafeRepairs` is true and the underlying primitive is
 * indexed, mutates that primitive's real accessors in place to reflect
 * the AUTO_SAFE repairs actually applied. Never touches anything outside
 * this one primitive (no scene/node/skin/animation mutation -- RSP-6B
 * §15/§16 scope).
 */
export function prepareGeometryForPrimitive(
  primitive: Primitive,
  options: GeometryPreparationAdapterOptions,
): GeometryPreparationAdapterResult {
  const positionAccessor = primitive.getAttribute("POSITION");
  if (positionAccessor === null) {
    throw new Error("geometry-preparation-adapter: primitive has no POSITION accessor; caller must not invoke this adapter for a structurally invalid primitive.");
  }
  const mode = modeNameFromPrimitive(primitive);
  const indexAccessor = primitive.getIndices();
  const indexed = indexAccessor !== null;
  const positions = positionAccessor.getArray();
  if (positions === null) {
    throw new Error("geometry-preparation-adapter: POSITION accessor has no backing array.");
  }
  const vertexCount = positionAccessor.getCount();
  const indices: NumericBuffer | undefined = indexAccessor?.getArray() ?? undefined;

  const nonFinitePositionCount = measured(countNonFinitePositions(positions));
  const invalidIndexTriangleCount = computeInvalidIndexTriangleCountEvidence({
    mode,
    indexed,
    vertexCount,
    positions,
    indices,
    maxTriangleCountForDeepAnalysis: options.maxTriangleCountForDeepAnalysis,
  });
  const hasSkinJointsWeights = primitive.listSemantics().some((s) => s.startsWith("JOINTS_"));
  const morphTargetCount = primitive.listTargets().length;
  const vertexStreamKnowledge = buildVertexStreamKnowledge(primitive);

  const preparationResult = prepareGeometry(
    {
      identity: options.identity,
      mode,
      indexed,
      vertexCount,
      nonFinitePositionCount,
      invalidIndexTriangleCount,
      hasSkinJointsWeights,
      morphTargetCount,
      indices,
      // glTF's own declared convention is, by specification, always
      // meter/+Y/right-handed -- this is a declared FORMAT fact, never
      // inferred from this primitive's own geometry (RSP-6B §7).
      sourceCoordinateConvention: NEUTRAL_GEOMETRY_CONVENTION,
      vertexStreamKnowledge,
      // exactOptionalPropertyTypes: options.translationEligibility is
      // GeometryPreparationTranslationEligibilityEvidence | undefined
      // (an optional property read), but the target property's own
      // declared type has no explicit | undefined -- conditionally spread
      // it, mirroring preparation.ts's own sourceCoordinateConvention/
      // explicitConversionDescriptor pattern, rather than ever writing an
      // explicit undefined into the property.
      ...(options.translationEligibility !== undefined ? { translationEligibility: options.translationEligibility } : {}),
    },
    { applyAutoSafeRepairs: options.applyAutoSafeRepairs },
  );

  const appliedRepairKinds = preparationResult.appliedRepairs.map((r) => r.kind);
  let mutationApplied = false;

  if (options.applyAutoSafeRepairs && indexed && indexAccessor !== null && appliedRepairKinds.length > 0) {
    const degenerateApplied = appliedRepairKinds.includes("DEGENERATE_TRIANGLE_REMOVAL");
    const pruneApplied = appliedRepairKinds.includes("UNREFERENCED_VERTEX_PRUNE");

    // Recompute the plain (pre-vertex-remap) surviving-triangle set --
    // pure, deterministic, and cheap; the SAFETY decision was already
    // made by `prepareGeometry` above (only `AUTO_SAFE`-disposition
    // repairs ever appear in `appliedRepairs`), this is purely mechanical
    // re-derivation for real application.
    const degenPlan = planDegenerateTriangleRemoval({ mode, indexed, vertexCount, indices });

    if (degenPlan.applicable) {
      if (pruneApplied && preparationResult.vertexRemapPlan !== undefined) {
        const plan = preparationResult.vertexRemapPlan;
        for (const semantic of primitive.listSemantics()) {
          if (!isGenericallyRemappableSemantic(semantic)) {
            continue;
          }
          const accessor = primitive.getAttribute(semantic);
          if (accessor !== null) {
            gatherAccessorRows(accessor, plan.survivingOriginalVertexIndices);
          }
        }
        const newIndexArray = new Uint32Array(plan.remappedTriangleIndices);
        indexAccessor.setArray(newIndexArray);
        mutationApplied = true;
      } else if (degenerateApplied) {
        const flat = expandSurvivingTriangleIndicesToFlatVertexIndices({
          indexed,
          indices,
          survivingTriangleIndices: degenPlan.survivingTriangleIndices,
        });
        indexAccessor.setArray(new Uint32Array(flat));
        mutationApplied = true;
      }
    }
  }

  return { preparationResult, mutationApplied, appliedRepairKinds, vertexStreamKnowledge };
}
