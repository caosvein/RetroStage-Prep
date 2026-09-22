/**
 * RSP-5 prompt §18 ("Materials/textures"): material sharing, PBR/unlit,
 * alpha mode, double-sided state, texture slots and `asset-semantics`
 * roles, sampler/UV-set/texture-transform relationships, and "no data
 * texture silently treated as color."
 *
 * Every {@link InspectionMaterialTextureSlotEntry} carries its
 * `semanticClass`, derived from `@retrostage-prep/asset-semantics`'s
 * `classifyTextureRole` -- never re-derived locally -- which is exactly the
 * mechanism that satisfies "no data texture silently treated as color"
 * (§18) at the data-contract level: a consumer reading `semanticClass`
 * never has to guess.
 */

import { classifyTextureRole, type TextureSemanticClass } from "@retrostage-prep/asset-semantics";

import { createMaterialStructuralLocator, type InspectionStructuralLocator } from "./content-identity.ts";

const INSPECTION_MATERIAL_MODEL_VALUES = [
  "PBR_METALLIC_ROUGHNESS",
  "PBR_SPECULAR_GLOSSINESS",
  "UNLIT",
  "UNKNOWN",
] as const;
export type InspectionMaterialModel = (typeof INSPECTION_MATERIAL_MODEL_VALUES)[number];
export const INSPECTION_MATERIAL_MODELS: readonly InspectionMaterialModel[] = INSPECTION_MATERIAL_MODEL_VALUES;
export function isInspectionMaterialModel(value: unknown): value is InspectionMaterialModel {
  return typeof value === "string" && (INSPECTION_MATERIAL_MODEL_VALUES as readonly string[]).includes(value);
}

/** glTF's own three `material.alphaMode` values -- distinct from asset-semantics's broader `AlphaSemanticMode` policy vocabulary, which this module does not redefine or duplicate. */
const INSPECTION_MATERIAL_ALPHA_MODE_VALUES = ["OPAQUE", "MASK", "BLEND"] as const;
export type InspectionMaterialAlphaMode = (typeof INSPECTION_MATERIAL_ALPHA_MODE_VALUES)[number];
export const INSPECTION_MATERIAL_ALPHA_MODES: readonly InspectionMaterialAlphaMode[] = INSPECTION_MATERIAL_ALPHA_MODE_VALUES;
export function isInspectionMaterialAlphaMode(value: unknown): value is InspectionMaterialAlphaMode {
  return typeof value === "string" && (INSPECTION_MATERIAL_ALPHA_MODE_VALUES as readonly string[]).includes(value);
}

const INSPECTION_MATERIAL_TEXTURE_SLOT_VALUES = [
  "baseColor",
  "metallicRoughness",
  "normal",
  "occlusion",
  "emissive",
] as const;
export type InspectionMaterialTextureSlot = (typeof INSPECTION_MATERIAL_TEXTURE_SLOT_VALUES)[number];
export const INSPECTION_MATERIAL_TEXTURE_SLOTS: readonly InspectionMaterialTextureSlot[] =
  INSPECTION_MATERIAL_TEXTURE_SLOT_VALUES;
export function isInspectionMaterialTextureSlot(value: unknown): value is InspectionMaterialTextureSlot {
  return typeof value === "string" && (INSPECTION_MATERIAL_TEXTURE_SLOT_VALUES as readonly string[]).includes(value);
}

/**
 * `metallicRoughness` packs two asset-semantics roles (`metallic` in B,
 * `roughness` in G) into one physical glTF texture slot -- there is no
 * single `KnownTextureRole` naming it. Both underlying roles classify as
 * `DATA` in asset-semantics, so the combined slot's own semantic class is
 * unambiguously `DATA` too; this is asserted directly here rather than by
 * calling `classifyTextureRole("metallicRoughness")` (which would fall
 * through to asset-semantics's `UNCLASSIFIED`, since that string is not one
 * of its `KNOWN_TEXTURE_ROLES` -- `UNCLASSIFIED` would be misleading here,
 * since Prep does in fact know this slot is data, just not through a single
 * named role).
 */
function classifyMaterialTextureSlot(slot: InspectionMaterialTextureSlot): TextureSemanticClass {
  if (slot === "metallicRoughness") {
    return "DATA";
  }
  return classifyTextureRole(slot);
}

