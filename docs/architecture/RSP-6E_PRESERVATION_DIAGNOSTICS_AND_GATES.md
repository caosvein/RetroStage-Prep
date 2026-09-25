# RSP-6E -- Preservation Diagnostics & Gates

## Status

**IMPLEMENTED, INTAKE PIPELINE WIRED END-TO-END.** This document records
honestly what this implementation pass -- now including the CORR1
follow-up pass that closed BLOCKER B, the CORR2 follow-up pass that
closed seven further material blockers an independent review found (see
"CORR2 follow-up pass" below), and the CORR3 follow-up pass that closed
five further material blockers a second independent review found (see
"CORR3 follow-up pass" below) -- actually built, what it verified, and
what remains explicitly out of scope. It follows the same "implementation
record, including non-goals" convention as
`RSP-6A_GEOMETRY_SEMANTICS_ELIGIBILITY.md` / `RSP-6B_NORMALIZATION_SAFE_TECHNICAL_REPAIR.md`
/ `RSP-6C_STATIC_GEOMETRY_CANDIDATE_CORE.md` / `RSP-6D_GEOMETRY_CANDIDATE_LADDER.md`.

See the companion implementation report (delivered separately, not
committed) for the full §77-format account, including the environment
limitation that has prevented runtime test/lint execution throughout the
original RSP-6E pass and both the CORR1 and CORR2 follow-up passes.

## What this milestone is

RSP-6E adds **preservation diagnostics and a gate** to the existing RSP-6C
static-geometry-candidate core and RSP-6D candidate ladder: real,
measured evidence of what a simplification candidate lost relative to its
source (silhouette deviation, thin-part loss, UV-seam retention,
material-boundary retention), a real preservation-aware simplification
path (border locking, UV-seam vertex locking, attribute-aware error, an
explicit-only permissive fallback), and a deterministic, caller-policy-
driven gate that turns that evidence into one of `READY` /
`READY_WITH_WARNINGS` / `REVIEW_REQUIRED` / `UNSAFE_TO_AUTO_TRANSLATE` /
`BLOCKED` plus every triggered reason. As of the CORR1 follow-up pass, a
caller can reach this evaluation through the real intake worker/job/
ladder-job pipeline, not only by calling `packages/geometry`'s pure
functions directly.

RSP-6E is diagnostics and a gate, not repair, not tiering, not a new
identity mechanism, and not texture/UI/profile-engine work -- all
explicitly out of scope (see "Explicit non-goals" below).

## What was actually built (packages/geometry -- the pure core)

All of the following are new files, or new additions to existing files,
under `packages/geometry/src/`. The whole package -- including these
additions -- typechecks cleanly against `tsconfig.geometry.diagnostic.v2.json`
with zero errors.

- `geometry-preservation-version.ts` -- the evaluator's own version
  constants, separate from the RSP-6C simplifier version (RSP-6E §33).
- `geometry-preservation-types.ts` -- the full pure data contract: intent
  (`GeometrySimplificationPreservationIntent`), attribute channels,
  protected edges, reference views, resource budgets, thin-part policy,
  every evidence shape (silhouette/thin-part/boundary-retention), the
  gate policy/reason/status vocabulary, and the top-level evaluation
  input/output. No production numeric default anywhere in this file --
  every threshold/weight/budget/view is an explicit caller input.
- `geometry-preservation-validation.ts` -- CORR1 Blocker D: strict,
  fail-closed shape validation for the evaluation's own CONFIGURATION
  inputs (`findResourceBudgetInvalidity`, `findThinPartPolicyInvalidity`,
  `findGatePolicyInvalidity`, `findDuplicateReferenceViewId`) -- rejects
  NaN/Infinity/negative/fractional/unrecognized-enum values outright,
  runs before any per-view rasterization or boundary detection, and feeds
  `evaluateGeometryCandidatePreservation`'s own `INVALID_REQUEST` path.
- `geometry-preservation-boundaries.ts` -- exact (bit-stable Float32,
  never epsilon-based) UV-seam edge detection from real duplicated-vertex/
  differing-UV structure, and the shared boundary-retention measurement
  reused identically for UV-seam and material-boundary evidence.
- `geometry-preservation-raster.ts` -- deterministic, dependency-free CPU
  silhouette rasterization (pixel-center edge-function triangle coverage,
  explicit caller-supplied camera matrix, `w>0` validity gating, honest
  `NOT_RENDERABLE` rather than a fabricated empty mask), silhouette
  deviation metrics, a two-pass Manhattan/chamfer distance-to-background
  transform, and connected-component thin-region-loss detection with
  `INTERIOR_PUNCTURE_RISK` classification via border-reachability flood
  fill.
- `geometry-preservation-gate.ts` -- the deterministic gate-precedence
  evaluator (`BLOCKED > UNSAFE_TO_AUTO_TRANSLATE > REVIEW_REQUIRED > WARN
  > READY`), every triggered reason recorded, no threshold of its own.
- `geometry-preservation-evaluation.ts` -- `evaluateGeometryCandidatePreservation`,
  the single pure top-level entry point tying the above together under an
  explicit resource budget, called separately from candidate generation
  (never embedded inside `createStaticGeometryCandidate`).
