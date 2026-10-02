# RSP-6G-D: Bounded Geometry Calibration (Calibrated Catalog V1, Policy Resolver, Heavy-Source Admission)

> This slice turns the RSP-6G-C mechanics into a CALIBRATED, VERSIONED,
> evidence-backed geometry policy surface: a Geometry Policy Catalog V1, a pure
> deterministic resolver, an information-budget diagnostic, a calibrated
> recipe-operation builder, a heavy-source admission policy and a progressive
> heavy-source benchmark. Every emitted number carries provenance and traces to
> a measured, declared candidate grid.
>
> Catalog V1 is **`CALIBRATED_ON_RSP6_GEOMETRY_GOLDEN_SUBSET_V1`**: it was
> measured on the 21 RSP-6 geometry fixtures listed in
> `RSP-6G-D_CALIBRATION_EVIDENCE.md`, not on a final golden corpus. It contains
> no profile mapping (Brutalist PSX Raw, Clean Early-PS2, PS1 Survival Horror),
> no creator-facing default, no recommendation, no ranking, no best-tier
> selection and no candidate disposition. RSP-6G-E owns the candidate-disposition
> evaluator; RSP-7 owns the production flow; profile mappings and creator
> defaults are later, separately reviewed work.
>
> RSP-6G-D CORR1 (the narrow correctness correction after the first independent
> review) adds three things and changes no calibrated number: a mesh-local
> position-precision SCALE-RISK evidence object with a bounded TEST_ONLY scale
> probe (section 10.2); heavy-admission truth for a source whose byte size
> exceeds the full-source bound while a strict subset is processable (section
> 9.1); and the silhouette, material-complexity and scale-risk evidence channels
> of the information-budget diagnostic (section 10.1). Section 16 records what
> changed and what did not.
>
> This document does not claim RSP-6G-D closed, RSP-6G closed, RSP-6 closed, or
> RSP-7 authorized. Independent review comes after this implementation slice.

Governing contracts: `RSP-6G_PLANNING_CORR1.md`, `RSP-6G_PLANNING_ANALYSIS.md`,
`RSP-6G-A_MEASUREMENT_EVIDENCE.md`, `RSP-6G-B_IDENTITY_VERSION_DECISION.md`,
`RSP-6G-C_IMPLEMENTATION_STATUS.md` (Project docs `claude/...`). Companion
repository documents: `RSP-6G-A_MEASUREMENT_HARNESS.md`,
`RSP-6G-B_CANONICAL_GEOMETRY_COMPLETENESS.md`,
`RSP-6G-C_PRESERVATION_POLICY_MECHANICS.md`, and the numeric record
`RSP-6G-D_CALIBRATION_EVIDENCE.md`.

## 1. Baseline and provenance

| item | value |
| --- | --- |
| repository / branch | `caosvein/RetroStage-Prep`, `main` |
| baseline | `HEAD = origin/main = 636c6383699a90dfdb19dd85f379b85eef1e2ca4`, nothing staged, no stash |
| RSP-6G-C implementation commit | `8fd78e04322dbef29aa9a178b177120f6de42174` |
| canonical authority | `RSP-SOURCES-V10-FREEZE1`, `verify:frozen` aggregate digest `e31f804a8822245f12f84eb69923f96f37b0556862731ada8dc31e4b7d021036` |
| dependency baseline | 49 direct / 7 native-WASM, unchanged; no new dependency |
| `packages/processing-ir` | unchanged (empty diff) |
| validation baseline | 2127 / 2127 root tests |
| measurement host | Node v24.21.0, Windows 10 (10.0.19045) x64, Intel Core i5-10200H, 8 logical cores, 7.79 GiB RAM |

All changes are uncommitted, unstaged working-tree changes against that
baseline. `AGENTS.md`, `PROJECT-STATE.md`, `governance/frozen/**`,
`pnpm-lock.yaml`, `apps/desktop/**` and `packages/preview-babylon/**` are
untouched.

## 2. What RSP-6G-D owns, and what it does not

RSP-6G-D owns: (1) the calibration protocol and its declared candidate grids;
(2) Geometry Policy Catalog V1 (`rsp6g.geometryPolicyCatalog.v1`); (3) the
pure policy resolver (`rsp6g.geometryPolicyResolver.v1`); (4) calibrated
simplification parameters (retention, `targetError`, preservation intent),
Geometry Precision (position step, NORMAL levels, TEXCOORD step and sets, and
the explicit absence of a value where the evidence says so), gate limits,
preservation raster sizes and the thin-part policy; (5) the role / relevance
policy tables; (6) first-pass information-budget diagnostics; (7) D-owned
execution budgets and the heavy-source admission vocabulary with a progressive
heavy ladder; (8) per-number provenance, monotonicity proofs and
distinguishability tables; (9) the historical A / B / C compatibility proof and
the budget-independence proof.

It does not own, and this slice does not contain: a candidate disposition,
recommendation, ranking, best-tier or auto-selection (RSP-6G-E); profile
mappings or creator-facing defaults; UI, Babylon, workspace, export or RSP-7;
texture or material translation; UV regeneration; topology repair; a second
simplifier; skinned, morph or hero-prop policy; automatic role or relevance
detection; edits to frozen sources; or any new dependency. RSP-6G-C mechanics
(`rsp6g.gpvr.v1`, evaluator v3, evaluation shape v2, `gateCoverage`,
full-coverage policy, DF-1, `PREPARED_BASIS_MISMATCH`, `NO_REDUCTION_NEEDED`,
DI-1, evidence-only orientation / sliver diagnostics) are used unchanged.

## 3. Calibration protocol

The protocol (`tools/geometry-calibration/d-protocol.ts`, version
`rsp6gd.calibrationProtocol.v1`) is declared BEFORE any D measurement or
selection runs and contains no product number. It declares:

- the candidate grids (values that are TESTED, never emitted unless a pure
  selection function picks one from measured evidence): square raster edges
  (32 to 256, plus a 384 convergence reference that is never a candidate), DF-1
  retention fractions (0.95 down to 0.025), `targetError` (1 down to 0.001),
  position step as a fraction of the prepared bounds diagonal, NORMAL levels,
  TEXCOORD steps, thin-part distance / minimum-lost-pixel policies, and the
  gate-limit ladders (ratio, radian, per-triangle count rate and an absolute
  thin-component count ladder). Grid version `rsp6gd.calibrationGrid.v2`; the
  measured experiment grids keep `rsp6gd.calibrationGrid.v1` so a gate-limit
  ladder amendment never invalidates measured rows;
