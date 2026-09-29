# Native / WASM Component Inventory

This file inventories every native (compiled) or WASM binary component
physically present in RetroStage Prep's current resolved dependency tree.
It exists to make native/WASM exposure explicit and reviewable, per
Source 01's RSP-2 exit condition "no unreviewed native/WASM binary" and
Source 04's admission-evidence requirements.

Four of the six entries below are native (compiled) Node bindings or
executables. Entry 5 (added 2026-09-20 during RSP-5 step 3's Babylon.js
admission) is genuinely WASM: six static `.wasm` asset files physically
bundled inside `@babylonjs/core`. This corrects an earlier version of this
file's statement that no WASM component was present anywhere in the
resolved tree -- see entry 5's own "Discovery note" for why that statement
was inaccurate and what changed. Entry 6 (added 2026-09-24 during RSP-6C's
`meshoptimizer` admission) is also genuinely WASM -- an embedded payload,
not a standalone file. When entry 6 was first recorded it was, uniquely
among all entries in this file, declared ahead of physical installation
(independently verified against the live npm registry and a freshly
re-downloaded tarball, but not yet resolved by a real `pnpm install` on
the canonical Windows toolchain). **That gap has since been closed
(2026-09-24 canonical Windows admission reconciliation): the canonical
install has now been physically completed, and entry 6 is now, like every
other entry in this file, physically confirmed present in a real
installed `node_modules` tree.** Entry 6's own "Installation status"
field records the full before/after evidence.

