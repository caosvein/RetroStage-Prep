/**
 * RSP-5 prompt §7 ("bounded reads/streaming hashes" -- explicitly listed
 * among `packages/intake`'s own responsibilities) and §11 ("stream/hash/
 * read" as one step of the coherent-snapshot protocol).
 *
 * A resolved resource's `contentHash` (project-domain's
 * `ResolvedResourceEntry.contentHash`, and therefore part of
 * `SourceGraphHash`'s material -- see `@retrostage-prep/translation-core`'s
 * `source-graph-identity.ts`) is computed here as `"sha256:<hex>"`: SHA-256
 * over the resource's actual bytes, streamed rather than buffered twice,
 * with an explicit algorithm-tag prefix (mirrors
 * `translation-core/hashing.ts`'s own `"<formatTag>:<hex>"` convention, so
 * a future non-SHA-256 content-hash scheme could be introduced without
 * ambiguity about which algorithm produced an existing value).
 */

import { createHash } from "node:crypto";
import { createReadStream } from "node:fs";

export const CONTENT_HASH_ALGORITHM_TAG = "sha256" as const;

/** Streams `filePath` through SHA-256 without buffering the whole file into memory at once. Caller must already have bounded `filePath`'s size (e.g. via a preceding `fs.stat` budget check) -- this function itself applies no size limit. */
export function hashFileStreaming(filePath: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const hash = createHash("sha256");
    const stream = createReadStream(filePath);
    stream.on("error", (error) => {
      reject(error instanceof Error ? error : new Error(String(error)));
    });
    stream.on("data", (chunk) => {
      hash.update(chunk as Buffer);
    });
    stream.on("end", () => {
      resolve(`${CONTENT_HASH_ALGORITHM_TAG}:${hash.digest("hex")}`);
    });
  });
}

/** Hashes an already-in-memory buffer (e.g. a decoded `data:` URI payload, or the root source's already-read bytes) using the same `"sha256:<hex>"` convention as {@link hashFileStreaming}. */
export function hashBuffer(bytes: Buffer): string {
  return `${CONTENT_HASH_ALGORITHM_TAG}:${createHash("sha256").update(bytes).digest("hex")}`;
}
