# RSP-1E Changelog — RSP-SOURCES-V9-RSP1-ALIGNMENT-CANDIDATE

**Task:** RSP-1E — Canonical Source Alignment Candidate for RSP-1 Closure
**Baseline repository state:** `main` / `33e72f00e682e6ef16f4672026bd14f6864af071`
**Predecessor revision:** `RSP-SOURCES-V8-FREEZE1` (unchanged; preserved bit-for-bit)
**Status:** CANDIDATE — pending independent review and owner acceptance. Not canonical.

## Nature of this change

This is source change-control, not repository implementation. It produces a
new, separately-identified source-set revision that aligns 6 of the 20
canonical sources with physical facts RSP-1 has already proven, without
editing any file inside `governance/frozen/rsp-0-v8-freeze1/**` in place.

## Files changed vs V8 (6 of 20)

### `02_RSP_CURRENT_PROJECT_STATE.md` — full rewrite
Replaces the pre-repository placeholder state with the real, physically
proven current state: repository exists at the stated remote on `main`;
Node 24.21.0 / pnpm 12.3.4 toolchain in physical use; `apps/desktop` and
`packages/contracts` are the only physically established packages; the
full physically proven command set (install/typecheck/lint/test/build/
validate/dev) and its results; clean-clone reproducibility PASS at
`33e72f00e682e6ef16f4672026bd14f6864af071`; the package/release command is
NOT ESTABLISHED in RSP-1; RSP-2 not yet implemented. Also records the
RSP-1D-CORR1 lockfile-importer risk finding (an unchanged `pnpm-lock.yaml`
byte-for-byte is not sufficient proof that no workspace-member registration
is missing) as a new risk item.

### `03_RSP_ARCHITECTURE_AND_PACKAGE_MAP.md` — header + new §3.1 inserted
All 20 original sections are unchanged. A new "§3.1 Physical Topology
Status" subsection is inserted directly after the existing candidate
topology tree (§3), stating plainly that only `apps/desktop` and
`packages/contracts` are physically created; every other package shown
elsewhere in this source remains an unbuilt candidate, not yet established.