- the SELECTION-RULE PARAMETERS (tolerance anchors in pixels per tier and per
  precision level, raster convergence epsilon and quantile, the benign
  flipped-area ceiling, the damaging-tolerance multiple, required fixture
  coverage, the minimum fixture count for role variation, the intent tie
  tolerance, the distinguishability separation and fraction thresholds). They
  are the only selection inputs that are not measured; they are recorded in the
  evidence and SWEPT (x0.5 / x2) in a sensitivity table so the dependence of
  every selected value on them is visible;
- the fixture registry: which corpus (or derived) assets calibrate which
  parameter families and which are review-class (recorded, not used to select),
  decided from the corpus' own category tags and structural facts and never
  from a measured outcome.

The selection rule is versioned `rsp6g.geometryCalibrationSelection.v1`. It is
calibration provenance, NOT a `ToolchainIdentity` for execution: a later change
to the rule is a new calibration run and a new catalog version, and an existing
recipe never changes.

### 3.1 Experiments

| stage | question | rows |
| --- | --- | --- |
| E1 | at which raster edge do the silhouette measures converge toward the 384 reference? | fixtures x rasters x probe retentions |
| E1b | which thin-part policy flags real thin loss with the least benign noise? | thin / noise fixtures x relevance rasters x policy |
| E2 | how does the oracle deviation grow as retention falls? | fixtures x DF-1 retention grid |
| E2b | does any preservation intent beat the baseline intent? | fixtures x intents x probe retentions |
| E2c | does a `targetError` guard protect more fixtures than no guard? | fixtures x selected retentions x `targetError` grid |
| E3 | what do the production gate measures read at the selected shape (benign and damaging controls)? | fixtures x tiers x relevances |
| E4 | how large are the position displacement, NORMAL angular and UV deviations per precision grid value? | fixtures x position / NORMAL / TEXCOORD grids |
| E4b | do tier and precision interplay, and are adjacent tiers / precision levels distinguishable? | fixtures x tiers x precision levels |

Experiments run through the real worker path and never select; the pure
functions in `d-selection*.ts` select from the rows alone, so the checked-in
evidence can be re-derived and compared. Stage rows are cached by input digest
(a resumable stage store) and a `--run-twice` run measures the whole pipeline a
second time with NO cache and requires equal logical digests.

### 3.2 How a catalog cell obtains its value

Every catalog entry records a calibration STATUS (`CALIBRATED`,
`NONE_WITH_EVIDENCE`, `UNCHANGED_FROM_EXISTING_WITH_EVIDENCE`,
`NOT_APPLICABLE`, `REVIEW_REQUIRED`, `INSUFFICIENT_EVIDENCE`) and a DERIVATION
(`MEASURED`, `BORROWED_FROM_MEASURED_ROLE`, `MONOTONICITY_CLOSURE`,
`UNSPECIFIED_MOST_CONSERVATIVE`, `DIRECT`, `LARGEST_TESTED_CANDIDATE_FALLBACK`,
`RIG_RULE_UNSPECIFIED_MAX`, `DECLARED_NOT_CALIBRATED`). The assembler's rules:

- a selection function only ever chooses a value from the declared grid; there
  is no interpolation, no runtime search and no invented value;
- a cell whose whole candidate grid passes for every applicable fixture is
  `INSUFFICIENT_EVIDENCE` (the grid floor is not binding) and never loosens a
  table below a `CALIBRATED` donor (PA-2);
- a cell for which no grid value satisfies the anchor is
  `NONE_WITH_EVIDENCE`; its value is the explicit `null` (a NONE policy), never
  a fabricated number. NONE is allowed ONLY for `precision.POSITION`,
  `precision.NORMAL` and `precision.TEXCOORD`;
- monotonicity is enforced by closure along the tier axis (Conservative is at
  least as conservative as Balanced, as Aggressive), the relevance axis
  (CLOSE_VIEW at least as conservative as MID_VIEW, as DISTANT) and the
  precision-level axis (HIGH at least as fine as MEDIUM, as COARSE). For
  retention, `targetError` and precision a cell that breaks the order is moved
  toward the conservative value and never loosens anything; for gate limits,
  whose calibration guarantee is "never flag a benign candidate", the
  less-conservative neighbour is loosened up to the more-conservative
  neighbour's value so every measured benign candidate still passes. Either way
  the cell is tagged `MONOTONICITY_CLOSURE` and the pre-closure selected
  candidate is preserved in the entry;
- a cell that evidence cannot bind (status other than `CALIBRATED`, or fewer
  applicable fixtures than the declared minimum for role variation) takes the
  most conservative `CALIBRATED` value among the other measured role's cells
  (`BORROWED_FROM_MEASURED_ROLE`): role variation is emitted only where it was
  measured;
- `UNSPECIFIED` role and `UNSPECIFIED` relevance are DERIVED, never measured:
  each takes the most conservative of its explicit counterparts, per axis
  (`UNSPECIFIED_MOST_CONSERVATIVE`), and can never be looser than any explicit
  value (see section 6);
- the amendments the protocol needed after seeing data (PA-1 to PA-7) are
  recorded verbatim in the evidence with the observation that motivated each;
  none was applied silently (see the evidence document, section 2.4).

## 4. Catalog schema and version

| item | value |
| --- | --- |
| catalog version | `rsp6g.geometryPolicyCatalog.v1` |
| status label | `CALIBRATED_ON_RSP6_GEOMETRY_GOLDEN_SUBSET_V1` |
| selection rule version | `rsp6g.geometryCalibrationSelection.v1` |
| resolver version | `rsp6g.geometryPolicyResolver.v1` |
| information-budget version | `rsp6g.geometryInformationBudget.v1` (diagnostic only) |
| catalog module | `packages/geometry/src/geometry-policy-catalog.ts` (GENERATED; export `GEOMETRY_POLICY_CATALOG_V1`) |
| numeric record | `tools/geometry-calibration/rsp6g-d-calibrated-catalog-evidence.json` (implementation evidence, not a frozen Source 05 edit) |

