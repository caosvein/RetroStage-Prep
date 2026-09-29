/**
 * Test category: canonical serialization and hashing (the basis of every
 * logical digest in the harness).
 */
import assert from "node:assert/strict";
import { test } from "node:test";

import { CanonicalJsonError, canonicalJsonStringify, roundDerived, sha256Hex, sha256OfCanonicalJson, sha256OfTypedArray } from "./canonical-json.ts";

void test("object keys are sorted and output is unindented", () => {
  assert.equal(canonicalJsonStringify({ b: 1, a: { d: [3, 2], c: "x" } }), '{"a":{"c":"x","d":[3,2]},"b":1}');
});

void test("key order does not change the digest", () => {
  assert.equal(sha256OfCanonicalJson({ x: 1, y: [1, { q: 1, p: 2 }] }), sha256OfCanonicalJson({ y: [1, { p: 2, q: 1 }], x: 1 }));
});

void test("undefined members are omitted; -0 is written as 0", () => {
  assert.equal(canonicalJsonStringify({ a: undefined, b: -0 }), '{"b":0}');
});

void test("non-finite numbers, undefined array members, bigint and functions are rejected", () => {
  assert.throws(() => canonicalJsonStringify({ a: Number.NaN }), CanonicalJsonError);
  assert.throws(() => canonicalJsonStringify([Number.POSITIVE_INFINITY]), CanonicalJsonError);
  assert.throws(() => canonicalJsonStringify([undefined]), CanonicalJsonError);
  assert.throws(() => canonicalJsonStringify({ a: 1n }), CanonicalJsonError);
  assert.throws(() => canonicalJsonStringify({ a: () => 1 }), CanonicalJsonError);
});

void test("non-plain objects (typed arrays, Map, class instances) are rejected instead of silently hashed as {}", () => {
  class Box {
    public readonly value = 1;
  }
  assert.throws(() => canonicalJsonStringify({ a: new Float32Array(2) }), CanonicalJsonError);
  assert.throws(() => canonicalJsonStringify({ a: new Map() }), CanonicalJsonError);
  assert.throws(() => canonicalJsonStringify({ a: new Box() }), CanonicalJsonError);
  assert.equal(canonicalJsonStringify(Object.assign(Object.create(null) as object, { k: 1 })), '{"k":1}');
});

void test("indented output is for reading only and parses back to the same value", () => {
  const value = { a: [1, 2, { b: "c" }], d: null };
  assert.deepEqual(JSON.parse(canonicalJsonStringify(value, 2)), value);
});

void test("sha256Hex matches the SHA-256 test vector for 'abc'", () => {
  assert.equal(sha256Hex("abc"), "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
});

void test("typed-array digests hash the element bytes and are sensitive to a one-bit change", () => {
  const a = new Float32Array([1, 2, 3]);
  const b = new Float32Array([1, 2, 3]);
  const c = new Float32Array([1, 2, 3.0000002]);
  assert.equal(sha256OfTypedArray(a), sha256OfTypedArray(b));
  assert.notEqual(sha256OfTypedArray(a), sha256OfTypedArray(c));
  const view = new Float32Array(new Float32Array([9, 1, 2, 3]).buffer, 4, 3);
  assert.equal(sha256OfTypedArray(view), sha256OfTypedArray(a), "a view with a byte offset hashes only its own elements");
});

void test("roundDerived rounds to the documented precision and rejects non-finite input", () => {
  assert.equal(roundDerived(1.23456789), 1.234568);
  assert.equal(roundDerived(-0.0000001), 0);
  assert.equal(roundDerived(2.5, 0), 3);
  assert.throws(() => roundDerived(Number.NaN), CanonicalJsonError);
});
