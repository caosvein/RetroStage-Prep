/**
 * RSP-6B prompt §20 test matrix (cases A-O relevant to this pure,
 * format-neutral package; P/Q/R/S/T are exercised at the adapter/job
 * integration layer -- see `packages/intake/src/geometry-preparation-
 * adapter.test.ts`, and this file's own final block for a note on which
 * matrix items are NOT exercised here and why).
 *
 * Synthetic, hand-built fixtures only -- no parser, no filesystem, no
 * glTF-Transform, matching `geometry-semantics.test.ts`'s own style.
 * Avoids fragile assertions on incidental values (RSP-6B §21) -- every
 * assertion below is either a hand-computed exact expected value (for the
 * pure coordinate-conversion math, where exactness IS the point) or a
 * qualitative disposition/kind/reason-code check.
 */
import { test } from "node:test";
import assert from "node:assert/strict";

import { NEUTRAL_GEOMETRY_CONVENTION } from "@retrostage-prep/asset-semantics";
import { measured, notApplicable, skippedResourceLimit } from "./analysis-completeness.ts";
import {
  prepareGeometry,
  resolveGeometryNormalization,
  applyPositionConversion,
  applyDirectionConversion,
  applyTangentConversion,
  conversionReversesParity,
  isValidSourceCoordinateConversionDescriptor,
  planDegenerateTriangleRemoval,
  planUnreferencedVertexPrune,
  type GeometryPreparationInput,
  type GeometryPreparationPolicy,
  type GeometryPreparationTranslationEligibilityEvidence,
  type SourceCoordinateConversionDescriptor,
  type VertexStreamKnowledge,
} from "./index.ts";

const APPLY: GeometryPreparationPolicy = { applyAutoSafeRepairs: true };
const ASSESS_ONLY: GeometryPreparationPolicy = { applyAutoSafeRepairs: false };

function baseInput(overrides: Partial<GeometryPreparationInput> = {}): GeometryPreparationInput {
  return {
    identity: { sourceGraphHash: "sha256:test", primitiveLocatorValue: "prim:0", meshLocatorValue: "mesh:0" },
    mode: "TRIANGLES",
    indexed: true,
    vertexCount: 3,
    nonFinitePositionCount: measured(0),
    invalidIndexTriangleCount: measured(0),
    hasSkinJointsWeights: false,
    morphTargetCount: 0,
    indices: [0, 1, 2],
    ...overrides,
  };
}

// RSP-6B CORR2 (2026-09-24): the primitive identity every `baseInput()`
// fixture uses (see above) -- reused here so `translationEligibility`
// fixtures bind to the SAME identity by construction, exactly the
// binding `readyForDownstreamSimplification` now requires.
const PREP_IDENTITY = { sourceGraphHash: "sha256:test", primitiveLocatorValue: "prim:0", meshLocatorValue: "mesh:0" };

function eligible(): GeometryPreparationTranslationEligibilityEvidence {
  return { identity: PREP_IDENTITY, eligibility: { status: "ELIGIBLE", reasons: [] } };
}

// --- A: glTF neutral convention (NO_OP) -------------------------------------

void test("A: already-neutral source convention resolves to NO_OP, no descriptor used", () => {
  const outcome = resolveGeometryNormalization({ sourceConvention: NEUTRAL_GEOMETRY_CONVENTION });
  assert.equal(outcome.kind, "ALREADY_NEUTRAL_NO_OP");
  assert.equal(outcome.descriptor, undefined);

  const result = prepareGeometry(
    baseInput({ sourceCoordinateConvention: NEUTRAL_GEOMETRY_CONVENTION, translationEligibility: eligible() }),
    APPLY,
  );
  assert.equal(result.normalization.kind, "ALREADY_NEUTRAL_NO_OP");
  const coord = result.repairAssessments.find((a) => a.kind === "COORDINATE_BASIS_NORMALIZATION");
  assert.equal(coord?.disposition, "AUTO_SAFE");
  // CORR1 blocker 4 regression: glTF's declared-neutral NO_OP path, with
  // otherwise valid geometry, must report the basis READY for RSP-6C.
  // CORR2 (2026-09-24): readiness also now requires a supplied, identity-
  // matched, ELIGIBLE RSP-6A translation eligibility -- see `eligible()`.
  assert.equal(result.readyForDownstreamSimplification, true);
});

// --- B: explicit unit conversion --------------------------------------------

const IDENTITY_BASIS: SourceCoordinateConversionDescriptor["basis"] = { columns: [1, 0, 0, 0, 1, 0, 0, 0, 1] };

void test("B: explicit unit-only conversion scales by the supplied factor, never derives scale from bounds, and is deterministic", () => {
  const descriptor: SourceCoordinateConversionDescriptor = { metersPerSourceUnit: 0.01, basis: IDENTITY_BASIS };
  assert.equal(isValidSourceCoordinateConversionDescriptor(descriptor), true);

  const run = () => applyPositionConversion(descriptor, [100, 200, 300]);
  const first = run();
  const second = run();
  assert.deepEqual(first, [1, 2, 3]);
  assert.deepEqual(second, [1, 2, 3]);
});

