import assert from "node:assert/strict";
import { test } from "node:test";

import { PRESERVATION_FEATURES } from "@retrostage-prep/asset-semantics";

import {
  createInspectionAnimationChannelEntry,
  createInspectionAnimationClipEntry,
  createInspectionAnimationSamplerEntry,
  createInspectionAttributeEvidence,
  createInspectionBoundsEvidence,
  createInspectionCameraEntry,
  createInspectionContainerEvidence,
  createInspectionStructuralLocator,
  createInspectionDiagnostic,
  createInspectionExtensionEntry,
  createInspectionExtensionUsage,
  createInspectionImageEntry,
  createInspectionLightEntry,
  createInspectionMaterialEntry,
  createInspectionMaterialTextureSlotEntry,
  createInspectionMeshEntry,
  createInspectionNodeEntry,
  createInspectionPreservationCoverage,
  createInspectionPrimitiveEntry,
  createInspectionResourceBudgetEstimate,
  createInspectionResourceSummary,
  createInspectionResult,
  createInspectionSceneEntry,
  createInspectionSceneGraph,
  createInspectionSkinEntry,
  createInspectionTextureEntry,
  createMeshStructuralLocator,
  createNodeStructuralLocator,
  findInstancedMeshNodeIds,
  hasBlockingExtension,
  INSPECTION_CONTRACT_VERSION,
  INSPECTION_DIAGNOSTIC_MAX_MESSAGE_LENGTH,
  inspectionResultHasBlockingExtension,
  isInspectionStructuralLocator,
  isInspectionExtensionUsage,
  isInspectionPreservationCoverage,
  isInspectionResourceSummary,
  isInspectionResult,
  isInspectionSceneGraph,
  translateValidatorReport,
} from "./index.ts";

// Tests build `ConfidenceTagged<number>` values with plain object literals
// (the public shape is `{ value, confidence }`), matching how a real caller
// (intake) would construct one without reaching for a package-private helper.
function measuredCount(value: number) {
  return { value, confidence: "VALIDATED" as const };
}
function declaredCount(value: number) {
  return { value, confidence: "DECLARED_ONLY" as const };
}

function fullPreservationCoverage(overrides: Partial<Record<string, boolean>> = {}) {
  const coverage: Record<string, boolean> = {};
  for (const feature of PRESERVATION_FEATURES) {
    coverage[feature] = overrides[feature] ?? false;
  }
  return coverage as Record<(typeof PRESERVATION_FEATURES)[number], boolean>;
}

const HASH_A = "a".repeat(64);
const HASH_B = "b".repeat(64);

function sampleBudget() {
  return createInspectionResourceBudgetEstimate({
    bytes: {
      rootContainerBytes: measuredCount(1024),
      rootJsonBytes: measuredCount(512),
      totalResolvedSourceBytes: measuredCount(2048),
      dataUriBytes: measuredCount(0),
    },
    counts: {
      resolvedResourceCount: measuredCount(2),
      nodeCount: measuredCount(1),
      meshCount: measuredCount(1),
      primitiveCount: measuredCount(1),
      accessorCount: measuredCount(3),
      materialCount: measuredCount(1),
      textureCount: measuredCount(1),
      imageCount: measuredCount(1),
      animationCount: measuredCount(0),
      animationChannelCount: measuredCount(0),
      animationSamplerCount: measuredCount(0),
      skinCount: measuredCount(0),
      jointCount: measuredCount(0),
      morphTargetCount: measuredCount(0),
    },
    geometry: {
      vertexCount: declaredCount(3),
      triangleCount: declaredCount(1),
    },
    textureCost: {
      aggregateTexturePixelCount: declaredCount(4096),
    },
    workingSet: {
      estimatedInspectionWorkingSetBytes: declaredCount(65536),
      estimatedPreviewWorkingSetBytes: declaredCount(131072),
    },
  });
}

// ---------------------------------------------------------------------------
// content-identity.ts
// ---------------------------------------------------------------------------

void test("InspectionStructuralLocator: identical kind/hash/locator produce identical values", () => {
  const a = createInspectionStructuralLocator("mesh", HASH_A, "0");
  const b = createInspectionStructuralLocator("mesh", HASH_A, "0");
  assert.equal(a.value, b.value);
  assert.equal(a.value, `mesh:${HASH_A}:0`);
  assert.equal(isInspectionStructuralLocator(a), true);
});

void test("InspectionStructuralLocator: a different sourceGraphHash changes the ID even for the same structural locator", () => {
  const a = createMeshStructuralLocator(HASH_A, 0);
  const b = createMeshStructuralLocator(HASH_B, 0);
  assert.notEqual(a.value, b.value);
});