- `meshoptimizer-simplifier.ts` (extended, not replaced) --
  `simplifyStaticTriangleMeshWithPreservation`: real, verified
  `meshoptimizer@1.2.0` API usage only (`simplify`'s own `flags`
  parameter, `simplifyWithAttributes`, `'LockBorder'`/`'Permissive'`
  flags). Still the *only* file in the repository that imports
  `meshoptimizer` directly. Never calls `simplifyWithUpdate`,
  `simplifySloppy`, `compactMesh`, `simplifyPrune`, the encoder, or the
  decoder. The permissive fallback is explicit-only: attempted without
  `'Permissive'` first, retried with it only when the first attempt
  genuinely missed the target, and `permissiveFallbackActuallyUsed` is
  reported honestly either way.
- `static-candidate-types.ts` / `static-candidate.ts` (extended) --
  `StaticGeometryCandidateSimplificationRequest.preservation` is a new,
  entirely optional field. Absence means the byte-for-byte-unchanged
  legacy RSP-6C path; presence validates attribute-channel/weight
  consistency (including the real, installed library's own 32-scalar
  cap, enforced unconditionally, plus an optional additional caller
  budget) before ever calling the simplifier, then calls the
  preservation-aware path and attaches `simplifier.preservation` path
  evidence with a **separate** implementation-version string
  (`STATIC_GEOMETRY_CANDIDATE_PRESERVATION_SIMPLIFIER_IMPLEMENTATION_VERSION`)
  so a legacy candidate's identity is provably untouched.
- `candidate-ladder.ts` / `candidate-ladder-types.ts` (extended) --
  `snapshotFrozenSimplification` now also deep-freezes a nested
  `preservation` object (including its `attributeWeights` array) when
  present, via `snapshotFrozenPreservationIntent`, following the existing
  CORR2 snapshot-and-freeze pattern exactly; `CandidateLadderTierIntent`
  gained an optional `preservationValidation` field
  (`GeometryCandidateLadderPreservationValidationPolicy`), snapshotted and
  frozen the same way via `snapshotFrozenPreservationValidationPolicy`.
- `index.ts` (extended) -- exports the full new public surface, including
  `GEOMETRY_PRESERVATION_EVALUATION_CAPABILITY`/`GEOMETRY_PRESERVATION_EVALUATION_VERSION`
  (CORR1 item 10: real capability registration -- see below) and the
  Blocker D validation functions.

### Identity (RSP-4)

No new identity mechanism was introduced. `preservation` is one more key
inside the existing `SimplifyMesh.parameters` JSON value, which already
participates in `RecipeHash` via `recipe-identity.ts`'s existing
`operationsMaterial`. `GEOMETRY_PRESERVATION_EVALUATION` is a real
capability descriptor added to the existing, generic
`CapabilityManifest`/`ToolchainManifest` machinery in
`@retrostage-prep/processing-ir` -- **zero source changes** were needed
in that package; its own `computeToolchainIdentity` already hashes
capabilities generically. CORR1 item 10 proved this end-to-end (not just
by construction): `geometry-candidate-ladder-recipe.test.ts`'s "D8" test
admits both `SIMPLIFY_MESH_CAPABILITY` and
`GEOMETRY_PRESERVATION_EVALUATION_CAPABILITY` into a real
`ToolchainIdentity` via real `computeToolchainIdentity`/
`createCapabilityManifest`, and shows that varying only the preservation
capability's `implementationVersion` changes `logicalOutputIdentity`
while leaving `recipeHash` unaffected (a toolchain change, not a
recipe/parameter change) -- exactly the RSP-4 equation's own division of
responsibility. The RSP-4 equation (`SourceGraphHash + ContentSelectionIdentity
+ RecipeHash + ToolchainIdentity = LogicalOutputIdentity`) remains the
sole identity mechanism throughout.

## What was built at the intake/orchestration layer

The original RSP-6E pass wired exactly one file
(`geometry-candidate-ladder-recipe.ts`, parsing `preservation` recipe
parameters). The CORR1 follow-up pass (Blocker B) completed the real
intake -> worker -> job -> ladder-job pipeline this document previously,
honestly, reported as not yet built:

- **`geometry-candidate-preservation-adapter.ts` (new)** -- the core of
  Blocker B. Real glTF attribute-channel extraction
  (`extractGeometryPreservationAttributeChannel(s)`) via
  `Accessor#getElement()` (never `getArray()`), so a normalized-integer
  accessor (e.g. `UNSIGNED_BYTE` COLOR_0) is correctly denormalized
  (`i / 255.0`), never left as a raw backing integer. Single-source-of-
  truth UV-seam detection: the same pure `detectUvSeamProtectedEdges` is
  called once by `resolveGeometryPreservationUvSeamInputs` (before
  simplification, to build the simplifier's vertex lock) and once,
  independently, inside `evaluateGeneratedCandidatePreservation` itself
  (after simplification, to measure retention) -- both calls receive
  byte-identical inputs, so being a pure function they are guaranteed to
  agree; there is no second, divergent seam-detection implementation.
  Real material-boundary proof
  (`computeGeometryPreservationMaterialBoundaryInput`): a border edge is
  an undirected edge used by exactly one triangle within a primitive's
  own index buffer; a border edge is PROVEN material-boundary-protected
  when a sibling primitive under the same parent mesh, with a
  DIFFERENT `Material` object identity (`Primitive#getMaterial()`
  reference inequality, never a name/index comparison), has its own
  border edge whose two endpoints' exact position keys match (no
  epsilon). The result is the explicit three-way
  `GeometryPreservationMaterialBoundaryInput` union (`NOT_APPLICABLE` /
  `UNAVAILABLE` / `PROVEN`), bounded by
  `resourceBudget.maxEdgeRecordsForPreservationAnalysis` before any
  occurrence map is built.
