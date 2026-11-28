import { BrowserRouter, Navigate, Route, Routes, useOutletContext } from 'react-router-dom'
import AppLayout from './layouts/AppLayout.jsx'
import { ProtectedRoute, PublicRoute } from './routes/ProtectedRoute.jsx'
import DashboardOverviewPage from './pages/DashboardOverviewPage.jsx'
import LoginPage from './pages/LoginPage.jsx'
import RegisterPage from './pages/RegisterPage.jsx'
import TasksPage from './pages/TasksPage.jsx'
import ProjectsPage from './pages/ProjectsPage.jsx'
import TeamsPage from './pages/TeamsPage.jsx'
import OrganizationMembersPage from './pages/OrganizationMembersPage.jsx'
import AnalyticsPage from './pages/AnalyticsPage.jsx'
import InboxPage from './pages/InboxPage.jsx'
import SearchPage from './pages/SearchPage.jsx'
import ProfilePage from './pages/ProfilePage.jsx'
import SettingsPage from './pages/SettingsPage.jsx'
import AdminPage from './pages/AdminPage.jsx'
import AdminOverviewPage from './pages/AdminOverviewPage.jsx'
import AdminTasksPage from './pages/AdminTasksPage.jsx'
import SystemAdminPage from './pages/SystemAdminPage.jsx'
import ManagerDashboardPage from './pages/ManagerDashboardPage.jsx'
import DeveloperDashboardPage from './pages/DeveloperDashboardPage.jsx'
import NotFoundPage from './pages/NotFoundPage.jsx'
import './App.css'

function DashboardHomeRoute() {
    const { user, organization, organizationLoaded } = useOutletContext()

    if (!organizationLoaded) {
        return <main className="feature-page"><p className="loading-state">Loading your workspace…</p></main>
    }

    if (String(organization?.role || '').toUpperCase() === 'MANAGER') {
        return <Navigate to="/manager" replace />
    }
    if (String(organization?.role || '').toUpperCase() === 'MEMBER') {
        return <Navigate to="/developer" replace />
    }
    if (String(organization?.role || '').toUpperCase() === 'ADMIN') {
        return <AdminOverviewPage />
    }
    if (user?.systemRole === 'ADMIN' && user?.accountStatus === 'ACTIVE' && !organization) {
        return <Navigate to="/system-admin" replace />
    }

    return <DashboardOverviewPage />
}

function DeveloperRoleRoute({ view }) {
    const { organization, organizationLoaded } = useOutletContext()

    if (!organizationLoaded) {
        return <main className="feature-page"><p className="loading-state">Loading your workspace…</p></main>
    }

    if (String(organization?.role || '').toUpperCase() !== 'MEMBER') {
        return <Navigate to={String(organization?.role || '').toUpperCase() === 'MANAGER' ? '/manager' : '/'} replace />
    }

    return <DeveloperDashboardPage view={view} />
}

function DeveloperWorkspaceRoute({ view, fallback }) {
    const { organization, organizationLoaded } = useOutletContext()

    if (!organizationLoaded) {
        return <main className="feature-page"><p className="loading-state">Loading your workspace…</p></main>
    }

    if (String(organization?.role || '').toUpperCase() === 'MEMBER') {
        return <DeveloperDashboardPage view={view} />
    }

    return fallback
}

function NonDeveloperRoute({ children }) {
    const { organization, organizationLoaded } = useOutletContext()

    if (!organizationLoaded) {
        return <main className="feature-page"><p className="loading-state">Loading your workspace…</p></main>
    }

    if (String(organization?.role || '').toUpperCase() === 'MEMBER') {
        return <Navigate to="/developer" replace />
    }

    return children
}

function AdminRoute({ children }) {
    const { user, organization, organizationLoaded } = useOutletContext()

    if (!organizationLoaded) {
        return <main className="feature-page"><p className="loading-state">Loading your workspace…</p></main>
    }

    const role = String(organization?.role || '').toUpperCase()
    const isSystemAdmin = user?.systemRole === 'ADMIN' && user?.accountStatus === 'ACTIVE'
    if (role !== 'ADMIN' && !isSystemAdmin) {
        if (role === 'MANAGER') return <Navigate to="/manager" replace />
        if (role === 'MEMBER') return <Navigate to="/developer" replace />
        return <Navigate to="/" replace />
    }

    return children
}

