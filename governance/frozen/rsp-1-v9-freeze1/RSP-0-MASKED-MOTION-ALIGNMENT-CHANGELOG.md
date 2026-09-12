# RetroStage Prep — RSP-0 Masked Texture + Motion Readiness Alignment Changelog

**Source-set revision:** `RSP-SOURCES-V5-MASKED-MOTION-READINESS-CANDIDATE`  
**Date:** 2026-09-10  
**Status:** `TARGETED FEATURE-CONTRACT ALIGNMENT APPLIED / INDEPENDENT V5 FREEZE REVIEW REQUIRED / RSP-0 NOT CLOSED`

---

## Scope

This revision adds no new numbered authority.

It integrates two product-strengthening directions into existing Sources 00–19:

1. bounded masked texture bake,
2. locomotion/motion-readiness + retarget-preparation/export semantics.

It also removes the remaining stale V4 text identified in the prior freeze review.

---

## V5-01 — Masked Texture Bake

Adopted a bounded non-destructive mask model.

Masks modulate texture operations rather than creating a general-purpose paint/layer editor.

Initial candidate mask kinds:

- imported image/grayscale,
- source alpha,
- source channel,
- luminance range,
- deterministic UV/image-space gradient,
- deterministic procedural noise.

Candidate masked operations:

- local color/chroma/contrast shaping,
- local palette strength,
- local dither strength,
- local detail suppression,
- grime/wear-style preset modulation.

Geometry-derived curvature/AO/position masks remain gated by appearance-transfer/bake capability.

Prepared result may bake to PNG or texture resources embedded/referenced by GLB/glTF.

---

## V5-02 — Motion Readiness

Animation content may be organized as a prepared `MotionSetRecord` with versioned `MotionReadinessManifest`.

Candidate metadata:

- clip identity,
- semantic motion role,
- locomotion group/direction,
- loop policy,
- root-motion classification,
- source/prepared cadence,
- skeleton/rest-pose signature,
- retarget profile/state,
- diagnostics.

This metadata does not create RSM gameplay state-machine authority.

---

## V5-03 — Multi-Clip GLB/glTF

One prepared character container may preserve many self-contained animation clips.

One-file-per-animation is not required.

A selected motion subset may be exported when required skeleton/node dependencies are included.

Motion-only skeleton+animation containers remain an interoperability-tested candidate, not an unconditional promise.

---

## V5-04 — Retarget Readiness / Preview / Bake

Retarget states are separated:

```text
READY_METADATA
PREVIEWED
BAKED_TO_TARGET
```

Babylon 9 may be used as a retarget execution/preview primitive.

A retarget-baked result is a new prepared variant bound to target-skeleton/profile identity.

The source clip/skeleton remains preserved.

---

## V5-05 — RetroStage Handoff

A rich future handoff may carry:

```text
prepared GLB/glTF
+
MotionReadinessManifest
+
RetargetProfile evidence
+
TranslationReceipt
```

RSM remains canonical animation/state-machine/runtime movement authority.

The goal is to reduce creator-side cleanup/mapping, not bypass RSM validation.

---

## V5-06 — V4 Freeze-Review Cleanup

Removed remaining stale expressions around:

- `Recipe → Resolved Profile → TranslationPlan`,
- single-root `ContentHash` example,
- `PS1 Survival Horror` being called a third aesthetic family,
- incomplete historical V3/V4 continuity wording.

---

## Closure

RSP-0 remains open.

Required next step:

> Independent V5 freeze review with no additional feature expansion.
