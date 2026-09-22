/**
 * RSP-5 prompt §18 ("Scene graph"): scenes/default scene, nodes/hierarchy,
 * deterministic transform representation (matrix-vs-TRS evidence),
 * mesh/skin/camera/light references, and instancing evidence.
 *
 * `scenes`/`nodes` are declared-order, index-addressed arrays (never
 * reordered/sorted -- their own declared glTF index already is the
 * deterministic, discovery-order-independent locator required by §28, and
 * is exactly what `content-identity.ts` uses to build each `nodeId`).
 */

import { createNodeStructuralLocator, type InspectionStructuralLocator } from "./content-identity.ts";

const INSPECTION_TRANSFORM_KIND_VALUES = ["TRS", "MATRIX", "IDENTITY"] as const;
export type InspectionTransformKind = (typeof INSPECTION_TRANSFORM_KIND_VALUES)[number];
export const INSPECTION_TRANSFORM_KINDS: readonly InspectionTransformKind[] = INSPECTION_TRANSFORM_KIND_VALUES;

export interface InspectionTrsTransform {
  readonly kind: "TRS";
  readonly translation: readonly [number, number, number];
  readonly rotation: readonly [number, number, number, number];
  readonly scale: readonly [number, number, number];
}
export interface InspectionMatrixTransform {
  readonly kind: "MATRIX";
  readonly matrix: readonly number[];
}
export interface InspectionIdentityTransform {
  readonly kind: "IDENTITY";
}
export type InspectionNodeTransform = InspectionTrsTransform | InspectionMatrixTransform | InspectionIdentityTransform;

function isFiniteNumberTuple(value: unknown, length: number): value is readonly number[] {
  return Array.isArray(value) && value.length === length && value.every((v) => typeof v === "number" && Number.isFinite(v));
}

export function isInspectionNodeTransform(value: unknown): value is InspectionNodeTransform {
  if (typeof value !== "object" || value === null) {
    return false;
  }
  const candidate = value as Record<string, unknown>;
  switch (candidate.kind) {
    case "TRS":
      return (
        isFiniteNumberTuple(candidate.translation, 3) &&
        isFiniteNumberTuple(candidate.rotation, 4) &&
        isFiniteNumberTuple(candidate.scale, 3)
      );
    case "MATRIX":
      return isFiniteNumberTuple(candidate.matrix, 16);
    case "IDENTITY":
      return Object.keys(candidate).length === 1;
    default:
      return false;
  }
}

function isNonEmptyTrimmedString(value: unknown): value is string {
  return typeof value === "string" && value.length > 0 && value === value.trim();
}

function isInspectionStructuralLocatorOfKind(value: unknown, kind: string): value is InspectionStructuralLocator {
  return typeof value === "object" && value !== null && (value as Record<string, unknown>).kind === kind;
}

export interface InspectionNodeEntry {
  readonly nodeId: InspectionStructuralLocator;
  readonly name?: string;
  readonly parentNodeId?: InspectionStructuralLocator;
  readonly childNodeIds: readonly InspectionStructuralLocator[];
  readonly transform: InspectionNodeTransform;
  readonly meshId?: InspectionStructuralLocator;
  readonly skinId?: InspectionStructuralLocator;
  readonly cameraId?: InspectionStructuralLocator;
  readonly lightId?: InspectionStructuralLocator;
}

export interface CreateInspectionNodeEntryInput {
  readonly sourceGraphHash: string;
  readonly nodeIndex: number;
  readonly name?: string;
  readonly parentNodeId?: InspectionStructuralLocator;
  readonly childNodeIds?: readonly InspectionStructuralLocator[];
  readonly transform: InspectionNodeTransform;
  readonly meshId?: InspectionStructuralLocator;
  readonly skinId?: InspectionStructuralLocator;
  readonly cameraId?: InspectionStructuralLocator;
  readonly lightId?: InspectionStructuralLocator;
}

