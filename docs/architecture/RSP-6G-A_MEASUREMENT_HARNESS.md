# RSP-6G-A: Measurement Harness and Geometry Calibration Corpus (L0/L1)

RSP-6G-A is the first slice of RSP-6G. It is **measurement only**. It adds a
deterministic geometry-calibration harness and a small generated corpus that
exercise the *existing* RSP-6A to RSP-6F mechanisms (eligibility, preparation,
the three-slot candidate ladder, position precision, preservation evaluation,
bounded worker jobs) with **test-only parameter grids**, and it records what
those mechanisms actually do. Nothing in production changes.

> THIS IS NOT RSP-19 GOLDEN TRANSLATION CORPUS V1
>
> TEST-ONLY PARAMETER GRID: NOT PRODUCT High/Medium/Coarse OR
> Conservative/Balanced/Aggressive NUMBERS; NO DEFAULT; NO RECOMMENDATION

The governing contract is `RSP-6G_PLANNING_CORR1` (accepted). This document
does not reopen any decision in it. It states what the harness is, how it is
built, what each measurement means, how determinism is kept, and how to run
it. The measured results are in `RSP-6G-A_MEASUREMENT_EVIDENCE.md`.

## 1. Invariants

1. **Production geometry translation behavior is unchanged.** No file under
   `packages/*/src`, `governance/frozen/**`, `third-party/**`,
   `pnpm-lock.yaml`, `AGENTS.md`, `PROJECT-STATE.md` or `apps/desktop/**` is
   touched. The only edits outside `tools/geometry-calibration/` and `docs/`
   are test and script wiring: root `package.json` (`scripts.test`, plus the
   two `geometry:calibrate*` scripts) and the required-file list in
   `tools/governance/verify-canonical-test-wiring.test.ts`. If a measurement
   had needed a production change, the correct action was to stop and report
   a measurement gap. None did.
2. **No new dependency.** The harness uses Node built-ins, the repository's own
   built packages, and the already pinned validator, glTF-Transform core and
   meshoptimizer (versions are read from the committed `package.json` files
   and recorded in every report). `@gltf-transform/functions` is not adopted.
3. **Production is reached only through its built entry points.** One file,
   `built-packages.ts`, re-exports the built `dist` outputs of the packages as
   namespaces (`contracts`, `projectDomain`, `translationCore`,
   `processingIr`, `assetSemantics`, `inspection`, `processingJobs`,
   `geometry`, `intake`, and the operation and adapter modules). Nothing else
   imports a package path. `scope-guard.test.ts` proves this by scanning the
   sources.
4. **Heavy work is opt-in.** The canonical `validate` sequence runs the tests
   only. It never runs `geometry:calibrate`, never passes `--heavy`, and never
   builds an asset larger than the small L1 sizes plus tiny (n = 8 and 12)
   mechanics rungs. The opt-in progression has a hard cap of 200,000
   triangles; 3M, 10M and 30M rungs do not exist in this slice.
5. **Every result is labelled.** Timings are diagnostic. Anything the
   production worker path does not expose is `NOT_MEASURED`. Forced-eligibility
   probes are labelled `HARNESS_ASSERTED_ELIGIBLE`.

## 2. Placement and build order

The harness lives in `tools/geometry-calibration/` (the CORR1 design decision;
the fallback location `packages/intake/src/calibration/` was not needed). The
placement proof was concrete: the tools tree type-checks (`tsc -p
tsconfig.tools.json`), lints, and runs under `node --test`, with the package
`dist` outputs as inputs. `validate` already runs `build:packages` before
`typecheck`, `lint` and `test`, so the built entry points exist when the
harness tests run. The `geometry:calibrate` scripts run `build:packages` first
so a developer never measures stale packages.

## 3. Module map

