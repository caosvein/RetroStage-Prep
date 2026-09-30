/**
 * RSP-6G-B2 test groups PG (wire protocol) and GG (host-side guards):
 * `isGeometryCandidateWorkerPayload` / `isGeometryCandidateWorkerResult`
 * with the Stage-40 `attributes` request and `geometryAttributeOutcome`,
 * and the exported host-side fail-closed guards --
 * `findGeometryAttributeOutcomeMismatch`,
 * `findUnverifiedGeometryAttributeCapability`,
 * `findGeometryAttributeToolchainBindingMismatch`,
 * `findMissingRequiredGeometryAttributeOutcome`, and the attribute-aware
 * `findMissingRequiredPreservationEvaluation`. Every guard is exercised
 * directly (pure functions) with hand-built GENERATED outcomes produced by
 * the REAL `createGeometryAttributeCandidate`; the same guards are proven
 * again through real dispatches in `geometry-attribute-candidate.test.ts`.
 */
import assert from "node:assert/strict";
import { test } from "node:test";

import { ASSET_SEMANTICS_NORMALIZATION_VERSION } from "@retrostage-prep/asset-semantics";
import { createContentSelectionIdentity, createLogicalOutputIdentity, createRecipeHash, createSourceGraphHash } from "@retrostage-prep/contracts";
import {
  createGeometryAttributeCandidate,
  GEOMETRY_ATTRIBUTE_PARAMETERS_VERSION,
  GEOMETRY_ATTRIBUTE_QUANTIZATION_CAPABILITY,
  GEOMETRY_POSITION_QUANTIZATION_CAPABILITY,
  GEOMETRY_PRECISION_CANDIDATE_VERSION,
  GEOMETRY_PRECISION_PARAMETERS_VERSION,
  RSP6F_POSITION_QUANTIZATION_IMPLEMENTATION_VERSION,
  RSP6GB_ATTRIBUTE_QUANTIZER_IMPLEMENTATION_VERSION,
  STATIC_GEOMETRY_CANDIDATE_VERSION,
  type GeometryAttributeResourceBudget,
} from "@retrostage-prep/geometry";
import {
  ASSET_TRANSLATION_PLAN_IMPLEMENTATION_VERSION,
  computeLogicalOutputIdentity,
  computeToolchainIdentity,
  createCapabilityManifest,
  createTechnicalRepairRegistry,
  type CapabilityManifest,
  type ToolchainManifest,
} from "@retrostage-prep/processing-ir";

import {
  findGeometryAttributeOutcomeMismatch,
  findGeometryAttributeToolchainBindingMismatch,
  findMissingRequiredGeometryAttributeOutcome,
  findMissingRequiredPreservationEvaluation,
  findUnverifiedGeometryAttributeCapability,
} from "./geometry-candidate-job.ts";
import {
  isGeometryCandidateWorkerPayload,
  isGeometryCandidateWorkerResult,
  type GeometryAttributeRequestWire,
  type GeometryAttributeWorkerOutcome,
  type GeometryCandidateWorkerPayload,
  type GeometryPrecisionWorkerOutcome,
} from "./geometry-candidate-worker-protocol.ts";

const BUDGET: GeometryAttributeResourceBudget = { maxVertexCount: 100, maxIndexCount: 300, maxTexcoordSetCount: 8, maxScalarCount: 10_000, maxOutputBufferBytes: 100_000 };
const IDENTITY = { sourceGraphHash: "sha256:rsp6gb2-guards", primitiveLocatorValue: "prim:0", meshLocatorValue: "mesh:0" };
const TOPOLOGY_LOI = createLogicalOutputIdentity("logical-output:rsp6gb2-guards-topology");
const PRECISION_LOI = createLogicalOutputIdentity("logical-output:rsp6gb2-guards-precision");

const PRESERVATION_INTENT = { mode: "BASELINE", protectPrimitiveBorders: false, protectUvSeams: false, attributeWeights: [], fallback: "NONE" } as const;
const PRESERVATION_VALIDATION = { referenceViews: [{ viewId: "front", clipFromPreparedPosition: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1], rasterWidth: 32, rasterHeight: 32 }], gatePolicy: {} };
const PRESERVATION_BUDGET = {
  maxInputTriangleCount: 1000,
  maxProtectedEdgeCount: 1000,
  maxReferenceViewCount: 4,
  maxRasterWidth: 64,
  maxRasterHeight: 64,
  maxTotalRasterPixels: 100_000,
  maxAttributeScalarCount: 32,
  maxEdgeRecordsForPreservationAnalysis: 10_000,
  maxReportedMissingEdgeLocations: 100,
  maxReportedThinRegionLocations: 100,
};

