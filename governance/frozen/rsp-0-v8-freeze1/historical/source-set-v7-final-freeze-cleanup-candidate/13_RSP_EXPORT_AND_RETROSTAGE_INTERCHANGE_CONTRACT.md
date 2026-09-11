# RetroStage Prep — Export and RetroStage Interchange Contract

**Document ID:** `13_RSP_EXPORT_AND_RETROSTAGE_INTERCHANGE_CONTRACT`  
**Role:** Generic prepared export, package semantics, manifests, compatibility, and future RetroStage Maker handoff authority  
**Project:** RetroStage Prep  
**Document date:** 2026-09-10  
**Source-set revision:** `RSP-SOURCES-V7-FINAL-FREEZE-CLEANUP-CANDIDATE`  
**State:** `ACTIVE INTERCHANGE DIRECTION / PACKAGE EXTENSION AND SCHEMA NOT YET FROZEN`

---

## 1. Export Meaning

RetroStage Prep exports prepared content.

It does not export a game.

Two export classes are intended:

1. Generic prepared files.
2. Versioned prepared package for richer interchange.

---

## 2. Generic Export

Generic export preserves independence.

Candidate outputs:

- GLB,
- glTF,
- PNG,
- animation-bearing GLB/glTF,
- future supported audio formats.

Exact v1 list is open until RSP-11.

A user must be able to use Prep even without RetroStage Maker.

---

## 3. Prepared Package

Candidate extension:

```text
.rsprep
```

This extension is **not yet frozen**.

Conceptual package:

```text
asset.rsprep/
├── assets/
├── textures/
├── motions/
├── preview/
├── recipe/
├── metadata/
│   ├── inspection
│   ├── provenance
│   └── hashes
└── manifest
```

Exact layout must be versioned and frozen only at RSP-17.

Internal cache, worker scratch, and private tool intermediates are not interchange content.

---

## 4. Package Manifest Requirements

A future manifest should identify:

- package schema version,
- Prep product/toolchain version,
- package ID,
- source resource-graph references/hashes,
- included prepared outputs,
- recipe/profile references,
- provenance references,
- diagnostics summary,
- file hashes,
- compatibility hints,
- optional TranslationReceipt/BakedDimensionLedger for RetroStage-targeted handoff.

Do not rely on filename conventions as package semantics.

---

## 5. Package Security

Package readers must defend against:

- path traversal,
- absolute paths,
- duplicate conflicting entries,
- oversized/decompression-bomb contents,
- malformed manifests,
- hash mismatch,
- unsupported schema versions.

Source 14 owns broader security policy.

---

## 6. RetroStage Maker Boundary

A prepared package is not a RetroStage canonical asset.

Correct future flow:

```text
Prepared Package
        ↓
RetroStage Maker intake
        ↓
validate / inspect
        ↓
creator preview
        ↓
creator approval
        ↓
RetroStage canonical asset creation
```

Prep cannot pre-authorize the import.

---

## 7. Mapping Hints

A future package may contain non-authoritative hints such as:

- asset class,
- animation motion roles,
- texture intent,
- provenance,
- suggested presentation profile.

RetroStage Maker decides whether to use, remap, or ignore them.

---

## 8. RetroStage Version Compatibility

The Prep package must not hardcode one RetroStage build forever.

Future bridge contract should define:

- package schema version,
- minimum/maximum supported bridge version,
- graceful unsupported-version behavior,
- migration/upgrade path.

---

## 9. File-Based Bridge First

Required first interoperability proof:

```text
Prep
→ package/file
→ filesystem
→ RetroStage Maker
```

Benefits:

- applications need not both run,
- evidence is inspectable,
- transfer is testable,
- failures are reproducible,
- format remains usable for automation.

---

## 10. Direct Handoff Later

Possible convenience features:

- `Export to RetroStage Maker`,
- local protocol handler,
- local IPC,
- open target import dialog.

These are optional convenience layers over the file/package contract.

They must not become the only supported handoff.