| Module | Role |
| --- | --- |
| `built-packages.ts` | The single gateway to the built production packages |
| `harness-version.ts` | Version constants and the fixed statements (not-golden, test-only, timing-diagnostic, `NOT_MEASURED`) |
| `canonical-json.ts` | Canonical JSON (sorted keys, no non-finite numbers, non-plain objects rejected), SHA-256 helpers, documented rounding |
| `mesh-generators.ts` | Pure procedural meshes (sphere, torus, cylinder, box, plate, fence, room module and defect helpers); `computeMeshStats` proves winding through signed volume |
| `gltf-source.ts` | Deterministic glTF 2.0 builder (indices, tangents, texcoords, skins, morph targets, shared accessors, normalized-integer storage) and the source digest |
| `source-facts.ts` | Primitive attribute, mode and bounds facts read from the built JSON |
| `corpus.ts`, `corpus-manifest.json` | The L0/L1 entries and the versioned manifest |
| `grid.ts` | The test-only parameter grid and the two conversion seams (DF-1, DF-2) |
| `family-tiers.ts` | One grid family plus one primitive's facts becomes three tier requests |
| `reference-views.ts` | Harness-only hand-built orthographic views (front, side, top, one oblique) |
| `budgets.ts` | Harness-derived execution budgets (inputs, never product defaults) |
| `recipes.ts` | Recipe, toolchain and identity assembly through the trusted production parsers |
| `jobs.ts` | Real worker-backed inspection, preparation, validator and ladder runs |
| `evidence.ts` | Extraction of logical and diagnostic evidence from a ladder run; the `NOT_MEASURED` phase list |
| `measure-asset.ts` | M1 to M4 per primitive target (honest and forced-eligibility modes) |
| `measure-blocked.ts` | M5 skinned and morph regression |
| `measure-integrity.ts` | M6 source digest before and after, shared accessors |
| `measure-budget-independence.ts` | M7 execution-budget independence |
| `measure-attribute-storage.ts` | M8 NORMAL and TEXCOORD storage audit against the pinned validator |
| `heavy-ladder.ts` | M9 safe-stop mechanics and the opt-in small-rung progression |
| `report.ts` | Report types, environment metadata, logical projection, comparator, Markdown |
| `calibrate.ts` | Orchestration (M7 first, then M1 to M6, M8, and M9 only when heavy) |
| `cli.ts` | The `geometry:calibrate` command |

## 4. The corpus (L0 and L1)

**L0** holds small deterministic fixtures for specific failure modes: a
shared-corner cube, a low-poly sphere, a two-triangle quad, an unreferenced
vertex, degenerate triangles, a non-indexed primitive, 16-bit indices, a
triangle-strip primitive, missing normals, two meshes sharing accessors, an
instanced non-uniformly scaled node, normal-mapped spheres with and without
tangents, a second UV set and a split-required cube, a skinned sphere, a
morph-target sphere, and seven normalized-integer storage variants plus a
float32 control for M8.

**L1** holds generated procedural assets from about 1k to 200k triangles:
welded, UV-seam and flat-shaded spheres, tori, a capped cylinder, a hard-edged
subdivided box, a flat plane, a room module, thin fence, blade and wire-loop
shapes, a two-primitive shared-border asset, a normal-mapped welded sphere, a
tiny-feature plate, a far-from-origin sphere and a non-uniformly scaled torus.
The `extended` profile adds the 50k and 200k assets.

Every source is generated by arithmetic. There is no third-party art, no
binary asset and no owner asset, so nothing needs a licence and nothing is
redistributable art. L2 (real owner assets with provenance) is explicitly not
present; it belongs to RSP-6G-F.

The committed `corpus-manifest.json` records, per entry: id, layer,
categories, the generator call, the smallest profile that includes it, roles,
target primitives, the source SHA-256, triangle, vertex and primitive counts,
the binary size, and the honest 6A eligibility status the entry is expected to
have. It states `THIS IS NOT RSP-19 GOLDEN TRANSLATION CORPUS V1`, is
versioned (`rsp6ga.corpus.v1`), and contains no timestamp, host name or
absolute path. `corpus.test.ts` regenerates it and requires equality with the
committed file. `corpus-eligibility.test.ts` re-inspects every standard-profile
entry through the real inspection worker and pins its eligibility, and checks
every generated source against the pinned glTF validator (this found and fixed
one fixture defect during development: the skinned sphere's joints had no
common root).

