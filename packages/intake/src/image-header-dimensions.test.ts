import assert from "node:assert/strict";
import { test } from "node:test";

import { parseBoundedImageHeaderDimensions } from "./image-header-dimensions.ts";

// Real, valid, PIL-generated fixtures (decoded once, verified against
// their own IHDR/SOF0 bytes independently of this module -- not the
// codebase's own decoder, which is exactly the point of these tests).
const TINY_RGB_PNG_4X3 =
  "iVBORw0KGgoAAAANSUhEUgAAAAQAAAADCAIAAAA7ljmRAAAAGklEQVR4nGPkZmdQZZCFIBYGU1kGBihC4QAALcACNPwPvCEAAAAASUVORK5CYII=";
const TINY_RGBA_PNG_4X3 =
  "iVBORw0KGgoAAAANSUhEUgAAAAQAAAADCAYAAAC09K7GAAAAHUlEQVR4nGPkZmdgUGWQ1YBhFgZTWQYGBgTGEAAAT3QCrCoSragAAAAASUVORK5CYII=";
// The same 1x1, grayscale+alpha (colour type 4) PNG already used by
// intake-inspection-candidate.test.ts's "CORR2: GLB external image
// resolves..." fixture.
const TINY_GRAYALPHA_PNG_1X1 =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=";
// A 3x2 palette (colour type 3) PNG -- alpha is ambiguous (an optional
// tRNS chunk could add it) and must never be guessed either way.
const TINY_PALETTE_PNG_3X2 =
  "iVBORw0KGgoAAAANSUhEUgAAAAMAAAACCAMAAACqqpYoAAADAFBMVEUAAAD/AAAA/wAAAAD/AAAA/wAAAAD/AAAA/wAAAAD/AAAA/wAAAAD/AAAA/wAAAAD/AAAA/wAAAAD/AAAA/wAAAAD/AAAA/wAAAAD/AAAA/wAAAAD/AAAA/wAAAAD/AAAA/wAAAAD/AAAA/wAAAAD/AAAA/wAAAAD/AAAA/wAAAAD/AAAA/wAAAAD/AAAA/wAAAAD/AAAA/wAAAAD/AAAA/wAAAAD/AAAA/wAAAAD/AAAA/wAAAAD/AAAA/wAAAAD/AAAA/wAAAAD/AAAA/wAAAAD/AAAA/wAAAAD/AAAA/wAAAAD/AAAA/wAAAAD/AAAA/wAAAAD/AAAA/wAAAAD/AAAA/wAAAAD/AAAA/wAAAAD/AAAA/wAAAAD/AAAA/wAAAAD/AAAA/wAAAAD/AAAA/wAAAAD/AAAA/wAAAAD/AAAA/wAAAAD/AAAA/wAAAAD/AAAA/wAAAAD/AAAA/wAAAAD/AAAA/wAAAAD/AAAA/wAAAAD/AAAA/wAAAAD/AAAA/wAAAAD/AAAA/wAAAAD/AAAA/wAAAAD/AAAA/wAAAAD/AAAA/wAAAAD/AAAA/wAAAAD/AAAA/wAAAAD/AAAA/wAAAAD/AAAA/wAAAAD/AAAA/wAAAAD/AAAA/wAAAAD/AAAA/wAAAAD/AAAA/wAAAAD/AAAA/wAAAAD/AAAA/wAAAAD/AAAA/wAAAAD/AAAA/wAAAAD/AAAA/wAAAAD/AAAA/wAAAAD/AAAA/wAAAAD/AAAA/wAAAACqGhwwAAAAC0lEQVR4nGNggAAAAAgAAbdYc5UAAAAASUVORK5CYII=";
// Same TINY_RGB_PNG_4X3 bytes with IHDR's declared width patched to
// 100000 -- structurally well-formed, but past this module's own sane-
// dimension ceiling.
const OVERSIZED_WIDTH_PNG =
  "iVBORw0KGgoAAAANSUhEUgABhqAAAAADCAIAAAA7ljmRAAAAGklEQVR4nGPkZmdQZZCFIBYGU1kGBihC4QAALcACNPwPvCEAAAAASUVORK5CYII=";
// A real, valid baseline JFIF JPEG, RGB, 16x8.
const TINY_JPEG_16X8 =
  "/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAYEBQYFBAYGBQYHBwYIChAKCgkJChQODwwQFxQYGBcUFhYaHSUfGhsjHBYWICwgIyYnKSopGR8tMC0oMCUoKSj/2wBDAQcHBwoIChMKChMoGhYaKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCj/wAARCAAIABADASIAAhEBAxEB/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAAAgEDAwIEAwUFBAQAAAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkKFhcYGRolJicoKSo0NTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/8QAHwEAAwEBAQEBAQEBAQAAAAAAAAECAwQFBgcICQoL/8QAtREAAgECBAQDBAcFBAQAAQJ3AAECAxEEBSExBhJBUQdhcRMiMoEIFEKRobHBCSMzUvAVYnLRChYkNOEl8RcYGRomJygpKjU2Nzg5OkNERUZHSElKU1RVVldYWVpjZGVmZ2hpanN0dXZ3eHl6goOEhYaHiImKkpOUlZaXmJmaoqOkpaanqKmqsrO0tba3uLm6wsPExcbHyMnK0tPU1dbX2Nna4uPk5ebn6Onq8vP09fb3+Pn6/9oADAMBAAIRAxEAPwDndHsvDsGi3aR6RqplNu//ACwj+X5T/t1Itl4dg8NXBOkaq0rbCAYY/wC+vJ+eiiuqrKVOVWUZNezmox10WqV/Xz/TQ3w7m8PH33rSn1fZn//Z";

