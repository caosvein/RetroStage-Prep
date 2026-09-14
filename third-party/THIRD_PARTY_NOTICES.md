# Third-Party Notices

This file records the current, real third-party dependency and notice
baseline for RetroStage Prep, as established by RSP-2B. It reflects the
repository as it exists today -- it is not a list of future candidate
dependencies (see Source 06 for those), and it is not the full resolved
dependency graph. `pnpm-lock.yaml` remains authoritative for the complete
transitive closure; this file covers the direct dependencies declared in
each governed manifest, plus the transitive/bundled components that carry
notice obligations of their own.

The machine-readable baseline this file is drawn from lives at
`third-party/dependency-baseline.json`; that JSON file, not this Markdown
file, is what `tools/governance/verify-dependency-baseline.ts` actually
parses and validates (as part of `pnpm validate`). This file is the
human-readable evidence record for that same baseline -- the validator
never reads or parses this Markdown file, so it cannot fail because the
two disagree. Both are updated together, by hand, whenever an authorized
dependency-admission review changes the baseline; keeping them in sync is
a review-process discipline this file records, not a machine-enforced
guarantee.

This is an engineering/commercial compatibility record, not legal advice.

## 1. Project/runtime dependencies

Declared in `apps/desktop/package.json` `dependencies` (ship inside the
application's renderer bundle):

| Package | Version | License |
|---|---|---|
| react | 19.3.0 | MIT |
| react-dom | 19.3.0 | MIT |

## 2. Build/development dependencies

Declared in `apps/desktop/package.json` `devDependencies` (used to build
and run the application; see each component's own shipping disposition
below and in `NATIVE_WASM_INVENTORY.md` for what does and does not end up
in a packaged distributable):

| Package | Version | License |
|---|---|---|
| electron | 44.3.0 | MIT |
| vite | 8.3.0 | MIT |
| @vitejs/plugin-react | 6.1.1 | MIT |
| @types/react | 19.3.0 | MIT |
| @types/react-dom | 19.3.0 | MIT |

Two native components resolve transitively through this devDependency set
and carry their own notice obligations -- they are **not** separately
declared in any manifest, but they are physically present in the resolved
tree and are covered here and in `NATIVE_WASM_INVENTORY.md`:

| Component | Resolved via | License |
|---|---|---|
| rolldown (+ native platform binding) | vite@8.3.0 | MIT |
| lightningcss (+ native platform binding) | vite@8.3.0 | **MPL-2.0** -- see §4 |

A top-level MIT license on `vite` does not by itself clear these; both were
independently reviewed (rolldown in RSP-1B, lightningcss in RSP-2B) and are
recorded on their own terms.

## 3. Toolchain dependencies

Declared in root `package.json` `devDependencies` (typecheck/lint/test/build
tooling only; never present in the application itself):

| Package | Version | License |
|---|---|---|
| typescript | 6.0.3 | Apache-2.0 |
| eslint | 10.10.0 | MIT |
| typescript-eslint | 8.70.0 | MIT |
| @types/node | 24.13.4 | MIT |

(Full transitive tooling closure -- roughly 97 packages, entirely MIT /
Apache-2.0 / BSD-2-Clause / BSD-3-Clause / ISC / BlueOak-1.0.0 -- was
reviewed in `docs/dependency-admission/RSP-1A_TOOLCHAIN_ADMISSION.md` and
is not re-enumerated here.)

## 4. LightningCSS (MPL-2.0) -- notice and current-boundary record

`lightningcss` 1.33.0 (native platform binding: `lightningcss-win32-x64-msvc`
1.33.0 on the current development machine) is licensed **MPL-2.0** (Mozilla
Public License 2.0), confirmed directly from its own `package.json`
`license` field. This is **not** MIT or another permissive license, and it
is **not** GPL-style whole-program copyleft either -- MPL-2.0 is a
file-level weak-copyleft license: modifications to MPL-covered *files*
carry source-availability obligations if those files are distributed, but
MPL-2.0 does not require an application that merely uses an unmodified
MPL-covered library to become MPL-licensed or open source as a whole.

Current, factual boundary (see
`docs/dependency-admission/RSP-2B_DEPENDENCY_BASELINE_ADMISSION.md` for the
full admission record):

- Use and build against the unmodified upstream `lightningcss` package is
  permitted under MPL-2.0.
- RetroStage Prep does not modify LightningCSS's source in any way.
- LightningCSS's native binding runs only during `vite build`/`vite dev`
  (development/build-time CSS processing). The current application does
  not intentionally ship the LightningCSS native binary as part of the
  Electron runtime or any distributable payload.
- **If** an MPL-covered LightningCSS binary or source is later distributed
  as part of a packaged RetroStage Prep artifact, release-level review must
  separately confirm MPL-2.0's source-availability and
  recipient-notification obligations are satisfied at that time. This file
  does not claim that obligation is already satisfied, and does not claim
  final legal clearance for a future packaged release.

## 5. Electron's own bundled notices (Chromium and related)

Electron 44.3.0 is not a pure JS package -- its installed runtime
(`electron.exe` on Windows) embeds Chromium and Node.js/V8. The installed
Electron distribution already carries its own notice files:

- `node_modules/.pnpm/electron@44.3.0/node_modules/electron/dist/LICENSE`
  -- Electron's own MIT license text.
- `node_modules/.pnpm/electron@44.3.0/node_modules/electron/dist/LICENSES.chromium.html`
  -- the aggregated third-party/Chromium notices Electron ships (~20.5 MB).

Neither file is copied into this repository by RSP-2B: the current project has
not yet produced a packaged/distributable build (packaging is deferred to a
future authorized commercial/release packaging task), and copying a ~20 MB
generated notices file into source control merely to satisfy this task would
not itself discharge any obligation. What this file records instead is the
obligation's identity and location, so that a future packaging task cannot
silently forget it: **any packaged/distributable build of RetroStage Prep must
carry `LICENSES.chromium.html` (or an equivalent notices artifact) forward
alongside the Electron runtime it ships.**

## 6. Electron's own install-time native dependency

`@electron-internal/extract-zip` 1.0.5 (native, multi-platform binding;
license BSD-2-Clause, published by the official `electron` GitHub
organization) is a direct dependency of the `electron` npm package itself,
used by Electron's own `install.js` to unzip the downloaded prebuilt
Electron release archive during `pnpm install`. It runs only at install
time and is not invoked at dev/build/runtime, and BSD-2-Clause is already
one of this repository's previously-accepted permissive license
identifiers (see RSP-1A §3). See `NATIVE_WASM_INVENTORY.md` for its full
native-component record.

## 7. What this file does not cover

- **The full transitive dependency graph.** `pnpm-lock.yaml` is
  authoritative for that; this file covers direct dependencies plus the
  transitive/bundled components identified above as carrying their own
  notice obligations.
- **Legal certainty.** This is an engineering/commercial compatibility
  record, consistent with Source 06's authority, not legal advice.
- **Final packaged-distributable notices.** Producing a shippable,
  distributable RetroStage Prep build (Electron Forge/Builder packaging,
  a consolidated NOTICE file for that artifact, etc.) is explicitly
  deferred to a later task; this file records what a packaging task must
  account for, not a discharge of that obligation in advance.
