const js = require("@eslint/js");
const globals = require("globals");

module.exports = [
    js.configs.recommended,
    {
        languageOptions: {
            ecmaVersion: 2023,
            sourceType: "commonjs",
            globals: globals.node,
        },
        rules: {
            // Output goes through utils/logger.js; console.table is only used by the EXPLAIN script.
            "no-console": ["error", { allow: ["table"] }],
            "no-unused-vars": ["error", { argsIgnorePattern: "^_" }],
        },
    },
];
