# RSP-1 Closure — Independent Canonical Digest Verification

**Performed:** 2026-09-12
**Context:** RSP-1F — Final V9 Promotion Preparation (repository-authority
transition preparation, for RSP-1's *prepared* formal closure — gated,
NOT YET EFFECTIVE, on the full verified promotion gate; see the
RSP-1F-CORR2/CORR3/CORR4 addenda below).
**Performed by:** repository-bootstrap steward (Claude Code, `claude-sonnet-5`).
**Nature:** mechanical re-verification only. Not a substitute for the
independent source-set review that already passed on
`RSP-SOURCES-V9-RSP1-ALIGNMENT-CANDIDATE` (see
`../candidates/source-set-v9-freeze1-promotion-prep/RSP-1-FREEZE1-CLOSURE-REPORT.md`).

---

## Method

Algorithm as documented in `SOURCE-SET-IDENTITY.md` and reimplemented in
`tools/governance/verify-frozen-sources.ts`:

> SHA-256 over UTF-8 lines: `<filename>\t<SHA-256(file)>` sorted by filename

Concretely: for each canonical Source `00–19`, compute `SHA-256` of the file
bytes; form the line `<filename>\t<hex>`; sort the 20 lines by filename; join
with `\n` (LF), no trailing newline; `SHA-256` the resulting UTF-8 text.

Two directories were checked with the identical algorithm:

- `governance/frozen/rsp-0-v8-freeze1/` — immutable RSP-0 predecessor evidence.
- `governance/candidates/source-set-v9-freeze1-promotion-prep/` — the
  accepted, promotion-prepared RSP-1-closing revision
  (`RSP-SOURCES-V9-FREEZE1`), checked here via an explicit directory
  argument to `computeVerification()` for manual promotion-prep inspection
  (as RSP-1F-CORR1 permits). Production `verify:frozen` (this repository's
  `pnpm run verify:frozen` / `pnpm run validate`) does **not** check this
  path and does **not** fall back to it: it checks only
  `governance/frozen/rsp-1-v9-freeze1/` and fails clearly and explicitly
  when that directory does not exist, which is the case right now. See
  "RSP-1F-CORR1 addendum" below.

## Result

| Check | Outcome |
|---|---|
| Frozen V8 canonical Sources 00–19 present, individually readable | PASS (20 files) |
| Frozen V8 independently recomputed digest | `860fb22101d5a88f6203e91aa128558fb30ede331c949f53e05a009f36bc0bf9` |
| Matches `EXPECTED_V8_DIGEST` / `governance/frozen/rsp-0-v8-freeze1/SOURCE-SET-IDENTITY.md` | **PASS ✓** |
| Final V9 promotion-prep Sources 00–19 present, individually readable | PASS (20 files) |
| Final V9 independently recomputed digest | `30529dfe364e85afe233757a2be546094be94558d87e4278aaf92df1bdc7fc63` |
| Matches `EXPECTED_V9_CANONICAL_DIGEST` / promotion-prep `SOURCE-SET-IDENTITY.md` | **PASS ✓** |
| Accepted CORR3 candidate (`governance/candidates/source-set-v9-rsp1-alignment-candidate/`) unchanged since acceptance | PASS — digest `9e72f70ec0bc4d9fdcaf9e14738631440001635941fd4c5c5af2e5a691a3585b` reproduced exactly |
| Promotion-prep `SOURCE-MANIFEST.tsv` — per-file SHA-256/byte-count re-check | PASS (40/40 rows) |
| Promotion-prep `RSP_CANONICAL_SOURCES_MASTER_BUNDLE.md` embedded bodies vs final 20 sources | PASS (20/20) |
| `governance/frozen/rsp-1-v9-freeze1/` exists | **NOT YET** — mechanical promotion has not executed; this is expected and correct at this stage |

## Canonical Sources 00–19 — final V9 per-file SHA-256 (as stored, LF)

