// ESLint flat config for the FlowBAT TypeScript workspaces.
// The legacy Meteor tree (client/, server/, lib/, common/, ...) is reference
// material for the port and is ignored until it is deleted at the end of Plan B.
import js from "@eslint/js";
import { defineConfig, globalIgnores } from "eslint/config";
import prettier from "eslint-config-prettier";
import vue from "eslint-plugin-vue";
import globals from "globals";
import tseslint from "typescript-eslint";

export default defineConfig([
  globalIgnores([
    ".meteor/**",
    "client/**",
    "server/**",
    "lib/**",
    "common/**",
    "bin/**",
    "public/**",
    "settings/**",
    "private/**",
    "support/**",
    "test/parity/**",
    "**/dist/**",
    "**/coverage/**",
    "**/node_modules/**",
  ]),
  js.configs.recommended,
  ...tseslint.configs.recommended,
  ...vue.configs["flat/recommended"],
  {
    files: ["**/*.vue"],
    languageOptions: {
      parserOptions: { parser: tseslint.parser, extraFileExtensions: [".vue"], sourceType: "module" },
      globals: { ...globals.browser },
    },
  },
  {
    files: ["apps/server/**/*.ts", "packages/**/*.ts", "*.js", "*.ts"],
    languageOptions: { globals: { ...globals.node } },
  },
  {
    rules: {
      "@typescript-eslint/no-unused-vars": ["error", { argsIgnorePattern: "^_", varsIgnorePattern: "^_" }],
      "@typescript-eslint/consistent-type-imports": "error",
    },
  },
  prettier,
]);