const DEFAULT_WIRE: GeometryAttributeRequestWire = { normal: { kind: "QUANTIZE", levels: 8 }, texcoord: { kind: "QUANTIZE", step: 0.25, sets: [0, 1] }, resourceBudget: BUDGET };

function payloadWith(options: { readonly attributes?: GeometryAttributeRequestWire | undefined; readonly preservation?: boolean; readonly intent?: "PRECISION_HIGH" | "PRECISION_MEDIUM" } = {}): GeometryCandidateWorkerPayload {
  const preservation = options.preservation === true;
  return {
    format: "gltf",
    gltfJson: { asset: { version: "2.0" } },
    resourceMap: {},
    primitiveLocator: { meshIndex: 0, primitiveIndex: 0 },
    identity: IDENTITY,
    logicalOutputIdentity: TOPOLOGY_LOI,
    maxTriangleCountForDeepAnalysis: 1000,
    applyAutoSafeRepairs: true,
    translationEligibility: { identity: IDENTITY, eligibility: { status: "ELIGIBLE", reasons: [] } },
    simplification: { targetTriangleCount: 1, targetError: 0.1, ...(preservation ? { preservation: PRESERVATION_INTENT } : {}) },
    domainResourceBudget: { maxInputVertexCount: 1000, maxInputTriangleCount: 1000 },
    ...(preservation ? { preservationResourceBudget: PRESERVATION_BUDGET, preservationValidation: PRESERVATION_VALIDATION } : {}),
    geometryPrecision: {
      geometryPrecisionIntent: options.intent ?? "PRECISION_MEDIUM",
      positionPolicy: { kind: "NONE" },
      basisResourceBudget: { maxMeshPrimitiveCount: 10, maxAggregatePositionVertexCount: 1000, maxAggregatePositionScalarCount: 10_000 },
      quantizationResourceBudget: { maxVertexCount: 1000, maxScalarCount: 10_000, maxOutputBufferBytes: 1_000_000 },
      ...(options.attributes === undefined ? {} : { attributes: options.attributes }),
      applyToDocument: false,
    },
    geometryPrecisionLogicalOutputIdentity: PRECISION_LOI,
  };
}

function generatedAttribute(overrides: { readonly identity?: typeof IDENTITY; readonly loi?: typeof PRECISION_LOI; readonly wire?: GeometryAttributeRequestWire; readonly intent?: "PRECISION_HIGH" | "PRECISION_MEDIUM" } = {}): Extract<GeometryAttributeWorkerOutcome, { readonly kind: "GENERATED" }> {
  const wire = overrides.wire ?? DEFAULT_WIRE;
  const outcome = createGeometryAttributeCandidate({
    identity: overrides.identity ?? IDENTITY,
    logicalOutputIdentity: overrides.loi ?? PRECISION_LOI,
    vertexCount: 3,
    indices: new Uint32Array([0, 1, 2]),
    normals: wire.normal.kind === "QUANTIZE" ? new Float32Array([0.3, 0.4, 0.866, 0.1, 0.2, 0.97, 0.6, 0.3, 0.74]) : undefined,
    texcoordSets: wire.texcoord.kind === "QUANTIZE" ? wire.texcoord.sets.map((set) => ({ set, values: new Float32Array([0.123, 0.456, 0.789, 0.321, 0.654, 0.987]) })) : [],
    parameters: { parametersVersion: GEOMETRY_ATTRIBUTE_PARAMETERS_VERSION, intent: overrides.intent ?? "PRECISION_MEDIUM", normal: wire.normal, texcoord: wire.texcoord },
    resourceBudget: BUDGET,
  });
  assert.equal(outcome.kind, "GENERATED", JSON.stringify(outcome));
  if (outcome.kind !== "GENERATED") {
    throw new Error("unreachable");
  }
  return outcome;
}

