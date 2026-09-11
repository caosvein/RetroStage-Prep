# governance/

Governance and authority material for RetroStage Prep.

```
governance/
├── frozen/
│   └── rsp-0-v8-freeze1/     IMMUTABLE. Frozen V8 canonical source set
│                             (RSP-SOURCES-V8-FREEZE1). Byte-exact mirror of the
│                             canonical release ZIP payload. Authority ranks 1–2.
│                             Contains Sources 00–19, SOURCE-SET-IDENTITY.md,
│                             SOURCE-MANIFEST.tsv, RSP-0 closure/verification
│                             reports, correction changelogs, and historical/
│                             (pre-canonical bootstrap + source-set revisions V1–V7).
└── verification/            Independent mechanical checks performed against the
                             frozen material (not part of the frozen set).
```

## Authority order

1. Frozen V8 canonical Sources `00–19` (`frozen/rsp-0-v8-freeze1/00..19_*.md`)
2. RSP-0 closure evidence & identity (`SOURCE-SET-IDENTITY.md`,
   `RSP-0-FREEZE1-CLOSURE-REPORT.md`, `SOURCE-MANIFEST.tsv`)
3. `/PROJECT-STATE.md`
4. The currently authorized GitHub Issue / task
5. `/design/uiux/v1/` — UI/UX Design Pack V1 (non-canonical, source-aligned)
6. Existing repository implementation

Full operating rules for agents: `/AGENTS.md`.

## Status

- **RSP-0 — Canonical Source Foundation:** `CLOSED / PASS / FROZEN`
- **RSP-1 — Repository Bootstrap:** active (next)
- Canonical Sources 00–19 digest:
  `860fb22101d5a88f6203e91aa128558fb30ede331c949f53e05a009f36bc0bf9`
  (independently re-verified 2026-09-11 — `verification/RSP-1-ENTRY-DIGEST-VERIFICATION.md`)

## Rules

- Never modify, rename, move, reformat, or re-encode anything under `frozen/`.
- Legitimate future source changes go through the owning milestone /
  change-control path and produce a new identified revision — they do not rewrite
  this frozen set.
- If implementation exposes a genuine contradiction inside the frozen sources,
  file it as a **source-alignment issue**, not an edit.
