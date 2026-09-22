/**
 * RSP-5 prompt §6 step 3 / §7 ("primary containment lock") / dependency-
 * admission document §4: classifies every glTF extension a source
 * declares (`extensionsUsed`/`extensionsRequired`) via
 * `@retrostage-prep/asset-semantics`'s `classifyExtensionSupport`, and --
 * for the two source features that package already governs a compressed-
 * source compatibility rule for -- cross-checks
 * `resolveSourceFeatureCompatibility` too, exactly as
 * `packages/inspection/src/extension-usage.ts`'s own module doc comment
 * already anticipates.
 *
 * CORR1-C correction (2026-09-18): registering zero extension classes and
 * classifying every declared extension `UNSUPPORTED_BLOCKING` did not
 * satisfy RSP-5 prompt §7's feature-granular contract. This gate now
 * implements one explicit, deterministic capability table:
 *
 *  1. SUPPORTED (`INSPECTION_SUPPORTED_EXTENSION_NAMES` below):
 *     `KHR_lights_punctual`, `KHR_materials_unlit`,
 *     `KHR_materials_pbrSpecularGlossiness`, `KHR_texture_transform`
 *     (CORR1 correction, 2026-09-18, promoted from UNSUPPORTED_BLOCKING --
 *     see the promotion note below), `KHR_materials_specular` (RSP-5 task
 *     15 correction, 2026-09-21, promoted the same way -- see that
 *     promotion note below) -- inspection-safe, read-only, zero-decoder
 *     standard extensions this pass structurally understands end to end.
 *     Each of these five is ALSO the exact set `gltf-transform-worker.ts`
 *     calls `registerExtensions([...])` for -- see that module's own
 *     "EXTENSION HANDLING" doc comment for why that invariant (SUPPORTED
 *     here implies registered there, and only those five) must be kept in
 *     lockstep by hand: a name added to one list
 *     without the other either (a) leaves a genuinely-understood required
 *     extension spuriously failing `BLOCKED_MISSING_REQUIRED_EXTENSION`
 *     (registered without SUPPORTED), or (b) claims SUPPORTED for an
 *     extension `io.readJSON()`/`readBinary()` never actually parsed
 *     (SUPPORTED without registered) -- `content-selection-identity.ts`'s
 *     sibling test suite and `gltf-transform-job.test.ts` both carry an
 *     integration-level test proving the two lists agree for
 *     `KHR_lights_punctual`, so a future drift is at least caught for that
 *     one name, but this is not a substitute for keeping both lists
 *     synchronized by hand on every edit to either.
 *  2. PRESERVE_OPAQUE: not used by this pass.
 *  3. UNSUPPORTED_BLOCKING (the fail-safe default, unchanged): every
 *     other declared extension, explicitly including the three
 *     decoder-dependent compressed-source features RSP-5 admits no
 *     decoder for (`KHR_draco_mesh_compression`, `EXT_meshopt_compression`,
 *     `KHR_texture_basisu`), and every unknown extension name, required or
 *     merely used.
 *  4. EXPLICIT_DROP_ALLOWED: not used by this pass -- no explicit
 *     user/profile drop policy has been authored for RSP-5.
 *
 * `KHR_texture_transform` promotion (CORR1 correction, 2026-09-18,
 * superseding CORR1-C's "investigated, stays UNSUPPORTED_BLOCKING"
 * decision below): CORR1-C had correctly established that
 * `@gltf-transform/extensions@4.5.0`'s `KHRTextureTransform` attaches its
 * `Transform` property to a `TextureInfo` (e.g.
 * `material.getBaseColorTextureInfo()`), never to a `Texture`/`Image`
 * directly, so reading transform offset/rotation/scale/texCoord itself
 * has no dependency on `Root.listTextures()`'s own index-correspondence
 * ambiguity (see `gltf-transform-worker-protocol.ts`'s doc comment) --
 * but then concluded promotion was blocked anyway because the ONE
 * existing place to surface that evidence,
 * `InspectionMaterialTextureSlotEntry.textureTransform`, has a mandatory
 * `textureId` field that in turn requires the still-deferred
 * `InspectionResult.textures`/`.images` population. That conclusion did
 * not follow: it treated one pre-existing field's shape as the only
 * possible target, when a second, independent, bounded field could be
 * added instead. `packages/inspection/src/material-inventory.ts` now
 * does exactly that -- `InspectionMaterialEntry.textureTransforms:
 * readonly InspectionMaterialTextureTransformEntry[]`, each entry keyed
 * ONLY by the standard texture slot name
 * (`InspectionMaterialTextureSlot`:
 * `baseColor`/`metallicRoughness`/`normal`/`occlusion`/`emissive`), never
 * by `textureId` -- so it carries zero dependency on the deferred
 * `textures`/`images` gap and can honestly ship real projected evidence
 * today. `gltf-transform-worker.ts`'s `buildMaterialTextureTransforms`
 * populates it directly from the object model (see that module's own doc
 * comment, "KHR_texture_transform", for the exact read path).
 * `KHR_texture_transform` is therefore promoted to SUPPORTED above; the
 * pre-existing `InspectionMaterialTextureSlotEntry.textureTransform`
 * field is untouched (still unpopulated, still gated on the separate
 * `textures`/`images` gap, which this correction does not solve -- it is
 * not one of CORR1's two disclosed blockers and remains a distinct,
 * pre-existing, explicitly-documented deferral).
 *
 * `KHR_materials_specular` promotion (RSP-5 task 15 correction,
 * 2026-09-21): the owner-reported refusal traced to a generic
 * "no decoder for the named extension" diagnostic being shown for a
 * source whose ONLY unrecognized extension was `KHR_materials_specular`
 * -- a dielectric-specular-reflectivity MATERIAL modifier
 * (`@gltf-transform/extensions@4.5.0`'s `KHRMaterialsSpecular`/`Specular`
 * classes; installed `@babylonjs/loaders@9.26.2` already ships its own
 * `KHR_materials_specular` loader extension natively), never a mesh/image
 * compression codec -- so "no decoder" was never an accurate description
 * of the limitation. Since the already-installed `@gltf-transform/
 * extensions` and `@babylonjs/loaders` both provide a real, usable
 * implementation, this correction wires it into the same supported path
 * `KHR_texture_transform` established immediately above: registered in
 * `gltf-transform-worker.ts`'s `io.registerExtensions([...])`, its
 * factor/color/texture-presence evidence carried through
 * `@retrostage-prep/inspection`'s `InspectionMaterialSpecularEvidence`
 * (material-inventory.ts) -- never a `textureId`, for the exact same
 * reason `KHR_texture_transform`'s own promotion note gives -- and its
 * refusal diagnostic split at `apps/desktop/src/renderer/blocked-
 * category.ts`/`preview-load-result-description.ts` so a genuinely
 * unsupported REQUIRED extension (still refused, still honest) is never
 * again described as a missing decoder when it is not one.
 */

