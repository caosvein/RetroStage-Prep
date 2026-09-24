# RSP-6C: Static Geometry Candidate Core

RSP-6C is the first real, topology-changing static-geometry simplification
slice: a bounded, index-only, `meshoptimizer`-baseline triangle-count
reduction over an already RSP-6B-prepared vertex domain, producing a
**derived, never-auto-adopted candidate** with honest before/after
metrics. It builds directly on RSP-6A (geometry semantic
analysis/eligibility) and RSP-6B (safe coordinate normalization and
conservative technical repair) — see
`docs/architecture/RSP-6A_GEOMETRY_SEMANTICS_ELIGIBILITY.md` and
`docs/architecture/RSP-6B_NORMALIZATION_SAFE_TECHNICAL_REPAIR.md` for
those layers' own design.

This document assumes familiarity with both of those and does not repeat
their reasoning; it focuses on what RSP-6C adds.

---

## 1. Ownership boundaries

- **`packages/geometry`** (`static-candidate.ts`, `static-candidate-types.ts`,
  `static-candidate-version.ts`, `meshoptimizer-simplifier.ts`): the pure,
  synchronous static-geometry-candidate core. This is the **only** package
  in the repository with a `meshoptimizer` dependency, and
  `meshoptimizer-simplifier.ts` is the **only** module within it that
  imports `meshoptimizer` (and only the `meshoptimizer/simplifier`
  subpath — see `docs/dependency-admission/RSP-6C_MESHOPTIMIZER_ADMISSION.md`).
  No Electron/React/Babylon/DOM dependency; no filesystem access; no
  glTF-Transform `Document` or other third-party/native runtime object in
  any exported contract.
- **`packages/intake`** (`geometry-candidate-adapter.ts`,
  `geometry-candidate-worker-protocol.ts`, `geometry-candidate-worker.ts`,
  `geometry-candidate-job.ts`, `geometry-candidate-operation-definition.ts`):
  the real glTF format adapter, worker/job/protocol trio, and
  processing-ir operation definition. This is the **6th** such
  worker/job/protocol trio in `packages/intake` (after validator,
  gltf-transform, large-source, preview-subset-prune, and RSP-6B's own
  geometry-preparation trio), deliberately mirroring RSP-6B's own file
  shape rather than inventing a new one.
- **`packages/processing-ir`**: unmodified. RSP-6C consumes its existing
  `createProcessingOperationDefinition`/`createInvalidationTags`/
  `createPreconditionRequirement`/`computeToolchainIdentity`/
  `computeLogicalOutputIdentity` machinery exactly as RSP-6B does — no
  new processing-ir primitive was needed.
- **`packages/translation-core`**: unmodified. `RecipeHash` already hashes
  over each operation's `parameters` field generically
  (`recipe-identity.ts`) — `SimplifyMesh`'s `targetTriangleCount`/
  `targetError` request parameters participate in `RecipeHash`
  automatically, with no RSP-6C-specific code in that package.

---

## 2. The index-only simplification model (read this before anything else)

**RSP-6C reduces the INDEX BUFFER ONLY. The vertex domain is never
changed.** This is the single most important semantic fact about this
milestone, and it inverts an instinct every other operation in this
codebase reinforces (RSP-6B's own safe technical cleanup *does* compact
the vertex domain when it removes genuinely unreferenced vertices).

Concretely: `candidateStoredVertexCount === preparedVertexCountBeforeSimplification`
always holds for a `GENERATED` candidate. What changes is
`candidateTriangleCount < preparedTriangleCountBeforeSimplification`
(strictly, when a reduction actually occurred) and, consequently,
`candidateReferencedVertexCount` (the count of vertex indices the *new*,
shorter index buffer actually touches) may be **less** than
`candidateStoredVertexCount` — the simplified index buffer may stop
referencing some vertices without the vertex *stream itself* shrinking.
This is correct, expected, and reported as two separate metrics
(`candidateStoredVertexCount` vs. `candidateReferencedVertexCount`) rather
than conflated into one number.

Why: `meshoptimizer`'s baseline `simplify()` call operates purely on the
index buffer against a fixed positions array; it was deliberately never
paired with a `compactMesh()`/vertex-remap call in this milestone (see
`docs/dependency-admission/RSP-6C_MESHOPTIMIZER_ADMISSION.md` §2 for the
full list of methods this admission never calls). Vertex compaction is
explicitly out of RSP-6C's scope (§21 of the governing specification) —
a real product LOD ladder or export-time compaction pass is future work,
not something this milestone silently does as a side effect.

