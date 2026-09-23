# RSP-6-7-ALIGNMENT — Mechanical Validation

Candidate: `RSP-SOURCES-V10-RSP6-7-ALIGNMENT-CANDIDATE`  
Performed: 2026-09-23

---

## 1. Repository-truth checks (pre-authoring, §0 of the governing task prompt)

| Check | Expected | Actual | Result |
|---|---|---|---|
| Branch | `main` | `main` | PASS |
| HEAD | `1c10176da18de33f4bf485e0696ddcec5ab0f83e` | `1c10176da18de33f4bf485e0696ddcec5ab0f83e` | PASS |
| `origin/main` | same as HEAD | same as HEAD | PASS |
| RSP-5 status | `CLOSED / PASS / PUSHED` | `CLOSED / PASS / PUSHED` (per `PROJECT-STATE.md`) | PASS |
| Current canonical source set | `RSP-SOURCES-V9-FREEZE1` | `RSP-SOURCES-V9-FREEZE1` | PASS |
| V9 digest | `30529dfe364e85afe233757a2be546094be94558d87e4278aaf92df1bdc7fc63` | same (independently recomputed — see §2) | PASS |
| `current_implementation_task` | expected `none` | `none` | PASS |
| `material_blockers` | expected `[]` | `[]` | PASS |

No material blocker or canonical contradiction found. Proceeded to source-alignment authoring.

## 2. Frozen-source integrity — production verifier, run directly

`pnpm` and the pinned Node 24.21.x toolchain were not available in this
device shell (network-restricted; `corepack enable` failed fetching the
pinned pnpm binary — proxy returned 403). `pnpm run verify:frozen` itself
could therefore not be invoked by that exact command. Instead, the *same*
underlying script, `tools/governance/verify-frozen-sources.ts` (the file
`verify:frozen` runs), was executed directly:

```text
$ node --experimental-strip-types tools/governance/verify-frozen-sources.ts
--- predecessor V8 (RSP-SOURCES-V8-FREEZE1, immutable) ---
...
aggregate digest: 860fb22101d5a88f6203e91aa128558fb30ede331c949f53e05a009f36bc0bf9
expected digest:  860fb22101d5a88f6203e91aa128558fb30ede331c949f53e05a009f36bc0bf9
PASS: predecessor V8 (RSP-SOURCES-V8-FREEZE1, immutable) digest matches.
--- final frozen V9 payload (RSP-SOURCES-V9-FREEZE1) ---
...
aggregate digest: 30529dfe364e85afe233757a2be546094be94558d87e4278aaf92df1bdc7fc63
expected digest:  30529dfe364e85afe233757a2be546094be94558d87e4278aaf92df1bdc7fc63
PASS: final frozen V9 payload (RSP-SOURCES-V9-FREEZE1) digest matches.
$ echo EXIT=$?
EXIT=0
```

Both checks PASS, exit code 0. This confirms `governance/frozen/rsp-0-v8-freeze1/**`
and `governance/frozen/rsp-1-v9-freeze1/**` are byte-identical to their
recorded digests — **neither was modified while building this candidate**.
This is expected: `verify-frozen-sources.ts`'s `main()` only ever reads
`governance/frozen/**`; it never reads `governance/candidates/**`, so this
result is unaffected by this candidate's existence one way or the other —
it demonstrates the frozen sources are untouched, not that the candidate is
valid (that evidence is in §3-§5 below).

## 3. This candidate's own digest (using the verifier's exact algorithm)

`computeVerification()`'s algorithm was re-implemented in a standalone
script (`/tmp/compute-v10-digest.mjs`, not committed to the repository) and
run against `governance/candidates/source-set-v10-rsp6-7-alignment-candidate/`:

```text
canonical count:  20
aggregate digest: 8fe256fc4232d5cb62fac7c3bea8b5ef71da5e4a655bd6de6d46b350fd987681
```

Cross-check: the same script run against `governance/frozen/rsp-1-v9-freeze1/`
independently reproduced `30529dfe364e85afe233757a2be546094be94558d87e4278aaf92df1bdc7fc63`
— identical to §2's result from the actual production script — confirming
the standalone script's algorithm is a correct match.

