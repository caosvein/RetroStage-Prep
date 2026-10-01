# RSP-6G-C: Preservation and Policy Mechanics (Reference Rig, Full-Coverage Preservation Gate, DF-1, DI-1)

> This is a mechanics-only implementation slice. It adds governed, versioned,
> tested MECHANISMS. It contains no calibrated production number, no product
> triangle ratio, no High/Medium/Coarse or Conservative/Balanced/Aggressive
> value table, no profile preset or engine, no recommendation and no
> adoption. Every numeric parameter that appears in this document or in the
> harness evidence (raster sizes, retention tables, gate limits, attribute
> grids, position steps, materiality thresholds) is an explicit, caller-supplied
> TEST-ONLY value and is never a product number. RSP-6G-D owns calibrated
> production numbers; RSP-6G-E owns any candidate-disposition evaluator.
>
> This document does not claim RSP-6G-C closed, RSP-6G closed, RSP-6 closed,
> or RSP-7 authorized. Independent review comes after this slice.

Governing contracts: `RSP-6G_PLANNING_CORR1.md`, `RSP-6G_PLANNING_ANALYSIS.md`,
`RSP-6G-A_MEASUREMENT_EVIDENCE.md`, `RSP-6G-B_IDENTITY_VERSION_DECISION.md`
(Project docs `claude/...`). Companion repository documents:
`RSP-6G-A_MEASUREMENT_HARNESS.md`, `RSP-6G-A_MEASUREMENT_EVIDENCE.md`,
`RSP-6G-B_CANONICAL_GEOMETRY_COMPLETENESS.md`.

## 1. Baseline and provenance

| item | value |
| --- | --- |
| repository / branch | `caosvein/RetroStage-Prep`, `main` |
| baseline | `HEAD = origin/main = f7221aa8df9e03b0174703f627d4c8af1ce6275c`, nothing staged, no stash |
| RSP-6G-B implementation commit | `145a96563185646a3ad80b1d15d2b7a6f6039a2c` |
| canonical authority | `RSP-SOURCES-V10-FREEZE1`, `verify:frozen` aggregate digest `e31f804a8822245f12f84eb69923f96f37b0556862731ada8dc31e4b7d021036` |
| dependency baseline | 49 direct / 7 native-WASM, unchanged; no new dependency (`verify:dependency-baseline` PASS) |
| `packages/processing-ir` | unchanged (empty diff) |
| validation baseline | 1945 / 1945 root tests |

All changes are uncommitted, unstaged working-tree changes against that
baseline. `AGENTS.md`, `PROJECT-STATE.md`, `governance/frozen/**`,
`pnpm-lock.yaml` and `apps/desktop/**` are untouched.

## 2. What RSP-6G-C owns, and what it does not

RSP-6G-C owns, as mechanics only: (A) the Geometry Preservation Reference View
Rig; (B) a minimal extension of the RSP-6E preservation gate (introduced
degeneracy, retained-but-collapsed protected edges, NORMAL quantization
deviation, introduced UV degeneracy, and a `gateCoverage` record) under one
evaluator version transition; (C) a full-coverage gate-policy builder for NEW
recipes; (D) DF-1 ratified as Option A (targets resolved from the exact
RSP-6B preparation evidence); (E) a deterministic `NO_REDUCTION_NEEDED`
resolution; (F) DI-1, a precision-only tier that performs no fake
simplification; (G) the role / relevance vocabulary and its conservative
uncertainty mechanics; (H) the gate / disposition vocabulary constants; and
(I) evidence-only orientation-flip and sliver diagnostics in the measurement
harness.

It does not own, and this slice does not contain: calibrated production
numbers (RSP-6G-D), a candidate-disposition evaluator or recommendation
(RSP-6G-E), closure (RSP-6G-F), profile presets, product triangle ratios,
RSP-7, texture or UV regeneration, xatlas, Manifold, a second simplifier,
vertex splitting or welding, remeshing, mesh or material merging, skinned or
morph simplification, hero-prop policy, automatic role or relevance
detection, runtime LOD, export, UI, or any new dependency. A mechanical test
(DV5) scans the geometry package, the intake package and the calibration
harness for the forbidden decision-function names
`evaluateCandidateDisposition`, `selectBestCandidate`, `recommendCandidate`,
`autoChooseTier` and `adoptCandidate`.

## 3. Geometry Preservation Reference View Rig (`rsp6g.gpvr.v1`)

Modules (`packages/geometry/src`): `geometry-reference-rig.ts`,
`geometry-reference-rig-types.ts`, `geometry-reference-rig-version.ts`.

The rig is a pure function of explicit inputs: the mesh-shared PREPARED
position bounds, a caller-supplied relevance -> raster-size table, a
relevance, a role, and the existing RSP-6E raster budgets. It reads no file
or clock and uses no randomness, no module-level mutable state, no camera
library and no Babylon object. Equal input yields byte-identical serialized
output on a validated platform (IEEE-754 arithmetic plus the exactly
specified `Number.prototype.toPrecision`).

| aspect | value |
| --- | --- |
| rig version marker | `rsp6g.gpvr.v1` (view ids carry the prefix `rsp6g.gpvr.v1/`) |
| view count | 10, canonical order |
| views 1-6 (axis-aligned) | `axis-px`, `axis-nx`, `axis-py`, `axis-ny`, `axis-pz`, `axis-nz` |
| views 7-10 (oblique) | `oblique-ppp`, `oblique-npp`, `oblique-ppn`, `oblique-npn` (the four body diagonals of the unit cube with a positive Y component; the suffix letters are the x, y, z signs) |
| projection | orthographic only (`w` is always 1); the RSP-6E rasterizer consumes only NDC x/y |
| framing | per view, isotropic pixel size `p = max(2*hr*(1+m)/W, 2*hu*(1+m)/H)`, margin `m = 0.0625`; the whole bounding box projects strictly inside `[-1, 1]^3` |
| rounding | every matrix entry canonicalized to 12 significant digits, `-0` mapped to `0`; the rig then RE-VERIFIES against the rounded matrix that all eight box corners project inside the clip volume and fails closed (`FRAMING_NOT_CONTAINED`) rather than emit a view that does not contain the bounds |
| fail-closed | invalid, non-finite or degenerate bounds, an invalid raster policy, or a raster size or view count beyond the caller's raster budgets returns an explicit non-`BUILT` outcome; a rig is built completely or not at all |
| provenance | the rig version belongs to evidence provenance. It is NOT `ToolchainIdentity` material, because the rig only generates the reference views an author then places into `preservation.validation.referenceViews`; those concrete view matrices are already recipe (and therefore `RecipeHash`) material |

