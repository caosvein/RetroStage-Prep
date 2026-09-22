/**
 * RSP-5 FINAL CORRECTION (RSP5_FINAL_CORRECTION_PROMPT.md §4/§9/§10):
 * "Tier 2" of the bounded multi-content preview design -- the
 * `packages/preview-babylon`-side `preview-subset-selection.ts` module
 * ("Tier 1") computes a fast, Babylon-free, `InspectionResult`-only
 * estimate of whether a creator's selected node subset fits the live
 * preview budget; THIS module is what actually PRODUCES a smaller, real
 * glTF document (as real bytes) containing only that selection, so the
 * existing, already-tested `preview-babylon` admission gate
 * (`loadSourceForPreview`/`checkPreviewResourceBudget`) can load it
 * completely unchanged -- never a parallel, ad hoc "partial scene load"
 * mechanism (RSP-5 FINAL CORRECTION §6: "do not invent a parallel asset
 * model if the existing content graph can own selection semantics").
 *
 * WHY THIS CANNOT BE Babylon's OWN `ImportMeshAsync(meshesNames, ...)`
 * NAME FILTER: confirmed directly against the installed
 * `@babylonjs/loaders@9.26.2` glTFLoader.pure.js's own `importMeshAsync`
 * (see `packages/preview-babylon/src/preview-subset-selection.ts`'s own
 * top doc comment for the full investigation) -- it builds a flat
 * `{ [node.name]: node.index }` map, silently keeping only the LAST node
 * with a given declared name. The real ~87 MB acceptance-target source
 * this correction targets (RSP5_FINAL_CORRECTION_PROMPT.md §11) has six
 * DISTINCT nodes/meshes sharing one literal declared name
 * (`"Pipe01_pipe01_0"`), so that mechanism would silently drop five of
 * six real, distinct selections -- a correctness violation this module
 * exists specifically to avoid. Selection here is always keyed by plain
 * glTF NODE INDEX (the same structural position
 * `@retrostage-prep/inspection`'s `InspectionStructuralLocator` for a
 * node's `locator` field already is -- see `content-identity.ts`'s
 * `createNodeStructuralLocator`), never by name.
 *
 * NODE-INDEX <-> `Root.listNodes()` ARRAY POSITION: this module relies on
 * exactly the same invariant `packages/intake/src/gltf-transform-worker.ts`'s
 * own `buildSceneGraph` already relies on (`root.listNodes()[i]` is node
 * index `i`, confirmed by that function building each node's own
 * `InspectionStructuralLocator` from that exact array position) -- not a
 * new assumption this module introduces.
 *
 * ANCESTOR-PRESERVING PRUNING (never a flat "keep only selected nodes"):
 * a selected node's rendered WORLD transform depends on its full ancestor
 * chain (glTF's own node-hierarchy transform composition). Naively
 * removing every non-selected node would silently move/misplace a kept
 * node whenever one of its ancestors happens not to be selected itself --
 * exactly the kind of silent, unannounced inaccuracy RSP-5 FINAL
 * CORRECTION §5.3/§9 forbid. This module instead classifies every node
 * into exactly one of three buckets:
 *
 *  1. SELECTED -- kept entirely as-is (mesh/camera/skin, transform,
 *     children all untouched).
 *  2. PASS-THROUGH -- not itself selected, but required to keep the
 *     render correct for something that is: either a literal transform
 *     ancestor of a selected node, or a skin joint (or explicit skeleton
 *     root) a selected node's own `Skin` references, which conventionally
 *     lives in its own separate bone hierarchy rather than under the
 *     skinned mesh's own node (see `addAncestorChain`'s own call sites
 *     below). Kept in the hierarchy (transform and child list untouched,
 *     so descendants' world transforms -- and skin joint transforms --
 *     stay correct) but stripped of its OWN instantiated content
 *     (`setMesh(null)`/`setCamera(null)`/`setSkin(null)`) so it
 *     contributes zero rendering cost of its own.
 *  3. REMOVED -- neither selected nor an ancestor of anything selected.
 *     Fully detached and disposed; its own mesh/material/texture/
 *     accessor/buffer references become orphan-sweep candidates below.
 *
 * ORPHAN SWEEP (never left as dead weight in the output bytes):
 * `@gltf-transform/core`'s `Property.dispose()` "removes all references
 * to it, and its own references" for the ONE property disposed, but does
 * NOT cascade to dispose every other Root-listed resource that
 * disposed/stripped node was the last user of (confirmed directly against
 * the installed `@gltf-transform/core@4.5.0` type declarations:
 * `Root.listMeshes()/listMaterials()/listTextures()/listAccessors()/
 * listBuffers()/listAnimations()` are all independently Root-tracked
 * collections, and `Property.listParents()`'s own doc comment states
 * "Most properties include the Root as a parent" -- i.e. Root is always
 * counted as a parent regardless of any real Node/Material/etc. usage, so
 * "no real referencing property left" must be checked by filtering OUT
 * `Root` from `listParents()`, never by an empty `listParents()` alone).
 * This module repeatedly sweeps every Root-listed Mesh/Material/Texture/
 * Accessor/Buffer and disposes any with zero non-`Root` parents, to a
 * fixed point (disposing an orphaned Mesh can orphan a Material, which
 * can orphan a Texture, which can orphan an Accessor's last-using
 * Buffer, and so on).
 *
 * NON-CASCADING DISPOSAL OF EXCLUSIVELY-OWNED CHILDREN (empirically
 * confirmed, not merely read off a doc comment -- see
 * `preview-subset-prune.test.ts`): disposing a `Mesh` does NOT cascade to
 * dispose its own `Primitive`s, and disposing an `Animation` does NOT
 * cascade to dispose its own `AnimationSampler`s. `Primitive` and
 * `AnimationSampler` are not independently Root-listed collections (only
 * their owner -- Mesh, Animation -- is), so a disposed owner's leftover
 * "zombie" child keeps holding its own attribute/material/input/output
 * references forever, which would otherwise permanently block this
 * module's own orphan sweep from ever recognizing those referenced
 * accessors/materials/textures as orphaned. This module therefore
 * explicitly disposes a Mesh's own Primitives alongside the Mesh itself
 * (below), and an Animation's own Samplers alongside the Animation itself
 * (`disposeBrokenAnimations`).
 *
 * ANIMATION HANDLING: an `AnimationChannel`'s `getTargetNode()` becomes
 * `null` once a disposed node was its target (confirmed against the
 * installed type declarations: `getTargetNode(): Node | null`, despite
 * the channel's own internal storage interface declaring `targetNode:
 * Node` non-nullable -- the public getter is the honest, post-disposal
 * contract). A channel left targeting nothing is disposed; an `Animation`
 * left with zero channels afterward is disposed too (along with its own
 * now-unreferenced Samplers, see above), before the orphan sweep runs (so
 * an animation's own now-unreachable sampler accessors are freed in the
 * same pass rather than requiring a second call).
 *
 * GLB BUFFER CONSOLIDATION (2026-09-22 correction, real 87 MB standalone
 * `.gltf` source blocker): a standalone `.gltf` (as opposed to a
 * self-contained `.glb`) commonly declares more than one external
 * `Buffer`. `pruneDocumentToSelectedNodes` on its own only ever REMOVES
 * buffers (via the orphan sweep above) -- it never merges surviving ones
 * -- so a subset whose kept accessors still span more than one of the
 * source's original buffers leaves the pruned Document with >1 `Buffer`.
 * Confirmed directly against the installed `@gltf-transform/core@4.5.0`
 * `dist/index.js`: `NodeIO.writeJSON` throws `"GLB must have 0-1
 * buffers."` whenever `_options.format === "GLB" &&
 * doc.getRoot().listBuffers().length > 1`, and `writeBinary` always calls
 * `writeJSON(doc, { format: "GLB" })` -- so this worker's own
 * `io.writeBinary(document)` call would throw for any such subset, no
 * matter how small or otherwise valid, which is exactly the real,
 * material blocker this correction fixes.
 *
 * `consolidateBuffersForGlbOutput` (below) is the fix: reassign every
 * surviving `Accessor` to one single, freshly created `Buffer`, then
 * dispose the now-fully-orphaned original buffers. This is provably
 * LOSSLESS, confirmed by reading `GLTFWriter.write`'s own buffer-writing
 * loop directly (same installed `dist/index.js`, the
 * `root.listBuffers().forEach(...)` block): for each `Buffer`, the writer
 * finds its real accessor parents via `buffer.listParents().filter(p =>
 * p instanceof Accessor)` -- used ONLY to decide how many JSON `buffer`
 * entries to emit and which accessors' bytes go into which one -- and
 * then always re-derives every byte fresh from each accessor's own LIVE
 * typed-array data (`interleaveAccessors`/`concatAccessors`/
 * `concatSparseAccessors`, each keyed off `accessor.getArray()`), never
 * from the original `Buffer` object's own prior byte layout, offsets, or
 * identity. Routing every accessor through one `Buffer` object therefore
 * cannot alter a single byte of any kept accessor's data -- it only
 * changes which single JSON `buffer` entry the writer packs all of them
 * into. (This also confirms images are unaffected: embedded GLB image
 * bytes are appended procedurally to JSON buffer index 0 by the writer
 * itself, never via a `Buffer`-typed object-model reference from
 * `Texture`/image data -- and this worker's own registered extension set,
 * `KHRLightsPunctual`/`KHRMaterialsUnlit`/
 * `KHRMaterialsPBRSpecularGlossiness`/`KHRTextureTransform`/
 * `KHRMaterialsSpecular`, registers no `prewriteTypes.includes("Buffer")`
 * hook and injects no extra `otherBufferViews` data tied to a specific
 * original `Buffer` object, so there is no extension-owned content this
 * consolidation could strand.) Only runs when more than one buffer
 * survives pruning -- the ordinary single-buffer `.glb` case (the
 * overwhelming majority of real sources, and every case this module was
 * already tested against before this correction) is left byte-for-byte
 * untouched.
 *
 * WHAT THIS MODULE NEVER DOES (RSP-5 FINAL CORRECTION §5.2): no mesh
 * simplification, decimation, LOD, geometry-dropping, or vertex/index
 * rewriting of any kind -- every kept primitive's own geometry data is
 * carried through byte-for-byte. This is subtraction of whole,
 * unselected logical content, never alteration of selected content.
 * Buffer consolidation above is the one documented exception to "never
 * alteration" in the sense of touching the `Buffer` property graph -- but
 * it never touches vertex/index/attribute VALUES, only which JSON buffer
 * object backs them, exactly like the orphan sweep's own disposal of
 * unused buffers already does.
 */

