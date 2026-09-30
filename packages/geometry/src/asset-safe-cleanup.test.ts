/**
 * RSP-6G-B1 test group ASC-P*: the pure Asset-Safe Cleanup planner
 * (`planAssetSafeCleanup`) exercised in isolation over hand-built snapshots
 * -- no glTF-Transform Document, no I/O. The Document-level application,
 * idempotence, and source-immutability proofs live in
 * `packages/intake`'s `asset-safe-cleanup-adapter.test.ts`.
 */
import { test } from "node:test";
import assert from "node:assert/strict";

import {
  ASSET_SAFE_CLEANUP_PLAN_VERSION,
  ASSET_SAFE_CLEANUP_SNAPSHOT_VERSION,
  accessorReferrerRoleSignature,
  findAssetSafeCleanupPlanInvalidity,
  findAssetSafeCleanupSnapshotInvalidity,
  listAssetSafeCleanupMutations,
  planAssetSafeCleanup,
} from "./index.ts";
import type {
  AssetSafeCleanupAccessorFact,
  AssetSafeCleanupAccessorReferrer,
  AssetSafeCleanupImageFact,
  AssetSafeCleanupMaterialFact,
  AssetSafeCleanupPlan,
  AssetSafeCleanupSnapshot,
} from "./index.ts";

const POSITION_ROLE = (meshIndex: number): AssetSafeCleanupAccessorReferrer => ({
  kind: "PRIMITIVE_ATTRIBUTE",
  semantic: "POSITION",
  meshIndex,
});

function accessor(index: number, overrides: Partial<AssetSafeCleanupAccessorFact> = {}): AssetSafeCleanupAccessorFact {
  return {
    index,
    name: "",
    componentType: 5126,
    elementType: "VEC3",
    normalized: false,
    count: 3,
    minMaxKey: "min:0,0,0|max:1,1,1",
    sparse: false,
    contentHash: `sha256:unique-${String(index)}`,
    byteLength: 36,
    extrasKey: null,
    extensionNames: [],
    referrers: [POSITION_ROLE(index)],
    ...overrides,
  };
}

/** Byte-identical content shared by every `dup(...)` accessor. */
function dup(index: number, overrides: Partial<AssetSafeCleanupAccessorFact> = {}): AssetSafeCleanupAccessorFact {
  return accessor(index, { contentHash: "sha256:shared-content", ...overrides });
}

const ANIM_INPUT_ROLE: AssetSafeCleanupAccessorReferrer = { kind: "ANIMATION_SAMPLER_INPUT" };
const ANIM_OUTPUT_ROLE: AssetSafeCleanupAccessorReferrer = { kind: "ANIMATION_SAMPLER_OUTPUT", targetPath: "translation" };
const SKIN_IBM_ROLE: AssetSafeCleanupAccessorReferrer = { kind: "SKIN_INVERSE_BIND_MATRICES" };

/**
 * Byte-identical content in a role that is READ-ONLY downstream (animation
 * sampler input): the only accessor kind B1 may dedup. Geometry-role
 * duplicates (`dup`) are alias hazards -- see ASC-P9.
 */
function animDup(index: number, overrides: Partial<AssetSafeCleanupAccessorFact> = {}): AssetSafeCleanupAccessorFact {
  return dup(index, { referrers: [ANIM_INPUT_ROLE], ...overrides });
}

function image(index: number, overrides: Partial<AssetSafeCleanupImageFact> = {}): AssetSafeCleanupImageFact {
  return {
    index,
    name: "",
    uri: "",
    mimeType: "image/png",
    contentHash: `sha256:image-${String(index)}`,
    byteLength: 100,
    extrasKey: null,
    extensionNames: [],
    referencingMaterialIndices: [0],
    hasUnknownReferrer: false,
    ...overrides,
  };
}

function material(index: number, overrides: Partial<AssetSafeCleanupMaterialFact> = {}): AssetSafeCleanupMaterialFact {
  return {
    index,
    name: "",
    referrerCount: 1,
    hasUnknownReferrer: false,
    extrasKey: null,
    extensionNames: [],
    duplicateSignature: `sig-${String(index)}`,
    ...overrides,
  };
}

