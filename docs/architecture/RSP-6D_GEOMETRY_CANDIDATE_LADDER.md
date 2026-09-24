# RSP-6D: Geometry Candidate Ladder

RSP-6D turns RSP-6C's single, explicit-parameter static-geometry candidate
primitive into a deterministic, closed, three-tier named ladder —
**Conservative / Balanced / Aggressive** — without introducing a second
simplification engine, a profile system, a runtime LOD chain, or any
frozen numeric preset. It builds directly on RSP-6A (geometry semantic
analysis/eligibility), RSP-6B (safe normalization/technical repair), and
RSP-6C (the real, `meshoptimizer`-backed static geometry candidate core)
— see those milestones' own architecture docs for the layers this one
does not repeat. This document assumes familiarity with RSP-6C's own
`docs/architecture/RSP-6C_STATIC_GEOMETRY_CANDIDATE_CORE.md` in
particular, since RSP-6D adds nothing to, and never duplicates, the
mechanics that doc already covers.

**CORR1 (2026-09-24).** An independent review of the original
implementation found the overall architecture below materially correct,
but identified three narrow correctness issues, now fixed and reflected
throughout this document: (1) the recipe parser did not enforce the
selected `SimplifyMesh` operation's `BAKED_ASSET_OPERATION` semantic
class (§5); (2) assembled ladder identity-bearing data (nested
`geometryAnalysisIdentity`/`simplification` objects) was not genuinely
immutable, and an unsupported/unknown runtime tier was silently ignored
rather than rejected (§7); (3) a nested candidate-level
`IDENTITY_MISMATCH` was incorrectly treated as an always-non-terminal
per-tier outcome rather than as the one terminal integrity-failure
exception it is (§9). No scope was added or changed; RSP-6D's own
sibling-candidate model, sequential execution, and RSP-6C reuse are
unchanged by this correction round.

**CORR2 (2026-09-24).** A follow-up independent review confirmed all
three CORR1 fixes, then found one remaining identity-correctness gap
inside the parser itself: CORR1 made `assembleCandidateLadder()` own a
genuine snapshot/freeze of the identity-bearing values it executes (§7),
but `parseCandidateLadderTierIntent()` still froze only the outer
`CandidateLadderTierIntent` it returned, leaving its nested
`geometryAnalysisIdentity`/`simplification` mutable between parse and
assembly -- so a caller could still let a tier's executed parameters
drift from the `RecipeHash`/`LogicalOutputIdentity` already computed
against them, just one step earlier in the pipeline than CORR1 closed.
The parser now performs the exact same narrow, explicit-field
snapshot-and-freeze at parse time, reusing (not duplicating)
`assembleCandidateLadder()`'s own snapshot functions -- see §5's updated
discussion. The trusted path is now protected twice, independently, at
both boundaries; CORR1's own assembly-level snapshot/freeze remains in
place unchanged as the second, defense-in-depth layer. No scope was
added or changed by CORR2 either.

---

## 1. Purpose

A creator choosing how aggressively to simplify a piece of static geometry
should be able to pick from a small, named set of *ladder tiers* rather
than hand-tune raw simplifier parameters. RSP-6D is the translation
primitive that turns one resolved recipe's declared tier intent —
Conservative, Balanced, or Aggressive — into the same explicit
`{ targetTriangleCount, targetError }` request RSP-6C's own
`createStaticGeometryCandidate()` already accepts, and runs all three
tiers as independent sibling candidates over the same prepared geometry
basis.

RSP-6D deliberately does **not** decide what "Conservative" or
"Aggressive" numerically *mean* in this milestone. Source 11 §30 and
OD-040 (both governing, frozen V10 sources) require the ladder to be a
*translation primitive* — a fixed vocabulary and a fixed shape for
carrying already-resolved numeric intent through the existing identity
chain — not a place where product-default numeric presets get invented
and frozen. See §4 below.

## 2. Authority and scope

