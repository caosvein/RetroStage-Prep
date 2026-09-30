/**
 * RSP-6G-B1 -- the pure Asset-Safe Cleanup planner.
 *
 * "B1: prove safe or leave the resource untouched." This module never
 * mutates anything: it turns an {@link AssetSafeCleanupSnapshot} (facts an
 * adapter projected from a parsed DERIVED Document -- never source bytes)
 * into an {@link AssetSafeCleanupPlan}. Only `AUTO_SAFE` items may be applied
 * by an adapter; every other outcome is either report-only or an explicit,
 * reason-coded `NOT_PROVEN_SAFE` retention.
 *
 * Proof table (RSP-6G-B CORR1 planning contract):
 *  - ACCESSOR prune: no non-root referrer of ANY kind (primitive attribute/
 *    indices, morph target attribute, skin inverse-bind matrices, animation
 *    sampler input/output, or an unclassified parent), no extras, no
 *    attached extension payload.
 *  - ACCESSOR dedup: identical content hash, componentType, elementType,
 *    normalized flag, count, min/max, not sparse, identical referrer-ROLE
 *    signature, equal name/extras, no extension payload, no unknown
 *    referrer, and NO downstream-mutable geometry referrer. B1 must never
 *    CREATE new accessor sharing for a domain a downstream stage mutates in
 *    place (RSP-6B rewrites primitive attribute and index accessors via
 *    `Accessor.setArray`): an accessor with ANY primitive-attribute,
 *    primitive-indices or morph-target-attribute referrer is retained as
 *    `NOT_PROVEN_SAFE` / `DOWNSTREAM_MUTATION_ALIASING_HAZARD`. Only
 *    accessors read-only downstream (animation sampler input/output, skin
 *    inverse-bind matrices) are dedup candidates. Survivor = lowest source
 *    index. Sharing that ALREADY exists in the source is never the target.
 *  - IMAGE prune: unreferenced (or referenced only by materials this same
 *    plan prunes), no extras, no extension payload. IMAGE dedup: identical
 *    ENCODED bytes + mimeType + equal name/uri/extras, no extension payload,
 *    no unknown referrer. Pixels are never decoded or re-encoded.
 *  - MATERIAL prune: unreferenced, no extras, no attached extension payload.
 *    Materials/textures/samplers are NEVER merged or deduplicated
 *    (duplicates are reported only).
 *  - MESH/PRIMITIVE/NODE/SCENE/CAMERA/LIGHT/SKIN/ANIMATION: never mutated
 *    (report-only at most) -- removing any of them would change a locator or
 *    index identity RSP-6G-B refuses to disturb.
 *  - Opaque-extension rule: ANY observed extension the worker did not
 *    register degrades every otherwise-AUTO_SAFE ACCESSOR/IMAGE/MATERIAL
 *    item to `NOT_PROVEN_SAFE` (`OPAQUE_EXTENSION_PRESENT`) -- an
 *    unregistered extension's payload is invisible to the derived Document
 *    and may reference any of those resources.
 */

import {
  ASSET_SAFE_CLEANUP_EVIDENCE_VERSION,
  ASSET_SAFE_CLEANUP_PLAN_VERSION,
  ASSET_SAFE_CLEANUP_SNAPSHOT_VERSION,
  RSP6GB_ASSET_SAFE_CLEANUP_IMPLEMENTATION_VERSION,
} from "./asset-safe-cleanup-version.ts";
import {
  ASSET_SAFE_CLEANUP_MUTABLE_CLASSES,
  ASSET_SAFE_CLEANUP_RESOURCE_CLASS_ORDER,
} from "./asset-safe-cleanup-types.ts";
import type {
  AssetSafeCleanupAccessorFact,
  AssetSafeCleanupAccessorReferrer,
  AssetSafeCleanupAction,
  AssetSafeCleanupClassSummary,
  AssetSafeCleanupDisposition,
  AssetSafeCleanupImageFact,
  AssetSafeCleanupMaterialFact,
  AssetSafeCleanupOpaqueExtensionBlock,
  AssetSafeCleanupPlan,
  AssetSafeCleanupPlanItem,
  AssetSafeCleanupPlanResult,
  AssetSafeCleanupReasonCode,
  AssetSafeCleanupResourceClass,
  AssetSafeCleanupSnapshot,
} from "./asset-safe-cleanup-types.ts";

// ---------------------------------------------------------------------------
// Vocabulary tables
// ---------------------------------------------------------------------------

const ACTION_RANK: Readonly<Record<AssetSafeCleanupAction, number>> = {
  PRUNE: 0,
  DEDUP_SURVIVOR: 1,
  DEDUP_DROP: 2,
  REPORT_UNREFERENCED: 3,
  REPORT_DUPLICATE: 4,
  RETAIN_NOT_PROVEN_SAFE: 5,
};

const ACTION_VALUES: ReadonlySet<string> = new Set(Object.keys(ACTION_RANK));
const DISPOSITION_VALUES: ReadonlySet<string> = new Set<AssetSafeCleanupDisposition>([
  "AUTO_SAFE",
  "REPORT_ONLY",
  "NOT_PROVEN_SAFE",
]);
const CLASS_VALUES: ReadonlySet<string> = new Set(ASSET_SAFE_CLEANUP_RESOURCE_CLASS_ORDER);
const REASON_VALUES: ReadonlySet<string> = new Set<AssetSafeCleanupReasonCode>([
  "UNREFERENCED_NO_NON_ROOT_REFERRER",
  "UNREFERENCED_AFTER_CASCADE",
  "IDENTICAL_CONTENT_SAME_ROLE_SIGNATURE",
  "IDENTICAL_IMAGE_BYTES_AND_MIME",
  "DEDUP_SURVIVOR_LOWEST_INDEX",
  "OPAQUE_EXTENSION_PRESENT",
  "SPARSE_ACCESSOR",
  "NO_PAYLOAD_AVAILABLE",
  "METADATA_MISMATCH",
  "EXTRAS_PRESENT",
  "EXTENSION_PAYLOAD_PRESENT",
  "REFERRER_ROLE_SIGNATURE_MISMATCH",
  "DOWNSTREAM_MUTATION_ALIASING_HAZARD",
  "UNKNOWN_REFERRER",
  "MIME_TYPE_MISMATCH",
  "NOT_REPRESENTED_IN_DOCUMENT_GRAPH",
  "LOCATOR_IDENTITY_PRESERVATION",
  "DUPLICATE_REPORT_ONLY",
]);