function snapshot(overrides: Partial<AssetSafeCleanupSnapshot> = {}): AssetSafeCleanupSnapshot {
  return {
    snapshotVersion: ASSET_SAFE_CLEANUP_SNAPSHOT_VERSION,
    observedExtensionNames: [],
    registeredExtensionNames: ["KHR_lights_punctual", "KHR_materials_unlit"],
    accessors: [],
    images: [],
    materials: [],
    textureDeclarations: [],
    samplers: [],
    meshes: [],
    cameras: [],
    lights: [],
    skins: [],
    primitiveCount: 0,
    nodeCount: 0,
    sceneCount: 0,
    animationCount: 0,
    ...overrides,
  };
}

function plan(input: AssetSafeCleanupSnapshot): AssetSafeCleanupPlan {
  const result = planAssetSafeCleanup(input);
  assert.equal(result.status, "PLANNED", result.status === "INVALID_INPUT" ? result.reason : "");
  if (result.status !== "PLANNED") {
    throw new Error("unreachable");
  }
  return result.plan;
}

function itemFor(planned: AssetSafeCleanupPlan, locator: string) {
  return planned.items.filter((planItem) => planItem.locator === locator);
}

// ----- ACCESSORS -----------------------------------------------------------

void test("ASC-P1: an accessor with no non-root referrer is pruned AUTO_SAFE and its payload bytes are counted", () => {
  const planned = plan(snapshot({ accessors: [accessor(0, { referrers: [] }), accessor(1)] }));
  const [pruned] = itemFor(planned, "accessors[0]");
  assert.equal(pruned?.action, "PRUNE");
  assert.equal(pruned?.disposition, "AUTO_SAFE");
  assert.equal(pruned?.reasonCode, "UNREFERENCED_NO_NON_ROOT_REFERRER");
  assert.equal(pruned?.removedPayloadBytes, 36);
  assert.equal(itemFor(planned, "accessors[1]").length, 0);
  assert.equal(planned.totalPlannedRemovalCount, 1);
  assert.equal(planned.totalPlannedRemovedPayloadBytes, 36);
});

void test("ASC-P2: an accessor referenced in ANY semantic role is never pruned (POSITION, indices, morph, skin IBM, animation input/output, unknown)", () => {
  const roles: AssetSafeCleanupAccessorReferrer[] = [
    POSITION_ROLE(0),
    { kind: "PRIMITIVE_INDICES", meshIndex: 0 },
    { kind: "MORPH_TARGET_ATTRIBUTE", semantic: "POSITION", meshIndex: 0 },
    { kind: "SKIN_INVERSE_BIND_MATRICES" },
    { kind: "ANIMATION_SAMPLER_INPUT" },
    { kind: "ANIMATION_SAMPLER_OUTPUT", targetPath: "translation" },
    { kind: "UNKNOWN", parentType: "SomeExtensionProperty" },
  ];
  const planned = plan(snapshot({ accessors: roles.map((role, index) => accessor(index, { referrers: [role] })) }));
  assert.equal(listAssetSafeCleanupMutations(planned).length, 0);
  assert.equal(planned.items.filter((planItem) => planItem.action === "PRUNE").length, 0);
});

void test("ASC-P3: an unreferenced accessor carrying extras or an extension payload is NOT_PROVEN_SAFE, never pruned", () => {
  const planned = plan(
    snapshot({
      accessors: [
        accessor(0, { referrers: [], extrasKey: '{"a":1}' }),
        accessor(1, { referrers: [], extensionNames: ["KHR_x"] }),
      ],
    }),
  );
  assert.deepEqual(
    planned.items.map((planItem) => [planItem.locator, planItem.disposition, planItem.reasonCode]),
    [
      ["accessors[0]", "NOT_PROVEN_SAFE", "EXTRAS_PRESENT"],
      ["accessors[1]", "NOT_PROVEN_SAFE", "EXTENSION_PAYLOAD_PRESENT"],
    ],
  );
  assert.equal(listAssetSafeCleanupMutations(planned).length, 0);
});