The catalog module is generated from the evidence record by
`d-catalog-generator.ts` (`--emit-catalog`) and is never hand-edited. It is
plain, closed data: families (units, selection rule, measurement digest, grid
id) holding entries (parameter id, role, relevance, context = tier or precision
level, value, status, derivation, fixture set ids, selected candidate, limitation),
plus the named candidate grids and the named fixture sets. 531 parameters:
14 grid families of 36 cells each (retention, `targetError`, seven gate-limit
families, position / NORMAL / TEXCOORD precision, NORMAL-quantization deviation
and introduced-UV-degeneracy limits) plus 27 single-valued parameters
(raster edge, thin-part policy, preservation intent, admission bounds,
execution budgets, gate-policy dispositions). `findGeometryPolicyProvenance` /
`listGeometryPolicyProvenance` rebuild the full flat provenance record of any
number: value, units, role, relevance, context, status, derivation, fixture ids,
binding fixture ids, tested candidate values, selected candidate, selection
rule, measurement digest and limitation.

A catalog's label, version, parameter ids and provenance are NOT recipe
material (section 7). During this pre-promotion cycle corrections stay inside
v1; once Catalog V1 is promoted, its numeric meaning is not mutated silently:
a materially different calibrated catalog is a new catalog version or an
explicitly versioned replacement.

### 4.1 Catalog and evidence validation

`d-catalog-validation.ts` (`--validate-catalog`, validation version
`rsp6gd.catalogValidation.v1`) is a machine check, not a review step. It fails
the catalog (exit 5) on: a missing or unexpected parameter, duplicate ids, an
identifier the builder would not emit, an unknown role / relevance / tier /
precision level, a non-finite or out-of-range number, a status or derivation
outside the closed vocabularies, broken monotonicity (588 checks across the 14
grid families), UNSPECIFIED loosening (resolver-level checks over every
role / relevance pair plus measure-level checks over every benign row), a
required gate limit absent or a gate-coverage mismatch over 936 resolver cells,
an unsupported attribute domain, a number whose provenance is incomplete, a
catalog value not equal to its evidence row, a catalog whose evidence digest
differs from the evidence record, damaging controls that do not fire under the
FINAL limits, a `POTENTIAL_GATE_GAP`, resolver non-determinism across 204
requests, and a missing or non-matching budget-independence record.

## 5. Resolver behavior

`resolveGeometryPolicy(request, catalog)` is pure and deterministic: no clock,
no I/O, no environment, no profile, no default, no inference. The request is
explicit:

- `role` (`STATIC_PROP`, `ENVIRONMENT_MODULE`, `UNSPECIFIED`);
- `relevance` (`CLOSE_VIEW`, `MID_VIEW`, `DISTANT`, `UNSPECIFIED`);
- `precisionLevel` (`PRECISION_NONE`, `PRECISION_HIGH`, `PRECISION_MEDIUM`,
  `PRECISION_COARSE`);
- `preparedBounds` (mesh-shared bounds of the PREPARED positions) and the exact
  RSP-6B `preparedTriangleCount`;
- `attributePresence` (NORMAL present, TEXCOORD_0 present), supplied from the
  prepared evidence and never inferred here.

It returns `RESOLVED` with a plain-data resolution or `INVALID_REQUEST` with one
of `INVALID_ROLE`, `INVALID_RELEVANCE`, `INVALID_PRECISION_LEVEL`,
`INVALID_BOUNDS`, `INVALID_PREPARED_TRIANGLE_COUNT`,
`INVALID_ATTRIBUTE_PRESENCE`, `CATALOG_INCOMPLETE`, `CATALOG_VALUE_UNUSABLE`. A
refusal is a structured outcome: no clamp, no retry, no fallback.

A resolution carries ABSOLUTE numbers only:

- the role-specific DF-1 target policy (retention per tier), to be resolved
  against the exact prepared basis;
- the calibrated relevance-to-raster table the Reference View Rig consumes, the
  thin-part policy and the preservation intent (`mode`, border protection,
  UV-seam protection, which is always `true`, and the fallback);
- per tier: `targetError`, the explicit gate constraints and which attribute
  channels the tier quantizes. Count gate limits are stored as rates and
  resolved to `ceil(rate x preparedTriangleCount - 1e-9)`; the thin-region
  component limit is an ABSOLUTE count (PA-6) and is passed through unscaled;
- precision: the recipe-shaped position policy (step = catalog diagonal fraction
  x the prepared bounds diagonal), NORMAL levels, TEXCOORD step with `sets`
  always `[0]`, and `requestsQuantization`, which is `false` when a non-NONE
  level resolves every cell to NONE or the attribute is absent, so a tier shape
  never pretends to quantize nothing;
- `onViolation` (a review-class disposition, never a pass) and
  `incompleteEvidenceAction` (always fail-closed, never `IGNORE` or `WARN`);
- one provenance reference per emitted number (parameter id, value, status,
  derivation) and plain-language notes for every number that is not plain
  `CALIBRATED`.

`d-catalog-validation` proves resolution determinism (204 requests, 0
mismatches) and that every resolved number has a provenance record (516 numbers
checked).

## 6. Role and relevance semantics

Role and relevance are ALWAYS explicit request fields. There is no automatic
detection, no hero-prop role and no default. Measured roles are
`STATIC_PROP` and `ENVIRONMENT_MODULE`; measured relevances are `CLOSE_VIEW`,
`MID_VIEW` and `DISTANT`. `UNSPECIFIED` is honest and never loosens:

- `UNSPECIFIED` role takes, per cell, the most conservative value of the
  explicit roles; `UNSPECIFIED` relevance takes the most conservative of the
  explicit relevances; both unspecified compose. "Most conservative" is the
  higher retention, the lower gate limit and the finer precision step, resolved
  per axis. For a precision family the explicit `NONE` (do not quantize) is the
  finest state and therefore the MOST conservative: an `UNSPECIFIED` role or
  relevance with any `NONE` entry is `NONE`, and a step is never applied where a
  measured role's evidence says no step is safe;
- the validator re-checks that no `UNSPECIFIED` cell is looser than any
  explicit counterpart, both by comparing resolver output over every request and
  by comparing the measured benign rows against the derived limits;
- the preservation raster for `UNSPECIFIED` relevance is the rig's own rule
  (the maximum of the explicit rasters), recorded as `RIG_RULE_UNSPECIFIED_MAX`
  with status `INSUFFICIENT_EVIDENCE` because the explicit close / mid rasters
  did not converge within the declared epsilon (evidence document, section 5).

## 7. Identity rules

The catalog and the resolver run BEFORE recipe construction. What reaches a
recipe is only ABSOLUTE numbers and operations:

```
catalog -> resolveGeometryPolicy (absolute numbers + provenance references)
        -> DF-1 resolveGeometryTopologyTarget (absolute target | NO_REDUCTION_NEEDED)
        -> buildCalibratedTierOperations (operation parameters, built through the
           full-coverage gate builder and the Reference View Rig)
        -> createRecipeOperation -> existing recipe parsers (closed-key, trusted)
```

