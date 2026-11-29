import { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import {
    acceptOrganizationAdminInvitation,
    verifyOrganizationAdminInvitation,
} from '../services/authService.js'
import AuthShell from '../components/AuthShell.jsx'
import '../App.css'
import './RegisterPage.css'

function getPasswordStrength(password) {
    if (!password) return { level: 0, label: '', hint: 'Use at least 8 characters with letters, numbers, and symbols.' }
    let score = 0
    if (password.length >= 8) score += 1
    if (/[A-Z]/.test(password) && /[a-z]/.test(password)) score += 1
    if (/\d/.test(password) && /[^A-Za-z0-9]/.test(password)) score += 1
    if (score <= 1) return { level: 1, label: 'Weak', hint: 'Add uppercase letters, numbers, and a symbol.' }
    if (score === 2) return { level: 2, label: 'Fair', hint: 'Add a number or symbol for stronger security.' }
    return { level: 3, label: 'Strong', hint: 'Strong password ready.' }
}

export default function AcceptOrgInvitePage() {
    const { token = '' } = useParams()
    const navigate = useNavigate()

    const [invitation, setInvitation] = useState(null)
    const [loading, setLoading] = useState(true)
    const [loadError, setLoadError] = useState('')

    const [name, setName] = useState('')
    const [password, setPassword] = useState('')
    const [confirmPassword, setConfirmPassword] = useState('')
    const [showPassword, setShowPassword] = useState(false)
    const [showConfirmPassword, setShowConfirmPassword] = useState(false)
    const [submitting, setSubmitting] = useState(false)
    const [submitError, setSubmitError] = useState('')
    const [successMessage, setSuccessMessage] = useState('')

    const strength = useMemo(() => getPasswordStrength(password), [password])

    useEffect(() => {
        let active = true
        async function verify() {
            if (!token) {
                setLoadError('Missing Organization Admin invitation token.')
                setLoading(false)
                return
            }
            setLoading(true)
            setLoadError('')
            try {
                const data = await verifyOrganizationAdminInvitation(token)
                if (!active) return
                setInvitation(data)
                if (data?.name) setName(data.name)
            } catch (err) {
                if (!active) return
                setLoadError(err?.message || 'This Organization Admin invitation is invalid or has expired.')
            } finally {
                if (active) setLoading(false)
            }
        }
        void verify()
        return () => {
            active = false
        }
    }, [token])

    async function handleSubmit(event) {
        event.preventDefault()
        setSubmitError('')

        if (password.length < 8) {
            setSubmitError('Password must be at least 8 characters long.')
            return
        }
        if (password !== confirmPassword) {
            setSubmitError('Passwords do not match.')
            return
        }

        setSubmitting(true)
        try {
            await acceptOrganizationAdminInvitation({
                token,
                name: name.trim(),
                password,
                confirmPassword,
            })
            setSuccessMessage('Your Organization Admin account is active. Redirecting to sign in...')
            window.setTimeout(() => {
                navigate('/org/login', {
                    replace: true,
                    state: {
                        activated: true,
                        invitedEmail: invitation?.email || '',
                        organizationName: invitation?.organizationName || '',
                    },
                })
            }, 900)
        } catch (err) {
            setSubmitError(err?.message || 'Could not activate your Organization Admin account.')
        } finally {
            setSubmitting(false)
        }
    }

    return (
        <AuthShell mode="register">
            <header className="auth-heading">
                <span className="auth-eyebrow">Organization Admin Invitation</span>
                <h1 id="accept-invite-title">Welcome to WorkflowX</h1>
                <p>Accept your invitation and create a password to govern your organization.</p>
            </header>

            {loading ? (
                <div className="register-invite-banner">
                    <p className="register-invite-meta">Verifying your invitation...</p>
                </div>
            ) : loadError ? (
                <div className="auth-form">
                    <div className="auth-alert" role="alert">{loadError}</div>
                    <p className="auth-switch">
                        Need a new invitation? Contact your Platform Super Admin or <Link to="/org/login">go to sign in</Link>.
                    </p>
                </div>
            ) : (
                <form className="auth-form" onSubmit={handleSubmit} aria-labelledby="accept-invite-title">
                    <div className="register-invite-banner">
                        <div className="register-invite-banner-top">
                            <span className="register-invite-pill">Organization Admin</span>
                            <span className="register-invite-expiry">
                                Expires {new Date(invitation.expiresAt).toLocaleString()}
                            </span>
                        </div>
                        <p className="register-invite-org">{invitation.organizationName}</p>
                        <p className="register-invite-meta">
                            Invited email: <strong>{invitation.email}</strong>
                        </p>
                    </div>

                    <label className="auth-field" htmlFor="invite-admin-name">
                        Full name
                        <input
                            id="invite-admin-name"
                            className="auth-control"
                            type="text"
                            value={name}
                            onChange={(e) => setName(e.target.value)}
                            placeholder="Your full name"
                            minLength={2}
                            required
                        />
                    </label>

                    <div className="auth-field">
                        <div className="auth-field-heading">
                            <label htmlFor="invite-password">Create password</label>
                            <button
                                className="auth-text-button"
                                type="button"
                                onClick={() => setShowPassword((v) => !v)}
                                aria-label={`${showPassword ? 'Hide' : 'Show'} password`}
                            >
                                {showPassword ? 'Hide' : 'Show'}
                            </button>
                        </div>
                        <input
                            id="invite-password"
                            className="auth-control"
                            type={showPassword ? 'text' : 'password'}
                            value={password}
                            onChange={(e) => setPassword(e.target.value)}
                            autoComplete="new-password"
                            placeholder="At least 8 characters"
                            minLength={8}
                            required
                        />
                        <div className="register-password-meter" aria-live="polite">
                            <div className="register-password-bars">
                                {[1, 2, 3].map((step) => (
                                    <span
                                        key={step}
                                        className={`register-password-bar ${strength.level >= step ? `level-${strength.level}` : ''}`}
                                    />
                                ))}
                            </div>
                            <span className="register-password-label">{strength.label || 'Min 8'}</span>
                        </div>
                        <small style={{ color: '#71717a', fontSize: 11.5 }}>{strength.hint}</small>
                    </div>

                    <div className="auth-field">
                        <div className="auth-field-heading">
                            <label htmlFor="invite-confirm-password">Confirm password</label>
                            <button
                                className="auth-text-button"
                                type="button"
                                onClick={() => setShowConfirmPassword((v) => !v)}
                                aria-label={`${showConfirmPassword ? 'Hide' : 'Show'} confirm password`}
                            >
                                {showConfirmPassword ? 'Hide' : 'Show'}
                            </button>
                        </div>
                        <input
                            id="invite-confirm-password"
                            className="auth-control"
                            type={showConfirmPassword ? 'text' : 'password'}
                            value={confirmPassword}
                            onChange={(e) => setConfirmPassword(e.target.value)}
                            autoComplete="new-password"
                            placeholder="Re-enter your password"
                            minLength={8}
                            required
                        />
                    </div>

                    {submitError && <div className="auth-alert" role="alert">{submitError}</div>}
                    {successMessage && <div className="service-success" role="status">{successMessage}</div>}

                    <button className="auth-submit" type="submit" disabled={submitting || Boolean(successMessage)}>
                        {submitting ? 'Activating account...' : 'Accept Invitation'}
                        {!submitting && <span aria-hidden="true">→</span>}
                    </button>
                </form>
            )}
        </AuthShell>
    )
}
