/**
 * RSP-5 FINAL CORRECTION §17 ("required tests"): proves
 * `preview-subset-prune.ts` against a REAL, hand-built
 * `@gltf-transform/core` `Document` (never a hand-typed fixture standing
 * in for one) -- this is deliberately an empirical proof, not just a
 * restatement of the module's own doc comment: several of gltf-transform's
 * exact disposal-cascade semantics (does disposing a Mesh also dispose its
 * own Primitives? does a disposed node's AnimationChannel really surface
 * `getTargetNode() === null`? does disposing an Animation cascade-dispose
 * its own Samplers?) are confirmed here by actually calling the installed
 * library and asserting on the real result, matching this codebase's
 * established "confirmed against installed source, not assumed"
 * discipline.
 *
 * Fixture shape mirrors the real ~87 MB acceptance-target source's own
 * duplicate-node-name quirk (two selected nodes sharing one literal
 * declared name, "Pipe01_pipe01_0") plus every pruning case the module's
 * own doc comment describes: an ancestor chain that must survive as a
 * transform pass-through, a pass-through ancestor that ALSO owns its own
 * mesh (which must be stripped, not merely left attached), an unrelated
 * node/mesh/material/texture subtree that must be fully removed and swept,
 * mesh instancing (one mesh, two selected node instances) that must NOT be
 * disposed, a material/texture shared only by content that survives, and
 * an animation channel targeting a removed node.
 *
 * Node indices are never hard-coded in this file's expectations -- they
 * are always resolved via `listNodes().indexOf(...)` against the real,
 * live document, so this test proves the module's actual documented
 * contract (selection keyed by position in `Root.listNodes()`) without
 * separately assuming gltf-transform's property-creation-order behavior.
 */
import assert from "node:assert/strict";
import { test } from "node:test";
import { Document, NodeIO } from "@gltf-transform/core";
import type { Accessor, Material, Mesh, Node, Skin, Texture } from "@gltf-transform/core";
import { pruneDocumentToSelectedNodes } from "./preview-subset-prune.ts";

function positionAccessor(
  document: Document,
  buffer: ReturnType<Document["createBuffer"]>,
  triangleCount: number,
): Accessor {
  const vertexCount = triangleCount * 3;
  const array = new Float32Array(vertexCount * 3);
  for (let i = 0; i < array.length; i += 1) {
    array[i] = Math.random();
  }
  return document.createAccessor().setType("VEC3").setArray(array).setBuffer(buffer);
}

function buildMesh(
  document: Document,
  buffer: ReturnType<Document["createBuffer"]>,
  name: string,
  triangleCount: number,
  material?: Material,
): Mesh {
  const primitive = document
    .createPrimitive()
    .setAttribute("POSITION", positionAccessor(document, buffer, triangleCount));
  if (material !== undefined) {
    primitive.setMaterial(material);
  }
  return document.createMesh(name).addPrimitive(primitive);
}

interface Fixture {
  readonly document: Document;
  readonly nodeGroup: Node;
  readonly nodeSelectedA: Node;
  readonly nodeBranch: Node;
  readonly nodeSelectedB: Node;
  readonly nodeUnrelated: Node;
  readonly nodeAnimated: Node;
  readonly meshShared: Mesh;
  readonly meshBranchOwn: Mesh;
  readonly meshUnrelated: Mesh;
  readonly meshAnimated: Mesh;
  readonly material0: Material;
  readonly material1: Material;
  readonly texture0: Texture;
  readonly texture1: Texture;
  readonly selectedNodeIndices: ReadonlySet<number>;
}

