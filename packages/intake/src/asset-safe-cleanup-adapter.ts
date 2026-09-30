/**
 * RSP-6G-B1 -- the glTF-Transform side of Asset-Safe Cleanup.
 *
 * `@retrostage-prep/geometry`'s `planAssetSafeCleanup` is a PURE planner over
 * Document-free facts. This module is the Document-facing adapter around it:
 *
 *  1. {@link buildAssetSafeCleanupSnapshot} projects a parsed DERIVED
 *     `Document` (never source bytes) plus its source JSON into an
 *     `AssetSafeCleanupSnapshot` -- classifying every non-root referrer of
 *     every accessor/image/material, hashing accessor arrays and encoded
 *     image bytes with the repo's existing `hashBuffer`, and observing every
 *     extension name the source declares or uses.
 *  2. {@link applyAssetSafeCleanupPlan} applies ONLY the plan's `AUTO_SAFE`
 *     items to that derived Document: every mutation is re-verified against
 *     the live Document BEFORE anything is changed (byte equality for dedup,
 *     zero non-root referrers for prune, and NO primitive/morph-target owner
 *     on either side of an accessor dedup -- B1 never creates new sharing for
 *     accessors a downstream stage mutates in place); dedup rebinds every referrer with
 *     the generic `swap` (link attributes such as texture/accessor usage are
 *     preserved) and then disposes the duplicate; the outcome is re-measured
 *     afterwards.
 *  3. {@link runAssetSafeCleanupOnDocument} composes snapshot -> plan ->
 *     apply -> re-plan (idempotence proof) and returns
 *     `AssetSafeCleanupEvidence`.
 *
 * SOURCE IMMUTABILITY / DERIVED ONLY: this module never reads or writes a
 * file, never serializes the Document, and never mutates the source bytes or
 * source JSON it is handed. The mutated Document is a transient derived
 * state; nothing here adopts it as canonical.
 *
 * NO NEW DEPENDENCY: this is RSP-owned code over `@gltf-transform/core`'s
 * public graph API. `@gltf-transform/functions`' prune/dedup are
 * intentionally NOT used -- they are heuristic, unproven-safe generalizations
 * that cannot express this module's proof table.
 */
import {
  AnimationChannel,
  AnimationSampler,
  ExtensionProperty,
  Material,
  Mesh,
  Primitive,
  PrimitiveTarget,
  Root,
  Skin,
} from "@gltf-transform/core";
import type { Accessor, Document, Property, Texture } from "@gltf-transform/core";
import { KHRLightsPunctual, KHRMaterialsPBRSpecularGlossiness, KHRMaterialsSpecular, KHRMaterialsUnlit, KHRTextureTransform } from "@gltf-transform/extensions";

import {
  ASSET_SAFE_CLEANUP_EVIDENCE_VERSION,
  ASSET_SAFE_CLEANUP_RESOURCE_CLASS_ORDER,
  ASSET_SAFE_CLEANUP_SNAPSHOT_VERSION,
  listAssetSafeCleanupMutations,
  planAssetSafeCleanup,
} from "@retrostage-prep/geometry";
import type {
  AssetSafeCleanupAccessorFact,
  AssetSafeCleanupAccessorReferrer,
  AssetSafeCleanupCounts,
  AssetSafeCleanupEvidence,
  AssetSafeCleanupImageFact,
  AssetSafeCleanupMaterialFact,
  AssetSafeCleanupPlan,
  AssetSafeCleanupPlanItem,
  AssetSafeCleanupReportFact,
  AssetSafeCleanupResourceClass,
  AssetSafeCleanupSamplerFact,
  AssetSafeCleanupSnapshot,
  AssetSafeCleanupTextureDeclarationFact,
} from "@retrostage-prep/geometry";

import { hashBuffer } from "./content-hash.ts";
import type {
  AssetSafeCleanupFailureCode,
  AssetSafeCleanupResourceBudget,
  AssetSafeCleanupSourceIdentity,
} from "./asset-safe-cleanup-protocol.ts";

/**
 * The exact extension classes every intake worker registers with `NodeIO`
 * (kept identical to `geometry-candidate-worker.ts`/
 * `geometry-preparation-worker.ts`/`asset-safe-cleanup-worker.ts`; a drift
 * guard test proves every worker source names each of them). An observed
 * extension outside this set is OPAQUE: its payload is invisible to the
 * derived Document and may reference any resource, so it degrades every
 * AUTO_SAFE cleanup item to NOT_PROVEN_SAFE.
 */
