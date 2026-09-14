// RetroStage Prep — untrusted resource-reference and filesystem-boundary
// policy foundation (RSP-2C, corrected in RSP-2C-CORR1).
//
// Pure, Electron-free, root-agnostic policy functions for classifying an
// arbitrary untrusted "resource reference" string (as later intake code —
// asset loading, texture references, and similar — will receive it) and,
// given a declared safe root, deciding whether a resolved local-filesystem
// candidate stays inside that root. This module supplies the reusable
// building blocks; it performs no filesystem I/O itself and does not
// decide what any future intake feature's actual safe root(s) are — that
// remains the responsibility of whichever later task wires this policy to
// real asset-loading code.
//
// DESIGN NOTE — self-contained types, not shared via packages/contracts:
// apps/desktop currently declares no dependency on @retrostage-prep/contracts
// (confirmed empirically before writing this file: no existing import
// anywhere under apps/desktop/src, no @retrostage-prep/contracts entry in
// apps/desktop/package.json, and no such entry in pnpm-lock.yaml's
// "importers" block for apps/desktop). Adding that dependency — even as an
// internal workspace link, even for a type-only import — would require
// pnpm to link the package into apps/desktop's node_modules, which changes
// pnpm-lock.yaml. RSP-2C's task scope requires zero new dependencies and
// an unchanged pnpm-lock.yaml, so this module deliberately defines its own
// local, structurally-equivalent types below (Diagnostic/DiagnosticSeverity
// mirror packages/contracts/src/diagnostic.ts exactly) instead of
// importing them. This was flagged as a genuine architecture/constraint
// conflict and resolved with explicit owner authorization before any code
// was written; see docs/security/RSP-2C_UNTRUSTED_INPUT_FILESYSTEM_BASELINE.md
// for the full record.
//
// AUTHORIZED DEFAULT-DENY POLICY (RSP-2C-CORR1): the only resource
// reference this module can ever resolve to "allow" is a non-traversing
// RELATIVE local reference, after it composes with a declared safe root
// and passes a lexical containment check. Every absolute local reference
// (POSIX, Windows drive-letter, Windows drive-letter with forward
// slashes, UNC/network-style), every file:// URL, and every http(s)://
// URL is DENIED BY DEFAULT — there is no capability in this slice that
// admits any of them, regardless of where they would resolve to. A future
// explicitly authorized task may introduce a controlled external-location
// or file-URL capability if the product needs one; this module does not
// pre-empt that decision.
//
// Mirrors security-policy.ts's fail-closed philosophy exactly: a parse
// failure, an unrecognized construct, or any ambiguity is always resolved
// towards "block" — or, for the one reference shape eligible for further
// review (a non-traversing relative local reference pending a safe-root
// containment check), "review-required" — never a silent "allow". Nothing
// here throws for ordinary hostile input, and nothing here silently
// rewrites, decodes, or "fixes up" a reference on the caller's behalf.
//
// Diagnostic severity convention used throughout this module: disposition
// "allow" -> severity "info"; disposition "review-required" -> severity
// "warning"; disposition "block" -> severity "error".
//
// Lexical vs. physical (realpath) filesystem safety — explicitly scoped:
// every containment decision in this module (checkPathBoundary,
// evaluateResourceReference) is a *lexical* comparison of resolved path
// strings (node:path's win32/posix `resolve()`/`relative()`), never a
// physical filesystem check. It never inspects the real filesystem, never
// follows symlinks, and never calls realpath. A symlink inside a declared
// safe root that physically points outside it would still lexically
// resolve as "contained" here. This is intentional: RSP-2C is a
// foundation-only slice. A real I/O boundary (a later task) must add an
// explicit physical/realpath check — comparing the *real*, symlink-
// resolved filesystem location, not just the lexical string — before
// ever performing actual file I/O against an untrusted reference. No such
// physical/realpath helper is implemented here.

import { posix, win32 } from "node:path";

/**
 * Local, structurally-equivalent duplicate of
 * packages/contracts/src/diagnostic.ts's `DiagnosticSeverity`. See the
 * module-level DESIGN NOTE above for why this is duplicated rather than
 * imported.
 */
export type DiagnosticSeverity = "error" | "warning" | "info";

/**
 * Local, structurally-equivalent duplicate of
 * packages/contracts/src/diagnostic.ts's `Diagnostic`. See the
 * module-level DESIGN NOTE above for why this is duplicated rather than
 * imported.
 */
export interface Diagnostic {
  readonly severity: DiagnosticSeverity;
  readonly code: string;
  readonly message: string;
}