const POSITION_GENERATED: GeometryPrecisionWorkerOutcome = {
  kind: "GENERATED",
  candidate: {
    candidateVersion: GEOMETRY_PRECISION_CANDIDATE_VERSION,
    identity: IDENTITY,
    logicalOutputIdentity: PRECISION_LOI,
    topologyBasisKind: "NO_TOPOLOGY_REDUCTION",
    indices: new Uint32Array([0, 1, 2]),
    positions: new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]),
    parameters: { parametersVersion: GEOMETRY_PRECISION_PARAMETERS_VERSION, intent: "PRECISION_MEDIUM", position: { kind: "NONE" } },
    basis: undefined,
    quantizationMetrics: {
      inputVertexCount: 3,
      changedVertexCount: 0,
      unchangedVertexCount: 3,
      maxPositionDisplacement: 0,
      meanPositionDisplacement: 0,
      rmsPositionDisplacement: 0,
      sourceBounds: undefined,
      candidateBounds: undefined,
      maxDisplacementRelativeToSourceBounds: undefined,
    },
    quantizer: { implementationCapability: GEOMETRY_POSITION_QUANTIZATION_CAPABILITY, implementationVersion: RSP6F_POSITION_QUANTIZATION_IMPLEMENTATION_VERSION, determinismClass: "LOGICALLY_DETERMINISTIC" },
  },
};
const POSITION_FAILED: GeometryPrecisionWorkerOutcome = { kind: "RESOURCE_LIMIT", reason: "n/a" };

// ---------------------------------------------------------------------------
// PG: wire protocol
// ---------------------------------------------------------------------------

void test("PG1: a payload with a well-formed Stage-40 attributes request is accepted, as is every legacy payload (no attributes key)", () => {
  assert.equal(isGeometryCandidateWorkerPayload(payloadWith()), true);
  assert.equal(isGeometryCandidateWorkerPayload(payloadWith({ attributes: DEFAULT_WIRE })), true);
  assert.equal(isGeometryCandidateWorkerPayload(payloadWith({ attributes: { normal: { kind: "NONE" }, texcoord: { kind: "NONE" }, resourceBudget: BUDGET } })), true, "explicit NONE/NONE is a legitimate no-op request");
});

function withAttributes(attributes: unknown): unknown {
  const payload = payloadWith({ attributes: DEFAULT_WIRE });
  return { ...payload, geometryPrecision: { ...payload.geometryPrecision, attributes } };
}

void test("PG2: malformed attributes requests are rejected at the transport boundary -- closed key sets, strict numeric validation, never coerced", () => {
  const bad: unknown[] = [
    null,
    "attributes",
    [],
    {},
    { ...DEFAULT_WIRE, extra: true },
    { normal: DEFAULT_WIRE.normal, texcoord: DEFAULT_WIRE.texcoord },
    { normal: DEFAULT_WIRE.normal, resourceBudget: BUDGET },
    { ...DEFAULT_WIRE, normal: { kind: "QUANTIZE" } },
    { ...DEFAULT_WIRE, normal: { kind: "QUANTIZE", levels: 0 } },
    { ...DEFAULT_WIRE, normal: { kind: "QUANTIZE", levels: -8 } },
    { ...DEFAULT_WIRE, normal: { kind: "QUANTIZE", levels: 1.5 } },
    { ...DEFAULT_WIRE, normal: { kind: "QUANTIZE", levels: 2_000_000 } },
    { ...DEFAULT_WIRE, normal: { kind: "QUANTIZE", levels: 8, extra: 1 } },
    { ...DEFAULT_WIRE, normal: { kind: "NONE", levels: 8 } },
    { ...DEFAULT_WIRE, normal: { kind: "OCTAHEDRAL", levels: 8 } },
    { ...DEFAULT_WIRE, texcoord: { kind: "QUANTIZE", step: 0.25 } },
    { ...DEFAULT_WIRE, texcoord: { kind: "QUANTIZE", step: 0, sets: [0] } },
    { ...DEFAULT_WIRE, texcoord: { kind: "QUANTIZE", step: -1, sets: [0] } },
    { ...DEFAULT_WIRE, texcoord: { kind: "QUANTIZE", step: Number.NaN, sets: [0] } },
    { ...DEFAULT_WIRE, texcoord: { kind: "QUANTIZE", step: 0.25, sets: [] } },
    { ...DEFAULT_WIRE, texcoord: { kind: "QUANTIZE", step: 0.25, sets: [1, 0] } },
    { ...DEFAULT_WIRE, texcoord: { kind: "QUANTIZE", step: 0.25, sets: [0, 0] } },
    { ...DEFAULT_WIRE, texcoord: { kind: "QUANTIZE", step: 0.25, sets: [-1] } },
    { ...DEFAULT_WIRE, texcoord: { kind: "QUANTIZE", step: 0.25, sets: [0.5] } },
    { ...DEFAULT_WIRE, texcoord: { kind: "QUANTIZE", step: 0.25, sets: [0], extra: 1 } },
    { ...DEFAULT_WIRE, texcoord: { kind: "NONE", step: 0.25 } },
    { ...DEFAULT_WIRE, resourceBudget: { ...BUDGET, maxVertexCount: 0 } },
    { ...DEFAULT_WIRE, resourceBudget: { ...BUDGET, maxScalarCount: 1.5 } },
    { ...DEFAULT_WIRE, resourceBudget: { maxVertexCount: 1 } },
    { ...DEFAULT_WIRE, resourceBudget: { ...BUDGET, extra: 1 } },
  ];
  for (const attributes of bad) {
    assert.equal(isGeometryCandidateWorkerPayload(withAttributes(attributes)), false, JSON.stringify(attributes));
  }
});