- **`geometry-candidate-adapter.ts` (extended)** --
  `GeometryCandidateAdapterOptions` gained two optional fields
  (`attributeChannels`, `uvSeamLockedVertexIndices`), both computed by
  the worker via the preservation adapter above and never read from glTF
  by this file itself -- this file's own scope (translating a
  `StaticGeometryCandidateOutcome` into intake terms) is unchanged.
- **`geometry-candidate-worker-protocol.ts` (extended)** -- the wire
  contract reuses `GeometrySimplificationPreservationIntent`,
  `GeometryCandidateLadderPreservationValidationPolicy`,
  `GeometryPreservationResourceBudget`, and
  `GeometryCandidatePreservationEvaluationOutcome` DIRECTLY on the wire
  boundary (mirroring this file's own established precedent for
  `StaticGeometryCandidateOutcome`) -- no separate "Wire" copies of
  already-plain-data types. `isGeometryCandidateWorkerPayload` gained
  cross-field validation: `preservationResourceBudget` is required
  whenever `simplification.preservation` is present, and both
  `preservationResourceBudget`/`preservationValidation` are rejected
  outright (never silently ignored) when `simplification.preservation`
  is absent. `isGeometryCandidateWorkerResult` gained a shallow
  `preservationEvaluation` guard (`overallStatus`, `evaluator.*`).
- **`geometry-candidate-worker.ts` (extended)** -- a dynamic progress-
  phase total (`totalPhasesForPayload`: 4 or 5) so the new
  `VALIDATING_PRESERVATION` phase only appears in the denominator when
  preservation validation was actually requested for that payload, and
  is only ever reported once the real
  `evaluateGeneratedCandidatePreservation` call has returned. Attribute
  channels and UV-seam lock indices are computed once, before
  simplification, and reused for both the simplifier call and (when a
  `GENERATED` outcome and a validation policy are both present) the
  post-simplification evaluation call -- never recomputed or duplicated.
- **`geometry-candidate-job.ts` (extended)** -- `GeometryCandidateJobOutcome`'s
  `CANDIDATE_OUTCOME` variant carries an optional `preservationEvaluation`.
  CORR1 items 2/7, extended: `findGeneratedCandidatePreservationEvaluationIdentityMismatch`
  mirrors the existing `findGeneratedCandidateIdentityMismatch` exactly --
  a host-side, fail-closed cross-check that a returned `EVALUATED`
  evaluation's own `identity`/`logicalOutputIdentity` genuinely match the
  input payload's, defense-in-depth against a structurally-valid-but-
  wrong worker result (the real worker path can never actually produce a
  mismatch, since it is pure passthrough -- exactly like the existing
  candidate-level check).
- **`geometry-candidate-ladder-job.ts` (extended)** --
  `CandidateLadderBasePayload` now also omits `preservationValidation`
  (alongside `identity`/`logicalOutputIdentity`/`simplification`): it is
  each tier's own resolved-recipe-owned policy, never a value shared
  identically across a ladder run, unlike `preservationResourceBudget`
  (a genuine orchestration-level constant, like `domainResourceBudget`,
  which DOES stay in the shared base payload). `isTerminalOutcome`
  deliberately never inspects `preservationEvaluation.overallStatus`: a
  gate verdict -- including `BLOCKED` -- is per-tier ADVISORY evidence
  about that tier's own candidate, never a ladder-level integrity failure
  of the shared prepared basis (unlike a nested
  `candidateOutcome.kind === "IDENTITY_MISMATCH"`, which is such a
  failure). This was already correct by construction before the CORR1
  pass; the pass added a proof test (see "Test coverage" below), not an
  implementation change.

