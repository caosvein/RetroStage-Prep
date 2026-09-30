/**
 * RSP-6G-B1 -- Asset-Safe Cleanup / Prune / Dedup: the format-neutral
 * CONTRACT types for the pure safe-cleanup planner (`asset-safe-cleanup.ts`).
 *
 * Nothing here touches a glTF-Transform `Document`, a source byte, or a
 * filesystem handle: an orchestration-layer adapter (`packages/intake`)
 * projects a parsed DERIVED Document into an {@link AssetSafeCleanupSnapshot}
 * (structured-clone-safe facts only), the planner proves -- or fails to prove
 * -- each candidate mutation, and the adapter applies ONLY the proven-safe
 * items back to that derived Document. The governing rule (RSP-6G-B): prove
 * safe or leave the resource untouched; never trade semantic preservation for
 * checklist completion; never change source bytes.
 */

import type {
  AssetSafeCleanupEvidenceVersion,
  AssetSafeCleanupPlanVersion,
  AssetSafeCleanupSnapshotVersion,
} from "./asset-safe-cleanup-version.ts";

/**
 * The closed set of resource classes a cleanup plan speaks about. The first
 * three are the only classes whose derived-Document entities may ever be
 * removed; `TEXTURE_DECLARATION`/`SAMPLER_DECLARATION` are JSON-level
 * constructs glTF-Transform folds into `TextureInfo` (never Document
 * entities), so they are REPORT-ONLY by construction; every remaining class
 * is report-only or untouched.
 */
export type AssetSafeCleanupResourceClass =
  | "ACCESSOR"
  | "IMAGE"
  | "MATERIAL"
  | "TEXTURE_DECLARATION"
  | "SAMPLER_DECLARATION"
  | "MESH"
  | "PRIMITIVE"
  | "NODE"
  | "SCENE"
  | "CAMERA"
  | "LIGHT"
  | "SKIN"
  | "ANIMATION";

/** Deterministic class ordering used for every sorted plan/summary. */
export const ASSET_SAFE_CLEANUP_RESOURCE_CLASS_ORDER: readonly AssetSafeCleanupResourceClass[] = [
  "ACCESSOR",
  "IMAGE",
  "MATERIAL",
  "TEXTURE_DECLARATION",
  "SAMPLER_DECLARATION",
  "MESH",
  "PRIMITIVE",
  "NODE",
  "SCENE",
  "CAMERA",
  "LIGHT",
  "SKIN",
  "ANIMATION",
];

/** The only classes whose derived-Document entities a plan may ever remove. */
export const ASSET_SAFE_CLEANUP_MUTABLE_CLASSES: readonly AssetSafeCleanupResourceClass[] = [
  "ACCESSOR",
  "IMAGE",
  "MATERIAL",
];

/**
 * What a plan item proposes:
 *  - `PRUNE`: remove an unreferenced resource.
 *  - `DEDUP_DROP`: remove a byte-identical duplicate after rebinding every
 *    referrer to `survivorIndex`.
 *  - `DEDUP_SURVIVOR`: the (lowest-source-index) resource that absorbs a
 *    dropped duplicate; never removed itself.
 *  - `REPORT_UNREFERENCED`/`REPORT_DUPLICATE`: report-only observation.
 *  - `RETAIN_NOT_PROVEN_SAFE`: a candidate the planner could not prove safe.
 */
export type AssetSafeCleanupAction =
  | "PRUNE"
  | "DEDUP_DROP"
  | "DEDUP_SURVIVOR"
  | "REPORT_UNREFERENCED"
  | "REPORT_DUPLICATE"
  | "RETAIN_NOT_PROVEN_SAFE";

/** `AUTO_SAFE` items are the only ones an applier may act on. */
export type AssetSafeCleanupDisposition = "AUTO_SAFE" | "REPORT_ONLY" | "NOT_PROVEN_SAFE";

/** Closed proof/reason vocabulary (never free text). */
export type AssetSafeCleanupReasonCode =
  | "UNREFERENCED_NO_NON_ROOT_REFERRER"
  | "UNREFERENCED_AFTER_CASCADE"
  | "IDENTICAL_CONTENT_SAME_ROLE_SIGNATURE"
  | "IDENTICAL_IMAGE_BYTES_AND_MIME"
  | "DEDUP_SURVIVOR_LOWEST_INDEX"
  | "OPAQUE_EXTENSION_PRESENT"
  | "SPARSE_ACCESSOR"
  | "NO_PAYLOAD_AVAILABLE"
  | "METADATA_MISMATCH"
  | "EXTRAS_PRESENT"
  | "EXTENSION_PAYLOAD_PRESENT"
  | "REFERRER_ROLE_SIGNATURE_MISMATCH"
  | "DOWNSTREAM_MUTATION_ALIASING_HAZARD"
  | "UNKNOWN_REFERRER"
  | "MIME_TYPE_MISMATCH"
  | "NOT_REPRESENTED_IN_DOCUMENT_GRAPH"
  | "LOCATOR_IDENTITY_PRESERVATION"
  | "DUPLICATE_REPORT_ONLY";

