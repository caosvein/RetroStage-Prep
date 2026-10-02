# RSP-6G-D: Calibration Evidence (Catalog V1)

> This document is the human-readable record of the numbers in Geometry Policy
> Catalog V1 and of the evidence they were selected from. The machine-readable
> record is `tools/geometry-calibration/rsp6g-d-calibrated-catalog-evidence.json`
> and is the source of truth; the generated report
> (`rsp6g-d-calibration-report.md`, produced by `geometry:calibration:d`) renders
> every tested, rejected and selected value per cell in full. This document
> summarizes both and records the limits of what they show.
>
> Catalog V1 is `CALIBRATED_ON_RSP6_GEOMETRY_GOLDEN_SUBSET_V1`: it describes the
> 21 fixtures below, measured with the current geometry mechanics on one host. It
> is not a final golden-corpus calibration, not a visual-quality claim, not a
> profile mapping, not a recommendation, and not a statement that any polygon
> count is universally supported. It does not claim RSP-6G-D, RSP-6G, RSP-6
> closed or RSP-7 authorized.
>
> CORR1 (the narrow correctness correction after the first independent review)
> adds three evidence blocks to the machine-readable record
> (`scaleRiskCalibration`, `heavyAdmissionSubsetSemantics`,
> `informationBudgetEvidenceCoverage`; sections 7.1, 10.1 and 7.2) and five
> findings. The E1 to E4b measurements were not repeated for CORR1 (their stage
> digests below are unchanged) and none of the 531 catalog values changed
> (section 12.6).

Architecture, schema, resolver and identity rules are in
`RSP-6G-D_BOUNDED_GEOMETRY_CALIBRATION.md`.

## 1. Provenance of this evidence

| item | value |
| --- | --- |
| `D_LOGICAL_DIGEST` (CORR1) | `03f8958cd290fb6ef4494a64a8e64496d80bbbff7e63c6e3211477edf8fdeb1e` |
| pre-CORR1 `D_LOGICAL_DIGEST` | `033fecd43e917b127e86cf68b5cbf822d3c8f3206b7ef3ae10b40661c40486cb` (moved by construction: the evidence gained three blocks and five findings; no stage digest and no catalog number changed) |
| catalog status label | `CALIBRATED_ON_RSP6_GEOMETRY_GOLDEN_SUBSET_V1` |
| evidence version | `rsp6gd.calibrationEvidence.v1` |
| protocol version | `rsp6gd.calibrationProtocol.v1` |
| grid version (selection) / experiment grid version (stage cache key) | `rsp6gd.calibrationGrid.v2` / `rsp6gd.calibrationGrid.v1` |
| selection rule version | `rsp6g.geometryCalibrationSelection.v1` |
| fixtures / parameters / findings | 21 / 531 / 93 |
| baseline | `HEAD = origin/main = 636c6383699a90dfdb19dd85f379b85eef1e2ca4` |
| canonical authority | `RSP-SOURCES-V10-FREEZE1`, `e31f804a8822245f12f84eb69923f96f37b0556862731ada8dc31e4b7d021036` |
| host | Node v24.21.0, Windows 10 (10.0.19045) x64, Intel Core i5-10200H, 8 logical cores, 7.79 GiB RAM |

The logical digest covers the logical calibration result only. Wall-clock
time, resident-set figures and any other timing diagnostic are excluded from it
(timing equality is never required). Stage digests (rows measured through the
real worker path, then selected from by pure functions):

| stage | rows | digest |
| --- | --- | --- |
| E1 raster convergence | 504 | `b2423489cc6a1471f8895e24e04849dc02e585369a57ac192d27a99ad407e14a` |
| E1b thin-part sweep | 864 | `735cdbe19f9ffbd9cf766bf367eb0adff54d5fabd075243c565e1a40b6d8350f` |
| E2 retention curves | 441 | `545436124f6c0528118b6338b1d64fe8af4e8520026beba6d6502e9e0201977e` |
| E2b intent sweep | 378 | `7652acf0b609f27c493077343ecd74627d9b2e81dd496a3d88246b8b567d25f6` |
| E2c targetError guard | 1323 | `4e98852156ff05d6e7bb03a1e9379c534c55decab43fec1237a31b2c3b0450ca` |
| E3 gate measures | 315 | `43e6603f262aab7451bf0b1cfb4155f53417f6892740cc242ba964d41ca0c45b` |
| E4 precision | 693 | `e247a4690cf7fba5ca73db3d40a6ae38a17202be094d41cf999ad6372cf67c70` |
| E4b precision x tier | 288 | `722f2f6b9a959ce4bb950c7854f8dd5169b19e55d73d6caa67c7a3dde823e75e` |

Reproduce: `pnpm run geometry:calibration:d -- --heavy-input <heavy artifact>
--out <dir>` writes the evidence JSON and the report and prints
`D_LOGICAL_DIGEST`; `--cache-dir` reuses stage rows whose INPUT digests match
(the cache is keyed on inputs, not on measurement code, so it is only valid
evidence when every stage in it was written by the code being reviewed; section
12 records the case where it was not); `--run-twice` measures a second time with
no cache and requires equal digests.
`--emit-catalog` regenerates `packages/geometry/src/geometry-policy-catalog.ts`
from the evidence, and `--validate-catalog` re-checks the shipped catalog
against it (section 12). A change of the evidence digest requires re-emitting the
catalog; the validator fails when the two digests differ.

### 1.1 How each decision separates fact from interpretation

Each calibrated value is presented in four parts that are not blended:

| part | what it is | where it lives |
| --- | --- | --- |
| MEASURED | raw rows produced by the real worker path (oracle deviations, gate measures, precision deviations, heavy-rung outcomes) | the stage digests above; the machine-readable evidence; section 10 for the heavy ladder |
| DERIVED | deterministic arithmetic over the measured rows: per-cell pass/fail over the declared grid, closure, borrowing, the `UNSPECIFIED` most-conservative rule | the per-cell tested / rejected / selected lists in the generated report; sections 4, 5 and 8 here |
| CALIBRATION DECISION | the declared selection rule and the single value it picks for the cell, with its status (`CALIBRATED`, `INSUFFICIENT_EVIDENCE`, `NONE_WITH_EVIDENCE`, ...) | 2.3 and 2.4 (rule and amendments); the selected-value tables in section 4 |
| LIMITATION | what the evidence does not show | the status column, 6.4, 8.2, 11 and 13 |

A value the measurements could not bind is never emitted as `CALIBRATED`: it is
labelled `INSUFFICIENT_EVIDENCE` and its derivation (for example a value borrowed
from the other measured role) is recorded beside it.

## 2. Corpus, grids and protocol

### 2.1 Corpus (21 fixtures)

`HONEST` means the production inspection reports `ELIGIBLE` for the source;
`HARNESS_ASSERTED_ELIGIBLE` means the harness forces eligibility so the
mechanics can be measured on content the production eligibility analysis does
not accept today (harness-only probe evidence). Triangle counts are the exact
RSP-6B prepared counts. Every fixture carries UV and NORMAL.

| fixture | class | role | prepared triangles | eligibility | source sha256 (first 16) |
| --- | --- | --- | --- | --- | --- |
| L1-sphere-welded-1k | CORE_PROP | STATIC_PROP | 1104 | HONEST | aa37c5204a695441 |
| L1-sphere-welded-5k | CORE_PROP | STATIC_PROP | 4900 | HONEST | 822c1b01af19a30d |
| L1-sphere-welded-20k | CORE_PROP | STATIC_PROP | 19800 | HONEST | efda5cfa67199e56 |
| L1-sphere-uv-seam-5k | CORE_PROP | STATIC_PROP | 4900 | HARNESS_ASSERTED | 8e62995fd810fd75 |
| L1-sphere-flatshaded-5k | CORE_PROP | STATIC_PROP | 4900 | HARNESS_ASSERTED | 8c98048c9d73d334 |
| L1-cylinder-capped-3k | CORE_PROP | STATIC_PROP | 2496 | HARNESS_ASSERTED | cb8a0fa8239601cb |
| L1-box-hard-subdiv8 | CORE_PROP | STATIC_PROP | 768 | HARNESS_ASSERTED | 049a938e091267d5 |
| L1-normalmap-welded-sphere-5k | CORE_PROP | STATIC_PROP | 4900 | HONEST | 7620470dce95169e |
| L1-far-from-origin-sphere-5k | CORE_PROP | STATIC_PROP | 4900 | HONEST | de1540a96ebe317a |
| DERIVED-torus-uv-2k | CORE_PROP | STATIC_PROP | 2000 | HARNESS_ASSERTED | 09aa2a3f38c9186f |
| L1-blade-thin-2k | THIN_FEATURE | STATIC_PROP | 1728 | HARNESS_ASSERTED | 2e708dd42829f46c |
| DERIVED-wire-loop-thin-uv | THIN_FEATURE | STATIC_PROP | 1536 | HARNESS_ASSERTED | 52ae40fa0c4630b7 |
| L1-flat-plane-20k | ENVIRONMENT | ENVIRONMENT_MODULE | 20000 | HARNESS_ASSERTED | c53d014b12aad601 |
| L1-room-module-4k | ENVIRONMENT | ENVIRONMENT_MODULE | 4368 | HARNESS_ASSERTED | b0ac1e060f4bc242 |
| L1-fence-thin-2k | ENVIRONMENT | ENVIRONMENT_MODULE | 2376 | HARNESS_ASSERTED | 2962f87398f00fce |
| L1-tiny-feature-plate-2k | ENVIRONMENT_STRESS | ENVIRONMENT_MODULE | 1804 | HARNESS_ASSERTED | a4449a447dbb8c22 |
| L1-two-primitive-border-3k | MATERIAL_BOUNDARY | STATIC_PROP | 3200 | HARNESS_ASSERTED | 6b81aea07090f436 |
| L0-lowpoly-sphere-64 | LOW_POLY_BOUNDARY | STATIC_PROP | 64 | HONEST | 5027b4a77faeb5ec |
| L0-cube-shared-corners-12 | LOW_POLY_BOUNDARY | STATIC_PROP | 12 | HONEST | 7fbead101cd53cf6 |
| DERIVED-vault-tube-2k | ENVIRONMENT | ENVIRONMENT_MODULE | 2048 | HARNESS_ASSERTED | 8d84230ce60b102b |
| DERIVED-dome-shell-3k | ENVIRONMENT | ENVIRONMENT_MODULE | 3008 | HARNESS_ASSERTED | 062d4d32ea3d3ac4 |

(The evidence JSON carries the full 64-hex digests. Seven fixtures are
`HONEST`, fourteen `HARNESS_ASSERTED_ELIGIBLE`.) Four fixtures are derived from
the existing mesh generators (torus, wire loop, vault tube, dome shell); they
are neither committed nor written to disk. The unwelded flat-shaded sphere
cannot be reduced by the existing simplifier at any retention (PA-1), and the
low-poly fixtures are boundary cases.

### 2.2 Declared candidate grids (declared before selection)

