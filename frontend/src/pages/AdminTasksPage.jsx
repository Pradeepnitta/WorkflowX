import { useCallback, useEffect, useMemo, useState } from 'react'
import { useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { getAccessToken, getCurrentUser } from '../services/authService.js'
import { getOrganizationMembers, getOrganizations } from '../services/organizationService.js'
import {
    createProjectTask,
    createProjectTaskComment,
    deleteProjectTask,
    getProjectTaskAttachments,
    getProjectTaskComments,
    getProjectTaskReviews,
    getProjectTasks,
    getProjects,
    updateProjectTask,
} from '../services/projectService.js'
import { connectSocket } from '../services/socketService.js'
import {
    getDueDateMin,
    getStartDateMin,
    getTodayDateString,
    toDateInputValue,
    validateDateRange,
} from '../utils/dateUtils.js'
import '../App.css'
import './AdminTasksPage.css'

const PAGE_SIZE = 12
const PRIORITY_WEIGHT = { URGENT: 0, HIGH: 1, MEDIUM: 2, LOW: 3 }

const EMPTY_FORM = {
    title: '',
    description: '',
    projectId: '',
    assigneeId: '',
    priority: 'MEDIUM',
    status: 'TODO',
    startDate: '',
    dueDate: '',
}

function formatDate(value) {
    if (!value) return '—'
    const d = new Date(value)
    if (Number.isNaN(d.getTime())) return '—'
    return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })
}

function isTaskOverdue(task) {
    if (!task?.dueDate || task.status === 'COMPLETED') return false
    const due = toDateInputValue(task.dueDate)
    return Boolean(due && due < getTodayDateString())
}

