import '../../../css/agents.css'
import type { FC, FormEvent } from 'react'
import { useMemo, useRef, useState } from 'react'
import { Link } from '@adonisjs/inertia/react'
import { router } from '@inertiajs/react'
import type { JSONDataTypes } from '@adonisjs/core/types/transformers'
import type {
  AgentProfileOption,
  AgentProfileView,
  ProviderCatalogByProvider,
  ProviderModel,
  ProviderModelCatalog,
} from '~/agent_profiles'

const defaultReasoningEffort = 'high'

function displayNameFor(catalog: ProviderModelCatalog | undefined, modelId: string) {
  return catalog?.models.find((candidate) => candidate.id === modelId)?.displayName ?? modelId
}

function firstModelId(catalogByProvider: ProviderCatalogByProvider | undefined, provider: string) {
  return catalogByProvider?.[provider]?.models[0]?.id ?? ''
}

function profileName(agentName: string | undefined, modelName: string) {
  return `${agentName ?? 'Agent'} · ${modelName}`
}

type Props = Record<string, JSONDataTypes> & {
  mode: 'create' | 'edit'
  profile: AgentProfileView | null
  options: AgentProfileOption[]
  catalogByProvider: ProviderCatalogByProvider
  csrfToken: string
  credentialStorageReady: boolean
}

