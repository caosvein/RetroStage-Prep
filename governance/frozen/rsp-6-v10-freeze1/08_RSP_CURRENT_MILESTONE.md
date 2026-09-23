# RetroStage Prep — Current Milestone

**Document ID:** `08_RSP_CURRENT_MILESTONE`  
**Role:** Current active milestone and closure contract  
**Project:** RetroStage Prep  
**As of:** 2026-09-10 (§§1-6 and the RSP-0 Closure Record are unchanged from
V8-FREEZE1; §§7-12 and the RSP-1 Closure Record were added 2026-09-11 by the
V9 RSP-1-alignment candidate; RSP-1 closure and RSP-2 authorization
PREPARED — not yet effective — 2026-09-12 by RSP-1F/RSP-1F-CORR2 promotion
preparation; effective only upon verified promotion, see SOURCE-SET-IDENTITY.md;
§§7-12 headings and §11's criteria-satisfaction wording corrected 2026-09-12
by RSP-1F-CORR3 to remove remaining "historical/already executed/already
satisfied" claims; §§7-12/Closure Record contradiction with "RSP-1 is the
current milestone under V8" resolved, and §11/Closure Record wording made
future-proof/self-activating (no further edit needed after this exact
revision is frozen and promoted), 2026-09-12 by RSP-1F-CORR4; §§13-17 and
the "Source-Alignment Candidate Record" added 2026-09-23 by the V10
RSP-6/RSP-7 alignment candidate — see the V10 reading guide addendum below;
identity finalized and RSP-6/RSP-7 authorization language corrected to
gated promotion-prep wording 2026-09-23 by final V10 promotion preparation)  
**Source-set revision:** `RSP-SOURCES-V10-FREEZE1` (final accepted
revision; former status: `CANDIDATE — PENDING INDEPENDENT REVIEW AND OWNER
ACCEPTANCE — NOT CANONICAL`; predecessor `RSP-SOURCES-V9-FREEZE1`, current
canonical authority until verified promotion of this revision completes;
§§1-12 below and both Closure Records are carried
forward byte-faithful in substance from that frozen revision and are not
re-edited by this promotion-prep revision; lineage: accepted from
`RSP-SOURCES-V10-RSP6-7-ALIGNMENT-CANDIDATE` (corrected by CORR1, CORR2)
after final independent review PASS and explicit owner acceptance of the
alignment basis — acceptance of the alignment basis, not canonical
promotion by itself; see this folder's `README.md`; status:
`FINAL PROMOTION-PREPARED — NOT YET CANONICAL`)  
**Current canonical authority (until verified promotion completes):** `RSP-SOURCES-V9-FREEZE1` (unaffected by this promotion-prep revision)  
**Current active phase (under current canonical authority):** RSP-6/RSP-7 source-alignment / pre-implementation (see §14 below; this revision is itself produced under that phase)  
**State (current, under `RSP-SOURCES-V9-FREEZE1`):**
- `RSP-0: CLOSED / PASS / FROZEN`
- `RSP-1: CLOSED / PASS / PUSHED`
- `RSP-2: CLOSED / PASS / PUSHED`
- `RSP-3: CLOSED / PASS / PUSHED`
- `RSP-4: CLOSED / PASS / PUSHED`
- `RSP-5: CLOSED / PASS / PUSHED`
- `RSP-6 IMPLEMENTATION: NOT YET AUTHORIZED`
- `RSP-7 IMPLEMENTATION: NOT YET AUTHORIZED`

**State (upon verified promotion of this revision — NOT YET EFFECTIVE):**
- `RSP-0`–`RSP-5`: unchanged (already closed under V9, carried forward)
- `RSP-6 IMPLEMENTATION: AUTHORIZED / NOT YET IMPLEMENTED` (see §16)
- `RSP-7 IMPLEMENTATION: remains NOT YET AUTHORIZED — forward boundary only` (see §17)

**Most recently closed milestone:** `RSP-5 — GLB/glTF Intake, Inspection, and Minimal Source Preview` (`CLOSED / PASS / PUSHED`; see §13 below and Source 02 §2 for the full RSP-2–RSP-5 closure summary — RSP-0/RSP-1 closure detail remains in §§1-12 and their historical Closure Records below, unedited by this correction)

---

