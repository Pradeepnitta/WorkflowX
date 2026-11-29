export function createAuthController({ authService, sendJson, readBody }) {
    return {
        async sendOtp(request, response) {
            const input = await readBody(request)
            const result = await authService.sendOtp(input)
            sendJson(response, 200, { data: result })
        },

        async verifyOtp(request, response) {
            const input = await readBody(request)
            const result = await authService.verifyOtp(input)
            sendJson(response, 200, { data: result })
        },

        async register(request, response) {
            const input = await readBody(request)
            const result = await authService.register(input)
            sendJson(response, 201, { data: result })
        },

        async verifyOrgAdminInvite(request, response) {
            const url = new URL(request.url, 'http://localhost')
            const token = request.params?.token || url.searchParams.get('token') || ''
            const result = await authService.verifyOrgAdminInvite(token)
            sendJson(response, 200, { data: result })
        },

        async acceptOrgAdminInvite(request, response) {
            const input = await readBody(request)
            const result = await authService.acceptOrgAdminInvite(input)
            sendJson(response, 201, { data: result })
        },

        async requestOrgAdminAccess(request, response) {
            const input = await readBody(request)
            const result = await authService.submitOrgAdminAccessRequest(input)
            sendJson(response, 201, { data: result })
        },

        async getOrgAdminRequestStatus(request, response) {
            const url = new URL(request.url, 'http://localhost')
            const email = url.searchParams.get('email') || ''
            const requestId = url.searchParams.get('requestId') || ''
            const result = await authService.getOrgAdminAccessRequestStatus({ email, requestId })
            sendJson(response, 200, { data: result })
        },

        async login(request, response) {
            const input = await readBody(request)
            const result = await authService.login(input)
            sendJson(response, 200, { data: result })
        },

        async platformLogin(request, response) {
            const input = await readBody(request)
            const result = await authService.platformLogin(input)
            sendJson(response, 200, { data: result })
        },

        async refresh(request, response) {
            const input = await readBody(request)
            const result = await authService.refresh(input)
            sendJson(response, 200, { data: result })
        },

        async logout(request, response) {
            let input = {}
            try {
                input = (await readBody(request)) || {}
            } catch {
                input = {}
            }
            const result = await authService.logout(input)
            sendJson(response, 200, { data: result })
        },

        async me(request, response, user) {
            let profile = null
            try {
                if (authService.me) {
                    profile = await authService.me(user.sub).catch(() => null)
                }
            } catch {
                profile = null
            }

            if (profile) {
                sendJson(response, 200, { data: profile })
            } else {
                sendJson(response, 200, { data: { id: user.sub, email: user.email } })
            }
        },

        async updateProfile(request, response, user) {
            const input = await readBody(request)
            const result = await authService.updateProfile(input, user.sub)
            sendJson(response, 200, { data: result })
        },
    }
}
