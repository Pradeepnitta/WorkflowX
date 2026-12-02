import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import {
    createOrganizationUser,
    getOrganizationAuditLogs,
    getOrganizationMembers,
    getOrganizations,
    inviteOrganizationMember,
    removeOrganizationMember,
    updateOrganization,
    updateOrganizationMemberRole,
} from '../services/organizationService.js'
import {
    addProjectMember,
    createProject,
    deleteProject,
    getProjects,
    updateProject,
} from '../services/projectService.js'
import {
    addTeamMember,
    createTeam,
    getTeams,
    removeTeamMember,
    updateTeam,
} from '../services/teamService.js'
import { getOverview } from '../services/analyticsService.js'
import { authenticatedRequest, getAccessToken } from '../services/authService.js'
import { connectSocket } from '../services/socketService.js'
import { getUserInitials } from '../constants/avatarOptions.js'
import {
    getDueDateMin,
    getStartDateMin,
    toDateInputValue,
    validateDateRange,
} from '../utils/dateUtils.js'
import '../App.css'
import './AdminPage.css'

const ROLES = ['ADMIN', 'MANAGER', 'MEMBER', 'VIEWER']
const PAGE_SIZE = 10
const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

const PERMISSIONS_MATRIX = [
    { action: 'Manage organization members', admin: true, manager: false, developer: false, viewer: false },
    { action: 'Assign & update user roles', admin: true, manager: false, developer: false, viewer: false },
    { action: 'Update workspace settings & security', admin: true, manager: false, developer: false, viewer: false },
    { action: 'View organization audit logs', admin: true, manager: false, developer: false, viewer: false },
    { action: 'Create & delete projects', admin: true, manager: true, developer: false, viewer: false },
    { action: 'Create & manage teams/squads', admin: true, manager: true, developer: false, viewer: false },
    { action: 'Create official tasks & assign work', admin: true, manager: true, developer: false, viewer: false },
    { action: 'Submit tasks for review', admin: true, manager: true, developer: true, viewer: false },
    { action: 'Comment on tasks & projects', admin: true, manager: true, developer: true, viewer: false },
    { action: 'View projects, teams & tasks', admin: true, manager: true, developer: true, viewer: true },
]

function formatDate(value) {
    if (!value) return '—'
    const d = new Date(value)
    if (Number.isNaN(d.getTime())) return '—'
    return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })
}