import {
  classifyExtensionSupport,
  isCompressedSourceFeature,
  resolveSourceFeatureCompatibility,
  type ExtensionSupportClass,
} from "@retrostage-prep/asset-semantics";
import {
  createInspectionExtensionEntry,
  createInspectionExtensionUsage,
  type InspectionExtensionUsage,
} from "@retrostage-prep/inspection";

/** `EXT_meshopt_compression` is flagged by the RSP-5 dependency-admission document but is not one of asset-semantics's own two `CompressedSourceFeature` values (`KHR_draco_mesh_compression`, `KHR_texture_basisu`) -- it is classified via `classifyExtensionSupport` alone, exactly like every other non-compressed-feature extension, so no separate lookup table for it is needed here. */

/**
 * CORR1 (extended by the 2026-09-18 `KHR_texture_transform` promotion and
 * the 2026-09-21 RSP-5 task 15 `KHR_materials_specular` promotion): the
 * exact, deterministic set of inspection-safe standard extensions this
 * pass structurally understands end to end -- see this module's own doc
 * comment for the full capability-table rationale and the hand-kept
 * invariant with `gltf-transform-worker.ts`'s own
 * `registerExtensions([...])` call.
 */
export const INSPECTION_SUPPORTED_EXTENSION_NAMES: ReadonlySet<string> = new Set([
  "KHR_lights_punctual",
  "KHR_materials_unlit",
  "KHR_materials_pbrSpecularGlossiness",
  "KHR_texture_transform",
  "KHR_materials_specular",
]);

function classifyExtensionName(extensionName: string): ExtensionSupportClass {
  if (INSPECTION_SUPPORTED_EXTENSION_NAMES.has(extensionName)) {
    return classifyExtensionSupport({
      semanticsUnderstood: true,
      opaquePreservationProven: false,
      explicitDropPolicyAvailable: false,
    });
  }
  if (isCompressedSourceFeature(extensionName)) {
    const status = resolveSourceFeatureCompatibility(extensionName);
    if (status === "SUPPORTED_SOURCE_FEATURE") {
      // Unreachable today (ADMITTED_SOURCE_DECODERS is empty), but if a
      // future milestone ever admits a decoder, that admission is the
      // single source of truth this gate must reflect, not a hard-coded
      // duplicate of the decision here.
      return classifyExtensionSupport({
        semanticsUnderstood: true,
        opaquePreservationProven: false,
        explicitDropPolicyAvailable: false,
      });
    }
  }
  // Every other declared extension, including EXT_meshopt_compression: no
  // admitted capability understands it, no opaque-preservation proof
  // exists, and no explicit drop policy has been authored for RSP-5 --
  // the fail-safe default applies (see this module's doc comment).
  return classifyExtensionSupport({
    semanticsUnderstood: false,
    opaquePreservationProven: false,
    explicitDropPolicyAvailable: false,
  });
}

function readExtensionNameList(gltfJson: Record<string, unknown>, field: "extensionsUsed" | "extensionsRequired"): readonly string[] {
  const value = gltfJson[field];
  if (!Array.isArray(value)) {
    return [];
  }
  return value.filter((entry): entry is string => typeof entry === "string" && entry.length > 0);
}

/**
 * Classifies every extension a parsed root glTF JSON declares. Extensions
 * present only in `extensionsUsed` are recorded with `required: false`;
 * extensions also present in `extensionsRequired` are recorded with
 * `required: true`. A name appearing in `extensionsRequired` but not
 * `extensionsUsed` is still recorded (with `required: true`) -- glTF's own
 * spec expects `extensionsRequired` to be a subset of `extensionsUsed`,
 * but this gate does not silently drop a name a malformed source declares
 * only in `extensionsRequired`.
 */
export function classifySourceExtensions(gltfJson: Record<string, unknown>): InspectionExtensionUsage {
  const used = readExtensionNameList(gltfJson, "extensionsUsed");
  const required = new Set(readExtensionNameList(gltfJson, "extensionsRequired"));
  const allNames = new Set<string>([...used, ...required]);

  const entries = [...allNames].map((extensionName) =>
    createInspectionExtensionEntry({
      extensionName,
      required: required.has(extensionName),
      supportClass: classifyExtensionName(extensionName),
    }),
  );
  return createInspectionExtensionUsage(entries);
}
