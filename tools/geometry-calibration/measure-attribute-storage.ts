/**
 * M8: NORMAL / TEXCOORD_n storage audit against the pinned glTF validator.
 *
 * For every storage-variant fixture (float32 control plus normalized-integer
 * NORMAL and TEXCOORD storage) and for two source variants (extension NOT
 * declared, and `KHR_mesh_quantization` declared in BOTH `extensionsUsed` and
 * `extensionsRequired`, which the extension's specification demands), the harness
 * records:
 *   - what the pinned Khronos validator says (issue counts and codes);
 *   - what the production inspection concludes (6A eligibility);
 *   - what the ladder does with the primitive (candidate kinds, and whether
 *     the attribute-aware family reproduces the float32 control's topology).
 * No attribute is rewritten or quantized by any of this: NORMAL/TEXCOORD
 * quantization is out of scope for 6G-A. This is a storage AUDIT.
 */
import { cloneSource, sourceDigest } from "./gltf-source.ts";
import type { BuiltCorpusAsset } from "./corpus.ts";
import { validateSource } from "./jobs.ts";
import { buildTargetContext, runFamily, type InspectionFacts, type MeasureContext } from "./measure-asset.ts";
import { findFamily } from "./grid.ts";
import type { PrimitiveTarget } from "./recipes.ts";
import type { LadderExecution } from "./jobs.ts";
import { roundDerived } from "./canonical-json.ts";
import { readPinnedVersions } from "./pinned-versions.ts";

export type StorageSourceVariant = "EXTENSION_UNDECLARED" | "KHR_MESH_QUANTIZATION_USED_AND_REQUIRED";

export interface ValidatorSummary {
  readonly state: string;
  readonly errorCount: number;
  readonly warningCount: number;
  readonly otherCount: number;
  /** Sorted, de-duplicated `severity:code` strings. */
  readonly issueCodes: readonly string[];
}

export interface ProtectedFamilySummary {
  readonly runStatus: string;
  readonly candidateKinds: readonly string[];
  readonly candidateTriangleCounts: readonly (number | null)[];
  readonly topologyIndicesSha256: readonly (string | null)[];
  readonly preservationOutcomeKinds: readonly (string | null)[];
}

export interface StorageAuditRow {
  readonly assetId: string;
  readonly variant: StorageSourceVariant;
  readonly sourceSha256: string;
  readonly validator: ValidatorSummary;
  readonly inspection: InspectionFacts;
  readonly attributeAwareFamily: ProtectedFamilySummary;
  /** Exact equality of the candidate topology (per-tier triangle sets) with the float32 control's. */
  readonly matchesFloat32ControlTopology: boolean | null;
  /** Per tier, the Jaccard overlap of the candidate triangle set with the float32 control's (1 = identical). A value near 1 means the stored attribute values were decoded consistently with float32. */
  readonly triangleSetJaccardWithControl: readonly (number | null)[];
  /**
   * Decode-correctness check. The decoded float32 control stores the values a spec-conformant reader decodes from this row's normalized-integer storage. If production reads normalized storage per the glTF specification, the two sources present identical numbers, so the candidate topology must be IDENTICAL (true). `null` when the row has no decoded control (float32 storage, or the extension variant).
   */
  readonly topologyMatchesDecodedFloat32Control: boolean | null;
  readonly triangleSetJaccardWithDecodedControl: readonly (number | null)[];
}

export interface StorageAuditLogical {
  readonly validatorPackage: string;
  readonly controlAssetId: string;
  readonly rows: readonly StorageAuditRow[];
}

export interface StorageAuditMeasurement {
  readonly logical: StorageAuditLogical;
}

export const STORAGE_CONTROL_ID = "L0-storage-normal-float32" as const;

export function validatorSummary(outcome: Awaited<ReturnType<typeof validateSource>>["value"]): ValidatorSummary {
  if (outcome.state !== "SUCCEEDED") return { state: outcome.state, errorCount: 0, warningCount: 0, otherCount: 0, issueCodes: [] };
  let errors = 0;
  let warnings = 0;
  let other = 0;
  const codes = new Set<string>();
  for (const diagnostic of outcome.diagnostics) {
    if (diagnostic.diagnostic.severity === "error") errors += 1;
    else if (diagnostic.diagnostic.severity === "warning") warnings += 1;
    else other += 1;
    codes.add(`${diagnostic.diagnostic.severity}:${diagnostic.diagnostic.code}`);
  }
  return { state: "SUCCEEDED", errorCount: errors, warningCount: warnings, otherCount: other, issueCodes: [...codes].sort() };
}

function variantAsset(asset: BuiltCorpusAsset, variant: StorageSourceVariant): BuiltCorpusAsset {
  if (variant === "EXTENSION_UNDECLARED") return asset;
  const cloned = cloneSource(asset.source);
  cloned.gltfJson.extensionsUsed = ["KHR_mesh_quantization"];
  cloned.gltfJson.extensionsRequired = ["KHR_mesh_quantization"];
  return { entry: { ...asset.entry, id: `${asset.entry.id}+khr-declared` }, source: { ...cloned, counts: asset.source.counts }, digest: sourceDigest(cloned) };
}

function triangleKeys(indices: Uint32Array): Set<string> {
  const keys = new Set<string>();
  for (let offset = 0; offset + 2 < indices.length; offset += 3) {
    const a = indices[offset] ?? 0;
    const b = indices[offset + 1] ?? 0;
    const c = indices[offset + 2] ?? 0;
    // Orientation-preserving canonical rotation: start at the smallest index.
    const rotations: readonly (readonly [number, number, number])[] = [[a, b, c], [b, c, a], [c, a, b]];
    let best: readonly [number, number, number] = [a, b, c];
    for (const rotation of rotations) if (rotation[0] < best[0]) best = rotation;
    keys.add(best.join(","));
  }
  return keys;
}

