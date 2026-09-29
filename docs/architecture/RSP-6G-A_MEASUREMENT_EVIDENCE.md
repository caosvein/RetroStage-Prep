# RSP-6G-A: Measurement Evidence (L0/L1 geometry calibration)

> THIS IS NOT RSP-19 GOLDEN TRANSLATION CORPUS V1.
> TEST-ONLY PARAMETER GRID: these are NOT product High/Medium/Coarse or
> Conservative/Balanced/Aggressive numbers. Nothing here is a default, a
> recommendation, a gate threshold or a production decision.
> Every "RSP-6G-A FINDING" below is an empirical observation on this corpus
> under this grid, offered for the independent reviewer and for a later
> planning step. None of them changes production behavior.
> This document does not claim RSP-6G closed, RSP-6 closed, or RSP-7 authorized.

Companion documents: `RSP-6G-A_MEASUREMENT_HARNESS.md` (design, module map,
grid, evidence format). The full generated reports (Markdown, logical JSON,
diagnostic JSON) ship in the review bundle; this file summarises them.

## 1. Provenance of the numbers

| item | value |
| --- | --- |
| repository baseline | branch `main`, `HEAD = origin/main = a82fb8018265e511b5d1136ae1ae7bc22ebd777e` |
| `verify:frozen` aggregate digest | `e31f804a8822245f12f84eb69923f96f37b0556862731ada8dc31e4b7d021036` (PASS) |
| harness / report schema / grid | `rsp6ga.harness.v1` / `rsp6ga.report.v1` / `rsp6ga.testgrid.v1` |
| corpus id | `rsp6ga.corpus.v1` (versioned manifest `tools/geometry-calibration/corpus-manifest.json`) |
| pinned production dependencies | `meshoptimizer@1.2.0`, `@gltf-transform/core@4.5.0`, `gltf-validator@2.0.0-dev.3.10` |
| host | Windows 10 (10.0.19045) x64, 8 logical CPUs, ~8.4 GB RAM, Node v24.21.0 (V8 13.6.233.17-node.53) |

Runs used for this document (all on the same host, all with the final harness sources):

| run | command | logical digest (sha256 of canonical logical JSON) | wall (diagnostic) |
| --- | --- | --- | --- |
| standard, run twice | `node tools/geometry-calibration/cli.ts --profile standard --run-twice --out <dir>` | `aff97c42be5cbef2cfaca1e3de17930e49fec907c7de1ba28d2482d6891f656f` | 443.0 s for both passes (about 221 s per pass) |
| run-twice verdict | the two passes' logical projections compared path by path | **EQUAL** (both digests identical) | |
| extended + heavy | `node tools/geometry-calibration/cli.ts --profile extended --heavy --out <dir>` | `654499b28e250a138280fe2e955bcc99da7388117e302e4093f24ed8ccc747e7` | 302.3 s |
| smoke + heavy | `node tools/geometry-calibration/cli.ts --profile smoke --heavy --out <dir>` | `110ca41f0b8a3c77e05014ced42200b2ef986e63d78dd1174b406f46a976a0d6` | 63.2 s |
| smoke subset without any M7 fixture (RSP-6G-A CORR1) | `node tools/geometry-calibration/cli.ts --profile smoke --entry L0-cube-shared-corners-12 --out <dir>` | `b5181333aca0834148a929b56ea1884ae84cd664af39f1426683c2652c0fd60c` | 2.2 s |

All four runs were regenerated after RSP-6G-A CORR1. The standard, extended and
smoke logical digests are the same as before CORR1 (for the standard run the
logical JSON file is byte-identical), because CORR1 changes the M7 verdict rule
only for the case of zero successful comparisons and both representative assets
were compared in every tier. The subset run contains no M7 fixture, so its
run-level M7 verdict is `NOT_MEASURED`, never `INDEPENDENT`.

Equality is same-host, same-Node, same-build equality of the logical projection.
There is no cross-platform bitwise claim. Wall-clock, RSS and other timings are
labelled diagnostic throughout and are never part of logical evidence.

## 2. Corpus and honest eligibility (what the production path accepts)

Standard profile: 33 assets / 35 primitives-under-test. Extended adds three
larger welded fixtures (`L1-sphere-welded-50k`, `L1-sphere-welded-200k`,
`L1-torus-welded-50k`): 36 assets / 38 targets, all three honestly ELIGIBLE,
as recorded in the manifest (`expectedHonestEligibility`).

