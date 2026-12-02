import { BrowserRouter, Navigate, Route, Routes, useOutletContext } from 'react-router-dom'
import AppLayout from './layouts/AppLayout.jsx'
import SuperAdminLayout from './layouts/SuperAdminLayout.jsx'
import { ProtectedRoute, PublicRoute } from './routes/ProtectedRoute.jsx'
import DashboardOverviewPage from './pages/DashboardOverviewPage.jsx'
import LoginPage from './pages/LoginPage.jsx'
import RegisterPage from './pages/RegisterPage.jsx'
import AcceptOrgInvitePage from './pages/AcceptOrgInvitePage.jsx'
import RequestOrgAdminAccessPage from './pages/RequestOrgAdminAccessPage.jsx'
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
import PlatformDashboardPage from './pages/platform/PlatformDashboardPage.jsx'
import PlatformOrganizationsPage from './pages/platform/PlatformOrganizationsPage.jsx'
import PlatformAdminRequestsPage from './pages/platform/PlatformAdminRequestsPage.jsx'
import PlatformUsersPage from './pages/platform/PlatformUsersPage.jsx'
import PlatformAnalyticsPage from './pages/platform/PlatformAnalyticsPage.jsx'
import PlatformReportsPage from './pages/platform/PlatformReportsPage.jsx'
import PlatformAuditLogsPage from './pages/platform/PlatformAuditLogsPage.jsx'
import PlatformSettingsPage from './pages/platform/PlatformSettingsPage.jsx'
import PlatformNotificationsPage from './pages/platform/PlatformNotificationsPage.jsx'
import PlatformProfilePage from './pages/platform/PlatformProfilePage.jsx'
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
    const role = String(organization?.role || '').toUpperCase()
    if (role === 'MEMBER') {
        return <Navigate to="/developer" replace />
    }
    if (role === 'VIEWER') {
        return <Navigate to="/" replace />
    }
    if (user?.systemRole === 'ADMIN' && user?.accountStatus === 'ACTIVE') {
        return <Navigate to="/overview" replace />
    }
    if (String(organization?.role || '').toUpperCase() === 'ADMIN') {
        return <AdminOverviewPage />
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

    const role = String(organization?.role || '').toUpperCase()
    if (role === 'MEMBER') {
        return <Navigate to="/developer" replace />
    }
    if (role === 'VIEWER') {
        return <Navigate to="/" replace />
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
                            <LoginPage key="workspace-login" />
                        </PublicRoute>
                    }
                />
                <Route
                    path="/platform/login"
                    element={
                        <PublicRoute>
                            <LoginPage key="platform-login" initialMode="platform" />
                        </PublicRoute>
                    }
                />
                <Route
                    path="/org/login"
                    element={
                        <PublicRoute>
                            <LoginPage key="org-login" initialMode="workspace" />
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
                <Route path="/org/accept-invite/:token" element={<AcceptOrgInvitePage />} />
                <Route path="/org-admin/activate/:token" element={<AcceptOrgInvitePage />} />
                <Route path="/org/request-access" element={<RequestOrgAdminAccessPage />} />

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
                    <Route path="/org/dashboard" element={<AdminRoute><AdminOverviewPage /></AdminRoute>} />
                    <Route path="/org/users" element={<AdminRoute><AdminPage key="users" initialTab="users" /></AdminRoute>} />
                    <Route path="/org/projects" element={<AdminRoute><AdminPage key="projects" initialTab="projects" /></AdminRoute>} />
                    <Route path="/org/teams" element={<AdminRoute><AdminPage key="teams" initialTab="teams" /></AdminRoute>} />
                    <Route path="/org/tasks" element={<AdminRoute><AdminTasksPage /></AdminRoute>} />
                    <Route path="/org/settings" element={<AdminRoute><AdminPage key="settings" initialTab="settings" /></AdminRoute>} />
                    <Route path="/analytics" element={<DeveloperWorkspaceRoute view="performance" fallback={<AnalyticsPage />} />} />
                        <Route path="/notifications" element={<InboxPage />} />
                        <Route path="/search" element={<SearchPage />} />
                        <Route path="/profile" element={<ProfilePage />} />
                        <Route path="/settings" element={<SettingsPage />} />
                    </Route>

                    <Route element={<SuperAdminLayout />}>
                        <Route path="/overview" element={<PlatformDashboardPage />} />
                        <Route path="/system-admin" element={<PlatformDashboardPage />} />
                        <Route path="/platform/dashboard" element={<PlatformDashboardPage />} />
                        <Route path="/platform/organizations" element={<PlatformOrganizationsPage key="orgs-list" mode="list" />} />
                        <Route path="/platform/organizations/create" element={<PlatformOrganizationsPage key="orgs-create" mode="create" />} />
                        <Route path="/platform/organizations/:organizationId" element={<PlatformOrganizationsPage key="orgs-details" mode="details" />} />
                        <Route path="/platform/organizations/:organizationId/edit" element={<PlatformOrganizationsPage key="orgs-edit" mode="edit" />} />
                        <Route path="/platform/admin-requests" element={<PlatformAdminRequestsPage />} />
                        <Route path="/platform/admin-requests/:requestId" element={<PlatformAdminRequestsPage />} />
                        <Route path="/platform/users" element={<PlatformUsersPage />} />
                        <Route path="/platform/users/:userId" element={<PlatformUsersPage />} />
                        <Route path="/platform/analytics" element={<PlatformAnalyticsPage />} />
                        <Route path="/platform/reports" element={<PlatformReportsPage />} />
                        <Route path="/platform/audit-logs" element={<PlatformAuditLogsPage />} />
                        <Route path="/platform/activity-logs" element={<PlatformAuditLogsPage />} />
                        <Route path="/platform/settings" element={<PlatformSettingsPage />} />
                        <Route path="/platform/notifications" element={<PlatformNotificationsPage />} />
                        <Route path="/platform/profile" element={<PlatformProfilePage />} />
                    </Route>
                </Route>

                {/* Catch-all Fallback Route */}
                <Route path="*" element={<NotFoundPage />} />
            </Routes>
        </BrowserRouter>
    )
}

export default App