function wellFormedNestedCandidateResult(): Record<string, unknown> {
  return {
    outcome: "CANDIDATE_OUTCOME",
    preparation: {
      preparationVersion: "rsp6b.preparation.v1",
      identity: IDENTITY,
      normalization: { kind: "NO_CONVERSION_NEEDED" },
      repairAssessments: [],
      appliedRepairs: [],
      metrics: { vertexCountBefore: 3, vertexCountAfter: 3, triangleCountBefore: 1, triangleCountAfter: 1, countsChangedOnlyDueToTechnicalCleanup: true },
      readyForDownstreamSimplification: true,
      reviewRequiredReasons: [],
      blockedReasons: [],
      downstreamReadinessBlockedReasons: [],
    },
    mutationApplied: false,
    appliedRepairKinds: [],
    vertexStreamKnowledge: {},
    candidateOutcome: {
      kind: "GENERATED",
      candidate: {
        candidateVersion: STATIC_GEOMETRY_CANDIDATE_VERSION,
        identity: IDENTITY,
        logicalOutputIdentity: TOPOLOGY_LOI,
        indices: new Uint32Array([0, 1, 2]),
        metrics: {
          preparedVertexCountBeforeSimplification: 3,
          preparedTriangleCountBeforeSimplification: 2,
          candidateStoredVertexCount: 3,
          candidateReferencedVertexCount: 3,
          candidateTriangleCount: 1,
          inputIndexCount: 6,
          candidateIndexCount: 3,
          simplificationRemovedTriangleCount: 1,
          simplificationReductionFraction: 0.5,
          requestedTargetTriangleCount: 1,
          targetReached: true,
          meshoptimizerResultError: 0,
        },
        simplifier: { implementationCapability: "MESH_SIMPLIFICATION", implementationVersion: "meshoptimizer@1.2.0+rsp6c-adapter-v1", determinismClass: "LOGICALLY_DETERMINISTIC" },
      },
    },
  };
}

void test("PG3: a result carrying a well-formed GENERATED attribute outcome -- or ANY of the fail-closed kinds -- is accepted; a result without the key is the unchanged legacy shape", () => {
  const base = wellFormedNestedCandidateResult();
  assert.equal(isGeometryCandidateWorkerResult(base), true, "control");
  const outcomes: GeometryAttributeWorkerOutcome[] = [
    generatedAttribute(),
    { kind: "INVALID_REQUEST", reason: "r" },
    { kind: "RESOURCE_LIMIT", reason: "r" },
    { kind: "INVALID_VALUES", reason: "r", semantic: "NORMAL", zeroNormalCount: 1, nonFiniteVertexCount: 0 },
    { kind: "ATTRIBUTE_UNAVAILABLE", reason: "r", semantic: "TEXCOORD_1" },
    { kind: "ATTRIBUTE_STORAGE_NOT_FLOAT32", reason: "r", semantic: "NORMAL" },
    { kind: "ATTRIBUTE_DOMAIN_NOT_ADMITTED", reason: "r", semantic: "JOINTS_0", category: "SKIN_JOINTS_WEIGHTS" },
  ];
  for (const geometryAttributeOutcome of outcomes) {
    assert.equal(isGeometryCandidateWorkerResult({ ...base, geometryAttributeOutcome }), true, geometryAttributeOutcome.kind);
  }
});

