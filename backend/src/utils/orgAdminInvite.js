import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto'

function serviceError(message, statusCode) {
    const error = new Error(message)
    error.statusCode = statusCode
    return error
}

export function parseDurationMs(value, fallbackMs = 24 * 60 * 60 * 1000) {
    if (value === undefined || value === null || String(value).trim() === '') {
        return fallbackMs
    }
    if (typeof value === 'number' && Number.isFinite(value) && value > 0) {
        return value * 1000
    }
    const raw = String(value).trim().toLowerCase()
    const match = /^(\d+)\s*(s|m|h|d)?$/.exec(raw)
    if (!match) {
        throw serviceError('ORG_ADMIN_INVITATION_EXPIRES_IN must be a valid duration such as 24h, 30m, or 7d', 500)
    }
    const amount = Number(match[1])
    if (!Number.isFinite(amount) || amount <= 0) {
        throw serviceError('ORG_ADMIN_INVITATION_EXPIRES_IN must be greater than zero', 500)
    }
    const unit = match[2] || 's'
    const multipliers = {
        s: 1000,
        m: 60 * 1000,
        h: 60 * 60 * 1000,
        d: 24 * 60 * 60 * 1000,
    }
    return amount * multipliers[unit]
}

export function getInvitationSecret() {
    const secret = String(process.env.ORG_ADMIN_INVITATION_SECRET || '').trim()
    if (!secret) {
        throw serviceError('ORG_ADMIN_INVITATION_SECRET is not configured on the server', 503)
    }
    return secret
}

export function hashInvitationToken(rawToken) {
    return createHash('sha256').update(String(rawToken || '')).digest('hex')
}

function signSegment(encodedPayload, secret) {
    return createHmac('sha256', secret).update(encodedPayload).digest('base64url')
}

export function createOrgAdminInvitationToken({
    invitationId,
    organizationId,
    organizationName,
    email,
    name,
}) {
    const secret = getInvitationSecret()
    const expiresInMs = parseDurationMs(process.env.ORG_ADMIN_INVITATION_EXPIRES_IN, 24 * 60 * 60 * 1000)
    const nowMs = Date.now()
    const jti = randomBytes(16).toString('hex')

    const payload = {
        type: 'ORG_ADMIN_INVITE',
        invitationId,
        jti,
        organizationId,
        organizationName: organizationName || 'Organization',
        email: String(email || '').trim().toLowerCase(),
        name: String(name || '').trim() || 'Organization Admin',
        role: 'ORGANIZATION_ADMIN',
        iat: Math.floor(nowMs / 1000),
        exp: Math.floor((nowMs + expiresInMs) / 1000),
    }

    const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url')
    const signature = signSegment(encoded, secret)
    const token = `${encoded}.${signature}`

    return {
        token,
        tokenHash: hashInvitationToken(token),
        jti,
        expiresAt: new Date(payload.exp * 1000).toISOString(),
        expiresInLabel: String(process.env.ORG_ADMIN_INVITATION_EXPIRES_IN || '24h').trim() || '24h',
    }
}

export function verifyOrgAdminInvitationToken(token) {
    const raw = typeof token === 'string' ? token.trim() : ''
    if (!raw || !raw.includes('.')) {
        throw serviceError('Invalid Organization Admin invitation token', 400)
    }

    const parts = raw.split('.')
    if (parts.length !== 2 || !parts[0] || !parts[1]) {
        throw serviceError('Invalid Organization Admin invitation token', 400)
    }

    const [encoded, signature] = parts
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

    if (
        payload?.type !== 'ORG_ADMIN_INVITE'
        || payload?.role !== 'ORGANIZATION_ADMIN'
        || !payload?.email
        || !payload?.organizationId
        || !payload?.invitationId
        || !payload?.jti
    ) {
        throw serviceError('Invalid Organization Admin invitation token', 400)
    }

    if (typeof payload.exp !== 'number' || payload.exp * 1000 <= Date.now()) {
        throw serviceError('This Organization Admin invitation has expired', 401)
    }

    return {
        invitationId: payload.invitationId,
        jti: payload.jti,
        organizationId: payload.organizationId,
        organizationName: payload.organizationName,
        email: payload.email,
        name: payload.name,
        role: payload.role,
        expiresAt: new Date(payload.exp * 1000).toISOString(),
        tokenHash: hashInvitationToken(raw),
    }
}
