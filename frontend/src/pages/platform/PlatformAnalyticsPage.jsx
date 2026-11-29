import { useCallback, useEffect, useMemo, useState } from 'react'
import { getSystemAdminOrganizations, getSystemAdminOverview } from '../../services/systemAdminService.js'
import {
    LoadingSkeleton,
    PageHeader,
    SimpleBarChart,
    StatCard,
} from '../../components/platform/PlatformUIComponents.jsx'

export default function PlatformAnalyticsPage() {
    const [days, setDays] = useState('30')
    const [statusFilter, setStatusFilter] = useState('')
    const [overview, setOverview] = useState(null)
    const [organizations, setOrganizations] = useState([])
    const [loading, setLoading] = useState(true)
    const [error, setError] = useState('')

    const loadAnalytics = useCallback(async () => {
        setLoading(true)
        setError('')
        const since = new Date(Date.now() - Number(days) * 24 * 60 * 60 * 1000).toISOString().slice(0, 10)
        try {
            const [ov, orgRes] = await Promise.all([
                getSystemAdminOverview({ registeredSince: since }),
                getSystemAdminOrganizations({ status: statusFilter, limit: 100 }),
            ])
            setOverview(ov)
            setOrganizations(orgRes?.organizations || [])
        } catch (err) {
            setError(err?.message || 'Unable to load platform analytics.')
        } finally {
            setLoading(false)
        }
    }, [days, statusFilter])

    useEffect(() => {
        const timer = window.setTimeout(() => { void loadAnalytics() }, 0)
        return () => window.clearTimeout(timer)
    }, [loadAnalytics])

    const topOrgsByMembers = useMemo(() => (
        [...organizations]
            .sort((a, b) => Number(b.memberCount || 0) - Number(a.memberCount || 0))
            .slice(0, 6)
            .map((o) => ({ label: o.name, value: o.memberCount || 0, color: '#6255e7' }))
    ), [organizations])

    const topOrgsByTasks = useMemo(() => (
        [...organizations]
            .sort((a, b) => Number(b.taskCount || 0) - Number(a.taskCount || 0))
            .slice(0, 6)
            .map((o) => ({ label: o.name, value: o.taskCount || 0, color: '#4779f5' }))
    ), [organizations])

    return (
        <>
            <PageHeader
                title="Platform Analytics"
                subtitle="Real-time multi-tenant metrics, role distribution, and workspace utilization."
                actions={
                    <>
                        <select className="psa-select" value={days} onChange={(e) => setDays(e.target.value)}>
                            <option value="7">Last 7 Days</option>
                            <option value="30">Last 30 Days</option>
                            <option value="90">Last 90 Days</option>
                            <option value="365">Last 12 Months</option>
                        </select>
                        <select className="psa-select" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
                            <option value="">All Org Statuses</option>
                            <option value="ACTIVE">Active</option>
                            <option value="SUSPENDED">Suspended</option>
                            <option value="PENDING">Pending</option>
                        </select>
                    </>
                }
            />

            {error && <div className="psa-alert error">{error}</div>}
            {loading && !overview ? <LoadingSkeleton rows={5} /> : (
                <>
                    <section className="psa-stats-grid">
                        <StatCard label="Total Organizations" value={Number(overview?.totalOrganizations || 0).toLocaleString()} />
                        <StatCard label="Active vs Suspended" value={`${overview?.activeOrganizations || 0} / ${overview?.suspendedOrganizations || 0}`} />
                        <StatCard label="Total Projects" value={Number(overview?.totalProjects || 0).toLocaleString()} />
                        <StatCard label="Total Tasks" value={Number(overview?.totalTasks || 0).toLocaleString()} />
                    </section>

                    <div className="psa-grid-2">
                        <SimpleBarChart
                            title="User Distribution by Role"
                            subtitle="Organization Admins, Managers, and Developers"
                            items={[
                                { label: 'Organization Admins', value: overview?.totalOrgAdmins || 0, color: '#6255e7' },
                                { label: 'Managers', value: overview?.totalManagers || 0, color: '#4779f5' },
                                { label: 'Developers', value: overview?.totalDevelopers || 0, color: '#16a36a' },
                            ]}
                        />
                        <SimpleBarChart
                            title="Top Organizations by Members"
                            subtitle="Largest tenant workspaces"
                            items={topOrgsByMembers}
                        />
                    </div>

                    <SimpleBarChart
                        title="Tasks Across Organizations"
                        subtitle="Task volume per organization"
                        items={topOrgsByTasks}
                    />
                </>
            )}
        </>
    )
}
