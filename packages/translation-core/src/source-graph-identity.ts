/**
 * RSP-4: deterministic `SourceGraphHash` computation.
 *
 * Ownership note (documented explicitly per the RSP-4 task's "never
 * fabricate evidence -- report rather than silently resolve" discipline):
 * `packages/project-domain/src/source-record.ts`'s module doc comment
 * informally forward-referenced this algorithm to "RSP-4 (processing-ir)".
 * That comment predates RSP-4's own task, which explicitly assigns
 * `translation-core` "resolved recipe construction" and requires a
 * `ResolvedRecipe` to already carry the source graph hash (RSP-4 task
 * S14) -- and `processing-ir` only ever *consumes* a `ResolvedRecipe`
 * (RSP-4 task S4), so it cannot be the one computing a value
 * `ResolvedRecipe` must already contain. Per the RSP-4 task's own stated
 * authority order (current authorized task, tier 5, outranks existing
 * repository implementation commentary, tier 7), this module implements
 * the algorithm in `translation-core`; `processing-ir` reuses this
 * package's exported `computeIdentityHash` foundation (hashing.ts) rather
 * than re-implementing it. See the RSP-4 architecture doc's "Scope
 * clarifications" section for the same note.
 *
 * CORR1 correction -- four distinct kinds of evidence, only two of which
 * are identity:
 *  - OPAQUE RECORD IDs (`SourceResourceId`, incl. `rootResourceId`, which
 *    is itself a `SourceResourceId`): caller/re-resolve-assigned pointers
 *    to "this particular resolved entry", with no guarantee of stability
 *    across independent resolves of byte-identical content (see
 *    `project-domain/src/source-record.ts`'s own doc comment: these are
 *    "opaque, externally assigned identifiers ... this module stores
 *    source identity/resolution data, it does not compute it"). NEVER
 *    part of the material -- an opaque record ID is not semantic content,
 *    and including it would make `SourceGraphHash` unstable across a
 *    fresh resolve of unchanged content, and would defeat relink-
 *    candidate recognition by hash equality (S9).
 *  - SEMANTIC GRAPH-RELATIONSHIP IDENTIFIERS (a non-root entry's
 *    `referencePath`): the reference/relationship a resolved graph's own
 *    internal structure uses to reach a dependency (e.g. the glTF-
 *    relative URI a mesh's material used to reach a texture). This IS
 *    graph topology, not filesystem-discovery evidence, so it
 *    participates: changing which dependency a graph-internal reference
 *    resolves to (even to byte-identical content declared under a
 *    different relationship) is a structural change to the resolved
 *    graph and must change the hash.
 *  - PHYSICAL PATH EVIDENCE (the ROOT entry's own `referencePath`): for
 *    the root, `referencePath` names WHERE the root was discovered/opened
 *    (e.g. "chair.gltf", or a caller-supplied location string) -- nothing
 *    *inside* the graph references the root the way a material references
 *    a texture, so the root's own `referencePath` is evidence exactly
 *    like `SourceAssetRecord.relativePath` ("evidence fields ... never
 *    identity: path alone is never sufficient to establish sameness" --
 *    project-domain/src/source-record.ts). EXCLUDED from the material, so
 *    that a physical relocation of an otherwise-identical governed graph
 *    (root moved/renamed, every dependency's own resolved content and
 *    graph-internal relationships unchanged) still hashes identically --
 *    it remains recognizable as an equivalent relocation candidate (S9).
 *  - DERIVED HASHES (per-resource `contentHash`, and the final
 *    `SourceGraphHash` itself): computed from current resolved bytes;
 *    the whole point of this module.
 *
 * Material (RSP-4 task S7 -- "same semantic material -> same hash";
 * "diagnostic-only change -> graph identity unchanged"):
 *  - for every resource (deterministically ordered -- see below):
 *     - `isRoot` (boolean -- "which resource is the root", i.e. the
 *       "root-resource relationship" S7 requires, expressed without the
 *       opaque `rootResourceId`/`sourceResourceId` values themselves);
 *     - `referencePath`, but ONLY for a non-root entry (`null` for the
 *       root -- see "physical path evidence" above);
 *     - `state` (RESOLVED / MISSING / BLOCKED);
 *     - `contentHash` when `state === "RESOLVED"` (per-resource content
 *       evidence -- this is what makes "changing albedo.png changes
 *       SourceGraphHash" true), else `null`.
 *  - Deterministic ordering: the root entry always sorts first (a
 *    resolved graph has exactly one root, so this is unambiguous and
 *    needs no opaque ID); non-root entries are sorted by `referencePath`
 *    (their own semantic relationship identity -- never by the opaque
 *    `sourceResourceId`). This makes the material, and therefore the
 *    hash, fully independent of `resources`' array/insertion order AND
 *    of whichever opaque `SourceResourceId` values a given resolve
 *    happened to assign.
 *
 * Deliberately EXCLUDED from the material (RSP-4 task S7 hard rules, plus
 * the CORR1 clarifications above):
 *  - `sourceResourceId` / `rootResourceId` -- opaque record IDs (see
 *    above); a graph resolved twice from byte-identical content is not
 *    guaranteed to assign the same `SourceResourceId` values both times,
 *    so these must never affect the hash.
 *  - the root entry's own `referencePath` -- physical/discovery-location
 *    evidence, not a graph-internal relationship (see above).
 *  - `sourceAssetId` -- the resolved container BINDING for a resource is
 *    reference/relink evidence, not content identity: two resources
 *    bound to different `SourceAssetId`s but carrying byte-identical
 *    resolved content must produce the SAME `SourceGraphHash`, precisely
 *    so a relink candidate (S9: "identical content/resource identity at
 *    a different path may be recognized as a relink candidate") can be
 *    recognized by hash equality. Including `sourceAssetId` here would
 *    make every relink change the graph hash even when content did not
 *    change, defeating that recognition.
 *  - `diagnosticIds` -- diagnostic evidence only (RSP-3-CORR1 finding E
 *    established this same exclusion for `ResolvedResourceEntry`'s own
 *    canonical ordering; RSP-4 preserves it for identity purposes too).
 *  - any absolute filesystem path, timestamp, or discovery evidence.
 *
 * Do not remove a NON-ROOT entry's `referencePath` from the material
 * merely to make two otherwise-different graphs hash equal -- it is
 * legitimate graph-relationship identity, not incidental evidence; only
 * the opaque record IDs and the root's own discovery-location string are
 * excluded.
 */

