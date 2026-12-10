// ESLint: code quality for the server (TypeScript) and the page (Vue + TypeScript).
// Formatting is Prettier's job (.prettierrc.json); skipFormatting turns off every rule that would fight it.
import { defineConfigWithVueTs, vueTsConfigs } from "@vue/eslint-config-typescript";
import pluginVue from "eslint-plugin-vue";
import skipFormatting from "@vue/eslint-config-prettier/skip-formatting";
import globals from "globals";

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
    files: ["netlify/server/**", "scripts/**", "test/**", "*.config.*"],
    languageOptions: { globals: globals.node },
  },
  { files: ["src/**"], languageOptions: { globals: globals.browser } },

  skipFormatting,
);
