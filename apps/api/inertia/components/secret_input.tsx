import { useState } from 'react'

export function SecretInput({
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