function isNonEmptyTrimmedString(value: unknown): value is string {
  return typeof value === "string" && value.length > 0 && value === value.trim();
}
function isBoolean(value: unknown): value is boolean {
  return typeof value === "boolean";
}
function isInspectionStructuralLocatorOfKind(value: unknown, kind: string): value is InspectionStructuralLocator {
  return typeof value === "object" && value !== null && (value as Record<string, unknown>).kind === kind;
}

/**
 * CORR1 blocker #7 (2026-09-18): `KHR_texture_transform`'s own four
 * governed fields (see `@gltf-transform/extensions`' `Transform`
 * property -- `getOffset()`/`getRotation()`/`getScale()`/`getTexCoord()`).
 * `texCoord` is the extension's own OPTIONAL UV-set override -- absent
 * (`undefined` here, `null` in the installed API) means "do not override
 * the slot's own declared `texCoord`", never `0` by default.
 */
export interface InspectionTextureTransformEvidence {
  readonly offset: readonly [number, number];
  readonly rotation: number;
  readonly scale: readonly [number, number];
  readonly texCoord?: number;
}

export function isInspectionTextureTransformEvidence(value: unknown): value is InspectionTextureTransformEvidence {
  if (typeof value !== "object" || value === null) {
    return false;
  }
  const c = value as Record<string, unknown>;
  if (
    !Array.isArray(c.offset) ||
    c.offset.length !== 2 ||
    !c.offset.every((v) => typeof v === "number" && Number.isFinite(v))
  ) {
    return false;
  }
  if (typeof c.rotation !== "number" || !Number.isFinite(c.rotation)) {
    return false;
  }
  if (
    !Array.isArray(c.scale) ||
    c.scale.length !== 2 ||
    !c.scale.every((v) => typeof v === "number" && Number.isFinite(v))
  ) {
    return false;
  }
  if (c.texCoord !== undefined && (!Number.isInteger(c.texCoord) || (c.texCoord as number) < 0)) {
    return false;
  }
  return true;
}

export interface CreateInspectionTextureTransformEvidenceInput {
  readonly offset: readonly [number, number];
  readonly rotation: number;
  readonly scale: readonly [number, number];
  readonly texCoord?: number;
}

/** The only supported way to construct an {@link InspectionTextureTransformEvidence} -- validates and freezes, exactly like every other `create*` factory in this package. */
export function createInspectionTextureTransformEvidence(
  input: CreateInspectionTextureTransformEvidenceInput,
): InspectionTextureTransformEvidence {
  const candidate: InspectionTextureTransformEvidence = {
    offset: [input.offset[0], input.offset[1]],
    rotation: input.rotation,
    scale: [input.scale[0], input.scale[1]],
    ...(input.texCoord !== undefined ? { texCoord: input.texCoord } : {}),
  };
  if (!isInspectionTextureTransformEvidence(candidate)) {
    throw new TypeError("InspectionTextureTransformEvidence: offset/scale must be finite 2-tuples, rotation a finite number, and texCoord (if present) a non-negative integer.");
  }
  return Object.freeze(candidate);
}

export interface InspectionMaterialTextureSlotEntry {
  readonly slot: InspectionMaterialTextureSlot;
  readonly textureId: InspectionStructuralLocator;
  readonly texCoordSet: number;
  readonly semanticClass: TextureSemanticClass;
  readonly textureTransform?: InspectionTextureTransformEvidence;
}

export interface CreateInspectionMaterialTextureSlotEntryInput {
  readonly slot: InspectionMaterialTextureSlot;
  readonly textureId: InspectionStructuralLocator;
  readonly texCoordSet: number;
  readonly textureTransform?: InspectionTextureTransformEvidence;
}

