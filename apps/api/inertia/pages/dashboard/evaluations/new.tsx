import { Fragment, useState } from 'react'
import { Link } from '@adonisjs/inertia/react'
import { Icon, type IconName } from '~/layouts/dashboard'

type ApiSummary = {
  name: string
  docsUrl: string
}

interface AgentOption {
  id: string
  name: string
  vendor: string
}

interface AreaOption {
  id: string
  name: string
  description: string
  icon: IconName
}

const agents: AgentOption[] = [
  { id: 'codex', name: 'Codex', vendor: 'OpenAI' },
  { id: 'claude-code', name: 'Claude Code', vendor: 'Anthropic' },
  { id: 'opencode', name: 'OpenCode', vendor: 'Open source' },
]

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

const authMethods = ['Bearer token', 'API key', 'OAuth 2.0', 'Basic auth']
const webhookTriggers = ['Automatically after sandbox transaction', 'Manual via webhook URL']

function CodexMark({ size }: { size: number }) {
  return (
    <svg
      viewBox="0 0 24 24"
      width={size}
      height={size}
      fill="none"
      stroke="var(--color-charcoal)"
      strokeWidth={1.6}
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M12 2.5 20.23 7.25v9.5L12 21.5l-8.23-4.75v-9.5L12 2.5z" />
      <path d="M12 7.4v9.2" />
      <path d="M8.1 9.7l7.8 4.6" />
      <path d="M15.9 9.7l-7.8 4.6" />
    </svg>
  )
}

function ClaudeMark({ size }: { size: number }) {
  return (
    <svg
      viewBox="0 0 24 24"
      width={size}
      height={size}
      fill="none"
      stroke="var(--color-tangerine)"
      strokeWidth={2.2}
      strokeLinecap="round"
      aria-hidden="true"
    >
      {[0, 40, 80, 120, 160, 200, 240, 280, 320].map((angle) => (
        <line key={angle} x1="12" y1="2.8" x2="12" y2="8.6" transform={`rotate(${angle} 12 12)`} />
      ))}
    </svg>
  )
}

function OpenCodeMark({ size }: { size: number }) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} aria-hidden="true">
      <rect x="2.5" y="2.5" width="19" height="19" rx="5" fill="var(--color-charcoal)" />
      <rect
        x="7.5"
        y="7.5"
        width="9"
        height="9"
        rx="1.5"
        fill="none"
        stroke="var(--color-canvas-white)"
        strokeWidth={1.8}
      />
    </svg>
  )
}

function AgentLogo({ id, size = 44 }: { id: string; size?: number }) {
  if (id === 'claude-code') return <ClaudeMark size={size} />
  if (id === 'opencode') return <OpenCodeMark size={size} />
  return <CodexMark size={size} />
}

function toggleId(list: string[], id: string): string[] {
  return list.includes(id) ? list.filter((item) => item !== id) : [...list, id]
}

interface ConfigRow {
  label: string
  value: string
  mono?: boolean
}

export default function EvaluationNew({ api }: { api: ApiSummary }) {
  const [selectedAgents, setSelectedAgents] = useState<string[]>(['codex'])
  const [selectedAreas, setSelectedAreas] = useState<string[]>(areas.map((area) => area.id))
  const [apiVersion, setApiVersion] = useState('2026-08')
  const [sdkName, setSdkName] = useState('@acme/payments')
  const [sdkVersion, setSdkVersion] = useState('4.2.0')
  const [authMethod, setAuthMethod] = useState(authMethods[0])
  const [sandboxUrl, setSandboxUrl] = useState('https://sandbox.acme.com')
  const [webhookEvent, setWebhookEvent] = useState('payment.succeeded')
  const [webhookTrigger, setWebhookTrigger] = useState(webhookTriggers[0])
  const [webhookOpen, setWebhookOpen] = useState(true)

  const webhooksSelected = selectedAreas.includes('webhooks')

  const configRows: ConfigRow[] = [
    { label: 'API version', value: apiVersion },
    { label: 'SDK', value: `${sdkName} (${sdkVersion})`, mono: true },
    { label: 'Authentication', value: authMethod },
    { label: 'Sandbox URL', value: sandboxUrl, mono: true },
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
            Choose your coding agents, what to test, and provide a few details.
          </p>
        </div>
        <ol className="eval-stepper">
          {[1, 2, 3].map((step, index) => (
            <Fragment key={step}>
              {index > 0 && <li className="eval-step-line" aria-hidden="true" />}
              <li className={`eval-step${index === 0 ? ' eval-step--current' : ''}`}>
                <span className="eval-step-num">{step}</span>
                <span className="eval-step-label">{['Setup', 'Review', 'Run'][index]}</span>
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
            <div className="eval-agent-grid">
              {agents.map((agent) => {
                const selected = selectedAgents.includes(agent.id)
                return (
                  <button
                    key={agent.id}
                    type="button"
                    className={`eval-agent${selected ? ' eval-agent--selected' : ''}`}
                    aria-pressed={selected}
                    onClick={() => setSelectedAgents(toggleId(selectedAgents, agent.id))}
                  >
                    <span className="eval-agent-check" aria-hidden="true">
                      {selected && <Icon name="check" size={11} />}
                    </span>
                    <span className="eval-agent-logo">
                      <AgentLogo id={agent.id} />
                    </span>
                    <span className="eval-agent-name">{agent.name}</span>
                    <span className="eval-agent-vendor">{agent.vendor}</span>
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
                    <span className="eval-area-name">{area.name}</span>
                    <span className="eval-area-desc">{area.description}</span>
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
                  type="url"
                  value={sandboxUrl}
                  onChange={(event) => setSandboxUrl(event.target.value)}
                />
                <p className="eval-hint">
                  Base URL for testing. This will be used for all API calls.
                </p>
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

            <div className="eval-footer">
              <Link route="dashboard.overview" className="btn-outline">
                Cancel
              </Link>
              <button className="btn-primary" type="button">
                Continue
                <Icon name="arrow" size={14} />
              </button>
            </div>
          </section>
        </div>

        <aside className="eval-summary">
          <h2 className="eval-summary-title">Summary</h2>
          <p className="eval-summary-sub">Review your configuration before continuing.</p>

          <div className="eval-summary-api">
            <span className="eval-summary-avatar" aria-hidden="true">
              {api.name.slice(0, 1).toUpperCase()}
            </span>
            <div className="eval-summary-api-meta">
              <div className="eval-summary-api-row">
                <span className="eval-summary-api-name">{api.name}</span>
                <span className="badge badge--completed">
                  <span className="badge-dot" />
                  Connected
                </span>
              </div>
              <a href={api.docsUrl} target="_blank" rel="noreferrer" className="eval-summary-docs">
                {api.docsUrl}
                <span className="eval-summary-docs-external">
                  <Icon name="external" size={12} />
                </span>
              </a>
            </div>
          </div>

          <div className="eval-summary-section">
            <h3 className="eval-summary-label">Coding agents</h3>
            <ul className="eval-summary-list">
              {agents
                .filter((agent) => selectedAgents.includes(agent.id))
                .map((agent) => (
                  <li key={agent.id} className="eval-summary-item">
                    <span className="eval-summary-item-logo">
                      <AgentLogo id={agent.id} size={20} />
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
        </aside>
      </div>
    </div>
  )
}
