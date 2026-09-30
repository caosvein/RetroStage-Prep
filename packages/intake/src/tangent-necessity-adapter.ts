/**
 * RSP-6F-D: the glTF-specific adapter that resolves
 * `@retrostage-prep/geometry`'s FORMAT-NEUTRAL `TangentNecessityEvidence`
 * (`evaluateTangentNecessity`'s own input type) from a REAL, transient
 * `@gltf-transform/core` `Document` `Primitive` -- the same ownership
 * split `geometry-candidate-adapter.ts` established for RSP-6C:
 * `packages/geometry` owns the pure necessity-decision truth table, this
 * adapter is the only place that reads the real MATERIAL/TEXTURE-INFO/
 * `KHR_texture_transform`/attribute-presence evidence a necessity
 * decision needs.
 *
 * EFFECTIVE-UV REPRESENTABILITY RULE (architectural decision, not part of
 * `evaluateTangentNecessity`'s own pure truth table): a material's normal
 * texture may declare an OVERRIDE `TEXCOORD` set two independent ways --
 * `TextureInfo#getTexCoord()` (the base glTF 2.0 `texCoord` field, always
 * present, default 0) and, when a `KHR_texture_transform` `Transform` is
 * attached to that same `TextureInfo`, an OPTIONAL second override
 * (`Transform#getTexCoord()`, nullable -- null means "no override, use
 * the base"). Only a PURE `texCoord`-set override -- no `offset`,
 * `rotation`, or non-unit `scale` -- is representable by this pipeline: a
 * `RegenerateTangents` (and this repository's tangent-space-detail
 * evidence generally) reads whichever `TEXCOORD_n` attribute the material
 * says to sample, verbatim, from the primitive's own vertex domain --
 * `RegenerateTangents` never re-projects/re-bakes UV coordinates through
 * an affine transform first. A non-identity `offset`/`rotation`/`scale`
 * would silently change the EFFECTIVE UV values the real renderer samples
 * relative to what raw, untransformed `TEXCOORD_n` values encode -- and a
 * tangent basis generated from the raw (untransformed) UVs would then be
 * WRONG relative to what the transformed sampling actually needs (a
 * rotation/mirroring scale changes the tangent basis direction/handedness
 * itself, not merely which texel is sampled). So this adapter FAILS
 * VISIBLY (`NOT_REPRESENTABLE`, which `resolveTangentNecessityEvidence`
 * below turns into `effectiveTexcoordSemanticAvailable: false`, and hence
 * -- via `evaluateTangentNecessity`'s own truth table --
 * `REGENERATION_REQUIRED_BUT_INPUT_UNAVAILABLE` whenever regeneration
 * would otherwise be required) rather than attempting any UV-baking
 * workaround. Exact equality (`=== 0`/`=== 1`) is used for the identity
 * check, deliberately never an epsilon tolerance: any observable deviation,
 * however small, means the transform is not the identity, and this
 * pipeline has no basis for guessing how much deviation would still be
 * "close enough" -- the safe default is to fail closed.
 */
import type { Material, Primitive } from "@gltf-transform/core";
import type { Transform } from "@gltf-transform/extensions";

import type { GeometryAttributeCandidate, TangentNecessityEvidence } from "@retrostage-prep/geometry";

/**
 * The result of resolving a material's normal-texture effective TEXCOORD
 * set. `NO_NORMAL_TEXTURE` and `RESOLVED` are both ordinary, expected
 * outcomes; `NOT_REPRESENTABLE` is the fail-visibly outcome this module's
 * own doc comment describes.
 */
export type EffectiveNormalTextureTexCoordResolution =
  | { readonly kind: "NO_NORMAL_TEXTURE" }
  | { readonly kind: "RESOLVED"; readonly texCoordSet: number }
  | { readonly kind: "NOT_REPRESENTABLE"; readonly reason: string };

/**
 * Resolves the one effective `TEXCOORD_n` set index a material's normal
 * texture (if any) samples from -- see this module's own doc comment for
 * the full representability rule. `material === null` (a primitive with
 * no material at all -- valid glTF) is treated identically to a material
 * with no normal texture: `NO_NORMAL_TEXTURE`.
 */
