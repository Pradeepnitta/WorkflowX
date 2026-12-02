import { useCallback, useEffect, useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import {
    createSystemAdminOrganization,
    getSystemAdminOrganizationDetails,
    getSystemAdminOrganizations,
    inviteOrganizationAdmin,
    resendOrganizationAdminInvitation,
    revokeOrganizationAdminInvitation,
    updateSystemAdminOrganization,
} from '../../services/systemAdminService.js'
import {
    ConfirmationModal,
    EmptyState,
    LoadingSkeleton,
    PageHeader,
    Pagination,
    StatusBadge,
} from '../../components/platform/PlatformUIComponents.jsx'
import { Icon } from '../../components/platform/PlatformIcons.jsx'

export default function PlatformOrganizationsPage({ mode = 'list' }) {
    const { organizationId } = useParams()
    const [searchParams] = useSearchParams()
    const navigate = useNavigate()

    const [organizations, setOrganizations] = useState([])
    const [total, setTotal] = useState(0)
    const [offset, setOffset] = useState(0)
    const urlSearch = searchParams.get('search') || ''
    const [prevUrlSearch, setPrevUrlSearch] = useState(urlSearch)
    const [search, setSearch] = useState(urlSearch)
    if (prevUrlSearch !== urlSearch) {
        setPrevUrlSearch(urlSearch)
        setSearch(urlSearch)
    }
    const [statusFilter, setStatusFilter] = useState('')
    const [sort, setSort] = useState('NEWEST')
    const [loading, setLoading] = useState(true)
    const [error, setError] = useState('')
    const [success, setSuccess] = useState('')

    // Create / Edit state
    const [createForm, setCreateForm] = useState({
        name: '',
        slug: '',
        email: '',
        description: '',
        initialAdminName: '',
        initialAdminEmail: '',
        status: 'ACTIVE',
    })
    const [submitting, setSubmitting] = useState(false)

    // Details state
    const [details, setDetails] = useState(null)
    const [detailsTab, setDetailsTab] = useState('overview')
    const [editForm, setEditForm] = useState({ name: '', slug: '', email: '', description: '', status: 'ACTIVE' })
    const [inviteForm, setInviteForm] = useState({ name: '', email: '' })
    const [confirmOrg, setConfirmOrg] = useState(null)
    const [openMenuOrgId, setOpenMenuOrgId] = useState('')

    const limit = 20

    const loadList = useCallback(async (nextOffset = 0) => {
        setLoading(true)
        setError('')
        try {
            const res = await getSystemAdminOrganizations({
                search: search.trim(),
                status: statusFilter,
                sort,
                limit,
                offset: nextOffset,
            })
            setOrganizations(res?.organizations || [])
            setTotal(Number(res?.total || res?.organizations?.length || 0))
            setOffset(nextOffset)
        } catch (err) {
            setError(err?.message || 'Unable to load organizations.')
        } finally {
            setLoading(false)
        }
    }, [search, sort, statusFilter])

    const loadDetails = useCallback(async (id) => {
        if (!id) return
        setLoading(true)
        setError('')
        try {
            const res = await getSystemAdminOrganizationDetails(id)
            setDetails(res)
            setEditForm({
                name: res.organization?.name || '',
                slug: res.organization?.slug || '',
                email: res.organization?.email || '',
                description: res.organization?.description || '',
                status: res.organization?.status || 'ACTIVE',
            })
        } catch (err) {
            setError(err?.message || 'Unable to load organization details.')
        } finally {
            setLoading(false)
        }
    }, [])

    useEffect(() => {
        const timer = window.setTimeout(() => {
            if (mode === 'list') {
                void loadList(0)
            } else if (mode === 'details' || mode === 'edit') {
                void loadDetails(organizationId)
            } else {
                setLoading(false)
            }
        }, 0)
        return () => window.clearTimeout(timer)
    }, [loadDetails, loadList, mode, organizationId])

    async function handleCreate(event) {
        event.preventDefault()
        if (submitting) return
        setSubmitting(true)
        setError('')
        setSuccess('')
        try {
            const res = await createSystemAdminOrganization(createForm)
            const createdId = res?.organization?.id
            if (createdId) {
                navigate(`/platform/organizations/${createdId}`, { replace: true })
            } else {
                navigate('/platform/organizations', { replace: true })
            }
        } catch (err) {
            setError(err?.message || 'Failed to create organization.')
        } finally {
            setSubmitting(false)
        }
    }

    async function handleSaveEdit(event) {
        event.preventDefault()
        if (!organizationId || submitting) return
        setSubmitting(true)
        setError('')
        setSuccess('')
        try {
            await updateSystemAdminOrganization(organizationId, editForm)
            setSuccess('Organization updated successfully.')
            if (mode === 'edit') {
                navigate(`/platform/organizations/${organizationId}`)
            } else {
                await loadDetails(organizationId)
            }
        } catch (err) {
            setError(err?.message || 'Failed to update organization.')
        } finally {
            setSubmitting(false)
        }
    }

    async function handleConfirmStatusToggle() {
        if (!confirmOrg) return
        setSubmitting(true)
        setError('')
        try {
            const nextStatus = confirmOrg.status === 'SUSPENDED' ? 'ACTIVE' : 'SUSPENDED'
            await updateSystemAdminOrganization(confirmOrg.id, { status: nextStatus })
            setSuccess(`Organization "${confirmOrg.name}" is now ${nextStatus}.`)
            setConfirmOrg(null)
            await loadList(offset)
        } catch (err) {
            setError(err?.message || 'Failed to update organization status.')
        } finally {
            setSubmitting(false)
        }
    }

    async function handleInviteAdmin(event) {
        event.preventDefault()
        if (!organizationId || submitting) return
        setSubmitting(true)
        setError('')
        setSuccess('')
        try {
            const res = await inviteOrganizationAdmin(organizationId, inviteForm)
            setInviteForm({ name: '', email: '' })
            await loadDetails(organizationId)
            setSuccess(
                res?.invitation?.deliveryStatus === 'FAILED'
                    ? `Invitation created for ${res.invitation.email}, but email delivery failed.`
                    : `Invitation sent to ${res?.invitation?.email}.`
            )
        } catch (err) {
            setError(err?.message || 'Failed to invite Organization Admin.')
        } finally {
            setSubmitting(false)
        }
    }

    async function handleResendInvite(invitationId) {
        setError('')
        setSuccess('')
        try {
            const res = await resendOrganizationAdminInvitation(invitationId)
            await loadDetails(organizationId)
            setSuccess(`Resent invitation to ${res?.invitation?.email || 'Organization Admin'}.`)
        } catch (err) {
            setError(err?.message || 'Failed to resend invitation.')
        }
    }

    async function handleRevokeInvite(invitationId) {
        setError('')
        setSuccess('')
        try {
            await revokeOrganizationAdminInvitation(invitationId)
            await loadDetails(organizationId)
            setSuccess('Invitation revoked.')
        } catch (err) {
            setError(err?.message || 'Failed to revoke invitation.')
        }
    }

    if (mode === 'create') {
        return (
            <>
                <PageHeader
                    title="Create New Organization"
                    subtitle="Add a new organization to the WorkflowX platform."
                    actions={<Link to="/platform/organizations" className="psa-btn psa-btn-secondary">Back to Organizations</Link>}
                />
                {error && <div className="psa-alert error">{error}</div>}
                <form className="psa-card" onSubmit={handleCreate} style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
                        <strong style={{ fontSize: 13, letterSpacing: '0.04em', color: 'var(--psa-muted)' }}>ORGANIZATION INFORMATION</strong>
                        <svg width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="#6255e7" strokeWidth="1.6" aria-hidden="true">
                            <path d="M3 21h18" /><path d="M5 21V7l8-4v18" /><path d="M19 21V11l-6-4" />
                        </svg>
                    </div>
                    <div className="psa-form-grid">
                        <label className="psa-field">
                            Organization Name *
                            <input
                                className="psa-input"
                                required
                                value={createForm.name}
                                onChange={(e) => setCreateForm((f) => ({ ...f, name: e.target.value }))}
                                placeholder="Acme Engineering"
                            />
                        </label>
                        <label className="psa-field">
                            Organization Identifier *
                            <input
                                className="psa-input"
                                required
                                value={createForm.slug}
                                onChange={(e) => setCreateForm((f) => ({ ...f, slug: e.target.value.toLowerCase() }))}
                                placeholder="acme-engineering"
                            />
                        </label>
                        <label className="psa-field">
                            Organization Email
                            <input
                                className="psa-input"
                                type="email"
                                value={createForm.email}
                                onChange={(e) => setCreateForm((f) => ({ ...f, email: e.target.value }))}
                                placeholder="contact@acme.com"
                            />
                        </label>
                        <label className="psa-field">
                            Status
                            <select
                                className="psa-select"
                                value={createForm.status}
                                onChange={(e) => setCreateForm((f) => ({ ...f, status: e.target.value }))}
                            >
                                <option value="ACTIVE">ACTIVE</option>
                                <option value="PENDING">PENDING</option>
                            </select>
                        </label>
                    </div>
                    <label className="psa-field">
                        Description
                        <textarea
                            className="psa-textarea"
                            value={createForm.description}
                            onChange={(e) => setCreateForm((f) => ({ ...f, description: e.target.value }))}
                            placeholder="Organization overview and scope..."
                        />
                    </label>

                    <div style={{ borderTop: '1px solid var(--psa-border)', paddingTop: 14 }}>
                        <strong style={{ fontSize: 13, letterSpacing: '0.04em', color: 'var(--psa-muted)' }}>INITIAL ORGANIZATION ADMIN</strong>
                    </div>
                    <div className="psa-form-grid">
                        <label className="psa-field">
                            Admin Name
                            <input
                                className="psa-input"
                                value={createForm.initialAdminName}
                                onChange={(e) => setCreateForm((f) => ({ ...f, initialAdminName: e.target.value }))}
                                placeholder="Alice Admin"
                            />
                        </label>
                        <label className="psa-field">
                            Admin Email
                            <input
                                className="psa-input"
                                type="email"
                                value={createForm.initialAdminEmail}
                                onChange={(e) => setCreateForm((f) => ({ ...f, initialAdminEmail: e.target.value }))}
                                placeholder="alice@acme.com"
                            />
                        </label>
                    </div>

                    <div className="psa-actions-row" style={{ justifyContent: 'flex-end' }}>
                        <Link to="/platform/organizations" className="psa-btn psa-btn-secondary">Cancel</Link>
                        <button type="submit" className="psa-btn psa-btn-primary" disabled={submitting}>
                            {submitting ? 'Creating...' : 'Create Organization'}
                        </button>
                    </div>
                </form>
            </>
        )
    }

    if (mode === 'edit') {
        return (
            <>
                <PageHeader
                    title={`Edit Organization${details?.organization?.name ? `: ${details.organization.name}` : ''}`}
                    subtitle="Modify authorized platform-level organization settings."
                    actions={<Link to={`/platform/organizations/${organizationId}`} className="psa-btn psa-btn-secondary">Cancel</Link>}
                />
                {error && <div className="psa-alert error">{error}</div>}
                {loading ? <LoadingSkeleton rows={4} /> : (
                    <form className="psa-card" onSubmit={handleSaveEdit} style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
                        <div className="psa-form-grid">
                            <label className="psa-field">
                                Organization Name *
                                <input className="psa-input" required value={editForm.name} onChange={(e) => setEditForm((f) => ({ ...f, name: e.target.value }))} />
                            </label>
                            <label className="psa-field">
                                Identifier (Slug)
                                <input className="psa-input" value={editForm.slug} onChange={(e) => setEditForm((f) => ({ ...f, slug: e.target.value.toLowerCase() }))} />
                            </label>
                            <label className="psa-field">
                                Contact Email
                                <input className="psa-input" type="email" value={editForm.email} onChange={(e) => setEditForm((f) => ({ ...f, email: e.target.value }))} />
                            </label>
                            <label className="psa-field">
                                Status
                                <select className="psa-select" value={editForm.status} onChange={(e) => setEditForm((f) => ({ ...f, status: e.target.value }))}>
                                    <option value="ACTIVE">ACTIVE</option>
                                    <option value="SUSPENDED">SUSPENDED</option>
                                    <option value="PENDING">PENDING</option>
                                </select>
                            </label>
                        </div>
                        <label className="psa-field">
                            Description
                            <textarea className="psa-textarea" value={editForm.description} onChange={(e) => setEditForm((f) => ({ ...f, description: e.target.value }))} />
                        </label>
                        <div className="psa-actions-row" style={{ justifyContent: 'flex-end' }}>
                            <button type="submit" className="psa-btn psa-btn-primary" disabled={submitting}>
                                {submitting ? 'Saving...' : 'Save Changes'}
                            </button>
                        </div>
                    </form>
                )}
            </>
        )
    }

    if (mode === 'details') {
        const org = details?.organization
        return (
            <>
                <PageHeader
                    title={org?.name || 'Organization Details'}
                    subtitle={`${org?.slug || organizationId} · Created ${org?.createdAt ? new Date(org.createdAt).toLocaleDateString() : '—'}`}
                    actions={
                        <>
                            <Link to={`/platform/organizations/${organizationId}/edit`} className="psa-btn psa-btn-secondary">Edit Organization</Link>
                            <Link to="/platform/organizations" className="psa-btn psa-btn-secondary">Back</Link>
                        </>
                    }
                />
                {error && <div className="psa-alert error">{error}</div>}
                {success && <div className="psa-alert success">{success}</div>}
                {loading || !details ? <LoadingSkeleton rows={5} /> : (
                    <section className="psa-card">
                        <div className="psa-tabs">
                            {[
                                ['overview', 'Overview'],
                                ['admins', `Org Admins (${details.admins?.length || 0})`],
                                ['managers', `Managers (${details.managers?.length || 0})`],
                                ['developers', `Developers (${details.developers?.length || 0})`],
                                ['teams', `Teams (${details.teams?.length || 0})`],
                                ['projects', `Projects (${details.projects?.length || 0})`],
                                ['tasks', `Tasks (${details.tasks?.length || 0})`],
                                ['activity', `Activity (${details.auditLogs?.length || 0})`],
                                ['settings', 'Settings'],
                            ].map(([key, label]) => (
                                <button key={key} type="button" className={`psa-tab ${detailsTab === key ? 'is-active' : ''}`} onClick={() => setDetailsTab(key)}>
                                    {label}
                                </button>
                            ))}
                        </div>

                        {detailsTab === 'overview' && (
                            <div className="psa-stats-grid">
                                <div className="psa-stat-card"><span className="psa-stat-label">Status</span><StatusBadge status={org.status || 'ACTIVE'} /></div>
                                <div className="psa-stat-card"><span className="psa-stat-label">Total Members</span><div className="psa-stat-value">{details.members?.length || 0}</div></div>
                                <div className="psa-stat-card"><span className="psa-stat-label">Teams</span><div className="psa-stat-value">{details.teams?.length || 0}</div></div>
                                <div className="psa-stat-card"><span className="psa-stat-label">Projects / Tasks</span><div className="psa-stat-value">{details.projects?.length || 0} / {details.tasks?.length || 0}</div></div>
                            </div>
                        )}

                        {['admins', 'managers', 'developers'].includes(detailsTab) && (
                            <>
                                <div className="psa-table-wrap">
                                    <table className="psa-table">
                                        <thead><tr><th>Name</th><th>Email</th><th>Role</th><th>Status</th></tr></thead>
                                        <tbody>
                                            {(details[detailsTab] || []).map((m) => (
                                                <tr key={m.id}>
                                                    <td>{m.name}</td>
                                                    <td>{m.email}</td>
                                                    <td>{m.role}</td>
                                                    <td><StatusBadge status={m.accountStatus || 'ACTIVE'} /></td>
                                                </tr>
                                            ))}
                                        </tbody>
                                    </table>
                                </div>

                                {detailsTab === 'admins' && (
                                    <div style={{ marginTop: 20, paddingTop: 16, borderTop: '1px solid var(--psa-border)' }}>
                                        <strong style={{ display: 'block', marginBottom: 10 }}>Invite Additional Organization Admin</strong>
                                        <form onSubmit={handleInviteAdmin} className="psa-filter-bar">
                                            <input className="psa-input" placeholder="Admin name" value={inviteForm.name} onChange={(e) => setInviteForm((f) => ({ ...f, name: e.target.value }))} />
                                            <input className="psa-input" type="email" required placeholder="admin@company.com" value={inviteForm.email} onChange={(e) => setInviteForm((f) => ({ ...f, email: e.target.value }))} />
                                            <button type="submit" className="psa-btn psa-btn-primary" disabled={submitting}>Invite Admin</button>
                                        </form>
                                        <div className="psa-table-wrap">
                                            <table className="psa-table">
                                                <thead><tr><th>Email</th><th>Status</th><th>Expires</th><th>Actions</th></tr></thead>
                                                <tbody>
                                                    {(details.invitations || []).map((inv) => (
                                                        <tr key={inv.id}>
                                                            <td>{inv.email}</td>
                                                            <td><StatusBadge status={inv.status} /></td>
                                                            <td>{new Date(inv.expiresAt).toLocaleString()}</td>
                                                            <td>
                                                                {inv.status !== 'ACCEPTED' && (
                                                                    <div className="psa-actions-row">
                                                                        <button type="button" className="psa-btn psa-btn-secondary" onClick={() => handleResendInvite(inv.id)}>Resend</button>
                                                                        {inv.status !== 'REVOKED' && (
                                                                            <button type="button" className="psa-btn psa-btn-secondary" onClick={() => handleRevokeInvite(inv.id)}>Revoke</button>
                                                                        )}
                                                                    </div>
                                                                )}
                                                            </td>
                                                        </tr>
                                                    ))}
                                                </tbody>
                                            </table>
                                        </div>
                                    </div>
                                )}
                            </>
                        )}

                        {detailsTab === 'teams' && (
                            <table className="psa-table">
                                <thead><tr><th>Team</th><th>Members</th><th>Created</th></tr></thead>
                                <tbody>{(details.teams || []).map((t) => <tr key={t.id}><td>{t.name}</td><td>{t.memberCount}</td><td>{new Date(t.createdAt).toLocaleDateString()}</td></tr>)}</tbody>
                            </table>
                        )}

                        {detailsTab === 'projects' && (
                            <table className="psa-table">
                                <thead><tr><th>Project</th><th>Status</th><th>Priority</th><th>Tasks</th></tr></thead>
                                <tbody>{(details.projects || []).map((p) => <tr key={p.id}><td>{p.name}</td><td><StatusBadge status={p.status} /></td><td>{p.priority}</td><td>{p.completedTasks}/{p.taskCount}</td></tr>)}</tbody>
                            </table>
                        )}

                        {detailsTab === 'tasks' && (
                            <table className="psa-table">
                                <thead><tr><th>Task</th><th>Status</th><th>Priority</th></tr></thead>
                                <tbody>{(details.tasks || []).map((t) => <tr key={t.id}><td>{t.title}</td><td><StatusBadge status={t.status} /></td><td>{t.priority}</td></tr>)}</tbody>
                            </table>
                        )}

                        {detailsTab === 'activity' && (
                            <table className="psa-table">
                                <thead><tr><th>Action</th><th>Result</th><th>Time</th></tr></thead>
                                <tbody>{(details.auditLogs || []).map((l) => <tr key={l.id}><td>{l.action}</td><td><StatusBadge status={l.result} /></td><td>{new Date(l.createdAt).toLocaleString()}</td></tr>)}</tbody>
                            </table>
                        )}

                        {detailsTab === 'settings' && (
                            <form onSubmit={handleSaveEdit} style={{ display: 'flex', flexDirection: 'column', gap: 14, maxWidth: 640 }}>
                                <label className="psa-field">Name<input className="psa-input" value={editForm.name} onChange={(e) => setEditForm((f) => ({ ...f, name: e.target.value }))} /></label>
                                <label className="psa-field">Email<input className="psa-input" value={editForm.email} onChange={(e) => setEditForm((f) => ({ ...f, email: e.target.value }))} /></label>
                                <label className="psa-field">Status
                                    <select className="psa-select" value={editForm.status} onChange={(e) => setEditForm((f) => ({ ...f, status: e.target.value }))}>
                                        <option value="ACTIVE">ACTIVE</option>
                                        <option value="SUSPENDED">SUSPENDED</option>
                                        <option value="PENDING">PENDING</option>
                                    </select>
                                </label>
                                <button type="submit" className="psa-btn psa-btn-primary" disabled={submitting}>Save Organization Settings</button>
                            </form>
                        )}
                    </section>
                )}
            </>
        )
    }

    return (
        <>
            <PageHeader
                title="Organizations"
                subtitle="Manage all organizations across the WorkflowX platform."
                actions={<Link to="/platform/organizations/create" className="psa-btn psa-btn-primary">+ Create Organization</Link>}
            />
            {error && <div className="psa-alert error">{error}</div>}
            {success && <div className="psa-alert success">{success}</div>}

            <section className="psa-card">
                <form className="psa-filter-bar" onSubmit={(e) => { e.preventDefault(); loadList(0) }}>
                    <input className="psa-input" type="search" placeholder="Search organizations..." value={search} onChange={(e) => setSearch(e.target.value)} style={{ flex: 1, minWidth: 200 }} />
                    <select className="psa-select" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
                        <option value="">All Statuses</option>
                        <option value="ACTIVE">Active</option>
                        <option value="PENDING">Pending</option>
                        <option value="SUSPENDED">Suspended</option>
                        <option value="INACTIVE">Inactive</option>
                    </select>
                    <select className="psa-select" value={sort} onChange={(e) => setSort(e.target.value)}>
                        <option value="NEWEST">Newest First</option>
                        <option value="OLDEST">Oldest First</option>
                        <option value="NAME_ASC">Name A–Z</option>
                    </select>
                    <button type="submit" className="psa-btn psa-btn-secondary">Apply</button>
                </form>

                {loading ? <LoadingSkeleton rows={5} /> : organizations.length === 0 ? (
                    <EmptyState title="No organizations found" description="Create a new organization or adjust your filters." />
                ) : (
                    <>
                        <div className="psa-table-wrap">
                            <table className="psa-table">
                                <thead>
                                    <tr>
                                        <th>Organization</th>
                                        <th>Identifier</th>
                                        <th>Status</th>
                                        <th>Admin</th>
                                        <th>Members</th>
                                        <th>Created</th>
                                        <th>Actions</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {organizations.map((org) => (
                                        <tr key={org.id}>
                                            <td><strong>{org.name}</strong></td>
                                            <td><code>{org.slug || org.id.slice(0, 8)}</code></td>
                                            <td><StatusBadge status={org.status || 'ACTIVE'} /></td>
                                            <td>
                                                {org.latestInvitation ? (
                                                    <div style={{ fontSize: 12 }}>
                                                        <div>{org.latestInvitation.email}</div>
                                                        <StatusBadge status={org.latestInvitation.status} />
                                                    </div>
                                                ) : `${org.adminCount || 0} Admin(s)`}
                                            </td>
                                            <td>{org.memberCount}</td>
                                            <td>{new Date(org.createdAt).toLocaleDateString()}</td>
                                            <td>
                                                <div className="psa-action-menu-wrap">
                                                    <button
                                                        type="button"
                                                        className="psa-icon-btn"
                                                        aria-label={`Actions for ${org.name}`}
                                                        onClick={() => setOpenMenuOrgId((curr) => (curr === org.id ? '' : org.id))}
                                                    >
                                                        <Icon name="more" size={16} />
                                                    </button>
                                                    {openMenuOrgId === org.id && (
                                                        <div className="psa-dropdown" role="menu">
                                                            <Link to={`/platform/organizations/${org.id}`} onClick={() => setOpenMenuOrgId('')}>View Details</Link>
                                                            <Link to={`/platform/organizations/${org.id}/edit`} onClick={() => setOpenMenuOrgId('')}>Edit</Link>
                                                            <button
                                                                type="button"
                                                                onClick={() => {
                                                                    setOpenMenuOrgId('')
                                                                    setConfirmOrg(org)
                                                                }}
                                                            >
                                                                {org.status === 'SUSPENDED' ? 'Activate' : 'Suspend'}
                                                            </button>
                                                        </div>
                                                    )}
                                                </div>
                                            </td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                        <Pagination total={total} limit={limit} offset={offset} onPageChange={(o) => loadList(o)} />
                    </>
                )}
            </section>

            <ConfirmationModal
                open={Boolean(confirmOrg)}
                title={confirmOrg?.status === 'SUSPENDED' ? 'Activate Organization' : 'Suspend Organization'}
                message={`Are you sure you want to ${confirmOrg?.status === 'SUSPENDED' ? 'restore active access for' : 'suspend'} "${confirmOrg?.name}"?`}
                confirmLabel={confirmOrg?.status === 'SUSPENDED' ? 'Activate' : 'Suspend'}
                danger={confirmOrg?.status !== 'SUSPENDED'}
                busy={submitting}
                onConfirm={handleConfirmStatusToggle}
                onCancel={() => setConfirmOrg(null)}
            />
        </>
    )
}
