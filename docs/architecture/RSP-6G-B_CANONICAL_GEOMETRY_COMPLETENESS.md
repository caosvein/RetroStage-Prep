# RSP-6G-B: Canonical Geometry Completeness (B1 asset-safe cleanup, B2 static attribute quantization)

> This is ONE reviewed implementation slice with two ordered internal
> sub-slices (B1, then B2). B1 was gated and is NOT a separately committed
> unit. Nothing here is a product default, a recommendation, a gate
> threshold, a preset, or a calibrated number. Every quantizing number that
> appears in this document is an explicit, caller-authored, TEST-ONLY value.
>
> This document does not claim RSP-6G-B closed, RSP-6G closed, RSP-6
> closed, or RSP-7 authorized. Independent review comes after this slice.
>
> This revision incorporates CORR1 (section 12): B1 no longer creates any new
> shared ownership of downstream-mutable geometry accessors, and a B recipe
> that authors a same-stage order the worker cannot honor is rejected before
> execution. Nothing else in the accepted B1/B2 design changed.

Governing contract: `RSP6G_PLANNING_CORR1.md` (Project doc
`claude/RSP-6G_PLANNING_CORR1.md`). Companion documents: the RSP-6G-A
`RSP-6G-A_MEASUREMENT_HARNESS.md` / `RSP-6G-A_MEASUREMENT_EVIDENCE.md`
(the harness this slice extends) and the RSP-6A..6F architecture notes.

Verbatim working principles for this slice:

- "This is ONE reviewed implementation slice."
- "NO NEW DEPENDENCY."
- "B1: prove safe or leave the resource untouched. B2: quantize only
  admitted static attributes or fail closed. Never trade semantic
  preservation for checklist completion. Never change source bytes. Never
  hide output-changing behavior from identity."

## 1. Baseline and provenance

| item | value |
| --- | --- |
| repository / branch | `caosvein/RetroStage-Prep`, `main` |
| baseline | `HEAD = origin/main = 5e7a271b8aa115f549f62666e6312c1447ec46e0`, nothing staged |
| canonical authority | `RSP-SOURCES-V10-FREEZE1`, `verify:frozen` aggregate digest `e31f804a8822245f12f84eb69923f96f37b0556862731ada8dc31e4b7d021036` |
| RSP-6G-A implementation commit | `a404162156b385800d19023e5bb2dc2f10d15610` |
| new dependencies | none (`verify:dependency-baseline` PASS; no `@gltf-transform/functions`, no meshoptimizer encoder subpath, no native/WASM) |
| version markers introduced | `rsp6g-b1-asset-safe-cleanup-v1`, `rsp6g-b2-attribute-quantizer-v1` (see section 6) |

All changes are uncommitted, unstaged working-tree changes against that
baseline. `AGENTS.md` and `PROJECT-STATE.md` are untouched.

## 2. B1: Asset-safe cleanup / prune / dedup

### 2.1 Shape

B1 follows the same three-layer split the earlier geometry slices use, so
that the proof logic stays free of any glTF-Transform object:

| layer | module | responsibility |
| --- | --- | --- |
| pure planner (`@retrostage-prep/geometry`) | `asset-safe-cleanup.ts`, `-types.ts`, `-version.ts` | turns a Document-free `AssetSafeCleanupSnapshot` into an `AssetSafeCleanupPlan`; validates plans and evidence structurally |
| Document adapter (`@retrostage-prep/intake`) | `asset-safe-cleanup-adapter.ts` | projects a parsed DERIVED Document into a snapshot, applies only `AUTO_SAFE` items, re-measures, proves idempotence |
| job / worker / recipe / operation | `asset-safe-cleanup-{job,worker,protocol,recipe,operation-definition}.ts` plus the candidate-worker and ladder wiring | trusted recipe parsing, worker wire contract, identity and capability admission |

The planner emits a closed vocabulary: actions `PRUNE`, `DEDUP_DROP`,
`DEDUP_SURVIVOR`, `REPORT_UNREFERENCED`, `REPORT_DUPLICATE`,
`RETAIN_NOT_PROVEN_SAFE`; dispositions `AUTO_SAFE`, `REPORT_ONLY`,
`NOT_PROVEN_SAFE`; and 18 stable reason codes. Only an `AUTO_SAFE` item can
ever be applied. Every item carries a structural source-index locator
(`accessors[3]`), never a display name or a path.

### 2.2 Proof table (what is proven safe, and what is not)

| class | action when proven | proof required | otherwise |
| --- | --- | --- | --- |
| ACCESSOR prune | remove | no non-root referrer of ANY kind: primitive attribute or indices, morph-target attribute, skin inverse-bind matrices, animation sampler input or output, or an unclassified parent; no `extras`; no attached extension payload | retained. An accessor with any referrer at all (including an unclassified one) is simply not unreferenced; an unreferenced one carrying extras or an extension payload is `NOT_PROVEN_SAFE` (`EXTRAS_PRESENT`, `EXTENSION_PAYLOAD_PRESENT`) |
| ACCESSOR dedup | rebind every referrer to the survivor, then remove the duplicate | ONLY for accessors no downstream-mutable geometry domain references. Identical content hash, componentType, element type, normalized flag, count, byteLength and min/max; not sparse; identical referrer ROLE signature (same semantic roles, wherever they sit); equal name and extras; no extension payload; no unknown referrer; and NO member referenced as a primitive attribute, primitive indices or morph-target attribute. Survivor is the lowest source index. In practice only read-only-downstream accessors qualify: animation sampler input or output and skin inverse-bind matrices | `NOT_PROVEN_SAFE` with one of `SPARSE_ACCESSOR`, `NO_PAYLOAD_AVAILABLE`, `DOWNSTREAM_MUTATION_ALIASING_HAZARD`, `REFERRER_ROLE_SIGNATURE_MISMATCH`, `METADATA_MISMATCH`, `UNKNOWN_REFERRER`, `EXTENSION_PAYLOAD_PRESENT` |
| IMAGE prune | remove | unreferenced, or referenced only by materials this same plan prunes (`UNREFERENCED_AFTER_CASCADE`); no extras; no extension payload; no unknown referrer | retained |
| IMAGE dedup | rebind, then remove | identical ENCODED bytes (never decoded pixels), identical mimeType, equal name, uri and extras, no extension payload, no unknown referrer | `NOT_PROVEN_SAFE` (`MIME_TYPE_MISMATCH`, `METADATA_MISMATCH`, ...) |
| MATERIAL prune | remove | unreferenced; no extras; no attached extension payload | retained |
| MATERIAL dedup | never | materials, textures and samplers are never merged | duplicates are reported only (`DUPLICATE_REPORT_ONLY`) |

Two rules deserve emphasis because they are the ones a heuristic library
prune would not honour:

1. The accessor referrer role signature deliberately omits the mesh and
   primitive location. Two byte-identical accessors are dedup-compatible
   only if they play the same SEMANTIC roles. A POSITION accessor and a
   NORMAL accessor that happen to hold identical bytes are never merged
   (tests ASC-P6, ASC-D4).
