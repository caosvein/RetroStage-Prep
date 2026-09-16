# RSP-3 -- Prep Canonical Data Foundation

Records the canonical data model introduced by RSP-3: `packages/project-domain`
(`@retrostage-prep/project-domain`) and the 11 new ID domains added to
`packages/contracts`. This is a headless, data-only foundation -- no
execution, hashing, or translation logic (RSP-4+) is implemented here.

## 1. Package ownership

`packages/project-domain` owns the canonical `PrepProject` aggregate and its
seven root entity kinds. `packages/contracts` owns the ID domains, schema
versioning, and the shared `Diagnostic`/`DiagnosticSeverity` primitives that
`project-domain` builds on -- consistent with `contracts`'s existing RSP-1C
ownership boundary. No new package (`provenance`, `processing-ir`, etc.) was
created; both are explicitly out of RSP-3's scope (see §7, §8 below).

## 2. Canonical ID domains (packages/contracts/src/ids.ts)

Eleven branded string ID types: `PrepProjectId`, `SourceAssetId`,
`SourceResourceId`, `SourceGraphId`, `RecipeId`, `RecipeOperationId`,
`VariantId`, `ProvenanceId`, `OutputId`, `DiagnosticId`, `ProfileId`. Each is
caller-supplied and structurally validated (non-empty, no leading/trailing
whitespace) rather than auto-generated via UUID -- `ProfileId` in particular
must accept stable, human-authored, dotted identifiers such as
`rsp.aesthetic.brutalist-psx-raw`, so RSP-3 does not freeze UUID as the
universal ID format.

## 3. PrepProject root shape

`PrepProject` has seven root collections, each canonically sorted by its
entity's own ID at construction time (a set of entities, not a meaningfully
ordered sequence): `sourceAssets`, `sourceGraphs`, `recipes`, `variants`,
`diagnostics`, `provenanceRecords`, `outputs`. `prepProjectId`, `schemaVersion`
(`PREP_PROJECT_SCHEMA_VERSION`, currently `1.0.0`), and `name` complete the
aggregate.

## 4. Source records and the RSP-3/RSP-4 identity boundary

`SourceAssetRecord` (a discovered source container) and `SourceResourceGraph`/
`ResolvedResourceEntry` (its resolved resource graph) store source identity
and resolution data; they do not compute it. `SourceAssetId`, `SourceGraphId`,
`SourceResourceId`, and any `contentHash` evidence are opaque, caller-supplied
canonical record identifiers as far as this package is concerned -- they are
NOT the derived content/identity hashes that RSP-4 (`processing-ir`) and
later milestones will compute (a resource graph's identity hash, a file's
content hash used for change detection, etc.). RSP-3 stores whatever opaque
string a caller supplies for these fields and never derives, recomputes, or
interprets one itself.

`SourceResourceGraph.rootResourceId: SourceResourceId` (RSP-3-CORR1 finding
A) identifies the graph's root as one of its own `resources[]` entries, not a
bare `SourceAssetId` floating outside the graph: `createSourceResourceGraph`
validates at construction time that `rootResourceId` corresponds to an actual
entry in `resources`. This reflects that a resolved graph's root is itself a
resolved resource (with its own `state`/`contentHash`/`diagnosticIds`), not
merely a pointer back to the unresolved source container.

`assetClass` is an open, non-empty-string taxonomy, not a closed enum: the
supported asset classes are expected to grow. `relativePath`/`referencePath`
and `discoveredAt` are evidence fields for diagnostics/authoring UX, never
identity -- path alone is never sufficient to establish source sameness.
`ResolvedResourceEntry.state` (`RESOLVED` | `MISSING` | `BLOCKED`) requires
`contentHash` iff `RESOLVED`, and forbids it otherwise. `ResolvedResourceEntry.
diagnosticIds` is canonically sorted at construction (RSP-3-CORR1 finding E;
see §10).

## 5. Recipe model