> **Reading guide (added by RSP-1E-CORR1; updated by RSP-1F; corrected by
> RSP-1F-CORR2):** §§1-6 below, and the "RSP-0 Closure Record" that follows
> them, describe the **closed RSP-0 milestone**. §§7-12 below, and the
> "RSP-1 Closure Record" that follows them, describe RSP-1's **prepared**
> closure — the alignment basis behind it,
> `RSP-SOURCES-V9-RSP1-ALIGNMENT-CANDIDATE` (now finalized as
> `RSP-SOURCES-V9-FREEZE1`), passed independent review and received explicit
> owner acceptance on 2026-09-12, but **that acceptance did not, by itself,
> make this revision canonical or close RSP-1.** Per
> `SOURCE-SET-IDENTITY.md`'s "Promotion Rule", RSP-1 closure becomes
> effective, and this revision becomes canonical, only once it completes the
> full verified promotion gate (independent review PASS → owner acceptance
> of the alignment basis → final V9 promotion-prep → exact promotion-prep
> review PASS → authorized frozen copy → strict `pnpm validate` PASS →
> owner-authorized commit → post-commit validation PASS → verified push).
> Until that gate completes, `RSP-SOURCES-V8-FREEZE1` remains current
> canonical authority, and **RSP-1 remains the current, open milestone
> under V8** — §§7-12 and the RSP-1 Closure Record below are not yet
> historical. §§1-6 and the RSP-0 Closure Record remain historical,
> describing the already-closed RSP-0 milestone; §§7-12 and the RSP-1
> Closure Record become historical, and RSP-1 closure becomes effective,
> only once verified promotion of this exact revision completes. Upon that
> verified promotion, the current milestone becomes **RSP-2 — Dependency
> Admission and Security Baseline**,
> whose scope is defined by Source 01. This source does not redefine RSP-2
> or add its own RSP-2 objective/outputs/allowed-forbidden-work/closure-
> criteria sections; those will be authored here when RSP-2 work is
> formally opened.

> **V10 reading guide addendum (added by the
> `RSP-SOURCES-V10-RSP6-7-ALIGNMENT-CANDIDATE` alignment task, 2026-09-23;
> identity/status references updated by final V10 promotion preparation,
> 2026-09-23):**
> §§1-12 above, both Closure Records, and the reading guide immediately
> above this addendum are preserved exactly as originally frozen into
> `RSP-SOURCES-V9-FREEZE1` — consistent with their own "not re-edited once
> frozen" rule, this candidate does not edit a single word of them. As a
> matter of external, immutable evidence (never by editing that text), the
> verified promotion gate they describe has since completed:
> `RSP-SOURCES-V9-FREEZE1` is the current canonical source-set authority,
> RSP-1 closure is effective, and RSP-2 through RSP-5 have since also
> closed `CLOSED / PASS / PUSHED`. For current, actively-maintained
> milestone truth, see `PROJECT-STATE.md`, `AGENTS.md` §2/§6, and this
> candidate's own Source 02 §1-§2 — all of which are updated as milestones
> close, unlike this source. §13 below adds a brief RSP-2–RSP-5 closure
> pointer; §14 opens the current milestone (the RSP-6/RSP-7 source-alignment
> phase this candidate is itself produced by); §15 records the
> prepared-texture-bake / appearance-transfer-bake boundary this phase
> clarified; §16/§17 record this candidate's *proposed* RSP-6/RSP-7
> boundaries for future authorization (they do not open RSP-6 or RSP-7); the
> closing "Source-Alignment Candidate Record" records this candidate's own
> review status. None of §§1-12, either Closure Record, or the reading guide
> above is modified by this addendum or by §§13-17.
>
> **CORR1 note (2026-09-23):** independent review of the pre-CORR1 candidate
> found this document's own top header block (above the "Reading guide")
> still carried V9 promotion-preparation-era values — current canonical
> authority stated as V8, RSP-1 stated as open, RSP-2 stated as pending
> authorization — left over unedited from the frozen V9 text this candidate
> was copied from. That header block (not §§1-12, not either Closure
> Record, not the reading guide above) was corrected by CORR1 to state
> current truth directly: `RSP-SOURCES-V9-FREEZE1` canonical, RSP-0–RSP-5
> closed, the RSP-6/RSP-7 source-alignment phase active, RSP-6/RSP-7
> implementation not yet authorized.

---

## 1. RSP-0 Objective (historical — RSP-0 is CLOSED; not the current milestone)

Create the initial canonical project source set so repository work begins from explicit product, architecture, security, dependency, data, UI, quality, and interchange boundaries.

---

## 2. RSP-0 Required Outputs (historical — RSP-0 is CLOSED; not the current milestone)

RSP-0 requires:

- `00_RSP_PROJECT_CHARTER.md`
- `01_RSP_CANONICAL_ROADMAP.md`
- `02_RSP_CURRENT_PROJECT_STATE.md`
- `03_RSP_ARCHITECTURE_AND_PACKAGE_MAP.md`
- `04_RSP_ENGINEERING_AND_REVIEW_WORKFLOW.md`
- `05_RSP_PRODUCT_DECISIONS_AND_DEFERRED_SCOPE.md`
- `06_RSP_TECHNOLOGY_DEPENDENCY_AND_LICENSE_CONTRACT.md`
- `07_RSP_REPOSITORY_COMMANDS_AND_VALIDATION.md`
- `08_RSP_CURRENT_MILESTONE.md`
- `09_RSP_SOURCE_AND_RESEARCH_INDEX.md`
- `10_RSP_TRANSLATION_DATA_AND_RECIPE_CONTRACT.md`
- `11_RSP_AESTHETIC_PROFILE_AND_QUALITY_CONTRACT.md`
- `12_RSP_WORKSPACE_UI_AND_CREATOR_FLOW_CONTRACT.md`
- `13_RSP_EXPORT_AND_RETROSTAGE_INTERCHANGE_CONTRACT.md`
- `14_RSP_SECURITY_PRIVACY_AND_UNTRUSTED_INPUT_CONTRACT.md`
- `15_RSP_FEATURE_INVENTORY_AND_SCOPE_MATRIX.md`
- `16_RSP_ASSET_SEMANTICS_NORMALIZATION_AND_PRESERVATION_CONTRACT.md`
- `17_RSP_CACHE_DERIVED_ARTIFACT_AND_WORKSPACE_STORAGE_CONTRACT.md`
- `18_RSP_PROCESSING_IR_AND_TRANSLATION_PIPELINE_CONTRACT.md`
- `19_RSP_RETROSTAGE_AESTHETIC_HANDOFF_AND_PARITY_CONTRACT.md`
- `SOURCE-SET-IDENTITY.md`
- `RSP-0-CORR1-CHANGELOG.md`
- `RSP-0-CORR2-CHANGELOG.md`
- `RSP-0-FINAL-ALIGNMENT-CHANGELOG.md`
- `RSP-0-MASKED-MOTION-ALIGNMENT-CHANGELOG.md`
- `RSP-0-MOTION-HANDOFF-HARDENING-CHANGELOG.md`
- `RSP-0-FINAL-FREEZE-CLEANUP-CHANGELOG.md`
- `RSP-0-CORR1-MECHANICAL-VALIDATION.md`
- `RSP-0-CORR2-MECHANICAL-VALIDATION.md`
- `RSP-0-FINAL-ALIGNMENT-MECHANICAL-VALIDATION.md`
- `RSP-0-MASKED-MOTION-MECHANICAL-VALIDATION.md`
- `RSP-0-MOTION-HANDOFF-HARDENING-MECHANICAL-VALIDATION.md`
- `RSP-0-FINAL-FREEZE-CLEANUP-MECHANICAL-VALIDATION.md`
- `SOURCE-MANIFEST.tsv`
- consolidated master source bundle.

---

## 3. RSP-0 Allowed Work (historical — RSP-0 is CLOSED; not the current milestone)

- source authoring,
- source consistency review,
- authority mapping,
- open-decision registration,
- preservation of historical bootstrap input.

---

## 4. RSP-0 Forbidden Work (historical — RSP-0 is CLOSED; not the current milestone)

RSP-0 does not authorize:

- dependency installation,
- repository implementation,
- UI coding,
- translation algorithm coding,
- package-format implementation,
- RetroStage Maker source changes,
- Git history claims,
- release claims.

---

## 5. RSP-0 Closure Criteria (historical — RSP-0 is CLOSED; already satisfied)

RSP-0 may close when:

1. all required Source 00–19 files exist,
2. source authorities do not materially conflict,
3. all known unresolved decisions are marked open/deferred rather than silently guessed,
4. asset semantics/preservation and cache/storage lifecycle have explicit authorities,
5. compressed-source decode vs output-cooking policy is consistent,
6. source-resource-graph identity is represented,
7. roadmap worker/preview ordering is internally consistent,
8. CORR1/CORR2, final semantic-alignment, V5 masked-motion, V6 motion-handoff, and V7 final-freeze-cleanup findings have been independently re-reviewed,
9. no source claims physical code that has not been inspected,
10. the manifest hashes distributed source artifacts under the documented rule,
11. historical bootstrap and V1/V2/V3/V4/V5/V6 source-set history are preserved,
12. owner accepts the corrected set.

---

## 6. RSP-0→RSP-1 Handoff (historical — already executed)

After RSP-0 closure, RSP-1 should receive:

- complete source pack,
- desired repository owner/account,
- approved repository name,
- chosen local workspace path,
- explicit authorization to create/bootstrap the repository.

RSP-1 must not reinterpret the product boundary merely to simplify implementation.


---

## RSP-0 Closure Record (historical — RSP-0 is CLOSED; not the current milestone)

`RSP-0 — Canonical Source Foundation` is:

```text
CLOSED
PASS
FROZEN
```

Frozen source-set revision:

`RSP-SOURCES-V8-FREEZE1`

Closure basis:

- V7 independent freeze verification: PASS,
- no rebuild-class P0,
- no unresolved P1 freeze blocker,
- V7 cleanup targeted validation: PASS,
- owner acceptance: 2026-09-10.

RSP-0 must not be reopened merely to add later implementation detail.

Future discoveries are handled through the normal source-alignment/change-control process and the milestone that owns the implementation.

---

## 7. RSP-1 Objective (RSP-1 remains the current milestone under V8 until verified promotion; closure-prepared, becomes historical/closed only after verified promotion)