const LOCATOR_PREFIX: Readonly<Record<AssetSafeCleanupResourceClass, string>> = {
  ACCESSOR: "accessors",
  IMAGE: "images",
  MATERIAL: "materials",
  TEXTURE_DECLARATION: "textures",
  SAMPLER_DECLARATION: "samplers",
  MESH: "meshes",
  PRIMITIVE: "primitives",
  NODE: "nodes",
  SCENE: "scenes",
  CAMERA: "cameras",
  LIGHT: "lights",
  SKIN: "skins",
  ANIMATION: "animations",
};

/** The structural locator ("accessors[3]") of a source-indexed resource. */
export function assetSafeCleanupLocator(resourceClass: AssetSafeCleanupResourceClass, sourceIndex: number): string {
  return `${LOCATOR_PREFIX[resourceClass]}[${String(sourceIndex)}]`;
}

/** The location-free ROLE token of one accessor referrer (see {@link AssetSafeCleanupAccessorReferrer}). */
export function accessorReferrerRoleToken(referrer: AssetSafeCleanupAccessorReferrer): string {
  switch (referrer.kind) {
    case "PRIMITIVE_ATTRIBUTE":
      return `PRIMITIVE_ATTRIBUTE:${referrer.semantic}`;
    case "PRIMITIVE_INDICES":
      return "PRIMITIVE_INDICES";
    case "MORPH_TARGET_ATTRIBUTE":
      return `MORPH_TARGET_ATTRIBUTE:${referrer.semantic}`;
    case "SKIN_INVERSE_BIND_MATRICES":
      return "SKIN_INVERSE_BIND_MATRICES";
    case "ANIMATION_SAMPLER_INPUT":
      return "ANIMATION_SAMPLER_INPUT";
    case "ANIMATION_SAMPLER_OUTPUT":
      return `ANIMATION_SAMPLER_OUTPUT:${referrer.targetPath}`;
    case "UNKNOWN":
      return `UNKNOWN:${referrer.parentType}`;
  }
}

/** The sorted, de-duplicated role signature of an accessor: the SET of roles its referrers play, never where they sit. */
export function accessorReferrerRoleSignature(referrers: readonly AssetSafeCleanupAccessorReferrer[]): string {
  return Array.from(new Set(referrers.map(accessorReferrerRoleToken))).sort().join("|");
}

// ---------------------------------------------------------------------------
// Item builders
// ---------------------------------------------------------------------------

function item(
  resourceClass: AssetSafeCleanupResourceClass,
  sourceIndex: number,
  action: AssetSafeCleanupAction,
  disposition: AssetSafeCleanupDisposition,
  reasonCode: AssetSafeCleanupReasonCode,
  extra: { survivorIndex?: number; absorbedIndices?: readonly number[]; removedPayloadBytes?: number } = {},
): AssetSafeCleanupPlanItem {
  return {
    resourceClass,
    locator: assetSafeCleanupLocator(resourceClass, sourceIndex),
    sourceIndex,
    action,
    disposition,
    reasonCode,
    survivorIndex: extra.survivorIndex ?? null,
    absorbedIndices: extra.absorbedIndices ?? [],
    removedPayloadBytes: extra.removedPayloadBytes ?? 0,
  };
}

const prune = (
  resourceClass: AssetSafeCleanupResourceClass,
  sourceIndex: number,
  reason: AssetSafeCleanupReasonCode,
  bytes: number,
): AssetSafeCleanupPlanItem =>
  item(resourceClass, sourceIndex, "PRUNE", "AUTO_SAFE", reason, { removedPayloadBytes: bytes });

const notProven = (
  resourceClass: AssetSafeCleanupResourceClass,
  sourceIndex: number,
  reason: AssetSafeCleanupReasonCode,
): AssetSafeCleanupPlanItem => item(resourceClass, sourceIndex, "RETAIN_NOT_PROVEN_SAFE", "NOT_PROVEN_SAFE", reason);

const reportUnreferenced = (
  resourceClass: AssetSafeCleanupResourceClass,
  sourceIndex: number,
  reason: AssetSafeCleanupReasonCode,
): AssetSafeCleanupPlanItem => item(resourceClass, sourceIndex, "REPORT_UNREFERENCED", "REPORT_ONLY", reason);

const reportDuplicate = (
  resourceClass: AssetSafeCleanupResourceClass,
  sourceIndex: number,
  survivorIndex: number,
): AssetSafeCleanupPlanItem =>
  item(resourceClass, sourceIndex, "REPORT_DUPLICATE", "REPORT_ONLY", "DUPLICATE_REPORT_ONLY", { survivorIndex });

/** Groups `values` by `keyOf` preserving first-seen order (inputs are index-sorted, so groups and members are index-sorted). */
function groupBy<T>(values: readonly T[], keyOf: (value: T) => string): Map<string, T[]> {
  const groups = new Map<string, T[]>();
  for (const value of values) {
    const key = keyOf(value);
    const existing = groups.get(key);
    if (existing === undefined) {
      groups.set(key, [value]);
    } else {
      existing.push(value);
    }
  }
  return groups;
}