/**
 * Hierarchy built here:
 *
 *   Scene
 *    +-- nodeGroup (no mesh)
 *    |    +-- nodeSelectedA (meshShared, name="Pipe01_pipe01_0")   [SELECTED]
 *    |    +-- nodeBranch (meshBranchOwn, name="Branch")
 *    |         +-- nodeSelectedB (meshShared, name="Pipe01_pipe01_0") [SELECTED]
 *    +-- nodeUnrelated (meshUnrelated -> material1 -> texture1)
 *    +-- nodeAnimated (meshAnimated, animation channel target)
 *
 * selectedNodeIndices = { index(nodeSelectedA), index(nodeSelectedB) }
 *
 * Expected post-prune classification:
 *   SELECTED:          nodeSelectedA, nodeSelectedB
 *   PASS-THROUGH:       nodeGroup, nodeBranch (nodeBranch's own mesh stripped)
 *   REMOVED:            nodeUnrelated, nodeAnimated
 */
function buildFixture(): Fixture {
  const document = new Document();
  const buffer = document.createBuffer();

  const texture0 = document.createTexture("SharedTexture").setImage(new Uint8Array([0])).setMimeType("image/png");
  const material0 = document.createMaterial("SharedMaterial").setBaseColorTexture(texture0);

  const texture1 = document.createTexture("UnrelatedTexture").setImage(new Uint8Array([1])).setMimeType("image/png");
  const material1 = document.createMaterial("UnrelatedMaterial").setBaseColorTexture(texture1);

  const meshShared = buildMesh(document, buffer, "SharedMesh", 10, material0);
  const meshBranchOwn = buildMesh(document, buffer, "BranchOwnMesh", 20);
  const meshUnrelated = buildMesh(document, buffer, "UnrelatedMesh", 30, material1);
  const meshAnimated = buildMesh(document, buffer, "AnimatedMesh", 40);

  const nodeGroup = document.createNode("Group");
  const nodeSelectedA = document.createNode("Pipe01_pipe01_0").setMesh(meshShared);
  const nodeBranch = document.createNode("Branch").setMesh(meshBranchOwn);
  const nodeSelectedB = document.createNode("Pipe01_pipe01_0").setMesh(meshShared);
  const nodeUnrelated = document.createNode("Unrelated").setMesh(meshUnrelated);
  const nodeAnimated = document.createNode("Animated").setMesh(meshAnimated);

  nodeGroup.addChild(nodeSelectedA);
  nodeGroup.addChild(nodeBranch);
  nodeBranch.addChild(nodeSelectedB);

  const scene = document.createScene("Scene");
  scene.addChild(nodeGroup);
  scene.addChild(nodeUnrelated);
  scene.addChild(nodeAnimated);

  const inputAccessor = document
    .createAccessor()
    .setType("SCALAR")
    .setArray(new Float32Array([0, 1]))
    .setBuffer(buffer);
  const outputAccessor = document
    .createAccessor()
    .setType("VEC3")
    .setArray(new Float32Array([0, 0, 0, 1, 1, 1]))
    .setBuffer(buffer);
  const sampler = document
    .createAnimationSampler()
    .setInput(inputAccessor)
    .setOutput(outputAccessor)
    .setInterpolation("LINEAR");

  const channel = document
    .createAnimationChannel()
    .setTargetNode(nodeAnimated)
    .setTargetPath("translation")
    .setSampler(sampler);
  const animation = document.createAnimation("Anim").addSampler(sampler).addChannel(channel);
  void animation;

  const allNodes = document.getRoot().listNodes();
  const selectedNodeIndices = new Set<number>([allNodes.indexOf(nodeSelectedA), allNodes.indexOf(nodeSelectedB)]);
  assert.ok(!selectedNodeIndices.has(-1), "fixture setup: selected nodes must be present in root.listNodes()");

  return {
    document,
    nodeGroup,
    nodeSelectedA,
    nodeBranch,
    nodeSelectedB,
    nodeUnrelated,
    nodeAnimated,
    meshShared,
    meshBranchOwn,
    meshUnrelated,
    meshAnimated,
    material0,
    material1,
    texture0,
    texture1,
    selectedNodeIndices,
  };
}

