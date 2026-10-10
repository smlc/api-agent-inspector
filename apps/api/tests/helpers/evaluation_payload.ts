import type { EvaluationSharedPins } from '@api-agent-inspector/shared'

function pin(displayValue: string) {
  return {
    displayValue,
    immutableRef: `ref:${displayValue}`,
    source: 'control-plane',
    owner: 'platform',
  }
}

export const validSharedPins: EvaluationSharedPins = {
  api: pin('2026-08'),
  documentation: pin('2026-08-docs'),
  sdk: { packageName: '@acme/payments', version: pin('4.2.0') },
  execution: {
    runtime: pin('go1.24'),
    timeoutMs: 300000,
    resourceLimits: { cpuCores: 2, memoryMb: 1024, diskMb: 2048 },
    networkPolicy: {
      allowInternet: false,
      allowedHosts: ['sandbox.acme.com', 'docs.acme.com'],
    },
  },
}
