import { useState } from 'react'
import { useOutletContext } from 'react-router-dom'
import { updateProfile } from '../../services/authService.js'
import { PageHeader, StatusBadge } from '../../components/platform/PlatformUIComponents.jsx'

export default function PlatformProfilePage() {
    const { user, setUser } = useOutletContext() || {}
    const [name, setName] = useState(user?.name || '')
    const [currentPassword, setCurrentPassword] = useState('')
    const [newPassword, setNewPassword] = useState('')
    const [saving, setSaving] = useState(false)
    const [error, setError] = useState('')
    const [success, setSuccess] = useState('')

    async function handleSaveProfile(event) {
        event.preventDefault()
        setSaving(true)
        setError('')
        setSuccess('')
        try {
            const payload = { name: name.trim() }
            if (newPassword) {
                payload.currentPassword = currentPassword
                payload.newPassword = newPassword
            }
            const updated = await updateProfile(payload)
            if (setUser) setUser(updated)
            setCurrentPassword('')
            setNewPassword('')
            setSuccess('Profile updated successfully.')
        } catch (err) {
            setError(err?.message || 'Unable to update profile.')
        } finally {
            setSaving(false)
        }
    }

    return (
        <>
            <PageHeader
                title="Super Admin Profile & Security"
                subtitle="Manage your Platform Super Admin display name and password."
            />
            {error && <div className="psa-alert error">{error}</div>}
            {success && <div className="psa-alert success">{success}</div>}

            <div className="psa-grid-2">
                <section className="psa-card">
                    <strong style={{ display: 'block', marginBottom: 12 }}>Account Overview</strong>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 10, fontSize: 13.5 }}>
                        <div><strong>Email:</strong> {user?.email}</div>
                        <div><strong>Role:</strong> <StatusBadge status="PLATFORM_SUPER_ADMIN" /></div>
                        <div><strong>Account Status:</strong> <StatusBadge status={user?.accountStatus || 'ACTIVE'} /></div>
                    </div>
                </section>

                <form className="psa-card" onSubmit={handleSaveProfile} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                    <strong>Edit Profile &amp; Password</strong>
                    <label className="psa-field">
                        Full Name
                        <input className="psa-input" required minLength={2} value={name} onChange={(e) => setName(e.target.value)} />
                    </label>
                    <label className="psa-field">
                        Current Password (required only when changing password)
                        <input className="psa-input" type="password" value={currentPassword} onChange={(e) => setCurrentPassword(e.target.value)} />
                    </label>
                    <label className="psa-field">
                        New Password (optional)
                        <input className="psa-input" type="password" minLength={8} value={newPassword} onChange={(e) => setNewPassword(e.target.value)} />
                    </label>
                    <div>
                        <button type="submit" className="psa-btn psa-btn-primary" disabled={saving}>
                            {saving ? 'Saving...' : 'Save Profile'}
                        </button>
                    </div>
                </form>
            </div>
        </>
    )
}
