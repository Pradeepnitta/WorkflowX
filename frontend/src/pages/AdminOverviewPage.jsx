import { useCallback, useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { getAccessToken } from '../services/authService.js'
import { getOverview } from '../services/analyticsService.js'
import {
    getOrganizationAuditLogs,
    getOrganizationMembers,
    getOrganizations,
} from '../services/organizationService.js'
import { getProjectTasks, getProjects } from '../services/projectService.js'
import { connectSocket } from '../services/socketService.js'
import { getTeams } from '../services/teamService.js'
import '../App.css'
import './AdminOverviewPage.css'

function formatDate(value) {
    if (!value) return '—'
    const d = new Date(value)
    if (Number.isNaN(d.getTime())) return '—'
    return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })
}

function formatDayShort(value) {
    if (!value) return ''
    const d = new Date(`${value}T00:00:00`)
    if (Number.isNaN(d.getTime())) return String(value).slice(5)
    return d.toLocaleDateString(undefined, { weekday: 'short' })
}

export default function AdminOverviewPage() {
    const navigate = useNavigate()

    const [organizations, setOrganizations] = useState([])
    const [organizationId, setOrganizationId] = useState('')
    const [overview, setOverview] = useState(null)
    const [projects, setProjects] = useState([])
    const [teams, setTeams] = useState([])
    const [members, setMembers] = useState([])
    const [tasks, setTasks] = useState([])
    const [auditLogs, setAuditLogs] = useState([])
    const [loading, setLoading] = useState(true)
    const [error, setError] = useState('')

    const fetchAll = useCallback(async (orgId) => {
        if (!orgId) return
        const [loadedOverview, loadedProjects, loadedTeams, loadedMembers, loadedAudit] = await Promise.all([
            getOverview(orgId).catch(() => null),
            getProjects(orgId).catch(() => []),
            getTeams(orgId).catch(() => []),
            getOrganizationMembers(orgId).catch(() => []),
            getOrganizationAuditLogs(orgId, { limit: 8, offset: 0 }).catch(() => ({ logs: [] })),
        ])
        const projList = Array.isArray(loadedProjects) ? loadedProjects : []
        const taskGroups = await Promise.all(
            projList.slice(0, 15).map(async (project) => {
                const projTasks = await getProjectTasks(project.id).catch(() => [])
                return (Array.isArray(projTasks) ? projTasks : []).map((t) => ({
                    ...t,
                    projectName: project.name,
                }))
            })
        )
        return {
            loadedOverview,
            projList,
            teamList: Array.isArray(loadedTeams) ? loadedTeams : [],
            memberList: Array.isArray(loadedMembers) ? loadedMembers : [],
            logs: Array.isArray(loadedAudit?.logs) ? loadedAudit.logs : [],
            allTasks: taskGroups.flat(),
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
            .catch((err) => {
                if (current) {
                    setError(err.message || 'Unable to load organizations.')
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
        fetchAll(organizationId)
            .then((data) => {
                if (!current || !data) return
                setOverview(data.loadedOverview)
                setProjects(data.projList)
                setTeams(data.teamList)
                setMembers(data.memberList)
                setAuditLogs(data.logs)
                setTasks(data.allTasks)
                setError('')
            })
            .catch((err) => {
                if (current) setError(err.message || 'Unable to load Admin overview.')
            })
            .finally(() => {
                if (current) setLoading(false)
            })
        return () => {
            current = false
        }
    }, [organizationId, fetchAll])

    useEffect(() => {
        if (!organizationId) return
        const socket = connectSocket(getAccessToken())
        if (!socket) return
        const refresh = () => {
            fetchAll(organizationId)
                .then((data) => {
                    if (!data) return
                    setOverview(data.loadedOverview)
                    setProjects(data.projList)
                    setTeams(data.teamList)
                    setMembers(data.memberList)
                    setAuditLogs(data.logs)
                    setTasks(data.allTasks)
                })
                .catch(() => null)
        }
        const events = [
            'project:created',
            'project:updated',
            'project:archived',
            'project:deleted',
            'task:created',
            'task:updated',
            'task:deleted',
            'team:created',
            'team:updated',
            'team:deleted',
            'organization:member-added',
            'organization:member-updated',
            'organization:member-removed',
            'member:added',
        ]
        events.forEach((evt) => socket.on(evt, refresh))
        return () => {
            events.forEach((evt) => socket.off(evt, refresh))
        }
    }, [organizationId, fetchAll])

    const teamMap = useMemo(() => {
        const m = new Map()
        teams.forEach((t) => m.set(t.id, t.name))
        return m
    }, [teams])

    const memberMap = useMemo(() => {
        const m = new Map()
        members.forEach((u) => m.set(u.userId || u.id, u.name || u.email))
        return m
    }, [members])

    const stats = useMemo(() => {
        const totalUsers = overview?.userCounts?.total ?? members.length
        const totalManagers = overview?.userCounts?.managers ?? members.filter((m) => m.role === 'MANAGER').length
        const totalDevelopers = overview?.userCounts?.developers ?? members.filter((m) => m.role === 'MEMBER').length
        const totalProjects = overview?.projects ?? projects.length
        const totalTeams = overview?.totalTeams ?? teams.length
        const totalTasks = overview?.tasks ?? tasks.length
        const activeProjects = overview?.activeProjects ?? projects.filter((p) => p.status === 'ACTIVE').length
        const completedTasks = overview?.completedTasks ?? tasks.filter((t) => t.status === 'COMPLETED').length
        const pendingTasks = overview
            ? ((overview.pendingTasks || 0) + (overview.inProgressTasks || 0) + (overview.tasksUnderReview || 0))
            : tasks.filter((t) => t.status !== 'COMPLETED').length
        const overdueTasks = overview?.overdueTasks ?? tasks.filter((t) => t.dueDate && new Date(t.dueDate) < new Date() && t.status !== 'COMPLETED').length
        return {
            totalUsers,
            totalManagers,
            totalDevelopers,
            totalProjects,
            totalTeams,
            totalTasks,
            activeProjects,
            completedTasks,
            pendingTasks,
            overdueTasks,
        }
    }, [overview, members, projects, teams, tasks])

    const projectStatusBreakdown = useMemo(() => {
        const counts = { ACTIVE: 0, PLANNING: 0, ON_HOLD: 0, COMPLETED: 0, ARCHIVED: 0 }
        projects.forEach((p) => {
            const key = String(p.status || 'PLANNING').toUpperCase()
            counts[key] = (counts[key] || 0) + 1
        })
        const total = projects.length || 1
        return [
            { label: 'Active', count: counts.ACTIVE, color: '#10b981', pct: Math.round((counts.ACTIVE / total) * 100) },
            { label: 'Planning', count: counts.PLANNING, color: '#6366f1', pct: Math.round((counts.PLANNING / total) * 100) },
            { label: 'On Hold', count: counts.ON_HOLD, color: '#f59e0b', pct: Math.round((counts.ON_HOLD / total) * 100) },
            { label: 'Completed', count: counts.COMPLETED, color: '#0284c7', pct: Math.round((counts.COMPLETED / total) * 100) },
            { label: 'Archived', count: counts.ARCHIVED, color: '#6b7280', pct: Math.round((counts.ARCHIVED / total) * 100) },
        ]
    }, [projects])

    const taskStatusBreakdown = useMemo(() => {
        const todo = overview?.pendingTasks ?? tasks.filter((t) => t.status === 'TODO').length
        const inProgress = overview?.inProgressTasks ?? tasks.filter((t) => t.status === 'IN_PROGRESS').length
        const inReview = overview?.tasksUnderReview ?? tasks.filter((t) => t.status === 'IN_REVIEW').length
        const completed = overview?.completedTasks ?? tasks.filter((t) => t.status === 'COMPLETED').length
        const total = (todo + inProgress + inReview + completed) || 1
        return [
            { label: 'To Do', count: todo, color: '#6366f1', pct: Math.round((todo / total) * 100) },
            { label: 'In Progress', count: inProgress, color: '#f59e0b', pct: Math.round((inProgress / total) * 100) },
            { label: 'In Review', count: inReview, color: '#8b5cf6', pct: Math.round((inReview / total) * 100) },
            { label: 'Completed', count: completed, color: '#10b981', pct: Math.round((completed / total) * 100) },
        ]
    }, [overview, tasks])

    const priorityBreakdown = useMemo(() => {
        const counts = { URGENT: 0, HIGH: 0, MEDIUM: 0, LOW: 0 }
        if (Array.isArray(overview?.priorityDistribution) && overview.priorityDistribution.length > 0) {
            overview.priorityDistribution.forEach(({ priority, count }) => {
                const k = String(priority || 'MEDIUM').toUpperCase()
                counts[k] = (counts[k] || 0) + Number(count || 0)
            })
        } else {
            tasks.forEach((t) => {
                const k = String(t.priority || 'MEDIUM').toUpperCase()
                counts[k] = (counts[k] || 0) + 1
            })
        }
        const total = (counts.URGENT + counts.HIGH + counts.MEDIUM + counts.LOW) || 1
        return [
            { label: 'Urgent', count: counts.URGENT, color: '#dc2626', pct: Math.round((counts.URGENT / total) * 100) },
            { label: 'High', count: counts.HIGH, color: '#ea580c', pct: Math.round((counts.HIGH / total) * 100) },
            { label: 'Medium', count: counts.MEDIUM, color: '#2563eb', pct: Math.round((counts.MEDIUM / total) * 100) },
            { label: 'Low', count: counts.LOW, color: '#6b7280', pct: Math.round((counts.LOW / total) * 100) },
        ]
    }, [overview, tasks])

    const weeklyThroughput = useMemo(() => {
        const list = Array.isArray(overview?.weeklyThroughput) ? overview.weeklyThroughput : []
        const maxVal = Math.max(1, ...list.flatMap((d) => [Number(d.created || 0), Number(d.completed || 0)]))
        return list.map((d) => ({
            ...d,
            createdH: Math.round((Number(d.created || 0) / maxVal) * 86),
            completedH: Math.round((Number(d.completed || 0) / maxVal) * 86),
        }))
    }, [overview])

    const recentProjects = useMemo(
        () => [...projects]
            .sort((a, b) => new Date(b.updatedAt || b.createdAt || 0) - new Date(a.updatedAt || a.createdAt || 0))
            .slice(0, 5),
        [projects]
    )

    const recentTasks = useMemo(
        () => [...tasks]
            .sort((a, b) => new Date(b.updatedAt || b.createdAt || 0) - new Date(a.updatedAt || a.createdAt || 0))
            .slice(0, 6),
        [tasks]
    )

    const todayFormatted = new Date().toLocaleDateString(undefined, {
        weekday: 'long',
        month: 'short',
        day: 'numeric',
        year: 'numeric',
    })

    return (
        <div className="admin-overview">
            {/* Page Header */}
            <header className="ao-header">
                <div className="ao-header-left">
                    <div className="ao-eyebrow-row">
                        <span className="ao-eyebrow">ADMIN WORKSPACE · EXECUTIVE VIEW</span>
                        <span className="ao-date-pill">{todayFormatted}</span>
                    </div>
                    <h1 className="ao-title">Overview</h1>
                    <p className="ao-subtitle">
                        Monitor your workspace, projects, teams, users, and task activities.
                    </p>
                </div>

                <div className="ao-header-actions">
                    {organizations.length > 1 && (
                        <select
                            className="ao-select"
                            value={organizationId}
                            onChange={(e) => setOrganizationId(e.target.value)}
                            aria-label="Select organization"
                        >
                            {organizations.map((org) => (
                                <option key={org.id} value={org.id}>{org.name}</option>
                            ))}
                        </select>
                    )}
                    <button
                        type="button"
                        className="ao-btn-secondary"
                        onClick={() => navigate('/notifications')}
                    >
                        Notifications
                    </button>
                    <button
                        type="button"
                        className="ao-btn-secondary"
                        onClick={() => fetchAll(organizationId).then((d) => {
                            if (!d) return
                            setOverview(d.loadedOverview)
                            setProjects(d.projList)
                            setTeams(d.teamList)
                            setMembers(d.memberList)
                            setAuditLogs(d.logs)
                            setTasks(d.allTasks)
                        }).catch((err) => setError(err?.message || 'Unable to refresh overview.'))}
                    >
                        Refresh
                    </button>
                    <button type="button" className="ao-btn-primary" onClick={() => navigate('/admin')}>
                        Workspace Admin
                    </button>
                </div>
            </header>

            {/* Quick Actions */}
            <nav className="ao-quick-actions" aria-label="Admin quick actions">
                <button type="button" className="ao-quick-chip" onClick={() => navigate('/admin')}>
                    Manage Users
                </button>
                <button type="button" className="ao-quick-chip" onClick={() => navigate('/projects')}>
                    View All Projects
                </button>
                <button type="button" className="ao-quick-chip" onClick={() => navigate('/teams')}>
                    View All Teams
                </button>
                <button type="button" className="ao-quick-chip" onClick={() => navigate('/tasks')}>
                    View All Tasks
                </button>
                <button type="button" className="ao-quick-chip" onClick={() => navigate('/analytics')}>
                    View Reports
                </button>
            </nav>

            {error && (
                <div style={{ padding: '12px 16px', borderRadius: 10, background: '#fef2f2', color: '#991b1b', fontSize: 13 }} role="alert">
                    {error}
                </div>
            )}

            {/* 10 Real KPI Cards */}
            {loading ? (
                <div className="ao-kpi-grid">
                    {Array.from({ length: 10 }).map((_, idx) => (
                        <div key={idx} className="ao-skeleton" style={{ height: 74 }} />
                    ))}
                </div>
            ) : (
                <section className="ao-kpi-grid" aria-label="Workspace statistics">
                    <button type="button" className="ao-kpi-card" onClick={() => navigate('/admin')}>
                        <div className="ao-kpi-icon indigo">👥</div>
                        <div className="ao-kpi-meta">
                            <span className="ao-kpi-label">Total Users</span>
                            <span className="ao-kpi-value">{stats.totalUsers}</span>
                        </div>
                    </button>
                    <button type="button" className="ao-kpi-card" onClick={() => navigate('/members')}>
                        <div className="ao-kpi-icon indigo">🧭</div>
                        <div className="ao-kpi-meta">
                            <span className="ao-kpi-label">Total Managers</span>
                            <span className="ao-kpi-value">{stats.totalManagers}</span>
                        </div>
                    </button>
                    <button type="button" className="ao-kpi-card" onClick={() => navigate('/members')}>
                        <div className="ao-kpi-icon sky">💻</div>
                        <div className="ao-kpi-meta">
                            <span className="ao-kpi-label">Total Developers</span>
                            <span className="ao-kpi-value">{stats.totalDevelopers}</span>
                        </div>
                    </button>
                    <button type="button" className="ao-kpi-card" onClick={() => navigate('/projects')}>
                        <div className="ao-kpi-icon emerald">📁</div>
                        <div className="ao-kpi-meta">
                            <span className="ao-kpi-label">Total Projects</span>
                            <span className="ao-kpi-value">{stats.totalProjects}</span>
                        </div>
                    </button>
                    <button type="button" className="ao-kpi-card" onClick={() => navigate('/teams')}>
                        <div className="ao-kpi-icon amber">🧩</div>
                        <div className="ao-kpi-meta">
                            <span className="ao-kpi-label">Total Teams</span>
                            <span className="ao-kpi-value">{stats.totalTeams}</span>
                        </div>
                    </button>
                    <button type="button" className="ao-kpi-card" onClick={() => navigate('/tasks')}>
                        <div className="ao-kpi-icon indigo">📋</div>
                        <div className="ao-kpi-meta">
                            <span className="ao-kpi-label">Total Tasks</span>
                            <span className="ao-kpi-value">{stats.totalTasks}</span>
                        </div>
                    </button>
                    <button type="button" className="ao-kpi-card" onClick={() => navigate('/projects')}>
                        <div className="ao-kpi-icon emerald">⚡</div>
                        <div className="ao-kpi-meta">
                            <span className="ao-kpi-label">Active Projects</span>
                            <span className="ao-kpi-value">{stats.activeProjects}</span>
                        </div>
                    </button>
                    <button type="button" className="ao-kpi-card" onClick={() => navigate('/tasks')}>
                        <div className="ao-kpi-icon sky">✅</div>
                        <div className="ao-kpi-meta">
                            <span className="ao-kpi-label">Completed Tasks</span>
                            <span className="ao-kpi-value">{stats.completedTasks}</span>
                        </div>
                    </button>
                    <button type="button" className="ao-kpi-card" onClick={() => navigate('/tasks')}>
                        <div className="ao-kpi-icon amber">⏳</div>
                        <div className="ao-kpi-meta">
                            <span className="ao-kpi-label">Pending Tasks</span>
                            <span className="ao-kpi-value">{stats.pendingTasks}</span>
                        </div>
                    </button>
                    <button type="button" className="ao-kpi-card" onClick={() => navigate('/tasks')}>
                        <div className="ao-kpi-icon rose">⏰</div>
                        <div className="ao-kpi-meta">
                            <span className="ao-kpi-label">Overdue Tasks</span>
                            <span className={`ao-kpi-value ${stats.overdueTasks > 0 ? 'danger' : ''}`}>
                                {stats.overdueTasks}
                            </span>
                        </div>
                    </button>
                </section>
            )}

            {/* 4 Real Analytics Cards */}
            <section className="ao-charts-grid" aria-label="Workspace analytics">
                <div className="ao-card">
                    <div className="ao-card-header">
                        <h2 className="ao-card-title">Project Status Overview</h2>
                        <button type="button" className="ao-card-link" onClick={() => navigate('/projects')}>
                            View Projects →
                        </button>
                    </div>
                    {projects.length === 0 ? (
                        <p style={{ margin: 0, fontSize: 13, color: 'var(--muted)' }}>No projects in this workspace yet.</p>
                    ) : (
                        <div className="ao-bar-list">
                            {projectStatusBreakdown.map((item) => (
                                <div key={item.label} className="ao-bar-row">
                                    <div className="ao-bar-top">
                                        <span>{item.label}</span>
                                        <span>{item.count} ({item.pct}%)</span>
                                    </div>
                                    <div className="ao-bar-track">
                                        <div className="ao-bar-fill" style={{ width: `${item.pct}%`, background: item.color }} />
                                    </div>
                                </div>
                            ))}
                        </div>
                    )}
                </div>

                <div className="ao-card">
                    <div className="ao-card-header">
                        <h2 className="ao-card-title">Task Status Overview</h2>
                        <button type="button" className="ao-card-link" onClick={() => navigate('/tasks')}>
                            View Tasks →
                        </button>
                    </div>
                    {stats.totalTasks === 0 ? (
                        <p style={{ margin: 0, fontSize: 13, color: 'var(--muted)' }}>No tasks created across projects yet.</p>
                    ) : (
                        <div className="ao-bar-list">
                            {taskStatusBreakdown.map((item) => (
                                <div key={item.label} className="ao-bar-row">
                                    <div className="ao-bar-top">
                                        <span>{item.label}</span>
                                        <span>{item.count} ({item.pct}%)</span>
                                    </div>
                                    <div className="ao-bar-track">
                                        <div className="ao-bar-fill" style={{ width: `${item.pct}%`, background: item.color }} />
                                    </div>
                                </div>
                            ))}
                        </div>
                    )}
                </div>

                <div className="ao-card">
                    <div className="ao-card-header">
                        <h2 className="ao-card-title">Task Priority Distribution</h2>
                        <button type="button" className="ao-card-link" onClick={() => navigate('/analytics')}>
                            Full Report →
                        </button>
                    </div>
                    {stats.totalTasks === 0 ? (
                        <p style={{ margin: 0, fontSize: 13, color: 'var(--muted)' }}>No priority distribution data yet.</p>
                    ) : (
                        <div className="ao-bar-list">
                            {priorityBreakdown.map((item) => (
                                <div key={item.label} className="ao-bar-row">
                                    <div className="ao-bar-top">
                                        <span>{item.label}</span>
                                        <span>{item.count} ({item.pct}%)</span>
                                    </div>
                                    <div className="ao-bar-track">
                                        <div className="ao-bar-fill" style={{ width: `${item.pct}%`, background: item.color }} />
                                    </div>
                                </div>
                            ))}
                        </div>
                    )}
                </div>

                <div className="ao-card">
                    <div className="ao-card-header">
                        <h2 className="ao-card-title">7-Day Task Activity</h2>
                        <span style={{ fontSize: 11, color: 'var(--muted)', fontWeight: 600 }}>
                            <span style={{ color: '#6366f1' }}>● Created</span> · <span style={{ color: '#10b981' }}>● Completed</span>
                        </span>
                    </div>
                    {weeklyThroughput.length === 0 ? (
                        <p style={{ margin: 0, fontSize: 13, color: 'var(--muted)' }}>No task activity recorded in the last 7 days.</p>
                    ) : (
                        <div className="ao-trend-bars">
                            {weeklyThroughput.map((day) => (
                                <div
                                    key={day.date}
                                    className="ao-trend-col"
                                    title={`${day.date}: ${day.created} created, ${day.completed} completed`}
                                >
                                    <div className="ao-trend-pair">
                                        <div className="ao-trend-bar created" style={{ height: `${Math.max(3, day.createdH)}px` }} />
                                        <div className="ao-trend-bar completed" style={{ height: `${Math.max(3, day.completedH)}px` }} />
                                    </div>
                                    <span className="ao-trend-label">{formatDayShort(day.date)}</span>
                                </div>
                            ))}
                        </div>
                    )}
                </div>
            </section>

            {/* Recent Projects + Recent Activity */}
            <section className="ao-bottom-grid">
                <div className="ao-card">
                    <div className="ao-card-header">
                        <h2 className="ao-card-title">Recent Projects</h2>
                        <button type="button" className="ao-card-link" onClick={() => navigate('/projects')}>
                            View All →
                        </button>
                    </div>
                    {recentProjects.length === 0 ? (
                        <p style={{ margin: 0, fontSize: 13, color: 'var(--muted)' }}>No projects found.</p>
                    ) : (
                        <div className="ao-table-wrap">
                            <table className="ao-table">
                                <thead>
                                    <tr>
                                        <th>Project</th>
                                        <th>Lead / Team</th>
                                        <th>Status</th>
                                        <th>Priority</th>
                                        <th>Progress</th>
                                        <th>Due Date</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {recentProjects.map((proj) => {
                                        const total = Number(proj.tasksSummary?.total || 0)
                                        const done = Number(proj.tasksSummary?.completed || 0)
                                        const pct = total > 0 ? Math.round((done / total) * 100) : 0
                                        return (
                                            <tr key={proj.id} style={{ cursor: 'pointer' }} onClick={() => navigate('/projects')}>
                                                <td>
                                                    <div style={{ fontWeight: 700 }}>{proj.name}</div>
                                                    <div style={{ fontSize: 11, color: 'var(--muted)' }}>{proj.key || 'PRJ'}</div>
                                                </td>
                                                <td style={{ fontSize: 12 }}>
                                                    <div>{proj.lead || 'Unassigned'}</div>
                                                    <div style={{ color: 'var(--muted)' }}>
                                                        {proj.teamId ? (teamMap.get(proj.teamId) || 'Team') : 'No team'}
                                                    </div>
                                                </td>
                                                <td><span className={`ao-badge status-${proj.status}`}>{proj.status}</span></td>
                                                <td><span className={`ao-badge pri-${proj.priority || 'MEDIUM'}`}>{proj.priority || 'MEDIUM'}</span></td>
                                                <td style={{ fontSize: 12, fontWeight: 600 }}>{done}/{total} ({pct}%)</td>
                                                <td style={{ fontSize: 12, color: 'var(--muted)' }}>{formatDate(proj.dueDate)}</td>
                                            </tr>
                                        )
                                    })}
                                </tbody>
                            </table>
                        </div>
                    )}
                </div>

                <div className="ao-card">
                    <div className="ao-card-header">
                        <h2 className="ao-card-title">Recent Activity</h2>
                        <button type="button" className="ao-card-link" onClick={() => navigate('/admin')}>
                            Audit Logs →
                        </button>
                    </div>
                    {auditLogs.length === 0 ? (
                        <p style={{ margin: 0, fontSize: 13, color: 'var(--muted)' }}>No recent workspace activity logs.</p>
                    ) : (
                        <div className="ao-activity-list">
                            {auditLogs.map((log) => (
                                <div key={log.id} className="ao-activity-item">
                                    <div className="ao-activity-top">
                                        <strong>{log.actorName || log.actorEmail || 'Workspace'}</strong>
                                        <span style={{ color: 'var(--muted)', fontSize: 11 }}>
                                            {log.createdAt ? new Date(log.createdAt).toLocaleString() : ''}
                                        </span>
                                    </div>
                                    <div style={{ fontSize: 12, color: 'var(--ink)' }}>
                                        {log.action} · {log.resourceType}
                                    </div>
                                </div>
                            ))}
                        </div>
                    )}
                </div>
            </section>

            {/* Recent Tasks */}
            <section className="ao-card">
                <div className="ao-card-header">
                    <h2 className="ao-card-title">Recent Tasks</h2>
                    <button type="button" className="ao-card-link" onClick={() => navigate('/tasks')}>
                        View All →
                    </button>
                </div>
                {recentTasks.length === 0 ? (
                    <p style={{ margin: 0, fontSize: 13, color: 'var(--muted)' }}>No tasks created in organization projects yet.</p>
                ) : (
                    <div className="ao-table-wrap">
                        <table className="ao-table">
                            <thead>
                                <tr>
                                    <th>Task</th>
                                    <th>Project</th>
                                    <th>Assignee</th>
                                    <th>Priority</th>
                                    <th>Status</th>
                                    <th>Due Date</th>
                                </tr>
                            </thead>
                            <tbody>
                                {recentTasks.map((task) => (
                                    <tr key={task.id} style={{ cursor: 'pointer' }} onClick={() => navigate(`/tasks?taskId=${encodeURIComponent(task.id)}`)}>
                                        <td>
                                            <div style={{ fontWeight: 700 }}>{task.title}</div>
                                            <div style={{ fontSize: 11, color: 'var(--muted)' }}>#{String(task.id).slice(0, 8)}</div>
                                        </td>
                                        <td>{task.projectName || 'Project'}</td>
                                        <td>{task.assigneeId ? (memberMap.get(task.assigneeId) || 'Assigned') : 'Unassigned'}</td>
                                        <td><span className={`ao-badge pri-${task.priority || 'MEDIUM'}`}>{task.priority || 'MEDIUM'}</span></td>
                                        <td><span className={`ao-badge status-${task.status || 'TODO'}`}>{task.status || 'TODO'}</span></td>
                                        <td style={{ fontSize: 12, color: 'var(--muted)' }}>{formatDate(task.dueDate)}</td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                )}
            </section>
        </div>
    )
}
