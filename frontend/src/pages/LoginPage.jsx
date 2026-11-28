import { useEffect, useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { login } from '../services/authService.js'
import AuthShell from '../components/AuthShell.jsx'
import '../App.css'

function LoginPage() {
    const [email, setEmail] = useState('')
    const [password, setPassword] = useState('')
    const [adminKey, setAdminKey] = useState('')
    const [isSuperAdminLogin, setIsSuperAdminLogin] = useState(false)
    const [showPassword, setShowPassword] = useState(false)
    const [showAdminKey, setShowAdminKey] = useState(false)
    const [isSubmitting, setIsSubmitting] = useState(false)
    const [error, setError] = useState('')
    const navigate = useNavigate()
    const location = useLocation()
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
        setError('')
        setIsSubmitting(true)

        try {
            const session = await login({
                email: email.trim(),
                password,
                isAdminLogin: isSuperAdminLogin,
                adminKey: isSuperAdminLogin ? adminKey.trim() : undefined,
            })
            const user = session?.user
            if (isSuperAdminLogin || user?.systemRole === 'ADMIN') {
                navigate('/system-admin', { replace: true })
            } else {
                navigate(destination, { replace: true })
            }
        } catch (requestError) {
            const message = requestError.message || 'Unable to sign in. Please try again.'
            if (message.toLowerCase().includes('admin secret key')) {
                setIsSuperAdminLogin(true)
            }
            setError(message)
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
                        ? 'Sign in with your platform credentials and bootstrap secret.'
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
                    <div className="auth-admin-fields" id="system-admin-login-fields">
                        <div className="auth-field">
                            <div className="auth-field-heading">
                                <label htmlFor="login-admin-key">Platform Bootstrap Secret</label>
                                <button
                                    className="auth-text-button"
                                    type="button"
                                    onClick={() => setShowAdminKey((visible) => !visible)}
                                    aria-label={`${showAdminKey ? 'Hide' : 'Show'} Platform Bootstrap Secret`}
                                    aria-pressed={showAdminKey}
                                >
                                    {showAdminKey ? 'Hide' : 'Show'}
                                </button>
                            </div>
                            <input
                                id="login-admin-key"
                                className="auth-control"
                                name="system_admin_key"
                                type={showAdminKey ? 'text' : 'password'}
                                value={adminKey}
                                onChange={(event) => setAdminKey(event.target.value)}
                                autoComplete="off"
                                placeholder="Enter Platform Bootstrap Secret"
                                required
                            />
                        </div>
                        <p className="auth-admin-note">
                            Organization Admins, Managers, and Developers should sign in under Workspace Member.
                        </p>
                    </div>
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
