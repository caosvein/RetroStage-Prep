# RSP-6A: Geometry Semantics & Eligibility — Implementation Record

Status: implemented, analysis-only, staged for independent review (see the
implementation task's own final report for the exact validation state and
git status at handoff). This document is the implementation record for
`packages/geometry`'s first slice, `RSP-6A`, a sub-slice of the authorized
`RSP-6 — Static Geometry Translation` milestone. It does not itself
authorize, describe, or implement any later RSP-6 sub-slice.

**CORR1 correction (2026-09-23):** independent review's first pass raised
three blockers on top of otherwise-accepted RSP-6A work -- deep analysis
running synchronously instead of through the repository's existing
bounded background-processing boundary; no real production path feeding
actual decoded POSITION/INDEX buffers into deep analysis; and an
unexplained, package-owned `500,000`-triangle default baked into the
otherwise-pure `packages/geometry`. All three are resolved by this
correction and are reflected in the sections below (marked **CORR1**
where they change something the original text above described
differently); nothing else in this document's original description was
redesigned. See this correction's own final report for the exact
validation/test/review-bundle state.

**CORR2 correction (2026-09-23):** independent review of CORR1 found five
further blockers and two small requirement gaps, all narrow
correctness/safety fixes on top of CORR1's materially-accepted
architecture (no redesign of `packages/geometry`, no replacement of the
glTF-Transform worker seam, no RSP-6B+ work): **(A)** known invalid
required geometry (non-finite POSITION, invalid triangle indices)
produced diagnostics but did not necessarily reach `aggregateEligibility()`
-- fixed, now `BLOCKED` (§4). **(B)** `triangle-scan.ts`'s position read
checked index bounds but not component finiteness, so
`nonFinitePositionTriangleCount` was structurally dead code and a
non-finite-position triangle could silently contribute edge/topology/
signed-volume evidence -- fixed at the source (§4/§6). **(C)** eligibility
consumed only each occurrence's own LOCAL transform flags, so a
local-identity occurrence under a mirrored/singular/non-uniform-scale
PARENT was invisible to eligibility -- `transforms[i].world` (effective,
resolved-hierarchy evidence) and `transforms[i].hierarchyDepth` are new,
and eligibility now consumes both local and world evidence (§4/§5).
**(D)** the pure package's `materialUsesNormalMap` input was already
correct and tested, but the real production glTF worker never actually
supplied it -- now wired from `gltf-transform-worker.ts`'s own
already-built material/texture-slot evidence (§4). **(E)** the deep-
topology triangle budget was enforced per primitive only, with no
source-level bound, so a source with many individually-under-limit
primitives could multiply total deep-analysis work unboundedly -- a new
cumulative, source-level budget is now enforced by the trusted
orchestration layer (§6). **Gap 1:** glTF source coordinate/unit
convention is now recorded as its own declared-format evidence, separate
from the neutral processing convention (§5). **Gap 2:** the production
geometry-semantics report is now bound to the governed RSP-4
`ContentSelectionIdentity` authority at the intake composition boundary
(§3). See this correction's own final report for the exact
validation/test/review-bundle state.

## 0. What RSP-6A is, and is not

RSP-6A's governing product rule is **"UNDERSTAND FIRST. TRANSFORM LATER."**
It adds a new package, `packages/geometry`, that computes read-only,
deterministic, serializable evidence about a mesh primitive's geometry --
classification, transform diagnostics, orientation/winding evidence,
normal/tangent evidence, attribute/material structural evidence, physical
bounds, and a pre-topology `ELIGIBLE` / `REVIEW_REQUIRED` / `BLOCKED`
eligibility verdict for later RSP-6 topology-changing translation -- and
nothing else.

RSP-6A explicitly does **not**: simplify, dedupe, prune, flip winding,
repair winding, recalculate normals, regenerate tangents (no MikkTSpace
admission), quantize, remesh, retopologize, unwrap UVs, change materials,
produce translation candidates, or invoke meshoptimizer or any other
geometry-processing library. No exported function in this package ever
mutates a caller-supplied buffer; every analysis function is pure. This is
the boundary the required source-immutability regression test (case U,
§8) exists to keep honest over time, not just at review time.

RSP-6A also does not implement RSP-6B (normalization/repair), RSP-6C
(simplification), RSP-6D (candidate ladder), RSP-6E (preservation-quality
measurement), RSP-6F (Geometry Precision), RSP-6G (golden-corpus
calibration), or RSP-7. Nothing in `packages/geometry`'s current contract
should be read as pre-committing those later slices' own design.

## 1. Ownership boundary

`packages/geometry` is a new, headless, pure, zero-third-party-dependency
TypeScript package. It consumes, and never re-implements or usurps, four
existing ownership boundaries (RSP-6A addendum A):

- `@retrostage-prep/contracts` -- the shared `Diagnostic`
  (`severity`/`code`/`message`) shape. `geometry-diagnostic.ts` defines
  this package's own 21 diagnostic codes and a thin
  `createGeometryDiagnostic()` wrapper over `createDiagnostic()`; it does
  not define a second severity model.
- `@retrostage-prep/asset-semantics` -- `NEUTRAL_GEOMETRY_CONVENTION`
  (meter / +Y-up / right-handed) for coordinate/unit evidence, and
  `PreservationFeature`/`getPreservationFeaturePolicy()` (`skinJointsWeights`,
  `morphTargets`, `uvSets`, `vertexColors`) for preservation
  classification. `classification.ts` and `attribute-evidence.ts` read
  these policies; neither redefines them.
- `@retrostage-prep/inspection` -- the normalized `InspectionResult`
  projection (mesh/primitive/scene-graph/skin inventories,
  `InspectionStructuralLocator`). `inspection-adapter.ts` is the one
  module that depends on this package's types, to build
  `GeometryAnalysisInput[]` from an already-assembled `InspectionResult`.
  `packages/geometry`'s own analysis core (`geometry-semantic-report.ts`
  and everything it calls) never imports `@retrostage-prep/inspection`
  directly, so it stays usable from plain synthetic test fixtures too.
- `@retrostage-prep/processing-ir` -- `AssetTranslationPlan`, stage
  ordering, precondition/capability resolution. `packages/geometry`
  produces facts a future `processing-ir` operation eligibility check may
  consume; it does not itself plan, sequence, or gate any operation, and
  defines no second planner/precondition system.

`packages/geometry` depends on `@retrostage-prep/contracts`,
`@retrostage-prep/asset-semantics`, and `@retrostage-prep/inspection`
(all `workspace:*`, zero new external dependency) -- unchanged by CORR1.

**CORR1:** `packages/geometry` is now also a dependency of
`@retrostage-prep/intake` (`workspace:*`, still zero new *third-party*
dependency -- see §2/§6/§11), which calls `analyzeGeometrySemantics()`
for real, decoded primitive geometry from inside the existing
`gltf-transform-worker.ts` worker_threads job. `apps/desktop` remains a
dependency too, but only for the `GeometrySemanticReport` *type* (§7):
the renderer no longer calls into `packages/geometry`'s analysis
functions at all, only reads already-computed reports.

## 2. Data flow

