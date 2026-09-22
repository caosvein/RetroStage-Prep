# RSP-5: `intake` / `inspection` / `preview-babylon` — Package Boundaries, API Surface, and Dependency-Direction Design

Status: design complete, confirmed acyclic. This document is the task #48
artifact; it precedes and governs the actual implementation in tasks
#49-#54. It assumes the seven admitted dependencies recorded in
`docs/dependency-admission/RSP-5_GLTF_INTAKE_DEPENDENCY_ADMISSION.md`
(including both required mitigations for `@babylonjs/loaders`'s CDN-fetch
behavior) and the complete current package surface recorded during task #46's
required reading.

## 0. Implementation status (RSP-5 Headless Core Checkpoint B, added 2026-09-18)

This section is a factual status update layered on top of the original
design below; the original design text is left intact as a historical
record of intent and is not itself authoritative about what actually
shipped.

**Implemented and validated** (`packages/intake`: typecheck/lint/test/build
all passing, 54/54 tests; `packages/inspection`: typecheck/lint/test/build
all passing):

- `packages/inspection` -- fully implemented per §2's shape: `InspectionResult`
  (18 fields), `createInspectionResult` (deep-freezing, per-array
  `isInspectionXEntry` structural validation), `InspectionStructuralLocator`
  (`{kind, sourceGraphHash, locator, value}`, `locator` matching
  `/^\d+(\.\d+)*$/` -- structural position only, never name/path/order;
  CORR1-B renamed this from the original, misleading `InspectionContentId`
  -- see §0.1 below),
  `ConfidenceTagged<T>` over the `EVIDENCE_CONFIDENCES` order
  (`DECLARED_ONLY` < `HEADER_DERIVED` < `VALIDATED` < `UNKNOWN_OR_UNSAFE`),
  `InspectionResourceBudgetEstimate`, `InspectionPreservationCoverage`
  (all 15 `asset-semantics` preservation features required present), and
  `InspectionDiagnostic` (source-tagged `PREFLIGHT` / `VALIDATOR` /
  `GLTF_TRANSFORM` / `RESOURCE_GRAPH`). `INSPECTION_CONTRACT_VERSION =
  "inspection-v2"`.
- `packages/intake`'s headless pipeline -- implemented through:
  `preflightSource` (bounded preflight, `file-type` magic-byte evidence),
  `resolveGltfResourceGraph` / `buildTrivialResourceGraph` (relative-local-only
  containment, independently implemented from `apps/desktop`'s analogous
  check exactly as designed below; also now captures resolved bytes per
  declared URI and enforces a 256 MiB `DEFAULT_RESOLVED_RESOURCE_BYTES_BUDGET`,
  checked via `fs.stat` before any read -- a budget the original design did
  not yet anticipate needing, added when worker-job payload construction
  turned out to require real resolved bytes), `classifySourceExtensions`
  (every currently-declared extension is `UNSUPPORTED_BLOCKING` -- zero
  decoders admitted, as designed), `startGltfValidatorJob` and
  `startGltfTransformJob` (both run as `processing-jobs` worker jobs,
  sequentially on one shared `ProcessingJobRunner` -- never concurrently,
  matching the runner's single-active-job constraint and the RSP-2D
  at-most-one-live-worker boundary), `assembleInspectionResult` (pure,
  synchronous; degrades honestly rather than fabricating data when
  glTF-Transform evidence is absent), and `startIntakeInspectionCandidate`
  (the actual end-to-end orchestration entrypoint -- not named in the
  original design below; added during implementation as the natural home
  for "preflight, then validator, then glTF-Transform, then assemble"
  sequencing. Returns `IntakeInspectionCandidateOutcome` = `INSPECTED` /
  `BLOCKED_PREFLIGHT` / `CANCELLED`).

**CORR1-B correction (2026-09-18) -- this replaces the "one deliberate
deviation" this section originally recorded here.** The paragraph
originally here claimed the implementation deliberately diverged from §3
point 6 ("Content identity") by using `packages/inspection`'s own locator
scheme instead of `translation-core`'s `LogicalContentSelector`/
`computeContentSelectionIdentity` for per-entity (mesh/material/texture/
...) logical content identity, and defended that as a considered,
better-fit design choice. That claim was itself incorrect, not merely a
disclosed trade-off: RSP-5 prompt §7 requires reusing RSP-4's own
selection-identity authority, and an independently-computed, same-purpose
per-entity identity is a second hash framework even when (as here) it
never touches `SourceGraphHash`'s own hashing algorithm. CORR1-B corrected
this rather than re-justifying it:

