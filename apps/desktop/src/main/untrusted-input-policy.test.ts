import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import {
  checkPathBoundary,
  classifyResourceReference,
  evaluateResourceReference,
} from "./untrusted-input-policy.ts";

// ---------------------------------------------------------------------------
// classifyResourceReference — ordinary relative local references (the only
// shape this policy can ever resolve to "allow").
// ---------------------------------------------------------------------------

void test("classify: an ordinary relative reference is relative-local, pending containment", () => {
  const decision = classifyResourceReference("textures/albedo.png");
  assert.equal(decision.kind, "relative-local");
  assert.equal(decision.disposition, "review-required");
  assert.equal(decision.diagnostic.code, "RELATIVE_LOCAL_REFERENCE_PENDING_CONTAINMENT");
});

void test("classify: a bare filename with no directory component is relative-local", () => {
  const decision = classifyResourceReference("asset.bin");
  assert.equal(decision.kind, "relative-local");
  assert.equal(decision.disposition, "review-required");
});

// ---------------------------------------------------------------------------
// classifyResourceReference — traversal, in multiple forms.
// ---------------------------------------------------------------------------

void test("classify: a leading \"../\" traversal segment is blocked", () => {
  const decision = classifyResourceReference("../secret.bin");
  assert.equal(decision.kind, "relative-local");
  assert.equal(decision.disposition, "block");
  assert.equal(decision.diagnostic.code, "PATH_TRAVERSAL_SEGMENT");
});

void test("classify: a mid-path forward-slash traversal segment is blocked", () => {
  const decision = classifyResourceReference("textures/../../secret.bin");
  assert.equal(decision.disposition, "block");
  assert.equal(decision.diagnostic.code, "PATH_TRAVERSAL_SEGMENT");
});

void test("classify: a mixed-separator (backslash) traversal segment is blocked", () => {
  const decision = classifyResourceReference("textures\\..\\..\\secret.bin");
  assert.equal(decision.disposition, "block");
  assert.equal(decision.diagnostic.code, "PATH_TRAVERSAL_SEGMENT");
});

void test("classify: a directory literally named \"Project..\" is NOT a traversal token", () => {
  // Regression guard: ".." must be matched as a whole path segment, never
  // as a substring — "Project.." is a single, ordinary segment.
  const decision = classifyResourceReference("Project..\\Secrets\\a.png");
  assert.equal(decision.kind, "relative-local");
  assert.equal(decision.disposition, "review-required");
});

// ---------------------------------------------------------------------------
// classifyResourceReference — DEFAULT-DENY: absolute local references, all
// required forms (RSP-2C-CORR1 items 1-5). There is no capability in this
// slice that admits an absolute local reference, however it would resolve.
// ---------------------------------------------------------------------------

void test("classify (CORR1 #1): a POSIX absolute path is absolute-local, DENIED by default", () => {
  const decision = classifyResourceReference("/etc/passwd");
  assert.equal(decision.kind, "absolute-local");
  assert.equal(decision.disposition, "block");
  assert.equal(decision.diagnostic.code, "ABSOLUTE_LOCAL_REFERENCE_DENIED");
});

void test("classify (CORR1 #2): a Windows drive-letter absolute path (backslash) is absolute-local, DENIED by default", () => {
  const decision = classifyResourceReference(String.raw`C:\Windows\System32\config.sys`);
  assert.equal(decision.kind, "absolute-local");
  assert.equal(decision.disposition, "block");
  assert.equal(decision.diagnostic.code, "ABSOLUTE_LOCAL_REFERENCE_DENIED");
});

void test("classify (CORR1 #3): a Windows drive-letter absolute path (forward slash) is absolute-local, DENIED by default", () => {
  const decision = classifyResourceReference("C:/Windows/System32/config.sys");
  assert.equal(decision.kind, "absolute-local");
  assert.equal(decision.disposition, "block");
  assert.equal(decision.diagnostic.code, "ABSOLUTE_LOCAL_REFERENCE_DENIED");
});

