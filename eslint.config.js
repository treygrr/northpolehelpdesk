/*
 * ESLint: code quality for the server (TypeScript) and the page (Vue + TypeScript).
 * Prettier (.prettierrc.json) formats each line; skipFormatting turns off every rule that would fight it.
 * The layout rules at the end cover what Prettier leaves alone: blank lines and comment shape.
 */

import { defineConfigWithVueTs, vueTsConfigs } from "@vue/eslint-config-typescript";
import pluginVue from "eslint-plugin-vue";
import skipFormatting from "@vue/eslint-config-prettier/skip-formatting";
import globals from "globals";
import stylistic from "@stylistic/eslint-plugin";
import vueSetupOrder from "./eslint-rules/vue-setup-order.js";

export default defineConfigWithVueTs(
  { ignores: ["dist/**", "node_modules/**", ".netlify/**", "test/.build/**"] },

  pluginVue.configs["flat/recommended"],
  vueTsConfigs.recommended,

  {
    rules: {
      eqeqeq: ["error", "always"],
      curly: ["error", "multi-line"],
      "prefer-const": "error",
      "no-var": "error",
      "object-shorthand": "error",
      "prefer-template": "error",
      "no-nested-ternary": "error",
      "no-else-return": "error",
      "no-useless-return": "error",
      "@typescript-eslint/no-explicit-any": "error",
      "@typescript-eslint/no-unused-vars": ["error", { argsIgnorePattern: "^_", varsIgnorePattern: "^_" }],
      "@typescript-eslint/consistent-type-imports": "error",
    },
  },

  {
    files: ["src/**/*.vue"],
    rules: {
      "vue/block-lang": ["error", { script: { lang: "ts" } }],
      "vue/component-api-style": ["error", ["script-setup"]],
      "vue/define-props-declaration": ["error", "type-based"],
      "vue/no-unused-refs": "error",
      "vue/no-useless-v-bind": "error",
      "vue/prefer-true-attribute-shorthand": "error",
      "vue/no-static-inline-styles": "error",
      "vue/max-template-depth": ["error", { maxDepth: 8 }],
      // The same rules as for scripts, applied to template expressions.
      "vue/eqeqeq": ["error", "always"],
      "vue/prefer-template": "error",
      "vue/object-shorthand": "error",
      "vue/no-useless-concat": "error",
      "vue/no-restricted-syntax": [
        "error",
        {
          selector: "ConditionalExpression ConditionalExpression",
          message: "No nested ternaries in templates: move the logic into a computed or a function.",
        },
      ],
      // TreeArt draws a fixed SVG built in code, with no user input in it.
      "vue/no-v-html": "off",
    },
  },

  {
    files: ["netlify/server/**", "test/**", "*.config.*"],
    languageOptions: { globals: globals.node },
  },
  { files: ["src/**"], languageOptions: { globals: globals.browser } },
  {
    // The server: names that say what they hold, and functions short enough to read in one go.
    files: ["netlify/server/**"],
    rules: {
      "id-length": ["error", { min: 2, exceptions: ["i", "_"], properties: "never" }],
      "max-lines-per-function": ["error", { max: 40, skipBlankLines: true, skipComments: true }],
      complexity: ["error", 10],
      "max-depth": ["error", 3],
      "max-params": ["error", 4],
      "max-statements": ["error", 20],
    },
  },

  skipFormatting,

  {
    // Layout: blank lines that group code into readable steps, and block comments in one shape.
    plugins: { "@stylistic": stylistic },
    rules: {
      "@stylistic/eol-last": ["error", "always"],
      "@stylistic/multiline-comment-style": ["error", "starred-block"],
      "@stylistic/padding-line-between-statements": [
        "error",
        // A blank line after the imports.
        { blankLine: "always", prev: "import", next: "*" },
        { blankLine: "any", prev: "import", next: "import" },
        // const, let and var declarations: grouped, with a blank line above and below each group.
        { blankLine: "always", prev: "*", next: ["const", "let", "var"] },
        { blankLine: "always", prev: ["const", "let", "var"], next: "*" },
        { blankLine: "any", prev: ["const", "let", "var"], next: ["const", "let", "var"] },
        // A blank line above and below every if, interface and type.
        { blankLine: "always", prev: "*", next: ["if", "interface", "type"] },
        { blankLine: "always", prev: ["if", "interface", "type"], next: "*" },
        // A blank line above and below every export, and after every block (loops, functions, try...).
        { blankLine: "always", prev: "*", next: "export" },
        { blankLine: "always", prev: ["export", "block-like"], next: "*" },
        // A blank line after break, continue and return.
        { blankLine: "always", prev: ["break", "continue", "return"], next: "*" },
      ],
    },
  },

  {
    files: ["src/**/*.vue"],
    plugins: { local: { rules: { "vue-setup-order": vueSetupOrder } } },
    rules: {
      // Blocks in the order script, template, style; macros in a fixed order at the top of the script.
      "vue/block-order": ["error", { order: ["script", "template", "style"] }],
      "vue/padding-line-between-blocks": ["error", "always"],
      // Code, then watchers, then lifecycle hooks in the order Vue runs them (eslint-rules/).
      "local/vue-setup-order": "error",
      "vue/define-macros-order": [
        "error",
        { order: ["defineOptions", "defineModel", "defineProps", "defineEmits", "defineSlots"] },
      ],
    },
  },
);
