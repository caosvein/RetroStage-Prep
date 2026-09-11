/**
 * Branded, version-safe schema version representation (RSP-1C).
 *
 * `SchemaVersion` is a plain, JSON-serializable `{ kind, major, minor,
 * patch }` record at runtime. The brand is enforced at compile time only,
 * via `schemaVersionBrand` below: a module-private `unique symbol` used as
 * a phantom property on the interface. No code outside this module can
 * name that symbol, so a hand-written `{ kind: "SchemaVersion", major,
 * minor, patch }` object literal is *not* assignable to `SchemaVersion` —
 * only {@link createSchemaVersion} (which asserts the brand once its
 * inputs are validated) or a value narrowed through {@link
 * isSchemaVersion} can produce one. The phantom property is never assigned
 * at runtime and never appears in `JSON.stringify` output.
 */

declare const schemaVersionBrand: unique symbol;

export interface SchemaVersion {
  readonly kind: "SchemaVersion";
  readonly major: number;
  readonly minor: number;
  readonly patch: number;
  readonly [schemaVersionBrand]: true;
}

function isNonNegativeInteger(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= 0;
}

/**
 * Validates and constructs a {@link SchemaVersion} from its numeric parts.
 *
 * Throws a `TypeError` if `major`, `minor`, or `patch` is not a
 * non-negative integer.
 */
export function createSchemaVersion(major: number, minor: number, patch: number): SchemaVersion {
  if (
    !isNonNegativeInteger(major) ||
    !isNonNegativeInteger(minor) ||
    !isNonNegativeInteger(patch)
  ) {
    throw new TypeError(
      `Invalid SchemaVersion (${String(major)}.${String(minor)}.${String(patch)}): ` +
        "major, minor, and patch must each be a non-negative integer.",
    );
  }
  // The returned object is the plain, JSON-visible shape — it deliberately
  // does not (and must not) carry the `schemaVersionBrand` property at
  // runtime. The cast is the one authorized place that asserts the
  // compile-time brand, now that the inputs above are validated.
  return { kind: "SchemaVersion", major, minor, patch } as SchemaVersion;
}

/**
 * Runtime type guard for {@link SchemaVersion} — validates the shape of an
 * unknown value (e.g. one just parsed from JSON) rather than trusting a
 * type assertion.
 */
export function isSchemaVersion(value: unknown): value is SchemaVersion {
  if (typeof value !== "object" || value === null) {
    return false;
  }
  const candidate = value as Record<string, unknown>;
  return (
    candidate.kind === "SchemaVersion" &&
    isNonNegativeInteger(candidate.major) &&
    isNonNegativeInteger(candidate.minor) &&
    isNonNegativeInteger(candidate.patch)
  );
}

/** Formats a {@link SchemaVersion} as `"<major>.<minor>.<patch>"`. */
export function schemaVersionToString(version: SchemaVersion): string {
  return `${String(version.major)}.${String(version.minor)}.${String(version.patch)}`;
}

/**
 * Compares two {@link SchemaVersion} values.
 *
 * Returns a negative number if `a` is older than `b`, zero if equal, and a
 * positive number if `a` is newer than `b` — suitable for
 * `Array.prototype.sort`.
 */
export function compareSchemaVersions(a: SchemaVersion, b: SchemaVersion): number {
  return a.major - b.major || a.minor - b.minor || a.patch - b.patch;
}