function SystemAdminRoute({ children }) {
    const { user, organization, organizationLoaded } = useOutletContext()

    if (!organizationLoaded) {
        return <main className="feature-page"><p className="loading-state">Loading your workspace…</p></main>
    }

    const isSystemAdmin = user?.systemRole === 'ADMIN' && user?.accountStatus === 'ACTIVE'
    if (!isSystemAdmin) {
        const role = String(organization?.role || '').toUpperCase()
        if (role === 'MANAGER') return <Navigate to="/manager" replace />
        if (role === 'MEMBER') return <Navigate to="/developer" replace />
        return <Navigate to="/" replace />
    }

    return children
}

function TasksRoute() {
    const { organization, organizationLoaded } = useOutletContext()

    if (!organizationLoaded) {
        return <main className="feature-page"><p className="loading-state">Loading your workspace…</p></main>
    }

    if (String(organization?.role || '').toUpperCase() === 'MANAGER') {
        return <ManagerDashboardPage view="tasks" />
    }
    if (String(organization?.role || '').toUpperCase() === 'MEMBER') {
        return <DeveloperDashboardPage view="tasks" />
    }
    if (String(organization?.role || '').toUpperCase() === 'ADMIN') {
        return <AdminTasksPage />
    }

    return <TasksPage />
}

function App() {
    return (
        <BrowserRouter>
            <Routes>
                {/* Public Routes */}
                <Route
                    path="/login"
                    element={
                        <PublicRoute>
                            <LoginPage />
                        </PublicRoute>
                    }
                />
                <Route
                    path="/register"
                    element={
                        <PublicRoute>
                            <RegisterPage />
                        </PublicRoute>
                    }
                />

                {/* Protected SPA Application Shell Routes */}
                <Route element={<ProtectedRoute />}>
                    <Route element={<AppLayout />}>
                        <Route path="/" element={<DashboardHomeRoute />} />
                    <Route path="/manager" element={<NonDeveloperRoute><ManagerDashboardPage /></NonDeveloperRoute>} />
                    <Route path="/manager/reviews" element={<NonDeveloperRoute><ManagerDashboardPage view="reviews" /></NonDeveloperRoute>} />
                    <Route path="/developer" element={<DeveloperRoleRoute view="overview" />} />
                    <Route path="/developer/tasks" element={<DeveloperRoleRoute view="tasks" />} />
                    <Route path="/developer/projects" element={<DeveloperRoleRoute view="projects" />} />
                    <Route path="/developer/team" element={<DeveloperRoleRoute view="team" />} />
                    <Route path="/developer/submissions" element={<DeveloperRoleRoute view="submissions" />} />
                    <Route path="/developer/performance" element={<DeveloperRoleRoute view="performance" />} />
                        <Route path="/tasks" element={<TasksRoute />} />
                        <Route path="/tasks/:taskId" element={<TasksRoute />} />
                    <Route path="/projects" element={<DeveloperWorkspaceRoute view="projects" fallback={<ProjectsPage />} />} />
                    <Route path="/teams" element={<DeveloperWorkspaceRoute view="team" fallback={<TeamsPage />} />} />
                        <Route path="/members" element={<OrganizationMembersPage />} />
                    <Route path="/admin" element={<AdminRoute><AdminPage /></AdminRoute>} />
                    <Route path="/system-admin" element={<SystemAdminRoute><SystemAdminPage /></SystemAdminRoute>} />
                    <Route path="/analytics" element={<DeveloperWorkspaceRoute view="performance" fallback={<AnalyticsPage />} />} />
                        <Route path="/notifications" element={<InboxPage />} />
                        <Route path="/search" element={<SearchPage />} />
                        <Route path="/profile" element={<ProfilePage />} />
                        <Route path="/settings" element={<SettingsPage />} />
                    </Route>
                </Route>

                {/* Catch-all Fallback Route */}
                <Route path="*" element={<NotFoundPage />} />
            </Routes>
        </BrowserRouter>
    )
}

export default App
