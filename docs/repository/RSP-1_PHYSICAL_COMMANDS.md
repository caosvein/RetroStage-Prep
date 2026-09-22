# RSP-1 Physical Repository Commands

**Document ID:** `RSP-1_PHYSICAL_COMMANDS`
**Status:** Repository implementation record (not a frozen source)
**Task:** RSP-1D FINAL — Clean-Clone Reproducibility Proof
**Recorded at commit:** `33e72f00e682e6ef16f4672026bd14f6864af071` (`main`,
RSP-1D-CORR1 lockfile correction, CLOSED / PASS / PUSHED)

This document records only commands that physically exist in this repository
and have actually been executed successfully, as of the commit above. It does
not invent commands for future milestones. See
`docs/source-alignment/RSP-1_SOURCE07_PHYSICAL_TRUTH_ALIGNMENT.md` for why
this document exists separately from frozen Source 07 §7.

## Repository

- Repository: `https://github.com/caosvein/RetroStage-Prep.git`
- Primary branch: `main`

## Toolchain

- Node version: `v24.21.0` (admitted RSP-1A baseline: 24.21.x)
- Package manager: `pnpm 12.3.4`
- Electron version: `44.3.0`

## Install

```text
pnpm install
```

Physically succeeds in the development working copy.

```text
pnpm install --frozen-lockfile
```

Physically succeeds — proven twice on 2026-09-11: once in the
development working copy after the RSP-1D-CORR1 lockfile correction,
and once from a fresh `git clone` of `origin/main` at
`33e72f00e682e6ef16f4672026bd14f6864af071` into
`C:\Temp\rsp1d-final-clean-clone` (no reuse of the development
repository's `node_modules`, `dist`, workspace links, untracked files,
or review ZIPs). In the clean clone: 124 packages installed, exit code
0, `git status --short` empty afterward (no tracked mutation —
`pnpm-lock.yaml` untouched by the install). The RSP-1D lockfile gap
(`importers["packages/contracts"]` missing) is resolved as of
RSP-1D-CORR1; see `docs/repository/RSP-1_CLOSURE.md`.

## Dev (desktop shell)

```text
pnpm run dev
```

Physically succeeds from a clean clone (RSP-1D FINAL, 2026-09-11): run
from `C:\Temp\rsp1d-final-clean-clone` after the clean-clone
`pnpm install --frozen-lockfile` above. Confirmed on the real desktop:
an Electron window titled "RetroStage Prep" opened (verified by
`Get-Process electron` reporting a non-zero `MainWindowHandle` and by
screenshot), rendering "RetroStage Prep" / "Desktop application shell
— RSP-1B"; no preload parse/load error and no obvious Electron startup
error appeared. All four spawned `electron.exe` processes were then
terminated (`taskkill /IM electron.exe /F /T`), and no
clone-specific `node.exe`/`vite` process or listener on port 5173
remained afterward.

## Verify frozen sources

```text
pnpm run verify:frozen
```

## Typecheck

```text
pnpm run typecheck
```

## Lint

```text
pnpm run lint
```

## Test

```text
pnpm run test
```

10 tests pass (3 governance/frozen-source tests + 7 `packages/contracts`
tests).

## Targeted contracts test

```text
node --test packages/contracts/src/index.test.ts
```

## Canonical / frozen-source test

```text
node --test tools/governance/verify-frozen-sources.test.ts
```

## Build

```text
pnpm run build
```

Physically succeeds, including explicitly from the clean clone
(RSP-1D FINAL: `pnpm run build` run standalone after `pnpm run
validate`, both PASS, exit code 0).

## Validate

```text
pnpm run validate
```

Runs `verify:frozen && typecheck && lint && test && build` in
sequence. Physically succeeds from the clean clone (RSP-1D FINAL,
2026-09-11): verify:frozen PASS (digest
`860fb22101d5a88f6203e91aa128558fb30ede331c949f53e05a009f36bc0bf9`
unchanged), typecheck PASS, lint PASS, test 10/10 PASS, build PASS,
exit code 0.

## Package

```text
Package command: NOT ESTABLISHED IN RSP-1
```

No packaging command (Electron Forge or otherwise) physically exists in
this repository. None is added by this task.