### 3.1 Role and relevance (conservative uncertainty)

The vocabulary lives in `geometry-policy-vocabulary.ts`: roles
`STATIC_PROP`, `ENVIRONMENT_MODULE`, `UNSPECIFIED`; relevance hints
`CLOSE_VIEW`, `MID_VIEW`, `DISTANT`, `UNSPECIFIED`; mechanics version
`rsp6g.policyMechanics.v1`. Nothing detects a role or relevance
automatically; a caller supplies both explicitly. `UNSPECIFIED` is never a
hidden loosening default: an `UNSPECIFIED` relevance resolves to the
component-wise MAXIMUM of the supplied raster sizes (rule
`UNSPECIFIED_COMPONENTWISE_MAX_OF_SUPPLIED_SIZES`, the most sensitive
measurement), and
in DF-1 to the MAXIMUM retention fraction among the supplied entries (the
LEAST reduction any known choice would have made). The role is validated and
recorded but selects no number in these mechanics, because no role-keyed
table exists before RSP-6G-D, so an `UNSPECIFIED` role cannot loosen anything.

### 3.2 Why four oblique directions

An orthographic silhouette along `d` is the exact mirror image of the one
along `-d`, so the four remaining body diagonals would add no information;
four is the smallest set that samples every distinct diagonal aspect once.
The harness measured whether they add sensitivity beyond the six axis views
(TEST-ONLY limit-profile-independent measurement, per evaluated tier, worst
silhouette XOR-over-union over the axis views versus over all ten views):

| profile | tiers measured | tiers where the oblique views raise the worst XOR | largest gain | tiers where the oblique views add flagged thin components |
| --- | --- | --- | --- | --- |
| smoke | 27 | 16 | 0.029004 | 27 |
| standard | 63 | 22 | 0.4 (the thin-wire asset) | 47 |

Each of the four oblique directions is the sole raiser of the worst XOR for
some tier (smoke: `oblique-ppp` 14, `oblique-npp` 13, `oblique-ppn` 11,
`oblique-npn` 9 tiers; standard: 20, 19, 17, 15). This supports keeping all
four oblique directions. It is a mechanics-level sensitivity fact about the
corpus and the TEST-ONLY raster sizes, not a calibration of the rig.

## 4. Gate extension and `gateCoverage` (evaluator v2 -> v3)

Modules: `geometry-preservation-gate.ts`, `-evaluation.ts`, `-types.ts`,
`-validation.ts`, `-version.ts`, and the new `geometry-preservation-gate-coverage.ts`.

`READY` from the RSP-6E gate means only "no constraint THIS recipe configured
was violated"; a gate policy that configures nothing can only say `READY`.
RSP-6G-C keeps that legacy meaning untouched and adds four ADDITIVE gate
constraints, each guarded by its own optional gate-policy key, plus a derived
coverage record.

| new constraint (coverage kind) | gate-policy key | violation diagnostic | incomplete-evidence diagnostic |
| --- | --- | --- | --- |
| `INTRODUCED_DEGENERACY` | `maximumIntroducedDegeneracy` | `INTRODUCED_ZERO_AREA_TRIANGLES_EXCEEDED`, `INTRODUCED_COLLAPSED_EDGES_EXCEEDED` | `INTRODUCED_DEGENERACY_EVIDENCE_INCOMPLETE` |
| `COLLAPSED_PROTECTED_EDGES` (retained but geometrically collapsed UV-seam and material-boundary edges) | `maximumCollapsedRetainedProtectedEdges` | `COLLAPSED_RETAINED_PROTECTED_EDGES_EXCEEDED` | `COLLAPSED_PROTECTED_EDGE_EVIDENCE_INCOMPLETE` |
| `NORMAL_QUANTIZATION_DEVIATION` | `maximumNormalQuantizationAngularDeviationRadians` | `NORMAL_QUANTIZATION_DEVIATION_EXCEEDED` | `NORMAL_QUANTIZATION_EVIDENCE_INCOMPLETE` |
| `INTRODUCED_UV_DEGENERACY` | `maximumIntroducedUvDegenerateTriangles` | `INTRODUCED_UV_DEGENERACY_EXCEEDED` | `UV_QUANTIZATION_EVIDENCE_INCOMPLETE` |

The five legacy kinds are `SILHOUETTE_XOR_OVER_UNION`,
`LOST_SILHOUETTE_RATIO`, `THIN_REGION_COMPONENTS`, `MISSING_UV_SEAM_EDGES` and
`MISSING_MATERIAL_BOUNDARY_EDGES`, configured by their existing keys; together
the nine kinds are the closed `GEOMETRY_PRESERVATION_GATE_COVERAGE_KINDS` set,
one policy key per kind and one kind per key.

Legacy semantics are preserved by construction and by test:

- Every new block is guarded by its own policy key, so a policy that never
  sets one (every pre-RSP-6G-C recipe) emits nothing new; new reasons are
  appended AFTER every legacy reason in a fixed order (introduced degeneracy,
  collapsed retained protected edges, NORMAL deviation, UV degeneracy).
- A golden differential (`geometry-preservation-evaluator-v2.golden.json`,
  captured from the pre-RSP-6G-C evaluator `geometry-preservation-evaluator-v2`
  over the fixture cases in `geometry-preservation-golden-fixtures.ts`) proves
  every legacy-policy evaluation is unchanged under v3 after projecting away
  the two new required fields.
- The gate module does not import the coverage function; deriving coverage
  never changes the gate result (tested).