2. `DOWNSTREAM_MUTATION_ALIASING_HAZARD` (CORR1 Blocker 1). B1 must not
   CREATE new shared ownership of any accessor a later stage may mutate in
   place. RSP-6B geometry preparation (`geometry-preparation-adapter.ts`) is
   the one intake stage that rewrites accessor arrays in place
   (`gatherAccessorRows` then `setArray`, and `indexAccessor.setArray` on
   both index paths). If cleanup deduplicated two byte-identical geometry
   accessors that belong to different meshes, the merge would rebind both
   meshes to ONE accessor, and preparing mesh A alone would then rewrite the
   bytes mesh B still reads. Equal bytes are therefore never sufficient
   evidence that two primitive-attribute, primitive-indices or
   morph-target-attribute accessors can share one owner, whether their
   referrers sit in the same mesh or in different meshes: every such group is
   retained `NOT_PROVEN_SAFE` with `DOWNSTREAM_MUTATION_ALIASING_HAZARD`
   (tests ASC-P9, ASC-D6, ASC-D18, ASC-D19). This is a CREATE-sharing rule;
   sharing that already exists in the source is not the target, and is neither
   introduced nor removed here. The hazard is checked before role-signature
   bucketing, so identical bytes at different geometry roles (a unit sphere's
   POSITION and NORMAL) are labelled with the hazard rather than a role
   mismatch. Read-only-downstream domains (animation sampler input/output,
   skin inverse-bind matrices) still deduplicate, and image deduplication is
   unaffected (tests ASC-P21, ASC-D2, ASC-D22).

The whole planner is RSP-owned code over `@gltf-transform/core`'s public
graph API. `@gltf-transform/functions`' `prune`/`dedup` were deliberately
NOT used: they are heuristic generalizations that cannot express this proof
table, and importing them would also be a new dependency.

### 2.3 Report-only and never-mutated classes

| class | treatment |
| --- | --- |
| TEXTURE_DECLARATION, SAMPLER_DECLARATION | JSON-level constructs that glTF-Transform folds into `TextureInfo`; they are not Document entities, so they can never be removed. Reported as `NOT_REPRESENTED_IN_DOCUMENT_GRAPH` |
| MESH, PRIMITIVE, NODE, SCENE, CAMERA, LIGHT, SKIN, ANIMATION | never mutated. Unreferenced ones are reported as `LOCATOR_IDENTITY_PRESERVATION`: removing any of them would renumber a locator or index identity this slice refuses to disturb |
| accessor/image/material candidates the planner cannot prove | `RETAIN_NOT_PROVEN_SAFE`, reason-coded, counted in `notProvenSafeCount` |

The mutable set is exactly `{ACCESSOR, IMAGE, MATERIAL}`
(`ASSET_SAFE_CLEANUP_MUTABLE_CLASSES`). A plan carrying an `AUTO_SAFE` item
in any other class is rejected by the plan validator
(`an AUTO_SAFE item is only permitted for ACCESSOR/IMAGE/MATERIAL`), and the
applier independently refuses one
(`APPLICATION_PRECONDITION_FAILED: ... is in a class no cleanup may mutate`).

### 2.4 Opaque-extension rule

The worker registers exactly five extensions with `NodeIO`:
`KHR_lights_punctual`, `KHR_materials_pbrSpecularGlossiness`,
`KHR_materials_specular`, `KHR_materials_unlit`, `KHR_texture_transform`
(`ASSET_SAFE_CLEANUP_REGISTERED_EXTENSION_NAMES`, kept identical to the
other intake workers by a drift-guard test that greps every worker source).
The snapshot records every extension the source DECLARES
(`extensionsUsed`/`extensionsRequired`) or is OBSERVED to use inside an
`extensions` object.

Any observed extension the worker did not register is OPAQUE: its payload is
invisible to the derived Document and may reference any accessor, image or
material by index. The rule is therefore global and conservative: while any
opaque extension is observed, every otherwise-`AUTO_SAFE` ACCESSOR, IMAGE
and MATERIAL item degrades to `NOT_PROVEN_SAFE` with reason
`OPAQUE_EXTENSION_PRESENT`, and the plan's `opaqueExtensionBlock` records
`blocked: true`, the sorted unregistered names and the affected classes.
Harness case `B1-cleanup/opaque-extension-blocks-material-prune` exercises
this: an otherwise-prunable unreferenced material is retained
(`materials 1/1`, outcome `NO_CHANGE`) in all three tiers.

### 2.5 Application semantics

`applyAssetSafeCleanupPlan` mutates ONLY the worker's derived Document, in
this order:

1. Verify every `AUTO_SAFE` item against the LIVE Document before any
   mutation: prune targets must still exist and have zero non-root
   referrers (a target that gained a referrer, or is still referenced by a
   retained resource, aborts with `APPLICATION_PRECONDITION_FAILED`); dedup
   drops must still be byte-identical to their planned survivor.
2. Dedup rebinds every referrer with glTF-Transform's generic `swap`
   (link attributes such as texture or accessor usage are preserved), then
   disposes the duplicate. Prunes dispose the unreferenced resource. The
   applier independently refuses, BEFORE any mutation, an accessor dedup item
   whose drop or planned survivor is owned by a primitive or a morph target
   (`APPLICATION_PRECONDITION_FAILED` naming
   `DOWNSTREAM_MUTATION_ALIASING_HAZARD`), so even a plan built from a
   dishonest snapshot cannot create shared geometry ownership (test ASC-D20).
3. Re-measure. `countsAfter` is MEASURED from the mutated Document and JSON,
   never computed from the plan. Every removal must be observed
   (`... was not disposed`, `survivor ... was disposed`, `a referrer ... was
   not rebound` are all `APPLICATION_VERIFICATION_FAILED`), and measured
   counts must equal planned counts.
4. Re-plan over the cleaned Document (idempotence proof). A non-empty second
   plan is `NOT_IDEMPOTENT`. The evidence records
   `secondPassPlannedRemovalCount`, which is `0` in every harness case.

Failure is TERMINAL for the job: `CLEANUP_FAILED` with one of
`RESOURCE_LIMIT`, `INVALID_SNAPSHOT`, `APPLICATION_PRECONDITION_FAILED`,
`APPLICATION_VERIFICATION_FAILED`, `NOT_IDEMPOTENT`. A job never continues
past a failed cleanup with an uncleaned Document while still claiming
cleanup. The pass is bounded by a caller-supplied
`{maxResourceCount, maxHashedBytes}` budget; no default is ever invented.

The cleaned Document is never serialized, never written and never adopted
as canonical. The wire result is validated EVIDENCE only
(`AssetSafeCleanupEvidence`: plan, before and after counts, applied removal
count and payload bytes, second-pass count, `outcome` `APPLIED` or
`NO_CHANGE`).

### 2.6 Operation, recipe, stage and propagation

| aspect | decision |
| --- | --- |
| operation type | `AssetSafeCleanup`, its own operation (never folded into `GeometrySafeTechnicalCleanup`, which is RSP-6B primitive-level cleanup, nor into `SimplifyMesh`) |
| stage / class | `TOPOLOGY` (30), `BAKED_ASSET_OPERATION`, `LOGICALLY_DETERMINISTIC` |
| capability | `ASSET_SAFE_CLEANUP` at implementation version `rsp6g-b1-asset-safe-cleanup-v1` |
| parameters | none. The closed key set is EMPTY: cleanup policy is a fixed conservative proof table, so any parameter key is rejected rather than silently ignored |
| invalidates | `assetPayloadBytes`, `assetResourceInventory` (deliberately no geometry-value tag: cleanup never changes vertex values, connectivity, or triangle/vertex counts) |
| preserves | every governed `PreservationFeature` |
| loss dimension | `metadataExtensionInformation` (removing an unreferenced resource discards its own unreferenced metadata; declaring a dimension is not a claim that it is measured) |
| execution gate | a tier runs cleanup only when its trusted parse carries `assetSafeCleanupRequested` (derived from the recipe) AND the caller supplied `assetSafeCleanupExecution = {resourceBudget}` |

