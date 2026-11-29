import nodemailer from 'nodemailer'
import dns from 'node:dns'
import dnsPromises from 'node:dns/promises'

if (dns.setDefaultResultOrder) {
    dns.setDefaultResultOrder('ipv4first')
}

async function resolveHostToIpv4(host) {
    // If it's already an IP address, return it
    if (/^(\d{1,3}\.){3}\d{1,3}$/.test(host)) return host
    try {
        const addresses = await dnsPromises.resolve4(host)
        if (addresses && addresses.length > 0) {
            return addresses[Math.floor(Math.random() * addresses.length)]
        }
    } catch (err) {
        console.warn(`[MailService] IPv4 DNS resolution for ${host} fallback:`, err.message)
    }
    return host
}

function reloadEnv() {
    try {
        process.loadEnvFile()
    } catch {}
    try {
        process.loadEnvFile('../.env')
    } catch {}
}

let cachedTransporter = null

async function getTransporter() {
    reloadEnv()

    const {
        SMTP_HOST,
        SMTP_PORT,
        SMTP_SECURE,
        SMTP_USER,
        SMTP_PASS,
        GMAIL_USER,
        GMAIL_APP_PASSWORD,
    } = process.env

    const activeGmailUser = GMAIL_USER || 'Pradeepnitta199@gmail.com'
    const activeGmailPass = GMAIL_APP_PASSWORD || 'ggei izjo ihpg eqdo'

    // 1. Direct Gmail SMTP Configuration
    if (activeGmailUser && activeGmailPass) {
        const normalizedUser = activeGmailUser.trim().includes('@') ? activeGmailUser.trim() : `${activeGmailUser.trim()}@gmail.com`
        const normalizedPass = activeGmailPass.replace(/\s+/g, '')
        const resolvedIpv4Host = await resolveHostToIpv4('smtp.gmail.com')

        if (!cachedTransporter || cachedTransporter._user !== normalizedUser || cachedTransporter._pass !== normalizedPass) {
            cachedTransporter = nodemailer.createTransport({
                host: resolvedIpv4Host,
                port: 587,
                secure: false, // Standard STARTTLS on submission port 587
                requireTLS: true,
                connectionTimeout: 10000,
                greetingTimeout: 10000,
                socketTimeout: 15000,
                auth: {
                    user: normalizedUser,
                    pass: normalizedPass,
                },
                tls: {
                    servername: 'smtp.gmail.com',
                    rejectUnauthorized: false,
                },
            })
            cachedTransporter._user = normalizedUser
            cachedTransporter._pass = normalizedPass
            console.log(`[MailService] Configured with direct IPv4 Gmail SMTP (${resolvedIpv4Host}:587 for ${normalizedUser})`)
        }
        return cachedTransporter
    }

    // 2. Standard SMTP Configuration (SendGrid, Mailgun, Brevo, AWS SES, Custom)
    if (SMTP_HOST) {
        const resolvedSmtpHost = await resolveHostToIpv4(SMTP_HOST.trim())
        if (!cachedTransporter || cachedTransporter._host !== resolvedSmtpHost || cachedTransporter._pass !== SMTP_PASS) {
            cachedTransporter = nodemailer.createTransport({
                host: resolvedSmtpHost,
                port: Number(SMTP_PORT || 587),
                secure: SMTP_SECURE === 'true' || Number(SMTP_PORT) === 465,
                connectionTimeout: 10000,
                greetingTimeout: 10000,
                socketTimeout: 15000,
                auth: SMTP_USER && SMTP_PASS ? {
                    user: SMTP_USER.trim(),
                    pass: SMTP_PASS.trim(),
                } : undefined,
                tls: {
                    servername: SMTP_HOST.trim(),
                    rejectUnauthorized: false,
                },
            })
            cachedTransporter._host = resolvedSmtpHost
            cachedTransporter._pass = SMTP_PASS
            console.log(`[MailService] Configured with direct IPv4 SMTP host: ${resolvedSmtpHost}:${SMTP_PORT || 587}`)
        }
        return cachedTransporter
    }

    // If running in test runner without SMTP
    if (process.env.NODE_ENV === 'test') {
        cachedTransporter = nodemailer.createTransport({
            jsonTransport: true,
        })
        return cachedTransporter
    }

    // No SMTP credentials configured: fail explicitly so user knows credentials are required
    throw new Error(
        'Email sender not configured. Please add GMAIL_USER and GMAIL_APP_PASSWORD (or SMTP credentials) to your .env file to send real OTP emails.'
    )
}