## 5. The test-only grid

Six families fill the three ladder slots **by position only**. The slot names
carry no meaning in the harness and no number is a product tier, default or
recommendation.

| Family | What it varies |
| --- | --- |
| `topology-loose` | Target-driven reduction (`targetError` 1 never binds), retention 0.75, 0.5, 0.25 |
| `topology-bounded` | Error-bounded reduction (small `targetError` binds first), retention 0.5, 0.25, 0.1 |
| `precision-only` | Minimal reduction (`base - 1`) with position steps at 0.0005, 0.002 and 0.008 of the bounds diagonal |
| `topology+precision` | Identical reduction in every slot with the same three steps |
| `very-low-targets` | Absolute targets 12, 4 and 1 triangles |
| `preservation-protected` | `ATTRIBUTE_AWARE` simplification with border and UV-seam protection |

Profiles: `smoke` runs `topology-loose` and `precision-only`; `standard` and
`extended` run all six.

The two conversion seams are explicit and test-only (`grid.ts`):

- **DF-1 (target-count basis):** a retention fraction becomes an absolute
  `targetTriangleCount = min(base - 1, max(1, round(fraction * base)))`, where
  `base` is the inspection-reported triangle count. The production request
  requires a target strictly below the prepared count (measured: an equal
  target is rejected as `INVALID_REQUEST`), so retention 1.0 means `base - 1`.
  Whether `base` should be the inspection or the prepared count is a
  measurement (M4), not a decision.
- **DF-2 (absolute step):** a step fraction becomes an absolute
  position-quantization step `fraction * (mesh bounds diagonal)` rounded to six
  significant digits. The precision intent label is one fixed neutral string
  for every recipe; only the absolute step matters to the quantizer.

Preservation evaluation runs against harness-built views with an **empty gate
policy** (evidence is recorded, no tolerance is imposed) and a test-only
thin-part policy. These views are not the production Geometry Preservation
Reference View Rig (RSP-6G-C).

## 6. Measurements

| Id | Question | How |
| --- | --- | --- |
| M1 | What do the three ladder slots produce for each grid family? | Real ladder job per family; candidate kind, triangle counts, target reached, simplifier error, output digests |
| M2 | What does position precision do at three absolute steps? | Requested step, basis, changed vertex count, max, mean and RMS displacement |
| M3 | What does 6E preservation evaluation report? | Per-view coverage, XOR over union, thin parts, seams, material boundaries, final-geometry degeneracy, overall status |
| M4 | How do inspection and prepared triangle counts differ (DF-1), and what does the preparation pass cost against a full ladder? | Counts from inspection and from the preparation result; median of three preparation passes against ladder wall time (diagnostic) |
| M5 | Can skinned or morph primitives reach Stage 40? | Honest path (must not) and a clearly labelled forced-eligibility probe |
| M6 | Is the source unchanged, and are shared accessors untouched? | Source SHA-256 before and after, resource bytes intact, A/B and B/A target order, shared versus duplicated accessors |
| M7 | Does a successful candidate depend on execution budgets? | Three budget and timeout variants compared tier by tier against the first; `INDEPENDENT` needs at least one real successful comparison, a compared difference is `NEW IDENTITY ISSUE` and stops the run, and no comparison at all is `INSUFFICIENT_EVIDENCE` (see the M7 evidence rule below) |
| M8 | How does the pipeline treat normalized-integer NORMAL and TEXCOORD storage? | Pinned validator result, inspection, eligibility, an attribute-aware family run, and topology against a float32 control and a decoded-float32 control |
| M9 | Does a progressive heavy ladder stop safely? | Forced wall budget, forced 1 ms tier timeout and forced tiny resource limit on n = 8 and 12 rungs; optional small-rung progression up to the hard cap |

