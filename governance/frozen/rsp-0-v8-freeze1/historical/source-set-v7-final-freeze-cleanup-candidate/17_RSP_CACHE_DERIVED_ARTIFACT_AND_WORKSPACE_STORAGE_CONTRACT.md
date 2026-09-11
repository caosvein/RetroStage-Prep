# RetroStage Prep — Cache, Derived Artifact, Source Storage, and Workspace Lifecycle Contract

**Document ID:** `17_RSP_CACHE_DERIVED_ARTIFACT_AND_WORKSPACE_STORAGE_CONTRACT`  
**Role:** Storage classes, cache identity/invalidation, temporary artifacts, source-storage modes, prepared-output lifecycle, cleanup, and recovery authority  
**Project:** RetroStage Prep  
**Document date:** 2026-09-10  
**Source-set revision:** `RSP-SOURCES-V7-FINAL-FREEZE-CLEANUP-CANDIDATE`  
**State:** `ACTIVE STORAGE/LIFECYCLE AUTHORITY / EXACT ON-DISK LAYOUT NOT YET FROZEN`

---

## 1. Purpose

RetroStage Prep will create many intermediate artifacts.

Without an explicit lifecycle contract, the application risks:

- stale previews,
- stale translated meshes,
- wrong-profile cache reuse,
- tool-version drift,
- uncontrolled disk growth,
- accidental source deletion,
- package pollution,
- irreproducible outputs.

This source defines semantic storage classes before exact filesystem layout is frozen.

---

## 2. Storage Classes

RetroStage Prep distinguishes:

```text
SOURCE
CANONICAL PROJECT DATA
CACHE
DERIVED CANDIDATE
ADOPTED PREPARED OUTPUT
TEMP / SCRATCH
EXPORT
EVIDENCE / PROVENANCE ATTACHMENT
```

These classes may share a physical filesystem root, but they must not share semantic ownership.

---

## 3. SOURCE

Source content is external/original content used as translation input.

Rules:

- source is non-destructive by default,
- source identity uses Source 10's resource-graph model where applicable,
- deleting cache/output must never delete source,
- source may be referenced or managed depending on future storage-mode decision.

---

## 4. CANONICAL PROJECT DATA

Canonical project data contains:

- project identity,
- source records,
- recipes,
- variants,
- diagnostics references,
- provenance references,
- adopted output references,
- schema/version information.

It must remain small enough to inspect/migrate independently of bulky caches.

---

## 5. CACHE

Cache is derived and disposable.

Properties:

- not canonical,
- may be deleted at any time,
- must be reconstructable from admitted source + canonical intent/toolchain,
- must not be required for project recovery correctness,
- may include decoded images, parsed representations, simplified intermediates, thumbnails, preview meshes, analysis results.

Cache deletion must not change project meaning.

---

## 6. Cache Key

A cache key should include all identity that materially affects the derived value.

Candidate composition:

```text
sourceGraphHash
+
resolved recipe/operation identity
+
toolchain fingerprint
+
algorithm/version identity
+
operation parameters
+
mask source/content identity + mask descriptor/resample parameters where relevant
+
retarget profile/target skeleton identity where relevant
+
motion delivery mode where relevant
+
semantic-normalization version
```

A cache key based only on filename/path is forbidden.

---

## 7. Cache Invalidation

Cache must be invalidated or bypassed when relevant identity changes.

Triggers include:

- source resource graph changes,
- recipe changes,
- toolchain/algorithm changes,
- asset-semantics version changes,
- output format/encoding changes.

Stale cache may remain physically until garbage collection, but must not be treated as current.

---

## 8. DERIVED CANDIDATE

A translation job may create a candidate before canonical adoption.

Candidate rules:

- belongs to a job/variant context,
- may fail validation,
- may be compared visually,
- is not automatically an adopted prepared output,
- may be discarded without changing source.

Worker completion alone does not adopt a candidate.

---

## 9. ADOPTED PREPARED OUTPUT

An adopted output is a project-recognized prepared result.

It should have:

- output ID,
- source graph identity,
- recipe identity,
- toolchain identity,
- output hash(es),
- validation state.

Adopted output is more durable than cache.

It is not the same as a final exported package.

---

## 10. TEMP / SCRATCH

Scratch storage is used for:

- in-progress writes,
- worker intermediates,
- native-library temporary files,
- archive extraction staging,
- export assembly.

Requirements:

- unique job-scoped locations,
- safe cleanup,
- no canonical references to transient filenames,
- incomplete temp outputs are not adopted,
- crash leftovers are detected/cleanable.

---

## 11. EXPORT

Export is a user-visible downstream artifact.