// --- C: explicit basis/axis conversion (Z-up right-handed -> Y-up right-handed) ---

// Hand-derived: column0=(1,0,0) keeps X; column2=(0,1,0) sends source-up (Z)
// to neutral-up (Y); column1=(0,0,-1) chosen so column0 x column1 = column2
// (right-handed, determinant +1 -- verified below).
const ZUP_TO_YUP_BASIS: SourceCoordinateConversionDescriptor["basis"] = { columns: [1, 0, 0, 0, 0, -1, 0, 1, 0] };

void test("C: explicit basis conversion produces mathematically correct transformed positions (hand-derived expected value)", () => {
  const descriptor: SourceCoordinateConversionDescriptor = { metersPerSourceUnit: 1, basis: ZUP_TO_YUP_BASIS };
  assert.equal(isValidSourceCoordinateConversionDescriptor(descriptor), true);
  assert.equal(conversionReversesParity(descriptor), false, "a pure up-axis rotation must not reverse parity");

  const converted = applyPositionConversion(descriptor, [2, 3, 5]);
  assert.deepEqual(converted, [2, 5, -3]);
});

void test("C: an ambiguous/incomplete source convention is never guessed -- resolves to SOURCE_CONVENTION_UNKNOWN", () => {
  const outcome = resolveGeometryNormalization({});
  assert.equal(outcome.kind, "SOURCE_CONVENTION_UNKNOWN");

  const result = prepareGeometry(baseInput(), APPLY);
  const coord = result.repairAssessments.find((a) => a.kind === "COORDINATE_BASIS_NORMALIZATION");
  assert.equal(coord?.disposition, "REVIEW_REQUIRED");
  // CORR1 blocker 4 regression: an unknown/unproven REQUIRED source
  // coordinate convention must report the basis NOT READY for RSP-6C --
  // the adapter never independently established neutral semantics here.
  assert.equal(result.readyForDownstreamSimplification, false);
});

void test("C: a malformed (non-orthonormal) descriptor is rejected, never silently accepted", () => {
  const badDescriptor: SourceCoordinateConversionDescriptor = {
    metersPerSourceUnit: 1,
    basis: { columns: [1, 0, 0, 0, 1, 0, 0, 0, 2] }, // not unit-length in column 2
  };
  assert.equal(isValidSourceCoordinateConversionDescriptor(badDescriptor), false);
  const outcome = resolveGeometryNormalization({ explicitConversionDescriptor: badDescriptor });
  assert.equal(outcome.kind, "INVALID_CONVERSION_DESCRIPTOR");
});

// --- D: handedness reflection ------------------------------------------------

const REFLECT_X_BASIS: SourceCoordinateConversionDescriptor["basis"] = { columns: [-1, 0, 0, 0, 1, 0, 0, 0, 1] };

void test("D: handedness reflection correctly transforms position, normal, tangent xyz+handedness, and reports a required winding flip", () => {
  const descriptor: SourceCoordinateConversionDescriptor = { metersPerSourceUnit: 1, basis: REFLECT_X_BASIS };
  assert.equal(isValidSourceCoordinateConversionDescriptor(descriptor), true);
  assert.equal(conversionReversesParity(descriptor), true);

  assert.deepEqual(applyPositionConversion(descriptor, [2, 3, 4]), [-2, 3, 4]);
  assert.deepEqual(applyDirectionConversion(descriptor, [1, 0, 0]), [-1, 0, 0]);

  const convertedTangent = applyTangentConversion(descriptor, [1, 0, 0, 1]);
  assert.deepEqual(convertedTangent, [-1, 0, 0, -1], "tangent handedness (w) must flip exactly when the conversion reverses parity");

  // CORR1 blocker 2 (fail-closed Route B): the pure MATH above is exactly
  // correct and exact-value-tested (that is what this test still proves),
  // but the DISPOSITION for a non-identity conversion must never claim
  // AUTO_SAFE on primitive-level transformability alone -- see the
  // dedicated CORR1 regression test just below for the general case.
  const result = prepareGeometry(baseInput({ explicitConversionDescriptor: descriptor }), APPLY);
  const coord = result.repairAssessments.find((a) => a.kind === "COORDINATE_BASIS_NORMALIZATION");
  assert.equal(coord?.disposition, "REVIEW_REQUIRED");
  assert.equal(result.appliedRepairs.some((r) => r.kind === "COORDINATE_BASIS_NORMALIZATION"), false, "no coordinate-basis mutation is ever applied by this preparation pass");
});

