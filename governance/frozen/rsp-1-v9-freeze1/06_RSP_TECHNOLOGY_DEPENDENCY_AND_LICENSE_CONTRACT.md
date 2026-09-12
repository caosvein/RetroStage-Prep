# RetroStage Prep — Technology, Dependency, Native/WASM, and Commercial License Contract

**Document ID:** `06_RSP_TECHNOLOGY_DEPENDENCY_AND_LICENSE_CONTRACT`  
**Role:** Technology baseline, dependency admission, commercial-license, binary, and notice authority  
**Project:** RetroStage Prep  
**Document date:** 2026-09-10 (candidate matrix/policy unchanged from
V8-FREEZE1; RSP-1 physical admission status appended 2026-09-11 by the V9
RSP-1-alignment candidate, see final section; identity finalized 2026-09-12
by RSP-1F promotion preparation; State line corrected 2026-09-12 by
RSP-1F-CORR3 from an unconditional "RSP-1, CLOSED" claim to gated wording)  
**Source-set revision:** `RSP-SOURCES-V9-FREEZE1` (final accepted revision;
policy/matrix content below is otherwise byte-identical to
`RSP-SOURCES-V8-FREEZE1`)  
**State:** `ACTIVE DEPENDENCY POLICY / apps/desktop AND packages/contracts DEPENDENCIES PHYSICALLY ADMITTED (RSP-1 PHYSICAL SCOPE) — SEE FINAL SECTION; RSP-1 CLOSED / PASS EFFECTIVE ONLY UPON VERIFIED PROMOTION OF RSP-SOURCES-V9-FREEZE1 — NOT YET EFFECTIVE; ALL OTHER CANDIDATES STILL NOT PHYSICALLY ADMITTED`

---

## 1. Core Rule

A library being popular, technically excellent, or permissively licensed at the repository root does not automatically make its exact packaged form approved.

Admission must consider:

- exact package/version,
- direct license,
- transitive licenses,
- bundled binaries,
- native/WASM artifacts,
- codec configuration,
- optional dependencies actually enabled,
- attribution/notice obligations,
- platform packaging,
- security/update posture.

---

## 2. License Preference

Preferred classes:

- MIT,
- MIT-0,
- Apache-2.0,
- BSD-2-Clause,
- BSD-3-Clause,
- ISC,
- Zlib,
- CC0/Public Domain where valid and appropriate.

Conditional classes include:

- custom permissive licenses,
- dual-license projects,
- LGPL depending on linking/distribution path,
- binary/tool distributions with separate terms,
- patent/codec-sensitive stacks.

Default rejection classes without explicit commercial/legal approval:

- GPL for proprietary linked/bundled core where incompatible,
- AGPL,
- SSPL-like restrictive source-availability terms,
- non-commercial licenses,
- no-derivatives licenses where modification is required,
- “all rights reserved” code,
- ambiguous source with no usable license.

---

## 3. Candidate Dependency Matrix

