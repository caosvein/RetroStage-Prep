# AGENTS.md — RetroStage Prep cross-agent operating contract

This is the single operating contract for every coding agent working in this
repository (ChatGPT / Codex, Claude Code, and any future agent). Claude Code
loads it via `CLAUDE.md`. If you are an agent and have not read this file, stop
and read it now.

It does not replace the canonical sources; it tells you how to work within them.

---

## 1. Authority order (highest wins)

Authority order is self-activating on the same one condition as §2's
milestone status: whether the V9 promotion commit
(`governance/frozen/rsp-1-v9-freeze1/` plus the repository-transition
files) has been successfully pushed and the remote `main` SHA
independently verified (corrected by RSP-1F-CORR4 — a prior version of
this section ranked prepared, non-canonical V9 above canonical V8
unconditionally, before the verified promotion gate had run).

**Until that verified push** (current order):

1. Frozen V8 canonical Sources `00–19` — `governance/frozen/rsp-0-v8-freeze1/00..19_*.md`
   — current canonical authority.
2. V8's own source-set identity & closure evidence —
   `governance/frozen/rsp-0-v8-freeze1/SOURCE-SET-IDENTITY.md`,
   `RSP-0-FREEZE1-CLOSURE-REPORT.md`, `SOURCE-MANIFEST.tsv`.
3. `PROJECT-STATE.md` (repo root)
4. The currently authorized GitHub Issue / task
5. UI/UX Design Pack V1 — `design/uiux/v1/` (non-canonical, source-aligned guidance)
6. Existing repository implementation

(Final V9 canonical Sources `00–19` — revision `RSP-SOURCES-V9-FREEZE1`,
accepted by the owner 2026-09-12 after independent review PASS, prepared
under RSP-1F and currently located at
`governance/candidates/source-set-v9-freeze1-promotion-prep/` — are the
accepted RSP-1 alignment basis and final promotion-prep content, but do
**not** outrank V8 yet; mechanical archival into
`governance/frozen/rsp-1-v9-freeze1/` requires explicit Git authorization
and has not executed.)

**Once that exact promotion commit is verified on `origin/main`** (this
same list takes effect with no further edit to this file needed; ordering
of the top three levels corrected by RSP-1F-CORR5 — V9's own identity/
closure evidence outranks immutable V8 predecessor evidence, not the
other way around):

1. Final V9 canonical Sources `00–19` — revision `RSP-SOURCES-V9-FREEZE1`,
   now at `governance/frozen/rsp-1-v9-freeze1/00..19_*.md`.
2. V9 source-set identity & RSP-1 closure evidence — now at
   `governance/frozen/rsp-1-v9-freeze1/` — `SOURCE-SET-IDENTITY.md`,
   `RSP-1-FREEZE1-CLOSURE-REPORT.md`, `SOURCE-MANIFEST.tsv`.
3. Frozen V8 canonical Sources `00–19` —
   `governance/frozen/rsp-0-v8-freeze1/00..19_*.md` — immutable predecessor
   evidence. Six of its twenty sources (`02, 03, 06, 07, 08, 09`) are
   superseded in content by V9 above; the remaining fourteen are carried
   forward byte-identical and are still V9's own current text for those
   sources; V8's own identity/closure evidence in
   `governance/frozen/rsp-0-v8-freeze1/` remains as predecessor record.
4. `PROJECT-STATE.md` (repo root)
5. The currently authorized GitHub Issue / task
6. UI/UX Design Pack V1 — `design/uiux/v1/` (non-canonical, source-aligned guidance)
7. Existing repository implementation

If a lower level contradicts a higher level, the higher level wins, under
whichever of the two states above currently applies. If implementation
reveals a genuine contradiction *inside* the frozen sources, raise it as a
**source-alignment issue** for the owning milestone / change-control
path — never edit frozen governance to make the contradiction go away.

## 2. Milestone status

- **RSP-0 — Canonical Source Foundation: `CLOSED / PASS / FROZEN`** (revision
  `RSP-SOURCES-V8-FREEZE1`). Do not reopen it for ordinary implementation detail.