void test("keeps selected nodes and pass-through ancestors, removes the unrelated subtree", () => {
  const fixture = buildFixture();
  const result = pruneDocumentToSelectedNodes(fixture.document, fixture.selectedNodeIndices);

  assert.equal(result.keptSelectedNodeCount, 2);
  assert.equal(result.passthroughAncestorNodeCount, 2);
  assert.equal(result.removedNodeCount, 2);

  const remainingNodes = fixture.document.getRoot().listNodes();
  assert.equal(remainingNodes.length, 4);
  assert.ok(remainingNodes.includes(fixture.nodeGroup));
  assert.ok(remainingNodes.includes(fixture.nodeSelectedA));
  assert.ok(remainingNodes.includes(fixture.nodeBranch));
  assert.ok(remainingNodes.includes(fixture.nodeSelectedB));
  assert.ok(!remainingNodes.includes(fixture.nodeUnrelated));
  assert.ok(!remainingNodes.includes(fixture.nodeAnimated));
});

void test("strips the mesh from a pass-through ancestor that owned its own mesh, without disposing the node", () => {
  const fixture = buildFixture();
  pruneDocumentToSelectedNodes(fixture.document, fixture.selectedNodeIndices);

  assert.equal(fixture.nodeBranch.getMesh(), null);
  assert.equal(fixture.nodeGroup.getMesh(), null);
  assert.ok(fixture.document.getRoot().listNodes().includes(fixture.nodeBranch));
  // The pass-through ancestor's own child (the second selected instance)
  // must still be reachable through it -- world transform correctness.
  assert.ok(fixture.nodeBranch.listChildren().includes(fixture.nodeSelectedB));
});

void test("keeps both selected node instances of an instanced mesh untouched", () => {
  const fixture = buildFixture();
  pruneDocumentToSelectedNodes(fixture.document, fixture.selectedNodeIndices);

  assert.equal(fixture.nodeSelectedA.getMesh(), fixture.meshShared);
  assert.equal(fixture.nodeSelectedB.getMesh(), fixture.meshShared);
  assert.ok(fixture.document.getRoot().listMeshes().includes(fixture.meshShared));
  assert.equal(fixture.nodeSelectedA.getName(), "Pipe01_pipe01_0");
  assert.equal(fixture.nodeSelectedB.getName(), "Pipe01_pipe01_0");
});

void test("disposes the mesh/material/texture reachable only through the fully removed subtree", () => {
  const fixture = buildFixture();
  pruneDocumentToSelectedNodes(fixture.document, fixture.selectedNodeIndices);

  const root = fixture.document.getRoot();
  assert.ok(!root.listMeshes().includes(fixture.meshUnrelated));
  assert.ok(!root.listMeshes().includes(fixture.meshAnimated));
  assert.ok(!root.listMaterials().includes(fixture.material1));
  assert.ok(!root.listTextures().includes(fixture.texture1));
});

void test("disposes the mesh reachable only through a stripped pass-through ancestor", () => {
  const fixture = buildFixture();
  pruneDocumentToSelectedNodes(fixture.document, fixture.selectedNodeIndices);

  assert.ok(!fixture.document.getRoot().listMeshes().includes(fixture.meshBranchOwn));
});

void test("keeps the material and texture that surviving content still shares", () => {
  const fixture = buildFixture();
  pruneDocumentToSelectedNodes(fixture.document, fixture.selectedNodeIndices);

  const root = fixture.document.getRoot();
  assert.ok(root.listMaterials().includes(fixture.material0));
  assert.ok(root.listTextures().includes(fixture.texture0));
  assert.equal(root.listMaterials().length, 1);
  assert.equal(root.listTextures().length, 1);
});

void test("disposes the animation and its channel once the channel's target node is removed", () => {
  const fixture = buildFixture();
  pruneDocumentToSelectedNodes(fixture.document, fixture.selectedNodeIndices);

  assert.equal(fixture.document.getRoot().listAnimations().length, 0);
});

