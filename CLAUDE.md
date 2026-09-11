# CLAUDE.md

The operating contract for this repository is shared across all coding agents and
lives in **AGENTS.md**. It is imported here so Claude Code loads it automatically:

@AGENTS.md

Do not restate or fork that contract in this file — there is exactly one copy.
Claude-Code-specific notes only go below.

## Claude Code notes

- Agent/developer tooling for this repo: Serena (semantic code intelligence) and
  Repomix (repository-context packing) are configured; the official GitHub MCP
  server is staged read-only but needs owner OAuth. See
  `docs/tooling/agent-tooling.md`.
- This repository is at milestone **RSP-1 — Repository Bootstrap**. No product
  code exists yet. Do not scaffold Electron/React/Babylon.js/TypeScript packages
  or install product dependencies until an authorized task directs it
  (`PROJECT-STATE.md`, AGENTS.md §2, §6).
- If the `@AGENTS.md` import mechanism is unavailable in your Claude Code
  version, read `AGENTS.md` directly at the start of every session rather than
  copying its text here.