## 4. Byte-identity of the 12 unchanged sources

`diff` between the per-file digest listing of
`governance/frozen/rsp-1-v9-freeze1/` and
`governance/candidates/source-set-v10-rsp6-7-alignment-candidate/` shows
differences on **exactly** 8 lines (01, 02, 05, 08, 09, 11, 15, 18) plus the
aggregate-digest line. The other 12 sources (00, 03, 04, 06, 07, 10, 12, 13,
14, 16, 17, 19) show **zero** diff — confirmed byte-identical.

## 5. File count and structure

- 20 numbered canonical sources present, matching `/^\d{2}_RSP_.*\.md$/`,
  none missing, none extra — PASS.
- `README.md`, `SOURCE-SET-IDENTITY.md`, `SOURCE-MANIFEST.tsv`,
  `RSP_CANONICAL_SOURCES_MASTER_BUNDLE.md`,
  `RSP-6-7-ALIGNMENT-CHANGELOG.md`,
  `RSP-6-7-ALIGNMENT-MECHANICAL-VALIDATION.md` (this file) all present.
- Full V9-FREEZE1 predecessor history (`RSP-0-*`/`RSP-1E-*`/`RSP-1-*`
  changelog/validation/closure files, historical continuity) carried forward
  unchanged from the initial `cp -r` of `governance/frozen/rsp-1-v9-freeze1/`.
- `RSP_CANONICAL_SOURCES_MASTER_BUNDLE.md` mechanically regenerated last
  (before this file and `SOURCE-MANIFEST.tsv`) by concatenating all 20
  current candidate sources in filename order with the established
  `<!-- BEGIN SOURCE: … -->` separator format; line count 12,241, built from
  exactly 20 files.

## 6. Git-state checks

```text
$ git diff --check
(no output — exit 0, no whitespace/conflict-marker errors)

$ git status --short -- governance/
?? governance/candidates/
```

This candidate's only footprint under `governance/` is the new, untracked
`governance/candidates/source-set-v10-rsp6-7-alignment-candidate/`
directory — consistent with `governance/candidates/` being entirely
untracked by design (candidates are filesystem artifacts, not git-tracked,
until promoted). No file under `governance/frozen/**` shows as modified.

**Non-blocking observation:** `git status`/`git diff` in this device shell
emit a one-line warning, `unable to unlink '.git/index.lock': Operation not
permitted`, on every invocation. The lock file predates this task (owned by
this session's own user, timestamped before this candidate's authoring
began) and every git command still completes successfully with a clean exit
code despite the warning — it does not block or corrupt any check performed
here. It was not created by this task (no write/commit git command was run)
and is reported as a non-blocking finding in the final alignment report
rather than remediated, since removing repository-internal git state is
outside this source-alignment task's scope and this device shell lacks
delete permission in the connected folder in any case.

**Non-blocking observation:** the repository working tree carries roughly
60 pre-existing untracked files/directories at its root (review packages,
PowerShell scripts, screenshot/smoke-test scratch, a `Sources_Alignment/`
folder, etc.), unrelated to this task and present before it began. This
candidate did not add, remove, or touch any of them.

## 7. `pnpm run validate` — not run

