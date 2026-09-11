# RetroStage Prep — Security, Privacy, Native/WASM, and Untrusted Input Contract

**Document ID:** `14_RSP_SECURITY_PRIVACY_AND_UNTRUSTED_INPUT_CONTRACT`  
**Role:** Security baseline for Electron, untrusted assets, archives, workers, native/WASM, filesystem, privacy, and future network features  
**Project:** RetroStage Prep  
**Document date:** 2026-09-10  
**Source-set revision:** `RSP-SOURCES-V6-MOTION-HANDOFF-HARDENED-CANDIDATE`  
**State:** `ACTIVE SECURITY DIRECTION / PHYSICAL CONTROLS NOT YET IMPLEMENTED`

---

## 1. Threat Model

RetroStage Prep intentionally opens externally sourced content.

Potential sources include:

- internet downloads,
- marketplaces,
- AI tools,
- Blender exports,
- Mixamo/Rokoko downloads,
- community packs,
- old project files,
- prepared packages.

Therefore input must be treated as untrusted by default.

---

## 2. Electron Security Baseline

When repository implementation begins, the desktop shell should preserve modern Electron security principles.

At minimum, evaluate and prefer:

- context isolation,
- no unrestricted Node.js access in renderer content,
- narrow preload/API bridge,
- navigation restrictions,
- external-link handling,
- CSP,
- permission minimization.

Exact Electron settings become physical truth at RSP-1/RSP-2.

---

## 3. Filesystem Boundary

Renderer UI should not receive unrestricted filesystem authority.

Preferred direction:

```text
Renderer
↓ typed request
Preload / main process boundary
↓ validated path/capability
Filesystem
```

Do not expose generic arbitrary `fs` execution to UI content.

---

## 4. Path Safety

Any import/export/package operation must handle:

- `..` traversal,
- absolute paths,
- drive-letter paths,
- symlink surprises where relevant,
- invalid filenames,
- path collisions,
- overwrite confirmation.

Prepared packages must never write outside the selected extraction root.

---

## 5. Archive Safety

If fflate/ZIP packages are used, defend against:

- zip-slip/path traversal,
- decompression bombs,
- excessive entry counts,
- oversized uncompressed size,
- duplicate/conflicting entries,
- malicious filenames.

Resource budgets should be enforced before full extraction where possible.

---

## 6. Input Resource Budgets

Before heavy processing, inspect limits such as:

- file size,
- mesh count,
- primitive count,
- vertex/triangle count,
- texture count,
- texture dimensions,
- animation track count,
- bone count,
- archive size.

An asset outside safe automatic limits may be marked `REVIEW_REQUIRED` or blocked.

Do not crash/freeze the UI by attempting unlimited work.

---

## 7. Worker Isolation

CPU-heavy processing should use bounded workers.

Requirements:

- cancellation,
- timeout/resource policy where practical,
- task failure isolation,
- no canonical mutation from worker threads,
- serializable validated payloads.

A worker result is evidence/candidate data until adopted by canonical domain logic.

---

## 8. Native/WASM Safety

Native/WASM components increase risk.

Requirements:

- explicit admission,
- exact binary inventory,
- crash tests,
- malformed-input tests,
- platform/architecture validation,
- no opaque auto-download,
- version/hash tracking.

Prefer the smallest native surface necessary.

---

## 9. Parser Safety

For glTF/FBX/OBJ/image/audio parsers:

- keep parsers updated through governed tasks,
- test malformed fixtures,
- preserve upstream security advisories where relevant,
- do not assume extension proves file type,
- limit embedded/external resource resolution.

---

## 10. External Resource Resolution

glTF and similar formats may reference external resources.

Policy should decide:

- allowed relative paths,
- whether network URLs are rejected by default,
- whether files outside selected root may be read,
- user confirmation for external locations.

Network fetching should not occur silently.

---

## 11. Network and Cloud

Core product architecture does not require cloud processing.

No network service is currently canonical.

Any future:

- account,
- telemetry,
- crash upload,
- asset download,
- update service,
- marketplace,

requires explicit privacy/security/product decisions.

---

## 12. Privacy

Prep projects/provenance may contain:

- local paths,
- creator names,
- purchase records,
- source URLs,
- private evidence files.

Export/package UI must make inclusion explicit.

Do not automatically include private invoices/license evidence in redistributed packages without a deliberate policy/user choice.

---

## 13. Telemetry

Telemetry is currently an open decision.

If introduced later:

- scope must be documented,
- user-facing disclosure/controls must be defined,
- sensitive asset contents must not be uploaded merely for product analytics,
- crash dumps must be reviewed for path/content leakage.

---

## 14. Child Processes and External Tools

External executables are not part of the default core.

If later admitted:

- exact executable provenance,
- invocation arguments,
- path handling,
- output parsing,
- sandbox expectations,
- license/distribution terms

must be reviewed.

Do not introduce FFmpeg/toktx/other executables merely because a library supports them.

---

## 15. Package Execution

Prepared packages are data.

They must not contain or execute arbitrary scripts/plugins by default.

If extensibility is ever introduced, it requires a separate security model.

---

## 16. Safe Failure

On parser/worker/native failure:

- preserve original source,
- preserve project data,
- mark operation failed,
- provide diagnostic evidence,
- avoid adopting partial/corrupt output.

Crash recovery and atomic save become required before commercial maturity.

---

## 17. Security Validation

Security-sensitive milestones should include:

- path traversal fixtures,
- malformed glTF/FBX fixtures,
- huge-dimension image fixture,
- excessive geometry fixture,
- archive bomb/traversal fixtures,
- cancelled worker job,
- native parser failure,
- package hash mismatch,
- unsupported package version.

---

## 18. Security Non-Claims

This source does not claim:

- sandboxing is already implemented,
- any parser is vulnerability-free,
- any native library is safe merely because it is widely used,
- commercial release security review is complete.

Physical proof begins after repository implementation.


---

## 19. Compressed Asset Decode Safety

Draco/KTX2/Basis and future compressed formats may amplify CPU/memory usage during decode.

Decoder admission must consider:

- expansion limits,
- malformed compressed payloads,
- worker isolation,
- cancellation,
- native/WASM crash behavior.

A decoder's permissive license does not remove its security/resource obligations.

## 20. Cache and Temp Security

Cache/scratch may contain decoded copies of private assets.

Requirements:

- local by default,
- safe permissions where platform supports them,
- no implicit upload,
- no package/export inclusion by accident,
- traversal-safe job directories,
- cleanup of abandoned temporary extraction.

## 21. Diagnostic Log Sanitization

Local logs/support bundles should avoid exposing:

- raw asset bytes,
- authentication secrets,
- private purchase evidence,
- unnecessary absolute paths.

User opt-in is required before including sensitive supporting files.


---

## 22. Translation Receipt Trust

A TranslationReceipt is untrusted input when read by another application.

A future RetroStage reader must validate:

- schema/version,
- allowed enum values,
- file/hash relationships,
- size limits.

The receipt may not request code execution or bypass import validation.
