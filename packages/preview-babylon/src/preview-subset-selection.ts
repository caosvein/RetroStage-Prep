/**
 * RSP-5 FINAL CORRECTION (owner prompt `RSP5_FINAL_CORRECTION_PROMPT.md`)
 * §4/§7/§8/§10: separates SOURCE/CONTAINER inspection admission
 * (`packages/intake`, unconditional for a structurally valid, supported
 * source) from LIVE-VIEWPORT preview-budget admission
 * (`./preview-resource-budget.ts`'s `checkPreviewResourceBudget`) at the
 * SUBSET level -- a source whose WHOLE aggregate exceeds the live
 * preview's `DEFAULT_PREVIEW_RESOURCE_BUDGET` must remain inspectable,
 * and the creator must be able to select fewer than "the whole source"
 * logical contents and have THAT smaller set's own cost checked (and, if
 * it fits, rendered) -- without ever raising the existing 2,000,000-
 * triangle live-preview limit itself (§5.1: "Do not raise the existing
 * 2,000,000-triangle live-preview limit").
 *
 * WHY THIS OPERATES ON `InspectionResult` ALONE, NEVER ON A LOADED
 * BABYLON SCENE: `./preview-selection.ts`'s own `buildPreviewContentIndex`
 * (and everything built on top of it -- picking, "Frame selected", "Frame
 * users") requires an already-`LOADED` `ISceneLoaderAsyncResult`, i.e.
 * Babylon must have ALREADY constructed live Mesh/Material/Texture
 * objects for the content being indexed. For a source whose WHOLE
 * aggregate is over budget, `./preview-admission.ts`'s
 * `loadSourceForPreview` correctly REFUSES to ever call
 * `ImportMeshAsync` at all (its own resource-budget check runs before any
 * loader call) -- so there is no loaded scene, and no
 * `PreviewContentIndex`, for the creator to select FROM. This module
 * fills exactly that gap: a real, structurally-accurate, node-by-node
 * inventory (locator, name, own triangle/vertex counts) and a real,
 * conservative budget verdict for any candidate subset -- both computed
 * entirely from data `packages/intake` already produced during ordinary
 * structural inspection, with ZERO Babylon involvement and ZERO extra
 * I/O -- BEFORE any decision is made about whether to attempt an actual
 * (bounded, subset-only) Babylon load at all.
 *
 * WHY SELECTION IS KEYED BY NODE LOCATOR, NEVER BY NODE `name` OR MESH
 * ASSET: confirmed directly against the real ~87 MB / 2,761,097-triangle
 * acceptance-target source this correction targets (RSP5_FINAL_CORRECTION_
 * PROMPT.md §11) -- it declares 20 meshes across 20 mesh-bearing nodes,
 * ZERO of which are actually instanced (no glTF mesh index is referenced
 * by more than one node), yet SIX of those DISTINCT nodes (each with its
 * own distinct mesh, distinct geometry) share the exact literal node name
 * `"Pipe01_pipe01_0"` -- a real exporter quirk, not a hypothetical edge
 * case. A name-keyed selection mechanism (e.g. Babylon's own
 * `ImportMeshAsync(meshesNames, ...)`, confirmed directly against the
 * installed `@babylonjs/loaders@9.26.2` glTFLoader.pure.js's own
 * `importMeshAsync`: it builds a FLAT `{ [nodeName]: nodeIndex }` map from
 * `gltf.nodes[].name`, so a duplicate name silently keeps only the LAST
 * node with that name) would silently resolve a "select Pipe01_pipe01_0"
 * request to exactly ONE of those six real, distinct meshes and silently
 * drop the other five -- precisely the "must not silently merge unrelated
 * nodes solely because they share a mesh or material" failure §9
 * forbids, extended to sharing a NAME. This module -- and every other
 * RSP-5 FINAL CORRECTION module built on top of it -- therefore always
 * addresses one logical preview content item by its `InspectionStructuralLocator`
 * node value (already unique per node index, never by its own possibly-
 * duplicated `name`, which is carried here purely for display).
 *
 * INSTANCE ACCOUNTING (§9/§10): cost is summed PER SELECTED NODE, never
 * per distinct mesh asset -- a mesh referenced by three different
 * selected nodes would be rendered as three separate instances (one real
 * Babylon `Mesh` plus two `InstancedMesh`, per `./preview-selection.ts`'s
 * own top doc comment), each costing real GPU/rasterization work, so this
 * module counts it three times for `triangleCount`/`vertexCount`/
 * `meshCount` -- the conservative "no double/under-counting" §10
 * requires. `materialCount`/`textureCount` are deduplicated instead (a
 * shared material/texture binds/compiles once no matter how many selected
 * instances use it, and duplicating it would only make an eligible
 * selection look falsely MORE expensive, never less -- the safe direction
 * to be wrong in is the other one).
 *
 * FAIL-CLOSED ON UNKNOWN COST, EXTENDED TO THE SUBSET CASE: exactly
 * `./preview-resource-budget.ts`'s own doctrine ("fail closed on unknown
 * cost... an unknown value is a refusal, not a value that happens not to
 * exceed a numeric threshold"), applied per selected node: any selected
 * node whose mesh carries so much as one `UNKNOWN_OR_UNSAFE`-tagged
 * triangle/vertex primitive count taints the WHOLE subset's corresponding
 * dimension `UNKNOWN_OR_UNSAFE`, never silently averaged away or ignored.
 *
 * `aggregateTexturePixelCount`/`estimatedPreviewWorkingSetBytes` have no
 * per-mesh/per-material breakdown anywhere in `InspectionResult` today
 * (both are WHOLE-SOURCE-only fields on `InspectionResourceBudgetEstimate`,
 * `@retrostage-prep/inspection`'s own `resource-budget.ts`) -- this module
 * conservatively reports `VALIDATED` zero for a subset that references
 * zero distinct textures, and `UNKNOWN_OR_UNSAFE` otherwise (fails closed
 * rather than inventing an unproven per-texture pixel split this
 * correction has no real evidence for). This is a real, honestly-disclosed
 * product limitation, not a hidden correctness gap: it can only make an
 * otherwise-eligible textured subset selection look MORE expensive than
 * it truly is, never less -- see this file's own doc comment on the
 * `SubsetInventoryNodeEntry`/`computeSubsetResourceBudgetEstimate` split
 * below for how a future correction could narrow it with real per-texture
 * evidence, without changing this module's public shape.
 */