export default function AdminPage({ initialTab = 'users' }) {
    const navigate = useNavigate()

    const [organizations, setOrganizations] = useState([])
    const organizationsRef = useRef([])
    useEffect(() => {
        organizationsRef.current = organizations
    }, [organizations])
    const [organizationId, setOrganizationId] = useState('')
    const [members, setMembers] = useState([])
    const [projects, setProjects] = useState([])
    const [teams, setTeams] = useState([])
    const [overview, setOverview] = useState(null)
    const [activeTab, setActiveTab] = useState(initialTab)

    // Users tab filters & pagination
    const [searchQuery, setSearchQuery] = useState('')
    const [roleFilter, setRoleFilter] = useState('ALL')
    const [statusFilter, setStatusFilter] = useState('ALL')
    const [userSort, setUserSort] = useState('NAME')
    const [userPage, setUserPage] = useState(1)
    const [selectedUser, setSelectedUser] = useState(null)

    // Invite & Create User forms
    const [inviteEmail, setInviteEmail] = useState('')
    const [inviteRole, setInviteRole] = useState('MEMBER')
    const [createUserName, setCreateUserName] = useState('')
    const [createUserEmail, setCreateUserEmail] = useState('')
    const [createUserPassword, setCreateUserPassword] = useState('')
    const [createUserRole, setCreateUserRole] = useState('MEMBER')
    const [createUserStatus, setCreateUserStatus] = useState('ACTIVE')

    // Teams tab filters & forms
    const [teamSearch, setTeamSearch] = useState('')
    const [newTeamName, setNewTeamName] = useState('')
    const [newTeamDesc, setNewTeamDesc] = useState('')
    const [editingTeam, setEditingTeam] = useState(null)
    const [teamMemberToAdd, setTeamMemberToAdd] = useState('')

    // Projects tab filters & forms
    const [projectSearch, setProjectSearch] = useState('')
    const [projectStatusFilter, setProjectStatusFilter] = useState('ALL')
    const [projectPriorityFilter, setProjectPriorityFilter] = useState('ALL')
    const [newProjName, setNewProjName] = useState('')
    const [newProjDesc, setNewProjDesc] = useState('')
    const [newProjStartDate, setNewProjStartDate] = useState('')
    const [newProjDueDate, setNewProjDueDate] = useState('')
    const [newProjTeamId, setNewProjTeamId] = useState('')
    const [editingProject, setEditingProject] = useState(null)
    const [projectManagerToAdd, setProjectManagerToAdd] = useState('')

    // Org settings
    const [orgName, setOrgName] = useState('')
    const [orgDescription, setOrgDescription] = useState('')

    // Audit Logs
    const [auditLogs, setAuditLogs] = useState([])
    const [auditTotal, setAuditTotal] = useState(0)
    const [auditOffset, setAuditOffset] = useState(0)
    const [auditSearch, setAuditSearch] = useState('')
    const [auditAction, setAuditAction] = useState('')
    const [auditLoading, setAuditLoading] = useState(false)

    // Confirmation modals
    const [pendingRoleChange, setPendingRoleChange] = useState(null)
    const [pendingDeleteUser, setPendingDeleteUser] = useState(null)
    const [pendingDeleteTeam, setPendingDeleteTeam] = useState(null)
    const [pendingDeleteProject, setPendingDeleteProject] = useState(null)

    const [isLoading, setIsLoading] = useState(true)
    const [isActionBusy, setIsActionBusy] = useState(false)
    const [error, setError] = useState('')
    const [successMessage, setSuccessMessage] = useState('')

    const loadWorkspace = useCallback(async (orgId, orgList = []) => {
        if (!orgId) return
        try {
            const [loadedMembers, loadedProjects, loadedTeams, loadedOverview] = await Promise.all([
                getOrganizationMembers(orgId),
                getProjects(orgId),
                getTeams(orgId),
                getOverview(orgId).catch(() => null),
            ])
            const selectedOrg = orgList.find((o) => o.id === orgId)
            if (selectedOrg) {
                setOrgName(selectedOrg.name || '')
                setOrgDescription(selectedOrg.description || '')
            }
            setMembers(Array.isArray(loadedMembers) ? loadedMembers : [])
            setProjects(Array.isArray(loadedProjects) ? loadedProjects : [])
            setTeams(Array.isArray(loadedTeams) ? loadedTeams : [])
            setOverview(loadedOverview)
            setError('')
        } catch (err) {
            setError(err.message || 'Unable to load workspace admin data.')
        } finally {
            setIsLoading(false)
        }
    }, [])

    const loadAuditLogs = useCallback(async (orgId, nextOffset = 0) => {
        if (!orgId) return
        setAuditLoading(true)
        try {
            const res = await getOrganizationAuditLogs(orgId, {
                search: auditSearch.trim(),
                action: auditAction,
                limit: 20,
                offset: nextOffset,
            })
            setAuditLogs(res?.logs || [])
            setAuditTotal(Number(res?.total || 0))
            setAuditOffset(nextOffset)
        } catch (err) {
            setError(err.message || 'Unable to load audit logs.')
        } finally {
            setAuditLoading(false)
        }
    }, [auditAction, auditSearch])

    useEffect(() => {
        getOrganizations()
            .then((orgs) => {
                const rolePriority = { ADMIN: 0, MANAGER: 1, MEMBER: 2, VIEWER: 3 }
                const list = [...(Array.isArray(orgs) ? orgs : [])].sort((a, b) => (
                    (rolePriority[String(a.role || '').toUpperCase()] ?? 4)
                    - (rolePriority[String(b.role || '').toUpperCase()] ?? 4)
                ))
                setOrganizations(list)
                if (list.length > 0) {
                    setOrganizationId(list[0].id)
                } else {
                    setIsLoading(false)
                }
            })
            .catch((err) => {
                setError(err.message || 'Unable to load organizations.')
                setIsLoading(false)
            })
    }, [])

    useEffect(() => {
        if (!organizationId) return
        let current = true
        Promise.all([
            getOrganizationMembers(organizationId),
            getProjects(organizationId),
            getTeams(organizationId),
            getOverview(organizationId).catch(() => null),
        ])
            .then(([loadedMembers, loadedProjects, loadedTeams, loadedOverview]) => {
                if (!current) return
                const selectedOrg = organizationsRef.current.find((o) => o.id === organizationId)
                if (selectedOrg) {
                    setOrgName(selectedOrg.name || '')
                    setOrgDescription(selectedOrg.description || '')
                }
                setMembers(Array.isArray(loadedMembers) ? loadedMembers : [])
                setProjects(Array.isArray(loadedProjects) ? loadedProjects : [])
                setTeams(Array.isArray(loadedTeams) ? loadedTeams : [])
                setOverview(loadedOverview)
                setError('')
            })
            .catch((err) => {
                if (current) setError(err.message || 'Unable to load workspace admin data.')
            })
            .finally(() => {
                if (current) setIsLoading(false)
            })
        return () => {
            current = false
        }
    }, [organizationId])

    useEffect(() => {
        if (!organizationId) return
        const socket = connectSocket(getAccessToken())
        if (!socket) return
        const syncAll = () => {
            loadWorkspace(organizationId, organizations)
        }
        const events = [
            'project:created',
            'project:updated',
            'project:archived',
            'project:deleted',
            'project:member_added',
            'project:member-added',
            'project:member_removed',
            'project:member-removed',
            'organization:member-added',
            'organization:member-updated',
            'organization:member-removed',
            'organization:updated',
            'member:added',
            'member:updated',
            'member:removed',
            'team:created',
            'team:updated',
            'team:deleted',
        ]
        events.forEach((evt) => socket.on(evt, syncAll))
        return () => {
            events.forEach((evt) => socket.off(evt, syncAll))
        }
    }, [organizationId, organizations, loadWorkspace])

    useEffect(() => {
        if (!successMessage) return
        const timer = setTimeout(() => setSuccessMessage(''), 4500)
        return () => clearTimeout(timer)
    }, [successMessage])

    const activeOrg = organizations.find((o) => o.id === organizationId) || null
    const userRole = String(activeOrg?.role || 'MEMBER').toUpperCase()
    const isAdmin = userRole === 'ADMIN'

    // Filtered & Paginated Users
    const filteredMembers = useMemo(() => {
        const q = searchQuery.trim().toLowerCase()
        const list = members.filter((m) => {
            if (roleFilter !== 'ALL' && String(m.role || '').toUpperCase() !== roleFilter) return false
            if (statusFilter !== 'ALL' && String(m.accountStatus || 'ACTIVE').toUpperCase() !== statusFilter) return false
            if (q) {
                return [m.name, m.email, m.role].some((v) => String(v || '').toLowerCase().includes(q))
            }
            return true
        })
        return [...list].sort((a, b) => {
            if (userSort === 'ROLE') return String(a.role || '').localeCompare(String(b.role || ''))
            if (userSort === 'JOINED') return new Date(b.joinedAt || 0) - new Date(a.joinedAt || 0)
            return String(a.name || a.email || '').localeCompare(String(b.name || b.email || ''))
        })
    }, [members, searchQuery, roleFilter, statusFilter, userSort])

    const totalUserPages = Math.max(1, Math.ceil(filteredMembers.length / PAGE_SIZE))
    const safeUserPage = Math.min(userPage, totalUserPages)
    const paginatedMembers = filteredMembers.slice((safeUserPage - 1) * PAGE_SIZE, safeUserPage * PAGE_SIZE)

    // Filtered Teams
    const filteredTeams = useMemo(() => {
        const q = teamSearch.trim().toLowerCase()
        if (!q) return teams
        return teams.filter((t) => (
            [t.name, t.description].some((v) => String(v || '').toLowerCase().includes(q))
        ))
    }, [teams, teamSearch])

    // Filtered Projects
    const filteredProjects = useMemo(() => {
        const q = projectSearch.trim().toLowerCase()
        return projects.filter((p) => {
            if (projectStatusFilter !== 'ALL' && p.status !== projectStatusFilter) return false
            if (projectPriorityFilter !== 'ALL' && p.priority !== projectPriorityFilter) return false
            if (q) {
                return [p.name, p.key, p.description, p.lead].some((v) => String(v || '').toLowerCase().includes(q))
            }
            return true
        })
    }, [projects, projectSearch, projectStatusFilter, projectPriorityFilter])

    // Role change
    async function executeRoleChange(targetUserId, newRole) {
        if (!isAdmin) {
            setError('Admin permission required: Only organization administrators can change roles.')
            return
        }
        setError('')
        setSuccessMessage('')
        try {
            await updateOrganizationMemberRole(organizationId, targetUserId, newRole)
            setMembers((prev) => prev.map((m) => ((m.userId || m.id) === targetUserId ? { ...m, role: newRole } : m)))
            if (selectedUser && (selectedUser.userId || selectedUser.id) === targetUserId) {
                setSelectedUser((prev) => (prev ? { ...prev, role: newRole } : null))
            }
            setSuccessMessage(`Updated role to ${newRole}.`)
        } catch (err) {
            setError(err.message || 'Unable to update role.')
        }
    }

    function handleRoleSelectChange(member, nextRole) {
        const targetUserId = member.userId || member.id
        if (member.role === nextRole) return
        if (nextRole === 'ADMIN' || member.role === 'ADMIN') {
            setPendingRoleChange({
                userId: targetUserId,
                name: member.name || member.email,
                fromRole: member.role,
                toRole: nextRole,
            })
            return
        }
        executeRoleChange(targetUserId, nextRole)
    }

    // Remove Member
    async function confirmExecuteRemoveMember() {
        if (!pendingDeleteUser || isActionBusy) return
        const { id: targetUserId, name: memberName } = pendingDeleteUser
        setIsActionBusy(true)
        setError('')
        try {
            await removeOrganizationMember(organizationId, targetUserId)
            setMembers((prev) => prev.filter((m) => (m.userId || m.id) !== targetUserId))
            if (selectedUser && (selectedUser.userId || selectedUser.id) === targetUserId) {
                setSelectedUser(null)
            }
            setPendingDeleteUser(null)
            setSuccessMessage(`Removed "${memberName}" from the organization.`)
        } catch (err) {
            setError(err.message || 'Unable to remove member.')
        } finally {
            setIsActionBusy(false)
        }
    }

    // Invite Member
    async function handleInviteSubmit(event) {
        event.preventDefault()
        if (!isAdmin || isActionBusy || !inviteEmail.trim()) return
        if (!uuidPattern.test(organizationId)) {
            setError('Select a saved organization first.')
            return
        }
        setIsActionBusy(true)
        setError('')
        try {
            await inviteOrganizationMember(organizationId, { email: inviteEmail.trim(), role: inviteRole })
            await loadWorkspace(organizationId, organizations)
            setSuccessMessage(`Invitation sent to ${inviteEmail.trim()} as ${inviteRole}.`)
            setInviteEmail('')
        } catch (err) {
            setError(err.message || 'Unable to send invitation.')
        } finally {
            setIsActionBusy(false)
        }
    }

    // Create User Directly
    async function handleCreateUserSubmit(event) {
        event.preventDefault()
        if (!isAdmin || isActionBusy) return
        setIsActionBusy(true)
        setError('')
        try {
            await createOrganizationUser(organizationId, {
                name: createUserName.trim(),
                email: createUserEmail.trim(),
                password: createUserPassword,
                role: createUserRole,
                accountStatus: createUserStatus,
            })
            await loadWorkspace(organizationId, organizations)
            setSuccessMessage(`Created user ${createUserEmail.trim()} (${createUserRole}).`)
            setCreateUserName('')
            setCreateUserEmail('')
            setCreateUserPassword('')
            setCreateUserRole('MEMBER')
            setCreateUserStatus('ACTIVE')
        } catch (err) {
            setError(err.message || 'Unable to create user.')
        } finally {
            setIsActionBusy(false)
        }
    }

    // Team Actions
    async function handleCreateTeamSubmit(event) {
        event.preventDefault()
        if (!newTeamName.trim() || isActionBusy) return
        setIsActionBusy(true)
        setError('')
        try {
            await createTeam({
                name: newTeamName.trim(),
                description: newTeamDesc.trim() || null,
                organizationId,
            })
            await loadWorkspace(organizationId, organizations)
            setSuccessMessage(`Created team "${newTeamName.trim()}".`)
            setNewTeamName('')
            setNewTeamDesc('')
        } catch (err) {
            setError(err.message || 'Unable to create team.')
        } finally {
            setIsActionBusy(false)
        }
    }

    async function handleSaveEditTeam(event) {
        event.preventDefault()
        if (!editingTeam || isActionBusy) return
        setIsActionBusy(true)
        setError('')
        try {
            const updated = await updateTeam(editingTeam.id, {
                name: editingTeam.name,
                description: editingTeam.description,
            })
            setTeams((prev) => prev.map((t) => (t.id === editingTeam.id ? { ...t, ...updated } : t)))
            setEditingTeam(null)
            setSuccessMessage(`Updated team "${updated.name}".`)
        } catch (err) {
            setError(err.message || 'Unable to update team.')
        } finally {
            setIsActionBusy(false)
        }
    }

    async function handleAddMemberToTeam(teamId) {
        if (!teamMemberToAdd || isActionBusy) return
        setError('')
        try {
            await addTeamMember(teamId, teamMemberToAdd)
            const refreshedTeams = await getTeams(organizationId)
            const list = Array.isArray(refreshedTeams) ? refreshedTeams : []
            setTeams(list)
            const updated = list.find((t) => t.id === teamId)
            if (updated) setEditingTeam(updated)
            setTeamMemberToAdd('')
            setSuccessMessage('Added member to team.')
        } catch (err) {
            setError(err.message || 'Unable to add team member.')
        }
    }

    async function handleRemoveMemberFromTeam(teamId, memberUserId) {
        setError('')
        try {
            await removeTeamMember(teamId, memberUserId)
            const refreshedTeams = await getTeams(organizationId)
            const list = Array.isArray(refreshedTeams) ? refreshedTeams : []
            setTeams(list)
            const updated = list.find((t) => t.id === teamId)
            if (updated) setEditingTeam(updated)
            setSuccessMessage('Removed member from team.')
        } catch (err) {
            setError(err.message || 'Unable to remove team member.')
        }
    }

    async function confirmExecuteDeleteTeam() {
        if (!pendingDeleteTeam || isActionBusy) return
        setIsActionBusy(true)
        setError('')
        try {
            await authenticatedRequest(`/api/teams/${pendingDeleteTeam.id}`, { method: 'DELETE' })
            const deletedName = pendingDeleteTeam.name
            setTeams((prev) => prev.filter((t) => t.id !== pendingDeleteTeam.id))
            setPendingDeleteTeam(null)
            setSuccessMessage(`Deleted team "${deletedName}".`)
        } catch (err) {
            setError(err.message || 'Unable to delete team.')
        } finally {
            setIsActionBusy(false)
        }
    }

    // Project Actions
    async function handleCreateProjectSubmit(event) {
        event.preventDefault()
        if (!newProjName.trim() || isActionBusy) return
        const dateError = validateDateRange({
            startDate: newProjStartDate,
            dueDate: newProjDueDate,
            isEditing: false,
        })
        if (dateError) {
            setError(dateError)
            return
        }
        setIsActionBusy(true)
        setError('')
        try {
            await createProject({
                name: newProjName.trim(),
                description: newProjDesc.trim() || null,
                organizationId,
                status: 'ACTIVE',
                priority: 'MEDIUM',
                startDate: newProjStartDate || null,
                dueDate: newProjDueDate || null,
                teamId: newProjTeamId || null,
            })
            await loadWorkspace(organizationId, organizations)
            setSuccessMessage(`Created project "${newProjName.trim()}".`)
            setNewProjName('')
            setNewProjDesc('')
            setNewProjStartDate('')
            setNewProjDueDate('')
            setNewProjTeamId('')
        } catch (err) {
            setError(err.message || 'Unable to create project.')
        } finally {
            setIsActionBusy(false)
        }
    }

    async function handleSaveEditProject(event) {
        event.preventDefault()
        if (!editingProject || isActionBusy) return
        const dateError = validateDateRange({
            startDate: editingProject.startDate || '',
            dueDate: editingProject.dueDate || '',
            isEditing: true,
            initialStartDate: editingProject._initialStartDate || '',
            initialDueDate: editingProject._initialDueDate || '',
        })
        if (dateError) {
            setError(dateError)
            return
        }
        setIsActionBusy(true)
        setError('')
        try {
            const updated = await updateProject(editingProject.id, {
                name: editingProject.name,
                description: editingProject.description,
                status: editingProject.status,
                priority: editingProject.priority,
                teamId: editingProject.teamId || null,
                startDate: editingProject.startDate || null,
                dueDate: editingProject.dueDate || null,
            })
            if (projectManagerToAdd) {
                await addProjectMember(editingProject.id, projectManagerToAdd)
            }
            await loadWorkspace(organizationId, organizations)
            setEditingProject(null)
            setProjectManagerToAdd('')
            setSuccessMessage(`Updated project "${updated.name}".`)
        } catch (err) {
            setError(err.message || 'Unable to update project.')
        } finally {
            setIsActionBusy(false)
        }
    }

    async function handleArchiveProject(project) {
        const nextStatus = project.status === 'ARCHIVED' ? 'ACTIVE' : 'ARCHIVED'
        setError('')
        try {
            await updateProject(project.id, { status: nextStatus })
            await loadWorkspace(organizationId, organizations)
            setSuccessMessage(`${nextStatus === 'ARCHIVED' ? 'Archived' : 'Restored'} "${project.name}".`)
        } catch (err) {
            setError(err.message || 'Unable to update project status.')
        }
    }

    async function confirmExecuteDeleteProject() {
        if (!pendingDeleteProject || isActionBusy) return
        setIsActionBusy(true)
        setError('')
        try {
            await deleteProject(pendingDeleteProject.id)
            const deletedName = pendingDeleteProject.name
            setProjects((prev) => prev.filter((p) => p.id !== pendingDeleteProject.id))
            setPendingDeleteProject(null)
            setSuccessMessage(`Deleted project "${deletedName}".`)
        } catch (err) {
            setError(err.message || 'Unable to delete project.')
        } finally {
            setIsActionBusy(false)
        }
    }

    // Org Settings
    async function handleSaveOrgSettings(event) {
        event.preventDefault()
        if (!isAdmin || isActionBusy) return
        setIsActionBusy(true)
        setError('')
        try {
            const updated = await updateOrganization(organizationId, {
                name: orgName.trim(),
                description: orgDescription.trim() || null,
            })
            setOrganizations((prev) => prev.map((o) => (o.id === organizationId ? { ...o, ...updated } : o)))
            setSuccessMessage('Organization settings saved.')
        } catch (err) {
            setError(err.message || 'Unable to update organization settings.')
        } finally {
            setIsActionBusy(false)
        }
    }

    const totalUsersCount = overview?.userCounts?.total ?? members.length
    const adminsCount = overview?.userCounts?.admins ?? members.filter((m) => m.role === 'ADMIN').length
    const managersCount = overview?.userCounts?.managers ?? members.filter((m) => m.role === 'MANAGER').length
    const devsCount = overview?.userCounts?.developers ?? members.filter((m) => m.role === 'MEMBER').length
    const activeProjectsCount = overview?.activeProjects ?? projects.filter((p) => p.status === 'ACTIVE').length
    const completedProjectsCount = projects.filter((p) => p.status === 'COMPLETED').length
    const pendingTasksCount = overview
        ? ((overview.pendingTasks || 0) + (overview.inProgressTasks || 0) + (overview.tasksUnderReview || 0))
        : projects.reduce((acc, p) => acc + (p.tasksSummary?.todo || 0) + (p.tasksSummary?.inProgress || 0) + (p.tasksSummary?.review || 0), 0)
    const completedTasksCount = overview?.completedTasks ?? projects.reduce((acc, p) => acc + (p.tasksSummary?.completed || 0), 0)
    const overdueTasksCount = overview?.overdueTasks ?? projects.reduce((acc, p) => acc + (p.tasksSummary?.overdue || 0), 0)

    return (
        <div className="admin-page">
            {/* Header */}
            <header className="admin-header">
                <div className="admin-header-left">
                    <div className="admin-eyebrow-row">
                        <span className="admin-eyebrow">ADMINISTRATION · GOVERNANCE</span>
                        <span className="admin-role-pill">Role: {userRole}</span>
                    </div>
                    <h1 className="admin-title">Workspace Admin Console</h1>
                    <p className="admin-subtitle">
                        Central control center for users, RBAC permissions, teams, global projects, and audit compliance.
                    </p>
                </div>

                <div className="admin-header-actions">
                    {organizations.length > 1 && (
                        <select
                            className="admin-select"
                            value={organizationId}
                            onChange={(e) => setOrganizationId(e.target.value)}
                            aria-label="Select workspace organization"
                        >
                            {organizations.map((org) => (
                                <option key={org.id} value={org.id}>
                                    {org.name} ({org.role})
                                </option>
                            ))}
                        </select>
                    )}
                    <button
                        type="button"
                        className="admin-btn-secondary"
                        onClick={() => loadWorkspace(organizationId, organizations)}
                    >
                        Refresh
                    </button>
                    <button type="button" className="admin-btn-secondary" onClick={() => navigate('/analytics')}>
                        Analytics
                    </button>
                    <button type="button" className="admin-btn-primary" onClick={() => navigate('/projects')}>
                        Global Projects
                    </button>
                </div>
            </header>

            {/* Feedback / Error */}
            {successMessage && (
                <div className="admin-banner admin-banner-success" role="status">
                    <span>{successMessage}</span>
                    <button type="button" className="admin-banner-btn" onClick={() => setSuccessMessage('')}>
                        Dismiss
                    </button>
                </div>
            )}
            {error && (
                <div className="admin-banner admin-banner-error" role="alert">
                    <span>{error}</span>
                    <button
                        type="button"
                        className="admin-banner-btn"
                        onClick={() => loadWorkspace(organizationId, organizations)}
                    >
                        Retry
                    </button>
                </div>
            )}

            {/* 6 Clickable KPI Stat Cards */}
            {isLoading ? (
                <div className="admin-kpi-grid">
                    {[1, 2, 3, 4, 5, 6].map((idx) => (
                        <div key={idx} className="admin-skeleton" style={{ height: 92 }} />
                    ))}
                </div>
            ) : (
                <section className="admin-kpi-grid" aria-label="Workspace statistics">
                    <button type="button" className="admin-kpi-card" onClick={() => setActiveTab('users')}>
                        <span className="admin-kpi-label">Total Users</span>
                        <span className="admin-kpi-value">{totalUsersCount}</span>
                        <span className="admin-kpi-sub">{adminsCount}A · {managersCount}M · {devsCount}D</span>
                    </button>
                    <button type="button" className="admin-kpi-card" onClick={() => setActiveTab('projects')}>
                        <span className="admin-kpi-label">Projects</span>
                        <span className="admin-kpi-value">{overview?.projects ?? projects.length}</span>
                        <span className="admin-kpi-sub">{activeProjectsCount} active · {completedProjectsCount} done</span>
                    </button>
                    <button type="button" className="admin-kpi-card" onClick={() => setActiveTab('teams')}>
                        <span className="admin-kpi-label">Teams</span>
                        <span className="admin-kpi-value">{overview?.totalTeams ?? teams.length}</span>
                        <span className="admin-kpi-sub">Active squads</span>
                    </button>
                    <button type="button" className="admin-kpi-card" onClick={() => navigate('/tasks')}>
                        <span className="admin-kpi-label">Pending Tasks</span>
                        <span className="admin-kpi-value">{pendingTasksCount}</span>
                        <span className="admin-kpi-sub">Todo, active & review</span>
                    </button>
                    <button type="button" className="admin-kpi-card" onClick={() => navigate('/analytics')}>
                        <span className="admin-kpi-label">Completed Tasks</span>
                        <span className="admin-kpi-value">{completedTasksCount}</span>
                        <span className="admin-kpi-sub">Delivered work</span>
                    </button>
                    <button type="button" className="admin-kpi-card" onClick={() => navigate('/tasks')}>
                        <span className="admin-kpi-label">Overdue Tasks</span>
                        <span className={`admin-kpi-value ${overdueTasksCount > 0 ? 'danger' : ''}`}>
                            {overdueTasksCount}
                        </span>
                        <span className="admin-kpi-sub">Needs attention</span>
                    </button>
                </section>
            )}

            {/* Tabs */}
            <nav className="admin-tabs-bar" aria-label="Admin sections">
                {[
                    { id: 'users', label: `Users & Access (${members.length})` },
                    { id: 'roles', label: 'Roles & Permissions' },
                    { id: 'teams', label: `Teams & Squads (${teams.length})` },
                    { id: 'projects', label: `Global Projects (${projects.length})` },
                    { id: 'settings', label: 'Org Settings' },
                    { id: 'logs', label: 'Audit Logs' },
                ].map((tab) => (
                    <button
                        key={tab.id}
                        type="button"
                        className={`admin-tab-btn ${activeTab === tab.id ? 'active' : ''}`}
                        onClick={() => {
                            setActiveTab(tab.id)
                            if (tab.id === 'logs' && organizationId && isAdmin) {
                                loadAuditLogs(organizationId, 0)
                            }
                        }}
                    >
                        {tab.label}
                    </button>
                ))}
            </nav>

            {/* Tab 1: Users & Access */}
            {activeTab === 'users' && (
                <section className="admin-split-layout">
                    <div className="admin-card">
                        <div className="admin-card-header">
                            <div>
                                <h2 className="admin-card-title">Organization Users</h2>
                                <p className="admin-card-desc">
                                    Search, filter, inspect details, update roles, and manage workspace access.
                                </p>
                            </div>
                            <span className="admin-count-pill">{filteredMembers.length} users</span>
                        </div>

                        <div className="admin-toolbar">
                            <input
                                type="search"
                                className="admin-input grow"
                                placeholder="Search by name or email..."
                                value={searchQuery}
                                onChange={(e) => {
                                    setSearchQuery(e.target.value)
                                    setUserPage(1)
                                }}
                            />
                            <select
                                className="admin-input"
                                value={roleFilter}
                                onChange={(e) => {
                                    setRoleFilter(e.target.value)
                                    setUserPage(1)
                                }}
                                aria-label="Filter by role"
                            >
                                <option value="ALL">All Roles</option>
                                {ROLES.map((r) => <option key={r} value={r}>{r}</option>)}
                            </select>
                            <select
                                className="admin-input"
                                value={statusFilter}
                                onChange={(e) => {
                                    setStatusFilter(e.target.value)
                                    setUserPage(1)
                                }}
                                aria-label="Filter by status"
                            >
                                <option value="ALL">All Statuses</option>
                                <option value="ACTIVE">Active</option>
                                <option value="INACTIVE">Inactive</option>
                                <option value="SUSPENDED">Suspended</option>
                            </select>
                            <select
                                className="admin-input"
                                value={userSort}
                                onChange={(e) => setUserSort(e.target.value)}
                                aria-label="Sort users"
                            >
                                <option value="NAME">Sort: Name</option>
                                <option value="ROLE">Sort: Role</option>
                                <option value="JOINED">Sort: Recently Joined</option>
                            </select>
                        </div>

                        <div className="admin-table-wrap">
                            <table className="admin-table">
                                <thead>
                                    <tr>
                                        <th>User</th>
                                        <th>Status</th>
                                        <th>Role</th>
                                        <th>Joined</th>
                                        <th style={{ textAlign: 'right' }}>Actions</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {paginatedMembers.length === 0 ? (
                                        <tr>
                                            <td colSpan={5} style={{ textAlign: 'center', color: 'var(--muted)', padding: 28 }}>
                                                No matching users found.
                                            </td>
                                        </tr>
                                    ) : paginatedMembers.map((member) => {
                                        const uid = member.userId || member.id
                                        const status = String(member.accountStatus || 'ACTIVE').toUpperCase()
                                        return (
                                            <tr key={uid}>
                                                <td>
                                                    <div className="admin-user-cell">
                                                        <span className="admin-avatar">
                                                            {getUserInitials(member.name || member.email || 'U')}
                                                        </span>
                                                        <div>
                                                            <div style={{ fontWeight: 600 }}>{member.name || 'Unnamed User'}</div>
                                                            <div style={{ fontSize: 12, color: 'var(--muted)' }}>{member.email}</div>
                                                        </div>
                                                    </div>
                                                </td>
                                                <td>
                                                    <span className={`admin-badge ${status.toLowerCase()}`}>{status}</span>
                                                </td>
                                                <td>
                                                    <select
                                                        className="admin-input"
                                                        style={{ height: 30, fontSize: 12 }}
                                                        disabled={!isAdmin}
                                                        value={member.role}
                                                        onChange={(e) => handleRoleSelectChange(member, e.target.value)}
                                                        aria-label={`Role for ${member.name || member.email}`}
                                                    >
                                                        {ROLES.map((r) => <option key={r} value={r}>{r}</option>)}
                                                    </select>
                                                </td>
                                                <td style={{ color: 'var(--muted)', fontSize: 12 }}>{formatDate(member.joinedAt)}</td>
                                                <td style={{ textAlign: 'right' }}>
                                                    <div style={{ display: 'inline-flex', gap: 6 }}>
                                                        <button
                                                            type="button"
                                                            className="admin-btn-secondary"
                                                            style={{ height: 30, padding: '0 10px', fontSize: 12 }}
                                                            onClick={() => setSelectedUser(member)}
                                                        >
                                                            Details
                                                        </button>
                                                        {isAdmin && (
                                                            <button
                                                                type="button"
                                                                className="admin-btn-secondary"
                                                                style={{ height: 30, padding: '0 10px', fontSize: 12, color: '#dc2626' }}
                                                                onClick={() => setPendingDeleteUser({ id: uid, name: member.name || member.email })}
                                                            >
                                                                Remove
                                                            </button>
                                                        )}
                                                    </div>
                                                </td>
                                            </tr>
                                        )
                                    })}
                                </tbody>
                            </table>
                        </div>

                        <div className="admin-pagination">
                            <span>
                                Page {safeUserPage} of {totalUserPages} ({filteredMembers.length} total)
                            </span>
                            <div style={{ display: 'flex', gap: 8 }}>
                                <button
                                    type="button"
                                    className="admin-btn-secondary"
                                    style={{ height: 30, padding: '0 10px', fontSize: 12 }}
                                    disabled={safeUserPage <= 1}
                                    onClick={() => setUserPage((p) => Math.max(1, p - 1))}
                                >
                                    Previous
                                </button>
                                <button
                                    type="button"
                                    className="admin-btn-secondary"
                                    style={{ height: 30, padding: '0 10px', fontSize: 12 }}
                                    disabled={safeUserPage >= totalUserPages}
                                    onClick={() => setUserPage((p) => Math.min(totalUserPages, p + 1))}
                                >
                                    Next
                                </button>
                            </div>
                        </div>
                    </div>

                    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
                        <div className="admin-card">
                            <div>
                                <h3 className="admin-card-title">Invite Member</h3>
                                <p className="admin-card-desc">Send a workspace invitation with an assigned role.</p>
                            </div>
                            <form className="admin-form" onSubmit={handleInviteSubmit}>
                                <div className="admin-field">
                                    <label htmlFor="admin-invite-email">Email Address</label>
                                    <input
                                        id="admin-invite-email"
                                        type="email"
                                        required
                                        value={inviteEmail}
                                        onChange={(e) => setInviteEmail(e.target.value)}
                                        placeholder="colleague@company.com"
                                    />
                                </div>
                                <div className="admin-field">
                                    <label htmlFor="admin-invite-role">Role</label>
                                    <select
                                        id="admin-invite-role"
                                        value={inviteRole}
                                        onChange={(e) => setInviteRole(e.target.value)}
                                    >
                                        {ROLES.map((r) => <option key={r} value={r}>{r}</option>)}
                                    </select>
                                </div>
                                <button type="submit" className="admin-btn-primary" disabled={!isAdmin || isActionBusy}>
                                    {isActionBusy ? 'Sending...' : 'Send Invitation'}
                                </button>
                            </form>
                        </div>

                        <div className="admin-card">
                            <div>
                                <h3 className="admin-card-title">Create User Directly</h3>
                                <p className="admin-card-desc">Provision a new account and add them to this workspace.</p>
                            </div>
                            <form className="admin-form" onSubmit={handleCreateUserSubmit}>
                                <div className="admin-field">
                                    <label htmlFor="admin-create-name">Full Name</label>
                                    <input
                                        id="admin-create-name"
                                        type="text"
                                        required
                                        value={createUserName}
                                        onChange={(e) => setCreateUserName(e.target.value)}
                                        placeholder="Alex Rivera"
                                    />
                                </div>
                                <div className="admin-field">
                                    <label htmlFor="admin-create-email">Email</label>
                                    <input
                                        id="admin-create-email"
                                        type="email"
                                        required
                                        value={createUserEmail}
                                        onChange={(e) => setCreateUserEmail(e.target.value)}
                                        placeholder="alex@company.com"
                                    />
                                </div>
                                <div className="admin-field">
                                    <label htmlFor="admin-create-password">Password</label>
                                    <input
                                        id="admin-create-password"
                                        type="password"
                                        required
                                        minLength={8}
                                        value={createUserPassword}
                                        onChange={(e) => setCreateUserPassword(e.target.value)}
                                        placeholder="Min 8 characters"
                                    />
                                </div>
                                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                                    <div className="admin-field">
                                        <label htmlFor="admin-create-role">Role</label>
                                        <select
                                            id="admin-create-role"
                                            value={createUserRole}
                                            onChange={(e) => setCreateUserRole(e.target.value)}
                                        >
                                            {ROLES.map((r) => <option key={r} value={r}>{r}</option>)}
                                        </select>
                                    </div>
                                    <div className="admin-field">
                                        <label htmlFor="admin-create-status">Status</label>
                                        <select
                                            id="admin-create-status"
                                            value={createUserStatus}
                                            onChange={(e) => setCreateUserStatus(e.target.value)}
                                        >
                                            <option value="ACTIVE">ACTIVE</option>
                                            <option value="INACTIVE">INACTIVE</option>
                                        </select>
                                    </div>
                                </div>
                                <button type="submit" className="admin-btn-primary" disabled={!isAdmin || isActionBusy}>
                                    {isActionBusy ? 'Creating...' : 'Create User'}
                                </button>
                            </form>
                        </div>
                    </div>
                </section>
            )}

            {/* Tab 2: Roles & Permissions */}
            {activeTab === 'roles' && (
                <section className="admin-card">
                    <div className="admin-card-header">
                        <div>
                            <h2 className="admin-card-title">Role-Based Access Control (RBAC) Matrix</h2>
                            <p className="admin-card-desc">
                                Enforced on both frontend routes and backend API authorization middleware.
                            </p>
                        </div>
                    </div>
                    <div className="admin-table-wrap">
                        <table className="admin-table">
                            <thead>
                                <tr>
                                    <th>Capability</th>
                                    <th>Admin</th>
                                    <th>Manager</th>
                                    <th>Developer</th>
                                    <th>Viewer</th>
                                </tr>
                            </thead>
                            <tbody>
                                {PERMISSIONS_MATRIX.map((row) => (
                                    <tr key={row.action}>
                                        <td style={{ fontWeight: 600 }}>{row.action}</td>
                                        {[row.admin, row.manager, row.developer, row.viewer].map((allowed, idx) => (
                                            <td key={idx}>
                                                <span className={`admin-badge ${allowed ? 'active' : 'inactive'}`}>
                                                    {allowed ? 'Allowed' : 'Restricted'}
                                                </span>
                                            </td>
                                        ))}
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                </section>
            )}

            {/* Tab 3: Teams & Squads */}
            {activeTab === 'teams' && (
                <section className="admin-split-layout">
                    <div className="admin-card">
                        <div className="admin-card-header">
                            <div>
                                <h2 className="admin-card-title">Workspace Teams & Squads</h2>
                                <p className="admin-card-desc">Manage team rosters, leads, and cross-workspace sync.</p>
                            </div>
                            <span className="admin-count-pill">{filteredTeams.length} teams</span>
                        </div>

                        <div className="admin-toolbar">
                            <input
                                type="search"
                                className="admin-input grow"
                                placeholder="Search teams..."
                                value={teamSearch}
                                onChange={(e) => setTeamSearch(e.target.value)}
                            />
                        </div>

                        <div className="admin-table-wrap">
                            <table className="admin-table">
                                <thead>
                                    <tr>
                                        <th>Team</th>
                                        <th>Members</th>
                                        <th>Projects</th>
                                        <th style={{ textAlign: 'right' }}>Actions</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {filteredTeams.length === 0 ? (
                                        <tr>
                                            <td colSpan={4} style={{ textAlign: 'center', color: 'var(--muted)', padding: 28 }}>
                                                No teams found.
                                            </td>
                                        </tr>
                                    ) : filteredTeams.map((team) => {
                                        const teamProjects = projects.filter((p) => p.teamId === team.id)
                                        return (
                                            <tr key={team.id}>
                                                <td>
                                                    <div style={{ fontWeight: 700 }}>{team.name}</div>
                                                    <div style={{ fontSize: 12, color: 'var(--muted)' }}>
                                                        {team.description || 'No description'}
                                                    </div>
                                                </td>
                                                <td>{team.members?.length || 0} members</td>
                                                <td>{teamProjects.length} projects</td>
                                                <td style={{ textAlign: 'right' }}>
                                                    <div style={{ display: 'inline-flex', gap: 6 }}>
                                                        <button
                                                            type="button"
                                                            className="admin-btn-secondary"
                                                            style={{ height: 30, padding: '0 10px', fontSize: 12 }}
                                                            onClick={() => {
                                                                setTeamMemberToAdd('')
                                                                setEditingTeam({ ...team })
                                                            }}
                                                        >
                                                            Edit & Members
                                                        </button>
                                                        <button
                                                            type="button"
                                                            className="admin-btn-secondary"
                                                            style={{ height: 30, padding: '0 10px', fontSize: 12, color: '#dc2626' }}
                                                            onClick={() => setPendingDeleteTeam(team)}
                                                        >
                                                            Delete
                                                        </button>
                                                    </div>
                                                </td>
                                            </tr>
                                        )
                                    })}
                                </tbody>
                            </table>
                        </div>
                    </div>

                    <div className="admin-card">
                        <div>
                            <h3 className="admin-card-title">Create New Team</h3>
                            <p className="admin-card-desc">Add a squad to organize developers and projects.</p>
                        </div>
                        <form className="admin-form" onSubmit={handleCreateTeamSubmit}>
                            <div className="admin-field">
                                <label htmlFor="admin-team-name">Team Name</label>
                                <input
                                    id="admin-team-name"
                                    type="text"
                                    required
                                    value={newTeamName}
                                    onChange={(e) => setNewTeamName(e.target.value)}
                                    placeholder="e.g. Platform Engineering"
                                />
                            </div>
                            <div className="admin-field">
                                <label htmlFor="admin-team-desc">Description</label>
                                <textarea
                                    id="admin-team-desc"
                                    rows={3}
                                    value={newTeamDesc}
                                    onChange={(e) => setNewTeamDesc(e.target.value)}
                                    placeholder="Squad responsibilities..."
                                />
                            </div>
                            <button type="submit" className="admin-btn-primary" disabled={isActionBusy}>
                                {isActionBusy ? 'Creating...' : 'Create Team'}
                            </button>
                        </form>
                    </div>
                </section>
            )}

            {/* Tab 4: Global Projects */}
            {activeTab === 'projects' && (
                <section className="admin-split-layout">
                    <div className="admin-card">
                        <div className="admin-card-header">
                            <div>
                                <h2 className="admin-card-title">Global Organization Projects</h2>
                                <p className="admin-card-desc">
                                    All Manager and Admin projects, synchronized across every workspace.
                                </p>
                            </div>
                            <span className="admin-count-pill">{filteredProjects.length} projects</span>
                        </div>

                        <div className="admin-toolbar">
                            <input
                                type="search"
                                className="admin-input grow"
                                placeholder="Search projects..."
                                value={projectSearch}
                                onChange={(e) => setProjectSearch(e.target.value)}
                            />
                            <select
                                className="admin-input"
                                value={projectStatusFilter}
                                onChange={(e) => setProjectStatusFilter(e.target.value)}
                                aria-label="Filter projects by status"
                            >
                                <option value="ALL">All Statuses</option>
                                <option value="ACTIVE">Active</option>
                                <option value="PLANNING">Planning</option>
                                <option value="ON_HOLD">On Hold</option>
                                <option value="COMPLETED">Completed</option>
                                <option value="ARCHIVED">Archived</option>
                            </select>
                            <select
                                className="admin-input"
                                value={projectPriorityFilter}
                                onChange={(e) => setProjectPriorityFilter(e.target.value)}
                                aria-label="Filter projects by priority"
                            >
                                <option value="ALL">All Priorities</option>
                                <option value="URGENT">Urgent</option>
                                <option value="HIGH">High</option>
                                <option value="MEDIUM">Medium</option>
                                <option value="LOW">Low</option>
                            </select>
                        </div>

                        <div className="admin-table-wrap">
                            <table className="admin-table">
                                <thead>
                                    <tr>
                                        <th>Project</th>
                                        <th>Status</th>
                                        <th>Progress</th>
                                        <th>Dates</th>
                                        <th style={{ textAlign: 'right' }}>Actions</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {filteredProjects.length === 0 ? (
                                        <tr>
                                            <td colSpan={5} style={{ textAlign: 'center', color: 'var(--muted)', padding: 28 }}>
                                                No projects match your filters.
                                            </td>
                                        </tr>
                                    ) : filteredProjects.map((project) => {
                                        const total = Number(project.tasksSummary?.total || 0)
                                        const done = Number(project.tasksSummary?.completed || 0)
                                        const pct = total > 0 ? Math.round((done / total) * 100) : 0
                                        return (
                                            <tr key={project.id}>
                                                <td>
                                                    <div style={{ fontWeight: 700 }}>{project.name}</div>
                                                    <div style={{ fontSize: 12, color: 'var(--muted)' }}>
                                                        {project.key || 'PRJ'} · Lead: {project.lead || 'Unassigned'}
                                                    </div>
                                                </td>
                                                <td>
                                                    <span className="admin-badge active">{project.status}</span>
                                                </td>
                                                <td>
                                                    <div style={{ fontSize: 12, fontWeight: 600 }}>{done}/{total} ({pct}%)</div>
                                                </td>
                                                <td style={{ fontSize: 12, color: 'var(--muted)' }}>
                                                    <div>Start: {formatDate(project.startDate || project.createdAt)}</div>
                                                    <div>Due: {formatDate(project.dueDate)}</div>
                                                </td>
                                                <td style={{ textAlign: 'right' }}>
                                                    <div style={{ display: 'inline-flex', gap: 6, flexWrap: 'wrap', justifyContent: 'flex-end' }}>
                                                        <button
                                                            type="button"
                                                            className="admin-btn-secondary"
                                                            style={{ height: 30, padding: '0 10px', fontSize: 12 }}
                                                            onClick={() => navigate(`/tasks?project=${encodeURIComponent(project.id)}`)}
                                                        >
                                                            Tasks
                                                        </button>
                                                        <button
                                                            type="button"
                                                            className="admin-btn-secondary"
                                                            style={{ height: 30, padding: '0 10px', fontSize: 12 }}
                                                            onClick={() => {
                                                                setProjectManagerToAdd('')
                                                                const initialStart = toDateInputValue(project.startDate)
                                                                const initialDue = toDateInputValue(project.dueDate)
                                                                setEditingProject({
                                                                    ...project,
                                                                    startDate: initialStart,
                                                                    dueDate: initialDue,
                                                                    _initialStartDate: initialStart,
                                                                    _initialDueDate: initialDue,
                                                                    teamId: project.teamId || '',
                                                                })
                                                            }}
                                                        >
                                                            Edit
                                                        </button>
                                                        <button
                                                            type="button"
                                                            className="admin-btn-secondary"
                                                            style={{ height: 30, padding: '0 10px', fontSize: 12 }}
                                                            onClick={() => handleArchiveProject(project)}
                                                        >
                                                            {project.status === 'ARCHIVED' ? 'Restore' : 'Archive'}
                                                        </button>
                                                        <button
                                                            type="button"
                                                            className="admin-btn-secondary"
                                                            style={{ height: 30, padding: '0 10px', fontSize: 12, color: '#dc2626' }}
                                                            onClick={() => setPendingDeleteProject(project)}
                                                        >
                                                            Delete
                                                        </button>
                                                    </div>
                                                </td>
                                            </tr>
                                        )
                                    })}
                                </tbody>
                            </table>
                        </div>
                    </div>

                    <div className="admin-card">
                        <div>
                            <h3 className="admin-card-title">Create Global Project</h3>
                            <p className="admin-card-desc">Launch a project with future-only date validation.</p>
                        </div>
                        <form className="admin-form" onSubmit={handleCreateProjectSubmit}>
                            <div className="admin-field">
                                <label htmlFor="admin-proj-name">Project Name</label>
                                <input
                                    id="admin-proj-name"
                                    type="text"
                                    required
                                    value={newProjName}
                                    onChange={(e) => setNewProjName(e.target.value)}
                                    placeholder="e.g. Q4 Security Audit"
                                />
                            </div>
                            <div className="admin-field">
                                <label htmlFor="admin-proj-desc">Description</label>
                                <textarea
                                    id="admin-proj-desc"
                                    rows={2}
                                    value={newProjDesc}
                                    onChange={(e) => setNewProjDesc(e.target.value)}
                                    placeholder="Scope and deliverables..."
                                />
                            </div>
                            <div className="admin-field">
                                <label htmlFor="admin-proj-team">Assigned Team</label>
                                <select
                                    id="admin-proj-team"
                                    value={newProjTeamId}
                                    onChange={(e) => setNewProjTeamId(e.target.value)}
                                >
                                    <option value="">No team assigned</option>
                                    {teams.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
                                </select>
                            </div>
                            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                                <div className="admin-field">
                                    <label htmlFor="admin-proj-start">Start Date</label>
                                    <input
                                        id="admin-proj-start"
                                        type="date"
                                        min={getStartDateMin({ isEditing: false })}
                                        value={newProjStartDate}
                                        onChange={(e) => {
                                            const nextStart = e.target.value
                                            const shouldClearDue = Boolean(newProjDueDate && nextStart && newProjDueDate < nextStart)
                                            const nextDue = shouldClearDue ? '' : newProjDueDate
                                            setNewProjStartDate(nextStart)
                                            setNewProjDueDate(nextDue)
                                            const dateErr = validateDateRange({ startDate: nextStart, dueDate: nextDue, isEditing: false })
                                            setError(dateErr || (shouldClearDue ? 'Due date was cleared because it was earlier than the new start date.' : ''))
                                        }}
                                    />
                                </div>
                                <div className="admin-field">
                                    <label htmlFor="admin-proj-due">Due Date</label>
                                    <input
                                        id="admin-proj-due"
                                        type="date"
                                        min={getDueDateMin(newProjStartDate, { isEditing: false })}
                                        value={newProjDueDate}
                                        onChange={(e) => {
                                            const nextDue = e.target.value
                                            setNewProjDueDate(nextDue)
                                            setError(validateDateRange({ startDate: newProjStartDate, dueDate: nextDue, isEditing: false }))
                                        }}
                                    />
                                </div>
                            </div>
                            <button type="submit" className="admin-btn-primary" disabled={isActionBusy}>
                                {isActionBusy ? 'Creating...' : 'Create Project'}
                            </button>
                        </form>
                    </div>
                </section>
            )}

            {/* Tab 5: Organization Settings */}
            {activeTab === 'settings' && (
                <section className="admin-split-layout">
                    <div className="admin-card">
                        <div>
                            <h2 className="admin-card-title">Organization Profile</h2>
                            <p className="admin-card-desc">Update workspace identity across all user workspaces.</p>
                        </div>
                        <form className="admin-form" onSubmit={handleSaveOrgSettings}>
                            <div className="admin-field">
                                <label htmlFor="admin-org-name">Organization Name</label>
                                <input
                                    id="admin-org-name"
                                    type="text"
                                    required
                                    disabled={!isAdmin}
                                    value={orgName}
                                    onChange={(e) => setOrgName(e.target.value)}
                                />
                            </div>
                            <div className="admin-field">
                                <label htmlFor="admin-org-desc">Description</label>
                                <textarea
                                    id="admin-org-desc"
                                    rows={3}
                                    disabled={!isAdmin}
                                    value={orgDescription}
                                    onChange={(e) => setOrgDescription(e.target.value)}
                                />
                            </div>
                            <button type="submit" className="admin-btn-primary" disabled={!isAdmin || isActionBusy}>
                                {isActionBusy ? 'Saving...' : 'Save Workspace Settings'}
                            </button>
                        </form>
                    </div>

                    <div className="admin-card">
                        <div>
                            <h3 className="admin-card-title">Security & Governance</h3>
                            <p className="admin-card-desc">Active protections enforced on this workspace.</p>
                        </div>
                        <ul style={{ margin: 0, paddingLeft: 18, display: 'grid', gap: 8, fontSize: 13, color: 'var(--ink)' }}>
                            <li>JWT authentication + active account status enforcement</li>
                            <li>Strict Admin-only route & API RBAC guards</li>
                            <li>Audit trail recording for user, project, team, and org mutations</li>
                            <li>Real-time Socket.IO workspace synchronization</li>
                        </ul>
                    </div>
                </section>
            )}

            {/* Tab 6: Activity Audit Logs */}
            {activeTab === 'logs' && (
                <section className="admin-card">
                    <div className="admin-card-header">
                        <div>
                            <h2 className="admin-card-title">Workspace Activity Audit Logs</h2>
                            <p className="admin-card-desc">Immutable security and governance event history.</p>
                        </div>
                        <span className="admin-count-pill">{auditTotal} events</span>
                    </div>

                    <div className="admin-toolbar">
                        <input
                            type="search"
                            className="admin-input grow"
                            placeholder="Search audit logs..."
                            value={auditSearch}
                            onChange={(e) => setAuditSearch(e.target.value)}
                        />
                        <select
                            className="admin-input"
                            value={auditAction}
                            onChange={(e) => setAuditAction(e.target.value)}
                            aria-label="Filter audit logs by action"
                        >
                            <option value="">All Actions</option>
                            <option value="PROJECT_CREATED">PROJECT_CREATED</option>
                            <option value="PROJECT_UPDATED">PROJECT_UPDATED</option>
                            <option value="PROJECT_ARCHIVED">PROJECT_ARCHIVED</option>
                            <option value="PROJECT_DELETED">PROJECT_DELETED</option>
                            <option value="TEAM_CREATED">TEAM_CREATED</option>
                            <option value="TEAM_MEMBER_ADDED">TEAM_MEMBER_ADDED</option>
                            <option value="USER_CREATED">USER_CREATED</option>
                            <option value="MEMBER_ROLE_UPDATED">MEMBER_ROLE_UPDATED</option>
                        </select>
                        <button
                            type="button"
                            className="admin-btn-primary"
                            onClick={() => loadAuditLogs(organizationId, 0)}
                            disabled={auditLoading}
                        >
                            {auditLoading ? 'Loading...' : 'Apply Filters'}
                        </button>
                    </div>

                    <div className="admin-table-wrap">
                        <table className="admin-table">
                            <thead>
                                <tr>
                                    <th>Timestamp</th>
                                    <th>Action</th>
                                    <th>Actor</th>
                                    <th>Resource</th>
                                    <th>Result</th>
                                </tr>
                            </thead>
                            <tbody>
                                {auditLogs.length === 0 ? (
                                    <tr>
                                        <td colSpan={5} style={{ textAlign: 'center', color: 'var(--muted)', padding: 28 }}>
                                            {auditLoading ? 'Loading audit logs...' : 'No audit log entries found.'}
                                        </td>
                                    </tr>
                                ) : auditLogs.map((log) => (
                                    <tr key={log.id}>
                                        <td style={{ fontSize: 12, color: 'var(--muted)' }}>
                                            {log.createdAt ? new Date(log.createdAt).toLocaleString() : '—'}
                                        </td>
                                        <td><span className="admin-badge role-MANAGER">{log.action}</span></td>
                                        <td>{log.actorName || log.actorEmail || log.actorUserId || 'System'}</td>
                                        <td style={{ fontSize: 12 }}>{log.resourceType} · {log.resourceId}</td>
                                        <td><span className="admin-badge active">{log.result || 'SUCCESS'}</span></td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>

                    <div className="admin-pagination">
                        <span>
                            Showing {auditTotal === 0 ? 0 : auditOffset + 1}–{Math.min(auditOffset + auditLogs.length, auditTotal)} of {auditTotal}
                        </span>
                        <div style={{ display: 'flex', gap: 8 }}>
                            <button
                                type="button"
                                className="admin-btn-secondary"
                                style={{ height: 30, padding: '0 10px', fontSize: 12 }}
                                disabled={auditOffset === 0 || auditLoading}
                                onClick={() => loadAuditLogs(organizationId, Math.max(0, auditOffset - 20))}
                            >
                                Previous
                            </button>
                            <button
                                type="button"
                                className="admin-btn-secondary"
                                style={{ height: 30, padding: '0 10px', fontSize: 12 }}
                                disabled={auditOffset + 20 >= auditTotal || auditLoading}
                                onClick={() => loadAuditLogs(organizationId, auditOffset + 20)}
                            >
                                Next
                            </button>
                        </div>
                    </div>
                </section>
            )}

            {/* User Details Modal */}
            {selectedUser && (
                <div className="admin-modal-backdrop" onClick={() => setSelectedUser(null)}>
                    <div className="admin-modal narrow" onClick={(e) => e.stopPropagation()}>
                        <div className="admin-modal-header">
                            <div>
                                <h2 className="admin-card-title">{selectedUser.name || 'Unnamed User'}</h2>
                                <p className="admin-card-desc">{selectedUser.email}</p>
                            </div>
                            <button type="button" className="admin-btn-secondary" onClick={() => setSelectedUser(null)}>
                                ×
                            </button>
                        </div>
                        <div style={{ display: 'grid', gap: 8, fontSize: 13 }}>
                            <div><strong>Workspace Role:</strong> {selectedUser.role}</div>
                            <div><strong>Account Status:</strong> {selectedUser.accountStatus || 'ACTIVE'}</div>
                            <div><strong>Joined:</strong> {formatDate(selectedUser.joinedAt)}</div>
                        </div>
                        <div className="admin-modal-footer">
                            <button type="button" className="admin-btn-secondary" onClick={() => setSelectedUser(null)}>
                                Close
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {/* Edit Team & Members Modal */}
            {editingTeam && (
                <div className="admin-modal-backdrop" onClick={() => !isActionBusy && setEditingTeam(null)}>
                    <div className="admin-modal" onClick={(e) => e.stopPropagation()}>
                        <div className="admin-modal-header">
                            <div>
                                <h2 className="admin-card-title">Edit Team & Members</h2>
                                <p className="admin-card-desc">Update squad details and membership roster.</p>
                            </div>
                            <button type="button" className="admin-btn-secondary" onClick={() => setEditingTeam(null)}>
                                ×
                            </button>
                        </div>
                        <form className="admin-form" onSubmit={handleSaveEditTeam}>
                            <div className="admin-field">
                                <label htmlFor="edit-team-name">Team Name</label>
                                <input
                                    id="edit-team-name"
                                    type="text"
                                    required
                                    value={editingTeam.name || ''}
                                    onChange={(e) => setEditingTeam((t) => ({ ...t, name: e.target.value }))}
                                />
                            </div>
                            <div className="admin-field">
                                <label htmlFor="edit-team-desc">Description</label>
                                <textarea
                                    id="edit-team-desc"
                                    rows={2}
                                    value={editingTeam.description || ''}
                                    onChange={(e) => setEditingTeam((t) => ({ ...t, description: e.target.value }))}
                                />
                            </div>
                            <div style={{ padding: 12, background: '#f8fafc', borderRadius: 10, border: '1px solid var(--line)' }}>
                                <strong style={{ fontSize: 12, display: 'block', marginBottom: 8 }}>
                                    Team Members ({editingTeam.members?.length || 0})
                                </strong>
                                <div style={{ display: 'flex', gap: 8, marginBottom: 10 }}>
                                    <select
                                        className="admin-input grow"
                                        value={teamMemberToAdd}
                                        onChange={(e) => setTeamMemberToAdd(e.target.value)}
                                    >
                                        <option value="">Select member to add...</option>
                                        {members
                                            .filter((m) => !(editingTeam.members || []).some((tm) => (tm.userId || tm.user?.id) === (m.userId || m.id)))
                                            .map((m) => (
                                                <option key={m.userId || m.id} value={m.userId || m.id}>
                                                    {m.name || m.email} ({m.role})
                                                </option>
                                            ))}
                                    </select>
                                    <button
                                        type="button"
                                        className="admin-btn-secondary"
                                        disabled={!teamMemberToAdd}
                                        onClick={() => handleAddMemberToTeam(editingTeam.id)}
                                    >
                                        Add
                                    </button>
                                </div>
                                <div style={{ display: 'flex', flexDirection: 'column', gap: 6, maxHeight: 150, overflowY: 'auto' }}>
                                    {(editingTeam.members || []).map((tm) => {
                                        const uid = tm.userId || tm.user?.id
                                        return (
                                            <div key={uid} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 12, padding: '6px 10px', background: '#fff', borderRadius: 6, border: '1px solid var(--line)' }}>
                                                <span>{tm.user?.name || tm.user?.email || uid} ({tm.user?.role || 'MEMBER'})</span>
                                                <button
                                                    type="button"
                                                    style={{ background: 'none', color: '#dc2626', fontSize: 12, fontWeight: 600 }}
                                                    onClick={() => handleRemoveMemberFromTeam(editingTeam.id, uid)}
                                                >
                                                    Remove
                                                </button>
                                            </div>
                                        )
                                    })}
                                </div>
                            </div>
                            <div className="admin-modal-footer">
                                <button type="button" className="admin-btn-secondary" onClick={() => setEditingTeam(null)}>
                                    Cancel
                                </button>
                                <button type="submit" className="admin-btn-primary" disabled={isActionBusy}>
                                    {isActionBusy ? 'Saving...' : 'Save Team'}
                                </button>
                            </div>
                        </form>
                    </div>
                </div>
            )}

            {/* Edit Project Modal */}
            {editingProject && (
                <div className="admin-modal-backdrop" onClick={() => !isActionBusy && setEditingProject(null)}>
                    <div className="admin-modal" onClick={(e) => e.stopPropagation()}>
                        <div className="admin-modal-header">
                            <div>
                                <h2 className="admin-card-title">Edit Project</h2>
                                <p className="admin-card-desc">Changes synchronize across Manager and Developer workspaces.</p>
                            </div>
                            <button type="button" className="admin-btn-secondary" onClick={() => setEditingProject(null)}>
                                ×
                            </button>
                        </div>
                        <form className="admin-form" onSubmit={handleSaveEditProject}>
                            <div className="admin-field">
                                <label htmlFor="edit-proj-name">Project Name</label>
                                <input
                                    id="edit-proj-name"
                                    type="text"
                                    required
                                    value={editingProject.name || ''}
                                    onChange={(e) => setEditingProject((p) => ({ ...p, name: e.target.value }))}
                                />
                            </div>
                            <div className="admin-field">
                                <label htmlFor="edit-proj-desc">Description</label>
                                <textarea
                                    id="edit-proj-desc"
                                    rows={2}
                                    value={editingProject.description || ''}
                                    onChange={(e) => setEditingProject((p) => ({ ...p, description: e.target.value }))}
                                />
                            </div>
                            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                                <div className="admin-field">
                                    <label htmlFor="edit-proj-status">Status</label>
                                    <select
                                        id="edit-proj-status"
                                        value={editingProject.status || 'PLANNING'}
                                        onChange={(e) => setEditingProject((p) => ({ ...p, status: e.target.value }))}
                                    >
                                        <option value="PLANNING">PLANNING</option>
                                        <option value="ACTIVE">ACTIVE</option>
                                        <option value="ON_HOLD">ON_HOLD</option>
                                        <option value="COMPLETED">COMPLETED</option>
                                        <option value="ARCHIVED">ARCHIVED</option>
                                    </select>
                                </div>
                                <div className="admin-field">
                                    <label htmlFor="edit-proj-priority">Priority</label>
                                    <select
                                        id="edit-proj-priority"
                                        value={editingProject.priority || 'MEDIUM'}
                                        onChange={(e) => setEditingProject((p) => ({ ...p, priority: e.target.value }))}
                                    >
                                        <option value="LOW">LOW</option>
                                        <option value="MEDIUM">MEDIUM</option>
                                        <option value="HIGH">HIGH</option>
                                        <option value="URGENT">URGENT</option>
                                    </select>
                                </div>
                            </div>
                            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                                <div className="admin-field">
                                    <label htmlFor="edit-proj-start">Start Date</label>
                                    <input
                                        id="edit-proj-start"
                                        type="date"
                                        min={getStartDateMin({
                                            isEditing: true,
                                            initialStartDate: editingProject._initialStartDate || '',
                                        })}
                                        value={editingProject.startDate || ''}
                                        onChange={(e) => {
                                            const nextStart = e.target.value
                                            const shouldClearDue = Boolean(editingProject.dueDate && nextStart && editingProject.dueDate < nextStart)
                                            const nextDue = shouldClearDue ? '' : (editingProject.dueDate || '')
                                            setEditingProject((p) => ({ ...p, startDate: nextStart, dueDate: nextDue }))
                                            const dateErr = validateDateRange({
                                                startDate: nextStart,
                                                dueDate: nextDue,
                                                isEditing: true,
                                                initialStartDate: editingProject._initialStartDate || '',
                                                initialDueDate: editingProject._initialDueDate || '',
                                            })
                                            setError(dateErr || (shouldClearDue ? 'Due date was cleared because it was earlier than the new start date.' : ''))
                                        }}
                                    />
                                </div>
                                <div className="admin-field">
                                    <label htmlFor="edit-proj-due">Due Date</label>
                                    <input
                                        id="edit-proj-due"
                                        type="date"
                                        min={getDueDateMin(editingProject.startDate || '', {
                                            isEditing: true,
                                            initialDueDate: editingProject._initialDueDate || '',
                                        })}
                                        value={editingProject.dueDate || ''}
                                        onChange={(e) => {
                                            const nextDue = e.target.value
                                            setEditingProject((p) => ({ ...p, dueDate: nextDue }))
                                            setError(validateDateRange({
                                                startDate: editingProject.startDate || '',
                                                dueDate: nextDue,
                                                isEditing: true,
                                                initialStartDate: editingProject._initialStartDate || '',
                                                initialDueDate: editingProject._initialDueDate || '',
                                            }))
                                        }}
                                    />
                                </div>
                            </div>
                            <div className="admin-field">
                                <label htmlFor="edit-proj-team">Assigned Team</label>
                                <select
                                    id="edit-proj-team"
                                    value={editingProject.teamId || ''}
                                    onChange={(e) => setEditingProject((p) => ({ ...p, teamId: e.target.value }))}
                                >
                                    <option value="">No Team Assigned</option>
                                    {teams.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
                                </select>
                            </div>
                            <div className="admin-field">
                                <label htmlFor="edit-proj-member">Add Project Member</label>
                                <select
                                    id="edit-proj-member"
                                    value={projectManagerToAdd}
                                    onChange={(e) => setProjectManagerToAdd(e.target.value)}
                                >
                                    <option value="">Keep current members</option>
                                    {members.map((m) => (
                                        <option key={m.userId || m.id} value={m.userId || m.id}>
                                            {m.name || m.email} ({m.role})
                                        </option>
                                    ))}
                                </select>
                            </div>
                            <div className="admin-modal-footer">
                                <button type="button" className="admin-btn-secondary" onClick={() => setEditingProject(null)}>
                                    Cancel
                                </button>
                                <button type="submit" className="admin-btn-primary" disabled={isActionBusy}>
                                    {isActionBusy ? 'Saving...' : 'Save Changes'}
                                </button>
                            </div>
                        </form>
                    </div>
                </div>
            )}

            {/* Confirm Role Change Modal */}
            {pendingRoleChange && (
                <div className="admin-modal-backdrop" onClick={() => setPendingRoleChange(null)}>
                    <div className="admin-modal narrow" onClick={(e) => e.stopPropagation()}>
                        <div className="admin-modal-header">
                            <h2 className="admin-card-title">Confirm Role Change</h2>
                            <button type="button" className="admin-btn-secondary" onClick={() => setPendingRoleChange(null)}>
                                ×
                            </button>
                        </div>
                        <p style={{ margin: 0, fontSize: 14, lineHeight: 1.5 }}>
                            Change <strong>{pendingRoleChange.name}</strong>&apos;s role from{' '}
                            <strong>{pendingRoleChange.fromRole}</strong> to <strong>{pendingRoleChange.toRole}</strong>?
                        </p>
                        <div className="admin-modal-footer">
                            <button type="button" className="admin-btn-secondary" onClick={() => setPendingRoleChange(null)}>
                                Cancel
                            </button>
                            <button
                                type="button"
                                className="admin-btn-primary"
                                onClick={() => {
                                    const next = pendingRoleChange
                                    setPendingRoleChange(null)
                                    executeRoleChange(next.userId, next.toRole)
                                }}
                            >
                                Confirm Role Change
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {/* Confirm Remove User Modal */}
            {pendingDeleteUser && (
                <div className="admin-modal-backdrop" onClick={() => !isActionBusy && setPendingDeleteUser(null)}>
                    <div className="admin-modal narrow" onClick={(e) => e.stopPropagation()}>
                        <div className="admin-modal-header">
                            <h2 className="admin-card-title">Remove Organization Member</h2>
                            <button type="button" className="admin-btn-secondary" disabled={isActionBusy} onClick={() => setPendingDeleteUser(null)}>
                                ×
                            </button>
                        </div>
                        <p style={{ margin: 0, fontSize: 14, lineHeight: 1.5 }}>
                            Are you sure you want to remove <strong>{pendingDeleteUser.name}</strong> from this workspace?
                        </p>
                        <div className="admin-modal-footer">
                            <button type="button" className="admin-btn-secondary" disabled={isActionBusy} onClick={() => setPendingDeleteUser(null)}>
                                Cancel
                            </button>
                            <button type="button" className="admin-btn-danger" disabled={isActionBusy} onClick={confirmExecuteRemoveMember}>
                                {isActionBusy ? 'Removing...' : 'Remove Member'}
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {/* Confirm Delete Team Modal */}
            {pendingDeleteTeam && (
                <div className="admin-modal-backdrop" onClick={() => !isActionBusy && setPendingDeleteTeam(null)}>
                    <div className="admin-modal narrow" onClick={(e) => e.stopPropagation()}>
                        <div className="admin-modal-header">
                            <h2 className="admin-card-title">Delete Team</h2>
                            <button type="button" className="admin-btn-secondary" disabled={isActionBusy} onClick={() => setPendingDeleteTeam(null)}>
                                ×
                            </button>
                        </div>
                        <p style={{ margin: 0, fontSize: 14, lineHeight: 1.5 }}>
                            Permanently delete team <strong>{pendingDeleteTeam.name}</strong>? Users will remain in the organization.
                        </p>
                        <div className="admin-modal-footer">
                            <button type="button" className="admin-btn-secondary" disabled={isActionBusy} onClick={() => setPendingDeleteTeam(null)}>
                                Cancel
                            </button>
                            <button type="button" className="admin-btn-danger" disabled={isActionBusy} onClick={confirmExecuteDeleteTeam}>
                                {isActionBusy ? 'Deleting...' : 'Delete Team'}
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {/* Confirm Delete Project Modal */}
            {pendingDeleteProject && (
                <div className="admin-modal-backdrop" onClick={() => !isActionBusy && setPendingDeleteProject(null)}>
                    <div className="admin-modal narrow" onClick={(e) => e.stopPropagation()}>
                        <div className="admin-modal-header">
                            <h2 className="admin-card-title">Delete Project</h2>
                            <button type="button" className="admin-btn-secondary" disabled={isActionBusy} onClick={() => setPendingDeleteProject(null)}>
                                ×
                            </button>
                        </div>
                        <p style={{ margin: 0, fontSize: 14, lineHeight: 1.5 }}>
                            Permanently delete project <strong>{pendingDeleteProject.name}</strong> and its tasks? Organization users and teams will remain intact.
                        </p>
                        <div className="admin-modal-footer">
                            <button type="button" className="admin-btn-secondary" disabled={isActionBusy} onClick={() => setPendingDeleteProject(null)}>
                                Cancel
                            </button>
                            <button type="button" className="admin-btn-danger" disabled={isActionBusy} onClick={confirmExecuteDeleteProject}>
                                {isActionBusy ? 'Deleting...' : 'Delete Project'}
                            </button>
                        </div>
                    </div>
                </div>
            )}
        </div>
    )
}