- `packages/inspection`'s locator scheme was renamed from the original,
  misleading `InspectionContentId` to `InspectionStructuralLocator`, and
  its own doc comment (`packages/inspection/src/content-identity.ts`) now
  states plainly what it is and, explicitly, what it is **not**: not
  RSP-4's `ContentSelectionIdentity`, not a content-addressed hash, not
  stable across a structurally different graph revision on its own. It
  remains exactly what §19 anticipates as a *structural locator* --
  `${kind}:${sourceGraphHash}:${locator}` -- useful for one
  already-assembled `InspectionResult`'s own entries to reference each
  other, never presented or relied upon as selection identity.
- A new module, `packages/intake/src/content-selection-identity.ts`, is
  the actual composition boundary RSP-5 prompt §7 calls for ("preferably
  `packages/intake`" -- the acyclic package that already depends on both
  `packages/inspection` and `translation-core`, unlike `packages/inspection`
  itself, which must stay parser/Node/`translation-core`-free). For every
  `InspectionStructuralLocator` a result carries, it builds a real RSP-4
  `LogicalContentSelector` (`kind: "ITEM"`, `contentClass` = the
  locator's own `kind`, `contentId` = the locator's own bare `locator`
  string) and calls `translation-core`'s `computeContentSelectionIdentity`
  against the result's `SourceGraphHash` -- the single, genuine RSP-4
  identity authority, never re-derived.
- No second hash framework exists anywhere in this pipeline:
  `computeSourceGraphHash` (container-level) and
  `computeContentSelectionIdentity` (per-entity) are both called only
  through `translation-core`'s own exports; `packages/inspection`'s
  locator is plain structural material (kind + locator), never an
  identity computation of its own.

§3 point 6 below, and §5's dependency graph, already listed `intake` as
depending on `translation-core` -- this correction changes which module
inside `intake` actually calls it, not the package-level dependency
direction; no update to §5's graph is needed.

**Not started, correctly out of this checkpoint's scope**:
`packages/preview-babylon` (no manifest/tsconfig/source exists yet), the
`@babylonjs/loaders` CDN-fetch mitigations §4 below describes (moot until
that package exists), and Electron main/preload/renderer wiring of
`packages/intake` into `apps/desktop`. Correspondingly, of §6's checklist
below, the `intake`/`inspection` entries are now in place; the
`preview-babylon` and `apps/desktop` wiring entries are not, by design --
see §6's own updated status.

**Update (RSP-5 step 3, 2026-09-20):** `packages/preview-babylon` now
exists (manifest/tsconfig/source), but only the decoder-admission portion
of its indicative API (§4 below) is implemented: `initializePreviewDecoderPolicy()`,
proven against the real installed `@babylonjs/core`/`@babylonjs/loaders`/
`babylonjs-gltf2interface` `9.26.2` defaults by `decoder-policy.test.ts`.
`createPreviewScene`, `loadSourceForPreview`, and `PreviewLoadResult`
remain not implemented -- deferred to later RSP-5 steps, per
`docs/dependency-admission/RSP-5_GLTF_INTAKE_DEPENDENCY_ADMISSION.md`'s
CORR2 addendum (§10). That addendum also corrects this checkpoint's
earlier assumption that no native/WASM binary would accompany the
Babylon.js trio: `@babylonjs/core` bundles six `.wasm` static assets,
provably unused by any code path this package or `intake` executes,
recorded `reviewStatus: "flagged"` pending an explicit owner admission
decision (not yet made). Electron main/preload/renderer wiring remains
not started, except that `apps/desktop`'s main process now depends on
`@retrostage-prep/intake` for a different, already-implemented reason:
`apps/desktop/src/main/heavy-job-coordinator.ts` (RSP-5 step 2, the
host-responsiveness/resource-control gate) calls `intake`'s
`startIntakeInspectionCandidate()` as the real heavy job it admits,
queues, and bounds. `preview-babylon`'s own renderer-process wiring into
`apps/desktop` is unaffected and still not started.


### 0.1 CORR1 corrections (RSP-5 Headless Checkpoint CORR1, 2026-09-18)