void test("InspectionStructuralLocator: a different structural locator changes the ID even for the same hash/kind", () => {
  const a = createMeshStructuralLocator(HASH_A, 0);
  const b = createMeshStructuralLocator(HASH_A, 1);
  assert.notEqual(a.value, b.value);
});

void test("InspectionStructuralLocator: rejects a non-structural (free-form) locator", () => {
  assert.throws(() => createInspectionStructuralLocator("mesh", HASH_A, "not-a-locator"), TypeError);
});

void test("InspectionStructuralLocator: rejects an unknown kind", () => {
  assert.throws(() => createInspectionStructuralLocator("bogus" as never, HASH_A, "0"), TypeError);
});

// ---------------------------------------------------------------------------
// container-evidence.ts
// ---------------------------------------------------------------------------

void test("InspectionContainerEvidence: creates and validates GLB detection with no mismatch", () => {
  const evidence = createInspectionContainerEvidence({
    detectedFormat: "GLB",
    formatVersion: { value: "2.0", confidence: "HEADER_DERIVED" },
    extensionMismatch: false,
  });
  assert.equal(evidence.detectedFormat, "GLB");
  assert.equal(evidence.extensionMismatch, false);
});

void test("InspectionContainerEvidence: records an extension/content mismatch as evidence, not a thrown error", () => {
  const evidence = createInspectionContainerEvidence({
    detectedFormat: "GLB",
    formatVersion: { value: "2.0", confidence: "HEADER_DERIVED" },
    extensionMismatch: true,
  });
  assert.equal(evidence.extensionMismatch, true);
});

// ---------------------------------------------------------------------------
// resource-summary.ts
// ---------------------------------------------------------------------------

void test("InspectionResourceSummary: a RESOLVED entry requires byteLength", () => {
  const summary = createInspectionResourceSummary({ role: "BUFFER", resourceIndex: 0, status: "RESOLVED", byteLength: 2048 });
  assert.equal(summary.byteLength, 2048);
  assert.equal(isInspectionResourceSummary(summary), true);
});

void test("InspectionResourceSummary: MISSING/BLOCKED entries remain distinct and carry no byteLength", () => {
  const missing = createInspectionResourceSummary({ role: "IMAGE", resourceIndex: 1, status: "MISSING" });
  const blocked = createInspectionResourceSummary({ role: "IMAGE", resourceIndex: 2, status: "BLOCKED" });
  assert.equal(missing.status, "MISSING");
  assert.equal(blocked.status, "BLOCKED");
  assert.equal(missing.byteLength, undefined);
  assert.equal(blocked.byteLength, undefined);
});

void test("InspectionResourceSummary: rejects byteLength on a non-RESOLVED entry", () => {
  assert.throws(
    () => createInspectionResourceSummary({ role: "BUFFER", resourceIndex: 0, status: "MISSING", byteLength: 10 }),
    TypeError,
  );
});

void test("InspectionResourceSummary: rejects a RESOLVED entry missing byteLength", () => {
  assert.throws(() => createInspectionResourceSummary({ role: "BUFFER", resourceIndex: 0, status: "RESOLVED" }), TypeError);
});

// ---------------------------------------------------------------------------
// resource-budget.ts
// ---------------------------------------------------------------------------

void test("InspectionResourceBudgetEstimate: creates and validates a fully-populated estimate", () => {
  const budget = sampleBudget();
  assert.equal(budget.bytes.rootContainerBytes.value, 1024);
  assert.equal(budget.geometry.triangleCount.confidence, "DECLARED_ONLY");
});

void test("InspectionResourceBudgetEstimate: rejects a missing dimension", () => {
  const budget = sampleBudget();
  const broken = { ...budget, bytes: { ...budget.bytes, rootContainerBytes: undefined } };
  assert.throws(() => createInspectionResourceBudgetEstimate(broken as never), TypeError);
});

// ---------------------------------------------------------------------------
// scene-graph.ts
// ---------------------------------------------------------------------------

void test("InspectionSceneGraph: builds a one-node scene referencing a mesh", () => {
  const meshId = createMeshStructuralLocator(HASH_A, 0);
  const node = createInspectionNodeEntry({
    sourceGraphHash: HASH_A,
    nodeIndex: 0,
    transform: { kind: "IDENTITY" },
    meshId,
  });
  const scene = createInspectionSceneEntry({ sceneIndex: 0, rootNodeIds: [node.nodeId] });
  const sceneGraph = createInspectionSceneGraph({ defaultSceneIndex: 0, scenes: [scene], nodes: [node] });
  assert.equal(isInspectionSceneGraph(sceneGraph), true);
  assert.equal(sceneGraph.nodes[0]?.meshId?.value, meshId.value);
});

