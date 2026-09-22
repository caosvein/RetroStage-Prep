/**
 * RSP-5 prompt §18 ("Skin/animation/other"): animation clips, deterministic
 * IDs, duration evidence, channels/samplers, target paths, interpolation.
 * "Multiple clips as normal; no motion-role inference from filename" --
 * this module never reads or stores a source filename, and a clip's
 * `name` (when present) is carried purely as display evidence, never
 * interpreted.
 */

import { isConfidenceTaggedNonNegativeNumber, type ConfidenceTagged } from "./confidence.ts";
import { createAnimationStructuralLocator, type InspectionStructuralLocator } from "./content-identity.ts";

const INSPECTION_ANIMATION_TARGET_PATH_VALUES = ["translation", "rotation", "scale", "weights"] as const;
export type InspectionAnimationTargetPath = (typeof INSPECTION_ANIMATION_TARGET_PATH_VALUES)[number];
export const INSPECTION_ANIMATION_TARGET_PATHS: readonly InspectionAnimationTargetPath[] =
  INSPECTION_ANIMATION_TARGET_PATH_VALUES;
export function isInspectionAnimationTargetPath(value: unknown): value is InspectionAnimationTargetPath {
  return typeof value === "string" && (INSPECTION_ANIMATION_TARGET_PATH_VALUES as readonly string[]).includes(value);
}

const INSPECTION_ANIMATION_INTERPOLATION_VALUES = ["LINEAR", "STEP", "CUBICSPLINE"] as const;
export type InspectionAnimationInterpolation = (typeof INSPECTION_ANIMATION_INTERPOLATION_VALUES)[number];
export const INSPECTION_ANIMATION_INTERPOLATIONS: readonly InspectionAnimationInterpolation[] =
  INSPECTION_ANIMATION_INTERPOLATION_VALUES;
export function isInspectionAnimationInterpolation(value: unknown): value is InspectionAnimationInterpolation {
  return typeof value === "string" && (INSPECTION_ANIMATION_INTERPOLATION_VALUES as readonly string[]).includes(value);
}

function isNonEmptyTrimmedString(value: unknown): value is string {
  return typeof value === "string" && value.length > 0 && value === value.trim();
}
function isInspectionStructuralLocatorOfKind(value: unknown, kind: string): value is InspectionStructuralLocator {
  return typeof value === "object" && value !== null && (value as Record<string, unknown>).kind === kind;
}
function isNonNegativeInteger(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= 0;
}

export interface InspectionAnimationChannelEntry {
  readonly targetNodeId: InspectionStructuralLocator;
  readonly targetPath: InspectionAnimationTargetPath;
  readonly samplerIndex: number;
}

export function createInspectionAnimationChannelEntry(input: {
  readonly targetNodeId: InspectionStructuralLocator;
  readonly targetPath: InspectionAnimationTargetPath;
  readonly samplerIndex: number;
}): InspectionAnimationChannelEntry {
  if (!isInspectionStructuralLocatorOfKind(input.targetNodeId, "node")) {
    throw new TypeError("InspectionAnimationChannelEntry.targetNodeId must be a node InspectionStructuralLocator.");
  }
  if (!isInspectionAnimationTargetPath(input.targetPath)) {
    throw new TypeError("InspectionAnimationChannelEntry.targetPath must be a valid InspectionAnimationTargetPath.");
  }
  if (!isNonNegativeInteger(input.samplerIndex)) {
    throw new TypeError("InspectionAnimationChannelEntry.samplerIndex must be a non-negative integer.");
  }
  return Object.freeze({ ...input });
}

export function isInspectionAnimationChannelEntry(value: unknown): value is InspectionAnimationChannelEntry {
  if (typeof value !== "object" || value === null) {
    return false;
  }
  const c = value as Record<string, unknown>;
  return (
    isInspectionStructuralLocatorOfKind(c.targetNodeId, "node") &&
    isInspectionAnimationTargetPath(c.targetPath) &&
    isNonNegativeInteger(c.samplerIndex)
  );
}

export interface InspectionAnimationSamplerEntry {
  readonly samplerIndex: number;
  readonly interpolation: InspectionAnimationInterpolation;
  readonly inputCount: number;
  readonly duration: ConfidenceTagged<number>;
}