void test("PG4: malformed attribute outcomes are rejected at the result boundary -- wrong kind, missing fields, wrong versions/capability/determinism, wrong buffer types", () => {
  const base = wellFormedNestedCandidateResult();
  const good = generatedAttribute();
  const clone = (mutate: (candidate: Record<string, unknown>) => void): unknown => {
    const candidate = { ...good.candidate } as unknown as Record<string, unknown>;
    mutate(candidate);
    return { kind: "GENERATED", candidate };
  };
  const malformed: unknown[] = [
    null,
    "GENERATED",
    { kind: "NOT_A_KIND" },
    { kind: "INVALID_REQUEST" },
    { kind: "INVALID_VALUES", reason: "r", semantic: "NORMAL" },
    { kind: "ATTRIBUTE_UNAVAILABLE", reason: "r" },
    { kind: "ATTRIBUTE_DOMAIN_NOT_ADMITTED", reason: "r", semantic: "X" },
    { kind: "GENERATED" },
    clone((candidate) => {
      candidate.candidateVersion = "other";
    }),
    clone((candidate) => {
      candidate.identity = { sourceGraphHash: 1 };
    }),
    clone((candidate) => {
      candidate.logicalOutputIdentity = 5;
    }),
    clone((candidate) => {
      candidate.parameters = { ...good.candidate.parameters, parametersVersion: "other" };
    }),
    clone((candidate) => {
      candidate.parameters = { ...good.candidate.parameters, normal: { kind: "QUANTIZE", levels: 0 } };
    }),
    clone((candidate) => {
      candidate.normal = { values: [0.1, 0.2, 0.3], metrics: {} };
    }),
    clone((candidate) => {
      candidate.normal = { values: new Float32Array(4), metrics: {} };
    }),
    clone((candidate) => {
      candidate.texcoordSets = "none";
    }),
    clone((candidate) => {
      candidate.texcoordSets = [{ set: -1, values: new Float32Array(2), metrics: {} }];
    }),
    clone((candidate) => {
      candidate.texcoordSets = [{ set: 0, values: new Float32Array(3), metrics: {} }];
    }),
    clone((candidate) => {
      candidate.quantizer = { ...good.candidate.quantizer, implementationCapability: "OTHER" };
    }),
    clone((candidate) => {
      candidate.quantizer = { ...good.candidate.quantizer, implementationVersion: "rsp6g-b2-attribute-quantizer-v0" };
    }),
    clone((candidate) => {
      candidate.quantizer = { ...good.candidate.quantizer, determinismClass: "BITWISE_DETERMINISTIC" };
    }),
  ];
  for (const geometryAttributeOutcome of malformed) {
    assert.equal(isGeometryCandidateWorkerResult({ ...base, geometryAttributeOutcome }), false, JSON.stringify(geometryAttributeOutcome)?.slice(0, 200));
  }
});

// ---------------------------------------------------------------------------
// GG: host-side guards
// ---------------------------------------------------------------------------

void test("GG1: findGeometryAttributeOutcomeMismatch -- no outcome, and every honest failure kind of a requested + position-GENERATED candidate, are consistent (undefined)", () => {
  const payload = payloadWith({ attributes: DEFAULT_WIRE });
  assert.equal(findGeometryAttributeOutcomeMismatch(undefined, POSITION_GENERATED, payload), undefined);
  assert.equal(findGeometryAttributeOutcomeMismatch(undefined, undefined, payloadWith()), undefined, "legacy: nothing to check");
  const failures: GeometryAttributeWorkerOutcome[] = [
    { kind: "INVALID_REQUEST", reason: "r" },
    { kind: "RESOURCE_LIMIT", reason: "r" },
    { kind: "INVALID_VALUES", reason: "r", semantic: "NORMAL", zeroNormalCount: 1, nonFiniteVertexCount: 0 },
    { kind: "ATTRIBUTE_UNAVAILABLE", reason: "r", semantic: "NORMAL" },
    { kind: "ATTRIBUTE_STORAGE_NOT_FLOAT32", reason: "r", semantic: "NORMAL" },
    { kind: "ATTRIBUTE_DOMAIN_NOT_ADMITTED", reason: "r", semantic: "JOINTS_0", category: "SKIN_JOINTS_WEIGHTS" },
  ];
  for (const failure of failures) {
    assert.equal(findGeometryAttributeOutcomeMismatch(failure, POSITION_GENERATED, payload), undefined, failure.kind);
  }
  assert.equal(findGeometryAttributeOutcomeMismatch(generatedAttribute(), POSITION_GENERATED, payload), undefined, "a matching GENERATED outcome");
});