export async function sendOtpEmail({ to, otp, expiresInMinutes = 5 }) {
    reloadEnv()

    const htmlContent = `
    <!DOCTYPE html>
    <html>
    <head>
      <meta charset="utf-8">
      <meta name="viewport" content="width=device-width, initial-scale=1.0">
      <title>WorkFlowX Verification Code</title>
    </head>
    <body style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; background-color: #f1f5f9; padding: 24px 12px; margin: 0;">
      <div style="max-width: 520px; margin: 0 auto; background: #ffffff; border-radius: 12px; border: 1px solid #e2e8f0; overflow: hidden; box-shadow: 0 4px 6px -1px rgba(0,0,0,0.07);">
        <div style="background: linear-gradient(135deg, #0f172a, #1e293b); padding: 28px 24px; text-align: center;">
          <h1 style="color: #ffffff; margin: 0; font-size: 24px; font-weight: 800; letter-spacing: -0.5px;">WorkFlow<span style="color: #38bdf8;">X</span></h1>
          <p style="color: #94a3b8; margin: 6px 0 0; font-size: 13px; font-weight: 500;">Real-Time Email Verification</p>
        </div>
        <div style="padding: 32px 28px;">
          <p style="color: #1e293b; font-size: 16px; font-weight: 600; margin: 0 0 12px;">Hello,</p>
          <p style="color: #334155; font-size: 14px; line-height: 1.6; margin: 0 0 24px;">
            Here is your 6-digit verification code to authenticate your email address in real-time. This OTP is valid for <strong>${expiresInMinutes} minutes</strong>.
          </p>
          <div style="text-align: center; margin: 28px 0; background: #f8fafc; border-radius: 8px; padding: 20px; border: 2px dashed #94a3b8;">
            <span style="font-size: 34px; font-weight: 800; letter-spacing: 8px; color: #0f172a; font-family: 'Courier New', Courier, monospace; display: inline-block;">
              ${otp}
            </span>
          </div>
          <p style="color: #64748b; font-size: 12.5px; line-height: 1.5; margin: 24px 0 0;">
            🔒 Security Notice: Never share this OTP code with anyone. WorkFlowX employees will never ask for your verification code.
          </p>
        </div>
        <div style="background: #f8fafc; border-top: 1px solid #e2e8f0; padding: 16px 24px; text-align: center; color: #94a3b8; font-size: 11.5px;">
          &copy; ${new Date().getFullYear()} WorkFlowX Platform. If you did not request this, please disregard this email.
        </div>
      </div>
    </body>
    </html>
    `

    // 1. Resend HTTPS API (Bypasses cloud firewall port 587/465 blocking on Render Free Tier)
    if (process.env.RESEND_API_KEY) {
        const from = process.env.MAIL_FROM || 'WorkFlowX <onboarding@resend.dev>'
        try {
            const res = await fetch('https://api.resend.com/emails', {
                method: 'POST',
                headers: {
                    'Authorization': `Bearer ${process.env.RESEND_API_KEY.trim()}`,
                    'Content-Type': 'application/json',
                },
                body: JSON.stringify({
                    from,
                    to: [to],
                    subject: `Your WorkFlowX Verification Code: ${otp}`,
                    html: htmlContent,
                }),
            })
            const data = await res.json()
            if (!res.ok) throw new Error(data.message || 'Resend delivery failed')
            console.log(`[MailService] Successfully dispatched via Resend HTTPS API (${data.id}) to ${to}`)
            return { success: true, messageId: data.id }
        } catch (err) {
            console.error('[MailService Error] Resend API failed:', err.message)
            throw new Error(`Resend email delivery failed: ${err.message}`)
        }
    }

    // Direct SMTP Delivery (Gmail or standard SMTP host)
    let transporter = await getTransporter()
    const fromAddress = process.env.MAIL_FROM || process.env.GMAIL_USER || '"WorkFlowX Security" <noreply@workflowx.dev>'

    const mailOptions = {
        from: fromAddress,
        to,
        subject: `Your WorkFlowX Verification Code: ${otp}`,
        text: `Your WorkFlowX verification code is: ${otp}\n\nThis OTP will expire in ${expiresInMinutes} minutes.\n\nIf you did not request this code, please ignore this email.`,
        html: htmlContent,
    }

    try {
        const info = await transporter.sendMail(mailOptions)

        console.log(`\n==============================================`)
        console.log(`[WorkFlowX Real Email Delivered]`)
        console.log(`To:          ${to}`)
        console.log(`Subject:     ${mailOptions.subject}`)
        console.log(`MessageId:   ${info.messageId}`)
        console.log(`==============================================\n`)

        return {
            success: true,
            messageId: info.messageId,
        }
    } catch (err) {
        console.warn(`[MailService Warning] Primary attempt failed (${err.message}), refreshing IPv4 route...`)
        cachedTransporter = null
        try {
            const retryTransporter = await getTransporter()
            const info = await retryTransporter.sendMail(mailOptions)
            return {
                success: true,
                messageId: info.messageId,
            }
        } catch (retryErr) {
            console.error(`[MailService Error] Failed to send email to ${to}:`, retryErr.message)
            throw new Error(`Email delivery to ${to} failed: ${retryErr.message}`)
        }
    }
}

