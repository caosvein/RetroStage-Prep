/**
 * CORR1-B CORRECTION (2026-09-18): this module was originally named/framed
 * as producing an "InspectionContentId" -- RSP-5 prompt §19's "deterministic
 * logical content identities" / "selection identity". That framing was
 * wrong and has been corrected. RSP-4's `translation-core` package already
 * owns selection identity (`LogicalContentSelector` +
 * `computeContentSelectionIdentity`, binding a selector to a
 * `SourceGraphHash` -- see `@retrostage-prep/translation-core`'s
 * `content-selection.ts`), and RSP-5 prompt §7 itself says "Reuse RSP-4
 * source graph/content selection identity in translation-core; no second
 * hash framework." A same-named, independently-computed value inside
 * `packages/inspection` would BE a second hash framework, even though this
 * module never touches `SourceGraphHash`'s own algorithm.
 *
 * What this module actually is, and all it claims to be:
 *
 * `InspectionStructuralLocator` is a **non-authoritative, inspection-local
 * structural locator/key** -- a plain, deterministic string template
 * (`${kind}:${sourceGraphHash}:${locator}`) that lets one already-assembled
 * `InspectionResult`'s own entries reference each other (a primitive's
 * `materialId`, a node's `meshId`, and so on) and lets a caller look up one
 * entry deterministically without inventing a random ID or relying on
 * array/iteration order. `locator` is a structural position drawn from the
 * glTF document's own declared arrays (e.g. a mesh's index, or
 * `"<meshIndex>.<primitiveIndex>"` for a primitive) -- never
 * iteration/discovery order, a name, or a path. This satisfies RSP-5 prompt
 * §19's "native glTF indices may be deterministic structural locators
 * within one graph, never global identities" -- and it is exactly that:
 * useful within one already-inspected graph, and explicitly NOT:
 *
 *  - RSP-4's `ContentSelectionIdentity` (a recipe/operation targeting a
 *    specific logical item MUST go through
 *    `translation-core`'s `computeContentSelectionIdentity`, never through
 *    this locator alone);
 *  - a content-addressed hash of the entity's own data (two
 *    structurally-identical primitives at different mesh/primitive indices
 *    receive different locators even if their vertex data is
 *    byte-identical -- structural position, not data equality);
 *  - stable across a structurally different (even if semantically similar)
 *    graph revision on its own -- it is stable only because it is prefixed
 *    with the `SourceGraphHash` it was computed against, exactly the same
 *    binding RSP-4 selection identity itself uses.
 *
 * `packages/intake`'s `content-selection-identity.ts` is the actual
 * composition boundary (RSP-5 prompt §7's package-ownership split, and
 * CORR1-B's own preferred location) that maps each `InspectionResult` entry
 * (via this locator's `kind` + `locator` fields) into a real
 * `translation-core` `LogicalContentSelector` and calls
 * `computeContentSelectionIdentity` for a genuine, single-authority RSP-4
 * `ContentSelectionIdentity`. This module -- `packages/inspection`, which
 * must stay parser/Node/`translation-core`-free per its own package
 * boundary -- never computes that value and never re-derives an equivalent
 * hash of its own; it only supplies the plain structural material that
 * boundary needs (kind + locator), never a byte range or an opaque
 * `SourceGraphHash` recomputation.
 *
 * `sourceGraphHash` is still embedded directly in every
 * `InspectionStructuralLocator.value` string (not stripped out by this
 * correction) -- that is what already made a same-graph-only structural
 * locator collision-safe across different sources before CORR1-B, and
 * remains true after it; what changed is only that this locator itself is
 * no longer presented, named, or relied upon as RSP-4 selection identity.
 */

export const INSPECTION_CONTENT_KINDS = [
  "mesh",
  "primitive",
  "material",
  "texture",
  "image",
  "skin",
  "animation",
  "node",
  "camera",
  "light",
] as const;

export type InspectionContentKind = (typeof INSPECTION_CONTENT_KINDS)[number];

export function isInspectionContentKind(value: unknown): value is InspectionContentKind {
  return typeof value === "string" && (INSPECTION_CONTENT_KINDS as readonly string[]).includes(value);
}

export interface InspectionStructuralLocator {
  readonly kind: InspectionContentKind;
  readonly sourceGraphHash: string;
  readonly locator: string;
  readonly value: string;
}

function isNonEmptyTrimmedString(value: unknown): value is string {
  return typeof value === "string" && value.length > 0 && value === value.trim();
}