Propagation into the derived downstream candidate is structural, not
conventional: inside the candidate worker, cleanup is the FIRST mutation of
the job's derived Document, after the identity-binding check and before
Stage-40 basis resolution, RSP-6B preparation and RSP-6C simplification, so
every later stage consumes the cleaned state. The worker's call sequence
fixes cleanup before simplification, and the trusted ladder recipe parser
rejects a recipe that authors `SimplifyMesh` before `AssetSafeCleanup` with
`INVALID_OPERATION_ORDER` before any worker runs, so the resolved plan can
never disagree with what executes (section 4 and CORR1 Blocker 2, tests
CL-O1..7, CLD-O, OR1). Cleanup never disposes a Mesh or Primitive, so the primitive
handles the worker already holds stay valid. `CLEANING_ASSETS` is a real
extra progress phase ONLY when cleanup was requested; a legacy payload keeps
the byte-identical four-phase numbering (test CJ-4).

### 2.7 B1 evidence (harness, test-only)

Harness cases `B1-cleanup/*` and the chain case `B1+B2-chain/*` run the real
built production path through all three ladder tiers (regenerated for CORR1;
the exact-duplicate-accessors cases of the earlier revision are replaced by
the alias-safety and image-dedup cases below):

| case | outcome | removed | payload bytes removed | accessors before/after | images before/after | materials before/after | hazard-retained accessors | second pass |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| exact-duplicate-geometry-accessors-retained | `NO_CHANGE` | 0 | 0 | 8 / 8 | 0 / 0 | 0 / 0 | 8 | 0 |
| exact-duplicate-images | `APPLIED` | 1 | 70 | 4 / 4 | 2 / 1 | 1 / 1 | 2 | 0 |
| unreferenced-material | `APPLIED` | 1 | 0 | 4 / 4 | 0 / 0 | 1 / 0 | 2 | 0 |
| opaque-extension-blocks-material-prune | `NO_CHANGE` | 0 | 0 | 4 / 4 | 0 / 0 | 1 / 1 | 2 | 0 |
| control-nothing-to-remove | `NO_CHANGE` | 0 | 0 | 4 / 4 | 0 / 0 | 0 / 0 | 2 | 0 |
| B1+B2 chain (exact-duplicate-images, then attribute quantization on the cleaned candidate) | `APPLIED` | 1 | 70 | 4 / 4 | 2 / 1 | 1 / 1 | 2 | 0 |

`hazard-retained accessors` counts accessor items the plan retained solely
because of `DOWNSTREAM_MUTATION_ALIASING_HAZARD`. In every case except the
first, the 2 are the harness sphere's own POSITION and NORMAL accessors, which
hold identical bytes on a unit sphere and are retained by the same rule; in
the first case the source deliberately carries four byte-identical geometry
accessor pairs (8 accessors), none of which is merged.

The evidence is identical across the three tiers in every case
(`cleanupEvidenceIdenticalAcrossTiers`), the second pass is always empty
(`cleanupSecondPassAlwaysEmpty`), no geometry accessor is ever merged
(`cleanupNeverMergedGeometryAccessors`), the hazard retention is observed
(`cleanupHazardRetentionObserved`), and image deduplication is observed
(`cleanupImageDedupObserved`). The chain case reaches a GENERATED attribute
candidate with `ready = true` in all three tiers, which is the proof that B1's
rebinding (here, of the deduplicated image) propagates into the derived
candidate B2 then quantizes. The yield on this corpus is modest by
construction, and CORR1 reduces it on purpose: low yield is not a defect,
because B1's contract is safety, not size.

## 3. B2: Static geometry attribute quantization

B2 quantizes VALUES of admitted static attributes inside their existing
Float32 storage. It is not a storage encoding: no normalized-integer
accessor type, no `KHR_mesh_quantization`, no meshoptimizer encoder filter,
no export. Every quantized buffer is a newly allocated Float32 array; a
source accessor is never written.

### 3.1 Admitted and blocked domains

`classifyGeometryAttributeDomain` is a pure, buffer-free classifier. A
semantic that is not admitted is PRESERVED byte-for-byte when it is simply
present, and an explicit request to quantize it fails closed.

| domain | status | behaviour |
| --- | --- | --- |
| `NORMAL` | ADMITTED | octahedral-grid snap, reconstruct, normalize (3.2). Requires Float32, finite, non-zero. A zero or non-finite normal fails the WHOLE request closed (`INVALID_VALUES`); no partial output |
| `TEXCOORD_n` | ADMITTED for explicitly selected sets only | per-axis grid snap in UV units (3.3); an unselected set is never touched; no UV regeneration or re-projection; `n <= 255` |
| `POSITION` | not admitted here | owned by `QuantizeGeometryPositions` (RSP-6F); category `POSITION_OWNED_BY_POSITION_QUANTIZER` |
| `TANGENT` | never quantized | an existing valid tangent is preserved; an invalid or stale one is regenerated only by the existing tangent repair; `TANGENT_NEVER_QUANTIZED` |
| `COLOR_n` | preserved | an explicit request fails closed `ATTRIBUTE_DOMAIN_NOT_ADMITTED` (`COLOR_PRESERVED`) |
| `JOINTS_n`, `WEIGHTS_n` | fail closed | `SKIN_JOINTS_WEIGHTS`; skinned geometry is out of scope |
| morph targets | fail closed | `MORPH_TARGET` |
| custom / unknown attributes | preserved | `CUSTOM_OR_UNKNOWN` (also `TEXCOORD_n` above the admitted range) |
| normalized-integer storage of NORMAL or TEXCOORD | not rewritten | `ATTRIBUTE_STORAGE_NOT_FLOAT32`; the accessor is preserved untouched |

The recipe parser has the mirror-image rule: a parameter key that NAMES a
non-admitted domain (`position(s)`, `tangent(s)`, `color(s)`,
`vertexColor(s)`, joints/weights/skin, morph, custom) fails closed with a
reason beginning `ATTRIBUTE_DOMAIN_NOT_ADMITTED:`, and any other unknown key
is rejected as an output-relevant field the parser would otherwise silently
ignore. Nothing is silently accepted or silently ignored.

The adapter (`resolveGeometryAttributeInputs`) PROVES each requested
attribute before any quantizer runs, with stable codes:
`ATTRIBUTE_DOMAIN_NOT_ADMITTED` (skinned or morphed primitive),
`ATTRIBUTE_UNAVAILABLE` (requested but absent, or no backing array),
`ATTRIBUTE_STORAGE_NOT_FLOAT32`, and `INVALID_REQUEST` (wrong element type,
or a count that disagrees with the shared vertex domain).

### 3.2 NORMAL: octahedral-grid snap

Per vertex, in double precision until the final Float32 store:

1. `l1 = |x| + |y| + |z|`; a zero `l1` is a zero normal and fails the request closed.
2. Project onto the octahedron, `p = n / l1`.
3. Octahedral map `(u, v)`: `(px, py)` when `pz >= 0`, else the fold
   `((1 - |py|) * sign(px), (1 - |px|) * sign(py))`, where `sign` maps both
   `+0` and `-0` to `+1`.
4. Snap `u` and `v` to the grid `k / levels`, integer `k` in `[-levels, levels]`
   (so `0` and `+/-1` are always exact grid points), rounding half AWAY from
   zero via the package's own `roundHalfAwayFromZero` (never `Math.round`).
5. Reconstruct `z = 1 - |u| - |v|` and un-fold when `z < 0`.
6. Normalize by the L2 length.
7. Store as Float32 with `-0` canonicalized (`canonicalizeZero`).

`levels` is an integer in `[1, 2^20]` and is the number of grid steps per
half-range; there is no default. Only IEEE-754 correctly rounded operations
(`+ - * /`, `sqrt`, `abs`, `floor`) participate in any EMITTED value.
`Math.atan2` participates only in the angular-deviation METRIC. The result
reports raw, individually interpretable metrics (changed and unchanged
vertex counts, maximum and mean angular deviation in radians measured
against the TRUE emitted Float32 value, zero-normal count, the absolute
`levels` used) and never a synthetic quality score. A merely re-normalized
non-unit input counts as changed.

### 3.3 TEXCOORD_n: per-axis grid snap

Each selected set is snapped independently to an absolute UV-unit grid:
`value = round_half_away(value / step) * step`, origin exactly `0` (no
bounding-box normalization, no wrapping, no clamping), `-0` canonicalized,
stored as Float32. `step` must be finite and strictly positive, and
`|value / step| <= 2^22` for every component; beyond that the grid is finer
than Float32 and the request is rejected as invalid instead of being
silently degraded. A non-finite UV fails the whole set closed. `sets` must be
strictly ascending, unique, non-negative integers, at least one.

Evidence per set: changed vertex count, changed coordinate count, maximum and
mean Euclidean UV displacement in UV units, triangle count,
`sourceUvDegenerateTriangleCount`, and `introducedUvDegenerateTriangleCount`.

Degenerate-UV definition (exact, no epsilon): a triangle is UV-degenerate iff
its signed UV area is exactly zero. The source side is evaluated in float64
over the source values. The candidate side is evaluated in EXACT integer
lattice arithmetic over the snapped grid coordinates `k = round(value / step)`;
the lattice-ratio bound above guarantees every difference product stays below
`2^53`, so the integer arithmetic is exact. `introduced` counts triangles that
are degenerate after quantization and were not degenerate before. The index
list used is the FINAL Stage-40 candidate's (after simplification), so the
evidence describes the triangles that will actually ship.

### 3.4 Operation, recipe and parameters

| aspect | decision |
| --- | --- |
| operation type | `QuantizeGeometryAttributes`, a SEPARATE operation. It is deliberately not hidden inside `QuantizeGeometryPositions`, which owns POSITION only and is unchanged |
| stage / class | `GEOMETRY_ATTRIBUTES` (40), `BAKED_ASSET_OPERATION`, `LOGICALLY_DETERMINISTIC` |
| capability | `GEOMETRY_ATTRIBUTE_QUANTIZATION` at `rsp6g-b2-attribute-quantizer-v1`, distinct from the position quantizer's capability |
| precondition | the existing RSP-6B `GEOMETRY_CANDIDATE_READY_FOR_SIMPLIFICATION_FACT` (no second readiness fact); `BLOCK` when unsatisfied |
| invalidates | exactly `tangents` |
| preserves | `positions`, `normals`, `tangents`, `uvSets`, `vertexColors`, `customAttributes`, `skinJointsWeights`, `morphTargets`, `instancing` as FEATURES (values of NORMAL/TEXCOORD change, nothing is dropped) |
| loss dimensions | `materialResponse`, `uv` (declared, not measured) |
| parameters (closed key set) | `geometryPrecisionIntent` (required), `normal: {policy: "NONE"}` or `{policy: "QUANTIZE", levels}`, `texcoord: {policy: "NONE"}` or `{policy: "QUANTIZE", step, sets}` |
| defaults | an absent `normal`/`texcoord` key resolves to the explicit `NONE` no-op. There is NO default `levels`, NO default `step`, NO default `sets`, and NO High/Medium/Coarse-to-number preset. `geometryPrecisionIntent` must equal the position operation's intent or the parse fails closed as ambiguous identity |

`NONE` / `NONE` is a legitimate explicit no-op that still yields a GENERATED
candidate. Likewise, a position operation with `policy: "NONE"` still yields
a GENERATED Stage-40 candidate, and this is the required way to author an
attribute-only recipe (limitation 9.2).

### 3.5 Ladder wiring

The attribute request rides the existing candidate-ladder machinery; it adds
no new ladder concept:

- The per-tier attribute wire is built ONLY from that tier's trusted
  `GeometryPrecisionRecipeBinding` (`intent.attributePolicy`) plus the shared
  `geometryPrecisionExecution.attributeResourceBudget`. A tier whose recipe
  carries no attribute operation gets no attribute wire, even when a budget
  was supplied (LAD-3).
- The budget is required up front. A ladder in which any tier requests
  attributes and the caller supplied no `attributeResourceBudget` runs
  nothing: every tier is `NOT_RUN` and zero jobs are dispatched (LAD-2).
- Different tiers may quantize at different levels; the levels ride the
  per-tier wires and produce distinct logical output identities (LAD-4).
- A budget too small for a tier yields `RESOURCE_LIMIT` for that tier and is
  not ladder-terminal (LAD-5). A legacy ladder is unchanged (LAD-6).
- The attribute stage shares the existing `QUANTIZING_GEOMETRY` progress
  phase; there is no new phase.

## 4. Stage-40 ordering

The real order inside one bounded candidate job is:

1. Stage 30, asset-safe cleanup (B1) on the derived Document. It is the first
   mutation the job performs.
2. RSP-6B preparation, then simplification / topology (RSP-6C).
3. `QuantizeGeometryPositions` (RSP-6F), Stage 40.
4. `QuantizeGeometryAttributes` (B2), Stage 40, always after positions.
5. The planner-inserted `RegenerateTangents`, exactly ONE, after the last
   tangent invalidator.
6. Stage-100 validation.

Position and attribute work form ONE Stage-40 candidate with ONE
`LogicalOutputIdentity`: the attribute half carries the position half's own
final identity and never a second, attribute-only one. Attribute quantization
runs over the SAME prepared vertex domain the position half consumed
(simplification changes indices, never vertices) with the FINAL Stage-40
candidate indices. A non-GENERATED attribute outcome is never reinterpreted
as success: the final requested candidate is only "generated" if the
attribute half also generated when it was requested.

Three things make this order true rather than assumed:

1. The planner enforces the CROSS-stage order (cleanup and simplify before
   positions and attributes, one tangent repair after Stage 40, validation
   last); test AD-7b proves plan positions are stage-determined even when the
   operations are authored out of order.