void test("sweeps the animation's own sampler accessors once the animation is disposed", () => {
  const fixture = buildFixture();
  pruneDocumentToSelectedNodes(fixture.document, fixture.selectedNodeIndices);

  // Only meshShared's own POSITION accessor should remain -- the removed
  // meshes' own accessors and the disposed animation's input/output
  // sampler accessors must all have been swept.
  assert.equal(fixture.document.getRoot().listAccessors().length, 1);
});

void test("keeps the shared buffer alive because a surviving accessor still uses it", () => {
  const fixture = buildFixture();
  pruneDocumentToSelectedNodes(fixture.document, fixture.selectedNodeIndices);

  assert.equal(fixture.document.getRoot().listBuffers().length, 1);
});

void test("never alters the kept mesh's own geometry data (no simplification/decimation)", () => {
  const fixture = buildFixture();
  const primitive = fixture.meshShared.listPrimitives()[0];
  assert.ok(primitive !== undefined);
  const originalArray = primitive.getAttribute("POSITION")?.getArray();
  assert.ok(originalArray !== null && originalArray !== undefined);
  const originalCopy = Float32Array.from(originalArray as Float32Array);

  pruneDocumentToSelectedNodes(fixture.document, fixture.selectedNodeIndices);

  const survivingArray = fixture.meshShared.listPrimitives()[0]?.getAttribute("POSITION")?.getArray();
  assert.ok(survivingArray !== null && survivingArray !== undefined);
  assert.deepEqual(Array.from(survivingArray as Float32Array), Array.from(originalCopy));
});

void test("ignores a selected index that does not resolve to any real node", () => {
  const fixture = buildFixture();
  const selection = new Set<number>([...fixture.selectedNodeIndices, 999]);

  const result = pruneDocumentToSelectedNodes(fixture.document, selection);

  assert.equal(result.keptSelectedNodeCount, 2);
});

void test("selecting an intermediate ancestor node directly keeps its own mesh (not stripped)", () => {
  const fixture = buildFixture();
  const allNodes = fixture.document.getRoot().listNodes();
  const selection = new Set<number>([allNodes.indexOf(fixture.nodeBranch)]);

  const result = pruneDocumentToSelectedNodes(fixture.document, selection);

  assert.equal(result.keptSelectedNodeCount, 1);
  assert.equal(fixture.nodeBranch.getMesh(), fixture.meshBranchOwn);
  assert.ok(fixture.document.getRoot().listMeshes().includes(fixture.meshBranchOwn));
  // nodeSelectedB was never selected here, so it must be dropped entirely
  // (it is a descendant of the selected node, not an ancestor of one).
  assert.ok(!fixture.document.getRoot().listNodes().includes(fixture.nodeSelectedB));
});

void test("an empty selection removes every node and sweeps every resource", () => {
  const fixture = buildFixture();
  const totalNodesBefore = fixture.document.getRoot().listNodes().length;

  const result = pruneDocumentToSelectedNodes(fixture.document, new Set<number>());

  assert.equal(result.keptSelectedNodeCount, 0);
  assert.equal(result.passthroughAncestorNodeCount, 0);
  assert.equal(result.removedNodeCount, totalNodesBefore);

  const root = fixture.document.getRoot();
  assert.equal(root.listNodes().length, 0);
  assert.equal(root.listMeshes().length, 0);
  assert.equal(root.listMaterials().length, 0);
  assert.equal(root.listTextures().length, 0);
  assert.equal(root.listAccessors().length, 0);
  assert.equal(root.listAnimations().length, 0);
});

