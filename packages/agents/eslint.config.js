import eslint from '@eslint/js'
import tseslint from 'typescript-eslint'

export default tseslint.config(
  eslint.configs.recommended,
  ...tseslint.configs.recommended,
  {
    ignores: ['dist', 'node_modules', 'coverage'],
  },
  {
    // Domain packages must not depend on the Worker runtime or the worker app.
    files: ['src/**/*.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          paths: [
            {
              name: '@cloudflare/workers-types',
              message:
                'Domain packages must not expose Cloudflare types. Worker bindings and the Sandbox SDK stay in apps/worker adapters.',
            },
            {
              name: 'cloudflare:workers',
              message:
                'Domain packages must not expose Cloudflare types. Worker bindings and the Sandbox SDK stay in apps/worker adapters.',
            },
            {
              name: '@cloudflare/sandbox',
              message:
                'Domain packages must not depend on the Cloudflare Sandbox SDK; it stays behind the ExecutionEnvironment port in apps/worker.',
            },
            {
              name: 'wrangler',
              message:
                'Domain packages are framework-agnostic and must not depend on wrangler.',
            },
            {
              name: '@api-agent-inspector/worker',
              message:
                'Domain packages must not depend on the worker app; the worker app depends on them.',
            },
          ],
        },
      ],
    },
  },
)
