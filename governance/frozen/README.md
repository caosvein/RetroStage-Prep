# governance/frozen/ — frozen revision directories are IMMUTABLE

The frozen revision directories under this path — `rsp-0-v8-freeze1/`,
`rsp-1-v9-freeze1/`, and, now mechanically archived by the V10 promotion
filesystem-preparation task, `rsp-6-v10-freeze1/` — are **frozen
authority**. Do not edit,
rename, move, reformat, re-encode, delete, or "tidy" any file inside either
of those directories — including via automated formatters, EOL
normalization, or link fixers. This protection is absolute and covers
every file each frozen revision directory contains, without exception
(corrected by RSP-1F-CORR6, which resolved a contradiction in a prior
version of this file: an unqualified "everything below this directory is
frozen" statement here, immediately followed by a rule declaring this very
file editable — that made the two statements contradict each other. The
immutability scope was always meant to be the frozen revision directories
themselves, never this index; RSP-1F-CORR6 makes that scope explicit
rather than weakening it).

`.gitattributes` marks each individual frozen revision directory —
`rsp-0-v8-freeze1/**`, `rsp-1-v9-freeze1/**`, and `rsp-6-v10-freeze1/**` —
as `-text` so Git preserves their bytes exactly on every platform.

This file, `governance/frozen/README.md`, is **not** part of any frozen
payload — it sits directly under `governance/frozen/`, one level above
all three revision directories, and is not itself a frozen revision
directory. It is normal `text eol=lf` and is the authorized, human-
maintained revision index for this directory: it may be updated, but only
by an explicitly authorized governance/promotion task (such as this one)
— never casually, and never as a way to edit, reformat, or otherwise touch
the contents of `rsp-0-v8-freeze1/`, `rsp-1-v9-freeze1/`, or
`rsp-6-v10-freeze1/` themselves, which remain immutable regardless of any
change made here.

## rsp-0-v8-freeze1/

The frozen V8 canonical source set — revision `RSP-SOURCES-V8-FREEZE1`,
`RSP-0 CLOSED / PASS / FROZEN`. This folder is a **byte-exact mirror** of the
payload of `releases/source-foundation/RETROSTAGE-PREP-CANONICAL-SOURCES-V8-FREEZE1.zip`
(242 files), verified 2026-09-11.

- `00_RSP_*.md` … `19_RSP_*.md` — canonical Sources 00–19 (authority rank 1)
- `SOURCE-SET-IDENTITY.md` — revision identity + digest algorithm + per-file identities
- `SOURCE-MANIFEST.tsv` — path / sha256 / bytes / role for distributed artifacts
- `RSP-0-FREEZE1-CLOSURE-REPORT.md`, `RSP-0-FREEZE1-MECHANICAL-VERIFICATION.md` — RSP-0 closure
- `RSP-0-*-CHANGELOG.md` / `RSP-0-*-MECHANICAL-VALIDATION.md` — correction history
- `RSP_CANONICAL_SOURCES_MASTER_BUNDLE.md` — consolidated reading copy
- `README.md` — the source pack's own entrypoint (part of the frozen set)
- `historical/` — pre-canonical bootstrap + source-set revisions V1–V7
  (preserved for continuity; **not** current authority)

Canonical Sources 00–19 digest:
`860fb22101d5a88f6203e91aa128558fb30ede331c949f53e05a009f36bc0bf9`

## rsp-1-v9-freeze1/

Self-activating on this directory's own physical state and on external
Git/validation/push evidence, not on any edit to this file (corrected by
RSP-1F-CORR4 — a prior version of this section used static "prepared, not
yet created" wording that would have needed a second manual edit once the
directory appeared):

- **If this directory does not exist** (the case right now, as of this
  promotion-prep snapshot, 2026-09-12): `RSP-SOURCES-V9-FREEZE1` is an
  accepted, final-promotion-prepared revision — independent review
  returned PASS on `RSP-SOURCES-V9-RSP1-ALIGNMENT-CANDIDATE` (corrected by
  RSP-1E-CORR1/CORR2/CORR3), and the owner accepted it on 2026-09-12 as
  the **RSP-1 alignment basis**, authorizing final V9 promotion
  preparation. **That acceptance did not, by itself, make this revision
  canonical** — see `SOURCE-SET-IDENTITY.md`'s "Promotion Rule". Its
  promotion-prepared content currently lives at
  `governance/candidates/source-set-v9-freeze1-promotion-prep/` (Sources
  `00–19`, digest
  `30529dfe364e85afe233757a2be546094be94558d87e4278aaf92df1bdc7fc63`, plus
  its own identity/closure/changelog/manifest/bundle artifacts) — local,
  pre-promotion change-control material, not yet a durable committed
  path. `RSP-SOURCES-V8-FREEZE1` above remains current canonical
  authority.
