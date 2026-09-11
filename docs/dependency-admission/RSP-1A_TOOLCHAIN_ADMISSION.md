# RSP-1A — Toolchain Dependency Admission Report

**Package:** `RSP-1A-REPOSITORY-TOOLCHAIN-BASELINE`
**Scope:** development-tooling admission only (typecheck/lint/test/build toolchain).
Zero product/runtime dependencies are introduced by this task.

**Evidence sources (final package):**
1. `RSP-1A-VALIDATION-RUN-OLD.log` — a real command run performed by the repository
   owner on `DESKTOP-Q0D9CLB`, 2026-09-11 19:44–19:45 (local time), against Node
   `v24.19.0` / pnpm `12.3.4`. Captures the full dependency-resolution evidence
   (`pnpm list --depth Infinity`, `pnpm licenses list`, `pnpm audit`) and a
   `pnpm run lint` failure that was subsequently corrected (see §9.6).
2. A direct, fresh read of the live `pnpm-lock.yaml` and `.git` state performed by
   this task on 2026-09-11, independent of any log file — used to confirm the
   dependency set captured in (1) is still exactly what is resolved on disk today
   (see §2).
3. The repository owner's direct report of a third validation round (Node
   `v24.21.0`, pnpm `12.3.4`): `pnpm verify:frozen`, `pnpm typecheck`, `pnpm lint`,
   `pnpm test`, `pnpm run build`, and `pnpm validate` all PASS. **This round has no
   captured log transcript** — it is recorded here as owner-attested, not
   independently re-derived by this task. See §9.7.
4. Independent review of RSP-1A: **PASS**. Following that verdict, the owner
   authorized staging exactly the reviewed 11-path RSP-1A scope. The owner ran
   `git add` and reported real `git status --short` / `git diff --cached --stat`
   / `git diff --cached --check` / `git diff --cached` output on 2026-09-11,
   which this task cross-checked line-for-line against the reviewed scope. See
   §9.7 for the current staging state. No commit and no push have occurred.

This document restates evidence from real command runs; it does not re-derive
findings from expectation.

---

## 1. Direct devDependencies admitted and physically resolved

| Package | Admitted version | Resolved version | License |
|---|---|---|---|
| `typescript` | `6.0.3` | `6.0.3` | Apache-2.0 |
| `eslint` | `10.10.0` | `10.10.0` | MIT |
| `typescript-eslint` | `8.70.0` | `8.70.0` | MIT |
| `@types/node` | `24.13.4` | `24.13.4` | MIT |

All four resolved to **exactly** their admitted version. No floating ranges, no
Git URLs. `node:test` (built-in) needed no package. Reconfirmed directly against
the live `pnpm-lock.yaml` importer block on 2026-09-11 (evidence source 2 above).

Product/runtime dependency count: **0**. `installed_product_dependencies: NONE`
holds — every package above is `devDependencies`-only.

## 2. Transitive closure

`pnpm list --depth Infinity` resolved **97 packages** into `node_modules`
(168 tree entries counting repeated peer-dependency references, e.g.
`typescript@6.0.3 peer` appearing under multiple consumers — normal pnpm
tree-rendering behavior, not 97 vs 168 distinct physical packages). Source:
evidence source 1.

**Independently reconfirmed 2026-09-11** by parsing the live `pnpm-lock.yaml`
directly (evidence source 2): the `packages:` resolution block contains exactly
**97** distinct `name@version` entries, and the four `devDependencies` specifiers
in the `importers` block match §1 exactly. The dependency set captured by the
real `pnpm list`/`licenses`/`audit` run in evidence source 1 is therefore
confirmed still current — no `pnpm install` has changed the resolved tree since.