export function createInspectionMaterialTextureSlotEntry(
  input: CreateInspectionMaterialTextureSlotEntryInput,
): InspectionMaterialTextureSlotEntry {
  if (!isInspectionMaterialTextureSlot(input.slot)) {
    throw new TypeError("InspectionMaterialTextureSlotEntry.slot must be a valid InspectionMaterialTextureSlot.");
  }
  if (!isInspectionStructuralLocatorOfKind(input.textureId, "texture")) {
    throw new TypeError("InspectionMaterialTextureSlotEntry.textureId must be a texture InspectionStructuralLocator.");
  }
  if (!Number.isInteger(input.texCoordSet) || input.texCoordSet < 0) {
    throw new TypeError("InspectionMaterialTextureSlotEntry.texCoordSet must be a non-negative integer.");
  }
  if (input.textureTransform !== undefined && !isInspectionTextureTransformEvidence(input.textureTransform)) {
    throw new TypeError("InspectionMaterialTextureSlotEntry.textureTransform, if present, must be a valid InspectionTextureTransformEvidence.");
  }
  return Object.freeze({
    slot: input.slot,
    textureId: input.textureId,
    texCoordSet: input.texCoordSet,
    semanticClass: classifyMaterialTextureSlot(input.slot),
    ...(input.textureTransform !== undefined ? { textureTransform: input.textureTransform } : {}),
  });
}

export function isInspectionMaterialTextureSlotEntry(value: unknown): value is InspectionMaterialTextureSlotEntry {
  if (typeof value !== "object" || value === null) {
    return false;
  }
  const c = value as Record<string, unknown>;
  if (!isInspectionMaterialTextureSlot(c.slot) || !isInspectionStructuralLocatorOfKind(c.textureId, "texture")) {
    return false;
  }
  if (!Number.isInteger(c.texCoordSet) || (c.texCoordSet as number) < 0) {
    return false;
  }
  if (c.semanticClass !== classifyMaterialTextureSlot(c.slot)) {
    return false;
  }
  if (c.textureTransform !== undefined && !isInspectionTextureTransformEvidence(c.textureTransform)) {
    return false;
  }
  return true;
}

/**
 * CORR1 blocker #7 (2026-09-18): bounded, Prep-owned projection of
 * `KHR_texture_transform` evidence, keyed by {@link InspectionMaterialTextureSlot}
 * alone -- deliberately NOT a field on {@link InspectionMaterialTextureSlotEntry}
 * (whose `textureId` is mandatory and requires the `textures[]`/`images[]`
 * declared-array index-correspondence population `gltf-transform-worker.ts`'s
 * own doc comment discloses as a separate, deferred gap). `KHR_texture_transform`
 * attaches to a `TextureInfo`, not a `Texture`/`Image`, so this evidence has no
 * dependency on that gap at all -- see `extension-gate.ts`'s own doc comment.
 * At most one entry per {@link InspectionMaterialTextureSlot} value (five slots
 * total), so this array is always small and bounded by construction.
 */
export interface InspectionMaterialTextureTransformEntry {
  readonly slot: InspectionMaterialTextureSlot;
  readonly transform: InspectionTextureTransformEvidence;
}

export interface CreateInspectionMaterialTextureTransformEntryInput {
  readonly slot: InspectionMaterialTextureSlot;
  readonly transform: InspectionTextureTransformEvidence;
}

export function createInspectionMaterialTextureTransformEntry(
  input: CreateInspectionMaterialTextureTransformEntryInput,
): InspectionMaterialTextureTransformEntry {
  if (!isInspectionMaterialTextureSlot(input.slot)) {
    throw new TypeError("InspectionMaterialTextureTransformEntry.slot must be a valid InspectionMaterialTextureSlot.");
  }
  if (!isInspectionTextureTransformEvidence(input.transform)) {
    throw new TypeError("InspectionMaterialTextureTransformEntry.transform must be a valid InspectionTextureTransformEvidence.");
  }
  return Object.freeze({ slot: input.slot, transform: input.transform });
}

export function isInspectionMaterialTextureTransformEntry(value: unknown): value is InspectionMaterialTextureTransformEntry {
  if (typeof value !== "object" || value === null) {
    return false;
  }
  const c = value as Record<string, unknown>;
  return isInspectionMaterialTextureSlot(c.slot) && isInspectionTextureTransformEvidence(c.transform);
}

