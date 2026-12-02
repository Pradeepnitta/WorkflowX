import { useCallback, useEffect, useState } from 'react'
import { Link, useOutletContext, useParams } from 'react-router-dom'
import {
    approveOrgAdminRequest,
    getOrgAdminRequestById,
    getOrgAdminRequests,
    getSystemAdminOrganizations,
    rejectOrgAdminRequest,
    requestMoreInfoOrgAdminRequest,
} from '../../services/systemAdminService.js'
import {
    EmptyState,
    LoadingSkeleton,
    PageHeader,
    StatusBadge,
} from '../../components/platform/PlatformUIComponents.jsx'
import { getUserInitials } from '../../constants/avatarOptions.js'

const STATUS_TABS = [
    { key: '', label: 'All' },
    { key: 'PENDING', label: 'Pending' },
    { key: 'APPROVED', label: 'Approved' },
    { key: 'REJECTED', label: 'Rejected' },
    { key: 'ACTIVATED', label: 'Activated' },
]

export default function PlatformAdminRequestsPage() {
    const { requestId } = useParams()
    const { refreshShellCounts } = useOutletContext() || {}

    const [requests, setRequests] = useState([])
    const [organizations, setOrganizations] = useState([])
    const [statusFilter, setStatusFilter] = useState('PENDING')
    const [search, setSearch] = useState('')
    const [loading, setLoading] = useState(true)
    const [error, setError] = useState('')
    const [success, setSuccess] = useState('')

    const [activeRequest, setActiveRequest] = useState(null)
    const [actionMode, setActionMode] = useState('details')
    const [approveOrgId, setApproveOrgId] = useState('')
    const [rejectReason, setRejectReason] = useState('')
    const [infoNote, setInfoNote] = useState('')
    const [busy, setBusy] = useState(false)

    const loadData = useCallback(async () => {
        setLoading(true)
        setError('')
        try {
            const [reqRes, orgRes] = await Promise.all([
                getOrgAdminRequests({ status: requestId ? '' : statusFilter, search: search.trim(), limit: 50 }),
                getSystemAdminOrganizations({ limit: 100 }),
            ])
            const items = reqRes?.items || []
            setRequests(items)
            setOrganizations(orgRes?.organizations || [])
            if (requestId) {
                let match = items.find((item) => item.id === requestId) || null
                if (!match) {
                    const detailRes = await getOrgAdminRequestById(requestId).catch(() => null)
                    match = detailRes?.request || detailRes || null
                }
                setActiveRequest(match)
                if (match) setApproveOrgId(match.organizationId || '')
            } else {
                setActiveRequest(null)
            }
        } catch (err) {
            setError(err?.message || 'Unable to load Organization Admin requests.')
        } finally {
            setLoading(false)
        }
    }, [requestId, search, statusFilter])

    useEffect(() => {
        const timer = window.setTimeout(() => { void loadData() }, 0)
        return () => window.clearTimeout(timer)
    }, [loadData])

    async function handleApprove(event) {
        event.preventDefault()
        if (!activeRequest || busy) return
        setBusy(true)
        setError('')
        setSuccess('')
        try {
            const res = await approveOrgAdminRequest(activeRequest.id, { organizationId: approveOrgId })
            setSuccess(
                res?.invitation?.deliveryStatus === 'FAILED'
                    ? `Approved ${activeRequest.email}, but activation email failed (${res.invitation.deliveryError || 'SMTP error'}).`
                    : `Approved ${activeRequest.email} and sent activation email.`
            )
            setActiveRequest(null)
            await loadData()
            if (refreshShellCounts) await refreshShellCounts()
        } catch (err) {
            setError(err?.message || 'Approval failed.')
        } finally {
            setBusy(false)
        }
    }

    async function handleReject(event) {
        event.preventDefault()
        if (!activeRequest || busy) return
        setBusy(true)
        setError('')
        setSuccess('')
        try {
            await rejectOrgAdminRequest(activeRequest.id, { reason: rejectReason })
            setSuccess(`Rejected request for ${activeRequest.email}.`)
            setActiveRequest(null)
            await loadData()
            if (refreshShellCounts) await refreshShellCounts()
        } catch (err) {
            setError(err?.message || 'Rejection failed.')
        } finally {
            setBusy(false)
        }
    }

    async function handleRequestInfo(event) {
        event.preventDefault()
        if (!activeRequest || busy) return
        setBusy(true)
        setError('')
        setSuccess('')
        try {
            await requestMoreInfoOrgAdminRequest(activeRequest.id, { note: infoNote })
            setSuccess(`Sent information request to ${activeRequest.email}.`)
            setActiveRequest(null)
            await loadData()
        } catch (err) {
            setError(err?.message || 'Failed to send information request.')
        } finally {
            setBusy(false)
        }
    }

    return (
        <>
            <PageHeader
                title="Organization Admin Approval Requests"
                subtitle="Verify uninvited Organization Admin applications, associate active organizations, and dispatch single-use activation links."
                actions={requestId ? <Link to="/platform/admin-requests" className="psa-btn psa-btn-secondary">Back to All Requests</Link> : null}
            />

            {error && <div className="psa-alert error">{error}</div>}
            {success && <div className="psa-alert success">{success}</div>}

            {!requestId && (
                <section className="psa-card">
                    <div className="psa-tabs">
                        {STATUS_TABS.map((tab) => (
                            <button
                                key={tab.key}
                                type="button"
                                className={`psa-tab ${statusFilter === tab.key ? 'is-active' : ''}`}
                                onClick={() => setStatusFilter(tab.key)}
                            >
                                {tab.label}
                            </button>
                        ))}
                    </div>

                    <form className="psa-filter-bar" onSubmit={(e) => { e.preventDefault(); loadData() }}>
                        <input
                            className="psa-input"
                            type="search"
                            placeholder="Search applicant name, email, or organization..."
                            value={search}
                            onChange={(e) => setSearch(e.target.value)}
                            style={{ flex: 1, minWidth: 220 }}
                        />
                        <button type="submit" className="psa-btn psa-btn-secondary">Search</button>
                    </form>

                    {loading ? <LoadingSkeleton rows={5} /> : requests.length === 0 ? (
                        <EmptyState title="No matching requests" description="Try switching status tabs or clearing your search." />
                    ) : (
                        <div className="psa-table-wrap">
                            <table className="psa-table">
                                <thead>
                                    <tr>
                                        <th>Applicant</th>
                                        <th>Email</th>
                                        <th>Organization</th>
                                        <th>Submitted</th>
                                        <th>Verification</th>
                                        <th>Status</th>
                                        <th>Actions</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {requests.map((req) => (
                                        <tr key={req.id}>
                                            <td>
                                                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                                                    <span className="psa-avatar-initials">{getUserInitials(req.applicantName || req.email)}</span>
                                                    <strong>{req.applicantName}</strong>
                                                </div>
                                            </td>
                                            <td>{req.email}</td>
                                            <td>{req.resolvedOrganizationName || req.organizationName}</td>
                                            <td>{new Date(req.createdAt).toLocaleDateString()}</td>
                                            <td><StatusBadge status={req.emailVerified ? 'VERIFIED' : 'UNVERIFIED'} /></td>
                                            <td><StatusBadge status={req.status} /></td>
                                            <td>
                                                <div className="psa-actions-row">
                                                    <button
                                                        type="button"
                                                        className="psa-btn psa-btn-secondary"
                                                        onClick={() => {
                                                            setActiveRequest(req)
                                                            setActionMode('details')
                                                            setApproveOrgId(req.organizationId || '')
                                                        }}
                                                    >
                                                        View
                                                    </button>
                                                    {req.status === 'PENDING' && (
                                                        <>
                                                            <button
                                                                type="button"
                                                                className="psa-btn psa-btn-primary"
                                                                onClick={() => {
                                                                    setActiveRequest(req)
                                                                    setActionMode('approve')
                                                                    setApproveOrgId(req.organizationId || '')
                                                                }}
                                                            >
                                                                Approve
                                                            </button>
                                                            <button
                                                                type="button"
                                                                className="psa-btn psa-btn-danger"
                                                                onClick={() => {
                                                                    setActiveRequest(req)
                                                                    setActionMode('reject')
                                                                    setRejectReason('')
                                                                }}
                                                            >
                                                                Reject
                                                            </button>
                                                        </>
                                                    )}
                                                </div>
                                            </td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                    )}
                </section>
            )}

            {activeRequest && (
                <section className="psa-card">
                    <div className="psa-page-header" style={{ marginBottom: 14 }}>
                        <div>
                            <strong style={{ fontSize: 16 }}>{activeRequest.applicantName}</strong>
                            <p>{activeRequest.email} · Requested Organization: {activeRequest.organizationName}</p>
                        </div>
                        <div className="psa-actions-row">
                            <StatusBadge status={activeRequest.status} />
                            {!requestId && (
                                <button type="button" className="psa-btn psa-btn-secondary" onClick={() => setActiveRequest(null)}>Close</button>
                            )}
                        </div>
                    </div>

                    <p style={{ background: 'var(--psa-bg)', padding: 14, borderRadius: 10, fontSize: 13.5, margin: '0 0 14px' }}>
                        <strong>Reason:</strong> {activeRequest.reason}
                        {activeRequest.organizationDetails && <><br /><strong>Organization Details:</strong> {activeRequest.organizationDetails}</>}
                        {activeRequest.rejectionReason && <><br /><strong style={{ color: 'var(--psa-danger)' }}>Rejection Reason:</strong> {activeRequest.rejectionReason}</>}
                        {activeRequest.infoRequestNote && <><br /><strong>Info Request Note:</strong> {activeRequest.infoRequestNote}</>}
                    </p>

                    {activeRequest.status === 'PENDING' && (
                        <>
                            <div className="psa-tabs">
                                <button type="button" className={`psa-tab ${actionMode === 'approve' ? 'is-active' : ''}`} onClick={() => setActionMode('approve')}>Approve Request</button>
                                <button type="button" className={`psa-tab ${actionMode === 'reject' ? 'is-active' : ''}`} onClick={() => setActionMode('reject')}>Reject Request</button>
                                <button type="button" className={`psa-tab ${actionMode === 'info' ? 'is-active' : ''}`} onClick={() => setActionMode('info')}>Request More Information</button>
                            </div>

                            {actionMode === 'approve' && (
                                <form onSubmit={handleApprove} className="psa-filter-bar">
                                    <select className="psa-select" required value={approveOrgId} onChange={(e) => setApproveOrgId(e.target.value)} style={{ flex: 1, minWidth: 260 }}>
                                        <option value="">Select active organization...</option>
                                        {organizations.filter((o) => (o.status || 'ACTIVE') === 'ACTIVE').map((org) => (
                                            <option key={org.id} value={org.id}>{org.name} ({org.slug || org.id.slice(0, 8)})</option>
                                        ))}
                                    </select>
                                    <button type="submit" className="psa-btn psa-btn-primary" disabled={busy}>
                                        {busy ? 'Approving...' : 'Approve & Send Activation Link'}
                                    </button>
                                </form>
                            )}

                            {actionMode === 'reject' && (
                                <form onSubmit={handleReject} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                                    <textarea className="psa-textarea" required minLength={5} value={rejectReason} onChange={(e) => setRejectReason(e.target.value)} placeholder="Provide rejection reason..." />
                                    <div><button type="submit" className="psa-btn psa-btn-danger" disabled={busy}>{busy ? 'Rejecting...' : 'Confirm Rejection'}</button></div>
                                </form>
                            )}

                            {actionMode === 'info' && (
                                <form onSubmit={handleRequestInfo} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                                    <textarea className="psa-textarea" required minLength={5} value={infoNote} onChange={(e) => setInfoNote(e.target.value)} placeholder="Ask applicant for additional verification..." />
                                    <div><button type="submit" className="psa-btn psa-btn-primary" disabled={busy}>{busy ? 'Sending...' : 'Send Information Request'}</button></div>
                                </form>
                            )}
                        </>
                    )}
                </section>
            )}
        </>
    )
}
