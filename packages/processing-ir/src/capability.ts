/**
 * RSP-4: capability resolution (canonical Source 18 S12; RSP-4 task S22).
 *
 * A resolved recipe may request a semantic operation whose concrete
 * implementation is not currently admitted. Profiles/operations depend on
 * SEMANTIC capability names (e.g. `"TANGENT_REGENERATION"`), never
 * third-party package names (Source 18 S12: "Profiles should depend on
 * semantic capabilities, not third-party package names") -- RSP-4 does
 * not admit any real third-party library (glTF-Transform, meshoptimizer,
 * MikkTSpace, Babylon, etc. -- RSP-4 task S29/S36), so every
 * `CapabilityManifest` in RSP-4 itself is synthetic/test-fixture data;
 * later milestones populate manifests naming real admitted capabilities.
 *
 * Fail-closed (RSP-4 task S22/S32: "no silent capability fallback";
 * "Unknown capabilities must not be treated as available"): a capability
 * absent from the manifest resolves to `UNAVAILABLE`, never a guessed
 * default.
 */

const DETERMINISM_CLASS_VALUES = [
  "BITWISE_DETERMINISTIC",
  "LOGICALLY_DETERMINISTIC",
  "TOLERANCE_BOUNDED",
] as const;

/**
 * - `BITWISE_DETERMINISTIC`: identical inputs always produce byte-identical output.
 * - `LOGICALLY_DETERMINISTIC`: identical inputs always produce semantically
 *   equivalent output, but not necessarily byte-identical (e.g. platform
 *   floating-point variance).
 * - `TOLERANCE_BOUNDED`: identical inputs produce output whose measured
 *   metrics stay within a defined tolerance, but neither bitwise nor
 *   strict logical equivalence is claimed.
 *
 * RSP-4 task S15: "Do not claim bitwise reproducibility unless proven" --
 * this module never infers a class; every {@link CapabilityDescriptor}
 * states its class explicitly, supplied by whoever admits that capability.
 */
export type DeterminismClass = (typeof DETERMINISM_CLASS_VALUES)[number];

export const DETERMINISM_CLASSES: readonly DeterminismClass[] = DETERMINISM_CLASS_VALUES;

export function isDeterminismClass(value: unknown): value is DeterminismClass {
  return typeof value === "string" && (DETERMINISM_CLASS_VALUES as readonly string[]).includes(value);
}

function isNonEmptyTrimmedString(value: unknown): value is string {
  return typeof value === "string" && value.length > 0 && value === value.trim();
}

/** One admitted, semantically-named capability implementation. */
export interface CapabilityDescriptor {
  readonly capability: string;
  /** Implementation/algorithm version -- material to ToolchainIdentity (see toolchain-identity.ts). Never a package name. */
  readonly implementationVersion: string;
  readonly determinismClass: DeterminismClass;
}

export function createCapabilityDescriptor(input: CapabilityDescriptor): CapabilityDescriptor {
  if (!isNonEmptyTrimmedString(input.capability)) {
    throw new TypeError("CapabilityDescriptor.capability must be a non-empty string.");
  }
  if (!isNonEmptyTrimmedString(input.implementationVersion)) {
    throw new TypeError("CapabilityDescriptor.implementationVersion must be a non-empty string.");
  }
  if (!isDeterminismClass(input.determinismClass)) {
    throw new TypeError("CapabilityDescriptor.determinismClass must be a valid DeterminismClass.");
  }
  return Object.freeze({
    capability: input.capability,
    implementationVersion: input.implementationVersion,
    determinismClass: input.determinismClass,
  });
}

/** The set of capabilities currently admitted for planning -- keyed by `capability` name. */
export type CapabilityManifest = ReadonlyMap<string, CapabilityDescriptor>;

export function createCapabilityManifest(
  descriptors: Iterable<CapabilityDescriptor>,
): CapabilityManifest {
  const manifest = new Map<string, CapabilityDescriptor>();
  for (const raw of descriptors) {
    const descriptor = createCapabilityDescriptor(raw);
    if (manifest.has(descriptor.capability)) {
      throw new TypeError(
        `createCapabilityManifest: duplicate capability "${descriptor.capability}".`,
      );
    }
    manifest.set(descriptor.capability, descriptor);
  }
  return manifest;
}

export type CapabilityResolutionResult =
  | { readonly status: "AVAILABLE"; readonly descriptor: CapabilityDescriptor }
  | { readonly status: "UNAVAILABLE"; readonly capability: string };

/** Resolves whether `capability` is admitted in `manifest`. Never guesses availability for an unlisted capability. */
export function resolveCapability(
  manifest: CapabilityManifest,
  capability: string,
): CapabilityResolutionResult {
  const descriptor = manifest.get(capability);
  if (descriptor === undefined) {
    return { status: "UNAVAILABLE", capability };
  }
  return { status: "AVAILABLE", descriptor };
}
