import { useCallback, useEffect, useMemo, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { getAccessToken } from '../services/authService.js'
import { getOrganizationMembers, getOrganizations } from '../services/organizationService.js'
import {
    addProjectMember,
    createProject,
    createProjectTask,
    deleteProject,
    getProjectMembers,
    getProjectTasks,
    getProjects,
    removeProjectMember,
    updateProject,
} from '../services/projectService.js'
import { connectSocket } from '../services/socketService.js'
import { getTeams } from '../services/teamService.js'
import { getUserInitials } from '../constants/avatarOptions.js'
import {
    getDueDateMin,
    getStartDateMin,
    getTodayDateString,
    toDateInputValue,
    validateDateRange,
} from '../utils/dateUtils.js'
import '../App.css'
import './ProjectsPage.css'

const STATUS_LABELS = {
    ACTIVE: 'Active',
    PLANNING: 'Planning',
    ON_HOLD: 'On Hold',
    COMPLETED: 'Completed',
    ARCHIVED: 'Archived',
}

const PRIORITY_LABELS = {
    URGENT: 'Urgent',
    HIGH: 'High',
    MEDIUM: 'Medium',
    LOW: 'Low',
}

const MONOGRAM_PALETTES = [
    { bg: '#eef2ff', color: '#4f46e5' },
    { bg: '#ecfdf5', color: '#059669' },
    { bg: '#fff7ed', color: '#ea580c' },
    { bg: '#f0f9ff', color: '#0284c7' },
    { bg: '#fdf2f8', color: '#db2777' },
    { bg: '#fefce8', color: '#ca8a04' },
]

const EMPTY_PROJECT_FORM = {
    name: '',
    key: '',
    description: '',
    status: 'PLANNING',
    priority: 'MEDIUM',
    visibility: 'ORGANIZATION',
    startDate: '',
    dueDate: '',
    teamId: '',
}

const EMPTY_TASK_FORM = {
    title: '',
    description: '',
    priority: 'MEDIUM',
    assigneeId: '',
    dueDate: '',
}

function getMonogramPalette(keyOrName) {
    const str = String(keyOrName || 'PRJ')
    let sum = 0
    for (let i = 0; i < str.length; i += 1) {
        sum += str.charCodeAt(i)
    }
    return MONOGRAM_PALETTES[sum % MONOGRAM_PALETTES.length]
}

function formatDate(value) {
    if (!value) return '—'
    const date = new Date(value)
    if (Number.isNaN(date.getTime())) return '—'
    return date.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })
}

function getProgressMetrics(project) {
    const summary = project?.tasksSummary || {}
    const total = Number(summary.total || 0)
    const completed = Number(summary.completed || 0)
    const pct = total > 0 ? Math.round((completed / total) * 100) : 0
    return { total, completed, pct }
}

function isProjectOverdue(project) {
    if (!project) return false
    if (project.status === 'COMPLETED' || project.status === 'ARCHIVED') return false
    if (Number(project.tasksSummary?.overdue || 0) > 0) return true
    if (!project.dueDate) return false
    const due = new Date(project.dueDate)
    if (Number.isNaN(due.getTime())) return false
    const endOfDueDay = new Date(due.getFullYear(), due.getMonth(), due.getDate(), 23, 59, 59)
    return endOfDueDay < new Date()
}

