/**
 * RSP-5 consolidated pass §3 ("Implement selection-aware preview
 * navigation"): maps this package's own already-admitted
 * `InspectionResult` structural identity (mesh/primitive/material/texture
 * locators, RSP-5 prompt §19 -- "native glTF indices may be deterministic
 * structural locators within one graph, never global identities") onto the
 * live Babylon objects `loadSourceForPreview`'s own `ImportMeshAsync` call
 * actually produced, using ONLY the loader's own, already-attached identity
 * evidence -- never display-name equality, array order, or a freshly
 * invented ID scheme (the consolidated prompt's own explicit requirement).
 *
 * IDENTITY SOURCE, CONFIRMED AGAINST THE INSTALLED LIBRARY (not assumed --
 * read directly from the installed package's own source, the same
 * discipline this repository's other RSP-5 corrections already follow):
 * `@babylonjs/loaders@9.26.2`'s glTF 2.0 loader
 * (`GLTFLoader.AddPointerMetadata`, glTFLoader.pure.js) tags every
 * Babylon object it creates with the exact glTF JSON Pointer it was built
 * from, pushed onto `<object>._internalMetadata.gltf.pointers` (an array,
 * since one object can receive more than one pointer):
 *
 *  - a primitive's own Babylon `Mesh`/`InstancedMesh`:
 *    `/meshes/{meshIndex}/primitives/{primitiveIndex}`
 *  - a glTF node's own Babylon `TransformNode` -- OR, when a node has
 *    exactly one mesh primitive, THE SAME Babylon `Mesh` used for that
 *    primitive (confirmed by reading `_loadMeshAsync`'s own
 *    single-vs-multi-primitive branch: the primitive's Mesh becomes
 *    `node._babylonTransformNode` directly, and `loadNode` -- which is
 *    what tags `/nodes/{nodeIndex}` -- runs on that same object):
 *    `/nodes/{nodeIndex}`
 *  - a Babylon `Material`: `/materials/{materialIndex}`
 *  - a Babylon `Texture`: `/textures/{textureIndex}`
 *
 * `createInstances` defaults to `true` (confirmed:
 * `glTFFileLoader.pure.js`'s own `this.createInstances = true`), so a glTF
 * mesh referenced by more than one node becomes one real Babylon `Mesh`
 * plus one `InstancedMesh` per additional referencing node -- ALL of them
 * still receive the SAME `/meshes/{meshIndex}/primitives/{primitiveIndex}`
 * pointer (their per-instance distinctness lives only in each one's own,
 * separately-tagged `/nodes/{nodeIndex}` ancestor, found here by walking
 * the parent chain -- see {@link findOwningNodeLocator}). This is exactly
 * why a mesh-level (glTF mesh index) selection below always resolves to
 * the FULL set of Babylon objects sharing that pointer, never just the
 * first one found -- RSP-5 consolidated prompt §3: "select/frame all its
 * instances with an explicit count unless a specific instance is
 * selected. Do not silently choose the first instance."
 *
 * `_internalMetadata` is typed `any` in the installed @babylonjs/core
 * `node.d.ts` (present, not stripped from the public surface, despite its
 * own `@internal` JSDoc tag -- confirmed by reading that .d.ts directly)
 * and the equivalent field on `Material`; this module narrows that `any`
 * itself with {@link gltfPointersOf} rather than trusting it blindly
 * anywhere else in this package.
 */
import type { AbstractMesh, ISceneLoaderAsyncResult, Node } from "@babylonjs/core";
import {
  createMaterialStructuralLocator,
  createMeshStructuralLocator,
  createNodeStructuralLocator,
  createPrimitiveStructuralLocator,
  type InspectionResult,
} from "@retrostage-prep/inspection";

const MESH_PRIMITIVE_POINTER = /^\/meshes\/(\d+)\/primitives\/(\d+)$/;
const NODE_POINTER = /^\/nodes\/(\d+)$/;
const MATERIAL_POINTER = /^\/materials\/(\d+)$/;

/** The runtime shape this module actually reads off `_internalMetadata` -- see this file's own top doc comment for why that field is typed `any` upstream and must be narrowed here rather than trusted. */
interface GltfPointerCarrier {
  readonly _internalMetadata?: { readonly gltf?: { readonly pointers?: readonly unknown[] } };
}