| Project | Role | License family | Source-level decision |
|---|---|---|---|
| Babylon.js 9 | preview / animation / shaders | Apache-2.0 | ADOPT / CORE |
| glTF-Transform | GLB/glTF processing | MIT | ADOPT / CORE |
| Khronos glTF Validator | structural validation | Apache-2.0 | ADOPT / CORE |
| meshoptimizer | simplification / optimization | MIT | ADOPT / CORE |
| Zod | schema/runtime validation | MIT | ADOPT / CORE |
| file-type | binary file identification | MIT | ADOPT |
| fflate | archive/package handling | MIT | ADOPT |
| Color.js | perceptual color operations | MIT | ADOPT |
| Piscina | worker pool | MIT | ADOPT |
| Pica | image resize | MIT | ADOPT |
| UPNG.js | PNG/palette processing | MIT | ADOPT |
| ufbx | FBX/OBJ intake | MIT/Public Domain | ADOPT CANDIDATE / NATIVE-WASM REVIEW |
| MikkTSpace / mikktspace-wasm | tangents | permissive/MIT wrapper | ADOPT CANDIDATE / WASM REVIEW |
| node-addon-api | C/C++ Node bridge | MIT | ADOPT WHEN NATIVE LANDS |
| xatlas | UV unwrap/atlas | MIT | DEFERRED ADOPT CANDIDATE |
| maxrects-packer | atlas packing | MIT | DEFERRED ADOPT CANDIDATE |
| Manifold | topology/repair operations | Apache-2.0 | CONDITIONAL |
| miniaudio | audio foundation | MIT-0/Public Domain | AUDIO-GATED |
| libsamplerate | resampling | BSD-2-Clause | AUDIO-GATED |
| libebur128 | loudness/true peak | MIT | AUDIO-GATED |
| tinyexr | EXR/HDR intake | BSD-3-Clause | OPTIONAL |
| OpenColorIO | professional color management | BSD-3-Clause | DEFER |
| DirectXTex | Windows texture adapter | MIT | OPTIONAL WINDOWS |
| Electron Forge | packaging/release | MIT | DEV/RELEASE ADOPT |
| spdx-expression-parse (candidate) | SPDX expression parsing | MIT candidate; exact admission required | PROVENANCE-GATED CANDIDATE |
| SPDX License List data (candidate) | standard license identifiers/metadata | exact dataset license/version review required | PROVENANCE-GATED CANDIDATE |
| Sharp | native image processing | permissive ecosystem/native chain | CONDITIONAL |
| Assimp | broad 3D importer | BSD-3-Clause | DEFER |
| ozz-animation | skeletal animation | MIT | DEFER |
| Animation Compression Library | runtime animation compression | MIT | DEFER TO RSM |
| Draco decoder path | compressed glTF source intake | Apache-2.0 core / exact binary-WASM review | CONDITIONAL INTAKE |
| Draco encoder path | output mesh compression | Apache-2.0 core / exact binary-WASM review | DEFER TO COOKING |
| KTX2/Basis decoder path | compressed texture source intake | permissive core / exact binary-WASM review | CONDITIONAL INTAKE |
| Basis/KTX encoder tooling | output texture cooking | permissive core / binary audit | DEFER TO COOKING |
| FFmpeg | codecs/transcoding | build-dependent LGPL/GPL surface | DO NOT BUNDLE BY DEFAULT |
| libimagequant | palette quantization | commercial-license concern | REJECT unless separately licensed |

This table is a source-level candidate registry, not proof of installation or release compliance.

---

## 4. Core Placement

### Babylon.js 9
Use for derived preview, animation playback/retarget preview, and custom presentation.

Do not persist Babylon objects.

### glTF-Transform
Use as the primary GLB/glTF manipulation document model.

Do not allow its optional codec/tool integrations to enter automatically.

### Khronos glTF Validator
Use as structural/spec validator.

Translate technical diagnostics into Prep-facing diagnostics without hiding original evidence.

### meshoptimizer
Use for mesh simplification/optimization primitives.

Prep owns:
- target policy,
- silhouette priorities,
- static/skinned policy,
- acceptance thresholds.

### Color.js
Use for color-science primitives.

Prep owns the aesthetic palette policy.

### Piscina
Use as a worker-pool implementation candidate.

Canonical domain must not depend on Piscina-specific task objects.

---

## 5. Native/WASM Admission

Every admitted native/WASM component requires:

```text
name
version/commit
upstream
license
source identity
binary/WASM identity
SHA-256
build origin
platform/architecture
transitive native dependencies
packaging location
update procedure
security/resource notes
```

No opaque binary may be checked in or downloaded at runtime without an explicit source/security decision.

---

## 6. ufbx

Intended role:

```text
FBX/OBJ
↓
ufbx
↓
neutral intake result
↓
Prep processing path
```

ufbx does not become a second canonical document model.

Binding strategy remains open until RSP-14.

---

## 7. MikkTSpace

Intended role:

- tangent regeneration after topology changes,
- especially for early-PS2 profiles preserving tangent-dependent material detail.