A full reconciliation-and-correction pass (`RSP-5_FULL_RECONCILIATION_AND_
CORR1_PROMPT.md`) audited this checkpoint's actual shipped behavior against
RSP-5 prompt Part I in full and against this design document, found and
corrected six items (CORR1-A through CORR1-F; this subsection, and the
correction folded into the "one deliberate deviation" paragraph above, are
CORR1-F's own documentation-correction step), and added regression-test
coverage tying each corrected behavior to an exact test. This subsection
records what changed; it does not re-narrate requirements already
correctly described elsewhere in this document.

**CORR1-A -- unsafe references are a hard, candidate-level stop, checked
before either worker job runs.** `startIntakeInspectionCandidate` checks
`resolveGltfResourceGraph`'s `unsafeReferences` immediately after
resource-graph resolution and, if any is present, returns
`BLOCKED_UNSAFE_REFERENCE` without ever constructing the validator or
glTF-Transform `ProcessingJobRunner` job for that candidate. A hostile
declared reference (path traversal, an absolute/drive-relative/UNC path, an
unsupported URI scheme, malformed percent-encoding, a NUL/control
character, or a symlink/junction containment escape) is never merely
recorded as diagnostic evidence inside an otherwise-`INSPECTED` result. A
merely missing resource, or an ordinary `RESOURCE_BUDGET`/
`MALFORMED_RESOURCE` block, is not an unsafe reference and does not trigger
this stop.

**CORR1-C -- extension capability policy is feature-granular, not a
blanket allow/deny.** `packages/intake/src/extension-gate.ts` implements
one explicit, deterministic table (`classifySourceExtensions`):

- `SUPPORTED` (`INSPECTION_SUPPORTED_EXTENSION_NAMES`): exactly three
  standard extensions -- `KHR_lights_punctual`, `KHR_materials_unlit`,
  `KHR_materials_pbrSpecularGlossiness` -- inspection-safe, read-only,
  zero-decoder. `gltf-transform-worker.ts` registers exactly these same
  three `@gltf-transform/extensions` classes (`KHRLightsPunctual`,
  `KHRMaterialsUnlit`, `KHRMaterialsPBRSpecularGlossiness`) via
  `io.registerExtensions([...])` -- a hand-kept invariant between the two
  lists, documented at both call sites, with an integration test proving
  the two agree for `KHR_lights_punctual`.
- `PRESERVE_OPAQUE` / `EXPLICIT_DROP_ALLOWED`: not used by this pass.
  `KHR_texture_transform` was specifically investigated (it structurally
  could be read without a codec) and stays `UNSUPPORTED_BLOCKING` this pass
  because surfacing it as evidence would require the pre-existing,
  separately-tracked `InspectionResult.textures`/`.images`
  index-correspondence gap, out of CORR1's scope.
- `UNSUPPORTED_BLOCKING` (fail-safe default): every other declared
  extension, explicitly including the three decoder-dependent compressed-
  source features RSP-5 admits no decoder for
  (`KHR_draco_mesh_compression`, `EXT_meshopt_compression`,
  `KHR_texture_basisu`), `KHR_texture_transform`, and every unknown name.
- **Required vs. merely used.** A source declaring an unregistered
  extension in `extensionsRequired` causes glTF-Transform's own reader to
  reject with `Error("Missing required extension, \"<name>\".")`, caught and
  reported as the glTF-Transform job outcome
  `BLOCKED_MISSING_REQUIRED_EXTENSION` -- a job-level failure, translated
  into an `InspectionDiagnostic`. It is NOT a candidate-level hard stop like
  CORR1-A's `BLOCKED_UNSAFE_REFERENCE`: the candidate still reaches
  `INSPECTED` with a degraded result (see `assembleInspectionResult`'s own
  degrade-honestly discipline). A source declaring an unregistered
  extension only in `extensionsUsed` (not required) does not fail at all:
  glTF-Transform silently skips constructing that extension's data and the
  read otherwise succeeds.

**CORR1-D -- bounded failure-containment evidence, with an exact
test-to-requirement mapping.** Beyond the pre-existing `processing-jobs`
timeout/cancellation/crash terminal states (`FAILED` -- including an
unexpected worker crash/exception -- `CANCELLED`, `TIMED_OUT`; RSP-2D),
CORR1-D added the one genuine gap the audit found: individual diagnostic
message length was unbounded.
`INSPECTION_DIAGNOSTIC_MAX_MESSAGE_LENGTH = 4000`
(`packages/inspection/src/diagnostic.ts`) now bounds every
`InspectionDiagnostic.message` `createInspectionDiagnostic` produces -- the
single choke point both `resource-graph.ts`'s raw declared-URI embedding
and `validator-translation.ts`'s raw Khronos-validator message embedding
flow through. Truncation keeps both a prefix AND a suffix around an
explicit `... [truncated, N total characters] ...` marker (never
prefix-only), specifically so a message's own trailing evidence (a
validator pointer like `(at /nodes/0)`, or resource-graph's own trailing
"is blocked: ..." reason clause, written *after* the potentially-huge raw
URI) survives truncation. This composes with the two pre-existing,
already-tested diagnostic-count bounds: `VALIDATOR_WORKER_MAX_INTERNAL_
ISSUES = 2000` (`validator-worker-protocol.ts`, worker-internal, passed as
`maxIssues` to the Khronos validator call itself) and
`DEFAULT_VALIDATOR_DIAGNOSTIC_BUDGET = 200` (`validator-job.ts`, host-side
normalized cap). Cancellation coverage was also strengthened at the test
level to prove genuinely-mid-work cancellation (waiting for the job's own
`{phase: "started"}` progress event before cancelling), not only immediate
pre-start cancellation.

