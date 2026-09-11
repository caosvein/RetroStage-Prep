# RetroStage Prep

PS1 / PS2-era asset-level aesthetic translation tool. Separate product from
RetroStage Maker (which remains the canonical downstream authority).

**Status:** `RSP-1 — Repository Bootstrap` (active). RSP-0 Canonical Source
Foundation is `CLOSED / PASS / FROZEN`. **No application code exists yet.**

## Where things are

| Path | What |
|---|---|
| `AGENTS.md` | Cross-agent operating contract — read this first |
| `CLAUDE.md` | Claude Code entry (imports `AGENTS.md`) |
| `PROJECT-STATE.md` | Machine-readable current state |
| `governance/frozen/rsp-0-v8-freeze1/` | **Immutable** frozen V8 canonical Sources 00–19 + closure evidence |
| `governance/verification/` | Independent checks against the frozen material |
| `design/uiux/v1/` | UI/UX Design Pack V1 — non-canonical, source-aligned guidance |
| `releases/source-foundation/` | Preserved source/design ZIP evidence artifacts |
| `docs/tooling/agent-tooling.md` | Serena / Repomix / GitHub MCP setup |

## Authority order

Frozen Sources 00–19 → RSP-0 closure evidence → `PROJECT-STATE.md` → authorized
GitHub task → UI/UX Design Pack V1 → existing implementation. Higher wins.

## Canonical source digest

```
RSP-SOURCES-V8-FREEZE1
Sources 00–19 SHA-256 set digest:
860fb22101d5a88f6203e91aa128558fb30ede331c949f53e05a009f36bc0bf9
```