export function createInspectionNodeEntry(input: CreateInspectionNodeEntryInput): InspectionNodeEntry {
  const nodeId = createNodeStructuralLocator(input.sourceGraphHash, input.nodeIndex);
  if (input.name !== undefined && !isNonEmptyTrimmedString(input.name)) {
    throw new TypeError("InspectionNodeEntry.name, if present, must be a non-empty string.");
  }
  if (input.parentNodeId !== undefined && !isInspectionStructuralLocatorOfKind(input.parentNodeId, "node")) {
    throw new TypeError("InspectionNodeEntry.parentNodeId, if present, must be a node InspectionStructuralLocator.");
  }
  const childNodeIds = input.childNodeIds ?? [];
  for (const childNodeId of childNodeIds) {
    if (!isInspectionStructuralLocatorOfKind(childNodeId, "node")) {
      throw new TypeError("InspectionNodeEntry.childNodeIds must contain only node InspectionStructuralLocator values.");
    }
  }
  if (!isInspectionNodeTransform(input.transform)) {
    throw new TypeError("InspectionNodeEntry.transform must be a valid InspectionNodeTransform.");
  }
  if (input.meshId !== undefined && !isInspectionStructuralLocatorOfKind(input.meshId, "mesh")) {
    throw new TypeError("InspectionNodeEntry.meshId, if present, must be a mesh InspectionStructuralLocator.");
  }
  if (input.skinId !== undefined && !isInspectionStructuralLocatorOfKind(input.skinId, "skin")) {
    throw new TypeError("InspectionNodeEntry.skinId, if present, must be a skin InspectionStructuralLocator.");
  }
  if (input.cameraId !== undefined && !isInspectionStructuralLocatorOfKind(input.cameraId, "camera")) {
    throw new TypeError("InspectionNodeEntry.cameraId, if present, must be a camera InspectionStructuralLocator.");
  }
  if (input.lightId !== undefined && !isInspectionStructuralLocatorOfKind(input.lightId, "light")) {
    throw new TypeError("InspectionNodeEntry.lightId, if present, must be a light InspectionStructuralLocator.");
  }
  return Object.freeze({
    nodeId,
    ...(input.name !== undefined ? { name: input.name } : {}),
    ...(input.parentNodeId !== undefined ? { parentNodeId: input.parentNodeId } : {}),
    childNodeIds: Object.freeze([...childNodeIds]),
    transform: input.transform,
    ...(input.meshId !== undefined ? { meshId: input.meshId } : {}),
    ...(input.skinId !== undefined ? { skinId: input.skinId } : {}),
    ...(input.cameraId !== undefined ? { cameraId: input.cameraId } : {}),
    ...(input.lightId !== undefined ? { lightId: input.lightId } : {}),
  });
}

export function isInspectionNodeEntry(value: unknown): value is InspectionNodeEntry {
  if (typeof value !== "object" || value === null) {
    return false;
  }
  const candidate = value as Record<string, unknown>;
  if (!isInspectionStructuralLocatorOfKind(candidate.nodeId, "node")) {
    return false;
  }
  if (candidate.name !== undefined && !isNonEmptyTrimmedString(candidate.name)) {
    return false;
  }
  if (candidate.parentNodeId !== undefined && !isInspectionStructuralLocatorOfKind(candidate.parentNodeId, "node")) {
    return false;
  }
  if (!Array.isArray(candidate.childNodeIds) || !candidate.childNodeIds.every((c) => isInspectionStructuralLocatorOfKind(c, "node"))) {
    return false;
  }
  if (!isInspectionNodeTransform(candidate.transform)) {
    return false;
  }
  if (candidate.meshId !== undefined && !isInspectionStructuralLocatorOfKind(candidate.meshId, "mesh")) {
    return false;
  }
  if (candidate.skinId !== undefined && !isInspectionStructuralLocatorOfKind(candidate.skinId, "skin")) {
    return false;
  }
  if (candidate.cameraId !== undefined && !isInspectionStructuralLocatorOfKind(candidate.cameraId, "camera")) {
    return false;
  }
  if (candidate.lightId !== undefined && !isInspectionStructuralLocatorOfKind(candidate.lightId, "light")) {
    return false;
  }
  return true;
}

export interface InspectionSceneEntry {
  readonly sceneIndex: number;
  readonly name?: string;
  readonly rootNodeIds: readonly InspectionStructuralLocator[];
}

export interface CreateInspectionSceneEntryInput {
  readonly sceneIndex: number;
  readonly name?: string;
  readonly rootNodeIds: readonly InspectionStructuralLocator[];
}

export function createInspectionSceneEntry(input: CreateInspectionSceneEntryInput): InspectionSceneEntry {
  if (!Number.isInteger(input.sceneIndex) || input.sceneIndex < 0) {
    throw new TypeError("InspectionSceneEntry.sceneIndex must be a non-negative integer.");
  }
  if (input.name !== undefined && !isNonEmptyTrimmedString(input.name)) {
    throw new TypeError("InspectionSceneEntry.name, if present, must be a non-empty string.");
  }
  for (const rootNodeId of input.rootNodeIds) {
    if (!isInspectionStructuralLocatorOfKind(rootNodeId, "node")) {
      throw new TypeError("InspectionSceneEntry.rootNodeIds must contain only node InspectionStructuralLocator values.");
    }
  }
  return Object.freeze({
    sceneIndex: input.sceneIndex,
    ...(input.name !== undefined ? { name: input.name } : {}),
    rootNodeIds: Object.freeze([...input.rootNodeIds]),
  });
}

