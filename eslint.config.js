import js from "@eslint/js";
import prettier from "eslint-config-prettier";
import { defineConfig, globalIgnores } from "eslint/config";
import tseslint from "typescript-eslint";

export default defineConfig(
  globalIgnores(["dist/", "node_modules/", ".cache/", ".vercel/", "public/"]),
  js.configs.recommended,
  tseslint.configs.strictTypeChecked,
  tseslint.configs.stylisticTypeChecked,
  // Formatting is Prettier's: every rule that would argue with it is switched off here.
  prettier,
  {
    languageOptions: {
      parserOptions: { projectService: true, tsconfigRootDir: import.meta.dirname },
    },
    // A rule that is set aside for a line has to have been broken there, or the setting aside goes.
    linterOptions: { reportUnusedDisableDirectives: "error" },
    rules: {
      curly: ["error", "all"],
      "default-case-last": "error",
      // "== null" is the one loose comparison that is meant: it asks after null and undefined together.
      eqeqeq: ["error", "smart"],
      "no-else-return": "error",
      "no-implicit-coercion": ["error", { boolean: false }],
      "no-lonely-if": "error",
      // One value given to several things at once is allowed: a declaration that does it is not.
      "no-multi-assign": ["error", { ignoreNonDeclaration: true }],
      "no-param-reassign": "error",
      "no-return-assign": "error",
      "no-sequences": "error",
      "no-unneeded-ternary": "error",
      "no-useless-assignment": "error",
      "no-useless-concat": "error",
      "no-useless-return": "error",
      "object-shorthand": "error",
      "one-var": ["error", "never"],
      "prefer-arrow-callback": "error",
      "prefer-exponentiation-operator": "error",
      "prefer-object-spread": "error",
      "prefer-template": "error",

      "@typescript-eslint/consistent-return": "error",
      "@typescript-eslint/consistent-type-exports": "error",
      "@typescript-eslint/consistent-type-imports": ["error", { fixStyle: "inline-type-imports" }],
      "@typescript-eslint/default-param-last": "error",
      "@typescript-eslint/explicit-module-boundary-types": "error",
      "@typescript-eslint/method-signature-style": ["error", "property"],
      "@typescript-eslint/no-import-type-side-effects": "error",
      "@typescript-eslint/no-loop-func": "error",
      // A lone underscore stands for what is not used, and so for nothing that can be mistaken.
      "@typescript-eslint/no-shadow": ["error", { allow: ["_"] }],
      "@typescript-eslint/prefer-readonly": "error",
      "@typescript-eslint/require-array-sort-compare": "error",
      "@typescript-eslint/switch-exhaustiveness-check": [
        "error",
        { considerDefaultExhaustiveForUnions: true },
      ],

      // A name that begins with an underscore says that it is there to be left unused.
      "@typescript-eslint/no-unused-vars": [
        "error",
        { argsIgnorePattern: "^_", destructuredArrayIgnorePattern: "^_", varsIgnorePattern: "^_" },
      ],
      // A function that awaits nothing and is async all the same is one that answers to something
      // asynchronous, and that fails by rejecting whatever it fails at: both are meant.
      "@typescript-eslint/require-await": "off",
      // "||" after a string is meant to pass over an empty one as it does over none.
      "@typescript-eslint/prefer-nullish-coalescing": [
        "error",
        { ignorePrimitives: { string: true } },
      ],
      // A returned call in an arrow's shorthand is how callbacks are written throughout.
      "@typescript-eslint/no-confusing-void-expression": ["error", { ignoreArrowShorthand: true }],
      // With noUncheckedIndexedAccess on, an index that is known to be in range has to be asserted.
      "@typescript-eslint/no-non-null-assertion": "off",
      // Numbers and booleans are written into strings everywhere: CSS lengths, shader sources, logs.
      "@typescript-eslint/restrict-template-expressions": [
        "error",
        { allowBoolean: true, allowNumber: true },
      ],
    },
  },
  {
    // bun:test types a matcher the same whether or not it follows `.rejects`, so one that has to be
    // awaited looks to the linter like one that gives nothing back.
    files: ["tests/**"],
    rules: {
      "@typescript-eslint/await-thenable": "off",
      "@typescript-eslint/no-confusing-void-expression": "off",
    },
  },
  { files: ["**/*.js"], extends: [tseslint.configs.disableTypeChecked] },
);
