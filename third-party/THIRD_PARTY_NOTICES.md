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

## 7. RSP-5 GLB/glTF intake dependencies

Declared in `packages/intake/package.json` `dependencies` (headless,
Node-only GLB/glTF intake: bounded preflight, local-only resource-graph
resolution, extension gating, content hashing; see
`docs/dependency-admission/RSP-5_GLTF_INTAKE_DEPENDENCY_ADMISSION.md` for
the full admission review):

| Package | Version | License |
|---|---|---|
| @gltf-transform/core | 4.5.0 | MIT |
| @gltf-transform/extensions | 4.5.0 | MIT |
| file-type | 22.1.0 | MIT |
| gltf-validator | 2.0.0-dev.3.10 | Apache-2.0 |

All four are direct dependencies confirmed against their physically
installed `node_modules/.pnpm/**/package.json` `license` fields, not
assumed from an npm registry listing. None declares an `install` or
`postinstall` script, and none has a native (`.node`) or WebAssembly
(`.wasm`) binary anywhere in its own resolved subtree -- confirmed by
direct filesystem inspection, not inferred from the package name.

**@gltf-transform/core and @gltf-transform/extensions.** glTF-Transform's
own read/write/transform I/O foundation and its `KHR_`/`EXT_` extension
support, used by the not-yet-wired glTF-Transform inspection step (RSP-5
Headless Core Checkpoint B). RetroStage Prep registers no Draco,
meshoptimizer, or Basis/KTX2 pixel-decoder codec with glTF-Transform's
bring-your-own-codec extension system -- admitting these two packages does
not by itself admit any of those, consistent with the standing
decoder-admission prohibition (see Headless Checkpoint Exclusions).

Two transitive dependencies of this pair carry their own license/scope
notes worth recording explicitly rather than leaving to `pnpm-lock.yaml`
alone:

- **`property-graph` 4.1.0** (MIT; a direct dependency of
  `@gltf-transform/core`) is glTF-Transform's own internal
  graph/property-observer utility library. It is upstream package
  infrastructure for glTF-Transform's in-memory document model. It does
  **not** own, define, or replace any of RetroStage Prep's own canonical
  `PrepProject`/source-graph semantics (`SourceResourceGraph`,
  `SourceGraphHash`, etc., owned by `packages/project-domain` and
  `packages/translation-core`) -- the name is coincidentally similar but
  the two are unrelated systems.
- **`ktx-parse` 1.1.0** (MIT; a direct dependency of
  `@gltf-transform/extensions`) is a KTX2 **container** parser only: it
  reads the KTX2 file container's structure (header, level index,
  data-format descriptor, key/value metadata). Admitting it does **not**
  admit a Basis Universal or KTX2 **pixel decoder** -- no compressed
  texture is decoded to pixels by this dependency, and no such decoder is
  registered by this checkpoint's code. Real Basis/KTX2 pixel decoding
  remains excluded per the Headless Checkpoint Exclusions and would
  require its own separate, explicit dependency-admission review.

**file-type 22.1.0.** Magic-byte file-type/container detection used by
intake's preflight format-evidence gathering (distinguishing a real
binary GLB container from a `.gltf`/JSON file and from an unsupported or
malformed upload, ahead of any expensive parse). Its own direct dependency
tree was physically inspected, not assumed:

| Package | Version | License |
|---|---|---|
| @tokenizer/inflate | 0.4.1 | MIT |
| strtok3 | 10.3.5 | MIT |
| token-types | 6.1.2 | MIT |
| uint8array-extras | 1.5.0 | MIT |
| @tokenizer/token (transitive) | 0.3.x | MIT |
| @borewit/text-codec (transitive) | 0.2.x | MIT |
| debug (transitive) | 4.4.x | MIT |
| ieee754 (transitive) | 1.2.1 | MIT |

All MIT-licensed, ordinary pure-JavaScript tokenization/decoding helper
libraries; none carries a native (`.node`) or WebAssembly (`.wasm`)
binary, confirmed by direct filesystem inspection. Per this file's own
stated scope (§8 below), an ordinary MIT-licensed pure-JS transitive
dependency with no native/WASM component and no distinct notice
obligation does not require its own top-level table entry -- it is
recorded here, adjacent to the direct dependency that pulls it in,
because the owner's continuation decision for this checkpoint explicitly
asked for this specific tree to be evaluated, not because this file's
general policy requires enumerating every transitive dependency
individually. `pnpm-lock.yaml` remains authoritative for the complete
resolved tree.