void test("produces a smaller, still-valid document that NodeIO can serialize to JSON and binary", async () => {
  const fixture = buildFixture();
  pruneDocumentToSelectedNodes(fixture.document, fixture.selectedNodeIndices);

  const io = new NodeIO();
  const written = await io.writeJSON(fixture.document);
  assert.equal(written.json.nodes?.length, 4);
  assert.equal(written.json.meshes?.length, 1);
  assert.equal(written.json.materials?.length, 1);
  assert.equal(written.json.textures?.length, 1);
  assert.equal((written.json.animations ?? []).length, 0);

  const binary = await io.writeBinary(fixture.document);
  assert.ok(binary instanceof Uint8Array);
  assert.ok(binary.length > 0);
});

// RSP-5 FINAL CORRECTION (2026-09-22 dependency-closure correction,
// user-directed): proves the skin-joint/skeleton preservation fix in
// `pruneDocumentToSelectedNodes` -- a selected skinned mesh's joints
// conventionally live in their own separate bone hierarchy, NOT under
// the skinned node's own transform ancestor chain, so the plain
// ancestor-only walk this module used before this correction would
// silently drop them (see `preview-subset-prune.ts`'s own doc comment
// on the fix, right above its `addAncestorChain` call sites for skins).
// A separate, self-contained fixture (not the shared `buildFixture()`
// above) since this scenario's shape -- a bone hierarchy completely
// disjoint from the skinned node's own parent chain -- is genuinely
// different from every case that fixture already covers.
function buildSkinFixture(): {
  readonly document: Document;
  readonly jointRoot: Node;
  readonly jointA: Node;
  readonly jointB: Node;
  readonly skinnedNode: Node;
  readonly skinnedMesh: Mesh;
  readonly skin: Skin;
  readonly unrelatedNode: Node;
  readonly unrelatedMesh: Mesh;
  readonly otherJointC: Node;
  readonly otherSkinnedNode: Node;
} {
  const document = new Document();
  const buffer = document.createBuffer();

  const skinnedMesh = buildMesh(document, buffer, "SkinnedMesh", 12);
  const unrelatedMesh = buildMesh(document, buffer, "UnrelatedMesh", 8);
  const otherSkinnedMesh = buildMesh(document, buffer, "OtherSkinnedMesh", 5);

  // The bone hierarchy: completely separate from skinnedNode's own
  // parent chain (skinnedNode is a direct child of the Scene, not a
  // descendant of jointRoot).
  const jointRoot = document.createNode("JointRoot");
  const jointA = document.createNode("JointA");
  const jointB = document.createNode("JointB");
  jointRoot.addChild(jointA);
  jointA.addChild(jointB);

  const inverseBindAccessor = document
    .createAccessor()
    .setType("MAT4")
    .setArray(new Float32Array(32))
    .setBuffer(buffer);
  const skin = document
    .createSkin("Skin")
    .setSkeleton(jointRoot)
    .addJoint(jointA)
    .addJoint(jointB)
    .setInverseBindMatrices(inverseBindAccessor);

  const skinnedNode = document.createNode("SkinnedNode").setMesh(skinnedMesh).setSkin(skin);
  const unrelatedNode = document.createNode("Unrelated").setMesh(unrelatedMesh);

  const inputAccessor = document.createAccessor().setType("SCALAR").setArray(new Float32Array([0, 1])).setBuffer(buffer);
  const outputAccessor = document.createAccessor().setType("VEC4").setArray(new Float32Array(8)).setBuffer(buffer);
  const sampler = document.createAnimationSampler().setInput(inputAccessor).setOutput(outputAccessor).setInterpolation("LINEAR");
  const channel = document.createAnimationChannel().setTargetNode(jointB).setTargetPath("rotation").setSampler(sampler);
  document.createAnimation("BoneWiggle").addSampler(sampler).addChannel(channel);

  // A SECOND, independent skin/joint (own separate branch) whose node is
  // never selected in the tests below -- proves the fix is scoped to the
  // skins of SELECTED nodes only, never a blanket "preserve every skin
  // joint in the document" over-reach.
  const otherJointC = document.createNode("OtherJointC");
  const otherSkin = document.createSkin("OtherSkin").addJoint(otherJointC);
  const otherSkinnedNode = document.createNode("OtherSkinnedNode").setMesh(otherSkinnedMesh).setSkin(otherSkin);

  const scene = document.createScene("Scene");
  scene.addChild(jointRoot);
  scene.addChild(skinnedNode);
  scene.addChild(unrelatedNode);
  scene.addChild(otherJointC);
  scene.addChild(otherSkinnedNode);

  return {
    document,
    jointRoot,
    jointA,
    jointB,
    skinnedNode,
    skinnedMesh,
    skin,
    unrelatedNode,
    unrelatedMesh,
    otherJointC,
    otherSkinnedNode,
  };
}

