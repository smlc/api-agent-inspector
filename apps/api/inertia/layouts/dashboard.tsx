import '../css/dashboard.css'
import { useState } from 'react'
import { Link } from '@adonisjs/inertia/react'
import { usePage } from '@inertiajs/react'
import { type Data } from '@generated/data'

export type IconName =
  | 'overview'
  | 'apis'
  | 'evaluations'
  | 'tasks'
  | 'agents'
  | 'settings'
  | 'chevron'
  | 'search'
  | 'bell'
  | 'menu'
  | 'close'
  | 'plus'
  | 'link'
  | 'play'
  | 'chart'
  | 'arrow'
  | 'check'
  | 'external'
  | 'code'
  | 'alert'
  | 'webhook'

const iconPaths: Record<IconName, React.ReactNode> = {
  overview: (
    <>
      <path d="M3 3h7v7H3z" />
      <path d="M14 3h7v7h-7z" />
      <path d="M3 14h7v7H3z" />
      <path d="M14 14h7v7h-7z" />
    </>
  ),
  apis: (
    <>
      <path d="M3 7.5 12 3l9 4.5v9L12 21l-9-4.5z" />
      <path d="M3 7.5l9 4.5 9-4.5" />
      <path d="M12 12v9" />
    </>
  ),
  evaluations: (
    <>
      <path d="M2 12h4" />
      <path d="M6 12l3-8 6 16 3-8" />
      <path d="M18 12h4" />
    </>
  ),
  tasks: (
    <>
      <path d="M9 11l3 3L22 4" />
      <path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11" />
    </>
  ),
  agents: (
    <>
      <path d="M12 2v4" />
      <rect x="5" y="6" width="14" height="12" rx="2" />
      <path d="M9 12h1" />
      <path d="M14 12h1" />
      <path d="M9 16h6" />
    </>
  ),
  settings: (
    <>
      <path d="M3 6h10" />
      <path d="M17 6h4" />
      <path d="M3 12h4" />
      <path d="M11 12h10" />
      <path d="M3 18h10" />
      <path d="M17 18h4" />
      <circle cx="15" cy="6" r="2" />
      <circle cx="9" cy="12" r="2" />
      <circle cx="15" cy="18" r="2" />
    </>
  ),
  chevron: <path d="M6 9l6 6 6-6" />,
  search: (
    <>
      <circle cx="11" cy="11" r="7" />
      <path d="M21 21l-4.3-4.3" />
    </>
  ),
  bell: (
    <>
      <path d="M18 8a6 6 0 1 0-12 0c0 7-3 9-3 9h18s-3-2-3-9" />
      <path d="M13.7 21a2 2 0 0 1-3.4 0" />
    </>
  ),
  menu: (
    <>
      <path d="M4 6h16" />
      <path d="M4 12h16" />
      <path d="M4 18h16" />
    </>
  ),
  close: (
    <>
      <path d="M18 6L6 18" />
      <path d="M6 6l12 12" />
    </>
  ),
  plus: (
    <>
      <path d="M12 5v14" />
      <path d="M5 12h14" />
    </>
  ),
  link: (
    <>
      <path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71" />
      <path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71" />
    </>
  ),
  play: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M10 8.5l5 3.5-5 3.5z" />
    </>
  ),
  chart: (
    <>
      <path d="M12 20V10" />
      <path d="M18 20V4" />
      <path d="M6 20v-4" />
      <path d="M3 20h18" />
    </>
  ),
  arrow: (
    <>
      <path d="M5 12h14" />
      <path d="M13 6l6 6-6 6" />
    </>
  ),
  check: (
    <>
      <path d="M20 6 9 17l-5-5" />
    </>
  ),
  external: (
    <>
      <path d="M14 4h6v6" />
      <path d="M20 4l-9 9" />
      <path d="M20 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1h5" />
    </>
  ),
  code: (
    <>
      <path d="M9 7L4.5 12 9 17" />
      <path d="M15 7l4.5 5L15 17" />
    </>
  ),
  alert: (
    <>
      <path d="M12 3.5 2.5 20h19L12 3.5z" />
      <path d="M12 10v4.5" />
      <path d="M12 17.2h.01" />
    </>
  ),
  webhook: (
    <>
      <circle cx="5.5" cy="17.5" r="2.5" />
      <circle cx="18.5" cy="17.5" r="2.5" />
      <circle cx="12" cy="6.5" r="2.5" />
      <path d="M10.9 8.6 7 15.3" />
      <path d="M13.1 8.6 17 15.3" />
      <path d="M8 17.5h8" />
    </>
  ),
}