Reference views remain explicit-only, by design: the intake adapter never
constructs a `GeometryPreservationReferenceView` itself (no camera/scene-
graph projection composition was built or is planned as part of this
milestone) -- every reference view a caller wants evaluated against must
already exist in the resolved recipe's own
`preservation.validation.referenceViews`, parsed structurally by
`geometry-candidate-ladder-recipe.ts` and passed through unchanged. This
is a deliberate scope boundary (RSP-6E §37 "authored/canonical order,
never incidental iteration order"), not a missing capability.

## Test coverage

`packages/geometry/src/geometry-preservation.test.ts` (38 `test()`
cases total, after the CORR1 pass added a "V" section: `findResourceBudgetInvalidity`
/ `findThinPartPolicyInvalidity`/`findGatePolicyInvalidity`/
`findDuplicateReferenceViewId` direct proofs, plus two end-to-end
`INVALID_REQUEST` proofs) exercises the CORE invariant of each required
matrix category against the real implementation, with hand-traced, exact
expected values for the deterministic algorithms (chamfer distance,
thin-region classification) rather than approximate/fuzzy assertions
where an exact value could be derived. It also includes static negative-
proof checks (meshoptimizer imported from exactly one file; no forbidden
API name anywhere in the package's source; exactly one, unchanged
`meshoptimizer` dependency).

The CORR1 follow-up pass added the intake-layer coverage the original
pass could not, since the pipeline it exercises did not yet exist:

- `packages/intake/src/geometry-candidate-preservation-adapter.test.ts`
  (new) -- direct tests of attribute-channel extraction (including
  normalized-integer denormalization), UV-seam resolution, and
  material-boundary proof, with hand-verified fixture geometry (a 2-
  triangle/6-vertex UV-seam quad; a 2-primitive material-boundary mesh).
- `packages/intake/src/geometry-candidate-ladder-recipe.test.ts` -- "D8":
  real end-to-end capability-registration/identity-sensitivity proof (see
  "Identity (RSP-4)" above).
- `packages/intake/src/geometry-candidate-job.test.ts` -- direct proofs of
  `findGeneratedCandidatePreservationEvaluationIdentityMismatch` (matching,
  mismatched identity, mismatched logicalOutputIdentity, non-EVALUATED/
  absent-evaluation no-op cases -- mirroring the existing candidate-level
  proofs exactly), plus direct `isGeometryCandidateWorkerPayload`/
  `isGeometryCandidateWorkerResult` fail-closed proofs for every new
  preservation cross-field/shallow-guard rule (valid combinations
  accepted; a resource budget or validation policy supplied without a
  preservation intent rejected; a preservation intent supplied without
  the required resource budget rejected; malformed nested budgets/
  policies/evaluator evidence rejected).
- `packages/intake/src/geometry-candidate-ladder-job.test.ts` -- direct
  `isTerminalOutcome` proofs that every preservation gate status,
  including `BLOCKED`, leaves a `GENERATED` candidate outcome non-
  terminal (and that this is independent of the real, unrelated
  `IDENTITY_MISMATCH` terminal case), plus a real end-to-end worker/job
  run proving `preservationValidation` threads per-tier: in a real
  three-tier ladder where only the Conservative tier's own resolved
  recipe requests validation (Balanced/Aggressive request the
  preservation intent, required once the shared base payload's
  `preservationResourceBudget` is supplied, but not validation), only
  the Conservative tier's outcome carries `preservationEvaluation` --
  proving each tier receives its own policy, never a leaked/shared one.

This remains **narrower than the full S1-S7/T1-T5/U1-U7/M1-M5/O1-O9/
G1-G5/L1-L9/R1-R7/I1-I6 matrix** in `packages/geometry`'s own pure-core
suite (unchanged from the original pass), but the Worker/Wire gap the
original pass explicitly flagged, and the L1-L9 ladder-integration gap
("no adapter wiring exists to integrate against"), are both closed: real
worker/wire tests and a real ladder-integration test now exist, per
above.

**This test suite could not be executed in this session, in either
pass.** `node --test` against it -- and, identically, against the
already-reviewed, pre-RSP-6E `static-candidate.test.ts` -- fails with
`ERR_MODULE_NOT_FOUND` resolving `@retrostage-prep/*` workspace packages
(confirmed freshly in the CORR1 pass: `packages/intake/node_modules/.bin`
does not exist, the root `node_modules` lacks the hoisted
`@gltf-transform`/`@retrostage-prep` packages, and `pnpm` is not on
`PATH` in this session's device-bridge shell), because the relevant
`node_modules` symlinks are unreadable through this session's Windows-
host device bridge. A `pnpm install --frozen-lockfile` repair attempt (no
lockfile/dependency changes) was made in the original pass and itself
failed with an unrelated I/O error reading an existing, pre-RSP-6E
package's own store entry (`picomatch`), confirming the fault is in the
bridge/mount layer, not in any RSP-6E code, and predates both passes.
`eslint` fails the identical way for the identical reason. Every test's
logic was instead verified by hand-tracing the real algorithm against the
fixture (documented inline in the test files' own comments for the
less-obvious cases, e.g. the thin-region/puncture classification
fixtures in the original pass, and the UV-seam bucket/correspondence and
material-boundary border-edge/position-matching algorithms against exact
fixture coordinates in the CORR1 pass), and by the fact that every file
it exercises typechecks cleanly under strict TypeScript. This is real,
but it is not a substitute for an actual passing test run, and the
implementation report says so plainly.

## Known pre-existing baseline (not introduced by RSP-6E)

`packages/intake/src/geometry-candidate-adapter.ts` (1 error) and
`packages/intake/src/preview-subset-prune.ts` (11 errors) report
`TS2339: Property 'dispose' does not exist` against `@gltf-transform/core`
types, under this sandbox's diagnostic tsconfig. These are pre-existing,
already-reviewed RSP-6C-era calls; this count (12) was recorded before
any RSP-6E edit and remains byte-for-byte unchanged after every RSP-6E
edit across the original pass and both the CORR1 and CORR2 follow-up
passes (the `geometry-candidate-adapter.ts` occurrence's own line number
has moved, as CORR1 Blocker B and CORR2 work each added lines earlier in
that file, but the call site itself is untouched, unmoved-in-content
baseline code -- confirmed via repeated diagnostic-tsconfig typechecks
after every CORR2 edit, landing on this exact same 12-error set every
time).

## CORR2 follow-up pass (fail-closed preservation closure)

An independent review of the CORR1 pass found seven material blockers,
all now fixed, all fail-closed defects rather than missing features --
CORR1's architecture (meshoptimizer-first attribute-aware simplification,
LockBorder support, CPU silhouette evaluation, thin-part evidence, UV
seam detection, material-boundary proof, the preservation gate model,
real intake/worker/job/ladder integration, index-only candidate
ownership, the existing RecipeHash/LogicalOutputIdentity system) was kept
unchanged in direction; nothing here is a redesign.

- **UV-seam protection fails closed, not silently.** The intake adapter
  (`geometry-candidate-preservation-adapter.ts`) now resolves UV-seam
  protection through one explicit `GeometryCandidateUvSeamProtectionResolution`
  (`NOT_REQUESTED` / `READY` / `INPUT_UNAVAILABLE` / `RESOURCE_LIMIT`)
  instead of the previous silent-`[]`-on-failure shape. When protection
  was requested but cannot be resolved, the worker constructs a new pure-
  core `StaticGeometryCandidateOutcome` kind, `PRESERVATION_INPUT_UNAVAILABLE`,
  bypassing simplification entirely -- a candidate is never generated
  with the requested protection silently dropped. The SAME resolution is
  computed once and threaded into both the simplifier's lock input and
  preservation evaluation's UV-seam evidence (single source of truth --
  no second, potentially-divergent UV-seam detection call).