Establish the real, physical, reproducible repository: a separate GitHub
repository on `main`, a pinned Node/pnpm toolchain, a minimal Electron+React
desktop shell, and one headless shared-contracts package — proven to build,
test, and launch identically from a fresh clean clone, without implementing
any product/domain functionality.

## 8. RSP-1 Required Outputs (RSP-1 remains the current milestone under V8 until verified promotion; closure-prepared, becomes historical/closed only after verified promotion)

- separate repository + remote (`https://github.com/caosvein/RetroStage-Prep.git`),
- pinned Node (24.21.x) / pnpm (12.3.4) baseline,
- `apps/desktop` Electron + React shell (RSP-1B),
- `packages/contracts` headless shared contracts (RSP-1C),
- reproducible `install`/`dev`/`typecheck`/`lint`/`test`/`build`/`validate`
  commands, proven from a clean clone (RSP-1D),
- a physical repository-command record and a recorded Source 07
  alignment-gap disclosure (RSP-1D),
- this source-set alignment (RSP-1E, finalized as `RSP-SOURCES-V9-FREEZE1`
  by RSP-1F/RSP-1F-CORR2): independent review PASSED and the owner accepted
  it as the RSP-1 alignment basis on 2026-09-12; it becomes canonical, and
  this closure becomes effective, only once it completes the full verified
  promotion gate (see `SOURCE-SET-IDENTITY.md`'s "Promotion Rule").

## 9. RSP-1 Allowed Work (RSP-1 remains the current milestone under V8 until verified promotion; closure-prepared, becomes historical/closed only after verified promotion)

Repository/toolchain bootstrap, desktop shell scaffolding, one headless
contracts package, dependency admission for exactly those two surfaces,
reproducibility proof, and source-alignment documentation/candidate-building.

## 10. RSP-1 Forbidden Work (RSP-1 remains the current milestone under V8 until verified promotion; closure-prepared, becomes historical/closed only after verified promotion)

Product/domain implementation (asset processing, translation, UI beyond the
shell, export), additional packages beyond `packages/contracts`, packaging/
release tooling, RSP-2 security/worker systems, RetroStage Maker bridge work,
and any edit to `governance/frozen/rsp-0-v8-freeze1/**`.

## 11. RSP-1 Closure Criteria (RSP-1 remains the current milestone under V8 until verified promotion; closure-prepared, becomes historical/closed only after verified promotion; not all criteria yet satisfied — criterion 6 becomes satisfied automatically upon verified promotion)

RSP-1 may close when:

1. the repository, branch, and remote physically exist,
2. the toolchain baseline is pinned and reproducible,
3. the desktop shell and contracts package build/test/lint/typecheck clean,
4. a clean clone reproduces install/validate/build/desktop-launch identically,
5. physical repository commands are recorded from real evidence,
6. Source 07's physical-truth alignment (the real repository-commands/
   validation content) exists in an **accepted canonical source-set
   revision** — a merely pending candidate, or a gap left "explicitly
   recorded as open," does **not** satisfy this criterion,
7. independent review of that source-set revision returns PASS, and the
   owner gives **explicit acceptance** of it — review passing alone does
   not satisfy this criterion; owner acceptance is always required.

Criteria 1-5 were PASS as of `33e72f00e682e6ef16f4672026bd14f6864af071`.
Criterion 7 is satisfied: independent review of
`RSP-SOURCES-V9-RSP1-ALIGNMENT-CANDIDATE` returned PASS, and the owner gave
explicit acceptance of it as the RSP-1 alignment basis on 2026-09-12.

**As of this promotion-prep snapshot (2026-09-12), criterion 6 is not yet
satisfied:** that acceptance made this revision the accepted alignment
basis, authorized for final V9 promotion preparation, but it does not, by
itself, make the alignment exist in an **accepted canonical source-set
revision** — canonical status requires this exact revision
(`RSP-SOURCES-V9-FREEZE1`) to complete the full verified promotion gate
defined in `SOURCE-SET-IDENTITY.md`'s "Promotion Rule" (independent review
PASS → owner acceptance of the alignment basis → final V9 promotion-prep →
exact promotion-prep review PASS → authorized frozen copy → strict
`pnpm validate` PASS → owner-authorized commit → post-commit validation
PASS → verified push).

**Criterion 6 becomes satisfied automatically, with no further edit to this
frozen text, once this exact revision completes step 9 (verified push) of
that gate.** At that point criteria 1-7 are all satisfied and RSP-1 formal
closure is effective. Whether that has happened is never decided by
editing this sentence after the fact — this text is not re-edited once
frozen — but is determined from external, immutable evidence: the Git
history of `governance/frozen/rsp-1-v9-freeze1/`, the recorded strict
`pnpm validate` result against it, and the verified `origin/main` push
record.