| grid | candidate values |
| --- | --- |
| square raster edges | 32, 48, 64, 96, 128, 192, 256 (convergence reference 384, never a candidate) |
| raster probe retentions | 0.5, 0.25, 0.1 |
| retention | 0.95, 0.9, 0.85, 0.8, 0.75, 0.7, 0.65, 0.6, 0.55, 0.5, 0.45, 0.4, 0.35, 0.3, 0.25, 0.2, 0.15, 0.1, 0.075, 0.05, 0.025 |
| `targetError` | 1, 0.2, 0.1, 0.05, 0.02, 0.01, 0.005, 0.002, 0.001 |
| position step (fraction of bounds diagonal) | 2^-4 down to 2^-14 (0.0625, 0.03125, ... 0.0000610352), 11 values |
| NORMAL levels | 4, 8, 16, 32, 64, 128, 256, 512, 1024, 4096 |
| TEXCOORD step | 2^-3 down to 2^-14 (0.125, 0.0625, ... 0.0000610352), 12 values |
| thin distance (px) / minimum lost pixels | 1, 2, 3, 4 / 1, 2, 4 |
| ratio limits | 0.001, 0.0025, 0.005, 0.01, 0.015, 0.02, 0.03, 0.04, 0.05, 0.075, 0.1, 0.15, 0.2, 0.3, 0.5, 0.75, 1 |
| radian limits | 0.0025, 0.005, 0.01, 0.02, 0.03, 0.04, 0.05, 0.075, 0.1, 0.15, 0.2, 0.3, 0.5, 0.75, 1, 3.14159 |
| count-rate limits (per prepared triangle) | 0, 0.0005, 0.001, 0.002, 0.005, 0.01, 0.02, 0.05, 0.1 |
| absolute thin-component count limits | 0, 1, 2, 4, 8, 16, 32, 64, 128, 256, 512, 1024, 2048, 4096 |

### 2.3 Selection-rule parameters (declared, recorded, swept)

| parameter | value |
| --- | --- |
| tier tolerance anchors (pixels) | Conservative 1, Balanced 2, Aggressive 4 |
| precision tolerance anchors (pixels) | PRECISION_HIGH 0.25, PRECISION_MEDIUM 0.5, PRECISION_COARSE 1 |
| raster convergence epsilon | CLOSE_VIEW 0.1, MID_VIEW 0.2, DISTANT 0.4 (quantile 0.9, floor 0.001) |
| benign maximum flipped-area fraction | 0.01 |
| damaging tolerance multiple | 4 |
| required fixture coverage | 1 |
| minimum fixtures for role variation | 3 |
| intent tie relative tolerance | 0.05 |
| distinguishability relative separation / minimum fixture fraction | 0.1 / 0.5 |
| thin-signal minimum lost-over-source | 0.05 |

These are not product numbers: they are the declared inputs of the selection
function. Section 11 shows how far the selected values move when they change.

### 2.4 Protocol amendments (recorded, never silent)

Every amendment is recorded in the evidence with the observation that motivated
it. None changed a measurement; PA-3 and PA-4 were declared before the stages
that read them ran, and PA-6 and PA-7 changed only pure selection (PA-7
re-measured E3 and E4b from the new selection).

| id | amendment | observation behind it |
| --- | --- | --- |
| PA-1 | A fixture the existing simplifier cannot reduce at any retention (NO_REDUCTION at every candidate) is excluded from retention selection as applicability evidence; a NO_REDUCTION row counts as zero deviation by identity. | The unwelded flat-shaded sphere returns NO_REDUCTION at all 21 requests; counting it as failures would make every cell unselectable, counting it as a pass would invent evidence. |
| PA-2 | A retention cell whose whole grid passes for every applicable fixture is `INSUFFICIENT_EVIDENCE` (`GRID_FLOOR_NOT_BINDING`), never `CALIBRATED`; it never loosens a table below a `CALIBRATED` donor. | The flat-faceted environment fixtures deviate by exactly 0 at every retention, so they cannot bind a tolerance. |
| PA-3 | Added `thinSignalMinLostOverSource`: a candidate is a thin-part SIGNAL row when the policy-independent lost-silhouette ratio of a thin fixture reaches it. | Only the wire loop loses silhouette area, so a signal defined by oracle deviation would be empty. |
| PA-4 | Added `distinguishableMinFixtureFraction` for the distinguishability tables. | Declared before E3 / E4 / E4b ran; reads no earlier stage. |
| PA-5 | Added two derived curved ENVIRONMENT fixtures (vault tube, dome shell). | Every corpus ENVIRONMENT fixture was flat-faceted, so no environment retention cell could be bound. |
| PA-6 | The THIN_REGION_COMPONENTS limit is selected from an ABSOLUTE count ladder (flagged components summed over the ten rig views), not a per-triangle rate; the resolver passes it through unscaled. Grid version v1 to v2; experiment grids unchanged. | The flagged component count of benign candidates is silhouette boundary noise, inversely related to triangle count (1160 on the 1,104-triangle sphere, 207 on the 19,800-triangle sphere), so a rate per triangle left 35 of 36 cells without a feasible value. |
| PA-7 | targetError selection: (a) a fixture that cannot reach the cell's retention target even with the loosest candidate is not held against a tighter one; (b) a cell's fixtures are the usable fixtures of the cell's role only. | All 18 environment cells and one static-prop cell were `INSUFFICIENT_EVIDENCE`: the fence never reaches a 15% target at any guard, and other roles' fixtures drove environment coverage. |

## 3. Parameter status

531 parameters: 453 `CALIBRATED`, 29 `INSUFFICIENT_EVIDENCE`, 24
`NONE_WITH_EVIDENCE`, 25 `UNCHANGED_FROM_EXISTING_WITH_EVIDENCE`, 0
`NOT_APPLICABLE`, 0 `REVIEW_REQUIRED`. Derivations: 230 `MEASURED`, 252
`UNSPECIFIED_MOST_CONSERVATIVE`, 21 `DIRECT`, 18 `BORROWED_FROM_MEASURED_ROLE`,
4 `MONOTONICITY_CLOSURE`, 2 `LARGEST_TESTED_CANDIDATE_FALLBACK`, 2
`RIG_RULE_UNSPECIFIED_MAX`, 2 `DECLARED_NOT_CALIBRATED`.

| family | parameters | statuses |
| --- | --- | --- |
| rasterEdge (explicit relevances) | 3 | CALIBRATED=1 (DISTANT), INSUFFICIENT_EVIDENCE=2 (CLOSE_VIEW, MID_VIEW) |
| rasterEdge.UNSPECIFIED | 1 | INSUFFICIENT_EVIDENCE |
| retention | 36 | CALIBRATED=36 |
| targetError | 36 | CALIBRATED=24, UNCHANGED_FROM_EXISTING_WITH_EVIDENCE=12 |
| gateLimit: SILHOUETTE_XOR_OVER_UNION, LOST_SILHOUETTE_RATIO, THIN_REGION_COMPONENTS, MISSING_UV_SEAM_EDGES, INTRODUCED_DEGENERACY, COLLAPSED_PROTECTED_EDGES | 36 each | CALIBRATED=36 each |
| gateLimit.MISSING_MATERIAL_BOUNDARY_EDGES | 36 | CALIBRATED=12, INSUFFICIENT_EVIDENCE=24 |
| thinPartPolicy (2 parameters) | 2 | CALIBRATED=2 |
| precision.POSITION | 36 | CALIBRATED=12, NONE_WITH_EVIDENCE=24 |
| precision.NORMAL, precision.TEXCOORD | 36 each | CALIBRATED=36 each |
| gateLimit.NORMAL_QUANTIZATION_DEVIATION, gateLimit.INTRODUCED_UV_DEGENERACY | 36 each | CALIBRATED=36 each |
| preservationIntent (4 parameters) | 4 | UNCHANGED_FROM_EXISTING_WITH_EVIDENCE |
| admission (5 bounds) | 5 | CALIBRATED |
| execution.deepAnalysisTrianglesPerPrimitive | 1 | CALIBRATED (lowered from the product value) |
| execution (cumulative budget, 3 job timeouts, view count, count factor, scalars per vertex) | 7 | UNCHANGED_FROM_EXISTING_WITH_EVIDENCE |
| execution.preservationRaster.maxEdge / maxTotalPixels | 2 | INSUFFICIENT_EVIDENCE |
| gatePolicy (2 dispositions) | 2 | UNCHANGED_FROM_EXISTING_WITH_EVIDENCE (declared, not calibrated: review-class) |

The 29 `INSUFFICIENT_EVIDENCE` parameters are: the CLOSE_VIEW and MID_VIEW
raster edges and the `UNSPECIFIED` raster edge (the explicit rasters did not
converge, section 5), the two raster execution limits derived from them, and the
24 `ENVIRONMENT_MODULE` / `UNSPECIFIED`-role `MISSING_MATERIAL_BOUNDARY_EDGES`
cells (no environment fixture carries a material boundary, so those cells
borrow the measured static-prop value rather than carry an invented one).

## 4. Selected values

Notation: `^` derived as the most conservative / borrowed value, `*` raised by
monotonicity closure, `(IE)` `INSUFFICIENT_EVIDENCE`, `(NONE)` `NONE_WITH_EVIDENCE`
(no value satisfies the anchor; the policy is NONE). Every number below is in
the catalog with its full provenance; the generated report lists every tested
and rejected candidate per cell.

### 4.1 Preservation raster edge (pixels, square)

| relevance | selected | status |
| --- | --- | --- |
| CLOSE_VIEW | 256 | INSUFFICIENT_EVIDENCE (largest tested candidate; did not converge) |
| MID_VIEW | 256 | INSUFFICIENT_EVIDENCE (largest tested candidate; did not converge) |
| DISTANT | 128 | CALIBRATED |
| UNSPECIFIED | 256 | INSUFFICIENT_EVIDENCE (rig rule: the maximum of the explicit rasters) |

### 4.2 Retention (fraction of the exact prepared triangle count, per tier)

| role / relevance | Conservative | Balanced | Aggressive |
| --- | --- | --- | --- |
| STATIC_PROP / CLOSE_VIEW | 0.85 | 0.85 | 0.4 |
| STATIC_PROP / MID_VIEW | 0.85 | 0.85 | 0.4 |
| STATIC_PROP / DISTANT | 0.85 | 0.4 | 0.2 |
| STATIC_PROP / UNSPECIFIED | 0.85^ | 0.85^ | 0.4^ |
| ENVIRONMENT_MODULE / CLOSE_VIEW | 0.3 | 0.15 | 0.1 |
| ENVIRONMENT_MODULE / MID_VIEW | 0.3 | 0.15 | 0.1 |
| ENVIRONMENT_MODULE / DISTANT | 0.15 | 0.1 | 0.05 |
| ENVIRONMENT_MODULE / UNSPECIFIED | 0.3^ | 0.15^ | 0.1^ |
| UNSPECIFIED / CLOSE_VIEW | 0.85^ | 0.85^ | 0.4^ |
| UNSPECIFIED / MID_VIEW | 0.85^ | 0.85^ | 0.4^ |
| UNSPECIFIED / DISTANT | 0.85^ | 0.4^ | 0.2^ |
| UNSPECIFIED / UNSPECIFIED | 0.85^ | 0.85^ | 0.4^ |

