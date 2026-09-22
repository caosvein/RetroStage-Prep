/**
 * RSP-5 correction (04_CLAUDE_RSP5_IMPORT_AND_UI_CORRECTION.md §3): bounded,
 * header-only PNG/JPEG dimension parsing for an already-admitted image's
 * own bytes. Reads only the fixed-offset header fields each format's own
 * specification defines (PNG's IHDR chunk; JPEG's SOFn marker segment) --
 * NEVER decodes pixel data, builds a bitmap, or calls into any image
 * codec/library. This is bounded metadata/header inspection, not the
 * "unreviewed decoder" RSP-5 prompt §21 forbids adding merely to learn
 * dimensions.
 *
 * Every read is bounds-checked against `bytes.length` before it happens;
 * a truncated, malformed, unrecognized, or oversized header returns
 * `undefined` rather than throwing or guessing. Detects the format from
 * the bytes' own magic number, never from a caller-declared (and
 * possibly wrong) `mimeType` string, so this module never has to trust
 * declared metadata to decide how to parse.
 *
 * `hasAlpha` is populated only when the format's own header makes it an
 * unambiguous structural fact (PNG colour type 0/2/4/6; JPEG never has an
 * alpha channel in any standard JFIF/EXIF/Adobe variant this parser
 * recognizes) -- PNG colour type 3 (indexed/palette) is left `undefined`
 * because an optional `tRNS` chunk (not read by this bounded parser) can
 * add per-palette-entry alpha, and this module never guesses.
 */

/**
 * A generous but bounded sane-dimension ceiling, applied identically to
 * both formats: JPEG's own SOFn structure hard-limits each axis to 16
 * bits (65535), so applying the same cap to PNG (whose IHDR fields are
 * nominally 32-bit) keeps the two formats' "trust this header value"
 * posture consistent, and keeps a single declared dimension from ever
 * feeding an absurd, unreviewed figure into downstream aggregate-pixel
 * arithmetic. This is a parsing-safety bound, not a product decision
 * about maximum supported texture size (that remains
 * `preview-resource-budget.ts`'s job).
 */
const MAX_SANE_IMAGE_DIMENSION = 65_535;

export interface BoundedImageHeaderDimensions {
  readonly width: number;
  readonly height: number;
  readonly hasAlpha?: boolean;
}

function isSaneDimension(value: number): boolean {
  return Number.isInteger(value) && value > 0 && value <= MAX_SANE_IMAGE_DIMENSION;
}

const PNG_SIGNATURE: readonly number[] = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

function parsePngHeaderDimensions(bytes: Uint8Array): BoundedImageHeaderDimensions | undefined {
  // Signature (8) + IHDR chunk length (4) + "IHDR" type (4) + width (4) +
  // height (4) + bit depth (1) + colour type (1) = 26 bytes. PNG's own
  // spec fixes IHDR as always the very first chunk, always exactly 13
  // bytes of chunk data -- there is no "IHDR is somewhere else" case to
  // handle.
  if (bytes.length < 26) {
    return undefined;
  }
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const chunkLength = view.getUint32(8, false);
  const chunkType = String.fromCharCode(bytes[12] ?? 0, bytes[13] ?? 0, bytes[14] ?? 0, bytes[15] ?? 0);
  if (chunkType !== "IHDR" || chunkLength < 13) {
    return undefined;
  }
  const width = view.getUint32(16, false);
  const height = view.getUint32(20, false);
  if (!isSaneDimension(width) || !isSaneDimension(height)) {
    return undefined;
  }
  const colorType = bytes[25];
  const hasAlpha = colorType === 4 || colorType === 6 ? true : colorType === 0 || colorType === 2 ? false : undefined;
  return { width, height, ...(hasAlpha !== undefined ? { hasAlpha } : {}) };
}