As of promotion-prep / before the verified promotion gate executes:
criteria 1-5 and 7 are satisfied; criterion 6 is pending; **not all seven
criteria are yet satisfied**, and RSP-1 formal closure is accordingly
**prepared, not effective**. `RSP-1 — Repository Bootstrap` is prepared to
finalize under the identity `RSP-SOURCES-V9-FREEZE1` as `CLOSED / PASS`,
effective only once this exact revision completes the full verified
promotion gate above — that gate, including the mechanical archival copy
into `governance/frozen/rsp-1-v9-freeze1/`, is the closure-authority gate
itself, not repository hygiene. As of promotion-prep / before that gate
executes, `RSP-SOURCES-V8-FREEZE1` remains current canonical authority and
RSP-1 remains the current, open milestone under it.

## 12. RSP-1→RSP-2 Handoff (not yet executed; RSP-2 becomes authorized active/next only upon verified promotion of this revision — NOT YET EFFECTIVE)

RSP-2 roadmap scope is defined by Source 01 (`RSP-2 — Dependency Admission
and Security Baseline`); it is not yet started/implemented. Upon verified
promotion of this revision and effective RSP-1 formal closure, RSP-2 will
receive:

- the accepted, finalized source-set revision (`RSP-SOURCES-V9-FREEZE1`,
  finalized from `RSP-SOURCES-V9-RSP1-ALIGNMENT-CANDIDATE`),
- the proven repository/toolchain/shell/contracts baseline,
- Source 01's existing RSP-2 scope definition, unchanged by this source.

This source does not start RSP-2, does not redefine its scope, and does not
authorize any RSP-2 implementation work. RSP-2's own objective/outputs/
allowed-forbidden-work/closure-criteria sections will be authored here when
RSP-2 work is formally opened.

---

## RSP-1 Closure Record (RSP-1 remains the current, open milestone under V8 until verified promotion; closure PREPARED here as of this promotion-prep snapshot — effective only upon verified promotion of this revision, NOT YET EFFECTIVE; added by V9 RSP-1-alignment candidate, updated by RSP-1E-CORR1, finalized by RSP-1F, promotion-gate-corrected by RSP-1F-CORR2, promotion-effectivity-hardened by RSP-1F-CORR4)

`RSP-1 — Repository Bootstrap` status, as of this promotion-prep snapshot
(2026-09-12):

```text
RSP-1 PHYSICAL IMPLEMENTATION/VALIDATION CRITERIA: PASS
RSP-1 CANONICAL ALIGNMENT CONTENT: ACCEPTED AS ALIGNMENT BASIS (RSP-SOURCES-V9-FREEZE1) — NOT YET CANONICAL AS OF THIS SNAPSHOT
RSP-1 FORMAL CLOSURE: PREPARED AS OF THIS SNAPSHOT — BECOMES CLOSED / PASS AUTOMATICALLY, WITH NO FURTHER EDIT TO THIS TEXT, ONCE THIS EXACT REVISION COMPLETES THE VERIFIED PROMOTION GATE BELOW
```

This status block describes the promotion-prep snapshot only and is not
re-edited after this revision is frozen, reviewed, validated, committed,
or pushed. Whether the verified promotion gate below has since completed —
and therefore whether `RSP-SOURCES-V9-FREEZE1` is canonical and RSP-1
closure is effective — is determined from external, immutable evidence
(the Git history of `governance/frozen/rsp-1-v9-freeze1/`, the recorded
strict `pnpm validate` result against it, and the verified `origin/main`
push record), never by editing this frozen source.

Basis for PASS (physical implementation/validation):

- separate repository, primary branch, pnpm/Node baseline — PASS,
- Electron/React desktop shell (RSP-1B) — PASS,
- headless `packages/contracts` boundary (RSP-1C) — PASS,
- test/lint/typecheck/build — PASS (10/10 tests),
- remote backup on GitHub — PASS,
- clean-clone reproducibility (fresh clone, frozen-lockfile install,
  `pnpm validate`, `pnpm dev` desktop launch) — PASS, at commit
  `33e72f00e682e6ef16f4672026bd14f6864af071` (RSP-1D FINAL).

Basis for "canonical alignment content: ACCEPTED":

- Source 01 requires repository commands recorded in Source 07 for RSP-1
  exit; Source 04 requires source alignment before closure. Frozen Source 07
  (`governance/frozen/rsp-0-v8-freeze1/07_RSP_REPOSITORY_COMMANDS_AND_VALIDATION.md`)
  is immutable and still carries its pre-repository §7 placeholder — it was
  never, and will never be, edited in place,
- the accepted revision (`RSP-SOURCES-V9-RSP1-ALIGNMENT-CANDIDATE`,
  finalized as `RSP-SOURCES-V9-FREEZE1`) supplied the missing alignment
  content directly: §7 of this source's own
  `07_RSP_REPOSITORY_COMMANDS_AND_VALIDATION.md` records the real,
  physically proven repository commands and validation state. No further
  source-alignment authoring was outstanding for RSP-1.

Basis for formal closure being PREPARED (not yet effective):

