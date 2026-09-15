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
active_current_milestone: RSP-3 — Prep Canonical Data Foundation
rsp_3: AUTHORIZED / NOT YET IMPLEMENTED
current_implementation_task: none

rsp_2_validated_baseline_head: 1475af33089b82e8ce528e4a8ec820421c65c6b6
  # pushed RSP-2 implementation + validation-evidence baseline immediately
  # before this final closure-state alignment. Not a live "current HEAD"
  # field -- committing this file's own correction necessarily advances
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

frozen_sources_mutable: NO
uiux_v1_canonical: NO
babylonjs_admitted: NO (source-level candidate only, Source 06 §20; unchanged by RSP-2)

material_blockers: []
  # RSP-2 has no remaining material blocker.
non_blocking_housekeeping:
  - "\"Claude outputs/\" folder at repo root (untracked) — owner may delete or relocate."
  - "RSP-1A-VALIDATION-RUN-OLD.log at repo root (untracked) — owner may delete."
  - "Review-package ZIPs at repo root (untracked: RSP-1B_REVIEW_PACKAGE.zip, RSP-1C_REVIEW_PACKAGE.zip, RSP-1F_CORR3-6 review ZIPs, RSP_CHATGPT_SOURCE_REFRESH_V9.zip) — owner may delete."
  # Items above are current-repository-evidence-confirmed (git status --short)
  # untracked housekeeping only, not blockers to RSP-3. No GitHub/MCP
  # authentication claim is made here -- no current evidence either way.
```

## What this file must NOT contain

- Speculative future progress.
- Any claim that RSP-3 domain functionality (canonical `PrepProject`
  persistence, source resource-graph hashing, recipe/toolchain/output
  identity generation, asset-translation execution, export, Maker bridge)
  exists — RSP-3 is authorized but not yet implemented.
- Command names that have not actually been run in this repository.
- A large historical narrative. Per-milestone evidence lives in
  `docs/dependency-admission/`, `docs/security/`, `docs/architecture/`,
  and the governance closure reports under `governance/frozen/`; this file
  only indexes current state.