export function resolveEffectiveNormalTextureTexCoord(material: Material | null): EffectiveNormalTextureTexCoordResolution {
  if (material === null) {
    return { kind: "NO_NORMAL_TEXTURE" };
  }
  const normalTextureInfo = material.getNormalTextureInfo();
  if (normalTextureInfo === null) {
    return { kind: "NO_NORMAL_TEXTURE" };
  }
  const baseTexCoord = normalTextureInfo.getTexCoord();
  const transform = normalTextureInfo.getExtension<Transform>("KHR_texture_transform");
  if (transform === null) {
    return { kind: "RESOLVED", texCoordSet: baseTexCoord };
  }

  const [offsetU, offsetV] = transform.getOffset();
  const [scaleU, scaleV] = transform.getScale();
  const rotation = transform.getRotation();
  const nonIdentityParts: string[] = [];
  if (offsetU !== 0 || offsetV !== 0) {
    nonIdentityParts.push(`offset=(${String(offsetU)}, ${String(offsetV)})`);
  }
  if (scaleU !== 1 || scaleV !== 1) {
    nonIdentityParts.push(`scale=(${String(scaleU)}, ${String(scaleV)})`);
  }
  if (rotation !== 0) {
    nonIdentityParts.push(`rotation=${String(rotation)}`);
  }
  if (nonIdentityParts.length > 0) {
    return {
      kind: "NOT_REPRESENTABLE",
      reason: `normal texture's KHR_texture_transform declares a non-identity ${nonIdentityParts.join(", ")}; this pipeline only represents a pure texCoord-set override, never UV re-baking.`,
    };
  }

  const overrideTexCoord = transform.getTexCoord();
  const effectiveTexCoord = overrideTexCoord ?? baseTexCoord;
  return { kind: "RESOLVED", texCoordSet: effectiveTexCoord };
}

/**
 * The real, format-neutral facts this adapter cannot itself derive --
 * whether the FINAL (post-Stage-30/post-Stage-40) topology/positions
 * differ from whatever the existing TANGENT accessor (if any) was
 * authored against. Supplied by the caller (`geometry-candidate-worker.ts`),
 * which already computes these facts elsewhere in its own pipeline
 * (RSP-6C's own candidate outcome / RSP-6F-B's own precision candidate
 * evidence) -- mirrors `geometry-candidate-adapter.ts`'s own
 * `GeometryPreparationResult`-supplied-not-recomputed discipline: this
 * adapter's own job is bounded to the genuinely NEW RSP-6F-D concern
 * (material/texture/attribute-presence evidence), never a second,
 * competing derivation of topology/position-change facts another layer
 * already owns.
 */
export interface TangentNecessityChangeFacts {
  readonly topologyChanged: boolean;
  readonly positionsChanged: boolean;
  /**
   * RSP-6G-B2 (ADDITIVE, optional): whether Stage-40 attribute
   * quantization actually changed at least one stored NORMAL. Omitted
   * means "no attribute quantization ran" -- the resolved evidence then
   * carries NO `normalsChanged` key at all, so every legacy caller's
   * evidence value is structurally byte-identical to what it was before
   * RSP-6G-B.
   */
  readonly normalsChanged?: boolean;
  /** RSP-6G-B2 (ADDITIVE, optional): whether attribute quantization changed the EFFECTIVE normal-texture UV set -- see {@link resolveAttributeCandidateTangentChangeFacts}. Omitted means "no attribute quantization ran". */
  readonly effectiveUvChanged?: boolean;
}

