/**
 * RSP-6A prompt §35-56 test matrix (cases A-U): synthetic, hand-built
 * geometry fixtures exercising `analyzeGeometrySemantics` and the
 * `buildGeometryAnalysisInputsFromInspectionResult` adapter. No parser, no
 * filesystem, no glTF-Transform, no Babylon, no worker -- pure data/
 * pure-function tests, matching every sibling package's own test style
 * (see e.g. `packages/asset-semantics/src/asset-semantics.test.ts`).
 *
 * Deliberately avoids asserting exact incidental counts (edge counts,
 * triangle counts derived only from an arbitrary fixture shape) where the
 * spec itself only cares about a qualitative outcome (state, eligibility
 * status, presence of a specific diagnostic code) -- RSP-6A prompt's own
 * "avoid fragile tests" guidance.
 */
import { test } from "node:test";
import assert from "node:assert/strict";

import { NEUTRAL_GEOMETRY_CONVENTION } from "@retrostage-prep/asset-semantics";
import type { InspectionResult } from "@retrostage-prep/inspection";

import {
  analyzeGeometrySemantics,
  classifyGeometry,
  buildGeometryAnalysisInputsFromInspectionResult,
  type GeometryAnalysisInput,
  type GeometryAnalysisResourceBudget,
  type GeometryOccurrenceTransform,
  type GeometryAttributePresenceEvidence,
} from "./index.ts";

// --- fixture builders ------------------------------------------------------

const IDENTITY: readonly number[] = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];

/** Column-major 4x4 diagonal scale matrix (no rotation/translation). */
function diagScale(sx: number, sy: number, sz: number): readonly number[] {
  return [sx, 0, 0, 0, 0, sy, 0, 0, 0, 0, sz, 0, 0, 0, 0, 1];
}

// Unit cube, 8 corners centered at the origin.
const CUBE_POSITIONS: readonly number[] = [
  -1, -1, -1, // v0
  1, -1, -1, // v1
  1, 1, -1, // v2
  -1, 1, -1, // v3
  -1, -1, 1, // v4
  1, -1, 1, // v5
  1, 1, 1, // v6
  -1, 1, 1, // v7
];

/**
 * 12 triangles, outward-facing, consistently CCW-wound (verified by hand
 * via `cross(b-a, c-a)` against each face's expected outward normal sign
 * -- see this package's implementation notes). A standard closed,
 * 2-manifold cube: every edge is shared by exactly two triangles, each
 * traversing it in the opposite direction.
 */
const CUBE_INDICES_CONVENTIONAL: readonly number[] = [
  0, 2, 1, 0, 3, 2, // bottom (-z)
  4, 5, 6, 4, 6, 7, // top (+z)
  0, 1, 5, 0, 5, 4, // front (-y)
  3, 7, 6, 3, 6, 2, // back (+y)
  0, 7, 3, 0, 4, 7, // left (-x)
  1, 2, 6, 1, 6, 5, // right (+x)
];

/** Reverses every triangle's winding (a,b,c) -> (a,c,b), applied uniformly to every triangle in `indices`. */
function reverseEveryTriangleWinding(indices: readonly number[]): readonly number[] {
  const out: number[] = [];
  for (let i = 0; i + 2 < indices.length; i += 3) {
    out.push(indices[i] as number, indices[i + 2] as number, indices[i + 1] as number);
  }
  return out;
}

function scalePositions(positions: readonly number[], factor: number): readonly number[] {
  return positions.map((v) => v * factor);
}

let nextLocatorSuffix = 0;
function uniqueLocator(prefix: string): string {
  nextLocatorSuffix += 1;
  return `${prefix}:test-source:${String(nextLocatorSuffix)}`;
}

/**
 * CORR1 (2026-09-23): `analyzeGeometrySemantics` no longer defaults its
 * `budget` argument or exports one of its own (see `constants.ts`'s and
 * `primitive-input.ts`'s own doc comments at the removal site) -- every
 * call site in this file now supplies one explicitly. This value is
 * arbitrary and TEST-ONLY: large enough that none of the hand-built
 * fixtures below (all well under a few dozen triangles) ever hits
 * `SKIPPED_RESOURCE_LIMIT` by accident, and deliberately NOT re-exported
 * or treated as a product default anywhere.
 */
const GENEROUS_TEST_BUDGET: GeometryAnalysisResourceBudget = { maxTriangleCountForDeepTopologyAnalysis: 1_000_000 };

function identityOccurrence(id = "node:test-source:0"): GeometryOccurrenceTransform {
  return { occurrenceId: id, localMatrix: IDENTITY, worldMatrix: IDENTITY };
}

/** A fully-formed, valid `GeometryAnalysisInput` for the conventionally-wound closed cube, with every optional field at its simplest "healthy" value. Individual tests override only the fields relevant to that case. */
function baseCubeInput(overrides: Partial<GeometryAnalysisInput> = {}): GeometryAnalysisInput {
  const base: GeometryAnalysisInput = {
    identity: {
      sourceGraphHash: "test-source-graph-hash",
      primitiveLocatorValue: uniqueLocator("primitive"),
      meshLocatorValue: uniqueLocator("mesh"),
    },
    mode: "TRIANGLES",
    indexed: true,
    vertexCount: 8,
    triangleCount: 12,
    attributePresence: [{ semantic: "POSITION", count: 8 }],
    preservation: { hasSkinJointsWeights: false, morphTargetCount: 0 },
    occurrences: [identityOccurrence()],
    geometry: { positions: CUBE_POSITIONS, indices: CUBE_INDICES_CONVENTIONAL },
  };
  return { ...base, ...overrides };
}

/** Returns a shallow copy of `input` with the `geometry` key entirely absent (never present-but-`undefined` -- this repo's `exactOptionalPropertyTypes` forbids assigning `undefined` directly to an optional property). Used by the CORR1 UNAVAILABLE-vs-upgraded tests below. */
function withoutGeometry(input: GeometryAnalysisInput): GeometryAnalysisInput {
  const rest = { ...input };
  delete rest.geometry;
  return rest;
}

function hasReasonCode(
  reasons: readonly { readonly code: string }[],
  code: string,
): boolean {
  return reasons.some((r) => r.code === code);
}

// --- (A) healthy static mesh -----------------------------------------------
void test("(A) healthy static closed mesh with no attributes is ELIGIBLE", () => {
  const report = analyzeGeometrySemantics(baseCubeInput(), GENEROUS_TEST_BUDGET);
  assert.equal(report.classification.classification, "STATIC");
  assert.equal(report.eligibility.status, "ELIGIBLE");
  assert.deepEqual(report.eligibility.reasons, []);
});

// --- (B) closed, consistently-oriented box ---------------------------------
void test("(B) closed consistently-oriented box: VALID orientation, CONVENTIONAL signed volume", () => {
  const report = analyzeGeometrySemantics(baseCubeInput(), GENEROUS_TEST_BUDGET);
  assert.equal(report.orientation.state.completeness, "MEASURED");
  assert.equal(report.orientation.state.completeness === "MEASURED" ? report.orientation.state.value : undefined, "VALID");
  const volume = report.orientation.closedShellSignedVolume;
  assert.equal(volume.completeness, "MEASURED");
  if (volume.completeness === "MEASURED") {
    assert.equal(volume.value.classification, "CONVENTIONAL");
    assert.ok(volume.value.signedVolume > 0);
  }
  assert.equal(report.eligibility.status, "ELIGIBLE");
});

