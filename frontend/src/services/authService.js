const accessTokenKey = 'workflowx.accessToken'
const refreshTokenKey = 'workflowx.refreshToken'

const API_BASE = import.meta.env.VITE_API_URL || ''
let activeRefreshPromise = null

async function request(url, options = {}) {
    const targetUrl = url.startsWith('http') ? url : `${API_BASE}${url}`
    let response
    try {
        response = await fetch(targetUrl, {
            ...options,
            headers: { 'Content-Type': 'application/json', ...options.headers },
        })
    } catch {
        const networkError = new Error('Unable to reach the server. Please check your connection and try again.')
        networkError.statusCode = 503
        throw networkError
    }
    let payload
    const text = await response.text()
    try {
        payload = text ? JSON.parse(text) : {}
    } catch {
        payload = { error: text || `HTTP ${response.status}: Server communication error` }
    }

    if (!response.ok) {
        const error = new Error(payload.error || `Request failed with status ${response.status}`)
        error.statusCode = response.status
        throw error
    }

    return payload.data
}

export async function sendOtp({ email, type = 'signup' }) {
    return request('/api/auth/send-otp', {
        method: 'POST',
        body: JSON.stringify({ email, type }),
    })
}

export async function verifyOtp({ email, otp }) {
    return request('/api/auth/verify-otp', {
        method: 'POST',
        body: JSON.stringify({ email, otp }),
    })
}

export async function register(input) {
    const session = await request('/api/auth/register', {
        method: 'POST',
        body: JSON.stringify(input),
    })
    saveSession(session)
    return session
}

export async function verifyOrgAdminInvite(token) {
    return request(`/api/auth/org-admin/invite?token=${encodeURIComponent(token)}`, {
        method: 'GET',
    })
}

export async function acceptOrgAdminInvite(input) {
    const session = await request('/api/auth/org-admin/accept-invite', {
        method: 'POST',
        body: JSON.stringify(input),
    })
    saveSession(session)
    return session
}

export async function verifyOrganizationAdminInvitation(token) {
    return request(`/api/auth/organization-admin/verify-invitation/${encodeURIComponent(token)}`, {
        method: 'GET',
    })
}

export async function acceptOrganizationAdminInvitation({ token, name, password, confirmPassword }) {
    return request('/api/auth/organization-admin/accept-invitation', {
        method: 'POST',
        body: JSON.stringify({ token, name, password, confirmPassword }),
    })
}

export async function requestOrganizationAdminAccess(input) {
    return request('/api/auth/organization-admin/request-access', {
        method: 'POST',
        body: JSON.stringify(input),
    })
}

export async function getOrganizationAdminRequestStatus({ email, requestId = '' }) {
    const params = new URLSearchParams({ email })
    if (requestId) params.set('requestId', requestId)
    return request(`/api/auth/organization-admin/request-status?${params.toString()}`, {
        method: 'GET',
    })
}

export async function login(input) {
    const session = await request('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify(input),
    })
    saveSession(session)
    return session
}

export async function platformLogin(input) {
    const session = await request('/api/auth/platform/login', {
        method: 'POST',
        body: JSON.stringify(input),
    })
    saveSession(session)
    return session
}

export async function refresh() {
    if (activeRefreshPromise) {
        return activeRefreshPromise
    }
    const refreshToken = getRefreshToken()
    if (!refreshToken) throw new Error('No refresh token available')

    activeRefreshPromise = request('/api/auth/refresh', {
        method: 'POST',
        body: JSON.stringify({ refreshToken }),
    })
        .then((session) => {
            saveSession(session)
            return session
        })
        .finally(() => {
            activeRefreshPromise = null
        })

    return activeRefreshPromise
}

export async function logout() {
    const refreshToken = getRefreshToken()
    clearSession()

    if (refreshToken) {
        try {
            await request('/api/auth/logout', {
                method: 'POST',
                body: JSON.stringify({ refreshToken }),
            })
        } catch {
            // Silently ignore server error - client is already cleared
        }
    }
}

