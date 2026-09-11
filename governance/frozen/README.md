# governance/frozen/ — IMMUTABLE

Everything below this directory is **frozen authority**. Do not edit, rename,
move, reformat, re-encode, delete, or "tidy" any file here — including via
automated formatters, EOL normalization, or link fixers.

`.gitattributes` marks `governance/frozen/**` as `-text` so Git preserves bytes
exactly on every platform.

## rsp-0-v8-freeze1/

The frozen V8 canonical source set — revision `RSP-SOURCES-V8-FREEZE1`,
`RSP-0 CLOSED / PASS / FROZEN`. This folder is a **byte-exact mirror** of the
payload of `releases/source-foundation/RETROSTAGE-PREP-CANONICAL-SOURCES-V8-FREEZE1.zip`
(242 files), verified 2026-09-11.

- `00_RSP_*.md` … `19_RSP_*.md` — canonical Sources 00–19 (authority rank 1)
- `SOURCE-SET-IDENTITY.md` — revision identity + digest algorithm + per-file identities
- `SOURCE-MANIFEST.tsv` — path / sha256 / bytes / role for distributed artifacts
- `RSP-0-FREEZE1-CLOSURE-REPORT.md`, `RSP-0-FREEZE1-MECHANICAL-VERIFICATION.md` — RSP-0 closure
- `RSP-0-*-CHANGELOG.md` / `RSP-0-*-MECHANICAL-VALIDATION.md` — correction history
- `RSP_CANONICAL_SOURCES_MASTER_BUNDLE.md` — consolidated reading copy
- `README.md` — the source pack's own entrypoint (part of the frozen set)
- `historical/` — pre-canonical bootstrap + source-set revisions V1–V7
  (preserved for continuity; **not** current authority)

Canonical Sources 00–19 digest:
`860fb22101d5a88f6203e91aa128558fb30ede331c949f53e05a009f36bc0bf9`

## If you think something here is wrong

Do not fix it here. Open a source-alignment issue for the milestone that owns the
relevant implementation. A new source revision, if ever warranted, is created and
identified separately and does not overwrite this freeze.