void test("GG2: findGeometryAttributeOutcomeMismatch -- an UNSOLICITED outcome (the payload never requested attributes) is a fabricated claim", () => {
  const reason = findGeometryAttributeOutcomeMismatch(generatedAttribute(), POSITION_GENERATED, payloadWith());
  assert.match(reason ?? "", /did not request attribute quantization/);
});

void test("GG3: findGeometryAttributeOutcomeMismatch -- an outcome for a candidate whose position half is not GENERATED is never a stand-alone candidate", () => {
  const payload = payloadWith({ attributes: DEFAULT_WIRE });
  for (const position of [undefined, POSITION_FAILED]) {
    assert.match(findGeometryAttributeOutcomeMismatch(generatedAttribute(), position, payload) ?? "", /position half is not GENERATED/);
    assert.match(findGeometryAttributeOutcomeMismatch({ kind: "RESOURCE_LIMIT", reason: "r" }, position, payload) ?? "", /position half is not GENERATED/);
  }
});

void test("GG4: findGeometryAttributeOutcomeMismatch -- a GENERATED candidate with a foreign identity or a foreign (or Stage-30) logicalOutputIdentity is rejected: position and attribute work share ONE Stage-40 identity", () => {
  const payload = payloadWith({ attributes: DEFAULT_WIRE });
  assert.match(findGeometryAttributeOutcomeMismatch(generatedAttribute({ identity: { ...IDENTITY, primitiveLocatorValue: "prim:other" } }), POSITION_GENERATED, payload) ?? "", /own identity does not match/);
  assert.match(findGeometryAttributeOutcomeMismatch(generatedAttribute({ loi: createLogicalOutputIdentity("logical-output:foreign") }), POSITION_GENERATED, payload) ?? "", /logicalOutputIdentity does not match/);
  assert.match(findGeometryAttributeOutcomeMismatch(generatedAttribute({ loi: TOPOLOGY_LOI }), POSITION_GENERATED, payload) ?? "", /ONE Stage-40 final identity/);
});

void test("GG5: findGeometryAttributeOutcomeMismatch -- a candidate produced under DIFFERENT parameters (levels, step, sets, kinds, intent) is never accepted as the requested one", () => {
  const payload = payloadWith({ attributes: DEFAULT_WIRE });
  const variants: GeometryAttributeRequestWire[] = [
    { ...DEFAULT_WIRE, normal: { kind: "QUANTIZE", levels: 16 } },
    { ...DEFAULT_WIRE, normal: { kind: "NONE" } },
    { ...DEFAULT_WIRE, texcoord: { kind: "QUANTIZE", step: 0.5, sets: [0, 1] } },
    { ...DEFAULT_WIRE, texcoord: { kind: "QUANTIZE", step: 0.25, sets: [0] } },
    { ...DEFAULT_WIRE, texcoord: { kind: "QUANTIZE", step: 0.25, sets: [0, 2] } },
    { ...DEFAULT_WIRE, texcoord: { kind: "NONE" } },
  ];
  for (const wire of variants) {
    assert.match(findGeometryAttributeOutcomeMismatch(generatedAttribute({ wire }), POSITION_GENERATED, payload) ?? "", /echoed parameters/, JSON.stringify(wire));
  }
  assert.match(findGeometryAttributeOutcomeMismatch(generatedAttribute({ intent: "PRECISION_HIGH" }), POSITION_GENERATED, payload) ?? "", /echoed parameters/, "intent");
  // The request itself asked for NONE/NONE: a candidate that actually quantized is a mismatch.
  const noneRequest = payloadWith({ attributes: { normal: { kind: "NONE" }, texcoord: { kind: "NONE" }, resourceBudget: BUDGET } });
  assert.match(findGeometryAttributeOutcomeMismatch(generatedAttribute(), POSITION_GENERATED, noneRequest) ?? "", /echoed parameters/);
});

void test("GG6: findGeometryAttributeOutcomeMismatch -- a candidate whose quantizer evidence is not THIS build's capability/version is rejected", () => {
  const payload = payloadWith({ attributes: DEFAULT_WIRE });
  const good = generatedAttribute();
  const staleVersion = { kind: "GENERATED", candidate: { ...good.candidate, quantizer: { ...good.candidate.quantizer, implementationVersion: "rsp6g-b2-attribute-quantizer-v0" } } } as unknown as GeometryAttributeWorkerOutcome;
  assert.match(findGeometryAttributeOutcomeMismatch(staleVersion, POSITION_GENERATED, payload) ?? "", /quantizer evidence/);
});