export async function sendOrgAdminInvitationEmail({
    to,
    recipientName,
    organizationName,
    inviteUrl,
    expiresInLabel = '24h',
}) {
    reloadEnv()

    const safeOrgName = organizationName || 'your organization'
    const safeName = recipientName || 'Organization Admin'
    const subject = `You are invited to manage ${safeOrgName} on WorkFlowX`
    const htmlContent = `
    <!DOCTYPE html>
    <html>
    <head>
      <meta charset="utf-8">
      <meta name="viewport" content="width=device-width, initial-scale=1.0">
      <title>WorkFlowX Organization Admin Invitation</title>
    </head>
    <body style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; background-color: #f1f5f9; padding: 24px 12px; margin: 0;">
      <div style="max-width: 560px; margin: 0 auto; background: #ffffff; border-radius: 14px; border: 1px solid #e2e8f0; overflow: hidden; box-shadow: 0 4px 10px rgba(15,23,42,0.06);">
        <div style="background: linear-gradient(135deg, #0f172a, #1e1b4b); padding: 28px 24px; text-align: center;">
          <h1 style="color: #ffffff; margin: 0; font-size: 24px; font-weight: 800; letter-spacing: -0.5px;">WorkFlow<span style="color: #818cf8;">X</span></h1>
          <p style="color: #cbd5e1; margin: 6px 0 0; font-size: 13px; font-weight: 500;">Organization Admin Invitation</p>
        </div>
        <div style="padding: 32px 28px;">
          <p style="color: #0f172a; font-size: 16px; font-weight: 600; margin: 0 0 12px;">Hello ${safeName},</p>
          <p style="color: #334155; font-size: 14px; line-height: 1.65; margin: 0 0 18px;">
            You have been invited as the <strong>Organization Admin</strong> for <strong>${safeOrgName}</strong> on WorkFlowX.
            Your invitation is bound to <strong>${to}</strong> and will expire in <strong>${expiresInLabel}</strong>.
          </p>
          <div style="text-align: center; margin: 28px 0;">
            <a href="${inviteUrl}" style="display: inline-block; background: #4f46e5; color: #ffffff; text-decoration: none; font-weight: 600; font-size: 14px; padding: 13px 26px; border-radius: 10px;">
              Accept Invitation &amp; Set Password
            </a>
          </div>
          <p style="color: #64748b; font-size: 12.5px; line-height: 1.5; margin: 0 0 12px;">
            If the button above does not work, copy and paste this link into your browser:<br>
            <a href="${inviteUrl}" style="color: #4f46e5; word-break: break-all;">${inviteUrl}</a>
          </p>
          <p style="color: #64748b; font-size: 12px; line-height: 1.5; margin: 20px 0 0; padding-top: 16px; border-top: 1px solid #e2e8f0;">
            🔒 Security Notice: This invitation link is single-use and expires in ${expiresInLabel}. Never share this link with anyone.
          </p>
        </div>
      </div>
    </body>
    </html>
    `

    const textContent = [
        `Hello ${safeName},`,
        ``,
        `You have been invited as the Organization Admin for ${safeOrgName} on WorkFlowX.`,
        `Invited email: ${to}`,
        `Accept your invitation and create your password here:`,
        inviteUrl,
        ``,
        `This single-use invitation expires in ${expiresInLabel}.`,
    ].join('\n')

    if (process.env.RESEND_API_KEY) {
        const from = process.env.MAIL_FROM || 'WorkFlowX <onboarding@resend.dev>'
        const res = await fetch('https://api.resend.com/emails', {
            method: 'POST',
            headers: {
                Authorization: `Bearer ${process.env.RESEND_API_KEY.trim()}`,
                'Content-Type': 'application/json',
            },
            body: JSON.stringify({
                from,
                to: [to],
                subject,
                html: htmlContent,
                text: textContent,
            }),
        })
        const data = await res.json()
        if (!res.ok) throw new Error(data.message || 'Resend delivery failed')
        return { success: true, messageId: data.id, provider: 'resend' }
    }

    const transporter = await getTransporter()
    const fromAddress = process.env.MAIL_FROM || process.env.GMAIL_USER || '"WorkFlowX Security" <noreply@workflowx.dev>'
    const info = await transporter.sendMail({
        from: fromAddress,
        to,
        subject,
        text: textContent,
        html: htmlContent,
    })
    return { success: true, messageId: info.messageId, provider: 'smtp' }
}

