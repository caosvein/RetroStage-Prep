# RetroStage Prep — Repository Commands and Validation

**Document ID:** `07_RSP_REPOSITORY_COMMANDS_AND_VALIDATION`  
**Role:** Exact repository-command and validation authority  
**Project:** RetroStage Prep  
**Document date:** 2026-09-10  
**State:** `PLACEHOLDER AUTHORITY / COMMANDS NOT YET PHYSICALLY ESTABLISHED`

---

## 1. Critical Rule

This source intentionally does **not** invent exact commands before the repository exists.

Commands become authoritative only after:

- package manager is chosen,
- manifests exist,
- scripts exist,
- commands are executed successfully.

Until RSP-1 establishes the repository, examples in other documents are conceptual only.

---

## 2. Required Command Classes After Bootstrap

The repository must eventually provide authoritative commands for:

- install,
- dev,
- typecheck,
- lint,
- unit tests,
- targeted tests,
- canonical tests,
- build,
- package,
- clean-machine package validation,
- dependency/license audit,
- native/WASM inventory validation,
- fixture/golden validation.

Suggested script *names* may include:

```text
typecheck
lint
test
test:unit
test:canonical
build
package
validate
validate:licenses
validate:native
```

These names are not yet canonical.

---

## 3. Canonical Validation Expectations

A future canonical validation gate should cover at least:

1. TypeScript correctness.
2. Unit/domain tests.
3. Recipe/schema round trips.
4. Structural input/output validation.
5. Translation fixtures.
6. Source-preservation tests.
7. worker cancellation/resource tests.
8. package/manifest validation.
9. dependency/license checks.
10. architecture-boundary checks where practical.

---

## 4. Asset Validation Commands

Where tools have CLI/API validators, wrappers should produce reproducible evidence.

Examples of evidence classes:

- glTF Validator JSON report,
- prepared output hash,
- translation metrics,
- recipe hash,
- package manifest validation.

Do not expose raw third-party CLI output as the only creator-facing diagnostic.

---

## 5. Golden Validation

Golden tests should distinguish:

- structural equality,
- semantic equality,
- metric tolerance,
- image/visual comparison.

Do not require bitwise output equality if an admitted algorithm/platform path cannot provide it; define bounded tolerance and record the reason.

---

## 6. Clean-Machine Validation

Before commercial release, validate on a clean target:

```text
install
→ launch
→ import governed fixture
→ translate
→ review
→ export
→ reopen project
→ verify output
```

Native/WASM and packaged assets must be included in the test.

---

## 7. Future Physical Truth Section

After RSP-1, replace this section with real values:

```text
Repository:
Primary branch:
Package manager:
Node version:
Electron version:
Install command:
Dev command:
Typecheck:
Lint:
Targeted test:
Canonical test:
Build:
Package:
License validation:
Native/WASM validation:
```

Until then, none are to be guessed.
