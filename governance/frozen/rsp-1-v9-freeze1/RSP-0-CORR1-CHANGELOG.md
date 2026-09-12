# RetroStage Prep — RSP-0 CORR1 Source Alignment Changelog

**Source-set revision:** `RSP-SOURCES-V2-CORR1`  
**Date:** 2026-09-10  
**Status:** `CORRECTIONS APPLIED / INDEPENDENT RE-REVIEW REQUIRED / RSP-0 NOT CLOSED`

---

## Trigger

An independent review of the initial V1 source foundation found that the high-level product architecture was strong but not yet freeze-safe.

The review identified blocking or material gaps around:

1. neutral asset semantics and preservation,
2. multi-resource source identity,
3. cache/derived lifecycle,
4. compressed glTF input policy,
5. roadmap worker/preview ordering,
6. appearance/texture baking visibility,
7. source-storage strategy,
8. undo/redo,
9. support diagnostics,
10. SPDX implementation continuity,
11. commercial PS1/PS2 naming review,
12. source-set revision identity.

---

## Resolutions Applied

### CORR1-01 — Asset Semantics
Added Source 16.

Defines:

- meters / +Y / right-handed neutral geometry convention,
- coordinate/unit normalization,
- color/data texture roles,
- UV/alpha/normal/tangent rules,
- skin/morph/vertex/custom attribute preservation,
- animation interpolation preservation,
- camera/light/instancing/LOD handling,
- extension classification,
- compressed-input blocking behavior,
- no silent semantic loss.

### CORR1-02 — Resource-Graph Identity
Updated Source 10 and related sources.

Multi-file `.gltf` identity now accounts for dependent resources rather than root-file hash only.

### CORR1-03 — Cache / Derived Lifecycle
Added Source 17.

Separates:

- source,
- canonical project data,
- cache,
- candidate,
- adopted output,
- temp,
- export,
- provenance evidence.

Defines cache-key/invalidation and storage-mode open decision.

### CORR1-04 — Compressed glTF
Updated Sources 01/05/06/12/14/15/16.

Separated:

- Draco/KTX2/Basis decode for source intake,
- output encode/cooking.

Until decoder admission, affected sources block visibly as unsupported.

### CORR1-05 — Worker Ordering
RSP-2 now establishes bounded single-job worker/progress/cancellation foundation.

RSP-13 now owns production batch orchestration rather than first introduction of workers.

### CORR1-06 — Preview Ordering
RSP-5 now includes minimal Babylon source preview.

RSP-9 remains the full A/B/split review milestone.

### CORR1-07 — Appearance Transfer
High-to-low appearance/texture baking is now explicitly tracked as deferred scope.

### CORR1-08 — Source Storage
Added open decision for REFERENCE / COPY_IN / CONTENT_MANAGED / HYBRID.

Source 17 defines invariants independent of the final choice.

### CORR1-09 — Undo/Redo
Added recipe-authoring undo/redo to feature/UX/open-decision scope.

### CORR1-10 — Diagnostics/Support
Added local logs and sanitized support-bundle direction.

### CORR1-11 — SPDX Continuity
Source 06 now records provenance-gated SPDX parser/data candidates while canonical semantics remain package-independent.

### CORR1-12 — Commercial Naming
Added explicit open commercial naming/trademark review for PS1/PSX/PS2 terminology.

### CORR1-13 — Revision Identity
Introduced explicit `RSP-SOURCES-V2-CORR1` identity and preserved V1 source-set history.

---

## Closure

This correction does not close RSP-0.

Required next action:

> Independently re-review Sources 00–17 and supporting identity/manifest artifacts.

Only after that review and owner acceptance may RSP-0 be marked closed and RSP-1 repository bootstrap authorized.