- The gate-policy snapshot (`snapshotFrozenPreservationValidationPolicy`)
  originally copied only the legacy keys; the new keys would have been
  silently dropped. This defect was found during the slice and fixed, and a
  key-drop mutation test covers it (section 12).

`gateCoverage` is `{ configuredKinds, evaluatedKinds, unmeasuredKinds,
isEmpty }`, every list in canonical kind order. `configuredKinds` are the
kinds the resolved policy set; `evaluatedKinds` are those whose evidence is
`MEASURED` or genuinely `NOT_APPLICABLE` (for example no material boundary
exists); `unmeasuredKinds` are configured kinds whose evidence was
`UNAVAILABLE` or `SKIPPED_RESOURCE_LIMIT`. `isEmpty` is true for a policy that
configures no kind, which makes "READY from a gate that checked nothing"
visible without changing it. Coverage defines no requirement, no threshold and
no status of its own.

## 5. Full-coverage gate-policy builder (NEW recipes only)

Module: `geometry-full-coverage-gate-policy.ts`
(`buildFullCoverageGatePolicy`, `findRequiredGateCoverageKinds`,
`findMissingRequiredGateCoverageKinds`).

A legacy gate policy may still configure any subset (or none); the legacy
parser and evaluator are untouched. A NEW 6G recipe declares the dimensions
its tier requires and builds its policy with the builder, which either returns
one complete `GeometryPreservationGatePolicy` or refuses with a named reason.
It never emits a partial policy and contains no numeric threshold: every
`{limit, onViolation}` pair is supplied by the caller.

| tier shape | required kinds |
| --- | --- |
| no attribute quantization | the seven base kinds: silhouette XOR, lost silhouette, thin-region components, missing UV-seam edges, missing material-boundary edges, introduced degeneracy, collapsed retained protected edges |
| NORMAL quantization requested | base kinds plus `NORMAL_QUANTIZATION_DEVIATION` (8 kinds) |
| TEXCOORD quantization requested | base kinds plus `INTRODUCED_UV_DEGENERACY` (8 kinds) |
| both requested | all nine kinds |

Refusal codes (`FULL_COVERAGE_GATE_POLICY_INVALID_CODES`):
`INCOMPLETE_EVIDENCE_ACTION_NOT_FAIL_CLOSED`, `UNKNOWN_CONSTRAINT_KIND`,
`MISSING_REQUIRED_CONSTRAINT`, `CONSTRAINT_NOT_REQUIRED_FOR_TIER`,
`UV_SEAM_PROTECTION_REQUIRED`, `REFERENCE_VIEW_REQUIRED`,
`THIN_PART_POLICY_REQUIRED`, `INVALID_CONSTRAINT_VALUE`,
`SEMANTICALLY_INCOHERENT`. `incompleteEvidenceAction` must be
`REVIEW_REQUIRED`, `UNSAFE_TO_AUTO_TRANSLATE` or `BLOCKED`; `IGNORE` and `WARN`
are refused (a required dimension whose evidence could not be measured must
never read as a pass). A constraint for a kind the tier does not require is
refused, never silently dropped. The output is emitted in canonical kind order,
and `RecipeHash` canonicalizes JSON key order, so equal requests yield equal
hashes and any limit change changes the hash (tested in the intake round-trip
suite through the real recipe parsers).

### 5.1 UV-seam prerequisite (carried to RSP-6G-D)

The existing semantic validity (RSP-6E CORR3 section 11.3) rejects a
missing-UV-seam-edges constraint unless `protectUvSeams` is true, and that kind
is REQUIRED for full coverage, so the builder requires `protectUvSeams: true`.
It does not relax CORR3 11.3. Consequence, demonstrated by the harness corpus:
a primitive without `TEXCOORD_0` cannot be evaluated under a full-coverage
policy. The UV-seam evidence input resolves to `PRESERVATION_INPUT_UNAVAILABLE`
and the tier fails closed. The welded corpus wire `L1-wire-loop-thin-2k` has no
UVs and is such a case; the harness therefore also carries a harness-derived
variant with UVs (`DERIVED-wire-loop-thin-uv`) so the thin-part behavior can be
measured. RSP-6G-D must decide how a UV-less primitive is governed; this slice
only makes the fail-closed behavior visible.

## 6. DF-1: target resolution from the exact RSP-6B preparation evidence

Modules: `geometry-target-resolution.ts` (geometry, pure) and
`geometry-prepared-target-resolution.ts` (intake, the exact-preparation
binding); version `rsp6g.targetResolution.v1` (evidence only, never hashed).

A `SimplifyMesh` recipe carries an ABSOLUTE `targetTriangleCount`, and the
RSP-6C core rejects a target at or above the prepared count. The prepared
count is known only after RSP-6B and can be lower than the inspection count
(RSP-6B removes degenerate triangles). DF-1 Option A therefore resolves the
target from the exact RSP-6B preparation evidence BEFORE any recipe or
candidate exists. The inspection count is, at most, a non-authoritative
pre-filter; the resolver takes no inspection count at all.

Arithmetic (one documented rule, IEEE-754 doubles): `rawTarget =
Math.round(fraction * preparedTriangleCount)`, `target = max(1, rawTarget)`.
When `target >= preparedTriangleCount` the result is `NO_REDUCTION_NEEDED`
(`RESOLVED_TARGET_AT_OR_ABOVE_PREPARED`); a prepared count below 2 cannot be
reduced at all (`PREPARED_TRIANGLE_COUNT_BELOW_MINIMUM_FOR_REDUCTION`). There
is no clamp: a computed `prepared - 1` is a real target. Retention fractions
are a caller-supplied explicit table (`closeView`, `midView`, `distant` per
ladder tier, each in (0, 1], a closer view never retaining less than a more
distant one, a more conservative tier never retaining less than a more
aggressive one); there is no default.

The resolution record binds the answer to its basis: the governed primitive
identity, `preparedTriangleCount` (`GeometryPreparationResult.metrics.
triangleCountAfter` of the exact run), and a deterministic
`preparationEvidenceIdentity` (format tag `rsp6g.preparedBasisEvidence.v1`),
plus tier, role, relevance, the relevance rule that applied, the policy input
identity, the retention fraction actually used, and the resolved target.