export function isInspectionSceneEntry(value: unknown): value is InspectionSceneEntry {
  if (typeof value !== "object" || value === null) {
    return false;
  }
  const candidate = value as Record<string, unknown>;
  if (!Number.isInteger(candidate.sceneIndex) || (candidate.sceneIndex as number) < 0) {
    return false;
  }
  if (candidate.name !== undefined && !isNonEmptyTrimmedString(candidate.name)) {
    return false;
  }
  return Array.isArray(candidate.rootNodeIds) && candidate.rootNodeIds.every((r) => isInspectionStructuralLocatorOfKind(r, "node"));
}

export interface InspectionSceneGraph {
  readonly defaultSceneIndex?: number;
  readonly scenes: readonly InspectionSceneEntry[];
  readonly nodes: readonly InspectionNodeEntry[];
}

export interface CreateInspectionSceneGraphInput {
  readonly defaultSceneIndex?: number;
  readonly scenes: readonly InspectionSceneEntry[];
  readonly nodes: readonly InspectionNodeEntry[];
}

export function createInspectionSceneGraph(input: CreateInspectionSceneGraphInput): InspectionSceneGraph {
  if (input.defaultSceneIndex !== undefined && (!Number.isInteger(input.defaultSceneIndex) || input.defaultSceneIndex < 0)) {
    throw new TypeError("InspectionSceneGraph.defaultSceneIndex, if present, must be a non-negative integer.");
  }
  for (const scene of input.scenes) {
    if (!isInspectionSceneEntry(scene)) {
      throw new TypeError("InspectionSceneGraph.scenes must contain only InspectionSceneEntry values.");
    }
  }
  for (const node of input.nodes) {
    if (!isInspectionNodeEntry(node)) {
      throw new TypeError("InspectionSceneGraph.nodes must contain only InspectionNodeEntry values.");
    }
  }
  return Object.freeze({
    ...(input.defaultSceneIndex !== undefined ? { defaultSceneIndex: input.defaultSceneIndex } : {}),
    scenes: Object.freeze([...input.scenes]),
    nodes: Object.freeze([...input.nodes]),
  });
}

export function isInspectionSceneGraph(value: unknown): value is InspectionSceneGraph {
  if (typeof value !== "object" || value === null) {
    return false;
  }
  const candidate = value as Record<string, unknown>;
  if (
    candidate.defaultSceneIndex !== undefined &&
    (!Number.isInteger(candidate.defaultSceneIndex) || (candidate.defaultSceneIndex as number) < 0)
  ) {
    return false;
  }
  if (!Array.isArray(candidate.scenes) || !candidate.scenes.every((s) => isInspectionSceneEntry(s))) {
    return false;
  }
  return Array.isArray(candidate.nodes) && candidate.nodes.every((n) => isInspectionNodeEntry(n));
}

/**
 * RSP-5 prompt §18: "multiple node references, instancing, ... evidence."
 * Pure derivation over already-built `nodes` -- groups nodes by their
 * `meshId`'s string `value` and returns only mesh IDs referenced by more
 * than one node (i.e. actually instanced). Not stored on `InspectionResult`
 * itself, to avoid a second, potentially-stale copy of what `nodes` already
 * states.
 */
export function findInstancedMeshNodeIds(
  nodes: readonly InspectionNodeEntry[],
): ReadonlyMap<string, readonly InspectionStructuralLocator[]> {
  const byMeshId = new Map<string, InspectionStructuralLocator[]>();
  for (const node of nodes) {
    if (!node.meshId) {
      continue;
    }
    const existing = byMeshId.get(node.meshId.value);
    if (existing) {
      existing.push(node.nodeId);
    } else {
      byMeshId.set(node.meshId.value, [node.nodeId]);
    }
  }
  const instanced = new Map<string, readonly InspectionStructuralLocator[]>();
  for (const [meshIdValue, nodeIds] of byMeshId) {
    if (nodeIds.length > 1) {
      instanced.set(meshIdValue, Object.freeze(nodeIds));
    }
  }
  return instanced;
}
