import { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import {
    acceptOrgAdminInvite,
    register,
    sendOtp,
    verifyOrgAdminInvite,
    verifyOtp,
} from '../services/authService.js'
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

const ORG_ADMIN_CAPABILITIES = [
    'User & Role Governance',
    'Teams & Projects',
    'Security & Audit Logs',
    'Workspace Settings',
]

function toOrgSlug(value) {
    return String(value || '')
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '') || 'your-organization'
}

function getPasswordStrength(password) {
    if (!password) return { level: 0, label: '' }
    let score = 0
    if (password.length >= 8) score += 1
    if (/[A-Z]/.test(password) && /[a-z]/.test(password)) score += 1
    if (/\d/.test(password) && /[^A-Za-z0-9]/.test(password)) score += 1
    if (score <= 1) return { level: 1, label: 'Weak' }
    if (score === 2) return { level: 2, label: 'Fair' }
    return { level: 3, label: 'Strong' }
}

function RegisterPage() {
    const [searchParams] = useSearchParams()
    const initialInvite = searchParams.get('invite') || ''

    const [mode, setMode] = useState(initialInvite ? 'invite' : 'workspace')
    const [name, setName] = useState('')
    const [email, setEmail] = useState('')
    const [password, setPassword] = useState('')
    const [confirmPassword, setConfirmPassword] = useState('')
    const [workspaceName, setWorkspaceName] = useState('')
    const [selectedRole, setSelectedRole] = useState('ADMIN')
    const [adminKey, setAdminKey] = useState('')
    const [showPassword, setShowPassword] = useState(false)
    const [showConfirmPassword, setShowConfirmPassword] = useState(false)
    const [showAdminKey, setShowAdminKey] = useState(false)
    const [isSubmitting, setIsSubmitting] = useState(false)
    const [error, setError] = useState('')
    const [successMessage, setSuccessMessage] = useState('')

    // Invitation state for Organization Admin
    const [inviteToken, setInviteToken] = useState(initialInvite)
    const [inviteDetails, setInviteDetails] = useState(null)
    const [isValidatingInvite, setIsValidatingInvite] = useState(false)
    const [inviteError, setInviteError] = useState('')

    // OTP state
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

    const isSuperAdminSignup = mode === 'platform'
    const isInviteSignup = mode === 'invite'
    const passwordStrength = useMemo(() => getPasswordStrength(password), [password])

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

    useEffect(() => {
        const token = inviteToken.trim()
        if (!isInviteSignup || !token) {
            return undefined
        }

        let cancelled = false
        async function validateToken() {
            setIsValidatingInvite(true)
            setInviteError('')
            try {
                const details = await verifyOrgAdminInvite(token)
                if (cancelled) return
                setInviteDetails(details)
                if (details?.email) setEmail(details.email)
                if (details?.name) setName((prev) => prev || details.name)
            } catch (requestError) {
                if (cancelled) return
                setInviteDetails(null)
                setInviteError(requestError.message || 'Invalid or expired Organization Admin invitation.')
            } finally {
                if (!cancelled) setIsValidatingInvite(false)
            }
        }

        void validateToken()
        return () => {
            cancelled = true
        }
    }, [isInviteSignup, inviteToken])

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
        if (isSubmitting) return
        setError('')
        setSuccessMessage('')

        if (name.trim().length < 2) {
            setError('Full name must be at least 2 characters.')
            return
        }
        if (password.length < 8) {
            setError('Password must be at least 8 characters.')
            return
        }
        if (password !== confirmPassword) {
            setError('Passwords do not match.')
            return
        }

        if (isInviteSignup) {
            if (!inviteToken.trim() || !inviteDetails) {
                setError(inviteError || 'Enter a valid Organization Admin invitation token.')
                return
            }
            setIsSubmitting(true)
            try {
                await acceptOrgAdminInvite({
                    inviteToken: inviteToken.trim(),
                    name: name.trim(),
                    password,
                    confirmPassword,
                })
                setSuccessMessage('Organization Admin account activated. Redirecting...')
                navigate('/org/dashboard', { replace: true })
            } catch (requestError) {
                setError(requestError.message || 'Unable to accept Organization Admin invitation.')
            } finally {
                setIsSubmitting(false)
            }
            return
        }

        const trimmedEmail = email.trim()
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
            setError('Please enter a valid email address.')
            return
        }

        if (!isEmailVerified) {
            setError('Verify your email address before creating an account.')
            return
        }

        const accountRole = isSuperAdminSignup ? 'ADMIN' : selectedRole
        setIsSubmitting(true)

        try {
            await register({
                name: name.trim(),
                email: trimmedEmail,
                password,
                role: isSuperAdminSignup ? 'ADMIN' : 'USER',
                adminKey: isSuperAdminSignup ? adminKey.trim() : undefined,
                otp: otpCode,
                verificationToken,
                requireOtpVerification: true,
            })

            if (isSuperAdminSignup) {
                setSuccessMessage('Platform Super Admin account created. Redirecting...')
                navigate('/platform/dashboard', { replace: true })
                return
            }

            const organizationName = workspaceName.trim() || `${name.trim()}'s Organization`
            await createOrganization({
                name: organizationName,
                description: `${accountRole} workspace`,
                role: selectedRole,
            })
            setSuccessMessage('Workspace account created. Redirecting...')
            navigate(selectedRole === 'ADMIN' ? '/org/dashboard' : '/', { replace: true })
        } catch (requestError) {
            setError(requestError.message || 'We could not complete registration. Please try again.')
        } finally {
            setIsSubmitting(false)
        }
    }

    const headingMeta = isSuperAdminSignup
        ? {
            eyebrow: 'Platform bootstrap',
            title: 'Bootstrap Platform Super Admin',
            subtitle: 'Provision the global Platform Super Admin account using the configured bootstrap secret.',
        }
        : isInviteSignup
            ? {
                eyebrow: 'Organization Admin onboarding',
                title: 'Activate your Organization Admin account',
                subtitle: 'Complete your signed invitation to govern your organization workspace.',
            }
            : {
                eyebrow: selectedRole === 'ADMIN' ? 'Organization governance' : 'Create your workspace',
                title: selectedRole === 'ADMIN' ? 'Create your Organization' : 'Make room for great work',
                subtitle: selectedRole === 'ADMIN'
                    ? 'Set up your organization, verify your email, and step into the Organization Admin console.'
                    : 'Set up your organization account and choose your workspace role.',
            }

    const canSubmit = isInviteSignup
        ? Boolean(inviteDetails && !isValidatingInvite && !isSubmitting)
        : Boolean(isEmailVerified && !isSubmitting)

    return (
        <AuthShell mode="register">
            <header className="auth-heading">
                <span className="auth-eyebrow">{headingMeta.eyebrow}</span>
                <h1 id="register-title">{headingMeta.title}</h1>
                <p>{headingMeta.subtitle}</p>
            </header>

            <div className="register-mode-tabs" role="tablist" aria-label="Registration mode">
                <button
                    type="button"
                    role="tab"
                    aria-selected={mode === 'workspace'}
                    className={`register-mode-tab ${mode === 'workspace' ? 'is-active' : ''}`}
                    onClick={() => { setMode('workspace'); setError('') }}
                >
                    Create Organization
                </button>
                <button
                    type="button"
                    role="tab"
                    aria-selected={mode === 'invite'}
                    className={`register-mode-tab ${mode === 'invite' ? 'is-active' : ''}`}
                    onClick={() => { setMode('invite'); setError('') }}
                >
                    Org Admin Invite
                </button>
                <button
                    type="button"
                    role="tab"
                    aria-selected={mode === 'platform'}
                    className={`register-mode-tab ${mode === 'platform' ? 'is-active' : ''}`}
                    onClick={() => { setMode('platform'); setError('') }}
                >
                    Super Admin
                </button>
            </div>

            <form className="auth-form" onSubmit={submit} aria-labelledby="register-title">
                {isInviteSignup && (
                    <>
                        <label className="auth-field" htmlFor="register-invite-token">
                            Invitation token
                            <input
                                id="register-invite-token"
                                className="auth-control"
                                type="text"
                                value={inviteToken}
                                onChange={(event) => {
                                    setInviteToken(event.target.value)
                                    setInviteDetails(null)
                                    setInviteError('')
                                }}
                                placeholder="Paste your Organization Admin invitation token"
                                required
                            />
                        </label>

                        {isValidatingInvite && (
                            <div className="register-invite-banner">
                                <p className="register-invite-meta">Verifying your Organization Admin invitation...</p>
                            </div>
                        )}

                        {inviteDetails && (
                            <div className="register-invite-banner">
                                <div className="register-invite-banner-top">
                                    <span className="register-invite-pill">Organization Admin Invite</span>
                                    <span className="register-invite-expiry">
                                        Valid until {new Date(inviteDetails.expiresAt).toLocaleString()}
                                    </span>
                                </div>
                                <p className="register-invite-org">{inviteDetails.organizationName}</p>
                                <p className="register-invite-meta">
                                    Invited email: <strong>{inviteDetails.email}</strong>
                                </p>
                            </div>
                        )}

                        {inviteError && (
                            <div className="auth-alert" role="alert">{inviteError}</div>
                        )}
                    </>
                )}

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

                {isInviteSignup ? (
                    <label className="auth-field" htmlFor="register-invite-email">
                        Invited work email
                        <input
                            id="register-invite-email"
                            className="auth-control"
                            type="email"
                            value={inviteDetails?.email || email}
                            readOnly
                            disabled
                            placeholder="Verified by invitation token"
                        />
                    </label>
                ) : (
                    <>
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
                                    placeholder={isSuperAdminSignup ? 'workflowxadmin@gmail.com' : 'you@company.com'}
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
                    </>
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
                    {password && (
                        <div className="register-password-meter" aria-live="polite">
                            <div className="register-password-bars">
                                {[1, 2, 3].map((step) => (
                                    <span
                                        key={step}
                                        className={`register-password-bar ${passwordStrength.level >= step ? `level-${passwordStrength.level}` : ''}`}
                                    />
                                ))}
                            </div>
                            <span className="register-password-label">{passwordStrength.label}</span>
                        </div>
                    )}
                </div>

                <div className="auth-field">
                    <div className="auth-field-heading">
                        <label htmlFor="register-confirm-password">Confirm password</label>
                        <button
                            className="auth-text-button"
                            type="button"
                            onClick={() => setShowConfirmPassword((visible) => !visible)}
                            aria-label={`${showConfirmPassword ? 'Hide' : 'Show'} confirm password`}
                            aria-pressed={showConfirmPassword}
                        >
                            {showConfirmPassword ? 'Hide' : 'Show'}
                        </button>
                    </div>
                    <input
                        id="register-confirm-password"
                        className="auth-control"
                        name="confirmPassword"
                        type={showConfirmPassword ? 'text' : 'password'}
                        value={confirmPassword}
                        onChange={(event) => setConfirmPassword(event.target.value)}
                        autoComplete="new-password"
                        placeholder="Re-enter your password"
                        minLength={8}
                        aria-invalid={Boolean(confirmPassword && password !== confirmPassword)}
                        required
                    />
                </div>

                {mode === 'workspace' && (
                    <>
                        <div className={`register-org-panel ${selectedRole === 'ADMIN' ? 'is-admin' : ''}`}>
                            <label className="auth-field" htmlFor="register-workspace">
                                Organization name
                                <input
                                    id="register-workspace"
                                    className="auth-control"
                                    type="text"
                                    value={workspaceName}
                                    onChange={(event) => setWorkspaceName(event.target.value)}
                                    placeholder="e.g. Acme Engineering"
                                    required={selectedRole === 'ADMIN'}
                                />
                            </label>
                            <div className="register-org-slug-preview">
                                <span>Workspace identifier</span>
                                <code>workflowx.app/org/{toOrgSlug(workspaceName || name)}</code>
                            </div>
                            {selectedRole === 'ADMIN' && (
                                <div className="register-admin-capabilities">
                                    {ORG_ADMIN_CAPABILITIES.map((cap) => (
                                        <span key={cap} className="register-cap-chip">{cap}</span>
                                    ))}
                                </div>
                            )}
                        </div>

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
                )}

                {isSuperAdminSignup && (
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
                {successMessage && <div className="service-success" role="status">{successMessage}</div>}

                <button className="auth-submit" type="submit" disabled={!canSubmit}>
                    {isSubmitting
                        ? 'Creating account...'
                        : isSuperAdminSignup
                            ? 'Bootstrap Platform Super Admin'
                            : isInviteSignup
                                ? 'Activate Organization Admin'
                                : selectedRole === 'ADMIN'
                                    ? 'Create Organization & Admin Account'
                                    : 'Create workspace account'}
                    {!isSubmitting && <span aria-hidden="true">→</span>}
                </button>
            </form>

            <p className="auth-switch">
                Already have an account? <Link to={isInviteSignup ? '/org/login' : '/login'}>Sign in</Link>
                {' · '}
                <Link to="/org/request-access">Request Org Admin Access</Link>
            </p>
        </AuthShell>
    )
}

export default RegisterPage
