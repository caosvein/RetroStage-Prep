# RSP-6G-E: Candidate Disposition and Explicit-Intent Recommendation

> This slice answers two questions that were deliberately kept apart.
>
> **Layer 1, Candidate Disposition.** "What is the standing of THIS candidate
> slot?" A pure, deterministic evaluator assigns exactly one disposition to a
> slot (`NOT_EVALUATED`, `NO_REDUCTION_NEEDED`, `CANDIDATE_ABSENT`,
> `INTEGRITY_REJECTED`, `PRESERVATION_REJECTED`, `EVIDENCE_INSUFFICIENT`,
> `NEEDS_HUMAN_REVIEW`, `RECOMMENDABLE`) and lists every reason that applies.
> It never looks at another slot and never chooses anything.
>
> **Layer 2, explicit-intent suggestion.** "Given the intent the caller
> explicitly supplied, which slot, if any, does the evidence support
> suggesting?" A second pure function reads only the final Layer-1 dispositions
> plus a few objective facts. The intent is always caller-supplied: there is no
> default intent, no default tier, no profile mapping, no score and no global
> ranking.
>
> A generated candidate stays a **DERIVED CANDIDATE**. RSP-6G-E adopts nothing,
> persists nothing, exports nothing and mutates no `PrepProject`. A suggestion
> is a reference (a tier, a triangle count and a `LogicalOutputIdentity`) for a
> person or a later, separately authorized slice.
>
> This document does not claim RSP-6G-E closed, RSP-6G closed, RSP-6 closed or
> RSP-7 authorized. Independent review comes after this implementation slice.

Governing contracts: `RSP-6G_PLANNING_CORR1.md`, `RSP-6G_PLANNING_ANALYSIS.md`,
`RSP-6G-A_MEASUREMENT_EVIDENCE.md`, `RSP-6G-B_IDENTITY_VERSION_DECISION.md`,
`RSP-6G-C_IMPLEMENTATION_STATUS.md`, `RSP-6G-D_IMPLEMENTATION_STATUS.md`,
`RSP-6G-D_CORR1_IMPLEMENTATION_STATUS.md`, `RSP-6G-D_PROMOTION_STATUS.md`
(Project docs `claude/...`). Companion repository documents:
`RSP-6G-C_PRESERVATION_POLICY_MECHANICS.md`,
`RSP-6G-D_BOUNDED_GEOMETRY_CALIBRATION.md`,
`RSP-6G-D_CALIBRATION_EVIDENCE.md`.

## 1. Baseline and provenance

| item | value |
| --- | --- |
| repository / branch | `caosvein/RetroStage-Prep`, `main` |
| baseline | `HEAD = origin/main = 366df483f79e47937ce52da0ac363d5fe4fabbd1` |
| RSP-6G-D implementation commit (ancestor) | `c6efc8ffe95962401caa06211faf15301f7856ca` |
| canonical authority | `RSP-SOURCES-V10-FREEZE1`, `verify:frozen` aggregate digest `e31f804a8822245f12f84eb69923f96f37b0556862731ada8dc31e4b7d021036` |
| D catalog (read, never changed) | `rsp6g.geometryPolicyCatalog.v1`, 531 parameters (453 `CALIBRATED`, 29 `INSUFFICIENT_EVIDENCE`, 24 `NONE_WITH_EVIDENCE`, 25 `UNCHANGED_FROM_EXISTING_WITH_EVIDENCE`), projection digest `50686582a9754478ff4542816b207cc0dbe5b7dca2e25bae767bbbb6c1628e50`, D logical digest `03f8958cd290fb6ef4494a64a8e64496d80bbbff7e63c6e3211477edf8fdeb1e` |
| validation baseline | 2459 / 2459 root tests |
| dependency baseline | unchanged; no package install, no lockfile change |

All changes are uncommitted, unstaged working-tree changes against that
baseline. Unchanged by construction (verified, see section 13):
`packages/processing-ir/**`, `packages/project-domain/**`,
`packages/workspace-storage/**`, `packages/preview-babylon/**`,
`apps/desktop/**`, `packages/export/**`, `governance/frozen/**`,
`pnpm-lock.yaml`, `AGENTS.md` and `PROJECT-STATE.md`.

## 2. What RSP-6G-E owns, and what it does not

Owns: the pure disposition evaluator and its closed vocabulary (rules version
`rsp6g.dispositionRules.v2`); the intake adapter that classifies the real
runtime outcome unions onto the evaluator's facts; the intake binder that proves a
candidate's recipe was authored from the D resolution whose statuses it reads
(CORR1, section 16); the ladder assembly that
assesses every tier slot with its own disposition; the pure explicit-intent
suggestion (`rsp6g.geometrySelectionIntent.v1`,
`rsp6g.candidateSuggestion.v1`); the evidence harness and the real-worker
corpus table; this document.

Does not own, and does not do: profile mapping (Brutalist PSX Raw, Clean
Early-PS2, PS1 Survival Horror); any creator-facing default; a default intent
or default tier; a quality score, a ranking or a weighted combination; adoption,
persistence, export or `PrepProject` mutation; any recalibration or re-versioning
of a D number; any worker-protocol, `processing-ir`, dependency or UI change.

## 3. The two layers, and why they never merge

| | Layer 1: disposition | Layer 2: suggestion |
| --- | --- | --- |
| question | what is the standing of this slot? | which slot does this explicit intent support? |
| input | admission facts + one execution fact | final Layer-1 dispositions + objective slot facts + the caller's intent |
| output | one disposition + every reason + structured source evidence | one tier reference, or no suggestion, or an invalid input |
| looks at other slots | never | yes, but only through their final dispositions |
| chooses | never | never adopts; suggests at most one reference |
| vocabulary | 8 dispositions, 17 reason codes | 4 outcome kinds, 9 reason codes, 14 invalid-input codes |
| version markers | `rsp6g.candidateDisposition.v1`, `rsp6g.dispositionRules.v2` | `rsp6g.geometrySelectionIntent.v1`, `rsp6g.candidateSuggestion.v1` |

The two vocabularies, the preservation-gate statuses and the existing D/C
vocabularies are pairwise disjoint; a mechanical test pins it. `RECOMMENDABLE`
is a Layer-1 standing ("every required check passed"), never a choice. Version
markers are provenance and evidence only: they are never `ToolchainIdentity`,
`RecipeHash` or `LogicalOutputIdentity` material (section 9).

## 4. Layer 1: the candidate disposition

### 4.1 Contract

`evaluateGeometryCandidateDisposition(input)` (package `geometry`) consumes
plain data: the admission outcome (`NOT_CONSULTED`, `PROCESS`,
`PROCESS_REDUCED_EVIDENCE`, `DEFER_TO_SUBSET`, `REJECT_WITH_DIAGNOSTIC`, with the
policy's own reason codes) and exactly one execution fact:

| execution fact | meaning |
| --- | --- |
| `NOT_EVALUATED` (`cause`: `PREPARED_BASIS_MISMATCH` or `EXECUTION_STATE`) | the slot has no evaluation standing: it never ran, or it could not be bound to the intended prepared basis |
| `NO_TRANSFORM_RESOLVED` | DF-1 resolved `NO_REDUCTION_NEEDED` and no transform was requested |
| `CANDIDATE_ABSENT` | a candidate was requested, the run reached a terminal state, and no usable final candidate exists |
| `CANDIDATE_GENERATED` | a final candidate exists; carries the integrity conditions, the preservation evaluation (or its explicit absence), the quantization requests, the scale-risk evidence, the active catalog numbers and the information-budget context |

The result is `EVALUATED` (one disposition, every reason code in the canonical
order `GEOMETRY_DISPOSITION_REASON_ORDER`, structured source evidence, the
required / missing / unmeasured coverage kinds, the warning codes) or
`INVALID_INPUT` (a closed structured code and a path). Contradictory or
malformed facts are an explicit `INVALID_INPUT`; the evaluator never
fabricates a disposition and never throws.

The evaluator reads no free text (`message` / `reason` strings are never read),
no clock, no randomness and no file. It never mutates its input; reason codes
and evidence are in a canonical order that does not depend on input order.

### 4.2 Precedence

The first applicable group decides the disposition; every applicable reason is
still reported.

| order | group | decides |
| --- | --- | --- |
| 1 | execution / existence (not evaluated, basis mismatch, absent, no transform) | `NOT_EVALUATED`, `CANDIDATE_ABSENT`, `NO_REDUCTION_NEEDED` |
| 2 | whole-source admission that stops the slot (defer to subset, reject) | `NOT_EVALUATED` |
| 3 | integrity | `INTEGRITY_REJECTED` |
| 4 | measured preservation damage (rejecting gate disposition) | `PRESERVATION_REJECTED` |
| 5 | coverage / evidence sufficiency (no evaluation, empty or partial gate, unmeasured required kind, reduced-evidence admission, insufficient catalog number) | `EVIDENCE_INSUFFICIENT` |
| 6 | review context (review-class violation, scale-risk review, catalog number needing review) | `NEEDS_HUMAN_REVIEW` |
| 7 | none of the above | `RECOMMENDABLE` (a warn-level violation is recorded as `GATE_WARNINGS_PRESENT`, never blocking) |

Missing or unmeasured evidence is never read as "no damage": it is
`EVIDENCE_INSUFFICIENT`, and it ranks below measured damage, so a candidate with
measured damage next to an unmeasured kind stays `PRESERVATION_REJECTED`.

### 4.3 Disposition truth table

Every row below is a declared case (`L1-NN`) of the evidence harness; the
expected disposition and the ordered reason list are written down in the
harness from this table, not read back from the evaluator.

| situation | disposition | reason codes |
| --- | --- | --- |
| job did not run (cancelled, timed out, failed, unreadable, malformed, ladder tier not run) | `NOT_EVALUATED` | `EXECUTION_NOT_EVALUATED` |
| run bound to a different prepared basis | `NOT_EVALUATED` | `PREPARED_BASIS_MISMATCH` |
| admission deferred to a subset | `NOT_EVALUATED` | `EXECUTION_NOT_EVALUATED`, `FULL_SOURCE_DEFERRED_TO_SUBSET` |
| admission rejected | `NOT_EVALUATED` | `EXECUTION_NOT_EVALUATED`, `FULL_SOURCE_ADMISSION_REJECTED` |
| DF-1 `NO_REDUCTION_NEEDED`, no transform requested | `NO_REDUCTION_NEEDED` | none |
| candidate requested, none generated (simplifier empty result, a requested stage failed, refused cleanup, ...) | `CANDIDATE_ABSENT` | `CANDIDATE_NOT_GENERATED` |
| precision-only (DI-1) candidate over the unreduced topology, clean gate | `RECOMMENDABLE` | none |
| integrity unsatisfied (for example a required tangent repair is impossible) | `INTEGRITY_REJECTED` | `CANDIDATE_INTEGRITY_UNSATISFIED` |
| integrity unsatisfied and measured damage | `INTEGRITY_REJECTED` | `CANDIDATE_INTEGRITY_UNSATISFIED`, `PRESERVATION_CONSTRAINT_VIOLATED` |
| gate `BLOCKED` | `PRESERVATION_REJECTED` | `PRESERVATION_CONSTRAINT_VIOLATED` |
| gate `UNSAFE_TO_AUTO_TRANSLATE` | `PRESERVATION_REJECTED` | `PRESERVATION_CONSTRAINT_VIOLATED` |
| rejection with review-class and warn-level violations | `PRESERVATION_REJECTED` | `PRESERVATION_CONSTRAINT_VIOLATED`, `PRESERVATION_REVIEW_REQUIRED`, `GATE_WARNINGS_PRESENT` |
| no preservation evaluation exists | `EVIDENCE_INSUFFICIENT` | `NO_PRESERVATION_EVALUATION` |
| empty gate policy (gate `READY` carries no information) | `EVIDENCE_INSUFFICIENT` | `NO_GATE_CONSTRAINTS_CONFIGURED` |
| partial gate coverage (required kinds not configured) | `EVIDENCE_INSUFFICIENT` | `INCOMPLETE_GATE_COVERAGE` |
| attribute kinds required (normal / texcoord quantization) but not configured | `EVIDENCE_INSUFFICIENT` | `INCOMPLETE_GATE_COVERAGE` |
| a required kind configured but unmeasured | `EVIDENCE_INSUFFICIENT` | `REQUIRED_EVIDENCE_UNMEASURED` |
| unmeasured kind next to measured damage | `PRESERVATION_REJECTED` | `PRESERVATION_CONSTRAINT_VIOLATED`, `REQUIRED_EVIDENCE_UNMEASURED` |
| `PROCESS_REDUCED_EVIDENCE` admission | `EVIDENCE_INSUFFICIENT` | `REDUCED_EVIDENCE_ADMISSION` |
| an active catalog number is `INSUFFICIENT_EVIDENCE` | `EVIDENCE_INSUFFICIENT` | `CATALOG_EVIDENCE_INSUFFICIENT` |
| an active catalog number needs review | `NEEDS_HUMAN_REVIEW` | `CATALOG_NUMBER_REVIEW_REQUIRED` |
| all active catalog numbers calibrated | `RECOMMENDABLE` | none |
| gate `REVIEW_REQUIRED` (review-class violation) | `NEEDS_HUMAN_REVIEW` | `PRESERVATION_REVIEW_REQUIRED` |
| position quantization, no scale evidence supplied | `NEEDS_HUMAN_REVIEW` | `MESH_LOCAL_PRECISION_SCALE_REVIEW_REQUIRED` |
| position quantization, scale evidence requires review | `NEEDS_HUMAN_REVIEW` | `MESH_LOCAL_PRECISION_SCALE_REVIEW_REQUIRED` |
| position quantization, unit scale measured | `RECOMMENDABLE` | none |
| gate `READY`, every required kind configured and measured | `RECOMMENDABLE` | none |
| attribute quantization, full coverage | `RECOMMENDABLE` | none |
| gate `READY_WITH_WARNINGS` (warn-level violation) | `RECOMMENDABLE` | `GATE_WARNINGS_PRESENT` |
| reason-code order under permuted input | same disposition | same canonical order |

The generated-candidate rules as shipped constants
(`GEOMETRY_GENERATED_DISPOSITION_RULES`): `INTEGRITY_REJECTED` if
`CANDIDATE_INTEGRITY_UNSATISFIED`; `PRESERVATION_REJECTED` if
`PRESERVATION_CONSTRAINT_VIOLATED`; `EVIDENCE_INSUFFICIENT` if any of
`NO_PRESERVATION_EVALUATION`, `NO_GATE_CONSTRAINTS_CONFIGURED`,
`INCOMPLETE_GATE_COVERAGE`, `REQUIRED_EVIDENCE_UNMEASURED`,
`REDUCED_EVIDENCE_ADMISSION`, `CATALOG_EVIDENCE_INSUFFICIENT`;
`NEEDS_HUMAN_REVIEW` if any of `PRESERVATION_REVIEW_REQUIRED`,
`MESH_LOCAL_PRECISION_SCALE_REVIEW_REQUIRED`, `CATALOG_NUMBER_REVIEW_REQUIRED`;
otherwise `RECOMMENDABLE`.

### 4.4 Gate diagnostics and coverage

The evaluator reads the C gate's structured diagnostics through a closed
classification table (`GEOMETRY_GATE_DIAGNOSTIC_CLASSIFICATION`): each known
diagnostic code is either a `VIOLATION` (a measured, configured constraint was
exceeded, with its own disposition `BLOCKED`, `UNSAFE_TO_AUTO_TRANSLATE`,
`REVIEW_REQUIRED` or `WARN`) or `INCOMPLETE_EVIDENCE` (a kind could not be
measured). An unknown diagnostic code, an inconsistent coverage partition, or a
gate `overallStatus` that is not the strongest diagnostic is an explicit
`INVALID_INPUT`.

The coverage kinds a candidate REQUIRES come from the shipped helper
(`findRequiredGateCoverageKinds`): attribute quantization adds the normal and UV
kinds. A gate whose status is `READY` but whose policy configures fewer kinds
than the tier requires is not `RECOMMENDABLE`.

### 4.5 Catalog evidence

`selectActiveGeometryPolicyNumbers(catalog, binding.resolution, { ladderTier })` selects
the D numbers that are ACTIVE for a slot (they depend on which quantizations the
slot's recipe requests and on the tier). The evaluator reads only each number's
`parameterId` and calibration status: `INSUFFICIENT_EVIDENCE` makes the slot
`EVIDENCE_INSUFFICIENT`, `REVIEW_REQUIRED` makes it `NEEDS_HUMAN_REVIEW`. No D
number is changed or re-measured; whether the catalog the evaluator reads is the
accepted one is proven mechanically (section 10.3). Since CORR1 the resolution is
read only from a PROVEN candidate binding (section 16): a D status can reach a
candidate only after the actual recipe that produced it is proven to have been
authored from that resolution, and a slot with no catalog evidence carries no
catalog fact at all. Since CORR2 that resolution is itself authenticated: it must be
the resolution the governed D resolver produces, from the governed D catalog, for the
original resolution request (section 17).

### 4.6 Scale risk and information budget

When position quantization is requested the slot needs mesh-local scale
evidence (`rsp6g.meshLocalPrecisionScaleEvidence.v1`): unit scale is fine,
non-unit scale or missing evidence is `NEEDS_HUMAN_REVIEW`. When position
quantization is not requested the scale-risk fact must be `NOT_APPLICABLE`
(anything else contradicts the request and is an invalid input). The
information-budget missing-evidence kinds are recorded as structured evidence
only; they never reject and never become a requirement.

## 5. The intake adapter: from runtime outcomes to evaluator facts

`packages/intake/src/geometry-candidate-disposition-adapter.ts` is the only place
that reads the real runtime outcome unions. It turns one slot (a DF-1 record, the
explicit quantization request, the way the slot was run, and the optional
admission / scale / catalog / budget evidence) into the facts the pure Layer-1
evaluator takes, and it never invents a fact: a runtime shape it does not know is
`INVALID_SLOT_INPUT` (`UNKNOWN_RUNTIME_VARIANT`), never a guess.

### 5.1 Total classification tables

Every table is a `Record<union["kind" | "state"], class>` declared
`as const satisfies Readonly<Record<...>>`, so adding a variant to a runtime union
without classifying it is a compile error, and the tables are exported and
pinned by tests (section 12) against the union sizes below.

| Runtime union | Variants | Classes |
|---|---|---|
| `GeometryCandidateJobOutcome["state"]` (`GEOMETRY_JOB_STATE_CLASS`) | 11 | `CANDIDATE_OUTCOME` inspects the nested outcomes; `ASSET_SAFE_CLEANUP_FAILED`, `BLOCKED_MISSING_REQUIRED_EXTENSION`, `IDENTITY_MISMATCH` are `CANDIDATE_ABSENT`; `PRIMITIVE_NOT_FOUND`, `READ_FAILED`, `MALFORMED_WORKER_RESULT`, `FAILED`, `CANCELLED`, `TIMED_OUT` are `NOT_EVALUATED`; `PREPARED_BASIS_MISMATCH` is its own class |
| `GeometryPrecisionOnlyJobOutcome["state"]` (`GEOMETRY_PRECISION_ONLY_JOB_STATE_CLASS`) | 12 | the same 10 non-outcome states plus `PRECISION_ONLY_OUTCOME` (inspect) and `REJECTED_BEFORE_DISPATCH` (`NOT_EVALUATED`) |
| `StaticGeometryCandidateOutcome["kind"]` (`GEOMETRY_STATIC_OUTCOME_CLASS`) | 10 | `GENERATED`; `NO_REDUCTION`; the other 8 are `ABSENT` |
| `GeometryPrecisionOnlyTopologyStage["kind"]` (`GEOMETRY_PRECISION_ONLY_TOPOLOGY_CLASS`) | 5 | only `NO_TOPOLOGY_REDUCTION` proceeds; the other 4 are `ABSENT` |
| `GeometryPrecisionWorkerOutcome["kind"]` (`GEOMETRY_PRECISION_OUTCOME_CLASS`) | 5 | `GENERATED` / 4 `ABSENT` |
| `GeometryAttributeWorkerOutcome["kind"]` (`GEOMETRY_ATTRIBUTE_OUTCOME_CLASS`) | 7 | `GENERATED` / 6 `ABSENT` |
| `TangentRepairOutcome["kind"]` (`GEOMETRY_TANGENT_OUTCOME_STANDING`) | 8 | `NOT_REQUIRED`, `PRESERVED`, `REGENERATED` are `SATISFIED`; the other 5 are `UNSATISFIED` |
| `GeometryCandidatePreservationEvaluationOutcome["kind"]` (`GEOMETRY_PRESERVATION_OUTCOME_CLASS`) | 3 | `EVALUATED` / `INVALID_REQUEST` and `RESOURCE_LIMIT` are `NO_EVALUATION` |
| C gate status values | 5 | classified by the Layer-1 gate table (section 4.4) |

### 5.2 Rules the adapter enforces

- A requested Stage-40 candidate that is not `GENERATED` does not exist. Every
  non-`GENERATED` precision or attribute kind is terminal for that candidate
  (`CANDIDATE_ABSENT` at the `PRECISION` / `ATTRIBUTE` stage) and never reads as a
  success of the requested recipe, so a slot that asked for attribute
  quantization and got `ATTRIBUTE_DOMAIN_NOT_ADMITTED` is not a no-op success.
- `NO_REDUCTION_NEEDED` has exactly ONE source: the DF-1 record resolved
  `NO_REDUCTION_NEEDED`, no transform (no Stage-40 quantization) is requested for
  the slot, and no job was dispatched (`NOT_DISPATCHED`). A simplifier
  `NO_REDUCTION` with no Stage-40 candidate on top is `CANDIDATE_ABSENT`
  (reduction WAS needed and was not achieved), never `NO_REDUCTION_NEEDED`. A
  simplifier `NO_REDUCTION` WITH a generated Stage-40 candidate is a real
  candidate over the unreduced topology, and its triangle count is the unreduced
  count. A `NOT_DISPATCHED` slot that DF-1 did not resolve to no-reduction is
  `NOT_EVALUATED`.
- A run that contradicts the slot's resolution (a simplification job for a
  precision-only tier, a precision-only job for a simplification tier) is
  `RUN_CONTRADICTS_RESOLUTION`, not a guess. `resolveGeometryTierExecutionShape`
  (the shipped helper) decides the tier's execution shape.
- The candidate's FINAL identity is the Stage-40 candidate's identity if Stage 40
  ran, otherwise the topology candidate's identity. The adapter reads the opaque
  `LogicalOutputIdentity`; it never computes or alters one.
- A tangent repair that was requested but did not deliver a valid final tangent
  stream leaves the existing candidate's integrity `UNSATISFIED` (never silently
  accepted).