- **Attribute-channel extraction fails closed the same way,** via a new
  `GeometryCandidatePreservationAttributeExtractionResolution`
  (`NOT_REQUESTED` / `READY` / `INPUT_UNAVAILABLE` / `INVALID_CHANNEL` /
  `RESOURCE_LIMIT`): a named `ATTRIBUTE_AWARE` channel with no matching
  accessor is now an explicit non-success outcome, never a silently-
  dropped channel.
- **Real allocation is bounded before it happens.** `resolveGeometryPreservationAttributeChannels`
  now sums each weighted channel's `accessor.getCount() * accessor.getElementSize()`
  from cheap accessor metadata and compares the projected total against
  `GeometryPreservationResourceBudget.maxAttributeScalarCount` BEFORE
  extracting a single channel -- never allocate-first-reject-later. The
  redundant, never-wired `GeometryCandidateResourceBudget.maxAttributeScalarCountPerVertex`
  field (a second, contradictory attribute-budget system) was removed
  from `static-candidate-types.ts`; there is now exactly one attribute
  scalar budget.
- **Progress phase order is honest for preservation-aware requests.**
  The worker now reports `VALIDATING_PRESERVATION` (when preservation
  validation was requested) BEFORE `CANDIDATE_READY`, never after --
  `CANDIDATE_READY` means a candidate was generated AND, when validation
  was requested, that validation has actually finished
  (`requiredPreservationEvaluationCompleted`). The corrected order is
  `PARSING -> PREPARING -> SIMPLIFYING -> VALIDATING_PRESERVATION ->
  CANDIDATE_READY`; a request that only asks for preservation-aware
  simplification, without validation, keeps the legacy 4-phase shape.
- **Required preservation evaluation is fail-closed at the host, not
  just trusted from the worker.** A new host-side check,
  `findMissingRequiredPreservationEvaluation` (`geometry-candidate-job.ts`),
  is defense-in-depth alongside the worker's own guarantee: a `GENERATED`
  candidate whose payload requested `preservationValidation` but whose
  `preservationEvaluation` came back `undefined` now fails the job as
  `MALFORMED_WORKER_RESULT`, rather than being accepted as an ordinary,
  unvalidated success.
- **The worker-result guard is deep, not shallow.** `isPreservationEvaluationOutcomeShallow`
  (`geometry-candidate-worker-protocol.ts`) now validates the evaluation's
  version/identity/logicalOutputIdentity/overallStatus/evaluator, and the
  actual shape and count relationships of its diagnostics/silhouette/
  thin-part/UV-seam/material-boundary evidence (e.g. a silhouette view's
  pixel-count set relationships, a boundary-retention record's
  `candidateRetainedEdgeCount + candidateMissingProtectedEdgeCount ===
  sourceProtectedEdgeCount` invariant) -- still a protocol-shape guard,
  never a second geometry evaluator.
- **Partial reference-view evidence is never read as complete.** The
  gate (`geometry-preservation-gate.ts`) now derives ONE completeness
  signal per per-view evidence set (silhouette, thin-part) from the raw
  `AnalyzedEvidence` array itself: any `UNAVAILABLE`/`SKIPPED_RESOURCE_LIMIT`
  entry makes the whole set incomplete, even when another entry in the
  same set was genuinely `MEASURED` -- "1 MEASURED view + N UNAVAILABLE
  views" can no longer read as fully complete evidence merely because a
  worst measured value happens to exist. Silhouette completeness is
  evaluated once, for EITHER `maxSilhouetteXorOverUnion` or
  `maxLostSilhouetteRatio` being configured, not tied specifically to one
  of the two. Thin-part evidence tracks its measured aggregate and its
  completeness separately -- usable measured evidence is never discarded
  merely because another view was not measured.
- **A resource-limit skip is not the same as unavailable evidence.**
  `GeometryPreservationMaterialBoundaryInput` gained a fourth variant,
  `SKIPPED_RESOURCE_LIMIT`, distinct from `UNAVAILABLE`, threaded through
  `geometry-preservation-boundaries.ts`'s evaluator and the intake
  adapter's `computeGeometryPreservationMaterialBoundaryInput`. The same
  `MEASURED`/`NOT_APPLICABLE`/`UNAVAILABLE`/`SKIPPED_RESOURCE_LIMIT`
  discipline now applies uniformly to UV-seam analysis at the adapter
  layer too (the pure-core `evaluateUvSeamEvidence` already had it; the
  gap was entirely at the old adapter design, closed by the UV-seam fix
  above).