**M7 evidence rule.** No evidence is not evidence of independence. A tier counts
as compared only when both the reference variant and the other variant produced a
successful candidate (a non-null output digest); a failed, timed-out or
resource-limited variant is missing evidence, not a proved identity defect. The
per-asset verdict is `NEW IDENTITY ISSUE` when at least one compared candidate
differed (hard stop, exit 3), `INDEPENDENT` only when at least one comparison
occurred and every compared candidate matched, and `INSUFFICIENT_EVIDENCE` when
zero comparisons occurred (never a stop, never a claim of independence). The
recorded `comparedTierCount` is the exact number of real comparisons, and the two
independence booleans are `null` (not measured) when it is zero. The run-level
M7 verdict is `NOT_MEASURED` when the run contained no M7 measurement, otherwise
`NEW IDENTITY ISSUE` if any asset had one, `INDEPENDENT` if every asset was
`INDEPENDENT` with at least one comparison, and `INSUFFICIENT_EVIDENCE` in every
other case. The absence of a measured mismatch is not proof of independence.

Two eligibility modes exist. **HONEST** uses the inspection's own eligibility
bound to the ladder identity, exactly as production would. Where honest
eligibility is not `ELIGIBLE` (the primitive is not ready for simplification),
a **HARNESS_ASSERTED_ELIGIBLE** probe forces `ELIGIBLE` so the ladder mechanics
can still be measured. That probe is never a production path and is labelled
everywhere it appears. `translationEligibility` is plain caller-supplied data
with no provenance guard, so the probe is possible only in a harness.

Phases the production worker path does not expose are reported as
`NOT_MEASURED`: worker spawn and payload transfer, the glTF parse versus
preflight split, the meshoptimizer simplify call alone, the raster passes
inside the preservation evaluator, and result serialization back to the host.
Only host-observed progress phases (`PARSING`, `PREPARING`, `SIMPLIFYING`,
`QUANTIZING_GEOMETRY`, `REPAIRING_TANGENTS`, `VALIDATING_PRESERVATION`,
`CANDIDATE_READY`) are recorded, as an ordered sequence in the logical half and
as approximate durations in the diagnostic half.

## 7. Evidence format and determinism

Each measurement returns `{ logical, diagnostic }`.

- **Logical evidence** is everything that should be identical on a second run
  on the same machine: counts, kinds, identities, digests of typed-array
  contents (candidate GLB bytes are never exposed by production, so the
  harness hashes the candidate index, position and tangent arrays), phase
  order, verdicts.
- **Diagnostic evidence** is everything environmental: wall-clock timings,
  preparation samples and medians, RSS, ratios, environment metadata (Node,
  V8, platform, OS release, architecture, CPU count, total memory, harness
  version).

`projectLogicalEvidence` is the explicit deterministic projection. It reads
only the logical half, rounds non-integer numbers to six decimals, drops
undefined members, rejects non-finite numbers and rejects any key that looks
like a timing, sampling or clock field (for example a key ending in `Ms`,
`Samples`, `Median`, `Timestamp`, `Date` or `Time`, or named `date`, `time`,
`hostname` or `pid`). `logicalDigest` is the SHA-256 of the canonical JSON of
that projection, and `compareLogicalEvidence` reports the first differing
path.

`--run-twice` measures twice in one process and requires the projections to be
identical. Equality is a **same-host** claim. The harness makes no
cross-platform bitwise claim (trigonometric constants come from `Math.sin` and
`Math.cos`, and typed-array digests use the platform byte order).

Two things are honestly environment dependent. Wall-budget stops in an opt-in
heavy progression depend on machine speed (only the forced-budget probes are
deterministic), and every timing is diagnostic. Timings are never asserted,
never enter logical evidence and are never a product budget.

## 8. Command

