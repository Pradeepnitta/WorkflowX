import { useCallback, useEffect, useState } from 'react'
import {
    createSystemAdminOrganization,
    createSystemAdminUser,
    getPlatformSettings,
    getSystemAdminAuditLogs,
    getSystemAdminOrganizationDetails,
    getSystemAdminOrganizations,
    getSystemAdminOverview,
    getSystemAdminUsers,
    inviteOrganizationAdmin,
    resendOrganizationAdminInvitation,
    revokeOrganizationAdminInvitation,
    updatePlatformSettings,
    updateSystemAdminOrganization,
    updateSystemAdminUser,
} from '../services/systemAdminService.js'
import { getUserInitials } from '../constants/avatarOptions.js'
import './SystemAdminPage.css'

const pageSize = 25
const overviewCards = [
    ['totalOrganizations', 'Organizations'],
    ['activeOrganizations', 'Active Orgs'],
    ['suspendedOrganizations', 'Suspended Orgs'],
    ['totalUsers', 'Total Users'],
    ['totalOrgAdmins', 'Org Admins'],
    ['totalManagers', 'Managers'],
    ['totalDevelopers', 'Developers'],
    ['totalProjects', 'Projects'],
    ['activeProjects', 'Active Projects'],
    ['completedProjects', 'Completed Projects'],
    ['totalTeams', 'Teams'],
    ['totalTasks', 'Tasks'],
]

function formatDate(value) {
    if (!value) return 'Never'
    const date = new Date(value)
    return Number.isNaN(date.getTime()) ? 'Unknown' : date.toLocaleString()
}

function getErrorMessage(error) {
    return error?.message || 'The request could not be completed.'
}