function buildManifest(capabilities: CapabilityManifest): ToolchainManifest {
  return {
    prepEngineVersion: "prep-engine-rsp6gb2-guards",
    processingPlannerImplementationVersion: ASSET_TRANSLATION_PLAN_IMPLEMENTATION_VERSION,
    semanticNormalizationVersion: ASSET_SEMANTICS_NORMALIZATION_VERSION,
    capabilities,
    technicalRepairs: createTechnicalRepairRegistry([]),
  };
}
const REAL_CAPABILITY = { capability: GEOMETRY_ATTRIBUTE_QUANTIZATION_CAPABILITY, implementationVersion: RSP6GB_ATTRIBUTE_QUANTIZER_IMPLEMENTATION_VERSION, determinismClass: "LOGICALLY_DETERMINISTIC" } as const;
const REAL_MANIFEST = buildManifest(createCapabilityManifest([REAL_CAPABILITY]));
const REAL_TOOLCHAIN_IDENTITY = computeToolchainIdentity(REAL_MANIFEST);

void test("GG7: findUnverifiedGeometryAttributeCapability -- nothing to verify without a GENERATED outcome; a GENERATED one needs a manifest that admits the capability at EXACTLY the executed version/determinism", () => {
  assert.equal(findUnverifiedGeometryAttributeCapability(undefined, undefined), undefined);
  assert.equal(findUnverifiedGeometryAttributeCapability({ kind: "RESOURCE_LIMIT", reason: "r" }, undefined), undefined);
  const generated = generatedAttribute();
  assert.match(findUnverifiedGeometryAttributeCapability(generated, undefined) ?? "", /no CapabilityManifest was supplied/);
  assert.match(findUnverifiedGeometryAttributeCapability(generated, createCapabilityManifest([])) ?? "", /does not admit "GEOMETRY_ATTRIBUTE_QUANTIZATION" at all/);
  assert.match(findUnverifiedGeometryAttributeCapability(generated, createCapabilityManifest([{ ...REAL_CAPABILITY, implementationVersion: "rsp6g-b2-attribute-quantizer-v0" }])) ?? "", /DIFFERENT version\/determinism/);
  assert.match(findUnverifiedGeometryAttributeCapability(generated, createCapabilityManifest([{ ...REAL_CAPABILITY, determinismClass: "BITWISE_DETERMINISTIC" }])) ?? "", /DIFFERENT version\/determinism/);
  assert.equal(findUnverifiedGeometryAttributeCapability(generated, REAL_MANIFEST.capabilities), undefined);
});

void test("GG8: findGeometryAttributeToolchainBindingMismatch -- ID-BIND: a manifest needs its identity; the identity must be the manifest's own; the whole LogicalOutputIdentity is re-derived when the evidence is available", () => {
  const generated = generatedAttribute();
  const payload = payloadWith({ attributes: DEFAULT_WIRE });
  assert.equal(findGeometryAttributeToolchainBindingMismatch(undefined, payload, REAL_MANIFEST, undefined, undefined), undefined);
  assert.equal(findGeometryAttributeToolchainBindingMismatch({ kind: "RESOURCE_LIMIT", reason: "r" }, payload, REAL_MANIFEST, undefined, undefined), undefined, "only a GENERATED outcome is bound");
  assert.match(findGeometryAttributeToolchainBindingMismatch(generated, payload, REAL_MANIFEST, undefined, undefined) ?? "", /no toolchainIdentity was supplied/);
  const other = computeToolchainIdentity(buildManifest(createCapabilityManifest([])));
  assert.match(findGeometryAttributeToolchainBindingMismatch(generated, payload, REAL_MANIFEST, other, undefined) ?? "", /computeToolchainIdentity\(toolchainManifest\)/);
  // Narrower evidence: manifest + matching identity but no recipeHash / contentSelection -> only the shallower binding runs.
  assert.equal(findGeometryAttributeToolchainBindingMismatch(generated, payload, REAL_MANIFEST, REAL_TOOLCHAIN_IDENTITY, undefined), undefined);
  assert.equal(findGeometryAttributeToolchainBindingMismatch(generated, payload, undefined, undefined, undefined), undefined, "no manifest at all: nothing to bind here (capability admission is a separate guard)");
});

