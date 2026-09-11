# RetroStage Prep — RSP-0 CORR2 Source Alignment Changelog

**Source-set revision:** `RSP-SOURCES-V3-CORR2`  
**Date:** 2026-09-10  
**Status:** `CORRECTIONS APPLIED / INDEPENDENT RE-REVIEW REQUIRED / RSP-0 NOT CLOSED`

---

## Trigger

A second independent review of V2-CORR1 found that the earlier semantic/storage corrections were strong but two cross-cutting architecture risks remained:

1. Prep and RetroStage Maker could independently apply equivalent retro asset transformations and over-process prepared assets.
2. Recipe operations lacked a sufficiently explicit processing-stage/precondition/invalidation authority.

The same review also found that aesthetic-quality policy needed stronger calibration rules so PS1/early-PS2/PS2 output would be driven by information budgets and art-direction semantics rather than fixed “low numbers.”

---

## CORR2-01 — Processing IR and Translation Pipeline

Added:

`18_RSP_PROCESSING_IR_AND_TRANSLATION_PIPELINE_CONTRACT.md`

Defines:

- transient Prep Processing IR,
- glTF-Transform as preferred initial processing backbone rather than canonical data,
- ufbx normalization into the common path,
- stage order,
- operation preconditions,
- operation invalidations,
- capability resolution,
- ordering constraints,
- native/WASM containment,
- Babylon derived-preview boundary.

Core stage order:

```text
INGEST
→ NORMALIZE
→ ANALYZE
→ TOPOLOGY
→ GEOMETRY_ATTRIBUTES
→ APPEARANCE_TRANSFER
→ TEXTURE_SPATIAL
→ COLOR_PALETTE
→ MATERIAL_FINALIZATION
→ ANIMATION
→ OUTPUT_VALIDATION
→ ENCODE_EXPORT
```

---

## CORR2-02 — Prep ↔ RetroStage Aesthetic Handoff

Added:

`19_RSP_RETROSTAGE_AESTHETIC_HANDOFF_AND_PARITY_CONTRACT.md`

Defines:

- product-specific profile machine identities,
- double-processing hazard,
- TranslationReceipt direction,
- BakedDimensionLedger,
- Prep-vs-RSM aesthetic ownership,
- future preserve/additional/generic import-mode semantics,
- cross-product golden tests,
- no circular dependency.

Important invariant:

> A prepared asset may already contain baked geometry/texture/material/animation character. RetroStage Maker must be able to detect/review this rather than silently applying equivalent aggressive translation again.

---

## CORR2-03 — Profile Identity Separation

Adopted direction:

```text
Prep profile identity
≠
RetroStage Maker profile identity
```

Shared display names may describe the same aesthetic family without becoming the same canonical object.

---

## CORR2-04 — TranslationReceipt / BakedDimensionLedger

Added source-level direction for a future handoff receipt capable of classifying aesthetic dimensions as:

```text
NONE
PARTIAL
BAKED
PREVIEW_ONLY
SUGGESTED_DOWNSTREAM
```

Candidate dimensions include:

- geometry character,
- texture spatial character,
- color/palette character,
- material character,
- animation cadence,
- appearance transfer,
- raster character,
- lighting,
- atmosphere,
- camera,
- runtime temporal character.

Exact bridge schema remains open until interchange implementation.

---

## CORR2-05 — Aesthetic Calibration Strengthening

Source 11 now distinguishes:

1. hardware-inspired constraint,
2. aesthetic profile,
3. genre/art-direction policy.

It also introduces an information-budget principle using:

- asset class,
- physical/relative scale,
- expected camera/screen relevance,
- silhouette importance,
- material complexity.

Fixed targets such as one texture size or triangle count are no longer sufficient as the sole policy.

---

## CORR2-06 — Reference Presentation Rigs

Source 11 now requires profile calibration against governed reference conditions rather than one flattering viewport.

Candidate rigs include:

- neutral,
- horror low-light,
- near/mid/far viewing,
- source vs translated comparison.

---

## CORR2-07 — Preserve Regions

Hero/character simplification now explicitly tracks future art-directed preservation weighting for:

- face,
- hands,
- joints,
- contact areas,
- silhouette-defining features.

This remains a production candidate rather than a full modelling feature.

---

## CORR2-08 — Appearance Transfer Commercial Gate

Appearance transfer remains deferred from the first complete loop.

However, Source 11 now requires reassessment before broad commercial claims involving complex modern PBR/high-detail assets.

If golden assets repeatedly fail without rebaking/flattening, the capability must be promoted.

---

## CORR2-09 — Broader PS2 Family

The sources now prevent “PS2” from collapsing into one generic preset.

Later candidates may include:

- PS2 Survival Horror,
- PS2 Clean Stylized,
- PS2 Low-Budget Raw.

Early-PS2 remains the initial high-priority PS2-family proof.

---

## CORR2-10 — Cross-Source Alignment

Updated Sources 00–17 so Source 18/19 semantics are referenced by:

- charter authority,
- roadmap,
- architecture,
- workflow,
- decisions,
- dependency capability model,
- validation,
- current milestone,
- source index,
- recipe/data model,
- aesthetic quality,
- UI,
- export,
- security,
- feature inventory,
- semantic-preservation contract,
- cache invalidation contract.

---

## Closure

CORR2 does **not** close RSP-0.

Required next action:

> Independently re-review the full Source 00–19 V3-CORR2 set for contradictions, hidden ownership overlap, and remaining rebuild-class risks.

If that review identifies no new P0/P1 source-foundation issue, owner acceptance may close RSP-0 and authorize RSP-1 Repository Bootstrap.