- the `RSP-SOURCES-V9-RSP1-ALIGNMENT-CANDIDATE` candidate was source
  change-control output, not canonical authority by itself. Per `AGENTS.md`
  §11/§12 and `SOURCE-SET-IDENTITY.md`'s "Promotion Rule" (corrected by
  RSP-1F-CORR2 from the former "Candidate Rule"), independent review PASS
  plus explicit owner acceptance make a revision the **accepted alignment
  basis**, authorized for final V9 promotion preparation — **they do not,
  by themselves, make it canonical**,
- both conditions occurred on 2026-09-12: independent review PASS, and
  explicit owner acceptance of the alignment basis,
- RSP-1F then finalized that accepted content as `RSP-SOURCES-V9-FREEZE1`
  and prepared it for promotion; RSP-1F-CORR2 corrected this record to
  state the remaining gate explicitly,
- therefore: physical criteria are PASS, the alignment content this closure
  needs is accepted in the final-promotion-prepared revision, and RSP-1
  formal closure is **prepared** — `RSP-1 — Repository Bootstrap` will be
  `CLOSED / PASS` **once `RSP-SOURCES-V9-FREEZE1` completes the full
  verified promotion gate**: mechanical archival copy into
  `governance/frozen/rsp-1-v9-freeze1/`, strict `pnpm validate` PASS against
  that frozen copy, owner-authorized commit, post-commit validation PASS,
  and verified push. As of this promotion-prep snapshot / before the
  verified promotion gate executes, none of that has executed yet; it
  requires explicit Git authorization and is reserved for a future task.
  Until it completes, `RSP-SOURCES-V8-FREEZE1` remains current canonical
  authority and RSP-1 remains the current, open milestone under it.

Upon verified promotion, RSP-2 becomes the authorized current/next
milestone; it has not started, and no RSP-2 implementation task is
authorized by this source, before or after promotion.

---

## 13. RSP-2 Through RSP-5 — Closure Pointer (added by V10 RSP-6/RSP-7 alignment candidate)

RSP-2 through RSP-5 have each since closed `CLOSED / PASS / PUSHED`. This
source does not restate their individual objective/outputs/allowed-
forbidden-work/closure-criteria detail — that belongs to the milestone task
that opened each one, plus `AGENTS.md` §2 and `PROJECT-STATE.md`, which
remain the actively-maintained record of exact closure commits and package
ownership. For orientation only, the milestone titles (per Source 01) are:

- `RSP-2 — Dependency Admission and Security Baseline`: `CLOSED / PASS / PUSHED`
- `RSP-3 — Prep Canonical Data Foundation`: `CLOSED / PASS / PUSHED`
- `RSP-4 — Source Identity and Non-Destructive Recipe Foundation`: `CLOSED / PASS / PUSHED`
- `RSP-5 — GLB/glTF Intake, Inspection, and Minimal Source Preview`: `CLOSED / PASS / PUSHED` (final validated baseline: 765/765 tests PASS)