---

## 3. Data flow

```
 RSP-6A                RSP-6B                          RSP-6C
 ------                ------                          ------
 geometry        prepareGeometryForPrimitive()   createStaticGeometryCandidate()
 semantic   -->   (coordinate normalize +   -->   (meshoptimizer baseline
 analysis          safe technical cleanup)         simplify, index-only)
                          |                                |
                  GeometryPreparationResult      StaticGeometryCandidateOutcome
                  (readyForDownstreamSimplification   (GENERATED | NO_REDUCTION |
                   fact + prepared vertex/            NOT_READY_FOR_SIMPLIFICATION |
                   triangle counts, carried            UNSUPPORTED_PRIMITIVE |
                   forward as evidence, not             RESOURCE_LIMIT |
                   re-derived)                          SIMPLIFIER_UNSUPPORTED |
                                                          INVALID_REQUEST |
                                                          IDENTITY_MISMATCH)
```

`createStaticGeometryCandidate` never re-implements RSP-6B's own
readiness/eligibility logic — it consumes the caller-supplied
`GeometryPreparationResult` as evidence, re-validates internal
consistency of that evidence (§5 below), and fails closed
(`NOT_READY_FOR_SIMPLIFICATION`) if the RSP-6B result does not actually
claim `readyForDownstreamSimplification`. The real worker path
(`geometry-candidate-worker.ts`) runs both stages back-to-back inside one
transient, worker-owned glTF-Transform `Document`, reusing
`prepareGeometryForPrimitive` directly rather than re-deriving its
result from scratch.

---

## 4. Request contract and identity binding

`StaticGeometryCandidateRequest` (`static-candidate-types.ts`) requires
the caller to supply, and `createStaticGeometryCandidate` re-validates
before doing any work:

- `identity`: a `GeometryAnalysisIdentity` (RSP-6A's own structural
  locator/identity type) that must **structurally match** the identity
  embedded in the supplied `geometryPreparationResult` — a mismatch fails
  closed as `IDENTITY_MISMATCH` before any buffer is even copied. This
  mirrors RSP-6B CORR3's own identity-binding hardening
  (`docs/architecture/RSP-6B_NORMALIZATION_SAFE_TECHNICAL_REPAIR.md` §18)
  rather than inventing a parallel mechanism.
- `geometryPreparationResult`: the real RSP-6B output — carries
  `readyForDownstreamSimplification` and the prepared vertex/triangle
  counts this milestone's own metrics are computed relative to.
- `mode` / `indexed`: must be `TRIANGLES` and `true` — anything else fails
  closed as `UNSUPPORTED_PRIMITIVE`. RSP-6C never attempts to simplify
  points, lines, strips, fans, or a non-indexed primitive.