/**
 * The outcome of evaluating an untrusted resource reference (or a
 * filesystem boundary check): whether it may proceed unconditionally, may
 * proceed only after further authorization/context this pure function does
 * not have, or must never proceed.
 */
export type UntrustedInputDisposition = "allow" | "review-required" | "block";

/**
 * The syntactic shape a resource-reference string was classified as.
 * "invalid" covers both malformed input and any recognized-but-unsupported
 * construct (e.g. an unsupported URL scheme) — this policy never invents a
 * new kind for a construct it does not explicitly recognize.
 */
export type ResourceReferenceKind =
  | "relative-local"
  | "absolute-local"
  | "file-url"
  | "network-url"
  | "invalid";

/** The result of classifying (and, via {@link evaluateResourceReference}, evaluating) a resource reference. */
export interface ResourceAccessDecision {
  readonly reference: string;
  readonly kind: ResourceReferenceKind;
  readonly disposition: UntrustedInputDisposition;
  readonly diagnostic: Diagnostic;
}

/** The result of a lexical filesystem-boundary containment check. */
export interface PathBoundaryDecision {
  readonly root: string;
  readonly candidate: string;
  readonly contained: boolean;
  readonly diagnostic: Diagnostic;
}

/**
 * Which `node:path` flavor (`win32` or `posix`) to apply for an absolute-
 * path and containment check, independent of the host OS actually running
 * this code. Always pass this explicitly rather than relying on
 * `node:path`'s OS-dependent default export, so behavior is deterministic
 * regardless of which platform executes the check.
 */
export type PathFlavor = "win32" | "posix";

type PathModule = typeof win32;

function pathModuleFor(flavor: PathFlavor): PathModule {
  return flavor === "win32" ? win32 : posix;
}

function severityForDisposition(disposition: UntrustedInputDisposition): DiagnosticSeverity {
  if (disposition === "allow") {
    return "info";
  }
  if (disposition === "review-required") {
    return "warning";
  }
  return "error";
}

function accessDecision(
  reference: string,
  kind: ResourceReferenceKind,
  disposition: UntrustedInputDisposition,
  code: string,
  message: string,
): ResourceAccessDecision {
  return {
    reference,
    kind,
    disposition,
    diagnostic: { severity: severityForDisposition(disposition), code, message },
  };
}

// A URL scheme is recognized only in its "scheme://" (double-slash) form.
// This is a deliberate guard against a WHATWG URL-parsing trap discovered
// while designing this module: `new URL("C:\\Windows\\System32")` does NOT
// throw — it parses successfully with `protocol: "c:"`, because a Windows
// drive letter is syntactically indistinguishable from a URL scheme to the
// parser. None of the schemes this policy recognizes (file:, http:,
// https:) is ever legitimately written without "//", and a bare drive
// letter or UNC path is never followed by "//" immediately after a single
// letter and colon in that form, so gating on the literal "://" substring
// avoids the trap entirely without needing to special-case drive letters.
const URL_SCHEME_PREFIX = /^[a-zA-Z][a-zA-Z0-9+.\-]*:\/\//;

/**
 * Classifies an arbitrary, untrusted resource-reference string on its own —
 * without any declared safe root — and assigns it a default disposition.
 *
 * Per the RSP-2C-CORR1 authorized default-deny policy, this function
 * returns disposition "review-required" for exactly one shape: a
 * non-traversing relative local reference (`kind: "relative-local"`).
 * Every other shape — absolute local (in any form), file://, http(s)://,
 * or anything unrecognized/malformed — is "block", unconditionally. Only
 * {@link evaluateResourceReference}, given a caller-supplied root, may
 * upgrade the one pending shape to "allow"; it can never upgrade a
 * "block".
 *
 * Fails closed on every ambiguous or unrecognized construct and never
 * throws, regardless of how malformed `reference` is.
 */