void test("selecting a skinned node preserves its skin's joints and explicit skeleton root, even though they live outside its own transform ancestor chain", () => {
  const fixture = buildSkinFixture();
  const allNodes = fixture.document.getRoot().listNodes();
  const selection = new Set<number>([allNodes.indexOf(fixture.skinnedNode)]);

  pruneDocumentToSelectedNodes(fixture.document, selection);

  const remainingNodes = fixture.document.getRoot().listNodes();
  assert.ok(remainingNodes.includes(fixture.skinnedNode), "the selected skinned node itself must survive");
  assert.ok(remainingNodes.includes(fixture.jointRoot), "the skin's explicit skeleton root must survive even though it is not an ancestor of the skinned node");
  assert.ok(remainingNodes.includes(fixture.jointA), "a skin joint must survive even though it is not an ancestor of the skinned node");
  assert.ok(remainingNodes.includes(fixture.jointB), "a nested skin joint must survive via its own ancestor chain (jointA -> jointRoot)");

  assert.equal(fixture.skinnedNode.getSkin(), fixture.skin, "the selected node's own skin must be left completely untouched");
  assert.deepEqual(fixture.skin.listJoints(), [fixture.jointA, fixture.jointB], "the skin's own joint list must be unchanged -- no silently dropped joints");
  assert.equal(fixture.skin.getSkeleton(), fixture.jointRoot);
});

void test("a joint preserved only because a selected node's skin references it is stripped of its own mesh/camera/skin like any other pass-through node", () => {
  const fixture = buildSkinFixture();
  const allNodes = fixture.document.getRoot().listNodes();
  const selection = new Set<number>([allNodes.indexOf(fixture.skinnedNode)]);

  pruneDocumentToSelectedNodes(fixture.document, selection);

  assert.equal(fixture.jointRoot.getMesh(), null);
  assert.equal(fixture.jointA.getMesh(), null);
  assert.equal(fixture.jointB.getMesh(), null);
});

void test("selecting a skinned node keeps the animation channel targeting its still-preserved joint (no longer misclassified as targeting removed content)", () => {
  const fixture = buildSkinFixture();
  const allNodes = fixture.document.getRoot().listNodes();
  const selection = new Set<number>([allNodes.indexOf(fixture.skinnedNode)]);

  pruneDocumentToSelectedNodes(fixture.document, selection);

  const animations = fixture.document.getRoot().listAnimations();
  assert.equal(animations.length, 1, "the skeletal animation must survive now that its target joint is preserved");
  const animation = animations[0];
  assert.ok(animation !== undefined);
  const channels = animation.listChannels();
  assert.equal(channels.length, 1);
  assert.equal(channels[0]?.getTargetNode(), fixture.jointB);
});

