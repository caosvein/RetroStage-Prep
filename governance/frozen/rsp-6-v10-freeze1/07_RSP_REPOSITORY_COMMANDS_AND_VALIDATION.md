# RetroStage Prep — Repository Commands and Validation

**Document ID:** `07_RSP_REPOSITORY_COMMANDS_AND_VALIDATION`  
**Role:** Exact repository-command and validation authority  
**Project:** RetroStage Prep  
**Document date:** 2026-09-10 (§§1-6, 8-17 unchanged from V8-FREEZE1; §7
replaced with real physical values 2026-09-11 by the V9 RSP-1-alignment
candidate; identity finalized 2026-09-12 by RSP-1F promotion preparation;
State line corrected 2026-09-12 by RSP-1F-CORR3 from an unconditional
"RSP-1, CLOSED" claim to gated wording)  
**Source-set revision:** `RSP-SOURCES-V9-FREEZE1` (final accepted revision)  
**State:** `§7 PHYSICALLY ESTABLISHED (RSP-1 PHYSICAL SCOPE); RSP-1 CLOSED / PASS EFFECTIVE ONLY UPON VERIFIED PROMOTION OF RSP-SOURCES-V9-FREEZE1 — NOT YET EFFECTIVE / §§1-6,8-17 REMAIN FORWARD-LOOKING VALIDATION POLICY FOR LATER MILESTONES, UNCHANGED`

---

## 1. Critical Rule

This source intentionally does **not** invent exact commands before the repository exists.

Commands become authoritative only after:

- package manager is chosen,
- manifests exist,
- scripts exist,
- commands are executed successfully.

Until RSP-1 establishes the repository, examples in other documents are conceptual only.

---

## 2. Required Command Classes After Bootstrap

The repository must eventually provide authoritative commands for:

- install,
- dev,
- typecheck,
- lint,
- unit tests,
- targeted tests,
- canonical tests,
- build,
- package,
- clean-machine package validation,
- dependency/license audit,
- native/WASM inventory validation,
- fixture/golden validation.

Suggested script *names* may include:

```text
typecheck
lint
test
test:unit
test:canonical
build
package
validate
validate:licenses
validate:native
```

These names are not yet canonical.

---

## 3. Canonical Validation Expectations

A future canonical validation gate should cover at least:

1. TypeScript correctness.
2. Unit/domain tests.
3. Recipe/schema round trips.
4. Structural input/output validation.
5. source-resource-graph identity/stale detection.
6. asset-semantics normalization/preservation tests.
7. extension/compressed-input support classification.
8. Translation fixtures.
9. Source-preservation tests.
10. worker cancellation/resource tests.
11. package/manifest validation.
12. dependency/license checks.
13. cache invalidation/storage lifecycle tests.
14. processing-stage ordering/precondition/invalidation tests.
15. TranslationReceipt/double-processing handoff tests when bridge work opens.
16. final encoded artifact/package parse/hash validation.
17. source-container/multi-content targeting tests.
18. masked texture operation/mask-resampling tests.
19. multi-clip motion-set/manifest validation.
20. retarget preview-vs-bake identity tests.
21. architecture-boundary checks where practical.

---

## 4. Asset Validation Commands

Where tools have CLI/API validators, wrappers should produce reproducible evidence.

Examples of evidence classes:

- glTF Validator JSON report,
- prepared output hash,
- translation metrics,
- recipe hash,
- package manifest validation.

Do not expose raw third-party CLI output as the only creator-facing diagnostic.

---

## 5. Golden Validation

Golden tests should distinguish:

- structural equality,
- semantic equality,
- metric tolerance,
- image/visual comparison.

Do not require bitwise output equality if an admitted algorithm/platform path cannot provide it; define bounded tolerance and record the reason.

---

## 6. Clean-Machine Validation

Before commercial release, validate on a clean target:

```text
install
→ launch
→ import governed fixture
→ translate
→ review
→ export
→ reopen project
→ verify output
```

Native/WASM and packaged assets must be included in the test.

---

## 7. Physical Truth Section (established by RSP-1, recorded here by the V9 RSP-1-alignment candidate)

Real values, physically executed and verified — including reproduced from a
fresh clean clone of `origin/main` in RSP-1D FINAL:

```text
Repository:        https://github.com/caosvein/RetroStage-Prep.git
Primary branch:     main
Package manager:    pnpm 12.3.4
Node version:       v24.21.0 (admitted 24.21.x baseline)
Electron version:   44.3.0
Install command:    pnpm install --frozen-lockfile
                     (plain `pnpm install` also physically succeeds; frozen
                     form is the reproducibility-proof-appropriate command)
Dev command:        pnpm run dev
Verify frozen srcs: pnpm run verify:frozen
Typecheck:          pnpm run typecheck
Lint:               pnpm run lint
Test:               pnpm run test          (10/10 pass)
Targeted test:      node --test packages/contracts/src/index.test.ts
Canonical test:     node --test tools/governance/verify-frozen-sources.test.ts
Build:              pnpm run build
Validate:           pnpm run validate      (verify:frozen && typecheck &&
                                             lint && test && build)
Package:            NOT ESTABLISHED IN RSP-1
License validation: manual review recorded in
                     docs/dependency-admission/RSP-1B_DESKTOP_SHELL_ADMISSION.md
                     and Source 06 §20 of this candidate; no automated
                     license-validation command physically exists yet
Native/WASM valid.: current-machine load proof for Electron/Rolldown native
                     runtimes (RSP-1B admission doc); whole-repository
                     clean-clone install/validate/build/dev proof (RSP-1D
                     FINAL, commit 33e72f00e682e6ef16f4672026bd14f6864af071);
                     no dedicated native/WASM inventory command exists yet
Reproducibility:    clean-clone install/validate/build/desktop-launch all
                     PASS at 33e72f00e682e6ef16f4672026bd14f6864af071
                     (RSP-1D FINAL) — same physical machine, fresh checkout
                     only; not cross-machine proof
```