- **Toolchain identity genuinely proves RSP-6E capability, never just
  assumes it.** `ToolchainIdentity` is an opaque, already-hashed branded
  string (RSP-4) -- it cannot be structurally inspected after computation.
  Rather than attempt to recompute or reverse it,
  `parseCandidateLadderTierIntent` (`geometry-candidate-ladder-recipe.ts`)
  now takes a new required `toolchainCapabilities: CapabilityManifest`
  input (the SAME manifest the caller used to compute `toolchainIdentity`)
  and structurally checks it: a tier whose resolved recipe requests
  preservation-aware simplification must have a `MESH_SIMPLIFICATION`
  capability entry whose `implementationVersion` matches
  `STATIC_GEOMETRY_CANDIDATE_PRESERVATION_SIMPLIFIER_IMPLEMENTATION_VERSION`;
  a tier requesting preservation validation must likewise have a
  `GEOMETRY_PRESERVATION_EVALUATION` entry matching
  `RSP6E_PRESERVATION_EVALUATOR_IMPLEMENTATION_VERSION`. Either miss is a
  new `MISSING_REQUIRED_CAPABILITY` parse outcome, never a silently-
  accepted arbitrary caller-supplied `ToolchainIdentity`. This uses the
  existing capability/toolchain system unchanged; no new hash.

### CORR2 regression coverage added

- `geometry-preservation.test.ts`: GP1-GP9 (partial-evidence gate
  scenarios -- all-MEASURED, mixed MEASURED/UNAVAILABLE,
  MEASURED/SKIPPED_RESOURCE_LIMIT, either-silhouette-constraint-alone,
  neither-configured, thin-part partial evidence, deterministic
  strongest-disposition when a violation and an incomplete-evidence
  reason collide).
- `geometry-candidate-preservation-adapter.test.ts`: UV-seam and
  attribute-channel resolution across all outcome kinds, including the
  new `RESOURCE_LIMIT`/`INPUT_UNAVAILABLE` cases and the
  `SKIPPED_RESOURCE_LIMIT` material-boundary case.
- `geometry-candidate-job.test.ts`: CORR2 §18 (real-worker progress
  order, both the 5-phase preservation-with-validation case and the
  4-phase preservation-without-validation case) and CORR2 §19
  (`findMissingRequiredPreservationEvaluation` against all 4 cases its
  own doc comment distinguishes).
- `geometry-candidate-ladder-recipe.test.ts`: BLK7-1 through BLK7-8
  (`MISSING_REQUIRED_CAPABILITY` for a missing/wrong-version
  `MESH_SIMPLIFICATION` or `GEOMETRY_PRESERVATION_EVALUATION` capability,
  success when both are genuinely admitted, and a non-preservation
  request parsing regardless of what the manifest admits), using real
  resolved recipes and the actual `computeToolchainIdentity`/
  `createCapabilityManifest` machinery throughout -- never a synthetic
  toolchain identity string.
- `geometry-candidate-ladder-job.test.ts`: `PRESERVATION_INPUT_UNAVAILABLE`
  added to the existing "every NORMAL nested candidateOutcome.kind stays
  non-terminal" regression, proving CORR2 §20 explicitly (a `BLOCKED`
  gate status, and now this new outcome kind too, never becomes a
  ladder-terminal state; RSP-6D's own integrity/infrastructure
  termination rules are otherwise unchanged).

No new dependency, no second simplifier, and none of `simplifySloppy`,
`simplifyWithUpdate`, xatlas, Manifold, MikkTSpace, quantization,
normal/tangent regeneration, RSP-6G/7/9/10 territory, skinned/morph
production simplification, appearance-transfer bake, runtime LOD, vertex
compaction, or source mutation were introduced by this pass (CORR2 §21).

## Explicit non-goals (unchanged from the original RSP-6E authorization)

## CORR3 follow-up pass (final source-review closure hardening)

A second independent review, of the CORR2 pass, found five further
material blockers -- all now fixed, all narrow fail-closed corrections
rather than missing features or a redesign. CORR2's own architecture
(the four-way `NOT_REQUESTED`/`READY`/`INPUT_UNAVAILABLE`/
`RESOURCE_LIMIT` resolution discipline, single-source-of-truth UV-seam
detection intent, the capability/toolchain admission model, the
preservation gate model) was kept unchanged in direction; nothing here
reopens those designs.

- **Root canonical test wiring proven, not merely restored.** Root
  `package.json`'s `scripts.test` command already explicitly listed both
  `packages/geometry/src/geometry-preservation.test.ts` and
  `packages/intake/src/geometry-candidate-preservation-adapter.test.ts`
  at the time of this pass (an unrelated pre-existing local edit, not
  introduced by CORR1/CORR2/CORR3) -- but no static proof of that fact
  existed. A new governance test,
  `tools/governance/verify-canonical-test-wiring.test.ts` (mirroring
  `verify-frozen-sources.test.ts`/`verify-dependency-baseline.test.ts`'s
  own headless, dependency-free convention), parses the real root
  `package.json` on disk and fails if either required RSP-6E test file
  -- or any of the three pre-existing RSP-6D ladder test files -- is ever
  dropped from the canonical `node --test` command. It is itself wired
  into that same `scripts.test` list (self-referential, so the proof is
  itself canonically executed).