**CORR1-E -- three further material findings from full Part I
reconciliation, beyond the three originally disclosed:**

1. **Coherent snapshot protocol (RSP-5 prompt §11).** The root file was
   read twice across the pipeline (once during preflight admission, once
   again for the full parse) with no consistency check between the two
   reads, and a declared external resource's bytes were read once with no
   check that its own metadata was still what preflight/resource-graph
   resolution had seen -- a genuine TOCTOU gap. `resource-graph.ts` now
   classifies a resource that changed (mtime or size) between its initial
   and a final stat taken immediately after its own read as
   `CHANGED_DURING_INTAKE` (a fourth `BlockedReferenceCategory`);
   `intake-inspection-candidate.ts` performs the equivalent stat-before/
   stat-after check around the root file's own full read
   (`PreflightAdmitted.rootMtimeMs`, threaded from preflight's own
   admission stat). Either condition fails the WHOLE candidate
   `SOURCE_CHANGED_DURING_INTAKE`, with zero validator/glTF-Transform
   worker-job invocation for that candidate -- fail-closed, matching
   CORR1-A's own hard-stop-before-worker-jobs discipline. Deterministically
   tested via two new test-observability hooks
   (`onResourceBytesRead`/`onRootBytesRead`) that land a mutation exactly
   inside the window each check is meant to catch, never a race/sleep.
2. **Extras/unknown-metadata evidence coverage.** `InspectionResult`'s
   `preservationCoverage.extrasMetadata` flag (`hasExtras`) previously only
   reflected `extras` on the document root and on scene-graph nodes. It now
   also reflects `extras` on any mesh or material
   (`document.getRoot().listMeshes()`/`.listMaterials()`, each checked via
   `Object.keys(x.getExtras()).length > 0`) -- the full §18 "extras/unknown
   metadata evidence" surface (distinct from §18's separately-tracked, and
   already-correct, "custom attributes" / `_`-prefixed vertex-attribute
   requirement).
3. **Overflow/near-overflow declared-count safety (RSP-5 prompt §29's
   "Heavy/hostile-ish" matrix) -- confirmed safe, not a divergence.** A
   tiny root declaring a near-overflow accessor `count` (e.g. 900,000,000)
   cannot force an oversized allocation or a crash: `@gltf-transform/core`'s
   own reader derives geometry from real buffer bytes, never trusts a
   declared `count` field. Verified empirically and captured as a permanent
   regression test (`gltf-transform-job.test.ts`) -- this item is evidence
   of previously-untested-but-already-correct behavior, not a behavior
   change.

**Incomplete content never yields a false complete-inspection claim.**
`SOURCE_CHANGED_DURING_INTAKE` (CORR1-E) and `BLOCKED_UNSAFE_REFERENCE`
(CORR1-A) stop the candidate outright rather than producing a falsely-
labeled `INSPECTED` result. Short of those hard stops, a job-level failure
(validator or glTF-Transform `FAILED`/`TIMED_OUT`/`READ_FAILED`/
`BLOCKED_MISSING_REQUIRED_EXTENSION`/`MALFORMED_WORKER_RESULT`) still
reaches `INSPECTED`, but only with a result `assembleInspectionResult`
degrades honestly -- missing evidence is represented as missing (and, per
§2's `InspectionResourceBudgetEstimate` confidence tagging, `"estimated"`
rather than `"measured"`), diagnosed via `InspectionDiagnostic`, never
fabricated as if it had been fully measured.

**Headless Checkpoint boundary unchanged by CORR1.** None of CORR1-A
through CORR1-E touch `packages/preview-babylon`, Electron main/preload/
renderer wiring, or RSP-6-scope translation/execution planning -- all three
remain exactly as scoped out in this section's own "Not started, correctly
out of this checkpoint's scope" paragraph above. No new third-party
dependency, native/WASM binary, or network authority was introduced by any
CORR1 item, and the §5 dependency graph below remains accurate as written.


## 1. Three new packages, three distinct execution contexts

| Package | Runs in | Node APIs? | Babylon? | glTF-Transform/validator? |
|---|---|---|---|---|
| `packages/inspection` | Anywhere (pure TS) | No | No | No (receives already-extracted plain data, never a `Document` instance) |
| `packages/intake` | Electron **main process** (and/or a `processing-jobs` worker thread) | Yes (`node:fs`, etc.) | No | Yes |
| `packages/preview-babylon` | Electron **renderer process** (Vite-bundled) | No | Yes | No |

