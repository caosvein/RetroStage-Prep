/**
 * Cache/scratch privacy baseline (RSP-2F, Source 14, Source 17 SS23-SS24).
 *
 * Cache and scratch content may contain copies/decodes of proprietary user
 * assets. This module represents the always-true policy facts a future
 * storage/telemetry/support-bundle implementation must honor; it
 * implements no network, telemetry, or support-bundle functionality
 * itself.
 */

export interface CacheScratchPrivacyPolicy {
  readonly localByDefault: true;
  readonly isTelemetry: false;
  readonly implicitUploadAllowed: false;
  readonly implicitExportInclusionAllowed: false;
  readonly supportBundleIncludesRawContentByDefault: false;
}

export const CACHE_SCRATCH_PRIVACY_POLICY: CacheScratchPrivacyPolicy = {
  localByDefault: true,
  isTelemetry: false,
  implicitUploadAllowed: false,
  implicitExportInclusionAllowed: false,
  supportBundleIncludesRawContentByDefault: false,
};