2. The generic `processing-ir` planner orders two operations of the SAME stage
   by authored order only, and that is unchanged (AD-7b and AD-8 pin the
   generic behavior). The worker's real B orders are fixed: Stage 30 runs
   `AssetSafeCleanup` before `SimplifyMesh`, and Stage 40 runs
   `QuantizeGeometryPositions` before `QuantizeGeometryAttributes`. RSP-6G-B
   therefore VALIDATES those two orders at the existing trusted recipe
   boundaries (`geometry-b-operation-order.ts`): a resolved recipe whose
   enabled operations author the opposite order is rejected with the stable
   outcome `INVALID_OPERATION_ORDER` before any worker is dispatched, and is
   never silently reordered. The Stage-30 rule lives in
   `parseCandidateLadderTierIntent`; the Stage-40 rule lives in
   `parseGeometryPrecisionTierIntent` and, through it,
   `parseGeometryPrecisionRecipeBinding` (which reports `PARSE_FAILED` with
   `innerKind = INVALID_OPERATION_ORDER`), so a wrong Stage-40 order can never
   obtain a binding. Only ENABLED operations count, a rule binds only when
   both of its operations are present, and a legacy recipe (neither B
   operation) is unaffected (tests CL-O1..7 and GA-O1..7).
3. The order the real worker executes is observed, not assumed: test OR1
   builds one recipe (cleanup, simplify, positions, attributes, plus a
   test-local Stage-100 validation step), resolves its `AssetTranslationPlan`,
   runs the same operations through the real worker, and proves that the
   resolved recipe order, the plan order and the worker's progress phases
   (`CLEANING_ASSETS`, `SIMPLIFYING`, `QUANTIZING_GEOMETRY`,
   `REPAIRING_TANGENTS`) are one order, with exactly one tangent repair after
   the last invalidator. Inside the single `QUANTIZING_GEOMETRY` phase,
   position-before-attribute is observable through gating: when the position
   half is not GENERATED the attribute half is never attempted (OR2, AD7). The
   Stage-100 validation step is planner-visible only; this worker run requests
   no RSP-6E preservation validation, so `VALIDATING_PRESERVATION` is honestly
   absent from the worker's phases and the comparison covers the operations
   present.

## 5. Tangent necessity changes

Quantized NORMAL values and quantized effective-UV values both make a stored
TANGENT's CORRECTNESS stale, while the stored tangent bytes themselves are
untouched (TANGENT is never quantized). This is the same "preserved as a
feature and stale as a value" distinction position quantization already
documents.

`TangentNecessityEvidence` gains two ADDITIVE, OPTIONAL facts:

- `normalsChanged`: a GENERATED attribute candidate's
  `normal.metrics.changedVertexCount > 0`, real evidence rather than "was
  requested".
- `effectiveUvChanged`: at least one coordinate of the EFFECTIVE
  normal-texture UV set changed, where the effective set is the one
  `resolveEffectiveNormalTextureTexCoord` resolves. A change to any OTHER
  set, for example an unrelated lightmap `TEXCOORD_1`, is deliberately not
  this fact and never forces regeneration.

Absent means `false`, so every pre-existing evidence value decides
byte-for-byte as before. There is NO tangent version bump. The worker
supplies the two facts only when attribute quantization was requested, and it
feeds tangent regeneration from the FINAL Stage-40 candidate (the attribute
candidate's own quantized NORMAL and effective-UV values, never the live
accessor that may still hold the un-quantized source when `applyToDocument`
is false). The decision table gains TN8 to TN13 in the geometry package and
TNA-B2-1 to TNA-B2-7 in the intake adapter.

CORR1 re-verified the whole tangent truth table unchanged (TN8..TN13,
TNA-B2-1..7, TG1..TG6) and pins exactly ONE final repair after the last
invalidator (AD-7, OR1); no tangent version moved and no legacy tangent output
changed.

The pre-existing RSP-6F-D boundary is unchanged and is out of scope to fix
here: a primitive whose tangent generation needs vertex splitting reports
`VERTEX_DOMAIN_SPLIT_REQUIRED` (limitation 9.5).

## 6. Identity and version decision

RSP-6G-B introduces NO new identity concept. The rule from the brief, "never
hide output-changing behavior from identity", is met entirely with the
existing chain (`RecipeHash`, `ToolchainIdentity`, `LogicalOutputIdentity`).

| question | decision |
| --- | --- |
| Does an enabled cleanup or attribute operation change identity? | Yes. The whole-recipe `RecipeHash` already folds every operation in through its generic `operationsMaterial` (`operationType`, `enabled`, `parameters`, `semanticClass`). Any change to `levels`, `step`, `sets` or `geometryPrecisionIntent`, and the mere presence of `AssetSafeCleanup`, changes the final identity |
| How does an implementation change reach identity? | Through the caller's `CapabilityManifest` into `ToolchainIdentity`. The trusted parsers only PROVE the admitted capability is at exactly the version this build runs: `ASSET_SAFE_CLEANUP` at `rsp6g-b1-asset-safe-cleanup-v1`, `GEOMETRY_ATTRIBUTE_QUANTIZATION` at `rsp6g-b2-attribute-quantizer-v1`. A manifest built for another version fails `MISSING_REQUIRED_CAPABILITY` |
| Stage-30 topology intermediate hash | Cleanup runs BEFORE topology, so the intermediate hash folds the cleanup operation's material in, ONLY when present. `stage40MateriallyExists` now also counts an enabled `QuantizeGeometryAttributes`. A legacy recipe computes exactly what it computed before |
| Legacy recipes | Byte-identical identity and behaviour (tests CL-G1, GA-G1, AD-11, LAD-6; and the RSP-6G-A standard harness logical digest reproduces exactly with B built into `dist`, section 8) |
| One candidate, one identity | position and attribute work share the single Stage-40 `LogicalOutputIdentity` |
| Versions minted | cleanup: snapshot `rsp6gb.assetSafeCleanupSnapshot.v1`, plan `rsp6gb.assetSafeCleanupPlan.v1`, evidence `rsp6gb.assetSafeCleanupEvidence.v1`, implementation `rsp6g-b1-asset-safe-cleanup-v1`. Attributes: parameters `rsp6g.geometryAttributeParameters.v1`, quantization result `rsp6g.attributeQuantization.v1`, candidate `rsp6g.geometryAttributeCandidate.v1`, implementation `rsp6g-b2-attribute-quantizer-v1`. Harness: `rsp6gb.completeness.v1` |
| Versions NOT bumped | tangent necessity (the two new facts are additive and optional); the position quantizer; the RSP-6A harness version; the topology-intermediate format tag |
| CORR1 and versions | CORR1 makes cleanup prove LESS safe (no new shared geometry ownership) and adds a recipe-boundary rejection of an unhonorable same-stage order. RSP-6G-B was never committed, promoted or released, and the earlier review bundle is superseded, so `rsp6g-b1-asset-safe-cleanup-v1` remains the first and only cleanup implementation version: NO `rsp6g-b1-asset-safe-cleanup-v2` is minted. The order rejection adds no identity material (a rejected recipe has no identity), the recipe hash, toolchain identity and logical-output identity chain is unchanged, and no parallel hash exists |
| Rule for future change | any change that can alter an emitted value or which resources are proven safe MUST change the corresponding implementation version string |

Nothing new is hashed, and no `AttributeQuantizationHash`, `NormalHash`,
`UvHash` or cleanup-specific hash exists.

## 7. Source-immutability evidence

Structural: the cleanup adapter never reads or writes a file, never
serializes the Document, and treats the source bytes and `payload.gltfJson`
as read-only observation; the pure quantizers only ever read their input
buffers and allocate new Float32 outputs; the accessor apply step clones and
rebinds a possibly-shared accessor instead of mutating it in place and
disposes the original only when the rebind removed its last real consumer.