// CORR1 blocker 2 regression guard: a primitive-level explicit,
// mathematically valid, non-identity conversion (with or without a
// parity-reversing winding flip) must NEVER resolve AUTO_SAFE merely
// because this primitive's own positions/normals/tangents are
// individually transformable -- full source-level dependent-semantic
// coverage (node/hierarchy transforms, skin, animation, camera/light) is
// never proven at this single-primitive scope, so this fails closed to
// REVIEW_REQUIRED. This test exists specifically so a future change that
// reintroduces the old AUTO_SAFE fallthrough fails loudly.
void test("D/CORR1: an explicit non-identity coordinate conversion is NEVER classified AUTO_SAFE on primitive-level transformability alone, whether or not it reverses parity", () => {
  for (const descriptor of [
    { metersPerSourceUnit: 0.01, basis: IDENTITY_BASIS }, // unit-only scale, no rotation/reflection
    { metersPerSourceUnit: 1, basis: ZUP_TO_YUP_BASIS }, // pure rotation, no parity reversal
    { metersPerSourceUnit: 1, basis: REFLECT_X_BASIS }, // reflection, parity-reversing, TRIANGLES mode
  ] as const) {
    const result = prepareGeometry(baseInput({ explicitConversionDescriptor: descriptor }), APPLY);
    const coord = result.repairAssessments.find((a) => a.kind === "COORDINATE_BASIS_NORMALIZATION");
    assert.notEqual(
      coord?.disposition,
      "AUTO_SAFE",
      `COORDINATE_BASIS_NORMALIZATION must never be AUTO_SAFE for an EXPLICIT_CONVERSION_RESOLVED outcome (descriptor scale=${String(descriptor.metersPerSourceUnit)}), regardless of parity`,
    );
    assert.equal(result.normalization.kind, "EXPLICIT_CONVERSION_RESOLVED");
    assert.equal(result.readyForDownstreamSimplification, false, "a non-identity conversion that was never proven AUTO_SAFE must never report the basis as ready for RSP-6C");
  }
});

void test("D: a parity-reversing conversion on a non-TRIANGLES mode is REVIEW_REQUIRED, never a naive winding flip", () => {
  const descriptor: SourceCoordinateConversionDescriptor = { metersPerSourceUnit: 1, basis: REFLECT_X_BASIS };
  const result = prepareGeometry(baseInput({ mode: "TRIANGLE_STRIP", explicitConversionDescriptor: descriptor }), APPLY);
  const coord = result.repairAssessments.find((a) => a.kind === "COORDINATE_BASIS_NORMALIZATION");
  assert.equal(coord?.disposition, "REVIEW_REQUIRED");
});

// --- G: source winding ambiguity is never auto-repaired ---------------------

void test("G: this module never derives a winding flip from orientation/topology ambiguity evidence (only from explicit conversion parity)", () => {
  // No sourceConvention, no explicitConversionDescriptor supplied at all --
  // there is structurally no code path here that could read
  // open-surface/non-manifold/signed-volume evidence to invent a flip,
  // because prepareGeometry's input shape carries no such evidence for
  // this repair kind in the first place.
  const result = prepareGeometry(baseInput(), APPLY);
  const coord = result.repairAssessments.find((a) => a.kind === "COORDINATE_BASIS_NORMALIZATION");
  assert.equal(coord?.disposition, "REVIEW_REQUIRED");
  assert.equal(result.appliedRepairs.some((r) => r.kind === "COORDINATE_BASIS_NORMALIZATION"), false);
});

// --- H: invalid required geometry never gets a guessed repair ---------------

void test("H: non-finite positions block every repair kind with UNSAFE_TO_REPAIR, and the basis is reported not ready for RSP-6C", () => {
  const result = prepareGeometry(
    baseInput({ nonFinitePositionCount: measured(2), sourceCoordinateConvention: NEUTRAL_GEOMETRY_CONVENTION }),
    APPLY,
  );
  for (const kind of ["DEGENERATE_TRIANGLE_REMOVAL", "UNREFERENCED_VERTEX_PRUNE"] as const) {
    const a = result.repairAssessments.find((x) => x.kind === kind);
    assert.equal(a?.disposition, "UNSAFE_TO_REPAIR", `${kind} must be UNSAFE_TO_REPAIR under non-finite positions`);
  }
  assert.equal(result.appliedRepairs.length, 0);
  assert.equal(result.readyForDownstreamSimplification, false);
});

void test("H: invalid indices block repair with UNSAFE_TO_REPAIR, never clamped or silently dropped", () => {
  const result = prepareGeometry(baseInput({ invalidIndexTriangleCount: measured(1) }), APPLY);
  const degen = result.repairAssessments.find((a) => a.kind === "DEGENERATE_TRIANGLE_REMOVAL");
  assert.equal(degen?.disposition, "UNSAFE_TO_REPAIR");
  assert.equal(result.readyForDownstreamSimplification, false);
});

// --- I: repeated-index degenerate triangle removal (TRIANGLES) --------------

void test("I: a repeated-index degenerate triangle is removed deterministically with accurate before/after counts; source input array is never mutated", () => {
  // 6 vertices; triangle0 = (2,4,5) valid; triangle1 = (0,0,1) degenerate.
  const indices = [2, 4, 5, 0, 0, 1];
  const indicesCopy = [...indices];
  const input = baseInput({ vertexCount: 6, indices });

  const plan = planDegenerateTriangleRemoval({ mode: "TRIANGLES", indexed: true, vertexCount: 6, indices });
  assert.equal(plan.applicable, true);
  if (plan.applicable) {
    assert.deepEqual(plan.removedTriangleIndices, [1]);
    assert.deepEqual(plan.survivingTriangleIndices, [0]);
  }
  assert.deepEqual(indices, indicesCopy, "planning must never mutate the caller's index buffer");

  const result = prepareGeometry(input, APPLY);
  const degen = result.repairAssessments.find((a) => a.kind === "DEGENERATE_TRIANGLE_REMOVAL");
  assert.equal(degen?.disposition, "AUTO_SAFE");
  assert.equal(result.metrics.triangleCountBefore, 2);
  assert.equal(result.metrics.triangleCountAfter, 1);
  assert.equal(result.metrics.countsChangedOnlyDueToTechnicalCleanup, true);
  assert.deepEqual(indices, indicesCopy, "applying (planning) must never mutate the caller's index buffer");
});

