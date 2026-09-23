# RSP-6-7-ALIGNMENT — Changelog

Candidate: `RSP-SOURCES-V10-RSP6-7-ALIGNMENT-CANDIDATE`  
Predecessor: `RSP-SOURCES-V9-FREEZE1`  
Baseline repository HEAD: `1c10176da18de33f4bf485e0696ddcec5ab0f83e` (branch `main`)  
Task: RSP-6/RSP-7 pre-implementation source-alignment (Source 08 §14)

---

## 0. Repository-truth verification (before any source edit)

Verified against `PROJECT-STATE.md`, `AGENTS.md`, and live `git`/`pnpm`
state, and found to match the governing task prompt's expected starting
state exactly:

- branch `main`, HEAD = `origin/main` = `1c10176da18de33f4bf485e0696ddcec5ab0f83e`,
- RSP-5: `CLOSED / PASS / PUSHED`, 765/765 validation,
- current canonical source set: `RSP-SOURCES-V9-FREEZE1`, digest
  `30529dfe364e85afe233757a2be546094be94558d87e4278aaf92df1bdc7fc63`
  (independently recomputed for this candidate and confirmed to match — see
  `RSP-6-7-ALIGNMENT-MECHANICAL-VALIDATION.md`),
- `current_implementation_task: none`, `material_blockers: []`.

No material blocker or canonical contradiction was found. Source-alignment
work proceeded per the task prompt's §0 instruction.

---

## 1. Sources reviewed and left unchanged (12 of 20)

Sources 00, 03, 04, 06, 07, 10, 12, 13, 14, 16, 17, 19 were each read in full
against RSP-6/RSP-7 direction and found to require **no change** — the
default action per the task prompt's §15. Notably:

- **Source 10** §6A already defines a `TextureMaskDescriptor` and §8A
  already defines canonical profile composition — both anticipate the
  mask-driven and candidate-ladder direction this candidate formalizes
  elsewhere.
- **Source 16** §7 already distinguishes color-managed vs. non-color/linear
  texture channel roles — this *is* the texture-role-aware-processing
  requirement; Source 11 §35A references it rather than duplicating it.
- **Source 16** §8 already owns alpha semantics; Source 11 §33 builds the
  RSP-7 candidate-ladder-facing safety requirement on top of it without
  restating it.
- **Source 11** §18/§26 (unchanged in substance; §26 received one
  evidence-note addition — see below) already establish appearance transfer
  as `DEFERRED / EXPLICITLY TRACKED` with a promotion criterion.
- **Source 19**'s Baked Dimension Ledger already includes
  `APPEARANCE_TRANSFER` as a tracked dimension.
- **Source 06** was reviewed for whether any RSP-6/RSP-7 research candidate
  (`image-q`, `SeamAwareDecimater`, etc.) should be admitted as a
  dependency. None was — Source 05 PD-054/PD-057 and this candidate's own
  scope explicitly forbid new dependency admission in a source-alignment
  task.

## 2. Sources changed (8 of 20)

### `01_RSP_CANONICAL_ROADMAP.md`
Additive `V10 alignment note` blockquotes inserted immediately after the
existing `## RSP-6 — Static Geometry Translation` and
`## RSP-7 — Texture and Color Translation` roadmap entries, plus a short
note on `## RSP-15 — Advanced Geometry Quality` reaffirming it as sole
appearance-transfer owner. All Gate A–G / RSP-0–RSP-35 roadmap text is
otherwise unchanged.

### `02_RSP_CURRENT_PROJECT_STATE.md`
Full rewrite of the current-state snapshot (same role as V9's own rewrite of
this source): records RSP-2 through RSP-5 closure (`CLOSED / PASS /
PUSHED`), describes this candidate's own task, and updates durable-decision/
risk lists for the RSP-6/RSP-7 horizon. Does not alter product semantics,
roadmap order, or architecture/UI/processing contracts.