- Catalog labels, versions, parameter ids and provenance never enter the
  operations. Two catalogs that emit the same absolute numbers produce
  byte-identical operations and the same `RecipeHash`; an old recipe stays
  reproducible from its stored absolute numbers because nothing is re-looked up
  at execution.
- The only label inside the parameters is the recipe parsers' own
  `geometryPrecisionIntent`, which is recipe material by the existing contract.
- `RECIPE_HASH_FORMAT_TAG` (`"rsp4.recipeHash.v2"`) is not changed, and no
  recipe, operation, source or output identity format changes.
- The calibration selection-rule version, catalog version and status label are
  provenance, not execution identity.
- The information-budget diagnostic (including its silhouette, material and
  scale-risk channels), the mesh-local precision scale-risk evidence, the
  admission decision and every version marker of those evidence-only objects
  (`rsp6g.geometryInformationBudget.v1`,
  `rsp6g.meshLocalPrecisionScaleEvidence.v1`,
  `rsp6g.heavySourceAdmission.v1`) are NOT recipe material, NOT
  `ToolchainIdentity` material and NOT `LogicalOutputIdentity` material: the
  intake integration tests (CI9 to CI11) prove that attaching, removing or
  changing any of them leaves the `RecipeHash`, the operations, the parameters
  and the `ToolchainIdentity` byte-equal, and the scale probe proves the
  candidate bytes do not depend on the instance scale.

## 8. Budget rules

D owns its execution budgets; it does not alter `DEFAULT_PREVIEW_RESOURCE_BUDGET`
or the desktop preview policy. The catalog records the deep-analysis budgets,
the per-stage job timeouts, the preservation-raster limits and the budget
profile factors, each with a status (see the evidence document, section 9). One
evidence-driven change is carried: the per-primitive deep-analysis budget in
`packages/intake/src/gltf-transform-job.ts` is lowered from 500,000 to 200,000
triangles, because the heavy ladder showed that a 501,000-triangle primitive,
processed under a lifted budget, needed 31.5 s for its slowest candidate job on
the measured host class: about half of the 60 s product candidate timeout, so
the declared x4 timeout headroom (15 s) was not met, while the 200,344-triangle
rung's slowest candidate job (13.3 s) met it (finding `DEEP_BUDGET_LOWERED`);
the admission primitive bounds are capped at that budget
(`ADMISSION_BOUND_CAPPED_BY_DEEP_BUDGET`).

**Budgets are orchestration inputs, not identity.** A budget or timeout decides
whether a job finishes; it never changes what a finished job produces. The
budget-independence proof (`d-budget-independence.ts`, `d-budget-compare.ts`)
runs six catalog-resolved cases through the REAL worker under budget A (the
harness budgets) and a much larger, still sufficient budget B (count factor 64
versus 4, 240,000 ms versus 120,000 ms per job, 32 versus 16 reference views,
raster edge 1024 versus 384, deep-analysis multiplier x4). For every tier that
produced a candidate under both budgets it requires equal `RecipeHash`,
`LogicalOutputIdentity`, topology and precision logical output identities,
indices / positions / tangents digests, `dataSha256` and `outputSha256`. Any
difference is a NEW IDENTITY ISSUE (stop, exit 6); a tier that succeeded under
one budget only, or no compared tier, is `INSUFFICIENT_EVIDENCE` (exit 7),
never independence. Result: INDEPENDENT, 18 compared tiers, 0 mismatched, 0
one-sided. The proof runs against an in-memory catalog generated from the
pre-proof evidence, and the shipped catalog must carry the same numbers
(`catalogNumbersDigest` equality), so the proof is not circular.

## 9. Heavy-source admission semantics

`packages/intake/src/geometry-admission-policy.ts`
(`rsp6g.heavySourceAdmission.v1`, evidence-only) answers one question from a
few cheap pre-processing facts (source bytes and one triangle count per
primitive) and five explicit, evidence-backed bounds: may this source be
processed here, and at what evidence level?

| outcome | meaning |
| --- | --- |
| `PROCESS` | every fact is within the bounds proven safe with FULL evidence |
| `PROCESS_REDUCED_EVIDENCE` | within the bounds proven safe only with reduced evidence; a primitive above the deep-analysis budget is processed with its analysis honestly reported incomplete, which the full-coverage gate treats as a review-class event, never a pass |
| `DEFER_TO_SUBSET` | whole-source processing is not proven (bytes and / or triangles) but the source has at least two triangle-carrying primitives and a strict subset of them satisfies the FULL-evidence geometry bounds; a CONTINUATION decision, not a safety claim about any subset; nothing picks, creates, estimates or starts a subset (section 9.1) |
| `REJECT_WITH_DIAGNOSTIC` | nothing is proven safe, or the facts or bounds are unusable |

The vocabulary is deliberately NOT the RSP-6G-E candidate-disposition
vocabulary: admission decides whether processing may START; a disposition
judges a finished candidate. The policy FAILS CLOSED: a `null` bound means "no
evidence that any size is safe" and is never satisfied; a non-positive,
non-finite or mis-ordered bound makes the policy invalid and the outcome
`REJECT_WITH_DIAGNOSTIC`; invalid facts do the same. It performs no retry,
relaxation, subsetting, recommendation or ranking, reads no clock or memory
probe and has no default bounds: the shipped bounds come from the calibrated
catalog (`resolveGeometryAdmissionBoundsFromCatalog`).

The bounds come from a PROGRESSIVE, isolated, safe-stopping heavy ladder
(`pnpm run geometry:calibration:heavy`; not part of `pnpm test` or `validate`
beyond a tiny end-to-end smoke rung). Each rung runs in its own child process,
so an out-of-memory crash or hang ends that process and is recorded as the
rung's status (`OK`, `TIMED_OUT`, `OUT_OF_MEMORY`, `CRASHED`, `FAILED`, or
`REFUSED_RESOURCE_LIMIT` when the product's own budget declined the size before
any heavy work, which proves nothing about heavier work); the first non-OK rung
stops its progression and later rungs are recorded
`NOT_EXECUTED_AFTER_FIRST_NON_OK`, never retried. A rung is also NOT executed
(`NOT_EXECUTED_ABOVE_SAFE_BOUND`, nothing claimed about it) when the predicted
peak resident memory, with a 1.25 prediction margin, exceeds 0.7 of the host's
memory. Two deep-analysis probe rungs measure what the budgets would permit
above the product value. The
documents never claim universal polygon support: every bound is worded as
"measured on `<environment>` up to `<rung>` under `<budget profile>` with
`<outcome>`" (evidence document, section 10).