// ---------------------------------------------------------------------------
// ACCESSOR planning
// ---------------------------------------------------------------------------

function accessorContentKey(fact: AssetSafeCleanupAccessorFact): string {
  return JSON.stringify([
    fact.componentType,
    fact.elementType,
    fact.normalized,
    fact.count,
    fact.byteLength,
    fact.minMaxKey,
    fact.contentHash,
  ]);
}

function accessorCoarseKey(fact: AssetSafeCleanupAccessorFact): string {
  return JSON.stringify([fact.componentType, fact.elementType, fact.normalized, fact.count]);
}

/**
 * True for the referrer kinds a downstream stage (RSP-6B geometry preparation)
 * may mutate IN PLACE. Merging two accessors that either play one of these
 * roles would create shared ownership the preparer then corrupts across
 * meshes/primitives, so such accessors are never dedup candidates.
 */
function isDownstreamMutableGeometryReferrer(referrer: AssetSafeCleanupAccessorReferrer): boolean {
  return (
    referrer.kind === "PRIMITIVE_ATTRIBUTE" ||
    referrer.kind === "PRIMITIVE_INDICES" ||
    referrer.kind === "MORPH_TARGET_ATTRIBUTE"
  );
}

function accessorDedupBlocker(fact: AssetSafeCleanupAccessorFact): AssetSafeCleanupReasonCode | undefined {
  if (fact.referrers.some((referrer) => referrer.kind === "UNKNOWN")) {
    return "UNKNOWN_REFERRER";
  }
  if (fact.sparse) {
    return "SPARSE_ACCESSOR";
  }
  if (fact.contentHash === null) {
    return "NO_PAYLOAD_AVAILABLE";
  }
  if (fact.extensionNames.length > 0) {
    return "EXTENSION_PAYLOAD_PRESENT";
  }
  if (fact.referrers.some(isDownstreamMutableGeometryReferrer)) {
    return "DOWNSTREAM_MUTATION_ALIASING_HAZARD";
  }
  return undefined;
}

function planAccessorGroup(members: readonly AssetSafeCleanupAccessorFact[], out: AssetSafeCleanupPlanItem[]): void {
  const eligible: AssetSafeCleanupAccessorFact[] = [];
  for (const member of members) {
    const blocker = accessorDedupBlocker(member);
    if (blocker === undefined) {
      eligible.push(member);
    } else {
      out.push(notProven("ACCESSOR", member.index, blocker));
    }
  }
  if (eligible.length < 2) {
    return;
  }
  for (const roleBucket of groupBy(eligible, (member) => accessorReferrerRoleSignature(member.referrers)).values()) {
    if (roleBucket.length < 2) {
      for (const member of roleBucket) {
        out.push(notProven("ACCESSOR", member.index, "REFERRER_ROLE_SIGNATURE_MISMATCH"));
      }
      continue;
    }
    for (const metaBucket of groupBy(roleBucket, (member) => JSON.stringify([member.name, member.extrasKey])).values()) {
      if (metaBucket.length < 2) {
        for (const member of metaBucket) {
          out.push(notProven("ACCESSOR", member.index, "METADATA_MISMATCH"));
        }
        continue;
      }
      const [survivor, ...drops] = metaBucket;
      if (survivor === undefined) {
        continue;
      }
      out.push(
        item("ACCESSOR", survivor.index, "DEDUP_SURVIVOR", "AUTO_SAFE", "DEDUP_SURVIVOR_LOWEST_INDEX", {
          absorbedIndices: drops.map((drop) => drop.index),
        }),
      );
      for (const drop of drops) {
        out.push(
          item("ACCESSOR", drop.index, "DEDUP_DROP", "AUTO_SAFE", "IDENTICAL_CONTENT_SAME_ROLE_SIGNATURE", {
            survivorIndex: survivor.index,
            removedPayloadBytes: drop.byteLength,
          }),
        );
      }
    }
  }
}

function planAccessors(snapshot: AssetSafeCleanupSnapshot): AssetSafeCleanupPlanItem[] {
  const out: AssetSafeCleanupPlanItem[] = [];
  const referenced: AssetSafeCleanupAccessorFact[] = [];
  for (const accessor of snapshot.accessors) {
    if (accessor.referrers.length > 0) {
      referenced.push(accessor);
    } else if (accessor.extrasKey !== null) {
      out.push(notProven("ACCESSOR", accessor.index, "EXTRAS_PRESENT"));
    } else if (accessor.extensionNames.length > 0) {
      out.push(notProven("ACCESSOR", accessor.index, "EXTENSION_PAYLOAD_PRESENT"));
    } else {
      out.push(prune("ACCESSOR", accessor.index, "UNREFERENCED_NO_NON_ROOT_REFERRER", accessor.byteLength));
    }
  }
  const hashed = referenced.filter((accessor) => accessor.contentHash !== null);
  for (const group of groupBy(hashed, accessorContentKey).values()) {
    if (group.length >= 2) {
      planAccessorGroup(group, out);
    }
  }
  const unhashed = referenced.filter((accessor) => accessor.contentHash === null);
  for (const group of groupBy(unhashed, accessorCoarseKey).values()) {
    if (group.length >= 2) {
      for (const member of group) {
        out.push(notProven("ACCESSOR", member.index, "NO_PAYLOAD_AVAILABLE"));
      }
    }
  }
  return out;
}

// ---------------------------------------------------------------------------
// MATERIAL / IMAGE planning
// ---------------------------------------------------------------------------

