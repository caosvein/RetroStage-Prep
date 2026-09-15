/**
 * Texture role (color vs. data) and alpha semantic contracts (RSP-2E,
 * Source 16 §D/§E).
 *
 * This module classifies texture ROLES and alpha MODES as plain data. It
 * does not decode images, does not implement Color.js-style pixel
 * operations, and does not resize/palette/dither anything — see the
 * RSP-2E architecture record for the full non-goal list.
 */

const TEXTURE_SEMANTIC_CLASS_VALUES = ["COLOR", "DATA", "UNCLASSIFIED"] as const;

/**
 * Prep's texture semantic classes. `UNCLASSIFIED` covers any texture role
 * this package does not recognize; it is a distinct class from `COLOR`,
 * never a fallback that silently behaves like it.
 */
export type TextureSemanticClass = (typeof TEXTURE_SEMANTIC_CLASS_VALUES)[number];

export const TEXTURE_SEMANTIC_CLASSES: readonly TextureSemanticClass[] =
  TEXTURE_SEMANTIC_CLASS_VALUES;

export function isTextureSemanticClass(value: unknown): value is TextureSemanticClass {
  return (
    typeof value === "string" &&
    (TEXTURE_SEMANTIC_CLASS_VALUES as readonly string[]).includes(value)
  );
}

const KNOWN_TEXTURE_ROLE_VALUES = [
  "baseColor",
  "emissive",
  "normal",
  "metallic",
  "roughness",
  "occlusion",
  "mask",
] as const;

/** Prep's known, first-class texture roles (Source 16). */
export type KnownTextureRole = (typeof KNOWN_TEXTURE_ROLE_VALUES)[number];

export const KNOWN_TEXTURE_ROLES: readonly KnownTextureRole[] = KNOWN_TEXTURE_ROLE_VALUES;

function isKnownTextureRole(value: string): value is KnownTextureRole {
  return (KNOWN_TEXTURE_ROLE_VALUES as readonly string[]).includes(value);
}

/**
 * Deterministic mapping of every known texture role to its semantic class.
 * `baseColor`/`emissive` are `COLOR`; `normal`/`metallic`/`roughness`/
 * `occlusion`/`mask` are `DATA` — palette/chroma/color operations must
 * never be blindly applied to the latter group.
 */
const KNOWN_TEXTURE_ROLE_SEMANTIC_CLASS: Readonly<Record<KnownTextureRole, TextureSemanticClass>> =
  {
    baseColor: "COLOR",
    emissive: "COLOR",
    normal: "DATA",
    metallic: "DATA",
    roughness: "DATA",
    occlusion: "DATA",
    mask: "DATA",
  };

/**
 * Classifies a texture role into a {@link TextureSemanticClass}.
 *
 * Pure and deterministic. Any role not in {@link KNOWN_TEXTURE_ROLES} —
 * including an empty string, an unrecognized name, or a future/unhandled
 * role — classifies as `UNCLASSIFIED`, never `COLOR`. This is the specific
 * mechanism that prevents a future palette/chroma/color operation from
 * being silently applied to an unrecognized (and therefore possibly
 * data-carrying) texture.
 */
export function classifyTextureRole(role: string): TextureSemanticClass {
  return isKnownTextureRole(role) ? KNOWN_TEXTURE_ROLE_SEMANTIC_CLASS[role] : "UNCLASSIFIED";
}

const ALPHA_SEMANTIC_MODE_VALUES = ["OPAQUE", "MASK_CUTOUT", "BLEND", "UNCLASSIFIED"] as const;

/**
 * Prep's alpha semantic modes (Source 16 §E). This is a data contract, not
 * a renderer: RSP-2E does not implement blending, alpha-edge processing,
 * or inference of a mode from pixel content. Its purpose is to stop later
 * inspection/translation code from silently turning cutout semantics into
 * translucent blending, or vice versa, without an explicit, recorded
 * decision.
 */
export type AlphaSemanticMode = (typeof ALPHA_SEMANTIC_MODE_VALUES)[number];

export const ALPHA_SEMANTIC_MODES: readonly AlphaSemanticMode[] = ALPHA_SEMANTIC_MODE_VALUES;

export function isAlphaSemanticMode(value: unknown): value is AlphaSemanticMode {
  return (
    typeof value === "string" && (ALPHA_SEMANTIC_MODE_VALUES as readonly string[]).includes(value)
  );
}
