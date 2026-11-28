import * as organizationRepository from '../repositories/organizationRepository.js'

export function createProjectController({ projectService, projectMemberService, sendJson, readBody, getIO }) {
    return {
        async list(request, response, user, organizationId) {
            if (!organizationId || organizationId === 'undefined') {
                return sendJson(response, 200, { data: [] })
            }
            const data = await projectService.list(organizationId, user.sub)
            sendJson(response, 200, { data })
        },

        async create(request, response, user) {
            const input = await readBody(request)
            if (!input.organizationId || input.organizationId === 'undefined' || input.organizationId === 'org-default') {
                try {
                    const userOrgs = await organizationRepository.findForUser(user.sub)
                    if (userOrgs && userOrgs.length > 0) {
                        input.organizationId = userOrgs[0].id
                    }
                } catch {
                    // ignore if db lookup fails
                }
            }
            const data = await projectService.create(input, user.sub)
            const io = getIO ? getIO() : null
            if (io) {
                const room = data.visibility === 'MEMBERS_ONLY'
                    ? `user:${user.sub}`
                    : `organization:${data.organizationId}`
                io.to(room).emit('project:created', data)
            }
            sendJson(response, 201, { data })
        },

        async update(request, response, user, projectId) {
            const input = await readBody(request)
            const data = await projectService.update(projectId, input, user.sub)
            const io = getIO ? getIO() : null
            if (io) {
                io.to(`project:${projectId}`).emit('project:updated', data)
                if (data.visibility !== 'MEMBERS_ONLY' && data.organizationId) {
                    io.to(`organization:${data.organizationId}`).emit('project:updated', data)
                }
                if (data.status === 'ARCHIVED') {
                    io.to(`project:${projectId}`).emit('project:archived', data)
                    if (data.visibility !== 'MEMBERS_ONLY' && data.organizationId) {
                        io.to(`organization:${data.organizationId}`).emit('project:archived', data)
                    }
                }
            }
            sendJson(response, 200, { data })
        },

        async remove(request, response, user, projectId) {
            const data = await projectService.remove(projectId, user.sub)
            const io = getIO ? getIO() : null
            if (io) {
                const payload = { id: projectId, organizationId: data.organizationId || null }
                io.to(`project:${projectId}`).emit('project:deleted', payload)
                if (data.organizationId) {
                    io.to(`organization:${data.organizationId}`).emit('project:deleted', payload)
                }
            }
            sendJson(response, 200, { data })
        },

        async listMembers(request, response, user, projectId) {
            const data = await projectMemberService.list(projectId, user.sub)
            sendJson(response, 200, { data })
        },

        async addMember(request, response, user, projectId) {
            const input = await readBody(request)
            const data = await projectMemberService.add(projectId, input.userId, user.sub)
            const io = getIO ? getIO() : null
            if (io) {
                const payload = { projectId, member: data }
                io.to(`project:${projectId}`).emit('project:member_added', payload)
                io.to(`project:${projectId}`).emit('project:member-added', payload)
                io.to(`user:${data.userId}`).emit('project:member_added', payload)
                io.to(`user:${data.userId}`).emit('project:member-added', payload)
                if (data.organizationId) {
                    io.to(`organization:${data.organizationId}`).emit('project:member_added', payload)
                    io.to(`organization:${data.organizationId}`).emit('project:member-added', payload)
                }
            }
            sendJson(response, 201, { data })
        },

        async removeMember(request, response, user, projectId, userId) {
            const data = await projectMemberService.remove(projectId, userId, user.sub)
            const io = getIO ? getIO() : null
            if (io) {
                const payload = { projectId, userId }
                io.to(`project:${projectId}`).emit('project:member_removed', payload)
                io.to(`project:${projectId}`).emit('project:member-removed', payload)
                io.to(`user:${userId}`).emit('project:member_removed', payload)
                io.to(`user:${userId}`).emit('project:member-removed', payload)
                if (data.organizationId) {
                    io.to(`organization:${data.organizationId}`).emit('project:member_removed', payload)
                    io.to(`organization:${data.organizationId}`).emit('project:member-removed', payload)
                }
            }
            sendJson(response, 200, { data })
        },
    }
}
