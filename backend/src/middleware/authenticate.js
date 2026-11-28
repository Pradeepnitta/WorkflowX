import { verifyAccessToken } from '../utils/token.js'

const deactivatedUserIds = new Set()

export function markUserAccountStatus(userId, accountStatus) {
    if (!userId) return
    if (accountStatus && accountStatus !== 'ACTIVE') {
        deactivatedUserIds.add(userId)
    } else {
        deactivatedUserIds.delete(userId)
    }
}

export function hydrateDeactivatedUsers(userIds = []) {
    deactivatedUserIds.clear()
    for (const id of userIds) {
        if (id) deactivatedUserIds.add(id)
    }
}

function authenticationError(message, statusCode = 401) {
    const error = new Error(message)
    error.statusCode = statusCode
    return error
}

export function authenticateRequest(request) {
    const authorization = request.headers.authorization || ''
    const [scheme, token] = authorization.split(' ')

    if (scheme !== 'Bearer' || !token) {
        throw authenticationError('Authentication required')
    }

    let payload
    try {
        payload = verifyAccessToken(token)
    } catch {
        throw authenticationError('Invalid or expired access token')
    }

    if (payload?.sub && deactivatedUserIds.has(payload.sub)) {
        throw authenticationError('This account is not active', 403)
    }

    return payload
}

export function requireAuth(req, res, next) {
    try {
        req.user = authenticateRequest(req)
        next()
    } catch (err) {
        next(err)
    }
}

