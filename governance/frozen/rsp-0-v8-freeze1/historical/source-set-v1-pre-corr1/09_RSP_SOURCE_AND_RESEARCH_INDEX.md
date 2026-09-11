# RetroStage Prep — Source and Research Index

**Document ID:** `09_RSP_SOURCE_AND_RESEARCH_INDEX`  
**Role:** Canonical source map, historical-input index, research boundary, and terminology index  
**Project:** RetroStage Prep  
**Document date:** 2026-09-10  
**State:** `ACTIVE INDEX`

---

## 1. Canonical Sources

| Source | Authority |
|---|---|
| 00 | Product charter and invariants |
| 01 | Roadmap/gates/milestones |
| 02 | Current project/repository state |
| 03 | Architecture/package ownership |
| 04 | Engineering/review workflow |
| 05 | Durable decisions/deferred/open scope |
| 06 | Dependencies/licenses/native/WASM |
| 07 | Exact repository commands/validation |
| 08 | Active milestone |
| 09 | Source/research/historical index |
| 10 | Canonical Prep data and recipe semantics |
| 11 | Aesthetic profiles and quality |
| 12 | Workspace/UI/creator flow |
| 13 | Export/package/RetroStage interchange |
| 14 | Security/privacy/untrusted inputs |
| 15 | Comprehensive feature inventory/scope matrix |

---

## 2. Pre-Canonical Historical Input

The earlier file:

`RETROSTAGE-PREP-PROJECT-BOOTSTRAP.md`

is preserved as historical/pre-canonical design input.

It established important direction including:

- product mission,
- non-destructive translation,
- dependency candidates,
- package direction,
- development stages,
- repository separation.

After Source 00–15 adoption, the bootstrap is no longer the highest authority where a canonical source defines the same subject more precisely.

Do not delete it; use it to trace original intent.

---

## 3. RetroStage Maker Sources

RetroStage Maker project sources are external governing context only where the Prep–RSM boundary is relevant.

RetroStage Prep must not copy volatile RetroStage Maker implementation status into its own durable contracts.

When future interchange work begins, use the then-current RetroStage Maker sources/repository, not old assumptions.

---

## 4. External Research Categories

Research used to shape the source foundation includes:

### 3D processing
- Babylon.js,
- glTF-Transform,
- Khronos glTF Validator,
- meshoptimizer,
- ufbx,
- MikkTSpace,
- xatlas,
- Manifold,
- Assimp.

### image/color
- Pica,
- UPNG.js,
- Color.js,
- optional tinyexr/OpenColorIO/DirectXTex,
- PSX-style shader/reference repositories.

### execution/infrastructure
- Piscina,
- node-addon-api,
- Electron Forge,
- fflate,
- file-type,
- Zod.

### audio
- miniaudio,
- libsamplerate,
- libebur128.

### license/provenance
- SPDX identifiers/expressions and provenance practices.

External research does not itself become product authority.

Source 05/06 records admitted decisions.

---

## 5. Research Evidence Rule

When an external library is actually admitted:

- record the exact upstream,
- record exact version/commit,
- preserve relevant license evidence,
- record package/binary identity,
- avoid relying on remembered summaries.

Research from 2026-09-10 is not a permanent substitute for release-time verification.

---

## 6. Terminology

### Source
Original external content supplied to Prep.

### Prepared Output
A translated/normalized downstream asset produced by Prep.

### Variant
A prepared interpretation of a source under a recipe/profile.

### Recipe
Ordered canonical description of requested translation operations.

### Profile / Preset
Versioned coordinated aesthetic policy resolving into recipe defaults/constraints.

### Translation
Asset-level preparation toward a chosen aesthetic target.

### Preview
Derived visualization; not automatically baked output.

### Provenance
Operational source/license/acquisition/evidence metadata.

### Prepared Package
Versioned transport package for prepared content and metadata.

### RetroStage Bridge
Future interoperability adapter between Prep output and RetroStage Maker intake.

### Canonical Prep Data
Persisted data whose meaning is owned by RetroStage Prep.

### RetroStage Canonical Data
Persisted data owned by RetroStage Maker; Prep does not create it directly.

---

## 7. “PS1 / PS2” Interpretation

In product sources, terms such as:

- PS1,
- PSX,
- early-PS2,
- survival-horror,
- atmospheric,

refer to aesthetic/production targets.

They must not be read as claims that every output reproduces exact original hardware behavior.

Historical-accuracy marketing wording remains an open decision.