### 9.1 Admission truth: what the byte bound is, and is not (CORR1)

RSP-5 owns intake and the identity of any subset of a source. D's admission
governs only whether geometry processing of the FULL source may start.
Consequently:

- `maxSourceBytes` is a FULL-SOURCE geometry-processing evidence bound: the
  largest source size that completed on the measured host class under isolated
  execution. It is NOT a universal import ceiling and it says nothing about
  any subset. It is not deleted and not recalibrated (5,610,745 bytes; the
  triangle bounds are unchanged: 3,024,000 / 200,000 full evidence, 30,240,000
  / 200,000 reduced evidence).
- The check order is fixed: (1) an invalid policy is `REJECT_WITH_DIAGNOSTIC`;
  (2) invalid facts are `REJECT_WITH_DIAGNOSTIC`; (3) full-source eligibility:
  `PROCESS` and `PROCESS_REDUCED_EVIDENCE` each require every bound they name,
  the byte bound included, to be proven and satisfied; (4) the strict-subset
  continuation; (5) otherwise `REJECT_WITH_DIAGNOSTIC` (reason
  `NO_PROCESSABLE_SUBSET`).
- A source above the byte bound is therefore NEVER `PROCESS` or
  `PROCESS_REDUCED_EVIDENCE`, but it no longer suppresses a valid continuation:
  it is `DEFER_TO_SUBSET` exactly when the strict-subset predicate holds, with
  the reasons `SOURCE_BYTES_ABOVE_SAFE_BOUND` and
  `STRICT_SUBSET_WITHIN_FULL_EVIDENCE_BOUNDS_EXISTS`.
- The strict-subset predicate: at least two triangle-carrying primitives AND
  some strict subset of them satisfies the FULL-evidence bounds. No byte
  estimate is made for a subset (a subset's size is not known before it is
  built). Every fitting subset contains the smallest primitive, so the
  predicate is equivalent to: at least two primitives, both full-evidence
  bounds proven, and the smallest primitive alone no larger than the
  full-evidence primitive bound and the full-evidence source bound.
- `DEFER_TO_SUBSET` is a continuation decision, not a safety claim: it says a
  subset is worth asking RSP-5 / the creator for, never that a particular
  subset is safe. D does not create, extract, select, rank or run a subset and
  does not retry anything. Byte size does not always outrank subset
  availability, and subset availability never admits the whole source.

| input (bounds as accepted) | outcome |
| --- | --- |
| bytes above the bound, two primitives, a strict subset within the full-evidence bounds | `DEFER_TO_SUBSET` |
| bytes above the bound, a single primitive | `REJECT_WITH_DIAGNOSTIC` |
| bytes above the bound, no primitive within the full-evidence bounds | `REJECT_WITH_DIAGNOSTIC` |
| aggregate triangles above even the reduced-evidence bound while every primitive is individually within the full-evidence primitive bound | `DEFER_TO_SUBSET` |
| every fact within the full-evidence bounds (bytes at the bound included) | `PROCESS` |
| aggregate above the full-evidence bound, within the reduced-evidence bounds, bytes proven | `PROCESS_REDUCED_EVIDENCE` |
| one primitive above every bound | `REJECT_WITH_DIAGNOSTIC` |

The evidence block `heavyAdmissionSubsetSemantics` re-evaluates these counts-only
cases over the shipped bounds on every calibration run; the 30M-triangle heavy
ladder is NOT re-run.

## 10. Calibrated recipe builder and information-budget diagnostics

`geometry-calibrated-recipe-builder.ts` (`rsp6g.calibratedRecipeBuilder.v1`,
evidence-only) turns ONE resolution plus ONE DF-1 target record into the recipe
OPERATIONS of one ladder tier: an optional `AssetSafeCleanup`, then
`SimplifyMesh` (simplification tiers only), then `QuantizeGeometryPositions`,
then `QuantizeGeometryAttributes`, in the worker's fixed order. The gate policy
always comes from the C full-coverage builder, never `gatePolicy: {}` and never
an `IGNORE` / `WARN` incomplete-evidence action. It builds no recipe object,
source graph, selection or toolchain, performs no calibration, default, clamp or
retry, and refuses with structured codes (`TARGET_RECORD_MISMATCH`,
`OPERATION_ID_PREFIX_INVALID`, `RIG_REFUSED`, `GATE_POLICY_REFUSED`).

`geometry-information-budget.ts` restates, per asset and tier, what a resolution
asks of one prepared primitive in units a reviewer can sanity-check (kept
triangles and retention fraction, absolute position step over the bounds
diagonal with grid cells and bits per axis, NORMAL levels, TEXCOORD step,
preservation raster size, the count of non-`CALIBRATED` numbers). It is
DIAGNOSTIC ONLY: it ranks, recommends and scores nothing and reads no mesh data.

### 10.1 Information-budget evidence channels (CORR1)

The record keeps its version (`rsp6g.geometryInformationBudget.v1`) and every
pre-CORR1 field (role, relevance, topology budget per tier, position / NORMAL /
TEXCOORD precision budget, preservation raster, non-calibrated count) in the
same order; it gains four fields. `GeometryInformationBudgetInput` now REQUIRES
three channels so a caller states `NOT_MEASURED` or `NOT_APPLICABLE`
explicitly instead of silently omitting one:

| field | content |
| --- | --- |
| `silhouetteEvidence` | structured FACTS read from the existing preservation evidence over the reference views: the raster edge it was measured at, reference / measured view counts, the worst and mean `xorOverUnion`, the worst view's `lostOverSource`, the number of views with thin-part evidence and the sum of their flagged lost thin components. It is not an importance score |
| `materialComplexityEvidence` | material count, primitive-material assignment count and the existing material-boundary evidence (itself a channel: it can be unmeasured) |
| `scaleRiskEvidence` | the mesh-local position scale-risk evidence of section 10.2, carried exactly, with its own status vocabulary and review diagnostic |
| `evidenceCoverage` | which of the three are known (`MEASURED`) or `NOT_APPLICABLE`, which are missing (`missingEvidence`: `SILHOUETTE`, `MATERIAL_COMPLEXITY`, `MATERIAL_BOUNDARY`, `SCALE_RISK`) and whether the scale evidence describes the same position request as the resolution it sits beside |

