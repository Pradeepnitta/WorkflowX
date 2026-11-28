import { cacheDelByPrefix } from '../config/redis.js'

function serviceError(message, statusCode) {
    const error = new Error(message)
    error.statusCode = statusCode
    return error
}

function presentMember(member) {
    return { id: member.user.id, name: member.user.name, email: member.user.email, joinedAt: member.joinedAt }
}

export function createProjectMemberService(projectMemberRepository) {
    return {
        async add(projectId, memberUserId, userId) {
            if (!projectId || !memberUserId) throw serviceError('Project and member are required', 400)
            if (!userId) throw serviceError('Authentication required', 401)
            const result = await projectMemberRepository.addMember({ projectId, userId, memberUserId })
            if (result?.organizationId) {
                await cacheDelByPrefix(`projects:${result.organizationId}:`)
                return { projectId, userId: memberUserId, organizationId: result.organizationId }
            }
            return { projectId, userId: memberUserId }
        },

        async remove(projectId, memberUserId, userId) {
            if (!projectId || !memberUserId) throw serviceError('Project and member are required', 400)
            if (!userId) throw serviceError('Authentication required', 401)
            const result = await projectMemberRepository.removeMember({ projectId, userId, memberUserId })
            if (result?.organizationId) {
                await cacheDelByPrefix(`projects:${result.organizationId}:`)
                return { projectId, userId: memberUserId, organizationId: result.organizationId }
            }
            return { projectId, userId: memberUserId }
        },

        async list(projectId, userId) {
            if (!projectId) throw serviceError('Project is required', 400)
            if (!userId) throw serviceError('Authentication required', 401)
            const members = await projectMemberRepository.findForMember({ projectId, userId })
            return members.map(presentMember)
        },
    }
}
