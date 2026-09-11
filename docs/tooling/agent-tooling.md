# Agent / developer tooling

These tools support coding agents working on RetroStage Prep. **None of them are
RetroStage Prep application or runtime dependencies** and none may be added to a
product `package.json` (AGENTS.md §7).

Verified on this machine: 2026-09-11.

| Tool | Version | Purpose | Config (shared / tracked) | Config (local / ignored) |
|---|---|---|---|---|
| Serena | 1.7.0 (`serena`, via `uv` 0.12.12) | Semantic code intelligence (LSP-backed symbol search / edit) | `.serena/project.yml` | `.serena/project.local.yml`, `.serena/cache/` (see `.serena/.gitignore`) |
| Repomix | 1.18.0 (`npx repomix@latest`) | Pack repository context for AI review / handoff | `repomix.config.json` | `repomix-output.*` |
| GitHub MCP server | remote (`api.githubcopilot.com`) | Read-only GitHub repo/issue context | `.mcp.json` (`github`) | OAuth token — in-memory only, never written |
| GitHub CLI | `gh` 2.100.0 | Fallback read access to GitHub | — | token in OS keyring |

MCP client registration (Claude Code):

- `serena` — **user scope** (`~/.claude.json` → `mcpServers`):
  `serena start-mcp-server --context=claude-code --project-from-cwd`.
  Serena's Claude Code hooks are installed in `~/.claude/settings.json`
  (`SessionStart` activate, `PreToolUse` remind + auto-approve, `SessionEnd`
  cleanup). This is the current official Serena → Claude Code integration.
- `repomix` — **project scope** (`~/.claude.json` → `projects[...]/mcpServers`):
  `npx -y repomix@latest --mcp --sandbox .` (sandbox-confined to the repo root).
- `github` — **project scope** (`.mcp.json`, shared). Staged, **not yet
  authenticated** (see below).

---

## Serena

Installed as a `uv` tool (`~/.local/bin/serena`), not in this repo. Project is
already initialized: `.serena/project.yml` exists with `project_name:
RetroStage-Prep`.

- `language_servers: []` for now — correct: there is no application code yet.
- **When RSP-1 creates TypeScript/JavaScript code**, set
  `language_servers: ["typescript"]` in `.serena/project.yml` (Serena's language
  key for both TS and JS; it provisions the TypeScript language server on first
  use). Semantic TS/JS support is available in this Serena version and can be
  activated at that point — it is intentionally not activated now because there
  is nothing to index.
- Serena onboarding (codebase-structure memories) has **not** been performed and
  should wait until real code exists.
- `ignore_all_files_in_gitignore: true` is set, so Serena already respects
  `.gitignore`.

## Repomix

`repomix.config.json` (repo root) is the shared context profile:

- `ignore.useGitignore: true` and `ignore.useDefaultPatterns: true` — respects
  Git ignores and standard noise.
- `security.enableSecurityCheck: true` — Secretlint scan on every pack.
- Custom excludes: release ZIPs, the frozen `historical/` tree, the
  `RSP_CANONICAL_SOURCES_MASTER_BUNDLE.md` mega-file, `.serena/`, `.claude/`,
  `.env*`, and prior `repomix-output.*`.
- Governance (`governance/frozen/rsp-0-v8-freeze1/00..19`), `design/`, and future
  code are included by default.
- Output goes to `repomix-output.xml`, which is git-ignored. **Do not commit a
  Repomix output as repository source.** Deliberately widen a pack for a specific
  handoff with `--include "governance/frozen/**"` etc. on the CLI.

Sanity-checked 2026-09-11: `npx repomix@latest` → 50 files, ~102k tokens,
security check clean.

The MCP server runs with `--sandbox .` so its file access is confined to the
repository root.

## GitHub MCP server (official) — STAGED, NOT AUTHENTICATED

`.mcp.json` registers the **remote** official server
(`https://api.githubcopilot.com/mcp/`) with the smallest useful surface:

```
X-MCP-Readonly: true
X-MCP-Toolsets: repos,issues
```

Read-only, limited to repository + issue reads (authority rank 4 is "the
currently authorized GitHub Issue"). `pull_requests` and `actions` can be added
to `X-MCP-Toolsets` later if a task needs them; write access must not be enabled
without explicit owner authorization.

Docker is **not** installed on this machine, so the local/container server
(which would need a Personal Access Token) is deliberately not used. **No GitHub
token is created, printed, or committed** — the remote server uses OAuth held in
memory only.

### Owner action required to activate it

1. Start Claude Code in this repo and approve the project MCP server when
   prompted (`github` from `.mcp.json`).
2. Run `/mcp`, select **github**, choose **Authenticate** — this opens a browser
   OAuth flow against your GitHub account.
3. After the browser flow completes, `claude mcp get github` should show
   **Connected**.

Until then `claude mcp list` shows `github` as pending/needs-auth, which is
expected. If you prefer not to use the MCP server at all, the `gh` CLI is already
authenticated for read access, or run `claude mcp remove github -s project`.