Selection reads the measured oracle deviation (symmetric maximum) of every
retention-selecting fixture of the role against the tier anchor times the
relevance raster's pixel size, and takes the most-reducing declared candidate at
which it and every less-reducing candidate pass, so an isolated pass below a
failure is never selected. STATIC_PROP cells are bound by the 1,104-triangle
welded sphere (and, at CLOSE / MID Conservative, the torus); ENVIRONMENT_MODULE
cells are bound by the derived dome shell. A selected retention is the
most-reducing candidate that passed the declared rule on this corpus; it is not
a loss-free value and not a recommendation.

### 4.3 `targetError` guard

| role / relevance | Conservative | Balanced | Aggressive |
| --- | --- | --- | --- |
| STATIC_PROP (all relevances, UNSPECIFIED included) | 0.05 | 0.05 | 0.05 |
| ENVIRONMENT_MODULE (all relevances, UNSPECIFIED included) | 0.05 (UE)^ | 0.05 (UE)^ | 0.05 (UE)^ |
| UNSPECIFIED role (all relevances) | 0.05^ | 0.05^ | 0.05^ |

The twenty-four STATIC_PROP and `UNSPECIFIED`-role cells are `CALIBRATED`: a
guard of 0.05 keeps more fixtures within tolerance than no guard does (at the
loosest candidates 1, 0.2 and 0.1 one or two fixtures stay out of tolerance),
and the tighter candidates 0.002 and 0.001 are infeasible because they stop the
simplifier before the retention table is reached (a guard that defeats the
retention table is not a guard); candidates 0.02 to 0.005 add no coverage, so the
looser 0.05 wins the tie. The twelve ENVIRONMENT_MODULE cells are
`UNCHANGED_FROM_EXISTING_WITH_EVIDENCE` (`UE`): the loosest candidate already
attains the greatest feasible coverage, so no guard improves anything and the
existing value stands. The STATIC_PROP / Aggressive / DISTANT cell is the one
bound by a named fixture (the derived wire loop), where candidates 0.01 and
tighter are infeasible.

### 4.4 Gate limits (explicit roles and relevances; `UNSPECIFIED` rows are the componentwise most conservative of these)

`SILHOUETTE_XOR_OVER_UNION` (ratio):

| role / relevance | Conservative | Balanced | Aggressive |
| --- | --- | --- | --- |
| STATIC_PROP / CLOSE_VIEW | 0.0025 | 0.0025 | 0.015 |
| STATIC_PROP / MID_VIEW | 0.0025 | 0.0025 | 0.015 |
| STATIC_PROP / DISTANT | 0.0025 | 0.01 | 0.04 |
| ENVIRONMENT_MODULE / CLOSE_VIEW | 0.005 | 0.01 | 0.015 |
| ENVIRONMENT_MODULE / MID_VIEW | 0.005 | 0.01 | 0.015 |
| ENVIRONMENT_MODULE / DISTANT | 0.01 | 0.015 | 1 |

`LOST_SILHOUETTE_RATIO` (ratio):

| role / relevance | Conservative | Balanced | Aggressive |
| --- | --- | --- | --- |
| STATIC_PROP / CLOSE_VIEW | 0.0025 | 0.0025 | 0.015 |
| STATIC_PROP / MID_VIEW | 0.0025 | 0.0025 | 0.015 |
| STATIC_PROP / DISTANT | 0.0025 | 0.01 | 0.04 |
| ENVIRONMENT_MODULE / CLOSE_VIEW | 0.005 | 0.01 | 0.015 |
| ENVIRONMENT_MODULE / MID_VIEW | 0.005 | 0.01 | 0.015 |
| ENVIRONMENT_MODULE / DISTANT | 0.01 | 0.015 | 0.03 |

(The two ratio families agree at every explicit cell except ENVIRONMENT_MODULE
/ DISTANT / Aggressive (and so differ at the `UNSPECIFIED` cells that derive
from it). There the XOR limit is 1, the grid maximum: a ratio cannot exceed 1,
so the XOR gate cannot fire at that single explicit cell, and the
`LOST_SILHOUETTE_RATIO` gate at 0.03 is the silhouette gate that does. This is
recorded as a limitation in section 13; it is a measured selection, not an
omission.)

`THIN_REGION_COMPONENTS` (absolute count, summed over the ten rig views; `*` = monotonicity closure):

| role / relevance | Conservative | Balanced | Aggressive |
| --- | --- | --- | --- |
| STATIC_PROP / CLOSE_VIEW | 256 | 256 | 2048 |
| STATIC_PROP / MID_VIEW | 256 | 256 | 2048 |
| STATIC_PROP / DISTANT | 256* | 512 | 2048* |
| ENVIRONMENT_MODULE / CLOSE_VIEW | 512 | 2048 | 2048 |
| ENVIRONMENT_MODULE / MID_VIEW | 512 | 2048 | 2048 |
| ENVIRONMENT_MODULE / DISTANT | 512 | 2048* | 2048* |

`MISSING_MATERIAL_BOUNDARY_EDGES` (rate per prepared triangle): STATIC_PROP
cells 0.0005 / 0.0005 / 0.001 (CLOSE and MID), 0.0005 / 0.001 / 0.001 (DISTANT);
every ENVIRONMENT_MODULE and `UNSPECIFIED`-role cell is the borrowed STATIC_PROP
value at `INSUFFICIENT_EVIDENCE`. `MISSING_UV_SEAM_EDGES`,
`INTRODUCED_DEGENERACY`, `COLLAPSED_PROTECTED_EDGES` and
`INTRODUCED_UV_DEGENERACY` are 0 at every cell (every benign candidate kept
every seam, introduced no degenerate triangle and collapsed no protected edge;
a zero limit is therefore evidence-backed, not assumed).
`NORMAL_QUANTIZATION_DEVIATION` (radians): STATIC_PROP 0.0025 / 0.0025 / 0.01
(CLOSE, MID), 0.0025 / 0.01 / 0.02 (DISTANT); ENVIRONMENT_MODULE 0.0025 / 0.005
/ 0.01 (CLOSE, MID), 0.005 / 0.01 / 0.02 (DISTANT) over the precision levels
HIGH / MEDIUM / COARSE.

### 4.5 Thin-part policy and preservation intent

Thin-part policy: `thinRegionMaxDistancePixels = 2`, `minimumLostThinPixelsToFlag
= 1` (`CALIBRATED`). Among the policies that flag every thin-fixture row that
objectively loses silhouette area (9 of 9 signal rows), distance 2 / minimum
lost 1 has the lowest benign-noise maximum (1566 components; distance 1 / 1 has
2003; distances 3 and 4 tie at 1566 and lose the tie-break to the smaller
distance); policies with a larger minimum lost pixel count miss real loss (8 of
9 or 5 of 9) and are ineligible. Preservation intent: `I0-baseline` (mode
`BASELINE`, primitive-border protection off, UV-seam protection on, no fallback)
is kept (`UNCHANGED_FROM_EXISTING_WITH_EVIDENCE`). The rule selects the lowest
geometric-mean oracle-deviation ratio among intents that reach the target at
least as often as the baseline (0.898 of 59 paired rows) and do not worsen the
worst case beyond the tie tolerance; none qualified: I2 is identical to the
baseline, I5 reaches the same rate with a higher mean ratio (1.020), and I1
(mean 0.933), I3 and I4 reach the target less often (0.881, 0.881, 0.864) with
worst-case ratios of 7.69, 1.80 and over 6000.

### 4.6 Precision (position step as a fraction of the bounds diagonal; NORMAL octahedral levels; TEXCOORD step)

`precision.POSITION` (`(NONE)` = no grid value satisfies the anchor, so the
catalog states NONE rather than a step):

| role / relevance | HIGH | MEDIUM | COARSE |
| --- | --- | --- | --- |
| STATIC_PROP (all relevances, UNSPECIFIED included) | NONE | NONE | NONE |
| ENVIRONMENT_MODULE / CLOSE_VIEW and MID_VIEW | 0.0001220703125 (2^-13) | 0.000244140625 (2^-12) | 0.000244140625 |
| ENVIRONMENT_MODULE / DISTANT | 0.000244140625 | 0.000244140625 | 0.000244140625 |
| ENVIRONMENT_MODULE / UNSPECIFIED | 0.0001220703125^ | 0.000244140625^ | 0.000244140625^ |
| UNSPECIFIED role (all relevances) | NONE^ | NONE^ | NONE^ |

`precision.NORMAL`:

| role / relevance | HIGH | MEDIUM | COARSE |
| --- | --- | --- | --- |
| STATIC_PROP / CLOSE_VIEW | 1024 | 1024 | 256 |
| STATIC_PROP / MID_VIEW | 1024 | 1024 | 256 |
| STATIC_PROP / DISTANT | 1024 | 256 | 128 |
| STATIC_PROP / UNSPECIFIED | 1024^ | 1024^ | 256^ |
| ENVIRONMENT_MODULE / CLOSE_VIEW | 1024 | 512 | 256 |
| ENVIRONMENT_MODULE / MID_VIEW | 1024 | 512 | 256 |
| ENVIRONMENT_MODULE / DISTANT | 512 | 256 | 128 |
| ENVIRONMENT_MODULE / UNSPECIFIED | 1024^ | 512^ | 256^ |
| UNSPECIFIED / CLOSE_VIEW, MID_VIEW | 1024^ | 1024^ | 256^ |
| UNSPECIFIED / DISTANT | 1024^ | 256^ | 128^ |
| UNSPECIFIED / UNSPECIFIED | 1024^ | 1024^ | 256^ |

`precision.TEXCOORD` (step in UV units, set 0 only): STATIC_PROP (all
relevances, all levels) 0.000244140625 (2^-12); ENVIRONMENT_MODULE (all
relevances, all levels) 0.0009765625 (2^-10); `UNSPECIFIED` role takes the
finer STATIC_PROP value 0.000244140625^.

## 5. Raster evidence

The raster edge is selected per relevance from the stable-suffix rule: the
smallest candidate from which every larger candidate also converges, where
convergence is the 0.9-quantile relative error of the production silhouette
measures against the 384 reference (59 paired fixture / retention rows) within
the relevance's epsilon.

| raster edge | 32 | 48 | 64 | 96 | 128 | 192 | 256 |
| --- | --- | --- | --- | --- | --- | --- | --- |
| convergence metric (0.9-quantile relative error) | 2.481 | 0.591 | 0.413 | 0.590 | 0.219 | 0.160 | 0.201 |

- DISTANT (epsilon 0.4): 128, 192 and 256 converge and 96 does not, so 128 is
  selected (`CALIBRATED`).
- MID_VIEW (epsilon 0.2): 192 converges (0.160) but 128 (0.219) and 256 (0.201)
  do not, so no candidate has a converging suffix; the largest tested candidate
  256 is carried as `INSUFFICIENT_EVIDENCE` (`RASTER_NOT_CONVERGED`).
- CLOSE_VIEW (epsilon 0.1): no candidate converges; 256 is carried as
  `INSUFFICIENT_EVIDENCE`.