/**
 * RSP-5 task 15 correction (2026-09-21): bounded, Prep-owned projection of
 * `KHR_materials_specular` evidence
 * (https://github.com/KhronosGroup/glTF/blob/main/extensions/2.0/Khronos/KHR_materials_specular/)
 * -- a material-level dielectric-specular-reflectivity modifier on the base
 * PBR metallic-roughness model, never a distinct {@link InspectionMaterialModel}
 * of its own (unlike `KHR_materials_unlit`/`KHR_materials_pbrSpecularGlossiness`,
 * which replace the whole shading model outright). Deliberately does NOT
 * carry a `textureId` for `specularTexture`/`specularColorTexture` --
 * mirroring {@link InspectionMaterialTextureTransformEntry}'s own precedent
 * (see `extension-gate.ts`'s doc comment) -- because that would require the
 * still-deferred `textures[]`/`images[]` index-alignment gap this
 * correction does not solve; `hasSpecularTexture`/`hasSpecularColorTexture`
 * instead honestly record presence/absence only, never a fabricated index.
 * The underlying texture bytes/dimensions themselves are still fully
 * accounted for in `InspectionResult.images`/`resourceBudget.textureCost`
 * regardless of this evidence -- glTF's own `images[]`/`textures[]` arrays
 * are core, declared-array-driven data populated independently of which
 * material extension references a given texture.
 */
export interface InspectionMaterialSpecularEvidence {
  readonly specularFactor: number;
  readonly specularColorFactor: readonly [number, number, number];
  readonly hasSpecularTexture: boolean;
  readonly hasSpecularColorTexture: boolean;
}

export function isInspectionMaterialSpecularEvidence(value: unknown): value is InspectionMaterialSpecularEvidence {
  if (typeof value !== "object" || value === null) {
    return false;
  }
  const c = value as Record<string, unknown>;
  if (typeof c.specularFactor !== "number" || !Number.isFinite(c.specularFactor)) {
    return false;
  }
  if (
    !Array.isArray(c.specularColorFactor) ||
    c.specularColorFactor.length !== 3 ||
    !c.specularColorFactor.every((v) => typeof v === "number" && Number.isFinite(v))
  ) {
    return false;
  }
  return typeof c.hasSpecularTexture === "boolean" && typeof c.hasSpecularColorTexture === "boolean";
}

export interface CreateInspectionMaterialSpecularEvidenceInput {
  readonly specularFactor: number;
  readonly specularColorFactor: readonly [number, number, number];
  readonly hasSpecularTexture: boolean;
  readonly hasSpecularColorTexture: boolean;
}

/** The only supported way to construct an {@link InspectionMaterialSpecularEvidence} -- validates and freezes, exactly like every other `create*` factory in this module. */
export function createInspectionMaterialSpecularEvidence(
  input: CreateInspectionMaterialSpecularEvidenceInput,
): InspectionMaterialSpecularEvidence {
  const candidate: InspectionMaterialSpecularEvidence = {
    specularFactor: input.specularFactor,
    specularColorFactor: [input.specularColorFactor[0], input.specularColorFactor[1], input.specularColorFactor[2]],
    hasSpecularTexture: input.hasSpecularTexture,
    hasSpecularColorTexture: input.hasSpecularColorTexture,
  };
  if (!isInspectionMaterialSpecularEvidence(candidate)) {
    throw new TypeError(
      "InspectionMaterialSpecularEvidence: specularFactor must be a finite number, specularColorFactor a finite 3-tuple, and both hasSpecularTexture/hasSpecularColorTexture booleans.",
    );
  }
  return Object.freeze(candidate);
}

export interface InspectionMaterialEntry {
  readonly materialId: InspectionStructuralLocator;
  readonly name?: string;
  readonly model: InspectionMaterialModel;
  readonly alphaMode: InspectionMaterialAlphaMode;
  readonly alphaCutoff?: number;
  readonly doubleSided: boolean;
  readonly textureSlots: readonly InspectionMaterialTextureSlotEntry[];
  /** CORR1 blocker #7: see {@link InspectionMaterialTextureTransformEntry}'s own doc comment. Always present as an array (possibly empty), never omitted, so a caller can tell "no KHR_texture_transform evidence" apart from "this material was never inspected for it". */
  readonly textureTransforms: readonly InspectionMaterialTextureTransformEntry[];
  /** RSP-5 task 15 correction: see {@link InspectionMaterialSpecularEvidence}'s own doc comment. Absent (never a fabricated default) when the material declares no `KHR_materials_specular` extension. */
  readonly specular?: InspectionMaterialSpecularEvidence;
}