function gltfPointersOf(candidate: unknown): readonly string[] {
  if (typeof candidate !== "object" || candidate === null) {
    return [];
  }
  const pointers = (candidate as GltfPointerCarrier)._internalMetadata?.gltf?.pointers;
  if (!Array.isArray(pointers)) {
    return [];
  }
  return pointers.filter((entry): entry is string => typeof entry === "string");
}

function addToMultiMap<K>(map: Map<K, AbstractMesh[]>, key: K, mesh: AbstractMesh): void {
  const existing = map.get(key);
  if (existing) {
    existing.push(mesh);
  } else {
    map.set(key, [mesh]);
  }
}

/**
 * Walks a Babylon primitive-mesh object's own parent chain (including
 * itself) looking for the nearest ancestor carrying a `/nodes/{index}`
 * pointer -- correct for BOTH loader shapes this module's own top doc
 * comment documents (single-primitive: the primitive's own Mesh IS the
 * node, so it carries the pointer directly at depth 0; multi-primitive: a
 * separate parent `TransformNode` carries it one level up). Bounded by
 * `guard` so a corrupt/cyclic parent chain (never expected from a real,
 * loaded scene graph, but never assumed either) cannot loop forever.
 */
function findOwningNodeLocator(mesh: AbstractMesh, sourceGraphHash: string): string | undefined {
  let current: Node | null = mesh;
  let guard = 0;
  while (current !== null && guard < 1000) {
    guard += 1;
    for (const pointer of gltfPointersOf(current)) {
      const match = NODE_POINTER.exec(pointer);
      if (match?.[1] !== undefined) {
        return createNodeStructuralLocator(sourceGraphHash, Number(match[1])).value;
      }
    }
    current = current.parent;
  }
  return undefined;
}

/**
 * A bounded, disposable per-load index mapping this result's own
 * inspection structural locators (mesh/primitive/material) to the live
 * Babylon objects `ImportMeshAsync` created for them. Built once per
 * successful `LOADED` result via {@link buildPreviewContentIndex}; the
 * caller discards it (never reuses it) when that result is superseded by
 * a later load -- it holds live Babylon object references, never
 * serialized, never passed to `packages/project-domain` (mirrors
 * `preview-viewport.ts`'s own ownership discipline).
 */
export interface PreviewContentIndex {
  /** glTF mesh-index locator value (`meshId.value`) -> every Babylon primitive-mesh object (real + instances, across all of that mesh's own primitives) belonging to it. Never just the first one found. */
  readonly meshesByMeshLocator: ReadonlyMap<string, readonly AbstractMesh[]>;
  /** glTF primitive-index locator value (`primitiveId.value`, `"meshIndex.primitiveIndex"`) -> every Babylon primitive-mesh object (real + instances) for exactly that one primitive. */
  readonly meshesByPrimitiveLocator: ReadonlyMap<string, readonly AbstractMesh[]>;
  /** glTF material-index locator value (`materialId.value`) -> every Babylon primitive-mesh object whose live `.material` resolves to that material -- its actual users, read directly off the loaded scene, not re-derived from a second data path. */
  readonly meshesByMaterialLocator: ReadonlyMap<string, readonly AbstractMesh[]>;
  /** Reverse lookup: a picked Babylon primitive-mesh object -> the glTF mesh-index locator value of its owning inventory entry (for viewport click-picking). */
  readonly meshLocatorForBabylonMesh: ReadonlyMap<AbstractMesh, string>;
  /** Reverse lookup: a picked Babylon primitive-mesh object -> its own specific glTF node-index locator value, when a `/nodes/{index}` pointer was found on it or an ancestor -- the node-INSTANCE identity, distinct from the (possibly shared) mesh identity. Absent only when no owning node pointer could be found at all (never expected for a well-formed source, but never assumed). */
  readonly nodeLocatorForBabylonMesh: ReadonlyMap<AbstractMesh, string>;
  /** Every Babylon primitive-mesh object this index knows about, in loader-result order -- the full "Frame all" set. Already excludes zero-vertex helper/root transform nodes, exactly like `frameToMeshes` does on its own. */
  readonly allMeshes: readonly AbstractMesh[];
}