| profile | targets | honest ELIGIBLE | honest REVIEW_REQUIRED | BLOCKED (M5, counted separately) |
| --- | --- | --- | --- | --- |
| standard | 35 | 14 | 21 | 2 (skinned, morph) |
| extended | 38 | 17 | 21 | 2 |

Honest ELIGIBLE targets: `L0-cube-shared-corners-12`, `L0-lowpoly-sphere-64`,
`L0-unreferenced-vertex-sphere`, `L0-u16-indices-sphere`, `L0-no-normals-sphere`,
`L0-shared-accessors-two-meshes` (mesh 0), `L0-normalmap-tangents-sphere`,
`L1-sphere-welded-{1k,5k,20k}`, `L1-torus-welded-2k`, `L1-wire-loop-thin-2k`,
`L1-normalmap-welded-sphere-5k`, `L1-far-from-origin-sphere-5k`.

REVIEW_REQUIRED reason codes: `GEOMETRY_ORIENTATION_AMBIGUOUS` for 15 targets
(quad, degenerate-triangle cube, non-indexed cube, triangle strip, UV-seam
sphere, flat-shaded sphere, capped cylinder, hard-edged box, flat plane, room
module, fence, blade, two-primitive border x2, tiny-feature plate),
`GEOMETRY_NON_UNIFORM_SCALE` for 3, `GEOMETRY_TANGENTS_INVALID` for 3.
Skinned and morph targets are BLOCKED before any candidate work.

**RSP-6G-A FINDING 1 (eligibility coverage).** On this corpus the honest 6A
eligibility decision admits only closed, welded, uniformly scaled, tangent-valid
primitives. Every fixture that has a topological boundary or split vertices (UV
seams, hard edges, flat shading, open surfaces, caps, room/fence/blade shapes)
is REVIEW_REQUIRED and produces `NOT_READY_FOR_SIMPLIFICATION` at every tier on
the honest path. The realistic hard-surface L1 shapes are therefore measurable
only through the `HARNESS_ASSERTED_ELIGIBLE` probe (eligibility forced, never a
production path). The eligibility predicate itself was neither inspected for
change nor modified in this slice; the finding is about observed coverage.

## 3. M1: candidate ladder (test-only fractions)

Six grid families were run per target and mode (details in the design doc, §5):
`topology-loose`, `topology-bounded`, `precision-only`, `topology+precision`,
`very-low-targets`, `preservation-protected`. Standard profile totals: 225
ladder runs, 675 tiers.

| candidate kind | HONEST | HARNESS_ASSERTED_ELIGIBLE |
| --- | --- | --- |
| GENERATED | 219 | 295 |
| NOT_READY_FOR_SIMPLIFICATION | 57 | 0 |
| SIMPLIFIER_EMPTY_RESULT | 14 | 7 |
| INVALID_REQUEST | 4 | 22 |
| NO_REDUCTION | 9 | 30 |
| UNSUPPORTED_PRIMITIVE | 3 | 15 |

Target reached (candidate triangle count <= requested target) among GENERATED
tiers, by family: topology-loose 96/96, precision-only 93/93, topology+precision
96/96, very-low-targets 55/70, preservation-protected 66/81, topology-bounded
53/78.

Observations behind the not-reached counts (all from the recorded tiers):

- **Topological floors.** A hard-edged box stops at 12 triangles per box
  (`L1-fence-thin-2k` = 22 boxes stops at 264 triangles when unprotected; the
  hard-edged subdivided box, room module, blade and capped cylinder stop at 12,
  10, 12 and 12, and the tiny-feature plate at 4). The UV-seam sphere floors at 88 triangles
  (meshopt error 0.7006 at the floor).
- **Lock-border (protected) floors.** With the preservation-protected
  simplification request, the cube stops at 8 triangles (error 0.957), the
  fence at 1320, the capped cylinder at 406, the hard box at 182, the blade at
  282. Requests below those floors are recorded as not reached, not as failures.
- **Very low targets.** A target of 1 triangle yields `SIMPLIFIER_EMPTY_RESULT`
  for 21 tiers; a target equal to the prepared count (12 on the cube) is an
  `INVALID_REQUEST`.
