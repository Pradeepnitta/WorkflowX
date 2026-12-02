import { useEffect, useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { login, platformLogin } from '../services/authService.js'
import { getOrganizations } from '../services/organizationService.js'
import AuthShell from '../components/AuthShell.jsx'
import '../App.css'

const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

function LoginPage({ initialMode = 'workspace' }) {
    const location = useLocation()
    const activated = Boolean(location.state?.activated)
    const invitedEmail = location.state?.invitedEmail || ''
    const invitedOrgName = location.state?.organizationName || ''

    const [email, setEmail] = useState(invitedEmail)
    const [password, setPassword] = useState('')
    const [isSuperAdminLogin, setIsSuperAdminLogin] = useState(initialMode === 'platform')
    const [showPassword, setShowPassword] = useState(false)
    const [isSubmitting, setIsSubmitting] = useState(false)
    const [error, setError] = useState('')
    const navigate = useNavigate()
    const destination = location.state?.from?.pathname || '/'

    useEffect(() => {
        try {
            localStorage.removeItem('workflowx_saved_credentials')
        } catch {
            // Browser storage may be unavailable.
        }
    }, [])

    async function submit(event) {
        event.preventDefault()
        if (isSubmitting) return
        setError('')

        const trimmedEmail = email.trim()
        if (!emailPattern.test(trimmedEmail)) {
            setError('Please enter a valid email address.')
            return
        }
        if (!password) {
            setError('Please enter your password.')
            return
        }

        setIsSubmitting(true)

        try {
            const payload = {
                email: trimmedEmail,
                password,
            }
            const session = isSuperAdminLogin
                ? await platformLogin(payload)
                : await login(payload)
            const user = session?.user
            if (isSuperAdminLogin || user?.systemRole === 'ADMIN') {
                const target = destination.startsWith('/platform') || destination === '/overview' || destination === '/system-admin'
                    ? destination
                    : '/overview'
                navigate(target, { replace: true })
                return
            }

            if (destination === '/' || destination === '/login' || destination === '/org/login') {
                const orgs = await getOrganizations().catch(() => [])
                const rolePriority = { ADMIN: 4, MANAGER: 3, MEMBER: 2, VIEWER: 1 }
                const sortedOrgs = Array.isArray(orgs)
                    ? [...orgs].sort((a, b) => (rolePriority[b.role] || 0) - (rolePriority[a.role] || 0))
                    : []
                const primaryOrg = sortedOrgs[0] || null
                const role = String(primaryOrg?.role || '').toUpperCase()
                if (role === 'ADMIN') {
                    navigate('/org/dashboard', { replace: true })
                    return
                }
                if (role === 'MANAGER') {
                    navigate('/manager', { replace: true })
                    return
                }
                if (role === 'MEMBER') {
                    navigate('/developer', { replace: true })
                    return
                }
            }
            navigate(destination, { replace: true })
        } catch (requestError) {
            setError(requestError.message || 'Unable to sign in. Please try again.')
        } finally {
            setIsSubmitting(false)
        }
    }

    return (
        <AuthShell mode="login">
            <header className="auth-heading">
                <span className="auth-eyebrow">
                    {isSuperAdminLogin ? 'Platform governance' : 'Organization workspace'}
                </span>
                <h1 id="login-title">
                    {isSuperAdminLogin ? 'Platform Super Admin' : 'Welcome back'}
                </h1>
                <p>
                    {isSuperAdminLogin
                        ? 'Sign in with your Platform Super Admin email and password.'
                        : 'Sign in as an Organization Admin, Manager, Developer, or Viewer.'}
                </p>
            </header>

            <div
                role="tablist"
                aria-label="Sign-in mode"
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
                    aria-selected={!isSuperAdminLogin}
                    onClick={() => { setIsSuperAdminLogin(false); setError('') }}
                    style={{
                        height: 34,
                        borderRadius: 8,
                        fontSize: 13,
                        fontWeight: 600,
                        background: !isSuperAdminLogin ? '#fff' : 'transparent',
                        color: !isSuperAdminLogin ? '#18181b' : '#71717a',
                        boxShadow: !isSuperAdminLogin ? '0 1px 3px rgba(0,0,0,0.08)' : 'none',
                    }}
                >
                    Workspace Member
                </button>
                <button
                    type="button"
                    role="tab"
                    aria-selected={isSuperAdminLogin}
                    onClick={() => { setIsSuperAdminLogin(true); setError('') }}
                    style={{
                        height: 34,
                        borderRadius: 8,
                        fontSize: 13,
                        fontWeight: 600,
                        background: isSuperAdminLogin ? '#fff' : 'transparent',
                        color: isSuperAdminLogin ? '#18181b' : '#71717a',
                        boxShadow: isSuperAdminLogin ? '0 1px 3px rgba(0,0,0,0.08)' : 'none',
                    }}
                >
                    Platform Super Admin
                </button>
            </div>

            <form className="auth-form" onSubmit={submit} aria-labelledby="login-title">
                {activated && (
                    <div className="service-success" role="status">
                        Account activated{invitedOrgName ? ` for ${invitedOrgName}` : ''}. Sign in with your new password.
                    </div>
                )}
                <label className="auth-field" htmlFor="login-email">
                    Email address
                    <input
                        id="login-email"
                        className="auth-control"
                        name="username"
                        type="email"
                        value={email}
                        onChange={(event) => setEmail(event.target.value)}
                        autoComplete="username"
                        placeholder={isSuperAdminLogin ? 'platformadmin@workflowx.com' : 'you@company.com'}
                        required
                    />
                </label>

                <div className="auth-field">
                    <div className="auth-field-heading">
                        <label htmlFor="login-password">Password</label>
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
                        id="login-password"
                        className="auth-control"
                        name="password"
                        type={showPassword ? 'text' : 'password'}
                        value={password}
                        onChange={(event) => setPassword(event.target.value)}
                        autoComplete="current-password"
                        placeholder="Enter your password"
                        required
                    />
                </div>

                {isSuperAdminLogin && (
                    <p className="auth-admin-note">
                        Organization Admins, Managers, and Developers should sign in under Workspace Member.
                    </p>
                )}

                {error && <div className="auth-alert" role="alert">{error}</div>}

                <button className="auth-submit" type="submit" disabled={isSubmitting}>
                    {isSubmitting ? 'Signing in...' : isSuperAdminLogin ? 'Sign in to Platform Console' : 'Sign in'}
                    {!isSubmitting && <span aria-hidden="true">→</span>}
                </button>
            </form>

            <p className="auth-switch">
                New to WorkflowX? <Link to="/register">Create an account</Link>
            </p>
        </AuthShell>
    )
}

export default LoginPage