- `simplification`: `{ targetTriangleCount, targetError }` — both
  explicit, caller-supplied, no hidden default and no product "preset"
  (a ladder of presets is RSP-6D's own future scope).
- `domainResourceBudget`: `{ maxInputVertexCount, maxInputTriangleCount }`
  — checked **before** any defensive buffer copy or simplifier
  initialization; exceeding it fails closed as `RESOURCE_LIMIT`.

Steps run in this fixed order (see `static-candidate.ts`'s own top-level
comment for the authoritative 12-step list): shape validation → identity
match → readiness check → mode/indexed check → prepared-metrics
consistency check → resource budget check → defensive copy → simplifier
readiness check → invoke `simplify()` → validate the returned buffer
(an internal invariant violation here throws, it is not a reportable
outcome — this would mean `meshoptimizer` itself misbehaved) → compute
metrics → decide `GENERATED` vs. `NO_REDUCTION`.

---

## 5. Outcome disposition semantics

`StaticGeometryCandidateOutcome` is an explicit discriminated union — no
outcome is ever inferred from a thrown exception for an *expected*
condition (per the standing "expected conditions are evidence, not
exceptions" rule this codebase follows throughout):

| Kind | Meaning |
|---|---|
| `GENERATED` | A real reduction occurred (`simplificationRemovedTriangleCount > 0`); carries the derived candidate. |
| `NO_REDUCTION` | The simplifier ran successfully but achieved zero triangle reduction (e.g. the target was already met, or the geometry has no further safe reduction available at the requested error bound) — not an error. |
| `NOT_READY_FOR_SIMPLIFICATION` | The supplied `GeometryPreparationResult` does not claim `readyForDownstreamSimplification`. |
| `UNSUPPORTED_PRIMITIVE` | Not indexed triangles. |
| `RESOURCE_LIMIT` | The domain resource budget was exceeded — checked before any buffer copy. |
| `SIMPLIFIER_UNSUPPORTED` | `MeshoptSimplifier.supported === false` in the current runtime. |
| `INVALID_REQUEST` | The request's own shape, or its prepared-metrics consistency, failed validation. |
| `IDENTITY_MISMATCH` | The supplied identity does not structurally match the supplied `GeometryPreparationResult`'s own identity (an addition beyond the governing specification's minimum required list, added for the same reason RSP-6B CORR3 added its own identity-binding hardening). |

A `GENERATED` candidate additionally passes pre-return validation:
index count > 0, index count is a multiple of 3, every index is an
integer within the stored vertex domain's range, the resulting triangle
count is ≤ the prepared triangle count, and a real topology reduction
genuinely occurred (never a vacuous "0 triangles removed" candidate
reported as `GENERATED`).

---

## 6. Metrics: RSP-6B baseline vs. RSP-6C's own simplification

`StaticGeometryCandidateMetrics` deliberately separates what RSP-6B
already changed (technical-cleanup baseline) from what RSP-6C itself
changed (its own simplification), rather than reporting one conflated
before/after pair:

```
preparedVertexCountBeforeSimplification     // RSP-6B's own output (baseline for this stage)
preparedTriangleCountBeforeSimplification   // RSP-6B's own output (baseline for this stage)
candidateStoredVertexCount                  // == preparedVertexCountBeforeSimplification (§2: never changes)
candidateReferencedVertexCount              // <= candidateStoredVertexCount (§2)
candidateTriangleCount                      // RSP-6C's own result
inputIndexCount / candidateIndexCount       // raw index-buffer lengths, before/after
simplificationRemovedTriangleCount          // prepared - candidate
simplificationReductionFraction             // removed / prepared
requestedTargetTriangleCount                // echoes the request, for audit
targetReached                               // candidateTriangleCount <= requestedTargetTriangleCount
meshoptimizerResultError                    // the library's own reported result error
```

This split exists so a caller (or a future reviewer) can always answer
"how much of this candidate's difference from the original source is
RSP-6B's safe cleanup, and how much is RSP-6C's lossy simplification?"
without re-deriving it from two separately-fetched result objects.

---

## 7. glTF adapter integration (`packages/intake`)

`geometry-candidate-adapter.ts`'s `createStaticGeometryCandidateForPrimitive`
reads a real glTF-Transform `Primitive`'s POSITION/index accessors. Its
ownership of those accessor arrays changed under CORR1 item 3 and is
documented here precisely because it is easy to describe wrong: the
adapter first checks the domain resource budget using only each
accessor's cheap, O(1) `getCount()` metadata (POSITION's count = vertex
count; the index accessor's count = raw index count) — rejecting an
over-budget request as `RESOURCE_LIMIT` **before either accessor's
backing array is ever materialized**. Only once that budget check
passes does it call `getArray()` and pass the resulting **live,
read-only accessor arrays directly** into `createStaticGeometryCandidate`
— the adapter itself makes no defensive copy. The pure core
(`static-candidate.ts`) makes the **one and only** defensive copy of
those buffers, immediately after its own request-shape/budget gates and
strictly before calling the third-party `simplify()` (see §4's step
list and §9 below) — never the source's own live backing storage past
that single copy point, and never copied twice. This ownership split
(cheap-metadata-gate in the adapter; the one real copy in the pure core)
is what CORR1 item 3 changed; before it, the adapter made its own
redundant copy ahead of the pure core's copy. It may optionally
(`applyCandidateToDocument`) apply the generated indices to a
**transient, worker-owned `Document`** — this exists solely to let a
candidate's structural validity be round-tripped through a real
NodeIO GLB write/read and independently re-verified, never to mutate any
source file or any primitive/material/attribute/transform/skin/morph data
other than the selected primitive's own index binding.

**CORR3 item 1 (BLOCKER fix):** a glTF `Accessor` may be shared by
multiple `Primitive`s' index slots, so this application step never calls
`setArray` on the primitive's existing index accessor in place — doing
so would silently mutate every *other* primitive that happens to
reference the same accessor, violating this adapter's own "never touch
an unrelated primitive" guarantee (§1). Instead it **clones** the index
accessor (`Property#clone()`, a real `@gltf-transform/core@4.5.0` API
returning an independent `Accessor` with its own copied backing array
and the same `Buffer` reference), writes the candidate's index buffer
onto that clone, and rebinds **only the selected primitive** to it via
`Primitive#setIndices()`. The original accessor — and any other
primitive still referencing it — is left byte-for-byte untouched. The
now-unbound original accessor is disposed only when, after the rebind,
it has no remaining non-`Root` consumer left
(`Property#listParents()`, filtered the same way `Property#detach()`
already filters internally — reusing glTF-Transform's own discipline
rather than inventing new disposal logic); if any other primitive still
references it, it is left fully intact and is never disposed. The real
worker (`geometry-candidate-worker.ts`) always passes
`applyCandidateToDocument: false`, since its transient `Document` is
discarded at the end of the job regardless.

A derived candidate is **never auto-adopted**. Nothing in this milestone
writes a candidate back into any source-of-truth asset; the outcome is
returned to the caller as evidence for a future decision (RSP-6D+), not
applied.

---

## 8. Worker / job / protocol trio

`geometry-candidate-worker.ts` runs inside a real
`@retrostage-prep/processing-jobs` worker thread
(`ProcessingJobRunner`/`runProcessingWorker`), reusing that existing
bounded-execution foundation rather than a third bespoke runner. Its
sequence, once per job: (1) one identity-binding check
(`createMeshStructuralLocator`/`createPrimitiveStructuralLocator`) before
either stage runs; (2) the real RSP-6B stage
(`prepareGeometryForPrimitive`); (3) the real RSP-6C stage
(`createStaticGeometryCandidateForPrimitive`). `geometry-candidate-job.ts`
is the host-side counterpart (`startGeometryCandidateJob`,
`DEFAULT_GEOMETRY_CANDIDATE_JOB_TIMEOUT_MS = 60_000`), supporting real
cancellation and timeout exactly like every other job in this repository,
and registered into `createIntakeTrustedWorkerEntrypoints()`
(`validator-job.ts`) alongside every other worker entrypoint.

`geometry-candidate-worker-protocol.ts` deliberately **reuses**
`GeometryPreparationResultWire` (RSP-6B's own wire type) and
`@retrostage-prep/geometry`'s own `StaticGeometryCandidateOutcome`/
`GeometryAnalysisIdentity` types directly, rather than re-declaring
parallel wire shapes — but deliberately **duplicates** the tiny
`toVertexRemapPlanWire()`/`fromVertexRemapPlanWire()` conversion helpers
and the `assertNoThirdPartyRuntimeObjects`/`assertStructuredCloneSafe`
test helpers, because importing `geometry-preparation-worker.ts` as a
value module would incorrectly re-trigger its own top-level
`runProcessingWorker()` call. This mirrors this codebase's own established
DRY-vs-duplicate judgment elsewhere: share plain data contracts, never
share a module whose import has a side effect.

The worker's plain-data result is runtime-validated by the host
(`isGeometryCandidateWorkerResult`) before being trusted — `Uint32Array`
is explicitly structured-clone-safe and allowed through; a `Map`, `Set`,
or any other non-structured-clone-safe / third-party runtime object is
not, and is asserted against directly in the job test suite.

---

## 9. Processing-ir integration: the `SimplifyMesh` operation

`packages/intake/src/geometry-candidate-operation-definition.ts` declares
the real `SimplifyMesh` `ProcessingOperationDefinition`:

| Field | Value | Why |
|---|---|---|
| `operationType` | `"SimplifyMesh"` | Reused, not invented — this is the literal string `@retrostage-prep/processing-ir`'s own `technical-repair.ts` doc comment already uses in its canonical worked example ("SimplifyMesh invalidates 'tangents' -> ..."). |
| `stage` | `TOPOLOGY` | Same stage as RSP-6B's `GeometrySafeTechnicalCleanup` — this operation changes triangle connectivity. |
| `semanticClass` | `BAKED_ASSET_OPERATION` | Matches every other geometry operation in this repository. |
| `implementationCapability` | `MESH_SIMPLIFICATION` | The real capability key a `CapabilityManifest` must admit; matches `StaticGeometryCandidateSimplifierEvidence.implementationCapability`. |
| `determinismClass` | `LOGICALLY_DETERMINISTIC` | Never `BITWISE_DETERMINISTIC` — reproducible given the same input on the same toolchain, but not independently proven byte-identical across every host. |
| precondition | `geometry.rsp6b.readyForDownstreamSimplification` | The one real RSP-6B readiness planning fact — deliberately not also re-requiring the upstream RSP-6A fact, since RSP-6B's own readiness semantics already require it transitively. |
| `onUnsatisfiedPrecondition` | `BLOCK` | Fail closed. |
| `invalidates` | `["geometryTriangleCount", "tangents", "topologyMetrics"]` | Opaque cache-staleness tags (open vocabulary), matched by **exact** membership — the stored *vertex* count is deliberately **not** invalidated (§2: it never changes). |
| `preserves` | `["positions", "normals", "tangents", "uvSets", "vertexColors", "customAttributes", "instancing"]` | Closed structural-feature vocabulary — the raw attribute streams remain byte-identical in the unchanged vertex domain. |
| `lossDimensions` | `["geometry", "silhouette", "uv"]` | Never claims zero loss; never claims to have *measured* silhouette/UV damage (that quantification is RSP-6E's future scope) — only that these dimensions are *possibly* affected. |

**`invalidates` and `preserves` both containing `"tangents"` is
deliberate, not contradictory:** the raw tangent attribute *values*
remain present, byte-for-byte, in the unchanged vertex domain
(`preserves`), while any *cached, tangent-basis-derived* data computed
from the *old* triangulation is stale now that topology changed
(`invalidates`). These are complementary vocabularies serving different
consumers (`preserves` describes the operation's own honesty about what
it drops; `invalidates` feeds `workspace-storage`'s cache-staleness
engine).

**CORR3 item 3: three distinct invalidation tags, three distinct
purposes.** `"geometryTriangleCount"` invalidates the specific
triangle-count cache/evidence this operation actually changes (§2).
`"topologyMetrics"` invalidates any **broader** topology-derived
evidence beyond that one count — the canonical Source 18 S9 tag for
exactly this kind of operation (`invalidation.ts`'s own doc comment),
and not something the narrower triangle-count tag can substitute for,
since `evaluateDeclaredInvalidation` matches by **exact** tag
membership, never prefix or category. `"tangents"` invalidates
tangent-*basis*-derived evidence, as already explained just above.
`"geometryVertexCount"` remains **valid** (never invalidated) because
RSP-6C is index-only and never compacts or remaps the stored vertex
domain (§2/§4/§21) — only `GeometrySafeTechnicalCleanup` (RSP-6B)
legitimately invalidates it.

**A planner-level precondition is not a substitute for the worker's own
runtime re-check.** `geometry-candidate-worker.ts` always re-validates
the actual supplied `GeometryPreparationResult`'s own
`readyForDownstreamSimplification` field at execution time, independent
of whatever a planner decided was true when the plan was resolved.

### Same-stage ordering is the recipe author's responsibility, not the planner's

**Empirically confirmed finding** (via
`geometry-candidate-operation-definition.test.ts`'s own end-to-end
pipeline test): `resolveAssetTranslationPlan`'s stage-ordering sort is a
**stable sort by stage number only**. It correctly guarantees every
`NORMALIZE`-stage operation precedes every `TOPOLOGY`-stage operation
regardless of authored order — but it does **not** reorder two operations
that share the same stage; their relative order in the resolved plan is
whatever order they were authored in the recipe. This means getting
`GeometrySafeTechnicalCleanup` (RSP-6B) ordered before `SimplifyMesh`
(RSP-6C) — both `TOPOLOGY`-stage — is the responsibility of whatever
authors the recipe (a future ladder/preset authoring layer, RSP-6D+), not
something the planner enforces on its own. The real *execution-time*
dependency between the two is enforced by `geometry-candidate-worker.ts`'s
own fixed internal call sequence (RSP-6B stage, then RSP-6C stage) within
a single job, independent of planner-level ordering. This is recorded
here explicitly so a future milestone authoring recipes/presets across
both operations does not assume the planner will catch an
out-of-order authoring mistake.

### Identity propagation (RSP-4 exit equation) — carried, never computed, below the orchestration layer

**CORR1 (2026-09-24) changed this section's claim and it is corrected
here.** The original RSP-6C cut carried no `LogicalOutputIdentity` field
at all through `packages/geometry` or the `packages/intake` candidate
worker/job trio. Independent review found that omission itself a defect
(a generated candidate had no way to be bound back to the exact recipe
inputs that produced it), so CORR1 added
`readonly logicalOutputIdentity: LogicalOutputIdentity` to
`StaticGeometryCandidateRequest`/`StaticGeometryCandidate`
(`static-candidate-types.ts`) and threaded it, unchanged, through every
layer: caller-supplied request → `geometry-candidate-adapter.ts` →
`GeometryCandidateWorkerPayload` (worker-protocol) →
`geometry-candidate-worker.ts` → the worker result → the host-side job
outcome (`geometry-candidate-job.ts`, which also fails closed —
`findGeneratedCandidateIdentityMismatch` — if a returned `GENERATED`
candidate's `logicalOutputIdentity` ever failed to match the input
payload's).

The distinction this document must keep precise: `packages/geometry` and
the candidate worker/job trio now **carry** `LogicalOutputIdentity`
end-to-end as an opaque, structurally-validated (`isLogicalOutputIdentity`),
caller-supplied value — but neither layer **computes** it, and that part
of the original design decision stands unchanged, for the same reason
RSP-6B already documents in its own files. `RecipeHash`/`ToolchainIdentity`
require `ResolvedRecipe`/`ToolchainManifest` context that only exists at a
still higher orchestration layer (translation-core/processing-ir
integration — exactly the layer `geometry-candidate-operation-definition.ts`
belongs to). That caller computes `LogicalOutputIdentity` itself via the
existing, unmodified `computeLogicalOutputIdentity()` once it has all
four RSP-4 exit-equation inputs, and passes the already-computed value
down into the request this package accepts. `packages/geometry` performs
pure passthrough: the pure core's own tests prove the exact value handed
in comes back unchanged (including a deliberately different value, to
rule out any hardcoded/derived substitute), and a real worker/job-boundary
test proves the same passthrough survives structured-clone serialization.

This was proven, not merely asserted, by
`geometry-candidate-operation-definition.test.ts`'s own identity-propagation
tests: changing `SimplifyMesh`'s `targetTriangleCount` or `targetError`
request parameter changes `ResolvedRecipe.recipeHash` (via the **existing**,
generic `operations[].parameters` material `recipe-identity.ts` already
hashes over — no new hashing code was needed); changing the admitted
`MESH_SIMPLIFICATION` implementation version changes `ToolchainIdentity`;
and both changes independently propagate through the unmodified
`computeLogicalOutputIdentity()` exit equation into a changed
`LogicalOutputIdentity`. Identical inputs reproduce an identical
`LogicalOutputIdentity`, confirming this is a real determinism guarantee,
not merely "always different."

---

## 10. Source immutability

Every buffer RSP-6C reads is defensively copied before use — the pure
core (`static-candidate.ts`) never receives or returns a reference to a
caller's own live `Float32Array`/`Uint32Array`, and the intake adapter
copies a `Primitive`'s accessor arrays before passing them to the pure
core. `geometry-candidate-adapter.test.ts` proves this end-to-end: the
original fixture file's bytes are unchanged (sha256-compared) after a
full candidate-generation run, even when `applyCandidateToDocument: true`
is exercised against a transient, separate `Document`.

---

## 11. Explicit deferrals — what RSP-6C deliberately does not do

Per the governing specification's own boundary (§2-3), RSP-6C does
**not** implement, and this document records these as intentional scope
exclusions, not gaps:

- **RSP-6D** (a simplification ladder / product presets / multiple
  candidate tiers).
- **RSP-6E** (quality scoring, classification, or any quantified
  measurement of the loss dimensions this milestone only *declares*, per
  §9's own note on `lossDimensions`).
- **RSP-6F** (quantization, tangent regeneration — RSP-6C never
  regenerates tangents even though it invalidates cached
  tangent-basis-derived data; that regeneration is a separate, future
  repair operation).
- **RSP-6G** (golden-corpus calibration).
- **RSP-7+** / texture / palette / xatlas / Manifold / retopology /
  skinned-mesh simplification / runtime LOD — none of this milestone's
  code path touches skin joints/weights, morph targets, materials,
  textures, or animation data in any way.
- **Vertex-domain compaction** (§2) — a real LOD/export pass, not this
  milestone.

---

## 12. Tests / validation

- `packages/geometry/src/static-candidate.test.ts` — 12 tests, the pure
  core (fixture-driven, including a real empirically-verified
  target-not-reached case and a real target-exactly-reached case, plus
  the static forbidden-API/import source-inspection test).
- `packages/intake/src/geometry-candidate-adapter.test.ts` — 2 tests, the
  real glTF adapter against a real, independently-verified closed-manifold
  fixture, through a real GLB round-trip.
- `packages/intake/src/geometry-candidate-job.test.ts` — 10 tests, the
  real worker/job path, including real `node:worker_threads` execution,
  identity-mismatch rejection, timeout/cancellation, and malformed-result
  rejection.
- `packages/intake/src/geometry-candidate-operation-definition.test.ts` —
  18 tests, the processing-ir operation definition, its precondition/
  capability/registry behavior, a full `resolveRecipe` →
  `resolveAssetTranslationPlan` pipeline test, and the identity-propagation
  proofs (§9).
- `packages/intake/src/extension-capability.test.ts` — 3 new "RSP-6C
  dependency-scope regression" tests proving `EXT_meshopt_compression`
  remains unadmitted (§8's twin, `docs/dependency-admission/RSP-6C_MESHOPTIMIZER_ADMISSION.md`
  §8).

All of the above pass against the real, verified `meshoptimizer` binary
(via the sandbox-only vendor copy and resolve-hook described in the
dependency-admission document) — real WASM execution, real computed
triangle counts and signed-volume checks, never hand-faked expected
values. See the implementation report for exact pass/fail counts and the
canonical-gate accounting (what could and could not be run against this
repository's own `pnpm`-wrapped scripts in this working environment).

---

## 13. Known, honestly-reported gaps as of this milestone

- **Canonical `pnpm install` has not been performed** — `meshoptimizer`
  is declared in `packages/geometry/package.json` but not yet resolved in
  `pnpm-lock.yaml` or any `node_modules` tree. See
  `docs/dependency-admission/RSP-6C_MESHOPTIMIZER_ADMISSION.md` §5 for
  the full accounting and exactly what this does and does not block.
- **A pre-existing, unrelated typecheck gap** in
  `packages/intake/src/preview-subset-prune.ts` (11× `TS2339: Property
  'dispose' does not exist`, under this repository's sandbox-only
  diagnostic tsconfig) predates all RSP-6C work — confirmed via `git diff`
  showing zero changes to that file — and was not fixed, as it is out of
  this milestone's scope.
- **CORR2 correction: the claim above (that `verify:dependency-baseline`
  cannot catch this milestone's own manifest/lockfile drift) was wrong
  and is retracted.** It does catch it: a real run against this
  repository's actual `third-party/dependency-baseline.json` and
  `pnpm-lock.yaml` produces exactly `FAIL [NATIVE_COMPONENT_DRIFT]
  Native/WASM baseline records "meshoptimizer@1.2.0"
  (meshoptimizer-embedded-simplifier-wasm) but it was not found in
  pnpm-lock.yaml`. This is the correct, honest result while the
  canonical install is pending, not a validator gap — the check is
  working exactly as intended by surfacing the drift rather than
  silently accepting it. Do not "fix" this FAIL by hand-editing
  `pnpm-lock.yaml` or `third-party/dependency-baseline.json`; the actual
  state to record here is: `pnpm run verify:dependency-baseline` is
  expected to fail with `NATIVE_COMPONENT_DRIFT` for as long as the
  canonical Windows `pnpm install` remains pending, and it must be rerun
  — together with `pnpm run verify:meshoptimizer-canonical-install`
  (see `docs/dependency-admission/RSP-6C_MESHOPTIMIZER_ADMISSION.md`) —
  as part of the owner's real canonical-install admission step, with both expected to pass only once that install has
  actually happened and the lockfile genuinely contains a resolved
  `meshoptimizer@1.2.0` entry.
