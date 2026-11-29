import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import {
    getOrgAdminRequests,
    getSystemAdminAuditLogs,
    getSystemAdminOverview,
} from '../../services/systemAdminService.js'
import {
    LoadingSkeleton,
    SimpleBarChart,
    StatCard,
    StatusBadge,
} from '../../components/platform/PlatformUIComponents.jsx'

const TIME_RANGES = [
    { key: '7d', label: 'Last 7 Days', days: 7 },
    { key: '30d', label: 'Last 30 Days', days: 30 },
    { key: '90d', label: 'Last 90 Days', days: 90 },
    { key: '12m', label: 'Last 12 Months', days: 365 },
]

export default function PlatformDashboardPage() {
    const [range, setRange] = useState('30d')
    const [overview, setOverview] = useState(null)
    const [pendingRequests, setPendingRequests] = useState([])
    const [recentLogs, setRecentLogs] = useState([])
    const [loading, setLoading] = useState(true)
    const [error, setError] = useState('')

    const loadDashboard = useCallback(async (selectedRange = range) => {
        setLoading(true)
        setError('')
        const days = TIME_RANGES.find((r) => r.key === selectedRange)?.days || 30
        const sinceDate = new Date(Date.now() - days * 24 * 60 * 60 * 1000).toISOString().slice(0, 10)
        try {
            const [ov, reqRes, logRes] = await Promise.all([
                getSystemAdminOverview({ registeredSince: sinceDate }),
                getOrgAdminRequests({ status: 'PENDING', limit: 5 }),
                getSystemAdminAuditLogs({ limit: 6, offset: 0 }),
            ])
            setOverview(ov)
            setPendingRequests(reqRes?.items || [])
            setRecentLogs(logRes?.logs || [])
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

    const roleDistribution = useMemo(() => {
        if (!overview) return []
        return [
            { label: 'Organization Admins', value: overview.totalOrgAdmins || 0, color: '#6255e7' },
            { label: 'Managers', value: overview.totalManagers || 0, color: '#4779f5' },
            { label: 'Developers', value: overview.totalDevelopers || 0, color: '#16a36a' },
            { label: 'Super Admins', value: overview.totalAdmins || 0, color: '#172033' },
        ]
    }, [overview])

    const platformMix = useMemo(() => {
        if (!overview) return []
        return [
            { label: 'Active Organizations', value: overview.activeOrganizations || 0, color: '#16a36a' },
            { label: 'Suspended Organizations', value: overview.suspendedOrganizations || 0, color: '#e34d59' },
            { label: 'Active Projects', value: overview.activeProjects || 0, color: '#6255e7' },
            { label: 'Completed Projects', value: overview.completedProjects || 0, color: '#4779f5' },
        ]
    }, [overview])

    if (loading && !overview) {
        return <LoadingSkeleton rows={6} />
    }

    return (
        <>
            <section className="psa-welcome-banner">
                <div>
                    <h1>Welcome back, Super Admin!</h1>
                    <p>Monitor and manage your entire WorkflowX platform from one place.</p>
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 6 }}>
                    <span className="psa-status-pill">
                        <span className="psa-status-dot" />
                        Platform Operational
                    </span>
                    <small style={{ color: '#cbd5e1', fontSize: 12 }}>
                        {new Date().toLocaleDateString(undefined, { weekday: 'long', month: 'short', day: 'numeric', year: 'numeric' })}
                    </small>
                </div>
            </section>

            {error && <div className="psa-alert error" role="alert">{error}</div>}

            <section className="psa-stats-grid" aria-label="Platform statistics">
                <StatCard label="Total Organizations" value={Number(overview?.totalOrganizations || 0).toLocaleString()} icon="◩" />
                <StatCard label="Active Organizations" value={Number(overview?.activeOrganizations || 0).toLocaleString()} icon="✓" />
                <StatCard label="Total Registered Users" value={Number(overview?.totalUsers || 0).toLocaleString()} icon="◎" />
                <StatCard label="Active Users" value={Number(overview?.activeUsers ?? overview?.totalUsers ?? 0).toLocaleString()} icon="●" />
                <StatCard label="Pending Admin Requests" value={Number(pendingRequests.length || 0).toLocaleString()} icon="!" />
                <StatCard label="Total Projects" value={Number(overview?.totalProjects || 0).toLocaleString()} icon="◫" />
                <StatCard label="Total Tasks" value={Number(overview?.totalTasks || 0).toLocaleString()} icon="☑" />
                <StatCard label="Platform Activity Events" value={Number(overview?.totalAuditLogs ?? recentLogs.length ?? 0).toLocaleString()} icon="⚡" />
            </section>

            <section className="psa-card">
                <div className="psa-page-header" style={{ marginBottom: 14 }}>
                    <div>
                        <strong style={{ fontSize: 16 }}>Quick Actions</strong>
                        <p>Jump directly to key platform governance workflows.</p>
                    </div>
                </div>
                <div className="psa-actions-row">
                    <Link to="/platform/organizations/create" className="psa-btn psa-btn-primary">+ Create Organization</Link>
                    <Link to="/platform/organizations" className="psa-btn psa-btn-secondary">View Organizations</Link>
                    <Link to="/platform/admin-requests" className="psa-btn psa-btn-secondary">Review Admin Requests</Link>
                    <Link to="/platform/reports" className="psa-btn psa-btn-secondary">View Platform Reports</Link>
                    <Link to="/platform/settings" className="psa-btn psa-btn-secondary">Manage System Settings</Link>
                </div>
            </section>

            <section className="psa-card">
                <div className="psa-page-header" style={{ marginBottom: 14 }}>
                    <div>
                        <strong style={{ fontSize: 16 }}>Platform Analytics</strong>
                        <p>Live distribution across organizations, roles, and project execution.</p>
                    </div>
                    <div className="psa-actions-row">
                        {TIME_RANGES.map((item) => (
                            <button
                                key={item.key}
                                type="button"
                                className={`psa-btn ${range === item.key ? 'psa-btn-primary' : 'psa-btn-secondary'}`}
                                onClick={() => setRange(item.key)}
                            >
                                {item.label}
                            </button>
                        ))}
                    </div>
                </div>
                <div className="psa-grid-2">
                    <SimpleBarChart
                        title="User Distribution by Role"
                        subtitle="Verified accounts across all organizations"
                        items={roleDistribution}
                    />
                    <SimpleBarChart
                        title="Organizations & Projects Health"
                        subtitle="Active vs suspended tenants and project completion"
                        items={platformMix}
                    />
                </div>
            </section>

            <div className="psa-grid-2">
                <section className="psa-card">
                    <div className="psa-page-header" style={{ marginBottom: 12 }}>
                        <div>
                            <strong style={{ fontSize: 15 }}>Recent Organizations</strong>
                            <p>Newest tenant workspaces registered on WorkflowX.</p>
                        </div>
                        <Link to="/platform/organizations" className="psa-btn psa-btn-secondary">All Orgs</Link>
                    </div>
                    <div className="psa-table-wrap">
                        <table className="psa-table">
                            <thead>
                                <tr>
                                    <th>Organization</th>
                                    <th>Status</th>
                                    <th>Created</th>
                                </tr>
                            </thead>
                            <tbody>
                                {(overview?.recentOrganizations || []).length === 0 ? (
                                    <tr><td colSpan={3}>No organizations registered yet.</td></tr>
                                ) : (overview?.recentOrganizations || []).map((org) => (
                                    <tr key={org.id}>
                                        <td>
                                            <Link to={`/platform/organizations/${org.id}`} style={{ fontWeight: 600, color: 'var(--psa-primary)', textDecoration: 'none' }}>
                                                {org.name}
                                            </Link>
                                        </td>
                                        <td><StatusBadge status={org.status || 'ACTIVE'} /></td>
                                        <td>{new Date(org.createdAt).toLocaleDateString()}</td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                </section>

                <section className="psa-card">
                    <div className="psa-page-header" style={{ marginBottom: 12 }}>
                        <div>
                            <strong style={{ fontSize: 15 }}>Recent Platform Activity</strong>
                            <p>Latest audited administrative actions.</p>
                        </div>
                        <Link to="/platform/audit-logs" className="psa-btn psa-btn-secondary">Audit Logs</Link>
                    </div>
                    <div className="psa-table-wrap">
                        <table className="psa-table">
                            <thead>
                                <tr>
                                    <th>Action</th>
                                    <th>Actor</th>
                                    <th>Time</th>
                                </tr>
                            </thead>
                            <tbody>
                                {recentLogs.length === 0 ? (
                                    <tr><td colSpan={3}>No recent activity logs.</td></tr>
                                ) : recentLogs.map((log) => (
                                    <tr key={log.id}>
                                        <td><strong>{log.action}</strong></td>
                                        <td>{log.actorName || log.actorEmail || 'System'}</td>
                                        <td>{new Date(log.createdAt).toLocaleString()}</td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                </section>
            </div>
        </>
    )
}