This tri-way split mirrors Source 03's package-ownership discipline and, more
concretely, Electron's own process boundary: `intake` and `preview-babylon`
**never import each other** and are never bundled into the same process.
Whatever `intake` learns about a source crosses into the renderer only
through the app's own narrow IPC/preload contract (task #54) — a
serializable message shape, never a shared object graph, matching this
repository's already-established "preload currently exposes nothing;
whatever it exposes must be a narrow, typed, deliberately-designed surface"
posture (`apps/desktop/src/main/preload.cts`).

`packages/inspection` is the one package both `intake` (producing) and
`apps/desktop`'s renderer / `preview-babylon` (optionally consuming, for
already-known extension-usage/classification data) can both depend on,
because it is pure data — no Node API, no Babylon, no glTF-Transform,
nothing that would be wrong to bundle into either the main process or a
Vite-bundled renderer.

## 2. `packages/inspection` — normalized inspection data contract

**Purpose:** owns the Prep-specific, normalized shape describing "what we
learned about this glTF/GLB source" — deliberately independent of
glTF-Transform's own `Document` object model or the Khronos validator's raw
JSON report shape, so that neither third-party library's own data model
leaks into the rest of the repository (mirrors how `asset-semantics` already
owns a Prep-specific vocabulary rather than re-exporting glTF's own
`KHR_materials_*` extension names as the canonical vocabulary).

**Dependencies:** `@retrostage-prep/contracts`, `@retrostage-prep/asset-semantics`. Nothing else — no `@gltf-transform/*`, no Babylon, no Node built-ins.