**gltf-validator 2.0.0-dev.3.10.** The official Khronos Group reference
glTF validator, for the not-yet-wired validator-integration step (RSP-5
Headless Core Checkpoint B). **Flagged finding, explicitly accepted by
owner decision on 2026-09-17:** every npm publish of this package since
its 2017 first release is tagged `2.0.0-dev.*` -- no stable `2.0.0` has
ever shipped -- and the currently-latest publish (`2.0.0-dev.3.10`,
2024-10-22) is roughly 23 months behind the upstream GitHub repository's
active development. Physical inspection found zero declared dependencies,
no native/WASM component, and no `install`/`postinstall` hook (see table
above and `docs/dependency-admission/RSP-5_GLTF_INTAKE_DEPENDENCY_ADMISSION.md`
§2 for the full review). The owner's decision was to admit the package
as-is with this caveat recorded, rather than hold RSP-5 pending a newer
Khronos publish. This entered before the originally requested
pre-install decision; the owner's acceptance is retrospective (a process
deviation), not a claim of prior independent final approval.

This entry does not modify frozen Source 06's admission criteria and does
not claim any of the four packages above amend, supersede, or reinterpret
any frozen canonical source; the machine-readable evidence for this
section lives in `third-party/dependency-baseline.json`, kept in sync
with this file per this file's own §0 policy.

## 8. RSP-5 Babylon.js preview dependencies

Declared in `packages/preview-babylon/package.json` `dependencies`
(minimal Babylon.js source-preview lifecycle, Electron renderer only; see
`docs/dependency-admission/RSP-5_GLTF_INTAKE_DEPENDENCY_ADMISSION.md` §4
for the full admission review, and its CORR2 addendum for a correction
recorded 2026-09-20):

| Package | Version | License |
|---|---|---|
| @babylonjs/core | 9.26.2 | Apache-2.0 |
| @babylonjs/loaders | 9.26.2 | Apache-2.0 |
| babylonjs-gltf2interface | 9.26.2 | Apache-2.0 |

All three are direct dependencies, pinned to the exact same lockstep
version, confirmed against their physically installed
`node_modules/@babylonjs/*`/`node_modules/babylonjs-gltf2interface`
`package.json` `license` fields. `@babylonjs/core` has zero runtime
dependencies of its own; `@babylonjs/loaders` declares no `dependencies`
key but two required `peerDependencies` (`@babylonjs/core`,
`babylonjs-gltf2interface`), both satisfied by this same manifest;
`babylonjs-gltf2interface` is type-only (ambient glTF2 JSON-schema
declarations, zero executable code, zero dependencies of its own). None of
the three declares an `install`/`postinstall` script.

**Native/WASM correction (CORR2, 2026-09-20).** Unlike the four
`packages/intake` dependencies in §7 above, `@babylonjs/core` is **not**
free of bundled native/WASM content: it physically ships six `.wasm`
static asset files under its own `assets/` directory (Draco mesh
decode/encode, Basis Universal texture transcoding, and two WebGPU
shader-compiler modules unrelated to content decoding). This was not
identified by the original dependency-admission research (written before
any of the three packages were actually installed) and was discovered only
once `packages/preview-babylon` was scaffolded and its resolved
`node_modules` tree physically inspected. Full accounting -- exact file
paths, sizes, SHA-256 hashes, and the containment argument for why none of
the six is ever loaded by any RetroStage Prep code path -- is recorded in
`third-party/NATIVE_WASM_INVENTORY.md`'s Babylon.js entry and
`third-party/dependency-baseline.json`'s matching `nativeComponents`
entry, both marked `reviewStatus: "flagged"` pending an explicit owner
decision on this specific finding (distinct from the CDN-fetch decision
immediately below, which already has one).