Availability vocabulary: `MEASURED` (facts carried exactly, never re-rounded),
`NOT_MEASURED` (a reason, no numbers: a missing value is never read as zero) and
`NOT_APPLICABLE` (a reason, no numbers: for example no position quantization was
requested, so the scale channel does not apply). Partially measured scale
evidence counts as `NOT_MEASURED` in the coverage summary: it is missing, never
complete. `UNAVAILABLE` and `SKIPPED_RESOURCE_LIMIT` analysis evidence project
to `NOT_MEASURED`.

The record is DIAGNOSTIC ONLY: no score, no ranking, no best tier, no
recommendation, no candidate disposition, and it is not RecipeHash,
ToolchainIdentity or LogicalOutputIdentity material (it is built beside the
recipe and never read by it; sections 7 and 16). The calibration pipeline
measures preservation gates, not material counts, so the evidence block
`informationBudgetEvidenceCoverage` records that material complexity is
`NOT_MEASURED_BY_THE_D_CORPUS_PIPELINE`: a caller supplies that channel from
the inspection facts it already holds, and an unsupplied channel stays
`NOT_MEASURED`.

### 10.2 Mesh-local position precision under scaled or instanced use (CORR1)

The position quantizer is MESH-LOCAL: it snaps the prepared mesh's own
positions to an isotropic step that is a fraction of the mesh-local bounds
diagonal, and the candidate bytes are the same whatever the mesh is later
instanced at. D calibrated every position step in the IDENTITY scale context
only, so the effect of that step on a scaled instance was unmeasured. CORR1
makes the risk visible as EVIDENCE; it does not make the problem go away.

`geometry-precision-scale-risk.ts`
(`rsp6g.meshLocalPrecisionScaleEvidence.v1`, its own marker for a new concept;
evidence-only) builds a pure plain-data
`GeometryMeshLocalPrecisionScaleEvidence` from the resolved position policy and
the occurrence transforms that reference the geometry. Effective scale comes
from the WORLD matrix only (never a local-matrix fallback). It carries:
whether position quantization was requested; whether scale evidence is
available (`MEASURED`, `PARTIAL`, `NOT_MEASURED`, `NOT_APPLICABLE`); the number
of relevant occurrences; per scale context its kind (`UNIT`,
`UNIFORM_ENLARGED`, `UNIFORM_REDUCED`, `NON_UNIFORM`), axis scales, the
world-space step per axis, the min / max amplification over the local step and
the anisotropy ratio; whether the SAME geometry is used under more than one
distinct effective scale; the local step; and diagnostics. The closed status
vocabulary is `NO_POSITION_QUANTIZATION_REQUESTED`, `SCALE_MEASURED_UNIT`,
`NON_UNIT_SCALE_MEASURED`, `MULTIPLE_SCALE_CONTEXTS_MEASURED`,
`SCALE_NOT_MEASURED` and `REVIEW_REQUIRED`. Every non-unit, non-uniform,
multiple-context, partially measured or unmeasured scale carries the structured
diagnostic `MESH_LOCAL_PRECISION_SCALE_REVIEW_REQUIRED` with reason codes
(`SCALE_EVIDENCE_NOT_MEASURED`, `SCALE_EVIDENCE_PARTIAL`,
`DEGENERATE_SCALE_CONTEXT`, `NON_UNIT_SCALE_CONTEXT`,
`NON_UNIFORM_SCALE_CONTEXT`, `MULTIPLE_SCALE_CONTEXTS`). An unavailable
scale is `NOT_MEASURED` and never guessed benign. When no position quantization
is requested there is no risk to report.

The TEST_ONLY scale probe (`d-scale-probe.ts`, `rsp6gd.scaleProbe.v1`) is
DECLARED BEFORE IT RUNS (cases, scale contexts, step fractions drawn from the
D position grid and meshes are constants of the module) and runs the REAL
quantizer, the REAL final-geometry integrity measurement and the REAL evidence
builder over 8 cases at 3 step fractions (24 rows): identity; one uniform
enlargement (x8); one uniform reduction (x0.125); one non-uniform scale
(1, 4, 0.25); the SAME mesh under identity, x8 and the non-uniform scale; scale
not supplied; and two corpus fixtures with their real node scales
(`L0-instanced-scaled-nodes`, `L1-nonuniform-scale-torus-2k`). For every row it
records the local quantization step, the local candidate displacement, the
effective world-space displacement per occurrence, the amplification against
the identity context, the integrity evidence of the scaled source / candidate
pair, the candidate-bytes digest and the evidence the real builder produced.
Measured at the finest step fraction 2^-4 of the grid: x8 gives 8x the
identity world displacement, x0.125 gives 0.125x, the non-uniform scale gives
2.23x (the anisotropic world step differs 16x between its extreme axes), the
same mesh under three scales gives 1x / 8x / 2.23x of ONE unchanged candidate,
and an unsupplied scale is `NOT_MEASURED`. Invariants, all true: the candidate
bytes are identical under every scale of a mesh; the source buffers are
unchanged; the probe is repeatable; every measured displacement is within the
half-step bound and every amplification within the evidence's prediction; the
unit scale is benign; every non-unit scale reports the review diagnostic; an
unsupplied scale is `NOT_MEASURED`.

What it does NOT do, and what the product does not do either: the quantizer is
not made world-space; no transform is baked into a mesh; no mesh is duplicated;
no hierarchy or topology changes; no runtime wobble or screen-space snapping is
added; no profile rule exists; no asset is rejected, no step is strengthened
or disabled and nothing is recalibrated automatically. The silhouette of a
SCALED instance is NOT measured (the Reference View Rig measures the prepared
mesh-local silhouette; only exact zero-area / collapsed-edge integrity is
measured under the scale). Pure axis scales only: a rotated non-uniform
(sheared) transform is not probed. Scale risk is not RecipeHash,
ToolchainIdentity, LogicalOutputIdentity or catalog numeric material, and this
section does not claim the scale problem is solved aesthetically: RSP-6G-E and
RSP-6G-F receive the evidence and the open question (section 15.1).

## 11. Tooling surface