- A run is only ever bound to the basis its DF-1 record was resolved from;
  `checkGeometryCandidateOutcomeAgainstResolutionBasis` decides, and a mismatch is
  `PREPARED_BASIS_MISMATCH`, not a candidate.
- Admission: an admission decision of `DEFER_TO_SUBSET` or
  `REJECT_WITH_DIAGNOSTIC` means the slot was never processable. With no run it is
  `NOT_EVALUATED` (`ADMISSION_NOT_PROCESSABLE`); with a run present it is
  `ADMISSION_NOT_PROCESSABLE_BUT_RUN_PRESENT`. No admission policy consulted
  (`undefined`) asserts nothing and implies no restriction.
- A `NOT_EVALUATED` class is not evidence of damage. It maps to evaluator facts
  whose ONLY effect is `EVIDENCE_INSUFFICIENT`, which is how missing evidence stays
  separate from measured damage (section 4.2).

The slot invalid-input codes are closed: `RUN_CONTRADICTS_RESOLUTION`,
`UNKNOWN_RUNTIME_VARIANT`, `ADMISSION_NOT_PROCESSABLE_BUT_RUN_PRESENT`,
`QUANTIZATION_CONTRADICTS_OUTCOME`, `SCALE_EVIDENCE_CONTRADICTS_REQUEST`,
`CATALOG_RESOLUTION_MISMATCH`, `INVALID_QUANTIZATION_REQUEST` and, since CORR1,
`CATALOG_RECIPE_BINDING_MISMATCH` (section 16). Since CORR2,
`CATALOG_RESOLUTION_MISMATCH` means that the catalog supplied beside the binding is
not the governed catalog the binding authenticated (section 17.5). A projection the
evaluator itself refuses is `INVALID_DISPOSITION_INPUT` (never a fabricated
disposition).

### 5.3 Quantization request is explicit

`GeometryDispositionQuantizationRequest { position, normal, texcoord }` is
supplied by the caller. Two helpers derive it from existing evidence without
defaulting: `deriveQuantizationRequestFromResolution` (the D resolution's
`precision.*.policy === "QUANTIZE"`) and
`deriveQuantizationRequestFromPrecisionTierIntent` (the parsed Stage-40 tier
intent; `undefined` means no Stage-40 intent). If the request differs from the
quantization the proven binding's PARSED recipe requests, the slot is
`CATALOG_RECIPE_BINDING_MISMATCH` (CORR1; before CORR1 this was
`CATALOG_RESOLUTION_MISMATCH`).

## 6. Layer 2: explicit-intent suggestion

`suggestGeometryCandidate` (`packages/geometry/src/geometry-candidate-suggestion.ts`,
contracts in `geometry-candidate-suggestion-types.ts`) is pure and total. It reads
the Layer-1 dispositions of the slots of ONE ladder (plus caller-supplied,
already-measured tier-distinguishability evidence) and an EXPLICIT intent, and
returns one of four outcome kinds. It computes no disposition, measures nothing,
adopts nothing and carries no candidate bytes.

Versions: intent vocabulary `rsp6g.geometrySelectionIntent.v1`, suggestion
vocabulary `rsp6g.candidateSuggestion.v1`. The intent is always caller-supplied:
there is no default intent, no preferred intent, no profile and no score, and an
input with no intent is `INVALID_INPUT` (`INTENT_NOT_SUPPLIED`).

### 6.1 Intents

| Intent | What it asks for |
|---|---|
| `EXACT_TIER { requestedTier }` | exactly that tier, or nothing |
| `PREFER_PRESERVATION` | the least-transformed option that is safe to suggest |
| `PREFER_ECONOMY` | the fewest final triangles among the candidates that are safe to suggest |

### 6.2 What can ever be suggested

Only a slot whose own final disposition is `RECOMMENDABLE` (a generated candidate
with a count and a `LogicalOutputIdentity`) or `NO_REDUCTION_NEEDED` (the explicit
"keep the prepared geometry" option) can be named. `PRESERVATION_REJECTED`,
`NEEDS_HUMAN_REVIEW`, `EVIDENCE_INSUFFICIENT`, `CANDIDATE_ABSENT`,
`NOT_EVALUATED` and `PREPARED_BASIS_MISMATCH` slots are never suggested by any
intent, whatever their triangle count. Layer 2 never rewrites a disposition: the
`considered` list echoes every slot's own disposition, count and identity in the
ladder's canonical tier order.

### 6.3 Outcomes

| Kind | When |
|---|---|
| `SUGGESTED_CANDIDATE` | one `RECOMMENDABLE` generated candidate is selected, by reference (tier, count, identity) |
| `SUGGESTED_NO_REDUCTION` | the no-reduction option is selected; no count or identity exists to reference, and every no-reduction slot is listed in `noReductionTiers` |
| `NO_SUGGESTION` | no unique, supportable suggestion exists. This is a valid, honest result, not an error |
| `INVALID_INPUT` | the input could not be evaluated (14 closed codes, each with a path) |

Suggestion reason codes (9, closed, canonical order; disjoint from the
dispositions, the disposition reason codes and the gate statuses, pinned by a
mechanical test): `EXACT_TIER_SELECTED`, `PRESERVATION_INTENT_SELECTED`,
`ECONOMY_INTENT_SELECTED`, `NO_REDUCTION_OPTION_SELECTED`,
`REQUESTED_TIER_NOT_RECOMMENDABLE`, `NO_RECOMMENDABLE_CANDIDATES`,
`NO_UNIQUE_SUGGESTION`, `TIER_INDISTINGUISHABLE`, `INVALID_SUGGESTION_SET`.

### 6.4 Selection rules

1. Homogeneity first. The eleven context keys of every slot (`sourceGraphHash`,
   `contentSelectionIdentity` (nullable: `null` is a whole-source run),
   `preparedBasisIdentity`, `preparedTriangleCount`, `role`, `relevance`,
   `precisionLevel`, `catalogVersion`, `resolverVersion`,
   `catalogEvidenceDigest`, `policyInputIdentity` (the DF-1 policy identity, added by
   CORR1)) must be identical. If they differ the result is
   `NO_SUGGESTION [INVALID_SUGGESTION_SET]` with the structured
   `inconsistentContextKeys` (canonical key order). Slots of different precision
   levels, roles, sources or catalog generations are therefore never compared:
   there is no cross-precision, cross-role or cross-source ranking.
2. `EXACT_TIER`: the requested tier's slot is eligible iff it is `RECOMMENDABLE`
   or `NO_REDUCTION_NEEDED`; then it is suggested with `EXACT_TIER_SELECTED`
   (plus `NO_REDUCTION_OPTION_SELECTED` for the no-reduction option). Otherwise
   `NO_SUGGESTION [REQUESTED_TIER_NOT_RECOMMENDABLE]` naming the requested tier and
   its own disposition. No neighbouring tier is ever substituted, and distinguishability
   evidence never overrides an explicit tier request.
3. `PREFER_PRESERVATION`: the first no-reduction slot if one exists, else the
   first `RECOMMENDABLE` slot in the order Conservative, Balanced, Aggressive. It
   does not compare triangle counts, so a count tie changes nothing. If the two
   most-preferred candidates are an adjacent pair that D found `INDISTINGUISHABLE`,
   there is no unique winner: `NO_SUGGESTION [NO_UNIQUE_SUGGESTION,
   TIER_INDISTINGUISHABLE]`.
4. `PREFER_ECONOMY`: only `RECOMMENDABLE` slots that carry a generated candidate
   are compared, by final triangle count. A no-reduction slot has no candidate
   count and is not compared. A tie at the minimum is
   `NO_UNIQUE_SUGGESTION` (no invented tie-break). If the cheapest candidate and the
   runner-up are an adjacent pair found `INDISTINGUISHABLE` the result is
   `NO_UNIQUE_SUGGESTION` + `TIER_INDISTINGUISHABLE`.
5. If no slot is eligible at all: `NO_SUGGESTION [NO_RECOMMENDABLE_CANDIDATES]`.

A `DISTINGUISHABLE` or `NOT_APPLICABLE` pair, or the absence of the optional
distinguishability evidence, claims nothing: it never creates or removes an
ambiguity. Distinguishability evidence is caller-supplied context; Layer 2 never
computes it.

### 6.5 Invalid-input codes (14)

`INPUT_NOT_AN_OBJECT`, `INTENT_NOT_SUPPLIED`, `UNKNOWN_INTENT_KIND`,
`UNKNOWN_REQUESTED_TIER`, `INVALID_SLOTS`, `EMPTY_SLOT_SET`, `UNKNOWN_TIER`,
`DUPLICATE_TIER`, `UNKNOWN_DISPOSITION`, `INVALID_SLOT_CONTEXT`,
`INVALID_TRIANGLE_COUNT`, `INVALID_LOGICAL_OUTPUT_IDENTITY`,
`INVALID_DISTINGUISHABILITY_EVIDENCE`, `REQUESTED_TIER_NOT_IN_SET`. An unknown
disposition is refused, never ignored; a context key must be a string
(`contentSelectionIdentity`, `catalogVersion`, `resolverVersion` and
`catalogEvidenceDigest` may be `null`, an empty string is invalid;
`policyInputIdentity` is a required string, never `null`).

### 6.6 Suggestion truth table

Slot sets used by the cases (tier: disposition, final triangle count):

| Set | Conservative | Balanced | Aggressive |
|---|---|---|---|
| ALL_RECOMMENDABLE | RECOMMENDABLE 218 | RECOMMENDABLE 102 | RECOMMENDABLE 92 |
| UNSAFE_LOWEST | RECOMMENDABLE 218 | NEEDS_HUMAN_REVIEW 102 | PRESERVATION_REJECTED 51 |
| TIED | RECOMMENDABLE 218 | RECOMMENDABLE 90 | RECOMMENDABLE 90 |
| NONE_RECOMMENDABLE | EVIDENCE_INSUFFICIENT 218 | NEEDS_HUMAN_REVIEW 102 | CANDIDATE_ABSENT (none) |
| WITH_NO_REDUCTION | RECOMMENDABLE 218 | NO_REDUCTION_NEEDED (none) | RECOMMENDABLE 92 |
| ALL_NO_REDUCTION | NO_REDUCTION_NEEDED | NO_REDUCTION_NEEDED | NO_REDUCTION_NEEDED |

Each case below is declared by hand in
`tools/geometry-calibration/e-disposition-evidence.ts` and must match the real
`suggestGeometryCandidate` output exactly (kind, tier, count, identity, ordered
reason codes, tiers, detail fields). "Guard" is the mutation (section 11) the case
exists to catch.

| Case | Intent | Slots / evidence | Result | Reasons | Guard |
|---|---|---|---|---|---|
| L2-01 | preservation | ALL_RECOMMENDABLE | SUGGESTED_CANDIDATE Conservative 218 | PRESERVATION_INTENT_SELECTED | |
| L2-02 | economy | ALL_RECOMMENDABLE | SUGGESTED_CANDIDATE Aggressive 92 | ECONOMY_INTENT_SELECTED | |
| L2-03 | exact Balanced | ALL_RECOMMENDABLE | SUGGESTED_CANDIDATE Balanced 102 | EXACT_TIER_SELECTED | |
| L2-04 | economy | UNSAFE_LOWEST | SUGGESTED_CANDIDATE Conservative 218 (never the 51-triangle damaging slot) | ECONOMY_INTENT_SELECTED | M-E6 |
| L2-05 | exact Aggressive | UNSAFE_LOWEST | NO_SUGGESTION, requested tier PRESERVATION_REJECTED, no fallback | REQUESTED_TIER_NOT_RECOMMENDABLE | M-E5 |
| L2-06 | exact Balanced | UNSAFE_LOWEST | NO_SUGGESTION, requested tier NEEDS_HUMAN_REVIEW, no fallback | REQUESTED_TIER_NOT_RECOMMENDABLE | M-E5 |
| L2-07 | economy | TIED | NO_SUGGESTION, tiers Balanced, Aggressive | NO_UNIQUE_SUGGESTION | |
| L2-08 | preservation | TIED | SUGGESTED_CANDIDATE Conservative 218 (counts are not compared) | PRESERVATION_INTENT_SELECTED | |
| L2-09 | preservation | NONE_RECOMMENDABLE | NO_SUGGESTION, no tiers | NO_RECOMMENDABLE_CANDIDATES | |
| L2-10 | economy | NONE_RECOMMENDABLE | NO_SUGGESTION, no tiers | NO_RECOMMENDABLE_CANDIDATES | |
| L2-11 | economy | mixed `precisionLevel` | NO_SUGGESTION, `inconsistentContextKeys` precisionLevel | INVALID_SUGGESTION_SET | |
| L2-12 | none supplied | ALL_RECOMMENDABLE | INVALID_INPUT `INTENT_NOT_SUPPLIED` | | |
| L2-13 | economy | an unknown disposition | INVALID_INPUT `UNKNOWN_DISPOSITION` | | |
| L2-14 | exact Aggressive | ladder without Aggressive | INVALID_INPUT `REQUESTED_TIER_NOT_IN_SET` | | |
| L2-15 | exact Balanced | WITH_NO_REDUCTION | SUGGESTED_NO_REDUCTION Balanced (no count, no identity) | EXACT_TIER_SELECTED, NO_REDUCTION_OPTION_SELECTED | M-E5 |
| L2-16 | preservation | WITH_NO_REDUCTION | SUGGESTED_NO_REDUCTION Balanced (ahead of RECOMMENDABLE Conservative) | PRESERVATION_INTENT_SELECTED, NO_REDUCTION_OPTION_SELECTED | |
| L2-17 | economy | WITH_NO_REDUCTION | SUGGESTED_CANDIDATE Aggressive 92 (no-reduction has no count) | ECONOMY_INTENT_SELECTED | |
| L2-18 | economy | ALL_NO_REDUCTION | NO_SUGGESTION, no tiers | NO_RECOMMENDABLE_CANDIDATES | |
| L2-19 | economy | ALL_RECOMMENDABLE + Balanced/Aggressive INDISTINGUISHABLE | NO_SUGGESTION, tiers Balanced, Aggressive | NO_UNIQUE_SUGGESTION, TIER_INDISTINGUISHABLE | |
| L2-20 | preservation | ALL_RECOMMENDABLE + Conservative/Balanced INDISTINGUISHABLE | NO_SUGGESTION, tiers Conservative, Balanced | NO_UNIQUE_SUGGESTION, TIER_INDISTINGUISHABLE | |
| L2-21 | exact Balanced | ALL_RECOMMENDABLE + Balanced/Aggressive INDISTINGUISHABLE | SUGGESTED_CANDIDATE Balanced 102 (never overridden) | EXACT_TIER_SELECTED | M-E5 |
| L2-22 | economy | ALL_RECOMMENDABLE + Balanced/Aggressive DISTINGUISHABLE | SUGGESTED_CANDIDATE Aggressive 92 | ECONOMY_INTENT_SELECTED | |
| L2-23 | preservation | mixed `role` | NO_SUGGESTION, `inconsistentContextKeys` role | INVALID_SUGGESTION_SET | |
| L2-24 | economy | mixed `sourceGraphHash` | NO_SUGGESTION, `inconsistentContextKeys` sourceGraphHash | INVALID_SUGGESTION_SET | |
| L2-25 | economy | mixed `catalogEvidenceDigest` | NO_SUGGESTION, `inconsistentContextKeys` catalogEvidenceDigest | INVALID_SUGGESTION_SET | |

## 7. Ladder assembly

`packages/intake/src/geometry-candidate-ladder-disposition.ts` joins the adapter
and Layer 2 without adding any decision of its own.

- `assessGeometryLadderDispositions({ precisionLevel, slots })` assesses every tier
  slot with the adapter, in the ladder's canonical order whatever order the slots
  were supplied in. It requires one primitive, one explicit precision label, each
  slot's own DF-1 record tier to equal its slot tier, and no duplicate or unknown
  tier. One slot that cannot be assessed fails the WHOLE ladder
  (`INVALID_LADDER_INPUT` with the structured cause): a missing slot is never
  treated as "not recommendable and therefore ignorable", because dropping the
  slot that carried the damaging finding could let the remainder look clean.
  A `RECOMMENDABLE` slot without its count and `LogicalOutputIdentity` is refused
  (`RECOMMENDABLE_SLOT_WITHOUT_CANDIDATE_REFERENCE`).
- Invalid ladder codes (11): `INPUT_NOT_AN_OBJECT`, `INVALID_PRECISION_LEVEL`,
  `INVALID_SLOTS`, `EMPTY_SLOT_SET`, `UNKNOWN_TIER`, `DUPLICATE_TIER`,
  `TIER_RECORD_MISMATCH`, `PRECISION_LEVEL_MISMATCH`, `SLOT_PRIMITIVE_MISMATCH`,
  `SLOT_NOT_ASSESSED`, `RECOMMENDABLE_SLOT_WITHOUT_CANDIDATE_REFERENCE`.
- The Layer-2 homogeneity context of each slot is read ONLY from the slot's own
  facts (`geometrySuggestionContextOfSlot`): the DF-1 `record.basis` (source graph
  hash, content selection identity or `null`, preparation evidence identity,
  prepared triangle count), the record's role, relevance and DF-1 policy input
  identity, the ladder's precision label, and the resolution of the slot's PROVEN
  catalog binding (catalog version, resolver
  version, catalog evidence digest; `null` for a recipe not resolved from the
  governed catalog). Nothing is defaulted or invented, and no explicit
  source-identity input exists that could disagree with the record.