**CDN-fetch-of-decoder-WASM mitigation (resolved 2026-09-20).** The
dependency-admission document's §4 flagged that `@babylonjs/core`'s
Draco/meshopt decoders and `@babylonjs/loaders`'s KTX2 transcoder default
to lazily fetching their runtime module from
`https://cdn.babylonjs.com/...`/`https://preview.babylonjs.com/...` the
first time a loaded source actually declares the corresponding extension.
This checkpoint resolves that finding via option 1 of the two the
admission document surfaced:
`packages/preview-babylon/src/decoder-policy.ts`'s
`initializePreviewDecoderPolicy()` overwrites `DracoDecoder.
DefaultConfiguration`, `MeshoptCompression.Configuration`, and
`KhronosTextureContainer2.URLConfig` with an inert, non-network
placeholder in place of every Babylon-CDN URL, proven against the real
installed library's own (CDN-pointing) defaults by
`decoder-policy.test.ts`. This is a defense-in-depth backstop layered on
top of the primary control, which remains unchanged: `packages/intake`'s
extension gate already classifies `KHR_draco_mesh_compression`,
`EXT_meshopt_compression`, and `KHR_texture_basisu` as
`UNSUPPORTED_BLOCKING` and stops such a source from ever reaching
`INSPECTED`, so a source declaring one of these extensions is not expected
to ever reach a Babylon decoder in the first place. Option 2 (an
independent extension-usage re-check inside `packages/preview-babylon`
itself, before ever calling `@babylonjs/loaders`) remains planned for a
later RSP-5 step (`loadSourceForPreview`, not yet implemented) as the
second half of the design's own "double lock" -- this checkpoint
implements the decoder-configuration half only.

This entry does not modify frozen Source 06's admission criteria and does
not claim any of the three packages above amend, supersede, or reinterpret
any frozen canonical source; the machine-readable evidence for this
section lives in `third-party/dependency-baseline.json`, kept in sync
with this file per this file's own §0 policy.

## 9. RSP-6C static-geometry-candidate dependency

Declared in `packages/geometry/package.json` `dependencies` (headless,
deterministic static-geometry candidate generation: a bounded, index-only,
meshoptimizer-baseline triangle-simplification adapter over an
already-RSP-6B-prepared vertex domain; see
`docs/dependency-admission/RSP-6C_MESHOPTIMIZER_ADMISSION.md` for the full
admission review):

| Package | Version | License |
|---|---|---|
| meshoptimizer | 1.2.0 | MIT |

