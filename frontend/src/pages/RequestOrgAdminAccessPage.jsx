import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import {
    getOrganizationAdminRequestStatus,
    requestOrganizationAdminAccess,
    sendOtp,
    verifyOtp,
} from '../services/authService.js'
import AuthShell from '../components/AuthShell.jsx'
import '../App.css'
import './RegisterPage.css'

export default function RequestOrgAdminAccessPage() {
    const [tab, setTab] = useState('submit')

    const [applicantName, setApplicantName] = useState('')
    const [email, setEmail] = useState('')
    const [organizationName, setOrganizationName] = useState('')
    const [organizationIdentifier, setOrganizationIdentifier] = useState('')
    const [organizationDetails, setOrganizationDetails] = useState('')
    const [reason, setReason] = useState('')

    const [otpSent, setOtpSent] = useState(false)
    const [otpCode, setOtpCode] = useState('')
    const [otpCooldown, setOtpCooldown] = useState(0)
    const [isSendingOtp, setIsSendingOtp] = useState(false)
    const [isVerifyingOtp, setIsVerifyingOtp] = useState(false)
    const [isEmailVerified, setIsEmailVerified] = useState(false)
    const [verificationToken, setVerificationToken] = useState('')
    const [otpError, setOtpError] = useState('')

    const [submitting, setSubmitting] = useState(false)
    const [submitError, setSubmitError] = useState('')
    const [submittedRequest, setSubmittedRequest] = useState(null)

    // Status lookup
    const [statusEmail, setStatusEmail] = useState('')
    const [checkingStatus, setCheckingStatus] = useState(false)
    const [statusError, setStatusError] = useState('')
    const [statusRecord, setStatusRecord] = useState(null)

    useEffect(() => {
        if (otpCooldown <= 0) return undefined
        const timer = window.setTimeout(() => setOtpCooldown((prev) => prev - 1), 1000)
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
    }

    async function handleSendOtp() {
        const trimmed = email.trim()
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) {
            setOtpError('Enter a valid email address before requesting a verification code.')
            return
        }
        setOtpError('')
        setIsSendingOtp(true)
        try {
            await sendOtp({ email: trimmed, type: 'signup' })
            setOtpSent(true)
            setOtpCode('')
            setOtpCooldown(60)
        } catch (err) {
            setOtpError(err?.message || 'Unable to send verification code.')
        } finally {
            setIsSendingOtp(false)
        }
    }

    async function handleVerifyOtp(codeOverride = otpCode) {
        const code = codeOverride.trim()
        if (!/^\d{6}$/.test(code)) {
            setOtpError('Enter the 6-digit verification code sent to your email.')
            return
        }
        setOtpError('')
        setIsVerifyingOtp(true)
        try {
            const result = await verifyOtp({ email: email.trim(), otp: code })
            setIsEmailVerified(true)
            setVerificationToken(result?.verificationToken || 'verified')
        } catch (err) {
            setOtpError(err?.message || 'Invalid or expired verification code.')
        } finally {
            setIsVerifyingOtp(false)
        }
    }

    async function handleSubmit(event) {
        event.preventDefault()
        setSubmitError('')

        if (!isEmailVerified) {
            setSubmitError('Please verify your email address before submitting your request.')
            return
        }
        if (reason.trim().length < 10) {
            setSubmitError('Please explain why you need Organization Admin access (at least 10 characters).')
            return
        }

        setSubmitting(true)
        try {
            const created = await requestOrganizationAdminAccess({
                applicantName: applicantName.trim(),
                email: email.trim(),
                organizationName: organizationName.trim(),
                organizationIdentifier: organizationIdentifier.trim() || undefined,
                organizationDetails: organizationDetails.trim() || undefined,
                reason: reason.trim(),
                otp: otpCode,
                verificationToken,
            })
            setSubmittedRequest(created)
            setStatusEmail(created.email)
            setStatusRecord(created)
        } catch (err) {
            setSubmitError(err?.message || 'Unable to submit Organization Admin access request.')
        } finally {
            setSubmitting(false)
        }
    }

    async function handleCheckStatus(event) {
        event.preventDefault()
        setStatusError('')
        setStatusRecord(null)
        setCheckingStatus(true)
        try {
            const data = await getOrganizationAdminRequestStatus({ email: statusEmail.trim() })
            setStatusRecord(data)
        } catch (err) {
            setStatusError(err?.message || 'No request found for that email address.')
        } finally {
            setCheckingStatus(false)
        }
    }

    return (
        <AuthShell mode="register">
            <header className="auth-heading">
                <span className="auth-eyebrow">Organization Governance</span>
                <h1 id="req-org-admin-title">Request Organization Admin Access</h1>
                <p>Submit an authorization request for Platform Super Admin review. No admin role is granted until approved.</p>
            </header>

            <div className="register-mode-tabs" style={{ gridTemplateColumns: '1fr 1fr' }} role="tablist">
                <button
                    type="button"
                    role="tab"
                    aria-selected={tab === 'submit'}
                    className={`register-mode-tab ${tab === 'submit' ? 'is-active' : ''}`}
                    onClick={() => setTab('submit')}
                >
                    Submit Request
                </button>
                <button
                    type="button"
                    role="tab"
                    aria-selected={tab === 'status'}
                    className={`register-mode-tab ${tab === 'status' ? 'is-active' : ''}`}
                    onClick={() => setTab('status')}
                >
                    Check Request Status
                </button>
            </div>

            {tab === 'submit' ? (
                submittedRequest ? (
                    <div className="auth-form">
                        <div className="register-invite-banner">
                            <div className="register-invite-banner-top">
                                <span className="register-invite-pill">Status: {submittedRequest.status}</span>
                                <span className="register-invite-expiry">Email Verified</span>
                            </div>
                            <p className="register-invite-org">{submittedRequest.organizationName}</p>
                            <p className="register-invite-meta">
                                Request ID: <code>{submittedRequest.id}</code>
                            </p>
                            <p className="register-invite-meta">
                                A Platform Super Admin will review your request. Once approved, you will receive an activation link at <strong>{submittedRequest.email}</strong>.
                            </p>
                        </div>
                        <button type="button" className="auth-submit" onClick={() => setTab('status')}>
                            View Request Status →
                        </button>
                    </div>
                ) : (
                    <form className="auth-form" onSubmit={handleSubmit} aria-labelledby="req-org-admin-title">
                        <label className="auth-field" htmlFor="req-name">
                            Full name
                            <input
                                id="req-name"
                                className="auth-control"
                                type="text"
                                value={applicantName}
                                onChange={(e) => setApplicantName(e.target.value)}
                                placeholder="Your full name"
                                minLength={2}
                                required
                            />
                        </label>

                        <div className="auth-field">
                            <div className="auth-field-heading">
                                <label htmlFor="req-email">Work email</label>
                                {isEmailVerified && <span className="auth-verified-pill">Verified</span>}
                            </div>
                            <div className="auth-input-action">
                                <input
                                    id="req-email"
                                    className="auth-control"
                                    type="email"
                                    value={email}
                                    onChange={(e) => handleEmailChange(e.target.value)}
                                    placeholder="you@company.com"
                                    required
                                />
                                <button
                                    type="button"
                                    className="auth-inline-button"
                                    onClick={handleSendOtp}
                                    disabled={isSendingOtp || otpCooldown > 0 || !email.trim()}
                                >
                                    {isSendingOtp ? 'Sending...' : otpCooldown > 0 ? `${otpCooldown}s` : otpSent ? 'Resend' : 'Verify email'}
                                </button>
                            </div>
                        </div>

                        {otpSent && !isEmailVerified && (
                            <div className="auth-otp-box">
                                <div className="auth-field-heading">
                                    <label htmlFor="req-otp">6-digit verification code</label>
                                    <span className="auth-otp-hint">Sent to {email}</span>
                                </div>
                                <div className="auth-input-action">
                                    <input
                                        id="req-otp"
                                        className="auth-control auth-otp-input"
                                        type="text"
                                        inputMode="numeric"
                                        maxLength={6}
                                        value={otpCode}
                                        onChange={(e) => {
                                            const code = e.target.value.replace(/\D/g, '').slice(0, 6)
                                            setOtpCode(code)
                                            setOtpError('')
                                            if (code.length === 6) void handleVerifyOtp(code)
                                        }}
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

                        {otpError && <div className="auth-alert" role="alert">{otpError}</div>}

                        <label className="auth-field" htmlFor="req-org-name">
                            Organization name
                            <input
                                id="req-org-name"
                                className="auth-control"
                                type="text"
                                value={organizationName}
                                onChange={(e) => setOrganizationName(e.target.value)}
                                placeholder="e.g. Acme Engineering"
                                minLength={2}
                                required
                            />
                        </label>

                        <label className="auth-field" htmlFor="req-org-slug">
                            Organization identifier (optional)
                            <input
                                id="req-org-slug"
                                className="auth-control"
                                type="text"
                                value={organizationIdentifier}
                                onChange={(e) => setOrganizationIdentifier(e.target.value)}
                                placeholder="e.g. acme-engineering"
                            />
                        </label>

                        <label className="auth-field" htmlFor="req-org-details">
                            Organization details
                            <input
                                id="req-org-details"
                                className="auth-control"
                                type="text"
                                value={organizationDetails}
                                onChange={(e) => setOrganizationDetails(e.target.value)}
                                placeholder="Industry, team size, or company domain"
                            />
                        </label>

                        <label className="auth-field" htmlFor="req-reason">
                            Reason for requesting Organization Admin access
                            <textarea
                                id="req-reason"
                                className="auth-control"
                                style={{ minHeight: 88, paddingTop: 10 }}
                                value={reason}
                                onChange={(e) => setReason(e.target.value)}
                                placeholder="Describe your role and why you need Organization Admin authorization..."
                                minLength={10}
                                required
                            />
                        </label>

                        {submitError && <div className="auth-alert" role="alert">{submitError}</div>}

                        <button className="auth-submit" type="submit" disabled={submitting || !isEmailVerified}>
                            {submitting ? 'Submitting request...' : 'Submit Access Request'}
                            {!submitting && <span aria-hidden="true">→</span>}
                        </button>
                    </form>
                )
            ) : (
                <div className="auth-form">
                    <form onSubmit={handleCheckStatus} className="auth-form">
                        <label className="auth-field" htmlFor="status-email">
                            Applicant email address
                            <div className="auth-input-action">
                                <input
                                    id="status-email"
                                    className="auth-control"
                                    type="email"
                                    value={statusEmail}
                                    onChange={(e) => setStatusEmail(e.target.value)}
                                    placeholder="you@company.com"
                                    required
                                />
                                <button type="submit" className="auth-inline-button" disabled={checkingStatus}>
                                    {checkingStatus ? 'Checking...' : 'Check'}
                                </button>
                            </div>
                        </label>
                    </form>

                    {statusError && <div className="auth-alert" role="alert">{statusError}</div>}

                    {statusRecord && (
                        <div className="register-invite-banner">
                            <div className="register-invite-banner-top">
                                <span className="register-invite-pill">Status: {statusRecord.status}</span>
                                <span className="register-invite-expiry">
                                    {statusRecord.emailVerified ? 'Email Verified' : 'Unverified'}
                                </span>
                            </div>
                            <p className="register-invite-org">{statusRecord.organizationName}</p>
                            <p className="register-invite-meta">
                                Applicant: <strong>{statusRecord.applicantName}</strong> ({statusRecord.email})
                            </p>
                            {statusRecord.rejectionReason && (
                                <p className="register-invite-meta" style={{ color: '#b91c1c' }}>
                                    <strong>Rejection Reason:</strong> {statusRecord.rejectionReason}
                                </p>
                            )}
                            {statusRecord.infoRequestNote && (
                                <p className="register-invite-meta">
                                    <strong>Admin Note:</strong> {statusRecord.infoRequestNote}
                                </p>
                            )}
                        </div>
                    )}
                </div>
            )}

            <p className="auth-switch">
                Already approved or invited? <Link to="/org/login">Sign in</Link>
            </p>
        </AuthShell>
    )
}