void test("ASC-P4: a true duplicate of a read-only-downstream accessor is deduped with the LOWEST source index as survivor, every drop recorded", () => {
  const planned = plan(snapshot({ accessors: [accessor(0), animDup(1), animDup(2), animDup(3)] }));
  // accessor 0 is unique; 1..3 are byte-identical animation-sampler-input members.
  const survivor = planned.items.find((planItem) => planItem.action === "DEDUP_SURVIVOR");
  assert.equal(survivor?.sourceIndex, 1);
  assert.deepEqual(survivor?.absorbedIndices, [2, 3]);
  const drops = planned.items.filter((planItem) => planItem.action === "DEDUP_DROP");
  assert.deepEqual(
    drops.map((planItem) => [planItem.sourceIndex, planItem.survivorIndex, planItem.removedPayloadBytes]),
    [
      [2, 1, 36],
      [3, 1, 36],
    ],
  );
  assert.equal(planned.totalPlannedRemovedPayloadBytes, 72);
});

void test("ASC-P5: a sparse accessor is never deduped even when its dense content is byte-identical", () => {
  const planned = plan(snapshot({ accessors: [animDup(0), animDup(1, { sparse: true })] }));
  assert.equal(listAssetSafeCleanupMutations(planned).length, 0);
  assert.deepEqual(
    itemFor(planned, "accessors[1]").map((planItem) => planItem.reasonCode),
    ["SPARSE_ACCESSOR"],
  );
});

void test("ASC-P6: byte-identical accessors with DIFFERENT referrer-role signatures are not deduped", () => {
  const planned = plan(
    snapshot({
      accessors: [
        dup(0, { referrers: [ANIM_INPUT_ROLE] }),
        dup(1, { referrers: [ANIM_OUTPUT_ROLE] }),
      ],
    }),
  );
  assert.equal(listAssetSafeCleanupMutations(planned).length, 0);
  assert.deepEqual(
    planned.items.map((planItem) => planItem.reasonCode),
    ["REFERRER_ROLE_SIGNATURE_MISMATCH", "REFERRER_ROLE_SIGNATURE_MISMATCH"],
  );
  assert.notEqual(accessorReferrerRoleSignature([ANIM_INPUT_ROLE]), accessorReferrerRoleSignature([ANIM_OUTPUT_ROLE]));
  assert.notEqual(
    accessorReferrerRoleSignature([POSITION_ROLE(0)]),
    accessorReferrerRoleSignature([{ kind: "PRIMITIVE_ATTRIBUTE", semantic: "NORMAL", meshIndex: 0 }]),
  );
});

void test("ASC-P7: name/extras mismatch or an extension payload on byte-identical accessors is NOT_PROVEN_SAFE", () => {
  const nameMismatch = plan(snapshot({ accessors: [animDup(0, { name: "a" }), animDup(1, { name: "b" })] }));
  assert.equal(listAssetSafeCleanupMutations(nameMismatch).length, 0);
  assert.deepEqual(nameMismatch.items.map((planItem) => planItem.reasonCode), ["METADATA_MISMATCH", "METADATA_MISMATCH"]);

  const extrasMismatch = plan(snapshot({ accessors: [animDup(0, { extrasKey: '{"a":1}' }), animDup(1)] }));
  assert.equal(listAssetSafeCleanupMutations(extrasMismatch).length, 0);

  const extension = plan(snapshot({ accessors: [animDup(0), animDup(1, { extensionNames: ["KHR_x"] })] }));
  assert.equal(listAssetSafeCleanupMutations(extension).length, 0);
  assert.deepEqual(itemFor(extension, "accessors[1]").map((planItem) => planItem.reasonCode), ["EXTENSION_PAYLOAD_PRESENT"]);

  // Identical (equal) non-empty extras ARE compatible.
  const equalExtras = plan(snapshot({ accessors: [animDup(0, { extrasKey: '{"a":1}' }), animDup(1, { extrasKey: '{"a":1}' })] }));
  assert.equal(listAssetSafeCleanupMutations(equalExtras).length, 1);
});

