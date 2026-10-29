import eslint from "@eslint/js";
import tseslint from "typescript-eslint";
import { providerNeutralDomainRules } from "../../eslint.domain-rules.mjs";

export default tseslint.config(
  eslint.configs.recommended,
  ...tseslint.configs.recommended,
  { ignores: ["dist", "node_modules", "coverage"] },
  {
    files: ["src/**/*.ts"],
    rules: providerNeutralDomainRules,
  },
);
