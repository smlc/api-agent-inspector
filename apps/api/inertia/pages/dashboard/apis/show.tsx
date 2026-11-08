import '../../../css/apis.css'
import { Link } from '@adonisjs/inertia/react'
import ApiWorkspaceHeader from '~/components/api_workspace_header'
import type { ApiConnectionView, ApiSummary } from '~/api_connections'

export default function ApiOverview({
  api,
  connection,
}: {
  api: ApiSummary
  connection: ApiConnectionView | null
}) {
  return (
    <div className="apis-page">
      <ApiWorkspaceHeader api={api} active="overview" />

      <div className="apis-overview">
        <section className="apis-card">
          <h2>About this API</h2>
          <p className="apis-muted">
            {api.description ?? 'No description yet. Evaluations use the docs URL below.'}
          </p>
          <dl className="apis-definition">
            <dt>Docs</dt>
            <dd>{api.docsUrl}</dd>
            <dt>Added</dt>
            <dd>{new Date(api.createdAt).toLocaleDateString()}</dd>
          </dl>
        </section>

        <section className="apis-card">
          <h2>API connection</h2>
          {connection ? (
            <>
              {connection.usable ? (
                <p className="apis-muted">
                  Connected to <strong>{connection.sandboxHost}</strong> with{' '}
                  {connection.headerNames.length}{' '}
                  {connection.headerNames.length === 1 ? 'header' : 'headers'}.
                </p>
              ) : (
                <p className="apis-error">
                  Saved connection uses http and cannot be used. Save it again with an https sandbox
                  URL.
                </p>
              )}
              <dl className="apis-definition">
                <dt>Headers</dt>
                <dd>{connection.headerNames.join(', ')}</dd>
                <dt>Last saved</dt>
                <dd>{new Date(connection.updatedAt).toLocaleString()}</dd>
              </dl>
            </>
          ) : (
            <p className="apis-muted">
              No sandbox connection yet. Add one before this API is used for evaluations.
            </p>
          )}
          <Link route="dashboard.apis.connection" routeParams={{ id: api.id }} className="apis-add">
            {connection ? 'Manage connection →' : 'Set up connection →'}
          </Link>
        </section>
      </div>
    </div>
  )
}
