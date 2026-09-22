# RSP-2C — Untrusted Input and Filesystem Security Foundation

Status: implementation complete (corrected by RSP-2C-CORR1), pending independent review and native validation.

## 1. Scope and goal

RSP-2C introduces a reusable, pure, Electron-free policy foundation for
classifying an untrusted **resource reference** string (as later asset-
intake code will receive one) and, given a declared safe root, deciding
whether a resolved local-filesystem candidate stays inside that root. It
introduces no actual asset intake, no archive/format parsing, no worker
pool, no cache, and no new dependency. It is explicitly a foundation slice:
the decision logic a later intake feature will call, not that feature
itself.

Implementation: `apps/desktop/src/main/untrusted-input-policy.ts`.
Tests: `apps/desktop/src/main/untrusted-input-policy.test.ts`.

**RSP-2C-CORR1** corrected two material issues found by independent
review: (1) absolute-local and `file://` references were more permissive
than the authorized default-deny policy, and (2) safe-root containment
relied on normalized string-prefix comparison rather than `node:path`
`relative()`-based semantics, which has filesystem-root and Windows
path-semantics correctness edge cases. Both are corrected in the current
implementation described below; this document reflects the
post-CORR1 state.

## 2. Threat boundary

The policy addresses one question: **given an arbitrary, attacker-
influenced string that purports to reference a local file or a URL, what
should a future intake feature be allowed to do with it, before ever
touching the filesystem or network?** It does not itself read files, parse
any asset format, or make network requests — it only classifies and, for
the one reference shape eligible for it, checks lexical containment
against a caller-supplied safe root.

## 3. Renderer/main filesystem authority rule

This slice does not change the renderer/preload security boundary
established in RSP-2A. `apps/desktop/src/main/preload.cts` remains
capability-empty (`export {};`) — no new IPC surface, no new exposed API.
`untrusted-input-policy.test.ts` includes a regression test
(`Section E regression: preload.cts remains capability-empty...`) that
reads the actual `preload.cts` source and asserts it contains no
`contextBridge.exposeInMainWorld(` call, so any future accidental
capability addition to that file fails this test immediately. The renderer
process has, and continues to have, no direct filesystem or Node
authority; only the main process can ever apply this policy.

UPDATE (RSP-5 step 6, 2026-09-20): the paragraph above described RSP-2C's
own scope only — "this slice does not change" the boundary, not a claim
that no future slice ever would. RSP-5 step 6 is the first increment
whose explicit, reviewed job is to add exactly one narrow, documented
capability: `window.retrostagePrep` (`requestImport`/`cancelImport`/
`onOutcome`), wired to the validated IPC channel
`apps/desktop/src/main/preview-ipc.ts` implements. `preload.cts` is no
longer capability-empty, and the Section E regression test was updated
alongside it (now two tests: preload.cts exposes exactly one
`contextBridge.exposeInMainWorld("retrostagePrep", ...)` call, and never
exposes the raw `ipcRenderer` object itself) rather than deleted, so it
continues to fail immediately on any *unreviewed widening* of the
renderer's capability surface — this record is left in place, corrected
rather than rewritten, per this repo's established convention for stale
prior-increment claims (see e.g. `packages/intake/package.json`'s own
baseline entry in `third-party/dependency-baseline.json`). The renderer
process still has no direct filesystem or Node authority, and every
renderer-originated message still passes through
`preview-ipc.ts`'s own `isRendererHeavyJobMessage` validation on the main
process side; only the main process can ever apply this policy.

## 4. Resource-reference default policy (AUTHORIZED DEFAULT-DENY, per RSP-2C-CORR1)

`classifyResourceReference(reference: string): ResourceAccessDecision`
assigns exactly one of five kinds. **Relative local references are the
only reference shape eligible for automatic safe-root `"allow"` in this
foundation.** Every other kind is `"block"`, unconditionally, regardless
of what it would resolve to:

| Kind | Example | Disposition | Notes |
| --- | --- | --- | --- |
| `relative-local` | `textures/albedo.png` | `review-required` (or `block` if it contains a literal `".."` segment) | The **only** kind `evaluateResourceReference` can ever upgrade to `"allow"`, and only after it composes with a declared safe root and passes a lexical containment check. |
| `absolute-local` | `C:\Windows\System32`, `C:/Windows/System32`, `/etc/passwd`, `\\server\share\file.txt`, `//server/share/file.txt` | `block`, always | **Blocked by default**, whatever it would resolve to — including a path that would lexically land inside an eventual safe root. Windows drive-letter (backslash and forward-slash forms), POSIX, and UNC/network-style forms are all recognized via `node:path`'s explicit `win32`/`posix` `isAbsolute()`, independent of the host OS. There is no capability in this slice that admits an absolute local reference. |
| `file-url` | `file:///C:/app/dist/index.html`, `file://server/share/file.txt` | `block`, always | **Blocked by default**, including a `file://` URL whose pathname would resolve inside an eventual safe root. No file-URL capability is authorized in this foundation. |
| `network-url` | `http://…`, `https://…` | `block`, always | See §5. |
| `invalid` | `""`, `javascript:alert(1)`, `ftp://…`, `C:foo` | `block`, always | Covers empty/whitespace input, unsupported URL schemes, and any other ambiguous construct. |