void test("ASC-P8: identical content differing in componentType/normalized/count/min-max never groups", () => {
  const planned = plan(
    snapshot({
      accessors: [
        animDup(0),
        animDup(1, { componentType: 5123 }),
        animDup(2, { normalized: true }),
        animDup(3, { count: 4 }),
        animDup(4, { minMaxKey: "other" }),
        animDup(5, { elementType: "VEC4" }),
      ],
    }),
  );
  assert.equal(planned.items.length, 0);
});

void test("ASC-P9: B1 never CREATES sharing for downstream-mutable geometry -- byte-identical accessors with primitive-attribute / index / morph-target referrers are NOT_PROVEN_SAFE (DOWNSTREAM_MUTATION_ALIASING_HAZARD), same-mesh or cross-mesh", () => {
  const attribute = (semantic: string, meshIndex: number): AssetSafeCleanupAccessorReferrer => ({
    kind: "PRIMITIVE_ATTRIBUTE",
    semantic,
    meshIndex,
  });
  const cases: ReadonlyArray<readonly [string, AssetSafeCleanupAccessorReferrer, AssetSafeCleanupAccessorReferrer]> = [
    ["POSITION cross-mesh", POSITION_ROLE(0), POSITION_ROLE(1)],
    ["POSITION same-mesh", POSITION_ROLE(0), POSITION_ROLE(0)],
    ["NORMAL cross-mesh", attribute("NORMAL", 0), attribute("NORMAL", 1)],
    ["TEXCOORD_0 cross-mesh", attribute("TEXCOORD_0", 0), attribute("TEXCOORD_0", 1)],
    ["indices cross-mesh", { kind: "PRIMITIVE_INDICES", meshIndex: 0 }, { kind: "PRIMITIVE_INDICES", meshIndex: 1 }],
    [
      "morph target cross-mesh",
      { kind: "MORPH_TARGET_ATTRIBUTE", semantic: "POSITION", meshIndex: 0 },
      { kind: "MORPH_TARGET_ATTRIBUTE", semantic: "POSITION", meshIndex: 1 },
    ],
  ];
  for (const [label, first, second] of cases) {
    const planned = plan(snapshot({ accessors: [dup(0, { referrers: [first] }), dup(1, { referrers: [second] })] }));
    assert.equal(listAssetSafeCleanupMutations(planned).length, 0, label);
    assert.equal(planned.totalPlannedRemovedPayloadBytes, 0, label);
    assert.deepEqual(
      planned.items.map((planItem) => [planItem.locator, planItem.action, planItem.disposition, planItem.reasonCode]),
      [
        ["accessors[0]", "RETAIN_NOT_PROVEN_SAFE", "NOT_PROVEN_SAFE", "DOWNSTREAM_MUTATION_ALIASING_HAZARD"],
        ["accessors[1]", "RETAIN_NOT_PROVEN_SAFE", "NOT_PROVEN_SAFE", "DOWNSTREAM_MUTATION_ALIASING_HAZARD"],
      ],
      label,
    );
  }
  // ANY geometry referrer taints the accessor, even alongside a read-only role.
  const mixed = plan(
    snapshot({
      accessors: [
        dup(0, { referrers: [ANIM_INPUT_ROLE, POSITION_ROLE(0)] }),
        dup(1, { referrers: [ANIM_INPUT_ROLE, POSITION_ROLE(1)] }),
      ],
    }),
  );
  assert.equal(listAssetSafeCleanupMutations(mixed).length, 0);
  assert.deepEqual(mixed.items.map((planItem) => planItem.reasonCode), [
    "DOWNSTREAM_MUTATION_ALIASING_HAZARD",
    "DOWNSTREAM_MUTATION_ALIASING_HAZARD",
  ]);
  // A geometry-owned accessor is never absorbed into (or absorbs) a read-only twin.
  const oneSided = plan(snapshot({ accessors: [dup(0, { referrers: [POSITION_ROLE(0)] }), animDup(1)] }));
  assert.equal(listAssetSafeCleanupMutations(oneSided).length, 0);
  assert.deepEqual(
    oneSided.items.map((planItem) => [planItem.locator, planItem.reasonCode]),
    [["accessors[0]", "DOWNSTREAM_MUTATION_ALIASING_HAZARD"]],
  );
  // Existing source sharing is not the target: one accessor with two geometry referrers is left alone.
  const alreadyShared = plan(snapshot({ accessors: [accessor(0, { referrers: [POSITION_ROLE(0), POSITION_ROLE(1)] })] }));
  assert.equal(alreadyShared.items.length, 0);
});