### `06_RSP_TECHNOLOGY_DEPENDENCY_AND_LICENSE_CONTRACT.md` — header + new §20 appended
All 19 original sections are unchanged. A new "§20 RSP-1 Physical Admission
Status" section is appended, listing the dependencies and tooling actually
in physical use in `apps/desktop`/`packages/contracts` today (Electron,
React, Vite/Rolldown, TypeScript, ESLint, Node's built-in test runner),
explicitly reconciling the already-reviewed Electron/Rolldown native-binary
evidence, and stating which candidate dependencies elsewhere in this source
are NOT yet physically admitted.

### `07_RSP_REPOSITORY_COMMANDS_AND_VALIDATION.md` — header + §7 replaced
Sections 1-6 and 8-17 are unchanged. The former placeholder "§7 Future
Physical Truth Section" is replaced by "§7 Physical Truth Section
(established by RSP-1)", recording the exact, physically proven repository
commands (install / `--frozen-lockfile` / typecheck / lint / test / build /
validate / dev) and their real results, matching
`docs/repository/RSP-1_PHYSICAL_COMMANDS.md`, including the explicit
statement that the package/release command is NOT ESTABLISHED in RSP-1.
This is the one change that, on acceptance, removes RSP-1's sole formal
closure blocker.

### `08_RSP_CURRENT_MILESTONE.md` — header + §7-§12 and closure record appended
The original content (ending in the RSP-0 Closure Record) is unchanged. Six
new sections are appended: §7 RSP-1 Objective, §8 RSP-1 Required Outputs,
§9 RSP-1 Allowed Work, §10 RSP-1 Forbidden Work, §11 RSP-1 Closure Criteria,
§12 RSP-2 Handoff — followed by an "RSP-1 Closure Record" section stating
verbatim `RSP-1 physical implementation/validation criteria: PASS` and
`RSP-1 formal closure: BLOCKED ONLY BY SOURCE-07 ALIGNMENT`, mirroring
`docs/repository/RSP-1_CLOSURE.md`.

### `09_RSP_SOURCE_AND_RESEARCH_INDEX.md` — header + revision-history entry appended
All 8 original sections are unchanged. A new
`### \`RSP-SOURCES-V9-RSP1-ALIGNMENT-CANDIDATE\`` entry is appended to the
end of §8 "Source-Set Revision History", following the same narrative
pattern as every prior V1-V8 entry: name, confirmation that no new numbered
source authority was added, what changed and why, and this candidate's
provisional (not-yet-accepted) status — explicitly noting this is the first
revision produced during RSP-1 rather than during RSP-0.

## Files NOT changed (14 of 20, byte-identical to V8)

`00`, `01`, `04`, `05`, `10`, `11`, `12`, `13`, `14`, `15`, `16`, `17`, `18`,
`19` — no concrete contradiction was found requiring any change to these
sources, per the task's explicit instruction to leave them alone absent
such a contradiction. Byte-identity is confirmed by direct SHA-256
recomputation (see `RSP-1E-MECHANICAL-VALIDATION.md` and
`SOURCE-SET-IDENTITY.md`), not by assumption — these files were produced by
a filesystem copy from `governance/frozen/rsp-0-v8-freeze1/` and were never
opened for editing.

## What this candidate does NOT do

- Does not modify any file inside `governance/frozen/rsp-0-v8-freeze1/**`.
- Does not change product semantics, roadmap order, architecture intent, UI
  contracts, processing contracts, or future milestone scope.
- Does not declare RSP-1 formally closed, and does not start RSP-2.
- Is not auto-promoted to canonical authority. It is a candidate pending
  independent review (ChatGPT, per `AGENTS.md` §11) and explicit owner
  acceptance.
- Was not staged, committed, or pushed as part of producing it.

## Digest (as originally produced by RSP-1E, superseded below by RSP-1E-CORR1)

Recomputed under the same documented algorithm used for V8
(`tools/governance/verify-frozen-sources.ts:computeVerification()`, pointed
at this candidate directory instead of the frozen directory):

**Candidate aggregate digest (pre-CORR1):** `1dbd92f190a6cb88c78a66147a7ea3e7464051af7b0985f0b8012e1ae57874df`

See `SOURCE-SET-IDENTITY.md` for the current, post-CORR1 per-file identity
table and digest.

---

## RSP-1E-CORR1 — Current-Milestone and Closure-State Consistency

**Task:** RSP-1E-CORR1 — a narrow correction to this same candidate (still
`RSP-SOURCES-V9-RSP1-ALIGNMENT-CANDIDATE`; no new revision name was minted,
since this corrects the candidate before acceptance rather than superseding
an already-accepted revision). Modifies only this candidate. Frozen V8 was
not touched (re-verified unchanged before and after, digest
`860fb22101d5a88f6203e91aa128558fb30ede331c949f53e05a009f36bc0bf9`).

### What was wrong

1. Source 08's §§1-6 and RSP-0 Closure Record (the pre-existing V8 content)
   had no explicit "this is historical/closed, not current" marking. Read
   inside a document titled "Current Milestone" whose active milestone is
   RSP-1, they could be mistaken for describing the current milestone
   instead of the already-closed RSP-0 milestone.
2. The candidate stated `RSP-1 formal closure: BLOCKED ONLY BY SOURCE-07
   ALIGNMENT` in several places (Source 08's header/closure record, Source 09's
   revision-history entry, `SOURCE-SET-IDENTITY.md`), even though this very
   candidate's own Source 07 §7 already supplies that alignment content. The
   phrasing conflated "alignment content not yet written" (no longer true)
   with "candidate not yet canonically accepted" (still true).
3. Source 02 §4 "Current Risks" still carried the resolved RSP-1D-CORR1
   lockfile-importer finding worded as an "additional risk," inside a
   section otherwise reserved for genuinely open, forward-looking risks —
   ambiguous despite already saying "Corrected."

### What changed

- **Source 08:** added a reading-guide note plus explicit
  "(historical — RSP-0 is CLOSED; not the current milestone)" /
  "(historical — already executed; RSP-1 is now underway)" suffixes on
  §§1-6 and the RSP-0 Closure Record heading. Replaced the single-line
  `BLOCKED ONLY BY SOURCE-07 ALIGNMENT` state everywhere in this file with
  the three-way distinction:
  `RSP-1 physical implementation/validation criteria: PASS` /
  `RSP-1 canonical alignment content: COMPLETE IN THIS CANDIDATE` /
  `RSP-1 formal closure: PENDING INDEPENDENT REVIEW AND OWNER ACCEPTANCE`.
  Rewrote the "RSP-1 Closure Record" section's reasoning to explain that
  closure is pending on this candidate's own not-yet-canonical status, not
  on any remaining unaligned source.
- **Source 02:** applied the same three-way state distinction in the header
  and in §5/§6. Removed the lockfile-importer item from §4 "Current Risks"
  and moved it into a new §7 "Resolved Reproducibility Regression
  (historical evidence)" — explicitly not a current risk.
- **Source 09:** updated the Source 08 bullet in the
  `RSP-SOURCES-V9-RSP1-ALIGNMENT-CANDIDATE` revision-history entry to
  describe the CORR1 restructuring and drop the retired phrasing; updated
  the entry's own status block to the three-way distinction.
- **SOURCE-SET-IDENTITY.md, SOURCE-MANIFEST.tsv,
  RSP_CANONICAL_SOURCES_MASTER_BUNDLE.md:** regenerated to reflect the new
  file contents/hashes (only 02, 08, 09 changed hash again; 03, 06, 07 are
  untouched by this correction and keep their RSP-1E hashes; 00, 01, 04, 05,
  10-19 remain byte-identical to V8).
- **This file and `RSP-1E-MECHANICAL-VALIDATION.md`:** updated in place
  (this section) rather than issued as a separately named CORR1 changelog,
  since this is a pre-acceptance correction to the same candidate revision,
  not a new revision superseding an accepted one.

### Digest (current, post-CORR1)

Recomputed with the same `computeVerification()` function, pointed at this
candidate directory after the CORR1 edits above. Confirmed: exactly 3 of 20
files changed hash again (`02`, `08`, `09`); `03`, `06`, `07` keep their
original RSP-1E hashes (untouched by this correction); `00`, `01`, `04`,
`05`, `10`-`19` remain byte-identical to V8. Frozen V8 was re-verified
unchanged (`860fb22101d5a88f6203e91aa128558fb30ede331c949f53e05a009f36bc0bf9`).

**Candidate aggregate digest:** `40a26d76cd2bc5d04e1b25ded406871eae382a0f85c9a75ed7b9b9cb1654183d`

See `SOURCE-SET-IDENTITY.md` for the full, current per-file identity table.


---

## RSP-1E-CORR2 — Exact Review Consistency Repair

**Task:** RSP-1E-CORR2, a second narrow correction to this same candidate
(still `RSP-SOURCES-V9-RSP1-ALIGNMENT-CANDIDATE`; no new revision name was
minted). Frozen V8 was re-verified unchanged before and after
(`860fb22101d5a88f6203e91aa128558fb30ede331c949f53e05a009f36bc0bf9`).

### Findings corrected (from independent review)

1. **RSP-2 wording (Sources 02, 08).** Both sources claimed RSP-2 is "not
   yet defined" or "has no defined scope" — false: Source 01 already defines
   `RSP-2 — Dependency Admission and Security Baseline` in full (admit
   dependencies, third-party notices, native/WASM inventory, Electron
   security defaults, untrusted-input policy, worker/resource-budget
   foundation, exit criteria). Replaced every such claim with wording
   equivalent to: "RSP-2 roadmap scope is defined by Source 01; it is not
   yet started/implemented and no RSP-2 implementation task is authorized
   by this candidate." Source 01 itself was not touched or redefined.
2. **Source 08 §11 strict closure semantics.** The prior criterion 6 allowed
   the Source-07 gap to remain merely "explicitly recorded as open" while
   RSP-1 still closed — a loophole. Rewritten so RSP-1 closure requires
   Source-07's physical-truth alignment to exist in an **accepted canonical
   source-set revision** (not a pending candidate, and not a gap merely
   noted as open), plus (criterion 7) independent review PASS **and**
   explicit owner acceptance. The accompanying paragraph now states plainly
   that criteria 6 and 7 are **not yet satisfied** by this candidate's mere
   existence, however complete its content is.
3. **Source 03 §3.1 physical topology.** Corrected the false blanket claim
   that "every directory under `docs/`... remains uncreated." Real
   repository evidence (re-inspected) shows `docs/dependency-admission/`
   IS physically established, containing the accepted
   `RSP-1A_TOOLCHAIN_ADMISSION.md` and `RSP-1B_DESKTOP_SHELL_ADMISSION.md`
   records. `docs/architecture/`, `docs/decisions/`, `docs/research/`
   remain uncreated, as do `third-party/`, `tests/`, `sources/`. Also noted
   (for completeness, without over-claiming) that `docs/repository/`,
   `docs/source-alignment/`, and `docs/tooling/` physically exist as RSP-1
   process/evidence documentation outside the candidate package-topology map
   — not new packages or ownership boundaries. The statement that all
   candidate **packages** other than `packages/contracts` remain uncreated
   is preserved unchanged (it was correct).
4. **SOURCE-SET-IDENTITY.md promotion authority.** The prior "owner or the
   designated independent reviewer... explicitly accepts it" phrasing read
   as an either/or gate. Replaced with a strict two-step rule: independent
   review must return PASS, AND the owner must then give explicit
   acceptance — a PASS review alone never promotes or supersedes canonical
   authority, and V8-FREEZE1 remains canonical until owner acceptance
   occurs.
5. **Source 09 §9 / README consistency.** Source 09's header claimed a
   "note in §9" that did not actually exist in §9's content. Added the two
   `RSP-1E-*.md` files to §9's supporting-artifact list, corrected the
   `historical/` bullet (this candidate does not duplicate V8's
   `historical/` tree — it is preserved unchanged inside the frozen V8
   pack), and added the note the header had promised. `README.md`'s stale
   "removes RSP-1's only closure blocker" line was replaced with wording
   matching the post-CORR1/CORR2 state: Source-07 alignment content is
   supplied, but formal closure still requires independent review to PASS
   and explicit owner acceptance.

### Files touched vs RSP-1E-CORR1

`02`, `03`, `08`, `09` changed hash again. `06` and `07` were not touched by
CORR2 and keep their RSP-1E hashes. `00`, `01`, `04`, `05`, `10`-`19` remain
byte-identical to V8. `README.md` and `SOURCE-SET-IDENTITY.md` (non-numbered
supporting artifacts) were also corrected.

### Regeneration order (per task instruction, to avoid a stale-bundle-hash bug)

1. recomputed Sources 00-19 after the numbered-source edits,
2. regenerated `RSP_CANONICAL_SOURCES_MASTER_BUNDLE.md` from the corrected
   sources,
3. regenerated `SOURCE-SET-IDENTITY.md` with the new digest/per-file table,
4. updated this changelog and `RSP-1E-MECHANICAL-VALIDATION.md`,
5. regenerated `SOURCE-MANIFEST.tsv` **last**, so it hashes the final
   master-bundle bytes and every other file's final content — not a
   pre-regeneration version. (RSP-1E-CORR1's manifest had hashed the master
   bundle before it was regenerated in that pass; this pass corrects the
   ordering so that mistake is not repeated.)

### Digest (current, post-CORR2)

**Candidate aggregate digest:** `0ae66ed2e10cac77a2f804f0bd08d98e7e8c462e037680cea24e57b6f24d0a85`

See `SOURCE-SET-IDENTITY.md` for the full, current per-file identity table.
---

## RSP-1E-CORR3 — Durable Repository Truth Cleanup

**Task:** RSP-1E-CORR3, a third narrow correction to this same candidate
(still `RSP-SOURCES-V9-RSP1-ALIGNMENT-CANDIDATE`; no new revision name was
minted). Not a redesign — corrects exactly two remaining factual/currentness
issues found by final exact review. Frozen V8 was re-verified unchanged
before and after (`860fb22101d5a88f6203e91aa128558fb30ede331c949f53e05a009f36bc0bf9`).

### Findings corrected (from independent review)

1. **Source 09 V9 revision summary (Source 03 bullet).** The summary of
   Source 03's §3.1 finding still read "every other candidate
   package/directory remains uncreated" — stale since RSP-1E-CORR2 had
   already corrected Source 03 §3.1 itself to state that
   `docs/dependency-admission/` is physically established. Replaced with:
   every other candidate **package** remains uncreated;
   `docs/dependency-admission/` is physically established; non-package
   directory status is recorded by Source 03 §3.1. Source 09 was not
   broadened beyond this short revision-history summary.
2. **`docs/repository/` and `docs/source-alignment/` pushed-baseline
   claims (Sources 02, 03, 07).** Independent `git ls-tree -r --name-only
   33e72f00e682e6ef16f4672026bd14f6864af071 -- docs/` against the actual
   pushed baseline commit confirmed it contains only
   `docs/dependency-admission/RSP-1A_TOOLCHAIN_ADMISSION.md`,
   `docs/dependency-admission/RSP-1B_DESKTOP_SHELL_ADMISSION.md`, and
   `docs/tooling/agent-tooling.md`. It does **not** contain
   `docs/repository/` or `docs/source-alignment/` — those exist only as
   untracked local working-tree content. Source 03 §3.1's "For
   completeness" paragraph, Source 02's cross-references (in its RSP-1
   closure paragraph and in its Repository State Rule block), and Source
   07's `docs/repository/RSP-1_PHYSICAL_COMMANDS.md` cross-reference all
   previously implied these paths were repository-resident durable
   evidence. Each was corrected to state plainly that `docs/tooling/` is
   physically part of the pushed baseline while `docs/repository/` and
   `docs/source-alignment/` are untracked, local-only notes not yet part of
   the pushed baseline at `33e72f0`. No underlying RSP-1D evidence fact was
   removed — the clean-clone/install/validate/build/dev results remain
   recorded directly in Sources 02, 07, and 08, and Source 07 §7 continues
   to hold the full physical-commands record in-candidate.