Tests: ASC-D13 (source bytes hash and deep-frozen source JSON unchanged, only
the derived Document changes), ASC-D18, ASC-D19 and ASC-D22 (source bytes and
JSON unchanged around the alias-safety and read-only-dedup regressions), CJ-7
(cleanup through the candidate worker),
AC6 (an attribute-quantizing job leaves the caller's glTF JSON and resource
bytes byte-identical), AN4 and AU6 (the quantizers never write their source
buffer and are deterministic), GAD12 (every non-selected attribute stays the
SAME accessor object with byte-identical values, and indices are untouched).

Harness: across all 29 completeness cases the source bytes SHA-256 is
recomputed from the live objects after the run and compared with the value
recorded before it; `allSourcesUnchanged = true`.

## 8. Test and harness evidence

### 8.1 New and extended tests

| file | tests | subject |
| --- | --- | --- |
| `packages/geometry/src/asset-safe-cleanup.test.ts` | 21 | pure planner proof table (ASC-P*, including the alias-hazard ASC-P9 and the read-only positive ASC-P21) |
| `packages/geometry/src/geometry-attribute-quantization.test.ts` | 24 | NORMAL, TEXCOORD, classifier, candidate assembly (AN*, AU*, AC*) |
| `packages/geometry/src/tangent-necessity.test.ts` | 14 (TN8 to TN13 added) | additive `normalsChanged` / `effectiveUvChanged` |
| `packages/intake/src/asset-safe-cleanup-adapter.test.ts` | 27 | snapshot, apply, verification, source immutability, cross-resource alias safety (ASC-D*, D18..D22) |
| `packages/intake/src/asset-safe-cleanup-candidate.test.ts` | 11 | cleanup through the candidate worker (CJ-*) |
| `packages/intake/src/asset-safe-cleanup-ladder.test.ts` | 6 | cleanup through the ladder, and Stage-30 order rejection before dispatch (CLD-*, CLD-O) |
| `packages/intake/src/asset-safe-cleanup-operation-definition.test.ts` | 10 | operation definition and planning |
| `packages/intake/src/asset-safe-cleanup-recipe.test.ts` | 21 | trusted recipe parsing, legacy identity (CL-G1), Stage-30 order (CL-O1..7) |
| `packages/intake/src/geometry-attribute-adapter.test.ts` | 15 | domain proof, clone/rebind (GAD*) |
| `packages/intake/src/geometry-attribute-candidate.test.ts` | 39 | attribute quantization through the worker (AC*, AD*, TG*, IG*), and plan order versus real worker order (OR1, OR2) |
| `packages/intake/src/geometry-attribute-ladder.test.ts` | 6 | per-tier wire, budgets, identities (LAD-1..6) |
| `packages/intake/src/geometry-attribute-operation-definition.test.ts` | 12 | operation definition, generic planner ordering (AD-*) |
| `packages/intake/src/geometry-attribute-protocol-and-guards.test.ts` | 15 | wire guards (PG*) |
| `packages/intake/src/geometry-attribute-recipe.test.ts` | 24 | closed-key parser, blocked domains, legacy identity (GA-G1), Stage-40 order (GA-O1..7) |
| `packages/intake/src/tangent-necessity-adapter.test.ts` | 21 (TNA-B2-1..7 added) | tangent staleness inputs from the final Stage-40 candidate |
| `tools/geometry-calibration/completeness.test.ts` | 9 | completeness harness invariants |

`cli.test.ts` gains the `--completeness` parse and usage-error test, and
`scope-guard.test.ts` now lists `measure-completeness.ts` among the logical
modules (no clock, no randomness, no file writes; only `cli.ts` writes).
Every new test file is wired into the root `test` script, the owning
package's `test` script where applicable, and the
`verify-canonical-test-wiring` governance list.

### 8.2 Validation

The final full validation is run AFTER every tracked file, including this
document, is final, and no tracked reviewed file is edited afterwards. Its
result is therefore recorded in the review bundle (`validation/`), not in this
file. The acceptance conditions are:
`$env:NODE_OPTIONS="--max-old-space-size=4096"; corepack pnpm run validate`
exits 0 with at least the 1921 tests of the earlier revision and 0 failures;
`verify:frozen` reports the unchanged V10 aggregate digest
`e31f804a8822245f12f84eb69923f96f37b0556862731ada8dc31e4b7d021036`;
`verify:dependency-baseline` passes with no dependency change;
`build:packages`, `typecheck`, `lint` (`--max-warnings=0`) and the governance
test-wiring check pass; and `git diff --check` is clean. The new CORR1 tests
live in existing test files, so no test-wiring list changed.

### 8.3 Harness evidence

The RSP-6G-A harness is extended, not forked. It still reaches production
code only through the `built-packages.ts` re-exports of package `dist`
(`scope-guard.test.ts` enforces: no direct package imports, no new
dependencies, only `cli.ts` writes files). New: `--completeness` mode, a
completeness toolchain that additionally admits the cleanup and attribute
capabilities (`buildHarnessToolchain()`, used by every RSP-6G-A mode, is
unchanged), and `measure-completeness.ts`. The evidence carries
`rsp6gb.completeness.v1` and the statement `TEST-ONLY COMPLETENESS
PARAMETERS: NOT PRODUCT PRECISION NUMBERS; NO DEFAULT; NO RECOMMENDATION;
PRESERVATION EVALUATION DOES NOT MEASURE QUANTIZED ATTRIBUTES`.

Host for all runs: the RSP-6G-A host (Windows 10 build 10.0.19045 x64, 8
logical CPUs, Node v24.21.0). Equality is same-host, same-Node, same-build
equality of the logical projection; there is no cross-platform bitwise claim.

| run | command | logical digest | verdict |
| --- | --- | --- | --- |
| RSP-6G-A standard profile, B (including CORR1) built into `dist` | `node tools/geometry-calibration/cli.ts --profile standard --run-twice --out <dir>` | `aff97c42be5cbef2cfaca1e3de17930e49fec907c7de1ba28d2482d6891f656f` | IDENTICAL to the digest RSP-6G-A recorded, and run-twice logical equality EQUAL. Reproduced with the CORR1 sources (cleanup-first harness recipes, alias-safe cleanup, order validation), so no legacy recipe's behaviour or identity moved |
| completeness, smoke profile, run twice | `node tools/geometry-calibration/cli.ts --profile smoke --completeness --run-twice --out <dir>` | `2ab5e62fd8dac4b9fb4f212de8d24b57a52d5312120943a064489583e91fe471` | run-twice logical equality: EQUAL. CORR1 changed this digest on purpose (the earlier revision recorded `27becc8fcbd9254aac156cad22d7801605958df5d7185e54556cd8e17b9392f4`): the B1 cases and cleanup recipes changed, the standard RSP-6G-A digest did not |

The standard-profile reproduction is the strongest legacy-preservation
evidence in this slice: the same harness, corpus and toolchain produce the
byte-identical logical projection with B1 and B2 compiled in, so no legacy
recipe's behaviour or identity moved. The extended and smoke-heavy digests
recorded by RSP-6G-A were not re-run for this slice; the standard run
exercises the full production path they share.