// --- J: TRIANGLE_STRIP/TRIANGLE_FAN must not use TRIANGLES-only logic -------

void test("J: TRIANGLE_STRIP is never processed with independent-TRIANGLES degenerate-removal assumptions", () => {
  const outcome = planDegenerateTriangleRemoval({ mode: "TRIANGLE_STRIP", indexed: true, vertexCount: 5, indices: [0, 1, 2, 2, 3] });
  assert.equal(outcome.applicable, false);

  const result = prepareGeometry(baseInput({ mode: "TRIANGLE_STRIP", indices: [0, 1, 2, 2, 3], vertexCount: 5 }), APPLY);
  const degen = result.repairAssessments.find((a) => a.kind === "DEGENERATE_TRIANGLE_REMOVAL");
  assert.equal(degen?.disposition, "AUTO_SAFE");
  assert.equal(result.appliedRepairs.some((r) => r.kind === "DEGENERATE_TRIANGLE_REMOVAL"), false);
});

// --- K: unused-vertex prune with complete streams ----------------------------

const FULL_STREAM_KNOWLEDGE: VertexStreamKnowledge = {
  allStreamsKnownAndRemappable: true,
  presentSemantics: ["POSITION", "NORMAL", "TEXCOORD_0", "COLOR_0"],
  unresolvedSemantics: [],
};

void test("K: unreferenced vertices are pruned with a correct, exactly-verified index remap when every stream is proven remappable", () => {
  // Same 6-vertex/2-triangle fixture as case I: after degenerate removal
  // only triangle (2,4,5) survives, so original vertices 0,1,3 become
  // unreferenced and must be pruned; 2->0, 4->1, 5->2.
  const indices = [2, 4, 5, 0, 0, 1];
  const result = prepareGeometry(baseInput({ vertexCount: 6, indices, vertexStreamKnowledge: FULL_STREAM_KNOWLEDGE }), APPLY);

  const prune = result.repairAssessments.find((a) => a.kind === "UNREFERENCED_VERTEX_PRUNE");
  assert.equal(prune?.disposition, "AUTO_SAFE");
  assert.equal(result.metrics.vertexCountBefore, 6);
  assert.equal(result.metrics.vertexCountAfter, 3);

  assert.ok(result.vertexRemapPlan !== undefined);
  const plan = result.vertexRemapPlan;
  assert.deepEqual(plan.survivingOriginalVertexIndices, [2, 4, 5]);
  assert.equal(plan.newIndexOfOriginal.get(2), 0);
  assert.equal(plan.newIndexOfOriginal.get(4), 1);
  assert.equal(plan.newIndexOfOriginal.get(5), 2);
  assert.deepEqual(plan.remappedTriangleIndices, [0, 1, 2]);

  const directPlan = planUnreferencedVertexPrune({ originalVertexCount: 6, survivingTriangleVertexIndicesFlat: [2, 4, 5] });
  assert.deepEqual(directPlan.survivingOriginalVertexIndices, [2, 4, 5]);
});

// --- L: incomplete attribute-stream knowledge blocks pruning ----------------

void test("L: pruning is refused (REVIEW_REQUIRED) when stream completeness is not proven, even though a plan would otherwise be computable", () => {
  const noKnowledge = prepareGeometry(baseInput({ vertexCount: 6, indices: [2, 4, 5, 0, 0, 1] }), APPLY);
  const pruneNoKnowledge = noKnowledge.repairAssessments.find((a) => a.kind === "UNREFERENCED_VERTEX_PRUNE");
  assert.equal(pruneNoKnowledge?.disposition, "REVIEW_REQUIRED");
  assert.equal(noKnowledge.vertexRemapPlan, undefined);

  const partialKnowledge: VertexStreamKnowledge = {
    allStreamsKnownAndRemappable: false,
    presentSemantics: ["POSITION", "_MY_CUSTOM"],
    unresolvedSemantics: ["_MY_CUSTOM"],
  };
  const result = prepareGeometry(
    baseInput({ vertexCount: 6, indices: [2, 4, 5, 0, 0, 1], vertexStreamKnowledge: partialKnowledge }),
    APPLY,
  );
  const prune = result.repairAssessments.find((a) => a.kind === "UNREFERENCED_VERTEX_PRUNE");
  assert.equal(prune?.disposition, "REVIEW_REQUIRED");
  assert.equal(result.vertexRemapPlan, undefined);
  assert.ok(prune?.reasons.some((r) => r.message.includes("_MY_CUSTOM")));
});