// --- (C) globally reversed closed box: advisory only, no repair ------------
void test("(C) globally reversed closed box stays locally VALID; only the advisory signed-volume flag inverts, eligibility is unaffected", () => {
  const reversedInput = baseCubeInput({
    geometry: { positions: CUBE_POSITIONS, indices: reverseEveryTriangleWinding(CUBE_INDICES_CONVENTIONAL) },
  });
  const report = analyzeGeometrySemantics(reversedInput, GENEROUS_TEST_BUDGET);
  // Locally still fully consistent -- a globally reversed but internally
  // coherent shell is NOT "SUSPICIOUS": winding.state must not be
  // conflated with the separate, advisory closedShellSignedVolume field.
  assert.equal(report.orientation.state.completeness === "MEASURED" ? report.orientation.state.value : undefined, "VALID");
  const volume = report.orientation.closedShellSignedVolume;
  assert.equal(volume.completeness, "MEASURED");
  if (volume.completeness === "MEASURED") {
    assert.equal(volume.value.classification, "POSSIBLY_INVERTED");
    assert.ok(volume.value.signedVolume < 0);
  }
  // Advisory only: never blocks, never auto-repairs -- eligibility is
  // unaffected by this signal alone.
  assert.equal(report.eligibility.status, "ELIGIBLE");
  assert.ok(hasReasonCode(
    report.diagnostics.map((d) => ({ code: d.code })),
    "GEOMETRY_CLOSED_SHELL_POSSIBLY_INVERTED",
  ));
});

// --- (D) open plane: not falsely flagged as corrupted ----------------------
void test("(D) an open plane (two triangles, shared diagonal) is AMBIGUOUS, never SUSPICIOUS/corrupted", () => {
  // Top face of the cube alone: v4,v5,v6,v7, split along the v4-v6 diagonal.
  const planeInput = baseCubeInput({
    vertexCount: 8,
    triangleCount: 2,
    geometry: { positions: CUBE_POSITIONS, indices: [4, 5, 6, 4, 6, 7] },
  });
  const report = analyzeGeometrySemantics(planeInput, GENEROUS_TEST_BUDGET);
  assert.equal(report.orientation.state.completeness === "MEASURED" ? report.orientation.state.value : undefined, "AMBIGUOUS");
  assert.equal(report.eligibility.status, "REVIEW_REQUIRED");
  assert.ok(hasReasonCode(report.eligibility.reasons, "GEOMETRY_ORIENTATION_AMBIGUOUS"));
  assert.ok(!hasReasonCode(report.eligibility.reasons, "GEOMETRY_WINDING_INCONSISTENT"));
});

// --- (E) mixed / inconsistent winding ---------------------------------------
void test("(E) one locally reversed triangle in an otherwise-correct closed box is SUSPICIOUS", () => {
  const mixed = [...CUBE_INDICES_CONVENTIONAL];
  // Reverse only the first triangle's winding (bottom face, tri 1).
  const reversedFirst = [mixed[0] as number, mixed[2] as number, mixed[1] as number, ...mixed.slice(3)];
  const report = analyzeGeometrySemantics(
    baseCubeInput({ geometry: { positions: CUBE_POSITIONS, indices: reversedFirst } }),
    GENEROUS_TEST_BUDGET,
  );
  assert.equal(report.orientation.state.completeness === "MEASURED" ? report.orientation.state.value : undefined, "SUSPICIOUS");
  assert.equal(report.eligibility.status, "REVIEW_REQUIRED");
  assert.ok(hasReasonCode(report.eligibility.reasons, "GEOMETRY_WINDING_INCONSISTENT"));
});

// --- (F) non-manifold edge case ---------------------------------------------
void test("(F) an edge shared by three triangles (non-manifold) is AMBIGUOUS, not silently accepted", () => {
  // A 3-page "book" fan sharing the spine edge p0-p1.
  const positions = [
    0, 0, 0, // p0
    1, 0, 0, // p1
    0.5, 1, 0, // p2
    0.5, -1, 0, // p3
    0.5, 0, 1, // p4
  ];
  const indices = [0, 1, 2, 0, 1, 3, 0, 1, 4];
  const report = analyzeGeometrySemantics(
    baseCubeInput({
      vertexCount: 5,
      triangleCount: 3,
      geometry: { positions, indices },
    }),
    GENEROUS_TEST_BUDGET,
  );
  assert.equal(report.orientation.topology.completeness, "MEASURED");
  if (report.orientation.topology.completeness === "MEASURED") {
    assert.ok(report.orientation.topology.value.nonManifoldEdgeCount > 0);
  }
  assert.equal(report.orientation.state.completeness === "MEASURED" ? report.orientation.state.value : undefined, "AMBIGUOUS");
  assert.equal(report.eligibility.status, "REVIEW_REQUIRED");
});

// --- (G) negative / mirrored transform: never confused with winding --------
void test("(G) a mirrored occurrence transform is flagged separately from (and never affects) mesh winding evidence", () => {
  const mirroredOccurrence: GeometryOccurrenceTransform = {
    occurrenceId: "node:test-source:mirrored",
    localMatrix: diagScale(-1, 1, 1),
  };
  const report = analyzeGeometrySemantics(baseCubeInput({ occurrences: [mirroredOccurrence] }), GENEROUS_TEST_BUDGET);
  assert.equal(report.transforms.length, 1);
  assert.equal(report.transforms[0]?.mirrored, true);
  assert.equal(report.transforms[0]?.singular, false);
  // The mesh's own winding evidence is entirely unaffected by an
  // occurrence-level mirror -- these are two different technical concerns.
  assert.equal(report.orientation.state.completeness === "MEASURED" ? report.orientation.state.value : undefined, "VALID");
  assert.equal(report.eligibility.status, "REVIEW_REQUIRED");
  assert.ok(hasReasonCode(report.eligibility.reasons, "GEOMETRY_MIRRORED_TRANSFORM"));
  assert.ok(!hasReasonCode(report.eligibility.reasons, "GEOMETRY_WINDING_INCONSISTENT"));
});

// --- (H) non-uniform scale: reported, never baked ---------------------------
void test("(H) non-uniform scale is reported as review-worthy evidence, never silently baked into geometry", () => {
  const nonUniform: GeometryOccurrenceTransform = {
    occurrenceId: "node:test-source:non-uniform",
    localMatrix: diagScale(2, 1, 1),
  };
  const input = baseCubeInput({ occurrences: [nonUniform] });
  const positionsBefore = [...(input.geometry?.positions as readonly number[])];
  const report = analyzeGeometrySemantics(input, GENEROUS_TEST_BUDGET);
  assert.equal(report.transforms[0]?.nonUniformScale, true);
  assert.equal(report.transforms[0]?.mirrored, false);
  assert.equal(report.eligibility.status, "REVIEW_REQUIRED");
  assert.ok(hasReasonCode(report.eligibility.reasons, "GEOMETRY_NON_UNIFORM_SCALE"));
  // No bake: the input's own position buffer is untouched by analysis.
  assert.deepEqual([...(input.geometry?.positions as readonly number[])], positionsBefore);
});

// --- (I) singular transform: blocking ---------------------------------------
void test("(I) a numerically singular occurrence transform BLOCKS eligibility", () => {
  const singular: GeometryOccurrenceTransform = {
    occurrenceId: "node:test-source:singular",
    localMatrix: diagScale(0, 1, 1),
  };
  const report = analyzeGeometrySemantics(baseCubeInput({ occurrences: [singular] }), GENEROUS_TEST_BUDGET);
  assert.equal(report.transforms[0]?.singular, true);
  assert.equal(report.eligibility.status, "BLOCKED");
  assert.ok(hasReasonCode(report.eligibility.reasons, "GEOMETRY_SINGULAR_TRANSFORM"));
});

// --- (J) missing normals: not automatically invalid -------------------------
void test("(J) missing normals are reported but never generated and never block eligibility by themselves", () => {
  const report = analyzeGeometrySemantics(baseCubeInput(), GENEROUS_TEST_BUDGET);
  assert.equal(report.normals.presence.completeness, "MEASURED");
  if (report.normals.presence.completeness === "MEASURED") {
    assert.equal(report.normals.presence.value.present, false);
  }
  assert.ok(report.diagnostics.some((d) => d.code === "GEOMETRY_NORMALS_MISSING"));
  assert.ok(!hasReasonCode(report.eligibility.reasons, "GEOMETRY_NORMALS_INVALID"));
  assert.equal(report.eligibility.status, "ELIGIBLE");
});