void test("classify (CORR1 #4): a Windows UNC (backslash) network path is absolute-local, DENIED by default", () => {
  const decision = classifyResourceReference(String.raw`\\server\share\asset.bin`);
  assert.equal(decision.kind, "absolute-local");
  assert.equal(decision.disposition, "block");
  assert.equal(decision.diagnostic.code, "ABSOLUTE_LOCAL_REFERENCE_DENIED");
});

void test("classify (CORR1 #5): a POSIX-style double-slash network path is recognized as absolute-local, DENIED by default", () => {
  const decision = classifyResourceReference("//server/share/asset.bin");
  assert.equal(decision.kind, "absolute-local");
  assert.equal(decision.disposition, "block");
  assert.equal(decision.diagnostic.code, "ABSOLUTE_LOCAL_REFERENCE_DENIED");
});

// ---------------------------------------------------------------------------
// classifyResourceReference — DEFAULT-DENY: URL forms (RSP-2C-CORR1 items
// 6-8).
// ---------------------------------------------------------------------------

void test("classify (CORR1 #6): a file:// URL with an empty (local) host is file-url, DENIED by default", () => {
  const decision = classifyResourceReference("file:///C:/app/dist/index.html");
  assert.equal(decision.kind, "file-url");
  assert.equal(decision.disposition, "block");
  assert.equal(decision.diagnostic.code, "FILE_URL_REFERENCE_DENIED");
});

void test("classify (CORR1 #7): a file:// URL with a non-empty (network) host is file-url, DENIED by default", () => {
  const decision = classifyResourceReference("file://server/share/asset.bin");
  assert.equal(decision.kind, "file-url");
  assert.equal(decision.disposition, "block");
  assert.equal(decision.diagnostic.code, "FILE_URL_REFERENCE_DENIED");
});

void test("classify (CORR1 #8): http:// and https:// remain network-url, DENIED by default", () => {
  for (const reference of ["http://example.com/a.png", "https://example.com/a.png"]) {
    const decision = classifyResourceReference(reference);
    assert.equal(decision.kind, "network-url", reference);
    assert.equal(decision.disposition, "block", reference);
    assert.equal(decision.diagnostic.code, "NETWORK_RESOURCE_REFERENCE_DENIED", reference);
  }
});

void test("classify: a recognized-but-unsupported URL scheme (ftp:) is invalid, not silently treated as network-url", () => {
  const decision = classifyResourceReference("ftp://example.com/a");
  assert.equal(decision.kind, "invalid");
  assert.equal(decision.disposition, "block");
  assert.equal(decision.diagnostic.code, "UNSUPPORTED_URL_SCHEME");
});

void test("classify: a scheme-prefixed reference that fails to parse as a URL fails closed without throwing", () => {
  // "http://" alone has an empty host, which the WHATWG URL parser rejects.
  assert.doesNotThrow(() => {
    const decision = classifyResourceReference("http://");
    assert.equal(decision.kind, "invalid");
    assert.equal(decision.disposition, "block");
    assert.equal(decision.diagnostic.code, "MALFORMED_URL_REFERENCE");
  });
});

// ---------------------------------------------------------------------------
// classifyResourceReference — ambiguous colon references (single-colon
// pseudo-schemes and Windows drive-relative references).
// ---------------------------------------------------------------------------

void test("classify: javascript: is rejected as ambiguous, mirroring security-policy.ts's navigation policy", () => {
  const decision = classifyResourceReference("javascript:alert(1)");
  assert.equal(decision.kind, "invalid");
  assert.equal(decision.disposition, "block");
  assert.equal(decision.diagnostic.code, "AMBIGUOUS_COLON_REFERENCE");
});

void test("classify: data: is rejected as ambiguous", () => {
  const decision = classifyResourceReference("data:text/plain;base64,AAAA");
  assert.equal(decision.disposition, "block");
  assert.equal(decision.diagnostic.code, "AMBIGUOUS_COLON_REFERENCE");
});