- `suggestFromAssessedGeometryLadder(assessed, intent, tierDistinguishability?)`
  passes the intent and the assessed rows to Layer 2; distinguishability is
  forwarded only when supplied.
- `slotRunFromLadderTierResult` maps a ladder `RAN` tier to its job outcome and a
  `NOT_RUN` tier to `LADDER_TIER_NOT_RUN` (its free-text reason is never read).

## 8. What E deliberately does not decide

- No default intent, no preferred tier, no ranking across tiers of different
  precision levels, no score, no weighting, no profile, no owner-visual-review
  requirement and no L2 evidence requirement (their absence is not a failure; it
  is a stated limitation, section 14).
- No recommendation is an adoption. A suggested candidate is a DERIVED CANDIDATE
  named by reference. Nothing is adopted, persisted, replaced or exported, the
  source and prepared geometry are never mutated, and the candidate is never
  written anywhere by E.
- Many `EVIDENCE_INSUFFICIENT`, many `NEEDS_HUMAN_REVIEW`, several `RECOMMENDABLE`
  tiers, `NO_UNIQUE_SUGGESTION` and indistinguishable tiers are all valid results.
  E reports them; it does not repair them by substituting a tier or inventing a
  tie-break.
- Missing evidence is never damage and damage is never missing evidence: the
  disposition precedence (section 4.2) keeps `PRESERVATION_REJECTED` for measured
  damage only, and `EVIDENCE_INSUFFICIENT` for evidence that could not be obtained.

## 9. Identity and version neutrality (M-E7)

The disposition vocabulary version (`rsp6g.candidateDisposition.v1`), the rules
version (`rsp6g.dispositionRules.v2`), the intent vocabulary version, the
suggestion vocabulary version and the catalog / resolver versions are
PROVENANCE ONLY. They are never material of a `ToolchainIdentity`, a `RecipeHash`
or a `LogicalOutputIdentity`; a candidate's identity is read and echoed, never
computed or changed by E. A suggestion is also not part of any identity: the same
candidate has the same identity whatever intent selected it and whatever
disposition it carries. Identity-bearing packages (`processing-ir`,
`project-domain`, `workspace-storage`, `export`, `desktop`) are unchanged
(section 13), and the intake recipe / identity tests pin that no E marker reaches
an identity (section 11, M-E7). The CORR1 binding marker
`rsp6g.catalogCandidateBinding.v1` is evidence only in the same sense, and mutation
M-EC8 (section 16) pins that it never enters a `RecipeHash`. The CORR2 authentication data
(the rule strings, the governed snapshot, the request copy) is evidence only in the same
sense (section 17.6, test `CA9`, mutation M-EC2-8).

## 10. Evidence harness

`tools/geometry-calibration/e-cli.ts` (with `e-corpus.ts` and
`e-disposition-evidence.ts`) measures the real chain on a fixed corpus and checks
it against hand-declared expectations. It re-runs NO D calibration and NO D heavy
ladder (`E_D_CALIBRATION_RERUN=false`), adopts nothing, and writes only the
optional report files.

### 10.1 Running it

```
node tools/geometry-calibration/e-cli.ts --corpus smoke|standard [--run-twice] [--out <dir>]
corepack pnpm run geometry:calibration:e -- --corpus standard --run-twice
```

Exit codes: 0 success; 2 usage error; 4 run-twice mismatch; 8 an evidence
invariant does not hold; 1 any other failure. The report files are
`rsp6g-e-disposition-evidence.json` and `.md` (the JSON holds the full logical
evidence; its digest is `E_LOGICAL_DIGEST`).

The evidence has five parts (the fifth, added by CORR1, is the real D-chain table of
section 16.6; CORR2 added the authentication block to it, section 17.7):

1. 31 declared evaluator cases (`L1-01` .. `L1-31`), each with a hand-written
   disposition and ordered reason list, and the mutation it guards (the table is
   printed in the generated Markdown).
2. 26 declared suggestion cases (`L2-01` .. `L2-26`, section 6.6; `L2-26` is the CORR1
   mixed DF-1 policy identity case).
3. A real-pipeline corpus: each fixture is run through the real intake ladder
   (resolution, simplification, precision-only, Stage 40, preservation gate)
   under four gate profiles (`LOOSE`, `STRICT_REVIEW`, `STRICT_BLOCKING`,
   `STRICT_WARN`) and four recipe variants (`NO_REDUCTION_POLICY`,
   `TOPOLOGY_ONLY`, `POSITION_STEP`, `POSITION_STEP_ATTRIBUTES`). Every slot's
   disposition is compared against an ORACLE that reads only the raw facts (the
   raw gate status, the integrity standing, the coverage and the catalog / scale
   standings), independent of the evaluator. An independent identity oracle
   (the tier-bound candidate identity from the assembled ladder) checks that every
   suggested candidate identity is the real one, not an echo of the adapter.
4. The D catalog immutability record (section 10.3).
5. The real D-chain table (CORR1): the real D resolution, DF-1 target, actual
   recipe, real worker execution and proven binding for seven scenarios, with
   eight negative controls (section 16.6) and, since CORR2, the authentication block
   with its 22 controls (section 17.7).

Invariants that must hold (otherwise exit 8): every evaluator and suggestion case
matches; every disposition value is observed; no damaging slot is
`RECOMMENDABLE` (the damaging set is decided from the raw facts, not from the
evaluator); at least one benign slot is `RECOMMENDABLE`; suggestions only ever
name eligible slots; the corpus sources are unchanged by the assessment; no E
marker is found in any identity material; the D catalog is unchanged. CORR2 adds the six
`catalogAuthentication*` invariants (section 17.7).

### 10.2 Corpus results (final bytes)

| Corpus | `E_LOGICAL_DIGEST` | run twice | ladders / slots | damaging `RECOMMENDABLE` | benign `RECOMMENDABLE` |
|---|---|---|---|---|---|
| smoke | `9bcfc942760c94f2f6bbfe52dcd8d19d792013f987c27630e0f5094371d795bb` | EQUAL | 39 / 117 | 0 | 43 (36 corpus + 6 declared + 1 real D-chain) |
| standard | `3b8e9613ff38a061aee89c3b4e84a65fe7ee0c37f075e587bcd91ec33d50ea44` | EQUAL | 61 / 183 | 0 | 67 (60 corpus + 6 declared + 1 real D-chain) |

The two digests are the CORR2 values. The CORR1 values were
`b817ed15d74f027907ccb68a42662d8c0696069e8e8eb312d6bccde6985f1977` (smoke) and
`c3c2a34fa30573d1d3026a5aae481117f3452ac91b33b94605a16fe826c7dc04` (standard); the first
implementation's were `ba86de9709002d0eb13eb0f3fb8034114247690fd7e7d19b6ccc4b9e7983e4b8`
(smoke) and `2229d91080723613791a153879bc9e55ad6aa9daf37d029217d7312c2be2ca40` (standard).
Each change is by construction: CORR1 added the real D-chain block (section 16.6) and the
eleventh Layer-2 key, CORR2 added the authentication block and its invariants (section
17.7). The real-pipeline corpus counts below are unchanged.

The standard corpus uses five fixtures (`L0-lowpoly-sphere-64`,
`L0-normalmap-tangents-sphere`, `L1-sphere-welded-1k`, `L1-wire-loop-thin-2k`,
`L1-blade-thin-2k`). 13 ladders per fixture (one `NO_REDUCTION_POLICY` plus three
variants times four gate profiles); the wire loop has 9 because its
`POSITION_STEP_ATTRIBUTES` variant is skipped and recorded (the source lacks
normals and texture coordinates: `SOURCE_LACKS_NORMAL_AND_TEXCOORD_0`).

Dispositions over the 183 standard-corpus slots:

| Disposition | Slots | Source of the result |
|---|---|---|
| `RECOMMENDABLE` | 60 | clean or warn-only gate with full coverage (`GATE_WARNINGS_PRESENT` is recorded, never blocking) |
| `NO_REDUCTION_NEEDED` | 15 | the `NO_REDUCTION_POLICY` ladders (DF-1 resolved no reduction, nothing dispatched) |
| `PRESERVATION_REJECTED` | 24 | `STRICT_BLOCKING` gate: measured damage |
| `NEEDS_HUMAN_REVIEW` | 24 | `STRICT_REVIEW` gate: review-class violation |
| `INTEGRITY_REJECTED` | 36 | the normal-map fixture, whose tangents cannot be regenerated (`CANDIDATE_INTEGRITY_UNSATISFIED`), alone or with a gate finding |
| `CANDIDATE_ABSENT` | 24 | the thin wire loop: no candidate generated (`CANDIDATE_NOT_GENERATED`) |
| `EVIDENCE_INSUFFICIENT` | 0 | not produced by this corpus (see section 14) |
| `NOT_EVALUATED` | 0 | not produced by this corpus (see section 14) |

Every disposition value is still observed, by the declared evaluator cases.
The suggestion rows over the corpus are as the rules say: `PREFER_ECONOMY` and
`PREFER_PRESERVATION` suggest a `RECOMMENDABLE` candidate where one exists and
`NO_RECOMMENDABLE_CANDIDATES` otherwise; an `EXACT_TIER` request for a
non-`RECOMMENDABLE` tier is `REQUESTED_TIER_NOT_RECOMMENDABLE` carrying that
tier's own disposition (`INTEGRITY_REJECTED`, `PRESERVATION_REJECTED`,
`NEEDS_HUMAN_REVIEW` or `CANDIDATE_ABSENT`); the no-reduction ladders suggest
`SUGGESTED_NO_REDUCTION` for the preservation and exact intents and
`NO_RECOMMENDABLE_CANDIDATES` for economy.

### 10.3 D catalog immutability

`E_D_CATALOG_UNCHANGED=true`: the D catalog `rsp6g.geometryPolicyCatalog.v1`
the evaluator reads has 531 parameters (453 `CALIBRATED`, 29
`INSUFFICIENT_EVIDENCE`, 24 `NONE_WITH_EVIDENCE`, 25
`UNCHANGED_FROM_EXISTING_WITH_EVIDENCE`), its projection digest is
`50686582a9754478ff4542816b207cc0dbe5b7dca2e25bae767bbbb6c1628e50`, and both the
parameter count and that digest are compared against the accepted D values on
every run (a changed D number fails the evidence, ET9). The accepted D logical
digest `03f8958cd290fb6ef4494a64a8e64496d80bbbff7e63c6e3211477edf8fdeb1e` is
not recomputed (no D recalibration was run).

## 11. Mutation checks (M-E1 .. M-E10; M-EC1 .. M-EC8 are in section 16.7; M-EC2-1 .. M-EC2-8 and the CORR2 re-run are in section 17.8; M-EC3-1 .. M-EC3-7 and the CORR3 re-run are in section 18.10)

`mut_ec1.js` (a scratch runner outside the repository, not part of the change; it is
`mut_e.js` with the CORR1 suites and the M-EC mutations added) applies ONE mutation at
a time (one or more single-line edits) to the FINAL source bytes, rebuilds the affected
`dist`, runs the narrow suites, always restores the exact original bytes (SHA-256
equality is checked) and rebuilds again. The baseline before and after the sweep is
green (geometry 52/52, intake 174/174, tools 14/14; the intake count includes the
binding tests and the recipe tests). M-E1 .. M-E10 were re-run in the CORR1 sweep on
the final bytes:

| Mutation | What was broken | Caught by | Failing tests (geometry / intake / tools) |
|---|---|---|---|
| M-E1 | an empty (or partially covering) preservation gate no longer blocks RECOMMENDABLE | geometry, intake, tools | 2 / 2 / 4 |
| M-E2 | missing evidence (no preservation evaluation / unmeasured required kind) is read as 'no damage' and stays RECOMMENDABLE | geometry, intake, tools | 3 / 4 / 4 |
| M-E3 | a PROCESS_REDUCED_EVIDENCE admission no longer limits the slot (a passing reduced-evidence candidate becomes RECOMMENDABLE) | geometry, intake, tools | 2 / 2 / 4 |
| M-E4 | position-quantization scale risk is ignored (no review is ever required for missing / non-unit scale evidence) | geometry, intake, tools | 2 / 2 / 4 |
| M-E5 | an EXACT_TIER intent that is not RECOMMENDABLE silently falls back to another RECOMMENDABLE tier | geometry, intake, tools | 2 / 3 / 3 |
| M-E6 | the suggestion treats every candidate-bearing slot as comparable (not only RECOMMENDABLE ones), so PREFER_ECONOMY can pick an unsafe lowest-triangle candidate | geometry, intake, tools | 3 / 5 / 5 |
| M-E7 | the candidate-suggestion vocabulary enters the RecipeHash input of the LogicalOutputIdentity | intake | - / 2 / 0 |
| M-E8 | a GENERATED precision-only candidate is labeled NO_REDUCTION_NEEDED (NO_TRANSFORM_RESOLVED) instead of being evaluated as a candidate | intake, tools | - / 8 / 3 |
| M-E9 | SIMPLIFIER_EMPTY_RESULT (the simplifier ran and produced nothing) is labeled NO_REDUCTION_NEEDED instead of CANDIDATE_ABSENT | intake | - / 2 / 0 |
| M-E10 | the reason-code order depends on the order the input facts are processed (not the canonical order) | geometry, intake, tools | 2 / 2 / 4 |

All ten are caught, all ten restores are byte-exact, and the mutated `dist` rebuilt in
every case.

Honest findings about detection layers: M-E7 is not visible to the evidence harness
(its identity-marker scan looks for the literal marker in the identity material the
harness itself builds, and a hash of the marker is not literal), so it is caught by the
intake recipe and identity tests only. M-E9 (no `SIMPLIFIER_EMPTY_RESULT` row in any
corpus) is caught by the intake tests only; its declared evaluator cases (`L1-03`,
`L1-04`, `L1-05`, `L1-30`) guard the evaluator side and the `AS*` / `AG*` tests guard the
adapter side. Since CORR1 the real D-chain table contains precision-only job outcomes,
so M-E8 is now ALSO observed by the harness.

## 12. Tests

New tests (209: 140 from the first implementation, 35 added by CORR1, 28 added by CORR2 and 6 added by CORR3), all passing
and wired into the package and root `test` scripts and into
`REQUIRED_CANONICAL_TEST_FILES` of the canonical test-wiring guard:

| File | Tests | What it pins |
|---|---|---|
| `packages/geometry/src/geometry-candidate-disposition.test.ts` | 29 | `DT1`..`DT2` the disposition truth table; `DE1`..`DE12` evaluator behavior (precedence, missing evidence versus damage, canonical reason order); `DI1`..`DI3` invalid or contradictory input is an explicit `INVALID_INPUT`; `DG1`..`DG5` source-level guards; `DC1`..`DC7` active catalog numbers against the real D catalog and resolver |
| `packages/geometry/src/geometry-candidate-suggestion.test.ts` | 23 | `SG1`..`SG17` (intents, eligibility, ties, indistinguishability, homogeneity, invalid input, purity), `SG10b` (CORR1: the eleventh homogeneity key `policyInputIdentity`) and `SV1`..`SV2` (vocabulary) |
| `packages/intake/src/geometry-candidate-catalog-authentication.test.ts` | 31 | `CA1`..`CA10c` (CORR2): the governed catalog and its complete structural equality; every real D chain authenticates; the named regressions (a forged resolution, a forged catalog, a wrong request); authentic `INSUFFICIENT_EVIDENCE` and `NONE_WITH_EVIDENCE`; the minted snapshot and request copy; totality; identity neutrality; the public surface. `CA5c` was rewritten by CORR3 (resolver authentication still accepts bounds a `NONE` position policy cannot tell apart, but the binder refuses the rig of other bounds). `CA11` (CORR3, five tests): the recipe's Reference View Rig is the canonical rig of the authenticated prepared bounds (non-canonical matrix / view id / order / raster / count refused, position `NONE` does not exempt the proof, the canonical rig binds, fail-closed when the rig cannot be regenerated, immutability and identity neutrality) |
| `packages/intake/src/geometry-candidate-catalog-binding.test.ts` | 30 | `CB1`..`CB8d` (CORR1): the binder and its trust discipline; minted object versus spread / JSON / structuredClone / hand-built copies; record, recipe and field mismatches; detached-resolution refusal; the `GeometryCatalogEvidenceInput` shape; evidence-only marker |
| `packages/intake/src/geometry-candidate-disposition-adapter.test.ts` | 49 | `AX0`..`AX6` the total classification tables over the audited runtime unions; `AJ*` every job state; `AS*` every simplifier outcome kind; `AP*` precision-only (DI-1); `AN*` DF-1 no-transform shapes, runs that never happened and admission refusals; `AB*` binding to the exact prepared basis; `AG*` the downstream stages and gate / coverage rules; `AC*` slot context (scale risk, catalog evidence, information budget); `AQ*` quantization-request derivation; `AZ*` purity, determinism, no free-text parsing, no storage or export reach |
| `packages/intake/src/geometry-candidate-ladder-disposition.test.ts` | 12 | `LD0`..`LD9`: ladder assembly, context read from the slot's own record, fail-closed on one bad slot |
| `packages/intake/src/geometry-candidate-disposition-integration.test.ts` | 18 | `EI0`..`EI9` (with the CORR1 sub-cases `EI1b`..`EI1e`, `EI2b`/`EI2c`, `EI6b`/`EI6c`): the real chain end to end with bound-identity oracle, including the real D resolution to disposition chain |
| `tools/geometry-calibration/e-disposition-evidence.test.ts` | 16 | `ET1`..`ET15` (`ET14`: the CORR2 authentication block and its controls; `ET15`: the CORR3 canonical-rig block and its controls): the evidence harness itself (it must fail when an invariant is broken), including `ET13` (the real D chain) and `ET13b` (the detached-resolution negative controls) |

Three existing tests were modified, additively, and none was weakened:

- `packages/geometry/src/geometry-policy-mechanics.test.ts` (18 tests): the one
  assertion `DV1` that pinned the rules version now pins the one mandated bump
  (`rsp6g.dispositionRules.v1` to `v2`; the vocabulary version stays
  `rsp6g.candidateDisposition.v1`). Every other assertion, including the DV5
  guard, is unchanged and passes.
- `tools/governance/verify-canonical-test-wiring.test.ts` (98 tests): requires the
  eight new test files (six from the first implementation, the binding test file since
  CORR1 and the authentication test file since CORR2) in the canonical root `test` execution (the root `package.json`
  `test` script and the two package `test` scripts list them).
- `tools/geometry-calibration/scope-guard.test.ts` (8 tests): the existing rule
  "only the CLI writes files, only named modules import `node:fs`" gained an
  additive E allow-list with the same shape as the existing D one
  (`E_FILE_WRITING_MODULES = ["e-cli.ts"]`, `E_FS_IMPORTING_MODULES = ["e-cli.ts",
  "e-corpus.ts"]`). This was found by the first full validate, which failed on
  exactly this guard because the new E CLI writes the optional report files. The
  exact E file-I/O surface is pinned by `ET10` (the E modules are exactly four, the
  fourth being the CORR1 `e-catalog-chain-corpus.ts`; only `e-cli.ts` writes; only
  `e-cli.ts` and `e-corpus.ts` import `node:fs`), so
  every other module keeps the original rule.

## 13. Validation results and scope verification

### 13.1 Focused validation

| Check | Result |
|---|---|
| `geometry-candidate-disposition.test.ts` | 29 / 29 |
| `geometry-candidate-suggestion.test.ts` | 23 / 23 |
| `geometry-candidate-catalog-binding.test.ts` | 30 / 30 |
| `geometry-candidate-catalog-authentication.test.ts` | 31 / 31 |
| `geometry-candidate-disposition-adapter.test.ts` | 49 / 49 |
| `geometry-candidate-ladder-disposition.test.ts` | 12 / 12 |
| `geometry-candidate-disposition-integration.test.ts` | 18 / 18 |
| `e-disposition-evidence.test.ts` | 16 / 16 |
| `geometry-policy-mechanics.test.ts` | 18 / 18 |
| `scope-guard.test.ts` / `d-scope-guard.test.ts` | 8 / 8 and 8 / 8 |
| `verify-canonical-test-wiring.test.ts` | 98 / 98 |
| `tsc --noEmit` (geometry, intake, tools) | PASS |
| `eslint --max-warnings=0` over every E file | PASS |
| `git diff --check` (tracked) and a whitespace / CR / conflict-marker scan of the 22 new files | clean |