// --- (K) invalid / zero-length normals ---------------------------------------
void test("(K) declared normals containing non-finite or zero-length vectors are review-worthy evidence", () => {
  const badNormals: number[] = [];
  for (let i = 0; i < 8; i++) {
    if (i === 0) {
      badNormals.push(Number.NaN, 0, 0); // non-finite
    } else if (i === 1) {
      badNormals.push(0, 0, 0); // zero-length
    } else {
      badNormals.push(0, 1, 0); // otherwise valid unit normals
    }
  }
  const input = baseCubeInput({
    attributePresence: [
      { semantic: "POSITION", count: 8 },
      { semantic: "NORMAL", count: 8 },
    ],
    geometry: { positions: CUBE_POSITIONS, indices: CUBE_INDICES_CONVENTIONAL, normals: badNormals },
  });
  const report = analyzeGeometrySemantics(input, GENEROUS_TEST_BUDGET);
  assert.equal(report.normals.validity.completeness, "MEASURED");
  if (report.normals.validity.completeness === "MEASURED") {
    assert.ok(report.normals.validity.value.nonFiniteCount > 0);
    assert.ok(report.normals.validity.value.nearZeroLengthCount > 0);
  }
  assert.equal(report.eligibility.status, "REVIEW_REQUIRED");
  assert.ok(hasReasonCode(report.eligibility.reasons, "GEOMETRY_NORMALS_INVALID"));
});

// --- (L) tangent-dependent case: no regeneration -----------------------------
void test("(L) missing tangents on a normal-mapped material are review-worthy; this package never regenerates them", () => {
  const input = baseCubeInput({
    materialLocatorValue: "material:test-source:0",
    materialUsesNormalMap: true,
    attributePresence: [{ semantic: "POSITION", count: 8 }], // no TANGENT declared
  });
  const report = analyzeGeometrySemantics(input, GENEROUS_TEST_BUDGET);
  assert.equal(report.tangents.presence.completeness, "MEASURED");
  if (report.tangents.presence.completeness === "MEASURED") {
    assert.equal(report.tangents.presence.value.present, false);
  }
  assert.equal(report.eligibility.status, "REVIEW_REQUIRED");
  assert.ok(hasReasonCode(report.eligibility.reasons, "GEOMETRY_TANGENTS_INVALID"));
  // Structural proof of "no regeneration": GeometrySemanticReport itself
  // has no field capable of carrying a synthesized tangent buffer -- the
  // package never produces one to begin with.
  assert.ok(!("tangentBuffer" in report) && !("generatedTangents" in report));
});

// --- (M) vertex colors: preserved, never silently dropped --------------------
void test("(M) vertex colors are reported as preservation-sensitive evidence and never silently dropped", () => {
  const input = baseCubeInput({
    attributePresence: [
      { semantic: "POSITION", count: 8 },
      { semantic: "COLOR_0", count: 8 },
    ],
  });
  const report = analyzeGeometrySemantics(input, GENEROUS_TEST_BUDGET);
  assert.equal(report.attributes.vertexColors.present, true);
  assert.deepEqual(report.attributes.vertexColors.semantics, ["COLOR_0"]);
  assert.ok(report.diagnostics.some((d) => d.message.toLowerCase().includes("vertex color")));
  // Presence alone does not block eligibility -- it is preserved evidence,
  // not a translation blocker.
  assert.equal(report.eligibility.status, "ELIGIBLE");
});

// --- (N) custom attribute: classified, never dropped --------------------------
void test("(N) an application-specific custom attribute is always classified and surfaced for review, never silently dropped", () => {
  const input = baseCubeInput({
    attributePresence: [
      { semantic: "POSITION", count: 8 },
      { semantic: "_RETRO_PALETTE_INDEX", count: 8 },
    ],
  });
  const report = analyzeGeometrySemantics(input, GENEROUS_TEST_BUDGET);
  assert.equal(report.attributes.customAttributes.length, 1);
  assert.equal(report.attributes.customAttributes[0]?.semantic, "_RETRO_PALETTE_INDEX");
  assert.equal(report.attributes.customAttributes[0]?.classification, "UNRESOLVED_REQUIRES_REVIEW");
  assert.equal(report.eligibility.status, "REVIEW_REQUIRED");
  assert.ok(hasReasonCode(report.eligibility.reasons, "GEOMETRY_CUSTOM_ATTRIBUTE_PRESERVATION_UNRESOLVED"));
});

// --- (O) morph target geometry: inspected, blocked ----------------------------
void test("(O) morph-target geometry is classified PRESERVATION_SENSITIVE and BLOCKED for topology-changing translation, not silently passed", () => {
  const input = baseCubeInput({
    preservation: { hasSkinJointsWeights: false, morphTargetCount: 4 },
  });
  const report = analyzeGeometrySemantics(input, GENEROUS_TEST_BUDGET);
  assert.equal(report.classification.classification, "PRESERVATION_SENSITIVE");
  assert.equal(report.classification.morphTargetCount, 4);
  assert.equal(report.eligibility.status, "BLOCKED");
  assert.ok(hasReasonCode(report.eligibility.reasons, "GEOMETRY_MORPH_TARGET_TOPOLOGY_TRANSLATION_REQUIRES_PROOF"));
  // Still fully inspected -- metrics/orientation evidence remain present.
  assert.equal(report.metrics.vertexCount, 8);
});

// --- (P) skinned geometry: inspected, blocked, untouched ----------------------
void test("(P) skinned geometry is classified PRESERVATION_SENSITIVE and BLOCKED, and the analysis never mutates it", () => {
  const input = baseCubeInput({
    preservation: { hasSkinJointsWeights: true, morphTargetCount: 0 },
  });
  const positionsBefore = [...(input.geometry?.positions as readonly number[])];
  const report = analyzeGeometrySemantics(input, GENEROUS_TEST_BUDGET);
  assert.equal(report.classification.classification, "PRESERVATION_SENSITIVE");
  assert.equal(report.classification.hasSkinJointsWeights, true);
  assert.equal(report.eligibility.status, "BLOCKED");
  assert.ok(hasReasonCode(report.eligibility.reasons, "GEOMETRY_SKINNED_TOPOLOGY_TRANSLATION_UNSUPPORTED"));
  assert.deepEqual([...(input.geometry?.positions as readonly number[])], positionsBefore);
});

// --- (Q) reused mesh under two transforms: identity split, no collapse --------
void test("(Q) a mesh with two occurrences (one identity, one mirrored) reports each occurrence's evidence separately, never collapsed", () => {
  const occurrences: GeometryOccurrenceTransform[] = [
    { occurrenceId: "node:a", localMatrix: IDENTITY },
    { occurrenceId: "node:b-mirrored", localMatrix: diagScale(-1, 1, 1) },
  ];
  const report = analyzeGeometrySemantics(baseCubeInput({ occurrences }), GENEROUS_TEST_BUDGET);
  assert.equal(report.metrics.occurrenceCount, 2);
  assert.equal(report.metrics.instanced, true);
  assert.equal(report.metrics.occurrencesDifferMaterially, true);
  assert.equal(report.transforms.length, 2);
  assert.equal(report.transforms[0]?.mirrored, false);
  assert.equal(report.transforms[1]?.mirrored, true);
});