---

## 11. Reimport / Round-Trip

Prep is not required to round-trip arbitrary RetroStage canonical projects.

A future RetroStage-to-Prep source-edit workflow would require a separate contract.

Do not assume `.rsprep` is a bidirectional project format.

---

## 12. Source Inclusion

A package may or may not include original source assets.

This must be explicit because:

- source licenses may restrict redistribution,
- packages may become large,
- provenance may reference externally stored originals.

Default inclusion policy is not yet frozen.

A package must never silently redistribute raw third-party content without user intent and license compatibility.

---

## 13. Provenance Inclusion

Prepared package metadata should be capable of carrying provenance.

The exporter should distinguish:

- metadata that may be redistributed,
- attached evidence that may contain private/purchase data,
- raw source files with redistribution restrictions.

Privacy and packaging defaults require explicit implementation decisions.

---

## 14. Export Validation

Before export, validate:

- required output files exist,
- hashes match,
- output format parses,
- manifest is valid,
- blockers resolved,
- package paths safe,
- unsupported preview-only settings are not falsely represented as baked.

---

## 15. Export Reports

A prepared export may generate a human-readable report summarizing:

- source,
- profile,
- recipe,
- major changes,
- output files,
- warnings,
- provenance status.

Reports are supporting artifacts, not canonical identity.

---

## 16. Interchange Non-Goals

The interchange layer does not:

- install content into RetroStage silently,
- mutate project files behind the creator,
- execute arbitrary scripts from packages,
- contain plugins/code by default,
- bypass RetroStage import validation,
- bundle restricted raw content automatically.


---

## 17. Semantic Preservation Record

A prepared package should be able to communicate enough evidence to show:

- which source semantic features were present,
- which were preserved,
- which were intentionally transformed/dropped,
- whether unsupported features blocked the export.

This record is informational evidence for downstream review; it does not override RetroStage Maker import authority.

## 18. Cache Exclusion

Private cache/scratch entries must not be included merely because they are convenient to reuse.

Export/package generation starts from adopted outputs and canonical metadata, not from arbitrary cache directory contents.


---

## 19. Translation Receipt

A richer RetroStage-targeted package may include a versioned TranslationReceipt.

It records:

- what Prep actually baked,
- what was only previewed,
- what is merely suggested downstream,
- profile/recipe/source/output identity.

It must not claim authority over RetroStage Maker import behavior.

Source 19 owns its aesthetic semantics.

## 20. Product-Specific Profile Identity

Prepared-package machine identity must distinguish Prep profile namespace from any future RetroStage profile namespace.

Display-name equality is not sufficient compatibility evidence.

## 21. Double-Processing Prevention

Export should give downstream tooling enough information to avoid silently repeating equivalent aggressive transformations.

A creator may still explicitly request additional downstream processing.


---

## 22. Multi-Content Export

A prepared export may contain multiple related content items.

Examples:

- model + multiple materials + multiple textures,
- skinned character + skeleton + multiple animation clips,
- environment kit + many meshes/materials/textures.

Manifest relationships must preserve which textures/materials/clips belong to which prepared content.

A user may export:

- whole prepared source-container result,
- or an explicitly selected governed subset where the format supports it.

Dependencies required by the selected output must not be omitted silently.

## 23. Final Artifact Validation

Final export success requires:

```text
prepared candidate validation
→ encode / assemble
→ reopen / reparse physical output
→ validate manifest / references / hashes
→ publish to destination
```

For packaged output, validation occurs on the package representation that will actually be delivered.

A valid pre-encode in-memory candidate is not sufficient proof of a valid exported file.


---

## 24. Prepared Animation Export Layouts

Animation export may support several layouts after milestone validation.

### Character + Motion Container
Preferred robust interchange candidate:

```text
Character.glb
├── mesh(es)
├── material(s)
├── texture(s)
├── skin/skeleton node hierarchy
└── animations[]
```

Multiple prepared clips may remain in one GLB/glTF asset.

