# PROJECT-STATE

Machine-readable current-state index. Keep short. Update only from
repository evidence, never from expectation. This file's authority rank
follows `AGENTS.md` §1's post-V10-push ordering (now the active state):
rank 5, below the final V10 canonical sources, the V10 source-set
identity/RSP-6-authorization evidence, the final V9 canonical sources
(now immutable predecessor evidence), and the frozen V8 predecessor
evidence — above any GitHub task. See `AGENTS.md` §1 for the full
authority order and §2 for full milestone-status wording.

```yaml
project: RetroStage Prep

current_canonical_source_set: RSP-SOURCES-V10-FREEZE1
current_canonical_source_digest: e31f804a8822245f12f84eb69923f96f37b0556862731ada8dc31e4b7d021036
frozen_predecessor_source_set: RSP-SOURCES-V9-FREEZE1
frozen_predecessor_source_digest: 30529dfe364e85afe233757a2be546094be94558d87e4278aaf92df1bdc7fc63
frozen_predecessor_of_predecessor_source_set: RSP-SOURCES-V8-FREEZE1
frozen_predecessor_of_predecessor_source_digest: 860fb22101d5a88f6203e91aa128558fb30ede331c949f53e05a009f36bc0bf9
canonical_source_digest_algorithm: "SHA-256 over UTF-8 lines '<filename>\t<SHA-256(file)>' for canonical Sources 00-19, sorted by filename, joined with LF, no trailing newline"

promotion_history: |
  V10 promotion commit a67a7719771591a1fe04f2e8b6c5c23b7c83e237 (parent 1c10176da18de33f4bf485e0696ddcec5ab0f83e)
  was pushed and the remote main SHA independently verified; post-commit
  `pnpm run validate` was reported PASS (frozen V8/V9/V10 verification,
  dependency/native baseline, typecheck, lint, 770/770 tests, build).
  RSP-SOURCES-V10-FREEZE1 is now current_canonical_source_set above,
  superseding RSP-SOURCES-V9-FREEZE1 (now frozen_predecessor_source_set).
  This session independently re-confirmed the V10 digest and its
  byte-for-byte match against governance/candidates/source-set-v10-freeze1-promotion-prep/
  and the local commit's exact SHA/parent from repository evidence; it
  could not independently re-run pnpm validate (no pinned toolchain here)
  or re-verify the push against origin (GitHub unreachable from this
  sandboxed shell, same persistent proxy restriction as before) -- see
  governance/verification/RSP-6-AUTHORIZATION-DIGEST-VERIFICATION.md for
  the exact breakdown of what is independently confirmed here versus
  recorded from the owner's own Windows-native execution.

rsp_0: CLOSED / PASS / FROZEN
rsp_1: CLOSED / PASS / PUSHED
rsp_2: CLOSED / PASS / PUSHED
rsp_2_implementation:
  - "RSP-2A — Electron security boundary (apps/desktop/src/main/security-policy.ts + .test.ts)"
  - "RSP-2B — dependency/native admission baseline (docs/dependency-admission/RSP-2B_DEPENDENCY_BASELINE_ADMISSION.md, third-party/dependency-baseline.json)"
  - "RSP-2C — untrusted-input boundary (docs/security/RSP-2C_UNTRUSTED_INPUT_FILESYSTEM_BASELINE.md)"
  - "RSP-2D — bounded worker foundation (docs/security/RSP-2D_BOUNDED_PROCESSING_JOBS_BASELINE.md, packages/processing-jobs/)"
  - "RSP-2E — asset-semantics/preservation baseline (docs/architecture/RSP-2E_ASSET_SEMANTICS_PRESERVATION_BASELINE.md, packages/asset-semantics/)"
  - "RSP-2F — cache/invalidation/workspace-storage baseline (docs/architecture/RSP-2F_CACHE_INVALIDATION_WORKSPACE_STORAGE_BASELINE.md, packages/workspace-storage/)"
rsp_2_csp_status: NON-BLOCKING deferred hardening — Source 14 says Electron
  security controls should "evaluate and prefer" CSP, not that CSP
  implementation is an explicit RSP-2 exit requirement; CSP was explicitly
  evaluated in the Electron implementation and documented as needing a
  later focused dev/production policy integration. No RSP-2G.
rsp_3: CLOSED / PASS / PUSHED
rsp_3_implementation:
  - "packages/project-domain — canonical PrepProject aggregate: SourceAssetRecord/SourceResourceGraph, Recipe, Variant, ProjectDiagnostic, ProvenanceRecord, PreparedOutputManifest; deterministic serialization; schema versioning; round-trip parsing/validation."
  - "packages/contracts/src/ids.ts — shared opaque canonical ID domains (PrepProjectId, SourceAssetId, SourceGraphId, SourceResourceId, RecipeId, RecipeOperationId, VariantId, ProvenanceId, OutputId, DiagnosticId, ProfileId)."
rsp_4: CLOSED / PASS / PUSHED
rsp_4_implementation:
  - "packages/contracts/src/derived-identity.ts, packages/contracts/src/operation-semantic-class.ts — derived-identity brands (SourceGraphHash, ContentSelectionIdentity, RecipeHash, ToolchainIdentity, LogicalOutputIdentity) and the OperationSemanticClass vocabulary, distinct from RSP-3's record-ID domains."
  - "packages/translation-core — source resource-graph hashing, logical content-selection identity, recipe identity, immutable source/reference (freshness/relink-candidate) policy, operation classification, ResolvedRecipe construction."
  - "packages/processing-ir — deterministic processing stages, precondition model, capability resolution, invalidation tags, technical-repair insertion, toolchain identity, logical output identity, AssetTranslationPlan/PreviewPlan/DownstreamSuggestionSet resolution."
  - "docs/architecture/RSP-4_SOURCE_IDENTITY_RECIPE_FOUNDATION.md — authoritative implementation-detail record, including the independent-review CORR1 correction pass."
active_current_milestone: RSP-6 -- Static Geometry Translation (AUTHORIZED / IN PROGRESS / IMPLEMENTED THROUGH RSP-6G-E; RSP-6G-F NEXT / NOT YET IMPLEMENTED)
rsp_6: IN PROGRESS / IMPLEMENTED THROUGH RSP-6G-E (RSP-6A through RSP-6F, RSP-6G-A, RSP-6G-B, RSP-6G-C, RSP-6G-D and RSP-6G-E CLOSED / PASS / PUSHED; RSP-6G-F NEXT / NOT YET IMPLEMENTED; RSP-7 remains NOT YET AUTHORIZED)
rsp_6g: IN PROGRESS (RSP-6G-A, RSP-6G-B, RSP-6G-C, RSP-6G-D and RSP-6G-E CLOSED / PASS / PUSHED; RSP-6G-F NEXT / NOT YET IMPLEMENTED)
rsp_6ga: CLOSED / PASS / PUSHED
rsp_6gb: CLOSED / PASS / PUSHED
rsp_6gc: CLOSED / PASS / PUSHED
rsp_6gd: CLOSED / PASS / PUSHED
rsp_6ge: CLOSED / PASS / PUSHED
rsp_6gf: NEXT / NOT YET IMPLEMENTED
rsp_7: NOT YET AUTHORIZED
rsp_5: CLOSED / PASS / PUSHED
rsp_5_implementation:
  - "packages/inspection — GLB/glTF structural inspection: scene graph, mesh/material/texture/skin/animation inventories, and multi-dimensional resource budget estimation (triangle/vertex/node/mesh/material/texture/estimated-memory)."
  - "packages/intake — source identity/immutability and the large-source admission job pipeline; ancestor/skin/joint/skeleton-preserving subset extraction with the GLB multi-buffer consolidation fix (consolidateBuffersForGlbOutput) that resolved the real 'GLB must have 0-1 buffers' defect."
  - "packages/preview-babylon — Babylon.js preview viewport (camera framing, mesh picking, world-orientation gizmo) and DEFAULT_PREVIEW_RESOURCE_BUDGET (maxTriangleCount raised 2,000,000 -> 3,000,000 on real 2.76M-triangle benchmark evidence; every other budget dimension unchanged)."
  - "packages/processing-jobs — supporting bounded worker/process infrastructure for large-source and subset-preview processing."
  - "apps/desktop/src/main/preload.cts — preload surface narrowed-but-widened from capability-empty to exactly one named, typed capability (window.retrostagePrep); no raw ipcRenderer exposed. Regression-tested."
  - "docs/architecture/RSP-5_GLTF_INTAKE_INSPECTION_PREVIEW_PACKAGE_DESIGN.md, docs/architecture/RSP-5_STEP7_EVIDENCE.md — authoritative implementation-detail record."
current_implementation_task: none

rsp_2_validated_baseline_head: 1475af33089b82e8ce528e4a8ec820421c65c6b6
  # pushed RSP-2 implementation + validation-evidence baseline immediately
  # before this final closure-state alignment. Not a live "current HEAD"
  # field -- committing this file's own correction necessarily advances
  # HEAD past this SHA, so this records the validated baseline, not "now".
rsp_3_validated_baseline_head: 79b846460946f50962abd740aa3d0d5ac7711eb4
  # pushed RSP-3 implementation commit ("feat(project-domain): establish
  # RSP-3 canonical data foundation"), independently reviewed
  # (implementation review, CORR1, CORR2) and Windows-native validated.
  # Not a live "current HEAD" field -- committing this closure-state
  # alignment necessarily advances HEAD past this SHA, so this records the
  # validated baseline, not "now".
rsp_4_validated_baseline_head: 21ec98a77462e62efff6a4c89ebbdf671f1341ec
  # pushed RSP-4 implementation commit ("feat(core): establish RSP-4
  # identity and planning foundation"), independently reviewed and
  # corrected (CORR1 — derived identity semantics review and targeted
  # correction) and Windows-native validated. Not a live "current HEAD"
  # field -- committing this closure-state alignment necessarily advances
  # HEAD past this SHA, so this records the validated baseline, not "now".
rsp_5_validated_baseline_head: a27b799a4394c0fa24bad38c7785ce617c9bf525
  # pushed and remote-converged (HEAD == origin/main independently
  # verified) RSP-5 state: implementation commit
  # 8d7afa36d13ccc79689e72029021b1e20113f68f plus the narrow scope-review
  # correction commit a27b799a4394c0fa24bad38c7785ce617c9bf525 (untracks
  # an accidentally-committed diagnostic scratch script; no functional
  # change), independently re-verified against repository evidence in a
  # separate final-verification pass and Windows-native validated. Not a
  # live "current HEAD" field -- committing this closure-state alignment
  # necessarily advances HEAD past this SHA, so this records the
  # validated baseline, not "now".
rsp_6e_validated_baseline_head: 6cd552dee091d67dba1d5487a533893755c7c1cd
  # pushed and remote-converged (HEAD == origin/main, reported and this
  # session independently re-confirmed against local repository evidence)
  # RSP-6E implementation commit ("feat(geometry): add RSP-6E
  # preservation diagnostics and gates"), following RSP-6A-RSP-6D
  # (commits 83842c1/06b9169/b8c2f09/8d14d86) plus several narrow
  # RSP-6E correction passes (fixture/lint/production sign-convention
  # corrections) and Windows-native validated. Not a live "current HEAD"
  # field -- committing this closure-state alignment necessarily advances
  # HEAD past this SHA, so this records the validated baseline, not "now".
rsp_6f_validated_baseline_head: 1ea73517ec761ca44ad15a7e2df58c6f00851c32
  # pushed and remote-converged (HEAD == origin/main, independently
  # re-confirmed this session via a fresh `git fetch origin main`)
  # RSP-6F implementation commit ("feat(geometry): complete RSP-6F
  # precision pipeline"), parent 46a6ca4475e98fd393bafe99cf9e4ed4e16f7867,
  # following an independent final review PASS on an exact 74-path
  # promotion scope and Windows-native validated. Not a live "current
  # HEAD" field -- committing this state-sync alignment necessarily
  # advances HEAD past this SHA, so this records the validated baseline,
  # not "now".
rsp_6ga_validated_baseline_head: a404162156b385800d19023e5bb2dc2f10d15610
  # pushed and remote-converged (HEAD == origin/main verified at promotion)
  # RSP-6G-A implementation commit ("test(geometry): establish RSP-6G-A
  # calibration harness"), parent a82fb8018265e511b5d1136ae1ae7bc22ebd777e,
  # following an independent implementation review PASS and an independent
  # CORR1 review PASS on an exact 48-path promotion scope. Not a live
  # "current HEAD" field -- committing this state-sync alignment
  # necessarily advances HEAD past this SHA, so this records the validated
  # baseline, not "now".
rsp_6gb_validated_baseline_head: 145a96563185646a3ad80b1d15d2b7a6f6039a2c
  # pushed and remote-converged (HEAD == origin/main verified at promotion)
  # RSP-6G-B implementation commit ("feat(geometry): complete RSP-6G-B
  # geometry completeness"), parent 5e7a271b8aa115f549f62666e6312c1447ec46e0,
  # following an independent implementation review (two blockers), the
  # CORR1 correction, and an independent CORR1 review PASS on an exact
  # 60-path promotion scope. Not a live "current HEAD" field -- committing
  # this state-sync alignment necessarily advances HEAD past this SHA, so
  # this records the validated baseline, not "now".
rsp_6gc_validated_baseline_head: 8fd78e04322dbef29aa9a178b177120f6de42174
  # pushed and remote-converged (HEAD == origin/main verified at promotion)
  # RSP-6G-C implementation commit ("feat(geometry): complete RSP-6G-C
  # preservation policy mechanics"), parent
  # f7221aa8df9e03b0174703f627d4c8af1ce6275c, following an independent
  # implementation review PASS (PASS / READY FOR PROMOTION) on an exact
  # 62-path promotion scope. Not a live "current HEAD" field -- committing
  # this state-sync alignment necessarily advances HEAD past this SHA, so
  # this records the validated baseline, not "now".
rsp_6gd_validated_baseline_head: c6efc8ffe95962401caa06211faf15301f7856ca
  # pushed and remote-converged (HEAD == origin/main verified at promotion)
  # RSP-6G-D implementation commit ("feat(geometry): complete RSP-6G-D
  # bounded calibration"), parent 636c6383699a90dfdb19dd85f379b85eef1e2ca4,
  # following an independent implementation review (three blockers), the
  # CORR1 correction, and an independent CORR1 review PASS (PASS / READY FOR
  # PROMOTION) on an exact 74-path promotion scope. Not a live "current
  # HEAD" field -- committing this state-sync alignment necessarily advances
  # HEAD past this SHA, so this records the validated baseline, not "now".
rsp_6ge_validated_baseline_head: c8c904bcfdd4d2489060beb913f146df6f864c46
  # pushed and remote-converged (HEAD == origin/main verified at promotion)
  # RSP-6G-E implementation commit ("feat(geometry): complete RSP-6G-E
  # disposition and recommendation"), parent
  # 366df483f79e47937ce52da0ac363d5fe4fabbd1, following an independent
  # implementation review (calibration-authority binding defect), the CORR1,
  # CORR2 and CORR3 corrections, and an independent final CORR3 review PASS
  # (PASS / READY FOR PROMOTION) on an exact 32-path promotion scope. Not a
  # live "current HEAD" field -- committing this state-sync alignment
  # necessarily advances HEAD past this SHA, so this records the validated
  # baseline, not "now".
branch: main
remote_origin: https://github.com/caosvein/RetroStage-Prep.git
package_manager: pnpm 12.3.4
node_runtime_pinned_range: ">=24.21.0 <25.0.0"

rsp_2_validated_baseline_result: |
  At rsp_2_validated_baseline_head above: frozen V8 verification PASS,
  canonical V9 verification PASS, dependency/native baseline PASS,
  typecheck PASS, lint PASS, tests 250/250 PASS, build PASS, remote
  convergence PASS.

rsp_3_validated_baseline_result: |
  At rsp_3_validated_baseline_head above (Windows-native, post CORR1/CORR2
  corrections): frozen V8 verification PASS, canonical V9 verification
  PASS, dependency/native baseline PASS, typecheck PASS, lint PASS, tests
  304/304 PASS, build PASS, post-commit validation PASS, remote
  convergence PASS.

rsp_4_validated_baseline_result: |
  At rsp_4_validated_baseline_head above (Windows-native, post
  independent-review CORR1 correction): frozen V8 verification PASS,
  canonical V9 verification PASS, dependency/native baseline PASS,
  typecheck PASS, lint PASS, tests 357/357 PASS, build PASS, post-commit
  validation PASS, remote convergence PASS.

rsp_5_validated_baseline_result: |
  At rsp_5_validated_baseline_head above (Windows-native): frozen V9
  verification PASS (RSP-SOURCES-V9-FREEZE1 digest match), dependency/
  native baseline PASS, typecheck PASS, lint PASS, tests 765/765 PASS,
  build PASS, post-commit validation PASS, remote convergence PASS (HEAD
  == origin/main). A separate final-verification pass independently
  re-derived every result above from repository evidence (fresh command
  re-runs, not a re-read of the implementation's own self-report) and
  additionally ran a live Electron check against the real ~87MB /
  2,761,097-triangle production source: inspection succeeded, the full
  logical inventory appeared, the full preview rendered under the
  revised 3,000,000-triangle cap, mesh picking correctly resolved
  distinct same-named node instances, the world-orientation gizmo stayed
  small/non-intrusive in both the framed and un-framed default views,
  the status badge correctly showed Ready rather than Blocked, the UI
  stayed responsive throughout, and the source file's SHA-256 was
  confirmed identical before and after (immutability held). That pass
  found one material gap -- this file and AGENTS.md still described
  RSP-5 as authorized-but-not-implemented -- which this closure-state
  correction resolves; it found no code, test, budget-safety, or
  frozen-source-integrity blocker.

rsp_6e_validated_baseline_result: |
  At rsp_6e_validated_baseline_head above (Windows-native, following
  RSP-6A-RSP-6D and several RSP-6E correction passes): frozen V8/V9/V10
  verification PASS, dependency/native baseline PASS, typecheck PASS,
  lint PASS, tests 1175/1175 PASS, build PASS, renderer build PASS,
  post-commit validation PASS, push PASS, remote convergence PASS (HEAD
  == origin/main). This session independently re-confirmed, from local
  repository evidence, that HEAD is genuinely at
  rsp_6e_validated_baseline_head and that the local `origin/main` ref
  matches it; it could not independently re-run `pnpm run validate` (no
  pinned toolchain here) or live-refetch the remote to re-verify the push
  (GitHub unreachable from this sandboxed shell, same persistent proxy
  restriction noted in `promotion_history` above) -- the validation
  figures above are recorded from the owner's own Windows-native
  execution, not independently reproduced by this session.

rsp_6f_validated_baseline_result: |
  At rsp_6f_validated_baseline_head above (Windows-native): independent
  final review PASS on the exact 74-path RSP-6F promotion scope (39
  tracked-modified + 35 untracked-new files, reconciled path-by-path
  against git state), frozen V10 verification PASS (digest match),
  dependency/native baseline PASS, typecheck PASS, lint PASS (including
  apps/desktop/src, which could not be confirmed on a prior sandboxed
  bridge), tests 1510/1510 PASS, build PASS, post-commit validation PASS,
  push PASS, remote convergence PASS (HEAD == origin/main). This session
  independently re-confirmed, from a fresh `git fetch origin main`
  against the real remote, that HEAD, origin/main, and this commit's
  parent all match exactly as recorded here.

rsp_6ga_validated_baseline_result: |
  At rsp_6ga_validated_baseline_head above (Windows-native): independent
  implementation review PASS and independent CORR1 review PASS on the
  exact 48-path RSP-6G-A promotion scope (measurement harness and
  geometry calibration corpus under tools/geometry-calibration/, two
  architecture docs, root scripts.test wiring and its canonical wiring
  test), frozen V10 verification PASS (digest unchanged), dependency/
  native baseline PASS, typecheck PASS, lint PASS, tests 1677/1677 PASS,
  build PASS, renderer build PASS, post-commit validation PASS, push
  PASS, remote convergence PASS (HEAD == origin/main). No production
  geometry source, package source, desktop source, dependency, lockfile
  or frozen-source change. Standard calibration run deterministic
  (run-twice logical projections equal). Corrected M7 rule: zero
  successful comparisons -> INSUFFICIENT_EVIDENCE; no M7 measurement in a
  run -> NOT_MEASURED; >=1 comparison, all equal -> INDEPENDENT; actual
  successful-output mismatch -> NEW IDENTITY ISSUE (hard stop). Manual
  desktop smoke PASS after CORR1: Electron app launched, real GLB/glTF
  imported and rendered in the Babylon viewport, mesh/material/texture
  lists populated, selection and inspection worked, Ready state shown, no
  freeze or crash observed. Detail: docs/architecture/RSP-6G-A_MEASUREMENT_HARNESS.md
  and docs/architecture/RSP-6G-A_MEASUREMENT_EVIDENCE.md.

rsp_6gb_validated_baseline_result: |
  At rsp_6gb_validated_baseline_head above (Windows-native): the original
  independent review found two blockers (B1 cross-resource accessor
  aliasing; same-stage execution order not matching the resolved plan);
  both were corrected in CORR1 and the independent CORR1 review returned
  PASS on the exact 60-path promotion scope (27 tracked-modified + 33 new
  files under packages/geometry/src, packages/intake/src and
  tools/geometry-calibration/, package test-script wiring with its
  canonical wiring test, and
  docs/architecture/RSP-6G-B_CANONICAL_GEOMETRY_COMPLETENESS.md). Final
  pre-stage validation PASS and post-implementation-commit validation
  PASS: frozen V8/V9/V10 verification (V10 digest unchanged),
  dependency/native baseline, typecheck, lint, tests 1945/1945 PASS,
  build, renderer build, git diff --check; push PASS; remote convergence
  PASS (HEAD == origin/main). No dependency, pnpm-lock.yaml, frozen-source
  or apps/desktop change; source immutability preserved. B1 alias safety:
  cleanup never creates new shared ownership for accessors downstream
  geometry processing may mutate independently -- primitive attribute,
  index and morph-target attribute accessor dedup is NOT_PROVEN_SAFE with
  DOWNSTREAM_MUTATION_ALIASING_HAZARD; read-only resource dedup (exact-
  duplicate images, animation sampler input/output, skin inverse-bind
  matrices) remains AUTO_SAFE. B operation order: Stage 30
  AssetSafeCleanup before SimplifyMesh; Stage 40
  QuantizeGeometryPositions before QuantizeGeometryAttributes; an invalid
  authored order fails closed with INVALID_OPERATION_ORDER before worker
  dispatch (no silent reorder; generic processing-ir planner unchanged).
  Exactly one final RegenerateTangents; tangent truth table and version
  unchanged. Identity chain unchanged (RecipeHash -> ToolchainIdentity ->
  LogicalOutputIdentity); capabilities remain
  rsp6g-b1-asset-safe-cleanup-v1 and rsp6g-b2-attribute-quantizer-v1 (no
  v2). Legacy RSP-6G-A standard digest
  aff97c42be5cbef2cfaca1e3de17930e49fec907c7de1ba28d2482d6891f656f
  unchanged; B completeness run deterministic (run-twice equal, logical
  digest 2ab5e62fd8dac4b9fb4f212de8d24b57a52d5312120943a064489583e91fe471).
  Detail: docs/architecture/RSP-6G-B_CANONICAL_GEOMETRY_COMPLETENESS.md.

rsp_6gc_validated_baseline_result: |
  At rsp_6gc_validated_baseline_head above (Windows-native): independent
  implementation review PASS (PASS / READY FOR PROMOTION) on an exact
  62-path promotion scope (29 tracked-modified + 33 new files: geometry and
  intake sources and tests, the tools/geometry-calibration/ policy-mechanics
  harness, package test-script wiring with its canonical wiring test, and
  docs/architecture/RSP-6G-C_PRESERVATION_POLICY_MECHANICS.md). Final
  pre-stage native validation PASS and post-implementation-commit validation
  PASS: frozen V8/V9/V10 verification (V10 digest unchanged),
  dependency/native baseline (49 direct / 7 native-WASM, unchanged), build,
  typecheck, lint, 2127/2127 tests, renderer build, git diff --check; push
  PASS and remote convergence PASS (HEAD == origin/main). No dependency,
  pnpm-lock.yaml, packages/processing-ir, frozen-source or apps/desktop
  change; source immutability preserved. Mechanics only: no calibrated
  numbers, tier tables, recommendation/disposition evaluator or
  auto-adoption.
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

rsp_6gd_validated_baseline_result: |
  At rsp_6gd_validated_baseline_head above (Windows-native): the initial
  independent D review found three blockers; the CORR1 correction was
  independently reviewed PASS (PASS / READY FOR PROMOTION) on an exact
  74-path promotion scope (11 tracked-modified + 63 new files: geometry and
  intake sources and tests, the tools/geometry-calibration/ calibration
  tooling and evidence, package test-script wiring with its canonical wiring
  test, and docs/architecture/RSP-6G-D_BOUNDED_GEOMETRY_CALIBRATION.md plus
  docs/architecture/RSP-6G-D_CALIBRATION_EVIDENCE.md). Final pre-stage native
  validation PASS and post-implementation-commit validation PASS: frozen
  V8/V9/V10 verification (V10 digest unchanged), dependency/native baseline
  (49 direct / 7 native-WASM, unchanged), build, typecheck, lint, 2459/2459
  tests, renderer build, git diff --check; push PASS and remote convergence
  PASS (HEAD == origin/main). No dependency, pnpm-lock.yaml,
  packages/processing-ir, apps/desktop, packages/preview-babylon or
  frozen-source change; source immutability preserved.
  Catalog and resolver: Geometry Policy Catalog V1
  rsp6g.geometryPolicyCatalog.v1 has 531 parameters (453 CALIBRATED / 29
  INSUFFICIENT_EVIDENCE / 24 NONE_WITH_EVIDENCE / 25
  UNCHANGED_FROM_EXISTING_WITH_EVIDENCE), labelled
  CALIBRATED_ON_RSP6_GEOMETRY_GOLDEN_SUBSET_V1; pure resolver
  rsp6g.geometryPolicyResolver.v1. The catalog module is GENERATED from
  tools/geometry-calibration/rsp6g-d-calibrated-catalog-evidence.json and is
  never hand-edited. D CORR1 logical digest
  03f8958cd290fb6ef4494a64a8e64496d80bbbff7e63c6e3211477edf8fdeb1e; catalog
  projection digest
  50686582a9754478ff4542816b207cc0dbe5b7dca2e25bae767bbbb6c1628e50; D
  run-twice EQUAL; budget independence INDEPENDENT (18 compared tiers, 0
  mismatched). Determinism is claimed on the validated platform only. All
  versions stay v1; none of the new version labels enters ToolchainIdentity
  and the RecipeHash tag rsp4.recipeHash.v2 is unchanged.
  CORR1 durable mechanics: (A) mesh-local precision scale-risk evidence
  (rsp6g.meshLocalPrecisionScaleEvidence.v1): non-unit or multi-scale
  instances can emit MESH_LOCAL_PRECISION_SCALE_REVIEW_REQUIRED; review
  evidence only (no world-space quantizer, no scale-aware calibration);
  identity unaffected. (B) heavy-source admission
  (rsp6g.heavySourceAdmission.v1): maxSourceBytes is a full-source
  geometry-processing evidence bound; a valid strict governed subset can
  yield DEFER_TO_SUBSET; no automatic subset selection or execution; RSP-5
  retains subset ownership. (C) information budget
  (rsp6g.geometryInformationBudget.v1) carries silhouetteEvidence,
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
  e57859a7316cfa585d029d495aa63dd4a397252d8e996fa5102bba38401366aa, C
  standard 3c45c1923484a50c72c4d472f46c2621712197ddc62eb2ce5b03d933cba97ea8.
  Non-blocking limitations carried forward (not blockers): the golden subset
  is not RSP-19; no L2 real-asset closure evidence; owner visual review is
  pending for RSP-6G-F; CLOSE/MID raster policy is INSUFFICIENT_EVIDENCE;
  STATIC_PROP position precision may be NONE_WITH_EVIDENCE; some adjacent
  tiers or precision levels are indistinguishable; UV-less geometry still
  fails closed under full coverage; scale risk is review evidence, not
  scale-aware calibration; material complexity may be NOT_MEASURED in the D
  corpus; OD-040 is not closed. Detail:
  docs/architecture/RSP-6G-D_BOUNDED_GEOMETRY_CALIBRATION.md and
  docs/architecture/RSP-6G-D_CALIBRATION_EVIDENCE.md.
  Forward scope only: RSP-6G-E is expected to consume the catalog, the
  resolver, gateCoverage and the full-coverage policy, tier and precision
  distinguishability, role and relevance evidence, information-budget
  diagnostics, scale-risk evidence and heavy-admission evidence. This
  promotion implements no candidateDisposition, recommendation, ranking,
  best-candidate selection or automatic adoption.

rsp_6ge_validated_baseline_result: |
  At rsp_6ge_validated_baseline_head above (Windows-native): the initial
  independent E review found the calibration-authority binding defect; CORR1
  bound candidate, recipe and the claimed D resolution; CORR2 authenticated
  the governed D catalog and bound the original explicit resolution request
  to the resolution; CORR3 bound the authenticated preparedBounds to the
  canonical Reference View Rig and to the actual resolved recipe. The final
  CORR3 independent review returned PASS / READY FOR PROMOTION on an exact
  32-path promotion scope (10 tracked-modified + 22 new files: geometry
  candidate-disposition and suggestion sources and tests, intake
  catalog-binding, disposition-adapter and ladder-disposition sources and
  tests with the shared D-chain fixture, the tools/geometry-calibration/ E
  evidence tooling, package test-script wiring with its canonical wiring
  test, and docs/architecture/RSP-6G-E_CANDIDATE_DISPOSITION_AND_RECOMMENDATION.md);
  no CORR4 was required. Final pre-stage native validation PASS and
  post-implementation-commit validation PASS: frozen V8/V9/V10 verification
  (V10 digest unchanged), dependency/native baseline (49 direct / 7
  native-WASM, unchanged), build, typecheck, lint, 2675/2675 tests, renderer
  build, git diff --check; push PASS and remote convergence PASS (HEAD == origin/main). No
  dependency, pnpm-lock.yaml, packages/processing-ir, packages/project-domain,
  packages/workspace-storage, packages/export, packages/preview-babylon,
  apps/desktop or frozen-source change; source and candidate immutability
  preserved.
  Version contract (no bump): rsp6g.candidateDisposition.v1;
  rsp6g.dispositionRules.v2; rsp6g.geometrySelectionIntent.v1;
  rsp6g.candidateSuggestion.v1; rsp6g.catalogCandidateBinding.v1. Explicit
  intents: EXACT_TIER, PREFER_PRESERVATION, PREFER_ECONOMY. No default intent;
  EXACT_TIER has no silent fallback; a recommendation or RECOMMENDABLE
  disposition never adopts a candidate.
  Authority chain: governed D catalog -> explicit original resolution
  request -> pure D resolver / authentic D resolution -> DF-1 -> authenticated
  prepared bounds -> canonical Reference View Rig -> actual resolved recipe
  -> strict parsed intent -> worker execution -> final LogicalOutputIdentity
  -> candidate disposition (-> explicit-intent suggestion). E's authenticated
  preparedBounds are the explicit original request bounds; a candidate whose
  recipe reference views are not exactly the canonical rig built from them
  is refused (one-ULP mismatch refused).
  D immutability: rsp6g.geometryPolicyCatalog.v1,
  rsp6g.geometryPolicyResolver.v1, 531 parameters (453 / 29 / 24 / 25),
  catalog projection digest
  50686582a9754478ff4542816b207cc0dbe5b7dca2e25bae767bbbb6c1628e50 and D
  logical digest
  03f8958cd290fb6ef4494a64a8e64496d80bbbff7e63c6e3211477edf8fdeb1e unchanged;
  E does not recalibrate D.
  E evidence (CORR3 final): standard
  80c74e0b8287f6e9978c58a7eff0bf8da43d6da94095f5bc47b6e52d7910a197, smoke
  111f1fcd2a611bb8bdc7e2b4bfe943512867858fb12cba179f5392eecb36319e,
  run-twice EQUAL; real D chain: 21 authenticated bindings, 16 dispatched rows
  (1 RECOMMENDABLE / 12 EVIDENCE_INSUFFICIENT / 3 NEEDS_HUMAN_REVIEW);
  damaging RECOMMENDABLE 0; non-canonical-rig RECOMMENDABLE 0. Determinism is
  claimed on the validated platform only.
  Historical evaluator-v3 digests: A
  e224a75bb71897fdcacb5f10caca4e159e53b89515608e9c1fca573719683816 and B
  5daff1e9b531730bcdd17adf3eef3aa9fc761a80632f4c93218d35ac3d0de502 unchanged.
  C smoke e57859a7316cfa585d029d495aa63dd4a397252d8e996fa5102bba38401366aa
  and C standard
  3c45c1923484a50c72c4d472f46c2621712197ddc62eb2ce5b03d933cba97ea8 are
  historical digests recorded under dispositionRules v1; live C output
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
  Forward scope only: RSP-6G-F is NEXT / NOT YET IMPLEMENTED (L2 real-asset
  closure, owner visual review, heavy consolidation, source alignment). This
  promotion implements no adoption, persistence, UI, automatic selection or
  RSP-7 work.

rsp_3_source_alignment_carry_forward: |
  Canonical Source 10 leaves the exact Recipe/PrepProject JSON shape
  implementation-owned by RSP-3, requiring source alignment when frozen.
  RSP-3 has now established that exact implemented schema; the durable
  implementation evidence is
  docs/architecture/RSP-3_PREP_CANONICAL_DATA_FOUNDATION.md. This
  schema-shape alignment must be carried into the next authorized
  canonical source-set revision. This carry-forward is change-control
  evidence, not a new canonical source: it does not authorize any
  modification of frozen V9, and does not outrank it. No canonical
  contradiction currently blocks RSP-4.

rsp_4_source_alignment_carry_forward: |
  RSP-4 established the exact derived-identity format/material decisions
  for SourceGraphHash, ContentSelectionIdentity, RecipeHash,
  ToolchainIdentity, and LogicalOutputIdentity. The independent-review
  CORR1 pass established the corrected source-graph, recipe, and
  toolchain identity semantics: the opaque-record-ID / semantic-
  relationship-identifier / physical-path-evidence / derived-hash
  distinction; RecipeHash binding to derived source identity
  (SourceGraphHash + ContentSelectionIdentity) rather than opaque
  source/source-graph record pointers; and TechnicalRepairRegistry
  content participating in ToolchainIdentity so an incompatible
  planner-inserted repair cannot reuse a stale LogicalOutputIdentity. The
  authoritative implementation detail is
  docs/architecture/RSP-4_SOURCE_IDENTITY_RECIPE_FOUNDATION.md. These
  implementation-owned details must be carried into the next authorized
  canonical source-set revision. This carry-forward is change-control
  evidence, not a new canonical source: it does not authorize any
  modification of frozen V9, and does not outrank it. No canonical
  contradiction currently blocks RSP-5.

frozen_sources_mutable: NO
uiux_v1_canonical: NO
babylonjs_admitted: NO (source-level candidate only, Source 06 §20; unchanged by RSP-2)

material_blockers: []
  # Neither RSP-2 nor RSP-3 has a remaining material blocker.
non_blocking_housekeeping:
  - "\"Claude outputs/\" folder at repo root (untracked) — owner may delete or relocate."
  - "RSP-1A-VALIDATION-RUN-OLD.log at repo root (untracked) — owner may delete."
  - "Review-package ZIPs at repo root (untracked: RSP-1B_REVIEW_PACKAGE.zip, RSP-1C_REVIEW_PACKAGE.zip, RSP-1F_CORR3-6 review ZIPs, RSP_CHATGPT_SOURCE_REFRESH_V9.zip) — owner may delete."
  - "RSP-SOURCES-V10-FREEZE1-PROMOTION-PREP-EXACT-REVIEW.zip at repo root (untracked) — owner may delete after review."
  # Items above are current-repository-evidence-confirmed (git status --short)
  # untracked housekeeping only, not blockers to RSP-4. No GitHub/MCP
  # authentication claim is made here -- no current evidence either way.
```