- **Error-bounded family.** With the test-only meshoptimizer `targetError`
  caps 0.01 / 0.02 / 0.05 (retention 0.5 / 0.25 / 0.1), the small L0 spheres and
  cube stop far above the target (cube 12 -> 12, 64-triangle sphere 64 -> 64,
  168-triangle spheres 168 / 144 / 104 against targets 84 / 42 / 17), while the
  welded L1 spheres, torus, wire loop and far-from-origin sphere reach the
  target within the cap (for example `L1-sphere-welded-5k`: 2450 / 1224 / 490
  against 2450 / 1225 / 490).

**RSP-6G-A FINDING 2 (precision-only needs a strict reduction).** The candidate
request rejects a target equal to the prepared triangle count (observed as
`INVALID_REQUEST`, for example target 12 on the 12-triangle cube), and the DF-1
formula `retentionToTarget = min(base - 1, max(1, round(f * base)))` (requires
`base >= 2`) clamps to `base - 1` accordingly. A precision-only recipe therefore
always asks the simplifier to remove at least one triangle; the harness'
precision-only family measures "topology essentially unchanged plus precision"
with retention 1.0 (that is, `target = base - 1`). Where the simplifier cannot
remove even one triangle the tier is recorded `NO_REDUCTION`, and the position
quantization still runs on the unchanged topology (6 such precision results in
the standard run).

## 4. M2: position precision (test-only absolute steps)

Absolute step = fraction x bounds diagonal, six significant digits (DF-2), with
the fixed neutral precision label `PRECISION_MEDIUM`. Test-only fractions
0.0005 / 0.002 / 0.008 of the bounds diagonal. 65 ladders x 3 slots = 195
precision results, all GENERATED (189 next to a reduced topology; 6 next to a
`NO_REDUCTION` topology, where quantization still ran on the unchanged
topology).

| measure | value |
| --- | --- |
| max (measured max position displacement / requested step) | 0.8585 (`L1-far-from-origin-sphere-5k`, precision-only, slot 1) |
| median displacement / step, slots 0 / 1 / 2 | 0.7575 / 0.7716 / 0.7508 |
| largest slot maximum, slots 0 / 1 / 2 | 0.8538 / 0.8585 / 0.8455 |
| fraction of vertices changed by quantization, median (min) | 1.0 (0.75) |

All measured displacements stay below sqrt(3)/2 ~ 0.866 of the requested step,
which is the worst-case corner displacement of rounding onto a uniform
three-axis lattice; the far-from-origin fixture (bounds diagonal small relative
to the offset) shows the same ratio as centred fixtures.

**RSP-6G-A FINDING 3 (precision steps are the only recorded source of
introduced degeneracy).** See section 5: every tier that introduced zero-area
triangles or collapsed edges was a `topology+precision` tier; the count grows
with the step on every fixture, starts already at the finest test-only step on
the thinnest fixture (blade), and does not appear at all in topology-only
ladders.

## 5. M3: preservation evidence (empty gate policy, harness-only views)

Every evaluated tier was evaluated with the EMPTY gate policy against four
hand-built harness views (front/side/top/oblique, 64x64 rasters, ids
`rsp6ga.harness.view/*`). The harness views are not the product's reference view
rig. 354 tiers were evaluated (150 honest, 204 asserted); every one ended with
`overallStatus = READY`, which is expected because no gate constraint is
active: the measurements themselves are the evidence.

| worst-view xorOverUnion, by fixture class | observed range |
| --- | --- |
| L1 closed welded spheres/torus (>= 1k triangles), topology-loose | 0 to 0.026 (0.060 at most across all families) |
| L1 solid hard-surface shapes (box, room, fence, blade, plate), loose ladders | 0 |
| `L1-wire-loop-thin-2k`, topology-loose | 0 / 0.43 / 0.61 at 1152 / 768 / 384 triangles |
| `L1-wire-loop-thin-2k`, topology-bounded (148 triangles) | 0.70, 3 thin components flagged lost |
| `L1-fence-thin-2k`, topology+precision | 0.07 / 0.45 / 0.45 |
| `L0` cube (12 -> 2 triangles) | up to 1.0 |

Other recorded preservation evidence:

- **UV-seam retention** is MEASURED only where the ladder asked for seam
  protection (the preservation-protected family, 81 tiers): protected source
  seam edges were 98 (UV-seam sphere), 384 (capped cylinder), 192 (hard box),
  224 (room module), 1584 (fence), 288 (blade) and 8 (plate); **no tier lost a
  protected seam edge**, at retentions 0.5 / 0.25 / 0.1, including at the
  topological floors where the target was not reached.
- **Material-boundary retention** is MEASURED for the two-primitive border
  fixture only (40 protected edges per primitive, 2 primitives x 4 evaluated
  families x 3 tiers = 24 MEASURED tiers). The baseline simplification lost
  boundary edges: primitive 0/0 missing 2 / 2 / 4 of 40 (topology-loose), 2 / 4 /
  6 (topology-bounded), 2 / 2 / 2 (topology+precision); primitive 0/1 missing 34
  / 34 / 40 (loose), 34 / 40 / 40 (bounded), 34 / 34 / 34 (topology+precision).
  The `ATTRIBUTE_AWARE` protected simplification kept **all 40 edges on both
  primitives at every tier** (0 missing). So 18 of the 24 MEASURED tiers show
  missing edges, and all 18 are baseline tiers.
- **Thin components.** The evaluator's thin-part analysis flagged lost thin
  components in 377 view results over the run (summed over the four views per
  tier; L0 fixtures included). On the L1 fixtures the recorded per-tier sums
  were: torus 1 (576 triangles) and 5 (230 triangles), wire loop 3 (148
  triangles, topology-bounded) and 5 (topology+precision, coarsest step), fence
  14 (topology+precision, coarsest step), blade 1 and plate 2 (topology+precision).
- **Final-geometry degeneracy.** Introduced zero-area triangles or collapsed
  edges (relative to the pre-Stage-40 state) appear in exactly 24 tiers, **all
  of them `topology+precision` tiers** (4 at the 0.0005 step, 8 at 0.002, 12 at
  0.008 of the bounds diagonal); every topology-only and protected tier
  introduced none. Largest recorded counts: flat plane 1490 zero-area + 584
  collapsed (step 1.13), fence 333 / 255 (0.002 step) and 1153 / 1191 (0.008
  step), welded 20k sphere 399 / 168 at the coarsest step, wire loop 401 / 161,
  blade 246 / 127 already at the finest step (0.00153 absolute). The fence shows
  none at the finest step.

**RSP-6G-A FINDING 4 (silhouette xor under the 64x64 x 4 harness views has
weak sensitivity on solid shapes but clearly separates the thin wire loop).**
Solid hard-surface fixtures show xor = 0 at every evaluated topology-only tier
(down to 594 triangles for the fence, 192 for the box), while the thin wire loop
shows large xor from its first 33% reduction. The degeneracy counters
(introduced zero-area triangles/collapsed edges) flagged position quantization
on the blade (xor 0, 373 introduced at even the finest test-only step) where the
silhouette metric alone reported nothing. The recorded evidence therefore has at
least two channels that disagree in sensitivity; this slice records them and
decides nothing about thresholds.

**RSP-6G-A FINDING 4b (protection works and has a measurable cost).** Border and
UV-seam protection retained every protected seam edge (7 fixtures) and every
protected material-boundary edge (40 / 40 on both primitives of the border
fixture), where the baseline simplification lost 2-40 of the 40 material edges.
The cost is a higher triangle floor: the fence stops at 1320 protected versus
594 (retention 0.25) or 264 (very-low target) unprotected; the cube stops at 8
triangles versus 2 at retention 0.25; the capped cylinder's protected floor is
406 whereas unprotected reduction reaches 12 in the very-low family.

**RSP-6G-A FINDING 5 (tangent outcome on normal-mapped candidates).** For the
two honestly eligible normal-mapped fixtures (`L0-normalmap-tangents-sphere`,
`L1-normalmap-welded-sphere-5k`) every generated tier of every family reports
the 6F tangent outcome `VERTEX_DOMAIN_SPLIT_REQUIRED`: for example 16 of 178 and
50 of 2452 indexed vertices have corners whose regenerated tangents do not
exactly agree, so a lossless collapse to the existing vertex domain is
impossible and vertex splitting is (correctly) out of scope. On all non-normal-
mapped fixtures the outcome is `NOT_REQUIRED`. The cause of the disagreement on
these particular welded spheres was not isolated (a split-free normal-mapped
control fixture would be needed); the observation is fixture-dependent and is
recorded without generalisation. It is related to, but does not resolve,
carry-forward item B2 (tangent semantics).