| command | purpose |
| --- | --- |
| `pnpm run geometry:calibration:d` | the D calibration run: measures (or reuses the stage cache), selects, writes the evidence JSON and the generated Markdown report, prints `D_LOGICAL_DIGEST`. Since CORR1 the evidence also carries the `scaleRiskCalibration`, `heavyAdmissionSubsetSemantics` and `informationBudgetEvidenceCoverage` blocks; the scale probe is computed directly on every run (it never goes through the stage cache, which keys on inputs, not code) |
| `... -- --run-twice` | measures a second time with no cache; exit 4 if the logical digests differ |
| `... -- --emit-catalog --evidence <json> --catalog-out <ts>` | generates the catalog module from the evidence |
| `... -- --validate-catalog --evidence <json>` | validates the shipped catalog against the evidence (exit 5 if invalid) |
| `... -- --budget-independence` | runs only the budget-independence proof (exit 6 / 7) |
| `pnpm run geometry:calibration:heavy` (`--heavy`) | the opt-in progressive heavy ladder; writes the heavy artifact the calibration run reads with `--heavy-input` |

Only `d-stage-store.ts` and `d-cli.ts` write files, only `d-heavy-runner.ts`
spawns processes, only the pipeline / heavy modules and the CLI read clocks,
and the pure modules (selection, derivation, budget comparison, report,
catalog generation) read no clock, file system or environment. Timings and
memory figures are diagnostics and are excluded from every logical digest.
`d-scope-guard.test.ts` pins those rules mechanically, and forbids the
profile-mapping names and the forbidden decision-function names.

## 12. Historical compatibility

The A, B and C evidence digests are unchanged by this slice (the live runs were
re-executed and compared digest by digest; see the evidence document, section
12):

| mode | v3 digest |
| --- | --- |
| A standard | `e224a75bb71897fdcacb5f10caca4e159e53b89515608e9c1fca573719683816` |
| B completeness | `5daff1e9b531730bcdd17adf3eef3aa9fc761a80632f4c93218d35ac3d0de502` |
| C smoke | `e57859a7316cfa585d029d495aa63dd4a397252d8e996fa5102bba38401366aa` |
| C standard | `3c45c1923484a50c72c4d472f46c2621712197ddc62eb2ce5b03d933cba97ea8` |

The v2-pinned A and B digests (`aff97c42be5cbef2cfaca1e3de17930e49fec907c7de1ba28d2482d6891f656f`,
`2ab5e62fd8dac4b9fb4f212de8d24b57a52d5312120943a064489583e91fe471`) also remain
equal.

## 13. Forbidden scope and mechanical guards

Guards in the test suite: `d-scope-guard.test.ts` (file-I/O, process, clock and
import rules; no profile-mapping or aesthetic-profile text; no forbidden
decision-function names such as `evaluateCandidateDisposition`,
`selectBestCandidate`, `recommendCandidate`, `autoChooseTier`,
`adoptCandidate`), the original harness `scope-guard.test.ts` (production
packages reached only through built entry points; no new dependency),
`verify-canonical-test-wiring.test.ts` (every new test file is wired into
`pnpm test`), the catalog and resolver tests (no profile or default state is
ever read), and `verify:dependency-baseline` (49 direct / 7 native-WASM). The
heavy-mode guard in the original harness `cli.test.ts` now names both explicit
heavy scripts (`geometry:calibrate:heavy`, `geometry:calibration:heavy`) and
still forbids `validate`, `test`, `build`, `typecheck`, `lint` and
`build:packages` from calling either calibration command. The catalog test
CAT12 requires every `MEASURED` number to name the fixtures it was measured on
and every other number to name its fixtures, its rule or donor, or its existing
product constant.

## 14. Limitations

- The calibration corpus is a subset of 21 fixtures (generated welded and
  hard-edged shapes, thin features, environment modules, material boundaries,
  low-poly boundary cases, and four derived fixtures); it is not a final golden
  corpus, and `STATIC_PROP` and `ENVIRONMENT_MODULE` are the only measured
  roles.
- Seven fixtures are `HONEST` (the production inspection reports `ELIGIBLE`).
  The other fourteen are measured under `HARNESS_ASSERTED_ELIGIBLE`: the
  harness forces eligibility so the real simplification, gate and precision
  mechanics can be measured on content the production eligibility analysis
  does not accept today. Their numbers describe the mechanics on that content;
  they are not a statement that the production eligibility gate admits it.
- 29 of 531 numbers are `INSUFFICIENT_EVIDENCE` and 24 are
  `NONE_WITH_EVIDENCE`; they are listed, with reasons, in the evidence document.
- CLOSE_VIEW and MID_VIEW raster edges did not converge within the declared
  epsilon at the largest tested candidate; the value 256 is the largest tested
  candidate, not a converged one.
- Adjacent tiers and precision levels are INDISTINGUISHABLE for large parts of
  the `STATIC_PROP` grid; that is a finding, not a defect, and no differentiation
  was manufactured.
- Heavy admission bounds describe one host class under isolated sequential
  execution of synthetic repeated welded-sphere sources; they are not a
  universal polygon limit.
- Timing and memory figures vary between runs and are never part of logical
  evidence.
- Every position step was calibrated in the IDENTITY scale context. The
  quantizer is mesh-local, so a scaled or instanced use of the same geometry
  changes the WORLD-space effect of the step (measured: x8 gives 8x, x0.125
  gives 0.125x, a non-uniform scale is anisotropic; section 10.2) while the
  candidate is unchanged. CORR1 reports that as evidence
  (`MESH_LOCAL_PRECISION_SCALE_REVIEW_REQUIRED`); it does not solve it, and the
  silhouette of a scaled instance is not measured.
- Material complexity (material count, primitive-material assignments) is not
  measured by the D corpus pipeline; the information-budget channel for it is
  `NOT_MEASURED` unless a caller supplies it.
- `maxSourceBytes` is a full-source evidence bound for one host class, not an
  import ceiling; `DEFER_TO_SUBSET` is a continuation decision whose subset
  identity, creation and safety belong to RSP-5 and later work.
- No L2 or owner visual review has been performed; nothing here is a visual
  quality claim.

## 15. Status and carry-forward

Catalog V1 carries the status label `CALIBRATED_ON_RSP6_GEOMETRY_GOLDEN_SUBSET_V1`.
It is an implemented calibration catalog. It is not a frozen canonical-source
numeric law, not an aesthetic profile, not a PS1 or PS2 preset and not a
universal historical-console claim. L0/L1 evidence supports D; L2 real-asset
evidence and owner visual acceptance remain RSP-6G-F work. The source-level
OD-040 numeric carry-forward remains subject to a later accepted source
alignment: D did not edit Source 05 or any frozen V10 file to close it, and
nothing in this slice closes it.

### 15.1 What RSP-6G-E receives

- the calibrated catalog (`rsp6g.geometryPolicyCatalog.v1`) and the pure
  resolver (`rsp6g.geometryPolicyResolver.v1`);
