import { Fragment, useState } from 'react'
import { Link } from '@adonisjs/inertia/react'
import { router } from '@inertiajs/react'
import { Icon, type IconName } from '~/layouts/dashboard'
import claudeLogo from '~/assets/claude-log.svg'
import codexLogo from '~/assets/codex-logo.svg'
import openCodeLogo from '~/assets/opencode-logo-light.svg'
import writingIcon from '~/assets/writing.svg'
import { isRunnableProfile, type AgentProfileView } from '~/agent_profiles'

type ApiSummary = {
  id: string
  name: string
  docsUrl: string
}

interface AreaOption {
  id: string
  name: string
  description: string
  icon: IconName
}

const areas: AreaOption[] = [
  {
    id: 'core',
    name: 'Core API integration',
    description: 'Basic API operations and workflows',
    icon: 'apis',
  },
  {
    id: 'sdk',
    name: 'SDK usage',
    description: 'Using the official SDK in real scenarios',
    icon: 'code',
  },
  {
    id: 'errors',
    name: 'Error handling',
    description: 'How agents handle errors and edge cases',
    icon: 'alert',
  },
  {
    id: 'webhooks',
    name: 'Webhooks',
    description: 'Receiving and processing events',
    icon: 'webhook',
  },
]

const authMethods = ['Bearer token', 'API key', 'Basic auth']
const webhookTriggers = ['Automatically after sandbox transaction', 'Manual via webhook URL']
const authMethodValues = {
  'Bearer token': 'bearer_token',
  'API key': 'api_key',
  'Basic auth': 'basic_auth',
} as const
const webhookTriggerValues = {
  'Automatically after sandbox transaction': 'sandbox_transaction',
  'Manual via webhook URL': 'manual_url',
} as const

function pin(displayValue: string) {
  return {
    displayValue,
    immutableRef: `ref:${displayValue}`,
    source: 'control-plane',
    owner: 'platform',
  }
}

function buildSharedPins(apiVersion: string, sdkName: string, sdkVersion: string) {
  return {
    api: pin(apiVersion),
    documentation: pin(`${apiVersion}-docs`),
    sdk: { packageName: sdkName, version: pin(sdkVersion) },
    execution: {
      runtime: pin('go1.24'),
      timeoutMs: 300000,
      resourceLimits: { cpuCores: 2, memoryMb: 1024, diskMb: 2048 },
      networkPolicy: { allowInternet: true, allowedHosts: [] },
    },
  }
}

function AgentLogo({ id, size = 44 }: { id: string; size?: number }) {
  const src = id === 'claude-code' ? claudeLogo : id === 'opencode' ? openCodeLogo : codexLogo

  return <img src={src} width={size} height={size} alt="" aria-hidden="true" />
}

const scenarioMaxLength = 2000

function toggleProfile(list: string[], id: string, profiles: AgentProfileView[]): string[] {
  if (list.includes(id)) return list.filter((item) => item !== id)
  const selectedProfile = profiles.find((profile) => profile.id === id)
  if (!selectedProfile) return list
  return [
    ...list.filter(
      (profileId) =>
        profiles.find((profile) => profile.id === profileId)?.agentId !== selectedProfile.agentId
    ),
    id,
  ]
}

function toggleId(list: string[], id: string): string[] {
  return list.includes(id) ? list.filter((item) => item !== id) : [...list, id]
}

interface ConfigRow {
  label: string
  value: string
  mono?: boolean
}

type ConnectionSummary = {
  sandboxHost: string
  headerNames: string[]
}

