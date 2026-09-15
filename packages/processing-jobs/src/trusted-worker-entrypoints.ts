/**
 * Trusted worker entrypoint boundary (RSP-2D-CORR1, hardened under
 * RSP-2D-CORR2).
 *
 * A processing job's payload must never be able to select arbitrary,
 * executable worker code. `ProcessingJobRunner` is constructed once with an
 * immutable, pre-validated collection of trusted internal worker module
 * URLs — built here, by trusted host/application code, before any job is
 * started. A job later selects one of these entrypoints BY NAME
 * (`StartProcessingJobOptions.workerEntrypoint`, see runner.ts); it can
 * never supply a raw URL of its own.
 *
 * Every candidate URL is validated at REGISTRATION time (i.e. when trusted
 * host code calls {@link createTrustedWorkerEntrypoints}), not at
 * job-start time: an invalid entrypoint can never even enter the
 * collection, so it can never reach `new Worker(...)` under any code path.
 * Only local `file:` module URLs are accepted. Every other scheme —
 * including but not limited to `data:`, `http:`, `https:`, `javascript:`,
 * and `node:` — is rejected, as is a `file:` URL naming a non-local host
 * (e.g. a UNC path).
 *
 * CORR2 hardening — immutable canonical storage: the original
 * implementation stored validated `URL` objects directly and called
 * `Object.freeze()` on the containing record. That freezes only the
 * CONTAINING record — a `URL` instance's own internal state (`href`,
 * `protocol`, `host`, `pathname`, ...) remains mutable even after the
 * object holding it is frozen, and the registry retained the caller's own
 * `URL` object by reference. A URL could therefore pass registration
 * validation and later be mutated, through another reference the caller
 * still held, into something that was never validated — and the runner
 * would hand that mutated object straight to `new Worker(...)` without
 * repeating validation.
 *
 * This is fixed by never retaining a caller-owned `URL` object at all:
 * each accepted URL is immediately snapshotted into its canonical `href`
 * STRING at registration time, and only that immutable string is stored.
 * Strings are themselves immutable in JavaScript, so once a value is in
 * the registry, nothing the caller does to its original `URL` object can
 * ever change it. When a job is started, the runner (runner.ts)
 * reconstructs a fresh `URL` from that stored string — never from a
 * retained object. `Object.freeze()` on a `URL` object is deliberately
 * NOT relied on anywhere in this module: it would not have made the
 * URL's internal state immutable.
 *
 * CORR2 hardening — own-property-safe lookup: the registry's internal
 * storage is a null-prototype object (`Object.create(null)`), so a lookup
 * for an inherited `Object.prototype` name (`"toString"`, `"constructor"`,
 * `"__proto__"`, ...) can never resolve to anything other than `undefined`
 * — there is no prototype chain to fall back to. The runner additionally
 * guards every lookup with `Object.hasOwn()` before reading, as a second,
 * independent layer of the same guarantee; an inherited name is always
 * treated exactly like any other unregistered entrypoint
 * (`UNKNOWN_WORKER_ENTRYPOINT`), never as a value that could reach
 * `new Worker(...)`.
 *
 * The public {@link TrustedWorkerEntrypoints} type is intentionally
 * opaque, branded with a module-private `unique symbol`: an ordinary
 * hand-crafted `Record<string, string>` object literal is NOT structurally
 * assignable to it, however it is shaped, so
 * {@link createTrustedWorkerEntrypoints} remains the only supported way to
 * produce one — callers cannot construct a trusted registry that bypassed
 * validation just by shaping an object correctly.
 */

const REJECTED_SCHEME_EXAMPLES = ["data:", "http:", "https:", "javascript:", "node:"] as const;

export interface TrustedWorkerEntrypointValidationResult {
  readonly valid: boolean;
  readonly reason?: string;
}

/**
 * Validates that `url` is an acceptable trusted worker entrypoint: a local
 * `file:` module URL only. Every other scheme, and every non-local `file:`
 * host, is rejected.
 */
export function validateTrustedWorkerEntrypointUrl(
  url: URL,
): TrustedWorkerEntrypointValidationResult {
  if (url.protocol !== "file:") {
    return {
      valid: false,
      reason: `Trusted worker entrypoints must use the "file:" URL scheme; received "${url.protocol}" (rejected schemes include ${REJECTED_SCHEME_EXAMPLES.join(", ")}).`,
    };
  }
  if (url.hostname !== "" && url.hostname !== "localhost") {
    return {
      valid: false,
      reason: `Trusted worker entrypoints must reference a local file (no remote/UNC host); received host "${url.hostname}".`,
    };
  }
  return { valid: true };
}

declare const trustedWorkerEntrypointsBrand: unique symbol;

/**
 * The registry's own internal shape: an immutable, name-keyed collection of
 * canonical `URL.href` strings (never `URL` objects — see the module doc
 * comment). Not exported: the public {@link TrustedWorkerEntrypoints} type
 * below adds an opaque brand on top of this shape so only
 * {@link createTrustedWorkerEntrypoints} can legitimately produce a value
 * of the exported type.
 */
interface TrustedWorkerEntrypointsData {
  readonly [entrypointId: string]: string;
}

/**
 * An immutable, name-keyed collection of pre-validated trusted worker
 * entrypoints, storing canonical `href` strings (not `URL` objects — see
 * the module doc comment for why). Opaque and branded: an ordinary
 * `Record<string, string>` object literal does NOT satisfy this type,
 * however it is shaped — `createTrustedWorkerEntrypoints()` is the only
 * supported way to produce one, so a value of this type is always known to
 * have passed registration validation.
 */
export type TrustedWorkerEntrypoints = TrustedWorkerEntrypointsData & {
  readonly [trustedWorkerEntrypointsBrand]: true;
};

/**
 * Builds an immutable {@link TrustedWorkerEntrypoints} collection from a
 * name -> URL map, validating every URL eagerly and snapshotting each
 * accepted URL into its canonical, immutable `href` string — never
 * retaining the caller's own `URL` object (see the module doc comment).
 * Throws a `TypeError` immediately if ANY entry fails validation — an
 * invalid entrypoint never becomes part of the trusted collection a
 * `ProcessingJobRunner` can select from (see runner.ts).
 *
 * Intended to be called once, by trusted host/application startup code,
 * before any `ProcessingJobRunner` is constructed or any job is started.
 */
export function createTrustedWorkerEntrypoints(
  entries: Readonly<Record<string, URL>>,
): TrustedWorkerEntrypoints {
  // Null-prototype target: an entry named "toString", "constructor",
  // "__proto__", etc. becomes an ordinary own data property here, never a
  // prototype-chain interaction, and a later lookup for an unregistered
  // inherited name can never resolve to anything but undefined (see
  // runner.ts, which additionally guards with Object.hasOwn()).
  const canonical: Record<string, string> = Object.create(null) as Record<string, string>;

  for (const [entrypointId, url] of Object.entries(entries)) {
    const validation = validateTrustedWorkerEntrypointUrl(url);
    if (!validation.valid) {
      throw new TypeError(
        `Trusted worker entrypoint "${entrypointId}" was rejected: ${validation.reason ?? "invalid URL."}`,
      );
    }
    // Snapshot into the canonical, immutable href STRING. The caller's
    // `url` object itself is never retained: nothing they do to it after
    // this point can affect what was registered.
    canonical[entrypointId] = url.href;
  }

  return Object.freeze(canonical) as TrustedWorkerEntrypoints;
}