void test("classify: mailto: is rejected as ambiguous", () => {
  const decision = classifyResourceReference("mailto:a@b.com");
  assert.equal(decision.disposition, "block");
  assert.equal(decision.diagnostic.code, "AMBIGUOUS_COLON_REFERENCE");
});

void test("classify: a Windows drive-relative reference (\"C:foo\", no separator after the colon) is rejected as ambiguous", () => {
  // Deliberately NOT treated as absolute-local: its resolution would
  // depend on process-wide per-drive current-directory state.
  const decision = classifyResourceReference("C:foo");
  assert.equal(decision.kind, "invalid");
  assert.equal(decision.disposition, "block");
  assert.equal(decision.diagnostic.code, "AMBIGUOUS_COLON_REFERENCE");
});

// ---------------------------------------------------------------------------
// classifyResourceReference — invalid/empty input.
// ---------------------------------------------------------------------------

void test("classify: an empty string is invalid", () => {
  const decision = classifyResourceReference("");
  assert.equal(decision.kind, "invalid");
  assert.equal(decision.disposition, "block");
  assert.equal(decision.diagnostic.code, "EMPTY_RESOURCE_REFERENCE");
});

void test("classify: a whitespace-only string is invalid", () => {
  const decision = classifyResourceReference("   \t  ");
  assert.equal(decision.kind, "invalid");
  assert.equal(decision.disposition, "block");
  assert.equal(decision.diagnostic.code, "EMPTY_RESOURCE_REFERENCE");
});

// ---------------------------------------------------------------------------
// classifyResourceReference — robustness: never throws, even on malformed
// or unusual input.
// ---------------------------------------------------------------------------

void test("classify: malformed percent-encoding in a URL never throws and is denied by default (network-url)", () => {
  assert.doesNotThrow(() => {
    const decision = classifyResourceReference("http://example.com/%ZZ");
    assert.equal(decision.kind, "network-url");
    assert.equal(decision.disposition, "block");
  });
});

void test("classify: malformed percent-encoding in a plain relative reference never throws", () => {
  assert.doesNotThrow(() => {
    const decision = classifyResourceReference("a%ZZb");
    assert.equal(decision.kind, "relative-local");
    assert.equal(decision.disposition, "review-required");
  });
});

void test("classify: unusual but legal filenames (unicode, spaces, parentheses, leading dot) classify as ordinary relative references", () => {
  for (const reference of ["café.png", "file (1).png", ".hidden-file", "a..b.png"]) {
    const decision = classifyResourceReference(reference);
    assert.equal(decision.kind, "relative-local", reference);
    assert.equal(decision.disposition, "review-required", reference);
  }
});

void test("classify: repeated/mixed separators do not produce a false-positive traversal", () => {
  const decision = classifyResourceReference("textures//albedo.png");
  assert.equal(decision.kind, "relative-local");
  assert.equal(decision.disposition, "review-required");
});

// ---------------------------------------------------------------------------
// checkPathBoundary — containment (RSP-2C-CORR1: path.relative()-based,
// not normalized string-prefix comparison).
// ---------------------------------------------------------------------------

void test("checkPathBoundary: the root itself is contained", () => {
  const decision = checkPathBoundary("/safe/app", "/safe/app", "posix");
  assert.equal(decision.contained, true);
  assert.equal(decision.diagnostic.code, "PATH_CONTAINED_WITHIN_ROOT");
});

void test("checkPathBoundary (CORR1 #14): a normal child of a POSIX root is contained", () => {
  const decision = checkPathBoundary("/safe/app", "/safe/app/textures/albedo.png", "posix");
  assert.equal(decision.contained, true);
});

void test("checkPathBoundary (CORR1 #15): a normal child of a win32 root is contained", () => {
  const decision = checkPathBoundary(
    String.raw`C:\safe\app`,
    String.raw`C:\safe\app\textures\albedo.png`,
    "win32",
  );
  assert.equal(decision.contained, true);
});