### Files touched vs RSP-1E-CORR2

`02`, `03`, `07`, `09` changed hash again. `06` and `08` were not touched by
CORR3 and keep their existing hashes (`06` unchanged since RSP-1E; `08`
unchanged since RSP-1E-CORR2). `00`, `01`, `04`, `05`, `10`-`19` remain
byte-identical to V8. `SOURCE-SET-IDENTITY.md` (non-numbered supporting
artifact) was also corrected. No file under
`governance/frozen/rsp-0-v8-freeze1/` was touched. Nothing was added to the
candidate — `docs/repository/` and `docs/source-alignment/` were not
created here; only the candidate's own claims about their pushed-baseline
status were corrected.

### Regeneration order (per established discipline)

1. recomputed Sources 00-19 after the numbered-source edits,
2. regenerated `RSP_CANONICAL_SOURCES_MASTER_BUNDLE.md` from the corrected
   sources,
3. regenerated `SOURCE-SET-IDENTITY.md` with the new digest/per-file table,
4. updated this changelog and `RSP-1E-MECHANICAL-VALIDATION.md`,
5. regenerated `SOURCE-MANIFEST.tsv` **last**, so it hashes the final
   master-bundle bytes and every other file's final content — not a
   pre-regeneration version.

### Digest (current, post-CORR3)

