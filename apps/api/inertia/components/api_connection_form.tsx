import { useRef, useState, type FormEvent } from 'react'
import { router, usePage } from '@inertiajs/react'
import { type Data } from '@generated/data'
import { Icon } from '~/layouts/dashboard'
import {
  headerNamePattern,
  httpSandboxHost,
  isReservedHeaderName,
  type ApiConnectionView,
  type ApiSummary,
} from '~/api_connections'

type Row = { id: number; name: string; value: string }
type Preset = 'bearer' | 'api-key' | 'basic' | 'custom'
type RowErrors = { name?: string; value?: string }

const presetHeaderName: Record<Preset, string> = {
  'bearer': 'Authorization',
  'api-key': 'x-api-key',
  'basic': 'Authorization',
  'custom': '',
}

function clientRowErrors(rows: Row[]) {
  const seen = new Set<string>()
  const errors: Record<number, RowErrors> = {}

  for (const row of rows) {
    const name = row.name.trim()
    const value = row.value.trim()
    if (!name && !value) continue

    const entry: RowErrors = {}
    if (!headerNamePattern.test(name)) {
      entry.name = 'Use a valid HTTP header name, without spaces.'
    } else if (isReservedHeaderName(name)) {
      entry.name = 'This header is reserved for the gateway.'
    } else if (seen.has(name.toLowerCase())) {
      entry.name = 'Header names must be unique, regardless of casing.'
    } else {
      seen.add(name.toLowerCase())
    }

    if (value && (/[\r\n\0]/.test(value) || value.length > 2000)) {
      entry.value = 'Header values must be one line of up to 2000 characters.'
    }

    if (entry.name || entry.value) errors[row.id] = entry
  }

  return errors
}

function SecretInput({
  id,
  label,
  value,
  placeholder,
  invalid,
  describedBy,
  onChange,
}: {
  id: string
  label: string
  value: string
  placeholder?: string
  invalid: boolean
  describedBy?: string
  onChange: (value: string) => void
}) {
  const [revealed, setRevealed] = useState(false)
  return (
    <div className="apis-secret">
      <input
        id={id}
        aria-label={label}
        aria-invalid={invalid}
        aria-describedby={describedBy}
        type={revealed ? 'text' : 'password'}
        autoComplete="off"
        spellCheck={false}
        value={value}
        placeholder={placeholder}
        onChange={(event) => onChange(event.target.value)}
      />
      <button
        type="button"
        aria-label={`${revealed ? 'Hide' : 'Show'} ${label.toLowerCase()}`}
        aria-pressed={revealed}
        onClick={() => setRevealed(!revealed)}
      >
        {revealed ? 'Hide' : 'Show'}
      </button>
    </div>
  )
}