export function getCurrentUser() {
    return authenticatedRequest('/api/auth/me').then((me) => {
        try {
            const cached = JSON.parse(window.localStorage.getItem('workflowx_user') || '{}')
            const merged = {
                ...cached,
                ...me,
                avatarUrl: me.avatarUrl !== undefined ? me.avatarUrl : (cached.avatarUrl || null),
                name: me.name || cached.name || (me.email ? me.email.split('@')[0] : 'User'),
            }
            window.localStorage.setItem('workflowx_user', JSON.stringify(merged))
            return merged
        } catch {
            return me
        }
    }).catch((err) => {
        if (err.statusCode === 401) {
            clearSession()
        }
        throw err
    })
}

export async function updateProfile(input) {
    const updated = await authenticatedRequest('/api/auth/me', {
        method: 'PATCH',
        body: JSON.stringify(input),
    })
    try {
        const cached = JSON.parse(window.localStorage.getItem('workflowx_user') || '{}')
        const merged = { ...cached, ...updated }
        window.localStorage.setItem('workflowx_user', JSON.stringify(merged))
        window.dispatchEvent(new Event('auth-change'))
    } catch {
        // fallback
    }
    return updated
}

export function authenticatedRequest(url, options = {}) {
    return request(url, { ...options, headers: { ...withAccessToken(), ...options.headers } }).catch(async (error) => {
        if (error.statusCode !== 401) throw error

        if (url === '/api/auth/logout' || url === '/api/auth/refresh') {
            clearSession()
            throw error
        }

        try {
            await refresh()
            return request(url, { ...options, headers: { ...withAccessToken(), ...options.headers } })
        } catch {
            clearSession()
            throw error
        }
    })
}

export function getAccessToken() {
    try {
        return window.localStorage.getItem(accessTokenKey) || window.sessionStorage.getItem(accessTokenKey)
    } catch {
        return null
    }
}

function getRefreshToken() {
    try {
        return window.localStorage.getItem(refreshTokenKey) || window.sessionStorage.getItem(refreshTokenKey)
    } catch {
        return null
    }
}

function saveSession(session) {
    try {
        if (session.accessToken) {
            window.localStorage.setItem(accessTokenKey, session.accessToken)
            window.sessionStorage.setItem(accessTokenKey, session.accessToken)
        }
        if (session.refreshToken) {
            window.localStorage.setItem(refreshTokenKey, session.refreshToken)
            window.sessionStorage.setItem(refreshTokenKey, session.refreshToken)
        }
        if (session.user) {
            window.localStorage.setItem('workflowx_user', JSON.stringify(session.user))
        }
        // Purge any stale role keys from previous sessions
        window.localStorage.removeItem('workflowx_registered_role')
        window.sessionStorage.removeItem('workflowx_registered_role')
        window.localStorage.removeItem('workflowx_active_role')
        window.sessionStorage.removeItem('workflowx_active_role')
        window.dispatchEvent(new Event('auth-change'))
    } catch {
        // storage fallback
    }
}

export function clearSession() {
    try {
        window.localStorage.removeItem(accessTokenKey)
        window.sessionStorage.removeItem(accessTokenKey)
        window.localStorage.removeItem(refreshTokenKey)
        window.sessionStorage.removeItem(refreshTokenKey)
        window.localStorage.removeItem('workflowx_registered_role')
        window.sessionStorage.removeItem('workflowx_registered_role')
        window.localStorage.removeItem('workflowx_active_role')
        window.sessionStorage.removeItem('workflowx_active_role')
        window.localStorage.removeItem('workflowx_user')
        window.sessionStorage.removeItem('workflowx_user')
        window.localStorage.removeItem('workflowx_cached_tasks')
        window.sessionStorage.removeItem('workflowx_cached_tasks')
        window.dispatchEvent(new Event('auth-change'))
    } catch {
        // storage fallback
    }
}

function withAccessToken() {
    const accessToken = getAccessToken()
    return accessToken ? { Authorization: `Bearer ${accessToken}` } : {}
}