function planMaterials(
  snapshot: AssetSafeCleanupSnapshot,
  prunedMaterials: Set<number>,
): AssetSafeCleanupPlanItem[] {
  const out: AssetSafeCleanupPlanItem[] = [];
  const retained: AssetSafeCleanupMaterialFact[] = [];
  for (const material of snapshot.materials) {
    if (material.referrerCount === 0 && material.hasUnknownReferrer) {
      out.push(notProven("MATERIAL", material.index, "UNKNOWN_REFERRER"));
      retained.push(material);
    } else if (material.referrerCount === 0) {
      if (material.extrasKey !== null) {
        out.push(notProven("MATERIAL", material.index, "EXTRAS_PRESENT"));
        retained.push(material);
      } else if (material.extensionNames.length > 0) {
        out.push(notProven("MATERIAL", material.index, "EXTENSION_PAYLOAD_PRESENT"));
        retained.push(material);
      } else {
        out.push(prune("MATERIAL", material.index, "UNREFERENCED_NO_NON_ROOT_REFERRER", 0));
        prunedMaterials.add(material.index);
      }
    } else {
      retained.push(material);
    }
  }
  // Duplicate materials are REPORTED only -- never merged.
  const comparable = retained.filter((material) => material.duplicateSignature !== null);
  for (const group of groupBy(comparable, (material) => material.duplicateSignature ?? "").values()) {
    const [first, ...rest] = group;
    if (first === undefined) {
      continue;
    }
    for (const duplicate of rest) {
      out.push(reportDuplicate("MATERIAL", duplicate.index, first.index));
    }
  }
  return out;
}

function imageDedupBlocker(fact: AssetSafeCleanupImageFact): AssetSafeCleanupReasonCode | undefined {
  if (fact.hasUnknownReferrer) {
    return "UNKNOWN_REFERRER";
  }
  if (fact.extensionNames.length > 0) {
    return "EXTENSION_PAYLOAD_PRESENT";
  }
  return undefined;
}

function planImageGroup(members: readonly AssetSafeCleanupImageFact[], out: AssetSafeCleanupPlanItem[]): void {
  const eligible: AssetSafeCleanupImageFact[] = [];
  for (const member of members) {
    const blocker = imageDedupBlocker(member);
    if (blocker === undefined) {
      eligible.push(member);
    } else {
      out.push(notProven("IMAGE", member.index, blocker));
    }
  }
  if (eligible.length < 2) {
    return;
  }
  for (const mimeBucket of groupBy(eligible, (member) => member.mimeType).values()) {
    if (mimeBucket.length < 2) {
      for (const member of mimeBucket) {
        out.push(notProven("IMAGE", member.index, "MIME_TYPE_MISMATCH"));
      }
      continue;
    }
    for (const metaBucket of groupBy(mimeBucket, (member) =>
      JSON.stringify([member.name, member.uri, member.extrasKey]),
    ).values()) {
      if (metaBucket.length < 2) {
        for (const member of metaBucket) {
          out.push(notProven("IMAGE", member.index, "METADATA_MISMATCH"));
        }
        continue;
      }
      const [survivor, ...drops] = metaBucket;
      if (survivor === undefined) {
        continue;
      }
      out.push(
        item("IMAGE", survivor.index, "DEDUP_SURVIVOR", "AUTO_SAFE", "DEDUP_SURVIVOR_LOWEST_INDEX", {
          absorbedIndices: drops.map((drop) => drop.index),
        }),
      );
      for (const drop of drops) {
        out.push(
          item("IMAGE", drop.index, "DEDUP_DROP", "AUTO_SAFE", "IDENTICAL_IMAGE_BYTES_AND_MIME", {
            survivorIndex: survivor.index,
            removedPayloadBytes: drop.byteLength,
          }),
        );
      }
    }
  }
}

function planImages(snapshot: AssetSafeCleanupSnapshot, prunedMaterials: ReadonlySet<number>): AssetSafeCleanupPlanItem[] {
  const out: AssetSafeCleanupPlanItem[] = [];
  const referenced: AssetSafeCleanupImageFact[] = [];
  for (const image of snapshot.images) {
    const stillReferenced =
      image.hasUnknownReferrer || image.referencingMaterialIndices.some((index) => !prunedMaterials.has(index));
    if (stillReferenced) {
      referenced.push(image);
      if (image.hasUnknownReferrer && image.referencingMaterialIndices.length === 0) {
        out.push(notProven("IMAGE", image.index, "UNKNOWN_REFERRER"));
      }
      continue;
    }
    if (image.extrasKey !== null) {
      out.push(notProven("IMAGE", image.index, "EXTRAS_PRESENT"));
    } else if (image.extensionNames.length > 0) {
      out.push(notProven("IMAGE", image.index, "EXTENSION_PAYLOAD_PRESENT"));
    } else {
      out.push(
        prune(
          "IMAGE",
          image.index,
          image.referencingMaterialIndices.length > 0
            ? "UNREFERENCED_AFTER_CASCADE"
            : "UNREFERENCED_NO_NON_ROOT_REFERRER",
          image.byteLength,
        ),
      );
    }
  }
  const hashed = referenced.filter((image) => image.contentHash !== null && !(image.hasUnknownReferrer && image.referencingMaterialIndices.length === 0));
  for (const group of groupBy(hashed, (image) => JSON.stringify([image.contentHash, image.byteLength])).values()) {
    if (group.length >= 2) {
      planImageGroup(group, out);
    }
  }
  const unhashed = referenced.filter((image) => image.contentHash === null);
  for (const group of groupBy(unhashed, (image) => image.mimeType).values()) {
    if (group.length >= 2) {
      for (const member of group) {
        out.push(notProven("IMAGE", member.index, "NO_PAYLOAD_AVAILABLE"));
      }
    }
  }
  return out;
}