void test("checkPathBoundary (CORR1 #16): a sibling directory that merely shares the root's name as a prefix is NOT contained (posix)", () => {
  const decision = checkPathBoundary("/safe/Project", "/safe/Project-Evil", "posix");
  assert.equal(decision.contained, false);
  assert.equal(decision.diagnostic.code, "PATH_ESCAPES_ROOT");
});

void test("checkPathBoundary (CORR1 #16): a sibling directory that merely shares the root's name as a prefix is NOT contained (win32)", () => {
  const decision = checkPathBoundary(
    String.raw`C:\safe\Project`,
    String.raw`C:\safe\Project-Evil`,
    "win32",
  );
  assert.equal(decision.contained, false);
});

void test("checkPathBoundary: an intra-root \"..\" that resolves back inside the root is contained", () => {
  const decision = checkPathBoundary(
    String.raw`C:\safe\app`,
    String.raw`C:\safe\app\textures\..\albedo.png`,
    "win32",
  );
  assert.equal(decision.contained, true);
});

void test("checkPathBoundary (CORR1 #17): a \"..\" chain that normalizes to escape the root is rejected", () => {
  const decision = checkPathBoundary(
    String.raw`C:\safe\app`,
    String.raw`C:\safe\app\..\..\etc\passwd`,
    "win32",
  );
  assert.equal(decision.contained, false);
  assert.equal(decision.diagnostic.code, "PATH_ESCAPES_ROOT");
});

void test("checkPathBoundary: a candidate exactly one level above the root (relative === \"..\") is rejected", () => {
  // Regression guard for the path.relative()-based algorithm: the literal
  // string ".." does not begin with ".." + separator, so this case must be
  // checked explicitly rather than relying on the prefix check alone.
  const decision = checkPathBoundary("/safe/app", "/safe", "posix");
  assert.equal(decision.contained, false);
});

void test("checkPathBoundary: a non-absolute root fails closed without consulting process.cwd()", () => {
  const decision = checkPathBoundary("relative/root", "/safe/app/file.txt", "posix");
  assert.equal(decision.contained, false);
  assert.equal(decision.diagnostic.code, "PATH_BOUNDARY_INPUT_NOT_ABSOLUTE");
});

void test("checkPathBoundary: a non-absolute candidate fails closed", () => {
  const decision = checkPathBoundary("/safe/app", "relative/file.txt", "posix");
  assert.equal(decision.contained, false);
  assert.equal(decision.diagnostic.code, "PATH_BOUNDARY_INPUT_NOT_ABSOLUTE");
});

void test("checkPathBoundary: a cross-drive Windows candidate is rejected, not misread via a bare prefix check", () => {
  // path.win32.relative() between two different drives returns the
  // absolute target path (there is no relative path between drives) — the
  // algorithm must recognize that as "not contained" via the explicit
  // isAbsolute(relative) check, not accidentally treat it as safe.
  const decision = checkPathBoundary(String.raw`C:\safe\app`, String.raw`D:\safe\app\file.txt`, "win32");
  assert.equal(decision.contained, false);
});

void test("checkPathBoundary: win32 and posix flavors are evaluated independently of the host OS", () => {
  // These assertions hold regardless of which OS actually executes the
  // test, because the flavor is explicit rather than derived from the
  // host platform.
  const win32Decision = checkPathBoundary(
    String.raw`C:\safe\app`,
    String.raw`C:\safe\app\textures\albedo.png`,
    "win32",
  );
  assert.equal(win32Decision.contained, true);

  const posixDecision = checkPathBoundary("/safe/app", "/safe/app/textures/albedo.png", "posix");
  assert.equal(posixDecision.contained, true);

  // A Windows-style absolute path is not absolute under the posix flavor,
  // so it fails closed rather than being silently reinterpreted.
  const mismatchedDecision = checkPathBoundary(
    String.raw`C:\safe\app`,
    String.raw`C:\safe\app\file.txt`,
    "posix",
  );
  assert.equal(mismatchedDecision.contained, false);
  assert.equal(mismatchedDecision.diagnostic.code, "PATH_BOUNDARY_INPUT_NOT_ABSOLUTE");
});

