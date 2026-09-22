import { NullEngine } from "@babylonjs/core";
import {
  createInspectionContainerEvidence,
  createInspectionExtensionUsage,
  createInspectionPreservationCoverage,
  createInspectionResourceBudgetEstimate,
  createInspectionResult,
  createInspectionSceneGraph,
} from "@retrostage-prep/inspection";
import { PRESERVATION_FEATURES } from "@retrostage-prep/asset-semantics";
import { createPreviewSceneFromEngine } from "./src/preview-scene.ts";
import { loadSourceForPreview } from "./src/preview-admission.ts";

function measured(value: number) {
  return { value, confidence: "VALIDATED" as const };
}
function fullPreservationCoverage() {
  const coverage: Record<string, boolean> = {};
  for (const feature of PRESERVATION_FEATURES) coverage[feature] = false;
  return coverage as Record<(typeof PRESERVATION_FEATURES)[number], boolean>;
}

const inspectionResult = createInspectionResult({
  semanticNormalizationVersion: "asset-semantics-v1",
  sourceGraphHash: "a".repeat(64),
  containerEvidence: createInspectionContainerEvidence({
    detectedFormat: "GLB",
    formatVersion: { value: "2.0", confidence: "HEADER_DERIVED" },
    extensionMismatch: false,
  }),
  resources: [],
  sceneGraph: createInspectionSceneGraph({ scenes: [], nodes: [] }),
  extensionUsage: createInspectionExtensionUsage([]),
  preservationCoverage: createInspectionPreservationCoverage(fullPreservationCoverage()),
  resourceBudget: createInspectionResourceBudgetEstimate({
    bytes: {
      rootContainerBytes: measured(64),
      rootJsonBytes: measured(64),
      totalResolvedSourceBytes: measured(64),
      dataUriBytes: measured(0),
    },
    counts: {
      resolvedResourceCount: measured(0), nodeCount: measured(0), meshCount: measured(0),
      primitiveCount: measured(0), accessorCount: measured(0), materialCount: measured(0),
      textureCount: measured(0), imageCount: measured(0), animationCount: measured(0),
      animationChannelCount: measured(0), animationSamplerCount: measured(0), skinCount: measured(0),
      jointCount: measured(0), morphTargetCount: measured(0),
    },
    geometry: { vertexCount: measured(0), triangleCount: measured(0) },
    textureCost: { aggregateTexturePixelCount: measured(0) },
    workingSet: { estimatedInspectionWorkingSetBytes: measured(65536), estimatedPreviewWorkingSetBytes: measured(65536) },
  }),
  structuralInspectionComplete: true,
});

function buildMinimalGlb(json: object): Uint8Array {
  const jsonBytes = new TextEncoder().encode(JSON.stringify(json));
  const paddedLength = Math.ceil(jsonBytes.length / 4) * 4;
  const jsonChunkData = new Uint8Array(paddedLength);
  jsonChunkData.set(jsonBytes);
  jsonChunkData.fill(0x20, jsonBytes.length);
  const totalLength = 12 + 8 + jsonChunkData.length;
  const glb = new Uint8Array(totalLength);
  const view = new DataView(glb.buffer);
  view.setUint32(0, 0x46546c67, true);
  view.setUint32(4, 2, true);
  view.setUint32(8, totalLength, true);
  view.setUint32(12, jsonChunkData.length, true);
  view.setUint32(16, 0x4e4f534a, true);
  glb.set(jsonChunkData, 20);
  return glb;
}

const EMPTY_SCENE_GLB = buildMinimalGlb({ asset: { version: "2.0" }, scene: 0, scenes: [{ nodes: [] }] });

const engine = new NullEngine();
const handle = createPreviewSceneFromEngine(engine);
try {
  const result = await loadSourceForPreview(
    handle,
    { primaryBytes: EMPTY_SCENE_GLB, primaryFileName: "scene.glb", resolvedResources: new Map() },
    inspectionResult,
  );
  console.log("RESULT:", JSON.stringify(result, (_k, v) => (v instanceof Error ? { message: v.message, stack: v.stack } : v), 2));
} catch (error) {
  console.log("THREW:", error);
} finally {
  handle.dispose();
}
