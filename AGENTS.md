# AGENTS.md — RetroStage Prep cross-agent operating contract

This is the single operating contract for every coding agent working in this
repository (ChatGPT / Codex, Claude Code, and any future agent). Claude Code
loads it via `CLAUDE.md`. If you are an agent and have not read this file, stop
and read it now.

It does not replace the canonical sources; it tells you how to work within them.

---

## 1. Authority order (highest wins)

Authority order is self-activating on the same one condition as §2's
milestone status: whether the V9 promotion commit
(`governance/frozen/rsp-1-v9-freeze1/` plus the repository-transition
files) has been successfully pushed and the remote `main` SHA
independently verified (corrected by RSP-1F-CORR4 — a prior version of
this section ranked prepared, non-canonical V9 above canonical V8
unconditionally, before the verified promotion gate had run). **That V9
push has since completed** (see §2 below) — the "once verified" list
immediately below is the current, active V8/V9 order; the V10 promotion
layer further below it has since completed as well (see below) and is
now also active.

**Until that V9 push** (historical; already resolved, preserved as
evidence — not the active order any more):

1. Frozen V8 canonical Sources `00–19` — `governance/frozen/rsp-0-v8-freeze1/00..19_*.md`
   — current canonical authority.
2. V8's own source-set identity & closure evidence —
   `governance/frozen/rsp-0-v8-freeze1/SOURCE-SET-IDENTITY.md`,
   `RSP-0-FREEZE1-CLOSURE-REPORT.md`, `SOURCE-MANIFEST.tsv`.
3. `PROJECT-STATE.md` (repo root)
4. The currently authorized GitHub Issue / task
5. UI/UX Design Pack V1 — `design/uiux/v1/` (non-canonical, source-aligned guidance)
6. Existing repository implementation

(Final V9 canonical Sources `00–19` — revision `RSP-SOURCES-V9-FREEZE1`,
accepted by the owner 2026-09-12 after independent review PASS, prepared
under RSP-1F and at the time located at
`governance/candidates/source-set-v9-freeze1-promotion-prep/` — were the
accepted RSP-1 alignment basis and final promotion-prep content, but did
**not** outrank V8 until the mechanical archival into
`governance/frozen/rsp-1-v9-freeze1/` and the verified push both
completed, which they since have.)

**Once that exact promotion commit is verified on `origin/main`** (this
same list took effect with no further edit to this file needed; ordering
of the top three levels corrected by RSP-1F-CORR5 — V9's own identity/
closure evidence outranks immutable V8 predecessor evidence, not the
other way around) — **this is the current, active V8/V9 order, effective
now, and the base that the V10 promotion layer below is layered on top
of:**

1. Final V9 canonical Sources `00–19` — revision `RSP-SOURCES-V9-FREEZE1`,
   now at `governance/frozen/rsp-1-v9-freeze1/00..19_*.md`.
2. V9 source-set identity & RSP-1 closure evidence — now at
   `governance/frozen/rsp-1-v9-freeze1/` — `SOURCE-SET-IDENTITY.md`,
   `RSP-1-FREEZE1-CLOSURE-REPORT.md`, `SOURCE-MANIFEST.tsv`.
3. Frozen V8 canonical Sources `00–19` —
   `governance/frozen/rsp-0-v8-freeze1/00..19_*.md` — immutable predecessor
   evidence. Six of its twenty sources (`02, 03, 06, 07, 08, 09`) are
   superseded in content by V9 above; the remaining fourteen are carried
   forward byte-identical and are still V9's own current text for those
   sources; V8's own identity/closure evidence in
   `governance/frozen/rsp-0-v8-freeze1/` remains as predecessor record.
4. `PROJECT-STATE.md` (repo root)
5. The currently authorized GitHub Issue / task
6. UI/UX Design Pack V1 — `design/uiux/v1/` (non-canonical, source-aligned guidance)
7. Existing repository implementation

---

**V10 promotion layer (added by the V10 promotion filesystem-preparation
task):** authority order was further self-activating on a second,
independent condition layered on top of the resolved V8/V9 order above:
whether the V10 promotion commit (`governance/frozen/rsp-6-v10-freeze1/`
plus the repository-transition files) has been successfully pushed and
the remote `main` SHA independently verified. **That V10 push has since
completed** (promotion commit `a67a7719771591a1fe04f2e8b6c5c23b7c83e237`, parent `1c10176da18de33f4bf485e0696ddcec5ab0f83e`; see §2 below)
— the "once verified" list immediately below is the current, active
order.

**Until that V10 push** (historical; already resolved, preserved as
evidence — not the active order any more):

1–7 as listed immediately above (V9 canonical, V8 predecessor, etc.),
unchanged.