- the full-coverage policy produced by the calibrated recipe builder, with
  every gate kind required and the calibrated gate limits;
- tier and precision distinguishability evidence, including the cells where
  adjacent values are INDISTINGUISHABLE on the measured fixtures;
- role and relevance resolution evidence, including the rule that `UNSPECIFIED`
  never loosens preservation;
- first-pass information-budget diagnostics (diagnostics only: no ranking),
  now with the silhouette, material-complexity and scale-risk evidence
  channels and their `MEASURED` / `NOT_MEASURED` / `NOT_APPLICABLE`
  availability (a caller states each explicitly; nothing is defaulted to zero);
- the mesh-local position scale-risk evidence object, its structured review
  diagnostic and the TEST_ONLY scale-probe measurements, as an input to any
  later evaluation of scaled or instanced candidates (the aesthetic question is
  open and is not answered by D);
- heavy-source admission evidence and the admission vocabulary, with the
  full-source meaning of `maxSourceBytes` and the strict-subset continuation
  rule (section 9.1);
- the applicability and review-required notes (UV-less geometry, the thin-part
  and sliver findings, `INSUFFICIENT_EVIDENCE` cells, borrowed cells).

D makes no candidate-disposition, recommendation, ranking or best-tier decision.

### 15.2 What still requires RSP-6G-F

- L2 real static-prop evidence and L2 real environment/module evidence;
- optional real thin-feature and complex-UV evidence where the owner provides it;
- owner visual review of the calibrated tiers and precision levels, including
  the scaled and instanced use of mesh-local position quantization (the
  scale-risk question of section 10.2 is evidence here, not a settled policy);
- the final full-corpus evidence and the consolidated heavy-source evidence;
- the final RSP-6 closure review;
- the numeric carry-forward and source-alignment decision (OD-040).

### 15.3 Carry-forward from RSP-6G-C

| item | state after D |
| --- | --- |
| UV-less geometry full-coverage applicability | carried forward: fails closed (`PRESERVATION_INPUT_UNAVAILABLE`); D neither relaxed nor calibrated it |
| near-sliver triangles are not production-gated | carried forward: evidence-only; D recorded the correlation with the gate result (evidence document 6.3) and added no gate |
| exact-degeneracy epsilon `1e-12` blind spot | carried forward: epsilon unchanged; no calibration control carried a triangle below it, so the blind spot was not exercised and not disproved |
| low-raster thin-region noise | re-evaluated: the thin-component limit is calibrated from the measured noise (256 to 2048 components) and is a review-class ceiling, not a thin-feature guarantee (evidence document 6.2) |
| DF-1 pre-B1 prepared-basis limitation | carried forward: C mechanics unchanged; D resolves targets from the exact prepared triangle count through the existing DF-1 mechanism |
| calibrated numeric limits previously absent | resolved for the golden subset by this catalog; the 29 `INSUFFICIENT_EVIDENCE` numbers are listed with reasons |

None of these carry-forward items is closed by D beyond what the evidence
supports, and RSP-6G-D itself is not closed by this document: closure requires
the independent review of the review bundle.

## 16. RSP-6G-D CORR1: what changed and what did not

The first independent review of the D implementation found exactly three
material blockers. CORR1 is the narrow correction of those three; it does not
restart D, recalibrate the catalog or begin RSP-6G-E.

| blocker | correction | where |
| --- | --- | --- |
| 1: mesh-local position quantization under scaled or instanced use was never measured | a pure scale-risk evidence object with a structured review diagnostic, and a bounded, declared-in-advance TEST_ONLY scale probe over the real quantizer | sections 10.2; evidence document 7.1 |
| 2: `maxSourceBytes` rejected a source before a valid strict-subset continuation was considered | the check order of section 9.1: byte excess never admits the whole source, but no longer suppresses `DEFER_TO_SUBSET` when a strict subset fits the full-evidence bounds | section 9.1; evidence document 10.1 |
| 3: the information-budget diagnostic lacked silhouette-importance, material-complexity and scale-risk evidence | three required evidence channels with `MEASURED` / `NOT_MEASURED` / `NOT_APPLICABLE` availability and a coverage summary; still diagnostic only | section 10.1; evidence document 7.2 |

What did NOT change, and how that is proven:

- **No calibrated number.** The projection of the 531 catalog parameters
  (ids, values, units, role / relevance / context keys, statuses, selected and
  tested candidates) taken BEFORE the first CORR1 edit is byte-equal to the
  projection after regeneration (projection digest
  `50686582a9754478ff4542816b207cc0dbe5b7dca2e25bae767bbbb6c1628e50`, 531 /
  531, `DIFFERENCES = []`). Only the catalog module's `evidenceDigest` metadata
  moved, from the pre-CORR1 D logical digest
  `033fecd43e917b127e86cf68b5cbf822d3c8f3206b7ef3ae10b40661c40486cb` to the
  CORR1 D logical digest recorded in the evidence document (the evidence now
  carries three new blocks and more findings, so its digest moves by
  construction).
- **No version bump.** `rsp6g.geometryPolicyCatalog.v1`,
  `rsp6g.geometryPolicyResolver.v1`, `rsp6g.geometryInformationBudget.v1`,
  `rsp6g.heavySourceAdmission.v1` and `rsp6g.geometryCalibrationSelection.v1`
  keep their markers. The genuinely new concept (scale evidence) carries its
  own marker, `rsp6g.meshLocalPrecisionScaleEvidence.v1`; none of these markers
  enters `ToolchainIdentity`, and `RECIPE_HASH_FORMAT_TAG` is unchanged.
- **No identity effect.** Scale evidence, the information-budget diagnostic and
  the admission decision are built beside the recipe and never read by it:
  attaching, removing or changing them leaves the `RecipeHash`, the operations
  and parameters and the `ToolchainIdentity` byte-equal (CI9 to CI11, R26), the
  candidate bytes do not depend on the instance scale (scale probe), and the
  budget-independence proof stays INDEPENDENT.
- **No historical drift.** The A, B and C evaluator-v3 digests of section 12 are
  unchanged.
- **No new scope.** No dependency, no frozen source, no `packages/processing-ir`
  / `apps/desktop` / `packages/preview-babylon` edit, no RSP-6G-E evaluator,
  profile mapping, recommendation, candidate disposition, ranking or automatic
  candidate or subset selection, and no source mutation.

This section does not claim RSP-6G-D, RSP-6G or RSP-6 closed, RSP-6G-E
implemented or RSP-7 authorized.
