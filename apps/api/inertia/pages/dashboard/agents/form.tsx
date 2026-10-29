import '../../../css/agents.css'
import type { FC, FormEvent } from 'react'
import { useMemo, useState } from 'react'
import { Link } from '@adonisjs/inertia/react'
import { router } from '@inertiajs/react'
import type { JSONDataTypes } from '@adonisjs/core/types/transformers'

type AgentProfileOption = Record<string, JSONDataTypes> & {
  agentId: string
  agentName: string
  vendor: string
  runnable: boolean
  provider: string
  providerName: string
  model: string
  modelName: string
  reasoningEfforts: string[]
}

type SavedProfile = Record<string, JSONDataTypes> & {
  id: string
  name: string
  agentId: string
  provider: string
  model: string
  reasoningEffort: string
  keySuffix: string
  isDefault: boolean
}

type Props = Record<string, JSONDataTypes> & {
  mode: 'create' | 'edit'
  profile: SavedProfile | null
  options: AgentProfileOption[]
  csrfToken: string
  credentialStorageReady: boolean
}

const AgentProfileForm: FC<Props> = ({
  mode,
  profile,
  options,
  csrfToken,
  credentialStorageReady,
}) => {
  const [agentId, setAgentId] = useState(profile?.agentId ?? options[0]?.agentId ?? 'codex')
  const [provider, setProvider] = useState(profile?.provider ?? options[0]?.provider ?? 'openai')
  const option = useMemo(
    () =>
      options.find((item) => item.agentId === agentId && item.provider === provider) ?? options[0],
    [agentId, options, provider]
  )
  const [name, setName] = useState(
    profile?.name ?? `${option?.agentName ?? 'Codex'} · ${option?.modelName ?? 'GPT-5'}`
  )
  const [model, setModel] = useState(profile?.model ?? option?.model ?? '')
  const [reasoningEffort, setReasoningEffort] = useState(
    profile?.reasoningEffort ?? option?.reasoningEfforts[2] ?? 'high'
  )
  const [apiKey, setApiKey] = useState('')
  const [isDefault, setIsDefault] = useState(profile?.isDefault ?? false)
  const [connectionState, setConnectionState] = useState<
    'idle' | 'checking' | 'verified' | 'failed'
  >(profile ? 'verified' : 'idle')

  const providers = [
    ...new Map(
      options.filter((item) => item.agentId === agentId).map((item) => [item.provider, item])
    ).values(),
  ]
  const models = options.filter((item) => item.agentId === agentId && item.provider === provider)
  const needsNewKey = Boolean(profile && profile.provider !== provider)
  const canSave = Boolean(
    credentialStorageReady &&
    option &&
    (apiKey.trim()
      ? connectionState === 'verified'
      : profile && !needsNewKey && connectionState === 'verified')
  )

  function changeAgent(nextAgentId: string) {
    const nextOption = options.find((item) => item.agentId === nextAgentId)
    setAgentId(nextAgentId)
    setProvider(nextOption?.provider ?? '')
    setModel(nextOption?.model ?? '')
    setName(`${nextOption?.agentName ?? 'Agent'} · ${nextOption?.modelName ?? 'Model'}`)
    setReasoningEffort(nextOption?.reasoningEfforts[2] ?? 'high')
    if (!nextOption?.runnable) setIsDefault(false)
    setApiKey('')
    setConnectionState('idle')
  }

  function changeProvider(nextProvider: string) {
    const nextOption = options.find(
      (item) => item.agentId === agentId && item.provider === nextProvider
    )
    setProvider(nextProvider)
    setModel(nextOption?.model ?? '')
    setName(`${nextOption?.agentName ?? 'Agent'} · ${nextOption?.modelName ?? 'Model'}`)
    if (!nextOption?.runnable) setIsDefault(false)
    setApiKey('')
    setConnectionState('idle')
  }

  async function testConnection() {
    if (!option || (!apiKey.trim() && !profile)) return
    setConnectionState('checking')
    try {
      const response = await fetch(
        apiKey.trim()
          ? '/dashboard/agents/test-connection'
          : `/dashboard/agents/${profile?.id}/test-connection`,
        {
          method: 'POST',
          headers: { 'content-type': 'application/json', 'x-csrf-token': csrfToken },
          ...(apiKey.trim()
            ? { body: JSON.stringify({ agentId, provider, apiKey: apiKey.trim() }) }
            : {}),
        }
      )
      setConnectionState(response.ok ? 'verified' : 'failed')
    } catch {
      setConnectionState('failed')
    }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!canSave) return
    const data = {
      name,
      agentId,
      provider,
      model,
      reasoningEffort,
      apiKey: apiKey.trim() || undefined,
      isDefault,
    }
    const requestOptions = { headers: { 'x-csrf-token': csrfToken } }
    if (profile) router.put(`/dashboard/agents/${profile.id}`, data, requestOptions)
    else router.post('/dashboard/agents', data, requestOptions)
  }

  return (
    <div className="agents-page agents-page--form">
      <Link route="dashboard.agents.index" className="agents-back-link">
        ← Back to agents
      </Link>
      <div className="agents-heading agents-heading--form">
        <div>
          <span className="agents-eyebrow">
            {mode === 'create' ? 'New reusable profile' : 'Reusable profile'}
          </span>
          <h1>{profile ? 'Edit agent' : 'Connect an agent'}</h1>
          <p>Set it up once. We’ll verify your provider key before saving it for reuse.</p>
        </div>
      </div>

      <div className="agents-progress">
        <span className="agents-progress-step agents-progress-step--active">
          <b>1</b> Agent details
        </span>
        <span className="agents-progress-line" />
        <span className="agents-progress-step">
          <b>2</b> Verify connection
        </span>
      </div>

      <form className="agents-setup-layout" onSubmit={submit}>
        <div className="agents-setup-main">
          <section className="agents-setup-card">
            <div className="agents-card-heading">
              <span className="agents-step-number">1</span>
              <div>
                <h2>Choose your agent</h2>
                <p>Select the harness and provider for this profile.</p>
              </div>
            </div>
            <div className="agents-field">
              <label htmlFor="agent-profile-name">Profile name</label>
              <input
                id="agent-profile-name"
                value={name}
                onChange={(event) => setName(event.target.value)}
                required
                maxLength={120}
              />
              <small>Use a name your team will recognize in the evaluation picker.</small>
            </div>
            <div className="agents-fields-grid">
              <div className="agents-field">
                <label htmlFor="agent-harness">Agent harness</label>
                <select
                  id="agent-harness"
                  value={agentId}
                  onChange={(event) => changeAgent(event.target.value)}
                >
                  {[...new Map(options.map((item) => [item.agentId, item])).values()].map(
                    (item) => (
                      <option key={item.agentId} value={item.agentId}>
                        {item.agentName}
                        {!item.runnable ? ' · coming soon' : ''}
                      </option>
                    )
                  )}
                </select>
              </div>
              <div className="agents-field">
                <label htmlFor="agent-provider">Model provider</label>
                <select
                  id="agent-provider"
                  value={provider}
                  onChange={(event) => changeProvider(event.target.value)}
                >
                  {providers.map((item) => (
                    <option key={item.provider} value={item.provider}>
                      {item.providerName}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div className="agents-fields-grid">
              <div className="agents-field">
                <label htmlFor="agent-model">Model</label>
                <select
                  id="agent-model"
                  value={model}
                  onChange={(event) => {
                    setModel(event.target.value)
                    setConnectionState('idle')
                  }}
                >
                  {models.map((item) => (
                    <option key={item.model} value={item.model}>
                      {item.modelName}
                    </option>
                  ))}
                </select>
              </div>
              <div className="agents-field">
                <label htmlFor="agent-reasoning">Reasoning effort</label>
                <select
                  id="agent-reasoning"
                  value={reasoningEffort}
                  onChange={(event) => setReasoningEffort(event.target.value)}
                >
                  {(option?.reasoningEfforts ?? []).map((effort) => (
                    <option key={effort} value={effort}>
                      {effort[0]?.toUpperCase()}
                      {effort.slice(1)}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </section>

          <section className="agents-setup-card">
            <div className="agents-card-heading">
              <span className="agents-step-number">2</span>
              <div>
                <h2>Provider connection</h2>
                <p>
                  Your key is encrypted at rest and attached to provider requests outside the
                  sandbox.
                </p>
              </div>
            </div>
            <div className="agents-field">
              <label htmlFor="agent-api-key">
                {profile ? 'Replace API key (optional)' : 'Provider API key'}
              </label>
              <input
                id="agent-api-key"
                type="password"
                autoComplete="new-password"
                value={apiKey}
                onChange={(event) => {
                  setApiKey(event.target.value)
                  setConnectionState('idle')
                }}
                placeholder={
                  profile
                    ? `Saved key · ending in ${profile.keySuffix}`
                    : 'Paste your provider API key'
                }
                required={!profile}
              />
              <small>
                {profile
                  ? 'Leave blank to keep the saved key.'
                  : 'The key is never shown again after saving.'}
              </small>
            </div>
            {connectionState === 'verified' && (
              <div className="agents-connection-check">
                <span className="agents-check-icon">✓</span>
                <div>
                  <strong>Connection verified</strong>
                  <span>
                    {profile && !apiKey
                      ? `Saved key ending in ${profile.keySuffix}`
                      : `${option?.providerName ?? 'Provider'} key is valid`}
                  </span>
                </div>
              </div>
            )}
            {connectionState === 'failed' && (
              <div className="agents-connection-error" role="alert">
                We could not verify that key. Check it and try again.
              </div>
            )}
            <button
              className="agents-outline-button agents-test-button"
              type="button"
              disabled={
                (!apiKey.trim() && (!profile || needsNewKey)) || connectionState === 'checking'
              }
              onClick={testConnection}
            >
              {connectionState === 'checking'
                ? 'Checking…'
                : profile && !apiKey
                  ? 'Test saved connection'
                  : 'Test connection'}
            </button>
          </section>

          <label className="agents-default-toggle">
            <input
              type="checkbox"
              checked={isDefault}
              disabled={!option?.runnable}
              onChange={(event) => setIsDefault(event.target.checked)}
            />
            <span>
              Use as my default agent profile
              {!option?.runnable ? ' · harness not available yet' : ''}
            </span>
          </label>
          <div className="agents-form-actions">
            <Link route="dashboard.agents.index" className="agents-outline-button">
              Cancel
            </Link>
            <button className="btn-primary" type="submit" disabled={!canSave}>
              Save profile
            </button>
          </div>
        </div>

        <aside className="agents-setup-aside">
          {!credentialStorageReady && (
            <section className="agents-aside-card agents-configuration-warning" role="status">
              Set AGENT_CREDENTIAL_ENCRYPTION_KEY in the API and Evaluation Worker environments
              before saving a provider key.
            </section>
          )}
          <section className="agents-aside-card">
            <span className="agents-eyebrow">Profile readiness</span>
            <div className="agents-ready-heading">
              <span
                className={`agents-status-dot${connectionState === 'verified' ? '' : ' agents-status-dot--muted'}`}
              />
              <strong>
                {connectionState !== 'verified'
                  ? 'Verify your connection'
                  : option?.runnable
                    ? 'Ready for evaluation'
                    : 'Provider verified'}
              </strong>
            </div>
            <p>
              {option?.runnable
                ? 'Once saved, this profile will be available when you create an evaluation.'
                : 'This harness can be configured now; evaluation runs will be available when its runtime is supported.'}
            </p>
            <div className="agents-aside-divider" />
            <div className="agents-aside-check">
              ✓ <span>Harness and model selected</span>
            </div>
            <div className="agents-aside-check">
              ✓ <span>Provider selected</span>
            </div>
            <div className="agents-aside-check">
              {connectionState === 'verified' ? '✓' : '○'} <span>Provider key verified</span>
            </div>
          </section>
          <section className="agents-aside-card agents-aside-card--muted">
            <span className="agents-eyebrow">Your provider key</span>
            <p>
              It’s encrypted in storage and never included in evaluation instructions, run
              snapshots, or agent files.
            </p>
          </section>
        </aside>
      </form>
    </div>
  )
}

export default AgentProfileForm