### `05_RSP_PRODUCT_DECISIONS_AND_DEFERRED_SCOPE.md`
Added PD-051 (candidate-ladder methodology), PD-052 (prepared-texture-bake
vs. appearance-transfer-bake definition), PD-053 (promotion-criterion
reaffirmation), PD-054 (proprietary-research-tool posture), PD-055/PD-056
(no-silent-double-retroization and baked/preview/runtime-separation
reaffirmations for the candidate-ladder context), PD-057
(meshoptimizer-first policy), and OD-040 (candidate-ladder numeric presets,
not yet frozen). PD-001–PD-050, TD-001–TD-022, and OD-001–OD-039 are
unchanged. One Deferred Scope Registry line and one Explicit Rejections line
were added to sharpen the appearance-transfer-bake boundary and the
proprietary-tool-reuse prohibition; no existing line was removed or
reworded.

### `08_RSP_CURRENT_MILESTONE.md`
Added §13 (RSP-2–RSP-5 closure pointer), §14 (this phase's own
objective/outputs/allowed-forbidden-work/closure-criteria contract), §15
(prepared-texture-bake vs. appearance-transfer-bake boundary, the milestone-
level anchor for Source 05 PD-052/PD-053), §16 (RSP-6 proposed boundary —
NOT authorized), §17 (RSP-7 forward boundary — NOT authorized), a
"Source-Alignment Candidate Record", and a V10 reading-guide addendum. §§1-12
and both existing Closure Records (RSP-0, RSP-1) are preserved exactly as
frozen in V9 — consistent with their own "not re-edited once frozen" rule —
and are not historically inaccurate: the addendum notes, without editing
that text, that the promotion gate they describe has since completed.

### `09_RSP_SOURCE_AND_RESEARCH_INDEX.md`
Added §4A (full RSP-6/RSP-7 V10 research-reference index: proprietary
creator-tool research, permissive/MIT reference repositories by category,
and explicitly-excluded GPL/unclear-license repositories — all marked
research-reference-only, none admitted as a dependency), a
`RSP-SOURCES-V10-RSP6-7-ALIGNMENT-CANDIDATE` revision-history entry (and a
non-destructive post-promotion note appended to the existing V9-FREEZE1
entry), three new terminology entries (Prepared Texture Bake,
Appearance-Transfer Bake, Candidate Ladder), and two new §9
supporting-artifact bullets for this candidate's own changelog/validation
files.

### `11_RSP_AESTHETIC_PROFILE_AND_QUALITY_CONTRACT.md`
Added §30 (candidate ladders), §31 (silhouette/thin-part/UV-boundary
preservation evidence, RSP-6), §32 (dark-detail preservation, RSP-7), §33
(alpha/cutout safety, RSP-7), §34 (mask-driven local retroization, extending
existing §29), §35 (prepared-texture-bake definition and scope), §35A
(texture-role-aware processing, pointing to Source 16 §7), §35B
(texel-density diagnostics). One short evidence cross-reference note was
appended to the end of existing §26 (appearance-transfer promotion
criterion) — its own text is otherwise unchanged. §§1-25, 27-29 are
unchanged.

### `15_RSP_FEATURE_INVENTORY_AND_SCOPE_MATRIX.md`
Rows added or annotated in §7 (Geometry Translation Features), §8 (Texture
and Color Features), and §11 (Aesthetic Profile Features) for candidate
ladders, silhouette/thin-part/UV-boundary diagnostics, texture-role-aware
processing, dark-detail preservation, alpha/cutout safety, and texel-density
diagnostics — all `FIRST-LOOP` or `FIRST-LOOP (diagnostic)`, consistent with
existing status vocabulary. A short clarifying addition was made to §23.
Appearance transfer, `xatlas`, `Manifold`, skinned-mesh production
simplification, and texture painting remain unchanged (`DEFERRED` /
`OPTIONAL` / `REJECTED` as before). No row was deleted.

### `18_RSP_PROCESSING_IR_AND_TRANSLATION_PIPELINE_CONTRACT.md`
Added §30, clarifying that RSP-7's prepared texture bake is implemented
entirely within existing stages 60/70/80 and that stage 50
(`APPEARANCE_TRANSFER`) remains reserved for its existing, unchanged
purpose. Stage numbering and order (§5), and every stage's responsibilities
(§6), are unchanged — per the task prompt's explicit instruction not to
renumber stages.

---

## 3. What was deliberately NOT done

Per the governing task prompt's non-goals (§24) and this candidate's own
scope:

- no geometry-simplification, texture/palette-processing, or dither code
  was written,
- no bake engine, material-translation, RSP-9/RSP-10 profile-engine,
  `xatlas`/`Manifold`/tangent-regeneration, or appearance-transfer
  implementation was added,