The metric is not monotone in the edge (192 is closer to the reference than 256),
so a larger raster is not automatically a better one on this corpus. The
`UNSPECIFIED` relevance takes the rig rule (the maximum of the explicit
rasters, 256). The execution limits derived from the raster (maximum edge 256,
maximum total pixels 655,360 = ten reference views of 256 x 256) inherit the
`INSUFFICIENT_EVIDENCE` status. This is an open measurement limit, not a
converged calibration, and a larger raster than 384 was not tested.

## 6. Gate evidence

### 6.1 Damaging and out-of-tolerance controls

126 control candidates were measured: every usable fixture at the two declared
damaging retention requests (0.05 and 0.025) for each measured relevance of its
role. A control is classified by its oracle deviation against the Aggressive-tier
tolerance at the row's raster: DAMAGING above four times the tolerance,
OUT_OF_TOLERANCE above one times, WITHIN_TOLERANCE otherwise, UNCLASSIFIED when no
oracle deviation exists. Its gate verdict is evaluated against the
Aggressive-tier (loosest) FINAL limits (after closure and borrowing) and,
alongside, against the raw per-cell selection:

| oracle class | gate verdict under the final limits | rows |
| --- | --- | --- |
| DAMAGING | FIRES | 18 |
| OUT_OF_TOLERANCE | FIRES | 28 |
| WITHIN_TOLERANCE | PASSES_ALL_GATES | 52 |
| WITHIN_TOLERANCE | FIRES | 16 |
| UNCLASSIFIED | PASSES_ALL_GATES / NOT_EVALUATED | 6 / 6 |

Every damaging and every out-of-tolerance control fires at least one gate; no
damaging control passes (no `POTENTIAL_GATE_GAP`). Sixteen within-tolerance
controls fire a gate anyway (conservative false alarms), and five
within-tolerance rows that fire under the raw per-cell selection pass under the
final limits because of monotonicity closure and borrowing; no damaging or
out-of-tolerance verdict changed. `NOT_EVALUATED` rows are candidates for which
no gate kind had both a measure and a limit; they are not counted as passes.

### 6.2 Thin-part evidence

The selected thin-part policy still flags up to 1566 components on benign
candidates (`THIN_POLICY_NOISE_NONZERO`), so the thin-component limits are
calibrated from that noise (256 to 2048). Every one of the 36 calibrated limits
is at or above the smallest thin-part signal (59 components, measured on the
wire loop, the blade and the fence): the thin-component gate is NOT the gate
that stops that loss at those cells (`THIN_GATE_NOT_SEPARATING`); the silhouette
gates are, and the controls above show they fire. The thin-component limit is a
review-class noise ceiling, not a thin-feature guarantee.

### 6.3 Orientation-flip and sliver / epsilon evidence (evidence-only, not a gate)

C carried forward that orientation-flip and sliver findings are evidence-only and
that the exact-degeneracy epsilon `1e-12` may miss near-zero needle triangles.
D neither changed the epsilon nor added a sliver gate; it recorded the
correlation between the existing gate result and that evidence for the 126
controls:

| evidence | damaging (18) | out of tolerance (28) | within tolerance (68) |
| --- | --- | --- | --- |
| triangles below the production epsilon | 0 | 0 | 0 |
| near-sliver triangles present | 5 | 3 | 40 |
| flipped-orientation area present | 6 | 5 | 4 |

No measured candidate had a triangle below the production epsilon, so the
epsilon blind spot was not exercised by any control. Near-slivers are common in
within-tolerance candidates (40 of 68) and so do not discriminate damage; every
flipped-orientation row fires a gate. No candidate is damaging while passing
every gate and carrying flipped or sliver evidence, so no `POTENTIAL_GATE_GAP`
exists on this corpus. The absence of a gap here is a statement about these
fixtures, not a proof that the epsilon cannot miss a needle triangle elsewhere.

### 6.4 Applicability notes

- UV-less geometry fails closed under the RSP-6G-C full-coverage policy
  (`PRESERVATION_INPUT_UNAVAILABLE`: the UV-seam evidence is required). D did not
  invent UVs, did not disable UV preservation and did not reinterpret "no UV"
  as "zero lost seams". Every calibration fixture carries POSITION, NORMAL and
  TEXCOORD_0 so that every gate kind can be required (the corpus torus has no
  TEXCOORD_0 and is replaced by a derived UV-bearing torus). UV-less sources are
  an applicability limitation carried forward, not a calibrated case.
- Only `L1-two-primitive-border-3k` carries a proven material boundary, so the
  material-boundary limit is measured for `STATIC_PROP` only; every
  environment and `UNSPECIFIED`-role cell borrows that value at
  `INSUFFICIENT_EVIDENCE` rather than carrying an invented one.
- The unwelded flat-shaded sphere is unreducible without a weld (out of scope)
  and serves as applicability evidence only (PA-1). The two low-poly fixtures
  (64 and 12 triangles) are review-class: a fraction table is not meaningful
  there, and the catalog makes no claim for assets that small.

## 7. Precision evidence

Precision cells are selected per role, relevance and precision level from the
position displacement (fraction of the bounds diagonal and pixels at the
relevance raster), the NORMAL angular deviation and the UV displacement, against
the precision tolerance anchors (0.25, 0.5 and 1 pixel for HIGH, MEDIUM,
COARSE).

- `STATIC_PROP` position: at every tested step at least one of the 15 applicable
  fixtures still exceeds the anchor (one still does at the finest step, 2^-14 of
  the diagonal), so no grid value satisfies the full-coverage rule at any
  relevance or level (nine `PRECISION_NONE_FOR_CELL` findings). The catalog
  therefore states NONE for position on `STATIC_PROP` and on the `UNSPECIFIED`
  role (NONE is the most conservative state) and carries no step: the finest
  grid step is not a measured "safe" value for `STATIC_PROP`.
- `ENVIRONMENT_MODULE` position steps are 2^-13 (HIGH, close and mid) and 2^-12
  elsewhere; the larger environment extents tolerate a coarser fraction.
- NORMAL levels reach 128 (DISTANT COARSE) to 1024 (HIGH); the NORMAL
  quantization deviation limits (0.0025 to 0.02 rad) follow from them.
- TEXCOORD steps are 2^-12 for `STATIC_PROP` and 2^-10 for
  `ENVIRONMENT_MODULE` at every level; the introduced-UV-degeneracy limit is 0.

No precision value is a profile (High / Medium / Coarse are semantic levels
only), and the explicit-NONE cells are the honest result where no value satisfies
the anchor.

### 7.1 Mesh-local position precision under scaled or instanced use (CORR1 scale probe)

