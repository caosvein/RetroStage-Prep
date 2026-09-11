# RSP-1 Entry — Independent Canonical Digest Verification

**Performed:** 2026-09-11
**Context:** RSP-1 Repository Bootstrap — repository/governance environment setup.
**Performed by:** repository-bootstrap steward (Claude Code, `claude-sonnet-5`).
**Nature:** mechanical re-verification only. Not a substitute for the independent
V7 semantic freeze review that already passed (see
`../frozen/rsp-0-v8-freeze1/RSP-0-FREEZE1-CLOSURE-REPORT.md`).

---

## Method

Algorithm as documented in `SOURCE-SET-IDENTITY.md`:

> SHA-256 over UTF-8 lines: `<filename>\t<SHA-256(file)>` sorted by filename

Concretely: for each canonical Source `00–19`, compute `SHA-256` of the file
bytes; form the line `<filename>\t<hex>`; sort the 20 lines by filename; join
with `\n` (LF), no trailing newline; `SHA-256` the resulting UTF-8 text.

Recomputed independently with Node.js `node:crypto` against three separate copies
of the material.

## Result

| Check | Outcome |
|---|---|
| Canonical Sources 00–19 present, individually readable | PASS (20 files) |
| Independently recomputed canonical digest | `860fb22101d5a88f6203e91aa128558fb30ede331c949f53e05a009f36bc0bf9` |
| Matches expected digest (task + `SOURCE-SET-IDENTITY.md` + `RSP-0-FREEZE1-MECHANICAL-VERIFICATION.md`) | **PASS ✓** |
| Per-file SHA-256 of every row in `SOURCE-MANIFEST.tsv` (234 rows) | PASS (234/234) |
| `governance/frozen/rsp-0-v8-freeze1/` vs canonical release ZIP payload | BYTE-EXACT MIRROR (242/242 files, 0 differences) |
| Canonical release ZIP vs its extraction | identical (242/242) |
| `design/uiux/v1/` vs UI/UX Design Pack V1 ZIP | identical (2/2) |
| Line endings of frozen canonical files | LF (CRLF digest variant does **not** match; `.gitattributes` pins `-text` on `governance/frozen/**`) |

## Evidence artifacts

```
releases/source-foundation/RETROSTAGE-PREP-CANONICAL-SOURCES-V8-FREEZE1.zip
  sha256 = d31290df20e07494503de0b43043846cedcf6b65508a596b80f0e33b5488a7a3
  size   = 1470288 bytes ; payload = 242 files under retrostage-prep-sources/

releases/source-foundation/RETROSTAGE-PREP-UIUX-DESIGN-PACK-V1.zip
  sha256 = c8ea599b6e18b534f6f093729c3b2cd05ad6dbc74c46ee71e340eef644fe328f
  size   = 9562 bytes ; payload = 2 files
```

## Canonical Sources 00–19 — per-file SHA-256 (as stored, LF)

```
b59f2e3647f38920197456d3147d4107ac4fde0db963da5f0431a05456e28ada  00_RSP_PROJECT_CHARTER.md
8906eccc843aa083df5f30b1be301e206a5438c3ec26134b1bcd0e0821369893  01_RSP_CANONICAL_ROADMAP.md
40de3862bcf7333beeba9cbff04a28887190b80a8879c1236d1b3bbec9b972b1  02_RSP_CURRENT_PROJECT_STATE.md
ac263e1a98ba312c6b57970d5341a3a20edae8f89504e337a83c91f5ac68fdfa  03_RSP_ARCHITECTURE_AND_PACKAGE_MAP.md
4c675401cccf678c89413502369a9f10447b9999137a59aab8251124582eec9d  04_RSP_ENGINEERING_AND_REVIEW_WORKFLOW.md
9765ab00767b758368031ec231c7acc249ada8301ae849605ca9b496b5bdc333  05_RSP_PRODUCT_DECISIONS_AND_DEFERRED_SCOPE.md
e5be59ec89c77271c8b61e40024069ba14154385ec88ea4590611c9a137bbb14  06_RSP_TECHNOLOGY_DEPENDENCY_AND_LICENSE_CONTRACT.md
bf4523c3eb2f184ff53ab125a75a4e07c9d0c8af33d923f4d8dbe361ac140bd2  07_RSP_REPOSITORY_COMMANDS_AND_VALIDATION.md
beee175974c33214f33ccb7a15f69a336d52d41540d7ca34c78d50ed6cb98182  08_RSP_CURRENT_MILESTONE.md
06a7bc37d450dfd0697137a1034dc9c00bd198b1369b849c315da845348770df  09_RSP_SOURCE_AND_RESEARCH_INDEX.md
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

These match `SOURCE-SET-IDENTITY.md` and `SOURCE-MANIFEST.tsv` exactly.

## Re-running this check

```bash
node scripts/verify-canonical-digest.mjs   # (to be added in RSP-1 once a scripts/ convention exists)
```

Until a repo script convention exists, the check is: extract the release ZIP,
apply the algorithm above to the 20 `NN_RSP_*.md` files, compare to
`860fb22101d5a88f6203e91aa128558fb30ede331c949f53e05a009f36bc0bf9`.