```
b59f2e3647f38920197456d3147d4107ac4fde0db963da5f0431a05456e28ada  00_RSP_PROJECT_CHARTER.md
8906eccc843aa083df5f30b1be301e206a5438c3ec26134b1bcd0e0821369893  01_RSP_CANONICAL_ROADMAP.md
73f809254386e35845e859d322db793a6aa5b37cf51bcf15392377af5ec3a6d6  02_RSP_CURRENT_PROJECT_STATE.md
7f8411a65c34f3448b9b9220b81574f89bb6a89ec65ad1d0121a18aef37af17f  03_RSP_ARCHITECTURE_AND_PACKAGE_MAP.md
4c675401cccf678c89413502369a9f10447b9999137a59aab8251124582eec9d  04_RSP_ENGINEERING_AND_REVIEW_WORKFLOW.md
9765ab00767b758368031ec231c7acc249ada8301ae849605ca9b496b5bdc333  05_RSP_PRODUCT_DECISIONS_AND_DEFERRED_SCOPE.md
c7457392d1a2b616fd85a56e3804ef5a8367146db6346a1b777b9315b7112cce  06_RSP_TECHNOLOGY_DEPENDENCY_AND_LICENSE_CONTRACT.md
0049ee831c702fb0007d30682c346bb5a6cdebda1f000e67b95624d8c3d6b5ee  07_RSP_REPOSITORY_COMMANDS_AND_VALIDATION.md
922da23504ffccc7f4b9afcaba71b1605600de1f68995e865a0a19383df4ee7e  08_RSP_CURRENT_MILESTONE.md
23a4a66b1d434341bb3d9f017a0728448705a2759d6b4a2226b103865d6ae79c  09_RSP_SOURCE_AND_RESEARCH_INDEX.md
26eb50d695e05c2fb7e6145ab448c9d00896a23b85980951cbe3a383eac825dd  10_RSP_TRANSLATION_DATA_AND_RECIPE_CONTRACT.md
d8f88ba9fd53a930a6a36203bd61a4b48b023edd6edb370a65bb0031645d23fe  11_RSP_AESTHETIC_PROFILE_AND_QUALITY_CONTRACT.md
31f0ebb1f8f0f28ec44fd7b710a222d2169afe1ca5125f09551a5c54ef34846b  12_RSP_WORKSPACE_UI_AND_CREATOR_FLOW_CONTRACT.md
d681224f625aff9cbc44647e1ad59c19440667f3901b62ed8a67b7cc41e366b0  13_RSP_EXPORT_AND_RETROSTAGE_INTERCHANGE_CONTRACT.md
3d427be63797db239df1e4a3e14ba9babca024e96434780de416dcbc92175967  14_RSP_SECURITY_PRIVACY_AND_UNTRUSTED_INPUT_CONTRACT.md
561cdbbc266de72a07ca5ab56ea7df5b655efd008c41ffd9b780a6fb79bb23a2  15_RSP_FEATURE_INVENTORY_AND_SCOPE_MATRIX.md
0bf8fe836307ec07d2fc3c4848101aa98cec9775e0f121f10f04fef7b3f26871  16_RSP_ASSET_SEMANTICS_NORMALIZATION_AND_PRESERVATION_CONTRACT.md
c51a40833aefb19aa0b9910266601b927a09992d286842fd475400118fd811c6  17_RSP_CACHE_DERIVED_ARTIFACT_AND_WORKSPACE_STORAGE_CONTRACT.md
8a8bf64884b218ce47a2c3397ec0c5f379694dbd0ddad979303859892b8f775d  18_RSP_PROCESSING_IR_AND_TRANSLATION_PIPELINE_CONTRACT.md
39aadb97c00e61b3aa09ea0474df57d539b8c2983bb6386500c634cb7b60c902  19_RSP_RETROSTAGE_AESTHETIC_HANDOFF_AND_PARITY_CONTRACT.md
```

Note: rows `04`, `05`, `10`–`19` above are byte-identical to their frozen V8
counterparts (verified separately, see the RSP-1F final report); `00` and
`01` likewise. Only `02`, `03`, `06`, `07`, `08`, `09` differ from V8.

## What this file does not claim

