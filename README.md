# RetroStage Prep

PS1 / PS2-era asset-level aesthetic translation tool. Separate product from
RetroStage Maker (which remains the canonical downstream authority).

**Status:** RSP-0 Canonical Source Foundation remains `CLOSED / PASS /
FROZEN`. RSP-1's status is self-activating on one condition — whether the
V9 promotion commit (`governance/frozen/rsp-1-v9-freeze1/` plus the
repository-transition files) has been successfully pushed and the remote
`main` SHA independently verified. **Until that verified push:** current
canonical authority is `RSP-SOURCES-V8-FREEZE1`, and `RSP-1 — Repository
Bootstrap` is `OPEN / PROMOTION-PREPARED` (independent review PASS and
explicit owner acceptance of the alignment basis, `RSP-SOURCES-V9-FREEZE1`,
occurred 2026-09-12 — that authorized final promotion preparation only, not
closure). **Once that exact commit is verified on `origin/main`:** this
same status takes effect with no further commit needed —
`RSP-SOURCES-V9-FREEZE1` is current canonical authority, `RSP-1 —
Repository Bootstrap` is `CLOSED / PASS`, and `RSP-2 — Dependency Admission
and Security Baseline` is `AUTHORIZED / NOT YET IMPLEMENTED` as the next
milestone. A minimal Electron + React desktop shell (`apps/desktop`) and
one headless shared-contracts package (`packages/contracts`) physically
exist, build, test, and launch from a clean clone — no product/domain
functionality (asset processing, translation, UI beyond the shell,
Babylon.js) has been implemented.

## Where things are

| Path | What |
|---|---|
| `AGENTS.md` | Cross-agent operating contract — read this first |
| `CLAUDE.md` | Claude Code entry (imports `AGENTS.md`) |
| `PROJECT-STATE.md` | Machine-readable current state |
| `governance/candidates/source-set-v9-freeze1-promotion-prep/` | Local, pre-promotion change-control material: the accepted, final V9 promotion-prepared Sources 00–19 + closure evidence (the accepted RSP-1 alignment basis). Not itself a durable canonical path — once the verified promotion gate completes, an authorized byte-for-byte copy of this content becomes canonical at `governance/frozen/rsp-1-v9-freeze1/` |
| `governance/frozen/rsp-0-v8-freeze1/` | **Immutable** frozen V8 canonical Sources 00–19 + closure evidence (RSP-0 predecessor) |
| `governance/verification/` | Independent checks against the frozen/canonical material |
| `apps/desktop/` | Electron + React desktop shell (RSP-1B) |
| `packages/contracts/` | Headless shared-contracts package, zero dependencies (RSP-1C) |
| `design/uiux/v1/` | UI/UX Design Pack V1 — non-canonical, source-aligned guidance |
| `releases/source-foundation/` | Preserved source/design ZIP evidence artifacts |
| `docs/dependency-admission/` | RSP-1A/RSP-1B dependency admission records |
| `docs/tooling/agent-tooling.md` | Serena / Repomix / GitHub MCP setup |

## Authority order

Self-activating on the verified-push condition described above (see
`AGENTS.md` §1 for the full two-state statement, corrected by
RSP-1F-CORR4/CORR5). **Until that verified push:** frozen V8 canonical
Sources 00–19 → V8's own source-set identity/closure evidence →
`PROJECT-STATE.md` → authorized GitHub task → UI/UX Design Pack V1 →
existing implementation. (Final V9 Sources 00–19 are prepared and
accepted as the RSP-1 alignment basis, not yet canonical.) **Once
verified:** final V9 Sources 00–19 → V9 source-set identity/closure
evidence → frozen V8 predecessor evidence → `PROJECT-STATE.md` →
authorized GitHub task → UI/UX Design Pack V1 → existing implementation.
Higher wins either way.

## Canonical source digest

```
RSP-SOURCES-V9-FREEZE1 (accepted RSP-1 alignment basis; becomes current
canonical authority, and RSP-1 CLOSED / PASS, only once its promotion
commit is verified pushed to origin/main)
Sources 00–19 SHA-256 set digest:
30529dfe364e85afe233757a2be546094be94558d87e4278aaf92df1bdc7fc63

RSP-SOURCES-V8-FREEZE1 (RSP-0 predecessor; current canonical authority
until that verified push)
Sources 00–19 SHA-256 set digest:
860fb22101d5a88f6203e91aa128558fb30ede331c949f53e05a009f36bc0bf9
```
