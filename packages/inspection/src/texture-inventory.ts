/**
 * RSP-5 prompt §18 ("Materials/textures"): image/resource sharing and
 * MIME/content evidence, encoded size, dimensions/alpha when safely known,
 * and sampler/filter/wrap evidence.
 *
 * §21 ("Metric safety"): "Obtain texture dimensions only from safely
 * admitted evidence. Do not add an unreviewed decoder merely for
 * dimensions. If safety requires unavailable dimensions, fail closed." --
 * `dimensions`/`hasAlpha` are therefore optional and, when present, always
 * {@link ConfidenceTagged} rather than bare numbers/booleans, so a caller
 * can never mistake an `UNKNOWN_OR_UNSAFE`-tagged guess for a real
 * measurement.
 */

import {
  isConfidenceTagged,
  isConfidenceTaggedCount,
  type ConfidenceTagged,
} from "./confidence.ts";
import { createImageStructuralLocator, createTextureStructuralLocator, isInspectionStructuralLocator, type InspectionStructuralLocator } from "./content-identity.ts";

const INSPECTION_SAMPLER_MAG_FILTER_VALUES = ["NEAREST", "LINEAR"] as const;
export type InspectionSamplerMagFilter = (typeof INSPECTION_SAMPLER_MAG_FILTER_VALUES)[number];
export const INSPECTION_SAMPLER_MAG_FILTERS: readonly InspectionSamplerMagFilter[] = INSPECTION_SAMPLER_MAG_FILTER_VALUES;
export function isInspectionSamplerMagFilter(value: unknown): value is InspectionSamplerMagFilter {
  return typeof value === "string" && (INSPECTION_SAMPLER_MAG_FILTER_VALUES as readonly string[]).includes(value);
}

const INSPECTION_SAMPLER_MIN_FILTER_VALUES = [
  "NEAREST",
  "LINEAR",
  "NEAREST_MIPMAP_NEAREST",
  "LINEAR_MIPMAP_NEAREST",
  "NEAREST_MIPMAP_LINEAR",
  "LINEAR_MIPMAP_LINEAR",
] as const;
export type InspectionSamplerMinFilter = (typeof INSPECTION_SAMPLER_MIN_FILTER_VALUES)[number];
export const INSPECTION_SAMPLER_MIN_FILTERS: readonly InspectionSamplerMinFilter[] = INSPECTION_SAMPLER_MIN_FILTER_VALUES;
export function isInspectionSamplerMinFilter(value: unknown): value is InspectionSamplerMinFilter {
  return typeof value === "string" && (INSPECTION_SAMPLER_MIN_FILTER_VALUES as readonly string[]).includes(value);
}

const INSPECTION_SAMPLER_WRAP_MODE_VALUES = ["CLAMP_TO_EDGE", "MIRRORED_REPEAT", "REPEAT"] as const;
export type InspectionSamplerWrapMode = (typeof INSPECTION_SAMPLER_WRAP_MODE_VALUES)[number];
export const INSPECTION_SAMPLER_WRAP_MODES: readonly InspectionSamplerWrapMode[] = INSPECTION_SAMPLER_WRAP_MODE_VALUES;
export function isInspectionSamplerWrapMode(value: unknown): value is InspectionSamplerWrapMode {
  return typeof value === "string" && (INSPECTION_SAMPLER_WRAP_MODE_VALUES as readonly string[]).includes(value);
}

function isNonEmptyTrimmedString(value: unknown): value is string {
  return typeof value === "string" && value.length > 0 && value === value.trim();
}
function isInspectionStructuralLocatorOfKind(value: unknown, kind: string): value is InspectionStructuralLocator {
  return isInspectionStructuralLocator(value) && value.kind === kind;
}
function isConfidenceTaggedNonEmptyString(value: unknown): value is ConfidenceTagged<string> {
  return isConfidenceTagged(value, isNonEmptyTrimmedString);
}

export interface InspectionImageDimensions {
  readonly width: number;
  readonly height: number;
}
function isInspectionImageDimensions(value: unknown): value is InspectionImageDimensions {
  if (typeof value !== "object" || value === null) {
    return false;
  }
  const c = value as Record<string, unknown>;
  return (
    typeof c.width === "number" && Number.isInteger(c.width) && c.width > 0 &&
    typeof c.height === "number" && Number.isInteger(c.height) && c.height > 0
  );
}
function isConfidenceTaggedDimensions(value: unknown): value is ConfidenceTagged<InspectionImageDimensions> {
  return isConfidenceTagged(value, isInspectionImageDimensions);
}
function isConfidenceTaggedBoolean(value: unknown): value is ConfidenceTagged<boolean> {
  return isConfidenceTagged(value, (v): v is boolean => typeof v === "boolean");
}

export interface InspectionImageEntry {
  readonly imageId: InspectionStructuralLocator;
  readonly mimeType: ConfidenceTagged<string>;
  readonly byteLength: ConfidenceTagged<number>;
  readonly dimensions?: ConfidenceTagged<InspectionImageDimensions>;
  readonly hasAlpha?: ConfidenceTagged<boolean>;
}

export interface CreateInspectionImageEntryInput {
  readonly sourceGraphHash: string;
  readonly imageIndex: number;
  readonly mimeType: ConfidenceTagged<string>;
  readonly byteLength: ConfidenceTagged<number>;
  readonly dimensions?: ConfidenceTagged<InspectionImageDimensions>;
  readonly hasAlpha?: ConfidenceTagged<boolean>;
}