(Final V10 canonical Sources `00–19` — revision `RSP-SOURCES-V10-FREEZE1`,
accepted by the owner 2026-09-23 after final independent review PASS on
the corrected `RSP-SOURCES-V10-RSP6-7-ALIGNMENT-CANDIDATE` (CORR1, CORR2)
— is the finalized identity of that accepted RSP-6/RSP-7 alignment basis.
Its promotion-prepared content was reviewed at
`governance/candidates/source-set-v10-freeze1-promotion-prep/` and was
mechanically archived, byte-for-byte, into
`governance/frozen/rsp-6-v10-freeze1/` by the V10 promotion
filesystem-preparation task. That archival alone did **not** by itself
make it outrank V9 — the owner-authorized commit, strict `pnpm validate`
PASS, and verified push all needed to complete first, which they since
have (see `governance/verification/RSP-6-AUTHORIZATION-DIGEST-VERIFICATION.md`
for what is independently re-confirmable from a sandboxed session versus
what is recorded from the owner's own Windows-native execution).)

**Once that exact V10 promotion commit is verified on `origin/main`**
(this same list took effect with no further edit to this file needed)
— **this is the current, active order, effective now:**

1. Final V10 canonical Sources `00–19` — revision `RSP-SOURCES-V10-FREEZE1`,
   now at `governance/frozen/rsp-6-v10-freeze1/00..19_*.md`.
2. V10 source-set identity & RSP-6-authorization evidence — now at
   `governance/frozen/rsp-6-v10-freeze1/` — `SOURCE-SET-IDENTITY.md`,
   `RSP-SOURCES-V10-FREEZE1-PROMOTION-PREP-REPORT.md`, `SOURCE-MANIFEST.tsv`.
3. Final V9 canonical Sources `00–19` —
   `governance/frozen/rsp-1-v9-freeze1/00..19_*.md` — immutable predecessor
   evidence. Eight of its twenty sources (`01, 02, 05, 08, 09, 11, 15, 18`)
   are superseded in content by V10 above; the remaining twelve are
   carried forward byte-identical and are still V10's own current text for
   those sources; V9's own identity/closure evidence in
   `governance/frozen/rsp-1-v9-freeze1/` remains as predecessor record.
4. Frozen V8 canonical Sources `00–19` — further predecessor evidence,
   unchanged from above.
5. `PROJECT-STATE.md` (repo root)
6. The currently authorized GitHub Issue / task
7. UI/UX Design Pack V1 — `design/uiux/v1/` (non-canonical, source-aligned guidance)
8. Existing repository implementation

If a lower level contradicts a higher level, the higher level wins, under
whichever of the states above currently applies. If implementation
reveals a genuine contradiction *inside* the frozen sources, raise it as a
**source-alignment issue** for the owning milestone / change-control
path — never edit frozen governance to make the contradiction go away.

## 2. Milestone status

- **RSP-0 — Canonical Source Foundation: `CLOSED / PASS / FROZEN`** (revision
  `RSP-SOURCES-V8-FREEZE1`). Do not reopen it for ordinary implementation detail.
- **RSP-1 — Repository Bootstrap: `CLOSED / PASS / PUSHED`.** Independent
  review PASS and explicit owner acceptance of the RSP-1 alignment basis
  (`RSP-SOURCES-V9-FREEZE1`) occurred 2026-09-12, authorizing final V9
  promotion preparation. The verified-push condition below has since been
  met: the promotion commit containing `governance/frozen/rsp-1-v9-freeze1/`
  plus the repository-transition files was pushed and the remote `main` SHA
  independently verified. `RSP-SOURCES-V9-FREEZE1` is current canonical
  authority (§1's "once verified" ordering applies). The physical
  repository/toolchain/shell/contracts baseline RSP-1 established remains
  exactly as recorded and is not touched by later milestones. Do not reopen
  RSP-1 for ordinary implementation detail.
  - *Historical closure-gate mechanism (preserved as evidence; already
    resolved, not re-evaluated going forward):* effective status was
    self-activating on one condition — whether the promotion commit
    containing `governance/frozen/rsp-1-v9-freeze1/` plus the
    repository-transition files had been successfully pushed and the remote
    `main` SHA independently verified. Before that push, current canonical
    authority was `RSP-SOURCES-V8-FREEZE1` and RSP-1 was
    `OPEN / PROMOTION-PREPARED`. That condition is now met.
- **RSP-2 — Dependency Admission and Security Baseline: `CLOSED / PASS / PUSHED`.**
  Scope was defined by Source 01. All six sub-milestones are closed and
  pushed:
  - RSP-2A — Electron security boundary
  - RSP-2B — dependency/native admission baseline
  - RSP-2C — untrusted-input boundary
  - RSP-2D — bounded worker foundation
  - RSP-2E — asset-semantics/preservation baseline
  - RSP-2F — cache/invalidation/workspace-storage baseline
  Full native validation at repository HEAD is PASS: frozen V8 verification,
  canonical V9 verification, dependency/native baseline, typecheck, lint,
  250/250 tests, build, and remote convergence. Babylon.js remains **not**
  physically admitted (a source-level candidate only, Source 06 §20) — RSP-2
  did not change that. CSP hardening for the Electron boundary was
  explicitly evaluated during RSP-2 and deferred as **non-blocking
  hardening** for a later focused integration: Source 14 says Electron
  security controls should "evaluate and prefer" CSP, but does not make CSP
  implementation an explicit RSP-2 exit requirement. This is not an open
  RSP-2 item and does not warrant an RSP-2G. Do not reopen RSP-2 for
  ordinary implementation detail.
- **RSP-3 — Prep Canonical Data Foundation: `CLOSED / PASS / PUSHED`.**
  Canonical implementation is in `packages/project-domain` (`PrepProject`,
  source records, recipes, variants, provenance, output manifests); shared
  opaque ID domains are in `packages/contracts` (`src/ids.ts`).
  Deterministic serialization, schema versioning, and round-trip
  parsing/validation all exist. Canonical data remains headless: no
  Babylon.js/React/Electron/native runtime object entered canonical
  project data. RSP-4 functionality (source resource-graph hashing,
  logical content/selection identity, recipe/toolchain/output identity
  generation, and AssetTranslationPlan resolution) was deliberately not
  implemented at this RSP-3 closure commit; it was subsequently
  implemented and promoted by the RSP-4 implementation commit recorded
  under RSP-4 below — RSP-4 functionality is not absent from the
  repository today. Implementation commit:
  `79b846460946f50962abd740aa3d0d5ac7711eb4`. Full native (Windows)
  validation at that commit is PASS: frozen V8 verification, canonical V9
  verification, dependency/native baseline, typecheck, lint, 304/304
  tests, build, and remote convergence. Do not reopen RSP-3 for ordinary
  implementation detail.
- **RSP-4 — Source Identity and Non-Destructive Recipe Foundation:
  `CLOSED / PASS / PUSHED`.** Scope was defined by canonical Source 01.
  Implementation commit: `21ec98a77462e62efff6a4c89ebbdf671f1341ec`
  (`feat(core): establish RSP-4 identity and planning foundation`).
  `packages/translation-core` owns source graph hashing, logical content
  selection identity, recipe identity, source freshness/reference
  decisions, operation classification, and `ResolvedRecipe`.
  `packages/processing-ir` owns deterministic processing stages,
  preconditions, capability resolution, invalidations, technical-repair
  insertion, `AssetTranslationPlan`, `PreviewPlan`,
  `DownstreamSuggestionSet`, toolchain identity, and logical output
  identity. Shared derived-identity brands and operation semantic classes
  live in `packages/contracts`. Implementation detail is documented in
  `docs/architecture/RSP-4_SOURCE_IDENTITY_RECIPE_FOUNDATION.md`. RSP-3's
  persisted schema remained unchanged; no new third-party dependency was
  added; no real GLB/glTF intake, Babylon preview, translation algorithm,
  export, or source mutation was implemented. Full Windows-native
  validation passed with 357/357 tests; remote convergence was verified.
  Do not reopen RSP-4 for ordinary implementation detail.
- **RSP-5 — GLB/glTF Intake, Inspection, and Minimal Source Preview:
  `CLOSED / PASS / PUSHED`.** Scope was defined by canonical Source 01.
  Implementation commit: `8d7afa36d13ccc79689e72029021b1e20113f68f`
  (`Add RSP-5 bounded GLB/glTF preview: multi-buffer subset, budget-aware
  admission, viewport UI fixes`), with a narrow scope-review correction
  commit `a27b799a4394c0fa24bad38c7785ce617c9bf525` (`Untrack
  diag-file-wrapper-check.ts (scope-review correction)`; no functional
  change). `packages/inspection` owns GLB/glTF structural inspection,
  scene-graph/mesh/material/texture/skin/animation inventories, and
  multi-dimensional resource budget estimation. `packages/intake` owns
  source identity/immutability and the large-source admission and
  subset-extraction job pipeline, including the GLB multi-buffer
  consolidation fix (`consolidateBuffersForGlbOutput`) and
  ancestor/skin/joint/skeleton-preserving subset pruning.
  `packages/preview-babylon` owns the Babylon.js preview viewport
  (camera framing, mesh picking, the world-orientation gizmo) and the
  multi-dimensional preview resource budget
  (`DEFAULT_PREVIEW_RESOURCE_BUDGET`; `maxTriangleCount` raised
  2,000,000 -> 3,000,000 on real 2.76M-triangle benchmark evidence,
  every other dimension -- vertex, node, mesh, material, texture,
  aggregate-texture-pixel, estimated-memory -- unchanged).
  `packages/processing-jobs` owns the supporting bounded worker
  infrastructure. `apps/desktop/src/main/preload.cts` was
  narrowed-but-widened from fully capability-empty to exactly one named,
  typed capability (`window.retrostagePrep`), reviewed and
  regression-tested; no raw `ipcRenderer` is exposed. Implementation
  detail is documented in
  `docs/architecture/RSP-5_GLTF_INTAKE_INSPECTION_PREVIEW_PACKAGE_DESIGN.md`
  and `docs/architecture/RSP-5_STEP7_EVIDENCE.md`. Full Windows-native
  validation at `a27b799a4394c0fa24bad38c7785ce617c9bf525` is PASS:
  frozen V9 verification, dependency/native baseline, typecheck, lint,
  765/765 tests, build, post-commit validation, and remote convergence
  (`HEAD == origin/main`), independently re-verified against repository
  evidence including a live Electron check against the real ~87MB /
  2,761,097-triangle production source with source bytes confirmed
  unchanged (SHA-256 identical before/after). Do not reopen RSP-5 for
  ordinary implementation detail.
- **RSP-6 — Static Geometry Translation: `IN PROGRESS / IMPLEMENTED
  THROUGH RSP-6G-E`.** Final independent review returned `FINAL INDEPENDENT
  REVIEW: PASS` on the corrected candidate
  `RSP-SOURCES-V10-RSP6-7-ALIGNMENT-CANDIDATE` (CORR1, CORR2; digest
  `3599d01d9ea20a3be29ac7ac9829b1d12fa61a62f38b0a11fee046c0644678c5`), and
  the owner explicitly accepted it 2026-09-23 as the RSP-6/RSP-7 alignment
  basis, authorizing final V10 promotion preparation. That preparation
  (`RSP-SOURCES-V10-FREEZE1`, digest
  `e31f804a8822245f12f84eb69923f96f37b0556862731ada8dc31e4b7d021036`) was
  mechanically archived into `governance/frozen/rsp-6-v10-freeze1/`, and
  the verified-push condition below has since been met: the promotion
  commit containing that directory plus the repository-transition files
  (`a67a7719771591a1fe04f2e8b6c5c23b7c83e237`, parent `1c10176da18de33f4bf485e0696ddcec5ab0f83e`) was pushed and the remote `main` SHA
  independently verified, with post-commit `pnpm run validate` reported
  PASS (frozen V8/V9/V10 verification, dependency/native baseline,
  typecheck, lint, 770/770 tests, build) — see
  `governance/verification/RSP-6-AUTHORIZATION-DIGEST-VERIFICATION.md` for
  exactly what this repository's own sessions can and cannot independently
  re-confirm from a sandboxed shell versus what is recorded from the
  owner's Windows-native execution. `RSP-SOURCES-V10-FREEZE1` is current
  canonical authority (§1's "once verified" ordering applies).

  Authorization has since been partially implemented, in slices (scope
  defined by Source 08 §16). **RSP-6A — Geometry Semantics & Eligibility**,
  **RSP-6B — Normalization & Safe Technical Repair**, **RSP-6C — Static
  Geometry Candidate Core**, **RSP-6D — Geometry Candidate Ladder**,
  **RSP-6E — Preservation Diagnostics & Gates**, and **RSP-6F — Tangent
  Correctness & MikkTSpace Interoperability** are each `CLOSED / PASS /
  PUSHED`. RSP-6E is at pushed and remote-converged commit
  `6cd552dee091d67dba1d5487a533893755c7c1cd` (`feat(geometry): add RSP-6E
  preservation diagnostics and gates`), reported Windows-native
  validated: frozen V8/V9/V10 verification, dependency/native baseline,
  build, typecheck, lint, 1175/1175 tests, renderer build, post-commit
  validation, push, and remote convergence all PASS. The latest completed
  slice before RSP-6G-A, RSP-6F, is at pushed and remote-converged commit
  `1ea73517ec761ca44ad15a7e2df58c6f00851c32` (`feat(geometry): complete
  RSP-6F precision pipeline`, parent
  `46a6ca4475e98fd393bafe99cf9e4ed4e16f7867`), independently reviewed PASS
  on an exact 74-path promotion scope, and reported Windows-native
  validated: frozen V10 verification, dependency/native baseline, build,
  typecheck, lint, 1510/1510 tests, renderer build, post-commit
  validation, push, and remote convergence all PASS.

  **RSP-6G-A — Measurement Harness + Geometry Calibration Corpus** is
  `CLOSED / PASS / PUSHED`. It is the first, measurement-only slice of
  RSP-6G (tooling under `tools/geometry-calibration/`; no production
  geometry behavior, package source, desktop source, dependency,
  lockfile, or frozen-source change). It is at pushed and
  remote-converged commit `a404162156b385800d19023e5bb2dc2f10d15610` (`test(geometry): establish
  RSP-6G-A calibration harness`, parent
  `a82fb8018265e511b5d1136ae1ae7bc22ebd777e`), independently reviewed
  PASS (implementation review and CORR1 review) on an exact 48-path
  promotion scope, and reported Windows-native validated: frozen V10
  verification, dependency/native baseline, build, typecheck, lint,
  1677/1677 tests, renderer build, post-commit validation, push, and
  remote convergence all PASS. The standard calibration run is
  deterministic (run-twice logical projections equal, logical digest
  `aff97c42be5cbef2cfaca1e3de17930e49fec907c7de1ba28d2482d6891f656f`).
  The corrected M7 execution-budget independence rule is: zero
  successful comparisons is `INSUFFICIENT_EVIDENCE`; no M7 measurement in
  a run is `NOT_MEASURED`; at least one comparison with every compared
  candidate equal is `INDEPENDENT`; an actual successful-output mismatch
  is `NEW IDENTITY ISSUE` (hard stop). A manual desktop smoke after CORR1
  passed (the Electron app launched, a real GLB/glTF imported and
  rendered, mesh/material/texture inspection and selection worked, no
  freeze or crash observed). Detail lives in
  `docs/architecture/RSP-6G-A_MEASUREMENT_HARNESS.md` and
  `docs/architecture/RSP-6G-A_MEASUREMENT_EVIDENCE.md`.

  **RSP-6G-B - Canonical Geometry Completeness** (RSP-6G-B1 asset-safe
  cleanup / prune / dedup and RSP-6G-B2 static geometry attribute
  quantization) is `CLOSED / PASS / PUSHED`. It is at pushed and
  remote-converged commit `145a96563185646a3ad80b1d15d2b7a6f6039a2c`
  (`feat(geometry): complete RSP-6G-B geometry completeness`, parent
  `5e7a271b8aa115f549f62666e6312c1447ec46e0`) on an exact 60-path
  promotion scope (27 tracked-modified + 33 new files: geometry and
  intake sources and tests, the `tools/geometry-calibration/` completeness
  harness, package test-script wiring with its canonical wiring test, and
  `docs/architecture/RSP-6G-B_CANONICAL_GEOMETRY_COMPLETENESS.md`). The
  original independent review found two blockers (B1 cross-resource
  accessor aliasing; same-stage execution order not matching the resolved
  plan); both were corrected in CORR1 and the independent CORR1 review
  returned PASS. Final pre-stage native validation PASS and
  post-implementation-commit validation PASS: frozen V8/V9/V10
  verification (V10 digest unchanged), dependency/native baseline, build,
  typecheck, lint, 1945/1945 tests, renderer build; push PASS and remote
  convergence PASS (`HEAD == origin/main`). No dependency, `pnpm-lock.yaml`,
  frozen-source or `apps/desktop` change; source immutability preserved.
  Durable rules: (1) B1 alias safety: asset-safe cleanup never creates
  new shared ownership for accessors that downstream geometry processing
  may mutate independently; primitive attribute, index and morph-target
  attribute accessor dedup that would do so is `NOT_PROVEN_SAFE` with
  `DOWNSTREAM_MUTATION_ALIASING_HAZARD`, while read-only resource dedup
  (exact-duplicate images, animation sampler input/output, skin
  inverse-bind matrices) remains `AUTO_SAFE`. (2) B operation-order
  truth: Stage 30 runs `AssetSafeCleanup` before `SimplifyMesh`, Stage 40
  runs `QuantizeGeometryPositions` before `QuantizeGeometryAttributes`;
  an invalid authored order fails closed with `INVALID_OPERATION_ORDER`
  before worker dispatch, is never silently reordered, and the generic
  processing-ir planner is unchanged. (3) Exactly one final
  `RegenerateTangents` after the final invalidator; the tangent truth
  table and implementation version are unchanged. (4) Identity chain
  unchanged (`RecipeHash` -> `ToolchainIdentity` ->
  `LogicalOutputIdentity`, no new hash); B1 capability remains
  `rsp6g-b1-asset-safe-cleanup-v1` and B2 remains
  `rsp6g-b2-attribute-quantizer-v1` (no v2 was ever promoted). The legacy
  RSP-6G-A standard calibration digest is unchanged
  (`aff97c42be5cbef2cfaca1e3de17930e49fec907c7de1ba28d2482d6891f656f`);
  the B completeness run is deterministic (run-twice equal, logical digest
  `2ab5e62fd8dac4b9fb4f212de8d24b57a52d5312120943a064489583e91fe471`).
  Detail lives in
  `docs/architecture/RSP-6G-B_CANONICAL_GEOMETRY_COMPLETENESS.md`.

  **RSP-6G-C - Preservation and Policy Mechanics** is `CLOSED / PASS /
  PUSHED`. It is at pushed and remote-converged commit
  `8fd78e04322dbef29aa9a178b177120f6de42174` (`feat(geometry): complete
  RSP-6G-C preservation policy mechanics`, parent
  `f7221aa8df9e03b0174703f627d4c8af1ce6275c`) on an exact 62-path promotion
  scope (29 tracked-modified + 33 new files: geometry and intake sources and
  tests, the tools/geometry-calibration/ policy-mechanics harness, package
  test-script wiring with its canonical wiring test, and
  docs/architecture/RSP-6G-C_PRESERVATION_POLICY_MECHANICS.md),
  independently reviewed PASS / READY FOR PROMOTION. Final pre-stage native
  validation PASS and post-implementation-commit validation PASS: frozen
  V8/V9/V10 verification (V10 digest unchanged), dependency/native baseline
  (49 direct / 7 native-WASM, unchanged), build, typecheck, lint, 2127/2127
  tests, renderer build, git diff --check; push PASS and remote convergence
  PASS (HEAD == origin/main). No dependency, pnpm-lock.yaml,
  packages/processing-ir, frozen-source or apps/desktop change; source
  immutability preserved. Mechanics only: no calibrated numbers, tier
  tables, recommendation/disposition evaluator or auto-adoption.
  Durable rules: (1) Geometry Preservation Reference View Rig rsp6g.gpvr.v1:
  10 deterministic orthographic views (six axis-aligned, four fixed
  oblique), no Babylon/lighting/UI; the rig version lives in versioned
  viewIds/provenance and the generated reference-view material participates
  in RecipeHash, so the rig is not a separate ToolchainIdentity capability.
  (2) Preservation evaluator geometry-preservation-evaluator-v2 -> v3 and
  evaluation shape rsp6e.geometryCandidatePreservationEvaluation.v1 -> v2;
  four new gate dimensions (introduced geometry degeneracy, collapsed
  retained protected edges, NORMAL quantization deviation, introduced UV
  degeneracy); gateCoverage (configuredKinds, evaluatedKinds,
  unmeasuredKinds, isEmpty) is pure evidence and does not redefine
  gateStatus; legacy empty/partial gate semantics are intact; a
  full-coverage new-recipe gate-policy builder exists. (3) DF-1: topology
  target resolution uses the exact prepared triangle count (the inspection
  count is not authoritative); NO_REDUCTION_NEEDED is explicit; a
  prepared-basis mismatch is NOT_EVALUATED + PREPARED_BASIS_MISMATCH with no
  retry, silent clamp or target recomputation (fail-closed). (4) DI-1:
  precision-only candidate execution is real; it skips SimplifyMesh and uses
  the existing NO_TOPOLOGY_REDUCTION Stage-40 path (no fake
  preparedTriangleCount - 1 micro-reduction). (5) Orientation/sliver
  diagnostics remain harness evidence only; they are not production gate
  constraints.
  Identity truth (intentional, versioned evolution, not a regression):
  unchanged legacy recipe JSON keeps its RecipeHash; evaluator v3
  intentionally changes ToolchainIdentity and therefore
  LogicalOutputIdentity for preservation-evaluated work. The historical
  evaluator-v2 digests reproduce exactly only when evaluator v2 is
  explicitly pinned: RSP-6G-A standard
  aff97c42be5cbef2cfaca1e3de17930e49fec907c7de1ba28d2482d6891f656f, RSP-6G-B
  completeness
  2ab5e62fd8dac4b9fb4f212de8d24b57a52d5312120943a064489583e91fe471. The live
  evaluator-v3 digests are A
  e224a75bb71897fdcacb5f10caca4e159e53b89515608e9c1fca573719683816 and B
  5daff1e9b531730bcdd17adf3eef3aa9fc761a80632f4c93218d35ac3d0de502; the
  compatibility review found 0 non-identity historical differences. The
  'unchanged' RSP-6G-A digest statement in the RSP-6G-B record describes the
  evaluator-v2 era: do NOT restore the old raw digests under evaluator v3
  and do NOT pin production to evaluator v2.
  C policy-mechanics evidence is deterministic on the validated platform
  only (run-twice EQUAL): smoke
  e57859a7316cfa585d029d495aa63dd4a397252d8e996fa5102bba38401366aa, standard
  3c45c1923484a50c72c4d472f46c2621712197ddc62eb2ce5b03d933cba97ea8; no
  universal cross-platform bitwise determinism is claimed.
  Non-blocking carry-forward (inputs to later calibration/policy work, not
  solved here): UV-less geometry can fail the full-coverage builder with
  PRESERVATION_INPUT_UNAVAILABLE under the current UV-seam preservation
  requirement; near-sliver evidence is not a production gate; the 1e-12
  exact-degeneracy epsilon can miss near-zero needle triangles; thin-region
  raster evidence is noisy at low raster sizes; DF-1 currently resolves
  against the pre-B1-cleanup prepared Document; calibrated numeric limits
  are not chosen yet. Detail:
  docs/architecture/RSP-6G-C_PRESERVATION_POLICY_MECHANICS.md.

  **RSP-6G-D - Bounded Geometry Calibration** is `CLOSED / PASS / PUSHED`. It
  is at pushed and remote-converged commit
  `c6efc8ffe95962401caa06211faf15301f7856ca` (`feat(geometry): complete
  RSP-6G-D bounded calibration`, parent
  `636c6383699a90dfdb19dd85f379b85eef1e2ca4`) on an exact 74-path promotion
  scope (11 tracked-modified + 63 new files: geometry and intake sources and
  tests, the tools/geometry-calibration/ calibration tooling and evidence,
  package test-script wiring with its canonical wiring test, and
  docs/architecture/RSP-6G-D_BOUNDED_GEOMETRY_CALIBRATION.md plus
  docs/architecture/RSP-6G-D_CALIBRATION_EVIDENCE.md). The initial D review
  found three blockers; the CORR1 correction was independently reviewed
  PASS / READY FOR PROMOTION. Final pre-stage native validation PASS and
  post-implementation-commit validation PASS: frozen V8/V9/V10 verification
  (V10 digest unchanged), dependency/native baseline (49 direct / 7
  native-WASM, unchanged), build, typecheck, lint, 2459/2459 tests, renderer
  build, git diff --check; push PASS and remote convergence PASS (HEAD ==
  origin/main). No dependency, pnpm-lock.yaml, packages/processing-ir,
  apps/desktop, packages/preview-babylon or frozen-source change; source
  immutability preserved.
  Catalog and resolver: the calibrated Geometry Policy Catalog V1
  `rsp6g.geometryPolicyCatalog.v1` has 531 parameters (453 CALIBRATED / 29
  INSUFFICIENT_EVIDENCE / 24 NONE_WITH_EVIDENCE / 25
  UNCHANGED_FROM_EXISTING_WITH_EVIDENCE) and is labelled
  CALIBRATED_ON_RSP6_GEOMETRY_GOLDEN_SUBSET_V1; the pure resolver is
  `rsp6g.geometryPolicyResolver.v1`. The catalog module is GENERATED from
  tools/geometry-calibration/rsp6g-d-calibrated-catalog-evidence.json and is
  never hand-edited. D CORR1 logical digest
  `03f8958cd290fb6ef4494a64a8e64496d80bbbff7e63c6e3211477edf8fdeb1e`;
  catalog projection digest
  `50686582a9754478ff4542816b207cc0dbe5b7dca2e25bae767bbbb6c1628e50`; D
  run-twice EQUAL; budget independence INDEPENDENT (18 compared tiers, 0
  mismatched). Determinism is claimed on the validated platform only. All
  versions stay v1; none of the new version labels enters ToolchainIdentity
  and the RecipeHash tag rsp4.recipeHash.v2 is unchanged.
  CORR1 durable mechanics: (A) mesh-local precision scale-risk evidence
  (`rsp6g.meshLocalPrecisionScaleEvidence.v1`): non-unit or multi-scale
  instances can emit MESH_LOCAL_PRECISION_SCALE_REVIEW_REQUIRED; it is review
  evidence only (no world-space quantizer, no scale-aware calibration) and
  identity is unaffected. (B) heavy-source admission
  (`rsp6g.heavySourceAdmission.v1`): maxSourceBytes is a full-source
  geometry-processing evidence bound; a valid strict governed subset can
  yield DEFER_TO_SUBSET; there is no automatic subset selection or
  execution, and RSP-5 retains subset ownership. (C) information budget
  (`rsp6g.geometryInformationBudget.v1`) carries silhouetteEvidence,
  materialComplexityEvidence and scaleRiskEvidence, distinguishes MEASURED /
  NOT_MEASURED / NOT_APPLICABLE, is diagnostic only, and has no score,
  ranking or recommendation.
  Heavy-source admission numbers are measured, host-specific bounded-policy
  evidence, not product promises and not a universal polygon claim:
  maxSourceBytes 5,610,745; fullEvidenceMaxSourceTriangles 3,024,000;
  fullEvidenceMaxPrimitiveTriangles 200,000;
  reducedEvidenceMaxSourceTriangles 30,240,000;
  reducedEvidenceMaxPrimitiveTriangles 200,000.
  Historical evaluator-v3 digests are unchanged by D: A
  e224a75bb71897fdcacb5f10caca4e159e53b89515608e9c1fca573719683816, B
  5daff1e9b531730bcdd17adf3eef3aa9fc761a80632f4c93218d35ac3d0de502, C smoke
  e57859a7316cfa585d029d495aa63dd4a397252d8e996fa5102bba38401366aa, C standard
  3c45c1923484a50c72c4d472f46c2621712197ddc62eb2ce5b03d933cba97ea8.
  Non-blocking limitations carried forward (not blockers): the golden subset
  is not RSP-19; there is no L2 real-asset closure evidence; owner visual
  review is pending for RSP-6G-F; CLOSE/MID raster policy is
  INSUFFICIENT_EVIDENCE; STATIC_PROP position precision may be
  NONE_WITH_EVIDENCE; some adjacent tiers or precision levels are
  indistinguishable; UV-less geometry still fails closed under full
  coverage; scale risk is review evidence, not scale-aware calibration;
  material complexity may be NOT_MEASURED in the D corpus; OD-040 is not
  closed. Detail:
  docs/architecture/RSP-6G-D_BOUNDED_GEOMETRY_CALIBRATION.md and
  docs/architecture/RSP-6G-D_CALIBRATION_EVIDENCE.md.
  Forward scope only, as recorded at the RSP-6G-D promotion (RSP-6G-E has
  since been implemented; see below): RSP-6G-E was expected to consume the catalog, the
  resolver, gateCoverage and the full-coverage policy, tier and precision
  distinguishability, role and relevance evidence, information-budget
  diagnostics, scale-risk evidence and heavy-admission evidence. This
  promotion implements no candidateDisposition, recommendation, ranking,
  best-candidate selection or automatic adoption.

  **RSP-6G-E - Candidate Disposition and Explicit-Intent Recommendation** is
  `CLOSED / PASS / PUSHED`. It is at pushed and remote-converged commit
  `c8c904bcfdd4d2489060beb913f146df6f864c46` (`feat(geometry): complete
  RSP-6G-E disposition and recommendation`, parent
  `366df483f79e47937ce52da0ac363d5fe4fabbd1`) on an exact 32-path promotion
  scope (10 tracked-modified + 22 new files: geometry candidate-disposition
  and suggestion sources and tests, intake catalog-binding,
  disposition-adapter and ladder-disposition sources and tests with the
  shared D-chain fixture, the tools/geometry-calibration/ E evidence tooling,
  package test-script wiring with its canonical wiring test, and
  docs/architecture/RSP-6G-E_CANDIDATE_DISPOSITION_AND_RECOMMENDATION.md).
  Review history: the initial E review found the calibration-authority
  binding defect; CORR1 bound candidate, recipe and the claimed D resolution;
  CORR2 authenticated the governed D catalog and bound the original explicit
  resolution request to the resolution; CORR3 bound the authenticated
  preparedBounds to the canonical Reference View Rig and to the actual
  resolved recipe; the final CORR3 independent review returned PASS / READY
  FOR PROMOTION; no CORR4 was required. Final pre-stage native validation
  PASS and post-implementation-commit validation PASS: frozen V8/V9/V10
  verification (V10 digest unchanged), dependency/native baseline (49 direct
  / 7 native-WASM, unchanged), build, typecheck, lint, 2675/2675 tests,
  renderer build, git diff --check; push PASS and remote convergence PASS (HEAD ==
  origin/main). No dependency, pnpm-lock.yaml, packages/processing-ir,
  packages/project-domain, packages/workspace-storage, packages/export,
  packages/preview-babylon, apps/desktop or frozen-source change; source and
  candidate immutability preserved.
  Version contract (no bump): candidateDisposition
  `rsp6g.candidateDisposition.v1`; dispositionRules
  `rsp6g.dispositionRules.v2`; selection intent
  `rsp6g.geometrySelectionIntent.v1`; suggestion
  `rsp6g.candidateSuggestion.v1`; catalog-candidate binding
  `rsp6g.catalogCandidateBinding.v1`. The explicit intents are EXACT_TIER,
  PREFER_PRESERVATION and PREFER_ECONOMY. There is no default intent;
  EXACT_TIER has no silent fallback; a recommendation or RECOMMENDABLE
  disposition never adopts a candidate.
  Authority chain: governed D catalog -> explicit original resolution
  request -> pure D resolver / authentic D resolution -> DF-1 ->
  authenticated prepared bounds -> canonical Reference View Rig -> actual
  resolved recipe -> strict parsed intent -> worker execution -> final
  LogicalOutputIdentity -> candidate disposition (-> explicit-intent
  suggestion). E's authenticated preparedBounds are the explicit original
  request bounds, and the one binder entry point refuses any candidate whose
  recipe reference views are not exactly the canonical rig built from them
  (one-ULP mismatch refused).
  D immutability: catalog `rsp6g.geometryPolicyCatalog.v1`, resolver
  `rsp6g.geometryPolicyResolver.v1`, 531 parameters (453 / 29 / 24 / 25),
  catalog projection digest
  `50686582a9754478ff4542816b207cc0dbe5b7dca2e25bae767bbbb6c1628e50` and D
  logical digest
  `03f8958cd290fb6ef4494a64a8e64496d80bbbff7e63c6e3211477edf8fdeb1e` are
  unchanged; E does not recalibrate D.
  E evidence (CORR3 final): standard
  `80c74e0b8287f6e9978c58a7eff0bf8da43d6da94095f5bc47b6e52d7910a197`, smoke
  `111f1fcd2a611bb8bdc7e2b4bfe943512867858fb12cba179f5392eecb36319e`,
  run-twice EQUAL; the real D chain yields 21 authenticated bindings and 16
  dispatched rows (1 RECOMMENDABLE / 12 EVIDENCE_INSUFFICIENT / 3
  NEEDS_HUMAN_REVIEW); damaging RECOMMENDABLE 0; non-canonical-rig
  RECOMMENDABLE 0. Determinism is claimed on the validated platform only.
  Historical evaluator-v3 digests: A
  e224a75bb71897fdcacb5f10caca4e159e53b89515608e9c1fca573719683816 and B
  5daff1e9b531730bcdd17adf3eef3aa9fc761a80632f4c93218d35ac3d0de502 are
  unchanged. C smoke
  e57859a7316cfa585d029d495aa63dd4a397252d8e996fa5102bba38401366aa and C
  standard 3c45c1923484a50c72c4d472f46c2621712197ddc62eb2ce5b03d933cba97ea8
  are historical digests recorded under dispositionRules v1; live C output
  differs from them only at $.provenance.dispositionRulesVersion (v1 -> v2),
  which E advanced deliberately and which is not reverted.
  Non-blocking limitations carried forward (not blockers): L2 real-asset
  closure evidence and owner visual review remain outstanding for RSP-6G-F;
  OD-040 is not closed; D CLOSE/MID raster policy is honestly
  INSUFFICIENT_EVIDENCE; some adjacent tiers or precision levels are
  indistinguishable; UV-less full-coverage geometry fails closed; mesh-local
  scale risk is review evidence, not scale-aware calibration; no universal
  polygon promise is made. Detail:
  docs/architecture/RSP-6G-E_CANDIDATE_DISPOSITION_AND_RECOMMENDATION.md.
  Forward scope only: this promotion implements no adoption, persistence,
  UI, automatic selection or RSP-7 work.

  `RSP-6G-F` is `NEXT / NOT YET IMPLEMENTED` (L2 real-asset closure, owner
  visual review, heavy consolidation and source alignment are its scope and
  none of it is started); `RSP-6G` as a whole and `RSP-6` remain
  `IN PROGRESS` — neither is `CLOSED`. `RSP-7 — Texture and Color
  Translation` remains `NOT YET AUTHORIZED` — it is forward scope only
  (Source 08 §17) and nothing above authorizes it, including the RSP-6F,
  RSP-6G-A, RSP-6G-B, RSP-6G-C, RSP-6G-D and RSP-6G-E completions.
  - *Historical closure-gate mechanism (preserved as evidence; already
    resolved, not re-evaluated going forward):* effective status was
    self-activating on one condition — whether the promotion commit
    containing `governance/frozen/rsp-6-v10-freeze1/` plus the
    repository-transition files had been successfully pushed and the
    remote `main` SHA independently verified. Before that push, current
    canonical authority was `RSP-SOURCES-V9-FREEZE1` and RSP-6 was `NOT
    YET AUTHORIZED`. That condition is now met.

## 3. One active implementation task

Exactly one active implementation task at a time unless the owner explicitly
partitions the work. Each task has an explicit **allowed scope** and **forbidden
scope** recorded at entry. Finish, validate, and close the current task before
starting another.

## 4. Frozen-source protection

`governance/frozen/` is immutable. Never modify, reformat, re-encode, rename, move,
or delete anything under `governance/frozen/rsp-0-v8-freeze1/` (Sources `00–19`,
closure report, identity, manifest, changelogs, historical sets), under
`governance/frozen/rsp-1-v9-freeze1/` (the final V9 Sources `00–19`, closure
report, identity, manifest, changelogs), or, now that the V10 promotion
filesystem-preparation task has archived it, under
`governance/frozen/rsp-6-v10-freeze1/` (the final V10 Sources `00–19`,
promotion-prep report, identity, manifest). The canonical Sources `00–19`
digests must stay reproducible from the repository:

```
V8 (RSP-0, immutable predecessor-of-predecessor evidence): 860fb22101d5a88f6203e91aa128558fb30ede331c949f53e05a009f36bc0bf9
V9 (RSP-1 closed; RSP-SOURCES-V9-FREEZE1; immutable predecessor evidence, superseded by V10 below): 30529dfe364e85afe233757a2be546094be94558d87e4278aaf92df1bdc7fc63
V10 (RSP-SOURCES-V10-FREEZE1; current canonical authority; RSP-6 IN PROGRESS / IMPLEMENTED THROUGH RSP-6G-E; promotion commit a67a7719771591a1fe04f2e8b6c5c23b7c83e237 verified pushed to origin/main): e31f804a8822245f12f84eb69923f96f37b0556862731ada8dc31e4b7d021036
```

(algorithm: SHA-256 over UTF-8 lines `<filename>\t<SHA-256(file)>` for Sources
00–19, sorted by filename, joined with LF, no trailing newline —
`governance/verification/` holds the recorded checks; `.gitattributes` pins
`governance/frozen/rsp-0-v8-freeze1/**`, `governance/frozen/rsp-1-v9-freeze1/**`,
and now `governance/frozen/rsp-6-v10-freeze1/**` as `-text` so bytes never
drift.)

The V10 mechanical archival copy into `governance/frozen/rsp-6-v10-freeze1/`
has now executed (by the V10 promotion filesystem-preparation task), and the
owner-authorized commit, strict `pnpm validate` PASS, and verified push that
transfer canonical *authority* to it have also completed (commit
`a67a7719771591a1fe04f2e8b6c5c23b7c83e237`; see §1/§2) — that directory is frozen/immutable under this
section's protection exactly like `rsp-0-v8-freeze1/` and `rsp-1-v9-freeze1/`
above, now as *current* canonical authority rather than merely archived
evidence. Do not edit, reformat, or "fix" anything inside
`governance/frozen/rsp-6-v10-freeze1/` for any reason, including a review
finding raised after this archival — open a new source-alignment task
instead.
`governance/candidates/source-set-v10-freeze1-promotion-prep/` (the
pre-archival promotion-prep copy) remains present and carries the same
protection, for the same reason V9's own promotion-prep copy did while it
was still the only copy.

## 5. No unrelated refactors

A task — including a bug/correction task — stays narrow. A failing test is not
permission to refactor unrelated packages, add dependencies, change profile
semantics, expand format support, redesign UI, or change the package format.
Open a separate task when the issue is outside the current authority
(Source 04 §11, §14).

## 6. No premature future milestones

Do not build ahead of the authorized milestone. No speculative helper scripts,
no CI before real repository commands and a real toolchain exist, no application
architecture beyond empty governance-required directories, no RetroStage Maker
source changes, no bridge work.

## 7. Dependency & license discipline

- Nothing is "installed" until it is in a committed manifest + lockfile and its
  admission is recorded in Source 06.
- Before first production use of any dependency, run the Source 04 §8 admission
  workflow: exact package + exact version/commit, direct license, transitive
  licenses, bundled binaries, native/WASM artifacts, enabled optional deps,
  attribution obligations, role classification, targeted validation.
- A permissive top-level license is **not** sufficient when transitive or binary
  terms differ. Default-reject AGPL / SSPL-like / non-commercial / no-derivatives
  / unlicensed code (Source 06 §2).
- Native/WASM components get a dedicated review (Source 04 §9, Source 06 §5):
  upstream, build origin, binary identity + SHA-256, platform/ABI, sandbox
  boundary, resource limits, clean-machine load proof. No opaque binary is
  checked in or fetched at runtime without an explicit decision.
- Agent tooling (Serena, Repomix, GitHub MCP, etc.) is **developer/agent
  tooling only** — never add it to RetroStage Prep application/runtime
  dependencies.

## 8. Validation before promotion

Follow the Source 04 §3 task lifecycle: baseline → contract → implement →
targeted validation → affected regression → canonical validation → exact diff
review → independent review when required → stage → commit → post-commit
validation → push when required → source alignment → close.

- A visual/preview result never closes a translation task by itself; structural,
  semantic, metric, preservation and (where relevant) mask/motion/retarget
  evidence are required (Source 04 §5, §7).
- Preview behavior does not prove exported-asset behavior; generic export and
  RetroStage interchange are separate proofs.
- Agent-generated `READY` / `PASS` / `DONE` text is never sufficient on its own
  (Source 04 §15).
- Source files (`02`, `03`, `05`, `06`, `07`, …) are updated **after** an
  implementation change is accepted, from evidence — not before, and not the
  frozen set.

## 9. Git safety

- No destructive Git operations: no `reset --hard`, no `checkout --`/`restore`
  that discards work, no branch deletion, no history rewrite, no `rebase`,
  no `commit --amend` on shared history, no `merge`/`publish` without
  authorization.
- **No force push** (`--force`, `--force-with-lease`) ever, unless the owner
  explicitly authorizes that specific push.
- **No `--no-verify`** and no other bypassing of hooks / checks / signing.
- No pushing, no remote branch changes, no GitHub setting changes, no
  externally-visible Issues/PRs, and no releases without explicit owner
  authorization.
- Commit only reviewed scope: inspect the exact diff, staged files, and
  untracked files; exclude local/generated artifacts. Commit messages name the
  milestone/task, not just "fix". Do not commit at all until the owner asks for
  the baseline commit. Coding agents do not commit/push/reset/rebase/amend
  without explicit authorization (Source 04 §2.15, §12).

## 10. No committed credentials

Never create, print, paste, echo, or commit a token, key, password, OAuth
secret, `.env` value, or `.npmrc`/`.netrc` auth line. Use OS keychain / OAuth /
securely-supplied environment variables. If a task needs a credential you do not
have, stop and ask the owner. `.gitignore` covers the common cases — do not
defeat it.

## 11. Implementation agent ≠ reviewer

The agent that implements a change and the agent that performs the independent
review should preferably be **different agents/sessions**. Independent review is
required wherever Source 04 calls for it (native/WASM, untrusted input, milestone
closure, profile-sensitive quality, source-alignment conflicts).

## 12. Agents are assistants, not authority

Agents may inspect, propose, implement within exact scope, run approved commands,
and produce evidence. Agents must not silently broaden product scope, admit
dependencies, alter licenses, redefine canonical data, change profile meaning,
create a direct RetroStage dependency, or perform unauthorized Git actions.
RetroStage Maker remains the canonical downstream authority; RetroStage Prep must
never depend on it.

---

**Start every repository task by recording baseline evidence** (branch, HEAD,
clean/dirty, untracked, relevant versions, active source/milestone, allowed
paths, forbidden paths) — Source 04 §4.