void test("InspectionNodeEntry: accepts a TRS transform and rejects a malformed one", () => {
  const ok = createInspectionNodeEntry({
    sourceGraphHash: HASH_A,
    nodeIndex: 1,
    transform: { kind: "TRS", translation: [0, 0, 0], rotation: [0, 0, 0, 1], scale: [1, 1, 1] },
  });
  assert.equal(ok.transform.kind, "TRS");
  assert.throws(
    () =>
      createInspectionNodeEntry({
        sourceGraphHash: HASH_A,
        nodeIndex: 2,
        transform: { kind: "TRS", translation: [0, 0], rotation: [0, 0, 0, 1], scale: [1, 1, 1] } as never,
      }),
    TypeError,
  );
});

void test("findInstancedMeshNodeIds: finds a mesh referenced by more than one node, ignores a mesh referenced once", () => {
  const meshId = createMeshStructuralLocator(HASH_A, 0);
  const otherMeshId = createMeshStructuralLocator(HASH_A, 1);
  const nodes = [
    createInspectionNodeEntry({ sourceGraphHash: HASH_A, nodeIndex: 0, transform: { kind: "IDENTITY" }, meshId }),
    createInspectionNodeEntry({ sourceGraphHash: HASH_A, nodeIndex: 1, transform: { kind: "IDENTITY" }, meshId }),
    createInspectionNodeEntry({ sourceGraphHash: HASH_A, nodeIndex: 2, transform: { kind: "IDENTITY" }, meshId: otherMeshId }),
  ];
  const instanced = findInstancedMeshNodeIds(nodes);
  assert.equal(instanced.size, 1);
  assert.equal(instanced.get(meshId.value)?.length, 2);
  assert.equal(instanced.has(otherMeshId.value), false);
});

// ---------------------------------------------------------------------------
// mesh-inventory.ts
// ---------------------------------------------------------------------------

void test("InspectionMeshEntry: a TRIANGLES primitive may carry triangleCount; a POINTS primitive may not", () => {
  const trianglePrimitive = createInspectionPrimitiveEntry({
    sourceGraphHash: HASH_A,
    meshIndex: 0,
    primitiveIndex: 0,
    mode: "TRIANGLES",
    indexed: true,
    vertexCount: declaredCount(3),
    triangleCount: declaredCount(1),
    attributes: [
      createInspectionAttributeEvidence({
        semantic: "POSITION",
        componentType: "FLOAT",
        accessorType: "VEC3",
        count: 3,
        normalized: false,
        sparse: false,
      }),
    ],
  });
  assert.equal(trianglePrimitive.triangleCount?.value, 1);

  assert.throws(
    () =>
      createInspectionPrimitiveEntry({
        sourceGraphHash: HASH_A,
        meshIndex: 0,
        primitiveIndex: 1,
        mode: "POINTS",
        indexed: false,
        vertexCount: declaredCount(3),
        triangleCount: declaredCount(1),
        attributes: [],
      }),
    TypeError,
  );
});

void test("InspectionMeshEntry: bounds require an explicit qualifier and source", () => {
  const bounds = createInspectionBoundsEvidence({
    min: [-1, -1, -1],
    max: [1, 1, 1],
    qualifier: "BIND_POSE",
    source: "DECLARED_ONLY",
  });
  const primitive = createInspectionPrimitiveEntry({
    sourceGraphHash: HASH_A,
    meshIndex: 0,
    primitiveIndex: 0,
    mode: "TRIANGLES",
    indexed: true,
    vertexCount: declaredCount(3),
    attributes: [],
    bounds,
  });
  assert.equal(primitive.bounds?.qualifier, "BIND_POSE");
});

void test("InspectionMeshEntry: requires at least one primitive", () => {
  assert.throws(() => createInspectionMeshEntry({ sourceGraphHash: HASH_A, meshIndex: 0, primitives: [] }), TypeError);
});

// ---------------------------------------------------------------------------
// material-inventory.ts
// ---------------------------------------------------------------------------

void test("InspectionMaterialTextureSlotEntry: derives semanticClass from asset-semantics, never leaves a DATA slot classified as COLOR", () => {
  const textureId = createInspectionStructuralLocator("texture", HASH_A, "0");
  const baseColorSlot = createInspectionMaterialTextureSlotEntry({ slot: "baseColor", textureId, texCoordSet: 0 });
  const normalSlot = createInspectionMaterialTextureSlotEntry({ slot: "normal", textureId, texCoordSet: 0 });
  const metallicRoughnessSlot = createInspectionMaterialTextureSlotEntry({
    slot: "metallicRoughness",
    textureId,
    texCoordSet: 0,
  });
  assert.equal(baseColorSlot.semanticClass, "COLOR");
  assert.equal(normalSlot.semanticClass, "DATA");
  assert.equal(metallicRoughnessSlot.semanticClass, "DATA");
});

