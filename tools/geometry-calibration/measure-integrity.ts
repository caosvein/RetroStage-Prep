/**
 * M6: source non-mutation and shared-accessor behavior.
 *
 * Host-observable checks only (the worker's own transient Document is not
 * visible from the host, so in-worker accessor state after an applied
 * candidate is reported NOT_MEASURED):
 *   - SHA-256 of the whole source (root JSON + every resource) before and
 *     after every run, recomputed from the LIVE objects;
 *   - the source's resource ArrayBuffers are not detached (byteLength intact);
 *   - one geometry stored as SHARED accessors versus DUPLICATED accessors
 *     produces identical candidate DATA (indices, positions, tangents);
 *   - running the two targets A-then-B versus B-then-A produces identical
 *     candidates (no order dependence, no state leaking through shared
 *     accessors).
 * Every run uses `applyToDocument: true` (the only path on which the worker
 * touches a Document) and the HARNESS_ASSERTED_ELIGIBLE probe for both
 * targets so they are comparable (the second mesh is instanced under a
 * non-uniform scale, which 6A honestly holds for review).
 */
import { buildSource, sourceDigest } from "./gltf-source.ts";
import { sharedAccessorsSourceSpec, type BuiltCorpusAsset, type CorpusEntry } from "./corpus.ts";
import { NOT_MEASURED } from "./harness-version.ts";
import { buildTargetContext, runFamily, type MeasureContext, type TargetContext } from "./measure-asset.ts";
import { findFamily } from "./grid.ts";
import type { PrimitiveTarget } from "./recipes.ts";

export interface TargetOutputDigests {
  readonly target: PrimitiveTarget;
  /** Per tier: `dataSha256` (or `NO_OUTPUT`). */
  readonly dataSha256ByTier: readonly string[];
  /** Per tier: `outputSha256` including logical output identities (or `NO_OUTPUT`). */
  readonly outputSha256ByTier: readonly string[];
}

export interface IntegrityLogical {
  readonly assetId: string;
  readonly familyId: string;
  readonly sharedSourceSha256: string;
  readonly sharedSourceSha256After: string;
  readonly duplicatedSourceSha256: string;
  readonly duplicatedSourceSha256After: string;
  readonly sourcesUnchanged: boolean;
  readonly resourceBytesIntact: boolean;
  readonly sharedAccessorCount: number;
  readonly duplicatedAccessorCount: number;
  readonly sharedAOnly: TargetOutputDigests;
  readonly sharedBOnly: TargetOutputDigests;
  readonly sharedOrderAB: readonly TargetOutputDigests[];
  readonly sharedOrderBA: readonly TargetOutputDigests[];
  readonly duplicatedOrderAB: readonly TargetOutputDigests[];
  readonly orderIndependent: boolean;
  readonly sharedEqualsDuplicatedData: boolean;
  readonly everyTargetProducedOutput: boolean;
  readonly inWorkerAccessorStateAfterApply: typeof NOT_MEASURED;
}

export interface IntegrityMeasurement {
  readonly logical: IntegrityLogical;
}

const NO_OUTPUT = "NO_OUTPUT" as const;

function accessorCount(asset: { readonly source: { readonly gltfJson: Record<string, unknown> } }): number {
  const accessors = asset.source.gltfJson.accessors;
  return Array.isArray(accessors) ? accessors.length : 0;
}

function resourcesIntact(asset: BuiltCorpusAsset, expectedByteLengths: Readonly<Record<string, number>>): boolean {
  return Object.entries(expectedByteLengths).every(([uri, length]) => (asset.source.resourceMap[uri]?.byteLength ?? -1) === length);
}

async function runTarget(tc: TargetContext): Promise<TargetOutputDigests> {
  const result = await runFamily(tc, findFamily("topology+precision"), "HARNESS_ASSERTED_ELIGIBLE", { applyToDocument: true });
  const tiers = result.logical.ladder?.tiers ?? [];
  return {
    target: tc.target,
    dataSha256ByTier: tiers.map((tier) => tier.output?.dataSha256 ?? NO_OUTPUT),
    outputSha256ByTier: tiers.map((tier) => tier.output?.outputSha256 ?? NO_OUTPUT),
  };
}

