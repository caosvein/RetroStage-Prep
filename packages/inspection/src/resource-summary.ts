/**
 * RSP-5: per-resource-graph-entry (buffer/image) intake summary.
 *
 * Deliberately never carries raw bytes -- only what a caller needs to
 * reason about size/budget/type without re-reading the source. `mimeType`
 * is the DECLARED type from the glTF JSON (for an image resource) or
 * absent for a binary buffer, never independently re-sniffed here --
 * magic-byte sniffing (via the admitted `file-type` package) happens once,
 * during intake's preflight step, over the whole GLB/GLTF source; this
 * summary just records what the glTF JSON itself declared for one
 * resource entry.
 *
 * RSP-5 prompt §11: "Missing and blocked resources remain distinct." A
 * declared `buffers`/`images` entry that intake could not resolve (a
 * missing file) or would not resolve (an unsafe reference, per the
 * resource-graph containment policy) still gets an entry here -- with
 * `status` recording which -- rather than silently vanishing from
 * `InspectionResult.resources` and being representable only as a free-text
 * diagnostic. `byteLength` is only meaningful (and only present) once a
 * resource is actually `"RESOLVED"`.
 *
 * `resourceIndex` is the resource's own declared position within its glTF
 * array (`buffers[resourceIndex]` or `images[resourceIndex]`) -- a
 * structural locator, never a discovery/iteration order (RSP-5 prompt
 * §19/§28).
 */

const INSPECTION_RESOURCE_ROLE_VALUES = ["BUFFER", "IMAGE"] as const;

/** Which glTF resource-array (`buffers`/`images`) a resource entry came from. */
export type InspectionResourceRole = (typeof INSPECTION_RESOURCE_ROLE_VALUES)[number];

export const INSPECTION_RESOURCE_ROLES: readonly InspectionResourceRole[] = INSPECTION_RESOURCE_ROLE_VALUES;

export function isInspectionResourceRole(value: unknown): value is InspectionResourceRole {
  return typeof value === "string" && (INSPECTION_RESOURCE_ROLE_VALUES as readonly string[]).includes(value);
}

const INSPECTION_RESOURCE_STATUS_VALUES = ["RESOLVED", "MISSING", "BLOCKED"] as const;

/** Whether a declared resource was actually resolved, could not be found, or was refused by the resource-graph containment policy (RSP-5 prompt §11). */
export type InspectionResourceStatus = (typeof INSPECTION_RESOURCE_STATUS_VALUES)[number];

export const INSPECTION_RESOURCE_STATUSES: readonly InspectionResourceStatus[] = INSPECTION_RESOURCE_STATUS_VALUES;

export function isInspectionResourceStatus(value: unknown): value is InspectionResourceStatus {
  return typeof value === "string" && (INSPECTION_RESOURCE_STATUS_VALUES as readonly string[]).includes(value);
}

function isNonEmptyTrimmedString(value: unknown): value is string {
  return typeof value === "string" && value.length > 0 && value === value.trim();
}

function isNonNegativeInteger(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= 0;
}

export interface InspectionResourceSummary {
  readonly role: InspectionResourceRole;
  readonly resourceIndex: number;
  readonly status: InspectionResourceStatus;
  readonly byteLength?: number;
  readonly mimeType?: string;
}

export interface CreateInspectionResourceSummaryInput {
  readonly role: InspectionResourceRole;
  readonly resourceIndex: number;
  readonly status: InspectionResourceStatus;
  readonly byteLength?: number;
  readonly mimeType?: string;
}

export function createInspectionResourceSummary(
  input: CreateInspectionResourceSummaryInput,
): InspectionResourceSummary {
  if (!isInspectionResourceRole(input.role)) {
    throw new TypeError("InspectionResourceSummary.role must be a valid InspectionResourceRole.");
  }
  if (!isNonNegativeInteger(input.resourceIndex)) {
    throw new TypeError("InspectionResourceSummary.resourceIndex must be a non-negative integer.");
  }
  if (!isInspectionResourceStatus(input.status)) {
    throw new TypeError("InspectionResourceSummary.status must be a valid InspectionResourceStatus.");
  }
  if (input.status === "RESOLVED") {
    if (!isNonNegativeInteger(input.byteLength)) {
      throw new TypeError("InspectionResourceSummary.byteLength is required and must be a non-negative integer when status is RESOLVED.");
    }
  } else if (input.byteLength !== undefined) {
    throw new TypeError("InspectionResourceSummary.byteLength must be absent unless status is RESOLVED.");
  }
  if (input.mimeType !== undefined && !isNonEmptyTrimmedString(input.mimeType)) {
    throw new TypeError("InspectionResourceSummary.mimeType, if present, must be a non-empty string.");
  }
  return Object.freeze({
    role: input.role,
    resourceIndex: input.resourceIndex,
    status: input.status,
    ...(input.byteLength !== undefined ? { byteLength: input.byteLength } : {}),
    ...(input.mimeType !== undefined ? { mimeType: input.mimeType } : {}),
  });
}

export function isInspectionResourceSummary(value: unknown): value is InspectionResourceSummary {
  if (typeof value !== "object" || value === null) {
    return false;
  }
  const candidate = value as Record<string, unknown>;
  if (!isInspectionResourceRole(candidate.role) || !isNonNegativeInteger(candidate.resourceIndex)) {
    return false;
  }
  if (!isInspectionResourceStatus(candidate.status)) {
    return false;
  }
  if (candidate.status === "RESOLVED") {
    if (!isNonNegativeInteger(candidate.byteLength)) {
      return false;
    }
  } else if (candidate.byteLength !== undefined) {
    return false;
  }
  if (candidate.mimeType !== undefined && !isNonEmptyTrimmedString(candidate.mimeType)) {
    return false;
  }
  return true;
}