export function Icon({ name, size = 16 }: { name: IconName; size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {iconPaths[name]}
    </svg>
  )
}

const navItems: {
  label: string
  icon: IconName
  count?: number
  route?: 'dashboard.overview' | 'dashboard.evaluations.index'
}[] = [
  { label: 'Overview', icon: 'overview', route: 'dashboard.overview' },
  { label: 'APIs', icon: 'apis', count: 4 },
  { label: 'Evaluations', icon: 'evaluations', count: 2, route: 'dashboard.evaluations.index' },
  { label: 'Tasks', icon: 'tasks' },
  { label: 'Agents', icon: 'agents' },
  { label: 'Settings', icon: 'settings' },
]

function activeNavItem(url: string): string {
  if (url.startsWith('/dashboard/apis')) return 'APIs'
  if (url.startsWith('/dashboard/evaluations')) return 'Evaluations'
  if (url.startsWith('/dashboard/tasks')) return 'Tasks'
  if (url.startsWith('/dashboard/agents')) return 'Agents'
  if (url.startsWith('/dashboard/settings')) return 'Settings'
  return 'Overview'
}

export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  const [navOpen, setNavOpen] = useState(false)
  const active = activeNavItem(usePage<Data.SharedProps>().url)

  return (
    <div className="app-shell">
      {navOpen && (
        <button
          className="overlay"
          aria-label="Close navigation"
          onClick={() => setNavOpen(false)}
        />
      )}

      <aside className={`sidebar${navOpen ? ' sidebar--open' : ''}`}>
        <div className="sidebar-logo">
          <span className="sidebar-logo-mark" />
          <span className="sidebar-logo-name">API Agent Inspector</span>
        </div>

        <button className="sidebar-workspace" type="button">
          <span className="sidebar-workspace-avatar">A</span>
          <span className="sidebar-workspace-meta">
            <span className="sidebar-workspace-name">Acme Inc</span>
            <span className="sidebar-workspace-plan">Acme workspace</span>
          </span>
          <span className="sidebar-workspace-chevron">
            <Icon name="chevron" size={14} />
          </span>
        </button>

        <div className="sidebar-cta">
          <Link route="dashboard.evaluations.new" className="btn-primary btn-primary--block">
            <Icon name="plus" size={14} />
            New evaluation
          </Link>
        </div>

        <span className="sidebar-section-label">Workspace</span>

        <nav className="sidebar-nav">
          {navItems.map((item) => {
            const className = `sidebar-nav-item${item.label === active ? ' sidebar-nav-item--active' : ''}`
            const content = (
              <>
                <span className="sidebar-nav-icon">
                  <Icon name={item.icon} />
                </span>
                {item.label}
                {item.count && <span className="sidebar-nav-count">{item.count}</span>}
              </>
            )

            if (item.route === 'dashboard.overview') {
              return (
                <Link key={item.label} route="dashboard.overview" className={className}>
                  {content}
                </Link>
              )
            }

            if (item.route === 'dashboard.evaluations.index') {
              return (
                <Link key={item.label} route="dashboard.evaluations.index" className={className}>
                  {content}
                </Link>
              )
            }

            return (
              <a
                key={item.label}
                href="#"
                className={className}
                onClick={(event) => event.preventDefault()}
              >
                {content}
              </a>
            )
          })}
        </nav>

        <div className="sidebar-footer">
          <button className="sidebar-user" type="button">
            <span className="sidebar-user-avatar">MS</span>
            <span className="sidebar-user-meta">
              <span className="sidebar-user-name">Marlon Siesa</span>
              <span className="sidebar-user-email">marlon@acme.dev</span>
            </span>
          </button>
        </div>
      </aside>

      <div className="main-area">
        <div className="topbar">
          <button
            className="topbar-menu-btn"
            type="button"
            aria-label="Open navigation"
            onClick={() => setNavOpen(true)}
          >
            <Icon name="menu" size={16} />
          </button>

          <div className="topbar-actions">
            <span className="topbar-sync">synced 2m ago</span>
            <div className="search-field">
              <span className="search-field-icon">
                <Icon name="search" size={14} />
              </span>
              <input type="search" placeholder="Search APIs, evaluations, tasks…" />
            </div>
            <button className="icon-btn" type="button" aria-label="Notifications">
              <Icon name="bell" size={15} />
              <span className="icon-btn-dot" />
            </button>
          </div>
        </div>

        <div className="page-content" role="main">
          {children}
        </div>
      </div>
    </div>
  )
}
