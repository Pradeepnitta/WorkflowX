import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import {
    getOrgAdminRequests,
    getSystemAdminAuditLogs,
    getSystemAdminOverview,
} from '../../services/systemAdminService.js'
import { Icon } from '../../components/platform/PlatformIcons.jsx'
import {
    LoadingSkeleton,
    StatCard,
} from '../../components/platform/PlatformUIComponents.jsx'

export default function PlatformDashboardPage() {
    const [overview, setOverview] = useState(null)
    const [pendingCount, setPendingCount] = useState(0)
    const [recentLogs, setRecentLogs] = useState([])
    const [loading, setLoading] = useState(true)
    const [error, setError] = useState('')

    const loadDashboard = useCallback(async () => {
        setLoading(true)
        setError('')
        try {
            const [ov, reqRes, logRes] = await Promise.all([
                getSystemAdminOverview(),
                getOrgAdminRequests({ status: 'PENDING', limit: 1 }),
                getSystemAdminAuditLogs({ limit: 6, offset: 0 }),
            ])
            setOverview(ov)
            setPendingCount(Number(reqRes?.total || reqRes?.items?.length || 0))
            setRecentLogs(logRes?.logs || [])
        } catch (err) {
            setError(err?.message || 'Failed to load platform overview.')
        } finally {
            setLoading(false)
        }
    }, [])

    useEffect(() => {
        const timer = window.setTimeout(() => { void loadDashboard() }, 0)
        return () => window.clearTimeout(timer)
    }, [loadDashboard])

    if (loading && !overview) {
        return <LoadingSkeleton rows={6} />
    }

    return (
        <>
            <section className="psa-welcome-banner" style={{ position: 'relative', overflow: 'hidden' }}>
                <div>
                    <h1>Welcome back, Super Admin!</h1>
                    <p>Here&apos;s what&apos;s happening across WorkflowX today.</p>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
                    <span className="psa-status-pill">
                        <span className="psa-status-dot" />
                        Platform Healthy
                    </span>
                    <svg width="64" height="64" viewBox="0 0 64 64" fill="none" aria-hidden="true" style={{ opacity: 0.92 }}>
                        <circle cx="32" cy="32" r="30" fill="rgba(255,255,255,0.10)" />
                        <path d="M32 12L48 19V31C48 41.5 41.2 50.8 32 54C22.8 50.8 16 41.5 16 31V19L32 12Z" fill="rgba(255,255,255,0.18)" stroke="#ffffff" strokeWidth="2.2" />
                        <path d="M25.5 32.5L30 37L39 27.5" stroke="#ffffff" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
                    </svg>
                </div>
            </section>

            {error && <div className="psa-alert error" role="alert">{error}</div>}

            <section className="psa-stats-4" aria-label="Platform statistics">
                <StatCard label="Total Organizations" value={Number(overview?.totalOrganizations || 0).toLocaleString()} icon={<Icon name="organizations" size={18} />} />
                <StatCard label="Total Users" value={Number(overview?.totalUsers || 0).toLocaleString()} icon={<Icon name="users" size={18} />} />
                <StatCard label="Active Organizations" value={Number(overview?.activeOrganizations || 0).toLocaleString()} icon={<Icon name="audit" size={18} />} />
                <StatCard label="Pending Requests" value={Number(pendingCount || 0).toLocaleString()} icon={<Icon name="requests" size={18} />} />
            </section>

            <div className="psa-grid-2">
                <section className="psa-card">
                    <div className="psa-page-header" style={{ marginBottom: 14 }}>
                        <div>
                            <strong style={{ fontSize: 16 }}>Recent Activity</strong>
                            <p>Latest platform-level events across WorkflowX.</p>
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
                                        {new Date(log.createdAt).toLocaleDateString()}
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
                            <p>Common administrative workflows.</p>
                        </div>
                    </div>
                    <div className="psa-form-grid">
                        <Link to="/platform/organizations/create" className="psa-quick-card">
                            <span className="psa-stat-icon"><Icon name="plus" size={18} /></span>
                            <div>
                                <strong style={{ display: 'block', fontSize: 13.5 }}>Create Organization</strong>
                                <small style={{ color: 'var(--psa-muted)' }}>Provision tenant &amp; invite admin</small>
                            </div>
                        </Link>
                        <Link to="/platform/admin-requests" className="psa-quick-card">
                            <span className="psa-stat-icon"><Icon name="requests" size={18} /></span>
                            <div>
                                <strong style={{ display: 'block', fontSize: 13.5 }}>View Admin Requests</strong>
                                <small style={{ color: 'var(--psa-muted)' }}>Review pending approvals</small>
                            </div>
                        </Link>
                        <Link to="/platform/organizations" className="psa-quick-card">
                            <span className="psa-stat-icon"><Icon name="organizations" size={18} /></span>
                            <div>
                                <strong style={{ display: 'block', fontSize: 13.5 }}>Manage Organizations</strong>
                                <small style={{ color: 'var(--psa-muted)' }}>Inspect &amp; govern tenants</small>
                            </div>
                        </Link>
                        <Link to="/platform/reports" className="psa-quick-card">
                            <span className="psa-stat-icon"><Icon name="reports" size={18} /></span>
                            <div>
                                <strong style={{ display: 'block', fontSize: 13.5 }}>View Reports</strong>
                                <small style={{ color: 'var(--psa-muted)' }}>Export CSV &amp; summaries</small>
                            </div>
                        </Link>
                    </div>
                </section>
            </div>
        </>
    )
}