Per the governing task prompt §22 ("run `pnpm run validate` only if it
doesn't mutate the repo and is expected for governance-only changes"), the
full build/test/lint validate chain was **not** run. This candidate is a
governance-only (source-document) change with no code, and the pinned
toolchain was unavailable in this device shell regardless (§2). §2's direct
execution of the actual frozen-source verifier is the relevant subset of
that chain for a governance-only change, and it PASSed.

## 8. Overall result (pre-CORR1 — historical; see §9 for current)

```text
FROZEN V8: PASS (unaffected)
FROZEN V9: PASS (unaffected)
CANDIDATE DIGEST: COMPUTED — 8fe256fc4232d5cb62fac7c3bea8b5ef71da5e4a655bd6de6d46b350fd987681 (SUPERSEDED BY CORR1 — see §9)
CANDIDATE STRUCTURE: PASS (20/20 sources, all supporting artifacts present)
UNCHANGED-SOURCE BYTE-IDENTITY: PASS (12/12)
GIT DIFF --CHECK: PASS
GIT STATE SCOPE: PASS (governance/candidates/ only; no frozen/** touched)
```

This §8 result reflects the state of the candidate as originally authored,
before CORR1. It is retained for audit-trail continuity. The current
validation result, after CORR1's 4 corrections, is §9 below.

---

## 9. CORR1 Validation (2026-09-23)

Independent review of the pre-CORR1 candidate (digest
`8fe256fc4232d5cb62fac7c3bea8b5ef71da5e4a655bd6de6d46b350fd987681`) returned
exactly 4 findings (Sources 01, 02, 08, 15 — see
`RSP-6-7-ALIGNMENT-CHANGELOG.md` §CORR1). This section records the
validation performed after applying those 4 corrections.

### 9.1 Entry-state re-verification (§0 of the CORR1 task prompt)

| Check | Expected | Actual | Result |
|---|---|---|---|
| Branch | `main` | `main` | PASS |
| HEAD | `1c10176da18de33f4bf485e0696ddcec5ab0f83e` | `1c10176da18de33f4bf485e0696ddcec5ab0f83e` | PASS |
| `origin/main` | same as HEAD | same as HEAD | PASS |
| Frozen V8/V9 untouched | both unmodified | both unmodified (re-verified, see 9.2) | PASS |
| Candidate pre-CORR1 content | matches reviewed candidate | matched (12 already-produced files confirmed byte-identical to device copies before editing began) | PASS |
| RSP-6/RSP-7 implementation started | none | none | PASS |

No unexpected divergence, frozen-source corruption, or new canonical
contradiction was found. Proceeded to the 4 corrections.

(One transient concern was investigated and resolved during this pass:
`00_RSP_PROJECT_CHARTER.md`'s own §24, "Motion-Set Homogeneity Invariant,"
and its closing paragraph read as strikingly similar in wording to
`19_RSP_RETROSTAGE_AESTHETIC_HANDOFF_AND_PARITY_CONTRACT.md`'s §29. Direct
inspection confirmed this is a pre-existing, correctly-headed section of
the Charter — present byte-for-byte in the immutable frozen
`governance/frozen/rsp-1-v9-freeze1/00_RSP_PROJECT_CHARTER.md` — stating the
same invariant at charter level that Source 19 restates in implementation
detail; it is not file corruption, not something CORR1's scope covers
(Source 00 is not one of the 4 CORR1 findings and was not edited), and not
a canonical contradiction requiring a stop.)

### 9.2 Frozen-source integrity — re-verified after CORR1's edits

```text
$ node --experimental-strip-types tools/governance/verify-frozen-sources.ts
--- predecessor V8 (RSP-SOURCES-V8-FREEZE1, immutable) ---
aggregate digest: 860fb22101d5a88f6203e91aa128558fb30ede331c949f53e05a009f36bc0bf9
expected digest:  860fb22101d5a88f6203e91aa128558fb30ede331c949f53e05a009f36bc0bf9
PASS: predecessor V8 (RSP-SOURCES-V8-FREEZE1, immutable) digest matches.
--- final frozen V9 payload (RSP-SOURCES-V9-FREEZE1) ---
aggregate digest: 30529dfe364e85afe233757a2be546094be94558d87e4278aaf92df1bdc7fc63
expected digest:  30529dfe364e85afe233757a2be546094be94558d87e4278aaf92df1bdc7fc63
PASS: final frozen V9 payload (RSP-SOURCES-V9-FREEZE1) digest matches.
```

As before, this script only ever reads `governance/frozen/**`; unaffected
by, and does not itself validate, this candidate — that is §9.3-§9.5 below.
`pnpm run verify:frozen` itself remains unavailable in this device shell
(pinned Node 24/pnpm toolchain not installable; network-restricted,
`corepack enable` fails with a proxy 403, unchanged from pre-CORR1) — the
above is the same underlying script (`tools/governance/verify-frozen-sources.ts`)
run directly, per the CORR1 task's explicit instruction not to fabricate a
`pnpm run verify:frozen` PASS.

### 9.3 Candidate digest recomputation (post-CORR1)

Re-ran the same standalone digest script used for the original authoring
(`/tmp/compute-v10-digest.mjs`, not committed to the repository;
re-implements `computeVerification()`'s exact algorithm) against the
corrected candidate directory:

```text
canonical count:  20
aggregate digest: ef30b4847c61413eb2d776a25708314068e2c49634501384675bdb6dd0c7afb4
```

### 9.4 Per-file digest diff — exactly Sources 01, 02, 08, 15 changed

Comparing this recomputation's 20 per-file digests against the pre-CORR1
candidate's recorded per-file digests (the §14 table this document's
history and `SOURCE-SET-IDENTITY.md` both carried before CORR1):

```text
CHANGED   (4): 01, 02, 08, 15
UNCHANGED (16): 00, 03, 04, 05, 06, 07, 09, 10, 11, 12, 13, 14, 16, 17, 18, 19
```

All 16 unchanged files' digests matched their pre-CORR1 recorded values
exactly, confirming CORR1 touched only the 4 files the task scoped it to
(§6 of the CORR1 task prompt) and that the other 16 V10 candidate sources
remain byte-identical to the reviewed pre-CORR1 candidate.

### 9.5 Master bundle and manifest re-verification

- `RSP_CANONICAL_SOURCES_MASTER_BUNDLE.md` was regenerated by concatenating
  the 20 current (post-CORR1) candidate sources in filename order with the
  established `<!-- BEGIN SOURCE: … -->` separator format. A line-diff
  against the pre-CORR1 bundle showed changes localized to exactly the
  01/02/08/15 sections (bounded by their `BEGIN SOURCE` markers), with all
  20 markers present, in original order, and every marker's line-number
  shift fully explained by the corrected sections' own line-count deltas —
  confirming no unrelated content moved or was lost. New line count: 12,267
  (was 12,241 pre-CORR1; +26 net lines from the 4 corrections, mostly the
  Source 08 header/CORR1-note expansion).
- `SOURCE-MANIFEST.tsv` was regenerated last (§7 order), after the bundle
  and `SOURCE-SET-IDENTITY.md`, and matches the final corrected files (see
  §9.6).

### 9.6 File count and structure (post-CORR1)

- 20 numbered canonical sources present, matching `/^\d{2}_RSP_.*\.md$/`,
  none missing, none extra — PASS.
- Candidate directory file count unchanged at 43 (CORR1 edited files in
  place; it did not add or remove any file).
- `README.md`, `SOURCE-SET-IDENTITY.md`, `SOURCE-MANIFEST.tsv`,
  `RSP_CANONICAL_SOURCES_MASTER_BUNDLE.md`,
  `RSP-6-7-ALIGNMENT-CHANGELOG.md`,
  `RSP-6-7-ALIGNMENT-MECHANICAL-VALIDATION.md` (this file) all present and
  regenerated/updated in the order the CORR1 task prompt specified (§7):
  sources first, then per-file digests, then aggregate digest, then master
  bundle, then `SOURCE-SET-IDENTITY.md`, then this changelog/validation
  pair, then `SOURCE-MANIFEST.tsv` last.

### 9.7 Git-state checks (post-CORR1)

```text
$ git diff --check
(no output — exit 0, no whitespace/conflict-marker errors)

$ git status --short -- governance/
?? governance/candidates/

$ git status --short -- governance/frozen/
(no output — frozen/** shows no modification)
```

Consistent with pre-CORR1: this candidate's only footprint under
`governance/` remains the untracked
`governance/candidates/source-set-v10-rsp6-7-alignment-candidate/`
directory. No commit, push, or staging of unrelated files occurred during
CORR1. The same non-blocking `.git/index.lock` unlink warning observed
during original authoring is still present on every git invocation in this
device shell and still does not block or corrupt any check; it predates
this task and is unrelated to it.

### 9.8 `pnpm run validate` — not run (unchanged from pre-CORR1)

Per §8 of the CORR1 task prompt, full strict `pnpm run validate` remains
mandatory before eventual V10 frozen promotion but was not required for
this candidate-correction pass. This is a governance-only (source-document)
change with no code; the pinned toolchain remains unavailable in this
device shell (§9.2) regardless. §9.2's direct execution of the actual
frozen-source verifier, plus §9.3-§9.7 above, is the relevant validation
for a governance-only correction pass.

### 9.9 Overall CORR1 result

```text
FROZEN V8: PASS (unaffected)
FROZEN V9: PASS (unaffected)
ENTRY-STATE (§0) RE-VERIFICATION: PASS
CANDIDATE DIGEST (POST-CORR1): COMPUTED — ef30b4847c61413eb2d776a25708314068e2c49634501384675bdb6dd0c7afb4
CANDIDATE DIGEST (PRE-CORR1, SUPERSEDED): 8fe256fc4232d5cb62fac7c3bea8b5ef71da5e4a655bd6de6d46b350fd987681
CORR1 SCOPE: PASS (exactly 01, 02, 08, 15 changed; 16/16 other sources byte-identical to pre-CORR1 candidate)
CANDIDATE STRUCTURE: PASS (20/20 sources, 43/43 candidate files, all supporting artifacts present)
MASTER BUNDLE: PASS (regenerated; matches corrected Sources 00-19; markers intact and ordered)
GIT DIFF --CHECK: PASS
GIT STATE SCOPE: PASS (governance/candidates/ only; no frozen/** touched; no commit/push)
```

---

## 10. CORR2 Validation (2026-09-23)

The CORR1-corrected candidate (digest
`ef30b4847c61413eb2d776a25708314068e2c49634501384675bdb6dd0c7afb4`) passed
substantive architectural review; that review returned 5 narrow residual
cross-reference findings, all confined to Sources 01 and 02 (see
`RSP-6-7-ALIGNMENT-CHANGELOG.md` §CORR2). This section records the
validation performed after applying those 5 corrections.

### 10.1 Entry-state re-verification

| Check | Expected | Actual | Result |
|---|---|---|---|
| Branch | `main` | `main` | PASS |
| HEAD | `1c10176da18de33f4bf485e0696ddcec5ab0f83e` | `1c10176da18de33f4bf485e0696ddcec5ab0f83e` | PASS |
| `origin/main` | same as HEAD | same as HEAD | PASS |
| Frozen V8/V9 untouched | both unmodified | both unmodified (re-verified, see 10.2) | PASS |
| Candidate pre-CORR2 digest | `ef30b4847c61413eb2d776a25708314068e2c49634501384675bdb6dd0c7afb4` | matched exactly before any CORR2 edit | PASS |
| RSP-6/RSP-7 implementation started | none | none | PASS |

No unexpected divergence, frozen-source corruption, or new canonical
contradiction was found. Proceeded to the 5 corrections.

### 10.2 Frozen-source integrity — re-verified after CORR2's edits

```text
$ node --experimental-strip-types tools/governance/verify-frozen-sources.ts
--- predecessor V8 (RSP-SOURCES-V8-FREEZE1, immutable) ---
aggregate digest: 860fb22101d5a88f6203e91aa128558fb30ede331c949f53e05a009f36bc0bf9
expected digest:  860fb22101d5a88f6203e91aa128558fb30ede331c949f53e05a009f36bc0bf9
PASS: predecessor V8 (RSP-SOURCES-V8-FREEZE1, immutable) digest matches.
--- final frozen V9 payload (RSP-SOURCES-V9-FREEZE1) ---
aggregate digest: 30529dfe364e85afe233757a2be546094be94558d87e4278aaf92df1bdc7fc63
expected digest:  30529dfe364e85afe233757a2be546094be94558d87e4278aaf92df1bdc7fc63
PASS: final frozen V9 payload (RSP-SOURCES-V9-FREEZE1) digest matches.
```

`pnpm run verify:frozen` itself remains unavailable in this device shell
(`pnpm: command not found`; pinned Node 24/pnpm toolchain not installable,
`corepack enable` still blocked by a proxy 403 — unchanged from CORR1). The
above is the same underlying script run directly, per instruction not to
fabricate a `pnpm run verify:frozen` PASS.

### 10.3 Candidate digest recomputation (post-CORR2)

Re-ran the same standalone digest script (`/tmp/compute-v10-digest.mjs`)
against the CORR2-corrected candidate directory:

```text
canonical count:  20
aggregate digest: 3599d01d9ea20a3be29ac7ac9829b1d12fa61a62f38b0a11fee046c0644678c5
```

### 10.4 Per-file digest diff — exactly Sources 01, 02 changed

Comparing this recomputation's 20 per-file digests against the CORR1
candidate's recorded per-file digests:

```text
CHANGED   (2): 01, 02
UNCHANGED (18): 00, 03, 04, 05, 06, 07, 08, 09, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19
```

All 18 unchanged files' digests matched their post-CORR1 recorded values
exactly — including 08 and 15, which CORR1 changed and CORR2 left alone —
confirming CORR2 touched only the 2 files the task scoped it to and that
the other 18 candidate sources remain byte-identical to the CORR1
candidate.

### 10.5 Master bundle and manifest re-verification

- `RSP_CANONICAL_SOURCES_MASTER_BUNDLE.md` was regenerated by concatenating
  the 20 current (post-CORR2) candidate sources in filename order with the
  established `<!-- BEGIN SOURCE: … -->` separator format. A line-diff
  against the post-CORR1 bundle showed exactly 6 single-line changes (5
  within Source 01's section, 1 within Source 02's section), with all 20
  markers present, in original order, at unchanged line positions (no
  lines were added or removed by these edits) — confirming no unrelated
  content moved or was lost. Line count unchanged at 12,267.
- `SOURCE-MANIFEST.tsv` was regenerated last (per the established order),
  after the bundle and `SOURCE-SET-IDENTITY.md`, and matches the final
  corrected files (see 10.6).

### 10.6 File count and structure (post-CORR2)

- 20 numbered canonical sources present, matching `/^\d{2}_RSP_.*\.md$/`,
  none missing, none extra — PASS.
- Candidate directory file count unchanged at 43 (CORR2 edited files in
  place; it did not add or remove any file).
- All supporting artifacts present and regenerated/updated in the
  established order: sources first, then per-file digests, then aggregate
  digest, then master bundle, then `SOURCE-SET-IDENTITY.md`, then this
  changelog/validation pair, then `SOURCE-MANIFEST.tsv` last.

### 10.7 Git-state checks (post-CORR2)

```text
$ git diff --check
(no output — exit 0, no whitespace/conflict-marker errors)

$ git status --short -- governance/
?? governance/candidates/

$ git status --short -- governance/frozen/
(no output — frozen/** shows no modification)

$ git diff --stat
(no output — no tracked file modified)
```

Consistent with CORR1: this candidate's only footprint under `governance/`
remains the untracked
`governance/candidates/source-set-v10-rsp6-7-alignment-candidate/`
directory. No commit, push, or staging of unrelated files occurred during
CORR2. HEAD remained `1c10176da18de33f4bf485e0696ddcec5ab0f83e`, equal to
`origin/main`, throughout.

### 10.8 Overall CORR2 result

```text
FROZEN V8: PASS (unaffected)
FROZEN V9: PASS (unaffected)
ENTRY-STATE RE-VERIFICATION: PASS
CANDIDATE DIGEST (POST-CORR2): COMPUTED — 3599d01d9ea20a3be29ac7ac9829b1d12fa61a62f38b0a11fee046c0644678c5
CANDIDATE DIGEST (POST-CORR1, SUPERSEDED): ef30b4847c61413eb2d776a25708314068e2c49634501384675bdb6dd0c7afb4
CORR2 SCOPE: PASS (exactly 01, 02 changed; 18/18 other sources byte-identical to CORR1 candidate)
CANDIDATE STRUCTURE: PASS (20/20 sources, 43/43 candidate files, all supporting artifacts present)
MASTER BUNDLE: PASS (regenerated; matches corrected Sources 00-19; markers intact and ordered)
GIT DIFF --CHECK: PASS
GIT STATE SCOPE: PASS (governance/candidates/ only; no frozen/** touched; no commit/push)
```