**Candidate aggregate digest:** `9e72f70ec0bc4d9fdcaf9e14738631440001635941fd4c5c5af2e5a691a3585b`

See `SOURCE-SET-IDENTITY.md` for the full, current per-file identity table.
---

## RSP-1F — Final V9 Promotion Preparation

**Task:** RSP-1F, finalizing the accepted `RSP-SOURCES-V9-RSP1-ALIGNMENT-CANDIDATE`
(digest `9e72f70ec0bc4d9fdcaf9e14738631440001635941fd4c5c5af2e5a691a3585b`,
independent review PASS, owner acceptance 2026-09-12) as
`RSP-SOURCES-V9-FREEZE1`. Prepares, but does not execute, mechanical
promotion into `governance/frozen/rsp-1-v9-freeze1/`. Frozen V8 was
re-verified unchanged before and after
(`860fb22101d5a88f6203e91aa128558fb30ede331c949f53e05a009f36bc0bf9`), and
the accepted CORR3 candidate directory
(`governance/candidates/source-set-v9-rsp1-alignment-candidate/`) was
re-verified unchanged after this work
(`9e72f70ec0bc4d9fdcaf9e14738631440001635941fd4c5c5af2e5a691a3585b`).

### What this task does

1. Created `governance/candidates/source-set-v9-freeze1-promotion-prep/`
   as an exact copy of the accepted CORR3 candidate (`diff -rq` confirmed
   byte-identical before any edit).
2. In that copy only, replaced candidate revision identity/status with the
   final `RSP-SOURCES-V9-FREEZE1` identity in the six RSP-1-aligned
   numbered sources:
   - **Source 02** — header (`As of`, `Source-set revision`, `State`,
     `Current milestone`) rewritten; §5 "Current Required Closure" and the
     §6 "Repository State Rule" evidence block rewritten to declare
     `RSP-0: CLOSED/PASS/FROZEN`, `RSP-1: CLOSED/PASS`,
     `RSP-2: AUTHORIZED/NOT YET IMPLEMENTED`, replacing every "PENDING
     independent review and owner acceptance" phrase. `33e72f00e682e6ef16f4672026bd14f6864af071`
     is retained, unchanged, as the RSP-1 physical-evidence baseline — no
     promotion commit SHA is invented.
   - **Source 08** — header rewritten; the reading-guide blockquote
     extended to describe RSP-1 as a second closed, historical milestone
     (mirroring how RSP-1E-CORR1 treated RSP-0); §§7-12 headings and the
     "RSP-1 Closure Record" heading relabeled `(historical — RSP-1 is
     CLOSED; not the current milestone)`; §11's criteria 6/7 rewritten from
     "not yet satisfied" to "now satisfied," and the closure record's
     status block, basis section, and reasoning rewritten from `PENDING` to
     `CLOSED / PASS`; §12 renamed "RSP-1→RSP-2 Handoff" and reworded to
     past tense (handoff already executed) without adding any new RSP-2
     objective/output/work/closure-criteria content — Source 01 remains the
     sole authority for RSP-2's scope.
   - **Sources 03, 06, 07** — header identity fields only
     (`RSP-SOURCES-V9-RSP1-ALIGNMENT-CANDIDATE` → `RSP-SOURCES-V9-FREEZE1`,
     plus the "identity finalized 2026-09-12 by RSP-1F" date note); no body
     content altered in any of the three.
   - **Source 09** — header identity updated; a new
     `### `RSP-SOURCES-V9-FREEZE1` (added by RSP-1F)` entry appended to §8
     after the preserved, unedited `RSP-SOURCES-V9-RSP1-ALIGNMENT-CANDIDATE`
     entry (historical lineage kept exactly as written); one new bullet
     added to §9's supporting-artifact list for
     `RSP-1-FREEZE1-CLOSURE-REPORT.md`.
   - **Sources 00, 01, 04, 05, 10-19** — not opened; remain byte-identical
     to V8-FREEZE1.
