import assert from "node:assert/strict";
import { test } from "node:test";

import {
  decideNavigation,
  decidePermissionCheck,
  decidePermissionRequest,
  decideWindowOpen,
} from "./security-policy.ts";

// ---------------------------------------------------------------------------
// Navigation policy — development mode (Vite dev server origin).
// ---------------------------------------------------------------------------

void test("navigation: expected development application origin is accepted", () => {
  const decision = decideNavigation("http://localhost:5173/", {
    devServerOrigin: "http://localhost:5173",
  });
  assert.equal(decision.allow, true);
});

void test("navigation: a different path on the same development origin is accepted", () => {
  const decision = decideNavigation("http://localhost:5173/some/deep/route", {
    devServerOrigin: "http://localhost:5173",
  });
  assert.equal(decision.allow, true);
});

void test("navigation: cross-origin https navigation is rejected in development mode", () => {
  const decision = decideNavigation("https://example.com/", {
    devServerOrigin: "http://localhost:5173",
  });
  assert.equal(decision.allow, false);
});

void test("navigation: a different port on the same host is rejected (not a string-prefix match)", () => {
  const decision = decideNavigation("http://localhost:9999/", {
    devServerOrigin: "http://localhost:5173",
  });
  assert.equal(decision.allow, false);
});

void test("navigation: a hostname that merely starts with the trusted host is rejected", () => {
  // Regression guard for naive string-prefix checks: "localhost.evil.example"
  // is a distinct hostname from "localhost", even though a `.startsWith()`
  // check against "http://localhost" would wrongly accept it.
  const decision = decideNavigation("http://localhost.evil.example:5173/", {
    devServerOrigin: "http://localhost:5173",
  });
  assert.equal(decision.allow, false);
});

void test("navigation: userinfo-prefixed host confusion is rejected", () => {
  // "http://localhost:5173@evil.example/" parses with hostname "evil.example"
  // and userinfo "localhost:5173" — a naive prefix check on the raw string
  // would be fooled; structural hostname comparison is not.
  const decision = decideNavigation("http://localhost:5173@evil.example/", {
    devServerOrigin: "http://localhost:5173",
  });
  assert.equal(decision.allow, false);
});

// ---------------------------------------------------------------------------
// Navigation policy — production mode (file:// application document).
// ---------------------------------------------------------------------------

void test("navigation: the loaded production application document is accepted", () => {
  const decision = decideNavigation("file:///app/dist/renderer/index.html", {
    productionDocumentUrl: "file:///app/dist/renderer/index.html",
  });
  assert.equal(decision.allow, true);
});

void test("navigation: an unexpected file:// path is rejected in production-style behavior", () => {
  // Two distinct file:// URLs must never be treated as "same-origin" merely
  // because URL.origin serializes file: URLs as the opaque string "null".
  const decision = decideNavigation("file:///etc/passwd", {
    productionDocumentUrl: "file:///app/dist/renderer/index.html",
  });
  assert.equal(decision.allow, false);
});

void test("navigation: http(s) navigation is rejected in production mode", () => {
  const decision = decideNavigation("https://example.com/", {
    productionDocumentUrl: "file:///app/dist/renderer/index.html",
  });
  assert.equal(decision.allow, false);
});

void test("navigation: a production file:// target with malformed (non-UTF-8) percent-encoding fails closed without throwing (RSP-2A-CORR1)", () => {
  // "%80" is a syntactically valid percent-encoded octet (new URL() accepts
  // it unchanged), but it is not valid UTF-8 on its own, so
  // decodeURIComponent() throws "URI malformed" on it. The policy must
  // never let that exception escape — it must return a normal DENY.
  assert.doesNotThrow(() => {
    const decision = decideNavigation("file:///%80", {
      productionDocumentUrl: "file:///app/dist/renderer/index.html",
    });
    assert.equal(decision.allow, false);
  });
});

void test("navigation: a production file:// target with a different host but the same pathname is rejected (RSP-2A-CORR1)", () => {
  // "file://evil/app/dist/renderer/index.html" and
  // "file:///app/dist/renderer/index.html" share the identical pathname
  // ("/app/dist/renderer/index.html") but resolve to different file://
  // hosts (an empty/local host vs. "evil", i.e. a UNC/network-style
  // location). The host must be treated as part of the document's
  // identity, so this must be denied even though the pathname matches.
  const decision = decideNavigation("file://evil/app/dist/renderer/index.html", {
    productionDocumentUrl: "file:///app/dist/renderer/index.html",
  });
  assert.equal(decision.allow, false);
});

// ---------------------------------------------------------------------------
// Navigation policy — malformed/unsupported input fails closed.
// ---------------------------------------------------------------------------

void test("navigation: an unparseable target URL fails closed", () => {
  const decision = decideNavigation("::not-a-valid-url::", {
    devServerOrigin: "http://localhost:5173",
  });
  assert.equal(decision.allow, false);
});

void test("navigation: an unsupported scheme (javascript:) fails closed in development mode", () => {
  const decision = decideNavigation("javascript:alert(1)", {
    devServerOrigin: "http://localhost:5173",
  });
  assert.equal(decision.allow, false);
});

void test("navigation: an unsupported scheme (javascript:) fails closed in production mode", () => {
  const decision = decideNavigation("javascript:alert(1)", {
    productionDocumentUrl: "file:///app/dist/renderer/index.html",
  });
  assert.equal(decision.allow, false);
});

void test("navigation: no configured application location fails closed", () => {
  const decision = decideNavigation("http://localhost:5173/", {});
  assert.equal(decision.allow, false);
});

// ---------------------------------------------------------------------------
// Permission request / check policy — default deny.
// ---------------------------------------------------------------------------

void test("permission request policy defaults to DENY for a representative set of privileged permissions", () => {
  for (const permission of [
    "camera",
    "microphone",
    "geolocation",
    "notifications",
    "midi",
    "midiSysex",
    "clipboard-read",
    "display-capture",
    "some-unknown-future-permission",
  ]) {
    assert.equal(decidePermissionRequest(permission), "denied");
  }
});

void test("permission check policy defaults to DENY for a representative set of privileged permissions", () => {
  for (const permission of [
    "camera",
    "microphone",
    "geolocation",
    "notifications",
    "midi",
    "midiSysex",
    "clipboard-read",
    "display-capture",
    "some-unknown-future-permission",
  ]) {
    assert.equal(decidePermissionCheck(permission), "denied");
  }
});

// ---------------------------------------------------------------------------
// Window-open policy — default deny.
// ---------------------------------------------------------------------------

void test("window-open policy defaults to DENY regardless of the requested target", () => {
  for (const url of [
    "http://localhost:5173/popup",
    "https://example.com/",
    "file:///etc/passwd",
    "about:blank",
    "::not-a-valid-url::",
  ]) {
    assert.equal(decideWindowOpen(url), "deny");
  }
});