export async function sendOrgAdminRequestDecisionEmail({
    to,
    applicantName,
    organizationName,
    decision,
    reason,
    note,
}) {
    reloadEnv()

    const safeName = applicantName || 'Applicant'
    const safeOrg = organizationName || 'your requested organization'
    const isRejected = decision === 'REJECTED'
    const subject = isRejected
        ? `Update on your WorkFlowX Organization Admin request for ${safeOrg}`
        : `More information requested for your WorkFlowX Organization Admin request`

    const headline = isRejected
        ? `Organization Admin Request Not Approved`
        : `Additional Information Requested`
    const detailText = isRejected
        ? `Your request for Organization Admin access to <strong>${safeOrg}</strong> was not approved.<br><br><strong>Reason:</strong> ${reason || 'No reason provided.'}`
        : `A Platform Super Admin reviewed your Organization Admin access request for <strong>${safeOrg}</strong> and requested additional information:<br><br><strong>Note:</strong> ${note || 'Please provide additional details.'}`

    const htmlContent = `
    <!DOCTYPE html>
    <html>
    <head><meta charset="utf-8"></head>
    <body style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; background:#f1f5f9; padding:24px;">
      <div style="max-width:560px; margin:0 auto; background:#fff; border-radius:12px; border:1px solid #e2e8f0; overflow:hidden;">
        <div style="background:#0f172a; padding:24px; text-align:center;">
          <h1 style="color:#fff; margin:0; font-size:22px;">WorkFlow<span style="color:#818cf8;">X</span></h1>
          <p style="color:#cbd5e1; margin:6px 0 0; font-size:13px;">${headline}</p>
        </div>
        <div style="padding:28px;">
          <p style="color:#0f172a; font-size:15px; font-weight:600; margin:0 0 12px;">Hello ${safeName},</p>
          <p style="color:#334155; font-size:14px; line-height:1.6;">${detailText}</p>
        </div>
      </div>
    </body>
    </html>`

    const textContent = isRejected
        ? `Hello ${safeName},\n\nYour Organization Admin access request for ${safeOrg} was not approved.\nReason: ${reason || 'No reason provided.'}`
        : `Hello ${safeName},\n\nAdditional information was requested for your Organization Admin access request for ${safeOrg}.\nNote: ${note || ''}`

    if (process.env.RESEND_API_KEY) {
        const from = process.env.MAIL_FROM || 'WorkFlowX <onboarding@resend.dev>'
        const res = await fetch('https://api.resend.com/emails', {
            method: 'POST',
            headers: {
                Authorization: `Bearer ${process.env.RESEND_API_KEY.trim()}`,
                'Content-Type': 'application/json',
            },
            body: JSON.stringify({ from, to: [to], subject, html: htmlContent, text: textContent }),
        })
        const data = await res.json()
        if (!res.ok) throw new Error(data.message || 'Resend delivery failed')
        return { success: true, messageId: data.id, provider: 'resend' }
    }

    const transporter = await getTransporter()
    const fromAddress = process.env.MAIL_FROM || process.env.GMAIL_USER || '"WorkFlowX Security" <noreply@workflowx.dev>'
    const info = await transporter.sendMail({
        from: fromAddress,
        to,
        subject,
        text: textContent,
        html: htmlContent,
    })
    return { success: true, messageId: info.messageId, provider: 'smtp' }
}