Completeness summary (29 cases: 6 B1 cleanup including the chain case, 5 B2
values, 14 B2 storage boundary, 4 B2 blocked class):

| invariant | value |
| --- | --- |
| `allSourcesUnchanged` | true |
| `valueCasesAttributeGeneratedWheneverStageReached` | true |
| `valueCasesReadyUnlessTangentSplitRequired` | true |
| `valueTiersThatReachedAttributeStage` | 12 |
| `normalizedIntegerStorageNeverGenerated` | true |
| `float32ControlGenerated` | true |
| `blockedHonestPathNeverReachedAttributeStage` | true |
| `blockedClassesNeverGeneratedAttributes` | true |
| `cleanupEvidenceIdenticalAcrossTiers` | true |
| `cleanupSecondPassAlwaysEmpty` | true |
| `cleanupNeverMergedGeometryAccessors` | true |
| `cleanupHazardRetentionObserved` | true |
| `cleanupImageDedupObserved` | true |

B2 values (TEST-ONLY grid: NORMAL levels 256 / 32 / 8, UV step 1/1024 /
1/64 / 1/8, retention 0.75 / 0.5 / 0.25 for Conservative / Balanced /
Aggressive slots; not product numbers). Representative rows:

| target | tier | normal changed / in | normal max deviation (rad) | uv0 changed / in | uv0 max displacement | uv0 introduced degenerate | tangent |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `L0-lowpoly-sphere-64` | Conservative | 32 / 34 | 0.002083 | 32 / 34 | 0.000441 | 0 | NOT_REQUIRED |
| `L0-lowpoly-sphere-64` | Balanced | 32 / 34 | 0.028268 | 32 / 34 | 0.010608 | 0 | NOT_REQUIRED |
| `L0-lowpoly-sphere-64` | Aggressive | 32 / 34 | 0.180144 | 32 / 34 | 0.059661 | 0 | NOT_REQUIRED |
| `L1-sphere-welded-1k` | Conservative | 550 / 554 | 0.007037 | 532 / 554 | 0.000663 | 0 | NOT_REQUIRED |
| `L1-sphere-welded-1k` | Balanced | 550 / 554 | 0.047024 | 532 / 554 | 0.010036 | 21 | NOT_REQUIRED |
| `L1-sphere-welded-1k` | Aggressive | 550 / 554 | 0.183793 | 532 / 554 | 0.079459 | 100 | NOT_REQUIRED |
| `L0-normalmap-tangents-sphere` | Aggressive | 174 / 178 | 0.192286 | 156 / 178 | 0.080456 | 10 | `VERTEX_DOMAIN_SPLIT_REQUIRED` |

These are observations, not gates or recommendations. They do show one
thing a later planning step should know: a coarse UV grid can introduce
exact-zero-area triangles (21 and 100 on the 1k sphere at the Balanced and
Aggressive test steps), and nothing in RSP-6E measures that.

M8 boundary (normalized-integer storage). Through the real built production
path, `L0-storage-normal-float32` is the control and reaches a GENERATED
attribute candidate in all three tiers. Every normalized-integer variant
(`normal-snorm8`, `normal-snorm16`, `uv0-unorm8`, `uv0-unorm16`,
`uv0-snorm16`, `uv1-unorm16`) reaches Stage 40 and fails closed with
`ATTRIBUTE_STORAGE_NOT_FLOAT32` naming the semantic (`NORMAL`, `TEXCOORD_0`
or `TEXCOORD_1`); the accessor is preserved, never rewritten. The
`+khr-declared` variants of every case are `BLOCKED_MISSING_REQUIRED_EXTENSION`
at inspection (the worker does not register `KHR_mesh_quantization`), so they
never reach the attribute stage; `normalizedIntegerStorageNeverGenerated` is
true.

Skin and morph boundary. The honest path stops before any candidate work:
production eligibility is BLOCKED (RSP-6A), so every tier is
`NOT_READY_FOR_SIMPLIFICATION` and the attribute stage is never reached
(`blockedHonestPathNeverReachedAttributeStage`). As defense in depth, when
the harness ASSERTS eligibility (a probe, never a production path), the
attribute stage still fails closed: `ATTRIBUTE_DOMAIN_NOT_ADMITTED` with
semantic `JOINTS_0` for the skinned sphere and `MORPH_TARGETS` for the morph
sphere, in all three tiers (`blockedClassesNeverGeneratedAttributes`).

B1 to B2 chain. `B1+B2-chain/exact-duplicate-images` merges the byte-identical
image pair (2 to 1, 70 payload bytes), retains every geometry accessor, and
then quantizes NORMAL and TEXCOORD on the cleaned candidate; it is
`ready = true` on all three tiers. That is the evidence that cleanup
propagates into the derived downstream candidate.

## 9. Known limitations

1. Same-stage order is validated at the recipe boundary, not by the planner.
   The generic `processing-ir` planner still orders operations of the SAME
   stage by authored order only, and changing it is out of scope. RSP-6G-B
   therefore rejects, before execution and with the stable outcome
   `INVALID_OPERATION_ORDER`, any resolved recipe whose enabled operations
   author `SimplifyMesh` before `AssetSafeCleanup` (Stage 30) or
   `QuantizeGeometryAttributes` before `QuantizeGeometryPositions` (Stage 40);
   an order is never silently rewritten (section 4, CORR1 Blocker 2). What
   remains true of the generic planner: the single planner-inserted
   `RegenerateTangents` repair is attributed to the LAST AUTHORED tangent
   invalidator while its plan STEP POSITION stays stage-determined (after
   Stage 40, before validation; AD-7b). For a valid B recipe that
   authors both Stage-40 operations the last authored invalidator is always
   the attribute operation. The same generic same-stage behavior still exists
   between the RSP-6F siblings that RSP-6G-B does not add operations to.
2. Attribute-only recipes need an explicit position `NONE` operation. Stage
   40 is one candidate with one identity, so an enabled
   `QuantizeGeometryAttributes` with no enabled `QuantizeGeometryPositions`
   fails closed as `INVALID_PARAMETERS` rather than binding
   `NOT_REQUESTED` and silently ignoring an output-changing operation.
   Authors write the position operation with `policy: "NONE"`.
3. Degenerate-UV definition. A triangle is degenerate only at exactly zero
   signed UV area (float64 on the source side; exact integer lattice
   arithmetic on the candidate side). Near-degenerate sliver triangles, UV
   overlap, wrapping and tiling are not analysed, and the introduced count is
   evidence only, never a gate.
4. Preservation evaluation does not measure attributes. RSP-6E preservation
   scores geometry; it has no normal or UV measurement. Quality of quantized
   attributes is visible only through the quantizer's own raw metrics
   (angular deviation, UV displacement, changed and introduced-degenerate
   counts). `materialResponse` and `uv` are declared as possible loss
   dimensions but are not measured, and no candidate is accepted or rejected
   on them. Gating is RSP-6G-C's job.
5. Pre-existing tangent boundary. On `L0-normalmap-tangents-sphere`, 16 of
   178 indexed vertices have corners whose generated tangents do not exactly
   agree, so a lossless collapse to the existing vertex domain is impossible
   and tangent regeneration reports `VERTEX_DOMAIN_SPLIT_REQUIRED` (RSP-6F-D;
   splitting vertices is out of scope, and the report is never resolved by
   averaging or an epsilon merge). The same result occurs for legacy
   position-only families in the RSP-6A baseline, so
   it is not caused by B2; the attribute half still generates and the tier is
   `ready = false` only because of the tangent boundary. Vertex splitting is
   out of scope.
