/**
 * RSP-5: `InspectionResult` -- the aggregate, normalized description of
 * what `intake` learned about one GLB/glTF source (prompt §18, "Normalized
 * inspection contract").
 *
 * Every `InspectionResult` carries every version tag it was computed
 * under: {@link INSPECTION_CONTRACT_VERSION} (this package's own result
 * shape), `semanticNormalizationVersion` (the
 * `@retrostage-prep/asset-semantics` policy revision that decided its
 * `extensionUsage`/`preservationCoverage` classifications), and
 * `resourceBudget.modelVersion` (the budget-estimate model revision) --
 * kept as independent fields, never collapsed into one, so a future change
 * to any one policy is detectable as staleness rather than silently
 * misread.
 *
 * `sourceGraphHash` (RSP-4's `SourceGraphHash`, computed upstream by
 * `@retrostage-prep/translation-core` and supplied here as a plain string)
 * is the binding required by prompt §19: every `InspectionStructuralLocator` in
 * this result was built from this exact hash, so a changed source graph
 * can never silently retarget an old logical-content selection.
 *
 * Every array here (`resources`, `meshes`, `materials`, `textures`,
 * `images`, `skins`, `animations`, `cameras`, `lights`, `diagnostics`) is
 * an ORDERED sequence in the order `intake` supplies -- typically the
 * order entities appear in the glTF JSON's own arrays, which is itself
 * informative and deterministic (prompt §28) -- unlike `project-domain`'s
 * canonically-ID-sorted entity sets, these summaries have no separate
 * canonical identity to sort by beyond that declared order, so no
 * reordering is applied here.
 */

import type { AssetSemanticsNormalizationVersion } from "@retrostage-prep/asset-semantics";

import { isInspectionAnimationClipEntry, type InspectionAnimationClipEntry } from "./animation-inventory.ts";
import {
  isInspectionCameraEntry,
  isInspectionLightEntry,
  type InspectionCameraEntry,
  type InspectionLightEntry,
} from "./camera-light-inventory.ts";
import { isInspectionContainerEvidence, type InspectionContainerEvidence } from "./container-evidence.ts";
import { isInspectionDiagnostic, type InspectionDiagnostic } from "./diagnostic.ts";
import { hasBlockingExtension, isInspectionExtensionUsage, type InspectionExtensionUsage } from "./extension-usage.ts";
import { isInspectionMaterialEntry, type InspectionMaterialEntry } from "./material-inventory.ts";
import { isInspectionMeshEntry, type InspectionMeshEntry } from "./mesh-inventory.ts";
import { isInspectionPreservationCoverage, type InspectionPreservationCoverage } from "./preservation-coverage.ts";
import { isInspectionResourceBudgetEstimate, type InspectionResourceBudgetEstimate } from "./resource-budget.ts";
import { isInspectionResourceSummary, type InspectionResourceSummary } from "./resource-summary.ts";
import { isInspectionSceneGraph, type InspectionSceneGraph } from "./scene-graph.ts";
import { isInspectionSkinEntry, type InspectionSkinEntry } from "./skin-inventory.ts";
import { isInspectionImageEntry, isInspectionTextureEntry, type InspectionImageEntry, type InspectionTextureEntry } from "./texture-inventory.ts";
import { INSPECTION_CONTRACT_VERSION, type InspectionContractVersion } from "./version.ts";
import { hasConsistentTextureInventory } from "./texture-integrity.ts";

export interface InspectionResult {
  readonly contractVersion: InspectionContractVersion;
  readonly semanticNormalizationVersion: AssetSemanticsNormalizationVersion;
  readonly sourceGraphHash: string;
  readonly containerEvidence: InspectionContainerEvidence;
  readonly resources: readonly InspectionResourceSummary[];
  readonly sceneGraph: InspectionSceneGraph;
  readonly meshes: readonly InspectionMeshEntry[];
  readonly materials: readonly InspectionMaterialEntry[];
  readonly textures: readonly InspectionTextureEntry[];
  readonly images: readonly InspectionImageEntry[];
  readonly skins: readonly InspectionSkinEntry[];
  readonly animations: readonly InspectionAnimationClipEntry[];
  readonly cameras: readonly InspectionCameraEntry[];
  readonly lights: readonly InspectionLightEntry[];
  readonly extensionUsage: InspectionExtensionUsage;
  readonly preservationCoverage: InspectionPreservationCoverage;
  readonly resourceBudget: InspectionResourceBudgetEstimate;
  readonly diagnostics: readonly InspectionDiagnostic[];
  /**
   * Assembly marks this true only for a real structural projection with
   * matching declared image/texture counts and resolved required resources.
   * Missing/failed jobs and incomplete projections yield partial results.
   * Candidate INSPECTED requires this flag; INSPECTION_INCOMPLETE and
   * INSPECTION_JOB_UNSUCCESSFUL never authorize canonical adoption.
   * The flag is assembly evidence, not independent validation of arbitrary
   * caller-supplied JSON. Always use the governed candidate entrypoint.
   */
  readonly structuralInspectionComplete: boolean;
}