**meshoptimizer 1.2.0.** [zeux/meshoptimizer](https://github.com/zeux/meshoptimizer),
the real npm-distributed WASM build of Arseny Kapoulkine's mesh
optimization library. `packages/geometry` is the **only** package in this
repository that imports it, and `packages/geometry/src/meshoptimizer-simplifier.ts`
is the **only** module within that package that imports it -- and imports
**only** the library's `meshoptimizer/simplifier` export-map subpath
(confirmed against the package's own `package.json` `exports` field: `.`,
`./encoder`, `./decoder`, `./simplifier`, `./clusterizer`, `./tangents`,
`./decoder.cjs`). The decoder, encoder, and clusterizer
subpaths are never imported anywhere in this repository; the
tangent-generation subpath was admitted separately by RSP-6F-D (see below,
this section's own new final paragraph). Within the
simplifier subpath, only the stable baseline surface is called --
`await MeshoptSimplifier.ready`, `.supported`, then `.simplify(indices,
positions, 3, targetIndexCount, targetError)` -- never `simplifySloppy`,
`simplifyWithUpdate`, `simplifyWithAttributes`, `compactMesh`,
`generatePositionRemap`, or any other experimental/non-baseline method the
library also exports.

Zero declared dependencies (`package.json` has no `dependencies` key;
confirmed both from a physically re-downloaded tarball's own manifest and
independently from the live npm registry API on 2026-09-24). No
`install`/`postinstall` script. **Ships an embedded WASM binary**, unlike
every other dependency recorded in this file: `meshopt_simplifier.js`
contains a packed `Uint8Array` byte payload instantiated via
`WebAssembly.instantiate` at module load, built with a WASI-SDK Clang
toolchain -- there is no standalone `.wasm` file anywhere in the package.
This corrects, for this one dependency, what would otherwise be a false
"no native/WASM binary" conclusion drawn merely from the absence of a
`.wasm` file on disk; see `third-party/NATIVE_WASM_INVENTORY.md` entry 6
for the full binary-identity evidence (hashes, byte size, build-string
provenance).

This dependency admits **only** the `meshoptimizer` npm package's mesh
**simplification** algorithm as a build-time library. It does **not** admit,
and must never be conflated with, the unrelated glTF extension
`EXT_meshopt_compression` (compressed mesh-data **decoding** inside a
source file) -- that extension remains classified `UNSUPPORTED_BLOCKING`
by `packages/intake`'s extension gate exactly as it was before this
dependency was admitted, proven by a dedicated regression test
(`packages/intake/src/extension-capability.test.ts`, "RSP-6C
dependency-scope regression" tests) added alongside this admission.

**Canonical installation status (2026-09-24 canonical Windows admission
reconciliation):** this dependency has now been physically installed via a
real `pnpm install --frozen-lockfile` on the repository's canonical
Windows validation toolchain (Node v24.21.0, pnpm 12.3.4) -- `pnpm-lock.yaml`
now resolves `meshoptimizer@1.2.0`, and it is physically present in
`node_modules`. The evidence recorded here and in
`third-party/dependency-baseline.json` was originally gathered, ahead of
that install, by direct, independently-reproducible inspection of the live
npm registry and a freshly re-downloaded tarball (name, version, license,
integrity, shasum, zero-dependency manifest, and the embedded-WASM binary
identity), plus real test execution against an out-of-repo, session-scratch
vendor extraction of that same verified tarball; that pre-install evidence
has since been independently re-confirmed, byte-for-byte identical, against
the real, physically installed canonical package.
`docs/dependency-admission/RSP-6C_MESHOPTIMIZER_ADMISSION.md` §5 records
this full before/after evidence chain, and
`third-party/dependency-baseline.json` now records this dependency's
`nativeComponents` review status as `"accepted"` (promoted from
`"flagged"`) -- the same standard every other `"accepted"` entry in that
file meets: physically confirmed present in a real installed
`node_modules` tree.

RSP-6C's own admission entry does not modify frozen Source 06's admission
criteria and does not claim this package amends, supersedes, or
reinterprets any frozen canonical source; the machine-readable evidence
for this section lives in `third-party/dependency-baseline.json`, kept in
sync with this file per this file's own §0 policy.

**RSP-6F-D extension (2026-09-28): `meshoptimizer/tangents` subpath now
also admitted.** RSP-6F-D's tangent-space correctness/regeneration work
needed a real, MikkTSpace-compatible tangent generator.
`docs/dependency-admission/RSP-6F-D_MIKKTSPACE_ADMISSION_CHECKPOINT.md`
evaluated two candidates: the standalone `mikktspace` npm package
(rejected -- a real, open, unresolved WASM memory-growth defect in
repeated-invocation use, a known unfixed upstream edge-pairing bug, four
years without a release, and the package's own maintainer's public
statement that it will eventually be superseded by meshoptimizer's own
tangent generation), and the already-admitted `meshoptimizer@1.2.0`
package's own `meshoptimizer/tangents` export-map subpath (admitted --
same already-installed package, same MIT license, documented
MikkTSpace-`'Compatible'` mode, zero new runtime dependency, zero
`package.json`/`pnpm-lock.yaml` change). `packages/geometry/src/meshoptimizer-tangents.ts`
is the only module in the repository that imports this subpath, mirroring
`meshoptimizer-simplifier.ts`'s own narrow-adapter discipline: only
`MeshoptTangents.ready`/`.supported`/`.generateTangents(...)` are called,
always with the `'Compatible'` flag, and the raw `MeshoptTangents` object
never escapes `packages/geometry`. This second embedded WASM binary
(`meshopt_tangents.js`, materially distinct from the simplifier's own
`meshopt_simplifier.js`) is documented in full in
`third-party/NATIVE_WASM_INVENTORY.md` entry 7 and in
`third-party/dependency-baseline.json`'s `nativeComponents` entry
`meshoptimizer-embedded-tangents-wasm`. This extension does not modify
frozen Source 06's admission criteria.

## 10. What this file does not cover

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