## 6. M4: DF-1 counts and preparation cost

Inspection triangle count (the DF-1 base) versus prepared triangle count (what
the ladder's first stage sees): they differ for **1 of 35** targets,
`L0-degenerate-triangles-cube` (14 inspected, 12 prepared,
`DEGENERATE_TRIANGLE_REMOVAL` in every preparation repeat). On all other
targets the two counts are equal. Preparation was ready on the honest path for
the 14 ELIGIBLE targets and only on the asserted probe for the 21 REVIEW_REQUIRED
ones.

**RSP-6G-A FINDING 6 (DF-1 base drift is real but rare here).** DF-1 as
specified uses the inspection count as its base; for the degenerate cube the
retention arithmetic would therefore start from 14 rather than the prepared 12. The corpus contains only this one such target, so the effect on
the ladder grid was small (the very-low absolute-target family is unaffected).

Cost (diagnostic only; wall clock on this host; median of three preparation
repeats per target; "ladder" = one three-tier ladder run through the real
worker jobs):

| measure | standard profile | extended profile |
| --- | --- | --- |
| preparation pass, min / median / max | 141 / 167 / 251 ms | 152 / 194 / 594 ms |
| ladder wall / preparation wall, min / p25 / median / p75 / max | 1.92 / 3.28 / 3.69 / 4.19 / 7.33 | 2.38 / 3.30 / 3.74 / 4.35 / 14.82 |
| `L1-sphere-welded-20k` | prep 200 ms, slowest ladder 1265 ms (6.3x) | prep 236 ms, slowest ladder 1564 ms (6.6x) |
| `L1-sphere-welded-50k` | not in standard | prep 296 ms, slowest ladder 2647 ms (8.9x) |
| `L1-sphere-welded-200k` | not in standard | inspection 823 ms, prep 594 ms, slowest ladder 8795 ms (14.8x) |

**RSP-6G-A FINDING 7 (cost structure).** For assets up to about 20k triangles
the preparation-only job costs about 140-250 ms and a whole three-tier ladder
costs about 3.3-4.2 times that (median 3.7), i.e. roughly one preparation-sized
cost per tier, which is what fixed worker start-up plus parse and preparation
would produce. The ladder-to-preparation ratio then grows with size (6.6x at
20k, 8.9x at 50k, 14.8x at 200k), so simplification and evaluation dominate at
larger sizes. The phase split inside a job is not exposed by the production
path and is reported as `NOT_MEASURED`; the statement above is an inference from
the recorded totals, not a phase measurement.

## 7. M5: skinned and morph classes

| fixture | honest eligibility | honest path reached Stage 40 | forced-eligibility probe: candidate generated | probe reached Stage 40 |
| --- | --- | --- | --- | --- |
| `L0-skinned-sphere` | BLOCKED, `GEOMETRY_SKINNED_TOPOLOGY_TRANSLATION_UNSUPPORTED` | no | yes (GENERATED) | yes |
| `L0-morph-sphere` | BLOCKED, `GEOMETRY_MORPH_TARGET_TOPOLOGY_TRANSLATION_REQUIRES_PROOF` | no | yes (GENERATED) | yes |

**RSP-6G-A FINDING 8 (eligibility is the only barrier).** The regression guard
holds: neither class reaches the candidate core honestly. The probe shows that
nothing downstream of eligibility refuses these classes: with eligibility forced
to ELIGIBLE the candidate core simplifies both and reaches Stage 40. The probe
is a harness construct (`translationEligibility` is unguarded plain data at that
boundary) and is not a production path; the finding says only that 6A
eligibility is the single line of defence for skinned/morph on the current
architecture. No production change is proposed here.

## 8. M6 and M7: integrity and budget independence

- **M6.** Source SHA-256 before and after every run: unchanged for all 33
  standard assets (36 extended). For `L0-shared-accessors-two-meshes` the shared
  accessor layout (4 shared accessors versus 8 duplicated in the control) was
  untouched; running the two targets A-then-B versus B-then-A (both through the
  asserted probe, with `applyToDocument: true`) gave identical results; and the
  shared and duplicated variants produced identical candidate data for every
  target. What happens to accessor objects inside the worker is `NOT_MEASURED`.
- **M7.** Execution-budget independence on `L0-lowpoly-sphere-64` and
  `L1-sphere-welded-1k` (topology+precision ladder, honest path): the same
  ladder was run under three test-only variants (`base`: budget factor 4, 120 s
  per job; `large-budgets-short-timeout`: factor 64, 60 s; `small-location-caps`:
  factor 4, 90 s, reported-location cap 3). Six tier comparisons per asset
  (`comparedTierCount = 6` for each of the two assets, recorded in the logical
  report): candidate output digests and preservation evidence were identical in
  every one. Verdict `INDEPENDENT` for both assets, and the run-level M7 verdict
  is `INDEPENDENT`.

  **What `INDEPENDENT` means (RSP-6G-A CORR1).** No evidence is not evidence of
  independence. `INDEPENDENT` requires at least one real, successful cross-budget
  candidate comparison and every compared candidate matching. A compared
  difference is `NEW IDENTITY ISSUE` (hard stop). Zero successful comparisons
  (for example because a variant failed, timed out or hit a resource limit) is
  `INSUFFICIENT_EVIDENCE` for that measurement and is missing evidence, not a
  proved identity defect and not a stop. A run that contains no M7 measurement at
  all reports the run-level M7 verdict `NOT_MEASURED`. The absence of a measured
  mismatch is not proof of independence. Before CORR1 the harness could have
  reported `INDEPENDENT` with zero comparisons (the counters started "equal" and
  an empty M7 list satisfied "every entry is independent"); the finding above
  is unaffected because both assets were actually compared (6 tiers each). It is
  a same-host, same-build measurement on two representative assets, not a proof
  for other assets or regimes.

## 9. M8: NORMAL / TEXCOORD_n storage audit

Validator: pinned `gltf-validator@2.0.0-dev.3.10`. Rows: NORMAL float32 (control),
NORMAL SNORM8 and SNORM16, TEXCOORD_0 UNORM8, UNORM16 and SNORM16, TEXCOORD_1
UNORM16; each undeclared, with `KHR_mesh_quantization` declared used and
required, and with a decoded-float32 control.

| storage | validator (no extension) | production inspection / eligibility (no extension) | with `KHR_mesh_quantization` used+required |
| --- | --- | --- | --- |
| NORMAL float32 (control) | 0 errors | INSPECTED / ELIGIBLE | BLOCKED_MISSING_REQUIRED_EXTENSION |
| NORMAL SNORM8, SNORM16 | 1 error `MESH_PRIMITIVE_ATTRIBUTES_ACCESSOR_INVALID_FORMAT` | INSPECTED / ELIGIBLE | BLOCKED_MISSING_REQUIRED_EXTENSION |
| TEXCOORD_0 SNORM16 | 1 error `MESH_PRIMITIVE_ATTRIBUTES_ACCESSOR_INVALID_FORMAT` | INSPECTED / ELIGIBLE | BLOCKED_MISSING_REQUIRED_EXTENSION |
| TEXCOORD_0 UNORM8, UNORM16; TEXCOORD_1 UNORM16 | 0 errors | INSPECTED / ELIGIBLE | BLOCKED_MISSING_REQUIRED_EXTENSION |

Attribute-aware candidates were GENERATED at all three tiers for every
undeclared variant. Against the decoded-float32 control the surviving triangle
sets are identical (Jaccard 1 / 1 / 1 in every row). Against the original
float32 control they differ, most at the smallest tier: NORMAL SNORM8 0.183 /
0.077 / 0, NORMAL SNORM16 1 / 1 / 0.28, TEXCOORD_0 UNORM8 1 / 1 / 0.032,
TEXCOORD_0 UNORM16 and SNORM16 1 / 1 / 0.391; TEXCOORD_1 UNORM16 is identical
to float32 (1 / 1 / 1).

**RSP-6G-A FINDING 9 (quantized attribute storage is decoded consistently but
the storage itself can change which triangles survive).** Production decodes
normalized attribute storage exactly as the equivalent decoded float32 data, and
treats an asset that uses such storage *without* declaring the quantization
extension as ordinary (although the pinned validator flags SNORM NORMAL and
SNORM16 TEXCOORD as invalid without it), while an asset that declares the
extension as used and required is blocked. The measured Jaccard values show that
the choice of quantized storage alone can change the attribute-aware
simplification result. This slice does not touch attribute quantization
(non-goal); the numbers are input for a later planning step.

## 10. M9: progressive heavy-ladder safe-stop mechanics (small rungs only)

Executed only with `--heavy`; never by `validate`, never in the normal run. No
3M/10M/30M rung, no product budget or timeout change, no memory stress.

Safe-stop mechanics on tiny rungs (deterministic, logical evidence):

| probe | rung a (112 triangles) | rung b (264 triangles) |
| --- | --- | --- |
| forced wall budget | STOPPED_AFTER, `WALL_BUDGET_EXCEEDED` (tiers GENERATED, GENERATED, GENERATED) | NOT_RUN ("progression stopped after tiny-a (WALL_BUDGET_EXCEEDED)") |
| forced 1 ms tier timeout | STOPPED_AFTER, `TERMINAL_JOB_STATE` (tiers TIMED_OUT, NOT_RUN, NOT_RUN) | NOT_RUN |
| forced tiny domain limit (10) | STOPPED_AFTER, `RESOURCE_LIMIT` (tiers RESOURCE_LIMIT x3) | NOT_RUN |

Progression over welded-sphere rungs: 1104, 4900, 19800, 49612 and 99904
triangles (smoke and extended `--heavy` runs) plus 199080 triangles (extended
`--heavy` run only) all COMPLETED with three GENERATED tiers each. Diagnostic only: rung wall 0.69 / 1.05 / 1.25 / 1.74 / 2.70 / 4.88 s;
host process RSS after each rung 124 / 158 / 158 / 179 / 254 / 412 MB.

**RSP-6G-A FINDING 10 (safe-stop is mechanically sound at small scale).** Each
forced cause stops the progression at the failing rung, marks later rungs
NOT_RUN with the cause, and does so deterministically. A wall-budget stop is
recorded *after* the rung completes (the ladder itself finished); a terminal job
state stops mid-ladder. Nothing measured at these sizes says anything about the
3M-30M regime, which remains unmeasured by design.

## 11. Not measured, and limits of these numbers

- Phases the production path does not expose are reported `NOT_MEASURED`: worker
  spawn and payload transfer, glTF parse versus preflight, the meshoptimizer
  simplify call alone, raster passes inside the preservation evaluator, result
  serialization and structured clone back to the host, and accessor state
  inside the worker.
- Candidate GLB bytes are not exposed by the production result; candidate
  identity in the evidence is SHA-256 of typed-array indices/positions/tangents.
- Same-host equality only; no cross-platform bitwise claim; all timings and RSS
  values are diagnostic and machine-dependent; nothing is a product budget.
- The corpus is procedural and small; it is not the RSP-19 golden translation
  corpus and not a substitute for real content. Views are the harness-only
  64x64 four-view rasters, not the product's reference view rig. No texture,
  material appearance, export, runtime LOD or RSP-7 behavior is measured.
- The honest path covers only 14 (standard) / 17 (extended) of the targets;
  everything else about realistic hard-surface content was measured through the
  forced-eligibility probe and must be read as "what the mechanisms do if
  eligibility allowed it".

## 12. Carry-forward items (not RSP-6G-A work)

- **B1.** A cleanup plan alone does not satisfy cleanup/dedup requirements unless
  a baked operation actually affects the candidate; any dedup proof must
  include extras and extensions. Not touched here.
- **B2.** Whether tangent semantics need an implementation-version bump must be
  reviewed independently. FINDING 5 above is one data point (the observed
  `VERTEX_DOMAIN_SPLIT_REQUIRED` outcome on normal-mapped welded spheres); it is
  not an argument for or against a bump.

## 13. Reproduction

From the repository root, after `corepack pnpm run build:packages`:

- `corepack pnpm run geometry:calibrate` (safe L0/L1 standard profile; add
  `-- --run-twice` for the equality proof; `-- --profile smoke` for the small run)
- `corepack pnpm run geometry:calibrate:heavy` (adds M9 small-rung mechanics and
  the progression; developer-invoked only)
- `node tools/geometry-calibration/cli.ts --write-manifest` regenerates the
  corpus manifest; a test compares the freshly generated manifest with the
  committed `corpus-manifest.json`.

Outputs are `calibration.md`, `calibration.logical.json` and
`calibration.diagnostic.json`. Only the logical file participates in equality.
