import { authenticateRequest } from '../middleware/authenticate.js'

export function registerAuthRoutes({ router, authController }) {
    router.post('/api/auth/send-otp', async (req, res) => {
        await authController.sendOtp(req, res)
    })
    router.post('/api/auth/verify-otp', async (req, res) => {
        await authController.verifyOtp(req, res)
    })
    router.post('/api/auth/register', async (req, res) => {
        await authController.register(req, res)
    })
    router.get('/api/auth/org-admin/invite', async (req, res) => {
        await authController.verifyOrgAdminInvite(req, res)
    })
    router.get('/api/auth/organization-admin/verify-invitation/:token', async (req, res) => {
        await authController.verifyOrgAdminInvite(req, res)
    })
    router.get('/api/auth/org-admin/verify-activation/:token', async (req, res) => {
        await authController.verifyOrgAdminInvite(req, res)
    })
    router.post('/api/auth/org-admin/accept-invite', async (req, res) => {
        await authController.acceptOrgAdminInvite(req, res)
    })
    router.post('/api/auth/organization-admin/accept-invitation', async (req, res) => {
        await authController.acceptOrgAdminInvite(req, res)
    })
    router.post('/api/auth/org-admin/activate', async (req, res) => {
        await authController.acceptOrgAdminInvite(req, res)
    })
    router.post('/api/auth/organization-admin/request-access', async (req, res) => {
        await authController.requestOrgAdminAccess(req, res)
    })
    router.post('/api/org-admin-requests', async (req, res) => {
        await authController.requestOrgAdminAccess(req, res)
    })
    router.get('/api/auth/organization-admin/request-status', async (req, res) => {
        await authController.getOrgAdminRequestStatus(req, res)
    })
    router.post('/api/auth/login', async (req, res) => {
        await authController.login(req, res)
    })

    router.post('/api/auth/platform/login', async (req, res) => {
        await authController.platformLogin(req, res)
    })
    router.post('/api/auth/refresh', async (req, res) => {
        await authController.refresh(req, res)
    })
    router.post('/api/auth/logout', async (req, res) => {
        await authController.logout(req, res)
    })
    router.get('/api/auth/me', async (req, res) => {
        const user = authenticateRequest(req)
        await authController.me(req, res, user)
    })
    router.patch('/api/auth/me', async (req, res) => {
        const user = authenticateRequest(req)
        await authController.updateProfile(req, res, user)
    })
}
