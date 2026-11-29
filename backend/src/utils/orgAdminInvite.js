import { createHmac, timingSafeEqual } from 'node:crypto'

function serviceError(message, statusCode) {
    const error = new Error(message)
    error.statusCode = statusCode
    return error
}

export function parseDurationMs(value, fallbackMs = 24 * 60 * 60 * 1000) {
    if (typeof value === 'number' && Number.isFinite(value) && value > 0) {
        return value * 1000
    }
    const raw = String(value || '').trim().toLowerCase()
    if (!raw) return fallbackMs
    const match = /^(\d+)\s*(s|m|h|d)?$/.exec(raw)
    if (!match) return fallbackMs
    const amount = Number(match[1])
    const unit = match[2] || 's'
    const multipliers = {
        s: 1000,
        m: 60 * 1000,
        h: 60 * 60 * 1000,
        d: 24 * 60 * 60 * 1000,
    }
    return amount * (multipliers[unit] || 1000)
}

function getInvitationSecret() {
    const secret = String(process.env.ORG_ADMIN_INVITATION_SECRET || '').trim()
    if (!secret) {
        throw serviceError('Organization Admin invitation secret is not configured', 503)
    }
    return secret
}

function signSegment(encodedPayload, secret) {
    return createHmac('sha256', secret).update(encodedPayload).digest('base64url')
}

export function createOrgAdminInvitationToken({ organizationId, organizationName, email, name }) {
    const secret = getInvitationSecret()
    const expiresInMs = parseDurationMs(process.env.ORG_ADMIN_INVITATION_EXPIRES_IN, 24 * 60 * 60 * 1000)
    const nowMs = Date.now()
    const payload = {
        type: 'ORG_ADMIN_INVITE',
        organizationId,
        organizationName: organizationName || 'Organization',
        email: String(email || '').trim().toLowerCase(),
        name: String(name || '').trim() || 'Organization Admin',
        iat: Math.floor(nowMs / 1000),
        exp: Math.floor((nowMs + expiresInMs) / 1000),
    }

    const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url')
    const signature = signSegment(encoded, secret)
    return {
        token: `${encoded}.${signature}`,
        expiresAt: new Date(payload.exp * 1000).toISOString(),
    }
}

export function verifyOrgAdminInvitationToken(token) {
    const raw = typeof token === 'string' ? token.trim() : ''
    if (!raw || !raw.includes('.')) {
        throw serviceError('Invalid Organization Admin invitation token', 400)
    }

    const [encoded, signature] = raw.split('.')
    if (!encoded || !signature) {
        throw serviceError('Invalid Organization Admin invitation token', 400)
    }

    const secret = getInvitationSecret()
    const expectedSig = signSegment(encoded, secret)
    const sigBuf = Buffer.from(signature, 'utf8')
    const expectedBuf = Buffer.from(expectedSig, 'utf8')

    if (sigBuf.length !== expectedBuf.length || !timingSafeEqual(sigBuf, expectedBuf)) {
        throw serviceError('Invalid Organization Admin invitation token', 401)
    }

    let payload
    try {
        payload = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8'))
    } catch {
        throw serviceError('Invalid Organization Admin invitation token', 400)
    }

    if (payload?.type !== 'ORG_ADMIN_INVITE' || !payload?.email || !payload?.organizationId) {
        throw serviceError('Invalid Organization Admin invitation token', 400)
    }

    if (typeof payload.exp !== 'number' || payload.exp * 1000 <= Date.now()) {
        throw serviceError('This Organization Admin invitation has expired', 401)
    }

    return {
        organizationId: payload.organizationId,
        organizationName: payload.organizationName,
        email: payload.email,
        name: payload.name,
        expiresAt: new Date(payload.exp * 1000).toISOString(),
    }
}
