import type { GLTF, JSONDocument } from "@gltf-transform/core";

/** Adapts an already-validated GLB to readJSON without granting NodeIO path access.
 * binaryToJSON/readBinary reject external GLB URIs; use the admitted resource map
 * and a bounded view of its BIN chunk. No private glTF-Transform API is used. */
export function glbJsonDocument(bytes: Uint8Array, json: Record<string, unknown>, resources: Readonly<Record<string, Uint8Array>>): JSONDocument {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (bytes.byteLength < 20 || view.getUint32(0, true) !== 0x46546c67 || view.getUint32(4, true) !== 2 || view.getUint32(8, true) !== bytes.byteLength) {
    throw new Error("Invalid admitted GLB container.");
  }
  let bin: Uint8Array | undefined;
  for (let offset = 12; offset < bytes.byteLength;) {
    if (offset + 8 > bytes.byteLength) throw new Error("Truncated GLB chunk header.");
    const length = view.getUint32(offset, true);
    const type = view.getUint32(offset + 4, true);
    const end = offset + 8 + length;
    if (length % 4 !== 0 || end > bytes.byteLength) throw new Error("Invalid GLB chunk length.");
    if (type === 0x004e4942) {
      if (bin !== undefined) throw new Error("Multiple GLB BIN chunks.");
      bin = bytes.subarray(offset + 8, end);
    }
    offset = end;
  }
  const mappedResources = { ...resources };
  const buffers = Array.isArray(json.buffers) ? [...(json.buffers as unknown[])] : undefined;
  const first = buffers?.[0] as Record<string, unknown> | undefined;
  if (first && first.uri === undefined) {
    if (!bin || typeof first.byteLength !== "number" || !Number.isSafeInteger(first.byteLength) || first.byteLength < 0 || first.byteLength > bin.length) {
      throw new Error("GLB embedded buffer is missing or exceeds BIN bytes.");
    }
    let key = "__rsp_admitted_glb_bin__";
    while (Object.hasOwn(mappedResources, key)) key += "_";
    mappedResources[key] = bin.subarray(0, first.byteLength);
    if (buffers) buffers[0] = { ...first, uri: key };
  }
  return {
    json: { ...json, ...(buffers ? { buffers } : {}) } as unknown as GLTF.IGLTF,
    resources: mappedResources as Record<string, Uint8Array<ArrayBuffer>>,
  };
}