void test("skin-joint preservation is scoped to selected nodes only: an unselected skinned node's own joint is still fully removed", () => {
  const fixture = buildSkinFixture();
  const allNodes = fixture.document.getRoot().listNodes();
  // Select the FIRST skinned node only -- otherSkinnedNode (and its own
  // joint, otherJointC) are never selected here.
  const selection = new Set<number>([allNodes.indexOf(fixture.skinnedNode)]);

  pruneDocumentToSelectedNodes(fixture.document, selection);

  const remainingNodes = fixture.document.getRoot().listNodes();
  assert.ok(!remainingNodes.includes(fixture.otherSkinnedNode), "an unselected skinned node must still be fully removed");
  assert.ok(!remainingNodes.includes(fixture.otherJointC), "a joint belonging only to an unselected node's skin must still be fully removed -- this fix must not preserve every skin joint in the document");
  assert.ok(!remainingNodes.includes(fixture.unrelatedNode), "a plain unrelated node must still be fully removed, proving the fix did not disable ordinary pruning");
});

// ---------------------------------------------------------------------------
// GLB buffer consolidation (2026-09-22 correction) -- see this module's own
// top doc comment, "GLB BUFFER CONSOLIDATION". Real regression test for the
// exact, real, material blocker reported against the ~87 MB acceptance-
// target source: "the subset preview job failed: GLB must have 0-1
// buffers." Empirically reproduces the bug at the exact level it was
// found (`new NodeIO().writeBinary(document)` throwing) and proves the
// fix, never merely trusting `pruneDocumentToSelectedNodes`'s own
// reported `buffersConsolidated` flag alone.
// ---------------------------------------------------------------------------

interface MultiBufferFixture {
  readonly document: Document;
  readonly nodeA: Node;
  readonly nodeB: Node;
  readonly nodeUnselected: Node;
  readonly arrayA: Float32Array;
  readonly arrayB: Float32Array;
}

/**
 * THREE separate `Buffer` objects -- one per node's own accessor -- the
 * same shape a standalone multi-buffer/external-resource `.gltf` source
 * declares (never one shared buffer, unlike every other fixture in this
 * file). `nodeA`/`nodeB` are both selected below, so their two distinct
 * buffers both survive ordinary pruning; `nodeUnselected`'s own third
 * buffer is expected to be swept away entirely by the pre-existing
 * orphan sweep, before consolidation ever runs -- proving consolidation
 * only ever touches buffers real KEPT accessors still reference, never
 * resurrecting an already-orphaned one.
 */
function buildMultiBufferFixture(): MultiBufferFixture {
  const document = new Document();

  const bufferA = document.createBuffer("BufferA");
  const bufferB = document.createBuffer("BufferB");
  const bufferUnselected = document.createBuffer("BufferUnselected");

  const arrayA = new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]);
  const arrayB = new Float32Array([0, 0, 1, 1, 0, 1, 0, 1, 1]);
  const arrayUnselected = new Float32Array([2, 2, 2, 3, 2, 2, 2, 3, 2]);

  const accessorA = document.createAccessor("AccessorA").setType("VEC3").setArray(arrayA).setBuffer(bufferA);
  const accessorB = document.createAccessor("AccessorB").setType("VEC3").setArray(arrayB).setBuffer(bufferB);
  const accessorUnselected = document
    .createAccessor("AccessorUnselected")
    .setType("VEC3")
    .setArray(arrayUnselected)
    .setBuffer(bufferUnselected);

  const meshA = document.createMesh("MeshA").addPrimitive(document.createPrimitive().setAttribute("POSITION", accessorA));
  const meshB = document.createMesh("MeshB").addPrimitive(document.createPrimitive().setAttribute("POSITION", accessorB));
  const meshUnselected = document
    .createMesh("MeshUnselected")
    .addPrimitive(document.createPrimitive().setAttribute("POSITION", accessorUnselected));

  const nodeA = document.createNode("NodeA").setMesh(meshA);
  const nodeB = document.createNode("NodeB").setMesh(meshB);
  const nodeUnselected = document.createNode("NodeUnselected").setMesh(meshUnselected);

  const scene = document.createScene("Scene");
  scene.addChild(nodeA);
  scene.addChild(nodeB);
  scene.addChild(nodeUnselected);

  return { document, nodeA, nodeB, nodeUnselected, arrayA, arrayB };
}