Basis enforcement: the wire payload may carry an optional
`expectedPreparedBasis { preparedTriangleCount }`. When present, the candidate
worker compares it with the prepared triangle count its OWN RSP-6B preparation
just produced, BEFORE any preservation extraction, simplification or Stage-40
work. A mismatch is terminal and structured: the job outcome is
`PREPARED_BASIS_MISMATCH`, the slot's standing is `NOT_EVALUATED` with reason
`PREPARED_BASIS_MISMATCH` (expected versus actual recorded, field
`PREPARED_TRIANGLE_COUNT`), later tiers are `NOT_RUN`, and there is no retry,
recompute, clamp or mutation. Only the count crosses the wire; the richer
resolution record stays on the host. Legacy payloads carry no
`expectedPreparedBasis` and skip the check, so the legacy ladder path is
byte-for-byte unchanged and no version bump of the legacy worker protocol is
needed (section 10).

Known limitation (carried forward): preparation resolution runs against the
un-cleaned parsed Document, whereas a tier that also requests B1 asset-safe
cleanup prepares the CLEANED Document. The basis guard would report a
`PREPARED_BASIS_MISMATCH` if cleanup changed the prepared count, which is the
safe direction; resolving against the cleaned Document is a design input for
a later slice.

## 7. DI-1: a precision-only tier without fake simplification

Modules (intake): `geometry-precision-only-recipe.ts`,
`geometry-precision-only-topology-stage.ts`, `geometry-precision-only-job.ts`;
shape version `rsp6g.precisionOnlyTier.v1` (evidence only, never hashed).

A tier that needs NO topology reduction (for example DF-1
`NO_REDUCTION_NEEDED`) but still wants a meaningful precision reduction
(position and/or attribute quantization) must not be represented by a fake
simplification: no invented `targetTriangleCount`, no `prepared - 1`
micro-reduction, no relaxed `SimplifyMesh` rule. The precision-only shape is:

- NO enabled `SimplifyMesh` operation (an enabled one is rejected);
- exactly one enabled `QuantizeGeometryPositions` operation (position policy
  `NONE` is legitimate when the meaningful work is attribute quantization),
  optionally one `QuantizeGeometryAttributes`, positions before attributes;
- at least one MEANINGFUL Stage-40 precision request;
- a `preservation` anchor on the position operation carrying only
  `evidence.protectUvSeams` and the `validation` policy (the recipe schema is
  untouched; the anchor lives inside the existing generic
  `RecipeOperation.parameters`, and the legacy Stage-40 parser still rejects a
  `preservation` key exactly as before);
- a FULL-COVERAGE gate policy with a fail-closed `incompleteEvidenceAction`.

Identity: no new identity mechanism. `RecipeHash` already folds in every
operation's `parameters` (including the anchor), so changing the anchor,
position policy or attribute policy changes `RecipeHash` and therefore
`LogicalOutputIdentity`; `RECIPE_HASH_FORMAT_TAG` is unchanged and no legacy
`RecipeHash` moves. The tier's output identity is the whole-recipe
`computeLogicalOutputIdentity`, exactly the Stage-40 final identity a legacy
Stage-40 tier carries. A `PrecisionOnlyTierIntent` can only be produced by the
trusted parser (module-private `WeakSet` registration).

Execution: `startGeometryPrecisionOnlyCandidateJob` runs the real worker over
the prepared topology (`NO_TOPOLOGY_REDUCTION`). The topology stage returns
explicit outcomes (`NO_TOPOLOGY_REDUCTION`, `NOT_READY_FOR_PRECISION_ONLY`,
`UNSUPPORTED_PRIMITIVE`, `RESOURCE_LIMIT`, `PRESERVATION_INPUT_UNAVAILABLE`)
and the job outcome is `PRECISION_ONLY_OUTCOME` with `topologyStage
{ kind: "NO_TOPOLOGY_REDUCTION", simplifierInvoked: false, ... }`. The
simplifier is never invoked, and a fabricated 6C `NO_REDUCTION` outcome is never
produced (that outcome means "the simplifier ran and produced no size
reduction", which is not true here). The preservation evaluator compares the
final candidate against the same prepared domain. Mutation check: a
precision-only path that dispatches `SimplifyMesh` fails the execution suite
(section 12).

## 8. Vocabulary constants (role, relevance, gate, disposition)

`geometry-policy-vocabulary.ts` holds the role and relevance constants and
guards (section 3.1). `geometry-candidate-disposition-vocabulary.ts` holds
closed constants, types and guards only; there is no disposition evaluator,
no mapping from gate status to disposition, no ranking, no recommendation and
no adoption.

| vocabulary | version marker | members |
| --- | --- | --- |
| candidate dispositions | `rsp6g.candidateDisposition.v1` | `NOT_EVALUATED`, `NO_REDUCTION_NEEDED`, `CANDIDATE_ABSENT`, `INTEGRITY_REJECTED`, `PRESERVATION_REJECTED`, `EVIDENCE_INSUFFICIENT`, `NEEDS_HUMAN_REVIEW`, `RECOMMENDABLE` |
| disposition rules (reserved) | `rsp6g.dispositionRules.v1` | names only the vocabulary contract; versions no behavior |
| disposition reason codes | (same vocabulary) | `NO_GATE_CONSTRAINTS_CONFIGURED`, `INCOMPLETE_GATE_COVERAGE`, `NO_PRESERVATION_EVALUATION`, `PREPARED_BASIS_MISMATCH` |
| gate statuses (existing) | (RSP-6E) | `READY`, `READY_WITH_WARNINGS`, `REVIEW_REQUIRED`, `UNSAFE_TO_AUTO_TRANSLATE`, `BLOCKED` |

A disposition answers "what is the standing of the candidate slot as a whole"
(including slots never evaluated or needing no reduction); a gate status
answers "what did the gate conclude for one evaluated candidate". The two
vocabularies share no value; a mechanical test fails if they ever do.
`RECOMMENDABLE` is a vocabulary word only.

## 9. Harness integration (`tools/geometry-calibration/`, C mode)

The harness extension is narrow and additive: a new `--policy-mechanics` mode
(`node tools/geometry-calibration/cli.ts --profile smoke|standard
--policy-mechanics [--run-twice] --out <dir>`; root script
`geometry:policy-mechanics`), which refuses to combine with `--completeness`,
`--heavy`, `--write-manifest` or `--entry`, and never implies heavy mode. The
A and B modes are untouched in behavior; the edits to `recipes.ts`, `jobs.ts`
and `source-facts.ts` are additive (`buildPolicyMechanicsToolchain()` with
`prepEngineVersion` `prep-engine-rsp6gc-policy-mechanics-harness`, an optional
`expectedPreparedBasis` on harness job construction, and
`primitiveGeometryBuffers`). C mode raises the harness `maxReferenceViewCount`
to 16 so the ten-view governed rig fits; nothing else in the raster budget is
loosened. Outputs: `policymechanics.logical.json` (the logical projection that
is digested) and `policymechanics.md` (Markdown). Timing is never part of the
digest. Evidence version `rsp6gc.policyMechanics.v1`.

Modules: `policy-mechanics-recipes.ts` (TEST-ONLY limit profiles and recipe
builders), `measure-policy-mechanics.ts` (the measurement runner),
`policy-mechanics-evidence.ts` (summary, invariants, gap probe, Markdown),
`orientation-sliver.ts` (diagnostics), `historical-compat.ts` (legacy
compatibility comparison), `harness-version.ts` additions.

What the C evidence records: the rig identity and its ten views (`rigCases`);
the gate cases, each tier's `gateCoverage` (configured, evaluated and
unmeasured kinds) and the new gate dimensions' measures; the DF-1 basis
(inspection estimate versus exact prepared count, the targets each yields,
the exact-basis run and an injected wrong-basis run); the
`NO_REDUCTION_NEEDED` cases with their reasons; the precision-only executions
(`simplifierInvoked: false` in every run); orientation and sliver evidence;
the evaluator, evaluation-shape and rig versions; per-asset source SHA-256
before and after measurement; and the repeat-run logical-determinism result.

