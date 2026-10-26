const providerNeutralMessage =
  "Domain packages stay provider-neutral: Cloudflare imports, runtime types, bindings, and SDKs belong in apps/worker adapters. Express the need as a provider-neutral type or a port instead.";

const cloudflareRuntimeTypes = [
  "Container",
  "DurableObject",
  "DurableObjectState",
  "DurableObjectStorage",
  "DurableObjectNamespace",
  "DurableObjectId",
  "ExecutionContext",
  "Fetcher",
  "Hyperdrive",
  "MessageBatch",
  "Queue",
  "R2Bucket",
  "R2Object",
];

export const providerNeutralDomainRules = {
  "no-restricted-imports": [
    "error",
    {
      paths: [
        {
          name: "wrangler",
          message:
            "Domain packages are framework-agnostic and must not depend on wrangler.",
        },
        {
          name: "@api-agent-inspector/worker",
          message:
            "Domain packages must not depend on the worker app; the worker app depends on them.",
        },
      ],
      patterns: [
        {
          group: ["@cloudflare/*", "cloudflare:*"],
          message: providerNeutralMessage,
        },
      ],
    },
  ],
  "no-restricted-syntax": [
    "error",
    {
      selector: `TSTypeReference[typeName.name=/^(${cloudflareRuntimeTypes.join("|")})$/]`,
      message: providerNeutralMessage,
    },
  ],
};