export default function SystemAdminPage({ initialTab = 'dashboard' }) {
    const [activeTab, setActiveTab] = useState(initialTab)
    const [overview, setOverview] = useState(null)

    // Organizations state
    const [organizations, setOrganizations] = useState([])
    const [orgSearch, setOrgSearch] = useState('')
    const [orgStatusFilter, setOrgStatusFilter] = useState('')
    const [orgSort, setOrgSort] = useState('NEWEST')
    const [showCreateOrg, setShowCreateOrg] = useState(false)
    const [orgForm, setOrgForm] = useState({
        name: '',
        slug: '',
        email: '',
        description: '',
        initialAdminName: '',
        initialAdminEmail: '',
    })
    const [creatingOrg, setCreatingOrg] = useState(false)
    const [lastInviteResult, setLastInviteResult] = useState(null)
    const [inviteForm, setInviteForm] = useState({ name: '', email: '' })
    const [invitingAdmin, setInvitingAdmin] = useState(false)
    const [busyInviteId, setBusyInviteId] = useState('')
    const [selectedOrgDetails, setSelectedOrgDetails] = useState(null)
    const [orgDetailsTab, setOrgDetailsTab] = useState('overview')
    const [orgEditForm, setOrgEditForm] = useState({ name: '', slug: '', email: '', description: '', status: 'ACTIVE' })
    const [savingOrgEdit, setSavingOrgEdit] = useState(false)

    // Users state
    const [users, setUsers] = useState([])
    const [totalUsers, setTotalUsers] = useState(0)
    const [offset, setOffset] = useState(0)
    const [search, setSearch] = useState('')
    const [role, setRole] = useState('')
    const [accountStatus, setAccountStatus] = useState('')
    const [usersLoading, setUsersLoading] = useState(false)
    const [busyUserId, setBusyUserId] = useState('')
    const [showCreateUser, setShowCreateUser] = useState(false)
    const [newUserName, setNewUserName] = useState('')
    const [newUserEmail, setNewUserEmail] = useState('')
    const [newUserPassword, setNewUserPassword] = useState('')
    const [newUserSystemRole, setNewUserSystemRole] = useState('USER')
    const [newUserStatus, setNewUserStatus] = useState('ACTIVE')
    const [creatingUser, setCreatingUser] = useState(false)

    // Audit Logs state
    const [auditLogs, setAuditLogs] = useState([])
    const [auditSearch, setAuditSearch] = useState('')
    const [auditAction, setAuditAction] = useState('')
    const [auditOffset, setAuditOffset] = useState(0)
    const [auditTotal, setAuditTotal] = useState(0)

    // Platform Settings state
    const [platformSettings, setPlatformSettings] = useState({
        platformName: 'WorkFlowX',
        defaultOrgStatus: 'ACTIVE',
        allowSelfRegistration: true,
        sessionTimeoutMinutes: 60,
        requireMfaForAdmins: false,
    })
    const [savingSettings, setSavingSettings] = useState(false)

    const [loading, setLoading] = useState(true)
    const [error, setError] = useState('')
    const [success, setSuccess] = useState('')

    const loadOverviewAndAudit = useCallback(async (nextAuditOffset = auditOffset) => {
        const [nextOverview, auditResult] = await Promise.all([
            getSystemAdminOverview(),
            getSystemAdminAuditLogs({
                search: auditSearch.trim(),
                action: auditAction,
                limit: 15,
                offset: nextAuditOffset,
            }),
        ])
        setOverview(nextOverview)
        setAuditLogs(auditResult?.logs || [])
        setAuditTotal(Number(auditResult?.total || 0))
        setAuditOffset(nextAuditOffset)
    }, [auditAction, auditOffset, auditSearch])

    const loadOrganizations = useCallback(async () => {
        const result = await getSystemAdminOrganizations({
            search: orgSearch.trim(),
            status: orgStatusFilter,
            sort: orgSort,
            limit: 50,
            offset: 0,
        })
        setOrganizations(result?.organizations || [])
    }, [orgSearch, orgSort, orgStatusFilter])

    const loadUsers = useCallback(async (nextOffset = 0) => {
        setUsersLoading(true)
        try {
            const result = await getSystemAdminUsers({
                search: search.trim(),
                role,
                accountStatus,
                limit: pageSize,
                offset: nextOffset,
            })
            setUsers(result?.users || [])
            setTotalUsers(Number(result?.total || 0))
            setOffset(nextOffset)
        } finally {
            setUsersLoading(false)
        }
    }, [accountStatus, role, search])

    useEffect(() => {
        let current = true
        Promise.all([
            getSystemAdminOverview(),
            getSystemAdminAuditLogs({ limit: 15, offset: 0 }),
            getSystemAdminUsers({ limit: pageSize, offset: 0 }),
            getSystemAdminOrganizations({ limit: 50, offset: 0 }),
            getPlatformSettings().catch(() => null),
        ])
            .then(([nextOverview, auditResult, usersResult, orgsResult, settingsResult]) => {
                if (!current) return
                setOverview(nextOverview)
                setAuditLogs(auditResult?.logs || [])
                setAuditTotal(Number(auditResult?.total || 0))
                setUsers(usersResult?.users || [])
                setTotalUsers(Number(usersResult?.total || 0))
                setOrganizations(orgsResult?.organizations || [])
                if (settingsResult) setPlatformSettings(settingsResult)
            })
            .catch((requestError) => {
                if (current) setError(getErrorMessage(requestError))
            })
            .finally(() => {
                if (current) setLoading(false)
            })
        return () => {
            current = false
        }
    }, [])

    async function handleCreateOrganization(event) {
        event.preventDefault()
        if (creatingOrg) return
        setError('')
        setSuccess('')
        setLastInviteResult(null)
        setCreatingOrg(true)
        try {
            const res = await createSystemAdminOrganization(orgForm)
            setShowCreateOrg(false)
            setOrgForm({ name: '', slug: '', email: '', description: '', initialAdminName: '', initialAdminEmail: '' })
            await Promise.all([loadOrganizations(), loadOverviewAndAudit(0)])
            if (res?.invitation) {
                setLastInviteResult(res.invitation)
                if (res.invitation.deliveryStatus === 'FAILED') {
                    setSuccess(`Created organization "${res?.organization?.name || orgForm.name}". Invitation created, but email delivery failed (${res.invitation.deliveryError || 'SMTP error'}).`)
                } else {
                    setSuccess(`Created organization "${res?.organization?.name || orgForm.name}" and sent invitation to ${res.invitation.email}.`)
                }
            } else {
                setSuccess(`Created organization "${res?.organization?.name || orgForm.name}".`)
            }
        } catch (err) {
            setError(getErrorMessage(err))
        } finally {
            setCreatingOrg(false)
        }
    }

    async function handleInviteOrgAdmin(event) {
        event.preventDefault()
        if (!selectedOrgDetails?.organization?.id || invitingAdmin) return
        setInvitingAdmin(true)
        setError('')
        setSuccess('')
        setLastInviteResult(null)
        try {
            const res = await inviteOrganizationAdmin(selectedOrgDetails.organization.id, inviteForm)
            setInviteForm({ name: '', email: '' })
            await Promise.all([loadOrganizations(), openOrgDetails(selectedOrgDetails.organization.id)])
            if (res?.invitation) {
                setLastInviteResult(res.invitation)
                setSuccess(
                    res.invitation.deliveryStatus === 'FAILED'
                        ? `Invitation created for ${res.invitation.email}, but email delivery failed (${res.invitation.deliveryError || 'SMTP error'}).`
                        : `Invitation sent to ${res.invitation.email}.`
                )
            }
        } catch (err) {
            setError(getErrorMessage(err))
        } finally {
            setInvitingAdmin(false)
        }
    }

    async function handleResendInvitation(invitationId) {
        if (!invitationId || busyInviteId) return
        setBusyInviteId(invitationId)
        setError('')
        setSuccess('')
        try {
            const res = await resendOrganizationAdminInvitation(invitationId)
            await loadOrganizations()
            if (selectedOrgDetails?.organization?.id) {
                await openOrgDetails(selectedOrgDetails.organization.id)
            }
            if (res?.invitation) {
                setLastInviteResult(res.invitation)
                setSuccess(
                    res.invitation.deliveryStatus === 'FAILED'
                        ? `Invitation regenerated for ${res.invitation.email}, but email delivery failed.`
                        : `Resent invitation to ${res.invitation.email}.`
                )
            }
        } catch (err) {
            setError(getErrorMessage(err))
        } finally {
            setBusyInviteId('')
        }
    }

    async function handleRevokeInvitation(invitationId) {
        if (!invitationId || busyInviteId) return
        setBusyInviteId(invitationId)
        setError('')
        setSuccess('')
        try {
            await revokeOrganizationAdminInvitation(invitationId)
            await loadOrganizations()
            if (selectedOrgDetails?.organization?.id) {
                await openOrgDetails(selectedOrgDetails.organization.id)
            }
            setSuccess('Organization Admin invitation revoked.')
        } catch (err) {
            setError(getErrorMessage(err))
        } finally {
            setBusyInviteId('')
        }
    }

    async function openOrgDetails(orgId) {
        setError('')
        try {
            const details = await getSystemAdminOrganizationDetails(orgId)
            setSelectedOrgDetails(details)
            setOrgDetailsTab('overview')
            setOrgEditForm({
                name: details.organization.name || '',
                slug: details.organization.slug || '',
                email: details.organization.email || '',
                description: details.organization.description || '',
                status: details.organization.status || 'ACTIVE',
            })
        } catch (err) {
            setError(getErrorMessage(err))
        }
    }

    async function handleToggleOrgStatus(org) {
        const nextStatus = org.status === 'SUSPENDED' ? 'ACTIVE' : 'SUSPENDED'
        setError('')
        setSuccess('')
        try {
            await updateSystemAdminOrganization(org.id, { status: nextStatus })
            await Promise.all([loadOrganizations(), loadOverviewAndAudit()])
            if (selectedOrgDetails?.organization?.id === org.id) {
                await openOrgDetails(org.id)
            }
            setSuccess(`Organization "${org.name}" is now ${nextStatus}.`)
        } catch (err) {
            setError(getErrorMessage(err))
        }
    }

    async function handleSaveOrgDetailsEdit(event) {
        event.preventDefault()
        if (!selectedOrgDetails?.organization?.id || savingOrgEdit) return
        setSavingOrgEdit(true)
        setError('')
        setSuccess('')
        try {
            await updateSystemAdminOrganization(selectedOrgDetails.organization.id, orgEditForm)
            await Promise.all([loadOrganizations(), loadOverviewAndAudit(), openOrgDetails(selectedOrgDetails.organization.id)])
            setSuccess(`Updated organization "${orgEditForm.name}".`)
        } catch (err) {
            setError(getErrorMessage(err))
        } finally {
            setSavingOrgEdit(false)
        }
    }

    async function handleCreateUser(event) {
        event.preventDefault()
        setError('')
        setSuccess('')
        setCreatingUser(true)
        try {
            const created = await createSystemAdminUser({
                name: newUserName,
                email: newUserEmail,
                password: newUserPassword,
                systemRole: newUserSystemRole,
                accountStatus: newUserStatus,
            })
            setShowCreateUser(false)
            setNewUserName('')
            setNewUserEmail('')
            setNewUserPassword('')
            setNewUserSystemRole('USER')
            setNewUserStatus('ACTIVE')
            await Promise.all([loadOverviewAndAudit(0), loadUsers(0)])
            setSuccess(`Created account for ${created.email}.`)
        } catch (requestError) {
            setError(getErrorMessage(requestError))
        } finally {
            setCreatingUser(false)
        }
    }

    async function updateAccount(user, changes) {
        setBusyUserId(user.id)
        setError('')
        setSuccess('')
        try {
            const updated = await updateSystemAdminUser(user.id, changes)
            setUsers((current) => current.map((entry) => (entry.id === user.id ? { ...entry, ...updated } : entry)))
            await loadOverviewAndAudit()
            setSuccess(`Updated account for ${updated.name || updated.email}.`)
        } catch (requestError) {
            setError(getErrorMessage(requestError))
        } finally {
            setBusyUserId('')
        }
    }

    async function handleSavePlatformSettings(event) {
        event.preventDefault()
        if (savingSettings) return
        setSavingSettings(true)
        setError('')
        setSuccess('')
        try {
            const updated = await updatePlatformSettings({
                platformName: platformSettings.platformName,
                defaultOrgStatus: platformSettings.defaultOrgStatus,
                allowSelfRegistration: platformSettings.allowSelfRegistration,
                sessionTimeoutMinutes: Number(platformSettings.sessionTimeoutMinutes),
                requireMfaForAdmins: platformSettings.requireMfaForAdmins,
            })
            setPlatformSettings(updated)
            setSuccess('Platform settings saved.')
        } catch (err) {
            setError(getErrorMessage(err))
        } finally {
            setSavingSettings(false)
        }
    }

    if (loading) {
        return <main className="feature-page"><p className="loading-state">Loading platform super administration...</p></main>
    }

    return (
        <main className="feature-page system-admin-page">
            <header className="feature-heading">
                <div>
                    <p className="eyebrow">Platform Super Admin · Multi-Tenant Control</p>
                    <h1>System Admin Console</h1>
                    <p className="heading-subtitle">Manage all registered organizations, platform accounts, audit logs, and global settings.</p>
                </div>
                <button
                    className="secondary-button"
                    type="button"
                    onClick={() => {
                        setError('')
                        Promise.all([loadOverviewAndAudit(), loadOrganizations(), loadUsers(offset)])
                            .catch((requestError) => setError(getErrorMessage(requestError)))
                    }}
                >
                    Refresh Data
                </button>
            </header>

            {error && <p className="service-error" role="alert">{error}</p>}
            {success && <p className="service-success" role="status">{success}</p>}

            {/* Navigation Tabs */}
            <nav style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 18 }}>
                {[
                    { id: 'dashboard', label: 'Platform Dashboard' },
                    { id: 'organizations', label: `Organizations (${organizations.length})` },
                    { id: 'users', label: `Platform Users (${totalUsers})` },
                    { id: 'audit', label: `Audit Logs (${auditTotal})` },
                    { id: 'settings', label: 'Platform Settings' },
                ].map((tab) => (
                    <button
                        key={tab.id}
                        type="button"
                        className={activeTab === tab.id ? 'primary-button' : 'secondary-button'}
                        onClick={() => setActiveTab(tab.id)}
                    >
                        {tab.label}
                    </button>
                ))}
            </nav>

            {/* Tab 1: Platform Dashboard */}
            {activeTab === 'dashboard' && (
                <>
                    <section className="system-admin-metrics" aria-label="Platform metrics">
                        {overviewCards.map(([key, label]) => (
                            <article className="panel system-admin-metric" key={key}>
                                <span>{label}</span>
                                <strong>{Number(overview?.[key] || 0).toLocaleString()}</strong>
                            </article>
                        ))}
                    </section>

                    <section className="panel system-admin-section" style={{ marginTop: 18 }}>
                        <div className="panel-heading">
                            <div>
                                <h2>Recent Organizations</h2>
                                <p>Newest tenant workspaces registered on the platform.</p>
                            </div>
                            <button type="button" className="secondary-button" onClick={() => setActiveTab('organizations')}>
                                View All Organizations
                            </button>
                        </div>
                        <div className="system-admin-table-wrap">
                            <table className="system-admin-table">
                                <thead>
                                    <tr>
                                        <th>Name</th>
                                        <th>Identifier</th>
                                        <th>Status</th>
                                        <th>Created</th>
                                        <th>Action</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {(overview?.recentOrganizations || []).length === 0 ? (
                                        <tr><td colSpan={5}>No organizations yet.</td></tr>
                                    ) : (overview?.recentOrganizations || []).map((org) => (
                                        <tr key={org.id}>
                                            <td><strong>{org.name}</strong></td>
                                            <td>{org.slug || '—'}</td>
                                            <td><span className={`system-admin-pill ${String(org.status || 'ACTIVE').toLowerCase()}`}>{org.status || 'ACTIVE'}</span></td>
                                            <td>{formatDate(org.createdAt)}</td>
                                            <td>
                                                <button type="button" className="secondary-button" onClick={() => { setActiveTab('organizations'); openOrgDetails(org.id) }}>
                                                    Inspect
                                                </button>
                                            </td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                    </section>
                </>
            )}

            {/* Tab 2: Organizations */}
            {activeTab === 'organizations' && (
                <section className="panel system-admin-section">
                    <div className="panel-heading">
                        <div>
                            <h2>Platform Organizations</h2>
                            <p>Create, suspend, restore, and inspect isolated tenant organizations.</p>
                        </div>
                        <button type="button" className="primary-button" onClick={() => setShowCreateOrg((v) => !v)}>
                            {showCreateOrg ? 'Close Form' : '+ Create Organization'}
                        </button>
                    </div>

                    {showCreateOrg && (
                        <form onSubmit={handleCreateOrganization} style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 12, padding: 16, background: '#f8fafc', borderRadius: 10, marginBottom: 16, border: '1px solid #e2e8f0' }}>
                            <label>Organization Name *<input required value={orgForm.name} onChange={(e) => setOrgForm((f) => ({ ...f, name: e.target.value }))} placeholder="Acme Corp" /></label>
                            <label>Unique Identifier (Slug) *<input required value={orgForm.slug} onChange={(e) => setOrgForm((f) => ({ ...f, slug: e.target.value.toLowerCase() }))} placeholder="acme-corp" /></label>
                            <label>Organization Email<input type="email" value={orgForm.email} onChange={(e) => setOrgForm((f) => ({ ...f, email: e.target.value }))} placeholder="contact@acme.com" /></label>
                            <label>Initial Admin Name<input value={orgForm.initialAdminName} onChange={(e) => setOrgForm((f) => ({ ...f, initialAdminName: e.target.value }))} placeholder="Alice Admin" /></label>
                            <label>Initial Admin Email<input type="email" value={orgForm.initialAdminEmail} onChange={(e) => setOrgForm((f) => ({ ...f, initialAdminEmail: e.target.value }))} placeholder="alice@acme.com" /></label>
                            <label>Description<input value={orgForm.description} onChange={(e) => setOrgForm((f) => ({ ...f, description: e.target.value }))} placeholder="Enterprise workspace" /></label>
                            <div style={{ gridColumn: '1 / -1', display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
                                <button type="button" className="secondary-button" onClick={() => setShowCreateOrg(false)}>Cancel</button>
                                <button type="submit" className="primary-button" disabled={creatingOrg}>{creatingOrg ? 'Creating...' : 'Create Organization'}</button>
                            </div>
                        </form>
                    )}

                    <form className="system-admin-filters" onSubmit={(e) => { e.preventDefault(); loadOrganizations() }}>
                        <input type="search" placeholder="Search organizations..." value={orgSearch} onChange={(e) => setOrgSearch(e.target.value)} />
                        <select value={orgStatusFilter} onChange={(e) => setOrgStatusFilter(e.target.value)}>
                            <option value="">All Statuses</option>
                            <option value="ACTIVE">Active</option>
                            <option value="SUSPENDED">Suspended</option>
                            <option value="PENDING">Pending</option>
                        </select>
                        <select value={orgSort} onChange={(e) => setOrgSort(e.target.value)}>
                            <option value="NEWEST">Newest First</option>
                            <option value="OLDEST">Oldest First</option>
                            <option value="NAME_ASC">Name A–Z</option>
                        </select>
                        <button type="submit" className="secondary-button">Apply</button>
                    </form>

                    {lastInviteResult && (
                        <div style={{ padding: 12, borderRadius: 10, border: '1px solid #cbd5e1', background: '#f8fafc', marginBottom: 14, fontSize: 13 }}>
                            <strong>Invitation Status: {lastInviteResult.deliveryStatus || lastInviteResult.status}</strong> · Recipient: {lastInviteResult.email} · Expires: {formatDate(lastInviteResult.expiresAt)}
                            {lastInviteResult.invitePath && (
                                <div style={{ marginTop: 6, wordBreak: 'break-all' }}>
                                    Invite URL: <code>{`${window.location.origin}${lastInviteResult.invitePath}`}</code>
                                </div>
                            )}
                        </div>
                    )}

                    <div className="system-admin-table-wrap">
                        <table className="system-admin-table">
                            <thead>
                                <tr>
                                    <th>Organization</th>
                                    <th>Status</th>
                                    <th>Admin Invitation</th>
                                    <th>Users</th>
                                    <th>Projects</th>
                                    <th>Teams</th>
                                    <th>Tasks</th>
                                    <th>Actions</th>
                                </tr>
                            </thead>
                            <tbody>
                                {organizations.length === 0 ? (
                                    <tr><td colSpan={8}>No matching organizations.</td></tr>
                                ) : organizations.map((org) => (
                                    <tr key={org.id}>
                                        <td>
                                            <strong>{org.name}</strong>
                                            <div style={{ fontSize: 12, color: '#64748b' }}>{org.slug || org.id.slice(0, 8)} · {org.email || 'No email'}</div>
                                        </td>
                                        <td><span className={`system-admin-pill ${String(org.status || 'ACTIVE').toLowerCase()}`}>{org.status || 'ACTIVE'}</span></td>
                                        <td>
                                            {org.latestInvitation ? (
                                                <div style={{ fontSize: 12 }}>
                                                    <div><strong>{org.latestInvitation.email}</strong></div>
                                                    <div>
                                                        <span className={`system-admin-pill ${String(org.latestInvitation.status || 'PENDING').toLowerCase()}`}>{org.latestInvitation.status}</span>
                                                        {' · '}Exp: {formatDate(org.latestInvitation.expiresAt)}
                                                    </div>
                                                </div>
                                            ) : '—'}
                                        </td>
                                        <td>{org.memberCount} ({org.adminCount}A)</td>
                                        <td>{org.projectCount}</td>
                                        <td>{org.teamCount}</td>
                                        <td>{org.taskCount}</td>
                                        <td>
                                            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                                                <button type="button" className="secondary-button" onClick={() => openOrgDetails(org.id)}>Details</button>
                                                {org.latestInvitation && org.latestInvitation.status !== 'ACCEPTED' && (
                                                    <button
                                                        type="button"
                                                        className="secondary-button"
                                                        disabled={busyInviteId === org.latestInvitation.id}
                                                        onClick={() => handleResendInvitation(org.latestInvitation.id)}
                                                    >
                                                        Resend
                                                    </button>
                                                )}
                                                <button type="button" className="secondary-button" onClick={() => handleToggleOrgStatus(org)}>
                                                    {org.status === 'SUSPENDED' ? 'Restore' : 'Suspend'}
                                                </button>
                                            </div>
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>

                    {selectedOrgDetails && (
                        <div style={{ marginTop: 20, padding: 18, border: '1px solid #cbd5e1', borderRadius: 12, background: '#f8fafc' }}>
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
                                <div>
                                    <h3 style={{ margin: 0 }}>{selectedOrgDetails.organization.name} ({selectedOrgDetails.organization.status || 'ACTIVE'})</h3>
                                    <small>{selectedOrgDetails.organization.slug || selectedOrgDetails.organization.id}</small>
                                </div>
                                <button type="button" className="secondary-button" onClick={() => setSelectedOrgDetails(null)}>Close Details</button>
                            </div>

                            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 14 }}>
                                {[
                                    ['overview', 'Overview'],
                                    ['admins', `Org Admins (${selectedOrgDetails.admins.length})`],
                                    ['users', `Users (${selectedOrgDetails.members.length})`],
                                    ['managers', `Managers (${selectedOrgDetails.managers.length})`],
                                    ['developers', `Developers (${selectedOrgDetails.developers.length})`],
                                    ['teams', `Teams (${selectedOrgDetails.teams.length})`],
                                    ['projects', `Projects (${selectedOrgDetails.projects.length})`],
                                    ['tasks', `Tasks (${selectedOrgDetails.tasks.length})`],
                                    ['logs', `Activity Logs (${selectedOrgDetails.auditLogs.length})`],
                                    ['settings', 'Settings'],
                                ].map(([id, label]) => (
                                    <button key={id} type="button" className={orgDetailsTab === id ? 'primary-button' : 'secondary-button'} onClick={() => setOrgDetailsTab(id)}>
                                        {label}
                                    </button>
                                ))}
                            </div>

                            {orgDetailsTab === 'overview' && (
                                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 10 }}>
                                    <div className="panel" style={{ padding: 12 }}><strong>{selectedOrgDetails.members.length}</strong><div>Total Members</div></div>
                                    <div className="panel" style={{ padding: 12 }}><strong>{selectedOrgDetails.teams.length}</strong><div>Teams</div></div>
                                    <div className="panel" style={{ padding: 12 }}><strong>{selectedOrgDetails.projects.length}</strong><div>Projects</div></div>
                                    <div className="panel" style={{ padding: 12 }}><strong>{selectedOrgDetails.tasks.length}</strong><div>Tasks</div></div>
                                </div>
                            )}

                            {['admins', 'users', 'managers', 'developers'].includes(orgDetailsTab) && (
                                <>
                                    <table className="system-admin-table">
                                        <thead><tr><th>Name</th><th>Email</th><th>Org Role</th><th>Account Status</th></tr></thead>
                                        <tbody>
                                            {(orgDetailsTab === 'admins'
                                                ? selectedOrgDetails.admins
                                                : orgDetailsTab === 'managers'
                                                    ? selectedOrgDetails.managers
                                                    : orgDetailsTab === 'developers'
                                                        ? selectedOrgDetails.developers
                                                        : selectedOrgDetails.members
                                            ).map((m) => (
                                                <tr key={m.id}>
                                                    <td>{m.name}</td>
                                                    <td>{m.email}</td>
                                                    <td>{m.role}</td>
                                                    <td>{m.accountStatus}</td>
                                                </tr>
                                            ))}
                                        </tbody>
                                    </table>

                                    {orgDetailsTab === 'admins' && (
                                        <div style={{ marginTop: 16, paddingTop: 14, borderTop: '1px solid #cbd5e1' }}>
                                            <h4 style={{ margin: '0 0 10px' }}>Organization Admin Invitations</h4>
                                            <form onSubmit={handleInviteOrgAdmin} style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 12 }}>
                                                <input
                                                    type="text"
                                                    placeholder="Admin name"
                                                    value={inviteForm.name}
                                                    onChange={(e) => setInviteForm((f) => ({ ...f, name: e.target.value }))}
                                                />
                                                <input
                                                    type="email"
                                                    required
                                                    placeholder="admin@company.com"
                                                    value={inviteForm.email}
                                                    onChange={(e) => setInviteForm((f) => ({ ...f, email: e.target.value }))}
                                                />
                                                <button type="submit" className="primary-button" disabled={invitingAdmin}>
                                                    {invitingAdmin ? 'Sending...' : 'Invite Organization Admin'}
                                                </button>
                                            </form>

                                            <table className="system-admin-table">
                                                <thead><tr><th>Invited Email</th><th>Status</th><th>Created</th><th>Expires</th><th>Actions</th></tr></thead>
                                                <tbody>
                                                    {(selectedOrgDetails.invitations || []).length === 0 ? (
                                                        <tr><td colSpan={5}>No Organization Admin invitations yet.</td></tr>
                                                    ) : (selectedOrgDetails.invitations || []).map((inv) => (
                                                        <tr key={inv.id}>
                                                            <td>{inv.email}</td>
                                                            <td><span className={`system-admin-pill ${String(inv.status || 'PENDING').toLowerCase()}`}>{inv.status}</span></td>
                                                            <td>{formatDate(inv.createdAt)}</td>
                                                            <td>{formatDate(inv.expiresAt)}</td>
                                                            <td>
                                                                {inv.status !== 'ACCEPTED' && (
                                                                    <div style={{ display: 'flex', gap: 6 }}>
                                                                        <button
                                                                            type="button"
                                                                            className="secondary-button"
                                                                            disabled={busyInviteId === inv.id}
                                                                            onClick={() => handleResendInvitation(inv.id)}
                                                                        >
                                                                            Resend
                                                                        </button>
                                                                        {inv.status !== 'REVOKED' && (
                                                                            <button
                                                                                type="button"
                                                                                className="secondary-button"
                                                                                disabled={busyInviteId === inv.id}
                                                                                onClick={() => handleRevokeInvitation(inv.id)}
                                                                            >
                                                                                Revoke
                                                                            </button>
                                                                        )}
                                                                    </div>
                                                                )}
                                                            </td>
                                                        </tr>
                                                    ))}
                                                </tbody>
                                            </table>
                                        </div>
                                    )}
                                </>
                            )}

                            {orgDetailsTab === 'teams' && (
                                <table className="system-admin-table">
                                    <thead><tr><th>Team</th><th>Members</th><th>Created</th></tr></thead>
                                    <tbody>
                                        {selectedOrgDetails.teams.map((t) => (
                                            <tr key={t.id}><td>{t.name}</td><td>{t.memberCount}</td><td>{formatDate(t.createdAt)}</td></tr>
                                        ))}
                                    </tbody>
                                </table>
                            )}

                            {orgDetailsTab === 'projects' && (
                                <table className="system-admin-table">
                                    <thead><tr><th>Project</th><th>Status</th><th>Priority</th><th>Tasks</th></tr></thead>
                                    <tbody>
                                        {selectedOrgDetails.projects.map((p) => (
                                            <tr key={p.id}><td>{p.name}</td><td>{p.status}</td><td>{p.priority}</td><td>{p.completedTasks}/{p.taskCount}</td></tr>
                                        ))}
                                    </tbody>
                                </table>
                            )}

                            {orgDetailsTab === 'tasks' && (
                                <table className="system-admin-table">
                                    <thead><tr><th>Task</th><th>Project</th><th>Assignee</th><th>Status</th></tr></thead>
                                    <tbody>
                                        {selectedOrgDetails.tasks.map((t) => (
                                            <tr key={t.id}><td>{t.title}</td><td>{t.projectName}</td><td>{t.assigneeName || 'Unassigned'}</td><td>{t.status}</td></tr>
                                        ))}
                                    </tbody>
                                </table>
                            )}

                            {orgDetailsTab === 'logs' && (
                                <table className="system-admin-table">
                                    <thead><tr><th>Action</th><th>Actor</th><th>Time</th></tr></thead>
                                    <tbody>
                                        {selectedOrgDetails.auditLogs.map((l) => (
                                            <tr key={l.id}><td>{l.action}</td><td>{l.actorEmail || l.actorName || 'System'}</td><td>{formatDate(l.createdAt)}</td></tr>
                                        ))}
                                    </tbody>
                                </table>
                            )}

                            {orgDetailsTab === 'settings' && (
                                <form onSubmit={handleSaveOrgDetailsEdit} style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 10 }}>
                                    <label>Name<input required value={orgEditForm.name} onChange={(e) => setOrgEditForm((f) => ({ ...f, name: e.target.value }))} /></label>
                                    <label>Identifier (Slug)<input value={orgEditForm.slug} onChange={(e) => setOrgEditForm((f) => ({ ...f, slug: e.target.value.toLowerCase() }))} /></label>
                                    <label>Email<input type="email" value={orgEditForm.email} onChange={(e) => setOrgEditForm((f) => ({ ...f, email: e.target.value }))} /></label>
                                    <label>Status
                                        <select value={orgEditForm.status} onChange={(e) => setOrgEditForm((f) => ({ ...f, status: e.target.value }))}>
                                            <option value="ACTIVE">ACTIVE</option>
                                            <option value="SUSPENDED">SUSPENDED</option>
                                            <option value="PENDING">PENDING</option>
                                        </select>
                                    </label>
                                    <label style={{ gridColumn: '1 / -1' }}>Description<input value={orgEditForm.description} onChange={(e) => setOrgEditForm((f) => ({ ...f, description: e.target.value }))} /></label>
                                    <div style={{ gridColumn: '1 / -1' }}>
                                        <button type="submit" className="primary-button" disabled={savingOrgEdit}>{savingOrgEdit ? 'Saving...' : 'Save Organization'}</button>
                                    </div>
                                </form>
                            )}
                        </div>
                    )}
                </section>
            )}

            {/* Tab 3: Platform Users */}
            {activeTab === 'users' && (
                <section className="panel system-admin-section">
                    <div className="panel-heading">
                        <div>
                            <h2>Global Accounts</h2>
                            <p>Manage platform users, system roles, and account statuses.</p>
                        </div>
                        <button className="primary-button" type="button" onClick={() => setShowCreateUser((v) => !v)}>
                            {showCreateUser ? 'Close Form' : '+ Create User'}
                        </button>
                    </div>

                    {showCreateUser && (
                        <form className="system-admin-filters" onSubmit={handleCreateUser} style={{ marginBottom: 16, padding: 14, background: '#f8fafc', borderRadius: 8 }}>
                            <label>Full Name<input type="text" value={newUserName} onChange={(e) => setNewUserName(e.target.value)} required /></label>
                            <label>Email<input type="email" value={newUserEmail} onChange={(e) => setNewUserEmail(e.target.value)} required /></label>
                            <label>Password<input type="password" value={newUserPassword} onChange={(e) => setNewUserPassword(e.target.value)} minLength={8} required /></label>
                            <label>System Role
                                <select value={newUserSystemRole} onChange={(e) => setNewUserSystemRole(e.target.value)}>
                                    <option value="USER">USER</option>
                                    <option value="ADMIN">ADMIN (Platform Super Admin)</option>
                                </select>
                            </label>
                            <label>Status
                                <select value={newUserStatus} onChange={(e) => setNewUserStatus(e.target.value)}>
                                    <option value="ACTIVE">ACTIVE</option>
                                    <option value="INACTIVE">INACTIVE</option>
                                </select>
                            </label>
                            <button className="primary-button" type="submit" disabled={creatingUser}>{creatingUser ? 'Creating...' : 'Create Account'}</button>
                        </form>
                    )}

                    <form className="system-admin-filters" onSubmit={(e) => { e.preventDefault(); loadUsers(0) }}>
                        <input type="search" placeholder="Search name or email..." value={search} onChange={(e) => setSearch(e.target.value)} />
                        <select value={role} onChange={(e) => setRole(e.target.value)}>
                            <option value="">All Roles</option>
                            <option value="ADMIN">Admin</option>
                            <option value="MANAGER">Manager</option>
                            <option value="MEMBER">Developer</option>
                        </select>
                        <select value={accountStatus} onChange={(e) => setAccountStatus(e.target.value)}>
                            <option value="">All Statuses</option>
                            <option value="ACTIVE">Active</option>
                            <option value="INACTIVE">Inactive</option>
                            <option value="SUSPENDED">Suspended</option>
                        </select>
                        <button className="primary-button" type="submit" disabled={usersLoading}>Filter</button>
                    </form>

                    <div className="system-admin-table-wrap">
                        <table className="system-admin-table">
                            <thead>
                                <tr>
                                    <th>User</th>
                                    <th>System Role</th>
                                    <th>Status</th>
                                    <th>Registered</th>
                                    <th>Last Active</th>
                                </tr>
                            </thead>
                            <tbody>
                                {users.map((user) => (
                                    <tr key={user.id}>
                                        <td>
                                            <div className="system-admin-user">
                                                <span className="system-admin-avatar">{getUserInitials(user.name || user.email, 'U')}</span>
                                                <div><strong>{user.name}</strong><small>{user.email}</small></div>
                                            </div>
                                        </td>
                                        <td>
                                            <select disabled={busyUserId === user.id} value={user.systemRole} onChange={(e) => updateAccount(user, { systemRole: e.target.value })}>
                                                <option value="USER">USER</option>
                                                <option value="ADMIN">ADMIN</option>
                                            </select>
                                        </td>
                                        <td>
                                            <select disabled={busyUserId === user.id} value={user.accountStatus} onChange={(e) => updateAccount(user, { accountStatus: e.target.value })}>
                                                <option value="ACTIVE">ACTIVE</option>
                                                <option value="INACTIVE">INACTIVE</option>
                                                <option value="SUSPENDED">SUSPENDED</option>
                                            </select>
                                        </td>
                                        <td>{formatDate(user.createdAt)}</td>
                                        <td>{formatDate(user.lastActiveAt)}</td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                </section>
            )}

            {/* Tab 4: Audit Logs */}
            {activeTab === 'audit' && (
                <section className="panel system-admin-section">
                    <div className="panel-heading">
                        <div>
                            <h2>Platform Audit Logs</h2>
                            <p>Immutable platform-wide security and organization governance logs.</p>
                        </div>
                    </div>
                    <form className="system-admin-filters" onSubmit={(e) => { e.preventDefault(); loadOverviewAndAudit(0) }}>
                        <input type="search" placeholder="Search logs..." value={auditSearch} onChange={(e) => setAuditSearch(e.target.value)} />
                        <select value={auditAction} onChange={(e) => setAuditAction(e.target.value)}>
                            <option value="">All Actions</option>
                            <option value="ORGANIZATION_CREATED">ORGANIZATION_CREATED</option>
                            <option value="ORGANIZATION_SUSPENDED">ORGANIZATION_SUSPENDED</option>
                            <option value="ORGANIZATION_ACTIVATED">ORGANIZATION_ACTIVATED</option>
                            <option value="USER_CREATED">USER_CREATED</option>
                            <option value="USER_ROLE_CHANGED">USER_ROLE_CHANGED</option>
                            <option value="PLATFORM_SETTINGS_UPDATED">PLATFORM_SETTINGS_UPDATED</option>
                        </select>
                        <button type="submit" className="primary-button">Filter</button>
                    </form>
                    <div className="system-admin-table-wrap">
                        <table className="system-admin-table">
                            <thead><tr><th>Time</th><th>Action</th><th>Actor</th><th>Resource</th></tr></thead>
                            <tbody>
                                {auditLogs.map((log) => (
                                    <tr key={log.id}>
                                        <td>{formatDate(log.createdAt)}</td>
                                        <td><strong>{log.action}</strong></td>
                                        <td>{log.actorEmail || log.actorName || 'System'}</td>
                                        <td>{log.resourceType} · {log.resourceId}</td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                </section>
            )}

            {/* Tab 5: Platform Settings */}
            {activeTab === 'settings' && (
                <section className="panel system-admin-section">
                    <div className="panel-heading">
                        <div>
                            <h2>Platform Settings</h2>
                            <p>Global platform branding, registration policy, and session security (isolated from org settings).</p>
                        </div>
                    </div>
                    <form onSubmit={handleSavePlatformSettings} style={{ display: 'grid', gap: 14, maxWidth: 520 }}>
                        <label>
                            Platform Name
                            <input required value={platformSettings.platformName || ''} onChange={(e) => setPlatformSettings((s) => ({ ...s, platformName: e.target.value }))} />
                        </label>
                        <label>
                            Default Organization Status
                            <select value={platformSettings.defaultOrgStatus || 'ACTIVE'} onChange={(e) => setPlatformSettings((s) => ({ ...s, defaultOrgStatus: e.target.value }))}>
                                <option value="ACTIVE">ACTIVE</option>
                                <option value="PENDING">PENDING</option>
                            </select>
                        </label>
                        <label>
                            Session Timeout (minutes)
                            <input type="number" min={5} max={1440} value={platformSettings.sessionTimeoutMinutes || 60} onChange={(e) => setPlatformSettings((s) => ({ ...s, sessionTimeoutMinutes: e.target.value }))} />
                        </label>
                        <label style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                            <input type="checkbox" checked={Boolean(platformSettings.allowSelfRegistration)} onChange={(e) => setPlatformSettings((s) => ({ ...s, allowSelfRegistration: e.target.checked }))} />
                            Allow public user self-registration
                        </label>
                        <label style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                            <input type="checkbox" checked={Boolean(platformSettings.requireMfaForAdmins)} onChange={(e) => setPlatformSettings((s) => ({ ...s, requireMfaForAdmins: e.target.checked }))} />
                            Require MFA / OTP verification for privileged Admin accounts
                        </label>
                        <div>
                            <button type="submit" className="primary-button" disabled={savingSettings}>
                                {savingSettings ? 'Saving...' : 'Save Platform Settings'}
                            </button>
                        </div>
                    </form>
                </section>
            )}
        </main>
    )
}
