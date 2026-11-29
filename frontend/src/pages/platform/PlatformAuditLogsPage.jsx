import { useCallback, useEffect, useState } from 'react'
import { getSystemAdminAuditLogs } from '../../services/systemAdminService.js'
import {
    EmptyState,
    LoadingSkeleton,
    PageHeader,
    Pagination,
    StatusBadge,
} from '../../components/platform/PlatformUIComponents.jsx'

export default function PlatformAuditLogsPage() {
    const [logs, setLogs] = useState([])
    const [total, setTotal] = useState(0)
    const [offset, setOffset] = useState(0)
    const [search, setSearch] = useState('')
    const [action, setAction] = useState('')
    const [loading, setLoading] = useState(true)
    const [error, setError] = useState('')
    const limit = 25

    const loadLogs = useCallback(async (nextOffset = 0) => {
        setLoading(true)
        setError('')
        try {
            const res = await getSystemAdminAuditLogs({
                search: search.trim(),
                action,
                limit,
                offset: nextOffset,
            })
            setLogs(res?.logs || [])
            setTotal(Number(res?.total || 0))
            setOffset(nextOffset)
        } catch (err) {
            setError(err?.message || 'Unable to load audit logs.')
        } finally {
            setLoading(false)
        }
    }, [action, search])

    useEffect(() => {
        const timer = window.setTimeout(() => { void loadLogs(0) }, 0)
        return () => window.clearTimeout(timer)
    }, [loadLogs])

    return (
        <>
            <PageHeader
                title="Platform Audit Logs"
                subtitle="Read-only immutable audit trail of platform governance, approvals, and security events."
            />

            {error && <div className="psa-alert error">{error}</div>}

            <section className="psa-card">
                <form className="psa-filter-bar" onSubmit={(e) => { e.preventDefault(); loadLogs(0) }}>
                    <input className="psa-input" type="search" placeholder="Search action, actor, or resource..." value={search} onChange={(e) => setSearch(e.target.value)} style={{ flex: 1, minWidth: 220 }} />
                    <select className="psa-select" value={action} onChange={(e) => setAction(e.target.value)}>
                        <option value="">All Actions</option>
                        <option value="ORGANIZATION_CREATED">Organization Created</option>
                        <option value="ORGANIZATION_UPDATED">Organization Updated</option>
                        <option value="ORG_ADMIN_REQUEST_APPROVED">Org Admin Approved</option>
                        <option value="ORG_ADMIN_REQUEST_REJECTED">Org Admin Rejected</option>
                        <option value="ORG_ADMIN_INVITATION_CREATED">Org Admin Invited</option>
                        <option value="ORG_ADMIN_INVITATION_ACCEPTED">Org Admin Activated</option>
                    </select>
                    <button type="submit" className="psa-btn psa-btn-secondary">Filter</button>
                </form>

                {loading ? <LoadingSkeleton rows={5} /> : logs.length === 0 ? (
                    <EmptyState title="No audit events" description="No audit log entries match your filters." />
                ) : (
                    <>
                        <div className="psa-table-wrap">
                            <table className="psa-table">
                                <thead>
                                    <tr>
                                        <th>Action</th>
                                        <th>Performed By</th>
                                        <th>Resource</th>
                                        <th>Date &amp; Time</th>
                                        <th>Status</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {logs.map((log) => (
                                        <tr key={log.id}>
                                            <td><strong>{log.action}</strong></td>
                                            <td>{log.actorName || log.actorEmail || 'System'}</td>
                                            <td>{log.resourceType}</td>
                                            <td>{new Date(log.createdAt).toLocaleString()}</td>
                                            <td><StatusBadge status={log.result || 'SUCCESS'} /></td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                        <Pagination total={total} limit={limit} offset={offset} onPageChange={(o) => loadLogs(o)} />
                    </>
                )}
            </section>
        </>
    )
}