export default function ApiConnectionForm({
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
  const { props } = usePage<Data.SharedProps>()
  const serverErrors = (props.errors ?? {}) as Record<string, string | undefined>

  const nextId = useRef(2)
  const [sandboxUrl, setSandboxUrl] = useState(connection?.sandboxUrl ?? '')
  const [rows, setRows] = useState<Row[]>(() =>
    connection
      ? connection.headerNames.map((name, index) => ({ id: index + 1, name, value: '' }))
      : [{ id: 1, name: 'Authorization', value: '' }]
  )
  const [preset, setPreset] = useState<Preset>(connection ? 'custom' : 'bearer')
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [processing, setProcessing] = useState(false)

  const host = httpSandboxHost(sandboxUrl)
  const clientErrors = clientRowErrors(rows)
  const rowsComplete = rows.every((row) => row.name.trim() && row.value.trim())
  const hasErrors = Object.keys(clientErrors).length > 0
  const canSave = credentialStorageReady && host !== '' && rowsComplete && !hasErrors && !processing

  function choosePreset(next: Preset) {
    setPreset(next)
    setUsername('')
    setPassword('')
    setRows((current) => [
      { ...current[0], name: presetHeaderName[next], value: '' },
      ...current.slice(1),
    ])
  }

  function updateBasic(user: string, secret: string) {
    setUsername(user)
    setPassword(secret)
    const bytes = new TextEncoder().encode(`${user}:${secret}`)
    const value = user && secret ? `Basic ${btoa(String.fromCharCode(...bytes))}` : ''
    setRows((current) => current.map((row, index) => (index === 0 ? { ...row, value } : row)))
  }

  function updateRow(id: number, patch: Partial<Omit<Row, 'id'>>) {
    if (patch.name !== undefined && id === rows[0]?.id) setPreset('custom')
    setRows((current) => current.map((row) => (row.id === id ? { ...row, ...patch } : row)))
  }

  function removeRow(id: number) {
    if (id === rows[0]?.id) setPreset('custom')
    setRows((current) => current.filter((row) => row.id !== id))
  }

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!canSave) return
    setProcessing(true)
    router.put(
      `/dashboard/apis/${api.id}/connection`,
      {
        sandboxUrl: sandboxUrl.trim(),
        connectionHeaders: rows.map((row) => ({ name: row.name.trim(), value: row.value.trim() })),
      },
      {
        headers: { 'x-csrf-token': csrfToken },
        preserveScroll: true,
        onFinish: () => setProcessing(false),
      }
    )
  }

  const savedNames = new Set(connection?.headerNames.map((name) => name.toLowerCase()))

  return (
    <form className="apis-connection-layout apis-card" onSubmit={save} noValidate>
      <div className="apis-connection-form">
        <div className="apis-field">
          <label htmlFor="api-sandbox-url">Sandbox URL</label>
          <input
            id="api-sandbox-url"
            type="url"
            placeholder="https://sandbox.your-api.com"
            value={sandboxUrl}
            disabled={!credentialStorageReady}
            aria-invalid={Boolean(serverErrors.sandboxUrl)}
            aria-describedby="api-sandbox-url-hint"
            onChange={(event) => setSandboxUrl(event.target.value)}
          />
          <p className="apis-hint" id="api-sandbox-url-hint">
            Headers are only sent to this URL&rsquo;s host.
          </p>
          {serverErrors.sandboxUrl && <p className="apis-error">{serverErrors.sandboxUrl}</p>}
        </div>

        <div className="apis-section-label">Authentication headers</div>

        <div className="apis-preset">
          <label htmlFor="api-preset">Start with a preset</label>
          <select
            id="api-preset"
            value={preset}
            disabled={!credentialStorageReady}
            onChange={(event) => choosePreset(event.target.value as Preset)}
          >
            <option value="bearer">Bearer token</option>
            <option value="api-key">API key</option>
            <option value="basic">Basic auth</option>
            <option value="custom">Custom headers</option>
          </select>
        </div>

        {preset === 'basic' && (
          <div className="apis-basic">
            <div className="apis-field">
              <label htmlFor="api-basic-username">Username</label>
              <input
                id="api-basic-username"
                autoComplete="off"
                value={username}
                onChange={(event) => updateBasic(event.target.value, password)}
              />
            </div>
            <div className="apis-field">
              <label htmlFor="api-basic-password">Password</label>
              <SecretInput
                id="api-basic-password"
                label="Basic auth password"
                value={password}
                invalid={false}
                onChange={(value) => updateBasic(username, value)}
              />
            </div>
            <p>We build the Authorization header for you. No manual base64 encoding.</p>
          </div>
        )}

        <div className="apis-rows">
          <div className="apis-row-head" aria-hidden="true">
            <span>Header</span>
            <span>Value</span>
            <span />
          </div>
          {rows.map((row, index) => {
            const nameError =
              clientErrors[row.id]?.name ?? serverErrors[`connectionHeaders.${index}.name`]
            const valueError =
              clientErrors[row.id]?.value ?? serverErrors[`connectionHeaders.${index}.value`]
            const placeholder =
              savedNames.has(row.name.trim().toLowerCase()) && !row.value
                ? 'Enter a new value to replace'
                : preset === 'bearer' && index === 0
                  ? 'Bearer sk_test_…'
                  : 'Enter header value'
            return (
              <div className="apis-row" key={row.id}>
                <div className="apis-field">
                  <span className="apis-row-mobile-label">Header {index + 1}</span>
                  <input
                    id={`api-header-name-${index}`}
                    aria-label={`Header ${index + 1} name`}
                    aria-invalid={Boolean(nameError)}
                    aria-describedby={nameError ? `api-header-name-error-${index}` : undefined}
                    value={row.name}
                    placeholder="e.g. X-Workspace-Id"
                    spellCheck={false}
                    autoComplete="off"
                    disabled={!credentialStorageReady}
                    onChange={(event) => updateRow(row.id, { name: event.target.value })}
                  />
                  {nameError && (
                    <p className="apis-error" id={`api-header-name-error-${index}`}>
                      {nameError}
                    </p>
                  )}
                </div>
                <div className="apis-field">
                  <span className="apis-row-mobile-label">Value {index + 1}</span>
                  <SecretInput
                    id={`api-header-value-${index}`}
                    label={`Header ${index + 1} value`}
                    value={row.value}
                    placeholder={placeholder}
                    invalid={Boolean(valueError)}
                    describedBy={valueError ? `api-header-value-error-${index}` : undefined}
                    onChange={(value) => updateRow(row.id, { value })}
                  />
                  {valueError && (
                    <p className="apis-error" id={`api-header-value-error-${index}`}>
                      {valueError}
                    </p>
                  )}
                </div>
                <button
                  type="button"
                  className="apis-remove"
                  aria-label={`Remove header ${index + 1}`}
                  disabled={rows.length === 1 || !credentialStorageReady}
                  onClick={() => removeRow(row.id)}
                >
                  <Icon name="close" size={16} />
                </button>
              </div>
            )
          })}
        </div>

        <div className="apis-row-footer">
          <button
            type="button"
            className="apis-add"
            disabled={!credentialStorageReady}
            onClick={() => {
              setRows((current) => [...current, { id: nextId.current++, name: '', value: '' }])
            }}
          >
            <Icon name="plus" size={14} /> Add header
          </button>
          <span>
            {hasErrors
              ? 'Fix the highlighted headers'
              : rowsComplete
                ? `${rows.length} ${rows.length === 1 ? 'header' : 'headers'} ready`
                : 'Complete every header to save'}
          </span>
        </div>

        <div className="apis-security">
          <Icon name="link" size={14} />
          <p>
            Saved values are encrypted and are never shown again. Sending them to agents is a
            separate step that does not happen yet.
          </p>
        </div>

        <div className="apis-form-footer">
          <p>
            {connection
              ? 'Saving replaces every saved header. Re-enter each value.'
              : 'Nothing is saved until you choose Save connection.'}
          </p>
          <button type="submit" className="apis-primary" disabled={!canSave}>
            {processing ? 'Saving…' : 'Save connection'}
          </button>
        </div>
      </div>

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
          Only sent to {host || 'the sandbox host'}. Not stored in agent files, not included in task
          instructions, and not shared with other APIs.
        </p>
      </aside>
    </form>
  )
}
