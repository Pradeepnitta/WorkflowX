import { useCallback, useEffect, useState } from 'react'
import { useOutletContext } from 'react-router-dom'
import {
    getNotifications,
    markAllNotificationsRead,
    markNotificationRead,
} from '../../services/notificationService.js'
import {
    EmptyState,
    LoadingSkeleton,
    PageHeader,
    StatusBadge,
} from '../../components/platform/PlatformUIComponents.jsx'

export default function PlatformNotificationsPage() {
    const { refreshShellCounts } = useOutletContext() || {}
    const [notifications, setNotifications] = useState([])
    const [filter, setFilter] = useState('ALL')
    const [loading, setLoading] = useState(true)
    const [error, setError] = useState('')

    const load = useCallback(async () => {
        setLoading(true)
        setError('')
        try {
            const list = await getNotifications()
            setNotifications(Array.isArray(list) ? list : [])
        } catch (err) {
            setError(err?.message || 'Unable to load notifications.')
        } finally {
            setLoading(false)
        }
    }, [])

    useEffect(() => {
        const timer = window.setTimeout(() => { void load() }, 0)
        return () => window.clearTimeout(timer)
    }, [load])

    async function handleMarkRead(id) {
        setError('')
        try {
            await markNotificationRead(id)
            await load()
            if (refreshShellCounts) await refreshShellCounts()
        } catch (err) {
            setError(err?.message || 'Unable to mark notification as read.')
        }
    }

    async function handleMarkAllRead() {
        setError('')
        try {
            await markAllNotificationsRead()
            await load()
            if (refreshShellCounts) await refreshShellCounts()
        } catch (err) {
            setError(err?.message || 'Unable to mark all notifications as read.')
        }
    }

    const filtered = notifications.filter((n) => (
        filter === 'UNREAD' ? !(n.read || n.isRead) : true
    ))

    return (
        <>
            <PageHeader
                title="Platform Notifications"
                subtitle="Security alerts, admin approval activity, and system updates."
                actions={
                    <button type="button" className="psa-btn psa-btn-secondary" onClick={handleMarkAllRead}>
                        Mark All as Read
                    </button>
                }
            />
            {error && <div className="psa-alert error">{error}</div>}
            <section className="psa-card">
                <div className="psa-tabs">
                    <button type="button" className={`psa-tab ${filter === 'ALL' ? 'is-active' : ''}`} onClick={() => setFilter('ALL')}>All ({notifications.length})</button>
                    <button type="button" className={`psa-tab ${filter === 'UNREAD' ? 'is-active' : ''}`} onClick={() => setFilter('UNREAD')}>
                        Unread ({notifications.filter((n) => !(n.read || n.isRead)).length})
                    </button>
                </div>
                {loading ? <LoadingSkeleton rows={4} /> : filtered.length === 0 ? (
                    <EmptyState title="No notifications" description="You are all caught up." />
                ) : (
                    <div className="psa-table-wrap">
                        <table className="psa-table">
                            <thead><tr><th>Message</th><th>Status</th><th>Time</th><th>Action</th></tr></thead>
                            <tbody>
                                {filtered.map((n) => {
                                    const isRead = Boolean(n.read || n.isRead)
                                    return (
                                        <tr key={n.id}>
                                            <td>{n.message || n.title || 'Platform notification'}</td>
                                            <td><StatusBadge status={isRead ? 'ACTIVE' : 'PENDING'} /></td>
                                            <td>{n.createdAt ? new Date(n.createdAt).toLocaleString() : '—'}</td>
                                            <td>
                                                {!isRead && (
                                                    <button type="button" className="psa-btn psa-btn-secondary" onClick={() => handleMarkRead(n.id)}>
                                                        Mark as Read
                                                    </button>
                                                )}
                                            </td>
                                        </tr>
                                    )
                                })}
                            </tbody>
                        </table>
                    </div>
                )}
            </section>
        </>
    )
}
