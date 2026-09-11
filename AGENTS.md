# AGENTS.md — RetroStage Prep cross-agent operating contract

This is the single operating contract for every coding agent working in this
repository (ChatGPT / Codex, Claude Code, and any future agent). Claude Code
loads it via `CLAUDE.md`. If you are an agent and have not read this file, stop
and read it now.

It does not replace the canonical sources; it tells you how to work within them.

---

## 1. Authority order (highest wins)

1. Frozen V8 canonical Sources `00–19` — `governance/frozen/rsp-0-v8-freeze1/00..19_*.md`
2. RSP-0 closure evidence & source-set identity — `SOURCE-SET-IDENTITY.md`,
   `RSP-0-FREEZE1-CLOSURE-REPORT.md`, `SOURCE-MANIFEST.tsv` in the same frozen folder
3. `PROJECT-STATE.md` (repo root)
4. The currently authorized GitHub Issue / task
5. UI/UX Design Pack V1 — `design/uiux/v1/` (non-canonical, source-aligned guidance)
6. Existing repository implementation

If a lower level contradicts a higher level, the higher level wins. If
implementation reveals a genuine contradiction *inside* the frozen sources,
raise it as a **source-alignment issue** for the owning milestone / change-control
path — never edit frozen governance to make the contradiction go away.

## 2. Milestone status

- **RSP-0 — Canonical Source Foundation: `CLOSED / PASS / FROZEN`** (revision
  `RSP-SOURCES-V8-FREEZE1`). Do not reopen it for ordinary implementation detail.
- **RSP-1 — Repository Bootstrap: ACTIVE (next).** Application implementation
  (Electron, React, Babylon.js, TypeScript package architecture, asset processing,
  UI, RSP-1 feature code) has **not** started and must not start until an
  authorized task says so.

## 3. One active implementation task

Exactly one active implementation task at a time unless the owner explicitly
partitions the work. Each task has an explicit **allowed scope** and **forbidden
scope** recorded at entry. Finish, validate, and close the current task before
starting another.

## 4. Frozen-source protection

`governance/frozen/` is immutable. Never modify, reformat, re-encode, rename, move,
or delete anything under `governance/frozen/rsp-0-v8-freeze1/` (Sources `00–19`,
closure report, identity, manifest, changelogs, historical sets). The canonical
Sources `00–19` digest must stay reproducible from the repository:

```
860fb22101d5a88f6203e91aa128558fb30ede331c949f53e05a009f36bc0bf9
```

(algorithm: SHA-256 over UTF-8 lines `<filename>\t<SHA-256(file)>` for Sources
00–19, sorted by filename, joined with LF, no trailing newline —
`governance/verification/` holds the recorded check; `.gitattributes` pins
`governance/frozen/rsp-0-v8-freeze1/**` as `-text` so bytes never drift.)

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