- no dependency (`image-q` or otherwise) was admitted — Source 06 is
  unchanged,
- no Pixel8r or PSX Retro Tools file, code, or derived implementation detail
  was copied into the repository,
- `governance/frozen/rsp-0-v8-freeze1/**` and
  `governance/frozen/rsp-1-v9-freeze1/**` were not modified,
- RSP-5 was not reopened,
- this candidate was not copied into `governance/frozen/**` and is not
  declared canonical or frozen.

---

## CORR1 — Narrow Cross-Reference and Current-State Consistency Correction

**Performed:** 2026-09-23. **Scope:** exactly the 4 findings from independent
review of the pre-CORR1 candidate (digest
`8fe256fc4232d5cb62fac7c3bea8b5ef71da5e4a655bd6de6d46b350fd987681`). This is
a narrow correction pass, not a reopening of the V10 alignment direction:
the accepted candidate ladders, geometry/texture direction, meshoptimizer-
first approach, evidence requirements, texel-density diagnostic direction,
prepared-texture-bake/appearance-transfer-bake distinction, and every other
already-reviewed V10 decision are unchanged by CORR1. RSP-5 was not
reopened; RSP-6/RSP-7 implementation was not started; no dependency was
admitted; neither frozen source directory was touched.

### Finding 1 — `01_RSP_CANONICAL_ROADMAP.md`: incorrect PD cross-references in the V10 RSP-6 alignment note

- **2A:** the candidate-ladder/simplification-policy sentence cited
  `Source 05 PD-051, PD-052`. PD-052 is Prepared Texture Bake vs.
  Appearance-Transfer Bake — it does not govern RSP-6 geometry candidate
  ladders. Corrected to `PD-051, PD-057` (PD-051 for candidate-ladder
  methodology, PD-057 for the meshoptimizer-first/second-simplifier-evidence
  policy the same sentence also describes).
- **2B:** the `Geometry Precision` vs. runtime-presentation distinction
  cited `Source 05 PD-053`. PD-053 governs appearance-transfer promotion,
  not this distinction. Corrected to `Source 05 PD-056` (baked/preview/
  runtime separation), retaining the already-correct `Source 19 §15`
  presentation-boundary reference alongside it.
- No roadmap semantics were changed — only the two references.

### Finding 2 — `02_RSP_CURRENT_PROJECT_STATE.md`: meshoptimizer reference and wording

- **3A:** the "meshoptimizer-first geometry-translation policy" bullet in
  §4 cited `PD-051` and stated the policy was "reinforced, not newly
  adopted." Corrected the reference to `PD-057` and corrected the wording:
  meshoptimizer was already an existing core technical direction/candidate
  under V8/V9 (unaffected); V10's PD-057 is what newly sharpens that into
  the explicit policy of exhausting meshoptimizer's current capability
  surface before proposing a second production simplifier. The bullet no
  longer claims the specific "meshoptimizer-first before a second
  simplifier" policy itself predates this candidate.
- **3B:** risk item 6 in §6 cited `PD-051, PD-054` for both "a second mesh
  simplifier" and "a new palette/quantization dependency" in one clause.
  Split and corrected: a second production mesh simplifier is now governed
  by `PD-057`; a new palette/quantization dependency is now attributed to
  Source 06's dependency-admission contract and the Source 09 §4A research/
  admission boundary, not a PD reference — no new product decision was
  invented. PD-054 (proprietary-research-tool posture) was removed from
  this item as not relevant to it; it remains correctly cited elsewhere
  (risk item 7, concerning Pixel8r/PSX Retro Tools).

### Finding 3 — `08_RSP_CURRENT_MILESTONE.md`: stale current-state header

The document's own top metadata header (above the "Reading guide") still
carried V9 promotion-preparation-era values left over from the frozen V9
text this candidate was copied from: current canonical authority stated as
`RSP-SOURCES-V8-FREEZE1`, RSP-1 stated as current/open, RSP-2 stated as
becoming active upon promotion. This contradicted the candidate's own body
content (§§13-17), which correctly described V9-FREEZE1 as canonical and
RSP-0–RSP-5 as closed. Corrected the header to state directly:
source-set revision `RSP-SOURCES-V10-RSP6-7-ALIGNMENT-CANDIDATE` (status:
candidate, not canonical); current canonical authority
`RSP-SOURCES-V9-FREEZE1`; RSP-0 through RSP-5 `CLOSED / PASS`; current
active phase RSP-6/RSP-7 source-alignment/pre-implementation; RSP-6
implementation `NOT YET AUTHORIZED`; RSP-7 implementation
`NOT YET AUTHORIZED`. A CORR1 note was appended to the end of the existing
V10 reading-guide addendum explaining the fix. **§§1-12, both historical
Closure Records, and the pre-existing reading-guide text were not rewritten
or "modernized" — only the top current-state header block and the
addendum's appended note changed.**