export function classifyResourceReference(reference: string): ResourceAccessDecision {
  if (reference.trim().length === 0) {
    return accessDecision(
      reference,
      "invalid",
      "block",
      "EMPTY_RESOURCE_REFERENCE",
      "Resource reference is empty or contains only whitespace.",
    );
  }

  // Absolute local filesystem paths are checked before any URL-scheme
  // parsing. This ordering is deliberate: it ensures a Windows path such
  // as "C://Windows/System32" (a drive letter immediately followed by "//")
  // is classified as an absolute local path, never mistaken for a URL with
  // scheme "c:", because it is caught here first. `win32.isAbsolute()`
  // also treats a bare leading "/" as absolute (Windows drive-relative-root
  // semantics), so checking both flavors here also correctly catches
  // POSIX absolute paths regardless of which check fires first. This
  // covers every required absolute form: POSIX ("/etc/passwd"), Windows
  // drive-letter with backslashes or forward slashes
  // ("C:\Windows\...", "C:/Windows/..."), Windows UNC ("\\server\share\..."),
  // and POSIX-style double-slash network paths ("//server/share/...").
  //
  // RSP-2C-CORR1: there is no separately authorized capability admitting
  // an absolute local reference, however it resolves — it is DENIED BY
  // DEFAULT, unconditionally, never deferred to a containment check.
  if (win32.isAbsolute(reference) || posix.isAbsolute(reference)) {
    return accessDecision(
      reference,
      "absolute-local",
      "block",
      "ABSOLUTE_LOCAL_REFERENCE_DENIED",
      "Absolute local filesystem references are denied by default; no external-location capability is authorized in this foundation.",
    );
  }

  // URL-shaped references, gated on the literal "scheme://" form — see the
  // URL_SCHEME_PREFIX comment above for why.
  const schemeMatch = URL_SCHEME_PREFIX.exec(reference);
  if (schemeMatch !== null) {
    let parsed: URL;
    try {
      parsed = new URL(reference);
    } catch {
      return accessDecision(
        reference,
        "invalid",
        "block",
        "MALFORMED_URL_REFERENCE",
        "Reference has a URL scheme prefix but failed to parse as a URL.",
      );
    }
    if (parsed.protocol === "file:") {
      // RSP-2C-CORR1: file:// is DENIED BY DEFAULT, unconditionally —
      // including a file:// URL whose pathname would, if resolved, land
      // inside an eventual safe root. No file-URL capability is
      // authorized in this foundation; a later, explicitly authorized
      // task may introduce one.
      return accessDecision(
        reference,
        "file-url",
        "block",
        "FILE_URL_REFERENCE_DENIED",
        "file:// resource references are denied by default; no file-URL capability is authorized in this foundation.",
      );
    }
    if (parsed.protocol === "http:" || parsed.protocol === "https:") {
      return accessDecision(
        reference,
        "network-url",
        "block",
        "NETWORK_RESOURCE_REFERENCE_DENIED",
        "Network resource references are denied by default; no untrusted network resource reference is admitted by this policy.",
      );
    }
    return accessDecision(
      reference,
      "invalid",
      "block",
      "UNSUPPORTED_URL_SCHEME",
      `Unrecognized/unsupported URL scheme "${parsed.protocol}"; only file:, http:, and https: are recognized (and file:/http:/https: are themselves denied by default — see the module-level policy note).`,
    );
  }

  // A bare colon outside a recognized "scheme://" prefix and outside an
  // already-recognized absolute path is always ambiguous and rejected.
  // This covers single-colon pseudo-schemes such as "javascript:",
  // "data:", and "mailto:" (mirroring security-policy.ts's
  // decideNavigation, which also fails closed on javascript:), and also
  // Windows drive-relative references such as "C:foo" (no separator
  // immediately after the colon) — a reference whose resolution would
  // depend on process-wide current-working-directory-per-drive state
  // rather than being a deterministic, self-contained reference.
  if (reference.includes(":")) {
    return accessDecision(
      reference,
      "invalid",
      "block",
      "AMBIGUOUS_COLON_REFERENCE",
      "Reference contains a colon outside a recognized URL scheme or absolute drive prefix; rejected as ambiguous.",
    );
  }

  // Remaining candidates are relative local references — the only shape
  // this policy can ever admit. A literal ".." path segment (checked
  // per-segment, tolerant of mixed "/" and "\" separators and of repeated
  // separators) is rejected outright — never deferred to containment —
  // because composing it with any root before resolution is exactly the
  // traversal this policy exists to prevent. A segment that merely
  // *contains* ".." as part of a longer name (e.g. a directory literally
  // named "Project..") is not a traversal token and is left as an
  // ordinary relative reference.
  const segments = reference.split(/[\\/]+/);
  if (segments.some((segment) => segment === "..")) {
    return accessDecision(
      reference,
      "relative-local",
      "block",
      "PATH_TRAVERSAL_SEGMENT",
      'Relative reference contains a ".." path segment.',
    );
  }

  return accessDecision(
    reference,
    "relative-local",
    "review-required",
    "RELATIVE_LOCAL_REFERENCE_PENDING_CONTAINMENT",
    "Relative local filesystem reference; requires composition with a declared safe root and a boundary check before use — the only reference shape this policy can ever resolve to allow.",
  );
}