/**
 * Builds a {@link PreviewContentIndex} from one successful `LOADED`
 * `ISceneLoaderAsyncResult` and the `sourceGraphHash` its accompanying
 * `InspectionResult` carries (both must come from the SAME accepted load
 * -- the caller is responsible for that pairing, exactly like
 * `loadSourceForPreview`'s own `snapshot`/`inspectionResult` pairing one
 * layer down).
 */
export function buildPreviewContentIndex(loadResult: ISceneLoaderAsyncResult, sourceGraphHash: string): PreviewContentIndex {
  const meshesByMeshLocator = new Map<string, AbstractMesh[]>();
  const meshesByPrimitiveLocator = new Map<string, AbstractMesh[]>();
  const meshesByMaterialLocator = new Map<string, AbstractMesh[]>();
  const meshLocatorForBabylonMesh = new Map<AbstractMesh, string>();
  const nodeLocatorForBabylonMesh = new Map<AbstractMesh, string>();
  const allMeshes: AbstractMesh[] = [];

  for (const mesh of loadResult.meshes) {
    if (mesh.getTotalVertices() === 0) {
      // A loader-created transform-only helper (e.g. the scene's own
      // root node) -- never a real, pickable/selectable source primitive.
      // `frameToMeshes` already applies this same exclusion on its own.
      continue;
    }

    let meshLocatorValue: string | undefined;
    for (const pointer of gltfPointersOf(mesh)) {
      const primitiveMatch = MESH_PRIMITIVE_POINTER.exec(pointer);
      if (primitiveMatch?.[1] !== undefined && primitiveMatch[2] !== undefined) {
        const meshIndex = Number(primitiveMatch[1]);
        const primitiveIndex = Number(primitiveMatch[2]);
        const meshLocator = createMeshStructuralLocator(sourceGraphHash, meshIndex);
        const primitiveLocator = createPrimitiveStructuralLocator(sourceGraphHash, meshIndex, primitiveIndex);
        meshLocatorValue = meshLocator.value;
        addToMultiMap(meshesByMeshLocator, meshLocator.value, mesh);
        addToMultiMap(meshesByPrimitiveLocator, primitiveLocator.value, mesh);
      }
    }
    if (meshLocatorValue === undefined) {
      // No `/meshes/.../primitives/...` pointer at all -- not a glTF mesh
      // primitive this index can identify. Never guessed from name/order;
      // simply excluded from selection/picking (should not happen for a
      // real glTF-sourced mesh with real geometry, but never assumed).
      continue;
    }

    meshLocatorForBabylonMesh.set(mesh, meshLocatorValue);
    const nodeLocatorValue = findOwningNodeLocator(mesh, sourceGraphHash);
    if (nodeLocatorValue !== undefined) {
      nodeLocatorForBabylonMesh.set(mesh, nodeLocatorValue);
    }

    const material = mesh.material;
    if (material !== null) {
      for (const pointer of gltfPointersOf(material)) {
        const materialMatch = MATERIAL_POINTER.exec(pointer);
        if (materialMatch?.[1] !== undefined) {
          const materialLocator = createMaterialStructuralLocator(sourceGraphHash, Number(materialMatch[1]));
          addToMultiMap(meshesByMaterialLocator, materialLocator.value, mesh);
        }
      }
    }

    allMeshes.push(mesh);
  }

  return {
    meshesByMeshLocator,
    meshesByPrimitiveLocator,
    meshesByMaterialLocator,
    meshLocatorForBabylonMesh,
    nodeLocatorForBabylonMesh,
    allMeshes,
  };
}

/**
 * The number of distinct glTF NODE instances a mesh-level selection
 * resolves to -- distinct from `meshesByMeshLocator`'s own raw array
 * length, which (for a multi-primitive mesh) counts each primitive once
 * per instance, not each instance once. A Babylon object whose owning
 * node could not be determined is still counted (as its own,
 * conservatively distinct instance) rather than silently merged away --
 * RSP-5 consolidated prompt §3: "Do not silently choose the first
 * instance" extends to never silently under-counting them either.
 */
