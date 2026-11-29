import { useCallback, useEffect, useMemo, useState } from 'react'
import {
    getOrgAdminRequests,
    getSystemAdminAuditLogs,
    getSystemAdminOrganizations,
    getSystemAdminUsers,
} from '../../services/systemAdminService.js'
import {
    EmptyState,
    LoadingSkeleton,
    PageHeader,
} from '../../components/platform/PlatformUIComponents.jsx'

const REPORT_CATEGORIES = [
    { key: 'organizations', label: 'Organization Reports' },
    { key: 'users', label: 'User Reports' },
    { key: 'approvals', label: 'Admin Approval Reports' },
    { key: 'activity', label: 'Platform Activity Reports' },
]

function downloadCsv(filename, headers, rows) {
    const escape = (val) => `"${String(val ?? '').replace(/"/g, '""')}"`
    const lines = [headers.map(escape).join(','), ...rows.map((row) => row.map(escape).join(','))]
    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = filename
    document.body.appendChild(link)
    link.click()
    document.body.removeChild(link)
    URL.revokeObjectURL(url)
}

export default function PlatformReportsPage() {
    const [category, setCategory] = useState('organizations')
    const [search, setSearch] = useState('')
    const [loading, setLoading] = useState(true)
    const [error, setError] = useState('')
    const [data, setData] = useState({ organizations: [], users: [], approvals: [], activity: [] })

    const loadReports = useCallback(async () => {
        setLoading(true)
        setError('')
        try {
            const [orgsRes, usersRes, reqRes, logsRes] = await Promise.all([
                getSystemAdminOrganizations({ limit: 100 }),
                getSystemAdminUsers({ limit: 100 }),
                getOrgAdminRequests({ limit: 100 }),
                getSystemAdminAuditLogs({ limit: 100 }),
            ])
            setData({
                organizations: orgsRes?.organizations || [],
                users: usersRes?.users || [],
                approvals: reqRes?.items || [],
                activity: logsRes?.logs || [],
            })
        } catch (err) {
            setError(err?.message || 'Unable to load report data.')
        } finally {
            setLoading(false)
        }
    }, [])

    useEffect(() => {
        const timer = window.setTimeout(() => { void loadReports() }, 0)
        return () => window.clearTimeout(timer)
    }, [loadReports])

    const tableModel = useMemo(() => {
        const q = search.trim().toLowerCase()
        if (category === 'organizations') {
            const rows = data.organizations.filter((o) => !q || o.name.toLowerCase().includes(q) || (o.slug || '').toLowerCase().includes(q))
            return {
                headers: ['Name', 'Identifier', 'Status', 'Members', 'Projects', 'Tasks', 'Created'],
                rows: rows.map((o) => [o.name, o.slug || o.id, o.status || 'ACTIVE', o.memberCount, o.projectCount, o.taskCount, new Date(o.createdAt).toLocaleDateString()]),
            }
        }
        if (category === 'users') {
            const rows = data.users.filter((u) => !q || u.name.toLowerCase().includes(q) || u.email.toLowerCase().includes(q))
            return {
                headers: ['Name', 'Email', 'Role', 'Status', 'Joined'],
                rows: rows.map((u) => [u.name, u.email, u.systemRole, u.accountStatus, new Date(u.createdAt).toLocaleDateString()]),
            }
        }
        if (category === 'approvals') {
            const rows = data.approvals.filter((r) => !q || r.applicantName.toLowerCase().includes(q) || r.email.toLowerCase().includes(q) || r.organizationName.toLowerCase().includes(q))
            return {
                headers: ['Applicant', 'Email', 'Organization', 'Verified', 'Status', 'Submitted'],
                rows: rows.map((r) => [r.applicantName, r.email, r.organizationName, r.emailVerified ? 'Yes' : 'No', r.status, new Date(r.createdAt).toLocaleDateString()]),
            }
        }
        const rows = data.activity.filter((l) => !q || l.action.toLowerCase().includes(q) || (l.actorEmail || '').toLowerCase().includes(q))
        return {
            headers: ['Action', 'Actor', 'Resource', 'Result', 'Timestamp'],
            rows: rows.map((l) => [l.action, l.actorEmail || l.actorName || 'System', l.resourceType, l.result, new Date(l.createdAt).toLocaleString()]),
        }
    }, [category, data, search])

    return (
        <>
            <PageHeader
                title="Platform Reports"
                subtitle="Preview and export authorized platform governance reports."
                actions={
                    <>
                        <button
                            type="button"
                            className="psa-btn psa-btn-secondary"
                            onClick={() => window.print()}
                            disabled={tableModel.rows.length === 0}
                        >
                            Print / PDF
                        </button>
                        <button
                            type="button"
                            className="psa-btn psa-btn-primary"
                            onClick={() => downloadCsv(`workflowx-${category}-report.csv`, tableModel.headers, tableModel.rows)}
                            disabled={tableModel.rows.length === 0}
                        >
                            Export CSV
                        </button>
                    </>
                }
            />

            {error && <div className="psa-alert error">{error}</div>}

            <section className="psa-card">
                <div className="psa-tabs">
                    {REPORT_CATEGORIES.map((cat) => (
                        <button
                            key={cat.key}
                            type="button"
                            className={`psa-tab ${category === cat.key ? 'is-active' : ''}`}
                            onClick={() => setCategory(cat.key)}
                        >
                            {cat.label}
                        </button>
                    ))}
                </div>

                <div className="psa-filter-bar">
                    <input
                        className="psa-input"
                        type="search"
                        placeholder="Filter report rows..."
                        value={search}
                        onChange={(e) => setSearch(e.target.value)}
                        style={{ flex: 1, minWidth: 220 }}
                    />
                </div>

                {loading ? <LoadingSkeleton rows={5} /> : tableModel.rows.length === 0 ? (
                    <EmptyState title="No report rows" description="No records match your current filter." />
                ) : (
                    <div className="psa-table-wrap">
                        <table className="psa-table">
                            <thead>
                                <tr>{tableModel.headers.map((h) => <th key={h}>{h}</th>)}</tr>
                            </thead>
                            <tbody>
                                {tableModel.rows.map((row, idx) => (
                                    <tr key={idx}>{row.map((cell, cIdx) => <td key={cIdx}>{cell}</td>)}</tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                )}
            </section>
        </>
    )
}