**Indicative API surface** (types + pure functions; concrete field lists to
be finalized during #49-51 implementation, not frozen by this design pass):

- `InspectionResourceSummary` — per-resource-graph-entry (buffer/image) size, declared MIME/extension, and preflight classification (never raw bytes).
- `InspectionSceneSummary` — scene/node/mesh/primitive/material/texture/animation *counts and identities* (never full geometry/pixel data — this is a summary contract, not a scene-graph clone).
- `InspectionExtensionUsage` — every glTF extension name found in the source, each paired with `@retrostage-prep/asset-semantics`'s `classifyExtensionSupport` result (`SUPPORTED` / `PRESERVE_OPAQUE` / `UNSUPPORTED_BLOCKING` / `EXPLICIT_DROP_ALLOWED`) — this is the single field both `intake`'s own gating logic and `preview-babylon`'s defense-in-depth check read from.
- `InspectionPreservationCoverage` — per Source-16 `PreservationFeature`, whether the source actually exercises that feature (e.g. does it have `vertexColors`, `morphTargets`) — reuses `@retrostage-prep/asset-semantics`'s `PreservationFeature` vocabulary, never redefines it.
- `InspectionResourceBudgetEstimate` — versioned, confidence-tagged (`"measured"` vs `"estimated"`) counts/byte-size estimates, so a caller can distinguish "we actually parsed this" from "we guessed from the preflight header alone" — required because RSP-5's own scope explicitly calls for confidence-tagged estimates, not silently-precise-looking numbers for data that was never fully measured.
- `InspectionDiagnostic` — thin wrapper around `contracts`'s `Diagnostic`, for validator/preflight findings (parallels `project-domain`'s `ProjectDiagnostic` pattern, but does not depend on `project-domain` — inspection results are not canonical project data, they are transient evidence).
- `InspectionResult` — the aggregate: resource summary + scene summary + extension usage + preservation coverage + budget estimate + diagnostics, each carrying the `asset-semantics` normalization version (`ASSET_SEMANTICS_NORMALIZATION_VERSION`) it was computed against, so a future change to preservation/extension policy can be detected as staleness rather than silently misread.
- Pure functions: `isInspectionResult`, `createInspectionResult` (structural validation + freezing, matching this codebase's established factory-function convention), and small derivation helpers (e.g. `hasBlockingExtension(result): boolean`) that both `intake` and `preview-babylon` can call without re-deriving the same logic independently in two places.

No `resolveXxx`/`computeXxx` identity-hashing function lives here — deterministic logical-content-ID binding to `SourceGraphHash` (§19 of the RSP-5 prompt) is `intake`'s job, reusing `@retrostage-prep/translation-core`'s existing `computeSourceGraphHash`/`LogicalContentSelector`/`computeContentSelectionIdentity`, never a re-derived hashing scheme.

## 3. `packages/intake` — Node-only GLB/glTF intake, preflight, and inspection execution

**Purpose:** the only package in this trio that touches the filesystem or a
third-party parser. Owns: bounded preflight before any expensive parse, safe
local-only resource-graph resolution, invoking the Khronos validator and
glTF-Transform (both transient/inspection-only, never a canonical-mutation
source per Source 03), producing an `InspectionResult`, and computing
deterministic logical content IDs bound to `SourceGraphHash`.

**Dependencies:** `@retrostage-prep/contracts`, `@retrostage-prep/project-domain`, `@retrostage-prep/translation-core`, `@retrostage-prep/asset-semantics`, `@retrostage-prep/processing-jobs`, `@retrostage-prep/workspace-storage`, `@retrostage-prep/inspection`, plus the four admitted Node-side third-party packages: `file-type`, `gltf-validator`, `@gltf-transform/core`, `@gltf-transform/extensions`.

**Indicative pipeline / API surface:**

1. **Preflight** (`preflightSource(path, budget): PreflightResult`) — file-size cap check, then `file-type` magic-byte sniffing to confirm the bytes actually are `model/gltf-binary` (GLB) or plausibly a `.gltf` JSON, *before* any of the heavier libraries ever see the bytes. A budget violation or signature mismatch is a normal, typed `PreflightResult` outcome, never a thrown exception the caller must guess how to handle (matches `processing-jobs`'s existing "typed terminal outcomes, not thrown errors, for expected failure modes" discipline).
2. **Local resource-graph resolution** (`resolveGltfResourceGraph(gltfJson, baseDir): SourceResourceGraph`) — for a `.gltf` (non-binary) source, its JSON `buffers`/`images` arrays may reference sibling files by relative URI. This function applies a **relative-local-only containment check specific to this call site** — structurally parallel to, but independently implemented from, `apps/desktop/src/main/untrusted-input-policy.ts`'s `checkPathBoundary` (packages cannot depend on `apps/desktop`, and that module governs a different boundary — IPC resource requests from a renderer — not glTF-internal URI resolution during intake). Every absolute path, `file://`/`http(s)://` URI, or any URI that resolves outside the source's own directory via `path.relative()`-based comparison is rejected, matching the same default-deny discipline; this deliberate duplication is documented here and at the call site itself, exactly as `untrusted-input-policy.ts` already documents its own analogous duplication. GLB sources (single binary container, no external URI resolution possible) skip this step entirely — this function only applies to `.gltf` JSON + separate resource files.
3. **Extension gate** (`classifySourceExtensions(gltfJson): InspectionExtensionUsage`) — reads the glTF's own `extensionsUsed`/`extensionsRequired` and classifies each via `asset-semantics`'s `classifyExtensionSupport`. Per the resolved dependency-admission decision, **any source declaring `KHR_draco_mesh_compression`, `EXT_meshopt_compression`, or `KHR_texture_basisu` is rejected at this gate** — its `InspectionResult` records the diagnostic and blocking classification, but the pipeline never proceeds to hand such a source to glTF-Transform's decode path or to `preview-babylon`. This is the primary containment lock recorded in the dependency-admission document.
4. **Validator job** (background, via `processing-jobs`) — `gltf-validator`'s `validateBytes`, run inside a `ProcessingJobRunner`-managed worker (respecting the "at most one physically live worker" invariant already implemented), never on the main thread. Its report is mapped into `InspectionDiagnostic[]`, not passed through as Khronos's own raw JSON shape (matching `inspection`'s "own the normalized contract" principle above).
5. **glTF-Transform inspection** — `@gltf-transform/core`'s `NodeIO` reads the (already-preflighted, already-extension-gated) source **transiently**: its `Document` is read for scene/node/mesh/material/texture/animation counts and preservation-feature coverage, then discarded — `intake` never retains or re-exports a glTF-Transform `Document` instance across its own module boundary (matches Source 03's "transient inspection only, never a canonical-mutation source" scoping for glTF-Transform). `NodeIO` is constructed with **no Draco/meshopt/KTX2 codec registered** (`io.registerDependencies({})` — an explicitly empty registration, not merely an omission left to `@gltf-transform`'s own defaults), so even if step 3's gate were somehow bypassed, decoding a compressed resource would fail rather than silently succeed.
6. **Content identity** — `computeSourceGraphHash`/`createLogicalContentSelector`/`computeContentSelectionIdentity` (all reused from `@retrostage-prep/translation-core`, never re-derived) bind the resolved `SourceResourceGraph` to a deterministic identity, exactly as `translation-core` already does for canonical `Recipe` resolution — `intake` is a second, independent caller of the same shared hashing foundation, not a fork of it.
7. **Result assembly** — `createInspectionResult(...)` (from `packages/inspection`) assembles the final `InspectionResult`, tagged with `ASSET_SEMANTICS_NORMALIZATION_VERSION` and the computed `SourceGraphHash`/`ContentSelectionIdentity`.

## 4. `packages/preview-babylon` — minimal Babylon.js source preview lifecycle

**Purpose:** a bounded, disposable Babylon.js scene lifecycle for previewing
an already-intake-classified-safe GLB/glTF source inside the Electron
renderer. This is explicitly **preview**, not baked output — Source 12's
UI-labeling invariant (baked/preview/suggestion must never be visually
confusable) applies to whatever `apps/desktop` renders around this package's
output, and this package's own API must make that domain unambiguous (no
function in this package ever returns anything resembling a
`PreparedOutputManifest`).

**Dependencies:** `@babylonjs/core`, `@babylonjs/loaders`, `babylonjs-gltf2interface`, `@retrostage-prep/contracts`, `@retrostage-prep/asset-semantics`, `@retrostage-prep/inspection`.

**Indicative API surface:**

- `initializePreviewDecoderPolicy(): void` — **must be called once, before any scene/loader is ever created**, and neutralizes `DracoDecoder.DefaultConfiguration`, `MeshoptCompression.Configuration`, and `KhronosTextureContainer2.URLConfig` per the resolved dependency-admission decision (§4 of the admission document). This is the defense-in-depth backstop: even if a source with a blocking extension somehow reached this package (bypassing `intake`'s gate), Babylon's own decoder would fail closed rather than fetching a decoder from `cdn.babylonjs.com`.
- `createPreviewScene(canvas, budget): PreviewSceneHandle` — creates a real (non-`NullEngine`) Babylon `Engine`/`Scene` bound to the given canvas, with an explicit, bounded resource budget (mirrors `processing-jobs`'s `ProcessingJobResourceBudget` shape/spirit, though preview is main-renderer-thread UI, not a worker job) and a `dispose()` method — every scene this package creates must be disposable on demand, since a preview is opened/closed repeatedly as the user browses sources, and Babylon scenes/engines are not garbage-collected merely by dropping references.
- `loadSourceForPreview(handle, sourcePath, inspectionResult): Promise<PreviewLoadResult>` — before calling into `@babylonjs/loaders` at all, independently re-checks `inspectionResult.extensionUsage` for a blocking extension (the second, independently-implemented half of the double lock — this package does not simply trust that its caller already checked) and refuses to load if one is present, returning a typed refusal result rather than attempting the load and relying on Babylon's own decoder failure alone. Only once that check passes does it call `@babylonjs/loaders`' `SceneLoader`/`ImportMeshAsync` against the local file path.
- `PreviewLoadResult` — a typed, explicit outcome (`"LOADED"` / `"REFUSED_BLOCKING_EXTENSION"` / `"LOAD_FAILED"`), never a thrown exception for an expected refusal, matching this codebase's established "typed terminal outcomes for expected failure modes" convention.

`preview-babylon` never touches `node:fs` directly — `sourcePath` is expected to be a path or blob URL already staged/validated by the main process and handed across the IPC boundary (task #54 defines the exact preload surface for this).

## 5. Dependency graph (confirmed acyclic)

```
contracts (leaf)
project-domain          -> contracts
asset-semantics (leaf)
workspace-storage (leaf)
processing-jobs (leaf)
translation-core        -> contracts, project-domain
processing-ir           -> asset-semantics, contracts, project-domain, translation-core
inspection    [NEW]     -> contracts, asset-semantics
intake        [NEW]     -> contracts, project-domain, translation-core, asset-semantics,
                            processing-jobs, workspace-storage, inspection,
                            file-type, gltf-validator,
                            @gltf-transform/core, @gltf-transform/extensions
preview-babylon [NEW]   -> contracts, asset-semantics, inspection,
                            @babylonjs/core, @babylonjs/loaders, babylonjs-gltf2interface
apps/desktop (main)     -> ...existing..., intake            [NEW app-level dependency]
apps/desktop (renderer) -> ...existing..., preview-babylon    [NEW app-level dependency]
```

No new package depends on `apps/desktop` (packages never depend on apps —
unchanged rule). `intake` and `preview-babylon` do not depend on each other.
`processing-ir` does not depend on any of the three new packages (RSP-5 does
not touch RSP-6-scope translation/execution planning). The graph remains a
DAG; no cycle is introduced.

## 6. Required updates to existing wiring (mechanical, tracked under later tasks; status as of RSP-5 Headless Core Checkpoint B, 2026-09-18)

- Root `package.json`'s `typecheck`/`lint`/`test`/`build` chained-script lists must gain one entry each for `intake`, `inspection`, `preview-babylon` (task #56/#57). **DONE for `intake`, `inspection`, and `preview-babylon`** (RSP-5 step 3, 2026-09-20).
- `eslint.config.mjs` must gain one typed-linting block per new package, scoped to that package's own `tsconfig.json` (same pattern as every existing package) (task #56/#57). **DONE for `intake`, `inspection`, and `preview-babylon`** (`typedInspectionConfigs`/`typedIntakeConfigs`/`typedPreviewBabylonConfigs` blocks; RSP-5 step 3, 2026-09-20).
- `tools/governance/verify-dependency-baseline.ts`'s hardcoded `manifestTargets` array (in `main()`) must gain entries for `packages/intake/package.json`, `packages/inspection/package.json`, `packages/preview-babylon/package.json` — this is now a hard requirement (not merely the pre-existing `translation-core`/`processing-ir` gap noted separately in the admission document's §7), since these three packages introduce RSP-5's actual new third-party dependencies and `pnpm run verify:dependency-baseline` must actually check them (task #56). **DONE for `intake`, `inspection`, `preview-babylon` (RSP-5 step 3, 2026-09-20), and (as a related, explicitly owner-authorized governance correction) the pre-existing `translation-core`/`processing-ir` gap.**
- `third-party/dependency-baseline.json` and `third-party/NATIVE_WASM_INVENTORY.md` gain entries once the real `pnpm add`/lockfile update happens (task #49-53, recorded in task #56). **DONE in `dependency-baseline.json` for `file-type`, `gltf-validator`, `@gltf-transform/core`, `@gltf-transform/extensions` (the four Node-side dependencies `packages/intake` actually admits), and now also for the `@babylonjs/core`/`@babylonjs/loaders`/`babylonjs-gltf2interface` trio (RSP-5 step 3, 2026-09-20; pinned exact `9.26.2`, `packages/preview-babylon/package.json`). `NATIVE_WASM_INVENTORY.md` gained a new entry 5 for `@babylonjs/core`'s six bundled `.wasm` files -- this corrects, rather than confirms, this checkpoint's original claim of zero native/WASM introduced; entry 5 is `reviewStatus: "flagged"`, pending an explicit owner admission decision. See `docs/dependency-admission/RSP-5_GLTF_INTAKE_DEPENDENCY_ADMISSION.md`'s CORR2 addendum (§10) for the full correction and containment argument.**
- `apps/desktop/package.json` gains `@retrostage-prep/intake` (main-process dependency) and `@retrostage-prep/preview-babylon` (renderer dependency) once wired (task #54). **Partially done (RSP-5 step 3, 2026-09-20): `@retrostage-prep/intake` is now a real main-process dependency**, but via `heavy-job-coordinator.ts` (RSP-5 step 2's host-responsiveness gate calling `intake`'s `startIntakeInspectionCandidate()` as its real heavy job) rather than the IPC/preload wiring this bullet originally anticipated -- `intake`'s own entry in `dependency-baseline.json`'s `apps/desktop/package.json` manifest is updated accordingly. `@retrostage-prep/preview-babylon` (renderer dependency) is **not yet done** -- Electron renderer integration remains out of scope until task #57.

**DONE (RSP-5 step 6, 2026-09-20):** the minimal desktop UI flow is now
wired end-to-end. `apps/desktop/package.json` gained
`@retrostage-prep/inspection` and `@retrostage-prep/preview-babylon` as
real dependencies (recorded in `dependency-baseline.json`); main-process
glue (`apps/desktop/src/main/main.ts` instantiates `HeavyJobCoordinator`
and calls `registerPreviewIpc`) exposes exactly one validated IPC channel
(`apps/desktop/src/main/preview-ipc.ts`, delegating its pure
outcome-shaping logic to the newly-split `preview-outcome.ts` so it stays
testable outside a real Electron process); `apps/desktop/src/main/
preview-snapshot-staging.ts` performs the second, independently
hash-verified read that turns an `INSPECTED` candidate outcome (which
`intake` deliberately never attaches raw bytes to) into a real
`PreviewSourceSnapshot`, refusing on any `SourceGraphHash` mismatch
against a file that changed since inspection; the preload bridge
(`apps/desktop/src/main/preload.cts`) exposes exactly one narrow
`window.retrostagePrep` capability (`requestImport`/`cancelImport`/
`onOutcome`), never the raw `ipcRenderer` object -- see
`docs/security/RSP-2C_UNTRUSTED_INPUT_FILESYSTEM_BASELINE.md` §3's
2026-09-20 update and `untrusted-input-policy.test.ts`'s two updated
Section E regression tests; and the renderer (`apps/desktop/src/renderer/
App.tsx`) creates a real, disposable Babylon.js scene and calls
`preview-babylon`'s `loadSourceForPreview()` on a real `PREVIEW_READY`
event. All three of this bullet's previously-open items (the
`apps/desktop/package.json` dependency, the renderer wiring, and the
Electron IPC surface) are now in place; full evidence in
`docs/architecture/RSP-5_STEP7_EVIDENCE.md`.

This design is now used as the basis for scaffolding the three packages'
manifests/tsconfigs (remainder of task #48) and for the implementation tasks
that follow (#49-#54).