The full tree is standard ESLint 10 / typescript-eslint 8 ecosystem tooling:
`@eslint/*`, `@typescript-eslint/*`, `@humanfs/*`, `@humanwhocodes/*`, `acorn`,
`ajv`, `debug`, `espree`, `optionator`, `semver`, `tinyglobby`, `ts-api-utils`,
`cacheable`/`keyv`/`hookified`/`qified` (ESLint 10's new file-entry-cache
storage backend), and their own small dependency chains. Nothing outside this
recognizable dev-tooling surface was resolved.

## 3. Licenses

`pnpm licenses list` output (evidence source 1, captured verbatim in the run
log) covers all 97 resolved packages. Every license found belongs to Source 06
§2's preferred or unambiguously-permissive set:

- **MIT** — large majority of the tree.
- **Apache-2.0** — `typescript`, `@eslint/*` core packages, `@humanfs/*`,
  `@humanwhocodes/*`, `eslint-visitor-keys`.
- **BSD-2-Clause** — `eslint-scope`, `espree`, `esrecurse`, `estraverse`,
  `esutils`, `uri-js`.
- **BSD-3-Clause** — `esquery`.
- **ISC** — `flatted`, `glob-parent`, `isexe`, `semver`, `which`.
- **BlueOak-1.0.0** — `minimatch` (v10+). Not one of Source 06 §2's named
  preferred identifiers, but a modern OSI-approved permissive license with no
  copyleft, no field-of-use, no attribution burden beyond the license text
  itself — functionally equivalent to MIT/BSD for this use. Flagged in §9 for
  the record rather than silently normalized into "MIT".

**Zero** packages fell into a Source 06 §2 default-rejection class (no GPL,
AGPL, SSPL-like, non-commercial, no-derivatives, or unlicensed code appeared
anywhere in the resolved tree). Valid as of this report per the §2 reconfirmation
that the resolved set is unchanged.

## 4. Lifecycle / build scripts

pnpm's install output (evidence source 1) contains no "Ignored build scripts"
notice and no lifecycle-script execution log entries. Cross-checking the
resolved package list against known native/build-script packages (node-gyp
consumers, prebuilt binary installers, etc.) found none. **No package in this
tree declares an install/postinstall/prepare script requiring pnpm's
script-approval gate.**

## 5. Native / WASM / opaque binary result

**Native/WASM component count: 0**, matching RSP-1A's admission ceiling
exactly. No `.node` binaries, no WASM payloads, no bundled platform-specific
artifacts appear anywhere in the resolved tree — reconfirmed against the full
97-package name list read directly from `pnpm-lock.yaml` on 2026-09-11; nothing
outside pure-JS/TS tooling packages appears anywhere in it.

## 6. Security audit

```
pnpm audit --audit-level=high
No known vulnerabilities found
```

Run against the real resolved lockfile, evidence source 1 (2026-09-11 19:44
local). Clean at the `high` threshold requested by RSP-1A §9. Valid as of this
report per the §2 reconfirmation that the resolved set is unchanged.

## 7. Attribution / notices

All admitted and transitive packages carry standard OSS license headers
(MIT/Apache-2.0/BSD/ISC/BlueOak-1.0.0 forms); none impose a distinct
attribution-notice-file obligation beyond retaining their license text, which
`pnpm-lock.yaml` plus each package's own published `LICENSE` already satisfy.
No SBOM/notice-generation tooling is introduced in RSP-1A (out of scope per
§8 — deferred to a later milestone).

## 8. Toolchain versions

| Tool | Admitted / pinned | Second run (captured, 19:44 local) | Third/final run (owner-reported) | Match |
|---|---|---|---|---|
| Node.js | `24.21.0` (`.node-version`, `engines.node`) | `v24.19.0` | `v24.21.0` | **Yes on final round** — see §9.7 |
| pnpm | `12.3.4` | `12.3.4` | `12.3.4` | Yes |
| Corepack | (unpinned) | `0.35.0` | not re-captured | n/a |
| TypeScript | `6.0.3` | `6.0.3` | not re-captured | Yes (unchanged lockfile) |
| ESLint | `10.10.0` | `10.10.0` | not re-captured | Yes (unchanged lockfile) |
| typescript-eslint | `8.70.0` | `8.70.0` | not re-captured | Yes (unchanged lockfile) |
| `@types/node` | `24.13.4` | `24.13.4` | not re-captured | Yes (unchanged lockfile) |