// ---------------------------------------------------------------------------
// JSON-level and report-only classes
// ---------------------------------------------------------------------------

function planJsonLevel(snapshot: AssetSafeCleanupSnapshot): AssetSafeCleanupPlanItem[] {
  const out: AssetSafeCleanupPlanItem[] = [];
  for (const declaration of snapshot.textureDeclarations) {
    if (!declaration.referenced) {
      out.push(reportUnreferenced("TEXTURE_DECLARATION", declaration.index, "NOT_REPRESENTED_IN_DOCUMENT_GRAPH"));
    }
  }
  for (const sampler of snapshot.samplers) {
    if (sampler.referencedByTextureCount === 0) {
      out.push(reportUnreferenced("SAMPLER_DECLARATION", sampler.index, "NOT_REPRESENTED_IN_DOCUMENT_GRAPH"));
    }
  }
  for (const group of groupBy(snapshot.samplers, (sampler) => sampler.signature).values()) {
    const [first, ...rest] = group;
    if (first === undefined) {
      continue;
    }
    for (const duplicate of rest) {
      out.push(reportDuplicate("SAMPLER_DECLARATION", duplicate.index, first.index));
    }
  }
  return out;
}

function planReportOnly(snapshot: AssetSafeCleanupSnapshot): AssetSafeCleanupPlanItem[] {
  const out: AssetSafeCleanupPlanItem[] = [];
  const classes: readonly [AssetSafeCleanupResourceClass, readonly { index: number; referenced: boolean }[]][] = [
    ["MESH", snapshot.meshes],
    ["CAMERA", snapshot.cameras],
    ["LIGHT", snapshot.lights],
    ["SKIN", snapshot.skins],
  ];
  for (const [resourceClass, facts] of classes) {
    for (const fact of facts) {
      if (!fact.referenced) {
        out.push(reportUnreferenced(resourceClass, fact.index, "LOCATOR_IDENTITY_PRESERVATION"));
      }
    }
  }
  return out;
}

// ---------------------------------------------------------------------------
// Opaque-extension block, ordering, summaries
// ---------------------------------------------------------------------------

function computeOpaqueExtensionBlock(snapshot: AssetSafeCleanupSnapshot): AssetSafeCleanupOpaqueExtensionBlock {
  const registered = new Set(snapshot.registeredExtensionNames);
  const unregistered = Array.from(new Set(snapshot.observedExtensionNames.filter((name) => !registered.has(name)))).sort();
  const blocked = unregistered.length > 0;
  return {
    blocked,
    unregisteredExtensionNames: unregistered,
    reasonCode: blocked ? "OPAQUE_EXTENSION_PRESENT" : null,
    affectedClasses: blocked ? [...ASSET_SAFE_CLEANUP_MUTABLE_CLASSES] : [],
  };
}

function degradeForOpaqueExtensions(
  items: readonly AssetSafeCleanupPlanItem[],
  block: AssetSafeCleanupOpaqueExtensionBlock,
): AssetSafeCleanupPlanItem[] {
  if (!block.blocked) {
    return [...items];
  }
  const out: AssetSafeCleanupPlanItem[] = [];
  for (const planItem of items) {
    if (planItem.disposition !== "AUTO_SAFE" || !block.affectedClasses.includes(planItem.resourceClass)) {
      out.push(planItem);
      continue;
    }
    if (planItem.action === "DEDUP_SURVIVOR") {
      // A survivor with no absorbed member is not an action at all.
      continue;
    }
    out.push(notProven(planItem.resourceClass, planItem.sourceIndex, "OPAQUE_EXTENSION_PRESENT"));
  }
  return out;
}

function compareItems(left: AssetSafeCleanupPlanItem, right: AssetSafeCleanupPlanItem): number {
  const classDelta =
    ASSET_SAFE_CLEANUP_RESOURCE_CLASS_ORDER.indexOf(left.resourceClass) -
    ASSET_SAFE_CLEANUP_RESOURCE_CLASS_ORDER.indexOf(right.resourceClass);
  if (classDelta !== 0) {
    return classDelta;
  }
  if (left.sourceIndex !== right.sourceIndex) {
    return left.sourceIndex - right.sourceIndex;
  }
  return ACTION_RANK[left.action] - ACTION_RANK[right.action];
}

function sourceCountOf(snapshot: AssetSafeCleanupSnapshot, resourceClass: AssetSafeCleanupResourceClass): number {
  switch (resourceClass) {
    case "ACCESSOR":
      return snapshot.accessors.length;
    case "IMAGE":
      return snapshot.images.length;
    case "MATERIAL":
      return snapshot.materials.length;
    case "TEXTURE_DECLARATION":
      return snapshot.textureDeclarations.length;
    case "SAMPLER_DECLARATION":
      return snapshot.samplers.length;
    case "MESH":
      return snapshot.meshes.length;
    case "PRIMITIVE":
      return snapshot.primitiveCount;
    case "NODE":
      return snapshot.nodeCount;
    case "SCENE":
      return snapshot.sceneCount;
    case "CAMERA":
      return snapshot.cameras.length;
    case "LIGHT":
      return snapshot.lights.length;
    case "SKIN":
      return snapshot.skins.length;
    case "ANIMATION":
      return snapshot.animationCount;
  }
}

