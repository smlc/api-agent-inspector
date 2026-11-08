import '../../../css/agents.css'
import type { FC } from 'react'
import { Link } from '@adonisjs/inertia/react'
import { router } from '@inertiajs/react'
import { Icon } from '~/layouts/dashboard'
import {
  isRunnableProfile,
  type AgentProfileView,
  type ProviderCatalogByProvider,
  type ProviderModelCatalog,
} from '~/agent_profiles'

function AgentMark({ id }: { id: string }) {
  const mark = id === 'claude-code' ? '✳' : id === 'opencode' ? '⌘' : 'C'
  return <span className={`agents-mark agents-mark--${id}`}>{mark}</span>
}

function lastUsedLabel(value: string | null) {
  if (!value) return 'Not used in an evaluation yet'
  const days = Math.floor((Date.now() - new Date(value).getTime()) / 86400000)
  if (days < 1) return 'Last used today'
  if (days === 1) return 'Last used yesterday'
  return `Last used ${days} days ago`
}

function updatedLabel(fetchedAt: string) {
  const minutes = Math.floor((Date.now() - new Date(fetchedAt).getTime()) / 60000)
  if (minutes < 1) return 'Updated just now'
  if (minutes === 1) return 'Updated 1m ago'
  if (minutes < 60) return `Updated ${minutes}m ago`
  const hours = Math.floor(minutes / 60)
  if (hours < 24) return `Updated ${hours}h ago`
  const days = Math.floor(hours / 24)
  return `Updated ${days}d ago`
}

function freshnessLabel(profile: AgentProfileView, catalogByProvider?: ProviderCatalogByProvider) {
  const catalog = catalogByProvider?.[profile.provider]
  if (!catalog) return null
  const flagship = catalog.flagshipModelId === profile.model
  const inCatalog = catalog.models.some((model) => model.id === profile.model)
  if (flagship || inCatalog) return 'Latest'
  return 'Superseded'
}

function CatalogStrip({ catalogByProvider }: { catalogByProvider?: ProviderCatalogByProvider }) {
  if (!catalogByProvider) return null
  const providers = Object.values(catalogByProvider) as ProviderModelCatalog[]
  if (providers.length === 0) return null
  return (
    <section className="agents-catalog-strip" aria-label="Latest flagship models">
      <div className="agents-section-heading">
        <div>
          <h2>Latest flagship models</h2>
          <p>Discovery from OpenRouter — evaluations still run direct to each provider.</p>
        </div>
      </div>
      <div className="agents-catalog-grid">
        {providers.map((catalog) => {
          const isLive = catalog.source === 'live'
          return (
            <div className="agents-catalog-card" key={catalog.provider}>
              <div className="agents-catalog-header">
                <strong>{catalog.providerName}</strong>
                <span
                  className={`agents-catalog-source${isLive ? ' agents-catalog-source--live' : ''}`}
                >
                  <span
                    className={`agents-status-dot${isLive ? '' : ' agents-status-dot--muted'}`}
                  />{' '}
                  {isLive ? 'Live' : 'Curated'} · {updatedLabel(catalog.fetchedAt)} · 6 of{' '}
                  {catalog.totalAvailable}
                  {catalog.stale ? ' · stale' : ''}
                </span>
              </div>
              <ul className="agents-catalog-list">
                {catalog.models.map((model) => (
                  <li className="agents-catalog-item" key={model.id}>
                    <div className="agents-catalog-model">
                      <span className="agents-catalog-name">
                        {model.displayName}
                        {model.badges.includes('flagship') && (
                          <span className="agents-catalog-badge agents-catalog-badge--flagship">
                            flagship
                          </span>
                        )}
                        {model.badges.includes('latest') && (
                          <span className="agents-catalog-badge agents-catalog-badge--latest">
                            latest
                          </span>
                        )}
                        {model.badges.includes('codex') && (
                          <span className="agents-catalog-badge agents-catalog-badge--codex">
                            codex
                          </span>
                        )}
                      </span>
                      <span className="agents-catalog-id">{model.id}</span>
                      <small>
                        {model.createdAt
                          ? new Date(model.createdAt).toLocaleDateString(undefined, {
                              month: 'short',
                              year: 'numeric',
                            })
                          : '—'}
                        {model.contextWindow
                          ? ` · ${Math.round(model.contextWindow / 1000)}k ctx`
                          : ''}
                        {model.compatibleHarnesses.includes('codex') ? ' · Codex ✓' : ''}
                      </small>
                    </div>
                    <a
                      className="agents-link agents-catalog-use"
                      href={`/dashboard/agents/new?provider=${catalog.provider}&model=${encodeURIComponent(model.id)}`}
                    >
                      Use →
                    </a>
                  </li>
                ))}
              </ul>
            </div>
          )
        })}
      </div>
    </section>
  )
}