// --- M: preservation-sensitive geometry is never destructively touched -----

void test("M: skin joints/weights present -> coordinate conversion is UNSAFE_TO_REPAIR, never partially applied", () => {
  const descriptor: SourceCoordinateConversionDescriptor = { metersPerSourceUnit: 1, basis: ZUP_TO_YUP_BASIS };
  const result = prepareGeometry(baseInput({ explicitConversionDescriptor: descriptor, hasSkinJointsWeights: true }), APPLY);
  const coord = result.repairAssessments.find((a) => a.kind === "COORDINATE_BASIS_NORMALIZATION");
  assert.equal(coord?.disposition, "UNSAFE_TO_REPAIR");
  // CORR1 blocker 4 regression: a required, preservation-sensitive-
  // uncovered conversion must report the basis NOT READY for RSP-6C.
  assert.equal(result.readyForDownstreamSimplification, false);
});

void test("M: morph targets present -> coordinate conversion is UNSAFE_TO_REPAIR, never partially applied", () => {
  const descriptor: SourceCoordinateConversionDescriptor = { metersPerSourceUnit: 1, basis: ZUP_TO_YUP_BASIS };
  const result = prepareGeometry(baseInput({ explicitConversionDescriptor: descriptor, morphTargetCount: 4 }), APPLY);
  const coord = result.repairAssessments.find((a) => a.kind === "COORDINATE_BASIS_NORMALIZATION");
  assert.equal(coord?.disposition, "UNSAFE_TO_REPAIR");
  assert.equal(result.readyForDownstreamSimplification, false);
});

// --- O: deterministic ordering -----------------------------------------------

void test("O: equivalent inputs discovered in different property/array construction order produce an equivalent, deep-equal result", () => {
  const knowledgeA: VertexStreamKnowledge = {
    allStreamsKnownAndRemappable: true,
    presentSemantics: ["POSITION", "NORMAL", "TEXCOORD_0"],
    unresolvedSemantics: [],
  };
  const knowledgeB: VertexStreamKnowledge = {
    unresolvedSemantics: [],
    presentSemantics: ["TEXCOORD_0", "NORMAL", "POSITION"].slice().reverse(),
    allStreamsKnownAndRemappable: true,
  };
  const indicesA = [2, 4, 5, 0, 0, 1];
  const indicesB = Array.from(new Uint32Array(indicesA)); // same values, different underlying construction

  const resultA = prepareGeometry(baseInput({ vertexCount: 6, indices: indicesA, vertexStreamKnowledge: knowledgeA }), APPLY);
  const resultB = prepareGeometry(baseInput({ vertexCount: 6, indices: indicesB, vertexStreamKnowledge: knowledgeB }), APPLY);

  assert.deepEqual(resultA.metrics, resultB.metrics);
  assert.deepEqual(
    resultA.repairAssessments.map((a) => ({ kind: a.kind, disposition: a.disposition })),
    resultB.repairAssessments.map((a) => ({ kind: a.kind, disposition: a.disposition })),
  );
  assert.deepEqual(resultA.vertexRemapPlan?.survivingOriginalVertexIndices, resultB.vertexRemapPlan?.survivingOriginalVertexIndices);
});

void test("F (instancing/no baking): GeometryPreparationInput carries no occurrence/scene-graph transform, so this module structurally cannot bake or collapse a per-occurrence mirror into a shared mesh's own vertex data", () => {
  // Calling prepareGeometry twice on the identical primitive-level input
  // (simulating two different occurrences of the same shared mesh, one of
  // which would be mirrored at the SCENE-GRAPH level -- information this
  // module never receives) must yield byte-for-byte identical output.
  const input = baseInput({ vertexCount: 6, indices: [2, 4, 5, 0, 0, 1], vertexStreamKnowledge: FULL_STREAM_KNOWLEDGE });
  const resultOccurrenceOne = prepareGeometry(input, APPLY);
  const resultOccurrenceTwo = prepareGeometry(input, APPLY);
  assert.deepEqual(resultOccurrenceOne, resultOccurrenceTwo);
});

void test("assess-only policy never mutates counts/produces a remap plan, but still computes every disposition", () => {
  const result = prepareGeometry(
    baseInput({ vertexCount: 6, indices: [2, 4, 5, 0, 0, 1], vertexStreamKnowledge: FULL_STREAM_KNOWLEDGE }),
    ASSESS_ONLY,
  );
  assert.equal(result.appliedRepairs.length, 0);
  assert.equal(result.vertexRemapPlan, undefined);
  assert.equal(result.metrics.vertexCountAfter, result.metrics.vertexCountBefore);
  const degen = result.repairAssessments.find((a) => a.kind === "DEGENERATE_TRIANGLE_REMOVAL");
  assert.equal(degen?.disposition, "AUTO_SAFE", "disposition is still computed under assess-only policy");
});

