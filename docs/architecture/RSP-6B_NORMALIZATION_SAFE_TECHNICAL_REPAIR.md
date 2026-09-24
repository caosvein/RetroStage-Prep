# RSP-6B: Normalization & Safe Technical Repair

Status: implemented, validated in this sandbox to the extent described
below, **not staged, not committed, not pushed**. This document is the
implementation record for RSP-6B, built on the accepted RSP-6A record
(`RSP-6A_GEOMETRY_SEMANTICS_ELIGIBILITY.md`) at baseline commit
`83842c17b06419be8fc56601fdbebd3ba31780a9`. **RSP-6B CORR1
(2026-09-24) corrections are applied and described in place throughout
this document, plus summarized in §18** -- this remains the single
RSP-6B implementation record; no second document was created.

RSP-6B's job is narrow and explicit: given an admitted source and known
source semantics, deterministically produce a normalized, derived
geometry basis and apply only provably-safe technical repairs, so that a
later RSP-6C simplification pass has a safer, cleaner input. RSP-6B is
**not** the retro-look milestone. It performs no simplification, no
intentional low-poly reduction, and generates no Conservative/Balanced/
Aggressive candidates. A triangle- or vertex-count reduction it reports is
always evidence of proven technical-degeneracy removal, never a quality
trade-off, and is never described as "low poly."

## 1. Ownership boundaries

Three packages participate, each keeping exactly the ownership RSP-6A and
Source 18 already established:

- **`packages/geometry`** owns the FORMAT-NEUTRAL preparation policy and
  math: the disposition classifier (`repair-assessment.ts`), the
  coordinate-conversion math (`coordinate-conversion.ts`), the index-only
  cleanup planner (`vertex-remap-plan.ts`), and the public contracts
  (`preparation-types.ts`) and orchestrator (`preparation.ts`). It has
  **zero** glTF-Transform dependency and never touches an attribute
  VALUE it doesn't itself carry (`GeometryPrimitiveGeometry` only ever
  carries positions/indices/normals/tangents, exactly as RSP-6A left it).
- **`packages/intake`** owns the glTF-specific adapter
  (`geometry-preparation-adapter.ts`) that is the only place a real
  `@gltf-transform/core` `Document`/`Primitive`/`Accessor` is read or
  mutated, and the honest `ProcessingOperationDefinition`
  (`geometry-preparation-operation-definition.ts`) that registers this
  operation with processing-ir.
- **`packages/processing-ir`** remains the sole execution-stage/ordering
  authority (Source 18). RSP-6B adds no second planner: it registers two
  honest operation types -- `GeometryNormalizeCoordinates` at stage
  `NORMALIZE` and `GeometrySafeTechnicalCleanup` at stage `TOPOLOGY`
  (CORR1 blocker 3 correction, 2026-09-24: an earlier pass registered one
  composite operation entirely at `NORMALIZE`, even though it also
  performed prune/dedup topology repair -- canonical Source 18 assigns
  that to `TOPOLOGY`; see §12) -- and reuses `TechnicalRepairRegistry`,
  `OperationDefinitionRegistry`, and `resolveAssetTranslationPlan`
  completely unmodified.

This mirrors RSP-6A's own addendum A discipline: no package re-implements
a sibling's authority. In particular, `TechnicalRepairRegistry` (exact
invalidation-tag matching for a planner-inserted repair triggered by a
DIFFERENT operation's invalidation) is never distorted into a
source-condition classifier. `GeometryRepairAssessment` is a genuinely
different concept -- this operation's own internal, per-repair
AUTO_SAFE/REVIEW_REQUIRED/UNSAFE_TO_REPAIR disposition, entirely owned by
`packages/geometry` -- and the `ProcessingOperationDefinition` that wraps
it is a thin, honest declaration, not a second competing authority.

## 2. Source -> derived-basis data flow

```
admitted source bytes (immutable)
  -> trusted processing boundary (NodeIO / gltf-transform-worker.ts's
     existing Document construction -- unchanged by RSP-6B)
  -> transient glTF-Transform Document (derived, job-owned, mutable)
  -> packages/intake's adapter reads real POSITION/NORMAL/TANGENT/
     TEXCOORD_n/COLOR_n/index accessors + enumerates every real semantic
  -> packages/geometry's prepareGeometry(): pure, deterministic
     assessment + (optionally) an index-only cleanup PLAN
  -> adapter applies only the AUTO_SAFE repairs prepareGeometry actually
     applied, to the transient Document's real accessors
  -> derived, normalized geometry basis + a bounded, deterministic
     GeometryPreparationResult (evidence)
```

