import { authenticateRequest } from '../middleware/authenticate.js'

export function registerAdminRoutes({ router, adminController }) {
    router.get('/api/admin/overview', async (req, res) => {
        const user = authenticateRequest(req)
        await adminController.globalOverview(req, res, user)
    })

    router.get('/api/admin/users', async (req, res) => {
        const user = authenticateRequest(req)
        await adminController.globalUsers(req, res, user)
    })

    router.post('/api/admin/users', async (req, res) => {
        const user = authenticateRequest(req)
        await adminController.createGlobalUser(req, res, user)
    })

    router.patch('/api/admin/users/:userId', async (req, res) => {
        const user = authenticateRequest(req)
        await adminController.updateGlobalUser(req, res, user, req.params.userId)
    })

    router.delete('/api/admin/users/:userId', async (req, res) => {
        const user = authenticateRequest(req)
        await adminController.deactivateGlobalUser(req, res, user, req.params.userId)
    })

    router.get('/api/admin/audit-logs', async (req, res) => {
        const user = authenticateRequest(req)
        await adminController.auditLogs(req, res, user)
    })

    router.get('/api/admin/organizations', async (req, res) => {
        const user = authenticateRequest(req)
        await adminController.listOrganizations(req, res, user)
    })

    router.post('/api/admin/organizations', async (req, res) => {
        const user = authenticateRequest(req)
        await adminController.createPlatformOrganization(req, res, user)
    })

    router.post('/api/platform/organizations', async (req, res) => {
        const user = authenticateRequest(req)
        await adminController.createPlatformOrganization(req, res, user)
    })

    router.get('/api/platform/organizations/:organizationId/admin-invitations', async (req, res) => {
        const user = authenticateRequest(req)
        await adminController.listOrgAdminInvitations(req, res, user, req.params.organizationId)
    })

    router.post('/api/platform/organizations/:organizationId/admin-invitations', async (req, res) => {
        const user = authenticateRequest(req)
        await adminController.inviteOrgAdmin(req, res, user, req.params.organizationId)
    })

    router.post('/api/platform/admin-invitations/resend', async (req, res) => {
        const user = authenticateRequest(req)
        await adminController.resendOrgAdminInvitation(req, res, user)
    })

    router.post('/api/platform/admin-invitations/:invitationId/revoke', async (req, res) => {
        const user = authenticateRequest(req)
        await adminController.revokeOrgAdminInvitation(req, res, user, req.params.invitationId)
    })

    router.get('/api/platform/organization-admin-requests', async (req, res) => {
        const user = authenticateRequest(req)
        await adminController.listOrgAdminRequests(req, res, user)
    })

    router.post('/api/platform/organization-admin-requests/:requestId/approve', async (req, res) => {
        const user = authenticateRequest(req)
        await adminController.approveOrgAdminRequest(req, res, user, req.params.requestId)
    })

    router.post('/api/platform/organization-admin-requests/:requestId/reject', async (req, res) => {
        const user = authenticateRequest(req)
        await adminController.rejectOrgAdminRequest(req, res, user, req.params.requestId)
    })

    router.post('/api/platform/organization-admin-requests/:requestId/request-info', async (req, res) => {
        const user = authenticateRequest(req)
        await adminController.requestMoreInfoOrgAdminRequest(req, res, user, req.params.requestId)
    })

    router.get('/api/platform/org-admin-requests', async (req, res) => {
        const user = authenticateRequest(req)
        await adminController.listOrgAdminRequests(req, res, user)
    })

    router.get('/api/platform/org-admin-requests/:requestId', async (req, res) => {
        const user = authenticateRequest(req)
        await adminController.getOrgAdminRequestDetails(req, res, user, req.params.requestId)
    })

    router.post('/api/platform/org-admin-requests/:requestId/approve', async (req, res) => {
        const user = authenticateRequest(req)
        await adminController.approveOrgAdminRequest(req, res, user, req.params.requestId)
    })

    router.post('/api/platform/org-admin-requests/:requestId/reject', async (req, res) => {
        const user = authenticateRequest(req)
        await adminController.rejectOrgAdminRequest(req, res, user, req.params.requestId)
    })

    router.get('/api/admin/organizations/:organizationId', async (req, res) => {
        const user = authenticateRequest(req)
        await adminController.getOrganizationDetails(req, res, user, req.params.organizationId)
    })

    router.patch('/api/admin/organizations/:organizationId', async (req, res) => {
        const user = authenticateRequest(req)
        await adminController.updatePlatformOrganization(req, res, user, req.params.organizationId)
    })

    router.get('/api/admin/settings', async (req, res) => {
        const user = authenticateRequest(req)
        await adminController.getPlatformSettings(req, res, user)
    })

    router.patch('/api/admin/settings', async (req, res) => {
        const user = authenticateRequest(req)
        await adminController.updatePlatformSettings(req, res, user)
    })

    router.get('/api/organizations/:organizationId/members', async (req, res) => {
        const user = authenticateRequest(req)
        await adminController.listMembers(req, res, user, req.params.organizationId)
    })

    router.patch('/api/organizations/:organizationId/members/:memberId/role', async (req, res) => {
        const user = authenticateRequest(req)
        await adminController.updateMemberRole(req, res, user, req.params.organizationId, req.params.memberId)
    })

    router.delete('/api/organizations/:organizationId/members/:memberId', async (req, res) => {
        const user = authenticateRequest(req)
        await adminController.removeMember(req, res, user, req.params.organizationId, req.params.memberId)
    })

    router.patch('/api/organizations/:organizationId', async (req, res) => {
        const user = authenticateRequest(req)
        await adminController.updateOrganization(req, res, user, req.params.organizationId)
    })

    router.post('/api/organizations/:organizationId/users', async (req, res) => {
        const user = authenticateRequest(req)
        await adminController.createOrganizationUser(req, res, user, req.params.organizationId)
    })

    router.get('/api/organizations/:organizationId/audit-logs', async (req, res) => {
        const user = authenticateRequest(req)
        await adminController.organizationAuditLogs(req, res, user, req.params.organizationId)
    })
}