// CORR1 blocker 4 correction: the previous version of this test asserted
// readiness stayed true through a REVIEW_REQUIRED item using a fixture
// (`baseInput()` with no source convention at all) that was ITSELF a
// coordinate-normalization-prerequisite REVIEW_REQUIRED case -- exactly
// the bug independent review flagged ("unknown required source
// coordinate convention -> NOT READY unless the admitted adapter has
// independently established neutral semantics"). Split into two tests
// that correctly distinguish an OPTIONAL technical-cleanup REVIEW_REQUIRED
// item (never blocks readiness) from the coordinate-normalization
// PREREQUISITE's own REVIEW_REQUIRED/UNSAFE_TO_REPAIR (always blocks it).

void test("readyForDownstreamSimplification stays true through an OPTIONAL cleanup REVIEW_REQUIRED item (a review item on a non-prerequisite repair is a remaining warning, not a blocker)", () => {
  // Coordinate normalization is AUTO_SAFE (declared-neutral NO_OP);
  // unreferenced-vertex-prune is REVIEW_REQUIRED only because no
  // vertexStreamKnowledge was supplied -- an OPTIONAL cleanup item, not a
  // normalization prerequisite.
  const result = prepareGeometry(
    baseInput({
      sourceCoordinateConvention: NEUTRAL_GEOMETRY_CONVENTION,
      vertexCount: 6,
      indices: [2, 4, 5, 0, 0, 1],
      translationEligibility: eligible(),
    }),
    APPLY,
  );
  const coord = result.repairAssessments.find((a) => a.kind === "COORDINATE_BASIS_NORMALIZATION");
  const prune = result.repairAssessments.find((a) => a.kind === "UNREFERENCED_VERTEX_PRUNE");
  assert.equal(coord?.disposition, "AUTO_SAFE");
  assert.equal(prune?.disposition, "REVIEW_REQUIRED");
  assert.equal(result.readyForDownstreamSimplification, true);
  assert.ok(result.reviewRequiredReasons.length > 0);
  // CORR2: this OPTIONAL cleanup REVIEW_REQUIRED item must not leak into
  // downstreamReadinessBlockedReasons -- that array is scoped to the
  // eligibility/evidence-completeness gate only.
  assert.deepEqual(result.downstreamReadinessBlockedReasons, []);
});

void test("readyForDownstreamSimplification is false when the coordinate-normalization PREREQUISITE itself is REVIEW_REQUIRED (an unproven source convention), even with no known-invalid geometry", () => {
  const result = prepareGeometry(baseInput(), APPLY); // no source convention, no descriptor -> coordinate REVIEW_REQUIRED (SOURCE_CONVENTION_UNKNOWN)
  const coord = result.repairAssessments.find((a) => a.kind === "COORDINATE_BASIS_NORMALIZATION");
  assert.equal(coord?.disposition, "REVIEW_REQUIRED");
  assert.equal(result.readyForDownstreamSimplification, false);
  assert.ok(result.reviewRequiredReasons.length > 0);
});

// --- RSP-6B CORR2 (2026-09-24): readiness must incorporate RSP-6A's own
// accepted translation eligibility, and "not positively checked" must
// never read as "checked and safe" -----------------------------------

void test("CORR2 A: neutral glTF + RSP-6A BLOCKED (skinned) translation eligibility -> readyForDownstreamSimplification is false, even though coordinate normalization and known-invalid-geometry checks are otherwise clean", () => {
  const result = prepareGeometry(
    baseInput({
      sourceCoordinateConvention: NEUTRAL_GEOMETRY_CONVENTION,
      translationEligibility: {
        identity: PREP_IDENTITY,
        eligibility: {
          status: "BLOCKED",
          reasons: [
            {
              code: "GEOMETRY_SKINNED_TOPOLOGY_TRANSLATION_UNSUPPORTED",
              message: "Skinned geometry (joints/weights present); topology-changing translation is blocked for RSP-6's first loop pending a dedicated supported path.",
            },
          ],
        },
      },
    }),
    APPLY,
  );
  const coord = result.repairAssessments.find((a) => a.kind === "COORDINATE_BASIS_NORMALIZATION");
  assert.equal(coord?.disposition, "AUTO_SAFE", "coordinate normalization itself is clean -- the block comes from RSP-6A eligibility, not from this repair kind");
  assert.equal(result.readyForDownstreamSimplification, false);
  assert.ok(result.downstreamReadinessBlockedReasons.some((r) => r.code === "GEOMETRY_SKINNED_TOPOLOGY_TRANSLATION_UNSUPPORTED"));
});

void test("CORR2 B: neutral glTF + RSP-6A BLOCKED (morph target) translation eligibility -> readyForDownstreamSimplification is false", () => {
  const result = prepareGeometry(
    baseInput({
      sourceCoordinateConvention: NEUTRAL_GEOMETRY_CONVENTION,
      translationEligibility: {
        identity: PREP_IDENTITY,
        eligibility: {
          status: "BLOCKED",
          reasons: [
            {
              code: "GEOMETRY_MORPH_TARGET_TOPOLOGY_TRANSLATION_REQUIRES_PROOF",
              message: "Geometry carries 4 morph target(s); topology-changing simplification requires dedicated proof (Source 16) not yet available.",
            },
          ],
        },
      },
    }),
    APPLY,
  );
  assert.equal(result.readyForDownstreamSimplification, false);
  assert.ok(result.downstreamReadinessBlockedReasons.some((r) => r.code === "GEOMETRY_MORPH_TARGET_TOPOLOGY_TRANSLATION_REQUIRES_PROOF"));
});