/**
 * Decides whether `candidate` (already an absolute path in the given
 * `flavor`) stays lexically within `root` (also already absolute in that
 * flavor).
 *
 * RSP-2C-CORR1: containment is decided via `flavor`'s own `relative()`
 * between the resolved root and the resolved candidate — never via
 * normalized string-prefix comparison — so that Windows path semantics
 * (case-insensitive drive letters and segment names, `..`-normalization,
 * cross-drive references) are handled correctly rather than approximated.
 * `candidate` is contained in `root` exactly when:
 *   - the resolved paths are identical (`relative === ""`), OR
 *   - `relative` is not the literal string `".."`, does not begin with
 *     `".." + separator`, AND is not itself absolute under `flavor` (a
 *     cross-drive `relative()` on Windows returns the absolute target
 *     path when there is no relative path between two drives — that must
 *     never be misread as "not a traversal", so it is explicitly excluded).
 *
 * Deliberately cwd-independent: both inputs are required to already be
 * absolute so that `flavor`'s single-argument `resolve()` never falls back
 * to `process.cwd()`. This is a lexical check only; see the module-level
 * lexical-vs-physical note above.
 */
export function checkPathBoundary(
  root: string,
  candidate: string,
  flavor: PathFlavor,
): PathBoundaryDecision {
  const flavorPath = pathModuleFor(flavor);

  if (!flavorPath.isAbsolute(root) || !flavorPath.isAbsolute(candidate)) {
    return {
      root,
      candidate,
      contained: false,
      diagnostic: {
        severity: "error",
        code: "PATH_BOUNDARY_INPUT_NOT_ABSOLUTE",
        message: `Both root and candidate must already be absolute ${flavor} paths for a boundary check.`,
      },
    };
  }

  const resolvedRoot = flavorPath.resolve(root);
  const resolvedCandidate = flavorPath.resolve(candidate);
  const relative = flavorPath.relative(resolvedRoot, resolvedCandidate);

  const contained =
    relative === "" ||
    (relative !== ".." &&
      !relative.startsWith(".." + flavorPath.sep) &&
      !flavorPath.isAbsolute(relative));

  return {
    root,
    candidate,
    contained,
    diagnostic: contained
      ? {
          severity: "info",
          code: "PATH_CONTAINED_WITHIN_ROOT",
          message: "Resolved candidate path is contained within the given root.",
        }
      : {
          severity: "error",
          code: "PATH_ESCAPES_ROOT",
          message: "Resolved candidate path is not contained within the given root.",
        },
  };
}

/**
 * The composed, reusable evaluation a future intake feature calls.
 *
 * RSP-2C-CORR1: this function can upgrade a decision to "allow" in exactly
 * one case — a non-traversing `"relative-local"` reference
 * (`disposition: "review-required"`) that, once composed with `root` and
 * checked with {@link checkPathBoundary}, is contained. Every other
 * decision — `"absolute-local"`, `"file-url"`, `"network-url"`, and
 * `"invalid"` (all already `"block"` from {@link classifyResourceReference})
 * — is returned completely unchanged. This function never re-examines or
 * overrides a "block" disposition from classification.
 */
export function evaluateResourceReference(
  reference: string,
  root: string,
  flavor: PathFlavor,
): ResourceAccessDecision {
  const classified = classifyResourceReference(reference);

  if (classified.disposition !== "review-required" || classified.kind !== "relative-local") {
    // Only a non-traversing relative-local reference is ever eligible for
    // an "allow" upgrade. Every other kind is denied by policy already
    // and is returned exactly as classified — never re-examined here.
    return classified;
  }

  const flavorPath = pathModuleFor(flavor);
  const candidatePath = flavorPath.isAbsolute(root)
    ? flavorPath.resolve(root, reference)
    : reference; // root is not absolute; let checkPathBoundary's own
                  // absolute-check reject this deterministically without
                  // a cwd-dependent resolve() call.

  const boundary = checkPathBoundary(root, candidatePath, flavor);

  if (!boundary.contained) {
    return {
      reference,
      kind: classified.kind,
      disposition: "block",
      diagnostic: boundary.diagnostic,
    };
  }

  return {
    reference,
    kind: classified.kind,
    disposition: "allow",
    diagnostic: {
      severity: "info",
      code: "RESOURCE_REFERENCE_ALLOWED",
      message: "Resource reference resolved to a candidate path contained within the declared safe root.",
    },
  };
}
