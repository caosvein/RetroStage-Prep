// RetroStage Prep — Electron main-process security policy (RSP-2A).
//
// Pure, Electron-free policy functions for the security boundary hardening
// introduced in RSP-2A (Source 14: renderer isolation, narrow preload/main
// boundary, navigation restrictions, external-link/window handling,
// permission minimization, untrusted content, safe failure). Keeping the
// decision logic here — rather than scattering ad-hoc checks through
// main.ts — makes it a small, deterministic policy boundary that can be
// exercised directly by `node --test` without launching Electron. main.ts
// wires these decisions to the actual Electron APIs
// (webContents.setWindowOpenHandler, the "will-navigate" event, and the
// session permission handlers).
//
// Every function here fails closed: a parse failure, an unrecognized
// scheme, or any ambiguity is treated as a denial, never as an allowance.

/**
 * The application's own loaded location, as known by the main process at
 * window-creation time. Exactly one field is populated for a given launch
 * (development XOR production) — both are optional on one type so callers
 * pass whichever applies without a separate type per mode.
 */
export interface AppLocation {
  /** Development Vite dev server origin, e.g. "http://localhost:5173". Absent in production. */
  readonly devServerOrigin?: string;
  /** Production application document location — the exact file:// URL of the built index.html. Absent in development. */
  readonly productionDocumentUrl?: string;
}

export type NavigationDecision =
  | { readonly allow: true }
  | { readonly allow: false; readonly reason: string };

const ALLOW_NAVIGATION: NavigationDecision = { allow: true };

function denyNavigation(reason: string): NavigationDecision {
  return { allow: false, reason };
}

/**
 * Decides whether a requested top-level navigation should be permitted,
 * given the application's known location.
 *
 * Fails closed on any parse failure, scheme mismatch, or host/path
 * mismatch. Deliberately does not compare `URL.origin` for file:// targets:
 * per the WHATWG URL spec, file:// URLs have an opaque origin that
 * serializes as the literal string "null", so two unrelated file:// URLs
 * would incorrectly appear "same-origin" under an origin comparison.
 * Production file:// navigation is instead constrained explicitly by both
 * the file URL's hostname (RSP-2A-CORR1: a different file:// host — e.g. a
 * UNC/network location — must never be treated as the local application
 * document merely because its pathname matches) and its pathname, compared
 * using the URL parser's own serialized `pathname` string directly rather
 * than `decodeURIComponent()`. The serialized form is already sufficient
 * for exact-identity comparison, and decoding is deliberately avoided
 * (RSP-2A-CORR1): a syntactically valid URL can still carry a pathname
 * whose percent-encoding is not valid UTF-8 (e.g. a lone continuation byte
 * such as "%80"), which `decodeURIComponent()` throws on — an exception
 * that would otherwise escape this function instead of being reported as a
 * normal denial.
 */
export function decideNavigation(
  targetUrl: string,
  appLocation: AppLocation,
): NavigationDecision {
  let target: URL;
  try {
    target = new URL(targetUrl);
  } catch {
    return denyNavigation("unparseable navigation target");
  }

  if (appLocation.devServerOrigin !== undefined) {
    let devOrigin: URL;
    try {
      devOrigin = new URL(appLocation.devServerOrigin);
    } catch {
      return denyNavigation("unparseable development origin");
    }
    if (target.protocol !== devOrigin.protocol) {
      return denyNavigation("navigation scheme differs from the development origin");
    }
    if (target.hostname !== devOrigin.hostname) {
      return denyNavigation("navigation host differs from the development origin");
    }
    if (target.port !== devOrigin.port) {
      return denyNavigation("navigation port differs from the development origin");
    }
    return ALLOW_NAVIGATION;
  }

  if (appLocation.productionDocumentUrl !== undefined) {
    let doc: URL;
    try {
      doc = new URL(appLocation.productionDocumentUrl);
    } catch {
      return denyNavigation("unparseable production document location");
    }
    if (target.protocol !== "file:" || doc.protocol !== "file:") {
      return denyNavigation(
        "production navigation is restricted to the loaded file:// application document",
      );
    }
    // RSP-2A-CORR1 (blocker 2): the file URL host is part of the document's
    // identity. Without this check, "file:///app/index.html" and
    // "file://evil/app/index.html" would appear equivalent at the pathname
    // level. A different (including non-empty/UNC-style) host must deny.
    if (target.hostname !== doc.hostname) {
      return denyNavigation(
        "navigation target file:// host differs from the loaded application document",
      );
    }
    // RSP-2A-CORR1 (blocker 1): compare the URL parser's own serialized
    // pathname directly. It is already sufficient for exact-identity
    // comparison, and — unlike `decodeURIComponent()` — never throws, so a
    // syntactically valid but non-UTF-8 percent-encoded pathname still
    // resolves to a normal denial instead of an exception escaping this
    // function.
    if (target.pathname !== doc.pathname) {
      return denyNavigation("navigation target is not the loaded application document");
    }
    return ALLOW_NAVIGATION;
  }

  return denyNavigation("no known application location configured");
}

export type PermissionDecision = "granted" | "denied";

/**
 * Default-deny policy for `session.setPermissionRequestHandler`. This
 * shell's current product requirements need no privileged browser
 * permission (camera, microphone, geolocation, notifications, MIDI,
 * clipboard-read, display capture, or similar), so every request is denied
 * unconditionally. Extend this only when a real, proven application
 * requirement introduces a specific permission need.
 */
export function decidePermissionRequest(_permission: string): PermissionDecision {
  return "denied";
}

/**
 * Default-deny policy for `session.setPermissionCheckHandler`. Same
 * rationale as {@link decidePermissionRequest}: no permission is granted.
 */
export function decidePermissionCheck(_permission: string): PermissionDecision {
  return "denied";
}

export type WindowOpenDecision = "deny";

/**
 * Default-deny policy for `webContents.setWindowOpenHandler`. No
 * renderer-initiated `window.open()` or `target="_blank"` request may
 * create another BrowserWindow in this shell, and this slice introduces no
 * `shell.openExternal` behavior — external URLs are never opened
 * automatically.
 */
export function decideWindowOpen(_targetUrl: string): WindowOpenDecision {
  return "deny";
}