void test("CORR2 C: RSP-6A REVIEW_REQUIRED translation eligibility is never treated as automatic readiness, and RSP-6A's own accepted decision is never overridden", () => {
  const result = prepareGeometry(
    baseInput({
      sourceCoordinateConvention: NEUTRAL_GEOMETRY_CONVENTION,
      translationEligibility: {
        identity: PREP_IDENTITY,
        eligibility: {
          status: "REVIEW_REQUIRED",
          reasons: [{ code: "GEOMETRY_MIRRORED_TRANSFORM", message: "At least one occurrence has a mirrored (negative-determinant) transform." }],
        },
      },
    }),
    APPLY,
  );
  assert.equal(result.readyForDownstreamSimplification, false);
  assert.ok(result.downstreamReadinessBlockedReasons.some((r) => r.code === "GEOMETRY_MIRRORED_TRANSFORM"));
});

void test("CORR2 D: RSP-6A ELIGIBLE translation eligibility + neutral coordinate convention + positively-complete required evidence -> readyForDownstreamSimplification is true", () => {
  const result = prepareGeometry(
    baseInput({ sourceCoordinateConvention: NEUTRAL_GEOMETRY_CONVENTION, translationEligibility: eligible() }),
    APPLY,
  );
  assert.equal(result.readyForDownstreamSimplification, true);
  assert.deepEqual(result.downstreamReadinessBlockedReasons, []);
});

void test("CORR2: SKIPPED_RESOURCE_LIMIT invalid-index evidence is never treated as 'checked and safe' -- readyForDownstreamSimplification is false even with an otherwise-ELIGIBLE eligibility and AUTO_SAFE coordinate normalization ('we did not check it' != 'it passed')", () => {
  const result = prepareGeometry(
    baseInput({
      sourceCoordinateConvention: NEUTRAL_GEOMETRY_CONVENTION,
      invalidIndexTriangleCount: skippedResourceLimit("triangle count exceeds the supplied execution-safety budget"),
      translationEligibility: eligible(),
    }),
    APPLY,
  );
  const degen = result.repairAssessments.find((a) => a.kind === "DEGENERATE_TRIANGLE_REMOVAL");
  assert.notEqual(degen?.disposition, "UNSAFE_TO_REPAIR", "an unmeasured (never a MEASURED-positive) invalid-index count must not itself force UNSAFE_TO_REPAIR on the per-repair assessment -- this is specifically about the readiness SUMMARY flag");
  assert.equal(result.readyForDownstreamSimplification, false);
  assert.ok(result.downstreamReadinessBlockedReasons.some((r) => r.code === "GEOMETRY_PREP_REQUIRED_EVIDENCE_INCOMPLETE"));
});

void test("CORR2: NOT_APPLICABLE required-geometry evidence counts as positively complete (the check genuinely does not apply), distinct from SKIPPED_RESOURCE_LIMIT/UNAVAILABLE", () => {
  const result = prepareGeometry(
    baseInput({
      sourceCoordinateConvention: NEUTRAL_GEOMETRY_CONVENTION,
      invalidIndexTriangleCount: notApplicable("primitive mode is not a triangle-family mode"),
      translationEligibility: eligible(),
    }),
    APPLY,
  );
  assert.equal(result.readyForDownstreamSimplification, true);
  assert.deepEqual(result.downstreamReadinessBlockedReasons, []);
});

void test("CORR2 (identity binding): translationEligibility bound to a DIFFERENT primitive identity is treated as not supplied (fails closed), never trusted for the wrong primitive, using only the existing GeometryAnalysisIdentity model", () => {
  const result = prepareGeometry(
    baseInput({
      sourceCoordinateConvention: NEUTRAL_GEOMETRY_CONVENTION,
      translationEligibility: {
        identity: { sourceGraphHash: "sha256:a-DIFFERENT-source", primitiveLocatorValue: "prim:0", meshLocatorValue: "mesh:0" },
        eligibility: { status: "ELIGIBLE", reasons: [] },
      },
    }),
    APPLY,
  );
  assert.equal(result.readyForDownstreamSimplification, false);
  assert.ok(result.downstreamReadinessBlockedReasons.some((r) => r.code === "GEOMETRY_PREP_TRANSLATION_ELIGIBILITY_IDENTITY_MISMATCH"));
});

void test("CORR2: no translationEligibility supplied at all fails closed exactly like a non-ELIGIBLE status -- absence of proof is never treated as proof of readiness", () => {
  const result = prepareGeometry(baseInput({ sourceCoordinateConvention: NEUTRAL_GEOMETRY_CONVENTION }), APPLY);
  assert.equal(result.readyForDownstreamSimplification, false);
  assert.ok(result.downstreamReadinessBlockedReasons.some((r) => r.code === "GEOMETRY_PREP_TRANSLATION_ELIGIBILITY_NOT_SUPPLIED"));
});

