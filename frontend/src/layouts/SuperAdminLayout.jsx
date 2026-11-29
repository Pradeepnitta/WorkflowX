import { useEffect, useMemo, useState } from 'react'
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'
import { getCurrentUser, logout } from '../services/authService.js'
import { getOrgAdminRequests } from '../services/systemAdminService.js'
import { getNotifications } from '../services/notificationService.js'
import { getUserInitials } from '../constants/avatarOptions.js'
import { Icon } from '../components/platform/PlatformIcons.jsx'
import '../styles/platformAdmin.css'

const NAV_ITEMS = [
    { to: '/overview', label: 'Overview', icon: 'dashboard', matchPaths: ['/overview', '/platform/dashboard', '/system-admin'] },
    { to: '/platform/organizations', label: 'Organizations', icon: 'organizations' },
    { to: '/platform/admin-requests', label: 'Admin Requests', icon: 'requests', badgeKey: 'pendingRequests' },
    { to: '/platform/users', label: 'Users', icon: 'users' },
    { to: '/platform/analytics', label: 'Analytics', icon: 'analytics' },
    { to: '/platform/reports', label: 'Reports', icon: 'reports' },
    { to: '/platform/settings', label: 'System Settings', icon: 'settings' },
    { to: '/platform/audit-logs', label: 'Audit Logs', icon: 'audit' },
    { to: '/platform/notifications', label: 'Notifications', icon: 'notifications', badgeKey: 'unreadNotifications' },
]

function resolveBreadcrumb(pathname) {
    if (pathname.startsWith('/platform/organizations/create')) return 'Organizations / Create'
    if (pathname.startsWith('/platform/organizations/') && pathname.endsWith('/edit')) return 'Organizations / Edit'
    if (pathname.startsWith('/platform/organizations/')) return 'Organizations / Details'
    if (pathname.startsWith('/platform/organizations')) return 'Organizations'
    if (pathname.startsWith('/platform/admin-requests/')) return 'Admin Requests / Details'
    if (pathname.startsWith('/platform/admin-requests')) return 'Admin Requests'
    if (pathname.startsWith('/platform/users/')) return 'Users / Profile'
    if (pathname.startsWith('/platform/users')) return 'Users'
    if (pathname.startsWith('/platform/analytics')) return 'Analytics'
    if (pathname.startsWith('/platform/reports')) return 'Reports'
    if (pathname.startsWith('/platform/audit-logs') || pathname.startsWith('/platform/activity-logs')) return 'Audit Logs'
    if (pathname.startsWith('/platform/settings')) return 'System Settings'
    if (pathname.startsWith('/platform/notifications')) return 'Notifications'
    if (pathname.startsWith('/platform/profile')) return 'Profile & Security'
    return 'Overview'
}

