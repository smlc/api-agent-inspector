import eslint from "@eslint/js";
import tseslint from "typescript-eslint";
import { providerNeutralDomainRules } from "../../eslint.domain-rules.mjs";

export default tseslint.config(
  eslint.configs.recommended,
  ...tseslint.configs.recommended,
  {
    ignores: ["dist", "node_modules", "coverage"],
  },
  {
    // Domain packages must stay provider-neutral and must not depend on the worker app.
    files: ["src/**/*.ts"],
    rules: providerNeutralDomainRules,
  },
);