export function createInspectionImageEntry(input: CreateInspectionImageEntryInput): InspectionImageEntry {
  const imageId = createImageStructuralLocator(input.sourceGraphHash, input.imageIndex);
  if (!isConfidenceTaggedNonEmptyString(input.mimeType)) {
    throw new TypeError("InspectionImageEntry.mimeType must be a valid ConfidenceTagged<string>.");
  }
  if (!isConfidenceTaggedCount(input.byteLength)) {
    throw new TypeError("InspectionImageEntry.byteLength must be a valid ConfidenceTagged<number>.");
  }
  if (input.dimensions !== undefined && !isConfidenceTaggedDimensions(input.dimensions)) {
    throw new TypeError("InspectionImageEntry.dimensions, if present, must be a valid ConfidenceTagged<InspectionImageDimensions>.");
  }
  if (input.hasAlpha !== undefined && !isConfidenceTaggedBoolean(input.hasAlpha)) {
    throw new TypeError("InspectionImageEntry.hasAlpha, if present, must be a valid ConfidenceTagged<boolean>.");
  }
  return Object.freeze({
    imageId,
    mimeType: input.mimeType,
    byteLength: input.byteLength,
    ...(input.dimensions !== undefined ? { dimensions: input.dimensions } : {}),
    ...(input.hasAlpha !== undefined ? { hasAlpha: input.hasAlpha } : {}),
  });
}

export function isInspectionImageEntry(value: unknown): value is InspectionImageEntry {
  if (typeof value !== "object" || value === null) {
    return false;
  }
  const c = value as Record<string, unknown>;
  if (!isInspectionStructuralLocatorOfKind(c.imageId, "image")) {
    return false;
  }
  if (!isConfidenceTaggedNonEmptyString(c.mimeType) || !isConfidenceTaggedCount(c.byteLength)) {
    return false;
  }
  if (c.dimensions !== undefined && !isConfidenceTaggedDimensions(c.dimensions)) {
    return false;
  }
  if (c.hasAlpha !== undefined && !isConfidenceTaggedBoolean(c.hasAlpha)) {
    return false;
  }
  return true;
}

export interface InspectionTextureEntry {
  readonly textureId: InspectionStructuralLocator;
  readonly imageId?: InspectionStructuralLocator;
  readonly magFilter?: InspectionSamplerMagFilter;
  readonly minFilter?: InspectionSamplerMinFilter;
  readonly wrapS?: InspectionSamplerWrapMode;
  readonly wrapT?: InspectionSamplerWrapMode;
}

export interface CreateInspectionTextureEntryInput {
  readonly sourceGraphHash: string;
  readonly textureIndex: number;
  readonly imageId?: InspectionStructuralLocator;
  readonly magFilter?: InspectionSamplerMagFilter;
  readonly minFilter?: InspectionSamplerMinFilter;
  readonly wrapS?: InspectionSamplerWrapMode;
  readonly wrapT?: InspectionSamplerWrapMode;
}

export function createInspectionTextureEntry(input: CreateInspectionTextureEntryInput): InspectionTextureEntry {
  const textureId = createTextureStructuralLocator(input.sourceGraphHash, input.textureIndex);
  if (input.imageId !== undefined && !isInspectionStructuralLocatorOfKind(input.imageId, "image")) {
    throw new TypeError("InspectionTextureEntry.imageId, if present, must be an image InspectionStructuralLocator.");
  }
  if (input.magFilter !== undefined && !isInspectionSamplerMagFilter(input.magFilter)) {
    throw new TypeError("InspectionTextureEntry.magFilter, if present, must be a valid InspectionSamplerMagFilter.");
  }
  if (input.minFilter !== undefined && !isInspectionSamplerMinFilter(input.minFilter)) {
    throw new TypeError("InspectionTextureEntry.minFilter, if present, must be a valid InspectionSamplerMinFilter.");
  }
  if (input.wrapS !== undefined && !isInspectionSamplerWrapMode(input.wrapS)) {
    throw new TypeError("InspectionTextureEntry.wrapS, if present, must be a valid InspectionSamplerWrapMode.");
  }
  if (input.wrapT !== undefined && !isInspectionSamplerWrapMode(input.wrapT)) {
    throw new TypeError("InspectionTextureEntry.wrapT, if present, must be a valid InspectionSamplerWrapMode.");
  }
  return Object.freeze({
    textureId,
    ...(input.imageId !== undefined ? { imageId: input.imageId } : {}),
    ...(input.magFilter !== undefined ? { magFilter: input.magFilter } : {}),
    ...(input.minFilter !== undefined ? { minFilter: input.minFilter } : {}),
    ...(input.wrapS !== undefined ? { wrapS: input.wrapS } : {}),
    ...(input.wrapT !== undefined ? { wrapT: input.wrapT } : {}),
  });
}

export function isInspectionTextureEntry(value: unknown): value is InspectionTextureEntry {
  if (typeof value !== "object" || value === null) {
    return false;
  }
  const c = value as Record<string, unknown>;
  if (!isInspectionStructuralLocatorOfKind(c.textureId, "texture")) {
    return false;
  }
  if (c.imageId !== undefined && !isInspectionStructuralLocatorOfKind(c.imageId, "image")) {
    return false;
  }
  if (c.magFilter !== undefined && !isInspectionSamplerMagFilter(c.magFilter)) {
    return false;
  }
  if (c.minFilter !== undefined && !isInspectionSamplerMinFilter(c.minFilter)) {
    return false;
  }
  if (c.wrapS !== undefined && !isInspectionSamplerWrapMode(c.wrapS)) {
    return false;
  }
  if (c.wrapT !== undefined && !isInspectionSamplerWrapMode(c.wrapT)) {
    return false;
  }
  return true;
}