void test("InspectionMaterialEntry: alphaCutoff is only permitted when alphaMode is MASK", () => {
  const material = createInspectionMaterialEntry({
    sourceGraphHash: HASH_A,
    materialIndex: 0,
    model: "PBR_METALLIC_ROUGHNESS",
    alphaMode: "MASK",
    alphaCutoff: 0.5,
    doubleSided: false,
  });
  assert.equal(material.alphaCutoff, 0.5);
  assert.throws(
    () =>
      createInspectionMaterialEntry({
        sourceGraphHash: HASH_A,
        materialIndex: 1,
        model: "PBR_METALLIC_ROUGHNESS",
        alphaMode: "OPAQUE",
        alphaCutoff: 0.5,
        doubleSided: false,
      }),
    TypeError,
  );
});

// ---------------------------------------------------------------------------
// texture-inventory.ts
// ---------------------------------------------------------------------------

void test("InspectionImageEntry: dimensions/hasAlpha are optional and confidence-tagged when present", () => {
  const withoutDimensions = createInspectionImageEntry({
    sourceGraphHash: HASH_A,
    imageIndex: 0,
    mimeType: { value: "image/png", confidence: "DECLARED_ONLY" },
    byteLength: measuredCount(1024),
  });
  assert.equal(withoutDimensions.dimensions, undefined);

  const withDimensions = createInspectionImageEntry({
    sourceGraphHash: HASH_A,
    imageIndex: 1,
    mimeType: { value: "image/png", confidence: "DECLARED_ONLY" },
    byteLength: measuredCount(1024),
    dimensions: { value: { width: 64, height: 64 }, confidence: "UNKNOWN_OR_UNSAFE" },
  });
  assert.equal(withDimensions.dimensions?.confidence, "UNKNOWN_OR_UNSAFE");
});

void test("InspectionTextureEntry: sampler/wrap fields are optional and validated when present", () => {
  const imageId = createInspectionStructuralLocator("image", HASH_A, "0");
  const texture = createInspectionTextureEntry({
    sourceGraphHash: HASH_A,
    textureIndex: 0,
    imageId,
    magFilter: "LINEAR",
    wrapS: "REPEAT",
    wrapT: "CLAMP_TO_EDGE",
  });
  assert.equal(texture.wrapS, "REPEAT");
  assert.throws(
    () =>
      createInspectionTextureEntry({
        sourceGraphHash: HASH_A,
        textureIndex: 1,
        magFilter: "BOGUS" as never,
      }),
    TypeError,
  );
});

// ---------------------------------------------------------------------------
// skin-inventory.ts
// ---------------------------------------------------------------------------

void test("InspectionSkinEntry: requires at least one joint node and validates skeletonRoot/skinned-mesh links", () => {
  const joint = createNodeStructuralLocator(HASH_A, 1);
  const root = createNodeStructuralLocator(HASH_A, 0);
  const skinnedMeshNode = createNodeStructuralLocator(HASH_A, 2);
  const skin = createInspectionSkinEntry({
    sourceGraphHash: HASH_A,
    skinIndex: 0,
    jointNodeIds: [joint],
    skeletonRootNodeId: root,
    hasInverseBindMatrices: true,
    skinnedMeshNodeIds: [skinnedMeshNode],
  });
  assert.equal(skin.jointNodeIds.length, 1);
  assert.equal(skin.hasInverseBindMatrices, true);
  assert.throws(
    () =>
      createInspectionSkinEntry({
        sourceGraphHash: HASH_A,
        skinIndex: 1,
        jointNodeIds: [],
        hasInverseBindMatrices: false,
      }),
    TypeError,
  );
});

// ---------------------------------------------------------------------------
// animation-inventory.ts
// ---------------------------------------------------------------------------

void test("InspectionAnimationClipEntry: multiple clips are normal, each independently carrying channels/samplers", () => {
  const targetNodeId = createNodeStructuralLocator(HASH_A, 0);
  const clipA = createInspectionAnimationClipEntry({
    sourceGraphHash: HASH_A,
    animationIndex: 0,
    channels: [createInspectionAnimationChannelEntry({ targetNodeId, targetPath: "translation", samplerIndex: 0 })],
    samplers: [
      createInspectionAnimationSamplerEntry({
        samplerIndex: 0,
        interpolation: "LINEAR",
        inputCount: 10,
        duration: declaredCount(2.5),
      }),
    ],
  });
  const clipB = createInspectionAnimationClipEntry({
    sourceGraphHash: HASH_A,
    animationIndex: 1,
    channels: [createInspectionAnimationChannelEntry({ targetNodeId, targetPath: "rotation", samplerIndex: 0 })],
    samplers: [
      createInspectionAnimationSamplerEntry({
        samplerIndex: 0,
        interpolation: "CUBICSPLINE",
        inputCount: 20,
        duration: declaredCount(1.2),
      }),
    ],
  });
  assert.notEqual(clipA.animationId.value, clipB.animationId.value);
});