- **RSP-1 — Repository Bootstrap.** Independent review PASS and explicit
  owner acceptance of the RSP-1 alignment basis (`RSP-SOURCES-V9-FREEZE1`)
  occurred 2026-09-12, authorizing final V9 promotion preparation — **that
  did not, by itself, close RSP-1**. Effective status is self-activating on
  one condition: whether the promotion commit containing
  `governance/frozen/rsp-1-v9-freeze1/` plus the repository-transition
  files has been successfully pushed and the remote `main` SHA
  independently verified.
  - **Until that verified push:** current canonical authority remains
    `RSP-SOURCES-V8-FREEZE1`; RSP-1 is `OPEN / PROMOTION-PREPARED`. Do not
    treat RSP-1 as closed or `RSP-SOURCES-V9-FREEZE1` as canonical.
  - **Once that exact promotion commit is verified on `origin/main`:** this
    same status takes effect with no further state-flip commit needed —
    `RSP-SOURCES-V9-FREEZE1` becomes current canonical authority and
    **RSP-1 — Repository Bootstrap becomes `CLOSED / PASS`**. The physical
    repository/toolchain/shell/contracts baseline it established remains
    exactly as recorded and is not touched by RSP-2. Do not reopen RSP-1
    for ordinary implementation detail.
- **RSP-2 — Dependency Admission and Security Baseline.** Scope is defined
  by Source 01 and is not redefined here.
  - **Until the verified push above:** RSP-2 is `NOT YET AUTHORIZED`; RSP-1
    remains the open milestone.
  - **Once that exact promotion commit is verified on `origin/main`:** RSP-2
    becomes `AUTHORIZED / NOT YET IMPLEMENTED (active/next)` with no
    further state-flip commit needed.
  Application implementation beyond what RSP-1 physically established — the
  Electron/React desktop shell and the TypeScript/`packages/contracts`/
  tooling baseline **only** — has **not** started and must not start until
  an authorized task says so. Explicitly: Babylon.js is **not** physically
  admitted (a source-level candidate only, Source 06 §20); no asset-
  processing code exists; no RSP-2 implementation exists.

## 3. One active implementation task

Exactly one active implementation task at a time unless the owner explicitly
partitions the work. Each task has an explicit **allowed scope** and **forbidden
scope** recorded at entry. Finish, validate, and close the current task before
starting another.

## 4. Frozen-source protection

`governance/frozen/` is immutable. Never modify, reformat, re-encode, rename, move,
or delete anything under `governance/frozen/rsp-0-v8-freeze1/` (Sources `00–19`,
closure report, identity, manifest, changelogs, historical sets) or, once it
exists, under `governance/frozen/rsp-1-v9-freeze1/` (the final V9 Sources
`00–19`, closure report, identity, manifest, changelogs). The canonical
Sources `00–19` digests must stay reproducible from the repository:

```
V8 (RSP-0, immutable predecessor evidence; current canonical authority until the V9 promotion commit below is verified pushed): 860fb22101d5a88f6203e91aa128558fb30ede331c949f53e05a009f36bc0bf9
V9 (RSP-1 accepted alignment basis, RSP-SOURCES-V9-FREEZE1; becomes canonical authority once its promotion commit is verified on origin/main): 30529dfe364e85afe233757a2be546094be94558d87e4278aaf92df1bdc7fc63
```

(algorithm: SHA-256 over UTF-8 lines `<filename>\t<SHA-256(file)>` for Sources
00–19, sorted by filename, joined with LF, no trailing newline —
`governance/verification/` holds the recorded checks; `.gitattributes` pins
both `governance/frozen/rsp-0-v8-freeze1/**` and, once populated,
`governance/frozen/rsp-1-v9-freeze1/**` as `-text` so bytes never drift.)

Until the V9 mechanical archival copy into `governance/frozen/rsp-1-v9-freeze1/`
actually executes (it requires explicit Git authorization and has not yet
happened), the accepted, final V9 content is physically located at
`governance/candidates/source-set-v9-freeze1-promotion-prep/` and carries
the same protection: do not modify it to "fix" a review finding after
acceptance — open a new source-alignment task instead.

## 5. No unrelated refactors

A task — including a bug/correction task — stays narrow. A failing test is not
permission to refactor unrelated packages, add dependencies, change profile
semantics, expand format support, redesign UI, or change the package format.
Open a separate task when the issue is outside the current authority
(Source 04 §11, §14).