```
pnpm run geometry:calibrate -- [--profile smoke|standard|extended] [--out <dir>]
                               [--entry <corpus id>]... [--run-twice] [--write-manifest]
pnpm run geometry:calibrate:heavy -- [same options]     # adds M9 (opt-in)
```

Defaults: profile `standard`, normal mode (safe L0/L1 assets only), nothing
written. Without `--out` the Markdown table goes to standard output; with
`--out <dir>` the command writes `calibration.logical.json`,
`calibration.diagnostic.json` and `calibration.md`. `--write-manifest` is a
standalone mode that regenerates `corpus-manifest.json`. Exit codes: 0 success,
2 usage error, 3 `NEW IDENTITY ISSUE` (M7; only a real compared difference,
never `INSUFFICIENT_EVIDENCE`), 4 run-twice mismatch, 1 any other failure. `--heavy` is the only heavy switch and appears in exactly one script.

The generated JSON and Markdown are reproducible evidence, not committed
artifacts: the full standard logical JSON is several megabytes. The
measured results are summarised in `RSP-6G-A_MEASUREMENT_EVIDENCE.md`, and the
full reports ship in the review bundle with their SHA-256 values.

## 9. Test map

| Area | File |
| --- | --- |
| Placement proof (built entry points load) | `built-packages.test.ts` |
| Canonical serialization and hashing | `canonical-json.test.ts` |
| Deterministic generators | `mesh-generators.test.ts` |
| glTF builder, source digest, shared accessors, normalized storage | `gltf-source.test.ts` |
| Test-only grid and conversion seams | `grid.test.ts`, `family-tiers.test.ts` |
| Harness-only reference views | `reference-views.test.ts` |
| Trusted-parser recipe, toolchain and identity assembly | `recipes.test.ts` |
| Corpus manifest (committed equals regenerated, statements, caps) | `corpus.test.ts` |
| Corpus against the real inspection and the pinned validator | `corpus-eligibility.test.ts` |
| Real worker jobs: identity binding, forged binding refusal, phase order, run equality | `jobs.test.ts` |
| Logical versus diagnostic extraction, `NOT_RUN`, `TIMED_OUT`, `FAILED`, `NOT_MEASURED` | `evidence.test.ts` |
| Projection, comparator, environment metadata | `report.test.ts` |
| Measurement helpers and derived budgets | `measure-helpers.test.ts` |
| M7 verdict semantics: zero comparisons, empty run-level summary, real mismatch and hard stop | `measure-budget-independence.test.ts` |
| M1 to M8 end to end (real-worker M7 `INDEPENDENT` with compared tiers, subset without M7 is `NOT_MEASURED`) and run-twice equality | `calibrate.test.ts` |
| M9 safe-stop mechanics and the hard cap | `heavy-ladder.test.ts` |
| CLI parsing, safe defaults, heavy gating | `cli.test.ts` |
| Static scope guards | `scope-guard.test.ts` |

All of these are listed in root `scripts.test` and in the canonical wiring
test's required-file list, so validation cannot silently skip them.

## 9a. What this slice deliberately does not do

It does not implement asset cleanup, prune or deduplication, attribute or
NORMAL/TEXCOORD quantization, tangent-necessity changes, new gate constraint
types, an evaluator version bump, candidate disposition, a policy catalog, any
production tier or step number, role or relevance policy, a production
reference view rig, the DI-1 precision-only recipe fix, a DF-1 production
resolver, a profile engine, texture or material work, export, runtime LOD,
vertex splitting or welding, xatlas, Manifold or a second simplifier. It does
not declare RSP-6G or RSP-6 closed and does not authorize RSP-7.

Two carry-forward review notes are recorded and untouched: (B1) a cleanup plan
alone does not satisfy cleanup or deduplication unless a baked operation
affects the candidate, and a deduplication proof must include extras and
extensions; (B2) whether tangent semantics need an implementation version bump
is to be reviewed independently.

Strong empirical suggestions are recorded as **RSP-6G-A FINDING** in the
evidence document. They are findings, never production decisions.