const AgentsIndex: FC<{
  profiles: AgentProfileView[]
  catalogByProvider?: ProviderCatalogByProvider
  credentialStorageReady: boolean
}> = ({ profiles, catalogByProvider, credentialStorageReady }) => {
  const readyCount = profiles.filter(isRunnableProfile).length
  const defaultProfile = profiles.find((profile) => profile.isDefault)

  function setDefault(id: string) {
    router.post(`/dashboard/agents/${id}/default`, {}, { preserveScroll: true })
  }

  function removeProfile(id: string) {
    if (window.confirm('Remove this agent profile? Its saved provider key will be deleted.')) {
      router.delete(`/dashboard/agents/${id}`, { preserveScroll: true })
    }
  }

  return (
    <div className="agents-page">
      <div className="agents-heading">
        <div>
          <span className="agents-eyebrow">Workspace setup</span>
          <h1>Agents</h1>
          <p>
            Connect the agents your team evaluates. Save a profile once, then reuse it in every run.
          </p>
        </div>
        <Link route="dashboard.agents.new" className="btn-primary">
          <Icon name="plus" size={14} /> Add agent
        </Link>
      </div>

      {!credentialStorageReady && (
        <div className="agents-configuration-warning" role="status">
          Secure provider-key storage is not configured. Add the same
          AGENT_CREDENTIAL_ENCRYPTION_KEY to the API and Evaluation Worker environments before
          saving profiles.
        </div>
      )}

      <CatalogStrip catalogByProvider={catalogByProvider} />

      {profiles.length > 0 ? (
        <>
          <section className="agents-summary" aria-label="Agent profile summary">
            <div className="agents-summary-metric">
              <strong>{profiles.length}</strong>
              <span>Profiles</span>
            </div>
            <span className="agents-summary-divider" aria-hidden="true" />
            <div className="agents-summary-metric">
              <strong>{readyCount}</strong>
              <span>Ready to run</span>
            </div>
            <span className="agents-summary-divider" aria-hidden="true" />
            <div className="agents-default-summary">
              <span className="agents-status-dot" />
              {defaultProfile ? (
                <span>
                  Default profile is <strong>{defaultProfile.name}</strong>
                </span>
              ) : (
                <span>No default profile selected</span>
              )}
            </div>
          </section>

          <div className="agents-section-heading">
            <div>
              <h2>Saved profiles</h2>
              <p>Harness and model settings are recorded with each evaluation.</p>
            </div>
            <Link route="dashboard.evaluations.new" className="agents-link">
              Compare profiles <span aria-hidden="true">→</span>
            </Link>
          </div>

          <div className="agents-profile-list">
            {profiles.map((profile) => (
              <article className="agents-profile-row" key={profile.id}>
                <AgentMark id={profile.agentId} />
                <div className="agents-profile-info">
                  <div className="agents-profile-title">
                    <h3>{profile.name}</h3>
                    {profile.isDefault && <span className="agents-default-badge">Default</span>}
                    {(() => {
                      const freshness = freshnessLabel(profile, catalogByProvider)
                      if (!freshness) return null
                      return (
                        <span
                          className={
                            freshness === 'Latest'
                              ? 'agents-catalog-badge agents-catalog-badge--latest'
                              : 'agents-catalog-badge'
                          }
                        >
                          {freshness}
                        </span>
                      )
                    })()}
                  </div>
                  <p>
                    {profile.agentName} <span>·</span> {profile.modelName} <span>·</span>{' '}
                    {profile.reasoningEffort} reasoning
                  </p>
                  <small>
                    {profile.providerName} key ending in {profile.keySuffix} <span>·</span>{' '}
                    {lastUsedLabel(profile.lastUsedAt)}
                  </small>
                </div>
                <div className="agents-profile-status">
                  {profile.harnessAvailable ? (
                    <span className="agents-ready-pill">
                      <span className="agents-status-dot" />
                      Ready
                    </span>
                  ) : (
                    <span className="agents-configured-pill">Configured</span>
                  )}
                  <small>
                    {profile.harnessAvailable
                      ? `${profile.providerName} connection verified`
                      : 'Harness execution is coming soon'}
                  </small>
                </div>
                <div className="agents-profile-actions">
                  {profile.harnessAvailable && !profile.isDefault && (
                    <button
                      className="agents-outline-button"
                      type="button"
                      onClick={() => setDefault(profile.id)}
                    >
                      Set default
                    </button>
                  )}
                  <Link
                    route="dashboard.agents.edit"
                    routeParams={{ id: profile.id }}
                    className="agents-outline-button"
                  >
                    Edit
                  </Link>
                  <button
                    className="agents-more-button"
                    type="button"
                    aria-label={`Remove ${profile.name}`}
                    onClick={() => removeProfile(profile.id)}
                  >
                    ···
                  </button>
                </div>
              </article>
            ))}
          </div>

          <aside className="agents-help-card">
            <span className="agents-help-icon">i</span>
            <div>
              <strong>Profiles keep evaluations repeatable.</strong>
              <span>
                Provider keys are encrypted and injected through the egress gateway. They never
                enter the agent sandbox.
              </span>
            </div>
          </aside>
        </>
      ) : (
        <section className="agents-empty-state">
          <span className="agents-empty-mark">
            <Icon name="agents" size={22} />
          </span>
          <h2>Connect your first agent</h2>
          <p>
            Choose a coding-agent harness and model provider, then save a verified profile to reuse
            in evaluations.
          </p>
          <Link route="dashboard.agents.new" className="btn-primary">
            <Icon name="plus" size={14} /> Add agent
          </Link>
        </section>
      )}
    </div>
  )
}

export default AgentsIndex