This file does not claim `governance/frozen/rsp-1-v9-freeze1/` exists, and
does not claim any repository change has been staged, committed, or
pushed. It records a mechanical digest check only.

## RSP-1F-CORR1 addendum (2026-09-12)

RSP-1F-CORR1 tightened `tools/governance/verify-frozen-sources.ts` from
RSP-1F's original transitional design. Previously, an exported
`resolveCanonicalV9Dir()` helper let production `verify:frozen` fall back
to the promotion-prep candidate directory when the frozen V9 directory did
not exist, so that `pnpm run validate` could pass honestly during
promotion-prep. RSP-1F-CORR1 removed that implicit fallback: production
`verify:frozen` now checks `governance/frozen/rsp-1-v9-freeze1/` only, and
prints a clear `FAIL` (with a non-zero exit code) when that directory is
absent, rather than silently substituting the candidate directory. This
means `pnpm run validate` is **expected to fail** on its `verify:frozen`
step until mechanical promotion actually creates
`governance/frozen/rsp-1-v9-freeze1/` — that failure is intentional and
correct, not a regression. The explicit, opt-in check against
`governance/candidates/source-set-v9-freeze1-promotion-prep/` recorded
earlier in this file (and in `tools/governance/verify-frozen-sources.test.ts`)
remains the accurate way to confirm the accepted V9 content's integrity
before mechanical promotion executes.


## RSP-1F-CORR2 addendum (2026-09-12)

RSP-1F-CORR2 corrected a governance semantics defect in the promotion-prep
material: earlier final-V9 wording implied that independent review PASS
plus owner acceptance of the alignment basis already made
`RSP-SOURCES-V9-FREEZE1` canonical and already closed RSP-1. That was
wrong. Owner acceptance of the accepted alignment basis only authorizes
**final V9 promotion preparation** — it is not, by itself, sufficient for
canonical status or milestone closure.

CORR2 defined and consistently propagated the full verified promotion
gate (see `SOURCE-SET-IDENTITY.md` § Promotion Rule for the canonical
statement):

1. independent review PASS
2. owner accepts alignment basis
3. final V9 promotion-prep
4. exact promotion-prep review PASS
5. authorized frozen copy
6. strict `pnpm validate` PASS
7. owner-authorized commit
8. post-commit validation PASS
9. verified push

Only after step 9 does `RSP-SOURCES-V9-FREEZE1` become current canonical
authority in place of `RSP-SOURCES-V8-FREEZE1`, and only then does RSP-1
closure (`RSP-1 CLOSED / PASS`) and RSP-2 authorization
(`RSP-2 AUTHORIZED / NOT YET IMPLEMENTED`) become effective. Right now,
steps 1–3 are done (independent review passed, owner accepted the
alignment basis, final V9 promotion-prep content — Sources 02, 08, 09 —
was produced); steps 4–9 remain outstanding. `RSP-SOURCES-V8-FREEZE1`
remains current canonical authority and RSP-1 remains open until the gate
completes.

CORR2 modified numbered Sources `02`, `08`, `09` only (content, not
Source count or file identity), which changed their individual SHA-256
hashes and therefore the aggregate numbered-source digest. The digest
recorded earlier in this file
(`87dc5455bd1e0fa72c66fdfd9a41bcf92b0668a39ed08d16ae20425c595efd1e`) is
superseded. The independently recomputed digest after CORR2 is
`490b4e18fb36c1cd1be94a8b57c461eab4d01ab9f08e3428e801a477336e23a2`,
matching the updated `EXPECTED_V9_CANONICAL_DIGEST` in
`tools/governance/verify-frozen-sources.ts` and the updated
`SOURCE-SET-IDENTITY.md`. Sources `00`, `01`, `03`–`07`, `10`–`19` are
unchanged by CORR2 and retain the hashes recorded above. Frozen V8
(`860fb22101d5a88f6203e91aa128558fb30ede331c949f53e05a009f36bc0bf9`) and
the accepted CORR3 candidate
(`9e72f70ec0bc4d9fdcaf9e14738631440001635941fd4c5c5af2e5a691a3585b`) are
unaffected and reproduced exactly. `governance/frozen/rsp-1-v9-freeze1/`
still does not exist — mechanical promotion has not executed, which
remains expected and correct at this stage.