void test("(Q integration) the InspectionResult adapter expands one mesh referenced by two nodes into one occurrence per node, never one collapsed answer", () => {
  // Minimal fixture: only the fields buildGeometryAnalysisInputsFromInspectionResult
  // actually reads (sourceGraphHash, sceneGraph.nodes, meshes, skins).
  // Deliberately constructed as a plain literal (not via the package's own
  // create*/validator factories) and narrowed with a type assertion, since
  // this test's whole point is to exercise exactly and only the fields the
  // adapter consumes.
  const sourceGraphHash = "hash-q";
  const meshLocator = { kind: "mesh" as const, sourceGraphHash, locator: "0", value: "mesh:hash-q:0" };
  const primitiveLocator = { kind: "primitive" as const, sourceGraphHash, locator: "0.0", value: "primitive:hash-q:0.0" };
  const nodeA = { kind: "node" as const, sourceGraphHash, locator: "0", value: "node:hash-q:0" };
  const nodeB = { kind: "node" as const, sourceGraphHash, locator: "1", value: "node:hash-q:1" };

  const fixture = {
    sourceGraphHash,
    meshes: [
      {
        meshId: meshLocator,
        primitives: [
          {
            primitiveId: primitiveLocator,
            mode: "TRIANGLES",
            indexed: true,
            vertexCount: { value: 8, confidence: "VALIDATED" },
            triangleCount: { value: 12, confidence: "VALIDATED" },
            attributes: [{ semantic: "POSITION", componentType: "FLOAT", accessorType: "VEC3", count: 8, normalized: false, sparse: false }],
            morphTargetCount: 0,
          },
        ],
      },
    ],
    sceneGraph: {
      scenes: [],
      nodes: [
        { nodeId: nodeA, childNodeIds: [], transform: { kind: "IDENTITY" }, meshId: meshLocator },
        {
          nodeId: nodeB,
          childNodeIds: [],
          transform: { kind: "TRS", translation: [0, 0, 0], rotation: [0, 0, 0, 1], scale: [-1, 1, 1] },
          meshId: meshLocator,
        },
      ],
    },
    skins: [],
  } as unknown as InspectionResult;

  const inputs = buildGeometryAnalysisInputsFromInspectionResult(fixture);
  assert.equal(inputs.length, 1);
  assert.equal(inputs[0]?.occurrences.length, 2);
  assert.equal(inputs[0]?.occurrences[0]?.occurrenceId, "node:hash-q:0");
  assert.equal(inputs[0]?.occurrences[1]?.occurrenceId, "node:hash-q:1");

  const report = analyzeGeometrySemantics(
    { ...inputs[0], geometry: { positions: CUBE_POSITIONS, indices: CUBE_INDICES_CONVENTIONAL } },
    GENEROUS_TEST_BUDGET,
  );
  assert.equal(report.transforms.length, 2);
  assert.equal(report.transforms[0]?.mirrored, false);
  assert.equal(report.transforms[1]?.mirrored, true);
});

// --- (R) tiny / huge physical dimensions: meters reported, no guess/rescale ---
void test("(R) tiny and huge dimensions are reported in the neutral (meter) processing convention verbatim, never rescaled or guessed", () => {
  const tinyReport = analyzeGeometrySemantics(
    baseCubeInput({ geometry: { positions: scalePositions(CUBE_POSITIONS, 0.0001), indices: CUBE_INDICES_CONVENTIONAL } }),
    GENEROUS_TEST_BUDGET,
  );
  const hugeReport = analyzeGeometrySemantics(
    baseCubeInput({ geometry: { positions: scalePositions(CUBE_POSITIONS, 100_000), indices: CUBE_INDICES_CONVENTIONAL } }),
    GENEROUS_TEST_BUDGET,
  );
  assert.equal(tinyReport.localBounds.completeness, "MEASURED");
  assert.equal(hugeReport.localBounds.completeness, "MEASURED");
  if (tinyReport.localBounds.completeness === "MEASURED" && hugeReport.localBounds.completeness === "MEASURED") {
    assert.ok(Math.abs(tinyReport.localBounds.value.dimensions[0] - 0.0002) < 1e-9);
    assert.ok(Math.abs(hugeReport.localBounds.value.dimensions[0] - 200_000) < 1e-3);
  }
  // Neutral convention reported as-is -- no unit guess, no rescale.
  assert.deepEqual(tinyReport.coordinateUnitEvidence.processingConvention, NEUTRAL_GEOMETRY_CONVENTION);
  assert.equal(tinyReport.coordinateUnitEvidence.normalization, "NOT_PERFORMED_BY_THIS_ANALYSIS");
  assert.deepEqual(hugeReport.coordinateUnitEvidence.processingConvention, NEUTRAL_GEOMETRY_CONVENTION);
});

// --- (S) determinism ------------------------------------------------------------
void test("(S) analyzing the same input twice yields byte-identical reports", () => {
  const input = baseCubeInput();
  const first = analyzeGeometrySemantics(input, GENEROUS_TEST_BUDGET);
  const second = analyzeGeometrySemantics(input, GENEROUS_TEST_BUDGET);
  assert.deepEqual(first, second);
});

void test("(S) custom-attribute evidence is sorted independent of input attribute-array order (never Map/Set iteration order)", () => {
  const attrsOrderA: GeometryAttributePresenceEvidence[] = [
    { semantic: "POSITION", count: 8 },
    { semantic: "_ZEBRA", count: 8 },
    { semantic: "_APPLE", count: 8 },
  ];
  const attrsOrderB: GeometryAttributePresenceEvidence[] = [
    { semantic: "_APPLE", count: 8 },
    { semantic: "POSITION", count: 8 },
    { semantic: "_ZEBRA", count: 8 },
  ];
  const reportA = analyzeGeometrySemantics(baseCubeInput({ attributePresence: attrsOrderA }), GENEROUS_TEST_BUDGET);
  const reportB = analyzeGeometrySemantics(baseCubeInput({ attributePresence: attrsOrderB }), GENEROUS_TEST_BUDGET);
  assert.deepEqual(
    reportA.attributes.customAttributes.map((c) => c.semantic),
    reportB.attributes.customAttributes.map((c) => c.semantic),
  );
  assert.deepEqual(reportA.attributes.customAttributes.map((c) => c.semantic), ["_APPLE", "_ZEBRA"]);
});

// --- (T) resource-budget behavior: no crash/hang, explicit incomplete evidence -
void test("(T) exceeding the deep-topology triangle budget skips the deep scan explicitly rather than crashing, hanging, or silently passing", () => {
  const tinyBudget = { maxTriangleCountForDeepTopologyAnalysis: 1 };
  const report = analyzeGeometrySemantics(baseCubeInput(), tinyBudget); // cube has 12 triangles, budget is 1
  assert.equal(report.orientation.topology.completeness, "SKIPPED_RESOURCE_LIMIT");
  assert.equal(report.orientation.state.completeness, "SKIPPED_RESOURCE_LIMIT");
  assert.equal(report.eligibility.status, "REVIEW_REQUIRED");
  assert.ok(hasReasonCode(report.eligibility.reasons, "GEOMETRY_DIAGNOSTIC_SKIPPED_RESOURCE_LIMIT"));
});

// --- (T CORR1) no hardcoded product default survives in this package ------
void test("(T CORR1) this package no longer exports any default geometry-analysis budget -- 500,000 is not a product eligibility threshold baked in here", async () => {
  // CORR1 (2026-09-23): independent review rejected the package's former
  // DEFAULT_GEOMETRY_ANALYSIS_RESOURCE_BUDGET / DEFAULT_DEEP_TOPOLOGY_TRIANGLE_BUDGET
  // exports as an unexplained "product-like" 500,000-triangle default baked
  // into an analysis-only, headless package. Both are gone -- see
  // constants.ts / primitive-input.ts's own doc comments at the removal
  // site -- and `analyzeGeometrySemantics` now requires an explicit
  // `budget` argument (a TypeScript compile-time guarantee: this file's own
  // ~25 call sites above all had to be updated to supply one). This test
  // proves the runtime side of that removal directly against the package's
  // real public barrel, not merely by asserting on this test file's own
  // behavior.
  const barrel = (await import("./index.ts")) as unknown as Record<string, unknown>;
  assert.equal("DEFAULT_GEOMETRY_ANALYSIS_RESOURCE_BUDGET" in barrel, false);
  assert.equal("DEFAULT_DEEP_TOPOLOGY_TRIANGLE_BUDGET" in barrel, false);
});