function summarizeClass(
  snapshot: AssetSafeCleanupSnapshot,
  items: readonly AssetSafeCleanupPlanItem[],
  resourceClass: AssetSafeCleanupResourceClass,
): AssetSafeCleanupClassSummary {
  const own = items.filter((planItem) => planItem.resourceClass === resourceClass);
  const pruned = own.filter((planItem) => planItem.disposition === "AUTO_SAFE" && planItem.action === "PRUNE");
  const dropped = own.filter((planItem) => planItem.disposition === "AUTO_SAFE" && planItem.action === "DEDUP_DROP");
  const sourceCount = sourceCountOf(snapshot, resourceClass);
  const removalCount = pruned.length + dropped.length;
  return {
    resourceClass,
    sourceCount,
    plannedPruneCount: pruned.length,
    plannedDedupDropCount: dropped.length,
    plannedRemovalCount: removalCount,
    reportOnlyCount: own.filter((planItem) => planItem.disposition === "REPORT_ONLY").length,
    notProvenSafeCount: own.filter((planItem) => planItem.disposition === "NOT_PROVEN_SAFE").length,
    plannedAfterCount: sourceCount - removalCount,
    plannedRemovedPayloadBytes: [...pruned, ...dropped].reduce((sum, planItem) => sum + planItem.removedPayloadBytes, 0),
  };
}

// ---------------------------------------------------------------------------
// Public planner
// ---------------------------------------------------------------------------

/**
 * Plans (never applies) a safe cleanup over `snapshot`. Pure and
 * deterministic: identical snapshots always produce byte-identical plans.
 */
export function planAssetSafeCleanup(snapshot: AssetSafeCleanupSnapshot): AssetSafeCleanupPlanResult {
  const invalidity = findAssetSafeCleanupSnapshotInvalidity(snapshot);
  if (invalidity !== undefined) {
    return { status: "INVALID_INPUT", reason: invalidity };
  }
  const prunedMaterials = new Set<number>();
  const raw: AssetSafeCleanupPlanItem[] = [
    ...planAccessors(snapshot),
    ...planMaterials(snapshot, prunedMaterials),
    ...planImages(snapshot, prunedMaterials),
    ...planJsonLevel(snapshot),
    ...planReportOnly(snapshot),
  ];
  const block = computeOpaqueExtensionBlock(snapshot);
  const items = degradeForOpaqueExtensions(raw, block).sort(compareItems);
  const classSummaries = ASSET_SAFE_CLEANUP_RESOURCE_CLASS_ORDER.map((resourceClass) =>
    summarizeClass(snapshot, items, resourceClass),
  );
  return {
    status: "PLANNED",
    plan: {
      planVersion: ASSET_SAFE_CLEANUP_PLAN_VERSION,
      implementationVersion: RSP6GB_ASSET_SAFE_CLEANUP_IMPLEMENTATION_VERSION,
      opaqueExtensionBlock: block,
      items,
      classSummaries,
      totalPlannedRemovalCount: classSummaries.reduce((sum, summary) => sum + summary.plannedRemovalCount, 0),
      totalPlannedRemovedPayloadBytes: classSummaries.reduce(
        (sum, summary) => sum + summary.plannedRemovedPayloadBytes,
        0,
      ),
    },
  };
}

/** The AUTO_SAFE items an applier may act on (prune + dedup-drop), in plan order. */
export function listAssetSafeCleanupMutations(plan: AssetSafeCleanupPlan): readonly AssetSafeCleanupPlanItem[] {
  return plan.items.filter(
    (planItem) => planItem.disposition === "AUTO_SAFE" && (planItem.action === "PRUNE" || planItem.action === "DEDUP_DROP"),
  );
}

// ---------------------------------------------------------------------------
// Structural validation (snapshot + plan wire guards)
// ---------------------------------------------------------------------------

function isNonNegativeInteger(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
}

function isStringArray(value: unknown): value is readonly string[] {
  return Array.isArray(value) && value.every((entry) => typeof entry === "string");
}

function isSortedUniqueStringArray(value: unknown): value is readonly string[] {
  if (!isStringArray(value)) {
    return false;
  }
  for (let i = 1; i < value.length; i += 1) {
    const previous = value[i - 1];
    const current = value[i];
    if (previous === undefined || current === undefined || previous >= current) {
      return false;
    }
  }
  return true;
}