import { Root, type Accessor, type Animation, type Buffer, type Document, type Node, type Property } from "@gltf-transform/core";

export interface PruneDocumentToSelectedNodesResult {
  /** How many of `selectedNodeIndices` resolved to a real node in `document` and were kept as-is. */
  readonly keptSelectedNodeCount: number;
  /** Non-selected nodes kept only as pass-throughs -- either a transform ancestor of a selected node, or a skin joint/skeleton root a selected node's own `Skin` references (see this module's own top doc comment). */
  readonly passthroughAncestorNodeCount: number;
  /** Non-selected, non-pass-through nodes fully detached and disposed. */
  readonly removedNodeCount: number;
  /**
   * `true` when pruning left more than one surviving `Buffer` (always
   * possible for a standalone multi-buffer `.gltf` source, never for an
   * already-single-buffer `.glb` source) and
   * `consolidateBuffersForGlbOutput` therefore ran to merge them into one
   * -- see this module's own top doc comment, "GLB BUFFER
   * CONSOLIDATION". Exposed so callers/tests have honest, explicit
   * evidence of whether this path was exercised, rather than only
   * inferring it from `io.writeBinary` not having thrown.
   */
  readonly buffersConsolidated: boolean;
}

/**
 * `Root` is always one of `property.listParents()`'s entries (see this
 * module's own top doc comment) -- true "no real referencing property
 * left" excludes it.
 */
