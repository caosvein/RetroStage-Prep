/**
 * RSP-5: minimal ambient module declaration for `gltf-validator`
 * (2.0.0-dev.3.10).
 *
 * `gltf-validator` ships no bundled `.d.ts` (confirmed by physical
 * inspection of the installed package -- see the RSP-5 dependency-
 * admission document and `@retrostage-prep/inspection`'s
 * validator-translation.ts, which notes the same gap). This shim declares
 * ONLY the subset of its CommonJS API (`index.js`'s `exports.*`) that
 * `validator-worker.ts` actually calls, typed directly from the
 * installed package's own physically-read `index.js`/`README.md` JSDoc,
 * not guessed. It is intentionally narrower than the package's full
 * surface (no `validateString`, `supportedExtensions`, or `version`
 * typings) -- widen it only when a real call site needs more, so an
 * unused, unverified type can never drift out of sync with the real
 * package.
 */
declare module "gltf-validator" {
  export interface ValidationOptions {
    readonly uri?: string;
    readonly format?: string;
    readonly externalResourceFunction?: (uri: string) => Promise<Uint8Array>;
    readonly writeTimestamp?: boolean;
    readonly maxIssues?: number;
    readonly ignoredIssues?: readonly string[];
    readonly onlyIssues?: readonly string[];
    readonly severityOverrides?: Readonly<Record<string, number>>;
  }

  export function validateBytes(data: Uint8Array, options?: ValidationOptions): Promise<unknown>;
}
