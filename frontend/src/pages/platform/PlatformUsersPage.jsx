import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import {
    createSystemAdminUser,
    getSystemAdminOrganizations,
    getSystemAdminUsers,
    updateSystemAdminUser,
} from '../../services/systemAdminService.js'

const ROLE_LABELS = {
    SUPER_ADMIN: 'Platform Super Admin',
    ADMIN: 'Admin',
    MANAGER: 'Manager',
    MEMBER: 'Developer',
    VIEWER: 'Viewer',
}

function formatUserRole(user) {
    if (user?.systemRole === 'ADMIN') return 'Platform Super Admin'
    const firstRole = String(user?.memberships?.[0]?.role || '').toUpperCase()
    return ROLE_LABELS[firstRole] || 'User'
}
import {
    ConfirmationModal,
    EmptyState,
    LoadingSkeleton,
    PageHeader,
    Pagination,
    StatusBadge,
} from '../../components/platform/PlatformUIComponents.jsx'

export default function PlatformUsersPage() {
    const { userId } = useParams()
    const [users, setUsers] = useState([])
    const [total, setTotal] = useState(0)
    const [offset, setOffset] = useState(0)
    const [search, setSearch] = useState('')
    const [debouncedSearch, setDebouncedSearch] = useState('')
    const [role, setRole] = useState('')
    const [accountStatus, setAccountStatus] = useState('')
    const [loading, setLoading] = useState(true)
    const [error, setError] = useState(null)
    const [success, setSuccess] = useState(null)
    const [confirmUser, setConfirmUser] = useState(null)
    const [busy, setBusy] = useState(false)
    const [showCreate, setShowCreate] = useState(false)
    const [organizations, setOrganizations] = useState([])
    const [newUser, setNewUser] = useState({
        name: '',
        email: '',
        password: '',
        roleChoice: 'MEMBER',
        organizationId: '',
        accountStatus: 'ACTIVE',
    })

    const limit = 25

    const currentScope = userId || ''
    const currentScopeRef = useRef(currentScope)
    useEffect(() => {
        currentScopeRef.current = currentScope
    }, [currentScope])
    const visibleError = error && error.scope === currentScope ? error.message : ''
    const visibleSuccess = success && success.scope === currentScope ? success.message : ''

    useEffect(() => {
        const timer = window.setTimeout(() => {
            setDebouncedSearch(search.trim())
        }, 150)
        return () => window.clearTimeout(timer)
    }, [search])

    const loadUsers = useCallback(async (nextOffset = 0, searchOverride = undefined) => {
        setLoading(true)
        setError(null)
        try {
            const effectiveSearch = searchOverride !== undefined ? searchOverride.trim() : debouncedSearch
            const res = await getSystemAdminUsers({
                search: effectiveSearch,
                role,
                accountStatus,
                limit,
                offset: nextOffset,
            })
            setUsers(res?.users || [])
            setTotal(Number(res?.total || 0))
            setOffset(nextOffset)
        } catch (err) {
            setError({ scope: currentScopeRef.current, message: err?.message || 'Unable to load platform users.' })
        } finally {
            setLoading(false)
        }
    }, [accountStatus, debouncedSearch, role])

    useEffect(() => {
        const timer = window.setTimeout(() => {
            void loadUsers(0)
        }, 0)
        return () => window.clearTimeout(timer)
    }, [loadUsers])

    useEffect(() => {
        getSystemAdminOrganizations({ limit: 100 })
            .then((res) => setOrganizations(res?.organizations || []))
            .catch(() => {})
    }, [])

    async function handleConfirmToggle() {
        if (!confirmUser) return
        setBusy(true)
        setError(null)
        try {
            const nextStatus = confirmUser.accountStatus === 'ACTIVE' ? 'SUSPENDED' : 'ACTIVE'
            const updated = await updateSystemAdminUser(confirmUser.id, { accountStatus: nextStatus })
            setUsers((curr) => curr.map((u) => (u.id === confirmUser.id ? { ...u, ...updated } : u)))
            setSuccess({ scope: currentScope, message: `Updated account status for ${confirmUser.email} to ${nextStatus}.` })
            setConfirmUser(null)
        } catch (err) {
            setError({ scope: currentScope, message: err?.message || 'Unable to update user status.' })
        } finally {
            setBusy(false)
        }
    }

    async function handleCreateUser(event) {
        event.preventDefault()
        setBusy(true)
        setError(null)
        setSuccess(null)
        try {
            const isSuperAdmin = newUser.roleChoice === 'SUPER_ADMIN'
            const payload = {
                name: newUser.name,
                email: newUser.email,
                password: newUser.password,
                systemRole: isSuperAdmin ? 'ADMIN' : 'USER',
                accountStatus: newUser.accountStatus,
                ...(!isSuperAdmin && newUser.organizationId
                    ? { organizationId: newUser.organizationId, organizationRole: newUser.roleChoice }
                    : {}),
            }
            const created = await createSystemAdminUser(payload)
            setShowCreate(false)
            setNewUser({ name: '', email: '', password: '', roleChoice: 'MEMBER', organizationId: '', accountStatus: 'ACTIVE' })
            setSuccess({ scope: currentScope, message: `Created account for ${created.email}.` })
            await loadUsers(0)
        } catch (err) {
            setError({ scope: currentScope, message: err?.message || 'Unable to create user.' })
        } finally {
            setBusy(false)
        }
    }

    const selectedUser = userId ? users.find((u) => u.id === userId) : null
    const [profileDraft, setProfileDraft] = useState({ userId: '', systemRole: '', accountStatus: '' })
    const activeProfileSystemRole = (profileDraft.userId === currentScope ? profileDraft.systemRole : '') || selectedUser?.systemRole || 'USER'
    const activeProfileAccountStatus = (profileDraft.userId === currentScope ? profileDraft.accountStatus : '') || selectedUser?.accountStatus || 'ACTIVE'

    useEffect(() => {
        if (!success) return undefined
        const timer = window.setTimeout(() => setSuccess(null), 5000)
        return () => window.clearTimeout(timer)
    }, [success])

    async function handleSaveUserProfile(event) {
        event.preventDefault()
        if (!selectedUser || busy) return
        setBusy(true)
        setError(null)
        setSuccess(null)
        try {
            const changes = {
                systemRole: activeProfileSystemRole,
                accountStatus: activeProfileAccountStatus,
            }
            const updated = await updateSystemAdminUser(selectedUser.id, changes)
            setUsers((curr) => curr.map((u) => (u.id === selectedUser.id ? { ...u, ...updated } : u)))
            setSuccess({ scope: currentScope, message: `Updated system role and status for ${selectedUser.email}.` })
        } catch (err) {
            setError({ scope: currentScope, message: err?.message || 'Unable to update user profile.' })
        } finally {
            setBusy(false)
        }
    }

    return (
        <>
            <PageHeader
                title={selectedUser ? selectedUser.name : 'Platform Users'}
                subtitle={selectedUser ? `${selectedUser.email} · ${formatUserRole(selectedUser)}` : 'Global directory across all organizations with status governance.'}
                actions={
                    selectedUser
                        ? <Link to="/platform/users" className="psa-btn psa-btn-secondary">Back to Users</Link>
                        : <button type="button" className="psa-btn psa-btn-primary" onClick={() => setShowCreate((v) => !v)}>{showCreate ? 'Close Form' : '+ Create User'}</button>
                }
            />

            {visibleError && (
                <div className="psa-alert error" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
                    <span>{visibleError}</span>
                    <button
                        type="button"
                        aria-label="Dismiss error"
                        onClick={() => setError(null)}
                        style={{ background: 'none', border: 'none', color: 'inherit', cursor: 'pointer', fontSize: 16, lineHeight: 1, padding: '0 4px' }}
                    >
                        ×
                    </button>
                </div>
            )}
            {visibleSuccess && (
                <div className="psa-alert success" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
                    <span>{visibleSuccess}</span>
                    <button
                        type="button"
                        aria-label="Dismiss message"
                        onClick={() => setSuccess(null)}
                        style={{ background: 'none', border: 'none', color: 'inherit', cursor: 'pointer', fontSize: 16, lineHeight: 1, padding: '0 4px' }}
                    >
                        ×
                    </button>
                </div>
            )}

            {showCreate && !selectedUser && (
                <form className="psa-card" onSubmit={handleCreateUser} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                    <div className="psa-form-grid">
                        <label className="psa-field">Name *<input className="psa-input" required value={newUser.name} onChange={(e) => setNewUser((u) => ({ ...u, name: e.target.value }))} /></label>
                        <label className="psa-field">Email *<input className="psa-input" type="email" required value={newUser.email} onChange={(e) => setNewUser((u) => ({ ...u, email: e.target.value }))} /></label>
                        <label className="psa-field">Password *<input className="psa-input" type="password" minLength={8} required value={newUser.password} onChange={(e) => setNewUser((u) => ({ ...u, password: e.target.value }))} /></label>
                        <label className="psa-field">Role *
                            <select className="psa-select" value={newUser.roleChoice} onChange={(e) => setNewUser((u) => ({ ...u, roleChoice: e.target.value }))}>
                                <option value="ADMIN">Admin</option>
                                <option value="MANAGER">Manager</option>
                                <option value="MEMBER">Developer</option>
                                <option value="VIEWER">Viewer</option>
                                <option value="SUPER_ADMIN">Platform Super Admin</option>
                            </select>
                        </label>
                        {newUser.roleChoice !== 'SUPER_ADMIN' && (
                            <label className="psa-field">Organization *
                                <select
                                    className="psa-select"
                                    required
                                    value={newUser.organizationId}
                                    onChange={(e) => setNewUser((u) => ({ ...u, organizationId: e.target.value }))}
                                >
                                    <option value="">Select organization...</option>
                                    {organizations.map((org) => (
                                        <option key={org.id} value={org.id}>{org.name}</option>
                                    ))}
                                </select>
                            </label>
                        )}
                    </div>
                    <div><button type="submit" className="psa-btn psa-btn-primary" disabled={busy}>Create User</button></div>
                </form>
            )}

            {selectedUser ? (
                <>
                    <section className="psa-card">
                        <div className="psa-stats-grid">
                            <div className="psa-stat-card">
                                <span className="psa-stat-label">Workspace Role</span>
                                <strong>{formatUserRole(selectedUser)}</strong>
                            </div>
                            <div className="psa-stat-card">
                                <span className="psa-stat-label">System Role</span>
                                <strong>{selectedUser.systemRole === 'ADMIN' ? 'Platform Super Admin (ADMIN)' : 'Standard User (USER)'}</strong>
                            </div>
                            <div className="psa-stat-card">
                                <span className="psa-stat-label">Account Status</span>
                                <StatusBadge status={selectedUser.accountStatus} />
                            </div>
                            <div className="psa-stat-card">
                                <span className="psa-stat-label">Last Active</span>
                                <strong>{selectedUser.lastActiveAt ? new Date(selectedUser.lastActiveAt).toLocaleString() : 'Never'}</strong>
                            </div>
                        </div>
                    </section>

                    <div className="psa-grid-2">
                        <form className="psa-card" onSubmit={handleSaveUserProfile} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                            <strong>System Role &amp; Account Status</strong>
                            <label className="psa-field">
                                System Role
                                <select
                                    className="psa-select"
                                    value={activeProfileSystemRole}
                                    onChange={(e) => setProfileDraft((prev) => ({
                                        userId: currentScope,
                                        systemRole: e.target.value,
                                        accountStatus: prev.userId === currentScope ? prev.accountStatus : '',
                                    }))}
                                >
                                    <option value="USER">USER (Organization Member)</option>
                                    <option value="ADMIN">ADMIN (Platform Super Admin)</option>
                                </select>
                            </label>
                            <label className="psa-field">
                                Account Status
                                <select
                                    className="psa-select"
                                    value={activeProfileAccountStatus}
                                    onChange={(e) => setProfileDraft((prev) => ({
                                        userId: currentScope,
                                        systemRole: prev.userId === currentScope ? prev.systemRole : '',
                                        accountStatus: e.target.value,
                                    }))}
                                >
                                    <option value="ACTIVE">ACTIVE</option>
                                    <option value="SUSPENDED">SUSPENDED</option>
                                    <option value="INACTIVE">INACTIVE</option>
                                </select>
                            </label>
                            <div>
                                <button type="submit" className="psa-btn psa-btn-primary" disabled={busy}>
                                    {busy ? 'Saving...' : 'Save System Role & Status'}
                                </button>
                            </div>
                        </form>

                        <section className="psa-card">
                            <strong style={{ display: 'block', marginBottom: 12 }}>Organization Memberships</strong>
                            {(selectedUser.memberships || []).length === 0 ? (
                                <EmptyState title="No organization memberships" description="This user is not assigned to an organization." />
                            ) : (
                                <div className="psa-table-wrap">
                                    <table className="psa-table">
                                        <thead><tr><th>Organization</th><th>Role</th><th>Action</th></tr></thead>
                                        <tbody>
                                            {(selectedUser.memberships || []).map((m) => (
                                                <tr key={m.organizationId}>
                                                    <td><strong>{m.organizationName || m.organizationId}</strong></td>
                                                    <td>{ROLE_LABELS[String(m.role || '').toUpperCase()] || m.role}</td>
                                                    <td><Link to={`/platform/organizations/${m.organizationId}`} className="psa-btn psa-btn-secondary">View Org</Link></td>
                                                </tr>
                                            ))}
                                        </tbody>
                                    </table>
                                </div>
                            )}
                        </section>
                    </div>
                </>
            ) : (
                <section className="psa-card">
                    <form className="psa-filter-bar" onSubmit={(e) => { e.preventDefault(); setDebouncedSearch(search.trim()); loadUsers(0, search) }}>
                        <div style={{ position: 'relative', flex: 1, minWidth: 240, display: 'flex', alignItems: 'center' }}>
                            <svg
                                aria-hidden="true"
                                viewBox="0 0 24 24"
                                fill="none"
                                stroke="currentColor"
                                strokeWidth="2"
                                strokeLinecap="round"
                                strokeLinejoin="round"
                                style={{ position: 'absolute', left: 12, width: 16, height: 16, color: '#697386', pointerEvents: 'none' }}
                            >
                                <circle cx="11" cy="11" r="8" />
                                <path d="m21 21-4.3-4.3" />
                            </svg>
                            <input
                                className="psa-input"
                                type="text"
                                aria-label="Search users"
                                placeholder="Search by name, email, or organization..."
                                value={search}
                                onChange={(e) => setSearch(e.target.value)}
                                style={{ width: '100%', paddingLeft: 36, paddingRight: search ? 34 : 12 }}
                            />
                            {search && (
                                <button
                                    type="button"
                                    aria-label="Clear search"
                                    onClick={() => {
                                        setSearch('')
                                        setDebouncedSearch('')
                                        void loadUsers(0, '')
                                    }}
                                    style={{
                                        position: 'absolute',
                                        right: 8,
                                        background: 'none',
                                        border: 'none',
                                        color: '#697386',
                                        cursor: 'pointer',
                                        fontSize: 16,
                                        lineHeight: 1,
                                        padding: '4px 6px',
                                    }}
                                >
                                    ×
                                </button>
                            )}
                        </div>
                        <select className="psa-select" value={role} onChange={(e) => setRole(e.target.value)}>
                            <option value="">All Roles</option>
                            <option value="ADMIN">Admin</option>
                            <option value="MANAGER">Manager</option>
                            <option value="MEMBER">Developer</option>
                            <option value="VIEWER">Viewer</option>
                        </select>
                        <select className="psa-select" value={accountStatus} onChange={(e) => setAccountStatus(e.target.value)}>
                            <option value="">All Statuses</option>
                            <option value="ACTIVE">Active</option>
                            <option value="SUSPENDED">Suspended</option>
                            <option value="INACTIVE">Inactive</option>
                        </select>
                        <button type="submit" className="psa-btn psa-btn-primary">Search</button>
                        {(search || role || accountStatus) && (
                            <button
                                type="button"
                                className="psa-btn psa-btn-secondary"
                                onClick={() => {
                                    setSearch('')
                                    setDebouncedSearch('')
                                    setRole('')
                                    setAccountStatus('')
                                }}
                            >
                                Reset
                            </button>
                        )}
                    </form>

                    {loading && users.length === 0 ? <LoadingSkeleton rows={5} /> : users.length === 0 ? (
                        <EmptyState title="No users found" description="Try adjusting your search or role filters." />
                    ) : (
                        <>
                            <div className="psa-table-wrap" style={{ opacity: loading ? 0.65 : 1, transition: 'opacity 150ms ease' }}>
                                <table className="psa-table">
                                    <thead>
                                        <tr>
                                            <th>Name</th>
                                            <th>Email</th>
                                            <th>Role</th>
                                            <th>Organizations</th>
                                            <th>Status</th>
                                            <th>Registered</th>
                                            <th>Last Active</th>
                                            <th>Actions</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {users.map((u) => (
                                            <tr key={u.id}>
                                                <td><strong>{u.name}</strong></td>
                                                <td>{u.email}</td>
                                                <td>{formatUserRole(u)}</td>
                                                <td>
                                                    {(u.memberships || []).length > 0
                                                        ? u.memberships.map((m) => m.organizationName || m.organizationId).join(', ')
                                                        : 'None'}
                                                </td>
                                                <td><StatusBadge status={u.accountStatus || 'ACTIVE'} /></td>
                                                <td>{new Date(u.createdAt).toLocaleDateString()}</td>
                                                <td>{u.lastActiveAt ? new Date(u.lastActiveAt).toLocaleDateString() : 'Never'}</td>
                                                <td>
                                                    <div className="psa-actions-row">
                                                        <Link to={`/platform/users/${u.id}`} className="psa-btn psa-btn-secondary">Details</Link>
                                                        <button
                                                            type="button"
                                                            className={`psa-btn ${u.accountStatus === 'ACTIVE' ? 'psa-btn-danger' : 'psa-btn-primary'}`}
                                                            onClick={() => setConfirmUser(u)}
                                                        >
                                                            {u.accountStatus === 'ACTIVE' ? 'Suspend' : 'Reactivate'}
                                                        </button>
                                                    </div>
                                                </td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                            <Pagination total={total} limit={limit} offset={offset} onPageChange={(o) => loadUsers(o)} />
                        </>
                    )}
                </section>
            )}

            <ConfirmationModal
                open={Boolean(confirmUser)}
                title={confirmUser?.accountStatus === 'ACTIVE' ? 'Suspend User Account' : 'Reactivate User Account'}
                message={`Are you sure you want to ${confirmUser?.accountStatus === 'ACTIVE' ? 'suspend' : 'reactivate'} ${confirmUser?.email}?`}
                confirmLabel={confirmUser?.accountStatus === 'ACTIVE' ? 'Suspend' : 'Reactivate'}
                danger={confirmUser?.accountStatus === 'ACTIVE'}
                busy={busy}
                onConfirm={handleConfirmToggle}
                onCancel={() => setConfirmUser(null)}
            />
        </>
    )
}