Export may contain copies of adopted prepared outputs plus selected metadata.

Export should not contain internal cache merely because the cache exists.

Prepared package contract: Source 13.

---

## 12. Evidence / Provenance Attachments

Evidence may include:

- license text,
- webpage snapshot,
- invoice/purchase evidence,
- creator note.

These are neither cache nor source asset data.

Privacy-sensitive evidence must not be redistributed automatically.

---

## 13. Source Storage Modes

The exact project source-storage mode is not yet frozen.

Candidate modes:

### `REFERENCE`
Project points to external source paths.

Pros:
- minimal duplication.

Risks:
- broken links,
- nonportable project.

### `COPY_IN`
Project copies selected sources into a managed project area.

Pros:
- portability.

Risks:
- duplication, license/privacy implications.

### `CONTENT_MANAGED`
Content-addressed internal source store.

Pros:
- strong identity/dedup.

Risks:
- complexity, disk usage, user expectations.

### `HYBRID`
User/project policy chooses by asset/source family.

**Current decision:** OPEN.

Regardless of mode, source identity and non-destructive guarantees remain mandatory.

---

## 14. Managed Source Copies

If managed copies are introduced:

- preserve original bytes unless user explicitly requests source normalization,
- record original hash,
- distinguish original managed copy from translated output,
- never overwrite managed original with a variant.

---

## 15. Project Portability

A project should be able to report:

- fully portable,
- portable with external references,
- missing sources,
- stale sources,
- missing evidence attachments.

Do not label a project portable if required source files remain outside the package/project boundary.

---

## 16. Disk Budget

The application should eventually support:

- cache size visibility,
- cache cleanup,
- automatic bounded garbage collection,
- per-project/global cache policy.

Exact budget values are not frozen.

Automatic cleanup must target derived cache/temp, not source/adopted outputs, unless explicitly authorized.

---

## 17. Garbage Collection

A safe GC may remove:

- unreachable cache keys,
- stale preview thumbnails,
- abandoned job intermediates,
- expired temp extraction areas.

A GC must not infer that an adopted output is disposable solely because it has not been opened recently.

---

## 18. Worker Lifecycle

Workers may write only to job-authorized scratch/cache locations.

On:

- cancellation,
- failure,
- crash,
- timeout,

partial output remains unadopted.

Cleanup may occur immediately or on next startup.

---

## 19. Atomic Writes

Canonical project saves and adopted-output metadata should use atomic/failure-safe write strategies where practical.

Preferred semantic pattern:

```text
write temp
→ fsync/close as appropriate
→ validate
→ atomic replace/rename
```

Exact implementation is platform-specific.

---

## 20. Recovery

Commercial maturity requires recovery for:

- interrupted project save,
- interrupted export,
- abandoned worker temp,
- cache index corruption where an index exists.

Loss of cache alone must not make the project unrecoverable.

---

## 21. Preview Artifacts

Preview thumbnails/screenshots are derived unless explicitly exported as review evidence.

A preview image must identify:

- source/variant,
- profile,
- preview state,
- whether preview-only effects were active.

Do not present a CRT/vertex-snap screenshot as proof that those effects are baked.

---

## 22. Toolchain Upgrade

After toolchain change:

- old cache may be invalid,
- old adopted outputs may remain valid historical outputs,
- regeneration should create a new candidate/output identity unless explicitly replacing the old variant.

Do not silently re-author all project assets just because a library version changed.

---

## 23. Cache Privacy

Cache may contain copies/decodes of proprietary user assets.

Therefore:

- cache stays local by default,
- it is not telemetry,
- it is not uploaded for analytics,
- diagnostics/support bundle must exclude content unless user explicitly includes it.

---

## 24. Support Bundle

A future sanitized support bundle may include:

- app version,
- platform,
- toolchain identities,
- job diagnostics,
- native/WASM inventory,
- relevant logs,
- schema/profile versions.

Default support bundle should exclude:

- asset bytes,
- private invoices,
- private provenance evidence,
- absolute paths where sanitization is possible.

---

## 25. Exact On-Disk Layout

Not frozen.

Do not make external compatibility depend on private cache folder names.

Only exported package schemas and canonical project schemas may become compatibility contracts.

---

## 26. Change Control

Changes to:

- storage-class meaning,
- source ownership,
- cache identity,
- invalidation rules,
- adopted-output durability,
- source-storage mode,

require Source 17 alignment.


---

## 27. Operation-Level Invalidation

Source 18 operations declare which downstream results they invalidate.

Source 17 turns those declarations into cache/derived-state invalidation.

This prevents independent cache logic from guessing translation dependencies.