```
InspectionResult (already assembled by packages/intake)
        |
        v
inspection-adapter.ts: buildGeometryAnalysisInputsFromInspectionResult()
        |  - walks result.sceneGraph.nodes to resolve each node's world
        |    matrix (parent-chain composition via matrix-utils.ts)
        |  - for each mesh, expands EVERY referencing node into its own
        |    GeometryOccurrenceTransform (never collapsed -- prompt §26)
        |  - for each primitive, builds structural (Level-1) evidence only:
        |    attribute presence, declared bounds, morph/skin classification
        v
GeometryAnalysisInput[]  (one per primitive; each carries 1+ occurrences)
        |
        v
geometry-semantic-report.ts: analyzeGeometrySemantics(input, budget)
        |  - classification.ts        (STATIC vs PRESERVATION_SENSITIVE)
        |  - transform-analysis.ts    (per-occurrence mirror/non-uniform/singular)
        |  - orientation-analysis.ts  (delegates to triangle-scan.ts when
        |                              raw buffers are present)
        |  - normal-tangent-analysis.ts, attribute-evidence.ts, bounds-analysis.ts
        |  - eligibility.ts           (aggregates all of the above)
        v
GeometrySemanticReport  (serializable; no third-party/native/worker object)
```

**CORR1:** `budget` is now a *required* second parameter (§6/§10) -- there
is no longer a package-owned default to silently fall back to.

A caller with real glTF accessor buffers attaches them via
`GeometryAnalysisInput.geometry` (positions, optional
indices/normals/tangents) to unlock the deeper, bounded
triangle-scan-backed checks; without them, those checks honestly report
`UNAVAILABLE` rather than a fabricated pass (§4). **CORR1 resolves the
former §9 deferral on this point**: `packages/intake`'s real production
path now does exactly this, entirely inside the existing worker, before
`GeometrySemanticReport` ever leaves it:

```
gltf-transform-worker.ts (worker_threads, ProcessingJobRunner)
        |  - decodes the real glTF-Transform Document (unchanged, accepted
        |    work) -> sceneGraphBuild.sceneGraph / meshes / skins
        v
buildGeometryAnalysisInputsFromInspectionResult(GeometryInspectionSource)
        |  - the SAME accepted inspection-adapter.ts function (§1), now
        |    called with a narrow structural view of the worker's own
        |    mid-assembly data (GeometryInspectionSource) instead of a
        |    full InspectionResult -- a non-breaking widening, not a
        |    second adapter (see inspection-adapter.ts's own doc comment)
        v
GeometryAnalysisInput[]  (Level-1 structural evidence, per real primitive)
        |
        |  extractRealPrimitiveGeometryBuffers(primitive): for the SAME
        |  real glTF-Transform Primitive object (matched via the existing,
        |  non-authoritative InspectionStructuralLocator scheme --
        |  createPrimitiveStructuralLocator, never re-derived), reads
        |  primitive.getAttribute("POSITION").getArray() and, when
        |  present, getIndices()/"NORMAL"/"TANGENT" -- real decoded
        |  accessor buffers, attached as GeometryAnalysisInput.geometry
        v
analyzeGeometrySemantics(fullInput, payload.geometryAnalysisBudget)
        |  - the trusted caller-supplied budget (§6/§10); never a package
        |    default
        v
PrimitiveGeometrySemanticsEntry[]  { primitiveLocatorValue, meshLocatorValue,
                                      report: GeometrySemanticReport }
        |  - only this plain, serializable array crosses the worker/host
        |    boundary (node:worker_threads postMessage) -- raw buffers
        |    never leave the worker
        v
GltfTransformProjectionData.geometrySemantics (wire protocol)
        -> gltf-transform-job.ts validates + exposes GltfTransformInspection.geometrySemantics
        -> intake-inspection-candidate.ts threads it onto
           IntakeInspectionCandidateOutcome's INSPECTED variant (a sibling
           field, deliberately NOT folded into InspectionResult -- see
           that file's own doc comment: @retrostage-prep/inspection stays
           independent of @retrostage-prep/geometry)
        -> apps/desktop/src/main/preview-outcome.ts carries it onto
           HeavyJobOutcomeEvent's PREVIEW_READY variant (opaque Electron
           IPC forwarding, no preload/IPC-surface change needed)
        -> apps/desktop/src/renderer/App.tsx state -> a `geometrySemantics`
           prop into <InspectionInventory> (§7) -- read, never recomputed
```

## 3. `GeometrySemanticReport`

One `GeometrySemanticReport` per primitive, per `GeometryAnalysisInput`.
Every field pairs with the identity it was computed against
(`GeometryAnalysisIdentity`: `sourceGraphHash`, primitive/mesh locator
values, and an optional RSP-4 `ContentSelectionIdentity.value` the caller
may supply -- `packages/geometry` never computes that value itself,
consistent with RSP-4's own single-authority requirement). **CORR2 (gap
2):** the production caller now actually supplies that value. The pure
`contentSelectionIdentityValue?` field and `inspection-adapter.ts`'s
`contentSelectionIdentityValues` option both already existed from Phase
1, but nothing in production called them -- `intake-inspection-
candidate.ts` could not have supplied one directly even if it tried,
because `computeInspectionContentSelectionIdentities(result)` needs the
FULL assembled `InspectionResult`, which does not exist yet when
`gltf-transform-worker.ts` runs deep geometry analysis. CORR2 closes the
gap by enrichment instead, at the composition boundary, after both are
available: `intake-inspection-candidate.ts`'s new
`bindContentSelectionIdentityToGeometrySemantics()` looks up each
primitive's already-computed `ContentSelectionIdentity` (by the exact
same `InspectionStructuralLocator.value` key both already use) and
returns a copy of that primitive's `GeometrySemanticReport` with
`identity.contentSelectionIdentityValue` populated -- the already-
produced, immutable report is otherwise untouched, and no new hash or
selector is invented (`content-selection-identity.ts` remains the single
authority). Top-level shape (see `geometry-semantic-report.ts` for the
full type):

- `analysisVersion` -- `GEOMETRY_SEMANTIC_ANALYSIS_VERSION`
  (`"geometry-semantics-v1"`), this package's own contract/algorithm
  version tag, independent of `INSPECTION_CONTRACT_VERSION` and
  `ASSET_SEMANTICS_NORMALIZATION_VERSION`.
- `classification` -- `STATIC` / `PRESERVATION_SENSITIVE`, plus whether
  the primitive mode is supported for topology-changing translation at
  all.
- `metrics` -- mode, indexed, vertex/triangle counts, occurrence count,
  whether the mesh is instanced, and whether its occurrences' transform
  diagnostics actually differ from one another.
- `coordinateUnitEvidence` -- the neutral processing convention, reported
  verbatim, plus an explicit `normalization: "NOT_PERFORMED_BY_THIS_ANALYSIS"`
  sentinel (§5). **CORR2 (gap 1):** also carries `sourceConvention` and
  `matchesProcessingConvention`, the caller's DECLARED source-format
  convention and whether it equals the neutral one -- a separate fact
  from `processingConvention` above, never a heuristic or a rescale (§5).