// ---------------------------------------------------------------------------
// Snapshot (input)
// ---------------------------------------------------------------------------

/**
 * One ROLE in which a non-root parent references an accessor. `roleToken`
 * (see `accessorReferrerRoleToken`) deliberately omits the mesh/primitive
 * location: two accessors are dedup-compatible only when they play the same
 * SEMANTIC roles, wherever they sit.
 */
export type AssetSafeCleanupAccessorReferrer =
  | { readonly kind: "PRIMITIVE_ATTRIBUTE"; readonly semantic: string; readonly meshIndex: number }
  | { readonly kind: "PRIMITIVE_INDICES"; readonly meshIndex: number }
  | { readonly kind: "MORPH_TARGET_ATTRIBUTE"; readonly semantic: string; readonly meshIndex: number }
  | { readonly kind: "SKIN_INVERSE_BIND_MATRICES" }
  | { readonly kind: "ANIMATION_SAMPLER_INPUT" }
  | { readonly kind: "ANIMATION_SAMPLER_OUTPUT"; readonly targetPath: string }
  /** Any non-root parent the adapter could not classify -- always blocks prune AND dedup. */
  | { readonly kind: "UNKNOWN"; readonly parentType: string };

export interface AssetSafeCleanupAccessorFact {
  /** Source (Document `listAccessors()`) index. */
  readonly index: number;
  readonly name: string;
  /** glTF numeric componentType (5120..5126). */
  readonly componentType: number;
  /** glTF element type ("SCALAR", "VEC3", ...). */
  readonly elementType: string;
  readonly normalized: boolean;
  readonly count: number;
  /** Canonical min/max key (adapter-computed from the live array); part of the dedup group key. */
  readonly minMaxKey: string;
  readonly sparse: boolean;
  /** `sha256:<hex>` over the accessor's array bytes; `null` when the accessor holds no array. */
  readonly contentHash: string | null;
  readonly byteLength: number;
  /** Canonical JSON of the accessor's `extras`; `null` when empty. */
  readonly extrasKey: string | null;
  /** Names of extension properties attached directly to this accessor. */
  readonly extensionNames: readonly string[];
  readonly referrers: readonly AssetSafeCleanupAccessorReferrer[];
}

export interface AssetSafeCleanupImageFact {
  readonly index: number;
  readonly name: string;
  readonly uri: string;
  readonly mimeType: string;
  /** `sha256:<hex>` over the image's ENCODED bytes (never decoded pixels); `null` when no bytes are loaded. */
  readonly contentHash: string | null;
  readonly byteLength: number;
  readonly extrasKey: string | null;
  readonly extensionNames: readonly string[];
  /** Sorted, unique indices of materials that reference this image (directly or through an extension property). */
  readonly referencingMaterialIndices: readonly number[];
  /** True when any non-root parent could not be attributed to a material. */
  readonly hasUnknownReferrer: boolean;
}

export interface AssetSafeCleanupMaterialFact {
  readonly index: number;
  readonly name: string;
  /** Number of distinct non-root parents (primitives). */
  readonly referrerCount: number;
  readonly hasUnknownReferrer: boolean;
  readonly extrasKey: string | null;
  readonly extensionNames: readonly string[];
  /** Canonical content signature used ONLY for duplicate REPORTING; `null` when not comparable. */
  readonly duplicateSignature: string | null;
}

/** JSON-level (never a Document entity): one glTF `textures[]` declaration. */
export interface AssetSafeCleanupTextureDeclarationFact {
  readonly index: number;
  readonly referenced: boolean;
}

/** JSON-level (never a Document entity): one glTF `samplers[]` entry. */
export interface AssetSafeCleanupSamplerFact {
  readonly index: number;
  readonly referencedByTextureCount: number;
  /** Canonical content signature (for duplicate REPORTING only). */
  readonly signature: string;
}

/** Report-only fact for a class the planner never mutates. */
export interface AssetSafeCleanupReportFact {
  readonly index: number;
  /** True when at least one non-root parent references it. */
  readonly referenced: boolean;
}

export interface AssetSafeCleanupSnapshot {
  readonly snapshotVersion: AssetSafeCleanupSnapshotVersion;
  /**
   * Every extension name the source DECLARES (`extensionsUsed`/
   * `extensionsRequired`) or is OBSERVED to use inside an `extensions`
   * object, sorted and unique.
   */
  readonly observedExtensionNames: readonly string[];
  /** The extension names this worker registered for Document parsing (sorted, unique). */
  readonly registeredExtensionNames: readonly string[];
  readonly accessors: readonly AssetSafeCleanupAccessorFact[];
  readonly images: readonly AssetSafeCleanupImageFact[];
  readonly materials: readonly AssetSafeCleanupMaterialFact[];
  readonly textureDeclarations: readonly AssetSafeCleanupTextureDeclarationFact[];
  readonly samplers: readonly AssetSafeCleanupSamplerFact[];
  readonly meshes: readonly AssetSafeCleanupReportFact[];
  readonly cameras: readonly AssetSafeCleanupReportFact[];
  readonly lights: readonly AssetSafeCleanupReportFact[];
  readonly skins: readonly AssetSafeCleanupReportFact[];
  readonly primitiveCount: number;
  readonly nodeCount: number;
  readonly sceneCount: number;
  readonly animationCount: number;
}

