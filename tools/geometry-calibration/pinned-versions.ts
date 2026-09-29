/**
 * The dependency versions the repository pins for the stages the harness
 * measures, read from the committed `package.json` files (deterministic and
 * environment independent, unlike an installed-version probe).
 */
import { readFileSync } from "node:fs";

const REPOSITORY_ROOT = new URL("../../", import.meta.url);

function readDependencyVersion(packageDirectory: string, dependency: string): string {
  const manifest = JSON.parse(readFileSync(new URL(`${packageDirectory}/package.json`, REPOSITORY_ROOT), "utf8")) as { readonly dependencies?: Readonly<Record<string, string>> };
  const version = manifest.dependencies?.[dependency];
  if (version === undefined) throw new Error(`packages/${packageDirectory} does not declare ${dependency}`);
  return version;
}

export interface PinnedVersions {
  readonly gltfValidator: string;
  readonly gltfTransformCore: string;
  readonly meshoptimizer: string;
}

export function readPinnedVersions(): PinnedVersions {
  return {
    gltfValidator: `gltf-validator@${readDependencyVersion("packages/intake", "gltf-validator")}`,
    gltfTransformCore: `@gltf-transform/core@${readDependencyVersion("packages/intake", "@gltf-transform/core")}`,
    meshoptimizer: `meshoptimizer@${readDependencyVersion("packages/geometry", "meshoptimizer")}`,
  };
}
