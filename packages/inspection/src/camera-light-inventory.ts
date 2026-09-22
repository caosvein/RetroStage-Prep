/**
 * RSP-5 prompt §18 ("Skin/animation/other"): cameras, punctual lights
 * (`KHR_lights_punctual`), extras/unknown metadata evidence, and extension
 * classifications (the latter two live on {@link InspectionResult} itself
 * via `extensionUsage`/`diagnostics`, not duplicated per-entity here).
 *
 * `nodeIds` records every node referencing a given camera/light -- glTF
 * permits more than one node to reference the same camera/light, which is
 * itself a form of the "multiple node references, instancing" evidence
 * §18 asks for (see also `scene-graph.ts`'s `findInstancedMeshNodeIds` for
 * the mesh case).
 */

import {
  createCameraStructuralLocator,
  createLightStructuralLocator,
  type InspectionStructuralLocator,
} from "./content-identity.ts";

function isNonEmptyTrimmedString(value: unknown): value is string {
  return typeof value === "string" && value.length > 0 && value === value.trim();
}
function isInspectionStructuralLocatorOfKind(value: unknown, kind: string): value is InspectionStructuralLocator {
  return typeof value === "object" && value !== null && (value as Record<string, unknown>).kind === kind;
}
function isNodeStructuralLocatorArray(value: unknown): value is readonly InspectionStructuralLocator[] {
  return Array.isArray(value) && value.length > 0 && value.every((v) => isInspectionStructuralLocatorOfKind(v, "node"));
}

const INSPECTION_CAMERA_TYPE_VALUES = ["PERSPECTIVE", "ORTHOGRAPHIC"] as const;
export type InspectionCameraType = (typeof INSPECTION_CAMERA_TYPE_VALUES)[number];
export const INSPECTION_CAMERA_TYPES: readonly InspectionCameraType[] = INSPECTION_CAMERA_TYPE_VALUES;
export function isInspectionCameraType(value: unknown): value is InspectionCameraType {
  return typeof value === "string" && (INSPECTION_CAMERA_TYPE_VALUES as readonly string[]).includes(value);
}

export interface InspectionCameraEntry {
  readonly cameraId: InspectionStructuralLocator;
  readonly name?: string;
  readonly type: InspectionCameraType;
  readonly nodeIds: readonly InspectionStructuralLocator[];
}

export interface CreateInspectionCameraEntryInput {
  readonly sourceGraphHash: string;
  readonly cameraIndex: number;
  readonly name?: string;
  readonly type: InspectionCameraType;
  readonly nodeIds: readonly InspectionStructuralLocator[];
}

export function createInspectionCameraEntry(input: CreateInspectionCameraEntryInput): InspectionCameraEntry {
  const cameraId = createCameraStructuralLocator(input.sourceGraphHash, input.cameraIndex);
  if (input.name !== undefined && !isNonEmptyTrimmedString(input.name)) {
    throw new TypeError("InspectionCameraEntry.name, if present, must be a non-empty string.");
  }
  if (!isInspectionCameraType(input.type)) {
    throw new TypeError("InspectionCameraEntry.type must be a valid InspectionCameraType.");
  }
  if (!isNodeStructuralLocatorArray(input.nodeIds)) {
    throw new TypeError("InspectionCameraEntry.nodeIds must be a non-empty array of node InspectionStructuralLocator values.");
  }
  return Object.freeze({
    cameraId,
    ...(input.name !== undefined ? { name: input.name } : {}),
    type: input.type,
    nodeIds: Object.freeze([...input.nodeIds]),
  });
}

export function isInspectionCameraEntry(value: unknown): value is InspectionCameraEntry {
  if (typeof value !== "object" || value === null) {
    return false;
  }
  const c = value as Record<string, unknown>;
  return (
    isInspectionStructuralLocatorOfKind(c.cameraId, "camera") &&
    (c.name === undefined || isNonEmptyTrimmedString(c.name)) &&
    isInspectionCameraType(c.type) &&
    isNodeStructuralLocatorArray(c.nodeIds)
  );
}

const INSPECTION_LIGHT_TYPE_VALUES = ["DIRECTIONAL", "POINT", "SPOT"] as const;
export type InspectionLightType = (typeof INSPECTION_LIGHT_TYPE_VALUES)[number];
export const INSPECTION_LIGHT_TYPES: readonly InspectionLightType[] = INSPECTION_LIGHT_TYPE_VALUES;
export function isInspectionLightType(value: unknown): value is InspectionLightType {
  return typeof value === "string" && (INSPECTION_LIGHT_TYPE_VALUES as readonly string[]).includes(value);
}

export interface InspectionLightEntry {
  readonly lightId: InspectionStructuralLocator;
  readonly name?: string;
  readonly type: InspectionLightType;
  readonly nodeIds: readonly InspectionStructuralLocator[];
}

export interface CreateInspectionLightEntryInput {
  readonly sourceGraphHash: string;
  readonly lightIndex: number;
  readonly name?: string;
  readonly type: InspectionLightType;
  readonly nodeIds: readonly InspectionStructuralLocator[];
}

export function createInspectionLightEntry(input: CreateInspectionLightEntryInput): InspectionLightEntry {
  const lightId = createLightStructuralLocator(input.sourceGraphHash, input.lightIndex);
  if (input.name !== undefined && !isNonEmptyTrimmedString(input.name)) {
    throw new TypeError("InspectionLightEntry.name, if present, must be a non-empty string.");
  }
  if (!isInspectionLightType(input.type)) {
    throw new TypeError("InspectionLightEntry.type must be a valid InspectionLightType.");
  }
  if (!isNodeStructuralLocatorArray(input.nodeIds)) {
    throw new TypeError("InspectionLightEntry.nodeIds must be a non-empty array of node InspectionStructuralLocator values.");
  }
  return Object.freeze({
    lightId,
    ...(input.name !== undefined ? { name: input.name } : {}),
    type: input.type,
    nodeIds: Object.freeze([...input.nodeIds]),
  });
}

export function isInspectionLightEntry(value: unknown): value is InspectionLightEntry {
  if (typeof value !== "object" || value === null) {
    return false;
  }
  const c = value as Record<string, unknown>;
  return (
    isInspectionStructuralLocatorOfKind(c.lightId, "light") &&
    (c.name === undefined || isNonEmptyTrimmedString(c.name)) &&
    isInspectionLightType(c.type) &&
    isNodeStructuralLocatorArray(c.nodeIds)
  );
}