void test("InspectionAnimationClipEntry: rejects a clip with no channels", () => {
  assert.throws(
    () =>
      createInspectionAnimationClipEntry({
        sourceGraphHash: HASH_A,
        animationIndex: 0,
        channels: [],
        samplers: [
          createInspectionAnimationSamplerEntry({
            samplerIndex: 0,
            interpolation: "LINEAR",
            inputCount: 1,
            duration: declaredCount(0),
          }),
        ],
      }),
    TypeError,
  );
});

// ---------------------------------------------------------------------------
// camera-light-inventory.ts
// ---------------------------------------------------------------------------

void test("InspectionCameraEntry / InspectionLightEntry: multiple node references are valid instancing evidence", () => {
  const nodeA = createNodeStructuralLocator(HASH_A, 0);
  const nodeB = createNodeStructuralLocator(HASH_A, 1);
  const camera = createInspectionCameraEntry({
    sourceGraphHash: HASH_A,
    cameraIndex: 0,
    type: "PERSPECTIVE",
    nodeIds: [nodeA, nodeB],
  });
  const light = createInspectionLightEntry({
    sourceGraphHash: HASH_A,
    lightIndex: 0,
    type: "DIRECTIONAL",
    nodeIds: [nodeA],
  });
  assert.equal(camera.nodeIds.length, 2);
  assert.equal(light.type, "DIRECTIONAL");
});

// ---------------------------------------------------------------------------
// validator-translation.ts
// ---------------------------------------------------------------------------

void test("translateValidatorReport: maps Khronos severities, preserves original code, folds Hint into info", () => {
  const rawReport = {
    issues: {
      truncated: false,
      messages: [
        { code: "ACCESSOR_MIN_MISMATCH", message: "min mismatch", severity: 0, pointer: "/accessors/0" },
        { code: "UNUSED_OBJECT", message: "unused", severity: 1, pointer: "/materials/0" },
        { code: "SOME_HINT", message: "a hint", severity: 3, pointer: "/nodes/0" },
      ],
    },
  };
  const diagnostics = translateValidatorReport(rawReport, { maxDiagnostics: 100 });
  assert.equal(diagnostics.length, 3);
  const bySeverity = new Map(diagnostics.map((d) => [d.diagnostic.code, d.diagnostic.severity]));
  assert.equal(bySeverity.get("GLTF_VALIDATOR:ACCESSOR_MIN_MISMATCH"), "error");
  assert.equal(bySeverity.get("GLTF_VALIDATOR:UNUSED_OBJECT"), "warning");
  assert.equal(bySeverity.get("GLTF_VALIDATOR:SOME_HINT"), "info");
});

void test("translateValidatorReport: caps output and appends an explicit truncation diagnostic", () => {
  const messages = Array.from({ length: 5 }, (_, i) => ({
    code: `CODE_${i}`,
    message: `message ${i}`,
    severity: 2,
  }));
  const diagnostics = translateValidatorReport({ issues: { truncated: false, messages } }, { maxDiagnostics: 2 });
  assert.equal(diagnostics.length, 3); // 2 capped + 1 truncation notice
  assert.equal(diagnostics[2]?.diagnostic.code, "GLTF_VALIDATOR:DIAGNOSTICS_TRUNCATED");
});

void test("translateValidatorReport: an unreadable raw report becomes a single error diagnostic, never throws", () => {
  const diagnostics = translateValidatorReport({ not: "a validator report" }, { maxDiagnostics: 10 });
  assert.equal(diagnostics.length, 1);
  assert.equal(diagnostics[0]?.diagnostic.severity, "error");
});

void test("translateValidatorReport: sorts diagnostics deterministically regardless of raw message order", () => {
  const forward = translateValidatorReport(
    { issues: { truncated: false, messages: [{ code: "B", message: "b", severity: 2 }, { code: "A", message: "a", severity: 2 }] } },
    { maxDiagnostics: 10 },
  );
  const reversed = translateValidatorReport(
    { issues: { truncated: false, messages: [{ code: "A", message: "a", severity: 2 }, { code: "B", message: "b", severity: 2 }] } },
    { maxDiagnostics: 10 },
  );
  assert.deepEqual(
    forward.map((d) => d.diagnostic.code),
    reversed.map((d) => d.diagnostic.code),
  );
});

// ---------------------------------------------------------------------------
// CORR1-D: bounded individual diagnostic message length
// ---------------------------------------------------------------------------

void test("createInspectionDiagnostic: a message at or under the cap is returned unchanged", () => {
  const exact = "x".repeat(INSPECTION_DIAGNOSTIC_MAX_MESSAGE_LENGTH);
  const diagnostic = createInspectionDiagnostic({
    severity: "info",
    code: "TEST_CODE",
    message: exact,
    source: "PREFLIGHT",
  });
  assert.equal(diagnostic.diagnostic.message, exact);
  assert.equal(diagnostic.diagnostic.message.length, INSPECTION_DIAGNOSTIC_MAX_MESSAGE_LENGTH);
});