export interface CreateInspectionResultInput {
  readonly semanticNormalizationVersion: AssetSemanticsNormalizationVersion;
  readonly sourceGraphHash: string;
  readonly containerEvidence: InspectionContainerEvidence;
  readonly resources: readonly InspectionResourceSummary[];
  readonly sceneGraph: InspectionSceneGraph;
  readonly meshes?: readonly InspectionMeshEntry[];
  readonly materials?: readonly InspectionMaterialEntry[];
  readonly textures?: readonly InspectionTextureEntry[];
  readonly images?: readonly InspectionImageEntry[];
  readonly skins?: readonly InspectionSkinEntry[];
  readonly animations?: readonly InspectionAnimationClipEntry[];
  readonly cameras?: readonly InspectionCameraEntry[];
  readonly lights?: readonly InspectionLightEntry[];
  readonly extensionUsage: InspectionExtensionUsage;
  readonly preservationCoverage: InspectionPreservationCoverage;
  readonly resourceBudget: InspectionResourceBudgetEstimate;
  readonly diagnostics?: readonly InspectionDiagnostic[];
  /** See `InspectionResult.structuralInspectionComplete`'s own doc comment. Deliberately required (never defaulted) so a caller can never silently omit it and get an accidental "complete" claim. */
  readonly structuralInspectionComplete: boolean;
}

function isNonEmptyTrimmedString(value: unknown): value is string {
  return typeof value === "string" && value.length > 0 && value === value.trim();
}

function validateArray<T>(
  fieldName: string,
  items: readonly T[],
  isItem: (value: unknown) => value is T,
): void {
  for (const item of items) {
    if (!isItem(item)) {
      throw new TypeError(`InspectionResult.${fieldName} must contain only valid entries.`);
    }
  }
}

export function createInspectionResult(input: CreateInspectionResultInput): InspectionResult {
  if (!isNonEmptyTrimmedString(input.semanticNormalizationVersion)) {
    throw new TypeError("InspectionResult.semanticNormalizationVersion must be a non-empty string.");
  }
  if (!isNonEmptyTrimmedString(input.sourceGraphHash)) {
    throw new TypeError("InspectionResult.sourceGraphHash must be a non-empty string.");
  }
  if (!isInspectionContainerEvidence(input.containerEvidence)) {
    throw new TypeError("InspectionResult.containerEvidence must be a valid InspectionContainerEvidence.");
  }
  validateArray("resources", input.resources, isInspectionResourceSummary);
  if (!isInspectionSceneGraph(input.sceneGraph)) {
    throw new TypeError("InspectionResult.sceneGraph must be a valid InspectionSceneGraph.");
  }
  const meshes = input.meshes ?? [];
  validateArray("meshes", meshes, isInspectionMeshEntry);
  const materials = input.materials ?? [];
  validateArray("materials", materials, isInspectionMaterialEntry);
  const textures = input.textures ?? [];
  validateArray("textures", textures, isInspectionTextureEntry);
  const images = input.images ?? [];
  validateArray("images", images, isInspectionImageEntry);
  if (!hasConsistentTextureInventory(input.sourceGraphHash, images, textures, materials)) {
    throw new TypeError("InspectionResult contains duplicate, foreign, or dangling texture/image references.");
  }
  const skins = input.skins ?? [];
  validateArray("skins", skins, isInspectionSkinEntry);
  const animations = input.animations ?? [];
  validateArray("animations", animations, isInspectionAnimationClipEntry);
  const cameras = input.cameras ?? [];
  validateArray("cameras", cameras, isInspectionCameraEntry);
  const lights = input.lights ?? [];
  validateArray("lights", lights, isInspectionLightEntry);
  if (!isInspectionExtensionUsage(input.extensionUsage)) {
    throw new TypeError("InspectionResult.extensionUsage must be a valid InspectionExtensionUsage.");
  }
  if (!isInspectionPreservationCoverage(input.preservationCoverage)) {
    throw new TypeError("InspectionResult.preservationCoverage must be a valid InspectionPreservationCoverage.");
  }
  if (!isInspectionResourceBudgetEstimate(input.resourceBudget)) {
    throw new TypeError("InspectionResult.resourceBudget must be a valid InspectionResourceBudgetEstimate.");
  }
  const diagnostics = input.diagnostics ?? [];
  validateArray("diagnostics", diagnostics, isInspectionDiagnostic);
  if (typeof input.structuralInspectionComplete !== "boolean") {
    throw new TypeError("InspectionResult.structuralInspectionComplete must be a boolean.");
  }

  const result: InspectionResult = {
    contractVersion: INSPECTION_CONTRACT_VERSION,
    semanticNormalizationVersion: input.semanticNormalizationVersion,
    sourceGraphHash: input.sourceGraphHash,
    containerEvidence: input.containerEvidence,
    resources: Object.freeze([...input.resources]),
    sceneGraph: input.sceneGraph,
    meshes: Object.freeze([...meshes]),
    materials: Object.freeze([...materials]),
    textures: Object.freeze([...textures]),
    images: Object.freeze([...images]),
    skins: Object.freeze([...skins]),
    animations: Object.freeze([...animations]),
    cameras: Object.freeze([...cameras]),
    lights: Object.freeze([...lights]),
    extensionUsage: input.extensionUsage,
    preservationCoverage: input.preservationCoverage,
    resourceBudget: input.resourceBudget,
    diagnostics: Object.freeze([...diagnostics]),
    structuralInspectionComplete: input.structuralInspectionComplete,
  };
  // Worker structured-clone removes Object.freeze attributes. Own a detached
  // tree and freeze every nested record/array rather than only its outer shell.
  const owned = structuredClone(result);
  const pending: object[] = [owned];
  const seen = new Set<object>();
  while (pending.length > 0) {
    const current = pending.pop();
    if (current === undefined || seen.has(current)) continue;
    seen.add(current);
    for (const value of Object.values(current) as unknown[]) {
      if (typeof value === "object" && value !== null) pending.push(value);
    }
    Object.freeze(current);
  }
  return owned;
}

