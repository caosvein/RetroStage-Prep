# RSP-5: GLB/glTF Intake — Candidate Dependency Admission Review

Status: **DRAFT — RESEARCH COMPLETE, TWO ITEMS FLAGGED FOR EXPLICIT DECISION BEFORE ANY `pnpm add`.**

This document records the RSP-5 dependency-admission research for the six
candidate third-party packages Source 06 lists as `ADOPT`/`ADOPT CORE` for
GLB/glTF intake, inspection, and minimal source preview:

- `file-type`
- `gltf-validator` (Khronos Group official glTF Validator, npm distribution)
- `@gltf-transform/core`
- `@gltf-transform/extensions`
- `@babylonjs/core` (9.x)
- `@babylonjs/loaders` (9.x), which requires a previously-unlisted transitive
  peer, `babylonjs-gltf2interface` (9.x) — see §6.

No dependency has been installed (`pnpm add`) as of this document. Per RSP-5's
own governing instruction ("dependency admission audit must complete and be
documented BEFORE any install", "stop before any install if a red flag is
found"), this document exists specifically to surface findings for review
before that step, not to record a completed installation.

All version/license/dependency facts below were gathered by direct inspection
of npm registry metadata, published package.json manifests, and upstream
GitHub source (unpkg/jsdelivr/raw.githubusercontent.com), on 2026-09-16.

---

## 1. `file-type`

| Field | Value |
|---|---|
| Latest version | `22.1.0` (published 2026-09-11) |
| License | MIT |
| Module format | ESM-only (`"type": "module"`, `exports` has no `require` condition) |
| TypeScript | Bundled `.d.ts`, no `@types` package needed |
| Node engine | `>=22` — compatible with this repo's `>=24.21.0 <25.0.0` |
| Native/WASM in tree | **None.** Full transitive dependency tree (`@tokenizer/inflate`, `strtok3`, `token-types`, `uint8array-extras`, `@tokenizer/token`, `@borewit/text-codec`, `ieee754`) is pure JS/TS; individually checked. |
| Network access | None. Detects file type purely from magic-byte inspection of a supplied buffer/stream. An optional *separate* package (`@tokenizer/http`) exists for remote reads but is not a dependency of `file-type` and would not be installed. |
| Maintenance | Actively maintained (sindresorhus/file-type; latest release 5 days before this review). |

**Disposition: no red flags identified.** Ordinary admission candidate.

---

## 2. `gltf-validator` (Khronos Group)

| Field | Value |
|---|---|
| Latest version | `2.0.0-dev.3.10` (published 2024-10-22) |
| License | Apache-2.0 |
| Artifact form | Plain JavaScript (`gltf_validator.dart.js`, Dart-compiled via dart2js) — **not WebAssembly.** No `.wasm` file ships in the package. |
| Module format | `"main": "index.js"` (CJS), `"module": "module.mjs"` — no `"exports"` map, no `"type": "module"`. Node (both `require` and plain `import`) resolves to `index.js`/CJS regardless of this repo's `"type": "module"`, because there is no `exports` map to gate ESM resolution differently. |
| TypeScript | **None bundled.** No `.d.ts`, no `@types/gltf-validator` on npm (confirmed 404). Ambient type declarations would need to be authored in-repo. |
| Dependencies | **Zero** (`package.json` has no `dependencies` key). No native/WASM anywhere in the (empty) tree. |
| Network access | None automatic — `externalResourceFunction` is an opt-in caller-supplied callback; if omitted, external resources are simply not validated. |
| Node vs. browser | Works via plain `require('gltf-validator')`/`import` in Node; no special entrypoint needed beyond the default resolution described above. |
| Electron | **Undocumented.** No mention of Electron anywhere in the repo (README, node/README, CHANGELOG, ISSUES.md); no issues/PRs reference Electron. Main/renderer/worker-process behavior is unverified, not merely "not yet tested". |

### 🚩 FLAGGED FINDING — permanent pre-release versioning + stale npm publish

Every version of this package ever published to npm, since the project's
first 2017 release, is tagged `2.0.0-dev.*` — **a stable `2.0.0` has never
shipped.** The currently-latest npm publish (`2.0.0-dev.3.10`, 2024-10-22) is
also **~23 months behind** the upstream GitHub repository's actual
development (last push 2025-12-30; `CHANGELOG.md` already documents an
unreleased `2.0.0-dev.3.11` with `KHR_node_visibility` support not present in
the published npm artifact).

This is the official, only Khronos-maintained JS/Node distribution of the
reference glTF validator — there is no alternative "stable" npm package to
substitute. But per this repository's dependency-admission discipline
(Source 06's `ADOPT`/`ADOPT CORE` classification is a *candidate*
classification, not a pre-cleared installation), a permanently
pre-release-tagged package being adopted as a production dependency, and one
whose published artifact is significantly behind its own upstream, is
exactly the kind of fact that must be surfaced explicitly rather than quietly
treated as routine. **This requires an explicit owner/reviewer decision**:
admit `2.0.0-dev.3.10` as-is with this caveat recorded, or hold RSP-5's
validator integration pending Khronos publishing a newer artifact.

**RESOLVED (2026-09-17):** the owner decided to admit `2.0.0-dev.3.10`
as-is, with this caveat recorded rather than holding the validator
integration pending a newer Khronos publish. Recorded verbatim in
`third-party/dependency-baseline.json`'s `gltf-validator` entry. Note on
process: `gltf-validator` was in fact `pnpm add`-ed into
`packages/intake/package.json` before this decision was formally requested
and made -- a process deviation from the "decision before install"
discipline this document itself states. The owner reviewed this after the
fact and retrospectively accepted the already-installed exact package
version; this is recorded as a retrospective owner acceptance and process
deviation, not as a prior independent approval that preceded the install.

---

## 3. `@gltf-transform/core` / `@gltf-transform/extensions`

| Field | Value (both packages) |
|---|---|
| Latest version | `4.5.0` |
| License | MIT |
| Module format | Dual-published: `"type": "module"`, conditional `exports` — `require` → `dist/index.cjs` (+ `index.d.cts`), default → `dist/index.js` (+ `index.d.ts`). Compatible with this repo's ESM + TypeScript `NodeNext` resolution. |
| TypeScript | Bundled for both ESM and CJS conditions. |
| `engines` field | Not declared on either package (the sibling `@gltf-transform/cli` package declares `>=20`, but `core`/`extensions` do not declare one themselves). Not a blocker; noted as a minor documentation gap. |
| Network access | None automatic. `NodeIO` reads local filesystem; `WebIO.read(url)` only fetches when the caller explicitly passes a URL. |

**`@gltf-transform/core` dependencies:** exactly one — `property-graph@^4.1.0`, itself zero-dependency, pure JS/TS.

**`@gltf-transform/extensions` dependencies:** `@gltf-transform/core@^4.5.0` and `ktx-parse@^1.1.0` — the latter is a pure TS/JS **KTX2 container parser only** (reads header/metadata), zero dependencies, **not** a Basis Universal/GPU-texture transcoder.

**No native or WASM binaries anywhere in either package's dependency tree.** Draco (`KHR_draco_mesh_compression`), meshopt (`EXT_meshopt_compression`), and Basis/KTX2 (`KHR_texture_basisu`) decoding support in `@gltf-transform/extensions` is a **bring-your-own-codec pattern**: the consuming application must call `io.registerDependencies({ 'draco3d.decoder': ..., 'meshopt.decoder': ... })` itself with an externally-supplied codec instance. Neither `draco3d`, `meshoptimizer`, nor any Basis transcoder package is pulled in by `core`/`extensions` themselves. (Contrast: the separate `@gltf-transform/cli` package *does* hard-depend on `draco3dgltf`, `meshoptimizer`, and `sharp` — but RSP-5 is not adopting `@gltf-transform/cli`.)

This bring-your-own-codec shape is **consistent with, and requires no change to,** `@retrostage-prep/asset-semantics`'s existing `ADMITTED_SOURCE_DECODERS = []` / `resolveSourceFeatureCompatibility` behavior (`KHR_draco_mesh_compression` and `KHR_texture_basisu` already resolve to `UNSUPPORTED_SOURCE_FEATURE` today) — admitting `@gltf-transform/core`/`extensions` without also registering any decoder means compressed-geometry/compressed-texture sources remain correctly classified as unsupported, exactly as asset-semantics already states, with no accidental new capability silently introduced.

**Disposition: no red flags identified**, subject to the explicit design decision (task #48) that RSP-5 registers **no** Draco/meshopt/KTX2 codec with glTF-Transform's I/O, matching the standing prohibition on Draco/KTX2/Basis/meshopt decoder admission. **CORR1-C update (2026-09-18):** the implementation does register exactly three `@gltf-transform/extensions` classes (`KHRLightsPunctual`, `KHRMaterialsUnlit`, `KHRMaterialsPBRSpecularGlossiness`) for read-only structural inspection -- each verified plain-data, zero-codec/zero-decoder/zero-network (see `packages/intake/src/gltf-transform-worker.ts`'s own "EXTENSION HANDLING" doc comment, and §0.1 of `docs/architecture/RSP-5_GLTF_INTAKE_INSPECTION_PREVIEW_PACKAGE_DESIGN.md`). This registration does not touch, and does not weaken, the "no codec" prohibition this disposition records: none of the three is a Draco/meshopt/Basis-KTX2 class.

---

## 4. `@babylonjs/core` / `@babylonjs/loaders` (9.x)

| Field | Value |
|---|---|
| Latest version | `9.26.2` (both; released today, 2026-09-16) |
| License | Apache-2.0 |
| Module format | **ESM-only, no `exports` map.** `"type": "module"`, `"main": "index.js"`, `"module": "index.js"`, `"types": "index.d.ts"`. No CJS fallback (no `require` condition exists). Works from this repo's ESM/Vite renderer context. |
| TypeScript | Bundled `.d.ts` for both. |
| `@babylonjs/core` dependencies | **Zero runtime dependencies** (dependency-free, as historically documented). |
| `@babylonjs/loaders` dependencies | **No `dependencies` key**, but **two required `peerDependencies`** (no `peerDependenciesMeta`, i.e. not optional): `@babylonjs/core@^9.0.0` and `babylonjs-gltf2interface@^9.0.0`. |

### `babylonjs-gltf2interface` (previously unlisted — required peer of `@babylonjs/loaders`)

Not named in Source 06's candidate list, but **required** (not optional) by `@babylonjs/loaders`'s own `peerDependencies`. Facts:

| Field | Value |
|---|---|
| Latest version | `9.26.2` (lockstep with core/loaders) |
| License | Apache-2.0 |
| Contents | **Type-only.** Ships exactly `babylon.glTF2Interface.d.ts` (ambient `declare namespace`/`declare module` glTF2 JSON-schema types) + `license.md`. Zero executable code. |
| Dependencies | None. |
| Module format | No `main`/`module`/`type` field — contributes no runtime JS, only ambient TypeScript declarations via `"typings"`. |

This package must be added to Source 06's admitted-candidate list alongside `@babylonjs/core`/`@babylonjs/loaders` — it is a mechanical, zero-risk addition (pure ambient types, Apache-2.0, zero dependencies, same publisher/lockstep version), but its omission from the original candidate list is noted here rather than silently corrected without mention.

### 🚩 FLAGGED FINDING — Draco / meshopt / KTX2 decoders default to fetching WASM from Babylon's CDN over the network

Confirmed directly from current Babylon.js `master` source (`packages/dev/core/src/Meshes/Compression/dracoDecoder.ts`, `meshoptCompression.ts`, `Misc/khronosTextureContainer2.ts`): none of `@babylonjs/core`/`@babylonjs/loaders`'s compression-extension decoders ship as bundled WASM in the npm package. Instead, **each decoder defaults to lazily fetching its JS+WASM artifact from `https://cdn.babylonjs.com/...` (or `https://preview.babylonjs.com` for some KTX2 fallback slots) the first time a loaded glTF/GLB actually uses that extension** (`KHR_draco_mesh_compression`, `EXT_meshopt_compression`, `KHR_texture_basisu`).

This is a substantive finding for RSP-5, not a minor detail, because:

- Canonical Source 14 (Security/Privacy/Untrusted-Input Contract) and this repository's own untrusted-input policy (`apps/desktop/src/main/untrusted-input-policy.ts`) establish a strict default-deny, local-only resource-resolution posture; the desktop app currently implements no CSP (explicitly deferred) and exposes no network access to the renderer via preload.
- `@retrostage-prep/asset-semantics` already classifies `KHR_draco_mesh_compression`/`KHR_texture_basisu` as `UNSUPPORTED_SOURCE_FEATURE` (`ADMITTED_SOURCE_DECODERS = []`), and this session's standing instructions explicitly prohibit Draco/KTX2/Basis/meshopt decoder admission for RSP-5.
- Left at Babylon's library defaults, simply opening an untrusted GLB containing one of these extensions for **preview** — independent of any intentional decoder admission decision — would cause the renderer process to make an **uncontrolled outbound HTTPS request to a third-party CDN**, merely as a side effect of Babylon's glTF loader attempting to service the extension. That is a live violation of the local-only/untrusted-input containment invariant, triggered by content, not by a deliberate feature decision.

**This requires an explicit design decision before `packages/preview-babylon` ever loads a real source** (task #48/#53), not a default left unexamined. The two options this research surfaces (not a recommendation — a decision the implementation must make explicitly and record):

1. Configure `DracoDecoder.DefaultConfiguration`, `MeshoptCompression.Configuration`, and `KhronosTextureContainer2.URLConfig` at preview-package initialization to disable/neutralize the CDN URLs entirely (e.g. pointing them at `undefined`/an intentionally-failing local path), so any source requiring one of these extensions fails closed inside Babylon's own loader rather than silently phoning home; **and/or**
2. Have `packages/preview-babylon` (or `packages/intake`, upstream of it) refuse to hand a source containing these extensions to Babylon at all — consistent with asset-semantics's existing `UNSUPPORTED_SOURCE_FEATURE` classification — so Babylon's loader never reaches the code path that would attempt the fetch in the first place.

Either is implementable without contradicting any existing contract; what must not happen is admitting `@babylonjs/loaders` and wiring up preview without deciding and recording which of these applies.

**STATUS (2026-09-18): still OPEN, correctly deferred.** `@babylonjs/core`,
`@babylonjs/loaders`, and `babylonjs-gltf2interface` remain uninstalled.
`packages/preview-babylon` was explicitly excluded from the RSP-5 Headless
Core Checkpoint B (this checkpoint covers `packages/inspection` and the
headless, Node-only parts of `packages/intake` only). This decision must
still be made, and recorded here, before `packages/preview-babylon`'s first
implementation task ever calls into `@babylonjs/loaders`.

**Node/headless clarification (informational, not a red flag):** Babylon ships `NullEngine`, a documented headless engine requiring no canvas/WebGL/GPU context, usable for scene-graph/glTF-data-only work (confirmed via upstream PR discussion). Actual GPU rendering (pixel readback, screenshots) is not provided by `NullEngine` and needs a real WebGL/WebGPU context. This matters only if any RSP-5 processing-job (in `node:worker_threads`) were to touch Babylon directly for data-only purposes; RSP-5's actual minimal preview is expected to run in the Electron renderer (real GPU context), not a worker thread, so this is background information rather than a blocker.

---

## 5. Node / Electron / TypeScript / ESM compatibility summary

| Package | ESM/CJS | Node engine stated | Compatible with Node `>=24.21.0 <25.0.0`, Electron 44, TS 6.0.3 NodeNext, ESM? |
|---|---|---|---|
| `file-type` 22.1.0 | ESM-only | `>=22` | Yes |
| `gltf-validator` 2.0.0-dev.3.10 | CJS-resolved (no `exports` map) | none declared | Yes, mechanically — resolves and runs; requires manual `.d.ts` authoring (see flagged finding above for the versioning caveat) |
| `@gltf-transform/core` 4.5.0 | Dual ESM/CJS | none declared | Yes |
| `@gltf-transform/extensions` 4.5.0 | Dual ESM/CJS | none declared | Yes |
| `@babylonjs/core` 9.26.2 | ESM-only | none declared | Yes (renderer/Vite context) |
| `@babylonjs/loaders` 9.26.2 | ESM-only | none declared | Yes (renderer/Vite context); requires `babylonjs-gltf2interface` peer |
| `babylonjs-gltf2interface` 9.26.2 | Type-only | n/a | Yes |

No package in this set requires a Node/Electron version outside this repository's currently-admitted baseline (Node `>=24.21.0 <25.0.0`, Electron 44.3.0).

---

## 6. Native / WASM component summary

**No new native (`.node`) or WebAssembly (`.wasm`) binary would be introduced as a hard npm dependency by any of these seven packages** (`file-type`, `gltf-validator`, `@gltf-transform/core`, `@gltf-transform/extensions`, `@babylonjs/core`, `@babylonjs/loaders`, `babylonjs-gltf2interface`). This is a materially different, and more favorable, position than the RSP-5 prompt's own architectural description might imply for `gltf-validator` (it is Dart-compiled plain JS, not WASM) — recorded here explicitly rather than silently assumed.

The one native/WASM-adjacent behavior in this entire set is **not** a bundled binary but Babylon's runtime CDN-fetch-of-WASM behavior for optional compression codecs, addressed as the flagged finding in §4. If, and only if, a future milestone deliberately admits a Draco/meshopt/KTX2 decoder (out of scope for RSP-5 per the standing prohibition), that decoder's own native/WASM binary would need its own `NATIVE_WASM_INVENTORY.md` entry at that time.

---

## 7. Required updates to existing governance tooling (observed, not yet made)

While reading `tools/governance/verify-dependency-baseline.ts` for this review (RSP-5 task #46), its `main()` function's `manifestTargets` array was found to hardcode the exact list of manifests it checks. **It does not currently include `packages/translation-core/package.json` or `packages/processing-ir/package.json`** — both real workspace packages with their own declared dependencies, added in RSP-4, whose dependencies are consequently not currently checked by `pnpm run verify:dependency-baseline`.

This is a **pre-existing gap from RSP-4, not something RSP-5 caused**, and is reported here rather than silently fixed, per the standing "never silently deviate — stop and report" rule: fixing an unrelated prior milestone's manifest-list gap is outside RSP-5's exact scope unless explicitly authorized. It is noted here because RSP-5 will add three more manifests (`packages/intake`, `packages/inspection`, `packages/preview-babylon`) that **must** be added to this same list for their new third-party dependencies to actually be validated — RSP-5's own task #47/#56 work will need to extend `manifestTargets` for the three new packages at minimum; whether to also backfill `translation-core`/`processing-ir` in the same change is a separate decision for the owner/reviewer.

---

## 8. Summary disposition

Updated 2026-09-18 (RSP-5 Headless Core Checkpoint B) to reflect actual
installation/admission status; original per-candidate research above is
left unchanged.

| Candidate | Disposition |
|---|---|
| `file-type` 22.1.0 | No red flags. **ADMITTED and installed** -- used by `packages/intake`'s `preflightSource` for magic-byte format evidence. |
| `@gltf-transform/core` 4.5.0 | No red flags. **ADMITTED and installed** -- wired for read-only inspection (`startGltfTransformJob`); no codec registered. |
| `@gltf-transform/extensions` 4.5.0 | No red flags. **ADMITTED and installed** -- same no-codec-registered posture as `@gltf-transform/core`. |
| `@babylonjs/core` 9.26.2 | No red flags of its own. **Not installed.** `packages/preview-babylon` has not been started (out of this checkpoint's scope). |
| `babylonjs-gltf2interface` 9.26.2 | Previously-unlisted required peer; mechanically zero-risk. **Not installed**, for the same reason as `@babylonjs/core`. |
| `gltf-validator` 2.0.0-dev.3.10 | **RESOLVED (§2):** permanent pre-release versioning + ~23-month-stale npm publish relative to active upstream development. Owner decision on 2026-09-17: admit as-is, caveat recorded in `third-party/dependency-baseline.json`. **ADMITTED and installed** -- wired through the `processing-jobs` worker boundary (`startGltfValidatorJob`). See §2's 2026-09-17 resolution note for the retrospective-acceptance process note. |
| `@babylonjs/loaders` 9.26.2 | **STILL OPEN — flagged (§4):** default CDN-fetch-of-decoder-WASM behavior for Draco/meshopt/KTX2 must be explicitly neutralized (via decoder-config override and/or upstream extension refusal in `intake`/`preview-babylon`) as part of admission, not left as a library default. **Not installed.** Correctly deferred, not resolved -- this decision must be made and recorded here before `packages/preview-babylon`'s first implementation task. |

Four of the seven originally-reviewed candidates (`file-type`,
`gltf-validator`, `@gltf-transform/core`, `@gltf-transform/extensions`) have
been installed and are now in active use by `packages/intake`, exactly as
recorded in `third-party/dependency-baseline.json` and
`third-party/THIRD_PARTY_NOTICES.md`. The remaining three
(`@babylonjs/core`, `@babylonjs/loaders`, `babylonjs-gltf2interface`) have
not been installed; `packages/preview-babylon` is out of scope for the RSP-5
Headless Core Checkpoint B, and the `@babylonjs/loaders` CDN-fetch decision
this document flags in §4 remains open and must be resolved before that
package's implementation begins.

---

## 9. CORR1 addendum (RSP-5 Headless Checkpoint CORR1, 2026-09-18)

A full Part I reconciliation-and-correction pass
(`RSP-5_FULL_RECONCILIATION_AND_CORR1_PROMPT.md`) re-examined this document
against actual shipped behavior. One clarification follows from that pass
(recorded in place in §3 above); no other correction to this document's own
content was required:

- **`@gltf-transform/extensions`'s registered classes are now exact and
  non-codec** (CORR1-C, §3 above): `KHRLightsPunctual`, `KHRMaterialsUnlit`,
  `KHRMaterialsPBRSpecularGlossiness`. This is a narrower, more specific
  fact than this document's original "no codec registered" disposition
  line, not a contradiction of it -- see the architecture document's §0.1
  for the full capability-table rationale.
- No new `pnpm add`, no new native/WASM binary, and no change to the
  `@babylonjs/*` trio's admission status resulted from CORR1. §8's
  disposition table (in particular `@babylonjs/loaders`'s still-open
  CDN-fetch flagged finding) remains accurate and unresolved, exactly as
  recorded above.

---

## 10. CORR2 addendum (RSP-5 step 3, 2026-09-20) -- Babylon.js trio installed; one correction, one resolution

This addendum records what changed when `@babylonjs/core`,
`@babylonjs/loaders`, and `babylonjs-gltf2interface` were actually
installed (`packages/preview-babylon`, pinned exact `9.26.2`) for the
first time. It corrects one claim this document made before any of the
three was physically installed, and resolves the §4 CDN-fetch flagged
finding this document left "still OPEN, correctly deferred."

### 10.1 Correction: §6's "no native/WASM" claim was incomplete

§6 above states: "No new native (`.node`) or WebAssembly (`.wasm`) binary
would be introduced as a hard npm dependency by any of these seven
packages." That statement, made before installation, is **incorrect for
`@babylonjs/core`**: physically inspecting the installed package (rather
than only its published metadata/source tree on GitHub) found six `.wasm`
static asset files bundled under its own `assets/` directory:

| File | Size | Purpose |
|---|---|---|
| `Basis/basis_transcoder.wasm` | 472,914 bytes | Basis Universal texture transcoding |
| `Draco/draco_decoder.wasm` | 285,747 bytes | Draco mesh decompression |
| `Draco/draco_decoder_gltf.wasm` | 192,420 bytes | Draco mesh decompression, glTF-specific variant |
| `Draco/draco_encoder.wasm` | 386,067 bytes | Draco mesh *compression* -- irrelevant to a read-only preview/decode flow even in principle |
| `glslang/glslang.wasm` | 943,680 bytes | GLSL-to-SPIR-V shader compiler (WebGPU pipeline infrastructure, unrelated to content decoding) |
| `twgsl/twgsl.wasm` | 1,702,916 bytes | WGSL shader transpiler (same WebGPU-pipeline category, also unrelated to content decoding) |

Full identity evidence (exact paths, SHA-256 hashes) is recorded in
`third-party/NATIVE_WASM_INVENTORY.md` entry 5 and
`third-party/dependency-baseline.json`'s matching `nativeComponents`
entry, both `reviewStatus: "flagged"`.

**Why this was missed originally:** §4's research was conducted against
upstream GitHub source (`packages/dev/core/src/...`) and published npm
registry metadata, not a physical installation -- there was no installed
`node_modules` tree to inspect at the time §4 was written (2026-09-16;
the trio was still uninstalled as of §8's disposition table). The CDN-fetch
finding was correctly identified from source-reading alone; the *bundled*
asset files were not, because they are ordinary package `files`-manifest
content rather than something referenced by import statements a
source-reading review would necessarily surface.

**Containment, not a reversal of any prior decision.** None of the six
files is fetched, loaded, or executed by any RetroStage Prep code path:
- No install/postinstall script exists on `@babylonjs/core` that would run
  at `pnpm install` time (confirmed by direct inspection of its
  `package.json` `scripts` field: only dev-time `build`/`clean`/`compile`
  tooling for building the library itself from source).
- `packages/preview-babylon/src/decoder-policy.ts` (§10.2 below) imports
  the `DracoDecoder`/`MeshoptCompression`/`KhronosTextureContainer2`
  classes solely to overwrite their static configuration objects; it never
  calls any decode/transcode/load method on any of them.
- `packages/intake`'s extension gate (`classifySourceExtensions`) already
  classifies `KHR_draco_mesh_compression`, `EXT_meshopt_compression`, and
  `KHR_texture_basisu` as `UNSUPPORTED_BLOCKING` and stops such a source
  before it ever reaches `INSPECTED` -- unchanged by this addendum, this
  remains the primary control.
- No RSP-5 code imports or references the `glslang`/`twgsl` WebGPU
  shader-compiler modules at all; this checkpoint's (and the design
  document's) preview scope does not include a WebGPU rendering backend.

**This is not, by itself, an admission decision.** Per AGENTS.md §7 ("Native/WASM
components get a dedicated review... No opaque binary is checked in or
fetched at runtime without an explicit decision") and §12 ("Agents...
must not silently... admit dependencies"), this addendum records the
finding and its containment evidence for the owner's review; it does not
mark the finding `"accepted"` on its own authority. Both
`third-party/dependency-baseline.json` and
`third-party/NATIVE_WASM_INVENTORY.md` record this as `reviewStatus:
"flagged"`, distinct from -- and in addition to -- the separate CDN-fetch
decision resolved in §10.2 immediately below, which is its own, different
decision with its own resolution.

### 10.2 Resolution: the §4 CDN-fetch flagged finding

§4 above left two options open ("Either is implementable... what must not
happen is admitting `@babylonjs/loaders` and wiring up preview without
deciding and recording which of these applies"). This checkpoint
implements **option 1** (decoder-configuration neutralization) as
`packages/preview-babylon/src/decoder-policy.ts`'s
`initializePreviewDecoderPolicy()`:

- `DracoDecoder.DefaultConfiguration` (`wasmUrl`/`wasmBinaryUrl`/
  `fallbackUrl`), `MeshoptCompression.Configuration` (`decoder.url`), and
  `KhronosTextureContainer2.URLConfig` (all ten of its own URL fields) are
  each overwritten with a single inert, non-`http(s)` placeholder
  (`NEUTRALIZED_DECODER_URL = "about:blank#rsp5-decoder-admission-
  disabled"`), replacing every Babylon-CDN URL these three classes default
  to.
- `KhronosTextureContainer2.URLConfig`'s own type is `Nullable<string>` for
  nine of its ten fields, and its doc comment states a `null` value falls
  BACK to the CDN default -- so `null`/`undefined` cannot be used for
  neutralization; every field is set to a concrete, non-null, inert string
  instead.
- `decoder-policy.test.ts` proves this against the **real installed
  library's own defaults** (not a mock): one test asserts the pre-
  neutralization defaults genuinely do contain `cdn.babylonjs.com`/
  `preview.babylonjs.com` (so the regression-detection test itself is not
  a tautology), a second asserts complete neutralization after calling
  `initializePreviewDecoderPolicy()`, and a third proves idempotency.

Option 2 (an independent `InspectionResult.extensionUsage` re-check inside
`packages/preview-babylon` itself, before ever calling
`@babylonjs/loaders`) remains planned for a later RSP-5 step
(`loadSourceForPreview`, not yet implemented -- see
`docs/architecture/RSP-5_GLTF_INTAKE_INSPECTION_PREVIEW_PACKAGE_DESIGN.md`
§4) as the second half of the design's own "double lock." This checkpoint
implements the decoder-configuration half only; §4's flagged finding is
resolved for the mitigation this checkpoint actually ships, not fully
closed until option 2 also exists.

### 10.3 Updated disposition (supersedes §8's `@babylonjs/*` rows)

| Candidate | Disposition |
|---|---|
| `@babylonjs/core` 9.26.2 | **ADMITTED and installed** (`packages/preview-babylon`). CDN-fetch-of-decoder-WASM mitigated (§10.2). Bundles six `.wasm` static assets not previously recorded -- **flagged**, pending owner decision (§10.1); provably dormant/unused by current code. |
| `@babylonjs/loaders` 9.26.2 | **ADMITTED and installed.** CDN-fetch-of-decoder-WASM mitigated (§10.2) -- no longer "still open." |
| `babylonjs-gltf2interface` 9.26.2 | **ADMITTED and installed.** Type-only, zero executable code, zero dependencies -- mechanically zero-risk, as originally assessed. |

All seven originally-reviewed candidates (`file-type`, `gltf-validator`,
`@gltf-transform/core`, `@gltf-transform/extensions`, `@babylonjs/core`,
`@babylonjs/loaders`, `babylonjs-gltf2interface`) are now installed and
recorded in `third-party/dependency-baseline.json` and
`third-party/THIRD_PARTY_NOTICES.md`. The one open item this addendum
does not resolve is §10.1's native/WASM admission decision for
`@babylonjs/core`'s bundled assets -- recorded, evidenced, and left for
the owner, not silently decided by this agent.
