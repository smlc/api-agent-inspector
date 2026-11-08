import '../../../css/apis.css'
import { Link } from '@adonisjs/inertia/react'
import type { ApiListItem } from '~/api_connections'

export default function ApisIndex({ apis }: { apis: ApiListItem[] }) {
  return (
    <div className="apis-page">
      <div className="apis-heading">
        <div>
          <span className="apis-eyebrow">Workspace</span>
          <h1>APIs</h1>
          <p>
            The APIs your team evaluates. Save each API&rsquo;s sandbox connection once, then reuse
            it in later evaluations.
          </p>
        </div>
      </div>

      {apis.length === 0 ? (
        <div className="apis-card">
          <h2>No APIs yet</h2>
          <p className="apis-muted">
            Add your first API from the overview, then configure its sandbox connection.
          </p>
          <Link route="dashboard.overview" className="apis-add">
            Go to overview →
          </Link>
        </div>
      ) : (
        <div className="apis-list">
          {apis.map((api) => (
            <Link
              key={api.id}
              route="dashboard.apis.show"
              routeParams={{ id: api.id }}
              className="apis-list-item"
            >
              <span className="apis-avatar" aria-hidden="true">
                {api.name.slice(0, 1).toUpperCase()}
              </span>
              <span>
                <strong>{api.name}</strong>
                <small>{api.connection ? api.connection.sandboxHost : api.docsUrl}</small>
              </span>
              <span className={`apis-pill${api.connection?.usable ? ' apis-pill--ready' : ''}`}>
                {api.connection?.usable
                  ? `Connected · ${api.connection.headerNames.length} ${api.connection.headerNames.length === 1 ? 'header' : 'headers'}`
                  : api.connection
                    ? 'Needs https re-save'
                    : 'Not connected'}
              </span>
            </Link>
          ))}
        </div>
      )}
    </div>
  )
}
