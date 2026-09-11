# RSP-1B Dependency Admission — Desktop Application Shell

Concise admission record per Source 04 §8 (dependency admission workflow)
and Source 06 (license/dependency contract). Deliberately short, per this
task's own instruction ("keep governance minimal ... a concise dependency
note ... [is] enough") — full command evidence lives in `PROJECT-STATE.md`,
not duplicated here.

Baseline: `main` / `86d0f0e09b00434224025947911a4fdf9a455d4a` (RSP-1A
CLOSED / PASS / PUSHED). Evidence captured 2026-09-11 on the real target
machine via a real shell (Desktop Commander), not simulated.

## 1. Admitted packages (apps/desktop/package.json)

All versions are exact-pinned (no `^`/`~`), matched against the live npm
registry via `npm view <pkg> version` / `npm view <pkg> license` on the
device on 2026-09-11 — the current stable release of each at that time.

| package | version | license | role |
|---|---|---|---|
| react | 19.3.0 | MIT | renderer UI |
| react-dom | 19.3.0 | MIT | renderer UI |
| electron | 44.3.0 | MIT | desktop runtime (devDependency by convention) |
| vite | 8.3.0 | MIT | renderer dev server / production bundler |
| @vitejs/plugin-react | 6.1.1 | MIT | JSX/Fast Refresh transform for Vite |
| @types/react | 19.3.0 | MIT | type declarations |
| @types/react-dom | 19.3.0 | MIT | type declarations |

No convenience dependencies were added for process orchestration —
`apps/desktop/scripts/dev.mjs` is a small hand-written script instead of
`concurrently`/`wait-on`. No Electron Forge or other packaging tool was
introduced (explicitly deferred to a later RSP-1 task).

## 2. Transitive closure

`pnpm install` (real run): 124 packages added to the workspace overall.
`@vitejs/plugin-react`'s optional peers (`oxc-transform-react`,
`@rolldown/plugin-babel`, `babel-plugin-react-compiler`) are all declared
`optional: true` in its `peerDependenciesMeta` and were **not** installed —
confirmed via `npm view @vitejs/plugin-react peerDependenciesMeta`.
`react-dom`'s peer requirement (`react: ^19.3.0`) is satisfied exactly by
the pinned `react` version. No AGPL/SSPL-like, non-commercial, or
no-derivatives license was found anywhere in the resolved tree.

## 3. Native/WASM component review — `rolldown` (Source 04 §9 / Source 06 §5)

This is the one exception this task needs to flag: it was **not** part of
the "expected families" this task's own instructions anticipated
(Electron, React, React DOM, their types, minimum renderer build tooling),
and was discovered only at real install time, not from static inspection.

- **What it is**: Vite 8.3.0 depends directly on `rolldown` 1.2.8, not on
  `esbuild`/`rollup` — confirmed via `pnpm why esbuild` and
  `pnpm why rollup`, both returning no results, versus `pnpm why rolldown`
  resolving through `vite` and `@vitejs/plugin-react`. Vite's production
  bundler is now Rolldown-based by default in this release line; this is
  intrinsic to depending on current-stable Vite, not a separate choice made
  by this task.
- **Upstream / build origin**: `rolldown` and its platform binding are
  published under the official `rolldown/rolldown` GitHub organization —
  the Rollup/Vite core team's own Rust-based successor project, not a
  third party. `npm view rolldown@1.2.8 repository.url` →
  `git+https://github.com/rolldown/rolldown.git`.
- **License**: MIT for both `rolldown` and the installed native binding
  (`npm view rolldown@1.2.8 license` / `npm view
  @rolldown/binding-win32-x64-msvc@1.2.8 license` → `MIT`, `MIT`).
- **Binary identity**: `@rolldown/binding-win32-x64-msvc@1.2.8`, platform
  win32-x64 (matches the target machine exactly — no cross-platform binary
  was fetched). Installed at
  `node_modules/.pnpm/@rolldown+binding-win32-x64-msvc@1.2.8/node_modules/@rolldown/binding-win32-x64-msvc/rolldown-binding.win32-x64-msvc.node`,
  20,871,680 bytes, SHA-256
  `EB350D6FE3B4AF260612CBB74976676068C405D765D93A650BAFF56CBA06A6E6`
  (computed on-device via `Get-FileHash -Algorithm SHA256`).
- **Sandbox boundary**: build/dev-time only (`vite build` / `vite dev`,
  both devDependencies). It is never bundled into, loaded by, or shipped
  inside the Electron application itself — the renderer output is plain
  HTML/CSS/JS, and `rolldown`'s native binding never runs in the packaged
  app.
- **Resource limits**: none beyond the normal bounds of a local build
  process; no network access, no persistent service, no elevated privilege.
- **Current-machine load proof**: the real `pnpm install` → `vite build` →
  `pnpm dev` sequence run on this machine this task (see
  `PROJECT-STATE.md` → `validation_commands`) is that proof — the binary
  loaded and ran correctly, producing a working renderer bundle and a
  working `pnpm dev` session, with no errors. Clean-clone / clean-machine
  load proof (a fresh `git clone` + `pnpm install` fetching this exact
  binary from scratch on an independent machine) has **not** been
  performed and remains an open RSP-1 closure requirement — it is not
  claimed as satisfied here.