import {
  createConfidenceTaggedCount,
  createConfidenceTaggedNonNegativeNumber,
  createInspectionResourceBudgetEstimate,
  type ConfidenceTagged,
  type EvidenceConfidence,
  type InspectionMeshEntry,
  type InspectionResourceBudgetEstimate,
  type InspectionResult,
} from "@retrostage-prep/inspection";
import {
  checkPreviewResourceBudget,
  DEFAULT_PREVIEW_RESOURCE_BUDGET,
  type PreviewBudgetCheckResult,
  type PreviewResourceBudget,
} from "./preview-resource-budget.ts";

/**
 * One selectable inventory row for a source whose WHOLE-SOURCE preview
 * may be over budget (or for ordinary browsing of any admitted source) --
 * built entirely from already-assembled `InspectionResult` data, never
 * from a loaded Babylon scene. Identity is always {@link nodeLocatorValue}
 * (see this file's own top doc comment for why -- never `name`, which may
 * be absent or duplicated across genuinely distinct rows).
 */
export interface SubsetInventoryNodeEntry {
  readonly nodeLocatorValue: string;
  /**
   * RSP-5 FINAL CORRECTION ("Tier 2" wiring): the raw, 0-based glTF node
   * array index this row's `nodeLocatorValue` was built from -- i.e.
   * `Number(node.nodeId.locator)` (never re-derived from this array's
   * own position; see `content-identity.ts`'s own `InspectionStructuralLocator.locator`
   * doc comment and `packages/intake/src/preview-subset-prune.ts`'s own
   * "`root.listNodes()[i]` is node index `i`" invariant). This is
   * EXACTLY the index `@retrostage-prep/intake`'s
   * `pruneDocumentToSelectedNodes`/`PreviewSubsetPruneCoordinator.submit`
   * expect in their own `selectedNodeIndices: readonly number[]` -- the
   * one, authoritative bridge from this Babylon-free inventory row to
   * the real Tier 2 pruning request, never a second, independently
   * guessed index.
   */
  readonly nodeIndex: number;
  readonly name?: string;
  readonly meshLocatorValue: string;
  readonly meshName?: string;
  readonly triangleCount: number;
  readonly triangleCountConfidence: EvidenceConfidence;
  readonly vertexCount: number;
  readonly vertexCountConfidence: EvidenceConfidence;
}

