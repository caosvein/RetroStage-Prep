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

export default tseslint.config(
  {
    ignores: ["dist/**", "node_modules/**", "**/*.d.ts"],
  },
  ...tseslint.configs.recommended,
  ...typedToolsConfigs,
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
);