TypeScript / ESLint / typescript-eslint / `@types/node` "not re-captured" rows
are inferred from the unchanged `pnpm-lock.yaml` (§2), not from a fresh
`--version` command in the third round.

## 9. Exceptions / deviations for reviewer attention

1. **Node version deviation — resolved on the final round, with a caveat.**
   The admitted/pinned baseline is `24.21.0`. The developer machine ran the
   *second* validation round still on `v24.19.0` (captured in evidence source 1,
   19:44 local) despite the owner's stated intent to upgrade beforehand — this
   is reported factually rather than smoothed over. The owner reports the
   *third* round ran on `v24.21.0`, matching the pin exactly. This third-round
   Node version is owner-attested (see §9.7), not independently captured in a
   log transcript by this task.
2. **Corepack activation — resolved.** `corepack enable pnpm` initially failed
   with `EPERM: operation not permitted, open 'C:\Program Files\nodejs\pnpm'`
   in a standard (non-elevated) shell — writing pnpm's shim into the global
   Node install directory needs elevated permissions on this machine. A
   one-time elevated PowerShell corepack activation subsequently completed
   successfully. Current machine truth: normal, non-elevated shells now
   resolve and run pnpm `12.3.4` on `PATH` without incident; every command in
   this report's evidence runs used that resolved `pnpm 12.3.4` successfully.
   No further action needed from this task.