function topologySets(execution: LadderExecution | undefined): (Set<string> | null)[] {
  return (execution?.result.tiers ?? []).map((tier) => {
    if (tier.state !== "RAN" || tier.outcome.state !== "CANDIDATE_OUTCOME" || tier.outcome.candidateOutcome.kind !== "GENERATED") return null;
    return triangleKeys(tier.outcome.candidateOutcome.candidate.indices);
  });
}

function jaccard(a: Set<string> | null, b: Set<string> | null): number | null {
  if (a === null || b === null) return null;
  let intersection = 0;
  for (const key of a) if (b.has(key)) intersection += 1;
  const union = a.size + b.size - intersection;
  return union === 0 ? 1 : roundDerived(intersection / union, 6);
}

function describeKind(tier: { readonly candidateKind: string; readonly jobState: string }): string {
  return tier.candidateKind === "NOT_APPLICABLE" ? `job:${tier.jobState}` : tier.candidateKind;
}

interface AuditedRow {
  readonly row: StorageAuditRow;
  readonly sets: readonly (Set<string> | null)[];
}

async function auditRow(ctx: MeasureContext, asset: BuiltCorpusAsset, target: PrimitiveTarget, variant: StorageSourceVariant): Promise<AuditedRow> {
  const audited = variantAsset(asset, variant);
  const validation = await validateSource({ runner: ctx.runner, source: audited.source, uri: "model.gltf", timeoutMs: 120_000 });
  const tc = await buildTargetContext(ctx, audited, target);
  const mode = tc.inspection.eligibilityStatus === "ELIGIBLE" ? "HONEST" : "HARNESS_ASSERTED_ELIGIBLE";
  const run = await runFamily(tc, findFamily("preservation-protected"), mode, { runIdSuffix: "m8" });
  const tiers = run.logical.ladder?.tiers ?? [];
  return {
    row: {
      assetId: audited.entry.id,
      variant,
      sourceSha256: audited.digest,
      validator: validatorSummary(validation.value),
      inspection: tc.inspection,
      attributeAwareFamily: {
        runStatus: run.logical.status === "RAN" ? `RAN (${mode})` : `SKIPPED: ${run.logical.skipReason ?? ""}`,
        candidateKinds: tiers.map(describeKind),
        candidateTriangleCounts: tiers.map((tier) => tier.topology?.candidateTriangleCount ?? null),
        topologyIndicesSha256: tiers.map((tier) => tier.output?.topologyIndicesSha256 ?? null),
        preservationOutcomeKinds: tiers.map((tier) => tier.preservation?.outcomeKind ?? null),
      },
      matchesFloat32ControlTopology: null,
      triangleSetJaccardWithControl: [],
      topologyMatchesDecodedFloat32Control: null,
      triangleSetJaccardWithDecodedControl: [],
    },
    sets: topologySets(run.execution),
  };
}

export interface StorageAuditItem {
  readonly asset: BuiltCorpusAsset;
  readonly target: PrimitiveTarget;
  /** The float32 source holding the decoded values (absent for float32 storage). */
  readonly decodedControl?: BuiltCorpusAsset;
}

export async function measureAttributeStorage(ctx: MeasureContext, items: readonly StorageAuditItem[]): Promise<StorageAuditMeasurement> {
  const audited: AuditedRow[] = [];
  const decodedByAssetId = new Map<string, AuditedRow>();
  for (const item of items) {
    for (const variant of ["EXTENSION_UNDECLARED", "KHR_MESH_QUANTIZATION_USED_AND_REQUIRED"] as const) {
      audited.push(await auditRow(ctx, item.asset, item.target, variant));
    }
    if (item.decodedControl !== undefined) {
      const decoded = await auditRow(ctx, item.decodedControl, item.target, "EXTENSION_UNDECLARED");
      decodedByAssetId.set(item.asset.entry.id, decoded);
      audited.push(decoded);
    }
  }
  const controlByVariant = new Map<StorageSourceVariant, AuditedRow>();
  for (const entry of audited) {
    if (entry.row.assetId === STORAGE_CONTROL_ID || entry.row.assetId === `${STORAGE_CONTROL_ID}+khr-declared`) controlByVariant.set(entry.row.variant, entry);
  }
  const rows = audited.map((entry): StorageAuditRow => {
    const control = controlByVariant.get(entry.row.variant);
    const jaccards = control === undefined ? [] : entry.sets.map((set, index) => jaccard(set, control.sets[index] ?? null));
    const sameAsControl = control === undefined ? null : jaccards.length > 0 && jaccards.every((value) => value === 1);
    const decoded = entry.row.variant === "EXTENSION_UNDECLARED" ? decodedByAssetId.get(entry.row.assetId) : undefined;
    const decodedJaccards = decoded === undefined ? [] : entry.sets.map((set, index) => jaccard(set, decoded.sets[index] ?? null));
    return {
      ...entry.row,
      matchesFloat32ControlTopology: sameAsControl,
      triangleSetJaccardWithControl: jaccards,
      topologyMatchesDecodedFloat32Control: decoded === undefined ? null : decodedJaccards.length > 0 && decodedJaccards.every((value) => value === 1),
      triangleSetJaccardWithDecodedControl: decodedJaccards,
    };
  });
  return { logical: { validatorPackage: readPinnedVersions().gltfValidator, controlAssetId: STORAGE_CONTROL_ID, rows } };
}