// ---------------------------------------------------------------------------
// checkPathBoundary — filesystem-root regressions (RSP-2C-CORR1 items
// 18-19) and Windows casing (item 20).
// ---------------------------------------------------------------------------

void test("checkPathBoundary (CORR1 #18): a POSIX filesystem root (\"/\") contains its direct child correctly", () => {
  const decision = checkPathBoundary("/", "/child/file.bin", "posix");
  assert.equal(decision.contained, true);
});

void test("checkPathBoundary (CORR1 #19): a Windows filesystem root (\"C:\\\\\") contains its direct child correctly", () => {
  const decision = checkPathBoundary("C:\\", "C:\\child\\file.bin", "win32");
  assert.equal(decision.contained, true);
});

void test("checkPathBoundary (CORR1 #20): Windows drive-letter and segment casing differences do not defeat containment", () => {
  // node:path's win32 flavor is verified (empirically, before writing this
  // test) to compare paths case-insensitively for `relative()`, matching
  // real Windows filesystem semantics. This test is host-OS independent:
  // it always uses the explicit win32 flavor.
  const decision = checkPathBoundary(
    String.raw`C:\Assets\Project`,
    String.raw`c:\assets\project\texture.png`,
    "win32",
  );
  assert.equal(decision.contained, true);
});

// ---------------------------------------------------------------------------
// evaluateResourceReference — the composed reference+root evaluation.
// RSP-2C-CORR1: this function can only ever upgrade a non-traversing
// relative-local reference to "allow". Every other kind stays "block",
// unconditionally, regardless of where it would resolve to.
// ---------------------------------------------------------------------------

void test("evaluate (CORR1 #9): a traversal-free relative reference composed with an absolute root is allowed", () => {
  const decision = evaluateResourceReference("textures/albedo.png", "/safe/app", "posix");
  assert.equal(decision.kind, "relative-local");
  assert.equal(decision.disposition, "allow");
  assert.equal(decision.diagnostic.code, "RESOURCE_REFERENCE_ALLOWED");
});

void test("evaluate (CORR1 #10): a relative traversal reference is blocked before any root is even consulted", () => {
  const decision = evaluateResourceReference("../secret.bin", "/safe/app", "posix");
  assert.equal(decision.disposition, "block");
  assert.equal(decision.diagnostic.code, "PATH_TRAVERSAL_SEGMENT");
});

void test("evaluate (CORR1 #11): an absolute-local reference resolving INSIDE the safe root is still blocked", () => {
  const decision = evaluateResourceReference(
    String.raw`C:\safe\app\textures\albedo.png`,
    String.raw`C:\safe\app`,
    "win32",
  );
  assert.equal(decision.kind, "absolute-local");
  assert.equal(decision.disposition, "block");
  assert.equal(decision.diagnostic.code, "ABSOLUTE_LOCAL_REFERENCE_DENIED");
});

void test("evaluate (CORR1 #12): a file:// reference resolving INSIDE the safe root is still blocked", () => {
  const decision = evaluateResourceReference(
    "file:///C:/safe/app/textures/albedo.png",
    String.raw`C:\safe\app`,
    "win32",
  );
  assert.equal(decision.kind, "file-url");
  assert.equal(decision.disposition, "block");
  assert.equal(decision.diagnostic.code, "FILE_URL_REFERENCE_DENIED");
});

void test("evaluate (CORR1 #13): a network-url reference is blocked, unchanged from classification", () => {
  const decision = evaluateResourceReference("https://example.com/a.png", "/safe/app", "posix");
  assert.equal(decision.kind, "network-url");
  assert.equal(decision.disposition, "block");
});