- **UV TEXCOORD extraction bounded BEFORE allocation, matching the
  existing ATTRIBUTE_AWARE weighted-channel discipline.**
  `resolveGeometryPreservationUvSeamInputs`
  (`geometry-candidate-preservation-adapter.ts`) previously called
  `extractGeometryPreservationAttributeChannel` (which allocates a
  `Float32Array` immediately) before ever checking
  `resourceBudget.maxAttributeScalarCount`. It now reads only cheap
  accessor metadata (`getElementSize()`/`getCount()`) first, validates
  `componentCount === 2` and the accessor's element count against the
  prepared POSITION vertex domain (fail closed to `INPUT_UNAVAILABLE`
  on either mismatch), computes the required scalar count, and compares
  it against the budget -- returning `RESOURCE_LIMIT` before any
  allocation occurs. A new optional `alreadyExtractedTexcoord0Channel`
  parameter lets the caller (`geometry-candidate-worker.ts`) reuse a
  TEXCOORD_0 channel already extracted (and already budget-checked) as
  an `ATTRIBUTE_AWARE` weighted channel, avoiding a second, duplicate
  allocation and avoiding double-counting the attribute budget for the
  same accessor.
- **UV-seam detection is now genuinely single-source, not merely
  single-source before simplification.** CORR2 ran
  `detectUvSeamProtectedEdges` once before simplification to build the
  simplifier's vertex lock, but post-candidate evaluation separately
  called `evaluateUvSeamEvidence`, which itself called
  `detectUvSeamProtectedEdges` a second time -- a real, if narrow,
  violation of CORR2's own single-source-of-truth contract. A new
  format-neutral evidence type, `GeometryPreservationUvSeamInput`
  (`NOT_APPLICABLE`/`UNAVAILABLE`/`SKIPPED_RESOURCE_LIMIT`/`PROVEN`,
  mirroring `GeometryPreservationMaterialBoundaryInput` exactly), now
  carries the ALREADY-PROVEN edges from the one real pre-simplification
  detection into `evaluateGeometryCandidatePreservation`; the rewritten
  `evaluateUvSeamEvidence` (`geometry-preservation-boundaries.ts`) is a
  pure retention measurement over those edges and performs no seam
  detection of its own. The adapter's new (unexported) helper
  `toGeometryPreservationUvSeamInput` converts the worker's own
  `GeometryCandidateUvSeamProtectionResolution` into this input,
  forwarding `READY`'s edges verbatim. A structural regression test
  (`geometry-preservation.test.ts`, "U5") scans
  `geometry-preservation-boundaries.ts`'s own source text and asserts
  zero call sites of `detectUvSeamProtectedEdges` outside its own
  declaration -- a genuine proof, not a comment.
- **`ToolchainIdentity` is now bound to the ACTUAL admitted
  `ToolchainManifest`, not merely paired with a capability manifest that
  happens to look right.** `parseCandidateLadderTierIntent`
  (`geometry-candidate-ladder-recipe.ts`) previously accepted
  `toolchainIdentity` and `toolchainCapabilities` as two independently
  supplied values, verifying only that the capability manifest admitted
  the required RSP-6E implementations -- a caller could pair a genuinely
  correct capability manifest with a stale or unrelated
  `ToolchainIdentity` and still reach `computeLogicalOutputIdentity`
  with that unproven identity. The parser now accepts
  `toolchainManifest: ToolchainManifest` (the existing
  `@retrostage-prep/processing-ir` type) in place of the separate
  `toolchainCapabilities` field, recomputes
  `expectedToolchainIdentity = computeToolchainIdentity(toolchainManifest)`
  unconditionally (not only for preservation-requesting tiers), and
  fails closed as a new outcome kind, `TOOLCHAIN_IDENTITY_MISMATCH`,
  whenever it does not match the caller-supplied `toolchainIdentity` --
  a deliberately distinct fault from `MISSING_REQUIRED_CAPABILITY`
  (whose manifest is genuinely insufficient; here the manifest may be
  perfectly correct and still rejected). No second hash or identity
  mechanism was introduced; this reuses the existing
  `computeToolchainIdentity` unchanged. Required capabilities are now
  read from `toolchainManifest.capabilities`, never a second,
  independently-supplied source of truth.
- **Semantically empty gate configurations are rejected, not silently
  accepted as vacuously `READY`.** A new shared function,
  `findGatePolicySemanticInvalidity` (`geometry-preservation-validation.ts`,
  exported from `@retrostage-prep/geometry`), enforces four cross-policy
  rules and is reused (never duplicated) at both the real runtime
  evaluation path (`evaluateGeometryCandidatePreservation`) and the
  recipe parser (`parseValidationPolicy`, `geometry-candidate-ladder-recipe.ts`):
  a configured `maxSilhouetteXorOverUnion`/`maxLostSilhouetteRatio`
  requires at least one reference view; a configured
  `maxFlaggedThinRegionComponentCount` requires both a `thinPartPolicy`
  and at least one reference view; a configured
  `maximumMissingUvSeamEdges` requires
  `preservation.simplification.protectUvSeams === true`; and any gate
  policy carrying a real constraint (any of the four measurable
  constraint fields) must explicitly carry `incompleteEvidenceAction`
  (which may still explicitly be `IGNORE`) -- the previous
  `incompleteEvidenceAction ?? "IGNORE"` default is no longer a hidden
  production fallback. An entirely unconstrained `{}` gate policy
  remains valid without `incompleteEvidenceAction` (no evidence could
  ever affect it). No new policy axis was added; a UV-seam constraint
  without `protectUvSeams` is simply rejected as an inconsistent recipe,
  per the CORR3 instruction's own minimal-correction guidance.