6. Determinism is `LOGICALLY_DETERMINISTIC` and same-host. There is no
   cross-platform bitwise claim for either the planner or the quantizers.
7. Cleanup is per job. Every ladder tier re-runs cleanup on its own derived
   Document (the evidence is identical across tiers on the harness corpus).
   Opaque extensions block ALL prune and dedup of accessors, images and
   materials, deliberately: with an unregistered extension present the
   planner cannot prove any resource is unreferenced. Texture and sampler
   declarations can never be removed, and duplicate materials are only
   reported.
8. Two harness corpus limits. `L0-shared-accessors-two-meshes` mesh 1 is
   honestly BLOCKED (its node carries a non-uniform scale, which RSP-6A
   blocks), so attribute values are measured on mesh 0 only, and the
   `+khr-declared` storage variants are blocked at inspection, so the
   normalized-integer boundary is proven with the undeclared storage variants.
9. Geometry accessors are never deduplicated by B1. CORR1 retains every
   byte-identical primitive-attribute, primitive-indices and
   morph-target-attribute accessor group (`DOWNSTREAM_MUTATION_ALIASING_HAZARD`),
   because merging them would create shared ownership that RSP-6B's in-place
   accessor mutation could corrupt across meshes. A later slice that isolates
   ownership before mutation could safely reclaim that yield; this slice does
   not attempt it. Sharing that already exists in a source is neither created
   nor removed by B1.

## 10. Scope integrity

Not done, by design: RSP-6G-C gate policy; new preservation constraint keys;
`candidateDisposition` or recommendation; the Geometry Preservation Reference
View Rig; a precision-only DI-1 recipe fix; production High/Medium/Coarse or
Conservative/Balanced/Aggressive presets or calibration; asset role or
relevance policy; RSP-6G-D/E/F; RSP-7; texture resize, palette or dither;
material translation, UV regeneration, texture baking or appearance transfer;
vertex welding, primitive or mesh merging, vertex splitting, topology
remeshing; xatlas, Manifold or a second simplifier; skinned or morph
simplification; runtime LOD; export, UI or RetroStage Maker integration;
Piscina; any frozen-source edit; any new dependency.

Integrity facts: `verify:frozen` reports the unchanged aggregate digest
`e31f804a8822245f12f84eb69923f96f37b0556862731ada8dc31e4b7d021036`;
`verify:dependency-baseline` passes with no manifest or lockfile dependency
change; nothing was staged, committed or pushed; `AGENTS.md` and
`PROJECT-STATE.md` are untouched; source bytes are never modified.

## 11. Reproduction

From the repository root on the validated host:

```
corepack pnpm run verify:frozen
corepack pnpm run verify:dependency-baseline
corepack pnpm run build:packages
node tools/geometry-calibration/cli.ts --profile smoke --completeness --run-twice --out <dir>
node tools/geometry-calibration/cli.ts --profile standard --run-twice --out <dir>
$env:NODE_OPTIONS="--max-old-space-size=4096"; corepack pnpm run validate
```

`corepack pnpm run geometry:completeness` is the same completeness command
behind a `build:packages` step. The harness writes only under `--out`; the
generated reports are review-bundle evidence and are not committed.

## 12. CORR1 record: what changed and what did not

CORR1 is a narrow correction of two defects independent review proved
materially wrong. It does not restart RSP-6G-B, redesign B1 or B2, or begin
RSP-6G-C.

### 12.1 Blocker 1: cross-resource alias safety

Defect. B1's cross-mesh accessor deduplication rebound every referrer of a
byte-identical accessor to one survivor. RSP-6B preparation mutates accessors
in place, so after such a merge, preparing mesh A could rewrite the bytes mesh
B still reads. Equal bytes are not evidence that two geometry accessors may
share one owner.

Correction. The pure planner and the Document adapter both refuse to create
shared ownership of a downstream-mutable geometry accessor (primitive
attribute, primitive indices, morph-target attribute): such groups are
retained `NOT_PROVEN_SAFE` with `DOWNSTREAM_MUTATION_ALIASING_HAZARD`, which
replaces `INTRA_MESH_ACCESSOR_SHARING_HAZARD` (section 2.2, section 2.5). The
pure rule and the adapter guard are independent, so a tampered plan is refused
before any mutation (ASC-D20). Harness cases were replaced accordingly
(section 2.7).

Regression proof. ASC-D18: two distinct meshes with byte-identical
POSITION/NORMAL/TEXCOORD accessors are not merged, and running RSP-6B on only
mesh A leaves mesh B's bytes, indices, accessor count and relationships
unchanged. ASC-D18b is the control that proves the hazard is real (had they
shared accessors, preparing A would corrupt B). ASC-D19 does the same for
index accessors (degenerate-triangle removal rewrites indices in place).
ASC-D21 is a drift guard that fails if any other intake stage begins mutating
accessors in place. ASC-D22 keeps a genuine positive: read-only accessor
deduplication stays `AUTO_SAFE`, is idempotent, leaves source bytes immutable
and fails closed under an opaque extension.

Unchanged. Existing sharing in a source; image, animation-sampler and skin
inverse-bind deduplication; prune rules; the opaque-extension rule; the
implementation version (`rsp6g-b1-asset-safe-cleanup-v1`, no v2).

### 12.2 Blocker 2: execution-order truth

Defect. The resolved `AssetTranslationPlan` orders same-stage operations by
authored order only, so a recipe could yield a plan that disagreed with the
worker's fixed order (Stage 30 cleanup before simplify; Stage 40 positions
before attributes), and with the evidence the worker returns.

Correction. A narrow B-specific order validation
(`geometry-b-operation-order.ts`) runs at the existing trusted recipe/binding
boundaries and fails closed with the stable `INVALID_OPERATION_ORDER` before
any worker runs (section 4). Nothing is reordered and the generic planner is
untouched. The harness recipe builder and every affected test fixture now
author cleanup before simplify.

Regression proof. CL-O1..7 (Stage 30) and GA-O1..7 (Stage 40) cover accepted
and rejected orders, cleanup-only, simplify-only, positions-only, legacy
recipes without the attribute operation, an explicit position `NONE` plus
attributes, and disabled operations. CLD-O proves a rejected tier can never
form a ladder, so no worker payload is dispatched. OR1 proves the resolved
recipe order, the plan order and the real worker's execution order are one
order with exactly one final tangent repair, and OR2 makes the
position-before-attribute order observable inside the shared Stage-40 phase.
The tangent truth table and version are unchanged (section 5).

### 12.3 Evidence delta

| item | before CORR1 | after CORR1 |
| --- | --- | --- |
| RSP-6G-A standard logical digest | `aff97c42be5cbef2cfaca1e3de17930e49fec907c7de1ba28d2482d6891f656f` | identical |
| completeness logical digest (smoke, run twice) | `27becc8fcbd9254aac156cad22d7801605958df5d7185e54556cd8e17b9392f4` | `2ab5e62fd8dac4b9fb4f212de8d24b57a52d5312120943a064489583e91fe471`, EQUAL |
| completeness cases | 28 | 29 |
| cleanup implementation version | `rsp6g-b1-asset-safe-cleanup-v1` | unchanged (v1) |