// ---------------------------------------------------------------------------
// Plan (output)
// ---------------------------------------------------------------------------

export interface AssetSafeCleanupPlanItem {
  readonly resourceClass: AssetSafeCleanupResourceClass;
  /** Structural locator in the SOURCE index space ("accessors[3]"), never a display name/path. */
  readonly locator: string;
  readonly sourceIndex: number;
  readonly action: AssetSafeCleanupAction;
  readonly disposition: AssetSafeCleanupDisposition;
  readonly reasonCode: AssetSafeCleanupReasonCode;
  /** Survivor source index for `DEDUP_DROP`/`REPORT_DUPLICATE`; `null` otherwise. */
  readonly survivorIndex: number | null;
  /** For `DEDUP_SURVIVOR`: the ascending source indices it absorbs; empty otherwise. */
  readonly absorbedIndices: readonly number[];
  /** Payload bytes removed if this item is applied (0 for report-only/retained/survivor items). */
  readonly removedPayloadBytes: number;
}

export interface AssetSafeCleanupOpaqueExtensionBlock {
  readonly blocked: boolean;
  /** Sorted names of observed extensions the worker did not register. */
  readonly unregisteredExtensionNames: readonly string[];
  readonly reasonCode: "OPAQUE_EXTENSION_PRESENT" | null;
  readonly affectedClasses: readonly AssetSafeCleanupResourceClass[];
}

export interface AssetSafeCleanupClassSummary {
  readonly resourceClass: AssetSafeCleanupResourceClass;
  readonly sourceCount: number;
  readonly plannedPruneCount: number;
  readonly plannedDedupDropCount: number;
  readonly plannedRemovalCount: number;
  readonly reportOnlyCount: number;
  readonly notProvenSafeCount: number;
  readonly plannedAfterCount: number;
  readonly plannedRemovedPayloadBytes: number;
}

export interface AssetSafeCleanupPlan {
  readonly planVersion: AssetSafeCleanupPlanVersion;
  readonly implementationVersion: string;
  readonly opaqueExtensionBlock: AssetSafeCleanupOpaqueExtensionBlock;
  /** Deterministically ordered: class order, then source index, then action rank. */
  readonly items: readonly AssetSafeCleanupPlanItem[];
  /** One summary per class, in {@link ASSET_SAFE_CLEANUP_RESOURCE_CLASS_ORDER}. */
  readonly classSummaries: readonly AssetSafeCleanupClassSummary[];
  readonly totalPlannedRemovalCount: number;
  readonly totalPlannedRemovedPayloadBytes: number;
}

export type AssetSafeCleanupPlanResult =
  | { readonly status: "PLANNED"; readonly plan: AssetSafeCleanupPlan }
  | { readonly status: "INVALID_INPUT"; readonly reason: string };

// ---------------------------------------------------------------------------
// Evidence (output of an APPLIED plan; Document-free, structured-clone safe)
// ---------------------------------------------------------------------------

/** Per-class resource counts (measured in the derived Document / JSON, never inferred from the plan). */
export type AssetSafeCleanupCounts = Readonly<Record<AssetSafeCleanupResourceClass, number>>;

/**
 * The evidence one applied (or no-op) cleanup pass reports. `countsAfter` is
 * MEASURED from the mutated derived Document (never computed from the plan),
 * and `appliedRemovalCount`/`appliedRemovedPayloadBytes` are the verified
 * totals -- an adapter fails the pass closed if they ever disagree with the
 * plan. `secondPassPlannedRemovalCount` is the idempotence proof: a second
 * plan over the cleaned Document must remove nothing.
 */
export interface AssetSafeCleanupEvidence {
  readonly evidenceVersion: AssetSafeCleanupEvidenceVersion;
  readonly implementationVersion: string;
  /** RSP-4 `SourceGraphHash` (plain string) the cleaned Document was parsed from; never a path or display name. */
  readonly sourceGraphHash: string;
  /** RSP-4 `ContentSelectionIdentity.value` when the caller already computed it; `null` otherwise. */
  readonly contentSelectionIdentityValue: string | null;
  readonly outcome: "APPLIED" | "NO_CHANGE";
  readonly plan: AssetSafeCleanupPlan;
  readonly countsBefore: AssetSafeCleanupCounts;
  readonly countsAfter: AssetSafeCleanupCounts;
  readonly appliedRemovalCount: number;
  readonly appliedRemovedPayloadBytes: number;
  readonly secondPassPlannedRemovalCount: number;
}