void test("GG9: findGeometryAttributeToolchainBindingMismatch -- with recipeHash and contentSelection the Stage-40 identity must equal the re-derived computeLogicalOutputIdentity", () => {
  const recipeHash = createRecipeHash("recipe-hash:rsp6gb2-guards");
  const contentSelectionIdentityValue = "content-selection:rsp6gb2-guards";
  const bound = computeLogicalOutputIdentity({
    sourceGraphHash: createSourceGraphHash(IDENTITY.sourceGraphHash),
    contentSelectionIdentity: createContentSelectionIdentity(contentSelectionIdentityValue),
    recipeHash,
    toolchainIdentity: REAL_TOOLCHAIN_IDENTITY,
  });
  const identity = { ...IDENTITY, contentSelectionIdentityValue };
  const goodPayload: GeometryCandidateWorkerPayload = { ...payloadWith({ attributes: DEFAULT_WIRE }), identity, geometryPrecisionLogicalOutputIdentity: bound };
  const generated = generatedAttribute({ identity, loi: bound });
  assert.equal(findGeometryAttributeToolchainBindingMismatch(generated, goodPayload, REAL_MANIFEST, REAL_TOOLCHAIN_IDENTITY, recipeHash), undefined);
  const foreignPayload: GeometryCandidateWorkerPayload = { ...goodPayload, geometryPrecisionLogicalOutputIdentity: PRECISION_LOI };
  assert.match(findGeometryAttributeToolchainBindingMismatch(generated, foreignPayload, REAL_MANIFEST, REAL_TOOLCHAIN_IDENTITY, recipeHash) ?? "", /re-deriving computeLogicalOutputIdentity/);
  // Without a manifest the identity + recipeHash still bind (the deeper check needs no manifest object).
  assert.match(findGeometryAttributeToolchainBindingMismatch(generated, foreignPayload, undefined, REAL_TOOLCHAIN_IDENTITY, recipeHash) ?? "", /re-deriving computeLogicalOutputIdentity/);
});

void test("GG10: findMissingRequiredGeometryAttributeOutcome -- the genuine violation is exactly: attributes requested + position half GENERATED + NO attribute outcome; every real outcome kind counts as an honest attempt", () => {
  const requested = payloadWith({ attributes: DEFAULT_WIRE });
  assert.equal(findMissingRequiredGeometryAttributeOutcome(POSITION_GENERATED, undefined, requested), true);
  assert.equal(findMissingRequiredGeometryAttributeOutcome(POSITION_GENERATED, generatedAttribute(), requested), false);
  assert.equal(findMissingRequiredGeometryAttributeOutcome(POSITION_GENERATED, { kind: "ATTRIBUTE_UNAVAILABLE", reason: "r", semantic: "NORMAL" }, requested), false);
  assert.equal(findMissingRequiredGeometryAttributeOutcome(POSITION_FAILED, undefined, requested), false, "no GENERATED position half -> no attribute attempt is owed");
  assert.equal(findMissingRequiredGeometryAttributeOutcome(undefined, undefined, requested), false);
  assert.equal(findMissingRequiredGeometryAttributeOutcome(POSITION_GENERATED, undefined, payloadWith()), false, "legacy: attributes never requested");
});

void test("GG11: findMissingRequiredPreservationEvaluation -- the FINAL requested candidate is the WHOLE Stage-40 candidate: with an attribute request it exists only when BOTH halves are GENERATED", () => {
  const withPreservation = payloadWith({ attributes: DEFAULT_WIRE, preservation: true });
  const candidateOutcome = { kind: "NOT_READY_FOR_SIMPLIFICATION" as const, reason: "n/a" };
  // Both halves GENERATED and no evaluation -> the genuine violation.
  assert.equal(findMissingRequiredPreservationEvaluation({ ...candidateOutcome }, POSITION_GENERATED, undefined, withPreservation, generatedAttribute()), true);
  // Attribute half failed -> there is no final requested candidate to evaluate.
  assert.equal(findMissingRequiredPreservationEvaluation({ ...candidateOutcome }, POSITION_GENERATED, undefined, withPreservation, { kind: "INVALID_REQUEST", reason: "r" }), false);
  assert.equal(findMissingRequiredPreservationEvaluation({ ...candidateOutcome }, POSITION_GENERATED, undefined, withPreservation, undefined), false);
  // Legacy 4-argument call (no attributes in the payload) is unchanged.
  const legacy = payloadWith({ preservation: true });
  assert.equal(findMissingRequiredPreservationEvaluation({ ...candidateOutcome }, POSITION_GENERATED, undefined, legacy), true);
});