3. Rewrote `SOURCE-SET-IDENTITY.md` for the final revision: new digest,
   updated per-file table, a "Promotion Rule" section replacing the former
   "Candidate Rule" (states plainly that acceptance already occurred and
   that only the mechanical archival copy remains, pending explicit Git
   authorization). The RSP-1E/CORR1/CORR2/CORR3 revision-history bullets
   were preserved verbatim as historical record; a new RSP-1F bullet was
   appended.
4. Rewrote `README.md` for the promotion-prep pack's own identity and
   current state.
5. Added `RSP-1-FREEZE1-CLOSURE-REPORT.md` (new, concise) recording the
   accepted candidate identity/digest, independent review PASS, explicit
   owner acceptance, RSP-1 physical validation PASS, the final V9 digest,
   `RSP-1 CLOSED/PASS`, and `RSP-2 AUTHORIZED/NOT YET IMPLEMENTED`.
6. Regenerated `RSP_CANONICAL_SOURCES_MASTER_BUNDLE.md` from the final 20
   numbered sources, and `SOURCE-MANIFEST.tsv` **last**, after every other
   file (including the just-regenerated bundle, this changelog, and
   `RSP-1E-MECHANICAL-VALIDATION.md`) was in its final state.

### What this task deliberately does not do

- Does not modify the accepted CORR3 candidate directory
  (`governance/candidates/source-set-v9-rsp1-alignment-candidate/`) in
  place — it is left byte-identical, untouched, as the exact record of what
  was reviewed and accepted.
- Does not modify any file under `governance/frozen/rsp-0-v8-freeze1/`.
- Does not create `governance/frozen/rsp-1-v9-freeze1/` or move/copy
  anything into it.
- Does not stage, commit, or push any change, anywhere in the repository.
- Does not add product semantics, roadmap order, architecture intent,
  dependency choices, or new RSP-2 scope content — every change to the six
  RSP-1-aligned sources is identity/current-state status only.
- Does not silently fold the existing local, untracked `docs/repository/`
  or `docs/source-alignment/` directories into this promotion's scope —
  the accepted CORR3 source set already distinguishes them from pushed
  baseline truth; they are left exactly where they are.

### Files touched vs the accepted CORR3 candidate

New directory `governance/candidates/source-set-v9-freeze1-promotion-prep/`,
containing: `02`, `08` (substantive closure-status rewrites), `03`, `06`,
`07`, `09` (identity-only or narrow append changes), `SOURCE-SET-IDENTITY.md`,
`README.md`, this changelog, `RSP-1E-MECHANICAL-VALIDATION.md` (all
rewritten/appended), `RSP-1-FREEZE1-CLOSURE-REPORT.md` (new),
`RSP_CANONICAL_SOURCES_MASTER_BUNDLE.md` and `SOURCE-MANIFEST.tsv`
(regenerated). `00`, `01`, `04`, `05`, `10`-`19`, and every `RSP-0-*` file
are unchanged copies. The accepted CORR3 candidate directory itself was not
touched.

Separately, narrow unstaged drafts were prepared in the repository root
(outside any `governance/candidates/` or `governance/frozen/` directory):
`.gitattributes`, `AGENTS.md`, root `README.md`, `PROJECT-STATE.md`,
`governance/frozen/README.md`, `tools/governance/verify-frozen-sources.ts`,
`tools/governance/verify-frozen-sources.test.ts`, and a new
`governance/verification/RSP-1-CLOSURE-DIGEST-VERIFICATION.md`. See the
RSP-1F final report for the exact rationale and content of each; none of
these were staged or committed.

### Regeneration order (per established discipline)

1. recomputed the six identity-updated sources' hashes (00/01/04/05/10-19
   were not touched and were re-verified byte-identical to V8),
2. regenerated `RSP_CANONICAL_SOURCES_MASTER_BUNDLE.md` from the final 20
   sources,
3. rewrote `SOURCE-SET-IDENTITY.md` with the new digest/per-file table,
4. added `RSP-1-FREEZE1-CLOSURE-REPORT.md` and rewrote `README.md`,
5. updated this changelog and `RSP-1E-MECHANICAL-VALIDATION.md`,
6. regenerated `SOURCE-MANIFEST.tsv` **last**, so it hashes the final
   master-bundle bytes and every other file's final content.

### Digest (final, RSP-SOURCES-V9-FREEZE1)

**Final aggregate digest:** `87dc5455bd1e0fa72c66fdfd9a41bcf92b0668a39ed08d16ae20425c595efd1e`

See `SOURCE-SET-IDENTITY.md` for the full, current per-file identity table
and the "Promotion Rule" describing what remains before mechanical freeze.

## RSP-1F-CORR2 — Promotion Gate Semantics Cleanup

Task: correct a false premise introduced by RSP-1F — that independent
review PASS plus owner acceptance of the alignment basis, by themselves,
made `RSP-SOURCES-V9-RSP1-ALIGNMENT-CANDIDATE` (or its finalized identity,
`RSP-SOURCES-V9-FREEZE1`) canonical and closed RSP-1. They did not.

What this task does:

1. Rewrote `SOURCE-SET-IDENTITY.md`'s "Promotion Rule" to define the full
   nine-step verified promotion gate: independent review PASS → owner
   acceptance of the alignment basis → final V9 promotion-prep → exact
   promotion-prep review PASS → authorized frozen copy → strict
   `pnpm validate` PASS → owner-authorized commit → post-commit validation
   PASS → verified push. `RSP-SOURCES-V9-FREEZE1` becomes canonical, and
   RSP-1 closure becomes effective, only once that entire gate completes.