### Finding 4 — `15_RSP_FEATURE_INVENTORY_AND_SCOPE_MATRIX.md`: ambiguous texel-density rows

§8 carried two adjacent rows — "texture-density diagnostics | PRODUCTION"
and "texel-density diagnostic (UV area vs. texture resolution) | FIRST-LOOP
(diagnostic-only)" — that could be misread as duplicate, contradictory
maturity assignments for the same capability. The FIRST-LOOP diagnostic was
**not removed**. Instead: the PRODUCTION row was renamed to "texture-density
consistency reporting (cross-asset/library)" and its notes clarified to
describe a broader capability — comparing density across related assets,
project/library-level consistency analysis, production-scale reporting/
normalization guidance — explicitly not required for the first RSP-7 loop.
The FIRST-LOOP row's notes were clarified to describe a narrower,
per-candidate, read-only diagnostic (UV area vs. texture resolution;
evidence for candidate selection/information-budget review; Source 11
§35B) with no UV-repacking, no density enforcement, and no cross-library
normalization system. Neither row now reads as a duplicate of the other,
and no UV-repacking or enforcement mechanism was introduced.

### Digest impact

Correcting Sources 01, 02, 08, and 15 changed their per-file SHA-256
digests and therefore the aggregate candidate digest. The pre-CORR1
aggregate digest (`8fe256fc4232d5cb62fac7c3bea8b5ef71da5e4a655bd6de6d46b350fd987681`)
is retained in `SOURCE-SET-IDENTITY.md` as historical/superseded CORR1
audit-trail evidence only and must not be read as the current candidate
digest. The current, post-CORR1 aggregate digest is
`ef30b4847c61413eb2d776a25708314068e2c49634501384675bdb6dd0c7afb4` — see
`SOURCE-SET-IDENTITY.md` and `RSP-6-7-ALIGNMENT-MECHANICAL-VALIDATION.md`
for the full recomputation.

### What CORR1 deliberately did not do

- did not redesign or reopen the V10 alignment direction,
- did not reopen RSP-5,
- did not start RSP-6 or RSP-7 implementation,
- did not admit any dependency,
- did not modify either frozen source directory,
- did not edit any source other than 01, 02, 08, 15,
- did not make stylistic cleanups outside the 4 findings above,
- did not rewrite Source 08's historical §§1-12 body or either Closure
  Record.

---

## CORR2 — Narrow Residual Cross-Reference Correction

**Performed:** 2026-09-23. **Scope:** the CORR1 candidate
(digest `ef30b4847c61413eb2d776a25708314068e2c49634501384675bdb6dd0c7afb4`)
passed substantive architectural review; that review returned 5 narrow
residual cross-reference findings, all confined to Sources 01 and 02. This
is not a reopening of the V10 alignment direction, of CORR1's own findings,
or of any accepted product decision: candidate ladders, geometry/texture
direction, meshoptimizer-first approach, evidence requirements,
texel-density diagnostic direction, prepared-texture-bake/appearance-
transfer-bake distinction, and every other already-reviewed decision are
unchanged. RSP-5 was not reopened; RSP-6/RSP-7 implementation was not
started; no dependency was admitted; neither frozen source directory was
touched.

### Finding 1 — `01_RSP_CANONICAL_ROADMAP.md`: Source 08 section references pointed at the wrong sections

Source 08's V10 additions are §13 (closure pointer), §14 (this
source-alignment phase's own contract), §15 (bake-semantics boundary), §16
(RSP-6 proposed boundary, with §16.1-§16.5 subsections), and §17 (RSP-7
forward boundary, with §17.1-§17.5 subsections) — not one flat §14 covering
everything RSP-6/RSP-7-related. Three references in Source 01 pointed at
§14 (the phase-contract section) when they meant a more specific §16/§16.4
section:

- the RSP-6 note's candidate-ladder/geometry-policy sentence: `Source 08
  §14` → `Source 08 §16` (§16 = "RSP-6 — Static Geometry Translation —
  Proposed Boundary", the section that actually anchors this sentence).
- the RSP-6 note's tangent-regeneration/skinned-mesh-simplification/UV-
  regeneration/topology-repair/appearance-transfer deferral sentence:
  `Source 08 §14` → `Source 08 §16.4` (§16.4 = "Proposed Forbidden Work
  (explicit deferrals — unchanged by this candidate)", the section that
  actually lists these deferrals).
- the RSP-15 note's "every deferral listed in Source 08 §14" → `Source 08
  §16.4`, for the same reason.

No roadmap semantics were changed — only the three references.

### Finding 2 — `01_RSP_CANONICAL_ROADMAP.md`: prepared-texture-bake reference pointed at role-aware processing instead of the bake definition

The RSP-7 note's sentence defining **prepared texture bake** output
(resize/resample, mask alignment, palette/quantization, masked modulation,
dithering, alpha-safe finalization on a texture's existing UV/topology)
cited `Source 11 §35A`. Source 11 §35 is "Prepared Texture Bake —
Definition and Scope"; §35A is the separate "Texture Role-Aware
Processing" section. The sentence is purely definitional and does not
itself invoke role-awareness, so the reference was corrected to `Source 11
§35`. (The RSP-7 note's other, later §35A citation — for the
texture-role-aware-processing sentence itself — was already correct and is
unchanged.) The actual bake boundary was not changed.

### Finding 3 — `01_RSP_CANONICAL_ROADMAP.md`: RSP-7 forbidden-work exclusion cited the wrong authority

The RSP-7 note's closing sentence excluding geometry-derived masks
(curvature/AO/position bakes), full material flattening, automatic face
detection, and manual texture painting from the first loop cited `Source
05 PD-051`. PD-051 is candidate-ladder methodology and does not govern
these exclusions. Corrected to `Source 08 §17.4` ("Proposed Forbidden Work
(explicit deferrals — unchanged by this candidate)" for RSP-7), which is
the section that actually lists them as deferred. The existing `Source 11
§§32-35` reference was retained alongside it, since those sections
(dark-detail preservation, alpha/cutout safety, mask-driven local
retroization, prepared-bake definition) genuinely support the quality/bake
semantics the exclusion sentence draws its contrast against. No new
product decision was invented.

### Finding 4 — `02_RSP_CURRENT_PROJECT_STATE.md`: reference to a nonexistent Source 08 §18

The header's "see Source 08 §13-§18" implied a §18 that does not exist —
Source 08's V10 numbered sections run §13 through §17, followed by an
unnumbered "Source-Alignment Candidate Record". Corrected to "see Source 08
§13-§17". Source 08 itself was not renumbered or otherwise touched by
CORR2.

### Digest impact

Correcting Sources 01 and 02 changed their per-file SHA-256 digests and
therefore the aggregate candidate digest. The post-CORR1/pre-CORR2
aggregate digest
(`ef30b4847c61413eb2d776a25708314068e2c49634501384675bdb6dd0c7afb4`) is
retained in `SOURCE-SET-IDENTITY.md` as historical/superseded CORR2
audit-trail evidence only and must not be read as the current candidate
digest. The current, post-CORR2 aggregate digest is
`3599d01d9ea20a3be29ac7ac9829b1d12fa61a62f38b0a11fee046c0644678c5` — see
`SOURCE-SET-IDENTITY.md` and `RSP-6-7-ALIGNMENT-MECHANICAL-VALIDATION.md`
for the full recomputation. Sources 08 and 15 — corrected by CORR1 — were
re-verified byte-identical to their post-CORR1 values; CORR2 did not touch
them.

### What CORR2 deliberately did not do

- did not redesign or reopen the V10 alignment direction,
- did not reopen any CORR1 finding or any already-accepted product
  decision,
- did not reopen RSP-5,
- did not start RSP-6 or RSP-7 implementation,
- did not admit any dependency,
- did not modify either frozen source directory,
- did not edit any source other than 01 and 02,
- did not make unrelated wording cleanup,
- did not renumber Source 08 or any other source.
