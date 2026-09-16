# PROJECT-STATE

Machine-readable current-state index. Keep short. Update only from
repository evidence, never from expectation. This file's authority rank
follows `AGENTS.md` §1's "once verified" ordering (now the active state):
rank 4, below the final V9 canonical sources, the V9 source-set
identity/closure evidence, and the frozen V8 predecessor evidence — above
any GitHub task. See `AGENTS.md` §1 for the full authority order and §2
for full milestone-status wording.

```yaml
project: RetroStage Prep

current_canonical_source_set: RSP-SOURCES-V9-FREEZE1
current_canonical_source_digest: 30529dfe364e85afe233757a2be546094be94558d87e4278aaf92df1bdc7fc63
frozen_predecessor_source_set: RSP-SOURCES-V8-FREEZE1
frozen_predecessor_source_digest: 860fb22101d5a88f6203e91aa128558fb30ede331c949f53e05a009f36bc0bf9
canonical_source_digest_algorithm: "SHA-256 over UTF-8 lines '<filename>\t<SHA-256(file)>' for canonical Sources 00-19, sorted by filename, joined with LF, no trailing newline"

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
active_current_milestone: RSP-5 — GLB/glTF Intake, Inspection, and Minimal Source Preview
rsp_5: AUTHORIZED / NOT YET IMPLEMENTED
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
- Any claim that RSP-5 real GLB/glTF intake, Khronos glTF Validator
  inspection, glTF-Transform inspection, decoding, or Babylon source
  preview exists — RSP-5 is authorized but not yet implemented.
- Any claim that RSP-6+ translation/export/RetroStage-Maker-bridge
  functionality exists.
- Command names that have not actually been run in this repository.
- A large historical narrative. Per-milestone evidence lives in
  `docs/dependency-admission/`, `docs/security/`, `docs/architecture/`,
  and the governance closure reports under `governance/frozen/`; this file
  only indexes current state.