2. Updated Source 02 (header + §5 + §6 block) and Source 08 (header,
   reading guide, §6, §8, §11, §12, RSP-1 Closure Record) so their target
   post-promotion state (`RSP-1 CLOSED / PASS`, `RSP-2 AUTHORIZED / NOT YET
   IMPLEMENTED`) is explicitly marked effective only upon verified
   promotion — not yet effective — with `RSP-SOURCES-V8-FREEZE1` stated as
   current canonical authority until then.
3. Updated Source 09's own (non-historical) `RSP-SOURCES-V9-FREEZE1` entry
   the same way; left its historical
   `RSP-SOURCES-V9-RSP1-ALIGNMENT-CANDIDATE` entry untouched (it was
   already correctly framed as pending at the time it was written).
4. Cleaned stale wording: Source 08 §6 no longer says "RSP-1 is now
   underway"; Source 08 §8 no longer says the RSP-1E alignment is "pending
   independent review and owner acceptance" (review passed and the owner
   accepted it as the alignment basis on 2026-09-12 — canonical promotion
   is what's still pending); Source 02's remaining self-referential "this
   candidate" / "this candidate source set" wording (referring to V9
   itself) was replaced with final-revision wording.
5. Rewrote `RSP-1-FREEZE1-CLOSURE-REPORT.md` and this pack's `README.md`
   to the same gated framing, rather than claiming owner acceptance alone
   already closed RSP-1.

What this task deliberately does not do: does not create
`governance/frozen/rsp-1-v9-freeze1/`; does not stage, commit, or push
anything; does not change product semantics, roadmap order, architecture
intent, dependency choice, or UI/processing contracts; does not touch
Sources 00, 01, 03, 04, 05, 06, 07, 10-19 (03/06/07 were RSP-1F
header-identity-only changes with no body content, and CORR2 found no
promotion-gate overclaim in their headers to correct); does not rewrite
Source 09's historical candidate revision-history entry.

Files touched (numbered sources): `02_RSP_CURRENT_PROJECT_STATE.md`,
`08_RSP_CURRENT_MILESTONE.md`, `09_RSP_SOURCE_AND_RESEARCH_INDEX.md`.

Files touched (supporting): `SOURCE-SET-IDENTITY.md`, `README.md`,
`RSP-1E-CHANGELOG.md` (this section), `RSP-1E-MECHANICAL-VALIDATION.md`,
`RSP-1-FREEZE1-CLOSURE-REPORT.md`, `RSP_CANONICAL_SOURCES_MASTER_BUNDLE.md`
(regenerated), `SOURCE-MANIFEST.tsv` (regenerated last).

Root-level files also updated to reference the corrected digest:
`governance/verification/RSP-1-CLOSURE-DIGEST-VERIFICATION.md`,
`PROJECT-STATE.md`, `AGENTS.md`, root `README.md`,
`governance/frozen/README.md`, `tools/governance/verify-frozen-sources.ts`
(`EXPECTED_V9_CANONICAL_DIGEST` constant).

Regeneration order: numbered sources (02, 08, 09) → aggregate digest →
`SOURCE-SET-IDENTITY.md` / this changelog / `RSP-1E-MECHANICAL-VALIDATION.md`
/ `RSP-1-FREEZE1-CLOSURE-REPORT.md` / `README.md` → master bundle →
manifest last.