The original source file's bytes are never opened for writing by any
RSP-6B code. Only the transient, job-owned `Document` is mutated -- see
§9 (source immutability).

## 3. Repair disposition semantics

Three dispositions, deliberately distinct from RSP-6A's
`GeometryTranslationEligibility` (a PRE-topology, whole-primitive
eligibility axis for a translation that doesn't exist yet) and from any
future Source-11 candidate-quality tier:

- **`AUTO_SAFE`** -- fully determined and preservation-safe under proven
  facts. May be applied without review.
- **`REVIEW_REQUIRED`** -- plausible but not provably safe to
  auto-mutate (an unproven source convention, unproven vertex-stream
  completeness, or a not-yet-measured resource-limited check).
- **`UNSAFE_TO_REPAIR`** -- current capability cannot safely perform it
  (known-invalid required geometry, or a preservation-sensitive
  capability gap such as skin/morph coordinate conversion).

Each of the three repair kinds RSP-6B implements --
`COORDINATE_BASIS_NORMALIZATION`, `DEGENERATE_TRIANGLE_REMOVAL`,
`UNREFERENCED_VERTEX_PRUNE` -- is assessed independently, against only the
evidence relevant to it (RSP-6A prompt/RSP-6B §4: RSP-6A's own aggregate
ELIGIBLE/REVIEW_REQUIRED/BLOCKED is never treated as one crude boolean
gating every repair). Known-invalid required geometry (non-finite
positions, out-of-range/non-integer indices) is the one fact that
UNSAFE_TO_REPAIRs every repair kind uniformly -- see `repair-assessment.ts`'s
`knownInvalidGeometryBlockReason`.

## 4. Coordinate-conversion requirements

`NeutralGeometryConvention` (meter/+Y/right-handed) names only the
TARGET. `SourceCoordinateConversionDescriptor`
(`coordinate-conversion.ts`) is the smallest correct SOURCE description
RSP-6B adds: a finite, strictly positive `metersPerSourceUnit` plus an
explicit, validated orthonormal 3x3 `SourceConversionBasis`. Keeping the
basis orthonormal (unit scale factored out) means its inverse is always
its own transpose, so a direction (normal, tangent xyz) converts correctly
by applying the same basis and renormalizing -- no general
inverse-transpose normal-matrix computation is needed anywhere in this
module, which meaningfully reduces the risk of an incorrect conversion.

The basis's own determinant sign (`conversionReversesParity`, reusing
RSP-6A's already-reviewed `linearDeterminant`) is the parity evidence: a
reflection (`det < 0`) requires flipping triangle winding and tangent
handedness (`w`) to keep the surface's outward sense and bitangent
consistent; a pure rotation (`det > 0`) requires neither.

This descriptor is never derived from up-axis + handedness + bounds
alone (that does not define a unique basis -- RSP-6A/RSP-6B's own
explicit prohibition) and is never inferred from an object's physical
size ("0.002m tall therefore millimeters" is exactly the reasoning this
module refuses to perform). It is always adapter-supplied.

## 5. glTF no-op normalization

glTF's own specification convention **is** meter/+Y/right-handed. The
adapter therefore always supplies `sourceCoordinateConvention:
NEUTRAL_GEOMETRY_CONVENTION` for the current first-class GLB/glTF path --
a declared FORMAT fact, not a measurement of this primitive's own data.
`resolveGeometryNormalization` compares this against the neutral
convention field-by-field and resolves `ALREADY_NEUTRAL_NO_OP` whenever
they match, which is the expected, and in this implementation the only
observed, outcome for every real fixture this milestone tested
(`smoke-test-fixtures/1-untextured.glb`, `5-multi-object.glb`). No
meaningless rewrite is ever introduced for an already-neutral source.

## 6. Why units are never guessed from physical size

Object dimensions are legitimately ambiguous (a 0.002-unit object could
be a millimeter-scale prop authored in meters, or a meter-scale prop
authored in some other unit). RSP-6B treats unit/basis knowledge as a
FORMAT- or ADAPTER-level fact, never a geometry-level inference: when
neither a matching declared convention nor an explicit, validated
conversion descriptor is available, `resolveGeometryNormalization`
resolves `SOURCE_CONVENTION_UNKNOWN` (assessed `REVIEW_REQUIRED`), never a
guessed conversion.

## 7. Hierarchy / node-transform policy

RSP-6B's coordinate-conversion repair operates strictly at
**mesh-primitive local-space scope**: it transforms only this
primitive's own positions/normals/tangent xyz+handedness and, when
required, triangle winding. It never re-expresses node/hierarchy
transforms, skin inverse-bind matrices, animation transforms, morph
target deltas, or camera/light transforms -- `GeometryPreparationInput`
structurally carries no occurrence/scene-graph transform at all, so this
module cannot bake or collapse a per-occurrence mirror into a shared
mesh's own vertex data (verified directly:
`preparation.test.ts`'s "F (instancing/no baking)" case). For the
realistic glTF/GLB production path this is moot (§5: always NO_OP). A
future caller applying an explicit non-identity conversion across an
entire multi-primitive, non-neutral source is responsible for applying
the same descriptor consistently to every sibling primitive and node
transform; this per-primitive assessment cannot see siblings and does not
claim to. Because of this, and because RSP-6B does not implement skin
inverse-bind/animation/morph conversion, `assessCoordinateNormalizationRepair`
resolves `UNSAFE_TO_REPAIR` for any EXPLICIT non-identity conversion when
skin joints/weights or morph targets are present, per §7C's "do not
partially convert" rule.

**CORR1 blocker 2 correction (2026-09-24):** independent review found
this module's disposition logic claimed a stronger normalization
guarantee than the implementation actually established -- `prepareGeometry`
never applied a real coordinate repair (the adapter didn't accept/apply
an explicit descriptor), node/hierarchy transforms were never
re-expressed, and an explicit non-identity conversion with no skin/morph
present could still resolve `AUTO_SAFE` for one primitive's positions/
normals/tangents alone, in violation of Source 16's prohibition on
partial coordinate conversion. The fix keeps the already-tested
conversion math (`coordinate-conversion.ts`) as a foundation but makes
`assessCoordinateNormalizationRepair` **fail closed**:
`COORDINATE_BASIS_NORMALIZATION` now resolves `AUTO_SAFE` in exactly one
case, `ALREADY_NEUTRAL_NO_OP` (§5) -- every `EXPLICIT_CONVERSION_RESOLVED`
outcome, regardless of parity or mode, now resolves `REVIEW_REQUIRED`
(reason code `GEOMETRY_PREP_COORDINATE_SOURCE_LEVEL_COVERAGE_UNPROVEN`)
unless it was already `UNSAFE_TO_REPAIR` from known-invalid geometry or
the skin/morph preservation-sensitivity gate described above. This
module never claims a normalized derived basis was produced when only
one primitive's local vertex data was transformable; widening this to a
real source-level conversion (scene/node transform re-expression, skin/
animation/morph coverage) is explicitly out of RSP-6B's scope, reserved
for a future milestone.

## 8. Winding / parity policy

RSP-6B is deliberately conservative here, preserving every distinction
RSP-6A already drew: local winding consistency, open/non-manifold
ambiguity, signed-volume advisory evidence, and mirrored-transform
evidence are never conflated. The **only** AUTO_SAFE winding mutation
this module ever performs is the mechanical flip required by an explicit,
validated, parity-reversing coordinate conversion -- a technical, provable
consequence of that conversion, never an inference from orientation
ambiguity. Source-authored winding defects (open surfaces, non-manifold
edges, negative signed volume alone) are never auto-repaired; there is no
code path in this module that reads that evidence to produce a flip
(`preparation.test.ts`'s case G verifies this structurally). The winding
flip itself is only implemented for independent `TRIANGLES` mode; a
parity-reversing conversion on `TRIANGLE_STRIP`/`TRIANGLE_FAN` resolves
`REVIEW_REQUIRED` rather than a naive per-index flip.

## 9. Safe cleanup rules

Exactly two operations, both index-only and format-neutral
(`vertex-remap-plan.ts`):

- **Degenerate-triangle removal**: independent `TRIANGLES` mode only. A
  triangle with a repeated vertex index (`i0==i1 || i1==i2 || i0==i2`) is
  removed. `TRIANGLE_STRIP`/`TRIANGLE_FAN` are never processed with this
  same test (a shared index is normal construction there, not a defect) --
  `planDegenerateTriangleRemoval` returns `applicable: false` for them.
- **Unreferenced-vertex prune**: a vertex is removed only when no
  surviving primitive index references it, cascading after degenerate
  removal.

Neither operation reads or writes a single attribute value in
`packages/geometry` -- both are pure index arithmetic over ascending
numeric order (never Map/Set iteration order), producing a deterministic
plan the adapter applies to real accessors.

Explicitly **not** implemented as AUTO_SAFE (RSP-6A/RSP-6B §9A, kept as
diagnostic evidence only, from RSP-6A's existing reporting): zero-area/
collinear triangles with distinct indices, disconnected islands,
duplicate-position vertices, UV-seam/hard-normal-boundary vertex
duplication, material-boundary vertices, arbitrary "small shells,"
non-manifold repair, or any generalized topology/vertex-welding repair.

## 10. Why vertex pruning must preserve every stream

`packages/geometry`'s own raw-buffer contract (`GeometryPrimitiveGeometry`)
does not carry every real vertex-domain attribute (UV sets, vertex
colors, custom attributes, joints/weights are all outside it). Pruning a
vertex that is still referenced by an attribute stream this package
cannot see would silently corrupt that stream. RSP-6B's answer is the
ownership split in §1: `packages/geometry` only ever proposes an
index-only remap PLAN; the `UNREFERENCED_VERTEX_PRUNE` disposition is
gated on caller-supplied `VertexStreamKnowledge`
(`allStreamsKnownAndRemappable`), which only the real glTF adapter --
the only place that can enumerate every real accessor -- may honestly
assert. Absence of that evidence (`undefined`) is treated identically to
an explicit `false`: absence of proof is never proof of safety. The
adapter itself currently proves POSITION/NORMAL/TANGENT/TEXCOORD_n/
COLOR_n remappable (generic per-vertex numeric gather via
`Accessor#getElementSize()`) and conservatively marks JOINTS_n/WEIGHTS_n,
any other custom semantic, and any primitive carrying morph targets as
UNRESOLVED -- widening that set is future work, never silently assumed.

## 11. RSP-6A integration

RSP-6B does not re-derive classification, eligibility, transform,
orientation, or attribute evidence -- `GeometryPreparationInput` is built
directly from real RSP-6A evidence (`nonFinitePositionCount`,
`invalidIndexTriangleCount`, `hasSkinJointsWeights`, `morphTargetCount`)
and the adapter reuses RSP-6A's own `countNonFinitePositions` and
`runTriangleScan` rather than re-implementing either.

## 12. Processing-ir integration

**CORR1 blocker 3 correction (2026-09-24):** an earlier pass registered
ONE operation, `GeometryPreparationNormalizeAndRepair`, entirely at stage
`NORMALIZE`, even though it also performed degenerate-triangle removal
and unreferenced-vertex pruning. Independent review correctly found this
violates Source 18's own stage assignment (units/axis/handedness/
transform conversion belongs at `NORMALIZE`; prune/dedup/topology repair
belongs at `TOPOLOGY`) -- "use the earlier stage for the whole composite
operation" is not an acceptable reconciliation. This is now two honest
operations (`geometry-preparation-operation-definition.ts`):

- **`GeometryNormalizeCoordinates`**, stage `NORMALIZE` -- covers only
  the `COORDINATE_BASIS_NORMALIZATION` repair kind. `invalidates`:
  `geometryCoordinateBasis` only (this operation never changes vertex/
  triangle counts). `preserves`: `positions`, `normals`, `tangents`,
  `instancing`.
- **`GeometrySafeTechnicalCleanup`**, stage `TOPOLOGY` -- covers
  `DEGENERATE_TRIANGLE_REMOVAL` and `UNREFERENCED_VERTEX_PRUNE`.
  `invalidates`: `geometryVertexCount`, `geometryTriangleCount` (never
  `geometryCoordinateBasis`, which it never touches). `preserves`:
  `positions`, `normals`, `tangents`, `uvSets`, `vertexColors`,
  `customAttributes`, `instancing`.

Both share class `BAKED_ASSET_OPERATION`, the same one precondition fact
(`geometry.rsp6a.semanticsAnalyzed`, `onUnsatisfiedPrecondition: "BLOCK"`),
`lossDimensions: []` (every repair this milestone applies is provably
lossless -- not a simplification trade-off), and determinism class
`LOGICALLY_DETERMINISTIC`. `NORMALIZE` (stage id 10) always sorts before
`TOPOLOGY` (stage id 30) in a resolved `AssetTranslationPlan` -- this is
what actually enforces coordinate normalization happening before
topology cleanup at the planning level now, rather than relying on
internal sub-step ordering inside one operation to imply it. The
FORMAT-NEUTRAL `prepareGeometry` pure function itself is unchanged by
this split -- a real caller invoking the adapter still calls
`prepareGeometryForPrimitive` once per primitive; only how the two
*categories* of repair it performs are DECLARED to processing-ir's
planner changed. `packages/intake/package.json` declares a real
`@retrostage-prep/processing-ir: workspace:*` dependency (it did not
before RSP-6B; a genuine, necessary addition, not scope creep).

Proven end to end through the real `resolveRecipe` ->
`resolveAssetTranslationPlan` pipeline
(`geometry-preparation-operation-definition.test.ts`, 7 real, executed
cases): both operations reach the plan with no other operation secretly
inserted; each operation's own precondition/capability admission is
independently enforced (admitting one never leaks into the other); an
unsatisfied precondition BLOCKs the affected operation in the plan
(never silently dropped or silently allowed); an unadmitted capability
fails `CAPABILITY_UNAVAILABLE`; and -- the key ordering proof CORR1
requires -- a recipe that authors the two operations OUT OF stage order
still resolves them into the plan with `NORMALIZE` before `TOPOLOGY`,
verified by asserting the normalize step's plan index is strictly less
than the cleanup step's plan index.

## 13. Worker / resource behavior

The adapter never invents its own execution-safety budget: its
`maxTriangleCountForDeepAnalysis` is always caller-supplied, mirroring
RSP-6A's own CORR1 correction (the execution-safety default lives at the
trusted orchestration layer, e.g. `gltf-transform-job.ts`'s
`DEFAULT_GEOMETRY_DEEP_ANALYSIS_TRIANGLE_BUDGET`, never inside an
analysis-only package). `runTriangleScan`'s existing
`SKIPPED_RESOURCE_LIMIT` outcome is surfaced honestly as
`AnalyzedEvidence` (`skippedResourceLimit`), which in turn makes the
degenerate-triangle-removal disposition `REVIEW_REQUIRED` rather than
silently proceeding -- the same "we didn't check it is not it passed"
discipline RSP-6A established.

**CORR1 blocker 1 correction (2026-09-24):** the gap previously stated
here was real -- an earlier pass proved `prepareGeometryForPrimitive`
only via a direct NodeIO + adapter test running on the caller's own
thread, never through this package's actual bounded worker/job dispatch
every other intake execution path already uses, and independent review
correctly rejected that as the production-job proof. This is now closed
by a 5th job/worker/protocol trio -- `geometry-preparation-job.ts` /
`geometry-preparation-worker.ts` / `geometry-preparation-worker-protocol.ts`
-- following the exact shape already established four times in this
package (`validator-job`/`gltf-transform-job`/`large-source-job`/
`preview-subset-prune-job`, each with their own worker + protocol
module), rather than extending the large, sensitive 1600+-line
`gltf-transform-worker.ts` or inventing a new execution runner: it reuses
`@retrostage-prep/processing-jobs`'s existing `ProcessingJobRunner`/
`runProcessingWorker`/`createTrustedWorkerEntrypoints` infrastructure
completely unmodified (no third runner, no Piscina), registered via one
added line in `validator-job.ts`'s shared
`createIntakeTrustedWorkerEntrypoints()`.

One real design conflict surfaced building this seam and is recorded
here rather than silently worked around:
`VertexRemapPlan.newIndexOfOriginal` is a real `ReadonlyMap<number, number>`,
and this repo's own established convention
(`gltf-transform-job.test.ts`'s `assertNoThirdPartyRuntimeObjects` helper)
forbids a `Map`/`Set` instance from ever crossing a worker_threads
job-result boundary, even though Node's structured-clone algorithm
technically supports one. `geometry-preparation-worker-protocol.ts`
resolves this with a WIRE-only conversion (`newIndexOfOriginalEntries`, a
plain array of `[original, newIndex]` pairs) -- `@retrostage-prep/geometry`'s
own public `VertexRemapPlan` contract is completely unchanged for every
in-process caller; `geometry-preparation-job.ts` reconstructs a real Map
on the HOST side, after the boundary has already been crossed as plain
data, so a caller of `startGeometryPreparationJob` sees the identical
`GeometryPreparationResult` type every other in-process caller already
does.

This job intentionally produces no derived GLB output: its wire result
is the validated preparation evidence alone (never new GLB bytes),
matching `geometry-preparation-adapter.ts`'s own documented scope ("a
caller that wants a materialized derived GLB writes the mutated Document
out through the caller's own trusted boundary, never through this
module") -- "partial output remains unadopted" by construction, since no
partial output is ever produced. `geometry-preparation-job.test.ts` (7
real, executed `node:test` cases, spawning genuine `node:worker_threads`
Worker instances, mirroring `gltf-transform-job.test.ts`'s own
discipline) proves: a real end-to-end PREPARED outcome through the
actual worker/job boundary, with an unreferenced vertex actually pruned
(never merely assessed); the reconstructed
`vertexRemapPlan.newIndexOfOriginal` is a real Map; the RAW worker
result (before host-side reconstruction) is genuinely
structured-clone-safe with zero Map/Set instances anywhere, proven both
by a recursive prototype-chain check and a real `structuredClone()`
round-trip; `applyAutoSafeRepairs: false` is a genuine dry run; an
out-of-bounds primitive locator resolves `PRIMITIVE_NOT_FOUND`; **Q** --
`timeoutMs: 1` resolves `TIMED_OUT`, never a hang, with no result
adopted; **R** -- `handle.cancel()` immediately after start resolves
`CANCELLED`, with no result adopted. Both Q and R reuse the exact
technique already proven reliable by `gltf-transform-job.test.ts`'s own
equivalent tests.

## 14. Source immutability

The original source file's bytes are opened read-only (`NodeIO#read`)
and never written back to. Only the resulting in-memory `Document` is
mutated. Verified directly, not merely asserted:
`geometry-preparation-adapter.test.ts` hashes (SHA-256) each real fixture
file before and after running the adapter (including the mutation case)
and asserts the hash is unchanged.

## 15. Deterministic evidence

No wall-clock timestamp, randomness, object identity, Map/Set iteration
order, or filesystem discovery order ever appears in a
`GeometryPreparationResult`. `orderRepairAssessments` fixes
`repairAssessments`'s order to `GEOMETRY_REPAIR_KINDS`'s declared order;
`vertex-remap-plan.ts` iterates vertices/triangles only in ascending
numeric order. Verified directly: `preparation.test.ts`'s case O runs two
structurally-equivalent inputs, constructed via different array/object
construction paths, and asserts a deep-equal result.

## 16. Explicit deferrals

RSP-6B implements none of the following (all reserved for their named
milestone, and none of their vocabulary -- "Balanced," "PS1 optimized,"
"Early PS2 ready," simplification ratios, decimation, quantization,
tangent/MikkTSpace regeneration, golden-corpus calibration, texture
retroization -- appears anywhere in this module's output):

- **RSP-6C**: mesh simplification/decimation (meshoptimizer or any other
  simplifier), low-poly candidate generation, target reduction ratios.
- **RSP-6D**: Conservative/Balanced/Aggressive candidate ladder.
- **RSP-6E**: silhouette-deviation scoring, thin-part risk, candidate UV/
  material-collapse gates.
- **RSP-6F**: Geometry Precision quantization, general normal
  regeneration, tangent regeneration/MikkTSpace.
- **RSP-6G**: golden-corpus threshold calibration.
- **RSP-7**: texture resize/palette reduction/dithering/retroization.

No new third-party dependency was added anywhere in this pass (verified:
`git diff` of every touched `package.json` shows only an internal
`workspace:*` link to `@retrostage-prep/processing-ir`, zero third-party
entries). **Correction (CORR1 non-blocking documentation fix,
2026-09-24):** this sentence previously and incorrectly claimed
`third-party/dependency-baseline.json` was untouched -- it is modified,
twice: once to add the required `@retrostage-prep/processing-ir`
manifest entry the governance gate (`verify-dependency-baseline.ts`)
demands for the new internal dependency, and again (CORR1 blocker 5) to
reconcile `lockfile.sha256` after correcting a stale `pnpm-lock.yaml`
(see §18). Neither edit adds a third-party dependency or changes a
version; both are recorded in `dependency-baseline.json`'s own
`sha256UpdatedNote` history.

## 17. Tests / validation

See the final implementation report(s) for the full, itemized
test-matrix coverage, exact commands run, and exact pass counts. In
summary, after the CORR1 pass (§18): the pure `packages/geometry`
preparation module has 67 real, executed `node:test` cases
(`preparation.test.ts`) covering matrix items A-D, G, H-M, O (plus an
explicit F/instancing structural test) and the CORR1 blocker 2/4
regression cases (a non-identity conversion is never classified
AUTO_SAFE; `readyForDownstreamSimplification` correctness for every
disposition combination), all passing; the `packages/intake` glTF
adapter has 4 real, executed cases against real `@gltf-transform/core`
`Document`s and real on-disk GLB fixtures
(`geometry-preparation-adapter.test.ts`) covering matrix items A, T, I,
K, P, all passing; the processing-ir integration has 7 real, executed
cases against the real `resolveRecipe`/`resolveAssetTranslationPlan`
pipeline (`geometry-preparation-operation-definition.test.ts`) covering
matrix item S plus the CORR1 blocker 3 NORMALIZE-before-TOPOLOGY
ordering proof, all passing; and (CORR1 blocker 1, new) the real
worker/job production path has 7 real, executed cases spawning genuine
`node:worker_threads` Worker instances
(`geometry-preparation-job.test.ts`), all passing -- see §13.

Real `tsc` typechecking (via this sandbox's established
diagnostic-tsconfig workaround for the broken NTFS/pnpm symlink layer,
TypeScript 7.0.2) is clean for every new/modified RSP-6B file in both
packages, including every CORR1 file. **This diagnostic run uses a
different TypeScript version than this repository's own canonical
lock/package baseline** (this sandbox cannot run canonical `pnpm`/`tsc`
at all -- the broken NTFS-bridged pnpm store symlinks described in §18)
-- it is supplemental evidence only, never claimed as canonical
validation. ESLint could not be run in this sandbox for the same reason;
a manual unused-import sweep of every CORR1 file found none. Full owner
Windows `pnpm run validate`/`git diff --check` is still outstanding and
must be performed after independent review passes (§18).

Matrix items E (folded into §7's structural argument + the F/instancing
test), J, N (both exercised directly) are addressed as described above.
**Q and R are now proven directly against the real production job path**
(`geometry-preparation-job.test.ts`, §13/§18) -- CORR1 closes the gap the
original pass honestly flagged (execution-safety budget/cancellation
could not be proven because no real worker/job path existed yet); none
of the above is fabricated as fully proven where it is not.

## 18. RSP-6B CORR1 -- independent review blocker correction (2026-09-24)

Independent review of the RSP-6B implementation above found five
blockers and one non-blocking documentation error. This section
summarizes the correction; the detailed reasoning for each lives in the
section it corrects (cross-referenced below). The existing RSP-6B
working tree was continued, not restarted: no accepted safe-cleanup
semantics were redesigned, and no RSP-6C scope was begun.

1. **Real production job path (blocker 1, §13).** `prepareGeometryForPrimitive`
   was previously proven only via a direct NodeIO + adapter test on the
   caller's own thread. A 5th job/worker/protocol trio
   (`geometry-preparation-job.ts`/`geometry-preparation-worker.ts`/
   `geometry-preparation-worker-protocol.ts`) now runs it through the
   same bounded `@retrostage-prep/processing-jobs` worker isolation
   every other intake execution path uses -- no third runner, no
   Piscina. Resolved, in the process, a real design conflict:
   `VertexRemapPlan.newIndexOfOriginal`'s `Map` cannot cross the
   worker_threads boundary under this repo's own established convention,
   so the wire protocol carries a plain array-of-entries instead, and
   the host reconstructs a real Map afterward. Q (insufficient budget)
   and R (cancellation) are now proven against this real seam.
2. **Coordinate-normalization claim corrected to match implementation
   (blocker 2, §7).** `COORDINATE_BASIS_NORMALIZATION` now resolves
   `AUTO_SAFE` only for `ALREADY_NEUTRAL_NO_OP`; every explicit
   non-identity conversion resolves `REVIEW_REQUIRED` (Route B,
   fail-closed) rather than claiming a source-level normalized basis
   this milestone's scope was never proven to establish.
3. **Source 18 stage ownership corrected (blocker 3, §12).** The single
   `GeometryPreparationNormalizeAndRepair` operation (registered
   entirely at `NORMALIZE` despite also performing topology cleanup) is
   now two honest operations -- `GeometryNormalizeCoordinates` at
   `NORMALIZE`, `GeometrySafeTechnicalCleanup` at `TOPOLOGY` -- with
   Source 18's own stage-ordering mechanism, not internal sub-step
   ordering, now proving NORMALIZE-before-TOPOLOGY.
4. **`readyForDownstreamSimplification` corrected (blocker 4,
   `preparation.ts`).** Previously derived only from known-invalid
   positions/indices, which could report ready while a required
   normalization prerequisite was unresolved or unsafe. Now:
   `!hasKnownInvalidGeometry && coordinateAssessment.disposition === "AUTO_SAFE"`.
   Because blocker 2 makes `AUTO_SAFE` true only for
   `ALREADY_NEUTRAL_NO_OP`, this flag is `false` for
   `SOURCE_CONVENTION_UNKNOWN`, an invalid descriptor, any explicit
   conversion, or skin/morph-uncovered content, and stays `true` through
   an unrelated, optional cleanup `REVIEW_REQUIRED` item -- optional
   technical-cleanup evidence never blocks readiness by itself.
5. **`pnpm-lock.yaml` reconciled (blocker 5).** The baseline lockfile's
   `packages/intake` importer was missing the
   `@retrostage-prep/processing-ir: workspace:*` entry RSP-6B's
   `package.json` change requires. This sandbox cannot run canonical
   `pnpm` (the NTFS-bridged pnpm content-addressable store's own
   symlinks fail with `EIO`/"Input/output error" across this mount --
   the store's real files are readable, but pnpm's own symlink layer on
   top of them is not) -- the exact, minimal, deterministic importer
   entry (`specifier: workspace:*`, `version: link:../processing-ir`)
   was inserted by hand, in the lockfile's existing alphabetical
   position, verified via `git diff` as a clean 3-line insertion. No
   version was changed and no third-party dependency was added.
   `third-party/dependency-baseline.json`'s `lockfile.sha256` was
   recomputed with the governance gate's own digest algorithm
   (`verify-dependency-baseline.ts`'s `computeLockfileDigest`/
   `normalizeLockfileText`) and updated to match; `verify-dependency-baseline.ts`
   now passes. **Full owner Windows `pnpm install --frozen-lockfile` /
   `pnpm run validate` proof is still required** and has not been
   performed here.
6. **Non-blocking documentation correction (§16).** This document
   previously and incorrectly stated `third-party/dependency-baseline.json`
   was untouched by RSP-6B; it is modified twice (the processing-ir
   manifest entry, and the blocker-5 lockfile-digest reconciliation
   above). Corrected in §16.

**Preserved, not reopened:** repeated-index `TRIANGLES` cleanup;
`TRIANGLE_STRIP`/`TRIANGLE_FAN` conservatism; the stream-completeness
gate; full real-accessor remap for POSITION/NORMAL/TANGENT/TEXCOORD/
COLOR; custom/joint/morph conservative handling; source immutability; no
unit guessing; deterministic repair ordering; no meshoptimizer, no
MikkTSpace, no xatlas, no Manifold; zero new third-party dependencies.

**Not run in this sandbox, stated honestly:** the full `pnpm run
validate` pipeline and ESLint (both blocked by the same broken
NTFS-bridged pnpm store symlink layer noted in blocker 5 above); `git
diff --check`. These remain the owner's outstanding verification step on
the real Windows checkout, exactly as for the original RSP-6B pass.

Final state: **RSP-6B CORR1 IMPLEMENTED / BLOCKERS ADDRESSED / READY FOR
INDEPENDENT REVIEW / NOT STAGED / NOT COMMITTED / NOT PUSHED.**
