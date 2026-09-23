/**
 * RSP-6A prompt §8/§26: builds `GeometryAnalysisInput[]` (Level-1,
 * structural-only -- no raw buffers) from an already-assembled
 * `@retrostage-prep/inspection` `InspectionResult`, resolving each mesh
 * resource's occurrences from the scene graph so a mesh instanced under
 * multiple nodes (e.g. one mirrored) produces one `GeometryAnalysisInput`
 * per primitive with one `GeometryOccurrenceTransform` per referencing
 * node -- never collapsed into a single answer (prompt §26).
 *
 * Deliberately does NOT attach raw glTF accessor buffers
 * (`GeometryAnalysisInput.geometry`): those are parsed and discarded
 * entirely inside `packages/intake`'s worker-thread-only
 * `gltf-transform-worker.ts` and never retained in `InspectionResult`
 * (RSP-6A architecture doc §"Deferred buffer wiring" explains this
 * boundary and its scoped follow-up). Everything this adapter builds is
 * Level-1 structural evidence: classification, transform diagnostics
 * (identity/mirrored/non-uniform-scale/singular), declared-bounds
 * evidence, and attribute-presence evidence are all fully available from
 * `InspectionResult` alone; the deeper triangle-scan-backed orientation/
 * normal-validity checks correctly report `UNAVAILABLE` until a future
 * caller supplies `geometry` directly (see `GeometryAnalysisInput`'s own
 * doc comment).
 *
 * `ContentSelectionIdentity` is NOT computed here -- this package must
 * not depend on `@retrostage-prep/intake`/`translation-core` (RSP-6A
 * addendum A: no second selection-identity computation). A caller that
 * has already computed `ContentSelectionIdentity` values (e.g. via
 * `packages/intake`'s `computeInspectionContentSelectionIdentities`) may
 * pass them in via `contentSelectionIdentityValues`.
 */
import type {
  InspectionMeshEntry,
  InspectionNodeEntry,
  InspectionPrimitiveEntry,
  InspectionResult,
  InspectionSkinEntry,
} from "@retrostage-prep/inspection";

/**
 * CORR1: the exact subset of `InspectionResult` this adapter actually
 * reads (`sourceGraphHash`, `sceneGraph.nodes`, `meshes`, `skins` -- see
 * `buildGeometryAnalysisInputsFromInspectionResult`'s own body; it never
 * touches `materials`/`textures`/`images`/`animations`/etc.). Widened
 * from a hard `InspectionResult` parameter so a caller that already has
 * these four pieces of data available WITHOUT having assembled a
 * complete `InspectionResult` yet -- e.g. `packages/intake`'s
 * `gltf-transform-worker.ts`, mid-assembly, calling this adapter using
 * its own already-built `sceneGraph`/`meshes`/`skins` values before
 * `materials`/`textures`/etc. are ever built -- can call this adapter
 * directly, rather than fabricating a throwaway full `InspectionResult`
 * object or reaching for an unsafe cast. Every real `InspectionResult`
 * value already satisfies this interface structurally (an
 * `InspectionResult` argument is still accepted unchanged), so this is a
 * pure widening: no existing caller is affected.
 */
export interface GeometryInspectionSource {
  readonly sourceGraphHash: InspectionResult["sourceGraphHash"];
  readonly sceneGraph: InspectionResult["sceneGraph"];
  readonly meshes: InspectionResult["meshes"];
  readonly skins: InspectionResult["skins"];
}
import type {
  GeometryAnalysisInput,
  GeometryAttributePresenceEvidence,
  GeometryDeclaredBounds,
  GeometryOccurrenceTransform,
  GeometryPreservationSensitivity,
} from "./primitive-input.ts";
import { isGeometryPrimitiveMode } from "./geometry-primitive-mode.ts";
import { IDENTITY_MATRIX, multiplyMat4, trsToMat4, type Mat4 } from "./matrix-utils.ts";
import { NEUTRAL_GEOMETRY_CONVENTION } from "@retrostage-prep/asset-semantics";

/** Local (parent-relative) matrix for one node, from its declared `InspectionNodeTransform`. Reuses `matrix-utils.ts`'s TRS/identity/matrix conventions rather than re-deriving them here. */
function localMatrixOf(node: InspectionNodeEntry): Mat4 {
  const transform = node.transform;
  switch (transform.kind) {
    case "IDENTITY":
      return IDENTITY_MATRIX;
    case "MATRIX":
      return transform.matrix;
    case "TRS":
      return trsToMat4(transform.translation, transform.rotation, transform.scale);
  }
}