function hasNoRealParents(property: Property): boolean {
  return property.listParents().every((parent) => parent instanceof Root);
}

/**
 * Adds `node` and every ancestor up to (and including) the scene root to
 * `keepInHierarchy`, stopping early once a cursor is already present
 * (either because a previous call already walked this chain, or because
 * it was reached from a different starting node). Shared by both the
 * literal transform-ancestor walk and the skin-joint walk below -- see
 * `pruneDocumentToSelectedNodes`'s own doc comment for why a skin joint
 * needs exactly the same "keep this node's own ancestor chain" treatment
 * a transform ancestor does.
 */
function addAncestorChain(keepInHierarchy: Set<Node>, node: Node): void {
  let cursor: Node | null = node;
  while (cursor !== null && !keepInHierarchy.has(cursor)) {
    keepInHierarchy.add(cursor);
    cursor = cursor.getParentNode();
  }
}

/**
 * Mutates `document` IN PLACE to contain only `selectedNodeIndices` (plus
 * whatever pass-through ancestor nodes/hierarchy their world transforms
 * require) and whatever meshes/materials/textures/accessors/buffers/
 * animations remain genuinely reachable afterward. See this module's own
 * top doc comment for the full rationale. `document` is expected to be a
 * worker-local, disposable `Document` this call exclusively owns (never
 * the caller's own long-lived instance) -- exactly `packages/intake`'s
 * established `gltf-transform-worker.ts` convention of building one
 * `Document` per job and never retaining it afterward.
 */