Entry 7 (added 2026-09-28 during RSP-6F-D's tangent-regeneration work) is
also genuinely WASM, and is a second, separate embedded payload inside the
SAME already-admitted `meshoptimizer@1.2.0` package tarball entry 6
covers -- a different export-map subpath (`meshoptimizer/tangents`), not a
re-review of entry 6's own simplifier binary. No new package, version, or
lockfile change was required: `meshoptimizer@1.2.0` was already physically
installed and already resolved in `pnpm-lock.yaml` by entry 6's own
2026-09-24 admission; this entry documents that a second real capability
of that same already-installed package is now also loaded and executed at
runtime. See `docs/dependency-admission/RSP-6F-D_MIKKTSPACE_ADMISSION_CHECKPOINT.md`
for the full comparison against the alternative standalone `mikktspace`
npm package this checkpoint deliberately rejected.

The machine-readable form of this inventory (used for automated drift
detection) lives at `third-party/dependency-baseline.json`
(`nativeComponents`). `tools/governance/verify-dependency-baseline.ts`
cross-checks that file against `pnpm-lock.yaml` and the installed
`node_modules/.pnpm` tree on every `pnpm validate` run -- see that file's
own module documentation for exactly what it does and does not catch.

## Native platform scope (RSP-2B-CORR1)

Current observed native-binary evidence is win32-x64. Other
platform-specific optional native packages may be represented in the pnpm
lockfile for portability but are not physically observed or admitted by
the current Windows-x64 evidence. Future platform support requires
corresponding native admission evidence.

This is validator/evidence-gathering scope, not a product commitment:
RetroStage Prep's final Windows-only vs. cross-platform support is **not
frozen** (source 05 OD-004 -- Windows is strongly aligned with RetroStage
Maker, but exclusivity is not committed). The four entries below are
therefore scoped as **current-platform, physically observed on win32-x64**
-- the only platform any native binary in this repository has been
installed, hashed, and evidenced on to date.

Separately, `pnpm-lock.yaml` also declares other-OS/other-CPU
`optionalDependencies` variants of the same underlying packages (Rolldown,
LightningCSS), plus `fsevents` (a macOS-only optional native dependency of
Vite's file watcher) -- 25 packages in total as of this writing. These are
**lockfile-declared / not observed on current platform**: never physically
installed here, never treated as an unreviewed-binary blocker merely for
appearing in the lockfile, and never treated as admitted for any future
target platform merely for appearing in the lockfile either. They remain
visible rather than silently erased: `tools/governance/verify-dependency-
baseline.ts`'s `classifyLockfilePlatformPackages()` classifies every
cpu:/os:-tagged lockfile package into exactly one of `currentPlatform` /
`otherPlatform`, and `pnpm run verify:dependency-baseline` prints a
non-blocking `OTHER_PLATFORM_NATIVE_VARIANT_OBSERVED` summary (count + full
list) on every run. Enabling a non-Windows target platform in the future
requires that platform's own native admission/review; it is not pre-
admitted by this listing.

## How future entries get here

1. A native/WASM component is discovered (either by the automated
   validator flagging `UNREVIEWED_NATIVE_COMPONENT` /
   `UNREVIEWED_NATIVE_COMPONENT_FS`, or by manual review of the resolved
   tree).
2. It is reported -- **not** silently accepted -- per the "stop and
   report" discovery rule established in RSP-1B and RSP-2B.
3. The owner/reviewer dispositions it (accept / reject / accept with
   conditions).
4. On acceptance, an entry using the template below is added here, a
   matching entry is added to `third-party/dependency-baseline.json`
   `nativeComponents`, and (if the disposition required new reasoning
   beyond what an existing admission doc already covers) a concise
   `docs/dependency-admission/*.md` record is written or extended.

### Entry template

```
### <component name>

- Package / platform binding: <npm package name(s)>
- Version: <exact version>
- Upstream: <repository URL>
- License: <SPDX identifier>
- Component type: native executable | native Node binding | WASM
- Parent dependency / why it exists: <what pulls this in, and why>
- Platform / architecture: <e.g. win32-x64 -- OBSERVED, not universal>
- Observed binary identity: <file path, size in bytes>
- Observed SHA-256: <hash> (label: OBSERVED <platform> BINARY EVIDENCE --
  not a cross-platform artifact identity)
- Runtime classification: install-time only | build/dev-time only | runtime
- Shipping disposition: <is it part of the current packaged/distributable
  application payload, yes/no, and why>
- Process / sandbox boundary: <what process it runs in, what it can reach>
- Evidence reference: <admission doc section>
- Review status: accepted | flagged | rejected
```

---

## 1. Electron runtime

- Package / platform binding: `electron`
- Version: 44.3.0
- Upstream: https://github.com/electron/electron
- License: MIT
- Component type: native executable runtime (bundles Chromium +
  Node.js/V8 as a single native host process)
- Parent dependency / why it exists: `apps/desktop/package.json`
  devDependency -- the application's own desktop runtime.
- Platform / architecture: win32-x64 -- OBSERVED WIN32-X64 BINARY EVIDENCE
  on the current development machine; not asserted as universal.
- Observed binary identity:
  `node_modules/.pnpm/electron@44.3.0/node_modules/electron/dist/electron.exe`,
  246,070,272 bytes (`ProductName: Electron`, `FileVersion`/`ProductVersion:
  44.3.0`, `CompanyName: GitHub, Inc.`).
- Observed SHA-256:
  `E048632E03FABC96DE5E10AFBEBC0AA31F4E1674155EA3D270597FE7523F9D80`
  (label: OBSERVED WIN32-X64 BINARY EVIDENCE).
- Runtime classification: runtime (the application's own process host).
- Shipping disposition: current development runtime; the project has not
  yet produced a packaged/distributable build (packaging deferred to a
  later task) -- a future package would ship this runtime.
- Process / sandbox boundary: `electron.exe` is the privileged main
  process (full Node.js access). Renderer processes are sandboxed
  (`sandbox: true`, `contextIsolation: true`, `nodeIntegration: false`,
  enforced by RSP-2A's `security-policy.ts`); the preload script is the
  only main/renderer bridge and currently exposes nothing via
  `contextBridge`.
- Evidence reference:
  `docs/dependency-admission/RSP-1B_DESKTOP_SHELL_ADMISSION.md` §4.
- Review status: **accepted**.

## 2. Rolldown native binding

- Package / platform binding: `rolldown` / `@rolldown/binding-win32-x64-msvc`
- Version: 1.2.8
- Upstream: https://github.com/rolldown/rolldown
- License: MIT
- Component type: native Node binding (Rust)
- Parent dependency / why it exists: direct dependency of `vite@8.3.0`
  (devDependency of `apps/desktop`) -- Vite 8's production bundler is
  Rolldown-based by default; not a separate choice made by this project.
- Platform / architecture: win32-x64 -- OBSERVED WIN32-X64 BINARY EVIDENCE
  on the current development machine; not asserted as universal (the
  lockfile resolves platform variants for every supported OS/arch as
  `optionalDependencies`, only the matching one installs).
- Observed binary identity:
  `node_modules/.pnpm/@rolldown+binding-win32-x64-msvc@1.2.8/node_modules/@rolldown/binding-win32-x64-msvc/rolldown-binding.win32-x64-msvc.node`,
  20,871,680 bytes.
- Observed SHA-256:
  `EB350D6FE3B4AF260612CBB74976676068C405D765D93A650BAFF56CBA06A6E6`
  (label: OBSERVED WIN32-X64 BINARY EVIDENCE).
- Runtime classification: build/dev-time only (`vite build` / `vite dev`).
- Shipping disposition: **not** part of the application/distributable
  payload -- never bundled into or loaded by the packaged Electron app;
  the renderer output it produces is plain HTML/CSS/JS.
- Process / sandbox boundary: runs only inside the local build process on
  the developer/CI machine; no network access, no persistent service, no
  elevated privilege.
- Evidence reference:
  `docs/dependency-admission/RSP-1B_DESKTOP_SHELL_ADMISSION.md` §3.
- Review status: **accepted**.

## 3. LightningCSS native binding

- Package / platform binding: `lightningcss` / `lightningcss-win32-x64-msvc`
- Version: 1.33.0
- Upstream: https://github.com/parcel-bundler/lightningcss
- License: **MPL-2.0** -- see `THIRD_PARTY_NOTICES.md` §4 for the full
  notice/boundary language; not MIT, not GPL-style whole-program copyleft.
- Component type: native Node binding (Rust)
- Parent dependency / why it exists: direct (non-optional) dependency of
  `vite@8.3.0` (devDependency of `apps/desktop`) -- Vite 8 uses
  LightningCSS for CSS parsing/transformation/minification. Discovered by
  direct repository inspection during RSP-2B; not reviewed by RSP-1B,
  whose native/WASM review covered only Rolldown and the Electron runtime.
- Platform / architecture: win32-x64 -- OBSERVED WIN32-X64 BINARY EVIDENCE
  on the current development machine; not asserted as universal (the
  lockfile resolves 11 platform variants as `optionalDependencies`, only
  the matching one installs).
- Observed binary identity:
  `node_modules/.pnpm/lightningcss-win32-x64-msvc@1.33.0/node_modules/lightningcss-win32-x64-msvc/lightningcss.win32-x64-msvc.node`,
  9,484,800 bytes.
- Observed SHA-256:
  `d043df0f0675e7fffed4cf8b8c33e28639ec9f21d445c21e7fe4985e4a9b5a91`
  (label: OBSERVED WIN32-X64 BINARY EVIDENCE; computed via `sha256sum`
  against the bind-mounted file rather than Windows-native `Get-FileHash`
  -- same byte content, different hashing tool than RSP-1B's Rolldown/
  Electron entries).
- Runtime classification: build/dev-time only (`vite build` / `vite dev`),
  same disposition as Rolldown.
- Shipping disposition: **not** part of the current Electron application
  runtime/distributable payload.
- Process / sandbox boundary: runs only inside the local build process on
  the developer/CI machine; no network access, no persistent service, no
  elevated privilege.
- Evidence reference:
  `docs/dependency-admission/RSP-2B_DEPENDENCY_BASELINE_ADMISSION.md`.
- Review status: **accepted** -- RSP-2B explicit admission for current
  build/dev use. See `THIRD_PARTY_NOTICES.md` §4: release-level packaging
  review remains required if this binary or MPL-covered source is later
  distributed.

## 4. Electron's install-time extract-zip native binding

- Package / platform binding: `@electron-internal/extract-zip`
- Version: 1.0.5
- Upstream: https://github.com/electron/extract-zip
- License: BSD-2-Clause
- Component type: native Node binding (Rust; a single package bundling
  binaries for every supported platform, with its own runtime dispatch --
  unlike Rolldown/LightningCSS's separate-package-per-platform pattern,
  which is why it does not appear via the lockfile's `cpu:`/`os:` markers).
- Parent dependency / why it exists: direct dependency of the `electron`
  npm package itself (alongside the already-reviewed `@electron/get`),
  used by Electron's own `install.js` to unzip the downloaded prebuilt
  Electron release archive during `pnpm install`. Discovered by a
  filesystem-level scan of `node_modules/.pnpm` during RSP-2B (the
  lockfile-marker heuristic alone would have missed it); not previously
  named in RSP-1B's native/WASM review, though it is part of the same
  official Electron acquisition mechanism RSP-1B already reviewed.
- Platform / architecture: this single package bundles binaries for
  darwin-universal, linux-arm-gnueabihf, linux-arm64-gnu,
  linux-arm64-musl, linux-ia32-gnu, linux-x64-gnu, linux-x64-musl,
  win32-arm64-msvc, and win32-x64-msvc. Only the win32-x64-msvc variant
  was inspected (matches the current development machine).
- Observed binary identity:
  `node_modules/.pnpm/@electron-internal+extract-zip@1.0.5/node_modules/@electron-internal/extract-zip/index.win32-x64-msvc.node`,
  870,400 bytes.
- Observed SHA-256:
  `17746910bcd13f7f268822f6fc837706f8b5be0704bbf49570112117982e7b07`
  (label: OBSERVED WIN32-X64 BINARY EVIDENCE).
- Runtime classification: install-time only -- runs once during
  `pnpm install` (as part of Electron's own postinstall), never during
  `pnpm dev`, `vite build`, tests, or the running application.
- Shipping disposition: **not** part of the application/distributable
  payload -- purely a package-manager-time implementation detail of
  acquiring the Electron runtime.
- Process / sandbox boundary: runs only inside the local `pnpm install`
  process on the developer/CI machine; no network access of its own (the
  archive it unzips was already downloaded by `@electron/get`), no
  persistent service, no elevated privilege.
- Evidence reference:
  `docs/dependency-admission/RSP-2B_DEPENDENCY_BASELINE_ADMISSION.md`.
- Review status: **accepted**.

## 5. Babylon.js bundled Draco/Basis/WebGPU-shader WASM assets

- Package / platform binding: `@babylonjs/core`
- Version: 9.26.2
- Upstream: https://github.com/BabylonJS/Babylon.js
- License: Apache-2.0
- Component type: WASM (six separate static asset files; no native
  (`.node`) Node binding is involved)
- Parent dependency / why it exists: `packages/preview-babylon/package.json`
  direct dependency (RSP-5 step 3). These six files ship as ordinary
  package content under `@babylonjs/core`'s own `assets/` directory -- not
  fetched by any install/postinstall script (the package declares neither;
  its only scripts are dev-time `build`/`compile`/`postcompile` tooling for
  building the library itself from source, never executed by `pnpm
  install` of the published artifact).
- Platform / architecture: not platform-specific -- WASM is portable
  bytecode, unlike the win32-x64-only native Node bindings in entries 1-4
  above. Not `cpu:`/`os:`-tagged in `pnpm-lock.yaml` (Babylon ships one
  universal package, not a per-platform binding).
- Observed binary identity (all six, `packages/preview-babylon/node_modules/@babylonjs/core/assets/`):
  - `Basis/basis_transcoder.wasm`, 472,914 bytes
  - `Draco/draco_decoder.wasm`, 285,747 bytes
  - `Draco/draco_decoder_gltf.wasm`, 192,420 bytes
  - `Draco/draco_encoder.wasm`, 386,067 bytes (mesh *compression*, not
    decompression -- irrelevant to a read-only preview flow even in
    principle)
  - `glslang/glslang.wasm`, 943,680 bytes (GLSL-to-SPIR-V shader compiler
    -- WebGPU rendering-pipeline infrastructure, unrelated to
    content decoding)
  - `twgsl/twgsl.wasm`, 1,702,916 bytes (WGSL shader transpiler -- same
    WebGPU-pipeline category as glslang, also unrelated to content
    decoding)
- Observed SHA-256 (label: OBSERVED BINARY EVIDENCE; WASM is
  platform-portable, so unlike entries 1-4 this is not a win32-x64-specific
  qualifier):
  - `basis_transcoder.wasm`: `57edc886080bbcda30a399c9d56efed5813335c8ac968a6f9bb080826c1d099c`
  - `draco_decoder.wasm`: `c55a594e8ffd18426d36b27fea9618af3df5e173640a3e56d46f09d76f0574f2`
  - `draco_decoder_gltf.wasm`: `a680d927bed9cb864ddbd63521868891af2bfbe755092761b4837487618df8ac`
  - `draco_encoder.wasm`: `909c36ee55ac343b4b0d0cd724c5112b4883786541c8f02b02684a939dfc975e`
  - `glslang.wasm`: `d79453e0803ebcdf3753c6b1d8d51543b52fed96f7f0d4aec94acd847e225169`
  - `twgsl.wasm`: `a434c2decdbb38caadf5f486d806384a1543554828c983c77922b2d92579914c`
- Runtime classification: **bundled but never invoked by any RetroStage
  Prep code path** -- a fourth classification beyond this file's
  established install-time-only / build-dev-time-only / runtime three,
  because none of those three accurately describes "physically present,
  provably dormant." `packages/preview-babylon`'s only code at this
  checkpoint (`decoder-policy.ts`) imports the `DracoDecoder`,
  `MeshoptCompression`, and `KhronosTextureContainer2` classes solely to
  overwrite their static *configuration* objects
  (`DefaultConfiguration`/`Configuration`/`URLConfig`); it never calls any
  of those classes' actual decode/transcode/load methods, and no other
  RSP-5 code (intake's extension gate, which runs first and blocks these
  extensions outright) or Babylon API import touches the `glslang`/`twgsl`
  WebGPU shader-compiler modules at all (this package's later steps are
  not scoped to WebGPU).
- Shipping disposition: present in `node_modules` for the current
  development checkout; not part of any packaged/distributable build yet
  (packaging deferred, matching every other entry in this file). Whether a
  future packaging step should strip these six files from the shipped
  payload (they add ~4MB combined, and are and must remain unused) is an
  open packaging-task question, not decided here.
- Process / sandbox boundary: n/a while dormant -- these files are never
  loaded into any process's memory by current RetroStage Prep code. If
  this containment argument were ever violated by a future code change,
  the relevant decoder would run inside the Electron renderer process
  (sandboxed per RSP-2A), same as any other Babylon.js WASM module would.
- Discovery note: the original dependency-admission research
  (`docs/dependency-admission/RSP-5_GLTF_INTAKE_DEPENDENCY_ADMISSION.md`
  §6, written 2026-09-16) stated "No new native (`.node`) or WebAssembly
  (`.wasm`) binary would be introduced as a hard npm dependency by any of
  these seven packages." That statement was incomplete: it was true for
  six of the seven candidates but not for `@babylonjs/core`, whose bundled
  `.wasm` assets were not discovered until this package was actually
  scaffolded and installed (2026-09-20, RSP-5 step 3) and its physical
  `node_modules` tree inspected file-by-file. Reported here per the
  standing "stop and report, never silently absorb" discovery rule
  (matching how the pre-existing `translation-core`/`processing-ir`
  manifest-coverage gap was handled in
  `RSP-5_GLTF_INTAKE_DEPENDENCY_ADMISSION.md` §7) rather than silently
  folded into the original research document's now-superseded §6 claim.
- Evidence reference:
  `docs/dependency-admission/RSP-5_GLTF_INTAKE_DEPENDENCY_ADMISSION.md`,
  CORR2 addendum (§9); `packages/preview-babylon/src/decoder-policy.ts`
  and `decoder-policy.test.ts` for the CDN-neutralization proof that
  applies independently of this entry's own dormant-WASM containment
  argument.
- Review status: **flagged** -- an explicit owner decision on this
  specific finding (distinct from, and in addition to, the separate,
  already-accepted decision to neutralize the CDN-fetch behavior in
  `docs/dependency-admission/RSP-5_GLTF_INTAKE_DEPENDENCY_ADMISSION.md`
  §4) has not yet been made. The technical containment argument above is
  offered as evidence for that decision, not as a substitute for it.

## 6. meshoptimizer embedded simplifier WASM

- Package / platform binding: `meshoptimizer` (npm), `meshoptimizer/simplifier` export-map subpath only
- Version: 1.2.0
- Upstream: https://github.com/zeux/meshoptimizer
- License: MIT
- Component type: WASM (embedded -- a packed `Uint8Array` byte payload inside `meshopt_simplifier.js`, instantiated via `WebAssembly.instantiate` at module load; there is no standalone `.wasm` file anywhere in the package, unlike entry 5's six separate static asset files)
- Parent dependency / why it exists: `packages/geometry/package.json` direct dependency (RSP-6C, 2026-09-24) -- the static-geometry-candidate core's baseline triangle-simplification algorithm. `packages/geometry` is the only package in the repository that depends on `meshoptimizer`; `packages/geometry/src/meshoptimizer-simplifier.ts` is the only module that imports the `meshoptimizer/simplifier` subpath (never `/decoder`, `/encoder`, `/clusterizer`). As of RSP-6F-D (2026-09-28), a sibling module in the same package, `meshoptimizer-tangents.ts`, additionally imports the `meshoptimizer/tangents` subpath -- see entry 7 below; `/decoder` and `/encoder` remain unimported anywhere in this repository.
- Platform / architecture: not platform-specific -- WASM is portable bytecode, same as entry 5. Not `cpu:`/`os:`-tagged (a single universal package).
- Observed binary identity: `meshopt_simplifier.js`, 55,177 bytes (the file containing the embedded WASM payload; there is no separate `.wasm` file to report a distinct size for). Built with "clang version 22.1.0-wasi-sdk" (string literal present in the file, confirming a WASI-SDK Clang toolchain build rather than emscripten).
- Observed SHA-256 (label: OBSERVED BINARY EVIDENCE; WASM is platform-portable): `meshopt_simplifier.js`: `c77634874ca565e1445bbb140c1a626ae8f4c71d7fa69e332806955fb1337824`. Package tarball itself: `33cbc8461420e2e8fac055be41d19e7a8c2e0322527690e3165e327758e86187` (both independently recomputed against a fresh registry download on 2026-09-24, matching the same values gathered during initial sandbox research -- see the admission doc for the full re-verification transcript).
- Observed decoded-WASM evidence (the embedded payload actually decoded, per the same algorithm `meshopt_simplifier.js` itself uses): decoded byte length 31,519; decoded SHA-256 `0c1c462dc0bcd02bfea0e45cf8f76d56875c584ed4dcc8e5296a44972400f7cd`; magic/version header `0061736d01000000` -- **PASS**. Independently reproduced against the real, physically installed canonical-Windows copy of `meshopt_simplifier.js` (2026-09-24 admission reconciliation) and found byte-for-byte identical to the value first recorded from the pre-install sandbox-vendor copy.
- Runtime classification: now physically present and resolvable in this repository's real installed tree (see "Installation status" below). Loaded and executed synchronously inside `packages/intake`'s existing bounded `geometry-candidate` `@retrostage-prep/processing-jobs` worker thread (`geometry-candidate-worker.ts`, via `geometry-candidate-adapter.ts` -> `@retrostage-prep/geometry`'s `createStaticGeometryCandidate`), never on any caller's own thread, and never in the Electron main or renderer process directly -- the same worker-thread execution boundary every other bounded processing job in this repository already uses (RSP-2D `processing-jobs` foundation).
- Shipping disposition: not part of any packaged/distributable build (packaging deferred repository-wide, matching every other entry in this file).
- Process / sandbox boundary: designed to execute inside a `node:worker_threads` Worker (see Runtime classification above) -- proven end-to-end via real `node:worker_threads` Worker runs, first (pre-install) against a non-canonical out-of-repo vendor copy of the verified tarball, and independently re-confirmed against the real, physically installed canonical-Windows package (see Installation status).
- Installation status: **physically installed (2026-09-24 canonical Windows admission reconciliation).** A real `pnpm install --frozen-lockfile` on the repository's canonical Windows validation toolchain (Node v24.21.0, pnpm 12.3.4) PASSED; `pnpm-lock.yaml` now resolves `meshoptimizer@1.2.0`, and this package is now physically present under `node_modules` like every other entry in this file. Before this reconciliation, the evidence above was gathered ahead of physical installation, by (1) a live re-fetch of the npm registry's own package metadata for `meshoptimizer@1.2.0` (name, version, license, integrity, shasum, zero-dependency manifest, upstream repository), (2) a fresh tarball download from that same registry with its sha256/sha1/sha512 independently recomputed and matched byte-for-byte against (1), and (3) extraction of that verified tarball to an out-of-repo, session-scratch vendor directory used solely to run real tests -- including real `simplify()` calls and real `node:worker_threads` Worker execution -- against the real `MeshoptSimplifier` API via a non-canonical resolve-hook. That pre-install evidence has now been independently reproduced against the real, physically installed canonical package and found byte-for-byte identical (see the new "Observed decoded-WASM evidence" bullet above). See `docs/dependency-admission/RSP-6C_MESHOPTIMIZER_ADMISSION.md` §5 for the complete evidence chain and exact commands.
- Evidence reference: `docs/dependency-admission/RSP-6C_MESHOPTIMIZER_ADMISSION.md`; `third-party/THIRD_PARTY_NOTICES.md` §9; `third-party/dependency-baseline.json` `nativeComponents` (`meshoptimizer-embedded-simplifier-wasm`).
- Review status: **accepted** (promoted from `"flagged"` by the 2026-09-24 canonical Windows admission reconciliation) -- the owner's decision to admit `meshoptimizer` for RSP-6C was never in question (the governing RSP-6C task specification itself explicitly authorized exactly this package, version, and API scope); what was pending was the physical confirmation this file's own established convention requires for `"accepted"`, and that confirmation now exists: a real `pnpm install` on the canonical Windows toolchain has been performed, and the resulting `node_modules`/`pnpm-lock.yaml` state has been (re-)confirmed against the evidence recorded here.
## 7. meshoptimizer embedded tangent-generation WASM

- Package / platform binding: `meshoptimizer` (npm), `meshoptimizer/tangents` export-map subpath only
- Version: 1.2.0 (unchanged from entry 6 -- same already-installed package, no version bump)
- Upstream: https://github.com/zeux/meshoptimizer
- License: MIT
- Component type: WASM (embedded -- a packed `Uint8Array` byte payload inside `meshopt_tangents.js`, instantiated via `WebAssembly.instantiate` at module load, same shipping shape as entry 6; a materially different file/binary from entry 6's own `meshopt_simplifier.js`, not a re-execution of it -- different byte length, different SHA-256, see below)
- Parent dependency / why it exists: `packages/geometry/package.json` (already a direct dependency since RSP-6C; no manifest change for this entry) -- RSP-6F-D's tangent-space correctness/regeneration work needs a real, MikkTSpace-compatible tangent generator. `packages/geometry/src/meshoptimizer-tangents.ts` is the only module in the repository that imports this subpath, mirroring `meshoptimizer-simplifier.ts`'s own narrow-adapter discipline exactly (RSP-6C §16 "packages/geometry is the ONLY direct meshoptimizer-facing adapter" -- unchanged by this entry, both adapters live in the same package).
- Platform / architecture: not platform-specific -- WASM is portable bytecode, same as entries 5/6. Not `cpu:`/`os:`-tagged.
- Observed binary identity: `meshopt_tangents.js`, 10,102 bytes (the file containing the embedded WASM payload; no separate `.wasm` file exists for it).
- Observed SHA-256 (label: OBSERVED BINARY EVIDENCE; WASM is platform-portable): `meshopt_tangents.js`: `fccccf8a37f4ed32b8d3980d3901959a47bd4a4e0703e77d6e5202098b6086af`. `meshopt_tangents.d.ts`: `a6a70fb3e6ee76e02813c6d60b3a47a0fcfe04125235608ebb1db6856a57c9c9`. Package tarball identity is unchanged from entry 6 (same already-installed 1.2.0 tarball): SHA-256 `33cbc8461420e2e8fac055be41d19e7a8c2e0322527690e3165e327758e86187`.
- Runtime classification: physically present and resolvable now (already installed by entry 6's own 2026-09-24 canonical install; this entry adds no new install step). Loaded and executed synchronously inside `packages/intake`'s existing bounded `geometry-candidate` worker thread (`geometry-candidate-worker.ts`), the same worker-thread execution boundary entry 6 already documents -- never on any caller's own thread, never in the Electron main or renderer process directly.
- Shipping disposition: not part of any packaged/distributable build (packaging deferred repository-wide, matching every other entry in this file).
- Process / sandbox boundary: same `node:worker_threads` Worker boundary as entry 6.
- Installation status: **already physically installed** -- see entry 6's own "Installation status" for the full 2026-09-24 canonical Windows admission reconciliation; this entry introduces no new install event, only a new admitted runtime role for the already-installed package.
- Evidence reference: `docs/dependency-admission/RSP-6F-D_MIKKTSPACE_ADMISSION_CHECKPOINT.md`; `third-party/THIRD_PARTY_NOTICES.md` §9 (extended); `third-party/dependency-baseline.json` `nativeComponents` (`meshoptimizer-embedded-tangents-wasm`).
- Review status: **accepted** -- the RSP-6F-D governing task specification explicitly required this checkpoint to run and required an honest ADMIT/REJECT/DEFER decision with technical basis (not merely owner sign-off); the checkpoint document linked above records that basis and concludes ADMIT.
