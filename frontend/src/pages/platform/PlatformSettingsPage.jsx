import { useEffect, useState } from 'react'
import { getPlatformSettings, updatePlatformSettings } from '../../services/systemAdminService.js'
import {
    ConfirmationModal,
    LoadingSkeleton,
    PageHeader,
    StatusBadge,
} from '../../components/platform/PlatformUIComponents.jsx'

export default function PlatformSettingsPage() {
    const [tab, setTab] = useState('general')
    const [settings, setSettings] = useState({
        platformName: 'WorkflowX',
        defaultOrgStatus: 'ACTIVE',
        allowSelfRegistration: true,
        sessionTimeoutMinutes: 60,
        requireMfaForAdmins: false,
    })
    const [initialSnapshot, setInitialSnapshot] = useState(null)
    const [loading, setLoading] = useState(true)
    const [saving, setSaving] = useState(false)
    const [confirmOpen, setConfirmOpen] = useState(false)
    const [error, setError] = useState('')
    const [success, setSuccess] = useState('')

    useEffect(() => {
        let active = true
        getPlatformSettings()
            .then((data) => {
                if (!active || !data) return
                setSettings(data)
                setInitialSnapshot(data)
            })
            .catch((err) => {
                if (active) setError(err?.message || 'Unable to load platform settings.')
            })
            .finally(() => {
                if (active) setLoading(false)
            })
        return () => { active = false }
    }, [])

    const isDirty = initialSnapshot && JSON.stringify(settings) !== JSON.stringify(initialSnapshot)

    async function persistSettings() {
        setSaving(true)
        setError('')
        setSuccess('')
        try {
            const updated = await updatePlatformSettings({
                platformName: settings.platformName,
                defaultOrgStatus: settings.defaultOrgStatus,
                allowSelfRegistration: Boolean(settings.allowSelfRegistration),
                sessionTimeoutMinutes: Number(settings.sessionTimeoutMinutes),
                requireMfaForAdmins: Boolean(settings.requireMfaForAdmins),
            })
            setSettings(updated)
            setInitialSnapshot(updated)
            setConfirmOpen(false)
            setSuccess('Platform settings saved.')
        } catch (err) {
            setError(err?.message || 'Unable to save platform settings.')
        } finally {
            setSaving(false)
        }
    }

    if (loading) return <LoadingSkeleton rows={5} />

    return (
        <>
            <PageHeader
                title="Platform System Settings"
                subtitle="Configure global platform branding, security policies, and integration status."
            />

            {error && <div className="psa-alert error">{error}</div>}
            {success && <div className="psa-alert success">{success}</div>}
            {isDirty && <div className="psa-alert" style={{ background: '#fffbeb', color: '#92400e', border: '1px solid #fde68a' }}>You have unsaved changes.</div>}

            <section className="psa-card">
                <div className="psa-tabs">
                    {[
                        ['general', 'General Settings'],
                        ['security', 'Security Settings'],
                        ['notifications', 'Notifications'],
                        ['integrations', 'Integrations'],
                    ].map(([key, label]) => (
                        <button key={key} type="button" className={`psa-tab ${tab === key ? 'is-active' : ''}`} onClick={() => setTab(key)}>
                            {label}
                        </button>
                    ))}
                </div>

                {tab === 'general' && (
                    <div className="psa-form-grid">
                        <label className="psa-field">
                            Platform Name
                            <input className="psa-input" value={settings.platformName || ''} onChange={(e) => setSettings((s) => ({ ...s, platformName: e.target.value }))} />
                        </label>
                        <label className="psa-field">
                            Default New Organization Status
                            <select className="psa-select" value={settings.defaultOrgStatus || 'ACTIVE'} onChange={(e) => setSettings((s) => ({ ...s, defaultOrgStatus: e.target.value }))}>
                                <option value="ACTIVE">ACTIVE</option>
                                <option value="PENDING">PENDING</option>
                            </select>
                        </label>
                    </div>
                )}

                {tab === 'security' && (
                    <div className="psa-form-grid">
                        <label className="psa-field">
                            Session Timeout (Minutes)
                            <input className="psa-input" type="number" min={5} max={1440} value={settings.sessionTimeoutMinutes || 60} onChange={(e) => setSettings((s) => ({ ...s, sessionTimeoutMinutes: Number(e.target.value) }))} />
                        </label>
                        <label className="psa-field" style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingTop: 22 }}>
                            <input type="checkbox" checked={Boolean(settings.allowSelfRegistration)} onChange={(e) => setSettings((s) => ({ ...s, allowSelfRegistration: e.target.checked }))} />
                            Allow Workspace Self-Registration
                        </label>
                        <label className="psa-field" style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                            <input type="checkbox" checked={Boolean(settings.requireMfaForAdmins)} onChange={(e) => setSettings((s) => ({ ...s, requireMfaForAdmins: e.target.checked }))} />
                            Require MFA Verification for Admins
                        </label>
                    </div>
                )}

                {tab === 'notifications' && (
                    <p style={{ fontSize: 13.5, color: 'var(--psa-muted)', margin: 0 }}>
                        Email notifications for Organization Admin invitations, access requests, approvals, and rejections are dispatched through the backend mail service.
                    </p>
                )}

                {tab === 'integrations' && (
                    <div className="psa-table-wrap">
                        <table className="psa-table">
                            <thead><tr><th>Integration</th><th>Scope</th><th>Status</th></tr></thead>
                            <tbody>
                                <tr><td>PostgreSQL Multi-Tenant Store</td><td>Database</td><td><StatusBadge status="ACTIVE" /></td></tr>
                                <tr><td>Email Delivery (SMTP / Resend)</td><td>Backend Env</td><td><StatusBadge status="ACTIVE" /></td></tr>
                                <tr><td>Org Admin Invitation Tokens</td><td>HMAC-SHA256</td><td><StatusBadge status="ACTIVE" /></td></tr>
                            </tbody>
                        </table>
                    </div>
                )}

                {(tab === 'general' || tab === 'security') && (
                    <div className="psa-actions-row" style={{ justifyContent: 'flex-end', marginTop: 18 }}>
                        <button
                            type="button"
                            className="psa-btn psa-btn-secondary"
                            disabled={!isDirty || saving}
                            onClick={() => initialSnapshot && setSettings(initialSnapshot)}
                        >
                            Cancel Changes
                        </button>
                        <button
                            type="button"
                            className="psa-btn psa-btn-primary"
                            disabled={saving}
                            onClick={() => (tab === 'security' ? setConfirmOpen(true) : persistSettings())}
                        >
                            {saving ? 'Saving...' : 'Save Changes'}
                        </button>
                    </div>
                )}
            </section>

            <ConfirmationModal
                open={confirmOpen}
                title="Confirm Security Policy Update"
                message="Changing platform security settings affects session and registration policies across WorkflowX. Proceed?"
                confirmLabel="Save Security Settings"
                busy={saving}
                onConfirm={persistSettings}
                onCancel={() => setConfirmOpen(false)}
            />
        </>
    )
}
