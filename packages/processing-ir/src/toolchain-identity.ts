/**
 * RSP-4: deterministic `ToolchainIdentity` computation (canonical Source
 * 10 S12; RSP-4 task S15).
 *
 * Material is deliberately narrow (RSP-4 task S15: "Do not put every
 * dependency from pnpm-lock.yaml into the identity"; "Do NOT include
 * unrelated UI packages; timestamps; absolute paths; machine name;
 * username; random process values"):
 *  - `prepEngineVersion` ("Prep/translation engine identity");
 *  - `semanticNormalizationVersion` (Source 16's normalization version --
 *    reuse `@retrostage-prep/asset-semantics`'s
 *    `ASSET_SEMANTICS_NORMALIZATION_VERSION`, never a locally redefined
 *    copy, matching the same reuse discipline
 *    `packages/workspace-storage/src/cache-identity.ts` already documents
 *    for this exact field);
 *  - every admitted capability's `capability` name + `implementationVersion`
 *    + `determinismClass` ("operation implementation capability/version");
 *  - every declared technical-repair rule's `invalidatesTag` +
 *    `repairOperationType` (CORR1 -- see below);
 *  - `processingPlannerImplementationVersion` (RSP-6F-D three-blocker
 *    correction, PLAN-ID -- see below).
 *
 * CORR1 addition -- `technicalRepairs`: a `TechnicalRepairRegistry` is
 * planner/toolchain-level POLICY ("given this invalidation, insert this
 * repair") exactly like `capabilities` is planner/toolchain-level policy
 * ("given this operation, is it admitted") -- both materially affect what
 * `resolveAssetTranslationPlan` actually produces from the same
 * `ResolvedRecipe`. Before CORR1, `ToolchainIdentity` (and therefore
 * `LogicalOutputIdentity`, which folds it in) was blind to
 * `technicalRepairs`: two planning runs with identical
 * `prepEngineVersion`/`semanticNormalizationVersion`/`capabilities` but
 * DIFFERENT repair-insertion rules (e.g. one admits a
 * `"tangents" -> "RegenerateTangents"` rule, another does not, or maps
 * the same tag to a different repair operation) produced the SAME
 * `ToolchainIdentity` and therefore the SAME `LogicalOutputIdentity`,
 * even though the actual planned `AssetTranslationPlan.steps` -- and,
 * once real execution exists, the actual prepared bytes -- would differ.
 * That is exactly the kind of identity collision a cache keyed by
 * `LogicalOutputIdentity` must never produce. Folding `technicalRepairs`
 * into `ToolchainIdentity` closes this gap without inventing a second
 * cache-key framework: `workspace-storage`'s existing
 * `CacheIdentityMaterial.toolchainFingerprint` field already expects
 * exactly one opaque toolchain-identity string, and this is that string.
 *
 * Caller contract (unchanged in shape, now also covering
 * `technicalRepairs`): whoever calls `resolveAssetTranslationPlan` with a
 * given `toolchainIdentity` must have computed that identity from a
 * `ToolchainManifest` whose `capabilities` AND `technicalRepairs` are the
 * SAME objects passed as that call's `capabilities`/`technicalRepairs`
 * inputs -- this module does not (and cannot, without duplicating
 * asset-translation-plan.ts's own logic) re-derive or cross-check that
 * correspondence at runtime.
 *
 * RSP-4 admits zero real third-party algorithm libraries (task S29/S36),
 * so every `ToolchainManifest` in RSP-4 itself is synthetic/test-fixture
 * data naming semantic capabilities, never real package names.
 *
 * RSP-6F-D three-blocker correction (PLAN-ID, identity-binding
 * continuation) addition -- `processingPlannerImplementationVersion`:
 * independent review found that `resolveAssetTranslationPlan`'s own
 * repair-INSERTION ALGORITHM (e.g. the three-blocker-correction fix that
 * deduplicates a repeatedly-triggered repair type to a single insertion
 * at the LAST authored trigger, `asset-translation-plan.ts`) was not
 * represented anywhere in `ToolchainIdentity` -- only the DATA a
 * `TechnicalRepairRegistry` declares (which tags trigger which repair
 * type) participated, via the CORR1 addition above. Two planning runs
 * with byte-identical `prepEngineVersion`/`semanticNormalizationVersion`/
 * `capabilities`/`technicalRepairs` but a DIFFERENT planner algorithm
 * version (e.g. the pre-three-blocker-correction "one repair per
 * authored trigger" behavior vs. the corrected "one repair, last trigger
 * wins" behavior) could therefore produce the SAME `ToolchainIdentity` /
 * `LogicalOutputIdentity` while actually planning materially different
 * `AssetTranslationPlan.steps` -- exactly the kind of identity collision
 * a cache keyed by `LogicalOutputIdentity` must never produce (same
 * rationale CORR1 gives for `technicalRepairs` above). This field closes
 * that gap the same way CORR1 did: one more opaque version string,
 * folded into the SAME existing hash, no second identity mechanism, no
 * `PlannerHash`. It represents `resolveAssetTranslationPlan`'s own
 * semantic execution-planning behavior in general (repair ordering/
 * deduplication semantics), never any specific tangent or other
 * technical-repair DATA -- see `asset-translation-plan.ts`'s
 * `ASSET_TRANSLATION_PLAN_IMPLEMENTATION_VERSION`, the one canonical
 * constant production callers reuse (mirrors
 * `ASSET_SEMANTICS_NORMALIZATION_VERSION`'s own single-source-of-truth
 * discipline for `semanticNormalizationVersion`).
 */