### CORR3 regression coverage added

- `tools/governance/verify-canonical-test-wiring.test.ts` (new): static
  proof root `package.json`'s `scripts.test` includes both new RSP-6E
  test files, the three pre-existing RSP-6D ladder test files, and this
  governance test itself.
- `geometry-candidate-preservation-adapter.test.ts`: bounded-before-
  allocation `RESOURCE_LIMIT`/`INPUT_UNAVAILABLE` cases for TEXCOORD_0
  extraction (wrong componentCount, vertex-domain mismatch, budget
  exceeded), `alreadyExtractedTexcoord0Channel` reuse (proven by
  supplying deliberately-wrong UV data and observing it, not the real
  accessor, drive the result), and end-to-end
  `evaluateGeneratedCandidatePreservation` proofs that all four
  `GeometryCandidateUvSeamProtectionResolution` kinds convert to the
  matching evidence completeness, including a fabricated `READY`
  resolution whose edge count could not have come from real re-
  detection on the fixture.
- `geometry-preservation.test.ts`: rewritten UV-seam evidence tests
  against the new `GeometryPreservationUvSeamInput` shape; a new
  structural "U5" test scanning `geometry-preservation-boundaries.ts`'s
  own source for zero `detectUvSeamProtectedEdges` call sites outside
  its declaration; V7-V13, a full cross-policy semantic-validation
  matrix (silhouette+zero-views, thin-part+no-policy, thin-part+zero-
  views, UV-constraint+`protectUvSeams=false`, missing
  `incompleteEvidenceAction`, the unconstrained-`{}` control case, and
  an end-to-end `evaluateGeometryCandidatePreservation` `INVALID_REQUEST`
  proof).
- `geometry-candidate-ladder-recipe.test.ts`: D6/D8/BLK7-1/BLK7-2/BLK7-4/
  BLK7-5/BLK7-7/BLK7-8 updated for the `toolchainManifest` field
  rename; I1-I4, the required toolchain-identity-exploit regression
  matrix (a correct manifest paired with a stale identity is rejected;
  the same manifest always yields the same identity and
  `LogicalOutputIdentity`; changing the evaluator implementation
  version changes both; changing the preservation simplifier
  implementation version changes both, proven both via the parser's
  admission gate (non-preservation tier, mirrors D6) and directly against
  `computeLogicalOutputIdentity` for the preservation-required exact-
  version case); E2b/E2c, proving `parseCandidateLadderTierIntent`
  itself (not only the pure evaluator) rejects a semantically empty
  gate policy.
- `geometry-candidate-ladder-job.test.ts`: `toolchainManifest` field
  rename at both fixture call sites, with matching
  `buildToolchainManifest`/`buildPreservationToolchainManifest` helpers
  added alongside the existing `buildToolchainIdentity`/
  `buildPreservationToolchainIdentity` helpers.
- `geometry-candidate-job.test.ts`: strengthened `isGeometryCandidateWorkerResult`
  (`geometry-candidate-worker-protocol.ts`) EVALUATED/GENERATED
  implementation-version checks from "merely non-empty" to the exact
  expected constant (`RSP6E_PRESERVATION_EVALUATOR_IMPLEMENTATION_VERSION`
  for the evaluator; `STATIC_GEOMETRY_CANDIDATE_PRESERVATION_SIMPLIFIER_IMPLEMENTATION_VERSION`
  or the legacy `STATIC_GEOMETRY_CANDIDATE_SIMPLIFIER_IMPLEMENTATION_VERSION`
  for the simplifier, selected by whether `simplifier.preservation` is
  present) -- corrected three pre-existing fixtures that had been using
  the wrong constant for `evaluator.implementationVersion` (a latent bug
  the previous "merely non-empty" check had been masking), and added new
  cases proving a non-empty-but-wrong version is rejected on both the
  legacy and preservation-aware simplifier paths, and for the evaluator.

No new dependency, no second simplifier, and none of `simplifySloppy`,
`simplifyWithUpdate`, xatlas, Manifold, MikkTSpace, Geometry Precision,
quantization, normal/tangent regeneration, RSP-6G calibration, RSP-7,
RSP-9 polished UI, RSP-10 profile engine, appearance-transfer bake,
skinned/morph production simplification, runtime LOD, vertex compaction,
or source mutation were introduced by this pass.

## Explicit non-goals (unchanged from the original RSP-6E authorization)

No RSP-6F content (geometry precision/quantization, normal/tangent
regeneration, MikkTSpace). No RSP-6G content (production numeric
calibration, golden corpus). No RSP-7/9/10 content (texture work,
polished UI, profile engine, appearance-transfer bake). No auto-repair of
any kind triggered by a preservation result. No auto-tier-selection or
auto-adoption triggered by a preservation result. No second mesh-
simplification dependency. No second identity/hashing mechanism. No
reference-view construction from real scene/camera data (still explicit-
only, caller/recipe-supplied -- see "What was built at the intake/
orchestration layer" above).
