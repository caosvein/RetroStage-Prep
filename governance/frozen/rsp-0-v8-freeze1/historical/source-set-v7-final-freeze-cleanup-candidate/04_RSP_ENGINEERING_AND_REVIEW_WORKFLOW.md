# RetroStage Prep — Engineering and Review Workflow

**Document ID:** `04_RSP_ENGINEERING_AND_REVIEW_WORKFLOW`  
**Role:** Authoritative engineering process, evidence, review, correction, commit, and closure workflow  
**Project:** RetroStage Prep  
**Document date:** 2026-09-10  
**Source-set revision:** `RSP-SOURCES-V7-FINAL-FREEZE-CLEANUP-CANDIDATE`  
**State:** `ACTIVE WORKFLOW AUTHORITY / PHYSICAL REPOSITORY NOT YET ESTABLISHED`

---

## 1. Purpose

This source defines how work is:

- selected,
- scoped,
- implemented,
- validated,
- reviewed,
- corrected,
- committed,
- pushed,
- closed,
- source-aligned.

The goal is to prevent attractive preview output, agent confidence, or a passing isolated test from being mistaken for a reliable asset-production capability.

---

## 2. Core Workflow Invariants

1. One active implementation task at a time unless explicitly partitioned.
2. Every repository task begins with baseline identity inspection.
3. Every task has allowed and forbidden scope.
4. Repository reality outranks source claims about implementation.
5. Canonical Prep data changes only through approved domain authorities.
6. Dependency admission precedes first production use.
7. Native/WASM introduction requires a dedicated review.
8. Untrusted-input work requires security/resource-budget review.
9. Source assets must not be silently overwritten.
10. Translation validation must include output validity, not only code tests.
11. A visual result does not close a translation task without structural and preservation evidence.
12. Preview-only behavior does not prove exported-asset behavior.
13. Generic export and RetroStage interchange are separate proofs.
14. Temporary fixtures/artifacts must be removed or deliberately retained with provenance.
15. Coding agents do not commit/push/reset/rebase/amend/history-rewrite without explicit authorization.
16. Commit closure requires post-commit validation.
17. Remote-safety closure requires verified push.
18. Source updates happen after accepted implementation changes, not before evidence.
19. Cosmetic preferences do not justify reopening a materially correct closure.
20. Material contradictions block closure.

---

## 3. Standard Task Lifecycle

```text
ENTRY
↓
BASELINE
↓
CONTRACT
↓
IMPLEMENT
↓
TARGETED VALIDATION
↓
AFFECTED REGRESSION
↓
CANONICAL VALIDATION
↓
EXACT DIFF REVIEW
↓
INDEPENDENT REVIEW WHEN REQUIRED
↓
STAGE
↓
COMMIT
↓
POST-COMMIT VALIDATION
↓
PUSH WHEN REQUIRED
↓
SOURCE ALIGNMENT
↓
CLOSE
```

---

## 4. Entry Evidence

A repository task should record:

- branch,
- HEAD commit,
- clean/dirty state,
- untracked files,
- relevant package versions,
- relevant dependency identities,
- active source/milestone,
- exact allowed paths,
- exact forbidden paths.

For translation-algorithm work also record:

- source fixture identity/hash,
- expected output class,
- profile/version,
- quality/metric expectations.

---

## 5. Translation Task Evidence

A translation task may require several evidence classes:

### Structural evidence
- input parses,
- output parses,
- validator passes or expected warnings are explained,
- schema/manifest is valid.

### Semantic evidence
- requested recipe operation actually occurred,
- baked/preview/suggestion classification is correct,
- source remained unchanged.

### Metric evidence
Examples:
- triangle counts,
- texture dimensions,
- palette size,
- animation sample rate,
- output hashes.

Metrics are evidence, not the entire quality judgement.

### Visual evidence
- source vs output comparison,
- golden/reference review,
- artifact-specific screenshots where appropriate.


### Preservation evidence
- coordinate/unit normalization accounted for,
- morph/skin/vertex/custom attributes accounted for,
- extensions classified,
- unsupported features block rather than silently disappear,
- post-translation structural validation.

### Profile-resolution evidence
- profile composition is resolved once into the canonical resolved recipe,
- execution planning does not re-read current profile defaults to change aesthetic intent,
- old recipes remain reproducible when profile definitions evolve.

### Masked-texture evidence
Where masked texture operations are used:
- mask identity/type is recorded,
- mask resampling/transform is reproducible,
- masked operation scope is visible,
- source texture remains unchanged,
- baked output is validated separately from preview.

### Motion-delivery evidence
- delivery mode is explicit,
- one exported MotionSet has one coherent physical target class,
- `SOURCE_SKELETON_PREPARED` output does not falsely claim a target skeleton,
- `RETARGET_READY` carries target-preparation evidence but no baked-retarget claim,
- `BAKED_TO_TARGET` records and validates exact target identity,
- semantic role suggestions are distinguishable from creator-confirmed assignments,
- vendor filenames are not the sole machine authority.

### Motion-readiness / retarget evidence
Where animation preparation is used:
- source clip identities are preserved,
- skeleton/rest-pose signatures are recorded,
- role/loop/root-motion metadata are explicit,
- retarget unmatched targets are reported,
- source rest pose precondition is satisfied for Babylon retargeting,
- retarget-baked clips are revalidated and remain bound to their target-skeleton identity.

### Final-artifact evidence
- encoded/exported artifact parses after encoding,
- final hashes are computed from the physical artifact,
- package manifest references final file hashes,
- pre-encode validation is not treated as final export validation.

