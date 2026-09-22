import { isInspectionStructuralLocator } from "./content-identity.ts";
import type { InspectionMaterialEntry } from "./material-inventory.ts";
import type { InspectionImageEntry, InspectionTextureEntry } from "./texture-inventory.ts";

/** Aggregate relationship checks belong here, not in an isolated texture factory. */
export function hasConsistentTextureInventory(
  sourceGraphHash: string,
  images: readonly InspectionImageEntry[],
  textures: readonly InspectionTextureEntry[],
  materials: readonly InspectionMaterialEntry[],
): boolean {
  const imageIds = new Set<string>();
  const textureIds = new Set<string>();
  for (const image of images) {
    if (!isInspectionStructuralLocator(image.imageId) || image.imageId.kind !== "image" || image.imageId.sourceGraphHash !== sourceGraphHash || imageIds.has(image.imageId.value)) return false;
    imageIds.add(image.imageId.value);
  }
  for (const texture of textures) {
    if (!isInspectionStructuralLocator(texture.textureId) || texture.textureId.kind !== "texture" || texture.textureId.sourceGraphHash !== sourceGraphHash || textureIds.has(texture.textureId.value)) return false;
    textureIds.add(texture.textureId.value);
    if (texture.imageId !== undefined && (!isInspectionStructuralLocator(texture.imageId) || !imageIds.has(texture.imageId.value))) return false;
  }
  for (const material of materials) {
    if (!isInspectionStructuralLocator(material.materialId) || material.materialId.sourceGraphHash !== sourceGraphHash) return false;
    for (const slot of material.textureSlots) {
      if (!isInspectionStructuralLocator(slot.textureId) || !textureIds.has(slot.textureId.value)) return false;
    }
  }
  return true;
}