/** A locator is a structural position: digits and dots only (e.g. "3", "1.0"). Never a name, path, or free-form string. */
function isStructuralLocator(value: unknown): value is string {
  return typeof value === "string" && /^\d+(\.\d+)*$/.test(value);
}

export function createInspectionStructuralLocator(
  kind: InspectionContentKind,
  sourceGraphHash: string,
  locator: string,
): InspectionStructuralLocator {
  if (!isInspectionContentKind(kind)) {
    throw new TypeError("InspectionStructuralLocator.kind must be one of INSPECTION_CONTENT_KINDS.");
  }
  if (!isNonEmptyTrimmedString(sourceGraphHash)) {
    throw new TypeError("InspectionStructuralLocator.sourceGraphHash must be a non-empty string.");
  }
  if (!isStructuralLocator(locator)) {
    throw new TypeError(
      'InspectionStructuralLocator.locator must be a structural position ("3", "1.0", ...), never a name or path.',
    );
  }
  const value = `${kind}:${sourceGraphHash}:${locator}`;
  return Object.freeze({ kind, sourceGraphHash, locator, value });
}

export function isInspectionStructuralLocator(value: unknown): value is InspectionStructuralLocator {
  if (typeof value !== "object" || value === null) {
    return false;
  }
  const candidate = value as Record<string, unknown>;
  if (!isInspectionContentKind(candidate.kind)) {
    return false;
  }
  if (!isNonEmptyTrimmedString(candidate.sourceGraphHash) || !isStructuralLocator(candidate.locator)) {
    return false;
  }
  return candidate.value === `${candidate.kind}:${candidate.sourceGraphHash}:${candidate.locator}`;
}

function locatorFromIndices(indices: readonly number[]): string {
  for (const index of indices) {
    if (!Number.isInteger(index) || index < 0) {
      throw new TypeError("Structural locator indices must be non-negative integers.");
    }
  }
  return indices.join(".");
}

/** Convenience creators: one per §19-listed content kind, so call sites never hand-format a locator string themselves. */
export function createMeshStructuralLocator(sourceGraphHash: string, meshIndex: number): InspectionStructuralLocator {
  return createInspectionStructuralLocator("mesh", sourceGraphHash, locatorFromIndices([meshIndex]));
}
export function createPrimitiveStructuralLocator(
  sourceGraphHash: string,
  meshIndex: number,
  primitiveIndex: number,
): InspectionStructuralLocator {
  return createInspectionStructuralLocator("primitive", sourceGraphHash, locatorFromIndices([meshIndex, primitiveIndex]));
}
export function createMaterialStructuralLocator(sourceGraphHash: string, materialIndex: number): InspectionStructuralLocator {
  return createInspectionStructuralLocator("material", sourceGraphHash, locatorFromIndices([materialIndex]));
}
export function createTextureStructuralLocator(sourceGraphHash: string, textureIndex: number): InspectionStructuralLocator {
  return createInspectionStructuralLocator("texture", sourceGraphHash, locatorFromIndices([textureIndex]));
}
export function createImageStructuralLocator(sourceGraphHash: string, imageIndex: number): InspectionStructuralLocator {
  return createInspectionStructuralLocator("image", sourceGraphHash, locatorFromIndices([imageIndex]));
}
export function createSkinStructuralLocator(sourceGraphHash: string, skinIndex: number): InspectionStructuralLocator {
  return createInspectionStructuralLocator("skin", sourceGraphHash, locatorFromIndices([skinIndex]));
}
export function createAnimationStructuralLocator(sourceGraphHash: string, animationIndex: number): InspectionStructuralLocator {
  return createInspectionStructuralLocator("animation", sourceGraphHash, locatorFromIndices([animationIndex]));
}
export function createNodeStructuralLocator(sourceGraphHash: string, nodeIndex: number): InspectionStructuralLocator {
  return createInspectionStructuralLocator("node", sourceGraphHash, locatorFromIndices([nodeIndex]));
}
export function createCameraStructuralLocator(sourceGraphHash: string, cameraIndex: number): InspectionStructuralLocator {
  return createInspectionStructuralLocator("camera", sourceGraphHash, locatorFromIndices([cameraIndex]));
}
export function createLightStructuralLocator(sourceGraphHash: string, lightIndex: number): InspectionStructuralLocator {
  return createInspectionStructuralLocator("light", sourceGraphHash, locatorFromIndices([lightIndex]));
}