It is not mandatory for PS1 Raw profiles that deliberately remove such detail.

---

## 8. Texture Stack

Default preferred path:

```text
decode/intake
↓
Pica spatial resize
↓
Color.js perceptual analysis
↓
Prep palette policy
↓
UPNG.js PNG/palette output where appropriate
```

Do not introduce Sharp/libvips until measured need justifies the native chain.

---

## 9. Audio Stack

When audio opens, preferred investigation order:

```text
miniaudio
+
libsamplerate
+
libebur128
```

Goals:

- avoid FFmpeg by default,
- keep the format scope bounded,
- provide standards-based loudness rather than treating RMS as loudness.

---

## 10A. Compressed Source Intake vs Output Cooking

RetroStage Prep separates:

```text
SOURCE DECODING
≠
OUTPUT ENCODING / COOKING
```

For first-class GLB/glTF intake, a source may depend on compressed features such as:

- Draco mesh compression,
- KTX2/Basis texture payloads.

Policy:

1. decoder admission is a source-intake decision;
2. encoder/cooking admission is a separate output/runtime decision;
3. exact native/WASM/binary artifacts require Source 06 admission;
4. if a required decoder is not admitted, the source must fail visibly with an unsupported-feature diagnostic;
5. partial translation that silently ignores compressed data is forbidden.

This distinction prevents `DEFER COOKING` from accidentally becoming `CLAIM FULL INPUT SUPPORT`.

---

## 10. Reference Projects

PSX/retro shader repositories may be studied where license permits.

They are not automatically production dependencies.

Preferred model:

```text
study technique
→ document algorithm
→ implement RetroStage Prep-owned Babylon path
```

Do not add Three.js or Godot as runtime dependencies solely to reuse retro shaders.

---

## 11. Dependency Locking

After repository establishment:

- exact versions are lockfile-controlled,
- dependency updates are explicit tasks,
- major-version changes require affected validation,
- native/WASM hashes are reviewed,
- release notice generation is validated.

Do not use floating Git branches/URLs for production dependencies.

---

## 12. SBOM and Notices

Commercial release should be able to produce:

- direct dependency list,
- transitive dependency list,
- native/WASM inventory,
- third-party notices,
- license texts where required,
- optional SBOM.

Exact SBOM tooling is not yet frozen.

---

## 13. Dependency Removal

A dependency should be removable if:

- its responsibility can be replaced behind an existing interface,
- persisted project meaning does not depend on its private object model.

This is another reason third-party libraries must not own canonical semantics.

---

## 14. Release-Level Review

Source-level admission is not final legal clearance.

Before commercial distribution:

- inspect exact lockfile,
- inspect packaged application,
- inspect native/WASM payload,
- inspect enabled codecs,
- inspect notices,
- confirm no rejected/accidental dependency entered transitively,
- record release-specific evidence.


---

## 15. SPDX Implementation Direction

Provenance semantics may use SPDX identifiers/expressions.

The exact parser/data implementation remains milestone-gated.

Do not bind canonical provenance semantics to one package's private AST.

## 16. Source-Format Feature Admission

Format support is feature-granular.

Example:

```text
glTF JSON parsing          → admitted
Draco decode               → not yet admitted
KTX2 decode                → not yet admitted
unknown extension preserve → policy-dependent
```

The UI/diagnostics must report the actual admitted capability, not merely the file extension.


---

## 17. Semantic Capability Names

Profiles and recipes depend on Prep semantic capabilities, not package names.

Examples:

```text
SIMPLIFY_MESH
REGENERATE_TANGENTS
PERCEPTUAL_PALETTE_REDUCE
DECODE_DRACO_SOURCE
DECODE_KTX2_SOURCE
```

The physical implementation may change without changing profile meaning when compatibility is preserved.

Source 18 owns capability resolution.

## 18. Processing Backbone Placement

glTF-Transform is the preferred initial GLB/glTF manipulation backbone.

This does not grant it canonical ownership.