export function pruneDocumentToSelectedNodes(
  document: Document,
  selectedNodeIndices: ReadonlySet<number>,
): PruneDocumentToSelectedNodesResult {
  const root = document.getRoot();
  // A fixed snapshot, taken BEFORE any mutation below -- every node in it
  // is visited exactly once regardless of what disposing an earlier one
  // in this same list does to the live graph.
  const allNodes = root.listNodes();

  const selectedNodeObjects = new Set<Node>();
  for (const index of selectedNodeIndices) {
    const node = allNodes[index];
    if (node !== undefined) {
      selectedNodeObjects.add(node);
    }
  }

  const keepInHierarchy = new Set<Node>();
  for (const node of selectedNodeObjects) {
    addAncestorChain(keepInHierarchy, node);
  }

  // RSP-5 FINAL CORRECTION (2026-09-22 dependency-closure correction): a
  // selected node's own Skin (if any) references joint Nodes used for
  // skeletal deformation -- these are NOT necessarily ancestors of the
  // selected node itself (skin joints conventionally live in their own,
  // separate bone hierarchy, not under the skinned mesh's own node).
  // Naively letting the classification loop below treat an unselected,
  // non-ancestor joint as "unrelated" would silently corrupt the skin:
  // `Property.dispose()` "removes all references to it" (this module's
  // own top doc comment, "ORPHAN SWEEP"), so a disposed joint node would
  // simply vanish from `Skin.listJoints()` with no error raised, leaving
  // a skinned mesh that still "successfully" renders but with the wrong
  // or incomplete bind pose -- exactly the silent incompleteness RSP-5
  // FINAL CORRECTION §5.3/§9 (and this correction's own dependency-
  // closure requirement) forbid. Every joint -- and the skin's own
  // optional explicit skeleton root -- is walked up its own ancestor
  // chain and added to `keepInHierarchy` here, the same as a literal
  // transform ancestor, BEFORE the classification loop below runs. (A
  // joint that also happens to target an Animation channel is a welcome
  // side effect of this, not a separate fix: preserving the joint node
  // itself is what keeps `AnimationChannel.getTargetNode()` non-null, so
  // `disposeBrokenAnimations` below no longer has a reason to drop a
  // skeletal animation that legitimately still applies to this
  // selection.)
  for (const node of selectedNodeObjects) {
    const skin = node.getSkin();
    if (skin === null) {
      continue;
    }
    for (const joint of skin.listJoints()) {
      addAncestorChain(keepInHierarchy, joint);
    }
    const skeleton = skin.getSkeleton();
    if (skeleton !== null) {
      addAncestorChain(keepInHierarchy, skeleton);
    }
  }

  let passthroughAncestorNodeCount = 0;
  let removedNodeCount = 0;
  for (const node of allNodes) {
    if (selectedNodeObjects.has(node)) {
      continue;
    }
    if (keepInHierarchy.has(node)) {
      node.setMesh(null);
      node.setCamera(null);
      node.setSkin(null);
      passthroughAncestorNodeCount += 1;
      continue;
    }
    node.dispose();
    removedNodeCount += 1;
  }

  disposeBrokenAnimations(root.listAnimations());
  sweepOrphanedResources(root);
  const buffersConsolidated = consolidateBuffersForGlbOutput(document);

  return {
    keptSelectedNodeCount: selectedNodeObjects.size,
    passthroughAncestorNodeCount,
    removedNodeCount,
    buffersConsolidated,
  };
}

