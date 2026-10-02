/**
 * RSP-6G-D: the file-backed stage cache of the experiment pipeline (an I/O module, like the CLI: the logical modules stay free of file access).
 * A cached stage is `<dir>/<stage>.json` = `{ inputDigest, rows }` and is reused only when its input digest matches.
 *
 * The key is the stage INPUT digest, not the measurement code: a cache written by older measurement code is reused as if it were current. A cache is
 * therefore only valid evidence when every stage in it was written by the code being committed; after any change to the measurement code (the
 * measure core, the experiments, the pipeline, the packages the workers load) start from an empty directory. `--run-twice` makes this checkable: its
 * second pass never reads a cache, so a stale first pass shows up as DIFFERENT.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { DCandidateRow } from "./d-measure-core.ts";
import type { DStageStore } from "./d-pipeline.ts";

export function fileStageStore(dir: string): DStageStore {
  mkdirSync(dir, { recursive: true });
  return {
    load(stage, inputDigest) {
      const file = join(dir, `${stage}.json`);
      if (!existsSync(file)) return null;
      const parsed = JSON.parse(readFileSync(file, "utf8")) as { readonly inputDigest?: string; readonly rows?: readonly DCandidateRow[] };
      return parsed.inputDigest === inputDigest && Array.isArray(parsed.rows) ? parsed.rows : null;
    },
    save(stage, inputDigest, rows) {
      writeFileSync(join(dir, `${stage}.json`), JSON.stringify({ inputDigest, rows }));
    },
  };
}
