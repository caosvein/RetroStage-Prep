/**
 * CORR1-B: the actual composition boundary that reuses RSP-4's real
 * selection-identity authority for every logical item `packages/inspection`
 * discovered inside one `InspectionResult`.
 *
 * Background (see `packages/inspection/src/content-identity.ts`'s own
 * corrected doc comment for the full history): a prior implementation pass
 * introduced `packages/inspection`'s locator scheme (now named
 * `InspectionStructuralLocator`, formerly and incorrectly named
 * `InspectionContentId`) as a substitute for RSP-4's own
 * `LogicalContentSelector` / `computeContentSelectionIdentity` authority in
 * `@retrostage-prep/translation-core`. RSP-5 prompt §7 explicitly requires
 * "Reuse RSP-4 source graph/content selection identity in translation-core;
 * no second hash framework" -- a same-purpose, independently-computed value
 * would be exactly that, even though the structural-locator scheme never
 * touched `SourceGraphHash`'s own hashing algorithm. This module is the
 * correction: it is the single place that actually calls
 * `translation-core`'s real authority, so no other module needs to (or
 * should).
 *
 * Why this lives in `packages/intake`, not `packages/inspection`:
 * `packages/inspection` must stay parser/Node/`translation-core`-free (its
 * own package-boundary rule -- "no filesystem access, no third-party
 * parser, no Babylon", and its dependency graph is deliberately limited to
 * `contracts` + `asset-semantics`). `packages/intake` already depends on
 * both `packages/inspection` (for the `InspectionResult` shape) and
 * `@retrostage-prep/translation-core` (already used by `resource-graph.ts`
 * for `computeSourceGraphHash`), so it is the acyclic composition boundary
 * CORR1-B calls for ("preferably `packages/intake`").
 *
 * Mapping: for every logical item `packages/inspection` assigned an
 * `InspectionStructuralLocator` (`kind`, e.g. `"mesh"`/`"material"`/...,
 * and `locator`, e.g. `"3"`/`"1.0"`), this module builds a real RSP-4
 * `LogicalContentSelector` of kind `"ITEM"` with `contentClass = kind` and
 * `contentId = locator`, then calls `computeContentSelectionIdentity`
 * against the result's own `SourceGraphHash`. `contentClass` is
 * intentionally the same open, non-empty string `packages/inspection`
 * already used for `kind` (RSP-4's own doc comment: `contentClass` is
 * "like `SourceAssetRecord.assetClass`/`RecipeOperation.operationType`
 * elsewhere in this repository", i.e. deliberately not a closed,
 * glTF-specific enum -- so reusing `packages/inspection`'s own
 * `InspectionContentKind` values here is exactly the "later content
 * discovery... plug into" RSP-4's own contract anticipated, not a
 * coincidence). `contentId` is the bare structural locator string (e.g.
 * `"3"`), never the full `InspectionStructuralLocator.value` template --
 * `SourceGraphHash` is already bound as `computeContentSelectionIdentity`'s
 * own separate, explicit parameter, so embedding it a second time inside
 * `contentId` would be redundant material, not a stronger identity.
 *
 * This module never reimplements or copies RSP-4's hashing algorithm; it
 * only calls the existing `translation-core` exports.
 */

import { createSourceGraphHash, type ContentSelectionIdentity } from "@retrostage-prep/contracts";
import type { InspectionResult, InspectionStructuralLocator } from "@retrostage-prep/inspection";
import {
  computeContentSelectionIdentity,
  createLogicalContentSelector,
  type LogicalContentSelector,
} from "@retrostage-prep/translation-core";

/**
 * Deterministic RSP-4 `ContentSelectionIdentity` for every logical item
 * `result` discovered, keyed by that item's own
 * `InspectionStructuralLocator.value` (a plain, deterministic, collision-safe
 * lookup key within this one result -- never itself presented as the
 * identity). Walks meshes (and their nested primitives), materials,
 * textures, images, skins, animation clips, scene-graph nodes, cameras, and
 * lights -- the exact §19 entity list. A locator that appears more than
 * once (e.g. a node referenced as both a skin's joint and a mesh-bearing
 * node) is bound exactly once; `computeContentSelectionIdentity` is a pure
 * function of `(sourceGraphHash, selector)`, so re-binding it would only
 * recompute an identical value.
 */
export function computeInspectionContentSelectionIdentities(
  result: InspectionResult,
): ReadonlyMap<string, ContentSelectionIdentity> {
  const sourceGraphHash = createSourceGraphHash(result.sourceGraphHash);
  const identities = new Map<string, ContentSelectionIdentity>();

  function bind(locator: InspectionStructuralLocator): void {
    if (identities.has(locator.value)) {
      return;
    }
    const selector: LogicalContentSelector = createLogicalContentSelector({
      kind: "ITEM",
      contentClass: locator.kind,
      contentId: locator.locator,
    });
    identities.set(locator.value, computeContentSelectionIdentity(sourceGraphHash, selector));
  }

  for (const mesh of result.meshes) {
    bind(mesh.meshId);
    for (const primitive of mesh.primitives) {
      bind(primitive.primitiveId);
    }
  }
  for (const material of result.materials) {
    bind(material.materialId);
  }
  for (const texture of result.textures) {
    bind(texture.textureId);
  }
  for (const image of result.images) {
    bind(image.imageId);
  }
  for (const skin of result.skins) {
    bind(skin.skinId);
  }
  for (const animation of result.animations) {
    bind(animation.animationId);
  }
  for (const node of result.sceneGraph.nodes) {
    bind(node.nodeId);
  }
  for (const camera of result.cameras) {
    bind(camera.cameraId);
  }
  for (const light of result.lights) {
    bind(light.lightId);
  }

  return identities;
}

/**
 * Convenience lookup: the real RSP-4 `ContentSelectionIdentity` for one
 * `InspectionStructuralLocator`, from a map `computeInspectionContentSelectionIdentities`
 * already built. Returns `undefined` only if `locator` did not originate
 * from the same `InspectionResult` that map was computed from.
 */
export function contentSelectionIdentityForLocator(
  identities: ReadonlyMap<string, ContentSelectionIdentity>,
  locator: InspectionStructuralLocator,
): ContentSelectionIdentity | undefined {
  return identities.get(locator.value);
}