// --- (U) source immutability ------------------------------------------------------
void test("(U) analysis never mutates the supplied position/index/normal/tangent buffers", () => {
  const positions = Float64Array.from(CUBE_POSITIONS);
  const indices = Uint32Array.from(CUBE_INDICES_CONVENTIONAL);
  const normals = Float64Array.from(new Array<number>(24).fill(0).map((_, i) => (i % 3 === 1 ? 1 : 0)));
  Object.freeze(positions.buffer);
  const positionsCopy = Float64Array.from(positions);
  const indicesCopy = Uint32Array.from(indices);
  const normalsCopy = Float64Array.from(normals);

  const input = baseCubeInput({
    attributePresence: [
      { semantic: "POSITION", count: 8 },
      { semantic: "NORMAL", count: 8 },
    ],
    geometry: { positions, indices, normals },
  });

  const report = analyzeGeometrySemantics(input, GENEROUS_TEST_BUDGET);
  assert.equal(report.eligibility.status, "ELIGIBLE");
  assert.deepEqual(Array.from(positions), Array.from(positionsCopy));
  assert.deepEqual(Array.from(indices), Array.from(indicesCopy));
  assert.deepEqual(Array.from(normals), Array.from(normalsCopy));
});

// --- bonus: unsupported primitive mode is BLOCKED, not silently ignored ----------
void test("(bonus) a non-triangle-family primitive mode (POINTS) is classified unsupported and BLOCKED, not silently accepted", () => {
  const classification = classifyGeometry("POINTS", { hasSkinJointsWeights: false, morphTargetCount: 0 });
  assert.equal(classification.modeSupportedForTopologyChangingTranslation, false);
  const pointsInput: GeometryAnalysisInput = {
    identity: {
      sourceGraphHash: "test-source-graph-hash",
      primitiveLocatorValue: uniqueLocator("primitive"),
      meshLocatorValue: uniqueLocator("mesh"),
    },
    mode: "POINTS",
    indexed: false,
    vertexCount: 8,
    attributePresence: [{ semantic: "POSITION", count: 8 }],
    preservation: { hasSkinJointsWeights: false, morphTargetCount: 0 },
    occurrences: [identityOccurrence()],
    geometry: { positions: CUBE_POSITIONS },
  };
  const report = analyzeGeometrySemantics(pointsInput, GENEROUS_TEST_BUDGET);
  assert.equal(report.eligibility.status, "BLOCKED");
  assert.ok(hasReasonCode(report.eligibility.reasons, "GEOMETRY_UNSUPPORTED_PRIMITIVE_MODE"));
  // Still inspected, not skipped outright: orientation correctly reports NOT_APPLICABLE (mode doesn't apply), never a fabricated pass.
  assert.equal(report.orientation.state.completeness, "NOT_APPLICABLE");
});

// ---------------------------------------------------------------------------
// CORR1 §11 targeted tests: honest UNAVAILABLE-vs-upgraded-MEASURED evidence,
// and serializability of the whole report across a structured-clone boundary
// (proving this package's own half of the CORR1-B "bounded processing
// result" contract -- see packages/intake's gltf-transform-worker.ts for
// the production worker-thread side of this same boundary).
// ---------------------------------------------------------------------------

// --- (V) structural-summary-only input: honest UNAVAILABLE, never fabricated ---
void test("(V CORR1) an inspection-summary-only input (no raw geometry buffers) honestly reports deep topology/orientation evidence as UNAVAILABLE, never fabricated from counts alone", () => {
  const summaryOnlyInput = withoutGeometry(baseCubeInput());
  const report = analyzeGeometrySemantics(summaryOnlyInput, GENEROUS_TEST_BUDGET);
  assert.equal(report.orientation.state.completeness, "UNAVAILABLE");
  assert.equal(report.orientation.topology.completeness, "UNAVAILABLE");
  assert.equal(report.orientation.closedShellSignedVolume.completeness, "UNAVAILABLE");
  assert.equal(report.degenerateTriangles.completeness, "UNAVAILABLE");
  assert.equal(report.nonFinitePositionCount.completeness, "UNAVAILABLE");
  assert.equal(report.invalidIndexTriangleCount.completeness, "UNAVAILABLE");
  // Structural evidence (classification, transforms, attribute presence)
  // is still fully available -- only the deep, buffer-backed checks are
  // honestly reported as not attempted.
  assert.equal(report.classification.classification, "STATIC");
  assert.equal(report.metrics.vertexCount, 8);
});

// --- (W) the SAME logical case, upgraded once real geometry is supplied -------
void test("(W CORR1) the identical primitive upgrades from UNAVAILABLE to MEASURED deep evidence once real geometry buffers are supplied -- proving the buffer-augmented path is real, not a second/different code path", () => {
  const identity = {
    sourceGraphHash: "test-source-graph-hash",
    primitiveLocatorValue: uniqueLocator("primitive"),
    meshLocatorValue: uniqueLocator("mesh"),
  };
  const summaryOnlyInput = withoutGeometry(baseCubeInput({ identity }));
  const bufferAugmentedInput = baseCubeInput({ identity });

  const summaryReport = analyzeGeometrySemantics(summaryOnlyInput, GENEROUS_TEST_BUDGET);
  const deepReport = analyzeGeometrySemantics(bufferAugmentedInput, GENEROUS_TEST_BUDGET);

  assert.equal(summaryReport.orientation.state.completeness, "UNAVAILABLE");
  assert.equal(deepReport.orientation.state.completeness, "MEASURED");
  assert.equal(
    deepReport.orientation.state.completeness === "MEASURED" ? deepReport.orientation.state.value : undefined,
    "VALID",
  );
  // Every OTHER evidence category this identical logical primitive produces
  // is unaffected by whether buffers were supplied -- confirming the two
  // reports really do describe "the same case," not two unrelated ones.
  assert.deepEqual(summaryReport.classification, deepReport.classification);
  assert.deepEqual(summaryReport.identity, deepReport.identity);
  assert.equal(summaryReport.metrics.vertexCount, deepReport.metrics.vertexCount);
});

// --- (X) the report is real, plain, structured-clone-serializable Prep data ---
void test("(X CORR1) GeometrySemanticReport survives a real structuredClone round-trip unchanged -- the exact 'plain serializable Prep data' contract a worker_threads/child_process boundary depends on", () => {
  const report = analyzeGeometrySemantics(baseCubeInput(), GENEROUS_TEST_BUDGET);
  // structuredClone is the same algorithm node:worker_threads' own
  // postMessage uses (see @retrostage-prep/processing-jobs' payload.ts) --
  // if this throws, the report could never actually cross a real worker
  // boundary despite type-checking as "plain data."
  const cloned = structuredClone(report);
  assert.deepEqual(cloned, report);
  // JSON round-trip too -- the report crosses Electron's main<->renderer
  // IPC boundary (also structured-clone-based) and, further downstream,
  // may be written to disk/sent over IPC as JSON; neither path may silently
  // drop or corrupt a field.
  assert.deepEqual(JSON.parse(JSON.stringify(report)) as unknown, JSON.parse(JSON.stringify(cloned)) as unknown);
});

// =============================================================================
// RSP-6A CORR2: correction/closure tests (blockers A-E, gaps 1-2).
// Independent code review found several places where known-bad or
// known-risky evidence was computed but did not actually reach
// `aggregateEligibility()`'s own verdict -- these tests pin the corrected
// behavior directly against the pure package, the same style as the
// (A)-(X) matrix above.
// =============================================================================

// --- CORR2 blocker A/B: invalid required geometry must BLOCK, never just diagnose ---

