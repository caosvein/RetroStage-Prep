# RSP-6 Authorization — Independent Canonical Digest Verification

**Performed:** 2026-09-23
**Context:** V10 Promotion Filesystem Preparation (repository-authority
transition preparation, for RSP-6's *prepared* authorization — gated,
NOT YET EFFECTIVE, on the full verified promotion gate; mirrors
`RSP-1-CLOSURE-DIGEST-VERIFICATION.md`'s pattern one generation later,
for `RSP-SOURCES-V10-FREEZE1` in place of `RSP-SOURCES-V9-FREEZE1`).
**Performed by:** repository-bootstrap steward (Claude, `claude-sonnet-5`).
**Nature:** mechanical re-verification only, executed from a sandboxed
shell (not the owner's pinned Windows/pnpm toolchain — see "Execution
environment" below). Not a substitute for the independent source-set
review that already passed on `RSP-SOURCES-V10-RSP6-7-ALIGNMENT-CANDIDATE`
(CORR1, CORR2) — see
`governance/candidates/source-set-v10-freeze1-promotion-prep/RSP-SOURCES-V10-FREEZE1-PROMOTION-PREP-REPORT.md`.

---

## Execution environment

This check ran inside a sandboxed shell bridged to the owner's device,
using that shell's own Node.js runtime (`node v22.23.2`), **not** the
repository's pinned toolchain (`pnpm 12.3.4` / Node `>=24.21.0 <25.0.0`)
and **not** `pnpm run validate`. It is a genuine, independently-executed
digest recomputation and a genuine run of the updated
`tools/governance/verify-frozen-sources.ts` / `.test.ts` files against
real repository content — not a fabricated or assumed result — but it
does not satisfy this project's "strict `pnpm validate` PASS" gate step
(promotion-gate step 6), which requires the owner's real pinned Windows
toolchain and remains outstanding.

## Method

Algorithm as documented in `SOURCE-SET-IDENTITY.md` and reimplemented in
`tools/governance/verify-frozen-sources.ts`:

> SHA-256 over UTF-8 lines: `<filename>\t<SHA-256(file)>` sorted by filename

Concretely: for each canonical Source `00–19`, compute `SHA-256` of the file
bytes; form the line `<filename>\t<hex>`; sort the 20 lines by filename; join
with `\n` (LF), no trailing newline; `SHA-256` the resulting UTF-8 text.

Two directories were checked with the identical algorithm (independently,
via a standalone Python recomputation, and again via a direct execution of
the updated `tools/governance/verify-frozen-sources.ts`):

- `governance/candidates/source-set-v10-freeze1-promotion-prep/` — the
  accepted, promotion-prepared RSP-6/RSP-7 alignment-basis content
  (`RSP-SOURCES-V10-FREEZE1`), confirmed unchanged since acceptance.
- `governance/frozen/rsp-6-v10-freeze1/` — the mechanical, byte-for-byte
  archival copy of the above, created by this filesystem-preparation task.
  Confirmed byte-identical to the promotion-prep directory (`diff -rq`,
  0 differences, 44/44 files) and confirmed to reproduce the identical
  aggregate digest independently.

Production `verify:frozen` (this repository's `pnpm run verify:frozen` /
`pnpm run validate`) now checks `governance/frozen/rsp-6-v10-freeze1/` in
addition to the V8 and V9 directories it already checked, with no
fallback to `governance/candidates/**` — see the strict-canonical rule in
`tools/governance/verify-frozen-sources.ts`'s header comment.

## Result

| Check | Outcome |
|---|---|
| Frozen V8 canonical Sources 00–19 present, individually readable | PASS (20 files) |
| Frozen V8 independently recomputed digest | `860fb22101d5a88f6203e91aa128558fb30ede331c949f53e05a009f36bc0bf9` — matches `EXPECTED_V8_DIGEST` — **PASS ✓** |
| Final frozen V9 canonical Sources 00–19 present, individually readable | PASS (20 files) |
| Final frozen V9 independently recomputed digest | `30529dfe364e85afe233757a2be546094be94558d87e4278aaf92df1bdc7fc63` — matches `EXPECTED_V9_CANONICAL_DIGEST` — **PASS ✓** |
| V10 promotion-prep Sources 00–19 present, individually readable | PASS (20 files) |
| V10 promotion-prep independently recomputed digest | `e31f804a8822245f12f84eb69923f96f37b0556862731ada8dc31e4b7d021036` — matches accepted V10 digest — **PASS ✓** |
| `governance/frozen/rsp-6-v10-freeze1/` vs `governance/candidates/source-set-v10-freeze1-promotion-prep/` | BYTE-IDENTICAL (`diff -rq`, 44/44 files, 0 differences) |
| Frozen V10 canonical Sources 00–19 present, individually readable | PASS (20 files) |
| Frozen V10 independently recomputed digest | `e31f804a8822245f12f84eb69923f96f37b0556862731ada8dc31e4b7d021036` — matches `EXPECTED_V10_CANONICAL_DIGEST` — **PASS ✓** |
| Updated `tools/governance/verify-frozen-sources.ts` executed directly (V8 + V9 + V10 checks) | PASS — all three checks report PASS, exit code 0 |
| Updated `tools/governance/verify-frozen-sources.test.ts` executed via `node --test` | PASS — 14/14 tests pass (9 pre-existing + 5 new V10 tests), 0 failures |
| Exactly 8 of 20 V10 sources differ from V9 (`01, 02, 05, 08, 09, 11, 15, 18`); remaining 12 byte-identical to V9 | PASS — confirmed by per-file hash comparison below |
| `git diff --check` (whitespace-error scan over this task's changes) | PASS — no errors reported |
| `governance/frozen/rsp-0-v8-freeze1/`, `governance/frozen/rsp-1-v9-freeze1/` unmodified by this task | PASS — both directories untouched; not part of this task's diff |
| `governance/frozen/rsp-6-v10-freeze1/` exists | **YES** — mechanically archived by this task |
| Owner-authorized commit / strict `pnpm run validate` (real toolchain) / push / remote convergence | **NOT YET DONE** — outstanding, owner Windows-shell execution required (see "What this file does not claim") |

## Canonical Sources 00–19 — final V10 per-file SHA-256 (as stored, LF)

```
b59f2e3647f38920197456d3147d4107ac4fde0db963da5f0431a05456e28ada  00_RSP_PROJECT_CHARTER.md
a6a09272b7f4bff423cadb84230fd95671a31717e82889f4a0cdb8f4479125c9  01_RSP_CANONICAL_ROADMAP.md
b30524508f3d23fe4522b4593350e52788966e966626c99e970b4ebbe8f1c3e8  02_RSP_CURRENT_PROJECT_STATE.md
7f8411a65c34f3448b9b9220b81574f89bb6a89ec65ad1d0121a18aef37af17f  03_RSP_ARCHITECTURE_AND_PACKAGE_MAP.md
4c675401cccf678c89413502369a9f10447b9999137a59aab8251124582eec9d  04_RSP_ENGINEERING_AND_REVIEW_WORKFLOW.md
8ba3226a522be9bda0acf503a2769f8b747d749e7e8e1dd2d5d3d57b1dd5f36d  05_RSP_PRODUCT_DECISIONS_AND_DEFERRED_SCOPE.md
c7457392d1a2b616fd85a56e3804ef5a8367146db6346a1b777b9315b7112cce  06_RSP_TECHNOLOGY_DEPENDENCY_AND_LICENSE_CONTRACT.md
0049ee831c702fb0007d30682c346bb5a6cdebda1f000e67b95624d8c3d6b5ee  07_RSP_REPOSITORY_COMMANDS_AND_VALIDATION.md
54697284c3ae3043349141ccf64e85f5ba536379ebccad214ad55cfb78a592c8  08_RSP_CURRENT_MILESTONE.md
bdfb2f31293c583357bb8591b68dd8f7f7a76d145b5d18f4d2507f5fbb7f7fe3  09_RSP_SOURCE_AND_RESEARCH_INDEX.md
26eb50d695e05c2fb7e6145ab448c9d00896a23b85980951cbe3a383eac825dd  10_RSP_TRANSLATION_DATA_AND_RECIPE_CONTRACT.md
fcbfa10039575f97759305cec601869ee68de378be9660718ea920cf58f49e28  11_RSP_AESTHETIC_PROFILE_AND_QUALITY_CONTRACT.md
31f0ebb1f8f0f28ec44fd7b710a222d2169afe1ca5125f09551a5c54ef34846b  12_RSP_WORKSPACE_UI_AND_CREATOR_FLOW_CONTRACT.md
d681224f625aff9cbc44647e1ad59c19440667f3901b62ed8a67b7cc41e366b0  13_RSP_EXPORT_AND_RETROSTAGE_INTERCHANGE_CONTRACT.md
3d427be63797db239df1e4a3e14ba9babca024e96434780de416dcbc92175967  14_RSP_SECURITY_PRIVACY_AND_UNTRUSTED_INPUT_CONTRACT.md
1b01c8797a61b706d889baf37578123a957c96cc7e075f5d14fc0ef9711b749f  15_RSP_FEATURE_INVENTORY_AND_SCOPE_MATRIX.md
0bf8fe836307ec07d2fc3c4848101aa98cec9775e0f121f10f04fef7b3f26871  16_RSP_ASSET_SEMANTICS_NORMALIZATION_AND_PRESERVATION_CONTRACT.md
c51a40833aefb19aa0b9910266601b927a09992d286842fd475400118fd811c6  17_RSP_CACHE_DERIVED_ARTIFACT_AND_WORKSPACE_STORAGE_CONTRACT.md
befd9c76eefcb9fea03d4dd941bd5c7183e5f8da720f3b059efa91d0fa0986ff  18_RSP_PROCESSING_IR_AND_TRANSLATION_PIPELINE_CONTRACT.md
39aadb97c00e61b3aa09ea0474df57d539b8c2983bb6386500c634cb7b60c902  19_RSP_RETROSTAGE_AESTHETIC_HANDOFF_AND_PARITY_CONTRACT.md
```

Rows `00`, `03`, `04`, `06`, `07`, `10`, `12`, `13`, `14`, `16`, `17`, `19`
above are byte-identical to their final V9 counterparts (verified by
direct hash comparison). Only `01`, `02`, `05`, `08`, `09`, `11`, `15`,
`18` differ from V9 — exactly the 8 sources the accepted candidate
changed; this filesystem-preparation task touched no additional source.

## What this file does not claim

This file does not claim that RSP-6 is currently authorized, that
`RSP-SOURCES-V10-FREEZE1` is currently canonical authority, or that any
repository change has been staged, committed, or pushed. It records a
mechanical digest and local-test check only, executed in a sandboxed
shell without the repository's pinned toolchain and without network
access to GitHub. Specifically outstanding, and explicitly deferred to
the owner's real Windows/PowerShell environment:

1. `pnpm run validate` (the full pinned-toolchain validation: typecheck,
   lint, dependency/native baseline, the complete test suite, build) —
   NOT run here.
2. Staging and an owner-authorized commit — NOT done here.
3. Post-commit validation — NOT done here.
4. A verified push to `origin/main` and remote-convergence confirmation
   — NOT done here (this sandboxed shell also could not reach
   `github.com` even if it had attempted to).

Only after all of the above complete does `RSP-SOURCES-V10-FREEZE1`
become current canonical authority in place of `RSP-SOURCES-V9-FREEZE1`,
and only then does `RSP-6 — Static Geometry Translation` become
`AUTHORIZED / NOT YET IMPLEMENTED`. Right now, promotion-gate steps 1–3
and 5 are done (independent review PASS, owner acceptance of the
alignment basis, final V10 promotion-prep, and this mechanical archival);
step 4 (exact promotion-prep review) was completed separately (see
`RSP-SOURCES-V10-FREEZE1-PROMOTION-PREP-EXACT-REVIEW.zip`); steps 6–9
remain outstanding. `RSP-SOURCES-V9-FREEZE1` remains current canonical
authority and RSP-6 remains `NOT YET AUTHORIZED` until the gate completes.

## Post-push state-sync addendum (2026-09-23)

The V10 promotion commit was reported pushed and remote-converged, with
post-commit `pnpm run validate` reported PASS. This session performed a
**post-push state synchronization**: updating the repository-level
transition documents (`PROJECT-STATE.md`, `AGENTS.md`, `README.md`,
`governance/frozen/README.md`, this file) from their pre-push conditional
wording to reflect the resolved state. `governance/frozen/rsp-6-v10-freeze1/`,
Sources 00–19, and the V10 digest were **not** modified.

**What this session independently re-confirmed from repository evidence**
(sandboxed shell, connected to the owner's real repository on disk, but
without the pinned toolchain and without network access to GitHub):

| Check | Outcome |
|---|---|
| Local `HEAD` SHA | `a67a7719771591a1fe04f2e8b6c5c23b7c83e237` — matches the reported promotion commit exactly |
| Local commit's parent | `1c10176da18de33f4bf485e0696ddcec5ab0f83e` — matches the reported parent exactly |
| Commit message | `chore(governance): promote RSP-SOURCES-V10-FREEZE1 and authorize RSP-6` |
| Working tree | clean of tracked-file modifications (only the same pre-existing untracked scratch files remain) |
| `governance/frozen/rsp-6-v10-freeze1/` digest (recomputed independently) | `e31f804a8822245f12f84eb69923f96f37b0556862731ada8dc31e4b7d021036` — unchanged, matches exactly |
| `git diff --check` | clean |

**What this session could NOT independently re-confirm**, and is instead
recorded from the owner's own report of their real Windows-native
execution:

- That the push actually reached `origin/main` on GitHub (`git fetch
  origin main` from this sandboxed shell failed with the same persistent
  `403` proxy restriction seen throughout this task; a GitHub API check
  via this session's web-fetch tool also returned `403`).
- That `pnpm run validate` actually passed with 770/770 tests, build
  PASS, etc. (this sandboxed shell has no pinned `pnpm`/Node toolchain;
  it separately confirmed the updated `tools/governance/verify-frozen-sources.ts`
  / `.test.ts` run cleanly under its own unpinned Node v22.23.2, which is
  evidence the code is correct but is not a run of the real `pnpm run
  validate` pipeline).

The strength of the local commit match (exact SHA, exact parent, clean
tree) is treated as sufficient evidence that the owner did perform this
commit on their own machine, consistent with the division of labor this
task always intended (owner-side strict validation, commit, and push from
the real Windows/PowerShell environment). The push-to-remote and
`pnpm run validate` results above are recorded as reported by the owner,
not as independently re-verified by this session, and are flagged as such
here and in `AGENTS.md` §2 / `PROJECT-STATE.md`'s `promotion_history`,
consistent with `AGENTS.md` §8's "agent-generated READY/PASS/DONE text is
never sufficient on its own" — the same discipline applies to any status
recorded into governance documents without independent re-verification,
regardless of who reports it.

Current repository state per this file's own re-derivation: `RSP-SOURCES-V10-FREEZE1`
is current canonical authority; `RSP-6 — Static Geometry Translation` is
`AUTHORIZED / NOT YET IMPLEMENTED`; `RSP-7` remains `NOT YET AUTHORIZED`;
`current_implementation_task: none`.