3. **`minimatch`'s `BlueOak-1.0.0` license** is not literally named in Source
   06 §2's preferred list — see §3 above. Recommend the license-preference
   list be extended to name it explicitly in a future Source 06 revision;
   not a rejection-class license and not corrected here (Source 06 is frozen
   and out of RSP-1A's writable scope).
4. **`Claude outputs/` directory.** An untracked folder the desktop app
   itself created at the repo root when the owner saved a delivered
   PowerShell validation script inside the connected folder (visible in
   `git status --short` as `?? "Claude outputs/"`). Not created by this task,
   not one of RSP-1A's allowed paths, and **deliberately excluded** from the
   `git add` that staged the reviewed RSP-1A scope (§9.7) — it remains
   untracked (`??`) while the other 11 paths are staged. Owner may move or
   delete it; it does not affect any validation result.
5. **`RSP-1A-VALIDATION-RUN-OLD.log`.** The repository owner renamed the
   second validation run's log (originally `RSP-1A-VALIDATION-RUN.log`) to this
   name after superseding it with a third round. It is gitignored (`*.log`),
   untracked, and harmless; it remains the only on-disk transcript evidence
   for §§2–6 and §9.1's second-round Node observation. Owner may delete once
   review is closed.
6. **`pnpm run lint` — two real failures, both corrected, both re-verified.**
   (a) First failure: `typescript-eslint`'s `parserOptions.projectService`
   auto-discovery only looks for a file literally named `tsconfig.json`, which
   RSP-1A's allowed-paths list does not include; separately, once a project
   pointer is added, type-aware rules cannot be applied to `eslint.config.mjs`
   itself (a plain `.mjs` file, not part of `tsconfig.tools.json`'s
   `include`). **The actual staged fix**, read directly from
   `git diff --cached` on 2026-09-11 (see the correction note immediately
   below): `eslint.config.mjs` builds a `typedToolsConfigs` array by
   `.map()`-ing `tseslint.configs.recommendedTypeChecked` so every entry in it
   carries `files: ["tools/**/*.ts"]`; the exported config then spreads
   `...tseslint.configs.recommended` with **no** `files` restriction (so every
   linted file — `eslint.config.mjs` included — gets the base, untyped
   recommended ruleset and a working parser), followed by
   `...typedToolsConfigs` (so the type-aware rules apply only to
   `tools/**/*.ts`), and a final block — also scoped to `files:
   ["tools/**/*.ts"]` — that sets `parserOptions.project:
   ["./tsconfig.tools.json"]` plus the three custom rules
   (`no-unused-vars`, `consistent-type-imports`, `no-non-null-assertion`). Net
   effect: `eslint.config.mjs` is linted with the untyped recommended ruleset
   only; `tools/**/*.ts` gets full type-aware linting plus the project
   pointer. `tseslint.configs.disableTypeChecked` is not used anywhere in the
   staged file. Owner confirmed this loads correctly.

   **Correction note (made this turn, not smoothed over):** an earlier
   version of this report described a *different* implementation for this
   same fix — an `extends: [tseslint.configs.recommendedTypeChecked]` block
   scoped to `tools/**/*.ts` plus a separate `files: ["eslint.config.mjs"]`
   block using `tseslint.configs.recommended` then
   `tseslint.configs.disableTypeChecked`. That description did not match the
   code actually staged and visible in `git diff --cached` on 2026-09-11. The
   mismatch was caught by comparing this report's prose against the real
   staged diff rather than assumed away, and the paragraph above now
   describes the code that is actually staged. What produced the earlier,
   incorrect description — which of several `eslint.config.mjs` revisions
   this report was written against, and when — was not determined and is not
   asserted here; only the correction itself is asserted, against the real
   diff.
   (b) Second failure, after (a): three `@typescript-eslint/no-floating-promises`
   errors on the three top-level `node:test` `test(...)` registrations in
   `tools/governance/verify-frozen-sources.test.ts` (lines 14, 22, 47).
   Corrected with the smallest possible fix — `void test(...)` on each of the
   three calls — without touching the rule itself or any other ESLint
   configuration. Owner reports `pnpm lint` now PASSes (see §9.7).
7. **Third/final validation round is owner-attested, not machine-captured by
   this task.** The repository owner reported directly (not via a log file)
   that on Node `v24.21.0` / pnpm `12.3.4`: `pnpm verify:frozen`, `pnpm
   typecheck`, `pnpm lint`, `pnpm test` (3/3), `pnpm run build`, and `pnpm
   validate` all PASS. This task has no shell access on the developer's
   machine and cannot execute or capture these commands itself; the fix that
   produced this result (§9.6b) was written to the local repository by this
   task, verified for syntax only, and the resulting PASS is taken at the
   owner's word per the established evidence-package discipline (never
   fabricate a command result).

   **Current staging state (updated after independent review PASS):**
   RSP-1A independent review is PASS. The owner then authorized staging, and
   ran `git add` for exactly the reviewed 11-path RSP-1A scope: `.node-version`,
   `eslint.config.mjs`, `package.json`, `pnpm-lock.yaml`, `pnpm-workspace.yaml`,
   `tsconfig.base.json`, `tsconfig.tools.json`,
   `tools/governance/verify-frozen-sources.ts`,
   `tools/governance/verify-frozen-sources.test.ts`,
   `docs/dependency-admission/RSP-1A_TOOLCHAIN_ADMISSION.md`, and
   `PROJECT-STATE.md`. This is now staged (confirmed via the owner's real
   `git status --short`, `git diff --cached --stat`, and `git diff --cached
   --check` output, cross-checked by this task). `Claude outputs/` remains
   deliberately unstaged and untracked (§9.4) — it is not part of RSP-1A's
   scope. **No commit and no push have occurred.** Everything else in this
   final evidence package — the dependency closure (§§1–2), frozen-source
   integrity (governance/frozen/** untouched, aggregate digest match), and
   the tracked/staged/untracked file inventory — **was** independently
   re-derived by this task on 2026-09-11 directly from the live
   `pnpm-lock.yaml` and `.git` plumbing (index, HEAD, refs, logs), not taken
   on report alone.