`Recipe` binds to both `sourceId: SourceAssetId` and `sourceGraphId:
SourceGraphId` (RSP-3-CORR1 finding B, corrected by RSP-3-CORR2; grounded in
canonical Source 10 §5/§9: the candidate Recipe JSON literally carries a
source binding, and §9 lists "source" and "recipe" as two independent facts
a Variant binds), pairs a `ProfileComposition` (`aestheticProfileRef`
required, `hardwareConstraintRef` optional, `genrePolicyRefs` a
canonically-sorted set), and carries an ordered `operations:
RecipeOperation[]` list. CORR1 stored only `sourceGraphId`, reasoning that
the concrete source asset was always derivable via the graph's root resource
entry (§4); CORR2 corrected this, since the original RSP-3 implementation
task required an explicit source-container binding as well, and
`sourceGraphId` alone loses that identity whenever a graph's root resource
has not resolved a `sourceAssetId` (or resolves a different one over time).
`sourceId` and `sourceGraphId` are two independent, caller-supplied, opaque
canonical references -- neither is derived from the other. `createRecipe`/
`isRecipe` require both; `createPrepProject` checks each references an
existing `PrepProject` entry (`sourceAssets`/`sourceGraphs` respectively) and
additionally that `sourceId` matches `sourceGraphId`'s own root resource's
resolved `sourceAssetId` (§12) -- two individually-valid but contradictory
references fail closed rather than being silently repaired.
`RecipeOperation.operationType` is an open taxonomy (like `assetClass`);
`parameters` is a `JsonValue` this package stores but does not interpret.
`Recipe.operations` order is the *authored* order and is preserved exactly,
never re-sorted -- unlike the set-like root collections, operation order is
semantically meaningful (it is the sequence intended to run), so there is
deliberately no separate explicit "order" field.

## 6. Variant model -- deliberately minimal

`Variant` is `{ variantId, sourceId, sourceGraphId, recipeId, outputId? }`
(RSP-3-CORR2 added `sourceId: SourceAssetId`, retaining `sourceGraphId` from
RSP-3/CORR1) and intentionally carries no diagnostic-id or evidence arrays of
its own: diagnostics about a variant are `ProjectDiagnostic` records whose
`scope` references the `variantId`, and execution evidence belongs to
`PreparedOutputManifest` once an output exists. Duplicating either onto
`Variant` would create a second source of truth for the same facts.
Canonical Source 10 defines a Variant as binding source + recipe + output
state, and the original RSP-3 implementation task required that source
binding explicitly, not only indirectly via `recipeId`/`sourceGraphId`.
`Variant.sourceGraphId` references a `SourceGraphId` (not only a
`SourceAssetId`): every preparable source, even one with no external
dependencies, is represented as a `SourceResourceGraph` (possibly with an
empty `resources` array), giving `Variant` one consistent graph reference
kind alongside its explicit source-container reference.

`Variant` and its bound `Recipe` (via `recipeId`) each carry their own
`sourceId` and `sourceGraphId`; RSP-3-CORR1 finding C (extended by
RSP-3-CORR2) requires both pairs to agree.
`checkPrepProjectReferentialIntegrity` flags a variant whose `sourceId` or
`sourceGraphId` differs from its recipe's corresponding field even though
both individually reference real, existing entries -- a recipe resolved
against one source (or source graph) cannot be bound, through a variant, to
a different one.

## 7. Diagnostics

`ProjectDiagnostic` wraps the shared `Diagnostic` (severity/code/message from
`contracts`) with a `diagnosticId`, an open `category` taxonomy, a `scope`
(optional references into any of `sourceAssetId`/`sourceGraphId`/`recipeId`/
`variantId`/`outputId`), optional `detail`/`suggestedAction`, and an
independent `isBlocking: boolean`. `isBlocking` is a plain boolean rather than
a fourth `DiagnosticSeverity` value: `DiagnosticSeverity` is an existing,
frozen `contracts` primitive that RSP-3 must not redefine, and "blocking" is
an orthogonal axis to severity (e.g. an escalated warning, or a recoverable
error).

## 8. Provenance boundary (RSP-16 deferred)

`ProvenanceRecord` is a thin reference only: `{ provenanceId, subjectRef,
evidenceRefs }`, where `subjectRef` discriminates `SOURCE_ASSET` /
`SOURCE_GRAPH` / `OUTPUT` / `PROJECT` and `evidenceRefs` are opaque strings
this package does not interpret. Rich provenance content (what happened,
when, with which tool/engine versions, under whose authority) belongs to a
future `provenance` package (RSP-16 scope per Source 03's package ownership
map); RSP-3 does not create that package or model its content.

## 9. Prepared output manifest

`PreparedOutputManifest` records preparation results: `files:
OutputManifestFileEntry[]` (canonically sorted by `path`, each `{ path,
contentHash }`), plus evidence fields (`sourceGraphHash`, `recipeHash`,
`toolchainIdentity`, `metrics: JsonValue`, `validationResult`, `generatedAt`)
and `diagnosticIds` (also canonically sorted -- RSP-3-CORR1 finding E; see
§10). All hash values are opaque strings supplied by RSP-4+; this package
only stores and round-trips them. `validationResult` (`PASS` | `FAIL` |
`UNKNOWN`) is a small, closed, stable three-value outcome -- unlike the open
taxonomies elsewhere, this concept is not expected to grow new cases.