// --- RSP-6B CORR3 (2026-09-24): identitiesMatch() must compare the
// COMPLETE existing GeometryAnalysisIdentity, including
// contentSelectionIdentityValue -- independent review found CORR2's
// comparator deliberately skipped this field, which is the governed
// RSP-4 logical-content selection authority RSP-6A production already
// binds into geometry semantic reports. Production-shaped fixtures below
// actually carry contentSelectionIdentityValue, never only the legacy
// optional-field-absent shape. -----------------------------------------

void test("CORR3 A: translationEligibility identity agrees on sourceGraphHash/mesh/primitive locators but carries a DIFFERENT contentSelectionIdentityValue -> fails closed, never trusted for the wrong logical-content selection", () => {
  const preparationIdentity = { ...PREP_IDENTITY, contentSelectionIdentityValue: "content-selection:sha256:test:selector-a" };
  const eligibilityIdentity = { ...PREP_IDENTITY, contentSelectionIdentityValue: "content-selection:sha256:test:selector-b" };
  const result = prepareGeometry(
    baseInput({
      identity: preparationIdentity,
      sourceCoordinateConvention: NEUTRAL_GEOMETRY_CONVENTION,
      translationEligibility: { identity: eligibilityIdentity, eligibility: { status: "ELIGIBLE", reasons: [] } },
    }),
    APPLY,
  );
  assert.equal(result.readyForDownstreamSimplification, false);
  assert.ok(result.downstreamReadinessBlockedReasons.some((r) => r.code === "GEOMETRY_PREP_TRANSLATION_ELIGIBILITY_IDENTITY_MISMATCH"));
});

void test("CORR3 B: preparation input identity carries a contentSelectionIdentityValue but the supplied translationEligibility identity omits it entirely -> fails closed (present vs. absent is a mismatch, never treated as compatible)", () => {
  const preparationIdentity = { ...PREP_IDENTITY, contentSelectionIdentityValue: "content-selection:sha256:test:selector-a" };
  const result = prepareGeometry(
    baseInput({
      identity: preparationIdentity,
      sourceCoordinateConvention: NEUTRAL_GEOMETRY_CONVENTION,
      // Eligibility identity omits contentSelectionIdentityValue (the
      // legacy shape) even though the preparation identity now supplies
      // one -- must not be treated as "close enough."
      translationEligibility: { identity: PREP_IDENTITY, eligibility: { status: "ELIGIBLE", reasons: [] } },
    }),
    APPLY,
  );
  assert.equal(result.readyForDownstreamSimplification, false);
  assert.ok(result.downstreamReadinessBlockedReasons.some((r) => r.code === "GEOMETRY_PREP_TRANSLATION_ELIGIBILITY_IDENTITY_MISMATCH"));
});

void test("CORR3 C: a COMPLETE identity match, including a matching contentSelectionIdentityValue, still permits the normal ELIGIBLE path to become ready", () => {
  const identity = { ...PREP_IDENTITY, contentSelectionIdentityValue: "content-selection:sha256:test:selector-a" };
  const result = prepareGeometry(
    baseInput({
      identity,
      sourceCoordinateConvention: NEUTRAL_GEOMETRY_CONVENTION,
      translationEligibility: { identity, eligibility: { status: "ELIGIBLE", reasons: [] } },
    }),
    APPLY,
  );
  assert.equal(result.readyForDownstreamSimplification, true);
  assert.deepEqual(result.downstreamReadinessBlockedReasons, []);
});

// --- explicitly NOT covered in this file (documented, never silently skipped) ---
//
// P (source immutability through the REAL job path), S (processing-ir
// integration), and T (a real GLB/glTF fixture through the actual admitted
// job/adapter path) require a real glTF-Transform Document and/or a real
// ProcessingOperationDefinition registry -- neither of which this pure,
// dependency-free package may depend on. See
// `packages/intake/src/geometry-preparation-adapter.test.ts` (P, T, and
// stream-completeness proof against a real Document) and
// `packages/intake/src/geometry-preparation-operation-definition.test.ts`
// (S) for those.
//
// Q (resource budget) and R (cancellation/timeout) ARE implemented and
// proven, as of RSP-6B CORR1 (2026-09-24) -- the trusted orchestration
// layer that invokes this pure function inside a bounded job is
// `@retrostage-prep/processing-jobs`'s `ProcessingJobRunner`, exercised
// through the real worker/job seam in
// `packages/intake/src/geometry-preparation-job.test.ts` (an extremely
// short `timeoutMs` resolves `TIMED_OUT`; `handle.cancel()` resolves
// `CANCELLED`; neither ever adopts a partial result) -- this comment
// previously and incorrectly described Q/R as unimplemented.
//
// The RSP-6B CORR2 (2026-09-24) DOMAIN-budget proof -- a triangle-analysis
// budget lower than a real fixture's actual triangle count, producing
// `SKIPPED_RESOURCE_LIMIT` deep evidence and a correctly-not-ready result,
// distinct from the execution-safety TIME budget Q already proves -- is
// also in `geometry-preparation-job.test.ts`, since it requires the real
// adapter's `runTriangleScan`/`maxTriangleCountForDeepAnalysis` plumbing
// this pure package's own `prepareGeometry` does not itself own.