/**
 * RSP-6G-B2: derives the two additive tangent-staleness facts from a
 * GENERATED Stage-40 attribute candidate's own REAL change metrics --
 * never from mere "attribute quantization was requested".
 *
 *  - `normalsChanged`: at least one NORMAL vertex actually changed
 *    (`normal.metrics.changedVertexCount > 0`).
 *  - `effectiveUvChanged`: at least one coordinate of the EFFECTIVE
 *    normal-texture UV set (`resolveEffectiveNormalTextureTexCoord`)
 *    actually changed. A change to any OTHER selected set (for example an
 *    unrelated lightmap `TEXCOORD_1`) is deliberately NOT this fact and
 *    never forces regeneration. Fail-closed exception: when the effective
 *    set cannot be resolved at all (`NOT_REPRESENTABLE`, a non-identity
 *    `KHR_texture_transform`), it cannot be PROVEN that an unrelated set
 *    changed, so ANY changed selected set counts -- the downstream
 *    necessity truth table then reports
 *    `REGENERATION_REQUIRED_BUT_INPUT_UNAVAILABLE` instead of silently
 *    trusting a tangent whose UV basis may have moved.
 *
 * `candidate === undefined` (attribute quantization not requested, or not
 * GENERATED) yields `{ normalsChanged: false, effectiveUvChanged: false }`.
 */
export function resolveAttributeCandidateTangentChangeFacts(
  material: Material | null,
  candidate: GeometryAttributeCandidate | undefined,
): { readonly normalsChanged: boolean; readonly effectiveUvChanged: boolean } {
  if (candidate === undefined) {
    return { normalsChanged: false, effectiveUvChanged: false };
  }
  const normalsChanged = candidate.normal !== undefined && candidate.normal.metrics.changedVertexCount > 0;
  const resolution = resolveEffectiveNormalTextureTexCoord(material);
  let effectiveUvChanged = false;
  if (resolution.kind === "RESOLVED") {
    const entry = candidate.texcoordSets.find((candidateSet) => candidateSet.set === resolution.texCoordSet);
    effectiveUvChanged = entry !== undefined && entry.metrics.changedCoordinateCount > 0;
  } else if (resolution.kind === "NOT_REPRESENTABLE") {
    effectiveUvChanged = candidate.texcoordSets.some((candidateSet) => candidateSet.metrics.changedCoordinateCount > 0);
  }
  return { normalsChanged, effectiveUvChanged };
}

/**
 * Assembles a real `TangentNecessityEvidence` for `primitive` -- the one
 * function `geometry-candidate-worker.ts` calls to get
 * `evaluateTangentNecessity`'s real input. Reads only `primitive`'s own
 * material and attribute presence; never a full accessor array (this is
 * necessity EVIDENCE, not tangent generation itself -- mirrors
 * `geometry-candidate-adapter.ts`'s own "cheap facts first" discipline,
 * though here every fact is already O(1): attribute presence is a map
 * lookup, never an accessor read).
 */
export function resolveTangentNecessityEvidence(primitive: Primitive, changeFacts: TangentNecessityChangeFacts): TangentNecessityEvidence {
  const material = primitive.getMaterial();
  const texCoordResolution = resolveEffectiveNormalTextureTexCoord(material);

  const materialUsesTangentSpaceDetail = texCoordResolution.kind !== "NO_NORMAL_TEXTURE";

  let effectiveTexcoordSemanticAvailable: boolean;
  if (texCoordResolution.kind === "RESOLVED") {
    effectiveTexcoordSemanticAvailable = primitive.getAttribute(`TEXCOORD_${String(texCoordResolution.texCoordSet)}`) !== null;
  } else {
    // NO_NORMAL_TEXTURE: irrelevant (evaluateTangentNecessity's own truth
    // table short-circuits on materialUsesTangentSpaceDetail === false
    // before ever consulting this field). NOT_REPRESENTABLE: the
    // representability rule's own fail-visibly outcome -- never treated
    // as available.
    effectiveTexcoordSemanticAvailable = false;
  }

  return {
    materialUsesTangentSpaceDetail,
    existingTangentPresent: primitive.getAttribute("TANGENT") !== null,
    topologyChanged: changeFacts.topologyChanged,
    positionsChanged: changeFacts.positionsChanged,
    ...(changeFacts.normalsChanged === undefined ? {} : { normalsChanged: changeFacts.normalsChanged }),
    ...(changeFacts.effectiveUvChanged === undefined ? {} : { effectiveUvChanged: changeFacts.effectiveUvChanged }),
    normalSemanticAvailable: primitive.getAttribute("NORMAL") !== null,
    effectiveTexcoordSemanticAvailable,
  };
}