import { createSourceGraphHash, type SourceGraphHash } from "@retrostage-prep/contracts";
import type { JsonValue, SourceResourceGraph } from "@retrostage-prep/project-domain";

import { computeIdentityHash } from "./hashing.ts";

/** Format/version tag for {@link computeSourceGraphHash}. Bump only for an incompatible material-shape change. CORR1 bumped v1 -> v2 when opaque `sourceResourceId`/`rootResourceId` values and the root's own `referencePath` were removed from the material (see this module's doc comment). */
export const SOURCE_GRAPH_HASH_FORMAT_TAG = "rsp4.sourceGraphHash.v2" as const;

interface OrderedResourceEntry {
  readonly isRoot: boolean;
  readonly resource: SourceResourceGraph["resources"][number];
}

function resourceMaterial(entry: OrderedResourceEntry): JsonValue {
  const { isRoot, resource } = entry;
  return {
    isRoot,
    // The root's own referencePath is physical/discovery-location
    // evidence (see this module's doc comment), never graph-relationship
    // identity, so it is deliberately withheld here.
    referencePath: isRoot ? null : resource.referencePath,
    state: resource.state,
    contentHash: resource.state === "RESOLVED" ? (resource.contentHash as string) : null,
  };
}

/**
 * Computes the deterministic {@link SourceGraphHash} for a resolved
 * `SourceResourceGraph`. Same resolved graph content -- regardless of the
 * `resources` array's construction/insertion order, and regardless of
 * which opaque `SourceResourceId`/`rootResourceId` values a given resolve
 * happened to assign -- always produces the same hash. A change to any
 * non-root resource's graph-relationship (`referencePath`), resolution
 * state, or resolved content hash produces a different hash; a physical
 * relocation of the root alone (its own `referencePath` changes, nothing
 * else does) does not. See this module's doc comment for the exact
 * material and what is deliberately excluded.
 */
export function computeSourceGraphHash(graph: SourceResourceGraph): SourceGraphHash {
  const ordered: OrderedResourceEntry[] = graph.resources.map((resource) => ({
    isRoot: resource.sourceResourceId === graph.rootResourceId,
    resource,
  }));
  // Deterministic ordering without any opaque ID: the (unique) root
  // sorts first; non-root entries sort by their own semantic
  // referencePath.
  const sortedEntries = [...ordered].sort((a, b) => {
    if (a.isRoot !== b.isRoot) {
      return a.isRoot ? -1 : 1;
    }
    return a.resource.referencePath < b.resource.referencePath
      ? -1
      : a.resource.referencePath > b.resource.referencePath
        ? 1
        : 0;
  });
  const material: JsonValue = {
    resources: sortedEntries.map(resourceMaterial),
  };
  return createSourceGraphHash(computeIdentityHash(SOURCE_GRAPH_HASH_FORMAT_TAG, material));
}
