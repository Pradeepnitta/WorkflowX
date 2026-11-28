import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { register, sendOtp, verifyOtp } from '../services/authService.js'
import { createOrganization } from '../services/organizationService.js'
import AuthShell from '../components/AuthShell.jsx'
import '../App.css'
import './RegisterPage.css'

const WORKSPACE_ROLES = [
    {
        key: 'ADMIN',
        mark: 'A',
        title: 'Organization Admin',
        description: 'Create and govern your organization, users, projects, and teams.',
    },
    {
        key: 'MANAGER',
        mark: 'M',
        title: 'Manager',
        description: 'Coordinate assigned teams, projects, and task reviews.',
    },
    {
        key: 'MEMBER',
        mark: 'D',
        title: 'Developer',
        description: 'Work on assigned tasks, share updates, and submit for review.',
    },
    {
        key: 'VIEWER',
        mark: 'V',
        title: 'Viewer',
        description: 'Follow project progress with read-only workspace access.',
    },
]

function RegisterPage() {
    const [name, setName] = useState('')
    const [email, setEmail] = useState('')
    const [password, setPassword] = useState('')
    const [workspaceName, setWorkspaceName] = useState('')
    const [selectedRole, setSelectedRole] = useState('ADMIN')
    const [isSuperAdminSignup, setIsSuperAdminSignup] = useState(false)
    const [adminKey, setAdminKey] = useState('')
    const [showPassword, setShowPassword] = useState(false)
    const [showAdminKey, setShowAdminKey] = useState(false)
    const [isSubmitting, setIsSubmitting] = useState(false)
    const [error, setError] = useState('')

    const [otpSent, setOtpSent] = useState(false)
    const [otpCode, setOtpCode] = useState('')
    const [isSendingOtp, setIsSendingOtp] = useState(false)
    const [isVerifyingOtp, setIsVerifyingOtp] = useState(false)
    const [isEmailVerified, setIsEmailVerified] = useState(false)
    const [verificationToken, setVerificationToken] = useState('')
    const [otpCooldown, setOtpCooldown] = useState(0)
    const [otpError, setOtpError] = useState('')
    const [accountAlreadyExists, setAccountAlreadyExists] = useState(false)
    const navigate = useNavigate()

    useEffect(() => {
        try {
            localStorage.removeItem('workflowx_saved_credentials')
        } catch {
            // Browser storage may be unavailable.
        }
    }, [])

    useEffect(() => {
        if (otpCooldown <= 0) return undefined
        const timer = window.setTimeout(() => setOtpCooldown((remaining) => remaining - 1), 1000)
        return () => window.clearTimeout(timer)
    }, [otpCooldown])

    function handleEmailChange(value) {
        setEmail(value)
        setIsEmailVerified(false)
        setVerificationToken('')
        setOtpSent(false)
        setOtpCode('')
        setOtpCooldown(0)
        setOtpError('')
        setAccountAlreadyExists(false)
    }

    async function handleSendOtp() {
        const trimmedEmail = email.trim()
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
            setOtpError('Enter a valid email address before requesting a code.')
            return
        }

        setOtpError('')
        setAccountAlreadyExists(false)
        setIsSendingOtp(true)
        try {
            await sendOtp({ email: trimmedEmail, type: 'signup' })
            setOtpSent(true)
            setOtpCode('')
            setOtpCooldown(60)
        } catch (requestError) {
            const alreadyExists = requestError.statusCode === 409
            setAccountAlreadyExists(alreadyExists)
            setOtpError(
                alreadyExists
                    ? 'An account already uses this email.'
                    : requestError.message || 'We could not send a verification code. Please try again.'
            )
        } finally {
            setIsSendingOtp(false)
        }
    }

    async function handleVerifyOtp(codeToVerify = otpCode) {
        const code = codeToVerify.trim()
        if (!/^\d{6}$/.test(code)) {
            setOtpError('Enter the six-digit code from your email.')
            return
        }

        setOtpError('')
        setIsVerifyingOtp(true)
        try {
            const result = await verifyOtp({ email: email.trim(), otp: code })
            setIsEmailVerified(true)
            setVerificationToken(result?.verificationToken || 'verified')
        } catch (requestError) {
            setOtpError(requestError.message || 'That code is invalid or has expired.')
        } finally {
            setIsVerifyingOtp(false)
        }
    }

    function handleOtpInput(event) {
        const code = event.target.value.replace(/\D/g, '').slice(0, 6)
        setOtpCode(code)
        setOtpError('')
        if (code.length === 6) void handleVerifyOtp(code)
    }

    async function submit(event) {
        event.preventDefault()
        setError('')
        if (!isEmailVerified) {
            setError('Verify your email address before creating an account.')
            return
        }

        const accountRole = isSuperAdminSignup ? 'ADMIN' : selectedRole
        setIsSubmitting(true)

        try {
            await register({
                name: name.trim(),
                email: email.trim(),
                password,
                role: isSuperAdminSignup ? 'ADMIN' : 'USER',
                adminKey: isSuperAdminSignup ? adminKey.trim() : undefined,
                otp: otpCode,
                verificationToken,
                requireOtpVerification: true,
            })

            if (isSuperAdminSignup) {
                navigate('/system-admin', { replace: true })
                return
            }

            const organizationName = workspaceName.trim() || `${name.trim()}'s Organization`
            await createOrganization({
                name: organizationName,
                description: `${accountRole} workspace`,
                role: selectedRole,
            })
            navigate('/', { replace: true })
        } catch (requestError) {
            setError(requestError.message || 'We could not complete registration. Please try again.')
        } finally {
            setIsSubmitting(false)
        }
    }

    return (
        <AuthShell mode="register">
            <header className="auth-heading">
                <span className="auth-eyebrow">
                    {isSuperAdminSignup ? 'Platform bootstrap' : 'Create your organization'}
                </span>
                <h1 id="register-title">
                    {isSuperAdminSignup ? 'Bootstrap Platform Super Admin' : 'Make room for great work'}
                </h1>
                <p>
                    {isSuperAdminSignup
                        ? 'Provision the global Platform Super Admin account using the configured bootstrap secret.'
                        : 'Set up your organization account and choose your workspace role.'}
                </p>
            </header>

            <div
                role="tablist"
                aria-label="Registration mode"
                style={{
                    display: 'grid',
                    gridTemplateColumns: '1fr 1fr',
                    gap: 6,
                    padding: 4,
                    borderRadius: 10,
                    background: '#f4f4f5',
                    marginBottom: 18,
                }}
            >
                <button
                    type="button"
                    role="tab"
                    aria-selected={!isSuperAdminSignup}
                    onClick={() => { setIsSuperAdminSignup(false); setError('') }}
                    style={{
                        height: 34,
                        borderRadius: 8,
                        fontSize: 13,
                        fontWeight: 600,
                        background: !isSuperAdminSignup ? '#fff' : 'transparent',
                        color: !isSuperAdminSignup ? '#18181b' : '#71717a',
                        boxShadow: !isSuperAdminSignup ? '0 1px 3px rgba(0,0,0,0.08)' : 'none',
                    }}
                >
                    Organization Workspace
                </button>
                <button
                    type="button"
                    role="tab"
                    aria-selected={isSuperAdminSignup}
                    onClick={() => { setIsSuperAdminSignup(true); setError('') }}
                    style={{
                        height: 34,
                        borderRadius: 8,
                        fontSize: 13,
                        fontWeight: 600,
                        background: isSuperAdminSignup ? '#fff' : 'transparent',
                        color: isSuperAdminSignup ? '#18181b' : '#71717a',
                        boxShadow: isSuperAdminSignup ? '0 1px 3px rgba(0,0,0,0.08)' : 'none',
                    }}
                >
                    Platform Super Admin
                </button>
            </div>

            <form className="auth-form" onSubmit={submit} aria-labelledby="register-title">
                <label className="auth-field" htmlFor="register-name">
                    Full name
                    <input
                        id="register-name"
                        className="auth-control"
                        name="name"
                        type="text"
                        value={name}
                        onChange={(event) => setName(event.target.value)}
                        autoComplete="name"
                        placeholder="Your name"
                        minLength={2}
                        required
                    />
                </label>

                <div className="auth-field">
                    <div className="auth-field-heading">
                        <label htmlFor="register-email">Work email</label>
                        {isEmailVerified && <span className="auth-verified-pill">Verified</span>}
                    </div>
                    <div className="auth-input-action">
                        <input
                            id="register-email"
                            className="auth-control"
                            name="email"
                            type="email"
                            value={email}
                            onChange={(event) => handleEmailChange(event.target.value)}
                            autoComplete="email"
                            placeholder={isSuperAdminSignup ? 'platformadmin@workflowx.com' : 'you@company.com'}
                            required
                        />
                        <button
                            type="button"
                            className="auth-inline-button"
                            onClick={handleSendOtp}
                            disabled={isSendingOtp || otpCooldown > 0 || !email.trim()}
                        >
                            {isSendingOtp
                                ? 'Sending...'
                                : otpCooldown > 0
                                    ? `${otpCooldown}s`
                                    : otpSent
                                        ? 'Resend'
                                        : 'Verify email'}
                        </button>
                    </div>
                </div>

                {otpSent && !isEmailVerified && (
                    <div className="auth-otp-box">
                        <div className="auth-field-heading">
                            <label htmlFor="register-otp">6-digit verification code</label>
                            <span className="auth-otp-hint">Sent to {email}</span>
                        </div>
                        <div className="auth-input-action">
                            <input
                                id="register-otp"
                                className="auth-control auth-otp-input"
                                type="text"
                                inputMode="numeric"
                                maxLength={6}
                                value={otpCode}
                                onChange={handleOtpInput}
                                placeholder="000000"
                            />
                            <button
                                type="button"
                                className="auth-inline-button"
                                onClick={() => handleVerifyOtp()}
                                disabled={isVerifyingOtp || otpCode.length !== 6}
                            >
                                {isVerifyingOtp ? 'Checking...' : 'Confirm'}
                            </button>
                        </div>
                    </div>
                )}

                {otpError && (
                    <div className="auth-alert" role="alert">
                        {otpError}{' '}
                        {accountAlreadyExists && <Link to="/login">Sign in instead</Link>}
                    </div>
                )}

                <div className="auth-field">
                    <div className="auth-field-heading">
                        <label htmlFor="register-password">Password</label>
                        <button
                            className="auth-text-button"
                            type="button"
                            onClick={() => setShowPassword((visible) => !visible)}
                            aria-label={`${showPassword ? 'Hide' : 'Show'} password`}
                            aria-pressed={showPassword}
                        >
                            {showPassword ? 'Hide' : 'Show'}
                        </button>
                    </div>
                    <input
                        id="register-password"
                        className="auth-control"
                        name="password"
                        type={showPassword ? 'text' : 'password'}
                        value={password}
                        onChange={(event) => setPassword(event.target.value)}
                        autoComplete="new-password"
                        placeholder="At least 8 characters"
                        minLength={8}
                        required
                    />
                </div>

                {!isSuperAdminSignup ? (
                    <>
                        <label className="auth-field" htmlFor="register-workspace">
                            Organization name
                            <input
                                id="register-workspace"
                                className="auth-control"
                                type="text"
                                value={workspaceName}
                                onChange={(event) => setWorkspaceName(event.target.value)}
                                placeholder="e.g. Acme Engineering"
                            />
                        </label>

                        <div className="auth-field">
                            <span style={{ fontSize: 13, fontWeight: 600, color: '#27272a' }}>Organization role</span>
                            <div className="register-role-grid" role="radiogroup" aria-label="Organization role">
                                {WORKSPACE_ROLES.map((roleOption) => {
                                    const active = selectedRole === roleOption.key
                                    return (
                                        <button
                                            key={roleOption.key}
                                            type="button"
                                            role="radio"
                                            aria-checked={active}
                                            className={`register-role-card ${active ? 'is-selected' : ''}`}
                                            onClick={() => setSelectedRole(roleOption.key)}
                                        >
                                            <span className={`register-role-badge role-${roleOption.key}`}>
                                                {roleOption.mark}
                                            </span>
                                            <span className="register-role-copy">
                                                <strong className="register-role-title">{roleOption.title}</strong>
                                                <small className="register-role-desc">{roleOption.description}</small>
                                            </span>
                                            <span className="register-role-check" aria-hidden="true">
                                                {active ? '✓' : ''}
                                            </span>
                                        </button>
                                    )
                                })}
                            </div>
                        </div>
                    </>
                ) : (
                    <div className="auth-admin-fields">
                        <div className="auth-field">
                            <div className="auth-field-heading">
                                <label htmlFor="register-admin-key">Platform Bootstrap Secret</label>
                                <button
                                    className="auth-text-button"
                                    type="button"
                                    onClick={() => setShowAdminKey((visible) => !visible)}
                                >
                                    {showAdminKey ? 'Hide' : 'Show'}
                                </button>
                            </div>
                            <input
                                id="register-admin-key"
                                className="auth-control"
                                type={showAdminKey ? 'text' : 'password'}
                                value={adminKey}
                                onChange={(event) => setAdminKey(event.target.value)}
                                placeholder="Enter SUPER_ADMIN_BOOTSTRAP_SECRET"
                                required
                            />
                        </div>
                        <p className="auth-admin-note">
                            Restricted to the configured <code>SUPER_ADMIN_EMAIL</code> for initial Platform Super Admin bootstrap.
                        </p>
                    </div>
                )}

                {error && <div className="auth-alert" role="alert">{error}</div>}

                <button className="auth-submit" type="submit" disabled={isSubmitting || !isEmailVerified}>
                    {isSubmitting
                        ? 'Creating account...'
                        : isSuperAdminSignup
                            ? 'Bootstrap Platform Super Admin'
                            : 'Create workspace account'}
                    {!isSubmitting && <span aria-hidden="true">→</span>}
                </button>
            </form>

            <p className="auth-switch">
                Already have an account? <Link to="/login">Sign in</Link>
            </p>
        </AuthShell>
    )
}

export default RegisterPage