/** Resolves every node's world matrix by walking parent chains, memoized so a deep hierarchy is each node visited once. */
function resolveWorldMatrices(nodes: readonly InspectionNodeEntry[]): ReadonlyMap<string, readonly number[]> {
  const byId = new Map<string, InspectionNodeEntry>();
  for (const node of nodes) {
    byId.set(node.nodeId.value, node);
  }
  const world = new Map<string, readonly number[]>();
  const visiting = new Set<string>();

  function resolve(node: InspectionNodeEntry): readonly number[] {
    const existing = world.get(node.nodeId.value);
    if (existing !== undefined) {
      return existing;
    }
    const local = localMatrixOf(node);
    if (node.parentNodeId === undefined || visiting.has(node.nodeId.value)) {
      world.set(node.nodeId.value, local);
      return local;
    }
    const parent = byId.get(node.parentNodeId.value);
    if (parent === undefined) {
      world.set(node.nodeId.value, local);
      return local;
    }
    visiting.add(node.nodeId.value);
    const parentWorld = resolve(parent);
    visiting.delete(node.nodeId.value);
    const combined = multiplyMat4(parentWorld, local);
    world.set(node.nodeId.value, combined);
    return combined;
  }

  for (const node of nodes) {
    resolve(node);
  }
  return world;
}

/**
 * CORR2 (blocker C): depth of every node in the REAL resolved scene-graph
 * hierarchy (0 for a root, 1 for a direct child of a root, and so on),
 * walked and memoized the same way `resolveWorldMatrices` above walks
 * parent chains (a cycle -- which should not occur in valid glTF -- is
 * broken the same defensive way: a node mid-resolution that is revisited
 * is treated as its own root rather than recursing forever).
 */
function resolveHierarchyDepths(nodes: readonly InspectionNodeEntry[]): ReadonlyMap<string, number> {
  const byId = new Map<string, InspectionNodeEntry>();
  for (const node of nodes) {
    byId.set(node.nodeId.value, node);
  }
  const depths = new Map<string, number>();
  const visiting = new Set<string>();

  function resolve(node: InspectionNodeEntry): number {
    const existing = depths.get(node.nodeId.value);
    if (existing !== undefined) {
      return existing;
    }
    if (node.parentNodeId === undefined || visiting.has(node.nodeId.value)) {
      depths.set(node.nodeId.value, 0);
      return 0;
    }
    const parent = byId.get(node.parentNodeId.value);
    if (parent === undefined) {
      depths.set(node.nodeId.value, 0);
      return 0;
    }
    visiting.add(node.nodeId.value);
    const depth = resolve(parent) + 1;
    visiting.delete(node.nodeId.value);
    depths.set(node.nodeId.value, depth);
    return depth;
  }

  for (const node of nodes) {
    resolve(node);
  }
  return depths;
}

function declaredBoundsOf(entry: InspectionPrimitiveEntry): GeometryDeclaredBounds | undefined {
  if (entry.bounds === undefined) {
    return undefined;
  }
  return { min: entry.bounds.min, max: entry.bounds.max, qualifier: entry.bounds.qualifier };
}

function attributePresenceOf(entry: InspectionPrimitiveEntry): readonly GeometryAttributePresenceEvidence[] {
  return entry.attributes.map((a) => ({ semantic: a.semantic, count: a.count }));
}

/** Skin association is node-level in `InspectionResult` (an `InspectionSkinEntry.skinnedMeshNodeIds`), not primitive-level -- a mesh is preservation-sensitive-by-skin if ANY node referencing it is listed as a skinned-mesh node by any skin. */
function meshIsSkinnedViaAnyReferencingNode(
  meshId: string,
  nodes: readonly InspectionNodeEntry[],
  skins: readonly InspectionSkinEntry[],
): boolean {
  const referencingNodeIds = new Set(nodes.filter((n) => n.meshId?.value === meshId).map((n) => n.nodeId.value));
  return skins.some((skin) => skin.skinnedMeshNodeIds.some((id) => referencingNodeIds.has(id.value)));
}