TEST-ONLY parameters (none is a product number): three gate limit profiles
(`LOOSE`: every limit at its maximal value, so no measured value can violate
it and a non-`READY` LOOSE result could only come from incomplete evidence;
`MODERATE`: ratio-type limits 0.05,
`THIN_REGION_COMPONENTS` 400, count-type limits 0; `STRICT`: ratio-type limits
0.02, count-type limits 0, all with `onViolation: REVIEW_REQUIRED`); attribute
grids (`normalLevels` 256, 32, 8; `texcoordSteps` 0.0009765625, 0.015625,
0.125); position steps (bounds diagonal / 128); raster sizes (CLOSE_VIEW 64,
MID_VIEW 48 pixels square in the evidence shown); a gap-probe materiality
threshold (0.01). Corpus coverage: smoke uses `L0-lowpoly-sphere-64`,
`L0-normalmap-tangents-sphere` and `L1-sphere-welded-1k`; standard adds
`L1-wire-loop-thin-2k`, `DERIVED-wire-loop-thin-uv`, `L1-blade-thin-2k`,
`L1-sphere-uv-seam-5k` and `L1-normalmap-welded-sphere-5k`. DF-1 cases use
`L0-degenerate-triangles-cube`, `L0-unreferenced-vertex-sphere` and
`L0-lowpoly-sphere-64`; `NO_REDUCTION_NEEDED` cases use
`L0-lowpoly-sphere-64`, `L0-normalmap-tangents-sphere` and `NRN-one-triangle`.
`DERIVED-wire-loop-thin-uv` is a harness-derived asset (the welded thin-wire
corpus entry plus UVs) and is reported as derived, not as a corpus entry.

### 9.1 Orientation-flip and sliver diagnostics (evidence only)

`orientation-sliver.ts` records, per evaluated tier, (a) orientation flips and
(b) triangle-quality classes. These are evidence only; they are NOT gate keys
and change no gate result.

- A flip is a candidate triangle whose geometric normal points against its
  reference normal (`dot < 0`; `dot === 0` is not a flip). Two reference
  definitions exist because two candidate shapes exist:
  `SAME_TRIANGLE_INDEX` (candidate triangle `i` versus source triangle `i`;
  an unchanged index stream, that is position quantization and precision-only
  tiers) and `SOURCE_AREA_WEIGHTED_VERTEX_NORMALS` (the candidate triangle
  versus the sum of the area-weighted normals of every SOURCE triangle
  incident to its three corners; simplification, which never compacts or moves
  the prepared vertex domain).
- A triangle with a zero-length normal on either side is `INDETERMINATE`,
  never a flip. Reported: flipped triangle count, flipped area fraction,
  compared and indeterminate counts.
- Quality classes: `EXACT_DEGENERATE`, `BELOW_PRODUCTION_ZERO_AREA_EPSILON`,
  `NEAR_SLIVER` (non-zero area above the production epsilon and quality below
  the TEST-ONLY threshold 0.05), `HEALTHY`. The harness zero-area epsilon
  (1e-12) mirrors the production constant, and the evidence cross-checks the
  harness zero-area count against the production
  `finalGeometryDegeneracy` count (`zeroAreaCountsAgree`).
- Class transitions (healthy -> sliver / exact degenerate) are recorded for
  precision-only tiers where the same triangle index exists.

### 9.2 POTENTIAL_GATE_GAP probe

A gap probe applies the `MODERATE` TEST-ONLY profile and asks whether any tier
that passes EVERY required C gate nevertheless carries MATERIAL invisible
orientation damage. Materiality is pre-declared and orientation-only: flipped
area fraction >= 0.01 or flipped triangle fraction >= 0.01 (TEST-ONLY). The
probe is non-vacuous: a summary invariant requires that some tiers pass
MODERATE (so the check is about tiers the gate accepted, not about an
always-failing profile). A sliver-only increase (no flips) is reported
separately and transparently, never folded into the material set and never
hidden by moving a threshold. If the material set were non-empty the slice
would STOP and report `POTENTIAL_GATE_GAP`; it is empty in both profiles
(section 11).

