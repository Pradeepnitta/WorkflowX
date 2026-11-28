export function createTeamController({ teamService, sendJson, readBody, getIO }) {
    return {
        async list(request, response, user, organizationId) {
            if (!organizationId || organizationId === 'undefined') {
                return sendJson(response, 200, { data: [] })
            }
            const data = await teamService.list(organizationId, user.sub)
            sendJson(response, 200, { data })
        },

        async create(request, response, user) {
            const input = await readBody(request)
            const data = await teamService.create(input, user.sub)
            const io = getIO ? getIO() : null
            if (io && data?.organizationId) {
                io.to(`organization:${data.organizationId}`).emit('team:created', data)
            }
            sendJson(response, 201, { data })
        },

        async update(request, response, user, teamId) {
            const input = await readBody(request)
            const data = await teamService.update(teamId, input, user.sub)
            const io = getIO ? getIO() : null
            if (io && data?.organizationId) {
                io.to(`organization:${data.organizationId}`).emit('team:updated', data)
            }
            sendJson(response, 200, { data })
        },

        async addMember(request, response, user, teamId) {
            const input = await readBody(request)
            const data = await teamService.addMember(teamId, input.userId, user.sub)
            const io = getIO ? getIO() : null
            if (io) {
                if (data?.userId) io.to(`user:${data.userId}`).emit('team:member-added', { teamId, userId: data.userId })
                if (data?.organizationId) io.to(`organization:${data.organizationId}`).emit('team:member-added', { teamId, userId: data.userId })
            }
            sendJson(response, 201, { data })
        },

        async removeMember(request, response, user, teamId, userId) {
            const data = await teamService.removeMember(teamId, userId, user.sub)
            const io = getIO ? getIO() : null
            if (io) {
                io.to(`user:${userId}`).emit('team:member-removed', { teamId, userId })
                if (data?.organizationId) io.to(`organization:${data.organizationId}`).emit('team:member-removed', { teamId, userId })
            }
            sendJson(response, 200, { data })
        },

        async removeTeam(request, response, user, teamId) {
            const data = await teamService.removeTeam(teamId, user.sub)
            const io = getIO ? getIO() : null
            if (io && data?.organizationId) {
                io.to(`organization:${data.organizationId}`).emit('team:deleted', { id: teamId })
            }
            sendJson(response, 200, { data })
        },
    }
}