void test("ASC-P21: accessors that are READ-ONLY downstream (skin inverse-bind matrices, animation sampler input/output) still dedup AUTO_SAFE with the lowest index as survivor", () => {
  for (const role of [SKIN_IBM_ROLE, ANIM_INPUT_ROLE, ANIM_OUTPUT_ROLE]) {
    const planned = plan(snapshot({ accessors: [dup(0, { referrers: [role] }), dup(1, { referrers: [role] })] }));
    assert.deepEqual(
      planned.items.map((planItem) => [planItem.locator, planItem.action, planItem.disposition, planItem.reasonCode]),
      [
        ["accessors[0]", "DEDUP_SURVIVOR", "AUTO_SAFE", "DEDUP_SURVIVOR_LOWEST_INDEX"],
        ["accessors[1]", "DEDUP_DROP", "AUTO_SAFE", "IDENTICAL_CONTENT_SAME_ROLE_SIGNATURE"],
      ],
      role.kind,
    );
    assert.equal(planned.totalPlannedRemovedPayloadBytes, 36);
  }
});

void test("ASC-P10: an accessor with multiple referrers keeps all of them (shared-accessor relationship) -- prune never fires, dedup keeps the survivor's referrers unchanged", () => {
  const shared = accessor(0, { referrers: [POSITION_ROLE(0), POSITION_ROLE(1)] });
  const planned = plan(snapshot({ accessors: [shared] }));
  assert.equal(planned.items.length, 0);
});

// ----- IMAGES / MATERIALS ----------------------------------------------------

void test("ASC-P11: an unreferenced image is pruned; a referenced image is retained", () => {
  const planned = plan(
    snapshot({
      materials: [material(0)],
      images: [image(0, { referencingMaterialIndices: [] }), image(1, { referencingMaterialIndices: [0] })],
    }),
  );
  const pruned = itemFor(planned, "images[0]");
  assert.equal(pruned[0]?.action, "PRUNE");
  assert.equal(pruned[0]?.removedPayloadBytes, 100);
  assert.equal(itemFor(planned, "images[1]").length, 0);
});

void test("ASC-P12: identical encoded bytes + mimeType + compatible metadata dedup images (lowest index survives); different mimeType or metadata never dedups", () => {
  const same = plan(
    snapshot({
      materials: [material(0), material(1)],
      images: [
        image(0, { contentHash: "sha256:same", referencingMaterialIndices: [0] }),
        image(1, { contentHash: "sha256:same", referencingMaterialIndices: [1] }),
      ],
    }),
  );
  assert.deepEqual(
    same.items.map((planItem) => [planItem.action, planItem.sourceIndex, planItem.survivorIndex]),
    [
      ["DEDUP_SURVIVOR", 0, null],
      ["DEDUP_DROP", 1, 0],
    ],
  );
  const mime = plan(
    snapshot({
      materials: [material(0), material(1)],
      images: [
        image(0, { contentHash: "sha256:same", referencingMaterialIndices: [0] }),
        image(1, { contentHash: "sha256:same", mimeType: "image/jpeg", referencingMaterialIndices: [1] }),
      ],
    }),
  );
  assert.equal(listAssetSafeCleanupMutations(mime).length, 0);
  assert.deepEqual(mime.items.map((planItem) => planItem.reasonCode), ["MIME_TYPE_MISMATCH", "MIME_TYPE_MISMATCH"]);
  for (const mismatched of [{ name: "b" }, { uri: "b.png" }, { extrasKey: '{"x":1}' }]) {
    const meta = plan(
      snapshot({
        materials: [material(0), material(1)],
        images: [
          image(0, { contentHash: "sha256:same", referencingMaterialIndices: [0] }),
          image(1, { contentHash: "sha256:same", referencingMaterialIndices: [1], ...mismatched }),
        ],
      }),
    );
    assert.equal(listAssetSafeCleanupMutations(meta).length, 0);
    assert.deepEqual(meta.items.map((planItem) => planItem.reasonCode), ["METADATA_MISMATCH", "METADATA_MISMATCH"]);
  }
});