export default function ProjectsPage() {
    const navigate = useNavigate()
    const [searchParams, setSearchParams] = useSearchParams()

    const [organizations, setOrganizations] = useState([])
    const [organizationId, setOrganizationId] = useState('')
    const [projects, setProjects] = useState([])
    const [teams, setTeams] = useState([])
    const [orgMembers, setOrgMembers] = useState([])
    const [loading, setLoading] = useState(true)
    const [error, setError] = useState('')
    const [feedback, setFeedback] = useState('')

    const [viewMode, setViewMode] = useState(() => (
        localStorage.getItem('workflowx_projects_view') === 'list' ? 'list' : 'grid'
    ))
    const [searchQuery, setSearchQuery] = useState('')
    const [statusFilter, setStatusFilter] = useState('ALL')
    const [priorityFilter, setPriorityFilter] = useState('ALL')
    const [teamFilter, setTeamFilter] = useState('ALL')
    const [overdueOnly, setOverdueOnly] = useState(false)
    const [sortBy, setSortBy] = useState('RECENTLY_CREATED')

    const [openMenuId, setOpenMenuId] = useState(null)

    const [formModalOpen, setFormModalOpen] = useState(false)
    const [editingProject, setEditingProject] = useState(null)
    const [projectForm, setProjectForm] = useState(EMPTY_PROJECT_FORM)
    const [formError, setFormError] = useState('')
    const [savingProject, setSavingProject] = useState(false)

    const [detailsProject, setDetailsProject] = useState(null)
    const [detailsTab, setDetailsTab] = useState('overview')
    const [detailsMembers, setDetailsMembers] = useState([])
    const [detailsTasks, setDetailsTasks] = useState([])
    const [detailsLoading, setDetailsLoading] = useState(false)
    const [selectedMemberId, setSelectedMemberId] = useState('')
    const [memberSaving, setMemberSaving] = useState(false)
    const [taskForm, setTaskForm] = useState(EMPTY_TASK_FORM)
    const [taskSaving, setTaskSaving] = useState(false)

    const [deleteTarget, setDeleteTarget] = useState(null)
    const [isDeleting, setIsDeleting] = useState(false)
    const [deleteError, setDeleteError] = useState('')

    const activeOrg = useMemo(
        () => organizations.find((org) => org.id === organizationId) || null,
        [organizations, organizationId]
    )
    const userRole = String(activeOrg?.role || 'MEMBER').toUpperCase()
    const canCreateProjects = userRole === 'ADMIN' || userRole === 'MANAGER'
    const isManagerView = userRole === 'MANAGER'

    const loadWorkspace = useCallback(async (orgId) => {
        if (!orgId) return
        setLoading(true)
        setError('')
        try {
            const [loadedProjects, loadedTeams, loadedMembers] = await Promise.all([
                getProjects(orgId),
                getTeams(orgId).catch(() => []),
                getOrganizationMembers(orgId).catch(() => []),
            ])
            setProjects(Array.isArray(loadedProjects) ? loadedProjects : [])
            setTeams(Array.isArray(loadedTeams) ? loadedTeams : [])
            setOrgMembers(Array.isArray(loadedMembers) ? loadedMembers : [])
        } catch (requestError) {
            setError(requestError.message || 'Failed to load projects.')
        } finally {
            setLoading(false)
        }
    }, [])

    useEffect(() => {
        let current = true
        getOrganizations()
            .then((orgs) => {
                if (!current) return
                const rolePriority = { ADMIN: 0, MANAGER: 1, MEMBER: 2, VIEWER: 3 }
                const sorted = [...(Array.isArray(orgs) ? orgs : [])].sort((a, b) => (
                    (rolePriority[String(a.role || '').toUpperCase()] ?? 4)
                    - (rolePriority[String(b.role || '').toUpperCase()] ?? 4)
                ))
                setOrganizations(sorted)
                if (sorted.length > 0) {
                    setOrganizationId(sorted[0].id)
                } else {
                    setLoading(false)
                }
            })
            .catch((requestError) => {
                if (current) {
                    setError(requestError.message || 'Unable to load organizations.')
                    setLoading(false)
                }
            })
        return () => {
            current = false
        }
    }, [])

    useEffect(() => {
        if (!organizationId) return
        let current = true
        Promise.all([
            getProjects(organizationId),
            getTeams(organizationId).catch(() => []),
            getOrganizationMembers(organizationId).catch(() => []),
        ])
            .then(([loadedProjects, loadedTeams, loadedMembers]) => {
                if (!current) return
                setProjects(Array.isArray(loadedProjects) ? loadedProjects : [])
                setTeams(Array.isArray(loadedTeams) ? loadedTeams : [])
                setOrgMembers(Array.isArray(loadedMembers) ? loadedMembers : [])
                setError('')
            })
            .catch((requestError) => {
                if (current) setError(requestError.message || 'Failed to load projects.')
            })
            .finally(() => {
                if (current) setLoading(false)
            })
        return () => {
            current = false
        }
    }, [organizationId])

    useEffect(() => {
        const socket = connectSocket(getAccessToken())
        if (!socket || !organizationId) return

        const syncProjects = () => {
            getProjects(organizationId)
                .then((loaded) => {
                    if (Array.isArray(loaded)) {
                        setProjects(loaded)
                        setDetailsProject((prev) => (
                            prev ? (loaded.find((p) => p.id === prev.id) || null) : null
                        ))
                    }
                })
                .catch(() => null)
        }

        const handleDeleted = (payload) => {
            const deletedId = payload?.id || payload?.projectId
            if (!deletedId) return
            setProjects((prev) => prev.filter((p) => p.id !== deletedId))
            setDetailsProject((prev) => (prev?.id === deletedId ? null : prev))
        }

        const events = [
            'project:created',
            'project:updated',
            'project:archived',
            'project:member_added',
            'project:member-added',
            'project:member_removed',
            'project:member-removed',
            'task:created',
            'task:updated',
            'task:deleted',
        ]
        events.forEach((evt) => socket.on(evt, syncProjects))
        socket.on('project:deleted', handleDeleted)

        return () => {
            events.forEach((evt) => socket.off(evt, syncProjects))
            socket.off('project:deleted', handleDeleted)
        }
    }, [organizationId])

    useEffect(() => {
        function handleWindowClick() {
            setOpenMenuId(null)
        }
        function handleEscape(event) {
            if (event.key === 'Escape') {
                setOpenMenuId(null)
            }
        }
        window.addEventListener('click', handleWindowClick)
        window.addEventListener('keydown', handleEscape)
        return () => {
            window.removeEventListener('click', handleWindowClick)
            window.removeEventListener('keydown', handleEscape)
        }
    }, [])

    useEffect(() => {
        if (searchParams.get('create') !== '1' || !canCreateProjects || loading) return
        const timer = setTimeout(() => {
            setEditingProject(null)
            setProjectForm(EMPTY_PROJECT_FORM)
            setFormError('')
            setFormModalOpen(true)
            const next = new URLSearchParams(searchParams)
            next.delete('create')
            setSearchParams(next, { replace: true })
        }, 0)
        return () => clearTimeout(timer)
    }, [searchParams, setSearchParams, canCreateProjects, loading])

    useEffect(() => {
        if (!feedback) return
        const timer = setTimeout(() => setFeedback(''), 4000)
        return () => clearTimeout(timer)
    }, [feedback])

    const teamMap = useMemo(() => {
        const map = new Map()
        teams.forEach((team) => map.set(team.id, team.name))
        return map
    }, [teams])

    const stats = useMemo(() => {
        const total = projects.length
        const active = projects.filter((p) => p.status === 'ACTIVE').length
        const completed = projects.filter((p) => p.status === 'COMPLETED').length
        const overdue = projects.filter(isProjectOverdue).length
        return { total, active, completed, overdue }
    }, [projects])

    const hasActiveFilters = Boolean(
        searchQuery.trim()
        || statusFilter !== 'ALL'
        || priorityFilter !== 'ALL'
        || teamFilter !== 'ALL'
        || overdueOnly
        || sortBy !== 'RECENTLY_CREATED'
    )

    const filteredProjects = useMemo(() => {
        const q = searchQuery.trim().toLowerCase()
        const list = projects.filter((project) => {
            if (q) {
                const teamName = teamMap.get(project.teamId) || ''
                const matches = [project.name, project.key, project.description, teamName, project.lead]
                    .some((value) => String(value || '').toLowerCase().includes(q))
                if (!matches) return false
            }
            if (statusFilter !== 'ALL' && project.status !== statusFilter) return false
            if (priorityFilter !== 'ALL' && project.priority !== priorityFilter) return false
            if (teamFilter !== 'ALL' && project.teamId !== teamFilter) return false
            if (overdueOnly && !isProjectOverdue(project)) return false
            return true
        })

        return [...list].sort((a, b) => {
            if (sortBy === 'NAME_ASC') {
                return String(a.name || '').localeCompare(String(b.name || ''))
            }
            if (sortBy === 'RECENTLY_UPDATED') {
                return new Date(b.updatedAt || b.createdAt || 0) - new Date(a.updatedAt || a.createdAt || 0)
            }
            if (sortBy === 'DUE_DATE') {
                const aTime = a.dueDate ? new Date(a.dueDate).getTime() : Number.POSITIVE_INFINITY
                const bTime = b.dueDate ? new Date(b.dueDate).getTime() : Number.POSITIVE_INFINITY
                return aTime - bTime
            }
            if (sortBy === 'PROGRESS') {
                return getProgressMetrics(b).pct - getProgressMetrics(a).pct
            }
            return new Date(b.createdAt || 0) - new Date(a.createdAt || 0)
        })
    }, [projects, searchQuery, statusFilter, priorityFilter, teamFilter, overdueOnly, sortBy, teamMap])

    function handleViewToggle(mode) {
        setViewMode(mode)
        localStorage.setItem('workflowx_projects_view', mode)
    }

    function clearFilters() {
        setSearchQuery('')
        setStatusFilter('ALL')
        setPriorityFilter('ALL')
        setTeamFilter('ALL')
        setOverdueOnly(false)
        setSortBy('RECENTLY_CREATED')
    }

    function openCreateModal() {
        setEditingProject(null)
        setProjectForm(EMPTY_PROJECT_FORM)
        setFormError('')
        setFormModalOpen(true)
    }

    function openEditModal(project) {
        setEditingProject(project)
        setProjectForm({
            name: project.name || '',
            key: project.key || '',
            description: project.description || '',
            status: project.status || 'PLANNING',
            priority: project.priority || 'MEDIUM',
            visibility: project.visibility || 'ORGANIZATION',
            startDate: toDateInputValue(project.startDate),
            dueDate: toDateInputValue(project.dueDate),
            teamId: project.teamId || '',
        })
        setFormError('')
        setFormModalOpen(true)
    }

    async function handleSubmitProject(event) {
        event.preventDefault()
        if (savingProject) return
        const trimmedName = projectForm.name.trim()
        if (trimmedName.length < 2) {
            setFormError('Project name must be at least 2 characters.')
            return
        }
        const initialStartDate = editingProject ? toDateInputValue(editingProject.startDate) : ''
        const initialDueDate = editingProject ? toDateInputValue(editingProject.dueDate) : ''
        const dateError = validateDateRange({
            startDate: projectForm.startDate,
            dueDate: projectForm.dueDate,
            isEditing: Boolean(editingProject),
            initialStartDate,
            initialDueDate,
        })
        if (dateError) {
            setFormError(dateError)
            return
        }
        setSavingProject(true)
        setFormError('')
        try {
            const payload = {
                name: trimmedName,
                key: projectForm.key.trim() || undefined,
                description: projectForm.description.trim() || null,
                status: projectForm.status,
                priority: projectForm.priority,
                visibility: projectForm.visibility,
                startDate: projectForm.startDate || null,
                dueDate: projectForm.dueDate || null,
                teamId: projectForm.teamId || null,
            }
            if (editingProject) {
                const updated = await updateProject(editingProject.id, payload)
                setProjects((prev) => prev.map((p) => (p.id === updated.id ? { ...p, ...updated } : p)))
                setDetailsProject((prev) => (prev?.id === updated.id ? { ...prev, ...updated } : prev))
                setFeedback(`Updated "${updated.name}".`)
            } else {
                await createProject({ ...payload, organizationId })
                await loadWorkspace(organizationId)
                setFeedback(`Created project "${trimmedName}".`)
            }
            setFormModalOpen(false)
        } catch (requestError) {
            setFormError(requestError.message || 'Unable to save project.')
        } finally {
            setSavingProject(false)
        }
    }

    async function handleArchiveToggle(project) {
        const nextStatus = project.status === 'ARCHIVED' ? 'ACTIVE' : 'ARCHIVED'
        try {
            const updated = await updateProject(project.id, { status: nextStatus })
            setProjects((prev) => prev.map((p) => (p.id === updated.id ? { ...p, ...updated } : p)))
            setDetailsProject((prev) => (prev?.id === updated.id ? { ...prev, ...updated } : prev))
            setFeedback(
                nextStatus === 'ARCHIVED'
                    ? `Archived "${project.name}".`
                    : `Restored "${project.name}" to Active.`
            )
        } catch (requestError) {
            setError(requestError.message || 'Unable to update project status.')
        }
    }

    async function openDetailsModal(project, initialTab = 'overview') {
        setDetailsProject(project)
        setDetailsTab(initialTab)
        setDetailsLoading(true)
        setSelectedMemberId('')
        setTaskForm(EMPTY_TASK_FORM)
        try {
            const [loadedMembers, loadedTasks] = await Promise.all([
                getProjectMembers(project.id).catch(() => []),
                getProjectTasks(project.id).catch(() => []),
            ])
            setDetailsMembers(Array.isArray(loadedMembers) ? loadedMembers : [])
            setDetailsTasks(Array.isArray(loadedTasks) ? loadedTasks : [])
        } finally {
            setDetailsLoading(false)
        }
    }

    async function handleAddMemberToProject(event) {
        event.preventDefault()
        if (!detailsProject || !selectedMemberId || memberSaving) return
        setMemberSaving(true)
        try {
            await addProjectMember(detailsProject.id, selectedMemberId)
            const refreshed = await getProjectMembers(detailsProject.id)
            setDetailsMembers(Array.isArray(refreshed) ? refreshed : [])
            setSelectedMemberId('')
            await loadWorkspace(organizationId)
            setFeedback('Added member to project.')
        } catch (requestError) {
            setError(requestError.message || 'Unable to add project member.')
        } finally {
            setMemberSaving(false)
        }
    }

    async function handleRemoveMemberFromProject(memberUserId) {
        if (!detailsProject || memberSaving) return
        setMemberSaving(true)
        try {
            await removeProjectMember(detailsProject.id, memberUserId)
            setDetailsMembers((prev) => prev.filter((m) => m.id !== memberUserId))
            await loadWorkspace(organizationId)
            setFeedback('Removed member from project.')
        } catch (requestError) {
            setError(requestError.message || 'Unable to remove project member.')
        } finally {
            setMemberSaving(false)
        }
    }

    async function handleCreateTaskInsideDetails(event) {
        event.preventDefault()
        if (!detailsProject || taskSaving) return
        if (!taskForm.title.trim()) return
        if (taskForm.dueDate) {
            const dateError = validateDateRange({ dueDate: taskForm.dueDate, isEditing: false })
            if (dateError) {
                setError(dateError)
                return
            }
        }
        setTaskSaving(true)
        try {
            await createProjectTask({
                projectId: detailsProject.id,
                title: taskForm.title.trim(),
                description: taskForm.description.trim() || undefined,
                priority: taskForm.priority,
                assigneeId: taskForm.assigneeId || undefined,
                dueDate: taskForm.dueDate || undefined,
            })
            const refreshedTasks = await getProjectTasks(detailsProject.id)
            setDetailsTasks(Array.isArray(refreshedTasks) ? refreshedTasks : [])
            setTaskForm(EMPTY_TASK_FORM)
            await loadWorkspace(organizationId)
            setFeedback('Task created.')
        } catch (requestError) {
            setError(requestError.message || 'Unable to create task.')
        } finally {
            setTaskSaving(false)
        }
    }

    function openDeleteModal(project) {
        setDeleteError('')
        setDeleteTarget(project)
    }

    async function handleConfirmDelete() {
        if (!deleteTarget || isDeleting) return
        setIsDeleting(true)
        setDeleteError('')
        try {
            await deleteProject(deleteTarget.id)
            const deletedName = deleteTarget.name
            const deletedId = deleteTarget.id
            setProjects((prev) => prev.filter((p) => p.id !== deletedId))
            setDetailsProject((prev) => (prev?.id === deletedId ? null : prev))
            setDeleteTarget(null)
            setFeedback(`Deleted project "${deletedName}".`)
        } catch (requestError) {
            setDeleteError(requestError.message || 'Unable to delete project.')
        } finally {
            setIsDeleting(false)
        }
    }

    function handleNavigateToTasks(projectId) {
        if (userRole === 'MEMBER') {
            navigate('/developer/tasks')
        } else {
            navigate(`/tasks?project=${encodeURIComponent(projectId)}`)
        }
    }

    const availableMembersForProject = useMemo(() => {
        const assignedIds = new Set(detailsMembers.map((m) => m.id))
        return orgMembers.filter((m) => !assignedIds.has(m.userId || m.id))
    }, [orgMembers, detailsMembers])

    function renderAvatarStack(project) {
        const members = Array.isArray(project.members) ? project.members : []
        const totalCount = Number(project.memberCount ?? members.length)
        if (totalCount === 0) {
            return <span className="avatar-count-label">Unassigned</span>
        }
        const visible = members.slice(0, 4)
        const overflow = Math.max(0, totalCount - visible.length)
        return (
            <div className="avatar-stack-wrap">
                <div className="avatar-stack">
                    {visible.map((member) => (
                        <span
                            key={member.id}
                            className="avatar-chip"
                            title={member.name || member.email || 'Member'}
                        >
                            {getUserInitials(member.name || member.email || 'U')}
                        </span>
                    ))}
                    {overflow > 0 && (
                        <span className="avatar-chip overflow" title={`${overflow} more`}>
                            +{overflow}
                        </span>
                    )}
                </div>
                <span className="avatar-count-label">
                    {totalCount} {totalCount === 1 ? 'member' : 'members'}
                </span>
            </div>
        )
    }

    function renderActionMenu(project) {
        const isOpen = openMenuId === project.id
        return (
            <div
                className="project-menu-wrap"
                onClick={(event) => event.stopPropagation()}
            >
                <button
                    type="button"
                    className="project-menu-trigger"
                    aria-label={`Actions for ${project.name}`}
                    aria-expanded={isOpen}
                    onClick={(event) => {
                        event.stopPropagation()
                        setOpenMenuId((prev) => (prev === project.id ? null : project.id))
                    }}
                >
                    <svg width="16" height="16" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
                        <circle cx="8" cy="3" r="1.4" />
                        <circle cx="8" cy="8" r="1.4" />
                        <circle cx="8" cy="13" r="1.4" />
                    </svg>
                </button>
                {isOpen && (
                    <div className="project-menu-dropdown" role="menu">
                        <button
                            type="button"
                            className="project-menu-item"
                            role="menuitem"
                            onClick={() => {
                                setOpenMenuId(null)
                                openDetailsModal(project, 'overview')
                            }}
                        >
                            View Details
                        </button>
                        <button
                            type="button"
                            className="project-menu-item"
                            role="menuitem"
                            onClick={() => {
                                setOpenMenuId(null)
                                handleNavigateToTasks(project.id)
                            }}
                        >
                            View Tasks
                        </button>
                        {project.canManage && (
                            <>
                                <button
                                    type="button"
                                    className="project-menu-item"
                                    role="menuitem"
                                    onClick={() => {
                                        setOpenMenuId(null)
                                        openEditModal(project)
                                    }}
                                >
                                    Edit Project
                                </button>
                                <button
                                    type="button"
                                    className="project-menu-item"
                                    role="menuitem"
                                    onClick={() => {
                                        setOpenMenuId(null)
                                        openDetailsModal(project, 'team')
                                    }}
                                >
                                    Manage Team
                                </button>
                                <button
                                    type="button"
                                    className="project-menu-item"
                                    role="menuitem"
                                    onClick={() => {
                                        setOpenMenuId(null)
                                        handleArchiveToggle(project)
                                    }}
                                >
                                    {project.status === 'ARCHIVED' ? 'Restore Project' : 'Archive Project'}
                                </button>
                                <div className="project-menu-divider" />
                                <button
                                    type="button"
                                    className="project-menu-item danger"
                                    role="menuitem"
                                    onClick={() => {
                                        setOpenMenuId(null)
                                        openDeleteModal(project)
                                    }}
                                >
                                    Delete Project
                                </button>
                            </>
                        )}
                    </div>
                )}
            </div>
        )
    }

    return (
        <div className="projects-page">
            {/* Header */}
            <header className="projects-header">
                <div className="projects-header-left">
                    <div className="projects-eyebrow-row">
                        <span className="projects-eyebrow">WORKSPACE • PORTFOLIO</span>
                        <span className="projects-role-pill">Role: {userRole}</span>
                    </div>
                    <h1 className="projects-title">{isManagerView ? 'My Projects' : 'Projects'}</h1>
                    <p className="projects-subtitle">
                        Plan milestones, track task delivery, and coordinate your project teams across every workspace.
                    </p>
                </div>

                <div className="projects-header-actions">
                    {organizations.length > 1 && (
                        <select
                            className="projects-org-select"
                            value={organizationId}
                            onChange={(event) => setOrganizationId(event.target.value)}
                            aria-label="Select organization"
                        >
                            {organizations.map((org) => (
                                <option key={org.id} value={org.id}>{org.name}</option>
                            ))}
                        </select>
                    )}

                    <div className="projects-view-toggle" role="group" aria-label="View mode">
                        <button
                            type="button"
                            className={`projects-view-btn ${viewMode === 'grid' ? 'active' : ''}`}
                            onClick={() => handleViewToggle('grid')}
                        >
                            Grid
                        </button>
                        <button
                            type="button"
                            className={`projects-view-btn ${viewMode === 'list' ? 'active' : ''}`}
                            onClick={() => handleViewToggle('list')}
                        >
                            List
                        </button>
                    </div>

                    {canCreateProjects && (
                        <button
                            type="button"
                            className="projects-primary-btn"
                            onClick={openCreateModal}
                        >
                            + Create Project
                        </button>
                    )}
                </div>
            </header>

            {/* Feedback / Error Banners */}
            {feedback && (
                <div className="projects-banner projects-banner-success" role="status">
                    <span>{feedback}</span>
                    <button type="button" className="projects-banner-btn" onClick={() => setFeedback('')}>
                        Dismiss
                    </button>
                </div>
            )}

            {error && (
                <div className="projects-banner projects-banner-error" role="alert">
                    <span>{error}</span>
                    <button
                        type="button"
                        className="projects-banner-btn"
                        onClick={() => loadWorkspace(organizationId)}
                    >
                        Retry
                    </button>
                </div>
            )}

            {/* 4 Compact Stat Cards */}
            {loading ? (
                <div className="projects-stats-grid" aria-label="Loading project statistics">
                    {[1, 2, 3, 4].map((idx) => (
                        <div key={idx} className="skeleton-box skeleton-stat" />
                    ))}
                </div>
            ) : (
                <section className="projects-stats-grid" aria-label="Project overview metrics">
                    <button
                        type="button"
                        className={`projects-stat-card clickable ${statusFilter === 'ALL' && !overdueOnly ? 'active' : ''}`}
                        onClick={() => {
                            setStatusFilter('ALL')
                            setOverdueOnly(false)
                        }}
                    >
                        <div className="projects-stat-icon total">
                            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                                <path d="M3 7a2 2 0 0 1 2-2h5l2 2h7a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />
                            </svg>
                        </div>
                        <div className="projects-stat-meta">
                            <span className="projects-stat-label">Total Projects</span>
                            <span className="projects-stat-value">{stats.total}</span>
                        </div>
                    </button>

                    <button
                        type="button"
                        className={`projects-stat-card clickable ${statusFilter === 'ACTIVE' && !overdueOnly ? 'active' : ''}`}
                        onClick={() => {
                            setOverdueOnly(false)
                            setStatusFilter((prev) => (prev === 'ACTIVE' ? 'ALL' : 'ACTIVE'))
                        }}
                    >
                        <div className="projects-stat-icon active">
                            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                                <polyline points="13 2 3 14 12 14 11 22 21 10 12 10 13 2" />
                            </svg>
                        </div>
                        <div className="projects-stat-meta">
                            <span className="projects-stat-label">Active Projects</span>
                            <span className="projects-stat-value">{stats.active}</span>
                        </div>
                    </button>

                    <button
                        type="button"
                        className={`projects-stat-card clickable ${statusFilter === 'COMPLETED' && !overdueOnly ? 'active' : ''}`}
                        onClick={() => {
                            setOverdueOnly(false)
                            setStatusFilter((prev) => (prev === 'COMPLETED' ? 'ALL' : 'COMPLETED'))
                        }}
                    >
                        <div className="projects-stat-icon completed">
                            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                                <path d="M22 11.08V12a10 10 0 1 1-5.93-9.14" />
                                <polyline points="22 4 12 14.01 9 11.01" />
                            </svg>
                        </div>
                        <div className="projects-stat-meta">
                            <span className="projects-stat-label">Completed Projects</span>
                            <span className="projects-stat-value">{stats.completed}</span>
                        </div>
                    </button>

                    <button
                        type="button"
                        className={`projects-stat-card clickable ${overdueOnly ? 'active' : ''}`}
                        onClick={() => {
                            setStatusFilter('ALL')
                            setOverdueOnly((prev) => !prev)
                        }}
                    >
                        <div className="projects-stat-icon overdue">
                            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                                <circle cx="12" cy="12" r="10" />
                                <polyline points="12 6 12 12 16 14" />
                            </svg>
                        </div>
                        <div className="projects-stat-meta">
                            <span className="projects-stat-label">Overdue Projects</span>
                            <span className="projects-stat-value">{stats.overdue}</span>
                        </div>
                    </button>
                </section>
            )}

            {/* Search & Filter Toolbar */}
            <section className="projects-toolbar" aria-label="Search and filter projects">
                <div className="projects-search-wrap">
                    <svg className="projects-search-icon" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                        <circle cx="11" cy="11" r="8" />
                        <line x1="21" y1="21" x2="16.65" y2="16.65" />
                    </svg>
                    <input
                        type="search"
                        className="projects-search-input"
                        placeholder="Search projects by name..."
                        value={searchQuery}
                        onChange={(event) => setSearchQuery(event.target.value)}
                    />
                </div>

                <div className="projects-filter-group">
                    <select
                        className="projects-filter-select"
                        value={statusFilter}
                        onChange={(event) => setStatusFilter(event.target.value)}
                        aria-label="Filter by status"
                    >
                        <option value="ALL">All Statuses</option>
                        <option value="ACTIVE">Active</option>
                        <option value="PLANNING">Planning</option>
                        <option value="ON_HOLD">On Hold</option>
                        <option value="COMPLETED">Completed</option>
                        <option value="ARCHIVED">Archived</option>
                    </select>

                    <select
                        className="projects-filter-select"
                        value={priorityFilter}
                        onChange={(event) => setPriorityFilter(event.target.value)}
                        aria-label="Filter by priority"
                    >
                        <option value="ALL">All Priorities</option>
                        <option value="URGENT">Urgent</option>
                        <option value="HIGH">High</option>
                        <option value="MEDIUM">Medium</option>
                        <option value="LOW">Low</option>
                    </select>

                    <select
                        className="projects-filter-select"
                        value={teamFilter}
                        onChange={(event) => setTeamFilter(event.target.value)}
                        aria-label="Filter by team"
                    >
                        <option value="ALL">All Teams</option>
                        {teams.map((team) => (
                            <option key={team.id} value={team.id}>{team.name}</option>
                        ))}
                    </select>

                    <select
                        className="projects-filter-select"
                        value={sortBy}
                        onChange={(event) => setSortBy(event.target.value)}
                        aria-label="Sort projects"
                    >
                        <option value="RECENTLY_CREATED">Recently Created</option>
                        <option value="RECENTLY_UPDATED">Recently Updated</option>
                        <option value="NAME_ASC">Name A–Z</option>
                        <option value="DUE_DATE">Due Date</option>
                        <option value="PROGRESS">Progress</option>
                    </select>

                    {hasActiveFilters && (
                        <button type="button" className="projects-clear-btn" onClick={clearFilters}>
                            Clear Filters
                        </button>
                    )}
                </div>
            </section>

            {!loading && (
                <div className="projects-results-bar">
                    <span>
                        Showing <strong>{filteredProjects.length}</strong> of <strong>{projects.length}</strong> projects
                        {overdueOnly ? ' (Overdue only)' : ''}
                    </span>
                </div>
            )}

            {/* Main Content: Skeleton / Empty / Grid / List */}
            {loading ? (
                <div className="projects-grid" aria-label="Loading project cards">
                    {[1, 2, 3, 4, 5, 6].map((idx) => (
                        <div key={idx} className="skeleton-box skeleton-card" />
                    ))}
                </div>
            ) : projects.length === 0 ? (
                <div className="projects-empty">
                    <div className="projects-empty-icon">
                        <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                            <path d="M3 7a2 2 0 0 1 2-2h5l2 2h7a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />
                        </svg>
                    </div>
                    <h3>No projects yet</h3>
                    <p>
                        {canCreateProjects
                            ? 'Create your first project to organize tasks, assign teams, and track delivery milestones.'
                            : 'You have not been added to any organization projects yet.'}
                    </p>
                    {canCreateProjects && (
                        <button type="button" className="projects-primary-btn" onClick={openCreateModal}>
                            + Create Your First Project
                        </button>
                    )}
                </div>
            ) : filteredProjects.length === 0 ? (
                <div className="projects-empty">
                    <h3>No matching projects</h3>
                    <p>Try adjusting your search query, status, priority, or team filters.</p>
                    <button type="button" className="projects-clear-btn" onClick={clearFilters}>
                        Clear Filters
                    </button>
                </div>
            ) : viewMode === 'grid' ? (
                <section className="projects-grid" aria-label="Project cards">
                    {filteredProjects.map((project) => {
                        const palette = getMonogramPalette(project.key || project.name)
                        const progress = getProgressMetrics(project)
                        const overdue = isProjectOverdue(project)
                        const teamName = project.teamId ? teamMap.get(project.teamId) : null

                        return (
                            <article
                                key={project.id}
                                className="project-card"
                                onClick={() => openDetailsModal(project, 'overview')}
                            >
                                <div>
                                    <div className="project-card-top">
                                        <div className="project-card-identity">
                                            <div
                                                className="project-monogram"
                                                style={{ background: palette.bg, color: palette.color }}
                                            >
                                                {(project.key || project.name || 'PRJ').slice(0, 3).toUpperCase()}
                                            </div>
                                            <div className="project-card-title-wrap">
                                                <h3 className="project-card-name" title={project.name}>{project.name}</h3>
                                                <div className="project-card-key-row">
                                                    <span className="project-key-tag">{project.key || 'PRJ'}</span>
                                                    {teamName && <span className="team-pill" title={teamName}>{teamName}</span>}
                                                </div>
                                            </div>
                                        </div>

                                        <div className="project-card-top-right">
                                            <span className={`status-badge status-${project.status}`}>
                                                {STATUS_LABELS[project.status] || project.status}
                                            </span>
                                            {renderActionMenu(project)}
                                        </div>
                                    </div>

                                    <p className={`project-card-desc ${project.description ? '' : 'empty'}`} style={{ marginTop: 12 }}>
                                        {project.description || 'No description provided.'}
                                    </p>

                                    <div className="project-card-badges" style={{ marginTop: 10 }}>
                                        <span className={`priority-badge priority-${project.priority}`}>
                                            {PRIORITY_LABELS[project.priority] || project.priority}
                                        </span>
                                        {overdue && <span className="overdue-pill">Overdue</span>}
                                    </div>

                                    <div className="project-dates-row" style={{ marginTop: 12 }}>
                                        <span>Start: {formatDate(project.startDate || project.createdAt)}</span>
                                        <span className={overdue ? 'project-date-overdue' : ''}>
                                            Due: {formatDate(project.dueDate)}
                                        </span>
                                    </div>

                                    <div className="project-progress-block" style={{ marginTop: 12 }}>
                                        <div className="project-progress-header">
                                            <span className="project-progress-label">
                                                {progress.completed}/{progress.total} tasks completed
                                            </span>
                                            <span className="project-progress-pct">{progress.pct}%</span>
                                        </div>
                                        <div className="project-progress-track">
                                            <div
                                                className={`project-progress-fill ${progress.pct === 100 && progress.total > 0 ? 'complete' : ''}`}
                                                style={{ width: `${progress.pct}%` }}
                                            />
                                        </div>
                                    </div>
                                </div>

                                <footer className="project-card-footer">
                                    {renderAvatarStack(project)}
                                    <div
                                        className="project-footer-actions"
                                        onClick={(event) => event.stopPropagation()}
                                    >
                                        <button
                                            type="button"
                                            className="project-ghost-btn"
                                            onClick={() => openDetailsModal(project, 'overview')}
                                        >
                                            View Project
                                        </button>
                                        {project.canManage && (
                                            <button
                                                type="button"
                                                className="project-ghost-btn"
                                                onClick={() => openEditModal(project)}
                                            >
                                                Edit
                                            </button>
                                        )}
                                    </div>
                                </footer>
                            </article>
                        )
                    })}
                </section>
            ) : (
                <section className="projects-table-card" aria-label="Projects list view">
                    <table className="projects-table">
                        <thead>
                            <tr>
                                <th>Project</th>
                                <th>Status</th>
                                <th>Priority</th>
                                <th>Progress</th>
                                <th>Members</th>
                                <th>Due Date</th>
                                <th style={{ textAlign: 'right' }}>Actions</th>
                            </tr>
                        </thead>
                        <tbody>
                            {filteredProjects.map((project) => {
                                const palette = getMonogramPalette(project.key || project.name)
                                const progress = getProgressMetrics(project)
                                const overdue = isProjectOverdue(project)
                                return (
                                    <tr key={project.id} onClick={() => openDetailsModal(project, 'overview')}>
                                        <td>
                                            <div className="project-card-identity">
                                                <div
                                                    className="project-monogram"
                                                    style={{ background: palette.bg, color: palette.color, width: 32, height: 32 }}
                                                >
                                                    {(project.key || project.name || 'PRJ').slice(0, 3).toUpperCase()}
                                                </div>
                                                <div>
                                                    <div style={{ fontWeight: 700, color: 'var(--ink)' }}>{project.name}</div>
                                                    <div style={{ fontSize: 12, color: 'var(--muted)' }}>
                                                        {project.key || 'PRJ'}
                                                        {project.teamId && teamMap.get(project.teamId) ? ` • ${teamMap.get(project.teamId)}` : ''}
                                                    </div>
                                                </div>
                                            </div>
                                        </td>
                                        <td>
                                            <span className={`status-badge status-${project.status}`}>
                                                {STATUS_LABELS[project.status] || project.status}
                                            </span>
                                        </td>
                                        <td>
                                            <span className={`priority-badge priority-${project.priority}`}>
                                                {PRIORITY_LABELS[project.priority] || project.priority}
                                            </span>
                                        </td>
                                        <td style={{ minWidth: 150 }}>
                                            <div className="project-progress-block">
                                                <div className="project-progress-header">
                                                    <span className="project-progress-label">{progress.completed}/{progress.total}</span>
                                                    <span className="project-progress-pct">{progress.pct}%</span>
                                                </div>
                                                <div className="project-progress-track">
                                                    <div
                                                        className={`project-progress-fill ${progress.pct === 100 && progress.total > 0 ? 'complete' : ''}`}
                                                        style={{ width: `${progress.pct}%` }}
                                                    />
                                                </div>
                                            </div>
                                        </td>
                                        <td>{renderAvatarStack(project)}</td>
                                        <td>
                                            <span className={overdue ? 'project-date-overdue' : ''}>
                                                {formatDate(project.dueDate)}
                                            </span>
                                        </td>
                                        <td onClick={(event) => event.stopPropagation()}>
                                            <div className="projects-table-actions">
                                                <button
                                                    type="button"
                                                    className="project-ghost-btn"
                                                    onClick={() => openDetailsModal(project, 'overview')}
                                                >
                                                    View
                                                </button>
                                                {project.canManage && (
                                                    <button
                                                        type="button"
                                                        className="project-ghost-btn"
                                                        onClick={() => openEditModal(project)}
                                                    >
                                                        Edit
                                                    </button>
                                                )}
                                                {renderActionMenu(project)}
                                            </div>
                                        </td>
                                    </tr>
                                )
                            })}
                        </tbody>
                    </table>
                </section>
            )}

            {/* Create / Edit Project Modal */}
            {formModalOpen && (
                <div
                    className="projects-modal-backdrop"
                    onClick={() => {
                        if (!savingProject) setFormModalOpen(false)
                    }}
                >
                    <div className="projects-modal" onClick={(event) => event.stopPropagation()}>
                        <div className="projects-modal-header">
                            <div>
                                <h2 className="projects-modal-title">
                                    {editingProject ? 'Edit Project' : 'Create New Project'}
                                </h2>
                                <p className="projects-modal-subtitle">
                                    {editingProject
                                        ? 'Update project details, schedule, and team assignment.'
                                        : 'Set up a new project workspace for your organization.'}
                                </p>
                            </div>
                            <button
                                type="button"
                                className="projects-modal-close"
                                aria-label="Close modal"
                                onClick={() => !savingProject && setFormModalOpen(false)}
                            >
                                ×
                            </button>
                        </div>

                        {formError && (
                            <div className="projects-banner projects-banner-error" role="alert">
                                <span>{formError}</span>
                            </div>
                        )}

                        <form onSubmit={handleSubmitProject} className="projects-form-grid">
                            <div className="projects-field">
                                <label htmlFor="project-name-input">Project Name *</label>
                                <input
                                    id="project-name-input"
                                    type="text"
                                    required
                                    value={projectForm.name}
                                    onChange={(event) => setProjectForm((prev) => ({ ...prev, name: event.target.value }))}
                                    placeholder="e.g. Customer Portal v2"
                                />
                            </div>

                            <div className="projects-field">
                                <label htmlFor="project-key-input">Project Key</label>
                                <input
                                    id="project-key-input"
                                    type="text"
                                    maxLength={10}
                                    value={projectForm.key}
                                    onChange={(event) => setProjectForm((prev) => ({ ...prev, key: event.target.value.toUpperCase() }))}
                                    placeholder="e.g. CPORT"
                                />
                            </div>

                            <div className="projects-field full">
                                <label htmlFor="project-desc-input">Description</label>
                                <textarea
                                    id="project-desc-input"
                                    rows={3}
                                    value={projectForm.description}
                                    onChange={(event) => setProjectForm((prev) => ({ ...prev, description: event.target.value }))}
                                    placeholder="Goals, deliverables, and scope..."
                                />
                            </div>

                            <div className="projects-field">
                                <label htmlFor="project-status-select">Status</label>
                                <select
                                    id="project-status-select"
                                    value={projectForm.status}
                                    onChange={(event) => setProjectForm((prev) => ({ ...prev, status: event.target.value }))}
                                >
                                    <option value="PLANNING">Planning</option>
                                    <option value="ACTIVE">Active</option>
                                    <option value="ON_HOLD">On Hold</option>
                                    <option value="COMPLETED">Completed</option>
                                    <option value="ARCHIVED">Archived</option>
                                </select>
                            </div>

                            <div className="projects-field">
                                <label htmlFor="project-priority-select">Priority</label>
                                <select
                                    id="project-priority-select"
                                    value={projectForm.priority}
                                    onChange={(event) => setProjectForm((prev) => ({ ...prev, priority: event.target.value }))}
                                >
                                    <option value="LOW">Low</option>
                                    <option value="MEDIUM">Medium</option>
                                    <option value="HIGH">High</option>
                                    <option value="URGENT">Urgent</option>
                                </select>
                            </div>

                            <div className="projects-field">
                                <label htmlFor="project-visibility-select">Visibility</label>
                                <select
                                    id="project-visibility-select"
                                    value={projectForm.visibility}
                                    onChange={(event) => setProjectForm((prev) => ({ ...prev, visibility: event.target.value }))}
                                >
                                    <option value="ORGANIZATION">Organization-wide</option>
                                    <option value="MEMBERS_ONLY">Members Only</option>
                                </select>
                            </div>

                            <div className="projects-field">
                                <label htmlFor="project-team-select">Assigned Team</label>
                                <select
                                    id="project-team-select"
                                    value={projectForm.teamId}
                                    onChange={(event) => setProjectForm((prev) => ({ ...prev, teamId: event.target.value }))}
                                >
                                    <option value="">No team assigned</option>
                                    {teams.map((team) => (
                                        <option key={team.id} value={team.id}>{team.name}</option>
                                    ))}
                                </select>
                            </div>

                            <div className="projects-field">
                                <label htmlFor="project-start-input">Start Date</label>
                                <input
                                    id="project-start-input"
                                    type="date"
                                    min={getStartDateMin({
                                        isEditing: Boolean(editingProject),
                                        initialStartDate: editingProject ? toDateInputValue(editingProject.startDate) : '',
                                    })}
                                    value={projectForm.startDate}
                                    onChange={(event) => {
                                        const nextStart = event.target.value
                                        const initialStartDate = editingProject ? toDateInputValue(editingProject.startDate) : ''
                                        const initialDueDate = editingProject ? toDateInputValue(editingProject.dueDate) : ''
                                        const shouldClearDue = Boolean(projectForm.dueDate && nextStart && projectForm.dueDate < nextStart)
                                        const nextDue = shouldClearDue ? '' : projectForm.dueDate
                                        setProjectForm((prev) => ({
                                            ...prev,
                                            startDate: nextStart,
                                            dueDate: nextDue,
                                        }))
                                        const dateError = validateDateRange({
                                            startDate: nextStart,
                                            dueDate: nextDue,
                                            isEditing: Boolean(editingProject),
                                            initialStartDate,
                                            initialDueDate,
                                        })
                                        setFormError(
                                            dateError || (shouldClearDue ? 'Due date was cleared because it was earlier than the new start date.' : '')
                                        )
                                    }}
                                />
                            </div>

                            <div className="projects-field">
                                <label htmlFor="project-due-input">Due Date</label>
                                <input
                                    id="project-due-input"
                                    type="date"
                                    min={getDueDateMin(projectForm.startDate, {
                                        isEditing: Boolean(editingProject),
                                        initialDueDate: editingProject ? toDateInputValue(editingProject.dueDate) : '',
                                    })}
                                    value={projectForm.dueDate}
                                    onChange={(event) => {
                                        const nextDue = event.target.value
                                        const initialStartDate = editingProject ? toDateInputValue(editingProject.startDate) : ''
                                        const initialDueDate = editingProject ? toDateInputValue(editingProject.dueDate) : ''
                                        setProjectForm((prev) => ({ ...prev, dueDate: nextDue }))
                                        setFormError(
                                            validateDateRange({
                                                startDate: projectForm.startDate,
                                                dueDate: nextDue,
                                                isEditing: Boolean(editingProject),
                                                initialStartDate,
                                                initialDueDate,
                                            })
                                        )
                                    }}
                                />
                            </div>

                            <div className="projects-field full projects-modal-footer">
                                <button
                                    type="button"
                                    className="projects-secondary-btn"
                                    disabled={savingProject}
                                    onClick={() => setFormModalOpen(false)}
                                >
                                    Cancel
                                </button>
                                <button
                                    type="submit"
                                    className="projects-primary-btn"
                                    disabled={savingProject}
                                >
                                    {savingProject
                                        ? (editingProject ? 'Saving...' : 'Creating...')
                                        : (editingProject ? 'Save Changes' : 'Create Project')}
                                </button>
                            </div>
                        </form>
                    </div>
                </div>
            )}

            {/* Project Details Modal */}
            {detailsProject && (
                <div className="projects-modal-backdrop" onClick={() => setDetailsProject(null)}>
                    <div className="projects-modal wide" onClick={(event) => event.stopPropagation()}>
                        <div className="projects-modal-header">
                            <div>
                                <div className="project-card-badges" style={{ marginBottom: 6 }}>
                                    <span className="project-key-tag">{detailsProject.key || 'PRJ'}</span>
                                    <span className={`status-badge status-${detailsProject.status}`}>
                                        {STATUS_LABELS[detailsProject.status] || detailsProject.status}
                                    </span>
                                    <span className={`priority-badge priority-${detailsProject.priority}`}>
                                        {PRIORITY_LABELS[detailsProject.priority] || detailsProject.priority}
                                    </span>
                                </div>
                                <h2 className="projects-modal-title">{detailsProject.name}</h2>
                                <p className="projects-modal-subtitle">
                                    Lead: {detailsProject.lead || 'Unassigned'} • Start: {formatDate(detailsProject.startDate || detailsProject.createdAt)} • Due: {formatDate(detailsProject.dueDate)}
                                </p>
                            </div>
                            <button
                                type="button"
                                className="projects-modal-close"
                                aria-label="Close details"
                                onClick={() => setDetailsProject(null)}
                            >
                                ×
                            </button>
                        </div>

                        <div className="projects-tabs">
                            <button
                                type="button"
                                className={`projects-tab ${detailsTab === 'overview' ? 'active' : ''}`}
                                onClick={() => setDetailsTab('overview')}
                            >
                                Overview
                            </button>
                            <button
                                type="button"
                                className={`projects-tab ${detailsTab === 'tasks' ? 'active' : ''}`}
                                onClick={() => setDetailsTab('tasks')}
                            >
                                Tasks ({detailsTasks.length})
                            </button>
                            <button
                                type="button"
                                className={`projects-tab ${detailsTab === 'team' ? 'active' : ''}`}
                                onClick={() => setDetailsTab('team')}
                            >
                                Team ({detailsMembers.length})
                            </button>
                        </div>

                        {detailsTab === 'overview' && (
                            <div className="projects-detail-list">
                                <p style={{ margin: 0, fontSize: 14, color: 'var(--ink)', lineHeight: 1.55 }}>
                                    {detailsProject.description || 'No description provided for this project.'}
                                </p>
                                <div className="project-progress-block" style={{ marginTop: 8 }}>
                                    <div className="project-progress-header">
                                        <span className="project-progress-label">
                                            Delivery Progress ({getProgressMetrics(detailsProject).completed}/{getProgressMetrics(detailsProject).total} tasks)
                                        </span>
                                        <span className="project-progress-pct">{getProgressMetrics(detailsProject).pct}%</span>
                                    </div>
                                    <div className="project-progress-track">
                                        <div
                                            className="project-progress-fill"
                                            style={{ width: `${getProgressMetrics(detailsProject).pct}%` }}
                                        />
                                    </div>
                                </div>
                                <div className="projects-modal-footer" style={{ marginTop: 8 }}>
                                    <button
                                        type="button"
                                        className="projects-secondary-btn"
                                        onClick={() => handleNavigateToTasks(detailsProject.id)}
                                    >
                                        Open in Tasks Board
                                    </button>
                                    {detailsProject.canManage && (
                                        <>
                                            <button
                                                type="button"
                                                className="projects-secondary-btn"
                                                onClick={() => {
                                                    const proj = detailsProject
                                                    setDetailsProject(null)
                                                    openEditModal(proj)
                                                }}
                                            >
                                                Edit Project
                                            </button>
                                            <button
                                                type="button"
                                                className="projects-danger-btn"
                                                onClick={() => openDeleteModal(detailsProject)}
                                            >
                                                Delete Project
                                            </button>
                                        </>
                                    )}
                                </div>
                            </div>
                        )}

                        {detailsTab === 'tasks' && (
                            <div className="projects-detail-list">
                                {detailsProject.canManage && (
                                    <form
                                        onSubmit={handleCreateTaskInsideDetails}
                                        style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 8 }}
                                    >
                                        <input
                                            type="text"
                                            placeholder="New task title..."
                                            value={taskForm.title}
                                            onChange={(event) => setTaskForm((prev) => ({ ...prev, title: event.target.value }))}
                                            style={{ flex: '1 1 200px', padding: '8px 12px', borderRadius: 8, border: '1px solid var(--line)' }}
                                        />
                                        <select
                                            value={taskForm.priority}
                                            onChange={(event) => setTaskForm((prev) => ({ ...prev, priority: event.target.value }))}
                                            style={{ padding: '8px 10px', borderRadius: 8, border: '1px solid var(--line)' }}
                                        >
                                            <option value="LOW">Low</option>
                                            <option value="MEDIUM">Medium</option>
                                            <option value="HIGH">High</option>
                                            <option value="URGENT">Urgent</option>
                                        </select>
                                        <input
                                            type="date"
                                            aria-label="Task due date"
                                            min={getTodayDateString()}
                                            value={taskForm.dueDate}
                                            onChange={(event) => {
                                                const nextDue = event.target.value
                                                setTaskForm((prev) => ({ ...prev, dueDate: nextDue }))
                                                setError(validateDateRange({ dueDate: nextDue, isEditing: false }))
                                            }}
                                            style={{ padding: '8px 10px', borderRadius: 8, border: '1px solid var(--line)' }}
                                        />
                                        <button type="submit" className="projects-primary-btn" disabled={taskSaving}>
                                            {taskSaving ? 'Adding...' : '+ Add Task'}
                                        </button>
                                    </form>
                                )}

                                {detailsLoading ? (
                                    <div className="skeleton-box" style={{ height: 84 }} />
                                ) : detailsTasks.length === 0 ? (
                                    <p style={{ margin: 0, color: 'var(--muted)', fontSize: 13 }}>No tasks in this project yet.</p>
                                ) : (
                                    detailsTasks.map((task) => (
                                        <div key={task.id} className="projects-detail-row">
                                            <div>
                                                <div style={{ fontWeight: 600, fontSize: 13 }}>{task.title}</div>
                                                <div style={{ fontSize: 12, color: 'var(--muted)' }}>
                                                    Status: {task.status} • Priority: {task.priority}
                                                    {task.dueDate ? ` • Due ${formatDate(task.dueDate)}` : ''}
                                                </div>
                                            </div>
                                            <span className={`priority-badge priority-${task.priority || 'MEDIUM'}`}>
                                                {task.priority || 'MEDIUM'}
                                            </span>
                                        </div>
                                    ))
                                )}
                            </div>
                        )}

                        {detailsTab === 'team' && (
                            <div className="projects-detail-list">
                                {detailsProject.canManage && (
                                    <form
                                        onSubmit={handleAddMemberToProject}
                                        style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 8 }}
                                    >
                                        <select
                                            value={selectedMemberId}
                                            onChange={(event) => setSelectedMemberId(event.target.value)}
                                            style={{ flex: '1 1 220px', padding: '8px 10px', borderRadius: 8, border: '1px solid var(--line)' }}
                                        >
                                            <option value="">Select organization member...</option>
                                            {availableMembersForProject.map((member) => {
                                                const uid = member.userId || member.id
                                                return (
                                                    <option key={uid} value={uid}>
                                                        {member.name || member.email} ({member.role})
                                                    </option>
                                                )
                                            })}
                                        </select>
                                        <button
                                            type="submit"
                                            className="projects-primary-btn"
                                            disabled={!selectedMemberId || memberSaving}
                                        >
                                            {memberSaving ? 'Adding...' : 'Add Member'}
                                        </button>
                                    </form>
                                )}

                                {detailsLoading ? (
                                    <div className="skeleton-box" style={{ height: 84 }} />
                                ) : detailsMembers.length === 0 ? (
                                    <p style={{ margin: 0, color: 'var(--muted)', fontSize: 13 }}>No members assigned yet.</p>
                                ) : (
                                    detailsMembers.map((member) => (
                                        <div key={member.id} className="projects-detail-row">
                                            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                                                <span className="avatar-chip" style={{ marginLeft: 0 }}>
                                                    {getUserInitials(member.name || member.email || 'U')}
                                                </span>
                                                <div>
                                                    <div style={{ fontWeight: 600, fontSize: 13 }}>{member.name || member.email}</div>
                                                    <div style={{ fontSize: 12, color: 'var(--muted)' }}>{member.email}</div>
                                                </div>
                                            </div>
                                            {detailsProject.canManage && (
                                                <button
                                                    type="button"
                                                    className="projects-secondary-btn"
                                                    style={{ height: 30, padding: '0 10px', fontSize: 12 }}
                                                    disabled={memberSaving}
                                                    onClick={() => handleRemoveMemberFromProject(member.id)}
                                                >
                                                    Remove
                                                </button>
                                            )}
                                        </div>
                                    ))
                                )}
                            </div>
                        )}
                    </div>
                </div>
            )}

            {/* Delete Project Confirmation Modal */}
            {deleteTarget && (
                <div
                    className="projects-modal-backdrop"
                    onClick={() => {
                        if (!isDeleting) setDeleteTarget(null)
                    }}
                >
                    <div className="projects-modal narrow" onClick={(event) => event.stopPropagation()}>
                        <div className="projects-modal-header">
                            <div>
                                <h2 className="projects-modal-title">Delete Project</h2>
                                <p className="projects-modal-subtitle">This action cannot be undone.</p>
                            </div>
                            <button
                                type="button"
                                className="projects-modal-close"
                                aria-label="Close delete confirmation"
                                disabled={isDeleting}
                                onClick={() => !isDeleting && setDeleteTarget(null)}
                            >
                                ×
                            </button>
                        </div>

                        {deleteError && (
                            <div className="projects-banner projects-banner-error" role="alert">
                                <span>{deleteError}</span>
                            </div>
                        )}

                        <p style={{ margin: 0, fontSize: 14, lineHeight: 1.55, color: 'var(--ink)' }}>
                            Are you sure you want to permanently delete{' '}
                            <strong>{deleteTarget.name}</strong>? All tasks and project memberships inside this
                            project will be removed, while organization users and teams will remain intact.
                        </p>

                        <div className="projects-modal-footer">
                            <button
                                type="button"
                                className="projects-secondary-btn"
                                disabled={isDeleting}
                                onClick={() => setDeleteTarget(null)}
                            >
                                Cancel
                            </button>
                            <button
                                type="button"
                                className="projects-danger-btn"
                                disabled={isDeleting}
                                onClick={handleConfirmDelete}
                            >
                                {isDeleting ? 'Deleting...' : 'Delete Project'}
                            </button>
                        </div>
                    </div>
                </div>
            )}
        </div>
    )
}