function sameDigests(a: readonly TargetOutputDigests[], b: readonly TargetOutputDigests[], field: "dataSha256ByTier" | "outputSha256ByTier"): boolean {
  if (a.length !== b.length) return false;
  return a.every((entry, index) => {
    const other = b[index];
    return other !== undefined && entry.target.meshIndex === other.target.meshIndex && entry.target.primitiveIndex === other.target.primitiveIndex && JSON.stringify(entry[field]) === JSON.stringify(other[field]);
  });
}

export async function measureIntegrity(ctx: MeasureContext, entry: CorpusEntry, sharedAsset: BuiltCorpusAsset): Promise<IntegrityMeasurement> {
  if (entry.targets.length !== 2) throw new RangeError("M6 needs the two-target shared-accessor fixture");
  const [targetA, targetB] = entry.targets;
  if (targetA === undefined || targetB === undefined) throw new RangeError("M6 needs two targets");

  const duplicatedSource = buildSource(sharedAccessorsSourceSpec(false));
  const duplicatedAsset: BuiltCorpusAsset = { entry: { ...entry, id: `${entry.id}+duplicated-accessors` }, source: duplicatedSource, digest: sourceDigest(duplicatedSource) };

  const sharedBytes = Object.fromEntries(Object.entries(sharedAsset.source.resourceMap).map(([uri, bytes]) => [uri, bytes.byteLength]));
  const duplicatedBytes = Object.fromEntries(Object.entries(duplicatedAsset.source.resourceMap).map(([uri, bytes]) => [uri, bytes.byteLength]));

  const sharedA = await buildTargetContext(ctx, sharedAsset, targetA);
  const sharedB = await buildTargetContext(ctx, sharedAsset, targetB);
  const dupA = await buildTargetContext(ctx, duplicatedAsset, targetA);
  const dupB = await buildTargetContext(ctx, duplicatedAsset, targetB);

  const sharedAOnly = await runTarget(sharedA);
  const sharedBOnly = await runTarget(sharedB);
  const sharedOrderAB = [await runTarget(sharedA), await runTarget(sharedB)];
  const sharedOrderBAReversed = [await runTarget(sharedB), await runTarget(sharedA)];
  const sharedOrderBA = [sharedOrderBAReversed[1], sharedOrderBAReversed[0]].filter((value): value is TargetOutputDigests => value !== undefined);
  const duplicatedOrderAB = [await runTarget(dupA), await runTarget(dupB)];

  const sharedAfter = sourceDigest(sharedAsset.source);
  const duplicatedAfter = sourceDigest(duplicatedAsset.source);
  const singleA = sharedOrderAB[0];
  const singleB = sharedOrderAB[1];
  const everyTargetProducedOutput = [...sharedOrderAB, ...duplicatedOrderAB].every((entryDigests) => entryDigests.dataSha256ByTier.some((digest) => digest !== NO_OUTPUT));

  return {
    logical: {
      assetId: entry.id,
      familyId: "topology+precision",
      sharedSourceSha256: sharedAsset.digest,
      sharedSourceSha256After: sharedAfter,
      duplicatedSourceSha256: duplicatedAsset.digest,
      duplicatedSourceSha256After: duplicatedAfter,
      sourcesUnchanged: sharedAfter === sharedAsset.digest && duplicatedAfter === duplicatedAsset.digest,
      resourceBytesIntact: resourcesIntact(sharedAsset, sharedBytes) && resourcesIntact(duplicatedAsset, duplicatedBytes),
      sharedAccessorCount: accessorCount(sharedAsset),
      duplicatedAccessorCount: accessorCount(duplicatedAsset),
      sharedAOnly,
      sharedBOnly,
      sharedOrderAB,
      sharedOrderBA,
      duplicatedOrderAB,
      orderIndependent:
        sameDigests(sharedOrderAB, sharedOrderBA, "outputSha256ByTier") &&
        singleA !== undefined &&
        singleB !== undefined &&
        sameDigests([singleA], [sharedAOnly], "outputSha256ByTier") &&
        sameDigests([singleB], [sharedBOnly], "outputSha256ByTier"),
      sharedEqualsDuplicatedData: sameDigests(sharedOrderAB, duplicatedOrderAB, "dataSha256ByTier"),
      everyTargetProducedOutput,
      inWorkerAccessorStateAfterApply: NOT_MEASURED,
    },
  };
}