## What this file must NOT contain

- Speculative future progress.
- Any claim that RSP-4 derived identity and planning functionality does
  not exist — it is implemented and closed; see `rsp_4_implementation`
  above. RSP-4 still does not perform actual asset translation: no real
  GLB/glTF intake, Babylon preview, translation algorithm, export, or
  source mutation exists at RSP-4. (RSP-3's own canonical `PrepProject`
  domain model -- source records, recipes, variants, provenance, output
  manifests -- is implemented and closed; see `rsp_3_implementation`
  above.)
- Any claim that RSP-5 real GLB/glTF intake, inspection, or bounded
  Babylon source preview does not exist — it is implemented and closed;
  see `rsp_5_implementation` and `rsp_5_validated_baseline_result`
  above. RSP-5 still does not perform any RSP-6+ aesthetic translation,
  texture bake, appearance-transfer, export, or RetroStage-Maker-bridge
  functionality — none of that exists yet.
- A claim that all RSP-6 work is complete, or that RSP-6 is `CLOSED` --
  it is `IN PROGRESS / IMPLEMENTED THROUGH RSP-6G-E` (see `rsp_6`,
  `rsp_6_implementation`, `rsp_6e_validated_baseline_head`,
  `rsp_6e_validated_baseline_result`, `rsp_6f_validated_baseline_head`,
  `rsp_6f_validated_baseline_result`, `rsp_6ga_validated_baseline_head`,
  `rsp_6ga_validated_baseline_result`, `rsp_6gb_validated_baseline_head`,
  `rsp_6gb_validated_baseline_result`, `rsp_6gc_validated_baseline_head`,
  `rsp_6gc_validated_baseline_result`, `rsp_6gd_validated_baseline_head`,
  `rsp_6gd_validated_baseline_result`, `rsp_6ge_validated_baseline_head`,
  and `rsp_6ge_validated_baseline_result` above): RSP-6A through RSP-6F,
  RSP-6G-A, RSP-6G-B, RSP-6G-C, RSP-6G-D and RSP-6G-E exist, are implemented,
  and are `CLOSED / PASS / PUSHED`, but RSP-6G-F remains a future RSP-6 slice
  that has not been implemented -- do not claim it exists or is active, and
  do not claim `RSP-6G` as a whole is closed.
- A claim that RSP-7 has been authorized merely because RSP-6 has
  progressed -- `RSP-7 -- Texture and Color Translation` remains `NOT
  YET AUTHORIZED` regardless of how much of RSP-6 is implemented (see
  `rsp_6` above); RSP-6 progress does not by itself authorize RSP-7.
- Command names that have not actually been run in this repository.
- A large historical narrative. Per-milestone evidence lives in
  `docs/dependency-admission/`, `docs/security/`, `docs/architecture/`,
  and the governance closure reports under `governance/frozen/`; this file
  only indexes current state.