ufbx/native parsers normalize into Prep-owned semantics before general translation planning.


---

## 19. Babylon 9 Retargeting Placement

Babylon.js 9 `AnimatorAvatar.retargetAnimationGroup()` is an admitted architectural direction for later retarget preparation/preview work, subject to exact-version admission when the animation milestone opens.

Relevant capability assumptions to validate against the admitted version:

- source animation groups target transform nodes, as is typical for glTF-loaded animation,
- source/target name mapping may be overridden with node-name remapping,
- reference/rest-pose transform differences may be compensated,
- root-position scaling may be applied,
- optional ground-reference correction may be applied,
- hierarchy checks and unmatched-target diagnostics are relevant,
- the source animation must be restored to its correct rest/reference pose before retargeting,
- the returned retargeted animation group is a new derived object; the source group is not canonical-mutated.

RetroStage Prep must wrap these primitives in its own:

- `RetargetProfile`,
- skeleton/rest-pose identity,
- diagnostics,
- preview-vs-bake state,
- output validation.

Babylon implementation details do not become canonical motion semantics.

---

## 20. RSP-1 Physical Admission Status (added by V9 RSP-1-alignment candidate, 2026-09-11)

The following are physically admitted in the committed repository as of
`33e72f00e682e6ef16f4672026bd14f6864af071` (RSP-1D-CORR1, pushed). Everything
else in the candidate matrix above (§3) remains a source-level candidate only —
not installed, not physically admitted.

### Toolchain (not product dependencies)

- Node `v24.21.0` (admitted RSP-1A baseline: 24.21.x)
- pnpm `12.3.4`
- TypeScript `6.0.3`, ESLint `10.10.0`, typescript-eslint `8.70.0`,
  `@types/node` `24.13.4` (root devDependencies)

### `apps/desktop` (RSP-1B)

| Package | Version | License | Role |
|---|---|---|---|
| electron | 44.3.0 | MIT | devDependency — desktop shell runtime |
| vite | 8.3.0 | MIT | devDependency — build/dev |
| @vitejs/plugin-react | 6.1.1 | MIT | devDependency — build/dev |
| react | 19.3.0 | MIT | dependency — renderer UI |
| react-dom | 19.3.0 | MIT | dependency — renderer UI |
| @types/react | 19.3.0 | MIT | devDependency |
| @types/react-dom | 19.3.0 | MIT | devDependency |

Native/WASM review completed and recorded outside this source set, in
`docs/dependency-admission/RSP-1B_DESKTOP_SHELL_ADMISSION.md`:

- Electron 44.3.0's own bundled native runtime (§4 of that document),
- Rolldown, the native bundler Vite 8.3.0 uses at build/dev time (§3 of that
  document) — load proof recorded there is **current-machine**, not
  clean-machine; clean-clone proof was separately established for the whole
  repository install/build/dev chain in RSP-1D FINAL (not specifically a
  clean-machine proof of the Rolldown binary in isolation).

No rejected license (§2 default-rejection classes) was found in the resolved
dependency tree for either package.

### `packages/contracts` (RSP-1C)

Zero runtime or dev dependencies. No native/WASM component. No admission
review required or performed.

### Not physically admitted

Every other entry in the §3 Candidate Dependency Matrix — Babylon.js 9,
glTF-Transform, Khronos glTF Validator, meshoptimizer, Zod, file-type, fflate,
Color.js, Piscina, Pica, UPNG.js, ufbx, MikkTSpace, node-addon-api, xatlas,
maxrects-packer, Manifold, miniaudio, libsamplerate, libebur128, tinyexr,
OpenColorIO, DirectXTex, Electron Forge, spdx-expression-parse, SPDX License
List data, Sharp, Assimp, ozz-animation, Animation Compression Library, Draco
decoder/encoder paths, KTX2/Basis decoder/encoder paths, FFmpeg,
libimagequant — remains exactly as classified in §3: a source-level candidate,
not installed, not physically admitted. RSP-1 did not implement product
functionality and did not need any of them.