## 10. Version and identity decision

| item | before | after | notes |
| --- | --- | --- | --- |
| evaluator implementation version | `geometry-preservation-evaluator-v2` | `geometry-preservation-evaluator-v3` | bumped ONCE for the whole slice (four constraints, two additive evidence fields, widened gate-policy key set); flows into `ToolchainIdentity` and `LogicalOutputIdentity` of every tier that runs preservation evaluation, INTENTIONALLY |
| evaluation output shape | `rsp6e.geometryCandidatePreservationEvaluation.v1` | `rsp6e.geometryCandidatePreservationEvaluation.v2` | two new required fields (`attributeQuantization`, `gateCoverage`); the worker protocol's evaluation-version equality check therefore rejects a stale-shaped evaluation instead of silently accepting it |
| reference view rig | (none) | `rsp6g.gpvr.v1` | provenance only, not `ToolchainIdentity` |
| policy mechanics | (none) | `rsp6g.policyMechanics.v1` | evidence-only marker for the role / relevance vocabulary and the mechanics |
| candidate disposition vocabulary | (none) | `rsp6g.candidateDisposition.v1` | closed constants only |
| disposition rules (reserved) | (none) | `rsp6g.dispositionRules.v1` | names the vocabulary contract; versions no behavior |
| DF-1 target resolution | (none) | `rsp6g.targetResolution.v1` | evidence only; the absolute target it emits enters the recipe (and so the hash), the version marker does not |
| DI-1 precision-only tier shape | (none) | `rsp6g.precisionOnlyTier.v1` | evidence only, never hashed |
| C harness evidence | (none) | `rsp6gc.policyMechanics.v1` | harness evidence version |
| `RECIPE_HASH_FORMAT_TAG`, `LogicalOutputIdentity` format tag | unchanged | unchanged | `packages/processing-ir` has an empty diff |

Decision consequences (each proven, not assumed):

1. `RecipeHash` of an unchanged legacy recipe is unchanged. `RecipeHash` is
   computed in `packages/processing-ir` from the authored recipe JSON before
   any geometry or intake code sees it; that package has an empty diff, and
   the evaluator version is not recipe material. The pre-RSP-6G-B legacy
   golden logical-output identities (`LEGACY_GOLDEN` in
   `geometry-attribute-recipe.test.ts` and `asset-safe-cleanup-recipe.test.ts`)
   still pass byte-for-byte, and test GW12 proves the v2 -> v3 transition
   moves `ToolchainIdentity` and `LogicalOutputIdentity` while `RecipeHash` is
   unaffected. `RecipeHash` canonicalizes JSON key order (`canonicalStringify`),
   so authoring order is identity-neutral.
2. `ToolchainIdentity` and `LogicalOutputIdentity` of every tier whose manifest
   admits the preservation evaluator change, because the evaluator
   implementation version is `ToolchainIdentity` material. This is the
   intended consequence of the single v2 -> v3 transition. A tier that admits
   no evaluator capability is unaffected.
3. The worker basis guard needs no protocol version bump: legacy payloads carry
   no `expectedPreparedBasis` and skip the check, and the legacy helper
   signatures were only type-broadened.
4. RSP-6G-A historical evidence. The A standard digest
   `aff97c42be5cbef2cfaca1e3de17930e49fec907c7de1ba28d2482d6891f656f` and the
   B completeness digest
   `2ab5e62fd8dac4b9fb4f212de8d24b57a52d5312120943a064489583e91fe471` were
   produced under evaluator v2. Two independent proofs are recorded:
   - Pinned-v2 reproduction. With only the two version markers in the
     (gitignored) geometry build output pinned back to the previous generation
     (`geometry-preservation-evaluator-v2` and
     `rsp6e.geometryCandidatePreservationEvaluation.v1`; every other C code
     path live), the A standard run reproduced `aff97c42...` and the B
     completeness run reproduced `2ab5e62f...` exactly, which shows the C code
     paths are legacy-neutral. This is an ad hoc investigation (no tracked
     source was changed; the build output was restored and later rebuilt); the
     outputs `out_a_v2`, `out_b_v2`, their logs and the pin helper are in the
     review bundle.
   - Versioned v3 comparison. The same runs on the final v3 code differ from
     the historical records ONLY in identity-bearing fields, and the
     comparison (`historical-compat.ts`, `compareHistoricalLogical`) reports no
     differing path outside them. Results: A standard: 1302 differing paths, every one identity-bearing, 0 non-identity differing
     paths, and the two records are equal after the identity projection (identity-neutral
     digest `b447e14857bae0b669b77accaba362f9a7ca080ac4b15ddb5132a9fb724fe250` on both sides).
     B completeness: exactly 1 differing path (`harnessToolchainIdentity`), 0 non-identity
     differing paths, equal after the projection (identity-neutral digest
     `c7c45ced47525d9202b50191033bd48284cce9046cbc4f2457cfe534a5635990` on both sides).
     The identity-bearing fields are explicit and mode-specific: for A,
     `harnessToolchainIdentity`, `topologyLogicalOutputIdentity`,
     `precisionLogicalOutputIdentity`, `outputSha256` (per-tier output digests
     that embed the logical output identities) and the M6 integrity record's
     `outputSha256ByTier` lists (the same per-tier digests); for B,
     `harnessToolchainIdentity`. This is the explicit, documented versioning of
     the historical mode that the slice contract anticipates; old evidence is
     not rewritten, and the historical digests remain the recorded historical
     result of the v2 evaluator.
5. The B completeness digest is preserved unless C adds a new versioned
   section: C adds none to the B record (C evidence is a separate mode and a
   separate file).

## 11. Evidence results (TEST-ONLY parameters, final code)