/**
 * Builds one `GeometryAnalysisInput` per primitive across every mesh in
 * `result.meshes`, with one `GeometryOccurrenceTransform` per scene-graph
 * node that references that mesh (prompt §26: never collapsed even when a
 * mesh has zero referencing nodes -- an orphaned mesh resource still gets
 * exactly one synthetic identity-transform occurrence so it remains
 * analyzable).
 */
export function buildGeometryAnalysisInputsFromInspectionResult(
  result: GeometryInspectionSource,
  options?: {
    readonly contentSelectionIdentityValues?: ReadonlyMap<string, string>;
    readonly materialUsesNormalMapByLocatorValue?: ReadonlyMap<string, boolean>;
  },
): readonly GeometryAnalysisInput[] {
  const world = resolveWorldMatrices(result.sceneGraph.nodes);
  const hierarchyDepths = resolveHierarchyDepths(result.sceneGraph.nodes);
  const inputs: GeometryAnalysisInput[] = [];

  for (const mesh of result.meshes) {
    const referencingNodes = result.sceneGraph.nodes.filter((n) => n.meshId?.value === mesh.meshId.value);
    const occurrences: GeometryOccurrenceTransform[] =
      referencingNodes.length > 0
        ? referencingNodes.map((node) => {
            const hierarchyDepth = hierarchyDepths.get(node.nodeId.value);
            return {
              occurrenceId: node.nodeId.value,
              localMatrix: localMatrixOf(node),
              worldMatrix: world.get(node.nodeId.value) ?? localMatrixOf(node),
              ...(hierarchyDepth !== undefined ? { hierarchyDepth } : {}),
            };
          })
        : [{ occurrenceId: `${mesh.meshId.value}:unreferenced`, localMatrix: IDENTITY_MATRIX, worldMatrix: IDENTITY_MATRIX, hierarchyDepth: 0 }];

    const hasSkinJointsWeights = meshIsSkinnedViaAnyReferencingNode(mesh.meshId.value, result.sceneGraph.nodes, result.skins);

    for (const primitive of mesh.primitives) {
      if (!isGeometryPrimitiveMode(primitive.mode)) {
        continue;
      }
      const preservation: GeometryPreservationSensitivity = {
        hasSkinJointsWeights,
        morphTargetCount: primitive.morphTargetCount,
      };
      const declaredBounds = declaredBoundsOf(primitive);
      const materialLocatorValue = primitive.materialId?.value;
      const contentSelectionIdentityValue = options?.contentSelectionIdentityValues?.get(primitive.primitiveId.value);
      const materialUsesNormalMap =
        materialLocatorValue !== undefined
          ? options?.materialUsesNormalMapByLocatorValue?.get(materialLocatorValue)
          : undefined;

      const input: GeometryAnalysisInput = {
        identity: {
          sourceGraphHash: result.sourceGraphHash,
          primitiveLocatorValue: primitive.primitiveId.value,
          meshLocatorValue: mesh.meshId.value,
          ...(contentSelectionIdentityValue !== undefined ? { contentSelectionIdentityValue } : {}),
        },
        mode: primitive.mode,
        indexed: primitive.indexed,
        vertexCount: primitive.vertexCount.value,
        ...(primitive.triangleCount !== undefined ? { triangleCount: primitive.triangleCount.value } : {}),
        attributePresence: attributePresenceOf(primitive),
        ...(materialLocatorValue !== undefined ? { materialLocatorValue } : {}),
        ...(materialUsesNormalMap !== undefined ? { materialUsesNormalMap } : {}),
        preservation,
        ...(declaredBounds !== undefined ? { declaredBounds } : {}),
        occurrences,
        // CORR2 (gap 1): this adapter is specifically the glTF-facing one
        // (it consumes an @retrostage-prep/inspection InspectionResult,
        // which is always glTF-sourced) -- glTF's own specification
        // mandates a right-handed, +Y-up, meter coordinate convention,
        // which is exactly Prep's own neutral processing convention.
        // Recorded as a declared FORMAT fact, never a measurement of this
        // primitive's own position data (see GeometryAnalysisInput's own
        // doc comment).
        sourceCoordinateConvention: NEUTRAL_GEOMETRY_CONVENTION,
      };
      inputs.push(input);
    }
  }

  return inputs;
}

export function findMeshEntry(result: InspectionResult, meshLocatorValue: string): InspectionMeshEntry | undefined {
  return result.meshes.find((m) => m.meshId.value === meshLocatorValue);
}
