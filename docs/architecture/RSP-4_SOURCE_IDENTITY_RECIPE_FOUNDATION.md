# RSP-4 -- Source Identity and Non-Destructive Recipe Foundation

Records the deterministic identity and logical-planning foundation introduced
by RSP-4: two new headless packages, `packages/translation-core`
(`@retrostage-prep/translation-core`) and `packages/processing-ir`
(`@retrostage-prep/processing-ir`), plus five new branded identity/
classification types added to `packages/contracts`. RSP-4 proves
deterministic identity and logical planning semantics only -- it does not
perform real aesthetic translation, does not parse any file format, and does
not execute any geometry/texture/material/animation algorithm. See canonical
Source 10 and Source 18 for the full contracts this milestone implements
against, and `docs/architecture/RSP-3_PREP_CANONICAL_DATA_FOUNDATION.md` for
the RSP-3 canonical data model this milestone resolves.

This document records the FINAL, current state of RSP-4's identity
materials, after the CORR1 independent-review correction pass (§23). Where a
section's material differs from what an earlier report described, this
document states the corrected, current behavior; §23 records what changed
and why.

## 1. Package ownership

`packages/translation-core` owns canonical-to-semantic RESOLUTION: source
resource-graph hashing, logical content-selection identity, recipe identity,
operation semantic classification, the immutable source/reference (freshness)
policy, and `ResolvedRecipe` construction. It does not own executable stage
ordering, `AssetTranslationPlan`, capability execution, or filesystem access.

`packages/processing-ir` owns EXECUTABLE PLANNING semantics behind canonical
Source 18: the processing-stage vocabulary, operation preconditions/
invalidation/capability models, required technical-repair insertion,
toolchain identity, logical output identity, and deterministic
`AssetTranslationPlan` / `PreviewPlan` / `DownstreamSuggestionSet`
resolution. It consumes a `ResolvedRecipe`; it does not re-resolve aesthetic
profiles, does not modify the canonical recipe, does not execute any real
asset algorithm, and is not a public interchange format -- its output types
are transient planning data, never persisted as canonical project data.

`packages/contracts` gained two small, genuinely cross-package, stable
primitives modules (`derived-identity.ts`, `operation-semantic-class.ts`) --
see §2/§10. `packages/project-domain`, `packages/asset-semantics`, and
`packages/workspace-storage` were NOT modified; RSP-4 reuses their existing
public exports (`canonicalStringify`/`deepFreeze`, the preservation-feature/
loss-dimension vocabulary, and the cache-identity material shape,
respectively) rather than duplicating or altering them.

## 2. Record identity vs. derived identity

Five new branded string types in `packages/contracts/src/derived-identity.ts`
-- `SourceGraphHash`, `ContentSelectionIdentity`, `RecipeHash`,
`ToolchainIdentity`, `LogicalOutputIdentity` -- are each a distinct TypeScript
type from their RSP-3 record-ID counterpart (`SourceGraphId`, `RecipeId`,
`OutputId`) and are never structurally assignable to one another. A derived
identity is a value computed FROM current content; a record ID is a stable,
caller-supplied pointer that survives content changes. `ContentSelectionIdentity`
and `ToolchainIdentity` have no RSP-3 record-ID counterpart at all -- both are
new RSP-4 concepts. Construction is structural-only (non-empty, no
surrounding whitespace) via `create*`/`is*` factory pairs, matching the
existing `ids.ts` pattern; this module does not know or enforce any
particular hash algorithm or digest shape, so it cannot silently drift out of
sync with the hashing foundation's own format versioning (§3).

CORR1 (§23) sharpened this section's own distinction into a four-way
taxonomy -- opaque record IDs, semantic relationship identifiers, physical
path evidence, and derived hashes -- because "record identity vs. derived
identity" alone did not, in practice, prevent an opaque record ID or a
physical-evidence field from being folded into a derived hash's material by
mistake. §23 states the full taxonomy and where each RSP-4 value falls in
it.

## 3. Hashing foundation

One shared function, `computeIdentityHash(formatTag, material)` in
`packages/translation-core/src/hashing.ts`, underlies every RSP-4 derived
identity. It uses `node:crypto`'s SHA-256 (no new third-party dependency),
canonicalizes `material` via `project-domain`'s already-public
`canonicalStringify` (deterministic key sorting; rejects `undefined`,
non-finite numbers, and non-plain objects), and returns
`"<formatTag>:<sha256-hex>"`. `processing-ir` depends on `translation-core`
and reuses this exact function for its own identities rather than
re-implementing hashing -- there is exactly one hashing implementation in the
repository. Each identity's own module owns its `formatTag` constant, so a
future material change to one identity kind bumps only that identity's tag:

| Identity | Format tag |
| --- | --- |
| `SourceGraphHash` | `rsp4.sourceGraphHash.v2` |
| `ContentSelectionIdentity` | `rsp4.contentSelectionIdentity.v1` |
| `RecipeHash` | `rsp4.recipeHash.v2` |
| `ToolchainIdentity` | `rsp4.toolchainIdentity.v2` |
| `LogicalOutputIdentity` | `rsp4.logicalOutputIdentity.v1` |