const CONFIDENCE_TRUST_RANK: Readonly<Record<"DECLARED_ONLY" | "HEADER_DERIVED" | "VALIDATED", number>> = {
  DECLARED_ONLY: 0,
  HEADER_DERIVED: 1,
  VALIDATED: 2,
};

/** Combines two confidence tags conservatively: `UNKNOWN_OR_UNSAFE` is contagious (either input being unsafe makes the result unsafe), otherwise the WEAKER of the two trusted levels wins -- never silently upgraded by averaging with a stronger one. */
function combineConfidence(current: EvidenceConfidence, next: EvidenceConfidence): EvidenceConfidence {
  if (current === "UNKNOWN_OR_UNSAFE" || next === "UNKNOWN_OR_UNSAFE") {
    return "UNKNOWN_OR_UNSAFE";
  }
  return CONFIDENCE_TRUST_RANK[next] < CONFIDENCE_TRUST_RANK[current] ? next : current;
}

interface MeshPrimitiveTotals {
  readonly triangle: ConfidenceTagged<number>;
  readonly vertex: ConfidenceTagged<number>;
  readonly materialLocatorValues: ReadonlySet<string>;
}

/**
 * Sums one mesh's own primitives. A primitive with no `triangleCount` at
 * all (a POINTS/LINES-family primitive -- see `mesh-inventory.ts`'s own
 * `isTriangleFamilyPrimitiveMode` gate) genuinely draws zero triangles;
 * that is a mode FACT, not a confidence gap, so it contributes `0` without
 * touching `triangleConfidence`. `vertexCount` is mandatory on every
 * primitive and always folded in.
 */
function sumMeshPrimitives(mesh: InspectionMeshEntry): MeshPrimitiveTotals {
  let triangleValue = 0;
  let triangleConfidence: EvidenceConfidence = "VALIDATED";
  let vertexValue = 0;
  let vertexConfidence: EvidenceConfidence = "VALIDATED";
  const materialLocatorValues = new Set<string>();
  for (const primitive of mesh.primitives) {
    vertexValue += primitive.vertexCount.value;
    vertexConfidence = combineConfidence(vertexConfidence, primitive.vertexCount.confidence);
    if (primitive.triangleCount !== undefined) {
      triangleValue += primitive.triangleCount.value;
      triangleConfidence = combineConfidence(triangleConfidence, primitive.triangleCount.confidence);
    }
    if (primitive.materialId !== undefined) {
      materialLocatorValues.add(primitive.materialId.value);
    }
  }
  return {
    triangle: { value: triangleValue, confidence: triangleConfidence },
    vertex: { value: vertexValue, confidence: vertexConfidence },
    materialLocatorValues,
  };
}

/**
 * Builds one inventory row per mesh-bearing node (a node with no
 * `meshId` -- a pure group/transform parent -- is never itself
 * selectable preview content and is omitted). RSP-5 FINAL CORRECTION
 * §8's "select a mesh/logical item from the inventory" is satisfied at
 * NODE granularity, not mesh-asset granularity: two different nodes
 * sharing one glTF mesh asset (a genuinely instanced case) OR merely
 * sharing the same declared node `name` (see this file's own top doc
 * comment) both always appear as two separate, independently selectable
 * rows.
 */