export function createInspectionAnimationSamplerEntry(input: {
  readonly samplerIndex: number;
  readonly interpolation: InspectionAnimationInterpolation;
  readonly inputCount: number;
  readonly duration: ConfidenceTagged<number>;
}): InspectionAnimationSamplerEntry {
  if (!isNonNegativeInteger(input.samplerIndex)) {
    throw new TypeError("InspectionAnimationSamplerEntry.samplerIndex must be a non-negative integer.");
  }
  if (!isInspectionAnimationInterpolation(input.interpolation)) {
    throw new TypeError("InspectionAnimationSamplerEntry.interpolation must be a valid InspectionAnimationInterpolation.");
  }
  if (!isNonNegativeInteger(input.inputCount)) {
    throw new TypeError("InspectionAnimationSamplerEntry.inputCount must be a non-negative integer.");
  }
  if (!isConfidenceTaggedNonNegativeNumber(input.duration)) {
    throw new TypeError("InspectionAnimationSamplerEntry.duration must be a valid ConfidenceTagged<number>.");
  }
  return Object.freeze({ ...input });
}

export function isInspectionAnimationSamplerEntry(value: unknown): value is InspectionAnimationSamplerEntry {
  if (typeof value !== "object" || value === null) {
    return false;
  }
  const c = value as Record<string, unknown>;
  return (
    isNonNegativeInteger(c.samplerIndex) &&
    isInspectionAnimationInterpolation(c.interpolation) &&
    isNonNegativeInteger(c.inputCount) &&
    isConfidenceTaggedNonNegativeNumber(c.duration)
  );
}

export interface InspectionAnimationClipEntry {
  readonly animationId: InspectionStructuralLocator;
  readonly name?: string;
  readonly channels: readonly InspectionAnimationChannelEntry[];
  readonly samplers: readonly InspectionAnimationSamplerEntry[];
}

export interface CreateInspectionAnimationClipEntryInput {
  readonly sourceGraphHash: string;
  readonly animationIndex: number;
  readonly name?: string;
  readonly channels: readonly InspectionAnimationChannelEntry[];
  readonly samplers: readonly InspectionAnimationSamplerEntry[];
}

export function createInspectionAnimationClipEntry(
  input: CreateInspectionAnimationClipEntryInput,
): InspectionAnimationClipEntry {
  const animationId = createAnimationStructuralLocator(input.sourceGraphHash, input.animationIndex);
  if (input.name !== undefined && !isNonEmptyTrimmedString(input.name)) {
    throw new TypeError("InspectionAnimationClipEntry.name, if present, must be a non-empty string.");
  }
  if (input.channels.length === 0) {
    throw new TypeError("InspectionAnimationClipEntry.channels must contain at least one channel.");
  }
  for (const channel of input.channels) {
    if (!isInspectionAnimationChannelEntry(channel)) {
      throw new TypeError("InspectionAnimationClipEntry.channels must contain only InspectionAnimationChannelEntry values.");
    }
  }
  if (input.samplers.length === 0) {
    throw new TypeError("InspectionAnimationClipEntry.samplers must contain at least one sampler.");
  }
  for (const sampler of input.samplers) {
    if (!isInspectionAnimationSamplerEntry(sampler)) {
      throw new TypeError("InspectionAnimationClipEntry.samplers must contain only InspectionAnimationSamplerEntry values.");
    }
  }
  return Object.freeze({
    animationId,
    ...(input.name !== undefined ? { name: input.name } : {}),
    channels: Object.freeze([...input.channels]),
    samplers: Object.freeze([...input.samplers]),
  });
}

export function isInspectionAnimationClipEntry(value: unknown): value is InspectionAnimationClipEntry {
  if (typeof value !== "object" || value === null) {
    return false;
  }
  const c = value as Record<string, unknown>;
  if (!isInspectionStructuralLocatorOfKind(c.animationId, "animation")) {
    return false;
  }
  if (c.name !== undefined && !isNonEmptyTrimmedString(c.name)) {
    return false;
  }
  if (!Array.isArray(c.channels) || c.channels.length === 0 || !c.channels.every((ch) => isInspectionAnimationChannelEntry(ch))) {
    return false;
  }
  return Array.isArray(c.samplers) && c.samplers.length > 0 && c.samplers.every((s) => isInspectionAnimationSamplerEntry(s));
}