void test("(Y1 CORR2) a NaN POSITION component BLOCKS eligibility via GEOMETRY_NON_FINITE_POSITION, never merely a diagnostic", () => {
  const badPositions = [...CUBE_POSITIONS];
  badPositions[1] = Number.NaN; // v0.y
  const report = analyzeGeometrySemantics(
    baseCubeInput({ geometry: { positions: badPositions, indices: CUBE_INDICES_CONVENTIONAL } }),
    GENEROUS_TEST_BUDGET,
  );
  assert.equal(report.nonFinitePositionCount.completeness, "MEASURED");
  if (report.nonFinitePositionCount.completeness === "MEASURED") {
    assert.ok(report.nonFinitePositionCount.value > 0);
  }
  assert.equal(report.eligibility.status, "BLOCKED");
  assert.ok(hasReasonCode(report.eligibility.reasons, "GEOMETRY_NON_FINITE_POSITION"));
  // Still reported as a diagnostic too -- BLOCKED never replaces the
  // underlying diagnostic evidence, it consumes it in addition.
  assert.ok(report.diagnostics.some((d) => d.code === "GEOMETRY_NON_FINITE_POSITION"));
});

void test("(Y2 CORR2) an Infinity POSITION component BLOCKS eligibility via GEOMETRY_NON_FINITE_POSITION", () => {
  const badPositions = [...CUBE_POSITIONS];
  badPositions[4] = Number.POSITIVE_INFINITY; // v1.y
  const report = analyzeGeometrySemantics(
    baseCubeInput({ geometry: { positions: badPositions, indices: CUBE_INDICES_CONVENTIONAL } }),
    GENEROUS_TEST_BUDGET,
  );
  assert.equal(report.eligibility.status, "BLOCKED");
  assert.ok(hasReasonCode(report.eligibility.reasons, "GEOMETRY_NON_FINITE_POSITION"));
});

void test("(Y3 CORR2) a negative index BLOCKS eligibility via GEOMETRY_INVALID_INDEX", () => {
  const badIndices = [...CUBE_INDICES_CONVENTIONAL];
  badIndices[0] = -1;
  const report = analyzeGeometrySemantics(
    baseCubeInput({ geometry: { positions: CUBE_POSITIONS, indices: badIndices } }),
    GENEROUS_TEST_BUDGET,
  );
  assert.equal(report.invalidIndexTriangleCount.completeness, "MEASURED");
  if (report.invalidIndexTriangleCount.completeness === "MEASURED") {
    assert.ok(report.invalidIndexTriangleCount.value > 0);
  }
  assert.equal(report.eligibility.status, "BLOCKED");
  assert.ok(hasReasonCode(report.eligibility.reasons, "GEOMETRY_INVALID_INDEX"));
});

void test("(Y4 CORR2) an out-of-range index (>= vertexCount) BLOCKS eligibility via GEOMETRY_INVALID_INDEX", () => {
  const badIndices = [...CUBE_INDICES_CONVENTIONAL];
  badIndices[3] = 999; // vertexCount is 8
  const report = analyzeGeometrySemantics(
    baseCubeInput({ geometry: { positions: CUBE_POSITIONS, indices: badIndices } }),
    GENEROUS_TEST_BUDGET,
  );
  assert.equal(report.eligibility.status, "BLOCKED");
  assert.ok(hasReasonCode(report.eligibility.reasons, "GEOMETRY_INVALID_INDEX"));
});

void test("(Y5 CORR2) non-finite POSITION data never fabricates a confident closed-shell signed-volume classification -- UNAVAILABLE, never CONVENTIONAL or ZERO_VOLUME", () => {
  // Every vertex corrupted (not just one): every triangle's position read
  // fails BEFORE contributing anything to `signedVolume` (the CORR2 fix
  // -- see `triangle-scan.ts`'s own doc comment -- excludes a non-finite-
  // position triangle from evidence entirely, rather than letting NaN
  // propagate into the sum), so no edges are ever recorded either
  // (boundaryEdgeCount stays 0), deliberately isolating the specific
  // `nonFinitePositionTriangleCount > 0` gate in `orientation-analysis.ts`'s
  // `closedShellSignedVolume` from the unrelated open-boundary gate.
  const allNaNPositions = CUBE_POSITIONS.map(() => Number.NaN);
  const report = analyzeGeometrySemantics(
    baseCubeInput({ geometry: { positions: allNaNPositions, indices: CUBE_INDICES_CONVENTIONAL } }),
    GENEROUS_TEST_BUDGET,
  );
  assert.equal(report.orientation.topology.completeness, "MEASURED");
  if (report.orientation.topology.completeness === "MEASURED") {
    assert.equal(report.orientation.topology.value.trianglesScanned, 12);
    assert.equal(report.orientation.topology.value.nonFinitePositionTriangleCount, 12);
    assert.equal(report.orientation.topology.value.boundaryEdgeCount, 0);
    // Precisely BECAUSE every bad triangle is excluded before
    // accumulation, `signedVolume` lands on exactly 0 here -- the
    // dangerous case, not a NaN one: a naive implementation could easily
    // misread that 0 as a legitimate "ZERO_VOLUME" classification. The
    // explicit `nonFinitePositionTriangleCount > 0` gate below is what
    // prevents exactly that misreading.
    assert.equal(report.orientation.topology.value.signedVolume, 0);
  }
  assert.equal(report.orientation.closedShellSignedVolume.completeness, "UNAVAILABLE");
  assert.equal(report.eligibility.status, "BLOCKED");
});

// --- CORR2 blocker C: eligibility must use EFFECTIVE (world) transform risk, not local flags alone ---

void test("(Z1 CORR2) parent mirrored + child local identity: world-mirrored evidence drives REVIEW_REQUIRED even though the occurrence's own local transform is untouched", () => {
  const occurrence: GeometryOccurrenceTransform = {
    occurrenceId: "node:test-source:child-under-mirrored-parent",
    localMatrix: IDENTITY,
    worldMatrix: diagScale(-1, 1, 1),
    hierarchyDepth: 1,
  };
  const report = analyzeGeometrySemantics(baseCubeInput({ occurrences: [occurrence] }), GENEROUS_TEST_BUDGET);
  const transform = report.transforms[0];
  assert.ok(transform);
  assert.equal(transform.mirrored, false); // local: untouched
  assert.equal(transform.world.completeness, "MEASURED");
  if (transform.world.completeness === "MEASURED") {
    assert.equal(transform.world.value.mirrored, true); // effective: mirrored
  }
  assert.equal(transform.hierarchyDepth, 1);
  assert.equal(report.eligibility.status, "REVIEW_REQUIRED");
  assert.ok(hasReasonCode(report.eligibility.reasons, "GEOMETRY_MIRRORED_TRANSFORM"));
});

void test("(Z2 CORR2) parent singular + child local identity: world-singular evidence BLOCKS even though the occurrence's own local transform is untouched", () => {
  const occurrence: GeometryOccurrenceTransform = {
    occurrenceId: "node:test-source:child-under-singular-parent",
    localMatrix: IDENTITY,
    worldMatrix: diagScale(0, 1, 1),
    hierarchyDepth: 1,
  };
  const report = analyzeGeometrySemantics(baseCubeInput({ occurrences: [occurrence] }), GENEROUS_TEST_BUDGET);
  const transform = report.transforms[0];
  assert.ok(transform);
  assert.equal(transform.singular, false); // local: untouched
  assert.equal(transform.world.completeness, "MEASURED");
  if (transform.world.completeness === "MEASURED") {
    assert.equal(transform.world.value.singular, true); // effective: singular
  }
  assert.equal(report.eligibility.status, "BLOCKED");
  assert.ok(hasReasonCode(report.eligibility.reasons, "GEOMETRY_SINGULAR_TRANSFORM"));
});