- `localBounds` / `perOccurrenceWorldBounds` -- see §5.
- `transforms` -- one `OccurrenceTransformAnalysis` per occurrence (§5).
  **CORR2 (blocker C):** each now also carries `world` (the EFFECTIVE,
  resolved-hierarchy transform evidence, distinct from this same
  object's LOCAL `mirrored`/`singular`/`nonUniformScale` fields) and
  `hierarchyDepth` (from the real scene-graph walk) -- see §5.
- `orientation` -- `state` (`VALID`/`SUSPICIOUS`/`AMBIGUOUS`), `topology`
  (the full bounded triangle-scan result), and the separate, advisory-only
  `closedShellSignedVolume` (§4).
- `degenerateTriangles`, `nonFinitePositionCount`,
  `invalidIndexTriangleCount` -- counted as evidence, never removed.
  **CORR2 (blocker A):** both `nonFinitePositionCount` and
  `invalidIndexTriangleCount` now also feed `eligibility` directly (§4)
  -- previously they were diagnostic-only and did not themselves affect
  `eligibility.status`.
- `normals` / `tangents` -- each split into independent `presence` and
  `validity` evidence layers (§4).
- `attributes` -- UV/vertex-color/custom-attribute structural evidence
  (custom attributes are always classified, never silently dropped) and
  joints/weights semantics present.
- `materialBoundary` -- the assigned material's locator value, if any.
- `eligibility` -- see §4.
- `diagnostics` -- a deterministically-ordered `Diagnostic[]` built from
  `eligibility.reasons` plus a handful of always-informative observations
  (degenerate triangles present, possibly-inverted closed shell, missing
  normals/tangents, vertex colors present, occurrences differ) -- see
  `geometry-semantic-report.ts`'s `buildDiagnostics()` for the exact,
  fixed order.

Every field that depends on data the caller may not have supplied (raw
buffers) or on work that may exceed the resource budget is an
`AnalyzedEvidence<T>` (§4), never a bare value.

## 4. Eligibility, analysis completeness, and the orientation/winding split

`AnalyzedEvidence<T>` (`analysis-completeness.ts`) is this package's
answer to "do not turn 'we didn't check it' into 'it passed'" (RSP-6A
prompt §11): every non-trivial evidence field is one of `MEASURED`,
`NOT_APPLICABLE`, `UNAVAILABLE`, or `SKIPPED_RESOURCE_LIMIT`, and only
`MEASURED` carries a `value`. This is a deliberately different axis from
`@retrostage-prep/inspection`'s `EvidenceConfidence` (which grades how
*trustworthy* an already-obtained value is); this one grades whether a
check was *attempted* at all.

`GeometryTranslationEligibility` (`eligibility.ts`) has exactly three
states -- `ELIGIBLE`, `REVIEW_REQUIRED`, `BLOCKED` -- for **pre-topology
semantic eligibility of RSP-6 topology-changing translation only**. Per
addendum C, this is explicitly a different axis from Source 11's
candidate-quality tiers (`READY`/`READY_WITH_WARNINGS`/
`UNSAFE_TO_AUTO_TRANSLATE`/`BLOCKED`), which apply to a translated
candidate that does not exist yet at RSP-6A; the UI layer (§7) is
deliberately worded to avoid that confusion. Aggregation happens in one
fixed, hardcoded evaluation order (never `Map`/`Set` iteration order),
first checking every `BLOCKED` condition (unsupported primitive mode,
skinned geometry, morph targets, a singular occurrence transform), and --
only if none apply -- every `REVIEW_REQUIRED` condition (mirrored
transform, non-uniform scale, winding/orientation issues, unresolved
custom attributes, invalid normal/tangent data, or an
`UNAVAILABLE`/`SKIPPED_RESOURCE_LIMIT` orientation check). An
`UNAVAILABLE` or `SKIPPED_RESOURCE_LIMIT` orientation result always
elevates to `REVIEW_REQUIRED`; it never resolves to `ELIGIBLE` by
omission.