RSP-6D's governing authority is (in order): `AGENTS.md`; the frozen V10
source set at `governance/frozen/rsp-6-v10-freeze1/` (Source 05
PD-051/PD-055/PD-056/PD-057/OD-040 in particular; Source 08 §16's RSP-6
boundary; Source 11 §30/§31; Source 17's DERIVED CANDIDATE lifecycle);
the V9 and V8 immutable predecessor evidence; `PROJECT-STATE.md`; and the
RSP-6D task itself. RSP-6A, RSP-6B, and RSP-6C are CLOSED/PASS/PUSHED and
are treated as stable, reused foundations — RSP-6D never edits any of
their files except where this document says otherwise (it doesn't).

RSP-6D is explicitly **not** RSP-6E (silhouette/thin-part/UV/material-
boundary preservation diagnostics), RSP-6F (tangent correctness /
technical-repair gating / MikkTSpace), RSP-6G (numeric calibration), or
RSP-7. See §14 and §15 for the exact deferral boundary.

## 3. Tier semantics

The ladder's tier vocabulary is closed, stable, and exactly three
members, in one fixed canonical order:

```
Conservative, Balanced, Aggressive
```

(`CANDIDATE_LADDER_TIERS` in `packages/geometry/src/candidate-ladder-version.ts`,
alongside the `CandidateLadderTier` union type, the `isCandidateLadderTier`
guard, and the version marker `CANDIDATE_LADDER_VERSION =
"rsp6d.candidateLadder.v1"`.)

These three string values are the *entire* meaning RSP-6D assigns to a
tier at this milestone: a closed, ordered set of names a resolved recipe
can declare intent against. RSP-6D never derives a numeric meaning from
the tier name itself (see §4) — the name is carried through the identity
chain and the assembly/execution layers as an opaque, closed-vocabulary
label, nothing more.

## 4. Why not fixed percentages or frozen numeric presets

OD-040 (Source 05) leaves RSP-6's tier→numeric mapping explicitly open,
pending RSP-6G calibration against real preservation evidence. RSP-6D
therefore:

- **Never** hardcodes a percentage, ratio, formula, `targetTriangleCount`,
  `targetError`, tolerance, threshold, or precision step as a product
  default for any tier.
- **Requires** the caller (the trusted intake/orchestration layer) to
  supply already-resolved, explicit `targetTriangleCount`/`targetError`
  values per tier — RSP-6D only validates and threads these through; it
  never invents or fills in a missing value from some internal default
  table.
- Uses concrete numeric values in its own **test fixtures only**
  (`{ targetTriangleCount: 150, targetError: 0.02 }` and similar) — these
  values are visibly test-scaffolding (named `DEFAULT_TIER_PARAMS` inside
  a `.test.ts` file, never exported from either package's public surface)
  and must never be read as calibrated production presets.
- Leaves the repository fully "ready" for RSP-6G: nothing here needs to
  change shape when real numeric presets are eventually calibrated and
  supplied by whatever future layer owns that decision — RSP-6D's own
  parameter contract (§6) already accepts arbitrary, explicit
  `targetTriangleCount`/`targetError` values today.

## 5. Recipe parameter shape

Ladder tier intent lives inside the **existing** `SimplifyMesh`
operation's existing, generic `RecipeOperation.parameters: JsonValue`
field (`packages/project-domain/src/recipe.ts`) — RSP-6D adds no new
field to the canonical `Recipe`/`RecipeOperation` schema. A resolved
recipe expressing one tier's intent carries exactly one **enabled**
`SimplifyMesh` operation (`SIMPLIFY_MESH_OPERATION_TYPE`, already defined
by RSP-6C's `geometry-candidate-operation-definition.ts`) whose
`parameters` is a plain object with exactly these three keys:

```jsonc
{
  "ladderTier": "Conservative" | "Balanced" | "Aggressive",
  "targetTriangleCount": <positive integer>,
  "targetError": <finite number in [0, 1]>
}
```

`packages/intake/src/geometry-candidate-ladder-recipe.ts`'s
`parseCandidateLadderTierIntent()` is the **only** place in the
repository that reads a `ladderTier` key out of a recipe operation's
parameters. It strictly validates this shape (RSP-6D §21 of the
governing task): missing `ladderTier` is rejected; an unsupported tier
string is rejected with no implicit coercion; a missing/non-integer/
non-positive `targetTriangleCount` is rejected; a missing/non-finite/
out-of-`[0, 1]` `targetError` is rejected; any parameter key outside the
three above is rejected (an unexpected key that would otherwise be
silently ignored is exactly the failure mode RSP-6D §21 requires this
parser to close); more than one enabled `SimplifyMesh` operation on the
same resolved recipe is rejected as `DUPLICATE_SIMPLIFY_MESH_OPERATION`;
zero is rejected as `MISSING_SIMPLIFY_MESH_OPERATION`. The bounds reused
for `targetTriangleCount`/`targetError` are exactly RSP-6C's own —
RSP-6D never defines a second, looser copy of that validation.

`@retrostage-prep/geometry` itself never sees a `Recipe`/`ResolvedRecipe`
— it has no project-domain, translation-core, gltf-transform, Electron,
or Babylon import, mirroring RSP-6C's own adapter/pure-core split. The
recipe-parsing responsibility is entirely owned by
`@retrostage-prep/intake` (the trusted orchestration layer), exactly as
RSP-6C's own `geometry-candidate-operation-definition.ts` owns the
`SimplifyMesh` operation definition at that same layer.

**Semantic-class enforcement (CORR1 §BLOCKER 1).** Matching
`operationType === SimplifyMesh` and `enabled === true` alone is not
sufficient to select an operation for ladder execution. RSP-6D's
authorized contract is for exactly one enabled `SimplifyMesh` operation
classified `BAKED_ASSET_OPERATION` — RSP-4's own, already-authoritative
three-domain `OperationSemanticClass` classification
(`BAKED_ASSET_OPERATION | PREVIEW_ONLY | DOWNSTREAM_SUGGESTION`,
`packages/contracts/src/operation-semantic-class.ts`), computed once by
`translation-core`'s `resolveRecipe()`/`classifyRecipeOperations()` and
carried on every `ResolvedRecipeOperation.semanticClass`.
`parseCandidateLadderTierIntent()` only **reads** this existing,
already-resolved field — it never redefines, re-derives, or
second-guesses operation classification, and RSP-6D adds no new
classification system. An enabled `SimplifyMesh` operation classified
`PREVIEW_ONLY` or `DOWNSTREAM_SUGGESTION` is rejected as
`UNSUPPORTED_SEMANTIC_CLASS` — fail closed, with no implicit
semantic-class coercion into `BAKED_ASSET_OPERATION`. Test matrix items
SC1–SC4 (`geometry-candidate-ladder-recipe.test.ts`) prove: an enabled
baked `SimplifyMesh` parses normally; an enabled `PREVIEW_ONLY`
`SimplifyMesh` is rejected; an enabled `DOWNSTREAM_SUGGESTION`
`SimplifyMesh` is rejected; and a rejected operation never leaks a
partial/coerced tier intent of any kind.

**Parse-time immutability (CORR2).** `parseCandidateLadderTierIntent()`
returns an immutable tier intent/evidence object, and this is now
genuinely true two levels deep, not just at the top level. Before
constructing the returned `CandidateLadderTierIntent`, the parser
snapshots the caller-supplied `geometryAnalysisIdentity` and the parsed
`simplification` values (`targetTriangleCount`/`targetError`) into new,
explicit-field plain objects and `Object.freeze()`s each one, then
`Object.freeze()`s the tier intent itself. This reuses the exact same
`snapshotFrozenGeometryAnalysisIdentity`/`snapshotFrozenSimplification`
functions `assembleCandidateLadder()` uses at the assembly boundary
(§7) — exported from `@retrostage-prep/geometry` for this purpose, not
duplicated — so the trusted path is protected **twice**, independently,
at both boundaries:

```text
ResolvedRecipe -> parseCandidateLadderTierIntent() [snapshot/freeze #1]
               -> assembleCandidateLadder()        [snapshot/freeze #2]
               -> execution
```

Before this fix, only the outer tier-intent object was frozen; the
nested `geometryAnalysisIdentity` (a caller-owned reference) and
`simplification` (a freshly-built object literal) remained mutable
between parse and assembly, which could let a tier's executed
parameters drift from the `RecipeHash`/`LogicalOutputIdentity` already
computed against them. Test matrix items PC1–PC5
(`geometry-candidate-ladder-recipe.test.ts`) prove: mutating the
caller's own original `geometryAnalysisIdentity` object after parsing
cannot change the parsed tier intent (PC1); direct mutation of the
parsed tier intent's own nested `geometryAnalysisIdentity` and
`simplification.targetTriangleCount`/`targetError` each throw a
`TypeError` (PC2–PC4); and after an attempted mutation between parse and
assembly, `assembleCandidateLadder()` still receives exactly the
parameters and identity that produced the parser's own `RecipeHash`/
`LogicalOutputIdentity` for every tier, end to end (PC5).

## 6. Identity path — reusing RSP-4 unmodified

RSP-6D introduces **no new identity or hashing mechanism**. It reuses the
existing RSP-4 chain exactly as-is:

```
SourceGraphHash + ContentSelectionIdentity + RecipeHash + ToolchainIdentity
  = LogicalOutputIdentity
```

`computeRecipeHash()` (`packages/translation-core/src/recipe-identity.ts`,
format tag `rsp4.recipeHash.v2`) already folds each operation's
`{ operationType, enabled, parameters, semanticClass }` into
`RecipeHash` — `parameters` is already part of that material. Because
`ladderTier` (and the tier's own `targetTriangleCount`/`targetError`)
live inside that same, already-hashed `parameters` object, **changing
only the tier value changes `RecipeHash`, and therefore
`LogicalOutputIdentity`, automatically** — RSP-6D adds zero new hashing
code to make this true. Equal declared intent (same tier, same target,
same error, same source/selection/toolchain) always produces equal
identity; a toolchain change still changes identity, exactly as before
RSP-6D existed.

`parseCandidateLadderTierIntent()` computes each tier's own
`LogicalOutputIdentity` with the existing, unmodified
`computeLogicalOutputIdentity()` (`@retrostage-prep/processing-ir`),
reusing the caller's own already-resolved `ResolvedRecipe.recipeHash`
and already-computed `ToolchainIdentity` verbatim — it never recomputes
either. RSP-6D never touches `OutputId`, `RecipeId`, or
`outputFormatEncodingIdentity`, and it never introduces a
`CandidateHash` or any other new identity concept.

`geometry-candidate-ladder-recipe.test.ts` items D1–D7 prove this
end-to-end against the **real** `createRecipe` → `resolveRecipe` →
`computeToolchainIdentity` → `computeLogicalOutputIdentity` stack (not a
hand-built fake `ResolvedRecipe`): a tier-only change, a target/error-only
change, and a toolchain-only change each independently change
`LogicalOutputIdentity`; equal intent produces equal identity.

## 7. The sibling-candidate model

The three tiers are **independent sibling resolutions of the same
prepared basis** — never a chain of three sequential `SimplifyMesh`
operations applied one after another. Chaining Conservative → Balanced →
Aggressive would wrongly re-simplify the *previous tier's own output*
rather than the shared source, corrupting all but the first tier. RSP-6D
instead requires one real `ResolvedRecipe` per tier (same source graph,
same content selection, same primitive — different `SimplifyMesh`
`parameters` only), each independently parsed and each carrying its own,
independently-derived `LogicalOutputIdentity`. No tier is ever mutated to
produce another.

`assembleCandidateLadder()` (`packages/geometry/src/candidate-ladder.ts`)
is the pure, format-neutral function that turns three independently
parsed `CandidateLadderTierIntent` entries into one
`CandidateLadderAssembly`:

- Exactly one intent per canonical tier is required — a duplicate tier
  (`DUPLICATE_TIER`) or a missing tier (`MISSING_TIER`) fails closed.
- Entries are re-ordered into the ladder's own canonical order
  (`Conservative, Balanced, Aggressive`) regardless of input order.
- Every entry's `GeometryAnalysisIdentity` must share the same
  `sourceGraphHash` (`CROSS_SOURCE_MISMATCH` otherwise), the same
  `contentSelectionIdentityValue` (`CROSS_SELECTION_MISMATCH`), and the
  same `primitiveLocatorValue`/`meshLocatorValue`
  (`CROSS_PRIMITIVE_MISMATCH`) — different tiers of one ladder must be
  three views of the *same* primitive, never a mix of unrelated
  primitives smuggled in under one ladder.
- Each tier's own distinct `RecipeHash`/`LogicalOutputIdentity` is
  retained verbatim on its own entry — assembly never invents a new,
  ladder-level "sibling-group" identity/hash. Different tiers are
  *expected* to carry different `RecipeHash`/`LogicalOutputIdentity`
  values (different declared intent); only the shared source/selection/
  primitive identity is required to match.
- The result (`CandidateLadderAssembly`) and every tier entry inside it
  are immutable, plain-data, JSON-shaped values.
- An entry carrying a tier value outside the closed
  `Conservative | Balanced | Aggressive` vocabulary (reusing
  `isCandidateLadderTier()` from `candidate-ladder-version.ts` — no
  second, parallel tier-vocabulary guard) is rejected as
  `UNSUPPORTED_TIER` — a fourth/unknown runtime tier is never silently
  ignored or dropped.

**Genuine immutability (CORR1 §BLOCKER 2).** Earlier revisions froze
only the top-level parsed tier intent, leaving nested objects and
reference aliases (`geometryAnalysisIdentity`, `simplification`)
mutable — a caller could mutate those nested objects *after*
`RecipeHash`/`LogicalOutputIdentity` were computed from them, letting
the execution parameters diverge from their own identity evidence.
`assembleCandidateLadder()` now owns a stable snapshot of every
identity-bearing value it executes: at the assembly boundary it clones
`geometryAnalysisIdentity` and each tier's `simplification` into new,
explicit-field plain objects (not a generic deep-freeze utility — RSP-6D
does not import `project-domain` for this, and invents no new identity
system), then `Object.freeze()`s those nested clones, each assembled
tier entry, the canonical `tiers` array, and the returned ladder object
itself. Every tier in one assembled ladder shares the exact same frozen
`geometryAnalysisIdentity` object reference (one canonical snapshot, not
three independently-equal copies) — `ladder.geometryAnalysisIdentity`
and every `tier.geometryAnalysisIdentity` are `===`. Test matrix items
E10/E10b (`UNSUPPORTED_TIER`), E11–E13 (mutating the caller's original
input objects/fields after assembly cannot change the assembled
identity, tier, `simplification`, `RecipeHash`, or
`LogicalOutputIdentity`), E14–E15 (direct `TypeError`-on-write proof
that the ladder, each tier, and their nested objects are genuinely
frozen, not merely conventionally treated as read-only), and E16 (shared
reference identity) cover this.

Test matrix item E (`candidate-ladder.test.ts`) covers successful
assembly, canonical reordering of out-of-order input, per-entry identity
retention, and all four rejection kinds (duplicate, missing, cross-source,
cross-selection, cross-primitive ×2).

## 8. RSP-6C reuse — no duplicated authority

RSP-6C's `createStaticGeometryCandidate()`
(`packages/geometry/src/static-candidate.ts`) remains the **sole**
low-level authority for turning one explicit
`{ targetTriangleCount, targetError }` request into a candidate. RSP-6D
never duplicates that function, never adds a second direct
`meshoptimizer` import outside RSP-6C's existing adapter boundary, and
never admits `simplifySloppy`, `simplifyWithUpdate`,
`simplifyWithAttributes`, `compactMesh`, any other `meshoptimizer`
subpath, or any other simplifier library. RSP-6C's static geometry
candidate stays index-only — RSP-6D performs no vertex compaction. The
existing version marker `rsp6c.staticGeometryCandidate.v1` is unchanged;
RSP-6D did not need to, and did not, bump it.

At the job/worker layer, `startCandidateLadderJob()`
(`packages/intake/src/geometry-candidate-ladder-job.ts`) is a thin
sequencing layer over RSP-6C's own, completely unmodified
`startGeometryCandidateJob()` (`geometry-candidate-job.ts`). No new
worker, no new `ProcessingJobRunner`, no new meshoptimizer adapter, and
no worker-protocol duplication were introduced — the same real
`node:worker_threads` worker entrypoint RSP-6C's own job tests already
exercise is reused unchanged, called once per tier.

## 9. Bounded sequential execution

`startCandidateLadderJob()` calls `startGeometryCandidateJob()` exactly
three times, **sequentially** — the next tier's child job is never
started until the previous tier's own `outcome` promise has settled.
`Promise.all` / concurrent dispatch is never used. This preserves the
"at most one active heavy candidate worker" resource story RSP-6C
already established, with no new unlimited-ladder budget: RSP-6C's own
per-child `domainResourceBudget` and RSP-6B's own deep-analysis budget
are preserved exactly as-is, per tier.

Every tier's own result is recorded **verbatim**, attached to that tier —
a `GeometryCandidateJobOutcome`'s `CANDIDATE_OUTCOME` state, and every
**normal, per-tier** nested `StaticGeometryCandidateOutcome.kind` inside
it (`GENERATED`, `NO_REDUCTION`, `NOT_READY_FOR_SIMPLIFICATION`,
`UNSUPPORTED_PRIMITIVE`, `RESOURCE_LIMIT`, `SIMPLIFIER_UNSUPPORTED`,
`INVALID_REQUEST`) is **never** collapsed into a single
`success: true/false` flag, and does not by itself stop later tiers: a
legitimate `NO_REDUCTION` or `RESOURCE_LIMIT` on one tier is honest
evidence, not a ladder-level failure, and later tiers still run. RSP-6D
never forces a target via a looser retry, a second simplifier, a hidden
parameter adjustment, or recursive re-simplification, and it never
assumes monotonic triangle-count ordering across tiers — the ladder's
canonical order is intent order only (`Conservative, Balanced,
Aggressive`), not a promise about resulting triangle counts.

**Nested `IDENTITY_MISMATCH` is the one terminal exception (CORR1
§BLOCKER 3).** RSP-6C's own pure core (`static-candidate.ts`'s
`identitiesMatch()` step) can report a nested
`candidateOutcome.kind === "IDENTITY_MISMATCH"` — this is *not* a
per-tier simplification-parameter difference like the seven kinds above;
it is an integrity failure of the shared, governed/prepared basis that
tier's own candidate was generated against. RSP-6D records that tier's
real outcome verbatim (never rewritten into another kind) and then stops
the sequence, exactly like an outer infrastructural failure: every later
tier is recorded explicitly as `NOT_RUN`.
`isTerminalOutcome()` (`geometry-candidate-ladder-job.ts`) is the single,
exact predicate for this rule — terminal iff the outer
`GeometryCandidateJobOutcome.state` is one of the infrastructural states
below, **or** the state is `CANDIDATE_OUTCOME` with a nested
`candidateOutcome.kind === "IDENTITY_MISMATCH"`. This nested check is
distinct in both origin and structure from the outer, host-side
`IDENTITY_MISMATCH` state discussed next (a different check, produced
either by `geometry-candidate-worker.ts`'s own early transport-integrity
exit or by `geometry-candidate-job.ts`'s own host-side
`findGeneratedCandidateIdentityMismatch` check) — the two are not the
same signal reached two ways.

Only an **outer, infrastructural** `GeometryCandidateJobOutcome.state` —
`PRIMITIVE_NOT_FOUND`, `BLOCKED_MISSING_REQUIRED_EXTENSION`,
`READ_FAILED`, the host-side `IDENTITY_MISMATCH` transport-integrity
check, `MALFORMED_WORKER_RESULT`, `FAILED`, `CANCELLED`, or `TIMED_OUT`
— together with the nested `IDENTITY_MISMATCH` case just above, stops
the remaining sequence: each of these represents a structural problem
with the shared source/primitive/transport/basis itself, not a per-tier
simplification-parameter difference, so a later tier could never do
better against the same broken basis.

## 10. Cancellation, timeout, and partial results

`CandidateLadderRunHandle.cancel()` requests a stop. If a tier is
currently running, its own real child job is cancelled through the exact
same `ProcessingJobRunner`-level cancellation `startGeometryCandidateJob`
already provides, and its outcome is recorded normally (typically
`CANCELLED`) — never discarded. If no tier is currently running (between
tiers, or before the first has started), the next tier is simply
prevented from starting. Either way:

- Every tier already completed before the stop is retained in
  `CandidateLadderRunResult.tiers`, verbatim.
- Every tier that never ran is represented explicitly as
  `{ state: "NOT_RUN", reason: <string> }` — never fabricated as any
  kind of success or failure.
- `terminatedEarly: true` iff at least one tier is `NOT_RUN`;
  `terminationReason` is present whenever the run stopped early, even if
  the stop happened to coincide with the final tier.
- No candidate is ever adopted by this module on cancellation, timeout,
  or any other outcome (see §12) — it returns DERIVED CANDIDATE evidence
  only, exactly like `startGeometryCandidateJob` itself already does.

Test matrix items H (cancellation) and I (timeout/infra failure) prove
this against the **real** worker/job path: cancelling immediately after
start cancels the active (first) tier's real child job to `CANCELLED`
and leaves the remaining two tiers `NOT_RUN`; an extremely short
per-tier timeout (`timeoutMsPerTier: 1`) produces a real `TIMED_OUT` on
the active tier with the same `NOT_RUN` tail, never a hang and never a
fabricated result.

## 11. Source immutability

RSP-6D reads the same prepared, RSP-6B-normalized geometry basis RSP-6C
already reads and never mutates it. Each tier's child job is handed the
same shared source bytes (`CandidateLadderBasePayload`'s own
`resourceMap`) — the worker boundary structured-clones this payload
across the `worker_threads` postMessage boundary rather than transferring
it, so the original bytes are never neutered/emptied by a prior tier's
own dispatch. Test item F explicitly re-snapshots and compares the
shared resource bytes before and after a full three-tier real run and
confirms they are byte-for-byte unchanged.

## 12. Derived/unadopted lifecycle

Every tier's own result — GENERATED or otherwise — remains a **DERIVED
CANDIDATE** (Source 17 §8) for the lifetime of this milestone's own
surface. `startCandidateLadderJob()` never auto-creates a
`PreparedOutputManifest`, never mutates canonical project data on worker
completion, never writes an "adopted" candidate file, never overwrites a
source, never auto-selects a "winner" tier among the three, and never
deletes a discarded tier's own evidence. All three tiers remain
independently reviewable and independently discardable by whatever
future layer owns adoption — RSP-6D's own return value
(`CandidateLadderRunResult`) carries no adoption mechanism at all.

## 13. Progress semantics

`CandidateLadderProgressEvent` layers ladder-level context (`tier`,
`tierIndex`, `tierCount`) over RSP-6C's own real, unmodified, coarse
per-tier `ProcessingJobProgressEvent` (`childPhase`) — the same honest
`PARSING` / `PREPARING` / `SIMPLIFYING` / `CANDIDATE_READY` phase
vocabulary RSP-6C's own worker already reports, verbatim, never
relabeled or reinterpreted. RSP-6D never synthesizes a fine-grained
meshoptimizer percentage, and it never emits a "candidate ready"-shaped
event for a tier whose outcome is not actually `GENERATED` — RSP-6C's
own worker already only reports `CANDIDATE_READY` for a `GENERATED`
outcome (and `SIMPLIFYING` only when the real simplifier call actually
ran), and RSP-6D's ladder-level wrapper never overrides or adds to that.

Test matrix item J proves, against the real worker path, that every
progress event carries correct `tier`/`tierIndex`/`tierCount` context,
that `tierIndex` never decreases across the whole event stream (proving
no two tiers' progress ever interleaves — direct evidence that at most
one tier's child job is ever active at a time), and that `CANDIDATE_READY`
never appears for a tier that did not reach `GENERATED` (proven by
reusing item G's forced-`NOT_READY_FOR_SIMPLIFICATION` fixture, where
only `PARSING`/`PREPARING` ever fire).

## 14. Explicit RSP-6E/6F/6G deferrals

RSP-6D implements none of the following, on purpose:

- **RSP-6E** (preservation diagnostics): no silhouette-deviation metric,
  no thin-part detection, no UV-seam preservation check, no
  material-boundary preservation check, no quality gate or score. RSP-6C's
  own `meshoptimizerResultError` stays exactly what RSP-6C already
  defines it as — RSP-6D never relabels or reinterprets it as a
  Hausdorff-distance or other geometric-deviation measurement.
- **RSP-6F** (tangent correctness / technical-repair gating): no
  `RegenerateTangents` operation, no normal/tangent rebuild, no silent
  "fix" of tangents RSP-6C's own simplification invalidates. See §15.
- **RSP-6G** (calibration): no tier→numeric-preset mapping is frozen or
  claimed calibrated by this milestone (see §4). No "Geometry Precision
  High/Medium/Coarse" concept, no quantization, and no hard-wired
  tier→precision mapping are introduced.
- **RSP-7**: not started, not referenced beyond what the frozen sources
  already say.

## 15. MikkTSpace / tangent boundary

RSP-6C's own simplification already invalidates stale tangents (it
already declares `tangents` in its invalidation set) — that pre-existing
fact does **not** authorize RSP-6D to regenerate them. RSP-6D never
admits MikkTSpace, `mikktspace-wasm`, a `RegenerateTangents` operation,
a normals/tangents rebuild, or any silent tangent "fix." The handoff is
explicit: RSP-6D is the ladder only; RSP-6E owns preservation
diagnostics; RSP-6F owns tangent correctness and technical-repair
gating; RSP-6G owns calibration; MikkTSpace itself is admitted only with
a later, concrete need and its own, separate dependency admission — never
smuggled in here.

## 16. No new dependencies

RSP-6D adds **zero** new third-party dependencies. `pnpm-lock.yaml`,
`third-party/dependency-baseline.json`,
`third-party/NATIVE_WASM_INVENTORY.md`, and
`third-party/THIRD_PARTY_NOTICES.md` are all unchanged by this milestone
— confirmed by an explicit `git diff` check against each (see the
validation report accompanying this milestone's review bundle). Every
new RSP-6D file imports only: Node built-ins, the repository's own
existing workspace packages, and (transitively, through RSP-6C's own
already-admitted, unmodified code paths) the already-admitted
`meshoptimizer` and `@gltf-transform/core`/`@gltf-transform/extensions`
packages — never a new import of either at the RSP-6D layer itself.

## 17. Validation evidence

See this milestone's own review-bundle validation report for the exact,
per-gate results (pass/fail, test counts, and any sandbox-specific
limitation reported honestly rather than glossed over). In summary: every
new RSP-6D test (test matrix items A–L, plus CORR1's SC1–SC4, E10/E10b,
E11–E16, and the `isTerminalOutcome()` unit tests) passes against real
code, and RSP-6C's own directly-relevant regression coverage (the
static-candidate, adapter, operation-definition, and real job/worker test
files) remains green, unmodified, and unweakened. Test matrix items A–L
and the real-worker BLOCKER-2/3 regression checks run against the real
worker path — no mocked worker, no hand-built fake `ResolvedRecipe`. The
one narrow, explicitly-labelled exception is the `isTerminalOutcome()`
predicate's own unit tests (BLOCKER 3): because a nested
`candidateOutcome.kind === "IDENTITY_MISMATCH"` is provably unreachable
through today's single real worker call (both sides of
`static-candidate.ts`'s `identitiesMatch()` comparison are always sourced
from the same claimed payload identity in the current adapter/worker
wiring), those tests construct real, correctly-typed
`GeometryCandidateJobOutcome` fixture *values* directly — the same
established pattern `candidate-ladder.test.ts`'s own `buildTierIntent()`
helper already uses elsewhere in this test suite — rather than mocking a
worker or attempting to force an unreachable scenario through it.

## 18. Explicit non-claims

This document, and this milestone, do **not** claim: that any numeric
tier preset is calibrated or production-ready (§4); that preservation
quality has been measured for any tier (deferred to RSP-6E); that
RSP-6 as a whole is closed (RSP-6E/F/G remain open); or that this
milestone's own validation ran the repository's full canonical
Windows-toolchain `pnpm install` / `pnpm run validate` pipeline — see the
accompanying validation report for exactly which gates ran for real in
this pass's own sandbox, and which did not.
