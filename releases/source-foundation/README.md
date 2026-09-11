# releases/source-foundation/

Preserved source-foundation artifacts for RetroStage Prep. These ZIPs are the
**evidence copies**; the working copies live in `governance/frozen/` and
`design/uiux/v1/`.

| Artifact | sha256 | bytes | payload | canonical? |
|---|---|---|---|---|
| `RETROSTAGE-PREP-CANONICAL-SOURCES-V8-FREEZE1.zip` | `d31290df20e07494503de0b43043846cedcf6b65508a596b80f0e33b5488a7a3` | 1470288 | 242 files under `retrostage-prep-sources/` | **YES — authoritative** |
| `RETROSTAGE-PREP-UIUX-DESIGN-PACK-V1.zip` | `c8ea599b6e18b534f6f093729c3b2cd05ad6dbc74c46ee71e340eef644fe328f` | 9562 | 2 files | no — design guidance |

Verified 2026-09-11:

- The canonical ZIP payload is a byte-exact match of
  `governance/frozen/rsp-0-v8-freeze1/` (242/242 files).
- The canonical Sources 00–19 digest computed from this ZIP is
  `860fb22101d5a88f6203e91aa128558fb30ede331c949f53e05a009f36bc0bf9`
  (matches `SOURCE-SET-IDENTITY.md`).
- The UI/UX ZIP payload matches `design/uiux/v1/` (2/2 files).

Full check: `governance/verification/RSP-1-ENTRY-DIGEST-VERIFICATION.md`.

Do not modify, recompress, or replace these files. A future legitimate source
revision is published as a **new** artifact with its own identity, not by
overwriting these.
