import { authenticatedRequest } from './authService.js'

function queryString(filters) {
    const params = new URLSearchParams()
    for (const [key, value] of Object.entries(filters)) {
        if (value !== undefined && value !== null && value !== '') {
            params.set(key, String(value))
        }
    }
    const encoded = params.toString()
    return encoded ? `?${encoded}` : ''
}

export async function getSystemAdminOverview(filters = {}) {
    return authenticatedRequest(`/api/admin/overview${queryString(filters)}`)
}

export async function getSystemAdminUsers(filters = {}) {
    return authenticatedRequest(`/api/admin/users${queryString(filters)}`)
}

export async function createSystemAdminUser(input) {
    return authenticatedRequest('/api/admin/users', {
        method: 'POST',
        body: JSON.stringify(input),
    })
}

export async function updateSystemAdminUser(userId, changes) {
    return authenticatedRequest(`/api/admin/users/${encodeURIComponent(userId)}`, {
        method: 'PATCH',
        body: JSON.stringify(changes),
    })
}

export async function getSystemAdminAuditLogs(filters = {}) {
    return authenticatedRequest(`/api/admin/audit-logs${queryString(filters)}`)
}

export async function getSystemAdminOrganizations(filters = {}) {
    return authenticatedRequest(`/api/admin/organizations${queryString(filters)}`)
}

export async function createSystemAdminOrganization(input) {
    return authenticatedRequest('/api/platform/organizations', {
        method: 'POST',
        body: JSON.stringify(input),
    })
}

export async function inviteOrganizationAdmin(organizationId, input) {
    return authenticatedRequest(`/api/platform/organizations/${encodeURIComponent(organizationId)}/admin-invitations`, {
        method: 'POST',
        body: JSON.stringify(input),
    })
}

export async function resendOrganizationAdminInvitation(invitationId) {
    return authenticatedRequest('/api/platform/admin-invitations/resend', {
        method: 'POST',
        body: JSON.stringify({ invitationId }),
    })
}

export async function revokeOrganizationAdminInvitation(invitationId) {
    return authenticatedRequest(`/api/platform/admin-invitations/${encodeURIComponent(invitationId)}/revoke`, {
        method: 'POST',
    })
}

export async function getOrgAdminRequests(filters = {}) {
    return authenticatedRequest(`/api/platform/organization-admin-requests${queryString(filters)}`)
}

export async function getOrgAdminRequestById(requestId) {
    return authenticatedRequest(`/api/platform/org-admin-requests/${encodeURIComponent(requestId)}`)
}

export async function approveOrgAdminRequest(requestId, input = {}) {
    return authenticatedRequest(`/api/platform/organization-admin-requests/${encodeURIComponent(requestId)}/approve`, {
        method: 'POST',
        body: JSON.stringify(input),
    })
}

export async function rejectOrgAdminRequest(requestId, input) {
    return authenticatedRequest(`/api/platform/organization-admin-requests/${encodeURIComponent(requestId)}/reject`, {
        method: 'POST',
        body: JSON.stringify(input),
    })
}

export async function requestMoreInfoOrgAdminRequest(requestId, input) {
    return authenticatedRequest(`/api/platform/organization-admin-requests/${encodeURIComponent(requestId)}/request-info`, {
        method: 'POST',
        body: JSON.stringify(input),
    })
}

export async function getSystemAdminOrganizationDetails(organizationId) {
    return authenticatedRequest(`/api/admin/organizations/${encodeURIComponent(organizationId)}`)
}

export async function updateSystemAdminOrganization(organizationId, changes) {
    return authenticatedRequest(`/api/admin/organizations/${encodeURIComponent(organizationId)}`, {
        method: 'PATCH',
        body: JSON.stringify(changes),
    })
}

export async function getPlatformSettings() {
    return authenticatedRequest('/api/admin/settings')
}

export async function updatePlatformSettings(changes) {
    return authenticatedRequest('/api/admin/settings', {
        method: 'PATCH',
        body: JSON.stringify(changes),
    })
}