CORR1 (§23) bumped `SourceGraphHash`, `RecipeHash`, and `ToolchainIdentity`'s
own format tags from `v1` to `v2`, each when that identity's own material
changed -- exactly the "a future material/algorithm change for one identity
kind bumps only that identity's own tag" discipline this section already
committed to. `ContentSelectionIdentity` and `LogicalOutputIdentity`'s
material was not touched by CORR1 and both remain `v1`.

No identity module places wall-clock time, random UUIDs, runtime object
identity, or process-specific information into its material.

## 4. Source resource-graph hashing

`computeSourceGraphHash` (`translation-core/src/source-graph-identity.ts`)
distinguishes four kinds of evidence a resolved `SourceResourceGraph` can
carry, only two of which are identity (CORR1 Rule A; see §23 for the full
review):

- **Opaque record IDs** (`SourceResourceId`, including `rootResourceId`
  itself, which is a `SourceResourceId`) -- caller/re-resolve-assigned
  pointers to "this particular resolved entry", with no guarantee of
  stability across independent resolves of byte-identical content. NEVER
  part of the material.
- **Semantic graph-relationship identifiers** (a NON-ROOT entry's own
  `referencePath`) -- the reference a resolved graph's own internal
  structure uses to reach a dependency (e.g. the glTF-relative URI a
  material used to reach a texture). This IS graph topology, so it
  participates: changing which dependency a graph-internal reference
  resolves to is a structural change to the resolved graph and must change
  the hash, even if the newly-referenced content happens to be
  byte-identical to what was referenced before.
