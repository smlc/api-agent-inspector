import { Link } from '@adonisjs/inertia/react'
import type { ApiSummary } from '~/api_connections'
import { Icon } from '~/layouts/dashboard'

export default function ApiWorkspaceHeader({
  api,
  active,
}: {
  api: ApiSummary
  active: 'overview' | 'connection'
}) {
  return (
    <>
      <Link route="dashboard.apis.index" className="apis-back-link">
        ← APIs
      </Link>
      <div className="apis-title-row">
        <span className="apis-avatar" aria-hidden="true">
          {api.name.slice(0, 1).toUpperCase()}
        </span>
        <div>
          <h1>{api.name}</h1>
          <a href={api.docsUrl} target="_blank" rel="noreferrer">
            Documentation <Icon name="external" size={12} />
          </a>
        </div>
      </div>
      <nav className="apis-tabs" aria-label="API sections">
        <Link
          route="dashboard.apis.show"
          routeParams={{ id: api.id }}
          aria-current={active === 'overview' ? 'page' : undefined}
        >
          Overview
        </Link>
        <Link
          route="dashboard.apis.connection"
          routeParams={{ id: api.id }}
          aria-current={active === 'connection' ? 'page' : undefined}
        >
          API connection
        </Link>
      </nav>
    </>
  )
}
