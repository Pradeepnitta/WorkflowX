import { useCallback, useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import {
    getOrgAdminRequests,
    getSystemAdminAuditLogs,
    getSystemAdminOverview,
} from '../../services/systemAdminService.js'
import { Icon } from '../../components/platform/PlatformIcons.jsx'
import {
    LoadingSkeleton,
    SimpleLineChart,
    StatusBadge,
} from '../../components/platform/PlatformUIComponents.jsx'

const TIME_RANGES = [
    { key: '7d', label: '7 Days', days: 7 },
    { key: '30d', label: '30 Days', days: 30 },
    { key: '90d', label: '90 Days', days: 90 },
    { key: '12m', label: '12 Months', days: 365 },
]

export default function PlatformDashboardPage() {
    const navigate = useNavigate()
    const [range, setRange] = useState('30d')
    const [overview, setOverview] = useState(null)
    const [pendingCount, setPendingCount] = useState(0)
    const [recentLogs, setRecentLogs] = useState([])
    const [health, setHealth] = useState(null)
    const [loading, setLoading] = useState(true)
    const [error, setError] = useState('')

    const loadDashboard = useCallback(async (selectedRange = range) => {
        setLoading(true)
        setError('')
        const days = TIME_RANGES.find((r) => r.key === selectedRange)?.days || 30
        const sinceIso = new Date(Date.now() - days * 24 * 60 * 60 * 1000).toISOString()
        try {
            const [ov, reqRes, logRes, healthRes] = await Promise.all([
                getSystemAdminOverview({ registeredSince: sinceIso }),
                getOrgAdminRequests({ status: 'PENDING', limit: 1 }),
                getSystemAdminAuditLogs({ limit: 6, offset: 0 }),
                fetch(`${import.meta.env.VITE_API_URL || ''}/api/health`).then((r) => (r.ok ? r.json() : null)).catch(() => null),
            ])
            setOverview(ov)
            setPendingCount(Number(reqRes?.total || reqRes?.items?.length || 0))
            setRecentLogs(logRes?.logs || [])
            setHealth(healthRes?.data || healthRes || null)
        } catch (err) {
            setError(err?.message || 'Failed to load platform overview.')
        } finally {
            setLoading(false)
        }
    }, [range])

    useEffect(() => {
        const timer = window.setTimeout(() => { void loadDashboard(range) }, 0)
        return () => window.clearTimeout(timer)
    }, [loadDashboard, range])

    if (loading && !overview) {
        return <LoadingSkeleton rows={6} />
    }

    const totalOrgs = Number(overview?.totalOrganizations || 0)
    const activeOrgs = Number(overview?.activeOrganizations || 0)
    const activePct = totalOrgs > 0 ? `${Math.round((activeOrgs / totalOrgs) * 100)}% active` : null

    const rangeFilterSelect = (
        <select
            className="psa-select"
            aria-label="Chart time range"
            value={range}
            onChange={(e) => setRange(e.target.value)}
            style={{ height: 32, fontSize: 12 }}
        >
            {TIME_RANGES.map((r) => (
                <option key={r.key} value={r.key}>{r.label}</option>
            ))}
        </select>
    )

    return (
        <>
            <section
                className="psa-welcome-banner"
                style={{
                    background: 'linear-gradient(135deg, #eef0ff 0%, #e4e9ff 52%, #d9e4ff 100%)',
                    color: '#172033',
                    border: '1px solid #dfe3f7',
                    boxShadow: '0 8px 24px rgba(98, 85, 231, 0.08)',
                    position: 'relative',
                    overflow: 'hidden',
                }}
            >
                <div style={{ position: 'relative', zIndex: 1 }}>
                    <h1 style={{ color: '#172033', margin: '0 0 6px' }}>Welcome back, Super Admin!</h1>
                    <p style={{ color: '#697386', margin: 0 }}>Here&apos;s what&apos;s happening across your WorkflowX platform today.</p>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 16, position: 'relative', zIndex: 1 }}>
                    <span className="psa-status-pill" style={{ background: '#ffffff', color: '#172033', border: '1px solid #e8eaf2' }}>
                        <span className="psa-status-dot" />
                        Platform Operational
                    </span>
                    <svg width="72" height="72" viewBox="0 0 72 72" fill="none" aria-hidden="true">
                        <circle cx="36" cy="36" r="34" fill="rgba(98, 85, 231, 0.12)" />
                        <circle cx="52" cy="18" r="8" fill="rgba(71, 121, 245, 0.18)" />
                        <path d="M36 14L53 21.5V34.5C53 45.8 45.8 55.6 36 59C26.2 55.6 19 45.8 19 34.5V21.5L36 14Z" fill="#6255E7" fillOpacity="0.16" stroke="#6255E7" strokeWidth="2.2" />
                        <path d="M29 36.5L33.8 41.2L43.5 31" stroke="#4779F5" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
                    </svg>
                </div>
            </section>

            {error && <div className="psa-alert error" role="alert">{error}</div>}

            <section className="psa-stats-4" aria-label="Platform statistics">
                <article className="psa-stat-card">
                    <div className="psa-stat-top">
                        <span className="psa-stat-label">Total Organizations</span>
                        <span className="psa-stat-icon"><Icon name="organizations" size={18} /></span>
                    </div>
                    <div className="psa-stat-value">{totalOrgs.toLocaleString()}</div>
                    <div style={{ fontSize: 12, color: 'var(--psa-muted)' }}>Registered tenant workspaces</div>
                </article>

                <article className="psa-stat-card">
                    <div className="psa-stat-top">
                        <span className="psa-stat-label">Total Users</span>
                        <span className="psa-stat-icon" style={{ background: 'rgba(71, 121, 245, 0.12)', color: '#4779f5' }}>
                            <Icon name="users" size={18} />
                        </span>
                    </div>
                    <div className="psa-stat-value">{Number(overview?.totalUsers || 0).toLocaleString()}</div>
                    <div style={{ fontSize: 12, color: 'var(--psa-muted)' }}>
                        {overview?.recentUsers !== undefined ? `${overview.recentUsers} in selected window` : 'Platform accounts'}
                    </div>
                </article>

                <article className="psa-stat-card">
                    <div className="psa-stat-top">
                        <span className="psa-stat-label">Active Organizations</span>
                        <span className="psa-stat-icon" style={{ background: 'rgba(22, 163, 106, 0.12)', color: '#16a36a' }}>
                            <Icon name="audit" size={18} />
                        </span>
                    </div>
                    <div className="psa-stat-value">{activeOrgs.toLocaleString()}</div>
                    <div style={{ fontSize: 12, color: '#16a36a', fontWeight: 600 }}>
                        {activePct || 'Operational'}
                    </div>
                </article>

                <article
                    className="psa-stat-card"
                    role="button"
                    tabIndex={0}
                    onClick={() => navigate('/platform/admin-requests')}
                    onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') navigate('/platform/admin-requests')
                    }}
                    style={{ cursor: 'pointer' }}
                >
                    <div className="psa-stat-top">
                        <span className="psa-stat-label">Pending Admin Requests</span>
                        <span className="psa-stat-icon" style={{ background: 'rgba(233, 155, 39, 0.14)', color: '#e99b27' }}>
                            <Icon name="requests" size={18} />
                        </span>
                    </div>
                    <div className="psa-stat-value">{pendingCount.toLocaleString()}</div>
                    <div style={{ fontSize: 12, color: '#b45309', fontWeight: 600 }}>
                        Review approval queue →
                    </div>
                </article>
            </section>

            <section className="psa-grid-2" aria-label="Growth analytics">
                <SimpleLineChart
                    title="Organization Growth"
                    subtitle="Track organization registrations over time."
                    data={overview?.organizationGrowth || []}
                    color="#6255e7"
                    headerAction={rangeFilterSelect}
                    emptyMessage="No organization registrations recorded in this period."
                />
                <SimpleLineChart
                    title="User Growth"
                    subtitle="Monitor platform user registration trends."
                    data={overview?.userGrowth || []}
                    color="#4779f5"
                    headerAction={rangeFilterSelect}
                    emptyMessage="No user registrations recorded in this period."
                />
            </section>

            <div className="psa-grid-2">
                <section className="psa-card">
                    <div className="psa-page-header" style={{ marginBottom: 14 }}>
                        <div>
                            <strong style={{ fontSize: 16 }}>Recent Activity</strong>
                            <p>Latest activities across the WorkflowX platform.</p>
                        </div>
                        <Link to="/platform/audit-logs" className="psa-btn psa-btn-secondary">View All</Link>
                    </div>
                    {recentLogs.length === 0 ? (
                        <p style={{ fontSize: 13.5, color: 'var(--psa-muted)' }}>No recent platform events yet.</p>
                    ) : (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                            {recentLogs.map((log) => (
                                <div key={log.id} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, paddingBottom: 10, borderBottom: '1px solid var(--psa-border)' }}>
                                    <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
                                        <span className="psa-stat-icon" style={{ width: 32, height: 32, borderRadius: 8, flexShrink: 0 }}>
                                            <Icon name="audit" size={15} />
                                        </span>
                                        <div style={{ minWidth: 0 }}>
                                            <strong style={{ display: 'block', fontSize: 13.5 }}>{log.action}</strong>
                                            <small style={{ color: 'var(--psa-muted)' }}>
                                                {log.actorName || log.actorEmail || 'System'} · {log.resourceType}
                                            </small>
                                        </div>
                                    </div>
                                    <small style={{ color: 'var(--psa-muted)', whiteSpace: 'nowrap' }}>
                                        {new Date(log.createdAt).toLocaleString()}
                                    </small>
                                </div>
                            ))}
                        </div>
                    )}
                </section>

                <section className="psa-card">
                    <div className="psa-page-header" style={{ marginBottom: 14 }}>
                        <div>
                            <strong style={{ fontSize: 16 }}>Quick Actions</strong>
                            <p>Frequently used platform operations.</p>
                        </div>
                    </div>
                    <div className="psa-form-grid">
                        <Link to="/platform/organizations/create" className="psa-quick-card">
                            <span className="psa-stat-icon"><Icon name="organizations" size={18} /></span>
                            <div>
                                <strong style={{ display: 'block', fontSize: 13.5 }}>Create Organization</strong>
                                <small style={{ color: 'var(--psa-muted)' }}>Add a new organization</small>
                            </div>
                        </Link>
                        <Link to="/platform/admin-requests" className="psa-quick-card">
                            <span className="psa-stat-icon"><Icon name="requests" size={18} /></span>
                            <div>
                                <strong style={{ display: 'block', fontSize: 13.5 }}>Review Admin Requests</strong>
                                <small style={{ color: 'var(--psa-muted)' }}>Review pending admin access</small>
                            </div>
                        </Link>
                        <Link to="/platform/organizations" className="psa-quick-card">
                            <span className="psa-stat-icon"><Icon name="dashboard" size={18} /></span>
                            <div>
                                <strong style={{ display: 'block', fontSize: 13.5 }}>Manage Organizations</strong>
                                <small style={{ color: 'var(--psa-muted)' }}>View and manage organizations</small>
                            </div>
                        </Link>
                        <Link to="/platform/reports" className="psa-quick-card">
                            <span className="psa-stat-icon"><Icon name="reports" size={18} /></span>
                            <div>
                                <strong style={{ display: 'block', fontSize: 13.5 }}>View Reports</strong>
                                <small style={{ color: 'var(--psa-muted)' }}>Explore platform reports</small>
                            </div>
                        </Link>
                    </div>
                </section>
            </div>

            {health && (
                <section className="psa-card">
                    <div className="psa-page-header" style={{ marginBottom: 12 }}>
                        <div>
                            <strong style={{ fontSize: 15 }}>Platform Health</strong>
                            <p>Live status from backend health diagnostics.</p>
                        </div>
                    </div>
                    <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13 }}>
                            <span>Backend API:</span>
                            <StatusBadge status={health.status === 'healthy' || health.status === 'ok' || health.ok ? 'ACTIVE' : 'WARNING'} />
                        </div>
                        {health.database !== undefined && (
                            <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13 }}>
                                <span>Database:</span>
                                <StatusBadge status={health.database === 'connected' || health.database === true ? 'ACTIVE' : 'FAILED'} />
                            </div>
                        )}
                        {health.redis !== undefined && (
                            <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13 }}>
                                <span>Redis Cache:</span>
                                <StatusBadge status={health.redis === 'connected' || health.redis === true ? 'ACTIVE' : 'PENDING'} />
                            </div>
                        )}
                    </div>
                </section>
            )}
        </>
    )
}
