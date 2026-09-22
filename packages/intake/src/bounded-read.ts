import { open, stat } from "node:fs/promises";

/** Intake byte admission, before allocation. Does not claim an OS memory limit. */
export class IntakeReadError extends Error {
  readonly kind: "RESOURCE_MISSING" | "RESOURCE_BUDGET" | "SOURCE_CHANGED" | "CANCELLED";
  constructor(kind: IntakeReadError["kind"], message: string) {
    super(message);
    this.kind = kind;
    this.name = "IntakeReadError";
  }
}

export function assertByteBudget(value: number): void {
  if (!Number.isSafeInteger(value) || value < 0) throw new TypeError("Intake byte budgets must be finite non-negative safe integers.");
}

/** One bounded descriptor read; growth cannot make readFile allocate past admission. */
export async function readBoundedFile(path: string, maxBytes: number, cancelled: () => boolean = () => false): Promise<Buffer> {
  assertByteBudget(maxBytes);
  const handle = await open(path, "r").catch(() => { throw new IntakeReadError("RESOURCE_MISSING", "Source is missing or inaccessible."); });
  try {
    const before = await handle.stat();
    if (!before.isFile()) throw new IntakeReadError("RESOURCE_MISSING", "Source is not a regular file.");
    if (before.size > maxBytes) throw new IntakeReadError("RESOURCE_BUDGET", "Source exceeds its admitted byte budget.");
    if (cancelled()) throw new IntakeReadError("CANCELLED", "Intake was cancelled.");
    const bytes = Buffer.alloc(before.size);
    let offset = 0;
    while (offset < bytes.length) {
      if (cancelled()) throw new IntakeReadError("CANCELLED", "Intake was cancelled.");
      const { bytesRead } = await handle.read(bytes, offset, Math.min(1024 * 1024, bytes.length - offset), offset);
      if (bytesRead === 0) throw new IntakeReadError("SOURCE_CHANGED", "Source shrank during its bounded read.");
      offset += bytesRead;
    }
    const after = await handle.stat();
    const current = await stat(path).catch(() => { throw new IntakeReadError("SOURCE_CHANGED", "Source disappeared during its bounded read."); });
    for (const entry of [after, current]) {
      if (entry.size !== before.size || entry.mtimeMs !== before.mtimeMs || entry.ctimeMs !== before.ctimeMs || entry.ino !== before.ino || entry.dev !== before.dev) {
        throw new IntakeReadError("SOURCE_CHANGED", "Source changed during its bounded read.");
      }
    }
    return bytes;
  } finally {
    await handle.close();
  }
}