### 13.2 Root validation (native, Windows, Node 24)

`$env:NODE_OPTIONS="--max-old-space-size=4096"; corepack pnpm run validate`

| Stage | Result |
|---|---|
| exit code | 0 |
| `verify:frozen` | PASS, V10 aggregate digest `e31f804a8822245f12f84eb69923f96f37b0556862731ada8dc31e4b7d021036` |
| `verify:dependency-baseline` | PASS (49 direct dependency entries, 7 native / WASM component entries) |
| package build, typecheck, lint | PASS |
| root tests | 2675 tests, 2675 pass, 0 fail (durable baseline 2459, first implementation 2605, CORR1 2641, CORR2 2669; +216 over the baseline; +70 over the first implementation; +34 over CORR1; +6 over CORR2 = the 6 CORR3 tests: authentication 5, evidence harness +1) |
| tools build, desktop main build, renderer build | PASS |

The first implementation's first full validate run failed (2604 / 2605) on the existing
tools scope guard described in section 12 (the new E CLI writes the optional report
files). It was fixed additively and the full validate was re-run in full on the final
bytes; both logs are in the original review bundle. The CORR1 full validate (exit 0)
ran once on the final CORR1 bytes and passed on that run; there is no CORR1 failure
log. The CORR2 full validate (exit 0) ran on the final CORR2 bytes, this document included, and passed; there is no CORR2 failure log. The CORR3 full validate (exit 0) ran on the final CORR3 bytes, this document included, and passed; there is no CORR3 failure log. No test was weakened or skipped.

### 13.3 Historical A / B / C regression

The existing historical commands were re-run on the final bytes (A standard, B
completeness, C smoke and C standard; each exit 0), and again on the CORR1, the CORR2 and the CORR3 final bytes with the same results and the same digests (A and B unchanged; C differing
only in the provenance string, with the proof re-run). No D calibration or heavy
ladder was re-run.

| Record | Expected (recorded) digest | Result |
|---|---|---|
| A v3 standard | `e224a75bb71897fdcacb5f10caca4e159e53b89515608e9c1fca573719683816` | UNCHANGED |
| B v3 completeness | `5daff1e9b531730bcdd17adf3eef3aa9fc761a80632f4c93218d35ac3d0de502` | UNCHANGED |
| C smoke | `e57859a7316cfa585d029d495aa63dd4a397252d8e996fa5102bba38401366aa` | CHANGED to `98002d91dbd7dfd874986b96f22145076d0ebaaf2343e1a91203cafeb8c59849` (provenance string only) |
| C standard | `3c45c1923484a50c72c4d472f46c2621712197ddc62eb2ce5b03d933cba97ea8` | CHANGED to `0d5377e98a604cea4a8038c84b3a4f7f533fabad0456a0b80e8ae29585dcca64` (provenance string only) |

The two C digests are reported as changed, and the cause is stated here rather
than hidden. C's policy-mechanics evidence records the live
`GEOMETRY_DISPOSITION_RULES_VERSION` constant in its `provenance` block. The
mandated one-time rules-version bump (`v1` to `v2`, section 9) therefore changes
that one string. A full path-level diff of the recorded D-CORR1 C records against
the E-build records finds exactly one differing path in each mode,
`$.provenance.dispositionRulesVersion` (`rsp6g.dispositionRules.v1` to `v2`), and
with only that string set back to `v1` both E-build records reproduce the recorded
digests exactly (`C_DIGEST_DIFFERENCE_IS_PROVENANCE_ONLY=true`, the proof script
and output are in the review bundle). So no generation or evaluation behavior,
measurement or tier outcome changed. This is the same situation the repository
already handled for the C7 evaluator-version bump (`historical-compat.ts`): an
accepted, explicit versioning that is classified path by path, and the old
evidence is not rewritten to force equality. The decision to treat it as expected
is flagged for the independent review; the alternative (pinning C's recorded rules
version to a literal in the C tool) was deliberately not taken because it would
edit historical evidence machinery.

### 13.4 Unchanged paths and repository state

Verified read-only against `HEAD` at the end of the work:

| Path | Tracked change | Staged | New file |
|---|---|---|---|
| `packages/processing-ir/**` | 0 | 0 | 0 |
| `packages/project-domain/**` | 0 | 0 | 0 |
| `packages/workspace-storage/**` | 0 | 0 | 0 |
| `packages/preview-babylon/**` | 0 | 0 | 0 (one pre-existing untracked `diag-*` scratch file from 2026-09-21, untouched) |
| `apps/desktop/**` | 0 | 0 | 0 (three pre-existing untracked `diag-*` scratch files from 2026-09-20, untouched) |
| `packages/export/**` | 0 | 0 | 0 |
| `governance/frozen/**` | 0 | 0 | 0 |
| `pnpm-lock.yaml`, `AGENTS.md`, `PROJECT-STATE.md` | 0 | 0 | 0 |

`HEAD`, the local `origin/main` ref and `git ls-remote origin main` are all
`366df483f79e47937ce52da0ac363d5fe4fabbd1`; no commit is ahead of origin; nothing
is staged; there is no `.git/index.lock`. The 768 pre-existing zero-byte `_tmp_*`
scratch files (latest dated 2026-09-29) are untouched and none was created. A
scan of the eight E production modules (code lines only, comments stripped) finds
no clock, randomness, score, rank, profile, aesthetic, file-system, network,
environment, persistence, adoption, export or default-intent reference in seven of
them (0 hits). The CORR1 binder has 4 hits, all in the "weighting" category: they
are the recipe's and the resolution's own `attributeWeights` (an existing D / C
parsed field) COMPARED by exact equality in canonical semantic order; the binder
never computes, combines or derives a weight. The chain fixture (test support, not
an E production module and not exported from the package) has 2 disclosed hits: its
`@retrostage-prep/project-domain` import and the `TEST_ONLY` profile id constant.
The mechanical guards `DG1`..`DG5`, `AZ4`, `LD8` and `ET10` pin the same in the
test suite.

Changed paths: 10 modified (`package.json`, `packages/geometry/package.json`,
`packages/geometry/src/geometry-candidate-disposition-vocabulary.ts`,
`packages/geometry/src/geometry-policy-mechanics.test.ts`,
`packages/geometry/src/index.ts`, `packages/intake/package.json`,
`packages/intake/src/index.ts`, `tools/geometry-calibration/built-packages.ts`,
`tools/geometry-calibration/scope-guard.test.ts`,
`tools/governance/verify-canonical-test-wiring.test.ts`) and 22 new (this document;
the geometry, intake and tools sources, tests and fixtures listed in section 16.10 and, since
CORR2, the authentication test file `geometry-candidate-catalog-authentication.test.ts`),
32 in total. `built-packages.ts` gained one additive `catalogChainFixture` re-export
of the intake `dist` (CORR1). Section 16.10 lists the CORR1 delta, section 17.11 the CORR2 delta and section 18.13 the CORR3 delta.

## 14. Honest limitations

- The standard real-pipeline corpus (`e-corpus.ts`) produces no `EVIDENCE_INSUFFICIENT`
  and no `NOT_EVALUATED` slot, and no slot with catalog evidence supplied (its catalog
  standing is `NOT_SUPPLIED`); the CORR1 real D-chain table (section 16.6) is what
  supplies catalog evidence, for 16 rows, and produces real `EVIDENCE_INSUFFICIENT`
  rows. The other paths are proven by the declared evaluator
  cases (`L1-01`, `L1-02`, `L1-06`, `L1-07` for `NOT_EVALUATED`; `L1-13`..`L1-17`, `L1-19`, `L1-20` for `EVIDENCE_INSUFFICIENT`), by the
  adapter tests (`AG*`, `AN*`, `AC*`) and by the real-D-catalog tests (`DC*`), not
  by a real-pipeline row. The corpus also measures only unit-scale position
  quantization; the non-unit and unsupplied scale cases are declared cases.
- The standard corpus (`e-corpus.ts`) has no precision-only (`DI-1`) job outcome and
  no `SIMPLIFIER_EMPTY_RESULT` row. Since CORR1 the real D-chain table does contain
  precision-only job outcomes, so M-E8 is now also observed by the harness; M-E9
  and M-E7 remain caught by the intake tests only (section 11).
- `RECOMMENDABLE` means: a generated, integrity-satisfied candidate whose
  configured preservation gate passed with full required coverage, whose catalog
  numbers are calibrated and whose scale risk (if position quantization is
  requested) is proven unit. It is exactly as strong as the gate the caller
  configured: E invents no threshold, so a lax configured gate yields lax
  `RECOMMENDABLE` results. It is not a visual-quality statement. There is no
  L2 (preview-level / rendered) evidence and no owner visual review behind it, and
  none is required.
- Tier distinguishability is caller-supplied context (for example from the D
  tables). The standard corpus supplies none; the `INDISTINGUISHABLE` behavior is
  pinned by the declared cases `L2-19`..`L2-22` and the `SG*` tests.
- Heavy-source admission (`DEFER_TO_SUBSET`, `REJECT_WITH_DIAGNOSTIC`) is
  exercised by declared cases only: no heavy source or heavy ladder was run.
- The mutation runner is a scratch tool outside the repository (it is included in
  the review bundle). The mutation results are evidence for this review, not a
  repeatable repository test; the repository tests that keep the same guarantees
  are listed in the "Guard" columns of sections 4.3 and 6.6.
- CORR2 added its own limits (the governed snapshot is taken at module load, an exact
  structural clone of the governed catalog is accepted, prepared bounds are authenticated
  only through their effect on the resolution, the pure D resolver is trusted as the
  authority): section 17.9. CORR3 replaced the limit on prepared bounds (any bounds accepted for a `NONE` position policy) with the limits of section 18.11: the recipe's Reference View Rig must equal the canonical rig regenerated from the authenticated prepared bounds.
- Everything was validated natively on one Windows host (Node 24); no other
  platform was exercised.

## 15. Non-claims and next step

This document and the change it describes make no closure claim. RSP-6G-E is
implemented and handed to independent review; it is NOT closed by this work.
RSP-6G is not closed, RSP-6 is not closed and RSP-7 is not authorized. Nothing
here is staged, committed or pushed, and `AGENTS.md` and `PROJECT-STATE.md` are
unchanged. The next step is the independent review of the review bundle
(first implementation: `RSP-6G-E_REVIEW_BUNDLE.zip`; CORR1: `RSP-6G-E_CORR1_REVIEW_BUNDLE.zip`; CORR2: `RSP-6G-E_CORR2_REVIEW_BUNDLE.zip`; CORR3: `RSP-6G-E_CORR3_REVIEW_BUNDLE.zip`; all untracked, at the repository root). The CORR1 correction is described in section 16, the CORR2 correction in section 17 and the CORR3 correction in section 18.


## 16. CORR1: the candidate to calibrated-policy binding

This section records the narrow correction made after the independent review of
the first RSP-6G-E implementation (`RSP-6G-E_REVIEW_BUNDLE.zip`, SHA-256
`c4454691612c43d2dd679bbbf2fdc31fda0b9ead8ae873dbaa523024a265e7e0`, left
untouched). The correction changes one trust boundary and one Layer-2 context key.
It does not restart RSP-6G-E, does not redesign the disposition precedence or the
Layer-2 suggestion semantics, does not recalibrate any D number and does not begin
RSP-6G-F. It does not claim RSP-6G-E closed.

### 16.1 The reviewed blocker

`GeometryCandidateSlotInput.catalogEvidence` was `{ catalog, resolution }`: a D
resolution sitting BESIDE a candidate. The adapter checked the role, the relevance
and the quantization booleans and then read the active D statuses from that
resolution. Nothing proved that the recipe which actually produced the candidate was
authored from that resolution. A candidate made by recipe A (a `TEST_ONLY` fixture
recipe, say) could therefore borrow the `CALIBRATED`, `INSUFFICIENT_EVIDENCE`,
`NONE_WITH_EVIDENCE` or `UNCHANGED_FROM_EXISTING_WITH_EVIDENCE` standing of an
unrelated, perfectly real D resolution B, and so be called calibrated, or be marked
insufficient, on evidence about a different recipe.

### 16.2 The chain a D status must now travel

```
D RESOLUTION -> DF-1 TARGET -> ACTUAL RESOLVED RECIPE -> STRICT PARSED INTENT
  -> REAL WORKER EXECUTION -> FINAL LOGICAL OUTPUT IDENTITY -> E DISPOSITION
```

A D status may influence a candidate only after the whole chain is proven. The first
four links are proven by the new binder
(`packages/intake/src/geometry-candidate-catalog-binding.ts`), the last two by the
adapter.

`bindGeometryCandidateToCatalogResolution({ resolution, record, recipe })` (CORR2: the input is now
`{ catalog, resolutionRequest, resolution, record, recipe }` and the first thing the binder proves is
that the resolution is authentic, section 17.3; the four steps below are the CORR1 recipe proof, which
now runs only after that authentication):

1. re-derives the DF-1 record from `record.basis` and the resolution's own
   `targetResolutionPolicy` (pure DF-1, never a catalog lookup) and demands exact
   equality with the supplied record (`RECORD_RESOLUTION_MISMATCH`);
2. parses the ACTUAL resolved recipe with the EXISTING strict parsers
   (`parseCandidateLadderTierIntent` and `parseGeometryPrecisionRecipeBinding` for a
   simplification tier, `parsePrecisionOnlyTierIntent` for a precision-only tier;
   a parser refusal is `RECIPE_PARSE_REFUSED` carrying the parser's own named kind);
3. compares every output-relevant parsed field with the resolution by EXACT equality
   (no epsilon, no tolerance, no clamping): see 16.3 (`RECIPE_FIELD_MISMATCH` names
   the first mismatching path);
4. takes the expected FINAL `LogicalOutputIdentity` from the parsed intent: the
   Stage-40 final identity when Stage 40 exists, otherwise the tier's own identity,
   otherwise (a no-transform slot) `null`.

It computes no new hash and no new identity: the expected identity is a passthrough
of the value the existing parsers already computed. A no-transform slot has no
candidate and therefore no recipe (`RECIPE_NOT_EXPECTED` if one is supplied;
`RECIPE_NOT_SUPPLIED` if a recipe is required and absent). The CORR1 binder never called
`resolveGeometryPolicy` (SUPERSEDED by CORR2: the binder now calls the existing pure resolver,
over the original request and the governed catalog only, to authenticate the resolution; it still
recomputes no D number for the recipe proof; section 17.3), never reads a caller-authored scalar summary, and never mutates its inputs.
`RESOLUTION_GATE_POLICY_REFUSED` means the resolution's own gate constraints are
refused by the existing C full-coverage builder, so no expected gate policy exists.

On success it MINTS a binding: a frozen object carrying the evidence-only marker
`rsp6g.catalogCandidateBinding.v1`, the tier shape, deep-frozen copies of the
resolution and of the DF-1 record, the quantizations the PARSED recipe requests, the
expected final identity, and the recipe hash and toolchain identity as evidence.
Trust follows the discipline of `GeometryPrecisionRecipeBinding`: a compile-time
`unique symbol` brand that is not exported plus a module-private `WeakSet`. Only the
object the binder minted is trusted; a spread, a JSON copy, a `structuredClone` and
a hand-built literal with the very same data are refused. The marker is evidence
only: it is never `RecipeHash`, `ToolchainIdentity` or `LogicalOutputIdentity`
material.

The adapter's catalog evidence is now `{ catalog, binding }`
(`GeometryCatalogEvidenceInput`). `catalogEvidence === undefined` still means "a
recipe not resolved from the governed catalog": no catalog fact reaches the slot
(`NOT_SUPPLIED`), exactly as before. When `catalogEvidence` is present the binding is
mandatory; the pre-CORR1 `{ catalog, resolution }` shape, a missing binding and an
untrusted binding are all `INVALID_SLOT_INPUT` `CATALOG_RECIPE_BINDING_MISMATCH` and
are never read as "no catalog evidence" and never as `EVIDENCE_INSUFFICIENT`. The
slot invalid-input codes are now eight (the seven of section 5.2 plus
`CATALOG_RECIPE_BINDING_MISMATCH`).

The adapter's order is the contract:

1. the binding is the one the binder minted;
2. the binding was proven for exactly THIS slot's DF-1 record (plain-data equality;
   a binding of another record, tier or basis proves nothing here);
3. the quantizations the slot is projected with equal the ones the parsed recipe
   requests;