void test("(Z3 CORR2) parent non-uniform scale + child local identity: world-non-uniform-scale evidence drives REVIEW_REQUIRED even though the occurrence's own local transform is untouched", () => {
  const occurrence: GeometryOccurrenceTransform = {
    occurrenceId: "node:test-source:child-under-non-uniform-parent",
    localMatrix: IDENTITY,
    worldMatrix: diagScale(2, 1, 1),
    hierarchyDepth: 1,
  };
  const report = analyzeGeometrySemantics(baseCubeInput({ occurrences: [occurrence] }), GENEROUS_TEST_BUDGET);
  const transform = report.transforms[0];
  assert.ok(transform);
  assert.equal(transform.nonUniformScale, false); // local: untouched
  assert.equal(transform.world.completeness, "MEASURED");
  if (transform.world.completeness === "MEASURED") {
    assert.equal(transform.world.value.nonUniformScale, true); // effective: non-uniform
  }
  assert.equal(report.eligibility.status, "REVIEW_REQUIRED");
  assert.ok(hasReasonCode(report.eligibility.reasons, "GEOMETRY_NON_UNIFORM_SCALE"));
});

void test("(Z4 CORR2) an ordinary (non-mirrored, non-singular, uniform-scale) parent/child transform remains correctly ELIGIBLE -- CORR2's new world-evidence checks are not over-triggered", () => {
  const occurrence: GeometryOccurrenceTransform = {
    occurrenceId: "node:test-source:child-under-ordinary-parent",
    localMatrix: IDENTITY,
    worldMatrix: diagScale(1.5, 1.5, 1.5), // uniform scale: not mirrored, not singular, not non-uniform
    hierarchyDepth: 2,
  };
  const report = analyzeGeometrySemantics(baseCubeInput({ occurrences: [occurrence] }), GENEROUS_TEST_BUDGET);
  const transform = report.transforms[0];
  assert.ok(transform);
  assert.equal(transform.world.completeness, "MEASURED");
  if (transform.world.completeness === "MEASURED") {
    assert.equal(transform.world.value.mirrored, false);
    assert.equal(transform.world.value.singular, false);
    assert.equal(transform.world.value.nonUniformScale, false);
  }
  assert.equal(transform.hierarchyDepth, 2);
  assert.equal(report.eligibility.status, "ELIGIBLE");
  assert.deepEqual(report.eligibility.reasons, []);
});

void test("(Z5 CORR2) a shared mesh used once normally and once under a mirrored parent retains occurrence-specific WORLD evidence, never collapsed into one shared answer", () => {
  const normalOccurrence: GeometryOccurrenceTransform = {
    occurrenceId: "node:test-source:normal-instance",
    localMatrix: IDENTITY,
    worldMatrix: IDENTITY,
  };
  const mirroredWorldOccurrence: GeometryOccurrenceTransform = {
    occurrenceId: "node:test-source:mirrored-parent-instance",
    localMatrix: IDENTITY,
    worldMatrix: diagScale(-1, 1, 1),
  };
  const report = analyzeGeometrySemantics(
    baseCubeInput({ occurrences: [normalOccurrence, mirroredWorldOccurrence] }),
    GENEROUS_TEST_BUDGET,
  );
  assert.equal(report.transforms.length, 2);
  const [first, second] = report.transforms;
  assert.ok(first && second);
  assert.equal(first.world.completeness, "MEASURED");
  if (first.world.completeness === "MEASURED") {
    assert.equal(first.world.value.mirrored, false);
  }
  assert.equal(second.world.completeness, "MEASURED");
  if (second.world.completeness === "MEASURED") {
    assert.equal(second.world.value.mirrored, true);
  }
  // The aggregate answer correctly reflects that AT LEAST ONE occurrence
  // is at risk, without either occurrence's own individual evidence being
  // overwritten by the other's.
  assert.equal(report.eligibility.status, "REVIEW_REQUIRED");
  assert.ok(hasReasonCode(report.eligibility.reasons, "GEOMETRY_MIRRORED_TRANSFORM"));
});

// --- CORR2 gap 1: glTF source coordinate/unit convention is evidence, never heuristic rescaling ---

void test("(AA1 CORR2) a supplied source coordinate convention is reported as its own MEASURED evidence, separate from Prep's neutral processing convention", () => {
  const report = analyzeGeometrySemantics(
    baseCubeInput({ sourceCoordinateConvention: NEUTRAL_GEOMETRY_CONVENTION }),
    GENEROUS_TEST_BUDGET,
  );
  assert.equal(report.coordinateUnitEvidence.sourceConvention.completeness, "MEASURED");
  if (report.coordinateUnitEvidence.sourceConvention.completeness === "MEASURED") {
    assert.deepEqual(report.coordinateUnitEvidence.sourceConvention.value, NEUTRAL_GEOMETRY_CONVENTION);
  }
  assert.equal(report.coordinateUnitEvidence.matchesProcessingConvention.completeness, "MEASURED");
  if (report.coordinateUnitEvidence.matchesProcessingConvention.completeness === "MEASURED") {
    assert.equal(report.coordinateUnitEvidence.matchesProcessingConvention.value, true);
  }
});

void test("(AA2 CORR2) omitting the source coordinate convention honestly reports it as UNAVAILABLE, never guessed from physical size or anything else", () => {
  const report = analyzeGeometrySemantics(baseCubeInput(), GENEROUS_TEST_BUDGET);
  assert.equal(report.coordinateUnitEvidence.sourceConvention.completeness, "UNAVAILABLE");
  assert.equal(report.coordinateUnitEvidence.matchesProcessingConvention.completeness, "UNAVAILABLE");
});

void test("(AA3 CORR2) a source convention that genuinely differs from the neutral processing convention reports matchesProcessingConvention as false, never silently true -- direct regression coverage for the comparison logic itself, independent of whether today's only caller (the glTF adapter) can ever construct such a value (it cannot: glTF's own spec-mandated convention already equals the neutral one)", () => {
  const differentConvention = { lengthUnit: "meter", upAxis: "+Z", handedness: "right-handed" } as unknown as typeof NEUTRAL_GEOMETRY_CONVENTION;
  const report = analyzeGeometrySemantics(
    baseCubeInput({ sourceCoordinateConvention: differentConvention }),
    GENEROUS_TEST_BUDGET,
  );
  assert.equal(report.coordinateUnitEvidence.sourceConvention.completeness, "MEASURED");
  if (report.coordinateUnitEvidence.sourceConvention.completeness === "MEASURED") {
    assert.deepEqual(report.coordinateUnitEvidence.sourceConvention.value, differentConvention);
  }
  assert.equal(report.coordinateUnitEvidence.matchesProcessingConvention.completeness, "MEASURED");
  if (report.coordinateUnitEvidence.matchesProcessingConvention.completeness === "MEASURED") {
    assert.equal(report.coordinateUnitEvidence.matchesProcessingConvention.value, false);
  }
});

// ---------------------------------------------------------------------------
// RSP-6A CORR2-FIX1: final independent-review correction (2026-09-23).
//
// Two findings, both narrow:
//   1. `connectedComponentCount` could be falsely inflated by skipped
//      (invalid-index / non-finite-position) triangles, which remained
//      unconnected union-find roots even though they contributed nothing
//      else to topology evidence; and the global `OrientationState`
//      (`orientation.state`) was still presented as a confident, complete
//      `MEASURED` conclusion even when it was only ever computed from the
//      surviving valid subset of a primitive with invalid required
//      topology input.
//   2. `occurrencesDifferMaterially()` compared only legacy LOCAL
//      transform fields, so two occurrences with identical local evidence
//      but genuinely different EFFECTIVE (world) evidence (e.g. one
//      shares a mirrored parent, the other does not) were incorrectly
//      reported as NOT materially different.
// ---------------------------------------------------------------------------

// --- CORR2-FIX1 blocker: invalid triangles must not create false connected-component / global orientation evidence ---