## 6. No premature future milestones

Do not build ahead of the authorized milestone. No speculative helper scripts,
no CI before real repository commands and a real toolchain exist, no application
architecture beyond empty governance-required directories, no RetroStage Maker
source changes, no bridge work.

## 7. Dependency & license discipline

- Nothing is "installed" until it is in a committed manifest + lockfile and its
  admission is recorded in Source 06.
- Before first production use of any dependency, run the Source 04 §8 admission
  workflow: exact package + exact version/commit, direct license, transitive
  licenses, bundled binaries, native/WASM artifacts, enabled optional deps,
  attribution obligations, role classification, targeted validation.
- A permissive top-level license is **not** sufficient when transitive or binary
  terms differ. Default-reject AGPL / SSPL-like / non-commercial / no-derivatives
  / unlicensed code (Source 06 §2).
- Native/WASM components get a dedicated review (Source 04 §9, Source 06 §5):
  upstream, build origin, binary identity + SHA-256, platform/ABI, sandbox
  boundary, resource limits, clean-machine load proof. No opaque binary is
  checked in or fetched at runtime without an explicit decision.
- Agent tooling (Serena, Repomix, GitHub MCP, etc.) is **developer/agent
  tooling only** — never add it to RetroStage Prep application/runtime
  dependencies.

## 8. Validation before promotion

Follow the Source 04 §3 task lifecycle: baseline → contract → implement →
targeted validation → affected regression → canonical validation → exact diff
review → independent review when required → stage → commit → post-commit
validation → push when required → source alignment → close.

- A visual/preview result never closes a translation task by itself; structural,
  semantic, metric, preservation and (where relevant) mask/motion/retarget
  evidence are required (Source 04 §5, §7).
- Preview behavior does not prove exported-asset behavior; generic export and
  RetroStage interchange are separate proofs.
- Agent-generated `READY` / `PASS` / `DONE` text is never sufficient on its own
  (Source 04 §15).
- Source files (`02`, `03`, `05`, `06`, `07`, …) are updated **after** an
  implementation change is accepted, from evidence — not before, and not the
  frozen set.

## 9. Git safety

- No destructive Git operations: no `reset --hard`, no `checkout --`/`restore`
  that discards work, no branch deletion, no history rewrite, no `rebase`,
  no `commit --amend` on shared history, no `merge`/`publish` without
  authorization.
- **No force push** (`--force`, `--force-with-lease`) ever, unless the owner
  explicitly authorizes that specific push.
- **No `--no-verify`** and no other bypassing of hooks / checks / signing.
- No pushing, no remote branch changes, no GitHub setting changes, no
  externally-visible Issues/PRs, and no releases without explicit owner
  authorization.
- Commit only reviewed scope: inspect the exact diff, staged files, and
  untracked files; exclude local/generated artifacts. Commit messages name the
  milestone/task, not just "fix". Do not commit at all until the owner asks for
  the baseline commit. Coding agents do not commit/push/reset/rebase/amend
  without explicit authorization (Source 04 §2.15, §12).

## 10. No committed credentials

Never create, print, paste, echo, or commit a token, key, password, OAuth
secret, `.env` value, or `.npmrc`/`.netrc` auth line. Use OS keychain / OAuth /
securely-supplied environment variables. If a task needs a credential you do not
have, stop and ask the owner. `.gitignore` covers the common cases — do not
defeat it.

## 11. Implementation agent ≠ reviewer

The agent that implements a change and the agent that performs the independent
review should preferably be **different agents/sessions**. Independent review is
required wherever Source 04 calls for it (native/WASM, untrusted input, milestone
closure, profile-sensitive quality, source-alignment conflicts).

## 12. Agents are assistants, not authority

Agents may inspect, propose, implement within exact scope, run approved commands,
and produce evidence. Agents must not silently broaden product scope, admit
dependencies, alter licenses, redefine canonical data, change profile meaning,
create a direct RetroStage dependency, or perform unauthorized Git actions.
RetroStage Maker remains the canonical downstream authority; RetroStage Prep must
never depend on it.

---

**Start every repository task by recording baseline evidence** (branch, HEAD,
clean/dirty, untracked, relevant versions, active source/milestone, allowed
paths, forbidden paths) — Source 04 §4.