## RSP-1F-CORR3 addendum (2026-09-12)

RSP-1F-CORR3 removed the last unconditional "RSP-1 is already CLOSED"
claims that survived RSP-1F-CORR2, and made the repository-transition
material self-activating on verified promotion rather than treating
V9/RSP-1 closure as already effective. It modified numbered Sources `03`,
`06`, `07`, `08` only (content, not source count or file identity), which
changed their individual SHA-256 hashes and therefore the aggregate
numbered-source digest. The digest recorded by RSP-1F-CORR2
(`490b4e18fb36c1cd1be94a8b57c461eab4d01ab9f08e3428e801a477336e23a2`) is
superseded. The independently recomputed digest after CORR3 is
`884ea9d592e3db57449615fe71e91d940794b19ba4765d3464a9417c9867d8e1`,
matching the updated `EXPECTED_V9_CANONICAL_DIGEST` in
`tools/governance/verify-frozen-sources.ts` and the updated
`SOURCE-SET-IDENTITY.md`. Sources `00`, `01`, `02`, `04`, `05`, `09`,
`10`–`19` are unchanged by CORR3 and retain the hashes recorded above (the
`02` and `09` hashes shown are CORR2's, still current). Frozen V8
(`860fb22101d5a88f6203e91aa128558fb30ede331c949f53e05a009f36bc0bf9`) and
the accepted CORR3 alignment-basis candidate
(`9e72f70ec0bc4d9fdcaf9e14738631440001635941fd4c5c5af2e5a691a3585b`) are
unaffected and reproduced exactly. `governance/frozen/rsp-1-v9-freeze1/`
still does not exist — mechanical promotion has not executed, which
remains expected and correct at this stage.

## RSP-1F-CORR4 addendum (2026-09-12)

RSP-1F-CORR4 hardened the remaining promotion-effectivity wording for
future-proofness, focusing on text that will itself become physically
frozen once mechanical promotion executes. It modified numbered Source
`08` only (content, not source count or file identity), which changed its
SHA-256 hash and therefore the aggregate numbered-source digest. The
digest recorded by RSP-1F-CORR3
(`884ea9d592e3db57449615fe71e91d940794b19ba4765d3464a9417c9867d8e1`) is
superseded. The independently recomputed digest after CORR4 is
`30529dfe364e85afe233757a2be546094be94558d87e4278aaf92df1bdc7fc63`,
matching the updated `EXPECTED_V9_CANONICAL_DIGEST` in
`tools/governance/verify-frozen-sources.ts` and the updated
`SOURCE-SET-IDENTITY.md`. Sources `00`–`07`, `09`–`19` are unchanged by
CORR4 and retain the hashes recorded above (the `03`, `06`, `07` hashes
shown are CORR3's, still current). Frozen V8
(`860fb22101d5a88f6203e91aa128558fb30ede331c949f53e05a009f36bc0bf9`) and
the accepted CORR3 alignment-basis candidate
(`9e72f70ec0bc4d9fdcaf9e14738631440001635941fd4c5c5af2e5a691a3585b`) are
unaffected and reproduced exactly. `governance/frozen/rsp-1-v9-freeze1/`
still does not exist — mechanical promotion has not executed, which
remains expected and correct at this stage.

CORR4 also corrected non-digest-affecting wording outside the numbered
sources: `AGENTS.md` §1, root `README.md`'s authority-order summary and
"Where things are" table, and `PROJECT-STATE.md`'s intro sentence were
rewritten as explicit two-state (before/after verified promotion)
statements; `governance/frozen/README.md`'s `rsp-1-v9-freeze1/` section
was rewritten as a three-way self-activating conditional and its
`.gitattributes` claim corrected; `tools/governance/verify-frozen-sources.ts`
had its "current canonical V9" labeling neutralized to "final frozen V9
payload" with no change to verifier behavior or production strictness.