export function isInspectionResult(value: unknown): value is InspectionResult {
  if (typeof value !== "object" || value === null) {
    return false;
  }
  const candidate = value as Record<string, unknown>;
  if (candidate.contractVersion !== INSPECTION_CONTRACT_VERSION) {
    return false;
  }
  if (!isNonEmptyTrimmedString(candidate.semanticNormalizationVersion)) {
    return false;
  }
  if (!isNonEmptyTrimmedString(candidate.sourceGraphHash)) {
    return false;
  }
  if (!isInspectionContainerEvidence(candidate.containerEvidence)) {
    return false;
  }
  if (!Array.isArray(candidate.resources) || !candidate.resources.every((r) => isInspectionResourceSummary(r))) {
    return false;
  }
  if (!isInspectionSceneGraph(candidate.sceneGraph)) {
    return false;
  }
  const arrayChecks: ReadonlyArray<readonly [string, (v: unknown) => boolean]> = [
    ["meshes", isInspectionMeshEntry],
    ["materials", isInspectionMaterialEntry],
    ["textures", isInspectionTextureEntry],
    ["images", isInspectionImageEntry],
    ["skins", isInspectionSkinEntry],
    ["animations", isInspectionAnimationClipEntry],
    ["cameras", isInspectionCameraEntry],
    ["lights", isInspectionLightEntry],
    ["diagnostics", isInspectionDiagnostic],
  ];
  for (const [field, isItem] of arrayChecks) {
    const items = candidate[field];
    if (!Array.isArray(items) || !items.every((item) => isItem(item))) {
      return false;
    }
  }
  if (!isInspectionExtensionUsage(candidate.extensionUsage)) {
    return false;
  }
  if (!isInspectionPreservationCoverage(candidate.preservationCoverage)) {
    return false;
  }
  if (!isInspectionResourceBudgetEstimate(candidate.resourceBudget)) {
    return false;
  }
  if (typeof candidate.structuralInspectionComplete !== "boolean") {
    return false;
  }
  if (!hasConsistentTextureInventory(candidate.sourceGraphHash, candidate.images as InspectionImageEntry[], candidate.textures as InspectionTextureEntry[], candidate.materials as InspectionMaterialEntry[])) return false;
  return true;
}

/** Convenience re-export: true if `result.extensionUsage` contains any `UNSUPPORTED_BLOCKING` entry. See extension-usage.ts's own doc comment for why this single check anchors both `intake`'s primary gate and `preview-babylon`'s defense-in-depth re-check. */
export function inspectionResultHasBlockingExtension(result: InspectionResult): boolean {
  return hasBlockingExtension(result.extensionUsage);
}