void test("ASC-P13: an unreferenced image with extras (or an extension payload) fails closed; an unknown referrer blocks prune AND dedup", () => {
  const planned = plan(
    snapshot({
      materials: [material(0)],
      images: [
        image(0, { referencingMaterialIndices: [], extrasKey: '{"a":1}' }),
        image(1, { referencingMaterialIndices: [], extensionNames: ["EXT_texture_webp"] }),
        image(2, { referencingMaterialIndices: [], hasUnknownReferrer: true }),
        image(3, { contentHash: "sha256:dupe", referencingMaterialIndices: [0], hasUnknownReferrer: true }),
        image(4, { contentHash: "sha256:dupe", referencingMaterialIndices: [0] }),
      ],
    }),
  );
  assert.equal(listAssetSafeCleanupMutations(planned).length, 0);
  assert.deepEqual(
    planned.items.map((planItem) => [planItem.locator, planItem.reasonCode]),
    [
      ["images[0]", "EXTRAS_PRESENT"],
      ["images[1]", "EXTENSION_PAYLOAD_PRESENT"],
      ["images[2]", "UNKNOWN_REFERRER"],
      ["images[3]", "UNKNOWN_REFERRER"],
    ],
  );
});

void test("ASC-P14: an unreferenced material is pruned and its exclusively-owned image cascades; duplicate materials are REPORTED, never merged", () => {
  const planned = plan(
    snapshot({
      materials: [
        material(0, { referrerCount: 0, duplicateSignature: "a" }),
        material(1, { duplicateSignature: "same" }),
        material(2, { duplicateSignature: "same" }),
      ],
      images: [
        image(0, { referencingMaterialIndices: [0] }),
        image(1, { referencingMaterialIndices: [0, 1] }),
      ],
    }),
  );
  assert.deepEqual(
    planned.items.map((planItem) => [planItem.locator, planItem.action, planItem.disposition, planItem.reasonCode]),
    [
      ["images[0]", "PRUNE", "AUTO_SAFE", "UNREFERENCED_AFTER_CASCADE"],
      ["materials[0]", "PRUNE", "AUTO_SAFE", "UNREFERENCED_NO_NON_ROOT_REFERRER"],
      ["materials[2]", "REPORT_DUPLICATE", "REPORT_ONLY", "DUPLICATE_REPORT_ONLY"],
    ],
  );
  const duplicate = itemFor(planned, "materials[2]")[0];
  assert.equal(duplicate?.survivorIndex, 1);
  // images[1] is still referenced by materials[1] and is retained.
  assert.equal(itemFor(planned, "images[1]").length, 0);
});

void test("ASC-P15: a referenced material, or an unreferenced one with extras/extension payload/unknown parent, is never pruned", () => {
  const planned = plan(
    snapshot({
      materials: [
        material(0),
        material(1, { referrerCount: 0, extrasKey: '{"a":1}' }),
        material(2, { referrerCount: 0, extensionNames: ["KHR_materials_unlit"] }),
        material(3, { referrerCount: 0, hasUnknownReferrer: true }),
      ],
    }),
  );
  assert.equal(listAssetSafeCleanupMutations(planned).length, 0);
  assert.deepEqual(
    planned.items.filter((planItem) => planItem.action === "RETAIN_NOT_PROVEN_SAFE").map((planItem) => planItem.reasonCode),
    ["EXTRAS_PRESENT", "EXTENSION_PAYLOAD_PRESENT", "UNKNOWN_REFERRER"],
  );
});