function isNullableString(value: unknown): value is string | null {
  return value === null || typeof value === "string";
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function findReferrerInvalidity(referrer: unknown): string | undefined {
  if (!isRecord(referrer)) {
    return "referrer is not an object";
  }
  switch (referrer["kind"]) {
    case "PRIMITIVE_ATTRIBUTE":
    case "MORPH_TARGET_ATTRIBUTE":
      return typeof referrer["semantic"] === "string" && isNonNegativeInteger(referrer["meshIndex"])
        ? undefined
        : "attribute referrer needs a string semantic and a non-negative integer meshIndex";
    case "PRIMITIVE_INDICES":
      return isNonNegativeInteger(referrer["meshIndex"]) ? undefined : "indices referrer needs a non-negative integer meshIndex";
    case "SKIN_INVERSE_BIND_MATRICES":
    case "ANIMATION_SAMPLER_INPUT":
      return undefined;
    case "ANIMATION_SAMPLER_OUTPUT":
      return typeof referrer["targetPath"] === "string" ? undefined : "animation output referrer needs a string targetPath";
    case "UNKNOWN":
      return typeof referrer["parentType"] === "string" ? undefined : "unknown referrer needs a string parentType";
    default:
      return "referrer has an unknown kind";
  }
}

function findIndexedListInvalidity(label: string, list: unknown, check: (entry: Record<string, unknown>, index: number) => string | undefined): string | undefined {
  if (!Array.isArray(list)) {
    return `${label} is not an array`;
  }
  for (let position = 0; position < list.length; position += 1) {
    const entry: unknown = list[position];
    if (!isRecord(entry)) {
      return `${label}[${String(position)}] is not an object`;
    }
    if (entry["index"] !== position) {
      return `${label}[${String(position)}].index must equal its position`;
    }
    const problem = check(entry, position);
    if (problem !== undefined) {
      return `${label}[${String(position)}]: ${problem}`;
    }
  }
  return undefined;
}

/** Returns a human-readable reason when `snapshot` is not a structurally valid {@link AssetSafeCleanupSnapshot}; `undefined` when valid. */
export function findAssetSafeCleanupSnapshotInvalidity(snapshot: unknown): string | undefined {
  if (!isRecord(snapshot)) {
    return "snapshot is not an object";
  }
  if (snapshot["snapshotVersion"] !== ASSET_SAFE_CLEANUP_SNAPSHOT_VERSION) {
    return "snapshotVersion is not the supported version";
  }
  if (!isSortedUniqueStringArray(snapshot["observedExtensionNames"])) {
    return "observedExtensionNames must be a sorted, unique string array";
  }
  if (!isSortedUniqueStringArray(snapshot["registeredExtensionNames"])) {
    return "registeredExtensionNames must be a sorted, unique string array";
  }
  for (const key of ["primitiveCount", "nodeCount", "sceneCount", "animationCount"] as const) {
    if (!isNonNegativeInteger(snapshot[key])) {
      return `${key} must be a non-negative integer`;
    }
  }
  const materialCount = Array.isArray(snapshot["materials"]) ? snapshot["materials"].length : 0;
  const problems: (string | undefined)[] = [
    findIndexedListInvalidity("accessors", snapshot["accessors"], (entry) => {
      if (typeof entry["name"] !== "string" || typeof entry["elementType"] !== "string" || typeof entry["minMaxKey"] !== "string") {
        return "name/elementType/minMaxKey must be strings";
      }
      if (!isNonNegativeInteger(entry["componentType"]) || !isNonNegativeInteger(entry["count"]) || !isNonNegativeInteger(entry["byteLength"])) {
        return "componentType/count/byteLength must be non-negative integers";
      }
      if (typeof entry["normalized"] !== "boolean" || typeof entry["sparse"] !== "boolean") {
        return "normalized/sparse must be booleans";
      }
      if (!isNullableString(entry["contentHash"]) || !isNullableString(entry["extrasKey"])) {
        return "contentHash/extrasKey must be string or null";
      }
      if (!isStringArray(entry["extensionNames"])) {
        return "extensionNames must be a string array";
      }
      if (!Array.isArray(entry["referrers"])) {
        return "referrers must be an array";
      }
      for (const referrer of entry["referrers"] as unknown[]) {
        const problem = findReferrerInvalidity(referrer);
        if (problem !== undefined) {
          return problem;
        }
      }
      return undefined;
    }),
    findIndexedListInvalidity("images", snapshot["images"], (entry) => {
      if (typeof entry["name"] !== "string" || typeof entry["uri"] !== "string" || typeof entry["mimeType"] !== "string") {
        return "name/uri/mimeType must be strings";
      }
      if (!isNullableString(entry["contentHash"]) || !isNullableString(entry["extrasKey"])) {
        return "contentHash/extrasKey must be string or null";
      }
      if (!isNonNegativeInteger(entry["byteLength"]) || typeof entry["hasUnknownReferrer"] !== "boolean") {
        return "byteLength/hasUnknownReferrer are malformed";
      }
      if (!isStringArray(entry["extensionNames"])) {
        return "extensionNames must be a string array";
      }
      const referencing: unknown = entry["referencingMaterialIndices"];
      if (!Array.isArray(referencing)) {
        return "referencingMaterialIndices must be an array";
      }
      let previous = -1;
      for (const materialIndex of referencing as unknown[]) {
        if (!isNonNegativeInteger(materialIndex) || materialIndex >= materialCount || materialIndex <= previous) {
          return "referencingMaterialIndices must be ascending, unique, in-range material indices";
        }
        previous = materialIndex;
      }
      return undefined;
    }),
    findIndexedListInvalidity("materials", snapshot["materials"], (entry) => {
      if (typeof entry["name"] !== "string" || !isNonNegativeInteger(entry["referrerCount"]) || typeof entry["hasUnknownReferrer"] !== "boolean") {
        return "name/referrerCount/hasUnknownReferrer are malformed";
      }
      if (!isNullableString(entry["extrasKey"]) || !isNullableString(entry["duplicateSignature"]) || !isStringArray(entry["extensionNames"])) {
        return "extrasKey/duplicateSignature/extensionNames are malformed";
      }
      return undefined;
    }),
    findIndexedListInvalidity("textureDeclarations", snapshot["textureDeclarations"], (entry) =>
      typeof entry["referenced"] === "boolean" ? undefined : "referenced must be a boolean",
    ),
    findIndexedListInvalidity("samplers", snapshot["samplers"], (entry) =>
      isNonNegativeInteger(entry["referencedByTextureCount"]) && typeof entry["signature"] === "string"
        ? undefined
        : "referencedByTextureCount/signature are malformed",
    ),
    ...(["meshes", "cameras", "lights", "skins"] as const).map((key) =>
      findIndexedListInvalidity(key, snapshot[key], (entry) =>
        typeof entry["referenced"] === "boolean" ? undefined : "referenced must be a boolean",
      ),
    ),
  ];
  return problems.find((problem) => problem !== undefined);
}

function findPlanItemInvalidity(candidate: unknown): string | undefined {
  if (!isRecord(candidate)) {
    return "item is not an object";
  }
  if (typeof candidate["resourceClass"] !== "string" || !CLASS_VALUES.has(candidate["resourceClass"])) {
    return "item.resourceClass is not in the closed vocabulary";
  }
  if (typeof candidate["action"] !== "string" || !ACTION_VALUES.has(candidate["action"])) {
    return "item.action is not in the closed vocabulary";
  }
  if (typeof candidate["disposition"] !== "string" || !DISPOSITION_VALUES.has(candidate["disposition"])) {
    return "item.disposition is not in the closed vocabulary";
  }
  if (typeof candidate["reasonCode"] !== "string" || !REASON_VALUES.has(candidate["reasonCode"])) {
    return "item.reasonCode is not in the closed vocabulary";
  }
  if (!isNonNegativeInteger(candidate["sourceIndex"]) || !isNonNegativeInteger(candidate["removedPayloadBytes"])) {
    return "item.sourceIndex/removedPayloadBytes must be non-negative integers";
  }
  if (candidate["survivorIndex"] !== null && !isNonNegativeInteger(candidate["survivorIndex"])) {
    return "item.survivorIndex must be null or a non-negative integer";
  }
  if (!Array.isArray(candidate["absorbedIndices"]) || !(candidate["absorbedIndices"] as unknown[]).every(isNonNegativeInteger)) {
    return "item.absorbedIndices must be an array of non-negative integers";
  }
  const resourceClass = candidate["resourceClass"] as AssetSafeCleanupResourceClass;
  if (candidate["locator"] !== assetSafeCleanupLocator(resourceClass, candidate["sourceIndex"])) {
    return "item.locator does not match its class and source index";
  }
  if (
    candidate["disposition"] === "AUTO_SAFE" &&
    !ASSET_SAFE_CLEANUP_MUTABLE_CLASSES.includes(resourceClass)
  ) {
    return "an AUTO_SAFE item is only permitted for ACCESSOR/IMAGE/MATERIAL";
  }
  return undefined;
}

/** Returns a human-readable reason when `plan` is not a structurally valid {@link AssetSafeCleanupPlan}; `undefined` when valid. */
export function findAssetSafeCleanupPlanInvalidity(plan: unknown): string | undefined {
  if (!isRecord(plan)) {
    return "plan is not an object";
  }
  if (plan["planVersion"] !== ASSET_SAFE_CLEANUP_PLAN_VERSION) {
    return "planVersion is not the supported version";
  }
  if (typeof plan["implementationVersion"] !== "string") {
    return "implementationVersion must be a string";
  }
  const block: unknown = plan["opaqueExtensionBlock"];
  if (!isRecord(block) || typeof block["blocked"] !== "boolean" || !isSortedUniqueStringArray(block["unregisteredExtensionNames"])) {
    return "opaqueExtensionBlock is malformed";
  }
  if (!Array.isArray(plan["items"])) {
    return "items must be an array";
  }
  for (const candidate of plan["items"] as unknown[]) {
    const problem = findPlanItemInvalidity(candidate);
    if (problem !== undefined) {
      return problem;
    }
  }
  const summaries: unknown = plan["classSummaries"];
  if (!Array.isArray(summaries) || summaries.length !== ASSET_SAFE_CLEANUP_RESOURCE_CLASS_ORDER.length) {
    return "classSummaries must carry exactly one summary per class";
  }
  for (let position = 0; position < summaries.length; position += 1) {
    const summary: unknown = summaries[position];
    if (!isRecord(summary) || summary["resourceClass"] !== ASSET_SAFE_CLEANUP_RESOURCE_CLASS_ORDER[position]) {
      return "classSummaries must follow the canonical class order";
    }
    for (const key of [
      "sourceCount",
      "plannedPruneCount",
      "plannedDedupDropCount",
      "plannedRemovalCount",
      "reportOnlyCount",
      "notProvenSafeCount",
      "plannedAfterCount",
      "plannedRemovedPayloadBytes",
    ]) {
      if (!isNonNegativeInteger(summary[key])) {
        return `classSummaries[${String(position)}].${key} must be a non-negative integer`;
      }
    }
  }
  if (!isNonNegativeInteger(plan["totalPlannedRemovalCount"]) || !isNonNegativeInteger(plan["totalPlannedRemovedPayloadBytes"])) {
    return "totals must be non-negative integers";
  }
  return undefined;
}

function isCounts(value: unknown): boolean {
  if (!isRecord(value)) {
    return false;
  }
  return ASSET_SAFE_CLEANUP_RESOURCE_CLASS_ORDER.every((resourceClass) => isNonNegativeInteger(value[resourceClass]));
}

/** Returns a human-readable reason when `evidence` is not a structurally valid {@link AssetSafeCleanupEvidence}; `undefined` when valid. */
export function findAssetSafeCleanupEvidenceInvalidity(evidence: unknown): string | undefined {
  if (!isRecord(evidence)) {
    return "evidence is not an object";
  }
  if (evidence["evidenceVersion"] !== ASSET_SAFE_CLEANUP_EVIDENCE_VERSION) {
    return "evidenceVersion is not the supported version";
  }
  if (typeof evidence["implementationVersion"] !== "string" || typeof evidence["sourceGraphHash"] !== "string") {
    return "implementationVersion/sourceGraphHash must be strings";
  }
  if (!isNullableString(evidence["contentSelectionIdentityValue"])) {
    return "contentSelectionIdentityValue must be a string or null";
  }
  if (evidence["outcome"] !== "APPLIED" && evidence["outcome"] !== "NO_CHANGE") {
    return "outcome must be APPLIED or NO_CHANGE";
  }
  const planProblem = findAssetSafeCleanupPlanInvalidity(evidence["plan"]);
  if (planProblem !== undefined) {
    return `plan: ${planProblem}`;
  }
  if (!isCounts(evidence["countsBefore"]) || !isCounts(evidence["countsAfter"])) {
    return "countsBefore/countsAfter must carry a non-negative integer for every class";
  }
  for (const key of ["appliedRemovalCount", "appliedRemovedPayloadBytes", "secondPassPlannedRemovalCount"]) {
    if (!isNonNegativeInteger(evidence[key])) {
      return `${key} must be a non-negative integer`;
    }
  }
  return undefined;
}