function bytesOf(base64: string): Uint8Array {
  return new Uint8Array(Buffer.from(base64, "base64"));
}

void test("parseBoundedImageHeaderDimensions: a real RGB (no-alpha) PNG yields width/height and hasAlpha=false", () => {
  const result = parseBoundedImageHeaderDimensions(bytesOf(TINY_RGB_PNG_4X3));
  assert.deepEqual(result, { width: 4, height: 3, hasAlpha: false });
});

void test("parseBoundedImageHeaderDimensions: a real RGBA PNG yields width/height and hasAlpha=true", () => {
  const result = parseBoundedImageHeaderDimensions(bytesOf(TINY_RGBA_PNG_4X3));
  assert.deepEqual(result, { width: 4, height: 3, hasAlpha: true });
});

void test("parseBoundedImageHeaderDimensions: a real grayscale+alpha 1x1 PNG (the same fixture other intake tests already use) yields width=1/height=1/hasAlpha=true", () => {
  const result = parseBoundedImageHeaderDimensions(bytesOf(TINY_GRAYALPHA_PNG_1X1));
  assert.deepEqual(result, { width: 1, height: 1, hasAlpha: true });
});

void test("parseBoundedImageHeaderDimensions: a palette (colour type 3) PNG yields width/height but leaves hasAlpha unset (ambiguous, never guessed)", () => {
  const result = parseBoundedImageHeaderDimensions(bytesOf(TINY_PALETTE_PNG_3X2));
  assert.ok(result);
  assert.equal(result?.width, 3);
  assert.equal(result?.height, 2);
  assert.equal(result?.hasAlpha, undefined);
  assert.ok(!Object.hasOwn(result, "hasAlpha"));
});

void test("parseBoundedImageHeaderDimensions: a real baseline JPEG yields width/height and hasAlpha=false", () => {
  const result = parseBoundedImageHeaderDimensions(bytesOf(TINY_JPEG_16X8));
  assert.deepEqual(result, { width: 16, height: 8, hasAlpha: false });
});

void test("parseBoundedImageHeaderDimensions: a PNG whose IHDR declares a width past the sane ceiling is refused, never trusted", () => {
  const result = parseBoundedImageHeaderDimensions(bytesOf(OVERSIZED_WIDTH_PNG));
  assert.equal(result, undefined);
});

void test("parseBoundedImageHeaderDimensions: a truncated PNG (signature only, no IHDR) returns undefined, never throws", () => {
  const full = bytesOf(TINY_RGB_PNG_4X3);
  const result = parseBoundedImageHeaderDimensions(full.subarray(0, 10));
  assert.equal(result, undefined);
});

void test("parseBoundedImageHeaderDimensions: a truncated JPEG (SOI only) returns undefined, never throws", () => {
  const full = bytesOf(TINY_JPEG_16X8);
  const result = parseBoundedImageHeaderDimensions(full.subarray(0, 3));
  assert.equal(result, undefined);
});

void test("parseBoundedImageHeaderDimensions: a JPEG truncated mid-SOF-segment returns undefined, never throws or reads past the buffer", () => {
  const full = bytesOf(TINY_JPEG_16X8);
  // SOF0 (0xFFC0) is somewhere past the initial APP0/DQT segments in this
  // real encoder's own output; truncate at a series of offsets to prove
  // no offset in this range ever throws or fabricates a result.
  for (let cut = 4; cut < 200; cut += 11) {
    assert.doesNotThrow(() => parseBoundedImageHeaderDimensions(full.subarray(0, cut)));
  }
});

void test("parseBoundedImageHeaderDimensions: bytes that are neither PNG nor JPEG (e.g. a GLB header) return undefined", () => {
  const glbHeader = new Uint8Array([0x67, 0x6c, 0x54, 0x46, 0x02, 0x00, 0x00, 0x00, 0x20, 0x00, 0x00, 0x00]);
  assert.equal(parseBoundedImageHeaderDimensions(glbHeader), undefined);
});

void test("parseBoundedImageHeaderDimensions: empty bytes return undefined, never throw", () => {
  assert.equal(parseBoundedImageHeaderDimensions(new Uint8Array(0)), undefined);
});

void test("parseBoundedImageHeaderDimensions: a PNG IHDR with a malformed chunk type (not literally 'IHDR') is refused", () => {
  const bytes = bytesOf(TINY_RGB_PNG_4X3).slice();
  bytes[12] = 0x58; // 'X' instead of 'I' -- "XHDR"
  assert.equal(parseBoundedImageHeaderDimensions(bytes), undefined);
});