/**
 * See this module's own top doc comment, "GLB BUFFER CONSOLIDATION".
 * No-op (returns `false`) when 0 or 1 buffers survive pruning -- the
 * already-tested, overwhelmingly common case. When more than one
 * survives, reassigns every surviving `Accessor` to one single, freshly
 * created `Buffer` (provably lossless -- see the doc comment for the
 * full proof read directly from the installed `@gltf-transform/core`
 * writer source) and disposes the now-fully-orphaned original buffers,
 * returning `true`.
 */
function consolidateBuffersForGlbOutput(document: Document): boolean {
  const root = document.getRoot();
  const originalBuffers = root.listBuffers();
  if (originalBuffers.length <= 1) {
    return false;
  }
  const consolidatedBuffer: Buffer = document.createBuffer();
  const accessors: readonly Accessor[] = root.listAccessors();
  for (const accessor of accessors) {
    accessor.setBuffer(consolidatedBuffer);
  }
  for (const buffer of originalBuffers) {
    if (hasNoRealParents(buffer)) {
      buffer.dispose();
    }
  }
  return true;
}

/**
 * See this module's own top doc comment, "ANIMATION HANDLING". Disposes
 * any channel whose target node was disposed above, then any animation
 * left with zero channels -- before the general orphan sweep, so an
 * animation's own now-unreachable sampler accessors are freed in the same
 * pass rather than requiring a second call.
 */
function disposeBrokenAnimations(animations: readonly Animation[]): void {
  for (const animation of animations) {
    for (const channel of animation.listChannels()) {
      if (channel.getTargetNode() === null) {
        channel.dispose();
      }
    }
    if (animation.listChannels().length === 0) {
      // Capture the samplers BEFORE disposing the animation: disposal
      // removes the animation's own reference to each, which is what
      // this module's own top doc comment's "NON-CASCADING DISPOSAL"
      // section relies on to make `hasNoRealParents` true for a sampler
      // no live channel references any more.
      const samplers = animation.listSamplers();
      animation.dispose();
      for (const sampler of samplers) {
        if (hasNoRealParents(sampler)) {
          sampler.dispose();
        }
      }
    }
  }
}

/** See this module's own top doc comment, "ORPHAN SWEEP". */
function sweepOrphanedResources(root: Root): void {
  let changed = true;
  while (changed) {
    changed = false;
    for (const mesh of root.listMeshes()) {
      if (hasNoRealParents(mesh)) {
        // Same non-cascading-disposal reasoning as the animation/sampler
        // case above: a disposed Mesh's own Primitives survive as
        // zombies unless explicitly disposed here too.
        for (const primitive of mesh.listPrimitives()) {
          primitive.dispose();
        }
        mesh.dispose();
        changed = true;
      }
    }
    for (const material of root.listMaterials()) {
      if (hasNoRealParents(material)) {
        material.dispose();
        changed = true;
      }
    }
    for (const texture of root.listTextures()) {
      if (hasNoRealParents(texture)) {
        texture.dispose();
        changed = true;
      }
    }
    for (const accessor of root.listAccessors()) {
      if (hasNoRealParents(accessor)) {
        accessor.dispose();
        changed = true;
      }
    }
    for (const buffer of root.listBuffers()) {
      if (hasNoRealParents(buffer)) {
        buffer.dispose();
        changed = true;
      }
    }
  }
}