/** Start-Of-Frame marker bytes (second byte after 0xFF) that carry width/height. 0xC4 (DHT), 0xC8 (JPG, reserved) and 0xCC (DAC) fall inside the 0xC0-0xCF range but are deliberately excluded: they are not SOF markers. */
const JPEG_SOF_MARKERS: ReadonlySet<number> = new Set([
  0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7, 0xc9, 0xca, 0xcb, 0xcd, 0xce, 0xcf,
]);

/** Defense-in-depth bound on how many marker segments this parser will walk before giving up -- a real JPEG header reaches its SOFn marker within a handful of segments; this only guards against a pathological/adversarial byte stream that never does. */
const JPEG_MAX_MARKERS_SCANNED = 2048;

function parseJpegHeaderDimensions(bytes: Uint8Array): BoundedImageHeaderDimensions | undefined {
  if (bytes.length < 4 || bytes[0] !== 0xff || bytes[1] !== 0xd8) {
    return undefined;
  }
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let offset = 2;
  for (let scanned = 0; scanned < JPEG_MAX_MARKERS_SCANNED; scanned += 1) {
    if (offset + 2 > bytes.length || bytes[offset] !== 0xff) {
      return undefined; // Truncated, or malformed: expected a marker prefix byte here.
    }
    // JPEG allows repeated 0xFF fill bytes before the real marker byte.
    let markerOffset = offset + 1;
    while (markerOffset < bytes.length && bytes[markerOffset] === 0xff) {
      markerOffset += 1;
    }
    if (markerOffset >= bytes.length) {
      return undefined;
    }
    const marker = bytes[markerOffset] as number;
    // RST0-RST7 (0xD0-0xD7) and EOI (0xD9) carry no length/payload of
    // their own. EOI reached with no SOF found means this is not a
    // structurally complete JPEG header this parser can read dimensions
    // from.
    if (marker >= 0xd0 && marker <= 0xd7) {
      offset = markerOffset + 1;
      continue;
    }
    if (marker === 0xd9) {
      return undefined;
    }
    const segmentStart = markerOffset + 1;
    if (segmentStart + 2 > bytes.length) {
      return undefined;
    }
    const segmentLength = view.getUint16(segmentStart, false);
    if (segmentLength < 2 || segmentStart + segmentLength > bytes.length) {
      return undefined;
    }
    if (JPEG_SOF_MARKERS.has(marker)) {
      // SOFn payload: precision(1) height(2) width(2) ...
      if (segmentLength < 7) {
        return undefined;
      }
      const height = view.getUint16(segmentStart + 3, false);
      const width = view.getUint16(segmentStart + 5, false);
      if (!isSaneDimension(width) || !isSaneDimension(height)) {
        return undefined;
      }
      return { width, height, hasAlpha: false };
    }
    if (marker === 0xda) {
      // Start Of Scan: compressed entropy-coded data follows. Reached
      // with no SOF marker found -- give up rather than ever scanning
      // into entropy-coded bytes as if they were more markers.
      return undefined;
    }
    offset = segmentStart + segmentLength;
  }
  return undefined; // Exceeded the bounded marker-scan limit.
}

/**
 * Detects PNG or JPEG from `bytes`' own magic number and parses only its
 * header for width/height (and, where unambiguous, `hasAlpha`). Returns
 * `undefined` for any other format, a truncated/malformed header, or a
 * declared dimension outside {@link MAX_SANE_IMAGE_DIMENSION} -- never a
 * guessed or partial result.
 */
export function parseBoundedImageHeaderDimensions(bytes: Uint8Array): BoundedImageHeaderDimensions | undefined {
  if (bytes.length >= PNG_SIGNATURE.length && PNG_SIGNATURE.every((b, i) => bytes[i] === b)) {
    return parsePngHeaderDimensions(bytes);
  }
  if (bytes.length >= 2 && bytes[0] === 0xff && bytes[1] === 0xd8) {
    return parseJpegHeaderDimensions(bytes);
  }
  return undefined;
}