Every position step above was calibrated with the mesh at its IDENTITY scale.
The quantizer is mesh-local (an isotropic step, a fraction of the mesh-local
bounds diagonal, snapped about the mesh's own minimum corner), so the candidate
bytes are the same whatever the mesh is later instanced at, while the WORLD-space
effect of the step is the step times the instance scale. The evidence block
`scaleRiskCalibration` (probe `rsp6gd.scaleProbe.v1`, TEST_ONLY, declared before
it ran, pure, never read from or written to the stage cache) measures that with
the real quantizer: 8 declared cases x 3 step fractions of the D position grid
(2^-4, 2^-6, 2^-8 of the diagonal) = 24 rows, over three meshes: a welded UV
sphere (178 vertices, 352 triangles, diagonal 3.4641), the instanced-scaled-nodes
corpus fixture (same sphere, two nodes) and the non-uniform-scale torus fixture
(1152 vertices, 2304 triangles, diagonal 3.7256).

World displacement relative to the identity context (maximum over the vertices of
`|S (q - p)|` against the local `|q - p|`; "predicted" is the evidence builder's
largest axis scale):

| case (instance scales) | 2^-4 | 2^-6 | 2^-8 | predicted | scale evidence status |
| --- | --- | --- | --- | --- | --- |
| `IDENTITY` (1,1,1) | 1 | 1 | 1 | 1 | `SCALE_MEASURED_UNIT`, no diagnostic |
| `UNIFORM_ENLARGEMENT_X8` (8,8,8) | 8 | 8 | 8 | 8 | `NON_UNIT_SCALE_MEASURED`, review |
| `UNIFORM_REDUCTION_X0_125` (0.125 x3) | 0.125 | 0.125 | 0.125 | 0.125 | `NON_UNIT_SCALE_MEASURED`, review |
| `NON_UNIFORM_1_4_0_25` | 2.229 | 2.431 | 2.564 | 4 | `NON_UNIT_SCALE_MEASURED`, review (anisotropic: world step differs 16x between its extreme axes) |
| `SAME_MESH_MULTI_CONTEXT` (one candidate under identity, x8, (1,4,0.25)) | 1 / 8 / 2.229 | 1 / 8 / 2.431 | 1 / 8 / 2.564 | 8 | `MULTIPLE_SCALE_CONTEXTS_MEASURED`, 3 distinct contexts, review |
| `SCALE_NOT_SUPPLIED` | not measured | not measured | not measured | n/a | `SCALE_NOT_MEASURED`, review (no world displacement is invented) |
| `CORPUS_INSTANCED_SCALED_NODES` (1,1,1) and (2,0.5,3) | 1 / 2.259 | 1 / 2.132 | 1 / 2.015 | 3 | `MULTIPLE_SCALE_CONTEXTS_MEASURED`, review |
| `CORPUS_NON_UNIFORM_SCALE_TORUS` (1,12,0.08) | 7.020 | 7.151 | 6.826 | 12 | `NON_UNIT_SCALE_MEASURED`, review (anisotropic) |

Local figures (identical under every scale of a mesh): sphere step 0.2165 /
0.05413 / 0.01353 with local maximum displacement 0.1716 / 0.04366 / 0.01043;
torus step 0.2328 / 0.05821 / 0.01455 with local maximum displacement 0.1866 /
0.04809 / 0.01217. The non-uniform amplification is below the largest axis scale
because the local displacement is not aligned with the strongest axis.

Integrity (exact zero-area triangles and collapsed edges the quantization
introduces), measured for the scaled source / candidate pair and compared with
the local measurement, matched in every row: the pure axis scales do not change
which exact degeneracies the quantization introduces (for example the sphere
introduces 41 zero-area triangles and 16 collapsed edges at 2^-4 and none at 2^-6
or 2^-8; the torus introduces 1694 / 1297 at 2^-4, 4 / 2 at 2^-6 and none at
2^-8, under every scale). Probe invariants, all `true`:
`candidateBytesIdenticalAcrossScaleContexts`, `sourceBuffersUnchanged`,
`repeatable`, `measuredDisplacementWithinBound` (the half-step bound, with a
Float32 rounding allowance), `measuredAmplificationWithinPrediction`,
`unitScaleIsBenign`, `everyNonUnitScaleReportsReview`,
`unsuppliedScaleIsNotMeasured`.

Findings recorded in the evidence: `SCALED_INSTANCE_FINDING` (the measured
table above), `SCALE_RISK_NOT_CALIBRATED` (every step was calibrated in the
identity context only; every non-unit, non-uniform, multiple-context or
unmeasured scale carries `MESH_LOCAL_PRECISION_SCALE_REVIEW_REQUIRED` and no
policy changes) and `SCALE_SILHOUETTE_NOT_MEASURED` (the Reference View Rig
measures the prepared mesh-local silhouette, so the silhouette of a scaled
instance is not measured). Limits: pure axis scales only (a rotated non-uniform
transform is not probed); the numbers are declared probe values, not calibrated
product numbers, and the probe never reads the catalog; and nothing here claims
the scale problem is solved aesthetically. The risk is carried forward to
RSP-6G-E / RSP-6G-F as evidence (architecture document, section 15).

### 7.2 Information-budget evidence coverage (CORR1)

The evidence block `informationBudgetEvidenceCoverage` drives the REAL
information-budget builder over a declared matrix of channel states (3
availabilities of the silhouette channel x 3 of the material-complexity channel
x 5 scale scenarios: unit scale measured, non-unit scale measured, scale
partially measured, scale not supplied, no position quantization) = 45 rows
resolved for the first role whose medium precision quantizes position
(`ENVIRONMENT_MODULE`; `STATIC_PROP` position is NONE, section 7). Every row
matches its oracle (0 mismatches); the pre-CORR1 fields of the record depend on
the resolution only, never on the channels; a `NOT_MEASURED` or `NOT_APPLICABLE`
channel carries no numbers; and the record contains no ranking, score,
recommendation or disposition key. What the D pipeline itself holds: silhouette
evidence for 21 / 21 fixtures, material-boundary evidence for 1 / 21 fixtures,
and NO material-complexity evidence (the pipeline measures preservation gates,
not material counts, so that channel is `NOT_MEASURED_BY_THE_D_CORPUS_PIPELINE`
unless a caller supplies it). Finding `INFORMATION_BUDGET_EVIDENCE_COVERAGE`.

## 8. Monotonicity and distinguishability

### 8.1 Monotonicity

588 of 588 checks hold (14 grid families x 42: per family, 24 adjacent tier or
precision-level pairs inside the 12 role / relevance rows plus 18 adjacent
relevance pairs inside the 9 role / tier columns), 0 violations, after
four closures were applied and recorded (`MONOTONICITY_CLOSURE_APPLIED`), all in
`THIN_REGION_COMPONENTS` at DISTANT: STATIC_PROP Conservative 32 to 256 and
Aggressive 512 to 2048, ENVIRONMENT_MODULE Balanced 512 to 2048 and Aggressive
1024 to 2048. There are two closure modes: for retention, `targetError` and
precision the closure only raises the more-conservative neighbour and never
loosens anything; for gate limits (whose calibration guarantee is "never flag a
benign candidate") it loosens the less-conservative neighbour up to the
more-conservative neighbour's value. All four closures are of the second kind:
each raised a DISTANT thin-component limit to the CLOSE-view neighbour's value
(32 to 256 for example), so the table is monotone and still covers the benign
noise measured there. The pre-closure selection is kept in each entry.

### 8.2 Tier and precision distinguishability

An adjacent tier (or precision) pair is DISTINGUISHABLE for a role and relevance
when at least half of its applicable fixtures show a relative separation of at
least 0.1 in candidate output deviation (identical-output rows are counted as
identical, not as separated). Inputs: 102 table rows measured through two code
paths that were cross-checked (72 comparisons, 72 equal outputs, 0 mismatches).
Rows are per held-fixed value (four precision levels for a tier pair, three
tiers for a precision pair). Findings are recorded, never "fixed": no
differentiation was manufactured.

Tier pairs:

| role | relevance | Conservative vs Balanced | Balanced vs Aggressive |
| --- | --- | --- | --- |
| STATIC_PROP | CLOSE_VIEW | INDISTINGUISHABLE (identical output, 4 of 4 precision levels) | DISTINGUISHABLE (4 of 4) |
| STATIC_PROP | MID_VIEW | INDISTINGUISHABLE (4 of 4) | DISTINGUISHABLE (4 of 4) |
| STATIC_PROP | DISTANT | DISTINGUISHABLE (4 of 4) | DISTINGUISHABLE (4 of 4) |
| ENVIRONMENT_MODULE | CLOSE_VIEW | INDISTINGUISHABLE (3 of 4; DISTINGUISHABLE at PRECISION_NONE only) | INDISTINGUISHABLE (4 of 4) |
| ENVIRONMENT_MODULE | MID_VIEW | INDISTINGUISHABLE (3 of 4; DISTINGUISHABLE at PRECISION_NONE only) | INDISTINGUISHABLE (4 of 4) |
| ENVIRONMENT_MODULE | DISTANT | INDISTINGUISHABLE (4 of 4) | INDISTINGUISHABLE (3 of 4; DISTINGUISHABLE at PRECISION_NONE only) |

Precision pairs (rows per held tier, 3 of 3 unless noted):

| role | relevance | NONE vs HIGH | HIGH vs MEDIUM | MEDIUM vs COARSE |
| --- | --- | --- | --- | --- |
| STATIC_PROP | CLOSE_VIEW, MID_VIEW, DISTANT | INDISTINGUISHABLE | INDISTINGUISHABLE | INDISTINGUISHABLE |
| ENVIRONMENT_MODULE | CLOSE_VIEW | DISTINGUISHABLE | DISTINGUISHABLE | INDISTINGUISHABLE |
| ENVIRONMENT_MODULE | MID_VIEW | DISTINGUISHABLE | DISTINGUISHABLE | INDISTINGUISHABLE |
| ENVIRONMENT_MODULE | DISTANT | DISTINGUISHABLE | INDISTINGUISHABLE | INDISTINGUISHABLE |

Reading: for `STATIC_PROP`, the Conservative and Balanced retentions are equal
at CLOSE_VIEW and MID_VIEW (0.85 / 0.85), so those tiers produce identical
output there, and no adjacent precision levels are distinguishable on the
measured fixtures (position is NONE and NORMAL / TEXCOORD differences stay below
the declared separation). For `ENVIRONMENT_MODULE`, adjacent tiers are mostly
indistinguishable once a precision level is applied, and MEDIUM versus COARSE is
never distinguishable. Where a pair is indistinguishable the catalog still
carries the (equal or monotone) values; whether to expose indistinguishable
levels to a creator is a later product decision, not made here.

## 9. Execution budgets and budget independence

D-owned execution values (`DEFAULT_PREVIEW_RESOURCE_BUDGET` and the desktop
preview policy are untouched):

| parameter | emitted | status |
| --- | --- | --- |
| deep-analysis triangles per primitive | 200,000 (product value was 500,000) | CALIBRATED (`DEEP_BUDGET_LOWERED`: the 501,000-triangle probe completed OK, but its slowest candidate job took 31.5 s, about half of the 60 s product candidate timeout, so the declared x4 timeout headroom (15 s) was not met; the 200,344-triangle rung's slowest candidate job took 13.3 s and met it) |
| deep-analysis cumulative triangles per source | 2,000,000 | UNCHANGED_FROM_EXISTING_WITH_EVIDENCE |
| job timeout: inspection / preparation / candidate | 60,000 / 30,000 / 60,000 ms | UNCHANGED_FROM_EXISTING_WITH_EVIDENCE |
| preservation raster: maximum reference views | 10 | UNCHANGED_FROM_EXISTING_WITH_EVIDENCE |
| preservation raster: maximum edge / total pixels | 256 / 655,360 | INSUFFICIENT_EVIDENCE (section 5) |
| budget profile: count factor / attribute scalars per vertex | 4 / 16 | UNCHANGED_FROM_EXISTING_WITH_EVIDENCE |
| gate policy: `onViolation` / `incompleteEvidenceAction` | `REVIEW_REQUIRED` / `REVIEW_REQUIRED` | declared, not calibrated (review-class, fail-closed) |

The only code change driven by this table is the per-primitive deep-analysis
budget in `packages/intake/src/gltf-transform-job.ts` (500,000 to 200,000).

Budget-independence proof (verdict **INDEPENDENT**, 18 tiers compared, 0
mismatched, 0 one-sided; catalog numbers digest
`fb4cf9c7a693028952eb892a9ba1cbbd2964f5d5b50dfb2bcec188e45d2cfa10`):

| profile | count factor | timeout ms / job | reference views | raster edge | total raster px | deep-analysis multiplier |
| --- | --- | --- | --- | --- | --- | --- |
| A | 4 | 120000 | 16 | 384 | 2,359,296 | 1 |
| B | 64 | 240000 | 32 | 1024 | 33,554,432 | 4 |

| case | fixture | role / relevance / precision | tiers compared | verdict |
| --- | --- | --- | --- | --- |
| BI-1 | L1-sphere-uv-seam-5k | STATIC_PROP / MID_VIEW / PRECISION_HIGH | 3 | INDEPENDENT |
| BI-2 | L1-sphere-uv-seam-5k | STATIC_PROP / DISTANT / PRECISION_COARSE | 3 | INDEPENDENT |
| BI-3 | L1-normalmap-welded-sphere-5k | STATIC_PROP / CLOSE_VIEW / PRECISION_MEDIUM | 3 | INDEPENDENT |
| BI-4 | L1-room-module-4k | ENVIRONMENT_MODULE / DISTANT / PRECISION_COARSE | 3 | INDEPENDENT |
| BI-5 | L1-sphere-welded-1k | UNSPECIFIED / UNSPECIFIED / PRECISION_NONE | 3 | INDEPENDENT |
| BI-6 | L0-normalmap-no-tangents-sphere | STATIC_PROP / MID_VIEW / PRECISION_MEDIUM | 3 | INDEPENDENT |

For every compared tier: `RecipeHash`, `LogicalOutputIdentity`, topology and
precision logical output identities, indices / positions / tangents digests,
`dataSha256` and `outputSha256` were equal between budget A and the much larger
budget B. A budget change therefore does not change what a finished job
produces; it only decides whether the job finishes.

## 10. Heavy-source ladder

Host: Node v24.21.0, Windows 10 x64, Intel Core i5-10200H (8 logical cores),
7.79 GiB RAM, isolated sequential execution (one child process per rung, 4096 MB
old-space, rig raster 256, per-job timeout 1,500,000 ms, deep-analysis budgets
500,000 per primitive and 2,000,000 per source at measurement time). Sources are
synthetic welded UV spheres (the source-total progression repeats one mesh, so
source bytes barely grow with primitive count); each rung runs the inspection,
the exact preparation with DF-1 resolution and a three-tier ladder carrying
every operation kind. Figures describe this host class and this content shape;
they are not a universal polygon limit.

Per-primitive progression (one primitive):

| rung | triangles | status | evidence | source bytes | peak RSS | wall |
| --- | --- | --- | --- | --- | --- | --- |
| P1-20000 | 20,200 | OK | FULL | 566,699 | 276 MB | 17 s |
| P1-50000 | 50,244 | OK | FULL | 1,407,933 | 244 MB | 18 s |
| P1-100000 | 100,800 | OK | FULL | 2,823,507 | 363 MB | 25 s |
| P1-200000 | 200,344 | OK | FULL | 5,610,745 | 510 MB | 40 s |
| P1-500000 | 501,000 | REFUSED_RESOURCE_LIMIT | n/a | 14,029,116 | n/a | 1 s |
| P1-1,000,000 to P1-30,000,000 | not executed | NOT_EXECUTED_AFTER_FIRST_NON_OK | | | | |

Source-total progression (primitives of 100,800 triangles):

| rung | primitives | total triangles | status | evidence | peak RSS | wall |
| --- | --- | --- | --- | --- | --- | --- |
| P2-5x100000 | 5 | 504,000 | OK | FULL | 350 MB | 29 s |
| P2-10x100000 | 10 | 1,008,000 | OK | FULL | 368 MB | 31 s |
| P2-20x100000 | 20 | 2,016,000 | OK | FULL | 378 MB | 29 s |
| P2-30x100000 | 30 | 3,024,000 | OK | FULL | 399 MB | 29 s |
| P2-100x100000 | 100 | 10,080,000 | OK | REDUCED | 376 MB | 13 s |
| P2-300x100000 | 300 | 30,240,000 | OK | REDUCED | 402 MB | 15 s |

Deep-analysis probes: DP-P1-500000 (one 501,000-triangle primitive under a
raised budget) completed OK with FULL evidence at 701 MB and 85.6 s of whole-rung
wall time (the three-tier ladder took 82.4 s in total); its slowest candidate job
took 31.5 s of the 60 s product candidate timeout, so the declared x4 timeout
headroom (15 s) was NOT met (`timeoutFit.fits = false`). The 200,344-triangle
rung's slowest candidate job took 13.3 s, which meets that headroom.
DP-P2-20x100000 completed OK with FULL evidence (376 MB, 23 s) and met it. The
501,000-triangle primitive is refused by the product's own 500,000 per-primitive
budget (`REFUSED_RESOURCE_LIMIT`).

Admission bounds carried by the catalog, each worded as "measured on this host
up to the named rung under the measurement budget profile with the stated
outcome":

| bound | catalog value | basis |
| --- | --- | --- |
| `maxSourceBytes` | 5,610,745 | source bytes of the largest source that completed OK (P1-200000, any evidence level) |
| `fullEvidenceMaxSourceTriangles` | 3,024,000 | largest source that completed OK with FULL evidence (P2-30x100000) |
| `fullEvidenceMaxPrimitiveTriangles` | 200,000 | observed 200,344 (P1-200000), capped at the per-primitive deep-analysis budget 200,000 (`ADMISSION_BOUND_CAPPED_BY_DEEP_BUDGET`) |
| `reducedEvidenceMaxSourceTriangles` | 30,240,000 | largest source that completed OK at any evidence level (P2-300x100000) |
| `reducedEvidenceMaxPrimitiveTriangles` | 200,000 | same cap as above |

The heavy artifact's logical digest (timings and memory excluded) is
`448fb563ada0c85f60e21b4e515b96683cfccd37d6dbf332a556373d77121195`. Only the
largest executed rung is a measured bound; rungs that were not executed are
unknown, not failed. A real heavy source with distinct primitives will cost
more bytes per triangle than the repeated-mesh rungs, so `maxSourceBytes`
(5,610,745) binds a real source long before the triangle bounds do; no claim is
made for heavier content, other hosts or other budget profiles.

### 10.1 Admission subset semantics (CORR1)

`maxSourceBytes` is a FULL-SOURCE evidence bound, not a universal import ceiling,
and RSP-5 (not D) owns intake and the identity of any subset. The admission
policy therefore checks, in order: an invalid policy, invalid facts, full-source
eligibility (bytes and triangles), the strict-subset continuation, then reject.
A source above the byte bound is never `PROCESS` or `PROCESS_REDUCED_EVIDENCE`,
but it no longer hides a valid continuation. The 30M-triangle heavy ladder was
NOT re-run: the evidence block `heavyAdmissionSubsetSemantics` re-evaluates the
shipped admission mechanics over the accepted bounds (above, unchanged) with
declared counts-only cases; all 8 match their expectation:

| case | facts | outcome | reasons |
| --- | --- | --- | --- |
| A bytes exceeded, a strict subset fits | bytes 5,610,746; primitives [10, 20] | `DEFER_TO_SUBSET` | `SOURCE_BYTES_ABOVE_SAFE_BOUND`, `STRICT_SUBSET_WITHIN_FULL_EVIDENCE_BOUNDS_EXISTS` |
| B bytes exceeded, one primitive | bytes 5,610,746; primitives [10] | `REJECT_WITH_DIAGNOSTIC` | `SOURCE_BYTES_ABOVE_SAFE_BOUND`, `NO_PROCESSABLE_SUBSET` |
| C bytes exceeded, no primitive within the bounds | bytes 5,610,746; primitives [600,000, 800,000] | `REJECT_WITH_DIAGNOSTIC` | `SOURCE_BYTES_ABOVE_SAFE_BOUND`, both primitive bounds, `NO_PROCESSABLE_SUBSET` |
| D aggregate exceeded, every primitive individually safe | bytes 1,000; 152 x 200,000 triangles | `DEFER_TO_SUBSET` | both source-triangle bounds, `STRICT_SUBSET_WITHIN_FULL_EVIDENCE_BOUNDS_EXISTS` |
| E within the full-evidence bounds | bytes 1,000; [1,000, 2,000] | `PROCESS` | `WITHIN_FULL_EVIDENCE_BOUNDS` |
| F within the reduced-evidence bounds | bytes 1,000; 17 x 200,000 | `PROCESS_REDUCED_EVIDENCE` | `SOURCE_TRIANGLES_ABOVE_FULL_EVIDENCE_BOUND` |
| G bytes exactly at the bound | bytes 5,610,745; [10] | `PROCESS` | `WITHIN_FULL_EVIDENCE_BOUNDS` |
| H one primitive above every bound | bytes 1,000; [600,000] | `REJECT_WITH_DIAGNOSTIC` | both primitive bounds, `NO_PROCESSABLE_SUBSET` |

The semantics recorded in the block: the byte bound is a full-source evidence
bound; subset identity belongs to RSP-5; `DEFER_TO_SUBSET` is a continuation
decision, not a safety claim; D selects, creates and runs no subset and retries
nothing; byte size does not always outrank subset availability, and subset
availability never admits the whole source. Finding
`HEAVY_ADMISSION_SUBSET_SEMANTICS`.

## 11. Sensitivity to the declared anchors, and leave-one-fixture-out

The selection-rule parameters in 2.3 are declared, not measured, so the evidence
shows how far the selected values move when they change. The pure selection
chain is re-run over the SAME measured rows with each anchor group scaled by x0.5,
x1 and x2 (`TIER_ANCHORS`, `PRECISION_ANCHORS`, `RASTER_EPSILON`). Each group is
tracked over the 147 first-order cells whose selection reads already-measured
rows (3 raster-edge cells, 36 retention cells and 36 cells for each of the
three precision families), 441 swept entries in all (3 groups x 147).

| anchor group | swept entries | entries whose value changes at x0.5 or x2 |
| --- | --- | --- |
| `TIER_ANCHORS` | 147 | 36 |
| `PRECISION_ANCHORS` | 147 | 46 |
| `RASTER_EPSILON` | 147 | 34 |
| total | 441 | 116 |

By family (all three groups together): retention 50 of 108, raster edge 2 of 9,
`precision.POSITION` 9 of 108, `precision.NORMAL` 52 of 108,
`precision.TEXCOORD` 3 of 108. About a quarter of the swept entries move, and
the normal-quantization levels are the most anchor-dependent family (52 of 108
entries).

Not swept, and reported as such rather than hidden: `targetError` (its rows are
planned from the nominal retention selection), the gate limits (their rows are
planned from the nominal retention and `targetError` selections) and the
thin-part policy (planned from the nominal rasters). A different anchor would
need those rows re-measured, not re-selected.

Leave-one-fixture-out re-runs the retention selection with each of the 21
fixtures removed in turn. 19 of 21 fixtures change no retention cell. Two do:

| removed fixture | retention cells changed | direction of the change |
| --- | --- | --- |
| `L1-sphere-welded-1k` | 18 (9 `STATIC_PROP` plus the 9 corresponding `UNSPECIFIED`-role cells) | to a LESS conservative value, for example Balanced `CLOSE_VIEW` 0.85 to 0.3 and Aggressive `DISTANT` 0.2 to 0.1 |
| `DERIVED-dome-shell-3k` | 12 (all 12 `ENVIRONMENT_MODULE` retention cells) | to a MORE conservative value, for example Aggressive `CLOSE_VIEW` 0.1 to 0.4 and Conservative `DISTANT` 0.15 to 0.4 |

So the `STATIC_PROP` retention table is bound by one fixture, `L1-sphere-welded-1k`
(the coarsest welded mesh in the corpus): without it the nine affected
`STATIC_PROP` cells (and the `UNSPECIFIED`-role cells derived from them) would
carry retention fractions about 2 to 3 times lower (0.85 to 0.3, 0.4 to 0.2,
0.2 to 0.1). The `STATIC_PROP` tier values therefore rest on a single binding
fixture (see 13). Every `ENVIRONMENT_MODULE` retention cell moves to a higher
retention when the dome shell is removed, so the environment table depends on the
two derived curved fixtures together.

Neither effect is a stop condition, and they run in opposite directions: removing
the 1k sphere relaxes the `STATIC_PROP` cells (the expected behaviour of a
worst-case-over-fixtures rule), while removing the dome shell tightens the
environment cells. The leave-one-out table records values, not statuses, so this
document does not assert why the environment cells tighten; a reviewer who needs
the mechanism should re-run the retention selection without the dome shell and
read the per-cell statuses. Both are recorded so the table is not read as a
smooth fit.

## 12. Validation record

Everything below was run on the working tree of this slice (HEAD = origin/main =
`636c6383699a90dfdb19dd85f379b85eef1e2ca4`; nothing staged, committed or pushed) on
the host named in section 1. The raw logs are in the review bundle under
`validation/`, `evidence/`, `git_state/`.

### 12.1 Run-twice determinism

| item | result |
| --- | --- |
| `D_LOGICAL_DIGEST` | `033fecd43e917b127e86cf68b5cbf822d3c8f3206b7ef3ae10b40661c40486cb` |
| `D_RUN_TWICE` | `EQUAL` (cold: an empty stage cache for pass 1, no cache at all for pass 2; both digests `033fecd4...`) |
| `CATALOG_VALUES_RUN_TWICE` | `EQUAL` (all 531 parameter values, statuses and derivations identical) |
| catalog validation (`--validate-catalog`) | `VALID`, 0 problems; the shipped catalog's `evidenceDigest` equals the evidence digest; 531 of 531 entries present, no duplicates; the budget-independence numbers digest `fb4cf9c7...` matches |
| budget independence | `INDEPENDENT` (18 compared tiers, 0 mismatched, 0 one-sided) |

An earlier run-twice attempt printed `DIFFERENT` (`41e12b4b...` against
`033fecd4...`). It is recorded here rather than discarded, because the cause is
a property of the tooling and not of the catalog:

- Pass 1 of that attempt reused a stage cache directory that had been written
  by an earlier version of the measurement code. The stage cache is keyed on the
  INPUT digest of a stage, not on the measurement code, so the stale rows were
  reused silently. The earlier code did not yet attach the `sliver` summary to
  the E1, E2 and E2b rows. Pass 2 never reads a cache, so it exposed the
  difference.
- The two caches were compared stage by stage: in all eight stages every row is
  identical outside the `sliver` summary (0 differing rows), the catalog
  parameters are identical (531 of 531), and only the stage digests of E1, E2 and
  E2b differ. The evidence digest changed because those three stage digests did.
- The adopted evidence is the fully cold run (fresh cache, then run-twice
  `EQUAL`); three independent cold runs agree on `033fecd4...`. The catalog module
  was regenerated from it: only the evidence-digest field and its header comment
  changed; all 531 entries are byte-identical.
- Two tooling corrections followed. `d-stage-store.ts` now states in its header
  that a cache is valid only for the code that wrote it. The mismatch diagnostic
  named `logicalDigest` every time (evidence blocks are compared in sorted key
  order, and the digest block sorts first), so it never said where a difference
  was; it now reports `differingBlocks` (excluding the digest itself) and
  `differingStages`, with tests (CLI7, CLI7b).

### 12.2 Historical compatibility (live re-runs after the last change to any non-test code)

The four runs were made after the last change to any non-test source file. Files
edited afterwards are test files (CAT12, the `cli.test.ts` guard) and documents;
the mutation runs rewrote five source files with byte-identical content (SHA-256
equal before and after, 12.4), which cannot change a digest.

| mode | evaluator-v3 digest | result |
| --- | --- | --- |
| A standard | `e224a75bb71897fdcacb5f10caca4e159e53b89515608e9c1fca573719683816` | unchanged |
| B completeness | `5daff1e9b531730bcdd17adf3eef3aa9fc761a80632f4c93218d35ac3d0de502` | unchanged |
| C smoke | `e57859a7316cfa585d029d495aa63dd4a397252d8e996fa5102bba38401366aa` | unchanged |
| C standard | `3c45c1923484a50c72c4d472f46c2621712197ddc62eb2ce5b03d933cba97ea8` | unchanged |

The v2-pinned A and B digests (`aff97c42...`, `2ab5e62f...`) are pinned in the
existing harness tests, which pass.

### 12.3 Tests

| set | tests | pass | fail |
| --- | --- | --- | --- |
| `packages/geometry` (includes the catalog tests CAT1 to CAT12 and the resolver tests) | 464 | 464 | 0 |
| `packages/intake` (includes admission, recipe-builder and catalog-integration tests) | 883 | 883 | 0 |
| `tools/geometry-calibration` | 375 | 375 (after the fix below) | 0 |
| governance (canonical test wiring) | 87 | 87 | 0 |
| root `pnpm test` (the whole canonical set) | 2401 | 2401 | 0 |

The root baseline before this slice was 2127 tests; the canonical wiring test
requires every new test file to be in the root script. The first narrow run of
`tools/geometry-calibration` had one failure, and it was this slice's own doing:
the older guard test in `cli.test.ts` asserts that exactly one package script
passes `--heavy`, and D adds a second, explicit heavy script
(`geometry:calibration:heavy`). The guard was updated to name both heavy scripts,
to require that the D heavy script targets `d-cli.ts --heavy`, that the plain D
script never passes `--heavy`, and that `validate`, `test`, `build`, `typecheck`,
`lint` and `build:packages` call neither calibration command. Its intent
(heavy mode is reachable only through an explicit script) is unchanged.

### 12.4 Mutation checks (each mutation applied alone, then restored byte-exactly and re-run green)

| id | mutation | caught by |
| --- | --- | --- |
| M1 | tier retention ordering inverted (`STATIC_PROP` / `DISTANT`: Conservative and Aggressive swapped) | CAT3, CAT5 to CAT10 |
| M2 | precision ordering inverted (`NORMAL` levels, `STATIC_PROP` / `CLOSE_VIEW`: HIGH and COARSE swapped) | CAT6 |
| M3 | `UNSPECIFIED` made less conservative (retention `UNSPECIFIED` / Balanced / `UNSPECIFIED` 0.85 to 0.3) | CAT3, CAT5, CAT6, CAT8, CAT10 |
| M4 | one calibrated number loses its evidence reference (`retention.STATIC_PROP.Balanced.CLOSE_VIEW`: fixture ids nulled, status still `CALIBRATED`) | CAT12 |
| M5 | the raster budget enters the recipe identity | CB5, CB6, CB17 |
| M5b | the budget comparator ignores a differing `LogicalOutputIdentity` | BC3 |
| M6 | the heavy safe-stop no longer stops at the first non-OK rung | H3 (all five non-OK statuses), H4, H8, H15, H16, H21b, H22 |
| M7 | the resolver reads hidden state (an earlier resolution leaks into a later one) | R13 |

All eight were caught, all eight files were restored to the identical SHA-256
(ten files hashed before and after: identical), and each test file passed again
after the restore. The first mutation pass caught seven of the eight: M4 was not
caught by any test that existed then, because no test required a calibrated
number to carry an evidence reference. CAT12 was added for that (a `MEASURED`
cell must name the fixtures it was measured on; every other cell must name
fixtures, a rule or donor in its limitation, or be a `DIRECT` constant carried
from the existing product under a measurement digest), and the whole set was
re-run; the table above is that second run, the first pass is kept in the bundle.

### 12.5 Full validation

`corepack pnpm run validate` (`NODE_OPTIONS=--max-old-space-size=4096`): frozen
sources, dependency baseline (49 direct, 7 native/WASM), package build,
typecheck, lint with `--max-warnings=0`, the root test set (2401 of 2401), the
tools and desktop main builds and the renderer build all complete; `git diff
--check` is clean; the V10 payload digest
`e31f804a8822245f12f84eb69923f96f37b0556862731ada8dc31e4b7d021036` is verified.
`governance/frozen/**`, `pnpm-lock.yaml`, `AGENTS.md`, `PROJECT-STATE.md`,
`apps/desktop/**`, `packages/preview-babylon/**` and `packages/processing-ir/**`
have no tracked change, and no dependency was added or changed.

### 12.6 CORR1 validation record

Sections 12.1 to 12.5 record the slice as first delivered (before CORR1): the
logical digest `033fecd4...`, 2401 root tests and eight mutation checks M1 to M7 and
M5b belong to that tree and are kept unchanged as history. CORR1 (the narrow
correctness correction of three review blockers: scale-risk evidence, admission
truth, information-budget completeness) changed the tree, so everything that
could be affected was re-run on the corrected tree. HEAD is still the same
`636c6383...`; nothing is staged, committed or pushed.

**Evidence regeneration.**

| item | result |
| --- | --- |
| `OLD_D_LOGICAL_DIGEST` (before CORR1) | `033fecd43e917b127e86cf68b5cbf822d3c8f3206b7ef3ae10b40661c40486cb` |
| `NEW_D_CORR1_LOGICAL_DIGEST` | `03f8958cd290fb6ef4494a64a8e64496d80bbbff7e63c6e3211477edf8fdeb1e` |
| `D_CORR1_RUN_TWICE` | `EQUAL` (pass 1 with a warm stage cache, pass 2 with no cache at all, 6,076 s of stage measurement; both digests `03f8958c...`) |
| `CATALOG_VALUES_RUN_TWICE` | `EQUAL` (all 531 parameter values, statuses and derivations identical; the evidence JSON and the report of the final run-twice are byte-identical to those of the first CORR1 run and to the shipped evidence file) |
| budget independence | `INDEPENDENT` (18 compared tiers, 0 mismatched, 0 one-sided) |
| catalog validation | `VALID`, 0 problems; the catalog `evidenceDigest` equals the evidence digest |

The digest changed because the evidence gained three blocks and five findings
(the scale-risk probe, the admission subset semantics, the information-budget
evidence coverage); that is a new diagnostic, not a new measurement. Compared with
the evidence of the originally reviewed bundle, exactly these top-level members
differ: `scaleRiskCalibration`, `heavyAdmissionSubsetSemantics`,
`informationBudgetEvidenceCoverage`, `findings` and `logicalDigest`. All other
members (`stages` with every stage digest, `parameters`, `families`, `controls`,
`distinguishability`, `sensitivity`, `budgetIndependence`, `execution`, the grids and
fixtures, the protocol and selection-rule versions) are identical. No stage (E1 to
E4b) was re-measured as a new experiment: the stage digests are those of the
accepted evidence, and the second run-twice pass re-derived them from scratch.

**Catalog preservation (all 531 parameters).** Before and after CORR1 the catalog
has 531 entries; the parameter ids, selected values, units, context keys,
calibration statuses (453 `CALIBRATED`, 29 `INSUFFICIENT_EVIDENCE`, 24
`NONE_WITH_EVIDENCE`, 25 `UNCHANGED_FROM_EXISTING_WITH_EVIDENCE`), selected
candidates and tested candidates are equal; the projection digest is
`50686582a9754478ff4542816b207cc0dbe5b7dca2e25bae767bbbb6c1628e50` on both sides and
the number of differences is 0. The shipped catalog module differs from the
pre-CORR1 module in exactly two lines: the generated header comment and
`evidenceDigest`. No accepted number, version marker or heavy bound changed.

**Historical compatibility** (live re-run on the corrected tree, after the last
change to any non-test source file):

| mode | evaluator-v3 digest | result |
| --- | --- | --- |
| A standard | `e224a75bb71897fdcacb5f10caca4e159e53b89515608e9c1fca573719683816` | unchanged |
| B completeness | `5daff1e9b531730bcdd17adf3eef3aa9fc761a80632f4c93218d35ac3d0de502` | unchanged |
| C smoke | `e57859a7316cfa585d029d495aa63dd4a397252d8e996fa5102bba38401366aa` | unchanged |
| C standard | `3c45c1923484a50c72c4d472f46c2621712197ddc62eb2ce5b03d933cba97ea8` | unchanged |

**Focused tests** (each group run in the order of the correction, all green):

| group | tests |
| --- | --- |
| scale-risk unit tests (S1 to S13) | 13 |
| bounded scale measurement (SP1 to SP11) | 11 |
| admission (M1 to M23) | 23 |
| heavy subset semantics, CORR1 evidence, heavy mechanics, runner, child | 56 |
| information budget (R1 to R28, hosted by the resolver test file) | 28 |
| catalog and policy mechanics | 30 |
| RecipeHash and identity (recipe builder, catalog integration CI1 to CI11) | 28 |
| D evidence regeneration, report, CLI, generator, validation, budget, both scope guards | 138 |

The canonical wiring test passes (90 of 90). The first full root run after CORR1
found one failure of this slice's own making: `scope-guard.test.ts` scans every
harness file for import-looking text and flagged a regular-expression literal inside
`d-scale-probe.test.ts` (SP11). SP11 now reads the import list line by line; no
behavior changed and no other test was affected. The full root test set then passed
2459 of 2459, which is 58 more than the 2401 of the first delivery.

**Mutation checks (CORR1)**, each applied alone to a single line, run against the
narrow test file that must catch it, restored to the identical SHA-256 and re-run
green. Ten variants of the seven required mutations were applied; all ten were caught.

| id | mutation | caught by |
| --- | --- | --- |
| M-C1 | a non-unit scale context is classified as unit (benign) | S4 to S10 |
| M-C1b | the non-unit review reason is never raised (non-unit scale looks safe) | S4 to S7, S9, S10 |
| M-C2 | a byte exceedance rejects before a valid strict subset is considered | M5, M15 to M17, M20, M22, M23 |
| M-C3 | an aggregate exceedance with individually safe primitives no longer defers to a subset | M4, M11, M15, M18, M20, M22, M23 |
| M-C4 | the silhouette evidence is dropped from the information-budget output | R19, R20, R24, R28 |
| M-C5 | the material-complexity evidence is dropped from the output | R21, R22, R24, R28 |
| M-C6 | an unmeasured silhouette is coerced to a measured zero | R27 |
| M-C6b | an unmeasured thin-part sum (null) is coerced to zero | R27 |
| M-C7 | scale-risk and information-budget vocabulary enter the recipe (RecipeHash input) | CI2, CI10, CI11 |
| M-C7b | the instance scale enters the candidate bytes (output identity would depend on scale) | SP2, SP9 |

The whole in-scope tree hashed identically before and after the ten mutations
(aggregate SHA-256 equal over all in-scope files).

**Full validation.** `corepack pnpm run validate` (`NODE_OPTIONS=--max-old-space-size=4096`)
exited 0: frozen sources, dependency baseline (49 direct, 7 native/WASM), package
build, typecheck, lint with `--max-warnings=0`, the root test set (2459 of 2459, 0
failed, 0 cancelled, 0 skipped), the tools and desktop main builds and the renderer
build all completed. `git diff --check` is clean; the V10 payload digest
`e31f804a8822245f12f84eb69923f96f37b0556862731ada8dc31e4b7d021036` is verified.
The in-scope change set is 74 paths (11 modified, 63 new; 68 before CORR1).
`governance/frozen/**`, `pnpm-lock.yaml`, `AGENTS.md`, `PROJECT-STATE.md`,
`apps/desktop/**`, `packages/preview-babylon/**` and `packages/processing-ir/**`
have no tracked change, and no dependency was added or changed.

## 13. Findings and limitations

The generated report lists 93 findings in this run (88 before CORR1 plus the five
CORR1 findings in the last five rows of the table). By category:

| finding | count | meaning |
| --- | --- | --- |
| `RASTER_NOT_CONVERGED` | 2 | no stable suffix of candidate raster edges converged within the declared epsilon for `CLOSE_VIEW` (0.1) and `MID_VIEW` (0.2); the largest tested candidate (256) is emitted as `INSUFFICIENT_EVIDENCE`, not claimed converged (5) |
| `MONOTONICITY_CLOSURE_APPLIED` | 4 | the four `COVER_BENIGN` raises of `THIN_REGION_COMPONENTS` at `DISTANT` (8.1) |
| `THIN_POLICY_NOISE_NONZERO` | 1 | the selected thin-part policy still flags components on benign candidates (6.2) |
| `THIN_GATE_NOT_SEPARATING` | 1 | the thin-component gate is not the gate that stops thin-feature loss (6.2) |
| `PRECISION_NONE_FOR_CELL` | 9 | `POSITION` quantization is `NONE` for all nine `STATIC_PROP` cells (3 relevances x 3 precision levels): no grid value satisfied the anchor (7) |
| `TIER_INDISTINGUISHABLE` | 29 | tiers whose candidate output is not separated on the measured fixtures (8.2) |
| `PRECISION_TIER_INDISTINGUISHABLE` | 39 | precision levels that are not separated on the measured fixtures (8.2) |
| `DEEP_BUDGET_LOWERED` | 1 | the per-primitive deep-analysis budget 500,000 to 200,000: the existing value was not proven safe (9) |
| `ADMISSION_BOUND_CAPPED_BY_DEEP_BUDGET` | 2 | the observed primitive bound 200,344 capped to the budget 200,000 (10) |
| `SCALED_INSTANCE_FINDING` | 1 | CORR1: the measured effect of the mesh-local position step under scaled and instanced use (7.1) |
| `SCALE_RISK_NOT_CALIBRATED` | 1 | CORR1: every position step was calibrated in the identity scale context only; non-unit, non-uniform, multiple-context and unmeasured scales carry the review diagnostic and change no policy (7.1) |
| `SCALE_SILHOUETTE_NOT_MEASURED` | 1 | CORR1: the silhouette of a scaled instance is not measured (7.1) |
| `HEAVY_ADMISSION_SUBSET_SEMANTICS` | 1 | CORR1: the byte bound is a full-source evidence bound; byte excess with a valid strict subset is `DEFER_TO_SUBSET`; D selects no subset (10.1) |
| `INFORMATION_BUDGET_EVIDENCE_COVERAGE` | 1 | CORR1: the diagnostic-only silhouette / material-complexity / scale-risk channels and what the D pipeline does and does not hold (7.2) |

Limitations, stated once and not softened:

1. **`CALIBRATED_ON_RSP6_GEOMETRY_GOLDEN_SUBSET_V1` is the whole claim.** The
   values are calibrated on 21 fixtures (17 corpus, 4 derived) on one host. No
   claim is made for other assets, other hosts or other budget profiles.
2. **Fourteen of 21 fixtures are `HARNESS_ASSERTED_ELIGIBLE`.** Production
   inspection returns `ELIGIBLE` for 7; the other 14 were forced through the
   harness so that preparation and simplification could be measured. The values
   measured on them are not evidence that production admission accepts such
   assets.
3. **`STATIC_PROP` retention rests on one binding fixture** (11). The
   `ENVIRONMENT_MODULE` table rests on two derived curved fixtures, because every
   corpus environment fixture is flat-faceted and deviates by exactly 0 at every
   retention.
4. **Tiers and precision levels that the evidence cannot tell apart are not
   hidden.** On the measured fixtures, `STATIC_PROP` Conservative and Balanced
   are not separated at `CLOSE_VIEW` and `MID_VIEW`; no `STATIC_PROP` precision
   level pair is separated at any relevance; `ENVIRONMENT_MODULE` tiers are
   mostly indistinguishable once a precision level is applied; and
   `ENVIRONMENT_MODULE` MEDIUM versus COARSE is never separated (8.2). The
   catalog still carries the (equal or monotone) values the selection produced;
   that a creator can see a difference between them is not claimed.
5. **The silhouette XOR-over-union limit at `ENVIRONMENT_MODULE` / `DISTANT` /
   Aggressive is 1.** The benign Aggressive/`DISTANT` candidate of
   `DERIVED-vault-tube-2k` measures above 0.75 at the calibrated 128-pixel
   raster, so the selection reached the top of the declared limit ladder (the
   loosest possible ratio, and the ratio is bounded by 1): the XOR gate cannot
   fire at that cell. The lost-silhouette-ratio gate at the same cell is 0.03,
   and the controls show every damaging and out-of-tolerance candidate fires at
   least one gate (6.1), but the silhouette protection at this one cell rests on
   that other gate and on a 128-pixel raster. The
   `UNSPECIFIED` role at `DISTANT`/Aggressive resolves to 0.04, the most
   conservative explicit counterpart (`STATIC_PROP`). This is recorded as a
   measured but non-discriminating cell, not as a gate gap.
6. **`maxSourceBytes` binds before any triangle bound** for a real source (10).
   The measured ladder used repeated-mesh rungs; a real source of distinct
   primitives costs more bytes per triangle. It is a full-source evidence bound,
   not an import ceiling: a source above it with a valid strict subset is
   `DEFER_TO_SUBSET`, and subset identity belongs to RSP-5 (10.1).
7. **Raster edge does not converge** for `CLOSE_VIEW` and `MID_VIEW` within the
   declared epsilon; the emitted edge is the largest tested candidate (256), no
   candidate above the 384 reference was tested, and a larger raster is not
   claimed to be unnecessary.
8. **UV-less sources are not covered.** They fail closed under the C full-coverage
   policy (6.4); D neither relaxed nor calibrated that case.
9. **The material-boundary limit was measured on one fixture** (6.4). Environment
   and `UNSPECIFIED` cells carry a borrowed value at `INSUFFICIENT_EVIDENCE`.
10. **The orientation/sliver epsilon blind spot was not exercised** by any control
    (6.3); the absence of a gap is a statement about this corpus only.
11. **Heavy-source claims are bounded by the executed rungs.** Rungs that were not
    executed are unknown, not failed. No universal polygon-count support is claimed.
12. **No visual (L2) or owner review has been done.** The deviation measures are
    raster oracles; nothing here says a calibrated candidate looks acceptable.
13. **No candidate disposition, recommendation, ranking or tier selection is made**
    (RSP-6G-E), and no profile mapping or creator-facing default is created.
14. **Not every parameter carries a tested-candidate list.** 484 of the 531
    parameters record the grid values that were tested and rejected (5,993 tested
    values, 5,766 rejected). The other 47 do not, for stated reasons: the 18
    `INTRODUCED_UV_DEGENERACY` zero-limit cells are `CALIBRATED` from a measured
    benign maximum of 0 introduced degenerate triangles over 15 recorded fixtures
    (the value is the observed maximum, not a point on a candidate grid, so there
    is no rejected value to list; the limitation text of each cell records the
    observed maximum); 18 `UNSPECIFIED` gate-limit cells carry no fixture ids of
    their own because they are derived by rule as the componentwise most
    conservative of the measured relevances (so their evidence is the cells they
    are derived from); 4 `preservationIntent` entries are `DIRECT` with 20 recorded
    fixtures; 3 execution entries are `DIRECT` fixed values carried from the existing product (the reference-view count and the two budget-profile constants), not calibrated
    choices, and 1 execution entry is `DIRECT` at `INSUFFICIENT_EVIDENCE` because it
    is the product of raster edges one of which is `INSUFFICIENT_EVIDENCE`; 1 is
    the rig-rule maximum for the unspecified role, also `INSUFFICIENT_EVIDENCE`;
    and 2 `gatePolicy` entries are `DECLARED_NOT_CALIBRATED`. Reading "every
    number has recorded evidence" as "every number has a rejected-grid-value list"
    would be wrong. The catalog test CAT12 holds the actual rule: a `MEASURED` cell must name its fixtures; every other cell must name fixtures, or a rule or donor in its limitation, or be a `DIRECT` existing-product constant under a measurement digest.
15. **Position steps were calibrated in the identity scale context only** (CORR1,
    7.1). The measured world-space effect of a mesh-local step scales with the
    instance scale (x8 gives 8x, x0.125 gives 0.125x, a non-uniform scale is
    anisotropic) while the candidate bytes do not change. The evidence carries
    `MESH_LOCAL_PRECISION_SCALE_REVIEW_REQUIRED` for every non-unit,
    non-uniform, multiple-context or unmeasured scale and changes no policy; the
    silhouette of a scaled instance is not measured; pure axis scales only. No
    claim is made that the scale problem is solved aesthetically; it is carried
    forward to RSP-6G-E / RSP-6G-F.
16. **Material complexity is not measured by the D pipeline** (CORR1, 7.2): the
    information-budget channel for it is `NOT_MEASURED` unless a caller supplies
    it, and a missing channel is never read as zero.
17. **RSP-6G-D is not closed by this document.** Closure requires the independent
    review of the review bundle.
