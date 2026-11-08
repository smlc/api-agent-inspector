import '../../../css/apis.css'
import { usePage } from '@inertiajs/react'
import { type Data } from '@generated/data'
import ApiWorkspaceHeader from '~/components/api_workspace_header'
import ApiConnectionForm from '~/components/api_connection_form'
import type { ApiConnectionView, ApiSummary } from '~/api_connections'

export default function ApiConnectionPage({
  api,
  connection,
  csrfToken,
  credentialStorageReady,
}: {
  api: ApiSummary
  connection: ApiConnectionView | null
  csrfToken: string
  credentialStorageReady: boolean
}) {
  const { flash } = usePage<Data.SharedProps>()

  return (
    <div className="apis-page">
      <ApiWorkspaceHeader api={api} active="connection" />

      {flash.success && (
        <div className="apis-notice apis-notice--success" role="status">
          {flash.success}
        </div>
      )}
      {flash.error && (
        <div className="apis-notice apis-notice--error" role="alert">
          {flash.error}
        </div>
      )}
      {!credentialStorageReady && (
        <div className="apis-notice" role="status">
          Secure credential storage is not configured. Set AGENT_CREDENTIAL_ENCRYPTION_KEY in the
          API environment before saving an API connection.
        </div>
      )}

      {connection && !connection.usable ? (
        <p className="apis-error apis-connection-summary">
          Saved to {connection.sandboxHost}, but this connection uses http and cannot be used. Save
          it again with an https sandbox URL.
        </p>
      ) : (
        <p className="apis-muted apis-connection-summary">
          {connection
            ? `Saved to ${connection.sandboxHost} with ${connection.headerNames.join(', ')}. Values are not shown.`
            : 'Not connected yet. Configure the sandbox URL and the headers this API expects.'}
        </p>
      )}

      <ApiConnectionForm
        key={connection?.updatedAt ?? 'none'}
        api={api}
        connection={connection}
        csrfToken={csrfToken}
        credentialStorageReady={credentialStorageReady}
      />
    </div>
  )
}