void test(
  "pruning a subset whose kept accessors span more than one original Buffer consolidates them into exactly one, reports buffersConsolidated: true, and no longer throws \"GLB must have 0-1 buffers\" from io.writeBinary()",
  async () => {
    const fixture = buildMultiBufferFixture();
    const allNodes = fixture.document.getRoot().listNodes();
    const selection = new Set<number>([allNodes.indexOf(fixture.nodeA), allNodes.indexOf(fixture.nodeB)]);

    assert.equal(fixture.document.getRoot().listBuffers().length, 3, "sanity check: the fixture starts with three genuinely distinct buffers");

    const result = pruneDocumentToSelectedNodes(fixture.document, selection);

    assert.equal(result.buffersConsolidated, true, "two distinct original buffers survived ordinary pruning, so consolidation must have run");
    assert.equal(fixture.document.getRoot().listBuffers().length, 1, "exactly one Buffer must remain after consolidation");
    assert.equal(fixture.document.getRoot().listAccessors().length, 2, "both kept accessors must still exist, untouched in every way except their Buffer assignment");
    for (const accessor of fixture.document.getRoot().listAccessors()) {
      assert.equal(accessor.getBuffer(), fixture.document.getRoot().listBuffers()[0], "every surviving accessor must now point at the single consolidated buffer");
    }

    // This is the EXACT empirical reproduction of the real, reported
    // bug ("the subset preview job failed: GLB must have 0-1 buffers")
    // -- before this correction, this call threw for any Document left
    // with more than one Buffer, no matter how small or valid.
    const glbBytes = await new NodeIO().writeBinary(fixture.document);
    assert.ok(glbBytes instanceof Uint8Array);
    assert.ok(glbBytes.byteLength > 0);

    // Empirical re-parse: prove consolidation is genuinely lossless,
    // not merely non-throwing -- both nodes' own position data must
    // survive byte-for-byte.
    const reparsed = await new NodeIO().readBinary(glbBytes);
    const reparsedRoot = reparsed.getRoot();
    assert.equal(reparsedRoot.listBuffers().length, 1);
    const reparsedMeshes = new Map(reparsedRoot.listMeshes().map((mesh) => [mesh.getName(), mesh] as const));
    const reparsedArrayA = Array.from(reparsedMeshes.get("MeshA")?.listPrimitives()[0]?.getAttribute("POSITION")?.getArray() ?? []);
    const reparsedArrayB = Array.from(reparsedMeshes.get("MeshB")?.listPrimitives()[0]?.getAttribute("POSITION")?.getArray() ?? []);
    assert.deepEqual(reparsedArrayA, Array.from(fixture.arrayA), "NodeA's own position data must survive byte-for-byte through consolidation and a real GLB round-trip");
    assert.deepEqual(reparsedArrayB, Array.from(fixture.arrayB), "NodeB's own position data must survive byte-for-byte through consolidation and a real GLB round-trip");
    assert.equal(reparsedMeshes.has("MeshUnselected"), false, "the unselected node's own mesh/buffer must remain fully removed, never resurrected by consolidation");
  },
);

void test("pruning a subset whose kept accessors originate from a single Buffer leaves buffersConsolidated: false and the Buffer object itself untouched (the ordinary, already-tested .glb case)", () => {
  const fixture = buildFixture();
  const originalBuffer = fixture.document.getRoot().listBuffers()[0];
  assert.ok(originalBuffer !== undefined);

  const result = pruneDocumentToSelectedNodes(fixture.document, fixture.selectedNodeIndices);

  assert.equal(result.buffersConsolidated, false, "this fixture only ever declared one buffer, so consolidation must be a no-op");
  assert.equal(fixture.document.getRoot().listBuffers().length, 1);
  assert.equal(fixture.document.getRoot().listBuffers()[0], originalBuffer, "the original single Buffer object must be left completely untouched, never replaced");
});