## 10. Deterministic serialization

`canonicalStringify` (`json-value.ts`) is a small, hand-written,
dependency-free canonical JSON serializer: object keys are sorted with a
plain ordinal sort (never locale-aware or insertion-order-dependent); array
element order is preserved exactly; `undefined`, functions, symbols, and
non-finite numbers are rejected with `TypeError` rather than silently
dropped or coerced. `isJsonValue`/`canonicalStringify` also reject any
runtime object whose prototype is not `Object.prototype` or `null`
(RSP-3-CORR1 finding D): `Date`, `Map`, `Set`, `RegExp`, and custom class
instances previously passed vacuously (their enumerable-own-property view
often serialized as `{}`), silently discarding the real value -- only plain
data objects and arrays are JSON-safe here.

Combined with each root collection's canonical ID-based sort (§3) and each
set-like nested collection's own sort (`SourceResourceGraph.resources` by
`sourceResourceId`, `ResolvedResourceEntry.diagnosticIds` and
`PreparedOutputManifest.diagnosticIds` (RSP-3-CORR1 finding E),
`ProfileComposition.genrePolicyRefs` and `ProvenanceRecord.evidenceRefs`
alphabetically, `PreparedOutputManifest.files` by `path`), two `PrepProject`
values built from the same logical data -- regardless of construction-input
field/array ordering -- serialize to a byte-identical string. Verified
directly by test (`project-domain.test.ts`, "serializePrepProject is
deterministic across different construction-input orderings").

## 11. Schema versioning

`PREP_PROJECT_SCHEMA_VERSION = createSchemaVersion(1, 0, 0)`, reusing
`contracts`'s existing `SchemaVersion` primitive rather than redefining
versioning. `parsePrepProject` requires an EXACT match (major.minor.patch all
equal) against `PREP_PROJECT_SCHEMA_VERSION`; RSP-3 does not define a schema
migration or compatibility-range policy. That is intentionally deferred to
whichever future milestone needs it.

## 12. Referential integrity

`checkPrepProjectReferentialIntegrity` (exported standalone, also invoked by
`createPrepProject`) checks: per-collection ID uniqueness; every
`ResolvedResourceEntry.sourceAssetId`/`diagnosticIds` reference (a graph's
`rootResourceId` is instead validated at construction time in
`createSourceResourceGraph`/`isSourceResourceGraph`, §4); every `Recipe.
sourceId`/`sourceGraphId` reference (RSP-3-CORR1 finding B, corrected by
RSP-3-CORR2), plus that `Recipe.sourceId` matches `sourceGraphId`'s own root
resource's resolved `sourceAssetId` (RSP-3-CORR2, §5); every `Variant.
sourceId`/`sourceGraphId`/`recipeId`/`outputId` reference, plus
cross-consistency between a variant's own `sourceId`/`sourceGraphId` and its
bound recipe's corresponding fields (RSP-3-CORR1 finding C, extended by
RSP-3-CORR2, §6); every `ProjectDiagnostic.scope` reference; every
`ProvenanceRecord.subjectRef` reference; every `PreparedOutputManifest.
sourceGraphId`/`recipeId`/`diagnosticIds` reference. `createPrepProject`
throws `TypeError` listing every violation found (not just the first) if any
check fails. `ProfileId` references (`ProfileComposition.aestheticProfileRef`
etc.) are deliberately NOT checked: profiles are not part of `PrepProject`'s
own canonical data (owned by a separate, later milestone), so there is
nothing in-project to validate them against.

## 13. Deliberate RSP-3 scope narrowing

The following Source-10-adjacent constructs are deliberately NOT part of
RSP-3's minimal canonical model, and are left for whichever later milestone
needs them: `sourceContentGraphs` as a separate top-level construct (folded
into `SourceResourceGraph`/`ResolvedResourceEntry` instead); project-level
`projectSettings`; `TextureMaskDescriptor` and other asset-class-specific
descriptor shapes (asset-class-specific data belongs inside
`RecipeOperation.parameters`/future asset-specific packages, not in the
cross-cutting canonical aggregate); the Motion Set / Retarget sub-model
(animation-specific canonical structure is out of RSP-3's minimal scope
entirely).

## 14. Zero-third-party-dependency decision

`packages/project-domain` adds exactly one dependency: a workspace dependency
on `@retrostage-prep/contracts` (`workspace:*`). No new third-party package
was introduced (canonical serialization is hand-written, see §10) --
consistent with RSP-2D/2E/2F precedent and the RSP-3 task's explicit
instruction.

## 15. Validation evidence (RSP-3-CORR1: real native validation)

RSP-3's original implementation could only run non-authoritative
`node --test` (no `pnpm` binary on `PATH`, and `tsc` appeared unreachable).
RSP-3-CORR1 found that `npx` CAN reach the package registry from this
environment even without a `pnpm`/`tsc` binary directly on `PATH`, which
unlocked real native validation:

- `npx --yes pnpm@12.3.4 install` (matching the pinned `packageManager` in
  the root `package.json`) -- real install, real `pnpm-lock.yaml` update
  (§16).
- `tsc -p <project>/tsconfig.json --noEmit`, run per package/app exactly as
  `pnpm run typecheck` invokes them -- EXIT 0 across `tsconfig.tools.json`,
  `apps/desktop/tsconfig.main.json`, `apps/desktop/tsconfig.renderer.json`,
  `packages/contracts`, `packages/processing-jobs`,
  `packages/asset-semantics`, `packages/workspace-storage`,
  `packages/project-domain`.
- `eslint tools apps/desktop/src packages/*/src eslint.config.mjs
  --max-warnings=0` (the exact `pnpm run lint` command) -- real, type-aware
  lint: EXIT 0.
- `node --test <the exact file list `pnpm run test` uses>` -- real run:
  301/301 pass (up from the pre-RSP-3 255; `project-domain` and the updated
  `contracts` ID tests fully included, with no shim needed now that `pnpm
  install` wired the real workspace link).
- `tsc -p <project>/tsconfig.json` (real build, not `--noEmit`) for every
  project in `pnpm run build`'s chain, plus `pnpm --filter
  @retrostage-prep/desktop run build:renderer` (vite) -- all EXIT 0.
- `node tools/governance/verify-frozen-sources.ts` -- PASS, V9 aggregate
  digest unchanged, confirming no frozen-source modification.
- `node tools/governance/verify-dependency-baseline.ts` -- manifest and
  lockfile-digest checks both PASS silently; two `FAIL
  [UNREVIEWED_NATIVE_COMPONENT_FS]` findings remain, for
  `@rolldown/binding-linux-x64-gnu` and `lightningcss-linux-x64-gnu`. These
  are a sandbox/platform artifact, not an RSP-3 defect: this validation ran
  `pnpm install` on a Linux sandbox, which pulls in Linux-native optional
  dependencies that this repository's native-component baseline was never
  meant to admit (the baseline's admitted native evidence is win32-x64, the
  real target platform). Per this verifier's own embedded instruction ("STOP
  and report before accepting"), this is reported rather than silently
  worked around; `verify-dependency-baseline.ts`'s logic and the baseline
  content were NOT altered to suppress it. Re-running `pnpm install` and
  this verifier on the real Windows machine is required to confirm a clean
  result there.

Real `tsc`/`eslint` surfaced several genuine defects invisible to the prior
non-authoritative validation -- a stale `packages/contracts/dist/` build, a
handful of `exactOptionalPropertyTypes`/`noUncheckedIndexedAccess` and
type-aware-lint violations, and a test-fixture gap where two diagnostic IDs
were referenced but never registered as real `ProjectDiagnostic` entries --
all fixed as narrow, targeted corrections without weakening any
type-checking, lint, or test-coverage setting.

## 16. Lockfile / workspace impact -- resolved (RSP-3-CORR1)

A real `pnpm install` regenerated `pnpm-lock.yaml`: a clean, minimal 12-line
diff adding the new `packages/project-domain` importer (depending on
`@retrostage-prep/contracts` via `workspace:*`) plus three previously-missing
empty importer entries (`packages/asset-semantics`,
`packages/processing-jobs`, `packages/workspace-storage`) that the lockfile
had not recorded even before RSP-3. `pnpm-workspace.yaml` is unchanged; no
unrelated third-party dependency version churn was observed.
`dependency-baseline.json`'s `lockfile.sha256` has been recomputed (using the
same algorithm `verify-dependency-baseline.ts` uses) and updated to match the
new lockfile, so the lockfile-digest check now passes; the two
native-component findings described in §15 are the only remaining
`verify:dependency-baseline` output, and are a sandbox artifact requiring
Windows re-verification, not a lockfile-content problem.

## 17. RSP-4+ functionality deliberately not implemented

No hashing/identity-computation algorithms (source-graph identity, content
hashing, recipe hashing); no `AssetTranslationPlan` or any execution/
translation logic; no RetroStage runtime import/handoff logic; no Babylon/
React/Electron/native object of any kind entering canonical data; no schema
migration/compatibility-range logic beyond exact-match; no `provenance`
package or its rich content model (§8); no profile authoring/validation
package or ProfileId format policy beyond "non-empty, no surrounding
whitespace" (§2).
