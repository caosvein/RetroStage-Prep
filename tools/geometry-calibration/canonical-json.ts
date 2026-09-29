/**
 * Canonical JSON and hashing helpers for the RSP-6G-A harness.
 *
 * Rules (mirroring the CORR1 evidence-format rules, section I and the
 * "numbers serialize as canonical JSON with non-finite values rejected
 * and derived numbers rounded to a documented precision" carry-forward):
 *
 * - object keys are sorted by UTF-16 code unit order;
 * - `undefined` object members are omitted; `undefined` array members,
 *   non-finite numbers, bigint, functions and symbols are REJECTED;
 * - negative zero is written as `0`;
 * - no whitespace unless an indent is requested (indented output is for
 *   human reading only and is never hashed).
 *
 * Hashing: SHA-256 via `node:crypto`. Typed-array hashing hashes the raw
 * element bytes in the platform's native byte order. Node's supported
 * platforms are all little-endian, but the harness makes no cross-platform
 * bitwise claim (see the design document).
 */
import { createHash } from "node:crypto";

export type CanonicalJsonValue =
  | null
  | boolean
  | number
  | string
  | readonly CanonicalJsonValue[]
  | { readonly [key: string]: CanonicalJsonValue | undefined };

export class CanonicalJsonError extends Error {
  public constructor(message: string) {
    super(message);
    this.name = "CanonicalJsonError";
  }
}

function writeValue(value: unknown, path: string, indent: number, depth: number): string {
  if (value === null) return "null";
  if (typeof value === "boolean") return value ? "true" : "false";
  if (typeof value === "number") {
    if (!Number.isFinite(value)) {
      throw new CanonicalJsonError(`non-finite number at ${path}`);
    }
    return Object.is(value, -0) ? "0" : JSON.stringify(value);
  }
  if (typeof value === "string") return JSON.stringify(value);
  if (Array.isArray(value)) {
    const items = value as readonly unknown[];
    const rendered = items.map((item, index) => {
      if (item === undefined) {
        throw new CanonicalJsonError(`undefined array member at ${path}[${String(index)}]`);
      }
      return writeValue(item, `${path}[${String(index)}]`, indent, depth + 1);
    });
    if (rendered.length === 0) return "[]";
    if (indent === 0) return `[${rendered.join(",")}]`;
    const pad = " ".repeat(indent * (depth + 1));
    const closePad = " ".repeat(indent * depth);
    return `[\n${rendered.map((entry) => `${pad}${entry}`).join(",\n")}\n${closePad}]`;
  }
  if (typeof value === "object") {
    const prototype: unknown = Object.getPrototypeOf(value);
    if (prototype !== Object.prototype && prototype !== null) {
      throw new CanonicalJsonError(`non-plain object (${Object.prototype.toString.call(value)}) at ${path}`);
    }
    const record = value as { readonly [key: string]: unknown };
    const keys = Object.keys(record).sort();
    const parts: string[] = [];
    for (const key of keys) {
      const member = record[key];
      if (member === undefined) continue;
      const rendered = writeValue(member, `${path}.${key}`, indent, depth + 1);
      parts.push(indent === 0 ? `${JSON.stringify(key)}:${rendered}` : `${JSON.stringify(key)}: ${rendered}`);
    }
    if (parts.length === 0) return "{}";
    if (indent === 0) return `{${parts.join(",")}}`;
    const pad = " ".repeat(indent * (depth + 1));
    const closePad = " ".repeat(indent * depth);
    return `{\n${parts.map((entry) => `${pad}${entry}`).join(",\n")}\n${closePad}}`;
  }
  throw new CanonicalJsonError(`unsupported value type ${typeof value} at ${path}`);
}

/** Canonical JSON text. `indent` > 0 is for human-readable output only. */
export function canonicalJsonStringify(value: unknown, indent = 0): string {
  return writeValue(value, "$", indent, 0);
}

export function sha256Hex(bytes: Uint8Array | string): string {
  return createHash("sha256").update(bytes).digest("hex");
}

/** SHA-256 of the canonical (unindented) JSON text. */
export function sha256OfCanonicalJson(value: unknown): string {
  return sha256Hex(canonicalJsonStringify(value));
}

/** SHA-256 of a typed array's raw element bytes (native byte order). */
export function sha256OfTypedArray(array: Float32Array | Uint32Array | Uint16Array | Uint8Array | Int16Array | Int8Array): string {
  return sha256Hex(new Uint8Array(array.buffer, array.byteOffset, array.byteLength));
}

/** Round a derived number to a documented number of decimal places (default 6). Non-finite input throws. */
export function roundDerived(value: number, decimals = 6): number {
  if (!Number.isFinite(value)) {
    throw new CanonicalJsonError("cannot round a non-finite number");
  }
  const factor = 10 ** decimals;
  const rounded = Math.round(value * factor) / factor;
  return Object.is(rounded, -0) ? 0 : rounded;
}