**Disposition**: flagged to the owner mid-task per this task's own
"stop and report" instruction; the owner explicitly chose to accept Vite
8.3.0 with `rolldown` as an admitted RSP-1B dependency rather than pin an
older Vite line to avoid it. Not a rejected-license case — MIT throughout,
official upstream, build-time-only.

## 4. Native/WASM component review — Electron 44.3.0 runtime (correction task, Source 04 §9 / Source 06 §5)

Added per independent review finding: the prior admission covered Electron
as an ordinary npm package (§1) but not its bundled native runtime, which
is the actual binary that executes on the target machine.

- **Package / version**: `electron` 44.3.0, exact-pinned in
  `apps/desktop/package.json`. License MIT (package.json `license` field).
- **Upstream**: `https://github.com/electron/electron` (package.json
  `repository` field); published to npm under the `electron` package name
  by the Electron project ("Electron Community").
- **Package / source identity**: the npm `electron` package itself is a
  thin JS wrapper (`cli.js`, `index.js`) plus an install step
  (`install.js`); it does not itself contain the native runtime.
- **Installed executable identity**:
  `node_modules/.pnpm/electron@44.3.0/node_modules/electron/dist/electron.exe`
  — `ProductName: Electron`, `FileVersion`/`ProductVersion: 44.3.0`,
  `CompanyName: GitHub, Inc.`, size 246,070,272 bytes. Confirmed via
  `Get-Item ... | .VersionInfo` on-device.
- **SHA-256** (computed on-device via `Get-FileHash -Algorithm SHA256`
  against the installed `electron.exe`):
  `E048632E03FABC96DE5E10AFBEBC0AA31F4E1674155EA3D270597FE7523F9D80`.
- **Platform / architecture**: win32-x64 — matches the target machine
  exactly (no cross-platform or emulated binary).
- **Binary acquisition origin**: the `electron` npm package declares
  `@electron/get: ^5.0.0` as a direct dependency (confirmed in its
  `package.json`); `install.js` uses `@electron/get` to download the
  official prebuilt Electron release archive for the matching version/
  platform/arch from Electron's official release distribution, then
  unpacks it into `dist/` at install time. This is the standard official
  acquisition path, not a custom or third-party build.
- **Bundled runtime nature**: `electron.exe` is not a pure JS artifact — it
  embeds Chromium (browser engine/renderer) and Node.js/V8 (JS runtime) as
  a single native host process. `dist/` also carries the supporting native
  binaries this implies (`ffmpeg.dll`, `d3dcompiler_47.dll`, ICU data,
  V8 snapshot blobs, etc.), confirmed via on-device directory listing.
- **Bundled license/notices files present**: `dist/LICENSE` (1,096 bytes —
  Electron's own MIT text) and `dist/LICENSES.chromium.html` (~20.5 MB —
  the aggregated third-party/Chromium notices Electron ships). Both
  confirmed physically present via on-device directory listing; neither
  has been redistributed or repackaged by this task.
- **Process / sandbox boundary**: `electron.exe` is the privileged main
  process (full Node.js access). Renderer processes are sandboxed
  (`sandbox: true`, `contextIsolation: true`, `nodeIntegration: false`,
  per `main.ts`); the preload script (`preload.cts` → `preload.cjs`, this
  correction) is the only main/renderer bridge and currently exposes
  nothing via `contextBridge`.
- **Packaging location / disposition**: currently a development-time
  runtime dependency living under `node_modules/`, launched directly by
  `pnpm dev` — not yet embedded in a packaged/distributable application.
  Packaging (Electron Forge/Builder, embedding this runtime into a
  shippable artifact) is explicitly deferred to a later RSP-1 packaging
  task, consistent with §1.
- **Update procedure**: version is exact-pinned (no `^`/`~`) in
  `apps/desktop/package.json`; updates require an explicit version bump in
  that file plus re-running this same identity/hash/license check against
  the new version — no floating/automatic updates.
- **Security / resource note**: runs as a normal user-level process, no
  elevated OS privileges requested; the sandboxed renderer boundary limits
  the blast radius of a compromised renderer; the only network listener
  involved is the local Vite dev server used solely in development.
- **Load proof**: two independent real `pnpm dev` launches on this machine
  produced a visible, correctly rendered "RetroStage Prep" Electron window
  with clean startup output — the original RSP-1B implementation, and this
  correction task's re-run (which specifically checked terminal/devtools
  output for preload loading/parsing errors and found none). Both runs
  were followed by confirmed clean process termination (`taskkill /IM
  electron.exe /F /T`, verified empty via `Get-Process`/
  `Get-CimInstance Win32_Process`).
- **Not yet done**: clean-clone validation (fresh `git clone` +
  `pnpm install` fetching the Electron binary over the network from
  scratch) and packaged/distributable clean-machine validation have **not**
  been performed as part of this admission. These remain open RSP-1
  closure requirements and are not being claimed as satisfied here.

## 5. Attribution

MIT is a permissive, attribution-preserving license; no separate NOTICE
consolidation is required at this stage (no distributable package is being
produced by RSP-1B — packaging is explicitly deferred). Electron's own
bundled `LICENSE` and `LICENSES.chromium.html` (§4) already carry the
required third-party notices for its runtime and travel with the package
as installed; no separate copy has been made by this task.