const AgentProfileForm: FC<Props> = ({
  mode,
  profile,
  options,
  catalogByProvider: initialCatalogByProvider,
  csrfToken,
  credentialStorageReady,
}) => {
  const initialProvider = profile?.provider ?? options[0]?.provider ?? 'openai'
  const initialAgentId = profile?.agentId ?? options[0]?.agentId ?? 'codex'
  const [agentId, setAgentId] = useState(initialAgentId)
  const [provider, setProvider] = useState(initialProvider)
  const option = useMemo(
    () =>
      options.find((item) => item.agentId === agentId && item.provider === provider) ?? options[0],
    [agentId, options, provider]
  )
  const initialCatalog = initialCatalogByProvider[initialProvider]
  const initialModel = profile?.model ?? firstModelId(initialCatalogByProvider, initialProvider)
  const [name, setName] = useState(
    profile?.name ?? profileName(option?.agentName, displayNameFor(initialCatalog, initialModel))
  )
  const [catalogByProvider, setCatalogByProvider] = useState(initialCatalogByProvider)
  const [catalogStatus, setCatalogStatus] = useState<'idle' | 'checking' | 'failed'>('idle')
  const [model, setModel] = useState(initialModel)
  const [reasoningEffort, setReasoningEffort] = useState(
    profile?.reasoningEffort ?? defaultReasoningEffort
  )
  const [apiKey, setApiKey] = useState('')
  const [isDefault, setIsDefault] = useState(profile?.isDefault ?? false)
  const [connectionState, setConnectionState] = useState<
    'idle' | 'checking' | 'verified' | 'failed'
  >(profile?.status === 'ready' ? 'verified' : 'idle')
  const latestCatalogRequest = useRef(0)

  const providers = [
    ...new Map(
      options.filter((item) => item.agentId === agentId).map((item) => [item.provider, item])
    ).values(),
  ]

  const catalogForProvider = catalogByProvider[provider]
  const catalogModels: ProviderModel[] = catalogForProvider?.models ?? []
  const chosenModel = catalogModels.find((candidate) => candidate.id === model)
  const reasoningEfforts = chosenModel?.reasoningEfforts ?? []
  const catalogNotice =
    catalogStatus === 'failed'
      ? 'Could not refresh the model list. Showing the last loaded models.'
      : catalogForProvider?.source === 'curated'
        ? 'The live model catalog is unavailable. Showing curated models.'
        : catalogForProvider?.stale
          ? 'The live model catalog is unavailable. Showing the last known models.'
          : null

  const needsNewKey = Boolean(profile && profile.provider !== provider)
  const canSave = Boolean(
    credentialStorageReady &&
    option &&
    chosenModel &&
    (apiKey.trim()
      ? connectionState === 'verified'
      : profile && !needsNewKey && connectionState === 'verified')
  )

  function applySelection(
    nextAgentId: string,
    nextProvider: string,
    catalog: ProviderCatalogByProvider
  ) {
    const nextOption = options.find(
      (item) => item.agentId === nextAgentId && item.provider === nextProvider
    )
    const nextModel = firstModelId(catalog, nextProvider)
    const nextEfforts = catalog[nextProvider]?.models[0]?.reasoningEfforts ?? []
    setModel(nextModel)
    setName(profileName(nextOption?.agentName, displayNameFor(catalog[nextProvider], nextModel)))
    setReasoningEffort((current) =>
      nextEfforts.includes(current) ? current : (nextEfforts[0] ?? defaultReasoningEffort)
    )
  }

  async function loadCatalog(nextAgentId: string, nextProvider: string) {
    const requestId = ++latestCatalogRequest.current
    setCatalogStatus('checking')
    try {
      const params = new URLSearchParams({ agentId: nextAgentId })
      const response = await fetch(`/dashboard/agents/models?${params.toString()}`)
      if (!response.ok) throw new Error('Catalog fetch failed')
      const payload = (await response.json()) as {
        catalogByProvider: ProviderCatalogByProvider
      }
      if (requestId !== latestCatalogRequest.current) return
      setCatalogByProvider(payload.catalogByProvider)
      setCatalogStatus('idle')
      applySelection(nextAgentId, nextProvider, payload.catalogByProvider)
    } catch {
      if (requestId !== latestCatalogRequest.current) return
      setCatalogStatus('failed')
      applySelection(nextAgentId, nextProvider, catalogByProvider)
    }
  }

  function changeAgent(nextAgentId: string) {
    const nextOption = options.find((item) => item.agentId === nextAgentId)
    const nextProvider = nextOption?.provider ?? ''
    setAgentId(nextAgentId)
    setProvider(nextProvider)
    if (!nextOption?.runnable) setIsDefault(false)
    setApiKey('')
    setConnectionState('idle')
    void loadCatalog(nextAgentId, nextProvider)
  }

  function changeProvider(nextProvider: string) {
    const nextOption = options.find(
      (item) => item.agentId === agentId && item.provider === nextProvider
    )
    setProvider(nextProvider)
    applySelection(agentId, nextProvider, catalogByProvider)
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
                <div className="agents-select-wrap">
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
              </div>
              <div className="agents-field">
                <label htmlFor="agent-provider">Model provider</label>
                <div className="agents-select-wrap">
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
            </div>
            <div className="agents-fields-grid">
              <div className="agents-field">
                <label htmlFor="agent-model">Model</label>
                <div className="agents-select-wrap">
                  <select
                    id="agent-model"
                    value={model}
                    onChange={(event) => {
                      const nextModel = catalogModels.find(
                        (candidate) => candidate.id === event.target.value
                      )
                      setModel(event.target.value)
                      setReasoningEffort((current) =>
                        (nextModel?.reasoningEfforts ?? []).includes(current)
                          ? current
                          : (nextModel?.reasoningEfforts[0] ?? defaultReasoningEffort)
                      )
                      setConnectionState('idle')
                    }}
                  >
                    {!chosenModel && model && <option value={model}>{model}</option>}
                    {catalogModels.map((candidate) => (
                      <option key={candidate.id} value={candidate.id}>
                        {candidate.displayName}
                      </option>
                    ))}
                  </select>
                </div>
                {!chosenModel && model && (
                  <small role="alert">
                    This model is no longer in the catalog. Choose a current model to save.
                  </small>
                )}
                {catalogNotice && <small role="status">{catalogNotice}</small>}
              </div>
              <div className="agents-field">
                <label htmlFor="agent-reasoning">Reasoning effort</label>
                <div className="agents-select-wrap">
                  <select
                    id="agent-reasoning"
                    value={reasoningEffort}
                    onChange={(event) => setReasoningEffort(event.target.value)}
                  >
                    {reasoningEfforts.map((effort) => (
                      <option key={effort} value={effort}>
                        {effort[0]?.toUpperCase()}
                        {effort.slice(1)}
                      </option>
                    ))}
                  </select>
                </div>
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