**No external-location or file-URL capability exists yet.** A future,
explicitly authorized task may introduce a controlled external-location or
file-URL capability if the product needs one; this foundation does not
pre-empt or imply that decision.

Severity convention applied to every `Diagnostic` produced: disposition
`"allow"` → `"info"`; `"review-required"` → `"warning"`; `"block"` →
`"error"`.

## 5. Network default deny

Every `http://`/`https://` reference is classified `network-url` with
disposition `"block"`, unconditionally — there is no allow-list, no
exception, and no path in this module that admits a network resource
reference. Any other URL scheme (`ftp:`, `ws:`, etc.) is treated as
`invalid`/`block` rather than silently coerced into `network-url`.

## 6. Lexical vs. physical (realpath) filesystem boundary

Every containment decision in this module (`checkPathBoundary`,
`evaluateResourceReference`) is a **lexical** comparison of resolved path
strings only (`node:path`'s `win32`/`posix` `resolve()`/`relative()`). It
never touches the real filesystem, never follows a symlink, and never
calls `realpath`. A symlink physically inside a declared safe root that
points outside it would still lexically resolve as "contained" here.
**Lexical containment does not prove physical/symlink containment.**

This is intentional and explicitly scoped: RSP-2C is a foundation-only
slice. A **physical/realpath helper is deliberately NOT implemented in
this slice.** **Realpath validation remains required at a later, actual
I/O boundary** — a later task that performs actual file I/O against an
untrusted reference must add an explicit physical containment check —
comparing the real, symlink-resolved filesystem location, not just the
lexical string — before that I/O happens. This distinction is documented
directly in `untrusted-input-policy.ts`'s module-level comment as well.

Because `file://` references are blocked by default (§4), this slice does
not need to (and does not) resolve a `file://` URL's pathname to a real
filesystem path at all in this version.

## 7. Safe-failure semantics

No function in this module throws for ordinary hostile or malformed
input — every code path returns a decision object. This is verified by
tests covering empty/whitespace input, malformed percent-encoding (both in
a URL and in a plain relative reference), and a scheme-prefixed string
that fails `new URL()` parsing (`"http://"`, empty host). Nothing in this
module silently sanitizes, decodes, or rewrites a reference; every
transformation applied (URL parsing, path resolution) is used only to
reach a classification decision, never returned as a "cleaned" value in
place of the original reference. `classifyResourceReference` and
`evaluateResourceReference` never silently downgrade an absolute or
`file://` reference into a relative one, and never sanitize a denied
reference into an admitted one.

## 8. Safe-root containment design (RSP-2C-CORR1: `path.relative()`-based)

`checkPathBoundary(root, candidate, flavor)` requires both `root` and
`candidate` to already be absolute in the given `flavor` (`"win32"` or
`"posix"`) — chosen explicitly by the caller, independent of the host OS
actually running the code — so that `flavor`'s single-argument `resolve()`
never falls back to `process.cwd()`.

Containment is decided via `flavor`'s own `relative()` between the
resolved root and the resolved candidate — **not** via normalized
string-prefix comparison. `candidate` is contained in `root` exactly when:

- the resolved paths are identical (`relative === ""`), **or**
- `relative` is not the literal string `".."`, does not begin with
  `".." + separator`, **and** is not itself absolute under `flavor`.

The third condition (`!flavorPath.isAbsolute(relative)`) specifically
guards a Windows cross-drive edge case: `path.win32.relative()` between
two different drives (e.g. `C:\safe\app` vs. `D:\safe\app`) returns the
absolute target path, since there is no relative path between drives —
that must never be misread as "not a traversal, therefore safe".

This algorithm was verified empirically (before implementation) against:
a normal child of a POSIX and of a win32 root; a sibling directory that
merely shares the root's name as a string prefix (`/safe/Project` vs.
`/safe/Project-Evil`) — correctly rejected via the `".." + separator`
check, not a bare `startsWith`; a `".."` chain that lexically escapes the
root; a candidate exactly one level above the root (`relative === ".."`
with no trailing separator — handled by its own explicit check); the
POSIX filesystem root `"/"` and the Windows filesystem root `"C:\"`, each
containing a direct child correctly; and a Windows drive-letter/segment
casing difference (`C:\Assets\Project` vs. `c:\assets\project\...`) —
`node:path`'s `win32` flavor compares paths case-insensitively for
`relative()`, matching real Windows filesystem semantics, so this is
still correctly recognized as contained.