export function buildSubsetInventory(inspectionResult: InspectionResult): readonly SubsetInventoryNodeEntry[] {
  const meshByLocatorValue = new Map(inspectionResult.meshes.map((mesh) => [mesh.meshId.value, mesh] as const));
  const rows: SubsetInventoryNodeEntry[] = [];
  for (const node of inspectionResult.sceneGraph.nodes) {
    if (node.meshId === undefined) {
      continue;
    }
    const mesh = meshByLocatorValue.get(node.meshId.value);
    // A dangling meshId should never occur for a well-formed
    // InspectionResult (every node.meshId is produced from the same
    // assembly pass that produced `meshes`), but this is never assumed:
    // an unresolvable reference is reported with UNKNOWN_OR_UNSAFE cost
    // rather than silently treated as zero-cost or skipped from the
    // inventory entirely.
    const totals: MeshPrimitiveTotals = mesh
      ? sumMeshPrimitives(mesh)
      : {
          triangle: { value: 0, confidence: "UNKNOWN_OR_UNSAFE" },
          vertex: { value: 0, confidence: "UNKNOWN_OR_UNSAFE" },
          materialLocatorValues: new Set(),
        };
    rows.push({
      nodeLocatorValue: node.nodeId.value,
      nodeIndex: Number(node.nodeId.locator),
      ...(node.name !== undefined ? { name: node.name } : {}),
      meshLocatorValue: node.meshId.value,
      ...(mesh?.name !== undefined ? { meshName: mesh.name } : {}),
      triangleCount: totals.triangle.value,
      triangleCountConfidence: totals.triangle.confidence,
      vertexCount: totals.vertex.value,
      vertexCountConfidence: totals.vertex.confidence,
    });
  }
  return rows;
}

function taggedCount(value: number, confidence: EvidenceConfidence): ConfidenceTagged<number> {
  return createConfidenceTaggedCount({ value, confidence });
}
function taggedNonNegative(value: number, confidence: EvidenceConfidence): ConfidenceTagged<number> {
  return createConfidenceTaggedNonNegativeNumber({ value, confidence });
}

/** Dimensions this module never has real per-subset evidence for; always reported `UNKNOWN_OR_UNSAFE` at `0` -- shape-valid, never sampled by `checkPreviewResourceBudget` (whose own `DEFAULT_PREVIEW_RESOURCE_BUDGET` has no limit for any of these), and never presented to a creator as a real number. */
function unknownCount(): ConfidenceTagged<number> {
  return taggedCount(0, "UNKNOWN_OR_UNSAFE");
}

/**
 * Computes a subset's own `InspectionResourceBudgetEstimate` -- shaped
 * exactly like a whole-source one so it can be checked through the SAME,
 * unmodified `checkPreviewResourceBudget` (see {@link checkSubsetPreviewResourceBudget}
 * below) -- from `selectedNodeLocatorValues` (node `InspectionStructuralLocator.value`
 * strings; see this file's own top doc comment for why NODE, never mesh
 * asset or name).
 */