export default function SuperAdminLayout() {
    const location = useLocation()
    const navigate = useNavigate()

    const [user, setUser] = useState(null)
    const [loadingUser, setLoadingUser] = useState(true)
    const [collapsed, setCollapsed] = useState(false)
    const [mobileOpen, setMobileOpen] = useState(false)
    const [profileMenuOpen, setProfileMenuOpen] = useState(false)
    const [globalSearch, setGlobalSearch] = useState('')
    const [pendingRequests, setPendingRequests] = useState(0)
    const [unreadNotifications, setUnreadNotifications] = useState(0)

    async function refreshShellCounts() {
        const [reqRes, notifRes] = await Promise.all([
            getOrgAdminRequests({ status: 'PENDING', limit: 1 }).catch(() => ({ total: 0 })),
            getNotifications().catch(() => []),
        ])
        setPendingRequests(Number(reqRes?.total || 0))
        const unread = Array.isArray(notifRes) ? notifRes.filter((n) => !n.read && !n.isRead).length : 0
        setUnreadNotifications(unread)
    }

    useEffect(() => {
        let active = true
        async function bootstrap() {
            try {
                const me = await getCurrentUser()
                if (!active) return
                if (!me || me.systemRole !== 'ADMIN' || me.accountStatus !== 'ACTIVE') {
                    navigate('/', { replace: true })
                    return
                }
                setUser(me)
                await refreshShellCounts()
            } catch {
                if (active) navigate('/platform/login', { replace: true })
            } finally {
                if (active) setLoadingUser(false)
            }
        }
        void bootstrap()
        return () => {
            active = false
        }
    }, [navigate])

    const breadcrumb = useMemo(() => resolveBreadcrumb(location.pathname), [location.pathname])

    async function handleSignOut() {
        await logout()
        navigate('/platform/login', { replace: true })
    }

    function handleGlobalSearch(event) {
        event.preventDefault()
        const q = globalSearch.trim()
        if (!q) return
        navigate(`/platform/organizations?search=${encodeURIComponent(q)}`)
    }

    if (loadingUser) {
        return (
            <div style={{ minHeight: '100vh', display: 'grid', placeItems: 'center', background: '#f6f7fc', color: '#172033' }}>
                <p>Loading Platform Super Admin console...</p>
            </div>
        )
    }

    const badges = { pendingRequests, unreadNotifications }

    return (
        <div className="psa-shell">
            <div
                className={`psa-sidebar-overlay ${mobileOpen ? 'is-open' : ''}`}
                onClick={() => setMobileOpen(false)}
                aria-hidden="true"
            />

            <aside className={`psa-sidebar ${collapsed ? 'is-collapsed' : ''} ${mobileOpen ? 'is-mobile-open' : ''}`}>
                <div>
                    <div className="psa-brand">
                        <span className="psa-brand-mark">W</span>
                        {!collapsed && (
                            <div className="psa-brand-text">
                                <strong>WorkflowX</strong>
                                <span>Super Admin</span>
                            </div>
                        )}
                    </div>

                    <nav className="psa-nav" aria-label="Platform Super Admin navigation">
                        {NAV_ITEMS.map((item) => {
                            const count = item.badgeKey ? badges[item.badgeKey] : 0
                            const customActive = item.matchPaths ? item.matchPaths.includes(location.pathname) : false
                            return (
                                <NavLink
                                    key={item.to}
                                    to={item.to}
                                    onClick={() => setMobileOpen(false)}
                                    className={({ isActive }) => `psa-nav-item ${isActive || customActive ? 'active' : ''}`}
                                    title={collapsed ? item.label : undefined}
                                >
                                    <span className="psa-nav-left">
                                        <Icon name={item.icon} size={18} />
                                        {!collapsed && <span>{item.label}</span>}
                                    </span>
                                    {!collapsed && count > 0 && <span className="psa-nav-badge">{count}</span>}
                                </NavLink>
                            )
                        })}
                    </nav>
                </div>

                <div className="psa-sidebar-footer">
                    <NavLink
                        to="/platform/profile"
                        onClick={() => setMobileOpen(false)}
                        className={({ isActive }) => `psa-nav-item ${isActive ? 'active' : ''}`}
                    >
                        <span className="psa-nav-left">
                            <span className="psa-avatar" style={{ width: 30, height: 30, borderRadius: '999px', fontSize: 11 }}>
                                {getUserInitials(user?.name || 'SA')}
                            </span>
                            {!collapsed && (
                                <span style={{ minWidth: 0 }}>
                                    <strong style={{ display: 'block', fontSize: 12.5, color: '#fff', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                                        {user?.name || 'Super Admin'}
                                    </strong>
                                    <small style={{ display: 'block', fontSize: 11, color: '#94a3b8', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                                        {user?.email || ''}
                                    </small>
                                </span>
                            )}
                        </span>
                    </NavLink>
                    <button
                        type="button"
                        className="psa-nav-item"
                        style={{ background: 'transparent', border: 0, cursor: 'pointer', width: '100%', textAlign: 'left' }}
                        onClick={handleSignOut}
                    >
                        <span className="psa-nav-left">
                            <Icon name="logout" size={18} />
                            {!collapsed && <span>Sign Out</span>}
                        </span>
                    </button>
                </div>
            </aside>

            <div className="psa-main">
                <header className="psa-topbar">
                    <div className="psa-topbar-left">
                        <button
                            type="button"
                            className="psa-icon-btn"
                            aria-label="Toggle sidebar"
                            onClick={() => {
                                if (window.innerWidth <= 820) {
                                    setMobileOpen((v) => !v)
                                } else {
                                    setCollapsed((v) => !v)
                                }
                            }}
                        >
                            <Icon name="menu" size={18} />
                        </button>
                        <div className="psa-breadcrumbs" aria-label="Breadcrumb">
                            <span>Platform</span>
                            <span>/</span>
                            <strong>{breadcrumb}</strong>
                        </div>
                    </div>

                    <div className="psa-topbar-right">
                        <form className="psa-search-box" onSubmit={handleGlobalSearch}>
                            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                                <circle cx="11" cy="11" r="8" />
                                <path d="m21 21-4.3-4.3" />
                            </svg>
                            <input
                                type="search"
                                placeholder="Search organizations..."
                                value={globalSearch}
                                onChange={(e) => setGlobalSearch(e.target.value)}
                            />
                        </form>

                        <Link to="/platform/notifications" className="psa-icon-btn" aria-label="Notifications">
                            <Icon name="notifications" size={18} />
                            {unreadNotifications > 0 && <span className="psa-notif-dot">{unreadNotifications}</span>}
                        </Link>

                        <div className="psa-profile-wrap">
                            <button
                                type="button"
                                className="psa-profile-btn"
                                onClick={() => setProfileMenuOpen((v) => !v)}
                                aria-expanded={profileMenuOpen}
                            >
                                <span className="psa-avatar" style={{ borderRadius: '999px' }}>{getUserInitials(user?.name || 'SA')}</span>
                                <div className="psa-profile-meta">
                                    <strong>{user?.name || 'Super Admin'}</strong>
                                    <small>Super Admin</small>
                                </div>
                                <Icon name="chevron-down" size={15} />
                            </button>

                            {profileMenuOpen && (
                                <div className="psa-dropdown" role="menu">
                                    <Link to="/platform/profile" onClick={() => setProfileMenuOpen(false)}>My Profile</Link>
                                    <Link to="/platform/settings" onClick={() => setProfileMenuOpen(false)}>Security Settings</Link>
                                    <button type="button" onClick={handleSignOut}>Sign Out</button>
                                </div>
                            )}
                        </div>
                    </div>
                </header>

                <main className="psa-content">
                    <Outlet context={{ user, setUser, pendingRequests, unreadNotifications, refreshShellCounts }} />
                </main>
            </div>
        </div>
    )
}