## 9. Architecture deviation — contracts placement (authorized in RSP-2C, unchanged by CORR1)

The original design intent was to define the new decision types in
`packages/contracts/src/untrusted-input.ts` and have
`apps/desktop/src/main/untrusted-input-policy.ts` import and reuse them.
Before writing any RSP-2C code, this was found to be blocked:
`apps/desktop/package.json` declares no dependency on
`@retrostage-prep/contracts`, no file under `apps/desktop/src` imports it,
and `pnpm-lock.yaml`'s `importers` block for `apps/desktop` has no such
entry. Adding that dependency — even as an internal workspace link, even
for a type-only import — requires pnpm to link the package into
`apps/desktop`'s `node_modules`, which changes `pnpm-lock.yaml`, directly
conflicting with RSP-2C's zero-new-dependency / unchanged-lockfile
requirement.

This was raised to the repository owner as a genuine architecture/
constraint conflict rather than silently resolved. The owner authorized
proceeding with **self-contained, locally-defined types** in
`untrusted-input-policy.ts` instead — mirroring the existing RSP-2A
precedent (`security-policy.ts` also defines all of its own decision types
locally). `packages/contracts/src/untrusted-input.ts`,
`packages/contracts/src/index.ts`, and
`packages/contracts/src/index.test.ts` were **not** created or modified.
`packages/contracts` remains unchanged. RSP-2C-CORR1 did not reopen or
change this decision.

## 10. What is physically implemented

- `apps/desktop/src/main/untrusted-input-policy.ts` — `classifyResourceReference`, `checkPathBoundary`, `evaluateResourceReference`, and their supporting local types.
- `apps/desktop/src/main/untrusted-input-policy.test.ts` — the full test matrix described above (including the RSP-2C-CORR1 default-deny, containment-algorithm, filesystem-root, and Windows-casing regressions), plus the Section E preload regression test.
- `docs/security/RSP-2C_UNTRUSTED_INPUT_FILESYSTEM_BASELINE.md` (this document).
- Root `package.json`'s `test` script extended to include the new test file.

## 11. What is explicitly NOT implemented (non-goals honored)

No asset intake pipeline; no glTF/GLB or any 3D-format parsing; no archive
extraction; no worker pool; no cache; no CSP change; no `packages/intake`
or other new package; no physical/realpath containment helper (§6); no
`file://` URL-to-path resolution (unnecessary, since `file://` is blocked
by default — §4/§6); no external-location or file-URL capability of any
kind (§4); no new runtime dependency of any kind (`file-type`,
glTF-Transform, the Khronos validator, Babylon.js, Zod, fflate, Piscina,
and any other candidate remain absent); `pnpm-lock.yaml` is expected
unchanged — see §12 for the native verification pending on this point.

## 12. Tests and validation

Non-authoritative pre-verification (via `node --experimental-strip-types
--test`, run in a Linux sandbox that lacks `pnpm` and the project's pinned
Node/TypeScript/ESLint toolchain — this is a sanity check only, not the
authoritative result):

- `apps/desktop/src/main/untrusted-input-policy.test.ts`: 51/51 tests pass (post-CORR1).

The authoritative validation — `pnpm run validate` (which chains
`verify:frozen`, `verify:dependency-baseline`, `typecheck`, `lint`,
`test`, `build`), plus `git status --short`, `git diff --check`, `git diff
--stat`, and `git diff -- package.json pnpm-lock.yaml` — must still be run
natively and is expected to show: full pass across all six `validate`
steps; `pnpm-lock.yaml` unchanged (zero diff); `package.json` changed only
in its `test` script's file list; no other dependency-baseline or
frozen-source findings.

## 13. Known limitations

- The `AMBIGUOUS_COLON_REFERENCE` rule rejects any relative reference
  containing a colon outside a recognized `scheme://` prefix or an
  absolute drive-letter path — this is deliberately conservative and will
  also reject a legitimate POSIX filename that happens to contain a colon
  (rare, and NTFS itself reserves `:` for alternate data streams).
- Traversal detection is a literal, per-segment `".."` check; it does not
  attempt to normalize Unicode homoglyphs or other lookalike traversal
  tokens.
- `checkPathBoundary`/`evaluateResourceReference` are lexical only — see
  §6 for the explicit, intentional exclusion of physical/realpath
  containment. **This foundation does not imply future external-file
  support is already admitted** — any future capability to allow an
  absolute local reference or a `file://` reference requires a separate,
  explicitly authorized task.
- `file://` and absolute-local references are blocked outright rather than
  evaluated for containment; this is by design (§4), not an omission.