void test("createInspectionDiagnostic: a message over the cap is truncated with an explicit, evidence-bearing marker, keeping both a prefix and a suffix", () => {
  // A realistic shape: unbounded hostile content in the MIDDLE, a short
  // load-bearing clause at the END -- exactly resource-graph.ts's own
  // `${role} ${index} ("${rawUri}") is blocked: ${reason}.` pattern, where
  // `rawUri` (e.g. an over-budget data: URI) can be arbitrarily large but
  // `reason` must survive truncation to remain useful evidence.
  const hostileMiddle = "y".repeat(INSPECTION_DIAGNOSTIC_MAX_MESSAGE_LENGTH * 3);
  const loadBearingSuffix = ") is blocked: exceeds the resource budget.";
  const hostile = `buffer 0 ("${hostileMiddle}"${loadBearingSuffix}`;
  const diagnostic = createInspectionDiagnostic({
    severity: "error",
    code: "TEST_CODE",
    message: hostile,
    source: "RESOURCE_GRAPH",
  });
  assert.ok(diagnostic.diagnostic.message.length <= INSPECTION_DIAGNOSTIC_MAX_MESSAGE_LENGTH);
  assert.ok(diagnostic.diagnostic.message.startsWith('buffer 0 ("y'));
  assert.ok(
    diagnostic.diagnostic.message.endsWith(loadBearingSuffix),
    "the short, informative suffix must survive truncation, not just the prefix",
  );
  assert.ok(diagnostic.diagnostic.message.includes(`truncated, ${String(hostile.length)} total characters`));
});

void test("createInspectionDiagnostic: truncation is deterministic for the same oversized input", () => {
  const hostile = "z".repeat(INSPECTION_DIAGNOSTIC_MAX_MESSAGE_LENGTH * 3);
  const first = createInspectionDiagnostic({ severity: "error", code: "A", message: hostile, source: "VALIDATOR" });
  const second = createInspectionDiagnostic({ severity: "error", code: "A", message: hostile, source: "VALIDATOR" });
  assert.equal(first.diagnostic.message, second.diagnostic.message);
});

void test("translateValidatorReport: an oversized raw validator message is bounded, never embedded verbatim, and its trailing pointer evidence survives", () => {
  const hostileMessage = "M".repeat(INSPECTION_DIAGNOSTIC_MAX_MESSAGE_LENGTH * 2);
  const diagnostics = translateValidatorReport(
    { issues: { truncated: false, messages: [{ code: "HOSTILE", message: hostileMessage, severity: 0, pointer: "/nodes/0" }] } },
    { maxDiagnostics: 10 },
  );
  const found = diagnostics.find((d) => d.diagnostic.code === "GLTF_VALIDATOR:HOSTILE");
  assert.ok(found);
  assert.ok(found.diagnostic.message.length < hostileMessage.length);
  assert.ok(found.diagnostic.message.length <= INSPECTION_DIAGNOSTIC_MAX_MESSAGE_LENGTH);
  assert.ok(found.diagnostic.message.includes("total characters"));
  // normalizeOneMessage appends "(at <pointer>)" as a trailing clause;
  // truncation must preserve it, not only the (hostile) message prefix.
  assert.ok(found.diagnostic.message.endsWith("(at /nodes/0)"));
});

// ---------------------------------------------------------------------------
// InspectionExtensionUsage / hasBlockingExtension (unchanged behavior)
// ---------------------------------------------------------------------------

void test("hasBlockingExtension: true when KHR_draco_mesh_compression is classified UNSUPPORTED_BLOCKING (RSP-5 dependency-admission decision: no decoder admitted)", () => {
  const usage = createInspectionExtensionUsage([
    createInspectionExtensionEntry({
      extensionName: "KHR_draco_mesh_compression",
      required: true,
      supportClass: "UNSUPPORTED_BLOCKING",
    }),
  ]);
  assert.equal(hasBlockingExtension(usage), true);
  assert.equal(isInspectionExtensionUsage(usage), true);
});

// ---------------------------------------------------------------------------
// InspectionResult (full aggregate assembly)
// ---------------------------------------------------------------------------