4. the tier shape equals the shape the binding was proven for;
5. (CORR1; SUPERSEDED by CORR2, section 17.5, which requires the catalog beside the binding
   to equal the binding's governed catalog over its complete content) the binding's resolution is
   a resolution OF the supplied catalog (catalog version and evidence digest;
   `CATALOG_RESOLUTION_MISMATCH`);
6. only after the candidate exists, the candidate's own FINAL
   `LogicalOutputIdentity` must equal `binding.expectedFinalLogicalOutputIdentity`;
7. only then are the active D numbers selected
   (`selectActiveGeometryPolicyNumbers(catalog, binding.resolution, { ladderTier })`)
   and their statuses allowed to reach the evaluator.

The evaluator is unchanged: it still reads only each active number's `parameterId` and
status. The disposition precedence (section 4.2) is unchanged.

### 16.3 What the binder compares

Simplification tier: the ladder tier, the target triangle count (DF-1 target), the
target error, the preservation mode, border protection, UV-seam protection,
fallback policy and attribute weights (compared in canonical semantic order); the
preservation validation (the reference views' count and each view's raster width and
height from `resolveGeometryReferenceRigRasterSize`, the thin-part policy, and the
gate policy rebuilt by the existing C full-coverage builder); the prepared-basis
identity; the agreement of the tier intent and the Stage-40 intent on one recipe and
one toolchain; and the Stage-40 half (presence, precision label, position, NORMAL
and TEXCOORD policies).

Precision-only tier: the prepared-basis identity, UV-seam protection of the evidence
intent, the same validation comparison, and the same Stage-40 half.

### 16.4 Layer 2: the eleventh homogeneity key

`policyInputIdentity` (`GeometryTargetResolutionRecord.policyInputIdentity`, the DF-1
policy identity the slot's target was resolved with) is now the eleventh Layer-2
homogeneity context key, appended to the ten of section 6.4. Slots whose topology
targets were resolved with different DF-1 policies are never compared: the ladder is
`NO_SUGGESTION [INVALID_SUGGESTION_SET]` with `policyInputIdentity` in
`inconsistentContextKeys`. The key is read only from the slot's own record; no other
Layer-2 semantic changed (declared case `L2-26`, tests `SG10b` and `LD9`).

### 16.5 Versions and what did not change

`rsp6g.candidateDisposition.v1`, `rsp6g.dispositionRules.v2`,
`rsp6g.geometrySelectionIntent.v1` and `rsp6g.candidateSuggestion.v1` are unchanged.
The binding marker `rsp6g.catalogCandidateBinding.v1` is new and evidence-only.
There is no new hash or identity concept, no worker-protocol change, no
`processing-ir` change and no dependency or lockfile change. The D catalog is read
only: 531 parameters (453 `CALIBRATED`, 29 `INSUFFICIENT_EVIDENCE`, 24
`NONE_WITH_EVIDENCE`, 25 `UNCHANGED_FROM_EXISTING_WITH_EVIDENCE`), projection digest
`50686582a9754478ff4542816b207cc0dbe5b7dca2e25bae767bbbb6c1628e50`, D logical digest
`03f8958cd290fb6ef4494a64a8e64496d80bbbff7e63c6e3211477edf8fdeb1e`;
`packages/geometry/src/geometry-policy-catalog.ts` and
`tools/geometry-calibration/rsp6g-d-calibrated-catalog-evidence.json` are byte-identical
to the baseline.


### 16.6 Real D-chain evidence

`tools/geometry-calibration/e-catalog-chain-corpus.ts` (version
`rsp6ge.catalogChain.v1`, part of the E evidence and of `E_LOGICAL_DIGEST`) runs the
REAL chain, never a hand-built stand-in. For each scenario it resolves the real D
resolution against the governed catalog, derives the DF-1 records, authors the
ACTUAL recipes (from that resolution) with the real recipe builders, runs the real
candidate-ladder worker (the real simplifier, Stage 40 and preservation gate),
proves the binding with the binder, and assesses each dispatched tier slot with the
adapter and the evaluator. The real worker results are digested before and after the
assessment (the sources are unchanged by it). The scenario matrix, all run through the
real worker:

| Scenario (role / relevance / precision / source) | What it exercises |
|---|---|
| `STATIC_PROP` / `DISTANT` / `PRECISION_MEDIUM` / bent quad | the benign real-D chain: a precision-only Conservative tier whose active D numbers are all calibrated |
| `STATIC_PROP` / `CLOSE_VIEW` and `MID_VIEW` / `PRECISION_MEDIUM` / bent quad | real D numbers with `INSUFFICIENT_EVIDENCE` (raster edge) |
| `UNSPECIFIED` / `UNSPECIFIED` / `PRECISION_MEDIUM` / bent quad | real D numbers with `INSUFFICIENT_EVIDENCE` (gate limit and raster edge) |
| `STATIC_PROP` / `DISTANT` / `PRECISION_NONE` / sphere | real simplification tiers under the real gate |
| `ENVIRONMENT_MODULE` / `DISTANT` / `PRECISION_NONE` / sphere | real D number with `INSUFFICIENT_EVIDENCE` (gate limit, missing material boundary edges) |
| `STATIC_PROP` / `CLOSE_VIEW` / `PRECISION_NONE` / sphere | the same insufficiency on simplification tiers |

Result over the 16 dispatched rows (7 scenarios; tiers the real pipeline did not
dispatch are listed as `NOT_DISPATCHED`, never assessed): `RECOMMENDABLE` 1,
`NEEDS_HUMAN_REVIEW` 3, `EVIDENCE_INSUFFICIENT` 12, every other disposition 0.
Every row has a trusted binding and a final identity equal to the bound one
(`catalogChainEveryRowBindingProven=true`). The single `RECOMMENDABLE` row is the
benign precision-only Conservative tier (a candidate whose raw facts prove it benign
and whose active D statuses are all `CALIBRATED`, `NONE_WITH_EVIDENCE` or
`UNCHANGED_FROM_EXISTING_WITH_EVIDENCE`); there is no damaging `RECOMMENDABLE` row
(`catalogChainDamagingRecommendableCount=0`). A row's benign or damaging standing is
decided from the raw facts and the binding, not from the evaluator.

Two facts this corpus makes visible, stated plainly. First, under the real D gate the
`STATIC_PROP` / `DISTANT` sphere ladders are `NEEDS_HUMAN_REVIEW` on every tier
(`PRESERVATION_REVIEW_REQUIRED`): the real configured gate asks for review on those
simplifications, so they are not `RECOMMENDABLE`, and E reports that rather than
repairing it. Second, `EVIDENCE_INSUFFICIENT` outranks `NEEDS_HUMAN_REVIEW`
(section 4.2) and lists both reasons when both apply, as in the
`ENVIRONMENT_MODULE` and `CLOSE_VIEW` sphere rows.

Eight negative controls run in the same module, each with a declared expectation
that is compared with the observed outcome:

| Control | The attempt | Declared and observed result |
|---|---|---|
| NC-01 | the benign recipe's candidate with the `CLOSE_VIEW` resolution's genuine binding (borrowing `INSUFFICIENT_EVIDENCE`) | `INVALID_SLOT_INPUT` `CATALOG_RECIPE_BINDING_MISMATCH` |
| NC-02 | the `CLOSE_VIEW` recipe's candidate with the benign resolution's genuine binding (borrowing `CALIBRATED`) | `INVALID_SLOT_INPUT` `CATALOG_RECIPE_BINDING_MISMATCH` |
| NC-03 | the benign candidate and record with a binding proven for another record | `INVALID_SLOT_INPUT` `CATALOG_RECIPE_BINDING_MISMATCH` |
| NC-04 | a spread copy of the benign chain's own genuine binding | `INVALID_SLOT_INPUT` `CATALOG_RECIPE_BINDING_MISMATCH` |
| NC-05 | the pre-CORR1 detached `{ catalog, resolution }` shape | `INVALID_SLOT_INPUT` `CATALOG_RECIPE_BINDING_MISMATCH` |
| NC-06 | the benign recipe offered to the binder against the `CLOSE_VIEW` resolution | `INVALID_BINDING_INPUT` `RECIPE_FIELD_MISMATCH` (no binding is minted) |
| NC-07 | the `CLOSE_VIEW` candidate with no catalog evidence | assessed on its raw gate alone, `RECOMMENDABLE`; no D status reaches it and calibrated-policy sufficiency is never claimed for it |
| NC-08 | the `CLOSE_VIEW` candidate with its own genuine binding | `EVIDENCE_INSUFFICIENT` (a bound insufficiency is kept) |

NC-07 is a deliberate, stated property: an unbound candidate carries no catalog
evidence at all, so it is judged on its own gate and nothing more. That is the
legacy behaviour for a recipe not resolved from the governed catalog, and the
evaluator never reads such a slot as calibrated.

The evidence invariants gained `catalogChainEveryRowBindingProven`,
`catalogChainNegativeControlsHold`, `catalogChainSourceUnchanged`,
`catalogChainBenignRecommendableCount >= 1`, `catalogChainDamagingRecommendableCount
= 0` and `layer2ContextHasPolicyInputIdentity`; a failing one is exit 8.
`E_LOGICAL_DIGEST` therefore changed from the first implementation's value by
construction. The standard-corpus part is unchanged (60 corpus `RECOMMENDABLE`
slots, 183 slots over 61 ladders); the CORR1 digests are in section 16.9.

### 16.7 Mutation checks M-EC1 .. M-EC8

The same runner (section 11) applied these single-line mutations to the CORR1 production
sources (the baseline before and after is green: geometry 52/52, intake 174/174, tools 14/14). The
definitions of M-EC1 .. M-EC7 are listed here because they are the contract of this
correction; M-EC8 is an additional identity-neutrality check.

| Mutation | What was broken | Caught by | Failing tests (geometry / intake / tools) |
|---|---|---|---|
| M-EC1 | the final-candidate-identity proof is dropped -- a candidate whose LogicalOutputIdentity is not the one the bound recipe implies may still read the bound D statuses | intake, tools | - / 2 / 2 |
| M-EC2 | the minted-binding trust check is dropped -- any structurally valid binding copy (spread / JSON / structured clone / hand-built literal) is trusted | intake, tools | - / 3 / 2 |
| M-EC3 | the binder no longer compares the recipe's validation half (raster size per view, thin-part policy, full-coverage gate policy) with the resolution | intake | - / 5 / 0 |
| M-EC4 | the adapter no longer requires the binding to have been proven for THIS slot's DF-1 record (a binding of another record / tier / basis is accepted) | intake, tools | - / 5 / 1 |
| M-EC5 | the binder's exact-equality comparison of the simplification target error and of the Stage-40 position policy is dropped | intake | - / 4 / 0 |
| M-EC6 | the DF-1 policy input identity is no longer a Layer-2 homogeneity key -- slots resolved with different DF-1 policies are compared | geometry, intake, tools | 2 / 1 / 3 |
| M-EC7 | the adapter no longer checks that the binding's resolution is a resolution OF the supplied catalog (catalog version / evidence digest) (CORR1 form; the CORR2 form is in section 17.8) | intake | - / 2 / 0 |
| M-EC8 | the evidence-only binding marker enters the RecipeHash input of the LogicalOutputIdentity | intake | - / 1 / 0 |

All eight are caught, all eight restores are byte-exact and the mutated `dist` rebuilt
in every case. M-E1 .. M-E10 (section 11) were re-run in the same sweep and are all
caught.

Which layer catches what, stated plainly. M-EC1, M-EC2, M-EC4 and M-EC6 are visible to
the evidence harness (its negative controls NC-01 .. NC-05 and the declared case
`L2-26`) as well as to the intake and geometry tests. M-EC3 (the binder's validation
half), M-EC5 (the exact-equality comparisons of target error and position policy), M-EC7
(the catalog version / evidence digest check) and M-EC8 (the marker entering an
identity) are caught by the intake tests only (`CB3`, `CB3b`, `CB3c`, `CB3d`, `CB4e`,
`CB5`, `CB5d`, `AC4` and the recipe test `D7`); the harness's negative control NC-06 still
refuses the recipe under M-EC3 because the mismatch also exists in the Stage-40 half,
so that control is declared as guarding no single mutation.

### 16.8 Honest limits of the correction

- The binder's field checks are partially shadowed by the existing strict parsers:
  a recipe that is malformed in a way the parsers refuse never reaches the comparison,
  and several mismatches can be reported by more than one comparison (the first
  mismatching path is named). This is why a single mutation of one comparison is not
  always observable end to end (M-EC3 above).
- The reference views' clip matrices come from the prepared bounds, which a resolution
  does not carry. The binder therefore proves the view COUNT and each view's raster width and height, not the matrices. CORR3 correction of this bullet (section 18): the matrices and the view ids are now proven too: the binder regenerates the canonical Reference View Rig from the AUTHENTICATED prepared bounds of the original request and requires the recipe's reference views to equal it exactly.
- CORR2 correction of the next bullet (section 17.1): its last sentence was too strong. The CORR1
  checks never recomputed the resolution, so a forged resolution that copied the catalog's identity
  and statuses was accepted. Section 17 closes that gap.
- A `GeometryPolicyResolution` is not itself minted by a registry in the (frozen) D
  resolver. The binder proves the recipe against the resolution it is given; the
  adapter proves that resolution against the catalog it is given (catalog version,
  evidence digest, and the status of every referenced number when the active numbers
  are selected). A resolution assembled by hand to agree with a recipe but not with
  the catalog is refused (`CATALOG_RESOLUTION_MISMATCH`).
- A candidate with NO catalog evidence (a recipe not resolved from the governed
  catalog, such as a `TEST_ONLY` recipe) is judged on its own gate alone. No D status
  reaches it, and calibrated-policy sufficiency is never claimed for it
  (negative control NC-07).
- Under the real D gate the `STATIC_PROP` / `DISTANT` sphere ladders are
  `NEEDS_HUMAN_REVIEW` on every tier, so the only `RECOMMENDABLE` row of the real
  D-chain table is the benign bent-quad precision-only tier. The table is a small,
  honest proof of the chain (7 scenarios, 16 dispatched rows), not a quality corpus.
- The binding marker is evidence only, in memory only: it is not persisted, not an
  identity and not part of any recipe. A minted binding cannot be reconstructed from
  its fields.
- The mutation runner is a scratch tool outside the repository (it is in the review
  bundle). Mutation results are evidence for this review, not a repeatable repository
  test.
- The definitions of M-EC1 .. M-EC8 in this document are the ones used by the sweep.
- Validated natively on one Windows host (Node 24); no other platform was exercised.

### 16.9 Evidence, tests and validation (final bytes)

| Item | Result |
|---|---|
| E CORR1 logical digest, standard | `c3c2a34fa30573d1d3026a5aae481117f3452ac91b33b94605a16fe826c7dc04` (run twice: EQUAL) |
| E CORR1 logical digest, smoke | `b817ed15d74f027907ccb68a42662d8c0696069e8e8eb312d6bccde6985f1977` (run twice: EQUAL) |
| real D chain | 7 scenarios, 16 dispatched rows, 1 benign `RECOMMENDABLE`, 0 damaging `RECOMMENDABLE`, every row binding proven, 8 / 8 negative controls hold |
| historical A / B / C | A v3 `e224a75b...` unchanged, B v3 `5daff1e9...` unchanged, C smoke and C standard differ ONLY in `provenance.dispositionRulesVersion` (`v1` to `v2`), as in the first implementation |
| D immutability | `geometry-policy-catalog.ts` and `rsp6g-d-calibrated-catalog-evidence.json` byte-identical to `HEAD`; 531 parameters, projection digest `50686582...`, D logical digest `03f8958c...` |
| new CORR1 tests | 35 (binding 30, adapter changes, integration 18, ladder 12, suggestion 23, evidence harness 14) |
| focused counts | geometry disposition 29, geometry suggestion 23, intake binding 30, intake adapter 49, intake ladder 12, intake integration 18, evidence harness 14, wiring guard 97 |
| root validation | `corepack pnpm run validate` exit 0: 2641 root tests, 2641 pass, 0 fail (pre-CORR1 E 2605, baseline 2459); verify:frozen, verify:dependency-baseline, build, typecheck, lint and the renderer build pass |

The CORR1 full validate passed on its first run on the final bytes. (The first implementation's first run had failed on the existing tools scope guard, section 12; that was fixed additively before.)

### 16.10 Scope

Changed relative to the first E implementation (the CORR1 delta, also in the review
bundle): new `geometry-candidate-catalog-binding.ts` and its tests, the chain fixture
`geometry-policy-catalog-chain-fixture.ts` (test support, not exported from the package
index), the adapter and ladder assembly (binding-based catalog evidence, the policy
identity in the Layer-2 context), the Layer-2 suggestion types and rule (the eleventh
key), the evidence harness (`e-catalog-chain-corpus.ts`, the evidence module and CLI),
`tools/geometry-calibration/built-packages.ts` (one additive dist re-export), the test
wiring and this document. Unchanged by construction and verified: `governance/frozen/**`,
`pnpm-lock.yaml`, `packages/processing-ir/**`, `packages/project-domain/**`,
`packages/workspace-storage/**`, `packages/preview-babylon/**`, `packages/export/**`,
`apps/desktop/**`, `AGENTS.md`, `PROJECT-STATE.md`, the D catalog source and the recorded D
evidence. The original `RSP-6G-E_REVIEW_BUNDLE.zip` was only read.

### 16.11 Carry-forward and non-claims

RSP-6G-F owns the final geometry evidence, the owner review and the closure work. Adoption,
persistence and UI are later milestone ownership; they belong neither to E nor to F. This
correction makes no closure claim: RSP-6G-E is NOT closed, RSP-6G is NOT closed,
RSP-6 is NOT closed, RSP-6G-F is NOT implemented and RSP-7 is NOT authorized. Nothing is
staged, committed or pushed, and `AGENTS.md` and `PROJECT-STATE.md` are unchanged.

## 17. CORR2: the D catalog is the authority over the resolution

This section records the second narrow correction, made after the independent review
of CORR1 (`RSP-6G-E_CORR1_REVIEW_BUNDLE.zip`, SHA-256
`c5ba9ea09db8b118d429af49ad9bf1ce09c938accc84fd45b7921ff9925ef2c8`, and the first
bundle `RSP-6G-E_REVIEW_BUNDLE.zip`, SHA-256
`c4454691612c43d2dd679bbbf2fdc31fda0b9ead8ae873dbaa523024a265e7e0`; both left
untouched, only read). The correction changes one trust boundary: where a
`GeometryPolicyResolution` comes from. It does not restart RSP-6G-E, does not
redesign the CORR1 candidate-to-recipe binding, does not recalibrate any D number
and does not begin RSP-6G-F. It does not claim RSP-6G-E closed.

### 17.1 The reviewed blocker

CORR1 proved the chain "D resolution, DF-1 target, actual recipe, strict parse, real
worker, final `LogicalOutputIdentity`, E disposition" for a resolution it was GIVEN.
It did not prove that the supplied `GeometryPolicyResolution` is the one the governed
D resolver produces for the original request. A resolution is ordinary structural
data. A caller could copy the real `catalogVersion`, `catalogEvidenceDigest`,
parameter ids and statuses of an authentic resolution, change the output-relevant
values (a target error, a gate limit, a raster size, a thin-part distance, border
protection, an emitted number value), and author the matching recipe from the forged
resolution with the real D builder. CORR1's recipe proof compared the recipe with the
resolution it was handed, found them consistent, and minted a binding; the adapter's
catalog check (version, evidence digest, statuses) then read the copied statuses. The
candidate would have been read as `CALIBRATED`, `NONE_WITH_EVIDENCE` or
`UNCHANGED_FROM_EXISTING_WITH_EVIDENCE` on numbers the D catalog never produced.
Section 17.7 shows the demonstration: 12 of the forged controls are accepted by the
CORR1 recipe proof alone and refused by the CORR2 binder.

### 17.2 The chain a D status must now travel

```
GOVERNED D CATALOG -> EXPLICIT RESOLUTION REQUEST -> PURE D RESOLVER
  -> AUTHENTIC D RESOLUTION -> DF-1 TARGET -> ACTUAL RESOLVED RECIPE
  -> STRICT PARSED INTENT -> REAL WORKER EXECUTION
  -> FINAL LOGICAL OUTPUT IDENTITY -> E DISPOSITION
```

The first four links are new and are proven by the binder
(`packages/intake/src/geometry-candidate-catalog-binding.ts`). The next four are the
CORR1 links, unchanged in substance. The last two stay with the adapter. A D status
can influence a candidate only after the whole chain is proven.

### 17.3 The binder: input, order, refusals, totality

`bindGeometryCandidateToCatalogResolution({ catalog, resolutionRequest, resolution,
record, recipe? })` is still the ONLY function that mints a binding. The order is the
contract (the order is pinned by `CA8d`):

1. the supplied catalog must be the governed catalog (17.4); otherwise
   `UNTRUSTED_CATALOG`. This is decided before the request is even read;
2. the ORIGINAL `GeometryPolicyResolutionRequest` must be supplied explicitly and be a
   plain record (it is never reconstructed from the resolution's output values);
   otherwise `RESOLUTION_REFUSED` (`REQUEST_NOT_AN_OBJECT`);
3. the request's role, relevance and precision level must equal the resolution's, and
   `request.preparedTriangleCount` must equal the DF-1 record's
   `basis.preparedTriangleCount`; otherwise `RESOLUTION_REQUEST_MISMATCH`;
4. the existing pure resolver `resolveGeometryPolicy` is run over a frozen copy of the
   request and the governed catalog (it is not re-implemented); a thrown error is
   `RESOLUTION_REFUSED` (`RESOLVER_THREW`) and a non-`RESOLVED` outcome is
   `RESOLUTION_REFUSED` carrying the resolver's own code as `innerKind`;
5. the resolver's resolution must equal the supplied resolution over the COMPLETE
   semantic shape (every field, every number reference's parameter id, value, status
   and derivation, the notes; exact equality, no epsilon); otherwise
   `RESOLUTION_SEMANTIC_MISMATCH`, whose `path` names the first differing field;
6. only then does the unchanged CORR1 recipe proof run, against the supplied
   resolution (which is now known to be authentic) and the actual recipe;
7. only then is the binding minted.

Authentication and the recipe proof are ATOMIC: there is no second public entry point
that mints, no separately carried "authenticated" flag and nothing a caller can
combine. `authenticateGeometryPolicyResolution` (exported, pure) returns an
authentication outcome, not a binding. `proveGeometryCandidateRecipeAgainstResolution`
is exported from the module only, not from the package index, and mints nothing.

This is authentication, not re-resolution. The supplied resolution stays the
historical authoring claim: it is the one the recipe is proven against and the one the
binding carries. The resolver's result is used only to prove or refuse that claim. No
hidden "latest catalog" is consulted.

A binder refusal keeps the CORR1 shape. The new top-level code
`CATALOG_RESOLUTION_AUTHENTICATION_FAILED` (the first of the seven binder codes; the
CORR1 six are unchanged) carries `authenticationReason`, one of `UNTRUSTED_CATALOG`,
`RESOLUTION_REQUEST_MISMATCH`, `RESOLUTION_REFUSED`, `RESOLUTION_SEMANTIC_MISMATCH`,
and an optional `innerKind`. An authentication failure is an INVALID INPUT. It is
never `EVIDENCE_INSUFFICIENT` and never a downgrade to "no catalog evidence".

Authentication is total (`CA8b`). The exported function wraps the implementation: a
throwing accessor, a hostile value or a value of the wrong type is a refusal
(`RESOLUTION_REFUSED`, `AUTHENTICATION_INPUT_UNREADABLE`), never an exception and never
a silent acceptance. Neither authentication nor binding mutates the shipped catalog, the
resolution, the record or the request (`CA8c`).

### 17.4 What "the governed catalog" means

The governed catalog is the production constant `GEOMETRY_POLICY_CATALOG_V1`,
deep-frozen ONCE at module load into a private snapshot of the binder. A supplied
catalog is trusted if and only if it equals that snapshot over its COMPLETE content:
every family, entry, grid and fixture set, with key order irrelevant, an `undefined`
value read as an absent key, `Object.is` for numbers (so a difference of one ULP is a
difference) and arrays compared in order (`CA10`).

- `catalogVersion`, `statusLabel` and `evidenceDigest` are compared like every other
  field and are NOT authority on their own. A catalog that copies all three and changes
  one entry is refused (`CA1b`, `CA4`, `AC-C01`, `AC-C02`, `AC-C03`).
- An exact structural clone of the governed catalog IS accepted: the catalog is trusted
  by what it says, not by object identity. That is a documented contract, pinned by
  `CA1`, `CA6b` and the control `AC-A01`. One entry of difference is not accepted.
- The snapshot is the shipped production module's value. Nothing is read from the
  calibration tooling (`tools/geometry-calibration/` is not imported into production),
  the recorded D evidence JSON is not loaded at runtime, and no file, network, worker
  or heavy processing is involved. No new hash or identity is computed.
- Editing the shipped constant AFTER the binder module has loaded does not change what
  is governed (the edited constant is itself refused; `CA10c`). A process that mutates
  the shipped constant BEFORE the binder loads has changed the governed authority
  itself; that is outside what a caller-supplied object can do and is not defended
  (17.9).

### 17.5 What changed in the binding, the adapter and the legacy path

The minted binding gained three frozen fields: `catalog` (the governed snapshot, not
the caller's object), `resolutionRequest` (a frozen COPY of the original request) and
`authentication { catalogRule, resolutionRule }` (descriptive evidence strings,
`GOVERNED_V1_COMPLETE_STRUCTURAL_EQUALITY` and
`RESOLVER_RECOMPUTE_COMPLETE_SEMANTIC_EQUALITY`; neither is a version). The caller
mutating its own catalog or request afterwards cannot change what was proven (`CA8`).
The binding marker stays `rsp6g.catalogCandidateBinding.v1`.

Adapter. `catalogEvidence` is still `{ catalog, binding }`. The checks of CORR1
(trusted binding, binding proven for this slot's record, quantization, shape) are
unchanged and the check that was item 5 of section 16.2 is replaced: the `catalog`
supplied beside the binding must equal the binding's governed catalog over its
complete content (an identity fast path when it IS the snapshot, otherwise the same
structural equality); otherwise `INVALID_SLOT_INPUT` `CATALOG_RESOLUTION_MISMATCH` at
`catalogEvidence.catalog` (`CA6`). Version and evidence-digest equality is no longer
enough. The D statuses are selected from `binding.catalog` only, and only after the
trust, record, quantization, shape and final-identity checks, so a refused catalog
leaves no catalog evidence at all (`CA6c`). The evaluator is unchanged and the
disposition precedence (section 4.2) is unchanged. The slot invalid-input codes stay
the eight of section 16.2.

Legacy and the two kinds of "insufficient". `catalogEvidence === undefined` keeps its
CORR1 behaviour exactly (no catalog fact reaches the slot). An AUTHENTIC resolution
whose active numbers include an `INSUFFICIENT_EVIDENCE` entry still yields
`EVIDENCE_INSUFFICIENT` through the whole chain (`CA7`): calibration insufficiency is
not an authentication failure. An AUTHENTIC `NONE_WITH_EVIDENCE` resolution stays valid
(`CA7b`): it binds, authenticates and is assessed.

### 17.6 Versions and identity neutrality

`rsp6g.candidateDisposition.v1`, `rsp6g.dispositionRules.v2`,
`rsp6g.geometrySelectionIntent.v1`, `rsp6g.candidateSuggestion.v1` and
`rsp6g.catalogCandidateBinding.v1` are unchanged. There is no `candidateDisposition.v2`,
no `dispositionRules.v3` and no `catalogCandidateBinding.v2`, no new hash or identity
concept, no worker-protocol change, no `processing-ir` change and no dependency or
lockfile change. The evidence labels `rsp6ge.catalogChain.v1` and
`rsp6ge.dispositionEvidence.v1` are kept although the block gained the authentication
data; the E logical digest therefore changes by construction (disclosed, not hidden).

Authentication data (the rule strings, the governed snapshot, the request copy) enters
neither a recipe operation, nor `RecipeHash`, nor `ToolchainIdentity`, nor
`LogicalOutputIdentity`. Two independent proofs: the test `CA9`, and the evidence
comparison `identity_neutrality_ec2` (17.7): over every row of the real D chain the
recipe hash, toolchain identity, bound and candidate final `LogicalOutputIdentity`, policy
input identity and disposition are identical to those of the CORR1 evidence (which had no
authentication).

D is unchanged: 531 parameters (453 `CALIBRATED`, 29 `INSUFFICIENT_EVIDENCE`, 24
`NONE_WITH_EVIDENCE`, 25 `UNCHANGED_FROM_EXISTING_WITH_EVIDENCE`), projection digest
`50686582a9754478ff4542816b207cc0dbe5b7dca2e25bae767bbbb6c1628e50`, D logical digest
`03f8958cd290fb6ef4494a64a8e64496d80bbbff7e63c6e3211477edf8fdeb1e`;
`packages/geometry/src/geometry-policy-catalog.ts`, `geometry-policy-resolver.ts` and
`tools/geometry-calibration/rsp6g-d-calibrated-catalog-evidence.json` are byte-identical
to the baseline.

### 17.7 Authentication evidence

`tools/geometry-calibration/e-catalog-chain-corpus.ts` (label `rsp6ge.catalogChain.v1`,
part of the E evidence and of `E_LOGICAL_DIGEST`) gained the authentication block
(`catalogChain.authentication`). Every number in it is produced by the real binder, the
real resolver and the real worker; the expected outcomes are hand-written strings that
are compared with the observed ones.

Authentic side. The real D chain of section 16.6 (7 scenarios, 3 tiers each) is now
authenticated for every one of its 21 bindings: the governed catalog is the
shipped one (`shippedCatalogIsGoverned=true`, evidence digest `03f8958c...`, 531
parameters), every request equals the original one, every binding is trusted and every
dispatched row is bound exactly as in CORR1. The dispositions of the real D-chain table
are therefore unchanged: `EVIDENCE_INSUFFICIENT` 12, `NEEDS_HUMAN_REVIEW` 3, `RECOMMENDABLE` 1. Of the dispatched rows, 12 are
authentic rows that carry an `INSUFFICIENT_EVIDENCE` number and remain
`EVIDENCE_INSUFFICIENT` (`authenticInsufficientStayEvidenceInsufficient=true`), and
7 are authentic rows that carry a `NONE_WITH_EVIDENCE` number and remain valid
(`authenticNoneWithEvidenceStayValid=true`).

Control side: 22 controls (21 refusals and one accepted by contract), each with a
declared expected outcome and a declared path pattern, each guarding a named mutation where
one exists. "CORR1 recipe proof alone" says whether the CORR1 recipe proof, run on its own
over the forged input, would have accepted it.

| Control | The attempt | Declared and observed result | CORR1 recipe proof alone | Guards |
|---|---|---|---|---|
| AC-F01 | the Balanced tier's simplification targetError is changed in a copy of the authentic STATIC_PROP / DISTANT resolution (catalog version, status label, evidence digest, parameter ids and statuses copied); the D builder authors the matching recipe from the forged resolution | `CATALOG_RESOLUTION_AUTHENTICATION_FAILED` / `RESOLUTION_SEMANTIC_MISMATCH` at `resolution.tiers.Balanced.targetError` | accepts | M-EC2-2 |
| AC-F02 | a gate limit (LOST_SILHOUETTE_RATIO) is loosened so a damaging candidate would pass its own gate | `CATALOG_RESOLUTION_AUTHENTICATION_FAILED` / `RESOLUTION_SEMANTIC_MISMATCH` at `resolution.tiers.Balanced.gateConstraints.LOST_SILHOUETTE_RATIO.limit` | accepts | M-EC2-2 |
| AC-F03 | the DISTANT raster size the Reference View Rig renders at is changed | `CATALOG_RESOLUTION_AUTHENTICATION_FAILED` / `RESOLUTION_SEMANTIC_MISMATCH` at `resolution.rasterPolicy.distant.height` | accepts | M-EC2-2 |
| AC-F04 | the thin-part policy distance (thinRegionMaxDistancePixels) is changed in a copy of the authentic resolution; the matching recipe is authored from it | `CATALOG_RESOLUTION_AUTHENTICATION_FAILED` / `RESOLUTION_SEMANTIC_MISMATCH` at `resolution.thinPartPolicy.thinRegionMaxDistancePixels` | accepts | M-EC2-2 |
| AC-F05 | the simplification border protection flag is flipped | `CATALOG_RESOLUTION_AUTHENTICATION_FAILED` / `RESOLUTION_SEMANTIC_MISMATCH` at `resolution.simplification.protectPrimitiveBorders` | accepts | M-EC2-2 |
| AC-F06 | the value of one emitted CALIBRATED number is changed (its status and parameter id untouched) | `CATALOG_RESOLUTION_AUTHENTICATION_FAILED` / `RESOLUTION_SEMANTIC_MISMATCH` at `resolution.numbers[2].value` | accepts | M-EC2-2 |
| AC-F07 | a value of the Aggressive tier is changed while the Balanced tier is bound: the WHOLE resolution is authenticated, never only the bound tier's slice | `CATALOG_RESOLUTION_AUTHENTICATION_FAILED` / `RESOLUTION_SEMANTIC_MISMATCH` at `resolution.tiers.Aggressive.targetError` | accepts | M-EC2-2 |
| AC-F08 | the resolution claims another catalog evidence digest (a copied digest authenticates nothing, and a changed one is no authority either) | `CATALOG_RESOLUTION_AUTHENTICATION_FAILED` / `RESOLUTION_SEMANTIC_MISMATCH` at `resolution.catalogEvidenceDigest` | accepts | M-EC2-2 |
| AC-F09 | an INSUFFICIENT_EVIDENCE number of the CLOSE_VIEW resolution is relabelled CALIBRATED: the damaging forgery (the candidate would stop being EVIDENCE_INSUFFICIENT) | `CATALOG_RESOLUTION_AUTHENTICATION_FAILED` / `RESOLUTION_SEMANTIC_MISMATCH` at `resolution.numbers[0].status` | accepts | M-EC2-2 |
| AC-F10 | the same lifted status AND every note that records the insufficiency deleted (a forger who hides the limitation too) | `CATALOG_RESOLUTION_AUTHENTICATION_FAILED` / `RESOLUTION_SEMANTIC_MISMATCH` at `resolution.notes.length` | accepts | M-EC2-2 |
| AC-C01 | a copy of the shipped catalog (version, status label and evidence digest copied) with ONE gate limit changed; the resolver is run over it for the same original request and the D builder authors the matching recipe, so the resolution is consistent with the forged catalog | `CATALOG_RESOLUTION_AUTHENTICATION_FAILED` / `UNTRUSTED_CATALOG` at `catalog.families[5].entries[6].value` | accepts | M-EC2-1 |
| AC-C02 | a copy of the shipped catalog with an INSUFFICIENT_EVIDENCE entry relabelled CALIBRATED: a candidate must never become RECOMMENDABLE by editing the catalog it is judged against | `CATALOG_RESOLUTION_AUTHENTICATION_FAILED` / `UNTRUSTED_CATALOG` at `catalog.families[0].entries[0].status` | accepts | M-EC2-1 |
| AC-C03 | the AUTHENTIC resolution and recipe offered beside a copy of the shipped catalog with one entry removed from a family (identity copied): the COMPLETE content is compared, so a removed entry is refused | `CATALOG_RESOLUTION_AUTHENTICATION_FAILED` / `UNTRUSTED_CATALOG` at `catalog.families[38].entries.length` | n/a | M-EC2-1 |
| AC-C04 | the AUTHENTIC resolution and recipe offered beside a forged catalog (one gate limit changed, identity copied): the catalog is refused before the authentic resolution is even considered | `CATALOG_RESOLUTION_AUTHENTICATION_FAILED` / `UNTRUSTED_CATALOG` at `catalog.families[5].entries[6].value` | n/a | M-EC2-1 |
| AC-R01 | the original request's prepared triangle count is not the DF-1 record's prepared basis count (authentic resolution, record and recipe) | `CATALOG_RESOLUTION_AUTHENTICATION_FAILED` / `RESOLUTION_REQUEST_MISMATCH` at `resolutionRequest.preparedTriangleCount` | n/a | M-EC2-4 |
| AC-R02 | the original request names another asset role than the resolution | `CATALOG_RESOLUTION_AUTHENTICATION_FAILED` / `RESOLUTION_REQUEST_MISMATCH` at `resolutionRequest.role` | n/a | M-EC2-4 |
| AC-R03 | the STATIC_PROP / DISTANT resolution is offered with the original request of the STATIC_PROP / CLOSE_VIEW resolution (a request that produced a different resolution) | `CATALOG_RESOLUTION_AUTHENTICATION_FAILED` / `RESOLUTION_REQUEST_MISMATCH` at `resolutionRequest.relevance` | n/a | M-EC2-4 |
| AC-R04 | the original request names another precision level than the resolution | `CATALOG_RESOLUTION_AUTHENTICATION_FAILED` / `RESOLUTION_REQUEST_MISMATCH` at `resolutionRequest.precisionLevel` | n/a | M-EC2-4 |
| AC-R05 | the original request says NORMAL is absent from the prepared primitive, which the governed resolver turns into a different resolution (attribute presence is authenticated through its effect on the resolution) | `CATALOG_RESOLUTION_AUTHENTICATION_FAILED` / `RESOLUTION_SEMANTIC_MISMATCH` at `resolution.numbers.length` | n/a | M-EC2-3 |
| AC-R06 | no original request: it is never reconstructed from the resolution's outputs and never treated as 'no authentication needed' | `CATALOG_RESOLUTION_AUTHENTICATION_FAILED` / `RESOLUTION_REFUSED` at `resolutionRequest` | n/a | M-EC2-3 |
| AC-R07 | an original request whose prepared bounds are inverted: the governed resolver refuses it, so no resolution is fabricated and nothing is bound | `CATALOG_RESOLUTION_AUTHENTICATION_FAILED` / `RESOLUTION_REFUSED` at `resolutionRequest` | n/a | M-EC2-3 |
| AC-A01 | a deep clone of the shipped catalog is the governed catalog by CONTENT (complete structural equality; object identity is not the rule): it is accepted, and the binding holds the governed snapshot, not the clone | `BOUND` (the binding holds the governed snapshot, not the clone) | n/a | - |

All 21 refusal controls are refused at authentication and none mints a binding
(`refusalControlsThatMintedABinding=0`); 12 of them (all ten forged resolutions
and the two forged catalogs that carry a recomputed resolution) would have been accepted by
CORR1's recipe proof alone (`corr1AloneAcceptedForgeries=12`), which is the
demonstration of the blocker. The one accepted-by-contract control (`AC-A01`) is the exact
structural clone of the governed catalog.

The evidence invariants gained `catalogAuthenticationEveryRowAuthentic`,
`catalogAuthenticationAllForgedRefused`, `catalogAuthenticationCorr1GapDemonstrated`,
`catalogAuthenticationGovernedCatalog`, `catalogAuthenticationInsufficiencyPreserved` and
`catalogAuthenticationNoneWithEvidenceValid`; a failing one is exit 8 (the exit code
contract is unchanged). `E_LOGICAL_DIGEST` therefore changed from the CORR1 value by
construction; the corpus part is unchanged (60 corpus `RECOMMENDABLE` slots, 183 slots
over 61 ladders). The CORR2 digests are in section 17.10.

Identity neutrality, measured: `identity_neutrality_ec2` (in the review bundle) compares
the CORR1 and the CORR2 real D chain row by row (224 field values over 16 rows) and finds
0 differences (`AUTHENTICATION_IDENTITY_NEUTRAL=true`).

### 17.8 Mutation checks M-EC2-1 .. M-EC2-8, and the re-run of M-E / M-EC

The same scratch runner (`mut_ec2.cjs`, in the review bundle: `mut_ec1.js` extended with
the authentication mutations and the CORR2 form of M-EC7) applied single mutations to
the CORR2 production sources. The baseline before and after the sweep is green (geometry
52/52, intake 200/200, tools 15/15).

New mutations (M-EC2-7 and M-EC2-8 are additional to the ones the correction mandated):

| Mutation | What was broken | Caught by | Failing tests (geometry / intake / tools) |
|---|---|---|---|
| M-EC2-1 | the supplied catalog is no longer required to be the governed catalog, and the resolver is run over the SUPPLIED catalog -- a forged catalog with a resolution recomputed from it (and the matching recipe) authenticates | intake, tools | - / 6 / 2 |
| M-EC2-2 | the supplied resolution is no longer compared with the resolver's resolution at all -- any resolution (a forged one with the real catalog identity) that a matching recipe was authored from is accepted | intake, tools | - / 9 / 2 |
| M-EC2-3 | the resolution comparison is a handpicked IDENTITY subset (catalog version, evidence digest, status label, parameter ids and statuses) instead of the complete resolution -- the exact forgery CORR1 could not see | intake, tools | - / 8 / 2 |
| M-EC2-4 | the original request is no longer cross-checked with the resolution (role / relevance / precision level) and with the DF-1 record's prepared triangle count | intake, tools | - / 4 / 2 |
| M-EC2-5 | the adapter no longer requires the catalog beside the binding to equal the binding's governed catalog AND reads the D statuses from the SUPPLIED catalog -- a forged catalog that lifts an INSUFFICIENT_EVIDENCE status decides the disposition | intake | - / 3 / 0 |
| M-EC2-6 | the minted binding holds the CALLER's catalog and request objects instead of the module's frozen governed snapshot and a frozen copy of the request (later mutation by the caller changes what was 'proven') | intake | - / 3 / 0 |
| M-EC2-7 | authentication is no longer total -- an unreadable authentication input (a throwing accessor, a hostile value) propagates an exception instead of being refused | intake | - / 2 / 0 |
| M-EC2-8 | the catalog-authentication rule marker enters the RecipeHash input of the LogicalOutputIdentity (authentication data would become identity material) | intake | - / 1 / 0 |

M-E1 .. M-E10 and M-EC1 .. M-EC8 were re-run on the CORR2 bytes in the same sweep. M-EC7
is now the CORR2 form (the adapter no longer checks that the catalog beside the binding
is the catalog the binding authenticated), which replaces the CORR1 definition of
section 16.7 (version and evidence-digest equality only). All are caught:

| Mutation | What was broken | Caught by | Failing tests (geometry / intake / tools) |
|---|---|---|---|
| M-E1 | an empty (or partially covering) preservation gate no longer blocks RECOMMENDABLE | geometry, intake, tools | 2 / 2 / 4 |
| M-E2 | missing evidence (no preservation evaluation / unmeasured required kind) is read as 'no damage' and stays RECOMMENDABLE | geometry, intake, tools | 3 / 4 / 4 |
| M-E3 | a PROCESS_REDUCED_EVIDENCE admission no longer limits the slot (a passing reduced-evidence candidate becomes RECOMMENDABLE) | geometry, intake, tools | 2 / 2 / 4 |
| M-E4 | position-quantization scale risk is ignored (no review is ever required for missing / non-unit scale evidence) | geometry, intake, tools | 2 / 2 / 4 |
| M-E5 | an EXACT_TIER intent that is not RECOMMENDABLE silently falls back to another RECOMMENDABLE tier | geometry, intake, tools | 2 / 3 / 3 |
| M-E6 | the suggestion treats every candidate-bearing slot as comparable (not only RECOMMENDABLE ones), so PREFER_ECONOMY can pick an unsafe lowest-triangle candidate | geometry, intake, tools | 3 / 5 / 5 |
| M-E7 | the candidate-suggestion vocabulary enters the RecipeHash input of the LogicalOutputIdentity | intake | - / 2 / 0 |
| M-E8 | a GENERATED precision-only candidate is labeled NO_REDUCTION_NEEDED (NO_TRANSFORM_RESOLVED) instead of being evaluated as a candidate | intake, tools | - / 8 / 4 |
| M-E9 | SIMPLIFIER_EMPTY_RESULT (the simplifier ran and produced nothing) is labeled NO_REDUCTION_NEEDED instead of CANDIDATE_ABSENT | intake | - / 2 / 0 |
| M-E10 | the reason-code order depends on the order the input facts are processed (not the canonical order) | geometry, intake, tools | 2 / 2 / 4 |
| M-EC1 | the final-candidate-identity proof is dropped -- a candidate whose LogicalOutputIdentity is not the one the bound recipe implies may still read the bound D statuses | intake, tools | - / 2 / 2 |
| M-EC2 | the minted-binding trust check is dropped -- any structurally valid binding copy (spread / JSON / structured clone / hand-built literal) is trusted | intake, tools | - / 4 / 2 |
| M-EC3 | the binder no longer compares the recipe's validation half (raster size per view, thin-part policy, full-coverage gate policy) with the resolution | intake | - / 5 / 0 |
| M-EC4 | the adapter no longer requires the binding to have been proven for THIS slot's DF-1 record (a binding of another record / tier / basis is accepted) | intake, tools | - / 5 / 1 |
| M-EC5 | the binder's exact-equality comparison of the simplification target error and of the Stage-40 position policy is dropped | intake | - / 4 / 0 |
| M-EC6 | the DF-1 policy input identity is no longer a Layer-2 homogeneity key -- slots resolved with different DF-1 policies are compared | geometry, intake, tools | 2 / 1 / 3 |
| M-EC7 (CORR2 form) | the adapter no longer checks that the catalog supplied beside the binding is the catalog the binding authenticated (the CORR1 version / digest comparison was replaced by complete structural equality) | intake | - / 4 / 0 |
| M-EC8 | the evidence-only binding marker enters the RecipeHash input of the LogicalOutputIdentity | intake | - / 1 / 0 |

All 26 restores are byte-exact (SHA-256 equality is checked by the runner) and the
mutated `dist` rebuilt in every case.

Which layer catches what, stated plainly. For the new mutations: M-EC2-1, M-EC2-2, M-EC2-3, M-EC2-4: intake, tools; M-EC2-5, M-EC2-6, M-EC2-7, M-EC2-8: intake. The authentication refusals are visible to the intake tests (the new `CA*` file and the adjusted `CB*` / `AC*` / `EI*` tests) and, where the mutation changes what the real chain does, also to the evidence harness through its authentication block (the forged-input controls `AC-F*`, `AC-C*`, `AC-R*` and the chain-wide invariants); a mutation listed as intake-only is guarded by the intake tests alone and the harness's own control for it is declared accordingly (`guards` column of 17.7). The same holds for the re-run mutations: M-E7, M-E9, M-EC3, M-EC5, M-EC7 and M-EC8 are caught by the intake suites alone (the evidence harness reaches intake only through the built package and does not exercise those edits). A finding of the first sweep, kept as evidence: M-EC2-1, M-EC2-2 and M-EC2-7 did not compile as first written (the edit left a `string | undefined` where a `string` is required), so their evidence-harness column ran against the unmutated build and read 0; the runner flagged this itself (`MUTATION_PROBLEMS=EC2_1,EC2_2,EC2_7`), the three definitions were corrected so the type narrowing survives, and the three were re-run: all compile, all caught, all restored byte-exactly. The first-run records are in `evidence/mutation_checks/run1_nocompile_first_results/`.

### 17.9 Honest limits of the correction

- The governed snapshot is taken at binder module load. A process that mutates the
  shipped `GEOMETRY_POLICY_CATALOG_V1` before the binder module loads has changed the
  authority itself; this is not defended (a later edit is, `CA10c`).
- An exact structural clone of the governed catalog is accepted by contract: the catalog
  is trusted by content, not by object identity. One entry of difference, a changed grid
  or fixture set, a missing entry, or a copied version / label / digest with a changed
  entry are refused.
- The attribute presence of the original request is authenticated only through its effect on the authentic resolution (the NORMAL and TEXCOORD policies; `CA5b`). The existing DF-1 basis carries the prepared triangle count, which IS checked, but no prepared bounds. CORR3 REPLACED the CORR2 text of this limit (which said that for a `NONE` position policy any bounds are accepted, pinned by `CA5c`): resolver authentication alone may not distinguish bounds that produce the same policy result (a `NONE` position policy is the case, and `CA5c` still asserts that those bounds authenticate), but binding still requires the recipe's Reference View Rig to equal the canonical rig regenerated from the authenticated prepared bounds (section 18). No separate prepared-bounds evidence object exists in the current types and none was invented.
- The pure D resolver is the authority and is trusted as such: it is frozen RSP-6G-D
  code and is not re-verified here.
- The binder proves WHERE a resolution came from for the supplied request. It does not
  prove that the request describes the real asset beyond the role, relevance and
  triangle-count consistency checks above.
- Authentication proves provenance, not D number quality. It says nothing about whether a
  calibrated number is a good number; that remains the D evidence's business.
- Beside the single binder, three pure, non-minting helpers are exported from the package
  index: `authenticateGeometryPolicyResolution`,
  `findGovernedGeometryPolicyCatalogMismatch` and
  `findGeometryCatalogBindingCatalogMismatch`. None mints, none returns a binding and
  `CA10b` pins the public surface (the CORR1 recipe proof is deliberately not exported
  from the index).
- The evidence and evidence-chain labels are kept although the block changed shape, so
  digests of the CORR1 evidence and of the CORR2 evidence are not comparable under the
  same label.
- M-EC2-7 and M-EC2-8 are additional mutations beyond the six the correction mandated.
- The mutation runner is a scratch tool outside the repository (it is in the review
  bundle). The mutation results are evidence for this review, not a repeatable
  repository test.
- Validated natively on one Windows host (Node 24); no other platform was exercised.

### 17.10 Evidence, tests and validation (final bytes)

| Item | Result |
|---|---|
| E CORR2 logical digest, standard | `3b8e9613ff38a061aee89c3b4e84a65fe7ee0c37f075e587bcd91ec33d50ea44` (run twice: EQUAL) |
| E CORR2 logical digest, smoke | `9bcfc942760c94f2f6bbfe52dcd8d19d792013f987c27630e0f5094371d795bb` (run twice: EQUAL) |
| authentication | 21 authenticated bindings (every row of the real D chain); 22 controls, all matching their declaration; 21 refused at authentication, 0 minted a binding; 12 accepted by the CORR1 recipe proof alone; 12 authentic `INSUFFICIENT_EVIDENCE` rows stay `EVIDENCE_INSUFFICIENT`; 7 authentic `NONE_WITH_EVIDENCE` rows stay valid; the real D-chain dispositions are unchanged (`EVIDENCE_INSUFFICIENT` 12, `NEEDS_HUMAN_REVIEW` 3, `RECOMMENDABLE` 1) |
| historical A / B / C | A v3 `e224a75b...` unchanged, B v3 `5daff1e9...` unchanged, C smoke and C standard differ ONLY in `provenance.dispositionRulesVersion` (`v1` to `v2`), as in CORR1 |
| D immutability | `geometry-policy-catalog.ts`, `geometry-policy-resolver.ts` and `rsp6g-d-calibrated-catalog-evidence.json` byte-identical to `HEAD`; 531 parameters, projection digest `50686582...`, D logical digest `03f8958c...` |
| identity neutrality | `AUTHENTICATION_IDENTITY_NEUTRAL=true`: 224 field values over 16 rows compared against the CORR1 evidence, 0 differences |
| new CORR2 tests | 28 (authentication 26, evidence harness +1, canonical wiring +1) |
| focused counts | geometry disposition 29, geometry suggestion 23, policy mechanics 18, intake binding 30, intake authentication 26, intake adapter 49, intake ladder 12, intake integration 18, evidence harness 15, scope guards 8 and 8, wiring guard 98 |
| root validation | `corepack pnpm run validate` exit 0: 2669 root tests, 2669 pass, 0 fail (CORR1 2641, first implementation 2605, durable baseline 2459); verify:frozen, verify:dependency-baseline, build, typecheck, lint, tools build and the renderer build pass |

### 17.11 Scope and non-claims

Changed relative to CORR1 (the CORR2 delta, also in the review bundle): the binder
(`geometry-candidate-catalog-binding.ts`: the authentication, the governed snapshot, the
guarded entry point, the binding's three new fields), the adapter (the catalog equality
and the status read from the binding), the package index (the three pure helpers), the
chain fixture (the explicit resolution request and the forged-input builders), the new
authentication test file, the binding, adapter and integration tests, the evidence
harness (`e-catalog-chain-corpus.ts` authentication block, the evidence module, the CLI
lines and the harness test), the test wiring and this document. Unchanged by
construction and verified: `governance/frozen/**`, `pnpm-lock.yaml`,
`packages/processing-ir/**`, `packages/project-domain/**`,
`packages/workspace-storage/**`, `packages/preview-babylon/**`, `packages/export/**`,
`apps/desktop/**`, `AGENTS.md`, `PROJECT-STATE.md`, the D catalog source, the D resolver
source and the recorded D evidence. `RSP-6G-E_CORR1_REVIEW_BUNDLE.zip` and
`RSP-6G-E_REVIEW_BUNDLE.zip` were only read.

RSP-6G-F owns the final geometry evidence, the owner review and the closure work.
Adoption, persistence and UI belong neither to E nor to F. This correction makes no
closure claim: RSP-6G-E is NOT closed, RSP-6G is NOT closed, RSP-6 is NOT closed,
RSP-6G-F is NOT implemented and RSP-7 is NOT authorized. Nothing is staged, committed
or pushed, and `AGENTS.md` and `PROJECT-STATE.md` are unchanged. The next step is the
independent review of `RSP-6G-E_CORR2_REVIEW_BUNDLE.zip` (untracked, at the repository
root).

## 18. CORR3: the Reference View Rig is bound to the authenticated prepared bounds

This section records the third narrow correction of RSP-6G-E, made after the independent
review of `RSP-6G-E_CORR2_REVIEW_BUNDLE.zip`. It changes the single binder
(`geometry-candidate-catalog-binding.ts`), its test-support fixture, the tests, the E
evidence harness and this document. It changes no D number, no resolver arithmetic, no rig
algorithm, no calibrated recipe builder, no identity and no version.

### 18.1 The reviewed defect

CORR2 authenticated the D authority: the supplied catalog is the governed catalog and the
supplied resolution is the one the pure D resolver produces for the explicit original
request. CORR1 then proved the recipe against that resolution. But for the recipe's
**reference views** the binder proved only two things: the COUNT of views and every
view's raster width and height. It did not prove any view's `viewId` or any of the 16
elements of its `clipFromPreparedPosition`. A recipe that carried arbitrary matrices (or
other view ids) therefore bound successfully and borrowed a governed D calibration
standing. CORR2's own test `CA5c` even pinned the consequence for a `NONE` position policy:
bounds that do not change the governed resolution were accepted, whatever the recipe's
rig said.

### 18.2 Why the matrices are preservation evidence

The reference matrices are not decoration. They are the cameras the preservation gates
measure through: silhouette, coverage and thin-part losses are all measured in those
views, against those clip matrices. A recipe whose matrices are arbitrary measures
something else than what the D calibration was calibrated for, so a `RECOMMENDABLE` for
it would not mean what the D evidence says. The matrices are also a pure function of the
prepared bounds (the rig frames the bounds), the resolution's raster policy, relevance
and role. So the correct statement is not "the matrices look plausible" but "they are the
canonical rig of the authenticated bounds".

### 18.3 The authenticated bounds source, and the new arrow

The only bounds the binder can trust are the ones it already authenticated: the
`preparedBounds` of the explicit original `GeometryPolicyResolutionRequest` (the request
whose resolver output equals the supplied resolution, section 17.3). The existing DF-1
basis carries the prepared triangle count but no bounds, and no separate prepared-bounds
evidence object exists in the current types; none was invented. The new arrow is

```text
authenticated resolutionRequest.preparedBounds  ->  canonical rig (the EXISTING buildGeometryReferenceRig)  ->  compare with the recipe's referenceViews
```

The proof function `proveGeometryCandidateRecipeAgainstResolution` (module-internal, not
exported from the package index) gained one input, `preparedBounds`, and the binder passes
`authentication.resolutionRequest.preparedBounds`: the frozen request copy the binder
authenticated, never the caller's original object and never anything read from the recipe.
There is still exactly one public binder entry point; no second path and no
separately carried "authenticated" flag exist.

### 18.4 Canonical regeneration and the proof-only raster budget

`findCanonicalReferenceRigMismatch` calls `buildGeometryReferenceRig` with exactly the
inputs the calibrated recipe builder feeds it: the authenticated bounds and the authentic
resolution's `rasterPolicy`, `relevance` and `role`. No matrix, framing or rounding logic
is duplicated: the rig algorithm is the existing, frozen one.

The rig builder takes a raster budget, which is a resource gate (view count, width,
height, total pixels; a value strictly greater than the budget is refused). The binder
supplies a **proof-only, deterministic** budget: the rig's own view count and the
calibrated raster size for the resolution's relevance
(`maxTotalRasterPixels = viewCount x width x height`). It can therefore never refuse a
legitimate rig and never relaxes anything, it carries no product number, and it is not
recipe, toolchain, identity or candidate material (the catalog's real budget, which the
calibrated builder uses, produces the identical rig, which test CA11 test 3 and the evidence
block verify). If the rig still cannot be built there is no canonical rig to compare
against: that is a **fail-closed refusal** (`RECIPE_FIELD_MISMATCH` at the reference
views), never a fallback and never `EVIDENCE_INSUFFICIENT`, and no new top-level code or
disposition was introduced. Through the public binder this branch is a defence in depth:
the governed resolver refuses degenerate or non-finite bounds first (`RESOLUTION_REFUSED`,
CA11 test 4); the branch itself is tested through the proof function directly.

### 18.5 Full view equality

Every view of the recipe is compared, in canonical order, with the regenerated one by the
binder's existing complete structural comparison (`findDataMismatch`): `viewId`, matrix
length, each of the 16 matrix elements, `rasterWidth`, `rasterHeight`, and the number of
views. The rules are exactness rules, not tolerances:

- no epsilon: a one-ulp difference of one matrix element is a mismatch (CA11 test 1);
- array order matters (the canonical order is part of the rig): two views exchanged, or the
  order reversed, are mismatches;
- object key order is irrelevant (the comparison walks the keys in sorted order, so inside
  a view the first reported difference is a matrix element before a `viewId`);
- numbers are compared with `Object.is`, so `-0` and `+0` are different values;
- the existing count and raster-size checks run first and are preserved
  (`referenceViews.length`, `referenceViews[i].rasterWidth`, `...rasterHeight`).

The existing strict recipe parsers still refuse a malformed shape (a matrix of 15 or 17
elements, an extra view) with `RECIPE_PARSE_REFUSED` before the proof is reached; they
accept every shape-valid but non-canonical recipe (a changed element, a renamed or swapped
view id, a reordered list, a missing view), which is exactly why the binder is the guard.
Nothing the proof reads is mutated or normalized: the request, the bounds, the resolution
and the recipe keep their digests (CA11 test 5).

### 18.6 The position-NONE case (CA5c changed meaning)

Under a `NONE` position policy the governed resolver may give the same resolution for
different prepared bounds, because the bounds feed only the position step. CORR2's `CA5c`
therefore (correctly, for authentication alone) pinned that any bounds authenticate for
such a context. That was the limit that let a recipe's rig float free of the bounds.
CORR3 keeps that resolver behaviour untouched (resolver authentication is not weakened:
those bounds still authenticate, and `CA5c` still asserts it), and adds the missing half:
the recipe's rig is ALWAYS bounds-dependent, so the position policy does not exempt the
proof. The rewritten `CA5c` and CA11 test 2 assert both facts for two other bounds (bigger and
shifted) and every tier: resolver authentication accepts, the recipe authored for the
ORIGINAL bounds is refused beside the OTHER bounds, the recipe authored (by the real D
builder) for the OTHER bounds binds beside a request carrying exactly those bounds, and
the symmetric mistake (the other bounds' rig beside the original request) is refused.

### 18.7 What did not change

| Item | Status |
|---|---|
| `geometry-policy-resolver.ts`, the D catalog and `rsp6g-d-calibrated-catalog-evidence.json` | byte-identical to `HEAD`; 531 parameters, projection digest `50686582...`, D logical digest `03f8958c...` |
| `geometry-reference-rig.ts` (the rig algorithm) and `geometry-calibrated-recipe-builder.ts` | byte-identical to `HEAD`; the real D recipe equals the canonical rig (every real-chain recipe, section 18.9) |
| catalog authentication, resolution authentication | unchanged and still run first; the legacy `catalogEvidence === undefined` path, the CORR1 final-identity binding and the Layer-2 `policyInputIdentity` key are unchanged |
| candidate disposition, recommendation, `dispositionRulesVersion` | unchanged (`rsp6g.candidateDisposition.v1`, `rsp6g.dispositionRules.v2`, `rsp6g.geometrySelectionIntent.v1`, `rsp6g.candidateSuggestion.v1`, `rsp6g.catalogCandidateBinding.v1`) |
| `RecipeHash`, `ToolchainIdentity`, `LogicalOutputIdentity`, candidate bytes | no format change, no new identity or hash family; rig verification data enters none of them (section 18.9) |
| new top-level invalid code, new disposition, new dependency | none (the rig mismatch reuses `RECIPE_FIELD_MISMATCH`) |

### 18.8 The final trust chain

```text
governed D catalog (module-load deep-frozen snapshot)
  -> explicit ORIGINAL GeometryPolicyResolutionRequest
  -> pure resolveGeometryPolicy  ->  complete semantic resolution equality   (CORR2: authentic D resolution)
  -> CORR1 recipe proof against the resolution:
        record, parsed tier intent, targets, gates, thin-part policy, raster size per view,
        CORR3: canonical Reference View Rig of the AUTHENTICATED prepared bounds == the recipe's reference views,
        position / NORMAL / TEXCOORD policy, Stage-40 presence
  -> mint (deep-frozen, branded, module-private WeakSet)
  -> adapter: the candidate's own final LogicalOutputIdentity equals the bound one (CORR1)
  -> only then may a D status reach the evaluator
```

### 18.9 Tests and evidence

New tests (6: five in the authentication file as `CA11`, one in the evidence harness as `ET15`);
`CA5c` was rewritten and the proof calls of `CA8d` and `CB4e` pass the bounds the recipe
was authored from. The five new `CA11` tests carry the three names the correction required:

1. `CORR3: a recipe with a non-canonical reference-view matrix cannot borrow governed D calibration authority`: 15 tampers (viewId swapped and renamed; one matrix element changed, a zero element nudged, a sign flipped, two elements swapped, the matrix replaced by the identity; views exchanged and reversed; matrix of 17 and of 15 elements; a view missing and an extra view; raster width and height) over three tier shapes (a simplification tier under `NONE` position, one under `QUANTIZE` position, a precision-only tier). Where the existing strict parser accepts the tampered recipe the binder (and the recipe proof alone) refuses at the first differing field and no trusted binding exists; where the parser refuses first, nothing binds either way;
2. `CORR3: position NONE does not allow prepared-bounds provenance to bypass canonical reference-rig binding` (section 18.6);
3. `CORR3: the canonical rig regenerated from the authenticated prepared bounds binds successfully` (every real D recipe of every tier shape; a structured clone, a key-order-reversed copy and a JSON round trip of the canonical views bind; the proof-only budget gives the same rig as the catalog's real budget; determinism);
4. the fail-closed test (unbuildable bounds: a point, a NaN coordinate, an overflowing extent, missing bounds, a non-object: never a throw, `RECIPE_FIELD_MISMATCH` at the reference views; through the public binder the resolver refuses these first);
5. the immutability and identity-neutrality test (request, bounds, resolution, record, recipe, source and candidate bytes keep their digests; the rig proof and its budget are in no recipe operation, `RecipeHash`, `ToolchainIdentity`, `LogicalOutputIdentity` or binding field).

Evidence (E, standard corpus; `catalogChain.canonicalRig`, part of `E_LOGICAL_DIGEST`):

- real-chain recipes: 21; every one equals an INDEPENDENT regeneration (the harness's own call of the rig builder over the chain's original request bounds, with the catalog's real raster budget, compared with its own key-sorted text comparison, not the binder's code): 21 of 21; both tier shapes are present and every one carries a minted binding;
- hand-declared controls: 19 (accepted 3, all bound; refusal 16: 13 refused by the binder's canonical-rig proof, 3 refused by the existing strict parser because their shape is malformed); 0 refusal controls minted a binding; the wrong-bounds controls that resolver authentication alone accepts: 2;
- the nine flags the correction asked for, each true only when at least one control carries it and every control carrying it matched its hand-written expectation:

| Flag | Value |
|---|---|
| `canonicalRigPositivePass` | true |
| `matrixTamperRefused` | true |
| `viewIdTamperRefused` | true |
| `viewOrderTamperRefused` | true |
| `wrongBoundsPositionNoneRefused` | true |
| `correctBoundsPositionNonePass` | true |
| `rasterTamperRefused` | true |
| `extraViewRefused` | true |
| `missingViewRefused` | true |

| Control | The attempt | Declared and observed result | Guards |
|---|---|---|---|
| CR-P01 | the real D builder's untouched STATIC_PROP / DISTANT sphere Balanced recipe: its rig IS the canonical rig regenerated from the authenticated prepared bounds | `BOUND` | M-EC3-1 |
| CR-P02 | the real D builder's untouched STATIC_PROP / DISTANT bent-quad Conservative precision-only recipe binds | `BOUND` | M-EC3-1 |
| CR-P03 | a NONE position policy and OTHER bounds: the recipe is authored (by the real D builder) for those bounds and the request carries exactly those bounds, so the recipe's rig equals the canonical rig of the authenticated bounds | `BOUND` | M-EC3-4 |
| CR-N01 | a NONE position policy: the governed resolver gives the SAME resolution for other bounds, so resolver authentication alone accepts the request; the recipe still carries the rig of the ORIGINAL bounds, which is not the canonical rig of the authenticated bounds | `RECIPE_FIELD_MISMATCH` at `recipe.simplification.preservation.validation.referenceViews[0].clipFromPreparedPosition[2]` | M-EC3-4 |
| CR-N02 | the symmetric mistake: the recipe carries the rig of OTHER bounds while the authenticated request carries the original bounds | `RECIPE_FIELD_MISMATCH` at `recipe.simplification.preservation.validation.referenceViews[0].clipFromPreparedPosition[2]` | M-EC3-4 |
| CR-N03 | ONE non-zero element of view 4 changes by one representable step (the recipe stays shape-valid: the strict parser accepts it) | `RECIPE_FIELD_MISMATCH` at `recipe.simplification.preservation.validation.referenceViews[4].clipFromPreparedPosition[0]` | M-EC3-1, M-EC3-2 |
| CR-N04 | the same single-element change inside the precision-only anchor's validation | `RECIPE_FIELD_MISMATCH` at `recipe.preservation.validation.referenceViews[4].clipFromPreparedPosition[0]` | M-EC3-1, M-EC3-2 |
| CR-N05 | the whole matrix of view 0 is replaced by the identity: the arbitrary-matrix recipe the review described | `RECIPE_FIELD_MISMATCH` at `recipe.simplification.preservation.validation.referenceViews[0].clipFromPreparedPosition[0]` | M-EC3-2 |
| CR-N06 | ONE non-zero element of the LAST view is negated (precision-only tier) | `RECIPE_FIELD_MISMATCH` at `recipe.preservation.validation.referenceViews[9].clipFromPreparedPosition[0]` | M-EC3-2 |
| CR-N07 | the matrix of view 6 carries 17 elements: a malformed SHAPE, refused by the EXISTING strict recipe parser before the binder's proof is reached (nothing binds either way) | `RECIPE_PARSE_REFUSED` at `recipe` | - |
| CR-N08 | the matrix of view 7 carries 15 elements (malformed shape, refused by the existing strict parser) | `RECIPE_PARSE_REFUSED` at `recipe` | - |
| CR-N09 | the ids of view 0 and view 1 are exchanged, matrices untouched (shape-valid: the strict parser accepts it) | `RECIPE_FIELD_MISMATCH` at `recipe.simplification.preservation.validation.referenceViews[0].viewId` | M-EC3-3 |
| CR-N10 | view 3 carries an id the canonical rig never produces | `RECIPE_FIELD_MISMATCH` at `recipe.preservation.validation.referenceViews[3].viewId` | M-EC3-3 |
| CR-N11 | view 0 and view 1 (whole objects, each internally canonical) are exchanged: the canonical ORDER is part of the rig | `RECIPE_FIELD_MISMATCH` at `recipe.simplification.preservation.validation.referenceViews[0].clipFromPreparedPosition[2]` | M-EC3-5 |
| CR-N12 | the canonical order reversed (precision-only tier) | `RECIPE_FIELD_MISMATCH` at `recipe.preservation.validation.referenceViews[0].clipFromPreparedPosition[0]` | M-EC3-5 |
| CR-N13 | the raster WIDTH of view 2 differs from the resolution's raster policy | `RECIPE_FIELD_MISMATCH` at `recipe.simplification.preservation.validation.referenceViews[2].rasterWidth` | - |
| CR-N14 | the raster HEIGHT of view 8 differs from the resolution's raster policy (precision-only tier) | `RECIPE_FIELD_MISMATCH` at `recipe.preservation.validation.referenceViews[8].rasterHeight` | - |
| CR-N15 | one view more than GEOMETRY_REFERENCE_RIG_VIEW_COUNT (refused by the existing strict parser, which pins the count; nothing binds either way) | `RECIPE_PARSE_REFUSED` at `recipe` | - |
| CR-N16 | the last view is missing: the strict parser accepts a shorter list, so the binder's count check is the guard | `RECIPE_FIELD_MISMATCH` at `recipe.preservation.validation.referenceViews.length` | M-EC3-1 |

The evidence invariants gained `catalogCanonicalRigRealRowsMatch`,
`catalogCanonicalRigControlsHold`, `catalogCanonicalRigNoNonCanonicalBinding` and
`catalogCanonicalRigResolverGapDemonstrated`; a failing one is exit 8 (the exit code contract is
unchanged). The real D chain is otherwise unchanged: 7 scenarios, 21 authenticated
bindings, 16 dispatched rows with `EVIDENCE_INSUFFICIENT` 12, `NEEDS_HUMAN_REVIEW` 3 and
`RECOMMENDABLE` 1 (so the real D recipe equals the canonical rig and its standing is
untouched); authentic `INSUFFICIENT_EVIDENCE` rows stay `EVIDENCE_INSUFFICIENT`, authentic
`NONE_WITH_EVIDENCE` rows stay valid; no damaging, forged or non-canonical candidate is
`RECOMMENDABLE`. Identity neutrality, measured: `identity_neutrality_ec3` (in the review
bundle) compares the CORR2 and the CORR3 real D chain row by row (224 field values over 16 rows) and finds 0
differences (`RIG_PROOF_IDENTITY_NEUTRAL=true`).

### 18.10 Mutation checks M-EC3-1 .. M-EC3-7, and the re-run of the overlapping mutations

The scratch runner (`mut_ec3.cjs`, in the review bundle: `mut_ec2.cjs` extended with the rig
mutations, the CORR1 binder anchors that CORR3 changed re-targeted) applied single
mutations to the CORR3 production sources. The baseline before and after the sweep is
green (geometry 52/52, intake 205/205, tools 16/16).

New mutations (M-EC3-1 .. M-EC3-5 are the mandated set; M-EC3-6 and M-EC3-7 are additional):

| Mutation | What was broken | Caught by | Failing tests (geometry / intake / tools) | Restored byte-exactly |
|---|---|---|---|---|
| M-EC3-1 | the canonical-rig proof is skipped -- the binder is back to proving only the reference-view COUNT and raster size (a recipe with arbitrary matrices borrows governed D standing) | intake, tools | - / 5 / 2 | yes |
| M-EC3-2 | the canonical rig's clipFromPreparedPosition is replaced by the recipe's own matrices -- the 16 matrix elements of every view are no longer proven (only ids, raster size and count) | intake, tools | - / 4 / 2 | yes |
| M-EC3-3 | the canonical rig's viewId is replaced by the recipe's own view ids -- the view ids are no longer proven (only matrices, raster size and count) | intake, tools | - / 1 / 2 | yes |
| M-EC3-4 | the canonical rig is regenerated from ALTERNATE (scaled) bounds instead of the authenticated request's prepared bounds | intake, tools | - / 66 / 5 | yes |
| M-EC3-5 (optional) | the view ORDER is ignored -- both the canonical views and the recipe's views are sorted by view id before the exact comparison | intake, tools | - / 2 / 2 | yes |
| M-EC3-6 (additional) | a NONE position policy exempts the canonical-rig proof (the pre-CORR3 behaviour CA5c pinned: any bounds authenticated) | intake, tools | - / 5 / 2 | yes |
| M-EC3-7 (additional) | a rig that cannot be regenerated from the authenticated bounds FAILS OPEN (the proof is skipped instead of refusing) | intake | - / 2 / 0 | yes |

The binder- and authentication-overlapping mutations of CORR1 and CORR2 were re-run on
the CORR3 bytes (M-E1 .. M-E10 were not re-run: they do not touch the binder; M-EC6 is a
Layer-2 mutation outside the binder). All are caught:

| Mutation | What was broken | Caught by | Failing tests (geometry / intake / tools) | Restored byte-exactly |
|---|---|---|---|---|
| M-EC1 | the final-candidate-identity proof is dropped -- a candidate whose LogicalOutputIdentity is not the one the bound recipe implies may still read the bound D statuses | intake, tools | - / 2 / 2 | yes |
| M-EC2 | the minted-binding trust check is dropped -- any structurally valid binding copy (spread / JSON / structured clone / hand-built literal) is trusted | intake, tools | - / 4 / 2 | yes |
| M-EC3 | the binder no longer compares the recipe's validation half (raster size per view, thin-part policy, full-coverage gate policy) with the resolution | intake, tools | - / 10 / 2 | yes |
| M-EC4 | the adapter no longer requires the binding to have been proven for THIS slot's DF-1 record (a binding of another record / tier / basis is accepted) | intake, tools | - / 5 / 1 | yes |
| M-EC5 | the binder's exact-equality comparison of the simplification target error and of the Stage-40 position policy is dropped | intake | - / 4 / 0 | yes |
| M-EC7 (CORR2 form) | the adapter no longer checks that the catalog supplied beside the binding is the catalog the binding authenticated (the CORR1 version / digest comparison was replaced by complete structural equality) | intake | - / 4 / 0 | yes |
| M-EC8 (additional) | the evidence-only binding marker enters the RecipeHash input of the LogicalOutputIdentity | intake | - / 1 / 0 | yes |
| M-EC2-1 | the supplied catalog is no longer required to be the governed catalog, and the resolver is run over the SUPPLIED catalog -- a forged catalog with a resolution recomputed from it (and the matching recipe) authenticates | intake, tools | - / 6 / 2 | yes |
| M-EC2-2 | the supplied resolution is no longer compared with the resolver's resolution at all -- any resolution (a forged one with the real catalog identity) that a matching recipe was authored from is accepted | intake, tools | - / 9 / 2 | yes |
| M-EC2-3 | the resolution comparison is a handpicked IDENTITY subset (catalog version, evidence digest, status label, parameter ids and statuses) instead of the complete resolution -- the exact forgery CORR1 could not see | intake, tools | - / 8 / 2 | yes |
| M-EC2-4 | the original request is no longer cross-checked with the resolution (role / relevance / precision level) and with the DF-1 record's prepared triangle count | intake, tools | - / 4 / 2 | yes |
| M-EC2-5 | the adapter no longer requires the catalog beside the binding to equal the binding's governed catalog AND reads the D statuses from the SUPPLIED catalog -- a forged catalog that lifts an INSUFFICIENT_EVIDENCE status decides the disposition | intake | - / 3 / 0 | yes |
| M-EC2-6 | the minted binding holds the CALLER's catalog and request objects instead of the module's frozen governed snapshot and a frozen copy of the request (later mutation by the caller changes what was 'proven') | intake | - / 5 / 0 | yes |
| M-EC2-7 (additional) | authentication is no longer total -- an unreadable authentication input (a throwing accessor, a hostile value) propagates an exception instead of being refused | intake | - / 2 / 0 | yes |
| M-EC2-8 (additional) | the catalog-authentication rule marker enters the RecipeHash input of the LogicalOutputIdentity (authentication data would become identity material) | intake | - / 1 / 0 | yes |

Every restore is byte-exact (SHA-256 equality is checked by the runner) and the mutated
`dist` rebuilt in every case. Which layer catches what, stated plainly: M-EC3-7 (the
fail-open on a rig that cannot be built) is caught by the intake tests alone (the
fail-closed test; the public binder cannot reach that branch, the resolver refuses
degenerate bounds first, so the evidence harness has no control for it); the other six
are caught by both the intake tests and the evidence harness (the real chain and the
`CR-*` controls). M-EC3-4 (a rig regenerated from alternate bounds) breaks the real chain
broadly, which is what it should do: the real D recipes stop equalling the canonical rig.
M-EC3-6 restores exactly the CORR2 behaviour for a `NONE` position policy and is caught
by `CA5c` / CA11 test 2.

### 18.11 Honest limits of the correction

- "Authenticated bounds" means the bounds of the explicit original request that the
  resolver was run on. The existing DF-1 basis carries no prepared bounds and no
  prepared-bounds evidence object exists in the current types (none was invented), so a
  caller who supplies bounds that are NOT the real prepared bounds, together with a recipe
  whose rig is self-consistent with those bounds, binds (`CR-P03` is exactly that
  shape with a legitimate recipe). The binding keeps the request it authenticated, so the
  claim is visible, but the binder does not re-measure the asset.
- Resolver authentication alone may not distinguish bounds that produce the same policy
  result (a `NONE` position policy is the case); binding still requires the recipe's rig to
  equal the canonical rig regenerated from the authenticated bounds. This replaces the
  CORR2 limit of section 17.9 that bounds are authenticated only through their effect on
  the resolution and that any bounds are accepted for a `NONE` position policy.
- The comparison is exact (no epsilon). A recipe authored by another implementation of the
  same rig that differs by one ulp is refused; the existing rig builder is the only source
  of the canonical rig, and the D recipe builder uses the same one.
- The proof-only budget is not a product policy and not an identity input; it exists so the
  existing resource gate of the existing rig builder cannot refuse a legitimate rig.
- The attribute presence of the original request is still authenticated only through its
  effect on the authentic resolution (unchanged from CORR2).
- The evidence and evidence-chain labels (`rsp6ge.catalogChain.v1`) are kept although the
  block gained `canonicalRig`, so digests of the CORR2 evidence and of the CORR3 evidence are
  not comparable under the same label.
- M-EC3-6 and M-EC3-7 are additional mutations beyond the five the correction mandated.
- The mutation runner is a scratch tool outside the repository (it is in the review bundle).
  The mutation results are evidence for this review, not a repeatable repository test.
- Validated natively on one Windows host (Node 24); no other platform was exercised.

### 18.12 Evidence, tests and validation (final bytes)

| Item | Result |
|---|---|
| E CORR3 logical digest, standard | `80c74e0b8287f6e9978c58a7eff0bf8da43d6da94095f5bc47b6e52d7910a197` (run twice: EQUAL) |
| E CORR3 logical digest, smoke | `111f1fcd2a611bb8bdc7e2b4bfe943512867858fb12cba179f5392eecb36319e` (run twice: EQUAL) |
| canonical rig | 21 real-chain recipes, all equal to the independent regeneration; 19 controls, all matching their declaration; 16 refused and none minted a binding; nine flags true |
| historical A / B / C | A v3 `e224a75b...` unchanged, B v3 `5daff1e9...` unchanged, C smoke and C standard differ ONLY in `provenance.dispositionRulesVersion` (`v1` to `v2`), as in CORR1 and CORR2 |
| D immutability | `geometry-policy-catalog.ts`, `geometry-policy-resolver.ts`, `geometry-reference-rig.ts`, `geometry-calibrated-recipe-builder.ts` and `rsp6g-d-calibrated-catalog-evidence.json` byte-identical to `HEAD`; 531 parameters, projection digest `50686582...`, D logical digest `03f8958c...` |
| identity neutrality | `RIG_PROOF_IDENTITY_NEUTRAL=true`: 224 field values over 16 rows compared against the CORR2 evidence, 0 differences |
| new CORR3 tests | 6 (authentication 5, evidence harness +1); no new test file, so the canonical wiring is unchanged |
| focused counts | geometry disposition 29, geometry suggestion 23, policy mechanics 18, intake binding 30, intake authentication 31, intake adapter 49, intake ladder 12, intake integration 18, evidence harness 16, scope guards 8 and 8, wiring guard 98 |
| root validation | `corepack pnpm run validate` exit 0: 2675 root tests, 2675 pass, 0 fail (CORR2 2669, CORR1 2641, first implementation 2605, durable baseline 2459); verify:frozen, verify:dependency-baseline, build, typecheck, lint, tools build and the renderer build pass |

### 18.13 Scope and non-claims

Changed relative to CORR2 (the CORR3 delta, also in the review bundle): the binder
(`geometry-candidate-catalog-binding.ts`: the canonical-rig regeneration and comparison,
the `preparedBounds` input of the recipe proof, the module documentation), the chain
fixture (`recipeBounds`, `tamperReferenceViews`, the proof made against the bounds the
binder authenticates), the authentication test file (`CA5c` rewritten, `CA8d` adjusted, `CA11`
added), the binding test (`CB4e` passes the bounds), the evidence harness
(`e-catalog-chain-corpus.ts` canonical-rig block, `e-disposition-evidence.ts` types,
invariants and Markdown, its test `ET15` and the `ET9` invariants; the evidence CLI `e-cli.ts`,
which prints the new `E_CATALOG_CANONICAL_RIG_*` KEY= lines, an output-only change that does not touch the
logical digest) and this document.
Unchanged by construction and verified: `governance/frozen/**`, `pnpm-lock.yaml`,
`packages/processing-ir/**`, `packages/project-domain/**`,
`packages/workspace-storage/**`, `packages/preview-babylon/**`, `packages/export/**`,
`apps/desktop/**`, `AGENTS.md`, `PROJECT-STATE.md`, the D catalog source, the D resolver
source, the Reference View Rig, the calibrated recipe builder and the recorded D evidence.
`RSP-6G-E_REVIEW_BUNDLE.zip`, `RSP-6G-E_CORR1_REVIEW_BUNDLE.zip` and
`RSP-6G-E_CORR2_REVIEW_BUNDLE.zip` were only read (the CORR2 bundle to compute the delta).

RSP-6G-F owns the final geometry evidence, the owner review and the closure work.
Adoption, persistence and UI belong neither to E nor to F. This correction makes no
closure claim: RSP-6G-E is NOT closed, RSP-6G is NOT closed, RSP-6 is NOT closed,
RSP-6G-F is NOT implemented and RSP-7 is NOT authorized. Nothing is staged, committed
or pushed, and `AGENTS.md` and `PROJECT-STATE.md` are unchanged. The next step is the
independent review of `RSP-6G-E_CORR3_REVIEW_BUNDLE.zip` (untracked, at the repository
root).
