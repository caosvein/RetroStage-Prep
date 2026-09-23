// @ts-check
import tseslint from "typescript-eslint";

// Type-aware linting requires an explicit `project` pointer: this repo
// intentionally has no conventionally-named "tsconfig.json" (RSP-1A's
// allowed paths are exactly "tsconfig.base.json" and "tsconfig.tools.json"),
// so typescript-eslint's parserOptions.projectService auto-discovery (which
// only looks for a file literally named tsconfig.json) cannot find a
// project on its own. Point it at tsconfig.tools.json explicitly instead,
// and scope type-aware rules to the files that config actually includes
// (tools/**/*.ts) so this config file itself (a plain .mjs file, not part
// of tsconfig.tools.json) is linted without requiring type information.
const typedToolsConfigs = tseslint.configs.recommendedTypeChecked.map((config) => ({
  ...config,
  files: ["tools/**/*.ts"],
}));

// Same scoping approach for apps/desktop's own source (RSP-1B): its TS/TSX
// files aren't covered by tsconfig.tools.json either, so they need their own
// `project` pointer. Main (Node/Electron) source, renderer (browser/React)
// source, and the renderer's node:test-based test files (which
// tsconfig.renderer.json deliberately excludes, to keep the shipped
// renderer bundle provably Node-free — see tsconfig.renderer-test.json)
// each have their own tsconfig, but all three are passed together here —
// typescript-eslint resolves each linted file against whichever project
// config actually includes it.
const typedDesktopConfigs = tseslint.configs.recommendedTypeChecked.map((config) => ({
  ...config,
  files: ["apps/desktop/src/**/*.ts", "apps/desktop/src/**/*.tsx", "apps/desktop/src/**/*.cts"],
}));

// Same scoping approach for packages/contracts (RSP-1C): a plain, headless
// TypeScript package with its own tsconfig.json, not covered by
// tsconfig.tools.json or either apps/desktop tsconfig.
const typedContractsConfigs = tseslint.configs.recommendedTypeChecked.map((config) => ({
  ...config,
  files: ["packages/contracts/src/**/*.ts"],
}));

// Same scoping approach for packages/processing-jobs (RSP-2D): a plain,
// headless TypeScript package with its own tsconfig.json, not covered by
// tsconfig.tools.json, either apps/desktop tsconfig, or the contracts
// tsconfig.
const typedProcessingJobsConfigs = tseslint.configs.recommendedTypeChecked.map((config) => ({
  ...config,
  files: ["packages/processing-jobs/src/**/*.ts"],
}));

// Same scoping approach for packages/asset-semantics (RSP-2E): a plain,
// headless TypeScript package with its own tsconfig.json, not covered by
// tsconfig.tools.json, either apps/desktop tsconfig, the contracts
// tsconfig, or the processing-jobs tsconfig.
const typedAssetSemanticsConfigs = tseslint.configs.recommendedTypeChecked.map((config) => ({
  ...config,
  files: ["packages/asset-semantics/src/**/*.ts"],
}));

// Same scoping approach for packages/workspace-storage (RSP-2F): a plain,
// headless TypeScript package with its own tsconfig.json, not covered by
// tsconfig.tools.json, either apps/desktop tsconfig, the contracts
// tsconfig, the processing-jobs tsconfig, or the asset-semantics tsconfig.
const typedWorkspaceStorageConfigs = tseslint.configs.recommendedTypeChecked.map((config) => ({
  ...config,
  files: ["packages/workspace-storage/src/**/*.ts"],
}));

// Same scoping approach for packages/project-domain (RSP-3): a plain,
// headless TypeScript package with its own tsconfig.json, not covered by
// tsconfig.tools.json, either apps/desktop tsconfig, the contracts
// tsconfig, the processing-jobs tsconfig, the asset-semantics tsconfig, or
// the workspace-storage tsconfig.
const typedProjectDomainConfigs = tseslint.configs.recommendedTypeChecked.map((config) => ({
  ...config,
  files: ["packages/project-domain/src/**/*.ts"],
}));