No command is invented for a future milestone. Fixture/golden, license-
validation-as-a-command, and native-inventory-as-a-command do not physically
exist and are not fabricated here. A corresponding local working-tree note
(`docs/repository/RSP-1_PHYSICAL_COMMANDS.md`) records this same evidence in
narrower repository-implementation form, but it is untracked and not yet
part of the pushed baseline repository at
`33e72f00e682e6ef16f4672026bd14f6864af071`.

---

## 8. Semantic/Preservation Validation

Future canonical validation must include representative cases for:

- units/axis/handedness normalization,
- skin/morph preservation,
- vertex colors/custom attributes,
- animation interpolation,
- cameras/lights/pass-through,
- unknown extension classification,
- Draco/KTX2 unsupported-vs-admitted behavior.

## 9. Cache/Storage Validation

Validate:

- source change invalidates derived cache,
- profile/recipe change invalidates relevant cache,
- toolchain identity change invalidates relevant cache,
- cache deletion preserves project meaning,
- cancelled jobs do not become adopted outputs,
- temp cleanup is safe.


---

## 10. Processing-Plan Validation

Future tests should cover:

- invalid operation order rejection/resolution,
- tangent invalidation after topology change,
- palette/dither invalidation after resize,
- capability-unavailable behavior,
- inserted technical repair visibility.

## 11. Cross-Product Handoff Validation

When Source 19 becomes physical, validate:

- profile identity namespace separation,
- baked dimension ledger accuracy,
- receipt hash mismatch failure,
- preview-only dimensions not marked baked,
- preserve-prepared vs additional-processing behavior on the RetroStage side.


---

## 12. Multi-Content Source Validation

Fixtures must cover at least:

- one model with multiple materials,
- one model with multiple external textures,
- one container with multiple meshes/nodes,
- one skinned model with multiple animation clips,
- selection/export of whole container vs selected logical content,
- missing referenced texture/resource.

## 13. Final Export Validation

Validation order must include:

```text
candidate validation
→ encode/assemble
→ reopen/reparse final artifact
→ validate final manifest/hashes
→ publish/export success
```


---

## 14. Masked Texture Validation

Fixtures should cover:

- imported mask content change invalidates relevant derived output/cache,

- imported grayscale mask,
- alpha/channel-derived mask,
- procedural mask,
- mask resolution mismatch requiring deterministic resampling,
- masked palette/dither/color operation,
- zero-mask and full-mask equivalence,
- source unchanged after bake,
- final PNG/GLB texture parse/hash validation.

## 15. Motion Readiness Validation

Fixtures should cover:

- one GLB/glTF source with multiple animation clips,
- stable clip identities after cadence translation,
- locomotion role/group assignment,
- loop/root-motion metadata,
- selected-clip export with required skeleton/node dependency closure,
- MotionReadinessManifest validation,
- renamed source clips without semantic identity corruption where relink policy allows.

## 16. Retarget Validation

Retarget tests should cover:

- source restored to correct rest/reference pose,
- target skeleton rest pose valid,
- name mapping/remapping,
- unmatched target diagnostics,
- root-position scaling/correction when enabled,
- ground-reference correction when enabled,
- preview-only retarget not reported as baked,
- baked-to-target output reparses and targets the expected skeleton signature.


---

## 17. Motion Delivery Mode Validation

Test each delivery mode independently.

Also validate:

- mixed physical target classes in one MotionSet are rejected or explicitly split,
- `BAKED_TO_TARGET` sets cannot contain source-skeleton-targeted clips,
- one target-baked set cannot claim multiple target skeleton/profile identities.

### `SOURCE_SKELETON_PREPARED`
- source skeleton signature preserved,
- prepared cadence/clip cleanup may change clips,
- no target-skeleton bake identity present,
- manifest remains valid.

### `RETARGET_READY`
- target profile/signature may be present,
- mapping/rest-pose evidence present,
- preview may exist,
- physical animation tracks still target the source skeleton unless an explicit different export path says otherwise,
- no false `BAKED_TO_TARGET` claim.

### `BAKED_TO_TARGET`
- exact target skeleton/profile identity present,
- animation tracks target expected target nodes,
- final GLB/glTF reparses,
- retarget-bake diagnostics accepted,
- source clip remains preserved as provenance/input.

Role-assignment tests must distinguish:

- suggested,
- creator-confirmed,
- imported trusted metadata,

and must prove that source filenames alone are not canonical role identity.