export const ASSET_SAFE_CLEANUP_REGISTERED_EXTENSION_NAMES: readonly string[] = [
  KHRLightsPunctual.EXTENSION_NAME,
  KHRMaterialsPBRSpecularGlossiness.EXTENSION_NAME,
  KHRMaterialsSpecular.EXTENSION_NAME,
  KHRMaterialsUnlit.EXTENSION_NAME,
  KHRTextureTransform.EXTENSION_NAME,
].sort();

type JsonRecord = Readonly<Record<string, unknown>>;

function isRecord(value: unknown): value is JsonRecord {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** Deterministic canonical JSON (recursively key-sorted) -- used for equality keys only, never hashed as identity. */
export function canonicalJsonKey(value: unknown): string {
  if (Array.isArray(value)) {
    return `[${value.map((entry) => canonicalJsonKey(entry)).join(",")}]`;
  }
  if (ArrayBuffer.isView(value)) {
    return canonicalJsonKey(Array.from(value as unknown as ArrayLike<number>));
  }
  if (isRecord(value)) {
    const keys = Object.keys(value).filter((key) => value[key] !== undefined).sort();
    return `{${keys.map((key) => `${JSON.stringify(key)}:${canonicalJsonKey(value[key])}`).join(",")}}`;
  }
  return JSON.stringify(value) ?? "null";
}

function extrasKeyOf(property: Property): string | null {
  const extras = property.getExtras();
  return Object.keys(extras).length === 0 ? null : canonicalJsonKey(extras);
}

function nonRootParents(property: Property): Property[] {
  return property.listParents().filter((parent) => !(parent instanceof Root));
}

/**
 * True when `property` is a parent a downstream stage mutates IN PLACE
 * (RSP-6B rewrites primitive attribute/index accessor arrays through
 * `Accessor.setArray`). An accessor with such a parent must never be rebound
 * onto a second owner -- that would create shared ownership B1 refuses to
 * create (DOWNSTREAM_MUTATION_ALIASING_HAZARD).
 */
function isDownstreamMutableParent(property: Property): boolean {
  return property instanceof Primitive || property instanceof PrimitiveTarget;
}

function extensionNamesOf(property: { listExtensions(): ExtensionProperty[] }): string[] {
  return Array.from(new Set(property.listExtensions().map((extension) => extension.extensionName))).sort();
}

function bytesOf(view: ArrayBufferView): Buffer {
  return Buffer.from(view.buffer, view.byteOffset, view.byteLength);
}

function viewsByteEqual(left: ArrayBufferView, right: ArrayBufferView): boolean {
  return left.byteLength === right.byteLength && Buffer.compare(bytesOf(left), bytesOf(right)) === 0;
}

// ---------------------------------------------------------------------------
// Source-JSON observations
// ---------------------------------------------------------------------------

/** Every extension name the source declares (`extensionsUsed`/`extensionsRequired`) or uses inside an `extensions` object (never scanning `extras`), sorted and unique. */
export function collectObservedExtensionNames(json: JsonRecord): string[] {
  const names = new Set<string>();
  for (const key of ["extensionsUsed", "extensionsRequired"]) {
    const declared = json[key];
    if (Array.isArray(declared)) {
      for (const entry of declared as unknown[]) {
        if (typeof entry === "string") {
          names.add(entry);
        }
      }
    }
  }
  const walk = (value: unknown): void => {
    if (Array.isArray(value)) {
      for (const entry of value as unknown[]) {
        walk(entry);
      }
      return;
    }
    if (!isRecord(value)) {
      return;
    }
    for (const [key, child] of Object.entries(value)) {
      if (key === "extras") {
        continue;
      }
      if (key === "extensions" && isRecord(child)) {
        for (const extensionName of Object.keys(child)) {
          names.add(extensionName);
        }
      }
      walk(child);
    }
  };
  walk(json);
  return Array.from(names).sort();
}

function collectTextureIndicesReferencedByJson(json: JsonRecord): Set<number> {
  const referenced = new Set<number>();
  const walk = (value: unknown): void => {
    if (Array.isArray(value)) {
      for (const entry of value as unknown[]) {
        walk(entry);
      }
      return;
    }
    if (!isRecord(value)) {
      return;
    }
    for (const [key, child] of Object.entries(value)) {
      if (key === "index" && typeof child === "number" && Number.isSafeInteger(child) && child >= 0) {
        referenced.add(child);
      } else if (key !== "extras") {
        walk(child);
      }
    }
  };
  walk(json["materials"]);
  walk(json["extensions"]);
  return referenced;
}

function buildTextureDeclarationFacts(json: JsonRecord): AssetSafeCleanupTextureDeclarationFact[] {
  const declarations = Array.isArray(json["textures"]) ? (json["textures"] as unknown[]) : [];
  const referenced = collectTextureIndicesReferencedByJson(json);
  return declarations.map((_, index) => ({ index, referenced: referenced.has(index) }));
}

function buildSamplerFacts(json: JsonRecord): AssetSafeCleanupSamplerFact[] {
  const samplers = Array.isArray(json["samplers"]) ? (json["samplers"] as unknown[]) : [];
  const textures = Array.isArray(json["textures"]) ? (json["textures"] as unknown[]) : [];
  const useCount = new Map<number, number>();
  for (const texture of textures) {
    if (isRecord(texture) && typeof texture["sampler"] === "number") {
      useCount.set(texture["sampler"], (useCount.get(texture["sampler"]) ?? 0) + 1);
    }
  }
  return samplers.map((sampler, index) => {
    const content = isRecord(sampler) ? Object.fromEntries(Object.entries(sampler).filter(([key]) => key !== "name")) : {};
    return { index, referencedByTextureCount: useCount.get(index) ?? 0, signature: canonicalJsonKey(content) };
  });
}

// ---------------------------------------------------------------------------
// Snapshot projection
// ---------------------------------------------------------------------------

function meshIndexOfPrimitive(primitive: Primitive, meshIndexOf: ReadonlyMap<Mesh, number>): number | undefined {
  for (const parent of primitive.listParents()) {
    if (parent instanceof Mesh) {
      return meshIndexOf.get(parent);
    }
  }
  return undefined;
}

function samplerTargetPath(sampler: AnimationSampler): string {
  const paths = new Set<string>();
  for (const parent of sampler.listParents()) {
    if (parent instanceof AnimationChannel) {
      paths.add(parent.getTargetPath() ?? "NONE");
    }
  }
  return paths.size === 0 ? "NONE" : Array.from(paths).sort().join("+");
}

function classifyAccessorReferrers(accessor: Accessor, meshIndexOf: ReadonlyMap<Mesh, number>): AssetSafeCleanupAccessorReferrer[] {
  const referrers: AssetSafeCleanupAccessorReferrer[] = [];
  for (const parent of nonRootParents(accessor)) {
    const before = referrers.length;
    if (parent instanceof Primitive) {
      const meshIndex = meshIndexOfPrimitive(parent, meshIndexOf);
      if (meshIndex !== undefined) {
        for (const semantic of parent.listSemantics()) {
          if (parent.getAttribute(semantic) === accessor) {
            referrers.push({ kind: "PRIMITIVE_ATTRIBUTE", semantic, meshIndex });
          }
        }
        if (parent.getIndices() === accessor) {
          referrers.push({ kind: "PRIMITIVE_INDICES", meshIndex });
        }
      }
    } else if (parent instanceof PrimitiveTarget) {
      const owner = parent.listParents().find((candidate): candidate is Primitive => candidate instanceof Primitive);
      const meshIndex = owner === undefined ? undefined : meshIndexOfPrimitive(owner, meshIndexOf);
      if (meshIndex !== undefined) {
        for (const semantic of parent.listSemantics()) {
          if (parent.getAttribute(semantic) === accessor) {
            referrers.push({ kind: "MORPH_TARGET_ATTRIBUTE", semantic, meshIndex });
          }
        }
      }
    } else if (parent instanceof Skin) {
      if (parent.getInverseBindMatrices() === accessor) {
        referrers.push({ kind: "SKIN_INVERSE_BIND_MATRICES" });
      }
    } else if (parent instanceof AnimationSampler) {
      if (parent.getInput() === accessor) {
        referrers.push({ kind: "ANIMATION_SAMPLER_INPUT" });
      }
      if (parent.getOutput() === accessor) {
        referrers.push({ kind: "ANIMATION_SAMPLER_OUTPUT", targetPath: samplerTargetPath(parent) });
      }
    }
    if (referrers.length === before) {
      // Any parent whose relationship could not be positively classified.
      referrers.push({ kind: "UNKNOWN", parentType: parent.propertyType });
    }
  }
  return referrers.sort((left, right) => canonicalJsonKey(left).localeCompare(canonicalJsonKey(right)));
}

function buildAccessorFacts(accessors: readonly Accessor[], meshIndexOf: ReadonlyMap<Mesh, number>): AssetSafeCleanupAccessorFact[] {
  return accessors.map((accessor, index) => {
    const array = accessor.getArray();
    return {
      index,
      name: accessor.getName(),
      componentType: accessor.getComponentType(),
      elementType: accessor.getType(),
      normalized: accessor.getNormalized(),
      count: accessor.getCount(),
      minMaxKey: canonicalJsonKey([accessor.getMin([]), accessor.getMax([])]),
      sparse: accessor.getSparse(),
      contentHash: array === null ? null : hashBuffer(bytesOf(array)),
      byteLength: array === null ? 0 : array.byteLength,
      extrasKey: extrasKeyOf(accessor),
      extensionNames: extensionNamesOf(accessor),
      referrers: classifyAccessorReferrers(accessor, meshIndexOf),
    };
  });
}

interface MaterialOwners {
  readonly indices: ReadonlySet<number>;
  readonly unknown: boolean;
}

function resolveMaterialOwners(parent: Property, materialIndexOf: ReadonlyMap<Material, number>, depth: number): MaterialOwners {
  if (parent instanceof Material) {
    const index = materialIndexOf.get(parent);
    return index === undefined ? { indices: new Set(), unknown: true } : { indices: new Set([index]), unknown: false };
  }
  if (parent instanceof ExtensionProperty && depth < 4) {
    const owners = nonRootParents(parent);
    if (owners.length === 0) {
      return { indices: new Set(), unknown: true };
    }
    const indices = new Set<number>();
    let unknown = false;
    for (const owner of owners) {
      const resolved = resolveMaterialOwners(owner, materialIndexOf, depth + 1);
      resolved.indices.forEach((index) => indices.add(index));
      unknown = unknown || resolved.unknown;
    }
    return { indices, unknown };
  }
  return { indices: new Set(), unknown: true };
}

function buildImageFacts(textures: readonly Texture[], materialIndexOf: ReadonlyMap<Material, number>): AssetSafeCleanupImageFact[] {
  return textures.map((texture, index) => {
    const image = texture.getImage();
    const owners = new Set<number>();
    let unknown = false;
    for (const parent of nonRootParents(texture)) {
      const resolved = resolveMaterialOwners(parent, materialIndexOf, 0);
      resolved.indices.forEach((materialIndex) => owners.add(materialIndex));
      unknown = unknown || resolved.unknown;
    }
    return {
      index,
      name: texture.getName(),
      uri: texture.getURI(),
      mimeType: texture.getMimeType(),
      contentHash: image === null ? null : hashBuffer(bytesOf(image)),
      byteLength: image === null ? 0 : image.byteLength,
      extrasKey: extrasKeyOf(texture),
      extensionNames: extensionNamesOf(texture),
      referencingMaterialIndices: Array.from(owners).sort((left, right) => left - right),
      hasUnknownReferrer: unknown,
    };
  });
}

function materialDuplicateSignature(material: Material, textureIndexOf: ReadonlyMap<Texture, number>): string | null {
  if (material.listExtensions().length > 0) {
    return null;
  }
  const slots = [
    ["baseColor", material.getBaseColorTexture(), material.getBaseColorTextureInfo()],
    ["emissive", material.getEmissiveTexture(), material.getEmissiveTextureInfo()],
    ["normal", material.getNormalTexture(), material.getNormalTextureInfo()],
    ["occlusion", material.getOcclusionTexture(), material.getOcclusionTextureInfo()],
    ["metallicRoughness", material.getMetallicRoughnessTexture(), material.getMetallicRoughnessTextureInfo()],
  ] as const;
  const textures: Record<string, unknown> = {};
  for (const [slot, texture, info] of slots) {
    if (texture === null) {
      textures[slot] = null;
      continue;
    }
    if (info !== null && info.listExtensions().length > 0) {
      return null;
    }
    textures[slot] = {
      image: textureIndexOf.get(texture) ?? null,
      texCoord: info?.getTexCoord() ?? 0,
      magFilter: info?.getMagFilter() ?? null,
      minFilter: info?.getMinFilter() ?? null,
      wrapS: info?.getWrapS() ?? null,
      wrapT: info?.getWrapT() ?? null,
    };
  }
  return canonicalJsonKey({
    alphaMode: material.getAlphaMode(),
    alphaCutoff: material.getAlphaCutoff(),
    doubleSided: material.getDoubleSided(),
    baseColorFactor: material.getBaseColorFactor(),
    emissiveFactor: material.getEmissiveFactor(),
    metallicFactor: material.getMetallicFactor(),
    roughnessFactor: material.getRoughnessFactor(),
    normalScale: material.getNormalScale(),
    occlusionStrength: material.getOcclusionStrength(),
    extras: material.getExtras(),
    textures,
  });
}

function buildMaterialFacts(
  materials: readonly Material[],
  textureIndexOf: ReadonlyMap<Texture, number>,
): AssetSafeCleanupMaterialFact[] {
  return materials.map((material, index) => {
    const parents = nonRootParents(material);
    return {
      index,
      name: material.getName(),
      referrerCount: parents.filter((parent) => parent instanceof Primitive).length,
      hasUnknownReferrer: parents.some((parent) => !(parent instanceof Primitive)),
      extrasKey: extrasKeyOf(material),
      extensionNames: extensionNamesOf(material),
      duplicateSignature: materialDuplicateSignature(material, textureIndexOf),
    };
  });
}

function reportFacts(properties: readonly Property[]): AssetSafeCleanupReportFact[] {
  return properties.map((property, index) => ({ index, referenced: nonRootParents(property).length > 0 }));
}

function listLightProperties(document: Document): Property[] {
  const extension = document.getRoot().listExtensionsUsed().find((candidate) => candidate.extensionName === KHRLightsPunctual.EXTENSION_NAME);
  return extension === undefined ? [] : extension.listProperties();
}

function indexMap<T>(values: readonly T[]): Map<T, number> {
  return new Map(values.map((value, index) => [value, index] as const));
}

/** Cheap pre-check (no hashing): the fact-projection budget over accessor/image/material counts and payload bytes. */
export function findAssetSafeCleanupBudgetViolation(document: Document, budget: AssetSafeCleanupResourceBudget): string | undefined {
  const root = document.getRoot();
  const resourceCount = root.listAccessors().length + root.listTextures().length + root.listMaterials().length;
  if (resourceCount > budget.maxResourceCount) {
    return `document carries ${String(resourceCount)} accessors+images+materials, exceeding maxResourceCount ${String(budget.maxResourceCount)}.`;
  }
  let hashedBytes = 0;
  for (const accessor of root.listAccessors()) {
    hashedBytes += accessor.getArray()?.byteLength ?? 0;
  }
  for (const texture of root.listTextures()) {
    hashedBytes += texture.getImage()?.byteLength ?? 0;
  }
  if (hashedBytes > budget.maxHashedBytes) {
    return `document carries ${String(hashedBytes)} hashable payload bytes, exceeding maxHashedBytes ${String(budget.maxHashedBytes)}.`;
  }
  return undefined;
}

/** Projects the derived `document` (plus its source `json`, read-only) into a Document-free {@link AssetSafeCleanupSnapshot}. Pure read; mutates nothing. */
export function buildAssetSafeCleanupSnapshot(document: Document, json: JsonRecord): AssetSafeCleanupSnapshot {
  const root = document.getRoot();
  const meshes = root.listMeshes();
  const accessors = root.listAccessors();
  const textures = root.listTextures();
  const materials = root.listMaterials();
  const meshIndexOf = indexMap(meshes);
  const textureIndexOf = indexMap(textures);
  const materialIndexOf = indexMap(materials);
  return {
    snapshotVersion: ASSET_SAFE_CLEANUP_SNAPSHOT_VERSION,
    observedExtensionNames: collectObservedExtensionNames(json),
    registeredExtensionNames: [...ASSET_SAFE_CLEANUP_REGISTERED_EXTENSION_NAMES],
    accessors: buildAccessorFacts(accessors, meshIndexOf),
    images: buildImageFacts(textures, materialIndexOf),
    materials: buildMaterialFacts(materials, textureIndexOf),
    textureDeclarations: buildTextureDeclarationFacts(json),
    samplers: buildSamplerFacts(json),
    meshes: reportFacts(meshes),
    cameras: reportFacts(root.listCameras()),
    lights: reportFacts(listLightProperties(document)),
    skins: reportFacts(root.listSkins()),
    primitiveCount: meshes.reduce((sum, mesh) => sum + mesh.listPrimitives().length, 0),
    nodeCount: root.listNodes().length,
    sceneCount: root.listScenes().length,
    animationCount: root.listAnimations().length,
  };
}

/** Measures the per-class counts of `document` (+ JSON-level declarations). */
export function measureAssetSafeCleanupCounts(document: Document, json: JsonRecord): AssetSafeCleanupCounts {
  const root = document.getRoot();
  const meshes = root.listMeshes();
  const counts: Record<AssetSafeCleanupResourceClass, number> = {
    ACCESSOR: root.listAccessors().length,
    IMAGE: root.listTextures().length,
    MATERIAL: root.listMaterials().length,
    TEXTURE_DECLARATION: Array.isArray(json["textures"]) ? (json["textures"] as unknown[]).length : 0,
    SAMPLER_DECLARATION: Array.isArray(json["samplers"]) ? (json["samplers"] as unknown[]).length : 0,
    MESH: meshes.length,
    PRIMITIVE: meshes.reduce((sum, mesh) => sum + mesh.listPrimitives().length, 0),
    NODE: root.listNodes().length,
    SCENE: root.listScenes().length,
    CAMERA: root.listCameras().length,
    LIGHT: listLightProperties(document).length,
    SKIN: root.listSkins().length,
    ANIMATION: root.listAnimations().length,
  };
  return counts;
}

// ---------------------------------------------------------------------------
// Application
// ---------------------------------------------------------------------------

export type AssetSafeCleanupApplyResult =
  | { readonly status: "APPLIED"; readonly appliedRemovalCount: number; readonly appliedRemovedPayloadBytes: number }
  | { readonly status: "FAILED"; readonly failureCode: AssetSafeCleanupFailureCode; readonly reason: string };

interface PlannedRemoval {
  readonly item: AssetSafeCleanupPlanItem;
  readonly drop: Property;
  readonly survivor: Property | undefined;
  /** Non-root parents of `drop` recorded BEFORE any mutation (dedup rebinding target set). */
  readonly parentsBefore: readonly Property[];
  readonly payloadBytes: number;
}

function fail(failureCode: AssetSafeCleanupFailureCode, reason: string): AssetSafeCleanupApplyResult {
  return { status: "FAILED", failureCode, reason };
}

/**
 * Applies `plan`'s AUTO_SAFE items to the derived `document`. Every
 * mutation is verified against the live Document first; on ANY
 * precondition failure nothing is mutated. Idempotent by construction: a
 * plan with no AUTO_SAFE item is a no-op.
 */
export function applyAssetSafeCleanupPlan(document: Document, plan: AssetSafeCleanupPlan): AssetSafeCleanupApplyResult {
  const root = document.getRoot();
  const accessors = root.listAccessors();
  const textures = root.listTextures();
  const materials = root.listMaterials();
  const liveCounts: Partial<Record<AssetSafeCleanupResourceClass, number>> = {
    ACCESSOR: accessors.length,
    IMAGE: textures.length,
    MATERIAL: materials.length,
  };
  for (const summary of plan.classSummaries) {
    const live = liveCounts[summary.resourceClass];
    if (live !== undefined && live !== summary.sourceCount) {
      return fail(
        "APPLICATION_PRECONDITION_FAILED",
        `${summary.resourceClass} count changed between planning (${String(summary.sourceCount)}) and application (${String(live)}).`,
      );
    }
  }
  const materialIndexOf = indexMap(materials);
  const prunedMaterialIndices = new Set(
    listAssetSafeCleanupMutations(plan)
      .filter((item) => item.resourceClass === "MATERIAL" && item.action === "PRUNE")
      .map((item) => item.sourceIndex),
  );

  // ---- Phase 1: resolve + verify every mutation BEFORE changing anything. ----
  const removals: PlannedRemoval[] = [];
  for (const item of listAssetSafeCleanupMutations(plan)) {
    const at = <T>(list: readonly T[]): T | undefined => list[item.sourceIndex];
    const survivorAt = <T>(list: readonly T[]): T | undefined => (item.survivorIndex === null ? undefined : list[item.survivorIndex]);
    if (item.resourceClass === "ACCESSOR") {
      const drop = at(accessors);
      if (drop === undefined) {
        return fail("APPLICATION_PRECONDITION_FAILED", `${item.locator} does not exist.`);
      }
      const parents = nonRootParents(drop);
      if (item.action === "PRUNE") {
        if (parents.length > 0) {
          return fail("APPLICATION_PRECONDITION_FAILED", `${item.locator} gained a referrer; refusing to prune.`);
        }
        removals.push({ item, drop, survivor: undefined, parentsBefore: [], payloadBytes: drop.getArray()?.byteLength ?? 0 });
        continue;
      }
      const survivor = survivorAt(accessors);
      const dropArray = drop.getArray();
      const survivorArray = survivor?.getArray() ?? null;
      if (
        survivor === undefined ||
        survivor === drop ||
        dropArray === null ||
        survivorArray === null ||
        drop.getSparse() ||
        survivor.getSparse() ||
        drop.getType() !== survivor.getType() ||
        drop.getComponentType() !== survivor.getComponentType() ||
        drop.getNormalized() !== survivor.getNormalized() ||
        drop.getCount() !== survivor.getCount() ||
        !viewsByteEqual(dropArray, survivorArray)
      ) {
        return fail("APPLICATION_PRECONDITION_FAILED", `${item.locator} is not byte-identical to its planned survivor; refusing to dedup.`);
      }
      // Defense in depth behind the planner's DOWNSTREAM_MUTATION_ALIASING_HAZARD
      // rule: a plan that (wrongly) merges a primitive/morph-target-owned
      // accessor is refused BEFORE any mutation, never applied.
      if (parents.some(isDownstreamMutableParent) || nonRootParents(survivor).some(isDownstreamMutableParent)) {
        return fail(
          "APPLICATION_PRECONDITION_FAILED",
          `${item.locator} or its planned survivor is owned by a primitive or morph target; refusing to create shared geometry accessor ownership (DOWNSTREAM_MUTATION_ALIASING_HAZARD).`,
        );
      }
      removals.push({ item, drop, survivor, parentsBefore: parents, payloadBytes: dropArray.byteLength });
      continue;
    }
    if (item.resourceClass === "MATERIAL") {
      const drop = at(materials);
      if (drop === undefined || nonRootParents(drop).length > 0) {
        return fail("APPLICATION_PRECONDITION_FAILED", `${item.locator} is missing or gained a referrer; refusing to prune.`);
      }
      removals.push({ item, drop, survivor: undefined, parentsBefore: [], payloadBytes: 0 });
      continue;
    }
    if (item.resourceClass === "IMAGE") {
      const drop = at(textures);
      if (drop === undefined) {
        return fail("APPLICATION_PRECONDITION_FAILED", `${item.locator} does not exist.`);
      }
      const parents = nonRootParents(drop);
      const image = drop.getImage();
      if (item.action === "PRUNE") {
        for (const parent of parents) {
          const owners = resolveMaterialOwners(parent, materialIndexOf, 0);
          if (owners.unknown || owners.indices.size === 0 || Array.from(owners.indices).some((index) => !prunedMaterialIndices.has(index))) {
            return fail("APPLICATION_PRECONDITION_FAILED", `${item.locator} is still referenced by a retained resource; refusing to prune.`);
          }
        }
        removals.push({ item, drop, survivor: undefined, parentsBefore: [], payloadBytes: image?.byteLength ?? 0 });
        continue;
      }
      const survivor = survivorAt(textures);
      const survivorImage = survivor?.getImage() ?? null;
      if (
        survivor === undefined ||
        survivor === drop ||
        image === null ||
        survivorImage === null ||
        drop.getMimeType() !== survivor.getMimeType() ||
        !viewsByteEqual(image, survivorImage)
      ) {
        return fail("APPLICATION_PRECONDITION_FAILED", `${item.locator} is not byte-identical to its planned survivor; refusing to dedup.`);
      }
      removals.push({ item, drop, survivor, parentsBefore: parents, payloadBytes: image.byteLength });
      continue;
    }
    return fail("APPLICATION_PRECONDITION_FAILED", `${item.locator} is in a class no cleanup may mutate.`);
  }

  const plannedBytes = plan.totalPlannedRemovedPayloadBytes;
  const verifiedBytes = removals.reduce((sum, removal) => sum + removal.payloadBytes, 0);
  if (verifiedBytes !== plannedBytes || removals.length !== plan.totalPlannedRemovalCount) {
    return fail(
      "APPLICATION_VERIFICATION_FAILED",
      `planned ${String(plan.totalPlannedRemovalCount)} removals / ${String(plannedBytes)} bytes but the live Document verifies ${String(removals.length)} / ${String(verifiedBytes)}.`,
    );
  }

  // ---- Phase 2: mutate in a fixed order (dedup rebinds, then prunes; materials before the images they own). ----
  const order = (removal: PlannedRemoval): number => {
    const cls = removal.item.resourceClass;
    const dedup = removal.item.action === "DEDUP_DROP";
    if (cls === "ACCESSOR") {
      return dedup ? 0 : 1;
    }
    if (cls === "MATERIAL") {
      return 2;
    }
    return dedup ? 4 : 3;
  };
  const ordered = [...removals].sort((left, right) => order(left) - order(right) || left.item.sourceIndex - right.item.sourceIndex);
  for (const removal of ordered) {
    if (removal.survivor !== undefined) {
      for (const parent of removal.parentsBefore) {
        parent.swap(removal.drop, removal.survivor);
      }
    }
    removal.drop.dispose();
  }

  // ---- Phase 3: verify the outcome against the live Document. ----
  for (const removal of removals) {
    if (!removal.drop.isDisposed()) {
      return fail("APPLICATION_VERIFICATION_FAILED", `${removal.item.locator} was not disposed.`);
    }
    if (removal.survivor !== undefined) {
      if (removal.survivor.isDisposed()) {
        return fail("APPLICATION_VERIFICATION_FAILED", `survivor of ${removal.item.locator} was disposed.`);
      }
      const survivorParents = new Set(removal.survivor.listParents());
      if (!removal.parentsBefore.every((parent) => survivorParents.has(parent))) {
        return fail("APPLICATION_VERIFICATION_FAILED", `a referrer of ${removal.item.locator} was not rebound to its survivor.`);
      }
    }
  }
  const expectedAfter = (resourceClass: "ACCESSOR" | "IMAGE" | "MATERIAL"): number =>
    plan.classSummaries.find((summary) => summary.resourceClass === resourceClass)?.plannedAfterCount ?? -1;
  if (
    root.listAccessors().length !== expectedAfter("ACCESSOR") ||
    root.listTextures().length !== expectedAfter("IMAGE") ||
    root.listMaterials().length !== expectedAfter("MATERIAL")
  ) {
    return fail("APPLICATION_VERIFICATION_FAILED", "measured post-application counts disagree with the plan.");
  }
  return { status: "APPLIED", appliedRemovalCount: removals.length, appliedRemovedPayloadBytes: verifiedBytes };
}

// ---------------------------------------------------------------------------
// End-to-end pass
// ---------------------------------------------------------------------------

export interface RunAssetSafeCleanupInput {
  /** The source JSON the Document was parsed from (read-only; observed for extension names and JSON-level declarations). */
  readonly json: JsonRecord;
  readonly identity: AssetSafeCleanupSourceIdentity;
  readonly resourceBudget: AssetSafeCleanupResourceBudget;
}

export type AssetSafeCleanupRunResult =
  | { readonly status: "COMPLETED"; readonly evidence: AssetSafeCleanupEvidence }
  | { readonly status: "FAILED"; readonly failureCode: AssetSafeCleanupFailureCode; readonly reason: string };

/**
 * One complete cleanup pass over a derived `document`: budget check ->
 * snapshot -> plan -> apply -> re-plan (idempotence proof) -> evidence.
 * Mutates ONLY the derived `document`, only with proven-safe items.
 */
export function runAssetSafeCleanupOnDocument(document: Document, input: RunAssetSafeCleanupInput): AssetSafeCleanupRunResult {
  const violation = findAssetSafeCleanupBudgetViolation(document, input.resourceBudget);
  if (violation !== undefined) {
    return { status: "FAILED", failureCode: "RESOURCE_LIMIT", reason: violation };
  }
  const countsBefore = measureAssetSafeCleanupCounts(document, input.json);
  const planned = planAssetSafeCleanup(buildAssetSafeCleanupSnapshot(document, input.json));
  if (planned.status !== "PLANNED") {
    return { status: "FAILED", failureCode: "INVALID_SNAPSHOT", reason: planned.reason };
  }
  const applied = applyAssetSafeCleanupPlan(document, planned.plan);
  if (applied.status === "FAILED") {
    return applied;
  }
  const replanned = planAssetSafeCleanup(buildAssetSafeCleanupSnapshot(document, input.json));
  if (replanned.status !== "PLANNED") {
    return { status: "FAILED", failureCode: "INVALID_SNAPSHOT", reason: replanned.reason };
  }
  if (replanned.plan.totalPlannedRemovalCount !== 0) {
    return {
      status: "FAILED",
      failureCode: "NOT_IDEMPOTENT",
      reason: `a second planning pass over the cleaned Document still plans ${String(replanned.plan.totalPlannedRemovalCount)} removal(s).`,
    };
  }
  const countsAfter = measureAssetSafeCleanupCounts(document, input.json);
  for (const resourceClass of ASSET_SAFE_CLEANUP_RESOURCE_CLASS_ORDER) {
    if (resourceClass !== "ACCESSOR" && resourceClass !== "IMAGE" && resourceClass !== "MATERIAL" && countsBefore[resourceClass] !== countsAfter[resourceClass]) {
      return {
        status: "FAILED",
        failureCode: "APPLICATION_VERIFICATION_FAILED",
        reason: `${resourceClass} count changed (${String(countsBefore[resourceClass])} -> ${String(countsAfter[resourceClass])}) although no cleanup may mutate that class.`,
      };
    }
  }
  return {
    status: "COMPLETED",
    evidence: {
      evidenceVersion: ASSET_SAFE_CLEANUP_EVIDENCE_VERSION,
      implementationVersion: planned.plan.implementationVersion,
      sourceGraphHash: input.identity.sourceGraphHash,
      contentSelectionIdentityValue: input.identity.contentSelectionIdentityValue ?? null,
      outcome: applied.appliedRemovalCount > 0 ? "APPLIED" : "NO_CHANGE",
      plan: planned.plan,
      countsBefore,
      countsAfter,
      appliedRemovalCount: applied.appliedRemovalCount,
      appliedRemovedPayloadBytes: applied.appliedRemovedPayloadBytes,
      secondPassPlannedRemovalCount: replanned.plan.totalPlannedRemovalCount,
    },
  };
}
