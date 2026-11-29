export function createAdminController({ organizationService, systemAdminService, sendJson, readBody, getIO }) {
    return {
        async listMembers(request, response, user, organizationId) {
            if (!organizationId || organizationId === 'undefined' || organizationId === 'org-default') {
                return sendJson(response, 200, { data: [] })
            }
            const data = await organizationService.listMembers(organizationId, user.sub)
            sendJson(response, 200, { data })
        },

        async updateMemberRole(request, response, user, organizationId, targetUserId) {
            const input = await readBody(request)
            const data = await organizationService.updateMemberRole(organizationId, targetUserId, input.role, user.sub)
            const io = getIO ? getIO() : null
            if (io) {
                const payload = { organizationId, userId: targetUserId, role: data.role }
                io.to(`organization:${organizationId}`).emit('organization:member-updated', payload)
                io.to(`organization:${organizationId}`).emit('member:updated', payload)
                io.to(`user:${targetUserId}`).emit('organization:member-updated', payload)
            }
            sendJson(response, 200, { data })
        },

        async removeMember(request, response, user, organizationId, targetUserId) {
            const data = await organizationService.removeMember(organizationId, targetUserId, user.sub)
            const io = getIO ? getIO() : null
            if (io) {
                const payload = { organizationId, userId: targetUserId }
                io.to(`organization:${organizationId}`).emit('organization:member-removed', payload)
                io.to(`organization:${organizationId}`).emit('member:removed', payload)
                io.to(`user:${targetUserId}`).emit('organization:member-removed', payload)
            }
            sendJson(response, 200, { data })
        },

        async globalOverview(request, response, user) {
            const data = await systemAdminService.overview(user.sub, {
                registeredSince: request.query?.registeredSince,
            })
            sendJson(response, 200, { data })
        },

        async globalUsers(request, response, user) {
            const data = await systemAdminService.users(user.sub, {
                search: request.query?.search,
                role: request.query?.role,
                accountStatus: request.query?.accountStatus,
                limit: request.query?.limit,
                offset: request.query?.offset,
            })
            sendJson(response, 200, { data })
        },

        async createGlobalUser(request, response, user) {
            const input = await readBody(request)
            const data = await systemAdminService.createUser(user.sub, input)
            sendJson(response, 201, { data })
        },

        async updateGlobalUser(request, response, user, targetUserId) {
            const input = await readBody(request)
            const data = await systemAdminService.updateUser(user.sub, targetUserId, input)
            sendJson(response, 200, { data })
        },

        async deactivateGlobalUser(request, response, user, targetUserId) {
            const data = await systemAdminService.deactivateUser(user.sub, targetUserId)
            sendJson(response, 200, { data })
        },

        async auditLogs(request, response, user) {
            const data = await systemAdminService.auditLogs(user.sub, {
                search: request.query?.search,
                action: request.query?.action,
                resourceType: request.query?.resourceType,
                from: request.query?.from,
                to: request.query?.to,
                limit: request.query?.limit,
                offset: request.query?.offset,
            })
            sendJson(response, 200, { data })
        },

        async updateOrganization(request, response, user, organizationId) {
            const input = await readBody(request)
            const data = await organizationService.updateOrganization(organizationId, input, user.sub)
            const io = getIO ? getIO() : null
            if (io) {
                io.to(`organization:${organizationId}`).emit('organization:updated', data)
            }
            sendJson(response, 200, { data })
        },

        async createOrganizationUser(request, response, user, organizationId) {
            const input = await readBody(request)
            const data = await organizationService.createUser(organizationId, input, user.sub)
            const io = getIO ? getIO() : null
            if (io) {
                const payload = { organizationId, member: data }
                io.to(`organization:${organizationId}`).emit('organization:member-added', payload)
                io.to(`organization:${organizationId}`).emit('member:added', payload)
            }
            sendJson(response, 201, { data })
        },

        async organizationAuditLogs(request, response, user, organizationId) {
            const data = await organizationService.listAuditLogs(organizationId, user.sub, {
                search: request.query?.search,
                action: request.query?.action,
                from: request.query?.from,
                to: request.query?.to,
                limit: request.query?.limit,
                offset: request.query?.offset,
            })
            sendJson(response, 200, { data })
        },

        async listOrganizations(request, response, user) {
            const data = await systemAdminService.organizations(user.sub, {
                search: request.query?.search,
                status: request.query?.status,
                sort: request.query?.sort,
                limit: request.query?.limit,
                offset: request.query?.offset,
            })
            sendJson(response, 200, { data })
        },

        async createPlatformOrganization(request, response, user) {
            const input = await readBody(request)
            const data = await systemAdminService.createOrganization(user.sub, input)
            sendJson(response, 201, { data })
        },

        async getOrganizationDetails(request, response, user, organizationId) {
            const data = await systemAdminService.organizationDetails(user.sub, organizationId)
            sendJson(response, 200, { data })
        },

        async updatePlatformOrganization(request, response, user, organizationId) {
            const input = await readBody(request)
            const data = await systemAdminService.updateOrganization(user.sub, organizationId, input)
            const io = getIO ? getIO() : null
            if (io && data?.id) {
                io.to(`organization:${data.id}`).emit('organization:updated', data)
            }
            sendJson(response, 200, { data })
        },

        async getPlatformSettings(request, response, user) {
            const data = await systemAdminService.platformSettings(user.sub)
            sendJson(response, 200, { data })
        },

        async updatePlatformSettings(request, response, user) {
            const input = await readBody(request)
            const data = await systemAdminService.updatePlatformSettings(user.sub, input)
            sendJson(response, 200, { data })
        },

        async listOrgAdminInvitations(request, response, user, organizationId) {
            const data = await systemAdminService.listOrganizationAdminInvitations(user.sub, organizationId)
            sendJson(response, 200, { data })
        },

        async inviteOrgAdmin(request, response, user, organizationId) {
            const input = await readBody(request)
            const data = await systemAdminService.inviteOrganizationAdmin(user.sub, organizationId, input)
            sendJson(response, 201, { data })
        },

        async resendOrgAdminInvitation(request, response, user) {
            const input = await readBody(request)
            const data = await systemAdminService.resendOrganizationAdminInvitation(user.sub, input.invitationId)
            sendJson(response, 200, { data })
        },

        async revokeOrgAdminInvitation(request, response, user, invitationId) {
            const data = await systemAdminService.revokeOrganizationAdminInvitation(user.sub, invitationId)
            sendJson(response, 200, { data })
        },

        async listOrgAdminRequests(request, response, user) {
            const data = await systemAdminService.listOrgAdminRequests(user.sub, {
                status: request.query?.status,
                search: request.query?.search,
                limit: request.query?.limit,
                offset: request.query?.offset,
            })
            sendJson(response, 200, { data })
        },

        async getOrgAdminRequestDetails(request, response, user, requestId) {
            const data = await systemAdminService.getOrgAdminRequestDetails(user.sub, requestId)
            sendJson(response, 200, { data })
        },

        async approveOrgAdminRequest(request, response, user, requestId) {
            const input = await readBody(request)
            const data = await systemAdminService.approveOrgAdminRequest(user.sub, requestId, input)
            sendJson(response, 200, { data })
        },

        async rejectOrgAdminRequest(request, response, user, requestId) {
            const input = await readBody(request)
            const data = await systemAdminService.rejectOrgAdminRequest(user.sub, requestId, input)
            sendJson(response, 200, { data })
        },

        async requestMoreInfoOrgAdminRequest(request, response, user, requestId) {
            const input = await readBody(request)
            const data = await systemAdminService.requestMoreInfoOrgAdminRequest(user.sub, requestId, input)
            sendJson(response, 200, { data })
        },
    }
}