**CORR2 (blockers A/C) -- the `BLOCKED` tier grew by three checks, and
the `REVIEW_REQUIRED` tier by two, all evaluated in the same fixed
order.** Independent review found `aggregateEligibility()` did not
actually consume some evidence its own inputs already carried: a world-
singular occurrence transform, non-finite required POSITION data, and
invalid/out-of-range triangle indices now each independently `BLOCK`
(`GEOMETRY_SINGULAR_TRANSFORM` for the world case -- the same code the
pre-existing local-singular check already used, since both describe the
same underlying risk; `GEOMETRY_NON_FINITE_POSITION`;
`GEOMETRY_INVALID_INDEX`), each gated on `AnalyzedEvidence` completeness
being `MEASURED` (never firing merely because a check didn't run --
`SKIPPED_RESOURCE_LIMIT`/`UNAVAILABLE` orientation already correctly
elevates to `REVIEW_REQUIRED` on its own, above). Only when `blocked` is
still empty, world-mirrored and world-non-uniform-scale evidence are
each checked as an `else if` alongside their pre-existing local-flag
counterparts (`GEOMETRY_MIRRORED_TRANSFORM`, `GEOMETRY_NON_UNIFORM_SCALE`)
-- `else if`, not an independent `if`, so a mesh whose LOCAL transform
already tripped the check is never double-reported once its WORLD
transform also does; both are still evaluated, since they answer
different questions ("is this node's own transform mirrored" vs. "is
what actually renders mirrored"), but a code appears at most once in
`reasons`. See §5 for what "world" evidence actually is and why local
evidence alone was insufficient.

**Orientation/winding is deliberately three separate technical
concerns**, never collapsed into one "flip normals until outside"
verdict:

1. `orientation.state` (`VALID`/`SUSPICIOUS`/`AMBIGUOUS`) -- local
   winding/topology consistency, computed by the single bounded
   `triangle-scan.ts` pass (§6). `SUSPICIOUS` means at least one shared
   edge has inconsistent winding; `AMBIGUOUS` means the surface has an
   open boundary and/or non-manifold topology (so "outside" cannot be
   safely inferred at all) even though local winding is otherwise
   consistent -- an open plane is legitimately `AMBIGUOUS`, not
   `SUSPICIOUS` (test case D).
2. `orientation.closedShellSignedVolume` -- an **advisory-only** global
   shell-orientation signal (divergence-theorem signed volume), `MEASURED`
   only for a fully closed, orientable component. A closed box that is
   *globally* reversed but *locally* self-consistent reports
   `state: VALID` and `closedShellSignedVolume.classification:
   "POSSIBLY_INVERTED"` (test case C) -- two different fields, because a
   globally-reversed-but-coherent shell and a genuinely inconsistent
   mesh are different problems with different remedies, and this package
   performs neither remedy. This field never feeds `eligibility.status`
   on its own; it only ever produces an informative diagnostic.
   **CORR2 (blocker B):** it is also never fabricated from invalid
   geometry -- `triangle-scan.ts`'s position read previously checked only
   index bounds, not component finiteness, so a NaN/Infinity POSITION
   value could reach edge/topology/signed-volume accumulation
   undetected, and `nonFinitePositionTriangleCount` (the count this
   field's own `UNAVAILABLE` gate already checked) could never actually
   become non-zero -- structurally dead protective code. Fixed at the
   source: a position read is now valid only when the index is in-bounds
   **and** every one of its three components is finite; a triangle
   failing that check is excluded from edge/manifold/boundary/connected-
   component/signed-volume evidence entirely (the same treatment an
   invalid-index triangle already received), counted once, and
   `closedShellSignedVolume` correctly reports `UNAVAILABLE` rather than
   risking a misleadingly plausible `CONVENTIONAL`/`ZERO_VOLUME`
   classification.
3. Mirrored **transform** evidence (`transforms[i].mirrored`, from the
   occurrence matrix's linear-part determinant) is computed entirely
   independently of both of the above -- test case G exists specifically
   to prove a mirrored occurrence transform never changes
   `orientation.state`, and vice versa. Confusing "this instance is
   placed with a mirrored transform" with "this mesh's own triangle
   winding is corrupt" was an explicit non-goal (RSP-6A prompt §15/§16).

Normals and tangents are inspected, never regenerated (no MikkTSpace
admission, per addendum D): `NormalEvidence`/`TangentEvidence` each split
`presence` (always knowable structurally) from `validity` (buffer-
dependent) into independent `AnalyzedEvidence` fields, so a primitive with
no raw buffers supplied still gets honest presence evidence rather than a
fabricated validity verdict. Missing normals never block eligibility by
themselves (test case J); invalid (non-finite / near-zero-length)
*declared* normal data does (test case K). A material known to use
tangent-space normal mapping with missing/invalid tangent data is
`REVIEW_REQUIRED`, never auto-repaired (test case L).

**CORR2 (blocker D) -- the real production glTF path now actually
supplies `materialUsesNormalMap`.** `TangentEvidence.materialUsesNormalMap`
and the `REVIEW_REQUIRED`-via-`GEOMETRY_TANGENTS_INVALID` behavior above
were already correctly implemented and tested (case L) against a
synthetic input -- what independent review found was that nothing in
production ever actually populated that field for a real glTF source:
`buildGeometryAnalysisInputsFromInspectionResult`'s
`options.materialUsesNormalMapByLocatorValue` parameter existed since
Phase 1 but was never supplied by `gltf-transform-worker.ts`. CORR2 wires
it, without adding any new capability to `packages/geometry` itself:
`gltf-transform-worker.ts` already builds normalized material/texture-
slot evidence for its ordinary structural projection (`buildMaterials`'s
`textureSlots`, a CORR1-era correction -- `InspectionMaterialEntry.
textureSlots[].slot === "normal"`); `buildPrimitiveGeometrySemantics()`
now derives a `materialLocatorValue -> boolean` map from that
already-built evidence and passes it through to the adapter option that
was always there. No pixel inspection, no material translator, no
MikkTSpace admission -- this is a structural "does the assigned material
declare a normal-texture slot" fact, already computed by real, accepted
CORR1 code. A new real GLB integration fixture
(`intake-inspection-candidate.test.ts`) proves a material with a normal
texture and a primitive with no `TANGENT` attribute reaches
`REVIEW_REQUIRED` via `GEOMETRY_TANGENTS_INVALID` through the actual
public `startIntakeInspectionCandidate` path, never merely at the pure-
package unit-test level.

## 5. Coordinates, units, and bounds

`coordinateUnitEvidence.processingConvention` reports
`@retrostage-prep/asset-semantics`'s `NEUTRAL_GEOMETRY_CONVENTION` (meter
/ +Y-up / right-handed) verbatim. `coordinateUnitEvidence.normalization`
is always the literal `"NOT_PERFORMED_BY_THIS_ANALYSIS"` -- RSP-6A never
normalizes, never guesses a source's original unit, and never rescales
from object size (test case R covers both a 0.0002-unit and a
200,000-unit object; both are reported as measured, in meters, unchanged).
Unit semantics and physical-plausibility judgment are both explicitly
out of RSP-6A's scope (prompt §13/§14).

**CORR2 (gap 1) -- source coordinate/unit convention is now represented
as its own, separate declared-format evidence.** `GeometryAnalysisInput.
sourceCoordinateConvention` (optional; typed as the same
`NeutralGeometryConvention` shape, never a second/looser type) carries
what the SOURCE FORMAT declares, if the caller supplies it --
`coordinateUnitEvidence.sourceConvention` (`MEASURED` only when supplied,
honestly `UNAVAILABLE` otherwise) and `.matchesProcessingConvention`
(`MEASURED` boolean, comparing it field-by-field against
`NEUTRAL_GEOMETRY_CONVENTION`) are both new, and both entirely separate
from `.processingConvention`/`.normalization` above -- this is a fact
about the SOURCE, never a rescale, a guess, or a physical-plausibility
judgment, and it does not change `localBounds`/`perOccurrenceWorldBounds`
in any way. `inspection-adapter.ts` (the one and only glTF-facing
adapter) now unconditionally supplies `NEUTRAL_GEOMETRY_CONVENTION`
itself as every glTF primitive's `sourceCoordinateConvention`, because
glTF's own specification mandates exactly Prep's neutral convention
(meter length unit, +Y up, right-handed) -- so `matchesProcessingConvention`
is always `true` for a real glTF source today, honestly reflecting that
this correction records a currently-trivial-but-real fact rather than
inventing conversion logic; a future non-glTF adapter is the extension
point for a source where this can actually differ, and the comparison
logic itself is unit-tested independently of what any current caller can
construct (test case AA3).

`localBounds` prefers `COMPUTED_FROM_POSITIONS` (from raw positions, when
supplied) over `DECLARED_ONLY` (from `InspectionResult`'s own declared
accessor bounds), and is `UNAVAILABLE` when neither is present.
`perOccurrenceWorldBounds` is the AABB of the local bounds' 8 corners
transformed by each occurrence's own world matrix
(`AABB_OF_TRANSFORMED_LOCAL_CORNERS`) -- a standard, always-safe (never
too small) approximation for a rotated box, explicitly documented as such
rather than presented as an exact rotated bound.

Transform diagnostics (`transform-analysis.ts`) are computed **per
occurrence**, never collapsed across a mesh's occurrences: mirrored
(negative linear-part determinant, preferred over any TRS-decomposition
heuristic per prompt §15), non-uniform scale (basis-column-length
disagreement beyond `NON_UNIFORM_SCALE_RELATIVE_TOLERANCE`), and singular
(near-zero determinant, blocking). `occurrencesDifferMaterially()` flags
when a mesh's occurrences' own diagnostics actually disagree (test cases
Q) -- the RSP-4/RSP-5 integration point this package exists to honor: a
mesh referenced by multiple nodes under different transforms never
collapses into one shared answer.

**CORR2 (blocker C) -- LOCAL transform evidence alone was insufficient
for eligibility.** Independent review's finding: a mesh occurrence can
have an identity LOCAL transform while a PARENT node in the scene
hierarchy introduces mirroring, a singular scale, or non-uniform scale --
invisible to every field described in the paragraph above, all of which
describe only the occurrence's own local matrix. `OccurrenceTransformAnalysis.
world` (`AnalyzedEvidence<{ determinant, mirrored, singular,
nonUniformScale }>`) is the EFFECTIVE transform evidence this occurrence
actually renders under, computed from `GeometryOccurrenceTransform.
worldMatrix` the exact same way (determinant/basis-column evidence,
never an inferred/decomposed TRS) -- `UNAVAILABLE` only when the caller
did not supply a resolved world matrix, never fabricated. §4 already
describes how eligibility consumes it. `inspection-adapter.ts`'s
pre-existing `resolveWorldMatrices()` (a memoized parent-chain walk over
the real `InspectionResult` scene graph, from CORR1/Phase 1) is
unchanged -- the world matrix was already being resolved; CORR2 is what
now actually threads it into eligibility. `OccurrenceTransformAnalysis.
hierarchyDepth` (0 for a root node, `undefined` only when the caller has
no hierarchy to report, never guessed as 0) is new supporting context --
RSP-6A requires hierarchy context before any topology-changing operation
-- computed by a new `resolveHierarchyDepths()` in `inspection-adapter.ts`
(the same memoized-walk pattern as `resolveWorldMatrices()`, over the
same real scene graph). Five load-bearing tests (cases Z1-Z5) cover: a
mirrored parent with local-identity child; a singular parent with
local-identity child; a non-uniform-scale parent with local-identity
child; an ordinary parent/child transform remaining correctly `ELIGIBLE`
(proving the new checks are not over-triggered); and a shared mesh used
once normally and once under a mirrored parent retaining occurrence-
specific WORLD evidence (never collapsed), mirroring test case Q's own
local-evidence guarantee at the world-evidence layer.

## 6. Large-source safety and determinism

`triangle-scan.ts` is the single bounded, single-pass per-triangle scan
that produces degenerate/zero-area-triangle evidence, edge-adjacency
winding/manifold/boundary evidence (a `Map` bounded to at most
`3 * triangleCount` entries), connected-component evidence (union-find
over `Int32Array`/`Uint8Array`), closed-shell signed-volume evidence, and
normal-vs-face-orientation evidence -- **one pass, one shared
resource-budget gate**, rather than several independent full scans that
would each need their own gate.

**CORR1-C -- budget ownership moved out of this package.** The gate still
compares the primitive's triangle count against `GeometryAnalysisResourceBudget
.maxTriangleCountForDeepTopologyAnalysis`, but `analyzeGeometrySemantics(
input, budget)` now **requires** that budget as an explicit second
argument -- there is no longer a package-owned default (the former
`DEFAULT_DEEP_TOPOLOGY_TRIANGLE_BUDGET` export, and the `constants.ts`
constant it read, are both removed; `packages/geometry`'s own test (T
CORR1) asserts neither symbol is exported any more). Independent review's
blocker: a `500,000`-triangle default baked into an otherwise-pure,
policy-free analysis package, with no visible owner or justification, is
itself an unreviewed product decision hiding inside what is supposed to
be mechanism, not policy.

The real default now lives one layer up, at the trusted orchestration
boundary that actually knows about execution safety:
`DEFAULT_GEOMETRY_DEEP_ANALYSIS_TRIANGLE_BUDGET = 500,000` in
`packages/intake/src/gltf-transform-job.ts`, placed beside that file's
pre-existing `DEFAULT_GLTF_TRANSFORM_JOB_TIMEOUT_MS` precedent (same
kind of value: an execution-safety-only ceiling owned by the layer that
starts worker jobs, never a product/asset-quality ceiling). The same
magnitude was deliberately kept -- the number itself was never the
defect, only its unexplained, ownerless placement was -- but it is now
explicitly framed as execution-safety-only, and is *applied* at the
single place a `GltfTransformWorkerPayload` is actually constructed
(`packages/intake/src/intake-inspection-candidate.ts`:
`input.geometryAnalysisBudget ?? { maxTriangleCountForDeepTopologyAnalysis:
DEFAULT_GEOMETRY_DEEP_ANALYSIS_TRIANGLE_BUDGET, ... }` -- **CORR2:** now
also `maxCumulativeTriangleCountForDeepTopologyAnalysisPerSource:
DEFAULT_GEOMETRY_DEEP_ANALYSIS_CUMULATIVE_TRIANGLE_BUDGET_PER_SOURCE`,
see below), which is also where a caller may supply its own budget
instead (`StartIntakeInspectionCandidateInput.geometryAnalysisBudget`,
optional). This is deliberately **not** a new, competing generic
processing-job budget system: it never touches `ProcessingJobResourceBudget`/
`ProcessIsolatedJobResourceBudget` (`packages/processing-jobs`'
own `timeoutMs`/heap-limit execution budgets, mapped to Worker
`resourceLimits`/child-process `execArgv`), which remain the sole owners
of *process*-level execution budgets; `maxTriangleCountForDeepTopologyAnalysis`
is a narrower, domain-specific (triangle-count) gate on top of that,
still owned by the same trusted layer, never duplicating it.

**CORR2 correction to this section's own prior claim:** this document
previously asserted that "a near-linear union-find/adjacency scan over
500k triangles is comfortably inside this job's own 60s timeout even in
pure JS." Independent review's own instructions require withdrawing that
specific assertion: no repeatable benchmark in this project's admitted
validation environment has actually measured that cost, so the claim was
unsupported. It is withdrawn here and in `gltf-transform-job.ts`'s own
doc comment (§10). `DEFAULT_GEOMETRY_DEEP_ANALYSIS_TRIANGLE_BUDGET`
remains a reasonable starting magnitude, but is now explicitly documented
as PROVISIONAL, pending real calibration under RSP-6G -- not a number
this document, or the code, claims is proven safe.

**CORR2 (blocker E) -- a new SOURCE-LEVEL cumulative deep-topology
budget, independent of the per-primitive budget above.** Independent
review's finding: the per-primitive budget bounds any ONE primitive's
deep-topology work, but a source containing many individually-under-
limit primitives could still multiply TOTAL deep-analysis work across
the whole source without any overall bound. `GeometryAnalysisBudgetWire`
(the wire-protocol type `packages/intake` uses to carry a budget across
the worker boundary -- distinct from `packages/geometry`'s own, narrower
`GeometryAnalysisResourceBudget`, which stays exactly
`{ maxTriangleCountForDeepTopologyAnalysis }` and gained no new field)
now also carries a required
`maxCumulativeTriangleCountForDeepTopologyAnalysisPerSource: number`,
defaulted via a new `DEFAULT_GEOMETRY_DEEP_ANALYSIS_CUMULATIVE_TRIANGLE_
BUDGET_PER_SOURCE = 2,000,000` (§10) applied at the same
`intake-inspection-candidate.ts` construction site as the per-primitive
default. Enforcement lives ENTIRELY inside `gltf-transform-worker.ts`'s
`buildPrimitiveGeometrySemantics()` -- never inside `packages/geometry`,
which stays a single-primitive, unaware-of-siblings pure function and
does not become a second generic job scheduler (an explicit CORR2
constraint). A running remaining-budget counter, initialized from the
cumulative field, is spent by each primitive's actual measured
`trianglesScanned` (from `orientation.topology`'s `MEASURED` result --
`0` for `NOT_APPLICABLE`/`SKIPPED_RESOURCE_LIMIT`/`UNAVAILABLE` outcomes,
which correctly spend nothing); each primitive's EFFECTIVE per-call
budget is `min(perPrimitiveBudget, remainingCumulativeBudget)`, so once
the cumulative budget is exhausted every remaining primitive in that
source deterministically reports `SKIPPED_RESOURCE_LIMIT` for its deep
evidence, while RSP-5 structural inspection and every OTHER, cheaper
RSP-6A evidence category remain available for it -- a skip never fails
the whole structural inspection. Two new tests
(`gltf-transform-job.test.ts`) prove this end to end through the real
worker: a tiny cumulative budget across three small quad primitives
explicitly skips the later primitives once the earlier ones have spent
it (never resetting per primitive), while a generous cumulative budget
leaves every primitive fully `MEASURED`.

Exceeding either budget (per-primitive or, per CORR2, cumulative
source-level) does not crash, hang, or silently pass: the deep scan
returns `SKIPPED_RESOURCE_LIMIT`, every dependent evidence field
(`orientation.state`/`topology`/`closedShellSignedVolume`) reports the
same, and eligibility elevates to `REVIEW_REQUIRED` with an explicit
reason (test case T, plus CORR1's own real-fixture proof of the same
property end-to-end, plus CORR2's cumulative-budget real-fixture proof
-- §8). This remains **explicitly a different budget from the
3,000,000-triangle preview-admission budget `packages/preview-babylon`
owns, and from any future simplification target** -- three separate
concepts, never merged (prompt §28's original prohibition, unchanged by
CORR1 or CORR2). Cheap, structural evidence (classification, transform
diagnostics, attribute presence, declared bounds) is unaffected by this
gate and always completes.

**CORR1-A -- this package still does not itself run inside a worker**; it
remains a synchronous, bounded, pure computation. What changed is that a
real caller now actually invokes it from inside one: `packages/intake`'s
existing `gltf-transform-worker.ts`, running on the repository's existing
`worker_threads`-based `ProcessingJobRunner` (the ordinary structural-
inspection backend already used for every source, not the separate
`ProcessIsolatedJobRunner`/child_process backend `packages/intake`'s
large-source *preflight-admission* route uses -- the two are orthogonal;
deep geometry analysis was never a preflight-admission concern). This is
the narrowest existing execution seam available: the worker already
holds the real, decoded glTF-Transform `Document`/accessor data in
memory at exactly the point `buildPrimitiveGeometrySemantics()` (in
`gltf-transform-worker.ts`) now calls into `packages/geometry`, so no
second parse, no new IPC hop, and no new worker/runner architecture was
introduced (no Piscina, no third runner type). The renderer/Electron
main process never runs this analysis (§7).

Determinism: no analysis function relies on `Map`/`Set` iteration order,
object identity, timestamps, or discovery order for its *output* shape.
Where an internal `Map` is used (the edge-adjacency table), only counts
derived from it are surfaced, never its iteration order. Sorted output
(e.g. `attributes.customAttributes`) is sorted explicitly by semantic
name. Test case S covers both same-input-twice determinism
(`assert.deepEqual` on two full reports) and order-independence
(attribute-array input order does not change output order).

## 7. UI: minimal, read-only, existing seam only

RSP-6A adds no new IPC, no new Electron main-process surface, and no new
renderer workspace/tab/controls. `packages/geometry` is pure,
Electron/Babylon/DOM-free TypeScript.

**CORR1:** the renderer no longer *computes* deep geometry evidence at
all -- that was itself a symptom of CORR1-A's blocker (heavy analysis
reachable from renderer code, even if not yet exercised at real scale).
`apps/desktop/src/renderer/inspection-inventory.tsx`'s `InspectionInventory`
now takes `geometrySemantics: readonly PrimitiveGeometrySemanticsEntry[]`
as a plain prop -- already computed, in the background worker, before the
renderer ever sees it (§2's CORR1 diagram) -- and `App.tsx` passes
`status.geometrySemantics` / `lastLoaded.geometrySemantics` straight
through at both existing call sites (no new state, no new IPC channel:
this data rides the existing `HeavyJobOutcomeEvent` -> `PreviewStatus`/
`LastLoaded` channel RSP-5 already established for `InspectionResult`
itself). `InventoryInspectorDetail` builds one cheap `Map` from that prop
(`primitiveLocatorValue -> report`, memoized only on the prop array
itself, not on any analysis) and passes each primitive's report to
`PrimitiveDetail` -> `GeometryHealthDetail`, which purely renders an
already-computed `GeometrySemanticReport` -- no `useMemo`, no computation,
no import of `analyzeGeometrySemantics` or
`buildGeometryAnalysisInputsFromInspectionResult` anywhere under
`apps/desktop/src/renderer/` any more (verified by grep). `apps/desktop`
still depends on `@retrostage-prep/geometry`, now only for the
`GeometrySemanticReport`/`PrimitiveGeometrySemanticsEntry` *types* used to
type that prop, per §1's CORR1 note. No breaking of the Electron
security/preload boundary was needed, so this task did not stop for that
reason.

UI wording deliberately avoids internal jargon (no "signed volume",
"edge adjacency", "matrix determinant", or "manifold-edge traversal" in
default text): `GEOMETRY_REASON_CREATOR_LABELS` in that same file is the
single, explicit, human-reviewable place technical `GeometryDiagnosticCode`
values are translated into plain sentences, kept deliberately separate
from `EligibilityReason.message`'s own precise technical wording (which
remains available for future debug/log surfaces). The eligibility badge's
three labels ("Ready for shape-changing edits" / "Needs a quick review
before shape-changing edits" / "Not available for shape-changing edits
yet") avoid "ready"/"warnings"/"unsafe" phrasing that could be mistaken
for Source 11's later, different candidate-quality tiers (§4).

## 8. Tests

`packages/geometry/src/geometry-semantics.test.ts` -- one file, following
this repository's existing one-`.test.ts`-per-package convention (see
e.g. `packages/asset-semantics/src/asset-semantics.test.ts`) -- covers
the full required matrix, cases A-U, plus one bonus case (an unsupported
primitive mode), all against hand-built synthetic fixtures (a
hand-derived, outward-CCW-verified unit cube; an open two-triangle plane;
a three-triangle non-manifold "book" fan) rather than any parser or
glTF-Transform input:

A (healthy static mesh, ELIGIBLE); B (closed consistent box, VALID /
CONVENTIONAL); C (globally reversed box: still `VALID` locally, advisory
`POSSIBLY_INVERTED` only, eligibility unaffected); D (open plane:
`AMBIGUOUS`, never `SUSPICIOUS`); E (one locally reversed triangle:
`SUSPICIOUS`); F (non-manifold edge: `AMBIGUOUS`); G (mirrored transform
never affects winding evidence); H (non-uniform scale reported, never
baked); I (singular transform: `BLOCKED`); J (missing normals: not
auto-invalid, not blocking); K (invalid normal data: `REVIEW_REQUIRED`);
L (tangent-dependent case: no regeneration, `REVIEW_REQUIRED`); M (vertex
colors: preserved, reported, not blocking); N (custom attribute: always
classified, never dropped); O (morph targets: inspected,
`PRESERVATION_SENSITIVE`, `BLOCKED`); P (skinned geometry: inspected,
`BLOCKED`, buffer untouched); Q (two occurrences of one mesh, one
mirrored: never collapsed -- both a direct-input test and an
`InspectionResult`-adapter integration test); R (tiny/huge dimensions:
meters, verbatim, no guess/rescale); S (determinism: same-input-twice and
attribute-order-independence); T (resource-budget: explicit
`SKIPPED_RESOURCE_LIMIT`, no crash, elevated eligibility); U (source
immutability: frozen/copied typed-array buffers verified byte-identical
after analysis).

Deliberately avoids asserting exact incidental counts (an arbitrary
fixture's edge/triangle counts) where only a qualitative outcome
(state/status/diagnostic-code presence) is actually specified -- per this
task's own "avoid fragile tests" guidance.

**CORR1 §4/§11 -- real-path integration proof.** Cases A-U above remain
entirely synthetic and entirely unweakened (no case removed, no assertion
loosened). CORR1 adds a second, separate layer of proof that these
synthetic guarantees actually reach real production data, living beside
the existing tests for the real seams they exercise rather than inside
`packages/geometry` itself (which has no glTF/GLB parser and should not
gain one): `packages/intake/src/gltf-transform-job.test.ts` gains a
real, independently-verified (outward-winding, signed-volume `+8`,
cross-checked outside the test itself before use), closed-manifold-cube
`.glb` fixture and two tests proving (1) that cube's real decoded
POSITION/INDEX accessor data reaches `analyzeGeometrySemantics` inside
the worker and produces real `MEASURED` winding/boundary/signed-volume
evidence tied to the correct primitive/mesh locator, serializable via a
real `structuredClone` round-trip (not a JSON round-trip -- §2's CORR1
note); and (2) that an explicit, intentionally tiny caller-supplied
budget forces a deterministic `SKIPPED_RESOURCE_LIMIT` for that same real
cube, never a silent `PASS`. `packages/intake/src/
intake-inspection-candidate.test.ts` gains the same two proofs one layer
further out, through the actual public entrypoint a real caller uses
(`startIntakeInspectionCandidate`, real temp-file GLB on disk), additionally
verifying source bytes are byte-identical before and after analysis.

**CORR2 -- correction tests, at both layers.** `packages/geometry/src/
geometry-semantics.test.ts` gains thirteen new synthetic cases, same
style and same "avoid fragile tests" discipline as A-U above: Y1/Y2 (NaN/
Infinity POSITION each `BLOCKED` via `GEOMETRY_NON_FINITE_POSITION`); Y3/
Y4 (negative / out-of-range index each `BLOCKED` via
`GEOMETRY_INVALID_INDEX`); Y5 (non-finite POSITION data never fabricates
a `CONVENTIONAL`/`ZERO_VOLUME` closed-shell classification --
`UNAVAILABLE` instead, and `signedVolume` itself lands on exactly `0`
because every non-finite triangle is excluded before it can contribute,
not because NaN happened to cancel out); Z1/Z2/Z3 (parent mirrored /
parent singular / parent non-uniform-scale, each with local-identity
child, each driving eligibility via `world` evidence alone); Z4 (an
ordinary parent/child transform remains correctly `ELIGIBLE` -- the new
checks are not over-triggered); Z5 (a shared mesh used once normally and
once under a mirrored parent retains occurrence-specific WORLD evidence,
mirroring case Q at the world layer); AA1/AA2/AA3 (a supplied source
coordinate convention is its own `MEASURED` evidence and matches the
neutral convention; an omitted one is honestly `UNAVAILABLE`; and the
comparison logic itself correctly reports `false` for a genuinely
different convention, direct regression coverage independent of whether
today's only caller can construct one). At the intake layer, three new
real-fixture integration tests prove the same guarantees reach
production: `intake-inspection-candidate.test.ts` gains a real GLB with a
normal-mapped material and no `TANGENT` attribute reaching
`REVIEW_REQUIRED` via `GEOMETRY_TANGENTS_INVALID` through the actual
public path (blocker D), and a real GLB whose geometry-semantics report
is bound to `outcome.contentSelectionIdentities` by the same primitive
locator (gap 2); `gltf-transform-job.test.ts` gains two tests proving the
new cumulative source-level budget (blocker E) actually gates across
primitives in a real multi-primitive source, both when it is tiny (later
primitives explicitly `SKIPPED_RESOURCE_LIMIT`, baseline structural
inspection unaffected) and when it is generous (every primitive fully
`MEASURED`). Every pre-existing test (A-X, plus every CORR1 real-fixture
test) remains unweakened -- the full suite (194 intake tests, 41 geometry
tests at CORR2's own handoff) passes.

## 9. Explicit deferrals (not implemented by RSP-6A, and why)

- ~~Raw glTF accessor-buffer wiring from `packages/intake` into
  `packages/geometry`.~~ **RESOLVED by CORR1.** Independent review
  correctly flagged the original deferral above as a blocker
  (CORR1-B): a package whose deep evidence can only ever be
  `UNAVAILABLE` in the one place a person actually looks (§7) is not
  meaningfully providing that evidence yet. What was actually built,
  staying inside `gltf-transform-worker.ts` (the file this deferral said
  should not be modified lightly -- it wasn't rewritten, only extended at
  its existing decode step): a new `GeometryInspectionSource` interface
  in `packages/geometry` -- a narrow, structural-superset *widening* of
  `buildGeometryAnalysisInputsFromInspectionResult`'s existing parameter
  type (every prior caller of that function still compiles unchanged;
  this is not a second adapter or a breaking change), satisfied by the
  worker's own already-decoded glTF-Transform `Document` shape. The
  worker's new `buildPrimitiveGeometrySemantics()` step calls
  `extractRealPrimitiveGeometryBuffers(primitive)` (reading the accessor
  data the worker already decoded for its structural projection --
  nothing is re-parsed) to build the buffer-augmented
  `GeometryAnalysisInput.geometry`, then calls
  `analyzeGeometrySemantics(fullInput, payload.geometryAnalysisBudget)`
  -- the same accepted, unmodified deep-analysis function §4/§6 describe
  -- entirely inside the existing worker, never in the renderer. Only the
  plain, serializable `PrimitiveGeometrySemanticsEntry[]` result crosses
  the worker/host boundary (§2's CORR1 diagram); the real glTF-Transform
  `Document` and its raw buffers never do. The Level-1 structural-only
  path (`inspection-adapter.ts`, `GeometryAnalysisInput.geometry`
  optional) remains exactly as built and tested -- still exercised by
  every synthetic §8 case that never supplies buffers -- since CORR1 only
  added a real caller of the buffer-augmented path, it did not remove or
  narrow the structural-only one.
- RSP-6B (normalization/repair), RSP-6C (simplification), RSP-6D
  (candidate ladder), RSP-6E (preservation-quality measurement), RSP-6F
  (Geometry Precision, including any future tangent-regeneration
  dependency admission -- addendum D), RSP-6G (golden-corpus
  calibration), and RSP-7 -- none authorized or implemented here. CORR1's
  own governing instructions reiterate this prohibition explicitly (no
  RSP-6B-G/RSP-7 starts as part of this correction pass), and nothing in
  this correction pass touches simplification, repair, or candidate
  generation.
- Screen-relevance / camera-distance / hero-vs-background evidence
  (addendum B): no such governed data currently exists anywhere in the
  canonical inspection/selection contracts this package can read, so
  none is fabricated, inferred from geometry appearance, or invented.
  `packages/geometry`'s contract has no field claiming this evidence;
  a future package version may add an honestly-`UNKNOWN`/`UNSPECIFIED`
  passthrough if and when a governed source for it exists. **CORR1 §7
  re-checked this finding rather than assuming it still held**: a
  repository-wide search of `packages/asset-semantics`,
  `packages/inspection`, `packages/contracts`, and `packages/geometry`
  for any existing asset-class/role/screen-relevance/importance concept
  (`screenRelevance`, `assetClass`, `assetRole`, `heroObject`,
  background-vs-foreground importance, and similar) still finds nothing
  governed to plumb through. The deferral therefore stands unchanged: no
  first-pass information-budget input channel was omitted, because no
  governed value for it exists yet to omit. `maxTriangleCountForDeepTopologyAnalysis`
  (§6) is correspondingly uniform per source, never weighted by asset
  importance -- there is no signal to weight it by. When such a governed
  value is added by a future, separately-authorized task, the correct
  extension point is `GeometryAnalysisInput`/`GeometryAnalysisResourceBudget`,
  represented as `UNKNOWN`/`UNSPECIFIED` wherever a caller does not yet
  supply it, exactly as CORR1's own instructions require of any such
  future addition -- not something CORR1 builds now.

## 10. Numerical robustness constants

`constants.ts`'s four remaining constants (`NEAR_ZERO_DETERMINANT_EPSILON`,
`NEAR_ZERO_VECTOR_LENGTH_EPSILON`, `UNIT_VECTOR_LENGTH_RELATIVE_TOLERANCE`,
`NON_UNIFORM_SCALE_RELATIVE_TOLERANCE`, `ZERO_AREA_TRIANGLE_EPSILON`)
exist solely to make floating-point comparisons well-defined in the
presence of ordinary upstream floating-point noise. None encodes a
retro-aesthetic or product-quality opinion -- those remain frozen only
where a later, golden-corpus-calibrated milestone (RSP-6G) actually
calibrates them.

**CORR1-C:** `DEFAULT_DEEP_TOPOLOGY_TRIANGLE_BUDGET` -- previously listed
here alongside these epsilon constants -- has been **removed** from this
file and is no longer exported by `packages/geometry` at all (verified by
this package's own CORR1 test asserting the symbol is absent). Unlike the
five constants above, it was never a floating-point-noise tolerance; it
was an execution-safety ceiling that did not belong in a pure, numerics-
only constants file, and independent review correctly identified it as
an unreviewed, ownerless default. Its replacement,
`DEFAULT_GEOMETRY_DEEP_ANALYSIS_TRIANGLE_BUDGET`, now lives in
`packages/intake/src/gltf-transform-job.ts` -- see §6.

**CORR2:** `packages/intake/src/gltf-transform-job.ts` gains a sibling
default, `DEFAULT_GEOMETRY_DEEP_ANALYSIS_CUMULATIVE_TRIANGLE_BUDGET_PER_SOURCE
= 2,000,000` (four times the per-primitive default), for the new
source-level cumulative budget (§6 blocker E) -- same ownership rationale
as its sibling, same file, same reasoning for why it does not belong in
`packages/geometry`. **Both** defaults' doc comments (and this document's
own §6) now explicitly withdraw the prior, unsupported claim that
500,000 triangles is "comfortably inside" the job's 60s timeout: no
repeatable benchmark in this project's admitted validation environment
has measured that cost. Both remain PROVISIONAL technical safety guards
-- reasonable starting magnitudes, not numbers proven safe -- pending
real calibration under RSP-6G.

## 11. Workspace wiring

`packages/geometry` follows the exact existing per-package pattern:
`package.json` (`typecheck`/`lint`/`test`/`build` scripts,
`@retrostage-prep/{contracts,asset-semantics,inspection}` as its only
dependencies), `tsconfig.json` (extends `tsconfig.base.json`, mirrors
`packages/asset-semantics`/`packages/inspection`'s own shape). Root
`package.json`'s `typecheck`/`lint`/`test`/`build:packages` scripts and
`eslint.config.mjs`'s per-package `recommendedTypeChecked` block +
`languageOptions.parserOptions.project` block were both extended
additively, following every existing package's identical pattern (no
existing block edited). `apps/desktop/package.json` gained
`@retrostage-prep/geometry: workspace:*`, and
`third-party/dependency-baseline.json` gained the corresponding
governed-manifest entry (zero new *third-party* dependency -- this is an
internal workspace edge, recorded the same way every other
`@retrostage-prep/*` workspace dependency already is in that file).
`pnpm-workspace.yaml`'s existing `packages/*` glob already covers the new
package; no change was needed there.

**CORR1:** `packages/intake/package.json` gains a second, symmetrical
workspace edge -- `@retrostage-prep/geometry: workspace:*` -- since
CORR1-A/B move real deep-analysis invocation into `gltf-transform-
worker.ts`, which lives in `packages/intake`. The same governed-manifest
discipline applies: `third-party/dependency-baseline.json` gains a
matching entry under `packages/intake/package.json`'s manifest section
(alphabetically placed before the existing `@retrostage-prep/
asset-semantics` entry), recorded the same way as the pre-existing
`apps/desktop/package.json` entry, and `verify:dependency-baseline`
passes with both entries present. This remains zero new *third-party*
dependency -- still purely an internal `@retrostage-prep/*` workspace
edge -- so it does not touch `third-party/dependency-baseline.json`'s
third-party-admission rules, only its existing workspace-dependency
bookkeeping convention. Per CORR1 §10: this addition is a new package.json
workspace dependency, so the pinned owner pnpm environment is expected to
update `pnpm-lock.yaml` accordingly; the lockfile was not hand-edited as
part of this task (see the CORR1 final report's Workspace/Lockfile State
section).

**CORR2:** adds zero new workspace edges and zero new dependencies of any
kind (an explicit CORR2 constraint). `pnpm-lock.yaml` is unchanged by
this correction. The one `third-party/dependency-baseline.json` edit
CORR2 makes is a text-only correction, not a new/changed dependency
entry: `apps/desktop/package.json`'s pre-existing `@retrostage-prep/
geometry` entry's `role` text previously said that dependency "provides
analyzeGeometrySemantics()/GeometrySemanticReport ... for the read-only
geometry-health projection" in `apps/desktop/src/renderer/
inspection-inventory.tsx` -- true before CORR1, but stale since: that
file has imported only TYPES from `@retrostage-prep/geometry` since
CORR1 moved execution into `gltf-transform-worker.ts` (§1/§7), and never
calls `analyzeGeometrySemantics()` itself. The role text is corrected to
say so explicitly; `version`, `dependencyClass`, and `upstream` are all
unchanged.