export function instanceCountForMesh(meshLocatorValue: string, contentIndex: PreviewContentIndex): number {
  const meshes = contentIndex.meshesByMeshLocator.get(meshLocatorValue) ?? [];
  const nodeLocators = new Set<string>();
  let unknownNodeCount = 0;
  for (const mesh of meshes) {
    const nodeLocator = contentIndex.nodeLocatorForBabylonMesh.get(mesh);
    if (nodeLocator !== undefined) {
      nodeLocators.add(nodeLocator);
    } else {
      unknownNodeCount += 1;
    }
  }
  return nodeLocators.size + unknownNodeCount;
}

/** The live Babylon primitive-mesh objects using a given glTF material -- read directly from each mesh's own actual `.material` assignment (see `buildPreviewContentIndex`), never guessed from name or order. */
export function resolveMaterialUsers(materialLocatorValue: string, contentIndex: PreviewContentIndex): readonly AbstractMesh[] {
  return contentIndex.meshesByMaterialLocator.get(materialLocatorValue) ?? [];
}

export interface PreviewTextureUsersResult {
  readonly meshes: readonly AbstractMesh[];
  /**
   * `false` when this source declares an extension-only texture reference
   * this module cannot rule out as the texture being queried --
   * `InspectionMaterialSpecularEvidence`'s own `hasSpecularTexture`/
   * `hasSpecularColorTexture` deliberately record presence only, never a
   * resolvable `textureId` (see that type's own doc comment in
   * `@retrostage-prep/inspection`), so a material using one of those
   * cannot be checked against `textureLocatorValue` at all here. Never
   * silently reported as "no users" without this flag -- RSP-5
   * consolidated prompt §3: "If relationship coverage is incomplete,
   * state that explicitly."
   */
  readonly coverageComplete: boolean;
}

/**
 * The live Babylon primitive-mesh objects using a given glTF texture,
 * resolved through the source's own declared relationships (material ->
 * `textureSlots[].textureId`, then that material's own real users via
 * {@link resolveMaterialUsers}) -- never guessed from name, and never
 * silently narrowed to only the base-color slot (RSP-5 consolidated
 * prompt §3: "Do not guess from names or silently report no users
 * because only the base-color slot was searched").
 */
export function resolveTextureUsers(
  inspectionResult: InspectionResult,
  textureLocatorValue: string,
  contentIndex: PreviewContentIndex,
): PreviewTextureUsersResult {
  const userMeshes = new Set<AbstractMesh>();
  let coverageComplete = true;
  for (const material of inspectionResult.materials) {
    if (material.specular?.hasSpecularTexture === true || material.specular?.hasSpecularColorTexture === true) {
      // This material references at least one texture this inspection
      // contract cannot resolve to a textureId at all (see this
      // function's own PreviewTextureUsersResult doc comment) -- the
      // queried texture might be exactly that one, so overall coverage
      // for this query can never be asserted complete.
      coverageComplete = false;
    }
    const usesThisTexture = material.textureSlots.some((slot) => slot.textureId.value === textureLocatorValue);
    if (!usesThisTexture) {
      continue;
    }
    for (const mesh of resolveMaterialUsers(material.materialId.value, contentIndex)) {
      userMeshes.add(mesh);
    }
  }
  return { meshes: Array.from(userMeshes), coverageComplete };
}

/**
 * Toggles Babylon's own built-in `AbstractMesh.showBoundingBox` -- the
 * simplest supported bounded overlay/bounds technique (RSP-5 consolidated
 * prompt §3: "Prefer the simplest supported bounded overlay/bounds
 * technique; do not introduce an expensive full-scene effect solely for
 * selection") -- as the visual selection indicator. Never touches
 * `.material`/geometry/canonical data; a disposed mesh (e.g. from a
 * just-superseded load racing this call) is safely skipped rather than
 * throwing.
 */
export function applySelectionHighlight(previousMeshes: readonly AbstractMesh[] | undefined, nextMeshes: readonly AbstractMesh[] | undefined): void {
  if (previousMeshes !== undefined) {
    for (const mesh of previousMeshes) {
      if (!mesh.isDisposed()) {
        mesh.showBoundingBox = false;
      }
    }
  }
  if (nextMeshes !== undefined) {
    for (const mesh of nextMeshes) {
      mesh.showBoundingBox = true;
    }
  }
}