export function computeSubsetResourceBudgetEstimate(
  inspectionResult: InspectionResult,
  selectedNodeLocatorValues: ReadonlySet<string>,
): InspectionResourceBudgetEstimate {
  const meshByLocatorValue = new Map(inspectionResult.meshes.map((mesh) => [mesh.meshId.value, mesh] as const));
  const textureLocatorValuesByMaterial = new Map(
    inspectionResult.materials.map(
      (material) => [material.materialId.value, new Set(material.textureSlots.map((slot) => slot.textureId.value))] as const,
    ),
  );

  let triangleValue = 0;
  let triangleConfidence: EvidenceConfidence = "VALIDATED";
  let vertexValue = 0;
  let vertexConfidence: EvidenceConfidence = "VALIDATED";
  let selectedContentNodeCount = 0;
  const materialLocatorValues = new Set<string>();
  const textureLocatorValues = new Set<string>();

  for (const node of inspectionResult.sceneGraph.nodes) {
    if (node.meshId === undefined || !selectedNodeLocatorValues.has(node.nodeId.value)) {
      continue;
    }
    const mesh = meshByLocatorValue.get(node.meshId.value);
    selectedContentNodeCount += 1;
    if (!mesh) {
      triangleConfidence = "UNKNOWN_OR_UNSAFE";
      vertexConfidence = "UNKNOWN_OR_UNSAFE";
      continue;
    }
    const totals = sumMeshPrimitives(mesh);
    triangleValue += totals.triangle.value;
    triangleConfidence = combineConfidence(triangleConfidence, totals.triangle.confidence);
    vertexValue += totals.vertex.value;
    vertexConfidence = combineConfidence(vertexConfidence, totals.vertex.confidence);
    for (const materialLocatorValue of totals.materialLocatorValues) {
      materialLocatorValues.add(materialLocatorValue);
      for (const textureLocatorValue of textureLocatorValuesByMaterial.get(materialLocatorValue) ?? []) {
        textureLocatorValues.add(textureLocatorValue);
      }
    }
  }

  // See this file's own top doc comment's last paragraph: no per-subset
  // texture-pixel/working-set evidence exists yet, so a subset that
  // touches any texture at all fails those two dimensions closed rather
  // than guessing.
  const textureCostConfidence: EvidenceConfidence = textureLocatorValues.size === 0 ? "VALIDATED" : "UNKNOWN_OR_UNSAFE";

  return createInspectionResourceBudgetEstimate({
    bytes: {
      rootContainerBytes: unknownCount(),
      rootJsonBytes: unknownCount(),
      totalResolvedSourceBytes: unknownCount(),
      dataUriBytes: unknownCount(),
    },
    counts: {
      resolvedResourceCount: unknownCount(),
      // "Content-bearing node instances" -- see this file's own top doc
      // comment's "INSTANCE ACCOUNTING" section for why this intentionally
      // counts selected NODE instances, not distinct mesh/node assets.
      nodeCount: taggedCount(selectedContentNodeCount, "VALIDATED"),
      meshCount: taggedCount(selectedContentNodeCount, "VALIDATED"),
      primitiveCount: unknownCount(),
      accessorCount: unknownCount(),
      materialCount: taggedCount(materialLocatorValues.size, "VALIDATED"),
      textureCount: taggedCount(textureLocatorValues.size, "VALIDATED"),
      imageCount: unknownCount(),
      animationCount: unknownCount(),
      animationChannelCount: unknownCount(),
      animationSamplerCount: unknownCount(),
      skinCount: unknownCount(),
      jointCount: unknownCount(),
      morphTargetCount: unknownCount(),
    },
    geometry: {
      vertexCount: taggedCount(vertexValue, vertexConfidence),
      triangleCount: taggedCount(triangleValue, triangleConfidence),
    },
    textureCost: {
      aggregateTexturePixelCount: taggedCount(0, textureCostConfidence),
    },
    workingSet: {
      estimatedInspectionWorkingSetBytes: taggedNonNegative(0, "UNKNOWN_OR_UNSAFE"),
      estimatedPreviewWorkingSetBytes: taggedNonNegative(0, textureCostConfidence),
    },
  });
}

/**
 * Convenience: {@link computeSubsetResourceBudgetEstimate} immediately
 * checked through the SAME `checkPreviewResourceBudget` (and therefore the
 * SAME, unraised `DEFAULT_PREVIEW_RESOURCE_BUDGET`) that gates a
 * whole-source `loadSourceForPreview` call -- one budget policy, checked
 * at whichever granularity (whole source or creator-selected subset) is
 * actually about to be rendered, per RSP-5 FINAL CORRECTION §10 ("The
 * live viewport budget decision should be based on the set about to be
 * rendered").
 */
export function checkSubsetPreviewResourceBudget(
  inspectionResult: InspectionResult,
  selectedNodeLocatorValues: ReadonlySet<string>,
  budget: PreviewResourceBudget = DEFAULT_PREVIEW_RESOURCE_BUDGET,
): PreviewBudgetCheckResult {
  return checkPreviewResourceBudget(computeSubsetResourceBudgetEstimate(inspectionResult, selectedNodeLocatorValues), budget);
}