function buildSampleResult() {
  const meshId = createMeshStructuralLocator(HASH_A, 0);
  const materialId = createInspectionStructuralLocator("material", HASH_A, "0");
  const textureId = createInspectionStructuralLocator("texture", HASH_A, "0");
  const imageId = createInspectionStructuralLocator("image", HASH_A, "0");

  const primitive = createInspectionPrimitiveEntry({
    sourceGraphHash: HASH_A,
    meshIndex: 0,
    primitiveIndex: 0,
    mode: "TRIANGLES",
    indexed: true,
    vertexCount: declaredCount(3),
    triangleCount: declaredCount(1),
    attributes: [
      createInspectionAttributeEvidence({
        semantic: "POSITION",
        componentType: "FLOAT",
        accessorType: "VEC3",
        count: 3,
        normalized: false,
        sparse: false,
      }),
    ],
    materialId,
  });
  const mesh = createInspectionMeshEntry({ sourceGraphHash: HASH_A, meshIndex: 0, primitives: [primitive] });

  const material = createInspectionMaterialEntry({
    sourceGraphHash: HASH_A,
    materialIndex: 0,
    model: "PBR_METALLIC_ROUGHNESS",
    alphaMode: "OPAQUE",
    doubleSided: false,
    textureSlots: [createInspectionMaterialTextureSlotEntry({ slot: "baseColor", textureId, texCoordSet: 0 })],
  });

  const image = createInspectionImageEntry({
    sourceGraphHash: HASH_A,
    imageIndex: 0,
    mimeType: { value: "image/png", confidence: "DECLARED_ONLY" },
    byteLength: measuredCount(1024),
  });
  const texture = createInspectionTextureEntry({ sourceGraphHash: HASH_A, textureIndex: 0, imageId: image.imageId });
  assert.equal(texture.imageId?.value, imageId.value);
  assert.equal(image.imageId.value, imageId.value);

  const node = createInspectionNodeEntry({
    sourceGraphHash: HASH_A,
    nodeIndex: 0,
    transform: { kind: "IDENTITY" },
    meshId: mesh.meshId,
  });
  assert.equal(mesh.meshId.value, meshId.value);
  const scene = createInspectionSceneEntry({ sceneIndex: 0, rootNodeIds: [node.nodeId] });
  const sceneGraph = createInspectionSceneGraph({ defaultSceneIndex: 0, scenes: [scene], nodes: [node] });

  return createInspectionResult({
    semanticNormalizationVersion: "asset-semantics-v1",
    sourceGraphHash: HASH_A,
    containerEvidence: createInspectionContainerEvidence({
      detectedFormat: "GLB",
      formatVersion: { value: "2.0", confidence: "HEADER_DERIVED" },
      extensionMismatch: false,
    }),
    resources: [
      createInspectionResourceSummary({ role: "BUFFER", resourceIndex: 0, status: "RESOLVED", byteLength: 1024 }),
      createInspectionResourceSummary({
        role: "IMAGE",
        resourceIndex: 0,
        status: "RESOLVED",
        byteLength: 1024,
        mimeType: "image/png",
      }),
    ],
    sceneGraph,
    meshes: [mesh],
    materials: [material],
    textures: [texture],
    images: [image],
    extensionUsage: createInspectionExtensionUsage([]),
    preservationCoverage: createInspectionPreservationCoverage(fullPreservationCoverage()),
    resourceBudget: sampleBudget(),
    structuralInspectionComplete: true,
  });
}

void test("InspectionResult: assembles a full mesh/material/texture/image/scene-graph result, freezes it, and stamps every version tag", () => {
  const result = buildSampleResult();
  assert.equal(result.contractVersion, INSPECTION_CONTRACT_VERSION);
  assert.equal(result.sourceGraphHash, HASH_A);
  assert.equal(result.meshes.length, 1);
  assert.equal(result.meshes[0]?.primitives[0]?.materialId?.value, result.materials[0]?.materialId.value);
  assert.ok(Object.isFrozen(result));
  assert.equal(isInspectionResult(result), true);
  assert.equal(inspectionResultHasBlockingExtension(result), false);
});

void test("InspectionResult: identical inputs produce identical content IDs (determinism, RSP-5 prompt §28)", () => {
  const resultA = buildSampleResult();
  const resultB = buildSampleResult();
  assert.equal(resultA.meshes[0]?.meshId.value, resultB.meshes[0]?.meshId.value);
  assert.equal(resultA.sceneGraph.nodes[0]?.nodeId.value, resultB.sceneGraph.nodes[0]?.nodeId.value);
});

void test("InspectionResult: round-trips through JSON as plain data (no hidden runtime state)", () => {
  const result = buildSampleResult();
  const roundTripped: unknown = JSON.parse(JSON.stringify(result));
  assert.equal(isInspectionResult(roundTripped), true);
});

void test("InspectionResult: rejects a malformed sceneGraph", () => {
  const base = buildSampleResult();
  assert.throws(
    () =>
      createInspectionResult({
        semanticNormalizationVersion: base.semanticNormalizationVersion,
        sourceGraphHash: base.sourceGraphHash,
        containerEvidence: base.containerEvidence,
        resources: [],
        sceneGraph: { scenes: [], nodes: "not-an-array" } as never,
        extensionUsage: createInspectionExtensionUsage([]),
        preservationCoverage: createInspectionPreservationCoverage(fullPreservationCoverage()),
        resourceBudget: sampleBudget(),
        structuralInspectionComplete: true,
      }),
    TypeError,
  );
});