**Digest (final, RSP-SOURCES-V9-FREEZE1, corrected by RSP-1F-CORR2):**
`490b4e18fb36c1cd1be94a8b57c461eab4d01ab9f08e3428e801a477336e23a2`
(supersedes RSP-1F's `87dc5455bd1e0fa72c66fdfd9a41bcf92b0668a39ed08d16ae20425c595efd1e`).
## RSP-1F-CORR3 — Final Promotion-State Consistency

This is a narrow final consistency correction. It does not change product
semantics, roadmap scope, dependency decisions, architecture intent, or
implementation.

1. Corrected Sources 03, 06, 07's `**State:**` header lines, which still
   made an unconditional live claim — `(RSP-1, CLOSED)` — that RSP-1 is
   already closed. Reframed conditionally: RSP-1 physical scope
   established; `RSP-1 CLOSED / PASS` becomes effective only upon verified
   promotion of `RSP-SOURCES-V9-FREEZE1`. The physical facts these three
   sources record (`apps/desktop`, `packages/contracts`, dependency
   admissions, and Source 07 §7's real command values) are unchanged and
   were not touched.
2. Corrected Source 08 §§7-12 headings, which still read "historical —
   RSP-1 is CLOSED; not the current milestone" / "historical — RSP-1 is
   CLOSED; already satisfied" / "historical — already executed", none of
   which is yet true. New headings use "RSP-1 closure-prepared; becomes
   historical/closed upon verified promotion" / "not yet executed"
   framing, matching how §§1-6 already correctly describe the genuinely
   closed and historical RSP-0.
3. Corrected Source 08 §11's criteria-satisfaction wording. The closure
   criteria themselves (1-7) are unchanged. Their satisfaction state is
   corrected: criteria 1-5 remain satisfied (physical facts); criterion 7
   (independent review PASS + explicit owner acceptance of the alignment
   basis) is satisfied; criterion 6 (Source-07 alignment exists in an
   **accepted canonical** source-set revision) is **not yet** satisfied —
   owner acceptance made this revision the accepted alignment basis,
   authorized for final promotion preparation, but that is not the same as
   canonical status, which requires completing the full verified promotion
   gate. The prior "all seven criteria are therefore satisfied" statement
   is removed; RSP-1 formal closure remains `PREPARED / NOT YET EFFECTIVE`.
4. Updated this candidate's own `README.md` "Start with" list, which still
   described `08_RSP_CURRENT_MILESTONE.md`'s §§7-12 as "now
   historical/closed" and RSP-2's authorization as "the current milestone"
   — both unconditional. Reframed as closure-prepared / becoming effective
   only upon verified promotion.
5. Corrected the repository-transition material so it does not treat
   V9/RSP-1 closure as already effective while the promotion commit is not
   verified on `origin/main`, and made the transition self-activating
   (true automatically once verified, with no second state-flip commit
   required):
   - `AGENTS.md` §2 "Milestone status" and its Source-digest code block
     (which had labeled V9 `current canonical` outright);
   - root `README.md`'s `**Status:**` line, the promotion-prep candidate's
     table row (which had called it `current canonical authority`), and
     the "Canonical source digest" code block;
   - `PROJECT-STATE.md`'s top-level state fields, restructured to
     distinguish current pre-promotion state, prepared post-promotion
     target state, and the promotion-effectivity condition explicitly (new
     `current_canonical_source_set`, `rsp_1_current`,
     `active_current_milestone` vs. `prepared_post_promotion_*` fields, and
     a new `promotion_effectivity_condition` field), plus
     `rsp_1_closure_status`, `known_blockers`, and
     `source_07_alignment_status` (which had said "the current canonical
     Source 07 content is V9's" outright);
   - `governance/frozen/README.md`'s `rsp-1-v9-freeze1/` paragraph (which
     had called V9-FREEZE1 "the final RSP-1-closing canonical source set"
     outright);
   - `governance/verification/RSP-1-CLOSURE-DIGEST-VERIFICATION.md`'s
     context line (which had said "following RSP-1 formal closure").
6. Factual cleanup: made explicit, in `AGENTS.md` and `PROJECT-STATE.md`,
   that RSP-1 physically established only the Electron/React desktop shell
   and the TypeScript/`packages/contracts`/tooling baseline — Babylon.js is
   **not** physically admitted (source-level candidate only, Source 06
   §20), no asset-processing code exists, and no RSP-2 implementation
   exists. Corrected root `README.md`'s `docs/dependency-admission/` row,
   which said "RSP-1B/1C dependency admission records" — the actual files
   there are `RSP-1A_TOOLCHAIN_ADMISSION.md` and
   `RSP-1B_DESKTOP_SHELL_ADMISSION.md`, i.e. RSP-1A/RSP-1B, not RSP-1B/1C.

What this task deliberately does not do: does not create
`governance/frozen/rsp-1-v9-freeze1/`; does not stage, commit, or push
anything; does not change product semantics, roadmap order, architecture
intent, dependency choice, or UI/processing contracts; does not touch
Sources 00, 01, 02, 04, 05, 09, 10-19; does not rewrite Source 09's
historical candidate revision-history entry; does not modify frozen V8 or
the accepted CORR3 alignment-basis candidate
(`governance/candidates/source-set-v9-rsp1-alignment-candidate/`).

Files touched (numbered sources): `03_RSP_ARCHITECTURE_AND_PACKAGE_MAP.md`,
`06_RSP_TECHNOLOGY_DEPENDENCY_AND_LICENSE_CONTRACT.md`,
`07_RSP_REPOSITORY_COMMANDS_AND_VALIDATION.md`,
`08_RSP_CURRENT_MILESTONE.md`.

Files touched (supporting): `SOURCE-SET-IDENTITY.md`, `README.md`,
`RSP-1E-CHANGELOG.md` (this section), `RSP-1E-MECHANICAL-VALIDATION.md`,
`RSP_CANONICAL_SOURCES_MASTER_BUNDLE.md` (regenerated), `SOURCE-MANIFEST.tsv`
(regenerated last). `RSP-1-FREEZE1-CLOSURE-REPORT.md` was reviewed; no
direct-consistency change was needed beyond its digest field (see that
file's own note).

Root-level files also updated to reference the corrected digest and the
gated, self-activating repository-transition framing:
`governance/verification/RSP-1-CLOSURE-DIGEST-VERIFICATION.md`,
`PROJECT-STATE.md`, `AGENTS.md`, root `README.md`,
`governance/frozen/README.md`, `tools/governance/verify-frozen-sources.ts`
(`EXPECTED_V9_CANONICAL_DIGEST` constant).

Regeneration order: numbered sources (03, 06, 07, 08) → aggregate digest →
`SOURCE-SET-IDENTITY.md` / this changelog / `RSP-1E-MECHANICAL-VALIDATION.md`
/ `README.md` → master bundle → manifest last.

**Digest (final, RSP-SOURCES-V9-FREEZE1, corrected by RSP-1F-CORR3):**
`884ea9d592e3db57449615fe71e91d940794b19ba4765d3464a9417c9867d8e1`
(supersedes RSP-1F-CORR2's `490b4e18fb36c1cd1be94a8b57c461eab4d01ab9f08e3428e801a477336e23a2`).


## RSP-1F-CORR4 — Final Promotion Effectivity Hardening

This is a narrow further consistency correction. It does not change
product semantics, roadmap scope, dependency decisions, architecture
intent, or implementation.

1. Fixed Source 08 current-milestone contradictions: §§7-10 and §11's
   headings, the reading-guide blockquote, the "RSP-1 Closure Record"
   heading, and its status block previously could be read as implying
   RSP-1 is not the current milestone under V8 (it is, until verified
   promotion) or that the Closure Record's status block is a final,
   non-reviewable statement. Reworded all of these so RSP-1's §§7-12 and
   its Closure Record explicitly remain the current, open milestone under
   V8 until verified promotion, distinct from RSP-0's genuinely historical
   §§1-6. §11's criterion-6 wording and the Closure Record status block
   are now explicitly framed as a "promotion-prep snapshot as of
   2026-09-12" that becomes correct automatically, with no further edit,
   once verified promotion completes — real completion is determined from
   external Git/validation/push evidence, never by re-editing this text.
2. Rewrote `AGENTS.md` §1 ("Authority order") from a single unconditional
   ranking that placed prepared, non-canonical V9 above canonical V8, into
   two explicit ordered lists — one for before, one for after the same
   verified-push condition already used by §2 ("Milestone status") — so
   the section is self-activating rather than premature. Applied the same
   two-state conditional to root `README.md`'s "Authority order" section
   and to `PROJECT-STATE.md`'s introductory authority-rank sentence.
3. Added explicit "promotion-prep snapshot as of 2026-09-12" labeling to
   this document's own nine-step verified-promotion gate list and to
   `RSP-1-FREEZE1-CLOSURE-REPORT.md`'s "Remaining Steps" table, stating
   plainly that the DONE / NOT YET DONE markers are a point-in-time
   snapshot, are never re-edited once this text is copied into
   `governance/frozen/rsp-1-v9-freeze1/`, and that real gate completion is
   determined only from external, verifiable Git/validation/push
   evidence.
4. Rewrote `governance/frozen/README.md`'s `rsp-1-v9-freeze1/` section
   from static "prepared, not yet created" wording (which would have
   needed a second manual edit once the directory appeared) into a
   three-way self-activating conditional: directory absent, directory
   exists but gate not fully verified, and directory exists with the gate
   fully verified. Corrected the file's over-broad claim that
   `.gitattributes` marks all of `governance/frozen/**` as `-text` — it
   marks each frozen revision directory individually
   (`rsp-0-v8-freeze1/**`, `rsp-1-v9-freeze1/**`); `governance/frozen/README.md`
   itself is normal `text eol=lf` and is the authorized, human-maintained
   revision index for the directory, editable via an authorized task,
   unlike the immutable revision directories it describes.
5. Neutralized `tools/governance/verify-frozen-sources.ts`'s "current
   canonical V9" labeling (header docblock, a docstring, and four `main()`
   console labels) to "final frozen V9 payload", and added an explicit
   docblock clarification that the check proves byte-for-byte integrity of
   whatever occupies `frozenV9SourcesDir()`, not canonical effectivity —
   effectivity requires the full verified promotion gate. Updated the one
   test comment header and the one test name in
   `tools/governance/verify-frozen-sources.test.ts` that mirrored the old
   labeling. No verifier behavior, production strictness (V8 check, no
   candidates fallback, clear FAIL when the frozen V9 directory is
   absent), or test assertion was changed or weakened.
6. Corrected root `README.md`'s "Where things are" table row for
   `governance/candidates/source-set-v9-freeze1-promotion-prep/`, which
   previously implied the directory itself "becomes current canonical
   authority" in place once pushed — it is local, pre-promotion
   change-control material; the durable canonical path, once the gate
   completes, is an authorized byte-for-byte copy at
   `governance/frozen/rsp-1-v9-freeze1/`.
7. Mechanical propagation: Source 08 is the only numbered source changed
   this round (00-07, 09-19 unchanged). Recomputed the aggregate digest;
   updated `SOURCE-SET-IDENTITY.md` (digest field, prior-digest chain
   entry for CORR3, Source 08's per-file table row, Promotion Rule
   heading credit, new Revision History bullet), this changelog, and
   `RSP-1E-MECHANICAL-VALIDATION.md`; reviewed
   `RSP-1-FREEZE1-CLOSURE-REPORT.md` (digest field and "Prepared:" line
   updated; snapshot-labeling paragraph added to its gate table, per item
   3 above); regenerated the master bundle's Source 08 block and
   independently re-verified 20/20; regenerated `SOURCE-MANIFEST.tsv` last
   and independently re-verified 41/41 files present, hash + byte count.

What this task deliberately does not do: does not create
`governance/frozen/rsp-1-v9-freeze1/`; does not stage, commit, or push
anything; does not change product semantics, roadmap order, architecture
intent, dependency choice, or UI/processing contracts; does not touch
Sources 00-07, 09-19; does not weaken any verifier behavior or existing
test assertion; does not modify frozen V8 or the accepted CORR3
alignment-basis candidate
(`governance/candidates/source-set-v9-rsp1-alignment-candidate/`).

Files touched (numbered sources): `08_RSP_CURRENT_MILESTONE.md`.

Files touched (supporting): `SOURCE-SET-IDENTITY.md`, `RSP-1E-CHANGELOG.md`
(this section), `RSP-1E-MECHANICAL-VALIDATION.md`,
`RSP_CANONICAL_SOURCES_MASTER_BUNDLE.md` (regenerated), `SOURCE-MANIFEST.tsv`
(regenerated last). `RSP-1-FREEZE1-CLOSURE-REPORT.md` was updated (digest
field, "Prepared:" line, and gate-table snapshot labeling).

Root-level files also updated to reference the corrected digest and the
further-hardened, self-activating repository-transition framing:
`governance/verification/RSP-1-CLOSURE-DIGEST-VERIFICATION.md`,
`PROJECT-STATE.md`, `AGENTS.md`, root `README.md`,
`governance/frozen/README.md`, `tools/governance/verify-frozen-sources.ts`
(`EXPECTED_V9_CANONICAL_DIGEST` constant), and
`tools/governance/verify-frozen-sources.test.ts` (wording only).

Regeneration order: numbered source (08) → aggregate digest →
`SOURCE-SET-IDENTITY.md` / this changelog / `RSP-1E-MECHANICAL-VALIDATION.md`
/ `RSP-1-FREEZE1-CLOSURE-REPORT.md` → master bundle → manifest last.

**Digest (final, RSP-SOURCES-V9-FREEZE1, corrected by RSP-1F-CORR4):**
`30529dfe364e85afe233757a2be546094be94558d87e4278aaf92df1bdc7fc63`
(supersedes RSP-1F-CORR3's `884ea9d592e3db57449615fe71e91d940794b19ba4765d3464a9417c9867d8e1`).