export default function AdminTasksPage() {
    const navigate = useNavigate()
    const { taskId: routeTaskId } = useParams()
    const [searchParams, setSearchParams] = useSearchParams()
    const queryTaskId = searchParams.get('taskId') || ''
    const queryProjectId = searchParams.get('project') || ''

    const [currentUser, setCurrentUser] = useState(null)
    const [organizations, setOrganizations] = useState([])
    const [organizationId, setOrganizationId] = useState('')
    const [projects, setProjects] = useState([])
    const [members, setMembers] = useState([])
    const [tasks, setTasks] = useState([])

    const [scope, setScope] = useState('ALL')
    const [viewMode, setViewMode] = useState('list')
    const [searchQuery, setSearchQuery] = useState('')
    const [projectFilter, setProjectFilter] = useState(queryProjectId || 'ALL')
    const [prevQueryProject, setPrevQueryProject] = useState(queryProjectId)
    if (prevQueryProject !== queryProjectId) {
        setPrevQueryProject(queryProjectId)
        const matched = projects.find((p) => p.id === queryProjectId || String(p.name || '').toLowerCase() === queryProjectId.toLowerCase())
        setProjectFilter(matched ? matched.id : (queryProjectId || 'ALL'))
    }
    const [assigneeFilter, setAssigneeFilter] = useState('ALL')
    const [statusFilter, setStatusFilter] = useState('ALL')
    const [priorityFilter, setPriorityFilter] = useState('ALL')
    const [dueFilter, setDueFilter] = useState('ALL')
    const [sortBy, setSortBy] = useState('CREATED_DESC')
    const [page, setPage] = useState(1)

    const [formModalOpen, setFormModalOpen] = useState(false)
    const [editingTask, setEditingTask] = useState(null)
    const [taskForm, setTaskForm] = useState(EMPTY_FORM)
    const [formError, setFormError] = useState('')
    const [saving, setSaving] = useState(false)

    const [detailsTask, setDetailsTask] = useState(null)
    const [detailsLoading, setDetailsLoading] = useState(false)
    const [comments, setComments] = useState([])
    const [attachments, setAttachments] = useState([])
    const [reviews, setReviews] = useState([])
    const [newComment, setNewComment] = useState('')

    const [deleteTarget, setDeleteTarget] = useState(null)
    const [deleting, setDeleting] = useState(false)

    const [loading, setLoading] = useState(true)
    const [error, setError] = useState('')
    const [feedback, setFeedback] = useState('')

    const loadAll = useCallback(async (orgId) => {
        if (!orgId) return
        const [loadedProjects, loadedMembers] = await Promise.all([
            getProjects(orgId),
            getOrganizationMembers(orgId).catch(() => []),
        ])
        const projList = Array.isArray(loadedProjects) ? loadedProjects : []
        const taskGroups = await Promise.all(
            projList.map(async (p) => {
                const list = await getProjectTasks(p.id).catch(() => [])
                return (Array.isArray(list) ? list : []).map((t) => ({
                    ...t,
                    projectName: p.name,
                }))
            })
        )
        return {
            projList,
            memberList: Array.isArray(loadedMembers) ? loadedMembers : [],
            allTasks: taskGroups.flat(),
        }
    }, [])

    useEffect(() => {
        let current = true
        Promise.all([getOrganizations(), getCurrentUser()])
            .then(([orgs, user]) => {
                if (!current) return
                setCurrentUser(user)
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
            .catch((err) => {
                if (current) {
                    setError(err.message || 'Unable to load workspace.')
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
        loadAll(organizationId)
            .then((data) => {
                if (!current || !data) return
                setProjects(data.projList)
                setMembers(data.memberList)
                setTasks(data.allTasks)
                setError('')
            })
            .catch((err) => {
                if (current) setError(err.message || 'Unable to load tasks.')
            })
            .finally(() => {
                if (current) setLoading(false)
            })
        return () => {
            current = false
        }
    }, [organizationId, loadAll])

    useEffect(() => {
        if (!organizationId) return
        const socket = connectSocket(getAccessToken())
        if (!socket) return
        const sync = () => {
            loadAll(organizationId)
                .then((data) => {
                    if (!data) return
                    setProjects(data.projList)
                    setMembers(data.memberList)
                    setTasks(data.allTasks)
                })
                .catch(() => null)
        }
        const events = [
            'task:created',
            'task:updated',
            'task:deleted',
            'project:created',
            'project:updated',
            'project:deleted',
        ]
        events.forEach((evt) => socket.on(evt, sync))
        return () => {
            events.forEach((evt) => socket.off(evt, sync))
        }
    }, [organizationId, loadAll])

    const openDetailsModal = useCallback(async (task) => {
        setDetailsTask(task)
        setDetailsLoading(true)
        setNewComment('')
        try {
            const [cList, aList, rList] = await Promise.all([
                getProjectTaskComments(task.id).catch(() => []),
                getProjectTaskAttachments(task.id).catch(() => []),
                getProjectTaskReviews(task.id).catch(() => []),
            ])
            setComments(Array.isArray(cList) ? cList : [])
            setAttachments(Array.isArray(aList) ? aList : [])
            setReviews(Array.isArray(rList) ? rList : [])
        } finally {
            setDetailsLoading(false)
        }
    }, [])

    useEffect(() => {
        const targetId = routeTaskId || queryTaskId
        if (!targetId || tasks.length === 0) return
        const found = tasks.find((t) => String(t.id) === String(targetId))
        if (!found) return
        const timer = setTimeout(() => {
            openDetailsModal(found)
        }, 0)
        return () => clearTimeout(timer)
    }, [routeTaskId, queryTaskId, tasks, openDetailsModal])

    useEffect(() => {
        if (!feedback) return
        const timer = setTimeout(() => setFeedback(''), 4000)
        return () => clearTimeout(timer)
    }, [feedback])

    const memberMap = useMemo(() => {
        const m = new Map()
        members.forEach((u) => m.set(u.userId || u.id, u.name || u.email))
        return m
    }, [members])

    const scopedTasks = useMemo(() => {
        if (scope === 'MINE' && currentUser?.id) {
            return tasks.filter((t) => String(t.assigneeId) === String(currentUser.id))
        }
        return tasks
    }, [tasks, scope, currentUser])

    const stats = useMemo(() => ({
        total: scopedTasks.length,
        todo: scopedTasks.filter((t) => t.status === 'TODO').length,
        inProgress: scopedTasks.filter((t) => t.status === 'IN_PROGRESS').length,
        inReview: scopedTasks.filter((t) => t.status === 'IN_REVIEW').length,
        completed: scopedTasks.filter((t) => t.status === 'COMPLETED').length,
        overdue: scopedTasks.filter(isTaskOverdue).length,
    }), [scopedTasks])

    const filteredTasks = useMemo(() => {
        const q = searchQuery.trim().toLowerCase()
        const today = getTodayDateString()
        const list = scopedTasks.filter((t) => {
            if (q && ![t.title, t.description, t.projectName].some((v) => String(v || '').toLowerCase().includes(q))) {
                return false
            }
            if (projectFilter !== 'ALL' && t.projectId !== projectFilter && String(t.projectName || '').toLowerCase() !== String(projectFilter || '').toLowerCase()) return false
            if (assigneeFilter !== 'ALL') {
                if (assigneeFilter === 'UNASSIGNED' && t.assigneeId) return false
                if (assigneeFilter !== 'UNASSIGNED' && t.assigneeId !== assigneeFilter) return false
            }
            if (statusFilter !== 'ALL' && t.status !== statusFilter) return false
            if (priorityFilter !== 'ALL' && t.priority !== priorityFilter) return false
            if (dueFilter !== 'ALL') {
                const due = toDateInputValue(t.dueDate)
                if (dueFilter === 'NO_DATE' && due) return false
                if (dueFilter === 'OVERDUE' && !isTaskOverdue(t)) return false
                if (dueFilter === 'TODAY' && due !== today) return false
                if (dueFilter === 'UPCOMING' && (!due || due <= today)) return false
            }
            return true
        })

        return [...list].sort((a, b) => {
            if (sortBy === 'DUE_ASC') {
                const aT = a.dueDate ? new Date(a.dueDate).getTime() : Number.POSITIVE_INFINITY
                const bT = b.dueDate ? new Date(b.dueDate).getTime() : Number.POSITIVE_INFINITY
                return aT - bT
            }
            if (sortBy === 'PRIORITY') {
                return (PRIORITY_WEIGHT[a.priority] ?? 9) - (PRIORITY_WEIGHT[b.priority] ?? 9)
            }
            return new Date(b.createdAt || 0) - new Date(a.createdAt || 0)
        })
    }, [scopedTasks, searchQuery, projectFilter, assigneeFilter, statusFilter, priorityFilter, dueFilter, sortBy])

    const totalPages = Math.max(1, Math.ceil(filteredTasks.length / PAGE_SIZE))
    const safePage = Math.min(page, totalPages)
    const paginatedTasks = filteredTasks.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE)

    const hasFilters = Boolean(
        searchQuery.trim()
        || projectFilter !== 'ALL'
        || assigneeFilter !== 'ALL'
        || statusFilter !== 'ALL'
        || priorityFilter !== 'ALL'
        || dueFilter !== 'ALL'
    )

    function clearFilters() {
        setSearchQuery('')
        setProjectFilter('ALL')
        setAssigneeFilter('ALL')
        setStatusFilter('ALL')
        setPriorityFilter('ALL')
        setDueFilter('ALL')
        setPage(1)
    }

    function openCreateModal() {
        setEditingTask(null)
        setFormError('')
        setTaskForm({
            ...EMPTY_FORM,
            projectId: projectFilter !== 'ALL' ? projectFilter : (projects[0]?.id || ''),
        })
        setFormModalOpen(true)
    }

    function openEditModal(task) {
        setEditingTask(task)
        setFormError('')
        setTaskForm({
            title: task.title || '',
            description: task.description || '',
            projectId: task.projectId || '',
            assigneeId: task.assigneeId || '',
            priority: task.priority || 'MEDIUM',
            status: task.status || 'TODO',
            startDate: toDateInputValue(task.startDate),
            dueDate: toDateInputValue(task.dueDate),
        })
        setFormModalOpen(true)
    }

    async function handleSaveTask(event) {
        event.preventDefault()
        if (saving) return
        if (!taskForm.title.trim() || !taskForm.projectId) {
            setFormError('Task title and project are required.')
            return
        }
        const dateError = validateDateRange({
            startDate: taskForm.startDate,
            dueDate: taskForm.dueDate,
            isEditing: Boolean(editingTask),
            initialStartDate: toDateInputValue(editingTask?.startDate),
            initialDueDate: toDateInputValue(editingTask?.dueDate),
        })
        if (dateError) {
            setFormError(dateError)
            return
        }
        setSaving(true)
        setFormError('')
        try {
            const payload = {
                title: taskForm.title.trim(),
                description: taskForm.description.trim() || null,
                projectId: taskForm.projectId,
                assigneeId: taskForm.assigneeId || null,
                priority: taskForm.priority,
                status: taskForm.status,
                startDate: taskForm.startDate || null,
                dueDate: taskForm.dueDate || null,
            }
            if (editingTask) {
                if (taskForm.status === editingTask.status) delete payload.status
                await updateProjectTask(editingTask.id, payload)
                setFeedback(`Updated task "${payload.title}".`)
            } else {
                await createProjectTask(payload)
                setFeedback(`Created task "${payload.title}".`)
            }
            setFormModalOpen(false)
            const refreshed = await loadAll(organizationId)
            if (refreshed) setTasks(refreshed.allTasks)
        } catch (err) {
            setFormError(err.message || 'Unable to save task.')
        } finally {
            setSaving(false)
        }
    }

    async function handleQuickStatusChange(task, nextStatus) {
        if (task.status === nextStatus || task.status === 'IN_REVIEW') return
        setError('')
        try {
            await updateProjectTask(task.id, { status: nextStatus })
            setTasks((prev) => prev.map((t) => (t.id === task.id ? { ...t, status: nextStatus } : t)))
            if (detailsTask?.id === task.id) {
                setDetailsTask((prev) => (prev ? { ...prev, status: nextStatus } : null))
            }
            setFeedback(`Updated "${task.title}" to ${nextStatus}.`)
        } catch (err) {
            setError(err.message || 'Unable to update task status.')
        }
    }

    async function handleConfirmDelete() {
        if (!deleteTarget || deleting) return
        setDeleting(true)
        setError('')
        try {
            await deleteProjectTask(deleteTarget.id)
            setTasks((prev) => prev.filter((t) => t.id !== deleteTarget.id))
            if (detailsTask?.id === deleteTarget.id) setDetailsTask(null)
            setFeedback(`Deleted task "${deleteTarget.title}".`)
            setDeleteTarget(null)
        } catch (err) {
            setError(err.message || 'Unable to delete task.')
        } finally {
            setDeleting(false)
        }
    }

    async function handleAddComment(event) {
        event.preventDefault()
        if (!detailsTask || !newComment.trim()) return
        try {
            const created = await createProjectTaskComment(detailsTask.id, newComment.trim())
            setComments((prev) => [...prev, created])
            setNewComment('')
        } catch (err) {
            setError(err.message || 'Unable to post comment.')
        }
    }

    function closeDetailsModal() {
        setDetailsTask(null)
        if (routeTaskId) {
            navigate('/tasks', { replace: true })
        } else if (queryTaskId) {
            const next = new URLSearchParams(searchParams)
            next.delete('taskId')
            setSearchParams(next, { replace: true })
        }
    }

    return (
        <div className="admin-tasks">
            {/* Header */}
            <header className="at-header">
                <div className="at-header-left">
                    <div className="at-eyebrow-row">
                        <span className="at-eyebrow">ADMIN WORKSPACE · TASK GOVERNANCE</span>
                        <span className="at-count-pill">{scopedTasks.length} tasks</span>
                    </div>
                    <h1 className="at-title">My Tasks</h1>
                    <p className="at-subtitle">
                        View and manage tasks available to your Admin account across organization projects.
                    </p>
                </div>

                <div className="at-header-actions">
                    {organizations.length > 1 && (
                        <select
                            className="at-input"
                            value={organizationId}
                            onChange={(e) => { setOrganizationId(e.target.value); setPage(1) }}
                            aria-label="Select organization"
                        >
                            {organizations.map((org) => (
                                <option key={org.id} value={org.id}>{org.name}</option>
                            ))}
                        </select>
                    )}
                    <div className="at-scope-toggle" role="group" aria-label="Task scope">
                        <button
                            type="button"
                            className={`at-scope-btn ${scope === 'ALL' ? 'active' : ''}`}
                            onClick={() => { setScope('ALL'); setPage(1) }}
                        >
                            All Workspace ({tasks.length})
                        </button>
                        <button
                            type="button"
                            className={`at-scope-btn ${scope === 'MINE' ? 'active' : ''}`}
                            onClick={() => { setScope('MINE'); setPage(1) }}
                        >
                            Assigned to Me
                        </button>
                    </div>

                    <div className="at-scope-toggle" role="group" aria-label="Layout">
                        <button
                            type="button"
                            className={`at-scope-btn ${viewMode === 'list' ? 'active' : ''}`}
                            onClick={() => setViewMode('list')}
                        >
                            List
                        </button>
                        <button
                            type="button"
                            className={`at-scope-btn ${viewMode === 'grid' ? 'active' : ''}`}
                            onClick={() => setViewMode('grid')}
                        >
                            Grid
                        </button>
                    </div>

                    <button
                        type="button"
                        className="at-btn-secondary"
                        onClick={() => loadAll(organizationId).then((d) => d && setTasks(d.allTasks)).catch((err) => setError(err?.message || 'Unable to refresh tasks.'))}
                    >
                        Refresh
                    </button>
                    <button
                        type="button"
                        className="at-btn-primary"
                        disabled={projects.length === 0}
                        onClick={openCreateModal}
                    >
                        + New Task
                    </button>
                </div>
            </header>

            {feedback && (
                <div style={{ padding: '10px 14px', borderRadius: 10, background: '#ecfdf5', color: '#065f46', fontSize: 13 }} role="status">
                    {feedback}
                </div>
            )}
            {error && (
                <div style={{ padding: '10px 14px', borderRadius: 10, background: '#fef2f2', color: '#991b1b', fontSize: 13 }} role="alert">
                    {error}
                </div>
            )}

            {/* 6 Task Statistics */}
            <section className="at-stats-grid" aria-label="Task statistics">
                <button type="button" className={`at-stat-card ${statusFilter === 'ALL' && dueFilter === 'ALL' ? 'active' : ''}`} onClick={() => { setStatusFilter('ALL'); setDueFilter('ALL') }}>
                    <span className="at-stat-label">Total Tasks</span>
                    <span className="at-stat-value">{stats.total}</span>
                </button>
                <button type="button" className={`at-stat-card ${statusFilter === 'TODO' ? 'active' : ''}`} onClick={() => setStatusFilter((s) => (s === 'TODO' ? 'ALL' : 'TODO'))}>
                    <span className="at-stat-label">To Do</span>
                    <span className="at-stat-value">{stats.todo}</span>
                </button>
                <button type="button" className={`at-stat-card ${statusFilter === 'IN_PROGRESS' ? 'active' : ''}`} onClick={() => setStatusFilter((s) => (s === 'IN_PROGRESS' ? 'ALL' : 'IN_PROGRESS'))}>
                    <span className="at-stat-label">In Progress</span>
                    <span className="at-stat-value">{stats.inProgress}</span>
                </button>
                <button type="button" className={`at-stat-card ${statusFilter === 'IN_REVIEW' ? 'active' : ''}`} onClick={() => setStatusFilter((s) => (s === 'IN_REVIEW' ? 'ALL' : 'IN_REVIEW'))}>
                    <span className="at-stat-label">In Review</span>
                    <span className="at-stat-value">{stats.inReview}</span>
                </button>
                <button type="button" className={`at-stat-card ${statusFilter === 'COMPLETED' ? 'active' : ''}`} onClick={() => setStatusFilter((s) => (s === 'COMPLETED' ? 'ALL' : 'COMPLETED'))}>
                    <span className="at-stat-label">Completed</span>
                    <span className="at-stat-value">{stats.completed}</span>
                </button>
                <button type="button" className={`at-stat-card ${dueFilter === 'OVERDUE' ? 'active' : ''}`} onClick={() => setDueFilter((d) => (d === 'OVERDUE' ? 'ALL' : 'OVERDUE'))}>
                    <span className="at-stat-label">Overdue</span>
                    <span className={`at-stat-value ${stats.overdue > 0 ? 'danger' : ''}`}>{stats.overdue}</span>
                </button>
            </section>

            {/* Search & Filters */}
            <section className="at-toolbar" aria-label="Task filters">
                <input
                    type="search"
                    className="at-input grow"
                    placeholder="Search tasks by title or description..."
                    value={searchQuery}
                    onChange={(e) => { setSearchQuery(e.target.value); setPage(1) }}
                />
                <select className="at-input" value={projectFilter} onChange={(e) => { setProjectFilter(e.target.value); setPage(1) }} aria-label="Filter by project">
                    <option value="ALL">All Projects</option>
                    {projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                </select>
                <select className="at-input" value={assigneeFilter} onChange={(e) => { setAssigneeFilter(e.target.value); setPage(1) }} aria-label="Filter by developer">
                    <option value="ALL">All Assignees</option>
                    <option value="UNASSIGNED">Unassigned</option>
                    {members.map((m) => (
                        <option key={m.userId || m.id} value={m.userId || m.id}>{m.name || m.email}</option>
                    ))}
                </select>
                <select className="at-input" value={statusFilter} onChange={(e) => { setStatusFilter(e.target.value); setPage(1) }} aria-label="Filter by status">
                    <option value="ALL">All Statuses</option>
                    <option value="TODO">To Do</option>
                    <option value="IN_PROGRESS">In Progress</option>
                    <option value="IN_REVIEW">In Review</option>
                    <option value="COMPLETED">Completed</option>
                </select>
                <select className="at-input" value={priorityFilter} onChange={(e) => { setPriorityFilter(e.target.value); setPage(1) }} aria-label="Filter by priority">
                    <option value="ALL">All Priorities</option>
                    <option value="URGENT">Urgent</option>
                    <option value="HIGH">High</option>
                    <option value="MEDIUM">Medium</option>
                    <option value="LOW">Low</option>
                </select>
                <select className="at-input" value={dueFilter} onChange={(e) => { setDueFilter(e.target.value); setPage(1) }} aria-label="Filter by due date">
                    <option value="ALL">Any Due Date</option>
                    <option value="OVERDUE">Overdue</option>
                    <option value="TODAY">Due Today</option>
                    <option value="UPCOMING">Upcoming</option>
                    <option value="NO_DATE">No Due Date</option>
                </select>
                <select className="at-input" value={sortBy} onChange={(e) => setSortBy(e.target.value)} aria-label="Sort tasks">
                    <option value="CREATED_DESC">Sort: Newest</option>
                    <option value="DUE_ASC">Sort: Due Date</option>
                    <option value="PRIORITY">Sort: Priority</option>
                </select>
                {hasFilters && (
                    <button type="button" className="at-btn-secondary" style={{ height: 36 }} onClick={clearFilters}>
                        Clear Filters
                    </button>
                )}
            </section>

            <div style={{ fontSize: 12, color: 'var(--muted)' }}>
                Showing <strong>{filteredTasks.length}</strong> matching {filteredTasks.length === 1 ? 'task' : 'tasks'}
            </div>

            {/* Content */}
            {loading ? (
                <div style={{ padding: 36, textAlign: 'center', color: 'var(--muted)' }}>Loading tasks...</div>
            ) : paginatedTasks.length === 0 ? (
                <div style={{ padding: 48, textAlign: 'center', background: '#fff', border: '1px dashed var(--line)', borderRadius: 14 }}>
                    <h3 style={{ margin: '0 0 6px' }}>No matching tasks</h3>
                    <p style={{ margin: '0 0 14px', fontSize: 13, color: 'var(--muted)' }}>
                        {hasFilters ? 'Try clearing or adjusting your filters.' : 'Create a project task to get started.'}
                    </p>
                    {hasFilters ? (
                        <button type="button" className="at-btn-secondary" onClick={clearFilters}>Clear Filters</button>
                    ) : projects.length > 0 && (
                        <button type="button" className="at-btn-primary" onClick={openCreateModal}>+ New Task</button>
                    )}
                </div>
            ) : viewMode === 'list' ? (
                <section className="at-table-card">
                    <table className="at-table">
                        <thead>
                            <tr>
                                <th>Task</th>
                                <th>Project</th>
                                <th>Assignee</th>
                                <th>Priority</th>
                                <th>Status</th>
                                <th>Dates</th>
                                <th style={{ textAlign: 'right' }}>Actions</th>
                            </tr>
                        </thead>
                        <tbody>
                            {paginatedTasks.map((task) => {
                                const overdue = isTaskOverdue(task)
                                return (
                                    <tr key={task.id} onClick={() => openDetailsModal(task)}>
                                        <td>
                                            <div style={{ fontWeight: 700 }}>{task.title}</div>
                                            <div style={{ fontSize: 12, color: 'var(--muted)', maxWidth: 260, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                                                #{String(task.id).slice(0, 8)} · {task.description || 'No description'}
                                            </div>
                                        </td>
                                        <td onClick={(e) => e.stopPropagation()}>
                                            <button type="button" className="at-link-btn" onClick={() => navigate('/projects')}>
                                                {task.projectName || 'Project'}
                                            </button>
                                        </td>
                                        <td onClick={(e) => e.stopPropagation()}>
                                            {task.assigneeId ? (
                                                <button type="button" className="at-link-btn" onClick={() => navigate('/members')}>
                                                    {memberMap.get(task.assigneeId) || 'Developer'}
                                                </button>
                                            ) : (
                                                <span style={{ color: 'var(--muted)' }}>Unassigned</span>
                                            )}
                                        </td>
                                        <td><span className={`at-badge pri-${task.priority || 'MEDIUM'}`}>{task.priority || 'MEDIUM'}</span></td>
                                        <td onClick={(e) => e.stopPropagation()}>
                                            {task.status === 'IN_REVIEW' ? (
                                                <span className="at-badge status-IN_REVIEW">IN_REVIEW</span>
                                            ) : (
                                                <select
                                                    className="at-input"
                                                    style={{ height: 28, fontSize: 12 }}
                                                    value={task.status}
                                                    onChange={(e) => handleQuickStatusChange(task, e.target.value)}
                                                    aria-label={`Status for ${task.title}`}
                                                >
                                                    <option value="TODO">TODO</option>
                                                    <option value="IN_PROGRESS">IN_PROGRESS</option>
                                                    <option value="COMPLETED">COMPLETED</option>
                                                </select>
                                            )}
                                        </td>
                                        <td style={{ fontSize: 12, color: overdue ? '#dc2626' : 'var(--muted)' }}>
                                            <div>Start: {formatDate(task.startDate || task.createdAt)}</div>
                                            <div>Due: {formatDate(task.dueDate)}</div>
                                        </td>
                                        <td style={{ textAlign: 'right' }} onClick={(e) => e.stopPropagation()}>
                                            <div style={{ display: 'inline-flex', gap: 6 }}>
                                                <button type="button" className="at-btn-secondary" style={{ height: 28, padding: '0 9px', fontSize: 12 }} onClick={() => openDetailsModal(task)}>
                                                    View
                                                </button>
                                                <button type="button" className="at-btn-secondary" style={{ height: 28, padding: '0 9px', fontSize: 12 }} onClick={() => openEditModal(task)}>
                                                    Edit
                                                </button>
                                                <button type="button" className="at-btn-secondary" style={{ height: 28, padding: '0 9px', fontSize: 12, color: '#dc2626' }} onClick={() => setDeleteTarget(task)}>
                                                    Delete
                                                </button>
                                            </div>
                                        </td>
                                    </tr>
                                )
                            })}
                        </tbody>
                    </table>
                </section>
            ) : (
                <section className="at-grid">
                    {paginatedTasks.map((task) => (
                        <article key={task.id} className="at-card" onClick={() => openDetailsModal(task)}>
                            <div>
                                <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, marginBottom: 8 }}>
                                    <span className={`at-badge status-${task.status}`}>{task.status}</span>
                                    <span className={`at-badge pri-${task.priority || 'MEDIUM'}`}>{task.priority || 'MEDIUM'}</span>
                                </div>
                                <h3 style={{ margin: '0 0 6px', fontSize: 15 }}>{task.title}</h3>
                                <p style={{ margin: 0, fontSize: 12, color: 'var(--muted)' }}>
                                    {task.description || 'No description provided.'}
                                </p>
                            </div>
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', paddingTop: 10, borderTop: '1px solid var(--line)', fontSize: 12 }} onClick={(e) => e.stopPropagation()}>
                                <span>{task.projectName} · {task.assigneeId ? (memberMap.get(task.assigneeId) || 'Assigned') : 'Unassigned'}</span>
                                <div style={{ display: 'flex', gap: 6 }}>
                                    <button type="button" className="at-btn-secondary" style={{ height: 28, padding: '0 8px', fontSize: 12 }} onClick={() => openEditModal(task)}>Edit</button>
                                    <button type="button" className="at-btn-secondary" style={{ height: 28, padding: '0 8px', fontSize: 12, color: '#dc2626' }} onClick={() => setDeleteTarget(task)}>Delete</button>
                                </div>
                            </div>
                        </article>
                    ))}
                </section>
            )}

            {/* Pagination */}
            {totalPages > 1 && (
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 12, color: 'var(--muted)' }}>
                    <span>Page {safePage} of {totalPages}</span>
                    <div style={{ display: 'flex', gap: 8 }}>
                        <button type="button" className="at-btn-secondary" style={{ height: 30, fontSize: 12 }} disabled={safePage <= 1} onClick={() => setPage((p) => Math.max(1, p - 1))}>Previous</button>
                        <button type="button" className="at-btn-secondary" style={{ height: 30, fontSize: 12 }} disabled={safePage >= totalPages} onClick={() => setPage((p) => Math.min(totalPages, p + 1))}>Next</button>
                    </div>
                </div>
            )}

            {/* Create / Edit Task Modal */}
            {formModalOpen && (
                <div className="at-modal-backdrop" onClick={() => !saving && setFormModalOpen(false)}>
                    <div className="at-modal" onClick={(e) => e.stopPropagation()}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                            <h2 style={{ margin: 0, fontSize: 19 }}>{editingTask ? 'Edit Task' : 'Create Project Task'}</h2>
                            <button type="button" className="at-btn-secondary" onClick={() => !saving && setFormModalOpen(false)}>×</button>
                        </div>

                        {formError && (
                            <div style={{ padding: '8px 12px', borderRadius: 8, background: '#fef2f2', color: '#b91c1c', fontSize: 13 }} role="alert">
                                {formError}
                            </div>
                        )}

                        <form className="at-form-grid" onSubmit={handleSaveTask}>
                            <div className="at-field full">
                                <label htmlFor="at-task-title">Title *</label>
                                <input id="at-task-title" required value={taskForm.title} onChange={(e) => setTaskForm((f) => ({ ...f, title: e.target.value }))} />
                            </div>
                            <div className="at-field full">
                                <label htmlFor="at-task-desc">Description</label>
                                <textarea id="at-task-desc" rows={3} value={taskForm.description} onChange={(e) => setTaskForm((f) => ({ ...f, description: e.target.value }))} />
                            </div>
                            <div className="at-field">
                                <label htmlFor="at-task-proj">Project *</label>
                                <select id="at-task-proj" required disabled={Boolean(editingTask)} value={taskForm.projectId} onChange={(e) => setTaskForm((f) => ({ ...f, projectId: e.target.value }))}>
                                    <option value="">Select project...</option>
                                    {projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                                </select>
                            </div>
                            <div className="at-field">
                                <label htmlFor="at-task-assignee">Assign Developer</label>
                                <select id="at-task-assignee" value={taskForm.assigneeId} onChange={(e) => setTaskForm((f) => ({ ...f, assigneeId: e.target.value }))}>
                                    <option value="">Unassigned</option>
                                    {members.map((m) => (
                                        <option key={m.userId || m.id} value={m.userId || m.id}>{m.name || m.email} ({m.role})</option>
                                    ))}
                                </select>
                            </div>
                            <div className="at-field">
                                <label htmlFor="at-task-priority">Priority</label>
                                <select id="at-task-priority" value={taskForm.priority} onChange={(e) => setTaskForm((f) => ({ ...f, priority: e.target.value }))}>
                                    <option value="LOW">Low</option>
                                    <option value="MEDIUM">Medium</option>
                                    <option value="HIGH">High</option>
                                    <option value="URGENT">Urgent</option>
                                </select>
                            </div>
                            <div className="at-field">
                                <label htmlFor="at-task-status">Status</label>
                                <select id="at-task-status" disabled={editingTask?.status === 'IN_REVIEW'} value={taskForm.status} onChange={(e) => setTaskForm((f) => ({ ...f, status: e.target.value }))}>
                                    <option value="TODO">To Do</option>
                                    <option value="IN_PROGRESS">In Progress</option>
                                    {editingTask && <option value="COMPLETED">Completed</option>}
                                </select>
                            </div>
                            <div className="at-field">
                                <label htmlFor="at-task-start">Start Date</label>
                                <input
                                    id="at-task-start"
                                    type="date"
                                    min={getStartDateMin({ isEditing: Boolean(editingTask), initialStartDate: toDateInputValue(editingTask?.startDate) })}
                                    value={taskForm.startDate}
                                    onChange={(e) => {
                                        const nextStart = e.target.value
                                        const clearDue = Boolean(taskForm.dueDate && nextStart && taskForm.dueDate < nextStart)
                                        const nextDue = clearDue ? '' : taskForm.dueDate
                                        setTaskForm((f) => ({ ...f, startDate: nextStart, dueDate: nextDue }))
                                        const dateErr = validateDateRange({
                                            startDate: nextStart,
                                            dueDate: nextDue,
                                            isEditing: Boolean(editingTask),
                                            initialStartDate: toDateInputValue(editingTask?.startDate),
                                            initialDueDate: toDateInputValue(editingTask?.dueDate),
                                        })
                                        setFormError(dateErr || (clearDue ? 'Due date was cleared because it was earlier than the new start date.' : ''))
                                    }}
                                />
                            </div>
                            <div className="at-field">
                                <label htmlFor="at-task-due">Due Date</label>
                                <input
                                    id="at-task-due"
                                    type="date"
                                    min={getDueDateMin(taskForm.startDate, { isEditing: Boolean(editingTask), initialDueDate: toDateInputValue(editingTask?.dueDate) })}
                                    value={taskForm.dueDate}
                                    onChange={(e) => {
                                        const nextDue = e.target.value
                                        setTaskForm((f) => ({ ...f, dueDate: nextDue }))
                                        setFormError(validateDateRange({
                                            startDate: taskForm.startDate,
                                            dueDate: nextDue,
                                            isEditing: Boolean(editingTask),
                                            initialStartDate: toDateInputValue(editingTask?.startDate),
                                            initialDueDate: toDateInputValue(editingTask?.dueDate),
                                        }))
                                    }}
                                />
                            </div>

                            <div className="at-field full at-modal-footer">
                                <button type="button" className="at-btn-secondary" disabled={saving} onClick={() => setFormModalOpen(false)}>Cancel</button>
                                <button type="submit" className="at-btn-primary" disabled={saving}>
                                    {saving ? 'Saving...' : editingTask ? 'Save Changes' : 'Create Task'}
                                </button>
                            </div>
                        </form>
                    </div>
                </div>
            )}

            {/* Task Details Modal */}
            {detailsTask && (
                <div className="at-modal-backdrop" onClick={closeDetailsModal}>
                    <div className="at-modal" onClick={(e) => e.stopPropagation()}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 10 }}>
                            <div>
                                <div style={{ display: 'flex', gap: 6, marginBottom: 6 }}>
                                    <span className={`at-badge status-${detailsTask.status}`}>{detailsTask.status}</span>
                                    <span className={`at-badge pri-${detailsTask.priority || 'MEDIUM'}`}>{detailsTask.priority || 'MEDIUM'}</span>
                                </div>
                                <h2 style={{ margin: 0, fontSize: 19 }}>{detailsTask.title}</h2>
                                <p style={{ margin: '4px 0 0', fontSize: 12, color: 'var(--muted)' }}>
                                    Project: {detailsTask.projectName} · Assignee: {detailsTask.assigneeId ? (memberMap.get(detailsTask.assigneeId) || 'Developer') : 'Unassigned'}
                                </p>
                            </div>
                            <button type="button" className="at-btn-secondary" onClick={closeDetailsModal}>×</button>
                        </div>

                        <p style={{ margin: 0, fontSize: 14, lineHeight: 1.5 }}>{detailsTask.description || 'No description provided.'}</p>

                        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: 8, fontSize: 12, padding: 12, background: '#f8fafc', borderRadius: 10 }}>
                            <div><strong>Start Date:</strong> {formatDate(detailsTask.startDate)}</div>
                            <div><strong>Due Date:</strong> {formatDate(detailsTask.dueDate)}</div>
                            <div><strong>Created:</strong> {formatDate(detailsTask.createdAt)}</div>
                            <div><strong>Updated:</strong> {formatDate(detailsTask.updatedAt)}</div>
                        </div>

                        {detailsLoading ? (
                            <p style={{ fontSize: 13, color: 'var(--muted)' }}>Loading comments and attachments...</p>
                        ) : (
                            <>
                                <div>
                                    <strong style={{ fontSize: 12 }}>Comments ({comments.length})</strong>
                                    <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginTop: 6, maxHeight: 140, overflowY: 'auto' }}>
                                        {comments.length === 0 ? (
                                            <span style={{ fontSize: 12, color: 'var(--muted)' }}>No comments yet.</span>
                                        ) : comments.map((c) => (
                                            <div key={c.id} style={{ padding: '6px 10px', background: '#f8fafc', borderRadius: 8, fontSize: 12 }}>
                                                <strong>{c.authorName || 'User'}:</strong> {c.content}
                                            </div>
                                        ))}
                                    </div>
                                    <form onSubmit={handleAddComment} style={{ display: 'flex', gap: 8, marginTop: 8 }}>
                                        <input className="at-input grow" placeholder="Write a comment..." value={newComment} onChange={(e) => setNewComment(e.target.value)} />
                                        <button type="submit" className="at-btn-primary">Post</button>
                                    </form>
                                </div>
                                {attachments.length > 0 && (
                                    <div style={{ fontSize: 12 }}>
                                        <strong>Attachments ({attachments.length}):</strong>{' '}
                                        {attachments.map((a) => a.fileName || a.name).join(', ')}
                                    </div>
                                )}
                                {reviews.length > 0 && (
                                    <div style={{ fontSize: 12 }}>
                                        <strong>Reviews ({reviews.length}):</strong> Latest status {reviews[0]?.status}
                                    </div>
                                )}
                            </>
                        )}

                        <div className="at-modal-footer">
                            <button type="button" className="at-btn-secondary" onClick={() => { const t = detailsTask; closeDetailsModal(); openEditModal(t) }}>
                                Edit Task
                            </button>
                            <button type="button" className="at-btn-danger" onClick={() => setDeleteTarget(detailsTask)}>
                                Delete Task
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {/* Delete Confirmation Modal */}
            {deleteTarget && (
                <div className="at-modal-backdrop" onClick={() => !deleting && setDeleteTarget(null)}>
                    <div className="at-modal narrow" onClick={(e) => e.stopPropagation()}>
                        <h2 style={{ margin: 0, fontSize: 18 }}>Delete Task</h2>
                        <p style={{ margin: 0, fontSize: 14, lineHeight: 1.5 }}>
                            Are you sure you want to permanently delete <strong>{deleteTarget.title}</strong>?
                        </p>
                        <div className="at-modal-footer">
                            <button type="button" className="at-btn-secondary" disabled={deleting} onClick={() => setDeleteTarget(null)}>Cancel</button>
                            <button type="button" className="at-btn-danger" disabled={deleting} onClick={handleConfirmDelete}>
                                {deleting ? 'Deleting...' : 'Delete Task'}
                            </button>
                        </div>
                    </div>
                </div>
            )}
        </div>
    )
}