import { createToolchainIdentity, type ToolchainIdentity } from "@retrostage-prep/contracts";
import { computeIdentityHash } from "@retrostage-prep/translation-core";
import type { JsonValue } from "@retrostage-prep/project-domain";

import type { CapabilityManifest } from "./capability.ts";
import type { TechnicalRepairRegistry } from "./technical-repair.ts";

/** Format/version tag for {@link computeToolchainIdentity}. CORR1 bumped v1 -> v2 when `technicalRepairs` material was added; RSP-6F-D three-blocker correction (PLAN-ID) bumped v2 -> v3 when `processingPlannerImplementationVersion` was added (see this module's doc comment). */
export const TOOLCHAIN_IDENTITY_FORMAT_TAG = "rsp4.toolchainIdentity.v3" as const;

function isNonEmptyTrimmedString(value: unknown): value is string {
  return typeof value === "string" && value.length > 0 && value === value.trim();
}

export interface ToolchainManifest {
  readonly prepEngineVersion: string;
  readonly semanticNormalizationVersion: string;
  readonly capabilities: CapabilityManifest;
  /** CORR1: required, not optional -- an omitted registry is ambiguous ("no repairs admitted" vs "forgot to pass it"); callers with no repair rules pass an explicitly empty registry (`createTechnicalRepairRegistry([])`). */
  readonly technicalRepairs: TechnicalRepairRegistry;
  /**
   * RSP-6F-D three-blocker correction (PLAN-ID): required, not optional,
   * for the same reason `technicalRepairs` is required -- an omitted
   * value would be ambiguous between "planner algorithm version genuinely
   * unversioned" and "caller forgot to pass it". Callers reuse the one
   * canonical `ASSET_TRANSLATION_PLAN_IMPLEMENTATION_VERSION` constant
   * (`asset-translation-plan.ts`) rather than inventing their own string,
   * mirroring `semanticNormalizationVersion`'s existing single-source-of-
   * truth discipline. See this module's own doc comment.
   */
  readonly processingPlannerImplementationVersion: string;
}

/**
 * Computes the deterministic {@link ToolchainIdentity} for `manifest`.
 * Same admitted engine/normalization/capability/technical-repair material
 * always produces the same identity, regardless of `Map` iteration/
 * insertion order (capabilities and technical repairs are each sorted);
 * any materially relevant change (engine version, normalization version,
 * a capability's version/determinism class, or a technical-repair rule's
 * trigger tag/target operation) produces a different identity.
 */
export function computeToolchainIdentity(manifest: ToolchainManifest): ToolchainIdentity {
  if (!isNonEmptyTrimmedString(manifest.prepEngineVersion)) {
    throw new TypeError("ToolchainManifest.prepEngineVersion must be a non-empty string.");
  }
  if (!isNonEmptyTrimmedString(manifest.semanticNormalizationVersion)) {
    throw new TypeError("ToolchainManifest.semanticNormalizationVersion must be a non-empty string.");
  }
  if (!isNonEmptyTrimmedString(manifest.processingPlannerImplementationVersion)) {
    throw new TypeError("ToolchainManifest.processingPlannerImplementationVersion must be a non-empty string.");
  }

  const capabilitiesMaterial: JsonValue[] = [...manifest.capabilities.values()]
    .map((descriptor) => ({
      capability: descriptor.capability,
      implementationVersion: descriptor.implementationVersion,
      determinismClass: descriptor.determinismClass,
    }))
    .sort((a, b) => (a.capability < b.capability ? -1 : a.capability > b.capability ? 1 : 0));

  const technicalRepairsMaterial: JsonValue[] = [...manifest.technicalRepairs.values()]
    .map((rule) => ({
      invalidatesTag: rule.invalidatesTag,
      repairOperationType: rule.repairOperationType,
    }))
    .sort((a, b) => (a.invalidatesTag < b.invalidatesTag ? -1 : a.invalidatesTag > b.invalidatesTag ? 1 : 0));

  const material: JsonValue = {
    prepEngineVersion: manifest.prepEngineVersion,
    semanticNormalizationVersion: manifest.semanticNormalizationVersion,
    capabilities: capabilitiesMaterial,
    technicalRepairs: technicalRepairsMaterial,
    processingPlannerImplementationVersion: manifest.processingPlannerImplementationVersion,
  };
  return createToolchainIdentity(computeIdentityHash(TOOLCHAIN_IDENTITY_FORMAT_TAG, material));
}
