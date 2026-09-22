/**
 * RSP-5 prompt §18 ("Skin/animation/other"): skins, joints, skeleton roots,
 * inverse-bind presence, and skinned-mesh links.
 */

import { createSkinStructuralLocator, type InspectionStructuralLocator } from "./content-identity.ts";

function isNonEmptyTrimmedString(value: unknown): value is string {
  return typeof value === "string" && value.length > 0 && value === value.trim();
}
function isBoolean(value: unknown): value is boolean {
  return typeof value === "boolean";
}
function isInspectionStructuralLocatorOfKind(value: unknown, kind: string): value is InspectionStructuralLocator {
  return typeof value === "object" && value !== null && (value as Record<string, unknown>).kind === kind;
}
function isNodeStructuralLocatorArray(value: unknown): value is readonly InspectionStructuralLocator[] {
  return Array.isArray(value) && value.every((v) => isInspectionStructuralLocatorOfKind(v, "node"));
}

export interface InspectionSkinEntry {
  readonly skinId: InspectionStructuralLocator;
  readonly name?: string;
  readonly jointNodeIds: readonly InspectionStructuralLocator[];
  readonly skeletonRootNodeId?: InspectionStructuralLocator;
  readonly hasInverseBindMatrices: boolean;
  readonly skinnedMeshNodeIds: readonly InspectionStructuralLocator[];
}

export interface CreateInspectionSkinEntryInput {
  readonly sourceGraphHash: string;
  readonly skinIndex: number;
  readonly name?: string;
  readonly jointNodeIds: readonly InspectionStructuralLocator[];
  readonly skeletonRootNodeId?: InspectionStructuralLocator;
  readonly hasInverseBindMatrices: boolean;
  readonly skinnedMeshNodeIds?: readonly InspectionStructuralLocator[];
}

export function createInspectionSkinEntry(input: CreateInspectionSkinEntryInput): InspectionSkinEntry {
  const skinId = createSkinStructuralLocator(input.sourceGraphHash, input.skinIndex);
  if (input.name !== undefined && !isNonEmptyTrimmedString(input.name)) {
    throw new TypeError("InspectionSkinEntry.name, if present, must be a non-empty string.");
  }
  if (!isNodeStructuralLocatorArray(input.jointNodeIds) || input.jointNodeIds.length === 0) {
    throw new TypeError("InspectionSkinEntry.jointNodeIds must be a non-empty array of node InspectionStructuralLocator values.");
  }
  if (input.skeletonRootNodeId !== undefined && !isInspectionStructuralLocatorOfKind(input.skeletonRootNodeId, "node")) {
    throw new TypeError("InspectionSkinEntry.skeletonRootNodeId, if present, must be a node InspectionStructuralLocator.");
  }
  if (!isBoolean(input.hasInverseBindMatrices)) {
    throw new TypeError("InspectionSkinEntry.hasInverseBindMatrices must be a boolean.");
  }
  const skinnedMeshNodeIds = input.skinnedMeshNodeIds ?? [];
  if (!isNodeStructuralLocatorArray(skinnedMeshNodeIds)) {
    throw new TypeError("InspectionSkinEntry.skinnedMeshNodeIds must be an array of node InspectionStructuralLocator values.");
  }
  return Object.freeze({
    skinId,
    ...(input.name !== undefined ? { name: input.name } : {}),
    jointNodeIds: Object.freeze([...input.jointNodeIds]),
    ...(input.skeletonRootNodeId !== undefined ? { skeletonRootNodeId: input.skeletonRootNodeId } : {}),
    hasInverseBindMatrices: input.hasInverseBindMatrices,
    skinnedMeshNodeIds: Object.freeze([...skinnedMeshNodeIds]),
  });
}

export function isInspectionSkinEntry(value: unknown): value is InspectionSkinEntry {
  if (typeof value !== "object" || value === null) {
    return false;
  }
  const c = value as Record<string, unknown>;
  if (!isInspectionStructuralLocatorOfKind(c.skinId, "skin")) {
    return false;
  }
  if (c.name !== undefined && !isNonEmptyTrimmedString(c.name)) {
    return false;
  }
  if (!isNodeStructuralLocatorArray(c.jointNodeIds) || (c.jointNodeIds as unknown[]).length === 0) {
    return false;
  }
  if (c.skeletonRootNodeId !== undefined && !isInspectionStructuralLocatorOfKind(c.skeletonRootNodeId, "node")) {
    return false;
  }
  if (!isBoolean(c.hasInverseBindMatrices)) {
    return false;
  }
  return isNodeStructuralLocatorArray(c.skinnedMeshNodeIds);
}