void test("ASC-P16: texture declarations and samplers are report-only (never Document entities); duplicate samplers are reported, never merged", () => {
  const planned = plan(
    snapshot({
      textureDeclarations: [
        { index: 0, referenced: true },
        { index: 1, referenced: false },
      ],
      samplers: [
        { index: 0, referencedByTextureCount: 1, signature: "s" },
        { index: 1, referencedByTextureCount: 0, signature: "s" },
      ],
    }),
  );
  assert.equal(listAssetSafeCleanupMutations(planned).length, 0);
  assert.equal(planned.items.every((planItem) => planItem.disposition === "REPORT_ONLY"), true);
  assert.deepEqual(
    planned.items.map((planItem) => [planItem.locator, planItem.action, planItem.reasonCode]),
    [
      ["textures[1]", "REPORT_UNREFERENCED", "NOT_REPRESENTED_IN_DOCUMENT_GRAPH"],
      ["samplers[1]", "REPORT_UNREFERENCED", "NOT_REPRESENTED_IN_DOCUMENT_GRAPH"],
      ["samplers[1]", "REPORT_DUPLICATE", "DUPLICATE_REPORT_ONLY"],
    ],
  );
});

// ----- OPAQUE EXTENSIONS -------------------------------------------------------

void test("ASC-P17: ANY unregistered observed extension degrades every AUTO_SAFE item to NOT_PROVEN_SAFE and records names + affected classes", () => {
  const base = {
    materials: [material(0, { referrerCount: 0 })],
    accessors: [accessor(0, { referrers: [] }), animDup(1), animDup(2)],
    images: [image(0, { referencingMaterialIndices: [] })],
  };
  const open = plan(snapshot(base));
  assert.equal(listAssetSafeCleanupMutations(open).length, 4);
  const blocked = plan(snapshot({ ...base, observedExtensionNames: ["EXT_zzz", "KHR_lights_punctual", "KHR_texture_basisu"] }));
  assert.equal(listAssetSafeCleanupMutations(blocked).length, 0);
  assert.equal(blocked.opaqueExtensionBlock.blocked, true);
  assert.deepEqual(blocked.opaqueExtensionBlock.unregisteredExtensionNames, ["EXT_zzz", "KHR_texture_basisu"]);
  assert.deepEqual(blocked.opaqueExtensionBlock.affectedClasses, ["ACCESSOR", "IMAGE", "MATERIAL"]);
  assert.equal(blocked.opaqueExtensionBlock.reasonCode, "OPAQUE_EXTENSION_PRESENT");
  assert.equal(blocked.items.every((planItem) => planItem.disposition !== "AUTO_SAFE"), true);
  assert.equal(blocked.items.some((planItem) => planItem.action === "DEDUP_SURVIVOR"), false);
  assert.equal(blocked.items.filter((planItem) => planItem.reasonCode === "OPAQUE_EXTENSION_PRESENT").length, 4);
  assert.equal(blocked.totalPlannedRemovalCount, 0);
  // Registered-only observation does NOT block.
  const registeredOnly = plan(snapshot({ ...base, observedExtensionNames: ["KHR_lights_punctual"] }));
  assert.equal(registeredOnly.opaqueExtensionBlock.blocked, false);
  assert.equal(listAssetSafeCleanupMutations(registeredOnly).length, 4);
});

// ----- REPORT-ONLY / UNTOUCHED CLASSES ------------------------------------------

void test("ASC-P18: meshes/cameras/lights/skins are report-only; nodes/scenes/animations/primitives are counted but never mutated", () => {
  const planned = plan(
    snapshot({
      meshes: [
        { index: 0, referenced: true },
        { index: 1, referenced: false },
      ],
      cameras: [{ index: 0, referenced: false }],
      lights: [{ index: 0, referenced: false }],
      skins: [{ index: 0, referenced: false }],
      primitiveCount: 4,
      nodeCount: 5,
      sceneCount: 1,
      animationCount: 2,
    }),
  );
  assert.equal(listAssetSafeCleanupMutations(planned).length, 0);
  assert.equal(planned.items.every((planItem) => planItem.disposition === "REPORT_ONLY"), true);
  const summaries = new Map(planned.classSummaries.map((summary) => [summary.resourceClass, summary]));
  for (const [resourceClass, count] of [
    ["PRIMITIVE", 4],
    ["NODE", 5],
    ["SCENE", 1],
    ["ANIMATION", 2],
    ["MESH", 2],
  ] as const) {
    assert.equal(summaries.get(resourceClass)?.sourceCount, count);
    assert.equal(summaries.get(resourceClass)?.plannedAfterCount, count);
    assert.equal(summaries.get(resourceClass)?.plannedRemovalCount, 0);
  }
  assert.equal(summaries.get("MESH")?.reportOnlyCount, 1);
});