### Selected Motion Subset
A creator may export only selected clips while preserving the skeleton/node dependencies required by those animations.

### Motion-Only Container
A skeleton/node hierarchy plus animation clips without character mesh is a candidate mode.

It must be interoperability-tested before being promised universally because downstream tools may vary in how they expect animation-only assets.

### MotionReadinessManifest
For rich Prep/RSM handoff, package metadata may carry:

- motion-role mapping,
- locomotion grouping,
- loop policy,
- root-motion classification,
- cadence,
- source/target skeleton signatures,
- retarget state/profile,
- diagnostics.

Generic GLB/glTF clip names are not sufficient canonical locomotion metadata.

---

## 25. Retarget-Baked Export

When a creator explicitly selects a target skeleton/profile and passes retarget validation, Prep may export a retarget-baked prepared animation variant.

Requirements:

- target skeleton identity/version recorded,
- source and target rest/reference pose evidence,
- retarget mapping identity,
- unmatched channels diagnosed,
- baked clip output revalidated,
- source clip preserved,
- receipt/manifest identifies `BAKED_TO_TARGET`.

A RetroStage-specific target may be offered only after RSM's corresponding interchange target is stable.

---

## 26. Masked Texture Bake Export

Masked operations are baked into ordinary prepared texture output.

Examples:

```text
prepared.png
```

or texture/image resources embedded/referenced by prepared GLB/glTF.

The exported asset need not carry the mask itself unless:

- reproducibility/package policy includes the recipe/mask descriptor,
- the mask is intentionally retained as a reusable prepared resource.

`.rsprep` may carry mask descriptors/recipe evidence without requiring downstream RSM runtime support for the mask operation.


---

## 27. Motion Delivery Mode Export Contract

The selected motion delivery mode must be represented in export metadata.

### `SOURCE_SKELETON_PREPARED`

Physical animation tracks target the source/prepared source skeleton hierarchy.

May include:

```text
Character.glb / .gltf
+
MotionReadinessManifest
```

No target-bake claim is made.

### `RETARGET_READY`

Physical animation tracks normally remain source-skeleton based.

Additional metadata may include:

- target skeleton/profile reference,
- bone/node mapping,
- rest-pose corrections,
- compatibility diagnostics,
- preview evidence.

This mode is intended to reduce downstream setup without falsely claiming a baked retarget.

### `BAKED_TO_TARGET`

Physical animation tracks are prepared for the declared target skeleton/profile.

Requirements from Section 25 — Retarget-Baked Export of this source remain mandatory.

This is the lowest-friction future RSM path only when the exact RSM target profile is versioned and compatible.


### MotionSet homogeneity

A single exported MotionSet must match one declared delivery mode and one physical target class.

For `BAKED_TO_TARGET`:

- all included animation tracks must target the declared compatible target skeleton/profile class,
- clips that remain source-skeleton based must not be silently included,
- clips baked to a different target must be split into a separate set/export.

For incompatible selections, export must block or require an explicit creator-approved split/exclusion.


## 28. Container and Metadata Relationship

For robust generic interchange:

```text
GLB/glTF
= geometry / nodes / skin / animation channels / material / textures

MotionReadinessManifest
= Prep semantic organization/readiness

RetargetProfile
= mapping/reference-pose/target preparation evidence

TranslationReceipt
= overall prepared transformation evidence
```

A `.rsprep` package may carry all of these together.

Generic GLB/glTF export remains valid without `.rsprep`, but loses Prep-specific rich handoff semantics unless a sidecar/compatible metadata projection is selected.

## 29. Human-Readable Clip Naming

Prep may generate normalized human-readable clip names for export convenience.

Example:

```text
Idle
Walk_Forward
Run_Forward
Attack_Primary
Death
```

These names are usability aids only.

Stable motion identity and manifest semantics remain authoritative within Prep/interchange.

Downstream tools must not require a specific filename/clip-name pattern unless a separately versioned bridge contract explicitly adopts one.