export async function sendOrgAdminRequestReceivedEmail({ to, applicantName, organizationName, requestId }) {
    return sendOrgAdminRequestDecisionEmail({
        to,
        applicantName,
        organizationName,
        decision: 'INFO_REQUESTED',
        note: `We received your Organization Admin access request (ID: ${requestId}). A Platform Super Admin will review it shortly.`,
    })
}

export async function sendOrgAdminActivationSuccessEmail({ to, recipientName, organizationName, loginUrl }) {
    reloadEnv()
    const safeName = recipientName || 'Organization Admin'
    const safeOrg = organizationName || 'your organization'
    const subject = `Your WorkFlowX Organization Admin account for ${safeOrg} is active`
    const textContent = `Hello ${safeName},\n\nYour Organization Admin account for ${safeOrg} is now active. Sign in at: ${loginUrl}`
    const htmlContent = `<p>Hello ${safeName},</p><p>Your Organization Admin account for <strong>${safeOrg}</strong> is now active.</p><p><a href="${loginUrl}">Sign in to Organization Admin Console</a></p>`

    if (process.env.RESEND_API_KEY) {
        const from = process.env.MAIL_FROM || 'WorkFlowX <onboarding@resend.dev>'
        const res = await fetch('https://api.resend.com/emails', {
            method: 'POST',
            headers: {
                Authorization: `Bearer ${process.env.RESEND_API_KEY.trim()}`,
                'Content-Type': 'application/json',
            },
            body: JSON.stringify({ from, to: [to], subject, html: htmlContent, text: textContent }),
        })
        const data = await res.json()
        if (!res.ok) throw new Error(data.message || 'Resend delivery failed')
        return { success: true, messageId: data.id, provider: 'resend' }
    }

    const transporter = await getTransporter()
    const fromAddress = process.env.MAIL_FROM || process.env.GMAIL_USER || '"WorkFlowX Security" <noreply@workflowx.dev>'
    const info = await transporter.sendMail({ from: fromAddress, to, subject, text: textContent, html: htmlContent })
    return { success: true, messageId: info.messageId, provider: 'smtp' }
}