void test("evaluate: a file:// reference is returned exactly as classified, never silently resolved or allowed", () => {
  const classified = classifyResourceReference("file:///C:/app/dist/index.html");
  const evaluated = evaluateResourceReference(
    "file:///C:/app/dist/index.html",
    String.raw`C:\app\dist`,
    "win32",
  );
  assert.deepEqual(evaluated, classified);
});

void test("evaluate: an absolute-local reference is returned exactly as classified, never silently resolved or allowed", () => {
  const classified = classifyResourceReference(String.raw`C:\safe\app\file.txt`);
  const evaluated = evaluateResourceReference(String.raw`C:\safe\app\file.txt`, String.raw`C:\safe\app`, "win32");
  assert.deepEqual(evaluated, classified);
});

void test("evaluate: an invalid reference is blocked, unchanged from classification", () => {
  const decision = evaluateResourceReference("javascript:alert(1)", "/safe/app", "posix");
  assert.equal(decision.kind, "invalid");
  assert.equal(decision.disposition, "block");
});

void test("evaluate: a non-absolute root passed with an otherwise-valid relative reference fails closed", () => {
  const decision = evaluateResourceReference("textures/albedo.png", "relative/root", "posix");
  assert.equal(decision.disposition, "block");
  assert.equal(decision.diagnostic.code, "PATH_BOUNDARY_INPUT_NOT_ABSOLUTE");
});

// ---------------------------------------------------------------------------
// Section E regression: the RSP-2A renderer/preload security boundary.
// Originally (RSP-2C onward) this guarded preload.cts staying fully
// capability-empty. RSP-5 step 6 is the first increment whose explicit,
// reviewed job is to add exactly one narrow, documented capability
// (`window.retrostagePrep`) — see preload.cts's own doc comment and
// docs/security/RSP-2C_UNTRUSTED_INPUT_FILESYSTEM_BASELINE.md §3's
// 2026-09-20 update. These two tests now guard the NARROWED invariant:
// exactly one exposed world capability, under exactly this name, and the
// raw `ipcRenderer` object itself never handed to the renderer (which
// would let a compromised renderer send/listen on ANY IPC channel, not
// just this app's own two). Any future *unreviewed widening* of this
// surface still fails these tests immediately, same as before.
// ---------------------------------------------------------------------------

void test("Section E regression: preload.cts exposes exactly one narrow `retrostagePrep` capability", () => {
  const preloadPath = new URL("./preload.cts", import.meta.url);
  const source = readFileSync(preloadPath, "utf8");
  const exposeCalls = source.match(/contextBridge\.exposeInMainWorld\(/g) ?? [];
  assert.equal(exposeCalls.length, 1);
  assert.equal(source.includes('contextBridge.exposeInMainWorld("retrostagePrep",'), true);
});

void test("Section E regression: preload.cts never exposes the raw ipcRenderer object itself", () => {
  const preloadPath = new URL("./preload.cts", import.meta.url);
  const source = readFileSync(preloadPath, "utf8");
  // Strip `//` line comments first -- this file's own doc comment
  // discusses `ipcRenderer` in prose (e.g. "no raw `ipcRenderer` object
  // is ever exposed"), which would otherwise false-positive against the
  // code-only check below. preload.cts has no block comments and no
  // string literal containing "//", so a per-line strip is safe here.
  const codeOnly = source
    .split("\n")
    .map((line) => line.replace(/\/\/.*$/, ""))
    .join("\n")
    .replace(/const\s*\{\s*contextBridge,\s*ipcRenderer\s*\}\s*=\s*electron;/, "");
  // Every remaining use of `ipcRenderer` must be a method call
  // (ipcRenderer.invoke(...), ipcRenderer.on(...),
  // ipcRenderer.removeListener(...)) -- never the bare identifier itself
  // passed around as a value, which is what would hand the renderer the
  // whole ipcRenderer object rather than just the three narrow methods
  // this bridge calls on its behalf.
  assert.equal(/\bipcRenderer\b(?!\.\w)/.test(codeOnly), false);
});
