# RSP-6C: `meshoptimizer` — Dependency Admission Review

Status: **RESEARCH COMPLETE, EVIDENCE VERIFIED — DECLARED IN
`packages/geometry/package.json`, CANONICAL `pnpm install` NOT YET
PERFORMED.**

This document records the RSP-6C dependency-admission research for the
one candidate third-party package the RSP-6C static-geometry-candidate
core requires: `meshoptimizer` (npm), the real WASM build of Arseny
Kapoulkine's mesh optimization library
([zeux/meshoptimizer](https://github.com/zeux/meshoptimizer)). RSP-6C's
own governing task specification named this exact package and version,
and instructed physical admission (not a mocked or simulated
alternative), while explicitly acknowledging that real `pnpm` execution
may not be available in this working environment and that honest,
non-fabricated reporting of the actual result is required either way.

All version/license/dependency/integrity facts below were gathered by
direct, independently-reproducible inspection of live npm registry
metadata and a freshly re-downloaded package tarball, most recently
re-verified end-to-end on **2026-09-24** (the same day this document was
written) — not merely recalled from an earlier pass in this session.
Every hash quoted below was recomputed at that time and matched exactly
against the values gathered during initial research.

---

## 1. Candidate: `meshoptimizer` 1.2.0

| Field | Value |
|---|---|
| Latest/admitted version | `1.2.0` |
| License | MIT |
| Module format | ESM-only (`"type": "module"`); no `exports` `require` condition anywhere except the dedicated `./decoder.cjs` subpath (irrelevant here — this admission never imports the decoder) |
| TypeScript | Bundled `.d.ts` per export-map subpath (`./simplifier` → `meshopt_simplifier.d.ts`); no separate `@types` package needed |
| Node engine constraint | None declared (`package.json` has no `engines` field) — imposes no constraint beyond this repo's own `>=24.21.0 <25.0.0` |
| Declared dependencies | **Zero** (`package.json` has no `dependencies` key) — confirmed both from the physically re-downloaded tarball's own manifest and independently from the live npm registry API |
| `install`/`postinstall` scripts | None |
| Network access | None — this is a pure computational library; nothing in the simplifier subpath makes a network call |
| Upstream repository | `git+https://github.com/zeux/meshoptimizer.git` |
| Maintenance | Actively maintained upstream (zeux/meshoptimizer is the reference C++ implementation this npm package wraps; widely used, e.g. by glTF's own `EXT_meshopt_compression` reference tooling — see §8 for why that fact does **not** mean this admission touches that extension) |

**Export map** (`package.json` `exports`, confirmed field-by-field):

| Subpath | Types | Default |
|---|---|---|
| `.` | `index.d.ts` | `index.js` |
| `./encoder` | `meshopt_encoder.d.ts` | `meshopt_encoder.js` |
| `./decoder` | `meshopt_decoder.d.ts` | `meshopt_decoder.mjs` |
| `./simplifier` | `meshopt_simplifier.d.ts` | `meshopt_simplifier.js` |
| `./clusterizer` | `meshopt_clusterizer.d.ts` | `meshopt_clusterizer.js` |
| `./tangents` | `meshopt_tangents.d.ts` | `meshopt_tangents.js` |
| `./decoder.cjs` | — | `meshopt_decoder.cjs` (require-only) |

RSP-6C admits **only** the `./simplifier` subpath. `packages/geometry/src/meshoptimizer-simplifier.ts`
is the **only** module in this repository that imports `meshoptimizer` at
all (confirmed by repository-wide grep as part of this review, and
statically re-proven by `packages/geometry/src/static-candidate.test.ts`'s
own source-inspection test — see §6), and its only import is:

```ts
import { MeshoptSimplifier } from "meshoptimizer/simplifier";
```

No other subpath (`/encoder`, `/decoder`, `/decoder.cjs`, `/clusterizer`,
`/tangents`) is imported anywhere. This is a deliberate, narrow admission
of one algorithm family (mesh simplification), not a blanket admission of
the whole `meshoptimizer` surface.

**Disposition: no red flags identified in the package/license/dependency
surface.** The one finding requiring its own dedicated evidence chain is
the embedded WASM binary — see §3.

---

## 2. Real API surface admitted (confirmed against the vendor's own `.d.ts` and test fixtures, not assumed)

The stable, documented baseline API this admission uses:

```ts
export const MeshoptSimplifier: {
  ready: Promise<void>;
  supported: boolean;
  simplify(
    indices: Uint32Array,
    vertex_positions: Float32Array,
    vertex_positions_stride: number, // in FLOAT ELEMENTS, not bytes
    target_index_count: number,
    target_error: number,
    flags?: SimplifierFlags[],
  ): [Uint32Array, number]; // [indices, resultError]
  // ...simplifyWithAttributes, simplifyWithUpdate, simplifySloppy,
  // compactMesh, generatePositionRemap, getScale, simplifyPoints,
  // simplifyPrune also exist on this object, but are NEVER called by
  // this admission -- see below.
};
```

RSP-6C's own governing scope explicitly restricts this admission to the
**stable baseline** surface:

1. `await MeshoptSimplifier.ready` (the WASM module's own async init)
2. `.supported === true` checked before any call (`ensureMeshoptimizerSimplifierReady()`
   in `meshoptimizer-simplifier.ts` returns this as an explicit outcome
   field rather than assuming it — an `.supported === false` environment
   is reported honestly, not silently worked around)
3. `.simplify(indices, positions, 3, targetIndexCount, targetError)` —
   always called with `vertex_positions_stride = 3` (float elements,
   confirmed against the vendor's own `meshopt_simplifier.test.js` test
   fixtures, which always use stride 3 for tightly-packed xyz position
   data), and **no** `flags` argument (no `LockBorder` or other
   experimental flag)

**Never called, by explicit RSP-6C scope prohibition:**
`simplifySloppy`, `simplifyWithUpdate`, `simplifyWithAttributes`,
`compactMesh`, `generatePositionRemap`, `getScale`, `simplifyPoints`,
`simplifyPrune`, and no experimental `SimplifierFlags` value of any kind.
`packages/geometry/src/static-candidate.test.ts`'s own static
source-inspection test (test "L") proves this by grepping
`meshoptimizer-simplifier.ts`'s literal source text for every forbidden
method-call pattern and every forbidden import path, and asserting none
appear — carefully written to avoid a false negative against the file's
own doc-comment prose that legitimately *names* these methods while
explaining why they are not called.

If the baseline `.simplify()` call cannot reach a requested target
triangle count (e.g. topology/error-bound constraints prevent it), this
admission reports the **actual** achieved result honestly
(`targetReached: false`, with the real achieved triangle count) — it
never loops, retries with a looser target, or silently falls back to a
different (e.g. sloppy) algorithm to force the requested number. See
`static-candidate.ts`'s own GENERATED/NO_REDUCTION disposition logic and
`static-candidate.test.ts`'s empirically-verified fixture results (a
target of 60 triangles on a 200-triangle undulating grid achieves 65, not
60 — reported as `targetReached: false` with the true achieved count, not
silently rounded up to a false "success").

---

## 3. Embedded WASM finding — full evidence chain

**Finding: `meshoptimizer` ships a WebAssembly binary, embedded directly
inside `meshopt_simplifier.js` as a packed byte array, rather than as a
separate `.wasm` file.** A search for `*.wasm` files inside the package
tree returns **zero** results — this is a materially different, and
easy-to-miss, binary-shipping shape than every other native/WASM entry
previously recorded in `third-party/NATIVE_WASM_INVENTORY.md` (all of
which are either native `.node` bindings or standalone `.wasm` files, per
`@babylonjs/core`'s own six separate asset files in that file's entry 5).
RSP-6C's own governing instruction was explicit that "no `.wasm` file
found" must never be silently read as "no WASM" — this finding is exactly
why: the correct, honest conclusion here is EMBEDDED WASM, not "no
WASM," and it is recorded as such in `third-party/NATIVE_WASM_INVENTORY.md`
entry 6.

Evidence gathered and independently re-verified on 2026-09-24:

- `meshopt_simplifier.js` contains the literal string `WebAssembly.instantiate`,
  confirming the module instantiates a WASM binary at load time rather
  than running pure JS.
- The same file contains the literal string `clang version 22.1.0-wasi-sdk`,
  confirming the embedded binary was built with a WASI-SDK Clang
  toolchain (not, for example, Emscripten).
- `meshopt_simplifier.js` file size: **55,177 bytes**.
- `meshopt_simplifier.js` SHA-256: `c77634874ca565e1445bbb140c1a626ae8f4c71d7fa69e332806955fb1337824`.
- Package tarball (`meshoptimizer-1.2.0.tgz`) SHA-256: `33cbc8461420e2e8fac055be41d19e7a8c2e0322527690e3165e327758e86187`.
- Package tarball SHA-1 (npm's own `shasum` field): `3dcbf6a0f78a721adbb5869818c31518a89fd2df`.
- Package tarball SHA-512 (npm's own SRI `integrity` field): `sha512-davRZeIJbxJrE24cwQle7ZDsxjdk/OphNOV83oX+efQinyoHY9Jcyz3MHbaoG0qySZajldGztNZ1RN/T19PZsg==`.

All five hash/size values above were independently recomputed against a
**freshly re-downloaded tarball** from `https://registry.npmjs.org/meshoptimizer/-/meshoptimizer-1.2.0.tgz`
on 2026-09-24 (not merely recalled from earlier in this session), using:

```
curl -sL -o meshoptimizer-1.2.0-fresh.tgz \
  https://registry.npmjs.org/meshoptimizer/-/meshoptimizer-1.2.0.tgz
sha256sum meshoptimizer-1.2.0-fresh.tgz
sha1sum   meshoptimizer-1.2.0-fresh.tgz
node -e "const c=require('crypto'),f=require('fs');
  console.log('sha512-'+c.createHash('sha512')
    .update(f.readFileSync('meshoptimizer-1.2.0-fresh.tgz')).digest('base64'))"
```

Every value matched exactly, both against each other (sha256/sha1/sha512
of the same fresh download are mutually consistent) and against the live
`https://registry.npmjs.org/meshoptimizer/1.2.0` registry metadata's own
`dist.shasum` and `dist.integrity` fields, fetched separately in the same
session. This is real, independently-reproducible evidence, not a value
copied from memory without re-checking.

---

## 4. Zero-dependency confirmation

`meshoptimizer@1.2.0`'s `package.json` has no `dependencies` key at all —
confirmed both by direct inspection of the re-downloaded tarball's own
manifest and by the live npm registry API's own `dependencies` field
(`null`) on 2026-09-24. No transitive dependency tree exists to review.

---

## 5. Canonical installation status — read this before treating this admission as complete

**Canonical Windows installation has now been physically completed
(2026-09-24).** A real `pnpm install --lockfile-only` and a real `pnpm
install --frozen-lockfile` were both run on the repository's canonical
Windows validation toolchain — Node v24.21.0, pnpm 12.3.4 — and both
**PASSED**. `meshoptimizer@1.2.0` (license MIT) is now physically
present in the resolved dependency tree and `node_modules`, and
`pnpm-lock.yaml` now genuinely resolves it (`specifier: 1.2.0`, `version:
1.2.0`; registry integrity
`sha512-davRZeIJbxJrE24cwQle7ZDsxjdk/OphNOV83oX+efQinyoHY9Jcyz3MHbaoG0qySZajldGztNZ1RN/T19PZsg==`).
The resolved `meshopt_simplifier.js` was independently re-verified
against this real, physical installation: containing-JS SHA-256
`c77634874ca565e1445bbb140c1a626ae8f4c71d7fa69e332806955fb1337824`
(byte length 55177), decoded embedded-WASM byte length 31519, decoded
WASM SHA-256
`0c1c462dc0bcd02bfea0e45cf8f76d56875c584ed4dcc8e5296a44972400f7cd`, WASM
magic/version header `0061736d01000000` — **PASS**. Every one of these
values is byte-for-byte identical to the pre-install sandbox evidence
already recorded in §3 below, confirming that evidence was accurate.
`pnpm-lock.yaml`'s resolved-content change is reflected in
`third-party/dependency-baseline.json`'s recorded lockfile digest, which
this reconciliation updated to the real, current, normalized SHA-256
`e57aee77274a84372b617556d239d3b563dc3be0b0a35d0ca08346a380aeb5f2`, and
`pnpm run verify:dependency-baseline`, rerun against the reconciled
baseline, now **PASSES** (see "Canonical governance gates, current
state" below).

**Historical context — how this admission's evidence was originally
gathered, before the canonical install above (retained for provenance;
no longer the operative state):** at the time this document was first
written, the working environment this RSP-6C implementation pass ran in
was not the canonical Windows validation environment RSP-0 through
RSP-6B were each independently reviewed and validated against. Rather
than either (a) silently fabricating installation evidence, or (b)
running an uncontrolled `pnpm install` directly against this
repository's real `package.json`/`pnpm-lock.yaml` from a non-canonical
environment — which risked resolving platform-specific optional
dependencies differently than the canonical win32-x64 toolchain would,
corrupting the lockfile in a way that would then need to be reverted and
redone on Windows anyway — that earlier pass instead gathered real,
independently-reproducible evidence by:

1. Re-fetching `meshoptimizer@1.2.0`'s own metadata directly from
   `https://registry.npmjs.org` (§1, §4).
2. Downloading the real, unmodified package tarball from that same
   registry and independently recomputing its sha256/sha1/sha512 (§3),
   matching the registry's own recorded values exactly.
3. Extracting that verified tarball to an **out-of-repository,
   session-scratch vendor directory** (`$HOME/rsp6a-validation/vendor/meshoptimizer-1.2.0/`)
   — never committed to this repository, never referenced by any
   repository file, and never copied into `node_modules`,
   `package.json`, `pnpm-lock.yaml`, or `third-party/dependency-baseline.json`
   by anything other than this document's own evidence text.
4. Using a **non-canonical Node.js module-resolution hook**
   (`resolve-hook.mjs`, itself a session-scratch tool, not a repository
   file) that redirects the bare `meshoptimizer`/`meshoptimizer/*`
   specifier to that vendor directory **only** when explicitly invoked
   via `node --import resolve-hook.mjs`, confirmed to work correctly
   across `node:worker_threads` boundaries — used exclusively to run
   that pass's own new tests against the real `MeshoptSimplifier` API
   (real WASM execution, real `simplify()` calls, real
   `node:worker_threads` Worker runs), never to run this repository's
   canonical `pnpm run test`/`pnpm run build`/`pnpm run typecheck`
   scripts.

**Canonical governance gates, current state:**

- `pnpm install --frozen-lockfile`: **PASS** on the canonical Windows
  toolchain (Node v24.21.0, pnpm 12.3.4), confirmed above. Historically,
  before this reconciliation, this would have failed, because the
  lockfile did not yet resolve `meshoptimizer` — that was the expected,
  correct failure mode at the time, not a defect this document hid.
- `pnpm run verify:dependency-baseline`: **PASS**, rerun against the
  reconciled `third-party/dependency-baseline.json` (only the
  pre-existing, non-blocking `OTHER_PLATFORM_NATIVE_VARIANT_OBSERVED`
  warning remains — unrelated to `meshoptimizer`, present before this
  admission, and must not be treated as a blocker). Historically, this
  gate went through two distinct, both-expected `FAIL` states before
  reaching this `PASS`: (1) before the canonical install, an earlier
  version of this document incorrectly claimed this validator "would
  not, by itself, catch a manifest/lockfile drift of exactly this
  shape" — that claim was corrected in a later pass (it does catch such
  drift, via `FAIL [NATIVE_COMPONENT_DRIFT]`, once meshoptimizer is
  recorded in the native-component baseline but genuinely absent from
  `pnpm-lock.yaml`); (2) after the canonical install completed but
  before this reconciliation updated the recorded lockfile digest, the
  gate correctly reported `FAIL [LOCKFILE_DIGEST_MISMATCH]`, because the
  resolved lockfile had genuinely changed (an expected consequence of
  the install completing) while the recorded baseline digest had not yet
  been updated to match. Both of those now-historical `FAIL` states are
  superseded by this reconciliation's real, current `PASS`.
- `tools/governance/verify-dependency-baseline.ts` also required one
  small, necessary, non-scope-creep addition, made when this admission
  was first written: `packages/geometry/package.json` did not previously
  appear in that tool's hardcoded `manifestTargets` list at all (it had
  zero third-party dependencies before RSP-6C, the same "existed but
  nothing to check yet" situation §7 of
  `RSP-5_GLTF_INTAKE_DEPENDENCY_ADMISSION.md` already documented for
  `translation-core`/`processing-ir`). That addition is unchanged by this
  reconciliation.

**Review status recorded accordingly:** `third-party/dependency-baseline.json`'s
`nativeComponents` entry for this component
(`meshoptimizer-embedded-simplifier-wasm`) is now recorded as
`"accepted"`, promoted from `"flagged"` by this reconciliation, because
the exact physical evidence this repository's own established convention
requires for `"accepted"` — a component physically confirmed present in
a real installed `node_modules` tree, on the canonical Windows toolchain
— now exists, as recorded above.
---

## 6. Real test execution against this evidence (sandbox-only, honestly labeled)

Despite the canonical-installation gap in §5, this admission is backed by
**real, non-mocked test execution** against the actual verified
`meshoptimizer` binary — not merely static/paper review:

- `packages/geometry/src/static-candidate.test.ts` (12 tests): real
  `simplify()` calls against real fixture geometry (an undulating
  121-vertex/200-triangle grid; a 4-vertex/4-triangle pyramid), with
  every expected triangle-count result independently verified via a
  standalone scratch script *before* being hardcoded into test
  assertions, then re-confirmed by the actual test run. Includes the
  static source-inspection test (§2) proving no forbidden API/import is
  used.
- `packages/intake/src/geometry-candidate-adapter.test.ts` (2 tests): the
  full RSP-6B→RSP-6C pipeline against a real, independently-verified
  closed-manifold UV-sphere fixture (130 vertices/256 triangles, verified
  via an edge-manifold check and a divergence-theorem signed-volume
  check), through a real glTF-Transform `Document`/GLB round-trip.
- `packages/intake/src/geometry-candidate-job.test.ts` (10 tests): the
  full real job/worker dispatch path, including real
  `node:worker_threads` Worker execution — proving the vendor WASM binary
  loads and runs correctly across a genuine worker-thread boundary, not
  merely on the main thread.

All of the above ran against the vendor copy described in §5 via the
non-canonical resolve-hook described there — real WASM execution, real
computed results, zero fabricated or hand-typed expected values — but
**not** through this repository's own canonical `node --test` invocation
of these files (which requires `meshoptimizer` to actually resolve from
`node_modules`, which it cannot until the canonical install in §5 has
happened). See the implementation report for the exact pass/fail counts
and commands.

---

## 7. Governance-tooling integration performed by this admission

- `third-party/dependency-baseline.json`: added a `packages/geometry/package.json`
  manifest entry (recording all four of that package's direct
  dependencies — three pre-existing internal `@retrostage-prep/*`
  workspace links that had never been recorded because this manifest was
  never previously covered, plus the new `meshoptimizer` entry) and one
  `nativeComponents` entry (`meshoptimizer-embedded-simplifier-wasm`,
  `reviewStatus: "accepted"` (promoted from `"flagged"` by the later
  canonical Windows admission reconciliation — see §5).
- `third-party/THIRD_PARTY_NOTICES.md`: added §9, "RSP-6C
  static-geometry-candidate dependency," mirroring the structure of §7/§8's
  existing RSP-5 sections; renumbered the closing "What this file does
  not cover" section from §9 to §10 accordingly.
- `third-party/NATIVE_WASM_INVENTORY.md`: added entry 6 using this file's
  own established entry template, and updated the file's own opening
  summary paragraph (previously "four of five entries are native, one is
  WASM," now accounting for the sixth entry and its unique
  not-yet-physically-installed status).
- `tools/governance/verify-dependency-baseline.ts`: added
  `packages/geometry/package.json` to the hardcoded `manifestTargets`
  list (§5) — the one necessary, narrowly-scoped governance-tooling
  change this admission required; no other logic in that file was
  touched.

---

## 8. Dependency-scope boundary: `meshoptimizer` (library) vs. `EXT_meshopt_compression` (glTF extension) — explicitly NOT the same admission

The upstream `meshoptimizer` project is also the reference implementation
behind the glTF extension `EXT_meshopt_compression` (compressed mesh
**attribute data**, decoded from inside a source `.glb`/`.gltf` file).
**This admission does not touch that extension in any way.** The two are
independent axes:

- `meshoptimizer` (this admission) is a **build-time algorithm library**
  `packages/geometry` links against to **generate** a simplified index
  buffer from an already-trusted, already-prepared, in-memory vertex
  domain. It never reads or decodes anything from an untrusted source
  file.
- `EXT_meshopt_compression` is a **source-file content decoder concern**
  — whether `packages/intake` is willing to admit and decode
  attacker-controlled compressed mesh data embedded in an uploaded
  `.glb`/`.gltf` file. RetroStage Prep has never admitted a decoder for
  this extension, before or after this admission.

`packages/intake/src/extension-gate.ts`'s `INSPECTION_SUPPORTED_EXTENSION_NAMES`
set — unmodified by this admission (confirmed: `git diff` on that file is
empty) — still does not contain `EXT_meshopt_compression`, and
`classifySourceExtensions` still classifies it `UNSUPPORTED_BLOCKING`
exactly as before. A new, dedicated regression test suite
(`packages/intake/src/extension-capability.test.ts`, the three "RSP-6C
dependency-scope regression" tests added alongside this admission) proves
this explicitly and will fail loudly if any future change ever
accidentally conflates the two. See §9 of `third-party/THIRD_PARTY_NOTICES.md`
for the same point recorded in that file.

---

## 9. Summary disposition

| Candidate | Disposition |
|---|---|
| `meshoptimizer` 1.2.0 | No red flags in package/license/dependency surface. Ships an embedded WASM binary (§3) — documented in full, not silently missed. **Physically installed on the canonical Windows toolchain and ACCEPTED** (§5) — `pnpm install --frozen-lockfile` PASSED, the exact physical package/WASM evidence was independently re-confirmed against the real installation, and `third-party/dependency-baseline.json`'s native-component entry is now recorded `"accepted"`. Real test execution against the verified binary succeeded end-to-end, including inside real `node:worker_threads` Workers (§6) — first run in the sandbox-vendor, pre-install configuration described in §5's historical context, with the same evidence values independently reproduced against the real canonical installation. `EXT_meshopt_compression` remains unadmitted and is proven so by a dedicated regression test (§8). |

This entry does not modify frozen Source 06's admission criteria and does
not claim `meshoptimizer` amends, supersedes, or reinterprets any frozen
canonical source. The machine-readable evidence for this review lives in
`third-party/dependency-baseline.json`, kept in sync with this document
and with `third-party/THIRD_PARTY_NOTICES.md` per that file's own §0
policy.