export interface CreateInspectionMaterialEntryInput {
  readonly sourceGraphHash: string;
  readonly materialIndex: number;
  readonly name?: string;
  readonly model: InspectionMaterialModel;
  readonly alphaMode: InspectionMaterialAlphaMode;
  readonly alphaCutoff?: number;
  readonly doubleSided: boolean;
  readonly textureSlots?: readonly InspectionMaterialTextureSlotEntry[];
  readonly textureTransforms?: readonly InspectionMaterialTextureTransformEntry[];
  readonly specular?: InspectionMaterialSpecularEvidence;
}

export function createInspectionMaterialEntry(input: CreateInspectionMaterialEntryInput): InspectionMaterialEntry {
  const materialId = createMaterialStructuralLocator(input.sourceGraphHash, input.materialIndex);
  if (input.name !== undefined && !isNonEmptyTrimmedString(input.name)) {
    throw new TypeError("InspectionMaterialEntry.name, if present, must be a non-empty string.");
  }
  if (!isInspectionMaterialModel(input.model)) {
    throw new TypeError("InspectionMaterialEntry.model must be a valid InspectionMaterialModel.");
  }
  if (!isInspectionMaterialAlphaMode(input.alphaMode)) {
    throw new TypeError("InspectionMaterialEntry.alphaMode must be a valid InspectionMaterialAlphaMode.");
  }
  if (input.alphaCutoff !== undefined) {
    if (input.alphaMode !== "MASK") {
      throw new TypeError("InspectionMaterialEntry.alphaCutoff must be absent unless alphaMode is MASK.");
    }
    if (typeof input.alphaCutoff !== "number" || !Number.isFinite(input.alphaCutoff)) {
      throw new TypeError("InspectionMaterialEntry.alphaCutoff, if present, must be a finite number.");
    }
  }
  if (!isBoolean(input.doubleSided)) {
    throw new TypeError("InspectionMaterialEntry.doubleSided must be a boolean.");
  }
  const textureSlots = input.textureSlots ?? [];
  for (const slot of textureSlots) {
    if (!isInspectionMaterialTextureSlotEntry(slot)) {
      throw new TypeError("InspectionMaterialEntry.textureSlots must contain only InspectionMaterialTextureSlotEntry values.");
    }
  }
  const textureTransforms = input.textureTransforms ?? [];
  for (const entry of textureTransforms) {
    if (!isInspectionMaterialTextureTransformEntry(entry)) {
      throw new TypeError("InspectionMaterialEntry.textureTransforms must contain only InspectionMaterialTextureTransformEntry values.");
    }
  }
  if (input.specular !== undefined && !isInspectionMaterialSpecularEvidence(input.specular)) {
    throw new TypeError("InspectionMaterialEntry.specular, if present, must be a valid InspectionMaterialSpecularEvidence.");
  }
  return Object.freeze({
    materialId,
    ...(input.name !== undefined ? { name: input.name } : {}),
    model: input.model,
    alphaMode: input.alphaMode,
    ...(input.alphaCutoff !== undefined ? { alphaCutoff: input.alphaCutoff } : {}),
    doubleSided: input.doubleSided,
    textureSlots: Object.freeze([...textureSlots]),
    textureTransforms: Object.freeze([...textureTransforms]),
    ...(input.specular !== undefined ? { specular: input.specular } : {}),
  });
}

export function isInspectionMaterialEntry(value: unknown): value is InspectionMaterialEntry {
  if (typeof value !== "object" || value === null) {
    return false;
  }
  const c = value as Record<string, unknown>;
  if (!isInspectionStructuralLocatorOfKind(c.materialId, "material")) {
    return false;
  }
  if (c.name !== undefined && !isNonEmptyTrimmedString(c.name)) {
    return false;
  }
  if (!isInspectionMaterialModel(c.model) || !isInspectionMaterialAlphaMode(c.alphaMode) || !isBoolean(c.doubleSided)) {
    return false;
  }
  if (c.alphaCutoff !== undefined && (c.alphaMode !== "MASK" || typeof c.alphaCutoff !== "number" || !Number.isFinite(c.alphaCutoff))) {
    return false;
  }
  if (!Array.isArray(c.textureSlots) || !c.textureSlots.every((s) => isInspectionMaterialTextureSlotEntry(s))) {
    return false;
  }
  if (!Array.isArray(c.textureTransforms) || !c.textureTransforms.every((t) => isInspectionMaterialTextureTransformEntry(t))) {
    return false;
  }
  return c.specular === undefined || isInspectionMaterialSpecularEvidence(c.specular);
}