// Same scoping approach for packages/translation-core (RSP-4): a plain,
// headless TypeScript package with its own tsconfig.json, not covered by
// any config above.
const typedTranslationCoreConfigs = tseslint.configs.recommendedTypeChecked.map((config) => ({
  ...config,
  files: ["packages/translation-core/src/**/*.ts"],
}));

// Same scoping approach for packages/processing-ir (RSP-4): a plain,
// headless TypeScript package with its own tsconfig.json, not covered by
// any config above.
const typedProcessingIrConfigs = tseslint.configs.recommendedTypeChecked.map((config) => ({
  ...config,
  files: ["packages/processing-ir/src/**/*.ts"],
}));

// Same scoping approach for packages/inspection (RSP-5): a plain, headless
// TypeScript package with its own tsconfig.json, not covered by any config
// above.
const typedInspectionConfigs = tseslint.configs.recommendedTypeChecked.map((config) => ({
  ...config,
  files: ["packages/inspection/src/**/*.ts"],
}));

// Same scoping approach for packages/intake (RSP-5): a plain, headless
// TypeScript package with its own tsconfig.json, not covered by any config
// above.
const typedIntakeConfigs = tseslint.configs.recommendedTypeChecked.map((config) => ({
  ...config,
  files: ["packages/intake/src/**/*.ts"],
}));

// Same scoping approach for packages/preview-babylon (RSP-5): its own
// tsconfig.json, not covered by any config above. Unlike inspection/
// intake this package is Babylon/renderer-facing rather than headless
// Node, but the typed-linting scoping mechanism (one recommendedTypeChecked
// block per package tsconfig) is identical.
const typedPreviewBabylonConfigs = tseslint.configs.recommendedTypeChecked.map((config) => ({
  ...config,
  files: ["packages/preview-babylon/src/**/*.ts"],
}));

// Same scoping approach for packages/geometry (RSP-6A): a plain, headless
// TypeScript package with its own tsconfig.json, not covered by any config
// above.
const typedGeometryConfigs = tseslint.configs.recommendedTypeChecked.map((config) => ({
  ...config,
  files: ["packages/geometry/src/**/*.ts"],
}));

