/**
 * RSP-3: canonical JSON value representation + deterministic canonical
 * serialization primitives for the Prep canonical data model.
 *
 * `RecipeOperation.parameters` (and a few other free-form fields in this
 * package) are typed as `JsonValue` rather than `unknown`/`any`: this
 * keeps the canonical model strictly data-oriented (no functions, no
 * class instances, no engine/runtime objects can ever enter it — see
 * docs/architecture/RSP-3_PREP_CANONICAL_DATA_FOUNDATION.md) while still
 * allowing recipe-operation-specific parameter shapes that this package
 * does not need to know about.
 *
 * `canonicalStringify` is a small, hand-written, dependency-free
 * canonical JSON serializer, deliberately not delegating to a
 * third-party library (RSP-3 introduces no new third-party dependency —
 * see §20 of the RSP-3 task). It differs from native `JSON.stringify` in
 * exactly the ways determinism requires:
 *  - object keys are sorted with a plain ordinal `Array#sort()` (never
 *    locale-aware, never dependent on insertion order or on whether a
 *    key happens to look like an array index — native JS objects
 *    reorder integer-like keys ahead of insertion order, which
 *    `canonicalStringify` deliberately does not inherit);
 *  - array element order is preserved exactly as given (arrays in this
 *    model are always meaningful ordered sequences, never treated as
 *    unordered sets);
 *  - `undefined`, functions, symbols, and non-finite numbers (`NaN`,
 *    `Infinity`) are rejected with a thrown `TypeError` rather than
 *    silently dropped or coerced to `null` the way `JSON.stringify`
 *    does.
 *
 * Both `isJsonValue` and `canonicalStringify` additionally fail closed on
 * the *prototype* of any object-typed value, not merely on
 * `typeof value === "object"` succeeding: only an ordinary plain object
 * (`Object.prototype`) or a deliberately-supported null-prototype plain
 * object (`Object.create(null)`) is accepted. Without this check,
 * `typeof value === "object"` plus `Object.entries(value)` happening to
 * succeed would silently admit `new Date()`, `new Map()`, `new Set()`,
 * `RegExp`, or any custom class instance as if it were an ordinary `{}` —
 * `Object.entries` on most of those either returns `[]` (so they would
 * serialize as an empty object) or, for a class instance, returns its own
 * enumerable fields (so it would serialize as if it were a plain record),
 * either way silently admitting a non-canonical runtime object into
 * canonical data. See RSP-3-CORR1 finding D.
 */

export type JsonValue =
  | string
  | number
  | boolean
  | null
  | readonly JsonValue[]
  | { readonly [key: string]: JsonValue };

/**
 * True only for an ordinary plain object (`Object.prototype`) or a
 * deliberately-supported null-prototype plain object
 * (`Object.create(null)`). Every other object prototype — `Date`, `Map`,
 * `Set`, `RegExp`, a custom class instance, anything else — is rejected.
 * This is the fail-closed check that keeps `isJsonValue`/
 * `canonicalStringify` from treating a non-plain runtime object as if it
 * were `{}` (or as if its own fields were plain JSON data) merely because
 * `typeof value === "object"`.
 */
function hasPlainObjectPrototype(value: object): boolean {
  const prototype: unknown = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}

/**
 * Best-effort structural runtime check that `value` is a valid
 * `JsonValue` (finite numbers only, no `undefined`, no functions/symbols,
 * no bigint, plain arrays/objects only — see `hasPlainObjectPrototype`).
 */
export function isJsonValue(value: unknown): value is JsonValue {
  if (value === null) {
    return true;
  }
  const valueType = typeof value;
  if (valueType === "string" || valueType === "boolean") {
    return true;
  }
  if (valueType === "number") {
    return Number.isFinite(value);
  }
  if (Array.isArray(value)) {
    return value.every((entry) => isJsonValue(entry));
  }
  if (valueType === "object" && hasPlainObjectPrototype(value as object)) {
    return Object.entries(value as Record<string, unknown>).every(
      ([key, entry]) => typeof key === "string" && isJsonValue(entry),
    );
  }
  return false;
}

/**
 * Serializes `value` to a deterministic canonical JSON string. Throws
 * `TypeError` if `value` (or any nested value) is not a valid
 * `JsonValue` — this is intentionally strict rather than
 * best-effort/lossy, since canonical serialization is meant to be a
 * stable, reproducible representation of exactly the data given.
 */
export function canonicalStringify(value: JsonValue): string {
  return stringifyCanonicalValue(value);
}

function stringifyCanonicalValue(value: JsonValue): string {
  if (value === null) {
    return "null";
  }

  const valueType = typeof value;

  if (valueType === "undefined") {
    throw new TypeError("canonicalStringify: undefined is not a supported JSON value.");
  }

  if (valueType === "boolean") {
    return value ? "true" : "false";
  }

  if (valueType === "number") {
    if (!Number.isFinite(value)) {
      throw new TypeError(
        "canonicalStringify: non-finite numbers (NaN/Infinity/-Infinity) are not supported.",
      );
    }
    return JSON.stringify(value);
  }

  if (valueType === "string") {
    return JSON.stringify(value);
  }

  if (Array.isArray(value)) {
    return `[${value.map((entry: JsonValue) => stringifyCanonicalValue(entry)).join(",")}]`;
  }

  if (valueType === "object") {
    if (!hasPlainObjectPrototype(value as object)) {
      throw new TypeError(
        "canonicalStringify: only plain JSON-compatible objects are supported " +
          "(rejected a non-plain-object prototype, e.g. Date/Map/Set/RegExp/class instance).",
      );
    }
    const record = value as { readonly [key: string]: JsonValue };
    // Object.entries (rather than Object.keys(record).map(key => record[key]))
    // avoids an indexed-access read of `record`, which under this
    // repository's `noUncheckedIndexedAccess` strict setting would type as
    // `JsonValue | undefined` even though every key here genuinely exists.
    const sortedEntries = Object.entries(record).sort(([a], [b]) =>
      a < b ? -1 : a > b ? 1 : 0,
    );
    const entries = sortedEntries.map(
      ([key, entry]) => `${JSON.stringify(key)}:${stringifyCanonicalValue(entry)}`,
    );
    return `{${entries.join(",")}}`;
  }

  throw new TypeError(`canonicalStringify: unsupported value type: ${valueType}`);
}

/**
 * Recursively freezes `value` (and, for plain objects/arrays, every
 * nested value) with `Object.freeze`, then returns it. Used at
 * construction time across this package's model factories to guarantee
 * that a returned canonical model value (or any nested group/array
 * within it) cannot be mutated after construction — snapshotting alone
 * is not sufficient, since a caller could otherwise still mutate a
 * nested array or group object in place.
 *
 * Does not attempt to freeze non-plain values (class instances,
 * functions) — this package's canonical models are plain
 * data (`JsonValue`-shaped, or plain objects/arrays of branded
 * primitives), so this is not a limitation in practice here.
 */
export function deepFreeze<T>(value: T): T {
  if (value === null || typeof value !== "object") {
    return value;
  }
  if (Object.isFrozen(value)) {
    return value;
  }
  if (Array.isArray(value)) {
    for (const entry of value) {
      deepFreeze(entry);
    }
  } else {
    for (const entry of Object.values(value as Record<string, unknown>)) {
      deepFreeze(entry);
    }
  }
  return Object.freeze(value);
}