- **Physical path evidence** (the ROOT entry's own `referencePath`) --
  names WHERE the root was discovered/opened; nothing *inside* the graph
  references the root the way a material references a texture, so the
  root's own `referencePath` is evidence exactly like
  `SourceAssetRecord.relativePath` ("path alone is never sufficient to
  establish sameness"). EXCLUDED from the material, so a physical
  relocation of an otherwise-identical governed graph (root moved/renamed,
  every dependency's own resolved content and graph-internal relationships
  unchanged) still hashes identically and remains recognizable as an
  equivalent relocation candidate (§6) -- never an automatic relink.
- **Derived hashes** (per-resource `contentHash`, and the final
  `SourceGraphHash` itself) -- computed from current resolved bytes; the
  whole point of this module.

Material: for every resource, `isRoot` (a boolean, expressed structurally --
a resolved graph has exactly one root, so this needs no opaque ID),
`referencePath` (`null` for the root; the non-root entry's own semantic
relationship identifier otherwise), `state` (RESOLVED / MISSING / BLOCKED),
and `contentHash` (only when `state === "RESOLVED"`, else `null`).
Deterministic ordering: the root entry always sorts first (unambiguous,
needs no opaque ID); non-root entries sort by their own `referencePath` --
never by the opaque `sourceResourceId`. This makes the hash fully
independent of `resources`' array/insertion order AND of whichever opaque
`SourceResourceId`/`rootResourceId` values a given resolve happened to
assign.

Deliberately EXCLUDED: `sourceResourceId`/`rootResourceId` (opaque record
IDs -- CORR1 removed these; a graph resolved twice from byte-identical
content is not guaranteed to assign the same `SourceResourceId` values both
times, so these must never affect the hash), the root entry's own
`referencePath` (physical path evidence -- CORR1 removed this), `sourceAssetId`
(the resolved container BINDING for a resource is reference/relink evidence,
not content identity -- so a relink to a different `SourceAssetId` with
byte-identical resolved content keeps the SAME hash; this is what makes
relink-candidate recognition by hash equality possible, §6, and including
`sourceAssetId` here would defeat it), `diagnosticIds` (evidence-only,
mirroring RSP-3-CORR1 finding E), and any absolute filesystem path or
timestamp. A non-root entry's `referencePath` is never removed from the
material merely to make two otherwise-different graphs hash equal -- it is
legitimate graph-relationship identity, not incidental evidence; only the
opaque record IDs and the root's own discovery-location string are excluded.
Filesystem discovery and glTF URI parsing are explicitly out of scope
(RSP-5+).

## 5. Content-selection identity model

`LogicalContentSelector` (`translation-core/src/content-selection.ts`) is a
closed, format-independent union: `WHOLE_SOURCE`, `ITEM` (one logical mesh /
material / texture / animation clip -- `contentClass` is an open string,
`contentId` a caller-supplied logical identifier, never a filename or byte
offset), or `GROUP` (a governed, canonically-sorted set of item IDs). No
"one file = one mesh" assumption is encoded anywhere. `computeContentSelectionIdentity`
hashes `{ sourceGraphHash, selector }` together, so a `ContentSelectionIdentity`
is bound to the exact `SourceGraphHash` it was resolved against: any source
content change produces a new `SourceGraphHash`, which makes every prior
selection's identity simply not equal to anything computed afterward -- there
is no code path where a stale selection is silently reinterpreted against
new content. This module's material and format tag were unchanged by CORR1.
RSP-4 does not implement real mesh/material/animation inspection; only the
identity contract and synthetic fixtures.

## 6. Immutable source / reference (freshness) policy

`evaluateSourceFreshness` (`translation-core/src/source-freshness.ts`)
compares a previously recorded `SourceGraphHash` snapshot against a freshly
resolved graph, mirroring `workspace-storage`'s established
`{status:"CURRENT"} | {status:"STALE", reasons}` shape rather than inventing
a new one. Reason codes: `CONTENT_CHANGED`, `RESOURCE_GRAPH_CHANGED`,
`SELECTION_STALE`, `RESOURCE_MISSING`, `RESOURCE_BLOCKED`. Path changes alone
never produce a reason (path is not part of `SourceGraphHash` material).
`findReferenceRelocationCandidates` reports candidate locations whose
currently-resolved graph hash equals a previously known one (RSP-4 task's
`REFERENCE_RELOCATED_EQUIVALENT candidate`) -- purely as evidence.
`adviseSourceReconciliation` classifies which explicit decision is needed
(`NONE` / `RELOCATION_CANDIDATE_AVAILABLE` / `RELINK_OR_REIMPORT_REQUIRED`,
covering the task's `RELINK/REIMPORT REQUIRED` outcome) but makes no decision
itself and performs no mutation. Relink NEVER happens automatically merely
because hashes match; source bytes are never touched; no global REFERENCE /
COPY_IN / CONTENT_MANAGED / HYBRID storage-mode default was chosen (Source 17
intentionally leaves this unfrozen, per the RSP-4 task).

## 7. Recipe identity

`computeRecipeHash` (`translation-core/src/recipe-identity.ts`) hashes:
`sourceGraphHash` and `contentSelectionIdentity` (both DERIVED,
caller-supplied by `resolveRecipe` -- CORR1 Rule B; see §23), `schemaVersion`
(major.minor.patch), `profileComposition` (re-sorted `genrePolicyRefs`), and
every operation in AUTHORED ORDER (`operationType`, `enabled`, `parameters`,
and its resolved `OperationSemanticClass`).

Why binding to the DERIVED source identity rather than the opaque
`sourceId`/`sourceGraphId` POINTER: `sourceGraphId`/`sourceId` are stable
pointers -- "which tracked graph/asset slot" -- that survive a content edit
at that same slot. A `RecipeHash` computed only from the pointer stays
identical before and after the pointed-to content actually changes, which is
wrong for a hash meant to represent "this recipe's semantic intent as
resolved against this specific resolved content". Binding to the derived
`SourceGraphHash`/`ContentSelectionIdentity` instead means two resolutions of
the same canonical recipe against materially different resolved content
always produce different `RecipeHash` values, and two resolutions against
the same resolved content always produce the same one -- consistent with
every other RSP-4 derived identity (never a repurposed record ID, §2).
Content-selection material therefore now participates directly in
`RecipeHash`, in addition to remaining an independent input to
`LogicalOutputIdentity` (§9/§11) -- a deliberate, harmless doubling of
source-graph sensitivity, not a redundancy bug.

Deliberately EXCLUDED: `recipeId` and `RecipeOperation.operationId` (record
IDs -- this module's whole point is that `RecipeHash != RecipeId`: two
differently-`recipeId`'d records, with differently-`operationId`'d
operations, but equal semantic content and equal resolved source, share one
`RecipeHash`), `recipe.sourceId` (`SourceAssetId`) / `recipe.sourceGraphId`
(`SourceGraphId`) -- opaque record pointers, CORR1 removed these in favor of
the derived material above, `Recipe.name` (a display/cosmetic field, not
justified as semantic here), and any wall-clock time, runtime object
identity, or insertion order of any unordered collection (already normalized
before this module sees it). `RecipeHash != RecipeId` is proven by a
dedicated test.

`assetClass` does not participate: canonical `Recipe` has no `assetClass`
field of its own (`assetClass` lives on `SourceAssetRecord`,
`project-domain/src/source-record.ts`), and neither `computeRecipeHash` nor
its only caller, `resolveRecipe`, receives a `SourceAssetRecord` as input --
only a `Recipe` and a `SourceResourceGraph`. `assetClass` therefore CANNOT
currently participate in `RecipeHash` material; there is no value available
at this resolution boundary to include. This is the correct, current,
documented result (CORR1 Question 3): if a future milestone wires
`SourceAssetRecord` into `resolveRecipe` (e.g. to let a recipe's resolved
intent vary by asset class), `assetClass`'s participation should be
revisited then, as a deliberate, separately-reviewed change -- not silently
assumed here.

## 8. ResolvedRecipe boundary

`resolveRecipe` (`translation-core/src/resolved-recipe.ts`) takes a canonical
`Recipe`, its bound `SourceResourceGraph`, a `LogicalContentSelector`, and an
`OperationClassificationRegistry`, and produces an immutable, deep-frozen
`ResolvedRecipe`: `recipeId`, `recipeHash`, `sourceId`, `sourceGraphId`,
`sourceGraphHash`, `contentSelector`, `contentSelectionIdentity`,
`profileComposition` (carried forward completely unresolved -- opaque
`ProfileId` references only; resolving what a profile currently means is a
later milestone's job), and `operations` (authored order preserved, each
paired with its resolved `semanticClass`). Content selection is a
RESOLUTION-TIME parameter, not a `Recipe` schema field: canonical `Recipe`
(RSP-3) has no content-selection field, and RSP-4's schema-change discipline
(§13 below) prefers "canonical Recipe -> translation-core resolution ->
ResolvedRecipe" over gratuitously expanding canonical persistence. Throws if
`sourceGraph.sourceGraphId` does not match `recipe.sourceGraphId`. As of
CORR1, `sourceGraphHash` and `contentSelectionIdentity` are computed first
and then passed into `computeRecipeHash` (§7), so `ResolvedRecipe.recipeHash`
is always derived from the exact same resolved-source material as the
sibling `sourceGraphHash`/`contentSelectionIdentity` fields on the same
`ResolvedRecipe`.

## 9. Operation semantic classes

`OperationSemanticClass` (`contracts/src/operation-semantic-class.ts`) is a
closed, genuinely cross-package vocabulary: `BAKED_ASSET_OPERATION`,
`PREVIEW_ONLY`, `DOWNSTREAM_SUGGESTION`. It lives in `contracts` because both
`translation-core` (which classifies) and `processing-ir` (which filters
strictly on it) depend on the same stable meaning.
`classifyRecipeOperation`/`classifyRecipeOperations`
(`translation-core/src/operation-classification.ts`) resolve each
`RecipeOperation.operationType` against a caller-supplied
`OperationClassificationRegistry`; an unregistered type throws
`UnclassifiedOperationTypeError` (fail closed -- never a guessed default).
Only `BAKED_ASSET_OPERATION` may ever enter an `AssetTranslationPlan` (§14);
this is enforced by construction, not convention -- `PreviewPlan` and
`DownstreamSuggestionSet` are resolved by an entirely separate function
operating on the complementary classes (§16).

## 10. Toolchain identity

`computeToolchainIdentity` (`processing-ir/src/toolchain-identity.ts`)
hashes: `prepEngineVersion`, `semanticNormalizationVersion` (reusing
`asset-semantics`'s `ASSET_SEMANTICS_NORMALIZATION_VERSION`, never a locally
redefined copy), every admitted capability's `capability` name +
`implementationVersion` + `determinismClass` (sorted by capability name for
order-independence), and every declared technical-repair rule's
`invalidatesTag` + `repairOperationType` (sorted by `invalidatesTag` for
order-independence -- CORR1 Rule C addition; see §23). Deliberately
EXCLUDED: unrelated UI package versions, timestamps, absolute paths, machine
name, username, random process values -- `ToolchainManifest`'s own shape has
no field for any of these, so they cannot even be supplied.

`ToolchainManifest.technicalRepairs` is a REQUIRED field (CORR1 -- not
optional-with-default): an omitted registry would be ambiguous ("no repairs
admitted" vs. "the caller forgot to pass it"), so every caller must be
explicit; a caller with genuinely no repair rules passes an explicitly empty
registry (`createTechnicalRepairRegistry([])`). Folding `technicalRepairs`
into `ToolchainIdentity` closes a cache-collision gap without inventing a
second cache-key framework (§23): `workspace-storage`'s existing
`CacheIdentityMaterial.toolchainFingerprint` field already expects exactly
one opaque toolchain-identity string, and this is that string.

`DeterminismClass` (`processing-ir/src/capability.ts`) is one of
`BITWISE_DETERMINISTIC`, `LOGICALLY_DETERMINISTIC`, `TOLERANCE_BOUNDED`;
every `CapabilityDescriptor` states its own class explicitly -- this module
never infers or defaults one, so no capability claims bitwise
reproducibility unless the admitting caller says so.

## 11. Logical output identity

`computeLogicalOutputIdentity` (`processing-ir/src/output-identity.ts`)
implements the RSP-4 exit equation:
`SourceGraphHash + ContentSelectionIdentity + RecipeHash + ToolchainIdentity
[+ outputFormatEncodingIdentity, when supplied] = LogicalOutputIdentity`.
No generation timestamp participates. `LogicalOutputIdentity` (derived,
`contracts/src/derived-identity.ts`) is a distinct type from `OutputId`
(RSP-3 `PreparedOutputManifest` record identity, `project-domain`) and the
two are never confused: `LogicalOutputIdentity` describes what a given
source+selection+recipe+toolchain combination would logically produce,
`OutputId` names one persisted manifest record. This module's own code and
material were not directly changed by CORR1 -- the correction flows through
automatically because `RecipeHash` (§7) and `ToolchainIdentity` (§10) are
both now more sensitive inputs than before, so an incompatible
planner-inserted repair (§16/§23) now produces a different
`LogicalOutputIdentity` even holding `sourceGraphHash`/
`contentSelectionIdentity`/`recipeHash`'s OTHER material fixed.

## 12. Processing stages

`PROCESSING_STAGES` (`processing-ir/src/stages.ts`) is the exact,
closed, canonically-ordered Source-18 vocabulary -- no stage was invented or
omitted:

```
0 INGEST, 10 NORMALIZE, 20 ANALYZE, 30 TOPOLOGY, 40 GEOMETRY_ATTRIBUTES,
50 APPEARANCE_TRANSFER, 60 TEXTURE_SPATIAL, 70 COLOR_PALETTE,
80 MATERIAL_FINALIZATION, 90 ANIMATION, 100 CANDIDATE_VALIDATION,
110 ENCODE_ASSEMBLE, 120 FINAL_ARTIFACT_VALIDATION, 130 PUBLISH_EXPORT
```

`compareProcessingStages` sorts by canonical numeric `id`, never by array
position, so a future stage could later be inserted between two existing
ones without renumbering.

## 13. Precondition model

A `PreconditionRequirement` (`processing-ir/src/preconditions.ts`) names one
open, typed semantic fact (e.g. `"TRIANGULATED_MESH"`) evaluated against
caller-supplied `PlanningFacts` (a `ReadonlySet<string>` -- no real mesh/
texture inspection exists yet; a future RSP-5 inspection result, or a test
fixture, supplies facts). `evaluatePreconditions` returns exactly one of
`SATISFIED`, `BLOCKED`, `SKIPPED`, or `FALLBACK` (with a required
`fallbackOperationType`) -- an operation definition declares exactly one of
the three unsatisfied-policies (§15); a fact absent from `PlanningFacts` is
always treated as NOT satisfied. There is no best-effort/silent-success path.

## 14. Invalidation model

`createInvalidationTags` (`processing-ir/src/invalidation.ts`) validates and
canonically sorts an operation's declared invalidation-tag set (plain,
opaque, non-empty strings -- the exact shape
`workspace-storage/src/cache-invalidation.ts`'s `evaluateDeclaredInvalidation`
already consumes, matched there by EXACT set membership only). This module
does not duplicate that matching engine; it only produces the tag vocabulary
`processing-ir`'s own operation definitions declare (e.g. `SimplifyMesh`
invalidates `"tangents"`), ready to be consumed by the existing Source-17
cache-invalidation logic unmodified.

## 15. Capability model

`CapabilityManifest` (`processing-ir/src/capability.ts`) is the set of
admitted, semantically-named capabilities (never third-party package names)
for one planning context. `resolveCapability` returns `AVAILABLE` (with the
descriptor) or `UNAVAILABLE` -- an unlisted capability is never treated as
available. `ProcessingOperationDefinition`
(`processing-ir/src/operation-definition.ts`) is the planning-time catalog
entry tying one `operationType` to its `stage`, `semanticClass`,
`preconditions`, unsatisfied-precondition policy, `invalidates`, `preserves`
(`PreservationFeature`, reused from `asset-semantics`, never redefined),
`lossDimensions` (`LossDimension`, likewise reused), `determinismClass`, and
`implementationCapability`. `requireOperationDefinition` throws
`UnknownOperationTypeError` for an unregistered type (fail closed). RSP-4
itself admits zero real third-party algorithm capabilities -- every
`CapabilityManifest`/`ProcessingOperationDefinition` in this milestone's own
tests is synthetic fixture data.

## 16. Technical-repair insertion model

`TechnicalRepairRegistry` (`processing-ir/src/technical-repair.ts`) maps one
invalidation tag to one repair `operationType` (1:1, exact-tag match only, no
heuristics). `resolveRequiredRepairs` returns the deterministic, ordered list
of `RepairInsertion`s (each marked `plannerInserted: true`, distinct from an
authored step) a set of declared invalidation tags requires. RSP-4's scope is
explicitly ONE level deep: an inserted repair's own invalidations are
recorded but never themselves trigger a further repair cascade -- multi-level
repair-of-repair resolution is left to a later milestone if real operations
ever require it. A repair never invents new aesthetic intent; it is planned
through the same `ProcessingOperationDefinition`/capability path as any
authored operation, so it can itself be blocked (e.g. capability
unavailable) exactly like an authored step. As of CORR1, the registry a
given planning run used is itself now part of `ToolchainIdentity` (§10) --
a materially different `TechnicalRepairRegistry` produces a different
`ToolchainIdentity`, and therefore a different `LogicalOutputIdentity`, so an
incompatible repair/planner identity can never reuse a cache entry produced
under a different repair policy (§23).

## 17. AssetTranslationPlan resolution

`resolveAssetTranslationPlan` (`processing-ir/src/asset-translation-plan.ts`)
implements: `ResolvedRecipe + ToolchainIdentity + OperationDefinitionRegistry
+ CapabilityManifest + PlanningFacts [+ TechnicalRepairRegistry] =
AssetTranslationPlan`. Only `enabled`, `BAKED_ASSET_OPERATION`-classified
resolved operations are ever considered. For each: an unregistered
`operationType` blocks with `UNKNOWN_OPERATION_TYPE`; an unsatisfied
precondition blocks with `PRECONDITION_BLOCKED`/`PRECONDITION_SKIPPED` (or
recurses once into its declared fallback, blocking with
`FALLBACK_UNAVAILABLE` if the fallback itself cannot be planned); an
unavailable capability blocks with `CAPABILITY_UNAVAILABLE`. A successfully
planned step's declared invalidation tags are resolved against the technical-
repair registry, and any resulting repair is itself planned (and can itself
block). Final step order is ascending canonical stage order, ties broken by
authored order -- so a same-stage repair sorts immediately after the step
that triggered it, but a cross-stage repair is still placed by its own
canonical stage. The resolver is pure: it never touches the filesystem,
never mutates `resolvedRecipe`, and never consults external/current profile
defaults. Equivalent resolved inputs always produce a deterministically
equivalent plan (proven by a dedicated test rebuilding the same recipe/graph
independently). This module's own logic was not changed by CORR1; the
caller-contract note about `technicalRepairs` consistency between this
call's inputs and the `toolchainIdentity` it was given lives in
`toolchain-identity.ts`'s own doc comment (§10) rather than being duplicated
here.

## 18. Preview plan and downstream-suggestion separation

`resolvePreviewPlan` and `resolveDownstreamSuggestionSet`
(`processing-ir/src/preview-downstream.ts`) filter the SAME
`ResolvedRecipe.operations` list `resolveAssetTranslationPlan` reads, by the
complementary semantic classes `PREVIEW_ONLY` / `DOWNSTREAM_SUGGESTION`.
Neither has a stage/precondition/capability/repair concept -- a preview or
suggestion operation is carried only as evidence of authored intent, never
planned for execution. This proves the RSP-4 task's required domain
separation BY CONSTRUCTION: a `PREVIEW_ONLY` or `DOWNSTREAM_SUGGESTION`
operation cannot reach `AssetTranslationPlan.steps` through any code path,
since that resolver's own baked-operation filter excludes them before either
of these two functions is ever called.

## 19. RSP-3 canonical-schema compatibility

RSP-4 made NO change to any RSP-3 persisted schema, including in CORR1.
`PrepProjectSchemaVersion` remains `1.0.0`; `Recipe`, `RecipeOperation`, and
`PrepProject` are byte-for-byte unchanged. Every RSP-4 concept that might
have suggested a schema addition -- content selection, recipe hash, resolved
operation classification, toolchain/output identity, processing-plan state
-- instead lives in RESOLUTION-TIME / planning-time data (`ResolvedRecipe`,
`AssetTranslationPlan`, `PreviewPlan`, `DownstreamSuggestionSet`), computed
fresh from canonical data and never itself persisted as canonical project
data. `RecipeHash`'s CORR1 correction (§7) is a resolution-time
recomputation-boundary change only -- `computeRecipeHash`'s two new
parameters are supplied by `resolveRecipe` from values it already computes,
not read from any new or changed persisted field. No migration path, version
bump, or round-trip test was required as a result.

## 20. Determinism limitations

`DeterminismClass` (§10) is the explicit vocabulary for stating where RSP-4
(and later milestones building on it) can and cannot guarantee bitwise
reproducibility: `BITWISE_DETERMINISTIC` (byte-identical output for
identical input), `LOGICALLY_DETERMINISTIC` (semantically equivalent but not
necessarily byte-identical -- e.g. platform floating-point variance),
`TOLERANCE_BOUNDED` (measured metrics stay within a defined tolerance; no
bitwise or strict logical equivalence claimed). No capability or toolchain
manifest in this milestone claims `BITWISE_DETERMINISTIC` unless the
admitting caller states it explicitly -- this module never infers the class.
RSP-4's own identity hashing (`computeIdentityHash`, §3) IS bitwise
deterministic (SHA-256 over canonically-serialized JSON material); the
`DeterminismClass` vocabulary instead governs the (currently synthetic, not
yet real) downstream asset-translation algorithms this identity/planning
foundation will eventually schedule.

## 21. RSP-4 / RSP-5 boundary

RSP-4 implements NO format-specific parser behavior, GLB/glTF intake, glTF-
Transform integration, Khronos Validator integration, Babylon preview, mesh
simplification, texture processing, material translation, animation
execution, real file encoding/export, or RetroStage handoff. Every RSP-4
package is headless (no Electron/React/DOM/Babylon/native-WASM-private-object
imports) and works exclusively against synthetic, Prep-owned semantic
fixtures -- `SourceResourceGraph`/`Recipe` instances built directly via
`project-domain`'s canonical constructors in this milestone's own tests, not
against any real asset file. RSP-5 is the first milestone that performs real
GLB/glTF intake and begins populating the identity/planning contracts this
milestone defines with real content; RSP-6+ implements real asset-
translation algorithms and real capabilities. CORR1 (§23) did not implement
any part of RSP-5; it corrected RSP-4's own identity semantics only.

## 22. Scope clarification: SourceGraphHash/ContentSelectionIdentity/RecipeHash ownership

`packages/project-domain/src/source-record.ts`'s existing module doc comment
informally forward-referenced source resource-graph hashing to "RSP-4
(processing-ir)". This implementation instead computes `SourceGraphHash`,
`ContentSelectionIdentity`, and `RecipeHash` in `translation-core` (§4/§5/§7),
not `processing-ir`. This is a deliberate, transparently-documented
resolution of that stale forward-reference against the RSP-4 task's own
authority order (the current authorized task outranks pre-existing
repository implementation commentary): the RSP-4 task assigns
`translation-core` "resolved recipe construction" and requires `ResolvedRecipe`
(owned by `translation-core`) to already carry these values, while
`processing-ir` is required to only ever CONSUME a `ResolvedRecipe` -- it
cannot be the one computing a value `ResolvedRecipe` must already contain
without an unwanted `processing-ir -> translation-core -> processing-ir`
dependency shape. `processing-ir` reuses `translation-core`'s exported
`computeIdentityHash` foundation for its own identities (`ToolchainIdentity`,
`LogicalOutputIdentity`) rather than re-implementing hashing, keeping exactly
one hashing implementation in the repository (§3). No other canonical Source
text conflicts with this resolution; it is recorded here as the RSP-4 task's
own "report rather than silently resolve" discipline requires. CORR1 (§23)
did not revisit or change this ownership boundary.

## 23. CORR1 -- derived identity semantics review and targeted correction

A narrow independent-review correction pass ("RSP-4 CORR1 -- derived
identity semantics review and targeted correction") examined whether RSP-4's
derived identities kept faith with its own "derived identity, never a
repurposed record ID" discipline (§2). It found two places where that
discipline had been violated, and one cache-collision safety gap, corrected
all three, and left everything else unchanged -- including
`content-selection.ts`, `output-identity.ts`, and
`asset-translation-plan.ts`'s own code, none of which needed a change.

**Four-way evidence taxonomy.** This is the distinction the review made
explicit, and every RSP-4 identity module's own doc comment now states in
these terms:

- **Opaque record IDs** -- caller/resolve-assigned pointers
  (`SourceResourceId` incl. `rootResourceId`, `SourceGraphId`,
  `SourceAssetId`, `RecipeId`, `RecipeOperationId`) with no guaranteed
  stability across independent resolves of identical content. Never
  identity.
- **Semantic graph-relationship/relationship identifiers** -- a value that
  genuinely IS part of a resolved graph's or recipe's structure (a
  non-root resource's own `referencePath`; the derived
  `SourceGraphHash`/`ContentSelectionIdentity` as consumed by `RecipeHash`).
  Identity.
- **Physical path evidence** -- a value that only records WHERE something
  was found/opened, with nothing inside the governed structure referencing
  it the way a relationship identifier does (the root resource's own
  `referencePath`; `SourceAssetRecord.relativePath`). Never identity.
- **Derived hashes** -- values computed from current resolved
  content/structure (`contentHash`, `SourceGraphHash`, `RecipeHash`,
  `ToolchainIdentity`, `LogicalOutputIdentity`). The actual identity
  values every other RSP-4 module ultimately consumes.

**The five questions this pass asked, and its findings:**

1. *Are `sourceResourceId`/`rootResourceId` opaque record IDs or semantic
   relationship identifiers?* Opaque record IDs, per
   `project-domain/src/source-record.ts`'s own doc comment ("opaque,
   externally assigned identifiers ... this module stores source
   identity/resolution data, it does not compute it"). Before CORR1,
   `SourceGraphHash`'s material included both `sourceResourceId` values and
   `rootResourceId` -- a violation, corrected (Rule A, §4).
2. *Is `referencePath` a physical location or a relationship URI?* Both,
   depending on which entry: the root's own `referencePath` is physical
   path evidence (nothing inside the graph references the root); a
   non-root entry's `referencePath` is a genuine graph-internal
   relationship. Before CORR1, the root's own `referencePath` participated
   in the material alongside every non-root entry's -- a partial
   violation, corrected (only the root's own value is now withheld;
   non-root `referencePath` continues to participate, since it always was,
   correctly, a relationship identifier -- CORR1 did not weaken this).
3. *Did `RecipeHash` change when `SourceGraphHash`/`ContentSelectionIdentity`/
   `assetClass` changed?* Before CORR1: no for the first two -- `RecipeHash`
   was bound only to the opaque `sourceId`/`sourceGraphId` pointers, which
   do not change when the pointed-to content changes -- a violation,
   corrected (Rule B, §7). For `assetClass`: it was never wired in, and
   this pass confirmed it structurally CANNOT be, given `resolveRecipe`'s
   current inputs (`Recipe` + `SourceResourceGraph`, no
   `SourceAssetRecord`) -- documented as the correct current result rather
   than silently assumed or worked around.
4. *Did `ToolchainIdentity` include determinism class and all materially
   relevant capability/algorithm versions?* Yes for every admitted
   capability (name + `implementationVersion` + `determinismClass`,
   already correct pre-CORR1) -- no gap found here beyond finding 5.
5. *Could a materially different planner-inserted repair reuse an
   incompatible `LogicalOutputIdentity`?* Yes -- `TechnicalRepairRegistry`
   is planner/toolchain-level policy exactly like `CapabilityManifest` is,
   but was not part of `ToolchainIdentity`'s material, so two planning runs
   with identical engine/normalization/capability material but different
   repair-insertion rules (e.g. one admits a `"tangents" ->
   "RegenerateTangents"` rule, another does not, or maps the same tag to a
   different repair operation) produced the SAME `ToolchainIdentity` --
   and therefore the same `LogicalOutputIdentity` -- despite planning
   different `AssetTranslationPlan.steps`. A cache keyed by
   `LogicalOutputIdentity` must never produce that collision; corrected
   (Rule C, §10/§16) by folding `technicalRepairs` into `ToolchainIdentity`
   rather than inventing a second cache-key framework.

**Corrections applied** (exactly these three production files; nothing
else needed a code change -- the `LogicalOutputIdentity`/`AssetTranslationPlan`
fix propagates automatically through the existing
`LogicalOutputIdentity = SourceGraphHash + ContentSelectionIdentity +
RecipeHash + ToolchainIdentity [+ outputFormatEncodingIdentity]` formula
once `RecipeHash` and `ToolchainIdentity` were each corrected at their own
source):

- `source-graph-identity.ts` -- removed `sourceResourceId`/`rootResourceId`
  and the root's own `referencePath` from `SourceGraphHash` material;
  format tag bumped `rsp4.sourceGraphHash.v1` -> `v2` (§3/§4).
- `recipe-identity.ts` (plus its only caller, `resolved-recipe.ts`) --
  `computeRecipeHash` gained two required parameters (`sourceGraphHash`,
  `contentSelectionIdentity`) and no longer reads
  `recipe.sourceId`/`recipe.sourceGraphId`; format tag bumped
  `rsp4.recipeHash.v1` -> `v2` (§3/§7).
- `toolchain-identity.ts` -- `ToolchainManifest.technicalRepairs` (a
  required field) added and folded into `ToolchainIdentity` material;
  format tag bumped `rsp4.toolchainIdentity.v1` -> `v2` (§3/§10/§16).

No RSP-3 persisted schema field was added or changed (§19 stands
unmodified from before CORR1); no third-party dependency was added; no
frozen source under `governance/frozen/` was touched; RSP-5 was not
implemented; dependency verification was not weakened. Behavior this pass
found already correct -- `ContentSelectionIdentity`'s own material,
`output-identity.ts`'s exit-equation code, `asset-translation-plan.ts`'s
planning logic, the non-root `referencePath` participation in
`SourceGraphHash`, and every capability-material field already in
`ToolchainIdentity` -- was preserved exactly as-is; only this document's own
description of some of that behavior was sharpened, not the behavior
itself.

**Test coverage added.** `translation-core/src/translation-core.test.ts`
grew from 27 to 34 tests: 3 new `SourceGraphHash` tests (opaque
`sourceResourceId`/`rootResourceId` values differing -> same hash; a
physical relocation of only the root's own `referencePath` -> same hash; a
non-root resource's `referencePath` changing -> different hash), 3 new
`RecipeHash` tests (different `SourceGraphHash` -> different `RecipeHash`;
different `ContentSelectionIdentity` -> different `RecipeHash`; `assetClass`
non-participation, asserted structurally), 1 new `resolveRecipe` test
(re-resolving the same canonical recipe after the tracked source's content
changed produces a different `recipeHash`), plus the pre-existing
`RecipeId`-independence test extended to also vary `RecipeOperationId`.
`processing-ir/src/processing-ir.test.ts` grew from 17 to 19 tests: 1 new
`ToolchainIdentity` test (a materially different, or an explicitly empty,
`technicalRepairs` registry changes the identity) and 1 new
`LogicalOutputIdentity` test (an incompatible repair/planner
`technicalRepairs` identity cannot reuse the same output/cache identity,
holding `sourceGraphHash`/`contentSelectionIdentity`/`recipeHash` fixed).
