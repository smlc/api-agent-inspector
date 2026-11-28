import eslint from "@eslint/js";
import tseslint from "typescript-eslint";
import { boundaryPlugin } from "./eslint-rules/boundary.mjs";

const workerRuntimeModules = [
  "effect",
  "pg",
  "@cloudflare/sandbox",
  "cloudflare:workers",
  "@cloudflare/workers-types",
  "wrangler",
];

const testingGlob = "**/testing/**";

const entrypointRestrictions = [
  "error",
  {
    paths: workerRuntimeModules.map((name) => ({
      name,
      message: `${name} belongs to the run execution module (src/run) or an adapter (src/adapters), not the Worker entrypoint. Keep src/main.ts and src/index.ts as thin adapters over run/index.js.`,
    })),
    patterns: [
      {
        group: [testingGlob],
        message:
          "The Worker entrypoint must not import test doubles from src/testing/.",
      },
    ],
  },
];

const productionRestrictions = [
  "error",
  {
    patterns: [
      {
        group: [testingGlob],
        message:
          "Production code must not import test doubles from src/testing/. Doubles are for tests and src/dev only.",
      },
    ],
  },
];

const runModuleRestrictions = [
  "error",
  {
    patterns: [
      {
        group: ["**/adapters/**"],
        message:
          "The run execution module must depend on ports, not concrete adapters. Adapters implement the ports in src/run and are wired by composition.",
      },
      {
        group: [testingGlob],
        message:
          "The run execution module must not import test doubles from src/testing/.",
      },
    ],
  },
];

export default tseslint.config(
  eslint.configs.recommended,
  ...tseslint.configs.recommended,
  {
    ignores: [".wrangler", "dist", "node_modules", "coverage"],
  },

  // The Worker entrypoint is a thin adapter over the run execution module.
  {
    files: ["src/main.ts", "src/index.ts"],
    rules: {
      "no-restricted-imports": entrypointRestrictions,
    },
  },

  // No test doubles in shipped code (tests and src/dev are exempt).
  {
    files: ["src/**/*.ts"],
    ignores: [
      "src/**/*.test.ts",
      "src/testing/**",
      "src/dev/**",
      "src/main.ts",
      "src/index.ts",
    ],
    rules: {
      "no-restricted-imports": productionRestrictions,
    },
  },

  // The run execution module depends on ports, not adapters.
  {
    files: ["src/run/**/*.ts"],
    ignores: ["src/**/*.test.ts"],
    rules: {
      "no-restricted-imports": runModuleRestrictions,
    },
  },

  // Tests reuse the shared doubles instead of re-implementing ports.
  {
    files: ["src/**/*.test.ts"],
    plugins: { boundary: boundaryPlugin },
    rules: {
      "boundary/no-port-reimplementation-in-tests": "error",
    },
  },

  // Artifacts reach the store only through the sanitizing, lease-fenced path.
  {
    files: ["src/**/*.ts"],
    ignores: ["src/**/*.test.ts", "src/run/artifact_collection.ts"],
    plugins: { boundary: boundaryPlugin },
    rules: {
      "boundary/no-artifact-store-access": "error",
    },
  },
);