export default function EvaluationNew({
  api,
  connection,
  connectionIssue,
  csrfToken,
  profiles,
}: {
  api: ApiSummary
  connection: ConnectionSummary | null
  connectionIssue: string | null
  csrfToken: string
  profiles: AgentProfileView[]
}) {
  const availableProfiles = profiles.filter(isRunnableProfile)
  const defaultProfile =
    availableProfiles.find((profile) => profile.isDefault) ?? availableProfiles[0]
  const [selectedAgents, setSelectedAgents] = useState<string[]>(
    defaultProfile ? [defaultProfile.id] : []
  )
  const [selectedAreas, setSelectedAreas] = useState<string[]>(areas.map((area) => area.id))
  const [apiVersion, setApiVersion] = useState('2026-08')
  const [sdkName, setSdkName] = useState('@acme/payments')
  const [sdkVersion, setSdkVersion] = useState('4.2.0')
  const [authMethod, setAuthMethod] = useState(authMethods[0])
  const [webhookEvent, setWebhookEvent] = useState('payment.succeeded')
  const [webhookTrigger, setWebhookTrigger] = useState(webhookTriggers[0])
  const [webhookOpen, setWebhookOpen] = useState(true)
  const [scenario, setScenario] = useState('')

  const webhooksSelected = selectedAreas.includes('webhooks')

  const canStart =
    connection !== null &&
    selectedAgents.length > 0 &&
    selectedAgents.every((id) =>
      profiles.some((profile) => profile.id === id && isRunnableProfile(profile))
    ) &&
    selectedAreas.length > 0 &&
    (!webhooksSelected || webhookEvent.trim() !== '')

  function submitEvaluation() {
    router.post(
      '/dashboard/evaluations',
      {
        apiId: api.id,
        agentIds: selectedAgents
          .map((profileId) => profiles.find((profile) => profile.id === profileId)?.agentId)
          .filter((agentId): agentId is string => Boolean(agentId)),
        agentProfileIds: selectedAgents,
        areaIds: selectedAreas,
        shared: buildSharedPins(apiVersion, sdkName, sdkVersion),
        authentication: {
          method: authMethodValues[authMethod as keyof typeof authMethodValues],
        },
        webhook: webhooksSelected
          ? {
              event: webhookEvent,
              trigger: webhookTriggerValues[webhookTrigger as keyof typeof webhookTriggerValues],
            }
          : undefined,
        scenario: scenario.trim() || undefined,
      },
      {
        headers: {
          'x-csrf-token': csrfToken,
        },
      }
    )
  }

  const configRows: ConfigRow[] = [
    { label: 'API version', value: apiVersion },
    { label: 'SDK', value: `${sdkName} (${sdkVersion})`, mono: true },
    { label: 'Authentication', value: authMethod },
    { label: 'Sandbox URL', value: connection?.sandboxHost ?? 'Not connected', mono: true },
  ]

  const webhookRows: ConfigRow[] = [
    { label: 'Event', value: webhookEvent, mono: true },
    { label: 'Trigger', value: webhookTrigger },
  ]

  return (
    <div className="eval-page">
      <nav className="eval-breadcrumb" aria-label="Breadcrumb">
        <span>Evaluations</span>
        <span className="eval-breadcrumb-sep">/</span>
        <span className="eval-breadcrumb-current">New</span>
      </nav>

      <div className="eval-head">
        <div>
          <h1 className="eval-title">Evaluation setup</h1>
          <p className="eval-sub">
            Choose your coding agents, what to test, and provide the details.
          </p>
        </div>
        <ol className="eval-stepper">
          {['Setup', 'Run'].map((label, index) => (
            <Fragment key={label}>
              {index > 0 && <li className="eval-step-line" aria-hidden="true" />}
              <li className={`eval-step${index === 0 ? ' eval-step--current' : ''}`}>
                <span className="eval-step-num">{index + 1}</span>
                <span className="eval-step-label">{label}</span>
              </li>
            </Fragment>
          ))}
        </ol>
      </div>

      <div className="eval-layout">
        <div className="eval-main">
          <section className="card">
            <div className="eval-card-head">
              <span className="eval-card-num">1</span>
              <div>
                <h2 className="eval-card-title">Select coding agents</h2>
                <p className="eval-card-sub">Choose which coding agents should run the tests.</p>
              </div>
            </div>
            {profiles.length === 0 && (
              <p className="eval-card-sub">
                Connect an agent profile before starting an evaluation.{' '}
                <Link route="dashboard.agents.new">Add an agent</Link>
              </p>
            )}
            {profiles.length > 0 && availableProfiles.length === 0 && (
              <p className="eval-card-sub">
                Your configured profiles are not runnable yet because their harnesses are not
                available. <Link route="dashboard.agents.index">View agent profiles</Link>
              </p>
            )}
            <div className="eval-agent-grid">
              {profiles.map((agent) => {
                const selected = selectedAgents.includes(agent.id)
                return (
                  <button
                    key={agent.id}
                    type="button"
                    className={`eval-agent${selected ? ' eval-agent--selected' : ''}`}
                    aria-pressed={selected}
                    disabled={!isRunnableProfile(agent)}
                    onClick={() =>
                      setSelectedAgents(toggleProfile(selectedAgents, agent.id, profiles))
                    }
                  >
                    <span className="eval-agent-check" aria-hidden="true">
                      {selected && <Icon name="check" size={11} />}
                    </span>
                    <span className="eval-agent-logo">
                      <AgentLogo id={agent.agentId} />
                    </span>
                    <span className="eval-agent-name">{agent.name}</span>
                    <span className="eval-agent-vendor">
                      {agent.harnessAvailable
                        ? `${agent.providerName} · ${agent.modelName}`
                        : 'Harness coming soon'}
                    </span>
                  </button>
                )
              })}
            </div>
          </section>

          <section className="card">
            <div className="eval-card-head">
              <span className="eval-card-num">2</span>
              <div>
                <h2 className="eval-card-title">What do you want to test?</h2>
                <p className="eval-card-sub">
                  Choose the areas you want to include in this evaluation.
                </p>
              </div>
            </div>
            <div className="eval-area-grid">
              {areas.map((area) => {
                const selected = selectedAreas.includes(area.id)
                return (
                  <button
                    key={area.id}
                    type="button"
                    className={`eval-area${selected ? ' eval-area--selected' : ''}`}
                    aria-pressed={selected}
                    onClick={() => setSelectedAreas(toggleId(selectedAreas, area.id))}
                  >
                    <span className="eval-area-check" aria-hidden="true">
                      {selected && <Icon name="check" size={11} />}
                    </span>
                    <span className="eval-area-icon">
                      <Icon name={area.icon} size={20} />
                    </span>
                    <span className="eval-area-meta">
                      <span className="eval-area-name">{area.name}</span>
                      <span className="eval-area-desc">{area.description}</span>
                    </span>
                  </button>
                )
              })}
            </div>
          </section>

          <section className="card">
            <div className="eval-card-head">
              <span className="eval-card-num">3</span>
              <div>
                <h2 className="eval-card-title">Provide the required information</h2>
                <p className="eval-card-sub">
                  These details are used to generate realistic test cases for the selected tests.
                </p>
              </div>
            </div>

            <div className="eval-fields eval-fields--three">
              <div className="eval-field">
                <label className="eval-label" htmlFor="eval-api-version">
                  Current API version
                </label>
                <input
                  className="eval-input"
                  id="eval-api-version"
                  value={apiVersion}
                  onChange={(event) => setApiVersion(event.target.value)}
                />
                <p className="eval-hint">The version of your API to test against.</p>
              </div>
              <div className="eval-field">
                <label className="eval-label" htmlFor="eval-sdk-name">
                  Official SDK
                </label>
                <input
                  className="eval-input"
                  id="eval-sdk-name"
                  value={sdkName}
                  onChange={(event) => setSdkName(event.target.value)}
                />
                <p className="eval-hint">Package name (e.g. npm, PyPI).</p>
              </div>
              <div className="eval-field">
                <label className="eval-label" htmlFor="eval-sdk-version">
                  SDK version
                </label>
                <input
                  className="eval-input"
                  id="eval-sdk-version"
                  value={sdkVersion}
                  onChange={(event) => setSdkVersion(event.target.value)}
                />
                <p className="eval-hint">Version to use in tests.</p>
              </div>
            </div>

            <div className="eval-fields eval-fields--two">
              <div className="eval-field">
                <label className="eval-label" htmlFor="eval-auth">
                  Authentication
                </label>
                <div className="eval-select-wrap">
                  <select
                    id="eval-auth"
                    className="eval-input eval-select"
                    value={authMethod}
                    onChange={(event) => setAuthMethod(event.target.value)}
                  >
                    {authMethods.map((method) => (
                      <option key={method}>{method}</option>
                    ))}
                  </select>
                  <span className="eval-select-chevron">
                    <Icon name="chevron" size={14} />
                  </span>
                </div>
                <p className="eval-hint">How requests should be authenticated.</p>
              </div>
              <div className="eval-field">
                <label className="eval-label" htmlFor="eval-sandbox-url">
                  Sandbox URL
                </label>
                <input
                  className="eval-input"
                  id="eval-sandbox-url"
                  value={connection?.sandboxHost ?? ''}
                  readOnly
                />
                {connection ? (
                  <p className="eval-hint">
                    From the saved API connection. Headers sent: {connection.headerNames.join(', ')}
                    .
                  </p>
                ) : (
                  <p className="eval-hint">
                    {connectionIssue ?? 'This API is not connected.'}{' '}
                    <Link route="dashboard.apis.connection" routeParams={{ id: api.id }}>
                      Set up the API connection
                    </Link>
                  </p>
                )}
              </div>
            </div>

            {webhooksSelected && (
              <div className="eval-webhook">
                <button
                  type="button"
                  className="eval-webhook-head"
                  aria-expanded={webhookOpen}
                  onClick={() => setWebhookOpen(!webhookOpen)}
                >
                  <span className="eval-webhook-icon">
                    <Icon name="webhook" size={18} />
                  </span>
                  <span className="eval-webhook-meta">
                    <span className="eval-webhook-title">Webhook configuration</span>
                    <span className="eval-webhook-sub">
                      Required because you selected Webhooks.
                    </span>
                  </span>
                  <span className={`eval-webhook-chevron${webhookOpen ? '' : ' is-closed'}`}>
                    <Icon name="chevron" size={16} />
                  </span>
                </button>
                {webhookOpen && (
                  <div className="eval-webhook-body">
                    <div className="eval-fields eval-fields--two">
                      <div className="eval-field">
                        <label className="eval-label" htmlFor="eval-webhook-event">
                          Event
                        </label>
                        <input
                          className="eval-input"
                          id="eval-webhook-event"
                          value={webhookEvent}
                          onChange={(event) => setWebhookEvent(event.target.value)}
                        />
                        <p className="eval-hint">Which event should we trigger?</p>
                      </div>
                      <div className="eval-field">
                        <label className="eval-label" htmlFor="eval-webhook-trigger">
                          How should we trigger it?
                        </label>
                        <div className="eval-select-wrap">
                          <select
                            id="eval-webhook-trigger"
                            className="eval-input eval-select"
                            value={webhookTrigger}
                            onChange={(event) => setWebhookTrigger(event.target.value)}
                          >
                            {webhookTriggers.map((trigger) => (
                              <option key={trigger}>{trigger}</option>
                            ))}
                          </select>
                          <span className="eval-select-chevron">
                            <Icon name="chevron" size={14} />
                          </span>
                        </div>
                        <p className="eval-hint">
                          We&rsquo;ll simulate a real transaction and trigger the event.
                        </p>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            )}
          </section>

          <section className="card">
            <div className="eval-card-head">
              <span className="eval-card-num">4</span>
              <div>
                <h2 className="eval-card-title">Describe what you want the agent to build</h2>
                <p className="eval-card-sub">
                  Describe your scenario or task. Don&rsquo;t worry about implementation details.
                </p>
              </div>
            </div>
            <div className="eval-field eval-scenario-field">
              <div className="eval-textarea-wrap">
                <textarea
                  id="eval-scenario"
                  className="eval-textarea"
                  rows={4}
                  maxLength={scenarioMaxLength}
                  placeholder="Example: Build a small CLI tool that creates a payment, checks the status, and handles webhooks…"
                  value={scenario}
                  onChange={(event) => setScenario(event.target.value)}
                />
                <span className="eval-textarea-counter" aria-hidden="true">
                  {scenario.length}/{scenarioMaxLength}
                </span>
              </div>
            </div>
          </section>

          <div className="eval-footer">
            <Link route="dashboard.overview" className="btn-outline">
              Cancel
            </Link>
            <button
              className="btn-primary"
              type="button"
              disabled={!canStart}
              onClick={submitEvaluation}
            >
              Start evaluation
              <Icon name="arrow" size={14} />
            </button>
          </div>
        </div>

        <aside className="eval-summary">
          <h2 className="eval-summary-title">Summary</h2>
          <p className="eval-summary-sub">
            Review your configuration before running the evaluation.
          </p>

          <div className="eval-summary-section">
            <h3 className="eval-summary-label">API</h3>
            <div className="eval-summary-api">
              <span className="eval-summary-avatar" aria-hidden="true">
                {api.name.slice(0, 1).toUpperCase()}
              </span>
              <div className="eval-summary-api-meta">
                <div className="eval-summary-api-row">
                  <span className="eval-summary-api-name">{api.name}</span>
                  {connection ? (
                    <span className="badge badge--completed">
                      <span className="badge-dot" />
                      Connected
                    </span>
                  ) : (
                    <span className="badge badge--warning">
                      <span className="badge-dot" />
                      Not connected
                    </span>
                  )}
                </div>
                <a
                  href={api.docsUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="eval-summary-docs"
                >
                  {api.docsUrl}
                  <span className="eval-summary-docs-external">
                    <Icon name="external" size={12} />
                  </span>
                </a>
              </div>
            </div>
          </div>

          <div className="eval-summary-section">
            <h3 className="eval-summary-label">Coding agents</h3>
            <ul className="eval-summary-list">
              {profiles
                .filter((agent) => selectedAgents.includes(agent.id))
                .map((agent) => (
                  <li key={agent.id} className="eval-summary-item">
                    <span className="eval-summary-item-logo">
                      <AgentLogo id={agent.agentId} size={20} />
                    </span>
                    {agent.name}
                  </li>
                ))}
            </ul>
          </div>

          <div className="eval-summary-section">
            <h3 className="eval-summary-label">Evaluation areas</h3>
            <ul className="eval-summary-list">
              {areas
                .filter((area) => selectedAreas.includes(area.id))
                .map((area) => (
                  <li key={area.id} className="eval-summary-item">
                    <span className="eval-summary-item-icon">
                      <Icon name={area.icon} size={16} />
                    </span>
                    {area.name}
                  </li>
                ))}
            </ul>
          </div>

          <div className="eval-summary-section">
            <h3 className="eval-summary-label">Configuration</h3>
            <dl className="eval-summary-rows">
              {configRows.map((row) => (
                <div key={row.label} className="eval-summary-row">
                  <dt>{row.label}</dt>
                  <dd className={row.mono ? 'eval-summary-row-value--mono' : undefined}>
                    {row.value}
                  </dd>
                </div>
              ))}
            </dl>
          </div>

          {webhooksSelected && (
            <div className="eval-summary-section">
              <h3 className="eval-summary-label">Webhook</h3>
              <dl className="eval-summary-rows">
                {webhookRows.map((row) => (
                  <div key={row.label} className="eval-summary-row">
                    <dt>{row.label}</dt>
                    <dd className={row.mono ? 'eval-summary-row-value--mono' : undefined}>
                      {row.value}
                    </dd>
                  </div>
                ))}
              </dl>
            </div>
          )}

          <div className="eval-summary-section">
            <h3 className="eval-summary-label">Scenario</h3>
            <div className="eval-summary-scenario">
              <span className="eval-summary-scenario-icon">
                <img src={writingIcon} width={22} height={22} alt="" aria-hidden="true" />
              </span>
              <span className="eval-summary-scenario-text">
                {scenario.trim() ? 'Custom scenario provided' : 'No scenario provided'}
              </span>
              {scenario.trim() && (
                <span className="badge badge--completed">
                  <Icon name="check" size={10} />
                  Ready
                </span>
              )}
            </div>
          </div>
        </aside>
      </div>
    </div>
  )
}