### Processing-order evidence
- operation stage is valid,
- preconditions are satisfied,
- invalidations are resolved,
- inserted technical repair operations are visible,
- no arbitrary UI ordering creates semantically invalid output.

### Cross-product handoff evidence
Where a RetroStage-targeted package is involved:
- TranslationReceipt matches output hashes,
- baked dimensions are declared,
- preview-only dimensions are not declared baked,
- product-specific profile identity is preserved.

### Cache/lifecycle evidence
- changed source/recipe/toolchain does not reuse stale cache,
- cancelled/failed worker outputs remain unadopted,
- cache deletion does not alter canonical project meaning,
- source/adopted outputs are not removed by cache cleanup.

### Reproducibility evidence
- source resource-graph hash,
- recipe hash,
- toolchain identity,
- repeat-run comparison.

---

## 6. Golden Fixture Discipline

Test fixtures must have known provenance and redistribution rights.

Do not use random commercial marketplace assets in committed public test fixtures.

Fixture classes should include:

- tiny minimal valid files,
- malformed/invalid files,
- realistic props,
- realistic environment modules,
- skinned character,
- animation set,
- alpha textures,
- pathological high-poly inputs,
- suspicious archives/paths for security tests.

Golden outputs must be versioned carefully.

A golden output change requires explanation; do not mass-update snapshots to hide regressions.

---

## 7. Quality Review

Aesthetic translation cannot be validated only with unit tests.

For profile-sensitive work, review should ask:

- Is the result meaningfully different from the source?
- Is the source's readable silhouette preserved where intended?
- Did reduction destroy important authored identity?
- Does PS1 output look different from early-PS2 output for the right reasons?
- Are preview-only effects being mistaken for baked output?
- Is the result useful without requiring extensive repair?
- Are warnings honest when the tool cannot safely automate a decision?

Source 11 owns formal profile-quality criteria.

---

## 8. Dependency Admission Workflow

Before first production import:

1. identify exact package/repository,
2. identify exact version/commit,
3. inspect license,
4. inspect package metadata,
5. inspect transitive dependencies,
6. inspect bundled native/WASM artifacts,
7. record notices/attribution,
8. classify role,
9. add targeted validation,
10. update Source 06 physical-admission record after acceptance.

A permissive top-level license is not enough when binary/transitive terms differ.

---

## 9. Native/WASM Review

Additional evidence:

- source repository,
- build path,
- binary identity,
- SHA-256,
- supported platform/architecture,
- ABI assumptions,
- sandbox/process boundary,
- crash behavior,
- memory/resource limits,
- package inclusion,
- clean-machine load proof.

---

## 10. Security Review for Untrusted Inputs

Any parser or archive feature should test:

- oversized inputs,
- malformed files,
- path traversal,
- archive traversal,
- extension/content mismatch,
- embedded resources,
- excessive geometry,
- excessive textures,
- huge dimensions,
- unexpected recursion,
- decompression bombs where relevant.

Security source: Source 14.

---

## 11. Correction Economy

A correction task must remain narrow.

Do not use a failed test as permission to:

- refactor unrelated packages,
- add extra dependencies,
- change profile semantics,
- expand format support,
- redesign UI,
- change package format.

Open a separate task when the issue is outside the original authority.

---

## 12. Commit and Push Discipline

Default rules:

- inspect exact diff,
- inspect staged files,
- inspect untracked files,
- exclude local/generated garbage,
- commit only reviewed scope,
- run post-commit validation,
- push only with explicit authorization where governance requires.

Commit messages should identify the milestone/task rather than merely say `fix`.

---

## 13. Source Alignment

After an implementation decision is accepted:

- Source 02 updates current physical truth,
- Source 08 updates current milestone,
- Source 03 updates physical package truth when topology changes,
- Source 05 records durable decisions,
- Source 06 records dependency changes,
- Source 07 records exact commands,
- Sources 10–14 update only when their contracts actually changed.

Do not rewrite the charter for ordinary implementation detail.

---

## 14. Agent Use

Coding agents are assistants, not project authority.

Agents may:

- inspect,
- propose,
- implement within exact scope,
- run approved commands,
- produce evidence.

Agents must not silently:

- broaden product scope,
- admit dependencies,
- alter licenses,
- redefine canonical data,
- change profile meaning,
- create a direct RetroStage dependency,
- commit/push/history-rewrite without authorization.

---

## 15. Milestone Closure

A milestone closes only if:

- intended behavior exists,
- required validation passes,
- known limitations are documented,
- no material source contradiction remains,
- repository state is controlled,
- source alignment is complete where required.

`READY`, `PASS`, or `DONE` text generated by an agent is never sufficient by itself.

---

## 16. Semantic-Loss Review

Any transform touching geometry/material/animation must answer:

- Which Source 16 semantic features are present?
- Which are preserved?
- Which are transformed?
- Which are unsupported?
- Is any drop explicit?

A passing output parser is not enough if source semantics silently disappeared.

## 17. Cache/Storage Review

Tasks that create derived artifacts must verify Source 17 behavior.

Do not accept:

- filename-only cache keys,
- stale preview reuse after source/profile/toolchain change,
- worker temp paths persisted as canonical identity,
- cache cleanup deleting original/adopted content.


---

## 18. Double-Processing Review

Any RetroStage-targeted export work must ask:

- Which asset-level dimensions are already baked by Prep?
- Could RSM apply the same dimension again?
- Is the handoff explicit enough to prevent accidental compounding?
- Are Prep and RSM profile machine identities distinct?

Source 19 is the authority.
