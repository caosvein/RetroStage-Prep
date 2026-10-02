/**
 * RSP-6G-D (D1): builds the calibration fixture assets (corpus entries and harness-derived UV-bearing variants).
 *
 * Derived assets use the existing mesh generators only (no new geometry code). Each derived asset is documented, hashed by `sourceDigest` and
 * never written to disk: nothing here is a committed binary or a private asset.
 */
import { buildCorpusAsset, findCorpusEntry, type BuiltCorpusAsset } from "./corpus.ts";
import { D_FIXTURES, type DFixture } from "./d-protocol.ts";
import { buildSource, primitiveFromMesh, sourceDigest } from "./gltf-source.ts";
import { thinWireWithUvAsset } from "./measure-policy-mechanics.ts";
import { cylinder, dropUnreferencedVertices, torus, uvSphereWelded, type MeshData } from "./mesh-generators.ts";

export const D_DERIVED_TORUS_UV_ID = "DERIVED-torus-uv-2k" as const;

/** The corpus' genus-1 torus rebuilt from the UNWELDED generator so it carries NORMAL and TEXCOORD_0 (the corpus torus has no UVs). */
export function torusWithUvAsset(): BuiltCorpusAsset {
  const base = findCorpusEntry("L1-torus-welded-2k");
  const source = buildSource({ meshes: [{ name: "torus-uv", primitives: [primitiveFromMesh(torus({ majorSegments: 40, minorSegments: 25, majorRadius: 1.5, minorRadius: 0.5 }))] }] });
  return {
    entry: { ...base, id: D_DERIVED_TORUS_UV_ID, description: "Derived in d-fixtures.ts: a genus-1 torus from the unwelded generator, so it has NORMAL and TEXCOORD_0 (and UV seams).", generator: "derived: torus({majorSegments:40,minorSegments:25,majorRadius:1.5,minorRadius:0.5})", categories: ["curved-silhouette", "genus-1", "uv-seams"], targets: [{ meshIndex: 0, primitiveIndex: 0 }] },
    source,
    digest: sourceDigest(source),
  };
}

export const D_DERIVED_VAULT_TUBE_ID = "DERIVED-vault-tube-2k" as const;
export const D_DERIVED_DOME_SHELL_ID = "DERIVED-dome-shell-3k" as const;

/** PA-5: curved ENVIRONMENT fixtures (an open tube curved around one axis; an open dome curved around two), so environment evidence is not flat-faceted only. */
function environmentAsset(id: string, name: string, mesh: MeshData, generator: string, description: string, categories: readonly string[]): BuiltCorpusAsset {
  const base = findCorpusEntry("L1-room-module-4k");
  const source = buildSource({ meshes: [{ name, primitives: [primitiveFromMesh(mesh)] }] });
  return { entry: { ...base, id, description, generator, categories: [...categories], targets: [{ meshIndex: 0, primitiveIndex: 0 }] }, source, digest: sourceDigest(source) };
}

export function vaultTubeAsset(): BuiltCorpusAsset {
  const mesh = cylinder({ radialSegments: 64, heightSegments: 16, radius: 2, height: 6, capped: false });
  return environmentAsset(D_DERIVED_VAULT_TUBE_ID, "vault-tube", mesh, "derived: cylinder({radialSegments:64,heightSegments:16,radius:2,height:6,capped:false})", "Derived in d-fixtures.ts: an open tube / tunnel module curved around one axis (straight along its length), smooth normals, seam-duplicated UVs.", ["curved-environment", "open-boundary", "uv-seams"]);
}

export function domeShellAsset(): BuiltCorpusAsset {
  const sphere = uvSphereWelded({ rings: 48, segments: 64, radius: 2.5 });
  const kept: number[] = [];
  for (let t = 0; t + 2 < sphere.indices.length; t += 3) {
    const a = sphere.indices[t] ?? 0;
    const b = sphere.indices[t + 1] ?? 0;
    const c = sphere.indices[t + 2] ?? 0;
    const north = (v: number): boolean => (sphere.positions[v * 3 + 1] ?? 0) >= -1e-6;
    if (north(a) && north(b) && north(c)) kept.push(a, b, c);
  }
  const mesh = dropUnreferencedVertices({ ...sphere, indices: new Uint32Array(kept) });
  return environmentAsset(D_DERIVED_DOME_SHELL_ID, "dome-shell", mesh, "derived: northern hemisphere of uvSphereWelded({rings:48,segments:64,radius:2.5})", "Derived in d-fixtures.ts: an open dome / cupola module curved around two axes (welded, one open rim), smooth normals and UVs.", ["curved-environment", "open-boundary", "dome"]);
}

const DERIVED_BUILDERS: Readonly<Record<string, () => BuiltCorpusAsset>> = {
  [D_DERIVED_TORUS_UV_ID]: torusWithUvAsset,
  "DERIVED-wire-loop-thin-uv": thinWireWithUvAsset,
  [D_DERIVED_VAULT_TUBE_ID]: vaultTubeAsset,
  [D_DERIVED_DOME_SHELL_ID]: domeShellAsset,
};

export function isDerivedFixtureId(id: string): boolean {
  return Object.hasOwn(DERIVED_BUILDERS, id);
}

/** Builds one fixture asset (corpus or derived). */
export function buildDFixtureAsset(id: string): BuiltCorpusAsset {
  const derived = DERIVED_BUILDERS[id];
  return derived === undefined ? buildCorpusAsset(findCorpusEntry(id)) : derived();
}

export function fixtureById(id: string): DFixture {
  const fixture = D_FIXTURES.find((entry) => entry.id === id);
  if (fixture === undefined) throw new RangeError(`unknown D fixture "${id}"`);
  return fixture;
}
