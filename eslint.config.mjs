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
// `project` pointer. Main (Node/Electron) and renderer (browser/React) source
// each have their own tsconfig, but both are passed together here —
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
          "./apps/desktop/tsconfig.renderer.json",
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
);
