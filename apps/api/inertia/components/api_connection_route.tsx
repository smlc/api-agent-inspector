import { Icon } from '~/layouts/dashboard'

export function ApiConnectionRoute({ host }: { host: string }) {
  return (
    <aside className="apis-route" aria-label="How requests reach this API">
      <span className="apis-eyebrow">A private path to this API</span>
      <div className="apis-route-stop">
        <Icon name="agents" size={18} />
        <div>
          <strong>Coding agent</strong>
          <p>Makes a normal API request</p>
        </div>
      </div>
      <div className="apis-route-stop">
        <Icon name="link" size={18} />
        <div>
          <strong>Secure gateway</strong>
          <p>Adds these headers. Agent code never sees the values.</p>
        </div>
      </div>
      <div className="apis-route-stop">
        <Icon name="apis" size={18} />
        <div>
          <strong>{host || 'Sandbox host'}</strong>
          <p>The API receives the request</p>
        </div>
      </div>
      <p className="apis-route-footnote">
        Only sent to {host || 'the sandbox host'} over HTTPS. Not stored in agent files, not
        included in task instructions, and not shared with other APIs.
      </p>
    </aside>
  )
}