void test("InspectionResult: inspectionResultHasBlockingExtension reflects a blocking extension", () => {
  const base = buildSampleResult();
  const result = createInspectionResult({
    semanticNormalizationVersion: base.semanticNormalizationVersion,
    sourceGraphHash: base.sourceGraphHash,
    containerEvidence: base.containerEvidence,
    resources: base.resources,
    sceneGraph: base.sceneGraph,
    extensionUsage: createInspectionExtensionUsage([
      createInspectionExtensionEntry({
        extensionName: "KHR_texture_basisu",
        required: true,
        supportClass: "UNSUPPORTED_BLOCKING",
      }),
    ]),
    preservationCoverage: createInspectionPreservationCoverage(fullPreservationCoverage()),
    resourceBudget: sampleBudget(),
    structuralInspectionComplete: true,
    diagnostics: [
      createInspectionDiagnostic({
        severity: "error",
        code: "RSP5-INTAKE-002",
        message: "KHR_texture_basisu is not supported: no decoder is admitted.",
        source: "RESOURCE_GRAPH",
      }),
    ],
  });
  assert.equal(inspectionResultHasBlockingExtension(result), true);
  assert.equal(result.diagnostics.length, 1);
});

void test("InspectionResult: an empty semanticNormalizationVersion is rejected", () => {
  const base = buildSampleResult();
  assert.throws(
    () =>
      createInspectionResult({
        semanticNormalizationVersion: "" as never,
        sourceGraphHash: base.sourceGraphHash,
        containerEvidence: base.containerEvidence,
        resources: [],
        sceneGraph: base.sceneGraph,
        extensionUsage: createInspectionExtensionUsage([]),
        preservationCoverage: createInspectionPreservationCoverage(fullPreservationCoverage()),
        resourceBudget: sampleBudget(),
        structuralInspectionComplete: true,
      }),
    TypeError,
  );
});

// Sanity checks that the older, still-valid exports (extension-usage /
void test("CORR2: diagnostic caps never hide blocking validator evidence", () => {
  for (const maxDiagnostics of [0, 1]) {
    const diagnostics = translateValidatorReport({ issues: { numErrors: 1, messages: [
      { code: "AAA_WARNING", severity: 1, message: "warning" },
      { code: "ZZZ_ERROR", severity: 0, message: "error beyond display cap" },
    ] } }, { maxDiagnostics });
    assert.ok(diagnostics.some((entry) => entry.diagnostic.severity === "error"));
  }
  for (const issues of [{ messages: [], truncated: true }, { messages: [], numErrors: 1 }, { messages: [null] }]) {
    assert.ok(translateValidatorReport({ issues }, { maxDiagnostics: 0 }).some((entry) => entry.diagnostic.severity === "error"));
  }
});

void test("CORR2: aggregate texture references cannot dangle, duplicate, or target another graph", () => {
  const base = buildSampleResult();
  for (const replacement of [
    { images: [] },
    { textures: [] },
    { images: [...base.images, ...base.images] },
    { textures: [...base.textures, ...base.textures] },
    { images: [{ ...base.images[0], imageId: createInspectionStructuralLocator("image", HASH_B, "0") }] },
  ]) {
    const invalid = { ...base, ...replacement };
    assert.equal(isInspectionResult(invalid), false);
    assert.throws(() => createInspectionResult(invalid as never), TypeError);
  }
});

void test("CORR2: aggregate result owns and deeply freezes worker-cloned input", () => {
  const cloned = structuredClone(buildSampleResult());
  const input = { ...cloned, images: [...cloned.images] };
  const result = createInspectionResult(input);
  assert.ok(Object.isFrozen(result.sceneGraph.nodes[0]));
  assert.ok(Object.isFrozen(result.materials[0]?.textureSlots));
  assert.ok(Object.isFrozen(result.images[0]?.mimeType));
  input.images.splice(0);
  assert.equal(result.images.length, 1);
});

// Sanity checks that the older, still-valid exports (extension-usage /
// preservation-coverage) keep working unmodified inside the redesigned
// result.
void test("InspectionPreservationCoverage: full coverage record still validates against all 15 governed features", () => {
  const coverage = createInspectionPreservationCoverage(fullPreservationCoverage({ positions: true, vertexColors: true }));
  assert.equal(coverage.positions, true);
  assert.equal(Object.keys(coverage).length, PRESERVATION_FEATURES.length);
  assert.equal(isInspectionPreservationCoverage(coverage), true);
});