All runs are on the validated platform (Windows, Node v24.21.0, this
repository's built `packages/*/dist`). Repeatability is claimed for this
validated platform only.

| run | passes | logical digest | result |
| --- | --- | --- | --- |
| C smoke (`--profile smoke --policy-mechanics --run-twice`) | 2 | `e57859a7316cfa585d029d495aa63dd4a397252d8e996fa5102bba38401366aa` | EQUAL |
| C standard (`--profile standard --policy-mechanics --run-twice`) | 2 | `3c45c1923484a50c72c4d472f46c2621712197ddc62eb2ce5b03d933cba97ea8` | EQUAL |
| A standard on v3 (`--profile standard --run-twice`) | 2 | `e224a75bb71897fdcacb5f10caca4e159e53b89515608e9c1fca573719683816` | EQUAL |
| B completeness on v3 (`--profile smoke --completeness --run-twice`) | 2 | `5daff1e9b531730bcdd17adf3eef3aa9fc761a80632f4c93218d35ac3d0de502` | EQUAL |

C summary invariants (all true in smoke and standard): full coverage on every
evaluated tier (`everyEvaluatedTierFullyCovered`, `gateTiersWithUnmeasuredKinds`
0); all nine coverage kinds evaluated somewhere; the rig built for every case
and rebuilt equal; ten views in every rig; DF-1 exact-basis runs always MATCH
and the injected wrong basis always fails closed with later tiers `NOT_RUN`;
both `NO_REDUCTION_NEEDED` reasons observed
(`PREPARED_TRIANGLE_COUNT_BELOW_MINIMUM_FOR_REDUCTION`,
`RESOLVED_TARGET_AT_OR_ABOVE_PREPARED`) and no-transform cases dispatch no
job; precision-only executions never invoked the simplifier and left topology
unchanged; every source SHA-256 unchanged; the LOOSE profile is always `READY`
when evaluated while STRICT is violated somewhere; the zero-area counts of the
harness and of production agree; `potentialGateGapObservations` is empty.

| quantity | smoke | standard |
| --- | --- | --- |
| cases: DF-1 / gate / no-reduction / rig | 3 / 27 / 6 / 12 | 3 / 69 / 6 / 32 |
| gate tiers evaluated (all profiles) | 96 | 204 |
| MODERATE tiers evaluated by the gap probe / passing every required gate | 32 / 17 | 68 / 30 |
| precision-only runs | 15 | 15 |
| tiers with orientation-flipped triangles | 2 | 18 |
| tiers whose near-sliver-or-worse count increased | 2 | 23 |
| sliver-only observations while MODERATE passes | 2 | 7 |
| ... of which at or above 1% of triangles | 0 | 2 |
| class transitions (precision-only) | 0 | 0 |
| STRICT diagnostics seen | silhouette XOR, lost ratio, thin-region components, NORMAL deviation, UV degeneracy | the smoke set plus introduced zero-area triangles, introduced collapsed edges and collapsed retained protected edges |

DF-1 measured basis (standard; identical rows in smoke): for
`L0-degenerate-triangles-cube` the inspection count is 14 and the exact RSP-6B
prepared count is 12, so under the TEST-ONLY retention table the inspection
estimate would have targeted 8 / 6 / 3 triangles while the exact basis targets
7 / 5 / 2 (Conservative / Balanced / Aggressive); the other two DF-1 assets
have equal inspection and prepared counts (168 and 64). The injected wrong
basis (prepared count + 1) fails closed at the first tier with
`PREPARED_BASIS_MISMATCH` (for example expected 13, actual 12).

Orientation and sliver observations (standard, evidence only): the largest
orientation damage is on the thin-wire UV asset under position quantization
(`POSITION_STEP`): 113 of the Conservative candidate's triangles flipped
(0.2056 of the area). Under `MODERATE` that tier is `REVIEW_REQUIRED`
(silhouette XOR-over-union, lost silhouette ratio, introduced zero-area
triangles and introduced collapsed edges), so the accepted gate kinds DO catch
it; it is under `LOOSE` (maximal limits) that it reads `READY`. Every
observation where the MODERATE gate passes has at most 2 flipped triangles
(largest flipped-area fraction 0.000174, below the 0.01 materiality
threshold). The quality-class transitions count is 0 in both profiles.

## 12. Tests, wiring and mutation checks

New suites (all wired into root `package.json` `scripts.test` as explicit
`node --test <file>` paths and into `REQUIRED_CANONICAL_TEST_FILES` in
`tools/governance/verify-canonical-test-wiring.test.ts`; the governance suite
went from 54 to 66 tests):

| suite | tests | covers |
| --- | --- | --- |
| `packages/geometry/src/geometry-reference-rig.test.ts` | 23 | rig constants, canonical view order, matrix canonicalization, framing containment, determinism, raster policy, fail-closed input |
| `packages/geometry/src/geometry-preservation-gate-extension.test.ts` | 22 | the four new constraints, `gateCoverage`, the v2 golden differential, the gate-policy snapshot key set (GX22) |
| `packages/geometry/src/geometry-policy-mechanics.test.ts` | 18 | full-coverage builder (FC1-FC13) and disposition / gate vocabulary (DV1-DV5) |
| `packages/geometry/src/geometry-target-resolution.test.ts` | 12 | DF-1 arithmetic, `NO_REDUCTION_NEEDED` reasons, conservative `UNSPECIFIED`, invalid input, basis check |
| `packages/intake/src/geometry-full-coverage-policy-roundtrip.test.ts` | 6 | builder output through the real recipe parsers, closed-key parsing, `RecipeHash` behavior, partial-policy honesty, and two real-worker full-coverage tiers (RT1-RT6) |
| `packages/intake/src/geometry-gate-evidence-wiring.test.ts` | 12 | recipe parsing of the new keys, B2-metrics -> evidence projection, real worker evidence (GW1-GW11), evaluator version transition in the identity chain (GW12) |
| `packages/intake/src/geometry-prepared-target-resolution.test.ts` | 10 | exact-preparation resolution, wrong-basis fail-closed through the real worker (PB1-PB10) |
| `packages/intake/src/geometry-precision-only-recipe.test.ts` | 21 | the precision-only tier shape parser, trust, closed anchor, full-coverage enforcement, legacy isolation and identity (PO1-PO13), the worker payload / result guards (PG1-PG4), the host job (PH1-PH3) and the topology-stage vocabulary (PT1) |
| `packages/intake/src/geometry-precision-only-execution.test.ts` | 8 | real-worker precision-only execution, no simplifier, structured stage outcomes (DI1-DI8) |
| `tools/geometry-calibration/orientation-sliver.test.ts` | 13 | orientation-flip and sliver diagnostics (OS1-OS13) |
| `tools/geometry-calibration/historical-compat.test.ts` | 7 | the historical-evidence compatibility projection, including the M6 `outputSha256ByTier` lists |
| `tools/geometry-calibration/policy-mechanics.test.ts` | 13 | limit profiles, builder shape, gap-probe materiality, derived thin-wire asset, and the real-worker smoke C run including run-twice equality |

Together: 165 new tests in 12 files.

Existing suites extended in place: `geometry-candidate-job.test.ts`,
`geometry-candidate-ladder-job.test.ts`,
`geometry-candidate-ladder-recipe.test.ts` (and the harness `cli.test.ts`: the
default-argument shape now includes `policyMechanics: false`, plus a
`--policy-mechanics` parse / conflict test). A new root script
`geometry:policy-mechanics` runs the smoke C mode. The canonical validation
path never calls any calibration script.

Mutation checks. Each mutant is one exact-string change applied to the source,
followed by the targeted suite (which must FAIL), followed by restoration of
the original bytes with a sha256 comparison. A whole-tree hash of the 63
modified and new in-scope files taken before and after the run was identical.

| mutant | file | targeted suite (baseline) | with the mutant | first failing test |
| --- | --- | --- | --- | --- |
| builder drops a required kind (`COLLAPSED_PROTECTED_EDGES`) | `geometry-full-coverage-gate-policy.ts` | policy mechanics, 18 / 18 | 5 fail | FC1 |
| DF-1 basis-mismatch guard disabled | `geometry-candidate-worker.ts` | prepared target resolution, 10 / 10 | 1 fail | PB6 |
| precision-only routed to the simplifier path | `geometry-candidate-worker.ts` | precision-only execution, 8 / 8 | 7 fail | DI1 |
| `gateCoverage` counts `UNAVAILABLE` as evaluated | `geometry-preservation-gate-coverage.ts` | gate extension, 22 / 22 | 4 fail | GX12 |
| rig view order changed | `geometry-reference-rig.ts` | rig, 23 / 23 | 1 fail | RIG3 |
| rig rounding made non-deterministic | `geometry-reference-rig.ts` | rig, 23 / 23 | 9 fail | RIG4 |
| gate-policy snapshot drops the UV-degeneracy key | `candidate-ladder.ts` | gate extension, 22 / 22 | 1 fail | GX22 |

Every mutant was caught and every file was restored to its original sha256.

## 13. Findings carried forward (facts, not recommendations)

1. The production gate does not see slivers. In the standard C evidence, the
   `DERIVED-wire-loop-thin-uv` asset under `TOPOLOGY_ONLY` Conservative and
   Balanced tiers passes every `MODERATE` required gate (and reads `READY`)
   while the near-sliver count rises by 88 of 921 and 77 of 613 candidate
   triangles, with 0 orientation flips and 0 silhouette XOR. An ad hoc 3D
   deviation probe (scratch script and output recorded in the bundle as an
   ad hoc investigation, not shipped code) measured two-sided vertex-to-surface
   distance and surface area: every candidate vertex lies on the source
   surface (maximum 0), the worst source-vertex distance to the candidate is
   0.0024 scene units (0.6 times the tube radius 0.004), and the area ratios
   are 0.989 (Conservative) and 1.014 (Balanced). The Aggressive tier of the
   same asset (0.0059 scene units) is `REVIEW_REQUIRED` under `MODERATE`. So
   the two passing candidates are geometrically faithful. This is reported
   as an observation, not a `POTENTIAL_GATE_GAP` (the pre-declared materiality
   is orientation-only and the set is empty); whether a sliver-rate gate key
   is warranted is a design input for RSP-6G-D / RSP-6G-E, and the reviewer
   may overrule the classification.
2. Immaterial near-degenerate flips exist where the gate passes (for example 1
   of 662, 1 of 346 and 2 of 1960 triangles; flipped-area fraction at most
   0.000174).
3. The gate's zero-area epsilon (1e-12, mirrored from production) does not
   count quality-near-zero needle triangles that position quantization can
   produce; those show up only in the harness near-sliver class.
4. Thin-region component counts at the TEST-ONLY 32-64 pixel rasters are
   dominated by raster-edge noise; a thin-region limit would need calibration
   (RSP-6G-D) before it means anything.
5. A primitive without `TEXCOORD_0` fails closed under a full-coverage policy
   (`PRESERVATION_INPUT_UNAVAILABLE`, section 5.1). The welded corpus wire has
   no UVs; the harness measures a derived UV variant instead.
6. Four oblique directions are each the sole raiser of the worst silhouette
   XOR for some tier (section 3.2), which supports keeping all four.
7. DF-1 resolves against the un-cleaned parsed Document; a tier that also runs
   B1 cleanup prepares the cleaned Document (section 6).
8. Role mechanics select no number before RSP-6G-D; `UNSPECIFIED` is
   conservative wherever it is consumed (sections 3.1 and 6).
9. The incomplete-evidence action behaviors for a full-coverage policy are
   limited to review-class or fail-closed values; `IGNORE` and `WARN` remain
   legal only for legacy (partial) policies.

## 14. Limits and non-claims

- No number in this slice is a product number, a preset or a recommendation;
  every limit, raster size, retention fraction, grid value and threshold
  quoted here is TEST-ONLY.
- Repeat-run logical determinism is demonstrated on the validated platform
  (Windows, Node v24.21.0) only.
- The harness evidence describes a fixed corpus; it is not a coverage claim
  about production assets.
- This slice makes no claim that RSP-6G-C, RSP-6G or RSP-6 is closed and no
  claim that RSP-7 is authorized. Independent review follows this slice.