void test("(BB1 CORR2-FIX1) a single invalid-index triangle among otherwise-valid triangles is excluded from connected-component evidence, never counted as a phantom standalone component", () => {
  const mixed = [...CUBE_INDICES_CONVENTIONAL];
  mixed[0] = -1; // corrupt only the first triangle's first index; the other 11 triangles are untouched and remain fully valid
  const report = analyzeGeometrySemantics(
    baseCubeInput({ geometry: { positions: CUBE_POSITIONS, indices: mixed } }),
    GENEROUS_TEST_BUDGET,
  );
  assert.equal(report.eligibility.status, "BLOCKED");
  assert.ok(hasReasonCode(report.eligibility.reasons, "GEOMETRY_INVALID_INDEX"));
  assert.equal(report.invalidIndexTriangleCount.completeness, "MEASURED");
  if (report.invalidIndexTriangleCount.completeness === "MEASURED") {
    assert.equal(report.invalidIndexTriangleCount.value, 1);
  }
  assert.equal(report.orientation.topology.completeness, "MEASURED");
  if (report.orientation.topology.completeness === "MEASURED") {
    assert.equal(report.orientation.topology.value.trianglesScanned, 12);
    assert.equal(report.orientation.topology.value.invalidIndexTriangleCount, 1);
    // The 11 surviving valid triangles are still all mutually connected
    // through the cube's remaining shared edges (this is the same closed
    // cube as case (A)/(B), minus one triangle). BEFORE this correction,
    // `connectedComponentCount` would have been 2 here: the 11-triangle
    // connected mass PLUS a phantom standalone "component" for the
    // skipped invalid triangle, which the union-find structure never
    // `union()`-ed with anything. It must be exactly 1.
    assert.equal(report.orientation.topology.value.connectedComponentCount, 1);
  }
  // The global VALID/SUSPICIOUS/AMBIGUOUS conclusion must not be
  // presented as a confident, complete result when required topology
  // input was invalid -- it would only ever have been a conclusion about
  // the 11 surviving triangles, never the whole declared 12-triangle
  // primitive.
  assert.equal(report.orientation.state.completeness, "UNAVAILABLE");
  // Removing one triangle from what was a closed 2-manifold necessarily
  // opens up its 3 edges (each previously shared with exactly one other
  // triangle) to boundary status -- so this specific fixture is ALSO no
  // longer a closed shell, and honestly resolves via the pre-existing
  // "surface is not fully closed" gate (`NOT_APPLICABLE`) before ever
  // reaching the invalid-topology-input gate (`UNAVAILABLE`). Both are
  // equally honest "not a confident MEASURED classification" outcomes --
  // the one invariant this correction actually requires is that no
  // classification is fabricated from the incomplete/invalid topology.
  assert.notEqual(report.orientation.closedShellSignedVolume.completeness, "MEASURED");
});

void test("(BB2 CORR2-FIX1) a single non-finite-position triangle among otherwise-valid triangles is excluded from connected-component evidence, never counted as a phantom standalone component", () => {
  // The healthy 12-triangle closed cube (vertices 0-7, exactly as cases
  // (A)/(B)) PLUS one extra, otherwise-disconnected 13th triangle built
  // from three new vertices (8,9,10), one of which (8) has a non-finite
  // Y coordinate. The 13th triangle shares no vertex with the cube, so
  // corrupting vertex 8 makes exactly one triangle invalid -- unlike a
  // shared cube vertex, which is referenced by 3-6 triangles at once (see
  // (Y1)/(Y2), which deliberately exercise that broader case instead).
  const positions = [...CUBE_POSITIONS, Number.NaN, 0, 0, 2, 2, 2, 2, 2, 3];
  const indices = [...CUBE_INDICES_CONVENTIONAL, 8, 9, 10];
  const report = analyzeGeometrySemantics(
    baseCubeInput({ vertexCount: 11, triangleCount: 13, geometry: { positions, indices } }),
    GENEROUS_TEST_BUDGET,
  );
  assert.equal(report.eligibility.status, "BLOCKED");
  assert.ok(hasReasonCode(report.eligibility.reasons, "GEOMETRY_NON_FINITE_POSITION"));
  assert.equal(report.nonFinitePositionCount.completeness, "MEASURED");
  if (report.nonFinitePositionCount.completeness === "MEASURED") {
    assert.ok(report.nonFinitePositionCount.value > 0);
  }
  assert.equal(report.orientation.topology.completeness, "MEASURED");
  if (report.orientation.topology.completeness === "MEASURED") {
    assert.equal(report.orientation.topology.value.trianglesScanned, 13);
    assert.equal(report.orientation.topology.value.nonFinitePositionTriangleCount, 1);
    // The healthy 12-triangle cube alone is a single connected component
    // (see (BB1)'s own comment); the 13th (invalid, disconnected, non-
    // finite-position) triangle must be entirely excluded, never counted
    // as a second phantom component.
    assert.equal(report.orientation.topology.value.connectedComponentCount, 1);
  }
  assert.equal(report.orientation.state.completeness, "UNAVAILABLE");
  assert.equal(report.orientation.closedShellSignedVolume.completeness, "UNAVAILABLE");
});

// (Y5 CORR2)'s existing all-NaN-positions / UNAVAILABLE-closed-shell-
// signed-volume test above is retained unchanged: it already covers the
// "every triangle invalid" extreme of the same correction and continues
// to pass under `orientation.state` also now reporting UNAVAILABLE.

// --- CORR2-FIX1 blocker: occurrence-difference metric must include world transform evidence ---

void test("(CC1 CORR2-FIX1) two occurrences with identical LOCAL evidence but differing EFFECTIVE (world) evidence are correctly reported as materially different, never collapsed", () => {
  const occurrenceA: GeometryOccurrenceTransform = {
    occurrenceId: "node:test-source:shared-normal-instance",
    localMatrix: IDENTITY,
    worldMatrix: IDENTITY,
  };
  const occurrenceB: GeometryOccurrenceTransform = {
    occurrenceId: "node:test-source:shared-instance-under-mirrored-parent",
    localMatrix: IDENTITY,
    worldMatrix: diagScale(-1, 1, 1),
  };
  const report = analyzeGeometrySemantics(
    baseCubeInput({ occurrences: [occurrenceA, occurrenceB] }),
    GENEROUS_TEST_BUDGET,
  );
  // Both occurrences report IDENTICAL local evidence -- this is precisely
  // the case the pre-FIX1 comparison (local fields only) could not see.
  assert.equal(report.transforms[0]?.mirrored, false);
  assert.equal(report.transforms[1]?.mirrored, false);
  assert.equal(report.transforms[0]?.world.completeness, "MEASURED");
  assert.equal(report.transforms[1]?.world.completeness, "MEASURED");
  assert.equal(report.metrics.occurrencesDifferMaterially, true);
  assert.ok(report.diagnostics.some((d) => d.code === "GEOMETRY_MULTIPLE_OCCURRENCES_DIFFER"));
});

void test("(CC2 CORR2-FIX1) occurrence-difference comparison never fabricates equality or inequality when world evidence is unavailable on either side", () => {
  const occurrenceWithWorld: GeometryOccurrenceTransform = {
    occurrenceId: "node:test-source:has-world",
    localMatrix: IDENTITY,
    worldMatrix: diagScale(-1, 1, 1),
  };
  const occurrenceWithoutWorld: GeometryOccurrenceTransform = {
    occurrenceId: "node:test-source:no-world",
    localMatrix: IDENTITY,
    // no worldMatrix supplied at all -- world evidence is honestly UNAVAILABLE
  };
  const report = analyzeGeometrySemantics(
    baseCubeInput({ occurrences: [occurrenceWithWorld, occurrenceWithoutWorld] }),
    GENEROUS_TEST_BUDGET,
  );
  assert.equal(report.transforms[0]?.world.completeness, "MEASURED");
  assert.equal(report.transforms[1]?.world.completeness, "UNAVAILABLE");
  // Local evidence is identical (both identity) and world evidence cannot
  // be honestly compared (one side is UNAVAILABLE) -- the comparison must
  // not fabricate a "differ" verdict from the missing side.
  assert.equal(report.metrics.occurrencesDifferMaterially, false);
});