This source does not add RSP-2 through RSP-5's own §-numbered
objective/outputs/allowed-forbidden-work/closure-criteria sections, which
were never authored here (they closed under implementation-task records
rather than this source's RSP-0/RSP-1-style long-form sections). Source 02
§2 carries the fuller physical-implementation summary.

## 14. Current Milestone: RSP-6/RSP-7 Source-Alignment Phase (Pre-Implementation) (added by V10 RSP-6/RSP-7 alignment candidate)

This phase is itself the milestone this candidate was produced under. It is
**not** RSP-6 or RSP-7 implementation; it is the "dedicated canonical
source-alignment phase" `AGENTS.md` §2 requires before RSP-6 can be
authorized.

### 14.1 Objective

Produce a reviewed, non-canonical V10 source-set candidate
(`RSP-SOURCES-V10-RSP6-7-ALIGNMENT-CANDIDATE`) that aligns Sources 00–19
with RSP-6 (static geometry translation) and RSP-7 (texture/color
translation) direction — incorporating the GitHub deep-scan research
addendum, permitted MIT reference repositories, and observed-behavior-only
review of two proprietary creator tools (Pixel8r, PSX Retro Tools) — before
RSP-6 or RSP-7 implementation is authorized. This is the reason this
candidate exists (see Source 02 §6, risk 1).

### 14.2 Required Outputs

- the changed-sources set: 01, 02, 05, 08 (this source), 09, 11, 15, 18,
- unchanged carry-forward of Sources 00, 03, 04, 06, 07, 10, 12, 13, 14, 16,
  17, 19, byte-identical to `RSP-SOURCES-V9-FREEZE1`,
- a `governance/candidates/source-set-v10-rsp6-7-alignment-candidate/`
  package: `README.md`, `SOURCE-SET-IDENTITY.md`, `SOURCE-MANIFEST.tsv`,
  `RSP_CANONICAL_SOURCES_MASTER_BUNDLE.md`, a task changelog, and a
  mechanical-validation record,
- a chat-delivered alignment report in the format the governing task prompt
  specifies.

### 14.3 Allowed Work

Source authoring/editing limited to Sources 00–19 candidate content,
candidate-package assembly, research review conducted per the licensing
boundaries in Source 06 and Source 09 §4A, and governance validation that
does not mutate `governance/frozen/**`.

### 14.4 Forbidden Work

- RSP-6 implementation,
- RSP-7 implementation,
- editing `governance/frozen/rsp-0-v8-freeze1/**` or
  `governance/frozen/rsp-1-v9-freeze1/**`,
- admitting any new dependency,
- copying, decompiling, or reverse-engineering Pixel8r or PSX Retro Tools
  source (Source 05 PD-054),
- declaring this candidate canonical or frozen,
- promoting this candidate into `governance/frozen/**`.

### 14.5 Closure Criteria

This phase closes (i.e. this candidate becomes eligible for promotion to a
future `RSP-SOURCES-V10-FREEZE1`) when:

1. independent review of this candidate returns PASS,
2. the owner gives explicit acceptance of it as the RSP-6/RSP-7 alignment
   basis,
3. the same verified promotion gate structure used for V9 (§11 above)
   — mechanical archival copy into `governance/frozen/`, strict validation
   PASS against the frozen copy, owner-authorized commit, post-commit
   validation PASS, verified push — completes for this exact revision.

Until that gate completes, `RSP-SOURCES-V9-FREEZE1` remains current
canonical authority, and RSP-6/RSP-7 implementation remains unauthorized
regardless of this candidate's review outcome. This source does not itself
authorize, schedule, or precommit to that promotion.

## 15. Bake Semantics: Prepared Texture Bake vs. Appearance-Transfer Bake (added by V10 RSP-6/RSP-7 alignment candidate)

This section is the milestone-level anchor for a distinction this alignment
task was specifically asked to clarify (see Source 05 PD-052/PD-053, Source
11 §35/§35A, Source 18 §30 for the fuller definitions):

- a **prepared texture bake** (RSP-7 in-scope) applies deterministic
  resampling, palette/dither, texture-role-aware color-vs-data handling,
  alpha/cutout safety, and mask-driven local retroization to a source
  texture's *own existing* UV/topology mapping;
- a **high→low appearance-transfer bake** (RSP-15-owned, `DEFERRED /
  EXPLICITLY TRACKED`) instead bakes appearance from a high-detail source
  onto a *different* topology/UV layout, and is gated by the evidence-based
  promotion criterion in Source 11 §26.

RSP-7's first loop produces the former only. Nothing in this candidate
promotes, schedules, or begins implementation of the latter.

## 16. RSP-6 — Static Geometry Translation — Proposed Boundary (added by V10 candidate; NOT AUTHORIZED)

This section records the source-alignment outcome for RSP-6 so that, when
RSP-6 is separately authorized as the current milestone, its milestone
contract begins from an already-aligned boundary rather than a blank one.
It is descriptive/preparatory only and does not itself open RSP-6; RSP-6
remains unauthorized per `AGENTS.md` §2 and per §14.4 above.

### 16.1 Proposed Objective

Translate static (non-skinned, non-deforming) source geometry into a
PS1/early-PS2-inspired retro silhouette via a small named candidate ladder
(`Conservative`/`Balanced`/`Aggressive`; Source 05 PD-051, Source 11 §30),
built meshoptimizer-first (Source 05 PD-057), while treating silhouette,
thin-part, and UV/material-boundary preservation as first-class constraints
rather than incidental side effects of a single simplification ratio
(Source 11 §31).

### 16.2 Proposed Required Outputs (when authorized)

- candidate-ladder-driven simplification integrated with the existing
  meshoptimizer core candidate (Source 05 TD-004),
- silhouette-preservation and thin-part-protection diagnostics,
- UV-seam/material-boundary-aware decimation behavior,
- a governed `Geometry Precision` quantization control
  (`High`/`Medium`/`Coarse`) exposed through the resolved recipe (Source
  10),
- preservation gates able to block or flag a candidate result that damages
  a protected region,
- richer per-asset geometry diagnostics feeding the information-budget
  model (Source 05 PD-031).

### 16.3 Proposed Allowed Work (when authorized)

Geometry simplification/decimation tuning and integration built on the
current meshoptimizer capability surface; diagnostics; preservation-gate
implementation; candidate-ladder parameter exposure.

### 16.4 Proposed Forbidden Work (explicit deferrals — unchanged by this candidate)

- UV atlas regeneration / re-unwrapping (`xatlas` remains Source 05 TD-012
  deferred),
- boolean/CSG mesh repair (`Manifold` remains Source 05 TD-013
  conditional),
- skinned/deforming-mesh production simplification,
- high→low appearance-transfer bake (§15 above; Source 05 PD-052/PD-053;
  remains RSP-15/Source 11 §26 gated),
- tangent regeneration beyond what Source 18's existing stage model already
  assigns,
- admission of a second mesh-simplification dependency without
  golden-corpus evidence (Source 05 PD-057).

### 16.5 Proposed Closure Criteria (to be authored when RSP-6 is formally opened)

Must include golden-corpus evidence that each candidate-ladder tier
preserves silhouette/thin-part/UV-boundary integrity within the tolerances
Source 11 §31 defines. Not authored in full here, consistent with §7-§12's
own precedent of leaving a milestone's closure criteria to be written when
that milestone formally opens.

## 17. RSP-7 — Texture and Color Translation — Forward Boundary (added by V10 candidate; NOT AUTHORIZED)

Primitives and direction only. Does not open RSP-7; RSP-7 remains
unauthorized per `AGENTS.md` §2 and per §14.4 above.

### 17.1 Proposed Objective

Translate source texture/color content into a PS1/early-PS2-inspired retro
appearance via the same candidate-ladder direction (Source 05 PD-051),
operating strictly within the prepared-texture-bake boundary defined in §15
above — never the deferred appearance-transfer bake.

### 17.2 Proposed Required Outputs (when authorized)

- multi-resolution and palette candidate generation,
- texture-role-aware processing wired to the existing color-vs-data channel
  semantics (Source 16 §7 — reused, not duplicated; Source 11 §35A),
- deterministic resampling and dither controls with perceptual-color
  awareness,
- dark-detail preservation behavior (Source 11 §32),
- alpha/cutout safety modes (Source 11 §33),
- mask-driven local retroization built on the existing masked-texture-bake
  direction (Source 05 PD-038, extended by Source 11 §29/§34),
- texel-density diagnostics feeding the information-budget model (Source 11
  §35B).

### 17.3 Proposed Allowed Work (when authorized)

Resampling/palette/dither implementation against the existing UPNG.js/
Color.js/Pica candidate set (Source 05 TD-005/TD-007/TD-008); texture-role
classification wiring; alpha-safety and dark-detail diagnostics; mask-driven
modulation built on the existing Source 10 §6A `TextureMaskDescriptor` and
Source 05 PD-038 bounded masked-bake contract.

### 17.4 Proposed Forbidden Work (explicit deferrals — unchanged by this candidate)

- high→low appearance-transfer bake (§15 above),
- geometry-derived masks (curvature/AO/position bakes) — remain gated by
  appearance-transfer/baking capability per PD-038,
- full material flattening,
- automatic face/feature detection,
- manual texture painting,
- admission of `image-q` or any other new palette/quantization dependency
  without a separate Source 06 admission decision (Source 09 §4A).

### 17.5 Proposed Closure Criteria (to be authored when RSP-7 is formally opened)

Not authored in full here, consistent with §7-§12's own precedent.

---

## Source-Alignment Candidate Record (added by V10 RSP-6/RSP-7 alignment candidate; updated 2026-09-23 by final V10 promotion preparation)

`RSP-SOURCES-V10-RSP6-7-ALIGNMENT-CANDIDATE` / finalized as
`RSP-SOURCES-V10-FREEZE1` status, as of final V10 promotion preparation
(2026-09-23):

```text
CANDIDATE AUTHORING: COMPLETE
INDEPENDENT REVIEW: PASS (FINAL INDEPENDENT REVIEW: PASS, on the CORR2 candidate)
OWNER ACCEPTANCE: GIVEN — owner accepted the CORR2 candidate, aggregate
  digest 3599d01d9ea20a3be29ac7ac9829b1d12fa61a62f38b0a11fee046c0644678c5,
  as the RSP-6/RSP-7 alignment basis, and authorized proceeding into the
  V10 freeze/promotion phase
FINAL V10 PROMOTION PREPARATION: COMPLETE (this revision, RSP-SOURCES-V10-FREEZE1)
PROMOTION TO RSP-SOURCES-V10-FREEZE1 (verified push): NOT YET EXECUTED —
  remaining gate steps: exact promotion-prep review, authorized frozen
  copy, strict `pnpm validate` PASS, owner-authorized commit, post-commit
  validation, verified push
RSP-6 IMPLEMENTATION: NOT YET AUTHORIZED (becomes AUTHORIZED / NOT YET
  IMPLEMENTED only upon verified promotion of this revision)
RSP-7 IMPLEMENTATION: NOT YET AUTHORIZED (remains future scope; not
  authorized by this revision or by V10 promotion)
CURRENT CANONICAL AUTHORITY: RSP-SOURCES-V9-FREEZE1 (UNCHANGED, UNMODIFIED
  BY THIS REVISION, UNTIL VERIFIED PROMOTION COMPLETES)
```

This revision does not close the RSP-6/RSP-7 source-alignment phase
described in §14 — that phase closes only once §14.5's criteria are met,
which is a separate question from RSP-6 authorization. It does not itself
promote to canonical — see this folder's `README.md` and
`SOURCE-SET-IDENTITY.md` "Promotion Rule" for the remaining gate steps.