// ----- GENERAL -------------------------------------------------------------------

void test("ASC-P19: planning is deterministic, sorted (class, index, action rank), and reports exact per-class before/after counts", () => {
  const input = snapshot({
    materials: [material(0, { referrerCount: 0 })],
    accessors: [accessor(0, { referrers: [] }), accessor(1), animDup(2), animDup(3)],
    images: [image(0, { referencingMaterialIndices: [0] })],
  });
  const first = plan(input);
  const second = plan(input);
  assert.deepEqual(first, second);
  assert.equal(first.planVersion, ASSET_SAFE_CLEANUP_PLAN_VERSION);
  assert.deepEqual(
    first.items.map((planItem) => planItem.locator + ":" + planItem.action),
    [
      "accessors[0]:PRUNE",
      "accessors[2]:DEDUP_SURVIVOR",
      "accessors[3]:DEDUP_DROP",
      "images[0]:PRUNE",
      "materials[0]:PRUNE",
    ],
  );
  const accessorSummary = first.classSummaries.find((summary) => summary.resourceClass === "ACCESSOR");
  assert.equal(accessorSummary?.sourceCount, 4);
  assert.equal(accessorSummary?.plannedPruneCount, 1);
  assert.equal(accessorSummary?.plannedDedupDropCount, 1);
  assert.equal(accessorSummary?.plannedAfterCount, 2);
  assert.equal(accessorSummary?.plannedRemovedPayloadBytes, 72);
  assert.equal(first.classSummaries.length, 13);
});

void test("ASC-P20: snapshot and plan wire guards reject malformed values; a valid plan round-trips through structured clone", () => {
  const good = snapshot({ accessors: [accessor(0)] });
  assert.equal(findAssetSafeCleanupSnapshotInvalidity(good), undefined);
  assert.notEqual(findAssetSafeCleanupSnapshotInvalidity({ ...good, snapshotVersion: "x" }), undefined);
  assert.notEqual(findAssetSafeCleanupSnapshotInvalidity({ ...good, accessors: [accessor(1)] }), undefined);
  assert.notEqual(findAssetSafeCleanupSnapshotInvalidity({ ...good, observedExtensionNames: ["b", "a"] }), undefined);
  assert.notEqual(
    findAssetSafeCleanupSnapshotInvalidity({ ...good, accessors: [{ ...accessor(0), referrers: [{ kind: "BOGUS" }] }] }),
    undefined,
  );
  assert.notEqual(
    findAssetSafeCleanupSnapshotInvalidity({ ...good, images: [{ ...image(0), referencingMaterialIndices: [5] }] }),
    undefined,
  );
  const result = planAssetSafeCleanup({ ...good, snapshotVersion: "bad" as never });
  assert.equal(result.status, "INVALID_INPUT");

  const planned = plan(snapshot({ accessors: [accessor(0, { referrers: [] })] }));
  assert.equal(findAssetSafeCleanupPlanInvalidity(planned), undefined);
  assert.equal(findAssetSafeCleanupPlanInvalidity(structuredClone(planned)), undefined);
  assert.notEqual(findAssetSafeCleanupPlanInvalidity({ ...planned, planVersion: "x" }), undefined);
  assert.notEqual(
    findAssetSafeCleanupPlanInvalidity({ ...planned, items: [{ ...planned.items[0], locator: "accessors[9]" }] }),
    undefined,
  );
  assert.notEqual(
    findAssetSafeCleanupPlanInvalidity({
      ...planned,
      items: [{ ...planned.items[0], resourceClass: "MESH", locator: "meshes[0]", disposition: "AUTO_SAFE" }],
    }),
    undefined,
  );
});