- **If this directory exists but the verified promotion gate has not yet
  fully completed** (steps 6-9 of `SOURCE-SET-IDENTITY.md`'s "Promotion
  Rule" not all independently confirmed complete against the commit that
  created it): the mechanical archival copy has executed, but canonical
  authority has **not** yet transferred from `RSP-SOURCES-V8-FREEZE1`. Do
  not treat the mere presence of this directory as proof of canonical
  effectivity — check the actual Git commit/push history and the recorded
  `pnpm validate` result.
- **Once this directory exists AND the verified promotion gate has fully
  completed** (independently confirmed: owner-authorized commit,
  post-commit `pnpm validate` PASS, and a verified push to `origin/main`):
  `RSP-SOURCES-V9-FREEZE1` becomes canonical authority in place of
  `RSP-SOURCES-V8-FREEZE1` above, with no further edit to this file
  required for that transfer to take effect. This section is then updated
  only to describe `rsp-1-v9-freeze1/` the same way `rsp-0-v8-freeze1/` is
  described above (contents, digest, closure report), as a documentation
  courtesy — not as what makes it canonical.

## rsp-6-v10-freeze1/

Self-activating on this directory's own physical state and on external
Git/validation/push evidence, not on any edit to this file (mirrors
`rsp-1-v9-freeze1/`'s pattern above, one generation later):

- **If this directory does not exist:** `RSP-SOURCES-V10-FREEZE1` is an
  accepted, final-promotion-prepared revision — final independent review
  returned PASS on the corrected
  `RSP-SOURCES-V10-RSP6-7-ALIGNMENT-CANDIDATE` (CORR1, CORR2), and the
  owner accepted it on 2026-09-23 as the **RSP-6/RSP-7 alignment basis**,
  authorizing final V10 promotion preparation. **That acceptance did not,
  by itself, make this revision canonical** — see
  `SOURCE-SET-IDENTITY.md`'s "Promotion Rule". Its promotion-prepared
  content lives at
  `governance/candidates/source-set-v10-freeze1-promotion-prep/` (Sources
  `00—19`, digest
  `e31f804a8822245f12f84eb69923f96f37b0556862731ada8dc31e4b7d021036`, plus
  its own identity/report/manifest artifacts) — local, pre-promotion
  change-control material, not yet a durable committed path.
  `RSP-SOURCES-V9-FREEZE1` above remains current canonical authority.
- **If this directory exists but the verified promotion gate has not yet
  fully completed** (owner-authorized commit, post-commit `pnpm validate`
  PASS, and a verified push to `origin/main` not all independently
  confirmed complete against the commit that created it) — **the case
  right now, as of this filesystem-preparation snapshot, 2026-09-23**: the
  mechanical archival copy has executed (this directory is a byte-for-byte
  mirror of `governance/candidates/source-set-v10-freeze1-promotion-prep/`,
  digest `e31f804a8822245f12f84eb69923f96f37b0556862731ada8dc31e4b7d021036`),
  but canonical authority has **not** yet transferred from
  `RSP-SOURCES-V9-FREEZE1`. Do not treat the mere presence of this
  directory as proof of canonical effectivity — check the actual Git
  commit/push history and the recorded `pnpm validate` result.
- **Once this directory exists AND the verified promotion gate has fully
  completed:** `RSP-SOURCES-V10-FREEZE1` becomes canonical authority in
  place of `RSP-SOURCES-V9-FREEZE1` above, with no further edit to this
  file required for that transfer to take effect. This section is then
  updated only to describe `rsp-6-v10-freeze1/` the same way
  `rsp-0-v8-freeze1/` is described above (contents, digest, closure/
  promotion-prep report), as a documentation courtesy — not as what
  makes it canonical.

Canonical Sources 00—19 digest (mechanical archival copy; not yet
canonical authority — see above):
`e31f804a8822245f12f84eb69923f96f37b0556862731ada8dc31e4b7d021036`

## If you think something here is wrong

Do not fix it here. Open a source-alignment issue for the milestone that owns the
relevant implementation. A new source revision, if ever warranted, is created and
identified separately and does not overwrite this freeze.