export default tseslint.config(
  {
    ignores: ["dist/**", "node_modules/**", "**/*.d.ts"],
  },
  ...tseslint.configs.recommended,
  ...typedToolsConfigs,
  ...typedDesktopConfigs,
  ...typedContractsConfigs,
  ...typedProcessingJobsConfigs,
  ...typedAssetSemanticsConfigs,
  ...typedWorkspaceStorageConfigs,
  ...typedProjectDomainConfigs,
  ...typedTranslationCoreConfigs,
  ...typedProcessingIrConfigs,
  ...typedInspectionConfigs,
  ...typedIntakeConfigs,
  ...typedPreviewBabylonConfigs,
  ...typedGeometryConfigs,
  {
    files: ["tools/**/*.ts"],
    languageOptions: {
      parserOptions: {
        project: ["./tsconfig.tools.json"],
        tsconfigRootDir: import.meta.dirname,
      },
    },
    rules: {
      "@typescript-eslint/no-unused-vars": ["error", { argsIgnorePattern: "^_" }],
      "@typescript-eslint/consistent-type-imports": "error",
      "@typescript-eslint/no-non-null-assertion": "error",
    },
  },
  {
    files: ["apps/desktop/src/**/*.ts", "apps/desktop/src/**/*.tsx", "apps/desktop/src/**/*.cts"],
    languageOptions: {
      parserOptions: {
        project: [
          "./apps/desktop/tsconfig.main.json",
          "./apps/desktop/tsconfig.main-test.json",
          "./apps/desktop/tsconfig.renderer.json",
          "./apps/desktop/tsconfig.renderer-test.json",
        ],
        tsconfigRootDir: import.meta.dirname,
      },
    },
    rules: {
      "@typescript-eslint/no-unused-vars": ["error", { argsIgnorePattern: "^_" }],
      "@typescript-eslint/consistent-type-imports": "error",
      "@typescript-eslint/no-non-null-assertion": "error",
    },
  },
  {
    // apps/desktop's own .cts files (currently just preload.cts) are
    // forced into CommonJS by Electron's sandboxed preload loader (see
    // that file's own doc comment), which under `verbatimModuleSyntax`
    // means value imports must use TypeScript's `import x =
    // require("y")` syntax rather than ES `import {x} from "y"` --
    // `@typescript-eslint/no-require-imports` flags that syntax (it
    // also flags bare `require()` calls, which this override does not
    // otherwise invite) as if it were the plain CommonJS `require()`
    // it is normally guarding against. This is the one legitimate,
    // necessary use of that syntax in the codebase, so it is disabled
    // only for this narrow file set rather than repo-wide.
    files: ["apps/desktop/src/main/**/*.cts"],
    rules: {
      "@typescript-eslint/no-require-imports": "off",
    },
  },
  {
    files: ["packages/contracts/src/**/*.ts"],
    languageOptions: {
      parserOptions: {
        project: ["./packages/contracts/tsconfig.json"],
        tsconfigRootDir: import.meta.dirname,
      },
    },
    rules: {
      "@typescript-eslint/no-unused-vars": ["error", { argsIgnorePattern: "^_" }],
      "@typescript-eslint/consistent-type-imports": "error",
      "@typescript-eslint/no-non-null-assertion": "error",
    },
  },
  {
    files: ["packages/processing-jobs/src/**/*.ts"],
    languageOptions: {
      parserOptions: {
        project: ["./packages/processing-jobs/tsconfig.json"],
        tsconfigRootDir: import.meta.dirname,
      },
    },
    rules: {
      "@typescript-eslint/no-unused-vars": ["error", { argsIgnorePattern: "^_" }],
      "@typescript-eslint/consistent-type-imports": "error",
      "@typescript-eslint/no-non-null-assertion": "error",
    },
  },
  {
    files: ["packages/asset-semantics/src/**/*.ts"],
    languageOptions: {
      parserOptions: {
        project: ["./packages/asset-semantics/tsconfig.json"],
        tsconfigRootDir: import.meta.dirname,
      },
    },
    rules: {
      "@typescript-eslint/no-unused-vars": ["error", { argsIgnorePattern: "^_" }],
      "@typescript-eslint/consistent-type-imports": "error",
      "@typescript-eslint/no-non-null-assertion": "error",
    },
  },
  {
    files: ["packages/workspace-storage/src/**/*.ts"],
    languageOptions: {
      parserOptions: {
        project: ["./packages/workspace-storage/tsconfig.json"],
        tsconfigRootDir: import.meta.dirname,
      },
    },
    rules: {
      "@typescript-eslint/no-unused-vars": ["error", { argsIgnorePattern: "^_" }],
      "@typescript-eslint/consistent-type-imports": "error",
      "@typescript-eslint/no-non-null-assertion": "error",
    },
  },
  {
    files: ["packages/project-domain/src/**/*.ts"],
    languageOptions: {
      parserOptions: {
        project: ["./packages/project-domain/tsconfig.json"],
        tsconfigRootDir: import.meta.dirname,
      },
    },
    rules: {
      "@typescript-eslint/no-unused-vars": ["error", { argsIgnorePattern: "^_" }],
      "@typescript-eslint/consistent-type-imports": "error",
      "@typescript-eslint/no-non-null-assertion": "error",
    },
  },
  {
    files: ["packages/translation-core/src/**/*.ts"],
    languageOptions: {
      parserOptions: {
        project: ["./packages/translation-core/tsconfig.json"],
        tsconfigRootDir: import.meta.dirname,
      },
    },
    rules: {
      "@typescript-eslint/no-unused-vars": ["error", { argsIgnorePattern: "^_" }],
      "@typescript-eslint/consistent-type-imports": "error",
      "@typescript-eslint/no-non-null-assertion": "error",
    },
  },
  {
    files: ["packages/processing-ir/src/**/*.ts"],
    languageOptions: {
      parserOptions: {
        project: ["./packages/processing-ir/tsconfig.json"],
        tsconfigRootDir: import.meta.dirname,
      },
    },
    rules: {
      "@typescript-eslint/no-unused-vars": ["error", { argsIgnorePattern: "^_" }],
      "@typescript-eslint/consistent-type-imports": "error",
      "@typescript-eslint/no-non-null-assertion": "error",
    },
  },
  {
    files: ["packages/inspection/src/**/*.ts"],
    languageOptions: {
      parserOptions: {
        project: ["./packages/inspection/tsconfig.json"],
        tsconfigRootDir: import.meta.dirname,
      },
    },
    rules: {
      "@typescript-eslint/no-unused-vars": ["error", { argsIgnorePattern: "^_" }],
      "@typescript-eslint/consistent-type-imports": "error",
      "@typescript-eslint/no-non-null-assertion": "error",
    },
  },
  {
    files: ["packages/intake/src/**/*.ts"],
    languageOptions: {
      parserOptions: {
        project: ["./packages/intake/tsconfig.json"],
        tsconfigRootDir: import.meta.dirname,
      },
    },
    rules: {
      "@typescript-eslint/no-unused-vars": ["error", { argsIgnorePattern: "^_" }],
      "@typescript-eslint/consistent-type-imports": "error",
      "@typescript-eslint/no-non-null-assertion": "error",
    },
  },
  {
    files: ["packages/preview-babylon/src/**/*.ts"],
    languageOptions: {
      parserOptions: {
        project: ["./packages/preview-babylon/tsconfig.json"],
        tsconfigRootDir: import.meta.dirname,
      },
    },
    rules: {
      "@typescript-eslint/no-unused-vars": ["error", { argsIgnorePattern: "^_" }],
      "@typescript-eslint/consistent-type-imports": "error",
      "@typescript-eslint/no-non-null-assertion": "error",
      // RSP-5 step 4 (ownership and trusted data flow): this package runs
      // in the Electron renderer and must never touch the filesystem or
      // network directly -- "no opportunistic re-open of stale paths" is
      // enforced here, not just documented, by banning every Node.js
      // filesystem/process/network built-in import (both "node:x" and
      // bare "x" specifier forms) from packages/preview-babylon/src. A
      // desktop main process (not this package) owns authorized file
      // access; this package only ever consumes an already-resolved
      // PreviewSourceSnapshot handed across the IPC boundary. `node:test`/
      // `node:assert` remain allowed (test-only, not a filesystem/network
      // bypass) since they are not in this list.
      "no-restricted-imports": [
        "error",
        {
          paths: [
            "fs", "node:fs", "fs/promises", "node:fs/promises",
            "child_process", "node:child_process",
            "net", "node:net",
            "dgram", "node:dgram",
            "tls", "node:tls",
            "http", "node:http",
            "https", "node:https",
            "http2", "node:http2",
            "dns", "node:dns",
            "cluster", "node:cluster",
          ].map((name) => ({
            name,
            message:
              "packages/preview-babylon must never touch the filesystem or network directly (RSP-5 step 4 ownership boundary) -- consume an already-resolved PreviewSourceSnapshot from the main process instead.",
          })),
        },
      ],
    },
  },
  {
    files: ["packages/geometry/src/**/*.ts"],
    languageOptions: {
      parserOptions: {
        project: ["./packages/geometry/tsconfig.json"],
        tsconfigRootDir: import.meta.dirname,
      },
    },
    rules: {
      "@typescript-eslint/no-unused-vars": ["error", { argsIgnorePattern: "^_" }],
      "@typescript-eslint/consistent-type-imports": "error",
      "@typescript-eslint/no-non-null-assertion": "error",
    },
  },
);
